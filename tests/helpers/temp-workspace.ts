import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export interface TempWorkspaceHandle {
  readonly rootDir: string;
  resolvePath: (...segments: string[]) => string;
  writeFile: (relPath: string, content: string | Buffer) => string;
  cleanup: () => void;
}

/**
 * Crea un directorio temporal aislado dentro de os.tmpdir() con limpieza idempotente (RNF-14).
 */
export function createTempWorkspace(prefix = 'contabcore-test-'): TempWorkspaceHandle {
  const safePrefix = prefix.endsWith('-') ? prefix : `${prefix}-`;
  const rootDir = fs.mkdtempSync(path.join(os.tmpdir(), safePrefix));
  let cleaned = false;

  return {
    rootDir,
    resolvePath(...segments: string[]): string {
      return path.join(rootDir, ...segments);
    },
    writeFile(relPath: string, content: string | Buffer): string {
      const target = path.join(rootDir, relPath);
      fs.mkdirSync(path.dirname(target), { recursive: true });
      if (Buffer.isBuffer(content)) {
        fs.writeFileSync(target, content);
      } else {
        fs.writeFileSync(target, content, 'utf8');
      }
      return target;
    },
    cleanup(): void {
      if (cleaned) {
        return;
      }
      if (fs.existsSync(rootDir)) {
        fs.rmSync(rootDir, { recursive: true, force: true });
      }
      cleaned = true;
    },
  };
}
