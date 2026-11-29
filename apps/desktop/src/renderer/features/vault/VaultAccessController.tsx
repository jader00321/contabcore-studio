import { useEffect, useState, type FormEvent } from 'react';
import {
  TEMP_PASS_DURATIONS,
  canRevealSecretWithoutPass,
  type TempPassDuration,
} from '@contabcore/shared';
import type { AuthUserProfile } from '@contabcore/shared/contracts/api';
import { KeyRound, X } from 'lucide-react';
import type { ActiveTempPassRecord, VaultEntryMetadata } from '../../hooks/useWorkspaceStore';
import type { DesktopBridge } from '../../services/desktop-bridge';
import { BlindActionRow } from './BlindActionRow';
import { MemorySecretRevealRow } from './MemorySecretRevealRow';

export interface VaultAccessControllerProps {
  bridge: DesktopBridge;
  entry: VaultEntryMetadata;
  currentUser: AuthUserProfile;
  isAssignedClient: boolean;
  isSupervisedClient?: boolean;
  activePass: ActiveTempPassRecord | null;
  isContingencyOffline: boolean;
  onLaunchBlind: (entry: VaultEntryMetadata) => void;
  onPassSubmitted?: (pass: ActiveTempPassRecord) => void;
  onPassExpired?: (passId: string) => void;
  onAuthError?: (message: string) => void;
}

const DURATION_LABELS: Record<TempPassDuration, string> = {
  '15_MIN': '15 minutos',
  '30_MIN': '30 minutos',
  '2_HOURS': '2 horas',
  END_OF_SHIFT: 'Fin de turno (19:00 PET)',
};

/**
 * Orquestador estricto RBAC de Boveda (DOC-05 §5.3):
 * Decide entre Acceso Ciego y Descifrado en Memoria usando canRevealSecretWithoutPass y Pase Temporal vigente.
 */
export function VaultAccessController({
  bridge,
  entry,
  currentUser,
  isAssignedClient,
  isSupervisedClient,
  activePass,
  isContingencyOffline,
  onLaunchBlind,
  onPassSubmitted,
  onPassExpired,
  onAuthError,
}: VaultAccessControllerProps) {
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [requestOpen, setRequestOpen] = useState(false);
  const [durationPreset, setDurationPreset] = useState<TempPassDuration>('15_MIN');
  const [reason, setReason] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const directAllowed = canRevealSecretWithoutPass({
    role: currentUser.role,
    canViewSecretsDirect: currentUser.canViewSecretsDirect,
    secretScope: currentUser.secretScope,
    isAssignedClient,
    isSupervisedClient,
  });

  const expiresAtMs =
    activePass?.status === 'APROBADO' && activePass.expiresAt
      ? Date.parse(activePass.expiresAt)
      : null;

  const hasValidApprovedPass =
    activePass?.status === 'APROBADO' &&
    expiresAtMs !== null &&
    Number.isFinite(expiresAtMs) &&
    nowMs < expiresAtMs;

  useEffect(() => {
    if (activePass?.status !== 'APROBADO' || expiresAtMs === null) return;
    setNowMs(Date.now());
    const timer = setInterval(() => {
      const current = Date.now();
      setNowMs(current);
      if (current >= expiresAtMs) {
        onPassExpired?.(activePass.id);
      }
    }, 500);
    return () => clearInterval(timer);
  }, [activePass?.id, activePass?.status, expiresAtMs, onPassExpired]);

  if (currentUser.role === 'TECH_SUPPORT') {
    return null;
  }

  const handleSubmitPass = async (e: FormEvent) => {
    e.preventDefault();
    if (reason.trim().length < 5) return;
    setSubmitting(true);
    try {
      const res = await bridge.requestTempPass({
        clientId: entry.clientId,
        vaultEntryId: entry.id,
        durationPreset,
        reason: reason.trim(),
      });
      onPassSubmitted?.({
        id: res.id,
        clientId: entry.clientId,
        vaultEntryId: entry.id,
        status: 'PENDIENTE',
        durationPreset,
        expiresAt: null,
        reason: reason.trim(),
      });
      setRequestOpen(false);
      setReason('');
    } finally {
      setSubmitting(false);
    }
  };

  if (directAllowed || hasValidApprovedPass) {
    return (
      <MemorySecretRevealRow
        bridge={bridge}
        entry={entry}
        activePass={hasValidApprovedPass ? activePass : null}
        nowMs={nowMs}
        onAuthError={onAuthError}
      />
    );
  }

  return (
    <div className="space-y-2">
      <BlindActionRow
        entry={entry}
        pendingPass={activePass?.status === 'PENDIENTE' ? activePass : null}
        isContingencyOffline={isContingencyOffline}
        onLaunchBlind={onLaunchBlind}
        onOpenRequestPass={() => setRequestOpen(true)}
      />

      {requestOpen && (
        <form
          onSubmit={handleSubmitPass}
          data-testid={`vault-pass-request-form-${entry.portalCode}`}
          className="space-y-2.5 rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs"
        >
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 font-bold text-amber-950">
              <KeyRound className="h-3.5 w-3.5" strokeWidth={1.75} />
              Solicitar Pase Temporal — {entry.label}
            </span>
            <button
              type="button"
              onClick={() => setRequestOpen(false)}
              aria-label="Cerrar solicitud"
            >
              <X className="h-3.5 w-3.5 text-amber-900" />
            </button>
          </div>
          <label className="block font-medium text-slate-800">
            Duracion solicitada
            <select
              value={durationPreset}
              onChange={(e) => setDurationPreset(e.target.value as TempPassDuration)}
              className="mt-1 w-full rounded border border-slate-300 bg-white px-2 py-1 text-xs"
            >
              {TEMP_PASS_DURATIONS.map((d) => (
                <option key={d} value={d}>
                  {DURATION_LABELS[d]}
                </option>
              ))}
            </select>
          </label>
          <label className="block font-medium text-slate-800">
            Motivo obligatorio (minimo 5 caracteres)
            <textarea
              required
              minLength={5}
              rows={2}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Ej. Pago urgente SPOT solicitado por el cliente"
              className="mt-1 w-full rounded border border-slate-300 bg-white p-2 text-xs"
            />
          </label>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setRequestOpen(false)}
              className="rounded border border-slate-300 bg-white px-2.5 py-1 font-semibold"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={submitting || reason.trim().length < 5}
              className="rounded bg-blue-800 px-3 py-1 font-semibold text-white disabled:opacity-50"
            >
              {submitting ? 'Enviando...' : 'Enviar Solicitud'}
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
