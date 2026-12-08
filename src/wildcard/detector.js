/*
 * wildcard/detector.js — detector de campos do provedor Coringa.
 *
 * Ideia: a extensão é ativada dentro de um site qualquer, lê a estrutura
 * da página e apresenta os campos que encontrou (título, categoria, tag,
 * autor, data, miniatura, link). O usuário escolhe quais usar e o Ibis
 * salva o mapeamento por domínio (veja mapping.js).
 *
 * Duas entradas, mesmo resultado:
 *  - detectFromDocument(doc): no navegador, com o DOM real da página.
 *  - detectFromHTML(html): sem DOM (testes, ou página buscada por fetch),
 *    usando JSON-LD, meta tags Open Graph e pistas de classe/id.
 *
 * Cada candidato devolvido é { field, selector, sample, count, confidence }.
 * confidence é 0–1 e serve só para ordenar a sugestão; o usuário sempre
 * pode corrigir clicando num elemento da página (picker.js).
 */

// Candidatos por campo. Ordem = confiança decrescente.
// "meta" e "jsonld" são fontes de dados, não seletores CSS.
export const FIELD_DEFS = Object.freeze({
  title: {
    label: 'Título',
    selectors: [
      { selector: 'h1', confidence: 0.9 },
      { selector: 'article h2 a', confidence: 0.85 },
      { selector: 'h2 a', confidence: 0.8 },
      { selector: 'h3 a', confidence: 0.7 },
      { selector: '[class*="title"] a', confidence: 0.75 },
      { selector: '[class*="titulo"] a', confidence: 0.75 },
      { selector: 'a[rel="bookmark"]', confidence: 0.7 },
    ],
  },
  category: {
    label: 'Categoria',
    selectors: [
      { selector: '[class*="categor"]', confidence: 0.85 },
      { selector: '[class*="section"]', confidence: 0.7 },
      { selector: 'a[href*="/categoria"]', confidence: 0.8 },
      { selector: 'a[href*="/category"]', confidence: 0.8 },
      { selector: '[class*="topic"]', confidence: 0.6 },
    ],
  },
  tag: {
    label: 'Tag',
    selectors: [
      { selector: 'a[rel="tag"]', confidence: 0.95 },
      { selector: '[class*="tag"] a', confidence: 0.85 },
      { selector: '[class*="chip"]', confidence: 0.7 },
      { selector: '[class*="label"] a', confidence: 0.6 },
    ],
  },
  author: {
    label: 'Autor / canal',
    selectors: [
      { selector: '[rel="author"]', confidence: 0.9 },
      { selector: '[class*="author"]', confidence: 0.85 },
      { selector: '[class*="channel"]', confidence: 0.8 },
      { selector: '[class*="autor"]', confidence: 0.85 },
    ],
  },
  date: {
    label: 'Data',
    selectors: [
      { selector: 'time[datetime]', confidence: 0.95 },
      { selector: '[class*="date"]', confidence: 0.8 },
      { selector: '[class*="data"]', confidence: 0.7 },
    ],
  },
  thumbnail: {
    label: 'Miniatura',
    selectors: [
      { selector: 'article img', confidence: 0.8 },
      { selector: '[class*="thumb"] img', confidence: 0.85 },
      { selector: '[class*="thumb"]', confidence: 0.7 },
      { selector: 'img[src*="thumb"]', confidence: 0.7 },
    ],
  },
  link: {
    label: 'Link do conteúdo',
    selectors: [
      { selector: 'article h2 a', confidence: 0.9 },
      { selector: 'article h3 a', confidence: 0.85 },
      { selector: 'h2 a', confidence: 0.8 },
      { selector: '[class*="title"] a', confidence: 0.8 },
    ],
  },
  description: {
    label: 'Descrição',
    selectors: [
      { selector: '[class*="description"]', confidence: 0.85 },
      { selector: '[class*="descricao"]', confidence: 0.85 },
      { selector: '[class*="excerpt"]', confidence: 0.8 },
      { selector: '[class*="summary"]', confidence: 0.7 },
    ],
  },
});

const FIELDS = Object.keys(FIELD_DEFS);

/** Texto curto e limpo para exibir como amostra de um candidato. */
export function sampleText(text, max = 80) {
  const t = String(text ?? '').replace(/\s+/g, ' ').trim();
  return t.length > max ? `${t.slice(0, max - 1)}…` : t;
}

/**
 * Gera um seletor CSS estável para um elemento do DOM real.
 * Prefere id único, depois uma classe distintiva, e por último o caminho
 * tag + :nth-of-type até um ancestral com id/classe.
 */
export function buildSelector(el) {
  if (!el || el.nodeType !== 1) return '';
  if (el.id) return `#${CSS.escape(el.id)}`;
  const cls = [...(el.classList || [])].find((c) => /^[A-Za-z][\w-]*$/.test(c) && !/^(active|selected|hover)$/.test(c));
  if (cls) {
    const sel = `${el.tagName.toLowerCase()}.${CSS.escape(cls)}`;
    if (el.ownerDocument?.querySelectorAll(sel).length === 1) return sel;
  }
  const parts = [];
  let node = el;
  while (node && node.nodeType === 1 && parts.length < 4) {
    let part = node.tagName.toLowerCase();
    if (node.id) { parts.unshift(`#${CSS.escape(node.id)}`); break; }
    const parent = node.parentElement;
    if (parent) {
      const siblings = [...parent.children].filter((c) => c.tagName === node.tagName);
      if (siblings.length > 1) part += `:nth-of-type(${siblings.indexOf(node) + 1})`;
    }
    parts.unshift(part);
    node = parent;
  }
  return parts.join(' > ');
}

/** Detecta campos num documento real (content script / picker). */
export function detectFromDocument(doc) {
  const out = [];
  for (const field of FIELDS) {
    for (const { selector, confidence } of FIELD_DEFS[field].selectors) {
      let nodes = [];
      try { nodes = [...doc.querySelectorAll(selector)]; } catch (_) { continue; }
      const withText = nodes.filter((n) => sampleText(n.textContent || n.getAttribute?.('alt') || n.getAttribute?.('title') || ''));
      if (!withText.length) continue;
      out.push({
        field,
        selector,
        sample: sampleText(withText[0].textContent || withText[0].getAttribute?.('alt') || ''),
        count: withText.length,
        confidence,
        source: 'dom',
      });
      break; // só o melhor seletor por campo
    }
  }
  // JSON-LD da página (VideoObject / Article / BlogPosting) confirma título,
  // descrição, autor, data e miniatura — sobe a confiança do que já achamos.
  for (const hit of jsonLdHits(doc)) {
    for (const field of ['title', 'description', 'author', 'date', 'thumbnail']) {
      const value = hit[field];
      if (!value) continue;
      const existing = out.find((c) => c.field === field);
      if (existing) existing.confidence = Math.min(1, existing.confidence + 0.1);
      else out.push({ field, selector: `jsonld:${hit.type}.${field}`, sample: sampleText(value), count: 1, confidence: 0.9, source: 'jsonld' });
    }
  }
  return out.sort((a, b) => b.confidence - a.confidence);
}

/** Extrai objetos JSON-LD de um documento real. */
export function jsonLdHits(doc) {
  const hits = [];
  for (const script of doc.querySelectorAll?.('script[type="application/ld+json"]') ?? []) {
    try {
      const data = JSON.parse(script.textContent || '');
      for (const item of Array.isArray(data) ? data : [data]) {
        const type = String(item?.['@type'] ?? '');
        if (!/VideoObject|Article|BlogPosting|NewsArticle/.test(type)) continue;
        const author = item?.author;
        hits.push({
          type,
          title: item?.headline || item?.name || '',
          description: item?.description || '',
          author: typeof author === 'string' ? author : author?.name || '',
          date: item?.datePublished || item?.uploadDate || '',
          thumbnail: typeof item?.thumbnailUrl === 'string' ? item.thumbnailUrl : item?.thumbnailUrl?.[0] || item?.image?.url || '',
        });
      }
    } catch (_) { /* JSON-LD inválido: ignora */ }
  }
  return hits;
}

/** Detecta campos num HTML em texto (testes, ou página buscada por fetch). */
export function detectFromHTML(html) {
  const out = [];
  const text = String(html || '');

  // JSON-LD primeiro: o headline do artigo/vídeo é o título do conteúdo.
  // O og:title costuma ser o nome do site ou da seção, então só preenche
  // o que o JSON-LD não trouxe.
  for (const m of text.matchAll(/<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)) {
    try {
      const data = JSON.parse(m[1]);
      for (const item of Array.isArray(data) ? data : [data]) {
        const type = String(item?.['@type'] ?? '');
        if (!/VideoObject|Article|BlogPosting|NewsArticle/.test(type)) continue;
        const author = item?.author;
        const vals = {
          title: item?.headline || item?.name || '',
          description: item?.description || '',
          author: typeof author === 'string' ? author : author?.name || '',
          date: item?.datePublished || item?.uploadDate || '',
          thumbnail: typeof item?.thumbnailUrl === 'string' ? item.thumbnailUrl : item?.thumbnailUrl?.[0] || '',
        };
        for (const [field, value] of Object.entries(vals)) {
          if (value && !out.some((c) => c.field === field)) {
            out.push({ field, selector: `jsonld:${type}.${field}`, sample: sampleText(value), count: 1, confidence: 0.9, source: 'jsonld' });
          }
        }
      }
    } catch (_) { /* ignora */ }
  }

  // Open Graph: preenche só o que o JSON-LD não trouxe.
  const og = (prop) => {
    const m = new RegExp(`<meta[^>]+property=["']og:${prop}["'][^>]+content=["']([^"']+)["']`, 'i').exec(text)
      || new RegExp(`<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:${prop}["']`, 'i').exec(text);
    return m ? m[1] : '';
  };
  if (og('title') && !out.some((c) => c.field === 'title')) out.push({ field: 'title', selector: 'meta[property="og:title"]', sample: sampleText(og('title')), count: 1, confidence: 0.9, source: 'og' });
  if (og('image') && !out.some((c) => c.field === 'thumbnail')) out.push({ field: 'thumbnail', selector: 'meta[property="og:image"]', sample: sampleText(og('image')), count: 1, confidence: 0.85, source: 'og' });
  if (og('description') && !out.some((c) => c.field === 'description')) out.push({ field: 'description', selector: 'meta[property="og:description"]', sample: sampleText(og('description')), count: 1, confidence: 0.8, source: 'og' });

  // Pistas de classe/id no HTML: conta ocorrências de nomes de campo.
  for (const field of FIELDS) {
    if (out.some((c) => c.field === field)) continue;
    const hints = { title: ['title', 'titulo'], category: ['categor', 'section'], tag: ['tag', 'chip'], author: ['author', 'autor', 'channel'], date: ['date', 'data'], thumbnail: ['thumb'], link: ['title', 'titulo'], description: ['description', 'descricao', 'excerpt'] }[field];
    for (const hint of hints) {
      const n = (text.match(new RegExp(`class=["'][^"']*${hint}[^"']*["']`, 'gi')) || []).length;
      if (n >= 2) {
        out.push({ field, selector: `[class*="${hint}"]`, sample: `${n} elementos com "${hint}"`, count: n, confidence: 0.5, source: 'html-hint' });
        break;
      }
    }
  }
  return out.sort((a, b) => b.confidence - a.confidence);
}

/**
 * Extrai itens de um documento real usando um mapeamento salvo.
 * mapping: { item, title, link, category?, tag?, author?, date?, thumbnail?, description? }
 * item é o seletor do bloco de cada resultado; os demais são relativos a ele.
 */
export function extractItems(doc, mapping) {
  if (!mapping?.item) return [];
  let blocks = [];
  try { blocks = [...doc.querySelectorAll(mapping.item)]; } catch (_) { return []; }
  return blocks.map((block, i) => {
    const pick = (sel) => {
      if (!sel) return '';
      try { return sampleText(block.querySelector(sel)?.textContent || '', 500); } catch (_) { return ''; }
    };
    const pickAttr = (sel, attr) => {
      if (!sel) return '';
      try { return block.querySelector(sel)?.getAttribute(attr) || ''; } catch (_) { return ''; }
    };
    const linkEl = mapping.link ? block.querySelector(mapping.link) : block.querySelector('a');
    const href = linkEl?.getAttribute('href') || '';
    const thumbEl = mapping.thumbnail ? block.querySelector(mapping.thumbnail) : null;
    return {
      id: href || `item-${i}`,
      title: pick(mapping.title),
      description: pick(mapping.description),
      author: pick(mapping.author),
      category: pick(mapping.category),
      tag: pick(mapping.tag),
      date: pick(mapping.date) || pickAttr('time[datetime]', 'datetime'),
      thumbnail: thumbEl?.getAttribute('src') || thumbEl?.getAttribute('data-src') || '',
      url: href,
    };
  }).filter((v) => v.title || v.url);
}
