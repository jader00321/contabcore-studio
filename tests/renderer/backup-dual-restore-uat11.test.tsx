// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { TripleBackupPanel } from '../../apps/desktop/src/renderer/features/admin/TripleBackupPanel';
import { SuperadminRecoveryModal } from '../../apps/desktop/src/renderer/features/auth/SuperadminRecoveryModal';
import { useModalDraftStore } from '../../apps/desktop/src/renderer/hooks/useModalDraftStore';

const LEGACY_ERR = Object.assign(new Error('Legacy backup only'), {
  code: 'CCBAK_LEGACY_RECOVERY_KEY_ONLY',
});
const BAD_CRED_ERR = Object.assign(new Error('Invalid admin password'), {
  code: 'INVALID_ADMIN_CREDENTIALS',
});

describe('UAT-11B UI Restauración Dual .ccbak y Portales de Modales', () => {
  beforeEach(() => {
    useModalDraftStore.getState().clearAllDrafts();
    vi.restoreAllMocks();
  });

  afterEach(() => cleanup());

  it('monta SuperadminRecoveryModal vía portal en document.body sin recorte de contenedor', () => {
    render(
      <div className="animate-view-enter overflow-hidden">
        <SuperadminRecoveryModal
          open
          onClose={vi.fn()}
          onVerifyKey={vi.fn()}
          onResetCredentials={vi.fn()}
          onRecovered={vi.fn()}
        />
      </div>,
    );
    const modal = screen.getByTestId('superadmin-recovery-modal');
    expect(modal.parentElement).toBe(document.body);
  });

  it('opera pestañas duales en RestoreCcbakModal, errores inline CCBAK_LEGACY y exclusión Zero-Trust', async () => {
    const user = userEvent.setup();
    const onRestoreCcbak = vi
      .fn()
      .mockRejectedValueOnce(LEGACY_ERR)
      .mockRejectedValueOnce(BAD_CRED_ERR)
      .mockResolvedValueOnce({
        restored: true,
        message: 'Restauración completada en C:\\Estudio\\restored.sqlite',
        verifiedSha256: 'e'.repeat(64),
        usedMode: 'RECOVERY_KEY' as const,
      })
      .mockResolvedValueOnce({
        restored: true,
        message: 'Restauración completada en C:\\Estudio\\restored.sqlite',
        verifiedSha256: 'f'.repeat(64),
        usedMode: 'ADMIN_PASSWORD' as const,
      });

    render(
      <TripleBackupPanel
        userRole="SUPERADMIN"
        nodeRole="SERVER_MAIN"
        isContingencyOffline={false}
        retentionLimit={14}
        history={[]}
        usbDevices={[]}
        driveStatus={{ linked: false, accountEmail: null, lastUploadAt: null }}
        canManageUsbAndRestore
        onCreateLocalBackup={vi.fn(async () => undefined)}
        onBrowseCcbak={vi.fn(async () => 'D:\\Backups\\estudio_2025_legacy.ccbak')}
        onRegisterUsb={vi.fn(async () => undefined)}
        onRevokeUsb={vi.fn(async () => undefined)}
        onStartDriveAuth={vi.fn(async () => undefined)}
        onUploadDrive={vi.fn(async () => undefined)}
        onRestoreCcbak={onRestoreCcbak}
      />,
    );

    await user.click(screen.getByTestId('admin-restore-ccbak-btn'));
    expect(await screen.findByTestId('admin-restore-modal')).toBeInTheDocument();
    expect(screen.getByTestId('admin-restore-tab-admin')).toHaveAttribute('aria-selected', 'true');

    await user.click(screen.getByTestId('admin-restore-browse-btn'));
    await user.type(screen.getByTestId('admin-restore-username-input'), 'admin');
    await user.type(screen.getByTestId('admin-restore-password-input'), 'ClaveJefe2026!');

    const serializedDraft = JSON.stringify(useModalDraftStore.getState().drafts);
    expect(serializedDraft).toContain('estudio_2025_legacy.ccbak');
    expect(serializedDraft).not.toContain('ClaveJefe2026!');
    expect(serializedDraft).not.toContain('admin');

    await user.click(screen.getByTestId('admin-restore-confirm-btn'));
    expect(await screen.findByTestId('admin-restore-error')).toHaveTextContent(
      /versión anterior y solo admite la Hoja de Resguardo de 16 códigos/i,
    );
    expect(screen.getByTestId('admin-restore-modal')).toBeInTheDocument();

    await user.click(screen.getByTestId('admin-restore-confirm-btn'));
    expect(await screen.findByTestId('admin-restore-error')).toHaveTextContent(
      /usuario o la contraseña maestra del Jefe no coinciden/i,
    );

    await user.click(screen.getByTestId('admin-restore-tab-key'));
    const validKey = Array.from({ length: 16 }, () => 'ABCD').join('-');
    await user.type(screen.getByTestId('admin-restore-key-input'), validKey);
    await user.click(screen.getByTestId('admin-restore-confirm-btn'));

    await waitFor(() => expect(screen.queryByTestId('admin-restore-modal')).toBeNull());
    expect(onRestoreCcbak).toHaveBeenNthCalledWith(3, {
      mode: 'RECOVERY_KEY',
      ccbakPath: 'D:\\Backups\\estudio_2025_legacy.ccbak',
      recoveryKey: validKey,
      verifySha256: true,
    });
    expect(useModalDraftStore.getState().hasDraft('restore-ccbak')).toBe(false);

    await user.click(screen.getByTestId('admin-restore-ccbak-btn'));
    await user.type(
      screen.getByTestId('admin-restore-path-input'),
      'D:\\Backups\\estudio_2026.ccbak',
    );
    await user.type(screen.getByTestId('admin-restore-username-input'), 'admin');
    await user.type(screen.getByTestId('admin-restore-password-input'), 'ClaveJefe2026!');
    await user.click(screen.getByTestId('admin-restore-confirm-btn'));

    await waitFor(() => expect(screen.queryByTestId('admin-restore-modal')).toBeNull());
    expect(onRestoreCcbak).toHaveBeenNthCalledWith(4, {
      mode: 'ADMIN_PASSWORD',
      ccbakPath: 'D:\\Backups\\estudio_2026.ccbak',
      adminUsername: 'admin',
      adminPassword: 'ClaveJefe2026!',
      verifySha256: true,
    });
    expect(screen.getByRole('status')).toHaveTextContent(/Restaurado con Contraseña Maestra/i);
  });
});
