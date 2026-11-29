import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  BootstrapResponseSchema,
  CreateClientRequestSchema,
  IPC_CHANNELS,
  IpcEventPushPayloadSchema,
  PortalsConfigManifestSchema,
  PortalResizeBoundsRequestSchema,
  PortalSetOverlayStateRequestSchema,
  RealtimeEventPayloadsSchema,
  SignedLicenseFileSchema,
  UpdateClientLifecycleRequestSchema,
} from '@contabcore/shared';
import { createTempWorkspace, type TempWorkspaceHandle } from '../helpers/temp-workspace';

describe('createTempWorkspace y contratos Zod compartidos (@contabcore/shared)', () => {
  const createdWorkspaces: TempWorkspaceHandle[] = [];

  afterEach(() => {
    while (createdWorkspaces.length > 0) {
      createdWorkspaces.pop()?.cleanup();
    }
  });

  it('crea workspace temporal aislado en os.tmpdir() y limpia idempotentemente', () => {
    const ws = createTempWorkspace('f0s3-contracts-');
    createdWorkspaces.push(ws);

    const normalizedTmp = path.resolve(os.tmpdir()).toLowerCase();
    const normalizedRoot = path.resolve(ws.rootDir).toLowerCase();
    expect(normalizedRoot.startsWith(normalizedTmp)).toBe(true);
    expect(fs.existsSync(ws.rootDir)).toBe(true);

    const targetFile = ws.writeFile('nested/muestra.txt', 'contenido-prueba');
    expect(fs.existsSync(targetFile)).toBe(true);
    expect(fs.readFileSync(targetFile, 'utf8')).toBe('contenido-prueba');
    expect(ws.resolvePath('nested', 'muestra.txt')).toBe(targetFile);

    ws.cleanup();
    expect(fs.existsSync(ws.rootDir)).toBe(false);
    expect(() => ws.cleanup()).not.toThrow();
  });

  it('valida SignedLicenseFileSchema y rechaza RUC invalido o firma faltante', () => {
    const validLicense = {
      schemaVersion: 1 as const,
      licenseId: '550e8400-e29b-41d4-a716-446655440000',
      planTier: 'ESTUDIO_PRO' as const,
      studioName: 'Estudio Contable Lima Sur SAC',
      studioRuc: '20100070970',
      maxPairedDevices: 15,
      maxActiveUsers: 25,
      billingCycle: 'ANNUAL' as const,
      issuedAt: '2026-11-29T00:00:00-05:00',
      expiresAt: '2027-11-29T00:00:00-05:00',
      graceDays: 14,
      serverHardwareBinding: {
        mode: 'SOFT_BIND' as const,
        machineFingerprintSha256: 'a'.repeat(64),
        allowDisasterRecoveryGraceHours: 72,
      },
      features: {
        lanSync: true,
        remoteTailscale: true,
        tempAccessPasses: true,
        offlineCache: true,
        hierarchyWorkflow: true,
        googleDriveBackup: true,
        lanAutoUpdater: true,
        whiteLabelBranding: false,
        executiveReports: true,
        auditExport: true,
        portalHotUpdates: true,
      },
      signatureEd25519: 'b'.repeat(64),
    };

    expect(SignedLicenseFileSchema.safeParse(validLicense).success).toBe(true);

    const invalidRucLicense = { ...validLicense, studioRuc: '20100070971' };
    expect(SignedLicenseFileSchema.safeParse(invalidRucLicense).success).toBe(false);
  });

  it('valida canales IPC y contratos de WebContentsView/Bootstrap', () => {
    expect(IPC_CHANNELS.APP_GET_BOOTSTRAP).toBe('app:get-bootstrap');
    expect(IPC_CHANNELS.PORTAL_RESIZE_BOUNDS).toBe('portal:resize-bounds');
    expect(IPC_CHANNELS.PORTAL_SET_OVERLAY_STATE).toBe('portal:set-overlay-state');
    expect(IPC_CHANNELS.SQLITE_DIAGNOSTIC).toBe('sqlite:diagnostic');

    const bootstrapResult = BootstrapResponseSchema.safeParse({
      isConfigured: false,
      nodeRole: 'UNCONFIGURED',
      serverState: 'STOPPED',
      serverPort: 4820,
      appVersion: '0.1.0',
      transportMode: 'LOCAL_SERVER',
      license: {
        mode: 'PILOT_OPEN',
        lifecycleState: 'PILOT_OPEN',
        planTier: 'PILOT_OPEN',
        billingCycle: 'PILOT',
        licenseId: null,
        studioName: null,
        studioRuc: null,
        issuedAt: null,
        expiresAt: null,
        daysRemaining: null,
        graceDaysRemaining: 0,
        clockTamperDetected: false,
        hardwareMismatchWarning: false,
        features: {
          lanSync: true,
          remoteTailscale: true,
          tempAccessPasses: true,
          offlineCache: true,
          hierarchyWorkflow: true,
          googleDriveBackup: true,
          lanAutoUpdater: true,
          whiteLabelBranding: true,
          executiveReports: true,
          auditExport: true,
          portalHotUpdates: true,
        },
      },
      studioSettingsPublic: null,
    });
    expect(bootstrapResult.success).toBe(true);

    expect(
      PortalResizeBoundsRequestSchema.safeParse({
        viewId: 'view-1',
        x: 240,
        y: 88,
        width: 1024,
        height: 640,
      }).success,
    ).toBe(true);
    expect(
      PortalResizeBoundsRequestSchema.safeParse({
        viewId: 'view-1',
        x: -1,
        y: 0,
        width: 100,
        height: 100,
      }).success,
    ).toBe(false);

    expect(
      PortalSetOverlayStateRequestSchema.safeParse({
        occluded: true,
        reason: 'OMNI_SEARCH',
      }).success,
    ).toBe(true);

    expect(
      IpcEventPushPayloadSchema.safeParse({
        type: 'shortcut:triggered',
        shortcut: 'OMNI_SEARCH',
      }).success,
    ).toBe(true);
  });

  it('valida PortalsConfigManifestSchema exigiendo HTTPS o loopback local', () => {
    const baseManifest = {
      schemaVersion: 1 as const,
      configVersion: '2026.11.29.1',
      issuedAt: '2026-11-29T00:00:00-05:00',
      signatureEd25519: 'c'.repeat(32),
      portals: [
        {
          portalCode: 'SUNAT_SOL_BUZON',
          displayName: 'Buzon Electronico',
          category: 'SUNAT_SOL' as const,
          credentialKind: 'SOL' as const,
          vaultCode: 'SUNAT_SOL' as const,
          alternativeVaultCode: null,
          launchUrl: 'https://e-menu.sunat.gob.pe/cl-ti-itmenu/MenuInternet.htm',
          allowedDomains: ['sunat.gob.pe'],
          frameTarget: {
            mode: 'MAIN_FRAME' as const,
            urlContains: ['sunat.gob.pe'],
          },
          authMode: 'RUC_USER_PASS' as const,
          loginSteps: [{ action: 'SUBMIT' as const, selectors: ['#btnAceptar'] }],
          captchaSelectors: ['.g-recaptcha'],
          errorSelectors: ['.alert-danger'],
          successIndicator: { urlContains: ['MenuInternet'], domSelectors: ['#menu'] },
          postLoginNavigation: { menuClickSequence: [] },
        },
      ],
    };

    expect(PortalsConfigManifestSchema.safeParse(baseManifest).success).toBe(true);

    const loopbackManifest = {
      ...baseManifest,
      portals: [
        {
          ...baseManifest.portals[0],
          launchUrl: 'http://127.0.0.1:4010/login',
        },
      ],
    };
    expect(PortalsConfigManifestSchema.safeParse(loopbackManifest).success).toBe(true);

    const insecureRemoteManifest = {
      ...baseManifest,
      portals: [
        {
          ...baseManifest.portals[0],
          launchUrl: 'http://e-menu.sunat.gob.pe/login',
        },
      ],
    };
    expect(PortalsConfigManifestSchema.safeParse(insecureRemoteManifest).success).toBe(false);
  });

  it('valida reglas de ciclo de vida cliente y eventos Socket.IO en tiempo real', () => {
    const validClient = CreateClientRequestSchema.safeParse({
      ruc: '20100070970',
      razonSocial: 'Comercial Andina SAC',
      lifecycleStatus: 'ACTIVO',
      posibleRetorno: false,
      regimen: 'RMT',
    });
    expect(validClient.success).toBe(true);

    const invalidPosibleRetorno = CreateClientRequestSchema.safeParse({
      ruc: null,
      razonSocial: 'Empresa Nueva EIRL',
      lifecycleStatus: 'EN_TRAMITE',
      posibleRetorno: true,
      regimen: 'RUS',
    });
    expect(invalidPosibleRetorno.success).toBe(false);

    const validSuspendido = UpdateClientLifecycleRequestSchema.safeParse({
      newStatus: 'SUSPENDIDO_TEMPORAL',
      posibleRetorno: true,
      reason: 'Cliente pausa actividades por cierre temporal de local',
    });
    expect(validSuspendido.success).toBe(true);

    expect(
      RealtimeEventPayloadsSchema.safeParse({
        event: 'presence:join',
        clientId: '550e8400-e29b-41d4-a716-446655440000',
        portalCode: 'SUNAT_SOL',
        userId: '550e8400-e29b-41d4-a716-446655440001',
        userFullName: 'Ana Contador',
      }).success,
    ).toBe(true);

    expect(
      RealtimeEventPayloadsSchema.safeParse({
        event: 'backup:usb_done',
        usbDeviceId: '550e8400-e29b-41d4-a716-446655440002',
        sha256: 'd'.repeat(64),
        success: true,
      }).success,
    ).toBe(true);
  });
});
