import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { IpcMain, IpcMainInvokeEvent } from 'electron';
import { detectExcelBinaryFormat } from '../../server/importer/excel-inspector';

export const MAX_EXCEL_IMPORT_BYTES = 25 * 1024 * 1024;
const ALLOWED_EXCEL_EXTENSIONS = new Set(['.xlsx', '.xlsm', '.xls']);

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
  const ext = path.extname(resolved).toLowerCase();
  if (!ALLOWED_EXCEL_EXTENSIONS.has(ext)) {
    throw new LocalExcelIpcError(
      'UNSUPPORTED_EXTENSION',
      'Solo se admiten archivos .xlsx, .xlsm o .xls.',
    );
  }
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

  const buffer = fs.readFileSync(resolved);
  const format = detectExcelBinaryFormat(buffer);
  const fileName = path.basename(resolved);
  if (format === 'LEGACY_XLS') {
    return {
      ok: false,
      error: 'LEGACY_XLS_DETECTED',
      fileName,
      message:
        'Formato binario legado .xls (OLE2 D0 CF 11 E0) detectado. Convierte a .xlsx para preservar colores y comentarios.',
      conversionGuide: [
        'LibreOffice Calc local ($0/mes): soffice --headless --convert-to xlsx en carpeta temporal aislada.',
        'Excel / Calc manual: Abrir -> Guardar como Libro de Excel (.xlsx).',
      ],
    };
  }
  if (format !== 'XLSX') {
    throw new LocalExcelIpcError(
      'INVALID_EXCEL_MAGIC',
      'El archivo no tiene firma OOXML (.xlsx) valida.',
    );
  }
  const fileSha256 = crypto.createHash('sha256').update(buffer).digest('hex');
  return {
    ok: true,
    fileName,
    byteLength: buffer.length,
    fileSha256,
    fileBase64: buffer.toString('base64'),
  };
}

/**
 * Registra el canal IPC controlado del Main Process para leer un libro Excel seleccionado por el usuario.
 */
export function registerLocalExcelIpcHandlers(
  ipcMain: Pick<IpcMain, 'handle'>,
  options?: { maxBytes?: number },
): void {
  ipcMain.handle('importer:read-local-excel', (_event: IpcMainInvokeEvent, filePath: string) => {
    return readLocalExcelSource(filePath, options?.maxBytes ?? MAX_EXCEL_IMPORT_BYTES);
  });
}
