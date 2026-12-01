import crypto from 'node:crypto';
import {
  PortableTemplatesBundleSchema,
  type PortableCustomFieldDef,
  type PortableTemplatesBundle,
} from '@contabcore/shared';
import type Database from 'better-sqlite3';
import { appendAuditEvent } from '../audit/audit-service';
import { nextSyncSeq, type AuthenticatedActor } from '../auth/auth-middleware';
import { runImmediateTransaction } from '../db/connection';
import { listImportTemplates } from '../importer/import-templates-repo';
import { PortabilityServiceError } from './schedules-portability';

export {
  exportSunatSchedulesBundle,
  importPortableSchedulesBundle,
  PortabilityServiceError,
} from './schedules-portability';

interface CustomFieldDbRow {
  field_key: string;
  label: string;
  field_type: PortableCustomFieldDef['fieldType'];
  options_json: string | null;
  is_required: number;
  display_order: number;
}

const VALID_FIELD_KEY = /^[a-z][a-z0-9_]*$/;

const sanitizeCol = (
  c: ReturnType<typeof listImportTemplates>[number]['columnMappings'][string][number],
  refKeys: Set<string>,
) => {
  if (c.target.startsWith('custom:')) {
    const fk = c.target.slice(7).trim();
    if (VALID_FIELD_KEY.test(fk)) refKeys.add(fk);
  }
  return {
    columnIndex: c.columnIndex,
    rawHeader: c.rawHeader,
    normalizedHeader: c.normalizedHeader,
    target: c.target,
    confidence: c.confidence,
    ...(c.customFieldLabel ? { customFieldLabel: c.customFieldLabel } : {}),
    ...(c.customFieldType ? { customFieldType: c.customFieldType } : {}),
  };
};

/** Exporta plantillas import_templates y custom_field_defs referenciados sin IDs internos ni secretos. */
export function exportImportTemplatesBundle(
  db: Database.Database,
  nowUtc: Date = new Date(),
): PortableTemplatesBundle {
  const refKeys = new Set<string>();
  const templates = listImportTemplates(db).map((tpl) => {
    const sheetRules: PortableTemplatesBundle['templates'][number]['sheetRules'] = {};
    for (const [sheet, r] of Object.entries(tpl.sheetRules)) {
      sheetRules[sheet] = {
        profile: r.profile,
        ...(r.useColorRules !== undefined ? { useColorRules: r.useColorRules } : {}),
      };
    }
    const columnMappings: PortableTemplatesBundle['templates'][number]['columnMappings'] = {};
    for (const [sheet, cols] of Object.entries(tpl.columnMappings)) {
      columnMappings[sheet] = cols.map((c) => sanitizeCol(c, refKeys));
    }
    return {
      name: tpl.name,
      description: tpl.description ?? null,
      sheetRules,
      columnMappings,
      isDefault: tpl.isDefault,
    };
  });

  const dbDefs =
    refKeys.size > 0
      ? (db
          .prepare(
            'SELECT field_key, label, field_type, options_json, is_required, display_order FROM custom_field_defs WHERE is_active = 1 ORDER BY display_order ASC',
          )
          .all() as CustomFieldDbRow[])
      : [];
  const customFieldDefs = dbDefs
    .filter((r) => refKeys.has(r.field_key))
    .map((r) => ({
      fieldKey: r.field_key,
      label: r.label,
      fieldType: r.field_type,
      optionsJson: r.options_json ?? null,
      isRequired: r.is_required === 1,
      displayOrder: r.display_order,
    }));

  return PortableTemplatesBundleSchema.parse({
    format: 'CONTABCORE_TPL_V1',
    exportedAt: nowUtc.toISOString(),
    templates,
    customFieldDefs,
  });
}

function collectMissingCustomDefs(bundle: PortableTemplatesBundle): PortableCustomFieldDef[] {
  const byKey = new Map<string, PortableCustomFieldDef>();
  for (const def of bundle.customFieldDefs ?? []) byKey.set(def.fieldKey, def);
  for (const tpl of bundle.templates) {
    for (const cols of Object.values(tpl.columnMappings)) {
      for (const c of cols) {
        if (!c.target.startsWith('custom:')) continue;
        const fieldKey = c.target.slice(7).trim();
        if (!VALID_FIELD_KEY.test(fieldKey) || byKey.has(fieldKey)) continue;
        byKey.set(fieldKey, {
          fieldKey,
          label: c.customFieldLabel?.trim() || fieldKey,
          fieldType: c.customFieldType ?? 'TEXT',
          optionsJson: null,
          isRequired: false,
          displayOrder: 0,
        });
      }
    }
  }
  return [...byKey.values()];
}

function insertMissingCustomFieldDefs(
  db: Database.Database,
  defs: readonly PortableCustomFieldDef[],
  nowIso: string,
): number {
  const find = db.prepare('SELECT id FROM custom_field_defs WHERE field_key = ?');
  const ins = db.prepare(
    'INSERT INTO custom_field_defs (id, field_key, label, field_type, options_json, is_required, display_order, is_active, created_at, updated_at, sync_seq) VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?)',
  );
  let created = 0;
  for (const d of defs) {
    if (find.get(d.fieldKey)) continue;
    const args = [crypto.randomUUID(), d.fieldKey, d.label, d.fieldType, d.optionsJson ?? null];
    ins.run(...args, d.isRequired ? 1 : 0, d.displayOrder ?? 0, nowIso, nowIso, nextSyncSeq(db));
    created += 1;
  }
  return created;
}

/** Importa un paquete .cctpl en un estudio destino reasignando created_by al actor actual y avanzando sync_seq. */
export function importPortableTemplatesBundle(
  db: Database.Database,
  actor: AuthenticatedActor,
  rawBundle: unknown,
  nowUtc: Date = new Date(),
): {
  importedCount: number;
  updatedCount: number;
  createdCustomFieldsCount: number;
  templateNames: string[];
} {
  const parsed = PortableTemplatesBundleSchema.safeParse(rawBundle);
  if (!parsed.success) {
    throw new PortabilityServiceError(
      400,
      'INVALID_PORTABILITY_BUNDLE',
      'Formato .cctpl invalido.',
    );
  }
  const bundle = parsed.data;
  if (bundle.templates.length === 0) {
    throw new PortabilityServiceError(400, 'EMPTY_PORTABILITY_BUNDLE', 'Paquete .cctpl vacio.');
  }

  const nowIso = nowUtc.toISOString();
  const defs = collectMissingCustomDefs(bundle);
  let importedCount = 0;
  let updatedCount = 0;
  let createdCustomFieldsCount = 0;

  runImmediateTransaction(db, () => {
    createdCustomFieldsCount = insertMissingCustomFieldDefs(db, defs, nowIso);
    if (bundle.templates.some((t) => t.isDefault))
      db.prepare('UPDATE import_templates SET is_default = 0').run();
    const findTpl = db.prepare('SELECT id FROM import_templates WHERE name = ?');
    const updStmt = db.prepare(
      'UPDATE import_templates SET description=?, sheet_rules_json=?, column_mapping_json=?, is_default=?, created_by=?, updated_at=? WHERE id=?',
    );
    const insStmt = db.prepare(
      'INSERT INTO import_templates (id, name, description, sheet_rules_json, column_mapping_json, is_default, created_by, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
    );
    for (const tpl of bundle.templates) {
      const existing = findTpl.get(tpl.name.trim()) as { id: string } | undefined;
      const body = [
        tpl.description ?? null,
        JSON.stringify(tpl.sheetRules),
        JSON.stringify(tpl.columnMappings),
        tpl.isDefault ? 1 : 0,
        actor.userId,
      ];
      if (existing) {
        updStmt.run(...body, nowIso, existing.id);
        updatedCount += 1;
      } else {
        insStmt.run(crypto.randomUUID(), tpl.name.trim(), ...body, nowIso, nowIso);
        importedCount += 1;
      }
    }
    nextSyncSeq(db);
  });

  const templateNames = bundle.templates.map((t) => t.name.trim());
  appendAuditEvent(db, {
    eventType: 'PORTABILITY_TEMPLATES_IMPORTED',
    actorUserId: actor.userId,
    actorRole: actor.role,
    deviceId: actor.deviceId,
    entityType: 'import_templates',
    entityId: templateNames.join(','),
    summary: `Portabilidad .cctpl importada (${importedCount} nuevas, ${updatedCount} actualizadas)`,
    metadata: { importedCount, updatedCount, createdCustomFieldsCount, templateNames },
    createdAt: nowIso,
  });
  return { importedCount, updatedCount, createdCustomFieldsCount, templateNames };
}
