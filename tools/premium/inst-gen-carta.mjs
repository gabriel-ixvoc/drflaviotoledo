// Gera as gravuras da "carta" atrás do botão do mapa em /consultorios/ (curvas de nível, ruas e rosa dos ventos).
// node tools/premium/inst-gen-carta.mjs  ->  src/static/assets/tex/inst-carta.svg e inst-rosa.svg
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
const out = path.join(path.dirname(fileURLToPath(import.meta.url)), '../../src/static/assets/tex');
const f = (n) => Math.round(n);
const W = 800, H = 400;
// colinas: curvas de nível deformadas (a deformação é a mesma em todos os níveis, então não se cruzam)
const hills = [
  { x: 190, y: 210, n: 8, step: 19, a: [0.10, 0.06], ph: [0.7, 2.1] },
  { x: 610, y: 250, n: 7, step: 21, a: [0.08, 0.07], ph: [2.4, 0.3] },
  { x: 440, y: -30, n: 6, step: 24, a: [0.09, 0.05], ph: [1.2, 4.0] },
];
let p = '';
for (const h of hills) for (let k = 1; k <= h.n; k++) {
  const r0 = k * h.step; let d = '';
  for (let i = 0; i <= 60; i++) {
    const t = (i / 60) * Math.PI * 2;
    const r = r0 * (1 + h.a[0] * Math.sin(3 * t + h.ph[0]) + h.a[1] * Math.sin(5 * t + h.ph[1]) + 0.03 * Math.sin(7 * t + k * 0.4));
    d += (i ? 'L' : 'M') + f(h.x + r * Math.cos(t) * 1.25) + ' ' + f(h.y + r * Math.sin(t) * 0.8);
  }
  p += `<path d="${d}Z" stroke-width="${k % 4 === 0 ? 0.9 : 0.5}" stroke-opacity="${k % 4 === 0 ? 0.55 : 0.32}"/>`;
}
// ruas: linhas duplas suaves
const roads = ['M-20 330C160 300 260 330 400 280S640 150 820 120', 'M300 -20C330 90 300 200 360 300S420 380 430 420'];
for (const d of roads) p += `<path d="${d}" stroke-width="7" stroke-opacity=".42"/><path d="${d}" stroke-width="5" stroke="#F4F2EC" stroke-opacity="1"/>`;
const carta = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid slice"><g fill="none" stroke="#5E6A73" stroke-linecap="round" stroke-linejoin="round">${p}</g></svg>`;
writeFileSync(path.join(out, 'inst-carta.svg'), carta);
// rosa dos ventos em linha fina
let rz = '<circle cx="60" cy="60" r="44" stroke-width=".9"/><circle cx="60" cy="60" r="40" stroke-width=".5"/>';
for (let i = 0; i < 72; i++) { const t = (i / 72) * Math.PI * 2, r1 = 40, r2 = i % 9 === 0 ? 34 : 37.5; rz += `<path d="M${f(60 + r1 * Math.sin(t))} ${f(60 - r1 * Math.cos(t))}L${f(60 + r2 * Math.sin(t))} ${f(60 - r2 * Math.cos(t))}" stroke-width=".5"/>`; }
const star = (R, r, rot) => { let d = ''; for (let i = 0; i < 8; i++) { const t = rot + (i / 8) * Math.PI * 2, rr = i % 2 ? r : R; d += (i ? 'L' : 'M') + f(60 + rr * Math.sin(t)) + ' ' + f(60 - rr * Math.cos(t)); } return d + 'Z'; };
rz += `<path d="${star(24, 5, Math.PI / 4)}" stroke-width=".6"/><path d="${star(33, 6, 0)}" stroke-width=".9"/><path d="M60 27L60 93M27 60L93 60" stroke-width=".5"/>`;
rz += '<text x="60" y="13" font-family="Spectral,Georgia,serif" font-style="italic" font-size="13" text-anchor="middle" fill="#5E6A73" stroke="none">N</text>';
const rosa = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120"><g fill="none" stroke="#5E6A73" stroke-linejoin="round">${rz}</g></svg>`;
writeFileSync(path.join(out, 'inst-rosa.svg'), rosa);
console.log('carta', carta.length, 'rosa', rosa.length);
