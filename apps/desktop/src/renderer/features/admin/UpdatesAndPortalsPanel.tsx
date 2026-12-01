import { useState, type FormEvent } from 'react';
import { AlertTriangle, CheckCircle2, Globe, Loader2, Upload } from 'lucide-react';
import {
  PortalsConfigManifestSchema,
  type PortalsConfigManifest,
} from '@contabcore/shared/contracts/portals';
import type { AnnounceLanUpdateInput } from '../../services/admin-bridge';
import { getMutationGuardProps } from '../../services/contingency-guard';

export interface UpdatesAndPortalsPanelProps {
  isContingencyOffline: boolean;
  onAnnounceUpdate: (
    input: AnnounceLanUpdateInput,
  ) => Promise<{ version: string; fileName: string }>;
  onPublishPortals: (
    manifest: PortalsConfigManifest,
  ) => Promise<{ configVersion: string; portalsCount: number }>;
}

/** Panel de Auto-Actualizacion LAN (/updates/) y Selectores Portales Ed25519 (Exclusivo SUPERADMIN). */
export function UpdatesAndPortalsPanel({
  isContingencyOffline,
  onAnnounceUpdate,
  onPublishPortals,
}: UpdatesAndPortalsPanelProps) {
  const [upd, setUpd] = useState({
    version: '',
    installerPath: 'ContabCore-Setup.exe',
    sha512: '',
    releaseNotes: '',
  });
  const [manifestJson, setManifestJson] = useState('');
  const [busy, setBusy] = useState<'update' | 'portals' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const guard = getMutationGuardProps(
    isContingencyOffline,
    'Publicar actualización local o adaptadores de portales',
  );

  const handleUpdateSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (guard.disabled || busy) return;
    setBusy('update');
    setError(null);
    setNotice(null);
    try {
      const res = await onAnnounceUpdate(upd);
      setNotice(`Actualización LAN v${res.version} (${res.fileName}) difundida a estaciones.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error anunciando actualización LAN.');
    } finally {
      setBusy(null);
    }
  };

  const handlePortalsPublish = async () => {
    if (guard.disabled || busy) return;
    setError(null);
    setNotice(null);
    let parsedRaw: unknown;
    try {
      parsedRaw = JSON.parse(manifestJson);
    } catch {
      setError('Archivo JSON inválido en definición de portales.');
      return;
    }
    const validation = PortalsConfigManifestSchema.safeParse(parsedRaw);
    if (!validation.success) {
      const issue = validation.error.issues[0];
      setError(
        `Error en la definición de portales (${issue?.path.join('.') || 'raíz'}): ${issue?.message ?? 'esquema inválido'}`,
      );
      return;
    }
    setBusy('portals');
    try {
      const res = await onPublishPortals(validation.data);
      setNotice(
        `Adaptadores de portales v${res.configVersion} (${res.portalsCount} portales) difundidos en caliente.`,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error publicando manifiesto de portales.');
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="flex flex-col gap-3">
      <form
        onSubmit={(e) => void handleUpdateSubmit(e)}
        className="rounded-xl border border-slate-300 bg-white p-4 shadow-sm"
      >
        <div className="flex items-center gap-2 border-b border-slate-200 pb-2.5">
          <Upload className="h-4 w-4 text-brand" strokeWidth={1.75} />
          <h3 className="text-sm font-bold text-slate-900">
            Distribución de Actualizaciones en Oficina
          </h3>
        </div>
        <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-3">
          <input
            type="text"
            placeholder="Versión (ej. 0.2.0)"
            value={upd.version}
            onChange={(e) => setUpd({ ...upd, version: e.target.value })}
            required
            className="rounded-md border border-slate-300 px-2.5 py-1.5 text-xs"
          />
          <input
            type="text"
            placeholder="Archivo .exe / latest.yml"
            value={upd.installerPath}
            onChange={(e) => setUpd({ ...upd, installerPath: e.target.value })}
            required
            className="rounded-md border border-slate-300 px-2.5 py-1.5 text-xs"
          />
          <input
            type="text"
            placeholder="Código verificador SHA-512"
            value={upd.sha512}
            onChange={(e) => setUpd({ ...upd, sha512: e.target.value })}
            required
            className="rounded-md border border-slate-300 px-2.5 py-1.5 font-mono text-xs"
          />
        </div>
        <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
          <input
            type="text"
            placeholder="Notas de versión (opcional)"
            value={upd.releaseNotes}
            onChange={(e) => setUpd({ ...upd, releaseNotes: e.target.value })}
            className="min-w-[220px] flex-1 rounded-md border border-slate-300 px-2.5 py-1.5 text-xs"
          />
          <button
            type="submit"
            data-testid="admin-update-announce-btn"
            disabled={guard.disabled || busy !== null}
            title={guard.title}
            className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50"
          >
            {busy === 'update' && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            Publicar Actualización LAN
          </button>
        </div>
      </form>

      <section className="rounded-xl border border-slate-300 bg-white p-4 shadow-sm">
        <div className="flex items-center gap-2 border-b border-slate-200 pb-2.5">
          <Globe className="h-4 w-4 text-emerald-700" strokeWidth={1.75} />
          <h3 className="text-sm font-bold text-slate-900">
            Actualización de Portales en Caliente
          </h3>
        </div>
        <textarea
          rows={5}
          data-testid="admin-portals-json-input"
          value={manifestJson}
          onChange={(e) => setManifestJson(e.target.value)}
          placeholder="Pegue aquí el paquete firmado de portales..."
          className="mt-3 w-full rounded-md border border-slate-300 p-2.5 font-mono text-[11px]"
        />
        <div className="mt-2.5 flex justify-end">
          <button
            type="button"
            data-testid="admin-portals-publish-btn"
            disabled={guard.disabled || busy !== null || !manifestJson.trim()}
            title={guard.title}
            onClick={() => void handlePortalsPublish()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-brand px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-brand-hover disabled:cursor-not-allowed disabled:opacity-50"
          >
            {busy === 'portals' && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            Difundir Selectores en Caliente
          </button>
        </div>
      </section>

      {error && (
        <div
          role="alert"
          data-testid="admin-updates-error"
          className="flex items-center gap-2 rounded-lg border border-red-300 bg-red-50 px-3 py-2 text-xs text-red-800"
        >
          <AlertTriangle className="h-4 w-4 shrink-0" /> {error}
        </div>
      )}
      {notice && (
        <div className="flex items-center gap-2 rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-2 text-xs text-emerald-900">
          <CheckCircle2 className="h-4 w-4 shrink-0" /> {notice}
        </div>
      )}
    </div>
  );
}
