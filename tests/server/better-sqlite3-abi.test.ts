import Database from 'better-sqlite3';
import { afterEach, describe, expect, it } from 'vitest';
import { createTempWorkspace, type TempWorkspaceHandle } from '../helpers/temp-workspace';

describe('better-sqlite3 ABI bajo Node.js y WAL temporal', () => {
  const workspaces: TempWorkspaceHandle[] = [];

  afterEach(() => {
    while (workspaces.length > 0) {
      workspaces.pop()?.cleanup();
    }
  });

  it('abre SQLite en archivo temporal con WAL, ejecuta consultas y cierra limpio', () => {
    const ws = createTempWorkspace('f0s3-sqlite-abi-');
    workspaces.push(ws);

    const dbPath = ws.resolvePath('contabcore-abi-check.sqlite');
    const db = new Database(dbPath);
    try {
      const journalMode = db.pragma('journal_mode = WAL', { simple: true });
      expect(String(journalMode).toLowerCase()).toBe('wal');

      db.exec('CREATE TABLE abi_probe (id INTEGER PRIMARY KEY, label TEXT NOT NULL)');
      db.prepare('INSERT INTO abi_probe (label) VALUES (?)').run('NODE_ABI_OK');

      const probe = db.prepare('SELECT 1 AS ok').get() as { ok: number } | undefined;
      expect(probe?.ok).toBe(1);

      const row = db.prepare('SELECT label FROM abi_probe WHERE id = 1').get() as
        { label: string } | undefined;
      expect(row?.label).toBe('NODE_ABI_OK');
    } finally {
      db.close();
    }
  });
});
