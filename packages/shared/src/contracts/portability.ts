import { z } from 'zod';
import { isValidIsoCalendarDate, isValidPeriodYm, SunatScheduleTypeSchema } from './operations';

export const BRAND_ACCENT_MIN_CONTRAST_RATIO = 4.5;

export interface BrandAccentPreset {
  hex: `#${string}`;
  label: string;
}

export const CERTIFIED_BRAND_ACCENT_PALETTE: readonly BrandAccentPreset[] = [
  { hex: '#1D4ED8', label: 'Azul Contable' },
  { hex: '#1E293B', label: 'Pizarra' },
  { hex: '#047857', label: 'Esmeralda' },
  { hex: '#3730A3', label: 'Indigo' },
  { hex: '#9F1239', label: 'Borgona' },
  { hex: '#0F766E', label: 'Petroleo' },
];

function srgbChannelToLinear(channelHex: string): number {
  const srgb = Number.parseInt(channelHex, 16) / 255;
  return srgb <= 0.03928 ? srgb / 12.92 : ((srgb + 0.055) / 1.055) ** 2.4;
}

function relativeLuminance(hex: string): number | null {
  if (!/^#[0-9A-Fa-f]{6}$/.test(hex)) return null;
  const r = srgbChannelToLinear(hex.slice(1, 3));
  const g = srgbChannelToLinear(hex.slice(3, 5));
  const b = srgbChannelToLinear(hex.slice(5, 7));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/**
 * Calcula la relacion de contraste WCAG 2.1 entre dos colores hexadecimales #RRGGBB.
 */
export function calculateWcagContrastRatio(hexA: string, hexB = '#FFFFFF'): number {
  const lumA = relativeLuminance(hexA);
  const lumB = relativeLuminance(hexB);
  if (lumA === null || lumB === null) return 0;
  const brighter = Math.max(lumA, lumB);
  const darker = Math.min(lumA, lumB);
  return (brighter + 0.05) / (darker + 0.05);
}

/**
 * Verifica cumplimiento estricto WCAG AA (>= 4.5:1) para color de acento corporativo sobre fondo blanco.
 */
export function isBrandAccentWcagCompliant(hex: string, backgroundHex = '#FFFFFF'): boolean {
  return calculateWcagContrastRatio(hex, backgroundHex) >= BRAND_ACCENT_MIN_CONTRAST_RATIO;
}

export const PortableSheetProfileSchema = z.enum([
  'PRINCIPAL_ACTIVOS_BAJA',
  'EN_TRAMITE',
  'RTA_4TA',
  'ESTUDIO_EXTERNO',
  'IGNORAR',
]);

export const PortableSheetRuleSchema = z
  .object({
    profile: PortableSheetProfileSchema,
    useColorRules: z.boolean().optional(),
  })
  .strict();

export const PortableColumnMappingRuleSchema = z
  .object({
    columnIndex: z.number().int().min(1),
    rawHeader: z.string(),
    normalizedHeader: z.string(),
    target: z.string().trim().min(1).max(160),
    confidence: z.number().min(0).max(1),
    customFieldLabel: z.string().trim().min(1).max(120).optional(),
    customFieldType: z.enum(['TEXT', 'NUMBER', 'DATE', 'BOOLEAN', 'SELECT']).optional(),
  })
  .strict();

export const PortableCustomFieldDefSchema = z
  .object({
    fieldKey: z.string().regex(/^[a-z][a-z0-9_]*$/),
    label: z.string().trim().min(1).max(120),
    fieldType: z.enum(['TEXT', 'NUMBER', 'DATE', 'BOOLEAN', 'SELECT']),
    optionsJson: z.string().nullable().optional().default(null),
    isRequired: z.boolean().optional().default(false),
    displayOrder: z.number().int().min(0).optional().default(0),
  })
  .strict();
export type PortableCustomFieldDef = z.infer<typeof PortableCustomFieldDefSchema>;

export const PortableTemplateEntrySchema = z
  .object({
    name: z.string().trim().min(1).max(120),
    description: z.string().trim().max(500).nullable().optional().default(null),
    sheetRules: z.record(z.string().min(1), PortableSheetRuleSchema),
    columnMappings: z.record(z.string().min(1), z.array(PortableColumnMappingRuleSchema)),
    isDefault: z.boolean().optional().default(false),
  })
  .strict();
export type PortableTemplateEntry = z.infer<typeof PortableTemplateEntrySchema>;

export const PortableTemplatesBundleSchema = z
  .object({
    format: z.literal('CONTABCORE_TPL_V1'),
    exportedAt: z.string().datetime({ offset: true }),
    templates: z.array(PortableTemplateEntrySchema).max(200),
    customFieldDefs: z.array(PortableCustomFieldDefSchema).optional().default([]),
  })
  .strict();
export type PortableTemplatesBundle = z.infer<typeof PortableTemplatesBundleSchema>;

export const PortableScheduleEntrySchema = z
  .object({
    fiscalYear: z.number().int().min(2020).max(2100).optional(),
    periodYm: z.string().trim().refine(isValidPeriodYm, 'Periodo esperado AAAA-MM.'),
    scheduleType: SunatScheduleTypeSchema,
    ultimoDigito: z.number().int().min(0).max(9),
    dueDate: z.string().trim().refine(isValidIsoCalendarDate, 'Fecha esperada AAAA-MM-DD.'),
  })
  .strict();
export type PortableScheduleEntry = z.infer<typeof PortableScheduleEntrySchema>;

export const PortableSchedulesBundleSchema = z
  .object({
    format: z.literal('CONTABCORE_SCHED_V1'),
    fiscalYear: z.number().int().min(2020).max(2100),
    exportedAt: z.string().datetime({ offset: true }),
    entries: z.array(PortableScheduleEntrySchema).max(5000),
  })
  .strict();
export type PortableSchedulesBundle = z.infer<typeof PortableSchedulesBundleSchema>;
