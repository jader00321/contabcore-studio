import js from '@eslint/js';
import tseslint from 'typescript-eslint';

const EMOJI_PATTERN = /[\uD83C-\uDBFF][\uDC00-\uDFFF]|[\u2600-\u27BF]/;

const noRawEmojisRule = {
  meta: {
    type: 'problem',
    docs: {
      description: 'Prohibe caracteres emoji crudos en componentes UI (RNF-09, RN-17)',
    },
    schema: [],
    messages: {
      rawEmoji: 'Prohibido usar emojis crudos en UI; utilice iconos SVG de lucide-react.',
    },
  },
  create(context) {
    function inspectText(node, rawValue) {
      if (typeof rawValue === 'string' && EMOJI_PATTERN.test(rawValue)) {
        context.report({ node, messageId: 'rawEmoji' });
      }
    }

    return {
      Literal(node) {
        inspectText(node, node.value);
      },
      JSXText(node) {
        inspectText(node, node.value);
      },
      TemplateElement(node) {
        inspectText(node, node.value.raw);
        inspectText(node, node.value.cooked);
      },
    };
  },
};

const contabCorePlugin = {
  rules: {
    'no-raw-emojis': noRawEmojisRule,
  },
};

export default tseslint.config(
  {
    ignores: [
      '**/node_modules/**',
      '**/dist/**',
      '**/release/**',
      '**/out/**',
      '**/.vite/**',
      '**/coverage/**',
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ['**/*.{ts,tsx,js,mjs,cjs}'],
    languageOptions: {
      ecmaVersion: 2022,
      globals: {
        Buffer: 'readonly',
        URL: 'readonly',
        console: 'readonly',
        process: 'readonly',
      },
    },
    rules: {
      'max-lines': ['error', { max: 600, skipBlankLines: false, skipComments: false }],
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_' },
      ],
    },
  },
  {
    files: [
      '**/*Coordinator.{ts,tsx,js,mjs}',
      '**/index.{ts,tsx,js,mjs}',
      '**/*.routes.{ts,js,mjs}',
    ],
    rules: {
      'max-lines': ['error', { max: 550, skipBlankLines: false, skipComments: false }],
    },
  },
  {
    files: ['**/*.cjs'],
    languageOptions: {
      sourceType: 'commonjs',
      globals: {
        module: 'readonly',
        require: 'readonly',
        exports: 'readonly',
        __dirname: 'readonly',
        __filename: 'readonly',
        process: 'readonly',
        console: 'readonly',
      },
    },
    rules: {
      '@typescript-eslint/no-require-imports': 'off',
    },
  },
  {
    files: ['apps/desktop/src/renderer/**/*.{ts,tsx,js,jsx}'],
    languageOptions: {
      globals: {
        window: 'readonly',
        document: 'readonly',
        HTMLElement: 'readonly',
      },
    },
    plugins: {
      contabcore: contabCorePlugin,
    },
    rules: {
      'contabcore/no-raw-emojis': 'error',
    },
  },
);
