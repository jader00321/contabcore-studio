import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig, externalizeDepsPlugin } from 'electron-vite';

const desktopDir = path.dirname(fileURLToPath(import.meta.url));
const sharedSrcDir = path.resolve(desktopDir, '../../packages/shared/src');

function copyMigrationsPlugin() {
  return {
    name: 'contabcore-copy-migrations',
    closeBundle() {
      const srcDir = path.resolve(desktopDir, 'src/server/db/migrations');
      const dstDir = path.resolve(desktopDir, 'out/main/migrations');
      if (!fs.existsSync(srcDir)) return;
      fs.mkdirSync(dstDir, { recursive: true });
      for (const entry of fs.readdirSync(srcDir, { withFileTypes: true })) {
        if (entry.isFile() && entry.name.endsWith('.sql')) {
          fs.copyFileSync(path.join(srcDir, entry.name), path.join(dstDir, entry.name));
        }
      }
    },
  };
}

export default defineConfig({
  main: {
    plugins: [
      externalizeDepsPlugin({ exclude: ['@contabcore/shared', 'zod'] }),
      copyMigrationsPlugin(),
    ],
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
