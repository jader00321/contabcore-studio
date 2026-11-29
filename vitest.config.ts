import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

const sharedSrcDir = fileURLToPath(new URL('./packages/shared/src', import.meta.url)).replaceAll(
  '\\',
  '/',
);

export default defineConfig({
  resolve: {
    alias: [
      { find: /^@contabcore\/shared$/, replacement: `${sharedSrcDir}/index.ts` },
      { find: /^@contabcore\/shared\/tax$/, replacement: `${sharedSrcDir}/tax/constants.ts` },
      { find: /^@contabcore\/shared\/(.*)$/, replacement: `${sharedSrcDir}/$1.ts` },
    ],
  },
  test: {
    include: ['tests/**/*.test.ts', 'tests/**/*.test.tsx'],
    fileParallelism: false,
    environment: 'node',
    globals: false,
  },
});
