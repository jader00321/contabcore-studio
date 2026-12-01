import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useEffect, useMemo, useState } from 'react';
import { isBrandAccentWcagCompliant } from '@contabcore/shared';
import type { BootstrapResponse } from '@contabcore/shared/contracts/ipc';
import { LoginScreen } from './features/auth/LoginScreen';
import { OnboardingWizardCoordinator } from './features/onboarding/OnboardingWizardCoordinator';
import { AppShellCoordinator } from './features/shell/AppShellCoordinator';
import { useAuthSessionStore } from './hooks/useAuthSessionStore';
import { useWorkspaceLoader } from './hooks/useWorkspaceLoader';
import { createAdminBridge, type AdminBridgeApi } from './services/admin-bridge';
import { createDesktopBridge, type DesktopBridge } from './services/desktop-bridge';
import { createDiagnosticsBridge, type DiagnosticsBridge } from './services/diagnostics-bridge';
import { createHierarchyBridge, type HierarchyBridgeApi } from './services/hierarchy-bridge';
import { createOperationsBridge, type OperationsBridgeApi } from './services/operations-bridge';

export interface AppProps {
  bridge?: DesktopBridge;
  adminBridge?: AdminBridgeApi;
  diagnosticsBridge?: DiagnosticsBridge;
  operationsBridge?: OperationsBridgeApi;
  hierarchyBridge?: HierarchyBridgeApi;
  initialBootstrap?: BootstrapResponse;
}

/** Raiz React de ContabCore Studio con puentes reales, LoginScreen e hidratacion SQLite. */
export function App({
  bridge: providedBridge,
  adminBridge: providedAdminBridge,
  diagnosticsBridge: providedDiagnosticsBridge,
  operationsBridge: providedOperationsBridge,
  hierarchyBridge: providedHierarchyBridge,
  initialBootstrap,
}: AppProps) {
  const bridge = useMemo(() => providedBridge ?? createDesktopBridge(), [providedBridge]);
  const adminBridge = useMemo(
    () => providedAdminBridge ?? createAdminBridge(undefined, { desktopBridge: bridge }),
    [bridge, providedAdminBridge],
  );
  const diagnosticsBridge = useMemo(
    () => providedDiagnosticsBridge ?? createDiagnosticsBridge(),
    [providedDiagnosticsBridge],
  );
  const operationsBridge = useMemo(
    () => providedOperationsBridge ?? createOperationsBridge(),
    [providedOperationsBridge],
  );
  const hierarchyBridge = useMemo(
    () => providedHierarchyBridge ?? createHierarchyBridge(),
    [providedHierarchyBridge],
  );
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
  const currentUser = useAuthSessionStore((s) => s.currentUser);
  const applyBootstrap = useAuthSessionStore((s) => s.applyBootstrap);
  const completeAuthenticatedSession = useAuthSessionStore((s) => s.completeAuthenticatedSession);

  useEffect(() => {
    const syncCssAccent = (b: BootstrapResponse) => {
      const hex = b.studioSettingsPublic?.brandAccentHex;
      if (hex && isBrandAccentWcagCompliant(hex) && typeof document !== 'undefined') {
        document.documentElement.style.setProperty('--cc-brand-primary', hex);
      }
    };
    if (initialBootstrap) {
      applyBootstrap(initialBootstrap);
      syncCssAccent(initialBootstrap);
      return;
    }
    let active = true;
    void bridge.getBootstrap().then((data) => {
      if (active) {
        applyBootstrap(data);
        syncCssAccent(data);
      }
    });
    return () => {
      active = false;
    };
  }, [applyBootstrap, bridge, initialBootstrap]);

  const effectiveBootstrap = bootstrap ?? initialBootstrap ?? null;
  const { reloadClients } = useWorkspaceLoader({
    bridge,
    adminBridge,
    bootstrap: effectiveBootstrap,
    currentUser,
  });

  return (
    <QueryClientProvider client={queryClient}>
      {!effectiveBootstrap ? (
        <main className="flex min-h-screen items-center justify-center bg-slate-50 text-xs text-slate-600">
          Inicializando ContabCore Studio...
        </main>
      ) : !effectiveBootstrap.isConfigured ? (
        <OnboardingWizardCoordinator bridge={bridge} initialBootstrap={effectiveBootstrap} />
      ) : effectiveBootstrap.requiresLogin && !currentUser ? (
        <LoginScreen
          bridge={bridge}
          bootstrap={effectiveBootstrap}
          onAuthenticated={completeAuthenticatedSession}
          onBootstrapRefreshed={applyBootstrap}
        />
      ) : (
        <AppShellCoordinator
          bridge={bridge}
          bootstrap={effectiveBootstrap}
          adminBridge={adminBridge}
          diagnosticsBridge={diagnosticsBridge}
          operationsBridge={operationsBridge}
          hierarchyBridge={hierarchyBridge}
          onClientsImported={reloadClients}
        />
      )}
    </QueryClientProvider>
  );
}
