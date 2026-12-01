import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { AuthUserProfile } from '@contabcore/shared/contracts/api';
import type {
  ClientPairingIpcRequest,
  ServerBootstrapIpcRequest,
} from '@contabcore/shared/contracts/ipc';
import { restoreFromCcbak } from '../../server/backups/disaster-restore';
import { generateRecoveryKey, wrapVmkWithRecoveryKey } from '../../server/crypto/recovery-key';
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

function saveRecoveryWrapArtifact(keysDir: string, vmk: Buffer, recoveryKey: string): void {
  const wrap = wrapVmkWithRecoveryKey(vmk, recoveryKey);
  fs.mkdirSync(keysDir, { recursive: true });
  const targetPath = path.join(keysDir, 'vmk_recovery_wrap.json');
  const tmpPath = `${targetPath}.${crypto.randomUUID()}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(wrap, null, 2), 'utf8');
  fs.renameSync(tmpPath, targetPath);
}

/** Ejecuta el bootstrap completo de PC Principal con Recovery Key 256-bit DPAPI y usuario tech. */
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
    saveRecoveryWrapArtifact(paths.keysDir, vmk, recoveryKey);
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

/** Restaura respaldo cifrado .ccbak hacia userData/data y reinicia el servidor local WAL. */
export async function executeCcbakRestoreFlow(input: {
  filePath: string;
  recoveryKey: string;
  nodeConfigStore: NodeConfigStore;
  serverRuntimeHost: ServerRuntimeHost;
  apiProxy: MainApiProxyService;
  dpapi: DpapiBackend;
}) {
  const cfg = input.nodeConfigStore.load();
  const paths = input.serverRuntimeHost.getPaths();
  await input.serverRuntimeHost.stop();
  const restored = await restoreFromCcbak({
    ccbakPath: input.filePath,
    recoveryKey: input.recoveryKey,
    targetDbPath: paths.dbPath,
    targetVmkDpapiPath: paths.vmkPath,
    dpapiBackend: input.dpapi,
    preRestoreBackupDir: paths.backupDir,
  });
  saveWrappedRecoveryKey(
    path.join(paths.keysDir, 'recovery_key.dpapi'),
    input.recoveryKey,
    input.dpapi,
  );
  const startOut = await input.serverRuntimeHost.start({
    port: input.serverRuntimeHost.getState().port,
    backupRecoveryKey: input.recoveryKey,
  });
  if (startOut.ok && startOut.startInfo) {
    input.apiProxy.setLocalServerTarget(startOut.startInfo);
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
  };
}
