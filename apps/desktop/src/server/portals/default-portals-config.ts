import crypto from 'node:crypto';
import {
  PortalsConfigManifestSchema,
  type PortalDefinitionConfig,
  type PortalsConfigManifest,
} from '@contabcore/shared';
import { buildDefaultPortalConfigs } from './portals-catalog-data';

export const DEFAULT_PORTALS_CONFIG_VERSION = '2026.12.05.1';
export const LEGACY_BUILTIN_PORTALS_VERSIONS = ['2026.11.29.1', '2026.12.02.1'] as const;

function canonicalizeValue(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(canonicalizeValue);
  }
  if (value !== null && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const key of Object.keys(value as Record<string, unknown>).sort()) {
      out[key] = canonicalizeValue((value as Record<string, unknown>)[key]);
    }
    return out;
  }
  return value;
}

/** Genera la serializacion JSON canonica deterministica sobre el manifiesto sin el campo de firma. */
export function canonicalizePortalsManifestPayload(
  manifest: Pick<PortalsConfigManifest, 'schemaVersion' | 'configVersion' | 'issuedAt' | 'portals'>,
): string {
  return JSON.stringify(
    canonicalizeValue({
      schemaVersion: manifest.schemaVersion,
      configVersion: manifest.configVersion,
      issuedAt: manifest.issuedAt,
      portals: manifest.portals,
    }),
  );
}

/** Firma un arreglo de portales validado por Zod usando la llave privada Ed25519 del servidor. */
export function signPortalsManifest(
  serverIdentityPrivPem: string,
  options?: {
    portals?: PortalDefinitionConfig[];
    configVersion?: string;
    issuedAt?: string;
  },
): PortalsConfigManifest {
  const portals = options?.portals ?? buildDefaultPortalConfigs();
  const basePayload = {
    schemaVersion: 1 as const,
    configVersion: options?.configVersion ?? DEFAULT_PORTALS_CONFIG_VERSION,
    issuedAt: options?.issuedAt ?? new Date().toISOString(),
    portals,
  };
  const canonical = canonicalizePortalsManifestPayload(basePayload);
  const signatureEd25519 = crypto
    .sign(null, Buffer.from(canonical, 'utf8'), serverIdentityPrivPem)
    .toString('base64');

  return PortalsConfigManifestSchema.parse({
    ...basePayload,
    signatureEd25519,
  });
}

/** Verifica esquema Zod y firma Ed25519 deterministica del manifiesto portals.config.json antes de inyectar credenciales. */
export function verifyPortalsConfigSignature(
  manifest: unknown,
  serverIdentityPubPem: string,
): manifest is PortalsConfigManifest {
  const parsed = PortalsConfigManifestSchema.safeParse(manifest);
  if (!parsed.success) {
    return false;
  }
  try {
    const canonical = canonicalizePortalsManifestPayload(parsed.data);
    const sigBuf = Buffer.from(parsed.data.signatureEd25519, 'base64');
    if (sigBuf.length === 0) return false;
    return crypto.verify(null, Buffer.from(canonical, 'utf8'), serverIdentityPubPem, sigBuf);
  } catch {
    return false;
  }
}

export { buildDefaultPortalConfigs };
