import { z } from 'zod';
import {
  PLAME_MODES,
  SEMAPHORE_STATUSES,
  TAX_REGIMES,
  type PlameMode,
  type SemaphoreStatus,
  type TaxRegime,
} from '../tax/constants';

export const SUNAT_SCHEDULE_TYPES = [
  'GENERAL',
  'BUENOS_CONTRIBUYENTES',
  'PLAME',
  'SIRE',
  'RENTA_ANUAL',
] as const;
export type SunatScheduleType = (typeof SUNAT_SCHEDULE_TYPES)[number];
export const SunatScheduleTypeSchema = z.enum(SUNAT_SCHEDULE_TYPES);

export const CAMPAIGN_TYPES = [
  'PDT_621_SIRE',
  'PLAME_AFP_ONP',
  'RENTA_ANUAL',
  'BENEFICIARIO_FINAL',
  'BUZON_SUNAT_SUNAFIL',
  'PERSONALIZADA',
] as const;
export type CampaignType = (typeof CAMPAIGN_TYPES)[number];
export const CampaignTypeSchema = z.enum(CAMPAIGN_TYPES);

export const CAMPAIGN_STATUSES = ['ACTIVA', 'CERRADA', 'ARCHIVADA'] as const;
export type CampaignStatus = (typeof CAMPAIGN_STATUSES)[number];
export const CampaignStatusSchema = z.enum(CAMPAIGN_STATUSES);

export const CAMPAIGN_ITEM_STATUSES = [
  'PENDIENTE',
  'EN_PROCESO',
  'PRESENTADO',
  'NO_APLICA',
  'OBSERVADO',
] as const;
export type CampaignItemStatus = (typeof CAMPAIGN_ITEM_STATUSES)[number];
export const CampaignItemStatusSchema = z.enum(CAMPAIGN_ITEM_STATUSES);
export const SemaphoreStatusSchema = z.enum(SEMAPHORE_STATUSES);

/** Valida un periodo mensual YYYY-MM con ano 2020..2100 y mes 01..12. */
export function isValidPeriodYm(value: string): boolean {
  const m = /^(\d{4})-(\d{2})$/.exec(value);
  if (!m) return false;
  const year = Number(m[1]);
  const month = Number(m[2]);
  return year >= 2020 && year <= 2100 && month >= 1 && month <= 12;
}

/** Valida una fecha calendario ISO YYYY-MM-DD verificando dias reales del mes y bisiestos. */
export function isValidIsoCalendarDate(value: string): boolean {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!m) return false;
  const [year, month, day] = [Number(m[1]), Number(m[2]), Number(m[3])];
  if (year < 2020 || year > 2100 || month < 1 || month > 12 || day < 1 || day > 31) return false;
  const dt = new Date(Date.UTC(year, month - 1, day));
  return dt.getUTCFullYear() === year && dt.getUTCMonth() + 1 === month && dt.getUTCDate() === day;
}

const PeriodYmSchema = z.string().trim().refine(isValidPeriodYm, 'Periodo esperado AAAA-MM.');
const IsoDateSchema = z
  .string()
  .trim()
  .refine(isValidIsoCalendarDate, 'Fecha esperada AAAA-MM-DD.');

export const UpsertSunatScheduleEntrySchema = z.object({
  fiscalYear: z.number().int().min(2020).max(2100).optional(),
  periodYm: PeriodYmSchema,
  scheduleType: SunatScheduleTypeSchema,
  ultimoDigito: z.number().int().min(0).max(9),
  dueDate: IsoDateSchema,
});
export type UpsertSunatScheduleEntry = z.infer<typeof UpsertSunatScheduleEntrySchema>;

export const BulkImportSchedulesRequestSchema = z.object({
  entries: z.array(UpsertSunatScheduleEntrySchema).min(1).max(2000),
});
export type BulkImportSchedulesRequest = z.infer<typeof BulkImportSchedulesRequestSchema>;

export const ImportSchedulesCsvRequestSchema = z.object({ csvText: z.string().trim().min(1) });
export type ImportSchedulesCsvRequest = z.infer<typeof ImportSchedulesCsvRequestSchema>;

export interface SunatScheduleDto {
  id: string;
  fiscalYear: number;
  periodYm: string;
  scheduleType: SunatScheduleType;
  ultimoDigito: number;
  dueDate: string;
  updatedBy: string | null;
  updatedAt: string;
  syncSeq: number;
}

export const CampaignTargetFilterSchema = z.object({
  regimenes: z.array(z.enum(TAX_REGIMES)).min(1).optional(),
  tagIds: z.array(z.string().trim().min(1)).min(1).optional(),
  clientIds: z.array(z.string().trim().min(1)).min(1).optional(),
});
export type CampaignTargetFilter = z.infer<typeof CampaignTargetFilterSchema>;

export const CreateCampaignRequestSchema = z.object({
  name: z.string().trim().min(1).max(160),
  campaignType: CampaignTypeSchema,
  periodYm: PeriodYmSchema,
  scheduleType: SunatScheduleTypeSchema.optional(),
  targetFilter: CampaignTargetFilterSchema.optional(),
});
export type CreateCampaignRequest = z.infer<typeof CreateCampaignRequestSchema>;

export const LinkCampaignEvidenceRequestSchema = z.object({
  downloadId: z.string().trim().min(1).optional(),
  orderNumber: z.string().trim().max(80).nullable().optional(),
  note: z.string().trim().max(500).nullable().optional(),
});
export type LinkCampaignEvidenceRequest = z.infer<typeof LinkCampaignEvidenceRequestSchema>;

export const UpdateCampaignItemStatusSchema = z.object({
  status: z.enum(['PENDIENTE', 'EN_PROCESO', 'NO_APLICA', 'OBSERVADO']),
  note: z.string().trim().max(500).nullable().optional(),
});
export type UpdateCampaignItemStatusRequest = z.infer<typeof UpdateCampaignItemStatusSchema>;

export const Board09QuerySchema = z.object({
  periodYm: PeriodYmSchema.optional(),
  scheduleType: SunatScheduleTypeSchema.optional(),
  campaignId: z.string().trim().min(1).optional(),
  ultimoDigito: z.coerce.number().int().min(0).max(9).optional(),
  regimen: z.enum(TAX_REGIMES).optional(),
  assignedUserId: z.string().trim().min(1).optional(),
  tagId: z.string().trim().min(1).optional(),
  sireAfecto: z.enum(['0', '1', 'true', 'false']).optional(),
  esPrico: z.enum(['0', '1', 'true', 'false']).optional(),
  search: z.string().trim().max(120).optional(),
});
export type Board09Query = z.infer<typeof Board09QuerySchema>;

export const CampaignItemsQuerySchema = z.object({
  semaphoreStatus: SemaphoreStatusSchema.optional(),
  ultimoDigito: z.coerce.number().int().min(0).max(9).optional(),
  assignedUserId: z.string().trim().min(1).optional(),
  search: z.string().trim().max(120).optional(),
});
export type CampaignItemsQuery = z.infer<typeof CampaignItemsQuerySchema>;

export const SemaphoreSummaryDtoSchema = z.object({
  total: z.number().int().min(0),
  presentado: z.number().int().min(0),
  noAplica: z.number().int().min(0),
  pendienteLejano: z.number().int().min(0),
  porVencer: z.number().int().min(0),
  criticoHoy: z.number().int().min(0),
  vencido: z.number().int().min(0),
  completionPercent: z.number().min(0).max(100),
});
export type SemaphoreSummaryDto = z.infer<typeof SemaphoreSummaryDtoSchema>;

export interface CampaignDto {
  id: string;
  name: string;
  campaignType: CampaignType;
  periodYm: string;
  status: CampaignStatus;
  targetFilter: CampaignTargetFilter;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
  syncSeq: number;
  summary: SemaphoreSummaryDto;
}

export interface CampaignItemDto {
  id: string;
  campaignId: string;
  clientId: string;
  ruc: string | null;
  ultimoDigito: number | null;
  razonSocial: string;
  regimen: TaxRegime;
  plameMode: PlameMode;
  sireAfecto: boolean;
  esPrico: boolean;
  assignedUserId: string | null;
  dueDate: string | null;
  daysUntilDue: number | null;
  status: CampaignItemStatus;
  semaphoreStatus: SemaphoreStatus;
  downloadId: string | null;
  downloadFileName: string | null;
  downloadRelativePath: string | null;
  ordenNumero: string | null;
  note: string | null;
  completedBy: string | null;
  completedAt: string | null;
  updatedAt: string;
  syncSeq: number;
}

export interface Board09ClientRowDto {
  clientId: string;
  ruc: string | null;
  ultimoDigito: number | null;
  razonSocial: string;
  regimen: TaxRegime;
  plameMode: (typeof PLAME_MODES)[number];
  sireAfecto: boolean;
  esPrico: boolean;
  dueDate: string | null;
  daysUntilDue: number | null;
  itemStatus: CampaignItemStatus;
  semaphoreStatus: SemaphoreStatus;
}

export interface Board09DigitGroupDto {
  digit: number;
  officialDueDate: string | null;
  pricoDueDate: string | null;
  summary: SemaphoreSummaryDto;
  clients: Board09ClientRowDto[];
}

export interface Board09SummaryDto {
  periodYm: string;
  scheduleType: SunatScheduleType;
  generatedAtLima: string;
  summary: SemaphoreSummaryDto;
  groups: Board09DigitGroupDto[];
  withoutDigit: Board09ClientRowDto[];
}
