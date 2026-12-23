// Gera o site em ../public a partir de src/pages, src/partials e src/static.
// Uso: node src/build.mjs
// Sintaxe nas páginas e partials:
//   <!--meta {"title":"…","description":"…","path":"/ombro/","current":"ombro"} -->  (primeira linha da página)
//   {{include:nome}}            insere src/partials/nome.html (aninhável)
//   {{wa:unidade|texto}}        link do WhatsApp da unidade (alphaville, jardins, vila) com a mensagem
//   {{page:chave}}              valor do meta da página (title, description, path…); vazio se faltar
//   {{page:chave|padrão}}       idem, com valor padrão quando a página não define a chave
//   {{termo:id}}                termo do glossário (src/glossario.json) com a definição em popover
//   {{termo:id|rótulo}}         idem, mostrando "rótulo" no texto no lugar do nome do termo.
//                               Gera <button class="termo" popovertarget> + <span class="termo__def" popover>;
//                               sem suporte a popover, a definição aparece entre parênteses. Falha se o id não existir.
//                               "({{termo:x}}" junta o "(" e o botão em <span class="termo__nw"> (sem quebra).
//   {{glossario:id1,id2,…}}     lista <dl class="pal"> com os verbetes do glossário (fonte única; /duvidas/ usa)
//   {{site:chave}}              valor de SITE abaixo
//   {{v:arquivo}}               versão (mtime) de src/static/arquivo, para quebrar cache (?v=)
//   {{current:chave}}           ' aria-current="page"' quando a meta "current" da página é a chave
// Meta "css":["knee3d"]: cada nome vira <link rel="stylesheet" href="/assets/css/nome.css?v=…"> no marcador
//   {{page:headCss|}} do layout (depois de premium.css e completo.css). O build falha se o arquivo não existir.
// Variável de ambiente BUILD_OUT=pasta: gera em outra pasta no lugar de public/ (testes em paralelo).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SRC = path.dirname(fileURLToPath(import.meta.url));
// BUILD_OUT=pasta gera em outra pasta (para testes em paralelo sem mexer em public/)
const OUT = process.env.BUILD_OUT ? path.resolve(process.env.BUILD_OUT) : path.join(SRC, '..', 'public');

export const SITE = {
  // domínio provisório (o site já está no ar nele); quando vier o definitivo, troca-se aqui e no robots.txt (ver README)
  domain: 'https://drflavio.ixvoc.com.br',
  name: 'Dr. Flávio Toledo',
  crm: 'CRM-SP 81.621',
  rqe: 'RQE 63344',
  doctoralia: 'https://www.doctoralia.com.br/flavio-toledo/ortopedista-traumatologista/sao-paulo',
  year: '2026',
};
const PHONES = { alphaville: '5511994654185', jardins: '5511994654185', vila: '5511984842230' };
const UNIT_TXT = { alphaville: 'em Alphaville', jardins: 'nos Jardins', vila: 'na Vila Clementino' };

const read = (f) => fs.readFileSync(f, 'utf8');
const GLOSS = JSON.parse(read(path.join(SRC, 'glossario.json')));
const esc = (t) => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
function termo(id, label, page, pre) {
  const g = GLOSS[id];
  if (!g) throw new Error('termo ausente no glossário: ' + id + ' (' + page.path + ')');
  page._termo = (page._termo || 0) + 1;
  const pid = 't-' + id + '-' + page._termo;
  const btn = '<button type="button" class="termo" popovertarget="' + pid + '">' + (label && label.trim() ? label.trim() : esc(g.t)) + '</button>';
  // "(" colado ao termo: os dois numa caixa sem quebra, para o parêntese não ficar sozinho no fim da linha
  return (pre ? '<span class="termo__nw">' + pre + btn + '</span>' : btn) +
    '<span class="termo__par" aria-hidden="true"> (</span><span class="termo__def" id="' + pid + '" popover role="note"><b>' + esc(g.t) + '</b> ' + esc(g.d) + '</span><span class="termo__par" aria-hidden="true">)</span>';
}
function glossario(lista, page) {
  const itens = lista.split(',').map((id) => id.trim()).filter(Boolean).map((id) => {
    const g = GLOSS[id];
    if (!g) throw new Error('termo ausente no glossário: ' + id + ' (' + page.path + ')');
    return '      <div id="p-' + id + '"><dt>' + esc(g.t) + '</dt><dd>' + esc(g.d) + '</dd></div>';
  });
  return '<dl class="pal">\n' + itens.join('\n') + '\n    </dl>';
}
const partials = {};
for (const f of fs.readdirSync(path.join(SRC, 'partials'))) if (f.endsWith('.html')) partials[f.slice(0, -5)] = read(path.join(SRC, 'partials', f));

// versão dos arquivos estáticos para quebrar cache
const ver = (rel) => { try { return fs.statSync(path.join(SRC, 'static', rel)).mtimeMs.toString(36).slice(-6); } catch { return '1'; } };

function waLink(unit, text) {
  const base = text && text.trim() ? text.trim() : 'Olá! Gostaria de agendar uma consulta com o Dr. Flávio Toledo ' + UNIT_TXT[unit] + '.';
  return 'https://wa.me/' + PHONES[unit] + '?text=' + encodeURIComponent(base);
}

function render(tpl, page, depth = 0) {
  if (depth > 12) throw new Error('include recursivo');
  return tpl
    .replace(/\{\{include:([\w-]+)\}\}/g, (_, n) => { if (!(n in partials)) throw new Error('partial ausente: ' + n); return render(partials[n], page, depth + 1); })
    .replace(/\{\{wa:(\w+)\|([^}]*)\}\}/g, (_, u, t) => waLink(u, t).replace(/&/g, '&amp;'))
    .replace(/\{\{glossario:([\w,\s-]+)\}\}/g, (_, l) => glossario(l, page))
    .replace(/\(\{\{termo:([\w-]+)(?:\|([^}]*))?\}\}/g, (_, id, l) => termo(id, l, page, '('))
    .replace(/\{\{termo:([\w-]+)(?:\|([^}]*))?\}\}/g, (_, id, l) => termo(id, l, page))
    .replace(/\{\{page:(\w+)(?:\|([^}]*))?\}\}/g, (_, k, d) => page[k] ?? d ?? '')
    .replace(/\{\{site:(\w+)\}\}/g, (_, k) => SITE[k] ?? '')
    .replace(/\{\{v:([^}]+)\}\}/g, (_, rel) => ver(rel))
    .replace(/\{\{current:(\w[\w-]*)\}\}/g, (_, k) => (page.current === k ? ' aria-current="page"' : ''));
}

function copyDir(a, b) {
  fs.mkdirSync(b, { recursive: true });
  for (const e of fs.readdirSync(a, { withFileTypes: true })) {
    const s = path.join(a, e.name), d = path.join(b, e.name);
    e.isDirectory() ? copyDir(s, d) : fs.copyFileSync(s, d);
  }
}

fs.rmSync(OUT, { recursive: true, force: true });
copyDir(path.join(SRC, 'static'), OUT);

const pages = [];
(function walk(dir) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const f = path.join(dir, e.name);
    if (e.isDirectory()) walk(f); else if (e.name.endsWith('.html')) pages.push(f);
  }
})(path.join(SRC, 'pages'));

const sitemap = [];
for (const f of pages) {
  const raw = read(f);
  const m = raw.match(/^<!--meta\s+([\s\S]*?)-->\s*/);
  if (!m) throw new Error('página sem meta: ' + f);
  const page = JSON.parse(m[1]);
  page.canonical = SITE.domain + page.path;
  if (page.css != null) {
    if (!Array.isArray(page.css)) throw new Error(f + ': meta "css" precisa ser uma lista de nomes, como ["knee3d"]');
    page.headCss = page.css.map((n) => {
      const rel = 'assets/css/' + n + '.css';
      if (!/^[\w-]+$/.test(n) || !fs.existsSync(path.join(SRC, 'static', rel))) throw new Error(f + ': meta "css" pede ' + rel + ', que não existe em src/static/');
      return '<link rel="stylesheet" href="/' + rel + '?v=' + ver(rel) + '">';
    }).join('\n');
  }
  page.content = render(raw.slice(m[0].length), page);
  // comentários HTML (notas internas, <!-- PENDENTE … -->) ficam só no fonte: nunca saem no site publicado
  let html = render(partials.layout, page).replace(/<!--(?!\[if)[\s\S]*?-->[ \t]*(\r?\n)?/g, '');
  // abertura com botão de agendar: o "Agendar" do cabeçalho já sai escondido (o main.js mostra quando a abertura sai),
  // para nunca haver dois "Agendar" na tela nem no instante do carregamento
  // (a 404 conta como abertura: o botão dela fica no alto da página, como o de uma capa)
  const heroSec = page.content.match(/<section class="(?:(?:pg-)?hero|e404)[\s"][\s\S]*?<\/section>/);
  if (heroSec && /\sdata-book[\s>=]/.test(heroSec[0])) html = html.replace('class="btn btn--sm hdr__cta"', 'class="btn btn--sm hdr__cta is-hidden"');
  // página fora do índice (404): noindex, sem canonical e sem og:url (o noindex do meta também a tira do sitemap)
  if (page.noindex) html = html.replace(/<link rel="canonical"[^>]*>/, '<meta name="robots" content="noindex">').replace(/<meta property="og:url"[^>]*>\r?\n?/, '');
  const left = html.match(/\{\{[^}]*\}\}/g);
  if (left) throw new Error(f + ': marcadores não resolvidos ' + left.join(' '));
  const out = page.path === '/404' ? path.join(OUT, '404.html') : path.join(OUT, page.path, 'index.html');
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, html);
  if (!page.noindex) sitemap.push(page.canonical);
}
fs.writeFileSync(path.join(OUT, 'sitemap.xml'), '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' + sitemap.sort().map((u) => `  <url><loc>${u}</loc></url>`).join('\n') + '\n</urlset>\n');
// piso de 15 px: nenhum tamanho de letra abaixo de 15 px, exceto no logotipo (.brand__desc).
// Confere font-size, o atalho font: e as variáveis --fs-*, inclusive dentro de clamp(), min() e max(),
// com rem e em convertidos a 16 px, em todos os CSS da saída e nos atributos style= do HTML gerado.
const erros = [];
const PISO = 15;
const NUM = /(-?\d*\.?\d+)(px|rem|em)\b/g;
const toPx = (m) => (m[2] === 'px' ? +m[1] : +m[1] * 16);
function pequenos(prop, valor) {
  let v = valor;
  // no atalho font: só conta o tamanho (o 1º valor com unidade; a altura de linha vem depois da "/")
  if (prop === 'font') { const m = v.match(/(-?\d*\.?\d+)(px|rem|em)\b/); v = m ? m[0] : ''; }
  const todos = [...v.matchAll(NUM)];
  // max(a, b): a letra nunca fica menor que o maior valor fixo
  if (/^\s*max\(/.test(v) && todos.length && Math.max(...todos.map(toPx)) >= PISO) return [];
  return todos.filter((m) => toPx(m) < PISO).map((m) => m[0] + (m[2] === 'px' ? '' : ' (' + toPx(m) + 'px)'));
}
const DECL = /(?:^|[;{\s])(font-size|font|--fs-[\w-]+)\s*:\s*([^;}]+)/g;
for (const css of fs.readdirSync(path.join(OUT, 'assets', 'css')).filter((n) => n.endsWith('.css'))) {
  const txt = read(path.join(OUT, 'assets', 'css', css)).replace(/\/\*[\s\S]*?\*\//g, (c) => c.replace(/[^\n]/g, ' '));
  for (const m of txt.matchAll(DECL)) {
    const ruins = pequenos(m[1], m[2]);
    if (!ruins.length) continue;
    const open = txt.lastIndexOf('{', m.index + 1);
    const sel = txt.slice(Math.max(txt.lastIndexOf('}', open), txt.lastIndexOf('{', open - 1), txt.lastIndexOf(';', open)) + 1, open).trim();
    if (sel.split(',').every((x) => /\.brand__desc$/.test(x.trim()))) continue;
    erros.push(css + ':' + txt.slice(0, m.index).split('\n').length + ' ' + m[1] + ' ' + ruins.join(', ') + ' em "' + sel + '" (piso: 15px)');
  }
}
(function walkHtml(dir) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) { walkHtml(p); continue; }
    if (!e.name.endsWith('.html')) continue;
    for (const st of read(p).matchAll(/style="([^"]*)"/g)) {
      for (const m of (';' + st[1]).matchAll(DECL)) {
        const ruins = pequenos(m[1], m[2]);
        if (ruins.length) erros.push(path.relative(OUT, p) + ': style="' + st[1] + '" ' + ruins.join(', ') + ' (piso: 15px)');
      }
    }
  }
})(OUT);
if (erros.length) { console.error('ERRO de tipografia (piso de 15 px):\n  ' + erros.join('\n  ')); process.exit(1); }
console.log('ok:', pages.length, 'páginas em', OUT);
