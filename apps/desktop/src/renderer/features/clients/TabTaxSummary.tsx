import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { Check, Copy, Pencil } from 'lucide-react';
import { ROLE_CAPABILITIES, type UserRole } from '@contabcore/shared';
import type { ClientTagDto } from '@contabcore/shared/contracts/api';
import { useDrawerDraftStore, type DrawerSummaryDraft } from '../../hooks/useDrawerDraftStore';
import { pushToast } from '../../hooks/useToastStore';
import type { BoardClientItem, Client360DetailBundle } from '../../hooks/useWorkspaceStore';
import { OFFLINE_READONLY_TOOLTIP } from '../../services/contingency-guard';
import type { DesktopBridge, UpdateClientSummaryPatch } from '../../services/desktop-bridge';
import { formatUiErrorMessage } from '../../services/error-messages';
import { TaxSummaryEditForm, type AssignableUserItem } from './TaxSummaryEditForm';
import {
  buildQuickSummaryClipboardText,
  buildValidatedSummaryPayload,
  TaxSummaryReadView,
  type SummarySaveMeta,
} from './TaxSummaryReadView';

export type { SummarySaveMeta };

export interface TabTaxSummaryProps {
  bridge?: DesktopBridge;
  client: BoardClientItem;
  detail: Client360DetailBundle;
  userRole: UserRole;
  isContingencyOffline: boolean;
  onSaveSummary: (patch: UpdateClientSummaryPatch, meta?: SummarySaveMeta) => Promise<void>;
}

const buildBaseDraft = (c: BoardClientItem, d: Client360DetailBundle): DrawerSummaryDraft => ({
  editing: false,
  razonSocial: c.razonSocial,
  nombreComercial: c.nombreComercial ?? '',
  regimen: c.regimen,
  plameMode: c.plameMode,
  esPrico: c.esPrico,
  sireAfecto: c.sireAfecto,
  sireAfectoDesde: d.sireAfectoDesde ?? '',
  acreditacionMypeFecha: d.acreditacionMypeFecha ?? '',
  pdt710Estado: d.pdt710Estado ?? 'NO_APLICA',
  rentaAnualMonto: typeof d.rentaAnualMonto === 'number' ? String(d.rentaAnualMonto) : '',
  beneficiarioFinal: Boolean(d.beneficiarioFinal),
  fraccionamientoInfo: d.fraccionamientoInfo ?? '',
  dniTitular: c.dniTitular ?? '',
  telefono: c.telefono ?? '',
  direccion: d.direccion ?? '',
  fechaInicio: d.fechaInicio ?? '',
  cuentasBancarias: d.cuentasBancarias ?? '',
  assignedUserId: c.assignedUserId ?? '',
  assignedUserTouched: false,
  tagIds: [],
  tagsTouched: false,
});

function resolveInitialDraft(
  client: BoardClientItem,
  detail: Client360DetailBundle,
): DrawerSummaryDraft {
  const saved = useDrawerDraftStore.getState().getClientDraft(client.id)?.summary;
  return saved ? { ...buildBaseDraft(client, detail), ...saved } : buildBaseDraft(client, detail);
}

/** Pestaña 1 de Ficha 360: Resumen Tributario Peruano, Cartera y Datos Maestros (DOC-05 / UAT-12B). */
export function TabTaxSummary({
  bridge,
  client,
  detail,
  userRole,
  isContingencyOffline,
  onSaveSummary,
}: TabTaxSummaryProps) {
  const [editing, setEditing] = useState(() =>
    Boolean(useDrawerDraftStore.getState().getClientDraft(client.id)?.summary?.editing),
  );
  const [saving, setSaving] = useState(false);
  const [quickCopied, setQuickCopied] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [draft, setDraft] = useState<DrawerSummaryDraft>(() => resolveInitialDraft(client, detail));
  const draftRef = useRef(draft);
  draftRef.current = draft;
  const [tagsCatalog, setTagsCatalog] = useState<ClientTagDto[]>([]);
  const [assignableUsers, setAssignableUsers] = useState<AssignableUserItem[]>([]);

  const hasSavedDraft = useDrawerDraftStore((s) => Boolean(s.drafts[client.id]?.data.summary));
  const canEdit = userRole === 'SUPERADMIN' || userRole === 'OPERATIONAL_ADMIN';
  const canAssign = ROLE_CAPABILITIES[userRole].canAssignPortfolios;

  const loadEditLookups = useCallback(async () => {
    if (!bridge) return;
    const [tagsRes, usersRes] = await Promise.all([
      bridge.listTags?.().catch(() => []) ?? Promise.resolve([]),
      canAssign
        ? (bridge.listAssignableUsers?.().catch(() => []) ?? Promise.resolve([]))
        : Promise.resolve([]),
    ]);
    setTagsCatalog(tagsRes);
    setAssignableUsers(usersRes);
    setDraft((prev) => {
      if (prev.tagsTouched || prev.tagIds.length > 0 || client.tags.length === 0) return prev;
      const lower = new Set(client.tags.map((t) => t.toLowerCase()));
      const matchedIds = tagsRes.filter((t) => lower.has(t.name.toLowerCase())).map((t) => t.id);
      return matchedIds.length > 0 ? { ...prev, tagIds: matchedIds } : prev;
    });
  }, [bridge, canAssign, client.tags]);

  useEffect(() => {
    if (editing && canEdit) void loadEditLookups();
  }, [canEdit, editing, loadEditLookups]);

  const persistDraft = useCallback(
    (next: DrawerSummaryDraft) => {
      useDrawerDraftStore.getState().saveSectionDraft(client.id, 'summary', {
        ...next,
        editing: true,
      });
    },
    [client.id],
  );

  const toggleEditing = () => {
    setSaveError(null);
    if (!editing) {
      const fresh = resolveInitialDraft(client, detail);
      const next = { ...fresh, editing: true };
      draftRef.current = next;
      setDraft(next);
      persistDraft(next);
      setEditing(true);
    } else {
      useDrawerDraftStore.getState().clearSectionDraft(client.id, 'summary');
      const reset = buildBaseDraft(client, detail);
      draftRef.current = reset;
      setDraft(reset);
      setEditing(false);
    }
  };

  const handleDiscard = () => {
    setSaveError(null);
    useDrawerDraftStore.getState().clearSectionDraft(client.id, 'summary');
    const reset = buildBaseDraft(client, detail);
    draftRef.current = reset;
    setDraft(reset);
    setEditing(false);
  };

  const setField = <K extends keyof DrawerSummaryDraft>(key: K, val: DrawerSummaryDraft[K]) => {
    const next = { ...draftRef.current, [key]: val };
    draftRef.current = next;
    setDraft(next);
    persistDraft(next);
  };

  const handleToggleTag = (tagId: string) => {
    const prev = draftRef.current;
    const exists = prev.tagIds.includes(tagId);
    const tagIds = exists ? prev.tagIds.filter((id) => id !== tagId) : [...prev.tagIds, tagId];
    const next: DrawerSummaryDraft = { ...prev, tagIds, tagsTouched: true };
    draftRef.current = next;
    setDraft(next);
    persistDraft(next);
  };

  const handleCreateTag = async (name: string) => {
    if (!bridge?.createTag) return;
    const created = await bridge.createTag({ name });
    setTagsCatalog((prev) => (prev.some((t) => t.id === created.id) ? prev : [...prev, created]));
    const prev = draftRef.current;
    const tagIds = prev.tagIds.includes(created.id) ? prev.tagIds : [...prev.tagIds, created.id];
    const next: DrawerSummaryDraft = { ...prev, tagIds, tagsTouched: true };
    draftRef.current = next;
    setDraft(next);
    persistDraft(next);
  };

  const handleCopyQuickSummary = () => {
    const text = buildQuickSummaryClipboardText(client, detail);
    void navigator.clipboard?.writeText(text).catch(() => undefined);
    setQuickCopied(true);
    setTimeout(() => setQuickCopied(false), 1800);
    pushToast({
      tone: 'success',
      title: 'Ficha rápida copiada',
      description: client.razonSocial,
    });
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!canEdit || isContingencyOffline || saving) return;
    const built = buildValidatedSummaryPayload(draft, canAssign, tagsCatalog, assignableUsers);
    if ('error' in built) return setSaveError(built.error);
    setSaving(true);
    setSaveError(null);
    try {
      await onSaveSummary(built.patch, built.meta);
      useDrawerDraftStore.getState().clearSectionDraft(client.id, 'summary');
      setEditing(false);
    } catch (err) {
      setSaveError(formatUiErrorMessage(err, 'No se pudo actualizar la Ficha Tributaria.'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div data-testid="client-360-panel-summary" className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700">
            Atributos Tributarios
          </h3>
          {hasSavedDraft && (
            <span
              data-testid="summary-draft-badge"
              className="rounded-full border border-amber-300 bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-amber-900"
            >
              Borrador sin guardar
            </span>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            data-testid="summary-copy-quick-btn"
            onClick={handleCopyQuickSummary}
            className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            {quickCopied ? (
              <Check className="h-3 w-3 text-emerald-700" strokeWidth={1.75} />
            ) : (
              <Copy className="h-3 w-3 text-slate-600" strokeWidth={1.75} />
            )}
            <span>{quickCopied ? 'Ficha copiada' : 'Copiar Ficha Rápida'}</span>
          </button>
          {canEdit && (
            <button
              type="button"
              data-testid="client-edit-summary-btn"
              disabled={isContingencyOffline}
              title={
                isContingencyOffline
                  ? OFFLINE_READONLY_TOOLTIP
                  : 'Editar datos maestros de la ficha'
              }
              onClick={toggleEditing}
              className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2.5 py-1 text-xs font-semibold text-slate-800 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Pencil className="h-3 w-3" strokeWidth={1.75} />
              <span>{editing ? 'Cancelar Edición' : 'Editar Ficha'}</span>
            </button>
          )}
        </div>
      </div>

      {!editing ? (
        <TaxSummaryReadView client={client} detail={detail} />
      ) : (
        <TaxSummaryEditForm
          draft={draft}
          userRole={userRole}
          isContingencyOffline={isContingencyOffline}
          saving={saving}
          saveError={saveError}
          tagsCatalog={tagsCatalog}
          assignableUsers={assignableUsers}
          fallbackAssigneeName={client.assignedUserName}
          onChangeField={setField}
          onToggleTag={handleToggleTag}
          onCreateTag={bridge?.createTag ? handleCreateTag : undefined}
          onCancel={toggleEditing}
          onDiscard={handleDiscard}
          onSubmit={(e) => void handleSubmit(e)}
        />
      )}
    </div>
  );
}
