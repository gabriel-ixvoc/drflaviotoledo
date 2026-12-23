# Site do Dr. Flávio Toledo (versão de dezembro de 2026)

Site estático com várias páginas, gerado por um script Node e servido por nginx no Easypanel. Direção escolhida pelo cliente em 02/12/2026: "padrão premium de médico" (azul-marinho, branco e fotos reais do médico), no nível de acabamento dos sites do Instituto Pastore, do Dr. Gabriel Mendia, do Dr. Pedro Sarzi e da Bio Health. Sem 3D por enquanto: o 3D entra quando o site da COE for refeito.

Versões anteriores, guardadas em `../_arquivo/`:
- a V2 minimalista "Sem pressa" (rejeitada);
- a V1 refinada (julgada "muito simples").

**Visual premium "Folha editorial" (07/12/2026):** spec, decisões e o que ficou da revisão final em [docs/visual-premium.md](docs/visual-premium.md).

**Site completo (16/12/2026, branch `site-completo-coe`):** os 3D, as páginas de joelho, quadril, coluna, mão e punho e tratamentos, as esculturas do esporte e o contato em etapas vieram do site da COE, recoloridos para o azul do Dr. Spec, correções e pendências do cliente em [docs/site-completo.md](docs/site-completo.md). Esta rodada substitui o "sem 3D por enquanto" acima e acrescenta páginas à tabela abaixo.

**Site enxuto (17/12/2026, branch `site-enxuto`):** menos texto, menu de 4 itens (Onde dói, O médico, Consultórios, Dúvidas), um molde só para as regiões e um caminho de 2 toques até o WhatsApp. Spec, contrato de marcação e o que ficou em [docs/site-enxuto.md](docs/site-enxuto.md). A tabela abaixo já mostra o estado depois dela.

## Páginas
| Endereço | Conteúdo |
|---|---|
| `/` | 6 blocos: capa com um Agendar, "Onde dói?" (mapa do corpo e as 7 regiões), o ombro, os três consultórios, avaliações e a chamada final |
| `/ombro/`, `/joelho/`, `/quadril/`, `/coluna/`, `/mao-e-punho/` | Molde de região: sinais, modelo 3D, condições (lista que abre), 3 dúvidas, onde atende e chamada. O ombro tem também a prótese reversa |
| `/cotovelo/`, `/tornozelo-e-pe/` | O mesmo molde, sem 3D |
| `/tratamentos/` | Os 5 tratamentos (lista que abre), como o cuidado costuma começar e 3 dúvidas. Fora do menu: entra pelo painel "Onde dói", pelos links e pelo rodapé |
| `/esporte/` | Lesões no esporte: a pista com os 8 esportes, as esculturas por esporte, o cuidado com o atleta, as lesões mais comuns (lista que abre) e 3 dúvidas. Fora do menu: entra pelo painel "Onde dói", pelos links e pelo rodapé |
| `/dr-flavio-toledo/` | História, formação completa, certificado AAOS e onde atende |
| `/consultorios/` | Os 3 consultórios (endereço, convênio, WhatsApp, mapa sob demanda e foto), "Antes de vir" com a mensagem pronta e o Doctoralia |
| `/duvidas/` | Dúvidas frequentes em 3 grupos e "Palavras que o médico usa" (gerada do glossário, em 4 listas que abrem, por assunto) |
| `/privacidade/` | Política de privacidade (o site não usa cookies) |
| `/404.html` | Página de erro |

## Como editar
- O conteúdo fica em `src/pages/` (uma página por arquivo, com os metadados na primeira linha) e em `src/partials/` (cabeçalho, rodapé e seções repetidas).
- O visual está em `src/static/assets/css/style.css` e as interações em `src/static/assets/js/main.js`.
- Os links de WhatsApp saem de `{{wa:unidade|mensagem}}`. Telefones, CRM, RQE e domínio ficam em `SITE`, em `src/build.mjs`.
- **Para gerar o site:** `node src/build.mjs`, que recria `public/`. Nunca edite `public/` à mão.
- **Para ver no computador:** dois cliques em `../Ver o site.bat`, que abre http://localhost:4330. Feche a janela para desligar.
- **Fotos:** as originais estão em `../Brand Guide/pesquisa/fotos/coe/` e foram baixadas do site da COE com autorização do usuário. As versões WebP ficam em `src/static/assets/img/`.

## Publicar (GitHub + Easypanel)
Rode `node src/build.mjs` e suba a pasta `site-v2/` inteira, incluindo `public/`. No Easypanel: **Source: GitHub → Build: Dockerfile → porta 80**. O Dockerfile copia só `public/`.

## ⚠️ Antes de ir ao ar
- **Domínio:** o provisório é `https://drflavio.ixvoc.com.br` (o site já está no ar nele; canonical, sitemap, JSON-LD e robots usam esse endereço). Quando vier o definitivo, troca-se em `SITE.domain` (`src/build.mjs`) e em `src/static/robots.txt`, e gera-se o site de novo.
- **RQE 63344:** confirmar com o Dr. Flávio. Aparece em toda página.
- **Fatos para o médico conferir:** a cronologia (FMABC 1989–1994, HSPM, Hospital Adventista desde 2007, acupuntura 2002–2004, SBCOC), os convênios (Gravi: Bradesco e Mediservice; Jardins a confirmar) e a consulta de cerca de 1 hora em Alphaville.
- **Textos educativos:** as condições do ombro, do cotovelo e do tornozelo pedem revisão médica antes de publicar.
- **Depoimentos:** são trechos reais do Doctoralia, com a grafia revisada. Pedir autorização por escrito.
- **Fotos:** as da COE são do site da clínica. Confirmar o uso e, se possível, fazer um ensaio novo, inclusive na Gravi, que hoje não tem foto.

## Rodada de navegação e celular (03/12/2026)
Branch `rodada-navegacao-celular`. Backup do estado anterior em `../_arquivo/site-v2-antes-rodada-navegacao`.

**Arquivos novos**
- CSS (ligados no `layout.html` depois do `style.css`, com `?v=`): `regiao.css` (condições em lista que abre, Onde atende, prancha da pista do esporte), `home.css` (capa, Onde dói em abas, o ombro com as credenciais, consultórios e avaliações) e `inst.css` (botões das unidades, atalhos de unidade, glossário de /duvidas/ em 4 listas). Rodada site-enxuto: índice, questionário, seletor de esporte e "Outras regiões" saíram.
- JS (todos com `defer`, depois do `main.js`): `regiao.js` (listas que abrem: abre a do endereço), `onde-doi.js` (abas e mapa do corpo da home) e `esporte-abas.js` (abas de esporte, `?esporte=`; links `[data-sport-go="<slug>"]` escolhem a aba e rolam até a seção, como os da abertura de /esporte/).
- Partials: `sec-onde-atende.html` (`sec-outras`, `sport-picker` e `quiz` saíram na rodada site-enxuto).
- `src/glossario.json`: termos médicos `{ "id": { "t": nome, "d": definição } }`. É a fonte única das definições.

**Diretivas novas do build**
- `{{termo:id}}` e `{{termo:id|rótulo}}`: termo do glossário com a definição em popover (sem suporte a popover, aparece entre parênteses). Usar só na 1ª menção em texto corrido, nunca em títulos. O build falha se o id não existir.
- `{{glossario:id1,id2,…}}`: monta a lista `<dl class="pal">` com os verbetes (usada em /duvidas/).
- `{{page:chave|padrão}}`: valor do meta da página com padrão (ex.: `ctaTitle` e `ctaMsg` do CTA final).
- `BUILD_OUT=pasta node src/build.mjs`: gera em outra pasta, para testes, sem mexer em `public/`.
- O build falha se algum tamanho de letra ficar abaixo de 15 px (font-size, font:, `--fs-*`, clamp/min/max, rem/em e `style=` no HTML), exceto `.brand__desc`.

**API `window.FT`** (em `main.js`, para os outros scripts): `FT.$`, `FT.$$`, `FT.reduce` (movimento reduzido), `FT.wa(unidade, msg)` (link do WhatsApp), `FT.openSheet(msg, origem)` (folha de escolha do consultório; todo `[data-book]` já abre sozinho), `FT.tabs(lista, onSelect, param)` (abas com teclado e escolha guardada em `?param=`), `FT.buildBodymap(svg, onPick)` (mapa do corpo; devolve `light(chaves)`) e `FT.refreshBook()` (refaz a regra "nunca dois Agendar na tela" depois de mostrar ou esconder botões).

**Pendências do cliente**
- "Formado em 1994" (capa e página do médico) é provisório: confirmar o texto.
- "Mesma equipe de Alphaville" no botão dos Jardins: confirmar.
- Convênios dos Jardins: hoje a folha diz "a equipe informa pelo WhatsApp".
- Definições do glossário (`glossario.json`) e a lista "Palavras que o médico usa": revisão médica antes de publicar.
- Perguntas novas das Dúvidas do cotovelo e do tornozelo, e as frases novas "com órtese quando indicada" (epicondilite) e "o bloqueio também pode ajudar" (capsulite): revisão médica.
- Depoimento da home cortado em "…de forma clara e detalhada.": confirmar junto com a autorização dos depoimentos.
- Testado só no Chrome; falta conferir no Safari (iPhone), principalmente os popovers do glossário.

## Simetria no celular (07/12/2026)
Bloco "Simetria no celular" no fim de `inst.css` (até 560 px): aberturas, CTA final e títulos de seção centralizados (listas e textos longos seguem à esquerda); todo `.btn` do conteúdo na largura toda e com 56 px (os de unidade, com telefone, 64 px); rodapé centralizado, com os links em linhas e o agendamento empilhado. O botão dos Jardins perdeu a 3ª linha: "mesmo WhatsApp e mesma equipe de Alphaville" virou item da lista da unidade (home e /consultorios/). Conferido em 11 larguras (360 a 2560): sem rolagem lateral nem margem torta.
