import {
  computeRucCheckDigit,
  type CampaignDto,
  type CampaignItemDto,
  type SemaphoreStatus,
  type SemaphoreSummaryDto,
} from '@contabcore/shared';
import type { AuthUserProfile } from '@contabcore/shared/contracts/api';
import type { BootstrapResponse } from '@contabcore/shared/contracts/ipc';

import type { BoardClientItem } from '../../apps/desktop/src/renderer/hooks/useWorkspaceStore';

export const mkRuc = (p10: string): string => `${p10}${computeRucCheckDigit(p10)}`;

export const mkBoardClient = (
  id: string,
  ruc: string,
  razonSocial: string,
  activePresence?: BoardClientItem['activePresence'],
): BoardClientItem => ({
  id,
  ruc,
  razonSocial,
  dniTitular: null,
  ultimoDigito: Number(ruc[10]),
  lifecycleStatus: 'ACTIVO',
  posibleRetorno: false,
  regimen: 'RMT',
  plameMode: 'NO',
  sireAfecto: true,
  esPrico: false,
  isAssignedToCurrentUser: true,
  tags: [],
  ...(activePresence ? { activePresence } : {}),
});

export const mkUser = (
  id: string,
  username: string,
  role: AuthUserProfile['role'],
): AuthUserProfile => ({
  id,
  username,
  fullName: username,
  role,
  canViewSecretsDirect: role === 'SUPERADMIN',
  secretScope: role === 'SUPERADMIN' ? 'GLOBAL' : 'NONE',
  offlineCachePolicy: role === 'TECH_SUPPORT' ? 'DISABLED' : 'FULL_READONLY',
});

export const mkBootstrap = (): BootstrapResponse => ({
  isConfigured: true,
  nodeRole: 'SERVER_MAIN',
  serverState: 'RUNNING',
  serverPort: 4820,
  appVersion: '0.1.0',
  transportMode: 'LOCAL_SERVER',
  license: {
    mode: 'PILOT_OPEN',
    lifecycleState: 'PILOT_OPEN',
    planTier: 'PILOT_OPEN',
    billingCycle: 'PILOT',
    licenseId: null,
    studioName: 'Estudio Piloto Piura',
    studioRuc: '20100070970',
    issuedAt: null,
    expiresAt: null,
    daysRemaining: null,
    graceDaysRemaining: 0,
    clockTamperDetected: false,
    hardwareMismatchWarning: false,
    features: Object.fromEntries(
      'lanSync,remoteTailscale,tempAccessPasses,offlineCache,hierarchyWorkflow,googleDriveBackup,lanAutoUpdater,whiteLabelBranding,executiveReports,auditExport,portalHotUpdates'
        .split(',')
        .map((k) => [k, true]),
    ) as BootstrapResponse['license']['features'],
  },
  studioSettingsPublic: {
    studioName: 'Estudio Piloto Piura',
    commercialBrand: 'ContabCore Studio',
    logoPath: null,
    brandAccentHex: '#1E40AF',
  },
});

export const SUMMARY_MOCK: SemaphoreSummaryDto = {
  total: 6,
  presentado: 1,
  noAplica: 1,
  pendienteLejano: 1,
  porVencer: 1,
  criticoHoy: 1,
  vencido: 1,
  completionPercent: 33,
};

export const CAMPAIGN_MOCK: CampaignDto = {
  id: 'camp-2026-11',
  name: 'PDT 621 / SIRE Nov 2026',
  campaignType: 'PDT_621_SIRE',
  periodYm: '2026-11',
  status: 'ACTIVA',
  targetFilter: {},
  createdBy: 'u-boss',
  createdAt: '2026-11-01T10:00:00Z',
  updatedAt: '2026-11-01T10:00:00Z',
  syncSeq: 1,
  summary: SUMMARY_MOCK,
};

export const mkItem = (
  idx: number,
  semaphoreStatus: SemaphoreStatus,
  razonSocial: string,
): CampaignItemDto => ({
  id: `item-${idx}`,
  campaignId: CAMPAIGN_MOCK.id,
  clientId: `00000000-0000-4000-8000-00000000010${idx}`,
  ruc: mkRuc(`201000001${idx}`),
  ultimoDigito: idx % 10,
  razonSocial,
  regimen: 'RMT',
  plameMode: 'NO',
  sireAfecto: true,
  esPrico: false,
  assignedUserId: 'u-worker',
  dueDate: '2026-11-28',
  daysUntilDue: 1,
  status:
    semaphoreStatus === 'PRESENTADO'
      ? 'PRESENTADO'
      : semaphoreStatus === 'NO_APLICA'
        ? 'NO_APLICA'
        : 'PENDIENTE',
  semaphoreStatus,
  downloadId: null,
  downloadFileName: null,
  downloadRelativePath: null,
  ordenNumero: null,
  note: null,
  completedBy: null,
  completedAt: null,
  updatedAt: '2026-11-01T10:00:00Z',
  syncSeq: idx,
});
