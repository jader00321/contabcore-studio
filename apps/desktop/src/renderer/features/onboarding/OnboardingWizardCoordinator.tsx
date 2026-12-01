import { useState, type FormEvent } from 'react';
import { Building2, CheckCircle2, FileSpreadsheet, LayoutGrid, RotateCcw } from 'lucide-react';
import type { BootstrapResponse } from '@contabcore/shared/contracts/ipc';
import type {
  DesktopBridge,
  ServerBootstrapInput,
  ServerBootstrapResult,
} from '../../services/desktop-bridge';
import { useAuthSessionStore, type AppRouteId } from '../../hooks/useAuthSessionStore';
import { ClientPairingSteps } from './ClientPairingSteps';
import { RecoveryKeyCeremonyStep } from './RecoveryKeyCeremonyStep';
import { RoleSelectStep } from './RoleSelectStep';
import { ServerSetupSteps } from './ServerSetupSteps';
import { applyBrandAccentTheme } from '../../styles/brand-theme';

type OnboardingStage =
  | 'role-select'
  | 'server-setup'
  | 'recovery-ceremony'
  | 'server-ready'
  | 'client-pairing'
  | 'restore-ccbak';

export interface OnboardingWizardCoordinatorProps {
  bridge: DesktopBridge;
  initialBootstrap: BootstrapResponse;
}

/** Coordinador del Asistente de Primer Arranque 1-Clic (PC Principal vs Cliente y .ccbak). */
export function OnboardingWizardCoordinator({
  bridge,
  initialBootstrap,
}: OnboardingWizardCoordinatorProps) {
  const applyBootstrap = useAuthSessionStore((s) => s.applyBootstrap);
  const setSessionUser = useAuthSessionStore((s) => s.setSessionUser);
  const completeAuthenticatedSession = useAuthSessionStore((s) => s.completeAuthenticatedSession);
  const setActiveRoute = useAuthSessionStore((s) => s.setActiveRoute);

  const [stage, setStage] = useState<OnboardingStage>('role-select');
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [pendingServerResult, setPendingServerResult] = useState<ServerBootstrapResult | null>(
    null,
  );
  const [restorePath, setRestorePath] = useState('');
  const [restoreKey, setRestoreKey] = useState('');
  const [restoreFeedback, setRestoreFeedback] = useState<string | null>(null);

  const handleServerSetupSubmit = async (input: ServerBootstrapInput) => {
    setSubmitting(true);
    setErrorMessage(null);
    try {
      const result = await bridge.bootstrapServerStudio(input);
      if (result.bootstrap.studioSettingsPublic) {
        applyBrandAccentTheme(result.bootstrap.studioSettingsPublic.brandAccentHex);
      }
      setPendingServerResult(result);
      setStage('recovery-ceremony');
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'No se pudo inicializar el servidor.');
    } finally {
      setSubmitting(false);
    }
  };

  const enterWorkspace = (targetRoute: AppRouteId) => {
    if (!pendingServerResult) return;
    completeAuthenticatedSession({
      user: pendingServerResult.adminUser,
      bootstrap: pendingServerResult.bootstrap,
    });
    setActiveRoute(targetRoute);
  };

  const handleRestoreSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const res = await bridge.restoreFromBackupFile(restorePath, restoreKey);
    setRestoreFeedback(res.message);
  };

  return (
    <main className="flex min-h-screen flex-col items-center justify-center bg-slate-100 p-6 text-slate-900">
      <div className="w-full max-w-4xl rounded-2xl border border-slate-300 bg-white p-6 shadow-sm sm:p-8">
        <header className="mb-6 flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-brand text-white">
              <Building2 className="h-5 w-5" strokeWidth={1.75} />
            </div>
            <div>
              <h1 className="text-base font-bold text-slate-900">
                ContabCore Studio — Asistente de Configuración Inicial
              </h1>
              <p className="text-xs text-slate-600">
                Funcionamiento local independiente y seguro para su estudio contable
              </p>
            </div>
          </div>
          <span className="tabular-fiscal rounded-full border border-emerald-300 bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-800">
            {initialBootstrap.license.mode === 'PILOT_OPEN'
              ? 'Edición Piloto'
              : 'Edición Comercial'}
          </span>
        </header>

        {stage === 'role-select' && (
          <RoleSelectStep
            onSelectServer={() => setStage('server-setup')}
            onSelectClient={() => setStage('client-pairing')}
            onSelectRestore={() => setStage('restore-ccbak')}
          />
        )}

        {stage === 'server-setup' && (
          <ServerSetupSteps
            submitting={submitting}
            errorMessage={errorMessage}
            onBack={() => setStage('role-select')}
            onSubmit={handleServerSetupSubmit}
          />
        )}

        {stage === 'recovery-ceremony' && pendingServerResult && (
          <RecoveryKeyCeremonyStep
            recoveryKey={pendingServerResult.recoveryKey}
            onCopySecret={(secret) => bridge.copySecretWithAutoWipe(secret)}
            onWipeSecret={() => bridge.wipeClipboardIfSecret().then(() => undefined)}
            onCompleteCeremony={() => setStage('server-ready')}
          />
        )}

        {stage === 'server-ready' && pendingServerResult && (
          <section className="space-y-5 text-center">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-emerald-100 text-emerald-700">
              <CheckCircle2 className="h-7 w-7" strokeWidth={1.75} />
            </div>
            <div>
              <h2 className="text-lg font-bold text-slate-900">
                PC Principal Lista en Tiempo Real
              </h2>
              <p className="mt-1 text-xs text-slate-600">
                Base de datos del estudio inicializada con 18 portales oficiales y conexión local
                cifrada activa en el puerto {pendingServerResult.bootstrap.serverPort}.
              </p>
            </div>
            <div className="flex flex-wrap justify-center gap-3">
              <button
                type="button"
                data-testid="onboarding-finish-importer-btn"
                onClick={() => enterWorkspace('importer')}
                className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-900 hover:bg-slate-50"
              >
                <FileSpreadsheet className="h-4 w-4 text-emerald-700" strokeWidth={1.75} />
                Importar Libro Excel Ahora
              </button>
              <button
                type="button"
                data-testid="onboarding-finish-board-btn"
                onClick={() => enterWorkspace('board')}
                className="inline-flex items-center gap-2 rounded-lg bg-brand px-4 py-2.5 text-sm font-semibold text-white hover:bg-brand-hover"
              >
                <LayoutGrid className="h-4 w-4" strokeWidth={1.75} />
                Ir al Tablero 0-9
              </button>
            </div>
          </section>
        )}

        {stage === 'client-pairing' && (
          <ClientPairingSteps
            discoverServers={() => bridge.discoverMdnsServers()}
            submitPairing={(input) => bridge.completeClientPairing(input)}
            onBack={() => setStage('role-select')}
            onPairedSuccess={(result) => {
              if (result.user) {
                completeAuthenticatedSession({ user: result.user, bootstrap: result.bootstrap });
              } else {
                setSessionUser(null);
                applyBootstrap(result.bootstrap);
              }
            }}
          />
        )}

        {stage === 'restore-ccbak' && (
          <form onSubmit={handleRestoreSubmit} className="space-y-4">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <h2 className="inline-flex items-center gap-2 text-sm font-semibold text-slate-900">
                <RotateCcw className="h-4 w-4" strokeWidth={1.75} />
                Restaurar Estudio desde Respaldo Cifrado (.ccbak)
              </h2>
              <button
                type="button"
                onClick={() => setStage('role-select')}
                className="text-xs text-slate-600"
              >
                Volver
              </button>
            </div>
            <label className="block text-xs font-medium text-slate-700">
              Ruta del Archivo .ccbak
              <input
                type="text"
                required
                value={restorePath}
                onChange={(e) => setRestorePath(e.target.value)}
                placeholder="D:\ContabCore_Respaldo\studio-backup.ccbak"
                className="tabular-fiscal mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-xs"
              />
            </label>
            <label className="block text-xs font-medium text-slate-700">
              Llave de Recuperación Física (256 bits)
              <input
                type="text"
                required
                value={restoreKey}
                onChange={(e) => setRestoreKey(e.target.value)}
                placeholder="XXXX-XXXX-XXXX-XXXX-XXXX-XXXX-XXXX-XXXX"
                className="tabular-fiscal mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-xs"
              />
            </label>
            {restoreFeedback && (
              <p className="text-xs font-medium text-slate-800">{restoreFeedback}</p>
            )}
            <button
              type="submit"
              className="rounded-lg bg-brand px-4 py-2 text-xs font-semibold text-white"
            >
              Validar y Restaurar Bóveda
            </button>
          </form>
        )}
      </div>
    </main>
  );
}
