import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Copy, Eye, HelpCircle, Search, Unlock, Users } from 'lucide-react';
import { USER_ROLES, type UserRole } from '@contabcore/shared';
import { pushToast } from '../../hooks/useToastStore';
import type {
  AdminUserRecord,
  CreateAdminUserInput,
  UpdateAdminUserPolicyInput,
} from '../../services/admin-bridge';
import { getMutationGuardProps } from '../../services/contingency-guard';
import {
  formatOfflineCachePolicyLabel,
  formatPortfolioScopeLabel,
  formatSecretScopeLabel,
  formatUserRoleLabel,
} from '../../services/ui-labels';
import { useOptionalOverlayOcclusion } from '../shell/OverlayOcclusionProvider';
import { UserCreateForm } from './UserCreateForm';
import { UserInspectorEditModal } from './UserInspectorEditModal';
import { UserRoleGuideModal } from './UserRoleGuidanceCard';

export interface UsersPermissionsPanelProps {
  users: AdminUserRecord[];
  currentUserId: string;
  loading: boolean;
  isContingencyOffline: boolean;
  onCreateUser: (input: CreateAdminUserInput) => Promise<void>;
  onUpdatePolicy: (input: UpdateAdminUserPolicyInput) => Promise<void>;
  onUnlockPin: (userId: string) => Promise<void>;
}

const GUIDE_ID = 'admin-users-role-guide';
const INSPECTOR_ID = 'admin-user-inspector';

function PinBadge({ user }: { user: AdminUserRecord }) {
  const [cls, txt] = user.pinLocked
    ? ['bg-red-100 text-red-800', 'PIN bloqueado']
    : user.hasPin === true
      ? ['bg-emerald-100 text-emerald-800', 'PIN configurado']
      : ['bg-slate-100 text-slate-600', user.hasPin === false ? 'Sin PIN' : 'PIN sin datos'];
  return <span className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${cls}`}>{txt}</span>;
}

/** Gestion integral RBAC de usuarios, guia de roles en espanol e inspeccion/edicion. */
export function UsersPermissionsPanel(p: UsersPermissionsPanelProps) {
  const occlusion = useOptionalOverlayOcclusion();
  const [searchQuery, setSearchQuery] = useState('');
  const [roleFilter, setRoleFilter] = useState<'ALL' | UserRole>('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'ACTIVE' | 'INACTIVE'>('ALL');
  const [guideOpen, setGuideOpen] = useState(false);
  const [inspectedUserId, setInspectedUserId] = useState<string | null>(null);
  const [unlockingId, setUnlockingId] = useState<string | null>(null);
  const [listError, setListError] = useState<string | null>(null);

  const guard = getMutationGuardProps(p.isContingencyOffline, 'Gestionar usuarios y roles');
  const activeSuperadminCount = useMemo(
    () => p.users.filter((u) => u.role === 'SUPERADMIN' && u.isActive).length,
    [p.users],
  );
  const inspectedUser = useMemo(
    () => p.users.find((u) => u.id === inspectedUserId) ?? null,
    [inspectedUserId, p.users],
  );

  const closeGuide = useCallback(() => {
    setGuideOpen(false);
    void occlusion?.releaseOcclusion(GUIDE_ID);
  }, [occlusion]);

  const openGuide = useCallback(() => {
    setGuideOpen(true);
    void occlusion?.acquireOcclusion({
      id: GUIDE_ID,
      reason: GUIDE_ID,
      closeOnEsc: true,
      onEscClose: closeGuide,
    });
  }, [closeGuide, occlusion]);

  const closeInspector = useCallback(() => {
    setInspectedUserId(null);
    void occlusion?.releaseOcclusion(INSPECTOR_ID);
  }, [occlusion]);

  const openInspector = useCallback(
    (userId: string) => {
      setInspectedUserId(userId);
      void occlusion?.acquireOcclusion({
        id: INSPECTOR_ID,
        reason: INSPECTOR_ID,
        closeOnEsc: true,
        onEscClose: closeInspector,
      });
    },
    [closeInspector, occlusion],
  );

  const releaseRef = useRef(occlusion?.releaseOcclusion);
  releaseRef.current = occlusion?.releaseOcclusion;

  useEffect(() => {
    return () => {
      void releaseRef.current?.(GUIDE_ID);
      void releaseRef.current?.(INSPECTOR_ID);
    };
  }, []);

  const filteredUsers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return p.users.filter((u) => {
      if (roleFilter !== 'ALL' && u.role !== roleFilter) return false;
      if (statusFilter === 'ACTIVE' && !u.isActive) return false;
      if (statusFilter === 'INACTIVE' && u.isActive) return false;
      return (
        !q ||
        u.fullName.toLowerCase().includes(q) ||
        u.username.toLowerCase().includes(q) ||
        formatUserRoleLabel(u.role).toLowerCase().includes(q)
      );
    });
  }, [p.users, roleFilter, searchQuery, statusFilter]);

  const guideReady = guideOpen && (!occlusion || occlusion.isOverlayReady(GUIDE_ID));
  const inspectorReady =
    inspectedUser !== null && (!occlusion || occlusion.isOverlayReady(INSPECTOR_ID));

  const copyUsername = (username: string) => {
    void navigator.clipboard
      ?.writeText(username)
      .then(() => {
        pushToast({ tone: 'success', title: 'Usuario copiado', description: `@${username}` });
      })
      .catch(() => {
        pushToast({
          tone: 'info',
          title: 'Usuario de acceso',
          description: `Copie manualmente: ${username}`,
        });
      });
  };

  return (
    <div className="flex flex-col gap-3">
      <UserCreateForm
        isContingencyOffline={p.isContingencyOffline}
        onCreateUser={p.onCreateUser}
        onOpenGuide={openGuide}
      />

      <section
        data-testid="admin-forgot-credentials-guide"
        className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-xs text-slate-800"
      >
        <div className="flex items-center gap-2 font-bold text-slate-900">
          <HelpCircle className="h-4 w-4 shrink-0 text-brand" strokeWidth={1.75} />
          <h3>¿Un trabajador olvidó su usuario, contraseña o PIN?</h3>
        </div>
        <ol className="mt-1.5 grid gap-1.5 pl-4 text-[11px] text-slate-700 sm:grid-cols-3 sm:gap-3 sm:pl-5 list-decimal">
          <li>
            Ubique al contador en la lista y pulse <strong>Copiar usuario</strong> para confirmar su
            acceso exacto sin espacios.
          </li>
          <li>
            Abra <strong>Inspeccionar / Editar</strong> para asignarle una nueva contraseña o
            cambiar/desbloquear su PIN rápido.
          </li>
          <li>
            Avise al trabajador para que ingrese en segundos sin perder empresas asignadas ni
            historial.
          </li>
        </ol>
      </section>

      <section className="rounded-xl border border-slate-300 bg-white p-4 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3">
          <div className="flex items-center gap-2">
            <Users className="h-4 w-4 text-slate-700" strokeWidth={1.75} />
            <h3 className="text-sm font-bold text-slate-900">
              Usuarios del Estudio ({filteredUsers.length} de {p.users.length})
            </h3>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="pointer-events-none absolute top-2 left-2 h-3.5 w-3.5 text-slate-400" />
              <input
                type="search"
                data-testid="admin-users-search-input"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Buscar por nombre o usuario..."
                aria-label="Buscar usuarios por nombre o usuario"
                className="rounded-md border border-slate-300 py-1 pr-2.5 pl-7 text-xs focus:border-brand focus:outline-none"
              />
            </div>
            <select
              data-testid="admin-users-role-filter"
              aria-label="Filtrar por rol"
              value={roleFilter}
              onChange={(e) => setRoleFilter(e.target.value as 'ALL' | UserRole)}
              className="rounded-md border border-slate-300 px-2 py-1 text-xs focus:border-brand focus:outline-none"
            >
              <option value="ALL">Todos los roles</option>
              {USER_ROLES.map((r) => (
                <option key={r} value={r}>
                  {formatUserRoleLabel(r)}
                </option>
              ))}
            </select>
            <select
              data-testid="admin-users-status-filter"
              aria-label="Filtrar por estado"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as 'ALL' | 'ACTIVE' | 'INACTIVE')}
              className="rounded-md border border-slate-300 px-2 py-1 text-xs focus:border-brand focus:outline-none"
            >
              <option value="ALL">Todos los estados</option>
              <option value="ACTIVE">Activos</option>
              <option value="INACTIVE">Desactivados</option>
            </select>
          </div>
        </div>

        {listError && (
          <div
            role="alert"
            className="mt-2 rounded-lg border border-red-300 bg-red-50 px-3 py-2 text-xs text-red-800"
          >
            {listError}
          </div>
        )}

        {p.loading && p.users.length === 0 ? (
          <p className="py-4 text-center text-xs text-slate-500">Cargando usuarios...</p>
        ) : filteredUsers.length === 0 ? (
          <p className="py-4 text-center text-xs text-slate-500">
            {p.users.length === 0
              ? 'Sin usuarios registrados.'
              : 'Ningún usuario coincide con la búsqueda o filtros aplicados.'}
          </p>
        ) : (
          <ul className="divide-y divide-slate-200 text-xs">
            {filteredUsers.map((u) => (
              <li
                key={u.id}
                data-testid={`admin-user-row-${u.id}`}
                className="flex flex-wrap items-center justify-between gap-2 py-2.5"
              >
                <div className="space-y-0.5">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="font-semibold text-slate-900">{u.fullName}</span>
                    <span className="font-mono text-[11px] text-slate-500">@{u.username}</span>
                    {u.id === p.currentUserId && (
                      <span className="rounded bg-brand-soft px-1.5 py-0.5 text-[10px] font-semibold text-brand-text">
                        (Tú)
                      </span>
                    )}
                    <span className="rounded border border-brand-border bg-brand-soft px-1.5 py-0.5 text-[10px] font-semibold text-brand-text">
                      {formatUserRoleLabel(u.role)}
                    </span>
                    <span
                      className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${u.isActive ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-200 text-slate-700'}`}
                    >
                      {u.isActive ? 'Activo' : 'Desactivado'}
                    </span>
                    <PinBadge user={u} />
                    {u.role === 'ACCOUNTANT_WORKER' && (
                      <span
                        data-testid={`admin-user-portfolio-badge-${u.id}`}
                        className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                          u.portfolioScope === 'ASSIGNED_ONLY'
                            ? 'bg-amber-100 text-amber-900'
                            : 'border border-emerald-200 bg-emerald-50 text-emerald-800'
                        }`}
                      >
                        {formatPortfolioScopeLabel(u.portfolioScope)}
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] text-slate-600">
                    {formatSecretScopeLabel(u.secretScope)} ·{' '}
                    {formatOfflineCachePolicyLabel(u.offlineCachePolicy)} ·{' '}
                    {u.canViewSecretsDirect
                      ? 'Acceso directo sin pase'
                      : 'Sin clave visible (requiere pase)'}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    data-testid={`admin-user-copy-btn-${u.id}`}
                    onClick={() => copyUsername(u.username)}
                    className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    <Copy className="h-3 w-3" /> Copiar usuario
                  </button>
                  <button
                    type="button"
                    data-testid={`admin-user-inspect-btn-${u.id}`}
                    onClick={() => openInspector(u.id)}
                    className="inline-flex items-center gap-1 rounded-md border border-brand-border bg-brand-soft px-2.5 py-1 text-[11px] font-semibold text-brand-text hover:bg-brand-soft-hover"
                  >
                    <Eye className="h-3 w-3" /> Inspeccionar / Editar
                  </button>
                  {u.pinLocked && (
                    <button
                      type="button"
                      data-testid={`admin-user-unlock-pin-${u.id}`}
                      disabled={guard.disabled || unlockingId === u.id}
                      title={guard.title}
                      onClick={() => {
                        setUnlockingId(u.id);
                        setListError(null);
                        void p
                          .onUnlockPin(u.id)
                          .catch((err) =>
                            setListError(
                              err instanceof Error ? err.message : 'No se pudo desbloquear el PIN.',
                            ),
                          )
                          .finally(() => setUnlockingId(null));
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

      {guideReady && <UserRoleGuideModal onClose={closeGuide} />}
      {inspectorReady && (
        <UserInspectorEditModal
          user={inspectedUser}
          currentUserId={p.currentUserId}
          activeSuperadminCount={activeSuperadminCount}
          isContingencyOffline={p.isContingencyOffline}
          onClose={closeInspector}
          onSave={p.onUpdatePolicy}
          onUnlockPin={p.onUnlockPin}
        />
      )}
    </div>
  );
}
