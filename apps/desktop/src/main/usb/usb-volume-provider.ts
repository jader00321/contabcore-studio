import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

export interface RemovableUsbVolume {
  mountPath: string;
  hardwareSerial: string;
  volumeSerial: string;
  hasHardwareSerial?: boolean;
  volumeLabel?: string;
  freeSpaceBytes?: number | null;
}

export interface UsbVolumeProvider {
  listMountedRemovableVolumes(): Promise<RemovableUsbVolume[]>;
}

const POWERSHELL_USB_SCRIPT = [
  "$ErrorActionPreference = 'SilentlyContinue'",
  '$items = @(Get-CimInstance -ClassName Win32_LogicalDisk -Filter "DriveType = 2" | ForEach-Object {',
  '  $disk = $_',
  '  $part = Get-CimAssociatedInstance -InputObject $disk -ResultClassName Win32_DiskPartition | Select-Object -First 1',
  '  $drive = if ($part) { Get-CimAssociatedInstance -InputObject $part -ResultClassName Win32_DiskDrive | Select-Object -First 1 } else { $null }',
  '  [PSCustomObject]@{ mountPath = ($disk.DeviceID + "\\"); volumeSerial = [string]$disk.VolumeSerialNumber; hardwareSerial = if ($drive) { [string]$drive.SerialNumber } else { "" }; pnpDeviceId = if ($drive) { [string]$drive.PNPDeviceID } else { "" }; volumeLabel = [string]$disk.VolumeName; freeSpaceBytes = if ($null -ne $disk.FreeSpace) { [int64]$disk.FreeSpace } else { $null } }',
  '})',
  '$items | ConvertTo-Json -Compress',
].join('; ');

export function normalizeFallbackUsbSerial(pnpDeviceId: string, volumeSerial: string): string {
  const cleanedPnp = pnpDeviceId
    .replace(/[^A-Za-z0-9_-]/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_|_$/g, '');
  if (cleanedPnp.length > 0) {
    return `PNP-${cleanedPnp.slice(-40)}`;
  }
  return `VOL-${volumeSerial}`;
}

export function mapRawUsbVolumeItems(parsed: unknown): RemovableUsbVolume[] {
  const list = Array.isArray(parsed) ? parsed : [parsed];
  return list
    .filter((item): item is Record<string, unknown> => typeof item === 'object' && item !== null)
    .map((item) => {
      const mountPath = String(item.mountPath ?? '').trim();
      const volumeSerial = String(item.volumeSerial ?? '').trim();
      const rawHardwareSerial = String(item.hardwareSerial ?? '').trim();
      const pnpDeviceId = String(item.pnpDeviceId ?? '').trim();
      const hasHardwareSerial = rawHardwareSerial.length > 0;
      const hardwareSerial = hasHardwareSerial
        ? rawHardwareSerial
        : volumeSerial.length > 0
          ? normalizeFallbackUsbSerial(pnpDeviceId, volumeSerial)
          : '';
      return {
        mountPath,
        hardwareSerial,
        volumeSerial,
        hasHardwareSerial,
        volumeLabel: typeof item.volumeLabel === 'string' ? item.volumeLabel.trim() : undefined,
        freeSpaceBytes: typeof item.freeSpaceBytes === 'number' ? item.freeSpaceBytes : null,
      };
    })
    .filter(
      (v) => v.mountPath.length > 0 && v.hardwareSerial.length > 0 && v.volumeSerial.length > 0,
    );
}

/** Proveedor Windows no privilegiado basado en CIM/PowerShell (Win32_LogicalDisk DriveType=2 + Win32_DiskDrive). */
export class WindowsUsbVolumeProvider implements UsbVolumeProvider {
  async listMountedRemovableVolumes(): Promise<RemovableUsbVolume[]> {
    if (process.platform !== 'win32') return [];
    try {
      const { stdout } = await execFileAsync(
        'powershell.exe',
        [
          '-NoProfile',
          '-NonInteractive',
          '-ExecutionPolicy',
          'Bypass',
          '-Command',
          POWERSHELL_USB_SCRIPT,
        ],
        { windowsHide: true, timeout: 4500 },
      );
      const raw = stdout.trim();
      if (!raw) return [];
      return mapRawUsbVolumeItems(JSON.parse(raw) as unknown);
    } catch {
      return [];
    }
  }
}
