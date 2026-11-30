import crypto from 'node:crypto';
import { createRequire } from 'node:module';

export const DEFAULT_WIPE_DELAY_MS = 30_000;

export interface ClipboardAdapter {
  readText: () => string;
  writeText: (text: string) => void;
  clear: () => void;
}

/** Crea el adaptador nativo de portapapeles de Electron de forma perezosa en Main Process. */
export function createElectronClipboardAdapter(): ClipboardAdapter {
  let cached: ClipboardAdapter | null = null;
  const getClipboard = (): ClipboardAdapter => {
    if (cached) return cached;
    const loaded = createRequire(import.meta.url)('electron') as
      { clipboard?: ClipboardAdapter } | string;
    if (typeof loaded === 'string' || !loaded?.clipboard) {
      throw new Error('electron.clipboard no disponible fuera del Main Process.');
    }
    cached = loaded.clipboard;
    return cached;
  };
  return {
    readText: () => getClipboard().readText(),
    writeText: (text: string) => getClipboard().writeText(text),
    clear: () => getClipboard().clear(),
  };
}

function sha256Digest(value: string): Buffer {
  return crypto.createHash('sha256').update(value, 'utf8').digest();
}

function hashesMatch(expected: Buffer | null, currentText: string): boolean {
  if (!expected) return false;
  const current = sha256Digest(currentText);
  return expected.length === current.length && crypto.timingSafeEqual(expected, current);
}

/**
 * Guardia de autolimpieza del portapapeles (30 s): conserva solo SHA-256 en RAM y verifica coincidencia antes de vaciar.
 */
export class ClipboardGuard {
  private readonly adapter: ClipboardAdapter;
  private readonly defaultWipeDelayMs: number;
  private activeSecretHash: Buffer | null = null;
  private wipeTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(options?: { adapter?: ClipboardAdapter; defaultWipeDelayMs?: number }) {
    this.adapter = options?.adapter ?? createElectronClipboardAdapter();
    this.defaultWipeDelayMs = options?.defaultWipeDelayMs ?? DEFAULT_WIPE_DELAY_MS;
  }

  private clearTimer(): void {
    if (this.wipeTimer !== null) {
      clearTimeout(this.wipeTimer);
      this.wipeTimer = null;
    }
  }

  private wipeIfMatchesAndReset(): boolean {
    const expected = this.activeSecretHash;
    this.activeSecretHash = null;
    this.clearTimer();
    if (!expected) return false;

    const currentText = this.adapter.readText();
    if (hashesMatch(expected, currentText)) {
      this.adapter.clear();
      return true;
    }
    return false;
  }

  hasPendingSecret(): boolean {
    return this.activeSecretHash !== null;
  }

  /** Copia el secreto al portapapeles, retiene unicamente su SHA-256 y programa wipe exacto a 30 s. */
  copySecretWithAutoWipe(
    secretText: string,
    wipeDelayMs = this.defaultWipeDelayMs,
  ): { scheduledDelayMs: number } {
    if (secretText.length === 0) {
      throw new Error('No se permite copiar una credencial vacia.');
    }
    this.clearTimer();
    this.activeSecretHash = sha256Digest(secretText);
    this.adapter.writeText(secretText);

    const delay = Math.max(0, wipeDelayMs);
    this.wipeTimer = setTimeout(() => {
      this.wipeTimer = null;
      this.wipeIfMatchesAndReset();
    }, delay);

    return { scheduledDelayMs: delay };
  }

  /** Limpia inmediatamente el portapapeles solo si su contenido actual coincide con el secreto copiado. */
  wipeNowIfStillSecret(): boolean {
    return this.wipeIfMatchesAndReset();
  }

  /** Cancela temporizadores activos y descarta el hash en RAM al cerrar la aplicacion. */
  dispose(): void {
    this.clearTimer();
    this.activeSecretHash = null;
  }
}
