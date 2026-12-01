import crypto from 'node:crypto';
import fs from 'node:fs';
import type { DpapiBackend } from '../../apps/desktop/src/main/security/dpapi-vmk-store';
import { createDpapiLicenseAnchorsStore } from '../../apps/desktop/src/main/security/dpapi-license-anchors';
import { afterEach, describe, expect, it } from 'vitest';
import { createEmbeddedServer, type EmbeddedServerHandle } from '../../apps/desktop/src/server';
import { generateEd25519Identity } from '../../apps/desktop/src/server/crypto/tls-identity';
import { Ed25519OfflineLicenseProvider } from '../../apps/desktop/src/server/licensing/ed25519-offline-provider';
import {
  getDefaultFeaturesForPlan,
  signLicensePayload,
} from '../../apps/desktop/src/server/licensing/license-crypto';
import { createTempWorkspace, type TempWorkspaceHandle } from '../helpers/temp-workspace';

const memoryDpapi: DpapiBackend = {
  isEncryptionAvailable: () => true,
  encryptString: (plain) => Buffer.from(Buffer.from(plain, 'utf8').toString('hex'), 'utf8'),
  decryptString: (cipher) => Buffer.from(cipher.toString('utf8'), 'hex').toString('utf8'),
};

async function callApi(
  server: EmbeddedServerHandle,
  method: 'GET' | 'POST',
  url: string,
  payload?: unknown,
  token?: string,
) {
  const res = await server.app.inject({
    method,
    url,
    headers: token ? { authorization: `Bearer ${token}` } : {},
    payload: payload as Record<string, unknown> | undefined,
  });
  return {
    status: res.statusCode,
    data: (res.body ? JSON.parse(res.body) : {}) as Record<string, unknown>,
  };
}

describe('F4-S1 Proteccion anti-manipulacion de reloj (NTP <= 5 min vs regresion > 5 min)', () => {
  const handles: Array<{ ws: TempWorkspaceHandle; server?: EmbeddedServerHandle }> = [];

  afterEach(async () => {
    while (handles.length > 0) {
      const h = handles.pop()!;
      if (h.server) await h.server.stop();
      h.ws.cleanup();
    }
  });

  it('tolera retroceso NTP de -3 min y bloquea -2 h / -30 d recuperandose al restaurar reloj real', async () => {
    const ws = createTempWorkspace('f4s1-clock-');
    const keysDir = ws.resolvePath('keys');
    const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519');
    const pubPem = publicKey.export({ type: 'spki', format: 'pem' }).toString();

    const baseTimeMs = Date.parse('2026-11-30T12:00:00.000Z');
    let nowMs = baseTimeMs;

    const server = await createEmbeddedServer({
      dbPath: ws.resolvePath('data', 'contabcore.sqlite'),
      identityDir: ws.resolvePath('identity'),
      port: 0,
      host: '127.0.0.1',
      enableMdns: false,
      nowProvider: () => new Date(nowMs),
      licenseManagerFactory: (db) =>
        new Ed25519OfflineLicenseProvider(db, {
          vendorPublicKeySpkiPem: pubPem,
          dpapiAnchors: createDpapiLicenseAnchorsStore({ keysDir, dpapiBackend: memoryDpapi }),
          nowProvider: () => new Date(nowMs),
        }),
    });
    handles.push({ ws, server });
    await server.start();

    const boot = await callApi(server, 'POST', '/api/v1/studio/bootstrap', {
      studioName: 'Estudio Reloj Piura',
      studioRuc: '20100070970',
      downloadsRootPath: ws.resolvePath('Carpeta_Estudio'),
      admin: { username: 'boss_clock', fullName: 'Jefe Reloj', password: 'MasterPass#2026' },
      serverDevice: {
        deviceId: 'srv-clock-01',
        deviceName: 'PC Principal',
        publicKeyEd25519: generateEd25519Identity().serverIdentityPubBase64,
      },
    });
    expect(boot.status).toBe(201);
    const bossToken = String((boot.data.session as { token: string }).token);

    const lic = signLicensePayload(
      {
        schemaVersion: 1,
        licenseId: crypto.randomUUID(),
        planTier: 'ESTUDIO_PRO',
        studioName: 'Estudio Reloj Piura',
        studioRuc: '20100070970',
        maxPairedDevices: 12,
        maxActiveUsers: 15,
        billingCycle: 'ANNUAL',
        issuedAt: '2026-11-01T00:00:00.000Z',
        expiresAt: '2027-11-01T23:59:59.000Z',
        graceDays: 7,
        serverHardwareBinding: { mode: 'OPTIONAL', allowDisasterRecoveryGraceHours: 168 },
        features: getDefaultFeaturesForPlan('ESTUDIO_PRO'),
      },
      privateKey,
    );
    const act = await callApi(
      server,
      'POST',
      '/api/v1/license/activate',
      { licContentOrPath: JSON.stringify(lic) },
      bossToken,
    );
    expect(act.status).toBe(200);
    expect(fs.existsSync(ws.resolvePath('keys', 'clock_anchor.dpapi'))).toBe(true);

    // 1. Retroceso benigno NTP de -3 min (<= 5 min)
    nowMs = baseTimeMs - 3 * 60_000;
    const ntpOk = await callApi(server, 'GET', '/api/v1/license/status', undefined, bossToken);
    expect(ntpOk.status).toBe(200);
    expect(ntpOk.data.clockTamperDetected).toBe(false);
    const cliOk = await callApi(
      server,
      'POST',
      '/api/v1/clients',
      {
        ruc: '20100070970',
        razonSocial: 'NTP BENIGNO SAC',
        lifecycleStatus: 'ACTIVO',
        regimen: 'RMT',
      },
      bossToken,
    );
    expect(cliOk.status).toBe(201);

    // 2. Retroceso malicioso de -2 horas (> 5 min)
    nowMs = baseTimeMs - 2 * 3_600_000;
    const tamper2h = await callApi(server, 'GET', '/api/v1/license/status', undefined, bossToken);
    expect(tamper2h.data.clockTamperDetected).toBe(true);
    const blk1 = await callApi(
      server,
      'POST',
      '/api/v1/clients',
      {
        ruc: null,
        razonSocial: 'BLOQUEADO 2H',
        lifecycleStatus: 'EN_TRAMITE',
        regimen: 'SIN_REGIMEN',
      },
      bossToken,
    );
    expect(blk1.status).toBe(403);
    expect(blk1.data.error).toBe('LICENSE_CLOCK_TAMPER');

    // 3. Retroceso malicioso de -30 dias y bloqueo de activacion con CLOCK_ROLLBACK
    nowMs = baseTimeMs - 30 * 24 * 3_600_000;
    const tamper30d = await callApi(server, 'GET', '/api/v1/license/status', undefined, bossToken);
    expect(tamper30d.data.clockTamperDetected).toBe(true);
    const blkPass = await callApi(
      server,
      'POST',
      '/api/v1/passes/request',
      {
        clientId: cliOk.data.id,
        vaultEntryId: crypto.randomUUID(),
        durationPreset: '15_MIN',
        reason: 'Prueba con reloj adulterado',
      },
      bossToken,
    );
    expect(blkPass.status).toBe(403);
    expect(blkPass.data.error).toBe('LICENSE_CLOCK_TAMPER');

    const rollbackAct = await callApi(
      server,
      'POST',
      '/api/v1/license/activate',
      { licContentOrPath: JSON.stringify(lic) },
      bossToken,
    );
    expect(rollbackAct.status).toBe(403);
    expect(rollbackAct.data.errorCode).toBe('CLOCK_ROLLBACK');

    // 4. Restaurar reloj real -> recuperacion automatica sin bloqueo
    nowMs = baseTimeMs + 60_000;
    const recovered = await callApi(server, 'GET', '/api/v1/license/status', undefined, bossToken);
    expect(recovered.data.clockTamperDetected).toBe(false);
    const cliAfter = await callApi(
      server,
      'POST',
      '/api/v1/clients',
      {
        ruc: '20600000013',
        razonSocial: 'RECUPERADO SAC',
        lifecycleStatus: 'ACTIVO',
        regimen: 'RG',
      },
      bossToken,
    );
    expect(cliAfter.status).toBe(201);
  });
});
