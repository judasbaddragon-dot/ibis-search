/*
 * background.js — página de fundo (event page) da extensão.
 *
 * Responsabilidades:
 * 1. Clique no ícone → abre (ou foca) a aba do Ibis Search (modo Sites).
 * 2. Registra a regra de rede que coloca o cabeçalho Referer nas requisições
 *    do player, SOMENTE quando a requisição parte das páginas desta extensão.
 *    Sem isso o player mostra "Erro 153 — erro de configuração do player"
 *    (veja a seção "Teste do player" no README).
 */
/* global IBIS_CONFIG */
const api = globalThis.browser ?? globalThis.chrome;
const RULE_ID = 1;

function appUrl() {
  // v2: o ícone abre a busca em qualquer site; a de vídeos fica na aba "Vídeos".
  return api.runtime.getURL('src/web.html');
}

async function openApp() {
  const url = appUrl();
  // Reaproveita a aba se ela já estiver aberta.
  try {
    const tabs = await api.tabs.query({});
    const existing = tabs.find((t) => t.url && t.url.split(/[?#]/)[0] === url);
    if (existing) {
      await api.tabs.update(existing.id, { active: true });
      if (existing.windowId !== undefined && api.windows) {
        await api.windows.update(existing.windowId, { focused: true }).catch(() => {});
      }
      return;
    }
  } catch (_) {
    // Sem permissão "tabs" a URL das abas vem vazia; aí só abrimos uma nova.
  }
  await api.tabs.create({ url });
}

async function ensureRefererRule() {
  // O "host" de moz-extension://<uuid>/ é o uuid desta instalação.
  // Ele é diferente em cada navegador, por isso a regra é criada em tempo de
  // execução (regra de sessão) e não num arquivo estático.
  const extHost = new URL(api.runtime.getURL('/')).host;
  const rule = {
    id: RULE_ID,
    priority: 1,
    action: {
      type: 'modifyHeaders',
      requestHeaders: [
        { header: 'referer', operation: 'set', value: IBIS_CONFIG.PLAYER_REFERER },
      ],
    },
    condition: {
      requestDomains: ['youtube-nocookie.com', 'youtube.com'],
      resourceTypes: ['sub_frame'],
      // Só para requisições iniciadas pelas páginas da extensão: não mexe
      // em nenhum outro site que o usuário visite.
      initiatorDomains: [extHost],
    },
  };
  await api.declarativeNetRequest.updateSessionRules({
    removeRuleIds: [RULE_ID],
    addRules: [rule],
  });
}

api.action.onClicked.addListener(() => {
  openApp();
});

api.runtime.onInstalled.addListener(() => {
  ensureRefererRule().catch((e) => console.error('[Ibis] regra Referer:', e));
});
api.runtime.onStartup.addListener(() => {
  ensureRefererRule().catch((e) => console.error('[Ibis] regra Referer:', e));
});

// As páginas pedem para garantir a regra antes de montar o player
// (ex.: depois que o usuário concede a permissão de site).
api.runtime.onMessage.addListener((msg) => {
  if (msg && msg.type === 'ibis:ensure-referer-rule') {
    return ensureRefererRule().then(() => ({ ok: true }), (e) => ({ ok: false, error: String(e) }));
  }
  if (msg && msg.type === 'ibis:save-wildcard-mapping') {
    return saveWildcardMapping(msg.mapping).then(() => ({ ok: true }), (e) => ({ ok: false, error: String(e) }));
  }
  if (msg && msg.type === 'ibis:inject-picker') {
    return injectPicker(msg.tabId).then(() => ({ ok: true }), (e) => ({ ok: false, error: String(e) }));
  }
  return undefined;
});

// --- Provedor Coringa (qualquer site mapeado pelo usuário) -----------------
// O picker (content script) roda na página do site e manda o mapeamento
// para cá. Guardamos por domínio em 'ibisWildcardMappings' e ativamos o
// mapeamento como settings.wildcard, para o adaptador usar na busca.
const WILDCARD_KEY = 'ibisWildcardMappings';

async function saveWildcardMapping(mapping) {
  const domain = String(mapping?.domain || '').replace(/^www\./, '');
  const tpl = String(mapping?.searchUrlTemplate || '');
  if (!domain) throw new Error('mapeamento sem domínio');
  if (!tpl.includes('{q}')) throw new Error('searchUrlTemplate precisa conter {q}');
  for (const f of ['item', 'title', 'link']) {
    if (!String(mapping[f] || '').trim()) throw new Error(`${f}: seletor obrigatório`);
  }
  const all = (await api.storage.local.get(WILDCARD_KEY))[WILDCARD_KEY] || {};
  all[domain] = { ...mapping, domain };
  await api.storage.local.set({ [WILDCARD_KEY]: all });
  const settings = (await api.storage.local.get('ibisSettings')).ibisSettings || {};
  await api.storage.local.set({ ibisSettings: { ...settings, wildcard: all[domain], provider: 'wildcard' } });
}

// Injeta o picker na aba indicada (activeTab + scripting, sob demanda;
// não há content script permanente nem <all_urls> no manifest).
async function injectPicker(tabId) {
  let id = tabId;
  if (!id) {
    const [tab] = await api.tabs.query({ active: true, currentWindow: true });
    id = tab?.id;
  }
  if (!id) throw new Error('nenhuma aba ativa');
  await api.scripting.executeScript({ target: { tabId: id }, files: ['src/wildcard/picker.js'] });
}

// Também roda sempre que a página de fundo acorda.
ensureRefererRule().catch((e) => console.error('[Ibis] regra Referer:', e));
