import { sanitizeInvisibleSpaces } from '@contabcore/shared';
import { normalizeHeaderText } from './importer-colors';
import type { ColumnMappingRule, RescuedNoteItem } from './importer-types';
import { containsSensitiveSecretText } from './subtable-header-detector';

const MAX_ROW_SNIPPET_CHARS = 90;
const SECRET_HEADER_OR_VALUE_RE =
  /\b(?:CLAVE|PASS(?:WORD)?|CONTRASENA|PIN|SECRETO|TOKEN|PGTA\s*SECTA|PREGUNTA\s*SECRETA)\b/;

/** Determina si una columna debe excluirse del extracto contextual por contener secretos. */
export function isExcludedSecretColumnForSnippet(rule: ColumnMappingRule | undefined): boolean {
  if (!rule) return true;
  if (rule.target.startsWith('vault:')) return true;
  return SECRET_HEADER_OR_VALUE_RE.test(normalizeHeaderText(rule.normalizedHeader));
}

/** Valida que un fragmento candidato no contenga credenciales ni patrones sensibles. */
export function isSafeSnippetText(raw: string | null | undefined): string | null {
  if (typeof raw !== 'string') return null;
  const cleaned = sanitizeInvisibleSpaces(raw.replace(/[\t\r\n]+/g, ' ')).trim();
  if (!cleaned) return null;
  if (containsSensitiveSecretText(cleaned)) return null;
  const norm = normalizeHeaderText(cleaned);
  if (!norm || SECRET_HEADER_OR_VALUE_RE.test(norm)) return null;
  return cleaned;
}

/** Construye extracto seguro (máx. 90 caracteres) para filas CONTRIBUYENTE SIN NOMBRE. */
export function buildSafeRowSnippet(input: {
  safeCellSnippets: readonly string[];
  notes?: readonly RescuedNoteItem[];
  maxLength?: number;
}): string | null {
  const maxLen = Math.max(20, Math.min(120, input.maxLength ?? MAX_ROW_SNIPPET_CHARS));
  const parts: string[] = [];
  const seen = new Set<string>();
  const pushPart = (candidate: string | null) => {
    if (!candidate) return;
    const key = candidate.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    parts.push(candidate);
  };

  for (const cellText of input.safeCellSnippets) {
    pushPart(isSafeSnippetText(cellText));
  }
  for (const note of input.notes ?? []) {
    const safeNote = isSafeSnippetText(note.content);
    if (safeNote) pushPart(`Nota: ${safeNote}`);
  }

  if (parts.length === 0) return null;
  const joined = parts.join(' | ');
  if (joined.length <= maxLen) return joined;
  return `${joined.slice(0, maxLen - 3).trimEnd()}...`;
}
