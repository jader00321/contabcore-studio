import { useEffect, useState } from 'react';
import { Building2, Lock, ShieldCheck } from 'lucide-react';
import type { BootstrapResponse, ContabCoreBridgeApi } from '@contabcore/shared/contracts/ipc';

declare global {
  interface Window {
    contabCore?: ContabCoreBridgeApi;
  }
}

export function App() {
  const [bootstrap, setBootstrap] = useState<BootstrapResponse | null>(null);

  useEffect(() => {
    const api = window.contabCore;
    if (!api) {
      return;
    }
    void api.getBootstrap().then((data) => {
      setBootstrap(data);
    });
  }, []);

  return (
    <main className="flex min-h-screen flex-col items-center justify-center bg-slate-50 p-6 text-slate-900">
      <section className="w-full max-w-xl rounded-xl border border-slate-200 bg-white p-8 shadow-sm">
        <div className="mb-4 flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-blue-800 text-white">
            <Building2 className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-lg font-semibold text-slate-900">ContabCore Studio</h1>
            <p className="text-xs text-slate-600">
              Escritorio Empresarial Local-First para Estudios Contables
            </p>
          </div>
        </div>

        <div className="space-y-3 rounded-lg border border-slate-200 bg-slate-50 p-4 text-sm">
          <div className="flex items-center justify-between">
            <span className="flex items-center gap-2 text-slate-700">
              <ShieldCheck className="h-4 w-4 text-emerald-700" />
              Modo de Licencia
            </span>
            <span className="font-mono text-xs font-semibold text-slate-900">
              {bootstrap?.license.mode ?? 'PILOT_OPEN'}
            </span>
          </div>
          <div className="flex items-center justify-between">
            <span className="flex items-center gap-2 text-slate-700">
              <Lock className="h-4 w-4 text-blue-800" />
              Estado del Nodo
            </span>
            <span className="font-mono text-xs font-semibold text-slate-900">
              {bootstrap?.nodeRole ?? 'UNCONFIGURED'}
            </span>
          </div>
        </div>
      </section>
    </main>
  );
}
