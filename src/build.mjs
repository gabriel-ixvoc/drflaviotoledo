// Gera o site em ../public a partir de src/pages, src/partials e src/static.
// Uso: node src/build.mjs
// Sintaxe nas páginas e partials:
//   <!--meta {"title":"…","description":"…","path":"/ombro/","current":"ombro"} -->  (primeira linha da página)
//   {{include:nome}}            insere src/partials/nome.html (aninhável)
//   {{wa:unidade|texto}}        link do WhatsApp da unidade (alphaville, jardins, vila) com a mensagem
//   {{page:chave}}              valor do meta da página (title, description, path…)
//   {{site:chave}}              valor de SITE abaixo
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SRC = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.join(SRC, '..', 'public');

export const SITE = {
  // ANTES DE PUBLICAR: trocar pelo domínio final (ver README)
  domain: 'https://DOMINIO',
  name: 'Dr. Flávio Toledo',
  crm: 'CRM-SP 81.621',
  rqe: 'RQE 63344',
  doctoralia: 'https://www.doctoralia.com.br/flavio-toledo/ortopedista-traumatologista/sao-paulo',
  year: '2026',
};
const PHONES = { alphaville: '5511994654185', jardins: '5511994654185', vila: '5511984842230' };
const UNIT_TXT = { alphaville: 'em Alphaville', jardins: 'nos Jardins', vila: 'na Vila Clementino' };

const read = (f) => fs.readFileSync(f, 'utf8');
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
    .replace(/\{\{page:(\w+)\}\}/g, (_, k) => page[k] ?? '')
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
  page.content = render(raw.slice(m[0].length), page);
  const html = render(partials.layout, page);
  const left = html.match(/\{\{[^}]*\}\}/g);
  if (left) throw new Error(f + ': marcadores não resolvidos ' + left.join(' '));
  const out = page.path === '/404' ? path.join(OUT, '404.html') : path.join(OUT, page.path, 'index.html');
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, html);
  if (!page.noindex) sitemap.push(page.canonical);
}
fs.writeFileSync(path.join(OUT, 'sitemap.xml'), '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' + sitemap.sort().map((u) => `  <url><loc>${u}</loc></url>`).join('\n') + '\n</urlset>\n');
console.log('ok:', pages.length, 'páginas em', OUT);
