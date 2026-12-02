import type { PortalDefinitionConfig } from '@contabcore/shared';

export type WebmailProviderKind = 'MICROSOFT' | 'GMAIL' | 'YAHOO' | 'CORPORATE' | 'GENERIC';

export interface WebmailLaunchResolution {
  provider: WebmailProviderKind;
  launchUrl: string;
  allowedDomains: string[];
  corporateDomain: string | null;
  suggestedUrls: ReadonlyArray<{ label: string; url: string }>;
}

const MICROSOFT_DOMAINS = [
  'outlook.live.com',
  'login.live.com',
  'account.live.com',
  'login.microsoftonline.com',
  'outlook.office.com',
  'outlook.office365.com',
];

const GMAIL_DOMAINS = ['accounts.google.com', 'mail.google.com', 'myaccount.google.com'];
const YAHOO_DOMAINS = ['login.yahoo.com', 'mail.yahoo.com', 'guce.yahoo.com'];

function extractEmailDomain(emailPlain: string | null | undefined): string | null {
  if (!emailPlain) return null;
  const trimmed = emailPlain.trim().toLowerCase();
  const atIdx = trimmed.lastIndexOf('@');
  if (atIdx < 1) return null;
  const domain = trimmed.slice(atIdx + 1);
  return /^[a-z0-9.-]+\.[a-z]{2,}$/.test(domain) ? domain : null;
}

function mergeDomains(...groups: ReadonlyArray<readonly string[]>): string[] {
  return [...new Set(groups.flat().filter((d) => d.trim().length > 0))];
}

/**
 * Resuelve la URL real de acceso webmail segun el dominio del correo en boveda
 * evitando paginas promocionales comerciales (Microsoft 365).
 */
export function resolveWebmailLaunchConfig(
  emailPlain: string | null | undefined,
  basePortal: PortalDefinitionConfig,
): WebmailLaunchResolution {
  const domain = extractEmailDomain(emailPlain);
  if (!domain) {
    return {
      provider: 'GENERIC',
      launchUrl: 'https://outlook.live.com/owa/?nlp=1',
      allowedDomains: mergeDomains(
        basePortal.allowedDomains,
        MICROSOFT_DOMAINS,
        GMAIL_DOMAINS,
        YAHOO_DOMAINS,
      ),
      corporateDomain: null,
      suggestedUrls: [
        { label: 'Outlook / Hotmail', url: 'https://outlook.live.com/owa/?nlp=1' },
        { label: 'Gmail', url: 'https://accounts.google.com/ServiceLogin?service=mail' },
        { label: 'Yahoo Mail', url: 'https://login.yahoo.com/' },
      ],
    };
  }

  if (/^(hotmail|outlook|live|msn)\.[a-z.]+$/.test(domain)) {
    return {
      provider: 'MICROSOFT',
      launchUrl: 'https://outlook.live.com/owa/?nlp=1',
      allowedDomains: mergeDomains(basePortal.allowedDomains, MICROSOFT_DOMAINS),
      corporateDomain: null,
      suggestedUrls: [],
    };
  }

  if (domain === 'gmail.com' || domain === 'googlemail.com') {
    return {
      provider: 'GMAIL',
      launchUrl: 'https://accounts.google.com/ServiceLogin?service=mail',
      allowedDomains: mergeDomains(basePortal.allowedDomains, GMAIL_DOMAINS),
      corporateDomain: null,
      suggestedUrls: [],
    };
  }

  if (/^(yahoo\.[a-z.]+|ymail\.com)$/.test(domain)) {
    return {
      provider: 'YAHOO',
      launchUrl: 'https://login.yahoo.com/',
      allowedDomains: mergeDomains(basePortal.allowedDomains, YAHOO_DOMAINS),
      corporateDomain: null,
      suggestedUrls: [],
    };
  }

  const corpDomains = [domain, `webmail.${domain}`, `mail.${domain}`, `correo.${domain}`];
  return {
    provider: 'CORPORATE',
    launchUrl: `https://webmail.${domain}/`,
    allowedDomains: mergeDomains(
      basePortal.allowedDomains,
      corpDomains,
      MICROSOFT_DOMAINS,
      GMAIL_DOMAINS,
      YAHOO_DOMAINS,
    ),
    corporateDomain: domain,
    suggestedUrls: [
      { label: `Webmail (${domain})`, url: `https://webmail.${domain}/` },
      { label: 'Microsoft 365 Corporativo', url: 'https://outlook.office.com/mail/' },
      { label: 'Google Workspace', url: 'https://accounts.google.com/ServiceLogin?service=mail' },
    ],
  };
}
