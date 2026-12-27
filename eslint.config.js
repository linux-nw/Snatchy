// CommonJS on purpose: package.json has "type": "commonjs", because the Electron main process
// and the sandboxed preload load these files with require.
const js = require('@eslint/js');
const globals = require('globals');
const tseslint = require('typescript-eslint');

module.exports = tseslint.config(
  {
    ignores: [
      'dist/',
      'release/',
      'build/',
      'vendor/',
      'frontend/generated/',
      'assets/lib/',
      'frontend/_ds_bundle.js',
      'docs/',
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  // Main process, preload, scripts and tests run in Node.
  { languageOptions: { globals: globals.node } },
  // CommonJS files may use require.
  { files: ['**/*.js'], rules: { '@typescript-eslint/no-require-imports': 'off' } },
  // The renderer is a browser page; React, ReactDOM and frontend/core come from script tags, not from imports.
  {
    files: ['frontend/**/*.js'],
    languageOptions: {
      globals: { ...globals.browser, React: 'readonly', ReactDOM: 'readonly' },
    },
  },
  {
    files: ['frontend/renderer.js'],
    languageOptions: {
      globals: {
        createSpeedMeter: 'readonly',
        speedUtilization: 'readonly',
        pickNextDownloads: 'readonly',
        parseLinkInput: 'readonly',
        formatDuration: 'readonly',
        pickNextScan: 'readonly',
        createEtaEstimator: 'readonly',
        roundEta: 'readonly',
        createBatches: 'readonly',
        parseFormatIds: 'readonly',
        partLabel: 'readonly',
      },
    },
  },
);
