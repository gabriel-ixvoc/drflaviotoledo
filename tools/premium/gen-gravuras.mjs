// Gera os partials de gravura (src/partials/eng-*.html) a partir de tools/premium-ref/gravura/gravuras.mjs.
// Uso: node tools/premium/gen-gravuras.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { gonio, simbolo } from '../premium-ref/gravura/gravuras.mjs';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const P = path.join(ROOT, 'src', 'partials');
const fix = (s) => s.replace(/\n/g, '').replace(/aria-hidden="true" focusable="false"/, 'aria-hidden="true" focusable="false"');

// goniômetro: capa da home e abertura do /dr-flavio-toledo/
fs.writeFileSync(path.join(P, 'eng-gonio.html'), fix(gonio({ cls: 'eng eng--gonio' })) + '\n');

// símbolo gravado com chamadas ESFERA / TAÇA / HASTE (prancha do ombro)
const sym = fix(simbolo({ cls: 'eng eng--sym', id: 'esym', dial: true, labels: true }));
const lab = sym.match(/data-lab="([^"]+)"/)[1].split(',');
const labx = sym.match(/data-labx="([^"]+)"/)[1];
const names = ['Esfera', 'Taça', 'Haste'];
const spans = names.map((n, i) => `<span class="eng-sym__lab" style="top:${lab[i]}%;left:${labx}%">${n}</span>`).join('');
fs.writeFileSync(path.join(P, 'eng-simbolo.html'), `<div class="eng-sym" aria-hidden="true">${sym}${spans}</div>\n`);

// símbolo gigante do rodapé (sem chamadas)
fs.writeFileSync(path.join(P, 'eng-simbolo-grande.html'), fix(simbolo({ cls: 'eng eng--sym-xl foot__mark', id: 'esymxl', dial: true, labels: false })) + '\n');

// pista de atletismo (capítulo de esporte)
fs.writeFileSync(path.join(P, 'eng-pista.html'), '<svg class="eng eng--pista" viewBox="0 0 1200 600" preserveAspectRatio="xMidYMid slice" aria-hidden="true" focusable="false"><g fill="none" stroke="currentColor"><path d="M300 60h600a240 240 0 0 1 0 480H300a240 240 0 0 1 0-480z"/><path d="M300 100h600a200 200 0 0 1 0 400H300a200 200 0 0 1 0-400z"/><path d="M300 140h600a160 160 0 0 1 0 320H300a160 160 0 0 1 0-320z"/><path d="M300 180h600a120 120 0 0 1 0 240H300a120 120 0 0 1 0-240z"/><path d="M300 220h600a80 80 0 0 1 0 160H300a80 80 0 0 1 0-160z"/><path d="M640 20v580" stroke-dasharray="2 10"/></g></svg>\n');
for (const f of fs.readdirSync(P).filter((f) => f.startsWith('eng-'))) console.log(f, fs.statSync(path.join(P, f)).size);
