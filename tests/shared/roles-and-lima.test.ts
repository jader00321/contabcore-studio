import { describe, expect, it } from 'vitest';
import {
  ROLE_CAPABILITIES,
  USER_ROLES,
  canCreateLocalBackupOnDevice,
  canRevealSecretWithoutPass,
  isRolePolicyCombinationValid,
} from '@contabcore/shared/security/roles-matrix';
import {
  SPANISH_MONTH_FOLDERS,
  calculateTempPassExpiresAtUtc,
  formatPenCurrency,
  getLimaDateParts,
} from '@contabcore/shared/utils/lima-date-currency';

describe('roles-matrix y utilidades America/Lima + PEN', () => {
  it('mantiene las invariantes de los 5 roles y prohibe borrado fisico en todos', () => {
    expect(USER_ROLES).toHaveLength(5);
    for (const role of USER_ROLES) {
      expect(ROLE_CAPABILITIES[role].canDeleteClientsPhysically).toBe(false);
    }

    expect(isRolePolicyCombinationValid('ACCOUNTANT_WORKER', false, 'NONE', 'DIRECTORY_ONLY')).toBe(
      true,
    );
    expect(isRolePolicyCombinationValid('ACCOUNTANT_WORKER', true, 'NONE', 'DIRECTORY_ONLY')).toBe(
      false,
    );
    expect(isRolePolicyCombinationValid('ACCOUNTANT_WORKER', false, 'NONE', 'FULL_READONLY')).toBe(
      false,
    );
    expect(isRolePolicyCombinationValid('TECH_SUPPORT', false, 'NONE', 'DISABLED')).toBe(true);
    expect(isRolePolicyCombinationValid('TECH_SUPPORT', false, 'NONE', 'DIRECTORY_ONLY')).toBe(
      false,
    );
    expect(
      isRolePolicyCombinationValid('TRUSTED_REMOTE_ADMIN', true, 'ASSIGNED', 'FULL_READONLY'),
    ).toBe(true);
  });

  it('evalua visibilidad directa de secretos y exclusividad de respaldos locales en PC Principal', () => {
    expect(
      canRevealSecretWithoutPass({
        role: 'SUPERADMIN',
        canViewSecretsDirect: true,
        secretScope: 'GLOBAL',
        isAssignedClient: false,
      }),
    ).toBe(true);

    expect(
      canRevealSecretWithoutPass({
        role: 'TRUSTED_REMOTE_ADMIN',
        canViewSecretsDirect: true,
        secretScope: 'ASSIGNED',
        isAssignedClient: false,
      }),
    ).toBe(false);

    expect(
      canRevealSecretWithoutPass({
        role: 'TRUSTED_REMOTE_ADMIN',
        canViewSecretsDirect: true,
        secretScope: 'ASSIGNED',
        isAssignedClient: true,
      }),
    ).toBe(true);

    expect(
      canRevealSecretWithoutPass({
        role: 'ACCOUNTANT_WORKER',
        canViewSecretsDirect: true,
        secretScope: 'GLOBAL',
        isAssignedClient: true,
      }),
    ).toBe(false);

    expect(canCreateLocalBackupOnDevice('OPERATIONAL_ADMIN', true, false)).toBe(true);
    expect(canCreateLocalBackupOnDevice('OPERATIONAL_ADMIN', false, false)).toBe(false);
    expect(canCreateLocalBackupOnDevice('OPERATIONAL_ADMIN', false, true)).toBe(true);
    expect(canCreateLocalBackupOnDevice('ACCOUNTANT_WORKER', true, true)).toBe(false);
    expect(canCreateLocalBackupOnDevice('TECH_SUPPORT', true, false)).toBe(true);
    expect(canCreateLocalBackupOnDevice('TECH_SUPPORT', false, false)).toBe(false);
  });

  it('calcula expiracion de Pases Temporales en America/Lima incluyendo corte END_OF_SHIFT y nocturno', () => {
    expect(SPANISH_MONTH_FOLDERS).toHaveLength(12);

    const morningPet = new Date('2026-11-28T15:00:00.000Z'); // 10:00 AM PET
    expect(getLimaDateParts(morningPet).periodYm).toBe('2026-11');
    expect(calculateTempPassExpiresAtUtc(morningPet, '15_MIN')).toBe('2026-11-28T15:15:00.000Z');
    expect(calculateTempPassExpiresAtUtc(morningPet, '30_MIN')).toBe('2026-11-28T15:30:00.000Z');
    expect(calculateTempPassExpiresAtUtc(morningPet, '2_HOURS')).toBe('2026-11-28T17:00:00.000Z');
    expect(calculateTempPassExpiresAtUtc(morningPet, 'END_OF_SHIFT', '19:00')).toBe(
      '2026-11-29T00:00:00.000Z',
    );

    // 20:30 PET (01:30 UTC del dia siguiente) -> tope +2h = 22:30 PET
    const nightPet = new Date('2026-11-29T01:30:00.000Z');
    expect(calculateTempPassExpiresAtUtc(nightPet, 'END_OF_SHIFT', '19:00')).toBe(
      '2026-11-29T03:30:00.000Z',
    );

    // 22:45 PET (03:45 UTC) -> tope 23:59 PET (04:59 UTC)
    const lateNightPet = new Date('2026-11-29T03:45:00.000Z');
    expect(calculateTempPassExpiresAtUtc(lateNightPet, 'END_OF_SHIFT', '19:00')).toBe(
      '2026-11-29T04:59:00.000Z',
    );
  });

  it('formatea importes monetarios en Soles peruanos PEN de manera deterministica', () => {
    expect(formatPenCurrency(0)).toBe('S/ 0.00');
    expect(formatPenCurrency(1250.5)).toBe('S/ 1,250.50');
    expect(formatPenCurrency(-2603)).toBe('-S/ 2,603.00');
    expect(formatPenCurrency(9999999.99)).toBe('S/ 9,999,999.99');
    expect(() => formatPenCurrency(Number.NaN)).toThrow();
  });
});
