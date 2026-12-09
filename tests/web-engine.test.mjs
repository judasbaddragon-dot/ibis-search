// Testes offline do motor universal (descoberta, extração, filtros, fallback).
// Rodam com Node + jsdom, sem internet: `npm test`.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { JSDOM, VirtualConsole } from 'jsdom';
import {
  normalizeSite, baseDomain, siteOrigins, parseFields, buildWebQuery, buildSiteQuery, fillTemplate,
  findOpenSearchLink, parseOpenSearch, findSearchForm, patternTemplates, extractResults, applyFilters,
  WEB_ENGINES, ENGINE_ORIGINS, createEngine, relevantCount,
} from '../src/web/engine.js';

const vc = new VirtualConsole();
const html = (s, url = 'https://ex.com/') => new JSDOM(s, { url, virtualConsole: vc }).window.document;
const xml = (s) => new JSDOM(s, { contentType: 'text/xml', virtualConsole: vc }).window.document;
const fixture = (n) => readFileSync(new URL(`./fixtures/${n}`, import.meta.url), 'utf8');

test('normalizeSite aceita domínio, caminho e URL completa', () => {
  assert.equal(normalizeSite('Example.com').url, 'https://example.com/');
  assert.equal(normalizeSite('www.loja.com.br/blog').url, 'https://www.loja.com.br/blog');
  assert.equal(normalizeSite('https://pt.wikipedia.org/wiki/X#a').url, 'https://pt.wikipedia.org/wiki/X');
  assert.equal(normalizeSite('www.loja.com.br').key, 'loja.com.br');
  assert.throws(() => normalizeSite(''), /endereço/);
  assert.throws(() => normalizeSite('ftp://x.com'), /inválido/);
  assert.equal(baseDomain('www.loja.com.br'), 'loja.com.br');
  assert.equal(baseDomain('pt.wikipedia.org'), 'wikipedia.org');
  assert.deepEqual(siteOrigins(normalizeSite('pt.wikipedia.org')).sort(), ['*://*.wikipedia.org/*', '*://pt.wikipedia.org/*', '*://wikipedia.org/*']);
});

test('consultas: operadores para a web, texto simples para o site', () => {
  const f = parseFields({ all: 'dragão japonês', phrase: 'ryu "tatuagem"', any: 'tinta, arte', exclude: 'filme, "dragon ball"', filetype: '.PDF', date: 'w' });
  assert.equal(f.phrase, 'ryu tatuagem');
  assert.equal(f.filetype, 'pdf');
  assert.equal(buildWebQuery(f, 'pt.wikipedia.org'), 'site:pt.wikipedia.org dragão japonês "ryu tatuagem" tinta OR arte -filme -"dragon ball" filetype:pdf');
  assert.deepEqual(buildSiteQuery(f), { q: 'dragão japonês "ryu tatuagem"', anyInQuery: false });
  assert.deepEqual(buildSiteQuery(parseFields({ any: 'a b' })), { q: 'a b', anyInQuery: true });
  assert.equal(fillTemplate('https://x.com/s?q={searchTerms}&p={startPage?}', 'a b&c'), 'https://x.com/s?q=a+b%26c&p=1');
  assert.equal(fillTemplate('https://w.org/w/index.php?title=Special:Search&search={searchTerms}', 'ryu'), 'https://w.org/w/index.php?title=Special:Search&search=ryu&fulltext=1');
});

test('OpenSearch: acha o <link> e lê o template HTML (GET)', () => {
  const d = html('<html><head><link rel="search" type="application/opensearchdescription+xml" href="/osd.xml"></head><body></body></html>', 'https://site.org/');
  assert.equal(findOpenSearchLink(d, 'https://site.org/'), 'https://site.org/osd.xml');
  const x = xml(`<?xml version="1.0"?><OpenSearchDescription xmlns="http://a9.com/-/spec/opensearch/1.1/">
    <Url type="application/x-suggestions+json" template="https://site.org/sug?q={searchTerms}"/>
    <Url type="text/html" method="get" template="https://site.org/w/index.php?title=Especial:Pesquisar&amp;search={searchTerms}"/></OpenSearchDescription>`);
  assert.equal(parseOpenSearch(x, 'https://site.org/osd.xml'), 'https://site.org/w/index.php?title=Especial:Pesquisar&search={searchTerms}');
});

test('formulário de busca: WordPress, campos ocultos, ignora login/newsletter', () => {
  const d = html(`<body>
    <form action="/login" method="post"><input name="user"><input type="password" name="p"></form>
    <form class="newsletter"><input type="email" name="email"></form>
    <form role="search" action="https://blog.ex.com/" class="search-form"><input type="hidden" name="lang" value="pt"><input type="search" name="s"></form>
  </body>`, 'https://blog.ex.com/');
  assert.equal(findSearchForm(d, 'https://blog.ex.com/'), 'https://blog.ex.com/?lang=pt&s={searchTerms}');
  const none = html('<body><form method="post" action="/busca"><input name="q"></form></body>');
  assert.equal(findSearchForm(none, 'https://ex.com/'), '');
  const wp = html('<head><link rel="stylesheet" href="/wp-content/x.css"></head><body></body>');
  assert.equal(patternTemplates(wp, 'https://ex.com')[0], 'https://ex.com/?s={searchTerms}');
});

const RESULTS_PAGE = `<body>
  <header class="site-header"><nav><a href="/sobre">Sobre a nossa empresa</a><a href="/contato">Fale conosco agora</a><a href="/blog">Blog da empresa todo</a></nav></header>
  <main>
    <h1>Resultados para dragão</h1>
    <div class="results">
      <article class="post"><h2><a href="/dragao-japones">O dragão japonês na arte</a></h2><p>O ryu é um dragão da mitologia japonesa, ligado à água.</p><time datetime="2026-11-30">30/11</time></article>
      <article class="post"><h2><a href="/tatuagem-dragao">Tatuagem de dragão: guia</a></h2><p>Tudo sobre a tatuagem de dragão no estilo irezumi.</p></article>
      <article class="post"><h2><a href="/filme-dragao">Filme do dragão estreia</a></h2><p>Crítica do novo filme com dragões.</p></article>
    </div>
    <div class="pagination"><a href="/?s=dragao&paged=2">Próxima página de resultados</a></div>
  </main>
  <aside><ul><li><a href="/x1">Post popular número um</a></li><li><a href="/x2">Post popular número dois</a></li><li><a href="/x3">Post popular número três</a></li></ul></aside>
  <footer><a href="/privacidade">Política de privacidade completa</a></footer>
</body>`;

test('extração genérica: pega os blocos repetidos e ignora menu, lateral e rodapé', () => {
  const d = html(RESULTS_PAGE, 'https://blog.ex.com/?s=drag%C3%A3o');
  const r = extractResults(d, 'https://blog.ex.com/?s=drag%C3%A3o', 'blog.ex.com');
  assert.deepEqual(r.map((x) => x.url), ['https://blog.ex.com/dragao-japones', 'https://blog.ex.com/tatuagem-dragao', 'https://blog.ex.com/filme-dragao']);
  assert.equal(r[0].title, 'O dragão japonês na arte');
  assert.match(r[0].snippet, /mitologia japonesa/);
  assert.equal(r[0].date, '2026-11-30');
});

test('extração: card inteiro como link (título dentro do <a>) e listas de produtos', () => {
  const d = html(`<main><ul class="grid">
    <li class="card"><a href="/p/1"><h3>Caneca Dragão Laranja</h3><span>R$ 39,90</span></a></li>
    <li class="card"><a href="/p/2"><h3>Camiseta Dragão Ryu</h3><span>R$ 79,90</span></a></li>
    <li class="card"><a href="/p/3"><h3>Pôster Dragão Japonês</h3><span>R$ 25,00</span></a></li>
  </ul></main>`, 'https://loja.com.br/busca?q=drag%C3%A3o');
  const r = extractResults(d, 'https://loja.com.br/busca?q=drag%C3%A3o', 'loja.com.br');
  assert.equal(r.length, 3);
  assert.equal(r[1].title, 'Camiseta Dragão Ryu');
});

test('filtros no aparelho: exclusão, frase exata (sem acento/maiúscula) e "qualquer uma"', () => {
  const items = [
    { title: 'O Dragão japonês', snippet: 'ryu e água', url: 'https://a.com/1' },
    { title: 'Filme de dragão', snippet: '', url: 'https://a.com/2' },
    { title: 'Tatuagem', snippet: 'dragao japones em tinta', url: 'https://a.com/3' },
  ];
  const f = parseFields({ all: 'dragão', phrase: 'Dragao Japones', exclude: 'filme' });
  const { kept, dropped } = applyFilters(items, f);
  assert.deepEqual(kept.map((x) => x.url), ['https://a.com/1', 'https://a.com/3']);
  assert.equal(dropped[0].why, 'contém “filme”');
  const any = applyFilters(items, parseFields({ all: 'dragão', any: 'tinta, água' }));
  assert.deepEqual(any.kept.map((x) => x.url), ['https://a.com/1', 'https://a.com/3']);
  assert.equal(relevantCount(items, parseFields({ all: 'xyz' })), 0);
});

test('parsers dos buscadores: DuckDuckGo Lite (página real salva) e DuckDuckGo HTML', () => {
  const lite = WEB_ENGINES.find((e) => e.id === 'duckduckgo-lite');
  const r = lite.parse(html(fixture('ddg-lite-discourse.html'), 'https://lite.duckduckgo.com/lite/'));
  assert.ok(r.length >= 5);
  assert.ok(r.every((x) => x.url.startsWith('https://discourse.mozilla.org/')));
  assert.ok(r.some((x) => x.snippet.length > 20));
  const ddg = WEB_ENGINES.find((e) => e.id === 'duckduckgo');
  const d = html(`<div class="result results_links web-result"><h2><a class="result__a" href="//duckduckgo.com/l/?uddg=https%3A%2F%2Fex.com%2Fa&rut=x">Título A</a></h2><a class="result__snippet">Trecho A</a></div>
    <div class="result result--ad"><a class="result__a" href="https://ad.com">Anúncio</a></div>`);
  assert.deepEqual(ddg.parse(d), [{ title: 'Título A', url: 'https://ex.com/a', snippet: 'Trecho A' }]);
  assert.ok(ENGINE_ORIGINS.every((o) => o.startsWith('https://')));
});

// ---------- motor completo com rede falsa ----------
function fakeNet(pages) {
  const calls = [];
  return {
    calls,
    fetchPage: async (url) => {
      calls.push(url);
      for (const [pattern, page] of pages) {
        if (typeof pattern === 'string' ? url === pattern : pattern.test(url)) {
          const p = typeof page === 'function' ? page(url) : page;
          return { ok: (p.status || 200) < 400, status: p.status || 200, url: p.url || url, text: p.text, contentType: p.type || 'text/html' };
        }
      }
      return { ok: false, status: 404, url, text: '', contentType: 'text/html' };
    },
  };
}
const mkEngine = (net, store = new Map()) => createEngine({
  fetchPage: net.fetchPage,
  parseHTML: (t, u) => html(t, u),
  parseXML: xml,
  cache: { get: (k) => store.get(k), set: (k, v) => store.set(k, v), remove: (k) => store.delete(k) },
});
const DDG_OK = (host) => ({ text: `<div class="result"><a class="result__a" href="//duckduckgo.com/l/?uddg=${encodeURIComponent(`https://${host}/achado`)}">Dragão achado pela web</a><a class="result__snippet">trecho sobre dragão</a></div>
  <div class="result"><a class="result__a" href="//duckduckgo.com/l/?uddg=${encodeURIComponent('https://outro.com/x')}">Outro site dragão</a></div>` });

test('motor: aprende o formulário, busca no site, guarda a receita e reaproveita', async () => {
  const net = fakeNet([
    ['https://blog.ex.com/', { text: '<form role="search" action="/"><input type="search" name="s"></form>' }],
    [/blog\.ex\.com\/\?s=/, (u) => ({ text: RESULTS_PAGE, url: u })],
  ]);
  const store = new Map();
  const eng = mkEngine(net, store);
  const r = await eng.search('blog.ex.com', { all: 'dragão', exclude: 'filme' });
  assert.equal(r.method, 'site');
  assert.equal(r.discovery, 'form');
  assert.equal(r.results.length, 2);
  assert.equal(r.dropped.length, 1);
  assert.deepEqual(store.get('blog.ex.com').templates, ['https://blog.ex.com/?s={searchTerms}']);
  net.calls.length = 0;
  const r2 = await eng.search('blog.ex.com', { all: 'dragão' });
  assert.equal(r2.cached, true);
  assert.equal(net.calls.length, 1); // só a página de resultados
});

test('motor: site que ignora a busca (devolve a home) → cai para a web com site:', async () => {
  const HOME = '<main><ul><li class="c"><h2><a href="/a">Notícia sobre economia</a></h2><p>texto qualquer aqui</p></li><li class="c"><h2><a href="/b">Outra notícia de esporte</a></h2><p>texto qualquer aqui</p></li></ul></main>';
  const net = fakeNet([
    [/^https:\/\/news\.ex\.com\//, { text: HOME }],
    [/html\.duckduckgo\.com/, DDG_OK('news.ex.com')],
  ]);
  const r = await mkEngine(net).search('news.ex.com', { all: 'dragão' });
  assert.equal(r.method, 'web');
  assert.equal(r.engine, 'duckduckgo');
  assert.deepEqual(r.results.map((x) => x.url), ['https://news.ex.com/achado']); // outro.com filtrado
  assert.ok(net.calls.some((u) => u.includes('site%3Anews.ex.com')));
});

test('motor: página montada por JavaScript (OpenSearch ok, HTML vazio) → web; DDG bloqueado → DDG Lite', async () => {
  const net = fakeNet([
    ['https://app.ex.com/', { text: '<head><link rel="search" type="application/opensearchdescription+xml" href="/os.xml"></head><body><div id="root"></div></body>' }],
    ['https://app.ex.com/os.xml', { text: '<OpenSearchDescription><Url type="text/html" template="https://app.ex.com/search?q={searchTerms}"/></OpenSearchDescription>', type: 'application/xml' }],
    [/app\.ex\.com\/search/, { text: '<body><div id="root"></div><script>render()</script></body>' }],
    [/html\.duckduckgo\.com/, { text: '<div class="anomaly-modal">bots</div>' }],
    [/lite\.duckduckgo\.com/, { text: fixture('ddg-lite-discourse.html').replace(/discourse\.mozilla\.org/g, 'app.ex.com') }],
  ]);
  const r = await mkEngine(net).search('app.ex.com', { all: 'android' });
  assert.equal(r.method, 'web');
  assert.equal(r.discovery, 'opensearch');
  assert.equal(r.engine, 'duckduckgo-lite');
  assert.ok(r.results.length >= 5);
  assert.match(r.notes.join(' '), /JavaScript/);
});

test('motor: site abre direto um artigo (como a Wikipédia) → vira 1 resultado + web', async () => {
  const net = fakeNet([
    ['https://wiki.ex.org/', { text: '<form action="/w/index.php"><input type="hidden" name="title" value="Especial:Pesquisar"><input type="search" name="search"></form>' }],
    [/wiki\.ex\.org\/w\/index\.php/, { url: 'https://wiki.ex.org/wiki/Drag%C3%A3o', text: '<head><title>Dragão – Wiki</title><meta name="description" content="Dragão é uma criatura lendária."></head><main><p>Dragão...</p></main>' }],
    [/html\.duckduckgo\.com/, DDG_OK('wiki.ex.org')],
  ]);
  const r = await mkEngine(net).search('wiki.ex.org', { all: 'dragão' });
  assert.equal(r.method, 'site');
  assert.equal(r.direct, true);
  assert.equal(r.results[0].url, 'https://wiki.ex.org/wiki/Drag%C3%A3o');
  assert.equal(r.results[0].title, 'Dragão – Wiki');
  assert.equal(r.results[1].url, 'https://wiki.ex.org/achado');
});

test('motor: tipo de arquivo vai direto para a web; sem termos dá erro claro', async () => {
  const net = fakeNet([[/html\.duckduckgo\.com/, { text: `<div class="result"><a class="result__a" href="https://docs.ex.com/manual.pdf">Manual dragão</a></div>` }]]);
  const r = await mkEngine(net).search('docs.ex.com', { all: 'dragão', filetype: 'pdf' });
  assert.equal(r.method, 'web');
  assert.equal(r.results.length, 1);
  assert.ok(net.calls.every((u) => u.includes('duckduckgo')));
  await assert.rejects(() => mkEngine(net).search('docs.ex.com', { exclude: 'x' }), /Preencha/);
});

test('manifest v2: optional_host_permissions para qualquer site, CSP sem curingas, versão 2.0.0', () => {
  const m = JSON.parse(readFileSync(new URL('../manifest.json', import.meta.url), 'utf8'));
  assert.equal(m.version, '2.0.0');
  assert.deepEqual(m.optional_host_permissions, ['*://*/*']);
  assert.match(m.content_security_policy.extension_pages, /connect-src 'self' https:/);
  assert.deepEqual(m.browser_specific_settings.gecko.data_collection_permissions.required, ['none']);
});
