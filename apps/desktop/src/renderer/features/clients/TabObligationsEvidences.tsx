import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CalendarClock,
  CheckCircle2,
  ExternalLink,
  Flame,
  FolderOpen,
  MinusCircle,
  XOctagon,
} from 'lucide-react';
import type { SemaphoreStatus } from '@contabcore/shared';
import type { ClientCampaignSummary, ClientDownloadEvidence } from '../../hooks/useWorkspaceStore';
import { pushToast } from '../../hooks/useToastStore';
import type { DesktopBridge } from '../../services/desktop-bridge';
import { formatUiErrorMessage } from '../../services/error-messages';
import { formatOfficialPortalLabel } from '../../services/ui-labels';

export interface TabObligationsEvidencesProps {
  bridge: DesktopBridge;
  clientId: string;
  campaigns: readonly ClientCampaignSummary[];
  downloads: readonly ClientDownloadEvidence[];
}

const SEMAPHORE_META: Record<
  SemaphoreStatus,
  { label: string; cls: string; Icon: typeof CheckCircle2 }
> = {
  PRESENTADO: { label: 'Presentado', cls: 'bg-emerald-100 text-emerald-900', Icon: CheckCircle2 },
  NO_APLICA: { label: 'No aplica', cls: 'bg-slate-100 text-slate-700', Icon: MinusCircle },
  PENDIENTE_LEJANO: { label: 'Pendiente', cls: 'bg-sky-100 text-sky-900', Icon: CalendarClock },
  POR_VENCER: { label: 'Por vencer', cls: 'bg-amber-100 text-amber-950', Icon: AlertTriangle },
  CRITICO_HOY: { label: 'Vence hoy', cls: 'bg-orange-100 text-orange-950', Icon: Flame },
  VENCIDO: { label: 'Vencido', cls: 'bg-red-100 text-red-900', Icon: XOctagon },
};

/** Pestana 4 de Ficha 360: Obligaciones, Campanas y Evidencias descargadas (client_downloads). */
export function TabObligationsEvidences({
  bridge,
  clientId,
  campaigns,
  downloads,
}: TabObligationsEvidencesProps) {
  const [periodFilter, setPeriodFilter] = useState('ALL');
  const periods = useMemo(
    () =>
      Array.from(new Set(downloads.map((d) => d.periodYm)))
        .sort()
        .reverse(),
    [downloads],
  );
  const filteredDownloads = useMemo(
    () =>
      periodFilter === 'ALL' ? downloads : downloads.filter((d) => d.periodYm === periodFilter),
    [downloads, periodFilter],
  );

  return (
    <div data-testid="client-360-panel-evidences" className="space-y-4">
      <div className="space-y-2">
        <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700">
          Campañas y Obligaciones Activas ({campaigns.length})
        </h3>
        {campaigns.length === 0 ? (
          <p className="rounded border border-slate-200 bg-slate-50 p-3 text-center text-xs text-slate-500">
            Sin campañas activas asignadas.
          </p>
        ) : (
          <div className="space-y-1.5">
            {campaigns.map((c) => {
              const meta = SEMAPHORE_META[c.semaphoreStatus];
              const Icon = meta.Icon;
              return (
                <div
                  key={c.id}
                  className="flex items-center justify-between rounded border border-slate-200 bg-white px-3 py-2 text-xs"
                >
                  <div>
                    <p className="font-semibold text-slate-900">{c.campaignName}</p>
                    <p className="tabular-fiscal text-[11px] text-slate-500">
                      Periodo {c.periodYm} {c.dueDate ? `· Vence: ${c.dueDate}` : ''}
                    </p>
                  </div>
                  <span
                    className={`inline-flex items-center gap-1 rounded px-2 py-0.5 text-[11px] font-semibold ${meta.cls}`}
                  >
                    <Icon className="h-3.5 w-3.5" strokeWidth={1.75} />
                    <span>{meta.label}</span>
                  </span>
                </div>
              );
            })}
          </div>
        )}
      </div>

      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-bold tracking-wide text-slate-700">
            Constancias Archivadas del Estudio ({filteredDownloads.length})
          </h3>
          <div className="flex items-center gap-2">
            <select
              aria-label="Filtrar evidencias por periodo"
              value={periodFilter}
              onChange={(e) => setPeriodFilter(e.target.value)}
              className="tabular-fiscal rounded border border-slate-300 bg-white px-2 py-1 text-xs"
            >
              <option value="ALL">Todos los periodos</option>
              {periods.map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => {
                void bridge.openClientFolder({ clientId }).catch((err) => {
                  pushToast({
                    tone: 'error',
                    title: 'No se pudo abrir la carpeta',
                    description: formatUiErrorMessage(
                      err,
                      'Verifique la ruta configurada de Carpeta_Estudio.',
                    ),
                  });
                });
              }}
              className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2 py-1 text-xs font-semibold text-slate-800 hover:bg-slate-50"
            >
              <FolderOpen className="h-3.5 w-3.5 text-amber-700" strokeWidth={1.75} />
              <span>Abrir Carpeta</span>
            </button>
          </div>
        </div>

        {filteredDownloads.length === 0 ? (
          <p className="rounded border border-slate-200 bg-slate-50 p-4 text-center text-xs text-slate-500">
            Sin constancias descargadas en el periodo seleccionado.
          </p>
        ) : (
          <div className="overflow-x-auto rounded-lg border border-slate-200">
            <table className="w-full border-collapse text-left text-xs">
              <thead className="bg-slate-100 text-[11px] font-bold text-slate-700">
                <tr>
                  <th className="px-2 py-1.5">Periodo</th>
                  <th className="px-2 py-1.5">Portal</th>
                  <th className="px-2 py-1.5">Archivo</th>
                  <th className="px-2 py-1.5">Usuario</th>
                  <th className="px-2 py-1.5 text-right">Acción</th>
                </tr>
              </thead>
              <tbody>
                {filteredDownloads.map((d) => (
                  <tr key={d.id} className="border-t border-slate-200 bg-white">
                    <td className="tabular-fiscal px-2 py-1.5 font-medium">{d.periodYm}</td>
                    <td className="px-2 py-1.5">{formatOfficialPortalLabel(d.portalCode)}</td>
                    <td className="tabular-fiscal px-2 py-1.5 font-semibold text-slate-900">
                      {d.fileName}
                    </td>
                    <td className="px-2 py-1.5 text-slate-600">{d.downloadedByName}</td>
                    <td className="px-2 py-1.5 text-right">
                      <button
                        type="button"
                        onClick={() => void bridge.openDownloadedFile(d.fullPath)}
                        className="inline-flex items-center gap-1 rounded border border-slate-300 bg-slate-50 px-2 py-0.5 text-[11px] font-semibold text-brand hover:bg-brand-soft"
                      >
                        <ExternalLink className="h-3 w-3" strokeWidth={1.75} />
                        <span>Abrir Archivo</span>
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
