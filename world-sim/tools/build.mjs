// Bundles src/ into one self-contained HTML file: dist/living-world.html
//   node tools/build.mjs          build once
//   node tools/build.mjs --watch  rebuild on change
import * as esbuild from 'esbuild';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const outDir = path.join(root, 'dist');
fs.mkdirSync(outDir, { recursive: true });

async function build() {
  const t0 = Date.now();
  const res = await esbuild.build({
    entryPoints: [path.join(root, 'src/main.js')],
    bundle: true,
    format: 'iife',
    target: ['es2020'],
    minify: true,
    legalComments: 'none',
    write: false,
    sourcemap: false,
  });
  const js = res.outputFiles[0].text;
  const css = (await esbuild.transform(fs.readFileSync(path.join(root, 'src/styles.css'), 'utf8'), { loader: 'css', minify: true })).code;
  let html = fs.readFileSync(path.join(root, 'src/index.html'), 'utf8');
  // functions as replacers so "$" sequences in the code are left alone
  html = html.replace('/*__CSS__*/', () => css).replace('/*__JS__*/', () => js.replace(/<\/script/gi, '<\\/script'));
  const out = path.join(outDir, 'living-world.html');
  fs.writeFileSync(out, html);
  // claude.ai artifact variant: content only, the host adds the document skeleton
  const head = html.slice(html.indexOf('<head>') + 6, html.indexOf('</head>')).replace(/<meta charset="utf-8">\s*/, '').replace(/<meta name="viewport"[^>]*>\s*/, '');
  const body = html.slice(html.indexOf('<body>') + 6, html.lastIndexOf('</body>'));
  const thumb = '<link rel="artifact-thumbnail" href="thumb.jpg">\n';
  fs.writeFileSync(path.join(outDir, 'artifact.html'), head.trim().replace('</title>', '</title>\n' + thumb.trim()) + '\n' + body.trim() + '\n');
  console.log(`built ${path.relative(root, out)} (${(html.length / 1024).toFixed(0)} KB) in ${Date.now() - t0}ms`);
}

await build();
if (process.argv.includes('--watch')) {
  let timer = null;
  fs.watch(path.join(root, 'src'), { recursive: true }, () => {
    clearTimeout(timer);
    timer = setTimeout(() => build().catch((e) => console.error(e.message)), 150);
  });
  console.log('watching src/ …');
}
