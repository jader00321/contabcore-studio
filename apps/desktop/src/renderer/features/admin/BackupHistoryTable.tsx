import type { BackupHistoryEntryDto } from '../../services/admin-types';
import { formatPeruDateTime } from '../../services/ui-labels';

const TARGET_LABELS: Readonly<Record<BackupHistoryEntryDto['targetType'], string>> = {
  LOCAL: 'Local PC Principal',
  USB: 'USB Autorizada',
  GOOGLE_DRIVE: 'Google Drive',
};

function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 KB';
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

function formatStatusLabel(rawStatus: string): { label: string; cls: string } {
  const up = rawStatus.toUpperCase();
  if (up === 'VERIFICADO') return { label: 'Verificado', cls: 'bg-emerald-100 text-emerald-900' };
  if (up === 'EXITOSO') return { label: 'Exitoso', cls: 'bg-emerald-50 text-emerald-800' };
  if (up === 'FALLIDO' || up === 'FAILED') {
    return { label: 'Fallido', cls: 'bg-red-100 text-red-900' };
  }
  return { label: rawStatus, cls: 'bg-slate-100 text-slate-700' };
}

/** Tabla resumida en español y hora Perú de los últimos 15 respaldos generados. */
export function BackupHistoryTable({ history }: { history: readonly BackupHistoryEntryDto[] }) {
  const recent = history.slice(0, 15);
  return (
    <section className="rounded-xl border border-slate-300 bg-white p-4 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-2">
        <h3 className="text-sm font-bold text-slate-900">Historial Reciente de Respaldos</h3>
        <span className="text-[11px] text-slate-500">
          Mostrando {recent.length} de {history.length} registro(s)
        </span>
      </div>
      {recent.length === 0 ? (
        <p className="py-4 text-center text-xs text-slate-500">
          Aún no se han generado respaldos cifrados .ccbak en esta PC Principal.
        </p>
      ) : (
        <div className="mt-2 overflow-x-auto">
          <table
            data-testid="admin-backup-history-table"
            className="min-w-full border-collapse text-left text-xs"
          >
            <thead className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-700">
              <tr>
                <th className="px-2.5 py-1.5">Fecha (Hora Perú)</th>
                <th className="px-2.5 py-1.5">Destino</th>
                <th className="px-2.5 py-1.5">Archivo</th>
                <th className="px-2.5 py-1.5">Tamaño</th>
                <th className="px-2.5 py-1.5">Estado</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {recent.map((row) => {
                const badge = formatStatusLabel(row.status);
                return (
                  <tr key={row.id} className="hover:bg-slate-50/70">
                    <td className="tabular-fiscal whitespace-nowrap px-2.5 py-1.5 text-[11px] text-slate-700">
                      {formatPeruDateTime(row.createdAt)}
                    </td>
                    <td className="whitespace-nowrap px-2.5 py-1.5 font-medium text-slate-800">
                      {TARGET_LABELS[row.targetType] ?? row.targetType}
                    </td>
                    <td
                      title={row.destinationPathOrId}
                      className="max-w-[260px] truncate px-2.5 py-1.5 font-mono text-[11px] text-slate-700"
                    >
                      {row.fileName}
                    </td>
                    <td className="tabular-fiscal whitespace-nowrap px-2.5 py-1.5 text-[11px] text-slate-600">
                      {formatFileSize(row.sizeBytes)}
                    </td>
                    <td className="whitespace-nowrap px-2.5 py-1.5">
                      <span className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${badge.cls}`}>
                        {badge.label}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
