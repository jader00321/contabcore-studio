import { useState, type FormEvent } from 'react';
import { ArrowLeft, ArrowRight, ExternalLink, Globe, Mail, RotateCw } from 'lucide-react';
import type { PortalSessionTab } from '../../hooks/useWorkspaceStore';

export interface PortalNavigationBarProps {
  tab: PortalSessionTab;
  onBack: () => void;
  onForward: () => void;
  onReload: () => void;
  onOpenExternal: () => void;
  onNavigateHttps?: (url: string) => void;
}

const BTN_CLS =
  'inline-flex h-7 items-center gap-1 rounded-md border border-slate-300 bg-white px-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-40';
const WEBMAIL_PRESETS = [
  { label: 'Microsoft 365', url: 'https://outlook.office.com/mail/' },
  { label: 'Google Workspace', url: 'https://accounts.google.com/ServiceLogin?service=mail' },
];

/** Barra compacta de navegacion web conectada al WebContentsView activo sin exponer URLs con tokens. */
export function PortalNavigationBar(p: PortalNavigationBarProps) {
  const { tab, onBack, onForward, onReload, onOpenExternal, onNavigateHttps } = p;
  const [manualUrl, setManualUrl] = useState('');
  const [urlError, setUrlError] = useState<string | null>(null);
  const nav = tab.navigation;
  const presets = tab.webmailSuggestedUrls?.length ? tab.webmailSuggestedUrls : WEBMAIL_PRESETS;
  const showCorpHelper =
    tab.portalCode === 'EXT_EMAIL_CLIENTE' &&
    Boolean(
      tab.webmailProvider === 'CORPORATE' ||
      tab.webmailProvider === 'GENERIC' ||
      tab.webmailSuggestedUrls?.length,
    );
  const navButtons = [
    { id: 'back', label: 'Atrás', disabled: !nav?.canGoBack, onClick: onBack, Icon: ArrowLeft },
    {
      id: 'forward',
      label: 'Adelante',
      disabled: !nav?.canGoForward,
      onClick: onForward,
      Icon: ArrowRight,
    },
    { id: 'reload', label: 'Recargar página', disabled: false, onClick: onReload, Icon: RotateCw },
  ] as const;

  const handleManualSubmit = (e: FormEvent) => {
    e.preventDefault();
    const raw = manualUrl.trim();
    if (!raw || !onNavigateHttps) return;
    try {
      const parsed = new URL(raw.startsWith('http') ? raw : `https://${raw}`);
      if (parsed.protocol !== 'https:') return setUrlError('Solo HTTPS seguro.');
      setUrlError(null);
      onNavigateHttps(parsed.toString());
    } catch {
      setUrlError('Ingrese una URL HTTPS válida del correo corporativo.');
    }
  };

  return (
    <div data-testid="portal-navigation-bar" className="space-y-1.5">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5">
        <div className="flex items-center gap-1.5">
          {navButtons.map(({ id, label, disabled, onClick, Icon }) => (
            <button
              key={id}
              type="button"
              data-testid={`portal-nav-${id}`}
              disabled={disabled}
              onClick={onClick}
              title={label}
              aria-label={label}
              className={BTN_CLS}
            >
              <Icon
                className={`h-3.5 w-3.5 ${id === 'reload' && tab.isLoading ? 'animate-spin text-brand' : ''}`}
                strokeWidth={1.75}
              />
            </button>
          ))}
        </div>
        <div
          data-testid="portal-nav-host"
          className="flex min-w-0 flex-1 items-center gap-1.5 rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs"
        >
          <Globe className="h-3.5 w-3.5 shrink-0 text-emerald-700" strokeWidth={1.75} />
          <span className="font-mono text-[11px] font-semibold text-slate-800">
            {nav?.currentHost ?? 'Portal oficial HTTPS'}
          </span>
          {nav?.pageTitle && (
            <span className="truncate text-[11px] text-slate-500">· {nav.pageTitle}</span>
          )}
        </div>
        <button
          type="button"
          data-testid="portal-nav-open-external"
          onClick={onOpenExternal}
          title="Abrir portal actual en navegador externo (solo HTTPS)"
          className={BTN_CLS}
        >
          <ExternalLink className="h-3.5 w-3.5 text-brand" strokeWidth={1.75} />
          <span>Navegador externo</span>
        </button>
      </div>
      {showCorpHelper && onNavigateHttps && (
        <form
          data-testid="portal-webmail-helper"
          onSubmit={handleManualSubmit}
          className="flex flex-wrap items-center gap-2 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px]"
        >
          <span className="inline-flex items-center gap-1 font-semibold text-slate-700">
            <Mail className="h-3.5 w-3.5 text-brand" /> Webmail:
          </span>
          {presets.map((pr) => (
            <button
              key={pr.url}
              type="button"
              onClick={() => onNavigateHttps(pr.url)}
              className="rounded border border-brand-border bg-brand-soft px-2 py-0.5 font-semibold text-brand-text hover:bg-brand-soft-hover"
            >
              {pr.label}
            </button>
          ))}
          <input
            type="text"
            value={manualUrl}
            onChange={(e) => setManualUrl(e.target.value)}
            placeholder="https://webmail.empresa.pe"
            aria-label="URL webmail corporativo"
            className="min-w-[180px] flex-1 rounded border border-slate-300 px-2 py-0.5 text-[11px] text-slate-900"
          />
          <button
            type="submit"
            className="rounded bg-brand px-2.5 py-0.5 font-semibold text-white hover:bg-brand-hover"
          >
            Ir
          </button>
          {urlError && <span className="w-full text-[11px] text-red-700">{urlError}</span>}
        </form>
      )}
    </div>
  );
}
