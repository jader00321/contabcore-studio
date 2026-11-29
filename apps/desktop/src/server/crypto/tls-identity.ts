import crypto from 'node:crypto';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';

export interface SignedNetworkEndpointsPayload {
  lanEndpoint: string | null;
  tailscaleEndpoint: string | null;
  issuedAt: string;
  signatureEd25519: string;
}

export interface ServerTlsIdentity {
  tlsCertPem: string;
  tlsKeyPem: string;
  pinnedCertSha256: string;
  serverIdentityPubPem: string;
  serverIdentityPrivPem: string;
  serverIdentityPubBase64: string;
  sanDnsNames: string[];
  sanIpAddresses: string[];
  createdAt: string;
}

export interface SecretWrapAdapter {
  wrapSecret: (plainUtf8: string) => Buffer;
  unwrapSecret: (wrappedBytes: Buffer) => string;
}

interface PersistedIdentityEnvelope {
  version: 1;
  createdAt: string;
  tlsCertPem: string;
  serverIdentityPubPem: string;
  sanDnsNames: string[];
  sanIpAddresses: string[];
  tlsKeyWrappedB64: string;
  identityPrivWrappedB64: string;
}

const tlv = (tag: number, ...parts: Buffer[]): Buffer => {
  const b = Buffer.concat(parts);
  const len =
    b.length < 0x80
      ? Buffer.from([b.length])
      : b.length < 0x100
        ? Buffer.from([0x81, b.length])
        : Buffer.from([0x82, b.length >> 8, b.length & 0xff]);
  return Buffer.concat([Buffer.from([tag]), len, b]);
};
const derSeq = (...p: Buffer[]) => tlv(0x30, ...p);
const derSet = (...p: Buffer[]) => tlv(0x31, ...p);
const derBitStr = (b: Buffer) => tlv(0x03, Buffer.from([0x00]), b);

function derInt(raw: Buffer): Buffer {
  let i = 0;
  while (i < raw.length - 1 && raw[i] === 0 && ((raw[i + 1] ?? 0) & 0x80) === 0) i++;
  const s = raw.subarray(i);
  return tlv(0x02, (s[0] ?? 0) & 0x80 ? Buffer.concat([Buffer.from([0x00]), s]) : s);
}

function derOid(oid: string): Buffer {
  const arcs = oid.split('.').map(Number);
  const out: number[] = [(arcs[0] ?? 0) * 40 + (arcs[1] ?? 0)];
  for (let i = 2; i < arcs.length; i++) {
    let v = arcs[i] ?? 0;
    const st: number[] = [v & 0x7f];
    while (v >= 0x80) {
      v >>= 7;
      st.push((v & 0x7f) | 0x80);
    }
    out.push(...st.reverse());
  }
  return tlv(0x06, Buffer.from(out));
}

const derUtcTime = (date: Date): Buffer =>
  tlv(0x17, Buffer.from(`${date.toISOString().replace(/[-:T]/g, '').slice(2, 14)}Z`, 'ascii'));

function ipToSanBytes(ip: string): Buffer | null {
  if (net.isIPv4(ip)) return Buffer.from(ip.split('.').map(Number));
  if (!net.isIPv6(ip)) return null;
  const halves = (ip.split('%')[0] ?? ip).split('::');
  const left = halves[0] ? halves[0].split(':').filter(Boolean) : [];
  const right = halves.length > 1 && halves[1] ? halves[1].split(':').filter(Boolean) : [];
  const missing = 8 - (left.length + right.length);
  if (missing < 0) return null;
  const buf = Buffer.alloc(16);
  [...left, ...Array<string>(missing).fill('0'), ...right].forEach((h, i) =>
    buf.writeUInt16BE(parseInt(h, 16), i * 2),
  );
  return buf;
}

const derExt = (oid: string, valueDer: Buffer, critical = false): Buffer =>
  critical
    ? derSeq(derOid(oid), Buffer.from([0x01, 0x01, 0xff]), tlv(0x04, valueDer))
    : derSeq(derOid(oid), tlv(0x04, valueDer));

function buildSanExtension(dnsNames: readonly string[], ipAddresses: readonly string[]): Buffer {
  const entries = dnsNames.map((dns) => tlv(0x82, Buffer.from(dns, 'ascii')));
  for (const ip of ipAddresses) {
    const raw = ipToSanBytes(ip);
    if (raw) entries.push(tlv(0x87, raw));
  }
  return derExt('2.5.29.17', derSeq(...entries));
}

/** Calcula huella SHA-256 normalizada (64 hex minusculas) del DER del certificado. */
export function normalizeCertFingerprint(sha256: string): string {
  return sha256.replaceAll(':', '').trim().toLowerCase();
}

export function computeCertSha256FromPem(certPem: string): string {
  const x509 = new crypto.X509Certificate(certPem);
  return crypto.createHash('sha256').update(x509.raw).digest('hex').toLowerCase();
}

/** Detecta IPs locales IPv4 activas (LAN y Tailscale 100.64.0.0/10) sin interfaces externas. */
export function detectLocalHostSanIps(extraIps: readonly string[] = []): string[] {
  const set = new Set<string>(['127.0.0.1']);
  const ifaces = os.networkInterfaces();
  for (const addrs of Object.values(ifaces)) {
    for (const addr of addrs ?? []) {
      if (addr.family === 'IPv4' && !addr.internal && net.isIPv4(addr.address)) {
        set.add(addr.address);
      }
    }
  }
  for (const ip of extraIps) {
    if (net.isIP(ip) !== 0) set.add(ip);
  }
  return [...set];
}

/** Genera certificado X.509 v3 autofirmado ECDSA P-256 en ASN.1/DER puro (cero openssl.exe externo). */
export function generateSelfSignedEcdsaCert(options?: {
  commonName?: string;
  sanDnsNames?: readonly string[];
  sanIpAddresses?: readonly string[];
  validityYears?: number;
  now?: Date;
}): { tlsCertPem: string; tlsKeyPem: string; pinnedCertSha256: string } {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
  const now = options?.now ?? new Date();
  const years = options?.validityYears ?? 10;
  const notBefore = new Date(now.getTime() - 60_000);
  const notAfter = new Date(now.getTime() + years * 365 * 24 * 60 * 60 * 1000);

  const serialRaw = crypto.randomBytes(16);
  serialRaw[0] = (serialRaw[0] ?? 1) & 0x7f || 1;

  const cn = options?.commonName ?? 'ContabCore Studio Local Server';
  const name = derSeq(
    derSet(derSeq(derOid('2.5.4.10'), tlv(0x0c, Buffer.from('ContabCore Studio', 'utf8')))),
    derSet(derSeq(derOid('2.5.4.3'), tlv(0x0c, Buffer.from(cn, 'utf8')))),
  );
  const sigAlg = derSeq(derOid('1.2.840.10045.4.3.2'));
  const spkiDer = publicKey.export({ type: 'spki', format: 'der' }) as Buffer;

  const basicConstraints = derExt('2.5.29.19', derSeq(Buffer.from([0x01, 0x01, 0xff])), true);
  const keyUsage = derExt('2.5.29.15', Buffer.from([0x03, 0x02, 0x02, 0xa4]), true);
  const extKeyUsage = derExt('2.5.29.37', derSeq(derOid('1.3.6.1.5.5.7.3.1')));
  const dns = options?.sanDnsNames ?? ['contabcore.local', 'localhost'];
  const ips = options?.sanIpAddresses ?? ['127.0.0.1'];
  const extensions = tlv(
    0xa3,
    derSeq(basicConstraints, keyUsage, extKeyUsage, buildSanExtension(dns, ips)),
  );
  const tbs = derSeq(
    tlv(0xa0, derInt(Buffer.from([0x02]))),
    derInt(serialRaw),
    sigAlg,
    name,
    derSeq(derUtcTime(notBefore), derUtcTime(notAfter)),
    name,
    spkiDer,
    extensions,
  );
  const signature = crypto.sign('sha256', tbs, privateKey);
  const certDer = derSeq(tbs, sigAlg, derBitStr(signature));
  const b64 = certDer
    .toString('base64')
    .replace(/(.{64})/g, '$1\n')
    .trimEnd();
  const tlsCertPem = `-----BEGIN CERTIFICATE-----\n${b64}\n-----END CERTIFICATE-----\n`;
  new crypto.X509Certificate(tlsCertPem);
  return {
    tlsCertPem,
    tlsKeyPem: privateKey.export({ type: 'pkcs8', format: 'pem' }) as string,
    pinnedCertSha256: computeCertSha256FromPem(tlsCertPem),
  };
}

/** Genera identidad Ed25519 del servidor y firma endpoints / tokens opacos. */
export function generateEd25519Identity() {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519');
  const spkiDer = publicKey.export({ type: 'spki', format: 'der' }) as Buffer;
  return {
    serverIdentityPubPem: publicKey.export({ type: 'spki', format: 'pem' }) as string,
    serverIdentityPrivPem: privateKey.export({ type: 'pkcs8', format: 'pem' }) as string,
    serverIdentityPubBase64: spkiDer.toString('base64'),
  };
}

const canonicalEndpointsData = (
  p: Omit<SignedNetworkEndpointsPayload, 'signatureEd25519'>,
): Buffer =>
  Buffer.from(`${p.lanEndpoint ?? ''}|${p.tailscaleEndpoint ?? ''}|${p.issuedAt}`, 'utf8');

export function signNetworkEndpoints(
  lanEndpoint: string | null,
  tailscaleEndpoint: string | null,
  serverIdentityPrivPem: string,
  issuedAt = new Date().toISOString(),
): SignedNetworkEndpointsPayload {
  const data = canonicalEndpointsData({ lanEndpoint, tailscaleEndpoint, issuedAt });
  const signatureEd25519 = crypto.sign(null, data, serverIdentityPrivPem).toString('base64');
  return { lanEndpoint, tailscaleEndpoint, issuedAt, signatureEd25519 };
}

export function verifyNetworkEndpointsSignature(
  p: SignedNetworkEndpointsPayload,
  pubPem: string,
): boolean {
  try {
    return crypto.verify(
      null,
      canonicalEndpointsData(p),
      pubPem,
      Buffer.from(p.signatureEd25519, 'base64'),
    );
  } catch {
    return false;
  }
}

export function signOpaqueSessionToken(serverIdentityPrivPem: string): string {
  const payload = crypto.randomBytes(32).toString('base64url');
  const sig = crypto
    .sign(null, Buffer.from(payload, 'utf8'), serverIdentityPrivPem)
    .toString('base64url');
  return `${payload}.${sig}`;
}

export function verifyOpaqueSessionTokenSignature(token: string, pubPem: string): boolean {
  const dot = token.indexOf('.');
  if (dot <= 31 || dot >= token.length - 32) return false;
  try {
    const data = Buffer.from(token.slice(0, dot), 'utf8');
    return crypto.verify(null, data, pubPem, Buffer.from(token.slice(dot + 1), 'base64url'));
  } catch {
    return false;
  }
}

const DEFAULT_PLAIN_WRAPPER: SecretWrapAdapter = {
  wrapSecret: (plainUtf8: string) => Buffer.from(plainUtf8, 'utf8'),
  unwrapSecret: (wrappedBytes: Buffer) => wrappedBytes.toString('utf8'),
};

/** Carga o crea de forma atomica la identidad TLS + Ed25519 del servidor embebido. */
export function loadOrCreateServerTlsIdentity(
  identityDir: string,
  options?: { extraSanIps?: readonly string[]; secretWrapper?: SecretWrapAdapter },
): ServerTlsIdentity {
  const resolvedDir = path.resolve(identityDir);
  const filePath = path.join(resolvedDir, 'server-tls-identity.json');
  const wrapper = options?.secretWrapper ?? DEFAULT_PLAIN_WRAPPER;

  let env: PersistedIdentityEnvelope;
  let tlsKeyPem: string;
  let serverIdentityPrivPem: string;

  if (fs.existsSync(filePath)) {
    env = JSON.parse(fs.readFileSync(filePath, 'utf8')) as PersistedIdentityEnvelope;
    tlsKeyPem = wrapper.unwrapSecret(Buffer.from(env.tlsKeyWrappedB64, 'base64'));
    serverIdentityPrivPem = wrapper.unwrapSecret(Buffer.from(env.identityPrivWrappedB64, 'base64'));
  } else {
    fs.mkdirSync(resolvedDir, { recursive: true });
    const sanDnsNames = ['contabcore.local', 'localhost'];
    const sanIpAddresses = detectLocalHostSanIps(options?.extraSanIps);
    const certPair = generateSelfSignedEcdsaCert({ sanDnsNames, sanIpAddresses });
    const idPair = generateEd25519Identity();
    tlsKeyPem = certPair.tlsKeyPem;
    serverIdentityPrivPem = idPair.serverIdentityPrivPem;
    env = {
      version: 1,
      createdAt: new Date().toISOString(),
      tlsCertPem: certPair.tlsCertPem,
      serverIdentityPubPem: idPair.serverIdentityPubPem,
      sanDnsNames,
      sanIpAddresses,
      tlsKeyWrappedB64: wrapper.wrapSecret(tlsKeyPem).toString('base64'),
      identityPrivWrappedB64: wrapper.wrapSecret(serverIdentityPrivPem).toString('base64'),
    };
    const tmpPath = `${filePath}.tmp-${process.pid}`;
    fs.writeFileSync(tmpPath, JSON.stringify(env, null, 2), 'utf8');
    fs.renameSync(tmpPath, filePath);
  }

  const pubDer = crypto
    .createPublicKey(env.serverIdentityPubPem)
    .export({ type: 'spki', format: 'der' }) as Buffer;
  return {
    tlsCertPem: env.tlsCertPem,
    tlsKeyPem,
    pinnedCertSha256: computeCertSha256FromPem(env.tlsCertPem),
    serverIdentityPubPem: env.serverIdentityPubPem,
    serverIdentityPrivPem,
    serverIdentityPubBase64: pubDer.toString('base64'),
    sanDnsNames: env.sanDnsNames,
    sanIpAddresses: env.sanIpAddresses,
    createdAt: env.createdAt,
  };
}
