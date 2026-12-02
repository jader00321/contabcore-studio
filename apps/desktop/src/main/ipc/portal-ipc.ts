import fs from 'node:fs';
import path from 'node:path';
import type { OfficialPortalCode, PortalsConfigManifest } from '@contabcore/shared';
import {
  buildCanonicalDownloadPath,
  isPathStrictlyInsideRoot,
} from '@contabcore/shared/utils/path-sanitizer';
import {
  IPC_CHANNELS,
  PortalArchiveInlinePdfRequestSchema,
  PortalLaunchBlindRequestSchema,
  PortalNavigateActionRequestSchema,
  PortalOpenClientFolderRequestSchema,
  PortalReinjectIpcRequestSchema,
  PortalResizeBoundsRequestSchema,
  PortalSetOverlayStateRequestSchema,
  PortalSetWorkspaceVisibleRequestSchema,
  PortalSwitchTabRequestSchema,
  PortalViewActionRequestSchema,
} from '@contabcore/shared/contracts/ipc';
import type { IpcMain, IpcMainInvokeEvent } from 'electron';
import { executeBlindAutoLogin, type WebContentsLike } from '../security/blind-login-injector';
import { resolveWebmailLaunchConfig } from '../security/webmail-resolver';
import type { PortalViewManager } from '../windows/portal-view-manager';

export interface ClientFolderMeta {
  ruc: string | null;
  razonSocial: string;
}

export interface PortalInjectServerPayload {
  clientId: string;
  ruc: string | null;
  razonSocial: string;
  portalCode: OfficialPortalCode;
  requiresCredentials: boolean;
  vaultEntryId: string | null;
  usernamePlain: string | null;
  secretPlain: string | null;
}

export interface PortalIpcDeps {
  ipcMain: Pick<IpcMain, 'handle'>;
  portalManager: PortalViewManager;
  getDownloadsRootPath: () => string;
  resolveClientMeta?: (
    clientId: string,
  ) => Promise<ClientFolderMeta | null> | ClientFolderMeta | null;
  openFolderInOs?: (dirPath: string) => Promise<string>;
  openExternal?: (url: string) => Promise<void>;
  waitAfterSubmitMs?: number;
  requestInjectPayload?: (payload: {
    clientId: string;
    portalCode: OfficialPortalCode;
    dualChoice?: 'RNP_OSCE' | 'SENCICO';
    preferAlternative?: boolean;
    forceReinject?: boolean;
    isReinject?: boolean;
    reinjectReason?: string;
  }) => Promise<PortalInjectServerPayload>;
  getPortalsManifest?: () => Promise<PortalsConfigManifest>;
  getServerIdentityPubPem?: () => string | null;
  patchVaultHealth?: (
    vaultEntryId: string,
    status: 'OK' | 'RECHAZADA',
    reason?: string | null,
  ) => Promise<void>;
  onCaptchaDetected?: (detail: { viewId: string; clientId: string }) => void;
}

async function defaultOpenFolder(dirPath: string): Promise<string> {
  const { shell } = await import('electron');
  return shell.openPath(dirPath);
}

async function defaultOpenExternal(url: string): Promise<void> {
  const { shell } = await import('electron');
  await shell.openExternal(url);
}

function asWebContentsLike(wc: unknown): WebContentsLike | null {
  if (typeof wc === 'object' && wc !== null && 'mainFrame' in wc) {
    return wc as WebContentsLike;
  }
  return null;
}

/** Registra de forma aislada los canales IPC de WebContentsView, Inyeccion Ciega y carpetas cliente. */
export function registerPortalIpcHandlers(deps: PortalIpcDeps): void {
  const { ipcMain, portalManager } = deps;
  const activeViewMeta = new Map<
    string,
    {
      clientId: string;
      portalCode: OfficialPortalCode;
      dualChoice?: 'RNP_OSCE' | 'SENCICO';
      preferAlternative?: boolean;
    }
  >();

  const runBlindInjection = async (
    viewId: string,
    inject: PortalInjectServerPayload,
    manifest: PortalsConfigManifest,
  ): Promise<
    'AUTHENTICATED' | 'ALREADY_AUTHENTICATED' | 'CAPTCHA_REQUIRED' | 'CREDENTIALS_REJECTED'
  > => {
    const portalDef = manifest.portals.find((p) => p.portalCode === inject.portalCode);
    const shouldPrefillPublicRuc =
      !inject.requiresCredentials &&
      portalDef?.authMode === 'PUBLIC_RUC' &&
      portalDef.loginSteps.length > 0 &&
      Boolean(inject.ruc);
    if (!inject.requiresCredentials && !shouldPrefillPublicRuc) return 'AUTHENTICATED';
    const webContents = asWebContentsLike(portalManager.getWebContentsForView(viewId));
    const serverPubPem = deps.getServerIdentityPubPem?.();
    if (!webContents || !serverPubPem) {
      return 'AUTHENTICATED';
    }
    const secretBuf = inject.secretPlain ? Buffer.from(inject.secretPlain, 'utf8') : null;
    inject.secretPlain = null;
    const waitMs = deps.waitAfterSubmitMs ?? 600;
    const res = await executeBlindAutoLogin({
      viewId,
      webContents,
      manifest,
      serverIdentityPubPem: serverPubPem,
      isPublicLookup: !inject.requiresCredentials,
      waitAfterSubmit:
        waitMs > 0 ? () => new Promise((resolve) => setTimeout(resolve, waitMs)) : undefined,
      payload: {
        clientId: inject.clientId,
        ruc: inject.ruc,
        portalCode: inject.portalCode,
        vaultEntryId: inject.vaultEntryId,
        usernamePlain: inject.usernamePlain,
        secretBuffer: secretBuf,
      },
      onHealthUpdate: async (status, reason) => {
        if (inject.requiresCredentials && inject.vaultEntryId) {
          await deps.patchVaultHealth?.(inject.vaultEntryId, status, reason);
        }
      },
      onCaptchaDetected: () => {
        deps.onCaptchaDetected?.({ viewId, clientId: inject.clientId });
      },
    });
    if (res.status === 'FAILED') {
      throw new Error(res.message);
    }
    return res.status;
  };

  ipcMain.handle(
    IPC_CHANNELS.PORTAL_LAUNCH_BLIND,
    async (_evt: IpcMainInvokeEvent, raw: unknown) => {
      const parsed = PortalLaunchBlindRequestSchema.parse(raw);
      if (!deps.requestInjectPayload || !deps.getPortalsManifest) {
        throw new Error('PORTAL_INJECTION_BACKEND_UNAVAILABLE');
      }
      const [manifest, inject] = await Promise.all([
        deps.getPortalsManifest(),
        deps.requestInjectPayload({
          clientId: parsed.clientId,
          portalCode: parsed.portalCode,
          dualChoice: parsed.dualChoice,
          preferAlternative: parsed.preferAlternative,
        }),
      ]);
      const portalDef = manifest.portals.find((p) => p.portalCode === parsed.portalCode);
      if (!portalDef) {
        throw new Error(`Portal ${parsed.portalCode} no encontrado en manifiesto firmado.`);
      }
      let targetUrl = portalDef.launchUrl;
      let targetDomains = [...portalDef.allowedDomains];
      let webmailResolution: ReturnType<typeof resolveWebmailLaunchConfig> | undefined;
      if (parsed.portalCode === 'EXT_RNP_OSCE_SENCICO' && parsed.dualChoice === 'SENCICO') {
        targetUrl = 'https://wsaportes.sencico.gob.pe/';
      } else if (parsed.portalCode === 'EXT_EMAIL_CLIENTE') {
        webmailResolution = resolveWebmailLaunchConfig(inject.usernamePlain, portalDef);
        targetUrl = webmailResolution.launchUrl;
        targetDomains = webmailResolution.allowedDomains;
      }
      const opened = await portalManager.openOrActivateTab({
        viewId: parsed.viewId,
        clientId: parsed.clientId,
        ruc: inject.ruc,
        razonSocial: inject.razonSocial,
        portalCode: parsed.portalCode,
        url: targetUrl,
        allowedDomains: targetDomains,
      });
      activeViewMeta.set(opened.viewId, {
        clientId: parsed.clientId,
        portalCode: parsed.portalCode,
        dualChoice: parsed.dualChoice,
        preferAlternative: parsed.preferAlternative,
      });
      const status = await runBlindInjection(opened.viewId, inject, manifest);
      return {
        ...opened,
        status,
        inlinePdfUrl: null,
        ...(webmailResolution ? { webmailResolution } : {}),
      };
    },
  );

  ipcMain.handle(
    IPC_CHANNELS.PORTAL_REINJECT_CREDENTIALS,
    async (_evt: IpcMainInvokeEvent, raw: unknown) => {
      const parsed = PortalReinjectIpcRequestSchema.parse(raw);
      const meta = activeViewMeta.get(parsed.viewId);
      if (!meta || !deps.requestInjectPayload || !deps.getPortalsManifest) {
        throw new Error(`No existe sesion activa re-inyectable para ${parsed.viewId}.`);
      }
      const [manifest, inject] = await Promise.all([
        deps.getPortalsManifest(),
        deps.requestInjectPayload({
          ...meta,
          isReinject: true,
          forceReinject: parsed.forceReinject,
          reinjectReason: parsed.reason,
        }),
      ]);
      const status = await runBlindInjection(parsed.viewId, inject, manifest);
      return {
        ok: status === 'AUTHENTICATED' || status === 'ALREADY_AUTHENTICATED',
        status: status === 'ALREADY_AUTHENTICATED' ? 'AUTHENTICATED' : status,
      };
    },
  );

  ipcMain.handle(IPC_CHANNELS.PORTAL_RESIZE_BOUNDS, (_evt: IpcMainInvokeEvent, raw: unknown) => {
    const parsed = PortalResizeBoundsRequestSchema.parse(raw);
    portalManager.resizeBounds(parsed);
  });

  ipcMain.handle(
    IPC_CHANNELS.PORTAL_SET_OVERLAY_STATE,
    (_evt: IpcMainInvokeEvent, raw: unknown) => {
      const parsed = PortalSetOverlayStateRequestSchema.parse(raw);
      portalManager.setOverlayState(parsed.occluded);
    },
  );

  ipcMain.handle(
    IPC_CHANNELS.PORTAL_SET_WORKSPACE_VISIBLE,
    (_evt: IpcMainInvokeEvent, raw: unknown) => {
      const parsed = PortalSetWorkspaceVisibleRequestSchema.parse(raw);
      portalManager.setWorkspaceVisible(parsed.visible);
    },
  );

  ipcMain.handle(
    IPC_CHANNELS.PORTAL_NAVIGATE_ACTION,
    async (_evt: IpcMainInvokeEvent, raw: unknown) => {
      const parsed = PortalNavigateActionRequestSchema.parse(raw);
      const openExt = deps.openExternal ?? defaultOpenExternal;
      return portalManager.navigateAction(parsed.viewId, parsed.action, parsed.targetUrl, openExt);
    },
  );

  ipcMain.handle(IPC_CHANNELS.PORTAL_SWITCH_TAB, (_evt: IpcMainInvokeEvent, raw: unknown) => {
    const parsed = PortalSwitchTabRequestSchema.parse(raw);
    return portalManager.switchTab(parsed.target);
  });

  ipcMain.handle(IPC_CHANNELS.PORTAL_CLOSE_VIEW, (_evt: IpcMainInvokeEvent, raw: unknown) => {
    const parsed = PortalViewActionRequestSchema.parse(raw);
    activeViewMeta.delete(parsed.viewId);
    return portalManager.closeTab(parsed.viewId);
  });

  ipcMain.handle(
    IPC_CHANNELS.PORTAL_ARCHIVE_INLINE_PDF,
    (_evt: IpcMainInvokeEvent, raw: unknown) => {
      const parsed = PortalArchiveInlinePdfRequestSchema.parse(raw);
      return portalManager.archiveInlinePdfForView(parsed.viewId, parsed.pdfUrl);
    },
  );

  ipcMain.handle(
    IPC_CHANNELS.PORTAL_OPEN_CLIENT_FOLDER,
    async (_evt: IpcMainInvokeEvent, raw: unknown) => {
      const parsed = PortalOpenClientFolderRequestSchema.parse(raw);
      const rootPath = deps.getDownloadsRootPath();
      const meta = (await deps.resolveClientMeta?.(parsed.clientId)) ?? {
        ruc: null,
        razonSocial: `CLIENTE_${parsed.clientId.slice(0, 8)}`,
      };
      const canonical = buildCanonicalDownloadPath({
        rootPath,
        ruc: meta.ruc,
        razonSocial: meta.razonSocial,
        fileName: 'expediente.tmp',
      });
      const clientDir = path.dirname(path.dirname(path.dirname(canonical.fullPath)));
      if (!isPathStrictlyInsideRoot(rootPath, clientDir)) {
        throw new Error('Ruta de carpeta cliente bloqueada fuera de Carpeta_Estudio.');
      }
      fs.mkdirSync(clientDir, { recursive: true });
      const opener = deps.openFolderInOs ?? defaultOpenFolder;
      const errMsg = await opener(clientDir);
      if (errMsg) {
        throw new Error(`No se pudo abrir carpeta del cliente: ${errMsg}`);
      }
      return clientDir;
    },
  );
}

/** Construye adaptadores Portal <-> MainApiProxyService sin acoplar detalles HTTP en main/index.ts. */
export function buildPortalProxyCallbacks(input: {
  requestApi: <T = unknown>(req: {
    method: 'GET' | 'POST' | 'PATCH';
    path: string;
    body?: unknown;
  }) => Promise<{ ok: boolean; status: number; data: T }>;
  getServerIdentityPubPem: () => string | null;
  onCaptchaDetected: (detail: { viewId: string; clientId: string }) => void;
}): Omit<PortalIpcDeps, 'ipcMain' | 'portalManager' | 'getDownloadsRootPath'> {
  return {
    getServerIdentityPubPem: input.getServerIdentityPubPem,
    onCaptchaDetected: input.onCaptchaDetected,
    resolveClientMeta: async (clientId) => {
      const res = await input.requestApi<{ ruc?: string | null; razonSocial?: string }>({
        method: 'GET',
        path: `/api/v1/clients/${encodeURIComponent(clientId)}`,
      });
      return res.ok && res.data.razonSocial
        ? { ruc: res.data.ruc ?? null, razonSocial: res.data.razonSocial }
        : null;
    },
    getPortalsManifest: async () => {
      const res = await input.requestApi<PortalsConfigManifest & { error?: string }>({
        method: 'GET',
        path: '/api/v1/portals/config',
      });
      if (!res.ok) throw new Error(res.data.error ?? 'No se pudo obtener manifiesto de portales.');
      return res.data;
    },
    requestInjectPayload: async (payload) => {
      const res = await input.requestApi<PortalInjectServerPayload & { error?: string }>({
        method: 'POST',
        path: `/api/v1/vault/client/${encodeURIComponent(payload.clientId)}/inject-payload`,
        body: {
          portalCode: payload.portalCode,
          dualChoice: payload.dualChoice,
          preferAlternative: payload.preferAlternative,
          forceReinject: payload.forceReinject,
          isReinject: payload.isReinject,
          reinjectReason: payload.reinjectReason,
        },
      });
      if (!res.ok) throw new Error(res.data.error ?? `Fallo inject-payload (HTTP ${res.status})`);
      return res.data;
    },
    patchVaultHealth: async (vaultEntryId, status, reason) => {
      await input.requestApi({
        method: 'PATCH',
        path: `/api/v1/vault/entries/${encodeURIComponent(vaultEntryId)}/health`,
        body: {
          healthStatus: status,
          updateLastLogin: status === 'OK',
          reason: reason ?? undefined,
        },
      });
    },
  };
}
