import { useCallback, useEffect, useMemo, useState } from 'react';
import { HardDrive, Network, Palette, ShieldAlert, Upload, Users } from 'lucide-react';
import type { AuthUserProfile, StudioSettingsPublic } from '@contabcore/shared/contracts/api';
import type { LicenseStatusSnapshot } from '@contabcore/shared/contracts/license';
import type { PortalsConfigManifest } from '@contabcore/shared/contracts/portals';
import {
  createAdminBridge,
  type AdminBridgeApi,
  type AdminNodeRole,
  type AdminUserRecord,
  type AuthorizedUsbDeviceDto,
  type BackupHistoryEntryDto,
  type DriveLinkStatusDto,
  type PairedDeviceDto,
  type PairingCodeDto,
  type ServerAdminStatusDto,
} from '../../services/admin-bridge';
import { createDesktopBridge, type DesktopBridge } from '../../services/desktop-bridge';
import { formatUserRoleLabel } from '../../services/ui-labels';
import { PairingAndDevicesPanel } from './PairingAndDevicesPanel';
import { ServerOneClickCard } from './ServerOneClickCard';
import { TripleBackupPanel } from './TripleBackupPanel';
import { UpdatesAndPortalsPanel } from './UpdatesAndPortalsPanel';
import { UsersPermissionsPanel } from './UsersPermissionsPanel';
import { WhiteLabelSettingsForm } from './WhiteLabelSettingsForm';

export type AdminSubTabId = 'network' | 'users' | 'whitelabel' | 'backups' | 'updates';

export interface AdminCenterCoordinatorProps {
  currentUser: AuthUserProfile;
  nodeRole: AdminNodeRole;
  isContingencyOffline: boolean;
  desktopBridge?: DesktopBridge;
  adminBridge?: AdminBridgeApi;
  initialSubTab?: AdminSubTabId;
  onServerStateSynced?: (status: ServerAdminStatusDto) => void;
}

const ADMIN_TABS: readonly {
  id: AdminSubTabId;
  label: string;
  superadminOnly: boolean;
  icon: typeof Network;
}[] = [
  { id: 'network', label: 'Red y Servidor', superadminOnly: false, icon: Network },
  { id: 'users', label: 'Usuarios y Roles', superadminOnly: true, icon: Users },
  { id: 'whitelabel', label: 'Marca Blanca', superadminOnly: true, icon: Palette },
  { id: 'backups', label: 'Triple Respaldo', superadminOnly: false, icon: HardDrive },
  { id: 'updates', label: 'Actualizaciones y Portales', superadminOnly: true, icon: Upload },
];

/** Coordinador modular de Pantalla 7: Centro de Administracion, Red y Triple Respaldo (DOC-05 §8.1). */
export function AdminCenterCoordinator({
  currentUser,
  nodeRole,
  isContingencyOffline,
  desktopBridge,
  adminBridge: providedBridge,
  initialSubTab = 'network',
  onServerStateSynced,
}: AdminCenterCoordinatorProps) {
  const isSuperAdmin = currentUser.role === 'SUPERADMIN';
  const isAdminAllowed = isSuperAdmin || currentUser.role === 'OPERATIONAL_ADMIN';

  const desktop = useMemo(() => desktopBridge ?? createDesktopBridge(), [desktopBridge]);
  const bridge = useMemo(
    () => providedBridge ?? createAdminBridge(undefined, { desktopBridge: desktop }),
    [desktop, providedBridge],
  );

  const visibleTabs = useMemo(
    () => ADMIN_TABS.filter((t) => isSuperAdmin || !t.superadminOnly),
    [isSuperAdmin],
  );
  const [subTab, setSubTab] = useState<AdminSubTabId>(
    visibleTabs.some((t) => t.id === initialSubTab) ? initialSubTab : 'network',
  );

  const [serverStatus, setServerStatus] = useState<ServerAdminStatusDto | null>(null);
  const [togglingServer, setTogglingServer] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);
  const [pairingCode, setPairingCode] = useState<PairingCodeDto | null>(null);
  const [generatingCode, setGeneratingCode] = useState(false);
  const [devices, setDevices] = useState<PairedDeviceDto[]>([]);
  const [revokingDeviceId, setRevokingDeviceId] = useState<string | null>(null);
  const [loadingNetwork, setLoadingNetwork] = useState(false);

  const [users, setUsers] = useState<AdminUserRecord[]>([]);
  const [loadingUsers, setLoadingUsers] = useState(false);
  const [settings, setSettings] = useState<StudioSettingsPublic | null>(null);
  const [license, setLicense] = useState<LicenseStatusSnapshot | null>(null);
  const [backupHistory, setBackupHistory] = useState<BackupHistoryEntryDto[]>([]);
  const [usbDevices, setUsbDevices] = useState<AuthorizedUsbDeviceDto[]>([]);
  const [driveStatus, setDriveStatus] = useState<DriveLinkStatusDto | null>(null);
  const [portalsConfig, setPortalsConfig] = useState<PortalsConfigManifest | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    if (!visibleTabs.some((t) => t.id === subTab)) {
      setSubTab('network');
    }
  }, [subTab, visibleTabs]);

  const loadAll = useCallback(async () => {
    if (!isAdminAllowed) return;
    setLoadError(null);
    setLoadingNetwork(true);
    try {
      const [srv, devs, hist, usbs, drv] = await Promise.all([
        bridge.getServerStatus(),
        bridge.listPairedDevices(),
        bridge.listBackupHistory(),
        bridge.listUsbDevices(),
        bridge.getDriveStatus ? bridge.getDriveStatus().catch(() => null) : Promise.resolve(null),
      ]);
      setServerStatus(srv);
      setDevices(devs);
      setBackupHistory(hist);
      setUsbDevices(usbs);
      setDriveStatus(drv);
      if (isSuperAdmin) {
        setLoadingUsers(true);
        const [uList, st, portals] = await Promise.all([
          bridge.listUsers(),
          bridge.getStudioSettings(),
          bridge.getPortalsConfig
            ? bridge.getPortalsConfig().catch(() => null)
            : Promise.resolve(null),
        ]);
        setUsers(uList);
        setSettings(st.settings);
        setLicense(st.license);
        setPortalsConfig(portals);
        setLoadingUsers(false);
      }
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Error cargando panel administrativo.');
      setLoadingUsers(false);
    } finally {
      setLoadingNetwork(false);
    }
  }, [bridge, isAdminAllowed, isSuperAdmin]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  if (!isAdminAllowed) {
    return (
      <section
        data-testid="admin-access-denied"
        className="flex flex-1 flex-col items-center justify-center rounded-xl border border-red-300 bg-red-50/70 p-8 text-center"
      >
        <ShieldAlert className="mb-3 h-8 w-8 text-red-700" strokeWidth={1.75} />
        <p className="text-sm font-bold text-red-900">
          Acceso restringido: rol {formatUserRoleLabel(currentUser.role)} sin permisos
          administrativos
        </p>
        <p className="mt-1 text-xs text-red-800">
          La configuración del estudio, vinculación de equipos y respaldos requiere perfil
          administrativo.
        </p>
      </section>
    );
  }

  const handleToggleServer = async (action: 'START' | 'STOP') => {
    setTogglingServer(true);
    setServerError(null);
    try {
      const next = await bridge.toggleServerState(action);
      setServerStatus(next);
      onServerStateSynced?.(next);
    } catch (err) {
      setServerError(
        err instanceof Error ? err.message : 'No se pudo cambiar el estado del servidor.',
      );
    } finally {
      setTogglingServer(false);
    }
  };

  const handleGenerateCode = async () => {
    setGeneratingCode(true);
    setLoadError(null);
    try {
      setPairingCode(await bridge.generatePairingCode());
    } catch (err) {
      setLoadError(
        err instanceof Error ? err.message : 'No se pudo generar código de vinculación.',
      );
    } finally {
      setGeneratingCode(false);
    }
  };

  const handleRevokeDevice = async (deviceId: string) => {
    setRevokingDeviceId(deviceId);
    try {
      await bridge.revokePairedDevice(deviceId);
      setDevices((prev) =>
        prev.map((d) => (d.deviceId === deviceId ? { ...d, isRevoked: true } : d)),
      );
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Error revocando equipo.');
    } finally {
      setRevokingDeviceId(null);
    }
  };

  return (
    <div className="flex flex-1 flex-col gap-3 pb-8">
      <div className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-300 bg-white p-2 shadow-sm">
        {visibleTabs.map((tab) => {
          const Icon = tab.icon;
          const active = subTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              data-testid={`admin-tab-${tab.id}`}
              onClick={() => setSubTab(tab.id)}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold ${
                active ? 'bg-brand text-white' : 'text-slate-700 hover:bg-slate-100'
              }`}
            >
              <Icon className="h-3.5 w-3.5" strokeWidth={1.75} />
              {tab.label}
            </button>
          );
        })}
      </div>

      {loadError && (
        <div
          role="alert"
          className="rounded-xl border border-red-300 bg-red-50 px-3 py-2 text-xs text-red-800"
        >
          {loadError}
        </div>
      )}

      {subTab === 'network' && (
        <div className="flex flex-col gap-3">
          <ServerOneClickCard
            status={serverStatus}
            nodeRole={nodeRole}
            canToggleServer={isSuperAdmin}
            isContingencyOffline={isContingencyOffline}
            toggling={togglingServer}
            error={serverError}
            onToggleServer={handleToggleServer}
          />
          <PairingAndDevicesPanel
            pairingCode={pairingCode}
            devices={devices}
            loadingDevices={loadingNetwork}
            generatingCode={generatingCode}
            revokingDeviceId={revokingDeviceId}
            canRevokeDevices={isSuperAdmin}
            isContingencyOffline={isContingencyOffline}
            onGenerateCode={handleGenerateCode}
            onRevokeDevice={handleRevokeDevice}
          />
        </div>
      )}

      {subTab === 'users' && isSuperAdmin && (
        <UsersPermissionsPanel
          users={users}
          currentUserId={currentUser.id}
          loading={loadingUsers}
          isContingencyOffline={isContingencyOffline}
          onCreateUser={async (input) => {
            const created = await bridge.createUser(input);
            setUsers((prev) => [...prev, created]);
          }}
          onUpdatePolicy={async (input) => {
            const updated = await bridge.updateUserPolicy(input);
            setUsers((prev) => prev.map((u) => (u.id === updated.id ? updated : u)));
          }}
          onUnlockPin={async (uid) => {
            await bridge.unlockUserPin(uid);
            setUsers((prev) =>
              prev.map((u) =>
                u.id === uid
                  ? { ...u, pinLocked: false, pinLockedUntil: null, pinFailedAttempts: 0 }
                  : u,
              ),
            );
          }}
        />
      )}

      {subTab === 'whitelabel' && isSuperAdmin && (
        <WhiteLabelSettingsForm
          userRole={currentUser.role}
          settings={settings}
          license={license}
          isContingencyOffline={isContingencyOffline}
          onSelectDirectory={async (defaultPath) => {
            const res = await desktop.selectDirectory({
              title: 'Seleccionar Carpeta Raíz de Descargas',
              ...(defaultPath ? { defaultPath } : {}),
            });
            return res.canceled ? null : res.directoryPath;
          }}
          onSelectLogo={async (defaultPath) => {
            const res = await desktop.selectFile({
              title: 'Seleccionar Logo Corporativo',
              mode: 'IMAGE_DATA_URL',
              ...(defaultPath ? { defaultPath } : {}),
              filters: [
                {
                  name: 'Imágenes corporativas',
                  extensions: ['png', 'jpg', 'jpeg', 'webp', 'svg'],
                },
              ],
            });
            if (res.canceled) return null;
            if (res.error) throw new Error(res.error);
            if (!res.filePath || !res.dataUrl) return null;
            return { filePath: res.filePath, dataUrl: res.dataUrl };
          }}
          onReadLogoPreview={async (filePath) => {
            const res = await desktop.readImagePreview({ filePath });
            return res.ok ? res.dataUrl : null;
          }}
          onSave={async (patch) => setSettings(await bridge.updateStudioSettings(patch))}
          onActivateLicense={async (licContentOrPath) => {
            const result = await bridge.activateLicense(licContentOrPath);
            setLicense(result.status);
          }}
          onStartTrial={async (days) => {
            const result = await bridge.startTrial(days);
            setLicense(result.status);
          }}
        />
      )}

      {subTab === 'backups' && (
        <TripleBackupPanel
          userRole={currentUser.role}
          nodeRole={nodeRole}
          isContingencyOffline={isContingencyOffline}
          retentionLimit={settings?.backupRetentionLocal ?? 14}
          history={backupHistory}
          usbDevices={usbDevices}
          driveStatus={driveStatus}
          canManageUsbAndRestore={isSuperAdmin}
          onCreateLocalBackup={async () => {
            const created = await bridge.createLocalBackup('MANUAL_ADMIN_UI');
            setBackupHistory((prev) => [created, ...prev]);
          }}
          onDetectUsbDrives={() => desktop.listUsbDrives()}
          onBrowseCcbak={async () => {
            const res = await desktop.selectFile({
              title: 'Seleccionar respaldo cifrado .ccbak',
              mode: 'PATH_ONLY',
              filters: [{ name: 'Respaldos ContabCore', extensions: ['ccbak'] }],
            });
            if (res.canceled) return null;
            if (res.error) throw new Error(res.error);
            return res.filePath;
          }}
          onRegisterUsb={async (input) => {
            const usb = await bridge.registerUsbDevice(input);
            setUsbDevices((prev) => [usb, ...prev]);
          }}
          onRevokeUsb={async (id) => {
            await bridge.revokeUsbDevice(id);
            setUsbDevices((prev) =>
              prev.map((u) => (u.id === id ? { ...u, isRevoked: true, isActive: false } : u)),
            );
          }}
          onStartDriveAuth={async () => setDriveStatus(await bridge.startDriveAuth())}
          onUploadDrive={async () => {
            const res = await bridge.uploadDriveBackup();
            setDriveStatus((prev) => ({
              linked: true,
              accountEmail: prev?.accountEmail ?? 'Cuenta Google Drive vinculada',
              lastUploadAt: res.uploadedAt,
            }));
            const freshHist = await bridge.listBackupHistory().catch(() => null);
            if (freshHist) setBackupHistory(freshHist);
          }}
          onRestoreCcbak={(input) => bridge.restoreFromCcbak(input)}
        />
      )}

      {subTab === 'updates' && isSuperAdmin && (
        <UpdatesAndPortalsPanel
          isContingencyOffline={isContingencyOffline}
          initialPortalsConfig={portalsConfig}
          onSelectUpdateArtifact={async () =>
            desktop.selectFile({
              title: 'Seleccionar instalador (.exe) o latest.yml',
              mode: 'UPDATE_ARTIFACT',
              filters: [{ name: 'Actualización LAN', extensions: ['exe', 'yml', 'yaml'] }],
            })
          }
          onSelectPortalsFile={async () => {
            const res = await desktop.selectFile({
              title: 'Seleccionar archivo portals.config.json firmado',
              mode: 'UTF8_TEXT',
              filters: [{ name: 'Manifiesto de Portales JSON', extensions: ['json'] }],
            });
            if (res.canceled) return null;
            if (res.error) throw new Error(res.error);
            if (!res.textContent) throw new Error('El archivo seleccionado está vacío.');
            return {
              fileName: res.fileName ?? 'portals.config.json',
              textContent: res.textContent,
            };
          }}
          onAnnounceUpdate={(input) => bridge.announceLanUpdate(input)}
          onPublishPortals={async (manifest) => {
            const res = await bridge.publishSignedPortalsConfig(manifest);
            setPortalsConfig(manifest);
            return res;
          }}
        />
      )}
    </div>
  );
}
