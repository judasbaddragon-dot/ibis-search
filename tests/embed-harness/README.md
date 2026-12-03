# Bancada de teste do player (não faz parte da extensão)

Reproduz o "primeiro passo" do projeto: o player incorporado toca dentro de
uma página `moz-extension://`? Veja os resultados e a explicação na seção
**Teste do player** do README principal.

```bash
pip install selenium
FIREFOX_BIN=/caminho/do/firefox GECKODRIVER=/caminho/do/geckodriver python3 run.py   # ~6 min
python3 summarize.py
```

Arquivos: `testext/` (extensão de teste), `server.py` (recebe relatórios e
prints em `out/`), `run.py` (abre o Firefox headless e instala a extensão de
teste), `summarize.py` (resume os eventos de cada caso).
