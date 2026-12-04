import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { AuthUserProfile } from '@contabcore/shared/contracts/api';
import type {
  BackupRestoreIpcResult,
  ClientPairingIpcRequest,
  RestoreCcbakMode,
  ServerBootstrapIpcRequest,
} from '@contabcore/shared/contracts/ipc';
import {
  ADMIN_PASSWORD_WRAP_FILENAME,
  saveVmkAdminPasswordWrapFile,
} from '../../server/crypto/admin-password-wrap';
import { saveVmkRecoveryWrapFile } from '../../server/crypto/recovery-wrap-store';
import { restoreFromCcbak } from '../../server/backups/disaster-restore';
import { generateRecoveryKey } from '../../server/crypto/recovery-key';
import { wipeBuffer } from '../../server/crypto/vault-cipher';
import type { NodeConfigStore, PersistedNodeConfig } from '../runtime/node-config-store';
import type { ServerRuntimeHost } from '../runtime/server-lifecycle';
import {
  loadOrCreateVmk,
  saveWrappedRecoveryKey,
  type DpapiBackend,
} from '../security/dpapi-vmk-store';
import type { MainApiProxyService } from './api-proxy-ipc';
import {
  loadOrCreateClientEd25519PublicKey,
  performTofuClientPairing,
} from './tofu-pairing-client';

export async function executeServerOnboardingFlow(input: {
  request: ServerBootstrapIpcRequest;
  nodeConfigStore: NodeConfigStore;
  serverRuntimeHost: ServerRuntimeHost;
  apiProxy: MainApiProxyService;
  dpapi: DpapiBackend;
}) {
  const { request, nodeConfigStore, serverRuntimeHost, apiProxy, dpapi } = input;
  const cfg = nodeConfigStore.load();
  const paths = serverRuntimeHost.getPaths();
  const recoveryKey = generateRecoveryKey();
  const { vmk } = loadOrCreateVmk(paths.vmkPath, dpapi);
  try {
    saveVmkRecoveryWrapFile(paths.keysDir, vmk, recoveryKey);
    saveVmkAdminPasswordWrapFile(paths.keysDir, vmk, request.username, request.password);
  } finally {
    wipeBuffer(vmk);
  }

  const startOut = await serverRuntimeHost.start({
    port: serverRuntimeHost.getState().port,
    backupRecoveryKey: recoveryKey,
  });
  if (!startOut.ok || !startOut.startInfo) {
    throw new Error(startOut.serverError ?? 'No se pudo iniciar el servidor embebido.');
  }
  const handle = serverRuntimeHost.getState().handle;
  if (!handle) {
    throw new Error('Handle de servidor no disponible tras arranque.');
  }

  apiProxy.setLocalServerTarget(startOut.startInfo);
  const bootRes = await apiProxy.request<{
    session?: { token?: string };
    user?: AuthUserProfile;
    studioSettingsPublic?: PersistedNodeConfig['studioSettingsPublic'];
    message?: string;
    error?: string;
  }>({
    method: 'POST',
    path: '/api/v1/studio/bootstrap',
    omitSessionToken: true,
    body: {
      studioName: request.studioName,
      studioRuc: request.studioRuc,
      commercialBrand: request.commercialBrand,
      brandAccentHex: request.brandAccentHex,
      downloadsRootPath: request.downloadsRootPath,
      admin: {
        username: request.username,
        fullName: request.fullName,
        password: request.password,
        pin: request.pin,
      },
      ...(request.techSupportPassword ? { techSupportPassword: request.techSupportPassword } : {}),
      serverDevice: {
        deviceId: cfg.deviceId,
        deviceName: cfg.deviceName,
        publicKeyEd25519: handle.tlsIdentity.serverIdentityPubBase64,
      },
    },
  });
  if (!bootRes.ok || !bootRes.data.session?.token || !bootRes.data.user) {
    throw new Error(
      bootRes.data.message ?? bootRes.data.error ?? `Error bootstrap HTTP ${bootRes.status}`,
    );
  }

  apiProxy.setSession(bootRes.data.session.token, bootRes.data.user);
  nodeConfigStore.save({
    ...cfg,
    isConfigured: true,
    nodeRole: 'SERVER_MAIN',
    serverHost: '127.0.0.1',
    serverPort: startOut.port,
    downloadsRootPath: request.downloadsRootPath,
    pinnedCertSha256: startOut.startInfo.pinnedCertSha256,
    tlsCertPem: startOut.startInfo.certificatePem,
    serverIdentityPubPem: startOut.startInfo.serverIdentityPubPem,
    lanEndpoint: startOut.startInfo.lanEndpoint,
    tailscaleEndpoint: startOut.startInfo.tailscaleEndpoint,
    studioSettingsPublic: bootRes.data.studioSettingsPublic
      ? {
          ...bootRes.data.studioSettingsPublic,
          studioRuc: bootRes.data.studioSettingsPublic.studioRuc ?? request.studioRuc,
        }
      : {
          studioName: request.studioName,
          studioRuc: request.studioRuc,
          commercialBrand: request.commercialBrand,
          logoPath: null,
          brandAccentHex: request.brandAccentHex,
        },
  });
  return { adminUser: bootRes.data.user, recoveryKey };
}

/** Ejecuta handshake TLS TOFU de cliente, verificacion pineada /health y persistencia local. */
export async function executeClientPairingFlow(input: {
  request: ClientPairingIpcRequest;
  nodeConfigStore: NodeConfigStore;
  serverRuntimeHost: ServerRuntimeHost;
  apiProxy: MainApiProxyService;
  dpapi: DpapiBackend;
  clientIdentityDir?: string;
}) {
  const { request, nodeConfigStore, serverRuntimeHost, apiProxy, dpapi } = input;
  const cfg = nodeConfigStore.load();
  const idDir = input.clientIdentityDir ?? serverRuntimeHost.getPaths().identityDir;
  const publicKeyEd25519 = loadOrCreateClientEd25519PublicKey(idDir, dpapi);
  const paired = await performTofuClientPairing({
    host: request.host,
    port: request.port,
    pairingCode: request.pairingCode,
    deviceId: cfg.deviceId,
    deviceName: cfg.deviceName,
    nodeRole: request.nodeRole,
    publicKeyEd25519,
  });

  apiProxy.setTarget({
    baseUrl: `https://${request.host}:${request.port}`,
    pinnedCertPem: paired.certificatePem,
    pinnedCertSha256: paired.pinnedCertSha256,
    serverIdentityPubPem: paired.serverIdentityPubPem,
    signedEndpoints: paired.endpoints,
    allowedHosts: [request.host],
  });
  const health = await apiProxy.request({
    method: 'GET',
    path: '/api/v1/health',
    omitSessionToken: true,
  });
  if (!health.ok) {
    apiProxy.setTarget(null);
    throw new Error('Fallo la verificacion TLS pineada posterior al pairing.');
  }
  nodeConfigStore.save({
    ...cfg,
    isConfigured: true,
    nodeRole: request.nodeRole,
    serverHost: request.host,
    serverPort: request.port,
    pinnedCertSha256: paired.pinnedCertSha256,
    tlsCertPem: paired.certificatePem,
    serverIdentityPubPem: paired.serverIdentityPubPem,
    lanEndpoint: paired.endpoints.lanEndpoint,
    tailscaleEndpoint: paired.endpoints.tailscaleEndpoint,
  });
  return { pinnedCertSha256: paired.pinnedCertSha256 };
}

export type ExecuteCcbakRestoreFlowInput = (
  | { mode?: 'RECOVERY_KEY'; recoveryKey: string }
  | { mode: 'ADMIN_PASSWORD'; adminUsername: string; adminPassword: string }
) & {
  filePath: string;
  nodeConfigStore: NodeConfigStore;
  serverRuntimeHost: ServerRuntimeHost;
  apiProxy: MainApiProxyService;
  dpapi: DpapiBackend;
};

/** Restaura respaldo cifrado .ccbak hacia userData/data y reinicia el servidor local WAL. */
export async function executeCcbakRestoreFlow(
  input: ExecuteCcbakRestoreFlowInput,
): Promise<BackupRestoreIpcResult> {
  const cfg = input.nodeConfigStore.load();
  const paths = input.serverRuntimeHost.getPaths();
  await input.serverRuntimeHost.stop();
  const mode: RestoreCcbakMode = input.mode ?? 'RECOVERY_KEY';
  const restoreCreds =
    mode === 'ADMIN_PASSWORD'
      ? {
          mode: 'ADMIN_PASSWORD' as const,
          adminUsername: (input as { adminUsername: string }).adminUsername,
          adminPassword: (input as { adminPassword: string }).adminPassword,
        }
      : {
          mode: 'RECOVERY_KEY' as const,
          recoveryKey: (input as { recoveryKey: string }).recoveryKey,
        };
  const restored = await restoreFromCcbak({
    ...restoreCreds,
    ccbakPath: input.filePath,
    targetDbPath: paths.dbPath,
    targetVmkDpapiPath: paths.vmkPath,
    dpapiBackend: input.dpapi,
    preRestoreBackupDir: paths.backupDir,
  });

  if (!restored.hasAdminPasswordWrap) {
    const staleAdminWrap = path.join(paths.keysDir, ADMIN_PASSWORD_WRAP_FILENAME);
    if (fs.existsSync(staleAdminWrap)) fs.rmSync(staleAdminWrap, { force: true });
  }

  const recoveryKeyPath = path.join(paths.keysDir, 'recovery_key.dpapi');
  const shouldGenerateNewRecoveryKey = mode === 'ADMIN_PASSWORD';
  const activeRecoveryKey = shouldGenerateNewRecoveryKey
    ? generateRecoveryKey()
    : (restoreCreds as { recoveryKey: string }).recoveryKey;

  saveWrappedRecoveryKey(recoveryKeyPath, activeRecoveryKey, input.dpapi);
  const { vmk: restoredVmk } = loadOrCreateVmk(paths.vmkPath, input.dpapi);
  try {
    saveVmkRecoveryWrapFile(paths.keysDir, restoredVmk, activeRecoveryKey);
  } finally {
    wipeBuffer(restoredVmk);
  }
  const startOut = await input.serverRuntimeHost.start({
    port: input.serverRuntimeHost.getState().port,
    backupRecoveryKey: activeRecoveryKey,
  });
  const handle = input.serverRuntimeHost.getState().handle;
  if (startOut.ok && startOut.startInfo) {
    input.apiProxy.setLocalServerTarget(startOut.startInfo);
    if (handle) {
      const nowIso = new Date().toISOString();
      const exDev = handle.db
        .prepare('SELECT id FROM paired_devices WHERE device_id = ?')
        .get(cfg.deviceId) as { id: string } | undefined;
      if (!exDev) {
        handle.db
          .prepare(
            "UPDATE paired_devices SET is_revoked = 1, revoked_at = ?, updated_at = ? WHERE node_role = 'SERVER_MAIN' AND is_revoked = 0",
          )
          .run(nowIso, nowIso);
        handle.db
          .prepare(
            "INSERT INTO paired_devices (id, device_id, device_name, node_role, public_key_ed25519, is_revoked, last_seen_at, app_version, created_at, updated_at, sync_seq) VALUES (?, ?, ?, 'SERVER_MAIN', ?, 0, ?, ?, ?, ?, (SELECT COALESCE(MAX(sync_seq), 0) + 1 FROM paired_devices))",
          )
          .run(
            crypto.randomUUID(),
            cfg.deviceId,
            cfg.deviceName,
            handle.tlsIdentity.serverIdentityPubBase64,
            nowIso,
            '0.1.0',
            nowIso,
            nowIso,
          );
      } else {
        handle.db
          .prepare(
            'UPDATE paired_devices SET is_revoked = 0, public_key_ed25519 = ?, last_seen_at = ?, updated_at = ? WHERE id = ?',
          )
          .run(handle.tlsIdentity.serverIdentityPubBase64, nowIso, nowIso, exDev.id);
      }
    }
  }
  input.nodeConfigStore.save({
    ...cfg,
    isConfigured: true,
    nodeRole: 'SERVER_MAIN',
    serverHost: '127.0.0.1',
    serverPort: startOut.port,
    pinnedCertSha256: startOut.startInfo?.pinnedCertSha256 ?? cfg.pinnedCertSha256,
    tlsCertPem: startOut.startInfo?.certificatePem ?? cfg.tlsCertPem,
    serverIdentityPubPem: startOut.startInfo?.serverIdentityPubPem ?? cfg.serverIdentityPubPem,
    studioSettingsPublic:
      input.serverRuntimeHost.readStudioPublicSnapshot() ?? cfg.studioSettingsPublic,
  });
  return {
    ok: true,
    message: `Respaldo restaurado (${restored.clientsCount} clientes). Reinicie sesion para continuar.`,
    ...(shouldGenerateNewRecoveryKey ? { generatedRecoveryKey: activeRecoveryKey } : {}),
  };
}
