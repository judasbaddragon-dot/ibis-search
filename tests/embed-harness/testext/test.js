const p = new URLSearchParams(location.search);
const host = p.get('host') || 'www.youtube.com';
const vid = p.get('v') || 'jNQXAC9IVRw';
const q = new URLSearchParams({enablejsapi:'1', rel:'0', autoplay:'1', mute:'1', playsinline:'1'});
if (p.get('origin')) q.set('origin', location.origin);
if (p.get('wr')) q.set('widget_referrer', location.href);
const f = document.createElement('iframe');
f.width = 640; f.height = 360; f.allow = 'autoplay; encrypted-media; picture-in-picture; fullscreen';
if (p.get('rp')) f.referrerPolicy = p.get('rp');
f.src = `https://${host}/embed/${vid}?${q}`;
if (p.get('echo')) f.src = 'http://127.0.0.1:8765/echo?from=' + location.protocol;
if (p.get('nested')) { f.src = 'http://127.0.0.1:8765/test.html?case=nested-inner&host=www.youtube-nocookie.com&rp=strict-origin-when-cross-origin'; f.width=700; f.height=420; }
const log = document.getElementById('log');
window.__events = [];
window.addEventListener('message', e => {
  let d = e.data; try { d = JSON.parse(e.data); } catch (_) {}
  window.__events.push({origin: e.origin, data: d});
});
f.addEventListener('load', () => {
  const send = o => f.contentWindow.postMessage(JSON.stringify(o), '*');
  let n = 0; const t = setInterval(() => {
    send({event:'listening', id:1, channel:'widget'});
    send({event:'command', func:'addEventListener', args:['onStateChange'], id:1, channel:'widget'});
    send({event:'command', func:'addEventListener', args:['onError'], id:1, channel:'widget'});
    if (++n > 5) clearInterval(t);
  }, 500);
});
document.getElementById('box').appendChild(f);
window.__src = f.src;
setTimeout(() => fetch("http://127.0.0.1:8765/report", {method: "POST", body: JSON.stringify({case: location.search, origin: location.origin, src: f.src, events: window.__events.map(e => ({o: e.origin, d: e.data}))})}), 25000);
