/**
 * Precompiles frontend/renderer.js (JSX) to frontend/generated/renderer.js.
 * Replaces the former Babel standalone, which was loaded from a CDN at runtime.
 * Called automatically by npm start, dist, dist:portable and pack.
 */
const esbuild = require('esbuild');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const outDir = path.join(root, 'frontend', 'generated');
const source = fs.readFileSync(path.join(root, 'frontend', 'renderer.js'), 'utf8');

const result = esbuild.transformSync(source, {
  loader: 'jsx',
  target: 'chrome120',
  sourcefile: 'renderer.js',
});

fs.mkdirSync(outDir, { recursive: true });
fs.writeFileSync(path.join(outDir, 'renderer.js'), result.code);
process.stdout.write(
  `renderer.js -> frontend/generated/renderer.js (${result.code.length} characters)\n`,
);
