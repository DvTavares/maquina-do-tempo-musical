// Junta o build em um único arquivo HTML (CSS, JS, fontes e ícone embutidos).
// Gera também artifact.html: o mesmo conteúdo sem <html>/<head>/<body>, no formato
// usado para publicar a página no claude.ai.
import { readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const dir = process.argv[2] ?? 'dist-single';
let html = readFileSync(join(dir, 'index.html'), 'utf8');

let css = '';
html = html.replace(/<link rel="stylesheet"[^>]*href="\.\/([^"]+)"[^>]*>\s*/g, (_, href) => {
  css += readFileSync(join(dir, href), 'utf8');
  return '';
});

let js = '';
html = html.replace(/<script type="module"[^>]*src="\.\/([^"]+)"[^>]*><\/script>\s*/g, (_, src) => {
  js += readFileSync(join(dir, src), 'utf8').replace(/<\/script/gi, '<\\/script');
  return '';
});
if (!css || !js) throw new Error('CSS ou JS não encontrados no index.html gerado pelo Vite.');

const svg = readFileSync(join(dir, 'favicon.svg'), 'utf8').trim();
const icon = `data:image/svg+xml,${encodeURIComponent(svg)}`;
html = html.replace(/href="\.\/favicon\.svg"/, () => `href="${icon}"`);

const style = `<style>${css}</style>`;
const script = `<script type="module">${js}</script>`;
html = html.replace('</head>', () => `    ${style}\n  </head>`).replace('</body>', () => `    ${script}\n  </body>`);
writeFileSync(join(dir, 'index.html'), html);

const title = html.match(/<title>[\s\S]*?<\/title>/)?.[0] ?? '<title>Máquina do Tempo Musical</title>';
const artifact = [
  title,
  '<meta name="claude:viewport-fit-sides" content="cover">',
  `<link rel="icon" type="image/svg+xml" href="${icon}">`,
  style,
  '<div id="root"></div>',
  script,
  '',
].join('\n');
writeFileSync(join(dir, 'artifact.html'), artifact);

rmSync(join(dir, 'assets'), { recursive: true, force: true });
rmSync(join(dir, 'favicon.svg'), { force: true });
const kb = (s) => `${Math.round(Buffer.byteLength(s) / 1024)} KB`;
console.log(`index.html: ${kb(html)} · artifact.html: ${kb(artifact)}`);
