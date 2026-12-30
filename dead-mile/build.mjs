// Bundles everything into one file, dist/index.html, that opens with a double-click.
import { build } from 'esbuild';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
const out = await build({ entryPoints: ['src/main.js'], bundle: true, minify: true, format: 'esm', write: false, legalComments: 'inline', charset: 'utf8' });
const js = out.outputFiles[0].text.replaceAll('</script', '<\\/script');
mkdirSync('dist', { recursive: true });
writeFileSync('dist/index.html', readFileSync('src/index.html', 'utf8').replace('/*BUNDLE*/', () => js));
console.log(`dist/index.html ${(js.length / 1024).toFixed(0)} KB`);
