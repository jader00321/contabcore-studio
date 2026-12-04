import crypto from 'node:crypto';
import fs from 'node:fs';
import { afterEach, describe, expect, it } from 'vitest';
import { probeServerHealthConnection } from '../../apps/desktop/src/main/ipc/network-probe';
import type { DpapiBackend } from '../../apps/desktop/src/main/security/dpapi-vmk-store';
import { createEmbeddedServer, type EmbeddedServerHandle } from '../../apps/desktop/src/server';
import { generateRecoveryKey } from '../../apps/desktop/src/server/crypto/recovery-key';
import { generateEd25519Identity } from '../../apps/desktop/src/server/crypto/tls-identity';
import { createTempWorkspace, type TempWorkspaceHandle } from '../helpers/temp-workspace';

const DEV_ID = 'srv-recovery-01';
const memDpapi: DpapiBackend = {
  isEncryptionAvailable: () => true,
  encryptString: (p) => Buffer.from(Buffer.from(p, 'utf8').toString('hex'), 'utf8'),
  decryptString: (c) => Buffer.from(c.toString('utf8'), 'hex').toString('utf8'),
};

async function api(
  s: EmbeddedServerHandle,
  method: 'GET' | 'POST',
  url: string,
  payload?: unknown,
  opts?: { token?: string; remoteAddress?: string },
) {
  const res = await s.app.inject({
    method,
    url,
    remoteAddress: opts?.remoteAddress,
    headers: opts?.token ? { authorization: `Bearer ${opts.token}` } : {},
    payload: payload as Record<string, unknown> | undefined,
  });
  return {
    status: res.statusCode,
    data: (res.body ? JSON.parse(res.body) : {}) as Record<string, unknown>,
  };
}

describe('UAT-10A Recuperación SUPERADMIN in-place y sonda HTTPS de conectividad', () => {
  const handles: Array<{ ws: TempWorkspaceHandle; server?: EmbeddedServerHandle }> = [];
  afterEach(async () => {
    while (handles.length > 0) {
      const h = handles.pop()!;
      if (h.server) await h.server.stop();
      h.ws.cleanup();
    }
  });

  async function bootWithKeys() {
    const ws = createTempWorkspace('cc-uat10a-rec-');
    const recoveryKey = generateRecoveryKey();
    const keysDir = ws.resolvePath('keys');
    const server = await createEmbeddedServer({
      dbPath: ws.resolvePath('data/contabcore.sqlite'),
      identityDir: ws.resolvePath('identity'),
      backupDir: ws.resolvePath('backups'),
      keysDir,
      dpapiBackend: memDpapi,
      backupRecoveryKey: recoveryKey,
      vmk: crypto.randomBytes(32),
      port: 0,
      host: '127.0.0.1',
      enableMdns: false,
    });
    handles.push({ ws, server });
    const started = await server.start();

    const boot = await api(server, 'POST', '/api/v1/studio/bootstrap', {
      studioName: 'Estudio Contable Prueba S.A.C.',
      studioRuc: '20600000013',
      downloadsRootPath: ws.resolvePath('Descargas'),
      admin: {
        username: 'jefe_recupera',
        fullName: 'Carlos Mendoza Jefe',
        password: 'OldPassword#2026',
        pin: '4820',
      },
      serverDevice: {
        deviceId: DEV_ID,
        deviceName: 'PC Principal',
        publicKeyEd25519: generateEd25519Identity().serverIdentityPubBase64,
      },
    });
    expect(boot.status).toBe(201);
    const token = String((boot.data.session as { token: string }).token);
    const adminId = String((boot.data.user as { id: string }).id);
    return { server, started, recoveryKey, keysDir, token, adminId };
  }

  it('valida loopback, llave 256-bit, PIN conservado/desbloqueado, cambio de PIN, revocación e integridad BD', async () => {
    const { server, recoveryKey, keysDir, token, adminId } = await bootWithKeys();
    expect(fs.existsSync(`${keysDir}/vmk_recovery_wrap.json`)).toBe(true);

    const cli = await api(
      server,
      'POST',
      '/api/v1/clients',
      {
        ruc: '20600000013',
        razonSocial: 'Contribuyente Protegido SAC',
        lifecycleStatus: 'ACTIVO',
        regimen: 'RG',
      },
      { token },
    );
    expect(cli.status).toBe(201);

    server.db
      .prepare('UPDATE users SET pin_failed_attempts = 5, pin_locked_until = ? WHERE id = ?')
      .run('2099-12-31T00:00:00.000Z', adminId);

    const rem = await api(
      server,
      'POST',
      '/api/v1/auth/recover-superadmin',
      { mode: 'VERIFY', recoveryKey },
      { remoteAddress: '192.168.1.44' },
    );
    expect(rem.status).toBe(403);
    expect(rem.data.error).toBe('RECOVERY_NOT_ALLOWED_REMOTE');

    const bad = await api(server, 'POST', '/api/v1/auth/recover-superadmin', {
      mode: 'VERIFY',
      recoveryKey:
        '0000-0000-0000-0000-0000-0000-0000-0000-0000-0000-0000-0000-0000-0000-0000-0000',
    });
    expect(bad.status).toBe(403);
    expect(bad.data.error).toBe('INVALID_RECOVERY_KEY');

    const messyKey = recoveryKey.toLowerCase().replace(/-/g, ' ');
    const verifyRes = await api(server, 'POST', '/api/v1/auth/recover-superadmin', {
      mode: 'VERIFY',
      recoveryKey: messyKey,
    });
    expect(verifyRes.status).toBe(200);
    expect(verifyRes.data).toEqual({
      ok: true,
      mode: 'VERIFY',
      verified: true,
      superadminUsername: 'jefe_recupera',
      superadminFullName: 'Carlos Mendoza Jefe',
    });

    const resetKeep = await api(server, 'POST', '/api/v1/auth/recover-superadmin', {
      mode: 'RESET',
      recoveryKey: messyKey,
      newPassword: 'NewMasterPassword#2026',
      newPin: '',
    });
    expect(resetKeep.status).toBe(200);
    expect(resetKeep.data.username).toBe('jefe_recupera');

    expect((await api(server, 'GET', '/api/v1/clients', undefined, { token })).status).toBe(401);
    expect(
      (
        await api(server, 'POST', '/api/v1/auth/login', {
          username: 'jefe_recupera',
          password: 'OldPassword#2026',
          deviceId: DEV_ID,
        })
      ).status,
    ).toBe(401);
    expect(
      (
        await api(server, 'POST', '/api/v1/auth/login', {
          username: 'jefe_recupera',
          password: 'NewMasterPassword#2026',
          deviceId: DEV_ID,
        })
      ).status,
    ).toBe(200);

    const oldPin = await api(server, 'POST', '/api/v1/auth/login', {
      username: 'jefe_recupera',
      pin: '4820',
      deviceId: DEV_ID,
    });
    expect(oldPin.status).toBe(200);
    const freshToken = String(oldPin.data.token);
    const listAfter = await api(server, 'GET', '/api/v1/clients', undefined, { token: freshToken });
    expect((listAfter.data.items as unknown[]).length).toBe(1);

    const audit = server.db
      .prepare(
        "SELECT summary, metadata_json FROM audit_logs WHERE event_type='SUPERADMIN_RECOVERY_KEY_RESET' ORDER BY seq DESC LIMIT 1",
      )
      .get() as { summary: string; metadata_json: string };
    expect(audit.summary).toContain('jefe_recupera');
    expect(audit.metadata_json).not.toContain(recoveryKey.slice(0, 8));

    const resetPin = await api(server, 'POST', '/api/v1/auth/recover-superadmin', {
      mode: 'RESET',
      recoveryKey,
      newPassword: 'AnotherStrong#2026',
      newPin: '9182',
    });
    expect(resetPin.status).toBe(200);
    expect(
      (
        await api(server, 'POST', '/api/v1/auth/login', {
          username: 'jefe_recupera',
          pin: '9182',
          deviceId: DEV_ID,
        })
      ).status,
    ).toBe(200);
  });

  it('aplica rate-limit 429 tras 5 fallos y sonda HTTPS detecta puerto vivo, cerrado e inválido', async () => {
    const { started, server } = await bootWithKeys();
    const wrong = 'AAAA-BBBB-CCCC-DDDD-EEEE-FFFF-1111-2222-3333-4444-5555-6666-7777-8888-9999-0000';
    for (let i = 0; i < 4; i++) {
      expect(
        (
          await api(server, 'POST', '/api/v1/auth/recover-superadmin', {
            mode: 'VERIFY',
            recoveryKey: wrong,
          })
        ).status,
      ).toBe(403);
    }
    const fifth = await api(server, 'POST', '/api/v1/auth/recover-superadmin', {
      mode: 'VERIFY',
      recoveryKey: wrong,
    });
    expect(fifth.status).toBe(429);
    expect(fifth.data.error).toBe('RECOVERY_RATE_LIMITED');

    const bad = await probeServerHealthConnection({ host: 'https://10.0.0.1/api', port: 4820 });
    expect([bad.reachable, bad.status]).toEqual([false, 'INVALID_INPUT']);

    const live = await probeServerHealthConnection({ host: '127.0.0.1', port: started.port });
    expect([live.reachable, live.status]).toEqual([true, 'RUNNING']);

    await server.stop();
    const closed = await probeServerHealthConnection({ host: '127.0.0.1', port: started.port });
    expect([closed.reachable, closed.status]).toEqual([false, 'ECONNREFUSED']);
  });
});
