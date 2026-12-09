/*
 * config.js — constantes do projeto num lugar só.
 *
 * É um script "clássico" (não é módulo) de propósito: assim ele pode ser
 * carregado tanto pela página de fundo (background) quanto pelas páginas
 * da extensão, e também pelo site estático (modo GitHub Pages / Vercel).
 * Tudo fica em globalThis.IBIS_CONFIG.
 *
 * Itens marcados com TODO(owner) precisam de um valor público
 * (URL do repositório, da AMO, PayPal/Patreon quando existirem).
 */
globalThis.IBIS_CONFIG = Object.freeze({
  APP_NAME: 'Ibis Search',

  // Contato do autor, na tela de encerramento e na política de privacidade.
  CONTACT: Object.freeze({
    label: 'Fale com o autor',
    email: 'judasbaddragon@gmail.com',
    whatsappDisplay: '+55 44 98850-7754',
    whatsappUrl: 'https://wa.me/5544988507754',
  }),

  // ÚNICO bloco obrigatório para trocar o método de doação.
  // Hoje: Pix, chave = o mesmo número do WhatsApp. Sem URL (o Pix não tem link).
  // Depois, para PayPal ou Patreon, mude method, text e url (https://…).
  // Se text e url ficarem os dois vazios (e não houver override nas
  // Configurações), o bloco some da tela de encerramento.
  // Como trocar: veja o README, seção "Como trocar o método de doação".
  DONATION: Object.freeze({
    label: 'Apoie o projeto',
    method: 'Pix',
    text: 'Pix: +55 44 98850-7754',
    url: '',
  }),

  END_SCREEN: Object.freeze({
    title: 'Obrigado por assistir pelo Ibis Search!',
  }),

  // Identidade enviada no cabeçalho HTTP Referer ao carregar o player.
  // O player exige um Referer (sem ele aparece o "Erro 153"). Páginas
  // moz-extension:// não enviam Referer, então a extensão define este valor
  // via declarativeNetRequest, seguindo a orientação oficial para apps
  // desktop/WebView ("defina o Referer com uma URL HTTPS que identifique o app").
  // URL HTTPS que identifica o app no Referer do player (Erro 153).
  // Qualquer https válido serve; usamos a página do GitHub Pages do projeto.
  PLAYER_REFERER: 'https://judasbaddragon-dot.github.io/ibis-search/',

  // Domínio do player. youtube-nocookie.com = "modo de privacidade aprimorada".
  PLAYER_HOSTS: Object.freeze(['www.youtube-nocookie.com', 'www.youtube.com']),
  DEFAULT_PLAYER_HOST: 'www.youtube-nocookie.com',

  // Plano B: se um dia o player parar de funcionar dentro da extensão,
  // publique a pasta site/ (npm run build:site) no GitHub Pages ou Vercel e
  // coloque a URL aqui. O ícone passa a abrir essa página em vez da interna.
  // Plano B: o site estático fica em
  // https://judasbaddragon-dot.github.io/ibis-search/
  // Deixe '' enquanto o player funcionar dentro da extensão (o ícone abre
  // a página interna). Se um dia o Referer interno deixar de funcionar,
  // coloque essa URL aqui para o ícone abrir o site hospedado.
  // v2.0: o ícone passou a abrir src/web.html (modo Sites); este valor não é
  // mais usado pelo ícone e fica só como referência do plano B do player.
  HOSTED_UI_URL: '',

  // API de dados (v3).
  API_BASE: 'https://www.googleapis.com/youtube/v3',
  DEFAULTS: Object.freeze({
    provider: 'youtube', // último site escolhido no formulário (youtube | demo)
    apiKey: '',
    maxResults: 25,      // 1–50 por página (o custo é o mesmo: 100 unidades)
    safeSearch: 'moderate', // none | moderate | strict
    regionCode: 'BR',
    relevanceLanguage: 'pt',
    order: 'relevance',  // relevance | date | viewCount | rating
    playerHost: 'www.youtube-nocookie.com',
    // Provedor Coringa: mapeamento ativo (salvo pelo "Mapear este site").
    // null = nenhum site mapeado ainda; a busca do Coringa pede o mapeamento.
    wildcard: null,
    // Override opcional da doação, só neste navegador. Vazio = usa DONATION.
    donationMethod: '',
    donationText: '',
    donationUrl: '',
  }),
});
