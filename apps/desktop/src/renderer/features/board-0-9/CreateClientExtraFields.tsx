import { ChevronDown, ChevronRight, KeyRound } from 'lucide-react';
import { PasswordInput } from '../../components/PasswordInput';
import { formatUserRoleLabel } from '../../services/ui-labels';
import type { CreateClientDraft } from './create-client-helpers';
import type { AssignableUserOption } from './DynamicTableBulkBar';

export interface CreateClientExtraFieldsProps {
  form: CreateClientDraft;
  solSecret: string;
  assignableUsers: readonly AssignableUserOption[];
  availableTags: readonly string[];
  fieldClassName: string;
  onPatchForm: (patch: Partial<CreateClientDraft>) => void;
  onChangeSolSecret: (secret: string) => void;
}

/** Seccion modularizada de Responsable, Etiqueta, banderas SIRE/PRICO/Retorno y Clave SOL inicial. */
export function CreateClientExtraFields({
  form,
  solSecret,
  assignableUsers,
  availableTags,
  fieldClassName,
  onPatchForm,
  onChangeSolSecret,
}: CreateClientExtraFieldsProps) {
  return (
    <>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block font-medium text-slate-700">
          Responsable de Cartera (opcional)
          <select
            data-testid="create-client-responsible-select"
            value={form.assignedUserId}
            onChange={(e) => onPatchForm({ assignedUserId: e.target.value })}
            className={fieldClassName}
          >
            <option value="">Sin asignar</option>
            {assignableUsers.map((u) => (
              <option key={u.id} value={u.id}>
                {u.fullName}
                {u.role ? ` (${formatUserRoleLabel(u.role)})` : ''}
              </option>
            ))}
          </select>
        </label>

        <label className="block font-medium text-slate-700">
          Etiqueta inicial (opcional)
          <input
            type="text"
            data-testid="create-client-tag-input"
            list="create-client-tags-list"
            value={form.initialTag}
            onChange={(e) => onPatchForm({ initialTag: e.target.value })}
            placeholder="Ej. OMNILIFE, VIP"
            className={fieldClassName}
          />
          <datalist id="create-client-tags-list">
            {availableTags.map((tag) => (
              <option key={tag} value={tag} />
            ))}
          </datalist>
        </label>
      </div>

      <div className="flex flex-wrap items-center gap-4 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
        <label className="inline-flex cursor-pointer items-center gap-1.5 font-medium text-slate-700">
          <input
            type="checkbox"
            data-testid="create-client-sire-checkbox"
            checked={form.sireAfecto}
            onChange={(e) => onPatchForm({ sireAfecto: e.target.checked })}
            className="h-3.5 w-3.5 accent-brand"
          />
          SIRE Afecto
        </label>
        <label className="inline-flex cursor-pointer items-center gap-1.5 font-medium text-slate-700">
          <input
            type="checkbox"
            data-testid="create-client-prico-checkbox"
            checked={form.esPrico}
            onChange={(e) => onPatchForm({ esPrico: e.target.checked })}
            className="h-3.5 w-3.5 accent-brand"
          />
          PRICO
        </label>
        {!form.enTramite && form.lifecycleStatus === 'SUSPENDIDO_TEMPORAL' && (
          <label className="inline-flex cursor-pointer items-center gap-1.5 font-medium text-amber-900">
            <input
              type="checkbox"
              data-testid="create-client-retorno-checkbox"
              checked={form.posibleRetorno}
              onChange={(e) => onPatchForm({ posibleRetorno: e.target.checked })}
              className="h-3.5 w-3.5 accent-brand"
            />
            Posible Retorno
          </label>
        )}
      </div>

      {!form.enTramite && (
        <div className="rounded-lg border border-slate-200 bg-slate-50/80 p-2.5">
          <button
            type="button"
            data-testid="create-client-sol-toggle"
            aria-expanded={form.solOpen}
            onClick={() => onPatchForm({ solOpen: !form.solOpen })}
            className="flex w-full items-center justify-between text-left font-semibold text-slate-800 hover:text-brand"
          >
            <span className="inline-flex items-center gap-1.5">
              <KeyRound className="h-3.5 w-3.5 text-brand" strokeWidth={1.75} />
              Credenciales SUNAT SOL iniciales (opcional)
            </span>
            {form.solOpen ? (
              <ChevronDown className="h-3.5 w-3.5 text-slate-500" />
            ) : (
              <ChevronRight className="h-3.5 w-3.5 text-slate-500" />
            )}
          </button>
          {form.solOpen && (
            <div className="mt-2.5 grid gap-3 border-t border-slate-200 pt-2.5 sm:grid-cols-2">
              <label className="block font-medium text-slate-700">
                Usuario SOL (opcional)
                <input
                  type="text"
                  autoComplete="off"
                  data-testid="create-client-sol-username"
                  value={form.solUsername}
                  onChange={(e) => onPatchForm({ solUsername: e.target.value })}
                  placeholder="Ej. MODDATOS o USUARIO1"
                  className={`tabular-fiscal ${fieldClassName}`}
                />
              </label>
              <label className="block font-medium text-slate-700">
                Clave SOL inicial
                <PasswordInput
                  testId="create-client-sol-secret"
                  toggleTestId="create-client-sol-secret-toggle"
                  autoComplete="new-password"
                  value={solSecret}
                  onChange={(e) => onChangeSolSecret(e.target.value)}
                  placeholder="Se cifrará al guardar"
                  inputClassName="tabular-fiscal w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 pr-9 text-xs text-slate-900 focus:border-brand focus:outline-none"
                />
              </label>
            </div>
          )}
        </div>
      )}
    </>
  );
}
