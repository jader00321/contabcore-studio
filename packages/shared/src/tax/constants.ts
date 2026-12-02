export const TAX_REGIMES = ['RMT', 'RE', 'RG', 'RUS', '1RA', '4TA', 'SIN_REGIMEN'] as const;
export type TaxRegime = (typeof TAX_REGIMES)[number];

export const CLIENT_LIFECYCLE_STATUSES = [
  'EN_TRAMITE',
  'ACTIVO',
  'SUSPENDIDO_TEMPORAL',
  'BAJA_DEFINITIVA',
  'BAJA_OFICIO',
] as const;
export type ClientLifecycleStatus = (typeof CLIENT_LIFECYCLE_STATUSES)[number];

export const PLAME_MODES = ['NO', 'PLAME', 'PLAME_AFP', 'PLAME_RXH'] as const;
export type PlameMode = (typeof PLAME_MODES)[number];

export const SEMAPHORE_STATUSES = [
  'PRESENTADO',
  'NO_APLICA',
  'PENDIENTE_LEJANO',
  'POR_VENCER',
  'CRITICO_HOY',
  'VENCIDO',
] as const;
export type SemaphoreStatus = (typeof SEMAPHORE_STATUSES)[number];

export const VAULT_PORTAL_CODES = [
  'SUNAT_SOL',
  'SUNAT_DNI',
  'AFPNET',
  'ONP',
  'DETRACCIONES_BN',
  'SUNAFIL',
  'RNP_OSCE',
  'SENCICO',
  'EMAIL_CLIENTE',
  'CUSTOM',
] as const;
export type VaultPortalCode = (typeof VAULT_PORTAL_CODES)[number];

export const PORTAL_CREDENTIAL_KINDS = [
  'SOL',
  'DNI_CLAVE',
  'AFPNET',
  'ONP',
  'DETRACCIONES_BN',
  'SUNAFIL',
  'RNP_OSCE',
  'SENCICO',
  'EMAIL_CLIENTE',
  'PUBLIC_RUC',
  'CUSTOM',
] as const;
export type PortalCredentialKind = (typeof PORTAL_CREDENTIAL_KINDS)[number];

export const PORTAL_CATEGORIES = [
  'SUNAT_SOL',
  'SUNAT_NUEVA_PLATAFORMA',
  'EXTERNO',
  'CONSULTA_PUBLICA',
] as const;
export type PortalCategory = (typeof PORTAL_CATEGORIES)[number];

export interface PortalCatalogEntry {
  readonly sortOrder: number;
  readonly portalCode: OfficialPortalCode;
  readonly category: PortalCategory;
  readonly displayName: string;
  readonly credentialKind: PortalCredentialKind;
  readonly requiresCredentials: boolean;
  readonly primaryVaultCode: VaultPortalCode | null;
  readonly alternativeVaultCode: VaultPortalCode | null;
  readonly isDualSelector: boolean;
  readonly dualOptions?: readonly VaultPortalCode[];
}

export const OFFICIAL_PORTALS_CATALOG = [
  {
    sortOrder: 1,
    portalCode: 'SUNAT_SOL_BUZON',
    category: 'SUNAT_SOL',
    displayName: 'Buzón Electrónico',
    credentialKind: 'SOL',
    requiresCredentials: true,
    primaryVaultCode: 'SUNAT_SOL',
    alternativeVaultCode: 'SUNAT_DNI',
    isDualSelector: false,
  },
  {
    sortOrder: 2,
    portalCode: 'SUNAT_SOL_FICHA_RUC',
    category: 'SUNAT_SOL',
    displayName: 'Ficha RUC',
    credentialKind: 'SOL',
    requiresCredentials: true,
    primaryVaultCode: 'SUNAT_SOL',
    alternativeVaultCode: 'SUNAT_DNI',
    isDualSelector: false,
  },
  {
    sortOrder: 3,
    portalCode: 'SUNAT_SOL_SEE',
    category: 'SUNAT_SOL',
    displayName: 'SEE-SOL (Facturas / Boletas / RHE / GRE)',
    credentialKind: 'SOL',
    requiresCredentials: true,
    primaryVaultCode: 'SUNAT_SOL',
    alternativeVaultCode: 'SUNAT_DNI',
    isDualSelector: false,
  },
  {
    sortOrder: 4,
    portalCode: 'SUNAT_SOL_DEUDA_FRACC',
    category: 'SUNAT_SOL',
    displayName: 'Consulta de Deuda / Valores / Fraccionamientos',
    credentialKind: 'SOL',
    requiresCredentials: true,
    primaryVaultCode: 'SUNAT_SOL',
    alternativeVaultCode: 'SUNAT_DNI',
    isDualSelector: false,
  },
  {
    sortOrder: 5,
    portalCode: 'SUNAT_SOL_T_REGISTRO',
    category: 'SUNAT_SOL',
    displayName: 'T-Registro',
    credentialKind: 'SOL',
    requiresCredentials: true,
    primaryVaultCode: 'SUNAT_SOL',
    alternativeVaultCode: null,
    isDualSelector: false,
  },
  {
    sortOrder: 6,
    portalCode: 'SUNAT_SOL_RUC_TRAMITES',
    category: 'SUNAT_SOL',
    displayName: 'Suspensión / Reactivación / Modificación RUC',
    credentialKind: 'SOL',
    requiresCredentials: true,
    primaryVaultCode: 'SUNAT_SOL',
    alternativeVaultCode: 'SUNAT_DNI',
    isDualSelector: false,
  },
  {
    sortOrder: 7,
    portalCode: 'SUNAT_NP_DECLARA_FACIL',
    category: 'SUNAT_NUEVA_PLATAFORMA',
    displayName: 'Declara Fácil (PDT 621 + NPS)',
    credentialKind: 'SOL',
    requiresCredentials: true,
    primaryVaultCode: 'SUNAT_SOL',
    alternativeVaultCode: null,
    isDualSelector: false,
  },
  {
    sortOrder: 8,
    portalCode: 'SUNAT_NP_SIRE',
    category: 'SUNAT_NUEVA_PLATAFORMA',
    displayName: 'SIRE (RVIE / RCE)',
    credentialKind: 'SOL',
    requiresCredentials: true,
    primaryVaultCode: 'SUNAT_SOL',
    alternativeVaultCode: null,
    isDualSelector: false,
  },
  {
    sortOrder: 9,
    portalCode: 'SUNAT_NP_RENTA_ANUAL',
    category: 'SUNAT_NUEVA_PLATAFORMA',
    displayName: 'Renta Anual (Form. 710 / 709)',
    credentialKind: 'SOL',
    requiresCredentials: true,
    primaryVaultCode: 'SUNAT_SOL',
    alternativeVaultCode: 'SUNAT_DNI',
    isDualSelector: false,
  },
  {
    sortOrder: 10,
    portalCode: 'SUNAT_NP_PLAME',
    category: 'SUNAT_NUEVA_PLATAFORMA',
    displayName: 'PLAME (PDT 601)',
    credentialKind: 'SOL',
    requiresCredentials: true,
    primaryVaultCode: 'SUNAT_SOL',
    alternativeVaultCode: null,
    isDualSelector: false,
  },
  {
    sortOrder: 11,
    portalCode: 'SUNAT_NP_LIBERACION_DETRAC',
    category: 'SUNAT_NUEVA_PLATAFORMA',
    displayName: 'Liberación de Fondos de Detracciones',
    credentialKind: 'SOL',
    requiresCredentials: true,
    primaryVaultCode: 'SUNAT_SOL',
    alternativeVaultCode: null,
    isDualSelector: false,
  },
  {
    sortOrder: 12,
    portalCode: 'EXT_AFPNET',
    category: 'EXTERNO',
    displayName: 'AFPnet',
    credentialKind: 'AFPNET',
    requiresCredentials: true,
    primaryVaultCode: 'AFPNET',
    alternativeVaultCode: null,
    isDualSelector: false,
  },
  {
    sortOrder: 13,
    portalCode: 'EXT_ONP',
    category: 'EXTERNO',
    displayName: 'Clave ONP',
    credentialKind: 'ONP',
    requiresCredentials: true,
    primaryVaultCode: 'ONP',
    alternativeVaultCode: 'SUNAT_DNI',
    isDualSelector: false,
  },
  {
    sortOrder: 14,
    portalCode: 'EXT_BN_DETRACCIONES',
    category: 'EXTERNO',
    displayName: 'Banco de la Nación Detracciones',
    credentialKind: 'DETRACCIONES_BN',
    requiresCredentials: true,
    primaryVaultCode: 'DETRACCIONES_BN',
    alternativeVaultCode: null,
    isDualSelector: false,
  },
  {
    sortOrder: 15,
    portalCode: 'EXT_SUNAFIL',
    category: 'EXTERNO',
    displayName: 'Casilla Electrónica SUNAFIL',
    credentialKind: 'SUNAFIL',
    requiresCredentials: true,
    primaryVaultCode: 'SUNAT_SOL',
    alternativeVaultCode: 'SUNAFIL',
    isDualSelector: false,
  },
  {
    sortOrder: 16,
    portalCode: 'EXT_RNP_OSCE_SENCICO',
    category: 'EXTERNO',
    displayName: 'RNP / OSCE y SENCICO',
    credentialKind: 'RNP_OSCE',
    requiresCredentials: true,
    primaryVaultCode: 'RNP_OSCE',
    alternativeVaultCode: 'SENCICO',
    isDualSelector: true,
    dualOptions: ['RNP_OSCE', 'SENCICO'],
  },
  {
    sortOrder: 17,
    portalCode: 'EXT_EMAIL_CLIENTE',
    category: 'EXTERNO',
    displayName: 'Correo Electrónico del Cliente (Webmail)',
    credentialKind: 'EMAIL_CLIENTE',
    requiresCredentials: true,
    primaryVaultCode: 'EMAIL_CLIENTE',
    alternativeVaultCode: null,
    isDualSelector: false,
  },
  {
    sortOrder: 18,
    portalCode: 'PUB_CONSULTA_RUC',
    category: 'CONSULTA_PUBLICA',
    displayName: 'Consulta RUC Pública SUNAT',
    credentialKind: 'PUBLIC_RUC',
    requiresCredentials: false,
    primaryVaultCode: null,
    alternativeVaultCode: null,
    isDualSelector: false,
  },
] as const;

export type OfficialPortalCode = (typeof OFFICIAL_PORTALS_CATALOG)[number]['portalCode'];

export interface ResolveVaultCodeOptions {
  dualChoice?: 'RNP_OSCE' | 'SENCICO';
  preferAlternative?: boolean;
  availableVaultCodes?: ReadonlySet<VaultPortalCode> | readonly VaultPortalCode[];
}

/**
 * Resuelve el portal_code canonico de vault_entries a usar para abrir un acceso directo (DOC-04).
 */
export function resolveVaultCodeForPortal(
  portalCode: OfficialPortalCode,
  options?: ResolveVaultCodeOptions,
): VaultPortalCode | null {
  const portal = OFFICIAL_PORTALS_CATALOG.find((item) => item.portalCode === portalCode);
  if (!portal) {
    throw new Error(`Portal no catalogado: ${portalCode}`);
  }
  if (!portal.requiresCredentials) {
    return null;
  }

  if (portal.isDualSelector && options?.dualChoice) {
    if (options.dualChoice === 'SENCICO' || options.dualChoice === 'RNP_OSCE') {
      return options.dualChoice;
    }
  }

  const availableSet = options?.availableVaultCodes
    ? new Set<VaultPortalCode>(options.availableVaultCodes)
    : null;

  // SUNAFIL prioriza credencial dedicada si existe en boveda; de lo contrario usa SSO SUNAT_SOL.
  if (portal.portalCode === 'EXT_SUNAFIL') {
    if (options?.preferAlternative) {
      return 'SUNAFIL';
    }
    if (availableSet?.has('SUNAFIL')) {
      return 'SUNAFIL';
    }
    if (availableSet && !availableSet.has('SUNAT_SOL')) {
      return null;
    }
    return 'SUNAT_SOL';
  }

  if (options?.preferAlternative && portal.alternativeVaultCode) {
    return portal.alternativeVaultCode;
  }

  if (availableSet) {
    if (portal.primaryVaultCode && availableSet.has(portal.primaryVaultCode)) {
      return portal.primaryVaultCode;
    }
    if (portal.alternativeVaultCode && availableSet.has(portal.alternativeVaultCode)) {
      return portal.alternativeVaultCode;
    }
    return null;
  }

  return portal.primaryVaultCode;
}
