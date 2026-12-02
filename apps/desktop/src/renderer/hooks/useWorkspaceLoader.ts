import { useCallback, useEffect, useState } from 'react';
import type { VaultPortalCode } from '@contabcore/shared';
import type { AuthUserProfile } from '@contabcore/shared/contracts/api';
import type { BootstrapResponse } from '@contabcore/shared/contracts/ipc';
import type { AdminBridgeApi } from '../services/admin-bridge';
import { hasElectronRuntime } from '../services/bridge-transport';
import type { ClientDetailApiPayload, DesktopBridge } from '../services/desktop-bridge';
import type {
  Client360DetailBundle,
  ClientLifecycleHistoryEntry,
  ClientNoteEntry,
  VaultEntryMetadata,
} from './client-360-store-types';
import { useAuthSessionStore } from './useAuthSessionStore';
import { useWorkspaceStore } from './useWorkspaceStore';
import type { BoardClientItem } from './workspace-tab-policy';
import { applyBrandAccentTheme } from '../styles/brand-theme';

const s = (v: unknown) => (typeof v === 'string' && v.trim() ? v : null);
const n = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const b = (v: unknown) => v === 1 || v === true;

const parseOptionsJson = (raw: unknown): string[] | undefined => {
  if (Array.isArray(raw)) {
    return raw.map((x) => String(x).trim()).filter(Boolean);
  }
  if (typeof raw !== 'string' || !raw.trim()) return undefined;
  try {
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.map((x) => String(x).trim()).filter(Boolean) : undefined;
  } catch {
    return undefined;
  }
};

/** Mapea fila SQLite `/api/v1/clients` al DTO del Tablero 0-9. */
export function mapClientRowToBoardItem(r: Record<string, unknown>): BoardClientItem {
  const ruc = s(r.ruc);
  const d = r.ultimo_digito ?? r.ultimoDigito;
  const rawVaultHealth = s(r.vault_health_status ?? r.vaultHealthStatus);
  const rawSolHealth = s(r.sunat_sol_health ?? r.sunatSolHealth);
  const rawHasSol = r.has_sunat_sol ?? r.hasSunatSol;
  const rawCodes = r.available_vault_codes ?? r.availableVaultCodes;
  const rawDays = r.days_in_tramite ?? r.daysInTramite;
  return {
    id: String(r.id),
    ruc,
    razonSocial: String(r.razon_social ?? r.razonSocial ?? ''),
    nombreComercial: s(r.nombre_comercial ?? r.nombreComercial),
    dniTitular: s(r.dni_titular ?? r.dniTitular),
    ultimoDigito: typeof d === 'number' ? d : ruc && /^\d{11}$/.test(ruc) ? Number(ruc[10]) : null,
    lifecycleStatus: (r.lifecycle_status ??
      r.lifecycleStatus ??
      'ACTIVO') as BoardClientItem['lifecycleStatus'],
    posibleRetorno: b(r.posible_retorno ?? r.posibleRetorno),
    regimen: (r.regimen ?? 'RMT') as BoardClientItem['regimen'],
    plameMode: (r.plame_mode ?? r.plameMode ?? 'NO') as BoardClientItem['plameMode'],
    sireAfecto: b(r.sire_afecto ?? r.sireAfecto),
    esPrico: b(r.es_prico ?? r.esPrico),
    telefono: s(r.telefono),
    ...(typeof rawDays === 'number' ? { daysInTramite: rawDays } : {}),
    assignedUserId: s(r.assigned_user_id ?? r.assignedUserId),
    assignedUserName: s(r.assigned_user_name ?? r.assignedUserName),
    isAssignedToCurrentUser: Boolean(
      r.is_assigned_to_current_user ?? r.isAssignedToCurrentUser ?? r.assigned_user_id,
    ),
    tags: Array.isArray(r.tags) ? (r.tags as string[]) : [],
    ...(rawVaultHealth
      ? { vaultHealthStatus: rawVaultHealth as BoardClientItem['vaultHealthStatus'] }
      : {}),
    ...(Array.isArray(rawCodes) ? { availableVaultCodes: rawCodes as VaultPortalCode[] } : {}),
    ...(rawHasSol !== undefined ? { hasSunatSol: b(rawHasSol) } : {}),
    ...(rawSolHealth !== null
      ? { sunatSolHealth: rawSolHealth as BoardClientItem['sunatSolHealth'] }
      : {}),
  };
}

const mapNote = (x: Record<string, unknown>): ClientNoteEntry => ({
  id: String(x.id),
  clientId: String(x.client_id),
  originSheet: s(x.origin_sheet),
  originCell: s(x.origin_cell),
  noteType: (x.note_type ?? 'OPERATIONAL') as ClientNoteEntry['noteType'],
  content: String(x.content ?? ''),
  createdByName: s(x.created_by_name ?? x.created_by),
  createdAt: String(x.created_at ?? ''),
});

const mapHistory = (h: Record<string, unknown>): ClientLifecycleHistoryEntry => ({
  id: String(h.id),
  previousStatus: (h.previous_status ?? null) as ClientLifecycleHistoryEntry['previousStatus'],
  newStatus: String(h.new_status) as ClientLifecycleHistoryEntry['newStatus'],
  posibleRetornoSnapshot: b(h.posible_retorno_snapshot),
  reason: String(h.reason ?? ''),
  changedByName: String(h.changed_by_name ?? h.changed_by ?? 'Sistema'),
  changedAt: String(h.changed_at ?? ''),
});

/** Mapea detalle REST `/clients/:id`, boveda y descargas hacia Client360DetailBundle. */
export function mapClientDetailToBundle(p: ClientDetailApiPayload): {
  clientPatch: Partial<BoardClientItem>;
  bundle: Partial<Client360DetailBundle>;
} {
  const c = p.client;
  const cid = String(c.id);
  const tags = p.tags.map((t) => String(t.name ?? '')).filter(Boolean);
  const baseItem = mapClientRowToBoardItem(c);
  const vaultEntries = p.vaultEntries as unknown as VaultEntryMetadata[];
  const allowDni = baseItem.regimen === '4TA';
  const solEntries = vaultEntries.filter(
    (v) => v.portalCode === 'SUNAT_SOL' || (allowDni && v.portalCode === 'SUNAT_DNI'),
  );
  const availableVaultCodes = Array.from(new Set(vaultEntries.map((v) => v.portalCode)));
  const vaultHealthStatus: 'OK' | 'RECHAZADA' | 'SIN_VERIFICAR' | undefined =
    vaultEntries.length === 0
      ? undefined
      : vaultEntries.some((v) => v.healthStatus === 'RECHAZADA')
        ? 'RECHAZADA'
        : vaultEntries.some((v) => v.healthStatus === 'OK')
          ? 'OK'
          : 'SIN_VERIFICAR';
  const sunatSolHealth =
    solEntries.length === 0
      ? null
      : solEntries.some((v) => v.healthStatus === 'RECHAZADA')
        ? 'RECHAZADA'
        : solEntries.some((v) => v.healthStatus === 'OK')
          ? 'OK'
          : 'SIN_VERIFICAR';
  return {
    clientPatch: {
      ...baseItem,
      ...(tags.length ? { tags } : {}),
      availableVaultCodes,
      hasSunatSol: solEntries.length > 0,
      sunatSolHealth,
      ...(vaultHealthStatus ? { vaultHealthStatus } : {}),
    },
    bundle: {
      sireAfectoDesde: s(c.sire_afecto_desde),
      acreditacionMypeFecha: s(c.acreditacion_mype_fecha),
      pdt710Estado: (c.pdt_710_estado ?? 'NO_APLICA') as Client360DetailBundle['pdt710Estado'],
      rentaAnualMonto: n(c.renta_anual_monto),
      beneficiarioFinal: b(c.beneficiario_final),
      fraccionamientoInfo: s(c.fraccionamiento_info),
      direccion: s(c.direccion),
      fechaInicio: s(c.fecha_inicio),
      cuentasBancarias: s(c.cuentas_bancarias),
      vaultEntries: p.vaultEntries as unknown as VaultEntryMetadata[],
      notes: p.notes.map(mapNote),
      lifecycleHistory: p.lifecycleHistory.map(mapHistory),
      downloads: p.downloads.map((d) => ({
        id: String(d.id),
        clientId: String(d.client_id ?? cid),
        portalCode: String(d.portal_code ?? ''),
        periodYm: String(d.period_ym ?? ''),
        fileName: String(d.file_name ?? ''),
        relativePath: String(d.relative_path ?? ''),
        fullPath: String(d.full_path ?? ''),
        downloadedByName: String(d.downloaded_by_name ?? d.downloaded_by ?? 'Usuario'),
        downloadedAt: String(d.downloaded_at ?? ''),
      })),
      dynamicFields: p.customValues.map((cv) => ({
        fieldDefId: String(cv.field_def_id),
        fieldKey: String(cv.field_key ?? ''),
        label: String(cv.label ?? ''),
        fieldType: (cv.field_type ??
          'TEXT') as Client360DetailBundle['dynamicFields'][number]['fieldType'],
        options: parseOptionsJson(cv.options_json ?? cv.options),
        isRequired: b(cv.is_required ?? cv.isRequired),
        valueText: s(cv.value_text),
      })),
    },
  };
}

/** Hidrata estudio, licencia, PCs conectadas y cartera SQLite real tras autenticar. */
export function useWorkspaceLoader({
  bridge,
  adminBridge,
  bootstrap,
  currentUser,
}: {
  bridge: DesktopBridge;
  adminBridge: AdminBridgeApi;
  bootstrap: BootstrapResponse | null;
  currentUser: AuthUserProfile | null;
}): { reloadClients: () => Promise<void> } {
  const canHydrate =
    hasElectronRuntime() &&
    Boolean(bootstrap?.isConfigured) &&
    (!bootstrap?.requiresLogin || Boolean(currentUser));

  const reloadClients = useCallback(async () => {
    if (!canHydrate) return;
    const ws = useWorkspaceStore.getState();
    ws.setClientsLoading(true);
    ws.setClientsError(null);
    try {
      const mapped = (await bridge.loadClientsRaw()).items.map(mapClientRowToBoardItem);
      ws.setClients(mapped);
      useAuthSessionStore.getState().setQuickSearchClients(
        mapped.map((c) => ({
          id: c.id,
          ruc: c.ruc,
          razonSocial: c.razonSocial,
          dniTitular: c.dniTitular,
          regimen: c.regimen,
          lifecycleStatus: c.lifecycleStatus,
        })),
      );
    } catch (err) {
      ws.setClientsError(err instanceof Error ? err.message : 'Error cargando cartera SQLite.');
    } finally {
      ws.setClientsLoading(false);
    }
  }, [bridge, canHydrate]);

  useEffect(() => {
    if (!canHydrate) return;
    let active = true;
    void Promise.all([
      adminBridge.getStudioSettings(),
      adminBridge.getServerStatus().catch(() => null),
    ])
      .then(([{ settings, license }, srv]) => {
        if (!active) return;
        applyBrandAccentTheme(settings.brandAccentHex);
        const auth = useAuthSessionStore.getState();
        auth.syncStudioIdentity(settings, license);
        if (srv) {
          auth.setServerState(srv.serverState, srv.port);
          auth.setConnectedClientsCount(srv.connectedClientsCount);
        }
      })
      .catch(() => undefined);
    if (currentUser?.role !== 'TECH_SUPPORT') void reloadClients();
    return () => {
      active = false;
    };
  }, [adminBridge, canHydrate, currentUser?.id, currentUser?.role, reloadClients]);

  return { reloadClients };
}

/** Hidrata bajo demanda Ficha 360 y pases temporales desde SQLite al abrir un contribuyente. */
export function useClient360Loader(bridge: DesktopBridge, clientId: string | null): void {
  const [loadedId, setLoadedId] = useState<string | null>(null);
  useEffect(() => {
    if (!clientId || !hasElectronRuntime() || loadedId === clientId) return;
    let active = true;
    useWorkspaceStore.getState().setClient360Loading(true);
    useWorkspaceStore.getState().setClient360Error(null);
    void bridge
      .loadClientDetailRaw(clientId)
      .then((payload) => {
        if (!active || !payload) return;
        const { clientPatch, bundle } = mapClientDetailToBundle(payload);
        const ws = useWorkspaceStore.getState();
        ws.updateClientRecord(clientId, clientPatch, bundle);
        payload.passes.forEach((p) =>
          ws.upsertTempPass({
            id: p.id,
            clientId: p.clientId,
            vaultEntryId: p.vaultEntryId,
            status: p.status,
            durationPreset: p.durationPreset,
            expiresAt: p.expiresAt ?? null,
            reason: p.reason,
          }),
        );
        setLoadedId(clientId);
      })
      .catch((err) => {
        if (active)
          useWorkspaceStore
            .getState()
            .setClient360Error(err instanceof Error ? err.message : 'Error hidratando Ficha 360.');
      })
      .finally(() => {
        if (active) useWorkspaceStore.getState().setClient360Loading(false);
      });
    return () => {
      active = false;
    };
  }, [bridge, clientId, loadedId]);
}
