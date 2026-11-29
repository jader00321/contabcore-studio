import crypto from 'node:crypto';
import https from 'node:https';
import type { PeerCertificate } from 'node:tls';

export interface SignedEndpointsDescriptor {
  lanEndpoint: string | null;
  tailscaleEndpoint: string | null;
  issuedAt: string;
  signatureEd25519: string;
}

export interface PinnedTlsAgentConfig {
  pinnedCertPem: string;
  pinnedCertSha256: string;
  serverIdentityPubPem: string;
  signedEndpoints?: SignedEndpointsDescriptor;
  allowedHosts?: readonly string[];
  keepAlive?: boolean;
}

export class TlsPinningError extends Error {
  public readonly code:
    | 'TLS_PIN_CONFIG_INVALID'
    | 'TLS_ENDPOINTS_SIGNATURE_INVALID'
    | 'TLS_CERT_PIN_MISMATCH'
    | 'TLS_HOST_NOT_AUTHORIZED';

  constructor(code: TlsPinningError['code'], message: string) {
    super(message);
    this.name = 'TlsPinningError';
    this.code = code;
  }
}

const normalizeHost = (host: string): string =>
  host
    .trim()
    .replace(/^\[|\]$/g, '')
    .toLowerCase();

const normalizeSha256Hex = (sha256: string): string =>
  sha256.replaceAll(':', '').trim().toLowerCase();

function computeDerSha256Bytes(derBytes: Buffer): Buffer {
  return crypto.createHash('sha256').update(derBytes).digest();
}

function parseUrlHostname(endpointUrl: string | null): string | null {
  if (!endpointUrl) return null;
  try {
    return normalizeHost(new URL(endpointUrl).hostname);
  } catch {
    return null;
  }
}

/** Verifica firma Ed25519 de endpoints y extrae los hosts permitidos para el Certificate Pinning. */
export function resolveVerifiedPinnedHosts(config: PinnedTlsAgentConfig): Set<string> {
  const hosts = new Set<string>();

  if (config.signedEndpoints) {
    const { lanEndpoint, tailscaleEndpoint, issuedAt, signatureEd25519 } = config.signedEndpoints;
    const message = Buffer.from(
      `${lanEndpoint ?? ''}|${tailscaleEndpoint ?? ''}|${issuedAt}`,
      'utf8',
    );
    let signatureValid = false;
    try {
      signatureValid = crypto.verify(
        null,
        message,
        config.serverIdentityPubPem,
        Buffer.from(signatureEd25519, 'base64'),
      );
    } catch {
      signatureValid = false;
    }
    if (!signatureValid) {
      throw new TlsPinningError(
        'TLS_ENDPOINTS_SIGNATURE_INVALID',
        'La firma Ed25519 de los endpoints del servidor es invalida.',
      );
    }
    const lanHost = parseUrlHostname(lanEndpoint);
    const tsHost = parseUrlHostname(tailscaleEndpoint);
    if (lanHost) hosts.add(lanHost);
    if (tsHost) hosts.add(tsHost);
  }

  for (const h of config.allowedHosts ?? []) {
    const clean = normalizeHost(h);
    if (clean.length > 0) hosts.add(clean);
  }

  if (hosts.size === 0) {
    throw new TlsPinningError(
      'TLS_PIN_CONFIG_INVALID',
      'Debe especificarse al menos un endpoint firmado o host permitido para TLS Pinning.',
    );
  }
  return hosts;
}

function validatePinInputs(config: PinnedTlsAgentConfig): {
  expectedShaBytes: Buffer;
  allowedHosts: Set<string>;
} {
  const hex = normalizeSha256Hex(config.pinnedCertSha256);
  if (!/^[a-f0-9]{64}$/.test(hex)) {
    throw new TlsPinningError(
      'TLS_PIN_CONFIG_INVALID',
      'pinnedCertSha256 debe tener exactamente 64 caracteres hexadecimales.',
    );
  }
  new crypto.X509Certificate(config.pinnedCertPem);
  return {
    expectedShaBytes: Buffer.from(hex, 'hex'),
    allowedHosts: resolveVerifiedPinnedHosts(config),
  };
}

/** Verifica huella SHA-256 exacta del certificado hoja y pertenencia de host autorizado. */
export function verifyPinnedLeafCertificate(
  hostname: string,
  certDer: Buffer | undefined,
  expectedShaBytes: Buffer,
  allowedHosts: ReadonlySet<string>,
): TlsPinningError | undefined {
  if (!Buffer.isBuffer(certDer) || certDer.length === 0) {
    return new TlsPinningError('TLS_CERT_PIN_MISMATCH', 'Certificado hoja ausente o vacio.');
  }
  const actualShaBytes = computeDerSha256Bytes(certDer);
  if (
    actualShaBytes.length !== expectedShaBytes.length ||
    !crypto.timingSafeEqual(actualShaBytes, expectedShaBytes)
  ) {
    return new TlsPinningError(
      'TLS_CERT_PIN_MISMATCH',
      'TLS_CERT_PIN_MISMATCH: la huella SHA-256 del certificado presentado no coincide con el pin.',
    );
  }

  const normalizedHost = normalizeHost(hostname);
  if (!allowedHosts.has(normalizedHost)) {
    return new TlsPinningError(
      'TLS_HOST_NOT_AUTHORIZED',
      `TLS_HOST_NOT_AUTHORIZED: el host ${normalizedHost} no pertenece a los endpoints firmados.`,
    );
  }
  return undefined;
}

/**
 * Crea un https.Agent estricto (rejectUnauthorized: true) con validacion bit-a-bit de pinnedCertSha256.
 */
export function createPinnedHttpsAgent(config: PinnedTlsAgentConfig): https.Agent {
  const { expectedShaBytes, allowedHosts } = validatePinInputs(config);

  return new https.Agent({
    ca: [config.pinnedCertPem],
    rejectUnauthorized: true,
    keepAlive: config.keepAlive ?? true,
    checkServerIdentity(hostname: string, cert: PeerCertificate): Error | undefined {
      return verifyPinnedLeafCertificate(hostname, cert.raw, expectedShaBytes, allowedHosts);
    },
  });
}

/**
 * Construye callback para session.defaultSession.setCertificateVerifyProc en Electron Main Process.
 */
export function createElectronCertificateVerifyProc(
  config: PinnedTlsAgentConfig,
): (
  request: { hostname: string; certificate: { data: string } },
  callback: (verificationResult: number) => void,
) => void {
  const { expectedShaBytes, allowedHosts } = validatePinInputs(config);

  return (request, callback) => {
    try {
      const x509 = new crypto.X509Certificate(request.certificate.data);
      const err = verifyPinnedLeafCertificate(
        request.hostname,
        x509.raw,
        expectedShaBytes,
        allowedHosts,
      );
      callback(err ? -2 : 0);
    } catch {
      callback(-2);
    }
  };
}
