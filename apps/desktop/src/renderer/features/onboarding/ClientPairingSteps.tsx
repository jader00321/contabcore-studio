import { useEffect, useState, type FormEvent } from 'react';
import { AlertTriangle, ArrowLeft, RefreshCw, ShieldCheck, Wifi } from 'lucide-react';
import type {
  ClientPairingSubmitInput,
  ClientPairingSubmitResult,
  DiscoveredServerEntry,
} from '../../services/desktop-bridge';

export interface ClientPairingStepsProps {
  discoverServers: () => Promise<DiscoveredServerEntry[]>;
  submitPairing: (input: ClientPairingSubmitInput) => Promise<ClientPairingSubmitResult>;
  onBack: () => void;
  onPairedSuccess: (result: ClientPairingSubmitResult) => void;
}

/** Rama B de Onboarding: Descubrimiento mDNS/Tailscale, perfil cliente y emparejamiento 6 digitos TLS. */
export function ClientPairingSteps({
  discoverServers,
  submitPairing,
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
    <form onSubmit={handleSubmit} className="space-y-4">
      <div className="flex items-center justify-between border-b border-slate-200 pb-3">
        <h2 className="text-sm font-semibold text-slate-900">
          Vincular Estación de Trabajo con la PC Principal
        </h2>
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1 text-xs font-medium text-slate-600"
        >
          <ArrowLeft className="h-3.5 w-3.5" /> Volver
        </button>
      </div>

      <div className="space-y-2 rounded-lg border border-slate-200 bg-slate-50 p-3">
        <div className="flex items-center justify-between text-xs font-medium text-slate-700">
          <span className="inline-flex items-center gap-1.5">
            <Wifi className="h-4 w-4 text-emerald-700" /> Equipos principales detectados en la red
          </span>
          <button
            type="button"
            onClick={() => void scanNetwork()}
            disabled={scanning}
            className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2.5 py-1 text-xs"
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
      </div>

      <div className="grid gap-4 md:grid-cols-3">
        <label className="block text-xs font-medium text-slate-700 md:col-span-2">
          Dirección IP de oficina o acceso remoto
          <input
            type="text"
            data-testid="onboarding-pairing-host-input"
            value={host}
            onChange={(e) => {
              setErrorMessage(null);
              setHost(e.target.value);
            }}
            placeholder="Ej.: 10.46.84.180"
            className="tabular-fiscal mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400"
          />
        </label>
        <label className="block text-xs font-medium text-slate-700">
          Puerto de conexión segura
          <input
            type="number"
            min={1024}
            max={65535}
            value={port}
            onChange={(e) => setPort(Number(e.target.value) || 4820)}
            className="tabular-fiscal mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-900"
          />
          <span className="mt-1 block text-[11px] font-normal text-slate-500">
            No modifique el puerto salvo indicación técnica
          </span>
        </label>
      </div>

      <label className="block text-xs font-medium text-slate-700">
        Perfil del Equipo
        <select
          data-testid="onboarding-pairing-role-select"
          value={nodeRole}
          onChange={(e) => setNodeRole(e.target.value as ClientPairingSubmitInput['nodeRole'])}
          className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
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
        <div className="flex items-center justify-between text-xs font-medium text-slate-700">
          <span>Código de Vinculación (6 dígitos)</span>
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
          className="inline-flex items-center gap-2 rounded-lg bg-brand px-5 py-2 text-sm font-semibold text-white hover:bg-brand-hover disabled:opacity-50"
        >
          <ShieldCheck className="h-4 w-4" />{' '}
          {submitting ? 'Verificando conexión...' : 'Verificar y Vincular Equipo'}
        </button>
      </div>
    </form>
  );
}
