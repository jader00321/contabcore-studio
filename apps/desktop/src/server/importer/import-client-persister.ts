import crypto from 'node:crypto';
import type Database from 'better-sqlite3';
import { nextSyncSeq, type AuthenticatedActor } from '../auth/auth-middleware';
import { saveEncryptedVaultEntry } from '../crypto/vault-cipher';
import type { ResolvedClientOperation } from './importer-types';

const SQL_INSERT_CLIENT =
  'INSERT INTO clients (id, ruc, razon_social, nombre_comercial, dni_titular, lifecycle_status, posible_retorno, regimen, plame_mode, sire_afecto, sire_afecto_desde, acreditacion_mype_fecha, pdt_710_estado, renta_anual_monto, beneficiario_final, fraccionamiento_info, es_prico, direccion, telefono, fecha_inicio, cuentas_bancarias, source_sheet, is_deleted, created_at, updated_at, sync_seq) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?)';
const SQL_UPDATE_CLIENT =
  'UPDATE clients SET razon_social=?, nombre_comercial=?, dni_titular=?, lifecycle_status=?, posible_retorno=?, regimen=?, plame_mode=?, sire_afecto=?, sire_afecto_desde=?, acreditacion_mype_fecha=?, pdt_710_estado=?, renta_anual_monto=?, beneficiario_final=?, fraccionamiento_info=?, es_prico=?, direccion=?, telefono=?, fecha_inicio=?, cuentas_bancarias=?, source_sheet=?, is_deleted=0, updated_at=?, sync_seq=? WHERE id=?';
const SQL_HIST =
  'INSERT INTO client_lifecycle_history (id, client_id, previous_status, new_status, posible_retorno_snapshot, reason, changed_by, changed_at, sync_seq) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)';

function cleanVaultToken(v: string | null | undefined): string | null {
  if (typeof v !== 'string') return null;
  const trimmed = v.trim();
  if (!trimmed || trimmed === '-') return null;
  return trimmed;
}

function isBlankSemantic(v: unknown): boolean {
  return (
    v === null ||
    v === undefined ||
    v === '' ||
    v === false ||
    v === 'SIN_REGIMEN' ||
    v === 'NO' ||
    v === 'NO_APLICA' ||
    v === 0
  );
}

function mergeUpsertField<T>(
  cur: T,
  next: T,
  overwriteSet: Set<string> | null,
  key: string,
  mergeMode?: string,
): T {
  const curEmpty = isBlankSemantic(cur);
  const nextEmpty = isBlankSemantic(next);
  if (mergeMode === 'FILL_EMPTY') return curEmpty && !nextEmpty ? next : cur;
  if (overwriteSet && overwriteSet.size > 0) {
    return overwriteSet.has(key) ? next : curEmpty && !nextEmpty ? next : cur;
  }
  return curEmpty ? (nextEmpty ? cur : next) : !nextEmpty ? next : cur;
}

/** Persiste un cliente (INSERT o UPSERT), ciclo de vida, etiquetas, campos dinamicos, notas y boveda AES-256-GCM. */
export function persistSingleClient(
  db: Database.Database,
  vmk: Buffer,
  actor: AuthenticatedActor,
  op: ResolvedClientOperation,
  nowIso: string,
  tagCache: Map<string, string>,
  defCache: Map<string, string>,
): { clientId: string; mode: 'INSERT' | 'UPSERT' } {
  const r = op.row;
  const retFlag = r.lifecycleStatus === 'SUSPENDIDO_TEMPORAL' && r.posibleRetorno ? 1 : 0;
  let clientId = op.existingClientId ?? '';

  if (op.kind === 'INSERT') {
    clientId = crypto.randomUUID();
    const a1 = [
      clientId,
      r.ruc,
      r.razonSocial,
      r.nombreComercial,
      r.dniTitular,
      r.lifecycleStatus,
      retFlag,
    ];
    const a2 = [
      r.regimen,
      r.plameMode,
      r.sireAfecto ? 1 : 0,
      r.sireAfectoDesde,
      r.acreditacionMypeFecha,
    ];
    const a3 = [
      r.pdt710Estado,
      r.rentaAnualMonto,
      r.beneficiarioFinal ? 1 : 0,
      r.fraccionamientoInfo,
      r.esPrico ? 1 : 0,
    ];
    const a4 = [
      r.direccion,
      r.telefono,
      r.fechaInicio,
      r.cuentasBancarias,
      r.sourceSheet,
      nowIso,
      nowIso,
      nextSyncSeq(db),
    ];
    db.prepare(SQL_INSERT_CLIENT).run(...a1, ...a2, ...a3, ...a4);
    db.prepare(SQL_HIST).run(
      crypto.randomUUID(),
      clientId,
      null,
      r.lifecycleStatus,
      retFlag,
      'Importacion Excel inicial',
      actor.userId,
      nowIso,
      nextSyncSeq(db),
    );
  } else {
    const cur = db.prepare('SELECT * FROM clients WHERE id = ?').get(clientId) as Record<
      string,
      unknown
    >;
    const ow = op.existingOverwriteFields ? new Set(op.existingOverwriteFields) : null;
    const mm = op.mergeMode;
    const nextStatus = mergeUpsertField(
      cur.lifecycle_status as typeof r.lifecycleStatus,
      r.lifecycleStatus,
      ow,
      'lifecycleStatus',
      mm,
    );
    const nextRet =
      nextStatus === 'SUSPENDIDO_TEMPORAL' && (retFlag === 1 || cur.posible_retorno === 1) ? 1 : 0;
    const u1 = [
      mergeUpsertField(String(cur.razon_social), r.razonSocial, ow, 'razonSocial', mm),
      mergeUpsertField(
        cur.nombre_comercial as string | null,
        r.nombreComercial,
        ow,
        'nombreComercial',
        mm,
      ),
      mergeUpsertField(cur.dni_titular as string | null, r.dniTitular, ow, 'dniTitular', mm),
      nextStatus,
      nextRet,
      mergeUpsertField(cur.regimen as typeof r.regimen, r.regimen, ow, 'regimen', mm),
      mergeUpsertField(cur.plame_mode as typeof r.plameMode, r.plameMode, ow, 'plameMode', mm),
    ];
    const u2 = [
      cur.sire_afecto === 1 || r.sireAfecto ? 1 : 0,
      mergeUpsertField(
        cur.sire_afecto_desde as string | null,
        r.sireAfectoDesde,
        ow,
        'sireAfectoDesde',
        mm,
      ),
      mergeUpsertField(
        cur.acreditacion_mype_fecha as string | null,
        r.acreditacionMypeFecha,
        ow,
        'acreditacionMypeFecha',
        mm,
      ),
      mergeUpsertField(
        cur.pdt_710_estado as typeof r.pdt710Estado,
        r.pdt710Estado,
        ow,
        'pdt710Estado',
        mm,
      ),
      mergeUpsertField(
        cur.renta_anual_monto as number | null,
        r.rentaAnualMonto,
        ow,
        'rentaAnualMonto',
        mm,
      ),
      cur.beneficiario_final === 1 || r.beneficiarioFinal ? 1 : 0,
      mergeUpsertField(
        cur.fraccionamiento_info as string | null,
        r.fraccionamientoInfo,
        ow,
        'fraccionamientoInfo',
        mm,
      ),
      cur.es_prico === 1 || r.esPrico ? 1 : 0,
    ];
    const u3 = [
      mergeUpsertField(cur.direccion as string | null, r.direccion, ow, 'direccion', mm),
      mergeUpsertField(cur.telefono as string | null, r.telefono, ow, 'telefono', mm),
      mergeUpsertField(cur.fecha_inicio as string | null, r.fechaInicio, ow, 'fechaInicio', mm),
      mergeUpsertField(
        cur.cuentas_bancarias as string | null,
        r.cuentasBancarias,
        ow,
        'cuentasBancarias',
        mm,
      ),
      r.sourceSheet,
      nowIso,
      nextSyncSeq(db),
      clientId,
    ];
    db.prepare(SQL_UPDATE_CLIENT).run(...u1, ...u2, ...u3);
    if (cur.lifecycle_status !== nextStatus || cur.posible_retorno !== nextRet) {
      db.prepare(SQL_HIST).run(
        crypto.randomUUID(),
        clientId,
        cur.lifecycle_status,
        nextStatus,
        nextRet,
        'Actualizacion Upsert Excel',
        actor.userId,
        nowIso,
        nextSyncSeq(db),
      );
    }
  }

  for (const tagName of r.tags) {
    let tagId = tagCache.get(tagName);
    if (!tagId) {
      const ex = db.prepare('SELECT id FROM client_tags WHERE name = ?').get(tagName) as
        { id: string } | undefined;
      tagId = ex ? ex.id : crypto.randomUUID();
      if (!ex) {
        db.prepare(
          'INSERT INTO client_tags (id, name, color_hex, description, created_at, updated_at, sync_seq) VALUES (?, ?, ?, NULL, ?, ?, ?)',
        ).run(tagId, tagName, '#1E40AF', nowIso, nowIso, nextSyncSeq(db));
      }
      tagCache.set(tagName, tagId);
    }
    db.prepare(
      'INSERT OR IGNORE INTO client_tag_links (client_id, tag_id, assigned_at, assigned_by) VALUES (?, ?, ?, ?)',
    ).run(clientId, tagId, nowIso, actor.userId);
  }

  for (const cv of r.customValues) {
    let defId = defCache.get(cv.fieldKey);
    if (!defId) {
      const ex = db
        .prepare('SELECT id FROM custom_field_defs WHERE field_key = ?')
        .get(cv.fieldKey) as { id: string } | undefined;
      defId = ex ? ex.id : crypto.randomUUID();
      if (!ex) {
        db.prepare(
          'INSERT INTO custom_field_defs (id, field_key, label, field_type, options_json, is_required, display_order, is_active, created_at, updated_at, sync_seq) VALUES (?, ?, ?, ?, NULL, 0, 0, 1, ?, ?, ?)',
        ).run(defId, cv.fieldKey, cv.label, cv.fieldType, nowIso, nowIso, nextSyncSeq(db));
      }
      defCache.set(cv.fieldKey, defId);
    }
    db.prepare(
      'INSERT INTO client_custom_values (id, client_id, field_def_id, value_text, updated_at, updated_by, sync_seq) VALUES (?, ?, ?, ?, ?, ?, ?) ON CONFLICT(client_id, field_def_id) DO UPDATE SET value_text=excluded.value_text, updated_at=excluded.updated_at, updated_by=excluded.updated_by, sync_seq=excluded.sync_seq',
    ).run(
      crypto.randomUUID(),
      clientId,
      defId,
      cv.valueText,
      nowIso,
      actor.userId,
      nextSyncSeq(db),
    );
  }

  for (const note of r.notes) {
    const dupNote = db
      .prepare(
        "SELECT id FROM client_notes WHERE client_id=? AND note_type=? AND COALESCE(origin_sheet,'')=? AND COALESCE(origin_cell,'')=? AND content=?",
      )
      .get(clientId, note.noteType, note.originSheet ?? '', note.originCell ?? '', note.content);
    if (!dupNote) {
      db.prepare(
        'INSERT INTO client_notes (id, client_id, note_type, origin_sheet, origin_cell, content, created_by, created_at, updated_at, sync_seq) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
      ).run(
        crypto.randomUUID(),
        clientId,
        note.noteType,
        note.originSheet,
        note.originCell,
        note.content,
        actor.userId,
        nowIso,
        nowIso,
        nextSyncSeq(db),
      );
    }
  }

  for (const v of r.vaultItems) {
    const exVault =
      op.kind === 'UPSERT'
        ? (db
            .prepare(
              'SELECT id, username_plain, label, length(secret_ciphertext) AS ct_len FROM vault_entries WHERE client_id=? AND portal_code=? ORDER BY updated_at DESC LIMIT 1',
            )
            .get(clientId, v.portalCode) as
            | { id: string; username_plain: string | null; label: string; ct_len: number }
            | undefined)
        : undefined;
    const mergedUser =
      cleanVaultToken(v.usernamePlain) ?? cleanVaultToken(exVault?.username_plain) ?? null;
    const incomingSecret = cleanVaultToken(v.plaintextSecret) ?? '';
    if (exVault && incomingSecret === '' && exVault.ct_len > 0) {
      if (mergedUser !== exVault.username_plain) {
        db.prepare(
          'UPDATE vault_entries SET username_plain = ?, updated_at = ?, updated_by = ?, sync_seq = ? WHERE id = ?',
        ).run(mergedUser, nowIso, actor.userId, nextSyncSeq(db), exVault.id);
      }
      continue;
    }
    const vaultId = exVault?.id ?? crypto.randomUUID();
    saveEncryptedVaultEntry(db, vmk, {
      id: vaultId,
      clientId,
      portalCode: v.portalCode,
      label: v.label || exVault?.label || v.portalCode,
      usernamePlain: mergedUser,
      plaintextSecret: incomingSecret,
      healthStatus: 'SIN_VERIFICAR',
      updatedBy: actor.userId,
      nowIso,
    });
    db.prepare('UPDATE vault_entries SET sync_seq = ? WHERE id = ?').run(nextSyncSeq(db), vaultId);
  }
  return { clientId, mode: op.kind };
}
