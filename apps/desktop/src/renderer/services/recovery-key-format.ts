/** Normaliza pegados y escritura a 16 bloques hexadecimales de 4 caracteres (256 bits). */
export function formatRecoveryKeyInput(raw: string): string {
  const cleaned = raw.replace(/[^0-9A-Fa-f]/g, '').toUpperCase();
  return (cleaned.slice(0, 64).match(/.{1,4}/g) ?? []).join('-');
}

export const RECOVERY_KEY_PLACEHOLDER_16 = Array.from({ length: 16 }, () => 'XXXX').join('-');
