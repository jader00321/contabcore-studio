import {
  AlertTriangle,
  CheckCircle2,
  Megaphone,
  RefreshCw,
  ShieldAlert,
  Users,
} from 'lucide-react';
import type { AuthUserProfile } from '@contabcore/shared/contracts/api';
import { useWorkspaceStore } from '../../hooks/useWorkspaceStore';
import { getMutationGuardProps } from '../../services/contingency-guard';
import type { HierarchyBridgeApi } from '../../services/hierarchy-bridge';
import { formatPeruDateTime } from '../../services/ui-labels';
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
        <h2 className="text-sm font-bold text-red-900">Acceso Restringido al Centro Jerárquico</h2>
        <p className="mt-1 max-w-md text-xs text-red-800">
          El rol Soporte Técnico opera exclusivamente la Consola de Mantenimiento Técnico.
        </p>
      </section>
    );
  }

  const guard = getMutationGuardProps(isContingencyOffline);
  const ready = (id: string) => !c.occlusion || c.occlusion.isOverlayReady(id);

  return (
    <div data-testid="hierarchy-hub-screen" className="space-y-4 pb-8">
      <p
        data-testid="hierarchy-flow-guide"
        className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-700"
      >
        Flujo operativo: Trabajador reporta → Contador Principal revisa/escala → Jefe decide y emite
        Órdenes Directas.
      </p>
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
                    ? 'border-brand bg-brand text-white'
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
                  ? 'border-brand bg-brand text-white'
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
                    ? 'border-brand bg-brand text-white'
                    : 'border-slate-300 bg-slate-50 text-slate-800'
                }`}
              >
                Órdenes Emitidas ({c.orders.length})
              </button>
            ) : (
              <button
                type="button"
                role="tab"
                aria-selected={c.activeTab === 'my-orders'}
                onClick={() => c.setActiveTab('my-orders')}
                className={`rounded-lg border px-3 py-1.5 font-semibold ${
                  c.activeTab === 'my-orders'
                    ? 'border-brand bg-brand text-white'
                    : 'border-slate-300 bg-slate-50 text-slate-800'
                }`}
              >
                Mis Órdenes del Jefe ({c.orders.length})
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {c.isBoss && (
              <button
                type="button"
                data-testid="hierarchy-boss-emit-order-btn"
                disabled={guard.disabled}
                title={guard.title}
                onClick={c.openEmit}
                className="cc-btn-press inline-flex items-center gap-1.5 rounded-lg bg-brand px-3 py-1.5 font-semibold text-white hover:bg-brand-hover disabled:opacity-50"
              >
                <Megaphone className="h-3.5 w-3.5" strokeWidth={1.75} />
                <span>Emitir Orden Directa</span>
              </button>
            )}
            <button
              type="button"
              data-testid="hierarchy-open-bulk-assign-btn"
              disabled={guard.disabled}
              title={guard.title}
              onClick={c.openBulk}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-slate-50 px-3 py-1.5 font-semibold text-slate-800 hover:bg-slate-100 disabled:opacity-50"
            >
              <Users className="h-3.5 w-3.5 text-brand" strokeWidth={1.75} />
              <span>Asignación Masiva de Carteras</span>
            </button>
          </div>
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
        <section className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2.5">
            <h2 className="text-sm font-bold text-slate-900">Órdenes Directas Emitidas</h2>
            <button
              type="button"
              data-testid="hierarchy-orders-emit-btn"
              disabled={guard.disabled}
              title={guard.title}
              onClick={c.openEmit}
              className="cc-btn-press inline-flex items-center gap-1.5 rounded-lg bg-brand px-3 py-1.5 font-semibold text-white hover:bg-brand-hover disabled:opacity-50"
            >
              <Megaphone className="h-3.5 w-3.5" strokeWidth={1.75} />
              <span>+ Emitir Nueva Orden Directa</span>
            </button>
          </div>
          {c.orders.length === 0 ? (
            <div
              data-testid="hierarchy-orders-empty-state"
              className="rounded-lg border border-dashed border-slate-200 bg-slate-50 p-6 text-center"
            >
              <p className="font-semibold text-slate-800">
                Aún no ha emitido órdenes directas al equipo.
              </p>
              <p className="mt-1 text-slate-600">
                Use el botón superior &quot;+ Emitir Nueva Orden Directa&quot; para asignar tareas
                prioritarias con plazo en hora Perú.
              </p>
            </div>
          ) : (
            c.orders.map((o) => {
              const pri = ORDER_PRIORITY_STYLE[o.priority];
              return (
                <div
                  key={o.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 p-3"
                >
                  <div className="space-y-0.5">
                    <div>
                      <span
                        style={{ color: pri.text, backgroundColor: pri.bg }}
                        className="mr-2 rounded px-1.5 py-0.5 text-[10px] font-bold"
                      >
                        {pri.label}
                      </span>
                      <strong>{o.title}</strong> · Para: {o.assigneeFullName}
                      {o.clientRazonSocial ? ` · ${o.clientRazonSocial}` : ''}
                    </div>
                    {o.dueAt && (
                      <p className="text-[11px] text-slate-600">
                        Vencimiento: {formatPeruDateTime(o.dueAt)}
                      </p>
                    )}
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
          currentUserId={currentUser.id}
          busy={c.busyKey === 'emit-order'}
          isContingencyOffline={isContingencyOffline}
          onConfirm={c.confirmEmitOrder}
          onCancel={c.closeEmit}
        />
      )}
    </div>
  );
}
