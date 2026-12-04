import { useEffect, useRef, useState } from 'react';
import { Building2, Check, CheckCircle2, Copy, FileSpreadsheet, LayoutGrid } from 'lucide-react';
import type {
  BackupRestoreIpcRequest,
  BackupRestoreIpcResult,
  BootstrapResponse,
} from '@contabcore/shared/contracts/ipc';
import type {
  DesktopBridge,
  ServerBootstrapInput,
  ServerBootstrapResult,
} from '../../services/desktop-bridge';
import { ToastViewport } from '../../components/ToastViewport';
import { useAuthSessionStore, type AppRouteId } from '../../hooks/useAuthSessionStore';
import { pushToast } from '../../hooks/useToastStore';
import { applyBrandAccentTheme } from '../../styles/brand-theme';
import { ClientPairingSteps } from './ClientPairingSteps';
import { RecoveryKeyCeremonyStep } from './RecoveryKeyCeremonyStep';
import { RestoreCcbakStep } from './RestoreCcbakStep';
import { RoleSelectStep } from './RoleSelectStep';
import { ServerSetupSteps, type ServerSetupFormDraft } from './ServerSetupSteps';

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
  const [submittedServerInput, setSubmittedServerInput] = useState<ServerBootstrapInput | null>(
    null,
  );
  const [serverDraft, setServerDraft] = useState<ServerSetupFormDraft | undefined>(undefined);
  const [copiedLanIp, setCopiedLanIp] = useState(false);
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(
    () => () => {
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    },
    [],
  );

  const handleServerSetupSubmit = async (input: ServerBootstrapInput) => {
    setSubmitting(true);
    setErrorMessage(null);
    try {
      const result = await bridge.bootstrapServerStudio(input);
      let enrichedBootstrap = result.bootstrap;
      if (enrichedBootstrap.lanIp === undefined) {
        const refreshed = await bridge.getBootstrap().catch(() => null);
        if (refreshed?.isConfigured) {
          enrichedBootstrap = {
            ...enrichedBootstrap,
            lanIp: refreshed.lanIp ?? enrichedBootstrap.lanIp ?? null,
            downloadsRootPath:
              refreshed.downloadsRootPath ??
              enrichedBootstrap.downloadsRootPath ??
              input.downloadsRootPath,
          };
        }
      }
      if (enrichedBootstrap.studioSettingsPublic) {
        applyBrandAccentTheme(enrichedBootstrap.studioSettingsPublic.brandAccentHex);
      }
      setSubmittedServerInput(input);
      setPendingServerResult({ ...result, bootstrap: enrichedBootstrap });
      setStage('recovery-ceremony');
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'No se pudo inicializar el servidor.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSelectDirectory = async (currentPath: string): Promise<string | null> => {
    const res = await bridge.selectDirectory({
      title: 'Seleccionar carpeta raíz de descargas tributarias',
      ...(currentPath.trim() ? { defaultPath: currentPath.trim() } : {}),
    });
    return !res.canceled && res.directoryPath ? res.directoryPath : null;
  };

  const enterWorkspace = (targetRoute: AppRouteId) => {
    if (!pendingServerResult) return;
    completeAuthenticatedSession({
      user: pendingServerResult.adminUser,
      bootstrap: pendingServerResult.bootstrap,
    });
    setActiveRoute(targetRoute);
  };

  const handleSelectBackupFile = async (): Promise<string | null> => {
    const res = await bridge.selectFile({
      title: 'Seleccionar respaldo cifrado .ccbak',
      mode: 'PATH_ONLY',
      filters: [{ name: 'Respaldos ContabCore', extensions: ['ccbak'] }],
    });
    if (res.error) throw new Error(res.error);
    return !res.canceled && res.filePath ? res.filePath : null;
  };

  const handleRestoreBackup = async (
    payload: BackupRestoreIpcRequest,
  ): Promise<BackupRestoreIpcResult> => {
    const res = await bridge.restoreCcbak(payload);
    if (res.ok && !res.generatedRecoveryKey) {
      const refreshed = await bridge.getBootstrap().catch(() => null);
      if (refreshed?.isConfigured) applyBootstrap(refreshed);
    }
    return res;
  };

  const handleFinalizeRestoredWithGeneratedKey = async () => {
    const refreshed = await bridge.getBootstrap().catch(() => null);
    if (refreshed?.isConfigured) applyBootstrap(refreshed);
  };

  const b = pendingServerResult?.bootstrap;
  const studioPub = b?.studioSettingsPublic;
  const readyStudioName = studioPub?.studioName || submittedServerInput?.studioName || '';
  const readyCommercialBrand =
    studioPub?.commercialBrand || submittedServerInput?.commercialBrand || readyStudioName;
  const readyStudioRuc = studioPub?.studioRuc ?? submittedServerInput?.studioRuc ?? null;
  const readyDownloadsPath = b?.downloadsRootPath ?? submittedServerInput?.downloadsRootPath ?? '';
  const readyLanIp = b?.lanIp ?? null;
  const readyPort = b?.serverPort ?? 4820;

  const handleCopyLanIp = () => {
    if (!readyLanIp) return;
    const addr = `${readyLanIp}:${readyPort}`;
    void navigator.clipboard?.writeText(addr).catch(() => undefined);
    setCopiedLanIp(true);
    pushToast({ tone: 'success', title: 'Dirección LAN copiada', description: addr });
    if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    copyTimerRef.current = setTimeout(() => setCopiedLanIp(false), 2000);
  };

  return (
    <main className="flex h-full min-h-0 flex-col items-center overflow-y-auto bg-slate-100 p-6 text-slate-900">
      <div className="cc-print-sheet my-auto w-full max-w-4xl rounded-2xl border border-slate-300 bg-white p-6 shadow-sm sm:p-8">
        <header className="cc-print-hide mb-6 flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4">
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

        <div key={stage} data-testid="onboarding-stage-container" className="animate-view-enter">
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
              defaultDownloadsPath={initialBootstrap.downloadsRootPath ?? undefined}
              initialDraft={serverDraft}
              onDraftChange={setServerDraft}
              onSelectDirectory={handleSelectDirectory}
              onClearError={() => errorMessage && setErrorMessage(null)}
              onBack={() => {
                setErrorMessage(null);
                setStage('role-select');
              }}
              onSubmit={handleServerSetupSubmit}
            />
          )}

          {stage === 'recovery-ceremony' && pendingServerResult && (
            <RecoveryKeyCeremonyStep
              recoveryKey={pendingServerResult.recoveryKey}
              studioName={readyCommercialBrand || readyStudioName}
              onCopySecret={(secret) => bridge.copySecretWithAutoWipe(secret)}
              onWipeSecret={() => bridge.wipeClipboardIfSecret().then(() => undefined)}
              onCompleteCeremony={() => setStage('server-ready')}
            />
          )}

          {stage === 'server-ready' && pendingServerResult && (
            <section data-testid="onboarding-server-ready" className="space-y-4 text-center">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-emerald-100 text-emerald-700">
                <CheckCircle2 className="h-7 w-7" strokeWidth={1.75} />
              </div>
              <div>
                <h2 className="text-lg font-bold text-slate-900">
                  PC Principal Lista en Tiempo Real
                </h2>
                <p className="mt-1 text-xs text-slate-600">
                  Base de datos del estudio inicializada con 18 portales oficiales y conexión local
                  cifrada activa en el puerto {readyPort}.
                </p>
              </div>
              <dl
                data-testid="onboarding-server-ready-summary"
                className="mx-auto grid max-w-2xl gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4 text-left text-xs sm:grid-cols-2"
              >
                <div>
                  <dt className="font-medium text-slate-500">Estudio Contable</dt>
                  <dd className="mt-0.5 font-semibold text-slate-900">
                    {readyStudioName}
                    {readyCommercialBrand && readyCommercialBrand !== readyStudioName
                      ? ` (${readyCommercialBrand})`
                      : ''}
                  </dd>
                </div>
                <div>
                  <dt className="font-medium text-slate-500">RUC del Estudio</dt>
                  <dd className="tabular-fiscal mt-0.5 font-semibold text-slate-900">
                    {readyStudioRuc || 'Sin RUC registrado'}
                  </dd>
                </div>
                <div>
                  <dt className="font-medium text-slate-500">Carpeta de Descargas</dt>
                  <dd
                    title={readyDownloadsPath}
                    className="tabular-fiscal mt-0.5 break-words font-semibold text-slate-900"
                  >
                    {readyDownloadsPath || 'Predeterminada del sistema'}
                  </dd>
                </div>
                <div>
                  <dt className="font-medium text-slate-500">Dirección LAN para otras PCs</dt>
                  <dd className="tabular-fiscal mt-0.5 flex flex-wrap items-center gap-2 font-semibold text-brand-text">
                    <span>
                      {readyLanIp
                        ? `${readyLanIp}:${readyPort}`
                        : `Solo local (127.0.0.1:${readyPort}) — sin red LAN activa`}
                    </span>
                    {readyLanIp && (
                      <button
                        type="button"
                        data-testid="onboarding-copy-lan-ip-btn"
                        onClick={handleCopyLanIp}
                        className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2 py-0.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-100"
                      >
                        {copiedLanIp ? (
                          <Check className="h-3 w-3 text-emerald-700" />
                        ) : (
                          <Copy className="h-3 w-3" />
                        )}
                        <span>{copiedLanIp ? 'Copiado' : 'Copiar IP'}</span>
                      </button>
                    )}
                  </dd>
                  {readyLanIp && (
                    <p className="mt-1 text-[11px] font-normal text-slate-500">
                      Comparta esta dirección con las demás computadoras de su estudio para que se
                      conecten como PC de Trabajo.
                    </p>
                  )}
                </div>
              </dl>
              <p
                data-testid="onboarding-next-step-recommendation"
                className="mx-auto max-w-xl text-xs font-medium text-slate-700"
              >
                Recomendado: importe ahora su libro Excel para cargar todas sus empresas en
                segundos.
              </p>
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
                  className="cc-btn-press inline-flex items-center gap-2 rounded-lg bg-brand px-4 py-2.5 text-sm font-semibold text-white hover:bg-brand-hover"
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
              testConnection={(req) => bridge.testServerConnection!(req)}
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
            <RestoreCcbakStep
              onBack={() => setStage('role-select')}
              onBrowseCcbak={handleSelectBackupFile}
              onRestore={handleRestoreBackup}
              onContinueAfterGeneratedKey={handleFinalizeRestoredWithGeneratedKey}
              onCopySecret={(secret) => bridge.copySecretWithAutoWipe(secret)}
              onWipeSecret={() => bridge.wipeClipboardIfSecret().then(() => undefined)}
            />
          )}
        </div>
      </div>
      <ToastViewport />
    </main>
  );
}
