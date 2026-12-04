import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  getLimaDateParts,
  type CampaignDto,
  type CampaignItemDto,
  type CampaignType,
  type SemaphoreStatus,
  type SemaphoreSummaryDto,
  type SunatScheduleDto,
  type SunatScheduleType,
  type UpsertSunatScheduleEntry,
} from '@contabcore/shared';
import type { AuthUserProfile } from '@contabcore/shared/contracts/api';
import { pushToast } from '../../hooks/useToastStore';
import { useWorkspaceStore } from '../../hooks/useWorkspaceStore';
import {
  createOperationsBridge,
  type CampaignUniversePreviewDto,
  type ClientDownloadListItemDto,
  type OperationsBridgeApi,
} from '../../services/operations-bridge';
import { useOptionalOverlayOcclusion } from '../shell/OverlayOcclusionProvider';
import {
  computeLocalCampaignUniversePreview,
  formatScheduleError,
  summarizeCampaignItems,
} from './campaigns-helpers';

/** Hook controlador de estado y acciones REST de Pantalla 5 (Campanas y Cronograma SUNAT). */
export function useCampaignsBoardController(opts: {
  currentUser: AuthUserProfile;
  providedBridge?: OperationsBridgeApi;
  initialPeriodYm?: string;
}) {
  const { currentUser, providedBridge, initialPeriodYm } = opts;
  const occlusion = useOptionalOverlayOcclusion();
  const bridge = useMemo(() => providedBridge ?? createOperationsBridge(), [providedBridge]);
  const isAdmin = currentUser.role === 'SUPERADMIN' || currentUser.role === 'OPERATIONAL_ADMIN';
  const defaultPeriod = useMemo(
    () => initialPeriodYm ?? getLimaDateParts(new Date()).periodYm,
    [initialPeriodYm],
  );

  const [periodYm, setPeriodYm] = useState(defaultPeriod);
  const [campaigns, setCampaigns] = useState<CampaignDto[]>([]);
  const [selectedCampaignId, setSelectedCampaignId] = useState<string | null>(null);
  const [items, setItems] = useState<CampaignItemDto[]>([]);
  const [summary, setSummary] = useState<SemaphoreSummaryDto | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadingItems, setLoadingItems] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [semaphoreFilter, setSemaphoreFilter] = useState<SemaphoreStatus | 'ALL'>('ALL');
  const [digitFilter, setDigitFilter] = useState<number | 'ALL'>('ALL');
  const [responsibleFilter, setResponsibleFilter] = useState('ALL');
  const [searchFilter, setSearchFilter] = useState('');

  const [linkingItem, setLinkingItem] = useState<CampaignItemDto | null>(null);
  const [downloads, setDownloads] = useState<ClientDownloadListItemDto[]>([]);
  const [loadingDownloads, setLoadingDownloads] = useState(false);
  const [savingEvidence, setSavingEvidence] = useState(false);
  const [evidenceError, setEvidenceError] = useState<string | null>(null);

  const [createOpen, setCreateOpen] = useState(false);
  const [creatingCampaign, setCreatingCampaign] = useState(false);
  const [universePreview, setUniversePreview] = useState<CampaignUniversePreviewDto | null>(null);
  const [loadingUniversePreview, setLoadingUniversePreview] = useState(false);
  const [yearScheduleCount, setYearScheduleCount] = useState<number | null>(null);
  const [scheduleOpen, setScheduleOpen] = useState(false);
  const [scheduleYear, setScheduleYear] = useState(Number(defaultPeriod.slice(0, 4)) || 2026);
  const [scheduleType, setScheduleType] = useState<SunatScheduleType>('GENERAL');
  const [schedules, setSchedules] = useState<SunatScheduleDto[]>([]);
  const [loadingSchedules, setLoadingSchedules] = useState(false);
  const [savingSchedules, setSavingSchedules] = useState(false);
  const [scheduleError, setScheduleError] = useState<string | null>(null);

  const releaseRef = useRef(occlusion?.releaseOcclusion);
  useEffect(() => {
    releaseRef.current = occlusion?.releaseOcclusion;
  }, [occlusion]);
  useEffect(() => {
    return () => {
      void releaseRef.current?.('campaign-link-evidence');
      void releaseRef.current?.('campaign-create-modal');
      void releaseRef.current?.('sunat-schedule-editor');
    };
  }, []);

  const loadPeriodData = useCallback(
    async (targetPeriod: string, preferredId?: string | null) => {
      if (currentUser.role === 'TECH_SUPPORT') return;
      setLoading(true);
      setErrorMessage(null);
      try {
        const list = await bridge.listCampaigns({ periodYm: targetPeriod });
        setCampaigns(list);
        const nextId =
          preferredId && list.some((c) => c.id === preferredId)
            ? preferredId
            : (list[0]?.id ?? null);
        setSelectedCampaignId(nextId);
        if (nextId) {
          setLoadingItems(true);
          const matrix = await bridge.getCampaignItems(nextId);
          setItems(matrix.items);
          setSummary(matrix.summary);
          setYearScheduleCount(null);
        } else {
          setItems([]);
          setSummary(null);
          if (isAdmin) {
            const fy = Number(targetPeriod.slice(0, 4)) || 2026;
            void bridge
              .getSchedulesByYear(fy)
              .then((rows) => setYearScheduleCount(rows.length))
              .catch(() => setYearScheduleCount(null));
          }
        }
      } catch (err) {
        setErrorMessage(err instanceof Error ? err.message : 'Error cargando campañas.');
      } finally {
        setLoading(false);
        setLoadingItems(false);
      }
    },
    [bridge, currentUser.role, isAdmin],
  );

  useEffect(() => {
    void loadPeriodData(periodYm);
  }, [loadPeriodData, periodYm]);

  const selectCampaign = async (id: string) => {
    setSelectedCampaignId(id);
    setLoadingItems(true);
    setErrorMessage(null);
    try {
      const matrix = await bridge.getCampaignItems(id);
      setItems(matrix.items);
      setSummary(matrix.summary);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Error cargando matriz.');
    } finally {
      setLoadingItems(false);
    }
  };

  const closeLinkPopover = useCallback(() => {
    setLinkingItem(null);
    setEvidenceError(null);
    void occlusion?.releaseOcclusion('campaign-link-evidence');
  }, [occlusion]);

  const openLinkPopover = (item: CampaignItemDto) => {
    setLinkingItem(item);
    setEvidenceError(null);
    setDownloads([]);
    setLoadingDownloads(true);
    void occlusion?.acquireOcclusion({
      id: 'campaign-link-evidence',
      reason: 'campaign-link-evidence',
      closeOnEsc: true,
      onEscClose: closeLinkPopover,
    });
    void bridge
      .listClientDownloads(item.clientId, { periodYm })
      .then((list) => setDownloads(list))
      .catch(() => setDownloads([]))
      .finally(() => setLoadingDownloads(false));
  };

  const applyUpdatedItem = (updated: CampaignItemDto) => {
    const nextItems = items.map((it) => (it.id === updated.id ? updated : it));
    const nextSum = summarizeCampaignItems(nextItems);
    setItems(nextItems);
    setSummary(nextSum);
    setCampaigns((prev) =>
      prev.map((c) => (c.id === selectedCampaignId ? { ...c, summary: nextSum } : c)),
    );
  };

  const confirmEvidence = async (input: {
    downloadId?: string;
    orderNumber?: string;
    note?: string;
  }) => {
    if (!selectedCampaignId || !linkingItem) return;
    setSavingEvidence(true);
    setEvidenceError(null);
    try {
      const updated = await bridge.linkCampaignEvidence({
        campaignId: selectedCampaignId,
        itemId: linkingItem.id,
        ...input,
      });
      applyUpdatedItem(updated);
      closeLinkPopover();
    } catch (err) {
      setEvidenceError(err instanceof Error ? err.message : 'Error vinculando constancia.');
    } finally {
      setSavingEvidence(false);
    }
  };

  const markNoAplica = async (note?: string) => {
    if (!selectedCampaignId || !linkingItem || !isAdmin) return;
    setSavingEvidence(true);
    setEvidenceError(null);
    try {
      const updated = await bridge.updateCampaignItemStatus({
        campaignId: selectedCampaignId,
        itemId: linkingItem.id,
        status: 'NO_APLICA',
        ...(note ? { note } : {}),
      });
      applyUpdatedItem(updated);
      closeLinkPopover();
    } catch (err) {
      setEvidenceError(err instanceof Error ? err.message : 'Error actualizando estado.');
    } finally {
      setSavingEvidence(false);
    }
  };

  const loadUniversePreview = useCallback(
    async (campaignType: CampaignType) => {
      setLoadingUniversePreview(true);
      try {
        const storeClients = useWorkspaceStore.getState().clients;
        if (bridge.getCampaignUniversePreview) {
          const remote = await bridge.getCampaignUniversePreview(campaignType);
          if (remote.totalActiveClients > 0 || storeClients.length === 0) {
            setUniversePreview(remote);
            return;
          }
        }
        setUniversePreview(computeLocalCampaignUniversePreview(storeClients, campaignType));
      } catch {
        setUniversePreview(
          computeLocalCampaignUniversePreview(useWorkspaceStore.getState().clients, campaignType),
        );
      } finally {
        setLoadingUniversePreview(false);
      }
    },
    [bridge],
  );

  const closeCreateModal = useCallback(() => {
    setCreateOpen(false);
    void occlusion?.releaseOcclusion('campaign-create-modal');
  }, [occlusion]);

  const openCreateModal = () => {
    if (!isAdmin) return;
    setCreateOpen(true);
    void occlusion?.acquireOcclusion({
      id: 'campaign-create-modal',
      reason: 'campaign-create-modal',
      closeOnEsc: true,
      onEscClose: closeCreateModal,
    });
    void loadUniversePreview('PDT_621_SIRE');
  };

  const createCampaignConfirm = async (input: {
    name: string;
    campaignType: CampaignType;
    periodYm: string;
    scheduleType: SunatScheduleType;
  }): Promise<boolean> => {
    setCreatingCampaign(true);
    setErrorMessage(null);
    try {
      const created = await bridge.createCampaign(input);
      setCampaigns((prev) => [created.campaign, ...prev]);
      setSelectedCampaignId(created.campaign.id);
      setItems(created.items);
      setSummary(created.summary);
      closeCreateModal();
      pushToast({
        tone: 'success',
        title: 'Campaña generada',
        description: created.campaign.name,
      });
      return true;
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Error creando campaña.');
      return false;
    } finally {
      setCreatingCampaign(false);
    }
  };

  const fetchSchedules = useCallback(
    async (fy: number, st: SunatScheduleType) => {
      setLoadingSchedules(true);
      setScheduleError(null);
      try {
        setSchedules(await bridge.getSchedulesByYear(fy, { scheduleType: st }));
      } catch (err) {
        setScheduleError(err instanceof Error ? err.message : 'Error cargando cronograma.');
      } finally {
        setLoadingSchedules(false);
      }
    },
    [bridge],
  );

  const closeScheduleModal = useCallback(() => {
    setScheduleOpen(false);
    setScheduleError(null);
    void occlusion?.releaseOcclusion('sunat-schedule-editor');
  }, [occlusion]);

  const openScheduleModal = () => {
    if (!isAdmin) return;
    const fy = Number(periodYm.slice(0, 4)) || 2026;
    setScheduleYear(fy);
    setScheduleOpen(true);
    void occlusion?.acquireOcclusion({
      id: 'sunat-schedule-editor',
      reason: 'sunat-schedule-editor',
      closeOnEsc: true,
      onEscClose: closeScheduleModal,
    });
    void fetchSchedules(fy, scheduleType);
  };

  const saveSchedulesBulk = async (entries: UpsertSunatScheduleEntry[]) => {
    setSavingSchedules(true);
    setScheduleError(null);
    try {
      const res = await bridge.saveSchedulesBulk(scheduleYear, entries);
      setSchedules(res.items);
      if (scheduleYear === (Number(periodYm.slice(0, 4)) || 2026)) {
        setYearScheduleCount((prev) => Math.max(prev ?? 0, res.items.length));
      }
    } catch (err) {
      setScheduleError(formatScheduleError(err, 'Error guardando cronograma.'));
      throw err;
    } finally {
      setSavingSchedules(false);
    }
  };

  const importSchedulesCsv = async (fy: number, csvText: string) => {
    setSavingSchedules(true);
    setScheduleError(null);
    try {
      const res = await bridge.importSchedulesCsv(fy, csvText);
      setSchedules(res.items);
      if (fy === (Number(periodYm.slice(0, 4)) || 2026)) {
        setYearScheduleCount((prev) => Math.max(prev ?? 0, res.items.length));
      }
    } catch (err) {
      setScheduleError(formatScheduleError(err, 'Error importando CSV.'));
      throw err;
    } finally {
      setSavingSchedules(false);
    }
  };

  return {
    occlusion,
    isAdmin,
    periodYm,
    setPeriodYm,
    campaigns,
    selectedCampaignId,
    items,
    summary,
    loading,
    loadingItems,
    errorMessage,
    semaphoreFilter,
    setSemaphoreFilter,
    digitFilter,
    setDigitFilter,
    responsibleFilter,
    setResponsibleFilter,
    searchFilter,
    setSearchFilter,
    linkingItem,
    downloads,
    loadingDownloads,
    savingEvidence,
    evidenceError,
    createOpen,
    creatingCampaign,
    universePreview,
    loadingUniversePreview,
    yearScheduleCount,
    scheduleOpen,
    scheduleYear,
    setScheduleYear,
    scheduleType,
    setScheduleType,
    schedules,
    loadingSchedules,
    savingSchedules,
    scheduleError,
    loadPeriodData,
    selectCampaign,
    openLinkPopover,
    closeLinkPopover,
    confirmEvidence,
    markNoAplica,
    openCreateModal,
    closeCreateModal,
    loadUniversePreview,
    createCampaignConfirm,
    fetchSchedules,
    openScheduleModal,
    closeScheduleModal,
    saveSchedulesBulk,
    importSchedulesCsv,
  };
}
