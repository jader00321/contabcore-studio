import type {
  ClientLifecycleStatus,
  PlameMode,
  TaxRegime,
  VaultPortalCode,
} from '@contabcore/shared';
import type Database from 'better-sqlite3';
import type { DuplicateSideBySideRecord } from './importer-types';

export interface ExistingClientSnapshot {
  id: string;
  razonSocial: string;
  dniTitular: string | null;
  lifecycleStatus: ClientLifecycleStatus;
  posibleRetorno: boolean;
  regimen: TaxRegime;
  plameMode: PlameMode;
  sireAfecto: boolean;
  esPrico: boolean;
  direccion: string | null;
  telefono: string | null;
  vaultPortals: Array<{
    portalCode: VaultPortalCode;
    usernamePlain: string | null;
    hasSecret: boolean;
  }>;
  tags: string[];
}

export function formatVaultSummary(
  items: Array<{
    portalCode: VaultPortalCode;
    usernamePlain: string | null;
    hasSecret?: boolean;
    plaintextSecret?: string;
  }>,
): string[] {
  return [...items]
    .sort((a, b) => a.portalCode.localeCompare(b.portalCode))
    .map(
      (v) =>
        `${v.portalCode}:${v.usernamePlain ?? '-'}:${(v.hasSecret ?? Boolean(v.plaintextSecret)) ? 'SET' : 'EMPTY'}`,
    );
}

export function toSideViewFromDb(dbRec: ExistingClientSnapshot): DuplicateSideBySideRecord {
  return {
    originLabel: 'Registro Actual en Base de Datos',
    razonSocial: dbRec.razonSocial,
    lifecycleStatus: dbRec.lifecycleStatus,
    posibleRetorno: dbRec.posibleRetorno,
    regimen: dbRec.regimen,
    plameMode: dbRec.plameMode,
    esPrico: dbRec.esPrico,
    sireAfecto: dbRec.sireAfecto,
    dniTitular: dbRec.dniTitular,
    telefono: dbRec.telefono,
    direccion: dbRec.direccion,
    vaultSummary: formatVaultSummary(dbRec.vaultPortals),
    tags: [...dbRec.tags].sort(),
    notesCount: 0,
  };
}

export function loadExistingClientsByRuc(
  db: Database.Database,
  rucs: string[],
): Map<string, ExistingClientSnapshot> {
  const result = new Map<string, ExistingClientSnapshot>();
  if (rucs.length === 0) return result;
  const cStmt = db.prepare(
    'SELECT id, razon_social, dni_titular, lifecycle_status, posible_retorno, regimen, plame_mode, sire_afecto, es_prico, direccion, telefono FROM clients WHERE ruc = ?',
  );
  const vStmt = db.prepare(
    'SELECT portal_code, username_plain, length(secret_ciphertext) AS ct_len FROM vault_entries WHERE client_id = ?',
  );
  const tStmt = db.prepare(
    'SELECT t.name FROM client_tags t JOIN client_tag_links l ON l.tag_id = t.id WHERE l.client_id = ?',
  );
  for (const ruc of new Set(rucs)) {
    const c = cStmt.get(ruc) as Record<string, unknown> | undefined;
    if (!c) continue;
    const id = String(c.id);
    const vRows = vStmt.all(id) as Array<{
      portal_code: VaultPortalCode;
      username_plain: string | null;
      ct_len: number;
    }>;
    const tRows = tStmt.all(id) as Array<{ name: string }>;
    result.set(ruc, {
      id,
      razonSocial: String(c.razon_social),
      dniTitular: (c.dni_titular as string | null) ?? null,
      lifecycleStatus: c.lifecycle_status as ClientLifecycleStatus,
      posibleRetorno: c.posible_retorno === 1,
      regimen: c.regimen as TaxRegime,
      plameMode: c.plame_mode as PlameMode,
      sireAfecto: c.sire_afecto === 1,
      esPrico: c.es_prico === 1,
      direccion: (c.direccion as string | null) ?? null,
      telefono: (c.telefono as string | null) ?? null,
      vaultPortals: vRows.map((v) => ({
        portalCode: v.portal_code,
        usernamePlain: v.username_plain,
        hasSecret: v.ct_len > 0,
      })),
      tags: tRows.map((t) => t.name),
    });
  }
  return result;
}
