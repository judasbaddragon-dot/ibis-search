/*
 * fetch.js — baixa uma página e decodifica o texto respeitando o charset
 * (muitos sites brasileiros ainda usam ISO-8859-1 / windows-1252).
 * Sem cookies (credentials: 'omit'): o site recebe só a busca, como se
 * fosse uma visita anônima.
 */
function charsetOf(contentType, head) {
  const m = /charset=["']?([\w-]+)/i.exec(contentType || '')
    || /<meta[^>]+charset=["']?([\w-]+)/i.exec(head)
    || /<\?xml[^>]+encoding=["']([\w-]+)/i.exec(head);
  return m ? m[1].toLowerCase() : 'utf-8';
}

export async function fetchPage(url, { timeoutMs = 15000, headers = {}, fetchImpl = globalThis.fetch } = {}) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetchImpl(url, {
      credentials: 'omit',
      redirect: 'follow',
      signal: ctrl.signal,
      headers: { Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8', 'Accept-Language': 'pt-BR,pt;q=0.9,en;q=0.7', ...headers },
    });
    const buf = await res.arrayBuffer();
    const contentType = res.headers.get('content-type') || '';
    const head = new TextDecoder('latin1').decode(buf.slice(0, 4096));
    let text;
    try { text = new TextDecoder(charsetOf(contentType, head)).decode(buf); } catch (_) { text = new TextDecoder('utf-8').decode(buf); }
    return { ok: res.ok, status: res.status, url: res.url || url, text, contentType };
  } catch (e) {
    if (e.name === 'AbortError') throw new Error(`tempo esgotado (${Math.round(timeoutMs / 1000)} s)`);
    throw new Error(`falha de rede: ${e.message}`);
  } finally {
    clearTimeout(timer);
  }
}
