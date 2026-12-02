import {
  isValidIsoCalendarDate,
  type DirectOrderDto,
  type DirectOrderPriority,
  type FindingCategory,
  type FindingSeverity,
} from '@contabcore/shared';
import type { BoardClientItem } from '../../hooks/useWorkspaceStore';
import { HierarchyBridgeError } from '../../services/hierarchy-types';

export const ORDER_PRIORITY_STYLE: Record<
  DirectOrderPriority,
  { label: string; text: string; bg: string; border: string; rank: number }
> = {
  CRITICA: { label: 'CRÍTICA', text: '#B91C1C', bg: '#FEE2E2', border: '#FCA5A5', rank: 0 },
  URGENTE: { label: 'URGENTE', text: '#C2410C', bg: '#FFEDD5', border: '#FDBA74', rank: 1 },
  NORMAL: { label: 'NORMAL', text: '#0369A1', bg: '#E0F2FE', border: '#7DD3FC', rank: 2 },
};

export const FINDING_CATEGORY_LABELS: Record<FindingCategory, string> = {
  MULTA_TRIBUTARIA: 'Multa Tributaria',
  NOTIFICACION_SUNAFIL: 'Notificación SUNAFIL',
  DEUDA_COACTIVA: 'Deuda Coactiva',
  CLAVE_INVALIDA: 'Clave Inválida',
  DETRACCION_OBSERVADA: 'Detracción Observada',
  SOLICITUD_CAMBIO_ESTADO: 'Solicitud Cambio Estado',
  OTRO: 'Otro Hallazgo',
};

export const SEVERITY_CLS: Record<FindingSeverity, string> = {
  CRITICA: 'bg-red-100 text-red-900 border-red-300',
  ALTA: 'bg-orange-100 text-orange-950 border-orange-300',
  MEDIA: 'bg-amber-100 text-amber-950 border-amber-300',
  BAJA: 'bg-slate-100 text-slate-700 border-slate-300',
};

/** Ordena ordenes activas antes que completadas y por CRITICA -> URGENTE -> NORMAL. */
export function sortOrdersByPriority(orders: readonly DirectOrderDto[]): DirectOrderDto[] {
  return [...orders].sort((a, b) => {
    const doneA = a.status === 'COMPLETADA' || a.status === 'CANCELADA' ? 1 : 0;
    const doneB = b.status === 'COMPLETADA' || b.status === 'CANCELADA' ? 1 : 0;
    if (doneA !== doneB) return doneA - doneB;
    const rankDiff = ORDER_PRIORITY_STYLE[a.priority].rank - ORDER_PRIORITY_STYLE[b.priority].rank;
    if (rankDiff !== 0) return rankDiff;
    return b.createdAt.localeCompare(a.createdAt);
  });
}

/** Detecta conflicto 409 cuando otro administrador ya resolvio/revoco un Pase Temporal. */
export function isTempPassConflictError(err: unknown): boolean {
  if (err instanceof HierarchyBridgeError) {
    if (err.statusCode === 409) return true;
    if (err.code && /ALREADY_RESOLVED|ALREADY_REVOKED|CONFLICT/i.test(err.code)) return true;
  }
  const msg = err instanceof Error ? err.message : String(err ?? '');
  return /409|ya gestionado|ya resuelto|ya fue resuelto/i.test(msg);
}

/** Filtra empresas candidatas para Asignacion Masiva por etiqueta, digito o seleccion manual. */
export function selectClientsForBulkAssign(
  clients: readonly BoardClientItem[],
  mode: 'TAG' | 'DIGIT' | 'MANUAL',
  digit: number,
  tagText: string,
  manualIds: ReadonlySet<string>,
): BoardClientItem[] {
  if (mode === 'DIGIT') return clients.filter((c) => c.ultimoDigito === digit);
  if (mode === 'TAG') {
    const q = tagText.trim().toLowerCase();
    if (!q) return [];
    return clients.filter((c) => c.tags.some((t) => t.toLowerCase() === q));
  }
  return clients.filter((c) => manualIds.has(c.id));
}

const LOCAL_DT_REGEX = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?$/;

/** Convierte valor nativo datetime-local (America/Lima) a ISO-8601 con offset fijo -05:00. */
export function localDateTimeToPeruIso(localValue: string): string | null {
  const trimmed = localValue.trim();
  if (!trimmed) return null;
  const match = LOCAL_DT_REGEX.exec(trimmed);
  if (!match) return null;
  const [, y, m, d, hh, mm, ss = '00'] = match;
  if (!isValidIsoCalendarDate(`${y}-${m}-${d}`)) return null;
  const hour = Number(hh);
  const minute = Number(mm);
  const second = Number(ss);
  if (hour > 23 || minute > 59 || second > 59) return null;
  return `${y}-${m}-${d}T${hh}:${mm}:${ss}-05:00`;
}

/** Convierte una fecha ISO-8601 al formato editable datetime-local en hora Perú (-05:00). */
export function peruIsoToLocalDateTime(isoValue: string | null | undefined): string {
  if (!isoValue) return '';
  const clean = isoValue.trim();
  const limaMatch = /^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2})(?::\d{2})?-05:00$/.exec(clean);
  if (limaMatch) return limaMatch[1]!;
  const utcMs = Date.parse(clean);
  if (!Number.isFinite(utcMs)) return '';
  const shifted = new Date(utcMs - 5 * 3600_000);
  const p2 = (n: number) => String(n).padStart(2, '0');
  return `${shifted.getUTCFullYear()}-${p2(shifted.getUTCMonth() + 1)}-${p2(shifted.getUTCDate())}T${p2(shifted.getUTCHours())}:${p2(shifted.getUTCMinutes())}`;
}
