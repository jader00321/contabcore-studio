import crypto from 'node:crypto';
import fs from 'node:fs';
import https from 'node:https';
import path from 'node:path';
import type { TLSSocket } from 'node:tls';
import {
  generateEd25519Identity,
  normalizeCertFingerprint,
  verifyNetworkEndpointsSignature,
  type SignedNetworkEndpointsPayload,
} from '../../server/crypto/tls-identity';
import { createElectronDpapiBackend, type DpapiBackend } from '../security/dpapi-vmk-store';

export interface ClientPairingCompletePayload {
  paired: boolean;
  device: { id: string; deviceId: string; deviceName: string; nodeRole: string };
  certificatePem: string;
  pinnedCertSha256: string;
  serverIdentityPubPem: string;
  endpoints: SignedNetworkEndpointsPayload;
}

/** Carga o genera identidad Ed25519 del nodo cliente protegiendo la llave privada con DPAPI. */
export function loadOrCreateClientEd25519PublicKey(
  identityDir: string,
  dpapiBackend: DpapiBackend = createElectronDpapiBackend(),
): string {
  const filePath = path.join(path.resolve(identityDir), 'client-identity.json');
  if (fs.existsSync(filePath)) {
    const raw = JSON.parse(fs.readFileSync(filePath, 'utf8')) as {
      publicKeyEd25519Base64: string;
    };
    if (typeof raw.publicKeyEd25519Base64 === 'string' && raw.publicKeyEd25519Base64.length > 16) {
      return raw.publicKeyEd25519Base64;
    }
  }
  const pair = generateEd25519Identity();
  const privWrappedB64 = dpapiBackend.isEncryptionAvailable()
    ? dpapiBackend.encryptString(pair.serverIdentityPrivPem).toString('base64')
    : Buffer.from(pair.serverIdentityPrivPem, 'utf8').toString('base64');
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const tmpPath = `${filePath}.${crypto.randomUUID()}.tmp`;
  fs.writeFileSync(
    tmpPath,
    JSON.stringify(
      {
        version: 1,
        publicKeyEd25519Base64: pair.serverIdentityPubBase64,
        privWrappedB64,
      },
      null,
      2,
    ),
    'utf8',
  );
  fs.renameSync(tmpPath, filePath);
  return pair.serverIdentityPubBase64;
}

/** Ejecuta handshake TOFU de emparejamiento verificando SHA-256 TLS hoja y firma Ed25519 de endpoints. */
export async function performTofuClientPairing(input: {
  host: string;
  port: number;
  pairingCode: string;
  deviceId: string;
  deviceName: string;
  nodeRole: 'CLIENT_LAN' | 'CLIENT_REMOTE' | 'CLIENT_HYBRID_BOSS';
  publicKeyEd25519: string;
}): Promise<ClientPairingCompletePayload> {
  const body = JSON.stringify({
    pairingCode: input.pairingCode,
    deviceId: input.deviceId,
    deviceName: input.deviceName,
    nodeRole: input.nodeRole,
    publicKeyEd25519: input.publicKeyEd25519,
  });

  const { status, data, observedLeafSha256 } = await new Promise<{
    status: number;
    data: Record<string, unknown>;
    observedLeafSha256: string | null;
  }>((resolve, reject) => {
    let leafSha256: string | null = null;
    const req = https.request(
      `https://${input.host}:${input.port}/api/v1/pairing/complete`,
      {
        method: 'POST',
        rejectUnauthorized: false,
        headers: {
          'Content-Type': 'application/json',
          'Content-Length': Buffer.byteLength(body, 'utf8'),
        },
        timeout: 8000,
      },
      (res) => {
        const sock = res.socket as TLSSocket | undefined;
        const peer = sock?.getPeerCertificate?.();
        if (peer?.raw) {
          leafSha256 = crypto.createHash('sha256').update(peer.raw).digest('hex').toLowerCase();
        }
        const chunks: Buffer[] = [];
        res.on('data', (c: Buffer | string) =>
          chunks.push(Buffer.isBuffer(c) ? c : Buffer.from(c)),
        );
        res.once('end', () => {
          const text = Buffer.concat(chunks).toString('utf8').trim();
          const parsed = text ? (JSON.parse(text) as Record<string, unknown>) : {};
          resolve({ status: res.statusCode ?? 500, data: parsed, observedLeafSha256: leafSha256 });
        });
      },
    );
    req.once('timeout', () => {
      req.destroy(new Error('Tiempo de espera agotado conectando al servidor principal.'));
    });
    req.once('error', (err) => reject(err));
    req.write(body);
    req.end();
  });

  if (status < 200 || status >= 300) {
    throw new Error(String(data.message ?? data.error ?? `Pairing rechazado (HTTP ${status}).`));
  }
  const payload = data as unknown as ClientPairingCompletePayload;
  const expectedPin = normalizeCertFingerprint(payload.pinnedCertSha256);
  if (!observedLeafSha256 || observedLeafSha256 !== expectedPin) {
    throw new Error('TLS_TOFU_PIN_MISMATCH: el certificado TLS recibido no coincide con el pin.');
  }
  if (!verifyNetworkEndpointsSignature(payload.endpoints, payload.serverIdentityPubPem)) {
    throw new Error('TLS_ENDPOINTS_SIGNATURE_INVALID: firma Ed25519 del servidor invalida.');
  }
  return payload;
}
