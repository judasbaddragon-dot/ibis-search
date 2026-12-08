/*
 * wildcard/mapping.js — mapeamento de um site para o provedor Coringa.
 *
 * Um mapeamento diz ao Ibis onde cada campo mora num site:
 *   {
 *     domain: 'exemplo.com',                 // sem protocolo, sem www
 *     label: 'Exemplo',                      // nome exibido no seletor
 *     searchUrlTemplate: 'https://exemplo.com/busca?q={q}',
 *     item: 'article.resultado',             // bloco de cada resultado
 *     title: 'h2 a',                         // relativo ao bloco
 *     link: 'h2 a',
 *     category: '.categoria',
 *     tag: 'a.tag',
 *     author: '.autor',
 *     date: 'time',
 *     thumbnail: 'img',
 *     description: '.resumo',
 *     nextPage: 'a.next',                    // link da próxima página (opcional)
 *   }
 *
 * Só domain, searchUrlTemplate, item, title e link são obrigatórios.
 * O resto é opcional: o filtro campo a campo usa o que existir.
 * Salvo por domínio em browser.storage.local (ou localStorage no plano B),
 * na chave 'ibisWildcardMappings': { [domain]: mapping }.
 */

export const WILDCARD_KEY = 'ibisWildcardMappings';

export function normalizeDomain(input) {
  const s = String(input || '').trim().toLowerCase();
  if (!s) return '';
  try {
    const u = new URL(s.includes('://') ? s : `https://${s}`);
    return u.hostname.replace(/^www\./, '');
  } catch (_) {
    return s.replace(/^www\./, '').split('/')[0];
  }
}

export function domainOf(url) {
  try { return new URL(url).hostname.replace(/^www\./, ''); } catch (_) { return ''; }
}

/** Valida um mapeamento; devolve a lista de erros (vazia = válido). */
export function validateMapping(m) {
  const errors = [];
  if (!m || typeof m !== 'object') return ['mapeamento vazio'];
  if (!normalizeDomain(m.domain)) errors.push('domain: informe o domínio do site');
  const tpl = String(m.searchUrlTemplate || '');
  if (!tpl.includes('{q}')) errors.push('searchUrlTemplate: precisa conter {q} no lugar do termo buscado');
  else {
    try { new URL(tpl.replace('{q}', 'teste')); } catch (_) { errors.push('searchUrlTemplate: URL inválida'); }
  }
  for (const f of ['item', 'title', 'link']) {
    if (!String(m[f] || '').trim()) errors.push(`${f}: seletor obrigatório`);
  }
  return errors;
}

export function buildSearchUrl(mapping, query) {
  return String(mapping.searchUrlTemplate).replace('{q}', encodeURIComponent(query));
}

/** Store mínima: { get(), set(obj) }. Na extensão é storage.local. */
export function memoryStore(initial = {}) {
  let data = { ...initial };
  return {
    async get() { return { ...data }; },
    async set(next) { data = { ...next }; },
  };
}

export function browserStore() {
  const ext = globalThis.browser ?? (globalThis.chrome?.storage ? globalThis.chrome : null);
  if (ext?.storage?.local) {
    return {
      async get() { return (await ext.storage.local.get(WILDCARD_KEY))[WILDCARD_KEY] ?? {}; },
      async set(next) { await ext.storage.local.set({ [WILDCARD_KEY]: next }); },
    };
  }
  return {
    async get() { try { return JSON.parse(localStorage.getItem(WILDCARD_KEY) || '{}'); } catch (_) { return {}; } },
    async set(next) { localStorage.setItem(WILDCARD_KEY, JSON.stringify(next)); },
  };
}

export async function loadMappings(store = browserStore()) {
  return (await store.get()) || {};
}

export async function saveMapping(mapping, store = browserStore()) {
  const errors = validateMapping(mapping);
  if (errors.length) throw new Error(errors.join('; '));
  const all = await loadMappings(store);
  const domain = normalizeDomain(mapping.domain);
  all[domain] = { ...mapping, domain };
  await store.set(all);
  return all[domain];
}

export async function getMappingForDomain(domain, store = browserStore()) {
  const all = await loadMappings(store);
  return all[normalizeDomain(domain)] || null;
}

export async function removeMapping(domain, store = browserStore()) {
  const all = await loadMappings(store);
  delete all[normalizeDomain(domain)];
  await store.set(all);
}
