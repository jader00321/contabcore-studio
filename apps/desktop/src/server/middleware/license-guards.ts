import type { ILicenseManager, LicenseFeatureKey } from '@contabcore/shared';
import type { FastifyReply } from 'fastify';
import type { ServerRuntimeContext } from '../auth/auth-middleware';

/** Resuelve el gestor de licencias activo en el contexto del servidor embebido. */
export function resolveLicenseManager(ctx: ServerRuntimeContext): ILicenseManager {
  return ctx.licenseManager ?? ctx.licenseProvider;
}

/**
 * Guardia Zero-Trust por feature flag comercial: responde HTTP 403 LICENSE_FEATURE_DISABLED si el plan no habilita la funcion.
 */
export function requireLicenseFeature(
  ctx: ServerRuntimeContext,
  featureKey: LicenseFeatureKey,
  reply: FastifyReply,
): boolean {
  const manager = resolveLicenseManager(ctx);
  if (!manager.hasFeature(featureKey)) {
    void reply.code(403).send({
      error: 'LICENSE_FEATURE_DISABLED',
      featureKey,
      message: `La funcion comercial '${featureKey}' no esta habilitada en la licencia actual.`,
    });
    return false;
  }
  return true;
}

/**
 * Guardia Zero-Trust de escritura: bloquea mutaciones con 403 LICENSE_CLOCK_TAMPER o 402 LICENSE_EXPIRED_READONLY.
 */
export function requireLicenseWriteAccess(ctx: ServerRuntimeContext, reply: FastifyReply): boolean {
  const manager = resolveLicenseManager(ctx);
  const status = manager.getStatus();
  if (status.clockTamperDetected) {
    void reply.code(403).send({
      error: 'LICENSE_CLOCK_TAMPER',
      message:
        'La fecha del equipo es anterior al ultimo registro operativo verificado. Ajuste la fecha del sistema o cargue una licencia actualizada.',
    });
    return false;
  }

  const graceState = manager.isGraceOrReadOnly();
  if (graceState.isReadOnly || status.lifecycleState === 'EXPIRED_READONLY') {
    void reply.code(402).send({
      error: 'LICENSE_EXPIRED_READONLY',
      message:
        'Licencia expirada en modo solo lectura (EXPIRED_READONLY). Las consultas, exportaciones y respaldos .ccbak permanecen disponibles.',
    });
    return false;
  }
  return true;
}

/**
 * Guardia Zero-Trust de cupo de dispositivos emparejados (paired_devices activos): responde HTTP 403 LICENSE_NODE_LIMIT_REACHED.
 */
export function requirePairingNodeSlot(ctx: ServerRuntimeContext, reply: FastifyReply): boolean {
  if (!requireLicenseWriteAccess(ctx, reply)) {
    return false;
  }
  const manager = resolveLicenseManager(ctx);
  const { cnt } = ctx.db
    .prepare('SELECT COUNT(*) AS cnt FROM paired_devices WHERE is_revoked = 0')
    .get() as { cnt: number };
  const allowance = manager.canPairNewDevice(cnt);
  if (!allowance.allowed) {
    void reply.code(403).send({
      error: 'LICENSE_NODE_LIMIT_REACHED',
      message:
        allowance.reason ??
        `Limite comercial de dispositivos emparejados alcanzado (${allowance.currentCount}/${allowance.maxAllowed}).`,
      currentCount: allowance.currentCount,
      maxAllowed: allowance.maxAllowed,
    });
    return false;
  }
  return true;
}
