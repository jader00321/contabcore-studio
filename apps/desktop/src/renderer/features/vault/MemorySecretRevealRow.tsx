import { useEffect, useRef, useState } from 'react';
import { AlertTriangle, Check, Copy, Eye, EyeOff, KeyRound, Timer } from 'lucide-react';
import type { ActiveTempPassRecord, VaultEntryMetadata } from '../../hooks/useWorkspaceStore';
import type { DesktopBridge } from '../../services/desktop-bridge';
import { VaultHealthBadge } from './VaultHealthBadge';

const WIPE_SEC = 30;

export interface MemorySecretRevealRowProps {
  bridge: DesktopBridge;
  entry: VaultEntryMetadata;
  activePass: ActiveTempPassRecord | null;
  nowMs: number;
  onAuthError?: (message: string) => void;
}

const fmtClock = (ms: number): string => {
  const s = Math.max(0, Math.floor(ms / 1000));
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
};

/** Fila controlada en memoria con auto-enmascarado 30 s, wipe 30 s y limpieza al desmontar. */
export function MemorySecretRevealRow({
  bridge,
  entry,
  activePass,
  nowMs,
  onAuthError,
}: MemorySecretRevealRowProps) {
  const [revealedSecret, setRevealedSecret] = useState<string | null>(null);
  const [loadingReveal, setLoadingReveal] = useState(false);
  const [copyCountdownSec, setCopyCountdownSec] = useState<number | null>(null);
  const [rowError, setRowError] = useState<string | null>(null);
  const revealRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const wipeRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const stopTimers = (kind: 'reveal' | 'wipe' | 'all' = 'all') => {
    if ((kind === 'reveal' || kind === 'all') && revealRef.current !== null) {
      clearTimeout(revealRef.current);
      revealRef.current = null;
    }
    if ((kind === 'wipe' || kind === 'all') && wipeRef.current !== null) {
      clearInterval(wipeRef.current);
      wipeRef.current = null;
    }
  };

  useEffect(
    () => () => {
      stopTimers('all');
      setRevealedSecret(null);
      void navigator.clipboard?.writeText('').catch(() => undefined);
    },
    [],
  );

  const passExpMs = activePass?.expiresAt ? Date.parse(activePass.expiresAt) : null;
  const remainingPassMs = passExpMs !== null ? Math.max(0, passExpMs - nowMs) : null;

  const handleToggleReveal = async () => {
    if (revealedSecret !== null) {
      stopTimers('reveal');
      return setRevealedSecret(null);
    }
    setLoadingReveal(true);
    setRowError(null);
    try {
      const res = await bridge.revealVaultSecret({
        clientId: entry.clientId,
        vaultEntryId: entry.id,
        copyToClipboard: false,
      });
      setRevealedSecret(res.secretPlain);
      stopTimers('reveal');
      revealRef.current = setTimeout(() => setRevealedSecret(null), WIPE_SEC * 1000);
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Autorizacion de boveda revocada o expirada.';
      setRevealedSecret(null);
      setRowError(msg);
      onAuthError?.(msg);
    } finally {
      setLoadingReveal(false);
    }
  };

  const handleCopySecret = async () => {
    setRowError(null);
    try {
      const secret =
        revealedSecret ??
        (
          await bridge.revealVaultSecret({
            clientId: entry.clientId,
            vaultEntryId: entry.id,
            copyToClipboard: true,
          })
        ).secretPlain;
      await navigator.clipboard?.writeText(secret).catch(() => undefined);
      stopTimers('wipe');
      setCopyCountdownSec(WIPE_SEC);
      wipeRef.current = setInterval(() => {
        setCopyCountdownSec((prev) => {
          if (prev === null || prev <= 1) {
            stopTimers('wipe');
            void navigator.clipboard?.writeText('').catch(() => undefined);
            return null;
          }
          return prev - 1;
        });
      }, 1000);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'No se pudo copiar la credencial.';
      setRowError(msg);
      onAuthError?.(msg);
    }
  };

  return (
    <div
      data-testid={`vault-memory-row-${entry.portalCode}`}
      className="space-y-2 rounded-lg border border-blue-200 bg-white p-3"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-900">
          <KeyRound className="h-3.5 w-3.5 text-blue-800" strokeWidth={1.75} />
          <span>{entry.label}</span>
          <span className="tabular-fiscal rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-700">
            {entry.portalCode}
          </span>
        </span>
        <div className="flex items-center gap-2">
          {remainingPassMs !== null && (
            <span
              data-testid="vault-pass-countdown"
              className="tabular-fiscal inline-flex items-center gap-1 rounded bg-amber-100 px-2 py-0.5 text-[11px] font-bold text-amber-950"
            >
              <Timer className="h-3 w-3" strokeWidth={1.75} />
              <span>Pase Temporal: {fmtClock(remainingPassMs)}</span>
            </span>
          )}
          <VaultHealthBadge status={entry.healthStatus} />
        </div>
      </div>

      <div className="grid items-center gap-2 text-xs sm:grid-cols-2">
        <div>
          <span className="text-slate-500">Usuario: </span>
          <span className="tabular-fiscal font-semibold text-slate-900">
            {entry.usernamePlain ?? entry.usernameMasked ?? '---'}
          </span>
        </div>
        <div className="flex items-center gap-2">
          <span className="text-slate-500">Clave: </span>
          <span
            data-testid={`vault-secret-display-${entry.portalCode}`}
            className="tabular-fiscal rounded border border-slate-200 bg-slate-50 px-2 py-0.5 font-semibold text-slate-900"
          >
            {revealedSecret ?? '••••••••••'}
          </span>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2 pt-1">
        <button
          type="button"
          disabled={loadingReveal}
          data-testid="vault-reveal-secret-btn"
          onClick={() => void handleToggleReveal()}
          className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-slate-50 px-2.5 py-1 text-xs font-semibold text-slate-800 hover:bg-slate-100 disabled:opacity-50"
        >
          {revealedSecret !== null ? (
            <EyeOff className="h-3.5 w-3.5" />
          ) : (
            <Eye className="h-3.5 w-3.5 text-blue-800" />
          )}
          <span>
            {revealedSecret !== null ? 'Ocultar' : loadingReveal ? 'Descifrando...' : 'Revelar'}
          </span>
        </button>
        <button
          type="button"
          data-testid="vault-copy-secret-btn"
          onClick={() => void handleCopySecret()}
          className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-semibold text-slate-800 hover:bg-slate-50"
        >
          {copyCountdownSec !== null ? (
            <Check className="h-3.5 w-3.5 text-emerald-700" />
          ) : (
            <Copy className="h-3.5 w-3.5 text-slate-700" />
          )}
          <span>{copyCountdownSec !== null ? 'Copiado' : 'Copiar (30 s)'}</span>
        </button>
      </div>

      {copyCountdownSec !== null && (
        <div
          data-testid="vault-clipboard-wipe-banner"
          className="tabular-fiscal rounded border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-900"
        >
          Portapapeles se autolimpiara en {copyCountdownSec} s
        </div>
      )}
      {rowError && (
        <div className="flex items-center gap-1.5 rounded border border-red-200 bg-red-50 px-2.5 py-1 text-[11px] text-red-900">
          <AlertTriangle className="h-3.5 w-3.5 shrink-0" /> <span>{rowError}</span>
        </div>
      )}
    </div>
  );
}
