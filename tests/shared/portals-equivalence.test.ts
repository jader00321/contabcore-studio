import { describe, expect, it } from 'vitest';
import {
  CLIENT_LIFECYCLE_STATUSES,
  OFFICIAL_PORTALS_CATALOG,
  PLAME_MODES,
  PORTAL_CATEGORIES,
  PORTAL_CREDENTIAL_KINDS,
  SEMAPHORE_STATUSES,
  TAX_REGIMES,
  VAULT_PORTAL_CODES,
  resolveVaultCodeForPortal,
} from '@contabcore/shared/tax/constants';
import { buildDefaultPortalConfigs } from '../../apps/desktop/src/server/portals/portals-catalog-data';

describe('constants y mapa de equivalencia de los 18 portales', () => {
  it('mantiene los catalogos tributarios canonicos completos de DOC-03 y DOC-04', () => {
    expect(TAX_REGIMES).toEqual(['RMT', 'RE', 'RG', 'RUS', '1RA', '4TA', 'SIN_REGIMEN']);
    expect(CLIENT_LIFECYCLE_STATUSES).toEqual([
      'EN_TRAMITE',
      'ACTIVO',
      'SUSPENDIDO_TEMPORAL',
      'BAJA_DEFINITIVA',
      'BAJA_OFICIO',
    ]);
    expect(PLAME_MODES).toEqual(['NO', 'PLAME', 'PLAME_AFP', 'PLAME_RXH']);
    expect(SEMAPHORE_STATUSES).toHaveLength(6);
    expect(VAULT_PORTAL_CODES).toHaveLength(10);
    expect(PORTAL_CREDENTIAL_KINDS).toHaveLength(11);
    expect(PORTAL_CATEGORIES).toHaveLength(4);
  });

  it('registra exactamente los 18 portales en orden consecutivo sin codigos duplicados', () => {
    expect(OFFICIAL_PORTALS_CATALOG).toHaveLength(18);

    const orders = OFFICIAL_PORTALS_CATALOG.map((entry) => entry.sortOrder);
    expect(orders).toEqual(Array.from({ length: 18 }, (_, index) => index + 1));

    const uniqueCodes = new Set(OFFICIAL_PORTALS_CATALOG.map((entry) => entry.portalCode));
    expect(uniqueCodes.size).toBe(18);
  });

  it('resuelve credenciales primarias, alternativas, SUNAFIL SSO/dedicada, selector dual #16 y consulta publica #18', () => {
    expect(resolveVaultCodeForPortal('SUNAT_SOL_BUZON')).toBe('SUNAT_SOL');
    expect(resolveVaultCodeForPortal('SUNAT_SOL_SEE', { preferAlternative: true })).toBe(
      'SUNAT_DNI',
    );
    expect(resolveVaultCodeForPortal('SUNAT_NP_SIRE')).toBe('SUNAT_SOL');
    expect(resolveVaultCodeForPortal('EXT_AFPNET')).toBe('AFPNET');
    expect(resolveVaultCodeForPortal('EXT_ONP', { availableVaultCodes: ['SUNAT_DNI'] })).toBe(
      'SUNAT_DNI',
    );
    expect(resolveVaultCodeForPortal('EXT_BN_DETRACCIONES')).toBe('DETRACCIONES_BN');
    expect(resolveVaultCodeForPortal('EXT_EMAIL_CLIENTE')).toBe('EMAIL_CLIENTE');

    // SUNAFIL: fallback SSO SUNAT_SOL o credencial propia SUNAFIL si existe en boveda
    expect(resolveVaultCodeForPortal('EXT_SUNAFIL', { availableVaultCodes: ['SUNAT_SOL'] })).toBe(
      'SUNAT_SOL',
    );
    expect(
      resolveVaultCodeForPortal('EXT_SUNAFIL', { availableVaultCodes: ['SUNAT_SOL', 'SUNAFIL'] }),
    ).toBe('SUNAFIL');

    // Portal #16 selector dual integrado
    const portal16 = OFFICIAL_PORTALS_CATALOG.find(
      (entry) => entry.portalCode === 'EXT_RNP_OSCE_SENCICO',
    );
    expect(portal16?.isDualSelector).toBe(true);
    expect(resolveVaultCodeForPortal('EXT_RNP_OSCE_SENCICO')).toBe('RNP_OSCE');
    expect(resolveVaultCodeForPortal('EXT_RNP_OSCE_SENCICO', { dualChoice: 'SENCICO' })).toBe(
      'SENCICO',
    );

    // Portal #18 publico sin credencial en boveda
    expect(resolveVaultCodeForPortal('PUB_CONSULTA_RUC')).toBeNull();
  });

  it('usa tildes correctas en catalogo oficial y URLs oficiales de AFPnet y BN Detracciones', () => {
    const names = new Map(OFFICIAL_PORTALS_CATALOG.map((p) => [p.portalCode, p.displayName]));
    expect(names.get('SUNAT_SOL_BUZON')).toBe('Buzón Electrónico');
    expect(names.get('SUNAT_SOL_RUC_TRAMITES')).toBe(
      'Suspensión / Reactivación / Modificación RUC',
    );
    expect(names.get('SUNAT_NP_DECLARA_FACIL')).toBe('Declara Fácil (PDT 621 + NPS)');
    expect(names.get('SUNAT_NP_LIBERACION_DETRAC')).toBe('Liberación de Fondos de Detracciones');
    expect(names.get('EXT_BN_DETRACCIONES')).toBe('Banco de la Nación Detracciones');
    expect(names.get('EXT_SUNAFIL')).toBe('Casilla Electrónica SUNAFIL');
    expect(names.get('EXT_EMAIL_CLIENTE')).toBe('Correo Electrónico del Cliente (Webmail)');
    expect(names.get('PUB_CONSULTA_RUC')).toBe('Consulta RUC Pública SUNAT');

    const configs = new Map(buildDefaultPortalConfigs().map((p) => [p.portalCode, p]));
    const afp = configs.get('EXT_AFPNET');
    expect(afp?.launchUrl).toBe('https://www.afpnet.com.pe/');
    expect(afp?.authMode).toBe('RUC_USER_PASS');

    const bn = configs.get('EXT_BN_DETRACCIONES');
    expect(bn?.launchUrl).toBe('https://bancaporinternet.bn.com.pe/BNWeb/Inicio');
    expect(bn?.allowedDomains).toEqual(
      expect.arrayContaining(['bancaporinternet.bn.com.pe', 'zonasegura.bn.com.pe']),
    );
  });
});
