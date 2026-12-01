import { runReleaseBuild } from './build-release.mjs';

process.exitCode = runReleaseBuild('pilot');
