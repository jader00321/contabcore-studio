import fs from 'node:fs';
import path from 'node:path';
import type { IpcMain, IpcMainInvokeEvent } from 'electron';
import { afterEach, describe, expect, it } from 'vitest';
import {
  IPC_CHANNELS,
  parseLatestYml,
  type DetectedUsbDriveDto,
  type ReadImagePreviewIpcResult,
  type SelectFileIpcResult,
  type StageLanUpdateArtifactResult,
} from '@contabcore/shared';
import { registerSystemFilesUsbIpcHandlers } from '../../apps/desktop/src/main/ipc/system-files-usb-ipc';
import { mapRawUsbVolumeItems } from '../../apps/desktop/src/main/usb/usb-volume-provider';
import { verifyFileSha512 } from '../../apps/desktop/src/server/crypto/file-digest';
import { createTempWorkspace } from '../helpers/temp-workspace';

function createIpcTestHarness() {
  const handlers = new Map<string, (evt: IpcMainInvokeEvent, ...args: unknown[]) => unknown>();
  const ipcMain: Pick<IpcMain, 'handle'> = {
    handle: (ch, fn) => {
      handlers.set(ch, fn as (evt: IpcMainInvokeEvent, ...args: unknown[]) => unknown);
    },
  };
  const invoke = async <T = unknown>(ch: string, payload?: unknown): Promise<T> => {
    const fn = handlers.get(ch);
    if (!fn) throw new Error(`Canal no registrado: ${ch}`);
    return (await fn({} as IpcMainInvokeEvent, payload)) as T;
  };
  return { ipcMain, invoke };
}

describe('UAT-05A System Files, Logo Data URL, USB Auto-Detect & LAN Update Staging IPCs', () => {
  const cleanups: Array<() => void> = [];
  afterEach(() => {
    while (cleanups.length > 0) cleanups.pop()!();
  });

  it('valida PNG/SVG sanitizado, bloquea previews arbitrarios y lee logo autorizado en sesion/BD', async () => {
    const ws = createTempWorkspace('cc-uat05a-img-');
    cleanups.push(() => ws.cleanup());

    const validPng = ws.resolvePath('estudio-logo.png');
    fs.writeFileSync(validPng, Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2]));
    const spoofedPng = ws.resolvePath('spoof.png');
    fs.writeFileSync(spoofedPng, Buffer.from('not-a-png-header', 'utf8'));
    const dirtySvg = ws.resolvePath('logo.svg');
    fs.writeFileSync(
      dirtySvg,
      '<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"><script>evil()</script><foreignObject><div/></foreignObject><a href="javascript:x()"><circle r="5"/></a></svg>',
      'utf8',
    );
    const savedLogo = ws.resolvePath('persisted-brand.png');
    fs.writeFileSync(savedLogo, Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 9]));
    const unauthPng = ws.resolvePath('secret-other.png');
    fs.writeFileSync(unauthPng, Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 7]));

    let nextPath = validPng;
    const { ipcMain, invoke } = createIpcTestHarness();
    registerSystemFilesUsbIpcHandlers({
      ipcMain,
      getAuthorizedLogoPath: () => savedLogo,
      selectFileDialog: async () => ({ canceled: false, filePath: nextPath }),
    });

    const pngRes = await invoke<SelectFileIpcResult>(IPC_CHANNELS.SYSTEM_SELECT_FILE, {
      mode: 'IMAGE_DATA_URL',
    });
    expect(pngRes.canceled).toBe(false);
    expect(pngRes.filePath).toBe(path.resolve(validPng));
    expect(pngRes.dataUrl?.startsWith('data:image/png;base64,')).toBe(true);

    nextPath = spoofedPng;
    const spoofRes = await invoke<SelectFileIpcResult>(IPC_CHANNELS.SYSTEM_SELECT_FILE, {
      mode: 'IMAGE_DATA_URL',
    });
    expect(spoofRes.dataUrl).toBeUndefined();
    expect(spoofRes.error).toContain('cabecera binaria');

    nextPath = dirtySvg;
    const svgRes = await invoke<SelectFileIpcResult>(IPC_CHANNELS.SYSTEM_SELECT_FILE, {
      mode: 'IMAGE_DATA_URL',
    });
    expect(svgRes.dataUrl?.startsWith('data:image/svg+xml;base64,')).toBe(true);
    const decodedSvg = Buffer.from(svgRes.dataUrl!.split(',')[1]!, 'base64').toString('utf8');
    expect(decodedSvg).not.toMatch(/<script|<foreignObject|onload|javascript:/i);

    const blocked = await invoke<ReadImagePreviewIpcResult>(
      IPC_CHANNELS.SYSTEM_READ_IMAGE_PREVIEW,
      {
        filePath: unauthPng,
      },
    );
    expect(blocked.ok).toBe(false);
    expect(blocked.dataUrl).toBeNull();

    const allowedSession = await invoke<ReadImagePreviewIpcResult>(
      IPC_CHANNELS.SYSTEM_READ_IMAGE_PREVIEW,
      { filePath: validPng },
    );
    expect(allowedSession.ok).toBe(true);

    const allowedPersisted = await invoke<ReadImagePreviewIpcResult>(
      IPC_CHANNELS.SYSTEM_READ_IMAGE_PREVIEW,
      { filePath: savedLogo },
    );
    expect(allowedPersisted.ok).toBe(true);
    expect(allowedPersisted.dataUrl?.startsWith('data:image/png;base64,')).toBe(true);
  });

  it('selecciona PATH_ONLY (.ccbak) / UTF8_TEXT, calcula SHA-512 en streaming y ejecuta staging LAN atomico', async () => {
    const ws = createTempWorkspace('cc-uat05a-upd-');
    cleanups.push(() => ws.cleanup());

    const ccbakFile = ws.resolvePath('respaldo.ccbak');
    fs.writeFileSync(ccbakFile, Buffer.from('binary-ccbak-payload'));
    const portalsJson = ws.resolvePath('portals.config.json');
    fs.writeFileSync(portalsJson, '{"configVersion":"v2026.12.01","portals":[]}', 'utf8');

    const srcDir = ws.resolvePath('release-src');
    const updatesDir = ws.resolvePath('updates-stage');
    fs.mkdirSync(srcDir, { recursive: true });
    const exePath = path.join(srcDir, 'ContabCore-Studio-Pilot-Setup-0.2.5.exe');
    fs.writeFileSync(exePath, Buffer.from('MZ-installer-stream-payload-v025', 'utf8'));

    let nextPath = ccbakFile;
    let nodeRole: 'SERVER_MAIN' | 'CLIENT_LAN' = 'CLIENT_LAN';
    const { ipcMain, invoke } = createIpcTestHarness();
    registerSystemFilesUsbIpcHandlers({
      ipcMain,
      getNodeRole: () => nodeRole,
      getUpdatesDir: () => updatesDir,
      selectFileDialog: async () => ({ canceled: false, filePath: nextPath }),
    });

    const ccbakRes = await invoke<SelectFileIpcResult>(IPC_CHANNELS.SYSTEM_SELECT_FILE, {
      mode: 'PATH_ONLY',
    });
    expect(ccbakRes).toMatchObject({
      filePath: path.resolve(ccbakFile),
      fileName: 'respaldo.ccbak',
    });
    expect(ccbakRes.textContent).toBeUndefined();

    nextPath = portalsJson;
    const jsonRes = await invoke<SelectFileIpcResult>(IPC_CHANNELS.SYSTEM_SELECT_FILE, {
      mode: 'UTF8_TEXT',
    });
    expect(jsonRes.textContent).toContain('v2026.12.01');

    nextPath = exePath;
    const exeRes = await invoke<SelectFileIpcResult>(IPC_CHANNELS.SYSTEM_SELECT_FILE, {
      mode: 'UPDATE_ARTIFACT',
    });
    expect(exeRes.detectedVersion).toBe('0.2.5');
    expect(exeRes.installerFileName).toBe('ContabCore-Studio-Pilot-Setup-0.2.5.exe');
    expect(exeRes.sha512Base64).toMatch(/^[A-Za-z0-9+/]{86}==$/);

    const deniedRole = await invoke<StageLanUpdateArtifactResult>(
      IPC_CHANNELS.UPDATES_STAGE_LAN_ARTIFACT,
      { version: '0.2.5', sourcePath: exePath, sha512: exeRes.sha512Base64! },
    );
    expect(deniedRole.ok).toBe(false);

    nodeRole = 'SERVER_MAIN';
    const staged = await invoke<StageLanUpdateArtifactResult>(
      IPC_CHANNELS.UPDATES_STAGE_LAN_ARTIFACT,
      { version: '0.2.5', sourcePath: exePath, sha512: exeRes.sha512Base64! },
    );
    expect(staged.ok).toBe(true);
    expect(fs.existsSync(staged.stagedInstallerPath!)).toBe(true);
    expect(fs.existsSync(staged.stagedManifestPath!)).toBe(true);

    const parsedYml = parseLatestYml(fs.readFileSync(staged.stagedManifestPath!, 'utf8'));
    expect(parsedYml.version).toBe('0.2.5');
    expect(parsedYml.path).toBe('ContabCore-Studio-Pilot-Setup-0.2.5.exe');
    expect(await verifyFileSha512(staged.stagedInstallerPath!, parsedYml.sha512)).toBe(true);

    nextPath = staged.stagedManifestPath!;
    const ymlInspect = await invoke<SelectFileIpcResult>(IPC_CHANNELS.SYSTEM_SELECT_FILE, {
      mode: 'UPDATE_ARTIFACT',
    });
    expect(ymlInspect.detectedVersion).toBe('0.2.5');
    expect(ymlInspect.sha512Base64).toBe(parsedYml.sha512);
    expect(ymlInspect.resolvedInstallerPath).toBe(staged.stagedInstallerPath);
  });

  it('lista USBs via SYSTEM_LIST_USB_DRIVES y aplica respaldo deterministico cuando SerialNumber viene vacio', async () => {
    const mapped = mapRawUsbVolumeItems([
      {
        mountPath: 'E:\\',
        volumeSerial: 'A1B2-C3D4',
        hardwareSerial: 'KINGSTON-HW-01',
        pnpDeviceId: 'USBSTOR\\DISK\\001',
        volumeLabel: 'ESTUDIO_USB',
        freeSpaceBytes: 15_000_000_000,
      },
      {
        mountPath: 'F:\\',
        volumeSerial: '9988-7766',
        hardwareSerial: '',
        pnpDeviceId: 'USBSTOR\\DISK\\GENERIC_9988',
        volumeLabel: '',
        freeSpaceBytes: 4_000_000_000,
      },
    ]);
    expect(mapped[0]!.hasHardwareSerial).toBe(true);
    expect(mapped[0]!.hardwareSerial).toBe('KINGSTON-HW-01');
    expect(mapped[1]!.hasHardwareSerial).toBe(false);
    expect(mapped[1]!.hardwareSerial).toMatch(/^PNP-/);

    const { ipcMain, invoke } = createIpcTestHarness();
    registerSystemFilesUsbIpcHandlers({
      ipcMain,
      usbProvider: { listMountedRemovableVolumes: async () => mapped },
    });
    const list = await invoke<DetectedUsbDriveDto[]>(IPC_CHANNELS.SYSTEM_LIST_USB_DRIVES);
    expect(list).toHaveLength(2);
    expect(list[0]).toMatchObject({
      mountPath: 'E:\\',
      hasHardwareSerial: true,
      suggestedLabel: 'ESTUDIO_USB (E:)',
    });
    expect(list[1]).toMatchObject({
      mountPath: 'F:\\',
      hasHardwareSerial: false,
      volumeLabel: 'USB',
      suggestedLabel: 'USB (F:)',
    });
  });
});
