import { useState, type FormEvent } from 'react';
import { AlertTriangle, Loader2, Unlock, UserPlus, Users } from 'lucide-react';
import {
  isRolePolicyCombinationValid,
  OFFLINE_CACHE_POLICIES,
  SECRET_SCOPES,
  USER_ROLES,
  type OfflineCachePolicy,
  type SecretScope,
  type UserRole,
} from '@contabcore/shared';
import type {
  AdminUserRecord,
  CreateAdminUserInput,
  UpdateAdminUserPolicyInput,
} from '../../services/admin-bridge';
import { getMutationGuardProps } from '../../services/contingency-guard';
import { formatUserRoleLabel } from '../../services/ui-labels';

export interface UsersPermissionsPanelProps {
  users: AdminUserRecord[];
  loading: boolean;
  isContingencyOffline: boolean;
  onCreateUser: (input: CreateAdminUserInput) => Promise<void>;
  onUpdatePolicy: (input: UpdateAdminUserPolicyInput) => Promise<void>;
  onUnlockPin: (userId: string) => Promise<void>;
}

/** Gestion RBAC de usuarios, alcance de secretos y desbloqueo de PIN (Exclusivo SUPERADMIN). */
export function UsersPermissionsPanel(p: UsersPermissionsPanelProps) {
  const [form, setForm] = useState({
    username: '',
    fullName: '',
    password: '',
    role: 'ACCOUNTANT_WORKER' as UserRole,
    canViewSecretsDirect: false,
    secretScope: 'NONE' as SecretScope,
    offlineCachePolicy: 'DIRECTORY_ONLY' as OfflineCachePolicy,
  });
  const [saving, setSaving] = useState(false);
  const [unlockingId, setUnlockingId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const policyValid = isRolePolicyCombinationValid(
    form.role,
    form.canViewSecretsDirect,
    form.secretScope,
    form.offlineCachePolicy,
  );
  const guard = getMutationGuardProps(p.isContingencyOffline, 'Gestionar usuarios y roles');

  const handleSubmit = async (evt: FormEvent<HTMLFormElement>) => {
    evt.preventDefault();
    if (!policyValid || guard.disabled || saving) return;
    setSaving(true);
    setActionError(null);
    try {
      await p.onCreateUser({
        ...form,
        username: form.username.trim(),
        fullName: form.fullName.trim(),
      });
      setForm((prev) => ({ ...prev, username: '', fullName: '', password: '' }));
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'No se pudo crear el usuario.');
    } finally {
      setSaving(false);
    }
  };

  const toggleDirect = async (u: AdminUserRecord) => {
    if (guard.disabled) return;
    const nextDirect = !u.canViewSecretsDirect;
    if (!isRolePolicyCombinationValid(u.role, nextDirect, u.secretScope, u.offlineCachePolicy)) {
      setActionError(
        `Combinación no válida para ${formatUserRoleLabel(u.role)} con alcance ${u.secretScope}.`,
      );
      return;
    }
    await p.onUpdatePolicy({ id: u.id, canViewSecretsDirect: nextDirect });
  };

  const textInputs = [
    ['username', 'Usuario', 'text', 3, 'admin-user-username-input'],
    ['fullName', 'Nombre Completo', 'text', 2, 'admin-user-fullname-input'],
    ['password', 'Contraseña Inicial', 'password', 8, 'admin-user-password-input'],
  ] as const;

  const selectFields = [
    ['role', 'Rol', 'admin-user-role-select', USER_ROLES],
    ['secretScope', 'Alcance Secretos', 'admin-user-scope-select', SECRET_SCOPES],
    ['offlineCachePolicy', 'Política Offline', 'admin-user-offline-select', OFFLINE_CACHE_POLICIES],
  ] as const;

  return (
    <div className="flex flex-col gap-3">
      <form
        data-testid="admin-user-create-form"
        onSubmit={(e) => void handleSubmit(e)}
        className="rounded-xl border border-slate-300 bg-white p-4 shadow-sm"
      >
        <div className="flex items-center gap-2 border-b border-slate-200 pb-2">
          <UserPlus className="h-4 w-4 text-brand" strokeWidth={1.75} />
          <h3 className="text-sm font-bold text-slate-900">Alta de Usuario y Permisos</h3>
        </div>
        <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-3">
          {textInputs.map(([field, label, type, min, tid]) => (
            <label key={field} className="text-xs font-medium text-slate-700">
              {label}
              <input
                type={type}
                data-testid={tid}
                value={form[field]}
                onChange={(e) => setForm({ ...form, [field]: e.target.value })}
                required
                minLength={min}
                className="mt-1 w-full rounded-md border border-slate-300 px-2.5 py-1.5 text-xs"
              />
            </label>
          ))}
        </div>

        <div className="mt-2.5 grid grid-cols-1 gap-2.5 sm:grid-cols-4">
          {selectFields.map(([field, label, tid, opts]) => (
            <label key={field} className="text-xs font-medium text-slate-700">
              {label}
              <select
                data-testid={tid}
                value={form[field]}
                onChange={(e) => setForm({ ...form, [field]: e.target.value })}
                className="mt-1 w-full rounded-md border border-slate-300 px-2 py-1.5 text-xs"
              >
                {opts.map((opt) => (
                  <option key={opt} value={opt}>
                    {opt}
                  </option>
                ))}
              </select>
            </label>
          ))}
          <label className="mt-5 flex items-center gap-2 text-xs font-medium text-slate-800">
            <input
              type="checkbox"
              data-testid="admin-user-direct-secrets-checkbox"
              checked={form.canViewSecretsDirect}
              onChange={(e) => setForm({ ...form, canViewSecretsDirect: e.target.checked })}
              className="h-4 w-4 rounded border-slate-300"
            />
            Ver secretos sin Pase
          </label>
        </div>

        {!policyValid && (
          <div
            role="alert"
            data-testid="admin-user-policy-error"
            className="mt-3 flex items-center gap-2 rounded-lg border border-red-300 bg-red-50 px-3 py-2 text-xs text-red-800"
          >
            <AlertTriangle className="h-4 w-4 shrink-0" />
            Combinación no válida para rol {formatUserRoleLabel(form.role)}: verifique visibilidad
            directa, alcance y política sin conexión.
          </div>
        )}
        {actionError && (
          <div
            role="alert"
            className="mt-2 rounded-lg border border-red-300 bg-red-50 px-3 py-2 text-xs text-red-800"
          >
            {actionError}
          </div>
        )}

        <div className="mt-3 flex justify-end">
          <button
            type="submit"
            data-testid="admin-user-create-submit"
            disabled={!policyValid || guard.disabled || saving}
            title={guard.title}
            className="inline-flex items-center gap-1.5 rounded-lg bg-brand px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-brand-hover disabled:cursor-not-allowed disabled:opacity-50"
          >
            {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            Crear Usuario
          </button>
        </div>
      </form>

      <section className="rounded-xl border border-slate-300 bg-white p-4 shadow-sm">
        <div className="mb-2 flex items-center gap-2">
          <Users className="h-4 w-4 text-slate-700" strokeWidth={1.75} />
          <h3 className="text-sm font-bold text-slate-900">
            Usuarios del Estudio ({p.users.length})
          </h3>
        </div>
        {p.loading && p.users.length === 0 ? (
          <p className="py-4 text-center text-xs text-slate-500">Cargando usuarios...</p>
        ) : p.users.length === 0 ? (
          <p className="py-4 text-center text-xs text-slate-500">Sin usuarios registrados.</p>
        ) : (
          <ul className="divide-y divide-slate-200 text-xs">
            {p.users.map((u) => (
              <li key={u.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <div>
                  <p className="font-semibold text-slate-900">
                    {u.fullName} <span className="font-mono text-slate-500">({u.username})</span>
                  </p>
                  <p className="text-[11px] text-slate-600">
                    {formatUserRoleLabel(u.role)} · Alcance: {u.secretScope} · Offline:{' '}
                    {u.offlineCachePolicy}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={guard.disabled}
                    title={guard.title}
                    onClick={() => void toggleDirect(u)}
                    className="rounded-md border border-slate-300 bg-slate-50 px-2 py-1 text-[11px] font-medium text-slate-700 disabled:opacity-50"
                  >
                    {u.canViewSecretsDirect ? 'Directo: SÍ' : 'Directo: NO'}
                  </button>
                  {u.pinLocked && (
                    <button
                      type="button"
                      data-testid={`admin-user-unlock-pin-${u.id}`}
                      disabled={guard.disabled || unlockingId === u.id}
                      title={guard.title}
                      onClick={() => {
                        setUnlockingId(u.id);
                        void p.onUnlockPin(u.id).finally(() => setUnlockingId(null));
                      }}
                      className="inline-flex items-center gap-1 rounded-md border border-amber-300 bg-amber-50 px-2 py-1 text-[11px] font-semibold text-amber-900 disabled:opacity-50"
                    >
                      <Unlock className="h-3 w-3" /> Desbloquear PIN
                    </button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
