import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useEffect, useMemo, useState } from 'react';
import type { BootstrapResponse } from '@contabcore/shared/contracts/ipc';
import { AppShellCoordinator } from './features/shell/AppShellCoordinator';
import { OnboardingWizardCoordinator } from './features/onboarding/OnboardingWizardCoordinator';
import { useAuthSessionStore } from './hooks/useAuthSessionStore';
import { createDesktopBridge, type DesktopBridge } from './services/desktop-bridge';

export interface AppProps {
  bridge?: DesktopBridge;
  initialBootstrap?: BootstrapResponse;
}

/** Raiz React de ContabCore Studio con React Query, puente Electron seguro y selector Onboarding/Shell. */
export function App({ bridge: providedBridge, initialBootstrap }: AppProps) {
  const bridge = useMemo(() => providedBridge ?? createDesktopBridge(), [providedBridge]);
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            retry: false,
            staleTime: 10_000,
          },
        },
      }),
  );

  const bootstrap = useAuthSessionStore((s) => s.bootstrap);
  const applyBootstrap = useAuthSessionStore((s) => s.applyBootstrap);

  useEffect(() => {
    if (initialBootstrap) {
      applyBootstrap(initialBootstrap);
      if (
        initialBootstrap.studioSettingsPublic?.brandAccentHex &&
        typeof document !== 'undefined'
      ) {
        document.documentElement.style.setProperty(
          '--cc-brand-primary',
          initialBootstrap.studioSettingsPublic.brandAccentHex,
        );
      }
      return;
    }
    let active = true;
    void bridge.getBootstrap().then((data) => {
      if (active) {
        applyBootstrap(data);
        if (data.studioSettingsPublic?.brandAccentHex && typeof document !== 'undefined') {
          document.documentElement.style.setProperty(
            '--cc-brand-primary',
            data.studioSettingsPublic.brandAccentHex,
          );
        }
      }
    });
    return () => {
      active = false;
    };
  }, [applyBootstrap, bridge, initialBootstrap]);

  const effectiveBootstrap = bootstrap ?? initialBootstrap ?? null;

  return (
    <QueryClientProvider client={queryClient}>
      {!effectiveBootstrap ? (
        <main className="flex min-h-screen items-center justify-center bg-slate-50 text-xs text-slate-600">
          Inicializando ContabCore Studio...
        </main>
      ) : !effectiveBootstrap.isConfigured ? (
        <OnboardingWizardCoordinator bridge={bridge} initialBootstrap={effectiveBootstrap} />
      ) : (
        <AppShellCoordinator bridge={bridge} bootstrap={effectiveBootstrap} />
      )}
    </QueryClientProvider>
  );
}
