# Aurora Substorm Monitor

## Previsão por localização

A página `/` continua dedicada a Överkalix. O botão **Minha localização / My location** abre `/local/`, que aceita uma cidade europeia ou a localização aproximada do dispositivo, apenas depois do clique e da autorização do visitante. A seleção não é persistida; a preferência de idioma é guardada no navegador.

O mesmo cálculo é usado pelas duas páginas. Na página local, o oval NOAA, a luz solar, as nuvens e o mapa Windy usam as coordenadas selecionadas. A busca no oval considera todas as direções. A meteorologia consulta o ponto local e oito pontos a 75 km; as janelas exigem Sol abaixo de -6° e cobertura de nuvens de até 45%. Horários meteorológicos usam instantes Unix e são exibidos no fuso retornado pelo Open-Meteo, inclusive para localização do dispositivo e mudanças de horário de verão.

As leituras solares e o HUXt são globais. Eles não são apresentados como uma probabilidade local. As câmeras continuam identificadas como uma galeria nórdica e islandesa, e o diário pessoal permanece somente no desenvolvimento da página principal.

### Magnetômetros e cobertura

A API `/api/magnetometers` mantém as quatro estações originais por padrão. O parâmetro `stations` aceita até quatro códigos de uma lista fechada de 13 fontes FMI/IRF verificadas. A página local escolhe estações a até 550 km, com limites de latitude e de setor longitudinal. Leituras antigas ou ausentes não recebem valor zero nem entram no índice. Essa regra de proximidade fornece contexto regional e não é uma calibração de visibilidade para cada cidade.

A Islândia e outras áreas europeias sem uma fonte numérica recente integrada continuam com previsão de oval, clima e escuridão. O painel informa que a leitura magnética não está disponível. Em 1 de novembro de 2026, os endereços públicos antigos de Leirvogur não estavam acessíveis; o catálogo NASA CDAWeb para `THG_L2_MAG_LRV` terminava em 14 de outubro de 2026. Esse arquivo não foi usado como sinal em tempo real.

Fontes:

- [FMI IMAGE, dados em tempo real e licença CC BY 4.0](https://space.fmi.fi/image/realtime/UT/)
- [IRF Kiruna](https://www2.irf.se/maggraphs/)
- [Serviço meteorológico islandês, Leirvogur](https://en.vedur.is/weather/articles/nr/2549)
- [Condições de acesso aos dados TGO](https://flux.phys.uit.no/div/DataAccess.html), cujos dados numéricos não foram integrados
- [Open-Meteo Geocoding / GeoNames](https://open-meteo.com/en/docs/geocoding-api)

### Dados do NOAA, frescor e falhas

**Mapa do oval e vento solar.** O mapa do oval (`OvalMap`) desenha o modelo OVATION do NOAA sobre a costa do mundo, embutida no app (`world-atlas`), sem provedor de mapas e sem pedidos externos; passar o cursor ou tocar mostra o sinal de cada ponto. O painel de vento solar (`SolarWindPanel`) mostra velocidade, densidade, pressão dinâmica e tempo estimado de chegada (1,5 milhão de km ÷ velocidade), além de Bz, By e Bt em 2, 6 ou 24 h (UTC).

Os dados do NOAA SWPC passam por `/api/noaa?path=...` (arquivo `api/noaa.js`). A rota só aceita uma lista fechada de caminhos, reduz os arquivos grandes (histórico de 24 h do `rtsw`, oval só da Europa, Islândia e calota polar) e responde com cache no CDN, de modo que todos os visitantes compartilham a mesma consulta. Se ela falhar, o app usa o Cloudflare Worker antigo como reserva (`src/utils/noaaClient.js`).

- O Kp é consultado a cada 5 minutos; as demais fontes, a cada minuto. Com a aba oculta, nada é consultado; ao voltar, a tela atualiza na hora.
- Cada leitura mostra a hora do dado (não a hora da consulta). Satélite com mais de 15 min fica cinza com o aviso "atrasado", e o nível de atividade solar não passa de "baixa" até chegarem dados novos. Kp acima de 4 h também é sinalizado.
- Se uma fonte falhar, a última leitura conhecida continua na tela, com um aviso. O vento solar usa `rtsw_wind_1m.json` como reserva quando o resumo falha ou está velho.
- `getAuroraChance` devolve `high`, `moderate` ou `low`; a tradução acontece na interface (`chance.*` em `src/extraTranslations.js`).

### Avisos de atividade

Na página principal, **Avisar quando a atividade subir** liga notificações do navegador (e, opcionalmente, um som) quando a atividade sobe até o nível escolhido, com espera de 30 minutos entre avisos. A preferência fica só neste navegador. Os avisos funcionam enquanto a página está aberta; avisar com o app fechado exigiria push de servidor, que não está incluído.

### Segurança

`vercel.json` define `nosniff`, `Referrer-Policy` e `Permissions-Policy`, e uma `Content-Security-Policy-Report-Only`. Depois de abrir o site publicado e confirmar que o console do navegador não mostra violações, troque o nome do cabeçalho para `Content-Security-Policy` para que ela passe a bloquear. Se adicionar uma câmera, mapa ou API de outro domínio, inclua o domínio na política.

### Verificação e publicação

`npm test` verifica separação regional, direções do oval, luz solar, horários, rejeição de dados magnéticos atrasados, frescor dos dados solares, a API do NOAA e as regras de aviso. `npm run build` gera o site de produção. `npm run dev` também serve as APIs de magnetômetros, NOAA e HUXt para a prévia local. As duas rotas `/local` e `/local/` têm encaminhamento explícito em `vercel.json`.

Nenhuma credencial ou nova assinatura é necessária para esta alteração. As consultas meteorológicas continuam usando o provedor já existente. A disponibilidade e os termos dos provedores continuam se aplicando.

## Diário pessoal de observações

O diário que registra aurora vista em Överkalix é uma ferramenta pessoal. Ele não aparece no site público e não envia registros para terceiros.

Para usá-lo no seu computador:

1. Abra este repositório no Terminal.
2. Execute `npm install` apenas na primeira vez.
3. Execute `npm run journal`.
4. O navegador abrirá o endereço local, normalmente `http://127.0.0.1:5173`.

Deixe a janela do Terminal aberta enquanto estiver registrando as observações. Para encerrar, use `Ctrl + C` nessa janela.

Os dados ficam apenas no perfil deste navegador. Use o botão **Exportar JSON** regularmente para manter uma cópia permanente. Uma futura versão com histórico compartilhado e gráficos deve usar banco de dados com autenticação, nunca um formulário público.
