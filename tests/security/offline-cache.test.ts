import fs from 'node:fs';
import { computeRucCheckDigit, type SyncSnapshotPayload } from '@contabcore/shared';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { TransportSwitcher } from '../../apps/desktop/src/main/network/transport-switcher';
import {
  OfflineCacheError,
  OfflineCacheStore,
} from '../../apps/desktop/src/main/offline/offline-cache-store';
import type { DpapiBackend } from '../../apps/desktop/src/main/security/dpapi-vmk-store';
import {
  generateEd25519Identity,
  signNetworkEndpoints,
} from '../../apps/desktop/src/server/crypto/tls-identity';
import { createTempWorkspace, type TempWorkspaceHandle } from '../helpers/temp-workspace';

const mkRuc = (p10: string) => `${p10}${computeRucCheckDigit(p10)}`;

function createMemoryDpapiBackend(): DpapiBackend {
  const tag = Buffer.from('DPAPI_SIM_V1:');
  return {
    isEncryptionAvailable: () => true,
    encryptString: (plain) => Buffer.concat([tag, Buffer.from(plain, 'utf8')]),
    decryptString: (enc) => {
      if (!enc.subarray(0, tag.length).equals(tag)) throw new Error('DPAPI invalido');
      return enc.subarray(tag.length).toString('utf8');
    },
  };
}

function makeSnapshot(overrides?: Partial<SyncSnapshotPayload>): SyncSnapshotPayload {
  const clientId = '11111111-1111-4111-8111-111111111111';
  return {
    syncSeq: 12,
    issuedAt: '2026-11-30T15:00:00.000Z',
    ttlHours: 72,
    cachePolicy: 'FULL_READONLY',
    userId: '22222222-2222-4222-8222-222222222222',
    role: 'SUPERADMIN',
    deviceId: 'dev-laptop-boss',
    clients: [
      {
        id: clientId,
        ruc: mkRuc('2010000010'),
        ultimoDigito: 4,
        razonSocial: 'CORPORACION PIURA NORTE SAC',
        lifecycleStatus: 'ACTIVO',
        posibleRetorno: false,
        regimen: 'RMT',
        plameMode: 'PLAME_AFP',
        sireAfecto: true,
        esPrico: false,
        telefono: '073-990011',
        isDeleted: false,
        syncSeq: 10,
        updatedAt: '2026-11-30T14:50:00.000Z',
      },
    ],
    notes: [],
    vaultEntries: [
      {
        id: '33333333-3333-4333-8333-333333333333',
        clientId,
        portalCode: 'SUNAT_SOL',
        label: 'Clave SOL Principal',
        usernamePlain: 'JEFEP1',
        secretPlain: 'ClaveSolJefe#2026',
        healthStatus: 'OK',
        lastLoginAt: '2026-11-30T14:00:00.000Z',
        updatedAt: '2026-11-30T14:00:00.000Z',
        syncSeq: 11,
      },
    ],
    ...overrides,
  };
}

describe('F2-S2 TransportSwitcher (LAN <-> Tailscale) y OfflineCacheStore (DPAPI + PBKDF2 + TTL 72h)', () => {
  const cleanups: Array<() => void> = [];

  afterEach(() => {
    vi.useRealTimers();
    while (cleanups.length > 0) cleanups.pop()?.();
  });

  it('prioriza LAN, conmuta a Tailscale tras 2,000 ms, entra a OFFLINE con re-sondeo 15 s y verifica firma Ed25519', async () => {
    vi.useFakeTimers();
    const id = generateEd25519Identity();
    const lanUrl = 'https://192.168.1.50:4820';
    const tsUrl = 'https://100.64.0.12:4820';
    const signedEndpoints = signNetworkEndpoints(lanUrl, tsUrl, id.serverIdentityPrivPem);

    let scenario: 'BOTH_OK' | 'LAN_TIMEOUT_TS_OK' | 'ALL_DOWN' = 'BOTH_OK';
    const events: string[] = [];
    const switcher = new TransportSwitcher({
      signedEndpoints,
      serverIdentityPubPem: id.serverIdentityPubPem,
      probeTimeoutMs: 2_000,
      retryDelayMs: 1_000,
      passiveRescanIntervalMs: 15_000,
      onTransportChange: (ev) => events.push(ev.mode),
      probeEndpoint: async (url) => {
        if (scenario === 'BOTH_OK') return { ok: true, latencyMs: url === lanUrl ? 2 : 35 };
        if (scenario === 'LAN_TIMEOUT_TS_OK') {
          if (url === lanUrl) return new Promise(() => undefined); // cuelga > 2,000 ms
          return { ok: true, latencyMs: 40 };
        }
        return { ok: false, latencyMs: 2_000 };
      },
    });
    cleanups.push(() => switcher.dispose());

    // (a) Oficina: ambos responden -> LAN prioritario
    const rLan = await switcher.selectTransport();
    expect(rLan.mode).toBe('LAN');
    expect(rLan.activeEndpoint).toBe(lanUrl);

    // (b) Reunion externa: LAN expira a los 2,000 ms, Tailscale responde -> auto-switch
    scenario = 'LAN_TIMEOUT_TS_OK';
    const tsPromise = switcher.selectTransport();
    await vi.advanceTimersByTimeAsync(2_000);
    const rTs = await tsPromise;
    expect(rTs.mode).toBe('TAILSCALE');
    expect(rTs.activeEndpoint).toBe(tsUrl);

    // (c) Ambos fallan -> 1 reintento rapido (1,000 ms) -> OFFLINE + re-sondeo pasivo 15 s recupera LAN
    scenario = 'ALL_DOWN';
    const offPromise = switcher.selectTransport();
    await vi.advanceTimersByTimeAsync(1_000);
    const rOff = await offPromise;
    expect(rOff.mode).toBe('OFFLINE');
    expect(events).toEqual(['TAILSCALE', 'OFFLINE']);

    scenario = 'BOTH_OK';
    await vi.advanceTimersByTimeAsync(15_000);
    await Promise.resolve();
    expect(switcher.getState().mode).toBe('LAN');
    expect(events).toEqual(['TAILSCALE', 'OFFLINE', 'LAN']);

    // Rechaza actualizacion de endpoints con firma manipulada
    expect(() =>
      switcher.updateSignedEndpoints({ ...signedEndpoints, lanEndpoint: 'https://10.0.0.99:4820' }),
    ).toThrow(/TLS_ENDPOINTS_SIGNATURE_INVALID|firma Ed25519/i);
  });

  it('cifra con doble factor DPAPI + PBKDF2 600k, oculta secretos en disco, protege solo lectura y bloquea WORKER', () => {
    const ws: TempWorkspaceHandle = createTempWorkspace('cc-f2s2-cache-sec-');
    cleanups.push(() => ws.cleanup());
    const cachePath = ws.resolvePath('offline/boss-cache.enc');
    const dpapi = createMemoryDpapiBackend();
    const store = new OfflineCacheStore({
      cacheFilePath: cachePath,
      dpapiBackend: dpapi,
      pbkdf2Iterations: 600_000,
      nowProvider: () => new Date('2026-11-30T15:00:00.000Z'),
    });

    const snap = makeSnapshot();
    store.saveSnapshot(snap, { pinOrPassword: '482910' });
    expect(fs.existsSync(cachePath)).toBe(true);

    const rawDisk = fs.readFileSync(cachePath, 'utf8');
    expect(rawDisk).not.toContain('ClaveSolJefe#2026');
    expect(rawDisk).not.toContain('CORPORACION PIURA NORTE SAC');
    expect(rawDisk).not.toContain(snap.clients[0]!.ruc!);

    expect(() => store.readCache({ pinOrPassword: '000000' })).toThrow(OfflineCacheError);
    try {
      store.readCache({ pinOrPassword: '000000' });
    } catch (err) {
      expect((err as OfflineCacheError).code).toBe('CACHE_AUTH_FAILED');
    }

    const readonlyCopy = store.readCache({ pinOrPassword: '482910' });
    expect(readonlyCopy.vaultEntries[0]?.secretPlain).toBe('ClaveSolJefe#2026');
    expect(Object.isFrozen(readonlyCopy)).toBe(true);
    expect(() => {
      (readonlyCopy.clients[0] as { razonSocial: string }).razonSocial = 'MUTADO';
    }).toThrow(TypeError);

    // Bloqueo duro RN-13 para ACCOUNTANT_WORKER
    const workerStore = new OfflineCacheStore({
      cacheFilePath: ws.resolvePath('offline/worker-cache.enc'),
      dpapiBackend: dpapi,
      nowProvider: () => new Date('2026-11-30T15:00:00.000Z'),
    });
    expect(() =>
      workerStore.saveSnapshot(
        makeSnapshot({
          role: 'ACCOUNTANT_WORKER',
          cachePolicy: 'DIRECTORY_ONLY',
        }),
      ),
    ).toThrow(/RN-13|WORKER_SECRET_CACHE_FORBIDDEN|prohibido/i);

    expect(() =>
      workerStore.saveSnapshot(
        makeSnapshot({
          role: 'ACCOUNTANT_WORKER',
          cachePolicy: 'FULL_READONLY',
          vaultEntries: [],
        }),
      ),
    ).toThrow(OfflineCacheError);

    const workerOk = workerStore.saveSnapshot(
      makeSnapshot({
        role: 'ACCOUNTANT_WORKER',
        cachePolicy: 'DIRECTORY_ONLY',
        vaultEntries: [],
      }),
    );
    expect(workerOk.vaultEntries).toHaveLength(0);
    expect(workerStore.readCache().clients).toHaveLength(1);
  });

  it('purga fisicamente archivo cache tras vencer TTL 72 h o ante retroceso de reloj > 5 min', () => {
    const ws: TempWorkspaceHandle = createTempWorkspace('cc-f2s2-ttl-');
    cleanups.push(() => ws.cleanup());
    const dpapi = createMemoryDpapiBackend();
    let nowMs = Date.parse('2026-11-30T15:00:00.000Z');

    const storeA = new OfflineCacheStore({
      cacheFilePath: ws.resolvePath('offline/clock.enc'),
      dpapiBackend: dpapi,
      pbkdf2Iterations: 10_000,
      nowProvider: () => new Date(nowMs),
    });
    storeA.saveSnapshot(makeSnapshot(), { pinOrPassword: '9911' });

    // Avanza 1 hora y luego retrocede reloj -10 minutos respecto al ultimo visto
    nowMs += 3_600_000;
    expect(storeA.readCache({ pinOrPassword: '9911' }).clients).toHaveLength(1);
    nowMs -= 10 * 60 * 1000;
    expect(() => storeA.readCache({ pinOrPassword: '9911' })).toThrow(OfflineCacheError);
    expect(fs.existsSync(ws.resolvePath('offline/clock.enc'))).toBe(false);

    // Verifica TTL 72h + 1s
    nowMs = Date.parse('2026-11-30T15:00:00.000Z');
    const storeB = new OfflineCacheStore({
      cacheFilePath: ws.resolvePath('offline/ttl72.enc'),
      dpapiBackend: dpapi,
      pbkdf2Iterations: 10_000,
      nowProvider: () => new Date(nowMs),
    });
    storeB.saveSnapshot(makeSnapshot(), { pinOrPassword: '9911' });

    nowMs += 71 * 3_600_000 + 59 * 60_000;
    expect(storeB.readCache({ pinOrPassword: '9911' }).clients).toHaveLength(1);

    nowMs = Date.parse('2026-11-30T15:00:00.000Z') + 72 * 3_600_000 + 1_000;
    let thrown: OfflineCacheError | null = null;
    try {
      storeB.readCache({ pinOrPassword: '9911' });
    } catch (err) {
      thrown = err as OfflineCacheError;
    }
    expect(thrown?.code).toBe('CACHE_TTL_EXPIRED');
    expect(fs.existsSync(ws.resolvePath('offline/ttl72.enc'))).toBe(false);
  });
});
