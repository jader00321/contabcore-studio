import type { StudioSettingsPublic } from '@contabcore/shared/contracts/api';
import {
  DEFAULT_ADMIN_LICENSE,
  DEFAULT_ADMIN_SETTINGS,
  type AdminBridgeApi,
  type AdminUserRecord,
  type AuthorizedUsbDeviceDto,
  type BackupHistoryEntryDto,
  type PairedDeviceDto,
  type ServerAdminStatusDto,
} from './admin-types';
import type { DesktopBridge } from './desktop-bridge';

export * from './admin-types';

async function reqJson<T>(
  url: string,
  method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE',
  token: string | null,
  body?: unknown,
): Promise<T> {
  const headers: Record<string, string> = {};
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(url, {
    method,
    headers,
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
  const data = (await res.json().catch(() => ({}))) as { message?: string; error?: string };
  if (!res.ok) throw new Error(data.message ?? data.error ?? `HTTP ${res.status}`);
  return data as T;
}

const getItems = async <T>(url: string, token: string | null): Promise<T[]> =>
  (await reqJson<{ items: T[] }>(url, 'GET', token)).items ?? [];

/** Construye adaptador HTTP/IPC modular de Administracion, Red y Triple Respaldo (Pantalla 7). */
export function createAdminBridge(
  overrides?: Partial<AdminBridgeApi>,
  options?: {
    baseUrl?: string;
    getAccessToken?: () => string | null;
    desktopBridge?: DesktopBridge;
  },
): AdminBridgeApi {
  const base = options?.baseUrl?.replace(/\/$/, '');
  const tok = () => options?.getAccessToken?.() ?? null;
  let serverStatus: ServerAdminStatusDto = {
    serverState: 'RUNNING',
    port: 4820,
    lanIp: '192.168.1.50',
    tailscaleIp: '100.88.14.22',
    connectedClientsCount: 3,
  };
  let settings: StudioSettingsPublic = { ...DEFAULT_ADMIN_SETTINGS };
  let licenseState = { ...DEFAULT_ADMIN_LICENSE };

  const defaults: AdminBridgeApi = {
    getServerStatus: async () => serverStatus,
    toggleServerState: async (action) => {
      const next = options?.desktopBridge
        ? await options.desktopBridge.toggleServerState(action)
        : {
            serverState: action === 'START' ? ('RUNNING' as const) : ('STOPPED' as const),
            port: 4820,
          };
      serverStatus = { ...serverStatus, ...next };
      return serverStatus;
    },
    generatePairingCode: async () =>
      base
        ? reqJson(`${base}/api/v1/pairing/code`, 'POST', tok(), {})
        : { code: '482915', expiresAt: new Date(Date.now() + 300_000).toISOString() },
    listPairedDevices: async () =>
      base ? getItems<PairedDeviceDto>(`${base}/api/v1/pairing/devices`, tok()) : [],
    revokePairedDevice: async (id) =>
      base
        ? reqJson(`${base}/api/v1/pairing/devices/${id}`, 'DELETE', tok())
        : { revoked: true, deviceId: id },
    listUsers: async () => (base ? getItems<AdminUserRecord>(`${base}/api/v1/users`, tok()) : []),
    createUser: async (input) =>
      base
        ? reqJson(`${base}/api/v1/users`, 'POST', tok(), input)
        : { id: `usr-${Date.now()}`, ...input, isActive: true },
    updateUserPolicy: async ({ id, ...patch }) =>
      base
        ? reqJson(`${base}/api/v1/users/${id}`, 'PATCH', tok(), patch)
        : {
            id,
            username: 'usuario',
            fullName: 'Usuario',
            role: patch.role ?? 'ACCOUNTANT_WORKER',
            canViewSecretsDirect: Boolean(patch.canViewSecretsDirect),
            secretScope: patch.secretScope ?? 'NONE',
            offlineCachePolicy: patch.offlineCachePolicy ?? 'DIRECTORY_ONLY',
            isActive: patch.isActive ?? true,
          },
    unlockUserPin: async (userId) =>
      base
        ? reqJson(`${base}/api/v1/users/${userId}/unlock-pin`, 'POST', tok(), {})
        : { unlocked: true, userId },
    getStudioSettings: async () =>
      base
        ? {
            settings: await reqJson(`${base}/api/v1/studio/settings`, 'GET', tok()),
            license: await reqJson(`${base}/api/v1/license/status`, 'GET', tok()),
          }
        : { settings, license: DEFAULT_ADMIN_LICENSE },
    updateStudioSettings: async (patch) => {
      if (base) return reqJson(`${base}/api/v1/studio/settings`, 'PUT', tok(), patch);
      settings = { ...settings, ...patch };
      return settings;
    },
    getLicenseStatus: async () =>
      base ? reqJson(`${base}/api/v1/license/status`, 'GET', tok()) : licenseState,
    activateLicense: async (licContentOrPath) =>
      base
        ? reqJson(`${base}/api/v1/license/activate`, 'POST', tok(), { licContentOrPath })
        : { success: true, status: licenseState, message: 'Licencia activada.' },
    startTrial: async (durationDays) => {
      if (base)
        return reqJson(`${base}/api/v1/license/start-trial`, 'POST', tok(), {
          durationDays: durationDays ?? 15,
        });
      licenseState = {
        ...licenseState,
        mode: 'COMMERCIAL_SIGNED',
        lifecycleState: 'TRIAL',
        planTier: 'TRIAL',
        billingCycle: 'TRIAL',
      };
      return { success: true, status: licenseState, message: 'Evaluacion gratuita iniciada.' };
    },
    exportTemplatesBundle: async () =>
      base
        ? reqJson(`${base}/api/v1/portability/templates/export`, 'GET', tok())
        : {
            format: 'CONTABCORE_TPL_V1' as const,
            exportedAt: new Date().toISOString(),
            templates: [],
            customFieldDefs: [],
          },
    importTemplatesBundle: async (bundle) =>
      base
        ? reqJson(`${base}/api/v1/portability/templates/import`, 'POST', tok(), bundle)
        : {
            importedCount: bundle.templates.length,
            updatedCount: 0,
            createdCustomFieldsCount: bundle.customFieldDefs?.length ?? 0,
            templateNames: bundle.templates.map((t) => t.name),
          },
    exportSchedulesBundle: async (fiscalYear) =>
      base
        ? reqJson(`${base}/api/v1/portability/schedules/${fiscalYear}/export`, 'GET', tok())
        : {
            format: 'CONTABCORE_SCHED_V1' as const,
            fiscalYear,
            exportedAt: new Date().toISOString(),
            entries: [],
          },
    importSchedulesBundle: async (bundle) =>
      base
        ? reqJson(`${base}/api/v1/portability/schedules/import`, 'POST', tok(), bundle)
        : { fiscalYear: bundle.fiscalYear, upsertedCount: bundle.entries.length },
    createLocalBackup: async (reason) =>
      base
        ? reqJson(`${base}/api/v1/backups/local`, 'POST', tok(), { reason })
        : {
            id: `bak-${Date.now()}`,
            targetType: 'LOCAL',
            fileName: 'contabcore_local.ccbak',
            destinationPathOrId: 'backups/contabcore_local.ccbak',
            sizeBytes: 16384,
            sha256: 'a'.repeat(64),
            status: 'EXITOSO',
            triggerMode: 'MANUAL_SUPERADMIN',
            createdAt: new Date().toISOString(),
          },
    listBackupHistory: async () =>
      base ? getItems<BackupHistoryEntryDto>(`${base}/api/v1/backups/history`, tok()) : [],
    listUsbDevices: async () =>
      base ? getItems<AuthorizedUsbDeviceDto>(`${base}/api/v1/backups/usb-devices`, tok()) : [],
    registerUsbDevice: async (input) =>
      base
        ? reqJson(`${base}/api/v1/backups/usb-devices`, 'POST', tok(), input)
        : {
            id: `usb-${Date.now()}`,
            ...input,
            isActive: true,
            isRevoked: false,
            lastSyncAt: null,
            lastSyncSha256: null,
            syncState: 'CONNECTED',
          },
    revokeUsbDevice: async (id) =>
      base
        ? reqJson(`${base}/api/v1/backups/usb-devices/${id}`, 'DELETE', tok())
        : { revoked: true, id },
    startDriveAuth: async () =>
      base
        ? reqJson(`${base}/api/v1/backups/drive/auth-url`, 'POST', tok(), {})
        : { linked: true, accountEmail: 'estudio@gmail.com', lastUploadAt: null },
    uploadDriveBackup: async () =>
      base
        ? reqJson(`${base}/api/v1/backups/drive/upload`, 'POST', tok(), {})
        : {
            fileId: 'drive-file-1',
            fileName: 'contabcore_drive.ccbak',
            uploadedAt: new Date().toISOString(),
          },
    restoreFromCcbak: async (input) =>
      base
        ? reqJson(`${base}/api/v1/backups/restore`, 'POST', tok(), {
            ccbakPath: input.ccbakPath,
            recoveryKey: input.recoveryKey,
          })
        : {
            restored: true,
            message: 'Restauracion verificada completada.',
            verifiedSha256: 'b'.repeat(64),
          },
    announceLanUpdate: async (input) =>
      base
        ? reqJson(`${base}/api/v1/updates/announce`, 'POST', tok(), {
            version: input.version,
            releaseNotes: input.releaseNotes,
          })
        : { ok: true, version: input.version, fileName: input.installerPath },
    publishSignedPortalsConfig: async (manifest) =>
      base
        ? reqJson(`${base}/api/v1/portals/config`, 'PUT', tok(), manifest)
        : {
            ok: true,
            configVersion: manifest.configVersion,
            portalsCount: manifest.portals.length,
          },
  };
  return { ...defaults, ...overrides };
}
