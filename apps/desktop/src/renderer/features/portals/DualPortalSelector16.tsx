export interface DualPortalSelector16Props {
  value: 'RNP_OSCE' | 'SENCICO';
  disabled?: boolean;
  onChange: (choice: 'RNP_OSCE' | 'SENCICO') => void;
}

/** Selector segmentado dual RNP / OSCE | SENCICO para el acceso #16 (DOC-04 §3.2, DOC-05 §5.2). */
export function DualPortalSelector16({
  value,
  disabled = false,
  onChange,
}: DualPortalSelector16Props) {
  return (
    <div
      data-testid="portal-dual-16-toggle"
      role="group"
      aria-label="Selector dual RNP OSCE o SENCICO"
      className="grid grid-cols-2 gap-1 rounded-md border border-slate-300 bg-slate-100 p-0.5"
    >
      <button
        type="button"
        disabled={disabled}
        data-testid="portal-dual-16-rnp"
        aria-pressed={value === 'RNP_OSCE'}
        onClick={() => onChange('RNP_OSCE')}
        className={`rounded px-2 py-1 text-[11px] font-semibold transition-colors ${
          value === 'RNP_OSCE'
            ? 'bg-blue-800 text-white shadow-sm'
            : 'text-slate-700 hover:bg-white'
        }`}
      >
        RNP / OSCE
      </button>
      <button
        type="button"
        disabled={disabled}
        data-testid="portal-dual-16-sencico"
        aria-pressed={value === 'SENCICO'}
        onClick={() => onChange('SENCICO')}
        className={`rounded px-2 py-1 text-[11px] font-semibold transition-colors ${
          value === 'SENCICO' ? 'bg-teal-700 text-white shadow-sm' : 'text-slate-700 hover:bg-white'
        }`}
      >
        SENCICO
      </button>
    </div>
  );
}
