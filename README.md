# Ibis Search

Extensão de Firefox, de código aberto (MIT), com **dois modos**, no computador e no Android:

- **Sites (novo na v2.0):** busca avançada em **qualquer site**, sem lista de sites pré-definida e **sem API nem chave**. Você digita o endereço (ex.: `pt.wikipedia.org`), **sem abrir o site**, preenche *todas estas palavras*, *frase exata*, *qualquer uma destas* e *excluir* (e, se quiser, tipo de arquivo e data), e os resultados aparecem numa **página própria e limpa** do Ibis: título, trecho, endereço e origem. Tocar num resultado abre a página. Veja a [seção 16](#16-busca-em-qualquer-site-v20).
- **Vídeos:** busca de vídeos com campos separados (título, descrição/autor, exclusões, frase exata) e player oficial incorporado, como na v1.

**Não coleta nenhum dado.** Tudo fica no seu aparelho.

> v2.0: modo **Sites** (motor universal: OpenSearch → formulário de busca → padrões de endereço → buscador da web com `site:`). O ícone da extensão agora abre o modo Sites; o modo Vídeos fica na aba **Vídeos**, sem mudanças.
>
> v1.1: **seletor de site** no formulário, com uma camada de provedores (um adaptador por site). Sites disponíveis: **YouTube** (API de dados oficial v3 com a **chave do próprio usuário**) e **Demo** (exemplos locais, sem chave e sem internet, para testar a interface). Veja a [seção 15](#15-sites-suportados-v11) para os sites avaliados e por que alguns ficaram de fora.

![Modo Sites no celular: busca na Wikipédia](docs/screenshots/v2-celular-wikipedia.png)

![Tocando no computador](docs/screenshots/app-desktop-tocando.png)

---

## Sumário
1. [Como funciona, em uma página](#1-como-funciona-em-uma-página)
2. [Teste do player (o "primeiro passo")](#2-teste-do-player-o-primeiro-passo)
3. [Arquitetura e decisões](#3-arquitetura-e-decisões)
4. [O papel de cada arquivo](#4-o-papel-de-cada-arquivo)
5. [Como a busca é montada](#5-como-a-busca-é-montada)
6. [Como criar a sua chave de API (Google Cloud)](#6-como-criar-a-sua-chave-de-api-google-cloud)
7. [Rodar e testar no computador](#7-rodar-e-testar-no-computador)
8. [Rodar e testar no Android](#8-rodar-e-testar-no-android)
9. [Empacotar e publicar na loja da Mozilla (AMO)](#9-empacotar-e-publicar-na-loja-da-mozilla-amo)
10. [Plano B: site estático no GitHub Pages ou Vercel](#10-plano-b-site-estático-no-github-pages-ou-vercel)
11. [Limites conhecidos](#11-limites-conhecidos)
12. [Regras da plataforma que o código respeita](#12-regras-da-plataforma-que-o-código-respeita)
13. [Roteiro (próximas versões)](#13-roteiro-próximas-versões)
14. [Contato, doação e o que ainda falta](#14-contato-doação-e-o-que-ainda-falta)
15. [Sites suportados (v1.1)](#15-sites-suportados-v11)
16. [Busca em qualquer site (v2.0)](#16-busca-em-qualquer-site-v20)

---

## 1. Como funciona, em uma página

```
 [ícone na barra]  ──clique──►  background.js  ──abre──►  src/app.html  (aba própria)
                                     │                         │
                                     │ registra regra de rede  │ formulário (4 campos)
                                     │ (Referer do player)     ▼
                                     │                  query.js monta o `q`
                                     │                         ▼
                                     │                  api.js → search.list (100 un.)
                                     │                         → videos.list (1 un.)
                                     │                         ▼
                                     │                  query.js filtra campo a campo
                                     │                         ▼
                                     │                  lista de resultados
                                     │                         ▼ clique
                                     └──── Referer ────► player.js cria o <iframe /embed/ID?rel=0>
                                                               ▼ estado 0 (ENDED)
                                                        remove o iframe → tela de encerramento
```

## 2. Teste do player (o "primeiro passo")

**Pergunta:** o player incorporado toca dentro de uma página `moz-extension://` ou aparece o "Erro 153 — erro de configuração do player" (que começou em 2025)?

**Como testei** (3/dez/2026, Firefox 161.0.1 headless no Linux, geckodriver 0.37.1, Selenium; vídeo público `jNQXAC9IVRw`, 19 s):
- Uma extensão de teste MV3 instalada temporariamente abre abas `moz-extension://` com variações do `<iframe>`, conversa com o player por `postMessage` e manda os eventos para um servidor local. (O Marionette/WebDriver **não deixa** navegar nem rodar script em `moz-extension://`, por isso a própria extensão relata o resultado.)
- A bancada está em [`tests/embed-harness/`](tests/embed-harness/) para você repetir.

**Resultado:**

| Página | Variação | Resultado |
|---|---|---|
| `moz-extension://` | iframe simples (`youtube.com/embed`) | ❌ `onError 153`, estado −1, 0 s tocados |
| `moz-extension://` | `referrerpolicy="strict-origin-when-cross-origin"` | ❌ 153 |
| `moz-extension://` | + parâmetro `origin=moz-extension://…` | ❌ 153 |
| `moz-extension://` | + `widget_referrer` | ❌ 153 |
| `moz-extension://` | `youtube-nocookie.com` | ❌ 153 |
| `moz-extension://` | `youtube-nocookie.com` + referrerpolicy + origin | ❌ 153 |
| `moz-extension://` | `referrerpolicy="no-referrer"` / `"unsafe-url"` | ❌ 153 |
| `moz-extension://` | iframe para um servidor local que ecoa os cabeçalhos | o Firefox enviou **`Referer: (nenhum)`** e **`Origin: (nenhum)`** |
| `moz-extension://` | página http intermediária (simula GitHub Pages) dentro da extensão, com o player dentro dela | ✅ tocou até o fim (estado 0 aos 19 s) |
| `moz-extension://` | **regra `declarativeNetRequest` que define o `Referer`** (youtube.com e nocookie) | ✅ tocou até o fim (estado 1 → 0, 19 s) |
| `http://127.0.0.1` (site comum) | iframe simples e nocookie | ✅ tocou até o fim |

| Sem Referer (qualquer variação do iframe) | Com a regra de Referer |
|---|---|
| ![Erro 153](docs/screenshots/embed-moz-extension-erro-153.png) | ![Tocando](docs/screenshots/embed-moz-extension-com-referer-ok.png) |

Mais prints: [resultados](docs/screenshots/app-desktop-resultados.png), [encerramento no computador](docs/screenshots/app-desktop-encerramento.png), [tocando no celular](docs/screenshots/app-celular-tocando.png) e [encerramento no celular](docs/screenshots/app-celular-encerramento.png).

**Conclusão:** páginas `moz-extension://` não enviam `Referer`, e nenhum atributo do iframe muda isso. O player só aceita quando recebe um `Referer`. A [documentação oficial](https://developers.google.com/youtube/terms/required-minimum-functionality#set-the-referer) diz que, em ambientes onde o `Referer` vem vazio (apps desktop, WebView), o app **deve definir o `Referer` com uma URL HTTPS que o identifique**, por exemplo adicionando o cabeçalho na requisição. É exatamente o que a extensão faz com uma regra de rede `declarativeNetRequest`, **restrita às requisições que partem das páginas da própria extensão** (`initiatorDomains` = o UUID da instalação). Teste de ponta a ponta com a extensão final: busca → clique → tocou (estado 1) → terminou (estado 0) → iframe removido → tela de encerramento. Isso foi verificado em janela de computador (1280×900) e de celular (412×915).

Por isso a interface **fica dentro da extensão** (sem servidor). O site estático (plano B, seção 10) está pronto caso isso mude, mas não precisa ser publicado agora.

> Ressalva honesta: o teste foi no Firefox de computador (headless). No Android, `declarativeNetRequest` existe e é a mesma engine (Gecko), mas confirme no aparelho (seção 8). Este ambiente de desenvolvimento não tem como ligar o Galaxy A54 por USB.

## 3. Arquitetura e decisões

**Manifest V3.** O Firefox suporta MV3 no computador e no Android, e é o formato recomendado pela loja hoje. O MV2 continua aceito no Firefox, mas o MV3 traz `declarativeNetRequest` (a regra de Referer sem precisar interceptar requisições com código) e uma CSP mais rígida, que é boa para a revisão da AMO. A chave `data_collection_permissions` exige Firefox **140+ no computador e 142+ no Android**, por isso `strict_min_version` é `142.0` nos dois.

**Página de fundo como "event page"** (`background.scripts`). O Firefox não usa service worker em extensões MV3; `scripts` é o formato dele.

**Sem a biblioteca remota `iframe_api`.** No MV3, as páginas da extensão só rodam scripts do próprio pacote (`script-src 'self'`) e a AMO proíbe código remoto. A `iframe_api` só serve de ponte por `postMessage`, então o [`src/player.js`](src/player.js) fala esse protocolo direto: manda `{"event":"listening"}` e recebe `onReady`, `onStateChange`, `onError` e `infoDelivery`. Os estados são os mesmos da IFrame Player API (0 = ENDED, 1 = tocando…).

**Chave do usuário.** Cada pessoa usa a própria chave, guardada em `browser.storage.local`. Não existe chave no código, e a cota de uma pessoa não afeta as outras.

**Sem servidor e sem coleta.** Nada sai do navegador além das chamadas à API do Google e do player. Ver [PRIVACY.md](PRIVACY.md).

**Permissões, e por quê:**
- `storage`: guardar a chave e as preferências.
- `declarativeNetRequestWithHostAccess` + `host_permissions` em `youtube-nocookie.com` / `youtube.com`: definir o `Referer` do player. Só vale nos sites listados e só para requisições das páginas da extensão.
- `host_permissions` em `www.googleapis.com`: chamar a API de dados.
- Sem `tabs`, sem `<all_urls>`, sem scripts de conteúdo: a extensão **não lê nenhum site** que você visita.

No MV3 o usuário pode negar as permissões de site. Se isso acontecer, a página mostra um aviso com o botão **Permitir**, que chama `permissions.request`.

**CSP das páginas** (manifest): scripts só do pacote; iframes só do player e das páginas da própria extensão (`'self'`, para o player Demo); imagens só das miniaturas; conexões só para `www.googleapis.com`.

## 4. O papel de cada arquivo

| Arquivo | O que faz |
|---|---|
| `manifest.json` | "Carteira de identidade" da extensão: nome, versão, ícones, permissões, CSP, IDs do Firefox (`gecko` e `gecko_android`) e a declaração de que não coleta dados. |
| `src/config.js` | Constantes num lugar só: contato, bloco `DONATION` (o único lugar obrigatório para trocar Pix/PayPal/Patreon), o `Referer` do player, o domínio do player, a URL do plano B e os valores padrão das configurações. |
| `src/background.js` | Página de fundo. Clique no ícone → abre ou foca a aba do Ibis. Cria a regra de sessão do `declarativeNetRequest` que coloca o `Referer` nas requisições do player feitas pela extensão. |
| `src/app.html` / `app.css` | A aba própria: formulário, player, tela de encerramento e resultados. CSS mobile primeiro; o cabeçalho **não** é fixo, para nunca cobrir o player. |
| `src/providers/` | **Camada de provedores (v1.1).** `common.js` define o formato comum (id, título, descrição, autor, miniatura, duração em segundos, url) e o contrato dos adaptadores; `youtube.js` embrulha `api.js` + `player.js`; `demo.js` + `demo-data.js` trazem os exemplos locais; `index.js` registra os sites. |
| `src/demo-player.html` / `.js` / `.css` | Player de demonstração (página local): "toca" alguns segundos com barra de progresso e avisa o fim por `postMessage`, como um player real. |
| `src/app.js` | Liga tudo: lê o formulário (inclusive o seletor de site, que fica lembrado), chama o adaptador do site, filtra, desenha os resultados (sempre com `textContent`, nunca `innerHTML`), controla o player e mostra a tela de encerramento no `ENDED`. `app.html?v=ID` toca um vídeo direto (`?site=demo&v=demo-ibis` no Demo). |
| `src/query.js` | Funções puras: separar termos, normalizar acentos, montar o `q` e conferir cada resultado campo a campo. Testado em `tests/query.test.mjs`. |
| `src/api.js` | Chamadas à API: `search.list` (100 unidades) + `videos.list` (1 unidade, para pegar a descrição completa e a duração). Traduz erros (cota, chave inválida, API desativada). |
| `src/player.js` | Cria o `<iframe>` do player (`enablejsapi=1`, `rel=0`, `playsinline=1`) e conversa com ele por `postMessage`. Aceita mensagens só do iframe e do domínio do player. |
| `src/storage.js` | Lê e grava as configurações: `browser.storage.local` na extensão, `localStorage` no modo site. |
| `src/options.html` / `options.js` | Página de Configurações: chave (com botão **Testar**, que gasta 1 unidade), resultados por página, filtro de conteúdo, região, idioma, domínio do player e um override opcional da doação (só neste navegador). |
| `src/privacy.html`, `PRIVACY.md` | Política de privacidade (página dentro da extensão + versão para o GitHub/AMO). |
| `icons/ibis.svg`, `icons/ibis-*.png` | Ícone original (um íbis-vermelho). Os PNGs (16/32/48/96/128) saem do SVG com `npm run icons`. |
| `scripts/make-icons.mjs` | Gera os PNGs do ícone (usa `rsvg-convert` ou o pacote Python `cairosvg`). |
| `scripts/build-site.mjs` | Plano B: gera `site/` com a mesma interface como site estático. |
| `tests/query.test.mjs` | Testes da montagem e do filtro da busca (`npm test`). |
| `tests/providers.test.mjs` | Testes da camada de provedores: contrato, formato comum, Demo, mapeamento do YouTube (com `fetch` simulado) e se as origens dos adaptadores batem com o `manifest.json`. |
| `tests/embed-harness/` | Bancada que testou o player dentro de `moz-extension://` (seção 2). |
| `docs/screenshots/` | Prints dos testes. |
| `web-ext-config.mjs` | Diz ao `web-ext` o que **não** entra no pacote (testes, scripts, docs…). |
| `.github/workflows/ci.yml` | Quando estiver no GitHub: roda `npm test` e `web-ext lint` a cada push. |
| `.github/workflows/pages.yml` | Plano B: publica `site/` no GitHub Pages, **só manualmente**. |

## 5. Como a busca é montada

A API tem um único campo de texto livre, o `q`. Ela entende `-termo` (excluir), `a|b` (ou) e aspas, mas **não deixa escolher em qual campo** (título, descrição, canal) cada termo deve estar. Por isso a busca é feita em duas etapas:

**Etapa 1: montar o `q`** (`buildQuery` em `query.js`)

| Campo | Vira no `q` |
|---|---|
| Termos no título: `receita bolo` | `receita bolo` |
| Termo geral: `Ana Maria` | `Ana Maria` |
| Frase exata: `de cenoura` | `"de cenoura"` |
| Excluir: `chocolate, "sem glúten"` | `-chocolate -"sem glúten"` |

Resultado: `receita bolo Ana Maria "de cenoura" -chocolate -"sem glúten"`. A página mostra a consulta enviada logo abaixo do botão. Vírgulas ou espaços separam termos; aspas juntam uma expressão.

A busca também manda `type=video` e `videoEmbeddable=true` (só vídeos que podem tocar fora do site), além de `order`, `safeSearch`, `regionCode` e `relevanceLanguage` das configurações.

**Etapa 2: conferir campo a campo** (`matchesFilters`), sem diferenciar maiúsculas nem acentos:
- cada termo de **título** precisa estar no título;
- cada **termo geral** precisa estar na descrição **ou** no nome do canal;
- a **frase exata** precisa estar no título ou na descrição;
- nenhuma **exclusão** pode estar no título, na descrição nem no canal.

Como o `search.list` devolve a descrição cortada, o `api.js` busca a descrição completa com `videos.list` (1 unidade para até 50 vídeos). A página informa quantos vídeos foram descartados. Se sobrar pouco, **Carregar mais** busca a próxima página (mais 101 unidades).

## 6. Como criar a sua chave de API (Google Cloud)

1. Entre em <https://console.cloud.google.com/> com uma conta Google.
2. No topo, clique no seletor de projeto → **Novo projeto** → dê um nome (ex.: `ibis-search`) → **Criar**.
3. Menu ☰ → **APIs e serviços** → **Biblioteca** → procure **YouTube Data API v3** → **Ativar**.
4. **APIs e serviços** → **Credenciais** → **Criar credenciais** → **Chave de API**. Copie a chave (começa com `AIza…`).
5. Clique na chave para editar, e:
   - em **Restrições de API**, escolha **Restringir chave** e marque só **YouTube Data API v3**;
   - em **Restrições de aplicativo**: na extensão, deixe **Nenhuma** (páginas `moz-extension://` não mandam referenciador, então a restrição por site bloquearia a chave). No modo site (plano B), use **Sites** com o endereço do site, ex.: `https://SEU-USUARIO.github.io/*`.
6. No Ibis Search, abra **Configurações**, cole a chave, clique em **Testar chave** e depois em **Salvar**.

Não precisa de cartão de crédito para a cota padrão. A chave é pessoal: não publique no GitHub.

## 7. Rodar e testar no computador

Requisitos: Node.js 18+ e Firefox 142+.

```bash
npm install          # instala o web-ext (ferramenta oficial da Mozilla)
npm test             # testes da montagem da busca
npm run lint         # web-ext lint (validação da AMO)
npm start            # abre um Firefox novo com a extensão carregada (recarrega ao salvar)
```

Sem o `web-ext`: abra `about:debugging#/runtime/this-firefox` → **Carregar extensão temporária…** → escolha o `manifest.json`. Ela some ao fechar o Firefox. O Firefox normal só instala extensões **assinadas** de forma permanente (seção 9).

## 8. Rodar e testar no Android

O ambiente em que esta extensão foi desenvolvida **não consegue** ligar por cabo USB no Galaxy A54. O jeito mais simples de testar no celular, então, é instalar um pacote **assinado e não listado** no Firefox para Android. O Firefox de lançamento **recusa** o `.zip` sem assinatura da Mozilla.

### O jeito mais simples: XPI não listado + "Instalar extensão a partir de um arquivo"

Funciona no **Firefox normal** do Galaxy A54 (não precisa do Nightly). O pacote precisa ser assinado pela Mozilla, mas **não precisa** aparecer na loja.

**O que é preciso de você (ainda não faça a assinatura):**
1. Uma **conta de desenvolvedor da AMO**, com a conta Mozilla que você está criando: <https://addons.mozilla.org/developers/>.
2. **Credenciais da API da AMO.** No painel do desenvolvedor: **Ferramentas → Gerenciar credenciais de API**. Crie um par **JWT issuer** (`--api-key`) e **JWT secret** (`--api-secret`). Não coloque esses valores no repositório, no código nem em um commit.
3. O **Firefox para Android 142 ou mais recente** no Galaxy A54 (☰ → Configurações → Sobre o Firefox). A extensão declara `strict_min_version` 142.0.
4. Um jeito de **mandar o arquivo `.xpi` para o celular** (Drive, WhatsApp, e-mail, cabo, etc.).

Quando tiver as credenciais e quiser testar, no computador com o repositório:

```bash
npx web-ext sign --source-dir . --channel=unlisted --artifacts-dir pacotes --api-key=SEU_JWT_ISSUER --api-secret=SEU_JWT_SECRET
# → gera um .xpi assinado em pacotes/
```

`--channel=unlisted` pede só a assinatura, **sem** listar na loja. Na primeira vez o ID `ibis-search@toryu` fica preso a essa extensão, listada ou não.

**No Galaxy A54:**
1. Envie o `.xpi` para o celular e salve (a pasta Downloads serve).
2. Abra o Firefox → ☰ → **Configurações** → **Sobre o Firefox**.
3. Toque **cinco vezes** no logo do Firefox, rápido. Aparece um aviso de que o menu de depuração foi liberado (só precisa fazer isso uma vez).
4. Volte para **Configurações**. Deve aparecer **Instalar extensão a partir de um arquivo** (em algumas versões: "Instalar complemento a partir de um arquivo").
5. Escolha o `.xpi` → confira as permissões → **Adicionar**.
6. Abra ☰ → **Extensões** → **Ibis Search**. Cadastre a chave da API nas Configurações e faça uma busca de teste. Confirme se o vídeo toca até o fim e se a tela de encerramento aparece (contato e Pix). Isso é o que ainda falta confirmar no Android.

Não rode o `web-ext sign` até ter as credenciais e decidir testar. O `.zip` em `pacotes/` **não** instala no Firefox de lançamento do Android.

### Alternativa: cabo USB no seu computador (desenvolvimento)

Se o Galaxy A54 estiver no cabo no *seu* computador, com o repositório, dá para carregar a extensão temporariamente, **sem assinar**:
1. No celular: ative as **Opções do desenvolvedor** e a **Depuração USB**.
2. Instale o **Firefox** (ou Firefox Nightly) e ative em ☰ → Configurações → **Depuração remota via USB**.
3. No computador: instale o `adb` (Android Platform Tools) e confira com `adb devices`.
4. Rode:
   ```bash
   npm run start:android
   # é o mesmo que: npx web-ext run -t firefox-android --android-device=AUTO
   # para o Nightly: acrescente --firefox-apk org.mozilla.fenix
   ```
5. Toque no menu ⋮ → **Extensões** → **Ibis Search** para abrir a aba. Para ver o console, use `about:debugging` no computador. A extensão some ao desconectar o `web-ext`.

### Depois de publicada, ou pelo Nightly
- **Loja da AMO:** o Firefox para Android (120+) instala qualquer extensão da AMO marcada como compatível com Android. Basta abrir a página dela no celular.
- **Coleção (Nightly/Beta):** em ☰ → Configurações → Sobre o Firefox Nightly, toque 5 vezes no logo para liberar o menu de depuração. Depois use **Coleção personalizada de extensões** com o ID da sua conta Mozilla e o nome da coleção. Serve para testar antes da publicação pública. O Nightly também permite, em casos avançados, desligar `xpinstall.signatures.required` em `about:config` e instalar um zip sem assinatura; o caminho oficial e mais simples continua sendo o XPI não listado, acima.

## 9. Empacotar e publicar na loja da Mozilla (AMO)

```bash
npm run build
# → pacotes/ibis_search-2.0.0.zip  (pacote NÃO assinado)
```

Publicar (precisa da sua conta Mozilla de desenvolvedor):
1. Crie a conta em <https://accounts.firefox.com/> e entre em <https://addons.mozilla.org/developers/>.
2. **Enviar um novo complemento** → **Nesta loja** (listado) → envie o `.zip`.
3. Marque **Firefox** e **Firefox para Android**.
4. Pergunta do código-fonte: **não** precisa enviar separado, porque o código não é minificado nem transpilado.
5. Preencha a listagem: nome, resumo, categoria, licença MIT, link da política de privacidade (use o `PRIVACY.md` no GitHub) e o link do repositório.
6. **Notas para o revisor** (sugestão):
   > A extensão usa declarativeNetRequest só para definir o cabeçalho Referer nas requisições sub_frame para youtube-nocookie.com/youtube.com feitas pelas páginas da própria extensão (initiatorDomains = UUID da extensão). Páginas moz-extension:// não enviam Referer, e o player incorporado recusa a reprodução sem ele (Erro 153). A documentação oficial do player orienta apps desktop/WebView a definir o Referer com uma URL HTTPS que identifique o app. Nenhum outro site é afetado. Sem código remoto: o controle do player é feito por postMessage em src/player.js.
7. Depois de aprovado, para enviar atualizações pela linha de comando: gere credenciais em **Ferramentas → Gerenciar credenciais de API** e rode `npx web-ext sign --channel=listed --api-key=... --api-secret=...`.

⚠️ **O ID `ibis-search@toryu` (em `manifest.json`) fica preso à extensão para sempre** depois do primeiro envio, seja listado (loja) ou não listado (assinatura só para testar). Já está definido; não mude depois do primeiro `web-ext sign` ou envio à AMO.

## 10. Plano B: site estático no GitHub Pages ou Vercel

Hoje **não precisa**: o player funciona dentro da extensão (seção 2). Fica pronto para o caso de o Firefox deixar de aceitar a regra de Referer.

```bash
npm run build:site     # gera site/ (mesma interface; configurações no localStorage)
```

- **GitHub Pages:** suba o repositório, vá em Settings → Pages → Source: **GitHub Actions** e rode à mão o workflow **Publicar site (plano B)** (`.github/workflows/pages.yml`). O endereço fica `https://judasbaddragon-dot.github.io/ibis-search/` (grátis, sem domínio).
- **Vercel:** importe o repositório, use o Build Command `node scripts/build-site.mjs` e o Output Directory `site`. O endereço fica `https://ibis-search.vercel.app` ou parecido (grátis).
- O endereço fica `https://judasbaddragon-dot.github.io/ibis-search/`. Se um dia precisar do plano B no ícone da extensão, coloque essa URL em `HOSTED_UI_URL` (`src/config.js`). Enquanto o player interno funcionar, deixe o campo vazio.

Num site `https://` o navegador envia o `Referer` sozinho, então o player funciona sem regra nenhuma (testado em `http://127.0.0.1`: tocou até o fim e mostrou a tela de encerramento).

## 11. Limites conhecidos

- **Cota da API:** 10.000 unidades por dia, por projeto do Google Cloud. Ela renova à meia-noite do horário do Pacífico. Cada busca ou "Carregar mais" gasta cerca de **101 unidades** (`search.list` = 100 + `videos.list` = 1), ou seja, umas **99 buscas por dia** por pessoa. "Testar chave" gasta 1. Para aumentar a cota, é preciso pedir ao Google e passar por uma auditoria.
- **Filtro no cliente:** os filtros por campo trabalham sobre os até 50 resultados de cada página. Uma busca muito restrita pode descartar quase tudo, e aí é preciso clicar em "Carregar mais". `totalResults` da API é só uma estimativa.
- **Ponte do player:** o protocolo `postMessage` não é documentado oficialmente (a `iframe_api` usa o mesmo por baixo). Se ele mudar, o vídeo **continua tocando**, mas a tela de encerramento pode deixar de aparecer sozinha.
- **Referer via regra de rede:** depende do Firefox continuar permitindo `declarativeNetRequest` alterar o `Referer`. Se parar, use o plano B.
- **Android:** a abertura pelo menu ⋮ → Extensões é o jeito do Firefox Android (não há barra de ícones). A regra de Referer foi testada no Firefox de computador; confirme no aparelho com o XPI não listado (seção 8). O Firefox 142+ é exigido (`strict_min_version`).
- **Reaproveitar a aba:** sem a permissão `tabs`, o Firefox pode não informar o endereço das abas. Nesse caso cada clique no ícone abre uma aba nova.
- **Vídeos com restrição** (idade, região, incorporação desativada) mostram uma mensagem e um link "Assistir no site original".

## 12. Regras da plataforma que o código respeita

- Nada é desenhado **sobre** o player enquanto ele toca. Título e botões ficam abaixo, e o cabeçalho da página não é fixo.
- O player tem no mínimo **200×200 px**.
- `rel=0`: as sugestões no fim do vídeo ficam limitadas ao mesmo canal. A tela de encerramento própria aparece **depois** do `ENDED`, quando o player já saiu da página.
- O nome e o ícone **não usam** a marca nem o logo da plataforma.
- `Referer` definido com uma URL que identifica o app, como pede a documentação.
- Política de privacidade com link para a política do Google.
- Antes de publicar, vale ler os [Termos dos Serviços de API](https://developers.google.com/youtube/terms/api-services-terms-of-service) e as [Políticas do Desenvolvedor](https://developers.google.com/youtube/terms/developer-policies).

## 13. Roteiro (próximas versões)

- **Modo família** (fora da v1): lista de canais/vídeos aprovados e senha para sair do modo. Ideia: guardar a lista em `storage.local`, a senha como hash (PBKDF2 via `crypto.subtle`) e filtrar os resultados por `channelId`.
- Traduções (`_locales/`) para inglês e espanhol.
- Filtros extras da API: duração (`videoDuration`), data (`publishedAfter`), legendas (`videoCaption`).
- Histórico local opcional (desligado por padrão).
- Outras plataformas de vídeo: a camada de provedores (v1.1) já está pronta; veja na seção 15 o que falta em cada site avaliado.

## 14. Contato, doação e o que ainda falta

### Contato (já preenchido)
Na tela de encerramento e na política de privacidade:
- E-mail: [judasbaddragon@gmail.com](mailto:judasbaddragon@gmail.com)
- WhatsApp: [+55 44 98850-7754](https://wa.me/5544988507754)
- Pix (mesma chave do WhatsApp): `+55 44 98850-7754`

Os textos ficam em `CONTACT` e `DONATION` no [`src/config.js`](src/config.js).

### Como trocar o método de doação

O único lugar obrigatório é o bloco **`DONATION`** em [`src/config.js`](src/config.js):

```js
DONATION: Object.freeze({
  label: 'Apoie o projeto',
  method: 'Pix',                      // ex.: 'Pix', 'PayPal', 'Patreon'
  text: 'Pix: +55 44 98850-7754',     // o que aparece na tela
  url: '',                            // vazio no Pix; depois: 'https://paypal.me/...' ou 'https://www.patreon.com/...'
}),
```

- Se `text` e `url` ficarem os dois vazios, o bloco de doação **some** da tela de encerramento.
- Para valer para todo mundo, publique uma versão nova depois de editar.
- Para testar outro texto ou link **só neste navegador**, sem republicar: abra **Configurações** e preencha "Doação na tela de encerramento". Campos em branco usam o padrão do `config.js`. Isso não muda o pacote que outras pessoas instalam.
- Dá para conferir a tela sem esperar um vídeo terminar: abra `src/app.html?end=1`.

### O que ainda falta (TODO(owner))
- `DONATION.url` (e o texto) quando existirem PayPal e/ou Patreon.

Já preenchido: o ID `gecko` é `ibis-search@toryu`; `homepage_url` aponta para o repositório; `PLAYER_REFERER` usa `https://judasbaddragon-dot.github.io/ibis-search/`; `HOSTED_UI_URL` fica vazio enquanto o player interno funcionar.


## 15. Sites suportados (v1.1)

O formulário tem um campo **Site**. O último site escolhido fica salvo (em `storage.local`, junto das outras preferências). Cada site é um **adaptador** em `src/providers/` com o mesmo contrato:

- `search(campos, configurações, página)` → `{ items, nextPageToken, query }`, com cada item no formato comum `{ provider, id, title, description, author, thumbnail, duration (segundos), url, publishedAt }` (mais `channelTitle` = `author`, o nome que o `matchesFilters` usa);
- `createPlayer(caixa, { onState, onEnded, onError })` → `{ load(item), destroy() }`. O `onEnded` dispara a tela de encerramento.

`query.js` e `matchesFilters` **não mudaram**: todo site passa pelo mesmo filtro campo a campo. Para incluir um site novo, crie o adaptador, registre em `providers/index.js` e libere **só os domínios dele** no `manifest.json` (`host_permissions` e CSP `connect-src`/`frame-src`). O teste `providers.test.mjs` falha se as origens dos adaptadores não baterem com o manifest.

| Site | Situação | Busca | Player / fim do vídeo |
|---|---|---|---|
| **YouTube** | ✅ incluído | API de dados v3, chave do usuário | iframe oficial + `postMessage` (estado 0) + regra de `Referer` |
| **Demo** | ✅ incluído | catálogo local de 12 vídeos de exemplo, páginas de 6 | `demo-player.html` local, avisa o fim por `postMessage` |
| Dailymotion | ❌ fora | API pública funciona sem chave (testada) | Desde 2026 o embed **exige um Player ID** criado numa conta do Dailymotion Studio; sem ele, `geo.dailymotion.com/player.html` responde **403** (testado, inclusive com `Referer`). E o evento de fim só existe pela biblioteca JS remota do player, que a CSP do MV3 e a AMO não permitem; o iframe puro não manda eventos. |
| Niconico | ❌ fora | Snapshot Search API funciona sem chave (testada, com `_context`) | O player embed decide para quem mandar os eventos pelo `document.referrer`; páginas `moz-extension://` não têm referrer, então **nenhum evento chega** (testado: 0 mensagens; num site http comum chegam). Além disso, no teste o vídeo não tocou (`unexpected_error`) e os termos da API proíbem uso "com fins lucrativos", o que conflita com o bloco de doação. |
| Bilibili | ❌ fora | Não há API pública oficial de busca; os endpoints do site são internos, com assinatura `wbi` e proteção antirrobô | — |
| Vimeo | ❌ fora | A API exige token (testado: erro 8003 "app didn't receive the user's credentials") | — |

Permissões: a v1.1 **não pediu nenhum domínio novo** (os sites incluídos são o YouTube, que já existia, e o Demo, que é local). A única mudança na CSP é `frame-src 'self'`, para o player Demo. Nenhuma regra de `Referer` nova. Continua sem coleta de dados.

**Como foi testado (3/dez/2026, Firefox 161.0.1 headless):**
- `npm test`: 21 testes (13 da busca + 8 dos provedores).
- Extensão real com um script de teste injetado numa cópia: escolher **Demo** → título `bolo`, excluir `"sem glúten"` → 1 resultado (5 descartados) → clique → player Demo → fim → tela de encerramento, com o player removido. Ao reabrir a aba, o seletor voltou em **Demo** (último site lembrado).
- `app.html?site=demo&v=demo-ibis` e `app.html?site=youtube&v=tCDvOQI3pco` (vídeo de 11 s): os dois chegaram ao fim e mostraram a tela de encerramento.
- Busca real no YouTube pelo adaptador (`bolo cenoura`, excluir `chocolate`): 14 itens no formato comum, 2 passaram no filtro.

| Resultados (Demo) | Tocando (Demo) | Encerramento |
|---|---|---|
| ![Resultados Demo](docs/screenshots/v11-demo-resultados.png) | ![Tocando Demo](docs/screenshots/v11-demo-tocando.png) | ![Encerramento](docs/screenshots/v11-demo-encerramento.png) |

## 16. Busca em qualquer site (v2.0)

### Como usar
1. Toque no ícone do Ibis (no Android: ☰ → **Extensões** → **Ibis Search**). Abre a aba **Sites**.
2. Em **Site**, digite ou cole o endereço: `example.com`, `www.loja.com.br/blog` ou uma URL completa. Não precisa abrir o site.
3. Preencha os campos: **Todas estas palavras**, **Frase exata**, **Qualquer uma destas**, **Excluir**. Em **Mais opções**: tipo de arquivo, data e "Como buscar" (automático, só o site, só a web).
4. **Buscar.** Na primeira vez em cada site, o Firefox pergunta se o Ibis pode acessar aquele site (e os buscadores de reserva). Toque em **Permitir**. Para não ser perguntado a cada site novo, use **Sites aprendidos → Permitir todos os sites de uma vez**.
5. Os resultados aparecem na própria página do Ibis, com o **método usado** em destaque. Tocar num resultado abre a página numa aba nova. Os que os filtros descartaram ficam numa lista recolhida ("ver mesmo assim"), com o motivo.

### Como o motor funciona (sem API, sem chave)
```
endereço ─► receita guardada? ──sim──────────────────────────────┐
              │ não                                               ▼
              ▼                                      baixa a página de resultados
   1. OpenSearch (<link rel="search"> → template)       do próprio site
   2. <form> de busca da página (action + campo)              │
   3. padrões: /search?q=  ?s= (WordPress)  ?query= …         ▼
                                                  extração genérica (blocos repetidos
                                                  com link + título; tira menu,
                                                  lateral, rodapé, paginação)
                                                              │
                          resultados com as palavras? ──não──►  buscador da web com site:
                                    │ sim                     DuckDuckGo → DuckDuckGo Lite
                                    ▼                         → Bing → Mojeek (HTML, sem chave)
                       filtros no aparelho: exclusões, frase exata,
                       "qualquer uma", tipo de arquivo, data
                                    ▼
                         lista própria do Ibis (método rotulado)
```
- **Receitas por domínio** ficam em `storage.local` (`ibisSites`). Só é guardada a receita que **de fato** trouxe resultados. "Esquecer" apaga.
- **Site que ignora a busca:** se a página devolvida não tem as palavras buscadas em pelo menos 1/4 dos itens (o site devolveu a página inicial, por exemplo), isso não conta como resultado e o Ibis passa para o próximo método.
- **MediaWiki** (Wikipédia e outras wikis): o Ibis acrescenta `fulltext=1` para receber a lista de resultados em vez de pular direto para o artigo de mesmo título. Se outro site abrir direto uma página, ela vira 1 resultado e o Ibis completa com o buscador da web.
- **Consulta do site × da web:** para a busca do site vão só as palavras e a frase (buscas de site raramente entendem operadores). Para a web vai a consulta completa: `site:dominio palavras "frase" a OR b -excluir filetype:pdf`. A consulta enviada aparece na tela.
- **Tipo de arquivo** usa sempre o buscador da web. **Data** filtra de verdade no buscador da web; na busca do site, só onde a página mostra `<time datetime>`.
- **Verificação anti-robô** (Cloudflare, Anubis etc.) é detectada e tratada como "site não legível": vai para a web.
- Sem cookies (`credentials: 'omit'`), tempo limite de 15 s por página, charset respeitado (sites em ISO-8859-1 funcionam).

### Arquivos novos
| Arquivo | Papel |
|---|---|
| `src/web.html`, `src/web.js` | Página **Sites**: formulário, pedido de permissão no clique, lista de resultados, sites aprendidos. |
| `src/web/engine.js` | O motor: descoberta, extração genérica, buscadores de reserva, filtros. Módulo puro (recebe `fetch`/`DOMParser` de fora), por isso roda igual no Firefox e no Node. |
| `src/web/fetch.js` | Baixa uma página sem cookies, com tempo limite e decodificação pelo charset. |
| `tests/web-engine.test.mjs` | Testes offline (jsdom): descoberta, extração, filtros, fallback, manifesto. Rodam no `npm test`. |
| `tests/live-sites.mjs` | Teste **ao vivo** contra sites reais (`npm run test:live`). `SAVE=1` guarda as páginas em `tests/fixtures/`. |
| `tests/e2e/run_web.py` | Teste ponta a ponta no **Firefox de verdade** (headless): instala a extensão, preenche, busca e tira prints. |

### Permissões (por que e como)
- `optional_host_permissions: ["*://*/*"]`: **opcional**. A extensão instala sem acesso a site nenhum; o Firefox pergunta **na hora**, site por site (o pedido sai do clique em Buscar, como o Firefox exige). No Android isso funciona a partir do Firefox 128; a extensão exige 142+.
- A permissão serve só para a página do Ibis **ler as páginas de resultados**. Não há scripts de conteúdo: o Ibis não lê nem altera as páginas que você visita.
- CSP: `connect-src 'self' https:` (só HTTPS; endereços `http://` são promovidos para `https://`).

### Testes (9 de dezembro de 2026)
- `npm test`: **35/35** (14 novos do motor + os 21 da v1, inalterados).
- `npx web-ext lint`: **0 erros, 0 avisos**.
- Firefox 162 headless de verdade (`tests/e2e/run_web.py`, tela de celular 412×915 e desktop): busca na Wikipédia, no blog da Mozilla, na Allbirds e na BBC funcionou dentro da extensão, com o pedido de permissão aceito e a receita guardada.

**Ao vivo, por site** (`npm run test:live`, rodado de um servidor em datacenter, sem cookies):

| Tipo | Site | Resultado |
|---|---|---|
| Blog WordPress | `blog.mozilla.org` | ✅ Busca do site, descoberta pelo **formulário** (`/en/?s=`). 12 resultados; 6 descartados pela exclusão `advertising`. |
| Wikipédia | `pt.wikipedia.org`, `en.wikipedia.org` | ✅ Busca do site, descoberta pelo **OpenSearch**. 16–19 resultados com trechos. |
| Notícias | `www.bbc.com` | ✅ Busca do site por **padrão** (`/search?q=`). 9 resultados. |
| Notícias | `www.cnnbrasil.com.br` | ↪️ O formulário e o `?s=` devolvem as últimas notícias, sem relação com a busca. Detectado; vai para a web. |
| Notícias | `apnews.com` | ↪️ HTTP 403 anti-robô para o servidor de teste; vai para a web. No primeiro teste o DuckDuckGo devolveu 10 resultados de `apnews.com`. |
| Fórum | `discourse.mozilla.org` | ↪️ Discourse monta a busca por JavaScript: OpenSearch achado, HTML sem resultados. Vai para a web (o parser do DuckDuckGo Lite foi validado com uma página real deste fórum, salva em `tests/fixtures/`). |
| Fórum | `forums.debian.net` (phpBB) | ↪️ Verificação anti-robô (Anubis) detectada; vai para a web. |
| E-commerce | `www.allbirds.com` (Shopify) | ✅ Busca do site por **padrão** (`/search?q=`). 21 produtos com "wool" e a frase "runner". |
| E-commerce | `www.mercadolivre.com.br` | ↪️ Para o servidor de teste, o site manda para uma "verificação de conta". Vai para a web. No celular ainda não foi testado. |
| E-commerce | `books.toscrape.com` | ↪️ Sem busca; o `?s=` devolve a home. Detectado (nenhum item com a palavra); vai para a web. |
| Site JS | `react.dev` | ↪️ Sem busca no HTML (usa Algolia por JavaScript). Vai para a web. |

**Buscadores de reserva:** na primeira rodada, o DuckDuckGo HTML respondeu de verdade (resultados com `site:` para `pt.wikipedia.org`, `apnews.com` e `wordpress.org`). Depois de algumas consultas seguidas, o DuckDuckGo, o DuckDuckGo Lite e o Mojeek passaram a pedir verificação anti-robô para o IP do servidor de teste, e o Bing passou a ignorar o `site:`. O Ibis detecta isso, diz na tela quais buscadores falharam e oferece o link **Abrir esta busca no DuckDuckGo** (no navegador do celular ela costuma passar). Em casa ou no 4G, com um IP comum, esses buscadores costumam responder normalmente, mas **isso ainda precisa ser confirmado no Galaxy A54**.

![Fallback quando todos os buscadores bloqueiam](docs/screenshots/v2-celular-fallback-bloqueado.png)

### Limites conhecidos (modo Sites)
- **Sites que só montam a lista por JavaScript** (Discourse, lojas em React/Next, Algolia): a página baixada não tem os resultados. O Ibis não executa o JavaScript do site (por segurança), então usa o buscador da web com `site:`, que depende do que o buscador indexou.
- **Verificações anti-robô** (Cloudflare, Anubis, DataDome) e páginas que pedem login: como o Ibis não manda cookies, a verificação que você já passou no navegador não vale para ele. Vai para a web.
- **Buscadores de reserva** podem limitar muitas consultas seguidas (verificação anti-robô). O Ibis tenta quatro, em ordem, e mostra o link manual.
- **Heurística genérica:** em layouts incomuns o trecho pode vir com texto de botão ("Quick add", preço) ou um título incompleto; a lista ainda aponta para as páginas certas.
- **Filtro de frase exata e exclusões** olham título, trecho e endereço. Se a frase só aparece no corpo da página, o resultado vai para "descartados" (dá para ver mesmo assim).
- **Sem "carregar mais"** no modo Sites por enquanto: vem a primeira página de resultados de cada método.
- **Só HTTPS.**
- **Modo site estático (plano B):** a busca em qualquer site só funciona dentro da extensão, porque uma página comum não pode ler outros sites (CORS).

### Instalar a v2.0 no Galaxy A54
O Firefox de lançamento do Android só instala pacotes **assinados pela Mozilla**. O `.zip` de `npm run build` serve para o computador (`about:debugging` → Carregar extensão temporária) e para o caminho do cabo USB (seção 8).
1. Gere o XPI assinado e **não listado** (não aparece na loja): `npx web-ext sign --source-dir . --channel=unlisted --artifacts-dir pacotes --api-key=SEU_JWT_ISSUER --api-secret=SEU_JWT_SECRET`. As credenciais são as da AMO (Ferramentas → Gerenciar credenciais de API).
2. Mande o `pacotes/ibis_search-2.0.0.xpi` para o celular.
3. Firefox → ☰ → Configurações → Sobre o Firefox → toque 5 vezes no logo → volte → **Instalar extensão a partir de um arquivo** → escolha o `.xpi` → **Adicionar**.
4. Se a v1 já estiver instalada, a v2 entra por cima (mesmo ID `ibis-search@toryu`), mantendo a chave e as preferências.
5. Abra ☰ → Extensões → Ibis Search, digite um site e busque. Na primeira busca o Firefox pede a permissão do site: **Permitir**.

## Licença

MIT. Veja [LICENSE](LICENSE).
