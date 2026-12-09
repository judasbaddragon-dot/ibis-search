/*
 * engine.js — motor da busca universal do Ibis Search (v2).
 *
 * Busca em QUALQUER site, sem API e sem chave:
 *   1. descobre como o site pesquisa (OpenSearch → formulário de busca →
 *      padrões comuns de endereço) e guarda a "receita" por domínio;
 *   2. baixa a página de resultados do próprio site e extrai os resultados
 *      com heurísticas genéricas (blocos repetidos com link e título);
 *   3. se o site não tem busca, ou a página só monta os resultados por
 *      JavaScript, cai para um buscador público em HTML com `site:`
 *      (DuckDuckGo → Bing → Mojeek);
 *   4. aplica no próprio aparelho os filtros de exclusão e frase exata.
 *
 * É um módulo puro: não usa `browser`, `fetch` nem `DOMParser` direto. Quem
 * usa injeta essas peças (a página da extensão usa as do Firefox; os testes
 * usam Node + jsdom). Assim o mesmo código roda nos dois lugares.
 */

// ---------- texto ----------
export const norm = (s) => String(s ?? '')
  .normalize('NFD').replace(/\p{M}/gu, '')
  .toLowerCase().replace(/\s+/g, ' ').trim();

export const clean = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();

/** Quebra "a, b "c d" e" em termos; aspas mantêm expressões juntas. */
export function splitTerms(input) {
  const out = [];
  const re = /"([^"]+)"|([^\s,;]+)/g;
  let m;
  while ((m = re.exec(String(input ?? '')))) {
    const t = clean(m[1] ?? m[2]);
    if (t && !/^or$/i.test(t)) out.push(t);
  }
  return out;
}

export const FILETYPES = ['pdf', 'doc', 'docx', 'xls', 'xlsx', 'ppt', 'pptx', 'odt', 'txt', 'csv', 'epub'];
export const DATES = ['d', 'w', 'm', 'y'];

/** Campos do formulário → estrutura usada pelo motor. */
export function parseFields(fields = {}) {
  const ft = clean(fields.filetype).toLowerCase().replace(/^\./, '');
  const date = clean(fields.date).toLowerCase();
  return {
    all: splitTerms(fields.all),
    phrase: clean(String(fields.phrase ?? '').replace(/"/g, '')),
    any: splitTerms(fields.any),
    exclude: splitTerms(fields.exclude),
    filetype: FILETYPES.includes(ft) ? ft : '',
    date: DATES.includes(date) ? date : '',
  };
}

export const hasPositive = (f) => Boolean(f.all.length || f.phrase || f.any.length);

const quoteIfNeeded = (t) => (/\s/.test(t) ? `"${t}"` : t);

/**
 * Consulta enviada à busca do PRÓPRIO site. Buscas de site raramente
 * entendem operadores, então vão só as palavras e a frase; o resto
 * (exclusões, "qualquer uma", frase exata) é conferido aqui no aparelho.
 * Se só "qualquer uma destas" foi preenchido, as palavras vão juntas.
 */
export function buildSiteQuery(f) {
  const parts = [...f.all];
  if (f.phrase) parts.push(`"${f.phrase}"`);
  const anyInQuery = !parts.length && f.any.length > 0;
  if (anyInQuery) parts.push(...f.any);
  return { q: parts.join(' '), anyInQuery };
}

/** Consulta com operadores para o buscador da web (modo `site:`). */
export function buildWebQuery(f, host) {
  const parts = [];
  if (host) parts.push(`site:${host}`);
  parts.push(...f.all.map(quoteIfNeeded));
  if (f.phrase) parts.push(`"${f.phrase}"`);
  if (f.any.length === 1) parts.push(quoteIfNeeded(f.any[0]));
  else if (f.any.length > 1) parts.push(f.any.map(quoteIfNeeded).join(' OR '));
  for (const x of f.exclude) parts.push(`-${quoteIfNeeded(x)}`);
  if (f.filetype) parts.push(`filetype:${f.filetype}`);
  return parts.join(' ');
}

// ---------- endereços ----------
const SECOND_LEVEL = new Set(['com', 'net', 'org', 'gov', 'edu', 'co', 'ac', 'nom', 'art', 'blog', 'app', 'dev', 'ind', 'inf', 'tv', 'eco']);

/** "www.loja.com.br" → "loja.com.br"; "pt.wikipedia.org" → "wikipedia.org". */
export function baseDomain(host) {
  const h = String(host || '').toLowerCase().replace(/\.$/, '');
  if (/^[\d.]+$/.test(h) || h === 'localhost') return h;
  const p = h.split('.');
  if (p.length <= 2) return h;
  const tld = p[p.length - 1];
  const sld = p[p.length - 2];
  if (tld.length === 2 && SECOND_LEVEL.has(sld)) return p.slice(-3).join('.');
  return p.slice(-2).join('.');
}

export const sameSite = (a, b) => baseDomain(a) === baseDomain(b);

/** Aceita "example.com", "www.example.com/blog" ou URL completa. */
export function normalizeSite(input) {
  let s = clean(input);
  if (!s) throw engineError('badSite', 'Digite o endereço de um site (ex.: wikipedia.org).');
  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(s)) s = `https://${s.replace(/^\/+/, '')}`;
  let u;
  try { u = new URL(s); } catch (_) { throw engineError('badSite', `Endereço inválido: ${input}`); }
  if (!/^https?:$/.test(u.protocol) || !u.hostname.includes('.') && u.hostname !== 'localhost') {
    throw engineError('badSite', `Endereço inválido: ${input}`);
  }
  u.hash = '';
  const host = u.hostname.toLowerCase();
  return {
    url: u.href,
    origin: u.origin,
    host,
    key: host.replace(/^www\./, ''), // chave do cache por domínio
    base: baseDomain(host),
  };
}

/** Origens que a extensão pede ao Firefox para este site. */
export function siteOrigins(site) {
  const out = new Set([`*://${site.host}/*`]);
  if (site.base && site.base !== site.host) out.add(`*://*.${site.base}/*`);
  out.add(`*://${site.base}/*`);
  return [...out];
}

export function engineError(reason, message) {
  const e = new Error(message);
  e.reason = reason;
  return e;
}

// ---------- descoberta ----------
const QUERY_NAMES = ['q', 's', 'query', 'search', 'search_query', 'searchterm', 'searchtext', 'keyword', 'keywords', 'k', 'term', 'terms', 'text', 'w', 'busca', 'termo', 'pesquisa', 'kw', 'qs', 'ft', 'search_api_fulltext'];
const SEARCHY = /search|busca|pesquis|procur|suche|recherche|buscar|find|query/i;

/** Troca os marcadores do OpenSearch / da receita pela consulta. */
export function fillTemplate(template, q) {
  // MediaWiki (Wikipédia e milhares de wikis): sem fulltext=1 a busca pula
  // direto para o artigo de mesmo título em vez de listar os resultados.
  if (/index\.php\?.*\bsearch=\{searchTerms\}/.test(template) && !/fulltext=/.test(template)) template += '&fulltext=1';
  return template
    .replace(/\{searchTerms\}/g, encodeURIComponent(q).replace(/%20/g, '+'))
    .replace(/\{startPage\??\}/g, '1')
    .replace(/\{startIndex\??\}/g, '0')
    .replace(/\{count\??\}/g, '20')
    .replace(/\{language\??\}/g, 'pt-BR')
    .replace(/\{(inputEncoding|outputEncoding)\??\}/g, 'UTF-8')
    .replace(/\{[^}]+\?\}/g, '');
}

/** <link rel="search" type="application/opensearchdescription+xml"> */
export function findOpenSearchLink(doc, baseUrl) {
  for (const l of doc.querySelectorAll('link[rel~="search" i]')) {
    const type = (l.getAttribute('type') || '').toLowerCase();
    const href = l.getAttribute('href');
    if (href && (!type || type.includes('opensearch'))) {
      try { return new URL(href, baseUrl).href; } catch (_) { /* ignora */ }
    }
  }
  return '';
}

/** Lê o template de resultados HTML de um descritor OpenSearch. */
export function parseOpenSearch(xmlDoc, baseUrl) {
  const urls = [...xmlDoc.getElementsByTagName('*')].filter((n) => (n.localName || n.nodeName).toLowerCase() === 'url');
  const pick = urls.find((u) => /text\/html/i.test(u.getAttribute('type') || '') && (u.getAttribute('method') || 'get').toLowerCase() === 'get')
    || urls.find((u) => !u.getAttribute('type') && (u.getAttribute('method') || 'get').toLowerCase() === 'get');
  if (!pick) return '';
  let t = pick.getAttribute('template') || '';
  if (!t.includes('{searchTerms}')) return '';
  // Parâmetros extras como <Param name="x" value="y"/>
  const params = [...pick.getElementsByTagName('*')].filter((n) => /param/i.test(n.localName || n.nodeName));
  if (params.length) {
    const extra = params.map((p) => `${encodeURIComponent(p.getAttribute('name'))}=${p.getAttribute('value')}`).join('&');
    t += (t.includes('?') ? '&' : '?') + extra;
  }
  try { return decodeURIComponent(new URL(t.replace(/\{searchTerms\}/g, 'IBISQ'), baseUrl).href).replace(/IBISQ/g, '{searchTerms}'); } catch (_) { return ''; }
}

/** Procura o formulário de busca (GET) e monta um template com ele. */
export function findSearchForm(doc, baseUrl) {
  let best = null;
  for (const form of doc.querySelectorAll('form')) {
    const method = (form.getAttribute('method') || 'get').toLowerCase();
    if (method !== 'get') continue;
    const inputs = [...form.querySelectorAll('input')];
    const textInputs = inputs.filter((i) => ['search', 'text', ''].includes((i.getAttribute('type') || '').toLowerCase()) && i.getAttribute('name'));
    if (!textInputs.length) continue;
    const action = form.getAttribute('action') || '';
    const formHint = SEARCHY.test(`${action} ${form.id} ${form.className} ${form.getAttribute('role') || ''} ${form.getAttribute('aria-label') || ''}`);
    let input = null; let score = 0;
    for (const i of textInputs) {
      const name = i.getAttribute('name').toLowerCase();
      let s = 0;
      if ((i.getAttribute('type') || '').toLowerCase() === 'search') s += 4;
      if (QUERY_NAMES.includes(name)) s += 3;
      if (SEARCHY.test(`${name} ${i.id} ${i.getAttribute('placeholder') || ''} ${i.getAttribute('aria-label') || ''} ${i.className}`)) s += 2;
      if (s > score) { score = s; input = i; }
    }
    if (!input) continue;
    if (formHint) score += 3;
    if (form.closest('[role="search"]') || form.getAttribute('role') === 'search') score += 3;
    if (score < 3) continue;
    if (textInputs.length > 2) score -= 2; // provável formulário de contato/login
    if (form.querySelector('input[type="password"], input[type="email"], textarea')) continue;
    if (!best || score > best.score) best = { form, input, score };
  }
  if (!best) return '';
  let actionUrl;
  try { actionUrl = new URL(best.form.getAttribute('action') || baseUrl, baseUrl); } catch (_) { return ''; }
  if (!/^https?:$/.test(actionUrl.protocol)) return '';
  actionUrl.hash = '';
  const qname = best.input.getAttribute('name');
  const pairs = [];
  for (const [k, v] of actionUrl.searchParams) if (k !== qname) pairs.push(`${encodeURIComponent(k)}=${encodeURIComponent(v)}`);
  for (const h of best.form.querySelectorAll('input[type="hidden"][name], select[name]')) {
    const name = h.getAttribute('name');
    if (!name || name === qname) continue;
    let value = h.getAttribute('value') || '';
    if (h.tagName.toLowerCase() === 'select') {
      const opt = h.querySelector('option[selected]') || h.querySelector('option');
      value = opt ? (opt.getAttribute('value') ?? opt.textContent) : '';
    }
    if (/csrf|token|nonce|authenticity/i.test(name)) continue;
    pairs.push(`${encodeURIComponent(name)}=${encodeURIComponent(value)}`);
  }
  pairs.push(`${encodeURIComponent(qname)}={searchTerms}`);
  const uniq = [...new Set(pairs)].filter((p) => !/^(sid|session|sessionid|phpsessid)=/i.test(p));
  pairs.length = 0; pairs.push(...uniq);
  return `${actionUrl.origin}${actionUrl.pathname}?${pairs.join('&')}`;
}

/** Padrões comuns, em ordem de chance (WordPress primeiro se a página indicar). */
export function patternTemplates(doc, origin) {
  const html = doc?.documentElement?.outerHTML?.slice(0, 400000) || '';
  const wp = /wp-content|wp-includes|wordpress/i.test(html);
  const list = [
    `${origin}/search?q={searchTerms}`,
    `${origin}/?s={searchTerms}`,
    `${origin}/search?query={searchTerms}`,
    `${origin}/search/?q={searchTerms}`,
    `${origin}/busca?q={searchTerms}`,
    `${origin}/busca/?q={searchTerms}`,
    `${origin}/pesquisa?q={searchTerms}`,
    `${origin}/?q={searchTerms}`,
  ];
  if (wp) list.unshift(list.splice(1, 1)[0]);
  return list;
}

// ---------- extração genérica dos resultados ----------
const NOISE_SEL = 'script,style,noscript,template,svg,iframe,nav,footer,aside,dialog,[role="navigation"],[role="contentinfo"],[role="banner"],[role="complementary"],[aria-hidden="true"],[hidden]';
const NOISE_RE = /(^|[\s_-])(nav|navbar|navigation|menu|megamenu|footer|breadcrumbs?|sidebar|cookies?|consent|pagination|pager|social|share|sharing|skip|masthead|topbar|newsletter|modal|popup|advert|ads|promo-bar|header-nav|site-header|site-footer|toolbar|filters?|facets?|sort)($|[\s_-])/i;
const BAD_URL = /(^|\/)(login|signin|sign-in|signup|register|cart|carrinho|checkout|account|minha-conta|wishlist|feed|rss)(\/|$|\?)|[?&](page|paged|pg|p|start|offset|sort|order|orderby)=|\/page\/\d+|\.(css|js|json|xml|png|jpe?g|gif|webp|svg|ico)(\?|$)|^javascript:|^mailto:|^tel:/i;
const HEADINGS = 'h1,h2,h3,h4,h5,h6,[role="heading"]';
const SNIPPET_SEL = '[class*="snippet" i],[class*="excerpt" i],[class*="desc" i],[class*="summary" i],[class*="searchresult" i],[class*="teaser" i],[class*="abstract" i],p';

function classSig(el) {
  const cls = (el.getAttribute('class') || '').split(/\s+/)
    .filter((c) => c && !/\d{2,}|active|selected|first|last|odd|even|hover|^is-|^has-|visible/i.test(c))
    .map((c) => c.replace(/\d+/g, '#')).sort().slice(0, 3);
  return `${el.tagName.toLowerCase()}.${cls.join('.')}`;
}

function textOf(el) { return clean(el?.textContent || ''); }

function linkText(a) {
  return clean(a.textContent) || clean(a.getAttribute('title')) || clean(a.getAttribute('aria-label'))
    || clean(a.querySelector('img[alt]')?.getAttribute('alt'));
}

function pickRoot(doc) {
  return doc.querySelector('main, [role="main"]')
    || doc.querySelector('#content, #main, #main-content, .main-content, #primary, .content, #results, .results')
    || doc.body || doc.documentElement;
}

function stripNoise(doc, root) {
  const total = Math.max(1, textOf(doc.body).length);
  for (const el of [...root.querySelectorAll(NOISE_SEL)]) {
    if (el.isConnected && el !== root) el.remove();
  }
  // header fora de artigos/itens é cabeçalho do site
  for (const el of [...root.querySelectorAll('header')]) {
    if (el.isConnected && !el.closest('article, li, [class*="result" i], [class*="item" i], [class*="card" i]')) el.remove();
  }
  for (const el of [...root.querySelectorAll('[class],[id]')]) {
    if (!el.isConnected || el === root) continue;
    const tag = el.tagName.toLowerCase();
    if (tag === 'body' || tag === 'main' || tag === 'html') continue;
    const sig = `${el.getAttribute('id') || ''} ${el.getAttribute('class') || ''}`;
    if (!NOISE_RE.test(sig)) continue;
    if (/result|item|product|post|card|entry|hit/i.test(sig) && !/nav|menu|footer|breadcrumb|pagination/i.test(sig)) continue;
    if (textOf(el).length > total * 0.6) continue; // nunca apaga o "miolo" inteiro
    el.remove();
  }
}

function resolveHref(a, pageUrl) {
  const raw = a.getAttribute('href');
  if (!raw || raw.startsWith('#')) return '';
  try {
    const u = new URL(raw, pageUrl);
    if (!/^https?:$/.test(u.protocol)) return '';
    u.hash = '';
    for (const k of [...u.searchParams.keys()]) if (/^(utm_\w+|_pos|_sid|_ss|fbclid|gclid|ref_src)$/i.test(k)) u.searchParams.delete(k);
    return u.href;
  } catch (_) { return ''; }
}

/**
 * Extrai resultados de uma página qualquer.
 * Ideia: resultados de busca são BLOCOS REPETIDOS (mesma tag e classe,
 * lado a lado) que têm um link para dentro do site, de preferência num
 * título, e um pouco de texto além do link. Menus têm blocos repetidos
 * também, mas quase só com o texto do link; por isso a pontuação premia
 * título e "texto extra".
 */
export function extractResults(doc, pageUrl, siteHost, opts = {}) {
  const root = pickRoot(doc);
  if (!root) return [];
  stripNoise(doc, root);
  const pageNoHash = (() => { try { const u = new URL(pageUrl); u.hash = ''; return u.href; } catch (_) { return pageUrl; } })();
  const groups = new Map();

  for (const a of root.querySelectorAll('a[href]')) {
    const url = resolveHref(a, pageUrl);
    if (!url || url === pageNoHash) continue;
    let u;
    try { u = new URL(url); } catch (_) { continue; }
    if (siteHost && !sameSite(u.hostname, siteHost) && !opts.allowExternal) continue;
    if (BAD_URL.test(url) || (u.pathname === '/' && !u.search)) continue;
    if (opts.searchPath && u.pathname === opts.searchPath && u.search) continue; // outras buscas
    const text = linkText(a);
    const inHeading = Boolean(a.closest(HEADINGS) || a.querySelector(HEADINGS));
    if (!inHeading && text.length < 12) continue;
    if (text.length < 3) continue;

    // sobe até achar o bloco que se repete entre irmãos
    let el = a; let block = null; let parent = null;
    for (let depth = 0; depth < 9 && el && el !== root; depth += 1) {
      const p = el.parentElement;
      if (!p) break;
      const sig = classSig(el);
      let same = 0;
      for (const c of p.children) if (classSig(c) === sig) same += 1;
      if (same >= 2) { block = el; parent = p; break; }
      el = p;
    }
    if (!block) continue;
    let key = groups.get(parent);
    if (!key) { key = new Map(); groups.set(parent, key); }
    const sig = classSig(block);
    let g = key.get(sig);
    if (!g) { g = { parent, sig, blocks: new Map() }; key.set(sig, g); }
    const list = g.blocks.get(block) || [];
    list.push({ a, url, text, inHeading });
    g.blocks.set(block, list);
  }

  let best = null;
  for (const bySig of groups.values()) {
    for (const g of bySig.values()) {
      const items = [];
      const seen = new Set();
      for (const [block, links] of g.blocks) {
        const main = links.find((l) => l.inHeading) || links.slice().sort((x, y) => y.text.length - x.text.length)[0];
        if (seen.has(main.url)) continue;
        seen.add(main.url);
        items.push({ block, main });
      }
      if (items.length < 2) continue;
      let head = 0; let extra = 0;
      for (const it of items) {
        if (it.main.inHeading) head += 1;
        extra += Math.min(250, Math.max(0, textOf(it.block).length - it.main.text.length));
      }
      const n = items.length;
      const score = n * (1 + (2 * head) / n + (extra / n) / 80) + Math.min(n, 30) * 0.2;
      if (!best || score > best.score) best = { score, items, avgExtra: extra / n, headRatio: head / n };
    }
  }
  if (!best) return [];
  // grupo que parece menu: sem títulos e quase sem texto além dos links
  if (best.headRatio < 0.3 && best.avgExtra < 15 && best.items.length < 4) return [];

  return best.items.slice(0, opts.limit || 50).map(({ block, main }) => {
    const heading = main.a.closest(HEADINGS) || main.a.querySelector(HEADINGS) || block.querySelector(HEADINGS);
    const headingFits = heading && (heading.contains(main.a) || main.a.contains(heading));
    const title = clean((headingFits ? textOf(heading) : '') || main.text).slice(0, 220);
    let snippet = '';
    for (const s of block.querySelectorAll(SNIPPET_SEL)) {
      const t = textOf(s);
      if (t.length > 25 && t !== title && !s.contains(main.a)) { snippet = t; break; }
    }
    if (!snippet) {
      const all = textOf(block);
      snippet = clean(all.replace(title, ' '));
      if (snippet.length < 25 && /^(read more|leia mais|saiba mais|ver mais|continue reading|mais|more)\b/i.test(snippet)) snippet = '';
    }
    const time = block.querySelector('time[datetime]')?.getAttribute('datetime') || '';
    return { title, url: main.url, snippet: snippet.slice(0, 320), date: time };
  });
}

/** Página única (o site abriu direto um artigo em vez da lista). */
export function pageAsResult(doc, url) {
  const title = clean(doc.querySelector('meta[property="og:title"]')?.getAttribute('content')) || clean(doc.title) || url;
  const desc = clean(doc.querySelector('meta[name="description"]')?.getAttribute('content'))
    || clean(doc.querySelector('meta[property="og:description"]')?.getAttribute('content'))
    || clean(doc.querySelector('main p, article p, #content p, p')?.textContent);
  return { title: title.slice(0, 220), url, snippet: desc.slice(0, 320), date: '' };
}

// ---------- buscadores da web (modo `site:`) ----------
const DATE_DDG = { d: 'd', w: 'w', m: 'm', y: 'y' };
const DATE_BING = { d: 'ex1:"ez1"', w: 'ex1:"ez2"', m: 'ex1:"ez3"' };

function decodeBing(href) {
  try {
    const u = new URL(href);
    if (!/bing\.com$/.test(u.hostname) || !u.pathname.startsWith('/ck/')) return href;
    let v = u.searchParams.get('u') || '';
    if (v.startsWith('a1')) v = v.slice(2);
    const b64 = v.replace(/-/g, '+').replace(/_/g, '/');
    const pad = b64 + '='.repeat((4 - (b64.length % 4)) % 4);
    const out = typeof atob === 'function' ? atob(pad) : Buffer.from(pad, 'base64').toString('binary');
    return /^https?:\/\//.test(out) ? out : href;
  } catch (_) { return href; }
}

export const WEB_ENGINES = [
  {
    id: 'duckduckgo',
    label: 'DuckDuckGo',
    origin: 'https://html.duckduckgo.com/*',
    url: (q, f) => `https://html.duckduckgo.com/html/?q=${encodeURIComponent(q)}&kl=br-pt${f.date ? `&df=${DATE_DDG[f.date]}` : ''}`,
    blocked: (html) => /anomaly-modal|challenge-form|Unfortunately, bots use DuckDuckGo/i.test(html),
    parse(doc) {
      const out = [];
      for (const r of doc.querySelectorAll('.result, .web-result')) {
        if (r.matches('.result--ad, .result--ad--small') || r.querySelector('.badge--ad')) continue;
        const a = r.querySelector('a.result__a');
        if (!a) continue;
        let href = a.getAttribute('href') || '';
        try {
          const u = new URL(href, 'https://duckduckgo.com');
          href = u.searchParams.get('uddg') || u.href;
        } catch (_) { continue; }
        out.push({ title: clean(a.textContent), url: href, snippet: clean(r.querySelector('.result__snippet')?.textContent) });
      }
      return out;
    },
  },
  {
    id: 'duckduckgo-lite',
    label: 'DuckDuckGo Lite',
    origin: 'https://lite.duckduckgo.com/*',
    url: (q, f) => `https://lite.duckduckgo.com/lite/?q=${encodeURIComponent(q)}&kl=br-pt${f.date ? `&df=${DATE_DDG[f.date]}` : ''}`,
    blocked: (html) => /anomaly-modal|challenge-form|Unfortunately, bots use DuckDuckGo/i.test(html),
    parse(doc) {
      const out = [];
      for (const a of doc.querySelectorAll('a.result-link')) {
        let href = a.getAttribute('href') || '';
        try {
          const u = new URL(href, 'https://duckduckgo.com');
          href = u.searchParams.get('uddg') || u.href;
        } catch (_) { continue; }
        if (/duckduckgo\.com\/y\.js/.test(href)) continue; // anúncio
        let row = a.closest('tr'); let snippet = '';
        for (let i = 0; i < 3 && row; i += 1) {
          row = row.nextElementSibling;
          const td = row?.querySelector('td.result-snippet');
          if (td) { snippet = clean(td.textContent); break; }
        }
        out.push({ title: clean(a.textContent), url: href, snippet });
      }
      return out;
    },
  },
  {
    id: 'bing',
    label: 'Bing',
    origin: 'https://www.bing.com/*',
    url: (q, f) => `https://www.bing.com/search?q=${encodeURIComponent(q)}&setlang=pt-BR&cc=BR${f.date && DATE_BING[f.date] ? `&filters=${encodeURIComponent(DATE_BING[f.date])}` : ''}`,
    blocked: (html) => /captcha|\/challenge\//i.test(html) && !/b_algo/.test(html),
    parse(doc) {
      const out = [];
      for (const r of doc.querySelectorAll('#b_results > li.b_algo')) {
        const a = r.querySelector('h2 a');
        if (!a) continue;
        out.push({
          title: clean(a.textContent),
          url: decodeBing(a.getAttribute('href') || ''),
          snippet: clean(r.querySelector('.b_caption p, p.b_lineclamp2, p.b_lineclamp3, p.b_lineclamp4, .b_algoSlug, p')?.textContent).replace(/^\S+\s·\s/, ''),
        });
      }
      return out;
    },
  },
  {
    id: 'mojeek',
    label: 'Mojeek',
    origin: 'https://www.mojeek.com/*',
    url: (q, f) => `https://www.mojeek.com/search?q=${encodeURIComponent(q)}${f.date ? `&since=${{ d: 'day', w: 'week', m: 'month', y: 'year' }[f.date]}` : ''}`,
    blocked: (html) => /captcha|403 - Forbidden/i.test(html) && !/results-standard/.test(html),
    parse(doc) {
      const out = [];
      for (const r of doc.querySelectorAll('ul.results-standard > li')) {
        const a = r.querySelector('a.title, h2 a');
        if (!a) continue;
        out.push({ title: clean(a.textContent), url: a.getAttribute('href') || '', snippet: clean(r.querySelector('p.s')?.textContent) });
      }
      return out;
    },
  },
];

export const ENGINE_ORIGINS = WEB_ENGINES.map((e) => e.origin);

// ---------- filtros no aparelho ----------
export function applyFilters(results, f, { anyInQuery = false } = {}) {
  const kept = []; const dropped = [];
  const phrase = norm(f.phrase);
  const excl = f.exclude.map(norm).filter(Boolean);
  const any = anyInQuery ? [] : f.any.map(norm).filter(Boolean);
  const cutoff = f.date ? Date.now() - ({ d: 1, w: 7, m: 31, y: 366 }[f.date]) * 86400000 : 0;
  for (const r of results) {
    let path = r.url;
    try { path = decodeURIComponent(new URL(r.url).pathname); } catch (_) { /* usa a URL crua */ }
    const hay = norm(`${r.title} ${r.snippet} ${path.replace(/[-_/]+/g, ' ')}`);
    let why = '';
    const hit = excl.find((x) => hay.includes(x));
    if (hit) why = `contém “${hit}”`;
    else if (phrase && !hay.includes(phrase)) why = 'sem a frase exata no título/trecho';
    else if (any.length && !any.some((x) => hay.includes(x))) why = 'nenhuma das palavras de “qualquer uma”';
    else if (f.filetype && !new RegExp(`\\.${f.filetype}(\\?|$)`, 'i').test(r.url)) why = `não é .${f.filetype}`;
    else if (cutoff && r.date && !Number.isNaN(Date.parse(r.date)) && Date.parse(r.date) < cutoff) why = 'mais antigo que o período';
    if (why) dropped.push({ ...r, why }); else kept.push(r);
  }
  return { kept, dropped };
}

/** Quantos resultados têm pelo menos uma das palavras buscadas. */
export function relevantCount(items, f) {
  const words = [...f.all, ...f.any, ...f.phrase.split(/\s+/)]
    .flatMap((t) => norm(t).split(' ')).filter((w) => w.length >= 3);
  if (!words.length) return items.length;
  let n = 0;
  for (const r of items) {
    let path = r.url;
    try { path = decodeURIComponent(new URL(r.url).pathname + new URL(r.url).search); } catch (_) { /* crua */ }
    const hay = norm(`${r.title} ${r.snippet} ${path.replace(/[-_/+]+/g, ' ')}`);
    if (words.some((w) => hay.includes(w))) n += 1;
  }
  return n;
}

/** Página de verificação anti-robô (Cloudflare, Anubis, DataDome…). */
export function isChallenge(r) {
  const head = String(r.text || '').slice(0, 6000);
  return /<title>\s*(just a moment|attention required|loading\.\.\.|making sure you're not a bot|access denied|um momento)/i.test(head)
    || /anubis\/api\/make_challenge|cf-chl-|challenge-platform|captcha-delivery\.com|_Incapsula_Resource/i.test(head);
}

// ---------- o motor ----------
/**
 * deps:
 *   fetchPage(url) → { ok, status, url (final), text, contentType }
 *   parseHTML(text, url) → Document
 *   parseXML(text) → Document
 *   cache: { get(key), set(key, value), remove(key) } (pode ser async)
 *   log(msg) opcional
 */
export function createEngine(deps) {
  const log = deps.log || (() => {});
  const cache = deps.cache || { get: () => null, set: () => {}, remove: () => {} };

  async function getDoc(url) {
    const r = await deps.fetchPage(url);
    if (isChallenge(r)) throw engineError('challenge', `${new URL(url).hostname} pediu uma verificação anti-robô (HTTP ${r.status})`);
    if (!r.ok) throw engineError('http', `HTTP ${r.status} em ${url}`);
    if (r.contentType && !/html|xml|text\/plain/i.test(r.contentType)) throw engineError('notHtml', `Resposta não é HTML (${r.contentType})`);
    return { doc: deps.parseHTML(r.text, r.url || url), finalUrl: r.url || url, text: r.text };
  }

  /** Aprende como o site pesquisa. Devolve a receita (sem testar padrões). */
  async function discover(site) {
    log(`descobrindo ${site.url}`);
    let home;
    try { home = await getDoc(site.url); } catch (e) {
      if (site.url !== `${site.origin}/`) {
        try { home = await getDoc(`${site.origin}/`); } catch (_) { /* segue */ }
      }
      if (!home) return { method: 'none', templates: [], error: e.message };
    }
    const finalOrigin = new URL(home.finalUrl).origin;
    const osHref = findOpenSearchLink(home.doc, home.finalUrl);
    if (osHref) {
      try {
        const r = await deps.fetchPage(osHref);
        if (r.ok) {
          const t = parseOpenSearch(deps.parseXML(r.text), osHref);
          if (t && /^https?:/.test(t)) return { method: 'opensearch', templates: [t], homeDoc: home.doc, origin: finalOrigin };
        }
      } catch (e) { log(`opensearch falhou: ${e.message}`); }
    }
    const formT = findSearchForm(home.doc, home.finalUrl);
    if (formT) return { method: 'form', templates: [formT], homeDoc: home.doc, origin: finalOrigin };
    return { method: 'pattern', templates: patternTemplates(home.doc, finalOrigin) };
  }

  async function webSearch(site, f, reason) {
    const q = buildWebQuery(f, site.key);
    const tried = [];
    for (const eng of WEB_ENGINES) {
      if (deps.engines && !deps.engines.includes(eng.id)) continue;
      const url = eng.url(q, f);
      try {
        const r = await deps.fetchPage(url);
        if (!r.ok) { tried.push(`${eng.label}: HTTP ${r.status}`); continue; }
        if (eng.blocked(r.text)) { tried.push(`${eng.label}: bloqueou (verificação anti-robô)`); continue; }
        const doc = deps.parseHTML(r.text, r.url || url);
        const items = eng.parse(doc)
          .filter((x) => x.url && /^https?:/.test(x.url))
          .filter((x) => { try { return sameSite(new URL(x.url).hostname, site.host); } catch (_) { return false; } })
          .map((x) => ({ ...x, date: '' }));
        if (items.length) return { method: 'web', engine: eng.id, engineLabel: eng.label, query: q, searchUrl: url, items, reason, tried };
        tried.push(`${eng.label}: 0 resultados`);
      } catch (e) { tried.push(`${eng.label}: ${e.message}`); }
    }
    return { method: 'web', engine: '', engineLabel: '', query: q, searchUrl: '', manualUrl: `https://duckduckgo.com/?q=${encodeURIComponent(q)}`, items: [], reason, tried };
  }

  async function trySite(site, f, recipe) {
    const { q, anyInQuery } = buildSiteQuery(f);
    for (const template of recipe.templates) {
      const url = fillTemplate(template, q);
      let page;
      try { page = await getDoc(url); } catch (e) { log(`${url}: ${e.message}`); continue; }
      const finalU = new URL(page.finalUrl);
      if (!sameSite(finalU.hostname, site.host)) { log(`${url}: redirecionou para fora`); continue; }
      let searchPath = '';
      try { searchPath = new URL(url).pathname; } catch (_) { /* nada */ }
      const items = extractResults(page.doc, page.finalUrl, site.host, { searchPath });
      const reqU = new URL(url);
      const redirected = finalU.pathname !== reqU.pathname && !finalU.search
        && !/search|busca|pesquis|procura|suche|recherche/i.test(finalU.pathname);
      if (redirected) {
        // abriu direto uma página (ex.: Wikipédia quando o título bate)
        const one = pageAsResult(page.doc, page.finalUrl);
        if (relevantCount([one], f)) return { template, url, items: [one], direct: true, anyInQuery };
      }
      // Sites que ignoram o parâmetro devolvem a página inicial: nenhum
      // resultado tem as palavras buscadas. Isso não conta como resultado.
      const rel = relevantCount(items, f);
      if (items.length && rel >= Math.max(1, Math.ceil(items.length * 0.25))) return { template, url, items, anyInQuery };
      if (items.length) log(`${url}: ${items.length} itens, nenhum com as palavras (site ignorou a busca?)`);
      if (recipe.method !== 'pattern') return { template, url, items: [], anyInQuery, empty: true, ignored: items.length > 0 };
    }
    return null;
  }

  /**
   * mode: 'auto' (site, depois web) | 'site' | 'web'
   */
  async function search(siteInput, fields, { mode = 'auto', refresh = false } = {}) {
    const site = typeof siteInput === 'string' ? normalizeSite(siteInput) : siteInput;
    const f = parseFields(fields);
    if (!hasPositive(f)) throw engineError('noTerms', 'Preencha pelo menos um campo: todas estas palavras, frase exata ou qualquer uma destas.');
    const notes = [];
    let siteRes = null; let recipe = null;

    const wantSite = mode !== 'web' && !f.filetype;
    if (mode !== 'web' && f.filetype) notes.push('Tipo de arquivo só funciona pelo buscador da web; a busca do site foi pulada.');

    if (wantSite) {
      recipe = refresh ? null : await cache.get(site.key);
      if (recipe) recipe = { ...recipe, cached: true };
      else {
        recipe = await discover(site);
      }
      if (recipe.method !== 'none') {
        siteRes = await trySite(site, f, recipe);
        // OpenSearch/formulário não renderam: tenta os padrões comuns também
        // (ex.: formulário que só funciona com JavaScript, mas o ?s= do WordPress responde).
        if ((!siteRes || !siteRes.items.length) && recipe.method !== 'pattern' && !recipe.cached) {
          const first = siteRes;
          const pat = { method: 'pattern', templates: patternTemplates(recipe.homeDoc, recipe.origin || site.origin).filter((t) => !recipe.templates.includes(t)) };
          const alt = await trySite(site, f, pat);
          if (alt && alt.items.length) { siteRes = alt; recipe = { ...pat, via: recipe.method }; } else siteRes = first;
        }
        // Só guarda a receita que de fato trouxe resultados.
        if (siteRes && siteRes.items.length && !recipe.cached) {
          await cache.set(site.key, { method: recipe.method, templates: [siteRes.template], learnedAt: new Date().toISOString() });
        }
      }
    }

    const methodLabel = (m) => ({ opensearch: 'OpenSearch', form: 'formulário de busca', pattern: 'padrão de endereço' }[m] || m);

    if (siteRes && siteRes.items.length) {
      const { kept, dropped } = applyFilters(siteRes.items, f, { anyInQuery: siteRes.anyInQuery });
      const out = {
        site, method: 'site', discovery: recipe.method, discoveryLabel: methodLabel(recipe.method), cached: Boolean(recipe.cached),
        query: buildSiteQuery(f).q, searchUrl: siteRes.url, direct: Boolean(siteRes.direct), results: kept, dropped, notes,
      };
      if (siteRes.direct) notes.push('O site abriu direto uma página em vez de uma lista; somei resultados do buscador da web.');
      if (!siteRes.direct && (kept.length || mode === 'site')) return out;
      if (mode === 'site') return out;
      // direto ou tudo filtrado: completa com a web
      const web = await webSearch(site, f, siteRes.direct ? 'direct' : 'filtered');
      const wf = applyFilters(web.items, f);
      const seen = new Set(kept.map((r) => r.url));
      out.results = [...kept, ...wf.kept.filter((r) => !seen.has(r.url)).map((r) => ({ ...r, via: web.engineLabel }))];
      out.dropped = [...dropped, ...wf.dropped];
      out.web = { engine: web.engine, engineLabel: web.engineLabel, query: web.query, searchUrl: web.searchUrl, tried: web.tried };
      return out;
    }

    if (mode === 'site') {
      return {
        site, method: 'site', discovery: recipe?.method || 'none', discoveryLabel: methodLabel(recipe?.method || 'none'),
        query: buildSiteQuery(f).q, searchUrl: siteRes?.url || '', results: [], dropped: [], notes: [...notes, siteReason(recipe, siteRes)],
      };
    }

    let reason = 'chosen';
    if (wantSite) {
      reason = !recipe || recipe.method === 'none' ? 'unreachable' : siteRes?.empty ? 'empty' : 'noSearch';
      notes.push(siteReason(recipe, siteRes));
    }
    const web = await webSearch(site, f, reason);
    const { kept, dropped } = applyFilters(web.items, f);
    if (!web.items.length && web.tried.length) notes.push(`Buscadores tentados: ${web.tried.join('; ')}.`);
    return {
      site, method: 'web', engine: web.engine, engineLabel: web.engineLabel, discovery: recipe?.method || '', discoveryLabel: methodLabel(recipe?.method || ''),
      query: web.query, searchUrl: web.searchUrl, manualUrl: web.manualUrl || '', siteSearchUrl: siteRes?.url || '', results: kept, dropped, notes, tried: web.tried,
    };
  }

  function siteReason(recipe, siteRes) {
    if (!recipe || recipe.method === 'none') return `Não consegui ler o site${recipe?.error ? ` (${recipe.error})` : ''}.`;
    if (siteRes?.ignored) return 'A busca do site devolveu uma página sem as palavras buscadas (o site parece ignorar a busca por endereço).';
    if (siteRes?.empty) return 'A busca do site respondeu, mas sem resultados legíveis (o site pode montar a lista por JavaScript, ou não achou nada).';
    if (recipe.method === 'pattern') return 'Não achei a busca do site (nem OpenSearch, nem formulário, nem endereços comuns).';
    return 'A busca do site não respondeu.';
  }

  return { discover, search, webSearch };
}
