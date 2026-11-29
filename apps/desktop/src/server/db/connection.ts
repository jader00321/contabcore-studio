import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import Database from 'better-sqlite3';

export type SqliteSyncMode = 'NORMAL' | 'FULL';

export interface OpenDatabaseOptions {
  syncMode?: SqliteSyncMode;
  busyTimeoutMs?: number;
}

const DEFAULT_BUSY_TIMEOUT_MS = 5000;

function normalizeBusyTimeout(busyTimeoutMs?: number): number {
  const value = busyTimeoutMs ?? DEFAULT_BUSY_TIMEOUT_MS;
  if (!Number.isInteger(value) || value < 0) {
    throw new RangeError(`busyTimeoutMs invalido: ${String(busyTimeoutMs)}`);
  }
  return value;
}

function normalizeSyncMode(syncMode?: SqliteSyncMode): SqliteSyncMode {
  const mode = syncMode ?? 'NORMAL';
  if (mode !== 'NORMAL' && mode !== 'FULL') {
    throw new RangeError(`SqliteSyncMode invalido: ${String(syncMode)}`);
  }
  return mode;
}

/**
 * Aplica los PRAGMA obligatorios de produccion sobre una conexion SQLite abierta.
 */
export function applyConnectionPragmas(db: Database.Database, options?: OpenDatabaseOptions): void {
  const syncMode = normalizeSyncMode(options?.syncMode);
  const busyTimeoutMs = normalizeBusyTimeout(options?.busyTimeoutMs);

  db.pragma('journal_mode = WAL');
  db.pragma(`synchronous = ${syncMode}`);
  db.pragma('foreign_keys = ON');
  db.pragma(`busy_timeout = ${busyTimeoutMs}`);
  db.pragma('temp_store = MEMORY');
}

/**
 * Abre una conexion better-sqlite3 en modo WAL creando su directorio padre si es necesario.
 */
export function openDatabase(dbPath: string, options?: OpenDatabaseOptions): Database.Database {
  if (typeof dbPath !== 'string' || dbPath.trim().length === 0) {
    throw new Error('dbPath es obligatorio para abrir la base de datos SQLite.');
  }

  const trimmedPath = dbPath.trim();
  if (trimmedPath !== ':memory:') {
    const resolvedPath = path.resolve(trimmedPath);
    fs.mkdirSync(path.dirname(resolvedPath), { recursive: true });
  }

  const db = new Database(trimmedPath);
  try {
    applyConnectionPragmas(db, options);
    return db;
  } catch (error) {
    if (db.open) {
      db.close();
    }
    throw error;
  }
}

/**
 * Ejecuta una operacion atomica bajo transaccion SQLite IMMEDIATE (serializacion segura de escritura).
 */
export function runImmediateTransaction<T>(db: Database.Database, fn: () => T): T {
  const transaction = db.transaction(fn);
  return transaction.immediate();
}

/**
 * Abre una conexion SQLite en estricto modo solo lectura para inspeccion tecnica externa (RF-49, RN-15).
 */
export function openReadOnlyConnection(
  dbPath: string,
  busyTimeoutMs = DEFAULT_BUSY_TIMEOUT_MS,
): Database.Database {
  if (typeof dbPath !== 'string' || dbPath.trim().length === 0) {
    throw new Error('dbPath es obligatorio para abrir una conexion en solo lectura.');
  }

  const timeout = normalizeBusyTimeout(busyTimeoutMs);
  const resolvedPath = path.resolve(dbPath.trim());
  const db = new Database(resolvedPath, { readonly: true, fileMustExist: true });

  try {
    db.pragma(`busy_timeout = ${timeout}`);
    db.pragma('query_only = ON');
    return db;
  } catch (error) {
    if (db.open) {
      db.close();
    }
    throw error;
  }
}

/**
 * Genera una copia de respaldo consistente en caliente via db.backup() con renombrado atomico.
 */
export async function createHotSqliteBackup(
  db: Database.Database,
  destinationPath: string,
): Promise<void> {
  if (!db.open) {
    throw new Error('No se puede ejecutar respaldo en caliente sobre una conexion cerrada.');
  }
  if (typeof destinationPath !== 'string' || destinationPath.trim().length === 0) {
    throw new Error('destinationPath es obligatorio para crear un respaldo en caliente.');
  }

  const resolvedDest = path.resolve(destinationPath.trim());
  fs.mkdirSync(path.dirname(resolvedDest), { recursive: true });
  const tempPath = `${resolvedDest}.${crypto.randomUUID()}.tmp`;

  try {
    await db.backup(tempPath);
    fs.renameSync(tempPath, resolvedDest);
  } catch (error) {
    if (fs.existsSync(tempPath)) {
      fs.rmSync(tempPath, { force: true });
    }
    throw error;
  }
}

/**
 * Ejecuta wal_checkpoint(TRUNCATE) en conexiones de escritura y cierra limpiamente el descriptor SQLite.
 */
export function closeDatabaseCleanly(db: Database.Database): void {
  if (!db.open) {
    return;
  }

  if (db.readonly) {
    db.close();
    return;
  }

  try {
    db.pragma('wal_checkpoint(TRUNCATE)');
  } finally {
    if (db.open) {
      db.close();
    }
  }
}
