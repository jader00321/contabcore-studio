import { useState, type FormEvent } from 'react';
import { AlertTriangle, BookOpen, CheckCircle2, Loader2, UserPlus } from 'lucide-react';
import {
  buildLiveRoleGuidance,
  reconcilePolicyOnRoleChange,
  type RolePolicyValues,
  type UserRole,
} from '@contabcore/shared';
import { PasswordInput } from '../../components/PasswordInput';
import type { CreateAdminUserInput } from '../../services/admin-bridge';
import { getMutationGuardProps } from '../../services/contingency-guard';
import { formatUserRoleLabel } from '../../services/ui-labels';
import { UserPolicyControls } from './UserPolicyControls';
import { UserRoleGuidanceCard } from './UserRoleGuidanceCard';

export interface UserCreateFormProps {
  isContingencyOffline: boolean;
  onCreateUser: (input: CreateAdminUserInput) => Promise<void>;
  onOpenGuide: () => void;
}

interface CreateUserFormState {
  username: string;
  fullName: string;
  password: string;
  pin: string;
  role: UserRole;
  policy: RolePolicyValues;
}

const makeInitialState = (): CreateUserFormState => ({
  username: '',
  fullName: '',
  password: '',
  pin: '',
  role: 'ACCOUNTANT_WORKER',
  policy: {
    ...reconcilePolicyOnRoleChange('ACCOUNTANT_WORKER'),
    portfolioScope: 'ALL_CLIENTS',
  },
});

const INP_CLS =
  'mt-1 w-full rounded-md border border-slate-300 px-2.5 py-1.5 text-xs focus:border-brand focus:outline-none';

/** Formulario en espanol contable para alta de usuarios con guia interactiva y PasswordInput. */
export function UserCreateForm({
  isContingencyOffline,
  onCreateUser,
  onOpenGuide,
}: UserCreateFormProps) {
  const [form, setForm] = useState<CreateUserFormState>(makeInitialState);
  const [saving, setSaving] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const guidance = buildLiveRoleGuidance(form.role, form.policy);
  const guard = getMutationGuardProps(isContingencyOffline, 'Gestionar usuarios y roles');
  const pinInvalid = form.pin.length > 0 && (form.pin.length < 4 || form.pin.length > 6);
  const pwShort = form.password.length > 0 && form.password.length < 8;

  const updateForm = (patch: Partial<CreateUserFormState>) => {
    setActionError(null);
    setSuccessMsg(null);
    setForm((prev) => ({ ...prev, ...patch }));
  };

  const handleSubmit = async (evt: FormEvent<HTMLFormElement>) => {
    evt.preventDefault();
    if (!guidance.isValid || guard.disabled || saving) return;
    const username = form.username.trim();
    const fullName = form.fullName.trim();
    if (username.length < 3 || /\s/.test(username)) {
      setActionError('El usuario debe tener al menos 3 caracteres y sin espacios.');
      return;
    }
    if (fullName.length < 2) {
      setActionError('Ingrese el nombre completo del integrante del estudio.');
      return;
    }
    if (form.password.length < 8) {
      setActionError('La contraseña inicial debe tener al menos 8 caracteres.');
      return;
    }
    if (pinInvalid) {
      setActionError('Si registra PIN rápido, debe contener entre 4 y 6 dígitos.');
      return;
    }

    setSaving(true);
    setActionError(null);
    setSuccessMsg(null);
    try {
      await onCreateUser({
        username,
        fullName,
        password: form.password,
        pin: form.pin.length > 0 ? form.pin : null,
        role: form.role,
        ...form.policy,
      });
      setForm(makeInitialState());
      setSuccessMsg(`Usuario ${username} creado correctamente.`);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'No se pudo crear el usuario.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <form
      data-testid="admin-user-create-form"
      onSubmit={(e) => void handleSubmit(e)}
      className="rounded-xl border border-slate-300 bg-white p-4 shadow-sm"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-2.5">
        <div className="flex items-center gap-2">
          <UserPlus className="h-4 w-4 text-brand" strokeWidth={1.75} />
          <h3 className="text-sm font-bold text-slate-900">Alta de Usuario y Permisos</h3>
        </div>
        <button
          type="button"
          data-testid="admin-users-open-guide-btn"
          onClick={onOpenGuide}
          className="inline-flex items-center gap-1.5 rounded-lg border border-brand-border bg-brand-soft px-2.5 py-1 text-xs font-semibold text-brand-text hover:bg-brand-soft-hover"
        >
          <BookOpen className="h-3.5 w-3.5" /> Ver Guía Completa de Roles y Seguridad
        </button>
      </div>

      <div className="mt-3 grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-4">
        <label className="text-xs font-medium text-slate-700">
          Usuario de Acceso
          <input
            type="text"
            data-testid="admin-user-username-input"
            value={form.username}
            onChange={(e) => updateForm({ username: e.target.value })}
            required
            minLength={3}
            placeholder="ej. jperez"
            className={INP_CLS}
          />
        </label>
        <label className="text-xs font-medium text-slate-700">
          Nombre Completo
          <input
            type="text"
            data-testid="admin-user-fullname-input"
            value={form.fullName}
            onChange={(e) => updateForm({ fullName: e.target.value })}
            required
            minLength={2}
            placeholder="ej. Juan Pérez Soto"
            className={INP_CLS}
          />
        </label>
        <label className="text-xs font-medium text-slate-700">
          <span className="flex items-center justify-between">
            <span>Contraseña Inicial</span>
            <span
              data-testid="admin-user-password-hint"
              className={`text-[11px] ${form.password.length >= 8 ? 'font-semibold text-emerald-700' : pwShort ? 'font-semibold text-amber-700' : 'text-slate-500'}`}
            >
              {form.password.length >= 8 ? 'Longitud válida' : 'Mínimo 8 caracteres'}
            </span>
          </span>
          <PasswordInput
            required
            minLength={8}
            testId="admin-user-password-input"
            autoComplete="new-password"
            value={form.password}
            onChange={(e) => updateForm({ password: e.target.value })}
            placeholder="Mínimo 8 caracteres"
            inputClassName="cc-input mt-0 py-1.5 pr-9 text-xs"
            showLabel="Mostrar contraseña inicial"
            hideLabel="Ocultar contraseña inicial"
          />
        </label>
        <label className="text-xs font-medium text-slate-700">
          <span className="flex items-center justify-between">
            <span>PIN Rápido (Opcional, 4–6 dígitos)</span>
            <span
              data-testid="admin-user-pin-counter"
              className={`tabular-fiscal text-[11px] font-semibold ${form.pin.length >= 4 ? 'text-emerald-700' : form.pin.length > 0 ? 'text-amber-700' : 'text-slate-500'}`}
            >
              {form.pin.length}/6 dígitos
            </span>
          </span>
          <PasswordInput
            testId="admin-user-pin-input"
            inputMode="numeric"
            pattern="[0-9]{4,6}"
            maxLength={6}
            autoComplete="off"
            value={form.pin}
            onChange={(e) => updateForm({ pin: e.target.value.replace(/\D/g, '').slice(0, 6) })}
            placeholder="4 a 6 dígitos (opcional)"
            inputClassName="tabular-fiscal cc-input mt-0 py-1.5 pr-9 text-xs"
            showLabel="Mostrar PIN rápido"
            hideLabel="Ocultar PIN rápido"
          />
        </label>
      </div>

      {pinInvalid && (
        <p className="mt-1.5 text-[11px] font-medium text-amber-800">
          El PIN rápido es opcional; si decide configurarlo, ingrese entre 4 y 6 dígitos numéricos.
        </p>
      )}

      <div className="mt-3">
        <UserPolicyControls
          role={form.role}
          policy={form.policy}
          testIdPrefix="admin-user"
          disabled={saving}
          onChange={(role, policy) => updateForm({ role, policy })}
        />
      </div>

      <div className="mt-3">
        <UserRoleGuidanceCard
          role={form.role}
          policy={form.policy}
          testId="admin-user-create-guidance"
        />
      </div>

      {!guidance.isValid && (
        <div
          role="alert"
          data-testid="admin-user-policy-error"
          className="mt-3 flex items-center gap-2 rounded-lg border border-red-300 bg-red-50 px-3 py-2 text-xs text-red-800"
        >
          <AlertTriangle className="h-4 w-4 shrink-0" />
          <span>
            {guidance.warnings[0] ??
              `Combinación no válida para rol ${formatUserRoleLabel(form.role)}.`}
          </span>
        </div>
      )}
      {actionError && (
        <div
          role="alert"
          data-testid="admin-user-create-error"
          className="mt-2 rounded-lg border border-red-300 bg-red-50 px-3 py-2 text-xs text-red-800"
        >
          {actionError}
        </div>
      )}
      {successMsg && (
        <div
          role="status"
          data-testid="admin-user-create-success"
          className="mt-2 flex items-center gap-2 rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-2 text-xs text-emerald-900"
        >
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          {successMsg}
        </div>
      )}

      <div className="mt-3 flex justify-end">
        <button
          type="submit"
          data-testid="admin-user-create-submit"
          disabled={!guidance.isValid || guard.disabled || saving || pinInvalid}
          title={guard.title}
          className="inline-flex items-center gap-1.5 rounded-lg bg-brand px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-brand-hover disabled:cursor-not-allowed disabled:opacity-50"
        >
          {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
          Crear Usuario
        </button>
      </div>
    </form>
  );
}
