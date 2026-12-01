import fs from 'node:fs';
import path from 'node:path';
import { Menu, nativeImage, type BrowserWindow } from 'electron';
import { IPC_CHANNELS } from '@contabcore/shared/contracts/ipc';
import {
  mapBeforeInputShortcut,
  type BeforeInputKeySpec,
  type PushShortcutName,
} from './portal-policy';

/** Resuelve el icono nativo de ventana desde out/main/icon.png o build/icon.png. */
export function resolveMainWindowIcon(appRoot: string): Electron.NativeImage | undefined {
  const candidates = [
    path.join(appRoot, 'out', 'main', 'icon.png'),
    path.resolve(appRoot, '..', '..', 'build', 'icon.png'),
  ];
  for (const iconPath of candidates) {
    if (!fs.existsSync(iconPath)) continue;
    const img = nativeImage.createFromPath(iconPath);
    if (!img.isEmpty()) return img;
  }
  return undefined;
}

/** Determina si la combinacion de teclas debe bloquearse en ventana de produccion empaquetada. */
export function isBlockedProdInput(input: BeforeInputKeySpec, isPackaged: boolean): boolean {
  if (!isPackaged) {
    return false;
  }
  if (input.type && input.type !== 'keyDown') {
    return false;
  }
  const key = input.key.toUpperCase();
  const mod = Boolean(input.control || input.meta);
  if (key === 'F12' || key === 'F5') {
    return true;
  }
  if (mod && input.shift && key === 'I') {
    return true;
  }
  if (input.meta && input.alt && key === 'I') {
    return true;
  }
  if (mod && !input.shift && !input.alt && key === 'R') {
    return true;
  }
  return false;
}

/** Oculta menu nativo, bloquea DevTools/recarga en produccion y despacha atajos operativos. */
export function applyMainWindowHardening(
  win: BrowserWindow,
  options: {
    isPackaged: boolean;
    isSmokeMode: boolean;
    onShortcut?: (shortcut: PushShortcutName) => void;
  },
): void {
  if (options.isSmokeMode) {
    return;
  }
  Menu.setApplicationMenu(null);
  win.setMenuBarVisibility(false);

  win.webContents.on('before-input-event', (event, input) => {
    if (isBlockedProdInput(input, options.isPackaged)) {
      event.preventDefault();
      return;
    }
    const shortcut = mapBeforeInputShortcut(input);
    if (!shortcut || shortcut === 'CLOSE_OVERLAY') {
      return;
    }
    event.preventDefault();
    if (options.onShortcut) {
      options.onShortcut(shortcut);
    } else if (!win.isDestroyed()) {
      win.webContents.send(IPC_CHANNELS.EVENT_PUSH, {
        type: 'shortcut:triggered',
        shortcut,
      });
    }
  });
}
