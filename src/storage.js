/*
 * storage.js — lê e grava as configurações do usuário.
 *
 * Na extensão usa browser.storage.local (fica só neste navegador, nunca é
 * sincronizado nem enviado para lugar nenhum). No site estático (plano B,
 * GitHub Pages/Vercel) não existe `browser`, então cai no localStorage.
 */
/* global IBIS_CONFIG */
const ext = globalThis.browser ?? (globalThis.chrome?.storage ? globalThis.chrome : null);
const KEY = 'ibisSettings';

export const isExtension = Boolean(ext?.storage?.local);

export async function loadSettings() {
  let saved = {};
  if (isExtension) {
    const r = await ext.storage.local.get(KEY);
    saved = r?.[KEY] ?? {};
  } else {
    try { saved = JSON.parse(localStorage.getItem(KEY) || '{}'); } catch (_) { saved = {}; }
  }
  return { ...IBIS_CONFIG.DEFAULTS, ...saved };
}

export async function saveSettings(partial) {
  const current = await loadSettings();
  const next = { ...current, ...partial };
  if (isExtension) await ext.storage.local.set({ [KEY]: next });
  else localStorage.setItem(KEY, JSON.stringify(next));
  return next;
}

export async function clearSettings() {
  if (isExtension) await ext.storage.local.remove(KEY);
  else localStorage.removeItem(KEY);
}

/** Abre a página de configurações (na extensão ou no site). */
export function openOptions() {
  if (isExtension && ext.runtime?.openOptionsPage) ext.runtime.openOptionsPage();
  else location.href = 'options.html';
}
