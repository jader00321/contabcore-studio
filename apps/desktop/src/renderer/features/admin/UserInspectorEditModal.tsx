import { useEffect, useRef, useState, type FormEvent } from 'react';
import { createPortal } from 'react-dom';
import { AlertTriangle, Loader2, ShieldAlert, Unlock, X } from 'lucide-react';
import { buildLiveRoleGuidance, type RolePolicyValues, type UserRole } from '@contabcore/shared';
import { ModalDraftFooter } from '../../components/ModalDraftFooter';
import { useBackdropClose } from '../../components/useBackdropClose';
import { useModalDraftStore } from '../../hooks/useModalDraftStore';
import type { AdminUserRecord, UpdateAdminUserPolicyInput } from '../../services/admin-bridge';
import { getMutationGuardProps } from '../../services/contingency-guard';
import {
  formatOfflineCachePolicyLabel,
  formatPeruDateTime,
  formatPortfolioScopeLabel,
  formatSecretScopeLabel,
  formatUserRoleLabel,
} from '../../services/ui-labels';
import { UserCredentialsResetPanel, UserPolicyControls } from './UserPolicyControls';
import { UserRoleGuidanceCard } from './UserRoleGuidanceCard';

const MODAL_ID = 'user-inspector';

export interface UserInspectorEditModalProps {
  user: AdminUserRecord;
  currentUserId: string;
  activeSuperadminCount: number;
  isContingencyOffline: boolean;
  onClose: () => void;
  onSave: (input: UpdateAdminUserPolicyInput) => Promise<void>;
  onUnlockPin: (userId: string) => Promise<void>;
}

const INP_CLS =
  'mt-1 w-full rounded-md border border-slate-300 px-2.5 py-1.5 text-xs focus:border-brand focus:outline-none disabled:bg-slate-100';
const ERR_CLS =
  'flex items-center gap-2 rounded-lg border border-red-300 bg-red-50 px-3 py-2 text-red-800';
const GUARD_CLS =
  'flex items-center gap-2 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-[11px] text-amber-900';

function getPinBadgeText(user: AdminUserRecord): string {
  if (user.pinLocked)
    return `PIN bloqueado${user.pinLockedUntil ? ` hasta ${formatPeruDateTime(user.pinLockedUntil)}` : ''}`;
  if (user.hasPin === true)
    return `PIN configurado${(user.pinFailedAttempts ?? 0) > 0 ? ` (${user.pinFailedAttempts} intentos)` : ''}`;
  return user.hasPin === false ? 'Sin PIN configurado' : 'PIN pendiente de verificación';
}

/** Modal protegido por OverlayOcclusionProvider para inspeccion y edicion integral de usuario. */
export function UserInspectorEditModal({
  user,
  currentUserId,
  activeSuperadminCount,
  isContingencyOffline,
  onClose,
  onSave,
  onUnlockPin,
}: UserInspectorEditModalProps) {
  const basePolicy: RolePolicyValues = {
    canViewSecretsDirect: user.canViewSecretsDirect,
    secretScope: user.secretScope,
    offlineCachePolicy: user.offlineCachePolicy,
    portfolioScope: user.portfolioScope ?? 'ALL_CLIENTS',
  };
  const initialDraft = useRef(
    useModalDraftStore.getState().getDraft<{
      fullName?: string;
      role?: UserRole;
      policy?: RolePolicyValues;
      isActive?: boolean;
      showCreds?: boolean;
      clearPin?: boolean;
    }>(MODAL_ID, user.id),
  ).current;

  const [fullName, setFullName] = useState(initialDraft?.fullName ?? user.fullName);
  const [role, setRole] = useState<UserRole>(initialDraft?.role ?? user.role);
  const [policy, setPolicy] = useState<RolePolicyValues>(initialDraft?.policy ?? basePolicy);
  const [isActive, setIsActive] = useState(initialDraft?.isActive ?? user.isActive);
  const [showCreds, setShowCreds] = useState(initialDraft?.showCreds ?? false);
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [newPin, setNewPin] = useState('');
  const [clearPin, setClearPin] = useState(initialDraft?.clearPin ?? false);
  const [saving, setSaving] = useState(false);
  const [unlocking, setUnlocking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const backdropProps = useBackdropClose(onClose, !saving);

  useEffect(() => {
    useModalDraftStore.getState().markModalOpen(MODAL_ID, user.id);
    return () => useModalDraftStore.getState().markModalClosed(MODAL_ID);
  }, [user.id]);

  const syncDraft = (next: {
    fullName: string;
    role: UserRole;
    policy: RolePolicyValues;
    isActive: boolean;
    showCreds: boolean;
    clearPin: boolean;
  }) => {
    const isClean =
      next.fullName === user.fullName &&
      next.role === user.role &&
      next.isActive === user.isActive &&
      next.showCreds === false &&
      next.clearPin === false &&
      next.policy.canViewSecretsDirect === basePolicy.canViewSecretsDirect &&
      next.policy.secretScope === basePolicy.secretScope &&
      next.policy.offlineCachePolicy === basePolicy.offlineCachePolicy &&
      next.policy.portfolioScope === basePolicy.portfolioScope;
    if (isClean) {
      useModalDraftStore.getState().clearDraft(MODAL_ID);
    } else {
      useModalDraftStore.getState().saveDraft(MODAL_ID, next, user.id);
    }
  };

  const handleClearForm = () => {
    setFullName(user.fullName);
    setRole(user.role);
    setPolicy(basePolicy);
    setIsActive(user.isActive);
    setShowCreds(false);
    setNewPassword('');
    setConfirmPassword('');
    setNewPin('');
    setClearPin(false);
    setError(null);
    useModalDraftStore.getState().clearDraft(MODAL_ID);
  };

  const isSelf = user.id === currentUserId;
  const isLastSuperadmin =
    user.role === 'SUPERADMIN' && user.isActive && activeSuperadminCount <= 1;
  const roleOrStatusLocked = isSelf || isLastSuperadmin;
  const guard = getMutationGuardProps(isContingencyOffline, 'Editar usuario y permisos');
  const guidance = buildLiveRoleGuidance(role, policy);
  const hasPwInput = newPassword.length > 0 || confirmPassword.length > 0;
  const pwLengthInvalid = newPassword.length > 0 && newPassword.length < 8;
  const pwMismatch = hasPwInput && newPassword !== confirmPassword;
  const pinInvalid = newPin.length > 0 && (newPin.length < 4 || newPin.length > 6);
  const credsInvalid = pwLengthInvalid || pwMismatch || pinInvalid || fullName.trim().length < 2;
  const setClear =
    <T,>(fn: (v: T) => void) =>
    (v: T) => {
      setError(null);
      fn(v);
    };

  const handleUnlock = () => {
    setUnlocking(true);
    setError(null);
    void onUnlockPin(user.id)
      .catch((err) =>
        setError(err instanceof Error ? err.message : 'No se pudo desbloquear el PIN.'),
      )
      .finally(() => setUnlocking(false));
  };

  const handleSubmit = async (evt: FormEvent<HTMLFormElement>) => {
    evt.preventDefault();
    if (guard.disabled || saving || !guidance.isValid || credsInvalid) return;
    setSaving(true);
    setError(null);
    try {
      const payload: UpdateAdminUserPolicyInput = {
        id: user.id,
        fullName: fullName.trim(),
        role,
        ...policy,
        isActive,
      };
      if (newPassword.length > 0) payload.password = newPassword;
      if (newPin.length > 0) payload.pin = newPin;
      else if (clearPin) payload.clearPin = true;
      await onSave(payload);
      useModalDraftStore.getState().clearDraft(MODAL_ID);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudieron guardar los cambios.');
    } finally {
      setSaving(false);
    }
  };

  const guardBanners = [
    [
      isSelf,
      'admin-edit-self-guard',
      'Es tu cuenta en sesión: por seguridad no puedes desactivar tu acceso ni cambiar tu propio rol.',
    ],
    [
      isLastSuperadmin,
      'admin-edit-last-superadmin-guard',
      'Es el último Jefe del Estudio activo: debe permanecer activo y conservar este rol.',
    ],
  ] as const;

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Inspección y edición de ${user.fullName}`}
      data-testid="admin-user-inspector-modal"
      {...backdropProps}
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
    >
      <form
        onSubmit={(e) => void handleSubmit(e)}
        className="animate-modal-enter flex max-h-[90vh] w-full max-w-3xl flex-col rounded-xl border border-slate-300 bg-white shadow-xl"
      >
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3">
          <div>
            <h3 className="text-sm font-bold text-slate-900">
              Ficha de Usuario: {user.fullName}{' '}
              <span className="font-mono text-xs text-slate-500">@{user.username}</span>
              {isSelf && (
                <span className="ml-1.5 rounded bg-brand-soft px-1.5 py-0.5 text-[10px] font-semibold text-brand-text">
                  (Tú)
                </span>
              )}
            </h3>
            <p className="text-[11px] text-slate-600">
              {formatUserRoleLabel(user.role)} · {user.isActive ? 'Activo' : 'Desactivado'}
            </p>
          </div>
          <button
            type="button"
            data-testid="admin-edit-close-icon-btn"
            onClick={onClose}
            aria-label="Cerrar ficha de usuario"
            className="rounded-lg p-1 text-slate-500 hover:bg-slate-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-4 overflow-y-auto p-5 text-xs">
          <section className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 p-3">
            <div className="space-y-1 text-[11px] text-slate-700">
              <p>
                <span className="font-semibold text-slate-900">Estado de PIN rápido:</span>{' '}
                <span data-testid="admin-inspector-pin-status">{getPinBadgeText(user)}</span>
              </p>
              <p>
                <span className="font-semibold text-slate-900">Política actual:</span>{' '}
                {formatSecretScopeLabel(user.secretScope)} ·{' '}
                {formatOfflineCachePolicyLabel(user.offlineCachePolicy)}
                {user.role === 'ACCOUNTANT_WORKER' && (
                  <> · {formatPortfolioScopeLabel(user.portfolioScope)}</>
                )}
              </p>
              <p className="text-slate-600">
                Creado: {formatPeruDateTime(user.createdAt)} · Actualizado:{' '}
                {formatPeruDateTime(user.updatedAt)}
              </p>
            </div>
            {user.pinLocked && (
              <button
                type="button"
                data-testid="admin-inspector-unlock-pin-btn"
                disabled={guard.disabled || unlocking}
                title={guard.title}
                onClick={handleUnlock}
                className="inline-flex items-center gap-1 rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1.5 text-[11px] font-semibold text-amber-900 disabled:opacity-50"
              >
                <Unlock className="h-3.5 w-3.5" /> Desbloquear PIN
              </button>
            )}
          </section>

          {guardBanners.map(
            ([show, tid, msg]) =>
              show && (
                <div key={tid} data-testid={tid} className={GUARD_CLS}>
                  <ShieldAlert className="h-4 w-4 shrink-0" />
                  {msg}
                </div>
              ),
          )}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="font-medium text-slate-700">
              Nombre Completo
              <input
                type="text"
                data-testid="admin-edit-fullname-input"
                value={fullName}
                onChange={(e) => {
                  const val = e.target.value;
                  setClear(setFullName)(val);
                  syncDraft({ fullName: val, role, policy, isActive, showCreds, clearPin });
                }}
                required
                minLength={2}
                disabled={guard.disabled}
                className={INP_CLS}
              />
            </label>
            <label className="font-medium text-slate-700">
              Estado de Cuenta
              <select
                data-testid="admin-edit-status-select"
                value={isActive ? 'ACTIVE' : 'INACTIVE'}
                disabled={roleOrStatusLocked || guard.disabled}
                onChange={(e) => {
                  const active = e.target.value === 'ACTIVE';
                  setClear(setIsActive)(active);
                  syncDraft({ fullName, role, policy, isActive: active, showCreds, clearPin });
                }}
                className={INP_CLS}
              >
                <option value="ACTIVE">Activo (Puede iniciar sesión)</option>
                <option value="INACTIVE">Desactivado (Acceso revocado)</option>
              </select>
            </label>
          </div>

          <UserPolicyControls
            role={role}
            policy={policy}
            testIdPrefix="admin-edit"
            disabled={guard.disabled}
            roleLocked={roleOrStatusLocked}
            onChange={(r, p) => {
              setError(null);
              setRole(r);
              setPolicy(p);
              syncDraft({ fullName, role: r, policy: p, isActive, showCreds, clearPin });
            }}
          />
          <UserRoleGuidanceCard
            role={role}
            policy={policy}
            testId="admin-user-inspector-guidance"
          />

          <UserCredentialsResetPanel
            open={showCreds}
            disabled={guard.disabled}
            hasPin={user.hasPin === true}
            newPassword={newPassword}
            confirmPassword={confirmPassword}
            newPin={newPin}
            clearPin={clearPin}
            onToggleOpen={() => {
              const nextShow = !showCreds;
              setShowCreds(nextShow);
              syncDraft({ fullName, role, policy, isActive, showCreds: nextShow, clearPin });
            }}
            onPasswordChange={setClear(setNewPassword)}
            onConfirmChange={setClear(setConfirmPassword)}
            onPinChange={setClear(setNewPin)}
            onClearPinChange={(v) => {
              setClear(setClearPin)(v);
              syncDraft({ fullName, role, policy, isActive, showCreds, clearPin: v });
            }}
          />

          {!guidance.isValid && (
            <div role="alert" data-testid="admin-edit-policy-error" className={ERR_CLS}>
              <AlertTriangle className="h-4 w-4 shrink-0" />
              <span>
                {guidance.warnings[0] ??
                  `Combinación no válida para rol ${formatUserRoleLabel(role)}.`}
              </span>
            </div>
          )}
          {error && (
            <div role="alert" data-testid="admin-edit-error" className={ERR_CLS}>
              {error}
            </div>
          )}
        </div>

        <div className="space-y-2.5 border-t border-slate-200 px-5 py-3">
          <ModalDraftFooter onClear={handleClearForm} disabled={saving} />
          <div className="flex justify-end gap-2">
            <button
              type="button"
              data-testid="admin-edit-cancel-btn"
              onClick={onClose}
              className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
            >
              Cerrar
            </button>
            <button
              type="submit"
              data-testid="admin-edit-save-btn"
              disabled={guard.disabled || saving || !guidance.isValid || credsInvalid}
              title={guard.title}
              className="cc-btn-press inline-flex items-center gap-1.5 rounded-lg bg-brand px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-brand-hover disabled:cursor-not-allowed disabled:opacity-50"
            >
              {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}Guardar Cambios
            </button>
          </div>
        </div>
      </form>
    </div>,
    document.body,
  );
}
