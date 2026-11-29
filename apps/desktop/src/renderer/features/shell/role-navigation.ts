import {
  AppWindow,
  CalendarCheck2,
  Database,
  FileCheck2,
  FileSpreadsheet,
  GitBranch,
  LayoutGrid,
  Settings2,
  type LucideIcon,
} from 'lucide-react';
import type { UserRole } from '@contabcore/shared';
import type { AppRouteId } from '../../hooks/useAuthSessionStore';

export interface ShellNavItem {
  id: AppRouteId;
  label: string;
  description: string;
  icon: LucideIcon;
  allowedRoles: readonly UserRole[];
}

export const SHELL_NAV_CATALOG: readonly ShellNavItem[] = [
  {
    id: 'board',
    label: 'Tablero 0-9',
    description: 'Cartera operativa agrupada por ultimo digito SUNAT',
    icon: LayoutGrid,
    allowedRoles: ['SUPERADMIN', 'OPERATIONAL_ADMIN', 'TRUSTED_REMOTE_ADMIN', 'ACCOUNTANT_WORKER'],
  },
  {
    id: 'workspace',
    label: 'Multi-Sesion',
    description: 'Pestanas aisladas WebContentsView y 18 portales tributarios',
    icon: AppWindow,
    allowedRoles: ['SUPERADMIN', 'OPERATIONAL_ADMIN', 'TRUSTED_REMOTE_ADMIN', 'ACCOUNTANT_WORKER'],
  },
  {
    id: 'campaigns',
    label: 'Campanas y Semaforo',
    description: 'Cronogramas SUNAT, vencimientos e historial de constancias',
    icon: CalendarCheck2,
    allowedRoles: ['SUPERADMIN', 'OPERATIONAL_ADMIN', 'TRUSTED_REMOTE_ADMIN', 'ACCOUNTANT_WORKER'],
  },
  {
    id: 'hierarchy',
    label: 'Centro Jerarquico',
    description: 'Pases temporales, hallazgos escalados y ordenes directas',
    icon: GitBranch,
    allowedRoles: ['SUPERADMIN', 'OPERATIONAL_ADMIN', 'TRUSTED_REMOTE_ADMIN', 'ACCOUNTANT_WORKER'],
  },
  {
    id: 'importer',
    label: 'Importador Excel',
    description: 'Asistente universal ExcelJS, saneamiento y consola de duplicados',
    icon: FileSpreadsheet,
    allowedRoles: ['SUPERADMIN', 'OPERATIONAL_ADMIN'],
  },
  {
    id: 'admin',
    label: 'Administracion y Backups',
    description: 'Marca blanca, dispositivos emparejados y triple respaldo .ccbak',
    icon: Settings2,
    allowedRoles: ['SUPERADMIN', 'OPERATIONAL_ADMIN'],
  },
  {
    id: 'audit',
    label: 'Auditoria Inmutable',
    description: 'Bitacora append-only y verificador criptografico SHA-256',
    icon: FileCheck2,
    allowedRoles: ['SUPERADMIN', 'OPERATIONAL_ADMIN'],
  },
  {
    id: 'sqlite-console',
    label: 'Consola SQLite',
    description: 'Diagnostico WAL, checksums y mantenimiento tecnico',
    icon: Database,
    allowedRoles: ['SUPERADMIN', 'TECH_SUPPORT'],
  },
];

/** Retorna los modulos estrictamente permitidos para el rol autenticado (DOC-05 §3.2). */
export function getVisibleNavItemsForRole(role: UserRole): ShellNavItem[] {
  return SHELL_NAV_CATALOG.filter((item) => item.allowedRoles.includes(role));
}
