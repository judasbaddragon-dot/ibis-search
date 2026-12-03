/*
 * api.js — conversa com a API de dados (v3).
 *
 * Custos de cota (cota padrão: 10.000 unidades por dia, por projeto):
 *   search.list  = 100 unidades por chamada (até 50 resultados)
 *   videos.list  =   1 unidade por chamada (até 50 IDs)
 * Ou seja: cada busca (ou "carregar mais") gasta ~101 unidades → ~99 buscas/dia.
 *
 * Usamos videos.list depois da busca porque o search.list devolve a
 * descrição CORTADA (~160 caracteres); para filtrar a descrição de verdade
 * precisamos dela completa.
 */
/* global IBIS_CONFIG */
import { buildQuery, decodeEntities } from './query.js';

export class ApiError extends Error {
  constructor(message, { status, reason } = {}) {
    super(message);
    this.status = status;
    this.reason = reason;
  }
}

async function getJson(path, params) {
  const url = new URL(`${IBIS_CONFIG.API_BASE}/${path}`);
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== null && v !== '') url.searchParams.set(k, String(v));
  }
  let res;
  try {
    // credentials: 'omit' → nenhum cookie é enviado.
    // Na extensão: no-referrer (não há o que identificar, a chave já basta).
    // No site (plano B): mandamos a origem do site, para que a chave possa ser
    // restringida por "Sites" (referenciadores HTTP) no Google Cloud.
    res = await fetch(url, {
      credentials: 'omit',
      referrerPolicy: location.protocol === 'moz-extension:' ? 'no-referrer' : 'strict-origin-when-cross-origin',
    });
  } catch (e) {
    throw new ApiError('Sem conexão com a API. Verifique a internet.', { reason: 'network' });
  }
  let body = null;
  try { body = await res.json(); } catch (_) { /* resposta sem JSON */ }
  if (!res.ok) {
    const reason = body?.error?.errors?.[0]?.reason || body?.error?.status || '';
    throw new ApiError(friendlyError(res.status, reason, body?.error?.message), { status: res.status, reason });
  }
  return body;
}

function friendlyError(status, reason, raw) {
  if (reason === 'quotaExceeded' || reason === 'dailyLimitExceeded') {
    return 'A cota diária da sua chave acabou (10.000 unidades/dia). Ela renova à meia-noite no horário do Pacífico.';
  }
  if (reason === 'keyInvalid' || status === 400 && /API key/i.test(raw || '')) {
    return 'Chave de API inválida. Confira nas Configurações.';
  }
  if (reason === 'accessNotConfigured' || reason === 'SERVICE_DISABLED') {
    return 'A "YouTube Data API v3" não está ativada no seu projeto do Google Cloud.';
  }
  if (status === 403) return `Acesso negado pela API (${reason || status}). Confira as restrições da chave.`;
  return `Erro da API (${status}${reason ? ' — ' + reason : ''}).`;
}

/**
 * Faz uma busca. Devolve { items, nextPageToken, totalResults, query }.
 * Cada item: { id, title, description, channelTitle, channelId, publishedAt,
 *              thumbnail, duration }
 */
export async function searchVideos(fields, settings, pageToken) {
  if (!settings.apiKey) throw new ApiError('Cadastre sua chave de API nas Configurações.', { reason: 'noKey' });
  const q = buildQuery(fields);
  const search = await getJson('search', {
    part: 'snippet',
    type: 'video',
    videoEmbeddable: 'true', // só vídeos que podem tocar no player incorporado
    maxResults: Math.min(50, Math.max(1, Number(settings.maxResults) || 25)),
    q,
    order: settings.order,
    safeSearch: settings.safeSearch,
    regionCode: settings.regionCode,
    relevanceLanguage: settings.relevanceLanguage,
    pageToken,
    key: settings.apiKey,
  });
  const ids = (search.items || []).map((it) => it.id?.videoId).filter(Boolean);
  let details = new Map();
  if (ids.length) {
    const vids = await getJson('videos', {
      part: 'snippet,contentDetails',
      id: ids.join(','),
      maxResults: 50,
      key: settings.apiKey,
    });
    details = new Map((vids.items || []).map((v) => [v.id, v]));
  }
  const items = ids.map((id) => {
    const s = (search.items.find((it) => it.id.videoId === id) || {}).snippet || {};
    const d = details.get(id);
    const sn = d?.snippet || s;
    return {
      id,
      title: decodeEntities(sn.title),
      description: decodeEntities(sn.description),
      channelTitle: decodeEntities(sn.channelTitle),
      channelId: sn.channelId,
      publishedAt: sn.publishedAt,
      thumbnail: (sn.thumbnails?.medium || sn.thumbnails?.default || {}).url || '',
      duration: d?.contentDetails?.duration || '',
    };
  });
  return {
    items,
    nextPageToken: search.nextPageToken || null,
    totalResults: search.pageInfo?.totalResults ?? null,
    query: q,
  };
}

/** "PT1H2M3S" → "1:02:03" */
export function formatDuration(iso) {
  const m = /^P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/.exec(iso || '');
  if (!m) return '';
  const h = Number(m[1] || 0) * 24 + Number(m[2] || 0);
  const min = Number(m[3] || 0);
  const s = Number(m[4] || 0);
  const pad = (n) => String(n).padStart(2, '0');
  return h ? `${h}:${pad(min)}:${pad(s)}` : `${min}:${pad(s)}`;
}
