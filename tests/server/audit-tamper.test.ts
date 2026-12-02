import type Database from 'better-sqlite3';
import { afterEach, describe, expect, it } from 'vitest';
import {
  appendAuditEvent,
  AUDIT_GENESIS_PREV_HASH,
  generateUuidV7,
  queryAuditEvents,
  verifyAuditChain,
} from '../../apps/desktop/src/server/audit/audit-service';
import { closeDatabaseCleanly } from '../../apps/desktop/src/server/db/connection';
import { initializeServerDatabase } from '../../apps/desktop/src/server/db/migrator';
import { createTempWorkspace, type TempWorkspaceHandle } from '../helpers/temp-workspace';

const BASE_ISO = '2026-11-29T13:10:00.000Z';

describe('F1-S2 audit_logs append-only y deteccion de alteracion de cadena SHA-256', () => {
  const handles: Array<{ ws: TempWorkspaceHandle; db: Database.Database | null }> = [];

  afterEach(() => {
    while (handles.length > 0) {
      const item = handles.pop()!;
      if (item.db && item.db.open) closeDatabaseCleanly(item.db);
      item.ws.cleanup();
    }
  });

  async function setupAuditDb(prefix: string) {
    const ws = createTempWorkspace(prefix);
    const dbPath = ws.resolvePath('audit.sqlite');
    const init = await initializeServerDatabase({ dbPath, nowIso: BASE_ISO });
    const db = init.db;
    handles.push({ ws, db });

    db.prepare(
      `INSERT INTO users (id, username, full_name, role, password_hash, can_view_secrets_direct, secret_scope, offline_cache_policy, created_at, updated_at)
       VALUES ('u-1', 'auditor1', 'Auditor Uno', 'SUPERADMIN', 'scrypt$init', 1, 'GLOBAL', 'DISABLED', ?, ?)`,
    ).run(BASE_ISO, BASE_ISO);

    db.prepare(
      `INSERT INTO clients (id, ruc, razon_social, lifecycle_status, posible_retorno, regimen, created_at, updated_at)
       VALUES ('c-1', '20100070970', 'EMPRESA AUDITADA S.A.C.', 'ACTIVO', 0, 'RMT', ?, ?)`,
    ).run(BASE_ISO, BASE_ISO);

    return db;
  }

  function appendManyEvents(db: Database.Database, count: number): void {
    const startMs = Date.parse(BASE_ISO);
    for (let i = 1; i <= count; i++) {
      appendAuditEvent(db, {
        eventType: i % 2 === 0 ? 'VAULT_SECRET_VIEW' : 'PORTAL_LOGIN_ATTEMPT',
        actorUserId: 'u-1',
        actorRole: 'SUPERADMIN',
        deviceId: 'dev-local-1',
        clientId: 'c-1',
        entityType: 'vault_entries',
        entityId: `ve-${i}`,
        summary: `Evento #${i}`,
        metadata: { step: i, portal: 'SUNAT_SOL', ok: true },
        createdAt: new Date(startMs + i * 1000).toISOString(),
      });
    }
  }

  it('encadena 100 eventos consecutivos SHA-256, genera UUIDv7 validos, consulta y verifica integridad 100%', async () => {
    const db = await setupAuditDb('cc-audit-100-');

    const uuidA = generateUuidV7(1_796_000_000_000);
    const uuidB = generateUuidV7(1_796_000_001_000);
    expect(uuidA).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(uuidA < uuidB).toBe(true);

    appendManyEvents(db, 100);

    const check = verifyAuditChain(db);
    expect(check).toEqual({ valid: true, totalEntries: 100, brokenAtSeq: null });

    const firstRow = db.prepare('SELECT seq, prev_hash FROM audit_logs WHERE seq = 1').get() as {
      seq: number;
      prev_hash: string;
    };
    expect(firstRow.prev_hash).toBe(AUDIT_GENESIS_PREV_HASH);

    const page = queryAuditEvents(db, {
      clientId: 'c-1',
      eventType: 'VAULT_SECRET_VIEW',
      limit: 10,
      offset: 0,
    });
    expect(page).toHaveLength(10);
    expect(page.every((row) => row.event_type === 'VAULT_SECRET_VIEW')).toBe(true);

    // Triggers SQLite impiden UPDATE/DELETE en caliente
    expect(() =>
      db.prepare("UPDATE audit_logs SET summary = 'forged' WHERE seq = 42").run(),
    ).toThrow(/AUDIT_LOGS_APPEND_ONLY_UPDATE_FORBIDDEN/);
    expect(() => db.prepare('DELETE FROM audit_logs WHERE seq = 42').run()).toThrow(
      /AUDIT_LOGS_APPEND_ONLY_DELETE_FORBIDDEN/,
    );
  });

  it('detecta exactamente seq = 42 al alterar 1 byte offline en metadata_json', async () => {
    const db = await setupAuditDb('cc-audit-bitflip-');
    appendManyEvents(db, 100);

    // Simular editor offline de archivo SQLite saltando el trigger local de prueba
    db.exec('DROP TRIGGER trg_audit_logs_prevent_update;');
    db.prepare(
      `UPDATE audit_logs
       SET metadata_json = replace(metadata_json, '"ok":true', '"ok":false')
       WHERE seq = 42`,
    ).run();

    const check = verifyAuditChain(db);
    expect(check.valid).toBe(false);
    expect(check.totalEntries).toBe(100);
    expect(check.brokenAtSeq).toBe(42);
    expect(check.reason).toContain('entry_hash');
  });

  it('detecta exactamente seq = 42 al eliminar un registro intermedio (hueco de secuencia)', async () => {
    const db = await setupAuditDb('cc-audit-gap-');
    appendManyEvents(db, 60);

    db.exec('DROP TRIGGER trg_audit_logs_prevent_delete;');
    db.prepare('DELETE FROM audit_logs WHERE seq = 42').run();

    const check = verifyAuditChain(db);
    expect(check.valid).toBe(false);
    expect(check.totalEntries).toBe(59);
    expect(check.brokenAtSeq).toBe(42);
    expect(check.reason).toContain('seq');
  });

  it('filtra por eventTypes multiples (categoria) y actorUserId = SYSTEM (NULL) en queryAuditEvents (UAT-05B)', async () => {
    const db = await setupAuditDb('cc-audit-cat-');
    appendAuditEvent(db, {
      eventType: 'BACKUP_LOCAL_CREATED',
      actorUserId: 'u-1',
      actorRole: 'SUPERADMIN',
      entityType: 'backup_history',
      summary: 'Backup manual',
      createdAt: BASE_ISO,
    });
    appendAuditEvent(db, {
      eventType: 'PASS_EXPIRED',
      actorUserId: null,
      actorRole: null,
      entityType: 'temp_access_passes',
      summary: 'Expiracion automatica',
      createdAt: '2026-11-29T13:15:00.000Z',
    });

    const catRows = queryAuditEvents(db, {
      eventTypes: ['BACKUP_LOCAL_CREATED', 'BACKUP_USB_VERIFIED'],
    });
    expect(catRows).toHaveLength(1);
    expect(catRows[0]!.event_type).toBe('BACKUP_LOCAL_CREATED');

    const sysRows = queryAuditEvents(db, { actorUserId: 'SYSTEM' });
    expect(sysRows).toHaveLength(1);
    expect(sysRows[0]!.event_type).toBe('PASS_EXPIRED');
    expect(sysRows[0]!.actor_user_id).toBeNull();
  });
});
