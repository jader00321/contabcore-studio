import { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Copy,
  ExternalLink,
  Eye,
  EyeOff,
  KeyRound,
  Pencil,
  RotateCcw,
  Trash2,
} from 'lucide-react';
import type { ActiveTempPassRecord, VaultEntryMetadata } from '../../hooks/useWorkspaceStore';
import { getMutationGuardProps } from '../../services/contingency-guard';
import type { DesktopBridge } from '../../services/desktop-bridge';
import { formatUiErrorMessage } from '../../services/error-messages';
import {
  formatVaultUsernameDisplay,
  resolveOfficialPortalForVaultEntry,
} from '../../services/ui-labels';
import { resolveVaultHeaderDisplay } from './BlindActionRow';
import { TempPassCountdownBadge } from './TempPassCountdownBadge';
import { VaultHealthBadge } from './VaultHealthBadge';

const WIPE_SEC = 30;

export interface MemorySecretRevealRowProps {
  bridge: DesktopBridge;
  entry: VaultEntryMetadata;
  activePass: ActiveTempPassRecord | null;
  nowMs: number;
  canManage?: boolean;
  isContingencyOffline?: boolean;
  onPassExpired?: (passId: string) => void;
  onAuthError?: (message: string) => void;
  onLaunchBlind?: (entry: VaultEntryMetadata) => void;
  onEdit?: (entry: VaultEntryMetadata) => void;
  onRehabilitate?: (entry: VaultEntryMetadata) => void;
  onDelete?: (entry: VaultEntryMetadata) => void;
}

/** Fila controlada en memoria con auto-enmascarado 30 s, wipe 30 s y limpieza al desmontar. */
export function MemorySecretRevealRow({
  bridge,
  entry,
  activePass,
  nowMs,
  canManage = false,
  isContingencyOffline = false,
  onPassExpired,
  onAuthError,
  onLaunchBlind,
  onEdit,
  onRehabilitate,
  onDelete,
}: MemorySecretRevealRowProps) {
  const [revealedSecret, setRevealedSecret] = useState<string | null>(null);
  const [loadingReveal, setLoadingReveal] = useState(false);
  const [userCopied, setUserCopied] = useState(false);
  const [copyCountdownSec, setCopyCountdownSec] = useState<number | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [rowError, setRowError] = useState<string | null>(null);
  const header = resolveVaultHeaderDisplay(entry.portalCode, entry.label);
  const mutGuard = getMutationGuardProps(isContingencyOffline);
  const launchTarget = resolveOfficialPortalForVaultEntry(entry.portalCode);
  const displayedUsername = formatVaultUsernameDisplay(
    entry.portalCode,
    entry.usernamePlain,
    entry.usernameMasked,
  );
  const copyableUsername = (entry.usernamePlain ?? entry.usernameMasked ?? '').trim();
  const revealRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const wipeRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const copiedActiveRef = useRef(false);
  const bridgeRef = useRef(bridge);
  bridgeRef.current = bridge;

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
      if (copiedActiveRef.current) {
        copiedActiveRef.current = false;
        void bridgeRef.current.wipeClipboardIfSecret().catch(() => undefined);
      }
    },
    [],
  );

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
      const msg = formatUiErrorMessage(err, 'Autorización de bóveda revocada o expirada.');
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
      await bridge.copySecretWithAutoWipe(secret);
      copiedActiveRef.current = true;
      stopTimers('wipe');
      setCopyCountdownSec(WIPE_SEC);
      wipeRef.current = setInterval(() => {
        setCopyCountdownSec((prev) => {
          if (prev === null || prev <= 1) {
            stopTimers('wipe');
            copiedActiveRef.current = false;
            void bridgeRef.current.wipeClipboardIfSecret().catch(() => undefined);
            return null;
          }
          return prev - 1;
        });
      }, 1000);
    } catch (err) {
      const msg = formatUiErrorMessage(err, 'No se pudo copiar la credencial.');
      setRowError(msg);
      onAuthError?.(msg);
    }
  };

  return (
    <div
      data-testid={`vault-memory-row-${entry.portalCode}`}
      className="space-y-2 rounded-lg border border-brand-border bg-white p-3"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-900">
          <KeyRound className="h-3.5 w-3.5 text-brand" strokeWidth={1.75} />
          <span>{header.title}</span>
          {header.customSubtitle && (
            <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-700">
              {header.customSubtitle}
            </span>
          )}
        </span>
        <div className="flex items-center gap-2">
          {activePass?.status === 'APROBADO' && activePass.expiresAt && (
            <TempPassCountdownBadge
              expiresAt={activePass.expiresAt}
              nowMs={nowMs}
              onExpired={() => onPassExpired?.(activePass.id)}
            />
          )}
          <VaultHealthBadge status={entry.healthStatus} />
        </div>
      </div>

      <div className="grid items-center gap-2 text-xs sm:grid-cols-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-slate-500">Usuario: </span>
          <span className="tabular-fiscal font-semibold text-slate-900">{displayedUsername}</span>
          {copyableUsername && (
            <button
              type="button"
              data-testid={`vault-copy-user-${entry.portalCode}`}
              aria-label="Copiar usuario"
              title="Copiar usuario"
              onClick={() => {
                void navigator.clipboard?.writeText(copyableUsername).catch(() => undefined);
                setUserCopied(true);
                setTimeout(() => setUserCopied(false), 1500);
              }}
              className="inline-flex items-center gap-0.5 rounded border border-slate-300 bg-slate-50 px-1.5 py-0.5 text-[10px] font-semibold text-slate-700 hover:bg-slate-100"
            >
              {userCopied ? (
                <Check className="h-3 w-3 text-emerald-700" strokeWidth={1.75} />
              ) : (
                <Copy className="h-3 w-3 text-slate-600" strokeWidth={1.75} />
              )}
              <span>{userCopied ? 'Copiado' : 'Copiar'}</span>
            </button>
          )}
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
            <Eye className="h-3.5 w-3.5 text-brand" />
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

        {onLaunchBlind && (
          <button
            type="button"
            disabled={mutGuard.disabled || !launchTarget}
            title={
              mutGuard.disabled
                ? mutGuard.title
                : !launchTarget
                  ? 'Portal personalizado sin apertura directa en catálogo'
                  : 'Abrir portal en Multi-Sesión con esta credencial'
            }
            data-testid={`vault-open-portal-${entry.portalCode}`}
            onClick={() => onLaunchBlind(entry)}
            className="inline-flex items-center gap-1.5 rounded-md bg-brand px-2.5 py-1 text-xs font-semibold text-white hover:bg-brand-hover disabled:cursor-not-allowed disabled:opacity-50"
          >
            <ExternalLink className="h-3.5 w-3.5" strokeWidth={1.75} />
            <span>Abrir portal</span>
          </button>
        )}

        {canManage && onEdit && (
          <button
            type="button"
            disabled={mutGuard.disabled}
            title={mutGuard.title}
            data-testid={`vault-edit-entry-${entry.portalCode}`}
            onClick={() => onEdit(entry)}
            className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-semibold text-slate-800 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Pencil className="h-3.5 w-3.5 text-brand" strokeWidth={1.75} />
            <span>Editar Clave</span>
          </button>
        )}

        {canManage && entry.healthStatus === 'RECHAZADA' && onRehabilitate && (
          <button
            type="button"
            disabled={mutGuard.disabled}
            title={mutGuard.title}
            data-testid={`vault-rehabilitate-entry-${entry.portalCode}`}
            onClick={() => onRehabilitate(entry)}
            className="inline-flex items-center gap-1 rounded-md border border-emerald-300 bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-900 hover:bg-emerald-100 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <RotateCcw className="h-3.5 w-3.5" strokeWidth={1.75} />
            <span>Rehabilitar</span>
          </button>
        )}

        {canManage && onDelete && !confirmDelete && (
          <button
            type="button"
            disabled={mutGuard.disabled}
            title={mutGuard.title}
            data-testid={`vault-delete-entry-${entry.portalCode}`}
            onClick={() => setConfirmDelete(true)}
            className="inline-flex items-center gap-1 rounded-md border border-red-200 bg-white px-2.5 py-1 text-xs font-semibold text-red-700 hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Trash2 className="h-3.5 w-3.5" strokeWidth={1.75} />
            <span>Eliminar</span>
          </button>
        )}

        {canManage && onDelete && confirmDelete && (
          <div className="inline-flex items-center gap-1.5">
            <button
              type="button"
              disabled={mutGuard.disabled}
              data-testid={`vault-confirm-delete-${entry.portalCode}`}
              onClick={() => {
                setConfirmDelete(false);
                onDelete(entry);
              }}
              className="rounded-md bg-red-700 px-2.5 py-1 text-xs font-semibold text-white hover:bg-red-800 disabled:opacity-50"
            >
              Confirmar eliminación
            </button>
            <button
              type="button"
              onClick={() => setConfirmDelete(false)}
              className="rounded-md border border-slate-300 bg-white px-2 py-1 text-xs font-semibold text-slate-700"
            >
              Cancelar
            </button>
          </div>
        )}
      </div>

      {copyCountdownSec !== null && (
        <div
          data-testid="vault-clipboard-wipe-banner"
          className="tabular-fiscal rounded border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-900"
        >
          Portapapeles se autolimpiará en {copyCountdownSec} s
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
