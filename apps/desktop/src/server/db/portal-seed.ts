import {
  LICENSE_FEATURE_KEYS,
  LicenseFeaturesMapSchema,
  OFFICIAL_PORTALS_CATALOG,
  PortalDefinitionConfigSchema,
  type LicenseFeatureKey,
  type PortalCatalogEntry,
  type PortalDefinitionConfig,
} from '@contabcore/shared';
import type Database from 'better-sqlite3';
import {
  DEFAULT_PORTALS_CONFIG_VERSION,
  LEGACY_BUILTIN_PORTALS_VERSIONS,
} from '../portals/default-portals-config';
import { buildDefaultPortalConfigs } from '../portals/portals-catalog-data';
import { runImmediateTransaction } from './connection';

export const PORTAL_SEED_CONFIG_VERSION = DEFAULT_PORTALS_CONFIG_VERSION;

export interface PortalSeedRecord {
  catalog: PortalCatalogEntry;
  config: PortalDefinitionConfig;
  selectorsJson: string;
}

/**
 * Construye y valida con Zod los 18 registros canonicos de portal_definitions desde la fuente unica.
 */
export function buildOfficialPortalSeedRecords(): PortalSeedRecord[] {
  const configsByCode = new Map(buildDefaultPortalConfigs().map((cfg) => [cfg.portalCode, cfg]));
  return OFFICIAL_PORTALS_CATALOG.map((catalog) => {
    const rawConfig = configsByCode.get(catalog.portalCode);
    const config = PortalDefinitionConfigSchema.parse(rawConfig);
    const selectorsJson = JSON.stringify({
      allowedDomains: config.allowedDomains,
      frameTarget: config.frameTarget,
      authMode: config.authMode,
      loginSteps: config.loginSteps,
      captchaSelectors: config.captchaSelectors,
      errorSelectors: config.errorSelectors,
      successIndicator: config.successIndicator,
      postLoginNavigation: config.postLoginNavigation,
    });
    return { catalog, config, selectorsJson };
  });
}

/**
 * Genera el mapa completo de las 11 feature flags habilitadas para el modo PILOT_OPEN (RN-03).
 */
export function buildPilotOpenFeaturesMap(): Record<LicenseFeatureKey, boolean> {
  return LicenseFeaturesMapSchema.parse(
    Object.fromEntries(LICENSE_FEATURE_KEYS.map((k) => [k, true])),
  );
}

export interface SeedInitialCatalogsResult {
  insertedPortalsCount: number;
  totalPortalsCount: number;
  licenseInitialized: boolean;
}

/**
 * Siembra idempotentemente los 18 portales oficiales y actualiza versiones legacy sin tocar configuraciones personalizadas.
 */
export function seedInitialCatalogs(
  db: Database.Database,
  options?: { nowIso?: string; configVersion?: string },
): SeedInitialCatalogsResult {
  const nowIso = options?.nowIso ?? new Date().toISOString();
  const configVersion = options?.configVersion ?? PORTAL_SEED_CONFIG_VERSION;
  const records = buildOfficialPortalSeedRecords();
  const pilotFeaturesJson = JSON.stringify(buildPilotOpenFeaturesMap());
  const legacyPlaceholders = LEGACY_BUILTIN_PORTALS_VERSIONS.map(() => '?').join(', ');

  return runImmediateTransaction(db, () => {
    const insertPortal = db.prepare(
      'INSERT INTO portal_definitions (portal_code, display_name, category, launch_url, requires_credentials, credential_kind, selectors_json, config_version, sort_order, is_active, updated_at, sync_seq) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, 0) ON CONFLICT(portal_code) DO NOTHING',
    );
    const upgradeLegacyPortal = db.prepare(
      `UPDATE portal_definitions SET display_name = ?, category = ?, launch_url = ?, requires_credentials = ?, credential_kind = ?, selectors_json = ?, config_version = ?, sort_order = ?, updated_at = ?, sync_seq = sync_seq + 1 WHERE portal_code = ? AND config_version IN (${legacyPlaceholders})`,
    );

    let insertedPortalsCount = 0;

    for (const { catalog: cat, config: cfg, selectorsJson } of records) {
      const reqCreds = cat.requiresCredentials ? 1 : 0;
      const inserted = insertPortal.run(
        cfg.portalCode,
        cfg.displayName,
        cfg.category,
        cfg.launchUrl,
        reqCreds,
        cfg.credentialKind,
        selectorsJson,
        configVersion,
        cat.sortOrder,
        nowIso,
      );
      insertedPortalsCount += inserted.changes;

      if (inserted.changes === 0) {
        upgradeLegacyPortal.run(
          cfg.displayName,
          cfg.category,
          cfg.launchUrl,
          reqCreds,
          cfg.credentialKind,
          selectorsJson,
          configVersion,
          cat.sortOrder,
          nowIso,
          cfg.portalCode,
          ...LEGACY_BUILTIN_PORTALS_VERSIONS,
        );
      }
    }

    const licenseResult = db
      .prepare(
        "INSERT INTO license_state (id, mode, license_id, studio_ruc, issued_at, expires_at, features_json, signature_ed25519, last_verified_at, updated_at, sync_seq) VALUES ('active', 'PILOT_OPEN', NULL, NULL, NULL, NULL, ?, NULL, ?, ?, 0) ON CONFLICT(id) DO NOTHING",
      )
      .run(pilotFeaturesJson, nowIso, nowIso);
    const totalPortalsCount = (
      db.prepare('SELECT COUNT(*) AS total FROM portal_definitions').get() as { total: number }
    ).total;
    return {
      insertedPortalsCount,
      totalPortalsCount,
      licenseInitialized: licenseResult.changes > 0,
    };
  });
}
