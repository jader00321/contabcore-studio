import {
  OFFICIAL_PORTALS_CATALOG,
  type OfficialPortalCode,
  type PortalDefinitionConfig,
} from '@contabcore/shared';

type PortalAdapterSpec = Omit<
  PortalDefinitionConfig,
  | 'portalCode'
  | 'displayName'
  | 'category'
  | 'credentialKind'
  | 'vaultCode'
  | 'alternativeVaultCode'
>;

const SUNAT_SOL_DOMAINS = [
  'api-seguridad.sunat.gob.pe',
  'e-menu.sunat.gob.pe',
  'ww1.sunat.gob.pe',
  'ww3.sunat.gob.pe',
];

const SUNAT_SOL_LOGIN_URL =
  'https://api-seguridad.sunat.gob.pe/v1/clientessol/4f3b88b3-d9d6-402a-b85d-6a0bc85774e2/oauth2/loginMenuSol';

const SUNAT_SOL_STEPS: PortalAdapterSpec['loginSteps'] = [
  { action: 'CLICK_IF_PRESENT', selectors: ['#btnPorRuc', "button[data-mode='ruc']"] },
  {
    action: 'FILL_FIELD',
    field: 'ruc',
    selectors: ['#txtRuc', "input[name='txtRuc']", "input[placeholder*='RUC']"],
  },
  {
    action: 'FILL_FIELD',
    field: 'username',
    selectors: ['#txtUsuario', "input[name='txtUsuario']"],
  },
  {
    action: 'FILL_SECRET',
    field: 'password',
    selectors: ['#txtContrasena', "input[name='txtContrasena']", "input[type='password']"],
  },
  { action: 'SUBMIT', selectors: ['#btnAceptar', "button[type='submit']"] },
];

const SUNAT_SOL_CAPTCHA = ['#txtCodigoCaptcha', "img[src*='captcha']"];
const SUNAT_SOL_ERRORS = ['.alert-danger', '#spanMensajeError', "div[role='alert']"];

function buildSunatSolSpec(
  menuClickSequence: string[],
  extraDomains: string[] = [],
  extraSuccessUrls: string[] = [],
  extraSuccessDom: string[] = [],
): PortalAdapterSpec {
  return {
    launchUrl: SUNAT_SOL_LOGIN_URL,
    allowedDomains: [...SUNAT_SOL_DOMAINS, ...extraDomains],
    frameTarget: {
      mode: 'ANY_MATCHING_FRAME',
      urlContains: ['api-seguridad.sunat.gob.pe', 'e-menu.sunat.gob.pe', ...extraDomains],
    },
    authMode: 'RUC_USER_PASS',
    loginSteps: SUNAT_SOL_STEPS,
    captchaSelectors: SUNAT_SOL_CAPTCHA,
    errorSelectors: SUNAT_SOL_ERRORS,
    successIndicator: {
      urlContains: ['e-menu.sunat.gob.pe/cl-ti-itmenu', 'MenuInternet.htm', ...extraSuccessUrls],
      domSelectors: ['#divUsuario', '#iframeApplication', ...extraSuccessDom],
    },
    postLoginNavigation: { menuClickSequence },
  };
}

const PORTAL_ADAPTER_SPECS: Record<OfficialPortalCode, PortalAdapterSpec> = {
  SUNAT_SOL_BUZON: buildSunatSolSpec(['#nivel1_buzon', "a[data-menu='buzon-electronico']"]),
  SUNAT_SOL_FICHA_RUC: buildSunatSolSpec(['#nivel2_ficha_ruc', "a[data-menu='ficha-ruc']"]),
  SUNAT_SOL_SEE: buildSunatSolSpec(['#nivel2_see_sol', "a[data-menu='comprobantes']"]),
  SUNAT_SOL_DEUDA_FRACC: buildSunatSolSpec(['#nivel2_deudas', "a[data-menu='valores-deuda']"]),
  SUNAT_SOL_T_REGISTRO: buildSunatSolSpec(['#nivel2_t_registro', "a[data-menu='t-registro']"]),
  SUNAT_SOL_RUC_TRAMITES: buildSunatSolSpec([
    '#nivel2_ruc_tramites',
    "a[data-menu='suspension-ruc']",
  ]),
  SUNAT_NP_DECLARA_FACIL: buildSunatSolSpec(
    ["li[data-module='declaraciones']", "a[data-submodule='declara-facil']"],
    ['e-renta.sunat.gob.pe'],
    ['e-renta.sunat.gob.pe'],
    ['.declara-facil-app'],
  ),
  SUNAT_NP_SIRE: buildSunatSolSpec(
    ["li[data-module='empresas']", "a[data-submodule='sire']"],
    ['api-sire.sunat.gob.pe'],
    ['sire'],
    ['.sire-workspace'],
  ),
  SUNAT_NP_RENTA_ANUAL: buildSunatSolSpec(
    ["li[data-module='renta-anual']", "a[data-submodule='f710']"],
    ['renta.sunat.gob.pe'],
    ['renta.sunat.gob.pe'],
    ['#appRentaAnual'],
  ),
  SUNAT_NP_PLAME: buildSunatSolSpec(
    ["li[data-module='planilla']", "a[data-submodule='plame']"],
    ['e-planilla.sunat.gob.pe'],
    ['plame'],
    ['#appPlame'],
  ),
  SUNAT_NP_LIBERACION_DETRAC: buildSunatSolSpec(["a[data-menu='detracciones-liberacion']"]),
  EXT_AFPNET: {
    launchUrl: 'https://www.afpnet.com.pe/',
    allowedDomains: ['www.afpnet.com.pe', 'afpnet.com.pe'],
    frameTarget: { mode: 'ANY_MATCHING_FRAME', urlContains: ['afpnet.com.pe'] },
    authMode: 'RUC_USER_PASS',
    loginSteps: [
      {
        action: 'FILL_FIELD',
        field: 'ruc',
        selectors: [
          "input[placeholder*='RUC']",
          '#txtRuc',
          "input[name*='ruc' i]",
          "input[formcontrolname*='ruc' i]",
        ],
      },
      {
        action: 'FILL_FIELD',
        field: 'username',
        selectors: [
          '#txtUsuario',
          "input[name='Usuario']",
          "input[formcontrolname='usuario']",
          "input[placeholder*='Usuario']",
        ],
      },
      {
        action: 'FILL_SECRET',
        field: 'password',
        selectors: [
          '#txtClave',
          "input[name='Clave']",
          "input[formcontrolname='clave']",
          "input[type='password']",
        ],
      },
      { action: 'SUBMIT', selectors: ['#btnIngresar', "button[type='submit']"] },
    ],
    captchaSelectors: ['#txtCaptcha', 'div.g-recaptcha', "iframe[src*='recaptcha']"],
    errorSelectors: [
      '.validation-summary-errors',
      '.alert-error',
      '.alert-danger',
      '#lblMensajeError',
    ],
    successIndicator: {
      urlContains: ['afpnet.com.pe/inicio', 'afpnet.com.pe/planillas', 'afpnet.com.pe/portal'],
      domSelectors: ['#menuPrincipal', '.afpnet-user-header'],
    },
    postLoginNavigation: { menuClickSequence: [] },
  },
  EXT_ONP: {
    launchUrl: 'https://onpvirtual.pe/tuzonasegura/login',
    allowedDomains: ['onpvirtual.pe', 'www.onpvirtual.pe', 'tuzonasegura.onp.gob.pe'],
    frameTarget: { mode: 'MAIN_FRAME', urlContains: ['onpvirtual.pe', 'onp.gob.pe'] },
    authMode: 'DNI_PASS',
    loginSteps: [
      {
        action: 'FILL_FIELD',
        field: 'username',
        selectors: ['#txtDocumento', "input[name='documento']", "input[maxlength='8']"],
      },
      {
        action: 'FILL_SECRET',
        field: 'password',
        selectors: ['#txtClaveVirtual', "input[name='clave']", "input[type='password']"],
      },
      { action: 'SUBMIT', selectors: ['#btnIngresarOnp', "button[type='submit']"] },
    ],
    captchaSelectors: ['#txtCaptchaOnp', 'div.g-recaptcha'],
    errorSelectors: ['.alert-danger', '.error-login'],
    successIndicator: { urlContains: ['tuzonasegura', 'inicio'], domSelectors: ['.onp-dashboard'] },
    postLoginNavigation: { menuClickSequence: [] },
  },
  EXT_BN_DETRACCIONES: {
    launchUrl: 'https://bancaporinternet.bn.com.pe/BNWeb/Inicio',
    allowedDomains: [
      'bancaporinternet.bn.com.pe',
      'zonasegura.bn.com.pe',
      'cel.bn.com.pe',
      'www.bn.com.pe',
      'bn.com.pe',
    ],
    frameTarget: { mode: 'MAIN_FRAME', urlContains: ['bn.com.pe'] },
    authMode: 'USER_PASS',
    loginSteps: [
      {
        action: 'FILL_FIELD',
        field: 'username',
        selectors: ['#txtCuenta', "input[name='usuario']", "input[name='cuenta']"],
      },
      {
        action: 'FILL_SECRET',
        field: 'password',
        selectors: ['#txtClaveBn', "input[name='clave']", "input[type='password']"],
      },
      { action: 'SUBMIT', selectors: ['#btnIngresarBn', "button[type='submit']"] },
    ],
    captchaSelectors: ['#txtCaptchaBn', "img[src*='captcha']"],
    errorSelectors: ['.error-bn', '.alert-danger'],
    successIndicator: {
      urlContains: ['bn.com.pe/detracciones/inicio', 'BNWeb'],
      domSelectors: ['#menuDetracciones'],
    },
    postLoginNavigation: { menuClickSequence: [] },
  },
  EXT_SUNAFIL: {
    launchUrl: 'https://casillaelectronica.sunafil.gob.pe/',
    allowedDomains: [
      'casillaelectronica.sunafil.gob.pe',
      'aplicativosweb6.sunafil.gob.pe',
      'www.sunafil.gob.pe',
      ...SUNAT_SOL_DOMAINS,
    ],
    frameTarget: {
      mode: 'ANY_MATCHING_FRAME',
      urlContains: [
        'casillaelectronica.sunafil.gob.pe',
        'sunafil.gob.pe',
        'api-seguridad.sunat.gob.pe',
      ],
    },
    authMode: 'SSO_OR_PASS',
    loginSteps: [
      { action: 'CLICK_IF_PRESENT', selectors: ['#btnIngresoSol', "a[href*='loginMenuSol']"] },
      ...SUNAT_SOL_STEPS,
    ],
    captchaSelectors: ['#txtCodigoCaptcha', 'div.g-recaptcha'],
    errorSelectors: ['.alert-danger', '#spanMensajeError'],
    successIndicator: {
      urlContains: ['casillaelectronica.sunafil.gob.pe/bandeja'],
      domSelectors: ['.casilla-bandeja'],
    },
    postLoginNavigation: { menuClickSequence: [] },
  },
  EXT_RNP_OSCE_SENCICO: {
    launchUrl: 'https://www.rnp.gob.pe/',
    allowedDomains: [
      'www.rnp.gob.pe',
      'rnp.gob.pe',
      'www.osce.gob.pe',
      'wsaportes.sencico.gob.pe',
      'www.sencico.gob.pe',
      'sencico.gob.pe',
    ],
    frameTarget: {
      mode: 'ANY_MATCHING_FRAME',
      urlContains: ['rnp.gob.pe', 'osce.gob.pe', 'sencico.gob.pe'],
    },
    authMode: 'RUC_USER_PASS',
    loginSteps: [
      { action: 'FILL_FIELD', field: 'ruc', selectors: ['#txtRuc', "input[name='ruc']"] },
      {
        action: 'FILL_FIELD',
        field: 'username',
        selectors: ['#txtUsuario', "input[name='usuario']"],
      },
      {
        action: 'FILL_SECRET',
        field: 'password',
        selectors: ['#txtClave', "input[type='password']"],
      },
      { action: 'SUBMIT', selectors: ['#btnIngresar', "button[type='submit']"] },
    ],
    captchaSelectors: ['#txtCaptcha', 'div.g-recaptcha'],
    errorSelectors: ['.alert-danger', '.error-msg'],
    successIndicator: {
      urlContains: ['constancia', 'bandeja', 'menu'],
      domSelectors: ['.rnp-panel', '.sencico-panel'],
    },
    postLoginNavigation: { menuClickSequence: [] },
  },
  EXT_EMAIL_CLIENTE: {
    launchUrl: 'https://outlook.live.com/owa/?nlp=1',
    allowedDomains: [
      'outlook.live.com',
      'login.live.com',
      'account.live.com',
      'login.microsoftonline.com',
      'outlook.office.com',
      'outlook.office365.com',
      'mail.google.com',
      'accounts.google.com',
      'myaccount.google.com',
      'login.yahoo.com',
      'mail.yahoo.com',
      'guce.yahoo.com',
    ],
    frameTarget: {
      mode: 'MAIN_FRAME',
      urlContains: [
        'accounts.google.com',
        'login.live.com',
        'login.microsoftonline.com',
        'login.yahoo.com',
        'mail.google.com',
        'outlook.live.com',
        'outlook.office.com',
      ],
    },
    authMode: 'USER_PASS',
    loginSteps: [
      {
        action: 'FILL_FIELD',
        field: 'username',
        selectors: [
          "input[name='loginfmt']",
          '#i0116',
          '#identifierId',
          '#login-username',
          "input[type='email']",
        ],
      },
      {
        action: 'CLICK_IF_PRESENT',
        selectors: ['#idSIButton9', '#identifierNext button', '#login-signin'],
      },
      {
        action: 'FILL_SECRET',
        field: 'password',
        selectors: [
          "input[name='passwd']",
          '#i0118',
          "input[name='Passwd']",
          '#login-passwd',
          "input[type='password']",
        ],
      },
      {
        action: 'SUBMIT',
        selectors: [
          '#idSIButton9',
          '#passwordNext button',
          '#login-signin',
          "button[type='submit']",
        ],
      },
    ],
    captchaSelectors: ["iframe[src*='recaptcha']", '#captchaimg'],
    errorSelectors: ['#passwordError', '#usernameError', "div[role='alert']"],
    successIndicator: {
      urlContains: [
        'mail.google.com/mail',
        'outlook.live.com/mail',
        'outlook.office.com/mail',
        'mail.yahoo.com',
      ],
      domSelectors: ["[role='main']"],
    },
    postLoginNavigation: { menuClickSequence: [] },
  },
  PUB_CONSULTA_RUC: {
    launchUrl: 'https://e-consultaruc.sunat.gob.pe/cl-ti-itmrconsruc/FrameCriterioBusquedaWeb.jsp',
    allowedDomains: ['e-consultaruc.sunat.gob.pe', 'ww1.sunat.gob.pe'],
    frameTarget: { mode: 'ANY_MATCHING_FRAME', urlContains: ['e-consultaruc.sunat.gob.pe'] },
    authMode: 'PUBLIC_RUC',
    loginSteps: [
      {
        action: 'FILL_FIELD',
        field: 'ruc',
        selectors: ['#txtRuc', "input[name='search1']", "input[name='nroRuc']"],
      },
    ],
    captchaSelectors: ['#txtCodigo', "img[name='imagen']", "iframe[src*='recaptcha']"],
    errorSelectors: ['.alert-danger', '.msg-error'],
    successIndicator: {
      urlContains: ['jcrS00Alias'],
      domSelectors: ['.panel-primary', '.list-group'],
    },
    postLoginNavigation: { menuClickSequence: [] },
  },
};

/** Construye el arreglo canonico de los 18 portales oficiales combinando el catalogo shared DRY con sus adaptadores. */
export function buildDefaultPortalConfigs(): PortalDefinitionConfig[] {
  return OFFICIAL_PORTALS_CATALOG.map((item) => {
    const adapter = PORTAL_ADAPTER_SPECS[item.portalCode];
    return {
      portalCode: item.portalCode,
      displayName: item.displayName,
      category: item.category,
      credentialKind: item.credentialKind,
      vaultCode: item.primaryVaultCode,
      alternativeVaultCode: item.alternativeVaultCode,
      ...adapter,
    };
  });
}
