import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig, externalizeDepsPlugin } from 'electron-vite';

const desktopDir = path.dirname(fileURLToPath(import.meta.url));
const sharedSrcDir = path.resolve(desktopDir, '../../packages/shared/src');

const bakedLicenseMode =
  process.env.CONTABCORE_LICENSE_MODE?.trim().toUpperCase() === 'COMMERCIAL_SIGNED'
    ? 'COMMERCIAL_SIGNED'
    : 'PILOT_OPEN';
const bakedVendorPublicKeyPem =
  bakedLicenseMode === 'COMMERCIAL_SIGNED'
    ? (process.env.CONTABCORE_VENDOR_PUBLIC_KEY_PEM?.trim() ?? '')
    : '';

if (/PRIVATE KEY/i.test(bakedVendorPublicKeyPem)) {
  throw new Error('FORBIDDEN_PRIVATE_KEY_INPUT: prohibido hornear llaves privadas en el bundle.');
}

function copyMainAssetsPlugin() {
  return {
    name: 'contabcore-copy-main-assets',
    closeBundle() {
      const srcDir = path.resolve(desktopDir, 'src/server/db/migrations');
      const dstDir = path.resolve(desktopDir, 'out/main/migrations');
      if (fs.existsSync(srcDir)) {
        fs.mkdirSync(dstDir, { recursive: true });
        for (const entry of fs.readdirSync(srcDir, { withFileTypes: true })) {
          if (entry.isFile() && entry.name.endsWith('.sql')) {
            fs.copyFileSync(path.join(srcDir, entry.name), path.join(dstDir, entry.name));
          }
        }
      }
      const iconSrc = path.resolve(desktopDir, '../../build/icon.png');
      const iconDst = path.resolve(desktopDir, 'out/main/icon.png');
      if (fs.existsSync(iconSrc)) {
        fs.mkdirSync(path.dirname(iconDst), { recursive: true });
        fs.copyFileSync(iconSrc, iconDst);
      }
    },
  };
}

export default defineConfig({
  main: {
    define: {
      __CONTABCORE_LICENSE_MODE__: JSON.stringify(bakedLicenseMode),
      __CONTABCORE_VENDOR_PUBLIC_KEY_PEM__: JSON.stringify(bakedVendorPublicKeyPem),
    },
    plugins: [
      externalizeDepsPlugin({ exclude: ['@contabcore/shared', 'zod'] }),
      copyMainAssetsPlugin(),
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
