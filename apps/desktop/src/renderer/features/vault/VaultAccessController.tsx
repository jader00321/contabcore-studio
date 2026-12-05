import { useEffect, useRef, useState } from 'react';
import { canRevealSecretWithoutPass } from '@contabcore/shared';
import type { AuthUserProfile } from '@contabcore/shared/contracts/api';
import type { ActiveTempPassRecord, VaultEntryMetadata } from '../../hooks/useWorkspaceStore';
import type { DesktopBridge } from '../../services/desktop-bridge';
import { BlindActionRow } from './BlindActionRow';
import { MemorySecretRevealRow } from './MemorySecretRevealRow';
import { TempPassRequestModal } from './TempPassRequestModal';

export interface VaultAccessControllerProps {
  bridge: DesktopBridge;
  entry: VaultEntryMetadata;
  currentUser: AuthUserProfile;
  isAssignedClient: boolean;
  isSupervisedClient?: boolean;
  activePass: ActiveTempPassRecord | null;
  isContingencyOffline: boolean;
  canManageEntries?: boolean;
  onLaunchBlind: (entry: VaultEntryMetadata) => void;
  onPassSubmitted?: (pass: ActiveTempPassRecord) => void;
  onPassExpired?: (passId: string) => void;
  onAuthError?: (message: string) => void;
  onEditEntry?: (entry: VaultEntryMetadata) => void;
  onRehabilitateEntry?: (entry: VaultEntryMetadata) => void;
  onDeleteEntry?: (entry: VaultEntryMetadata) => void;
}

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
  canManageEntries = false,
  onLaunchBlind,
  onPassSubmitted,
  onPassExpired,
  onAuthError,
  onEditEntry,
  onRehabilitateEntry,
  onDeleteEntry,
}: VaultAccessControllerProps) {
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [requestOpen, setRequestOpen] = useState(false);
  const expiredNotifiedRef = useRef<string | null>(null);
  const onPassExpiredRef = useRef(onPassExpired);
  onPassExpiredRef.current = onPassExpired;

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
      if (current >= expiresAtMs && expiredNotifiedRef.current !== activePass.id) {
        expiredNotifiedRef.current = activePass.id;
        onPassExpiredRef.current?.(activePass.id);
      }
    }, 500);
    return () => clearInterval(timer);
  }, [activePass?.id, activePass?.status, expiresAtMs]);

  if (currentUser.role === 'TECH_SUPPORT') {
    return null;
  }

  if (directAllowed || hasValidApprovedPass) {
    return (
      <MemorySecretRevealRow
        bridge={bridge}
        entry={entry}
        activePass={hasValidApprovedPass ? activePass : null}
        nowMs={nowMs}
        canManage={canManageEntries}
        isContingencyOffline={isContingencyOffline}
        onPassExpired={onPassExpired}
        onAuthError={onAuthError}
        onLaunchBlind={onLaunchBlind}
        onEdit={onEditEntry}
        onRehabilitate={onRehabilitateEntry}
        onDelete={onDeleteEntry}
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

      <TempPassRequestModal
        open={requestOpen}
        entryLabel={entry.label}
        portalCode={entry.portalCode}
        isContingencyOffline={isContingencyOffline}
        onCancel={() => setRequestOpen(false)}
        onSubmit={async ({ durationPreset, reason }) => {
          const res = await bridge.requestTempPass({
            clientId: entry.clientId,
            vaultEntryId: entry.id,
            durationPreset,
            reason,
          });
          onPassSubmitted?.({
            id: res.id,
            clientId: entry.clientId,
            vaultEntryId: entry.id,
            status: 'PENDIENTE',
            durationPreset,
            expiresAt: null,
            reason,
          });
          setRequestOpen(false);
        }}
      />
    </div>
  );
}
