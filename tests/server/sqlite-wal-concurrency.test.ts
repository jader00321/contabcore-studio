import { setImmediate as yieldMacrotask } from 'node:timers/promises';
import type Database from 'better-sqlite3';
import { computeRucCheckDigit } from '@contabcore/shared';
import { afterEach, describe, expect, it } from 'vitest';
import {
  closeDatabaseCleanly,
  createHotSqliteBackup,
  openReadOnlyConnection,
  runImmediateTransaction,
} from '../../apps/desktop/src/server/db/connection';
import { initializeServerDatabase } from '../../apps/desktop/src/server/db/migrator';
import { createTempWorkspace, type TempWorkspaceHandle } from '../helpers/temp-workspace';

const NOW_ISO = '2026-11-29T12:00:00.000Z';

function buildValidRucForSequence(seqIndex: number): string {
  const prefixTen = `2060000${String(seqIndex).padStart(3, '0')}`;
  const checkDigit = computeRucCheckDigit(prefixTen);
  return `${prefixTen}${checkDigit}`;
}

describe('SQLite WAL concurrencia (20 lectores, 200 escrituras IMMEDIATE y backup en caliente)', () => {
  const workspaces: TempWorkspaceHandle[] = [];
  const openDbs: Database.Database[] = [];

  afterEach(() => {
    while (openDbs.length > 0) {
      const db = openDbs.pop();
      if (db) {
        closeDatabaseCleanly(db);
      }
    }
    while (workspaces.length > 0) {
      workspaces.pop()?.cleanup();
    }
  });

  it('ejecuta 20 lectores paralelos, 200 escrituras IMMEDIATE y db.backup() sin SQLITE_BUSY', async () => {
    const ws = createTempWorkspace('f1s1-wal-conc-');
    workspaces.push(ws);

    const dbPath = ws.resolvePath('data', 'contabcore.sqlite');
    const backupPath = ws.resolvePath('backups', 'hot-snapshot.sqlite');

    const { db } = await initializeServerDatabase({
      dbPath,
      syncMode: 'NORMAL',
      busyTimeoutMs: 5000,
      nowIso: NOW_ISO,
    });
    openDbs.push(db);

    expect(String(db.pragma('journal_mode', { simple: true })).toLowerCase()).toBe('wal');

    // Inserta usuario base y 10 clientes validos Modulo 11 para lecturas de cartera
    runImmediateTransaction(db, () => {
      db.prepare(
        `
        INSERT INTO users (
          id, username, full_name, role, password_hash,
          can_view_secrets_direct, secret_scope, offline_cache_policy,
          created_at, updated_at
        ) VALUES ('usr-admin', 'jefe_piura', 'Jefe Estudio', 'SUPERADMIN', 'scrypt:ok', 1, 'GLOBAL', 'FULL_READONLY', ?, ?)
      `,
      ).run(NOW_ISO, NOW_ISO);

      const insertClient = db.prepare(`
        INSERT INTO clients (
          id, ruc, razon_social, lifecycle_status, posible_retorno, regimen, created_at, updated_at
        ) VALUES (?, ?, ?, 'ACTIVO', 0, 'RMT', ?, ?)
      `);
      for (let i = 0; i < 10; i++) {
        insertClient.run(
          `cli-base-${i}`,
          buildValidRucForSequence(i + 1),
          `Empresa Base ${i} SAC`,
          NOW_ISO,
          NOW_ISO,
        );
      }
    });

    const readerConns = Array.from({ length: 20 }, () => {
      const ro = openReadOnlyConnection(dbPath, 5000);
      openDbs.push(ro);
      return ro;
    });

    const busyErrors: string[] = [];
    const totalWrites = 200;
    const writesPerSlice = 10;

    const runWriters = async (): Promise<void> => {
      const insertNote = db.prepare(`
        INSERT INTO client_notes (
          id, client_id, note_type, content, created_by, created_at, updated_at, sync_seq
        ) VALUES (?, ?, 'OPERATIONAL', ?, 'usr-admin', ?, ?, ?)
      `);
      const insertAudit = db.prepare(`
        INSERT INTO audit_logs (
          id, event_type, actor_user_id, actor_role, client_id, entity_type, entity_id,
          summary, metadata_json, prev_hash, entry_hash, created_at
        ) VALUES (?, 'CLIENT_NOTE_CREATED', 'usr-admin', 'SUPERADMIN', ?, 'client_notes', ?, ?, '{}', ?, ?, ?)
      `);
      const touchClient = db.prepare(
        'UPDATE clients SET updated_at = ?, sync_seq = ? WHERE id = ?',
      );

      let prevHash = '0'.repeat(64);
      for (let idx = 0; idx < totalWrites; idx++) {
        try {
          runImmediateTransaction(db, () => {
            const clientId = `cli-base-${idx % 10}`;
            const noteId = `note-${String(idx).padStart(4, '0')}`;
            const auditId = `aud-${String(idx).padStart(4, '0')}`;
            const entryHash = `${String(idx).padStart(8, '0')}${'f'.repeat(56)}`;
            const seq = idx + 1;

            insertNote.run(
              noteId,
              clientId,
              `Nota operativa concurrente #${idx}`,
              NOW_ISO,
              NOW_ISO,
              seq,
            );
            insertAudit.run(
              auditId,
              clientId,
              noteId,
              `Registro nota #${idx}`,
              prevHash,
              entryHash,
              NOW_ISO,
            );
            touchClient.run(NOW_ISO, seq, clientId);
            prevHash = entryHash;
          });
        } catch (err) {
          busyErrors.push(`writer:${err instanceof Error ? err.message : String(err)}`);
        }

        if ((idx + 1) % writesPerSlice === 0) {
          await yieldMacrotask();
        }
      }
    };

    const runReaderWorker = async (ro: Database.Database, readerIdx: number): Promise<number> => {
      const queryClients = ro.prepare(
        'SELECT id, ruc, ultimo_digito FROM clients WHERE ultimo_digito = ? ORDER BY razon_social ASC',
      );
      const queryCountNotes = ro.prepare('SELECT COUNT(*) AS c FROM client_notes');
      let maxObservedNotes = 0;

      for (let round = 0; round < 20; round++) {
        try {
          const digit = (readerIdx + round) % 10;
          const matches = queryClients.all(digit) as { id: string }[];
          expect(Array.isArray(matches)).toBe(true);
          const countRow = queryCountNotes.get() as { c: number };
          maxObservedNotes = Math.max(maxObservedNotes, countRow.c);
        } catch (err) {
          busyErrors.push(
            `reader-${readerIdx}:${err instanceof Error ? err.message : String(err)}`,
          );
        }
        await yieldMacrotask();
      }
      return maxObservedNotes;
    };

    const [, , ...readerCounts] = await Promise.all([
      runWriters(),
      createHotSqliteBackup(db, backupPath),
      ...readerConns.map((conn, idx) => runReaderWorker(conn, idx)),
    ]);

    expect(busyErrors).toEqual([]);
    expect(readerCounts.length).toBe(20);

    const liveNotesCount = (
      db.prepare('SELECT COUNT(*) AS c FROM client_notes').get() as { c: number }
    ).c;
    const liveAuditCount = (
      db.prepare('SELECT COUNT(*) AS c FROM audit_logs').get() as { c: number }
    ).c;
    expect(liveNotesCount).toBe(totalWrites);
    expect(liveAuditCount).toBe(totalWrites);
    expect(db.pragma('integrity_check', { simple: true })).toBe('ok');

    // Verifica copia caliente e inspeccion externa ?mode=ro
    const roBackup = openReadOnlyConnection(backupPath, 5000);
    openDbs.push(roBackup);
    expect(roBackup.pragma('integrity_check', { simple: true })).toBe('ok');

    const backupClientsCount = (
      roBackup.prepare('SELECT COUNT(*) AS c FROM clients').get() as { c: number }
    ).c;
    expect(backupClientsCount).toBe(10);

    // Verifica que la conexion solo lectura permite SELECT y rechaza INSERT/UPDATE
    expect(() =>
      roBackup
        .prepare("UPDATE clients SET razon_social = 'Bloqueado' WHERE id = 'cli-base-0'")
        .run(),
    ).toThrow(/readonly/i);
    expect(() =>
      roBackup
        .prepare(
          `INSERT INTO client_tags (id, name, created_at, updated_at) VALUES ('tag-ro', 'RO', '${NOW_ISO}', '${NOW_ISO}')`,
        )
        .run(),
    ).toThrow(/readonly/i);

    for (const ro of readerConns) {
      closeDatabaseCleanly(ro);
    }
    closeDatabaseCleanly(roBackup);
    closeDatabaseCleanly(db);
    expect(db.open).toBe(false);
  });
});
