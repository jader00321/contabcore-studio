import fs from 'node:fs';
import path from 'node:path';
import type { IpcMain } from 'electron';
import {
  IPC_CHANNELS,
  ReadImagePreviewIpcRequestSchema,
  SelectFileIpcRequestSchema,
  StageLanUpdateArtifactRequestSchema,
  type BootstrapResponse,
  type DetectedUsbDriveDto,
  type ReadImagePreviewIpcResult,
  type SelectFileIpcResult,
  type StageLanUpdateArtifactResult,
} from '@contabcore/shared';
import { WindowsUsbVolumeProvider, type UsbVolumeProvider } from '../usb/usb-volume-provider';
import {
  inspectUpdateArtifact,
  MAX_IMAGE_BYTES,
  MAX_UTF8_TEXT_BYTES,
  normalizeComparablePath,
  readValidatedImageDataUrl,
  stageLanUpdateFilesAtomic,
} from './system-file-validators';

export interface SystemFileDialogOptions {
  title?: string;
  defaultPath?: string;
  filters?: Array<{ name: string; extensions: string[] }>;
}

export interface SystemFilesUsbIpcDeps {
  ipcMain: Pick<IpcMain, 'handle'>;
  usbProvider?: UsbVolumeProvider;
  getNodeRole?: () => BootstrapResponse['nodeRole'] | string;
  getUpdatesDir?: () => string | null;
  getAuthorizedLogoPath?: () => string | null;
  selectFileDialog?: (
    opts: SystemFileDialogOptions,
  ) => Promise<{ canceled: boolean; filePath: string | null }>;
}

async function defaultOpenFileDialog(
  opts: SystemFileDialogOptions,
): Promise<{ canceled: boolean; filePath: string | null }> {
  const { BrowserWindow, dialog } = await import('electron');
  const win = BrowserWindow.getFocusedWindow() ?? BrowserWindow.getAllWindows()[0];
  const dialogOptions = {
    title: opts.title ?? 'Seleccionar archivo',
    ...(opts.defaultPath ? { defaultPath: opts.defaultPath } : {}),
    ...(opts.filters ? { filters: opts.filters } : {}),
    properties: ['openFile'] as 'openFile'[],
  };
  const res = win
    ? await dialog.showOpenDialog(win, dialogOptions)
    : await dialog.showOpenDialog(dialogOptions);
  if (res.canceled || res.filePaths.length === 0) return { canceled: true, filePath: null };
  return { canceled: false, filePath: res.filePaths[0] ?? null };
}

/** Registra canales IPC nativos para selector de archivos, logo Data URL, USB y staging LAN. */
export function registerSystemFilesUsbIpcHandlers(deps: SystemFilesUsbIpcDeps): void {
  const selectFileDialog = deps.selectFileDialog ?? defaultOpenFileDialog;
  const usbProvider = deps.usbProvider ?? new WindowsUsbVolumeProvider();
  const sessionAllowedLogoPaths = new Set<string>();

  deps.ipcMain.handle(IPC_CHANNELS.SYSTEM_SELECT_FILE, async (_evt, rawPayload: unknown) => {
    const req = SelectFileIpcRequestSchema.parse(rawPayload);
    const chosen = await selectFileDialog({
      title: req?.title,
      defaultPath: req?.defaultPath,
      filters: req?.filters,
    });
    if (chosen.canceled || !chosen.filePath) {
      return { canceled: true, filePath: null, fileName: null } satisfies SelectFileIpcResult;
    }
    const resolved = path.resolve(chosen.filePath);
    if (!fs.existsSync(resolved) || !fs.statSync(resolved).isFile()) {
      return {
        canceled: false,
        filePath: resolved,
        fileName: path.basename(resolved),
        error: 'El archivo seleccionado no es accesible.',
      } satisfies SelectFileIpcResult;
    }
    const sizeBytes = fs.statSync(resolved).size;
    const fileName = path.basename(resolved);
    const mode = req?.mode ?? 'PATH_ONLY';

    if (mode === 'IMAGE_DATA_URL') {
      const img = readValidatedImageDataUrl(resolved, req?.maxBytes ?? MAX_IMAGE_BYTES);
      if (!img.ok || !img.dataUrl) {
        return { canceled: false, filePath: resolved, fileName, sizeBytes, error: img.error };
      }
      sessionAllowedLogoPaths.add(normalizeComparablePath(resolved));
      return { canceled: false, filePath: resolved, fileName, sizeBytes, dataUrl: img.dataUrl };
    }
    if (mode === 'UTF8_TEXT') {
      const limit = req?.maxBytes ?? MAX_UTF8_TEXT_BYTES;
      if (sizeBytes > limit) {
        return {
          canceled: false,
          filePath: resolved,
          fileName,
          sizeBytes,
          error: `El archivo excede el limite de lectura segura (${Math.round(limit / (1024 * 1024))} MiB).`,
        };
      }
      return {
        canceled: false,
        filePath: resolved,
        fileName,
        sizeBytes,
        textContent: fs.readFileSync(resolved, 'utf8'),
      };
    }
    if (mode === 'UPDATE_ARTIFACT') {
      return inspectUpdateArtifact(resolved, sizeBytes);
    }
    return {
      canceled: false,
      filePath: resolved,
      fileName,
      sizeBytes,
    } satisfies SelectFileIpcResult;
  });

  deps.ipcMain.handle(
    IPC_CHANNELS.SYSTEM_READ_IMAGE_PREVIEW,
    async (_evt, rawPayload: unknown): Promise<ReadImagePreviewIpcResult> => {
      const parsed = ReadImagePreviewIpcRequestSchema.parse(rawPayload);
      const targetNorm = normalizeComparablePath(parsed.filePath);
      const activeLogo = deps.getAuthorizedLogoPath?.();
      const activeNorm = activeLogo ? normalizeComparablePath(activeLogo) : null;
      const authorized =
        (activeNorm !== null && targetNorm === activeNorm) ||
        sessionAllowedLogoPaths.has(targetNorm);
      if (!authorized) {
        return {
          ok: false,
          dataUrl: null,
          error: 'Ruta de imagen no autorizada por studio_settings ni seleccionada en sesion.',
        };
      }
      const res = readValidatedImageDataUrl(parsed.filePath, MAX_IMAGE_BYTES);
      return { ok: res.ok, dataUrl: res.dataUrl, ...(res.error ? { error: res.error } : {}) };
    },
  );

  deps.ipcMain.handle(
    IPC_CHANNELS.SYSTEM_LIST_USB_DRIVES,
    async (): Promise<DetectedUsbDriveDto[]> => {
      const volumes = await usbProvider.listMountedRemovableVolumes();
      return volumes.map((v) => {
        const volumeLabel = v.volumeLabel?.trim() || 'USB';
        const driveLetter = v.mountPath.replace(/[\\/]+$/, '');
        return {
          mountPath: v.mountPath,
          hardwareSerial: v.hardwareSerial,
          volumeSerial: v.volumeSerial,
          hasHardwareSerial: v.hasHardwareSerial ?? true,
          volumeLabel,
          freeSpaceBytes: v.freeSpaceBytes ?? null,
          suggestedLabel: `${volumeLabel} (${driveLetter})`,
        };
      });
    },
  );

  deps.ipcMain.handle(
    IPC_CHANNELS.UPDATES_STAGE_LAN_ARTIFACT,
    async (_evt, rawPayload: unknown): Promise<StageLanUpdateArtifactResult> => {
      const parsed = StageLanUpdateArtifactRequestSchema.parse(rawPayload);
      if (deps.getNodeRole?.() !== 'SERVER_MAIN') {
        return { ok: false, error: 'Solo el Servidor Principal puede preparar instaladores LAN.' };
      }
      const updatesDir = deps.getUpdatesDir?.();
      if (!updatesDir) {
        return { ok: false, error: 'Directorio updatesDir no configurado.' };
      }
      return stageLanUpdateFilesAtomic(parsed, updatesDir);
    },
  );
}
