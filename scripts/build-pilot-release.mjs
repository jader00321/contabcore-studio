import { spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';

function resolveElectronBuilderCli() {
  const pkgPath = createRequire(import.meta.url).resolve('electron-builder/package.json');
  /** @type {{ bin?: string | Record<string, string> }} */
  const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
  const rel =
    typeof pkg.bin === 'string' ? pkg.bin : (pkg.bin?.['electron-builder'] ?? 'out/cli/cli.js');
  return path.resolve(path.dirname(pkgPath), rel);
}

/**
 * Ejecuta un subproceso sincronico fallando rapido ante codigo distinto de cero.
 * @param {string} cmd
 * @param {string[]} args
 * @param {NodeJS.ProcessEnv} env
 */
function runStep(cmd, args, env) {
  const res = spawnSync(cmd, args, { env, stdio: 'inherit' });
  if (res.error) throw res.error;
  if (res.status !== 0) throw new Error(`Fallo (${String(res.status)}): ${cmd} ${args.join(' ')}`);
}

const sha256File = (/** @type {string} */ p) =>
  crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex');

/** Orquesta build dist:pilot, NSIS, verify-build-hygiene y restaura ABI Node en finally. */
function buildPilotRelease() {
  const rootDir = process.cwd();
  const releaseDir = path.join(rootDir, 'release');
  /** @type {NodeJS.ProcessEnv} */
  const env = { ...process.env, CONTABCORE_LICENSE_MODE: 'PILOT_OPEN' };
  const buildCmd = process.platform === 'win32' ? (process.env.ComSpec ?? 'cmd.exe') : 'npm';
  const buildArgs =
    process.platform === 'win32'
      ? ['/d', '/s', '/c', 'npm run build:desktop']
      : ['run', 'build:desktop'];
  const abiScript = path.join(rootDir, 'scripts', 'switch-sqlite-abi.mjs');
  const hygieneScript = path.join(rootDir, 'scripts', 'verify-build-hygiene.mjs');
  /** @type {unknown} */
  let failure = null;

  try {
    runStep(buildCmd, buildArgs, env);
    runStep(process.execPath, [abiScript, 'electron'], env);
    if (fs.existsSync(releaseDir)) fs.rmSync(releaseDir, { recursive: true, force: true });
    runStep(
      process.execPath,
      [
        resolveElectronBuilderCli(),
        '--config',
        'electron-builder.yml',
        '--win',
        'nsis',
        '--publish',
        'never',
      ],
      env,
    );
    runStep(process.execPath, [hygieneScript, '--require-unpacked'], env);

    const exe = fs
      .readdirSync(releaseDir)
      .find((n) => /^ContabCore-Studio-Pilot-Setup-.*\.exe$/i.test(n));
    const latestYml = path.join(releaseDir, 'latest.yml');
    if (!exe || !fs.existsSync(latestYml)) {
      throw new Error(`Faltan artefactos NSIS o latest.yml en ${releaseDir}`);
    }
    const exePath = path.join(releaseDir, exe);
    /** @type {Array<[string, string]>} */
    const artifacts = [
      ['EXE', exePath],
      ['LATEST_YML', latestYml],
    ];
    console.log(`DIST_PILOT_MODE=${env.CONTABCORE_LICENSE_MODE}`);
    for (const [tag, p] of artifacts) {
      console.log(`DIST_PILOT_${tag}=${p}`);
      console.log(`DIST_PILOT_${tag}_BYTES=${fs.statSync(p).size}`);
      console.log(`DIST_PILOT_${tag}_SHA256=${sha256File(p)}`);
    }
  } catch (err) {
    failure = err;
  } finally {
    try {
      runStep(process.execPath, [abiScript, 'node'], process.env);
    } catch (e) {
      console.error(`REBUILD_NODE_RESTORE_ERROR=${e instanceof Error ? e.message : String(e)}`);
      if (!failure) failure = e;
    }
  }

  if (failure) {
    console.error(
      `DIST_PILOT_FAILED=${failure instanceof Error ? failure.message : String(failure)}`,
    );
    return 1;
  }
  return 0;
}

process.exitCode = buildPilotRelease();
