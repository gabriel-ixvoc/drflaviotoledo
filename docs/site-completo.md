# Site completo: o material da COE no site do Dr. (rodada de 16/12/2026)

> **Rodada seguinte:** [site-enxuto.md](site-enxuto.md) (17/12/2026) enxugou o que foi feito aqui: menu de 4 itens, home de 6 blocos e um molde só para as regiões, sem o índice "Nesta página", sem o caminho nas regiões e sem "Em resumo". As URLs desta rodada continuam.

Pedido: deixar o site do Dr. (site-v2) tão completo quanto o da COE, com os 3D, a página de tratamentos, as esculturas do esporte e o contato em etapas. O site da clínica fica para depois. Branch `site-completo-coe`.

A identidade continua a Editorial azul de [visual-premium.md](visual-premium.md): papel com textura, capítulos azul-noite, Spectral + Hanken Grotesk + IBM Plex Mono, pranchas "Fig." e gravuras. Tudo que vem da COE entra **recolorido** para os tokens do `premium.css`. Os anéis "coe" (coe3d) não entram.

## 1. Decisões

- **7 regiões.** Ombro **com** 3D (a página atual ganha o capítulo `#modelo`). Joelho, quadril, coluna e mão e punho são **páginas novas com 3D**, com textos da COE. Cotovelo e tornozelo e pé ficam **como estão**, sem 3D.
- **URLs novas:** `/joelho/`, `/quadril/`, `/coluna/`, `/mao-e-punho/` (no padrão de `/tornozelo-e-pe/`) e `/tratamentos/`. As lesões do esporte entram em `/esporte/`; a URL `/lesoes-esportivas/` não é criada. O contato em etapas vai para `/consultorios/`, no lugar do quiz; não existe `/contato/`.
- **Chaves:** `current` e `bodyClass` ficam `joelho`, `quadril`, `coluna`, `mao` e `tratamentos` (`rgp rgp--<chave>`). O bodymap e o quiz continuam com a chave `punho`. O rótulo passa a ser "Mão e punho" em todo o site.
- **Template:** as páginas novas seguem o de região do site-v2: `pg-hero` com bodymap estático, `.rg` com `.toc` e `.toc-m`, "Em resumo"/sinais, capítulo 3D, `details.cond`, caminho, dúvidas, `sec-onde-atende`, `sec-outras` e `sec-cta`. Nunca usar o layout nem o CSS de página da COE (`paginas.css`, `style.css`, `home.css`, `acabamento.css`).
- **GSAP:** os arquivos vêm para `assets/vendor/`, mas só carregam por `COE.loadGsap()`. Nenhuma página os usa hoje. A spec proíbe scrub e paralaxe.
- **Esporte:** a página `/esporte/` passa a usar a partial nova `sport-esculturas` (8 esportes). A home continua com o `sport-picker` atual.

## 2. Infraestrutura (base)

- **Vendor:** `src/static/assets/vendor/three-r170/` (`three.module.min.js` + `three-addons/{OrbitControls,MarchingCubes,BufferGeometryUtils}.js`), além de `gsap.min.js` e `ScrollTrigger.min.js`. Copiar da **fonte** da COE (`site-coe/site/assets/`), nunca de `min/`.
- **Carregador de módulos em `main.js`:**
  - `<div data-module="x" data-module-src="/assets/js/x.js?v={{v:assets/js/x.js}}">` faz `import()` e chama `default(el)`.
  - Usa IntersectionObserver: `rootMargin` de 250px para os 3D e de 600px para o resto. Sem IO, monta na hora.
  - Marca `data-module-state` como `loading`, `ready`, `error` ou `missing`.
  - Os erros "sem WebGL" e "economia de dados" ficam calados.
  - Shim `window.COE = window.Pastore = { reduceMotion(), loadScript, loadCss, loadGsap }` e `html.reduce` quando houver movimento reduzido. Exposto também como `FT.mount`.
- **CSS por página:** a meta aceita `"css":["knee3d"]`. O build gera o `<link>` versionado depois do `premium.css` e falha se o arquivo não existir.
- **`completo.css`** (global, depois do `premium.css`) reúne:
  - a ponte `.m3d-cap`, que mapeia `--brass`, `--mint`, `--champagne`, `--night`, `--fg*`, `--line`, `--focus-cor`, `--display`, `--fs-micro` e `--header-h` para os tokens do Dr.;
  - os blocos `.sinais`, `.pontes` e `.caminho`;
  - os aliases `.sr-only` e `.btn--primary`;
  - o `.plate` sobre escuro dentro de `.m3d-cap`;
  - o grupo "Regiões" do cabeçalho.
- **Cor dos 3D:**
  - menta passa a `--campo-cl` #8DB4D6;
  - latão passa a titânio (`--titanio`/`--titanio-2`);
  - champanhe, que é cor de texto, passa a `--on-dark-h`;
  - luzes quentes passam a branco frio ou azul;
  - o fundo do ambiente fica #0B1B2A.
  - O osso continua marfim, coerente com as gravuras.
  - Na mão, a pele deixa de ser laca e o contorno deixa de ser latão. A dor aparece em azul claro com brilho branco, sem vermelho.
  - A gravura e o `mao-fallback.svg` da mão são refeitos a partir do modelo recolorido.
  - Sem rotação contínua: o modelo só se move pela mão do usuário.
- **Piso de 15 px:** todas as declarações dos CSS de módulo sobem para 15 px ou mais. Os fallbacks `var(--x, .8125rem)` saem.
- **Partials `*3d-modulo.html`:**
  - os `wa.me` viram `href="/consultorios/#agendar" data-book data-msg="Olá! Vi o <região> em 3D no site e gostaria de agendar uma avaliação com o Dr. Flávio Toledo"`;
  - "Prancha" vira "Fig.";
  - somem "verde", "latão", "âmbar" e "laca";
  - "Vi o coluna" vira "Vi a coluna";
  - a duplicata do menisco sai;
  - "guiada por ultrassom" sai das fichas.
  - Os módulos procuram `.toc-m` em vez de `.np`.
- **Navegação:**
  - desktop: "Regiões" (disclosure com as 7, com Esc, clique fora e foco), depois Tratamentos, Esporte, O médico, Consultórios e Dúvidas;
  - menu em tela cheia: as regiões em 2 colunas, e o Agendar visível em 320×568;
  - rodapé: coluna "Regiões" (7) + Tratamentos + Esporte;
  - `sec-outras` com as 7 regiões + Esporte + Tratamentos, sem a atual;
  - `schema.html` com foco no ombro, sem tornar coluna nem mão "foco".
- **Glossário:** a base cria todos os ids novos (menisco, lca, patela, cartilagem, artrose, condropatia, trato-iliotibial, viscossuplementacao, artroplastia, polietileno, acetabulo, labio-acetabular, impacto-femoroacetabular, trocanter, pubalgia, disco, hernia-disco, ciatica, estenose, tunel-carpo, dedo-gatilho, de-quervain, rizartrose, dupuytren, escafoide, acromio, ligamento, fratura-estresse). As páginas só os usam.
- **`sec-caminho`:** "Como o cuidado costuma começar", com `{{page:caminhoTitulo|…}}` e `{{page:caminhoProc|…}}`. O passo 1 diz "Consulta sem pressa… Em Alphaville, cerca de uma hora."

## 3. Regras de texto

- Seguem as regras da CFM 2.336/2023: sem promessa, sem superlativo, CRM e RQE em toda página. Não entram células-tronco, BMA, PRP, ortobiológicos nem "terapia regenerativa".
- **"COE" só aparece como nome da unidade Alphaville.** Nenhum `wa.me` fixo vindo da COE.
- **Valem só para Alphaville, sempre com "Em Alphaville":** consulta de cerca de uma hora, particular sem convênio e infiltração guiada por ultrassom. O "retorno em 30 dias" não entra.
- **Coluna e mão:** cirurgia sempre por encaminhamento (especialista em coluna, cirurgião da mão).
- **Quadril:** "avaliação cirúrgica, quando indicada". A prótese só como "pode ser indicada", sem dizer quem opera. Sem chip "Quadril" na prótese de `/tratamentos/`.
- **Suavizar:**
  - h1 da coluna ("a maior parte melhora sem cirurgia");
  - "ordem certa";
  - "a maioria melhora em semanas";
  - "o tornozelo é o campeão".
- **Forma:** h1 sem ponto final. As condições fecham com o `note-box`, e os 3D, com "Conteúdo educativo. Não substitui a consulta".

## 4. Pendências do cliente (continuam pendentes; não inventar)

Ficam no fonte como `<!-- PENDENTE: … -->` onde couber:

- artroscopia e prótese de quadril;
- conferência dos textos médicos e de sintomas dos 3D;
- anatomia esquemática da mão;
- reconstrução do LCA, menisco e prótese de joelho;
- RQE;
- horário, telefone fixo, andar, portaria e estacionamento;
- formas de pagamento e convênios dos Jardins;
- "atendimento em inglês", que hoje está em 4 lugares do V2 e que a COE tirou;
- a data do HSPM ("desde 2007"), que pode ser a do Hospital Adventista;
- infiltração guiada por ultrassom fora de Alphaville;
- o nutrólogo na prevenção, que não entra.

## 5. Teste e aceite comum

- Build em `BUILD_OUT=…/out-<agente>`, sem erro (piso de 15 px e marcadores resolvidos).
- Chrome headless pelo `cdp.mjs`, servindo a pasta out-* numa porta própria. Checar:
  - 320, 375, 390, 430 px e paisagem 812×375, sem rolagem lateral (`scrollWidth ≤ clientWidth`);
  - alvos de toque com 44 px ou mais;
  - letra de leitura de 17 px;
  - sem erro no console.
- Para os 3D:
  - nenhum pedido de `three.module.min.js` antes de rolar até perto do capítulo, e nenhum em páginas sem `data-module`;
  - com WebGL (swiftshader), o canvas aparece e a seleção de estrutura funciona;
  - sem WebGL, a gravura e a lista funcionam;
  - sem JS, os rádios trocam a ficha;
  - com movimento reduzido, a gravura aparece com o botão "abrir 3D".
- Ao terminar: fechar o Chrome e o servidor, e apagar o perfil e a pasta out-*.
- Portas: base 8701, ombro 8702, joelho-quadril 8703, coluna-mão 8704, tratamentos 8705, esporte 8706, home-contato 8707.

## 6. O que ficou (correção final, 16/12/2026)

A rodada juntou os 6 pacotes (base, ombro, joelho e quadril, coluna e mão, tratamentos, esporte, home e contato) e passou por QA de 3D, celular, visual e conteúdo/CFM. Correções feitas depois do QA:

- **Build:** os comentários HTML (inclusive os `<!-- PENDENTE … -->`) saem do HTML publicado. As notas ficam só no fonte.
- **Joelho, com a mesma regra do quadril:** as fichas 3D, as condições e o passo 4 do caminho dizem "Avaliação cirúrgica, quando indicada". A prótese de joelho aparece só como "pode ser indicada". Em `/tratamentos/`, a prótese ficou só com o chip Ombro.
- **Viscossuplementação:** em `/tratamentos/`, "principalmente do joelho". O chip Ombro saiu, porque `/ombro/` não cita o tratamento.
- **Esporte:** o botão "Contar o que aconteceu" gera uma mensagem completa, com a unidade no fim. A FAQ de atletas perdeu "nos três consultórios", que não estava confirmado.
- **Figuras:** a prancha do 3D é a Fig. 2 de cada página. As estruturas da ficha são "Estrutura N", e o rótulo sobre o modelo mostra só o número. No ombro, a radiografia da prótese passou a Fig. 3. Na mão, a vista palmar/dorsal é a Fig. 2 e a vista "por dentro" é a Fig. 3. O texto do goniômetro fala em "faixa azul".
- **Coluna 3D:** as raízes deixaram de ser metal polido e não saem mais douradas. A raiz comprimida acende em azul. A gravura `coluna-gravura-*` foi refeita a partir do modelo, pelo `still()` do `spine3d.js`, e os números da gravura foram ajustados.
- **Pinos dos 3D:** arrastar a partir de um pino gira o modelo, e o clique simples continua escolhendo a estrutura. No celular (até 699 px) e em paisagem baixa (até 500 px de altura), os pinos não aparecem; a escolha é feita pela lista e por "Ver ficha".
- **Pele dos controles 3D** (ponte `.m3d-cap`, `completo.css`): sem vidro, raio de 3 px, botões de vista com 44 px e títulos das fichas em Spectral 400.
- **Componentes:** `.pontes` com raio de 3 px e rótulo em mono maiúsculo. No `.sinais`, o texto fica colado ao título. No caminho, os links da frase ficam em linha. Quando o índice lateral fica sobre um capítulo azul-noite, ele passa para a variante escura `.is-dark`, aplicada pelo `regiao.js`. As abas das esculturas seguem a spec 9.5: em linha, com sublinhado, no computador; em grade 2×N, com raio 3, no celular.
- **Menores:**
  - o bodymap anuncia "Mão e punho";
  - o rodapé marca a página atual (`aria-current`);
  - o GSAP carrega com `?v=3.12.7`. Ao trocar o arquivo, troque também o `?v` em `main.js`.

**Descartados, com motivo**
- O ultrassom no passo 2 do caminho fica, porque ali é exame. A regra do "Em Alphaville" vale para a infiltração guiada.
- O atendimento em inglês continua como estava no V2 aprovado e no ar. Não foi criado nesta rodada e fica na lista abaixo para o Dr. confirmar.

**Pendências do cliente (nada disso foi inventado; continua pendente)**
- **Procedimentos:** confirmar se o Dr. faz reconstrução do LCA, sutura de menisco, prótese de joelho, artroscopia de quadril e prótese de quadril. Até lá o texto diz "avaliação cirúrgica, quando indicada".
- **Viscossuplementação no ombro:** se o Dr. fizer, acrescentar em `/ombro/#artrose` e voltar com o chip Ombro em `/tratamentos/`.
- **Revisão médica:** textos médicos e de sintomas dos 5 módulos 3D e das páginas novas; anatomia esquemática da mão; orientação "gelo nas primeiras 48 h" da FAQ de esporte.
- **Credenciais:** RQE 63344; o "desde 2007" do HSPM (pode ser do Hospital Adventista); a especialização no IOT do HC-FMUSP: o `/dr-flavio-toledo/` cita desde o primeiro commit (o site da clínica também cita) e ela está pendente de confirmação com o Dr.; o texto fica como está, com um `<!-- PENDENTE -->`, e não se espalha para outras páginas.
- **Consultórios:**
  - horário, telefone fixo, andar, portaria e estacionamento das 3 unidades;
  - convênios e formas de pagamento dos Jardins;
  - hospital onde as cirurgias são feitas;
  - infiltração guiada por ultrassom fora de Alphaville.
- **Atendimento em inglês:** está em `/consultorios/`, `/duvidas/`, `/dr-flavio-toledo/`, `sec-consultorios` e no `knowsLanguage` do schema. Se o Dr. não confirmar, tirar dos 5 lugares.
- **Antes de publicar:** o domínio (`SITE.domain`) e a revisão das fotos (ver o README).
