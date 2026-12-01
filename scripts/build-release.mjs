import { spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const run = (
  /** @type {string} */ cmd,
  /** @type {string[]} */ args,
  /** @type {NodeJS.ProcessEnv} */ env,
) => {
  const res = spawnSync(cmd, args, { env, stdio: 'inherit' });
  if (res.error) throw res.error;
  if (res.status !== 0) throw new Error(`Fallo (${String(res.status)}): ${cmd} ${args.join(' ')}`);
};

const sha256 = (/** @type {string} */ p) =>
  crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex');

function resolveBuilderCli() {
  const pkgPath = createRequire(import.meta.url).resolve('electron-builder/package.json');
  const pkg = /** @type {{ bin?: string | Record<string, string> }} */ (
    JSON.parse(fs.readFileSync(pkgPath, 'utf8'))
  );
  return path.resolve(
    path.dirname(pkgPath),
    typeof pkg.bin === 'string' ? pkg.bin : (pkg.bin?.['electron-builder'] ?? 'out/cli/cli.js'),
  );
}

/**
 * Valida y resuelve el SPKI publico Ed25519 para compilaciones COMMERCIAL_SIGNED sin guardar privadas en disco.
 * @param {NodeJS.ProcessEnv} sourceEnv
 * @param {{ strictVendorKey?: boolean }} [options]
 * @returns {{ publicKeyPem: string; ephemeral: boolean }}
 */
export function resolveCommercialPublicKeyForBuild(sourceEnv, options = {}) {
  const keyPath = sourceEnv.CONTABCORE_VENDOR_PUBLIC_KEY_PATH?.trim();
  const keyPemEnv = sourceEnv.CONTABCORE_VENDOR_PUBLIC_KEY_PEM?.trim();
  const candidatePem = keyPath
    ? (() => {
        if (!fs.existsSync(keyPath)) {
          throw new Error(`CONTABCORE_VENDOR_PUBLIC_KEY_PATH no encontrado: ${keyPath}`);
        }
        return fs.readFileSync(keyPath, 'utf8').trim();
      })()
    : keyPemEnv;

  if (candidatePem && candidatePem.length > 0) {
    if (/PRIVATE KEY/i.test(candidatePem)) {
      throw new Error(
        'FORBIDDEN_PRIVATE_KEY_INPUT: se recibio una llave privada como clave de proveedor.',
      );
    }
    const pubObj = crypto.createPublicKey({ key: candidatePem, format: 'pem' });
    if (pubObj.type !== 'public' || pubObj.asymmetricKeyType !== 'ed25519') {
      throw new Error('INVALID_VENDOR_PUBLIC_KEY: se requiere SPKI Ed25519 valido.');
    }
    return {
      publicKeyPem: pubObj.export({ type: 'spki', format: 'pem' }).toString().trim(),
      ephemeral: false,
    };
  }

  if (options.strictVendorKey) {
    throw new Error(
      'MISSING_VENDOR_PUBLIC_KEY: --strict-vendor-key requiere CONTABCORE_VENDOR_PUBLIC_KEY_PATH o CONTABCORE_VENDOR_PUBLIC_KEY_PEM.',
    );
  }

  const pair = crypto.generateKeyPairSync('ed25519');
  const publicKeyPem = pair.publicKey.export({ type: 'spki', format: 'pem' }).toString().trim();
  /** @type {crypto.KeyObject | null} */
  let ephemeralPriv = pair.privateKey;
  ephemeralPriv = null;
  void ephemeralPriv;
  return { publicKeyPem, ephemeral: true };
}

function smokeUnpacked(
  /** @type {string} */ dir,
  /** @type {NodeJS.ProcessEnv} */ baseEnv,
  /** @type {string} */ tag,
  /** @type {'PILOT_OPEN' | 'COMMERCIAL_SIGNED'} */ expectedMode,
) {
  const exe = fs
    .readdirSync(dir)
    .find((n) => n.toLowerCase().endsWith('.exe') && !n.toLowerCase().includes('uninstall'));
  if (!exe) throw new Error(`No existe binario desempaquetado en ${dir}`);
  /** @type {NodeJS.ProcessEnv} */
  const env = { ...baseEnv, CONTABCORE_SMOKE_EXIT: '1' };
  delete env.ELECTRON_RUN_AS_NODE;
  delete env.CONTABCORE_LICENSE_MODE;
  delete env.CONTABCORE_VENDOR_PUBLIC_KEY_PEM;
  delete env.CONTABCORE_VENDOR_PUBLIC_KEY_PATH;

  const t0 = Date.now();
  const res = spawnSync(path.join(dir, exe), [], {
    cwd: dir,
    env,
    timeout: 15_000,
    encoding: 'utf8',
  });
  if (res.error) throw res.error;
  if (res.status !== 0)
    throw new Error(`Fallo smoke ${exe} (${String(res.status)}): ${res.stderr ?? ''}`);
  const outText = res.stdout ?? '';
  if (outText.trim()) process.stdout.write(`${outText.trim()}\n`);
  const modeMatch = /LICENSE_MODE_ACTIVE=(PILOT_OPEN|COMMERCIAL_SIGNED)/.exec(outText);
  if (!modeMatch || modeMatch[1] !== expectedMode) {
    throw new Error(
      `Modo horneado inesperado sin env vars: esperado=${expectedMode}, obtenido=${modeMatch?.[1] ?? 'NINGUNO'}`,
    );
  }
  console.log(`${tag}_UNPACKED_SMOKE_OK ELAPSED_MS=${Date.now() - t0}`);
}

/**
 * Orquesta compilacion dual NSIS (pilot vs commercial), verify-build-hygiene, smoke binario y restauracion Node ABI.
 * @param {'pilot' | 'commercial'} profile
 * @param {{ strictVendorKey?: boolean }} [options]
 */
export function runReleaseBuild(profile, options = {}) {
  const root = process.cwd();
  const isComm = profile === 'commercial';
  const mode = isComm ? 'COMMERCIAL_SIGNED' : 'PILOT_OPEN';
  const tag = isComm ? 'DIST_COMMERCIAL' : 'DIST_PILOT';
  const outRel = isComm ? 'release/commercial' : 'release';
  const outDir = path.resolve(root, outRel);
  const unpacked = path.join(outDir, 'win-unpacked');
  /** @type {NodeJS.ProcessEnv} */
  const env = { ...process.env, CONTABCORE_LICENSE_MODE: mode };
  delete env.CONTABCORE_VENDOR_PUBLIC_KEY_PEM;

  if (isComm) {
    const resolved = resolveCommercialPublicKeyForBuild(process.env, {
      strictVendorKey: Boolean(options.strictVendorKey),
    });
    env.CONTABCORE_VENDOR_PUBLIC_KEY_PEM = resolved.publicKeyPem;
    if (resolved.ephemeral) {
      console.log('COMMERCIAL_DEV_EPHEMERAL_SPKI=True');
    } else {
      const spkiHash = crypto
        .createHash('sha256')
        .update(resolved.publicKeyPem, 'utf8')
        .digest('hex');
      console.log(`COMMERCIAL_VENDOR_SPKI_SHA256=${spkiHash}`);
    }
  }

  const buildCmd = process.platform === 'win32' ? (process.env.ComSpec ?? 'cmd.exe') : 'npm';
  const buildArgs =
    process.platform === 'win32'
      ? ['/d', '/s', '/c', 'npm run build:desktop']
      : ['run', 'build:desktop'];
  const abiScript = path.join(root, 'scripts', 'switch-sqlite-abi.mjs');
  const hygieneScript = path.join(root, 'scripts', 'verify-build-hygiene.mjs');
  const overrides = isComm
    ? [
        `-c.directories.output=${outRel}`,
        '-c.win.artifactName=ContabCore-Studio-Commercial-Setup-${version}.exe',
        '-c.nsis.artifactName=ContabCore-Studio-Commercial-Setup-${version}.exe',
      ]
    : [];
  /** @type {unknown} */
  let failure = null;

  try {
    run(buildCmd, buildArgs, env);
    const mainBundlePath = path.join(root, 'apps', 'desktop', 'out', 'main', 'index.js');
    console.log(
      `${tag}_MAIN_BUNDLE_BYTES=${fs.statSync(mainBundlePath).size}\n${tag}_MAIN_BUNDLE_SHA256=${sha256(mainBundlePath)}`,
    );
    run(process.execPath, [abiScript, 'electron'], env);
    if (fs.existsSync(outDir)) {
      for (const name of fs.readdirSync(outDir)) {
        if (isComm || name !== 'commercial')
          fs.rmSync(path.join(outDir, name), { recursive: true, force: true });
      }
    }
    run(
      process.execPath,
      [
        resolveBuilderCli(),
        '--config',
        'electron-builder.yml',
        '--win',
        'nsis',
        '--publish',
        'never',
        ...overrides,
      ],
      env,
    );
    run(
      process.execPath,
      [
        hygieneScript,
        '--require-unpacked',
        '--unpacked-dir',
        unpacked,
        '--expected-license-mode',
        mode,
      ],
      env,
    );
    smokeUnpacked(unpacked, process.env, tag, mode);

    const pat = isComm
      ? /^ContabCore-Studio-Commercial-Setup-.*\.exe$/i
      : /^ContabCore-Studio-Pilot-Setup-.*\.exe$/i;
    const exe = fs.readdirSync(outDir).find((n) => pat.test(n));
    const yml = path.join(outDir, 'latest.yml');
    if (!exe || !fs.existsSync(yml))
      throw new Error(`Faltan artefactos NSIS o latest.yml en ${outDir}`);
    console.log(`${tag}_MODE=${mode}`);
    for (const [k, p] of [
      ['EXE', path.join(outDir, exe)],
      ['LATEST_YML', yml],
    ]) {
      if (p)
        console.log(
          `${tag}_${k}=${p}\n${tag}_${k}_BYTES=${fs.statSync(p).size}\n${tag}_${k}_SHA256=${sha256(p)}`,
        );
    }
  } catch (err) {
    failure = err;
  } finally {
    try {
      run(process.execPath, [abiScript, 'node'], process.env);
    } catch (e) {
      console.error(`REBUILD_NODE_RESTORE_ERROR=${e instanceof Error ? e.message : String(e)}`);
      if (!failure) failure = e;
    }
  }

  if (failure)
    console.error(`${tag}_FAILED=${failure instanceof Error ? failure.message : String(failure)}`);
  return failure ? 1 : 0;
}

if (
  typeof process.argv[1] === 'string' &&
  pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url
) {
  const argv = process.argv.slice(2);
  const i = argv.indexOf('--profile');
  const v =
    (i >= 0 ? argv[i + 1] : undefined) ?? argv.find((a) => a.startsWith('--profile='))?.slice(10);
  const strictVendorKey = argv.includes('--strict-vendor-key');
  if (v !== 'pilot' && v !== 'commercial') throw new Error('Uso: --profile <pilot|commercial>');
  try {
    process.exitCode = runReleaseBuild(v, { strictVendorKey });
  } catch (err) {
    console.error(err instanceof Error ? err.message : String(err));
    process.exitCode = 1;
  }
}
