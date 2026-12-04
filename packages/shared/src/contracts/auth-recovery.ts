import { z } from 'zod';

const HOST_RE = /^[A-Za-z0-9.:\-[\]]+$/;
const KEY_MSG = 'Ingrese los 16 bloques completos de su Hoja de Resguardo.';
const PW_MSG = 'La nueva contraseña maestra debe tener al menos 8 caracteres.';
const PIN_MSG = 'El nuevo PIN rápido debe tener entre 4 y 6 dígitos.';

export const RecoverSuperadminVerifyRequestSchema = z.object({
  mode: z.literal('VERIFY'),
  recoveryKey: z.string().trim().min(16, KEY_MSG),
});

export const RecoverSuperadminResetRequestSchema = z.object({
  mode: z.literal('RESET'),
  recoveryKey: z.string().trim().min(16, KEY_MSG),
  newPassword: z.string().min(8, PW_MSG).max(128),
  newPin: z.union([z.string().regex(/^\d{4,6}$/, PIN_MSG), z.literal(''), z.null()]).optional(),
});

export const RecoverSuperadminRequestSchema = z.discriminatedUnion('mode', [
  RecoverSuperadminVerifyRequestSchema,
  RecoverSuperadminResetRequestSchema,
]);
export type RecoverSuperadminRequest = z.infer<typeof RecoverSuperadminRequestSchema>;

export const RecoverSuperadminVerifyResponseSchema = z.object({
  ok: z.literal(true),
  mode: z.literal('VERIFY'),
  verified: z.literal(true),
  superadminUsername: z.string().min(3),
  superadminFullName: z.string().min(2),
});
export type RecoverSuperadminVerifyResponse = z.infer<typeof RecoverSuperadminVerifyResponseSchema>;

export const RecoverSuperadminResetResponseSchema = z.object({
  ok: z.literal(true),
  mode: z.literal('RESET'),
  recovered: z.literal(true),
  username: z.string().min(3),
});
export type RecoverSuperadminResetResponse = z.infer<typeof RecoverSuperadminResetResponseSchema>;

export const RecoverSuperadminResponseSchema = z.discriminatedUnion('mode', [
  RecoverSuperadminVerifyResponseSchema,
  RecoverSuperadminResetResponseSchema,
]);
export type RecoverSuperadminResponse = z.infer<typeof RecoverSuperadminResponseSchema>;

export const NetworkTestConnectionRequestSchema = z.object({
  host: z
    .string()
    .trim()
    .min(1, 'Ingrese la IP o equipo de la PC Principal.')
    .max(255)
    .refine(
      (v) => !/[\s/\\?#@]/.test(v) && !/^https?:/i.test(v) && HOST_RE.test(v),
      'IP o equipo inválido.',
    ),
  port: z.coerce.number().int().min(1).max(65535).default(4820),
});
export type NetworkTestConnectionRequest = z.infer<typeof NetworkTestConnectionRequestSchema>;

export const NetworkConnectionStatusSchema = z.enum([
  'RUNNING',
  'ECONNREFUSED',
  'TIMEOUT',
  'HOST_UNREACHABLE',
  'TLS_ERROR',
  'INVALID_INPUT',
]);
export type NetworkConnectionStatus = z.infer<typeof NetworkConnectionStatusSchema>;

export const NetworkTestConnectionResultSchema = z.object({
  reachable: z.boolean(),
  status: NetworkConnectionStatusSchema,
  latencyMs: z.number().int().min(0).nullable(),
  message: z.string(),
});
export type NetworkTestConnectionResult = z.infer<typeof NetworkTestConnectionResultSchema>;
