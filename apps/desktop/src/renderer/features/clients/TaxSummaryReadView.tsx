import { useState } from 'react';
import { Check, Copy } from 'lucide-react';
import { formatPenCurrency } from '@contabcore/shared';
import type { ClientTagDto } from '@contabcore/shared/contracts/api';
import type { DrawerSummaryDraft } from '../../hooks/useDrawerDraftStore';
import type { BoardClientItem, Client360DetailBundle } from '../../hooks/useWorkspaceStore';
import type { UpdateClientSummaryPatch } from '../../services/desktop-bridge';
import {
  formatPdt710Label,
  formatPeruShortDate,
  formatPlameModeLabel,
  formatTaxRegimeOptionLabel,
} from '../../services/ui-labels';

export interface SummarySaveMeta {
  assignedUserName?: string | null;
  tagNames?: string[];
}

export interface SummaryAssigneeOption {
  id: string;
  fullName: string;
  role: string;
  isActive: boolean;
}

/** Valida borrador de Resumen y construye payload PATCH + metadata visual para el store. */
export function buildValidatedSummaryPayload(
  draft: DrawerSummaryDraft,
  canAssign: boolean,
  tagsCatalog: ClientTagDto[],
  assignableUsers: SummaryAssigneeOption[],
): { error: string } | { patch: UpdateClientSummaryPatch; meta: SummarySaveMeta } {
  const cleanRazon = draft.razonSocial.trim();
  if (cleanRazon.length < 2) {
    return { error: 'La Razón Social o Nombre debe tener al menos 2 caracteres.' };
  }
  const cleanDni = draft.dniTitular.trim();
  if (cleanDni && !/^\d{8}$/.test(cleanDni)) {
    return { error: 'El DNI del titular debe tener exactamente 8 dígitos numéricos.' };
  }
  const rawRenta = draft.rentaAnualMonto.trim();
  const parsedRenta = rawRenta === '' ? null : Number(rawRenta);
  if (parsedRenta !== null && (!Number.isFinite(parsedRenta) || parsedRenta < 0)) {
    return { error: 'La Renta Anual debe ser un monto numérico positivo.' };
  }
  const tagNames = tagsCatalog.filter((t) => draft.tagIds.includes(t.id)).map((t) => t.name);
  const assignedUserName = draft.assignedUserId
    ? (assignableUsers.find((u) => u.id === draft.assignedUserId)?.fullName ?? null)
    : null;
  return {
    patch: {
      razonSocial: cleanRazon,
      nombreComercial: draft.nombreComercial.trim() || null,
      regimen: draft.regimen,
      plameMode: draft.plameMode,
      esPrico: draft.esPrico,
      sireAfecto: draft.sireAfecto,
      sireAfectoDesde: draft.sireAfecto ? draft.sireAfectoDesde.trim() || null : null,
      acreditacionMypeFecha: draft.acreditacionMypeFecha.trim() || null,
      pdt710Estado: draft.pdt710Estado,
      rentaAnualMonto: parsedRenta,
      beneficiarioFinal: draft.beneficiarioFinal,
      fraccionamientoInfo: draft.fraccionamientoInfo.trim() || null,
      dniTitular: cleanDni || null,
      telefono: draft.telefono.trim() || null,
      direccion: draft.direccion.trim() || null,
      fechaInicio: draft.fechaInicio.trim() || null,
      cuentasBancarias: draft.cuentasBancarias.trim() || null,
      ...(canAssign && draft.assignedUserTouched
        ? { assignedUserId: draft.assignedUserId || null }
        : {}),
      ...(draft.tagsTouched ? { tagIds: draft.tagIds } : {}),
    },
    meta: {
      ...(canAssign && draft.assignedUserTouched ? { assignedUserName } : {}),
      ...(draft.tagsTouched ? { tagNames } : {}),
    },
  };
}

/** Construye los patches inmutables de Tablero y Ficha 360 tras guardar un PATCH de Resumen. */
export function buildStorePatchesFromSummarySave(
  client: BoardClientItem,
  detail: Client360DetailBundle,
  patch: UpdateClientSummaryPatch,
  saved: Record<string, unknown> | null,
  currentUserId: string,
  meta?: SummarySaveMeta,
): { clientPatch: Partial<BoardClientItem>; detailPatch: Partial<Client360DetailBundle> } {
  const clientPatch: Partial<BoardClientItem> = {
    ...(patch.razonSocial !== undefined
      ? {
          razonSocial:
            typeof saved?.razon_social === 'string' ? saved.razon_social : patch.razonSocial,
        }
      : {}),
    ...(patch.nombreComercial !== undefined
      ? {
          nombreComercial:
            saved && 'nombre_comercial' in saved
              ? (saved.nombre_comercial as string | null)
              : patch.nombreComercial,
        }
      : {}),
    ...(patch.assignedUserId !== undefined
      ? {
          assignedUserId:
            saved && 'assigned_user_id' in saved
              ? (saved.assigned_user_id as string | null)
              : patch.assignedUserId,
          assignedUserName:
            saved && 'assigned_user_name' in saved
              ? (saved.assigned_user_name as string | null)
              : (meta?.assignedUserName ?? null),
          isAssignedToCurrentUser:
            saved && 'is_assigned_to_current_user' in saved
              ? Boolean(saved.is_assigned_to_current_user)
              : patch.assignedUserId === currentUserId,
        }
      : {}),
    ...(patch.tagIds !== undefined
      ? {
          tags: Array.isArray(saved?.tags)
            ? saved.tags.map((t) => String((t as Record<string, unknown>).name ?? t))
            : (meta?.tagNames ?? []),
        }
      : {}),
    ...(patch.regimen !== undefined ? { regimen: patch.regimen } : {}),
    ...(patch.plameMode !== undefined ? { plameMode: patch.plameMode } : {}),
    ...(patch.esPrico !== undefined ? { esPrico: patch.esPrico } : {}),
    ...(patch.sireAfecto !== undefined ? { sireAfecto: patch.sireAfecto } : {}),
    ...(patch.dniTitular !== undefined ? { dniTitular: patch.dniTitular } : {}),
    ...(patch.telefono !== undefined ? { telefono: patch.telefono } : {}),
  };
  if (patch.regimen !== undefined) {
    const allowDni = patch.regimen === '4TA';
    const solEntries = detail.vaultEntries.filter(
      (v) => v.portalCode === 'SUNAT_SOL' || (allowDni && v.portalCode === 'SUNAT_DNI'),
    );
    clientPatch.hasSunatSol = solEntries.length > 0;
    clientPatch.sunatSolHealth = !clientPatch.hasSunatSol
      ? null
      : solEntries.some((v) => v.healthStatus === 'RECHAZADA')
        ? 'RECHAZADA'
        : solEntries.some((v) => v.healthStatus === 'OK')
          ? 'OK'
          : 'SIN_VERIFICAR';
  }
  const detailPatch: Partial<Client360DetailBundle> = {
    ...(patch.sireAfectoDesde !== undefined ? { sireAfectoDesde: patch.sireAfectoDesde } : {}),
    ...(patch.acreditacionMypeFecha !== undefined
      ? { acreditacionMypeFecha: patch.acreditacionMypeFecha }
      : {}),
    ...(patch.pdt710Estado !== undefined ? { pdt710Estado: patch.pdt710Estado } : {}),
    ...(patch.rentaAnualMonto !== undefined ? { rentaAnualMonto: patch.rentaAnualMonto } : {}),
    ...(patch.beneficiarioFinal !== undefined
      ? { beneficiarioFinal: patch.beneficiarioFinal }
      : {}),
    ...(patch.fraccionamientoInfo !== undefined
      ? { fraccionamientoInfo: patch.fraccionamientoInfo }
      : {}),
    ...(patch.fechaInicio !== undefined ? { fechaInicio: patch.fechaInicio } : {}),
    ...(patch.direccion !== undefined ? { direccion: patch.direccion } : {}),
    ...(patch.cuentasBancarias !== undefined ? { cuentasBancarias: patch.cuentasBancarias } : {}),
  };
  return { clientPatch, detailPatch };
}

export interface TaxSummaryReadViewProps {
  client: BoardClientItem;
  detail: Client360DetailBundle;
}

function CopyableValue({
  label,
  value,
  copyRaw,
}: {
  label: string;
  value: string | null | undefined;
  copyRaw?: string | null;
}) {
  const [copied, setCopied] = useState(false);
  const text = value?.trim() || 'No registrado';
  const copyText = (copyRaw !== undefined ? copyRaw : value)?.trim() ?? '';
  return (
    <div className="flex items-center justify-between rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs">
      <div className="min-w-0">
        <span className="text-slate-500">{label}: </span>
        <span className="tabular-fiscal font-semibold text-slate-900">{text}</span>
      </div>
      {copyText && (
        <button
          type="button"
          onClick={() => {
            void navigator.clipboard?.writeText(copyText).catch(() => undefined);
            setCopied(true);
            setTimeout(() => setCopied(false), 1500);
          }}
          aria-label={`Copiar ${label}`}
          className="ml-2 shrink-0 rounded border border-slate-300 bg-white p-1 hover:bg-slate-100"
        >
          {copied ? (
            <Check className="h-3 w-3 text-emerald-700" strokeWidth={1.75} />
          ) : (
            <Copy className="h-3 w-3 text-slate-600" strokeWidth={1.75} />
          )}
        </button>
      )}
    </div>
  );
}

/** Construye ficha resumida Zero-Trust para portapapeles (sin claves ni secretos de Bóveda). */
export function buildQuickSummaryClipboardText(
  client: BoardClientItem,
  detail: Client360DetailBundle,
): string {
  const lines = [
    `RUC: ${client.ruc ?? 'En Trámite'}`,
    `Razón Social: ${client.razonSocial}`,
    ...(client.nombreComercial ? [`Nombre Comercial: ${client.nombreComercial}`] : []),
    `Régimen: ${formatTaxRegimeOptionLabel(client.regimen)}`,
    `PLAME: ${formatPlameModeLabel(client.plameMode)}`,
    `SIRE: ${
      client.sireAfecto
        ? `Sí${detail.sireAfectoDesde ? ` (desde ${formatPeruShortDate(detail.sireAfectoDesde)})` : ''}`
        : 'No'
    }`,
    `PRICO: ${client.esPrico ? 'Sí' : 'Regular'}`,
    `PDT 710: ${formatPdt710Label(detail.pdt710Estado)}`,
    `Responsable: ${client.assignedUserName ?? 'Sin asignar'}`,
    `Teléfono: ${client.telefono?.trim() || 'No registrado'}`,
    `Dirección Fiscal: ${detail.direccion?.trim() || 'No registrada'}`,
    `Fecha de Inicio: ${formatPeruShortDate(detail.fechaInicio)}`,
    `Etiquetas: ${client.tags.length > 0 ? client.tags.join(', ') : 'Sin etiquetas'}`,
  ];
  return lines.join('\n');
}

/** Vista de solo lectura de Resumen Tributario y Datos Maestros con fechas en formato peruano dd/mm/aaaa. */
export function TaxSummaryReadView({ client, detail }: TaxSummaryReadViewProps) {
  const rentaFormatted =
    typeof detail.rentaAnualMonto === 'number'
      ? formatPenCurrency(detail.rentaAnualMonto)
      : 'No registrado';
  const sireDateText = detail.sireAfectoDesde
    ? formatPeruShortDate(detail.sireAfectoDesde)
    : 'Activo';
  const mypeText = formatPeruShortDate(detail.acreditacionMypeFecha);
  const fechaInicioFormatted = detail.fechaInicio ? formatPeruShortDate(detail.fechaInicio) : null;

  return (
    <>
      <div className="grid gap-2 text-xs sm:grid-cols-2">
        <div className="rounded border border-slate-200 bg-white p-2.5">
          <span className="text-slate-500">Régimen: </span>
          <strong className="text-slate-900">{formatTaxRegimeOptionLabel(client.regimen)}</strong>
        </div>
        <div className="rounded border border-slate-200 bg-white p-2.5">
          <span className="text-slate-500">PLAME: </span>
          <strong className="text-slate-900">{formatPlameModeLabel(client.plameMode)}</strong>
        </div>
        <div className="rounded border border-slate-200 bg-white p-2.5">
          <span className="text-slate-500">SIRE Afecto: </span>
          <strong className="text-slate-900">
            {client.sireAfecto ? `Sí (${sireDateText})` : 'No'}
          </strong>
        </div>
        <div className="rounded border border-slate-200 bg-white p-2.5">
          <span className="text-slate-500">Acreditación MYPE: </span>
          <strong className="tabular-fiscal text-slate-900">{mypeText}</strong>
        </div>
        <div className="rounded border border-slate-200 bg-white p-2.5">
          <span className="text-slate-500">PDT 710: </span>
          <strong className="text-slate-900">{formatPdt710Label(detail.pdt710Estado)}</strong>
        </div>
        <div className="rounded border border-slate-200 bg-white p-2.5">
          <span className="text-slate-500">Renta Anual: </span>
          <strong className="tabular-fiscal text-slate-900">{rentaFormatted}</strong>
        </div>
        <div className="rounded border border-slate-200 bg-white p-2.5">
          <span className="text-slate-500">Beneficiario Final: </span>
          <strong className="text-slate-900">{detail.beneficiarioFinal ? 'Afecto' : 'No'}</strong>
        </div>
        <div className="rounded border border-slate-200 bg-white p-2.5">
          <span className="text-slate-500">PRICO / Fraccionamiento: </span>
          <strong className="text-slate-900">
            {client.esPrico ? 'PRICO' : 'Regular'} ·{' '}
            {detail.fraccionamientoInfo ?? 'Sin fraccionamiento'}
          </strong>
        </div>
      </div>

      <div className="space-y-2">
        <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700">
          Datos Maestros y Cartera
        </h3>
        <div className="space-y-1.5">
          <CopyableValue label="Razón Social" value={client.razonSocial} />
          <CopyableValue label="Nombre Comercial" value={client.nombreComercial} />
          <CopyableValue
            label="Responsable"
            value={client.assignedUserName ?? 'Sin asignar'}
            copyRaw={client.assignedUserName ?? null}
          />
          <CopyableValue
            label="Etiquetas"
            value={client.tags.length > 0 ? client.tags.join(', ') : 'Sin etiquetas'}
            copyRaw={client.tags.length > 0 ? client.tags.join(', ') : null}
          />
          <CopyableValue label="DNI Titular" value={client.dniTitular} />
          <CopyableValue label="Teléfono" value={client.telefono} />
          <CopyableValue label="Dirección Fiscal" value={detail.direccion} />
          <CopyableValue
            label="Fecha de Inicio"
            value={fechaInicioFormatted ?? 'No registrada'}
            copyRaw={fechaInicioFormatted}
          />
          <CopyableValue label="Cuentas Bancarias" value={detail.cuentasBancarias} />
        </div>
      </div>
    </>
  );
}
