/*
 * demo-data.js — vídeos de EXEMPLO do adaptador "Demo".
 * Tudo local: nenhuma rede, nenhuma chave. Os "vídeos" duram poucos segundos
 * e tocam no player de demonstração (demo-player.html), que avisa quando
 * terminam — assim dá para testar busca, filtros, player e tela de
 * encerramento sem internet.
 */
export const DEMO_VIDEOS = [
  { id: 'demo-bolo-cenoura', title: 'Receita de bolo de cenoura fofinho', author: 'Cozinha da Ana', duration: 6, views: 5200, publishedAt: '2026-03-10T12:00:00Z',
    description: 'Bolo de cenoura com cobertura de chocolate, passo a passo. Receita de família, rende 12 fatias.' },
  { id: 'demo-bolo-fuba', title: 'Bolo de fubá cremoso (receita da vó)', author: 'Cozinha da Ana', duration: 8, views: 3100, publishedAt: '2026-05-02T12:00:00Z',
    description: 'O clássico bolo de fubá cremoso, sem glúten, com queijo. Fica com uma camada de creme no meio.' },
  { id: 'demo-bolo-sem-gluten', title: 'Bolo de banana sem glúten e sem açúcar', author: 'Vida Leve', duration: 7, views: 900, publishedAt: '2026-08-21T12:00:00Z',
    description: 'Receita sem glúten e sem açúcar refinado, adoçada com banana madura e tâmaras.' },
  { id: 'demo-pao-caseiro', title: 'Pão caseiro de fermentação natural', author: 'Padaria em Casa', duration: 10, views: 7400, publishedAt: '2025-11-30T12:00:00Z',
    description: 'Como fazer pão de fermentação natural (levain) em casa, do fermento à fornada.' },
  { id: 'demo-violao-iniciante', title: 'Aula de violão para iniciantes: primeiros acordes', author: 'Música Fácil', duration: 9, views: 12800, publishedAt: '2026-01-15T12:00:00Z',
    description: 'Aprenda os acordes de Dó, Ré, Mi, Sol e Lá menor. Aula 1 do curso de violão para iniciantes.' },
  { id: 'demo-violao-ritmo', title: 'Violão: ritmo de samba em 5 minutos', author: 'Música Fácil', duration: 8, views: 6300, publishedAt: '2026-06-01T12:00:00Z',
    description: 'Batida de samba no violão, devagar e depois no tempo. Para quem já sabe os acordes básicos.' },
  { id: 'demo-teclado', title: 'Teclado para iniciantes: escala de Dó maior', author: 'Música Fácil', duration: 6, views: 2100, publishedAt: '2026-09-09T12:00:00Z',
    description: 'Primeira aula de teclado: postura, dedilhado e a escala de Dó maior.' },
  { id: 'demo-horta', title: 'Horta em apartamento: o que plantar na varanda', author: 'Verde Urbano', duration: 7, views: 4500, publishedAt: '2026-02-18T12:00:00Z',
    description: 'Temperos e hortaliças que crescem bem em vasos: manjericão, cebolinha, alface e tomate-cereja.' },
  { id: 'demo-compostagem', title: 'Compostagem doméstica sem cheiro', author: 'Verde Urbano', duration: 9, views: 1800, publishedAt: '2026-10-05T12:00:00Z',
    description: 'Minhocário e composteira de baldes para apartamento. Sem cheiro e sem mosquitos.' },
  { id: 'demo-ibis', title: 'Íbis-sagrado: a ave que dá nome ao projeto', author: 'Natureza Viva', duration: 6, views: 990, publishedAt: '2026-07-07T12:00:00Z',
    description: 'Curiosidades sobre os íbis: onde vivem, o que comem e por que eram sagrados no Egito antigo.' },
  { id: 'demo-firefox-android', title: 'Como instalar extensões no Firefox para Android', author: 'Tecnologia Simples', duration: 8, views: 3600, publishedAt: '2026-11-20T12:00:00Z',
    description: 'Passo a passo para instalar extensões no Firefox do celular, inclusive a partir de um arquivo .xpi.' },
  { id: 'demo-atalhos-firefox', title: 'Atalhos do Firefox que economizam tempo', author: 'Tecnologia Simples', duration: 7, views: 2700, publishedAt: '2026-04-12T12:00:00Z',
    description: 'Abas, busca rápida, modo leitura e outros atalhos de teclado do Firefox no computador.' },
];

const COLORS = [['#0e7c66', '#58c2a9'], ['#7a3e9d', '#c38fe0'], ['#b5541c', '#f2a65a'], ['#1f5fa8', '#7fb3ef']];

/** Miniatura gerada localmente (SVG em data:), sem baixar nada. */
export function demoThumbnail(i, title) {
  const [a, b] = COLORS[i % COLORS.length];
  const letter = String(title || '?').trim().charAt(0).toUpperCase().replace(/[<&>"']/g, '?');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="320" height="180" viewBox="0 0 320 180">` +
    `<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient></defs>` +
    `<rect width="320" height="180" fill="url(#g)"/>` +
    `<text x="160" y="112" font-family="sans-serif" font-size="72" font-weight="700" fill="#fff" fill-opacity=".9" text-anchor="middle">${letter}</text>` +
    `<text x="12" y="168" font-family="sans-serif" font-size="14" fill="#fff" fill-opacity=".85">DEMO</text></svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}
