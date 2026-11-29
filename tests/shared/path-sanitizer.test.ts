import { describe, expect, it } from 'vitest';
import {
  buildCanonicalDownloadPath,
  isPathStrictlyInsideRoot,
  resolveCollisionFileName,
  sanitizeWindowsSegment,
} from '@contabcore/shared/utils/path-sanitizer';

describe('path-sanitizer (RN-10 arbol canonico Windows y anti path-traversal)', () => {
  it('construye la ruta canonica en America/Lima sin desfase de cambio de mes UTC', () => {
    // 2026-12-01 02:00 UTC equivale a 2026-11-30 21:00 America/Lima (Noviembre)
    const dateUtc = new Date('2026-12-01T02:00:00.000Z');
    const result = buildCanonicalDownloadPath({
      rootPath: 'C:\\Estudio_Archivos_Tributarios',
      ruc: '20000000010',
      razonSocial: 'COMERCIAL NORTE PIURA S.A.C.',
      fileName: 'Constancia_PDT621.pdf',
      dateUtc,
    });

    expect(result.yearFolder).toBe('2026');
    expect(result.monthFolder).toBe('11-Noviembre');
    expect(result.folderClient).toBe('20000000010 - COMERCIAL NORTE PIURA S.A.C');
    expect(result.fullPath).toBe(
      'C:\\Estudio_Archivos_Tributarios\\20000000010 - COMERCIAL NORTE PIURA S.A.C\\2026\\11-Noviembre\\Constancia_PDT621.pdf',
    );
  });

  it('usa prefijo SIN_RUC para contribuyentes EN_TRAMITE sin RUC', () => {
    const result = buildCanonicalDownloadPath({
      rootPath: 'C:\\Estudio_Archivos',
      ruc: null,
      razonSocial: 'NUEVA EMPRESA EN CONSTITUCION',
      fileName: 'solicitud.pdf',
      dateUtc: new Date('2026-03-15T15:00:00.000Z'),
    });

    expect(result.folderClient).toBe('SIN_RUC - NUEVA EMPRESA EN CONSTITUCION');
    expect(result.monthFolder).toBe('03-Marzo');
  });

  it('sanea caracteres NTFS ilegales, puntos finales y nombres reservados Windows', () => {
    expect(sanitizeWindowsSegment('EMPRESA <NORTE>: "SOL"/PIURA*?. ')).toBe(
      'EMPRESA _NORTE__ _SOL__PIURA__',
    );
    expect(sanitizeWindowsSegment('CON')).toBe('_CON');
    expect(sanitizeWindowsSegment('nul.pdf')).toBe('_nul.pdf');
    expect(sanitizeWindowsSegment('COM1')).toBe('_COM1');
    expect(sanitizeWindowsSegment('lpt9')).toBe('_lpt9');
    expect(() => sanitizeWindowsSegment('..')).toThrow();
    expect(() => sanitizeWindowsSegment('.')).toThrow();
  });

  it('limita carpeta cliente a 80 caracteres y ruta total <= 240 preservando RUC y extension', () => {
    const longName =
      'CORPORACION MULTISERVICIOS CONTABLES Y LOGISTICOS DEL NORTE PERUANO SOCIEDAD ANONIMA CERRADA DE PIURA';
    const longFile =
      'CONSTANCIA_PRESENTACION_DECLARACION_MENSUAL_PDT_621_IGV_RENTA_PERIODO_TRIBUTARIO_COMPLETO_DETALLADO_2026.pdf';

    const result = buildCanonicalDownloadPath({
      rootPath: 'C:\\Users\\Contabilidad\\Documents\\Carpeta_Estudio_Contable_Principal_Piura',
      ruc: '20600000013',
      razonSocial: longName,
      fileName: longFile,
      dateUtc: new Date('2026-10-10T18:00:00.000Z'),
    });

    expect(result.folderClient.startsWith('20600000013 - ')).toBe(true);
    expect(result.folderClient.length).toBeLessThanOrEqual(80);
    expect(result.sanitizedFileName.endsWith('.pdf')).toBe(true);
    expect(result.fullPath.length).toBeLessThanOrEqual(240);
  });

  it('bloquea ataques path-traversal y valida pertenencia estricta a la raiz', () => {
    const root = 'C:\\Estudio_Archivos';

    expect(
      isPathStrictlyInsideRoot(root, 'C:\\Estudio_Archivos\\20000000010 - EMPRESA\\constancia.pdf'),
    ).toBe(true);
    expect(isPathStrictlyInsideRoot(root, 'c:/estudio_archivos/sub/a.pdf')).toBe(true);

    expect(isPathStrictlyInsideRoot(root, 'C:\\Estudio_Archivos\\..\\Windows\\win.ini')).toBe(
      false,
    );
    expect(isPathStrictlyInsideRoot(root, 'C:\\Estudio_Archivos_Evil\\a.pdf')).toBe(false);
    expect(isPathStrictlyInsideRoot(root, 'D:\\Estudio_Archivos\\a.pdf')).toBe(false);
    expect(isPathStrictlyInsideRoot(root, root)).toBe(false);
    expect(isPathStrictlyInsideRoot(root, 'C:\\Estudio_Archivos\\bad\0.pdf')).toBe(false);
  });

  it('resuelve colisiones incrementales insensibles a mayusculas sin sobrescribir archivos', () => {
    const existing = ['Constancia.pdf', 'CONSTANCIA (2).PDF'];
    expect(resolveCollisionFileName('constancia.pdf', existing)).toBe('constancia (3).pdf');
    expect(resolveCollisionFileName('otro_archivo.xml', existing)).toBe('otro_archivo.xml');
  });
});
