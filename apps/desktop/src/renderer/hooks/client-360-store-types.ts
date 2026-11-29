import type {
  ClientLifecycleStatus,
  SemaphoreStatus,
  TempPassDuration,
  VaultPortalCode,
} from '@contabcore/shared';

export interface VaultEntryMetadata {
  id: string;
  clientId: string;
  portalCode: VaultPortalCode;
  label: string;
  usernameMasked: string | null;
  usernamePlain?: string | null;
  healthStatus: 'OK' | 'RECHAZADA' | 'SIN_VERIFICAR';
  lastLoginAt: string | null;
}

export interface ActiveTempPassRecord {
  id: string;
  clientId: string;
  vaultEntryId: string;
  status: 'PENDIENTE' | 'APROBADO' | 'RECHAZADO' | 'EXPIRADO' | 'REVOCADO';
  durationPreset: TempPassDuration;
  expiresAt: string | null;
  reason?: string;
}

export interface ClientNoteEntry {
  id: string;
  clientId: string;
  noteType: 'EXCEL_COMMENT' | 'OPERATIONAL' | 'LIFECYCLE' | 'TAX_ALERT';
  originSheet: string | null;
  originCell: string | null;
  content: string;
  createdByName?: string | null;
  createdAt: string;
}

export interface ClientLifecycleHistoryEntry {
  id: string;
  previousStatus: ClientLifecycleStatus | null;
  newStatus: ClientLifecycleStatus;
  posibleRetornoSnapshot: boolean;
  reason: string;
  changedByName: string;
  changedAt: string;
}

export interface ClientDownloadEvidence {
  id: string;
  clientId: string;
  portalCode: string;
  periodYm: string;
  fileName: string;
  relativePath: string;
  fullPath: string;
  downloadedByName: string;
  downloadedAt: string;
}

export interface ClientCampaignSummary {
  id: string;
  campaignName: string;
  periodYm: string;
  dueDate: string | null;
  semaphoreStatus: SemaphoreStatus;
  ordenNumero?: string | null;
}

export interface ClientDynamicFieldItem {
  fieldDefId: string;
  fieldKey: string;
  label: string;
  fieldType: 'TEXT' | 'NUMBER' | 'DATE' | 'BOOLEAN' | 'SELECT';
  options?: readonly string[];
  isRequired?: boolean;
  valueText: string | null;
}

export interface Client360DetailBundle {
  sireAfectoDesde?: string | null;
  acreditacionMypeFecha?: string | null;
  pdt710Estado?: 'NO_APLICA' | 'PENDIENTE' | 'PRESENTADO' | 'EXONERADO';
  rentaAnualMonto?: number | null;
  beneficiarioFinal?: boolean;
  fraccionamientoInfo?: string | null;
  direccion?: string | null;
  fechaInicio?: string | null;
  cuentasBancarias?: string | null;
  vaultEntries: VaultEntryMetadata[];
  notes: ClientNoteEntry[];
  lifecycleHistory: ClientLifecycleHistoryEntry[];
  campaigns: ClientCampaignSummary[];
  downloads: ClientDownloadEvidence[];
  dynamicFields: ClientDynamicFieldItem[];
}

export function createEmptyClient360Bundle(): Client360DetailBundle {
  return {
    pdt710Estado: 'NO_APLICA',
    rentaAnualMonto: null,
    beneficiarioFinal: false,
    vaultEntries: [],
    notes: [],
    lifecycleHistory: [],
    campaigns: [],
    downloads: [],
    dynamicFields: [],
  };
}
