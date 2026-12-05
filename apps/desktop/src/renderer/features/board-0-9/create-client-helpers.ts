import {
  computeRucCheckDigit,
  isValidRucMod11,
  type ClientLifecycleStatus,
  type PlameMode,
  type TaxRegime,
} from '@contabcore/shared';
import type { CreateClientRequest } from '@contabcore/shared/contracts/api';
import { useModalDraftStore } from '../../hooks/useModalDraftStore';

export interface InitialSolCredentials {
  usernamePlain: string | null;
  plaintextSecret: string;
}

export interface CreateClientExtras {
  assignedUserId?: string;
  initialTag?: string;
  open360AfterSave?: boolean;
}

export interface CreateClientDraft {
  enTramite: boolean;
  ruc: string;
  razonSocial: string;
  nombreComercial: string;
  dniTitular: string;
  regimen: TaxRegime;
  lifecycleStatus: ClientLifecycleStatus;
  posibleRetorno: boolean;
  plameMode: PlameMode;
  sireAfecto: boolean;
  esPrico: boolean;
  telefono: string;
  direccion: string;
  assignedUserId: string;
  initialTag: string;
  solOpen: boolean;
  solUsername: string;
}

export const CREATE_CLIENT_MODAL_ID = 'create-client';

export const DEFAULT_CREATE_CLIENT_DRAFT: CreateClientDraft = {
  enTramite: false,
  ruc: '',
  razonSocial: '',
  nombreComercial: '',
  dniTitular: '',
  regimen: 'RMT',
  lifecycleStatus: 'ACTIVO',
  posibleRetorno: false,
  plameMode: 'NO',
  sireAfecto: false,
  esPrico: false,
  telefono: '',
  direccion: '',
  assignedUserId: '',
  initialTag: '',
  solOpen: false,
  solUsername: '',
};

/** Sincroniza el borrador Zero-Trust de CreateClientModal sin almacenar claves secretas. */
export function syncCreateClientDraft(next: CreateClientDraft): void {
  const dirty = (Object.keys(DEFAULT_CREATE_CLIENT_DRAFT) as Array<keyof CreateClientDraft>).some(
    (k) => next[k] !== DEFAULT_CREATE_CLIENT_DRAFT[k],
  );
  if (dirty) {
    useModalDraftStore
      .getState()
      .saveDraft(CREATE_CLIENT_MODAL_ID, next as unknown as Record<string, unknown>);
  } else {
    useModalDraftStore.getState().clearDraft(CREATE_CLIENT_MODAL_ID);
  }
}

/** Clasifica RUC valido peruano como Persona Natural (10/15/17) o Persona Juridica (20). */
export function classifyRucPersonLabel(ruc: string): string | null {
  if (!isValidRucMod11(ruc)) return null;
  if (ruc.startsWith('20')) return 'Persona Jurídica';
  if (ruc.startsWith('10') || ruc.startsWith('15') || ruc.startsWith('17')) {
    return 'Persona Natural';
  }
  return null;
}

/** Extrae el DNI de 8 digitos embebido en un RUC 10... valido por Modulo 11. */
export function extractDniFromNaturalRuc(ruc: string): string | null {
  return isValidRucMod11(ruc) && ruc.startsWith('10') ? ruc.slice(2, 10) : null;
}

/** Calcula estado de validacion en vivo de RUC, DNI y habilitacion de guardado. */
export function computeCreateRucInsights(form: CreateClientDraft) {
  const rucValid = form.enTramite ? true : isValidRucMod11(form.ruc);
  const personLabel = form.enTramite ? null : classifyRucPersonLabel(form.ruc);
  const derivedNaturalDni = form.enTramite ? null : extractDniFromNaturalRuc(form.ruc);
  const showUseDerivedDniBtn =
    Boolean(derivedNaturalDni) &&
    form.dniTitular.trim().length > 0 &&
    form.dniTitular.trim() !== derivedNaturalDni;
  const expectedDigit =
    !form.enTramite && form.ruc.length >= 10 && /^\d{10,11}$/.test(form.ruc)
      ? computeRucCheckDigit(form.ruc.slice(0, 10))
      : null;
  const statusText = rucValid
    ? `RUC válido · Dígito ${form.ruc[10]}${personLabel ? ` · ${personLabel}` : ''}`
    : form.ruc.length < 11
      ? `${form.ruc.length}/11 dígitos`
      : `Dígito verificador inválido (esperado: ${expectedDigit})`;
  const dniValid = form.dniTitular.trim() === '' || /^\d{8}$/.test(form.dniTitular.trim());
  const canSave = rucValid && form.razonSocial.trim().length > 0 && dniValid;
  return { rucValid, derivedNaturalDni, showUseDerivedDniBtn, statusText, canSave };
}

/** Valida campos del alta rapida y arma payload CreateClientRequest + SOL + extras opcionales. */
export function validateAndBuildCreatePayload(
  form: CreateClientDraft,
  solSecret: string,
  open360AfterSave = false,
):
  | { error: string }
  | {
      payload: CreateClientRequest;
      initialSol?: InitialSolCredentials;
      extras: CreateClientExtras;
    } {
  if (!form.enTramite && !isValidRucMod11(form.ruc)) {
    return { error: 'Ingrese un RUC válido de 11 dígitos (Módulo 11 SUNAT).' };
  }
  if (!form.razonSocial.trim()) {
    return { error: 'Ingrese la Razón Social o Apellidos y Nombres.' };
  }
  if (form.dniTitular.trim() && !/^\d{8}$/.test(form.dniTitular.trim())) {
    return { error: 'El DNI del titular debe tener exactamente 8 dígitos.' };
  }
  const cleanSolUser = form.solUsername.trim();
  const cleanSolSecret = solSecret.trim();
  if (
    !form.enTramite &&
    (cleanSolUser.length > 0 || cleanSolSecret.length > 0) &&
    !cleanSolSecret
  ) {
    return { error: 'Ingrese la Clave SOL inicial o limpie el Usuario SOL antes de guardar.' };
  }
  const effectiveStatus: ClientLifecycleStatus = form.enTramite
    ? 'EN_TRAMITE'
    : form.lifecycleStatus;
  return {
    payload: {
      ruc: form.enTramite ? null : form.ruc.trim(),
      razonSocial: form.razonSocial.trim(),
      nombreComercial: form.nombreComercial.trim() || null,
      dniTitular: form.dniTitular.trim() || null,
      lifecycleStatus: effectiveStatus,
      posibleRetorno: effectiveStatus === 'SUSPENDIDO_TEMPORAL' ? form.posibleRetorno : false,
      regimen: form.regimen,
      plameMode: form.plameMode,
      sireAfecto: form.sireAfecto,
      esPrico: form.esPrico,
      telefono: form.telefono.trim() || null,
      direccion: form.direccion.trim() || null,
    },
    ...(form.enTramite || !cleanSolSecret
      ? {}
      : {
          initialSol: {
            usernamePlain: cleanSolUser || null,
            plaintextSecret: cleanSolSecret,
          },
        }),
    extras: {
      ...(form.assignedUserId ? { assignedUserId: form.assignedUserId } : {}),
      ...(form.initialTag.trim() ? { initialTag: form.initialTag.trim() } : {}),
      ...(open360AfterSave ? { open360AfterSave: true } : {}),
    },
  };
}
