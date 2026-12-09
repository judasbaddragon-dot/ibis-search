"""Teste ponta a ponta da página "Sites" dentro do Firefox de verdade (headless).

Instala a extensão temporariamente, abre moz-extension://<uuid>/src/web.html,
preenche o formulário, clica em Buscar e lê os resultados da própria página.
O pedido de permissão é aceito sozinho (pref de teste
extensions.webextOptionalPermissionPrompts=false).

  FIREFOX_BIN=... GECKODRIVER=... python3 tests/e2e/run_web.py [site termo]...
Saída: tests/e2e/out/*.png e tests/e2e/out/report.json
"""
import json, os, pathlib, sys, time
from selenium import webdriver
from selenium.webdriver.common.by import By
from selenium.webdriver.firefox.options import Options
from selenium.webdriver.firefox.service import Service

ROOT = pathlib.Path(__file__).resolve().parents[2]
OUT = pathlib.Path(__file__).parent / "out"; OUT.mkdir(exist_ok=True)
UUID = "6b1d2c1e-1b1a-4c7e-9a52-1b15ea1b1500"
CASES = [("blog.mozilla.org", {"all": "privacy", "exclude": "advertising"}),
         ("en.wikipedia.org", {"all": "dragon tattoo"}),
         ("www.allbirds.com", {"all": "wool", "phrase": "runner"})]
if len(sys.argv) > 2:
    CASES = [(sys.argv[i], {"all": sys.argv[i + 1]}) for i in range(1, len(sys.argv) - 1, 2)]

os.environ["MOZ_REMOTE_ALLOW_SYSTEM_ACCESS"] = "1"  # para abrir a aba moz-extension:// pelo contexto chrome
o = Options(); o.add_argument("-headless")
if os.environ.get("FIREFOX_BIN"): o.binary_location = os.environ["FIREFOX_BIN"]
o.set_preference("extensions.webextensions.uuids", json.dumps({"ibis-search@toryu": UUID}))
o.set_preference("extensions.webextOptionalPermissionPrompts", False)
d = webdriver.Firefox(options=o, service=Service(os.environ.get("GECKODRIVER", "geckodriver")))
report = []

def open_ext(url):
    # Marionette não navega para moz-extension:// pelo conteúdo; abre a aba
    # pelo contexto "chrome" e depois volta a controlar o conteúdo dela.
    before = set(d.window_handles)
    with d.context(d.CONTEXT_CHROME):
        d.execute_script(
            "const t = gBrowser.addTab(arguments[0], {triggeringPrincipal: Services.scriptSecurityManager.getSystemPrincipal()});"
            "gBrowser.selectedTab = t;", url)
    for _ in range(50):
        new = set(d.window_handles) - before
        if new: break
        time.sleep(0.2)
    d.switch_to.window(new.pop())
    time.sleep(1.5)

try:
    d.install_addon(str(ROOT), temporary=True)
    base = f"moz-extension://{UUID}/src/web.html"
    for w, h, tag in [(412, 915, "celular"), (1280, 900, "desktop")][: 2 if len(CASES) == 3 else 1]:
        d.set_window_size(w, h)
        for site, fields in (CASES if tag == "celular" else CASES[:1]):
            open_ext(base)
            e = d.find_element(By.ID, "site"); e.clear(); e.send_keys(site)
            for k, v in fields.items():
                el = d.find_element(By.NAME, k); el.clear(); el.send_keys(v)
            d.find_element(By.ID, "search-btn").click()
            t0 = time.time()
            while time.time() - t0 < 60:
                time.sleep(1)
                if d.find_element(By.ID, "search-btn").text == "Buscar" and not d.find_element(By.ID, "results-section").get_attribute("hidden") is not None:
                    break
                if d.find_elements(By.CSS_SELECTOR, "#notices .notice.error"):
                    break
            info = {
                "site": site, "fields": fields, "viewport": tag, "secs": round(time.time() - t0, 1),
                "method": d.find_element(By.ID, "method-line").text,
                "notes": [n.text for n in d.find_elements(By.CSS_SELECTOR, "#notes li")],
                "errors": [n.text for n in d.find_elements(By.CSS_SELECTOR, "#notices .notice")],
                "count": len(d.find_elements(By.CSS_SELECTOR, "#results .web-result")),
                "first": [r.text[:200] for r in d.find_elements(By.CSS_SELECTOR, "#results .web-result")[:2]],
                "learned": d.find_element(By.ID, "learned-count").text,
            }
            report.append(info)
            print(json.dumps(info, ensure_ascii=False))
            d.get_full_page_screenshot_as_file(str(OUT / f"{tag}-{site.replace('/', '_')}.png"))
finally:
    (OUT / "report.json").write_text(json.dumps(report, ensure_ascii=False, indent=2))
    d.quit()
