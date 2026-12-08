/*
 * app.js — página principal do Ibis Search (a "aba própria").
 *
 * Fluxo:
 *   formulário (com seletor de site) → adaptador do site (providers/)
 *   → search() no formato comum → filtro campo a campo (query.js)
 *   → lista de resultados → clique → player do adaptador (iframe)
 *   → vídeo termina (onEnded) → remove o player → tela de encerramento.
 */
/* global IBIS_CONFIG */
import { matchesFilters, hasPositiveTerms } from './query.js';
import { PROVIDERS, getProvider } from './providers/index.js';
import { formatSeconds } from './providers/common.js';
import { loadSettings, saveSettings, isExtension, openOptions } from './storage.js';

const ext = globalThis.browser ?? globalThis.chrome;
const $ = (id) => document.getElementById(id);

const state = {
  settings: null,
  fields: null,
  nextPageToken: null,
  shown: 0,
  discarded: 0,
  provider: null, // adaptador do site escolhido (providers/)
  current: null, // vídeo tocando (formato comum)
  player: null,
  playerProvider: null,
};

// ---------- avisos ----------
function notice(kind, text, action) {
  const box = document.createElement('div');
  box.className = `notice ${kind}`;
  const span = document.createElement('span');
  span.textContent = text;
  box.append(span);
  if (action) {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = action.label;
    b.addEventListener('click', action.onClick);
    box.append(b);
  }
  if (action?.link) {
    const a = document.createElement('a');
    a.href = action.link.href; a.textContent = action.link.label; a.target = '_blank'; a.rel = 'noopener';
    box.append(' ', a);
  }
  $('notices').append(box);
  return box;
}
function clearNotices() { $('notices').replaceChildren(); }

// ---------- permissões (só na extensão) ----------
async function hasHostPermissions(origins) {
  if (!origins.length || !isExtension || !ext.permissions) return true;
  try { return await ext.permissions.contains({ origins }); } catch (_) { return true; }
}

async function checkSetup() {
  clearNotices();
  const prov = state.provider;
  if (prov.needsKey && !state.settings.apiKey) {
    notice('warn', `Para buscar no ${prov.label}, cadastre sua própria chave da API de dados (é grátis). Sem chave, escolha o site "Demo" para testar a interface.`, { label: 'Abrir Configurações', onClick: openOptions });
  }
  if (!(await hasHostPermissions(prov.origins))) {
    const origins = prov.origins;
    const n = notice('warn', `O Ibis Search precisa de permissão para acessar a API e o player do ${prov.label}.`, {
      label: 'Permitir',
      onClick: async () => {
        // permissions.request precisa vir direto de um clique do usuário.
        const ok = await ext.permissions.request({ origins });
        if (ok) { n.remove(); await ensureRefererRule(); }
      },
    });
  }
}

async function ensureRefererRule() {
  if (!isExtension || !ext.runtime?.sendMessage) return;
  try { await ext.runtime.sendMessage({ type: 'ibis:ensure-referer-rule' }); } catch (_) { /* página de fundo já cuidou */ }
}

// ---------- formulário ----------
function readFields() {
  const f = new FormData($('search-form'));
  return {
    title: f.get('title') || '',
    general: f.get('general') || '',
    exclude: f.get('exclude') || '',
    exact: f.get('exact') || '',
  };
}

async function onSubmit(ev) {
  ev.preventDefault();
  const fields = readFields();
  if (!hasPositiveTerms(fields)) {
    clearNotices();
    notice('error', 'Preencha pelo menos um campo: título, termo geral ou frase exata.');
    return;
  }
  const order = $('search-form').elements.order.value;
  const provider = $('search-form').elements.provider.value;
  if (order !== state.settings.order || provider !== state.settings.provider) {
    state.settings = await saveSettings({ order, provider });
  }
  state.provider = getProvider(provider);
  state.fields = fields;
  state.nextPageToken = null;
  state.shown = 0;
  state.discarded = 0;
  $('results').replaceChildren();
  await fetchPage();
}

async function fetchPage() {
  const btn = $('search-btn');
  const more = $('load-more');
  btn.disabled = true; more.disabled = true;
  btn.textContent = 'Buscando…';
  try {
    const page = await state.provider.search(state.fields, state.settings, state.nextPageToken || undefined);
    clearNotices();
    $('query-preview').hidden = false;
    $('query-preview').textContent = `Consulta enviada: ${page.query}`;
    const kept = [];
    for (const v of page.items) {
      if (matchesFilters(v, state.fields).ok) kept.push(v); else state.discarded += 1;
    }
    state.shown += kept.length;
    renderResults(kept);
    state.nextPageToken = page.nextPageToken;
    more.hidden = !page.nextPageToken;
    $('results-section').hidden = false;
    $('results-info').textContent = state.shown
      ? `${state.shown} vídeo(s) combinam com os filtros${state.discarded ? ` (${state.discarded} descartado(s) por não combinarem)` : ''}.`
      : `Nenhum vídeo combinou com os filtros nesta página${state.discarded ? ` (${state.discarded} descartado(s))` : ''}.${page.nextPageToken ? ' Tente "Carregar mais".' : ''}`;
  } catch (e) {
    clearNotices();
    const needsKey = e.reason === 'noKey' || e.reason === 'keyInvalid';
    notice('error', e.message, needsKey ? { label: 'Abrir Configurações', onClick: openOptions } : undefined);
  } finally {
    btn.disabled = false; more.disabled = false;
    btn.textContent = 'Buscar';
  }
}

function renderResults(items) {
  const list = $('results');
  for (const v of items) {
    const li = document.createElement('li');
    li.className = 'result';
    const b = document.createElement('button');
    b.type = 'button';
    b.setAttribute('aria-label', `Assistir: ${v.title}`);

    const thumb = document.createElement('div');
    thumb.className = 'thumb';
    if (v.thumbnail) {
      const img = document.createElement('img');
      img.src = v.thumbnail; img.alt = ''; img.loading = 'lazy'; img.referrerPolicy = 'no-referrer';
      thumb.append(img);
    }
    const d = formatSeconds(v.duration);
    if (d) { const s = document.createElement('span'); s.className = 'dur'; s.textContent = d; thumb.append(s); }

    const meta = document.createElement('div');
    meta.className = 'meta';
    const h = document.createElement('h3'); h.textContent = v.title;
    const p = document.createElement('p');
    const date = v.publishedAt ? new Date(v.publishedAt).toLocaleDateString('pt-BR') : '';
    p.textContent = [v.author, date].filter(Boolean).join(' · ');
    meta.append(h, p);

    b.append(thumb, meta);
    b.addEventListener('click', () => play(v));
    li.append(b);
    list.append(li);
  }
}

// ---------- player e tela de encerramento ----------
async function play(video) {
  const prov = getProvider(video.provider || state.provider.id);
  state.current = video;
  $('end-screen').hidden = true;
  $('player-section').hidden = false;
  $('np-title').textContent = video.title || 'Vídeo';
  $('np-channel').textContent = [video.author, prov.id === 'demo' ? 'Demo' : prov.label].filter(Boolean).join(' · ');
  delete document.body.dataset.endScreen;
  if (prov.origins.length) await ensureRefererRule();
  if (state.player && state.playerProvider !== prov.id) { state.player.destroy(); state.player = null; }
  if (!state.player) {
    state.playerProvider = prov.id;
    state.player = prov.createPlayer($('player-box'), {
      onState: (s) => { document.body.dataset.playerState = s; }, // usado nos testes automáticos
      onEnded: () => showEndScreen(),
      onError: (message, code) => {
        document.body.dataset.playerError = String(code ?? 'erro');
        const url = state.current?.url;
        stopPlayer();
        notice('error', message, url ? { link: { href: url, label: 'Assistir no site original' } } : undefined);
      },
    }, state.settings);
  }
  state.player.load(video, state.settings);
  $('player-section').scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function stopPlayer() {
  state.player?.destroy();
  $('player-section').hidden = true;
}

function showEndScreen() {
  // Regra: nada por cima do player enquanto toca. Quando termina, o player
  // SAI da página e só então mostramos a nossa tela.
  stopPlayer();
  const c = IBIS_CONFIG.END_SCREEN;
  $('end-title').textContent = c.title;
  $('end-video').textContent = state.current?.title ? `Você assistiu: ${state.current.title}` : '';
  renderContact();
  renderDonation();
  $('end-screen').hidden = false;
  document.body.dataset.endScreen = 'shown';
  $('end-screen').scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function safeUrl(url) {
  return /^(https:|mailto:)/i.test(String(url || ''));
}

function addLine(parent, prefix, text, url) {
  const line = document.createElement('p');
  if (prefix) line.append(prefix);
  if (url && safeUrl(url)) {
    const a = document.createElement('a');
    a.href = url;
    if (url.startsWith('https:')) { a.target = '_blank'; a.rel = 'noopener'; }
    a.textContent = text || url;
    line.append(a);
  } else {
    line.append(text || '');
  }
  parent.append(line);
}

function renderContact() {
  const c = IBIS_CONFIG.CONTACT;
  const has = Boolean(c.email || c.whatsappDisplay || c.whatsappUrl);
  $('end-contact').hidden = !has;
  $('end-contact-label').textContent = c.label;
  const box = $('end-contact-text');
  box.replaceChildren();
  if (c.email) addLine(box, 'E-mail: ', c.email, `mailto:${c.email}`);
  if (c.whatsappDisplay || c.whatsappUrl) {
    addLine(box, 'WhatsApp: ', c.whatsappDisplay || c.whatsappUrl, c.whatsappUrl);
  }
}

/** Doação: override das Configurações (só deste navegador) tem prioridade; vazio cai no DONATION de config.js. */
function resolveDonation() {
  const d = IBIS_CONFIG.DONATION;
  const s = state.settings || {};
  return {
    label: d.label,
    method: String(s.donationMethod || '').trim() || d.method,
    text: String(s.donationText || '').trim() || d.text,
    url: String(s.donationUrl || '').trim() || d.url,
  };
}

function renderDonation() {
  const d = resolveDonation();
  $('end-donation').hidden = !d.text && !d.url;
  $('end-donation-label').textContent = d.label;
  const box = $('end-donation-text');
  box.replaceChildren();
  const text = d.text || d.url;
  addLine(box, '', text, d.url);
}

function backToResults() {
  stopPlayer();
  $('end-screen').hidden = true;
  ($('results-section').hidden ? $('search-form') : $('results-section')).scrollIntoView({ behavior: 'smooth' });
}

// ---------- Provedor Coringa: mapear um site ----------
// Pergunta a URL, abre o site numa aba e injeta o picker lá: o detector
// lista os campos que encontrou e o usuário corrige clicando nos elementos.
// O mapeamento salvo vira o provedor "Coringa" no seletor de site.
async function mapSite() {
  if (!isExtension || !ext?.tabs?.create) {
    notice('info', 'Para mapear um site, use a extensão instalada no Firefox (não o site estático).');
    return;
  }
  const raw = prompt('URL do site para mapear (ex.: https://exemplo.com/busca):');
  if (!raw) return;
  let url;
  try { url = new URL(raw.includes('://') ? raw : `https://${raw}`).href; } catch (_) {
    notice('error', 'URL inválida.');
    return;
  }
  const tab = await ext.tabs.create({ url });
  const onUpdated = async (tabId, info) => {
    if (tabId !== tab.id || info.status !== 'complete') return;
    ext.tabs.onUpdated.removeListener(onUpdated);
    try {
      await ext.runtime.sendMessage({ type: 'ibis:inject-picker', tabId: tab.id });
      notice('info', 'Picker aberto na aba do site. Escolha os campos e salve o mapeamento.');
    } catch (e) {
      notice('error', `Não consegui abrir o picker: ${e.message || e}`);
    }
  };
  ext.tabs.onUpdated.addListener(onUpdated);
}

// ---------- início ----------
async function init() {
  state.settings = await loadSettings();
  const sel = $('search-form').elements.provider;
  for (const p of PROVIDERS) sel.append(new Option(p.label, p.id));
  state.provider = getProvider(state.settings.provider);
  sel.value = state.provider.id;
  // Lembra o último site escolhido.
  sel.addEventListener('change', async () => {
    state.provider = getProvider(sel.value);
    state.settings = await saveSettings({ provider: state.provider.id });
    state.nextPageToken = null;
    $('results').replaceChildren();
    $('results-section').hidden = true;
    $('query-preview').hidden = true;
    await checkSetup();
  });
  $('search-form').elements.order.value = state.settings.order;
  $('search-form').addEventListener('submit', onSubmit);
  $('load-more').addEventListener('click', fetchPage);
  $('open-options').addEventListener('click', openOptions);
  $('map-site').addEventListener('click', mapSite);
  $('back-to-results').addEventListener('click', backToResults);
  $('end-back').addEventListener('click', backToResults);
  $('replay').addEventListener('click', () => state.current && play(state.current));
  await checkSetup();

  // app.html?v=ID toca um vídeo direto (?site=demo&v=demo-ibis para o Demo);
  // ?end=1 mostra a tela de encerramento (útil para conferir contato e doação
  // sem esperar um vídeo terminar).
  const params = new URLSearchParams(location.search);
  const v = params.get('v');
  const vp = getProvider(params.get('site') || 'youtube');
  if (v && vp.isValidId(v)) play(vp.find?.(v) || { provider: vp.id, id: v, title: '', author: '', url: vp.watchUrl(v) });
  else if (params.get('end') === '1') {
    state.current = { id: '', title: params.get('title') || '', author: '' };
    showEndScreen();
  }

  // Se a chave for salva em outra aba, atualiza sem recarregar.
  if (isExtension && ext.storage?.onChanged) {
    ext.storage.onChanged.addListener(async () => {
      state.settings = await loadSettings();
      state.provider = getProvider(sel.value);
      checkSetup();
    });
  }
}

init();
