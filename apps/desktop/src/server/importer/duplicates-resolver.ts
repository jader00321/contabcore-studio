import type { ClientLifecycleStatus, VaultPortalCode } from '@contabcore/shared';
import { isValidRucMod11 } from '@contabcore/shared';
import type Database from 'better-sqlite3';
import {
  formatVaultSummary,
  loadExistingClientsByRuc,
  toSideViewFromDb,
} from './existing-client-snapshot';
import { classifyHexColor } from './importer-colors';
import type {
  DryRunPlanResult,
  DuplicateAction,
  DuplicateDiffField,
  DuplicateGroupReport,
  DuplicateResolutionDecision,
  DuplicateSideBySideRecord,
  ForensicSanitizationResult,
  PendingRucRowReport,
  RescuedNoteItem,
  ResolvedClientOperation,
  RucPendingResolution,
  SanitizedImportRow,
  SanitizedVaultSecretItem,
} from './importer-types';

export * from './importer-types';

const STATUS_PRIORITY: Record<ClientLifecycleStatus, number> = {
  ACTIVO: 5,
  SUSPENDIDO_TEMPORAL: 4,
  EN_TRAMITE: 3,
  BAJA_OFICIO: 2,
  BAJA_DEFINITIVA: 1,
};

function cleanVaultToken(value: string | null | undefined): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!trimmed || trimmed === '-') return null;
  return trimmed;
}

function mergeVaultEntriesFieldByField(
  ranked: readonly SanitizedImportRow[],
): SanitizedVaultSecretItem[] {
  const byPortal = new Map<
    VaultPortalCode,
    Array<{ row: SanitizedImportRow; item: SanitizedVaultSecretItem }>
  >();
  for (const row of ranked) {
    for (const item of row.vaultItems) {
      const list = byPortal.get(item.portalCode) ?? [];
      list.push({ row, item });
      byPortal.set(item.portalCode, list);
    }
  }
  const score = (row: SanitizedImportRow, item: SanitizedVaultSecretItem) => {
    const activeScore =
      row.lifecycleStatus === 'ACTIVO' ? 10 : STATUS_PRIORITY[row.lifecycleStatus];
    const userScore = cleanVaultToken(item.usernamePlain) ? 2 : 0;
    const secretScore = cleanVaultToken(item.plaintextSecret) ? 2 : 0;
    return activeScore * 10 + userScore + secretScore;
  };

  const merged: SanitizedVaultSecretItem[] = [];
  for (const [portalCode, candidates] of byPortal.entries()) {
    const ordered = [...candidates].sort((a, b) => score(b.row, b.item) - score(a.row, a.item));
    let usernamePlain: string | null = null;
    let plaintextSecret = '';
    let label: string = portalCode;
    for (const c of ordered) {
      if (usernamePlain === null) {
        const u = cleanVaultToken(c.item.usernamePlain);
        if (u) usernamePlain = u;
      }
      if (!plaintextSecret) {
        const s = cleanVaultToken(c.item.plaintextSecret);
        if (s) plaintextSecret = s;
      }
      if (label === portalCode && c.item.label) label = c.item.label;
    }
    if (usernamePlain !== null || plaintextSecret !== '') {
      merged.push({ portalCode, label, usernamePlain, plaintextSecret });
    }
  }
  return merged;
}

function toSideView(row: SanitizedImportRow): DuplicateSideBySideRecord {
  return {
    originLabel: `Fila ${row.rowNumber} · Hoja ${row.sheetName}`,
    fillHex: row.fillHex,
    fillFamily: classifyHexColor(row.fillHex),
    razonSocial: row.razonSocial,
    lifecycleStatus: row.lifecycleStatus,
    posibleRetorno: row.posibleRetorno,
    regimen: row.regimen,
    plameMode: row.plameMode,
    esPrico: row.esPrico,
    sireAfecto: row.sireAfecto,
    dniTitular: row.dniTitular,
    telefono: row.telefono,
    direccion: row.direccion,
    vaultSummary: formatVaultSummary(row.vaultItems),
    tags: [...row.tags].sort(),
    notesCount: row.notes.length,
  };
}

function computeDiffFields(
  a: DuplicateSideBySideRecord,
  b: DuplicateSideBySideRecord,
): DuplicateDiffField[] {
  const fields: Array<[keyof DuplicateSideBySideRecord, string]> = [
    ['razonSocial', 'Razon Social'],
    ['lifecycleStatus', 'Estado'],
    ['posibleRetorno', 'Posible Retorno'],
    ['regimen', 'Regimen'],
    ['plameMode', 'PLAME'],
    ['esPrico', 'PRICO'],
    ['sireAfecto', 'SIRE'],
    ['dniTitular', 'DNI Titular'],
    ['telefono', 'Telefono'],
    ['direccion', 'Direccion'],
    ['vaultSummary', 'Boveda (Sin Secretos)'],
    ['tags', 'Etiquetas'],
    ['notesCount', 'Notas'],
  ];
  const diffs: DuplicateDiffField[] = [];
  for (const [key, label] of fields) {
    const va = Array.isArray(a[key])
      ? (a[key] as string[]).join(', ')
      : a[key] === null
        ? null
        : String(a[key]);
    const vb = Array.isArray(b[key])
      ? (b[key] as string[]).join(', ')
      : b[key] === null
        ? null
        : String(b[key]);
    if (va !== vb) diffs.push({ field: String(key), label, valueA: va, valueB: vb });
  }
  return diffs;
}

function mergeRowsIntelligent(rows: SanitizedImportRow[]): SanitizedImportRow {
  const ranked = [...rows].sort(
    (a, b) => STATUS_PRIORITY[b.lifecycleStatus] - STATUS_PRIORITY[a.lifecycleStatus],
  );
  const base = ranked[0]!;
  const pick = <T>(get: (r: SanitizedImportRow) => T | null | undefined): T | null => {
    for (const r of ranked) {
      const v = get(r);
      if (v !== null && v !== undefined && v !== '') return v;
    }
    return null;
  };
  const vaultItems = mergeVaultEntriesFieldByField(ranked);
  const seenNotes = new Set<string>();
  const mergedNotes: RescuedNoteItem[] = [];
  for (const r of rows) {
    for (const n of r.notes) {
      const k = `${n.noteType}|${n.originSheet ?? ''}|${n.originCell ?? ''}|${n.content}`;
      if (!seenNotes.has(k)) {
        seenNotes.add(k);
        mergedNotes.push(n);
      }
    }
  }
  const tagSet = new Set<string>();
  const customMap = new Map<string, SanitizedImportRow['customValues'][number]>();
  for (const r of ranked) {
    for (const t of r.tags) tagSet.add(t);
    for (const cv of r.customValues) {
      if (!customMap.has(cv.fieldKey) && cv.valueText) customMap.set(cv.fieldKey, cv);
    }
  }
  return {
    ...base,
    razonSocial: pick((r) => r.razonSocial) ?? base.razonSocial,
    nombreComercial: pick((r) => r.nombreComercial),
    dniTitular: pick((r) => r.dniTitular),
    regimen: ranked.map((r) => r.regimen).find((x) => x !== 'SIN_REGIMEN') ?? base.regimen,
    plameMode: ranked.map((r) => r.plameMode).find((x) => x !== 'NO') ?? base.plameMode,
    sireAfecto: ranked.some((r) => r.sireAfecto),
    sireAfectoDesde: pick((r) => r.sireAfectoDesde),
    acreditacionMypeFecha: pick((r) => r.acreditacionMypeFecha),
    pdt710Estado:
      ranked.map((r) => r.pdt710Estado).find((x) => x !== 'NO_APLICA') ?? base.pdt710Estado,
    rentaAnualMonto: pick((r) => r.rentaAnualMonto),
    beneficiarioFinal: ranked.some((r) => r.beneficiarioFinal),
    fraccionamientoInfo: pick((r) => r.fraccionamientoInfo),
    esPrico: ranked.some((r) => r.esPrico),
    direccion: pick((r) => r.direccion),
    telefono: pick((r) => r.telefono),
    fechaInicio: pick((r) => r.fechaInicio),
    cuentasBancarias: pick((r) => r.cuentasBancarias),
    posibleRetorno:
      base.lifecycleStatus === 'SUSPENDIDO_TEMPORAL' && ranked.some((r) => r.posibleRetorno),
    tags: Array.from(tagSet),
    notes: mergedNotes,
    vaultItems,
    customValues: Array.from(customMap.values()),
  };
}

/** Agrupa duplicados intra-archivo y contra SQLite, aplica decisiones DOC-04 §9.1 y calcula el Dry-Run completo. */
export function buildImportDryRunPlan(
  db: Database.Database,
  sanitized: ForensicSanitizationResult,
  options?: {
    duplicateDecisions?: Record<string, DuplicateResolutionDecision>;
    rucResolutions?: Record<string, RucPendingResolution>;
  },
): DryRunPlanResult {
  const dupDecisions = options?.duplicateDecisions ?? {};
  const rucResolutions = options?.rucResolutions ?? {};
  const candidateRows: SanitizedImportRow[] = [];
  const pendingRucRows: PendingRucRowReport[] = [];
  let skippedCount = 0;

  for (const row of sanitized.rows) {
    if (row.rucStatus === 'VALID' && row.ruc) {
      candidateRows.push(row);
      continue;
    }
    const res = rucResolutions[row.rowKey] ?? null;
    pendingRucRows.push({
      rowKey: row.rowKey,
      sheetName: row.sheetName,
      rowNumber: row.rowNumber,
      razonSocial: row.razonSocial,
      rowSnippet: row.rowSnippet ?? null,
      sourceSheet: row.sourceSheet,
      reason: row.rucStatus === 'INVALID_MOD11' ? 'INVALID_MOD11' : 'MISSING',
      rawRucValue: row.rawRucValue ?? null,
      resolution: res,
    });
    if (!res) continue;
    if (res.action === 'SKIP') skippedCount++;
    else if (res.action === 'IMPORT_AS_EN_TRAMITE') {
      candidateRows.push({
        ...row,
        ruc: null,
        lifecycleStatus: 'EN_TRAMITE',
        posibleRetorno: false,
      });
    } else if (res.action === 'FIX_RUC' && isValidRucMod11(res.fixedRuc)) {
      candidateRows.push({ ...row, ruc: res.fixedRuc, rucStatus: 'VALID' });
    }
  }

  const rucBuckets = new Map<string, SanitizedImportRow[]>();
  const noRucRows: SanitizedImportRow[] = [];
  for (const row of candidateRows) {
    if (!row.ruc) {
      noRucRows.push(row);
      continue;
    }
    const list = rucBuckets.get(row.ruc) ?? [];
    list.push(row);
    rucBuckets.set(row.ruc, list);
  }

  const existingByRuc = loadExistingClientsByRuc(db, Array.from(rucBuckets.keys()));
  const operations: ResolvedClientOperation[] = noRucRows.map((row) => ({ kind: 'INSERT', row }));
  const duplicateGroups: DuplicateGroupReport[] = [];
  let duplicatesResolved = 0;
  let newClientsCount = noRucRows.length;
  let updateClientsCount = 0;

  for (const [ruc, groupRows] of rucBuckets.entries()) {
    const existing = existingByRuc.get(ruc);
    if (groupRows.length === 1 && !existing) {
      operations.push({ kind: 'INSERT', row: groupRows[0]! });
      newClientsCount++;
      continue;
    }
    const groupKey = `RUC:${ruc}`;
    const decision = dupDecisions[groupKey];
    const sourceKind: DuplicateGroupReport['sourceKind'] =
      groupRows.length > 1 && existing ? 'BOTH' : existing ? 'EXISTING_DB' : 'INTRA_FILE';
    const sideA = toSideView(groupRows[0]!);
    const sideB = groupRows.length > 1 ? toSideView(groupRows[1]!) : toSideViewFromDb(existing!);
    const rec: DuplicateAction = existing ? 'UPSERT_ACTUALIZAR_EXISTENTE' : 'FUSIONAR_INTELIGENTE';
    duplicateGroups.push({
      groupKey,
      ruc,
      sourceKind,
      occurrenceCount: groupRows.length + (existing ? 1 : 0),
      sideA,
      sideB,
      diffFields: computeDiffFields(sideA, sideB),
      recommendedAction: rec,
      resolvedAction: decision?.action ?? null,
    });
    if (!decision) continue;
    duplicatesResolved++;
    if (
      decision.action === 'OMITIR_AMBAS' ||
      (decision.action === 'CONSERVAR_B' && !groupRows[1] && existing)
    ) {
      skippedCount += groupRows.length;
      continue;
    }
    const chosenRow =
      decision.action === 'CONSERVAR_A'
        ? groupRows[0]!
        : decision.action === 'CONSERVAR_B'
          ? (groupRows[1] ?? groupRows[0]!)
          : mergeRowsIntelligent(groupRows);
    if (existing) {
      operations.push({
        kind: 'UPSERT',
        existingClientId: existing.id,
        previousLifecycleStatus: existing.lifecycleStatus,
        mergeMode: decision.mergeMode,
        existingOverwriteFields:
          decision.action === 'UPSERT_ACTUALIZAR_EXISTENTE' ? decision.overwriteFields : undefined,
        row: chosenRow,
      });
      updateClientsCount++;
    } else {
      operations.push({ kind: 'INSERT', row: chosenRow });
      newClientsCount++;
    }
  }

  const unresolvedDuplicatesCount = duplicateGroups.filter((g) => g.resolvedAction === null).length;
  const unresolvedRucsCount = pendingRucRows.filter(
    (p) =>
      !p.resolution ||
      (p.resolution.action === 'FIX_RUC' && !isValidRucMod11(p.resolution.fixedRuc)),
  ).length;

  return {
    report: {
      canCommit: unresolvedDuplicatesCount === 0 && unresolvedRucsCount === 0,
      metrics: {
        ...sanitized.metrics,
        newClientsCount,
        updateClientsCount,
        skippedCount,
        duplicatesDetected: duplicateGroups.length,
        duplicatesResolved,
        unresolvedDuplicatesCount,
        unresolvedRucsCount,
      },
      duplicateGroups,
      pendingRucRows,
      warnings: sanitized.warnings,
      omittedTitleSeparators: sanitized.omittedTitleSeparators ?? [],
    },
    operations,
  };
}
