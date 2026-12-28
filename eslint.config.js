// Configuração de lint (item 4.1). Regra da primeira fase: código NOVO não acrescenta
// erros; o legado é medido, não reformatado (a formatação em massa fica para a etapa 6).
import js from '@eslint/js';
import globals from 'globals';
import prettier from 'eslint-config-prettier';
import svelte from 'eslint-plugin-svelte';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  {
    ignores: [
      'dist/', 'node_modules/', 'harness/', 'projetos/', 'examples/**/deck.ndjson', 'public/', 'vendor/',
      'experimentos/', 'mockups/', 'assets-originais/', 'homepage/', 'agent/', '.nuwell/',
      'test-fixtures/', 'src/lib/block-studio/equacao/graficos/engine.bundle.js', 'src/lib/block-studio/equacao/graficos/plotly.min.js', 'src/lib/blocos/codigo/execucao/vendor/',
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  ...svelte.configs['flat/recommended'],
  prettier,
  ...svelte.configs['flat/prettier'],
  {
    languageOptions: { globals: { ...globals.browser, ...globals.node } },
    rules: {
      '@typescript-eslint/no-explicit-any': 'warn',
      '@typescript-eslint/no-unused-vars': ['warn', { argsIgnorePattern: '^_', varsIgnorePattern: '^_', caughtErrorsIgnorePattern: '^_' }],
      'no-empty': ['warn', { allowEmptyCatch: true }],
    },
  },
  {
    files: ['**/*.svelte', '**/*.svelte.ts'],
    languageOptions: { parserOptions: { parser: tseslint.parser } },
  },
  { files: ['scripts/**', 'vite/**', '*.config.*'], rules: { '@typescript-eslint/no-require-imports': 'off' } },
);
