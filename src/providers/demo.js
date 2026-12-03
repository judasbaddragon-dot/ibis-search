/*
 * demo.js — adaptador "Demo": resultados locais de exemplo, sem chave e sem
 * rede. Serve para testar a interface (filtros, lista, player, tela de
 * encerramento) em qualquer lugar.
 *
 * Busca: devolve o catálogo de exemplo em páginas de 6; o filtro campo a campo
 * (matchesFilters, em app.js) decide o que aparece — igual aos sites reais.
 * Player: demo-player.html (página local da própria extensão) num iframe;
 * ele "toca" por alguns segundos e avisa o fim por postMessage.
 */
import { buildQuery } from '../query.js';
import { toCommon } from './common.js';
import { DEMO_VIDEOS, demoThumbnail } from './demo-data.js';

const PAGE = 6;

function catalog() {
  return DEMO_VIDEOS.map((v, i) => ({
    ...toCommon('demo', { ...v, thumbnail: demoThumbnail(i, v.title), url: '' }),
    views: v.views,
  }));
}

export const demo = {
  id: 'demo',
  label: 'Demo (exemplos locais, sem chave)',
  needsKey: false,
  origins: [],

  isValidId: (id) => DEMO_VIDEOS.some((v) => v.id === id),
  watchUrl: () => '',
  find: (id) => catalog().find((v) => v.id === id) || null,

  async search(fields, settings, pageToken) {
    let list = catalog();
    if (settings?.order === 'date') list.sort((a, b) => b.publishedAt.localeCompare(a.publishedAt));
    else if (settings?.order === 'viewCount') list.sort((a, b) => b.views - a.views);
    const start = Math.max(0, Number(pageToken) || 0);
    const items = list.slice(start, start + PAGE);
    const next = start + PAGE < list.length ? String(start + PAGE) : null;
    return { items, nextPageToken: next, totalResults: list.length, query: buildQuery(fields) };
  },

  createPlayer(container, { onState, onEnded }) {
    let iframe = null;
    const onMessage = (e) => {
      if (!iframe || e.source !== iframe.contentWindow || e.origin !== location.origin) return;
      const d = e.data;
      if (!d || d.ibis !== 'demo-player') return;
      if (d.event === 'state') onState?.(String(d.state));
      if (d.event === 'ended') { onState?.('0'); onEnded?.(); }
    };
    const destroy = () => {
      window.removeEventListener('message', onMessage);
      if (iframe) { iframe.src = 'about:blank'; iframe.remove(); }
      iframe = null;
    };
    return {
      load(item) {
        destroy();
        const q = new URLSearchParams({ id: item.id, title: item.title || '', duration: String(item.duration || 6) });
        iframe = document.createElement('iframe');
        iframe.className = 'player-frame';
        iframe.title = 'Player de demonstração';
        iframe.src = new URL(`demo-player.html?${q}`, location.href).href;
        window.addEventListener('message', onMessage);
        container.append(iframe);
      },
      destroy,
    };
  },
};
