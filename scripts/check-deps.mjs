import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

const CANDIDATE_DIRS = ['packages', 'apps', 'scripts', 'tools', 'tests'];
const SOURCE_EXTENSIONS = new Set(['.ts', '.tsx', '.js', '.mjs', '.cjs']);

/**
 * Verifica si un directorio contiene al menos un archivo fuente analizable.
 * @param {string} dirPath
 * @returns {boolean}
 */
function hasSourceFiles(dirPath) {
  const entries = fs.readdirSync(dirPath, { withFileTypes: true });
  for (const entry of entries) {
    if (entry.isDirectory()) {
      if (entry.name !== 'node_modules' && hasSourceFiles(path.join(dirPath, entry.name))) {
        return true;
      }
      continue;
    }
    if (entry.isFile() && SOURCE_EXTENSIONS.has(path.extname(entry.name).toLowerCase())) {
      return true;
    }
  }
  return false;
}

/**
 * Ejecuta dependency-cruiser sobre los directorios activos del monorepo.
 * @param {string} rootDir
 * @returns {number}
 */
export function runDependencyCheck(rootDir) {
  const activeTargets = CANDIDATE_DIRS.filter((dirName) => {
    const absPath = path.join(rootDir, dirName);
    return fs.existsSync(absPath) && fs.statSync(absPath).isDirectory() && hasSourceFiles(absPath);
  });

  if (activeTargets.length === 0) {
    console.log('DEPCRUISE_TARGETS=0');
    console.log('DEPCRUISE_RESULT=PASS');
    return 0;
  }

  const depcruiseBin = path.join(
    rootDir,
    'node_modules',
    'dependency-cruiser',
    'bin',
    'dependency-cruise.mjs',
  );
  const configPath = path.join(rootDir, 'dependency-cruiser.cjs');

  console.log(`DEPCRUISE_TARGETS=${activeTargets.join(',')}`);
  const result = spawnSync(
    process.execPath,
    [depcruiseBin, '--config', configPath, ...activeTargets],
    {
      cwd: rootDir,
      stdio: 'inherit',
    },
  );

  if (result.error) {
    console.error(result.error.message);
    return 1;
  }
  return result.status ?? 1;
}

const isDirectExecution =
  typeof process.argv[1] === 'string' &&
  pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url;

if (isDirectExecution) {
  process.exitCode = runDependencyCheck(process.cwd());
}
