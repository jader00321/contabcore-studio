import net from 'node:net';
import os from 'node:os';
import type { ServerStatusResponse } from '@contabcore/shared';
import type Database from 'better-sqlite3';

/** Determina si una IPv4 pertenece al rango CGNAT asignado por Tailscale (100.64.0.0/10). */
export function isTailscaleCgnatIp(ip: string): boolean {
  const parts = ip.split('.').map(Number);
  return parts[0] === 100 && (parts[1] ?? 0) >= 64 && (parts[1] ?? 0) <= 127;
}

/** Detecta si una IPv4 es link-local APIPA (169.254.0.0/16) para evitar mostrar adaptadores sin DHCP. */
export function isLinkLocalIpv4(ip: string): boolean {
  const parts = ip.split('.').map(Number);
  return parts[0] === 169 && parts[1] === 254;
}

/** Recorre las interfaces activas del host devolviendo la primera IPv4 que cumpla el predicado. */
export function detectFirstIpv4(predicate: (ip: string) => boolean): string | null {
  const ifaces = os.networkInterfaces();
  for (const addrs of Object.values(ifaces)) {
    for (const addr of addrs ?? []) {
      if (
        addr.family === 'IPv4' &&
        !addr.internal &&
        net.isIPv4(addr.address) &&
        predicate(addr.address)
      ) {
        return addr.address;
      }
    }
  }
  return null;
}

/** Resuelve direcciones IPv4 LAN y Tailscale activas respetando overrides de pruebas si existen. */
export function detectLiveNetworkAddresses(options?: {
  lanHostOverride?: string | null;
  tailscaleHostOverride?: string | null;
  fallbackHost?: string;
}): { lanIp: string | null; tailscaleIp: string | null } {
  const lanIp =
    options?.lanHostOverride !== undefined
      ? options.lanHostOverride
      : (detectFirstIpv4((ip) => !isTailscaleCgnatIp(ip) && !isLinkLocalIpv4(ip)) ??
        (options?.fallbackHost && options.fallbackHost !== '0.0.0.0'
          ? options.fallbackHost
          : null));
  const tailscaleIp =
    options?.tailscaleHostOverride !== undefined
      ? options.tailscaleHostOverride
      : detectFirstIpv4(isTailscaleCgnatIp);
  return { lanIp, tailscaleIp };
}

/** Cuenta dispositivos activos no revocados registrados en la tabla paired_devices. */
export function countActivePairedDevices(db: Database.Database): number {
  const row = db
    .prepare('SELECT COUNT(*) AS cnt FROM paired_devices WHERE is_revoked = 0')
    .get() as { cnt: number } | undefined;
  return row?.cnt ?? 0;
}

/** Construye la instantanea viva de estado del servidor LAN/Tailscale para API v1 y Main Process. */
export function buildLiveServerStatusSnapshot(input: {
  db: Database.Database;
  serverState: ServerStatusResponse['serverState'];
  port: number;
  connectedClientsCount: number;
  lanHostOverride?: string | null;
  tailscaleHostOverride?: string | null;
}): ServerStatusResponse {
  const { lanIp, tailscaleIp } = detectLiveNetworkAddresses({
    lanHostOverride: input.lanHostOverride,
    tailscaleHostOverride: input.tailscaleHostOverride,
  });
  return {
    serverState: input.serverState,
    port: input.port,
    lanIp,
    tailscaleIp,
    connectedClientsCount: input.connectedClientsCount,
    pairedDevicesCount: countActivePairedDevices(input.db),
  };
}
