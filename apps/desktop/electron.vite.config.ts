import path from 'node:path';
import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig, externalizeDepsPlugin } from 'electron-vite';

const desktopDir = path.dirname(fileURLToPath(import.meta.url));
const sharedSrcDir = path.resolve(desktopDir, '../../packages/shared/src');

export default defineConfig({
  main: {
    plugins: [externalizeDepsPlugin({ exclude: ['@contabcore/shared', 'zod'] })],
    resolve: {
      alias: {
        '@contabcore/shared': sharedSrcDir,
      },
    },
    build: {
      rollupOptions: {
        input: {
          index: path.resolve(desktopDir, 'src/main/index.ts'),
        },
      },
    },
  },
  preload: {
    plugins: [externalizeDepsPlugin({ exclude: ['@contabcore/shared', 'zod'] })],
    resolve: {
      alias: {
        '@contabcore/shared': sharedSrcDir,
      },
    },
    build: {
      rollupOptions: {
        input: {
          'preload-app': path.resolve(desktopDir, 'src/preload/preload-app.ts'),
          'preload-portal': path.resolve(desktopDir, 'src/preload/preload-portal.ts'),
        },
      },
    },
  },
  renderer: {
    root: path.resolve(desktopDir, 'src/renderer'),
    plugins: [react(), tailwindcss()],
    resolve: {
      alias: {
        '@contabcore/shared': sharedSrcDir,
      },
    },
    build: {
      rollupOptions: {
        input: {
          index: path.resolve(desktopDir, 'src/renderer/index.html'),
        },
      },
    },
  },
});
