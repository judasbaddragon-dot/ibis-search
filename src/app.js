/*
 * app.js — página principal do Ibis Search (a "aba própria").
 *
 * Fluxo:
 *   formulário → api.searchVideos() → filtro campo a campo (query.js)
 *   → lista de resultados → clique → player.js (iframe oficial)
 *   → vídeo termina (ENDED) → remove o player → tela de encerramento.
 */
/* global IBIS_CONFIG */
import { matchesFilters, hasPositiveTerms, isVideoId } from './query.js';
import { searchVideos, formatDuration } from './api.js';
import { EmbeddedPlayer, STATE, playerErrorMessage } from './player.js';
import { loadSettings, saveSettings, isExtension, openOptions } from './storage.js';

const ext = globalThis.browser ?? globalThis.chrome;
const $ = (id) => document.getElementById(id);
const PLAYER_ORIGINS = ['https://www.youtube-nocookie.com/*', 'https://www.youtube.com/*', 'https://www.googleapis.com/*'];

const state = {
  settings: null,
  fields: null,
  nextPageToken: null,
  shown: 0,
  discarded: 0,
  current: null, // vídeo tocando { id, title, channelTitle }
  player: null,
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
async function hasHostPermissions() {
  if (!isExtension || !ext.permissions) return true;
  try { return await ext.permissions.contains({ origins: PLAYER_ORIGINS }); } catch (_) { return true; }
}

async function checkSetup() {
  clearNotices();
  if (!state.settings.apiKey) {
    notice('warn', 'Para buscar, cadastre sua própria chave da API de dados (é grátis).', { label: 'Abrir Configurações', onClick: openOptions });
  }
  if (!(await hasHostPermissions())) {
    const n = notice('warn', 'O Ibis Search precisa de permissão para acessar a API e o player de vídeo.', {
      label: 'Permitir',
      onClick: async () => {
        // permissions.request precisa vir direto de um clique do usuário.
        const ok = await ext.permissions.request({ origins: PLAYER_ORIGINS });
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
  if (order !== state.settings.order) state.settings = await saveSettings({ order });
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
    const page = await searchVideos(state.fields, state.settings, state.nextPageToken || undefined);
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
    const d = formatDuration(v.duration);
    if (d) { const s = document.createElement('span'); s.className = 'dur'; s.textContent = d; thumb.append(s); }

    const meta = document.createElement('div');
    meta.className = 'meta';
    const h = document.createElement('h3'); h.textContent = v.title;
    const p = document.createElement('p');
    const date = v.publishedAt ? new Date(v.publishedAt).toLocaleDateString('pt-BR') : '';
    p.textContent = [v.channelTitle, date].filter(Boolean).join(' · ');
    meta.append(h, p);

    b.append(thumb, meta);
    b.addEventListener('click', () => play(v));
    li.append(b);
    list.append(li);
  }
}

// ---------- player e tela de encerramento ----------
async function play(video) {
  state.current = video;
  $('end-screen').hidden = true;
  $('player-section').hidden = false;
  $('np-title').textContent = video.title || 'Vídeo';
  $('np-channel').textContent = video.channelTitle || '';
  await ensureRefererRule();
  if (!state.player) {
    state.player = new EmbeddedPlayer($('player-box'), {
      host: state.settings.playerHost,
      onStateChange: (s) => {
        document.body.dataset.playerState = String(s); // usado nos testes automáticos
        if (s === STATE.ENDED) showEndScreen();
      },
      onError: (code) => {
        document.body.dataset.playerError = String(code);
        const id = state.current?.id;
        stopPlayer();
        notice('error', playerErrorMessage(code), id ? { link: { href: `https://www.youtube.com/watch?v=${id}`, label: 'Assistir no site original' } } : undefined);
      },
    });
  }
  state.player.opts.host = state.settings.playerHost;
  state.player.load(video.id);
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

// ---------- início ----------
async function init() {
  state.settings = await loadSettings();
  $('search-form').elements.order.value = state.settings.order;
  $('search-form').addEventListener('submit', onSubmit);
  $('load-more').addEventListener('click', fetchPage);
  $('open-options').addEventListener('click', openOptions);
  $('back-to-results').addEventListener('click', backToResults);
  $('end-back').addEventListener('click', backToResults);
  $('replay').addEventListener('click', () => state.current && play(state.current));
  await checkSetup();

  // app.html?v=ID toca um vídeo direto; ?end=1 mostra a tela de encerramento
  // (útil para conferir contato e doação sem esperar um vídeo terminar).
  const params = new URLSearchParams(location.search);
  const v = params.get('v');
  if (isVideoId(v)) play({ id: v, title: '', channelTitle: '' });
  else if (params.get('end') === '1') {
    state.current = { id: '', title: params.get('title') || '', channelTitle: '' };
    showEndScreen();
  }

  // Se a chave for salva em outra aba, atualiza sem recarregar.
  if (isExtension && ext.storage?.onChanged) {
    ext.storage.onChanged.addListener(async () => { state.settings = await loadSettings(); checkSetup(); });
  }
}

init();
