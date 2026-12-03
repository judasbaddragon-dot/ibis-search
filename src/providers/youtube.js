/*
 * youtube.js — adaptador do YouTube (API de dados v3 + player incorporado).
 *
 * Busca: api.js (search.list + videos.list, ~101 unidades de cota por página).
 * Player: player.js (protocolo postMessage do player oficial, sem script remoto).
 * Exige a chave do próprio usuário (Configurações).
 */
import { searchVideos } from '../api.js';
import { EmbeddedPlayer, STATE, playerErrorMessage } from '../player.js';
import { toCommon, isoToSeconds } from './common.js';

const ID_RE = /^[A-Za-z0-9_-]{11}$/;

export const youtube = {
  id: 'youtube',
  label: 'YouTube',
  needsKey: true,
  origins: ['https://www.youtube-nocookie.com/*', 'https://www.youtube.com/*', 'https://www.googleapis.com/*'],

  isValidId: (id) => ID_RE.test(String(id || '')),
  watchUrl: (id) => `https://www.youtube.com/watch?v=${encodeURIComponent(id)}`,

  async search(fields, settings, pageToken) {
    const page = await searchVideos(fields, settings, pageToken || undefined);
    return {
      ...page,
      items: page.items.map((v) => toCommon('youtube', {
        id: v.id,
        title: v.title,
        description: v.description,
        author: v.channelTitle,
        thumbnail: v.thumbnail,
        duration: isoToSeconds(v.duration),
        url: youtube.watchUrl(v.id),
        publishedAt: v.publishedAt,
      })),
    };
  },

  createPlayer(container, { onState, onEnded, onError }, settings) {
    const p = new EmbeddedPlayer(container, {
      host: settings?.playerHost,
      onStateChange: (s) => {
        onState?.(String(s));
        if (s === STATE.ENDED) onEnded?.();
      },
      onError: (code) => onError?.(playerErrorMessage(code), String(code)),
    });
    return {
      load(item, s) { p.opts.host = s?.playerHost || p.opts.host; p.load(item.id); },
      destroy() { p.destroy(); },
    };
  },
};
