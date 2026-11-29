import { z } from 'zod';
import { PORTAL_CATEGORIES, PORTAL_CREDENTIAL_KINDS, VAULT_PORTAL_CODES } from '../tax/constants';

export const PortalFrameTargetSchema = z.object({
  mode: z.enum(['MAIN_FRAME', 'ANY_MATCHING_FRAME']),
  urlContains: z.array(z.string().min(1)).min(1),
});

export const PortalLoginStepSchema = z.object({
  action: z.enum(['CLICK_IF_PRESENT', 'FILL_FIELD', 'FILL_SECRET', 'SUBMIT']),
  field: z.enum(['ruc', 'username', 'password']).optional(),
  selectors: z.array(z.string().min(1)).min(1),
});

export const PortalSuccessIndicatorSchema = z.object({
  urlContains: z.array(z.string().min(1)),
  domSelectors: z.array(z.string().min(1)),
});

export const PortalPostLoginNavigationSchema = z.object({
  menuClickSequence: z.array(z.string().min(1)),
});

function isAllowedPortalUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol === 'https:') {
      return true;
    }
    return (
      parsed.protocol === 'http:' &&
      (parsed.hostname === '127.0.0.1' || parsed.hostname === 'localhost')
    );
  } catch {
    return false;
  }
}

export const PortalDefinitionConfigSchema = z.object({
  portalCode: z.string().trim().min(3),
  displayName: z.string().trim().min(2),
  category: z.enum(PORTAL_CATEGORIES),
  credentialKind: z.enum(PORTAL_CREDENTIAL_KINDS),
  vaultCode: z.enum(VAULT_PORTAL_CODES).nullable(),
  alternativeVaultCode: z.enum(VAULT_PORTAL_CODES).nullable(),
  launchUrl: z
    .string()
    .refine(isAllowedPortalUrl, 'launchUrl debe usar HTTPS valido (o loopback local en pruebas).'),
  allowedDomains: z.array(z.string().trim().min(3)).min(1),
  frameTarget: PortalFrameTargetSchema,
  authMode: z.enum(['RUC_USER_PASS', 'USER_PASS', 'DNI_PASS', 'SSO_OR_PASS', 'PUBLIC_RUC']),
  loginSteps: z.array(PortalLoginStepSchema),
  captchaSelectors: z.array(z.string().min(1)),
  errorSelectors: z.array(z.string().min(1)),
  successIndicator: PortalSuccessIndicatorSchema,
  postLoginNavigation: PortalPostLoginNavigationSchema,
});
export type PortalDefinitionConfig = z.infer<typeof PortalDefinitionConfigSchema>;

export const PortalsConfigManifestSchema = z.object({
  schemaVersion: z.literal(1),
  configVersion: z.string().trim().min(3),
  issuedAt: z.string().datetime({ offset: true }),
  signatureEd25519: z.string().min(16),
  portals: z.array(PortalDefinitionConfigSchema).min(1),
});
export type PortalsConfigManifest = z.infer<typeof PortalsConfigManifestSchema>;
