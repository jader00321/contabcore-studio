import { AlertTriangle, CheckCircle2, RefreshCw, ShieldAlert, Users } from 'lucide-react';
import type { AuthUserProfile } from '@contabcore/shared/contracts/api';
import { useWorkspaceStore } from '../../hooks/useWorkspaceStore';
import { getMutationGuardProps } from '../../services/contingency-guard';
import type { HierarchyBridgeApi } from '../../services/hierarchy-bridge';
import { BossExecutiveDashboard } from './BossExecutiveDashboard';
import { BulkPortfolioAssignModal } from './BulkPortfolioAssignModal';
import { EmitDirectOrderModal } from './EmitDirectOrderModal';
import { FindingsTriageSplitView } from './FindingsTriageSplitView';
import { ORDER_PRIORITY_STYLE } from './hierarchy-helpers';
import { TempPassApprovalQueue } from './TempPassApprovalQueue';
import { useHierarchyHubController } from './useHierarchyHubController';
import { WorkerOrdersAndFindingsView } from './WorkerOrdersAndFindingsView';

export interface HierarchyHubCoordinatorProps {
  currentUser: AuthUserProfile;
  isContingencyOffline: boolean;
  hierarchyBridge?: HierarchyBridgeApi;
}

/** Coordinador modular de Pantalla 6: Centro Jerarquico Adaptativo por Rol (DOC-05 §7.3). */
export function HierarchyHubCoordinator({
  currentUser,
  isContingencyOffline,
  hierarchyBridge,
}: HierarchyHubCoordinatorProps) {
  const clients = useWorkspaceStore((s) => s.clients);
  const c = useHierarchyHubController({ currentUser, providedBridge: hierarchyBridge });

  if (currentUser.role === 'TECH_SUPPORT') {
    return (
      <section
        data-testid="hierarchy-access-denied"
        className="flex flex-1 flex-col items-center justify-center rounded-xl border border-red-300 bg-red-50/70 p-8 text-center"
      >
        <ShieldAlert className="mb-3 h-9 w-9 text-red-700" strokeWidth={1.75} />
        <h2 className="text-sm font-bold text-red-900">Acceso Restringido al Centro Jerarquico</h2>
        <p className="mt-1 max-w-md text-xs text-red-800">
          TECH_SUPPORT opera exclusivamente la Consola Diagnostica SQLite.
        </p>
      </section>
    );
  }

  const guard = getMutationGuardProps(isContingencyOffline);
  const ready = (id: string) => !c.occlusion || c.occlusion.isOverlayReady(id);

  return (
    <div data-testid="hierarchy-hub-screen" className="space-y-4">
      {c.isManager && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white p-3 text-xs">
          <div role="tablist" className="flex flex-wrap gap-2">
            {c.isBoss && (
              <button
                type="button"
                role="tab"
                aria-selected={c.activeTab === 'executive'}
                onClick={() => c.setActiveTab('executive')}
                className={`rounded-lg border px-3 py-1.5 font-semibold ${
                  c.activeTab === 'executive'
                    ? 'border-blue-800 bg-blue-800 text-white'
                    : 'border-slate-300 bg-slate-50 text-slate-800'
                }`}
              >
                Panel Gerencial y Decisiones
              </button>
            )}
            <button
              type="button"
              role="tab"
              aria-selected={c.activeTab === 'triage'}
              onClick={() => c.setActiveTab('triage')}
              className={`rounded-lg border px-3 py-1.5 font-semibold ${
                c.activeTab === 'triage'
                  ? 'border-blue-800 bg-blue-800 text-white'
                  : 'border-slate-300 bg-slate-50 text-slate-800'
              }`}
            >
              Pases Temporales y Triaje
            </button>
            {c.isBoss ? (
              <button
                type="button"
                role="tab"
                aria-selected={c.activeTab === 'orders'}
                onClick={() => c.setActiveTab('orders')}
                className={`rounded-lg border px-3 py-1.5 font-semibold ${
                  c.activeTab === 'orders'
                    ? 'border-blue-800 bg-blue-800 text-white'
                    : 'border-slate-300 bg-slate-50 text-slate-800'
                }`}
              >
                Ordenes Emitidas ({c.orders.length})
              </button>
            ) : (
              <button
                type="button"
                role="tab"
                aria-selected={c.activeTab === 'my-orders'}
                onClick={() => c.setActiveTab('my-orders')}
                className={`rounded-lg border px-3 py-1.5 font-semibold ${
                  c.activeTab === 'my-orders'
                    ? 'border-blue-800 bg-blue-800 text-white'
                    : 'border-slate-300 bg-slate-50 text-slate-800'
                }`}
              >
                Mis Ordenes del Jefe ({c.orders.length})
              </button>
            )}
          </div>

          <button
            type="button"
            data-testid="hierarchy-open-bulk-assign-btn"
            disabled={guard.disabled}
            title={guard.title}
            onClick={c.openBulk}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-slate-50 px-3 py-1.5 font-semibold text-slate-800 hover:bg-slate-100 disabled:opacity-50"
          >
            <Users className="h-3.5 w-3.5 text-blue-800" strokeWidth={1.75} />
            <span>Asignacion Masiva de Carteras</span>
          </button>
        </div>
      )}

      {c.statusBanner && (
        <div className="flex items-center gap-2 rounded-xl border border-emerald-300 bg-emerald-50 px-4 py-2.5 text-xs font-semibold text-emerald-900">
          <CheckCircle2 className="h-4 w-4 shrink-0" strokeWidth={1.75} />
          <span>{c.statusBanner}</span>
        </div>
      )}

      {c.errorMessage && (
        <div
          role="alert"
          className="flex items-center justify-between rounded-xl border border-red-300 bg-red-50 px-4 py-3 text-xs text-red-900"
        >
          <span className="inline-flex items-center gap-2 font-medium">
            <AlertTriangle className="h-4 w-4 shrink-0" strokeWidth={1.75} />
            {c.errorMessage}
          </span>
          <button
            type="button"
            onClick={() => void c.loadAll()}
            className="inline-flex items-center gap-1 rounded border border-red-300 bg-white px-2.5 py-1 font-semibold"
          >
            <RefreshCw className="h-3.5 w-3.5" strokeWidth={1.75} /> Reintentar
          </button>
        </div>
      )}

      {!c.isManager && (
        <WorkerOrdersAndFindingsView
          clients={clients}
          orders={c.orders}
          findings={c.findings}
          tempPasses={c.passes}
          isContingencyOffline={isContingencyOffline}
          busyKey={c.busyKey}
          onAckOrder={c.ackOrder}
          onLoadClientDownloads={(cid) => c.bridge.listClientDownloads(cid)}
          onCompleteOrder={c.completeOrder}
          onCreateFinding={c.createFinding}
        />
      )}

      {c.isBoss && c.activeTab === 'executive' && (
        <BossExecutiveDashboard
          report={c.report}
          escalatedFindings={c.findings}
          busyFindingId={c.busyKey}
          isContingencyOffline={isContingencyOffline}
          onDecideFinding={c.decideFinding}
          onOpenEmitOrderModal={c.openEmit}
        />
      )}

      {c.isManager && c.activeTab === 'triage' && (
        <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
          <div className="xl:col-span-5">
            <TempPassApprovalQueue
              passes={c.passes}
              loading={c.loading}
              busyPassId={c.busyKey}
              conflictNotice={c.passConflict}
              isContingencyOffline={isContingencyOffline}
              onDismissConflict={() => c.setPassConflict(null)}
              onResolvePass={c.resolvePass}
              onRevokePass={c.revokePass}
            />
          </div>
          <div className="xl:col-span-7">
            <FindingsTriageSplitView
              findings={c.findings}
              userRole={currentUser.role}
              loading={c.loading}
              busyFindingId={c.busyKey}
              isContingencyOffline={isContingencyOffline}
              onRequestClarification={c.requestClarification}
              onResolveHere={c.resolveFindingHere}
              onEscalateToBoss={c.escalateFinding}
            />
          </div>
        </div>
      )}

      {c.isCpa && c.activeTab === 'my-orders' && (
        <WorkerOrdersAndFindingsView
          clients={clients}
          orders={c.orders}
          findings={c.findings}
          tempPasses={[]}
          isContingencyOffline={isContingencyOffline}
          busyKey={c.busyKey}
          onAckOrder={c.ackOrder}
          onLoadClientDownloads={(cid) => c.bridge.listClientDownloads(cid)}
          onCompleteOrder={c.completeOrder}
          onCreateFinding={c.createFinding}
        />
      )}

      {c.isBoss && c.activeTab === 'orders' && (
        <section className="space-y-2 rounded-xl border border-slate-200 bg-white p-4 text-xs">
          {c.orders.length === 0 ? (
            <p className="text-slate-600">Sin ordenes emitidas.</p>
          ) : (
            c.orders.map((o) => {
              const pri = ORDER_PRIORITY_STYLE[o.priority];
              return (
                <div
                  key={o.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 p-3"
                >
                  <div>
                    <span
                      style={{ color: pri.text, backgroundColor: pri.bg }}
                      className="mr-2 rounded px-1.5 py-0.5 text-[10px] font-bold"
                    >
                      {pri.label}
                    </span>
                    <strong>{o.title}</strong> · Para: {o.assigneeFullName}
                  </div>
                  <span className="font-semibold text-slate-600">{o.status}</span>
                </div>
              );
            })
          )}
        </section>
      )}

      {c.isManager && c.bulkOpen && ready('hierarchy-bulk-assign') && (
        <BulkPortfolioAssignModal
          clients={clients}
          users={c.teamUsers}
          busy={c.busyKey === 'bulk-assign'}
          isContingencyOffline={isContingencyOffline}
          onConfirm={c.confirmBulkAssign}
          onCancel={c.closeBulk}
        />
      )}

      {c.isBoss && c.emitOpen && ready('hierarchy-emit-order') && (
        <EmitDirectOrderModal
          clients={clients}
          users={c.teamUsers}
          busy={c.busyKey === 'emit-order'}
          isContingencyOffline={isContingencyOffline}
          onConfirm={c.confirmEmitOrder}
          onCancel={c.closeEmit}
        />
      )}
    </div>
  );
}
