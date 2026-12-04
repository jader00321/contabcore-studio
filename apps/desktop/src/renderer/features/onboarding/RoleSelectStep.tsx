import { ArrowRight, Laptop, RotateCcw, Server } from 'lucide-react';

export interface RoleSelectStepProps {
  onSelectServer: () => void;
  onSelectClient: () => void;
  onSelectRestore: () => void;
}

/** Paso inicial de Onboarding 1-Clic: PC Principal (Servidor) vs PC de Trabajo (Cliente). */
export function RoleSelectStep({
  onSelectServer,
  onSelectClient,
  onSelectRestore,
}: RoleSelectStepProps) {
  return (
    <div className="space-y-6">
      <div className="text-center">
        <p className="text-sm text-slate-600">
          Bienvenido a ContabCore Studio. Seleccione cómo operará este equipo Windows:
        </p>
        <p className="mt-1 text-xs font-medium text-slate-500">
          Importante: en cada estudio contable existe solo <strong>1 PC Principal</strong>; las
          demás computadoras se conectan como <strong>PC de Trabajo</strong>.
        </p>
      </div>

      <div className="grid gap-5 md:grid-cols-2">
        <section className="flex flex-col justify-between rounded-xl border border-slate-300 bg-white p-6 shadow-sm">
          <div>
            <span
              data-testid="onboarding-primary-start-badge"
              className="mb-3 inline-block rounded-full border border-brand-border bg-brand-soft px-2.5 py-0.5 text-[11px] font-semibold text-brand-text"
            >
              Empiece aquí si esta es la primera computadora del estudio
            </span>
            <div className="mb-3 flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-brand text-white">
                <Server className="h-5 w-5" strokeWidth={1.75} />
              </div>
              <div>
                <h2 className="text-sm font-bold tracking-wide text-slate-900">
                  CONFIGURAR COMO PC PRINCIPAL
                </h2>
                <p className="text-xs text-slate-600">Servidor de Oficina</p>
              </div>
            </div>
            <ul className="space-y-2 text-xs text-slate-700">
              <li>Es la única PC Principal del estudio y guarda la bóveda cifrada de claves</li>
              <li>Recomendado en PC fija con cable de red en oficina</li>
              <li>Opera también como estación contable en el estudio</li>
            </ul>
          </div>

          <button
            type="button"
            data-testid="onboarding-select-server-btn"
            onClick={onSelectServer}
            className="mt-6 inline-flex w-full items-center justify-center gap-2 rounded-lg bg-brand px-4 py-2.5 text-sm font-semibold text-white hover:bg-brand-hover focus:outline-none focus:ring-2 focus:ring-brand"
          >
            <span>Configurar PC Principal</span>
            <ArrowRight className="h-4 w-4" strokeWidth={1.75} />
          </button>
        </section>

        <section className="flex flex-col justify-between rounded-xl border border-slate-300 bg-white p-6 shadow-sm">
          <div>
            <div className="mb-3 flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-slate-700 text-white">
                <Laptop className="h-5 w-5" strokeWidth={1.75} />
              </div>
              <div>
                <h2 className="text-sm font-bold tracking-wide text-slate-900">
                  CONECTAR COMO PC DE TRABAJO
                </h2>
                <p className="text-xs text-slate-600">Estación de Oficina o Remota</p>
              </div>
            </div>
            <ul className="space-y-2 text-xs text-slate-700">
              <li>Se conecta a la PC Principal en oficina o de forma remota</li>
              <li>Conexión cifrada protegida en este equipo</li>
              <li>Ideal para contadores y laptop híbrida del jefe del estudio</li>
            </ul>
          </div>

          <button
            type="button"
            data-testid="onboarding-select-client-btn"
            onClick={onSelectClient}
            className="mt-6 inline-flex w-full items-center justify-center gap-2 rounded-lg border border-slate-300 bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-slate-800 focus:outline-none focus:ring-2 focus:ring-brand"
          >
            <span>Conectar a PC Principal</span>
            <ArrowRight className="h-4 w-4" strokeWidth={1.75} />
          </button>
        </section>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 bg-slate-50 px-4 py-3 text-xs text-slate-700">
        <span className="inline-flex items-center gap-2 font-medium">
          <RotateCcw className="h-4 w-4 text-slate-600" strokeWidth={1.75} />
          ¿Desea recuperar un estudio tras una falla física?
        </span>
        <button
          type="button"
          data-testid="onboarding-restore-ccbak-btn"
          onClick={onSelectRestore}
          className="rounded-md border border-slate-300 bg-white px-3 py-1.5 font-semibold text-slate-800 hover:bg-slate-100"
        >
          Restaurar desde Respaldo (.ccbak)
        </button>
      </div>
    </div>
  );
}
