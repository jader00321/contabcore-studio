import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { AppWindow, Flag, KeyRound, LayoutGrid, Search, ShieldCheck, X } from 'lucide-react';
import type { OfficialPortalCode } from '@contabcore/shared';
import type { AuthUserProfile } from '@contabcore/shared/contracts/api';
import { useWorkspaceStore } from '../../hooks/useWorkspaceStore';
import type { DesktopBridge } from '../../services/desktop-bridge';
import { useOptionalOverlayOcclusion } from '../shell/OverlayOcclusionProvider';
import { CompanyTabsBar } from './CompanyTabsBar';
import { PortalContextBanner } from './PortalContextBanner';
import { PortalToolsRail } from './PortalToolsRail';
import { PortalViewportAnchor } from './PortalViewportAnchor';

export interface MultiSessionCoordinatorProps {
  bridge: DesktopBridge;
  currentUser: AuthUserProfile;
  isContingencyOffline: boolean;
  onOpenOmniSearch: () => void;
  onNavigateToBoard: () => void;
  onOpenClient360?: (clientId: string) => void;
}

type RailModalKind = 'pass' | 'issue' | 'memory-vault' | null;

/** Coordinador de Pantalla 2: Multi-Sesion WebContentsView, 18 portales y atajos Ctrl+1..9/W/R/B. */
export function MultiSessionCoordinator({
  bridge,
  currentUser,
  isContingencyOffline,
  onOpenOmniSearch,
  onNavigateToBoard,
  onOpenClient360,
}: MultiSessionCoordinatorProps) {
  const occlusion = useOptionalOverlayOcclusion();
  const clients = useWorkspaceStore((s) => s.clients);
  const tabs = useWorkspaceStore((s) => s.tabs);
  const activeTabId = useWorkspaceStore((s) => s.activeTabId);
  const memoryLimitWarning = useWorkspaceStore((s) => s.memoryLimitWarning);
  const toolsRailCollapsed = useWorkspaceStore((s) => s.toolsRailCollapsed);
  const openPortalTab = useWorkspaceStore((s) => s.openPortalTab);
  const switchPortalTab = useWorkspaceStore((s) => s.switchPortalTab);
  const closePortalTab = useWorkspaceStore((s) => s.closePortalTab);
  const updatePortalTab = useWorkspaceStore((s) => s.updatePortalTab);
  const hibernateIdleTabs = useWorkspaceStore((s) => s.hibernateIdleTabs);
  const toggleToolsRail = useWorkspaceStore((s) => s.toggleToolsRail);

  const [railModal, setRailModal] = useState<RailModalKind>(null);
  const [modalReason, setModalReason] = useState('');
  const [feedbackMsg, setFeedbackMsg] = useState<string | null>(null);

  const activeTab = tabs.find((t) => t.id === activeTabId) ?? tabs[0] ?? null;
  const activeClientMeta = activeTab ? clients.find((c) => c.id === activeTab.clientId) : undefined;

  const closeRailModal = useCallback(() => {
    setRailModal(null);
    setModalReason('');
    void occlusion?.releaseOcclusion('portal-rail-modal');
  }, [occlusion]);

  const openRailModal = useCallback(
    (kind: Exclude<RailModalKind, null>) => {
      setRailModal(kind);
      setModalReason(kind === 'issue' ? 'Clave rechazada al ingresar al portal.' : '');
      void occlusion?.acquireOcclusion({
        id: 'portal-rail-modal',
        reason: `portal-rail-${kind}`,
        closeOnEsc: true,
        onEscClose: closeRailModal,
      });
    },
    [closeRailModal, occlusion],
  );

  const handleSelectTab = useCallback(
    (tabId: string) => {
      switchPortalTab(tabId);
      void bridge.switchPortalTab({ target: tabId });
    },
    [bridge, switchPortalTab],
  );

  const handleCloseTab = useCallback(
    (tabId: string) => {
      closePortalTab(tabId);
      void bridge.closePortalView(tabId);
    },
    [bridge, closePortalTab],
  );

  const handleReinject = useCallback(async () => {
    if (!activeTab) return;
    updatePortalTab(activeTab.id, { isLoading: true });
    try {
      const res = await bridge.reinjectPortalCredentials(activeTab.id);
      updatePortalTab(activeTab.id, {
        isLoading: false,
        captchaRequired: res?.status === 'CAPTCHA_REQUIRED',
        keyRejected: res?.status === 'CREDENTIALS_REJECTED',
      });
      setFeedbackMsg('Re-inyeccion ejecutada sin exponer credenciales.');
    } catch {
      updatePortalTab(activeTab.id, { isLoading: false, errorMessage: 'Error en re-inyeccion.' });
    }
  }, [activeTab, bridge, updatePortalTab]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const mod = event.ctrlKey || event.metaKey;
      if (!mod) return;
      const key = event.key.toLowerCase();
      if (event.shiftKey && key === 'r') {
        event.preventDefault();
        void handleReinject();
        return;
      }
      if (key === 'w' && activeTab) {
        event.preventDefault();
        handleCloseTab(activeTab.id);
        return;
      }
      if (key === 'b' && !occlusion) {
        event.preventDefault();
        toggleToolsRail();
        return;
      }
      if (key >= '1' && key <= '8') {
        const target = tabs[Number(key) - 1];
        if (target) {
          event.preventDefault();
          handleSelectTab(target.id);
        }
        return;
      }
      if (key === '9' && tabs.length > 0) {
        const last = tabs[tabs.length - 1];
        if (last) {
          event.preventDefault();
          handleSelectTab(last.id);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    activeTab,
    handleCloseTab,
    handleReinject,
    handleSelectTab,
    occlusion,
    tabs,
    toggleToolsRail,
  ]);

  const handleSwitchPortalInTab = async (
    portalCode: OfficialPortalCode,
    dualChoice?: 'RNP_OSCE' | 'SENCICO',
  ) => {
    if (!activeTab) return;
    const opened = openPortalTab({
      clientId: activeTab.clientId,
      ruc: activeTab.ruc,
      razonSocial: activeTab.razonSocial,
      ultimoDigito: activeTab.ultimoDigito,
      portalCode,
      dualChoice16: dualChoice,
    });
    updatePortalTab(opened.id, { isLoading: true, errorMessage: null });
    try {
      const res = await bridge.launchBlindPortal({
        clientId: activeTab.clientId,
        portalCode,
        ...(dualChoice ? { dualChoice } : {}),
        ruc: activeTab.ruc,
      });
      updatePortalTab(opened.id, {
        isLoading: false,
        captchaRequired: res?.status === 'CAPTCHA_REQUIRED',
        keyRejected: res?.status === 'CREDENTIALS_REJECTED',
        inlinePdfUrl: res?.inlinePdfUrl ?? null,
      });
    } catch (err) {
      updatePortalTab(opened.id, {
        isLoading: false,
        errorMessage: err instanceof Error ? err.message : 'No se pudo abrir el portal.',
      });
    }
  };

  const handleArchivePdf = async () => {
    if (!activeTab) return;
    const savedPath = await bridge.archiveInlinePdf({
      viewId: activeTab.id,
      ...(activeTab.inlinePdfUrl ? { pdfUrl: activeTab.inlinePdfUrl } : {}),
    });
    if (savedPath) {
      updatePortalTab(activeTab.id, {
        lastDownload: {
          relativePath: savedPath,
          fileName: savedPath.split(/[\\/]/).pop() ?? 'constancia.pdf',
          downloadedAt: new Date().toISOString(),
        },
      });
    }
  };

  const handleOpenFolder = async () => {
    if (!activeTab) return;
    const folder = await bridge.openClientFolder({ clientId: activeTab.clientId });
    if (folder) setFeedbackMsg(`Carpeta abierta: ${folder}`);
  };

  const handleModalSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (railModal === 'pass' && modalReason.trim().length < 5) return;
    setFeedbackMsg(
      railModal === 'pass'
        ? 'Solicitud de Pase Temporal enviada al Contador Principal.'
        : 'Hallazgo de clave invalida registrado para triaje.',
    );
    closeRailModal();
  };

  if (!activeTab) {
    return (
      <div
        data-testid="multisession-empty-state"
        className="flex flex-1 flex-col items-center justify-center rounded-xl border border-slate-300 bg-white p-10 text-center"
      >
        <AppWindow className="mb-3 h-9 w-9 text-slate-500" strokeWidth={1.75} />
        <h2 className="text-sm font-bold text-slate-900">Espacio Multi-Sesion WebContentsView</h2>
        <p className="mt-1 max-w-md text-xs text-slate-600">
          Elija un cliente con Ctrl+K o desde el Tablero 0-9 para abrir una sesion aislada por RUC.
        </p>
        <div className="mt-4 flex flex-wrap justify-center gap-2.5">
          <button
            type="button"
            onClick={onNavigateToBoard}
            className="inline-flex items-center gap-1.5 rounded-lg bg-blue-800 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-700"
          >
            <LayoutGrid className="h-3.5 w-3.5" strokeWidth={1.75} /> Ir al Tablero 0-9
          </button>
          <button
            type="button"
            onClick={onOpenOmniSearch}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50"
          >
            <Search className="h-3.5 w-3.5" strokeWidth={1.75} /> Buscar RUC (Ctrl+K)
          </button>
        </div>
      </div>
    );
  }

  const showRailModal =
    Boolean(railModal) && (!occlusion || occlusion.isOverlayReady('portal-rail-modal'));

  return (
    <div data-testid="multisession-workspace" className="flex min-h-0 flex-1 flex-col gap-2">
      <CompanyTabsBar
        tabs={tabs}
        activeTabId={activeTab.id}
        memoryLimitWarning={memoryLimitWarning}
        onSelectTab={handleSelectTab}
        onCloseTab={handleCloseTab}
        onOpenRucModal={onOpenOmniSearch}
        onHibernateIdleTabs={hibernateIdleTabs}
      />

      <div className="flex min-h-0 flex-1 overflow-hidden rounded-xl border border-slate-300 bg-slate-50">
        <div className="flex min-w-0 flex-1 flex-col gap-2 p-2">
          <PortalContextBanner
            tab={activeTab}
            onReportRejectedKey={() => openRailModal('issue')}
            onRetryLoad={() =>
              void handleSwitchPortalInTab(activeTab.portalCode, activeTab.dualChoice16)
            }
          />
          <PortalViewportAnchor bridge={bridge} activeTab={activeTab} />
          {feedbackMsg && (
            <p className="px-1 text-[11px] font-medium text-emerald-800">{feedbackMsg}</p>
          )}
        </div>

        <PortalToolsRail
          currentUser={currentUser}
          activeTab={activeTab}
          collapsed={toolsRailCollapsed}
          isContingencyOffline={isContingencyOffline}
          availableVaultCodes={activeClientMeta?.availableVaultCodes}
          onToggleCollapse={toggleToolsRail}
          onSelectPortal={(code, dual) => void handleSwitchPortalInTab(code, dual)}
          onReinject={() => void handleReinject()}
          onArchivePdf={() => void handleArchivePdf()}
          onOpenFolder={() => void handleOpenFolder()}
          onReportIssue={() => openRailModal('issue')}
          onRequestTempPass={() => openRailModal('pass')}
          onOpenMemoryVault={() => {
            if (onOpenClient360) onOpenClient360(activeTab.clientId);
            else openRailModal('memory-vault');
          }}
        />
      </div>

      {showRailModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div
            role="dialog"
            aria-modal="true"
            className="w-full max-w-md rounded-xl border border-slate-300 bg-white p-5 shadow-xl"
          >
            <div className="mb-3 flex items-center justify-between">
              <h3 className="inline-flex items-center gap-2 text-sm font-bold text-slate-900">
                {railModal === 'pass' ? (
                  <>
                    <KeyRound className="h-4 w-4 text-blue-800" /> Solicitar Pase Temporal
                  </>
                ) : railModal === 'issue' ? (
                  <>
                    <Flag className="h-4 w-4 text-red-700" /> Reportar Clave Invalida / Hallazgo
                  </>
                ) : (
                  <>
                    <ShieldCheck className="h-4 w-4 text-slate-800" /> Boveda en Memoria (Ficha 360)
                  </>
                )}
              </h3>
              <button type="button" onClick={closeRailModal} aria-label="Cerrar dialogo">
                <X className="h-4 w-4 text-slate-500" />
              </button>
            </div>

            {railModal === 'memory-vault' ? (
              <p className="text-xs text-slate-700">
                El descifrado efimero en memoria de <strong>{activeTab.razonSocial}</strong> se
                gestiona en la Ficha 360 con auditoria obligatoria y autolimpieza a 30 s.
              </p>
            ) : (
              <form onSubmit={handleModalSubmit} className="space-y-3">
                <label className="block text-xs font-medium text-slate-700">
                  Motivo (minimo 5 caracteres)
                  <textarea
                    required
                    minLength={5}
                    rows={3}
                    value={modalReason}
                    onChange={(e) => setModalReason(e.target.value)}
                    className="mt-1 w-full rounded-md border border-slate-300 p-2 text-xs text-slate-900"
                  />
                </label>
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={closeRailModal}
                    className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    className="rounded-lg bg-blue-800 px-3 py-1.5 text-xs font-semibold text-white"
                  >
                    Enviar
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
