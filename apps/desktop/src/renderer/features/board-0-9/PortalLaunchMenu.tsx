import { useLayoutEffect, useState, type RefObject } from 'react';
import { OFFICIAL_PORTALS_CATALOG, type OfficialPortalCode } from '@contabcore/shared';
import type { BoardClientItem } from '../../hooks/useWorkspaceStore';

const PORTAL_MENU_SECTIONS: ReadonlyArray<{
  key: string;
  label: string;
  match: (category: (typeof OFFICIAL_PORTALS_CATALOG)[number]['category']) => boolean;
}> = [
  { key: 'SOL', label: 'SUNAT SOL', match: (cat) => cat === 'SUNAT_SOL' },
  {
    key: 'NP',
    label: 'Nueva Plataforma SUNAT',
    match: (cat) => cat === 'SUNAT_NUEVA_PLATAFORMA',
  },
  {
    key: 'EXT',
    label: 'Portales Externos',
    match: (cat) => cat === 'EXTERNO' || cat === 'CONSULTA_PUBLICA',
  },
];

export interface PortalLaunchMenuProps {
  client: BoardClientItem;
  menuRef: RefObject<HTMLDivElement | null>;
  triggerRef: RefObject<HTMLButtonElement | null>;
  onClose: () => void;
  onLaunchPortal: (
    client: BoardClientItem,
    portalCode: OfficialPortalCode,
    dualChoice?: 'RNP_OSCE' | 'SENCICO',
  ) => void;
}

/** Menu desplegable inteligente de 18 portales oficiales con ancho amplio y apertura superior/inferior. */
export function PortalLaunchMenu({
  client,
  menuRef,
  triggerRef,
  onClose,
  onLaunchPortal,
}: PortalLaunchMenuProps) {
  const [openUpward, setOpenUpward] = useState(false);

  useLayoutEffect(() => {
    const rect = triggerRef.current?.getBoundingClientRect();
    if (!rect || typeof window === 'undefined' || window.innerHeight <= 0) {
      setOpenUpward(false);
      return;
    }
    setOpenUpward(rect.bottom + 300 > window.innerHeight);
  }, [triggerRef]);

  return (
    <div
      ref={menuRef}
      role="menu"
      aria-label={`Portales para ${client.razonSocial}`}
      data-testid={`client-portals-menu-${client.ruc ?? client.id}`}
      data-placement={openUpward ? 'top' : 'bottom'}
      className={`animate-popover-enter absolute right-0 z-30 max-h-72 w-[340px] overflow-y-auto rounded-lg border border-slate-300 bg-white p-1.5 text-left shadow-xl ${
        openUpward ? 'bottom-7' : 'top-7'
      }`}
    >
      {PORTAL_MENU_SECTIONS.map((section) => {
        const sectionPortals = OFFICIAL_PORTALS_CATALOG.filter((portal) =>
          section.match(portal.category),
        );
        if (sectionPortals.length === 0) return null;
        return (
          <div
            key={section.key}
            className="border-t border-slate-100 pt-1 first:border-t-0 first:pt-0"
          >
            <div className="px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-slate-500">
              {section.label}
            </div>
            {sectionPortals.map((portal) => {
              const fullTitle = `[${String(portal.sortOrder).padStart(2, '0')}] ${portal.displayName}`;
              return portal.portalCode === 'EXT_RNP_OSCE_SENCICO' ? (
                <div
                  key={portal.portalCode}
                  title={fullTitle}
                  className="flex items-center justify-between gap-2 rounded px-2 py-1 text-[11px] text-slate-800 hover:bg-slate-50"
                >
                  <span className="truncate font-medium">
                    [{String(portal.sortOrder).padStart(2, '0')}] RNP / SENCICO
                  </span>
                  <span className="flex shrink-0 gap-1">
                    <button
                      type="button"
                      title="Abrir portal RNP / OSCE"
                      onClick={() => {
                        onClose();
                        onLaunchPortal(client, portal.portalCode, 'RNP_OSCE');
                      }}
                      className="rounded border border-slate-300 bg-white px-1.5 py-0.5 text-[10px] font-semibold text-brand hover:bg-brand-soft"
                    >
                      RNP / OSCE
                    </button>
                    <button
                      type="button"
                      title="Abrir portal SENCICO"
                      onClick={() => {
                        onClose();
                        onLaunchPortal(client, portal.portalCode, 'SENCICO');
                      }}
                      className="rounded border border-slate-300 bg-white px-1.5 py-0.5 text-[10px] font-semibold text-teal-800 hover:bg-teal-50"
                    >
                      SENCICO
                    </button>
                  </span>
                </div>
              ) : (
                <button
                  key={portal.portalCode}
                  type="button"
                  role="menuitem"
                  title={fullTitle}
                  onClick={() => {
                    onClose();
                    onLaunchPortal(client, portal.portalCode);
                  }}
                  className="flex w-full items-center justify-between rounded px-2 py-1 text-left text-[11px] text-slate-800 hover:bg-brand-soft"
                >
                  <span className="truncate">{fullTitle}</span>
                </button>
              );
            })}
          </div>
        );
      })}
    </div>
  );
}
