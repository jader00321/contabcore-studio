// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { LicenseStatusSnapshot } from '@contabcore/shared/contracts/license';
import { LicenseManagementCard } from '../../apps/desktop/src/renderer/features/admin/LicenseManagementCard';
import { WhiteLabelSettingsForm } from '../../apps/desktop/src/renderer/features/admin/WhiteLabelSettingsForm';
import {
  DEFAULT_ADMIN_LICENSE,
  DEFAULT_ADMIN_SETTINGS,
} from '../../apps/desktop/src/renderer/services/admin-bridge';

function buildSnapshot(overrides?: Partial<LicenseStatusSnapshot>): LicenseStatusSnapshot {
  return {
    ...DEFAULT_ADMIN_LICENSE,
    ...overrides,
  };
}

describe('F4-S2 UI Marca Blanca WCAG >= 4.5:1 y Gestion de Licencia 1-Clic', () => {
  beforeEach(() => {
    document.documentElement.style.removeProperty('--cc-brand-primary');
    vi.restoreAllMocks();
  });

  afterEach(() => cleanup());

  it('bloquea color #FACC15 (< 4.5:1) y aplica #047857 actualizando --cc-brand-primary y guardado', async () => {
    const onSave = vi.fn().mockResolvedValue(undefined);
    render(
      <WhiteLabelSettingsForm
        userRole="SUPERADMIN"
        settings={{ ...DEFAULT_ADMIN_SETTINGS, brandAccentHex: '#1D4ED8' }}
        license={buildSnapshot()}
        isContingencyOffline={false}
        onSave={onSave}
        onActivateLicense={vi.fn().mockResolvedValue(undefined)}
      />,
    );

    const hexInput = screen.getByTestId('brand-accent-hex-input');
    fireEvent.change(hexInput, { target: { value: '#FACC15' } });

    expect(screen.getByTestId('brand-accent-wcag-error')).toHaveTextContent(
      'Contraste insuficiente (< 4.5:1 WCAG AA)',
    );
    expect(screen.getByTestId('admin-whitelabel-save-btn')).toBeDisabled();
    expect(document.documentElement.style.getPropertyValue('--cc-brand-primary')).not.toBe(
      '#FACC15',
    );

    await userEvent.click(screen.getByTestId('brand-accent-preset-047857'));

    expect(screen.queryByTestId('brand-accent-wcag-error')).toBeNull();
    expect(screen.getByTestId('brand-accent-contrast-badge')).toHaveTextContent('5.48:1');
    expect(document.documentElement.style.getPropertyValue('--cc-brand-primary')).toBe('#047857');
    const saveBtn = screen.getByTestId('admin-whitelabel-save-btn');
    expect(saveBtn).toBeEnabled();

    await userEvent.click(saveBtn);
    await waitFor(() =>
      expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ brandAccentHex: '#047857' })),
    );
  });

  it('habilita renovar .lic en EXPIRED_READONLY para SUPERADMIN y bloquea en OFFLINE', async () => {
    const expiredSnap = buildSnapshot({
      mode: 'COMMERCIAL_OFFLINE_GRACE',
      lifecycleState: 'EXPIRED_READONLY',
      planTier: 'ESTUDIO_PRO',
      billingCycle: 'ANNUAL',
      daysRemaining: 0,
      graceDaysRemaining: 0,
    });
    const activeFundador = buildSnapshot({
      mode: 'COMMERCIAL_SIGNED',
      lifecycleState: 'ACTIVE',
      planTier: 'FUNDADOR',
      billingCycle: 'PERPETUAL',
      studioName: 'Estudio Contable Piura A',
      daysRemaining: null,
      graceDaysRemaining: 0,
    });

    const onActivateSpy = vi.fn().mockResolvedValue(undefined);

    function Harness() {
      const [status, setStatus] = useState<LicenseStatusSnapshot>(expiredSnap);
      return (
        <LicenseManagementCard
          userRole="SUPERADMIN"
          license={status}
          isContingencyOffline={false}
          onActivateLicense={async (lic) => {
            await onActivateSpy(lic);
            setStatus(activeFundador);
          }}
          onStartTrial={vi.fn().mockResolvedValue(undefined)}
        />
      );
    }

    render(<Harness />);
    expect(screen.getByTestId('license-expired-readonly-banner')).toBeInTheDocument();
    const activateBtn = screen.getByTestId('license-activate-btn');
    expect(activateBtn).toBeEnabled();

    const licFile = new File(['{"planTier":"FUNDADOR"}'], 'fundador.lic', {
      type: 'application/json',
    });
    await userEvent.upload(screen.getByTestId('license-file-input'), licFile);
    await userEvent.click(activateBtn);

    await waitFor(() => expect(onActivateSpy).toHaveBeenCalledWith('{"planTier":"FUNDADOR"}'));
    expect(screen.getByTestId('license-management-card')).toHaveTextContent('FUNDADOR (ACTIVE)');
    expect(screen.queryByTestId('license-expired-readonly-banner')).toBeNull();
    cleanup();

    render(
      <LicenseManagementCard
        userRole="SUPERADMIN"
        license={expiredSnap}
        isContingencyOffline={true}
        onActivateLicense={vi.fn().mockResolvedValue(undefined)}
        onStartTrial={vi.fn().mockResolvedValue(undefined)}
      />,
    );
    expect(screen.getByTestId('license-activate-btn')).toBeDisabled();
    expect(screen.getByTestId('license-start-trial-btn')).toBeDisabled();
  });

  it('no monta controles de activacion de licencia para OPERATIONAL_ADMIN ni ACCOUNTANT_WORKER', () => {
    for (const role of ['OPERATIONAL_ADMIN', 'ACCOUNTANT_WORKER'] as const) {
      render(
        <LicenseManagementCard
          userRole={role}
          license={buildSnapshot()}
          isContingencyOffline={false}
          onActivateLicense={vi.fn().mockResolvedValue(undefined)}
          onStartTrial={vi.fn().mockResolvedValue(undefined)}
        />,
      );
      expect(screen.queryByTestId('license-management-card')).toBeNull();
      expect(screen.queryByTestId('license-file-input')).toBeNull();
      expect(screen.queryByTestId('license-activate-btn')).toBeNull();
      expect(screen.queryByTestId('license-start-trial-btn')).toBeNull();
      cleanup();
    }
  });
});
