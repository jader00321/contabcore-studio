import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { wrapVmkWithRecoveryKey, type WrappedVmkRecoveryPayload } from './recovery-key';

export function saveVmkRecoveryWrapFile(keysDir: string, vmk: Buffer, recoveryKey: string): void {
  const wrap = wrapVmkWithRecoveryKey(vmk, recoveryKey);
  fs.mkdirSync(keysDir, { recursive: true });
  const target = path.join(keysDir, 'vmk_recovery_wrap.json');
  const tmp = `${target}.${crypto.randomUUID()}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(wrap, null, 2), 'utf8');
  fs.renameSync(tmp, target);
}

export function ensureVmkRecoveryWrapFile(keysDir: string, vmk: Buffer, recoveryKey: string): void {
  if (!fs.existsSync(path.join(keysDir, 'vmk_recovery_wrap.json'))) {
    saveVmkRecoveryWrapFile(keysDir, vmk, recoveryKey);
  }
}

export function readVmkRecoveryWrapFile(keysDir: string): WrappedVmkRecoveryPayload | null {
  const p = path.join(keysDir, 'vmk_recovery_wrap.json');
  if (!fs.existsSync(p)) return null;
  try {
    return JSON.parse(fs.readFileSync(p, 'utf8')) as WrappedVmkRecoveryPayload;
  } catch {
    return null;
  }
}
