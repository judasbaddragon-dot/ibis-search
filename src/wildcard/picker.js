/*
 * wildcard/picker.js — content script do "Mapear site" (provedor Coringa).
 *
 * Como funciona:
 * 1. A extensão injeta este script na aba atual, sob demanda, quando o
 *    usuário clica em "Mapear este site" (activeTab + scripting; não há
 *    content script permanente nem <all_urls> no manifest).
 * 2. O script roda o detector na página, abre um painel flutuante com os
 *    campos encontrados e deixa o usuário corrigir clicando num elemento
 *    da página ("clique no título", "clique na categoria"...).
 * 3. Ao salvar, o mapeamento vai para browser.storage.local, por domínio,
 *    e o site passa a aparecer no seletor de site do Ibis.
 *
 * Este arquivo é carregado como script clássico na página (não é módulo),
 * por isso traz sua própria detecção compacta (mesmas listas de
 * src/wildcard/detector.js, que é a versão canônica testada em Node).
 * TODO: gerar este arquivo com um bundler (esbuild) a partir do detector,
 * para não manter as duas listas sincronizadas à mão.
 */
/* global browser, chrome */
(() => {
  if (window.__ibisPickerActive) return;
  window.__ibisPickerActive = true;

  const api = globalThis.browser ?? globalThis.chrome;

  // O painel é montado com DOM API (createElement/textContent), nunca com
  // innerHTML — o web-ext lint cobra innerHTML dinâmico e a AMO também.

  // Detecção compacta (espelho de src/wildcard/detector.js).
  const PICK_DEFS = {
    title: ['h1', 'article h2 a', 'h2 a', 'h3 a', '[class*="title"] a', '[class*="titulo"] a'],
    category: ['[class*="categor"]', 'a[href*="/categoria"]', 'a[href*="/category"]', '[class*="section"]'],
    tag: ['a[rel="tag"]', '[class*="tag"] a', '[class*="chip"]'],
    author: ['[rel="author"]', '[class*="author"]', '[class*="autor"]', '[class*="channel"]'],
    date: ['time[datetime]', '[class*="date"]'],
    thumbnail: ['[class*="thumb"] img', 'article img'],
    description: ['[class*="description"]', '[class*="descricao"]', '[class*="excerpt"]'],
  };
  const sampleText = (t, max = 80) => {
    const s = String(t ?? '').replace(/\s+/g, ' ').trim();
    return s.length > max ? `${s.slice(0, max - 1)}…` : s;
  };
  function pickDetect(doc) {
    const out = [];
    for (const [field, selectors] of Object.entries(PICK_DEFS)) {
      for (const selector of selectors) {
        let nodes = [];
        try { nodes = [...doc.querySelectorAll(selector)]; } catch (_) { continue; }
        const withText = nodes.filter((n) => sampleText(n.textContent || n.getAttribute?.('alt') || ''));
        if (!withText.length) continue;
        out.push({ field, selector, sample: sampleText(withText[0].textContent || ''), count: withText.length });
        break;
      }
    }
    return out;
  }
  function pickBuildSelector(el) {
    if (!el || el.nodeType !== 1) return '';
    if (el.id) return `#${CSS.escape(el.id)}`;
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

  const state = {
    picking: null, // campo que o usuário está escolhendo por clique
    mapping: {
      domain: location.hostname.replace(/^www\./, ''),
      label: document.title || location.hostname,
      searchUrlTemplate: `${location.origin}${location.pathname}?q={q}`,
      item: '',
      title: '',
      link: '',
      category: '',
      tag: '',
      author: '',
      date: '',
      thumbnail: '',
      description: '',
      nextPage: '',
    },
  };

  const css = `
    #ibis-picker{position:fixed;top:12px;right:12px;z-index:2147483647;width:320px;max-height:85vh;overflow:auto;
      background:#fff;color:#111;border:2px solid #111;border-radius:12px;padding:14px;font:14px/1.5 system-ui,sans-serif;
      box-shadow:0 8px 32px rgba(0,0,0,.35)}
    #ibis-picker h2{margin:0 0 4px;font-size:16px}
    #ibis-picker p{margin:0 0 10px;color:#555}
    #ibis-picker .ibis-field{display:flex;gap:6px;align-items:center;margin:6px 0}
    #ibis-picker .ibis-field b{width:86px;flex:none}
    #ibis-picker .ibis-field code{flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;background:#f0f0f0;padding:2px 6px;border-radius:6px}
    #ibis-picker button{cursor:pointer;border:1px solid #111;border-radius:8px;background:#fff;padding:4px 8px}
    #ibis-picker button.primary{background:#111;color:#fff}
    #ibis-picker .ibis-picking{background:#ffe9a8}
    #ibis-picker .ibis-hint{font-size:12px;color:#555}
    #ibis-picker input{width:100%;box-sizing:border-box;padding:6px;border:1px solid #ccc;border-radius:8px;margin:4px 0 8px}
    .ibis-highlight{outline:3px solid #e11 !important;outline-offset:2px}
  `;
  const style = document.createElement('style');
  style.textContent = css;
  document.documentElement.append(style);

  const el = (tag, text, cls) => {
    const n = document.createElement(tag);
    if (text !== undefined && text !== null) n.textContent = text;
    if (cls) n.className = cls;
    return n;
  };

  const panel = document.createElement('div');
  panel.id = 'ibis-picker';
  panel.append(el('h2', 'Ibis — Mapear este site'));
  const intro = el('p', `Campos encontrados em ${state.mapping.domain}. Clique em "escolher" e depois no elemento da página para corrigir.`);
  panel.append(intro);
  const urlLabel = el('label', 'URL de busca (use {q} no lugar do termo)');
  const urlInput = document.createElement('input');
  urlInput.id = 'ibis-search-url';
  urlInput.value = state.mapping.searchUrlTemplate;
  urlLabel.append(urlInput);
  panel.append(urlLabel);
  const fieldsBox = document.createElement('div');
  fieldsBox.id = 'ibis-fields';
  panel.append(fieldsBox);
  const hint = el('p', 'O seletor do bloco (item) é o container de cada resultado — ex.: article. Os demais são relativos a ele.', 'ibis-hint');
  panel.append(hint);
  const saveBtn = el('button', 'Salvar mapeamento', 'primary');
  saveBtn.id = 'ibis-save';
  const closeBtn = el('button', 'Fechar');
  closeBtn.id = 'ibis-close';
  const status = el('p', '', 'ibis-hint');
  status.id = 'ibis-status';
  panel.append(saveBtn, closeBtn, status);
  document.body.append(panel);

  const FIELDS = ['item', 'title', 'link', 'category', 'tag', 'author', 'date', 'thumbnail', 'description', 'nextPage'];
  const LABELS = { item: 'Bloco', title: 'Título', link: 'Link', category: 'Categoria', tag: 'Tag', author: 'Autor', date: 'Data', thumbnail: 'Miniatura', description: 'Descrição', nextPage: 'Próx. pág.' };

  function renderFields() {
    fieldsBox.replaceChildren();
    for (const f of FIELDS) {
      const row = el('div', null, `ibis-field${state.picking === f ? ' ibis-picking' : ''}`);
      row.append(el('b', LABELS[f]));
      const code = el('code', state.mapping[f] || '—');
      code.title = state.mapping[f] || '';
      row.append(code);
      const btn = el('button', state.picking === f ? 'clique na página…' : 'escolher');
      btn.addEventListener('click', () => {
        state.picking = state.picking === f ? null : f;
        renderFields();
      });
      row.append(btn);
      fieldsBox.append(row);
    }
  }

  // Pré-preenche com o que o detector encontrou.
  try {
    const found = pickDetect(document);
    for (const c of found) {
      if (c.field === 'title' && !state.mapping.title) { state.mapping.title = c.selector; state.mapping.link = c.selector; }
      if (c.field === 'category' && !state.mapping.category) state.mapping.category = c.selector;
      if (c.field === 'tag' && !state.mapping.tag) state.mapping.tag = c.selector;
      if (c.field === 'author' && !state.mapping.author) state.mapping.author = c.selector;
      if (c.field === 'date' && !state.mapping.date) state.mapping.date = c.selector;
      if (c.field === 'thumbnail' && !state.mapping.thumbnail) state.mapping.thumbnail = c.selector;
      if (c.field === 'description' && !state.mapping.description) state.mapping.description = c.selector;
    }
    // Bloco: o ancestral comum dos títulos encontrados.
    if (state.mapping.title) {
      const first = document.querySelector(state.mapping.title);
      const block = first?.closest('article, li, div');
      if (block) state.mapping.item = pickBuildSelector(block);
    }
  } catch (e) { console.warn('[Ibis] detector:', e); }
  renderFields();

  // Clique na página = escolher o elemento como aquele campo.
  let lastHighlighted = null;
  document.addEventListener('mouseover', (e) => {
    if (!state.picking || panel.contains(e.target)) return;
    lastHighlighted?.classList.remove('ibis-highlight');
    lastHighlighted = e.target;
    lastHighlighted.classList.add('ibis-highlight');
  });
  document.addEventListener('click', (e) => {
    if (!state.picking || panel.contains(e.target)) return;
    e.preventDefault();
    e.stopPropagation();
    const sel = pickBuildSelector(e.target);
    state.mapping[state.picking] = sel;
    state.picking = null;
    lastHighlighted?.classList.remove('ibis-highlight');
    renderFields();
  }, true);

  panel.querySelector('#ibis-close').addEventListener('click', () => {
    panel.remove();
    style.remove();
    window.__ibisPickerActive = false;
  });
  panel.querySelector('#ibis-save').addEventListener('click', async () => {
    state.mapping.searchUrlTemplate = panel.querySelector('#ibis-search-url').value.trim();
    const status = panel.querySelector('#ibis-status');
    try {
      await api.runtime.sendMessage({ type: 'ibis:save-wildcard-mapping', mapping: state.mapping });
      status.textContent = 'Salvo! O site já aparece no seletor de site do Ibis.';
    } catch (e) {
      status.textContent = `Não consegui salvar: ${e.message || e}`;
    }
  });
})();
