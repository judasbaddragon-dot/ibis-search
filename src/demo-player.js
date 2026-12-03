/*
 * demo-player.js — "toca" um vídeo de exemplo (barra de progresso) e avisa a
 * página do Ibis Search quando termina, como os players reais fazem.
 * Mensagens para a janela pai (mesma origem):
 *   { ibis: 'demo-player', event: 'state', state: 1 | 2 }   1 = tocando, 2 = pausado
 *   { ibis: 'demo-player', event: 'ended', id }
 */
(function () {
  const q = new URLSearchParams(location.search);
  const id = q.get('id') || '';
  const total = Math.min(600, Math.max(1, Number(q.get('duration')) || 6));
  const $ = (x) => document.getElementById(x);
  const fmt = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
  $('title').textContent = q.get('title') || id;
  $('len').textContent = fmt(total);

  let pos = 0;
  let playing = true;
  let ended = false;
  let last = performance.now();
  const send = (msg) => { if (window.parent !== window) window.parent.postMessage({ ibis: 'demo-player', ...msg }, location.origin); };

  function render() {
    const pct = Math.min(100, (pos / total) * 100);
    $('fill').style.width = `${pct}%`;
    $('bar').setAttribute('aria-valuenow', String(Math.round(pct)));
    $('pos').textContent = fmt(Math.min(pos, total));
  }
  function finish() {
    if (ended) return;
    ended = true; playing = false; pos = total; render();
    send({ event: 'ended', id });
  }
  function tick(now) {
    if (playing && !ended) {
      pos += (now - last) / 1000;
      if (pos >= total) finish(); else render();
    }
    last = now;
    if (!ended) requestAnimationFrame(tick);
  }
  // requestAnimationFrame para em abas ocultas; um timer garante o fim mesmo assim.
  setInterval(() => { if (playing && !ended) tick(performance.now()); }, 500);

  $('toggle').addEventListener('click', () => {
    playing = !playing;
    $('toggle').textContent = playing ? 'Pausar' : 'Continuar';
    send({ event: 'state', state: playing ? 1 : 2 });
  });
  $('skip').addEventListener('click', finish);

  send({ event: 'state', state: 1 });
  requestAnimationFrame((t) => { last = t; tick(t); });
})();
