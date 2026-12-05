import { pushToast } from '../../hooks/useToastStore';
import type { BoardClientItem, BoardTabId } from '../../hooks/useWorkspaceStore';
import {
  formatClientStatusLabel,
  formatPlameModeLabel,
  formatTaxRegimeLabel,
} from '../../services/ui-labels';
import { resolveSolHealthMeta } from './board-filters';

const CSV_HEADERS = [
  'Dígito',
  'RUC',
  'Razón Social',
  'Nombre Comercial',
  'DNI Titular',
  'Régimen',
  'Estado',
  'Posible Retorno',
  'PLAME',
  'SIRE',
  'PRICO',
  'Responsable',
  'Etiquetas',
  'Estado Clave SOL',
] as const;

const FORMULA_INJECTION_RE = /^[=+\-@\t\r]/;

/** Neutraliza inyeccion de formulas Excel y escapa comillas/delimitadores RFC 4180. */
export function sanitizeCsvCell(raw: string | number | boolean | null | undefined): string {
  const str = raw === null || raw === undefined ? '' : String(raw).replace(/\r?\n/g, ' ');
  const safe = FORMULA_INJECTION_RE.test(str) ? `'${str}` : str;
  if (safe.includes(',') || safe.includes('"') || safe.includes(';')) {
    return `"${safe.replaceAll('"', '""')}"`;
  }
  return safe;
}

/**
 * Genera CSV operativo del directorio filtrado (UTF-8 BOM para Excel Windows,
 * proteccion anti-formulas y cero contraseñas ni usuarios de boveda).
 */
export function buildFilteredBoardCsv(clients: readonly BoardClientItem[]): string {
  const headerLine = CSV_HEADERS.map(sanitizeCsvCell).join(',');
  const rows = clients.map((c) => {
    const solMeta = resolveSolHealthMeta(c);
    const cells = [
      c.ultimoDigito ?? '-',
      c.ruc ?? 'SIN RUC',
      c.razonSocial,
      c.nombreComercial ?? '',
      c.dniTitular ?? '',
      formatTaxRegimeLabel(c.regimen),
      formatClientStatusLabel(c.lifecycleStatus),
      c.posibleRetorno ? 'Sí' : 'No',
      formatPlameModeLabel(c.plameMode),
      c.sireAfecto ? 'Sí' : 'No',
      c.esPrico ? 'Sí' : 'No',
      c.assignedUserName ?? 'Sin asignar',
      c.tags.join('; '),
      solMeta.label,
    ];
    return cells.map(sanitizeCsvCell).join(',');
  });
  return `\uFEFF${[headerLine, ...rows].join('\r\n')}`;
}

/** Descarga el listado operativo filtrado respetando RBAC/cartera sin exponer credenciales. */
export function downloadBoardCsv(
  clients: readonly BoardClientItem[],
  activeTab: BoardTabId,
): string {
  const csv = buildFilteredBoardCsv(clients);
  const stamp = new Date().toISOString().slice(0, 10);
  const fileName = `directorio_${activeTab.toLowerCase()}_${stamp}.csv`;
  if (typeof document !== 'undefined' && typeof URL.createObjectURL === 'function') {
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = fileName;
    anchor.style.display = 'none';
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);
    URL.revokeObjectURL(url);
  }
  pushToast({
    tone: 'success',
    title: 'Directorio exportado a CSV',
    description: `${clients.length} contribuyente(s) · Sin claves ni secretos`,
  });
  return csv;
}
