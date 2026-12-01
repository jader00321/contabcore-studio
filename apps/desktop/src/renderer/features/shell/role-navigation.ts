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
    description: 'Cartera operativa agrupada por último dígito SUNAT',
    icon: LayoutGrid,
    allowedRoles: ['SUPERADMIN', 'OPERATIONAL_ADMIN', 'TRUSTED_REMOTE_ADMIN', 'ACCOUNTANT_WORKER'],
  },
  {
    id: 'workspace',
    label: 'Multi-Sesión',
    description: 'Pestañas aisladas de portales SUNAT y plataformas externas',
    icon: AppWindow,
    allowedRoles: ['SUPERADMIN', 'OPERATIONAL_ADMIN', 'TRUSTED_REMOTE_ADMIN', 'ACCOUNTANT_WORKER'],
  },
  {
    id: 'campaigns',
    label: 'Campañas y Semáforo',
    description: 'Cronogramas SUNAT, vencimientos e historial de constancias',
    icon: CalendarCheck2,
    allowedRoles: ['SUPERADMIN', 'OPERATIONAL_ADMIN', 'TRUSTED_REMOTE_ADMIN', 'ACCOUNTANT_WORKER'],
  },
  {
    id: 'hierarchy',
    label: 'Centro Jerárquico',
    description: 'Pases temporales, hallazgos escalados y órdenes directas',
    icon: GitBranch,
    allowedRoles: ['SUPERADMIN', 'OPERATIONAL_ADMIN', 'TRUSTED_REMOTE_ADMIN', 'ACCOUNTANT_WORKER'],
  },
  {
    id: 'importer',
    label: 'Importador Excel',
    description: 'Asistente de importación de Excel, limpieza automática y revisión de duplicados',
    icon: FileSpreadsheet,
    allowedRoles: ['SUPERADMIN', 'OPERATIONAL_ADMIN'],
  },
  {
    id: 'admin',
    label: 'Administración y Respaldos',
    description: 'Marca blanca, equipos autorizados y triple respaldo del estudio',
    icon: Settings2,
    allowedRoles: ['SUPERADMIN', 'OPERATIONAL_ADMIN'],
  },
  {
    id: 'audit',
    label: 'Auditoría Inmutable',
    description: 'Bitácora inalterable y verificador criptográfico de integridad',
    icon: FileCheck2,
    allowedRoles: ['SUPERADMIN', 'OPERATIONAL_ADMIN'],
  },
  {
    id: 'sqlite-console',
    label: 'Mantenimiento Técnico',
    description: 'Diagnóstico interno, integridad de base y mantenimiento controlado',
    icon: Database,
    allowedRoles: ['SUPERADMIN', 'TECH_SUPPORT'],
  },
];

/** Retorna los modulos estrictamente permitidos para el rol autenticado (DOC-05 §3.2). */
export function getVisibleNavItemsForRole(role: UserRole): ShellNavItem[] {
  return SHELL_NAV_CATALOG.filter((item) => item.allowedRoles.includes(role));
}
