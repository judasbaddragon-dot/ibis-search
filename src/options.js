/*
 * options.js — página de Configurações. Salva tudo em browser.storage.local.
 */
/* global IBIS_CONFIG */
import { loadSettings, saveSettings } from './storage.js';

const form = document.getElementById('options-form');
const status = document.getElementById('status');

function say(text) { status.textContent = text; }

async function init() {
  const s = await loadSettings();
  for (const [k, v] of Object.entries(s)) {
    if (form.elements[k]) form.elements[k].value = v;
  }
  document.getElementById('show-key').addEventListener('change', (e) => {
    form.elements.apiKey.type = e.target.checked ? 'text' : 'password';
  });
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    await saveSettings(read());
    say('Salvo.');
  });
  document.getElementById('test-key').addEventListener('click', testKey);
}

function read() {
  const host = form.elements.playerHost.value;
  return {
    apiKey: form.elements.apiKey.value.trim(),
    maxResults: Math.min(50, Math.max(1, parseInt(form.elements.maxResults.value, 10) || 25)),
    safeSearch: form.elements.safeSearch.value,
    regionCode: form.elements.regionCode.value.trim().toUpperCase().slice(0, 2),
    relevanceLanguage: form.elements.relevanceLanguage.value.trim().toLowerCase(),
    playerHost: IBIS_CONFIG.PLAYER_HOSTS.includes(host) ? host : IBIS_CONFIG.DEFAULT_PLAYER_HOST,
    donationMethod: form.elements.donationMethod.value.trim(),
    donationText: form.elements.donationText.value.trim(),
    donationUrl: form.elements.donationUrl.value.trim(),
  };
}

// Testa a chave com videos.list (custa só 1 unidade de cota).
async function testKey() {
  const key = form.elements.apiKey.value.trim();
  if (!key) { say('Digite a chave primeiro.'); return; }
  say('Testando…');
  try {
    const url = new URL(`${IBIS_CONFIG.API_BASE}/videos`);
    url.searchParams.set('part', 'id');
    url.searchParams.set('id', 'jNQXAC9IVRw');
    url.searchParams.set('key', key);
    const res = await fetch(url, { credentials: 'omit', referrerPolicy: 'no-referrer' });
    const body = await res.json().catch(() => ({}));
    if (res.ok) say('Chave funcionando! Não esqueça de clicar em Salvar.');
    else say(`A API recusou a chave: ${body?.error?.errors?.[0]?.reason || res.status}.`);
  } catch (_) {
    say('Não consegui falar com a API (sem internet ou permissão de site negada).');
  }
}

init();
