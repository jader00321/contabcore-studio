import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

export interface RemovableUsbVolume {
  mountPath: string;
  hardwareSerial: string;
  volumeSerial: string;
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
  '  [PSCustomObject]@{ mountPath = ($disk.DeviceID + "\\"); volumeSerial = [string]$disk.VolumeSerialNumber; hardwareSerial = if ($drive) { [string]$drive.SerialNumber } else { "" }; volumeLabel = [string]$disk.VolumeName; freeSpaceBytes = if ($null -ne $disk.FreeSpace) { [int64]$disk.FreeSpace } else { $null } }',
  '})',
  '$items | ConvertTo-Json -Compress',
].join('; ');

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
      const parsed = JSON.parse(raw) as unknown;
      const list = Array.isArray(parsed) ? parsed : [parsed];
      return list
        .filter(
          (item): item is Record<string, unknown> => typeof item === 'object' && item !== null,
        )
        .map((item) => ({
          mountPath: String(item.mountPath ?? '').trim(),
          hardwareSerial: String(item.hardwareSerial ?? '').trim(),
          volumeSerial: String(item.volumeSerial ?? '').trim(),
          volumeLabel: typeof item.volumeLabel === 'string' ? item.volumeLabel.trim() : undefined,
          freeSpaceBytes: typeof item.freeSpaceBytes === 'number' ? item.freeSpaceBytes : null,
        }))
        .filter(
          (v) => v.mountPath.length > 0 && v.hardwareSerial.length > 0 && v.volumeSerial.length > 0,
        );
    } catch {
      return [];
    }
  }
}
