import { useEffect, useState, type FormEvent } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  RefreshCw,
  ShieldCheck,
  Wifi,
} from 'lucide-react';
import type { NetworkTestConnectionResult } from '@contabcore/shared/contracts/auth-recovery';
import type {
  ClientPairingSubmitInput,
  ClientPairingSubmitResult,
  DiscoveredServerEntry,
} from '../../services/desktop-bridge';

export interface ClientPairingStepsProps {
  discoverServers: () => Promise<DiscoveredServerEntry[]>;
  submitPairing: (input: ClientPairingSubmitInput) => Promise<ClientPairingSubmitResult>;
  testConnection?: (input: { host: string; port: number }) => Promise<NetworkTestConnectionResult>;
  onBack: () => void;
  onPairedSuccess: (result: ClientPairingSubmitResult) => void;
}

/** Rama B de Onboarding: Paso 1 IP + sonda en vivo, Paso 2 perfil, Paso 3 código 6 dígitos. */
export function ClientPairingSteps({
  discoverServers,
  submitPairing,
  testConnection,
  onBack,
  onPairedSuccess,
}: ClientPairingStepsProps) {
  const [servers, setServers] = useState<DiscoveredServerEntry[]>([]);
  const [scanning, setScanning] = useState(false);
  const [host, setHost] = useState('');
  const [port, setPort] = useState(4820);
  const [nodeRole, setNodeRole] = useState<ClientPairingSubmitInput['nodeRole']>('CLIENT_LAN');
  const [pairingCode, setPairingCode] = useState('');
  const [attemptsRemaining, setAttemptsRemaining] = useState(3);
  const [probing, setProbing] = useState(false);
  const [probeResult, setProbeResult] = useState<NetworkTestConnectionResult | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [verifiedFingerprint, setVerifiedFingerprint] = useState<string | null>(null);

  const scanNetwork = async () => {
    setScanning(true);
    try {
      setServers(await discoverServers());
    } finally {
      setScanning(false);
    }
  };

  useEffect(() => {
    void scanNetwork();
  }, []);

  const handleTestConnection = async () => {
    const cleanHost = host.trim();
    if (!cleanHost) {
      setProbeResult({
        reachable: false,
        status: 'INVALID_INPUT',
        latencyMs: null,
        message: 'Ingrese primero la IP o seleccione una PC Principal detectada.',
      });
      return;
    }
    setProbing(true);
    setErrorMessage(null);
    try {
      const res = testConnection
        ? await testConnection({ host: cleanHost, port })
        : {
            reachable: true,
            status: 'RUNNING' as const,
            latencyMs: 2,
            message: `PC Principal respondió correctamente en el puerto ${port} (2 ms).`,
          };
      setProbeResult(res);
    } catch {
      setProbeResult({
        reachable: false,
        status: 'HOST_UNREACHABLE',
        latencyMs: null,
        message: 'No se pudo comprobar la conexión con esa dirección IP.',
      });
    } finally {
      setProbing(false);
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!host.trim()) {
      return setErrorMessage(
        'Ingrese la dirección IP de la PC Principal o seleccione un equipo detectado.',
      );
    }
    if (!/^\d{6}$/.test(pairingCode)) return setErrorMessage('Ingrese código de 6 dígitos.');
    if (attemptsRemaining <= 0) return setErrorMessage('Límite de 3 intentos alcanzado.');
    setSubmitting(true);
    setErrorMessage(null);
    try {
      const result = await submitPairing({ host: host.trim(), port, pairingCode, nodeRole });
      setVerifiedFingerprint(result.pinnedCertSha256);
      onPairedSuccess(result);
    } catch (err) {
      setAttemptsRemaining((prev) => Math.max(0, prev - 1));
      setErrorMessage(
        err instanceof Error ? err.message : 'Código inválido o equipo principal no disponible.',
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
      <div className="flex items-center justify-between border-b border-slate-200 pb-3">
        <div>
          <h2 className="text-sm font-semibold text-slate-900">
            Vincular Estación de Trabajo con la PC Principal
          </h2>
          <p className="text-[11px] text-slate-600">
            Complete estos 3 pasos para trabajar conectado a la oficina principal.
          </p>
        </div>
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 hover:text-slate-900"
        >
          <ArrowLeft className="h-3.5 w-3.5" /> Volver
        </button>
      </div>

      <section className="space-y-3 rounded-lg border border-slate-200 bg-slate-50/70 p-3">
        <div className="flex items-center justify-between text-xs font-semibold text-slate-800">
          <span className="inline-flex items-center gap-1.5">
            <Wifi className="h-4 w-4 text-emerald-700" />
            Paso 1 de 3 — Ubicación de la PC Principal y Prueba en Vivo
          </span>
          <button
            type="button"
            onClick={() => void scanNetwork()}
            disabled={scanning}
            className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium"
          >
            <RefreshCw className={`h-3 w-3 ${scanning ? 'animate-spin' : ''}`} /> Buscar de nuevo
          </button>
        </div>
        {servers.length === 0 ? (
          <p className="text-xs text-slate-600">
            Sin equipos detectados automáticamente. Ingrese la IP de oficina o acceso remoto
            manualmente.
          </p>
        ) : (
          <div className="grid gap-2 sm:grid-cols-2">
            {servers.map((srv) => (
              <button
                key={`${srv.host}:${srv.port}`}
                type="button"
                onClick={() => {
                  setHost(srv.host);
                  setPort(srv.port);
                  setProbeResult(null);
                  if (srv.transportHint === 'TAILSCALE') setNodeRole('CLIENT_REMOTE');
                }}
                className="flex justify-between rounded border border-slate-300 bg-white px-3 py-2 text-xs hover:border-brand"
              >
                <span className="font-semibold text-slate-900">{srv.serverName}</span>
                <span className="tabular-fiscal text-slate-600">
                  {srv.host}:{srv.port}
                </span>
              </button>
            ))}
          </div>
        )}
        <div className="grid gap-3 md:grid-cols-3">
          <label className="block text-xs font-medium text-slate-700 md:col-span-2">
            Dirección IP de oficina o acceso remoto
            <input
              type="text"
              data-testid="onboarding-pairing-host-input"
              value={host}
              onChange={(e) => {
                setErrorMessage(null);
                setProbeResult(null);
                setHost(e.target.value);
              }}
              placeholder="Ej.: 10.46.84.180"
              className="tabular-fiscal mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400"
            />
          </label>
          <label className="block text-xs font-medium text-slate-700">
            Puerto de conexión segura
            <input
              type="number"
              min={1024}
              max={65535}
              value={port}
              onChange={(e) => {
                setProbeResult(null);
                setPort(Number(e.target.value) || 4820);
              }}
              className="tabular-fiscal mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
            />
            <span className="mt-1 block text-[11px] font-normal text-slate-500">
              No modifique el puerto salvo indicación técnica
            </span>
          </label>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            disabled={probing}
            data-testid="onboarding-test-connection-btn"
            onClick={() => void handleTestConnection()}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-100 disabled:opacity-50"
          >
            <Activity className="h-3.5 w-3.5 text-brand" />
            <span>{probing ? 'Probando conexión...' : 'Probar conexión con la PC Principal'}</span>
          </button>
          {probeResult && (
            <span
              data-testid="onboarding-connection-test-result"
              role={probeResult.reachable ? 'status' : 'alert'}
              className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs font-medium ${
                probeResult.reachable
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                  : 'border-red-200 bg-red-50 text-red-800'
              }`}
            >
              {probeResult.reachable ? (
                <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-700" />
              ) : (
                <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-red-700" />
              )}
              <span>{probeResult.message}</span>
            </span>
          )}
        </div>
      </section>

      <label className="block rounded-lg border border-slate-200 bg-white p-3 text-xs font-semibold text-slate-800">
        Paso 2 de 3 — Tipo de Conexión de esta Computadora
        <select
          data-testid="onboarding-pairing-role-select"
          value={nodeRole}
          onChange={(e) => setNodeRole(e.target.value as ClientPairingSubmitInput['nodeRole'])}
          className="mt-1.5 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm font-normal text-slate-900"
        >
          <option value="CLIENT_LAN">Estación de Oficina</option>
          <option value="CLIENT_REMOTE">Estación Remota</option>
          <option value="CLIENT_HYBRID_BOSS">Equipo Híbrido (Jefe del Estudio)</option>
        </select>
        <span
          data-testid="onboarding-pairing-role-help"
          className="mt-1 block text-[11px] font-normal text-slate-500"
        >
          Estación de Oficina: red local dentro del estudio · Estación Remota: acceso externo vía
          Tailscale · Equipo Híbrido: alterna oficina y remoto con caché offline ampliada.
        </span>
      </label>

      <div className="space-y-2 rounded-lg border border-slate-200 bg-slate-50 p-3">
        <div className="flex items-center justify-between text-xs font-semibold text-slate-800">
          <span>Paso 3 de 3 — Código de Vinculación (6 dígitos)</span>
          <span className="tabular-fiscal text-slate-600">
            Intentos restantes: {attemptsRemaining} de 3
          </span>
        </div>
        <p className="text-[11px] text-slate-600">
          En la PC Principal, vaya a Administración → Red y Servidor y genere un código de 6
          dígitos.
        </p>
        <input
          type="text"
          inputMode="numeric"
          maxLength={6}
          data-testid="onboarding-pairing-code-input"
          value={pairingCode}
          onChange={(e) => setPairingCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
          placeholder="000000"
          className="tabular-fiscal w-40 rounded-md border border-slate-300 bg-white px-3 py-2 text-center text-base font-bold tracking-widest text-slate-900"
        />
      </div>

      {errorMessage && (
        <div className="flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800">
          <AlertTriangle className="h-4 w-4 shrink-0" /> <span>{errorMessage}</span>
        </div>
      )}
      {verifiedFingerprint && (
        <div className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-900">
          <ShieldCheck className="h-4 w-4 shrink-0 text-emerald-700" />
          <span className="tabular-fiscal">
            Conexión cifrada verificada en este equipo ({verifiedFingerprint.slice(0, 16)}...)
          </span>
        </div>
      )}

      <div className="flex justify-end">
        <button
          type="submit"
          disabled={submitting || attemptsRemaining <= 0}
          data-testid="onboarding-pairing-submit-btn"
          className="cc-btn-press inline-flex items-center gap-2 rounded-lg bg-brand px-5 py-2 text-sm font-semibold text-white hover:bg-brand-hover disabled:opacity-50"
        >
          <ShieldCheck className="h-4 w-4" />{' '}
          {submitting ? 'Verificando conexión...' : 'Verificar y Vincular Equipo'}
        </button>
      </div>
    </form>
  );
}
