/*
 * providers/wildcard.js — adaptador "Coringa": qualquer site mapeado pelo
 * usuário (veja src/wildcard/detector.js e picker.js).
 *
 * Busca: faz fetch na URL de busca do mapeamento ({q} = consulta montada
 * por buildQuery), parseia o HTML com DOMParser e extrai os itens com os
 * seletores salvos. Não usa chave, não usa API, não tem cota.
 *
 * Player: site genérico não tem player incorporado garantido. Se o item
 * tiver um embedUrl (o site publicou VideoObject com embedUrl), o iframe
 * é usado; senão o clique abre a página original numa nova aba e a tela
 * de encerramento aparece em seguida.
 *
 * origins: [] de propósito. O Coringa não tem domínio fixo — a permissão
 * de rede para o domínio mapeado é pedida em tempo de execução
 * (permissions.request, origem opcional) quando o usuário salva o
 * mapeamento. Por isso o teste "origens no manifest" continua válido:
 * nenhum domínio novo entra no manifest por causa do Coringa.
 */
import { buildQuery } from '../query.js';
import { toCommon } from './common.js';
import { extractItems } from '../wildcard/detector.js';
import { buildSearchUrl, validateMapping } from '../wildcard/mapping.js';

export const wildcard = {
  id: 'wildcard',
  label: 'Coringa (qualquer site — mapeado por você)',
  needsKey: false,
  origins: [],

  isValidId: (id) => String(id || '').length > 0,
  watchUrl: (id) => String(id || ''),

  async search(fields, settings, pageToken) {
    const mapping = settings?.wildcard;
    const errors = validateMapping(mapping || {});
    if (errors.length) {
      throw new Error(`Coringa sem mapeamento válido: ${errors.join('; ')}. Abra o site e use "Mapear este site".`);
    }
    const query = buildQuery(fields);
    // pageToken, quando existe, é a URL da próxima página (veja abaixo).
    const url = pageToken || buildSearchUrl(mapping, query);
    const res = await fetch(url, { headers: { Accept: 'text/html' } });
    if (!res.ok) throw new Error(`O site respondeu HTTP ${res.status} para a busca.`);
    const html = await res.text();
    const doc = new DOMParser().parseFromString(html, 'text/html');
    const raw = extractItems(doc, mapping);
    const items = raw.map((v) => toCommon('wildcard', {
      ...v,
      id: v.url || v.id,
      author: v.author || v.category || '',
      url: v.url ? new URL(v.url, url).href : '',
      thumbnail: v.thumbnail ? new URL(v.thumbnail, url).href : '',
    }));
    let next = null;
    if (mapping.nextPage) {
      const nextEl = doc.querySelector(mapping.nextPage);
      const href = nextEl?.getAttribute('href');
      if (href) next = new URL(href, url).href;
    }
    return { items, nextPageToken: next, totalResults: items.length, query };
  },

  createPlayer(container, { onState, onEnded }) {
    let iframe = null;
    const destroy = () => { if (iframe) { iframe.remove(); iframe = null; } };
    return {
      load(item) {
        destroy();
        // Sem embed garantido: abre o conteúdo original e encerra a sessão
        // do Ibis (a tela de encerramento aparece em seguida).
        window.open(item.url, '_blank', 'noopener');
        onState?.('1');
        onEnded?.();
      },
      destroy,
    };
  },
};
