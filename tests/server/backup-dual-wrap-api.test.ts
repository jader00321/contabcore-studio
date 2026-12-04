import fs from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import type { DpapiBackend } from '../../apps/desktop/src/main/security/dpapi-vmk-store';
import { createEmbeddedServer, type EmbeddedServerHandle } from '../../apps/desktop/src/server';
import { readVmkAdminPasswordWrapFile } from '../../apps/desktop/src/server/crypto/admin-password-wrap';
import { generateRecoveryKey } from '../../apps/desktop/src/server/crypto/recovery-key';
import { generateEd25519Identity } from '../../apps/desktop/src/server/crypto/tls-identity';
import { createTempWorkspace, type TempWorkspaceHandle } from '../helpers/temp-workspace';

const memoryDpapi: DpapiBackend = {
  isEncryptionAvailable: () => true,
  encryptString: (plain) => Buffer.from(`dpapi:${plain}`, 'utf8'),
  decryptString: (cipher) => cipher.toString('utf8').replace(/^dpapi:/, ''),
};

describe('UAT-11A API Dual Key-Wrapping SUPERADMIN (Bootstrap, Login, PATCH y Recovery)', () => {
  const handles: Array<{ ws: TempWorkspaceHandle; server?: EmbeddedServerHandle }> = [];

  afterEach(async () => {
    while (handles.length > 0) {
      const h = handles.pop()!;
      if (h.server) await h.server.stop();
      h.ws.cleanup();
    }
  });

  it('sincroniza vmk_admin_password_wrap en bootstrap, login oportunista, PATCH clave, recover-superadmin y valida restore HTTP', async () => {
    const ws = createTempWorkspace('cc-uat11a-api-');
    const srvKeys = ws.resolvePath('keys');
    const recKey = generateRecoveryKey();
    const server = await createEmbeddedServer({
      dbPath: ws.resolvePath('data/contabcore.sqlite'),
      identityDir: ws.resolvePath('identity'),
      backupDir: ws.resolvePath('backups'),
      keysDir: srvKeys,
      dpapiBackend: memoryDpapi,
      backupRecoveryKey: recKey,
      port: 0,
      host: '127.0.0.1',
      enableMdns: false,
    });
    handles.push({ ws, server });

    const inj = async (method: 'POST' | 'PATCH', url: string, payload: unknown, token?: string) => {
      const r = await server.app.inject({
        method,
        url,
        payload: payload as Record<string, unknown>,
        headers: token ? { authorization: `Bearer ${token}` } : {},
      });
      return { status: r.statusCode, data: JSON.parse(r.body) as Record<string, unknown> };
    };

    const boot = await inj('POST', '/api/v1/studio/bootstrap', {
      studioName: 'Estudio Dual',
      studioRuc: '20100070970',
      downloadsRootPath: ws.resolvePath('dl'),
      admin: {
        username: 'jefe_dual',
        fullName: 'Jefe Dual',
        password: 'PassInicial#2026',
        pin: '4820',
      },
      serverDevice: {
        deviceId: 'srv-dual-01',
        deviceName: 'PC 1',
        publicKeyEd25519: generateEd25519Identity().serverIdentityPubBase64,
      },
    });
    expect(boot.status).toBe(201);
    const tok = String((boot.data.session as { token: string }).token);
    const bossId = String((boot.data.user as { id: string }).id);
    expect(readVmkAdminPasswordWrapFile(srvKeys)?.usernameNormalized).toBe('jefe_dual');

    // Simular estudio migrado desde 87378c2: login con PIN NO crea el sobre; login con contraseña SI lo crea
    fs.rmSync(path.join(srvKeys, 'vmk_admin_password_wrap.json'), { force: true });
    await inj('POST', '/api/v1/auth/login', {
      username: 'jefe_dual',
      pin: '4820',
      deviceId: 'srv-dual-01',
    });
    expect(readVmkAdminPasswordWrapFile(srvKeys)).toBeNull();
    await inj('POST', '/api/v1/auth/login', {
      username: 'jefe_dual',
      password: 'PassInicial#2026',
      deviceId: 'srv-dual-01',
    });
    expect(readVmkAdminPasswordWrapFile(srvKeys)?.usernameNormalized).toBe('jefe_dual');

    // Cambio de contraseña via PATCH /api/v1/users/:id actualiza el sobre antes del respaldo
    await inj('PATCH', `/api/v1/users/${bossId}`, { password: 'PassCambiada#2026' }, tok);
    const bak1 = await inj('POST', '/api/v1/backups/local', {}, tok);
    expect(bak1.status).toBe(201);

    expect(
      (
        await inj(
          'POST',
          '/api/v1/backups/restore',
          { ccbakPath: bak1.data.filePath, mode: 'PIN', pin: '4820' },
          tok,
        )
      ).status,
    ).toBe(400);
    expect(
      (
        await inj(
          'POST',
          '/api/v1/backups/restore',
          {
            ccbakPath: bak1.data.filePath,
            mode: 'ADMIN_PASSWORD',
            adminUsername: 'jefe_dual',
            adminPassword: 'PassInicial#2026',
          },
          tok,
        )
      ).status,
    ).toBe(400);

    const resNew = await inj(
      'POST',
      '/api/v1/backups/restore',
      {
        ccbakPath: bak1.data.filePath,
        mode: 'ADMIN_PASSWORD',
        adminUsername: 'jefe_dual',
        adminPassword: 'PassCambiada#2026',
      },
      tok,
    );
    expect(resNew.status).toBe(200);
    expect(resNew.data.integrityOk).toBe(true);

    // Recuperacion via Hoja de Resguardo (RESET) actualiza el sobre con la clave recuperada
    await inj('POST', '/api/v1/auth/recover-superadmin', {
      mode: 'RESET',
      recoveryKey: recKey,
      newPassword: 'PassRecuperada#2026',
      newPin: '',
    });
    const loginRec = await inj('POST', '/api/v1/auth/login', {
      username: 'jefe_dual',
      password: 'PassRecuperada#2026',
      deviceId: 'srv-dual-01',
    });
    const bak2 = await inj('POST', '/api/v1/backups/local', {}, String(loginRec.data.token));
    const resRec = await inj(
      'POST',
      '/api/v1/backups/restore',
      {
        ccbakPath: bak2.data.filePath,
        mode: 'ADMIN_PASSWORD',
        adminUsername: 'jefe_dual',
        adminPassword: 'PassRecuperada#2026',
      },
      String(loginRec.data.token),
    );
    expect(resRec.status).toBe(200);

    const auditMeta = server.db
      .prepare(
        "SELECT metadata_json FROM audit_logs WHERE event_type='BACKUP_RESTORED' ORDER BY seq DESC LIMIT 1",
      )
      .get() as { metadata_json: string };
    expect(auditMeta.metadata_json).toContain('ADMIN_PASSWORD');
    expect(auditMeta.metadata_json).not.toContain('PassRecuperada');
  }, 15_000);
});
