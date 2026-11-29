/** @type {import('dependency-cruiser').IConfiguration} */
module.exports = {
  forbidden: [
    {
      name: 'no-circular',
      severity: 'error',
      comment: 'Prohibido introducir dependencias circulares entre modulos (RNF-11).',
      from: {},
      to: {
        circular: true,
      },
    },
    {
      name: 'shared-no-desktop-import',
      severity: 'error',
      comment: 'La capa compartida DRY no puede importar codigo de apps/desktop ni de Electron.',
      from: {
        path: '^packages/shared',
      },
      to: {
        path: '^(apps/desktop|electron$)',
      },
    },
    {
      name: 'shared-no-node-fs',
      severity: 'error',
      comment: 'La capa compartida DRY es pura y no debe depender de Node FS ni Electron.',
      from: {
        path: '^packages/shared',
      },
      to: {
        dependencyTypes: ['core'],
        path: '^(node:)?(fs|fs/promises|child_process|electron)$',
      },
    },
    {
      name: 'renderer-no-server-or-main',
      severity: 'error',
      comment: 'El Renderer React no puede importar modulos privilegiados de main o server.',
      from: {
        path: '^apps/desktop/src/renderer',
      },
      to: {
        path: '^apps/desktop/src/(main|server)',
      },
    },
  ],
  options: {
    doNotFollow: {
      path: 'node_modules',
    },
    tsPreCompilationDeps: true,
    tsConfig: {
      fileName: 'tsconfig.json',
    },
    enhancedResolveOptions: {
      exportsFields: ['exports'],
      conditionNames: ['import', 'require', 'node', 'default'],
    },
  },
};
