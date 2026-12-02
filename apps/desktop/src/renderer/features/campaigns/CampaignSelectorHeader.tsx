import { useMemo } from 'react';
import { CalendarDays, Plus, SlidersHorizontal } from 'lucide-react';
import type { CampaignDto, CampaignType, SemaphoreSummaryDto, UserRole } from '@contabcore/shared';
import { InfoTip } from '../../components/InfoTip';
import { getMutationGuardProps } from '../../services/contingency-guard';
import { formatPeriodYmLabel } from '../../services/ui-labels';

export const CAMPAIGN_TYPE_LABELS: Record<CampaignType, string> = {
  PDT_621_SIRE: 'PDT 621 / SIRE',
  PLAME_AFP_ONP: 'PLAME / AFP / ONP',
  BUZON_SUNAT_SUNAFIL: 'Buzón SUNAT / SUNAFIL',
  RENTA_ANUAL: 'Renta Anual 710 / 709',
  BENEFICIARIO_FINAL: 'Beneficiario Final',
  PERSONALIZADA: 'Personalizada',
};

export interface CampaignSelectorHeaderProps {
  periodYm: string;
  campaigns: readonly CampaignDto[];
  selectedCampaignId: string | null;
  activeSummary: SemaphoreSummaryDto | null;
  userRole: UserRole;
  isContingencyOffline: boolean;
  onChangePeriod: (periodYm: string) => void;
  onSelectCampaign: (campaignId: string) => void;
  onOpenCreateCampaign: () => void;
  onOpenScheduleEditor: () => void;
}

function buildPeriodOptions(currentYm: string): string[] {
  const year = Number(currentYm.slice(0, 4)) || 2026;
  const set = new Set<string>([currentYm]);
  for (const y of [year - 1, year, year + 1]) {
    for (let m = 1; m <= 12; m++) {
      set.add(`${y}-${String(m).padStart(2, '0')}`);
    }
  }
  return Array.from(set).sort().reverse();
}

/** Cabecera de Pantalla 5: selector de periodo, pestanas de campana, barra de avance y botones admin. */
export function CampaignSelectorHeader({
  periodYm,
  campaigns,
  selectedCampaignId,
  activeSummary,
  userRole,
  isContingencyOffline,
  onChangePeriod,
  onSelectCampaign,
  onOpenCreateCampaign,
  onOpenScheduleEditor,
}: CampaignSelectorHeaderProps) {
  const isAdmin = userRole === 'SUPERADMIN' || userRole === 'OPERATIONAL_ADMIN';
  const periods = useMemo(() => buildPeriodOptions(periodYm), [periodYm]);
  const pct = activeSummary ? Math.round(activeSummary.completionPercent) : 0;
  const createGuard = getMutationGuardProps(isContingencyOffline, 'Crear campaña mensual');
  const scheduleGuard = getMutationGuardProps(
    isContingencyOffline,
    'Editar cronograma anual SUNAT',
  );

  return (
    <header className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-slate-800">
            <CalendarDays className="h-4 w-4 text-brand" strokeWidth={1.75} />
            Campañas y Semáforo Tributario
            <InfoTip
              testId="campaigns-infotip-semaphore"
              align="start"
              label="Ayuda sobre Semáforo y Constancias"
              content="El semáforo compara la fecha de vencimiento SUNAT por dígito 0-9: Rojo vencido, Naranja vence hoy, Ámbar por vencer y Verde presentado al vincular la constancia PDF o número de orden."
            />
          </span>
          <label className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700">
            <span>Periodo:</span>
            <select
              aria-label="Periodo de campaña"
              data-testid="campaigns-period-select"
              value={periodYm}
              onChange={(e) => onChangePeriod(e.target.value)}
              className="tabular-fiscal rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-semibold text-slate-900"
            >
              {periods.map((p) => (
                <option key={p} value={p}>
                  {formatPeriodYmLabel(p)}
                </option>
              ))}
            </select>
          </label>
        </div>

        {isAdmin && campaigns.length > 0 && (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              data-testid="campaigns-create-open-btn"
              disabled={createGuard.disabled}
              title={createGuard.title}
              onClick={onOpenCreateCampaign}
              className="cc-btn-press inline-flex items-center gap-1.5 rounded-lg bg-brand px-3 py-1.5 text-xs font-semibold text-white hover:bg-brand-hover disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Plus className="h-3.5 w-3.5" strokeWidth={1.75} />
              <span>Nueva Campaña</span>
            </button>
            <button
              type="button"
              data-testid="schedule-editor-open-btn"
              disabled={scheduleGuard.disabled}
              title={scheduleGuard.title}
              onClick={onOpenScheduleEditor}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <SlidersHorizontal className="h-3.5 w-3.5 text-slate-700" strokeWidth={1.75} />
              <span>Editar Cronograma</span>
            </button>
          </div>
        )}
      </div>

      {campaigns.length > 0 && (
        <div
          role="tablist"
          aria-label="Campañas activas del periodo"
          className="flex flex-wrap gap-2"
        >
          {campaigns.map((c) => {
            const active = c.id === selectedCampaignId;
            const done = c.summary.presentado + c.summary.noAplica;
            return (
              <button
                key={c.id}
                type="button"
                role="tab"
                aria-selected={active}
                data-testid={`campaign-chip-${c.id}`}
                onClick={() => onSelectCampaign(c.id)}
                className={`inline-flex items-center gap-2 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors ${
                  active
                    ? 'border-brand bg-brand text-white'
                    : 'border-slate-300 bg-slate-50 text-slate-800 hover:bg-slate-100'
                }`}
              >
                <span>{c.name || CAMPAIGN_TYPE_LABELS[c.campaignType]}</span>
                <span
                  className={`tabular-fiscal rounded px-1.5 py-0.5 text-[11px] ${
                    active ? 'bg-brand-hover text-white' : 'bg-slate-200 text-slate-700'
                  }`}
                >
                  {done}/{c.summary.total}
                </span>
              </button>
            );
          })}
        </div>
      )}

      {activeSummary && (
        <div className="flex flex-wrap items-center gap-4 border-t border-slate-100 pt-2.5 text-xs">
          <div className="flex min-w-[220px] flex-1 items-center gap-2.5">
            <span className="font-semibold text-slate-700">Avance:</span>
            <div className="h-2.5 flex-1 overflow-hidden rounded-full bg-slate-200">
              <div
                style={{ width: `${Math.min(100, Math.max(0, pct))}%` }}
                className="h-full rounded-full bg-emerald-700 transition-all"
              />
            </div>
            <span className="tabular-fiscal font-bold text-slate-900">{pct}%</span>
          </div>
          <div className="tabular-fiscal flex flex-wrap items-center gap-3 font-medium text-slate-700">
            <span className="rounded bg-red-50 px-2 py-0.5 text-red-800">
              Vencidos: {activeSummary.vencido}
            </span>
            <span className="rounded bg-orange-50 px-2 py-0.5 text-orange-800">
              Vence Hoy: {activeSummary.criticoHoy}
            </span>
            <span className="rounded bg-amber-50 px-2 py-0.5 text-amber-900">
              Por Vencer: {activeSummary.porVencer}
            </span>
            <span className="rounded bg-emerald-50 px-2 py-0.5 text-emerald-800">
              Presentados: {activeSummary.presentado}
            </span>
          </div>
        </div>
      )}
    </header>
  );
}
