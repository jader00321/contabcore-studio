export type UiTransportMode = 'LOCAL_SERVER' | 'LAN' | 'TAILSCALE' | 'OFFLINE_READONLY' | 'OFFLINE';

export const OFFLINE_READONLY_TOOLTIP = 'No disponible en Modo Contingencia — Solo Lectura';

/** Determina si el transporte actual impone Modo Contingencia estrictamente Solo Lectura. */
export function isOfflineReadOnly(
  transportMode: UiTransportMode | string | null | undefined,
): boolean {
  return transportMode === 'OFFLINE' || transportMode === 'OFFLINE_READONLY';
}

/** Construye props uniformes { disabled, title } para bloquear mutaciones offline (DOC-05 §4.2). */
export function getMutationGuardProps(
  offlineOrMode: boolean | UiTransportMode | null | undefined,
  enabledTitle?: string,
): { disabled: boolean; title?: string } {
  const offline =
    typeof offlineOrMode === 'boolean' ? offlineOrMode : isOfflineReadOnly(offlineOrMode);
  if (offline) {
    return { disabled: true, title: OFFLINE_READONLY_TOOLTIP };
  }
  return enabledTitle ? { disabled: false, title: enabledTitle } : { disabled: false };
}

/** Formatea marca relativa legible desde la ultima sincronizacion con PC Principal. */
export function formatLastSyncRelative(lastSyncAtIso: string | null, nowMs = Date.now()): string {
  if (!lastSyncAtIso) return 'sin registro previo';
  const parsed = Date.parse(lastSyncAtIso);
  if (!Number.isFinite(parsed)) return 'sin registro previo';
  const diffMin = Math.max(0, Math.floor((nowMs - parsed) / 60_000));
  if (diffMin < 1) return 'hace menos de 1 min';
  if (diffMin < 60) return `hace ${diffMin} min`;
  const diffHours = Math.floor(diffMin / 60);
  if (diffHours < 24) return `hace ${diffHours} h`;
  return `hace ${Math.floor(diffHours / 24)} d`;
}

/** Formatea horas y minutos restantes de vigencia del cache offline (TTL 72 h). */
export function formatCacheValidityRemaining(
  cacheExpiresAtIso: string | null,
  nowMs = Date.now(),
): string {
  if (!cacheExpiresAtIso) return 'TTL max 72h';
  const parsed = Date.parse(cacheExpiresAtIso);
  if (!Number.isFinite(parsed)) return 'TTL max 72h';
  const remMs = parsed - nowMs;
  if (remMs <= 0) return '0h 00m (expirado)';
  const totalMin = Math.floor(remMs / 60_000);
  const hours = Math.floor(totalMin / 60);
  const mins = totalMin % 60;
  return `${hours}h ${String(mins).padStart(2, '0')}m`;
}
