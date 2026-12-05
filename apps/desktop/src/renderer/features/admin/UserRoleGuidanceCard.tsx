import { useEffect, useId, useRef } from 'react';
import { createPortal } from 'react-dom';
import { BookOpen, CheckCircle2, HelpCircle, ShieldAlert, X } from 'lucide-react';
import {
  OFFLINE_CACHE_POLICIES,
  OFFLINE_POLICY_GUIDANCE,
  ROLE_GUIDANCE_CATALOG,
  SECRET_SCOPES,
  SECRET_SCOPE_GUIDANCE,
  USER_ROLES,
  buildLiveRoleGuidance,
  getRecommendedPolicyForRole,
  type PolicyOptionGuidanceSpec,
  type RolePolicyValues,
  type UserRole,
} from '@contabcore/shared';
import { useBackdropClose } from '../../components/useBackdropClose';
import { useActivePopoverStore } from '../../hooks/useActivePopoverStore';

export type GuidanceHelpTopic = 'role' | 'secretScope' | 'offlineCachePolicy';

/** Ajusta la politica al alternar acceso directo a claves evitando estados inconsistentes. */
export function toggleDirectSecretsPolicy(
  role: UserRole,
  cur: RolePolicyValues,
  checked: boolean,
): RolePolicyValues {
  if (!checked) {
    const scope =
      role === 'TRUSTED_REMOTE_ADMIN' && cur.secretScope === 'GLOBAL' ? 'GLOBAL' : 'NONE';
    return { ...cur, canViewSecretsDirect: false, secretScope: scope };
  }
  const scope =
    cur.secretScope === 'NONE' ? getRecommendedPolicyForRole(role).secretScope : cur.secretScope;
  return { ...cur, canViewSecretsDirect: true, secretScope: scope };
}

function getHelpEntries(topic: GuidanceHelpTopic) {
  if (topic === 'role') {
    return {
      heading: 'Qué implica cada Rol en el Estudio',
      entries: USER_ROLES.map((r) => ({
        code: r,
        title: ROLE_GUIDANCE_CATALOG[r].label,
        summary: ROLE_GUIDANCE_CATALOG[r].summary,
        detail: `Módulos: ${ROLE_GUIDANCE_CATALOG[r].modules.join(', ')}.`,
      })),
    };
  }
  const specs: readonly PolicyOptionGuidanceSpec[] =
    topic === 'secretScope'
      ? SECRET_SCOPES.map((c) => SECRET_SCOPE_GUIDANCE[c])
      : OFFLINE_CACHE_POLICIES.map((c) => OFFLINE_POLICY_GUIDANCE[c]);
  return {
    heading:
      topic === 'secretScope'
        ? 'Opciones de Alcance de Secretos'
        : 'Opciones de Política sin Conexión',
    entries: specs.map((s) => ({
      code: s.code,
      title: s.label,
      summary: s.description,
      detail: s.securityNote,
    })),
  };
}

/** Boton contextual (?) con explicacion en espanol sin perder foco del formulario. */
export function FieldHelpPopover({
  topic,
  label,
  testId,
}: {
  topic: GuidanceHelpTopic;
  label: string;
  testId?: string;
}) {
  const reactId = useId();
  const popoverId = `admin-field-help:${topic}:${reactId}`;
  const open = useActivePopoverStore((s) => s.activePopoverId === popoverId);
  const togglePopover = useActivePopoverStore((s) => s.togglePopover);
  const closePopover = useActivePopoverStore((s) => s.closePopover);
  const rootRef = useRef<HTMLSpanElement | null>(null);
  const { heading, entries } = getHelpEntries(topic);

  useEffect(() => () => useActivePopoverStore.getState().closePopover(popoverId), [popoverId]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closePopover(popoverId);
    };
    const onPointerDown = (e: PointerEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        closePopover(popoverId);
      }
    };
    document.addEventListener('keydown', onKeyDown);
    document.addEventListener('pointerdown', onPointerDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('pointerdown', onPointerDown);
    };
  }, [closePopover, open, popoverId]);

  return (
    <span ref={rootRef} className="relative inline-flex items-center">
      <button
        type="button"
        data-testid={testId ?? `admin-help-btn-${topic}`}
        aria-label={`Ayuda sobre ${label}`}
        aria-expanded={open}
        onClick={() => togglePopover(popoverId)}
        className="ml-1 inline-flex h-4 w-4 items-center justify-center rounded-full border border-slate-300 bg-slate-50 text-slate-600 hover:border-brand hover:bg-brand-soft hover:text-brand"
      >
        <HelpCircle className="h-3 w-3" strokeWidth={2} />
      </button>
      {open && (
        <div
          role="region"
          aria-label={heading}
          data-testid={`admin-help-panel-${topic}`}
          className="animate-popover-enter absolute top-6 left-0 z-30 w-80 max-w-[90vw] rounded-xl border border-brand-border bg-white p-3 text-left shadow-lg"
        >
          <div className="mb-2 flex items-center justify-between border-b border-slate-200 pb-1.5">
            <span className="text-[11px] font-bold text-brand-text">{heading}</span>
            <button
              type="button"
              onClick={() => closePopover(popoverId)}
              aria-label={`Cerrar ayuda sobre ${label}`}
              className="rounded p-0.5 text-slate-500 hover:bg-slate-100"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
          <ul className="space-y-2 text-[11px] leading-snug text-slate-700">
            {entries.map((e) => (
              <li key={e.code}>
                <p className="font-semibold text-slate-900">{e.title}</p>
                <p>{e.summary}</p>
                <p className="text-[10px] text-slate-500">{e.detail}</p>
              </li>
            ))}
          </ul>
        </div>
      )}
    </span>
  );
}

/** Tarjeta Resumen Viva de capacidades, modulos y restricciones segun combinacion elegida. */
export function UserRoleGuidanceCard({
  role,
  policy,
  testId = 'admin-role-live-guidance',
}: {
  role: UserRole;
  policy: RolePolicyValues;
  testId?: string;
}) {
  const g = buildLiveRoleGuidance(role, policy);
  const cols = [
    [
      'Puede hacer',
      CheckCircle2,
      'text-emerald-900',
      'text-emerald-700',
      'bg-emerald-600',
      g.canDo,
    ],
    ['Restringido', ShieldAlert, 'text-red-900', 'text-red-700', 'bg-red-600', g.restricted],
  ] as const;
  return (
    <div
      data-testid={testId}
      className="rounded-lg border border-brand-border bg-brand-soft/60 p-3 text-xs"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-brand-border/60 pb-2">
        <div>
          <p className="font-bold text-brand-text">Resumen de Permisos: {g.roleLabel}</p>
          <p className="text-[11px] text-slate-700">{g.roleSummary}</p>
        </div>
        <div className="flex flex-wrap gap-1">
          {g.modules.map((m) => (
            <span
              key={m}
              className="rounded-md border border-brand-border bg-white px-1.5 py-0.5 text-[10px] font-medium text-brand-text"
            >
              {m}
            </span>
          ))}
        </div>
      </div>
      <div className="mt-2.5 grid grid-cols-1 gap-3 md:grid-cols-2">
        {cols.map(([title, Icon, tCls, iCls, dCls, items]) => (
          <div key={title}>
            <p className={`mb-1 flex items-center gap-1 text-[11px] font-bold ${tCls}`}>
              <Icon className={`h-3.5 w-3.5 ${iCls}`} /> {title}
            </p>
            <ul className="space-y-1 text-[11px] text-slate-700">
              {items.map((item) => (
                <li key={item} className="flex items-start gap-1.5">
                  <span className={`mt-1 h-1.5 w-1.5 shrink-0 rounded-full ${dCls}`} />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </div>
  );
}

/** Modal comparativo de Roles, Alcances de Secretos y Politica sin Conexion (bajo OverlayOcclusionProvider). */
export function UserRoleGuideModal({ onClose }: { onClose: () => void }) {
  const backdropProps = useBackdropClose(onClose);
  const optionSections = [
    [
      '2. Alcance de Secretos (Cómo ve las contraseñas de portales)',
      SECRET_SCOPES.map((k) => SECRET_SCOPE_GUIDANCE[k]),
      'md:grid-cols-2',
    ],
    [
      '3. Política sin Conexión (Qué pasa si cae internet o la red)',
      OFFLINE_CACHE_POLICIES.map((k) => OFFLINE_POLICY_GUIDANCE[k]),
      'md:grid-cols-3',
    ],
  ] as const;
  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Guía Completa de Roles y Seguridad"
      data-testid="admin-users-role-guide-modal"
      {...backdropProps}
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
    >
      <div className="animate-modal-enter flex max-h-[88vh] w-full max-w-4xl flex-col rounded-xl border border-slate-300 bg-white shadow-xl">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3">
          <div className="flex items-center gap-2">
            <BookOpen className="h-4 w-4 text-brand" strokeWidth={1.75} />
            <h3 className="text-sm font-bold text-slate-900">
              Guía Completa de Roles, Permisos y Seguridad del Estudio
            </h3>
          </div>
          <button
            type="button"
            data-testid="admin-users-role-guide-close-btn"
            onClick={onClose}
            className="rounded-lg border border-slate-300 px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-100"
          >
            Cerrar
          </button>
        </div>
        <div className="space-y-5 overflow-y-auto p-5 text-xs text-slate-700">
          <section>
            <h4 className="mb-2 text-xs font-bold text-brand-text">1. Los 5 Roles del Estudio</h4>
            <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2">
              {USER_ROLES.map((r) => {
                const s = ROLE_GUIDANCE_CATALOG[r];
                return (
                  <div key={r} className="rounded-lg border border-slate-200 bg-slate-50/70 p-3">
                    <p className="font-bold text-slate-900">{s.label}</p>
                    <p className="mt-0.5 text-[11px] text-slate-600">{s.summary}</p>
                    <p className="mt-1.5 text-[11px] font-semibold text-emerald-900">
                      Puede hacer:
                    </p>
                    <ul className="list-disc pl-4 text-[11px]">
                      {s.capabilities.map((c) => (
                        <li key={c}>{c}</li>
                      ))}
                    </ul>
                    <p className="mt-1.5 text-[11px] font-semibold text-red-900">Restringido:</p>
                    <ul className="list-disc pl-4 text-[11px]">
                      {s.restrictions.map((x) => (
                        <li key={x}>{x}</li>
                      ))}
                    </ul>
                  </div>
                );
              })}
            </div>
          </section>
          {optionSections.map(([title, items, grid]) => (
            <section key={title}>
              <h4 className="mb-2 text-xs font-bold text-brand-text">{title}</h4>
              <div className={`grid grid-cols-1 gap-2 ${grid}`}>
                {items.map((o) => (
                  <div key={o.code} className="rounded-lg border border-slate-200 p-2.5">
                    <p className="font-semibold text-slate-900">{o.label}</p>
                    <p className="mt-0.5 text-[11px]">{o.description}</p>
                    <p className="mt-1 text-[10px] text-slate-500">{o.securityNote}</p>
                  </div>
                ))}
              </div>
            </section>
          ))}
        </div>
      </div>
    </div>,
    document.body,
  );
}
