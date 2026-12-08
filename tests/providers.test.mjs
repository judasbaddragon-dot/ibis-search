// Testes da camada de provedores (adaptadores de site).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

// config.js é um script clássico que define IBIS_CONFIG; api.js usa location.
vm.runInThisContext(readFileSync(new URL('../src/config.js', import.meta.url), 'utf8'));
globalThis.location = { protocol: 'https:', origin: 'https://example.test', href: 'https://example.test/src/app.html' };

const { PROVIDERS, getProvider, DEFAULT_PROVIDER } = await import('../src/providers/index.js');
const { toCommon, isoToSeconds, formatSeconds } = await import('../src/providers/common.js');
const { matchesFilters } = await import('../src/query.js');

const COMMON_KEYS = ['provider', 'id', 'title', 'description', 'author', 'channelTitle', 'thumbnail', 'duration', 'url', 'publishedAt'];

test('registro: ids únicos, contrato completo, padrão youtube', () => {
  assert.equal(DEFAULT_PROVIDER, 'youtube');
  assert.deepEqual(PROVIDERS.map((p) => p.id), ['youtube', 'demo', 'wildcard']);
  for (const p of PROVIDERS) {
    assert.equal(typeof p.label, 'string');
    assert.equal(typeof p.needsKey, 'boolean');
    assert.ok(Array.isArray(p.origins));
    for (const fn of ['search', 'createPlayer', 'isValidId', 'watchUrl']) assert.equal(typeof p[fn], 'function', `${p.id}.${fn}`);
  }
  assert.equal(getProvider('nao-existe').id, 'youtube');
  assert.equal(getProvider('demo').id, 'demo');
});

test('as origens pedidas pelos adaptadores estão no manifest (e só elas)', () => {
  const m = JSON.parse(readFileSync(new URL('../manifest.json', import.meta.url), 'utf8'));
  const declared = new Set(m.host_permissions);
  const wanted = new Set(PROVIDERS.flatMap((p) => p.origins));
  assert.deepEqual([...declared].sort(), [...wanted].sort());
  const csp = m.content_security_policy.extension_pages;
  assert.match(csp, /frame-src 'self' /);
  assert.doesNotMatch(csp, /\*/);
});

test('toCommon normaliza e espelha author em channelTitle', () => {
  const v = toCommon('x', { id: 1, title: 'T', author: 'A', duration: '12' });
  assert.deepEqual(Object.keys(v), COMMON_KEYS);
  assert.equal(v.channelTitle, 'A');
  assert.equal(v.duration, 12);
  assert.equal(toCommon('x', { duration: '' }).duration, null);
  assert.equal(toCommon('x', { duration: 'abc' }).duration, null);
});

test('isoToSeconds e formatSeconds', () => {
  assert.equal(isoToSeconds('PT1H2M3S'), 3723);
  assert.equal(isoToSeconds('PT45S'), 45);
  assert.equal(isoToSeconds('P1DT1S'), 86401);
  assert.equal(isoToSeconds(''), null);
  assert.equal(isoToSeconds('PT'), null);
  assert.equal(formatSeconds(3723), '1:02:03');
  assert.equal(formatSeconds(65), '1:05');
  assert.equal(formatSeconds(null), '');
});

test('demo: busca local paginada no formato comum', async () => {
  const demo = getProvider('demo');
  assert.equal(demo.needsKey, false);
  assert.deepEqual(demo.origins, []);
  const p1 = await demo.search({ title: 'bolo' }, { order: 'relevance' });
  assert.equal(p1.items.length, 6);
  assert.equal(p1.nextPageToken, '6');
  assert.equal(p1.query, 'bolo');
  for (const it of p1.items) {
    for (const k of COMMON_KEYS) assert.ok(k in it, k);
    assert.equal(it.provider, 'demo');
    assert.match(it.thumbnail, /^data:image\/svg\+xml/);
    assert.ok(it.duration > 0 && it.duration <= 15);
  }
  const p2 = await demo.search({ title: 'bolo' }, {}, p1.nextPageToken);
  assert.equal(p2.nextPageToken, null);
  const ids = new Set([...p1.items, ...p2.items].map((v) => v.id));
  assert.equal(ids.size, 12);
});

test('demo + matchesFilters (inalterado): filtros campo a campo', async () => {
  const demo = getProvider('demo');
  const all = [];
  for (let t = undefined; ;) {
    const pg = await demo.search({}, {}, t);
    all.push(...pg.items);
    if (!pg.nextPageToken) break;
    t = pg.nextPageToken;
  }
  const fields = { title: 'bolo', exclude: '"sem glúten"' };
  const kept = all.filter((v) => matchesFilters(v, fields).ok).map((v) => v.id);
  assert.deepEqual(kept, ['demo-bolo-cenoura']);
  const byAuthor = all.filter((v) => matchesFilters(v, { general: 'Música Fácil' }).ok);
  assert.equal(byAuthor.length, 3);
  const exact = all.filter((v) => matchesFilters(v, { exact: 'fermentação natural' }).ok);
  assert.deepEqual(exact.map((v) => v.id), ['demo-pao-caseiro']);
});

test('demo: ordenação por data e por visualizações', async () => {
  const demo = getProvider('demo');
  const byDate = (await demo.search({}, { order: 'date' })).items;
  assert.equal(byDate[0].id, 'demo-firefox-android');
  const byViews = (await demo.search({}, { order: 'viewCount' })).items;
  assert.equal(byViews[0].id, 'demo-violao-iniciante');
  assert.ok(demo.isValidId('demo-ibis'));
  assert.ok(!demo.isValidId('dQw4w9WgXcQ'));
});

test('youtube: mapeia a resposta da API para o formato comum', async () => {
  const yt = getProvider('youtube');
  const calls = [];
  globalThis.fetch = async (url) => {
    const u = new URL(url);
    calls.push(u);
    const body = u.pathname.endsWith('/search')
      ? { items: [{ id: { videoId: 'abcdefghijk' }, snippet: { title: 'Bolo &amp; café', channelTitle: 'Canal' } }], nextPageToken: 'NEXT', pageInfo: { totalResults: 1 } }
      : { items: [{ id: 'abcdefghijk', snippet: { title: 'Bolo &amp; café', description: 'Descrição completa', channelTitle: 'Canal', publishedAt: '2026-01-01T00:00:00Z', thumbnails: { medium: { url: 'https://i.ytimg.com/vi/abcdefghijk/mqdefault.jpg' } } }, contentDetails: { duration: 'PT2M5S' } }] };
    return { ok: true, status: 200, json: async () => body };
  };
  const page = await yt.search({ title: 'bolo' }, { ...IBIS_CONFIG.DEFAULTS, apiKey: 'TEST' });
  assert.equal(calls.length, 2);
  assert.equal(calls[0].searchParams.get('videoEmbeddable'), 'true');
  assert.equal(page.nextPageToken, 'NEXT');
  assert.deepEqual(page.items[0], {
    provider: 'youtube', id: 'abcdefghijk', title: 'Bolo & café', description: 'Descrição completa',
    author: 'Canal', channelTitle: 'Canal', thumbnail: 'https://i.ytimg.com/vi/abcdefghijk/mqdefault.jpg',
    duration: 125, url: 'https://www.youtube.com/watch?v=abcdefghijk', publishedAt: '2026-01-01T00:00:00Z',
  });
  assert.ok(yt.isValidId('abcdefghijk'));
  assert.ok(!yt.isValidId('demo-ibis'));
  delete globalThis.fetch;
});
