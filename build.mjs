// Gera a versão publicada do Bloco: um único bloco.min.js e um style.min.css.
// Uso: node build.mjs <pasta-de-saída>   (precisa do esbuild: npm i esbuild)
import { transform } from 'esbuild';
import { readFile, writeFile, mkdir, copyFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const SRC = join(dirname(fileURLToPath(import.meta.url)), 'src');
const OUT = process.argv[2] || 'dist';
// mesma ordem em que o app sempre carregou os arquivos
const ORDER = ['core.js', 'icons.js', 'editor.js', 'formula.js', 'props.js', 'views.js', 'extras.js', 'more.js', 'notion.js', 'notionapi.js', 'notionhtml.js', 'io.js', 'hosted.js', 'app.js'];

await mkdir(OUT, { recursive: true });
const js = (await Promise.all(ORDER.map(f => readFile(join(SRC, f), 'utf8')))).map((s, i) => `// ${ORDER[i]}\n${s}`).join('\n;\n');
const jsMin = (await transform(js, { minify: true, target: 'es2020', legalComments: 'none' })).code;
const css = await readFile(join(SRC, 'style.css'), 'utf8');
const cssMin = (await transform(css, { loader: 'css', minify: true })).code;
const v = createHash('sha1').update(jsMin + cssMin).digest('hex').slice(0, 8);
await writeFile(join(OUT, 'bloco.min.js'), '/* Bloco — ícones Lucide (ISC) incluídos. Código-fonte em src/ */\n' + jsMin);
await writeFile(join(OUT, 'style.min.css'), cssMin);
// index.html: troca a lista de scripts pelo pacote
let html = await readFile(join(SRC, 'index.html'), 'utf8');
html = html.replace('<link rel="stylesheet" href="style.css">', `<link rel="stylesheet" href="style.min.css?v=${v}">`);
html = html.replace(/<script src="(?!config\.js)[^"]+\.js"><\/script>\n?/g, '');
html = html.replace('<script src="config.js"></script>', `<script src="config.js"></script>\n<script src="bloco.min.js?v=${v}"></script>`);
await writeFile(join(OUT, 'index.html'), html);
// service worker com a versão do pacote (troca o cache quando muda)
const sw = (await readFile(join(SRC, 'sw.js'), 'utf8')).replace(/const VERSION = '[^']*';/, `const VERSION = 'bloco-${v}';`)
  .replace(/const SHELL = \[[^\]]*\];/, `const SHELL = ['./', 'index.html', 'config.js', 'bloco.min.js?v=${v}', 'style.min.css?v=${v}', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png', 'icons-tags.js'];`);
await writeFile(join(OUT, 'sw.js'), sw);
for (const f of ['manifest.webmanifest', 'icon-192.png', 'icon-512.png']) await copyFile(join(SRC, f), join(OUT, f));
// palavras-chave dos ícones: arquivo à parte, carregado depois que o app abre
await writeFile(join(OUT, 'icons-tags.js'), (await transform(await readFile(join(SRC, 'icons-tags.js'), 'utf8'), { minify: true })).code);
console.log(`bloco.min.js ${(jsMin.length / 1024).toFixed(0)} KB · style.min.css ${(cssMin.length / 1024).toFixed(0)} KB · versão ${v}`);
