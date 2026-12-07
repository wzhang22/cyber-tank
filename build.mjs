// Bundles src/main.js (+ three.js) into one self-contained HTML file.
//   node build.mjs          -> dist/cyber-tank.html
//   node build.mjs --dev    -> unminified
import { build } from 'esbuild';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.dirname(fileURLToPath(import.meta.url));
const dev = process.argv.includes('--dev');
const result = await build({
  entryPoints: [path.join(root, 'src/main.js')],
  bundle: true, format: 'iife', minify: !dev, write: false, target: ['es2020'], legalComments: 'none', logLevel: 'warning',
});
const js = result.outputFiles[0].text.replace(/<\/script/gi, '<\\/script');
const tpl = readFileSync(path.join(root, 'src/template.html'), 'utf8');
if (!tpl.includes('/*__BUNDLE__*/')) throw new Error('template is missing the bundle marker');
const html = tpl.replace('/*__BUNDLE__*/', () => js);
mkdirSync(path.join(root, 'dist'), { recursive: true });
writeFileSync(path.join(root, 'dist/cyber-tank.html'), html);
console.log(`built dist/cyber-tank.html  ${(js.length / 1024).toFixed(0)} KB of script${dev ? ' (dev)' : ''}`);
