import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { z } from 'zod';

const StudioPublicSnapshotSchema = z.object({
  studioName: z.string(),
  studioRuc: z.string().nullable().optional(),
  commercialBrand: z.string(),
  logoPath: z.string().nullable(),
  brandAccentHex: z.string().regex(/^#[0-9A-Fa-f]{6}$/),
});

export const PersistedNodeConfigSchema = z.object({
  version: z.literal(1),
  isConfigured: z.boolean(),
  nodeRole: z.enum([
    'UNCONFIGURED',
    'SERVER_MAIN',
    'CLIENT_LAN',
    'CLIENT_REMOTE',
    'CLIENT_HYBRID_BOSS',
  ]),
  deviceId: z.string().min(8),
  deviceName: z.string().min(1),
  serverHost: z.string().min(1),
  serverPort: z.number().int().min(1024).max(65535),
  downloadsRootPath: z.string().min(1),
  pinnedCertSha256: z.string().nullable(),
  tlsCertPem: z.string().nullable(),
  serverIdentityPubPem: z.string().nullable(),
  lanEndpoint: z.string().nullable(),
  tailscaleEndpoint: z.string().nullable(),
  studioSettingsPublic: StudioPublicSnapshotSchema.nullable(),
});

export type PersistedNodeConfig = z.infer<typeof PersistedNodeConfigSchema>;

export interface NodeConfigStore {
  getConfigPath: () => string;
  load: () => PersistedNodeConfig;
  save: (next: PersistedNodeConfig) => PersistedNodeConfig;
  update: (patch: Partial<PersistedNodeConfig>) => PersistedNodeConfig;
}

function generateDefaultDeviceId(): string {
  const hostClean = os
    .hostname()
    .replace(/[^a-zA-Z0-9_-]/g, '')
    .slice(0, 16);
  return `${hostClean || 'CONTAB'}-${crypto.randomUUID().slice(0, 8)}`;
}

export function buildDefaultNodeConfig(defaultDownloadsRoot: string): PersistedNodeConfig {
  return {
    version: 1,
    isConfigured: false,
    nodeRole: 'UNCONFIGURED',
    deviceId: generateDefaultDeviceId(),
    deviceName: os.hostname() || 'PC-Principal',
    serverHost: '127.0.0.1',
    serverPort: 4820,
    downloadsRootPath: defaultDownloadsRoot,
    pinnedCertSha256: null,
    tlsCertPem: null,
    serverIdentityPubPem: null,
    lanEndpoint: null,
    tailscaleEndpoint: null,
    studioSettingsPublic: null,
  };
}

/** Carga configuracion local de nodo desde userData/node-config.json sin exponer secretos. */
export function loadNodeConfig(
  configFilePath: string,
  defaultDownloadsRoot: string,
): PersistedNodeConfig {
  const resolved = path.resolve(configFilePath);
  if (!fs.existsSync(resolved)) {
    return buildDefaultNodeConfig(defaultDownloadsRoot);
  }
  try {
    const raw = JSON.parse(fs.readFileSync(resolved, 'utf8')) as unknown;
    const parsed = PersistedNodeConfigSchema.safeParse(raw);
    if (parsed.success) {
      return parsed.data;
    }
  } catch {
    // Configuracion dañada degrada de manera segura a estado no configurado
  }
  return buildDefaultNodeConfig(defaultDownloadsRoot);
}

/** Escribe de forma atomica (.tmp -> rename) userData/node-config.json. */
export function saveNodeConfig(
  configFilePath: string,
  next: PersistedNodeConfig,
): PersistedNodeConfig {
  const validated = PersistedNodeConfigSchema.parse(next);
  const resolved = path.resolve(configFilePath);
  fs.mkdirSync(path.dirname(resolved), { recursive: true });
  const tempPath = `${resolved}.${crypto.randomUUID()}.tmp`;
  try {
    fs.writeFileSync(tempPath, JSON.stringify(validated, null, 2), 'utf8');
    fs.renameSync(tempPath, resolved);
    return validated;
  } catch (error) {
    if (fs.existsSync(tempPath)) {
      fs.rmSync(tempPath, { force: true });
    }
    throw error;
  }
}

/** Crea un almacen persistente de configuracion de nodo ligado a userData. */
export function createNodeConfigStore(
  userDataDir: string,
  defaultDownloadsRoot: string,
): NodeConfigStore {
  const configFilePath = path.join(path.resolve(userDataDir), 'node-config.json');
  return {
    getConfigPath: () => configFilePath,
    load: () => loadNodeConfig(configFilePath, defaultDownloadsRoot),
    save: (next) => saveNodeConfig(configFilePath, next),
    update: (patch) => {
      const current = loadNodeConfig(configFilePath, defaultDownloadsRoot);
      return saveNodeConfig(configFilePath, { ...current, ...patch, version: 1 });
    },
  };
}
