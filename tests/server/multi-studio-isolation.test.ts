import crypto from 'node:crypto';
import fs from 'node:fs';
import { PortableSchedulesBundleSchema, PortableTemplatesBundleSchema } from '@contabcore/shared';
import { afterEach, describe, expect, it } from 'vitest';
import { verifyAuditChain } from '../../apps/desktop/src/server/audit/audit-service';
import { VaultCipherError } from '../../apps/desktop/src/server/crypto/vault-cipher';
import { createEmbeddedServer, type EmbeddedServerHandle } from '../../apps/desktop/src/server';
import { Ed25519OfflineLicenseProvider } from '../../apps/desktop/src/server/licensing/ed25519-offline-provider';
import {
  generateEncryptedVendorKeypair,
  issueSignedLicenseFile,
  verifySignedLicenseFile,
} from '../../tools/license-keygen/index';
import { createTempWorkspace, type TempWorkspaceHandle } from '../helpers/temp-workspace';
import { apiJson, bootStudio, decryptRowWithKey, seedPilotStudioA } from './multi-studio-fixtures';

const VENDOR_PASS = 'VendorMasterKey#2026!';
const NOW_ISO = '2026-11-30T15:00:00.000Z';

describe('F4-S2 Keygen aislado, Aislamiento Multi-Estudio, Transicion FUNDADOR y Portabilidad .cctpl/.ccsched', () => {
  const workspaces: TempWorkspaceHandle[] = [];
  const servers: EmbeddedServerHandle[] = [];

  afterEach(async () => {
    while (servers.length > 0) await servers.pop()!.stop();
    while (workspaces.length > 0) workspaces.pop()!.cleanup();
  });

  it('aisla llaves privadas cifradas, emite FUNDADOR/ESTUDIO_PRO, separa VMKs y porta .cctpl/.ccsched', async () => {
    const wsKeys = createTempWorkspace('f4s2-keys-');
    const wsIssued = createTempWorkspace('f4s2-lics-');
    const wsA = createTempWorkspace('f4s2-studio-a-');
    const wsB = createTempWorkspace('f4s2-studio-b-');
    workspaces.push(wsKeys, wsIssued, wsA, wsB);

    const keypair = generateEncryptedVendorKeypair({
      outputDir: wsKeys.rootDir,
      passphrase: VENDOR_PASS,
      nowUtc: new Date(NOW_ISO),
    });
    const encText = fs.readFileSync(keypair.privateKeyPath, 'utf8');
    expect(encText).not.toContain('PRIVATE KEY');
    expect(encText).toContain('"aes-256-gcm"');
    expect(() =>
      issueSignedLicenseFile({
        encryptedKeyPath: keypair.privateKeyPath,
        passphrase: 'WrongVendorPassword!',
        outputDir: wsIssued.rootDir,
        planTier: 'FUNDADOR',
        studioName: 'Estudio Contable Piura A',
        studioRuc: '20100070970',
      }),
    ).toThrow();

    const licFundadorA = issueSignedLicenseFile({
      encryptedKeyPath: keypair.privateKeyPath,
      passphrase: VENDOR_PASS,
      outputDir: wsIssued.rootDir,
      planTier: 'FUNDADOR',
      billingCycle: 'PERPETUAL',
      studioName: 'Estudio Contable Piura A',
      studioRuc: '20100070970',
      issuedAt: NOW_ISO,
    });
    const licProB = issueSignedLicenseFile({
      encryptedKeyPath: keypair.privateKeyPath,
      passphrase: VENDOR_PASS,
      outputDir: wsIssued.rootDir,
      planTier: 'ESTUDIO_PRO',
      billingCycle: 'ANNUAL',
      studioName: 'Estudio Contable Trujillo B',
      studioRuc: '20600000013',
      issuedAt: NOW_ISO,
    });
    expect(
      verifySignedLicenseFile({
        licensePathOrContent: licFundadorA.licenseFilePath,
        publicKeyPathOrPem: keypair.publicKeyPath,
      }).valid,
    ).toBe(true);
    expect(
      verifySignedLicenseFile({
        licensePathOrContent: licProB.licenseFilePath,
        publicKeyPathOrPem: keypair.publicKeyPath,
      }).valid,
    ).toBe(true);

    const ledger = fs
      .readFileSync(licFundadorA.ledgerPath, 'utf8')
      .trim()
      .split('\n')
      .map((l) => JSON.parse(l) as { planTier: string });
    expect(ledger.map((e) => e.planTier)).toEqual(['FUNDADOR', 'ESTUDIO_PRO']);

    const [vmkA, vmkB] = [crypto.randomBytes(32), crypto.randomBytes(32)];
    const dbPathA = wsA.resolvePath('data', 'contabcore.sqlite');
    const idDirA = wsA.resolvePath('identity');

    const pilotA = await createEmbeddedServer({
      dbPath: dbPathA,
      identityDir: idDirA,
      backupDir: wsA.resolvePath('backups'),
      port: 0,
      host: '127.0.0.1',
      enableMdns: false,
      vmk: Buffer.from(vmkA),
      nowProvider: () => new Date(NOW_ISO),
    });
    servers.push(pilotA);
    await pilotA.start();
    const { adminAUserId, clientAId, vaultEntryId } = await seedPilotStudioA(pilotA, wsA, NOW_ISO);
    await servers.pop()!.stop();

    const mkProvider = (db: EmbeddedServerHandle['db']) =>
      new Ed25519OfflineLicenseProvider(db, {
        vendorPublicKeySpkiPem: keypair.publicKeyPem,
        nowProvider: () => new Date(NOW_ISO),
      });
    const serverA = await createEmbeddedServer({
      dbPath: dbPathA,
      identityDir: idDirA,
      backupDir: wsA.resolvePath('backups'),
      port: 0,
      host: '127.0.0.1',
      enableMdns: false,
      vmk: Buffer.from(vmkA),
      nowProvider: () => new Date(NOW_ISO),
      licenseManagerFactory: mkProvider,
    });
    const serverB = await createEmbeddedServer({
      dbPath: wsB.resolvePath('data', 'contabcore.sqlite'),
      identityDir: wsB.resolvePath('identity'),
      backupDir: wsB.resolvePath('backups'),
      port: 0,
      host: '127.0.0.1',
      enableMdns: false,
      vmk: Buffer.from(vmkB),
      nowProvider: () => new Date(NOW_ISO),
      licenseManagerFactory: mkProvider,
    });
    servers.push(serverA, serverB);
    await Promise.all([serverA.start(), serverB.start()]);

    const loginA = await apiJson(serverA, 'POST', '/api/v1/auth/login', {
      username: 'jefe_piura',
      password: 'StudioPass#2026!',
      deviceId: 'srv-piura-a-01',
    });
    const tokenA = String(loginA.data.token);
    const { userId: adminBUserId, token: tokenB } = await bootStudio(
      serverB,
      wsB,
      'Estudio Contable Trujillo B',
      '20600000013',
      'jefe_trujillo',
      'srv-trujillo-b-01',
    );
    expect(adminAUserId).not.toBe(adminBUserId);

    const actA = await apiJson(
      serverA,
      'POST',
      '/api/v1/license/activate',
      { licContentOrPath: licFundadorA.licenseFilePath },
      tokenA,
    );
    expect(actA.status).toBe(200);
    expect((actA.data.status as { lifecycleState: string }).lifecycleState).toBe('ACTIVE');
    expect((actA.data.status as { planTier: string }).planTier).toBe('FUNDADOR');
    expect((actA.data.status as { expiresAt: string | null }).expiresAt).toBeNull();

    const actB = await apiJson(
      serverB,
      'POST',
      '/api/v1/license/activate',
      { licContentOrPath: licProB.licenseFilePath },
      tokenB,
    );
    expect(actB.status).toBe(200);
    expect((actB.data.status as { planTier: string }).planTier).toBe('ESTUDIO_PRO');

    const clientsA = await apiJson(serverA, 'GET', '/api/v1/clients', undefined, tokenA);
    expect((clientsA.data.items as Array<{ id: string }>).map((c) => c.id)).toContain(clientAId);
    const revealRes = await apiJson(
      serverA,
      'POST',
      `/api/v1/vault/client/${clientAId}/reveal`,
      { vaultEntryId },
      tokenA,
    );
    expect(revealRes.status).toBe(200);
    expect(revealRes.data.secretPlain).toBe('SolPiuraSecreto!26');

    const badAccent = await apiJson(
      serverA,
      'PUT',
      '/api/v1/studio/settings',
      { brandAccentHex: '#FACC15' },
      tokenA,
    );
    expect(badAccent.status).toBe(400);
    expect(badAccent.data.error).toBe('INVALID_BRAND_ACCENT_CONTRAST');

    const putA = await apiJson(
      serverA,
      'PUT',
      '/api/v1/studio/settings',
      { brandAccentHex: '#047857' },
      tokenA,
    );
    const putB = await apiJson(
      serverB,
      'PUT',
      '/api/v1/studio/settings',
      { brandAccentHex: '#1E293B' },
      tokenB,
    );
    expect(putA.data.brandAccentHex).toBe('#047857');
    expect(putB.data.brandAccentHex).toBe('#1E293B');
    const getA = await apiJson(serverA, 'GET', '/api/v1/studio/settings', undefined, tokenA);
    const getB = await apiJson(serverB, 'GET', '/api/v1/studio/settings', undefined, tokenB);
    expect(getA.data.brandAccentHex).toBe('#047857');
    expect(getB.data.brandAccentHex).toBe('#1E293B');

    const vaultRowA = serverA.db
      .prepare(
        'SELECT id, client_id, portal_code, secret_ciphertext, secret_iv, secret_auth_tag, key_version FROM vault_entries WHERE id = ?',
      )
      .get(vaultEntryId) as Record<string, unknown>;
    expect(decryptRowWithKey(vmkA, vaultRowA).toString('utf8')).toBe('SolPiuraSecreto!26');
    let decryptErr = '';
    try {
      decryptRowWithKey(vmkB, vaultRowA);
    } catch (err) {
      decryptErr = err instanceof VaultCipherError ? err.code : '';
    }
    expect(decryptErr).toBe('VAULT_DECRYPT_AUTH_FAILED');

    const expTpl = await apiJson(
      serverA,
      'GET',
      '/api/v1/portability/templates/export',
      undefined,
      tokenA,
    );
    const tplBundle = PortableTemplatesBundleSchema.parse(expTpl.data);
    const tplRaw = JSON.stringify(tplBundle);
    expect(tplRaw).not.toContain('20512345671');
    expect(tplRaw).not.toContain('SolPiuraSecreto!26');
    expect(tplRaw).not.toContain(adminAUserId);

    const expSched = await apiJson(
      serverA,
      'GET',
      '/api/v1/portability/schedules/2026/export',
      undefined,
      tokenA,
    );
    const schedBundle = PortableSchedulesBundleSchema.parse(expSched.data);

    const impTplB = await apiJson(
      serverB,
      'POST',
      '/api/v1/portability/templates/import',
      tplBundle,
      tokenB,
    );
    expect(impTplB.status).toBe(200);
    expect(impTplB.data.importedCount).toBe(1);
    expect(impTplB.data.createdCustomFieldsCount).toBe(1);
    const destTpl = serverB.db
      .prepare('SELECT created_by FROM import_templates WHERE name = ?')
      .get('Plantilla Estudio Piura v1') as { created_by: string };
    expect(destTpl.created_by).toBe(adminBUserId);

    const impSchedB = await apiJson(
      serverB,
      'POST',
      '/api/v1/portability/schedules/import',
      schedBundle,
      tokenB,
    );
    expect(impSchedB.status).toBe(200);
    expect(impSchedB.data.upsertedCount).toBe(2);
    const destScheds = serverB.db
      .prepare('SELECT updated_by FROM sunat_schedules WHERE fiscal_year = 2026')
      .all() as Array<{ updated_by: string }>;
    expect(destScheds.every((r) => r.updated_by === adminBUserId)).toBe(true);
    expect(verifyAuditChain(serverA.db).valid).toBe(true);
    expect(verifyAuditChain(serverB.db).valid).toBe(true);
  });
});
