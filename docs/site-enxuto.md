# Site enxuto: menos carga, um caminho só (rodada de 17/12/2026)

Pedido do usuário: o site tem informação demais e a pessoa se perde. Ele quer um site mais enxuto, direto e fácil de navegar, e também mais bonito. Branch `site-enxuto`.

É **refino do aprovado**, não conceito novo. A pele continua a mesma Folha editorial azul de [visual-premium.md](visual-premium.md): papel, capítulos azul-noite, Spectral + Hanken + Plex Mono, "Fig." e gravuras. Os 3D, as páginas e as URLs da rodada [site-completo.md](site-completo.md) continuam. O que muda é a quantidade e a repetição.

Backup do antes: `_arquivo/site-v2-antes-enxuto`.

## 1. Regras fixas (valem para tudo)

- **CFM 2.336/2023:** sem promessa de resultado e sem superlativo. CRM-SP 81.621 e RQE 63344 em toda página: no rodapé sempre e, nas páginas internas, também na abertura (`pg-hero__reg`). Não repetir no CTA.
- **Não entram:** células-tronco, BMA, PRP, ortobiológicos e "terapia regenerativa".
- **Procedimentos não confirmados:** prótese, LCA, menisco e artroscopia de joelho e de quadril aparecem só como "avaliação cirúrgica, quando indicada". O joelho sai das listas de artroscopia (em /tratamentos/ e /duvidas/).
- Nenhum dado inventado. Os comentários `<!-- PENDENTE -->` ficam no fonte.
- **Leitura:** corpo em 17 px, piso de 15 px (o build barra), toque de 44 px, `prefers-reduced-motion` respeitado, 3D lazy com pôster de fallback.
- **Fotos do médico:** só em cor natural.
- **URLs mantidas:** as 15 páginas, as âncoras de condição (ver §6) e `/consultorios/#agendar`. O sitemap continua saindo do build. O schema comum não muda.
- **Nunca dois "Agendar" visíveis ao mesmo tempo:** o botão do cabeçalho e o wa-bar somem quando há outro `data-book` na tela.

## 2. Arquitetura de informação

### Menu

**Desktop:**
- `Onde dói ⌄` · `O médico` · `Consultórios` · `Dúvidas` · [Agendar consulta].
- O painel "Onde dói" lista as 7 regiões: Ombro, Cotovelo, Joelho, Quadril, Coluna, Mão e punho, Tornozelo e pé.
- No pé do painel vai uma linha discreta: "Lesões no esporte · Tratamentos" (ver §9).

**Celular (tela cheia):**
1. "Onde dói": as 7 regiões em letra grande (Spectral `--fs-h3`), maiores que o resto.
2. Logo abaixo, uma linha pequena "Lesões no esporte · Tratamentos".
3. O médico · Consultórios · Dúvidas.
4. CRM/RQE.
5. No pé: [Agendar consulta] e "Prefere online? Doctoralia" (já existe).

Tratamentos e Esporte **saem do menu**. Continuam no rodapé, no pé do painel "Onde dói" e em links de contexto.

### Rodapé

- O lede fica com 1 frase: "Ortopedia com foco no ombro. Consultórios em Alphaville, nos Jardins e na Vila Clementino."
- Colunas:
  - **Onde dói:** 7 regiões + Esporte + Tratamentos.
  - **Site:** O médico, Consultórios, Dúvidas, Privacidade.
  - **Agendamento.**
- CRM/RQE e o aviso "Conteúdo informativo, que não substitui a consulta" ficam aqui. É o único lugar desse aviso.

### Caminho até o WhatsApp

De qualquer página, 2 toques: Agendar (cabeçalho, wa-bar ou botão da página) → folha `#bookSheet` → unidade.

Todo botão de agendar abre a folha com `data-book`. Nenhum botão leva fixo para Alphaville.

## 3. Páginas: ordem final das seções e metas

As metas são de **palavras de conteúdo**: texto do `<main>`, com acordeões fechados incluídos. Ficam de fora o menu, o rodapé e a interface/os painéis do capítulo 3D. A altura é medida no celular 390×844.

| Página | Blocos | Palavras | Altura 390 | Tinta |
|---|---|---|---|---|
| Home | 6 | ≤ 650 | ≤ 9.000 px | 1 |
| Ombro | 8 | ≤ 800 | ≤ 7.500 px | 1 (3D) |
| Joelho, quadril | 7 | ≤ 650 | ≤ 6.500 px | 1 (3D) |
| Coluna, mão e punho | 7 | ≤ 600 | ≤ 6.500 px | 1 (3D) |
| Cotovelo, tornozelo e pé | 6 | ≤ 500 | ≤ 5.500 px | 0 |
| Tratamentos | 5 | ≤ 600 | ≤ 6.000 px | 0 |
| Esporte | 5 | ≤ 600 (sem as esculturas) | ≤ 7.500 px | 1 (pista) |
| O médico | 5 | ≤ 450 | ≤ 7.000 px | 1 |
| Consultórios | 5 | ≤ 500 (sem as opções do formulário) | ≤ 8.000 px | 0 |
| Dúvidas | 4 | ≤ 550 visíveis | ≤ 6.000 px | 0 |

### Home (6 blocos, fundos osso → névoa → tinta → osso → osso → névoa)

1. **Capa**
   - h1 "Movimento é *vida.*" e um sub de 1 a 2 frases ("foco no ombro" vai para o sub, e o kicker sai).
   - **Um** botão [Agendar consulta] com `data-book`. O seletor de 3 rádios sai, porque a folha já faz a escolha.
   - Uma linha de texto com as notas: "5,0 em 154 avaliações no Doctoralia · 5,0 em 24 no Google". Sem as estrelas duplicadas e sem número gigante.
   - Fica o retrato (no celular, em ficha compacta). A faixa de credenciais saiu da capa e foi para o bloco 3.
   - No celular, a ordem é h1, sub, botão e depois a foto. O botão fica acima da dobra.
2. **Onde dói?** `#onde-doi`
   - No celular, as abas das 7 regiões e o boneco vêm antes do painel.
   - O painel tem o nome da região, 1 linha, 3 sinais e o link "Ver tudo sobre o X".
   - **Sem botão de agendar** e sem a coluna "Caminhos de tratamento".
   - O joelho perde a artroscopia; a linha dele vira "Dor na escada, inchaço depois do esporte ou joelho que falseia."
   - Link discreto: "Lesões no esporte".
   - O quiz sai.
3. **O ombro, desde a faculdade** (tinta)
   - 3 frases sobre o Dr., as 4 credenciais (SBCOC, Hospital Adventista, SBOT, AAOS) em grade 2 x 2 e a radiografia com o símbolo como única Fig.
   - Link "Conheça o Dr. Flávio".
   - Saem a linha do tempo e a citação.
4. **Três consultórios**
   - Uma foto.
   - 3 linhas (bairro, clínica, 1 fato, "Como chegar" → `/consultorios/#id`).
   - **Um** [Agendar consulta] embaixo.
   - O link "Convênios e outras dúvidas" → `/duvidas/`.
5. **Avaliações** (sem a linha `rev__tags`).
6. **CTA final.**

Saem da home: "Cada exame, explicado na tela", "Como é a consulta" (o texto vai para /duvidas/), "Para quem não para", "Leia sobre a sua região" e o FAQ.

### Região: um molde só

1. `pg-hero`
   - Trilha, h1 e sub de 1 a 2 frases.
   - CRM/RQE.
   - [Agendar avaliação do X] com `data-book`.
   - Bodymap estático. No celular ele fica menor ou abaixo do botão, para o botão ficar acima da dobra.
2. `#sinais` "Quando vale procurar"
   - 4 a 6 itens e a urgência.
   - Sem o link "Reconheceu algum…".
   - Cotovelo e tornozelo ganham a seção, com o texto que já existe.
3. `#modelo` 3D (tinta), onde houver.
   - Lede de 1 frase. Sai o quadro "Como usar".
   - Sai o agendar de cada painel.
   - Os painéis ficam com nome e 1 a 2 frases, quando o JS permitir.
4. `#condicoes` "Condições mais comuns": `details.cond` **fechados** (abre só o do hash). Cada um com:
   - h3;
   - dica de 1 linha;
   - **2 a 3 frases** (o que é e o que costuma ser feito).
   - Sem colunas, rótulos, trilho e nota.
5. `#duvidas`: 3 perguntas, mais no máximo 1 link de contexto (`/tratamentos/` ou `/esporte/`).
6. `sec-onde-atende` compacto.
7. `sec-cta`. O título é a pergunta ("Dor no joelho?"); a frase não repete o verbo.

Saem do molde:
- o índice `.toc`/`.toc-m` (e o wrapper `.rg`/`.rg__main`);
- "Em resumo";
- `sec-caminho`;
- as seções `#tratamentos` (tx-grid) de ombro, cotovelo e tornozelo;
- o 2º capítulo de tinta;
- termos de glossário acima de 3 por página.

**Ombro:**
- Os sinais vêm antes do 3D, como nas outras regiões.
- `#protese-reversa` fica, mas como bloco curto **em papel**, depois das condições: cerca de 60 palavras e a radiografia (Fig. 2) com link para `/tratamentos/#protese`.

### /tratamentos/ (sem item no menu)

Ordem: capa, os 5 tratamentos (`details.cond` fechados, ids mantidos), `sec-caminho` (o único uso), 3 dúvidas e CTA.
- Saem o índice e "Em resumo".
- Saem as pontes das 7 regiões.
- A artroscopia fica sem o joelho.
- As pontes `#tratamentos` passam a apontar para a condição.

### /esporte/ (sem item no menu)

Ordem:
1. Capa com a prancha da pista e as **8 raias** (os mesmos 8 esportes das abas, em 2 colunas).
2. `#esportes`: as esculturas, com as 8 abas (o único seletor; as raias levam a ele).
3. `#cuidado` com 3 itens: avaliação preventiva, lesão aguda e volta ao esporte (absorve equipe e prevenir).
4. `#lesoes`: 8 lesões na lista que abre das regiões (`details.cond`, nome e dica; 1 frase dentro), sem links nem termos no meio do texto.
5. 3 dúvidas.
6. CTA.

Saem o índice, o caminho, "Outras regiões", o `inj-cta` e os círculos numerados da pista.

### /dr-flavio-toledo/

Ordem: capa, história (3 parágrafos), formação (`inst-cv` inteiro), "Movimento é vida." (tinta), onde atende e opera, avaliações, CTA. Sai `inst-areas`.

### /consultorios/

Ordem:
1. Capa com links de texto para as 3 unidades e, só no computador, a foto da recepção (Fig. 1).
2. `#agendar`: as 3 unidades (`#alphaville`, `#jardins`, `#vila-clementino`), cada uma com:
   - endereço;
   - 1 linha de convênio;
   - [Agendar pelo WhatsApp] (1 por unidade, 1 por tela);
   - "Como chegar";
   - mapa sob clique;
   - no máximo uma colagem de fotos.
3. `#mensagem`: o contato em etapas dentro de um `details` fechado, "Prefere montar a mensagem com calma?". Sem chips de contorno e sem nós numerados.
4. "Antes de vir" (2 perguntas) + uma linha do Doctoralia.
5. CTA.

### /duvidas/

Ordem:
1. Capa.
2. Agendamento, com a pergunta nova **"Atende convênio?"**, usando só os dados que já estão no site:
   - Alphaville: particular;
   - Vila Clementino: Bradesco Saúde, Mediservice e particular;
   - Jardins: a equipe informa pelo WhatsApp.
3. Na consulta, com o resumo de "Como é a consulta".
4. Tratamento: a artroscopia fica sem o joelho.
5. Glossário: 20 palavras em 4 `details` fechados, por assunto (exames e tratamentos sem cirurgia, cirurgias, ombro e cotovelo, joelho/coluna/mão/pé).
6. CTA.

Saem o índice da capa e "Leia sobre a sua região".

### /privacidade/ e /404

Ficam como estão. Só herdam a base.

## 4. Regras visuais (calma)

- **Ritmo:**
  - `--sec` clamp(72px, 2rem + 5vw, 120px);
  - `--sec-ink` clamp(88px, 2.4rem + 6vw, 144px);
  - `.sec--tight` clamp(56px, 6vw, 88px);
  - h2 → lede 20 px; lede → conteúdo clamp(32px, 4vw, 56px).
- **Fundos:**
  - no máximo **1 capítulo de tinta** por página (o esporte fica só com a pista) e no máximo **2 costuras** fio-esfera;
  - dois papéis iguais seguidos não levam costura;
  - a `--prancha` sai da home.
- **Largura:**
  - lede `max-width: 32em`;
  - corpo 62ch;
  - h2 `max-width: 14em` com `text-wrap: balance`;
  - listas de condições e FAQ com `max-width: 760px`, alinhadas ao h2.
- **Tipografia:**
  - `--fs-anchor` só no h1 interno e em 1 h2 por página;
  - nomes em listas de índice em `--fs-h3`, não em `--fs-name`;
  - descrição curta em 17 px `--muted`; 15 px só em rótulo de 1 linha.
- **Um destaque por seção:** foto, gravura, 3D, número ou botão primário. Nunca dois.
- **Mono em caixa alta:** no máximo 3 por página (CRM/RQE da abertura, até 2 "Fig." e o rodapé). Saem:
  - "ESCOLHA O CONSULTÓRIO", "SINAIS COMUNS", "COMO É AVALIADO", "CAMINHOS DE TRATAMENTO";
  - "VEJA POR REGIÃO", "NESTA PÁGINA";
  - "PACIENTE, NO DOCTORALIA" repetido.
- **Chips:** zero no site público.
- **Setas →:** só em link de texto para outra página, 1 por seção. As linhas de lista não levam seta.
- **Fios e caixas:**
  - só um fio entre itens de lista;
  - saem os fios verticais entre colunas, o fio titânio da introdução em itálico e o filete sob os nomes das unidades;
  - nenhuma caixa de contorno dentro de um capítulo de tinta (os sintomas do 3D viram linhas com filete);
  - sem trilhos de nós e sem números em círculo (só o "1 de 5" do quiz, se o quiz existir).
- **Capitular:** 1 só no site (/dr-flavio-toledo/). Sai o ritmo `nth-of-type(3n+1)`/`(3n+2)`.
- **Botões:**
  - primário só para WhatsApp/agendar: no máximo 1 por seção e 3 por página;
  - "Ver tudo sobre…" e similares viram `.link`;
  - ficam 2 estilos: botão e link.
- **Celular:**
  - tudo à esquerda abaixo de 560 px, menos a capa da home e o CTA final;
  - só 2 barras fixas (cabeçalho e wa-bar).
- **3D:**
  - 1 tela de altura no desktop (`min(100svh - var(--hdr), 820px)`);
  - no celular, modelo 4:5, até 4 sintomas visíveis + "ver todos" e o goniômetro atrás de "Medir o movimento";
  - selo "Montando o modelo" sobre o pôster;
  - com movimento reduzido, sem autorrotação.

## 5. Quem faz o quê (paralelo, sem arquivo em dois donos)

- **Base** (primeiro): header, footer, layout, wa-bar, icons, schema, eng-*, sec-cta, sec-onde-atende, sec-outras, sec-caminho, sec-avaliacoes, premium.css, completo.css, regiao.css, style.css, main.js, premium.js, regiao.js, build.mjs, glossario.json, este doc. Define o contrato de marcação do §6.
- **Home:** index.html, home.css, sec-consultorios, sec-consulta, sport-picker, quiz.html, onde-doi.js, quiz.js.
- **Ombro, cotovelo, tornozelo:** as 3 páginas + shoulder3d (modulo, css e js).
- **Joelho e quadril:** as 2 páginas + knee3d e hip3d.
- **Coluna e mão:** as 2 páginas + spine3d, mao3d e mao3d-dentro.
- **Tratamentos e esporte:** as 2 páginas + tratamentos.css, esporte.css, sport-esculturas e esporte-abas.js.
- **Institucional:** dr-flavio-toledo, consultorios, duvidas, privacidade, 404, inst.css, contato.css, contato-etapas, contato.js.

`home.css` e `inst.css` são carregados em todas as páginas. Antes de apagar um seletor, confira com grep que ele não é usado em outra página.

## 6. Contrato de marcação (a base estiliza, as páginas usam)

```html
<section class="sec conds" id="condicoes" aria-labelledby="cond-h">
  <div class="wrap">
    <h2 class="h2" id="cond-h">Condições mais comuns</h2>
    <div class="conds__list">
      <details class="cond" id="menisco">
        <summary><h3>Lesão de menisco</h3><p class="cond__hint">Dica de 1 linha</p><i aria-hidden="true"></i></summary>
        <div class="cond__body"><p>2 a 3 frases.</p></div>
      </details>
    </div>
  </div>
</section>
```

- O `details` não leva `open`. O `regiao.js` abre o do hash e rola até ele.
- `#sinais`: `section.sec.sinais` com `ul.sinais__list` e `p.sinais__urg`.
- Âncoras que precisam continuar existindo: as das condições citadas por esporte, esculturas e tratamentos, mais `/ombro/#protese-reversa`, `/tratamentos/#conservador #reabilitacao #viscossuplementacao #artroscopia #protese`, `/consultorios/#agendar #alphaville #jardins #vila-clementino` e `/esporte/#esportes`.
- As pontes `/ombro/#tratamentos`, `/cotovelo/#tratamentos` e `/tornozelo-e-pe/#tratamentos` passam a apontar para uma condição.

### 6.1 O que a base já entrega (feito em 17/12)

**Partials:**
- `header`: desktop com `Onde dói ⌄` (o mesmo disclosure `[data-regioes]`; o painel `.hdr__grupo-lista` agora é um `<div>` com `<ul>` das 7 regiões em 2 colunas e `p.hdr__grupo-pe` com Esporte e Tratamentos), O médico, Consultórios, Dúvidas e `.hdr__cta` (`data-book`). A navegação aparece a partir de **1024 px** (antes 1121). Celular: `p.menu__t` "Onde dói", `ul.menu__regioes` (Spectral `--fs-h3`, 2 colunas a partir de 360 px, 3 em paisagem), `p.menu__extra`, `ul.menu__site`, `p.menu__reg` e o pé preso `.menu__foot`.
- `footer`: lede de 1 frase; colunas "Onde dói" (7 + Esporte + Tratamentos), "Site" (O médico, Consultórios, Dúvidas, Privacidade) e "Agendamento". O aviso "Conteúdo informativo, que não substitui a consulta." mora só aqui: **tirar das páginas** (`.note-box`, rodapés de seção).
- `sec-cta`: metas `ctaTitle` (a pergunta curta, ex.: `Dor no <em>joelho?</em>`), `ctaMsg` e a nova opcional `ctaLede` (padrão: "A equipe marca a consulta pelo WhatsApp, no consultório mais perto de você."). Um botão só; sem CRM; sem o link do Doctoralia (ele está na folha).
- `sec-onde-atende`: 3 linhas sem pino + "Endereços e mapas" (~30 palavras). Id `onde-atende`.
- ~~`sec-outras`~~ (removida na correção final, ver §9): título em `--fs-h3` e duas linhas de links de texto (regiões; Esporte e Tratamentos), "·" desenhado pelo CSS. Sem setas. Id `outras-regioes`. Incluir **logo depois** de `sec-onde-atende`: as duas ficam no mesmo papel, separadas por um filete.
- `sec-caminho`: só em /tratamentos/. Lista `ol.caminho__passos` de 4 `<li><h3>…</h3><p>…</p></li>` com filete e número em itálico. Metas `caminhoTitulo` e `caminhoProc`.
- `sec-avaliacoes`: sem `rev__tags`; notas em `--fs-anchor` sem caixa; "Pacientes, no Doctoralia" uma vez, em `.rev__note`. Meta `revSec` continua.
- `layout`: sem `quiz.js` (o `quiz.html` pode sair da home).

**Classes (regiao.css, completo.css, premium.css):**
- `details.cond` (a lista que abre) dentro de `.conds__list`; a marcação antiga (h2 no summary, `.cond__intro`) herda o desenho, mas `.cond__cols`, `.cond__box`, `.path` e `.note-box` devem sair das páginas.
- `.sinais__list` + `.sinais__urg` (a antiga `ul.sinais` tem o mesmo estilo). `<li>` pode ser texto simples ou `<strong>` + `<span>`.
- `.pontes` virou linha de links de texto (sem chip).
- `.btn--ghost` virou link (`.link` é o único estilo secundário). Link para `#âncora` da mesma página perde a seta sozinho.
- `.desc`: descrição curta em 17 px `--muted`.
- `.prot__grid`/`.prot__txt`/`.prot__fig`: bloco da prótese reversa **em papel** (sem cor de tinta).
- Abertura interna (`pg-hero`) no celular: CRM, botão e só depois a figura; o bodymap das regiões fica com 168 a 220 px. Abaixo de 560 px tudo à esquerda (menos `.hero` e `.cta`).
- 3D (`.m3d-cap`): `.plate` sem contorno; sintomas (`__sint-b`) em linhas com filete; palco limitado a 1 tela no computador.
- `main.js`: conta como "Agendar" todo `[data-book]`, `a.btn[href*="wa.me"]`, `.btn--un` e o opt-in `[data-book-ctl]`; o botão do cabeçalho e o wa-bar somem quando um deles está na tela. A abertura com `[data-book]` (`.hero` ou `.pg-hero`) também conta.
- `regiao.js`: só as condições (todas fechadas; abre e rola até a do endereço, também no `hashchange` e em links `/pagina/#id` da mesma página). Não há mais índice.

**Removido:** o índice `.toc`/`.toc-m` e o wrapper `.rg`/`.rg__main` (CSS e JS), o `--toc-m-h`, o tema escuro do índice, o desenho antigo do caminho (nós), o grupo "Regiões" antigo, as linhas grandes de "Outras regiões", o `.sinais` antigo de completo.css, `.cond__cols`/`.cond__box`/`.path` de regiao.css, a capitular por `nth-of-type`, o grid 4/12–8/12 com título preso e a prótese em tinta. Em style.css, `.toc`, `.layout`, `.cond__cols`, `.cond__box` e `.path` ficam até o grep dar zero (limpeza final), assim como `.tx-grid` em regiao.css.

## 7. Conferência antes de entregar

Fazer na pasta `out-*` própria, em 320, 390, 430, paisagem 844×390 e 1440:
- sem erro de console e sem 404;
- sem overflow;
- fonte ≥ 15 px e toque ≥ 44 px;
- CRM em toda página;
- nunca dois "Agendar" visíveis;
- metas do §3;
- `grep` sem `#caminho` fora de /tratamentos/, sem `.toc` e sem "artroscopia" ligada ao joelho;
- todos os `href="/x/#y"` com destino.

## 8. Pendências (continuam, sem inventar)

- LCA, menisco e prótese de joelho;
- artroscopia e prótese de quadril;
- revisão médica dos textos e dos 3D;
- gelo nas primeiras 48 h;
- anatomia da mão;
- RQE;
- HSPM "desde 2007";
- horário, telefone fixo, andar, portaria e estacionamento das 3 unidades;
- convênios e pagamento dos Jardins;
- hospital das cirurgias;
- infiltração guiada fora de Alphaville;
- atendimento em inglês;
- **IOT/HC-FMUSP:** o /dr-flavio-toledo/ cita a especialização desde o primeiro commit, mas o [site-completo.md](site-completo.md) diz que o V2 não cita. O texto fica como está, com um `<!-- PENDENTE -->`, até o usuário confirmar com o Dr. Não espalhar para outras páginas.

## 9. O que ficou (correção final, 17/12)

Última passada depois do QA. Tudo conferido em 320, 360, 390, 430, 768, 844×390 (celular deitado) e 1440.

**Navegação**
- Um rótulo só para o esporte em todo o site: **"Lesões no esporte"** (menu, painel "Onde dói", rodapé, migalha, links de contexto e 404).
- Painel e menu do celular: "Lesões no esporte · Tratamentos". O link do Doctoralia diz "Ver horários no Doctoralia".
- As abas do "Onde dói" da home e a lista `REG_NODES` do `main.js` seguem a ordem do menu: ombro, cotovelo, joelho, quadril, coluna, mão e punho, tornozelo e pé.
- Menu do celular: regiões sempre em 2 colunas, "Tornozelo e pé" sozinho na última linha; no celular deitado, tudo cabe sem rolar (regiões em 4 colunas).
- `sec-outras` (a linha "Outras regiões") **saiu** das 7 regiões: repetia o menu e o rodapé. O arquivo foi apagado; não há mais `#outras-regioes`.
- Rodapé: o CRM aparece só na linha legal; a coluna do médico fica com "Título de especialista SBOT nº 6804".

**Um Agendar por vez**
- O botão da abertura conta como visível só com metade dele na tela. Enquanto conta, o do cabeçalho some; quando sai, volta o do cabeçalho ou o wa-bar.
- No celular deitado (altura até 500 px), a abertura das páginas internas põe o botão logo depois do título, e a frase e o CRM vêm depois. Assim ele cabe inteiro na primeira tela e nunca aparecem dois.
- Teste `ag.mjs` (rola cada página de ponta a ponta) sem nenhum caso de dois Agendar em 320, 390, 430, 844×390 e 1440. O caminho até o WhatsApp continua em 2 toques.

**Desenho**
- Páginas internas: de 768 a 1023 px, a abertura fica à esquerda, como as seções de baixo (antes ficava centralizada e só ela destoava).
- No computador, as listas que abrem (condições, tratamentos, "Antes de vir", glossário) ficam na mesma grade das dúvidas: título à esquerda e lista à direita, começando no mesmo x (600 px em 1440).
- Duas seções seguidas no mesmo fundo encostam menos (60% do espaço), e entre a névoa e a chamada final entra um filete.
- Home no celular: a foto do Dr. vira uma ficha compacta (foto e nome lado a lado). "Onde dói?" sobe cerca de 270 px em 390.
- Celular deitado: o mapa do corpo das regiões fica ao lado do texto, e não embaixo.
- Esporte: no celular, o texto vem antes da escultura; tocar numa raia leva ao painel dela, não ao topo da seção.
- Coluna e ombro (3D): os sintomas viraram links de texto sublinhados, sem chip. A ficha vazia "Escolha uma estrutura" saiu (tinha pouco contraste antes de carregar e repetia o lede); sem estrutura escolhida, a ficha não ocupa lugar.
- Mão (3D): as legendas seguem a numeração das pranchas ("Fig. 2 · A mão…", "Fig. 3 · …").

**Páginas**
- /consultorios/: o mapa de Alphaville e dos Jardins foi para baixo do texto (a foto fica sozinha ao lado); a Vila mantém o mapa na coluna da foto. "Prefere montar a mensagem com calma?" (`contato-etapas`) entrou como a 3ª pergunta de "Antes de vir", em vez de ser uma seção solta.
- /duvidas/: o glossário virou o 4º grupo das dúvidas ("Palavras que o médico usa" à esquerda, "Ver as 20 palavras" à direita, fechado).
- /tratamentos/: só 3 termos do glossário com balão (viscossuplementação, artroscopia, artroplastia); os outros viraram texto simples.
- /esporte/: abertura nova, mais curta, com a frase do Dr. "O esporte é a máxima aplicação do movimento".
- /tornozelo-e-pe/: botão "Agendar avaliação do pé".

**Limpeza**
- Saíram cerca de 510 regras de CSS que nenhuma página usava mais (questionário, seletor de esporte, índice, trilho dos passos, chips, "o médico" e "a consulta" da home, `m3d-static`/`m3d-gl` etc.), o bloco `[data-picker]` do `main.js` e o trilho `.steps` do `premium.js`. Cada remoção foi conferida por busca no HTML, JS e JSON.

**Descartado do QA (com motivo)**
- `.termo` com 28 px de altura: o `::after` já estende a área de toque para cerca de 51 px (conferido com `elementFromPoint`).
- Dupuytren e cisto na mão 3D: as fichas do modelo já explicam os dois; mais texto estouraria a meta de palavras.
- `regiao.js` não fecha a condição anterior ao abrir outra: é de propósito (quem compara duas não perde a primeira).

**Ainda em aberto:** as pendências do §8 (dados do cliente) continuam as mesmas.

### 9.1 Segunda passada (correcao-2, 17/12)

Achados do 2º QA, todos reproduzidos antes de corrigir.

**Navegação**
- Link das regiões para o esporte: um rótulo só, **"Lesões no esporte, modalidade por modalidade"**, em ombro, cotovelo, joelho e tornozelo. Ele abre `/esporte/?esporte=<modalidade>#esportes` direto nas abas, com a modalidade escolhida (tênis, tênis, futebol, corrida). Antes prometia "avaliação preventiva" e abria o topo da página.
- Home: as credenciais saíram da capa e foram para "O ombro, desde a faculdade", que não repete mais a SBCOC no texto. "Onde dói?" começa em 779 px em 390 (antes 1101), menos de uma tela.
- "Onde dói?" no celular: depois de tocar numa região, a ficha inteira (nome, sinais e "Ver tudo") sobe até caber entre o cabeçalho e a barra de agendar (`onde-doi.js`, respeita movimento reduzido).
- Mapa do corpo da home: o toque vale para a articulação mais próxima, até 230 unidades do desenho (cerca de 52 px de alvo em 320 e 67 px em 390), sem um ponto roubar o do vizinho. O teclado continua nos `<g>`.
- 404: as regiões na ordem do menu.
- Barra de baixo, cabeçalho e menu: o Agendar sem `data-msg` usa a mensagem da página (no ombro, "avaliação do ombro"), e não mais a genérica.

**Menos texto**
- Condições das 7 regiões: cada uma com 25 a 36 palavras (o que é e o que vem primeiro), sem links nem termos no meio. Antes eram 30 a 104.
- /esporte/: um seletor só, com os mesmos 8 esportes nas raias e nas abas. "As lesões mais comuns" virou lista que abre. A página passou de cerca de 920 para cerca de 350 palavras à vista.
- /duvidas/: o glossário virou 4 listas por assunto (antes era um bloco de cerca de 3.300 px no celular).
- A redação de 1994 ficou igual nas três páginas: "O trabalho de conclusão de curso do Dr. Flávio, em 1994, já era sobre a artroscopia do ombro."

**Desenho**
- Regiões de 600 a 1023 px: o mapa do corpo fica ao lado do texto (antes era um cartão solto embaixo do botão, com meia tela vazia).
- "Onde o Dr. Flávio atende": mesma grade das condições e das dúvidas (4fr/7fr); a lista começa no mesmo x.
- /consultorios/ no computador: a foto da recepção voltou à abertura (Fig. 1); as salas de espera viraram Fig. 2 e a fachada da ON, Fig. 3. No celular a foto não aparece, para a abertura continuar curta.
- 3D (joelho, quadril, coluna e ombro), até 399 px: "Ver inteiro" virou um ícone de 44 px, e as vistas e o ícone cabem numa linha. O rótulo da estrutura não passa mais por baixo do chip "Ver ficha" nem da barra de vistas. No quadril, no ombro e na coluna, "Explorar em 3D" e "Ver ficha" cabem lado a lado sem se tocar.
- "Fig. N" dos módulos 3D (coluna, joelho, quadril e mão) no mesmo desenho das pranchas: mono, caixa alta e azul.
- Mão 3D: sem condição escolhida, a ficha não guarda mais 120 px vazios.
- Rodapé de 600 a 1023 px (tablet e celular deitado): as regiões viram uma faixa em várias colunas, e "Site" e "Agendamento" ficam lado a lado. Em 844 x 390 o rodapé caiu de 1177 para 900 px.
- Home: os filetes da lista de sinais e da nota das avaliações vão até o fim da coluna.

**Limpeza**
- Saíram as regras de `.inj` (lesões do esporte), `.creds` da capa (style, premium e home), `#tratamentos/#lesoes` em 7/5 do `regiao.css` e as regras de número e seta das raias, que nada usava.

**Descartado (com motivo)**
- `.termo` com 28 px de altura em /tratamentos/: falso positivo, o `::after` estende o toque para cerca de 51 px.
- Domínio: o placeholder `https://DOMINIO` deu lugar ao provisório `https://drflavio.ixvoc.com.br` (rodada de acabamento); quando vier o definitivo, troca-se em `SITE.domain` e no `robots.txt` (README).

## 10. 3D leve (17/12/2026)

Pedido: "em alguns computadores o 3D fica lento e travando". Vale para os cinco 3D (ombro, joelho, quadril, coluna, mão).

**Como ficou**
- **Sem placa de vídeo, o 3D não monta sozinho.** `COE.gpuLenta()` (main.js) abre um contexto WebGL 2 só, com `failIfMajorPerformanceCaveat`, lê o nome do renderizador (`WEBGL_debug_renderer_info` no Chrome) e marca "lento" para SwiftShader, Microsoft Basic Render, llvmpipe, softpipe ou "software". O resultado fica em `sessionStorage` (`ft-gpu`), uma vez por sessão. Lento: fica a gravura de sempre com o botão **"Ver em 3D"** (o mesmo botão e o mesmo estilo do movimento reduzido, 44 px ou mais), e o three.js nem baixa. O clique monta o 3D já na densidade 1. `data-module-state="lite"` marca esse estado; no CSS, `lite` esconde o goniômetro, as vistas e o chip, como no movimento reduzido.
- **Detecção única.** `COE.webgl2()` usa a mesma detecção. O `hasWebGL2()`/`temWebGL()` dos módulos não cria outro contexto: no SwiftShader, cada contexto custava cerca de 300 ms da página.
- **Sonda de FPS antes de mostrar.** Com placa, o modelo monta atrás da gravura e `COE.nivel3d()` desenha 15 quadros, contando só os que a placa terminou (`fenceSync`, no máximo 2 em voo, sem `readPixels`). Os 3 primeiros não entram, porque no Direct3D o ANGLE ainda termina os shaders nos primeiros desenhos e dá um engasgo de cerca de 1 s numa placa integrada. O FPS é a mediana dos intervalos, com teto de 6 s. Abaixo de 24 fps, a densidade cai para 1 e não volta a subir: a adaptação que já existia nos módulos passa a usar esse teto (`dpr0`). Abaixo de 15 fps (`'gravura'`), o modelo fica pronto, mas escondido: continua a gravura com "Ver em 3D", e o clique mostra o 3D na hora, sem montar de novo. Na mão, como a lista vira botões ao montar, a cena é desfeita e a página volta ao estado da gravura. Quem pediu o 3D pelo botão nunca volta para a gravura.
- **Por que não desmontar no meio do uso:** a medida acontece antes de o modelo aparecer. Ninguém perde a seleção nem a câmera no meio de um arraste.
- **Densidade no desktop até 1,25 nos cinco.** O joelho estava em 1,75 e a mão em 2. No toque, o limite continua 1,5.
- **Já estava certo e foi conferido:** nada desenha fora da tela (IntersectionObserver com folga de 80 px) nem com a aba oculta (`visibilitychange`). O balanço automático está desligado nos cinco (`idle`/`auto` nunca ligam), então também não roda com movimento reduzido.
- **Testes:** `?3d=leve` força o modo leve; `?3d=forcar` ignora a detecção (para ver a sonda agir no SwiftShader); `?debug` guarda em `COE.nivel3d.trilha` os instantes em que cada quadro terminou. Os módulos expõem `nivel` e `sondaFps`, como em `el.knee3d.nivel`.

**Medidas** (Chrome headless, 1440 × 900; placa = Intel integrada via Direct3D 11; "sem placa" = SwiftShader)
- Com placa, nos cinco: o 3D monta, a sonda dá `ok` (joelho 40, ombro 30, quadril 30, coluna 40, mão 120 fps) e não há erro no console. O arraste gira o modelo a 55, 50, 72, 79 e 79 fps. Com tela 2x, a densidade cai de 1,75 para 1,25 no joelho e de 2 para 1,25 na mão. O movimento reduzido continua com "Abrir o modelo 3D".
- Sem placa, antes: o 3D montava sozinho nos cinco. Ao arrastar, a página ficava em 1 a 5 quadros por segundo (na mão, 13), com engasgos de até 1,3 s. Rolando a página do joelho: 19 fps, 50 engasgos acima de 50 ms e o maior de 1,5 s.
- Sem placa, depois: os cinco ficam em `lite` e o three.js não baixa. A thread principal gasta 144 a 171 ms em 20 s (antes, 387 a 2.277 ms), e a memória JS fica em 1,3 a 1,8 MB (antes, 3,4 a 8,7 MB). Rolando a página do joelho: 73 a 82 fps, perto da página sem 3D (cotovelo, 101). O clique em "Ver em 3D" monta o modelo em 3 s (mão) a 12 s (ombro) e põe o foco no visor.
- Sem placa, com `?3d=forcar` (sonda agindo, no joelho): a sonda mede 3 fps, fica a gravura com "Ver em 3D" e o clique mostra o modelo em 1,6 s, com 43 ms de thread principal.
- Limite conhecido: no SwiftShader, a sonda da mão mede 36 fps, mas o arraste visível fica em 11. O canvas escondido não paga a composição por software. A detecção de software já cobre esse caso; a sonda serve para placas fracas de verdade.
- Fora do 3D: sem placa, a página do ombro engasgava até 2 s no alto (capa e "sinais"), com ou sem 3D. Resolvido na seção 11 (o halo do mapa pulsava sem parar e a revelação das fotos rodava por software).

## 11. Correções da conferência (17/12/2026)

Duas conferências (3D leve e site inteiro) acharam 11 pontos. 9 eram reais e foram corrigidos; 1 era falso positivo; 1 ficou como observação.

**3D**
- **Entrada lenta depois do "Ver em 3D" (ombro, quadril, coluna).** Não era animação de entrada: as peças escondidas em repouso (raio X do ombro e do quadril) e as peças da coluna (`cv`) nasciam em 0 e iam ao alvo em ~40 quadros (0,14 por quadro). Agora nascem no alvo (`st.op = st.opT` etc. logo depois do `refreshTargets()` do começo). Sem placa, no quadril: +1 s depois de montar, 143 quadros/s e maior engasgo de 24 ms (antes, 1 quadro/s e 1.679 ms). O 3D desenha 1 quadro e para, nos cinco.
- **Estado do módulo.** `COE.oferecer3d()` grava `loading` no clique, `ready` quando o 3D aparece e `error` se a montagem falhar (fica a gravura, como num navegador sem WebGL). Para isso o `start()` dos quatro módulos e o `abrirEFocar()` da mão devolvem true/false. Testado bloqueando o three.js: joelho e mão terminam em `error`. O movimento reduzido continua `ready` com a gravura e "Abrir o modelo 3D": `lite` é só do PC sem placa e da sonda lenta (mudar o movimento reduzido para `lite` mudaria a altura reservada do módulo).
- **Mão no modo leve.** A ficha dizia "toque na mão" com a gravura parada: o trecho "ou toque na mão" (`.m3d-so3d`) só aparece com o 3D montado. Com o botão à vista, a gravura sobe 84 px (`padding-bottom`) e o punho não passa mais por trás dele (18 px de folga em 1440 e em 390). O botão da mão ficou com 114 x 46, igual aos outros quatro.
- **Ombro mais rápido (com placa).** Antes, ~13,5 s até o 3D: 4,5 s de malhas num Worker e ~9 s compilando os shaders duas vezes (versão opaca e transparente de cada peça) no Direct3D. Agora as malhas saem de até 3 Workers em paralelo (as peças pesadas em Workers diferentes; com 2 núcleos ou menos, 1 Worker): 2,7 s. Antes de mostrar, compila só o estado de agora; a outra versão compila logo depois, em paralelo, por cópias rasas dos materiais numa cena à parte (aquece o cache de programas do three). Total ~10,5 a 11 s; escolher uma estrutura depois disso não engasga (maior intervalo entre quadros: 34 a 42 ms). Sem placa (3D pedido pelo botão), as duas versões continuam compilando antes de mostrar. O resto do tempo é a compilação dos shaders no Direct3D (~5 s) e a sonda (~2,5 s); quadril e coluna têm a mesma compilação dupla e podem ganhar o mesmo ajuste.

**Página sem placa de vídeo**
- O halo do ponto em destaque no mapa (`.jn.on .j-ring`) pulsava para sempre, mesmo fora da tela, e repintava o mapa a cada quadro. Agora pulsa 3 vezes e para (trocar de região reinicia). E o `premium.js` não liga o movimento (abertura da capa, revelação das fotos, luz do botão) quando `COE.gpuLenta()` é verdadeiro: fica tudo no lugar, como no movimento reduzido. A detecção custa ~5 ms, uma vez por sessão. SwiftShader, rolando o alto do ombro: primeira passada 44 fps e maior engasgo de 444 ms (antes, 17 a 20 fps e 792 a 889 ms); segunda passada 73 fps e 160 ms (antes, 52 fps e 382 ms). Cotovelo: 54 e 90 fps (antes, 70 e 68).

**Nunca dois "Agendar"**
- **404 no desktop.** A 404 conta como abertura: o build esconde o "Agendar" do cabeçalho quando a `<section class="e404">` tem botão, e o `heroCtrl` do main.js inclui `.e404 [data-book]`. Amostragem a cada 20 ms por 2,5 s: nenhum par, no desktop e no celular.
- **Barra de baixo depois de um salto (celular).** `.wa-bar:not(.is-on){transition:none}` no premium.css: sai no quadro seguinte (antes, ~150 ms deslizando ao lado de outro "Agendar") e entra com o deslize de sempre. Fica só a latência de 1 quadro do IntersectionObserver, como no cabeçalho do desktop.

**Acabamento**
- **Home em telas baixas.** O "Onde dói?" nunca fica cortado pela dobra. Onde ele não cabe inteiro, a capa ocupa a tela (`min-height: calc(100svh - 24px)`, com a costura 24 px acima da borda) e o título começa logo abaixo. Faixas de largura e altura no home.css (a capa cresce com a largura). Medido em 12 tamanhos de 1024 x 700 a 1920 x 1080: inteiro em 1024 x 768, 1100 x 780, 1250 x 840, 1440 x 900 e 1920 x 1080; abaixo da dobra em 1280 x 800, 1366 x 768, 1440 x 790, 1536 x 864 e outros; cortado em nenhum. O respiro em volta da costura ficou equilibrado (capa 40 a 48 px embaixo, "Onde dói" 40 a 50 px em cima): o cartão da foto não encosta mais na costura.
- **Capa das regiões no celular.** Na prancha, a articulação em destaque cresce 1,9x (7,5 px a 1x) com um halo em `--campo`, e as outras clareiam. A legenda usa `text-wrap: balance` ("Os punhos e as / mãos, em destaque.").
- **404 fora do índice.** Página com `noindex` no meta ganha `<meta name="robots" content="noindex">` e perde o canonical e o `og:url` (build.mjs).

**Descartado (com motivo)**
- Termo "HSPM" com toque abaixo de 44 px: falso positivo. A caixa do botão tem 56 x 29, mas o `::after` estende o toque para 63 x 52 (medido com `elementFromPoint`).
- Aviso do three.js "KHR_parallel_shader_compile extension not supported": aparece só quando a pessoa pede o 3D num PC sem placa. Não é erro.

