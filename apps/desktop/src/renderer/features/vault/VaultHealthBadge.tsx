import { Shield, ShieldAlert, ShieldCheck } from 'lucide-react';
import { InfoTip } from '../../components/InfoTip';
import type { VaultEntryMetadata } from '../../hooks/useWorkspaceStore';

const UNVERIFIED_TOOLTIP =
  'Credencial guardada; se marcará como Válida al confirmar ingreso en el portal.';

const HEALTH_META = {
  OK: { cls: 'bg-emerald-100 text-emerald-900', Icon: ShieldCheck, label: 'Válida' },
  RECHAZADA: { cls: 'bg-red-100 text-red-900', Icon: ShieldAlert, label: 'Rechazada' },
  SIN_VERIFICAR: { cls: 'bg-slate-200 text-slate-800', Icon: Shield, label: 'Sin verificar' },
} as const;

/** Badge vectorial accesible para el estado de salud de una entrada de Bóveda. */
export function VaultHealthBadge({ status }: { status: VaultEntryMetadata['healthStatus'] }) {
  const { cls, Icon, label } = HEALTH_META[status];
  return (
    <span className="inline-flex items-center gap-1">
      <span
        title={status === 'SIN_VERIFICAR' ? UNVERIFIED_TOOLTIP : undefined}
        className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] font-semibold ${cls}`}
      >
        <Icon className="h-3 w-3" strokeWidth={1.75} />
        <span>{label}</span>
      </span>
      {status === 'SIN_VERIFICAR' && (
        <InfoTip
          label="Estado Sin verificar"
          content={UNVERIFIED_TOOLTIP}
          testId="vault-health-unverified-tip"
          align="end"
        />
      )}
    </span>
  );
}
