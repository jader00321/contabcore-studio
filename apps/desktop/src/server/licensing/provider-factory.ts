import crypto from 'node:crypto';
import type { ILicenseManager } from '@contabcore/shared';
import type Database from 'better-sqlite3';
import type {
  LicenseAnchorsStore,
  SoftHardwareMachineInfo,
} from '../../main/security/dpapi-license-anchors';
import type { DpapiBackend } from '../../main/security/dpapi-vmk-store';
import { Ed25519OfflineLicenseProvider } from './ed25519-offline-provider';
import { PilotOpenLicenseProvider, type PilotOpenProviderOptions } from './pilot-open-provider';

export const LICENSE_MODES_RUNTIME = ['PILOT_OPEN', 'COMMERCIAL_SIGNED'] as const;
export type LicenseProviderMode = (typeof LICENSE_MODES_RUNTIME)[number];

export class LicenseProviderFactoryError extends Error {
  constructor(
    public readonly code:
      | 'INVALID_LICENSE_MODE'
      | 'MISSING_VENDOR_PUBLIC_KEY'
      | 'FORBIDDEN_PRIVATE_KEY_INPUT'
      | 'INVALID_VENDOR_PUBLIC_KEY',
    message: string,
  ) {
    super(message);
    this.name = 'LicenseProviderFactoryError';
  }
}

export interface CreateLicenseProviderOptions {
  db: Database.Database;
  licenseMode?: string;
  vendorPublicKeySpkiPem?: string | crypto.KeyObject;
  pilotOptions?: PilotOpenProviderOptions;
  nowProvider?: () => Date;
  dpapiAnchors?: LicenseAnchorsStore;
  keysDir?: string;
  dpapiBackend?: DpapiBackend;
  hardwareFingerprint?: string;
  machineInfoProvider?: () => SoftHardwareMachineInfo;
  defaultTrialDays?: 15 | 30;
}

/**
 * Resuelve el modo operativo de licenciamiento fail-closed desde variable o configuracion explicita.
 */
export function resolveLicenseMode(
  envValue: string | undefined = process.env.CONTABCORE_LICENSE_MODE,
): LicenseProviderMode {
  if (envValue === undefined || envValue.trim() === '') {
    return 'PILOT_OPEN';
  }
  const normalized = envValue.trim().toUpperCase();
  if (normalized === 'PILOT_OPEN') return 'PILOT_OPEN';
  if (normalized === 'COMMERCIAL_SIGNED') return 'COMMERCIAL_SIGNED';
  throw new LicenseProviderFactoryError(
    'INVALID_LICENSE_MODE',
    `INVALID_LICENSE_MODE: modo de licenciamiento no soportado "${envValue}".`,
  );
}

function assertValidEd25519PublicKey(
  input: string | crypto.KeyObject | undefined,
): string | crypto.KeyObject {
  if (!input) {
    throw new LicenseProviderFactoryError(
      'MISSING_VENDOR_PUBLIC_KEY',
      'Se requiere vendorPublicKeySpkiPem (SPKI Ed25519) para el modo COMMERCIAL_SIGNED.',
    );
  }
  if (typeof input === 'string') {
    if (/PRIVATE KEY/i.test(input)) {
      throw new LicenseProviderFactoryError(
        'FORBIDDEN_PRIVATE_KEY_INPUT',
        'Prohibido inyectar llave privada Ed25519 en el proveedor del cliente.',
      );
    }
    try {
      const keyObj = crypto.createPublicKey({ key: input, format: 'pem' });
      if (keyObj.type !== 'public' || keyObj.asymmetricKeyType !== 'ed25519') {
        throw new Error('Tipo de clave distinto de Ed25519 SPKI.');
      }
      return input;
    } catch (err) {
      throw new LicenseProviderFactoryError(
        'INVALID_VENDOR_PUBLIC_KEY',
        `Llave publica SPKI Ed25519 invalida: ${err instanceof Error ? err.message : String(err)}`,
      );
    }
  }
  if (input.type !== 'public' || input.asymmetricKeyType !== 'ed25519') {
    throw new LicenseProviderFactoryError(
      'INVALID_VENDOR_PUBLIC_KEY',
      'El KeyObject del proveedor debe ser una clave publica Ed25519.',
    );
  }
  return input;
}

/**
 * Fabrica deterministica de ILicenseManager segun modo compilado/runtime (PILOT_OPEN vs COMMERCIAL_SIGNED).
 */
export function createLicenseProvider(options: CreateLicenseProviderOptions): ILicenseManager {
  const mode = resolveLicenseMode(options.licenseMode);
  if (mode === 'PILOT_OPEN') {
    return new PilotOpenLicenseProvider(options.db, options.pilotOptions);
  }

  const vendorPublicKeySpkiPem = assertValidEd25519PublicKey(options.vendorPublicKeySpkiPem);
  return new Ed25519OfflineLicenseProvider(options.db, {
    vendorPublicKeySpkiPem,
    nowProvider: options.nowProvider,
    dpapiAnchors: options.dpapiAnchors,
    keysDir: options.keysDir,
    dpapiBackend: options.dpapiBackend,
    hardwareFingerprint: options.hardwareFingerprint,
    machineInfoProvider: options.machineInfoProvider,
    defaultTrialDays: options.defaultTrialDays,
  });
}
