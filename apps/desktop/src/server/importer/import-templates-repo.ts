import crypto from 'node:crypto';
import type Database from 'better-sqlite3';
import { runImmediateTransaction } from '../db/connection';
import type { ImportTemplateRecord } from './importer-types';

export class ImportTemplateError extends Error {
  readonly code: 'TEMPLATE_NAME_CONFLICT' | 'TEMPLATE_IN_USE';
  constructor(code: 'TEMPLATE_NAME_CONFLICT' | 'TEMPLATE_IN_USE', message: string) {
    super(message);
    this.name = 'ImportTemplateError';
    this.code = code;
  }
}

export function listImportTemplates(db: Database.Database): ImportTemplateRecord[] {
  const rows = db
    .prepare('SELECT * FROM import_templates ORDER BY is_default DESC, updated_at DESC')
    .all() as Array<Record<string, unknown>>;
  return rows.map((r) => ({
    id: String(r.id),
    name: String(r.name),
    description: (r.description as string | null) ?? null,
    sheetRules: JSON.parse(String(r.sheet_rules_json)) as ImportTemplateRecord['sheetRules'],
    columnMappings: JSON.parse(
      String(r.column_mapping_json),
    ) as ImportTemplateRecord['columnMappings'],
    isDefault: r.is_default === 1,
    createdBy: String(r.created_by),
    createdAt: String(r.created_at),
    updatedAt: String(r.updated_at),
  }));
}

export function getImportTemplateById(
  db: Database.Database,
  id: string,
): ImportTemplateRecord | null {
  return listImportTemplates(db).find((t) => t.id === id) ?? null;
}

export function saveImportTemplate(
  db: Database.Database,
  actorUserId: string,
  input: {
    name: string;
    description?: string | null;
    sheetRules: ImportTemplateRecord['sheetRules'];
    columnMappings: ImportTemplateRecord['columnMappings'];
    isDefault?: boolean;
    nowIso?: string;
  },
): ImportTemplateRecord {
  const nowIso = input.nowIso ?? new Date().toISOString();
  const id = crypto.randomUUID();
  if (db.prepare('SELECT id FROM import_templates WHERE name = ?').get(input.name.trim())) {
    throw new ImportTemplateError(
      'TEMPLATE_NAME_CONFLICT',
      'Ya existe una plantilla con ese nombre.',
    );
  }
  runImmediateTransaction(db, () => {
    if (input.isDefault) db.prepare('UPDATE import_templates SET is_default = 0').run();
    db.prepare(
      'INSERT INTO import_templates (id, name, description, sheet_rules_json, column_mapping_json, is_default, created_by, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
    ).run(
      id,
      input.name.trim(),
      input.description ?? null,
      JSON.stringify(input.sheetRules),
      JSON.stringify(input.columnMappings),
      input.isDefault ? 1 : 0,
      actorUserId,
      nowIso,
      nowIso,
    );
  });
  return getImportTemplateById(db, id)!;
}

export function deleteImportTemplate(db: Database.Database, id: string): boolean {
  const used = db.prepare('SELECT id FROM import_batches WHERE template_id = ? LIMIT 1').get(id);
  if (used) {
    throw new ImportTemplateError(
      'TEMPLATE_IN_USE',
      'La plantilla esta asociada a lotes importados y no puede eliminarse.',
    );
  }
  return db.prepare('DELETE FROM import_templates WHERE id = ?').run(id).changes > 0;
}
