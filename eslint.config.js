import { defineConfig, globalIgnores } from 'eslint/config';
import js from '@eslint/js';
import globals from 'globals';
import tseslint from 'typescript-eslint';
import reactHooks from 'eslint-plugin-react-hooks';
import reactRefresh from 'eslint-plugin-react-refresh';

// CI fails on errors only. Rules set to 'warn' below flag patterns that already exist in the code base
// and are not bugs today; they stay visible in `npm run lint` so they can be paid down file by file.
export default defineConfig(
  globalIgnores(['dist', 'dev-dist', 'coverage', 'playwright-report', 'test-results', 'public', 'mcp/dist', 'mcp/node_modules']),
  {
    files: ['**/*.{js,ts,tsx}'],
    extends: [js.configs.recommended, tseslint.configs.recommended],
    languageOptions: { ecmaVersion: 2022 },
    rules: {
      // tsc (noUnusedLocals) checks this too; a leading underscore marks a value left out on purpose
      '@typescript-eslint/no-unused-vars': ['error', {
        argsIgnorePattern: '^_', varsIgnorePattern: '^_', caughtErrorsIgnorePattern: '^_', destructuredArrayIgnorePattern: '^_', ignoreRestSiblings: true,
      }],
      // ~80 existing uses, most in the math engine (mathjs / nerdamer nodes have loose types); warn until typed
      '@typescript-eslint/no-explicit-any': 'warn',
    },
  },
  {
    // the app
    files: ['src/**/*.{ts,tsx}'],
    extends: [reactHooks.configs.flat.recommended],
    plugins: { 'react-refresh': reactRefresh },
    languageOptions: { globals: globals.browser },
    rules: {
      // rules-of-hooks stays an error (from the preset). exhaustive-deps is a warning in the preset.
      // The rules below come from the React Compiler's checks. The app does not use the compiler, and the code
      // they flag is valid React 18 (refs read during render, setState in an effect, Date.now in render);
      // warn so new code can follow them without a large refactor now.
      'react-hooks/refs': 'warn',
      'react-hooks/set-state-in-effect': 'warn',
      'react-hooks/purity': 'warn',
      'react-hooks/use-memo': 'warn',
      'react-hooks/immutability': 'warn',
      'react-refresh/only-export-components': ['warn', { allowConstantExport: true }],
    },
  },
  {
    // published series coefficients, kept with every printed digit so they can be checked against the source
    files: ['src/math/distributions.ts'],
    rules: { 'no-loss-of-precision': 'off' },
  },
  {
    // Playwright specs (Node, with page.evaluate callbacks that run in the browser) and tool configs
    files: ['e2e/**/*.ts', '*.config.{js,ts}'],
    languageOptions: { globals: { ...globals.node, ...globals.browser } },
    rules: {
      // `(window as any).__matharium` is how the specs reach the dev-only store
      '@typescript-eslint/no-explicit-any': 'off',
    },
  },
  {
    // the team helper (scripts/team.js): Node only
    files: ['scripts/**/*.js'],
    languageOptions: { globals: globals.node },
  },
  {
    // the MCP server (mcp/): Node only
    files: ['mcp/**/*.{js,mjs,ts}'],
    languageOptions: { globals: globals.node },
  },
);
