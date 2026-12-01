import crypto from 'node:crypto';
import type { UserRole } from '@contabcore/shared';
import { afterEach, describe, expect, it } from 'vitest';
import { createEmbeddedServer, type EmbeddedServerHandle } from '../../apps/desktop/src/server';
import { verifyAuditChain } from '../../apps/desktop/src/server/audit/audit-service';
import { generateEd25519Identity } from '../../apps/desktop/src/server/crypto/tls-identity';
import { Ed25519OfflineLicenseProvider } from '../../apps/desktop/src/server/licensing/ed25519-offline-provider';
import {
  getDefaultFeaturesForPlan,
  signLicensePayload,
} from '../../apps/desktop/src/server/licensing/license-crypto';
import { createTempWorkspace, type TempWorkspaceHandle } from '../helpers/temp-workspace';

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

describe('F4-S1 Zero-Trust Feature Flags INICIAL, limite nodos y RBAC activacion', () => {
  const handles: Array<{ ws: TempWorkspaceHandle; server?: EmbeddedServerHandle }> = [];

  afterEach(async () => {
    while (handles.length > 0) {
      const h = handles.pop()!;
      if (h.server) await h.server.stop();
      h.ws.cleanup();
    }
  });

  it('impone limite 3 dispositivos (403 LICENSE_NODE_LIMIT_REACHED), feature flags INICIAL y RBAC SUPERADMIN', async () => {
    const ws = createTempWorkspace('f4s1-flags-');
    const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519');
    const pubPem = publicKey.export({ type: 'spki', format: 'pem' }).toString();
    const nowIso = '2026-11-30T14:00:00.000Z';

    const server = await createEmbeddedServer({
      dbPath: ws.resolvePath('data', 'contabcore.sqlite'),
      identityDir: ws.resolvePath('identity'),
      backupDir: ws.resolvePath('backups'),
      port: 0,
      host: '127.0.0.1',
      enableMdns: false,
      nowProvider: () => new Date(nowIso),
      licenseManagerFactory: (db) =>
        new Ed25519OfflineLicenseProvider(db, {
          vendorPublicKeySpkiPem: pubPem,
          nowProvider: () => new Date(nowIso),
        }),
    });
    handles.push({ ws, server });
    await server.start();

    const boot = await callApi(server, 'POST', '/api/v1/studio/bootstrap', {
      studioName: 'Micro Estudio Inicial Piura',
      studioRuc: '20100070970',
      downloadsRootPath: ws.resolvePath('Carpeta_Estudio'),
      admin: { username: 'boss_init', fullName: 'Jefe Inicial', password: 'MasterPass#2026' },
      serverDevice: {
        deviceId: 'srv-init-01',
        deviceName: 'PC Principal',
        publicKeyEd25519: generateEd25519Identity().serverIdentityPubBase64,
      },
    });
    expect(boot.status).toBe(201);
    const tokens = { SUPERADMIN: String((boot.data.session as { token: string }).token) } as Record<
      UserRole,
      string
    >;

    const roleSpecs: ReadonlyArray<[string, UserRole, boolean, string, string]> = [
      ['op_init', 'OPERATIONAL_ADMIN', true, 'SUPERVISED', 'FULL_READONLY'],
      ['rem_init', 'TRUSTED_REMOTE_ADMIN', true, 'ASSIGNED', 'FULL_READONLY'],
      ['wrk_init', 'ACCOUNTANT_WORKER', false, 'NONE', 'DIRECTORY_ONLY'],
      ['tech_init', 'TECH_SUPPORT', false, 'NONE', 'DISABLED'],
    ];
    for (const [
      username,
      role,
      canViewSecretsDirect,
      secretScope,
      offlineCachePolicy,
    ] of roleSpecs) {
      await callApi(
        server,
        'POST',
        '/api/v1/users',
        {
          username,
          fullName: username,
          role,
          password: 'RolePass#2026!',
          canViewSecretsDirect,
          secretScope,
          offlineCachePolicy,
        },
        tokens.SUPERADMIN,
      );
      const login = await callApi(server, 'POST', '/api/v1/auth/login', {
        username,
        password: 'RolePass#2026!',
        deviceId: 'srv-init-01',
      });
      tokens[role] = String(login.data.token);
    }

    const inicialLic = signLicensePayload(
      {
        schemaVersion: 1,
        licenseId: crypto.randomUUID(),
        planTier: 'INICIAL',
        studioName: 'Micro Estudio Inicial Piura',
        studioRuc: '20100070970',
        maxPairedDevices: 3,
        maxActiveUsers: 5,
        billingCycle: 'ANNUAL',
        issuedAt: '2026-11-01T00:00:00.000Z',
        expiresAt: '2027-11-01T23:59:59.000Z',
        graceDays: 7,
        serverHardwareBinding: { mode: 'OPTIONAL', allowDisasterRecoveryGraceHours: 168 },
        features: getDefaultFeaturesForPlan('INICIAL'),
      },
      privateKey,
    );

    for (const role of [
      'OPERATIONAL_ADMIN',
      'TRUSTED_REMOTE_ADMIN',
      'ACCOUNTANT_WORKER',
      'TECH_SUPPORT',
    ] as const) {
      const deniedAct = await callApi(
        server,
        'POST',
        '/api/v1/license/activate',
        { licContentOrPath: JSON.stringify(inicialLic) },
        tokens[role],
      );
      expect(deniedAct.status).toBe(403);
      const deniedTrial = await callApi(
        server,
        'POST',
        '/api/v1/license/start-trial',
        {},
        tokens[role],
      );
      expect(deniedTrial.status).toBe(403);
    }

    const activated = await callApi(
      server,
      'POST',
      '/api/v1/license/activate',
      { licContentOrPath: JSON.stringify(inicialLic) },
      tokens.SUPERADMIN,
    );
    expect(activated.status).toBe(200);
    expect((activated.data.status as { planTier: string }).planTier).toBe('INICIAL');

    // Ya existe 1 dispositivo (SERVER_MAIN). Emparejar el 2.o (cnt -> 2).
    const c2 = await callApi(server, 'POST', '/api/v1/pairing/code', {}, tokens.SUPERADMIN);
    expect(c2.status).toBe(200);
    const p2 = await callApi(server, 'POST', '/api/v1/pairing/complete', {
      pairingCode: c2.data.code,
      deviceId: 'client-lan-02',
      deviceName: 'PC Auxiliar 2',
      nodeRole: 'CLIENT_LAN',
      publicKeyEd25519: generateEd25519Identity().serverIdentityPubBase64,
    });
    expect(p2.status).toBe(200);

    // Emitir codigo cuando hay 2 dispositivos, registrar 3.o manualmente y validar rechazo del 4.o en /pairing/complete
    const c3 = await callApi(server, 'POST', '/api/v1/pairing/code', {}, tokens.SUPERADMIN);
    expect(c3.status).toBe(200);
    const p3 = await callApi(server, 'POST', '/api/v1/pairing/complete', {
      pairingCode: c3.data.code,
      deviceId: 'client-lan-03',
      deviceName: 'PC Auxiliar 3',
      nodeRole: 'CLIENT_LAN',
      publicKeyEd25519: generateEd25519Identity().serverIdentityPubBase64,
    });
    expect(p3.status).toBe(200);

    // Ahora hay 3 dispositivos activos: solicitar nuevo codigo falla con 403 LICENSE_NODE_LIMIT_REACHED
    const c4Denied = await callApi(server, 'POST', '/api/v1/pairing/code', {}, tokens.SUPERADMIN);
    expect(c4Denied.status).toBe(403);
    expect(c4Denied.data.error).toBe('LICENSE_NODE_LIMIT_REACHED');

    // Y si un codigo fue emitido antes de llenar el 3.er cupo, /pairing/complete tambien rechaza el 4.o dispositivo
    server.db.prepare("DELETE FROM paired_devices WHERE device_id = 'client-lan-03'").run();
    const cPreIssued = await callApi(server, 'POST', '/api/v1/pairing/code', {}, tokens.SUPERADMIN);
    expect(cPreIssued.status).toBe(200);
    server.db
      .prepare(
        "INSERT INTO paired_devices (id, device_id, device_name, node_role, public_key_ed25519, is_revoked, created_at, updated_at, sync_seq) VALUES (?, 'client-lan-03-re', 'PC 3', 'CLIENT_LAN', ?, 0, ?, ?, 99)",
      )
      .run(crypto.randomUUID(), generateEd25519Identity().serverIdentityPubBase64, nowIso, nowIso);
    const p4CompleteDenied = await callApi(server, 'POST', '/api/v1/pairing/complete', {
      pairingCode: cPreIssued.data.code,
      deviceId: 'client-lan-04',
      deviceName: 'PC 4 Excedida',
      nodeRole: 'CLIENT_LAN',
      publicKeyEd25519: generateEd25519Identity().serverIdentityPubBase64,
    });
    expect(p4CompleteDenied.status).toBe(403);
    expect(p4CompleteDenied.data.error).toBe('LICENSE_NODE_LIMIT_REACHED');

    // Rutas deshabilitadas en plan INICIAL retornan 403 LICENSE_FEATURE_DISABLED
    const passBlocked = await callApi(
      server,
      'POST',
      '/api/v1/passes/request',
      {
        clientId: crypto.randomUUID(),
        vaultEntryId: crypto.randomUUID(),
        durationPreset: '15_MIN',
        reason: 'Acceso temporal',
      },
      tokens.ACCOUNTANT_WORKER,
    );
    expect(passBlocked.status).toBe(403);
    expect(passBlocked.data.error).toBe('LICENSE_FEATURE_DISABLED');

    const findingBlocked = await callApi(
      server,
      'POST',
      '/api/v1/findings',
      {
        clientId: crypto.randomUUID(),
        category: 'OTRO',
        severity: 'BAJA',
        title: 'Hallazgo prueba',
        description: 'Detalle hallazgo prueba',
      },
      tokens.ACCOUNTANT_WORKER,
    );
    expect(findingBlocked.status).toBe(403);
    expect(findingBlocked.data.error).toBe('LICENSE_FEATURE_DISABLED');

    const syncBlocked = await callApi(
      server,
      'GET',
      '/api/v1/sync/snapshot',
      undefined,
      tokens.OPERATIONAL_ADMIN,
    );
    expect(syncBlocked.status).toBe(403);
    expect(syncBlocked.data.error).toBe('LICENSE_FEATURE_DISABLED');

    const driveBlocked = await callApi(
      server,
      'POST',
      '/api/v1/backups/drive/auth-url',
      {},
      tokens.SUPERADMIN,
    );
    expect(driveBlocked.status).toBe(403);
    expect(driveBlocked.data.error).toBe('LICENSE_FEATURE_DISABLED');

    // Funciones habilitadas en INICIAL funcionan normalmente
    const cliOk = await callApi(
      server,
      'POST',
      '/api/v1/clients',
      {
        ruc: '20100070970',
        razonSocial: 'CARTERA INICIAL SAC',
        lifecycleStatus: 'ACTIVO',
        regimen: 'RMT',
      },
      tokens.SUPERADMIN,
    );
    expect(cliOk.status).toBe(201);
    expect(
      (await callApi(server, 'GET', '/api/v1/clients', undefined, tokens.SUPERADMIN)).status,
    ).toBe(200);
    expect(
      (await callApi(server, 'POST', '/api/v1/backups/local', {}, tokens.SUPERADMIN)).status,
    ).toBe(201);

    expect(verifyAuditChain(server.db).valid).toBe(true);
  });
});
