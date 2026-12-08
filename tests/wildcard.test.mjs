// Testes do provedor Coringa: detector de campos (HTML em texto),
// validação de mapeamento e busca com fetch + DOMParser simulados.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

vm.runInThisContext(readFileSync(new URL('../src/config.js', import.meta.url), 'utf8'));
globalThis.location = { protocol: 'https:', origin: 'https://example.test', href: 'https://example.test/src/app.html' };

const { detectFromHTML, sampleText } = await import('../src/wildcard/detector.js');
const { validateMapping, buildSearchUrl, normalizeDomain, saveMapping, getMappingForDomain, memoryStore } = await import('../src/wildcard/mapping.js');
const { wildcard } = await import('../src/providers/wildcard.js');

const SAMPLE_HTML = `
<!doctype html><html><head>
<meta property="og:title" content="Receitas da Ana">
<meta property="og:image" content="https://exemplo.com/capa.jpg">
<script type="application/ld+json">
{"@type": "BlogPosting", "headline": "Bolo de cenoura", "author": {"@type": "Person", "name": "Ana Maria"},
 "datePublished": "2026-11-20", "description": "Bolo fofinho de cenoura com chocolate."}
</script>
</head><body>
<article class="resultado"><h2><a href="/bolo-cenoura">Bolo de cenoura</a></h2>
<p class="categoria">Doces</p><a class="tag" rel="tag" href="/tag/bolo">bolo</a></article>
<article class="resultado"><h2><a href="/pao-caseiro">Pão caseiro</a></h2>
<p class="categoria">Pães</p><a class="tag" rel="tag" href="/tag/pao">pão</a></article>
</body></html>`;

const MAPPING = {
  domain: 'exemplo.com',
  label: 'Exemplo',
  searchUrlTemplate: 'https://exemplo.com/busca?q={q}',
  item: 'article.resultado',
  title: 'h2 a',
  link: 'h2 a',
  category: '.categoria',
  tag: 'a.tag',
};

test('detector (HTML): encontra título/descrição/autor/data via JSON-LD e OG', () => {
  const found = detectFromHTML(SAMPLE_HTML);
  const byField = Object.fromEntries(found.map((c) => [c.field, c]));
  assert.equal(byField.title.sample, 'Bolo de cenoura');
  assert.equal(byField.title.source, 'jsonld');
  assert.equal(byField.author.sample, 'Ana Maria');
  assert.equal(byField.date.sample, '2026-11-20');
  assert.equal(byField.description.sample, 'Bolo fofinho de cenoura com chocolate.');
  assert.equal(byField.thumbnail.sample, 'https://exemplo.com/capa.jpg');
  // Título via JSON-LD tem precedência sobre a pista de classe.
  assert.ok(byField.title.confidence >= 0.9);
});

test('detector (HTML): pista de classe só entra quando não há dado estruturado', () => {
  const found = detectFromHTML('<div class="categoria">Doces</div><div class="categoria">Pães</div>');
  const cat = found.find((c) => c.field === 'category');
  assert.ok(cat);
  assert.equal(cat.source, 'html-hint');
  assert.equal(cat.count, 2);
  assert.ok(cat.confidence < 0.9, 'pista de classe não pode ter confiança alta');
});

test('sampleText corta e normaliza espaços', () => {
  assert.equal(sampleText('  a   b  '), 'a b');
  assert.equal(sampleText('x'.repeat(100)).length, 80);
});

test('mapping: validação aponta o que falta', () => {
  assert.deepEqual(validateMapping({}), [
    'domain: informe o domínio do site',
    'searchUrlTemplate: precisa conter {q} no lugar do termo buscado',
    'item: seletor obrigatório',
    'title: seletor obrigatório',
    'link: seletor obrigatório',
  ]);
  assert.deepEqual(validateMapping({ ...MAPPING, searchUrlTemplate: 'https://exemplo.com/busca' }), [
    'searchUrlTemplate: precisa conter {q} no lugar do termo buscado',
  ]);
  assert.deepEqual(validateMapping(MAPPING), []);
});

test('mapping: normaliza domínio e monta a URL de busca', () => {
  assert.equal(normalizeDomain('https://WWW.Exemplo.com/busca'), 'exemplo.com');
  assert.equal(buildSearchUrl(MAPPING, 'bolo cenoura'), 'https://exemplo.com/busca?q=bolo%20cenoura');
});

test('mapping: salva e recupera por domínio (store em memória)', async () => {
  const store = memoryStore();
  await saveMapping(MAPPING, store);
  assert.deepEqual((await getMappingForDomain('https://www.exemplo.com/x', store)).domain, 'exemplo.com');
  assert.equal(await getMappingForDomain('outro.com', store), null);
  await assert.rejects(saveMapping({ ...MAPPING, searchUrlTemplate: 'sem-q' }, store), /{q}/);
});

test('wildcard: contrato do adaptador, sem origens fixas', () => {
  assert.equal(wildcard.id, 'wildcard');
  assert.equal(wildcard.needsKey, false);
  assert.deepEqual(wildcard.origins, []);
  assert.equal(typeof wildcard.search, 'function');
  assert.equal(typeof wildcard.createPlayer, 'function');
});

test('wildcard: sem mapeamento, a busca explica o que fazer', async () => {
  await assert.rejects(
    wildcard.search({ title: 'bolo' }, {}),
    /Mapear este site/,
  );
});

// DOMParser mínimo para o teste: só o suficiente para extractItems.
// O DOM real do navegador é testado manualmente (docs/wildcard.md).
function fakeDoc() {
  const blocks = [
    { title: 'Bolo de cenoura', href: '/bolo-cenoura', category: 'Doces', tag: 'bolo' },
    { title: 'Pão caseiro', href: '/pao-caseiro', category: 'Pães', tag: 'pão' },
  ];
  const el = (text, href) => ({
    textContent: text,
    getAttribute: (a) => (a === 'href' ? href : a === 'src' ? '' : null),
  });
  const blockEl = (b) => ({
    querySelector: (sel) => {
      if (sel === 'h2 a') return el(b.title, b.href);
      if (sel === '.categoria') return el(b.category);
      if (sel === 'a.tag') return el(b.tag);
      if (sel === 'a') return el(b.title, b.href);
      return null;
    },
  });
  return {
    querySelectorAll: (sel) => (sel === MAPPING.item ? blocks.map(blockEl) : []),
    querySelector: () => null,
  };
}

test('wildcard: busca extrai itens no formato comum a partir do HTML', async () => {
  globalThis.fetch = async (url) => {
    assert.match(String(url), /busca\?q=bolo/);
    return { ok: true, status: 200, text: async () => SAMPLE_HTML };
  };
  globalThis.DOMParser = class { parseFromString() { return fakeDoc(); } };
  const page = await wildcard.search({ title: 'bolo' }, { wildcard: MAPPING });
  assert.equal(page.items.length, 2);
  assert.equal(page.items[0].provider, 'wildcard');
  assert.equal(page.items[0].title, 'Bolo de cenoura');
  assert.equal(page.items[0].url, 'https://exemplo.com/bolo-cenoura');
  assert.equal(page.items[0].author, 'Doces'); // category cai em author quando não há autor
  assert.equal(page.query, 'bolo');
  delete globalThis.fetch;
  delete globalThis.DOMParser;
});
