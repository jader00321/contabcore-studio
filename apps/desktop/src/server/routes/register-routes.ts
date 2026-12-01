import type { FastifyInstance } from 'fastify';
import type { ServerRuntimeContext } from '../auth/auth-middleware';
import type { TempPassService } from '../vault/temp-pass-service';
import { registerAuthPairingRoutes } from './auth-pairing.routes';
import { registerBackupsRoutes } from './backups.routes';
import { registerClientsRoutes } from './clients.routes';
import { registerDiagnosticsRoutes } from './diagnostics.routes';
import { registerHierarchyRoutes } from './hierarchy.routes';
import { registerImporterRoutes } from './importer.routes';
import { registerLicenseRoutes } from './license.routes';
import { registerOperationsCampaignsRoutes } from './operations-campaigns.routes';
import { registerPassesRoutes } from './passes.routes';
import { registerPortabilityRoutes } from './portability.routes';
import { registerPortalsDownloadsRoutes } from './portals-downloads.routes';
import { registerStudioUsersRoutes } from './studio-users.routes';
import { registerSyncRoutes } from './sync.routes';
import { registerUpdatesRoutes } from './updates.routes';
import { registerVaultBaseRoutes } from './vault-base.routes';

/** Registra de manera modular todas las rutas HTTP REST de la API embebida v1. */
export async function registerAllServerRoutes(
  app: FastifyInstance,
  ctx: ServerRuntimeContext,
  tempPassService: TempPassService,
): Promise<void> {
  const modules = [
    registerAuthPairingRoutes,
    registerStudioUsersRoutes,
    registerLicenseRoutes,
    registerClientsRoutes,
    registerVaultBaseRoutes,
    (instance: FastifyInstance, runtimeCtx: ServerRuntimeContext) =>
      registerPassesRoutes(instance, runtimeCtx, tempPassService),
    registerImporterRoutes,
    registerOperationsCampaignsRoutes,
    registerHierarchyRoutes,
    registerPortalsDownloadsRoutes,
    registerUpdatesRoutes,
    registerPortabilityRoutes,
    registerSyncRoutes,
    registerBackupsRoutes,
    registerDiagnosticsRoutes,
  ];
  for (const register of modules) {
    await app.register(async (instance) => register(instance, ctx));
  }
}
