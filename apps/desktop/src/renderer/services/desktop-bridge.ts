import type {
  AuthUserProfile,
  CreateClientRequest,
  TempPassSummary,
} from '@contabcore/shared/contracts/api';
import type {
  NetworkTestConnectionRequest,
  RecoverSuperadminRequest,
  RecoverSuperadminResponse,
} from '@contabcore/shared/contracts/auth-recovery';
import type {
  ApiProxyResponse,
  BackupRestoreIpcRequest,
  BootstrapResponse,
  ContabCoreBridgeApi,
} from '@contabcore/shared/contracts/ipc';
import type {
  ImportTemplateRecord,
  SelectAndInspectExcelResult,
  WorkbookInspectionResult,
} from '../features/importer/importer-ui-types';
import {
  BridgeTransportError,
  createBridgeTransport,
  hasElectronRuntime,
} from './bridge-transport';
import * as fb from './desktop-bridge-fallbacks';
import { extractErrorCode, formatUiErrorMessage } from './error-messages';

async function wrapIpcCall<T>(fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (err) {
    const code = extractErrorCode(err);
    throw new BridgeTransportError(
      formatUiErrorMessage(err),
      code === 'UNAUTHORIZED' ? 401 : code === 'PIN_LOCKED' ? 423 : 400,
      code ?? undefined,
    );
  }
}

export type ServerBootstrapInput = fb.ServerBootstrapInput;
export type ServerBootstrapResult = fb.ServerBootstrapResult;
export type ClientPairingSubmitInput = fb.ClientPairingSubmitInput;
export type ClientPairingSubmitResult = fb.ClientPairingSubmitResult;
export type RevealVaultSecretResult = fb.RevealVaultSecretResult;
export type DiscoveredServerEntry = Awaited<
  ReturnType<DesktopBridge['discoverMdnsServers']>
>[number];
export type LaunchBlindPortalResult = Awaited<ReturnType<DesktopBridge['launchBlindPortal']>>;
export type ReinjectPortalResult = Awaited<ReturnType<DesktopBridge['reinjectPortalCredentials']>>;
export type ClientDetailApiPayload = fb.ClientDetailPayloadDto;
export type UpdateClientSummaryPatch = fb.UpdateClientSummaryPatch;
export type DesktopBridge = fb.DesktopBridgeContract;

export interface DesktopBridgeOptions {
  baseUrl?: string;
  getAccessToken?: () => string | null;
}

const enc = (v: string) => encodeURIComponent(v);

/** Construye puente Renderer -> Electron Main IPC + Proxy TLS (sin mocks en Electron real). */
export function createDesktopBridge(
  overrides?: Partial<DesktopBridge>,
  options?: DesktopBridgeOptions,
): DesktopBridge {
  const tr = createBridgeTransport(options);
  const ipc = (): ContabCoreBridgeApi | undefined =>
    hasElectronRuntime() ? window.contabCore : undefined;
  const live = () => tr.isLiveMode;
  let stubClipboard = false;

  const d: DesktopBridge = {
    getBootstrap: async () => (ipc() ? ipc()!.getBootstrap() : fb.buildFallbackBootstrap()),
    apiRequest: async <T = unknown>(
      p: Parameters<NonNullable<ContabCoreBridgeApi['apiRequest']>>[0],
    ): Promise<ApiProxyResponse<T>> =>
      ipc()?.apiRequest
        ? ipc()!.apiRequest!(p)
        : {
            ok: true,
            status: 200,
            data: await tr.request<T>(p.method, p.path, p.body, { overrideToken: p.overrideToken }),
          },
    completeServerOnboarding: async (p) =>
      ipc()?.completeServerOnboarding
        ? wrapIpcCall(() => ipc()!.completeServerOnboarding!(p))
        : fb.buildFallbackServerOnboarding(p),
    bootstrapServerStudio: async (i) =>
      (await d.completeServerOnboarding!(i)) as ServerBootstrapResult,
    discoverNetworkServers: async () =>
      ipc()?.discoverNetworkServers ? ipc()!.discoverNetworkServers!() : [],
    discoverMdnsServers: async () => (await d.discoverNetworkServers!()) as DiscoveredServerEntry[],
    completeClientOnboarding: async (p) =>
      ipc()?.completeClientOnboarding
        ? wrapIpcCall(() => ipc()!.completeClientOnboarding!(p))
        : fb.buildFallbackClientPairing(p),
    completeClientPairing: async (i) =>
      (await d.completeClientOnboarding!(i)) as ClientPairingSubmitResult,
    login: async (p) =>
      ipc()?.login ? wrapIpcCall(() => ipc()!.login!(p)) : fb.buildFallbackLogin(p),
    loginWithCredentials: async (i) =>
      (await d.login!(i)) as { user: AuthUserProfile; bootstrap: BootstrapResponse },
    logout: async () => (ipc()?.logout ? ipc()!.logout!() : { loggedOut: true }),
    logoutSession: async () => d.logout!(),
    unlockPin: async (p) =>
      ipc()?.unlockPin
        ? ipc()!.unlockPin!(p)
        : {
            ok: p.asMasterPassword
              ? p.secretOrPin.trim().length >= 6
              : /^\d{4,6}$/.test(p.secretOrPin.trim()),
          },
    verifyPinUnlock: async (secretOrPin, asMasterPassword) =>
      d.unlockPin!({ secretOrPin, asMasterPassword }),
    recoverSuperadmin: async (payload: RecoverSuperadminRequest) =>
      ipc()?.recoverSuperadmin
        ? wrapIpcCall(() => ipc()!.recoverSuperadmin!(payload))
        : live()
          ? tr.request<RecoverSuperadminResponse>(
              'POST',
              '/api/v1/auth/recover-superadmin',
              payload,
            )
          : fb.buildFallbackRecoverSuperadmin(payload),
    testServerConnection: async (payload: NetworkTestConnectionRequest) =>
      ipc()?.testServerConnection
        ? wrapIpcCall(() => ipc()!.testServerConnection!(payload))
        : fb.buildFallbackTestConnection(payload),
    toggleServerState: async (a) =>
      ipc()?.toggleServerState
        ? wrapIpcCall(() => ipc()!.toggleServerState!(a))
        : { serverState: a === 'START' ? 'RUNNING' : 'STOPPED', port: 4820 },
    retryServerStart: async () =>
      ipc()?.retryServerStart ? wrapIpcCall(() => ipc()!.retryServerStart!()) : d.getBootstrap(),
    retryNetworkConnection: async () =>
      ipc()?.retryNetworkConnection
        ? ipc()!.retryNetworkConnection!()
        : { transportMode: 'LAN', latencyMs: 2 },
    triggerUpdateAndRestart: async () =>
      ipc()?.triggerUpdateAndRestart
        ? ipc()!.triggerUpdateAndRestart!()
        : { ok: true, message: 'Instalación LAN programada.' },
    restoreFromBackupFile: async (fp, rk) =>
      ipc()?.restoreFromBackupFile
        ? wrapIpcCall(() => ipc()!.restoreFromBackupFile!(fp, rk))
        : fb.buildFallbackRestoreCcbak({ mode: 'RECOVERY_KEY', filePath: fp, recoveryKey: rk }),
    restoreCcbak: async (payload: BackupRestoreIpcRequest) => {
      if (ipc()?.restoreCcbak) return wrapIpcCall(() => ipc()!.restoreCcbak!(payload));
      if (payload.mode === 'RECOVERY_KEY' && overrides?.restoreFromBackupFile) {
        return overrides.restoreFromBackupFile(payload.filePath, payload.recoveryKey);
      }
      if (ipc()?.restoreFromBackupFile && payload.mode === 'RECOVERY_KEY') {
        return wrapIpcCall(() =>
          ipc()!.restoreFromBackupFile!(payload.filePath, payload.recoveryKey),
        );
      }
      return fb.buildFallbackRestoreCcbak(payload);
    },
    launchBlindPortal: async (p) =>
      ipc()?.launchBlindPortal
        ? ((await wrapIpcCall(() => ipc()!.launchBlindPortal!(p))) as LaunchBlindPortalResult)
        : {
            viewId: `view-${p.clientId}-${p.portalCode}`,
            partitionId: p.ruc ? `persist:ruc_${p.ruc}` : `persist:client_${p.clientId}`,
            status: 'AUTHENTICATED',
            softLimitWarning: false,
            hibernatedViewIds: [],
            inlinePdfUrl: null,
          },
    reinjectPortalCredentials: async (id) =>
      ipc()?.reinjectPortalCredentials
        ? ((await wrapIpcCall(() => ipc()!.reinjectPortalCredentials!(id))) as ReinjectPortalResult)
        : { ok: true, status: 'AUTHENTICATED' },
    resizePortalBounds: async (p) => void (await ipc()?.resizePortalBounds(p)),
    setPortalOverlayState: async (p) => void (await ipc()?.setPortalOverlayState(p)),
    setPortalWorkspaceVisible: async (p) => {
      if (ipc()?.setPortalWorkspaceVisible) {
        await ipc()!.setPortalWorkspaceVisible!(p);
      }
    },
    navigatePortalAction: async (p) =>
      ipc()?.navigatePortalAction
        ? wrapIpcCall(() => ipc()!.navigatePortalAction!(p))
        : {
            viewId: p.viewId,
            canGoBack: false,
            canGoForward: false,
            isLoading: false,
            currentHost: null,
            pageTitle: null,
          },
    switchPortalTab: async (p) => (await ipc()?.switchPortalTab(p)) ?? false,
    closePortalView: async (id) => (await ipc()?.closePortalView(id)) ?? false,
    openClientFolder: async (p) =>
      ipc()?.openClientFolder ? wrapIpcCall(() => ipc()!.openClientFolder(p)) : '',
    archiveInlinePdf: async (p) =>
      ipc()?.archiveInlinePdf ? wrapIpcCall(() => ipc()!.archiveInlinePdf(p)) : '',
    copySecretWithAutoWipe: async (s) => {
      if (ipc()?.copySecretWithAutoWipe) return void (await ipc()!.copySecretWithAutoWipe!(s));
      stubClipboard = true;
      await navigator.clipboard?.writeText(s).catch(() => undefined);
    },
    wipeClipboardIfSecret: async () => {
      if (ipc()?.wipeClipboardIfSecret) return ipc()!.wipeClipboardIfSecret!();
      const had = stubClipboard;
      stubClipboard = false;
      if (!had) return false;
      await navigator.clipboard?.writeText('').catch(() => undefined);
      return true;
    },
    revealVaultSecret: async (p) =>
      live()
        ? tr.request('POST', `/api/v1/vault/client/${enc(p.clientId)}/reveal`, {
            vaultEntryId: p.vaultEntryId,
            copyToClipboard: p.copyToClipboard,
          })
        : fb.buildFallbackReveal(p),
    saveVaultEntry: async (p) =>
      live()
        ? tr.request('POST', `/api/v1/vault/client/${enc(p.clientId)}/entries`, {
            portalCode: p.portalCode,
            label: p.label,
            usernamePlain: p.usernamePlain,
            plaintextSecret: p.plaintextSecret,
          })
        : {
            id: `vault-${Date.now()}`,
            clientId: p.clientId,
            portalCode: p.portalCode,
            label: p.label,
            usernameMasked: p.usernamePlain,
            usernamePlain: p.usernamePlain,
            healthStatus: 'SIN_VERIFICAR',
            lastLoginAt: null,
          },
    updateVaultEntry: async (p) =>
      live()
        ? tr.request('PUT', `/api/v1/vault/client/${enc(p.clientId)}/entries/${enc(p.entryId)}`, {
            portalCode: p.portalCode,
            label: p.label,
            usernamePlain: p.usernamePlain,
            ...(p.plaintextSecret ? { plaintextSecret: p.plaintextSecret } : {}),
          })
        : {
            id: p.entryId,
            clientId: p.clientId,
            portalCode: p.portalCode,
            label: p.label,
            usernameMasked: p.usernamePlain,
            usernamePlain: p.usernamePlain,
            healthStatus: 'SIN_VERIFICAR',
            lastLoginAt: null,
          },
    rehabilitateVaultEntry: async (p) =>
      live()
        ? tr.request('PATCH', `/api/v1/vault/entries/${enc(p.vaultEntryId)}/health`, {
            healthStatus: 'SIN_VERIFICAR',
            updateLastLogin: false,
            reason: p.reason ?? 'Credencial rehabilitada desde Ficha 360°.',
          })
        : { vaultEntryId: p.vaultEntryId, clientId: '', healthStatus: 'SIN_VERIFICAR' },
    deleteVaultEntry: async (p) =>
      live()
        ? tr.request('DELETE', `/api/v1/vault/client/${enc(p.clientId)}/entries/${enc(p.entryId)}`)
        : { ok: true, deletedId: p.entryId, clientId: p.clientId },
    requestTempPass: async (p) =>
      live()
        ? tr.request('POST', '/api/v1/passes/request', p)
        : { id: `pass-${Date.now()}`, status: 'PENDIENTE' },
    listTempPasses: async (f) =>
      live()
        ? ((
            await tr.request<{ items: TempPassSummary[] }>('GET', '/api/v1/passes', undefined, {
              query: f,
            })
          ).items ?? [])
        : [],
    resolveTempPass: async ({ passId, ...b }) =>
      live()
        ? tr.request('PATCH', `/api/v1/passes/${enc(passId)}/resolve`, b)
        : fb.buildFallbackTempPass(passId, b.decision, {
            durationPreset: b.durationPreset,
            note: b.decisionNote,
          }),
    revokeTempPass: async ({ passId, note }) =>
      live()
        ? tr.request('POST', `/api/v1/passes/${enc(passId)}/revoke`, note ? { note } : {})
        : fb.buildFallbackTempPass(passId, 'REVOCADO', { note }),
    updateClientLifecycle: async ({ clientId, ...b }) => {
      if (live()) await tr.request('PATCH', `/api/v1/clients/${enc(clientId)}/lifecycle`, b);
      return { ok: true };
    },
    openDownloadedFile: async () => undefined,
    selectAndInspectExcel: async (i) =>
      ipc()?.selectAndInspectExcel
        ? ((await ipc()!.selectAndInspectExcel!(i)) as SelectAndInspectExcelResult)
        : fb.buildFallbackExcelInspect(i),
    reInspectExcel: async (i) =>
      live()
        ? tr.request<WorkbookInspectionResult>('POST', '/api/v1/importer/inspect', i)
        : fb.buildFallbackReInspectExcel(i.fileName),
    selectDirectory: async (opts) =>
      ipc()?.selectDirectory
        ? ipc()!.selectDirectory!(opts)
        : { canceled: true, directoryPath: null },
    selectFile: async (opts) =>
      ipc()?.selectFile
        ? ipc()!.selectFile!(opts)
        : { canceled: true, filePath: null, fileName: null },
    readImagePreview: async (payload) =>
      ipc()?.readImagePreview ? ipc()!.readImagePreview!(payload) : { ok: false, dataUrl: null },
    listUsbDrives: async () => (ipc()?.listUsbDrives ? ipc()!.listUsbDrives!() : []),
    stageLanUpdateArtifact: async (payload) =>
      ipc()?.stageLanUpdateArtifact
        ? ipc()!.stageLanUpdateArtifact!(payload)
        : { ok: false, error: 'Staging LAN disponible solo en Electron desktop.' },
    createClient: async (input: CreateClientRequest) =>
      live()
        ? tr.request<Record<string, unknown>>('POST', '/api/v1/clients', input)
        : fb.buildFallbackCreatedClient(input),
    runImportDryRun: async (i) =>
      live() ? tr.request('POST', '/api/v1/importer/dry-run', i) : fb.buildFallbackImportDryRun(),
    commitImportBatch: async (i) =>
      live() ? tr.request('POST', '/api/v1/importer/commit', i) : fb.buildFallbackImportCommit(i),
    listImportTemplates: async () =>
      live()
        ? ((
            await tr.request<{ items: ImportTemplateRecord[] }>('GET', '/api/v1/importer/templates')
          ).items ?? [])
        : [],
    saveImportTemplate: async (i) =>
      live()
        ? tr.request('POST', '/api/v1/importer/templates', i)
        : fb.buildFallbackSaveTemplate(i),
    loadClientsRaw: async () =>
      live() ? tr.request('GET', '/api/v1/clients?limit=500') : { items: [], total: 0 },
    listTags: async () => {
      if (!live()) return [];
      const res = await tr.request<{ items: Array<Record<string, unknown>> }>(
        'GET',
        '/api/v1/tags',
      );
      return (res.items ?? []).map((t) => ({
        id: String(t.id),
        name: String(t.name ?? ''),
        colorHex: String(t.colorHex ?? t.color_hex ?? '#1E40AF'),
        description: typeof t.description === 'string' ? t.description : null,
      }));
    },
    createTag: async (p) => {
      if (!live()) {
        return {
          id: `tag-${Date.now()}`,
          name: p.name.trim(),
          colorHex: p.colorHex ?? '#1E40AF',
          description: null,
        };
      }
      const raw = await tr.request<Record<string, unknown>>('POST', '/api/v1/tags', {
        name: p.name.trim(),
        colorHex: p.colorHex ?? '#1E40AF',
      });
      return {
        id: String(raw.id),
        name: String(raw.name ?? p.name.trim()),
        colorHex: String(raw.colorHex ?? raw.color_hex ?? p.colorHex ?? '#1E40AF'),
        description: typeof raw.description === 'string' ? raw.description : null,
      };
    },
    listAssignableUsers: async () =>
      live()
        ? ((
            await tr.request<{
              items: Array<{ id: string; fullName: string; role: string; isActive: boolean }>;
            }>('GET', '/api/v1/users')
          ).items ?? [])
        : [],
    assignClientRuc: async (p) =>
      live()
        ? tr.request<Record<string, unknown>>('PATCH', `/api/v1/clients/${enc(p.clientId)}`, {
            ruc: p.ruc,
            activateFromTramite: p.activateFromTramite,
          })
        : {
            id: p.clientId,
            ruc: p.ruc,
            ultimo_digito: Number(p.ruc[10]),
            ...(p.activateFromTramite ? { lifecycle_status: 'ACTIVO', posible_retorno: 0 } : {}),
          },
    assignClientsBatch: async (p) =>
      live()
        ? tr.request('POST', '/api/v1/clients/assign', {
            clientIds: p.clientIds,
            userId: p.userId,
            assignmentRole: 'PRIMARY_ACCOUNTANT',
            replacePrimary: p.replacePrimary ?? true,
          })
        : { assignedCount: p.clientIds.length, userId: p.userId },
    updateClientsLifecycleBatch: async (p) =>
      live()
        ? tr.request('POST', '/api/v1/clients/batch-lifecycle', p)
        : {
            updatedCount: p.clientIds.length,
            newStatus: p.newStatus,
            posibleRetorno: p.newStatus === 'SUSPENDIDO_TEMPORAL' && p.posibleRetorno,
            updatedClientIds: p.clientIds,
          },
    addTagToClientsBatch: async (p) =>
      live()
        ? tr.request('POST', '/api/v1/clients/batch-tags', p)
        : {
            tag: { id: `tag-${Date.now()}`, name: p.tagName.trim(), colorHex: '#1E40AF' },
            taggedCount: p.clientIds.length,
            clientIds: p.clientIds,
          },
    loadClientDetailRaw: async (id) => {
      if (!live()) return null;
      const c = enc(id);
      const [det, v, dl, ps] = await Promise.all([
        tr.request<{
          client: Record<string, unknown>;
          notes?: Record<string, unknown>[];
          tags?: Record<string, unknown>[];
          customValues?: Record<string, unknown>[];
          lifecycleHistory?: Record<string, unknown>[];
        }>('GET', `/api/v1/clients/${c}`),
        tr.request<{ items?: Record<string, unknown>[] }>(
          'GET',
          `/api/v1/vault/client/${c}/entries`,
        ),
        tr.request<{ items?: Record<string, unknown>[] }>('GET', `/api/v1/downloads/client/${c}`),
        tr
          .request<{ items?: TempPassSummary[] }>('GET', `/api/v1/passes?clientId=${c}`)
          .catch(() => ({
            items: [],
          })),
      ]);
      return {
        client: det.client,
        notes: det.notes ?? [],
        tags: det.tags ?? [],
        customValues: det.customValues ?? [],
        lifecycleHistory: det.lifecycleHistory ?? [],
        vaultEntries: v.items ?? [],
        downloads: dl.items ?? [],
        passes: ps.items ?? [],
      };
    },
    updateClientSummary: async (id, patch) =>
      live() ? tr.request('PATCH', `/api/v1/clients/${enc(id)}`, patch) : null,
    addClientNote: async (id, i) =>
      live() ? tr.request('POST', `/api/v1/clients/${enc(id)}/notes`, i) : null,
    updateClientCustomValue: async (id, fid, val) => {
      if (live())
        await tr.request('PUT', `/api/v1/clients/${enc(id)}/custom-values`, {
          fieldDefId: fid,
          valueText: val,
        });
    },
    onEventPush: (cb) => ipc()?.onEventPush(cb) ?? (() => undefined),
  };

  return { ...d, ...overrides };
}
