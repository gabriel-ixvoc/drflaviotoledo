# Visual premium: "Folha editorial" (especificação final, 07/12/2026)

Spec que os agentes de implementação seguem à risca, na branch `visual-premium`. Pedido do usuário: o Flávio com o mesmo "ar premium, com texturas, bem elegante" do Instituto Pastore, mas com identidade própria. Não pode usar verde-petróleo, latão, ripas, travertino nem luz quente de lounge.

Referências copiadas dos protótipos, para não depender da pasta temporária: `tools/premium-ref/`. A pasta tem:
- `editorial/`: CSS, JS, texturas, recortes de foto e o index;
- `gravura/`: o gerador das gravuras `gravuras.mjs` e o CSS;
- `noturno/`: o goniômetro em rosácea e o CSS;
- `capturas/`.

O Dockerfile só copia `public/`, então essa pasta não vai ao ar.

## 1. Julgamento das três direções

| Direção | Nota | Por quê |
|---|---|---|
| **Editorial** (revista médica em papel vergê) | **8,6: vencedora** | É a mais legível para 45–70 anos (corpo grande, serifa só nos títulos e no lede), a mais completa (home inteira, folha, 5 larguras testadas) e a mais fácil de levar ao código. A identidade é clara: tinta azul sobre papel, filetes, legendas, capitular. Fica longe do Pastore porque é toda clara, com dois capítulos de tinta e nenhum metal quente. Pontos fracos: a capa usa a selfie da Gravi, que tem cara de celular; o celular está alinhado à esquerda (quebra a simetria de 07/12); a radiografia sozinha perde a chance da peça-assinatura. |
| **Atlas / Gravura** | 8,1 | Tem a ideia mais própria: pranchas "Fig. n", símbolo gravado com ESFERA/TAÇA/HASTE, índice com pontilhado e a capa com o jaleco numa prancha de estúdio. Página toda clara, ficou pálida e repetitiva em tela cheia. No celular, o **medalhão oval** lembra foto de lápide, um risco direto diante do "parece gente morta" do cliente. As abas de região vazam da tela a 390. |
| **Consultório noturno** | 6,9 | É o mais dramático, mas é o mais próximo do Pastore: noite com grão, luz quente de luminária, alternância noite/dia. Também repete a capa escura com o recorte, que já existe hoje. No celular, uma cabeça recortada flutua no escuro (mesmo risco do "gente morta"). Texto claro sobre escuro em metade da página cansa o leitor de 60 anos. As boas ideias são de detalhe. |

**Enxertos na Editorial:**
- **Da Gravura:**
  - capa com o recorte de jaleco sobre fundo de estúdio, dentro de uma cópia montada, com o goniômetro gravado cortado pela borda;
  - prancha do ombro: radiografia + símbolo gravado com chamadas ESFERA/TAÇA/HASTE;
  - faixa de sintomas como índice de livro, com pontilhado até a região;
  - legendas "Fig. n" numeradas.
- **Do Noturno:**
  - trilho de 4 nós ligados por fio sobre os passos da consulta;
  - luz fria de negatoscópio no alto dos capítulos de tinta;
  - Plex Mono na atribuição das citações;
  - retrato da Gravi emoldurado no CTA final, no lugar de repetir o jaleco.
- **Recusados:**
  - medalhão oval;
  - luz quente #EBC9A0;
  - duotone e retícula no corpo humano (deixa o mapa menos legível);
  - rosácea girando atrás da capa;
  - números de 128 px com degradê no texto.

## 2. Princípios (valem para tudo)
1. **Papel e tinta.** O site é uma folha impressa em papel vergê. A cor vem da marca: Osso, Névoa, Azul Profundo, Azul Campo, Titânio, Grafite. Não há outra cor, nem amarelo de estrelas, verde, dourado ou latão.
2. **Luxo por contenção.** Usar filete, espaço e serifa leve. Não usar brilho, vidro nem sombra cinza de kit. Os cartões não são todos iguais.
3. **Fotos do médico sempre em cor natural.** Sem cinza, sem vinheta, sem duotone, sem `filter` e sem fundo escuro atrás do rosto. Sempre em retângulo; nunca oval nem círculo (exceção: avatar inexistente, ou seja, nunca).
4. **CFM 2.336/2023.** Sem promessa, superlativo ou antes/depois. CRM-SP 81.621 e RQE 63344 visíveis em toda página: capa ou abertura, e rodapé.
5. **Nada do aprovado se perde.** Ficam:
   - textos, links de WhatsApp, menu em tela cheia e a regra "nunca dois Agendar" (`FT.refreshBook`);
   - "Nesta página", acordeões, popover do glossário, quiz com prévia, `?regiao=` e `?esporte=`;
   - piso de 15 px (rótulo) e 17 px (leitura), alvos de 44 px, reduced-motion, funcionar sem JS e a simetria do celular de 07/12.
6. **Rótulo em caixa alta só onde está listado na seção 5.4.** Nunca um rótulo acima de todo título.

## 3. Arquitetura no código
- **`src/static/assets/css/premium.css`** (novo) é ligado no `layout.html` **depois** de `inst.css`, com `?v={{v:assets/css/premium.css}}`.
  - Bloco 1 remapeia os tokens antigos (seção 4.2), para que os componentes aprovados herdem a pele sem mudar a marcação.
  - Os blocos seguintes sobrescrevem componente por componente, na ordem desta spec.
  - Alvo: até ~45 KB. Não apagar regras de `style.css`, `home.css`, `regiao.css` nem `inst.css`, só sobrescrever. Exceção: regras que conflitem sem saída, comentando no próprio arquivo.
- **`src/static/assets/js/premium.js`** (novo) carrega com `defer`, depois de `esporte-abas.js`. Faz só três coisas:
  - a classe de abertura da capa;
  - a revelação das fotos ao rolar;
  - a luz que segue o cursor nos botões.

  Usa `FT.reduce`. Toda classe de animação é adicionada por ele, então sem JS tudo aparece no lugar.
- **Texturas** vão em `src/static/assets/tex/`: `papel.svg`, `prancha.svg`, `nevoa.svg`, `tinta.svg` e `fundo.svg`. O gerador é `tools/premium/gen-tex.mjs` (criar a partir da receita da seção 6). Nada é baixado da internet.
- **Gravuras** são partials inline: `src/partials/eng-gonio.html`, `eng-simbolo.html`, `eng-pista.html` e `eng-simbolo-grande.html`. Saem de `tools/premium-ref/gravura/gravuras.mjs` (`gonio()`, `simbolo()`) e do SVG da pista em `tools/premium-ref/editorial/index.html`. Todas levam `aria-hidden="true" focusable="false"`.
- **Fontes:** no `layout.html`, troque a URL por:
  `https://fonts.googleapis.com/css2?family=Spectral:ital,wght@0,200;0,300;0,400;0,500;1,300;1,400&family=Hanken+Grotesk:wght@400;500;600&family=IBM+Plex+Mono:wght@400;500&display=swap`
- **Build:**
  - o build falha com qualquer `font-size` abaixo de 15 px (inclusive `--fs-*` e clamp), exceto `.brand__desc`. Use 15 px como mínimo absoluto nos rótulos.
  - Para testar: `BUILD_OUT=<pasta temporária> node src/build.mjs`. Só gere `public/` quando a instrução mandar.

## 4. Tokens

### 4.1 Tokens novos (`:root` em premium.css)

**Papéis:**
```
--osso:      #F4F2EC   papel padrão (body, .sec)              + tex papel.svg
--prancha:   #EEEBE3   segundo claro, quente (.sec--paper)    + tex prancha.svg
--nevoa:     #E6ECEF   segundo claro, frio (.sec--mist)       + tex nevoa.svg
--osso-cl:   #FAF9F5   passe-partout de fotos, folhas, quiz, popover
--estudio-a: #EEF2F5   fundo de estúdio (centro)
--estudio-b: #D6E0E8   fundo de estúdio (borda)
```

**Tintas:**
```
--tinta:     #0F2436   Azul Profundo: títulos, botão primário, capítulos escuros (.sec--navy) + tex tinta.svg
--tinta-2:   #183754   hover do botão primário
--fundo:     #0B1B2A   rodapé                                  + tex fundo.svg
--grafite:   #27313A   texto corrido no claro
--muted:     #4A5661   texto secundário no claro (≥ 6:1 em todos os papéis)
--muted-2:   #56636E   terciário (≥ 5,2:1), só em 15–16 px ou mais
```

**Azul Campo:**
```
--campo:     #4F83AE   esfera, itálico de destaque em títulos ≥ 24 px, estrelas, capitular, nós ativos
--campo-esc: #3A6C96   links e texto azul pequeno sobre papel (AA)
--campo-cl:  #8DB4D6   destaques sobre a tinta
```

**Metal** (só fios, gravuras e marcadores; nunca texto):
```
--titanio:   #8E989F
--titanio-2: #B7BFC4
```

**No escuro:**
```
--on-dark:   #D5DEE6   corpo
--on-dark-2: #A9B8C5   apoio
--on-dark-h: #F1EFE8   títulos
```

**Linhas:**
```
--line:    rgba(15,36,54,.14)
--line-2:  rgba(15,36,54,.30)
--line-d:  rgba(213,222,230,.16)
--line-d2: rgba(213,222,230,.34)
```

**Famílias:**
```
--serif: "Spectral",Georgia,"Times New Roman",serif
--sans:  "Hanken Grotesk",system-ui,-apple-system,"Segoe UI",Arial,sans-serif
--mono:  "IBM Plex Mono",ui-monospace,Consolas,monospace
```

**Escala:**
```
--fs-display: clamp(58px, 1.4rem + 7.6vw, 136px)
--fs-anchor:  clamp(44px, 1.6rem + 4.2vw, 84px)
--fs-h2:      clamp(36px, 1.6rem + 2.3vw, 56px)
--fs-h3:      clamp(24px, 1.3rem + .6vw, 30px)
--fs-name:    clamp(32px, 1.5rem + 1.6vw, 52px)
--fs-lede:    clamp(19px, 1.08rem + .4vw, 23px)
--fs-read:    18px (17px até 560 px)
--fs-ui:      16px
--fs-small:   15px
--fs-score:   clamp(84px, 2rem + 6.4vw, 136px)
--fs-quote:   clamp(24px, 1.2rem + 1.1vw, 34px)
--fs-quote-xl: clamp(36px, 1.4rem + 2.6vw, 64px)
```

**Espaço:**
```
--wrap:    1280px
--g:       clamp(20px, .55rem + 2.6vw, 56px)
--col-gap: clamp(16px, .4rem + 1.6vw, 32px)
--sec:     clamp(80px, 2.4rem + 6vw, 144px)
--sec-ink: clamp(96px, 2.6rem + 7vw, 168px)    capítulos de tinta
--hdr:     72px (64px até 560 px)
```

**Raios:**
```
--r-btn: 3px   --r-sheet: 6px   --r-photo: 0   (50% só em pontos, nós, esfera e botão fechar)
```

**Sombras:**
```
--sh-print: inset 0 1px 0 rgba(255,255,255,.7), 0 0 0 1px rgba(15,36,54,.08), 0 2px 3px -1px rgba(15,36,54,.10), 0 34px 60px -40px rgba(15,36,54,.55)
--sh-sheet: 0 0 0 1px rgba(15,36,54,.08), 0 40px 80px -40px rgba(15,36,54,.55)
--sh-btn:   inset 0 1px 0 rgba(255,255,255,.10), 0 14px 26px -18px rgba(15,36,54,.9)
--sh-dark:  0 0 0 1px var(--line-d), 0 60px 90px -50px rgba(0,0,0,.9)
```

**Movimento:**
```
--ease:    cubic-bezier(.16,1,.3,1)
--ease-io: cubic-bezier(.65,0,.35,1)
--dur-s .28s  --dur-m .5s  --dur-l 1.25s  --dur-xl 2s
```

### 4.2 Remapeamento dos tokens antigos (bloco 1 de premium.css)

| Token antigo | Novo valor |
|---|---|
| --night | #0B1B2A |
| --navy | #0F2436 |
| --navy-2 | #183754 |
| --navy-3 | #1F4466 |
| --blue | #3A6C96 |
| --blue-2 | #4F83AE |
| --blue-3 | #8DB4D6 |
| --sky | #DCE5EC |
| --white | #FAF9F5 |
| --paper | #EEEBE3 |
| --mist | #E6ECEF |
| --line | rgba(15,36,54,.14) |
| --line-2 | rgba(15,36,54,.30) |
| --ink | #27313A |
| --ink-2 | #4A5661 |
| --ink-3 | #56636E |
| --on-navy | #D5DEE6 |
| --on-navy-2 | #A9B8C5 |
| --line-inv | rgba(213,222,230,.16) |
| --r | 4px |
| --r-sm | 3px |
| --ease | cubic-bezier(.16,1,.3,1) |
| --shadow | var(--sh-print) |
| --sec | (o novo --sec) |
| --wrap | 1280px |
| --hdr | 72px |
| --fs-read | 18px |
| --fs-meta | 15px |

Depois do remapeamento, procure `#fff`, `#FFFFFF`, `rgba(255,255,255,.9x)` e `999px` nos CSS antigos e sobrescreva cada caso: fundo branco puro vira `--osso-cl` e pílula vira `--r-btn`. Branco puro não aparece em nenhuma superfície.

## 5. Tipografia

### 5.1 Papéis
- **Spectral:**
  - 300: títulos, display, nomes (unidade, região, esporte) e citações;
  - 200: notas 5,0 e anos da linha do tempo;
  - 400: lede e perguntas do FAQ;
  - itálico 300/400: destaque e legendas.
- **Hanken Grotesk:** 400/500/600 no corpo, na interface, nos botões e nas abas.
- **IBM Plex Mono:** 400, sempre 15 px, em caixa alta, com `letter-spacing: .06em` e `font-variant-numeric: tabular-nums`. Usos permitidos estão na seção 5.4.

### 5.2 Medidas (390 → 1440)

| Elemento | Família, peso | Tamanho | Altura de linha | Espaçamento entre letras |
|---|---|---|---|---|
| h1 da capa da home | Spectral 300 | --fs-display (58→136) | .9 | −.035em |
| h1 das aberturas internas | Spectral 300 | --fs-anchor (44→84) | .96 | −.03em |
| h2 âncora: Onde dói, O ombro, Cada exame, Esporte, CTA | Spectral 300 | --fs-anchor | .98 | −.028em |
| h2 de bloco | Spectral 300 | --fs-h2 (36→56) | 1.04 | −.022em |
| h3 | Spectral 300/400 | --fs-h3 (24→30) | 1.2 | −.01em |
| Nomes de unidade, região e esporte | Spectral 300 | --fs-name (32→52) | 1.05 | −.02em |
| Lede | Spectral 400 | --fs-lede (19→23) | 1.5 | 0 |
| Corpo | Hanken 400 | 18 (17 no celular) | 1.65 | 0 |
| Interface (abas, botões, menu) | Hanken 500/600 | 16 | 1.2 | .005em |
| Legenda `.figcap` | Spectral itálico 300 (16 px) + "Fig. n" em mono 15 | 16 / 15 | 1.45 | rótulo .06em |
| Notas 5,0 | Spectral 200 | --fs-score (84→136) | .8 | −.05em |
| Citação | Spectral 300 | --fs-quote (24→34) | 1.34 | −.01em |
| Citação-assinatura "Movimento é vida." | Spectral itálico 300 | --fs-quote-xl (36→64) | 1.05 | −.02em |
| Anos da linha do tempo | Spectral 200 | 44 (36 no celular) | 1 | −.02em |
| Capitular (1º parágrafo do ombro) | Spectral 300, cor --campo | 3 linhas (`initial-letter: 3` com alternativa em float 4.6em) | — | — |

### 5.3 Itálico de destaque
No máximo **uma palavra em itálico Azul Campo por título**, e só em títulos com 24 px ou mais. A palavra é envolvida em `<em>` sem mudar o texto.

Lista fechada:
- "é *vida.*"
- "Onde *dói?*"
- "desde a *faculdade*"
- "explicado na *tela*"
- "Como é a *consulta*"
- "pacientes *contam*"
- "Antes da *consulta*"
- "o seu *caso?*"

Sobre a tinta, o itálico usa `--campo-cl`. Nada de itálico nos h1 internos de uma palavra só ("Ombro", "Cotovelo").

### 5.4 Caixa alta em mono: usos permitidos (e só estes)
1. Kicker da capa: "ORTOPEDISTA · OMBRO, COTOVELO, TORNOZELO E PÉ".
2. Linha de identificação "DR. FLÁVIO PINTO DE TOLEDO · CRM-SP 81.621 · RQE 63344" (capa, aberturas e rodapé). No rodapé vai em caixa normal.
3. Rótulo "Fig. n" das legendas.
4. Rótulos de coluna: "Sinais comuns", "Caminhos de tratamento", "Articulações".
5. Região na faixa de sintomas: OMBRO, COTOVELO, TORNOZELO, ESPORTE.
6. Chamadas da gravura: ESFERA, TAÇA, HASTE.
7. "Nesta página".
8. Contador do quiz: "1 DE 5".
9. Atribuição de citação: "PACIENTE, NO DOCTORALIA".
10. Telefones nos botões de unidade, em caixa normal e algarismos tabulares.

## 6. Texturas

Todas são SVG com `feTurbulence` e `stitchTiles="stitch"`, em ladrilho de 420 px e cerca de 1 KB cada. São geradas por `tools/premium/gen-tex.mjs`, que escreve em `src/static/assets/tex/`.

A base é exatamente `tools/premium-ref/editorial/tex/papel.svg`. Ela tem três camadas sobre o retângulo de fundo:

| Camada | baseFrequency | numOctaves | seed | Alfa (linha A da feColorMatrix) |
|---|---|---|---|---|
| Grão | .85 | 2 | 5 | `0 0 0 .15 −.062` |
| Fibra vergê horizontal | `.0048 .38` | 2 | 9 | `0 0 0 .085 −.040` |
| Nuvem | .011 | 3 | 2 | `0 0 0 .04 −.016` |

A ordem do feMerge é nuvem, fibra, grão.

| Arquivo | Fundo | RGB da tinta na matriz | Ajuste |
|---|---|---|---|
| papel.svg | #F4F2EC | .06 .14 .21 | o da tabela acima |
| prancha.svg | #EEEBE3 | .06 .14 .21 | fibra .095 (um pouco mais visível) |
| nevoa.svg | #E6ECEF | .06 .14 .21 | nuvem .05 |
| tinta.svg | #0F2436 | .55 .70 .84 | grão .20/−.082, fibra .07/−.034, nuvem .055/−.022 |
| fundo.svg | #0B1B2A | .55 .70 .84 | o mesmo de tinta.svg |

**Aplicação:**
- **Papéis:** `background: var(--osso) url(/assets/tex/papel.svg) 0 0 / 420px`, e o mesmo esquema em `.sec--paper` e `.sec--mist`.
- **Capítulos de tinta** (`.sec--navy` e o capítulo de esporte da home):
  - duas luzes sobre a textura: uma fria de negatoscópio no alto, `radial-gradient(60% 55% at 50% -8%, rgba(141,180,214,.16), transparent 70%)`, e outra no canto oposto, `radial-gradient(45% 50% at 100% 100%, rgba(79,131,174,.10), transparent 70%)`;
  - **não** usar luz quente.
- **Rodapé:** fundo.svg, mais o símbolo gigante a 6% de opacidade.
- **Peso:** a textura tem que ser *sentida*, não vista. Num print a 100%, a fibra aparece só a 30 cm da tela. Se ficar "papel de presente", baixe o alfa.
- **Proibido:**
  - textura sobre foto do médico;
  - grão global por cima de tudo (o Pastore usa; nós não);
  - duotone ou retícula em qualquer imagem com pessoas.

## 7. Ornamentos (vocabulário fechado)

1. **Costura fio-esfera.** Marca a troca entre dois papéis claros diferentes (osso↔névoa, osso↔prancha). É feita só com CSS, no `::before` da seção de baixo:
   - fio de 1 px `linear-gradient(90deg, transparent, var(--titanio-2) 18%, var(--titanio-2) 82%, transparent)` em toda a largura de `--wrap`;
   - esfera `--campo` de 9 px de diâmetro no centro, com anel de folga de 6 px na cor do papel.

   Entre claro e tinta não há costura, só a troca seca. Não usar losango.
2. **Filete duplo de revista:** dois fios de 1 px `--line-2` com 3 px entre eles. Aparece só em três lugares: no topo da faixa de credenciais da capa, no topo da folha de agendamento e no topo do rodapé interno (acima da linha legal).
3. **Gravuras** em linha fina. Têm `vector-effect: non-scaling-stroke` e traços de .6/.85/1.1 px. São no máximo uma por capítulo, sempre cortadas pela borda e nunca atrás de uma cabeça ou de um texto.

   | Gravura | Onde | Cor | Opacidade |
   |---|---|---|---|
   | goniômetro | cartão da capa da home e faixa da abertura do /dr-flavio-toledo/ | `--titanio` | .55 |
   | símbolo gravado com chamadas | prancha do ombro (home e /ombro/) | `--campo-cl` sobre a placa escura | 1 |
   | pista de atletismo | capítulo de esporte (home e /esporte/) | `--campo-cl` | .11, girada −8° |
   | símbolo gigante | rodapé | `--campo-cl` | .06 |
4. **Pontilhado de índice** (`.leader`): `border-bottom: 1px dotted var(--titanio)`, alinhado à linha de base, preenchendo entre o texto e o rótulo mono. Só na faixa de sintomas e no índice "Nesta página" do desktop.
5. **Capitular** só no primeiro parágrafo do capítulo do ombro (home) e de /dr-flavio-toledo/ ("História").

## 8. Fotos

### 8.1 Tratamento
- **Cópia montada** (`.print`), padrão de toda foto que não é recorte:
  - passe-partout `--osso-cl` de 10 px (8 no celular), raio 0 e `--sh-print`;
  - filete interno de 1 px `rgba(15,36,54,.12)` a 6 px da imagem (`outline`).
  - **Sobre a tinta:** sem passe-partout; filete `--line-d` a 14 px e `--sh-dark`.
- **Recorte de jaleco** (`dr-jaleco`, `dr-corpo`) sempre em **fundo de estúdio**, `radial-gradient(80% 70% at 50% 32%, var(--estudio-a), var(--estudio-b))`, dentro de uma cópia montada. Nunca solto sobre degradê nem sobre fundo escuro. Sombra só a do cartão (sem `drop-shadow` no recorte).
- **Legenda** fica na margem de baixo do cartão (dentro do passe-partout) ou logo abaixo dele, como `figcaption.figcap`:
  - retrato do médico: nome em Spectral itálico 20, especialidade em Hanken 15 `--muted` e CRM/RQE em mono;
  - foto de lugar ou documento: "Fig. n" em mono `--campo-esc`, seguido do texto em Spectral itálico.
- **Numeração Fig.:** sequencial por página, só em pranchas e fotos de lugar ou documento. O retrato do médico não tem número.
- **Cor:** natural, `filter: none`. A radiografia é a única imagem com `mix-blend-mode: screen` (ver seção 9.6).
- **Formato:** `object-fit: cover` com `object-position` ajustado à mão por foto, sempre com a cabeça no terço de cima e nunca cortada no queixo.

### 8.2 Inventário

As fotos vêm de `tools/premium-ref/editorial/img/`. Copie para `src/static/assets/img/`, no padrão de nome atual, com versões de 640/1080 quando houver.

| Arquivo novo | Origem | Uso |
|---|---|---|
| `dr-exame-4x5-1200/720.webp` (de exame-1200/720) | dr-explicando-exame, recortada sem o ar-condicionado | capítulo "Cada exame" da home |
| `dr-tela-640.webp` (de tela-640) | detalhe da tela, de dr-exame | passo 3 |
| `coe-espera-800.webp` (de espera-800) | poltronas da sala de espera, sem a TV azul | passo 1 |
| `dr-mesa-800.webp` (substitui a atual pela de mesa-800) | mesa sem o frasco de álcool em gel | passo 2 |
| `coe-sala-1-880.webp` (de sala1-880) | corredor com gravuras emolduradas | passo 4 |
| `coe-recepcao-1600/800.webp` | recepção COE | Fig. de Alphaville (consultórios) e abertura de /consultorios/ |
| `on-jardins-1000.webp` (de on-1000) | fachada da ON | Fig. dos Jardins; não passar de 548 px de largura exibida (é captura ampliada) |
| `dr-retrato-1080/640.webp` (de retrato-1080/640) | dr-flavio-gravi-2026 | CTA final da home e abertura em faixa de /dr-flavio-toledo/ (o CTA só mostra a foto na home) |
| `dr-jaleco-*` (atuais) | — | capa da home |
| `dr-corpo-*` (atuais) | — | sem uso desde 07/12 (o arquivo fica) |

**Regras:**
- A mesma foto aparece no máximo uma vez por página.
- O `hero-shoulder.webp` (render azul) sai de todas as páginas; o arquivo fica, sem uso.
- A Vila Clementino fica **sem foto** até o cliente mandar uma da Gravi (sem selfie e sem foto inventada). No lugar vai uma placa tipográfica (seção 9.8).

## 9. Componentes

### 9.1 Cabeçalho `.hdr`
- Com a capa clara, o cabeçalho é sempre **tinta sobre papel**: a `.hdr` passa a usar `color: var(--tinta)` e `--sm: var(--tinta)` e `--sb: var(--campo)` em todos os estados.
- **No topo da página:** fundo transparente sobre o papel da capa, com o filete inferior `--line` só a partir de 1024 px (largura do `--wrap`).
- **`.is-solid`** (ao rolar): fundo `--osso` + papel.svg **opaco**, `box-shadow: 0 1px 0 var(--line), 0 18px 30px -28px rgba(15,36,54,.35)`. Não usar `backdrop-filter`, nem a faixa gelo sobre a tinta.
- **Marca:** "Dr." em Spectral itálico, nome em Spectral 400 e `.brand__desc` em mono (exceção do piso, como hoje). Separador vertical de 1 px `--line-2` entre o símbolo e o texto.
- **Navegação:**
  - Hanken 500 16 px `--grafite`;
  - no hover e no `aria-current`, um filete de 1 px se desenha da esquerda (`scaleX` 0→1, .5 s `--ease`); some no `:not(:hover)` recolhendo para a direita;
  - sem fundo no hover.
- **Botão "Agendar consulta":** `.btn` primário `--sm` (44 px), raio 3. A regra de aparecer só quando não há outro Agendar na tela continua como está.
- **Menu do celular, tela cheia:**
  - fundo `--osso` + papel;
  - itens em Spectral 300 32 px, separados por filetes `--line`, com 56 px de alvo;
  - no pé, a linha mono CRM/RQE e o botão primário em bloco;
  - os itens entram com 40 ms entre si (translateY 12 px → 0, .5 s); fechar leva ≤ 400 ms;
  - "Menu" no botão: Hanken 600 16 px, sem caixa em volta (o ícone de 2 traços fica), alvo de 44 px.

### 9.2 Aberturas

**Capa da home `.hero`** (sobre `--osso`; o fundo escuro, o render e o `.hero::before` saem):

**Desktop (≥ 1024):**
- **Grade de 12 colunas.**
  - Linha 1: kicker mono (col 1–8) e, abaixo, o h1 em --fs-display (col 1–8, "Movimento / é *vida.*" em duas linhas).
  - Coluna 9–12, ocupando as linhas 1–2: o **cartão do retrato**, uma cópia montada de 4:5 com o recorte de jaleco no fundo de estúdio e o goniômetro gravado no canto inferior direito, cortado pela borda do passe-partout, sob o braço e nunca atrás da cabeça. A legenda na margem traz: "Dr. Flávio Pinto de Toledo" / "Ortopedia e Traumatologia" / CRM-SP 81.621 · RQE 63344.
  - Linha 2, col 1–4: o lede (texto atual do `.hero__sub`) em Spectral 400 --fs-lede.
  - Linha 2, col 5–8, separada por um filete vertical `--line`: o picker, o botão "Agendar pelo WhatsApp" e as duas notas.
- **Faixa de credenciais `.creds`:** começa com o filete duplo e tem 4 colunas separadas por fios `--line`. Nome em Spectral 300 24 e descrição em Hanken 16 `--muted`. Fundo transparente.
- **Faixa de sintomas:** 2 colunas de linhas de índice: texto em Spectral 300 22, pontilhado, região em mono `--campo-esc`. A linha inteira é o link, com no mínimo 56 px e filete `--line` embaixo.
- **Altura:** a capa e a faixa de credenciais cabem em 1440×900 (as credenciais podem começar na dobra).
- **Sai o `.hero__card` branco flutuante.** A legenda do cartão o substitui.

**Celular (≤ 560), centralizado como em 07/12:**
- A ordem segue o DOM:
  - kicker mono centrado;
  - h1 centrado (58–66 px);
  - cartão do retrato, centrado, `width: min(300px, 76vw)`, 4:5, sem goniômetro;
  - lede centrado;
  - linha mono do médico (`.hero__reg-m`), centrada;
  - picker em 3 colunas iguais;
  - botão em bloco de 56 px;
  - notas empilhadas e centradas.
- Credenciais em lista de uma coluna. A faixa de sintomas vira linhas com seta (sem pontilhado), alinhadas à esquerda.

**Aberturas internas `.pg-hero`** (sobre `--osso`; sai o fundo escuro):
- Grade de duas colunas, 7/5:
  - à esquerda: migalhas (`.crumbs`, Hanken 15 `--muted`, separador "/"), h1 em --fs-anchor, `.pg-hero__sub` em Spectral 400 --fs-lede, linha mono CRM/RQE (onde já existir `.pg-hero__reg`) e `.pg-hero__acts`;
  - à direita: `.pg-hero__fig`.
- **`.pg-hero__bg` fica `display: none` em todas as páginas.** Em /consultorios/, a foto da recepção passa para um `figure.pg-hero__fig` (mover o `img`, sem mudar o `alt`).
- **Tipos de figura:**
  - `--map` (ombro, cotovelo, tornozelo e pé): prancha anatômica (9.6), `data-bodymap-static` (o ombro deixou a foto dr-exame em 07/12, ver seção 15);
  - /dr-flavio-toledo/: faixa fotográfica `.pg-hero__band` com o retrato de terno (seção 15);
  - /esporte/: prancha gravada da pista `.esp-plate` (seção 15);
  - /consultorios/: cópia montada 3:2 da recepção com "Fig. 1 · Recepção do consultório em Alphaville (COE).";
  - /duvidas/, /privacidade/ e 404: sem figura, texto em uma coluna até 760 px.
- Abaixo da abertura, um filete `--line` em `--wrap`.
- **Celular:** tudo centralizado (migalhas, h1, sub, linha mono e botões em bloco), com a figura logo depois do sub e `width: min(320px, 80vw)`.

### 9.3 Seções e capítulos
| Classe | Papel |
|---|---|
| `.sec` | `--osso` + papel.svg |
| `.sec--paper` | `--prancha` + prancha.svg |
| `.sec--mist` | `--nevoa` + nevoa.svg |
| `.sec--navy` | `--tinta` + tinta.svg + luzes da seção 6, texto `--on-dark`, títulos `--on-dark-h`, padding `--sec-ink` |
| `.foot` | `--fundo` + fundo.svg |
- A costura fio-esfera (seção 7.1) entra por seletor de vizinhança entre papéis claros diferentes. Dois `.sec` iguais seguidos não levam costura; ganham só `padding-top` reduzido a 60%.
- Cabeçalho de seção:
  - h2 à esquerda, com o lede ou intro na coluna da direita (5/7) a partir de 1024;
  - nos capítulos âncora, o h2 ocupa toda a largura de 8 colunas;
  - no celular, títulos de seção e intro ficam centralizados (07/12); listas e textos longos ficam à esquerda.

### 9.4 Botões e links
- **`.btn` (primário):** `--tinta`, texto `--osso-cl`, raio 3, altura 52 (`--lg` 56, `--sm` 44), Hanken 600 16 e `--sh-btn`.
  - Hover: `--tinta-2`.
  - `:active`: `scale(.97)` com volta em mola (`transition: transform .45s cubic-bezier(.34,1.56,.64,1)`).
  - **Luz do cursor**, só com mouse (`@media (hover:hover)`): `background-image: radial-gradient(9rem circle at var(--bx) var(--by), rgba(141,180,214,.22), transparent 70%)`, com `--bx/--by` vindo do premium.js.
- **`.btn--light`** (sobre a tinta): `#EDEFE9` com texto `--tinta`, e luz `rgba(79,131,174,.18)`.
- **`.btn--ghost`:** fundo transparente, `inset 0 0 0 1px var(--line-2)`, texto `--tinta`. No hover, borda `--tinta` e fundo `rgba(15,36,54,.04)`.
- **`.btn--un`** (unidade com telefone): igual ao primário, com o telefone em mono 15 (`.btn__un small`); 64 px no celular.
- **`.link`:** `--campo-esc` sobre papel e `--campo-cl` sobre tinta, Hanken 600 16, com filete de 1 px que se desenha (.5 s). A seta continua onde já existe; não acrescentar setas novas.
- **Foco:** `outline: 2px solid var(--campo-esc)`, com `offset 3px`; sobre a tinta, `--campo-cl`.

### 9.5 Chips, abas e picker
- **Picker de consultório (`.picker__opts`):**
  - linha segmentada sem pílula: `border-top` e `border-bottom` 1px `--line-2`, divisórias verticais `--line`, sem fundo;
  - cada opção tem 52 px, com uma bolinha de 9 px (anel `--titanio`; marcada, `--campo` cheia) e o nome em Spectral 400 19 px;
  - a opção marcada fica em `--tinta`, com um fio de 2 px `--tinta` que se desenha embaixo (.6 s);
  - legend em mono ("ESCOLHA O CONSULTÓRIO").
- **Abas de região (Onde dói), de esporte e similares:**
  - **desktop:** abas em linha, Hanken 500 16 `--muted`; a ativa fica `--tinta` com um sublinhado de 2 px `--tinta` (scaleX); trilho embaixo de 1 px `--line`.
  - **Celular (≤ 560):** grade de 2 colunas de células iguais de 48 px, com borda 1 px `--line-2`, raio 3 e fundo `--osso-cl`; a ativa fica com fundo `--tinta` e texto `--osso-cl`. A 7ª célula ocupa a linha toda.
  - **Nunca** rolagem lateral nem aba cortada.
- **Chips de esporte (`.sport__pick`):**
  - desktop: lista vertical de nomes em Spectral 300 --fs-name, com filetes; o ativo fica `--on-dark-h` com a esfera `--campo-cl` à direita, e os inativos `--on-dark-2`;
  - celular: grade 2×N como as abas.

### 9.6 Pranchas especiais
- **Prancha anatômica (`.bodymap` em home, cotovelo e tornozelo):**
  - cópia montada sobre `--osso-cl` com passe-partout de 14 px e filete interno;
  - a imagem fica em `mix-blend-mode: multiply` sobre o papel, então a caixa da imagem some;
  - sem duotone nem retícula;
  - **pontos das articulações:** branco `--osso-cl` com anel 1.5 px `--tinta` e 18 px de diâmetro visível (alvo de 44 px). O ponto ativo é `--campo` cheio, com um halo de 2 anéis que pulsa (só sem reduced-motion);
  - legenda "Fig. 1 · As articulações que podem ser selecionadas." (home).
- **Prancha do ombro / negatoscópio** (`.shoulder` na home e a seção da prótese em /ombro/): uma placa única com 2 colunas.
  - **Placa:** `radial-gradient(120% 90% at 50% 0%, #2A4A66, #0B1B2A)` + tinta.svg em `soft-light` .5, filete interno `--line-d` a 14 px e `--sh-dark`.
  - **Esquerda:** a radiografia em `mix-blend-mode: screen`.
  - **Direita:** o símbolo gravado (`simbolo()`), em `--campo-cl`, com as chamadas ESFERA/TAÇA/HASTE em mono 15 `--on-dark`: linha fina com "prateleira" até o rótulo.
  - **Legenda abaixo da placa:** "Fig. 2 · Prótese reversa do ombro. É dela que vem o símbolo da marca." (texto atual).
  - **Celular:** radiografia em cima e símbolo embaixo, a 70% da largura, centrado.

### 9.7 Cartões e listas (sem kit de cartões iguais)
- **Condições (`.cond`, acordeões das páginas de região):** linhas com filete, sem caixa.
  - Título em Spectral 300 --fs-h3, resumo em Hanken 16 `--muted` e um "+" de 44 px em círculo de 1 px `--line-2` à direita, que vira "−".
  - Aberto: `.cond__box` com fundo `--osso-cl`, raio 0, filete `--line` e padding de 24/28 px. Dentro, os rótulos "Sinais comuns / Caminhos" em mono e as listas com travessão `--titanio`.
- **Painel do Onde dói (`.od__card`):**
  - o nome da região em --fs-name;
  - a frase em Spectral itálico --fs-lede;
  - duas colunas com rótulo mono e filete, separadas por um fio vertical `--line`;
  - CTA primário e `.link`;
  - sem fundo de cartão: o painel fica direto no papel, à direita da prancha.
- **Passos da consulta (`.steps`):**
  - **trilho** no topo: 4 nós de 40 px (círculo de 1 px `--line-2`, número em mono 15), ligados por um fio `--line`. O nó do passo visível fica em `--campo`, mas só com JS.
  - Abaixo, 4 cópias montadas de 4:5, com o 2º e o 4º passo descidos 72 px no desktop (colagem).
  - h3 em Spectral 300 --fs-h3 e texto em Hanken 17.
  - **Celular:** os nós ficam à esquerda de cada passo, numa linha vertical, com a foto em largura total.
- **Unidades (`.offices`, `.loc`):**
  - **díptico** de fotos (Alphaville, Jardins) em cópias montadas com legenda Fig.;
  - depois, as 3 unidades como linhas de lista em 4 colunas: nome em --fs-name; clínica em Spectral itálico e endereço; a lista com ✓ `--campo`; e os botões `.btn--un` + "Como chegar".
  - **Celular:** cada unidade é um bloco centrado, com o botão em bloco.
- **Avaliações (`.rev`):**
  - **notas** 5,0 em --fs-score Spectral 200 `--tinta`, sem cartão, com as estrelas `--campo` (sem amarelo) e a fonte em Hanken 15 com link. São duas notas lado a lado separadas por fio, sem contagem animada.
  - **Citações** em Spectral 300 --fs-quote, com aspas penduradas `--campo` e atribuição em mono.
  - A nota "Trechos de avaliações públicas…" fica como está.
- **Linha do tempo (`.cv`):** os anos em Spectral 200 44, o fio vertical `--line` e a esfera `--campo` de 9 px em cada marco; o texto vai em Hanken 17.
- **Quiz (`.quiz`):**
  - **folha** `--osso-cl`, raio 6, `--sh-sheet`, filete duplo no topo e padding de 32/40 px;
  - **contador:** "1 DE 5" em mono e o progresso como fio `--line` com o preenchimento `--campo` (2 px) que anda;
  - **pergunta:** Spectral 400 26;
  - **opções:** linhas de 52 px, com borda 1px `--line-2` e raio 3. A selecionada tem borda `--tinta` e a esfera `--campo` à esquerda;
  - **prévia (`.quiz__preview`):** fundo `--prancha`, filete esquerdo de 2 px `--campo`, texto em Hanken 17 `--grafite` com `white-space: pre-wrap`; o rótulo fica em mono.
  - A barra "Não sabe bem o que é?" (`.quiz-open`) é uma linha entre filetes, com o título em Spectral itálico 24, o texto em Hanken 16 e a seta à direita.
- **Folha de agendamento (`#bookSheet`):**
  - `--osso-cl` + papel.svg a 50%, raio 6 em cima e `--sh-sheet`, com o filete duplo no topo;
  - título em Spectral 300 32;
  - cada unidade é uma linha com o nome em Spectral 300 26, o bairro em Hanken 15 `--muted` e o telefone em mono, com filete entre linhas e alvo de 64 px;
  - véu de fundo `rgba(11,27,42,.48)`; o botão fechar é um círculo de 44 px.
- **Acordeão de FAQ (`.faq`, `.page-faq`):**
  - desktop em grade 4/7, com a intro *sticky* à esquerda;
  - perguntas em Spectral 400 22–26, separadas por filetes `--line-2`, com o "+" que vira "−" (2 traços de 1.5 px, rotação .35 s);
  - a resposta em Hanken 17 abre com `interpolate-size: allow-keywords` + `::details-content` (.55 s), e sem suporte abre seco;
  - a regra de "um aberto por vez" do JS atual fica.
- **Glossário (popover `{{termo}}`):**
  - **termo no texto:** sublinhado pontilhado `--campo-esc`, com 2 px de offset;
  - **popover:** `--osso-cl`, borda 1 px `--line-2`, raio 3, `--sh-sheet` e largura máxima de 340 px; o termo em Spectral itálico 400 19 e a definição em Hanken 16.
  - **`<dl class="pal">` em /duvidas/:** o termo em Spectral 300 24 e a definição em Hanken 17, com filetes.

### 9.8 Placa tipográfica da Vila Clementino
Ela só é usada quando um layout pede foto por unidade, como os cartões de `/consultorios/`. É um retângulo do mesmo formato das fotos irmãs:
- fundo `--prancha` + textura;
- o símbolo da marca em linha `--titanio` a 40% de altura;
- "Vila Clementino" em Spectral 300 32 e "Gravi Saúde" em Spectral itálico;
- passe-partout como as fotos.

Não leva legenda Fig. Não é foto inventada.

### 9.9 Índice "Nesta página"

> **Saiu na rodada site-enxuto (17/12/2026).** O índice `.toc`/`.toc-m` e o wrapper `.rg`/`.rg__main` não existem mais; as páginas de região seguem o molde de [site-enxuto.md](site-enxuto.md) (§3 e §6). O texto abaixo fica só como histórico.

- **Desktop (`.toc`):**
  - coluna *sticky* à esquerda (top `--hdr` + 32 px), com o rótulo "NESTA PÁGINA" em mono;
  - os itens em Hanken 16 `--muted`, com 40 px de alvo e o pontilhado de índice até o número da seção, se houver. Não criar numeração nova;
  - o item atual fica `--tinta` 600 com um fio de 2 px `--campo` à esquerda.
- **Celular (`.toc-m`):**
  - barra *sticky* `--osso` + papel opaco, com filete embaixo;
  - a gaveta abre `--osso-cl` com linhas de 48 px separadas por filetes;
  - o item atual tem o fio `--campo` à esquerda.

  O comportamento JS atual não muda.

### 9.10 Barra fixa de agendar (`.wa-bar`, celular)
Fundo `--osso` + papel opaco, com filete `--line-2` em cima e a sombra `0 -18px 30px -26px rgba(15,36,54,.4)`. O botão primário vai em bloco, com 56 px. Continua desligada quando outro Agendar está visível.

### 9.11 CTA final (`.cta`, partial `sec-cta.html`)
- Sobre `--nevoa` + textura, com a costura em cima.
- **Desktop:** grade 7/5. À esquerda: h2 âncora "Vamos entender o seu *caso?*" (texto de `{{page:ctaTitle}}`), lede, primário + link do Doctoralia. À direita: o **retrato da Gravi** em cópia montada 4:5, com a legenda "Dr. Flávio Pinto de Toledo · CRM-SP 81.621 · RQE 63344".
- Nas páginas internas, o CTA não tem foto (o h2 e os botões ficam centrados, até 760 px de largura) para não repetir o retrato.
- **Celular:** centrado, com o retrato a `min(280px, 74vw)` depois do lede.

### 9.12 Rodapé (`.foot`)
- `--fundo` + fundo.svg, com o símbolo gigante (`eng-simbolo-grande`) a 6% de opacidade, à direita e cortado pela borda de baixo.
- **Coluna da marca:** a frase de apresentação atual em Spectral 400 20 `--on-dark`, depois as linhas mono (caixa normal) de nome, CRM/RQE e "Título de especialista SBOT nº 6804".
- **Colunas de links:** títulos em Spectral itálico 22 `--campo-cl`, com filete; os links em Hanken 16 `--on-dark`, com 44 px.
- **Linha legal:** abaixo do filete duplo `--line-d2`, com o aviso "Conteúdo informativo…" em Hanken 15 `--on-dark-2` e a linha do responsável técnico em mono.
- **Celular:** centrado, como em 07/12.

## 10. Movimento

Tudo em `premium.js`. As classes só existem com JS e sem `prefers-reduced-motion`; sem JS, ou com movimento reduzido, tudo já aparece no lugar.

1. **Abertura da capa** (único momento orquestrado). Começa com `html.pm-intro`, que o premium.js põe depois de `document.fonts.ready` e da `img.decode()` do retrato, com teto de 400 ms.
   - As duas linhas do h1 sobem de dentro de uma máscara: `translateY(105%)` → 0, em 1,25 s `--ease`, com .12 s entre as linhas.
   - O cartão do retrato abre por `clip-path: inset(12% 8% 0 8%)` → `inset(0)` em 1,6 s, e a imagem assenta de `scale(1.07)` → 1 em 2,4 s.
   - O goniômetro gira de −18° a 0° em 3 s.
   - O filete duplo das credenciais se desenha (`scaleX`) em 1,4 s, começando em .6 s.
   - O título pinta no primeiro quadro (LCP): a máscara não esconde o h1 antes do JS.
2. **Revelação das fotos ao rolar.** A classe `.pm-rv` vai em `.print`, nas pranchas e no cartão do CTA. Ao entrar na tela (IntersectionObserver, 15%), um véu na cor do papel recolhe para baixo em 1,25 s, e a imagem desce de `scale(1.08)` → 1 em 2 s. Acontece uma vez.
3. **Respostas à pessoa:**
   - luz do cursor e afundamento nos botões;
   - filete nos links e no menu;
   - sublinhado das abas e do picker (.6 s);
   - nó do trilho dos passos que acende;
   - pulso do ponto ativo do mapa;
   - acordeões com altura animada.
4. **Menu do celular:** os itens entram em sequência (40 ms) e a saída leva ≤ 400 ms.
5. **Proibido:**
   - fade-up em toda seção;
   - contar números (o 5,0 já vem no HTML);
   - paralaxe;
   - rotação contínua;
   - qualquer animação que não seja de `transform`, `opacity` ou `clip-path`.
6. **`prefers-reduced-motion: reduce`:** durações e atrasos zerados, nenhuma classe `pm-*`, acordeões abrem na hora e sem pulso.

## 11. O que muda em cada página

> **Desatualizado pela rodada site-enxuto (17/12/2026):** a ordem das seções, a home de 6 blocos e o molde único das regiões estão em [site-enxuto.md](site-enxuto.md). A pele (tokens, tipografia, ornamentos) continua a desta especificação.


**Home (`index.html` + partials), na ordem atual do conteúdo:**

| # | Seção | Papel | Peça |
|---|---|---|---|
| 1 | Capa + credenciais + faixa de sintomas | osso | capa da seção 9.2; credenciais com filete duplo; sintomas como índice |
| 2 | Onde dói (`.od`) | névoa (costura) | prancha anatômica Fig. 1 à esquerda (5 col); h2 "Onde *dói?*", abas e painel à direita (7 col); barra do quiz abaixo |
| 3 | O ombro (`.shoulder`) | osso (costura) | h2 âncora "O ombro, desde a *faculdade*", capitular no 1º parágrafo e lista de condições em linhas à esquerda; prancha negatoscópio Fig. 2 à direita |
| 4 | O médico, "Cada exame" (`.doc`, `.sec--navy`) | tinta | foto dr-exame 4:5 com filete a 14 px; h2 "explicado na *tela*"; lede; citação-assinatura "Movimento é vida." em --fs-quote-xl; linha do tempo resumida com os anos em Spectral 200 |
| 5 | Como é a consulta (`.visit`) | prancha | trilho de nós e 4 cópias em colagem (espera, mesa, tela, sala 1) |
| 6 | Consultórios (`.offices`) | névoa (costura) | díptico Fig. 3 (recepção COE) / Fig. 4 (ON) e 3 linhas de unidade |
| 7 | Avaliações (`.rev`) | osso (costura) | notas 5,0 grandes à esquerda, citações à direita |
| 8 | Esporte (`.sport`) | **tinta** (passa a ser capítulo escuro) | pista gravada a 11%; lista de esportes em serifa grande; painel com filete interno a 14 px |
| 9 | Dúvidas (`.faq`) | osso | FAQ 4/7 com a intro sticky |
| 10 | CTA | névoa (costura) | retrato da Gravi |
| 11 | Rodapé | fundo | seção 9.12 |

**Páginas de região** (`/ombro/`, `/cotovelo/`, `/tornozelo-e-pe/`):
- abertura clara (seção 9.2), sem o render;
- as três usam a prancha anatômica estática (o ombro trocou a foto dr-exame pela prancha em 07/12);
- `.toc` e `.toc-m` como na seção 9.9; as condições em acordeão como na 9.7;
- a `.sec--navy` vira capítulo de tinta. Em /ombro/ é a seção da prótese reversa e recebe a prancha negatoscópio com o símbolo gravado (Fig. 2);
- "Onde atende" e "Outras regiões" ficam em linhas com filete (sem cartões);
- FAQ e CTA sem foto.

**`/dr-flavio-toledo/`:**
- abertura com o cartão de estúdio do jaleco e o goniômetro;
- linha mono CRM · RQE · SBOT;
- "História" com capitular;
- linha do tempo `.cv` (seção 9.7) e o certificado AAOS (`.certbtn` + `#certBox`) em cópia montada; o diálogo em folha `--osso-cl`;
- a `.sec--navy` vira tinta.

**`/esporte/`:**
- abertura com dr-corpo no cartão de estúdio (sem o render de fundo);
- a seção de esportes (`.sport`, hoje `.sec--mist`) vira tinta com a pista, igual à home;
- "avaliação preventiva" e "trabalho em equipe" em osso e prancha.

**`/consultorios/`:**
- abertura com a recepção em cópia montada (Fig. 1); unidades como na seção 9.7;
- `.map-slot` com um passe-partout em volta e o botão "Ver mapa" primário `--sm`;
- o quiz aberto (`.inst-quiz`) na folha da seção 9.7; o Doctoralia como `.link`.
- Se a página tiver cartões por unidade com foto, a Gravi usa a placa tipográfica da seção 9.8.

**`/duvidas/`:** abertura só com texto, FAQ em blocos 4/7 e o glossário `dl.pal` com filetes.

**`/privacidade/` e `404`:** abertura só com texto; a prosa em Hanken 18 numa coluna de 720 px, com os h2 em Spectral 300 --fs-h2.

**Marcação permitida (o resto do HTML fica igual):**
1. `<em>` nas palavras da seção 5.3.
2. `figcaption.figcap` com "Fig. n" nas figuras listadas.
3. Classes `print`, `plate`, `studio` e `pm-rv` nas figuras.
4. Inclusão dos partials de gravura.
5. Mover as imagens:
   - capa da home: jaleco no lugar do render, e sai o `.hero__card`;
   - passos: 4 fotos novas;
   - CTA: retrato;
   - `/consultorios/`: o bg vira fig.
6. Estrutura da prancha do ombro: as duas colunas.
7. Trilho dos passos: os nós são `<ol>` com `aria-hidden` (é decorativo, porque os passos já são uma lista).
8. Envolver as 2 linhas do h1 da capa em `<span class="ln"><span>…</span></span>` para a máscara.

## 12. Conferência antes de entregar
1. Build sem erro (piso de 15 px).
2. Capturas a 1440, 1024, 820, 390 e 360 de todas as páginas. Não pode haver rolagem lateral (`scrollWidth` igual à largura).
3. Nenhum texto abaixo de 15 px, com medição no navegador e exceção só para `.brand__desc`. O corpo fica em 17 px ou mais.
4. Contraste AA de todo texto. O `--campo` só aparece em títulos de 24 px ou mais, ou em itálico grande.
5. Alvos de 44 px ou mais.
6. Nunca dois "Agendar" visíveis: capa, unidades, barra e cabeçalho.
7. Navegação e componentes:
   - menu de tela cheia abre e fecha;
   - quiz com prévia;
   - `?regiao=cotovelo` e `?esporte=golfe` funcionam;
   - acordeões e popover do glossário.
8. Sem JS: tudo visível. Com `prefers-reduced-motion`: nada se move.
9. CRM/RQE em toda página.
10. Fotos do médico em cor natural, sem `filter` e sem formato oval.
11. Fechar o Chrome e os servidores ao terminar, e apagar os perfis temporários e as pastas `out-*`.

## 13. Pendências para o usuário aprovar
- Fotos trocadas de lugar:
  - capa com o jaleco;
  - CTA com o retrato da Gravi;
  - passos com espera, mesa, tela e sala 1;
  - o render azul sai do site.
- Itálico em uma palavra dos títulos (lista da seção 5.3).
- Legendas novas e curtas, só descritivas:
  - "Fig. 1 · As articulações que podem ser selecionadas.";
  - "Fig. 3 · Recepção do consultório em Alphaville (COE).";
  - "Fig. 4 · Fachada da ON Evolução Corporal, nos Jardins.";
  - as chamadas ESFERA/TAÇA/HASTE.
- O capítulo de esporte passa a ser escuro.
- A Vila Clementino fica sem foto até chegar uma da Gravi.

## 14. Revisão final de 07/12: o que ficou
Depois da implementação, quatro revisões (arte, celular, técnica e conteúdo) foram reproduzidas uma a uma no Chrome headless. O que era real foi corrigido; o resto foi descartado com motivo.

**Corrigido**
- **Costura em cima do CTA:** o `.cta::before` antigo do `style.css` (brilho do CTA azul, `inset:0`) anulava a costura. O bloco 13 do `premium.css` desliga o antigo e desenha a costura quando a seção de cima é de outro papel (também depois do `.rg` das páginas de região).
- **Índice "Nesta página" no computador:** a partir de **1280 px** o `.toc` vira a folha *sticky* na coluna da esquerda (200 px), e o texto das seções de `.rg__main` anda 240 px para a direita; as seções continuam de ponta a ponta. Abaixo de 1280, a barra `.toc-m` (como antes). Entre 1024 e 1279 não há espaço para a coluna sem espremer as grades 7/5.
- **Condições sem caixa:** "Sinais comuns" e a outra coluna ficam entre filetes, com fio vertical e sem fundo nem sombra (9.7). Ritmo: a cada três condições, a 1ª abre com capitular e a 2ª com a introdução em itálico sob um fio titânio.
- **Goniômetro da capa:** no canto de baixo à direita, cortado pelas bordas e impresso por cima do braço (`mix-blend-mode:multiply`), nunca atrás da cabeça.
- **/esporte/:** corte mais fechado do recorte (cabeça no terço de cima).
- **Passos da consulta:** fotos recortadas em 4:5 e servidas com `srcset` de 360 e 560 px (`coe-espera-*`, `dr-mesa-*`, `dr-tela-*`, `coe-sala-1-4x5-*`); `dr-mesa` recortada para a cabeça subir ao terço de cima. `on-jardins-600` entrou no `srcset` da Fig. 4.
- **Unidades da home entre 1024 e 1199 px:** 2 colunas (nome e clínica em cima, fatos e botões embaixo), para o botão não quebrar em 3 linhas (fim do `inst.css`).
- **Textura:** fibra vergê 30% mais leve e mais fina (`tools/premium/gen-tex.mjs`, frequência vertical .38 → .5).
- **Prancha do "Onde dói":** *sticky* no computador quando cabe na tela (altura ≥ 820 px).
- **Agendar no celular:** a barra `#waBar` agora aparece ao carregar quando o botão de agendar da abertura está abaixo da dobra, e some quando ele entra na tela (`main.js`). Na capa conta o botão do seletor, não a linha das unidades.
- **Mapa do corpo a 320–380 px:** passe-partout menor e área de toque maior; os pontos têm 53 px.
- **Menu aberto:** o botão Menu/Fechar não pula de lugar no celular deitado nem no tablet.
- **Cabeçalho (desktop):** o Agendar escondido não sai mais do fluxo, então a navegação não anda (sem layout shift).
- **Revelação das fotos:** `.print.pm-rv{overflow:clip}`, sem rolagem lateral durante a animação.
- **Quebras:** "CRM-SP 81.621 · RQE 63344" nunca se separa (aberturas e menu); "(HSPM)" não deixa o "(" sozinho no fim da linha (o build junta o parêntese ao termo em `.termo__nw`).
- **Glossário:** `aria-expanded` e `aria-controls` nos botões, sincronizados com o popover.
- **CRM/RQE na abertura** de /consultorios/, /duvidas/, /privacidade/ e 404 (linha mono `.pg-hero__reg`).
- **Textos alternativos:** a sala de espera da COE tem um só alt nas 3 páginas; Fig. 3 e Fig. 4 da home ficam com `alt=""`, porque a legenda já descreve a foto.

**Descartado (com motivo)**
- *Tab sai do menu para "Pular para o conteúdo":* falso positivo. O `.skip` já fica `inert` com o menu aberto; o que a revisão leu foi o `body` (o foco sai do documento no fim do ciclo de Tab, e o texto do body começa por "Pular…").
- *Tamanho do `premium.css` (~49 KB) e CSS carregado em todas as páginas:* o nginx comprime com gzip; separar por página mudaria a arquitetura de um CSS só, sem ganho visível.
- *Alvos do glossário (`button.termo`) abaixo de 44 px:* são palavras dentro do texto corrido (exceção "inline" da WCAG 2.5.8), como na rodada anterior. Os `summary` das condições no computador não são clicáveis.

**Para o usuário decidir**
- ~~Foto `dr-exame` na abertura de /ombro/~~ resolvido em 07/12 (seção 15): /ombro/ abre com a prancha anatômica. A foto continua no capítulo "Cada exame" da home e em "História" de /dr-flavio-toledo/, onde a legenda fala de exames em geral; confirmar com o cliente se o corte de joelho na tela incomoda ali.
- O passo 3 ("Vê os exames na tela") usa um recorte da mesma cena do capítulo "Cada exame". Mantido porque é a única foto que mostra o que o passo diz; trocar quando houver outra.
- ~~Mesmo jaleco nas três aberturas~~ resolvido em 07/12 (seção 15). Continua valendo pedir ao cliente uma foto em contexto esportivo: entraria na abertura de /esporte/ no lugar da prancha da pista.
- `nginx.conf` (fora de `src/`): os `add_header` dentro dos `location` anulam os do `server`, então `X-Content-Type-Options` e `Referrer-Policy` não saem. Repetir os dois em cada `location` antes de publicar.
- /privacidade/ fala em "4 perguntas", mas o questionário tem 5 (texto aprovado, não alterado).

## 15. Conferência final de 07/12 (correção 2)
Itens da conferência final, cada um conferido no Chrome headless a 1440, 1280, 1100, 1024, 768 e 390 px.

- **/ombro/ sem o corte de joelho:** a abertura troca a foto `dr-exame` pela prancha anatômica com os ombros acesos (`data-bodymap-static="ombro"`), igual a /cotovelo/ e /tornozelo-e-pe/. A radiografia da prótese passa a ser **Fig. 2**.
- **Cada página com a sua abertura:**
  - capa da home: jaleco de braços cruzados (sem mudança);
  - /dr-flavio-toledo/: **faixa fotográfica** com o retrato de terno no consultório (`dr-retrato`), em cor natural, sem moldura, sangrando até a borda direita da tela (44% da largura, da linha do cabeçalho à linha de baixo da abertura) a partir de 1024 px; de ponta a ponta (4:3, 1:1 no celular) abaixo disso. Goniômetro gravado no canto de cima, sobre a parede clara, em `multiply`. Classes: `.pg-hero--band` na seção e `.pg-hero__band` na figura (`inst.css`, fim). Também responde ao item "menos drama na primeira dobra" sem cinza nem vinheta;
  - /esporte/: **prancha gravada da pista** (`.esp-plate`, `regiao.css`, fim): pista oval com seis raias (raia 1 por dentro) e a legenda com os seis esportes, cada um um link `?esporte=<slug>#esportes`. Com JS (`esporte-abas.js`, `[data-sport-go]`) o clique escolhe a aba e rola até "Cada esporte" sem recarregar; sem JS, o link recarrega com o parâmetro. "Fig. 1" na pista; a ON vira **Fig. 2**. Quando o cliente mandar foto em contexto esportivo, ela entra aqui.
- **Trilho "Como é a consulta" (home, computador):** antes, os 4 passos entravam juntos na faixa do meio e o 4 acendia primeiro. Agora, com os passos lado a lado, o azul anda 1 → 2 → 3 → 4 uma vez quando a lista aparece (ritmo de 520 ms) e volta ao 1; depois acompanha o passo sob o mouse ou com foco. Com movimento reduzido, fica no 1. Empilhados (tablet e celular), acende o primeiro passo dentro da faixa (`premium.js`).
- **/esporte/, "Cada esporte":** não havia animação no painel (a aba fica visível desde o carregamento, conferido de 30 ms a 3 s após a rolagem); o vazio era a metade direita da linha do título. A partir de 1024 px o cabeçalho da seção divide a largura em 5/7, como a lista e o painel embaixo, com a linha de apoio à direita atrás de um fio vertical.
- **Ficam para o usuário** (seção 14): headers do `nginx.conf` e "4 perguntas" em /privacidade/.
