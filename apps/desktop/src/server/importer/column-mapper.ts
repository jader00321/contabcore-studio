import { isValidRucMod11, sanitizeInvisibleSpaces } from '@contabcore/shared';
import type ExcelJS from 'exceljs';
import { readCellTextRaw } from './importer-colors';
import type { ColumnMappingRule, ImpliedTargetField } from './importer-types';

/** Sugiere el campo destino de base de datos o boveda usando nombre de cabecera y hasta 30 filas muestra. */
export function suggestColumnTarget(
  ws: ExcelJS.Worksheet,
  header: { columnIndex: number; rawHeader: string; normalizedHeader: string },
  startRow: number,
): ColumnMappingRule {
  const h = header.normalizedHeader;
  const mk = (
    target: ImpliedTargetField,
    confidence: number,
    extra?: Partial<ColumnMappingRule>,
  ): ColumnMappingRule => ({
    ...header,
    target,
    confidence,
    ...extra,
  });
  if (/\bRUC\b/.test(h)) return mk('ruc', 0.99);
  if (/ULTIMO.*DIGITO|\bDIGITO\b/.test(h)) return mk('ultimo_digito_ignored', 0.98);
  if (/RAZON SOCIAL|APELLIDO|CLIENTE|EMPRESA|TITULAR NOMBRE/.test(h)) {
    return mk('razon_social', 0.96);
  }
  if (/NOMBRE COMERCIAL/.test(h)) return mk('nombre_comercial', 0.95);
  if (/REGIMEN/.test(h)) return mk('regimen', 0.95);
  if (/PLAME/.test(h)) return mk('plame_mode', 0.95);
  if (/OBSERV|ESTADO|SITUACION|COMENTARIO|DETALLE|NOTAS/.test(h)) {
    return mk('observations_overloaded', 0.92);
  }
  if (/TELEFONO|CELULAR|WHATSAPP|FONO/.test(h)) return mk('telefono', 0.93);
  if (/DIRECCION|DOMICILIO/.test(h)) return mk('direccion', 0.93);
  if (/FECHA INICIO|INICIO ACTIV/.test(h)) return mk('fecha_inicio', 0.9);
  if (/CUENTA.*BANC|CCI/.test(h)) return mk('cuentas_bancarias', 0.9);

  const isPass = /CLAVE|PASS|CONTRASENA|PIN|SECRETO/.test(h);
  const isUser = /USUARIO|USER|EMAIL|CORREO|DNI|ACCESS/.test(h);
  if (/AFP/.test(h) && (isPass || isUser)) {
    return mk(isPass ? 'vault:AFPNET:secret' : 'vault:AFPNET:username', 0.96);
  }
  if (/ONP/.test(h) && (isPass || isUser)) {
    return mk(isPass ? 'vault:ONP:secret' : 'vault:ONP:username', 0.96);
  }
  if (/(DETRACCION|\bBN\b|BANCO NACION)/.test(h) && (isPass || isUser || /CUENTA/.test(h))) {
    return mk(isPass ? 'vault:DETRACCIONES_BN:secret' : 'vault:DETRACCIONES_BN:username', 0.95);
  }
  if (/SUNAFIL/.test(h) && (isPass || isUser)) {
    return mk(isPass ? 'vault:SUNAFIL:secret' : 'vault:SUNAFIL:username', 0.95);
  }
  if (/(RNP|OSCE)/.test(h) && (isPass || isUser)) {
    return mk(isPass ? 'vault:RNP_OSCE:secret' : 'vault:RNP_OSCE:username', 0.95);
  }
  if (/SEN[SC]ICO/.test(h) && (isPass || isUser)) {
    return mk(isPass ? 'vault:SENCICO:secret' : 'vault:SENCICO:username', 0.95);
  }
  if (/(CORREO|EMAIL|MAIL)/.test(h)) {
    return mk(isPass ? 'vault:EMAIL_CLIENTE:secret' : 'vault:EMAIL_CLIENTE:username', 0.93);
  }
  if (/\bDNI\b/.test(h)) {
    if (isPass) return mk('vault:SUNAT_DNI:secret', 0.95);
    if (isUser && /SUNAT|CLAVE|SOL/.test(h)) return mk('vault:SUNAT_DNI:username', 0.94);
    return mk('dni_titular', 0.94);
  }
  if (/(SOL|SUNAT)/.test(h) && (isPass || isUser)) {
    return mk(isPass ? 'vault:SUNAT_SOL:secret' : 'vault:SUNAT_SOL:username', 0.96);
  }
  const isCompoundHeader = h.includes('>');
  if (!isCompoundHeader && /CLAVE/.test(h)) return mk('vault:SUNAT_SOL:secret', 0.85);
  if (!isCompoundHeader && /USUARIO/.test(h)) return mk('vault:SUNAT_SOL:username', 0.85);

  const samples: string[] = [];
  for (let r = startRow; r <= ws.rowCount && samples.length < 30; r++) {
    const val = sanitizeInvisibleSpaces(readCellTextRaw(ws.getRow(r).getCell(header.columnIndex)));
    if (val) samples.push(val);
  }
  if (samples.length > 0) {
    if (samples.filter((s) => isValidRucMod11(s)).length / samples.length >= 0.7) {
      return mk('ruc', 0.9);
    }
    if (samples.filter((s) => /^\d{7,8}$/.test(s)).length / samples.length >= 0.7) {
      return mk('dni_titular', 0.82);
    }
    if (
      samples.filter((s) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s)).length / samples.length >=
      0.7
    ) {
      return mk('vault:EMAIL_CLIENTE:username', 0.85);
    }
    if (
      samples.filter((s) => /^(RMT|RE|RG|RUS|1RA|4TA)$/i.test(s)).length / samples.length >=
      0.6
    ) {
      return mk('regimen', 0.85);
    }
  }
  if (/^COL_\d+$/.test(h) || /^(N|NO|NRO|ITEM|#)$/.test(h)) return mk('ignore', 0.9);
  const key =
    h
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '') || `campo_${header.columnIndex}`;
  return mk(`custom:${/^[a-z]/.test(key) ? key : `c_${key}`}`, 0.65, {
    customFieldLabel: header.rawHeader,
    customFieldType:
      samples.length > 0 && samples.every((s) => /^\d+(\.\d+)?$/.test(s)) ? 'NUMBER' : 'TEXT',
  });
}
