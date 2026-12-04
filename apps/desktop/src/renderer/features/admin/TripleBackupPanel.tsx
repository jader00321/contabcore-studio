import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { CheckCircle2, Cloud, HardDrive, Loader2, RotateCcw, ShieldAlert, Usb } from 'lucide-react';
import { canCreateLocalBackupOnDevice, type UserRole } from '@contabcore/shared';
import type {
  AdminNodeRole,
  AuthorizedUsbDeviceDto,
  BackupHistoryEntryDto,
  DetectedUsbDriveDto,
  DriveLinkStatusDto,
  RestoreCcbakResultDto,
} from '../../services/admin-bridge';
import { InfoTip } from '../../components/InfoTip';
import { pushToast } from '../../hooks/useToastStore';
import { getMutationGuardProps } from '../../services/contingency-guard';
import { formatUiErrorMessage } from '../../services/error-messages';
import { useOptionalOverlayOcclusion } from '../shell/OverlayOcclusionProvider';
import { BackupHistoryTable } from './BackupHistoryTable';
import { RestoreCcbakModal, type RestoreCcbakModalProps } from './RestoreCcbakModal';
import { UsbAutoDetectSection } from './UsbAutoDetectSection';

export interface TripleBackupPanelProps {
  userRole: UserRole;
  nodeRole: AdminNodeRole;
  isContingencyOffline: boolean;
  retentionLimit: number;
  history: BackupHistoryEntryDto[];
  usbDevices: AuthorizedUsbDeviceDto[];
  driveStatus: DriveLinkStatusDto | null;
  canManageUsbAndRestore: boolean;
  onCreateLocalBackup: () => Promise<void>;
  onDetectUsbDrives?: () => Promise<DetectedUsbDriveDto[]>;
  onBrowseCcbak?: () => Promise<string | null>;
  onRegisterUsb: (input: {
    hardwareSerial: string;
    volumeSerial: string;
    label: string;
  }) => Promise<void>;
  onRevokeUsb: (id: string) => Promise<void>;
  onStartDriveAuth: () => Promise<void>;
  onUploadDrive: () => Promise<void>;
  onRestoreCcbak: (
    input: Parameters<RestoreCcbakModalProps['onConfirm']>[0],
  ) => Promise<RestoreCcbakResultDto>;
}

const BACKUP_CARD = 'rounded-xl border border-slate-300 bg-white p-4 shadow-sm';
const RESTORE_MODAL_ID = 'admin-restore-ccbak';

/** Panel Triple Respaldo .ccbak (PC Principal RN-14, USB Auto y Google Drive OAuth). */
export function TripleBackupPanel(p: TripleBackupPanelProps) {
  const occlusion = useOptionalOverlayOcclusion();
  const isMainServer = p.nodeRole === 'SERVER_MAIN';
  const allowedLocal = canCreateLocalBackupOnDevice(p.userRole, isMainServer, false);
  const localGuard = getMutationGuardProps(p.isContingencyOffline, 'Crear respaldo local .ccbak');
  const mutGuard = getMutationGuardProps(p.isContingencyOffline, 'Operación respaldo/recuperación');
  const rn14Title = !allowedLocal
    ? 'Respaldos locales exclusivos en PC Principal (RN-14)'
    : localGuard.title;

  const [busy, setBusy] = useState<string | null>(null);
  const [detectingUsb, setDetectingUsb] = useState(false);
  const [detectedDrives, setDetectedDrives] = useState<DetectedUsbDriveDto[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [usbForm, setUsbForm] = useState({ hardwareSerial: '', volumeSerial: '', label: '' });
  const [restoreOpen, setRestoreOpen] = useState(false);
  const [restoreError, setRestoreError] = useState<string | null>(null);

  const releaseRef = useRef(occlusion?.releaseOcclusion);
  useEffect(() => {
    releaseRef.current = occlusion?.releaseOcclusion;
  }, [occlusion]);
  useEffect(
    () => () => {
      void releaseRef.current?.(RESTORE_MODAL_ID);
    },
    [],
  );

  const localCount = p.history.filter((h) => h.targetType === 'LOCAL').length;
  const driveLinked = Boolean(p.driveStatus?.linked);
  const uploadDisabled = !allowedLocal || !driveLinked || mutGuard.disabled || busy !== null;
  const uploadTitle = !driveLinked
    ? 'Vincule primero su cuenta de Google Drive antes de subir respaldos.'
    : rn14Title;

  const closeRestore = useCallback(() => {
    setRestoreOpen(false);
    setRestoreError(null);
    void occlusion?.releaseOcclusion(RESTORE_MODAL_ID);
  }, [occlusion]);

  const runAction = async (
    tag: string,
    fn: () => Promise<void>,
    successNotice?: string,
  ): Promise<boolean> => {
    setBusy(tag);
    setError(null);
    setNotice(null);
    try {
      await fn();
      if (successNotice) {
        setNotice(successNotice);
        if (tag === 'local' || tag === 'usb-auto') {
          pushToast({ tone: 'success', title: successNotice });
        }
      }
      return true;
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Fallo en operación de respaldo.');
      return false;
    } finally {
      setBusy(null);
    }
  };

  const handleUsbSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!usbForm.hardwareSerial.trim() || !usbForm.volumeSerial.trim() || !usbForm.label.trim())
      return;
    void runAction('usb', async () => {
      await p.onRegisterUsb(usbForm);
      setUsbForm({ hardwareSerial: '', volumeSerial: '', label: '' });
      setNotice('USB autorizada registrada para sincronización automática.');
    });
  };

  const handleDetectUsb = async () => {
    if (!p.onDetectUsbDrives || detectingUsb) return;
    setDetectingUsb(true);
    setError(null);
    setNotice(null);
    try {
      const drives = await p.onDetectUsbDrives();
      setDetectedDrives(drives);
      if (drives.length === 0) {
        setNotice('No se detectaron memorias USB removibles conectadas en este momento.');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudieron consultar unidades USB.');
    } finally {
      setDetectingUsb(false);
    }
  };

  const handleAuthorizeDetected = async (drive: DetectedUsbDriveDto) => {
    await runAction(
      'usb-auto',
      async () => {
        await p.onRegisterUsb({
          hardwareSerial: drive.hardwareSerial,
          volumeSerial: drive.volumeSerial,
          label: drive.suggestedLabel,
        });
      },
      `USB "${drive.suggestedLabel}" autorizada para respaldos automáticos.`,
    );
  };

  const handleRestoreModalConfirm = async (
    input: Parameters<RestoreCcbakModalProps['onConfirm']>[0],
  ): Promise<boolean> => {
    setBusy('restore');
    setError(null);
    setNotice(null);
    setRestoreError(null);
    try {
      const res = await p.onRestoreCcbak(input);
      const modeNote =
        res.usedMode === 'ADMIN_PASSWORD'
          ? ' Restaurado con Contraseña Maestra; recuerde conservar su Hoja de Resguardo física fuera de la PC.'
          : '';
      setNotice(`${res.message} (SHA-256: ${res.verifiedSha256.slice(0, 12)}...)${modeNote}`);
      closeRestore();
      return true;
    } catch (err) {
      setRestoreError(formatUiErrorMessage(err, 'No se pudo restaurar el respaldo .ccbak.'));
      return false;
    } finally {
      setBusy(null);
    }
  };

  const modalReady = restoreOpen && (!occlusion || occlusion.isOverlayReady(RESTORE_MODAL_ID));

  return (
    <div className="flex flex-col gap-3">
      <div
        data-testid="backups-header-guide"
        className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5"
      >
        <div className="flex items-center gap-2">
          <h3 className="text-sm font-bold text-slate-900">Triple Respaldo Cifrado (.ccbak)</h3>
          <InfoTip
            testId="backups-infotip-ccbak"
            align="start"
            label="Ayuda sobre respaldo .ccbak y Hoja de Resguardo"
            content="Un archivo .ccbak protege la base SQLite completa, empresas, bóveda cifrada de claves y configuraciones. Requiere su Hoja de Resguardo física de 256 bits para descifrarse si cambia o formatea la PC."
          />
        </div>
        <span className="text-[11px] text-slate-600">
          Local PC Principal + USB autorizada + Google Drive cifrado
        </span>
      </div>

      <section className={BACKUP_CARD}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <HardDrive className="h-4 w-4 text-brand" strokeWidth={1.75} />
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                1. Respaldo Local Exclusivo PC Principal ({localCount} / {p.retentionLimit} copias)
              </h3>
              {!isMainServer && (
                <p data-testid="admin-rn14-warning" className="text-xs font-medium text-amber-800">
                  Respaldos locales exclusivos en PC Principal (RN-14)
                </p>
              )}
            </div>
          </div>
          <button
            type="button"
            data-testid="admin-backup-local-btn"
            disabled={!allowedLocal || localGuard.disabled || busy !== null}
            title={rn14Title}
            onClick={() =>
              void runAction('local', p.onCreateLocalBackup, 'Respaldo local .ccbak generado.')
            }
            className="cc-btn-press inline-flex items-center gap-1.5 rounded-lg bg-brand px-3 py-1.5 text-xs font-semibold text-white hover:bg-brand-hover disabled:cursor-not-allowed disabled:opacity-50"
          >
            {busy === 'local' && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            Crear Respaldo Local Ahora
          </button>
        </div>
      </section>

      <section className={BACKUP_CARD}>
        <div className="flex items-center gap-2 border-b border-slate-200 pb-2">
          <Usb className="h-4 w-4 text-emerald-700" strokeWidth={1.75} />
          <h3 className="text-sm font-bold text-slate-900">2. USB Autorizada en Segundo Plano</h3>
        </div>
        {p.usbDevices.length === 0 ? (
          <p className="py-3 text-xs text-slate-500">
            Conecte una USB y pulse detectar, o use el ingreso manual avanzado.
          </p>
        ) : (
          <ul className="mt-2 divide-y divide-slate-200 text-xs">
            {p.usbDevices.map((u) => (
              <li key={u.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <div>
                  <p className="font-semibold text-slate-900">
                    {u.label} ({u.hardwareSerial} / {u.volumeSerial})
                  </p>
                  <p className="text-[11px] text-slate-600">
                    SHA-256:{' '}
                    {u.lastSyncSha256 ? `${u.lastSyncSha256.slice(0, 12)}...` : 'Pendiente'} ·{' '}
                    {u.syncState ?? (u.isRevoked ? 'Revocada' : 'Autorizada')}
                  </p>
                </div>
                {p.canManageUsbAndRestore && !u.isRevoked && (
                  <button
                    type="button"
                    disabled={mutGuard.disabled || busy !== null}
                    title={mutGuard.title}
                    onClick={() => void runAction('usb-rev', () => p.onRevokeUsb(u.id))}
                    className="rounded-md border border-red-300 bg-red-50 px-2 py-1 text-[11px] font-semibold text-red-800 disabled:opacity-50"
                  >
                    Revocar USB
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
        <UsbAutoDetectSection
          usbDevices={p.usbDevices}
          detectedDrives={detectedDrives}
          detecting={detectingUsb}
          busy={busy}
          canManage={p.canManageUsbAndRestore}
          disabled={mutGuard.disabled}
          disabledTitle={mutGuard.title}
          onDetectUsbDrives={p.onDetectUsbDrives ? handleDetectUsb : undefined}
          onAuthorizeDetectedDrive={handleAuthorizeDetected}
          usbForm={usbForm}
          onChangeUsbForm={setUsbForm}
          onSubmitManualUsb={handleUsbSubmit}
        />
      </section>

      <section className={BACKUP_CARD}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Cloud className="h-4 w-4 text-brand" strokeWidth={1.75} />
            <div className="text-xs">
              <p className="text-sm font-bold text-slate-900">
                3. Google Drive OAuth ($0/mes) y Restauración .ccbak
              </p>
              <p className="text-slate-600">
                {driveLinked
                  ? `Vinculado: ${p.driveStatus?.accountEmail ?? 'Cuenta estudio'}`
                  : 'Drive sin vincular (acceso limitado a carpeta del estudio).'}
              </p>
              {!driveLinked && (
                <p data-testid="admin-drive-unlinked-note" className="text-[11px] text-amber-800">
                  Vincule primero su cuenta de Google Drive antes de subir respaldos.
                </p>
              )}
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            {p.canManageUsbAndRestore && !driveLinked && (
              <button
                type="button"
                data-testid="admin-drive-link-btn"
                disabled={mutGuard.disabled || busy !== null}
                title={mutGuard.title}
                onClick={() =>
                  void runAction(
                    'drv-auth',
                    p.onStartDriveAuth,
                    'Cuenta Google Drive vinculada correctamente.',
                  )
                }
                className="rounded-lg border border-slate-300 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-100 disabled:opacity-50"
              >
                Vincular Drive
              </button>
            )}
            <button
              type="button"
              data-testid="admin-drive-upload-btn"
              disabled={uploadDisabled}
              title={uploadTitle}
              onClick={() =>
                void runAction('drv-up', p.onUploadDrive, 'Paquete cifrado subido a Google Drive.')
              }
              className="rounded-lg border border-brand-border bg-brand-soft px-3 py-1.5 text-xs font-semibold text-brand-text disabled:cursor-not-allowed disabled:opacity-50"
            >
              Subir a Drive
            </button>
            {p.canManageUsbAndRestore && (
              <button
                type="button"
                data-testid="admin-restore-ccbak-btn"
                disabled={mutGuard.disabled || busy !== null}
                title={mutGuard.title}
                onClick={() => {
                  setError(null);
                  setRestoreError(null);
                  setRestoreOpen(true);
                  void occlusion?.acquireOcclusion({
                    id: RESTORE_MODAL_ID,
                    reason: RESTORE_MODAL_ID,
                    closeOnEsc: true,
                    onEscClose: closeRestore,
                  });
                }}
                className="inline-flex items-center gap-1 rounded-lg border border-amber-400 bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-950 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <RotateCcw className="h-3.5 w-3.5" /> Restaurar desde Respaldo (.ccbak)
              </button>
            )}
          </div>
        </div>
      </section>

      <BackupHistoryTable history={p.history} />

      {(error || notice) && (
        <div
          role={error ? 'alert' : 'status'}
          className={`flex items-center gap-2 rounded-lg border px-3 py-2 text-xs ${
            error
              ? 'border-red-300 bg-red-50 text-red-800'
              : 'border-emerald-300 bg-emerald-50 text-emerald-900'
          }`}
        >
          {error ? (
            <ShieldAlert className="h-4 w-4 shrink-0" />
          ) : (
            <CheckCircle2 className="h-4 w-4 shrink-0" />
          )}
          {error ?? notice}
        </div>
      )}

      {modalReady && (
        <RestoreCcbakModal
          busy={busy === 'restore'}
          errorMessage={restoreError}
          onClearError={() => setRestoreError(null)}
          onCancel={closeRestore}
          onBrowseCcbak={p.onBrowseCcbak}
          onConfirm={handleRestoreModalConfirm}
        />
      )}
    </div>
  );
}
