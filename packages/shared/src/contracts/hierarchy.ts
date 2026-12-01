import { z } from 'zod';
import { USER_ROLES, type UserRole } from '../security/roles-matrix';
import { TAX_REGIMES, type TaxRegime } from '../tax/constants';
import { isValidIsoCalendarDate, isValidPeriodYm, type SemaphoreSummaryDto } from './operations';

export const FINDING_CATEGORIES = [
  'MULTA_TRIBUTARIA',
  'NOTIFICACION_SUNAFIL',
  'DEUDA_COACTIVA',
  'CLAVE_INVALIDA',
  'DETRACCION_OBSERVADA',
  'SOLICITUD_CAMBIO_ESTADO',
  'OTRO',
] as const;
export type FindingCategory = (typeof FINDING_CATEGORIES)[number];
export const FindingCategorySchema = z.enum(FINDING_CATEGORIES);

export const FINDING_SEVERITIES = ['BAJA', 'MEDIA', 'ALTA', 'CRITICA'] as const;
export type FindingSeverity = (typeof FINDING_SEVERITIES)[number];
export const FindingSeveritySchema = z.enum(FINDING_SEVERITIES);

export const FINDING_STATUSES = [
  'ABIERTO',
  'EN_TRIAJE_CONTADOR',
  'ESCALADO_JEFE',
  'RESUELTO',
  'CERRADO',
] as const;
export type FindingStatus = (typeof FINDING_STATUSES)[number];
export const FindingStatusSchema = z.enum(FINDING_STATUSES);

export const FINDING_COMMENT_SCOPES = ['INTERNAL', 'BOSS_ESCALATION_NOTE'] as const;
export type FindingCommentScope = (typeof FINDING_COMMENT_SCOPES)[number];

export const DIRECT_ORDER_PRIORITIES = ['NORMAL', 'URGENTE', 'CRITICA'] as const;
export type DirectOrderPriority = (typeof DIRECT_ORDER_PRIORITIES)[number];
export const DirectOrderPrioritySchema = z.enum(DIRECT_ORDER_PRIORITIES);

export const DIRECT_ORDER_STATUSES = [
  'EMITIDA',
  'LEIDA',
  'EN_PROGRESO',
  'COMPLETADA',
  'CANCELADA',
] as const;
export type DirectOrderStatus = (typeof DIRECT_ORDER_STATUSES)[number];
export const DirectOrderStatusSchema = z.enum(DIRECT_ORDER_STATUSES);

export const PresenceJoinPayloadSchema = z.object({
  clientId: z.string().uuid(),
  portalCode: z.string().trim().min(2).max(80),
  userId: z.string().uuid().optional(),
  userFullName: z.string().trim().min(1).max(120).optional(),
});
export type PresenceJoinPayload = z.infer<typeof PresenceJoinPayloadSchema>;

export const PresenceLeavePayloadSchema = z.object({
  clientId: z.string().uuid(),
  portalCode: z.string().trim().min(2).max(80),
  userId: z.string().uuid().optional(),
});
export type PresenceLeavePayload = z.infer<typeof PresenceLeavePayloadSchema>;

export interface ActivePresenceSessionDto {
  socketId: string;
  userId: string;
  userDisplayName: string;
  role: UserRole;
  clientId: string;
  portalCode: string;
  startedAt: string;
}

export const CollisionCheckResponseSchema = z.object({
  clientId: z.string().uuid(),
  portalCode: z.string().min(2),
  collisionDetected: z.boolean(),
  conflictingUsers: z.array(
    z.object({
      userId: z.string().uuid(),
      userDisplayName: z.string().min(1),
      role: z.enum(USER_ROLES),
      startedAt: z.string().datetime({ offset: true }),
    }),
  ),
});
export type CollisionCheckResponse = z.infer<typeof CollisionCheckResponseSchema>;

export const CreateFindingRequestSchema = z.object({
  clientId: z.string().trim().min(1),
  campaignItemId: z.string().trim().min(1).nullable().optional(),
  category: FindingCategorySchema,
  severity: FindingSeveritySchema,
  title: z.string().trim().min(3).max(180),
  description: z.string().trim().min(5).max(2000),
});
export type CreateFindingRequest = z.infer<typeof CreateFindingRequestSchema>;

export const AddFindingCommentRequestSchema = z.object({
  body: z.string().trim().min(1).max(2000),
  visibilityScope: z.enum(FINDING_COMMENT_SCOPES).default('INTERNAL'),
});
export type AddFindingCommentRequest = z.infer<typeof AddFindingCommentRequestSchema>;

export const TriageFindingRequestSchema = z
  .object({
    action: z.enum(['REQUEST_CLARIFICATION', 'RESOLVE']).optional(),
    status: z.enum(['EN_TRIAJE_CONTADOR', 'RESUELTO', 'CERRADO']).optional(),
    comment: z.string().trim().max(2000).optional(),
    resolutionSummary: z.string().trim().max(2000).optional(),
  })
  .refine((v) => v.action !== undefined || v.status !== undefined, {
    message: 'Indique action o status.',
  })
  .refine(
    (v) =>
      v.action === 'REQUEST_CLARIFICATION' || v.status === 'EN_TRIAJE_CONTADOR'
        ? (v.comment?.trim().length ?? 0) >= 3
        : (v.resolutionSummary?.trim().length ?? v.comment?.trim().length ?? 0) >= 3,
    { message: 'Comentario o resumen de al menos 3 caracteres.' },
  );
export type TriageFindingRequest = z.infer<typeof TriageFindingRequestSchema>;

export const EscalateFindingRequestSchema = z.object({
  escalationNote: z.string().trim().min(5).max(2000),
});
export type EscalateFindingRequest = z.infer<typeof EscalateFindingRequestSchema>;

export const ResolveFindingRequestSchema = z.object({
  resolutionSummary: z.string().trim().min(5).max(2000),
  finalStatus: z.enum(['RESUELTO', 'CERRADO']).default('CERRADO'),
});
export type ResolveFindingRequest = z.infer<typeof ResolveFindingRequestSchema>;

export interface FindingCommentDto {
  id: string;
  findingId: string;
  authorUserId: string;
  authorFullName: string;
  authorRole: UserRole;
  visibilityScope: FindingCommentScope;
  body: string;
  createdAt: string;
  syncSeq: number;
}

export interface FindingDetailDto {
  id: string;
  clientId: string;
  clientRuc: string | null;
  clientRazonSocial: string;
  campaignItemId: string | null;
  reportedBy: string;
  reporterFullName: string;
  triagedBy: string | null;
  triagerFullName: string | null;
  escalatedToBossBy: string | null;
  category: FindingCategory;
  severity: FindingSeverity;
  status: FindingStatus;
  title: string;
  description: string;
  resolutionSummary: string | null;
  createdAt: string;
  updatedAt: string;
  closedAt: string | null;
  syncSeq: number;
  comments: FindingCommentDto[];
}

const DueAtSchema = z
  .string()
  .trim()
  .refine((v) => isValidIsoCalendarDate(v) || !Number.isNaN(Date.parse(v)), 'dueAt invalido.');

export const CreateDirectOrderRequestSchema = z.object({
  assignedTo: z.string().trim().min(1),
  clientId: z.string().trim().min(1).nullable().optional(),
  clientIds: z.array(z.string().trim().min(1)).min(1).max(50).optional(),
  title: z.string().trim().min(3).max(180),
  instructions: z.string().trim().min(5).max(2000),
  priority: DirectOrderPrioritySchema.default('NORMAL'),
  dueAt: DueAtSchema.nullable().optional(),
});
export type CreateDirectOrderRequest = z.infer<typeof CreateDirectOrderRequestSchema>;

export const AckDirectOrderRequestSchema = z.object({ inProgress: z.boolean().default(false) });
export type AckDirectOrderRequest = z.infer<typeof AckDirectOrderRequestSchema>;

export const CompleteDirectOrderRequestSchema = z
  .object({
    downloadId: z.string().trim().min(1).optional(),
    evidenceDownloadId: z.string().trim().min(1).optional(),
    completionNote: z.string().trim().max(2000).optional(),
    evidenceNote: z.string().trim().max(2000).optional(),
  })
  .refine(
    (v) =>
      Boolean((v.downloadId ?? v.evidenceDownloadId)?.trim()) ||
      (v.completionNote ?? v.evidenceNote ?? '').trim().length >= 5,
    { message: 'Se requiere downloadId o completionNote de al menos 5 caracteres.' },
  );
export type CompleteDirectOrderRequest = z.infer<typeof CompleteDirectOrderRequestSchema>;

export interface DirectOrderDto {
  id: string;
  issuedBy: string;
  issuerFullName: string;
  assignedTo: string;
  assigneeFullName: string;
  clientId: string | null;
  clientRuc: string | null;
  clientRazonSocial: string | null;
  title: string;
  instructions: string;
  priority: DirectOrderPriority;
  status: DirectOrderStatus;
  dueAt: string | null;
  ackedAt: string | null;
  completedAt: string | null;
  evidenceNote: string | null;
  evidenceDownloadId: string | null;
  evidenceFileName: string | null;
  evidenceRelativePath: string | null;
  createdAt: string;
  updatedAt: string;
  syncSeq: number;
}

export const ExecutiveReportQuerySchema = z.object({
  periodYm: z.string().trim().refine(isValidPeriodYm, 'Periodo esperado AAAA-MM.').optional(),
});
export type ExecutiveReportQuery = z.infer<typeof ExecutiveReportQuerySchema>;

export interface EnTramiteAlertDto {
  clientId: string;
  razonSocial: string;
  dniTitular: string | null;
  regimen: TaxRegime;
  referenceDate: string;
  ageDays: number;
  thresholdDays: number;
}

export interface ExecutiveReportDto {
  periodYm: string;
  generatedAtLima: string;
  enTramiteThresholdDays: number;
  globalSemaphore: SemaphoreSummaryDto;
  byWorker: Array<{ userId: string | null; fullName: string; summary: SemaphoreSummaryDto }>;
  byDigit: Array<{ digit: number; summary: SemaphoreSummaryDto }>;
  byRegime: Array<{ regimen: (typeof TAX_REGIMES)[number]; summary: SemaphoreSummaryDto }>;
  pendingTempPassesCount: number;
  escalatedFindingsCount: number;
  openFindingsCount: number;
  activeDirectOrdersCount: number;
  overdueDirectOrdersCount: number;
  enTramiteAlerts: EnTramiteAlertDto[];
}
