import {
  LICENSE_FEATURE_KEYS,
  LicenseFeaturesMapSchema,
  OFFICIAL_PORTALS_CATALOG,
  PortalDefinitionConfigSchema,
  type LicenseFeatureKey,
  type OfficialPortalCode,
  type PortalCatalogEntry,
  type PortalDefinitionConfig,
} from '@contabcore/shared';
import type Database from 'better-sqlite3';
import { runImmediateTransaction } from './connection';

export const PORTAL_SEED_CONFIG_VERSION = '2026.11.29.1';

const SOL_URL =
  'https://api-seguridad.sunat.gob.pe/v1/clientessol/4f3b88b3-d9d6-402a-b85d-6a0bc85774e2/oauth2/loginMenuSol';
const SIRE_URL = `${SOL_URL}?originalUrl=https://e-menu.sunat.gob.pe/cl-ti-itmenu/MenuInternet.htm`;
const SOL_DOMAINS = [
  'api-seguridad.sunat.gob.pe',
  'e-menu.sunat.gob.pe',
  'ww1.sunat.gob.pe',
  'ww3.sunat.gob.pe',
];
const step = (
  action: PortalDefinitionConfig['loginSteps'][number]['action'],
  selectors: string[],
  field?: 'ruc' | 'username' | 'password',
): PortalDefinitionConfig['loginSteps'][number] =>
  field ? { action, field, selectors } : { action, selectors };
const SOL_STEPS: PortalDefinitionConfig['loginSteps'] = [
  step('CLICK_IF_PRESENT', ['#btnPorRuc', "button[data-mode='ruc']"]),
  step('FILL_FIELD', ['#txtRuc', "input[name='txtRuc']"], 'ruc'),
  step('FILL_FIELD', ['#txtUsuario', "input[name='txtUsuario']"], 'username'),
  step('FILL_SECRET', ['#txtContrasena', "input[type='password']"], 'password'),
  step('SUBMIT', ['#btnAceptar', "button[type='submit']"]),
];

type PortalPreset = Pick<
  PortalDefinitionConfig,
  | 'launchUrl'
  | 'allowedDomains'
  | 'frameTarget'
  | 'authMode'
  | 'loginSteps'
  | 'captchaSelectors'
  | 'errorSelectors'
  | 'successIndicator'
  | 'postLoginNavigation'
>;
type BaseCfg = {
  url?: string;
  dom?: string[];
  frame?: string[];
  auth?: PortalDefinitionConfig['authMode'];
  ok?: string[];
  okDom?: string[];
  preClick?: string[];
  field?: 'username' | 'ruc';
  user?: string[];
  pass?: string[] | null;
  submit?: string[];
  captcha?: string[];
  err?: string[];
};

function sunat(menu: string[], cfg?: BaseCfg): PortalPreset {
  return {
    launchUrl: cfg?.url ?? SOL_URL,
    allowedDomains: [...(cfg?.dom ?? []), ...SOL_DOMAINS],
    frameTarget: {
      mode: 'ANY_MATCHING_FRAME',
      urlContains: cfg?.frame ?? ['api-seguridad.sunat.gob.pe', 'e-menu.sunat.gob.pe'],
    },
    authMode: cfg?.auth ?? 'RUC_USER_PASS',
    loginSteps: cfg?.preClick ? [step('CLICK_IF_PRESENT', cfg.preClick), ...SOL_STEPS] : SOL_STEPS,
    captchaSelectors: ['#txtCodigoCaptcha', "img[src*='captcha']"],
    errorSelectors: ['.alert-danger', '#spanMensajeError', "div[role='alert']"],
    successIndicator: {
      urlContains: cfg?.ok ?? ['e-menu.sunat.gob.pe/cl-ti-itmenu', 'MenuInternet.htm'],
      domSelectors: cfg?.okDom ?? ['#divUsuario', '#iframeApplication'],
    },
    postLoginNavigation: { menuClickSequence: menu },
  };
}

function ext(
  cfg: BaseCfg & { url: string; dom: string[]; user: string[]; ok: string[]; okDom: string[] },
): PortalPreset {
  const pass = cfg.pass === undefined ? ['#txtClave', "input[type='password']"] : cfg.pass;
  return {
    launchUrl: cfg.url,
    allowedDomains: cfg.dom,
    frameTarget: { mode: 'MAIN_FRAME', urlContains: cfg.frame ?? [cfg.dom[0]!] },
    authMode: cfg.auth ?? 'USER_PASS',
    loginSteps: [
      step('FILL_FIELD', cfg.user, cfg.field ?? 'username'),
      ...(pass ? [step('FILL_SECRET', pass, 'password')] : []),
      step('SUBMIT', cfg.submit ?? ['#btnIngresar', "button[type='submit']"]),
    ],
    captchaSelectors: cfg.captcha ?? ['#txtCaptcha', "img[src*='captcha']"],
    errorSelectors: cfg.err ?? ['.alert-danger'],
    successIndicator: { urlContains: cfg.ok, domSelectors: cfg.okDom },
    postLoginNavigation: { menuClickSequence: [] },
  };
}

const PORTAL_PRESETS: Record<OfficialPortalCode, PortalPreset> = {
  SUNAT_SOL_BUZON: sunat(['#nivel1_buzon', "a[data-menu='buzon-electronico']"]),
  SUNAT_SOL_FICHA_RUC: sunat(["a[data-menu='ficha-ruc']", '#nivel1_miruc']),
  SUNAT_SOL_SEE: sunat(["a[data-menu='see-sol']", '#nivel1_comprobantes']),
  SUNAT_SOL_DEUDA_FRACC: sunat(["a[data-menu='deuda-fracc']", '#nivel1_valores']),
  SUNAT_SOL_T_REGISTRO: sunat(["a[data-menu='t-registro']", '#nivel1_laboral']),
  SUNAT_SOL_RUC_TRAMITES: sunat(["a[data-menu='ruc-tramites']", '#nivel1_miruc']),
  SUNAT_NP_DECLARA_FACIL: sunat(["a[data-menu='declara-facil']"], {
    url: 'https://e-renta.sunat.gob.pe/',
    dom: ['e-renta.sunat.gob.pe'],
    ok: ['e-renta.sunat.gob.pe'],
    okDom: ['#iframeApplication'],
  }),
  SUNAT_NP_SIRE: sunat(["li[data-module='empresas']", "a[data-submodule='sire']"], {
    url: SIRE_URL,
    dom: ['api-sire.sunat.gob.pe'],
    ok: ['MenuInternet.htm', 'sire'],
    okDom: ['#iframeApplication', '.sire-workspace'],
  }),
  SUNAT_NP_RENTA_ANUAL: sunat(["a[data-menu='renta-anual']"], {
    url: 'https://renta.sunat.gob.pe/',
    dom: ['renta.sunat.gob.pe'],
    ok: ['renta.sunat.gob.pe'],
    okDom: ['#iframeApplication'],
  }),
  SUNAT_NP_PLAME: sunat(["a[data-menu='plame-601']"], { dom: ['e-renta.sunat.gob.pe'] }),
  SUNAT_NP_LIBERACION_DETRAC: sunat(["a[data-menu='liberacion-detrac']"]),
  EXT_AFPNET: ext({
    url: 'https://www.afpnet.com.pe/seguridad/login',
    dom: ['www.afpnet.com.pe', 'afpnet.com.pe'],
    frame: ['afpnet.com.pe'],
    user: ['#txtUsuario', "input[name='Usuario']"],
    captcha: ['#txtCaptcha', 'div.g-recaptcha'],
    err: ['.validation-summary-errors', '#lblMensajeError'],
    ok: ['afpnet.com.pe/inicio'],
    okDom: ['#menuPrincipal'],
  }),
  EXT_ONP: ext({
    url: 'https://onpvirtual.pe/',
    dom: ['onpvirtual.pe', 'www.onpvirtual.pe'],
    auth: 'DNI_PASS',
    user: ['#txtDocumento', "input[name='documento']"],
    ok: ['onpvirtual.pe/zona-segura'],
    okDom: ['.zona-segura-header', '#menuOnp'],
  }),
  EXT_BN_DETRACCIONES: ext({
    url: 'https://www.bn.com.pe/',
    dom: ['www.bn.com.pe', 'bn.com.pe', 'zonasegura.bn.com.pe'],
    frame: ['bn.com.pe'],
    user: ['#txtUsuario', "input[name='usuario']"],
    err: ['.alert-danger', '#mensajeError'],
    ok: ['bn.com.pe'],
    okDom: ['.menu-detracciones'],
  }),
  EXT_SUNAFIL: sunat([], {
    url: 'https://casillaelectronica.sunafil.gob.pe/',
    dom: ['casillaelectronica.sunafil.gob.pe', 'www.sunafil.gob.pe'],
    frame: ['sunafil.gob.pe', 'api-seguridad.sunat.gob.pe'],
    auth: 'SSO_OR_PASS',
    preClick: ['#btnIngresoSol', "a[href*='sunat']"],
    ok: ['casillaelectronica.sunafil.gob.pe'],
    okDom: ['.casilla-inbox'],
  }),
  EXT_RNP_OSCE_SENCICO: ext({
    url: 'https://www.rnp.gob.pe/',
    dom: ['www.rnp.gob.pe', 'rnp.gob.pe', 'www.osce.gob.pe', 'sencico.gob.pe'],
    frame: ['rnp.gob.pe', 'sencico.gob.pe'],
    auth: 'RUC_USER_PASS',
    field: 'ruc',
    user: ['#txtRuc', "input[name='ruc']"],
    captcha: ['#txtCaptcha', 'div.g-recaptcha'],
    err: ['.alert-danger', '.ui-messages-error'],
    ok: ['rnp.gob.pe', 'sencico.gob.pe'],
    okDom: ['.panel-tramites'],
  }),
  EXT_EMAIL_CLIENTE: ext({
    url: 'https://outlook.live.com/owa/',
    dom: ['outlook.live.com', 'login.live.com', 'accounts.google.com', 'mail.google.com'],
    frame: ['live.com', 'google.com'],
    user: ["input[type='email']", '#identifierId'],
    pass: ["input[type='password']", "input[name='passwd']"],
    submit: ["button[type='submit']", '#idSIButton9'],
    captcha: ["iframe[src*='captcha']"],
    err: ['#usernameError', '#passwordError'],
    ok: ['outlook.live.com/mail', 'mail.google.com/mail'],
    okDom: ["div[role='main']"],
  }),
  PUB_CONSULTA_RUC: ext({
    url: 'https://e-consultaruc.sunat.gob.pe/cl-ti-itmrconsruc/FrameCriterioBusquedaWeb.jsp',
    dom: ['e-consultaruc.sunat.gob.pe', 'www.sunat.gob.pe'],
    auth: 'PUBLIC_RUC',
    field: 'ruc',
    user: ['#txtRuc', "input[name='search1']"],
    pass: null,
    submit: ['#btnAceptar', "button[type='submit']"],
    captcha: ['#txtCodigo', "img[src*='captcha']"],
    err: ['.alert-danger', '#divError'],
    ok: ['e-consultaruc.sunat.gob.pe'],
    okDom: ['.list-group', '#tblResultado'],
  }),
};

export interface PortalSeedRecord {
  catalog: PortalCatalogEntry;
  config: PortalDefinitionConfig;
  selectorsJson: string;
}

/**
 * Construye y valida con Zod los 18 registros canonicos de portal_definitions desde @contabcore/shared.
 */
export function buildOfficialPortalSeedRecords(): PortalSeedRecord[] {
  return OFFICIAL_PORTALS_CATALOG.map((catalog) => {
    const preset = PORTAL_PRESETS[catalog.portalCode];
    const config = PortalDefinitionConfigSchema.parse({
      portalCode: catalog.portalCode,
      displayName: catalog.displayName,
      category: catalog.category,
      credentialKind: catalog.credentialKind,
      vaultCode: catalog.primaryVaultCode,
      alternativeVaultCode: catalog.alternativeVaultCode,
      ...preset,
    });
    const { launchUrl: _launchUrl, ...selectors } = preset;
    return { catalog, config, selectorsJson: JSON.stringify(selectors) };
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
 * Siembra idempotentemente los 18 portales oficiales y license_state PILOT_OPEN sin datos ficticios (RN-02).
 */
export function seedInitialCatalogs(
  db: Database.Database,
  options?: { nowIso?: string; configVersion?: string },
): SeedInitialCatalogsResult {
  const nowIso = options?.nowIso ?? new Date().toISOString();
  const configVersion = options?.configVersion ?? PORTAL_SEED_CONFIG_VERSION;
  const records = buildOfficialPortalSeedRecords();
  const pilotFeaturesJson = JSON.stringify(buildPilotOpenFeaturesMap());

  return runImmediateTransaction(db, () => {
    const insertPortal = db.prepare(
      'INSERT INTO portal_definitions (portal_code, display_name, category, launch_url, requires_credentials, credential_kind, selectors_json, config_version, sort_order, is_active, updated_at, sync_seq) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, 0) ON CONFLICT(portal_code) DO NOTHING',
    );
    let insertedPortalsCount = 0;
    for (const { catalog: cat, config: cfg, selectorsJson } of records) {
      const args = [
        cfg.portalCode,
        cfg.displayName,
        cfg.category,
        cfg.launchUrl,
        cat.requiresCredentials ? 1 : 0,
        cfg.credentialKind,
        selectorsJson,
        configVersion,
        cat.sortOrder,
        nowIso,
      ];
      insertedPortalsCount += insertPortal.run(...args).changes;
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
