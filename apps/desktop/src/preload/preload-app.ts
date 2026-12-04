import { contextBridge, ipcRenderer } from 'electron';
import {
  AnyBackupRestoreIpcRequestSchema,
  ApiRequestIpcPayloadSchema,
  AuthLoginIpcRequestSchema,
  AuthUnlockPinIpcRequestSchema,
  BackupRestoreIpcRequestSchema,
  ClientPairingIpcRequestSchema,
  IPC_CHANNELS,
  ImporterSelectInspectIpcRequestSchema,
  IpcEventPushPayloadSchema,
  PortalArchiveInlinePdfRequestSchema,
  PortalLaunchBlindRequestSchema,
  PortalNavigateActionRequestSchema,
  PortalOpenClientFolderRequestSchema,
  PortalReinjectIpcRequestSchema,
  PortalResizeBoundsRequestSchema,
  PortalSetOverlayStateRequestSchema,
  PortalSetWorkspaceVisibleRequestSchema,
  PortalSwitchTabRequestSchema,
  PortalViewActionRequestSchema,
  ReadImagePreviewIpcRequestSchema,
  SelectDirectoryIpcRequestSchema,
  SelectFileIpcRequestSchema,
  ServerBootstrapIpcRequestSchema,
  StageLanUpdateArtifactRequestSchema,
  VaultCopySecretIpcRequestSchema,
  type BootstrapResponse,
  type ContabCoreBridgeApi,
  type IpcEventPushPayload,
} from '@contabcore/shared/contracts/ipc';
import {
  NetworkTestConnectionRequestSchema,
  RecoverSuperadminRequestSchema,
} from '@contabcore/shared/contracts/auth-recovery';

const bridgeApi: ContabCoreBridgeApi = {
  getBootstrap: (): Promise<BootstrapResponse> =>
    ipcRenderer.invoke(IPC_CHANNELS.APP_GET_BOOTSTRAP),

  apiRequest: (payload) =>
    ipcRenderer.invoke(IPC_CHANNELS.API_REQUEST, ApiRequestIpcPayloadSchema.parse(payload)),

  completeServerOnboarding: (payload) =>
    ipcRenderer.invoke(
      IPC_CHANNELS.ONBOARDING_COMPLETE_SERVER,
      ServerBootstrapIpcRequestSchema.parse(payload),
    ),

  completeClientOnboarding: (payload) =>
    ipcRenderer.invoke(
      IPC_CHANNELS.ONBOARDING_COMPLETE_CLIENT,
      ClientPairingIpcRequestSchema.parse(payload),
    ),

  discoverNetworkServers: () =>
    ipcRenderer.invoke(IPC_CHANNELS.NETWORK_DISCOVER_AND_PAIR, { mode: 'DISCOVER_MDNS' }),

  login: (payload) =>
    ipcRenderer.invoke(IPC_CHANNELS.AUTH_LOGIN, AuthLoginIpcRequestSchema.parse(payload)),

  logout: () => ipcRenderer.invoke(IPC_CHANNELS.AUTH_LOGOUT),

  unlockPin: (payload) =>
    ipcRenderer.invoke(IPC_CHANNELS.AUTH_UNLOCK_PIN, AuthUnlockPinIpcRequestSchema.parse(payload)),

  recoverSuperadmin: (payload) =>
    ipcRenderer.invoke(
      IPC_CHANNELS.AUTH_RECOVER_SUPERADMIN,
      RecoverSuperadminRequestSchema.parse(payload),
    ),

  testServerConnection: (payload) =>
    ipcRenderer.invoke(
      IPC_CHANNELS.NETWORK_TEST_CONNECTION,
      NetworkTestConnectionRequestSchema.parse(payload),
    ),

  toggleServerState: (action) =>
    ipcRenderer.invoke(IPC_CHANNELS.SERVER_TOGGLE_STATE, action === 'STOP' ? 'STOP' : 'START'),

  retryServerStart: (): Promise<BootstrapResponse> =>
    ipcRenderer.invoke(IPC_CHANNELS.SERVER_RETRY_START),

  launchBlindPortal: (payload) =>
    ipcRenderer.invoke(
      IPC_CHANNELS.PORTAL_LAUNCH_BLIND,
      PortalLaunchBlindRequestSchema.parse(payload),
    ),

  reinjectPortalCredentials: (viewId, opts) =>
    ipcRenderer.invoke(
      IPC_CHANNELS.PORTAL_REINJECT_CREDENTIALS,
      PortalReinjectIpcRequestSchema.parse({ viewId, ...(opts ?? {}) }),
    ),

  selectAndInspectExcel: (payload) =>
    ipcRenderer.invoke(
      IPC_CHANNELS.IMPORTER_SELECT_AND_INSPECT,
      ImporterSelectInspectIpcRequestSchema.parse(payload),
    ),

  selectDirectory: (payload) =>
    ipcRenderer.invoke(
      IPC_CHANNELS.SYSTEM_SELECT_DIRECTORY,
      SelectDirectoryIpcRequestSchema.parse(payload),
    ),

  selectFile: (payload) =>
    ipcRenderer.invoke(IPC_CHANNELS.SYSTEM_SELECT_FILE, SelectFileIpcRequestSchema.parse(payload)),

  readImagePreview: (payload) =>
    ipcRenderer.invoke(
      IPC_CHANNELS.SYSTEM_READ_IMAGE_PREVIEW,
      ReadImagePreviewIpcRequestSchema.parse(payload),
    ),

  listUsbDrives: () => ipcRenderer.invoke(IPC_CHANNELS.SYSTEM_LIST_USB_DRIVES),

  stageLanUpdateArtifact: (payload) =>
    ipcRenderer.invoke(
      IPC_CHANNELS.UPDATES_STAGE_LAN_ARTIFACT,
      StageLanUpdateArtifactRequestSchema.parse(payload),
    ),

  restoreFromBackupFile: (filePath, recoveryKey) =>
    ipcRenderer.invoke(
      IPC_CHANNELS.BACKUP_RESTORE_CCBAK,
      AnyBackupRestoreIpcRequestSchema.parse({ filePath, recoveryKey }),
    ),

  restoreCcbak: (payload) =>
    ipcRenderer.invoke(
      IPC_CHANNELS.BACKUP_RESTORE_CCBAK,
      BackupRestoreIpcRequestSchema.parse(payload),
    ),

  resizePortalBounds: (payload): Promise<void> =>
    ipcRenderer.invoke(
      IPC_CHANNELS.PORTAL_RESIZE_BOUNDS,
      PortalResizeBoundsRequestSchema.parse(payload),
    ),

  setPortalOverlayState: (payload): Promise<void> =>
    ipcRenderer.invoke(
      IPC_CHANNELS.PORTAL_SET_OVERLAY_STATE,
      PortalSetOverlayStateRequestSchema.parse(payload),
    ),

  setPortalWorkspaceVisible: (payload): Promise<void> =>
    ipcRenderer.invoke(
      IPC_CHANNELS.PORTAL_SET_WORKSPACE_VISIBLE,
      PortalSetWorkspaceVisibleRequestSchema.parse(payload),
    ),

  navigatePortalAction: (payload) =>
    ipcRenderer.invoke(
      IPC_CHANNELS.PORTAL_NAVIGATE_ACTION,
      PortalNavigateActionRequestSchema.parse(payload),
    ),

  switchPortalTab: (payload): Promise<boolean> =>
    ipcRenderer.invoke(IPC_CHANNELS.PORTAL_SWITCH_TAB, PortalSwitchTabRequestSchema.parse(payload)),

  closePortalView: (viewId): Promise<boolean> =>
    ipcRenderer.invoke(
      IPC_CHANNELS.PORTAL_CLOSE_VIEW,
      PortalViewActionRequestSchema.parse({ viewId }),
    ),

  openClientFolder: (payload): Promise<string> =>
    ipcRenderer.invoke(
      IPC_CHANNELS.PORTAL_OPEN_CLIENT_FOLDER,
      PortalOpenClientFolderRequestSchema.parse(payload),
    ),

  archiveInlinePdf: (payload): Promise<string> =>
    ipcRenderer.invoke(
      IPC_CHANNELS.PORTAL_ARCHIVE_INLINE_PDF,
      PortalArchiveInlinePdfRequestSchema.parse(payload),
    ),

  copySecretWithAutoWipe: (secretText): Promise<void> =>
    ipcRenderer.invoke(
      IPC_CHANNELS.VAULT_COPY_SECRET,
      VaultCopySecretIpcRequestSchema.parse({ secretText }),
    ),

  wipeClipboardIfSecret: (): Promise<boolean> =>
    ipcRenderer.invoke(IPC_CHANNELS.VAULT_WIPE_CLIPBOARD),

  retryNetworkConnection: () => ipcRenderer.invoke(IPC_CHANNELS.NETWORK_RETRY_CONNECTION),

  triggerUpdateAndRestart: () => ipcRenderer.invoke(IPC_CHANNELS.UPDATE_TRIGGER_INSTALL),

  onEventPush: (listener: (event: IpcEventPushPayload) => void): (() => void) => {
    const wrapped = (_event: Electron.IpcRendererEvent, rawPayload: unknown): void => {
      const parsed = IpcEventPushPayloadSchema.safeParse(rawPayload);
      if (parsed.success) {
        listener(parsed.data);
      }
    };
    ipcRenderer.on(IPC_CHANNELS.EVENT_PUSH, wrapped);
    return () => {
      ipcRenderer.removeListener(IPC_CHANNELS.EVENT_PUSH, wrapped);
    };
  },
};

contextBridge.exposeInMainWorld('contabCore', bridgeApi);
