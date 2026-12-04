import type { StudioSettingsPublic } from '@contabcore/shared/contracts/api';
import type {
  LicenseActivationResult,
  LicenseStatusSnapshot,
} from '@contabcore/shared/contracts/license';
import type { PortalsConfigManifest } from '@contabcore/shared/contracts/portals';
import {
  buildFallbackPortalsManifest,
  DEFAULT_ADMIN_LICENSE,
  DEFAULT_ADMIN_SETTINGS,
  type AdminBridgeApi,
  type AdminUserRecord,
  type AuthorizedUsbDeviceDto,
  type BackupHistoryEntryDto,
  type DriveLinkStatusDto,
  type PairedDeviceDto,
  type ServerAdminStatusDto,
} from './admin-types';
import { createBridgeTransport } from './bridge-transport';
import type { DesktopBridge } from './desktop-bridge';

export * from './admin-types';

const enc = (v: string) => encodeURIComponent(v);
const mkStubStatus = (
  s: ServerAdminStatusDto['serverState'] = 'RUNNING',
): ServerAdminStatusDto => ({
  serverState: s,
  port: 4820,
  lanIp: '192.168.1.50',
  tailscaleIp: '100.88.14.22',
  connectedClientsCount: 3,
});
const mkStubBackup = (): BackupHistoryEntryDto => ({
  id: `bak-${Date.now()}`,
  targetType: 'LOCAL',
  fileName: 'contabcore_local.ccbak',
  destinationPathOrId: 'backups/contabcore_local.ccbak',
  sizeBytes: 16384,
  sha256: 'a'.repeat(64),
  status: 'EXITOSO',
  triggerMode: 'MANUAL_SUPERADMIN',
  createdAt: new Date().toISOString(),
});
const mkStubUsb = (i: {
  hardwareSerial: string;
  volumeSerial: string;
  label: string;
}): AuthorizedUsbDeviceDto => ({
  id: `usb-${Date.now()}`,
  ...i,
  isActive: true,
  isRevoked: false,
  lastSyncAt: null,
  lastSyncSha256: null,
  syncState: 'CONNECTED',
});

/** Construye adaptador HTTP/IPC de Administracion conectado a Fastify en Electron real (sin mocks). */
export function createAdminBridge(
  overrides?: Partial<AdminBridgeApi>,
  options?: {
    baseUrl?: string;
    getAccessToken?: () => string | null;
    desktopBridge?: DesktopBridge;
  },
): AdminBridgeApi {
  const tr = createBridgeTransport(options);
  const live = () => tr.isLiveMode;
  let lastSrv: ServerAdminStatusDto | null = null;
  let stSet = { ...DEFAULT_ADMIN_SETTINGS };
  let stLic: LicenseStatusSnapshot = { ...DEFAULT_ADMIN_LICENSE };
  let stUsers: AdminUserRecord[] = [];
  let stDevs: PairedDeviceDto[] = [];
  let stHist: BackupHistoryEntryDto[] = [];
  let stUsb: AuthorizedUsbDeviceDto[] = [];
  let stDriveStatus: DriveLinkStatusDto = { linked: false, accountEmail: null, lastUploadAt: null };

  const getList = async <T>(path: string, fallback: T[]): Promise<T[]> =>
    live() ? ((await tr.request<{ items: T[] }>('GET', path)).items ?? []) : fallback;

  const defaults: AdminBridgeApi = {
    getServerStatus: async () => {
      if (!live()) return mkStubStatus();
      lastSrv = await tr.request<ServerAdminStatusDto>('GET', '/api/v1/server/status');
      return lastSrv;
    },
    toggleServerState: async (action) => {
      if (!options?.desktopBridge) return mkStubStatus(action === 'START' ? 'RUNNING' : 'STOPPED');
      const next = await options.desktopBridge.toggleServerState(action);
      if (!live()) return { ...mkStubStatus(), serverState: next.serverState, port: next.port };
      if (action === 'START') {
        try {
          lastSrv = await tr.request<ServerAdminStatusDto>('GET', '/api/v1/server/status');
          return lastSrv;
        } catch {
          // Estado IPC directo si Fastify aun enlaza
        }
      }
      return {
        serverState: next.serverState,
        port: next.port,
        lanIp: lastSrv?.lanIp ?? null,
        tailscaleIp: lastSrv?.tailscaleIp ?? null,
        connectedClientsCount: action === 'STOP' ? 0 : (lastSrv?.connectedClientsCount ?? 0),
      };
    },
    generatePairingCode: async () =>
      live()
        ? tr.request('POST', '/api/v1/pairing/code', {})
        : { code: '482915', expiresAt: new Date(Date.now() + 300_000).toISOString() },
    listPairedDevices: async () => getList('/api/v1/pairing/devices', stDevs),
    revokePairedDevice: async (id) => {
      if (live()) return tr.request('DELETE', `/api/v1/pairing/devices/${enc(id)}`);
      stDevs = stDevs.map((d) => (d.deviceId === id ? { ...d, isRevoked: true } : d));
      return { revoked: true, deviceId: id };
    },
    listUsers: async () => getList('/api/v1/users', stUsers),
    createUser: async (i) => {
      if (live()) return tr.request('POST', '/api/v1/users', i);
      const { password: _pw, pin, ...safeFields } = i;
      const nowIso = new Date().toISOString();
      const u: AdminUserRecord = {
        id: `usr-${Date.now()}`,
        ...safeFields,
        portfolioScope:
          safeFields.role === 'ACCOUNTANT_WORKER'
            ? (safeFields.portfolioScope ?? 'ALL_CLIENTS')
            : 'ALL_CLIENTS',
        isActive: true,
        hasPin: typeof pin === 'string' && pin.length > 0,
        pinLocked: false,
        pinLockedUntil: null,
        pinFailedAttempts: 0,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      stUsers = [...stUsers, u];
      return u;
    },
    updateUserPolicy: async ({ id, ...patch }) => {
      if (live()) return tr.request('PATCH', `/api/v1/users/${enc(id)}`, patch);
      const ex = stUsers.find((u) => u.id === id);
      if (!ex) throw new Error('Usuario no encontrado');
      const { password: _pw, pin, clearPin, ...safePatch } = patch;
      const hasNewPin = typeof pin === 'string' && pin.length > 0;
      const shouldClearPin = !hasNewPin && (clearPin === true || pin === null);
      const nextRole = safePatch.role ?? ex.role;
      const upd: AdminUserRecord = {
        ...ex,
        ...safePatch,
        portfolioScope:
          nextRole === 'ACCOUNTANT_WORKER'
            ? (safePatch.portfolioScope ?? ex.portfolioScope ?? 'ALL_CLIENTS')
            : 'ALL_CLIENTS',
        hasPin: hasNewPin ? true : shouldClearPin ? false : ex.hasPin,
        pinLocked: hasNewPin || shouldClearPin ? false : ex.pinLocked,
        pinLockedUntil: hasNewPin || shouldClearPin ? null : (ex.pinLockedUntil ?? null),
        pinFailedAttempts: hasNewPin || shouldClearPin ? 0 : (ex.pinFailedAttempts ?? 0),
        updatedAt: new Date().toISOString(),
      };
      stUsers = stUsers.map((u) => (u.id === id ? upd : u));
      return upd;
    },
    unlockUserPin: async (id) => {
      if (live()) return tr.request('POST', `/api/v1/users/${enc(id)}/unlock-pin`, {});
      stUsers = stUsers.map((u) =>
        u.id === id ? { ...u, pinLocked: false, pinLockedUntil: null, pinFailedAttempts: 0 } : u,
      );
      return { unlocked: true, userId: id };
    },
    getStudioSettings: async () => {
      if (!live()) return { settings: stSet, license: stLic };
      const [settings, license] = await Promise.all([
        tr.request<StudioSettingsPublic>('GET', '/api/v1/studio/settings'),
        tr.request<LicenseStatusSnapshot>('GET', '/api/v1/license/status'),
      ]);
      return { settings, license };
    },
    updateStudioSettings: async (p) => {
      if (live()) return tr.request('PUT', '/api/v1/studio/settings', p);
      stSet = { ...stSet, ...p };
      return stSet;
    },
    getLicenseStatus: async () => (live() ? tr.request('GET', '/api/v1/license/status') : stLic),
    activateLicense: async (licContentOrPath): Promise<LicenseActivationResult> => {
      if (live()) return tr.request('POST', '/api/v1/license/activate', { licContentOrPath });
      stLic = { ...stLic, mode: 'COMMERCIAL_SIGNED', lifecycleState: 'ACTIVE' };
      return { success: true, status: stLic, message: 'Licencia activada.' };
    },
    startTrial: async (durationDays = 15): Promise<LicenseActivationResult> => {
      if (live()) return tr.request('POST', '/api/v1/license/start-trial', { durationDays });
      stLic = {
        ...stLic,
        mode: 'COMMERCIAL_SIGNED',
        lifecycleState: 'TRIAL',
        planTier: 'TRIAL',
        billingCycle: 'TRIAL',
        daysRemaining: durationDays,
      };
      return { success: true, status: stLic, message: 'Evaluacion gratuita iniciada.' };
    },
    exportTemplatesBundle: async () =>
      live()
        ? tr.request('GET', '/api/v1/portability/templates/export')
        : {
            format: 'CONTABCORE_TPL_V1' as const,
            exportedAt: new Date().toISOString(),
            templates: [],
            customFieldDefs: [],
          },
    importTemplatesBundle: async (b) =>
      live()
        ? tr.request('POST', '/api/v1/portability/templates/import', b)
        : {
            importedCount: b.templates.length,
            updatedCount: 0,
            createdCustomFieldsCount: b.customFieldDefs?.length ?? 0,
            templateNames: b.templates.map((t) => t.name),
          },
    exportSchedulesBundle: async (fy) =>
      live()
        ? tr.request('GET', `/api/v1/portability/schedules/${fy}/export`)
        : {
            format: 'CONTABCORE_SCHED_V1' as const,
            fiscalYear: fy,
            exportedAt: new Date().toISOString(),
            entries: [],
          },
    importSchedulesBundle: async (b) =>
      live()
        ? tr.request('POST', '/api/v1/portability/schedules/import', b)
        : { fiscalYear: b.fiscalYear, upsertedCount: b.entries.length },
    createLocalBackup: async (reason) => {
      if (live()) {
        const r = await tr.request<Record<string, unknown>>(
          'POST',
          '/api/v1/backups/local',
          reason ? { reason } : {},
        );
        return {
          id: String(r.id ?? r.backupId ?? `bak-${Date.now()}`),
          targetType: (r.targetType as BackupHistoryEntryDto['targetType']) ?? 'LOCAL',
          fileName: String(r.fileName ?? 'contabcore_local.ccbak'),
          destinationPathOrId: String(r.destinationPathOrId ?? r.filePath ?? r.fileName ?? ''),
          sizeBytes: Number(r.sizeBytes ?? 0),
          sha256: String(r.sha256 ?? ''),
          status: String(r.status ?? 'EXITOSO'),
          triggerMode: String(r.triggerMode ?? 'MANUAL_SUPERADMIN'),
          createdAt: String(r.createdAt ?? new Date().toISOString()),
        };
      }
      const e = mkStubBackup();
      stHist = [e, ...stHist];
      return e;
    },
    listBackupHistory: async () => getList('/api/v1/backups/history', stHist),
    listUsbDevices: async () => getList('/api/v1/backups/usb-devices', stUsb),
    registerUsbDevice: async (i) => {
      if (live()) return tr.request('POST', '/api/v1/backups/usb-devices', i);
      const u = mkStubUsb(i);
      stUsb = [u, ...stUsb];
      return u;
    },
    revokeUsbDevice: async (id) => {
      if (live()) return tr.request('DELETE', `/api/v1/backups/usb-devices/${enc(id)}`);
      stUsb = stUsb.map((u) => (u.id === id ? { ...u, isActive: false, isRevoked: true } : u));
      return { revoked: true, id };
    },
    startDriveAuth: async () => {
      if (live()) await tr.request('POST', '/api/v1/backups/drive/auth-url', {});
      stDriveStatus = {
        linked: true,
        accountEmail: 'estudio@gmail.com',
        lastUploadAt: stDriveStatus.lastUploadAt,
      };
      return stDriveStatus;
    },
    getDriveStatus: async () =>
      live()
        ? tr.request<DriveLinkStatusDto>('GET', '/api/v1/backups/drive/status')
        : stDriveStatus,
    uploadDriveBackup: async () => {
      if (live()) return tr.request('POST', '/api/v1/backups/drive/upload', {});
      const uploadedAt = new Date().toISOString();
      stDriveStatus = { ...stDriveStatus, linked: true, lastUploadAt: uploadedAt };
      return { fileId: 'drive-file-1', fileName: 'contabcore_drive.ccbak', uploadedAt };
    },
    restoreFromCcbak: async (i) => {
      const mode = i.mode ?? 'RECOVERY_KEY';
      if (!live()) {
        return {
          restored: true,
          message: 'Restauración verificada completada.',
          verifiedSha256: 'b'.repeat(64),
          usedMode: mode,
        };
      }
      const body =
        mode === 'ADMIN_PASSWORD' && 'adminPassword' in i
          ? {
              mode: 'ADMIN_PASSWORD',
              ccbakPath: i.ccbakPath,
              adminUsername: i.adminUsername,
              adminPassword: i.adminPassword,
            }
          : {
              mode: 'RECOVERY_KEY',
              ccbakPath: i.ccbakPath,
              recoveryKey: 'recoveryKey' in i ? i.recoveryKey : '',
            };
      const r = await tr.request<{
        restored?: boolean;
        restoredDbPath?: string;
        sha256?: string;
        hasAdminPasswordWrap?: boolean;
      }>('POST', '/api/v1/backups/restore', body);
      return {
        restored: Boolean(r.restored ?? true),
        message: r.restoredDbPath
          ? `Restaurado en ${r.restoredDbPath}`
          : 'Restauración verificada completada.',
        verifiedSha256: r.sha256 ?? 'verified',
        usedMode: mode,
        hasAdminPasswordWrap: r.hasAdminPasswordWrap,
      };
    },
    announceLanUpdate: async (i) => {
      if (!live()) return { ok: true, version: i.version, fileName: i.installerPath };
      if (options?.desktopBridge?.stageLanUpdateArtifact && /[\\/]/.test(i.installerPath)) {
        const staged = await options.desktopBridge.stageLanUpdateArtifact({
          version: i.version,
          sourcePath: i.installerPath,
          sha512: i.sha512,
          ...(i.releaseNotes ? { releaseNotes: i.releaseNotes } : {}),
        });
        if (!staged.ok) {
          throw new Error(staged.error ?? 'No se pudo preparar el instalador LAN en updatesDir.');
        }
      }
      return tr.request('POST', '/api/v1/updates/announce', {
        version: i.version,
        ...(i.releaseNotes ? { releaseNotes: i.releaseNotes } : {}),
      });
    },
    getPortalsConfig: async () =>
      live()
        ? tr.request<PortalsConfigManifest>('GET', '/api/v1/portals/config')
        : buildFallbackPortalsManifest(),
    publishSignedPortalsConfig: async (m) => {
      if (!live())
        return { ok: true, configVersion: m.configVersion, portalsCount: m.portals.length };
      const r = await tr.request<{
        updated?: boolean;
        ok?: boolean;
        configVersion: string;
        portalsCount: number;
      }>('PUT', '/api/v1/portals/config', m);
      return {
        ok: Boolean(r.ok ?? r.updated ?? true),
        configVersion: r.configVersion,
        portalsCount: r.portalsCount,
      };
    },
  };

  return { ...defaults, ...overrides };
}
