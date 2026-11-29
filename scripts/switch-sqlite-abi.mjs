import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';

/**
 * Resuelve el binario CLI de prebuild-install desde el paquete better-sqlite3.
 * @param {string} sqliteDir
 * @returns {string}
 */
function resolvePrebuildInstallCli(sqliteDir) {
  const sqliteRequire = createRequire(path.join(sqliteDir, 'package.json'));
  const prebuildPkgPath = sqliteRequire.resolve('prebuild-install/package.json');
  const prebuildDir = path.dirname(prebuildPkgPath);
  const pkgRaw = fs.readFileSync(prebuildPkgPath, 'utf8');
  /** @type {{ bin?: string | Record<string, string> }} */
  const pkgJson = JSON.parse(pkgRaw);
  const binRel =
    typeof pkgJson.bin === 'string' ? pkgJson.bin : (pkgJson.bin?.['prebuild-install'] ?? 'bin.js');
  return path.resolve(prebuildDir, binRel);
}

/**
 * Cambia de forma determinista el binario precompilado win32-x64 de better-sqlite3
 * entre los ABI de Node.js y Electron sin invocar node-gyp.
 * @returns {number}
 */
function main() {
  const runtime = process.argv[2];
  if (runtime !== 'node' && runtime !== 'electron') {
    console.error('Uso: node scripts/switch-sqlite-abi.mjs <node|electron>');
    return 1;
  }

  const rootDir = process.cwd();
  const desktopPkgPath = path.join(rootDir, 'apps', 'desktop', 'package.json');
  const desktopRequire = createRequire(desktopPkgPath);

  const sqlitePkgPath = desktopRequire.resolve('better-sqlite3/package.json');
  const sqliteDir = path.dirname(sqlitePkgPath);
  const prebuildCli = resolvePrebuildInstallCli(sqliteDir);

  let targetVersion = process.versions.node;
  if (runtime === 'electron') {
    const electronPkgPath = desktopRequire.resolve('electron/package.json');
    const electronPkgRaw = fs.readFileSync(electronPkgPath, 'utf8');
    /** @type {{ version: string }} */
    const electronPkg = JSON.parse(electronPkgRaw);
    targetVersion = electronPkg.version;
  }

  const args = [
    prebuildCli,
    `--runtime=${runtime}`,
    `--target=${targetVersion}`,
    '--arch=x64',
    '--platform=win32',
    '--force',
  ];

  console.log(`SWITCH_SQLITE_ABI runtime=${runtime} target=${targetVersion} cwd=${sqliteDir}`);
  const result = spawnSync(process.execPath, args, {
    cwd: sqliteDir,
    stdio: 'inherit',
  });

  if (result.error) {
    console.error(`SWITCH_SQLITE_ABI_ERROR=${result.error.message}`);
    return 1;
  }
  if (result.status !== 0) {
    console.error(`SWITCH_SQLITE_ABI_EXIT=${String(result.status)}`);
    return result.status ?? 1;
  }

  console.log(`SWITCH_SQLITE_ABI_OK runtime=${runtime} target=${targetVersion}`);
  return 0;
}

process.exitCode = main();
