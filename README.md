# Site do Dr. Flávio Toledo (versão de dezembro de 2026)

Site estático com várias páginas, gerado por um script Node e servido por nginx no Easypanel. Direção escolhida pelo cliente em 02/12/2026: "padrão premium de médico" (azul-marinho, branco e fotos reais do médico), no nível de acabamento dos sites do Instituto Pastore, do Dr. Gabriel Mendia, do Dr. Pedro Sarzi e da Bio Health. Sem 3D por enquanto: o 3D entra quando o site da COE for refeito.

Versões anteriores, guardadas em `../_arquivo/`:
- a V2 minimalista "Sem pressa" (rejeitada);
- a V1 refinada (julgada "muito simples").

## Páginas
| Endereço | Conteúdo |
|---|---|
| `/` | Capa com a foto do Dr. e a escolha do consultório, "Onde dói?" com mapa do corpo e 4 perguntas, o ombro, o médico, como é a consulta, esporte, avaliações, consultórios, dúvidas |
| `/ombro/` | 6 condições, tratamentos, prótese reversa e dúvidas |
| `/cotovelo/` | 4 condições e tratamentos |
| `/tornozelo-e-pe/` | 5 condições e tratamentos |
| `/esporte/` | Esportes, avaliação preventiva e trabalho em equipe |
| `/dr-flavio-toledo/` | História, formação completa, certificado AAOS e onde atende |
| `/consultorios/` | Os 3 consultórios, com fotos, mapa sob demanda e Doctoralia |
| `/duvidas/` | Dúvidas frequentes |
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
- **Domínio:** trocar `https://DOMINIO` em `SITE.domain` (`src/build.mjs`) e em `src/static/robots.txt`, e gerar o site de novo.
- **RQE 63344:** confirmar com o Dr. Flávio. Aparece em toda página.
- **Fatos para o médico conferir:** a cronologia (FMABC 1989–1994, HSPM, Hospital Adventista desde 2007, acupuntura 2002–2004, SBCOC), os convênios (Gravi: Bradesco e Mediservice; Jardins a confirmar) e a consulta de cerca de 1 hora em Alphaville.
- **Textos educativos:** as condições do ombro, do cotovelo e do tornozelo pedem revisão médica antes de publicar.
- **Depoimentos:** são trechos reais do Doctoralia, com a grafia revisada. Pedir autorização por escrito.
- **Fotos:** as da COE são do site da clínica. Confirmar o uso e, se possível, fazer um ensaio novo, inclusive na Gravi, que hoje não tem foto.
