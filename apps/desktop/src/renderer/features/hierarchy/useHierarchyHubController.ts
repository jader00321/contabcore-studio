import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  CompleteDirectOrderRequest,
  CreateDirectOrderRequest,
  CreateFindingRequest,
  DirectOrderDto,
  ExecutiveReportDto,
  FindingDetailDto,
  ResolveFindingRequest,
} from '@contabcore/shared';
import type { AuthUserProfile, TempPassSummary } from '@contabcore/shared/contracts/api';
import { pushToast } from '../../hooks/useToastStore';
import {
  createHierarchyBridge,
  EMPTY_EXECUTIVE_REPORT,
  type AssignPortfolioBulkInput,
  type HierarchyBridgeApi,
  type HierarchyUserSummaryDto,
  type ResolveTempPassInput,
} from '../../services/hierarchy-bridge';
import { useOptionalOverlayOcclusion } from '../shell/OverlayOcclusionProvider';
import { isTempPassConflictError } from './hierarchy-helpers';

/** Hook controlador de estado, modales protegidos y acciones REST del Centro Jerarquico. */
export function useHierarchyHubController(opts: {
  currentUser: AuthUserProfile;
  providedBridge?: HierarchyBridgeApi;
}) {
  const { currentUser, providedBridge } = opts;
  const occlusion = useOptionalOverlayOcclusion();
  const bridge = useMemo(() => providedBridge ?? createHierarchyBridge(), [providedBridge]);
  const isBoss = currentUser.role === 'SUPERADMIN';
  const isCpa = currentUser.role === 'OPERATIONAL_ADMIN';
  const isManager = isBoss || isCpa;

  const [activeTab, setActiveTab] = useState<'executive' | 'triage' | 'orders' | 'my-orders'>(
    isBoss ? 'executive' : isCpa ? 'triage' : 'my-orders',
  );
  const [loading, setLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [statusBanner, setStatusBanner] = useState<string | null>(null);
  const [passConflict, setPassConflict] = useState<string | null>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);

  const [passes, setPasses] = useState<TempPassSummary[]>([]);
  const [findings, setFindings] = useState<FindingDetailDto[]>([]);
  const [orders, setOrders] = useState<DirectOrderDto[]>([]);
  const [report, setReport] = useState<ExecutiveReportDto>(EMPTY_EXECUTIVE_REPORT);
  const [teamUsers, setTeamUsers] = useState<HierarchyUserSummaryDto[]>([]);

  const [bulkOpen, setBulkOpen] = useState(false);
  const [emitOpen, setEmitOpen] = useState(false);

  const releaseRef = useRef(occlusion?.releaseOcclusion);
  useEffect(() => {
    releaseRef.current = occlusion?.releaseOcclusion;
  }, [occlusion]);
  useEffect(() => {
    return () => {
      void releaseRef.current?.('hierarchy-bulk-assign');
      void releaseRef.current?.('hierarchy-emit-order');
    };
  }, []);

  const loadAll = useCallback(async () => {
    if (currentUser.role === 'TECH_SUPPORT') return;
    setLoading(true);
    setErrorMessage(null);
    try {
      const [passList, findingList, orderList] = await Promise.all([
        bridge.listTempPasses(),
        bridge.listFindings(),
        bridge.listDirectOrders(),
      ]);
      setPasses(passList);
      setFindings(findingList);
      setOrders(orderList);
      if (isManager) {
        const [execRep, users] = await Promise.all([
          bridge.getExecutiveReport(),
          bridge.listTeamUsers().catch(() => []),
        ]);
        setReport(execRep);
        setTeamUsers(users);
      }
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Error cargando centro jerárquico.');
    } finally {
      setLoading(false);
    }
  }, [bridge, currentUser.role, isManager]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const resolvePass = async (input: ResolveTempPassInput) => {
    setBusyKey(input.passId);
    setPassConflict(null);
    try {
      const updated = await bridge.resolveTempPass(input);
      setPasses((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
    } catch (err) {
      if (isTempPassConflictError(err)) {
        setPassConflict('Pase ya gestionado');
        void loadAll();
      } else {
        setErrorMessage(err instanceof Error ? err.message : 'Error resolviendo pase.');
      }
    } finally {
      setBusyKey(null);
    }
  };

  const revokePass = async (passId: string) => {
    setBusyKey(passId);
    setPassConflict(null);
    try {
      const updated = await bridge.revokeTempPass(passId);
      setPasses((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
    } catch (err) {
      if (isTempPassConflictError(err)) {
        setPassConflict('Pase ya gestionado');
        void loadAll();
      } else {
        setErrorMessage(err instanceof Error ? err.message : 'Error revocando pase.');
      }
    } finally {
      setBusyKey(null);
    }
  };

  const createFinding = async (input: CreateFindingRequest) => {
    setBusyKey('create-finding');
    try {
      const created = await bridge.createFinding(input);
      setFindings((prev) => [created, ...prev]);
    } finally {
      setBusyKey(null);
    }
  };

  const requestClarification = async (id: string, comment: string) => {
    setBusyKey(id);
    try {
      const up = await bridge.triageFinding(id, { action: 'REQUEST_CLARIFICATION', comment });
      setFindings((prev) => prev.map((f) => (f.id === up.id ? up : f)));
    } finally {
      setBusyKey(null);
    }
  };

  const resolveFindingHere = async (id: string, summary: string) => {
    setBusyKey(id);
    try {
      const up = await bridge.triageFinding(id, { action: 'RESOLVE', resolutionSummary: summary });
      setFindings((prev) => prev.map((f) => (f.id === up.id ? up : f)));
    } finally {
      setBusyKey(null);
    }
  };

  const escalateFinding = async (id: string, note: string) => {
    setBusyKey(id);
    try {
      const up = await bridge.escalateFindingToBoss(id, note);
      setFindings((prev) => prev.map((f) => (f.id === up.id ? up : f)));
    } finally {
      setBusyKey(null);
    }
  };

  const decideFinding = async (id: string, input: ResolveFindingRequest) => {
    setBusyKey(id);
    try {
      const up = await bridge.decideEscalatedFinding(id, input);
      setFindings((prev) => prev.map((f) => (f.id === up.id ? up : f)));
    } finally {
      setBusyKey(null);
    }
  };

  const ackOrder = async (orderId: string) => {
    setBusyKey(`ack-${orderId}`);
    try {
      const up = await bridge.acknowledgeDirectOrder(orderId, false);
      setOrders((prev) => prev.map((o) => (o.id === up.id ? up : o)));
    } finally {
      setBusyKey(null);
    }
  };

  const completeOrder = async (orderId: string, input: CompleteDirectOrderRequest) => {
    setBusyKey(`complete-${orderId}`);
    try {
      const up = await bridge.completeDirectOrder(orderId, input);
      setOrders((prev) => prev.map((o) => (o.id === up.id ? up : o)));
    } finally {
      setBusyKey(null);
    }
  };

  const closeBulk = useCallback(() => {
    setBulkOpen(false);
    void occlusion?.releaseOcclusion('hierarchy-bulk-assign');
  }, [occlusion]);

  const openBulk = () => {
    if (!isManager) return;
    setBulkOpen(true);
    void occlusion?.acquireOcclusion({
      id: 'hierarchy-bulk-assign',
      reason: 'hierarchy-bulk-assign',
      closeOnEsc: true,
      onEscClose: closeBulk,
    });
  };

  const confirmBulkAssign = async (input: AssignPortfolioBulkInput) => {
    setBusyKey('bulk-assign');
    try {
      const res = await bridge.assignClientsBulk(input);
      setStatusBanner(`Asignadas ${res.assignedCount} empresa(s) correctamente.`);
      closeBulk();
    } finally {
      setBusyKey(null);
    }
  };

  const closeEmit = useCallback(() => {
    setEmitOpen(false);
    void occlusion?.releaseOcclusion('hierarchy-emit-order');
  }, [occlusion]);

  const openEmit = () => {
    if (!isBoss) return;
    setEmitOpen(true);
    void occlusion?.acquireOcclusion({
      id: 'hierarchy-emit-order',
      reason: 'hierarchy-emit-order',
      closeOnEsc: true,
      onEscClose: closeEmit,
    });
  };

  const confirmEmitOrder = async (input: CreateDirectOrderRequest) => {
    setBusyKey('emit-order');
    try {
      const created = await bridge.issueDirectOrder(input);
      setOrders((prev) => [created, ...prev]);
      setStatusBanner(`Orden directa "${created.title}" emitida.`);
      closeEmit();
      pushToast({
        tone: 'success',
        title: 'Orden directa emitida',
        description: created.title,
      });
    } finally {
      setBusyKey(null);
    }
  };

  return {
    bridge,
    occlusion,
    isBoss,
    isCpa,
    isManager,
    activeTab,
    setActiveTab,
    loading,
    errorMessage,
    statusBanner,
    passConflict,
    setPassConflict,
    busyKey,
    passes,
    findings,
    orders,
    report,
    teamUsers,
    bulkOpen,
    emitOpen,
    loadAll,
    resolvePass,
    revokePass,
    createFinding,
    requestClarification,
    resolveFindingHere,
    escalateFinding,
    decideFinding,
    ackOrder,
    completeOrder,
    openBulk,
    closeBulk,
    confirmBulkAssign,
    openEmit,
    closeEmit,
    confirmEmitOrder,
  };
}
