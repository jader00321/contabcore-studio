import { useEffect, useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  FileCode2,
  Globe,
  Loader2,
  PackageOpen,
  Upload,
} from 'lucide-react';
import type { SelectFileIpcResult } from '@contabcore/shared/contracts/ipc';
import {
  PortalsConfigManifestSchema,
  type PortalsConfigManifest,
} from '@contabcore/shared/contracts/portals';
import type { AnnounceLanUpdateInput } from '../../services/admin-bridge';
import { getMutationGuardProps } from '../../services/contingency-guard';

const PORTAL_CATEGORY_LABELS: Readonly<Record<string, string>> = {
  SUNAT_SOL: 'SUNAT SOL',
  SUNAT_NUEVA_PLATAFORMA: 'SUNAT Nueva Plataforma',
  EXTERNO: 'Portal Externo',
  CONSULTA_PUBLICA: 'Consulta Pública',
};

export interface UpdatesAndPortalsPanelProps {
  isContingencyOffline: boolean;
  initialPortalsConfig?: PortalsConfigManifest | null;
  onSelectUpdateArtifact?: () => Promise<SelectFileIpcResult | null>;
  onSelectPortalsFile?: () => Promise<{ fileName: string; textContent: string } | null>;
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
  initialPortalsConfig = null,
  onSelectUpdateArtifact,
  onSelectPortalsFile,
  onAnnounceUpdate,
  onPublishPortals,
}: UpdatesAndPortalsPanelProps) {
  const [upd, setUpd] = useState({
    version: '',
    installerPath: 'ContabCore-Setup.exe',
    sha512: '',
    releaseNotes: '',
  });
  const [activePortals, setActivePortals] = useState<PortalsConfigManifest | null>(
    initialPortalsConfig,
  );
  const [manifestJson, setManifestJson] = useState('');
  const [busy, setBusy] = useState<'update' | 'portals' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    if (initialPortalsConfig) {
      setActivePortals(initialPortalsConfig);
    }
  }, [initialPortalsConfig]);

  const guard = getMutationGuardProps(
    isContingencyOffline,
    'Publicar actualización local o adaptadores de portales',
  );

  const handleSelectArtifact = async () => {
    if (!onSelectUpdateArtifact || guard.disabled || busy) return;
    setError(null);
    setNotice(null);
    try {
      const picked = await onSelectUpdateArtifact();
      if (!picked || picked.canceled) return;
      if (picked.error) {
        setError(picked.error);
        return;
      }
      setUpd((prev) => ({
        ...prev,
        version: picked.detectedVersion ?? prev.version,
        installerPath:
          picked.resolvedInstallerPath ??
          picked.filePath ??
          picked.installerFileName ??
          prev.installerPath,
        sha512: picked.sha512Base64 ?? prev.sha512,
      }));
      setNotice(
        `Archivo "${picked.fileName ?? 'instalador'}" inspeccionado. Hash SHA-512 calculado automáticamente.`,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error leyendo artefacto de actualización.');
    }
  };

  const handleLoadPortalsFile = async () => {
    if (!onSelectPortalsFile || guard.disabled || busy) return;
    setError(null);
    setNotice(null);
    try {
      const picked = await onSelectPortalsFile();
      if (!picked) return;
      setManifestJson(picked.textContent);
      let parsed: unknown;
      try {
        parsed = JSON.parse(picked.textContent);
      } catch {
        setError(`El archivo ${picked.fileName} no contiene JSON válido.`);
        return;
      }
      const validation = PortalsConfigManifestSchema.safeParse(parsed);
      if (!validation.success) {
        const issue = validation.error.issues[0];
        setError(
          `Error en ${picked.fileName} (${issue?.path.join('.') || 'raíz'}): ${issue?.message ?? 'esquema inválido'}`,
        );
        return;
      }
      setNotice(
        `Archivo ${picked.fileName} válido (v${validation.data.configVersion} · ${validation.data.portals.length} portales). Listo para difundir.`,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo cargar portals.config.json.');
    }
  };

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
      setActivePortals(validation.data);
      setNotice(
        `Adaptadores de portales v${res.configVersion} (${res.portalsCount} portales) difundidos en caliente.`,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error publicando manifiesto de portales.');
    } finally {
      setBusy(null);
    }
  };

  const configuredPortals = activePortals?.portals ?? [];

  return (
    <div className="flex flex-col gap-3">
      <form
        onSubmit={(e) => void handleUpdateSubmit(e)}
        className="rounded-xl border border-slate-300 bg-white p-4 shadow-sm"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-2.5">
          <div className="flex items-center gap-2">
            <Upload className="h-4 w-4 text-brand" strokeWidth={1.75} />
            <h3 className="text-sm font-bold text-slate-900">
              Distribución de Actualizaciones en Oficina
            </h3>
          </div>
          {onSelectUpdateArtifact && (
            <button
              type="button"
              data-testid="admin-update-select-file-btn"
              disabled={guard.disabled || busy !== null}
              title={guard.title}
              onClick={() => void handleSelectArtifact()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-brand-border bg-brand-soft px-3 py-1.5 text-xs font-semibold text-brand-text hover:bg-brand-soft-hover disabled:opacity-50"
            >
              <PackageOpen className="h-3.5 w-3.5" />
              Seleccionar instalador (.exe) o latest.yml
            </button>
          )}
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
            className="inline-flex items-center gap-1.5 rounded-lg bg-brand px-3 py-1.5 text-xs font-semibold text-white hover:bg-brand-hover disabled:cursor-not-allowed disabled:opacity-50"
          >
            {busy === 'update' && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            Publicar Actualización LAN
          </button>
        </div>
      </form>

      <section className="rounded-xl border border-slate-300 bg-white p-4 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-2.5">
          <div className="flex items-center gap-2">
            <Globe className="h-4 w-4 text-emerald-700" strokeWidth={1.75} />
            <h3 className="text-sm font-bold text-slate-900">
              Actualización de Portales en Caliente
            </h3>
            {activePortals && (
              <span
                data-testid="admin-portals-active-version"
                className="rounded-full border border-emerald-300 bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-900"
              >
                v{activePortals.configVersion} · {configuredPortals.length} portales
              </span>
            )}
          </div>
          {onSelectPortalsFile && (
            <button
              type="button"
              data-testid="admin-portals-load-file-btn"
              disabled={guard.disabled || busy !== null}
              title={guard.title}
              onClick={() => void handleLoadPortalsFile()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-100 disabled:opacity-50"
            >
              <FileCode2 className="h-3.5 w-3.5" />
              Cargar archivo portals.config.json
            </button>
          )}
        </div>

        {configuredPortals.length > 0 && (
          <div className="mt-3 max-h-52 overflow-auto rounded-lg border border-slate-200">
            <table
              data-testid="admin-portals-summary-table"
              className="min-w-full border-collapse text-left text-xs"
            >
              <thead className="sticky top-0 border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-700">
                <tr>
                  <th className="px-2.5 py-1.5">Portal</th>
                  <th className="px-2.5 py-1.5">Categoría</th>
                  <th className="px-2.5 py-1.5">URL de inicio</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {configuredPortals.map((pt) => (
                  <tr key={pt.portalCode} className="hover:bg-slate-50/60">
                    <td className="px-2.5 py-1.5 font-medium text-slate-900">{pt.displayName}</td>
                    <td className="whitespace-nowrap px-2.5 py-1.5 text-[11px] text-slate-700">
                      {PORTAL_CATEGORY_LABELS[pt.category] ?? pt.category}
                    </td>
                    <td className="max-w-[260px] truncate px-2.5 py-1.5 font-mono text-[11px] text-slate-500">
                      {pt.launchUrl}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <details className="mt-3 rounded-lg border border-slate-200 bg-slate-50/70 px-3 py-2 text-xs">
          <summary className="cursor-pointer font-medium text-slate-700">
            Pegado o inspección avanzada de manifiesto JSON firmado
          </summary>
          <textarea
            rows={5}
            data-testid="admin-portals-json-input"
            value={manifestJson}
            onChange={(e) => setManifestJson(e.target.value)}
            placeholder="Pegue aquí el paquete firmado de portales..."
            className="mt-2 w-full rounded-md border border-slate-300 bg-white p-2.5 font-mono text-[11px]"
          />
        </details>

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
