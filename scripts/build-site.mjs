// Plano B: gera a pasta site/ com a MESMA interface, como site estático,
// pronta para publicar de graça no GitHub Pages ou na Vercel.
//
// Quando usar: se um dia o player parar de tocar dentro da página
// moz-extension:// (por exemplo, se o Firefox deixar de permitir que a
// extensão defina o Referer). Num site https normal o navegador já envia o
// Referer sozinho, então o player funciona sem truque nenhum.
//
// Diferenças do modo site:
//   - configurações ficam no localStorage do navegador (storage.js detecta);
//   - não há página de fundo nem regra de rede;
//   - uma meta tag CSP limita scripts, frames e conexões, como na extensão.
// Uso: npm run build:site   →   publique o conteúdo de site/
import { cpSync, rmSync, mkdirSync, readFileSync, writeFileSync, readdirSync } from 'node:fs';

const OUT = 'site';
rmSync(OUT, { recursive: true, force: true });
mkdirSync(OUT);
cpSync('src', `${OUT}/src`, { recursive: true });
cpSync('icons', `${OUT}/icons`, { recursive: true });
rmSync(`${OUT}/src/background.js`);

const CSP = "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' https://i.ytimg.com data:; " +
  "frame-src 'self' https://www.youtube-nocookie.com https://www.youtube.com; connect-src https://www.googleapis.com; object-src 'none'; base-uri 'self'";
for (const f of readdirSync(`${OUT}/src`).filter((n) => n.endsWith('.html'))) {
  const p = `${OUT}/src/${f}`;
  const html = readFileSync(p, 'utf8').replace(
    '<meta charset="utf-8">',
    `<meta charset="utf-8">\n  <meta http-equiv="Content-Security-Policy" content="${CSP}">`,
  );
  writeFileSync(p, html);
}
// Página inicial do site → interface.
writeFileSync(`${OUT}/index.html`, `<!doctype html><meta charset="utf-8"><meta http-equiv="refresh" content="0; url=src/app.html"><title>Ibis Search</title><a href="src/app.html">Abrir o Ibis Search</a>\n`);
// GitHub Pages: não processar com Jekyll.
writeFileSync(`${OUT}/.nojekyll`, '');
console.log('Site gerado em site/ — publique esta pasta no GitHub Pages ou na Vercel.');
