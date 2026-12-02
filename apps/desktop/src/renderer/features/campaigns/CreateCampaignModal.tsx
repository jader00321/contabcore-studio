import { useState, type FormEvent } from 'react';
import {
  CAMPAIGN_TYPES,
  SUNAT_SCHEDULE_TYPES,
  type CampaignType,
  type SunatScheduleType,
} from '@contabcore/shared';
import type { CampaignUniversePreviewDto } from '../../services/operations-types';
import { formatPeriodYmLabel, formatSunatScheduleTypeLabel } from '../../services/ui-labels';
import { CAMPAIGN_TYPE_LABELS } from './CampaignSelectorHeader';

export interface CreateCampaignModalProps {
  periodYm: string;
  busy: boolean;
  universePreview?: CampaignUniversePreviewDto | null;
  loadingUniversePreview?: boolean;
  onChangeCampaignType?: (campaignType: CampaignType) => void;
  onConfirm: (input: {
    name: string;
    campaignType: CampaignType;
    periodYm: string;
    scheduleType: SunatScheduleType;
  }) => void;
  onCancel: () => void;
}

/** Modal ligero de creacion de campana mensual protegido por OverlayOcclusionProvider. */
export function CreateCampaignModal({
  periodYm,
  busy,
  universePreview,
  loadingUniversePreview = false,
  onChangeCampaignType,
  onConfirm,
  onCancel,
}: CreateCampaignModalProps) {
  const [campaignType, setCampaignType] = useState<CampaignType>('PDT_621_SIRE');
  const [name, setName] = useState(`${CAMPAIGN_TYPE_LABELS.PDT_621_SIRE} ${periodYm}`);
  const [scheduleType, setScheduleType] = useState<SunatScheduleType>('GENERAL');

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    onConfirm({ name: name.trim(), campaignType, periodYm, scheduleType });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
      <form
        role="dialog"
        aria-modal="true"
        data-testid="campaigns-create-modal"
        onSubmit={handleSubmit}
        className="animate-modal-enter w-full max-w-md space-y-3 rounded-xl border border-slate-300 bg-white p-5 text-xs shadow-xl"
      >
        <h3 className="text-sm font-bold text-slate-900">
          Nueva Campaña Mensual ({formatPeriodYmLabel(periodYm)})
        </h3>
        <label className="block font-medium text-slate-700">
          Tipo de Campaña
          <select
            data-testid="create-campaign-type-select"
            value={campaignType}
            onChange={(e) => {
              const t = e.target.value as CampaignType;
              setCampaignType(t);
              setName(`${CAMPAIGN_TYPE_LABELS[t]} ${periodYm}`);
              onChangeCampaignType?.(t);
            }}
            className="mt-1 w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5"
          >
            {CAMPAIGN_TYPES.map((t) => (
              <option key={t} value={t}>
                {CAMPAIGN_TYPE_LABELS[t]}
              </option>
            ))}
          </select>
        </label>
        <label className="block font-medium text-slate-700">
          Nombre descriptivo
          <input
            type="text"
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="mt-1 w-full rounded-md border border-slate-300 px-2.5 py-1.5"
          />
        </label>
        <label className="block font-medium text-slate-700">
          Cronograma base SUNAT
          <select
            data-testid="create-campaign-schedule-select"
            value={scheduleType}
            onChange={(e) => setScheduleType(e.target.value as SunatScheduleType)}
            className="mt-1 w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5"
          >
            {SUNAT_SCHEDULE_TYPES.map((st) => (
              <option key={st} value={st}>
                {formatSunatScheduleTypeLabel(st)}
              </option>
            ))}
          </select>
        </label>
        <div
          data-testid="create-campaign-universe-preview"
          className={`rounded-lg border px-3 py-2 text-[11px] ${
            universePreview && universePreview.eligibleCount === 0
              ? 'border-amber-300 bg-amber-50 text-amber-900'
              : 'border-slate-200 bg-slate-50 text-slate-700'
          }`}
        >
          {loadingUniversePreview ? (
            <span>Calculando empresas activas elegibles...</span>
          ) : universePreview ? (
            universePreview.eligibleCount === 0 ? (
              <span>
                Ninguna de las <strong>{universePreview.totalActiveClients}</strong> empresas
                activas califica para este tipo de campaña. Use <strong>Personalizada</strong> o
                revise el régimen tributario de sus empresas.
              </span>
            ) : (
              <span>
                Ingresarán <strong>{universePreview.eligibleCount}</strong> empresa(s) activa(s) de{' '}
                <strong>{universePreview.totalActiveClients}</strong> activas del estudio.
              </span>
            )
          ) : (
            <span>
              Se incluirán automáticamente las empresas activas según reglas tributarias vigentes.
            </span>
          )}
        </div>
        <div className="flex justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={onCancel}
            className="rounded-lg border border-slate-300 px-3 py-1.5 font-semibold text-slate-700"
          >
            Cancelar
          </button>
          <button
            type="submit"
            disabled={busy || !name.trim()}
            className="cc-btn-press rounded-lg bg-brand px-3 py-1.5 font-semibold text-white disabled:opacity-50"
          >
            {busy ? 'Generando...' : 'Generar Universo'}
          </button>
        </div>
      </form>
    </div>
  );
}
