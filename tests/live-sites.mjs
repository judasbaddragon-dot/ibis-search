// Teste AO VIVO do motor universal contra sites reais (Node + jsdom).
// Uso: node tests/live-sites.mjs [site termo] ...   (sem args = lista padrão)
// Gera tests/live-results.json com o que funcionou em cada site.
import { JSDOM, VirtualConsole } from 'jsdom';
import { writeFileSync } from 'node:fs';
import { createEngine } from '../src/web/engine.js';
import { fetchPage } from '../src/web/fetch.js';

// UA de navegador + identificação do teste (política de robôs da Wikimedia etc.).
const UA = process.env.UA || 'Mozilla/5.0 (Android 14; Mobile; rv:146.0) Gecko/146.0 Firefox/146.0 IbisSearchTest/2.0 (+https://github.com/toryu-yudai/ibis-search)';
const vc = new VirtualConsole();
const parseHTML = (text, url) => new JSDOM(text, { url, virtualConsole: vc }).window.document;
const parseXML = (text) => new JSDOM(text, { contentType: 'text/xml', virtualConsole: vc }).window.document;

export const DEFAULT_CASES = [
  { kind: 'Blog WordPress', site: 'blog.mozilla.org', fields: { all: 'privacy', exclude: 'advertising' } },
  { kind: 'Wikipédia', site: 'pt.wikipedia.org', fields: { all: 'dragão japonês', exclude: 'filme' } },
  { kind: 'Notícias (BBC)', site: 'www.bbc.com', fields: { all: 'brazil' } },
  { kind: 'Notícias (CNN Brasil)', site: 'www.cnnbrasil.com.br', fields: { all: 'eleição' } },
  { kind: 'Notícias (AP)', site: 'apnews.com', fields: { all: 'Brazil' } },
  { kind: 'Fórum (Discourse)', site: 'discourse.mozilla.org', fields: { all: 'android extension' } },
  { kind: 'Fórum (phpBB)', site: 'forums.debian.net', fields: { all: 'bluetooth' } },
  { kind: 'E-commerce (Shopify)', site: 'www.allbirds.com', fields: { all: 'wool', phrase: 'runner' } },
  { kind: 'E-commerce (Mercado Livre)', site: 'www.mercadolivre.com.br', fields: { all: 'caneca' } },
  { kind: 'E-commerce (sem busca)', site: 'books.toscrape.com', fields: { all: 'dragon' } },
  { kind: 'Site JS (React)', site: 'react.dev', fields: { all: 'useEffect' } },
];

const mem = new Map();
// SAVE=1 guarda cada página baixada em tests/fixtures/ (para os testes offline).
import { mkdirSync } from 'node:fs';
let nSaved = 0;
async function fetchAndMaybeSave(u) {
  const r = await fetchPage(u, { headers: { 'User-Agent': UA } });
  if (process.env.SAVE) {
    mkdirSync(new URL('./fixtures/', import.meta.url), { recursive: true });
    const name = `${new URL(u).hostname}-${String(++nSaved).padStart(2, '0')}.html`;
    writeFileSync(new URL(`./fixtures/${name}`, import.meta.url), `<!-- ibis-fixture url=${r.url} status=${r.status} -->\n${r.text}`);
    console.error(`  salvo ${name} ← ${u}`);
  }
  return r;
}
const engine = createEngine({
  fetchPage: fetchAndMaybeSave,
  parseHTML, parseXML,
  cache: { get: (k) => mem.get(k), set: (k, v) => mem.set(k, v), remove: (k) => mem.delete(k) },
  log: (m) => process.env.DEBUG && console.error('  ·', m),
});

export async function runCase(c) {
  const t0 = Date.now();
  try {
    const r = await engine.search(c.site, c.fields, { mode: c.mode || 'auto' });
    return {
      kind: c.kind, site: c.site, fields: c.fields, ms: Date.now() - t0,
      method: r.method, discovery: r.discovery, engine: r.engineLabel || r.web?.engineLabel || '',
      direct: r.direct || false, searchUrl: r.searchUrl, notes: r.notes, tried: r.tried || r.web?.tried,
      count: r.results.length, dropped: r.dropped.length,
      sample: r.results.slice(0, 3).map((x) => ({ title: x.title, url: x.url, snippet: x.snippet.slice(0, 120) })),
    };
  } catch (e) {
    return { kind: c.kind, site: c.site, error: e.message, ms: Date.now() - t0 };
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const args = process.argv.slice(2);
  const cases = args.length ? [] : DEFAULT_CASES;
  for (let i = 0; i < args.length; i += 2) cases.push({ kind: 'manual', site: args[i], fields: { all: args[i + 1] || 'test' }, mode: process.env.MODE });
  const out = [];
  for (const c of cases) {
    const r = await runCase(c);
    out.push(r);
    console.log(`\n== ${r.kind}: ${r.site}  (${r.ms} ms)`);
    if (r.error) { console.log('  ERRO:', r.error); continue; }
    console.log(`  método=${r.method} descoberta=${r.discovery} motor=${r.engine} direto=${r.direct} resultados=${r.count} descartados=${r.dropped}`);
    console.log(`  url=${r.searchUrl}`);
    if (r.notes?.length) console.log('  notas:', r.notes.join(' | '));
    if (r.tried?.length) console.log('  tentados:', r.tried.join(' | '));
    for (const s of r.sample) console.log(`   - ${s.title}\n     ${s.url}\n     ${s.snippet}`);
  }
  if (!args.length) writeFileSync(new URL('./live-results.json', import.meta.url), JSON.stringify(out, null, 2));
}
