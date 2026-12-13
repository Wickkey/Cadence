import js from '@eslint/js'
import globals from 'globals'
import reactHooks from 'eslint-plugin-react-hooks'
import reactRefresh from 'eslint-plugin-react-refresh'
import tseslint from 'typescript-eslint'

// Architecture rules: which package may import which. See docs/ARCHITECTURE.md.
//
//   music  ←  audio-engine, analysis, stem-separation  ←  react  ←  apps/*
//     ↑                                                             │
//     └──────────────  ui (React components, data-driven)  ←────────┘
const REACT = ['react', 'react-dom', 'react/*']
const ENGINES = ['@cadence/audio-engine', '@cadence/analysis', '@cadence/stem-separation']
const BINDINGS = ['@cadence/react', '@cadence/ui']
const APPS = ['@cadence/web']

/** Forbids the given packages, plus relative imports out of the package. */
function boundary(files, forbidden, message) {
  return {
    files,
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            { group: forbidden, message },
            // Sources sit at most two folders deep (src/, src/<module>/), so
            // `../../` from either reaches outside the package's src.
            { group: ['../../**'], message: 'Import other packages by name (@cadence/…), not by path.' },
          ],
        },
      ],
    },
  }
}

export default tseslint.config(
  { ignores: ['**/dist', '**/public/ort'] },
  {
    extends: [js.configs.recommended, ...tseslint.configs.recommended],
    files: ['**/*.{ts,tsx}'],
    languageOptions: {
      ecmaVersion: 2022,
      globals: { ...globals.browser, ...globals.worker },
    },
    plugins: {
      'react-hooks': reactHooks,
      'react-refresh': reactRefresh,
    },
    rules: {
      ...reactHooks.configs.recommended.rules,
      'react-refresh/only-export-components': ['warn', { allowConstantExport: true }],
    },
  },
  boundary(
    ['packages/music/**'],
    [...REACT, '@cadence/*'],
    '@cadence/music is the dependency-free base: no React, no other packages.',
  ),
  boundary(
    ['packages/audio-engine/**'],
    [...REACT, ...BINDINGS, ...APPS, '@cadence/analysis', '@cadence/stem-separation'],
    'Engines are framework-free and independent: they may only use @cadence/music.',
  ),
  boundary(
    ['packages/analysis/**'],
    [...REACT, ...BINDINGS, ...APPS, '@cadence/audio-engine', '@cadence/stem-separation'],
    'Engines are framework-free and independent: they may only use @cadence/music.',
  ),
  boundary(
    ['packages/stem-separation/**'],
    [...REACT, ...BINDINGS, ...APPS, '@cadence/audio-engine', '@cadence/analysis'],
    'Engines are framework-free and independent: they may only use @cadence/music.',
  ),
  boundary(
    ['packages/react/**'],
    ['@cadence/ui', ...APPS],
    '@cadence/react binds engines to React; it renders nothing and knows no app.',
  ),
  boundary(
    ['packages/ui/**'],
    [...ENGINES, '@cadence/react', ...APPS],
    '@cadence/ui is data-driven: components take props, never engines or hooks.',
  ),
  {
    // Node scripts (model preparation).
    files: ['**/scripts/**/*.mjs'],
    languageOptions: { globals: globals.node },
  },
)
