import { spawn } from 'node:child_process';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { clearTimeout, setTimeout } from 'node:timers';

const SMOKE_TIMEOUT_MS = 15_000;
const MAX_BOOT_MS = 3_000;

/**
 * Ejecuta la ventana Electron compilada en modo headless smoke-exit y valida
 * arranque rapido (< 3 s) y carga nativa de better-sqlite3 bajo el ABI de Electron.
 * @returns {Promise<number>}
 */
async function runDesktopSmoke() {
  const rootDir = process.cwd();
  const desktopDir = path.join(rootDir, 'apps', 'desktop');
  const mainBundlePath = path.join(desktopDir, 'out', 'main', 'index.js');

  if (!fs.existsSync(mainBundlePath)) {
    console.error(`SMOKE_ERROR=Bundle compilado no encontrado en ${mainBundlePath}`);
    return 1;
  }

  const desktopRequire = createRequire(path.join(desktopDir, 'package.json'));
  /** @type {string} */
  const electronBinary = desktopRequire('electron');

  return new Promise((resolve) => {
    let stdoutText = '';
    let stderrText = '';
    let settled = false;

    /** @type {NodeJS.ProcessEnv} */
    const childEnv = {
      ...process.env,
      CONTABCORE_SMOKE_EXIT: '1',
    };
    delete childEnv.ELECTRON_RUN_AS_NODE;

    const child = spawn(electronBinary, [desktopDir], {
      cwd: desktopDir,
      env: childEnv,
      stdio: ['ignore', 'pipe', 'pipe'],
    });

    const timer = setTimeout(() => {
      if (settled) {
        return;
      }
      settled = true;
      child.kill();
      console.error(`SMOKE_ERROR=Timeout superado (${SMOKE_TIMEOUT_MS} ms)`);
      resolve(1);
    }, SMOKE_TIMEOUT_MS);

    child.stdout.on('data', (chunk) => {
      const text = chunk.toString('utf8');
      stdoutText += text;
      process.stdout.write(text);
    });

    child.stderr.on('data', (chunk) => {
      const text = chunk.toString('utf8');
      stderrText += text;
      process.stderr.write(text);
    });

    child.on('error', (err) => {
      if (settled) {
        return;
      }
      settled = true;
      clearTimeout(timer);
      console.error(`SMOKE_ERROR=${err.message}`);
      resolve(1);
    });

    child.on('close', (code) => {
      if (settled) {
        return;
      }
      settled = true;
      clearTimeout(timer);

      if (code !== 0) {
        console.error(`SMOKE_EXIT_CODE=${String(code)}`);
        if (stderrText.trim().length > 0) {
          console.error(`SMOKE_STDERR_SUMMARY=${stderrText.trim()}`);
        }
        resolve(1);
        return;
      }

      const hasSqliteOk = /SQLITE_ELECTRON_ABI=OK/.test(stdoutText);
      const bootMatch = /SMOKE_BOOT_OK ELAPSED_MS=(\d+)/.exec(stdoutText);
      if (!hasSqliteOk || !bootMatch) {
        console.error('SMOKE_ERROR=Faltan marcadores obligatorios de arranque o SQLite ABI.');
        resolve(1);
        return;
      }

      const elapsedMs = Number(bootMatch[1]);
      if (!Number.isFinite(elapsedMs) || elapsedMs >= MAX_BOOT_MS) {
        console.error(`SMOKE_ERROR=Arranque lento (${elapsedMs} ms >= ${MAX_BOOT_MS} ms).`);
        resolve(1);
        return;
      }

      resolve(0);
    });
  });
}

const exitCode = await runDesktopSmoke();
process.exitCode = exitCode;
