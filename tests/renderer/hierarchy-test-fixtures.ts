import type { DirectOrderDto, FindingDetailDto } from '@contabcore/shared';
import type { TempPassSummary } from '@contabcore/shared/contracts/api';
import type { BoardClientItem } from '../../apps/desktop/src/renderer/hooks/useWorkspaceStore';
import type { HierarchyUserSummaryDto } from '../../apps/desktop/src/renderer/services/hierarchy-types';
import { mkBoardClient, mkRuc } from './campaigns-test-fixtures';

export { mkBootstrap, mkUser } from './campaigns-test-fixtures';

export const H_CLIENTS: BoardClientItem[] = [
  {
    ...mkBoardClient(
      '11111111-1111-4111-8111-111111111101',
      mkRuc('2010000001'),
      'DISTRIBUIDORA OMNILIFE NORTE SAC',
    ),
    regimen: 'RG',
    plameMode: 'PLAME',
    tags: ['OMNILIFE'],
  },
  {
    ...mkBoardClient(
      '11111111-1111-4111-8111-111111111102',
      mkRuc('2010000002'),
      'AGROPIURA EXPORT SAC',
    ),
    sireAfecto: false,
    tags: ['AGRO'],
  },
];

export const TEAM_USERS: HierarchyUserSummaryDto[] = [
  {
    id: 'u-worker',
    username: 'ana',
    fullName: 'Ana Trabajadora',
    role: 'ACCOUNTANT_WORKER',
    isActive: true,
  },
  {
    id: 'u-cpa',
    username: 'cpa',
    fullName: 'Carlos Contador',
    role: 'OPERATIONAL_ADMIN',
    isActive: true,
  },
  { id: 'u-boss', username: 'jefe', fullName: 'J. Mendoza', role: 'SUPERADMIN', isActive: true },
];

export const ORDER_CRITICA: DirectOrderDto = {
  id: 'ord-1',
  issuedBy: 'u-boss',
  issuerFullName: 'J. Mendoza',
  assignedTo: 'u-worker',
  assigneeFullName: 'Ana Trabajadora',
  clientId: H_CLIENTS[0]!.id,
  clientRuc: H_CLIENTS[0]!.ruc,
  clientRazonSocial: H_CLIENTS[0]!.razonSocial,
  title: 'Pago urgente detraccion SPOT',
  instructions: 'Cancelar orden de detraccion y subir constancia PDF.',
  priority: 'CRITICA',
  status: 'EMITIDA',
  dueAt: '2026-12-01T18:00:00-05:00',
  ackedAt: null,
  completedAt: null,
  evidenceNote: null,
  evidenceDownloadId: null,
  evidenceFileName: null,
  evidenceRelativePath: null,
  createdAt: '2026-11-30T14:00:00Z',
  updatedAt: '2026-11-30T14:00:00Z',
  syncSeq: 1,
};

export const FINDING_ABIERTO: FindingDetailDto = {
  id: 'fnd-1',
  clientId: H_CLIENTS[1]!.id,
  clientRuc: H_CLIENTS[1]!.ruc,
  clientRazonSocial: H_CLIENTS[1]!.razonSocial,
  campaignItemId: null,
  reportedBy: 'u-worker',
  reporterFullName: 'Ana Trabajadora',
  triagedBy: null,
  triagerFullName: null,
  escalatedToBossBy: null,
  category: 'MULTA_TRIBUTARIA',
  severity: 'ALTA',
  status: 'ABIERTO',
  title: 'Resolucion de Multa SUNAT 084-024',
  description: 'Notificacion recibida en Buzon Electronico con plazo de 5 dias.',
  resolutionSummary: null,
  createdAt: '2026-11-30T12:00:00Z',
  updatedAt: '2026-11-30T12:00:00Z',
  closedAt: null,
  syncSeq: 1,
  comments: [],
};

export const FINDING_ESCALADO: FindingDetailDto = {
  ...FINDING_ABIERTO,
  id: 'fnd-2',
  status: 'ESCALADO_JEFE',
  triagedBy: 'u-cpa',
  triagerFullName: 'Carlos Contador',
  escalatedToBossBy: 'u-cpa',
  title: 'Fraccionamiento observado S/ 4,950',
  comments: [
    {
      id: 'cm-boss',
      findingId: 'fnd-2',
      authorUserId: 'u-cpa',
      authorFullName: 'Carlos Contador',
      authorRole: 'OPERATIONAL_ADMIN',
      visibilityScope: 'BOSS_ESCALATION_NOTE',
      body: 'Requiere autorizacion de gerencia para desistimiento.',
      createdAt: '2026-11-30T15:00:00Z',
      syncSeq: 2,
    },
  ],
};

export const PASS_PENDING: TempPassSummary = {
  id: 'pass-1',
  workerUserId: 'u-worker',
  workerFullName: 'Ana Trabajadora',
  approverUserId: null,
  clientId: H_CLIENTS[0]!.id,
  clientRuc: H_CLIENTS[0]!.ruc ?? null,
  clientRazonSocial: H_CLIENTS[0]!.razonSocial,
  vaultEntryId: 'v-1',
  vaultPortalCode: 'DETRACCIONES_BN',
  vaultLabel: 'Banco Nacion Detracciones',
  reason: 'Pago urgente SPOT cliente solicita constancia',
  durationPreset: '15_MIN',
  status: 'PENDIENTE',
  decisionNote: null,
  requestedAt: '2026-11-30T15:00:00Z',
  decidedAt: null,
  expiresAt: null,
  revokedAt: null,
  revokedBy: null,
  updatedAt: '2026-11-30T15:00:00Z',
};
