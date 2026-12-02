// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { AuthUserProfile } from '@contabcore/shared/contracts/api';
import { DiagnosticsCoordinator } from '../../apps/desktop/src/renderer/features/diagnostics/DiagnosticsCoordinator';
import { OFFLINE_READONLY_TOOLTIP } from '../../apps/desktop/src/renderer/services/contingency-guard';
import { createDiagnosticsBridge } from '../../apps/desktop/src/renderer/services/diagnostics-bridge';

const SUPERADMIN_USER: AuthUserProfile = {
  id: '00000000-0000-4000-8000-000000000001',
  username: 'jefe_estudio',
  fullName: 'Jefe Estudio',
  role: 'SUPERADMIN',
  canViewSecretsDirect: true,
  secretScope: 'GLOBAL',
  offlineCachePolicy: 'FULL_READONLY',
};

const TECH_USER: AuthUserProfile = {
  id: '00000000-0000-4000-8000-000000000099',
  username: 'tech_soporte',
  fullName: 'Soporte Tecnico',
  role: 'TECH_SUPPORT',
  canViewSecretsDirect: false,
  secretScope: 'NONE',
  offlineCachePolicy: 'DISABLED',
};

const WORKER_USER: AuthUserProfile = {
  id: '00000000-0000-4000-8000-000000000002',
  username: 'contador_1',
  fullName: 'Contador Uno',
  role: 'ACCOUNTANT_WORKER',
  canViewSecretsDirect: false,
  secretScope: 'NONE',
  offlineCachePolicy: 'DIRECTORY_ONLY',
};

describe('F2-S5A Pantalla 8 UI (Auditoria SHA-256 + Consola SQLite TECH_SUPPORT)', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  afterEach(() => {
    cleanup();
  });

  it('renderiza Pantalla 8A para SUPERADMIN sin edicion/borrado y alerta ruptura SHA-256 en seq', async () => {
    const diagBridge = createDiagnosticsBridge({
      listAuditLogs: vi.fn().mockResolvedValue({
        total: 2,
        limit: 50,
        offset: 0,
        items: [
          {
            seq: 2,
            id: '00000000-0000-4000-8000-000000000102',
            eventType: 'BACKUP_LOCAL_CREATED',
            actorUserId: SUPERADMIN_USER.id,
            actorRole: 'SUPERADMIN',
            deviceId: 'srv-main',
            clientId: null,
            entityType: 'backup_history',
            entityId: 'bak-2',
            summary: 'Copia .ccbak creada',
            metadataJson: '{}',
            prevHash: 'a'.repeat(64),
            entryHash: 'b'.repeat(64),
            createdAt: '2026-11-30T18:00:00.000Z',
          },
          {
            seq: 1,
            id: '00000000-0000-4000-8000-000000000101',
            eventType: 'STUDIO_BOOTSTRAPPED',
            actorUserId: SUPERADMIN_USER.id,
            actorRole: 'SUPERADMIN',
            deviceId: 'srv-main',
            clientId: null,
            entityType: 'studio_settings',
            entityId: '1',
            summary: 'Inicio estudio',
            metadataJson: '{}',
            prevHash: '0'.repeat(64),
            entryHash: 'a'.repeat(64),
            createdAt: '2026-11-30T17:55:00.000Z',
          },
        ],
      }),
      verifyAuditChain: vi.fn().mockResolvedValue({
        valid: false,
        totalEntries: 2,
        brokenAtSeq: 2,
        reason: 'entry_hash mismatch en secuencia 2',
        verifiedAt: '2026-11-30T18:10:00.000Z',
      }),
    });

    render(
      <DiagnosticsCoordinator
        currentUser={SUPERADMIN_USER}
        activeRoute="audit"
        isContingencyOffline={false}
        diagnosticsBridge={diagBridge}
      />,
    );

    const table = await screen.findByTestId('audit-logs-table');
    expect(within(table).getByText('#2')).toBeInTheDocument();
    expect(within(table).queryByRole('button', { name: /editar|eliminar|borrar/i })).toBeNull();

    const verifyBtn = screen.getByTestId('audit-verify-chain-btn');
    await userEvent.click(verifyBtn);

    const brokenAlert = await screen.findByTestId('audit-chain-broken-alert');
    expect(brokenAlert).toHaveTextContent('seq #2');
    expect(brokenAlert).toHaveTextContent('entry_hash mismatch');
  });

  it('solicita TechSupportLoginGate para SUPERADMIN, muestra URI ?mode=ro y ejecuta QUICK_CHECK y VACUUM tras autenticar TECH_SUPPORT', async () => {
    const writeTextMock = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: writeTextMock },
    });

    const runSqliteCommand = vi
      .fn()
      .mockResolvedValueOnce({
        command: 'quick_check',
        ok: true,
        durationMs: 3,
        executedAt: '2026-11-30T18:15:00.000Z',
        summary: 'PRAGMA quick_check completado: ok',
        details: 'ok',
      })
      .mockResolvedValueOnce({
        command: 'vacuum',
        ok: true,
        durationMs: 18,
        executedAt: '2026-11-30T18:16:00.000Z',
        summary: 'VACUUM completado con respaldo preventivo previo registrado',
        details: 'Compactacion finalizada.',
        preMaintenanceBackupPath: 'C:/Studio/backups/pre-maintenance-vacuum.sqlite',
        backupTriggerReason: 'PRE_MAINTENANCE',
      });

    const authenticateTechSupport = vi.fn().mockResolvedValue({
      accessToken: 'tech-jwt-token',
      user: TECH_USER,
    });

    const diagBridge = createDiagnosticsBridge({
      getSqliteStatus: vi.fn().mockResolvedValue({
        journalMode: 'wal',
        dbSizeBytes: 262144,
        walSizeBytes: 4096,
        schemaVersion: '001',
        dbLocalPath: 'C:\\Studio\\contabcore.sqlite',
        readOnlyUri: 'file:C:/Studio/contabcore.sqlite?mode=ro',
        vaultEncryptionNote: 'Cifrado AES-256-GCM activo en vault_entries (?mode=ro seguro).',
      }),
      authenticateTechSupport,
      runSqliteCommand,
    });

    render(
      <DiagnosticsCoordinator
        currentUser={SUPERADMIN_USER}
        activeRoute="sqlite-console"
        isContingencyOffline={false}
        diagnosticsBridge={diagBridge}
      />,
    );

    expect(await screen.findByTestId('tech-login-gate-form')).toBeInTheDocument();
    expect(screen.queryByTestId('sqlite-btn-quick-check')).toBeNull();

    expect(screen.getByTestId('sqlite-read-only-uri')).toHaveTextContent('?mode=ro');
    await userEvent.click(screen.getByTestId('sqlite-external-path-copy'));
    expect(writeTextMock).toHaveBeenCalledWith('file:C:/Studio/contabcore.sqlite?mode=ro');

    fireEvent.change(screen.getByTestId('tech-login-username'), { target: { value: 'tech_1' } });
    fireEvent.change(screen.getByTestId('tech-login-key'), { target: { value: 'TechKey#2026!' } });
    fireEvent.submit(screen.getByTestId('tech-login-gate-form'));

    await waitFor(() => expect(authenticateTechSupport).toHaveBeenCalledTimes(1));
    const quickBtn = await screen.findByTestId('sqlite-btn-quick-check');
    await userEvent.click(quickBtn);
    await waitFor(() =>
      expect(runSqliteCommand).toHaveBeenCalledWith('quick_check', 'tech-jwt-token'),
    );

    await userEvent.click(screen.getByTestId('sqlite-btn-vacuum'));
    const resCard = await screen.findByTestId('sqlite-command-result');
    expect(resCard).toHaveTextContent('PRE_MAINTENANCE');
    expect(resCard).toHaveTextContent('pre-maintenance-vacuum.sqlite');
  });

  it('deshabilita botones de mantenimiento bajo OFFLINE_READONLY y bloquea roles operativos en 8B', async () => {
    const diagBridge = createDiagnosticsBridge({
      getSqliteStatus: vi.fn().mockResolvedValue({
        journalMode: 'wal',
        dbSizeBytes: 8192,
        walSizeBytes: 0,
        schemaVersion: '001',
        dbLocalPath: 'C:/Studio/contabcore.sqlite',
        readOnlyUri: 'file:C:/Studio/contabcore.sqlite?mode=ro',
        vaultEncryptionNote: 'AES-256-GCM activo.',
      }),
    });

    const { rerender } = render(
      <DiagnosticsCoordinator
        currentUser={TECH_USER}
        activeRoute="sqlite-console"
        isContingencyOffline={true}
        diagnosticsBridge={diagBridge}
      />,
    );

    for (const id of [
      'sqlite-btn-quick-check',
      'sqlite-btn-integrity-check',
      'sqlite-btn-wal-checkpoint',
      'sqlite-btn-vacuum',
      'sqlite-btn-export-logs',
    ]) {
      const btn = await screen.findByTestId(id);
      expect(btn).toBeDisabled();
      expect(btn).toHaveAttribute('title', OFFLINE_READONLY_TOOLTIP);
    }

    rerender(
      <DiagnosticsCoordinator
        currentUser={WORKER_USER}
        activeRoute="sqlite-console"
        isContingencyOffline={false}
        diagnosticsBridge={diagBridge}
      />,
    );
    expect(await screen.findByTestId('diagnostics-access-denied')).toBeInTheDocument();
  });

  it('elimina botones 8A/8B duplicados, traduce eventos a espanol/hora Peru y filtra por categoria/usuario/America-Lima (UAT-05B)', async () => {
    const listAuditLogs = vi.fn().mockResolvedValue({
      total: 1,
      limit: 50,
      offset: 0,
      items: [
        {
          seq: 10,
          id: '00000000-0000-4000-8000-000000000110',
          eventType: 'CLIENT_CREATED',
          actorUserId: WORKER_USER.id,
          actorRole: 'ACCOUNTANT_WORKER',
          deviceId: 'pc-01',
          clientId: 'cli-1',
          entityType: 'clients',
          entityId: 'cli-1',
          summary: 'Empresa registrada',
          metadataJson: '{}',
          prevHash: 'a'.repeat(64),
          entryHash: 'b'.repeat(64),
          createdAt: '2026-12-01T15:30:00.000Z',
        },
      ],
    });
    const listAuditActorOptions = vi.fn().mockResolvedValue([
      {
        id: SUPERADMIN_USER.id,
        username: 'jefe',
        fullName: 'Jefe Estudio',
        role: 'SUPERADMIN' as const,
      },
      {
        id: WORKER_USER.id,
        username: 'contador_1',
        fullName: 'Contador Uno',
        role: 'ACCOUNTANT_WORKER' as const,
      },
    ]);

    const opUser: AuthUserProfile = {
      ...SUPERADMIN_USER,
      id: '00000000-0000-4000-8000-000000000003',
      role: 'OPERATIONAL_ADMIN',
    };
    const diagBridge = createDiagnosticsBridge({ listAuditLogs, listAuditActorOptions });

    render(
      <DiagnosticsCoordinator
        currentUser={opUser}
        activeRoute="audit"
        isContingencyOffline={false}
        diagnosticsBridge={diagBridge}
      />,
    );

    expect(screen.queryByRole('button', { name: /8A Auditoría Inmutable/i })).toBeNull();
    expect(screen.queryByRole('button', { name: /8B Consola Técnica/i })).toBeNull();

    const table = await screen.findByTestId('audit-logs-table');
    expect(table).toHaveTextContent('Empresa cliente registrada');
    expect(table).toHaveTextContent('Hora Perú');
    expect(table).toHaveTextContent('Contador Uno');

    const actorSelect = screen.getByTestId('audit-filter-actor-select');
    expect(within(actorSelect).queryByText(/Jefe Estudio/)).toBeNull();
    expect(within(actorSelect).getByText(/Sistema \(automático\)/)).toBeInTheDocument();

    await userEvent.selectOptions(screen.getByTestId('audit-filter-category-select'), 'CLIENTS');
    fireEvent.change(screen.getByTestId('audit-filter-from-input'), {
      target: { value: '2026-12-01' },
    });
    fireEvent.change(screen.getByTestId('audit-filter-to-input'), {
      target: { value: '2026-12-01' },
    });
    await userEvent.selectOptions(actorSelect, WORKER_USER.id);

    await waitFor(() =>
      expect(listAuditLogs).toHaveBeenLastCalledWith(
        expect.objectContaining({
          eventCategory: 'CLIENTS',
          actorUserId: WORKER_USER.id,
          from: '2026-12-01T05:00:00.000Z',
          to: '2026-12-02T04:59:59.999Z',
        }),
      ),
    );
  });
});
