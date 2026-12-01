import { isBrandAccentWcagCompliant } from '@contabcore/shared';

type RgbTuple = readonly [number, number, number];

function parseHexRgb(hex: string): RgbTuple | null {
  const trimmed = hex.trim();
  if (!/^#[0-9A-Fa-f]{6}$/.test(trimmed)) return null;
  return [
    Number.parseInt(trimmed.slice(1, 3), 16),
    Number.parseInt(trimmed.slice(3, 5), 16),
    Number.parseInt(trimmed.slice(5, 7), 16),
  ];
}

function toHexChannel(value: number): string {
  return Math.max(0, Math.min(255, Math.round(value)))
    .toString(16)
    .padStart(2, '0');
}

function mixRgbToHex(base: RgbTuple, target: RgbTuple, baseWeight: number): string {
  const targetWeight = 1 - baseWeight;
  return `#${toHexChannel(base[0] * baseWeight + target[0] * targetWeight)}${toHexChannel(
    base[1] * baseWeight + target[1] * targetWeight,
  )}${toHexChannel(base[2] * baseWeight + target[2] * targetWeight)}`;
}

/** Valida WCAG >= 4.5:1 y actualiza los 7 tokens CSS --cc-brand-* en :root. */
export function applyBrandAccentTheme(hex: string): boolean {
  const trimmed = hex.trim();
  if (!isBrandAccentWcagCompliant(trimmed, '#FFFFFF')) {
    return false;
  }
  if (typeof document === 'undefined') {
    return true;
  }
  const rgb = parseHexRgb(trimmed);
  if (!rgb) {
    return false;
  }
  const style = document.documentElement.style;
  style.setProperty('--cc-brand-primary', trimmed);
  style.setProperty('--cc-brand-primary-hover', mixRgbToHex(rgb, [0, 0, 0], 0.86));
  style.setProperty('--cc-brand-soft', mixRgbToHex(rgb, [255, 255, 255], 0.1));
  style.setProperty('--cc-brand-soft-hover', mixRgbToHex(rgb, [255, 255, 255], 0.16));
  style.setProperty('--cc-brand-border', mixRgbToHex(rgb, [255, 255, 255], 0.32));
  style.setProperty('--cc-brand-text', mixRgbToHex(rgb, [0, 0, 0], 0.82));
  style.setProperty('--cc-brand-ring', `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, 0.45)`);
  return true;
}
