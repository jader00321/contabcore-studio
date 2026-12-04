import { useState } from 'react';
import { AlertTriangle, CheckCircle2, GitMerge } from 'lucide-react';
import {
  formatClientStatusLabel,
  formatPlameModeLabel,
  formatTaxRegimeLabel,
  formatVaultPortalLabel,
  resolveHexColorLabel,
} from '../../services/ui-labels';
import type {
  DuplicateAction,
  DuplicateGroupReport,
  DuplicateResolutionDecision,
  DuplicateSideBySideRecord,
} from './importer-ui-types';

export interface DuplicateConsoleSideBySideProps {
  groups: readonly DuplicateGroupReport[];
  decisions: Record<string, DuplicateResolutionDecision>;
  onDecide: (groupKey: string, decision: DuplicateResolutionDecision) => void;
  onDecideMany?: (decisions: Record<string, DuplicateResolutionDecision>) => void;
}

const FIELDS: ReadonlyArray<[keyof DuplicateSideBySideRecord, string]> = [
  ['razonSocial', 'Razón Social'],
  ['lifecycleStatus', 'Estado'],
  ['posibleRetorno', 'Posible Retorno'],
  ['regimen', 'Régimen'],
  ['plameMode', 'PLAME'],
  ['esPrico', 'PRICO'],
  ['sireAfecto', 'SIRE'],
  ['dniTitular', 'DNI Titular'],
  ['telefono', 'Teléfono'],
  ['direccion', 'Dirección'],
  ['vaultSummary', 'Bóveda (Sin Secretos)'],
  ['tags', 'Etiquetas'],
  ['notesCount', 'Notas'],
];
const ACTION_LABELS: Record<DuplicateAction, string> = {
  CONSERVAR_A: 'Conservar A',
  CONSERVAR_B: 'Conservar B',
  FUSIONAR_INTELIGENTE: 'Fusionado',
  UPSERT_ACTUALIZAR_EXISTENTE: 'Actualizar Existente',
  OMITIR_AMBAS: 'Omitido',
};
const BTNS: ReadonlyArray<[DuplicateAction, string, string, string]> = [
  [
    'CONSERVAR_A',
    'Conservar A',
    'importer-dup-btn-keep-a',
    'Mantiene únicamente los datos y credenciales del Registro A y descarta el Registro B.',
  ],
  [
    'CONSERVAR_B',
    'Conservar B',
    'importer-dup-btn-keep-b',
    'Mantiene únicamente los datos y credenciales del Registro B y descarta el Registro A.',
  ],
  [
    'FUSIONAR_INTELIGENTE',
    'Fusionar Inteligente (Recomendado)',
    'importer-dup-btn-merge',
    'Combina campo por campo ambos registros dando prioridad al estado activo, conservando usuarios, claves y notas de ambos.',
  ],
  [
    'UPSERT_ACTUALIZAR_EXISTENTE',
    'Actualizar Existente',
    'importer-dup-btn-upsert',
    'Actualiza el cliente existente en el estudio completando datos y credenciales sin borrar valores válidos previos.',
  ],
  [
    'OMITIR_AMBAS',
    'Omitir Ambas',
    'importer-dup-btn-omit',
    'Descarta ambos registros duplicados sin crear ni modificar empresas en la base de datos.',
  ],
];

const SIDE_STATUS_PRIORITY: Record<string, number> = {
  ACTIVO: 5,
  SUSPENDIDO_TEMPORAL: 4,
  EN_TRAMITE: 3,
  BAJA_OFICIO: 2,
  BAJA_DEFINITIVA: 1,
};

const fmtVault = (list: string[]) =>
  list.length === 0
    ? '(Sin credenciales)'
    : list
        .map((item) => {
          const firstColon = item.indexOf(':');
          const lastColon = item.lastIndexOf(':');
          const portal = firstColon > 0 ? item.slice(0, firstColon) : 'PORTAL';
          const user =
            firstColon > 0 && lastColon > firstColon ? item.slice(firstColon + 1, lastColon) : '-';
          const state = lastColon >= 0 ? item.slice(lastColon + 1) : 'EMPTY';
          return `${formatVaultPortalLabel(portal)} (${user}): ${state === 'SET' ? '(Presente — Cifrada al grabar)' : '(Vacía)'}`;
        })
        .join(' | ');

const fmtField = (rec: DuplicateSideBySideRecord, key: keyof DuplicateSideBySideRecord) => {
  if (key === 'vaultSummary') return fmtVault(rec.vaultSummary);
  if (key === 'lifecycleStatus') return formatClientStatusLabel(rec.lifecycleStatus);
  if (key === 'regimen') return formatTaxRegimeLabel(rec.regimen);
  if (key === 'plameMode') return formatPlameModeLabel(rec.plameMode);
  if (key === 'tags') return rec.tags.join(', ') || '(Ninguna)';
  if (typeof rec[key] === 'boolean') return rec[key] ? 'Sí' : 'No';
  return rec[key] === null ? '(Vacío)' : String(rec[key]);
};

function parseVaultSummaryToken(token: string) {
  const firstColon = token.indexOf(':');
  const lastColon = token.lastIndexOf(':');
  if (firstColon <= 0 || lastColon <= firstColon) return null;
  const portalCode = token.slice(0, firstColon);
  const rawUser = token.slice(firstColon + 1, lastColon).trim();
  const state = token.slice(lastColon + 1).trim();
  return {
    portalCode,
    user: rawUser && rawUser !== '-' ? rawUser : null,
    isSet: state === 'SET',
  };
}

function mergeVaultSummaryFieldByField(
  sideA: DuplicateSideBySideRecord,
  sideB: DuplicateSideBySideRecord,
): string[] {
  const rankedSides = [sideA, sideB].sort((a, b) => {
    const pA = a.lifecycleStatus === 'ACTIVO' ? 10 : (SIDE_STATUS_PRIORITY[a.lifecycleStatus] ?? 0);
    const pB = b.lifecycleStatus === 'ACTIVO' ? 10 : (SIDE_STATUS_PRIORITY[b.lifecycleStatus] ?? 0);
    return pB - pA;
  });
  const byPortal = new Map<string, Array<{ user: string | null; isSet: boolean; prio: number }>>();
  rankedSides.forEach((side, idx) => {
    const activeBase =
      (side.lifecycleStatus === 'ACTIVO' ? 10 : (SIDE_STATUS_PRIORITY[side.lifecycleStatus] ?? 0)) *
        10 -
      idx;
    for (const token of side.vaultSummary) {
      const parsed = parseVaultSummaryToken(token);
      if (!parsed) continue;
      const list = byPortal.get(parsed.portalCode) ?? [];
      list.push({
        user: parsed.user,
        isSet: parsed.isSet,
        prio: activeBase + (parsed.user ? 2 : 0) + (parsed.isSet ? 2 : 0),
      });
      byPortal.set(parsed.portalCode, list);
    }
  });
  const out: string[] = [];
  for (const [portalCode, items] of byPortal.entries()) {
    const ordered = [...items].sort((a, b) => b.prio - a.prio);
    const mergedUser = ordered.find((i) => i.user !== null)?.user ?? null;
    const mergedSet = ordered.some((i) => i.isSet);
    if (mergedUser !== null || mergedSet) {
      out.push(`${portalCode}:${mergedUser ?? '-'}:${mergedSet ? 'SET' : 'EMPTY'}`);
    }
  }
  return out;
}

const mergePreview = (g: DuplicateGroupReport) => {
  const status =
    g.sideA.lifecycleStatus === 'ACTIVO'
      ? 'ACTIVO'
      : g.sideB.lifecycleStatus === 'ACTIVO'
        ? 'ACTIVO'
        : g.sideA.lifecycleStatus;
  const vaults = mergeVaultSummaryFieldByField(g.sideA, g.sideB);
  const tags = Array.from(new Set([...g.sideA.tags, ...g.sideB.tags]));
  return {
    status,
    vaults: fmtVault(vaults),
    tags: tags.join(', ') || '(Ninguna)',
    notes: g.sideA.notesCount + g.sideB.notesCount,
  };
};

const HEX_BRACKET_RE = /\s*\[(#[0-9A-Fa-f]{6})\]/g;

function extractOriginAndColor(side: DuplicateSideBySideRecord) {
  let extractedHex: string | null = null;
  const cleanOrigin = side.originLabel
    .replace(HEX_BRACKET_RE, (_, hex: string) => {
      if (!extractedHex) extractedHex = hex.toUpperCase();
      return '';
    })
    .trim();
  const hex = side.fillHex ?? extractedHex;
  const label = hex || side.fillFamily ? resolveHexColorLabel(hex, side.fillFamily) : null;
  const showChip = Boolean(hex && label && label !== 'Sin relleno');
  return { cleanOrigin, hex, label, showChip };
}

/** Consola interactiva Lado a Lado de RUCs duplicados (DOC-05 §6.2, DOC-04 §9.1). */
export function DuplicateConsoleSideBySide({
  groups,
  decisions,
  onDecide,
  onDecideMany,
}: DuplicateConsoleSideBySideProps) {
  const [selectedKey, setSelectedKey] = useState<string>(groups[0]?.groupKey ?? '');
  const [confirmBatchOpen, setConfirmBatchOpen] = useState(false);
  const active = groups.find((g) => g.groupKey === selectedKey) ?? groups[0];
  const pendingGroups = groups.filter((g) => !(decisions[g.groupKey]?.action ?? g.resolvedAction));
  const pendingCount = pendingGroups.length;

  const applyRecommendedToPending = () => {
    if (!onDecideMany || pendingGroups.length === 0) return;
    const batch: Record<string, DuplicateResolutionDecision> = {};
    for (const g of pendingGroups) {
      batch[g.groupKey] = { action: g.recommendedAction };
    }
    onDecideMany(batch);
    setConfirmBatchOpen(false);
  };

  if (groups.length === 0) {
    return (
      <div
        data-testid="importer-dup-console"
        className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 p-4 text-xs font-semibold text-emerald-900"
      >
        <CheckCircle2 className="h-4 w-4" /> Sin duplicados RUC detectados en este lote.
      </div>
    );
  }

  const activeAction = active
    ? (decisions[active.groupKey]?.action ?? active.resolvedAction)
    : null;
  const diffSet = new Set(active?.diffFields.map((d) => d.field) ?? []);
  const preview = active ? mergePreview(active) : null;
  const originA = active ? extractOriginAndColor(active.sideA) : null;
  const originB = active ? extractOriginAndColor(active.sideB) : null;

  const visibleButtons = active
    ? BTNS.filter(
        ([act]) => !(act === 'UPSERT_ACTUALIZAR_EXISTENTE' && active.sourceKind === 'INTRA_FILE'),
      )
    : BTNS;

  return (
    <div data-testid="importer-dup-console" className="grid min-w-0 gap-4 lg:grid-cols-12">
      <div className="min-w-0 space-y-1.5 rounded-lg border border-slate-200 bg-slate-50 p-3 lg:col-span-4">
        <p className="text-xs font-bold text-slate-800">
          Cola de Duplicados ({pendingCount} pendientes / {groups.length})
        </p>
        <div className="max-h-80 space-y-1.5 overflow-y-auto">
          {groups.map((g) => {
            const act = decisions[g.groupKey]?.action ?? g.resolvedAction;
            const on = active?.groupKey === g.groupKey;
            const cls = on ? 'border-brand bg-brand-soft' : 'border-slate-200 bg-white';
            return (
              <button
                key={g.groupKey}
                type="button"
                data-testid={`importer-dup-item-${g.ruc}`}
                onClick={() => setSelectedKey(g.groupKey)}
                className={`flex w-full items-center justify-between rounded-md border px-2.5 py-2 text-left text-xs ${cls}`}
              >
                <span className="tabular-fiscal font-bold text-slate-900">{g.ruc}</span>
                <span
                  className={`rounded px-1.5 py-0.5 text-[11px] font-semibold ${act ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-900'}`}
                >
                  {act ? ACTION_LABELS[act] : 'Pendiente'}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {active && originA && originB && (
        <div className="min-w-0 space-y-3 rounded-lg border border-slate-200 bg-white p-4 lg:col-span-8">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-2 text-xs">
            <div>
              <span className="tabular-fiscal font-bold text-slate-900">RUC: {active.ruc}</span>
              <span className="ml-2 text-slate-600">
                (
                {active.sourceKind === 'INTRA_FILE'
                  ? `Repetido ${active.occurrenceCount} veces en este Excel`
                  : `Ya registrado en el estudio · ${active.occurrenceCount} coincidencias`}
                )
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded bg-brand-soft px-2 py-0.5 text-[11px] font-semibold text-brand-text">
                Recomendado: {ACTION_LABELS[active.recommendedAction]}
              </span>
              {onDecideMany && pendingCount > 0 && (
                <button
                  type="button"
                  data-testid="importer-dup-apply-all-btn"
                  onClick={() => setConfirmBatchOpen((v) => !v)}
                  className="rounded border border-brand-border bg-brand-soft px-2.5 py-1 text-[11px] font-semibold text-brand-text hover:bg-brand-soft-hover"
                >
                  Aplicar recomendación a todos los pendientes ({pendingCount})
                </button>
              )}
            </div>
          </div>

          {confirmBatchOpen && pendingCount > 0 && (
            <div
              data-testid="importer-dup-apply-all-confirm-box"
              className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-950"
            >
              <span>
                Se aplicará la recomendación sugerida a los {pendingCount} RUC pendientes sin
                alterar tus decisiones manuales previas.
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  data-testid="importer-dup-apply-all-confirm-btn"
                  onClick={applyRecommendedToPending}
                  className="rounded bg-brand px-2.5 py-1 text-xs font-semibold text-white hover:bg-brand-hover"
                >
                  Confirmar ({pendingCount})
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmBatchOpen(false)}
                  className="rounded border border-slate-300 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700"
                >
                  Cancelar
                </button>
              </div>
            </div>
          )}

          <p
            data-testid="importer-dup-merge-guide"
            className="rounded-lg border border-brand-border bg-brand-soft px-2.5 py-1.5 text-[11px] font-medium text-brand-text"
          >
            Fusionar Inteligente (Recomendado): Une el mejor nombre, el estado más reciente y todas
            las claves sin perder ningún dato.
          </p>

          <div
            data-testid="importer-dup-sticky-actions"
            className="sticky top-0 z-10 flex flex-wrap gap-2 border-b border-slate-200 bg-white pb-2 pt-1"
          >
            {visibleButtons.map(([act, label, testId, tooltip]) => {
              const sel = activeAction === act;
              const cls = sel
                ? 'bg-brand text-white border-brand'
                : act === 'OMITIR_AMBAS'
                  ? 'border-red-300 bg-white text-red-800 hover:bg-red-50'
                  : 'border-slate-300 bg-white text-slate-800 hover:bg-slate-50';
              return (
                <button
                  key={act}
                  type="button"
                  data-testid={testId}
                  title={tooltip}
                  onClick={() => onDecide(active.groupKey, { action: act })}
                  className={`rounded-md border px-2.5 py-1.5 text-xs font-semibold ${cls}`}
                >
                  {label}
                </button>
              );
            })}
          </div>

          <div className="grid grid-cols-2 gap-2 text-xs">
            <div className="rounded border border-slate-200 bg-slate-50 p-2">
              <div className="flex flex-wrap items-center justify-between gap-1.5">
                <p className="font-bold text-slate-900">REGISTRO A</p>
                {originA.showChip && (
                  <span
                    data-testid="importer-dup-color-chip-a"
                    className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-1.5 py-0.5 text-[10px] font-semibold text-slate-700"
                  >
                    <span
                      className="h-3 w-3 rounded-sm border border-slate-400"
                      style={{ backgroundColor: originA.hex ?? undefined }}
                    />
                    {originA.label}
                  </span>
                )}
              </div>
              <p className="mt-0.5 text-[11px] text-slate-600">{originA.cleanOrigin}</p>
            </div>
            <div className="rounded border border-slate-200 bg-slate-50 p-2">
              <div className="flex flex-wrap items-center justify-between gap-1.5">
                <p className="font-bold text-slate-900">REGISTRO B</p>
                {originB.showChip && (
                  <span
                    data-testid="importer-dup-color-chip-b"
                    className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-1.5 py-0.5 text-[10px] font-semibold text-slate-700"
                  >
                    <span
                      className="h-3 w-3 rounded-sm border border-slate-400"
                      style={{ backgroundColor: originB.hex ?? undefined }}
                    />
                    {originB.label}
                  </span>
                )}
              </div>
              <p className="mt-0.5 text-[11px] text-slate-600">{originB.cleanOrigin}</p>
            </div>
          </div>

          <div className="max-h-[320px] overflow-x-auto overflow-y-auto rounded border border-slate-200">
            <table className="w-full text-left text-[11px]">
              <tbody>
                {FIELDS.map(([key, label]) => {
                  const valA = fmtField(active.sideA, key);
                  const valB = fmtField(active.sideB, key);
                  const diff = diffSet.has(String(key)) || valA !== valB;
                  return (
                    <tr
                      key={String(key)}
                      className={`border-t border-slate-100 ${diff ? 'bg-[#FEF3C7]' : ''}`}
                    >
                      <td className="w-36 px-2.5 py-1.5 font-semibold text-slate-800">
                        <span className="inline-flex items-center gap-1">
                          {diff && <AlertTriangle className="h-3 w-3 text-amber-700" />}
                          {label}
                        </span>
                      </td>
                      <td className="px-2.5 py-1.5 text-slate-900">{valA}</td>
                      <td className="px-2.5 py-1.5 text-slate-900">{valB}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {preview && (activeAction === 'FUSIONAR_INTELIGENTE' || !activeAction) && (
            <div
              data-testid="importer-dup-merge-preview"
              className="rounded-lg border border-brand-border bg-brand-soft p-2.5 text-[11px] text-brand-text"
            >
              <p className="flex items-center gap-1 font-bold">
                <GitMerge className="h-3.5 w-3.5" /> Vista previa Fusión Inteligente:
              </p>
              <p className="mt-1">
                Estado: {formatClientStatusLabel(preview.status)} · Bóveda unida: {preview.vaults} ·
                Etiquetas: {preview.tags} · Notas combinadas: {preview.notes}
              </p>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
