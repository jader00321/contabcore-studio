import { contextBridge, ipcRenderer } from 'electron';
import {
  IPC_CHANNELS,
  IpcEventPushPayloadSchema,
  PortalResizeBoundsRequestSchema,
  PortalSetOverlayStateRequestSchema,
  type BootstrapResponse,
  type ContabCoreBridgeApi,
  type IpcEventPushPayload,
} from '@contabcore/shared/contracts/ipc';

const bridgeApi: ContabCoreBridgeApi = {
  getBootstrap: (): Promise<BootstrapResponse> =>
    ipcRenderer.invoke(IPC_CHANNELS.APP_GET_BOOTSTRAP),

  resizePortalBounds: (payload): Promise<void> => {
    const validated = PortalResizeBoundsRequestSchema.parse(payload);
    return ipcRenderer.invoke(IPC_CHANNELS.PORTAL_RESIZE_BOUNDS, validated);
  },

  setPortalOverlayState: (payload): Promise<void> => {
    const validated = PortalSetOverlayStateRequestSchema.parse(payload);
    return ipcRenderer.invoke(IPC_CHANNELS.PORTAL_SET_OVERLAY_STATE, validated);
  },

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
