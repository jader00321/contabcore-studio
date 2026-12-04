import crypto from 'node:crypto';
import { expect } from 'vitest';
import type { DpapiBackend } from '../../apps/desktop/src/main/security/dpapi-vmk-store';
import { createEmbeddedServer, type EmbeddedServerHandle } from '../../apps/desktop/src/server';
import { verifyAuditChain } from '../../apps/desktop/src/server/audit/audit-service';
import { generateEd25519Identity } from '../../apps/desktop/src/server/crypto/tls-identity';
import {
  generateEncryptedVendorKeypair,
  issueSignedLicenseFile,
} from '../../tools/license-keygen/index';
import type { TempWorkspaceHandle } from '../helpers/temp-workspace';

export const memDpapiBackend: DpapiBackend = {
  isEncryptionAvailable: () => true,
  encryptString: (plain) => Buffer.from(plain, 'utf8'),
  decryptString: (buf) => buf.toString('utf8'),
};

async function apiJson(
  srv: EmbeddedServerHandle,
  method: 'GET' | 'POST',
  url: string,
  payload?: unknown,
  token?: string,
) {
  const res = await srv.app.inject({
    method,
    url,
    headers: token ? { authorization: `Bearer ${token}` } : {},
    ...(payload !== undefined ? { payload: payload as Record<string, unknown> } : {}),
  });
  return { status: res.statusCode, data: JSON.parse(res.body || '{}') as Record<string, unknown> };
}

/** Ejecuta simulacion end-to-end de implantacion comercial < 30 min y upgrade Piloto -> FUNDADOR. */
export async function runPilotToFundadorUpgradeFlow(
  workspace: TempWorkspaceHandle,
  wsKeys: TempWorkspaceHandle,
  wsLic: TempWorkspaceHandle,
  openServers: EmbeddedServerHandle[],
): Promise<void> {
  const startMs = Date.now();
  const kp = generateEncryptedVendorKeypair({
    outputDir: wsKeys.rootDir,
    passphrase: 'ReleaseKeyPass#2026!',
  });
  const nowIso = '2026-11-30T18:00:00.000Z';
  const vmk = crypto.randomBytes(32);
  const dbPath = workspace.resolvePath('studio', 'contabcore.sqlite');
  const idDir = workspace.resolvePath('studio', 'identity');
  const bkpDir = workspace.resolvePath('studio', 'backups');

  const pilot = await createEmbeddedServer({
    dbPath,
    identityDir: idDir,
    backupDir: bkpDir,
    port: 0,
    host: '127.0.0.1',
    enableMdns: false,
    vmk: Buffer.from(vmk),
    licenseMode: 'PILOT_OPEN',
    nowProvider: () => new Date(nowIso),
  });
  openServers.push(pilot);
  await pilot.start();

  const boot = await apiJson(pilot, 'POST', '/api/v1/studio/bootstrap', {
    studioName: 'Estudio Piloto Piura Real',
    studioRuc: '20100070970',
    downloadsRootPath: workspace.resolvePath('Carpeta_Piura'),
    admin: { username: 'jefe_piura', fullName: 'Jefe Piloto', password: 'PiuraPass#2026!' },
    serverDevice: {
      deviceId: 'srv-f4s3-01',
      deviceName: 'PC Principal',
      publicKeyEd25519: generateEd25519Identity().serverIdentityPubBase64,
    },
  });
  expect(boot.status).toBe(201);
  const pilotTok = String((boot.data.session as { token: string }).token);
  const migRows = pilot.db
    .prepare('SELECT version FROM schema_migrations ORDER BY version')
    .all() as Array<{ version: string }>;
  expect(migRows.map((r) => r.version)).toEqual(['001', '002', '003']);

  const cli = await apiJson(
    pilot,
    'POST',
    '/api/v1/clients',
    {
      ruc: '20512345671',
      razonSocial: 'Cliente Piloto S.A.C.',
      lifecycleStatus: 'ACTIVO',
      regimen: 'RG',
      plameMode: 'PLAME',
    },
    pilotTok,
  );
  const vault = await apiJson(
    pilot,
    'POST',
    `/api/v1/vault/client/${String(cli.data.id)}/entries`,
    {
      portalCode: 'SUNAT_SOL',
      label: 'SOL',
      usernamePlain: 'USR01',
      plaintextSecret: 'ClavePiura#99',
    },
    pilotTok,
  );
  expect(vault.status).toBe(201);
  await openServers.pop()!.stop();

  const fundador = issueSignedLicenseFile({
    encryptedKeyPath: kp.privateKeyPath,
    passphrase: 'ReleaseKeyPass#2026!',
    outputDir: wsLic.rootDir,
    planTier: 'FUNDADOR',
    billingCycle: 'PERPETUAL',
    studioName: 'Estudio Piloto Piura Real',
    studioRuc: '20100070970',
    issuedAt: nowIso,
  });

  const comm = await createEmbeddedServer({
    dbPath,
    identityDir: idDir,
    backupDir: bkpDir,
    port: 0,
    host: '127.0.0.1',
    enableMdns: false,
    vmk: Buffer.from(vmk),
    licenseMode: 'COMMERCIAL_SIGNED',
    vendorPublicKeySpkiPem: kp.publicKeyPem,
    keysDir: workspace.resolvePath('studio', 'lic-keys'),
    dpapiBackend: memDpapiBackend,
    nowProvider: () => new Date(nowIso),
  });
  openServers.push(comm);
  await comm.start();

  const login = await apiJson(comm, 'POST', '/api/v1/auth/login', {
    username: 'jefe_piura',
    password: 'PiuraPass#2026!',
    deviceId: 'srv-f4s3-01',
  });
  const tok = String(login.data.token);
  const act = await apiJson(
    comm,
    'POST',
    '/api/v1/license/activate',
    { licContentOrPath: fundador.licenseFilePath },
    tok,
  );
  expect(act.status).toBe(200);
  expect((act.data.status as { lifecycleState: string }).lifecycleState).toBe('ACTIVE');
  expect((act.data.status as { planTier: string }).planTier).toBe('FUNDADOR');

  const rev = await apiJson(
    comm,
    'POST',
    `/api/v1/vault/client/${String(cli.data.id)}/reveal`,
    { vaultEntryId: String(vault.data.id) },
    tok,
  );
  expect(rev.status).toBe(200);
  expect(rev.data.secretPlain).toBe('ClavePiura#99');
  expect(verifyAuditChain(comm.db).valid).toBe(true);
  expect(Date.now() - startMs).toBeLessThan(30 * 60_000);
}
