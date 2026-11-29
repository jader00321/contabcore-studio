import { useState } from 'react';
import { AlertTriangle, KeyRound } from 'lucide-react';
import type { AuthUserProfile } from '@contabcore/shared/contracts/api';
import type { ActiveTempPassRecord, VaultEntryMetadata } from '../../hooks/useWorkspaceStore';
import type { DesktopBridge } from '../../services/desktop-bridge';
import { VaultAccessController } from '../vault/VaultAccessController';

export interface TabVaultEntriesProps {
  bridge: DesktopBridge;
  entries: readonly VaultEntryMetadata[];
  currentUser: AuthUserProfile;
  isAssignedClient: boolean;
  isSupervisedClient?: boolean;
  tempPassesByVaultEntryId: Record<string, ActiveTempPassRecord>;
  isContingencyOffline: boolean;
  onLaunchBlind: (entry: VaultEntryMetadata) => void;
  onPassSubmitted: (pass: ActiveTempPassRecord) => void;
  onPassExpired: (passId: string) => void;
}

/** Pestana 2 de Ficha 360: Boveda Multi-Portal con aislamiento estricto por rol (DOC-05 §5.3). */
export function TabVaultEntries({
  bridge,
  entries,
  currentUser,
  isAssignedClient,
  isSupervisedClient,
  tempPassesByVaultEntryId,
  isContingencyOffline,
  onLaunchBlind,
  onPassSubmitted,
  onPassExpired,
}: TabVaultEntriesProps) {
  const [authError, setAuthError] = useState<string | null>(null);

  if (entries.length === 0) {
    return (
      <div
        data-testid="client-360-tab-vault-empty"
        className="flex flex-col items-center justify-center rounded-lg border border-slate-200 bg-slate-50 p-8 text-center"
      >
        <KeyRound className="mb-2 h-7 w-7 text-slate-400" strokeWidth={1.75} />
        <p className="text-xs font-medium text-slate-600">
          Sin credenciales registradas en Boveda para este contribuyente.
        </p>
      </div>
    );
  }

  return (
    <div data-testid="client-360-panel-vault" className="space-y-3">
      {authError && (
        <div
          data-testid="vault-auth-error-alert"
          className="flex items-center gap-2 rounded-lg border border-red-300 bg-red-50 px-3 py-2 text-xs font-medium text-red-900"
        >
          <AlertTriangle className="h-4 w-4 shrink-0" strokeWidth={1.75} />
          <span>{authError}</span>
        </div>
      )}

      {entries.map((entry) => (
        <VaultAccessController
          key={entry.id}
          bridge={bridge}
          entry={entry}
          currentUser={currentUser}
          isAssignedClient={isAssignedClient}
          isSupervisedClient={isSupervisedClient}
          activePass={tempPassesByVaultEntryId[entry.id] ?? null}
          isContingencyOffline={isContingencyOffline}
          onLaunchBlind={onLaunchBlind}
          onPassSubmitted={onPassSubmitted}
          onPassExpired={onPassExpired}
          onAuthError={setAuthError}
        />
      ))}
    </div>
  );
}
