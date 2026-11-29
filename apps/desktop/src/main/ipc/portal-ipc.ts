import fs from 'node:fs';
import path from 'node:path';
import {
  buildCanonicalDownloadPath,
  isPathStrictlyInsideRoot,
} from '@contabcore/shared/utils/path-sanitizer';
import {
  IPC_CHANNELS,
  PortalArchiveInlinePdfRequestSchema,
  PortalOpenClientFolderRequestSchema,
  PortalResizeBoundsRequestSchema,
  PortalSetOverlayStateRequestSchema,
  PortalSwitchTabRequestSchema,
  PortalViewActionRequestSchema,
} from '@contabcore/shared/contracts/ipc';
import type { IpcMain, IpcMainInvokeEvent } from 'electron';
import type { PortalViewManager } from '../windows/portal-view-manager';

export interface ClientFolderMeta {
  ruc: string | null;
  razonSocial: string;
}

export interface PortalIpcDeps {
  ipcMain: Pick<IpcMain, 'handle'>;
  portalManager: PortalViewManager;
  getDownloadsRootPath: () => string;
  resolveClientMeta?: (
    clientId: string,
  ) => Promise<ClientFolderMeta | null> | ClientFolderMeta | null;
  openFolderInOs?: (dirPath: string) => Promise<string>;
}

async function defaultOpenFolder(dirPath: string): Promise<string> {
  const { shell } = await import('electron');
  return shell.openPath(dirPath);
}

/** Registra de forma aislada los canales IPC de WebContentsView, Z-Order y carpetas cliente. */
export function registerPortalIpcHandlers(deps: PortalIpcDeps): void {
  const { ipcMain, portalManager } = deps;

  ipcMain.handle(IPC_CHANNELS.PORTAL_RESIZE_BOUNDS, (_evt: IpcMainInvokeEvent, raw: unknown) => {
    const parsed = PortalResizeBoundsRequestSchema.parse(raw);
    portalManager.resizeBounds(parsed);
  });

  ipcMain.handle(
    IPC_CHANNELS.PORTAL_SET_OVERLAY_STATE,
    (_evt: IpcMainInvokeEvent, raw: unknown) => {
      const parsed = PortalSetOverlayStateRequestSchema.parse(raw);
      portalManager.setOverlayState(parsed.occluded);
    },
  );

  ipcMain.handle(IPC_CHANNELS.PORTAL_SWITCH_TAB, (_evt: IpcMainInvokeEvent, raw: unknown) => {
    const parsed = PortalSwitchTabRequestSchema.parse(raw);
    return portalManager.switchTab(parsed.target);
  });

  ipcMain.handle(IPC_CHANNELS.PORTAL_CLOSE_VIEW, (_evt: IpcMainInvokeEvent, raw: unknown) => {
    const parsed = PortalViewActionRequestSchema.parse(raw);
    return portalManager.closeTab(parsed.viewId);
  });

  ipcMain.handle(
    IPC_CHANNELS.PORTAL_ARCHIVE_INLINE_PDF,
    (_evt: IpcMainInvokeEvent, raw: unknown) => {
      const parsed = PortalArchiveInlinePdfRequestSchema.parse(raw);
      return portalManager.archiveInlinePdfForView(parsed.viewId, parsed.pdfUrl);
    },
  );

  ipcMain.handle(
    IPC_CHANNELS.PORTAL_OPEN_CLIENT_FOLDER,
    async (_evt: IpcMainInvokeEvent, raw: unknown) => {
      const parsed = PortalOpenClientFolderRequestSchema.parse(raw);
      const rootPath = deps.getDownloadsRootPath();
      const meta = (await deps.resolveClientMeta?.(parsed.clientId)) ?? {
        ruc: null,
        razonSocial: `CLIENTE_${parsed.clientId.slice(0, 8)}`,
      };
      const canonical = buildCanonicalDownloadPath({
        rootPath,
        ruc: meta.ruc,
        razonSocial: meta.razonSocial,
        fileName: 'expediente.tmp',
      });
      const clientDir = path.dirname(path.dirname(path.dirname(canonical.fullPath)));
      if (!isPathStrictlyInsideRoot(rootPath, clientDir)) {
        throw new Error('Ruta de carpeta cliente bloqueada fuera de Carpeta_Estudio.');
      }
      fs.mkdirSync(clientDir, { recursive: true });
      const opener = deps.openFolderInOs ?? defaultOpenFolder;
      const errMsg = await opener(clientDir);
      if (errMsg) {
        throw new Error(`No se pudo abrir carpeta del cliente: ${errMsg}`);
      }
      return clientDir;
    },
  );
}
