import { useMemo } from 'react';
import {
  AlertTriangle,
  CalendarPlus,
  RefreshCw,
  ShieldAlert,
  SlidersHorizontal,
} from 'lucide-react';
import type { OfficialPortalCode, TaxRegime } from '@contabcore/shared';
import type { AuthUserProfile } from '@contabcore/shared/contracts/api';
import { getMutationGuardProps } from '../../services/contingency-guard';
import type { OperationsBridgeApi } from '../../services/operations-bridge';
import { formatPeriodYmLabel } from '../../services/ui-labels';
import { CampaignSelectorHeader } from './CampaignSelectorHeader';
import { ClientCampaignMatrix } from './ClientCampaignMatrix';
import { CreateCampaignModal } from './CreateCampaignModal';
import { LinkEvidencePopover } from './LinkEvidencePopover';
import { SunatScheduleEditorModal } from './SunatScheduleEditorModal';
import { useCampaignsBoardController } from './useCampaignsBoardController';

export interface CampaignsBoardCoordinatorProps {
  currentUser: AuthUserProfile;
  isContingencyOffline: boolean;
  operationsBridge?: OperationsBridgeApi;
  initialPeriodYm?: string;
  onLaunchClientPortal?: (
    client: {
      id: string;
      ruc: string | null;
      razonSocial: string;
      ultimoDigito?: number | null;
      regimen: TaxRegime;
    },
    portalCode?: OfficialPortalCode,
  ) => void;
}

/** Coordinador de Pantalla 5: Tablero de Campanas, Semaforo Daltonico y Cronograma Anual SUNAT. */
export function CampaignsBoardCoordinator({
  currentUser,
  isContingencyOffline,
  operationsBridge,
  initialPeriodYm,
  onLaunchClientPortal,
}: CampaignsBoardCoordinatorProps) {
  const c = useCampaignsBoardController({
    currentUser,
    providedBridge: operationsBridge,
    initialPeriodYm,
  });

  const availableResponsibles = useMemo(() => {
    const ids = new Set<string>();
    for (const it of c.items) if (it.assignedUserId) ids.add(it.assignedUserId);
    return Array.from(ids).map((id) => ({ id, label: id }));
  }, [c.items]);

  if (currentUser.role === 'TECH_SUPPORT') {
    return (
      <section
        data-testid="campaigns-access-denied"
        className="flex flex-1 flex-col items-center justify-center rounded-xl border border-red-300 bg-red-50/70 p-8 text-center"
      >
        <ShieldAlert className="mb-3 h-9 w-9 text-red-700" strokeWidth={1.75} />
        <h2 className="text-sm font-bold text-red-900">Acceso Restringido a Campañas SUNAT</h2>
        <p className="mt-1 max-w-md text-xs text-red-800">
          El rol Soporte Técnico no tiene acceso al módulo operativo de campañas ni vencimientos.
        </p>
      </section>
    );
  }

  const guardBtn = getMutationGuardProps(isContingencyOffline);
  const ready = (id: string) => !c.occlusion || c.occlusion.isOverlayReady(id);

  return (
    <div data-testid="campaigns-board-screen" className="space-y-4 pb-8">
      <CampaignSelectorHeader
        periodYm={c.periodYm}
        campaigns={c.campaigns}
        selectedCampaignId={c.selectedCampaignId}
        activeSummary={c.summary}
        userRole={currentUser.role}
        isContingencyOffline={isContingencyOffline}
        onChangePeriod={c.setPeriodYm}
        onSelectCampaign={(id) => void c.selectCampaign(id)}
        onOpenCreateCampaign={c.openCreateModal}
        onOpenScheduleEditor={c.openScheduleModal}
      />

      {c.errorMessage && (
        <div
          role="alert"
          data-testid="campaigns-error-banner"
          className="flex items-center justify-between rounded-xl border border-red-300 bg-red-50 px-4 py-3 text-xs text-red-900"
        >
          <span className="inline-flex items-center gap-2 font-medium">
            <AlertTriangle className="h-4 w-4 shrink-0" strokeWidth={1.75} />
            {c.errorMessage}
          </span>
          <button
            type="button"
            onClick={() => void c.loadPeriodData(c.periodYm, c.selectedCampaignId)}
            className="inline-flex items-center gap-1 rounded border border-red-300 bg-white px-3 py-1 font-semibold text-red-800 hover:bg-red-100"
          >
            <RefreshCw className="h-3.5 w-3.5" strokeWidth={1.75} />
            <span>Reintentar</span>
          </button>
        </div>
      )}

      {!c.loading && !c.errorMessage && c.campaigns.length === 0 ? (
        <div
          data-testid="campaigns-empty-state"
          className="rounded-xl border border-slate-300 bg-white p-6 text-center md:p-8"
        >
          <CalendarPlus className="mx-auto mb-3 h-9 w-9 text-brand" strokeWidth={1.75} />
          <h2 className="text-sm font-bold text-slate-900">
            Sin campañas registradas en {formatPeriodYmLabel(c.periodYm)}
          </h2>
          <p className="mx-auto mt-1 max-w-lg text-xs text-slate-600">
            {c.isAdmin
              ? 'Siga los 2 pasos en orden para inicializar este periodo contable sin duplicidades.'
              : 'El Contador Principal o Gerencia aún no ha generado campañas para este periodo.'}
          </p>
          {c.isAdmin && (
            <div className="mx-auto mt-5 grid max-w-3xl grid-cols-1 gap-4 text-left md:grid-cols-2">
              <div className="flex flex-col justify-between rounded-xl border border-slate-200 bg-slate-50/70 p-4">
                <div>
                  <span className="inline-block rounded-full bg-slate-200 px-2 py-0.5 text-[10px] font-bold uppercase text-slate-700">
                    Paso 1
                  </span>
                  <h3 className="mt-2 text-xs font-bold text-slate-900">
                    Cargar o revisar Cronograma SUNAT {c.periodYm.slice(0, 4)}
                  </h3>
                  <p className="mt-1 text-[11px] text-slate-600">
                    {c.yearScheduleCount !== null
                      ? c.yearScheduleCount > 0
                        ? `Hay ${c.yearScheduleCount} fecha(s) registradas para ${c.periodYm.slice(0, 4)}.`
                        : `Aún no hay fechas SUNAT cargadas para ${c.periodYm.slice(0, 4)}.`
                      : 'Verifique o importe las fechas oficiales de vencimiento por dígito 0–9.'}
                  </p>
                </div>
                <button
                  type="button"
                  data-testid="campaigns-empty-step1-schedule-btn"
                  disabled={guardBtn.disabled}
                  title={guardBtn.title}
                  onClick={c.openScheduleModal}
                  className="mt-4 inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-100 disabled:opacity-50"
                >
                  <SlidersHorizontal className="h-4 w-4" strokeWidth={1.75} />
                  <span>Cargar o revisar Cronograma SUNAT</span>
                </button>
              </div>
              <div className="flex flex-col justify-between rounded-xl border border-brand/25 bg-slate-50/70 p-4">
                <div>
                  <span className="inline-block rounded-full bg-brand/15 px-2 py-0.5 text-[10px] font-bold uppercase text-brand">
                    Paso 2
                  </span>
                  <h3 className="mt-2 text-xs font-bold text-slate-900">
                    Generar Campaña de {formatPeriodYmLabel(c.periodYm)}
                  </h3>
                  <p className="mt-1 text-[11px] text-slate-600">
                    Construye el tablero mensual por dígito 0–9 con las empresas activas del
                    estudio.
                  </p>
                </div>
                <button
                  type="button"
                  data-testid="campaigns-empty-step2-create-btn"
                  disabled={guardBtn.disabled}
                  title={guardBtn.title}
                  onClick={c.openCreateModal}
                  className="mt-4 inline-flex items-center justify-center gap-1.5 rounded-lg bg-brand px-3.5 py-2 text-xs font-semibold text-white hover:bg-brand-hover disabled:opacity-50"
                >
                  <CalendarPlus className="h-4 w-4" strokeWidth={1.75} />
                  <span>Generar Campaña del Mes</span>
                </button>
              </div>
            </div>
          )}
        </div>
      ) : (
        <ClientCampaignMatrix
          items={c.items}
          loading={c.loading || c.loadingItems}
          userRole={currentUser.role}
          isContingencyOffline={isContingencyOffline}
          semaphoreFilter={c.semaphoreFilter}
          digitFilter={c.digitFilter}
          responsibleFilter={c.responsibleFilter}
          searchFilter={c.searchFilter}
          availableResponsibles={availableResponsibles}
          onChangeSemaphoreFilter={c.setSemaphoreFilter}
          onChangeDigitFilter={c.setDigitFilter}
          onChangeResponsibleFilter={c.setResponsibleFilter}
          onChangeSearchFilter={c.setSearchFilter}
          onOpenLinkEvidence={c.openLinkPopover}
          onLaunchPortal={
            onLaunchClientPortal
              ? (it) =>
                  onLaunchClientPortal({
                    id: it.clientId,
                    ruc: it.ruc,
                    razonSocial: it.razonSocial,
                    ultimoDigito: it.ultimoDigito,
                    regimen: it.regimen,
                  })
              : undefined
          }
        />
      )}

      {Boolean(c.linkingItem) && ready('campaign-link-evidence') && c.linkingItem && (
        <LinkEvidencePopover
          item={c.linkingItem}
          periodYm={c.periodYm}
          userRole={currentUser.role}
          downloads={c.downloads}
          loadingDownloads={c.loadingDownloads}
          saving={c.savingEvidence}
          errorMessage={c.evidenceError}
          isContingencyOffline={isContingencyOffline}
          onConfirmLink={(payload) => void c.confirmEvidence(payload)}
          onMarkNoAplica={(note) => void c.markNoAplica(note)}
          onClose={c.closeLinkPopover}
        />
      )}

      {c.isAdmin && c.scheduleOpen && ready('sunat-schedule-editor') && (
        <SunatScheduleEditorModal
          fiscalYear={c.scheduleYear}
          scheduleType={c.scheduleType}
          schedules={c.schedules}
          loading={c.loadingSchedules}
          saving={c.savingSchedules}
          errorMessage={c.scheduleError}
          isContingencyOffline={isContingencyOffline}
          onChangeYearAndType={(fy, st) => {
            c.setScheduleYear(fy);
            c.setScheduleType(st);
            void c.fetchSchedules(fy, st);
          }}
          onSaveBulk={c.saveSchedulesBulk}
          onImportCsv={c.importSchedulesCsv}
          onClose={c.closeScheduleModal}
        />
      )}

      {c.isAdmin && c.createOpen && ready('campaign-create-modal') && (
        <CreateCampaignModal
          periodYm={c.periodYm}
          busy={c.creatingCampaign}
          universePreview={c.universePreview}
          loadingUniversePreview={c.loadingUniversePreview}
          onChangeCampaignType={(t) => void c.loadUniversePreview(t)}
          onConfirm={(input) => c.createCampaignConfirm(input)}
          onCancel={c.closeCreateModal}
        />
      )}
    </div>
  );
}
