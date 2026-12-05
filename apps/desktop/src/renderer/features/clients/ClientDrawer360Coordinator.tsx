import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AlertTriangle, Building2, X } from 'lucide-react';
import type { ClientLifecycleStatus, OfficialPortalCode } from '@contabcore/shared';
import type { AuthUserProfile } from '@contabcore/shared/contracts/api';
import { useBackdropClose } from '../../components/useBackdropClose';
import { DRAWER_DRAFT_TTL_MS, useDrawerDraftStore } from '../../hooks/useDrawerDraftStore';
import { useModalDraftStore } from '../../hooks/useModalDraftStore';
import { pushToast } from '../../hooks/useToastStore';
import { useClient360Loader } from '../../hooks/useWorkspaceLoader';
import {
  createEmptyClient360Bundle,
  getDefaultPortalForClient,
  useWorkspaceStore,
  type BoardClientItem,
} from '../../hooks/useWorkspaceStore';
import type { DesktopBridge, UpdateClientSummaryPatch } from '../../services/desktop-bridge';
import { resolveOfficialPortalForVaultEntry } from '../../services/ui-labels';
import { useOptionalOverlayOcclusion } from '../shell/OverlayOcclusionProvider';
import { ClientHeaderControls } from './ClientHeaderControls';
import { LifecycleModal } from './LifecycleModal';
import { TabDynamicFields } from './TabDynamicFields';
import { TabNotesTimeline } from './TabNotesTimeline';
import { TabObligationsEvidences } from './TabObligationsEvidences';
import { TabTaxSummary, type SummarySaveMeta } from './TabTaxSummary';
import { buildStorePatchesFromSummarySave } from './TaxSummaryReadView';
import { TabVaultEntries } from './TabVaultEntries';

type DrawerTabId = 'summary' | 'vault' | 'notes' | 'evidences' | 'dynamic';

export interface ClientDrawer360CoordinatorProps {
  bridge: DesktopBridge;
  clientId: string;
  currentUser: AuthUserProfile;
  isContingencyOffline: boolean;
  initialTab?: DrawerTabId;
  onClose: () => void;
  onLaunchPortal: (
    client: BoardClientItem,
    portalCode: OfficialPortalCode,
    dualChoice?: 'RNP_OSCE' | 'SENCICO',
    preferAlternative?: boolean,
  ) => void;
}

const TABS: ReadonlyArray<{ id: DrawerTabId; label: string; title: string }> = [
  { id: 'summary', label: '1. Resumen', title: '1. Resumen Tributario' },
  { id: 'vault', label: '2. Bóveda', title: '2. Bóveda Multi-Portal' },
  { id: 'notes', label: '3. Notas', title: '3. Notas e Historial' },
  { id: 'evidences', label: '4. Evidencias', title: '4. Obligaciones y Evidencias' },
  { id: 'dynamic', label: '5. Dinámicos', title: '5. Campos Dinámicos' },
];

function resolveInitialDrawerTab(clientId: string, initialTab: DrawerTabId): DrawerTabId {
  if (initialTab !== 'summary') return initialTab;
  return useDrawerDraftStore.getState().getClientDraft(clientId)?.activeTab ?? 'summary';
}

function ClientDrawer360Inner({
  bridge,
  clientId,
  currentUser,
  isContingencyOffline,
  initialTab = 'summary',
  onClose,
  onLaunchPortal,
}: ClientDrawer360CoordinatorProps) {
  const occlusion = useOptionalOverlayOcclusion();
  useClient360Loader(bridge, clientId);
  const [activeTab, setActiveTab] = useState<DrawerTabId>(() =>
    resolveInitialDrawerTab(clientId, initialTab),
  );
  const [lastPropTab, setLastPropTab] = useState<DrawerTabId>(initialTab);
  const [expanded, setExpanded] = useState(false);
  const [pendingLifecycle, setPendingLifecycle] = useState<ClientLifecycleStatus | null>(null);

  if (initialTab !== lastPropTab) {
    setLastPropTab(initialTab);
    setActiveTab(initialTab);
  }

  useEffect(() => {
    useDrawerDraftStore.getState().markDrawerOpen(clientId);
    return () => {
      useDrawerDraftStore.getState().markDrawerClosed(clientId, DRAWER_DRAFT_TTL_MS);
    };
  }, [clientId]);

  const handleSelectTab = (tabId: DrawerTabId) => {
    setActiveTab(tabId);
    useDrawerDraftStore.getState().saveActiveTab(clientId, tabId);
  };

  const hasDrawerDraft = useDrawerDraftStore((s) => {
    const d = s.drafts[clientId]?.data;
    return Boolean(
      (d?.summary && Object.keys(d.summary).length > 0) ||
      (d?.note?.content && d.note.content.trim().length > 0) ||
      (d?.dynamic && Object.keys(d.dynamic).length > 0),
    );
  });
  const hasVaultDraft = useModalDraftStore((s) => Boolean(s.drafts[`vault-entry:${clientId}`]));
  const hasAnyUnsavedDraft = hasDrawerDraft || hasVaultDraft;

  const clients = useWorkspaceStore((s) => s.clients);
  const client360Loading = useWorkspaceStore((s) => s.client360Loading);
  const client360Error = useWorkspaceStore((s) => s.client360Error);
  const client360Details = useWorkspaceStore((s) => s.client360Details);
  const tempPassesByVaultEntryId = useWorkspaceStore((s) => s.tempPassesByVaultEntryId);
  const updateClientRecord = useWorkspaceStore((s) => s.updateClientRecord);
  const syncClientVaultSnapshot = useWorkspaceStore((s) => s.syncClientVaultSnapshot);
  const addClientNote = useWorkspaceStore((s) => s.addClientNote);
  const upsertTempPass = useWorkspaceStore((s) => s.upsertTempPass);
  const applyTempPassEvent = useWorkspaceStore((s) => s.applyTempPassEvent);

  const hasOcclusion = Boolean(occlusion);
  const occlusionRef = useRef(occlusion);
  occlusionRef.current = occlusion;
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    const guard = occlusionRef.current;
    if (!guard) return;
    void guard.acquireOcclusion({
      id: 'client-360-drawer',
      reason: 'client-360-drawer',
      closeOnEsc: true,
      onEscClose: () => onCloseRef.current(),
    });
    return () => {
      void occlusionRef.current?.releaseOcclusion('client-360-drawer');
    };
  }, [clientId, hasOcclusion]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !occlusion) onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [occlusion, onClose]);

  const backdropProps = useBackdropClose(onClose, !pendingLifecycle, true);

  if (occlusion && !occlusion.isOverlayReady('client-360-drawer')) return null;

  const client = clients.find((c) => c.id === clientId) ?? null;
  const detail = client360Details[clientId] ?? createEmptyClient360Bundle();

  const applySummarySaved = async (patch: UpdateClientSummaryPatch, meta?: SummarySaveMeta) => {
    if (!client) return;
    const saved = (await bridge.updateClientSummary(client.id, patch)) as Record<
      string,
      unknown
    > | null;
    const { clientPatch, detailPatch } = buildStorePatchesFromSummarySave(
      client,
      detail,
      patch,
      saved,
      currentUser.id,
      meta,
    );
    updateClientRecord(client.id, clientPatch, detailPatch);
    pushToast({
      tone: 'success',
      title: 'Ficha tributaria actualizada',
      description: clientPatch.razonSocial ?? client.razonSocial,
    });
  };

  return createPortal(
    <div
      data-testid="client-360-backdrop"
      {...backdropProps}
      className="fixed inset-0 z-40 flex justify-end bg-slate-900/45"
    >
      <aside
        role="dialog"
        aria-modal="true"
        aria-label="Ficha Integral 360 del Contribuyente"
        data-testid="client-360-drawer"
        className={`animate-drawer-enter flex h-full w-full flex-col border-l border-slate-300 bg-white shadow-2xl transition-all ${
          expanded ? 'max-w-5xl' : 'max-w-[560px]'
        }`}
      >
        {client360Loading ? (
          <div className="space-y-3 p-6">
            <div className="flex justify-between">
              <div className="h-6 w-2/3 animate-pulse rounded bg-slate-200" />
              <button type="button" onClick={onClose} aria-label="Cerrar Ficha 360">
                <X className="h-4 w-4 text-slate-500" />
              </button>
            </div>
            <div className="h-32 animate-pulse rounded bg-slate-200" />
          </div>
        ) : client360Error ? (
          <div className="m-6 rounded-xl border border-red-300 bg-red-50 p-4 text-xs text-red-900">
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-2 font-semibold">
                <AlertTriangle className="h-4 w-4" /> {client360Error}
              </span>
              <button type="button" onClick={onClose} className="font-semibold underline">
                Cerrar
              </button>
            </div>
          </div>
        ) : !client ? (
          <div className="flex flex-1 flex-col items-center justify-center p-8 text-center">
            <Building2 className="mb-2 h-8 w-8 text-slate-400" strokeWidth={1.75} />
            <p className="text-xs font-medium text-slate-600">
              Contribuyente no encontrado en el directorio activo.
            </p>
            <button
              type="button"
              onClick={onClose}
              className="mt-3 rounded border border-slate-300 px-3 py-1 text-xs font-semibold"
            >
              Cerrar
            </button>
          </div>
        ) : (
          <>
            <ClientHeaderControls
              client={client}
              currentUser={currentUser}
              isContingencyOffline={isContingencyOffline}
              expanded={expanded}
              onToggleExpand={() => setExpanded((p) => !p)}
              onClose={onClose}
              onLaunchWorkspace={() =>
                onLaunchPortal(client, getDefaultPortalForClient(client.regimen))
              }
              onRequestLifecycleChange={(nextStatus) => {
                if (nextStatus !== client.lifecycleStatus) setPendingLifecycle(nextStatus);
              }}
              onTogglePosibleRetorno={(nextVal) => {
                if (client.lifecycleStatus !== 'SUSPENDIDO_TEMPORAL') return;
                updateClientRecord(client.id, { posibleRetorno: nextVal });
              }}
            />

            {hasAnyUnsavedDraft && (
              <div
                data-testid="client-360-unsaved-badge"
                className="flex items-center justify-between border-b border-amber-200 bg-amber-50 px-4 py-1 text-[11px] font-medium text-amber-900"
              >
                <span>Borrador sin guardar (se conserva 5 min al cerrar).</span>
                <span>Pulsa Guardar en la pestaña activa para persistir.</span>
              </div>
            )}

            <nav
              role="tablist"
              aria-label="Secciones de Ficha 360"
              className="grid grid-cols-5 gap-1 border-b border-slate-200 bg-white px-3 py-2"
            >
              {TABS.map((tab) => {
                const active = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    title={tab.title}
                    aria-selected={active}
                    data-testid={`client-360-tab-${tab.id}`}
                    onClick={() => handleSelectTab(tab.id)}
                    className={`whitespace-nowrap rounded-md px-1.5 py-1.5 text-center text-[11px] font-semibold ${
                      active ? 'bg-brand text-white' : 'text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </nav>

            <div className="min-h-0 flex-1 overflow-y-auto p-4">
              {activeTab === 'summary' && (
                <TabTaxSummary
                  bridge={bridge}
                  client={client}
                  detail={detail}
                  userRole={currentUser.role}
                  isContingencyOffline={isContingencyOffline}
                  onSaveSummary={applySummarySaved}
                />
              )}

              {activeTab === 'vault' && (
                <TabVaultEntries
                  bridge={bridge}
                  clientId={client.id}
                  clientRegimen={client.regimen}
                  entries={detail.vaultEntries}
                  currentUser={currentUser}
                  isAssignedClient={Boolean(client.isAssignedToCurrentUser)}
                  isSupervisedClient={Boolean(client.isAssignedToCurrentUser)}
                  tempPassesByVaultEntryId={tempPassesByVaultEntryId}
                  isContingencyOffline={isContingencyOffline}
                  onLaunchBlind={(entry) => {
                    if (entry) {
                      const target = resolveOfficialPortalForVaultEntry(entry.portalCode);
                      if (!target) {
                        pushToast({
                          tone: 'info',
                          title: 'Portal personalizado',
                          description: 'Usa Copiar usuario / clave para ingresar manualmente.',
                        });
                        return;
                      }
                      onLaunchPortal(
                        client,
                        target.portalCode,
                        target.dualChoice,
                        target.preferAlternative,
                      );
                      return;
                    }
                    onLaunchPortal(client, getDefaultPortalForClient(client.regimen));
                  }}
                  onPassSubmitted={upsertTempPass}
                  onPassExpired={(passId) => applyTempPassEvent({ passId, status: 'EXPIRADO' })}
                  onEntriesChanged={(nextEntries) =>
                    syncClientVaultSnapshot(client.id, nextEntries)
                  }
                />
              )}

              {activeTab === 'notes' && (
                <TabNotesTimeline
                  clientId={client.id}
                  notes={detail.notes}
                  history={detail.lifecycleHistory}
                  userRole={currentUser.role}
                  isContingencyOffline={isContingencyOffline}
                  onAddNote={(content, noteType) => {
                    const fallbackId = `note-${Date.now()}`;
                    const nowIso = new Date().toISOString();
                    void bridge
                      .addClientNote(client.id, { content, noteType })
                      .then((saved) => {
                        addClientNote(client.id, {
                          id: saved?.id ? String(saved.id) : fallbackId,
                          clientId: client.id,
                          noteType,
                          originSheet: null,
                          originCell: null,
                          content,
                          createdByName: currentUser.fullName,
                          createdAt: saved?.created_at ? String(saved.created_at) : nowIso,
                        });
                      })
                      .catch(() => undefined);
                  }}
                />
              )}

              {activeTab === 'evidences' && (
                <TabObligationsEvidences
                  bridge={bridge}
                  clientId={client.id}
                  campaigns={detail.campaigns}
                  downloads={detail.downloads}
                />
              )}

              {activeTab === 'dynamic' && (
                <TabDynamicFields
                  clientId={client.id}
                  fields={detail.dynamicFields}
                  userRole={currentUser.role}
                  isContingencyOffline={isContingencyOffline}
                  onSaveFields={async (changes) => {
                    await Promise.all(
                      changes.map(({ fieldDefId, valueText }) =>
                        bridge.updateClientCustomValue(client.id, fieldDefId, valueText),
                      ),
                    );
                    const changeMap = new Map(changes.map((c) => [c.fieldDefId, c.valueText]));
                    const updated = detail.dynamicFields.map((df) =>
                      changeMap.has(df.fieldDefId)
                        ? { ...df, valueText: changeMap.get(df.fieldDefId)! }
                        : df,
                    );
                    updateClientRecord(client.id, {}, { dynamicFields: updated });
                    pushToast({
                      tone: 'success',
                      title: 'Campos dinámicos guardados',
                      description: `${changes.length} campo(s) actualizado(s)`,
                    });
                  }}
                />
              )}
            </div>

            {pendingLifecycle && (
              <LifecycleModal
                open={Boolean(pendingLifecycle)}
                userRole={currentUser.role}
                currentStatus={client.lifecycleStatus}
                targetStatus={pendingLifecycle}
                initialPosibleRetorno={client.posibleRetorno}
                onCancel={() => setPendingLifecycle(null)}
                onConfirm={async ({ newStatus, posibleRetorno, reason }) => {
                  await bridge.updateClientLifecycle({
                    clientId: client.id,
                    newStatus,
                    posibleRetorno,
                    reason,
                  });
                  updateClientRecord(
                    client.id,
                    { lifecycleStatus: newStatus, posibleRetorno },
                    undefined,
                    {
                      id: `hist-${Date.now()}`,
                      previousStatus: client.lifecycleStatus,
                      newStatus,
                      posibleRetornoSnapshot: posibleRetorno,
                      reason,
                      changedByName: currentUser.fullName,
                      changedAt: new Date().toISOString(),
                    },
                  );
                  setPendingLifecycle(null);
                }}
              />
            )}
          </>
        )}
      </aside>
    </div>,
    document.body,
  );
}

/** Coordinador de Pantalla 3 (Drawer Ficha 360° 560 px) renderizado via Portal en document.body. */
export function ClientDrawer360Coordinator(props: ClientDrawer360CoordinatorProps) {
  if (props.currentUser.role === 'TECH_SUPPORT') return null;
  return <ClientDrawer360Inner key={props.clientId} {...props} />;
}
