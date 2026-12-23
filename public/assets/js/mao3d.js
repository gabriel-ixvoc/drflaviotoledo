/* Mão 3D do site do Dr. Flávio Toledo: pele azul-noite, luz azul clara e filete de titânio. Anatomia esquemática.
   Contrato de módulos: export default async function init(el), montado pelo main.js perto da tela.
   O HTML (src/partials/mao3d-modulo.html) já traz o conteúdo: a gravura 2D (img/mao3d/mao-fallback.svg), a ficha,
   a lista das seis condições (links para as fichas estáticas) e as fichas estáticas (.m3d-todas), que são a
   alternativa sem JS ou sem WebGL. Montado, a lista vira botões de seleção (aria-pressed), a ficha (aria-live)
   mostra o lugar, o nome e o texto (rodada site-enxuto: sem tratamentos e sem WhatsApp na ficha), e o palco (.m3d-cena, foco pelo Tab) gira com as setas;
   Esc volta à pele. Three.js r170 local (assets/vendor/three-r170/, com MarchingCubes, BufferGeometryUtils e
   OrbitControls em three-addons/). A parte "por dentro" fica em mao3d-dentro.js (import relativo, mesma pasta).
   Movimento reduzido (window.COE.reduceMotion(), o shim do main.js, ou prefers-reduced-motion): sem balanço, sem pulso, transições instantâneas.
   ?debug na URL mostra FPS e triângulos. Ilustração esquemática, fora de escala. */

const VENDOR = new URL('../vendor/three-r170/', import.meta.url).href;
let THREE, MarchingCubes, mergeVertices, mergeGeometries, OrbitControls, TEXTOS_DENTRO;
const MIRROR = -1;
const ORDEM = ['tunel-do-carpo', 'de-quervain', 'rizartrose', 'dedo-em-gatilho', 'dupuytren', 'cisto-sinovial'];

/* ---------- Conteúdo (CFM: texto educativo, sem promessa de resultado). Igual às fichas estáticas do partial. ---------- */
const CONDICOES = {
  'tunel-do-carpo': { n: 1, nome: 'Túnel do carpo', onde: 'Punho, lado da palma',
    texto: 'O nervo mediano passa por um canal estreito no punho. Quando fica apertado, a mão pode formigar, principalmente à noite.' },
  'de-quervain': { n: 2, nome: 'De Quervain', onde: 'Punho, lado do polegar',
    texto: 'A bainha de dois tendões do polegar inflama e engrossa na lateral do punho. Costuma doer ao segurar, torcer ou pegar um bebê no colo.' },
  'rizartrose': { n: 3, nome: 'Rizartrose', onde: 'Base do polegar',
    texto: 'Desgaste da articulação na base do polegar. A dor aparece ao fazer pinça, abrir potes ou girar uma chave.' },
  'dedo-em-gatilho': { n: 4, nome: 'Dedo em gatilho', onde: 'Base do dedo, na palma',
    texto: 'O tendão que dobra o dedo engrossa e prende na entrada da polia, um anel na base do dedo. O dedo trava ou estala ao abrir.' },
  'dupuytren': { n: 5, nome: 'Dupuytren', onde: 'Palma, rumo ao anelar',
    texto: 'Um espessamento do tecido da palma forma nódulos e cordões que, com o tempo, podem puxar o dedo para dentro.' },
  'cisto-sinovial': { n: 6, nome: 'Cisto sinovial', onde: 'Dorso do punho',
    texto: 'Um caroço com líquido, mais comum no dorso do punho. Nem todo cisto precisa de tratamento; muitas vezes é só acompanhado.' },
};
/* ponto aproximado (canônico) e direção para fora; o JS projeta o ponto na superfície */
const REGIOES = [
  { slug: 'tunel-do-carpo', p: [0.02, 0.05, 0.10], n: [0, 0, 1], r: 0.17 },
  { slug: 'de-quervain', p: [0.27, -0.10, 0.10], n: [0.6, 0.0, 0.8], r: 0.13 },
  { slug: 'rizartrose', p: [0.30, 0.20, 0.06], n: [0.6, -0.1, 0.8], r: 0.12 },
  { slug: 'dedo-em-gatilho', p: [0.09, 0.95, 0.06], n: [0, -0.1, 1], r: 0.10 },
  { slug: 'dupuytren', p: [-0.18, 0.70, 0.08], n: [0, 0, 1], r: 0.15 },
  { slug: 'cisto-sinovial', p: [0.04, 0.06, -0.10], n: [0, 0, -1], r: 0.14 },
];


/* ---------- SDF ---------- */
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
function smin(a, b, k) { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * 0.25; }

function cone(a, b, r1, r2) {   // cone arredondado (Inigo Quilez), pré-calculado
  const bx = b[0] - a[0], by = b[1] - a[1], bz = b[2] - a[2];
  const l2 = bx * bx + by * by + bz * bz, rr = r1 - r2, a2 = l2 - rr * rr;
  return { ax: a[0], ay: a[1], az: a[2], bx, by, bz, l2, rr, a2, il2: 1 / l2, r1, r2,
    lo: [Math.min(a[0] - r1, b[0] - r2), Math.min(a[1] - r1, b[1] - r2), Math.min(a[2] - r1, b[2] - r2)],
    hi: [Math.max(a[0] + r1, b[0] + r2), Math.max(a[1] + r1, b[1] + r2), Math.max(a[2] + r1, b[2] + r2)] };
}
function sdCone(c, px, py, pz) {
  const pax = px - c.ax, pay = py - c.ay, paz = pz - c.az;
  const y = pax * c.bx + pay * c.by + paz * c.bz, z = y - c.l2;
  const qx = pax * c.l2 - c.bx * y, qy = pay * c.l2 - c.by * y, qz = paz * c.l2 - c.bz * y;
  const x2 = qx * qx + qy * qy + qz * qz, y2 = y * y * c.l2, z2 = z * z * c.l2;
  const k = Math.sign(c.rr) * c.rr * c.rr * x2;
  if (Math.sign(z) * c.a2 * z2 > k) return Math.sqrt(x2 + z2) * c.il2 - c.r2;
  if (Math.sign(y) * c.a2 * y2 < k) return Math.sqrt(x2 + y2) * c.il2 - c.r1;
  return (Math.sqrt(x2 * c.a2 * c.il2) + y * c.rr) * c.il2 - c.r1;
}
function sdElip(px, py, pz, cx, cy, cz, rx, ry, rz) {
  const x = (px - cx) / rx, y = (py - cy) / ry, z = (pz - cz) / rz;
  const k0 = Math.sqrt(x * x + y * y + z * z);
  const x1 = x / rx, y1 = y / ry, z1 = z / rz, k1 = Math.sqrt(x1 * x1 + y1 * y1 + z1 * z1);
  return k0 * (k0 - 1) / Math.max(k1, 1e-6);
}
function sdRBox(px, py, pz, hx, hy, hz, r) {
  const qx = Math.abs(px) - hx, qy = Math.abs(py) - hy, qz = Math.abs(pz) - hz;
  const mx = Math.max(qx, 0), my = Math.max(qy, 0), mz = Math.max(qz, 0);
  return Math.sqrt(mx * mx + my * my + mz * mz) + Math.min(Math.max(qx, Math.max(qy, qz)), 0) - r;
}

/* dedos: base (MCP), abertura (rad, + para o polegar), comprimentos das falanges, flexão em graus, raios */
const DEDOS = [
  { id: 2, b: [0.285, 0.97, 0.0], s: 0.10, L: [0.43, 0.26, 0.21], f: [9, 14, 10], r: [0.088, 0.081, 0.074, 0.064] },
  { id: 3, b: [0.090, 1.01, 0.0], s: 0.025, L: [0.47, 0.30, 0.23], f: [8, 13, 9], r: [0.092, 0.085, 0.077, 0.067] },
  { id: 4, b: [-0.115, 0.97, 0.0], s: -0.06, L: [0.44, 0.28, 0.22], f: [10, 15, 10], r: [0.087, 0.080, 0.072, 0.063] },
  { id: 5, b: [-0.300, 0.87, -0.01], s: -0.15, L: [0.34, 0.21, 0.185], f: [12, 16, 10], r: [0.077, 0.070, 0.063, 0.056] },
];
const rad = d => d * Math.PI / 180;
function articula(d) {
  const pts = [d.b.slice()], dirs = [];
  let th = 0;
  for (let k = 0; k < 3; k++) {
    th += rad(d.f[k]);
    const dir = [Math.sin(d.s) * Math.cos(th), Math.cos(d.s) * Math.cos(th), Math.sin(th)];
    const p = pts[k];
    pts.push([p[0] + dir[0] * d.L[k], p[1] + dir[1] * d.L[k], p[2] + dir[2] * d.L[k]]);
    dirs.push(dir);
  }
  return { pts, dirs };
}
DEDOS.forEach(d => {
  const a = articula(d); d.pts = a.pts; d.dirs = a.dirs;
  // a primeira peça começa dentro da palma (cabeça do metacarpo)
  const b0 = [d.b[0] - d.dirs[0][0] * 0.10, d.b[1] - d.dirs[0][1] * 0.10, d.b[2] - 0.015];
  d.cones = [cone(b0, d.pts[1], d.r[0], d.r[1]), cone(d.pts[1], d.pts[2], d.r[1], d.r[2]), cone(d.pts[2], d.pts[3], d.r[2], d.r[3])];
  d.noz = [d.b[0], d.b[1] - 0.02, -0.055];
});
const POLEGAR = { pts: [[0.24, 0.10, 0.0], [0.49, 0.40, 0.13], [0.625, 0.615, 0.205], [0.715, 0.795, 0.245]], r: [0.115, 0.098, 0.088, 0.079, 0.066] };
POLEGAR.cones = [cone(POLEGAR.pts[0], POLEGAR.pts[1], POLEGAR.r[0], POLEGAR.r[1]), cone(POLEGAR.pts[1], POLEGAR.pts[2], POLEGAR.r[1], POLEGAR.r[2]), cone(POLEGAR.pts[2], POLEGAR.pts[3], POLEGAR.r[3], POLEGAR.r[4])];
const ANTEBRACO = cone([0, -0.02, -0.01], [0, -0.95, -0.03], 0.30, 0.33);

/* Braço até o cotovelo (só nos renders estáticos; o hub usa a mão com o antebraço curto).
   Canônico: antebraço em supinação (palma +z, rádio/polegar +x), cotovelo em y = EY. O braço sai do cotovelo na direção s,
   que gira de -y (estendido) para +z (o anterior do antebraço) com a flexão. Epicôndilo medial em -x, lateral em +x,
   olécrano atrás (-z). */
let BRACO = null;
const EY = -2.7;
function configuraBraco(flexGraus) {
  if (flexGraus == null) { BRACO = null; return null; }
  const f = flexGraus * Math.PI / 180, s = [0, -Math.cos(f), Math.sin(f)], a = [0, Math.sin(f), Math.cos(f)];
  const E = [0, EY - 0.03, -0.03];
  BRACO = { flex: flexGraus, E, s, a,
    ante: cone([0, -0.02, -0.01], [0, EY + 0.18, -0.02], 0.30, 0.40),
    umero: cone(E, [E[0] + s[0] * 1.9, E[1] + s[1] * 1.9, E[2] + s[2] * 1.9], 0.36, 0.42) };
  return BRACO;
}
/* elipsoide orientado no referencial do braço (eixo x, s e a) */
function sdElipBraco(x, y, z, c, ex, es, ea) {
  const dx = x - c[0], dy = y - c[1], dz = z - c[2], B = BRACO;
  const u = dy * B.s[1] + dz * B.s[2], v = dy * B.a[1] + dz * B.a[2];
  return sdElip(dx, u, v, 0, 0, 0, ex, es, ea);
}
function sdBraco(x, y, z) {
  const B = BRACO;
  // antebraço: achatado no punho, mais redondo e cheio no terço proximal (massas flexora e extensora)
  const zs = 0.58 + 0.22 * smooth(-0.3, -2.0, y);
  let d = sdCone(B.ante, x, y, z / zs) * zs;
  d = smin(d, sdElip(x, y, z, -0.13, EY + 0.85, 0.09, 0.27, 0.85, 0.25), 0.2);     // flexores e pronador (medial, anterior)
  d = smin(d, sdElip(x, y, z, 0.19, EY + 0.8, 0.01, 0.26, 0.9, 0.26), 0.2);    // braquiorradial e extensores (lateral)
  d = smin(d, sdElip(x, y, z, 0.03, EY + 0.6, -0.12, 0.25, 0.7, 0.18), 0.18);    // dorso do antebraço
  // cotovelo: côndilos do úmero, epicôndilos e olécrano
  d = smin(d, sdElip(x, y, z, 0, EY, -0.03, 0.36, 0.2, 0.25), 0.12);
  d = smin(d, sdElip(x, y, z, -0.42, EY + 0.01, -0.08, 0.1, 0.09, 0.09), 0.04);  // epicôndilo medial (saliente)
  d = smin(d, sdElip(x, y, z, 0.38, EY + 0.02, -0.06, 0.08, 0.08, 0.08), 0.045);  // epicôndilo lateral
  d = smin(d, sdElip(x, y, z, 0, EY - 0.1, -0.22, 0.14, 0.15, 0.12), 0.05);         // olécrano
  // braço: úmero e massa do bíceps (anterior) e do tríceps (posterior)
  const E = B.E, c1 = [E[0], E[1] + B.s[1] * 0.85 + B.a[1] * 0.1, E[2] + B.s[2] * 0.85 + B.a[2] * 0.1];
  const c2 = [E[0], E[1] + B.s[1] * 0.95 - B.a[1] * 0.1, E[2] + B.s[2] * 0.95 - B.a[2] * 0.1];
  let b = sdCone(B.umero, x, y, z);
  b = smin(b, sdElipBraco(x, y, z, c1, 0.34, 0.66, 0.3), 0.18);
  b = smin(b, sdElipBraco(x, y, z, c2, 0.35, 0.75, 0.28), 0.18);
  return smin(d, b, 0.2);
}

function sdMaoC(x, y, z) {
  // palma: caixa arredondada que estreita para o punho, um pouco côncava
  const t = smooth(-0.05, 0.55, y), sx = 0.80 + 0.20 * t;
  const zc = z + 0.045 * x * x - 0.01;
  // cantos bem arredondados (raio 0,11): a face da palma não fica um plano com bordas marcadas
  // mistura de caixa arredondada e elipsoide: contorno de palma, faces levemente abauladas (a luz corre sem formar um plano)
  let d = (0.55 * sdRBox(x / sx, y - 0.48, zc, 0.27, 0.37, 0.005, 0.11) + 0.45 * sdElip(x / sx, y - 0.48, zc, 0, 0, 0, 0.4, 0.53, 0.135)) * sx;
  d = smin(d, sdElip(x, y, z, 0.2, 0.31, 0.055, 0.18, 0.28, 0.095), 0.16);   // tenar
  d = smin(d, sdElip(x, y, z, -0.25, 0.40, 0.04, 0.12, 0.30, 0.085), 0.08); // hipotenar
  // punho e antebraço, achatados em z
  const fz = 0.58;
  d = smin(d, BRACO ? sdBraco(x, y, z) : sdCone(ANTEBRACO, x, y, z / fz) * fz, 0.10);
  // polegar
  let p = sdCone(POLEGAR.cones[0], x, y, z);
  p = smin(p, sdCone(POLEGAR.cones[1], x, y, z), 0.03);
  p = smin(p, sdCone(POLEGAR.cones[2], x, y, z), 0.025);
  d = smin(d, p, 0.075);
  for (let i = 0; i < 4; i++) {
    const D = DEDOS[i];
    // corte rápido: longe do dedo, não precisa avaliar as peças
    let f = sdCone(D.cones[0], x, y, z);
    f = smin(f, sdCone(D.cones[1], x, y, z), 0.022);
    f = smin(f, sdCone(D.cones[2], x, y, z), 0.02);
    d = smin(d, f, 0.045);
    d = smin(d, sdElip(x, y, z, D.noz[0], D.noz[1], D.noz[2], 0.07, 0.065, 0.06), 0.04); // nó (cabeça do metacarpo)
  }
  return d;
}
const sdMao = (x, y, z) => sdMaoC(MIRROR * x, y, z);

function gradC(x, y, z) {
  const e = 0.0015;
  const gx = sdMaoC(x + e, y, z) - sdMaoC(x - e, y, z);
  const gy = sdMaoC(x, y + e, z) - sdMaoC(x, y - e, z);
  const gz = sdMaoC(x, y, z + e) - sdMaoC(x, y, z - e);
  const l = Math.hypot(gx, gy, gz) || 1;
  return [gx / l, gy / l, gz / l];
}
/* projeta um ponto canônico na pele, vindo de fora pela direção n */
function naPele(p, n, afasta = 0) {
  const l = Math.hypot(n[0], n[1], n[2]); const u = [n[0] / l, n[1] / l, n[2] / l];
  let x = p[0] + u[0] * 0.45, y = p[1] + u[1] * 0.45, z = p[2] + u[2] * 0.45;
  for (let i = 0; i < 90; i++) {
    const d = sdMaoC(x, y, z);
    if (Math.abs(d) < 0.0003) break;
    x -= u[0] * d * 0.9; y -= u[1] * d * 0.9; z -= u[2] * d * 0.9;
  }
  const g = gradC(x, y, z);
  return { ok: Math.abs(sdMaoC(x, y, z)) < 0.002, p: [x + g[0] * afasta, y + g[1] * afasta, z + g[2] * afasta], n: g };
}
const espelha = p => [MIRROR * p[0], p[1], p[2]];
/* projeta uma lista de pontos e descarta os que não acharam a pele */
const pele = (lista) => lista.map(([p, n]) => naPele(p, n, 0.004)).filter(s => s.ok).map(s => espelha(s.p));

/* ---------- Malha ---------- */
function geraMalha(res, opc = {}) {
  const H = 1.52, cz = opc.cz || 0, caixas = opc.caixas || 1, cel = 2 * H / res;
  const partes = [];
  for (let k = 0; k < caixas; k++) partes.push(geraCaixa(res, [0.16, 0.62 - k * (res - 3) * cel, cz], H, opc.maxPoli));
  let g = new THREE.BufferGeometry();
  if (partes.length === 1) g = partes[0];
  else {
    const n = partes.reduce((s, p) => s + p.pos.length, 0), pos = new Float32Array(n), nor = new Float32Array(n);
    let o = 0; partes.forEach(p => { pos.set(p.pos, o); nor.set(p.nor, o); o += p.pos.length; });
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  }
  if (partes.length === 1) { g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(partes[0].pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(partes[0].nor, 3)); }
  g = mergeVertices(g, 1e-5);
  g.computeBoundingSphere(); g.computeBoundingBox();
  return g;
}
function geraCaixa(res, C, H, maxPoli) {
  const mc = new MarchingCubes(res, new THREE.MeshBasicMaterial(), false, false, maxPoli || 120000);
  const N = mc.size, half = mc.halfsize, field = mc.field, ISO = mc.isolation, K = 900;
  const cell = 2 * H / N, B = 4, raioBloco = Math.sqrt(3) * (B / 2) * cell + 2.2 * cell;
  const coord = i => (i - half) / half;
  for (let bz = 0; bz < N; bz += B) for (let by = 0; by < N; by += B) for (let bx = 0; bx < N; bx += B) {
    const mxi = Math.min(bx + B, N), myi = Math.min(by + B, N), mzi = Math.min(bz + B, N);
    const cxi = (bx + mxi - 1) / 2, cyi = (by + myi - 1) / 2, czi = (bz + mzi - 1) / 2;
    // campo canônico espelhado: o x da malha é MIRROR * x canônico
    const dc = sdMao(C[0] * MIRROR + coord(cxi) * H, C[1] + coord(cyi) * H, C[2] + coord(czi) * H);
    if (Math.abs(dc) > raioBloco * 1.25) {
      const v = ISO - dc * K;
      for (let z = bz; z < mzi; z++) for (let y = by; y < myi; y++) { const o = z * N * N + y * N; for (let x = bx; x < mxi; x++) field[o + x] = v; }
      continue;
    }
    for (let z = bz; z < mzi; z++) {
      const wz = C[2] + coord(z) * H;
      for (let y = by; y < myi; y++) {
        const wy = C[1] + coord(y) * H, o = z * N * N + y * N;
        for (let x = bx; x < mxi; x++) field[o + x] = ISO - sdMao(C[0] * MIRROR + coord(x) * H, wy, wz) * K;
      }
    }
  }
  mc.update();
  const n = mc.count;
  const pos = mc.positionArray.slice(0, n * 3), nor = mc.normalArray.slice(0, n * 3);
  for (let i = 0; i < n; i++) { pos[i * 3] = C[0] * MIRROR + pos[i * 3] * H; pos[i * 3 + 1] = C[1] + pos[i * 3 + 1] * H; pos[i * 3 + 2] = C[2] + pos[i * 3 + 2] * H; }
  for (let i = 0; i < n; i++) { const a = nor[i * 3], b = nor[i * 3 + 1], c = nor[i * 3 + 2], l = Math.hypot(a, b, c) || 1; nor[i * 3] = a / l; nor[i * 3 + 1] = b / l; nor[i * 3 + 2] = c / l; }
  mc.geometry.dispose();
  return { pos, nor };
}

/* pregas da palma, pregas dos dedos e unhas: tubos finos na pele */
function geraTracos() {
  const curvas = [];
  const linhaPalmar = (xy, z0 = 0) => pele(xy.map(([x, y]) => [[x, y, z0], [0, 0, 1]]));
  // pregas da palma (traço de pena)
  curvas.push({ pts: linhaPalmar([[-0.39, 0.79], [-0.22, 0.82], [-0.05, 0.86], [0.10, 0.89], [0.19, 0.91]]), r: 0.0042 });
  curvas.push({ pts: linhaPalmar([[0.37, 0.66], [0.22, 0.64], [0.06, 0.62], [-0.10, 0.60], [-0.24, 0.58]]), r: 0.004 });
  curvas.push({ pts: linhaPalmar([[0.36, 0.69], [0.25, 0.56], [0.17, 0.42], [0.13, 0.28], [0.10, 0.12]]), r: 0.0045 });
  curvas.push({ pts: linhaPalmar([[-0.27, 0.03], [-0.10, 0.015], [0.08, 0.015], [0.26, 0.035]]), r: 0.0038 });
  curvas.push({ pts: linhaPalmar([[-0.26, -0.06], [-0.08, -0.075], [0.10, -0.075], [0.25, -0.055]]), r: 0.0032 });
  // pregas de flexão dos dedos (palmar) e unhas (dorsal)
  DEDOS.forEach(D => {
    const lat = [Math.cos(D.s), -Math.sin(D.s), 0];
    const juntas = [[D.pts[0], D.dirs[0], 0.06, D.r[0]], [D.pts[1], D.dirs[0], 0.0, D.r[1]], [D.pts[2], D.dirs[1], 0.0, D.r[2]]];
    juntas.forEach(([J, dir, avanco, r]) => {
      const c = [J[0] + dir[0] * avanco, J[1] + dir[1] * avanco, J[2] + dir[2] * avanco];
      const palm = [lat[1] * dir[2] - lat[2] * dir[1], lat[2] * dir[0] - lat[0] * dir[2], lat[0] * dir[1] - lat[1] * dir[0]];
      const pts = [];
      for (let u = -0.7; u <= 0.701; u += 0.35) pts.push([[c[0] + lat[0] * r * u, c[1] + lat[1] * r * u, c[2]], palm]);
      curvas.push({ pts: pele(pts), r: 0.0034 });
    });
    // unha
    const P2 = D.pts[2], dir = D.dirs[2], L = D.L[2], r = D.r[3];
    const palm = [lat[1] * dir[2] - lat[2] * dir[1], lat[2] * dir[0] - lat[0] * dir[2], lat[0] * dir[1] - lat[1] * dir[0]];
    const dors = palm.map(v => -v);
    const contorno = [];
    const em = (t, u) => [P2[0] + dir[0] * L * t + lat[0] * r * u, P2[1] + dir[1] * L * t + lat[1] * r * u, P2[2] + dir[2] * L * t];
    for (let u = -0.62; u <= 0.62; u += 0.31) contorno.push([0.34 - 0.06 * (1 - (u / 0.62) ** 2), u]);
    contorno.push([0.62, 0.66], [0.86, 0.6]);
    for (let a = 0; a <= Math.PI; a += Math.PI / 5) contorno.push([0.88 + 0.13 * Math.sin(a), 0.58 * Math.cos(a)]);
    contorno.push([0.86, -0.6], [0.62, -0.66]);
    curvas.push({ pts: pele(contorno.map(([t, u]) => [em(t, u), dors])), r: 0.0036, fecha: true });
  });
  // polegar: prega da IF e unha voltada para fora
  {
    const [, , P2, P3] = POLEGAR.pts;
    const ax = [P3[0] - P2[0], P3[1] - P2[1], P3[2] - P2[2]]; const la = Math.hypot(...ax); ax.forEach((v, i) => ax[i] = v / la);
    const fora = [0.62, -0.05, -0.78];   // dorso do polegar (pronado)
    const lat = [ax[1] * fora[2] - ax[2] * fora[1], ax[2] * fora[0] - ax[0] * fora[2], ax[0] * fora[1] - ax[1] * fora[0]];
    const em = (t, u, h) => [P2[0] + ax[0] * la * t + lat[0] * u * 0.07, P2[1] + ax[1] * la * t + lat[1] * u * 0.07, P2[2] + ax[2] * la * t + lat[2] * u * 0.07];
    const contorno = [];
    for (let u = -0.7; u <= 0.7; u += 0.35) contorno.push([0.30 - 0.06 * (1 - (u / 0.7) ** 2), u]);
    contorno.push([0.62, 0.74], [0.86, 0.66]);
    for (let a = 0; a <= Math.PI; a += Math.PI / 5) contorno.push([0.88 + 0.12 * Math.sin(a), 0.64 * Math.cos(a)]);
    contorno.push([0.86, -0.66], [0.62, -0.74]);
    curvas.push({ pts: pele(contorno.map(([t, u]) => [em(t, u), fora])), r: 0.0036, fecha: true });
    const palmP = fora.map(v => -v), pr = [];
    for (let u = -0.8; u <= 0.81; u += 0.4) pr.push([em(0.02, u), palmP]);
    curvas.push({ pts: pele(pr), r: 0.0034 });
  }
  const geos = curvas.filter(c => c.pts.length >= 3).map(c => {
    const curva = new THREE.CatmullRomCurve3(c.pts.map(p => new THREE.Vector3(...p)), !!c.fecha, 'centripetal');
    return new THREE.TubeGeometry(curva, c.fecha ? 48 : 28, c.r, 5, !!c.fecha);
  });
  const g = mergeGeometries(geos, false);
  geos.forEach(x => x.dispose());
  return g;
}

/* ---------- Materiais ---------- */
function criaMateriais() {
  /* ---------- Materiais ---------- */
  const hex = h => new THREE.Vector3(((h >> 16) & 255) / 255, ((h >> 8) & 255) / 255, (h & 255) / 255);
  // paleta: azul-noite, azul claro (a luz: hachura, borda e região acesa) e titânio (só o filete do contorno e as pregas)
  const COR = { fundo: hex(0x0B1B2A), base: hex(0x0F2436), luz: hex(0x1D3A54), tinta: hex(0x8DB4D6), latao: hex(0xB7BFC4), osso: hex(0xF4F3EF) };

  const uniforms = {
    uFundo: { value: COR.fundo }, uBase: { value: COR.base }, uLuz: { value: COR.luz }, uTinta: { value: COR.tinta }, uLatao: { value: COR.latao },
    uFreq: { value: 40 }, uTempo: { value: 0 },
    uHi: { value: new THREE.Vector3() }, uHiR: { value: 0.1 }, uHiK: { value: 0 }, uPulso: { value: 0 },
    uHov: { value: new THREE.Vector3() }, uHovR: { value: 0.1 }, uHovK: { value: 0 },
    uDentro: { value: 0 }, uDedosK: { value: 0 }, uMirror: { value: -1 }, uDist: { value: 5 }, uMov: { value: 1 },
    uFocoC: { value: new THREE.Vector3() }, uFocoR: { value: 0.4 }, uFocoK: { value: 0 },
    uDorC: { value: new THREE.Vector3() }, uDorR: { value: 0.1 }, uDorK: { value: 0 }, uVermB: { value: hex(0xF1F4F7) }, uVerm: { value: hex(0xA9CBE8) },
    // comissuras (fundo da prega entre dois dedos, em x canônico e y): por dentro, a borda ali virava um brilho solto e é apagada
    uComis: { value: DEDOS.slice(1).map((D, i) => new THREE.Vector2((DEDOS[i].b[0] + D.b[0]) / 2, (DEDOS[i].b[1] + D.b[1]) / 2 - 0.06)) },
  };
  const matMao = new THREE.ShaderMaterial({
    uniforms, transparent: true,
    vertexShader: /* glsl */`
      varying vec3 vPos; varying vec3 vN; varying vec3 vV;
      void main(){
        vPos = position;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vN = normalize(normalMatrix * normal); vV = -mv.xyz;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */`
      uniform vec3 uFundo, uBase, uLuz, uTinta; uniform float uFreq, uTempo;
      uniform vec3 uHi; uniform float uHiR, uHiK, uPulso; uniform vec3 uHov; uniform float uHovR, uHovK;
      uniform float uDentro, uDedosK, uMirror, uMov; uniform vec3 uFocoC, uDorC, uVerm, uVermB; uniform float uFocoR, uFocoK, uDorR, uDorK;
      uniform vec2 uComis[3];
      varying vec3 vPos; varying vec3 vN; varying vec3 vV;
      // traço de ~1 px que some quando fica denso demais (não tremula ao girar)
      float traco(float v, float w){ float fw = max(fwidth(v), 1e-4); float d = abs(fract(v) - 0.5); return (1.0 - smoothstep(0.0, w, d / fw)) * (1.0 - smoothstep(0.22, 0.45, fw)); }
      void main(){
        vec3 N = normalize(vN); vec3 V = normalize(vV);
        if (!gl_FrontFacing) N = -N;
        vec3 L = normalize(vec3(-0.45, 0.65, 0.62));
        float lam = dot(N, L) * 0.5 + 0.5;
        vec3 cor = mix(uBase, uLuz, pow(lam, 1.6));
        // hachura em contorno cruzado: anéis em volta dos dedos e da palma, só na sombra (traço de gravura)
        float h1 = traco(dot(vPos, normalize(vec3(0.18, 1.0, 0.05))) * uFreq, 0.8);
        float h2 = traco(dot(vPos, normalize(vec3(1.0, -0.35, 0.25))) * uFreq * 0.9, 0.7);
        cor += uTinta * h1 * smoothstep(0.80, 0.30, lam) * 0.42;
        cor += uTinta * h2 * smoothstep(0.52, 0.16, lam) * 0.30;
        // brilho acetinado, baixo (sem plástico)
        vec3 Hh = normalize(L + V);
        cor += uTinta * pow(max(dot(N, Hh), 0.0), 28.0) * 0.10;
        // luz de borda clara
        float ndv = 1.0 - abs(dot(N, V));
        cor = mix(cor, uTinta * 0.55, smoothstep(0.62, 0.98, ndv) * 0.45);
        // região acesa: brilho, hachura densa e anel que se abre
        float dh = length(vPos - uHi);
        float zona = (1.0 - smoothstep(uHiR * 0.6, uHiR * 1.35, dh)) * (1.0 - 0.75 * uDentro);
        float h3 = traco(dot(vPos, normalize(vec3(1.0, 1.0, 0.3))) * uFreq * 1.7, 0.9);
        cor = mix(cor, cor + uTinta * 0.30, zona * uHiK);
        cor += uTinta * h3 * zona * uHiK * 0.55;
        float r = fract(uTempo * 0.55);
        cor += uTinta * (1.0 - smoothstep(0.0, 0.010, abs(dh - r * uHiR * 1.1))) * (1.0 - r) * uHiK * uPulso * 0.8;
        float dv = length(vPos - uHov);
        float zv = 1.0 - smoothstep(uHovR * 0.4, uHovR, dv);
        cor += uTinta * (0.10 + 0.30 * h3) * zv * uHovK;
        // dedos do nervo mediano (polegar, indicador, médio e metade do anelar) acendem e piscam (túnel do carpo)
        float cx = vPos.x * uMirror;
        float dedos = clamp(smoothstep(0.78, 1.25, vPos.y) * smoothstep(-0.13, -0.10, cx) + smoothstep(0.38, 0.44, cx) * smoothstep(0.30, 0.42, vPos.y), 0.0, 1.0);
        float cint = 0.8 + 0.2 * sin(uTempo * 2.6 + vPos.y * 5.0) * uMov;
        vec3 corD = mix(uTinta, uVermB, 0.6) * dedos * uDedosK * cint * 0.5;
        // halo de dor na pele sobre o ponto do problema (azul claro com brilho branco, baixo, pulsando devagar)
        float bate = 0.75 + 0.25 * sin(uTempo * 2.2) * uMov;
        float hd = exp(-pow(length(vPos - uDorC) / uDorR, 2.0)) * uDorK * bate;
        // foco: esmaece o resto da mão (gatilho, cisto)
        float foco = mix(1.0, 0.18 + 0.82 * exp(-pow(length(vPos - uFocoC) / uFocoR, 2.0)), uFocoK);
        // pele por fora em azul-noite: polida, luz do alto à esquerda, brilho de verniz estreito, recorte azul claro
        // no lado oposto e a hachura azul leve por cima, só na sombra; sem mapa de textura
        {
          vec3 noite = vec3(0.13, 0.21, 0.30);
          vec3 Lk = normalize(vec3(-0.6, 0.62, 0.48)), Lr = normalize(vec3(0.75, 0.35, -0.55));
          float dk = max(0.0, (dot(N, Lk) + 0.15) / 1.15);
          float rimS = pow(ndv, 2.6) * smoothstep(-0.1, 0.8, dot(N, Lr));
          vec3 Hk = normalize(Lk + V);
          vec3 c = noite * (0.22 + 1.05 * dk);
          c += uTinta * rimS * 0.55;
          c += vec3(0.94, 0.96, 1.0) * (pow(max(dot(N, Hk), 0.0), 70.0) * 0.20 + pow(max(dot(N, Hk), 0.0), 12.0) * 0.05);
          c += uTinta * h1 * smoothstep(0.72, 0.25, lam) * 0.16;
          c = mix(c, c + uTinta * 0.22, zona * uHiK); c += uTinta * h3 * zona * uHiK * 0.40;
          c += uTinta * (1.0 - smoothstep(0.0, 0.010, abs(dh - r * uHiR * 1.1))) * (1.0 - r) * uHiK * uPulso * 0.7;
          c += uTinta * 0.14 * zv * uHovK;
          cor = c;
        }
        // o antebraço esmaece no fundo
        float fy = smoothstep(-0.82, -0.36, vPos.y);
        vec3 opaco = mix(uFundo, cor + corD * 0.5, fy);
        // por dentro: a pele vira um contorno translúcido (só a borda e um pouco da hachura)
        float rimD = smoothstep(0.30, 0.95, ndv);
        float comis = 0.0;
        for (int i = 0; i < 3; i++) { vec2 dc = (vec2(cx, vPos.y) - uComis[i]) / vec2(0.05, 0.11); comis = max(comis, exp(-dot(dc, dc))); }
        rimD *= 1.0 - 0.9 * comis;
        vec3 fant = (uTinta * (rimD * 0.9 + h1 * 0.12) + corD) * foco + uVermB * hd * 0.6;
        float aF = ((0.04 + rimD * 0.72 + h1 * 0.05 + dedos * uDedosK * 0.16) * foco + hd * 0.22) * fy;
        gl_FragColor = vec4(mix(opaco, fant, uDentro), mix(1.0, aF, uDentro));
      }`,
  });
  const matContorno = new THREE.ShaderMaterial({
    uniforms: { uTinta: uniforms.uLatao, uFundo: uniforms.uFundo, uW: { value: 1.3 }, uRes: { value: new THREE.Vector2(1, 1) }, uA: { value: 1 } },
    side: THREE.BackSide, transparent: true,
    vertexShader: /* glsl */`
      uniform float uW; uniform vec2 uRes; varying float vY;
      void main(){
        vY = position.y;
        vec4 clip = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        vec3 n = normalize(normalMatrix * normal);
        vec2 nc = (projectionMatrix * vec4(n, 0.0)).xy;
        float l = length(nc); if (l > 1e-5) nc /= l;
        clip.xy += nc * uW * 2.0 / uRes * clip.w;
        gl_Position = clip;
      }`,
    fragmentShader: /* glsl */`
      uniform vec3 uTinta, uFundo; uniform float uA; varying float vY;
      void main(){ gl_FragColor = vec4(mix(uFundo, uTinta, smoothstep(-0.82, -0.36, vY)), uA); }`,
  });
  const matTraco = new THREE.MeshBasicMaterial({ color: new THREE.Color().setRGB(0.718, 0.749, 0.769, THREE.SRGBColorSpace), transparent: true, opacity: 0.62, depthWrite: false });
  return { uniforms, matMao, matContorno, matTraco };
}

/* ---------- Cena (só depois que o Three.js chegou) ---------- */
function montaCena(raiz, el, opts, perf) {
  /* movimento reduzido: o do site (shim window.COE.reduceMotion do main.js) ou o do sistema */
  const mqReduz = matchMedia('(prefers-reduced-motion: reduce)');
  const reduz = {
    get matches() { const C = window.COE; return (C && typeof C.reduceMotion === 'function' && C.reduceMotion()) || mqReduz.matches || document.documentElement.classList.contains('motion-paused'); },
    addEventListener(t, f) { mqReduz.addEventListener(t, f); document.addEventListener('motionchange', f); },
    removeEventListener(t, f) { mqReduz.removeEventListener(t, f); document.removeEventListener('motionchange', f); },
  };
  const celular = matchMedia('(pointer: coarse)').matches || raiz.clientWidth < 600;
  const DEBUG = new URLSearchParams(location.search).has('debug');
  const { uniforms, matMao, matContorno, matTraco } = criaMateriais();
  const cena = el.cena;
  const t0 = performance.now();
  const anima = { hiDe: 0, hiT0: 0, pulsoAte: 0 };
  let visivel = true, pendente = false, destruido = false;
  const tAuto0 = performance.now();
  const geo = geraMalha(celular ? 88 : 104);
  const geoTr = geraTracos();
  perf.geracaoMs = Math.round(performance.now() - t0);

  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
  renderer.setClearColor(0x000000, 0);
  // 3D leve: densidade até 1,25 no desktop e 1,5 no toque (como os outros 3D); 1 quando a placa é lenta
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, opts.leve ? 1 : matchMedia('(pointer: coarse)').matches ? 1.5 : 1.25));
  renderer.domElement.setAttribute('aria-hidden', 'true');
  cena.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(26, 1, 0.1, 50);
  const mao = new THREE.Mesh(geo, matMao);
  const casca = new THREE.Mesh(geo, matContorno);
  const tracos = new THREE.Mesh(geoTr, matTraco);
  const grupo = new THREE.Group();
  grupo.add(mao, casca, tracos);
  scene.add(grupo);
  casca.renderOrder = 1; mao.renderOrder = 2; tracos.renderOrder = 3;
  uniforms.uMirror.value = MIRROR;
  const dentro = opts.montaDentro({ THREE, naPele, DEDOS, POLEGAR, MIRROR, uPele: uniforms, geoPele: geo, geoTracos: geoTr, grupo });

  const alvo = new THREE.Vector3(MIRROR * 0.16, 0.66, 0.0);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.target.copy(alvo);
  camera.position.copy(alvo).add(new THREE.Vector3(0, 0.08, 1).multiplyScalar(14));
  controls.enableZoom = false; controls.enablePan = false;
  controls.enableDamping = true; controls.dampingFactor = 0.09; controls.rotateSpeed = 0.75;
  controls.minPolarAngle = Math.PI / 2 - 0.55; controls.maxPolarAngle = Math.PI / 2 + 0.45;
  renderer.domElement.style.touchAction = 'pan-y';   // arrastar na vertical rola a página no celular

  // marcas das regiões (só ponteiro; a lista é o controle acessível)
  const regioes = REGIOES.map(R => {
    const s = naPele(R.p, R.n, 0), c = CONDICOES[R.slug];
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'm3d-marca'; b.tabIndex = -1; b.dataset.slug = R.slug;
    b.innerHTML = `<span>${c.n}</span><b>${c.nome}</b>`;
    b.addEventListener('click', e => { e.stopPropagation(); seleciona(R.slug, true); });
    el.marcas.appendChild(b);
    return { ...R, pos: new THREE.Vector3(...espelha(s.p)), nor: new THREE.Vector3(...espelha(s.n)), el: b };
  });

  let altura = 3.2, largFator = 0.64;
  const distPara = h => { const tf = Math.tan(rad(camera.fov / 2)); return Math.max(h / 2 / tf, h * largFator / 2 / (tf * camera.aspect)); };
  function tamanho() {
    const w = cena.clientWidth, h = cena.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    const dir = camera.position.clone().sub(controls.target);
    if (dir.lengthSq() < 1e-6) dir.set(0, 0.08, 1);
    if (!giro) camera.position.copy(controls.target).add(dir.normalize().multiplyScalar(distPara(altura)));
    camera.updateProjectionMatrix();
    const pr = renderer.getPixelRatio();
    matContorno.uniforms.uRes.value.set(w * pr, h * pr);
    matContorno.uniforms.uW.value = 1.25 * pr;
    el.rotulos.classList.toggle('m3d-rotulos--estreito', w < 440);   // palco estreito (celular ou ao lado da ficha): rótulo menor
    medeRotulos();
    pede();
  }
  const ro = new ResizeObserver(tamanho);

  /* câmera: giro com alvo móvel e curva suave */
  let giro = null;
  const azimute = () => Math.atan2(camera.position.x - controls.target.x, camera.position.z - controls.target.z);
  function giraPara(az, pol = Math.PI / 2 - 0.06, alvoNovo = null, raio = null, dur = 750) {
    const sph = new THREE.Spherical().setFromVector3(camera.position.clone().sub(controls.target));
    let da = az - sph.theta; da = Math.atan2(Math.sin(da), Math.cos(da));
    const T0 = controls.target.clone(), T1 = alvoNovo ? alvoNovo.clone() : T0.clone(), r1 = raio || sph.radius;
    if (reduz.matches) { controls.target.copy(T1); aplicaSph(r1, pol, sph.theta + da); return; }
    giro = { t0: performance.now(), dur, a0: sph.theta, da, p0: sph.phi, dp: pol - sph.phi, r: sph.radius, dr: r1 - sph.radius, T0, T1 };
    pede();
  }
  function aplicaSph(r, phi, theta) {
    camera.position.copy(controls.target).add(new THREE.Vector3().setFromSpherical(new THREE.Spherical(r, phi, theta)));
    controls.update(); pede();
  }
  function vaiParaVista(vs) {
    if (vs) {
      altura = vs.altura; largFator = vs.largura || 0.64;
      const d = new THREE.Vector3(MIRROR * vs.dir[0], vs.dir[1], vs.dir[2]).normalize();
      const sph = new THREE.Spherical().setFromVector3(d);
      giraPara(sph.theta, clamp(sph.phi, controls.minPolarAngle, controls.maxPolarAngle), new THREE.Vector3(MIRROR * vs.alvo[0], vs.alvo[1], vs.alvo[2]), distPara(vs.altura), 1250);
    } else {
      altura = 3.2; largFator = 0.64;
      const sph = new THREE.Spherical().setFromVector3(camera.position.clone().sub(controls.target));
      giraPara(sph.theta, Math.PI / 2 - 0.06, alvo, distPara(3.2), 1100);
    }
  }

  /* balanço automático suave (nunca com movimento reduzido) */
  let auto = false;   // sem balanço automático: só a mão do usuário move o modelo
  const parar = () => { auto = false; el.dica.classList.add('m3d-some'); };
  controls.addEventListener('start', () => { parar(); giro = null; });
  controls.addEventListener('change', pede);
  const aoMudarMovimento = () => { if (reduz.matches) auto = false; pede(); };
  reduz.addEventListener('change', aoMudarMovimento);

  /* teclado no palco: setas giram, Esc volta à pele */
  el.cena.addEventListener('keydown', e => {
    const passo = { ArrowLeft: [-0.35, 0], ArrowRight: [0.35, 0], ArrowUp: [0, -0.2], ArrowDown: [0, 0.2] }[e.key];
    if (!passo) return;
    e.preventDefault(); parar();
    const sph = new THREE.Spherical().setFromVector3(camera.position.clone().sub(controls.target));
    giraPara(sph.theta + passo[0], clamp(sph.phi + passo[1], controls.minPolarAngle, controls.maxPolarAngle), null, null, 380);
  });
  raiz.addEventListener('keydown', e => { if (e.key === 'Escape' && emDentro) { alternaDentro(false); (el.dentro.find(b => b.getClientRects().length) || el.dentro[0]).focus(); } });

  /* palma / dorso */
  el.vistas.forEach(b => b.addEventListener('click', () => { parar(); marcaVista(b.dataset.vista); giraPara(b.dataset.vista === 'dorso' ? Math.PI : 0); }));
  /* a legenda da Fig. 2 acompanha o lado à vista (palma ou dorso); no modo "por dentro" ela é a Fig. 3 */
  const LEGENDA_VISTA = { palma: 'A mão em vista palmar. Ilustração esquemática, fora de escala.', dorso: 'A mão em vista dorsal. Ilustração esquemática, fora de escala.' };
  /* rótulo "Fig. N" no mesmo desenho das pranchas do site (.figcap .fig: mono, caixa alta, azul) */
  const poeLegenda = (n, t) => {
    if (el.legenda.dataset.leg === n + t) return;
    el.legenda.dataset.leg = n + t;
    const f = document.createElement('span'); f.className = 'fig'; f.textContent = 'Fig. ' + n;
    el.legenda.replaceChildren(f, document.createTextNode(t));
  };
  let vistaAtual = 'palma';
  const marcaVista = v => {
    vistaAtual = v;
    el.vistas.forEach(x => x.setAttribute('aria-pressed', String(x.dataset.vista === v)));
    if (!emDentro) poeLegenda(2, LEGENDA_VISTA[v]);
  };
  const ladoAVista = () => Math.abs(azimute()) > Math.PI / 2 ? 'dorso' : 'palma';

  /* seleção */
  let ativo = null, hover = null, emDentro = false, rotulos = [];
  function seleciona(slug, girar) {
    parar();
    if (emDentro && slug !== (ativo && ativo.slug)) { dentro.escolhe(slug); vaiParaVista(dentro.vista(slug)); girar = false; montaRotulos(slug); }
    const R = regioes.find(r => r.slug === slug);
    ativo = R || null;
    regioes.forEach(r => r.el.classList.toggle('m3d-ativa', r === ativo));
    el.itens().forEach(b => b.setAttribute('aria-pressed', String(b.dataset.slug === slug)));
    if (!R) return;
    uniforms.uHi.value.copy(R.pos); uniforms.uHiR.value = R.r; anima.hiDe = uniforms.uHiK.value; anima.hiT0 = performance.now();
    anima.pulsoAte = reduz.matches ? 0 : performance.now() + 4200;
    if (girar && !emDentro) {
      const az = Math.atan2(R.nor.x, R.nor.z);
      let d = az - azimute(); d = Math.atan2(Math.sin(d), Math.cos(d));
      if (Math.abs(d) > 0.5) giraPara(az * 0.85);
      marcaVista(Math.abs(az) > Math.PI / 2 ? 'dorso' : 'palma');
    }
    const c = CONDICOES[slug];
    el.regiao.textContent = emDentro ? 'Por dentro · ' + c.onde : c.onde;
    el.titulo.textContent = c.nome;
    el.texto.textContent = emDentro ? TEXTOS_DENTRO[slug].texto : c.texto;
    if (emDentro) poeLegenda(3, `${TEXTOS_DENTRO[slug].fig}. Ilustração esquemática, fora de escala.`); else poeLegenda(2, LEGENDA_VISTA[vistaAtual]);
    el.dentro.forEach(b => { b.hidden = false; b.setAttribute('aria-label', (emDentro ? 'Voltar à pele: ' : 'Ver por dentro: ') + c.nome); });
    // Rodada site-enxuto (17/12/2026): a ficha fica com o lugar, o nome e 1 a 2 frases; sem lista de tratamentos e sem agendar
    // (o que costuma ser feito está nas condições da página, logo abaixo).
    pede();
  }
  const kD = { de: 0, para: 0, t0: 0, dur: 0 };
  /* medidas dos rótulos e zonas proibidas (botões sobre o palco): refeitas ao redimensionar e quando as fontes chegam */
  let zonas = null;
  function medeRotulos() { zonas = null; rotulos.forEach(r => { r.lw = r.lh = r.gap = 0; }); }
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => { medeRotulos(); pede(); });
  function montaRotulos(slug) {
    zonas = null;
    el.rotulos.textContent = '';
    rotulos = dentro.rotulos(slug).map(r => {
      const s = document.createElement('span');
      s.className = 'm3d-rotulo m3d-rotulo--' + r.lado; s.innerHTML = '<i></i><b></b>'; s.lastChild.textContent = r.txt;
      el.rotulos.appendChild(s); return { ...r, el: s };
    });
  }
  function alternaDentro(quer) {
    if (!ativo) return;
    emDentro = quer;
    kD.de = uniforms.uDentro.value; kD.para = quer ? 1 : 0; kD.t0 = performance.now(); kD.dur = reduz.matches ? 0 : 1000;
    raiz.classList.toggle('m3d--dentro', quer);
    el.dentro.forEach(b => { b.setAttribute('aria-pressed', String(quer)); b.textContent = quer ? 'Voltar à pele' : 'Ver por dentro'; });
    if (quer) { dentro.escolhe(ativo.slug); montaRotulos(ativo.slug); vaiParaVista(dentro.vista(ativo.slug)); }
    else { el.rotulos.textContent = ''; rotulos = []; vaiParaVista(null); }
    seleciona(ativo.slug, false);
    pede();
  }
  el.dentro.forEach(b => b.addEventListener('click', () => alternaDentro(!emDentro)));
  // Pacote 6 (03/12/2026): depois da escolha pela lista, a ficha vem para a tela só se estiver fora dela (como block: 'nearest',
  // descontando o cabeçalho e o índice fixo da página).
  const fichaTopo = raiz.querySelector('.m3d-painel > .m3d-ficha');
  const topoLivre = () => {
    let t = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--header-h')) || 76;
    for (const e of document.querySelectorAll('.toc-m')) { const r = e.getBoundingClientRect(), pos = getComputedStyle(e).position; if ((pos === 'sticky' || pos === 'fixed') && r.top <= t + 1 && r.bottom > t) t = r.bottom; }
    return t + 12;
  };
  const revelaFicha = () => requestAnimationFrame(() => {
    if (!fichaTopo) return;
    const r = fichaTopo.getBoundingClientRect(), topo = topoLivre(), fundo = innerHeight - (() => { const w = document.getElementById('waBar'); if (!w || !w.classList.contains('is-on')) return 16; const q = w.getBoundingClientRect(); return q.top < innerHeight && q.height ? innerHeight - q.top + 12 : 16; })();   // desconta a barra do WhatsApp do celular
    let d = 0;
    if (r.top < topo) d = r.top - topo;
    else if (r.bottom > fundo) d = Math.min(r.bottom - fundo, r.top - topo);
    if (Math.abs(d) > 8) scrollBy({ top: d, behavior: reduz.matches ? 'auto' : 'smooth' });
  });
  el.itens().forEach(b => b.addEventListener('click', () => { seleciona(b.dataset.slug, true); revelaFicha(); }));

  /* toque e mouse na malha */
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
  function regiaoEm(cx, cy) {
    const r = renderer.domElement.getBoundingClientRect();
    ndc.set(((cx - r.left) / r.width) * 2 - 1, -((cy - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    const hit = ray.intersectObject(mao, false)[0];
    if (!hit) return null;
    let melhor = null, md = Infinity;
    regioes.forEach(R => { const d = hit.point.distanceTo(R.pos) / (R.r * 1.35); if (d < 1 && d < md) { md = d; melhor = R; } });
    return melhor;
  }
  let toque = null, hovPend = null;
  const cv = renderer.domElement;
  cv.addEventListener('pointerdown', e => { toque = { x: e.clientX, y: e.clientY, t: performance.now() }; });
  cv.addEventListener('pointerup', e => {
    if (!toque) return;
    const mov = Math.hypot(e.clientX - toque.x, e.clientY - toque.y), dt = performance.now() - toque.t; toque = null;
    if (mov > 8 || dt > 500) return;
    const R = regiaoEm(e.clientX, e.clientY);
    if (R) seleciona(R.slug, false);
  });
  cv.addEventListener('pointermove', e => {
    if (e.pointerType !== 'mouse' || e.buttons || hovPend) return;
    hovPend = requestAnimationFrame(() => {
      hovPend = null;
      const R = regiaoEm(e.clientX, e.clientY);
      if (R !== hover) { hover = R; cv.classList.toggle('m3d-sobre', !!R); if (R) { uniforms.uHov.value.copy(R.pos); uniforms.uHovR.value = R.r; } pede(); }
    });
  });
  cv.addEventListener('pointerleave', () => { if (hover) { hover = null; pede(); } });

  /* laço: só desenha quando algo muda (ou sempre, com ?debug, para medir) */
  const io = new IntersectionObserver(es => { visivel = es[0].isIntersecting; if (visivel) pede(); });
  io.observe(cena);
  const aoVoltar = () => { if (!document.hidden) pede(); };
  document.addEventListener('visibilitychange', aoVoltar);
  function pede() { if (!pendente && !destruido) { pendente = true; requestAnimationFrame(quadro); } }
  const v = new THREE.Vector3();
  let precisaZerar = false, contaFps = 0, tFps = performance.now();
  function quadro(agora) {
    pendente = false;
    if (!visivel || document.hidden || destruido) return;
    let continua = false;
    if (giro) {
      const u = clamp((agora - giro.t0) / giro.dur, 0, 1), e = u < 0.5 ? 16 * u ** 5 : 1 - Math.pow(-2 * u + 2, 5) / 2;
      controls.target.lerpVectors(giro.T0, giro.T1, e);
      aplicaSph(giro.r + giro.dr * e, giro.p0 + giro.dp * e, giro.a0 + giro.da * e);
      if (u >= 1) giro = null; else continua = true;
    } else if (auto) {
      const t = (agora - tAuto0) / 1000;
      const sph = new THREE.Spherical().setFromVector3(camera.position.clone().sub(controls.target));
      aplicaSph(sph.radius, Math.PI / 2 - 0.06, 0.42 * Math.sin(t * 0.45));
      continua = true;
    }
    if (controls.update()) continua = true;
    if (!giro && !emDentro) { const lado = ladoAVista(); if (lado !== vistaAtual) marcaVista(lado); }   // arrasto e teclado trocam o lado
    const alvoK = ativo ? 1 : 0, kh = clamp((agora - anima.hiT0) / 380, 0, 1);
    uniforms.uHiK.value = anima.hiDe + (alvoK - anima.hiDe) * kh; if (kh < 1) continua = true;
    const hk = hover && hover !== ativo ? 1 : 0;
    uniforms.uHovK.value += (hk - uniforms.uHovK.value) * 0.25; if (Math.abs(hk - uniforms.uHovK.value) > 0.01) continua = true;
    uniforms.uPulso.value = agora < anima.pulsoAte ? 1 : 0; if (uniforms.uPulso.value) continua = true;
    uniforms.uTempo.value = agora / 1000;
    uniforms.uMov.value = reduz.matches ? 0 : 1;
    const w = cena.clientWidth, h = cena.clientHeight;
    { const dist = camera.position.distanceTo(controls.target), tf = Math.tan(rad(camera.fov / 2));
      uniforms.uDist.value = dist; uniforms.uFreq.value = clamp(h / (2 * tf * dist) / 6, 18, 160); }
    const ud = kD.dur ? clamp((agora - kD.t0) / kD.dur, 0, 1) : 1;
    const kk = kD.de + (kD.para - kD.de) * (ud * ud * (3 - 2 * ud));
    if (ud < 1) continua = true;
    uniforms.uDentro.value = kk;
    matContorno.uniforms.uA.value = 1 - kk; casca.visible = kk < 0.995;
    matTraco.opacity = 0.32 * (1 - kk);   // pregas mais leves sobre a pele
    if (kk > 0.001 || precisaZerar) {
      dentro.tick(agora, kk, reduz.matches);
      precisaZerar = kk > 0.001;
      if (kk > 0.001 && !reduz.matches) continua = true;
    }
    renderer.render(scene, camera);
    regioes.forEach(R => {
      v.copy(R.pos).project(camera);
      const x = (v.x * 0.5 + 0.5) * w, y = (-v.y * 0.5 + 0.5) * h;
      const olha = camera.position.clone().sub(R.pos).normalize().dot(R.nor);
      R.el.style.transform = `translate3d(${x.toFixed(1)}px,${y.toFixed(1)}px,0)`;
      R.el.classList.toggle('m3d-atras', olha < 0.12 || kk > 0.05);
      R.el.classList.toggle('m3d-marca--esq', x > w * 0.62);
    });
    // rótulos por dentro: sem sobreposição (troca de lado ou se esconde)
    // margem de 14 px: o rótulo fica dentro do filete interno do quadro (a 7 px); os botões sobre o palco e o ponto do problema ficam livres
    const op = clamp((kk - 0.6) / 0.4, 0, 1), M = 14;
    if (rotulos.length && op > 0 && !zonas) {
      const c0 = cena.getBoundingClientRect();
      zonas = [...el.cena.parentNode.querySelectorAll('.m3d-dentro, .m3d-ctrl')].filter(b => !b.hidden && b.offsetParent).map(b => { const q = b.getBoundingClientRect(); return { x0: q.left - c0.left, x1: q.right - c0.left, y0: q.top - c0.top, y1: q.bottom - c0.top }; });
    }
    const postos = zonas ? zonas.slice() : [], textos = [], cruza = (a, b, mx, my) => a.x0 < b.x1 + mx && a.x1 > b.x0 - mx && a.y0 < b.y1 + my && a.y1 > b.y0 - my;
    let zDor = null;
    const pDor = emDentro && ativo && dentro.dor(ativo.slug);
    if (pDor) { v.copy(dentro.mundo(pDor)).project(camera); const x = (v.x * 0.5 + 0.5) * w, y = (-v.y * 0.5 + 0.5) * h, rr = w < 420 ? 8 : 11; zDor = { x0: x - rr, x1: x + rr, y0: y - rr, y1: y + rr }; }
    // o texto não cobre o ponto do problema (o ponto do rótulo pode ficar nele)
    // o texto não cruza nada já posto (textos, pontos, botões); o ponto só não pode ficar sob outro texto
    const cabe = (t, p) => t.x0 >= M && t.x1 <= w - M && t.y0 >= M && t.y1 <= h - M && !postos.some(b => cruza(t, b, 6, 4)) && !textos.some(b => cruza(p, b, 2, 2)) && !(zDor && cruza(t, zDor, 2, 0));
    rotulos.forEach(r => {
      v.copy(dentro.mundo(r.p, r.cru)).project(camera);
      const x = (v.x * 0.5 + 0.5) * w, y = (-v.y * 0.5 + 0.5) * h;
      r.el.style.transform = `translate3d(${x.toFixed(1)}px,${y.toFixed(1)}px,0)`;
      if (!r.lw) { const b = r.el.lastChild; r.lw = b.offsetWidth; r.lh = b.offsetHeight; r.gap = Math.abs(parseFloat(getComputedStyle(b)[r.el.classList.contains('m3d-rotulo--e') ? 'right' : 'left'])) || 18; }
      const lw = r.lw, lh = r.lh, gap = r.gap;
      // lados possíveis: o preferido, o oposto e, se nenhum couber (palco estreito), acima ou abaixo do ponto, com o fio na vertical
      const GV = 16, txt = l => l === 'e' ? { x0: x - gap - lw, x1: x - gap } : l === 'd' ? { x0: x + gap, x1: x + gap + lw } : { x0: x - lw / 2, x1: x + lw / 2 };
      const texto = l => ({ ...txt(l), y0: l === 'a' ? y - GV - lh : l === 'b' ? y + GV : y - lh / 2, y1: l === 'a' ? y - GV : l === 'b' ? y + GV + lh : y + lh / 2 });
      const ponto = { x0: x - 5, x1: x + 5, y0: y - 5, y1: y + 5 };
      const atras = v.z > 1, ordem = r.lado === 'e' ? ['e', 'd', 'a', 'b'] : ['d', 'e', 'a', 'b'];
      const lado = ordem.find(l => cabe(texto(l), ponto));
      if (lado && !atras) { const t = texto(lado); postos.push(t, ponto); textos.push(t); }
      r.el.style.opacity = lado && !atras ? op : 0;
      if (lado && lado !== r.posto) { r.el.classList.remove('m3d-rotulo--' + (r.posto || r.lado)); r.el.classList.add('m3d-rotulo--' + lado); r.posto = lado; }
    });
    contaFps++; perf.quadros++;
    if (agora - tFps >= 1000) {
      perf.fps = Math.round(contaFps * 1000 / (agora - tFps)); contaFps = 0; tFps = agora;
      if (DEBUG && el.debug) { const i = renderer.info; el.debug.hidden = false; el.debug.textContent = `${perf.fps} fps\n${i.render.triangles} tri · ${i.render.calls} calls\nmalha ${perf.geracaoMs} ms\ndpr ${renderer.getPixelRatio()}`; }
    }
    if (continua || DEBUG) pede();
  }

  ro.observe(cena);
  tamanho();
  pede();   // 3D leve: o canvas só aparece com mostrar() (m3d--pronto), depois da sonda de FPS em carregar()
  return {
    seleciona, porDentro: alternaDentro, girar: giraPara,
    dentro,
    mostrar() { raiz.classList.add('m3d--pronto'); },
    _desenha: () => renderer.render(scene, camera), _gl: renderer.getContext(),
    _leve() { if (renderer.getPixelRatio() > 1) { renderer.setPixelRatio(1); tamanho(); } },
    destruir() {
      destruido = true; ro.disconnect(); io.disconnect(); reduz.removeEventListener('change', aoMudarMovimento);
      document.removeEventListener('visibilitychange', aoVoltar);
      controls.dispose(); renderer.dispose(); cv.remove();
    },
  };
}

/* ---------- Componente ---------- */
function temWebGL() {
  const C = window.COE;
  if (C && typeof C.webgl2 === 'function') return C.webgl2();   // 3D leve: a detecção única do main.js (o three r170 pede WebGL 2)
  try { const c = document.createElement('canvas'); return !!(window.WebGLRenderingContext && (c.getContext('webgl2') || c.getContext('webgl'))); }
  catch (e) { return false; }
}

/**
 * Monta a mão 3D dentro de `raiz` (que já traz o HTML do partial; só aprimora, sem salto de layout).
 * Devolve { pronto: Promise<boolean>, seleciona(slug), porDentro(bool), destruir() }.
 */
export function montarMao3D(raiz) {
  if (raiz.mao3d) return raiz.mao3d;
  raiz.classList.add('m3d');
  const q = s => raiz.querySelector(s);
  const api = { perf: { geracaoMs: 0, carregaMs: 0, fps: 0, quadros: 0 }, seleciona() {}, porDentro() {}, destruir() {} };
  raiz.mao3d = api;
  if (!q('.m3d-palco') || !temWebGL()) { raiz.classList.add('m3d--sem3d'); api.pronto = Promise.resolve(false); return api; }

  const C = window.COE;
  const carregar = (pedido = false) => new Promise(resolve => {
    const io = new IntersectionObserver(async es => {
      if (!es.some(e => e.isIntersecting)) return;
      io.disconnect();
      // selo sobre o pôster enquanto o three.js e a malha chegam; o CSS o esconde com .m3d--pronto ou .m3d--sem3d
      const selo = document.createElement('p');
      selo.className = 'm3d-status'; selo.setAttribute('role', 'status'); selo.textContent = 'Montando o modelo 3D';
      q('.m3d-quadro')?.appendChild(selo);
      const t0 = performance.now();
      try {
        const [T, MC, BGU, OC, D] = await Promise.all([
          import(`${VENDOR}three.module.min.js`),
          import(`${VENDOR}three-addons/MarchingCubes.js`),
          import(`${VENDOR}three-addons/BufferGeometryUtils.js`),
          import(`${VENDOR}three-addons/OrbitControls.js`),
          import('./mao3d-dentro.js' + new URL(import.meta.url).search),   // mesma versão (?v) do próprio mao3d.js
        ]);
        THREE = T; MarchingCubes = MC.MarchingCubes; mergeVertices = BGU.mergeVertices; mergeGeometries = BGU.mergeGeometries; OrbitControls = OC.OrbitControls;
        TEXTOS_DENTRO = D.TEXTOS_DENTRO;
        api.perf.carregaMs = Math.round(performance.now() - t0);
        await new Promise(r => requestAnimationFrame(() => setTimeout(r, 0)));
        // a lista vira controle: os links (para as fichas estáticas) passam a ser botões de seleção
        const trocas = [];
        raiz.querySelectorAll('a.m3d-item').forEach(a => {
          const b = document.createElement('button');
          b.type = 'button'; b.className = a.className; b.dataset.slug = a.dataset.slug; b.innerHTML = a.innerHTML; b.setAttribute('aria-pressed', 'false');
          a.replaceWith(b); trocas.push([a, b]);
        });
        const cenaEl = q('.m3d-cena');
        cenaEl.tabIndex = 0; cenaEl.setAttribute('role', 'group'); cenaEl.setAttribute('aria-roledescription', 'modelo 3D');
        cenaEl.setAttribute('aria-label', 'Mão em três dimensões. Use as setas para girar; escolha uma condição na lista.');
        let debug = null;
        if (new URLSearchParams(location.search).has('debug')) { debug = document.createElement('output'); debug.className = 'm3d-debug'; debug.hidden = true; q('.m3d-quadro').appendChild(debug); }
        const el = {
          cena: cenaEl, marcas: q('.m3d-marcas'), rotulos: q('.m3d-rotulos'), dica: q('.m3d-dica'), legenda: q('.m3d-legenda'), debug,
          vistas: [...raiz.querySelectorAll('.m3d-vista')], dentro: [...raiz.querySelectorAll('[data-m3d-dentro]')],
          regiao: q('.m3d-ficha__regiao'), titulo: q('.m3d-ficha__titulo'), texto: q('.m3d-ficha__texto'),
          itens: () => [...raiz.querySelectorAll('.m3d-item')],
        };
        const lenta = !!(C && typeof C.gpuLenta === 'function' && C.gpuLenta());
        const cenaApi = montaCena(raiz, el, { montaDentro: D.montaDentro, leve: pedido && lenta }, api.perf);
        // 3D leve: 15 quadros com a mão ainda atrás da gravura (sonda do main.js). < 24 fps: densidade 1; < 15 fps:
        // volta tudo à gravura com "Ver em 3D". Quem pediu o 3D (botão) nunca volta; sem placa de vídeo, nem mede.
        let nivel = 'ok';
        if (pedido && lenta) nivel = 'leve';
        else if (C && typeof C.nivel3d === 'function') {
          await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
          nivel = await C.nivel3d(cenaApi._desenha, cenaApi._gl);
          api.perf.sondaFps = C.nivel3d.ultimo || 0;
          if (pedido && nivel === 'gravura') nivel = 'leve';
        }
        api.perf.nivel = nivel;
        if (nivel !== 'ok') cenaApi._leve();
        if (nivel === 'gravura') {
          cenaApi.destruir();
          trocas.forEach(([a, b]) => b.replaceWith(a));
          el.marcas.textContent = ''; el.rotulos.textContent = ''; el.dentro.forEach(b => { b.hidden = true; });
          ['tabindex', 'role', 'aria-roledescription', 'aria-label'].forEach(n => cenaEl.removeAttribute(n));
          selo.remove(); debug?.remove();
          if (C.oferecer3d(raiz, botaoAbrir(''), abrirEFocar)) { resolve(false); return; }
          raiz.classList.add('m3d--sem3d'); resolve(false); return;
        }
        q('.m3d-ctrl').hidden = false; q('.m3d-dica').hidden = false;
        cenaApi.mostrar();
        Object.assign(api, cenaApi);
        resolve(true);
      } catch (e) {
        console.warn('[mao3d] sem 3D:', e);
        raiz.classList.add('m3d--sem3d');
        resolve(false);
      }
    }, { rootMargin: '400px 0px' });
    io.observe(raiz);
    api.destruir = () => io.disconnect();
  });
  /* movimento reduzido: fica a gravura, com um botão para abrir o 3D só se a pessoa quiser */
  const botaoAbrir = (txt) => {
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'm3d-abrir'; b.textContent = txt;
    q('.m3d-quadro').appendChild(b);
    return b;
  };
  api.abrir = () => { q('.m3d-abrir')?.remove(); api.pronto = carregar(true); return api.pronto; };
  const abrirEFocar = () => api.abrir().then(ok => { if (ok) q('.m3d-cena')?.focus({ preventScroll: true }); return ok; });
  const reduzAgora = (C && typeof C.reduceMotion === 'function' && C.reduceMotion()) || matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (reduzAgora) {
    botaoAbrir('Abrir o modelo 3D').addEventListener('click', abrirEFocar, { once: true });
    api.pronto = Promise.resolve(false);
    return api;
  }
  /* 3D leve (docs/site-enxuto.md): WebGL sem placa de vídeo. O three.js nem baixa; fica a gravura com "Ver em 3D". */
  if (C && typeof C.gpuLenta === 'function' && C.gpuLenta() && C.oferecer3d(raiz, botaoAbrir(''), abrirEFocar)) {
    api.pronto = Promise.resolve(false);
    return api;
  }
  api.pronto = carregar();
  return api;
}

/* Contrato de módulos: o main.js chama init(el) com o <div data-module="mao3d"> perto da tela. */
export default async function init(el) {
  const api = montarMao3D(el);
  await api.pronto;
  return api;
}

export { CONDICOES, ORDEM };
