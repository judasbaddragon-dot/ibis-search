# Provedor Coringa — mapear qualquer site dentro dele

Branch `coringa-field-picker`. O Ibis deixa de ser "buscador de YouTube"
e vira "buscador de qualquer site com lista": o usuário ativa a extensão
dentro do site, o detector apresenta os campos que encontrou (título,
categoria, tag, autor, data, miniatura, link), o usuário corrige clicando
nos elementos, e o mapeamento salvo por domínio vira um provedor no
seletor de site — com a mesma interface de busca e filtro do YouTube.

## Fluxo

```
site aberto ──► "Mapear um site (Coringa)" na aba do Ibis
  ──► abre o site numa aba ──► injeta src/wildcard/picker.js
    ──► detector lista os campos ──► usuário corrige por clique
      ──► Salvar ──► background guarda por domínio + ativa em settings.wildcard
        ──► seletor de site passa a ter "Coringa" ──► busca e filtro normais
```

## Arquivos

| Arquivo | O que faz |
|---|---|
| `src/wildcard/detector.js` | Detector de campos. `detectFromDocument(doc)` no navegador, `detectFromHTML(html)` sem DOM (testes/fetch). Fontes em ordem de confiança: JSON-LD (`VideoObject`/`Article`), Open Graph, seletores CSS, pistas de classe. `extractItems(doc, mapping)` extrai os resultados com o mapeamento salvo. |
| `src/wildcard/mapping.js` | Formato do mapeamento, `validateMapping`, `buildSearchUrl`, `normalizeDomain`, save/load por domínio (`ibisWildcardMappings` em `storage.local` / `localStorage`). |
| `src/wildcard/picker.js` | Content script injetado sob demanda. Painel flutuante com os campos, modo "clique no elemento" para corrigir um seletor, botão Salvar (manda o mapeamento para o background). |
| `src/providers/wildcard.js` | Adaptador `wildcard` no contrato comum: `search` faz `fetch` na URL de busca do mapeamento, parseia com `DOMParser` e devolve itens no formato comum; `createPlayer` abre a página original (site genérico não tem embed garantido). `origins: []` — nenhum domínio fixo entra no manifest. |
| `src/providers/index.js` | Registra o `wildcard` (o seletor de site da aba já lista os provedores sozinho). |
| `src/background.js` | `ibis:save-wildcard-mapping` (valida e salva por domínio, ativa em `settings.wildcard`) e `ibis:inject-picker` (injeta o picker na aba, via `activeTab` + `scripting`). |
| `src/app.js` / `src/app.html` | Botão "Mapear um site (Coringa)" ao lado do seletor de site. |
| `src/config.js` | `DEFAULTS.wildcard: null` (mapeamento ativo). |
| `manifest.json` | Permissões novas: `activeTab` e `scripting` (só para injetar o picker sob demanda). Nenhum `host_permissions` novo e nenhum content script permanente. |
| `tests/wildcard.test.mjs` | 9 testes: detector via JSON-LD/OG, pista de classe, validação, URL de busca, save/load, contrato do adaptador, busca com fetch/DOMParser simulados. |

## Teste manual (ainda não feito — precisa do Firefox)

1. `npm install && npm test` (30 testes, todos passam) e `npm run lint`.
2. `npm start`, abra a aba do Ibis, clique em "Mapear um site (Coringa)".
3. Cole a URL de um site com lista (ex.: um blog) e confirme: o picker abre
   na aba do site, os campos aparecem pré-preenchidos, o clique num elemento
   corrige o seletor.
4. Salve, volte à aba do Ibis, escolha "Coringa" no seletor e busque um termo:
   a lista deve vir do site mapeado, com o filtro campo a campo funcionando.
5. No Android, o picker depende de `scripting` no Firefox 142+; confirmar no A54.

## Limites conhecidos (honestos)

- **Site dinâmico:** listagem por scroll infinito ou "carregar mais" exige
  rodar o detector de novo a cada carregamento (`MutationObserver` — não
  implementado). Paginação só funciona se o mapeamento tiver `nextPage`.
- **Anti-robô / login:** `fetch` da página de busca falha se o site exigir
  login, cookie ou bloquear bots. Nesse caso o Coringa só funciona com o
  picker na página já aberta — a busca por `fetch` continua limitada.
- **Manutenção:** se o site mudar o HTML, o mapeamento quebra e precisa
  remapear. O botão "Mapear um site" é o conserto.
- **Player:** sem embed garantido, o clique abre a página original numa
  nova aba. Se o site publicar `VideoObject.embedUrl`, dá para evoluir o
  `createPlayer` para iframe.
- **Débito técnico:** o `picker.js` é script clássico e traz uma cópia
  compacta das listas do detector. Antes de publicar, gerar o picker com
  um bundler (esbuild) a partir de `detector.js` para não manter duas
  listas sincronizadas à mão.
- **Revisão da AMO:** `activeTab` + `scripting` pedem justificativa
  ("o usuário ativa o mapeamento dentro do site"). É defensável, mas é o
  ponto mais sensível da revisão — não há `<all_urls>` nem content script
  permanente, e isso deve constar nas notas para o revisor.
