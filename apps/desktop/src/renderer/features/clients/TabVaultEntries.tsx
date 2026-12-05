import { useMemo, useState } from 'react';
import { AlertTriangle, KeyRound, Plus } from 'lucide-react';
import type { TaxRegime, VaultPortalCode } from '@contabcore/shared';
import type { AuthUserProfile } from '@contabcore/shared/contracts/api';
import type { ActiveTempPassRecord, VaultEntryMetadata } from '../../hooks/useWorkspaceStore';
import { pushToast } from '../../hooks/useToastStore';
import { getMutationGuardProps } from '../../services/contingency-guard';
import type { DesktopBridge } from '../../services/desktop-bridge';
import { formatUiErrorMessage } from '../../services/error-messages';
import { formatVaultPortalLabel } from '../../services/ui-labels';
import { VaultAccessController } from '../vault/VaultAccessController';
import { VaultEntryFormModal } from '../vault/VaultEntryFormModal';

export interface TabVaultEntriesProps {
  bridge: DesktopBridge;
  clientId: string;
  clientRegimen?: TaxRegime;
  entries: readonly VaultEntryMetadata[];
  currentUser: AuthUserProfile;
  isAssignedClient: boolean;
  isSupervisedClient?: boolean;
  tempPassesByVaultEntryId: Record<string, ActiveTempPassRecord>;
  isContingencyOffline: boolean;
  onLaunchBlind: (entry: VaultEntryMetadata) => void;
  onPassSubmitted: (pass: ActiveTempPassRecord) => void;
  onPassExpired: (passId: string) => void;
  onEntriesChanged?: (nextEntries: VaultEntryMetadata[]) => void;
}

function getVaultSortRank(portalCode: VaultPortalCode, is4ta: boolean): number {
  if (portalCode === 'SUNAT_SOL') return 0;
  if (is4ta && portalCode === 'SUNAT_DNI') return 1;
  return 2;
}

/** Pestana 2 de Ficha 360: Boveda Multi-Portal con CRUD RBAC, rehabilitacion y Acceso Ciego (DOC-05 §5.3). */
export function TabVaultEntries({
  bridge,
  clientId,
  clientRegimen,
  entries,
  currentUser,
  isAssignedClient,
  isSupervisedClient,
  tempPassesByVaultEntryId,
  isContingencyOffline,
  onLaunchBlind,
  onPassSubmitted,
  onPassExpired,
  onEntriesChanged,
}: TabVaultEntriesProps) {
  const [authError, setAuthError] = useState<string | null>(null);
  const [formState, setFormState] = useState<
    { mode: 'create' } | { mode: 'edit'; entry: VaultEntryMetadata } | null
  >(null);

  const canManage = currentUser.role === 'SUPERADMIN' || currentUser.role === 'OPERATIONAL_ADMIN';
  const mutGuard = getMutationGuardProps(isContingencyOffline);
  const existingCodes: VaultPortalCode[] = entries.map((e) => e.portalCode);
  const is4ta = clientRegimen === '4TA';
  const sortedEntries = useMemo(
    () =>
      [...entries].sort((a, b) => {
        const rankDiff =
          getVaultSortRank(a.portalCode, is4ta) - getVaultSortRank(b.portalCode, is4ta);
        if (rankDiff !== 0) return rankDiff;
        return formatVaultPortalLabel(a.portalCode).localeCompare(
          formatVaultPortalLabel(b.portalCode),
          'es',
        );
      }),
    [entries, is4ta],
  );

  const handleSubmitForm = async (payload: {
    portalCode: VaultPortalCode;
    label: string;
    usernamePlain: string | null;
    plaintextSecret: string;
  }) => {
    setAuthError(null);
    if (formState?.mode === 'edit') {
      const updated = await bridge.updateVaultEntry({
        clientId,
        entryId: formState.entry.id,
        portalCode: formState.entry.portalCode,
        label: payload.label,
        usernamePlain: payload.usernamePlain,
        ...(payload.plaintextSecret.trim() ? { plaintextSecret: payload.plaintextSecret } : {}),
      });
      onEntriesChanged?.(entries.map((e) => (e.id === updated.id ? updated : e)));
      pushToast({
        tone: 'success',
        title: 'Credencial actualizada en bóveda',
        description: updated.label,
      });
    } else {
      const created = await bridge.saveVaultEntry({
        clientId,
        portalCode: payload.portalCode,
        label: payload.label,
        usernamePlain: payload.usernamePlain,
        plaintextSecret: payload.plaintextSecret,
      });
      const next = entries.some((e) => e.id === created.id)
        ? entries.map((e) => (e.id === created.id ? created : e))
        : [...entries, created];
      onEntriesChanged?.(next);
      pushToast({
        tone: 'success',
        title: 'Credencial guardada en bóveda',
        description: created.label,
      });
    }
    setFormState(null);
  };

  const handleRehabilitate = async (entry: VaultEntryMetadata) => {
    setAuthError(null);
    try {
      const res = await bridge.rehabilitateVaultEntry({ vaultEntryId: entry.id });
      onEntriesChanged?.(
        entries.map((e) => (e.id === entry.id ? { ...e, healthStatus: res.healthStatus } : e)),
      );
      pushToast({ tone: 'info', title: 'Credencial rehabilitada', description: entry.label });
    } catch (err) {
      setAuthError(formatUiErrorMessage(err, 'No se pudo rehabilitar la credencial.'));
    }
  };

  const handleDelete = async (entry: VaultEntryMetadata) => {
    setAuthError(null);
    try {
      await bridge.deleteVaultEntry({ clientId, entryId: entry.id });
      onEntriesChanged?.(entries.filter((e) => e.id !== entry.id));
      pushToast({
        tone: 'success',
        title: 'Credencial eliminada de la bóveda',
        description: entry.label,
      });
    } catch (err) {
      setAuthError(formatUiErrorMessage(err, 'No se pudo eliminar la credencial de la bóveda.'));
    }
  };

  return (
    <div data-testid="client-360-panel-vault" className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-2">
        <span className="text-xs font-semibold text-slate-700">
          Credenciales protegidas en bóveda ({entries.length})
        </span>
        {canManage && (
          <button
            type="button"
            disabled={mutGuard.disabled}
            title={mutGuard.title}
            data-testid="vault-add-entry-btn"
            onClick={() => setFormState({ mode: 'create' })}
            className="cc-btn-press inline-flex items-center gap-1.5 rounded-lg bg-brand px-3 py-1.5 text-xs font-semibold text-white hover:bg-brand-hover disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Plus className="h-3.5 w-3.5" strokeWidth={1.75} />
            <span>Agregar Credencial</span>
          </button>
        )}
      </div>

      {authError && (
        <div
          data-testid="vault-auth-error-alert"
          role="alert"
          className="flex items-center gap-2 rounded-lg border border-red-300 bg-red-50 px-3 py-2 text-xs font-medium text-red-900"
        >
          <AlertTriangle className="h-4 w-4 shrink-0" strokeWidth={1.75} />
          <span>{authError}</span>
        </div>
      )}

      {entries.length === 0 ? (
        <div
          data-testid="client-360-tab-vault-empty"
          className="flex flex-col items-center justify-center rounded-lg border border-slate-200 bg-slate-50 p-8 text-center"
        >
          <KeyRound className="mb-2 h-7 w-7 text-slate-400" strokeWidth={1.75} />
          <p className="text-xs font-medium text-slate-600">
            Sin credenciales registradas en Bóveda para este contribuyente.
          </p>
        </div>
      ) : (
        sortedEntries.map((entry) => (
          <VaultAccessController
            key={entry.id}
            bridge={bridge}
            entry={entry}
            currentUser={currentUser}
            isAssignedClient={isAssignedClient}
            isSupervisedClient={isSupervisedClient}
            activePass={tempPassesByVaultEntryId[entry.id] ?? null}
            isContingencyOffline={isContingencyOffline}
            canManageEntries={canManage}
            onLaunchBlind={onLaunchBlind}
            onPassSubmitted={onPassSubmitted}
            onPassExpired={onPassExpired}
            onAuthError={setAuthError}
            onEditEntry={(target) => setFormState({ mode: 'edit', entry: target })}
            onRehabilitateEntry={(target) => void handleRehabilitate(target)}
            onDeleteEntry={(target) => void handleDelete(target)}
          />
        ))
      )}

      <VaultEntryFormModal
        open={Boolean(formState)}
        clientId={clientId}
        mode={formState?.mode ?? 'create'}
        initialEntry={formState?.mode === 'edit' ? formState.entry : null}
        existingCodes={existingCodes}
        isContingencyOffline={isContingencyOffline}
        onCancel={() => setFormState(null)}
        onSubmit={handleSubmitForm}
      />
    </div>
  );
}
