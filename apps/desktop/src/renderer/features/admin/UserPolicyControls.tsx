import { CheckCircle2, KeyRound } from 'lucide-react';
import {
  OFFLINE_CACHE_POLICIES,
  OFFLINE_POLICY_GUIDANCE,
  PORTFOLIO_SCOPES,
  PORTFOLIO_SCOPE_GUIDANCE,
  ROLE_GUIDANCE_CATALOG,
  SECRET_SCOPES,
  SECRET_SCOPE_GUIDANCE,
  USER_ROLES,
  getDisabledPolicyOptionsForRole,
  reconcilePolicyOnRoleChange,
  type OfflineCachePolicy,
  type PortfolioScope,
  type RolePolicyValues,
  type SecretScope,
  type UserRole,
} from '@contabcore/shared';
import { PasswordInput } from '../../components/PasswordInput';
import {
  FieldHelpPopover,
  toggleDirectSecretsPolicy,
  type GuidanceHelpTopic,
} from './UserRoleGuidanceCard';

export interface UserPolicyControlsProps {
  role: UserRole;
  policy: RolePolicyValues;
  testIdPrefix: 'admin-user' | 'admin-edit';
  disabled?: boolean;
  roleLocked?: boolean;
  onChange: (nextRole: UserRole, nextPolicy: RolePolicyValues) => void;
}

const SEL_CLS =
  'mt-1 w-full rounded-md border border-slate-300 px-2 py-1.5 text-xs focus:border-brand focus:outline-none disabled:bg-slate-100';

/** Selectores reutilizables en espanol contable con ayudas (?) y bloqueo preventivo por rol. */
export function UserPolicyControls({
  role,
  policy,
  testIdPrefix,
  disabled,
  roleLocked,
  onChange,
}: UserPolicyControlsProps) {
  const dis = getDisabledPolicyOptionsForRole(role);
  const helpTid = (t: GuidanceHelpTopic) =>
    testIdPrefix === 'admin-user' ? `admin-help-btn-${t}` : `${testIdPrefix}-help-${t}`;

  const selects = [
    {
      topic: 'role' as const,
      tid: `${testIdPrefix}-role-select`,
      label: 'Rol en el Estudio',
      value: role,
      isDisabled: Boolean(disabled || roleLocked),
      note: null as string | null,
      noteTid: '',
      opts: USER_ROLES.map((v) => ({
        value: v,
        label: ROLE_GUIDANCE_CATALOG[v].label,
        blocked: false,
      })),
      onSelect: (v: string) =>
        onChange(v as UserRole, {
          ...reconcilePolicyOnRoleChange(v as UserRole),
          portfolioScope: v === 'ACCOUNTANT_WORKER' ? 'ALL_CLIENTS' : undefined,
        }),
    },
    {
      topic: 'secretScope' as const,
      tid: `${testIdPrefix}-scope-select`,
      label: 'Alcance de Secretos',
      value: policy.secretScope,
      isDisabled: Boolean(disabled),
      note: Object.values(dis.disabledSecretScopes)[0] ?? null,
      noteTid: `${testIdPrefix}-scope-lock-note`,
      opts: SECRET_SCOPES.map((v) => {
        const b = Boolean(dis.disabledSecretScopes[v]);
        return {
          value: v,
          label: `${SECRET_SCOPE_GUIDANCE[v].label}${b ? ' (Bloqueado para este rol)' : ''}`,
          blocked: b,
        };
      }),
      onSelect: (v: string) => onChange(role, { ...policy, secretScope: v as SecretScope }),
    },
    {
      topic: 'offlineCachePolicy' as const,
      tid: `${testIdPrefix}-offline-select`,
      label: 'Política sin Conexión',
      value: policy.offlineCachePolicy,
      isDisabled: Boolean(disabled),
      note: Object.values(dis.disabledOfflinePolicies)[0] ?? null,
      noteTid: `${testIdPrefix}-offline-lock-note`,
      opts: OFFLINE_CACHE_POLICIES.map((v) => {
        const b = Boolean(dis.disabledOfflinePolicies[v]);
        return {
          value: v,
          label: `${OFFLINE_POLICY_GUIDANCE[v].label}${b ? ' (Bloqueado para este rol)' : ''}`,
          blocked: b,
        };
      }),
      onSelect: (v: string) =>
        onChange(role, { ...policy, offlineCachePolicy: v as OfflineCachePolicy }),
    },
  ];

  return (
    <div className="grid grid-cols-1 gap-3 lg:grid-cols-4">
      {selects.map((s) => (
        <div key={s.tid} className="text-xs font-medium text-slate-700">
          <div className="flex items-center">
            <label htmlFor={s.tid}>{s.label}</label>
            <FieldHelpPopover topic={s.topic} label={s.label} testId={helpTid(s.topic)} />
          </div>
          <select
            id={s.tid}
            data-testid={s.tid}
            value={s.value}
            disabled={s.isDisabled}
            onChange={(e) => s.onSelect(e.target.value)}
            className={SEL_CLS}
          >
            {s.opts.map((o) => (
              <option key={o.value} value={o.value} disabled={o.blocked}>
                {o.label}
              </option>
            ))}
          </select>
          {s.note && (
            <p data-testid={s.noteTid} className="mt-1 text-[11px] font-normal text-slate-600">
              {s.note}
            </p>
          )}
        </div>
      ))}
      <div className="flex flex-col justify-start pt-5">
        <label className="flex items-start gap-2 text-xs font-medium text-slate-800">
          <input
            type="checkbox"
            data-testid={`${testIdPrefix}-direct-secrets-checkbox`}
            checked={policy.canViewSecretsDirect}
            disabled={dis.canViewSecretsDisabled || Boolean(disabled)}
            onChange={(e) =>
              onChange(role, toggleDirectSecretsPolicy(role, policy, e.target.checked))
            }
            className="mt-0.5 h-4 w-4 rounded border-slate-300 accent-brand disabled:cursor-not-allowed disabled:opacity-50"
          />
          <span>Ver claves sin Pase Temporal</span>
        </label>
        {dis.canViewSecretsReason && (
          <p
            data-testid={`${testIdPrefix}-direct-lock-note`}
            className="mt-1 text-[11px] font-normal text-amber-800"
          >
            {dis.canViewSecretsReason}
          </p>
        )}
      </div>
      {role === 'ACCOUNTANT_WORKER' && (
        <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs lg:col-span-4">
          <label
            htmlFor={`${testIdPrefix}-portfolio-select`}
            className="block font-medium text-slate-800"
          >
            Alcance de Cartera (Empresas Visibles)
          </label>
          <select
            id={`${testIdPrefix}-portfolio-select`}
            data-testid={`${testIdPrefix}-portfolio-select`}
            value={policy.portfolioScope ?? 'ALL_CLIENTS'}
            disabled={Boolean(disabled)}
            onChange={(e) =>
              onChange(role, { ...policy, portfolioScope: e.target.value as PortfolioScope })
            }
            className={`${SEL_CLS} max-w-md bg-white`}
          >
            {PORTFOLIO_SCOPES.map((sc) => (
              <option key={sc} value={sc}>
                {PORTFOLIO_SCOPE_GUIDANCE[sc].label}
              </option>
            ))}
          </select>
          <p
            data-testid={`${testIdPrefix}-portfolio-note`}
            className="mt-1 text-[11px] font-normal text-slate-600"
          >
            {
              PORTFOLIO_SCOPE_GUIDANCE[
                policy.portfolioScope === 'ASSIGNED_ONLY' ? 'ASSIGNED_ONLY' : 'ALL_CLIENTS'
              ].description
            }{' '}
            {
              PORTFOLIO_SCOPE_GUIDANCE[
                policy.portfolioScope === 'ASSIGNED_ONLY' ? 'ASSIGNED_ONLY' : 'ALL_CLIENTS'
              ].securityNote
            }
          </p>
        </div>
      )}
    </div>
  );
}

export interface UserCredentialsResetPanelProps {
  open: boolean;
  disabled: boolean;
  hasPin: boolean;
  newPassword: string;
  confirmPassword: string;
  newPin: string;
  clearPin: boolean;
  onToggleOpen: () => void;
  onPasswordChange: (value: string) => void;
  onConfirmChange: (value: string) => void;
  onPinChange: (value: string) => void;
  onClearPinChange: (checked: boolean) => void;
}

const PW_CLS = 'cc-input mt-0 py-1.5 pr-9 text-xs';

/** Seccion desplegable para restablecer contrasena (doble confirmacion) y PIN rapido en edicion. */
export function UserCredentialsResetPanel(p: UserCredentialsResetPanelProps) {
  const hasPwInput = p.newPassword.length > 0 || p.confirmPassword.length > 0;
  const pwLengthInvalid = p.newPassword.length > 0 && p.newPassword.length < 8;
  const pwMismatch = hasPwInput && p.newPassword !== p.confirmPassword;

  return (
    <div className="rounded-lg border border-slate-200 p-3">
      <button
        type="button"
        data-testid="admin-edit-toggle-credentials-btn"
        onClick={p.onToggleOpen}
        className="inline-flex items-center gap-1.5 font-semibold text-brand-text hover:underline"
      >
        <KeyRound className="h-3.5 w-3.5" />
        {p.open
          ? 'Ocultar restablecimiento de Contraseña o PIN Rápido'
          : 'Restablecer Contraseña o PIN Rápido'}
      </button>
      {p.open && (
        <div
          data-testid="admin-edit-credentials-section"
          className="mt-3 grid grid-cols-1 gap-3 border-t border-slate-200 pt-3 sm:grid-cols-3"
        >
          <label className="font-medium text-slate-700">
            Nueva Contraseña (opcional)
            <PasswordInput
              minLength={8}
              testId="admin-edit-password-input"
              autoComplete="new-password"
              disabled={p.disabled}
              value={p.newPassword}
              onChange={(e) => p.onPasswordChange(e.target.value)}
              placeholder="Mínimo 8 caracteres"
              inputClassName={PW_CLS}
              showLabel="Mostrar nueva contraseña"
              hideLabel="Ocultar nueva contraseña"
            />
          </label>
          <label className="font-medium text-slate-700">
            Confirmar Nueva Contraseña
            <PasswordInput
              testId="admin-edit-password-confirm-input"
              autoComplete="new-password"
              disabled={p.disabled}
              value={p.confirmPassword}
              onChange={(e) => p.onConfirmChange(e.target.value)}
              placeholder="Repita nueva contraseña"
              inputClassName={PW_CLS}
              showLabel="Mostrar confirmación"
              hideLabel="Ocultar confirmación"
            />
            {hasPwInput && (
              <span
                data-testid="admin-edit-password-match"
                className={`mt-1 inline-flex items-center gap-1 text-[11px] ${pwLengthInvalid || pwMismatch ? 'text-red-700' : 'text-emerald-700'}`}
              >
                {pwLengthInvalid ? (
                  'La nueva contraseña debe tener al menos 8 caracteres.'
                ) : pwMismatch ? (
                  'Las contraseñas no coinciden.'
                ) : (
                  <>
                    <CheckCircle2 className="h-3 w-3" /> Las contraseñas coinciden
                  </>
                )}
              </span>
            )}
          </label>
          <div>
            <label className="block font-medium text-slate-700">
              <span className="flex items-center justify-between">
                <span>Nuevo PIN Rápido (4–6 dígitos)</span>
                <span
                  data-testid="admin-edit-pin-counter"
                  className="tabular-fiscal text-[11px] text-slate-500"
                >
                  {p.newPin.length}/6 dígitos
                </span>
              </span>
              <PasswordInput
                testId="admin-edit-pin-input"
                inputMode="numeric"
                pattern="[0-9]{4,6}"
                maxLength={6}
                autoComplete="off"
                disabled={p.disabled || p.clearPin}
                value={p.newPin}
                onChange={(e) => p.onPinChange(e.target.value.replace(/\D/g, '').slice(0, 6))}
                placeholder="4 a 6 dígitos (opcional)"
                inputClassName={`tabular-fiscal ${PW_CLS}`}
                showLabel="Mostrar nuevo PIN"
                hideLabel="Ocultar nuevo PIN"
              />
            </label>
            {p.hasPin && (
              <label className="mt-2 flex items-center gap-2 text-[11px] font-medium text-slate-700">
                <input
                  type="checkbox"
                  data-testid="admin-edit-clear-pin-checkbox"
                  checked={p.clearPin}
                  disabled={p.disabled || p.newPin.length > 0}
                  onChange={(e) => p.onClearPinChange(e.target.checked)}
                  className="h-3.5 w-3.5 rounded border-slate-300 accent-brand"
                />
                Quitar PIN rápido
              </label>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
