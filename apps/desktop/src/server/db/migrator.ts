import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type Database from 'better-sqlite3';
import {
  closeDatabaseCleanly,
  createHotSqliteBackup,
  openDatabase,
  runImmediateTransaction,
  type OpenDatabaseOptions,
} from './connection';
import { seedInitialCatalogs } from './portal-seed';

export type MigrationErrorCode =
  'MIGRATION_CHECKSUM_MISMATCH' | 'MIGRATIONS_DIR_NOT_FOUND' | 'INVALID_MIGRATION_FILE';

export class MigrationError extends Error {
  public readonly code: MigrationErrorCode;
  constructor(code: MigrationErrorCode, message: string) {
    super(message);
    this.name = 'MigrationError';
    this.code = code;
  }
}

export interface AppliedMigrationRecord {
  version: string;
  name: string;
  checksumSha256: string;
  appliedAt: string;
}

export interface RunMigrationsOptions {
  migrationsDir?: string;
  backupDir?: string;
  nowIso?: string;
}

export interface RunMigrationsResult {
  migrationsDir: string;
  appliedMigrations: AppliedMigrationRecord[];
  totalAppliedCount: number;
  preMigrationBackupPath: string | null;
}

export interface InitializeDatabaseOptions extends OpenDatabaseOptions, RunMigrationsOptions {
  dbPath: string;
}

export interface InitializeDatabaseResult {
  db: Database.Database;
  appliedMigrations: AppliedMigrationRecord[];
  seededPortalsCount: number;
  totalPortalsCount: number;
  preMigrationBackupPath: string | null;
}

const MIGRATION_FILE_RE = /^(\d+)_([a-zA-Z0-9_-]+)\.sql$/;
const STANDALONE_PRAGMA_RE = /^\s*PRAGMA\s+[^;]+;\s*$/i;

function isMigrationDir(dirPath: string): boolean {
  return (
    fs.existsSync(dirPath) &&
    fs.statSync(dirPath).isDirectory() &&
    fs
      .readdirSync(dirPath, { withFileTypes: true })
      .some((e) => e.isFile() && MIGRATION_FILE_RE.test(e.name))
  );
}

/**
 * Resuelve la carpeta migrations/ en Vitest (TS directo) y tras electron-vite build.
 */
export function resolveMigrationsDir(explicitDir?: string): string {
  if (explicitDir !== undefined) {
    const resolved = path.resolve(explicitDir);
    if (!fs.existsSync(resolved) || !fs.statSync(resolved).isDirectory()) {
      throw new MigrationError('MIGRATIONS_DIR_NOT_FOUND', `Directorio inexistente: ${resolved}`);
    }
    return resolved;
  }

  const moduleDir = path.dirname(fileURLToPath(import.meta.url));
  const resourcesPath = (process as NodeJS.Process & { resourcesPath?: string }).resourcesPath;
  const candidates = [
    path.resolve(moduleDir, 'migrations'),
    ...(typeof resourcesPath === 'string' && resourcesPath.length > 0
      ? [path.resolve(resourcesPath, 'migrations')]
      : []),
    path.resolve(moduleDir, '../../src/server/db/migrations'),
    path.resolve(moduleDir, '../../../apps/desktop/src/server/db/migrations'),
    path.resolve(process.cwd(), 'apps/desktop/src/server/db/migrations'),
    path.resolve(process.cwd(), 'src/server/db/migrations'),
  ];
  const found = candidates.find(isMigrationDir);
  if (found) return found;
  throw new MigrationError('MIGRATIONS_DIR_NOT_FOUND', 'No se encontro la carpeta migrations/.');
}

/**
 * Descubre y ordena deterministicamente los archivos .sql calculando su SHA-256 sobre LF.
 */
export function discoverMigrations(migrationsDir: string) {
  const list = [];
  for (const entry of fs.readdirSync(migrationsDir, { withFileTypes: true })) {
    if (!entry.isFile() || !entry.name.endsWith('.sql')) continue;
    const match = MIGRATION_FILE_RE.exec(entry.name);
    if (!match) {
      throw new MigrationError('INVALID_MIGRATION_FILE', `Nombre invalido: ${entry.name}`);
    }

    const version = match[1] ?? '';
    const normalizedSql = fs
      .readFileSync(path.join(migrationsDir, entry.name), 'utf8')
      .replace(/\r\n/g, '\n');
    const checksumSha256 = crypto.createHash('sha256').update(normalizedSql, 'utf8').digest('hex');
    list.push({
      version,
      versionNumber: Number(version),
      name: `${version}_${match[2] ?? ''}`,
      checksumSha256,
      normalizedSql,
    });
  }
  return list.sort((a, b) => a.versionNumber - b.versionNumber || a.name.localeCompare(b.name));
}

function prepareMigrationSql(db: Database.Database, normalizedSql: string): string {
  const lines = normalizedSql.split('\n');
  const pragmas = lines.filter((line) => STANDALONE_PRAGMA_RE.test(line));
  if (pragmas.length > 0) {
    const journalMode = String(db.pragma('journal_mode', { simple: true })).toLowerCase();
    const syncValue = db.pragma('synchronous', { simple: true });
    const busyValue = db.pragma('busy_timeout', { simple: true });
    for (const stmt of pragmas) {
      const body = stmt
        .trim()
        .replace(/^PRAGMA\s+/i, '')
        .replace(/;\s*$/, '')
        .trim();
      if (/^journal_mode\s*=/i.test(body) && journalMode === 'wal') continue;
      if (/^synchronous\s*=/i.test(body) && syncValue !== undefined) continue;
      if (/^busy_timeout\s*=/i.test(body) && typeof busyValue === 'number') continue;
      db.pragma(body);
    }
  }
  return lines.filter((line) => !STANDALONE_PRAGMA_RE.test(line)).join('\n');
}

function readExistingMigrations(db: Database.Database): Map<string, string> {
  const exists = db
    .prepare("SELECT 1 AS found FROM sqlite_master WHERE type='table' AND name='schema_migrations'")
    .get() as { found: number } | undefined;
  if (!exists) return new Map();
  const rows = db
    .prepare('SELECT version, checksum_sha256 FROM schema_migrations ORDER BY version ASC')
    .all() as { version: string; checksum_sha256: string }[];
  return new Map(rows.map((r) => [r.version, r.checksum_sha256]));
}

/**
 * Ejecuta migraciones SQLite pendientes validando SHA-256 y creando respaldo PRE_MIGRATION previo.
 */
export async function runMigrations(
  db: Database.Database,
  options?: RunMigrationsOptions,
): Promise<RunMigrationsResult> {
  const migrationsDir = resolveMigrationsDir(options?.migrationsDir);
  const existingMap = readExistingMigrations(db);
  const pending = [];

  for (const migration of discoverMigrations(migrationsDir)) {
    const expectedHash = existingMap.get(migration.version);
    if (expectedHash === undefined) {
      pending.push(migration);
      continue;
    }
    if (expectedHash !== migration.checksumSha256) {
      throw new MigrationError(
        'MIGRATION_CHECKSUM_MISMATCH',
        `MIGRATION_CHECKSUM_MISMATCH en ${migration.name}: esperado=${expectedHash}, actual=${migration.checksumSha256}`,
      );
    }
  }

  let preMigrationBackupPath: string | null = null;
  const appliedMigrations: AppliedMigrationRecord[] = [];
  if (pending.length > 0) {
    if (existingMap.size > 0 && options?.backupDir) {
      const stamp = new Date().toISOString().replace(/[:.]/g, '-');
      preMigrationBackupPath = path.join(
        path.resolve(options.backupDir),
        `pre-migration-${stamp}-${crypto.randomUUID().slice(0, 8)}.sqlite`,
      );
      await createHotSqliteBackup(db, preMigrationBackupPath);
    }
    for (const m of pending) {
      const sql = prepareMigrationSql(db, m.normalizedSql);
      const appliedAt = options?.nowIso ?? new Date().toISOString();
      runImmediateTransaction(db, () => {
        db.exec(sql);
        db.prepare(
          'INSERT INTO schema_migrations (version, name, checksum_sha256, applied_at) VALUES (?, ?, ?, ?)',
        ).run(m.version, m.name, m.checksumSha256, appliedAt);
      });
      appliedMigrations.push({
        version: m.version,
        name: m.name,
        checksumSha256: m.checksumSha256,
        appliedAt,
      });
    }
  }

  return {
    migrationsDir,
    appliedMigrations,
    totalAppliedCount: existingMap.size + appliedMigrations.length,
    preMigrationBackupPath,
  };
}

/**
 * Orquesta apertura SQLite WAL, migraciones versionadas y siembra inicial limpia sin datos ficticios.
 */
export async function initializeServerDatabase(
  options: InitializeDatabaseOptions,
): Promise<InitializeDatabaseResult> {
  const db = openDatabase(options.dbPath, {
    syncMode: options.syncMode,
    busyTimeoutMs: options.busyTimeoutMs,
  });
  try {
    const mig = await runMigrations(db, options);
    const seed = seedInitialCatalogs(db, { nowIso: options.nowIso });
    return {
      db,
      appliedMigrations: mig.appliedMigrations,
      seededPortalsCount: seed.insertedPortalsCount,
      totalPortalsCount: seed.totalPortalsCount,
      preMigrationBackupPath: mig.preMigrationBackupPath,
    };
  } catch (error) {
    closeDatabaseCleanly(db);
    throw error;
  }
}
