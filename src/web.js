/*
 * web.js — página "Sites" (busca universal) do Ibis Search v2.
 *
 * Fluxo: endereço do site + campos → pede permissão de acesso ao site
 * (no clique, como o Firefox exige) → engine.search() → lista própria,
 * limpa, fora do site. Clicar num resultado abre a página numa aba nova.
 */
import {
  createEngine, normalizeSite, siteOrigins, ENGINE_ORIGINS, parseFields, hasPositive,
} from './web/engine.js';
import { fetchPage } from './web/fetch.js';

const ext = globalThis.browser ?? globalThis.chrome;
const isExt = Boolean(ext?.storage?.local);
const $ = (id) => document.getElementById(id);
const SITES_KEY = 'ibisSites';
const PREFS_KEY = 'ibisWebPrefs';

// ---------- armazenamento local ----------
async function readStore(key, fallback) {
  if (isExt) return (await ext.storage.local.get(key))?.[key] ?? fallback;
  try { return JSON.parse(localStorage.getItem(key) || 'null') ?? fallback; } catch (_) { return fallback; }
}
async function writeStore(key, value) {
  if (isExt) await ext.storage.local.set({ [key]: value });
  else localStorage.setItem(key, JSON.stringify(value));
}
const cache = {
  async get(k) { return (await readStore(SITES_KEY, {}))[k] || null; },
  async set(k, v) { const all = await readStore(SITES_KEY, {}); all[k] = v; await writeStore(SITES_KEY, all); renderLearned(); },
  async remove(k) { const all = await readStore(SITES_KEY, {}); delete all[k]; await writeStore(SITES_KEY, all); renderLearned(); },
};

const parser = new DOMParser();
const engine = createEngine({
  fetchPage: (url) => fetchPage(url),
  parseHTML: (text) => parser.parseFromString(text, 'text/html'),
  parseXML: (text) => parser.parseFromString(text, 'application/xml'),
  cache,
  log: (m) => console.debug('[Ibis]', m),
});

// ---------- avisos ----------
function notice(kind, text, action) {
  const box = document.createElement('div');
  box.className = `notice ${kind}`;
  const span = document.createElement('span');
  span.textContent = text;
  box.append(span);
  if (action) {
    const b = document.createElement('button');
    b.type = 'button'; b.textContent = action.label;
    b.addEventListener('click', action.onClick);
    box.append(b);
  }
  $('notices').append(box);
  return box;
}
const clearNotices = () => $('notices').replaceChildren();

// ---------- formulário ----------
function readForm() {
  const f = new FormData($('web-form'));
  const get = (k) => String(f.get(k) || '');
  return {
    site: get('site'),
    fields: { all: get('all'), phrase: get('phrase'), any: get('any'), exclude: get('exclude'), filetype: get('filetype'), date: get('date') },
    mode: get('mode') || 'auto',
  };
}

function requestAccess(origins) {
  // Precisa ser chamado direto no clique (sem await antes).
  if (!isExt || !ext.permissions?.request) return Promise.resolve(true);
  return ext.permissions.request({ origins }).catch((e) => {
    console.warn('[Ibis] permissions.request', e);
    return ext.permissions.contains({ origins }).catch(() => false);
  });
}

function onSubmit(ev) {
  ev.preventDefault();
  clearNotices();
  const { site: siteText, fields, mode } = readForm();
  let site;
  try { site = normalizeSite(siteText); } catch (e) { notice('error', e.message); $('site').focus(); return; }
  if (!hasPositive(parseFields(fields))) {
    notice('error', 'Preencha pelo menos um campo: todas estas palavras, frase exata ou qualquer uma destas.');
    return;
  }
  const origins = mode === 'web' ? ENGINE_ORIGINS : [...siteOrigins(site), ...ENGINE_ORIGINS];
  requestAccess(origins).then((ok) => {
    if (!ok) {
      notice('warn', `Sem a permissão de acesso, o Ibis não consegue ler ${site.host}. Toque em Buscar de novo e escolha "Permitir".`);
      return;
    }
    runSearch(site, fields, mode);
  });
}

let running = 0;
async function runSearch(site, fields, mode) {
  const my = ++running;
  const btn = $('search-btn');
  btn.disabled = true; btn.textContent = 'Buscando…';
  $('results').replaceChildren(); $('dropped').replaceChildren();
  $('results-section').hidden = true; $('dropped-box').hidden = true;
  showStatus({ line: `Lendo ${site.host}…`, query: '', notes: [] });
  writeStore(PREFS_KEY, { site: site.url === `${site.origin}/` ? site.host : site.url, mode });
  try {
    const r = await engine.search(site, fields, { mode });
    if (my !== running) return;
    render(r);
  } catch (e) {
    if (my !== running) return;
    $('status-card').hidden = true;
    notice('error', e.message || String(e));
  } finally {
    if (my === running) { btn.disabled = false; btn.textContent = 'Buscar'; }
  }
}

// ---------- resultados ----------
function methodText(r) {
  if (r.method === 'site') {
    const how = { opensearch: 'descoberta pelo OpenSearch do site', form: 'descoberta pelo formulário de busca da página', pattern: 'descoberta por um padrão de endereço' }[r.discovery] || '';
    return `Método: busca do próprio site${how ? ` (${how}${r.cached ? ', receita guardada' : ''})` : ''}.${r.web?.engineLabel ? ` Completado com ${r.web.engineLabel} (site:).` : ''}`;
  }
  if (!r.engineLabel) return 'Método: buscador da web (site:) — nenhum buscador respondeu agora.';
  return `Método: buscador da web ${r.engineLabel}, restrito ao site com site:.`;
}

function showStatus({ line, query, notes, link }) {
  $('status-card').hidden = false;
  $('method-line').textContent = line;
  $('query-line').textContent = query ? `Consulta: ${query}` : '';
  $('query-line').hidden = !query;
  const ul = $('notes'); ul.replaceChildren();
  for (const n of notes || []) { const li = document.createElement('li'); li.textContent = n; ul.append(li); }
  const a = $('open-on-site');
  if (link?.href) { a.href = link.href; a.textContent = link.label; a.hidden = false; } else a.hidden = true;
}

function displayUrl(u) {
  try {
    const x = new URL(u);
    let path = decodeURIComponent(x.pathname + x.search);
    if (path.length > 70) path = `${path.slice(0, 67)}…`;
    return `${x.hostname.replace(/^www\./, '')}${path === '/' ? '' : path}`;
  } catch (_) { return u; }
}

function resultItem(item, r, why) {
  const li = document.createElement('li');
  li.className = 'web-result';
  const a = document.createElement('a');
  a.href = item.url; a.target = '_blank'; a.rel = 'noopener noreferrer';
  a.className = 'wr-link';
  const h = document.createElement('h3'); h.textContent = item.title || displayUrl(item.url);
  const url = document.createElement('p'); url.className = 'wr-url'; url.textContent = displayUrl(item.url);
  a.append(h, url);
  li.append(a);
  if (item.snippet) { const p = document.createElement('p'); p.className = 'wr-snippet'; p.textContent = item.snippet; li.append(p); }
  const src = document.createElement('p'); src.className = 'wr-source';
  let host = r.site.host; try { host = new URL(item.url).hostname; } catch (_) { /* fica o do site */ }
  const via = item.via || (r.method === 'site' ? 'busca do site' : r.engineLabel || 'web');
  src.textContent = `${host.replace(/^www\./, '')} · via ${via}${item.date ? ` · ${new Date(item.date).toLocaleDateString('pt-BR')}` : ''}${why ? ` · descartado: ${why}` : ''}`;
  li.append(src);
  return li;
}

function render(r) {
  requestAnimationFrame(() => $('status-card').scrollIntoView({ behavior: 'smooth', block: 'start' }));
  const link = r.method === 'site' ? { href: r.searchUrl, label: 'Abrir esta busca no site ↗' }
    : r.manualUrl ? { href: r.manualUrl, label: 'Abrir esta busca no DuckDuckGo ↗ (no navegador ela costuma passar)' }
      : r.searchUrl ? { href: r.searchUrl, label: `Ver no ${r.engineLabel} ↗` } : null;
  showStatus({ line: methodText(r), query: r.query, notes: r.notes, link });
  const list = $('results');
  for (const it of r.results) list.append(resultItem(it, r));
  $('results-section').hidden = false;
  $('results-info').textContent = r.results.length
    ? `${r.results.length} resultado(s) em ${r.site.host}.`
    : `Nenhum resultado em ${r.site.host}${r.dropped.length ? ' depois dos filtros' : ''}.`;
  if (r.dropped.length) {
    $('dropped-box').hidden = false;
    $('dropped-summary').textContent = `${r.dropped.length} descartado(s) pelos filtros (exclusões, frase exata, etc.) — ver mesmo assim`;
    for (const it of r.dropped) $('dropped').append(resultItem(it, r, it.why));
  }
}

// ---------- sites aprendidos ----------
async function renderLearned() {
  const all = await readStore(SITES_KEY, {});
  const keys = Object.keys(all).sort();
  $('learned-count').textContent = keys.length ? `(${keys.length})` : '';
  const ul = $('learned'); ul.replaceChildren();
  const dl = $('known-sites'); dl.replaceChildren();
  for (const k of keys) {
    const o = document.createElement('option'); o.value = k; dl.append(o);
    const li = document.createElement('li');
    const use = document.createElement('button'); use.type = 'button'; use.className = 'link-btn';
    use.textContent = k;
    use.addEventListener('click', () => { $('site').value = k; $('site').focus(); window.scrollTo({ top: 0, behavior: 'smooth' }); });
    const how = document.createElement('span'); how.className = 'muted small';
    how.textContent = ` ${{ opensearch: 'OpenSearch', form: 'formulário', pattern: 'padrão' }[all[k].method] || all[k].method}`;
    const forget = document.createElement('button'); forget.type = 'button'; forget.textContent = 'Esquecer';
    forget.addEventListener('click', () => cache.remove(k));
    li.append(use, how, forget);
    ul.append(li);
  }
  if (!keys.length) { const li = document.createElement('li'); li.className = 'muted small'; li.textContent = 'Nenhum ainda.'; ul.append(li); }
}

// ---------- início ----------
async function init() {
  if (!isExt) {
    notice('warn', 'A busca em qualquer site só funciona dentro da extensão do Firefox (o navegador bloqueia leituras entre sites numa página comum). A busca de vídeos funciona normalmente.');
  }
  const prefs = await readStore(PREFS_KEY, {});
  const params = new URLSearchParams(location.search);
  $('site').value = params.get('site') || prefs.site || '';
  if (prefs.mode) $('web-form').elements.mode.value = prefs.mode;
  if (params.get('q')) $('web-form').elements.all.value = params.get('q');
  $('web-form').addEventListener('submit', onSubmit);
  $('clear-btn').addEventListener('click', () => {
    for (const n of ['all', 'phrase', 'any', 'exclude']) $('web-form').elements[n].value = '';
    $('web-form').elements.filetype.value = ''; $('web-form').elements.date.value = '';
    $('web-form').elements.all.focus();
  });
  $('grant-all').addEventListener('click', () => {
    if (!isExt) return;
    ext.permissions.request({ origins: ['*://*/*'] }).then((ok) => {
      clearNotices();
      notice(ok ? 'ok' : 'warn', ok ? 'Pronto: o Ibis pode ler qualquer site sem perguntar de novo. Dá para revogar nos ajustes da extensão.' : 'Permissão não concedida. O Firefox vai perguntar a cada site novo.');
    });
  });
  $('forget-all').addEventListener('click', async () => { await writeStore(SITES_KEY, {}); renderLearned(); });
  renderLearned();
  if (!$('site').value) $('site').focus();
}

init();
