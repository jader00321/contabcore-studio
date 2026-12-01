import { useEffect } from 'react';
import { AlertTriangle, CheckCircle2, Palette } from 'lucide-react';
import {
  calculateWcagContrastRatio,
  CERTIFIED_BRAND_ACCENT_PALETTE,
  isBrandAccentWcagCompliant,
} from '@contabcore/shared';

export interface BrandAccentSelectorProps {
  value: string;
  onChange: (nextHex: string) => void;
  disabled?: boolean;
  hydrated?: boolean;
}

/**
 * Selector de color de acento Marca Blanca con validacion WCAG >= 4.5:1 en vivo sobre --cc-brand-primary.
 */
export function BrandAccentSelector({
  value,
  onChange,
  disabled = false,
  hydrated = true,
}: BrandAccentSelectorProps) {
  const validHex = /^#[0-9A-Fa-f]{6}$/.test(value.trim());
  const ratio = validHex ? calculateWcagContrastRatio(value, '#FFFFFF') : 0;
  const compliant = validHex && isBrandAccentWcagCompliant(value, '#FFFFFF');
  const normalized = value.trim().toUpperCase();

  useEffect(() => {
    if (hydrated && compliant && typeof document !== 'undefined') {
      document.documentElement.style.setProperty('--cc-brand-primary', value.trim());
    }
  }, [compliant, hydrated, value]);

  const applyColor = (nextHex: string) => {
    if (isBrandAccentWcagCompliant(nextHex, '#FFFFFF') && typeof document !== 'undefined') {
      document.documentElement.style.setProperty('--cc-brand-primary', nextHex.trim());
    }
    onChange(nextHex);
  };

  return (
    <div data-testid="brand-accent-selector" className="mt-3 space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700">
          <Palette className="h-3.5 w-3.5 text-slate-600" strokeWidth={1.75} />
          Color de Acento Marca Blanca (WCAG AA sobre blanco)
        </span>
        <span
          data-testid="brand-accent-contrast-badge"
          className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-mono text-[11px] font-semibold ${
            compliant ? 'bg-emerald-100 text-emerald-900' : 'bg-red-100 text-red-900'
          }`}
        >
          {compliant ? (
            <CheckCircle2 className="h-3 w-3" strokeWidth={2} />
          ) : (
            <AlertTriangle className="h-3 w-3" strokeWidth={2} />
          )}
          {ratio.toFixed(2)}:1
        </span>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {CERTIFIED_BRAND_ACCENT_PALETTE.map((preset) => {
          const isSelected = normalized === preset.hex.toUpperCase();
          return (
            <button
              key={preset.hex}
              type="button"
              disabled={disabled}
              data-testid={`brand-accent-preset-${preset.hex.slice(1).toLowerCase()}`}
              onClick={() => applyColor(preset.hex)}
              className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-[11px] font-medium disabled:cursor-not-allowed disabled:opacity-50 ${
                isSelected
                  ? 'border-slate-900 bg-slate-100 ring-1 ring-slate-900'
                  : 'border-slate-300 bg-white hover:bg-slate-50'
              }`}
            >
              <span className="h-3 w-3 rounded-full" style={{ backgroundColor: preset.hex }} />
              <span>{preset.label}</span>
              <span className="font-mono text-[10px] text-slate-500">{preset.hex}</span>
            </button>
          );
        })}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700">
          Hexadecimal personalizado:
          <input
            type="text"
            data-testid="brand-accent-hex-input"
            value={value}
            maxLength={7}
            disabled={disabled}
            placeholder="#1D4ED8"
            onChange={(e) => applyColor(e.target.value)}
            className="tabular-fiscal w-28 rounded-md border border-slate-300 px-2.5 py-1 font-mono text-xs uppercase"
          />
        </label>
        <span
          className="inline-block h-5 w-8 rounded border border-slate-300"
          style={{ backgroundColor: /^#[0-9A-Fa-f]{6}$/.test(value) ? value : '#1E40AF' }}
        />
      </div>

      {!compliant && (
        <div
          role="alert"
          data-testid="brand-accent-wcag-error"
          className="flex items-center gap-2 rounded-lg border border-red-300 bg-red-50 px-3 py-2 text-xs font-medium text-red-800"
        >
          <AlertTriangle className="h-4 w-4 shrink-0" strokeWidth={2} />
          Contraste insuficiente (&lt; 4.5:1 WCAG AA) — ratio actual {ratio.toFixed(2)}:1.
        </div>
      )}
    </div>
  );
}
