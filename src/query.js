/*
 * query.js — monta a busca a partir dos campos do formulário e filtra os
 * resultados no próprio navegador.
 *
 * Funções puras (sem acesso a rede nem ao DOM), por isso dá para testar com
 * `npm test` (veja tests/query.test.mjs).
 *
 * Campos do formulário:
 *   title    → termos que precisam aparecer no TÍTULO
 *   general  → termos que precisam aparecer na DESCRIÇÃO ou no AUTOR (canal)
 *   exclude  → termos que NÃO podem aparecer em lugar nenhum
 *   exact    → frase exata (no título ou na descrição)
 *
 * A API de busca (search.list) só aceita um texto livre `q`. Ela entende
 * "-termo" (excluir), "a|b" (ou) e aspas, mas NÃO deixa escolher em qual
 * campo cada termo deve aparecer. Por isso fazemos em duas etapas:
 *   1. buildQuery(): junta tudo num `q` que já traz resultados próximos;
 *   2. matchesFilters(): confere cada resultado de verdade, campo a campo.
 */

/**
 * Separa um texto em termos. Trechos entre aspas viram um termo só.
 * Vírgulas e espaços separam termos.  Ex.: `gato, "bom dia" -x` →
 * ["gato", "bom dia", "-x"]
 */
export function tokenize(text) {
  const out = [];
  if (!text) return out;
  const re = /"([^"]+)"|([^\s,"]+)/g;
  let m;
  while ((m = re.exec(String(text))) !== null) {
    const term = (m[1] ?? m[2]).trim();
    if (term) out.push(term);
  }
  return out;
}

/** Remove acentos e caixa para comparar: "Ação" → "acao". */
export function normalize(text) {
  return String(text ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

function quoteIfNeeded(term) {
  return /\s/.test(term) ? `"${term}"` : term;
}

/** Tira o "-" inicial que o usuário possa ter digitado nas exclusões. */
function stripMinus(term) {
  return term.replace(/^-+/, '');
}

/**
 * Lê os campos crus do formulário e devolve uma estrutura organizada.
 */
export function parseFields(fields = {}) {
  return {
    title: tokenize(fields.title),
    general: tokenize(fields.general),
    exclude: tokenize(fields.exclude).map(stripMinus).filter(Boolean),
    exact: String(fields.exact ?? '').replace(/"/g, '').trim(),
  };
}

/**
 * Monta o parâmetro `q` da API.
 *   título + geral  → termos soltos (a API procura em título, descrição, tags)
 *   frase exata     → "entre aspas"
 *   exclusões       → -termo   (ou -"duas palavras")
 */
export function buildQuery(fields) {
  const p = parseFields(fields);
  const parts = [
    ...p.title.map(quoteIfNeeded),
    ...p.general.map(quoteIfNeeded),
  ];
  if (p.exact) parts.push(`"${p.exact}"`);
  for (const ex of p.exclude) parts.push(`-${quoteIfNeeded(ex)}`);
  return parts.join(' ').trim();
}

/** true se pelo menos um campo de busca positiva foi preenchido. */
export function hasPositiveTerms(fields) {
  const p = parseFields(fields);
  return p.title.length > 0 || p.general.length > 0 || p.exact.length > 0;
}

/**
 * Confere um vídeo contra os filtros.
 * `video` = { title, description, channelTitle } (texto completo quando houver).
 * Devolve { ok: boolean, reason?: string } — o motivo ajuda a depurar.
 */
export function matchesFilters(video, fields) {
  const p = parseFields(fields);
  const title = normalize(video.title);
  const desc = normalize(video.description);
  const channel = normalize(video.channelTitle);
  const all = `${title} \n ${desc} \n ${channel}`;

  for (const t of p.title) {
    if (!title.includes(normalize(t))) return { ok: false, reason: `título sem "${t}"` };
  }
  for (const g of p.general) {
    const n = normalize(g);
    if (!desc.includes(n) && !channel.includes(n)) {
      return { ok: false, reason: `descrição/autor sem "${g}"` };
    }
  }
  if (p.exact) {
    const n = normalize(p.exact);
    if (!title.includes(n) && !desc.includes(n)) {
      return { ok: false, reason: `sem a frase exata "${p.exact}"` };
    }
  }
  for (const ex of p.exclude) {
    if (all.includes(normalize(ex))) return { ok: false, reason: `contém "${ex}"` };
  }
  return { ok: true };
}

/** Decodifica entidades HTML que a API devolve nos títulos (&amp; &#39; …). */
export function decodeEntities(text) {
  return String(text ?? '')
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');
}

/** Valida um ID de vídeo (11 caracteres: letras, números, - e _). */
export function isVideoId(id) {
  return /^[A-Za-z0-9_-]{11}$/.test(String(id ?? ''));
}
