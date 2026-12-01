import { useState, type FormEvent } from 'react';
import {
  CAMPAIGN_TYPES,
  SUNAT_SCHEDULE_TYPES,
  type CampaignType,
  type SunatScheduleType,
} from '@contabcore/shared';
import { CAMPAIGN_TYPE_LABELS } from './CampaignSelectorHeader';

export interface CreateCampaignModalProps {
  periodYm: string;
  busy: boolean;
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
        className="w-full max-w-md space-y-3 rounded-xl border border-slate-300 bg-white p-5 text-xs shadow-xl"
      >
        <h3 className="text-sm font-bold text-slate-900">Nueva Campana Mensual ({periodYm})</h3>
        <label className="block font-medium text-slate-700">
          Tipo de Campana
          <select
            value={campaignType}
            onChange={(e) => {
              const t = e.target.value as CampaignType;
              setCampaignType(t);
              setName(`${CAMPAIGN_TYPE_LABELS[t]} ${periodYm}`);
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
            value={scheduleType}
            onChange={(e) => setScheduleType(e.target.value as SunatScheduleType)}
            className="mt-1 w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5"
          >
            {SUNAT_SCHEDULE_TYPES.map((st) => (
              <option key={st} value={st}>
                {st}
              </option>
            ))}
          </select>
        </label>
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
            className="rounded-lg bg-blue-800 px-3 py-1.5 font-semibold text-white disabled:opacity-50"
          >
            {busy ? 'Generando...' : 'Generar Universo'}
          </button>
        </div>
      </form>
    </div>
  );
}
