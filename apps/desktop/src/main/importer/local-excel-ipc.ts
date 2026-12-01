import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {
  IPC_CHANNELS,
  ImporterSelectInspectIpcRequestSchema,
} from '@contabcore/shared/contracts/ipc';
import type { IpcMain, IpcMainInvokeEvent } from 'electron';
import {
  detectExcelBinaryFormat,
  inspectExcelWorkbook,
} from '../../server/importer/excel-inspector';

export const MAX_EXCEL_IMPORT_BYTES = 25 * 1024 * 1024;
const ALLOWED_EXCEL_EXTENSIONS = new Set(['.xlsx', '.xlsm', '.xls']);
const LEGACY_CONVERSION_GUIDE = [
  'LibreOffice Calc local ($0/mes): soffice --headless --convert-to xlsx en carpeta temporal aislada.',
  'Excel / Calc manual: Abrir -> Guardar como Libro de Excel (.xlsx).',
] as const;

export interface LocalExcelReadSuccess {
  ok: true;
  fileName: string;
  byteLength: number;
  fileSha256: string;
  fileBase64: string;
}

export interface LocalExcelReadLegacyXls {
  ok: false;
  error: 'LEGACY_XLS_DETECTED';
  fileName: string;
  message: string;
  conversionGuide: readonly string[];
}

export type LocalExcelReadResult = LocalExcelReadSuccess | LocalExcelReadLegacyXls;

export class LocalExcelIpcError extends Error {
  readonly code:
    | 'INVALID_FILE_PATH'
    | 'UNSUPPORTED_EXTENSION'
    | 'FILE_NOT_FOUND'
    | 'FILE_TOO_LARGE'
    | 'INVALID_EXCEL_MAGIC';
  constructor(code: LocalExcelIpcError['code'], message: string) {
    super(message);
    this.name = 'LocalExcelIpcError';
    this.code = code;
  }
}

export interface LocalExcelIpcDeps {
  maxBytes?: number;
  openExcelDialog?: () => Promise<string | null>;
  inspectWorkbookViaApi?: (payload: { fileName: string; fileBase64: string }) => Promise<unknown>;
}

function validateAndClassifyExcelBuffer(
  buffer: Buffer,
  fileName: string,
  maxBytes: number,
): LocalExcelReadResult {
  const ext = path.extname(fileName).toLowerCase();
  if (!ALLOWED_EXCEL_EXTENSIONS.has(ext)) {
    throw new LocalExcelIpcError(
      'UNSUPPORTED_EXTENSION',
      'Solo se admiten archivos .xlsx, .xlsm o .xls.',
    );
  }
  if (buffer.length === 0) {
    throw new LocalExcelIpcError('FILE_NOT_FOUND', 'El archivo Excel esta vacio.');
  }
  if (buffer.length > maxBytes) {
    throw new LocalExcelIpcError(
      'FILE_TOO_LARGE',
      `El archivo supera el limite de ${Math.round(maxBytes / 1048576)} MiB.`,
    );
  }
  const format = detectExcelBinaryFormat(buffer);
  if (format === 'LEGACY_XLS') {
    return {
      ok: false,
      error: 'LEGACY_XLS_DETECTED',
      fileName,
      message:
        'Formato binario legado .xls (OLE2 D0 CF 11 E0) detectado. Convierte a .xlsx para preservar colores y comentarios.',
      conversionGuide: LEGACY_CONVERSION_GUIDE,
    };
  }
  if (format !== 'XLSX') {
    throw new LocalExcelIpcError(
      'INVALID_EXCEL_MAGIC',
      'El archivo no tiene firma OOXML (.xlsx) valida.',
    );
  }
  return {
    ok: true,
    fileName,
    byteLength: buffer.length,
    fileSha256: crypto.createHash('sha256').update(buffer).digest('hex'),
    fileBase64: buffer.toString('base64'),
  };
}

/**
 * Lee de forma controlada un archivo Excel local para importacion sin copiarlo ni registrar secretos.
 */
export function readLocalExcelSource(
  rawFilePath: string,
  maxBytes = MAX_EXCEL_IMPORT_BYTES,
): LocalExcelReadResult {
  if (
    typeof rawFilePath !== 'string' ||
    rawFilePath.trim().length === 0 ||
    rawFilePath.includes('\0')
  ) {
    throw new LocalExcelIpcError('INVALID_FILE_PATH', 'Ruta de archivo Excel invalida.');
  }
  const resolved = path.resolve(rawFilePath.trim());
  if (!fs.existsSync(resolved)) {
    throw new LocalExcelIpcError('FILE_NOT_FOUND', 'El archivo Excel especificado no existe.');
  }
  const stat = fs.statSync(resolved);
  if (!stat.isFile() || stat.size === 0) {
    throw new LocalExcelIpcError(
      'FILE_NOT_FOUND',
      'El destino no corresponde a un archivo Excel valido.',
    );
  }
  if (stat.size > maxBytes) {
    throw new LocalExcelIpcError(
      'FILE_TOO_LARGE',
      `El archivo supera el limite de ${Math.round(maxBytes / 1048576)} MiB.`,
    );
  }
  return validateAndClassifyExcelBuffer(
    fs.readFileSync(resolved),
    path.basename(resolved),
    maxBytes,
  );
}

async function defaultOpenExcelDialog(): Promise<string | null> {
  const { BrowserWindow, dialog } = await import('electron');
  const win = BrowserWindow.getFocusedWindow() ?? BrowserWindow.getAllWindows()[0];
  const res = win
    ? await dialog.showOpenDialog(win, {
        title: 'Seleccionar libro Excel de cartera',
        properties: ['openFile'],
        filters: [{ name: 'Libros Excel', extensions: ['xlsx', 'xlsm', 'xls'] }],
      })
    : await dialog.showOpenDialog({
        title: 'Seleccionar libro Excel de cartera',
        properties: ['openFile'],
        filters: [{ name: 'Libros Excel', extensions: ['xlsx', 'xlsm', 'xls'] }],
      });
  if (res.canceled || res.filePaths.length === 0) return null;
  return res.filePaths[0] ?? null;
}

/** Selecciona (si no viene preleido), valida magia/tamano e inspecciona libro Excel via Proxy TLS o inspector local. */
export async function selectAndInspectExcel(rawInput: unknown, deps?: LocalExcelIpcDeps) {
  const maxBytes = deps?.maxBytes ?? MAX_EXCEL_IMPORT_BYTES;
  const parsed = ImporterSelectInspectIpcRequestSchema.parse(rawInput);

  let readResult: LocalExcelReadResult;
  if (parsed?.fileBase64) {
    const cleanB64 = parsed.fileBase64.includes(',')
      ? parsed.fileBase64.slice(parsed.fileBase64.indexOf(',') + 1)
      : parsed.fileBase64;
    const buffer = Buffer.from(cleanB64.trim(), 'base64');
    readResult = validateAndClassifyExcelBuffer(
      buffer,
      parsed.fileName ?? 'cartera.xlsx',
      maxBytes,
    );
  } else if (parsed?.filePath) {
    readResult = readLocalExcelSource(parsed.filePath, maxBytes);
  } else {
    const picked = await (deps?.openExcelDialog ?? defaultOpenExcelDialog)();
    if (!picked) {
      return { status: 'CANCELLED' as const };
    }
    readResult = readLocalExcelSource(picked, maxBytes);
  }

  if (!readResult.ok) {
    return {
      status: 'LEGACY_XLS_DETECTED' as const,
      legacy: {
        error: 'LEGACY_XLS_DETECTED' as const,
        fileName: readResult.fileName,
        message: readResult.message,
        conversionGuide: [...readResult.conversionGuide],
        libreOfficeAvailable: false,
      },
    };
  }

  const inspection = deps?.inspectWorkbookViaApi
    ? await deps.inspectWorkbookViaApi({
        fileName: readResult.fileName,
        fileBase64: readResult.fileBase64,
      })
    : await inspectExcelWorkbook(Buffer.from(readResult.fileBase64, 'base64'), readResult.fileName);

  return {
    status: 'INSPECTED' as const,
    fileBase64: readResult.fileBase64,
    inspection,
  };
}

/**
 * Registra los canales IPC controlados del Main Process para leer e inspeccionar libros Excel.
 */
export function registerLocalExcelIpcHandlers(
  ipcMain: Pick<IpcMain, 'handle'>,
  options?: LocalExcelIpcDeps,
): void {
  const maxBytes = options?.maxBytes ?? MAX_EXCEL_IMPORT_BYTES;
  ipcMain.handle('importer:read-local-excel', (_event: IpcMainInvokeEvent, filePath: string) => {
    return readLocalExcelSource(filePath, maxBytes);
  });
  ipcMain.handle(
    IPC_CHANNELS.IMPORTER_SELECT_AND_INSPECT,
    async (_event: IpcMainInvokeEvent, rawInput: unknown) => {
      return selectAndInspectExcel(rawInput, options);
    },
  );
}
