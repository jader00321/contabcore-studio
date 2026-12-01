import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { z } from 'zod';
import { createElectronDpapiBackend, DpapiStoreError, type DpapiBackend } from './dpapi-vmk-store';

export const TRIAL_ANCHOR_FILE_NAME = 'trial_anchor.dpapi';
export const CLOCK_ANCHOR_FILE_NAME = 'clock_anchor.dpapi';

const IsoDateTimeSchema = z
  .string()
  .min(10)
  .refine((val) => Number.isFinite(Date.parse(val)), 'Timestamp ISO invalido.');

const TrialAnchorSchema = z.object({
  installUuid: z.string().uuid(),
  trialStartedAt: IsoDateTimeSchema,
  trialExpiresAt: IsoDateTimeSchema,
});
export type TrialAnchorRecord = z.infer<typeof TrialAnchorSchema>;

const ClockAnchorSchema = z.object({
  lastSeenMonotonicUtc: IsoDateTimeSchema,
});
export type ClockAnchorRecord = z.infer<typeof ClockAnchorSchema>;

export interface SoftHardwareMachineInfo {
  machineGuid?: string | null;
  motherboardSerial?: string | null;
  cpuModel?: string | null;
  hostname?: string | null;
  platform?: string | null;
  arch?: string | null;
}

export interface LicenseAnchorsStore {
  readTrialAnchor: () => TrialAnchorRecord | null;
  writeTrialAnchor: (record: TrialAnchorRecord) => void;
  readClockAnchor: () => ClockAnchorRecord | null;
  writeClockAnchor: (record: ClockAnchorRecord) => void;
}

export interface CreateDpapiLicenseAnchorsOptions {
  keysDir: string;
  dpapiBackend?: DpapiBackend;
  trialAnchorFileName?: string;
  clockAnchorFileName?: string;
}

function assertDpapiReady(backend: DpapiBackend): void {
  if (!backend.isEncryptionAvailable()) {
    throw new DpapiStoreError('DPAPI_UNAVAILABLE', 'El servicio Windows DPAPI no esta disponible.');
  }
}

function writeDpapiJsonAtomic(filePath: string, payload: unknown, backend: DpapiBackend): void {
  assertDpapiReady(backend);
  const resolvedPath = path.resolve(filePath);
  fs.mkdirSync(path.dirname(resolvedPath), { recursive: true });
  const tempPath = `${resolvedPath}.${crypto.randomUUID()}.tmp`;

  try {
    const encrypted = backend.encryptString(JSON.stringify(payload));
    fs.writeFileSync(tempPath, encrypted);
    fs.renameSync(tempPath, resolvedPath);
  } catch (error) {
    if (fs.existsSync(tempPath)) {
      fs.rmSync(tempPath, { force: true });
    }
    throw error;
  }
}

function readDpapiJson<T>(
  filePath: string,
  schema: z.ZodType<T>,
  backend: DpapiBackend,
  label: string,
): T | null {
  assertDpapiReady(backend);
  const resolvedPath = path.resolve(filePath);
  if (!fs.existsSync(resolvedPath)) {
    return null;
  }
  try {
    const rawCipher = fs.readFileSync(resolvedPath);
    const plainJson = backend.decryptString(rawCipher);
    const parsed = schema.safeParse(JSON.parse(plainJson));
    if (!parsed.success) {
      throw new DpapiStoreError('VMK_CORRUPTED', `Ancla DPAPI invalida (${label}).`);
    }
    return parsed.data;
  } catch (error) {
    if (error instanceof DpapiStoreError) throw error;
    throw new DpapiStoreError('VMK_CORRUPTED', `No se pudo descifrar ancla DPAPI (${label}).`);
  }
}

/**
 * Persiste atomicamente el sello trial_anchor.dpapi (.tmp -> rename) sin texto plano en disco.
 */
export function saveTrialAnchor(
  filePath: string,
  record: TrialAnchorRecord,
  backend: DpapiBackend = createElectronDpapiBackend(),
): void {
  const validated = TrialAnchorSchema.parse(record);
  writeDpapiJsonAtomic(filePath, validated, backend);
}

/**
 * Lee y valida trial_anchor.dpapi desde disco; retorna null si aun no existe en este equipo.
 */
export function loadTrialAnchor(
  filePath: string,
  backend: DpapiBackend = createElectronDpapiBackend(),
): TrialAnchorRecord | null {
  return readDpapiJson(filePath, TrialAnchorSchema, backend, TRIAL_ANCHOR_FILE_NAME);
}

/**
 * Persiste atomicamente el sello clock_anchor.dpapi (.tmp -> rename) para anti-regresion de reloj.
 */
export function saveClockAnchor(
  filePath: string,
  record: ClockAnchorRecord,
  backend: DpapiBackend = createElectronDpapiBackend(),
): void {
  const validated = ClockAnchorSchema.parse(record);
  writeDpapiJsonAtomic(filePath, validated, backend);
}

/**
 * Lee y valida clock_anchor.dpapi desde disco; retorna null si aun no se ha inicializado.
 */
export function loadClockAnchor(
  filePath: string,
  backend: DpapiBackend = createElectronDpapiBackend(),
): ClockAnchorRecord | null {
  return readDpapiJson(filePath, ClockAnchorSchema, backend, CLOCK_ANCHOR_FILE_NAME);
}

/**
 * Construye el almacen de anclas DPAPI de licenciamiento sobre un directorio de llaves local.
 */
export function createDpapiLicenseAnchorsStore(
  options: CreateDpapiLicenseAnchorsOptions,
): LicenseAnchorsStore {
  const backend = options.dpapiBackend ?? createElectronDpapiBackend();
  const trialPath = path.join(
    options.keysDir,
    options.trialAnchorFileName ?? TRIAL_ANCHOR_FILE_NAME,
  );
  const clockPath = path.join(
    options.keysDir,
    options.clockAnchorFileName ?? CLOCK_ANCHOR_FILE_NAME,
  );

  return {
    readTrialAnchor: () => loadTrialAnchor(trialPath, backend),
    writeTrialAnchor: (record) => saveTrialAnchor(trialPath, record, backend),
    readClockAnchor: () => loadClockAnchor(clockPath, backend),
    writeClockAnchor: (record) => saveClockAnchor(clockPath, record, backend),
  };
}

/**
 * Deriva una huella SHA-256 deterministica para vinculacion suave de hardware (SOFT_BIND).
 */
export function computeSoftHardwareFingerprint(machineInfo?: SoftHardwareMachineInfo): string {
  const info: SoftHardwareMachineInfo = machineInfo ?? {
    hostname: os.hostname(),
    platform: process.platform,
    arch: process.arch,
    cpuModel: os.cpus()[0]?.model ?? 'unknown-cpu',
  };
  const canonical = [
    'CONTABCORE-HW-V1',
    (info.machineGuid ?? '').trim().toLowerCase(),
    (info.motherboardSerial ?? '').trim().toLowerCase(),
    (info.cpuModel ?? '').trim().toLowerCase(),
    (info.hostname ?? '').trim().toLowerCase(),
    (info.platform ?? '').trim().toLowerCase(),
    (info.arch ?? '').trim().toLowerCase(),
  ].join('|');
  return crypto.createHash('sha256').update(canonical, 'utf8').digest('hex');
}
