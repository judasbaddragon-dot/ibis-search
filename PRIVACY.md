# Política de privacidade do Ibis Search

**Resumo: o Ibis Search não coleta, não guarda em servidor e não compartilha nenhum dado seu.** O projeto não tem servidor próprio.

## O que fica no seu aparelho
- A sua chave de API e as suas preferências (resultados por página, região, idioma, filtro de conteúdo, domínio do player e, se você preencher, um texto/link de doação só deste navegador), no armazenamento local da extensão (`browser.storage.local`). No modo site, no `localStorage` do navegador.
- A extensão não salva histórico de buscas nem de vídeos assistidos.
- Para apagar tudo, remova a extensão (ou limpe os dados do site, no modo site).

## Com quem o navegador conversa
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

_Última atualização: dezembro de 2026._
