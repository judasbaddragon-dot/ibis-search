// Extensão de TESTE (não vai no pacote): abre uma aba moz-extension:// para
// cada variação de iframe, espera, tira print e manda o resultado para o
// servidor local (server.py). Os casos "dnr-*" ativam a regra de Referer.
const R = "http://127.0.0.1:8765/report";
const sleep = ms => new Promise(r => setTimeout(r, ms));
const post = o => fetch(R, {method: "POST", body: JSON.stringify(o)});
const cases = [
  ["plain", ""],
  ["rp-strict", "rp=strict-origin-when-cross-origin"],
  ["rp-strict+origin", "rp=strict-origin-when-cross-origin&origin=1"],
  ["rp-strict+origin+widget_referrer", "rp=strict-origin-when-cross-origin&origin=1&wr=1"],
  ["nocookie", "host=www.youtube-nocookie.com"],
  ["nocookie+rp-strict+origin", "host=www.youtube-nocookie.com&rp=strict-origin-when-cross-origin&origin=1"],
  ["rp-no-referrer", "rp=no-referrer"],
  ["rp-unsafe-url+origin", "rp=unsafe-url&origin=1"],
  ["echo-headers", "echo=1"],
  ["nested-http-wrapper", "nested=1"],
  ["dnr-referer", ""],
  ["dnr-referer-nocookie", "host=www.youtube-nocookie.com"],
];
(async () => {
  await sleep(2000);
  for (const [i, [name, q]] of cases.entries()) {
    if (name.startsWith("dnr")) {
      await browser.declarativeNetRequest.updateSessionRules({removeRuleIds: [1], addRules: [{id: 1, priority: 1,
        action: {type: "modifyHeaders", requestHeaders: [{header: "referer", operation: "set", value: "https://ibis-search.example/"}]},
        condition: {requestDomains: ["youtube.com", "youtube-nocookie.com"], resourceTypes: ["sub_frame"]}}]});
    }
    const t = await browser.tabs.create({url: "test.html?case=" + i + "&name=" + name + "&" + q, active: true});
    await sleep(28000);
    try { const img = await browser.tabs.captureVisibleTab(); await post({shot: "case" + i, img}); } catch (e) { await post({shot: i, err: String(e)}); }
    await browser.tabs.remove(t.id);
  }
  await post({done: true});
})();
