import { useCallback, useEffect, useMemo, useState } from 'react';
import type { ClientLifecycleStatus, UserRole } from '@contabcore/shared';
import type { CreateClientRequest } from '@contabcore/shared/contracts/api';
import { mapClientRowToBoardItem } from '../../hooks/useWorkspaceLoader';
import { pushToast } from '../../hooks/useToastStore';
import {
  deriveUltimoDigito,
  useWorkspaceStore,
  type BoardClientItem,
  type BoardTabId,
} from '../../hooks/useWorkspaceStore';
import { createDesktopBridge, type DesktopBridge } from '../../services/desktop-bridge';
import { formatUiErrorMessage } from '../../services/error-messages';
import type { OperationsBridgeApi } from '../../services/operations-bridge';
import type { CreateClientExtras } from './create-client-helpers';
import type { AssignableUserOption } from './DynamicTableBulkBar';

/** Formatea errores de creacion de contribuyente incluyendo duplicidad 409 de RUC. */
export function formatCreateClientError(err: unknown): string {
  const code = (err as { code?: string; status?: number } | undefined)?.code;
  const status = (err as { status?: number } | undefined)?.status;
  const msg = err instanceof Error ? err.message : '';
  if (status === 409 || code === 'CLIENT_RUC_DUPLICATE' || /CLIENT_RUC_DUPLICATE/.test(msg)) {
    return 'Ya existe un contribuyente registrado con ese número de RUC.';
  }
  return msg || 'No se pudo registrar el contribuyente.';
}

/** Controla carga de cronogramas reales SUNAT, asignacion de RUC y acciones masivas de Tablero 0-9. */
export function useBoardActions(opts: {
  userRole: UserRole;
  periodYm: string;
  clients: readonly BoardClientItem[];
  bridge?: DesktopBridge;
  operationsBridge?: OperationsBridgeApi;
  onClientsMutated?: () => Promise<void> | void;
}) {
  const { userRole, periodYm, clients, bridge, operationsBridge, onClientsMutated } = opts;
  const activeBridge = useMemo(() => bridge ?? createDesktopBridge(), [bridge]);
  const isAdmin = userRole === 'SUPERADMIN' || userRole === 'OPERATIONAL_ADMIN';

  const [dueDatesByDigit, setDueDatesByDigit] = useState<Record<number, string>>({});
  const [remoteUsers, setRemoteUsers] = useState<AssignableUserOption[]>([]);
  const [remoteTags, setRemoteTags] = useState<string[]>([]);
  const [assignRucClient, setAssignRucClient] = useState<BoardClientItem | null>(null);
  const [assignRucBusy, setAssignRucBusy] = useState(false);
  const [assignRucError, setAssignRucError] = useState<string | null>(null);
  const [bulkBusy, setBulkBusy] = useState(false);
  const [bulkError, setBulkError] = useState<string | null>(null);
  const [creatingClient, setCreatingClient] = useState(false);
  const [createClientError, setCreateClientError] = useState<string | null>(null);
  const [partialVaultWarning, setPartialVaultWarning] = useState<string | null>(null);
  const clearPartialVaultWarning = useCallback(() => setPartialVaultWarning(null), []);
  const clearCreateClientError = useCallback(() => setCreateClientError(null), []);

  const submitCreateClient = useCallback(
    async (
      payload: CreateClientRequest,
      initialSol?: { usernamePlain: string | null; plaintextSecret: string },
      extras?: CreateClientExtras,
    ): Promise<BoardClientItem> => {
      setCreatingClient(true);
      setCreateClientError(null);
      setPartialVaultWarning(null);
      try {
        const created = await activeBridge.createClient(payload);
        let item = mapClientRowToBoardItem(created);
        let partialSolFailed = false;
        if (initialSol?.plaintextSecret && payload.ruc) {
          try {
            await activeBridge.saveVaultEntry({
              clientId: item.id,
              portalCode: 'SUNAT_SOL',
              label: 'SUNAT SOL',
              usernamePlain: initialSol.usernamePlain,
              plaintextSecret: initialSol.plaintextSecret,
            });
            item = {
              ...item,
              hasSunatSol: true,
              sunatSolHealth: 'SIN_VERIFICAR',
              availableVaultCodes: ['SUNAT_SOL'],
              vaultHealthStatus: 'SIN_VERIFICAR',
            };
          } catch (vaultErr) {
            partialSolFailed = true;
            const reason = formatUiErrorMessage(
              vaultErr,
              'No se pudo cifrar la credencial SOL en bóveda.',
            );
            setPartialVaultWarning(
              `Contribuyente ${item.razonSocial} registrado correctamente, pero la Clave SOL inicial no pudo guardarse (${reason}). Cárguela desde Ficha 360° -> Bóveda.`,
            );
          }
        }
        if (extras?.assignedUserId) {
          try {
            await activeBridge.assignClientsBatch?.({
              clientIds: [item.id],
              userId: extras.assignedUserId,
              replacePrimary: true,
            });
            const label =
              remoteUsers.find((u) => u.id === extras.assignedUserId)?.fullName ??
              clients.find((c) => c.assignedUserId === extras.assignedUserId)?.assignedUserName ??
              null;
            item = {
              ...item,
              assignedUserId: extras.assignedUserId,
              ...(label ? { assignedUserName: label } : {}),
            };
          } catch {
            // El contribuyente ya fue creado; su responsable puede asignarse en Ficha 360.
          }
        }
        if (extras?.initialTag) {
          try {
            const res = await activeBridge.addTagToClientsBatch?.({
              clientIds: [item.id],
              tagName: extras.initialTag,
            });
            const resolvedTag = res?.tag?.name ?? extras.initialTag.trim();
            item = {
              ...item,
              tags: item.tags.includes(resolvedTag) ? item.tags : [...item.tags, resolvedTag],
            };
            setRemoteTags((prev) => (prev.includes(resolvedTag) ? prev : [...prev, resolvedTag]));
          } catch {
            // Etiqueta opcional no bloquea el registro principal.
          }
        }
        const latest = useWorkspaceStore.getState().clients;
        if (!latest.some((c) => c.id === item.id)) {
          useWorkspaceStore.getState().setClients([...latest, item]);
        } else {
          useWorkspaceStore.getState().updateClientRecord(item.id, item);
        }
        const nextTab: BoardTabId =
          item.lifecycleStatus === 'EN_TRAMITE'
            ? 'EN_TRAMITE'
            : item.regimen === '4TA' && item.lifecycleStatus === 'ACTIVO'
              ? 'RENTA_4TA'
              : item.lifecycleStatus !== 'ACTIVO'
                ? 'SUSPENDIDOS'
                : 'ACTIVOS';
        useWorkspaceStore.getState().patchFilters({ activeTab: nextTab });
        pushToast(
          partialSolFailed
            ? {
                tone: 'warning',
                title: 'Contribuyente registrado sin Clave SOL',
                description: `Registro guardado: ${item.razonSocial}. Cárguela desde Ficha 360°`,
              }
            : {
                tone: 'success',
                title: 'Contribuyente registrado',
                description: `Empresa ${item.razonSocial} agregada al tablero`,
              },
        );
        await onClientsMutated?.();
        return item;
      } catch (err) {
        setCreateClientError(formatCreateClientError(err));
        throw err;
      } finally {
        setCreatingClient(false);
      }
    },
    [activeBridge, clients, onClientsMutated, remoteUsers],
  );

  useEffect(() => {
    if (!operationsBridge || userRole === 'TECH_SUPPORT') {
      setDueDatesByDigit({});
      return;
    }
    const fy = Number(periodYm.slice(0, 4));
    if (!Number.isInteger(fy)) return;
    let active = true;
    void operationsBridge
      .getSchedulesByYear(fy, { periodYm, scheduleType: 'GENERAL' })
      .then((rows) => {
        if (!active) return;
        const next: Record<number, string> = {};
        for (const r of rows) {
          if (r.periodYm === periodYm && r.scheduleType === 'GENERAL') {
            next[r.ultimoDigito] = r.dueDate;
          }
        }
        setDueDatesByDigit(next);
      })
      .catch(() => {
        if (active) setDueDatesByDigit({});
      });
    return () => {
      active = false;
    };
  }, [operationsBridge, periodYm, userRole]);

  useEffect(() => {
    if (!isAdmin) return;
    let active = true;
    if (activeBridge.listAssignableUsers) {
      void activeBridge
        .listAssignableUsers()
        .then((users) => {
          if (!active) return;
          setRemoteUsers(
            users
              .filter((u) => u.isActive && u.role !== 'TECH_SUPPORT')
              .map((u) => ({ id: u.id, fullName: u.fullName, role: u.role })),
          );
        })
        .catch(() => undefined);
    }
    if (activeBridge.listTags) {
      void activeBridge
        .listTags()
        .then((tags) => {
          if (!active) return;
          setRemoteTags(tags.map((t) => t.name));
        })
        .catch(() => undefined);
    }
    return () => {
      active = false;
    };
  }, [activeBridge, isAdmin]);

  const assignableUsers = useMemo(() => {
    const map = new Map<string, AssignableUserOption>();
    for (const u of remoteUsers) map.set(u.id, u);
    for (const c of clients) {
      if (c.assignedUserId && c.assignedUserName && !map.has(c.assignedUserId)) {
        map.set(c.assignedUserId, { id: c.assignedUserId, fullName: c.assignedUserName });
      }
    }
    return Array.from(map.values());
  }, [clients, remoteUsers]);

  const allTags = useMemo(() => {
    const set = new Set<string>(['OMNILIFE']);
    for (const t of remoteTags) set.add(t);
    for (const c of clients) {
      for (const t of c.tags) set.add(t);
    }
    return Array.from(set).sort();
  }, [clients, remoteTags]);

  const openAssignRuc = useCallback((client: BoardClientItem) => {
    setAssignRucError(null);
    setAssignRucClient(client);
  }, []);

  const closeAssignRuc = useCallback(() => {
    setAssignRucError(null);
    setAssignRucClient(null);
  }, []);

  const submitAssignRuc = useCallback(
    async (payload: { ruc: string; activateFromTramite: boolean }): Promise<boolean> => {
      if (!assignRucClient) return false;
      setAssignRucBusy(true);
      setAssignRucError(null);
      try {
        const updated = await (activeBridge.assignClientRuc?.({
          clientId: assignRucClient.id,
          ruc: payload.ruc,
          activateFromTramite: payload.activateFromTramite,
        }) ?? Promise.resolve<Record<string, unknown>>({ ruc: payload.ruc }));
        const nextStatus = ((typeof updated.lifecycle_status === 'string'
          ? updated.lifecycle_status
          : null) ??
          (payload.activateFromTramite && assignRucClient.lifecycleStatus === 'EN_TRAMITE'
            ? 'ACTIVO'
            : assignRucClient.lifecycleStatus)) as ClientLifecycleStatus;
        useWorkspaceStore.getState().updateClientRecord(assignRucClient.id, {
          ruc: payload.ruc,
          ultimoDigito: deriveUltimoDigito(payload.ruc),
          lifecycleStatus: nextStatus,
          ...(nextStatus === 'ACTIVO' ? { posibleRetorno: false } : {}),
        });
        setAssignRucClient(null);
        pushToast({
          tone: 'success',
          title: 'RUC asignado correctamente',
          description: `${assignRucClient.razonSocial} · ${payload.ruc}`,
        });
        await onClientsMutated?.();
        return true;
      } catch (err) {
        setAssignRucError(formatUiErrorMessage(err, 'No se pudo asignar el RUC al contribuyente.'));
        return false;
      } finally {
        setAssignRucBusy(false);
      }
    },
    [activeBridge, assignRucClient, onClientsMutated],
  );

  const runBulkAssign = useCallback(
    async (clientIds: string[], userId: string): Promise<boolean> => {
      setBulkBusy(true);
      setBulkError(null);
      try {
        await activeBridge.assignClientsBatch?.({ clientIds, userId, replacePrimary: true });
        const userLabel = assignableUsers.find((u) => u.id === userId)?.fullName ?? null;
        const idSet = new Set(clientIds);
        const current = useWorkspaceStore.getState().clients;
        useWorkspaceStore.getState().setClients(
          current.map((c) =>
            idSet.has(c.id)
              ? {
                  ...c,
                  assignedUserId: userId,
                  ...(userLabel ? { assignedUserName: userLabel } : {}),
                }
              : c,
          ),
        );
        pushToast({
          tone: 'success',
          title: 'Responsable asignado por lote',
          description: `${clientIds.length} empresas actualizadas`,
        });
        await onClientsMutated?.();
        return true;
      } catch (err) {
        setBulkError(formatUiErrorMessage(err, 'No se pudo asignar el responsable masivamente.'));
        return false;
      } finally {
        setBulkBusy(false);
      }
    },
    [activeBridge, assignableUsers, onClientsMutated],
  );

  const runBulkLifecycle = useCallback(
    async (
      clientIds: string[],
      payload: { newStatus: ClientLifecycleStatus; posibleRetorno: boolean; reason: string },
    ): Promise<boolean> => {
      setBulkBusy(true);
      setBulkError(null);
      try {
        await activeBridge.updateClientsLifecycleBatch?.({ clientIds, ...payload });
        const idSet = new Set(clientIds);
        const current = useWorkspaceStore.getState().clients;
        useWorkspaceStore.getState().setClients(
          current.map((c) =>
            idSet.has(c.id)
              ? {
                  ...c,
                  lifecycleStatus: payload.newStatus,
                  posibleRetorno:
                    payload.newStatus === 'SUSPENDIDO_TEMPORAL' ? payload.posibleRetorno : false,
                }
              : c,
          ),
        );
        pushToast({
          tone: 'success',
          title: 'Estado actualizado por lote',
          description: `${clientIds.length} empresas actualizadas`,
        });
        await onClientsMutated?.();
        return true;
      } catch (err) {
        setBulkError(formatUiErrorMessage(err, 'No se pudo cambiar el estado masivamente.'));
        return false;
      } finally {
        setBulkBusy(false);
      }
    },
    [activeBridge, onClientsMutated],
  );

  const runBulkAddTag = useCallback(
    async (clientIds: string[], tagName: string): Promise<boolean> => {
      setBulkBusy(true);
      setBulkError(null);
      try {
        const res = await activeBridge.addTagToClientsBatch?.({ clientIds, tagName });
        const resolvedTag = res?.tag?.name ?? tagName.trim();
        const idSet = new Set(clientIds);
        const current = useWorkspaceStore.getState().clients;
        useWorkspaceStore
          .getState()
          .setClients(
            current.map((c) =>
              idSet.has(c.id) && !c.tags.includes(resolvedTag)
                ? { ...c, tags: [...c.tags, resolvedTag] }
                : c,
            ),
          );
        setRemoteTags((prev) => (prev.includes(resolvedTag) ? prev : [...prev, resolvedTag]));
        pushToast({
          tone: 'success',
          title: 'Etiqueta aplicada por lote',
          description: `#${resolvedTag} en ${clientIds.length} empresas`,
        });
        await onClientsMutated?.();
        return true;
      } catch (err) {
        setBulkError(formatUiErrorMessage(err, 'No se pudo agregar la etiqueta masivamente.'));
        return false;
      } finally {
        setBulkBusy(false);
      }
    },
    [activeBridge, onClientsMutated],
  );

  const quickActivateFromTramite = useCallback(
    async (client: BoardClientItem): Promise<boolean> => {
      if (!client.ruc || client.lifecycleStatus !== 'EN_TRAMITE') return false;
      try {
        const updated = await (activeBridge.assignClientRuc?.({
          clientId: client.id,
          ruc: client.ruc,
          activateFromTramite: true,
        }) ?? Promise.resolve<Record<string, unknown>>({ lifecycle_status: 'ACTIVO' }));
        const nextStatus = ((typeof updated.lifecycle_status === 'string'
          ? updated.lifecycle_status
          : null) ?? 'ACTIVO') as ClientLifecycleStatus;
        useWorkspaceStore.getState().updateClientRecord(client.id, {
          lifecycleStatus: nextStatus,
          posibleRetorno: false,
        });
        pushToast({
          tone: 'success',
          title: 'Contribuyente activado',
          description: `${client.razonSocial} · RUC ${client.ruc}`,
        });
        await onClientsMutated?.();
        return true;
      } catch (err) {
        pushToast({
          tone: 'error',
          title: 'No se pudo activar el contribuyente',
          description: formatUiErrorMessage(err, 'Error al activar desde En Trámite.'),
        });
        return false;
      }
    },
    [activeBridge, onClientsMutated],
  );

  const reactivateClient = useCallback(
    async (
      client: BoardClientItem,
      payload: { newStatus: ClientLifecycleStatus; posibleRetorno: boolean; reason: string },
    ): Promise<void> => {
      await activeBridge.updateClientLifecycle({
        clientId: client.id,
        newStatus: payload.newStatus,
        posibleRetorno: payload.posibleRetorno,
        reason: payload.reason,
      });
      useWorkspaceStore.getState().updateClientRecord(client.id, {
        lifecycleStatus: payload.newStatus,
        posibleRetorno: payload.posibleRetorno,
      });
      pushToast({
        tone: 'success',
        title: 'Contribuyente reactivado',
        description: `${client.razonSocial} pasó a Activo`,
      });
      await onClientsMutated?.();
    },
    [activeBridge, onClientsMutated],
  );

  return {
    dueDatesByDigit,
    assignableUsers,
    allTags,
    assignRucClient,
    assignRucBusy,
    assignRucError,
    bulkBusy,
    bulkError,
    creatingClient,
    createClientError,
    clearCreateClientError,
    partialVaultWarning,
    clearPartialVaultWarning,
    submitCreateClient,
    openAssignRuc,
    closeAssignRuc,
    submitAssignRuc,
    quickActivateFromTramite,
    reactivateClient,
    runBulkAssign,
    runBulkLifecycle,
    runBulkAddTag,
  };
}
