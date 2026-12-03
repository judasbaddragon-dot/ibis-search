"""Roda o teste do player dentro de moz-extension:// (Firefox headless).

Pré-requisitos: Firefox, geckodriver e `pip install selenium`.
  FIREFOX_BIN=/caminho/firefox GECKODRIVER=/caminho/geckodriver python3 run.py
Resultado: out/reports.jsonl (eventos do player por caso) e out/shots/*.png.
Leia com: python3 summarize.py
"""
import json, os, pathlib, subprocess, sys, time
from selenium import webdriver
from selenium.webdriver.firefox.options import Options
from selenium.webdriver.firefox.service import Service
HERE = pathlib.Path(__file__).parent
OUT = HERE / "out"; OUT.mkdir(exist_ok=True); (OUT / "reports.jsonl").write_text("")
srv = subprocess.Popen([sys.executable, str(HERE / "server.py")])
time.sleep(1)
try:
    o = Options(); o.add_argument("-headless")
    if os.environ.get("FIREFOX_BIN"): o.binary_location = os.environ["FIREFOX_BIN"]
    o.set_preference("media.autoplay.default", 0)  # permite autoplay no teste
    d = webdriver.Firefox(options=o, service=Service(os.environ.get("GECKODRIVER", "geckodriver")))
    # Marionette não deixa navegar nem rodar script em moz-extension://, por isso
    # a própria extensão de teste abre as abas e relata o resultado por HTTP.
    d.install_addon(str(HERE / "testext"), temporary=True)
    for _ in range(150):
        time.sleep(3)
        if '"done"' in (OUT / "reports.jsonl").read_text(): break
    d.quit()
finally:
    srv.terminate()
