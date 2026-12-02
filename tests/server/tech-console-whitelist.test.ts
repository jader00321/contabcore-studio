import fs from 'node:fs';
import { afterEach, describe, expect, it } from 'vitest';
import type { UserRole } from '@contabcore/shared';
import type { DpapiBackend } from '../../apps/desktop/src/main/security/dpapi-vmk-store';
import { createEmbeddedServer, type EmbeddedServerHandle } from '../../apps/desktop/src/server';
import {
  appendAuditEvent,
  verifyAuditChain,
} from '../../apps/desktop/src/server/audit/audit-service';
import { generateRecoveryKey } from '../../apps/desktop/src/server/crypto/recovery-key';
import { generateEd25519Identity } from '../../apps/desktop/src/server/crypto/tls-identity';
import { createTempWorkspace, type TempWorkspaceHandle } from '../helpers/temp-workspace';

const memoryDpapi: DpapiBackend = {
  isEncryptionAvailable: () => true,
  encryptString: (plain) => Buffer.from(`dpapi:${plain}`, 'utf8'),
  decryptString: (cipher) => cipher.toString('utf8').replace(/^dpapi:/, ''),
};

async function req(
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

describe('F2-S5A Consola TECH_SUPPORT Whitelist SQLite, Auditoria SHA-256 y Scrubber', () => {
  const handles: Array<{ ws: TempWorkspaceHandle; server?: EmbeddedServerHandle }> = [];
  afterEach(async () => {
    while (handles.length > 0) {
      const h = handles.pop()!;
      if (h.server) await h.server.stop();
      h.ws.cleanup();
    }
  });

  async function bootFixture(customBackupDir?: string) {
    const ws = createTempWorkspace('cc-f2s5a-diag-');
    const server = await createEmbeddedServer({
      dbPath: ws.resolvePath('data/contabcore.sqlite'),
      identityDir: ws.resolvePath('identity'),
      backupDir: customBackupDir ?? ws.resolvePath('backups'),
      port: 0,
      host: '127.0.0.1',
      enableMdns: false,
      dpapiBackend: memoryDpapi,
      backupRecoveryKey: generateRecoveryKey(),
    });
    await server.start();
    handles.push({ ws, server });

    const boot = await req(server, 'POST', '/api/v1/studio/bootstrap', {
      studioName: 'Estudio Piura Diagnostico',
      studioRuc: '20100070970',
      downloadsRootPath: ws.resolvePath('Carpeta_Estudio'),
      admin: { username: 'boss_diag', fullName: 'Jefe Estudio', password: 'MasterPass#2026' },
      serverDevice: {
        deviceId: 'srv-main-diag',
        deviceName: 'PC Principal',
        publicKeyEd25519: generateEd25519Identity().serverIdentityPubBase64,
      },
    });
    expect(boot.status).toBe(201);
    const boss = String((boot.data.session as { token: string }).token);
    const tokens = { SUPERADMIN: boss } as Record<UserRole, string>;
    const specs: ReadonlyArray<[string, UserRole, boolean, string, string]> = [
      ['op_admin', 'OPERATIONAL_ADMIN', true, 'SUPERVISED', 'FULL_READONLY'],
      ['rem_admin', 'TRUSTED_REMOTE_ADMIN', true, 'ASSIGNED', 'FULL_READONLY'],
      ['worker_1', 'ACCOUNTANT_WORKER', false, 'NONE', 'DIRECTORY_ONLY'],
      ['tech_1', 'TECH_SUPPORT', false, 'NONE', 'DISABLED'],
    ];
    for (const [username, role, canViewSecretsDirect, secretScope, offlineCachePolicy] of specs) {
      await req(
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
        boss,
      );
      const login = await req(server, 'POST', '/api/v1/auth/login', {
        username,
        password: 'RolePass#2026!',
        deviceId: 'srv-main-diag',
      });
      tokens[role] = String(login.data.token);
    }
    return { server, tokens };
  }

  it('aplica matriz RBAC estricta en endpoints 8A/8B y filtra eventos exclusivos para OPERATIONAL_ADMIN', async () => {
    const { server, tokens } = await bootFixture();
    appendAuditEvent(server.db, {
      eventType: 'VAULT_SECRET_REVEALED',
      actorRole: 'SUPERADMIN',
      entityType: 'vault_entries',
      summary: 'Secreto',
    });
    appendAuditEvent(server.db, {
      eventType: 'TECH_SQLITE_DIAGNOSTIC',
      actorRole: 'TECH_SUPPORT',
      entityType: 'database_maintenance',
      summary: 'WAL',
    });
    appendAuditEvent(server.db, {
      eventType: 'CLIENT_CREATED',
      actorRole: 'ACCOUNTANT_WORKER',
      entityType: 'clients',
      summary: 'Alta cliente',
    });

    const bossLogs = await req(server, 'GET', '/api/v1/audit/logs', undefined, tokens.SUPERADMIN);
    expect(bossLogs.status).toBe(200);
    expect((bossLogs.data.items as Array<{ eventType: string }>).map((i) => i.eventType)).toEqual(
      expect.arrayContaining(['VAULT_SECRET_REVEALED', 'TECH_SQLITE_DIAGNOSTIC']),
    );
    const opLogs = await req(
      server,
      'GET',
      '/api/v1/audit/logs',
      undefined,
      tokens.OPERATIONAL_ADMIN,
    );
    const opTypes = (opLogs.data.items as Array<{ eventType: string }>).map((i) => i.eventType);
    expect(opLogs.status).toBe(200);
    expect(opTypes).toContain('CLIENT_CREATED');
    expect(opTypes).not.toContain('VAULT_SECRET_REVEALED');
    expect(opTypes).not.toContain('TECH_SQLITE_DIAGNOSTIC');

    const bossTechCat = await req(
      server,
      'GET',
      '/api/v1/audit/logs?eventCategory=TECH_MAINTENANCE',
      undefined,
      tokens.SUPERADMIN,
    );
    expect(bossTechCat.status).toBe(200);
    expect(
      (bossTechCat.data.items as Array<{ eventType: string }>).every(
        (i) => i.eventType === 'TECH_SQLITE_DIAGNOSTIC',
      ),
    ).toBe(true);
    const opTechCat = await req(
      server,
      'GET',
      '/api/v1/audit/logs?eventCategory=TECH_MAINTENANCE',
      undefined,
      tokens.OPERATIONAL_ADMIN,
    );
    expect(opTechCat.status).toBe(200);
    expect(opTechCat.data.items).toEqual([]);
    const opClientsCat = await req(
      server,
      'GET',
      '/api/v1/audit/logs?eventCategory=CLIENTS',
      undefined,
      tokens.OPERATIONAL_ADMIN,
    );
    expect(
      (opClientsCat.data.items as Array<{ eventType: string }>).map((i) => i.eventType),
    ).toContain('CLIENT_CREATED');

    for (const r of ['ACCOUNTANT_WORKER', 'TRUSTED_REMOTE_ADMIN', 'TECH_SUPPORT'] as const) {
      expect((await req(server, 'GET', '/api/v1/audit/logs', undefined, tokens[r])).status).toBe(
        403,
      );
    }
    expect(
      (await req(server, 'POST', '/api/v1/audit/verify-chain', {}, tokens.SUPERADMIN)).status,
    ).toBe(200);
    for (const r of [
      'OPERATIONAL_ADMIN',
      'ACCOUNTANT_WORKER',
      'TRUSTED_REMOTE_ADMIN',
      'TECH_SUPPORT',
    ] as const) {
      expect((await req(server, 'POST', '/api/v1/audit/verify-chain', {}, tokens[r])).status).toBe(
        403,
      );
    }

    const stTech = await req(
      server,
      'GET',
      '/api/v1/diagnostics/sqlite/status',
      undefined,
      tokens.TECH_SUPPORT,
    );
    const stBoss = await req(
      server,
      'GET',
      '/api/v1/diagnostics/sqlite/status',
      undefined,
      tokens.SUPERADMIN,
    );
    expect([stTech.status, stBoss.status]).toEqual([200, 200]);
    expect(String(stTech.data.readOnlyUri)).toMatch(/^file:.*\?mode=ro$/);
    expect(stTech.data.journalMode).toBe('wal');

    for (const r of ['OPERATIONAL_ADMIN', 'ACCOUNTANT_WORKER', 'TRUSTED_REMOTE_ADMIN'] as const) {
      expect(
        (await req(server, 'GET', '/api/v1/diagnostics/sqlite/status', undefined, tokens[r]))
          .status,
      ).toBe(403);
    }
    for (const r of [
      'SUPERADMIN',
      'OPERATIONAL_ADMIN',
      'ACCOUNTANT_WORKER',
      'TRUSTED_REMOTE_ADMIN',
    ] as const) {
      expect(
        (
          await req(
            server,
            'POST',
            '/api/v1/diagnostics/sqlite/run',
            { command: 'quick_check' },
            tokens[r],
          )
        ).status,
      ).toBe(403);
      expect(
        (await req(server, 'POST', '/api/v1/diagnostics/logs/export-sanitized', {}, tokens[r]))
          .status,
      ).toBe(403);
    }
  });

  it('rechaza SQL arbitrario con HTTP 400 SQLITE_COMMAND_NOT_WHITELISTED y registra rechazo en audit_logs', async () => {
    const { server, tokens } = await bootFixture();
    const bad: unknown[] = [
      { sql: 'SELECT * FROM users' },
      { query: 'DROP TABLE clients' },
      { command: 'quick_check', sql: 'PRAGMA table_info(vault_entries)' },
      { command: 'VACUUM; DROP TABLE clients;' },
      { command: 'SELECT 1' },
      { command: 'PRAGMA integrity_check' },
      { command: 'stats' },
    ];
    for (const p of bad) {
      const r = await req(server, 'POST', '/api/v1/diagnostics/sqlite/run', p, tokens.TECH_SUPPORT);
      expect(r.status).toBe(400);
      expect(r.data.error).toBe('SQLITE_COMMAND_NOT_WHITELISTED');
    }
    const cnt = (
      server.db
        .prepare(
          "SELECT COUNT(*) AS cnt FROM audit_logs WHERE event_type = 'TECH_SQLITE_COMMAND_REJECTED'",
        )
        .get() as { cnt: number }
    ).cnt;
    expect(cnt).toBe(bad.length);
  });

  it('ejecuta whitelist segura incluyendo respaldo preventivo obligatorio antes de VACUUM y scrubber de logs', async () => {
    const { server, tokens } = await bootFixture();
    for (const cmd of ['quick_check', 'integrity_check', 'wal_checkpoint_truncate'] as const) {
      const r = await req(
        server,
        'POST',
        '/api/v1/diagnostics/sqlite/run',
        { command: cmd },
        tokens.TECH_SUPPORT,
      );
      expect([r.status, r.data.ok]).toEqual([200, true]);
    }
    const vac = await req(
      server,
      'POST',
      '/api/v1/diagnostics/sqlite/run',
      { command: 'vacuum' },
      tokens.TECH_SUPPORT,
    );
    expect([vac.status, vac.data.backupTriggerReason]).toEqual([200, 'PRE_MAINTENANCE']);
    const bakPath = String(vac.data.preMaintenanceBackupPath);
    expect(fs.readFileSync(bakPath).subarray(0, 15).toString('utf8')).toBe('SQLite format 3');
    const bakRow = server.db
      .prepare(
        'SELECT destination_path_or_id, status FROM backup_history ORDER BY created_at DESC LIMIT 1',
      )
      .get();
    expect(bakRow).toEqual({ destination_path_or_id: bakPath, status: 'EXITOSO' });

    appendAuditEvent(server.db, {
      eventType: 'OPERATIONAL_INCIDENT',
      actorRole: 'OPERATIONAL_ADMIN',
      entityType: 'clients',
      summary: 'Cliente RUC 20123456789 DNI 45678901 correo fiscal@estudio.pe',
      metadata: {
        authHeader: 'Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.payload.sig',
        password: 'SuperSecretPassword!99',
        vmk: '0123456789abcdef0123456789abcdef',
      },
    });
    const exp = await req(
      server,
      'POST',
      '/api/v1/diagnostics/logs/export-sanitized',
      {},
      tokens.TECH_SUPPORT,
    );
    expect(exp.status).toBe(200);
    const txt = String(exp.data.sanitizedContent);
    expect(Number(exp.data.redactedItemsCount)).toBeGreaterThanOrEqual(5);
    for (const s of [
      '20123456789',
      '45678901',
      'fiscal@estudio.pe',
      'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9',
      'SuperSecretPassword!99',
      '0123456789abcdef0123456789abcdef',
    ]) {
      expect(txt).not.toContain(s);
    }
    for (const m of [
      '[RUC_REDACTADO]',
      '[DNI_REDACTADO]',
      '[EMAIL_REDACTADO]',
      '[TOKEN_REDACTADO]',
      '[SECRETO_REDACTADO]',
    ]) {
      expect(txt).toContain(m);
    }
    expect(verifyAuditChain(server.db).valid).toBe(true);
  });

  it('aborta VACUUM con HTTP 500 si el respaldo preventivo previo falla y detecta manipulacion audit_logs', async () => {
    const wsBlock = createTempWorkspace('cc-f2s5a-failbak-');
    const blockingFile = wsBlock.resolvePath('not-a-directory');
    fs.writeFileSync(blockingFile, 'occupied', 'utf8');
    const { server, tokens } = await bootFixture(blockingFile);
    handles.push({ ws: wsBlock });

    const vacDenied = await req(
      server,
      'POST',
      '/api/v1/diagnostics/sqlite/run',
      { command: 'vacuum' },
      tokens.TECH_SUPPORT,
    );
    expect([vacDenied.status, vacDenied.data.error]).toEqual([500, 'BACKUP_BEFORE_VACUUM_FAILED']);

    server.db.exec('DROP TRIGGER IF EXISTS trg_audit_logs_prevent_update');
    server.db
      .prepare('UPDATE audit_logs SET metadata_json = ? WHERE seq = 1')
      .run('{"tampered":true}');
    const broken = await req(server, 'POST', '/api/v1/audit/verify-chain', {}, tokens.SUPERADMIN);
    expect([broken.status, broken.data.valid, broken.data.brokenAtSeq]).toEqual([200, false, 1]);
  });
});
