# Política de privacidade do Ibis Search

**Resumo: o Ibis Search não coleta, não guarda em servidor e não compartilha nenhum dado seu.** O projeto não tem servidor próprio.

## O que fica no seu aparelho
- A sua chave de API e as suas preferências (resultados por página, região, idioma, filtro de conteúdo, domínio do player e, se você preencher, um texto/link de doação só deste navegador), no armazenamento local da extensão (`browser.storage.local`). No modo site, no `localStorage` do navegador.
- **Modo Sites (v2):** as "receitas" de busca de cada site que você usou (por exemplo, `pt.wikipedia.org → OpenSearch`, com o endereço-modelo da busca) e o último site e modo escolhidos, também no `browser.storage.local`. Dá para apagar em **Sites aprendidos → Esquecer**.
- A extensão não salva histórico de buscas, de resultados nem de vídeos assistidos.
- Para apagar tudo, remova a extensão (ou limpe os dados do site, no modo site).

## Com quem o navegador conversa

### Modo Sites (busca em qualquer site, v2)
- **O site que você digitou:** o seu navegador baixa a página inicial (para descobrir como o site pesquisa) e a página de resultados, com os seus termos de busca. É o mesmo que você abrir a busca do site, só que **sem cookies** (`credentials: 'omit'`): o site não recebe sua sessão nem seu login.
- **Buscadores públicos, só quando o site não tem busca legível:** DuckDuckGo (`html.duckduckgo.com` e `lite.duckduckgo.com`), Bing (`www.bing.com`) e Mojeek (`www.mojeek.com`), recebendo a consulta com `site:` e os seus termos. Também sem cookies.
- O Ibis **não tem servidor**: nada passa por nós, nada é enviado ao autor.

### Permissão de acesso a sites
- O manifesto declara `optional_host_permissions: ["*://*/*"]`. É **opcional**: a extensão instala sem acesso a site nenhum.
- Na hora da busca, o Firefox pergunta se você permite o acesso **àquele site** (e aos buscadores acima). Você também pode tocar em **Permitir todos os sites de uma vez**.
- Essa permissão serve **só** para a página do Ibis ler as páginas de resultados. A extensão **não** tem scripts de conteúdo, não lê nem altera as páginas que você visita e não vê suas abas.
- Para revogar: Extensões → Ibis Search → Permissões.

### Modo Vídeos
- **API de dados do Google (`www.googleapis.com`)**: recebe os termos da busca e a sua chave para devolver os resultados. Sem cookies.
- **Player incorporado oficial (`www.youtube-nocookie.com` ou `www.youtube.com`)**: carrega e toca o vídeo que você escolheu. O player é do Google e segue a [Política de Privacidade do Google](https://policies.google.com/privacy).
- **Site "Demo"**: os exemplos e o player de demonstração são locais; nada é enviado para lugar nenhum.
- **Miniaturas (`i.ytimg.com`)**.

Ao carregar o player, a extensão envia no cabeçalho `Referer` uma URL fixa que identifica o aplicativo (e não a página que você está vendo). O player exige essa identificação.

## Declaração à Mozilla
O manifesto declara `data_collection_permissions: { "required": ["none"] }`: a extensão não coleta dados. Não há telemetria, análise de uso, rastreadores nem anúncios.

## Contato
- E-mail: [judasbaddragon@gmail.com](mailto:judasbaddragon@gmail.com)
- WhatsApp: [+55 44 98850-7754](https://wa.me/5544988507754)
- Pix (mesma chave do WhatsApp): +55 44 98850-7754

_Última atualização: 9 de dezembro de 2026 (v2.0.0)._
