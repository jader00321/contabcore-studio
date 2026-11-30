import {
  PortalsConfigManifestSchema,
  type PortalDefinitionConfig,
  type PortalsConfigManifest,
} from '@contabcore/shared';
import { verifyPortalsConfigSignature } from '../../server/portals/default-portals-config';

export class PortalHotReloadError extends Error {
  readonly code: 'INVALID_PORTALS_SIGNATURE' | 'INVALID_PORTALS_MANIFEST';

  constructor(code: PortalHotReloadError['code'], message: string) {
    super(message);
    this.name = 'PortalHotReloadError';
    this.code = code;
  }
}

export interface PortalHotReloadControllerOptions {
  initialManifest: PortalsConfigManifest;
  trustedPublicKeyPem: string;
  onManifestApplied?: (manifest: PortalsConfigManifest) => void;
}

export interface PortalHotUpdateReceipt {
  applied: true;
  configVersion: string;
  portalsCount: number;
}

function indexPortalsByCode(manifest: PortalsConfigManifest): Map<string, PortalDefinitionConfig> {
  const map = new Map<string, PortalDefinitionConfig>();
  for (const portal of manifest.portals) {
    map.set(portal.portalCode, portal);
  }
  return map;
}

/** Controla el intercambio atomico en memoria de portals.config.json sin cerrar WebContentsView activos. */
export class PortalHotReloadController {
  private activeManifest: PortalsConfigManifest;
  private portalMap: Map<string, PortalDefinitionConfig>;
  private readonly trustedPublicKeyPem: string;
  private readonly onManifestApplied?: (manifest: PortalsConfigManifest) => void;

  constructor(options: PortalHotReloadControllerOptions) {
    const validated = PortalsConfigManifestSchema.parse(options.initialManifest);
    this.activeManifest = validated;
    this.portalMap = indexPortalsByCode(validated);
    this.trustedPublicKeyPem = options.trustedPublicKeyPem;
    this.onManifestApplied = options.onManifestApplied;
  }

  getActiveManifest(): PortalsConfigManifest {
    return this.activeManifest;
  }

  getConfigVersion(): string {
    return this.activeManifest.configVersion;
  }

  getPortalConfig(portalCode: string): PortalDefinitionConfig | null {
    return this.portalMap.get(portalCode) ?? null;
  }

  /** Valida esquema Zod + firma Ed25519 antes de reemplazar adaptadores sin cerrar pestanas abiertas. */
  applyHotUpdate(
    newManifest: unknown,
    trustedPublicKeyPem = this.trustedPublicKeyPem,
  ): PortalHotUpdateReceipt {
    const parsed = PortalsConfigManifestSchema.safeParse(newManifest);
    if (!parsed.success) {
      throw new PortalHotReloadError(
        'INVALID_PORTALS_MANIFEST',
        'Estructura invalida al aplicar actualizacion en caliente de portals.config.json.',
      );
    }

    if (!verifyPortalsConfigSignature(parsed.data, trustedPublicKeyPem)) {
      throw new PortalHotReloadError(
        'INVALID_PORTALS_SIGNATURE',
        'INVALID_PORTALS_SIGNATURE: firma Ed25519 rechazada para portals.config.json.',
      );
    }

    this.activeManifest = parsed.data;
    this.portalMap = indexPortalsByCode(parsed.data);
    this.onManifestApplied?.(parsed.data);

    return {
      applied: true,
      configVersion: parsed.data.configVersion,
      portalsCount: parsed.data.portals.length,
    };
  }
}
