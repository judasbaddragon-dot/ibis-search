/*
 * common.js — formato comum dos resultados, igual para todos os sites.
 *
 * Todo adaptador (providers/*.js) devolve itens neste formato:
 *   {
 *     provider:    'youtube' | 'demo' | …   (id do adaptador)
 *     id:          ID do vídeo no site de origem
 *     title:       título
 *     description: descrição completa (quando o site fornece)
 *     author:      autor / canal
 *     channelTitle: o mesmo que author (nome usado por matchesFilters em query.js)
 *     thumbnail:   URL da miniatura ('' se não houver)
 *     duration:    duração em segundos (número) ou null
 *     url:         página do vídeo no site original ('' se não houver)
 *     publishedAt: data ISO 8601 ou ''
 *   }
 *
 * E cada adaptador expõe:
 *   id, label, needsKey, origins (permissões de site exigidas, [] se nenhuma),
 *   search(fields, settings, pageToken) → { items, nextPageToken, query }
 *   createPlayer(container, { onState, onEnded, onError }, settings)
 *     → { load(item), destroy() }   onEnded() dispara a tela de encerramento.
 */

export function toCommon(provider, v) {
  const author = String(v.author ?? v.channelTitle ?? '');
  const d = Number(v.duration);
  return {
    provider,
    id: String(v.id ?? ''),
    title: String(v.title ?? ''),
    description: String(v.description ?? ''),
    author,
    channelTitle: author,
    thumbnail: String(v.thumbnail ?? ''),
    duration: Number.isFinite(d) && d >= 0 && v.duration !== '' && v.duration !== null ? d : null,
    url: String(v.url ?? ''),
    publishedAt: String(v.publishedAt ?? ''),
  };
}

/** "PT1H2M3S" (ISO 8601) → 3723 segundos; inválido → null. */
export function isoToSeconds(iso) {
  const m = /^P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/.exec(iso || '');
  if (!m || iso === 'P' || iso === 'PT') return null;
  return ((Number(m[1] || 0) * 24 + Number(m[2] || 0)) * 60 + Number(m[3] || 0)) * 60 + Number(m[4] || 0);
}

/** 3723 → "1:02:03"; 65 → "1:05"; null → "". */
export function formatSeconds(sec) {
  if (sec === null || sec === undefined || !Number.isFinite(Number(sec))) return '';
  const t = Math.max(0, Math.round(Number(sec)));
  const h = Math.floor(t / 3600);
  const min = Math.floor((t % 3600) / 60);
  const s = t % 60;
  const pad = (n) => String(n).padStart(2, '0');
  return h ? `${h}:${pad(min)}:${pad(s)}` : `${min}:${pad(s)}`;
}
