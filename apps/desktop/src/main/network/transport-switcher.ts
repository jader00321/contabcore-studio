import crypto from 'node:crypto';
import https from 'node:https';
import {
  createPinnedHttpsAgent,
  TlsPinningError,
  type PinnedTlsAgentConfig,
  type SignedEndpointsDescriptor,
} from '../security/tls-pinning-agent';

export const DEFAULT_PROBE_TIMEOUT_MS = 2_000;
export const DEFAULT_RETRY_DELAY_MS = 1_000;
export const DEFAULT_PASSIVE_RESCAN_MS = 15_000;

export type TransportSelectionMode = 'LAN' | 'TAILSCALE' | 'OFFLINE';

export interface EndpointProbeResult {
  ok: boolean;
  latencyMs: number;
  statusCode?: number;
}

export type EndpointProbeFn = (
  endpointUrl: string,
  timeoutMs: number,
) => Promise<EndpointProbeResult>;

export interface TransportSelectionResult {
  mode: TransportSelectionMode;
  activeEndpoint: string | null;
  latencyMs: number | null;
  checkedAtIso: string;
}

export interface TransportChangeEvent extends TransportSelectionResult {
  previousMode: TransportSelectionMode;
}

export interface TransportSwitcherOptions {
  signedEndpoints: SignedEndpointsDescriptor;
  serverIdentityPubPem: string;
  pinnedTlsConfig?: Omit<PinnedTlsAgentConfig, 'signedEndpoints'>;
  probeEndpoint?: EndpointProbeFn;
  probeTimeoutMs?: number;
  retryDelayMs?: number;
  passiveRescanIntervalMs?: number;
  nowProvider?: () => Date;
  onTransportChange?: (event: TransportChangeEvent) => void;
}

function assertSignedEndpointsValid(payload: SignedEndpointsDescriptor, pubPem: string): void {
  const msg = Buffer.from(
    `${payload.lanEndpoint ?? ''}|${payload.tailscaleEndpoint ?? ''}|${payload.issuedAt}`,
    'utf8',
  );
  let valid = false;
  try {
    valid = crypto.verify(null, msg, pubPem, Buffer.from(payload.signatureEd25519, 'base64'));
  } catch {
    valid = false;
  }
  if (!valid) {
    throw new TlsPinningError(
      'TLS_ENDPOINTS_SIGNATURE_INVALID',
      'Firma Ed25519 de endpoints invalida.',
    );
  }
  for (const endpoint of [payload.lanEndpoint, payload.tailscaleEndpoint]) {
    if (endpoint !== null && new URL(endpoint).protocol !== 'https:') {
      throw new TlsPinningError('TLS_PIN_CONFIG_INVALID', `Endpoint no HTTPS: ${endpoint}`);
    }
  }
}

/** Sonda HTTPS /api/v1/health bajo TLS Certificate Pinning estricto. */
export function createPinnedHealthProbe(
  pinnedConfig: Omit<PinnedTlsAgentConfig, 'signedEndpoints'>,
  signedEndpoints: SignedEndpointsDescriptor,
): EndpointProbeFn {
  const agent = createPinnedHttpsAgent({ ...pinnedConfig, signedEndpoints });
  return (endpointUrl, timeoutMs) =>
    new Promise((resolve) => {
      const t0 = Date.now();
      let settled = false;
      const done = (ok: boolean, statusCode?: number) => {
        if (settled) return;
        settled = true;
        resolve({ ok, latencyMs: Math.max(0, Date.now() - t0), statusCode });
      };
      const target = `${endpointUrl.replace(/\/+$/, '')}/api/v1/health`;
      const req = https.request(target, { method: 'GET', agent, timeout: timeoutMs }, (res) => {
        res.resume();
        res.once('end', () => done((res.statusCode ?? 0) === 200, res.statusCode));
      });
      req.once('timeout', () => (req.destroy(), done(false)));
      req.once('error', () => done(false));
      req.end();
    });
}

/** Conmutador automatico LAN <-> Tailscale (timeout 2,000 ms) con re-sondeo pasivo cada 15 s. */
export class TransportSwitcher {
  private readonly pubPem: string;
  private readonly pinnedCfg?: Omit<PinnedTlsAgentConfig, 'signedEndpoints'>;
  private readonly probeTimeoutMs: number;
  private readonly retryDelayMs: number;
  private readonly passiveRescanMs: number;
  private readonly now: () => Date;
  private readonly onTransportChange?: (event: TransportChangeEvent) => void;
  private readonly activeTimers = new Set<ReturnType<typeof setTimeout>>();

  private endpoints: SignedEndpointsDescriptor;
  private probeEndpoint: EndpointProbeFn;
  private currentMode: TransportSelectionMode = 'LAN';
  private activeEndpoint: string | null;
  private lastLatencyMs: number | null = null;
  private passiveTimer: ReturnType<typeof setTimeout> | null = null;
  private disposed = false;

  constructor(options: TransportSwitcherOptions) {
    assertSignedEndpointsValid(options.signedEndpoints, options.serverIdentityPubPem);
    this.endpoints = { ...options.signedEndpoints };
    this.pubPem = options.serverIdentityPubPem;
    this.pinnedCfg = options.pinnedTlsConfig;
    this.probeTimeoutMs = options.probeTimeoutMs ?? DEFAULT_PROBE_TIMEOUT_MS;
    this.retryDelayMs = options.retryDelayMs ?? DEFAULT_RETRY_DELAY_MS;
    this.passiveRescanMs = options.passiveRescanIntervalMs ?? DEFAULT_PASSIVE_RESCAN_MS;
    this.now = options.nowProvider ?? (() => new Date());
    this.onTransportChange = options.onTransportChange;
    this.activeEndpoint = options.signedEndpoints.lanEndpoint;
    this.probeEndpoint =
      options.probeEndpoint ??
      (this.pinnedCfg
        ? createPinnedHealthProbe(this.pinnedCfg, options.signedEndpoints)
        : async () => ({ ok: false, latencyMs: this.probeTimeoutMs }));
  }

  private addTimer(ms: number, fn: () => void): ReturnType<typeof setTimeout> {
    const t = setTimeout(() => (this.activeTimers.delete(t), fn()), ms);
    this.activeTimers.add(t);
    return t;
  }

  private delTimer(t: ReturnType<typeof setTimeout>): void {
    clearTimeout(t);
    this.activeTimers.delete(t);
  }

  private async probeWithTimeout(url: string | null): Promise<EndpointProbeResult> {
    if (!url || this.disposed) return { ok: false, latencyMs: 0 };
    const t0 = Date.now();
    let t: ReturnType<typeof setTimeout> | null = null;
    const timeout = new Promise<EndpointProbeResult>((res) => {
      t = this.addTimer(this.probeTimeoutMs, () =>
        res({ ok: false, latencyMs: this.probeTimeoutMs }),
      );
    });
    const req = this.probeEndpoint(url, this.probeTimeoutMs).catch(() => ({
      ok: false,
      latencyMs: Math.max(0, Date.now() - t0),
    }));
    try {
      return await Promise.race([req, timeout]);
    } finally {
      if (t !== null) this.delTimer(t);
    }
  }

  private async runParallelRound(): Promise<TransportSelectionResult> {
    const { lanEndpoint, tailscaleEndpoint } = this.endpoints;
    const [lan, ts] = await Promise.all([
      this.probeWithTimeout(lanEndpoint),
      this.probeWithTimeout(tailscaleEndpoint),
    ]);
    const checkedAtIso = this.now().toISOString();
    if (lan.ok && lanEndpoint)
      return { mode: 'LAN', activeEndpoint: lanEndpoint, latencyMs: lan.latencyMs, checkedAtIso };
    if (ts.ok && tailscaleEndpoint)
      return {
        mode: 'TAILSCALE',
        activeEndpoint: tailscaleEndpoint,
        latencyMs: ts.latencyMs,
        checkedAtIso,
      };
    return { mode: 'OFFLINE', activeEndpoint: null, latencyMs: null, checkedAtIso };
  }

  private commit(result: TransportSelectionResult): TransportSelectionResult {
    const previousMode = this.currentMode;
    this.currentMode = result.mode;
    this.activeEndpoint = result.activeEndpoint;
    this.lastLatencyMs = result.latencyMs;
    if (result.mode === 'OFFLINE') this.startPassiveReconnect();
    else this.stopPassiveReconnect();
    if (!this.disposed && previousMode !== result.mode) {
      this.onTransportChange?.({ ...result, previousMode });
    }
    return result;
  }

  /** Sondea LAN y Tailscale en paralelo (2,000 ms); conmuta automatico o entra en OFFLINE. */
  async selectTransport(): Promise<TransportSelectionResult> {
    if (this.disposed)
      return {
        mode: 'OFFLINE',
        activeEndpoint: null,
        latencyMs: null,
        checkedAtIso: this.now().toISOString(),
      };
    let candidate = await this.runParallelRound();
    if (candidate.mode === 'OFFLINE' && !this.disposed && this.retryDelayMs > 0) {
      await new Promise<void>((res) => this.addTimer(this.retryDelayMs, res));
      if (!this.disposed) candidate = await this.runParallelRound();
    }
    return this.commit(candidate);
  }

  /** Re-sondeo pasivo cada 15,000 ms mientras permanezca en Modo Contingencia OFFLINE. */
  startPassiveReconnect(): void {
    if (this.disposed || this.passiveTimer !== null) return;
    this.passiveTimer = this.addTimer(this.passiveRescanMs, () => {
      this.passiveTimer = null;
      if (!this.disposed)
        void this.runParallelRound().then((r) => !this.disposed && this.commit(r));
    });
  }

  stopPassiveReconnect(): void {
    if (this.passiveTimer !== null) {
      this.delTimer(this.passiveTimer);
      this.passiveTimer = null;
    }
  }

  /** Actualiza y verifica firma Ed25519 de endpoints firmados por el servidor. */
  updateSignedEndpoints(signedPayload: SignedEndpointsDescriptor): void {
    assertSignedEndpointsValid(signedPayload, this.pubPem);
    this.endpoints = { ...signedPayload };
    if (this.pinnedCfg) this.probeEndpoint = createPinnedHealthProbe(this.pinnedCfg, signedPayload);
  }

  getState() {
    return {
      mode: this.currentMode,
      activeEndpoint: this.activeEndpoint,
      latencyMs: this.lastLatencyMs,
    };
  }

  dispose(): void {
    this.disposed = true;
    this.stopPassiveReconnect();
    for (const timer of this.activeTimers) clearTimeout(timer);
    this.activeTimers.clear();
  }
}
