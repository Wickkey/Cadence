import js from '@eslint/js'
import globals from 'globals'
import reactHooks from 'eslint-plugin-react-hooks'
import reactRefresh from 'eslint-plugin-react-refresh'
import tseslint from 'typescript-eslint'

// Architecture rules: which package may import which. See docs/ARCHITECTURE.md.
//
//   music, dsp  ←  audio-engine, analysis, stem-separation, chords, lyrics  ←  react  ←  apps/*
//     ↑                                                             │
//     └──────────────  ui (React components, data-driven)  ←────────┘
const REACT = ['react', 'react-dom', 'react/*']
const ENGINES = [
  '@cadence/audio-engine',
  '@cadence/analysis',
  '@cadence/stem-separation',
  '@cadence/chords',
  '@cadence/lyrics',
]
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
    ['packages/music/**', 'packages/dsp/**'],
    [...REACT, '@cadence/*'],
    '@cadence/music and @cadence/dsp are the dependency-free base: no React, no other packages.',
  ),
  boundary(
    ['packages/audio-engine/**'],
    [...REACT, ...BINDINGS, ...APPS, ...ENGINES.filter((e) => e !== '@cadence/audio-engine')],
    'Engines are framework-free and independent: they may only use @cadence/music and @cadence/dsp.',
  ),
  boundary(
    ['packages/analysis/**'],
    [...REACT, ...BINDINGS, ...APPS, ...ENGINES.filter((e) => e !== '@cadence/analysis')],
    'Engines are framework-free and independent: they may only use @cadence/music and @cadence/dsp.',
  ),
  ...['stem-separation', 'chords', 'lyrics'].map((name) =>
    boundary(
      [`packages/${name}/**`],
      [...REACT, ...BINDINGS, ...APPS, ...ENGINES.filter((e) => e !== `@cadence/${name}`)],
      'Engines are framework-free and independent: they may only use @cadence/music and @cadence/dsp.',
    ),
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
