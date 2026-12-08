// Gera as texturas do visual "Folha editorial" em src/static/assets/tex/ (spec: docs/visual-premium.md, seção 6).
// Uso: node tools/premium/gen-tex.mjs   — nada é baixado; tudo é feTurbulence em SVG (ladrilho de 420 px).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const OUT = path.join(ROOT, 'src', 'static', 'assets', 'tex');
fs.mkdirSync(OUT, { recursive: true });

const CLARO = [0.06, 0.14, 0.21];
const ESCURO = [0.55, 0.70, 0.84];
// camadas: [alfa, deslocamento] de grão, fibra vergê e nuvem (fibra mais fina e 30% mais leve após a revisão de 07/12)
const BASE = { g: [0.15, -0.062], f: [0.06, -0.028], c: [0.04, -0.016] };
const DARK = { g: [0.20, -0.082], f: [0.05, -0.024], c: [0.055, -0.022] };
const TEX = {
  papel: { bg: '#F4F2EC', ink: CLARO, a: BASE },
  prancha: { bg: '#EEEBE3', ink: CLARO, a: { ...BASE, f: [0.065, -0.028] } },
  nevoa: { bg: '#E6ECEF', ink: CLARO, a: { ...BASE, c: [0.05, -0.016] } },
  tinta: { bg: '#0F2436', ink: ESCURO, a: DARK },
  fundo: { bg: '#0B1B2A', ink: ESCURO, a: DARK },
};
const m = ([r, g, b], [al, off]) => `0 0 0 0 ${r} 0 0 0 0 ${g} 0 0 0 0 ${b} 0 0 0 ${al} ${off}`.replace(/(^| )0\./g, '$1.').replace(/-0\./g, '-.');
for (const [name, t] of Object.entries(TEX)) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="420" height="420" viewBox="0 0 420 420"><filter id="n" x="0" y="0" width="100%" height="100%">`
    + `<feTurbulence type="fractalNoise" baseFrequency=".85" numOctaves="2" seed="5" stitchTiles="stitch" result="g"/><feColorMatrix in="g" type="matrix" values="${m(t.ink, t.a.g)}" result="G"/>`
    + `<feTurbulence type="fractalNoise" baseFrequency=".0048 .5" numOctaves="2" seed="9" stitchTiles="stitch" result="l"/><feColorMatrix in="l" type="matrix" values="${m(t.ink, t.a.f)}" result="L"/>`
    + `<feTurbulence type="fractalNoise" baseFrequency=".011" numOctaves="3" seed="2" stitchTiles="stitch" result="c"/><feColorMatrix in="c" type="matrix" values="${m(t.ink, t.a.c)}" result="C"/>`
    + `<feMerge><feMergeNode in="C"/><feMergeNode in="L"/><feMergeNode in="G"/></feMerge></filter>`
    + `<rect width="420" height="420" fill="${t.bg}"/><rect width="420" height="420" filter="url(#n)"/></svg>`;
  fs.writeFileSync(path.join(OUT, name + '.svg'), svg);
  console.log(name + '.svg', svg.length, 'bytes');
}
