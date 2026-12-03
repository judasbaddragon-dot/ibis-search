/*
 * player.js — controla o player oficial incorporado (iframe /embed/).
 *
 * Por que não carregamos o script oficial "iframe_api"?
 *   No Manifest V3 as páginas da extensão só podem executar scripts que estão
 *   DENTRO do pacote (CSP "script-src 'self'"), e a loja da Mozilla proíbe
 *   código remoto. O iframe_api é só um intermediário que fala com o player
 *   por window.postMessage — então falamos o mesmo protocolo diretamente:
 *     1. criamos o <iframe src=".../embed/ID?enablejsapi=1&rel=0...">;
 *     2. enviamos {"event":"listening"} para o player;
 *     3. o player responde com "onReady", "onStateChange", "onError" e
 *        "infoDelivery" (que traz playerState / currentTime).
 *
 * Estados (iguais aos da IFrame Player API):
 *   -1 não iniciado | 0 terminou (ENDED) | 1 tocando | 2 pausado
 *    3 carregando   | 5 vídeo indicado
 */

export const STATE = Object.freeze({ UNSTARTED: -1, ENDED: 0, PLAYING: 1, PAUSED: 2, BUFFERING: 3, CUED: 5 });

export class EmbeddedPlayer {
  /**
   * @param {HTMLElement} container elemento onde o iframe será colocado
   * @param {object} opts { host, onReady, onStateChange, onError }
   */
  constructor(container, opts = {}) {
    this.container = container;
    this.opts = opts;
    this.iframe = null;
    this.origin = null;
    this.state = STATE.UNSTARTED;
    this._onMessage = this._onMessage.bind(this);
    this._handshakeTimer = null;
  }

  load(videoId, { autoplay = true } = {}) {
    this.destroy();
    const host = this.opts.host || 'www.youtube-nocookie.com';
    this.origin = `https://${host}`;
    const params = new URLSearchParams({
      enablejsapi: '1', // libera o controle por postMessage
      rel: '0',         // sugestões ao final só do mesmo canal
      playsinline: '1', // no celular toca na página, sem forçar tela cheia
      autoplay: autoplay ? '1' : '0',
      modestbranding: '1',
      iv_load_policy: '3', // sem anotações
    });
    // Em sites normais (plano B) o parâmetro origin ajuda o player a validar
    // as mensagens. Em moz-extension:// ele não é necessário.
    if (location.protocol === 'https:') params.set('origin', location.origin);

    const f = document.createElement('iframe');
    f.className = 'player-frame';
    f.title = 'Player de vídeo';
    f.src = `${this.origin}/embed/${encodeURIComponent(videoId)}?${params}`;
    f.allow = 'autoplay; encrypted-media; picture-in-picture; fullscreen; web-share';
    f.allowFullscreen = true;
    // Política recomendada pela documentação oficial do player.
    f.referrerPolicy = 'strict-origin-when-cross-origin';
    f.addEventListener('load', () => this._startHandshake());
    window.addEventListener('message', this._onMessage);
    this.container.appendChild(f);
    this.iframe = f;
  }

  _post(obj) {
    if (!this.iframe?.contentWindow) return;
    this.iframe.contentWindow.postMessage(JSON.stringify({ ...obj, id: 1, channel: 'widget' }), this.origin);
  }

  _startHandshake() {
    clearInterval(this._handshakeTimer);
    let tries = 0;
    // O player pode demorar a ficar pronto; repetimos o "listening" algumas vezes.
    this._handshakeTimer = setInterval(() => {
      this._post({ event: 'listening' });
      this._post({ event: 'command', func: 'addEventListener', args: ['onStateChange'] });
      this._post({ event: 'command', func: 'addEventListener', args: ['onError'] });
      if (++tries >= 10) clearInterval(this._handshakeTimer);
    }, 400);
  }

  _onMessage(e) {
    // Só aceitamos mensagens do nosso iframe e do domínio do player.
    if (!this.iframe || e.source !== this.iframe.contentWindow || e.origin !== this.origin) return;
    let data;
    try { data = typeof e.data === 'string' ? JSON.parse(e.data) : e.data; } catch (_) { return; }
    if (!data || typeof data !== 'object') return;

    switch (data.event) {
      case 'onReady':
        clearInterval(this._handshakeTimer);
        this.opts.onReady?.();
        break;
      case 'onStateChange':
        this._setState(Number(data.info));
        break;
      case 'infoDelivery':
        if (data.info && typeof data.info.playerState === 'number') this._setState(data.info.playerState);
        break;
      case 'onError':
        this.opts.onError?.(Number(data.info));
        break;
      default:
        break;
    }
  }

  _setState(s) {
    if (s === this.state) return;
    this.state = s;
    this.opts.onStateChange?.(s);
  }

  command(func, args = []) {
    this._post({ event: 'command', func, args });
  }

  destroy() {
    clearInterval(this._handshakeTimer);
    window.removeEventListener('message', this._onMessage);
    if (this.iframe) {
      this.iframe.src = 'about:blank';
      this.iframe.remove();
    }
    this.iframe = null;
    this.state = STATE.UNSTARTED;
  }
}

/** Mensagens amigáveis para os códigos de erro do player. */
export function playerErrorMessage(code) {
  switch (code) {
    case 2: return 'ID de vídeo inválido.';
    case 5: return 'Este vídeo não pode tocar no player HTML5.';
    case 100: return 'Vídeo não encontrado (removido ou privado).';
    case 101:
    case 150: return 'O dono do vídeo não permite que ele toque fora do site original.';
    case 153: return 'Erro 153: o player recusou a página por falta de identificação (Referer). Veja "Teste do player" no README.';
    default: return `Erro do player (${code}).`;
  }
}
