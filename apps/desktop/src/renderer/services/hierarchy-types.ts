import type {
  AddFindingCommentRequest,
  CompleteDirectOrderRequest,
  CreateDirectOrderRequest,
  CreateFindingRequest,
  DirectOrderDto,
  DirectOrderPriority,
  DirectOrderStatus,
  ExecutiveReportDto,
  FindingDetailDto,
  FindingSeverity,
  FindingStatus,
  ResolveFindingRequest,
  TempPassDuration,
  TriageFindingRequest,
  UserRole,
} from '@contabcore/shared';
import type { TempPassStatus, TempPassSummary } from '@contabcore/shared/contracts/api';
import type { ClientDownloadListItemDto } from './operations-types';

export type AssignmentRoleType = 'PRIMARY_ACCOUNTANT' | 'TRUSTED_ADMIN_SCOPE' | 'BACKUP_SUPPORT';

export interface AssignPortfolioBulkInput {
  userId: string;
  clientIds: string[];
  assignmentRole?: AssignmentRoleType;
  mode?: 'MANUAL' | 'DIGIT' | 'TAG';
  digit?: number;
  tag?: string;
}

export interface AssignPortfolioBulkResultDto {
  assignedCount: number;
  userId: string;
  assignmentRole: AssignmentRoleType;
}

export interface HierarchyUserSummaryDto {
  id: string;
  username: string;
  fullName: string;
  role: UserRole;
  isActive: boolean;
}

export interface ResolveTempPassInput {
  passId: string;
  decision: 'APROBADO' | 'RECHAZADO';
  durationPreset?: TempPassDuration;
  decisionNote?: string;
}

export interface ListTempPassesFilter {
  status?: TempPassStatus;
  clientId?: string;
  workerUserId?: string;
}

export interface ListFindingsFilter {
  status?: FindingStatus;
  severity?: FindingSeverity;
  clientId?: string;
  includeAll?: boolean;
}

export interface ListDirectOrdersFilter {
  assignedTo?: string;
  status?: DirectOrderStatus;
  priority?: DirectOrderPriority;
  clientId?: string;
}

export interface HierarchyBridgeOptions {
  baseUrl?: string;
  getAccessToken?: () => string | null;
}

export class HierarchyBridgeError extends Error {
  constructor(
    message: string,
    public readonly statusCode?: number,
    public readonly code?: string,
    public readonly details?: unknown,
  ) {
    super(message);
    this.name = 'HierarchyBridgeError';
  }
}

export interface HierarchyBridgeApi {
  listTempPasses: (filters?: ListTempPassesFilter) => Promise<TempPassSummary[]>;
  resolveTempPass: (input: ResolveTempPassInput) => Promise<TempPassSummary>;
  revokeTempPass: (passId: string, note?: string) => Promise<TempPassSummary>;
  listFindings: (filters?: ListFindingsFilter) => Promise<FindingDetailDto[]>;
  createFinding: (input: CreateFindingRequest) => Promise<FindingDetailDto>;
  addFindingComment: (
    findingId: string,
    input: AddFindingCommentRequest,
  ) => Promise<FindingDetailDto>;
  triageFinding: (findingId: string, input: TriageFindingRequest) => Promise<FindingDetailDto>;
  escalateFindingToBoss: (findingId: string, escalationNote: string) => Promise<FindingDetailDto>;
  decideEscalatedFinding: (
    findingId: string,
    input: ResolveFindingRequest,
  ) => Promise<FindingDetailDto>;
  listDirectOrders: (filters?: ListDirectOrdersFilter) => Promise<DirectOrderDto[]>;
  issueDirectOrder: (input: CreateDirectOrderRequest) => Promise<DirectOrderDto>;
  acknowledgeDirectOrder: (orderId: string, inProgress?: boolean) => Promise<DirectOrderDto>;
  completeDirectOrder: (
    orderId: string,
    input: CompleteDirectOrderRequest,
  ) => Promise<DirectOrderDto>;
  assignClientsBulk: (input: AssignPortfolioBulkInput) => Promise<AssignPortfolioBulkResultDto>;
  getExecutiveReport: (periodYm?: string) => Promise<ExecutiveReportDto>;
  listClientDownloads: (
    clientId: string,
    filters?: { periodYm?: string; portalCode?: string },
  ) => Promise<ClientDownloadListItemDto[]>;
  listTeamUsers: () => Promise<HierarchyUserSummaryDto[]>;
}

export const EMPTY_SEMAPHORE_KPI = {
  total: 0,
  presentado: 0,
  noAplica: 0,
  pendienteLejano: 0,
  porVencer: 0,
  criticoHoy: 0,
  vencido: 0,
  completionPercent: 0,
};

export const EMPTY_EXECUTIVE_REPORT: ExecutiveReportDto = {
  periodYm: '2026-11',
  generatedAtLima: '2026-11-30T12:00:00-05:00',
  enTramiteThresholdDays: 30,
  globalSemaphore: EMPTY_SEMAPHORE_KPI,
  byWorker: [],
  byDigit: [],
  byRegime: [],
  pendingTempPassesCount: 0,
  escalatedFindingsCount: 0,
  openFindingsCount: 0,
  activeDirectOrdersCount: 0,
  overdueDirectOrdersCount: 0,
  enTramiteAlerts: [],
};
