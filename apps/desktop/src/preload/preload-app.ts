import { contextBridge, ipcRenderer } from 'electron';
import {
  IPC_CHANNELS,
  IpcEventPushPayloadSchema,
  PortalArchiveInlinePdfRequestSchema,
  PortalOpenClientFolderRequestSchema,
  PortalResizeBoundsRequestSchema,
  PortalSetOverlayStateRequestSchema,
  PortalSwitchTabRequestSchema,
  PortalViewActionRequestSchema,
  VaultCopySecretIpcRequestSchema,
  type BootstrapResponse,
  type ContabCoreBridgeApi,
  type IpcEventPushPayload,
} from '@contabcore/shared/contracts/ipc';

const bridgeApi: ContabCoreBridgeApi = {
  getBootstrap: (): Promise<BootstrapResponse> =>
    ipcRenderer.invoke(IPC_CHANNELS.APP_GET_BOOTSTRAP),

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
