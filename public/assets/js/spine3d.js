/* Coluna lombar 3D do site do Dr. Flávio Toledo (azul-noite, osso em marfim, realce em azul claro). Irmão do quadril (hip3d.js): mesmas técnicas e o mesmo ônix, código próprio.
   Contrato de módulos: export default async function init(el), montado pelo main.js perto da tela.
   O HTML (src/partials/spine3d-modulo.html) já traz o conteúdo: lista de estruturas (rádios), fichas, controle de
   flexão, condições e a gravura estática. Este módulo só acrescenta o 3D e as interações.

   Modelagem: L1 a L5, sacro e o começo do cóccix. Cada osso é uma função de distância (SDF) feita de primitivas com
   união e subtração suaves, transformada em malha por "surface nets" num Worker (o próprio arquivo carregado como
   módulo). Cada vértebra vive no próprio referencial (origem no centro do corpo, Y no eixo da coluna, +Z anterior);
   as facetas são desenhadas no referencial da articulação (no meio do disco), então a faceta de cima e a de baixo
   se encaixam com uma fresta constante. A lordose sai da cunha dos discos e dos corpos, a partir da inclinação do sacro.
   Movimento: flexão e extensão do tronco distribuídas entre os cinco segmentos, cada um girando em torno de um eixo
   no terço de trás do disco. Discos, ligamento amarelo e músculos são malhas com pele (SkinnedMesh) presas às duas
   vértebras vizinhas; as raízes nervosas são fios claros refeitos a cada pose.
   Sem WebGL 2: fica a gravura e a lista. Movimento reduzido: a gravura, com botão para abrir o 3D.
   ?debug na URL mostra FPS e triângulos. */

const VENDOR = new URL('../vendor/three-r170/', import.meta.url).href;
const DEG = Math.PI / 180;
const { sqrt, abs, max, min, sin, cos, atan2, hypot } = Math;

/* ---------- SDF: primitivas ---------- */
const len3 = (x, y, z) => sqrt(x * x + y * y + z * z);
const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
const sm01 = (t) => { t = clamp01(t); return t * t * (3 - 2 * t); };
const smin = (a, b, k) => { const h = max(k - abs(a - b), 0) / k; return min(a, b) - h * h * k * 0.25; };
const smax = (a, b, k) => { const h = max(k - abs(a - b), 0) / k; return max(a, b) + h * h * k * 0.25; };
function ellipsoid(x, y, z, a, b, c) {
  const k0 = len3(x / a, y / b, z / c), k1 = len3(x / (a * a), y / (b * b), z / (c * c));
  return k1 < 1e-9 ? -min(a, b, c) : (k0 * (k0 - 1)) / k1;
}
function ellipse2(x, z, a, c) {
  const k0 = hypot(x / a, z / c), k1 = hypot(x / (a * a), z / (c * c));
  return k1 < 1e-9 ? -min(a, c) : (k0 * (k0 - 1)) / k1;
}
function capsule(x, y, z, ax, ay, az, bx, by, bz, ra, rb) {
  const px = x - ax, py = y - ay, pz = z - az, ux = bx - ax, uy = by - ay, uz = bz - az;
  let h = (px * ux + py * uy + pz * uz) / (ux * ux + uy * uy + uz * uz);
  h = h < 0 ? 0 : h > 1 ? 1 : h;
  return len3(px - ux * h, py - uy * h, pz - uz * h) - (ra + (rb - ra) * h);
}
function seg2(px, pz, ax, az, bx, bz) {
  const ux = bx - ax, uz = bz - az, vx = px - ax, vz = pz - az;
  const h = clamp01((vx * ux + vz * uz) / (ux * ux + uz * uz));
  return hypot(vx - ux * h, vz - uz * h);
}
// caixa arredondada 2D/3D a partir das distâncias por eixo (q > 0 fora)
const rbox2 = (qx, qy, r) => { const ax = qx + r, ay = qy + r; return min(max(ax, ay), 0) + hypot(max(ax, 0), max(ay, 0)) - r; };
const rbox3 = (qx, qy, qz, r) => { const ax = qx + r, ay = qy + r, az = qz + r; return min(max(ax, ay, az), 0) + len3(max(ax, 0), max(ay, 0), max(az, 0)) - r; };
const nrm3 = (v) => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
const add3 = (a, b, s = 1) => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s];
const lerp3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

/* ---------- Referenciais: cada vértebra e cada articulação é um referencial girado só em X (plano sagital) ---------- */
const frame = (o, a) => ({ o, a, c: cos(a * DEG), s: sin(a * DEG) });
const upv = (a) => [0, cos(a * DEG), sin(a * DEG)];
const toL = (f, x, y, z, o) => { const dy = y - f.o[1], dz = z - f.o[2]; o[0] = x - f.o[0]; o[1] = dy * f.c + dz * f.s; o[2] = -dy * f.s + dz * f.c; return o; };
const toW = (f, p) => [f.o[0] + p[0], f.o[1] + p[1] * f.c - p[2] * f.s, f.o[2] + p[1] * f.s + p[2] * f.c];

/* ---------- Anatomia (Y para cima, +Z anterior, X lateral; unidades ~cm). O lado -X é o que a vista "Lado" mostra. ----------
   Medidas de um adulto: corpo de L3 com ~4,8 x 3,4 x 2,7 cm, discos de 0,9 a 1,15 cm, sacro com ~11 cm.
   Inclinação do sacro 40°; cunhas dos discos e dos corpos somam ~46° de lordose de L1 a S1. */
const SACRAL_SLOPE = 40;
const LEVELS = [   // de baixo para cima
  { k: 'L5', bw: 2.5, bd: 1.78, bh: 1.36, wedge: 5, tp: 1.75, sp: 2.3, spH: 0.7 },
  { k: 'L4', bw: 2.44, bd: 1.74, bh: 1.38, wedge: 2, tp: 2.35, sp: 2.75, spH: 0.86 },
  { k: 'L3', bw: 2.36, bd: 1.68, bh: 1.37, wedge: 0, tp: 2.85, sp: 2.9, spH: 0.9 },
  { k: 'L2', bw: 2.24, bd: 1.6, bh: 1.33, wedge: -1.5, tp: 2.45, sp: 2.85, spH: 0.88 },
  { k: 'L1', bw: 2.12, bd: 1.52, bh: 1.28, wedge: -3, tp: 1.7, sp: 2.7, spH: 0.84 },
];
const DISCS = [   // de baixo para cima: L5-S1, L4-L5, L3-L4, L2-L3, L1-L2 (e um virtual acima de L1, para a faceta de cima de L1)
  { h: 1.05, wedge: 13, facet: 52 }, { h: 1.15, wedge: 11, facet: 46 }, { h: 1.1, wedge: 8, facet: 38 },
  { h: 1.0, wedge: 6, facet: 31 }, { h: 0.94, wedge: 4, facet: 26 }, { h: 0.88, wedge: 2, facet: 22 },
];
const SAC = { k: 'S', bw: 2.55, bd: 1.82, bh: 1.4, wedge: 0 };
const S_TOP = frame([0, 0, 0], SACRAL_SLOPE);                  // centro da face de cima de S1
SAC.f = frame(toW(S_TOP, [0, -SAC.bh, 0]), SACRAL_SLOPE);       // centro do corpo de S1
const V = [];      // vértebras L5..L1 (índice 0 = L5)
const J = [];      // articulações (disco + facetas): J[0] = L5-S1 ... J[4] = L1-L2, J[5] = acima de L1
{
  let o = S_TOP.o, a = SACRAL_SLOPE, below = SAC;
  for (let i = 0; i < 6; i++) {
    const d = DISCS[i], L = LEVELS[i] || { ...LEVELS[4], k: 'T12' };
    const aUp = a - d.wedge, am = (a + aUp) / 2;
    const jo = add3(o, upv(am), d.h / 2);
    J.push({ ...d, f: frame(jo, am), lo: below, up: L, bw: (below.bw + L.bw) / 2, bd: (below.bd + L.bd) / 2 });
    if (i === 5) break;
    const bot = add3(o, upv(am), d.h), ab = aUp - L.wedge / 2;
    const v = { ...L, f: frame(add3(bot, upv(ab), L.bh), ab) };
    V.push(v); J[i].up = v;
    o = add3(v.f.o, upv(ab), L.bh); a = aUp - L.wedge; below = v;
  }
}
const LV = Object.fromEntries(V.map((v) => [v.k, v]));
// geometria das facetas no referencial da articulação: a faceta de cima (do processo articular superior, da vértebra de
// baixo) é côncava e olha para trás e para dentro; a de baixo (processo inferior, da vértebra de cima) é convexa e fica por
// dentro dela. Arco de raio R em torno de C; a orientação vai de quase sagital (L1-L2) a quase coronal (L5-S1).
for (const j of J) {
  const b = j.facet * DEG, n = [-cos(b), -sin(b)], t = [-n[1], n[0]];
  const Pj = [0.7 * j.bw + 0.06, -j.bd - 1.42], R = 1.05;
  j.g = { n, t, Pj, R, C: [Pj[0] + n[0] * R, Pj[1] + n[1] * R] };
}
const facetLocal = (j, side, rr, tan, y) => { const { n, t, C } = j.g; return [side * (C[0] - n[0] * rr + t[0] * tan), y, C[1] - n[1] * rr + t[1] * tan]; };
const sapSdf = (g, x, y, z) => {
  // lobo sólido por fora do arco, recortado pela face articular côncava (sem cascas finas: liam como anéis)
  const r = hypot(x - g.C[0], z - g.C[1]);
  const px = x - (g.Pj[0] - g.n[0] * 0.4 + g.t[0] * 0.12), pz = z - (g.Pj[1] - g.n[1] * 0.4 + g.t[1] * 0.12);
  const d = ellipsoid(px * g.t[0] + pz * g.t[1], y + 0.36, px * g.n[0] + pz * g.n[1], 0.62, 0.96, 0.44);
  return smax(d, (g.R + 0.07) - r, 0.14);
};
const iapSdf = (g, x, y, z) => {
  // lobo sólido por dentro do arco, com a face convexa voltada para fora e para a frente
  const r = hypot(x - g.C[0], z - g.C[1]);
  const px = x - (g.Pj[0] + g.n[0] * 0.36 + g.t[0] * 0.08), pz = z - (g.Pj[1] + g.n[1] * 0.36 + g.t[1] * 0.08);
  const d = ellipsoid(px * g.t[0] + pz * g.t[1], y - 0.42, px * g.n[0] + pz * g.n[1], 0.54, 1.02, 0.42);
  return smax(d, r - (g.R - 0.07), 0.14);
};

/* Corpo vertebral: feijão de cantos arredondados, cintura nas laterais, parede de trás um pouco côncava, placas
   terminais levemente escavadas; a cunha inclina a placa de cima e a de baixo. */
function bodySdf(v, x, y, z) {
  const t = v.tw, yy = abs(y), hh = v.bh + z * t;
  const w = 1 - 0.06 * (1 - min(1, (y / v.bh) ** 2));
  let e = ellipse2(x, z - 0.06, v.bw * w, v.bd * w);
  e = smax(e, -(hypot(x, z + v.bd + 2.6) - 2.86), 0.3);
  let d = rbox2(e, yy - hh, 0.3);
  d = smax(d, -ellipsoid(x, yy - hh - 0.57, z + 0.05, 0.7 * v.bw, 0.72, 0.68 * v.bd), 0.16);
  return d;
}
for (const v of [...V, SAC]) {
  v.tw = Math.tan(v.wedge * DEG / 2);
  const yp = v.bh * 0.32;
  v.yp = yp;
  v.PA = [0.68 * v.bw, yp, -v.bd + 0.45]; v.PB = [0.73 * v.bw, yp, -v.bd - 1.05];
  v.LA = [v.PB[0] - 0.05, -v.bd - 1.15]; v.LB = [0, -v.bd - 1.95];
  v.cw = 0.48 * v.bw; v.czc = -v.bd - 0.92;
}
const S_ = [[0, 0, 0], [0, 0, 0], [0, 0, 0], [0, 0, 0]];   // rascunhos (sem alocar nas funções quentes)

/* Vértebra lombar inteira (corpo, pedículos, lâminas, espinhoso, transversos, facetas), no referencial do mundo.
   reg: 0 = sdf; 1 = só o corpo; 2 = só as facetas; 3 = tudo menos o corpo; 4 = tudo menos as facetas. */
function vertSdf(v, jd, ju, x, y, z, reg = 0) {
  const q = toL(v.f, x, y, z, S_[0]), lx = abs(q[0]), ly = q[1], lz = q[2];
  const body = bodySdf(v, lx, ly, lz);
  if (reg === 1) return body;
  // pedículo: elíptico (mais alto que largo), da parte de cima do corpo até o arco
  const ped = capsule(lx, v.yp + (ly - v.yp) * 0.62, lz, v.PA[0], v.yp, v.PA[2], v.PB[0], v.yp, v.PB[2], 0.4, 0.42);
  // lâmina: placa inclinada que fecha o canal por trás
  const lam = smax(seg2(lx, lz, v.LA[0], v.LA[1], v.LB[0], v.LB[1]) - 0.27, max(-v.bh - 0.45 - ly, ly - v.bh * 0.72), 0.34);
  // espinhoso em machadinha: mais alto e grosso na ponta, descendo um pouco
  const zb = -v.bd - 1.7, zt = -v.bd - 1.5 - v.sp, yb = -0.02, yt = -0.42 - 0.12 * v.spH;
  const ux = zt - zb, uy = yt - yb, hs = clamp01(((lz - zb) * ux + (ly - yb) * uy) / (ux * ux + uy * uy));
  const sp = rbox2(hypot(lz - zb - ux * hs, ly - yb - uy * hs) - (0.46 + (v.spH - 0.46) * Math.pow(hs, 0.8)), lx - (0.19 + 0.17 * hs * hs), 0.18);
  // transverso: achatado de frente para trás; o de L5 é curto e grosso, preso também ao corpo
  const big = v.k === 'L5';
  const T0 = big ? [0.74 * v.bw, v.yp - 0.05, -v.bd - 0.35] : [v.PB[0] - 0.1, v.yp + 0.15, -v.bd - 0.98];
  const T1 = [v.PB[0] + v.tp, v.yp + (big ? 0.35 : 0.5), -v.bd - (big ? 0.95 : 1.32)];
  const ys = big ? 0.66 : 0.74, tyc = (T0[1] + T1[1]) / 2;
  const tp = capsule(lx, tyc + (ly - tyc) * ys, lz, T0[0], tyc, T0[2], T1[0], tyc, T1[2], big ? 0.42 : 0.27, big ? 0.36 : 0.3);
  let post = smin(smin(ped, lam, 0.3), smin(sp, tp, 0.25), 0.3);
  // processos articulares: superior no referencial da articulação de cima, inferior no de baixo
  let fac = 9;
  if (ju) {
    const a = toL(ju.f, x, y, z, S_[1]);
    fac = sapSdf(ju.g, abs(a[0]), a[1], a[2]);
    fac = smin(fac, capsule(abs(a[0]), a[1], a[2], ...ju.sapRoot, ...ju.sapTip, 0.42, 0.34), 0.3);
  }
  if (jd) {
    const b = toL(jd.f, x, y, z, S_[2]);
    let i = iapSdf(jd.g, abs(b[0]), b[1], b[2]);
    i = smin(i, capsule(abs(b[0]), b[1], b[2], ...jd.iapRoot, ...jd.iapTip, 0.36, 0.33), 0.3);
    fac = min(fac, i);
  }
  if (reg === 2) return fac;
  const canal = -ellipse2(lx, lz - v.czc, v.cw, 0.8);
  if (reg === 3) return smax(smin(post, fac, 0.3), canal, 0.2);
  if (reg === 4) return smax(smin(body, post, 0.35), canal, 0.2);
  return smax(smin(smin(body, post, 0.35), fac, 0.3), canal, 0.2);
}
// raízes dos processos articulares (pontas das pontes até o pedículo e a lâmina), no referencial da articulação
for (const j of J) {
  const lo = j.lo, up = j.up;
  const toJ = (f, p) => { const w = toW(f, p); return toL(j.f, w[0], w[1], w[2], [0, 0, 0]); };
  j.sapRoot = toJ(lo.f, [lo.PB[0] - 0.05, lo.yp + 0.1, lo.PB[2] - 0.2]);
  j.sapTip = facetLocal(j, 1, j.g.R + 0.4, 0.12, -1.0);
  if (up.f) j.iapRoot = toJ(up.f, [up.LA[0] * 0.78, -up.bh - 0.18, (up.LA[1] + up.LB[1]) / 2 - 0.05]);
  else j.iapRoot = [0.9, 1.8, -j.bd - 1.6];
  j.iapTip = facetLocal(j, 1, j.g.R - 0.36, 0.08, 0.5);
}

/* Sacro (S1 a S5) e cóccix, no referencial do corpo de S1. Uma seção em feijão desce por um eixo curvo (côncavo na
   frente): corpos fundidos na frente, com as cristas transversas; massas laterais largas e grossas em cima (asas e, de
   lado, a face auricular), que se estreitam no ângulo inferolateral até o ápice; dorso convexo com a crista mediana
   contínua, as cristas intermédias e os forames de trás; forames da frente maiores, na ponta das cristas transversas;
   canal que abre embaixo (hiato). S1 tem pedículos, lâminas e os processos articulares de cima como uma lombar.
   O cóccix continua o mesmo eixo: três peças cada vez menores, unidas por cinturas, sem vão. */
const SAC_LEN = 10.6;
const sacS = (y) => (0.7 - y) / SAC_LEN;
const tab = (T, s) => {   // tabela em passos iguais de 0 a 1, curva lisa (Catmull-Rom)
  const n = T.length - 1, x = clamp01(s) * n, i = min(Math.floor(x), n - 1), t = x - i;
  const p0 = T[max(i - 1, 0)], p1 = T[i], p2 = T[i + 1], p3 = T[min(i + 2, n)];
  return 0.5 * (2 * p1 + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t + (-p0 + 3 * p1 - 3 * p2 + p3) * t * t * t);
};
//                s = 0     .125  .25   .375  .5    .625  .75   .875  1
const SAC_W = [3.7, 4.45, 4.6, 4.3, 3.8, 3.1, 2.4, 1.65, 0.95];    // meia largura
const SAC_BW = [2.55, 2.35, 2.05, 1.75, 1.5, 1.3, 1.1, 0.95, 0.8];    // meia largura dos corpos
const SAC_F = [2.35, 2.3, 2.0, 1.55, 1.2, 0.9, 0.68, 0.53, 0.42];   // frente, a partir do eixo
const SAC_B = [3.5, 3.25, 2.7, 2.45, 2.2, 2.0, 1.75, 1.2, 0.75];      // dorso, a partir do eixo
const sacZ = (s) => -0.45 + 2.9 * s * s;
const canZ = (s) => { const back = -2.0 + s + 2.9 * s * s - 0.18; return SAC.czc + (back - SAC.czc) * sm01(s / 0.3); };
const canRX = (s) => SAC.cw - 0.95 * s, canRZ = (s) => 0.78 - 0.45 * s;
const SAC_FOR = [0.18, 0.37, 0.54, 0.69];
// cóccix: [s do centro, meia largura, meia altura, meia espessura]
const COCC = [[1.04, 0.98, 0.54, 0.46], [1.115, 0.66, 0.46, 0.38], [1.182, 0.45, 0.37, 0.3]];
function sacrumSdf(x, y, z, reg = 0) {
  const q = toL(SAC.f, x, y, z, S_[0]), lx = abs(q[0]), ly = q[1], lz = q[2];
  const body = bodySdf(SAC, lx, ly, lz);
  if (reg === 1) return body;
  const s = sacS(ly), sc = clamp01(s), zc = sacZ(sc);
  const W = tab(SAC_W, s), bw = tab(SAC_BW, s), u = min(1, lx / W), u2 = u * u;
  const zF0 = zc + tab(SAC_F, s), zB0 = zc - tab(SAC_B, s);
  const zF = zF0 - 0.8 * sm01((lx - bw * 0.75) / (bw * 0.6)) * (1 - 0.7 * sc) - 0.55 * u2 * u2;
  const zB = zB0 + (0.3 + 0.8 * sc) * u2;
  const mid = (zF + zB) * 0.5, half = max(0.2, (zF - zB) * 0.5);
  let m = rbox2(lx - W, abs(lz - mid) - half, min(0.35 + 0.35 * (1 - sc), half * 0.9));
  m = smax(m, ly - (0.5 - 0.1 * lx * lx), 0.9);              // face de cima das asas, arredondada para fora
  m = smax(m, (0.7 - SAC_LEN) - ly, 0.3);                       // ápice
  // crista mediana (contínua, com quatro tubérculos) e cristas intermédias, no dorso
  if (s > -0.1 && s < 0.85) {
    let bump = 0; for (const t of [0.08, 0.26, 0.44, 0.6]) bump += Math.exp(-(((s - t) / 0.055) ** 2));
    const lim = max(0.02 - s, s - 0.72) * SAC_LEN;
    m = smin(m, smax(ellipse2(lx, lz - zB0 - 0.05, 0.38 - 0.08 * sc, 0.3 + 0.2 * bump), lim, 0.3), 0.3);
    const xi = 0.95 - 0.35 * sc;
    m = smin(m, smax(ellipse2(lx - xi, lz - zB0 - 0.1 - 0.3 * u2, 0.34, 0.12 + 0.07 * bump), max(0.04 - s, s - 0.7) * SAC_LEN, 0.3), 0.28);
  }
  // crista lateral (tubérculos transversos), por fora dos forames de trás: crista baixa e contínua
  if (s > -0.05 && s < 0.85) {
    let bump = 0; for (const t of SAC_FOR) bump += Math.exp(-(((s - t + 0.03) / 0.05) ** 2));
    const xl = 2.4 - 1.05 * sc, zl = zB0 + (0.3 + 0.8 * sc) * (xl / W) ** 2;
    m = smin(m, smax(ellipse2(lx - xl, lz - zl, 0.42, 0.1 + 0.1 * bump), max(0.06 - s, s - 0.74) * SAC_LEN, 0.3), 0.28);
  }
  // cristas transversas na frente (os discos fundidos), terminando nos forames
  for (const t of SAC_FOR) {
    const yy = 0.7 - SAC_LEN * t;
    m = smin(m, ellipsoid(lx, ly - yy, lz - (sacZ(t) + tab(SAC_F, t) - 0.05), tab(SAC_BW, t) * 1.02, 0.17, 0.2), 0.22);
  }
  // pedículos e lâminas de S1
  const ped = capsule(lx, SAC.yp + (ly - SAC.yp) * 0.62, lz, SAC.PA[0], SAC.yp, SAC.PA[2], SAC.PB[0], SAC.yp, SAC.PB[2], 0.42, 0.45);
  const lam = smax(seg2(lx, lz, SAC.LA[0], SAC.LA[1], SAC.LB[0], SAC.LB[1]) - 0.28, max(-1.6 - ly, ly - SAC.bh * 0.55), 0.45);
  m = smin(m, smin(ped, lam, 0.3), 0.45);
  let d = smin(body, m, 0.7);
  // processos articulares de S1 (com L5)
  const a = toL(J[0].f, x, y, z, S_[1]);
  let fac = sapSdf(J[0].g, abs(a[0]), a[1], a[2]);
  fac = smin(fac, capsule(abs(a[0]), a[1], a[2], ...J[0].sapRoot, ...J[0].sapTip, 0.45, 0.36), 0.3);
  if (reg === 2) return fac;
  d = reg === 4 ? d : smin(d, fac, 0.3);
  if (reg === 3) d = smin(m, fac, 0.3);
  // canal e hiato (o canal abre por trás embaixo, entre os cornos sacrais)
  const cz = canZ(sc), rx = canRX(sc), rz = canRZ(sc);
  d = smax(d, -smax(ellipse2(lx, lz - cz, rx, rz), (0.7 - SAC_LEN * 0.92) - ly, 0.2), 0.22);
  const hr = rx * 0.92 * sm01((s - 0.7) / 0.1);
  if (hr > 0.01) d = smax(d, -smax(lx - hr, lz - cz, 0.1), 0.12);
  // forames: maiores na frente, menores atrás
  for (let i = 0; i < 4; i++) {
    const t = SAC_FOR[i], yy = 0.7 - SAC_LEN * t, zz = sacZ(t);
    const xa = tab(SAC_BW, t) * 1.02 + 0.12, xp = 1.5 - 0.5 * t;
    d = smax(d, -capsule(lx, ly, lz, xa, yy + 0.05, zz + tab(SAC_F, t) + 1.2, (xa + xp) / 2, yy - 0.1, zz - 0.4, 0.44 - 0.17 * t, 0.3 - 0.1 * t), 0.14);
    d = smax(d, -capsule(lx, ly, lz, xp, yy - 0.25, zz - tab(SAC_B, t) - 1.2, (xa + xp) / 2, yy - 0.1, zz - 0.4, 0.27 - 0.1 * t, 0.3 - 0.1 * t), 0.14);
  }
  // cóccix: no mesmo eixo, cada peça alinhada à curva e presa à de cima por uma cintura
  for (const [t, ca, cb, cc] of COCC) {
    const yy = 0.7 - SAC_LEN * t, k = 5.8 * t / SAC_LEN, n = Math.hypot(1, k), dy = ly - yy, dz = lz - sacZ(t) - 0.1;
    d = smin(d, ellipsoid(lx, (-dy + dz * k) / n, (dy * k + dz) / n, ca, cb, cc), 0.3);
  }
  return d;
}

/* Disco: entre a placa de baixo da vértebra de cima e a de cima da vértebra de baixo, com a pegada um pouco maior
   que os corpos e um leve abaulamento no meio da altura. O núcleo é um elipsoide um pouco atrás do centro. */
function discSdf(j, x, y, z) {
  const lo = j.lo, up = j.up;
  const a = toL(lo.f, x, y, z, S_[0]), b = toL(up.f, x, y, z, S_[1]), c = toL(j.f, x, y, z, S_[2]);
  const g1 = (lo.bh + a[2] * lo.tw) - a[1] - 0.13;
  const g2 = b[1] + (up.bh + b[2] * up.tw) - 0.13;
  const bu = 1 - min(1, (c[1] / (j.h * 0.5 + 0.1)) ** 2);
  const sc = 1.0 + 0.05 * bu;
  let e = ellipse2(c[0], c[2] - 0.06, j.bw * sc, j.bd * sc);
  e = smax(e, -(hypot(c[0], c[2] + j.bd + 2.6) - 2.86 - 0.05 * bu), 0.3);
  return smax(smax(g1, g2, 0.3), e, 0.34);
}
const nucleusSdf = (j, x, y, z) => { const c = toL(j.f, x, y, z, S_[3]); return ellipsoid(c[0], c[1], c[2] + 0.28, 0.4 * j.bw, j.h * 0.32, 0.42 * j.bd); };
// Hérnia (L4-L5, lado -X): o núcleo passa por uma fissura do anel e faz um bojo atrás, no recesso lateral.
const J45 = J[1];
const HERN_BASE = [-0.62, 0, -J45.bd + 0.15];
function herniaSdf(x, y, z) {
  const c = toL(J45.f, x, y, z, S_[0]);
  const neck = capsule(c[0], c[1], c[2], -0.4, 0, -0.5, -0.78, -0.04, -J45.bd - 0.22, 0.3, 0.27);
  const blob = ellipsoid(c[0] + 0.84, c[1] + 0.1, c[2] + J45.bd + 0.52, 0.52, 0.37, 0.36);
  return smin(neck, blob, 0.28);
}
// Protrusão larga (estenose): o disco abaula atrás, dos dois lados.
const bulgeSdf = (x, y, z) => { const c = toL(J45.f, x, y, z, S_[0]); return ellipsoid(c[0], c[1], c[2] + J45.bd - 0.02, 1.38, 0.4, 0.42); };
// Ligamento amarelo: de lâmina a lâmina, colado na parede de trás do canal, uma metade de cada lado.
function flavumOne(j, x, y, z, thick) {
  // faixa curva que forra a parede de trás do canal (as duas metades se encontram no meio), mais grossa no centro de
  // cada metade e no meio da altura, afinando nas bordas: almofada macia, não placa
  const c = toL(j.f, x, y, z, S_[1]), lx = abs(c[0]);
  const A = 0.48 * j.bw + 0.1, B = 0.8, zc0 = -j.bd - 0.92;
  const ang = atan2(lx / A, -(c[2] - zc0) / B);              // 0 = no meio, atrás; π/2 = de lado
  const a0 = 0.1, a1 = 1.4, w = clamp01((ang - a0) / (a1 - a0));
  const vy = clamp01(1 - ((c[1] + 0.08) / 1.12) ** 2);
  const th = thick ? (0.22 + 0.42 * sin(Math.PI * w)) * (0.12 + 0.88 * sqrt(clamp01(1 - ((c[1] + 0.07) / 0.9) ** 2))) : (0.14 + 0.08 * sin(Math.PI * w)) * (0.45 + 0.55 * sqrt(vy));   // o espessado afina em lábio em cima e embaixo (sem tampa reta)
  let d = abs(ellipse2(lx, c[2] - zc0, A, B) + th * 0.5) - th * 0.5;
  d = smax(d, (a0 - ang) * 0.9, 0.06);
  d = smax(d, (ang - a1) * 1.1, 0.2);
  return thick ? smax(d, max(-0.95 - c[1], c[1] - 0.8), 0.45) : smax(d, max(-1.2 - c[1], c[1] - 1.04), 0.35);
}
const flavumSdf = (x, y, z) => { let d = 9; for (let i = 0; i < 5; i++) d = min(d, flavumOne(J[i], x, y, z, false)); return d; };
const flavumThickSdf = (x, y, z) => flavumOne(J45, x, y, z, true);
// Osteófitos: bicos ósseos na borda das facetas de L4-L5 e L5-S1 (desgaste), dos dois lados.
const OST = [];
// bicos na borda da articulação (por cima, por baixo, atrás e na frente da fresta), presos ao processo de baixo
for (const j of [J[0], J[1]]) for (const [dr, tan, y, r] of [[0.14, 0.62, 0.3, 0.26], [0.12, 0.66, -0.4, 0.24], [0.16, -0.4, 0.22, 0.22], [0.1, 0.12, 0.6, 0.25], [0.14, 0.22, -0.78, 0.23], [0.18, -0.28, -0.5, 0.2], [0.2, 0.45, 0.02, 0.2]]) {
  OST.push({ j, p: facetLocal(j, 1, j.g.R + dr, tan, y), r });
}
function osteoSdf(x, y, z) {
  let d = 9;
  for (const o of OST) { const c = toL(o.j.f, x, y, z, S_[2]); d = smin(d, len3(abs(c[0]) - o.p[0], c[1] - o.p[1], c[2] - o.p[2]) - o.r, 0.22); }
  return d;
}
const boneAll = (x, y, z) => {
  let d = sacrumSdf(x, y, z);
  for (let i = 0; i < 5; i++) d = min(d, vertSdf(V[i], J[i], J[i + 1], x, y, z));
  return d;
};

/* Músculos paravertebrais (eretores e multífidos), de cada lado: fibras lisas do dorso do sacro até acima de L1,
   assentadas sobre lâminas e transversos, unidas numa massa só; afinam nas duas pontas (sem plano de corte). */
const crAt = (C, u) => {
  const segs = C.length - 1, ext = [C[0].map((v, k) => 2 * v - C[1][k]), ...C, C[segs].map((v, k) => 2 * v - C[segs - 1][k])];
  const x = u * segs, i = min(Math.floor(x), segs - 1), t = x - i, t2 = t * t, t3 = t2 * t, p0 = ext[i], p1 = ext[i + 1], p2 = ext[i + 2], p3 = ext[i + 3];
  return [0, 1, 2].map((c) => 0.5 * (2 * p1[c] + (-p0[c] + p2[c]) * t + (2 * p0[c] - 5 * p1[c] + 4 * p2[c] - p3[c]) * t2 + (-p0[c] + 3 * p1[c] - 3 * p2[c] + p3[c]) * t3));
};
function buildMuscle() {
  const n = 5, steps = 34, fibers = [];
  for (let f = 0; f < n; f++) {
    const t = f / (n - 1);
    // atrás dos transversos e ao lado dos espinhosos (a massa enche a goteira entre os dois; os transversos ficam na frente
    // dela e a ponta dos espinhosos aparece no sulco do meio), deitadas sobre o dorso do sacro embaixo
    const C = [];
    for (const ly of [-5.4, -2.6]) { const s = sacS(ly), Ws = tab(SAC_W, s), xs = 0.8 + t * (0.6 * Ws - 0.8); C.push(toW(SAC.f, [xs, ly, sacZ(s) - tab(SAC_B, s) + (0.3 + 0.8 * s) * (xs / Ws) ** 2 - 0.5 - 0.25 * sin(Math.PI * t)])); }
    for (const v of V) C.push(toW(v.f, [0.95 + t * (v.PB[0] + 0.95 * v.tp - 0.95), -0.2, -v.bd - 2.55 - 0.4 * sin(Math.PI * t) + 0.5 * t * t]));
    const top = V[4];
    C.push(toW(top.f, [0.95 + t * 2.6, 3.0 - 1.5 * t * t, -top.bd - 2.5 - 0.3 * sin(Math.PI * t)]));   // as fibras de fora terminam mais baixo: ponta em ogiva, sem corte reto
    const pts = []; for (let s = 0; s <= steps; s++) pts.push(crAt(C, s / steps));
    const R = pts.map((_, s) => { const u = s / steps; return (0.68 + 0.3 * sin(Math.PI * t)) * (0.35 + 0.65 * sm01(u / 0.3)) * (0.45 + 0.55 * sm01((1 - u) / 0.14)); });
    for (let it = 0; it < 6; it++) {
      for (let s = 0; s <= steps; s++) {
        const p = pts[s], d = boneAll(p[0], p[1], p[2]), need = R[s] * (0.9 - 0.45 * t * t) + 0.08;
        if (d < need) { const e = 0.03, g = nrm3([boneAll(p[0] + e, p[1], p[2]) - boneAll(p[0] - e, p[1], p[2]), boneAll(p[0], p[1] + e, p[2]) - boneAll(p[0], p[1] - e, p[2]), boneAll(p[0], p[1], p[2] + e) - boneAll(p[0], p[1], p[2] - e)]); pts[s] = add3(p, g, need - d); }
      }
      if (it < 5) for (let s = 1; s < steps; s++) pts[s] = lerp3(pts[s], lerp3(pts[s - 1], pts[s + 1], 0.5), 0.5);
    }
    fibers.push({ pts, R });
  }
  const segs = [], lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
  fibers.forEach((fb, fi) => {
    fb.pts.forEach((p, s) => { for (let c = 0; c < 3; c++) { lo[c] = min(lo[c], p[c] - fb.R[s] - 1.2); hi[c] = max(hi[c], p[c] + fb.R[s] + 1.2); } });
    for (let s = 0; s < fb.pts.length - 1; s++) { const a = fb.pts[s], b = fb.pts[s + 1]; segs.push([...a, ...b, fb.R[s], fb.R[s + 1], ...lerp3(a, b, 0.5), len3(b[0] - a[0], b[1] - a[1], b[2] - a[2]) / 2 + max(fb.R[s], fb.R[s + 1]), fi]); }
  });
  lo[0] = -hi[0];
  const K = 0.85;
  const sdf = (x, y, z) => {
    x = abs(x); let d = 9;
    for (const g of segs) { if (len3(x - g[8], y - g[9], z - g[10]) - g[11] > d + K) continue; d = smin(d, capsule(x, y, z, g[0], g[1], g[2], g[3], g[4], g[5], g[6], g[7]), K); }
    return d;
  };
  // estrias: linha fina onde duas fibras vizinhas se encontram (vai no atributo de oclusão)
  const stria = (x, y, z) => {
    x = abs(x); const best = new Map();
    for (const g of segs) { if (len3(x - g[8], y - g[9], z - g[10]) - g[11] > 1.3) continue; const d = capsule(x, y, z, g[0], g[1], g[2], g[3], g[4], g[5], g[6], g[7]), o = best.get(g[12]); if (o === undefined || d < o) best.set(g[12], d); }
    let b1 = 1e9, b2 = 1e9; for (const d of best.values()) { if (d < b1) { b2 = b1; b1 = d; } else if (d < b2) b2 = d; }
    return b2 > 1e8 ? 0 : 0.4 * (1 - sm01(abs(b2 - b1) / 0.16));
  };
  return { sdf, stria, lo, hi };
}
let MU = null;
const mus = () => MU || (MU = buildMuscle());

/* ---------- Ossos da pele: 0 = sacro, 1 = L5 ... 5 = L1. Cada vértice mistura dois ossos vizinhos. ---------- */
const BONE_KEYS = ['S', 'L5', 'L4', 'L3', 'L2', 'L1'];
const CENTERS = [SAC.f.o, ...V.map((v) => v.f.o), toW(V[4].f, [0, 4, 0])];
function skinAlong(x, y, z) {   // projeta no eixo dos corpos: [osso a, osso b, peso de b]
  let best = 1e9, out = [0, 0, 0];
  for (let i = 0; i < CENTERS.length - 1; i++) {
    const a = CENTERS[i], b = CENTERS[i + 1], uy = b[1] - a[1], uz = b[2] - a[2];
    let h = ((y - a[1]) * uy + (z - a[2]) * uz) / (uy * uy + uz * uz);
    const raw = h; h = clamp01(h);
    const d = hypot(y - a[1] - uy * h, z - a[2] - uz * h);
    if (d < best - 1e-6) { best = d; const ia = i, ib = min(i + 1, 5); out = [ia, ib, ib === ia ? 0 : sm01(raw)]; }
  }
  return out;
}
const skinJoint = (j, ia) => (x, y, z) => { const c = toL(j.f, x, y, z, [0, 0, 0]); return [ia, ia + 1, sm01((c[1] + j.h * 0.5 + 0.05) / (j.h + 0.1))]; };
const skinFixed = (ia) => () => [ia, ia, 0];
function skinFlavum(x, y, z) {
  let bi = 0, bd = 1e9;
  for (let i = 0; i < 5; i++) { const o = J[i].f.o, d = len3(x - o[0], y - o[1], z - o[2]); if (d < bd) { bd = d; bi = i; } }
  return skinJoint(J[bi], bi)(x, y, z);
}
const skinOsteo = (x, y, z) => { const d0 = len3(x - J[0].f.o[0], y - J[0].f.o[1], z - J[0].f.o[2]), d1 = len3(x - J[1].f.o[0], y - J[1].f.o[1], z - J[1].f.o[2]); return d0 < d1 ? [0, 0, 0] : [1, 1, 0]; };

/* ---------- Surface nets: SDF -> malha suave (com pré-passo grosso: longe da superfície não avalia de novo) ---------- */
function surfaceNets(sdf, lo, hi, h) {
  const nx = Math.ceil((hi[0] - lo[0]) / h) + 1, ny = Math.ceil((hi[1] - lo[1]) / h) + 1, nz = Math.ceil((hi[2] - lo[2]) / h) + 1;
  const cx = (nx >> 1) + 1, cy = (ny >> 1) + 1, cz = (nz >> 1) + 1;
  const C = new Float32Array(cx * cy * cz);
  let n = 0;
  for (let k = 0; k < cz; k++) for (let j = 0; j < cy; j++) for (let i = 0; i < cx; i++) C[n++] = sdf(lo[0] + 2 * i * h, lo[1] + 2 * j * h, lo[2] + 2 * k * h);
  const F = new Float32Array(nx * ny * nz), thr = 2.6 * h;
  n = 0;
  for (let k = 0; k < nz; k++) { const z = lo[2] + k * h, kk = (k >> 1) * cx * cy; for (let j = 0; j < ny; j++) { const y = lo[1] + j * h, jj = kk + (j >> 1) * cx; for (let i = 0; i < nx; i++) {
    const c = C[jj + (i >> 1)];
    F[n++] = (i & 1 | j & 1 | k & 1) === 0 ? c : abs(c) > thr ? c : sdf(lo[0] + i * h, y, z);
  } } }
  const sxy = nx * ny, I = (i, j, k) => i + nx * j + sxy * k;
  const Vx = new Int32Array(nx * ny * nz).fill(-1);
  const pos = [];
  const co = [0, 0, 0, 1, 0, 0, 0, 1, 0, 1, 1, 0, 0, 0, 1, 1, 0, 1, 0, 1, 1, 1, 1, 1];
  const E = [0, 1, 2, 3, 4, 5, 6, 7, 0, 2, 1, 3, 4, 6, 5, 7, 0, 4, 1, 5, 2, 6, 3, 7];
  const v = new Float64Array(8);
  for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    let mask = 0;
    for (let c = 0; c < 8; c++) { v[c] = F[I(i + co[c * 3], j + co[c * 3 + 1], k + co[c * 3 + 2])]; if (v[c] < 0) mask |= 1 << c; }
    if (mask === 0 || mask === 255) continue;
    let sx = 0, sy = 0, sz = 0, cnt = 0;
    for (let e = 0; e < 24; e += 2) {
      const a = E[e], b = E[e + 1];
      if ((v[a] < 0) === (v[b] < 0)) continue;
      const t = v[a] / (v[a] - v[b]);
      sx += co[a * 3] + t * (co[b * 3] - co[a * 3]); sy += co[a * 3 + 1] + t * (co[b * 3 + 1] - co[a * 3 + 1]); sz += co[a * 3 + 2] + t * (co[b * 3 + 2] - co[a * 3 + 2]);
      cnt++;
    }
    Vx[I(i, j, k)] = pos.length / 3;
    pos.push(lo[0] + (i + sx / cnt) * h, lo[1] + (j + sy / cnt) * h, lo[2] + (k + sz / cnt) * h);
  }
  const idx = [];
  const quad = (a, b, c, d, out) => {
    if (a < 0 || b < 0 || c < 0 || d < 0) return;
    if (out) idx.push(a, b, c, a, c, d); else idx.push(a, c, b, a, d, c);
  };
  for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const in0 = F[I(i, j, k)] < 0;
    if (i < nx - 1 && j > 0 && k > 0 && in0 !== (F[I(i + 1, j, k)] < 0)) quad(Vx[I(i, j - 1, k - 1)], Vx[I(i, j, k - 1)], Vx[I(i, j, k)], Vx[I(i, j - 1, k)], in0);
    if (j < ny - 1 && i > 0 && k > 0 && in0 !== (F[I(i, j + 1, k)] < 0)) quad(Vx[I(i - 1, j, k - 1)], Vx[I(i - 1, j, k)], Vx[I(i, j, k)], Vx[I(i, j, k - 1)], in0);
    if (k < nz - 1 && i > 0 && j > 0 && in0 !== (F[I(i, j, k + 1)] < 0)) quad(Vx[I(i - 1, j - 1, k)], Vx[I(i, j - 1, k)], Vx[I(i, j, k)], Vx[I(i - 1, j, k)], in0);
  }
  const P = new Float32Array(pos), N = new Float32Array(pos.length), e = h * 0.3;
  const grad = (x, y, z, o) => {
    const a = sdf(x + e, y - e, z - e), b = sdf(x - e, y - e, z + e), c = sdf(x - e, y + e, z - e), d = sdf(x + e, y + e, z + e);
    o[0] = a - b - c + d; o[1] = -a - b + c + d; o[2] = -a + b - c + d;
    const l = len3(o[0], o[1], o[2]) || 1; o[0] /= l; o[1] /= l; o[2] /= l;
  };
  const g = [0, 0, 0];
  for (let p = 0; p < P.length; p += 3) {
    let x = P[p], y = P[p + 1], z = P[p + 2];
    for (let it = 0; it < 2; it++) {
      const d = max(-h * 0.5, min(h * 0.5, sdf(x, y, z)));
      grad(x, y, z, g); x -= g[0] * d; y -= g[1] * d; z -= g[2] * d;
    }
    grad(x, y, z, g);
    P[p] = x; P[p + 1] = y; P[p + 2] = z; N[p] = g[0]; N[p + 1] = g[1]; N[p + 2] = g[2];
  }
  return { P, N, idx: P.length / 3 > 65535 ? new Uint32Array(idx) : new Uint16Array(idx) };
}
const THICK_STEPS = [0.15, 0.32, 0.55, 0.85, 1.25, 1.8, 2.5, 3.4];
function thickness(P, N, sdf) {
  const T = new Float32Array(P.length / 3);
  for (let v = 0, p = 0; p < P.length; p += 3, v++) {
    let prev = 0, prevD = -0.05, t = 3.8;
    for (const s of THICK_STEPS) {
      const d = sdf(P[p] - N[p] * s, P[p + 1] - N[p + 1] * s, P[p + 2] - N[p + 2] * s);
      if (d > 0) { t = prev + (s - prev) * clamp01(-prevD / (d - prevD || 1)); break; }
      prev = s; prevD = d;
    }
    T[v] = max(t, 0.1);
  }
  return T;
}
function occlusion(P, N, sdf) {
  const O = new Float32Array(P.length / 3);
  for (let v = 0, p = 0; p < P.length; p += 3, v++) {
    let o = 0;
    for (const [d, w] of [[0.25, 0.45], [0.6, 0.35], [1.2, 0.2]]) o += w * clamp01((d - sdf(P[p] + N[p] * d, P[p + 1] + N[p + 1] * d, P[p + 2] + N[p + 2] * d)) / d);
    O[v] = clamp01(o * 1.5);
  }
  return O;
}

/* Peças: [malha, estrutura, sdf, caixa, passo, referencial ('S'|'L5'..|'skin'|'hernia'), pele, regiões, vizinhos para a oclusão] */
const boxOf = (f, lo, hi) => {   // caixa no mundo de uma caixa local
  const a = [1e9, 1e9, 1e9], b = [-1e9, -1e9, -1e9];
  for (const x of [lo[0], hi[0]]) for (const y of [lo[1], hi[1]]) for (const z of [lo[2], hi[2]]) { const w = toW(f, [x, y, z]); for (let c = 0; c < 3; c++) { a[c] = min(a[c], w[c]); b[c] = max(b[c], w[c]); } }
  return [a, b];
};
const PARTS = [];
{
  PARTS.push({ m: 'S', k: 'vert', sdf: (x, y, z) => sacrumSdf(x, y, z), box: boxOf(SAC.f, [-5.7, -12.1, -4.0], [5.7, 3.4, 4.2]), h: 0.15, frame: 'S',
    reg: (x, y, z) => [sacrumSdf(x, y, z, 1), sacrumSdf(x, y, z, 2), sacrumSdf(x, y, z, 3), sacrumSdf(x, y, z, 4)] });
  V.forEach((v, i) => {
    const sdf = (x, y, z) => vertSdf(v, J[i], J[i + 1], x, y, z), ext = v.PB[0] + v.tp + 0.6;
    PARTS.push({ m: v.k, k: 'vert', sdf, box: boxOf(v.f, [-ext, -v.bh - 2.6, -v.bd - v.sp - 3.2], [ext, v.bh + 2.5, v.bd + 0.6]), h: 0.125, frame: v.k,
      reg: (x, y, z) => [1, 2, 3, 4].map((g) => vertSdf(v, J[i], J[i + 1], x, y, z, g)) });
  });
  J.slice(0, 5).forEach((j, i) => {
    const bx = boxOf(j.f, [-j.bw - 0.6, -j.h - 0.8, -j.bd - 0.7], [j.bw + 0.6, j.h + 0.8, j.bd + 0.7]);
    PARTS.push({ m: `anel-${i}`, k: 'anel', sdf: (x, y, z) => discSdf(j, x, y, z), box: bx, h: 0.12, frame: 'skin', skin: skinJoint(j, i), ann: j });
    PARTS.push({ m: `nucleo-${i}`, k: 'nucleo', sdf: (x, y, z) => nucleusSdf(j, x, y, z), box: boxOf(j.f, [-j.bw * 0.5, -j.h * 0.5, -j.bd * 0.6], [j.bw * 0.5, j.h * 0.5, j.bd * 0.4]), h: 0.09, frame: 'skin', skin: skinJoint(j, i) });
  });
  PARTS.push({ m: 'hernia', k: 'hernia', sdf: herniaSdf, box: boxOf(J45.f, [-1.6, -0.75, -J45.bd - 1.1], [0.1, 0.6, 0.1]), h: 0.07, frame: 'hernia' });
  PARTS.push({ m: 'protrusao', k: 'protrusao', sdf: bulgeSdf, box: boxOf(J45.f, [-1.6, -0.6, -J45.bd - 0.6], [1.6, 0.6, -J45.bd + 0.6]), h: 0.08, frame: 'skin', skin: skinJoint(J45, 1) });
  PARTS.push({ m: 'flavo', k: 'flavo', sdf: flavumSdf, box: (() => { let a = [1e9, 1e9, 1e9], b = [-1e9, -1e9, -1e9]; for (let i = 0; i < 5; i++) { const [p, q] = boxOf(J[i].f, [-1.7, -1.6, -J[i].bd - 2.1], [1.7, 1.5, -J[i].bd - 0.5]); a = a.map((v, c) => min(v, p[c])); b = b.map((v, c) => max(v, q[c])); } return [a, b]; })(), h: 0.1, frame: 'skin', skin: skinFlavum });
  PARTS.push({ m: 'flavo-esp', k: 'flavo-esp', sdf: flavumThickSdf, box: boxOf(J45.f, [-1.8, -1.7, -J45.bd - 2.2], [1.8, 1.6, -J45.bd - 0.4]), h: 0.075, frame: 'skin', skin: skinJoint(J45, 1) });
  PARTS.push({ m: 'osteo', k: 'osteo', sdf: osteoSdf, box: (() => { const [a0, b0] = boxOf(J[0].f, [-3.2, -2.0, -J[0].bd - 3.4], [3.2, 2.0, -J[0].bd - 0.3]), [a1, b1] = boxOf(J[1].f, [-3.2, -2.0, -J[1].bd - 3.4], [3.2, 2.0, -J[1].bd - 0.3]); return [a0.map((v, c) => min(v, a1[c])), b0.map((v, c) => max(v, b1[c]))]; })(), h: 0.085, frame: 'skin', skin: skinOsteo });
  PARTS.push({ m: 'musculo', k: 'musculo', sdf: (x, y, z) => mus().sdf(x, y, z), box: () => [mus().lo, mus().hi], h: 0.24, frame: 'skin', skin: skinAlong, stria: true });
}
const THIN = new Set(['flavo', 'flavo-esp', 'osteo', 'hernia', 'nucleo']);
function buildPart(i, fine) {
  const pt = PARTS[i];
  const [lo, hi] = typeof pt.box === 'function' ? pt.box() : pt.box;
  const { P, N, idx } = surfaceNets(pt.sdf, lo, hi, pt.h * (THIN.has(pt.k) ? min(fine, 1.12) : fine));
  const n = P.length / 3;
  const r = { i, m: pt.m, k: pt.k, frame: pt.frame, P, N, T: thickness(P, N, pt.sdf), O: occlusion(P, N, pt.sdf), idx, R: new Float32Array(n * 2) };
  if (pt.reg) {
    // regiões suaves: corpo (x) e facetas (y), pela distância de cada parte comparada ao resto da peça
    for (let v = 0; v < n; v++) {
      const [db, df, dNoBody, dNoFacet] = pt.reg(P[v * 3], P[v * 3 + 1], P[v * 3 + 2]);
      r.R[v * 2] = sm01(0.5 + (dNoBody - db) / 0.3);
      r.R[v * 2 + 1] = sm01(0.5 + (dNoFacet - df) / 0.3);
    }
  }
  if (pt.ann) {
    // lamelas do anel: fibras finas que cruzam em ângulo, só um tom (no atributo de oclusão)
    const j = pt.ann, c = [0, 0, 0];
    for (let v = 0; v < n; v++) {
      toL(j.f, P[v * 3], P[v * 3 + 1], P[v * 3 + 2], c);
      const ang = atan2(c[0] / j.bw, c[2] / j.bd), u = ang * 9;
      const l1 = abs(sin(u * 2.2 + c[1] * 4.2)), l2 = abs(sin(u * 2.2 - c[1] * 4.2));
      r.O[v] = min(1, r.O[v] + 0.16 * (1 - sm01(min(l1, l2) / 0.25)));
    }
  }
  if (pt.stria) { const M = mus(); for (let v = 0; v < n; v++) r.O[v] = min(1, r.O[v] + M.stria(P[v * 3], P[v * 3 + 1], P[v * 3 + 2])); }
  if (pt.skin) {
    const SI = new Uint16Array(n * 4), SW = new Float32Array(n * 4);
    let W = new Float32Array(n);
    const A = new Uint16Array(n), B = new Uint16Array(n);
    for (let v = 0; v < n; v++) { const [a, b, w] = pt.skin(P[v * 3], P[v * 3 + 1], P[v * 3 + 2]); A[v] = a; B[v] = b; W[v] = w; }
    // alisa o peso pela vizinhança da malha (sem degrau na pele quando a coluna dobra), só entre vértices do mesmo par
    if (pt.k === 'musculo') {
      const toU = (v) => A[v] + W[v];
      let U = new Float32Array(n); for (let v = 0; v < n; v++) U[v] = toU(v);
      const S = new Float32Array(n), Cn = new Float32Array(n);
      for (let it = 0; it < 6; it++) {
        S.fill(0); Cn.fill(0);
        for (let t = 0; t < idx.length; t += 3) { const a = idx[t], b = idx[t + 1], c = idx[t + 2]; S[a] += U[b] + U[c]; S[b] += U[a] + U[c]; S[c] += U[a] + U[b]; Cn[a] += 2; Cn[b] += 2; Cn[c] += 2; }
        const Un = new Float32Array(n); for (let v = 0; v < n; v++) Un[v] = Cn[v] ? U[v] * 0.4 + 0.6 * S[v] / Cn[v] : U[v]; U = Un;
      }
      for (let v = 0; v < n; v++) { const u = clamp01(U[v] / 5) * 5, a = min(Math.floor(u), 4); A[v] = a; B[v] = min(a + 1, 5); W[v] = u - a; }
    }
    for (let v = 0; v < n; v++) { SI[v * 4] = A[v]; SI[v * 4 + 1] = B[v]; SW[v * 4] = 1 - W[v]; SW[v * 4 + 1] = W[v]; }
    r.SI = SI; r.SW = SW;
  }
  return r;
}

/* O mesmo arquivo roda como Worker: calcula as malhas e devolve os buffers. */
const IN_WORKER = typeof WorkerGlobalScope !== 'undefined' && typeof self !== 'undefined' && self instanceof WorkerGlobalScope;
if (IN_WORKER) {
  self.onmessage = (e) => {
    const fine = e.data?.fine || 1;
    for (let i = 0; i < PARTS.length; i++) {
      const r = buildPart(i, fine);
      self.postMessage(r, [r.P.buffer, r.N.buffer, r.T.buffer, r.O.buffer, r.R.buffer, r.idx.buffer, ...(r.SI ? [r.SI.buffer, r.SW.buffer] : [])]);
    }
    self.postMessage({ done: true });
  };
}

/* ---------- Raízes nervosas: fios claros. Descem juntos no canal (cauda equina) e cada par sai pelo forame
   abaixo do pedículo da sua vértebra; a raiz de L5 passa atrás do disco L4-L5 (onde a hérnia encosta). ---------- */
// cada ponto: [osso, referencial, x, y, z] (referencial: 'v' vértebra, 'j' articulação abaixo dela, mistura dos dois ossos)
function rootPath(r, side) {
  // r: 0 = L1 ... 4 = L5, 5 = S1 (índice em V é 4 - r para L)
  const pts = [];
  const top = V[4], ord = r;   // as que saem antes ficam mais por fora no feixe
  const bx = (0.74 - 0.11 * ord) * side, bz = 0.22 * sin(ord * 1.7 + (side > 0 ? 0 : 1.3));
  pts.push(['v', 4, bx * 0.8, top.bh + 0.3, top.czc + bz * 0.8]);
  pts.push(['v', 4, bx * 0.9, top.bh - 0.5, top.czc + bz * 0.9]);
  const last = r < 5 ? 4 - r : 0;   // vértebra da saída
  for (let vi = 4; vi >= last; vi--) {
    const v = V[vi];
    if (vi === last && r < 5) pts.push(['v', vi, side * (v.cw - 0.3), 0.15, v.czc + 0.3]);
    else pts.push(['v', vi, bx, 0, v.czc + bz]);
    if (vi > last || r === 5) {
      const j = J[vi];   // articulação abaixo de V[vi]
      // no disco logo acima da própria vértebra: recesso lateral, atrás do disco
      if (vi - 1 === last && r < 5) pts.push(['j', vi, side * 0.98, 0.05, -j.bd - 0.96]);
      else pts.push(['j', vi, bx * 1.02, 0, -j.bd - 0.92 + bz]);
    }
  }
  if (r < 5) {
    const j = J[last];   // forame abaixo do pedículo de V[last]
    pts.push(['j', last, side * 1.32, 1.5, -j.bd - 0.62]);
    pts.push(['j', last, side * 1.95, 1.05, -j.bd - 0.42]);
    pts.push(['j', last, side * 2.7, 0.42, -j.bd - 0.1]);
    pts.push(['j', last, side * 3.3, -0.75, -j.bd + 0.45]);
    pts.push(['j', last, side * 3.65, -2.1, -j.bd + 1.05]);
  } else {
    pts.push(['s', 0, side * 0.62, 0.2, SAC.czc + 0.05]);
    pts.push(['s', 0, side * 1.1, -1.0, -2.0]);
    pts.push(['s', 0, side * 1.55, -1.45, -0.6]);
    pts.push(['s', 0, side * 1.68, -1.6, 0.9]);
    pts.push(['s', 0, side * 1.95, -2.6, 2.2]);
  }
  return pts;
}
const ROOTS = [];
for (let r = 0; r < 6; r++) for (const side of [-1, 1]) ROOTS.push({ r, side, pts: rootPath(r, side), hot: r === 4 && side === -1 });

/* ---------- Estruturas: vista da câmera e âncora do rótulo ---------- */
// view: [azimute (graus, de +Z para +X), polar (graus a partir de +Y), distância relativa]; anchor: [osso, ponto no mundo de repouso]
const J34 = J[2];
const STRUCTS = {
  corpo: { view: [-58, 86, 0.82], anchor: ['L3', toW(LV.L3.f, [-LV.L3.bw * 0.72, 0.1, LV.L3.bd * 0.62])] },
  disco: { view: [-48, 84, 0.78], anchor: ['J2', toW(J34.f, [-J34.bw * 0.7, 0, J34.bd * 0.6])] },
  facetas: { view: [-128, 78, 0.9], anchor: ['J1', toW(J45.f, facetLocal(J45, -1, J45.g.R + 0.3, 0.45, 0.1))] },
  raiz: { view: [-112, 82, 0.94], anchor: ['J1', toW(J45.f, [-2.75, 0.4, -J45.bd - 0.1])] },
  'ligamento-amarelo': { view: [-150, 66, 0.9], anchor: ['J2', toW(J34.f, [-0.7, 0.1, -J34.bd - 1.4])] },
  musculos: { view: [-146, 80, 0.98], anchor: ['L3', toW(LV.L3.f, [-2.6, 0, -LV.L3.bd - 3.6])] },
};
const VIEWS = { front: [0, 86], side: [-90, 86], back: [180, 84], home: [-118, 80] };   // home: perfil, um pouco por trás e de cima (lordose, forames, facetas e espinhosos à vista)
const CONDS = {
  hernia: { view: [-138, 74, 0.9], anchor: 'hernia', ghost: ['vert', 'flavo', 'osteo'], show: ['hernia'], warm: ['hernia'], text: 'Hérnia de disco em L4-L5: o núcleo passa por uma fissura do anel e encosta na raiz de L5.',
    title: 'Hérnia de disco', key: 'Em destaque: a hérnia de L4-L5 e a raiz de L5, onde ela encosta.', hint: 'Incline o tronco no controle: para a frente, a hérnia encosta mais na raiz; para trás, encosta menos.' },
  facetas: { view: [-132, 78, 1.0], anchor: 'J1', show: ['osteo'], warmFacet: ['L4', 'L5', 'S'], warm: ['osteo'], text: 'Desgaste das facetas em L4-L5 e L5-S1: a cartilagem afina e as bordas formam bicos de osso.',
    title: 'Desgaste das facetas', key: 'Em destaque: as facetas de L4-L5 e L5-S1, com os bicos de osso nas bordas.', hint: 'Arraste o modelo para ver as articulações de trás de outros ângulos.' },
  estenose: { view: [176, 20, 0.46], anchor: 'J1', hide: ['L1', 'L2', 'L3', 'L4', 'anel-2', 'anel-3', 'anel-4', 'nucleo-2', 'nucleo-3', 'nucleo-4', 'musculo', 'hernia'], hideFlavum: true, show: ['protrusao', 'flavo-esp', 'osteo'], warm: ['protrusao', 'flavo-esp', 'osteo'], text: 'Estenose em L4-L5, vista de cima: disco abaulado, ligamento amarelo espessado e bicos nas facetas apertam o canal.',
    title: 'Estenose do canal', key: 'Em destaque: o disco abaulado na frente, o ligamento amarelo espessado atrás e os bicos nas facetas dos lados. No meio, em fios claros, as raízes que descem pelo canal.', hint: 'As vértebras de cima ficam apagadas para o canal aparecer. Incline o tronco: para trás, o canal aperta mais; para a frente, se abre um pouco.' },
  lombalgia: { view: [-150, 80, 0.98], anchor: 'L3', show: ['musculo'], warm: ['musculo'], text: 'Lombalgia muscular: os músculos paravertebrais em sobrecarga ou contratura.',
    title: 'Lombalgia muscular', key: 'Em destaque: os músculos paravertebrais, dos dois lados da coluna.', hint: 'Os músculos ficam translúcidos para deixar ver os ossos por dentro.' },
};

/* ---------- Material de ônix (o mesmo do quadril e do joelho, com regiões por atributo e um realce azul das condições) ---------- */
const NOISE = /* glsl */`
varying vec3 vObj; varying vec3 vNObj; varying vec3 vVdObj; varying float vThick; varying float vWy; varying float vOcc; varying vec2 vReg;
uniform float uLig, uSel, uHover, uGhost, uGhostEdge, uVeinAmt, uScale, uSeed, uGlowAmt, uThick0, uDiff, uTau0, uDensK, uVeinW, uCloud, uRimK, uWarm;
uniform vec3 uBandDir, uAxis, uGlow, uMint, uCream, uHoney, uAmber, uSigma, uRimC, uBrass, uRegW, uHovW, uWarmW, uWarmC;
float kh3(vec3 p){ p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float kvn(vec3 x){ vec3 i = floor(x); vec3 f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(kh3(i), kh3(i + vec3(1,0,0)), f.x), mix(kh3(i + vec3(0,1,0)), kh3(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(kh3(i + vec3(0,0,1)), kh3(i + vec3(1,0,1)), f.x), mix(kh3(i + vec3(0,1,1)), kh3(i + vec3(1,1,1)), f.x), f.y), f.z); }
float kfbm4(vec3 p){ float a = 0.5, s = 0.0; for (int i = 0; i < 4; i++) { s += a * kvn(p); p = p * 2.03 + 7.1; a *= 0.5; } return s; }
float kfbm2(vec3 p){ return 0.5 * kvn(p) + 0.25 * kvn(p * 2.03 + 7.1) + 0.125; }
float kh1(float n){ return fract(sin(n * 127.1 + uSeed * 31.7) * 43758.5453); }
// ONYX-A<
vec3 gOnyxW;                                                          // dobra larga (vetor), medida na superfície e reaproveitada nas camadas fundas
float onyxT(vec3 p, float detail){
  // Ônix v5: camadas de depósito que cruzam a peça na diagonal (ao longo do eixo do osso davam cara de madeira),
  // curvas em volta de um "olho" perto da peça e dobradas por domain warp vetorial em duas escalas.
  vec3 q = p * uScale + vec3(uSeed, uSeed * 0.71, uSeed * 1.37);
  if (detail > 0.5) gOnyxW = vec3(kfbm2(q * 0.3), kfbm2(q * 0.3 + vec3(5.2, 1.3, 2.8)), kfbm2(q * 0.3 + vec3(9.7, 4.1, 7.3))) - 0.5;
  vec3 qw = q + gOnyxW * 3.2;
  float w2 = detail > 0.5 ? kvn(qw * 1.2 + 3.3) - 0.5 : 0.0;        // onda média (só na superfície)
  vec3 n = normalize(uAxis * 0.58 + uBandDir * 0.81);
  vec3 c = vec3(sin(uSeed * 1.9) * 2.8, cos(uSeed * 1.3) * 2.5, 1.6 + sin(uSeed) * 1.3);
  float t = (dot(qw, n) * 1.5 + length(qw - c) * 1.2 + w2 * 0.7) * 1.05;
  return t + 0.45 * sin(t * 0.53 + uSeed) + 0.26 * sin(t * 1.37 + 2.1);   // bandas finas e grossas, sem período
}
// cada banda: leitosa (a maioria), límpida (deixa passar mais luz, um pouco mais cinza por reflexo), creme, ou mel (rara)
vec4 onyxBand(float h){
  return h < 0.46 ? vec4(1.0, 0.99, 0.976, 0.05) : h < 0.72 ? vec4(0.90, 0.895, 0.875, -0.18) : h < 0.9 ? vec4(uCream, 0.22) : vec4(uHoney, 0.7);
}
vec3 onyxCol(float t, vec3 p, out float dens){
  // as bandas passam uma para a outra num degradê curto; algumas bordas têm um veio cristalino branco nítido e,
  // raramente, um fio mel fino (nunca mancha larga)
  float id = floor(t), f = fract(t), fw = max(fwidth(t), 1e-4);
  vec4 b = mix(onyxBand(kh1(id)), onyxBand(kh1(id + 1.0)), smoothstep(0.62, 0.98, f));
  b = mix(b, vec4(0.97, 0.962, 0.94, 0.08), smoothstep(0.25, 0.6, fw));   // longe da câmera: sem cintilar
  vec3 col = b.rgb;
  float hb = kh1(id * 1.91 + 4.0);
  float dpx = min(f, 1.0 - f) / fw;
  float ln = (1.0 - smoothstep(0.4, 1.4, dpx)) * (1.0 - smoothstep(0.15, 0.4, fw));
  float wv = ln * step(0.62, hb), av = ln * step(hb, 0.07) * uVeinAmt;
  col = mix(col, vec3(1.07, 1.065, 1.05), 0.9 * wv);
  col = mix(col, uAmber * 0.85, 0.5 * av);
  dens = max(0.0, 0.12 + b.a - 0.3 * wv + 0.4 * av);
  return col;
}
// >ONYX-A
float kmask(vec3 w){ return clamp(w.x + w.y * vReg.x + w.z * vReg.y, 0.0, 1.0); }
`;
function onyxMaterial(THREE, o) {
  const m = new THREE.MeshPhysicalMaterial({
    color: '#ffffff', roughness: o.roughness ?? 0.16, metalness: 0, envMapIntensity: o.env ?? 0.7,
    sheen: o.sheen ?? 0, sheenColor: new THREE.Color('#f1f4f7'), sheenRoughness: 0.6, transparent: true, opacity: 1,
  });
  const C = (c) => new THREE.Color(c);
  const u = {
    uLig: { value: o.lig ? 1 : 0 }, uSel: { value: 0 }, uHover: { value: 0 }, uGhost: { value: 0 }, uGhostEdge: { value: o.ghostEdge ?? 0.6 }, uVeinAmt: { value: o.veinAmt ?? 1 }, uGlowAmt: { value: o.glowAmt ?? 1 },
    uScale: { value: o.scale ?? 0.5 }, uSeed: { value: o.seed ?? 0 },
    uBandDir: { value: new THREE.Vector3(...nrm3(o.bandDir || [1, 0, 0.42])) }, uThick0: { value: o.thick0 ?? 0.8 }, uDiff: { value: o.diff ?? 0.46 }, uTau0: { value: o.tau0 ?? 0.2 }, uDensK: { value: o.densK ?? 0.6 }, uVeinW: { value: o.veinW ?? 0.02 }, uCloud: { value: o.cloud ?? 0.28 },
    uGlow: { value: C(o.glow || '#FFE2B8').multiplyScalar(o.glowK ?? 1.45) }, uMint: { value: C('#8db4d6') },
    uCream: { value: C(o.cream || '#FBF7EE') }, uHoney: { value: C(o.honey || '#EADBBF') }, uAmber: { value: C(o.amber || '#C09A62') },
    uSigma: { value: new THREE.Vector3(...(o.sigma || [0.06, 0.12, 0.26])) },
    uAxis: { value: new THREE.Vector3(...nrm3(o.axis || [0, 1, 0])) }, uRimK: { value: o.rimK ?? (o.lig ? 0.22 : 0.75) }, uRimC: { value: C('#dbe7f1') }, uBrass: { value: C('#b7bfc4') },
    uRegW: { value: new THREE.Vector3(1, 0, 0) }, uHovW: { value: new THREE.Vector3(1, 0, 0) }, uWarmW: { value: new THREE.Vector3(1, 0, 0) }, uWarm: { value: 0 }, uWarmC: { value: C('#4f83ae') },
  };
  m.userData.u = u;
  m.userData.alpha = o.alpha ?? 1;
  m.customProgramCacheKey = () => 'pastore-onyx-spine-1';
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, u);
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aThick; attribute float aOcc; attribute vec2 aReg;\nvarying vec3 vObj; varying vec3 vNObj; varying vec3 vVdObj; varying float vThick; varying float vWy; varying float vOcc; varying vec2 vReg;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vObj = position; vNObj = normal; vThick = aThick; vOcc = aOcc; vReg = aReg;
        vWy = (modelMatrix * vec4(position, 1.0)).y;
        vVdObj = position - transpose(mat3(modelMatrix)) * (cameraPosition - modelMatrix[3].xyz);`);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>\n${NOISE}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        vec3 kV = normalize(vVdObj), kNo = normalize(vNObj);
        float kTh = vThick > 0.001 ? vThick : uThick0;
// ONYX-B<
        vec3 kRd = normalize(kV - kNo * 0.55);                 // raio que entra na pedra (refratado)
        float kD0, kD1, kD2;
        vec3 kP1 = vObj + kRd * min(0.8, kTh * 0.35), kP2 = vObj + kRd * min(2.2, kTh * 0.75);
        vec3 kC0 = onyxCol(onyxT(vObj, 1.0), vObj, kD0);
        vec3 kC1 = onyxCol(onyxT(kP1, 0.0), kP1, kD1);
        vec3 kC2 = onyxCol(onyxT(kP2, 0.0), kP2, kD2);
        kC0 = mix(kC0, vec3(dot(kC0, vec3(0.3, 0.59, 0.11))) * vec3(1.0, 0.99, 0.97), 0.65);   // o mel fica no fundo: na superfície só a sombra dele
        kC1 = mix(kC1, vec3(dot(kC1, vec3(0.3, 0.59, 0.11))) * vec3(1.0, 0.985, 0.96), 0.3);
        // superfície polida leitosa; o desenho forte vem das bandas vistas mais fundo (paralaxe do raio refratado)
        vec3 kMilk = vec3(1.0, 0.99, 0.976);
        vec3 kStone = mix(kMilk, kC0, 0.6) * 0.34 + kC1 * 0.36 + kC2 * vec3(1.0, 0.97, 0.92) * 0.30;
        float kDens = kD0 * 0.3 + kD1 * 0.36 + kD2 * 0.34;
        // névoa leitosa em nuvens (como o balcão) e veios cristalinos finos que cortam as bandas
        vec3 kQc = vObj * uScale * 1.6 + uSeed * 1.7 + 11.0 + gOnyxW;
        float kCl = smoothstep(0.45, 0.78, kfbm2(kQc));
        kStone = mix(kStone, kMilk, uCloud * 1.5 * kCl);
        kDens *= 1.0 - 0.5 * kCl;
        float kXr = abs(kvn(vObj * uScale * 2.4 + vec3(uSeed, 2.0, 5.0) + gOnyxW * 2.0) - 0.5);
        float kXv = (1.0 - smoothstep(0.0, fwidth(kXr) * 1.3 + 0.004, kXr)) * smoothstep(0.5, 0.72, kvn(vObj * uScale * 0.5 + uSeed + 2.0));
        kStone = mix(kStone, vec3(1.07, 1.06, 1.04), 0.6 * kXv * (1.0 - uLig));
        kDens *= 1.0 - 0.45 * kXv;
        kStone = mix(vec3(dot(kStone, vec3(0.333))), kStone, uVeinAmt);
        kStone = mix(kStone, uCream, uLig * 0.85);              // ligamentos e tendões: marfim liso, sem os estratos da pedra
// >ONYX-B
        float kSelM = uSel * kmask(uRegW);
        float kHovM = uHover * kmask(uHovW);
        float kWarmM = uWarm * kmask(uWarmW);
        float kAo = 1.0 - 0.62 * vOcc;
        float kCore = smoothstep(1.4, 4.0, kTh) * (1.0 - uLig);   // miolo espesso um pouco mais escuro (profundidade)
        float kNv = clamp(abs(dot(kNo, kV)), 0.0, 1.0);
        kStone = mix(kStone, kStone * vec3(1.0, 0.78, 0.56), 0.8 * kWarmM);
        vec3 kBase = kStone * uDiff * 0.6 * kAo * (1.0 - 0.3 * kCore * kNv);
        diffuseColor.rgb = mix(kBase, mix(uMint * 0.85, kBase * uMint * 1.9, 0.5), kSelM * 0.8);   // azul claro sobre a pedra (as faixas e a sombra continuam)`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = clamp(roughnessFactor + 0.08 * kDens, 0.05, 1.0);')
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        vec3 kv = normalize(vViewPosition);
// ONYX-C<
        float kNdv = clamp(abs(dot(normal, kv)), 0.0, 1.0);
        float kFres = pow(1.0 - kNdv, 2.0);
        float kThin = 1.0 - smoothstep(0.4, 3.0, kTh);
        // luz que atravessa a pedra (Beer-Lambert com a espessura): parte fina branca e quente, miolo mel; bandas densas seguram
        vec3 kTr = exp(-uSigma * (kTh * (uTau0 + 1.25 * uDensK * kDens) + 2.4 * kDens));
        vec3 kLb = normalize(vec3(-0.35, 0.5, -1.0));          // luz atrás do modelo (espaço de vista)
        float kBack = pow(clamp(dot(-normal, kLb) * 0.5 + 0.5, 0.0, 1.0), 1.4);
        float kUnder = 1.0 + 0.35 * clamp(0.25 - vWy / 14.0, 0.0, 1.0); // mais quente embaixo, como o balcão iluminado
        vec3 kGlow = uGlow * kTr * mix(vec3(1.0), kStone * kStone * 1.1, 0.6) * (0.3 + 0.95 * kBack) * kUnder * (0.5 + 0.9 * kFres) * (1.0 - 0.5 * vOcc);
        kGlow += uLig * kFres * vec3(0.10, 0.12, 0.15);           // brilho perolado na borda das fibras
        kGlow += uGlow * 0.2 * kThin * kTr * (1.0 - uLig);        // parte fina: a luz atravessa e clareia
        kGlow *= 1.2 * (1.0 - 0.38 * kCore * kNv);
        // contraluz na borda fina: mel claro, como o balcão aceso visto de lado
        kGlow += uRimC * uRimK * pow(1.0 - kNdv, 1.8) * (0.25 + 0.75 * kThin) * (1.0 - 0.6 * vOcc);
// >ONYX-C
        totalEmissiveRadiance += (1.0 - 0.78 * kSelM) * uGlowAmt * kGlow;
        totalEmissiveRadiance += uWarmC * kWarmM * (0.22 + 0.7 * kFres) * (1.0 - kSelM);
        totalEmissiveRadiance += uMint * (kSelM * (0.22 + 0.9 * kFres) + kHovM * (0.06 + 0.55 * kFres));
        totalEmissiveRadiance = mix(totalEmissiveRadiance, vec3(0.78, 0.86, 0.95) * (0.08 + 0.9 * kFres), uGhost * 0.85);
        diffuseColor.a *= mix(1.0, 0.03 + uGhostEdge * kFres * kFres, uGhost);`);
  };
  return m;
}

/* ---------- Utilidades ---------- */
const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const nextFrame = () => new Promise((r) => requestAnimationFrame(() => r()));
const FLEX_MIN = -20, FLEX_MAX = 45;
const SHARE = [0.26, 0.24, 0.2, 0.16, 0.14];   // parte da flexão em cada segmento: L5-S1, L4-L5, L3-L4, L2-L3, L1-L2
const phaseText = (d) => (d <= -12 ? 'Extensão, inclinando o tronco para trás' : d < -2 ? 'Leve extensão' : d <= 2 ? 'Em pé, coluna neutra' : d <= 22 ? 'Leve flexão, como ao se inclinar' : 'Flexão, como ao pegar algo no chão');
const degText = (d) => (d < 0 ? `${-d} ${d === -1 ? 'grau' : 'graus'} de extensão` : `${d} ${d === 1 ? 'grau' : 'graus'} de flexão`);

function grainHole(vp) {
  const b = document.body; let on = false, raf = 0;
  const put = () => {
    raf = 0; if (!on) return;
    const r = vp.getBoundingClientRect(), s = b.style;
    s.setProperty('--gh-x', `${r.left + 12}px`); s.setProperty('--gh-y', `${r.top + 12}px`);
    s.setProperty('--gh-w', `${Math.max(0, r.width - 24)}px`); s.setProperty('--gh-h', `${Math.max(0, r.height - 24)}px`);
  };
  const req = () => { if (on && !raf) raf = requestAnimationFrame(put); };
  addEventListener('scroll', req, { passive: true }); addEventListener('resize', req);
  new ResizeObserver(req).observe(vp);
  new IntersectionObserver(([e]) => {
    on = e.isIntersecting;
    if (on) { b.__grainHole = vp; b.classList.add('grain-hole'); put(); } else if (b.__grainHole === vp) b.classList.remove('grain-hole');
  }).observe(vp);
}
function hasWebGL2() {
  const C = window.COE;
  if (C && typeof C.webgl2 === 'function') return C.webgl2();   // 3D leve: a detecção única do main.js (sem outro contexto)
  try { const c = document.createElement('canvas'); return !!c.getContext('webgl2'); } catch { return false; }
}
async function warmPmrem(THREE, renderer, pmrem, envScene) {
  if (!renderer.compileAsync || typeof pmrem._allocateTargets !== 'function' || typeof pmrem._setSize !== 'function') return;
  const mats = [], own = pmrem._compileMaterial;
  pmrem._compileMaterial = (m) => { if (m) mats.push(m); };
  let rt;
  try { pmrem._setSize(256); rt = pmrem._allocateTargets(); } finally { pmrem._compileMaterial = own; }
  const warm = new THREE.Scene();
  const box = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial({ side: THREE.BackSide, depthWrite: false, depthTest: false }));
  warm.add(box);
  if (pmrem._blurMaterial) mats.push(pmrem._blurMaterial);
  for (const m of new Set(mats)) warm.add(new THREE.Mesh(pmrem._lodPlanes?.[0] || new THREE.PlaneGeometry(), m));
  for (const o of envScene.children) warm.add(new THREE.Mesh(o.geometry, o.material));
  const cam = new THREE.PerspectiveCamera(90, 1, 0.1, 100);
  const prev = renderer.getRenderTarget();
  renderer.setRenderTarget(pmrem._pingPongRenderTarget || rt || null);
  let p;
  try { p = renderer.compileAsync(warm, cam); } finally { renderer.setRenderTarget(prev); }
  await p;
  rt?.dispose?.(); box.geometry.dispose(); box.material.dispose();
}

export default async function init(el) {
  const $ = (s) => el.querySelector(s);
  const $$ = (s) => [...el.querySelectorAll(s)];
  const P = window.Pastore || {};
  const reduce = typeof P.reduceMotion === 'function' ? P.reduceMotion() : matchMedia('(prefers-reduced-motion: reduce)').matches;
  const radios = $$('input[name="spine-structure"]');
  const panels = $$('[data-s-panel]');
  const clearBtn = $('[data-s-clear]');
  const viewport = $('[data-s-viewport]');
  const drawer = $('[data-s-drawer]');
  if (drawer && matchMedia('(max-width: 699px)').matches) drawer.open = false;
  // Rodada site-enxuto (17/12/2026): o controle de movimento fica atrás de "Medir o movimento" no celular; no computador, aberto.
  const medir = $('[data-s-medir]');
  if (medir) medir.open = !matchMedia('(max-width: 699px)').matches;
  const status = $('[data-s-status]');
  // Pacote 6 (03/12/2026): "Comece pelo que você sente". Cada sintoma escolhe a estrutura da lista; depois da escolha,
  // a ficha vem para a tela só quando está fora dela (como block: 'nearest', descontando o cabeçalho e o índice fixo).
  const sints = $$('[data-s-sint]');
  const safeTop = () => {
    let t = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--header-h')) || 76;
    for (const e of document.querySelectorAll('.toc-m')) { const r = e.getBoundingClientRect(), pos = getComputedStyle(e).position; if ((pos === 'sticky' || pos === 'fixed') && r.top <= t + 1 && r.bottom > t) t = r.bottom; }
    return t + 12;
  };
  const revealPanel = (panel) => requestAnimationFrame(() => {
    if (!panel || !panel.getClientRects().length) return;
    const r = panel.getBoundingClientRect(), top = safeTop(), bottom = innerHeight - (() => { const w = document.getElementById('waBar'); if (!w || !w.classList.contains('is-on')) return 16; const q = w.getBoundingClientRect(); return q.top < innerHeight && q.height ? innerHeight - q.top + 12 : 16; })();   // desconta a barra do WhatsApp do celular
    let d = 0;
    if (r.top < top) d = r.top - top;
    else if (r.bottom > bottom) d = Math.min(r.bottom - bottom, r.top - top);
    if (abs(d) > 8) scrollBy({ top: d, behavior: reduce ? 'auto' : 'smooth' });
  });
  let api = null;

  const announce = document.createElement('p');
  announce.className = 'sr-only'; announce.setAttribute('role', 'status');
  el.append(announce);
  const showPanel = (key, fromList = false) => {
    panels.forEach((p) => p.classList.toggle('is-active', p.dataset.sPanel === (key || 'intro')));
    if (clearBtn) clearBtn.hidden = !key;
    el.dataset.sSelected = key || '';
    sints.forEach((b) => b.setAttribute('aria-pressed', String(!!key && b.dataset.sSint === key)));
    if (fromList && key && !matchMedia('(max-width: 699px)').matches) revealPanel(panels.find((x) => x.dataset.sPanel === key));
    const name = key && radios.find((r) => r.value === key)?.closest('label')?.querySelector('.spine3d__name')?.firstChild?.textContent.trim();
    announce.textContent = name ? `${name}: detalhes logo abaixo da lista` : '';
    if (fromList && key && matchMedia('(max-width: 699px)').matches) {
      if (el.dataset.sMode === '3d' && viewport) {
        const head = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--header-h')) || 76;
        requestAnimationFrame(() => { const top = viewport.getBoundingClientRect().top + scrollY - head - 12; if (abs(top - scrollY) > 40) scrollTo({ top, behavior: reduce ? 'auto' : 'smooth' }); el.__sChip?.(key); });
      } else {
        const panel = panels.find((p) => p.dataset.sPanel === key);
        revealPanel(panel);
      }
    }
  };
  radios.forEach((r) => r.addEventListener('change', () => { if (r.checked) { const fromModel = !!el.__sCanvasPick; showPanel(r.value, !fromModel && !el.__sSintPick); api?.select(r.value); } }));
  const clear = () => { radios.forEach((r) => { r.checked = false; }); showPanel(null); el.__sChip?.(null); api?.select(null); };
  clearBtn?.addEventListener('click', () => { clear(); radios[0]?.focus(); });
  showPanel(radios.find((r) => r.checked)?.value);
  sints.forEach((b) => b.addEventListener('click', () => {
    const r = radios.find((x) => x.value === b.dataset.sSint);
    if (!r) return;
    if (!r.checked) { el.__sSintPick = true; try { r.checked = true; r.dispatchEvent(new Event('change', { bubbles: true })); } finally { el.__sSintPick = false; } }
    el.__sChip?.(null);
    revealPanel(panels.find((x) => x.dataset.sPanel === r.value));
  }));

  // A gravura (o pôster) pinta antes de qualquer trabalho pesado, e a transição de quem montou o módulo termina. Na vitrine
  // da home o módulo monta logo depois do clique na troca: sem esta espera, a moldura ficava vazia e a pílula da troca
  // congelava no meio da passagem (rótulos ilegíveis) enquanto o contexto WebGL, o three.js e os shaders ocupavam a página.
  const still = $('.spine3d__still img');
  const stillFirst = async () => {
    if (still && !still.complete) { still.loading = 'eager'; await Promise.race([still.decode().catch(() => {}), new Promise((r) => setTimeout(r, 1500))]); }
    await nextFrame(); await nextFrame();
    await new Promise((r) => setTimeout(r, 380));
  };
  await stillFirst();
  if (!hasWebGL2()) { el.dataset.sMode = 'static'; return; }

  const start = async (pedido = false) => {
    el.dataset.sMode = 'loading';
    if (status) status.textContent = 'Montando o modelo 3D';
    try {
      api = await build(el, { reduce, status, pedido });
      const show = async () => {
        const cur0 = radios.find((r) => r.checked)?.value;
        if (cur0) api.select(cur0, { instant: true });   // a câmera já no enquadramento final antes de o canvas aparecer
        await nextFrame(); await nextFrame();
        el.dataset.sMode = '3d';
        el.spine3d = { ...api, select: (k, o) => {
          const r = radios.find((x) => x.value === k);
          radios.forEach((x) => { x.checked = x === r; });
          showPanel(r ? k : null);
          api.select(r ? k : null, o);
        } };
        if (el.__sPendingCond) { api.condition(el.__sPendingCond); el.__sPendingCond = null; }
        if (status) status.textContent = '';
      };
      // 3D leve: a sonda achou a placa lenta demais (< 15 fps). O modelo fica pronto atrás da gravura e só aparece pelo "Ver em 3D".
      if (api.nivel === 'gravura') {
        const b = api; api = null; el.dataset.sMode = 'static'; if (status) status.textContent = '';
        el.spine3d = { ...el.spine3d, nivel: b.nivel, sondaFps: b.sondaFps, _three: b._three };   // testes: o nível e a medida da sonda
        if (P.oferecer3d?.(el, $('[data-s-open]'), () => { api = b; return show().then(() => { viewport?.focus({ preventScroll: true }); return true; }).catch((err) => { el.dataset.sMode = 'static'; console.warn('[spine3d] ficou a gravura estática:', err); return false; }); })) return;
        api = b;
      }
      await show();
      return true;
    } catch (err) {
      el.dataset.sMode = 'static';
      if (status) status.textContent = '';
      console.warn('[spine3d] ficou a gravura estática:', err);
      return false;
    }
  };
  // Antes do 3D, um pedido de condição (vindo da página) fica guardado e é aplicado quando o modelo montar.
  el.spine3d = { start, condition: (k) => { el.__sPendingCond = k; } };

  // 3D leve (docs/site-enxuto.md): WebGL sem placa de vídeo (renderização por software). O three.js nem baixa; fica a
  // gravura com "Ver em 3D", e o 3D só monta se a pessoa pedir (já na densidade 1).
  if (!reduce && typeof P.gpuLenta === 'function' && P.gpuLenta() && P.oferecer3d(el, $('[data-s-open]'), async () => { const ok = await start(true); if (ok) viewport?.focus({ preventScroll: true }); return ok; })) {
    return;
  }
  if (reduce) {
    const open = $('[data-s-open]');
    if (open) {
      open.hidden = false;
      open.addEventListener('click', async () => { open.hidden = true; await start(true); viewport?.focus({ preventScroll: true }); }, { once: true });
    }
    return;
  }
  await start();
}

/* Malhas: pede ao Worker; se ele falhar, calcula aqui (uma peça por quadro). */
function meshesFrom(fine, onPart) {
  return new Promise((resolve) => {
    let got = 0, fellBack = false;
    const local = async (from) => {
      if (fellBack) return; fellBack = true;
      for (let i = from; i < PARTS.length; i++) { onPart(buildPart(i, fine)); await nextFrame(); }
      resolve();
    };
    let w;
    try { w = new Worker(import.meta.url, { type: 'module' }); } catch { local(0); return; }
    const timer = setTimeout(() => { w.terminate(); local(got); }, 30000);
    w.onmessage = (e) => {
      if (fellBack) return;
      if (e.data.done) { clearTimeout(timer); w.terminate(); resolve(); return; }
      got++; onPart(e.data);
    };
    w.onerror = (e) => { e.preventDefault?.(); clearTimeout(timer); w.terminate(); local(got); };
    w.postMessage({ fine });
  });
}

async function build(el, { reduce, status, pedido = false }) {
  const coarse = matchMedia('(pointer: coarse)').matches;
  const fine = coarse || innerWidth < 700 ? 1.3 : 1;
  const parts = [];
  let hz = 60;
  (async () => { const t = []; let l = await new Promise(requestAnimationFrame); for (let i = 0; i < 24; i++) { const n = await new Promise(requestAnimationFrame); t.push(n - l); l = n; } t.sort((a, b) => a - b); hz = clamp(1000 / t[t.length >> 1], 30, 240); })();
  const t0 = performance.now();
  const meshP = meshesFrom(fine, (r) => parts.push(r));
  // O three.js só baixa depois do load; na abertura, espera a primeira interação (ou 6 s): a gravura é o pôster.
  if (document.readyState !== 'complete') await new Promise((r) => addEventListener('load', r, { once: true }));
  if (!navigator.userActivation?.hasBeenActive) {
    const msg = status?.textContent; if (status) status.textContent = '';
    await new Promise((res) => {
      const evs = ['pointerdown', 'pointermove', 'wheel', 'scroll', 'keydown', 'touchstart'];
      let t = 0;
      const go = () => { evs.forEach((e) => removeEventListener(e, go, true)); clearTimeout(t); res(); };
      evs.forEach((e) => addEventListener(e, go, { capture: true, passive: true }));
      t = setTimeout(go, 6000);
    });
    if (status) status.textContent = msg || '';
  }
  const [THREE, { OrbitControls }] = await Promise.all([
    import(`${VENDOR}three.module.min.js`),
    import(`${VENDOR}three-addons/OrbitControls.js`),
  ]);
  const $ = (s) => el.querySelector(s);
  const $$ = (s) => [...el.querySelectorAll(s)];
  const viewport = $('[data-s-viewport]');
  const overlay = $('[data-s-overlay]');
  const debug = /[?&]debug\b/.test(location.search);
  const radios = $$('input[name="spine-structure"]');
  const NAMES = Object.fromEntries(radios.map((r, i) => [r.value, { n: i + 1, name: r.closest('label').querySelector('.spine3d__name').childNodes[0].textContent.trim() }]));

  /* Renderizador */
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance', preserveDrawingBuffer: /[?&]still\b/.test(location.search) });
  const maxDpr = coarse ? 1.5 : 1.25;
  let dpr = Math.min(window.devicePixelRatio || 1, maxDpr);
  renderer.setPixelRatio(dpr);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.9;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.setClearColor(0x000000, 0);
  const canvas = renderer.domElement;
  canvas.className = 'spine3d__canvas';
  canvas.setAttribute('aria-hidden', 'true');

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(28, 1, 1, 400);

  const pmrem = new THREE.PMREMGenerator(renderer);
  const envScene = new THREE.Scene();
  envScene.background = new THREE.Color('#0b1b2a');
  const panel = (w, h, rgb, p, look = [0, 0, 0]) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(...rgb), side: THREE.DoubleSide }));
    m.position.set(...p); m.lookAt(...look); envScene.add(m);
  };
  panel(5, 0.9, [9, 7.4, 5.2], [3, 9, 7]);
  panel(0.6, 6, [3.2, 2.6, 1.8], [-8, 2, 5]);
  panel(10, 1.2, [1.6, 1.0, 0.5], [0, -8, 3]);
  panel(0.5, 4, [0.4, 1.3, 0.95], [8, 1, -6]);
  try { await warmPmrem(THREE, renderer, pmrem, envScene); } catch { /* compila no fromScene */ }
  const env = pmrem.fromScene(envScene, 0.02).texture;
  scene.environment = env;
  envScene.traverse((o) => { o.geometry?.dispose(); o.material?.dispose(); });
  pmrem.dispose();

  scene.add(new THREE.HemisphereLight(0xf1f4f7, 0x0b1b2a, 0.14));
  const key = new THREE.DirectionalLight(0xf1f4f7, 2.1); key.position.set(-12, 9, 6); scene.add(key);
  const rim = new THREE.DirectionalLight(0x9aa6ae, 1.5); rim.position.set(10, 5, -10); scene.add(rim);
  const rim2 = new THREE.DirectionalLight(0x8db4d6, 0.35); rim2.position.set(-10, 2, -8); scene.add(rim2);
  const bounce = new THREE.DirectionalLight(0xc9dbea, 0.55); bounce.position.set(0, -9, 6); scene.add(bounce);
  // a luz-chave acompanha a câmera (de cima e do lado dela): a coluna é vista de muitos lados e de cima na estenose
  const keyOff = new THREE.Vector3();

  /* Hierarquia: rig > grupo de cada vértebra (matriz = movimento desde o repouso) */
  const rig = new THREE.Group(); scene.add(rig);
  const VG = Object.fromEntries(BONE_KEYS.map((k) => { const g = new THREE.Group(); g.matrixAutoUpdate = false; rig.add(g); return [k, g]; }));
  const herniaG = new THREE.Group(); herniaG.matrixAutoUpdate = false; rig.add(herniaG);
  const skBones = BONE_KEYS.map(() => { const b = new THREE.Bone(); b.matrixAutoUpdate = false; rig.add(b); return b; });
  const skeleton = new THREE.Skeleton(skBones);

  /* Materiais */
  // peças pequenas e finas: menos luz atravessando (senão viram gesso branco) e mais difuso para o relevo aparecer
  const BONE = { veinAmt: 1, roughness: 0.08, env: 0.7, cream: '#FBF8F1', honey: '#DBB073', amber: '#B98C55', glow: '#FFEBD0', scale: 0.32, glowAmt: 0.6, diff: 0.6 };
  const SEEDS = { S: 6.6, L5: 2.4, L4: 9.1, L3: 4.7, L2: 12.3, L1: 7.9 };
  const mats = {};
  for (const k of BONE_KEYS) {
    const f = k === 'S' ? SAC.f : LV[k].f;
    mats[k] = onyxMaterial(THREE, { ...BONE, seed: SEEDS[k], axis: [0, f.c, f.s], bandDir: [1, 0, 0.35] });
  }
  // disco: anel leitoso e translúcido (deixa ver o núcleo), núcleo em mel claro; hérnia e protrusão no mesmo tom do núcleo
  mats.anel = onyxMaterial(THREE, { cream: '#F6EEDD', honey: '#EAD8B5', amber: '#CDB287', sigma: [0.07, 0.13, 0.3], glow: '#FFEBD0', glowK: 1.25, veinAmt: 0.3, roughness: 0.14, scale: 1.1, alpha: 0.74, ghostEdge: 0.3, diff: 0.62, cloud: 0.4 });
  const NUC = { cream: '#F3DDB0', honey: '#E7C68A', amber: '#C99A55', sigma: [0.05, 0.1, 0.22], glow: '#FFD9A0', glowK: 1.35, veinAmt: 0.25, roughness: 0.2, scale: 1.4, diff: 0.7, sheen: 0.5, thick0: 0.5, ghostEdge: 0.3 };
  mats.nucleo = onyxMaterial(THREE, NUC);
  mats.hernia = onyxMaterial(THREE, { ...NUC, seed: 3.1 });
  mats.protrusao = onyxMaterial(THREE, { ...NUC, seed: 5.5, alpha: 0.9 });
  // ligamento amarelo: lâmina lisa num creme mais quente (o nome vem da cor)
  const LIG = { lig: true, ghostEdge: 0.2, cream: '#F1DFB4', honey: '#E6CE98', amber: '#C9A46A', sigma: [0.07, 0.12, 0.26], glow: '#FFE7C0', glowK: 1.0, glowAmt: 0.6, veinAmt: 0.4, scale: 0.8, roughness: 0.34, sheen: 0.7, thick0: 0.3, diff: 0.7 };
  mats.flavo = onyxMaterial(THREE, LIG);
  mats['flavo-esp'] = onyxMaterial(THREE, { ...LIG, seed: 2.2 });
  mats.osteo = onyxMaterial(THREE, { ...BONE, seed: 9.9, scale: 1.2 });
  mats.musculo = onyxMaterial(THREE, { ...BONE, seed: 3.3, alpha: 0.72, veinAmt: 0.4, scale: 0.7, roughness: 0.14, honey: '#EEDDBC', amber: '#C9A77A', cloud: 0.36, axis: [0, 1, 0], bandDir: [0, 0, 1] });
  mats.anel.userData.selAlpha = 0.78;
  mats.musculo.userData.selAlpha = 0.66;   // escolhidos, os músculos seguem translúcidos: a coluna aparece por dentro
  // fios claros (raízes): titânio fosco, pouco metálico (metal polido refletia o ambiente quente do osso e saía dourado); o da raiz comprimida tem um material próprio, que pode acender em azul
  const brass = (o = {}) => new THREE.MeshStandardMaterial({ color: '#c9d1d7', metalness: 0.25, roughness: 0.42, envMapIntensity: 0.55, emissive: '#000000', transparent: true, ...o });
  const wireMat = brass(), hotMat = brass();

  /* Raio X: só a borda acesa, para as peças fora de foco */
  const ghostMats = {};
  for (const [k, m] of Object.entries(mats)) {
    const edge = BONE_KEYS.includes(k) ? 0.5 : 0.3;
    ghostMats[k] = new THREE.ShaderMaterial({
      uniforms: { uAmt: { value: 0 }, uHov: { value: 0 }, uEdge: { value: edge }, uCol: { value: new THREE.Color('#dbe7f1') }, uMint: { value: new THREE.Color('#8db4d6') } },
      vertexShader: ['#include <common>', '#include <skinning_pars_vertex>', 'varying vec3 vN; varying vec3 vV;', 'void main() {',
        '#include <skinbase_vertex>', '#include <beginnormal_vertex>', '#include <skinnormal_vertex>', '#include <begin_vertex>', '#include <skinning_vertex>',
        '  vec4 mv = modelViewMatrix * vec4(transformed, 1.0); vN = normalize(normalMatrix * objectNormal); vV = -mv.xyz; gl_Position = projectionMatrix * mv; }'].join('\n'),
      fragmentShader: ['uniform float uAmt, uHov, uEdge; uniform vec3 uCol, uMint; varying vec3 vN; varying vec3 vV;',
        'void main() { float f = 1.0 - abs(dot(normalize(vN), normalize(vV))); f *= f;',
        '  vec3 c = mix(uCol, uMint, uHov) * (0.22 + 0.95 * f); gl_FragColor = vec4(c, (0.025 + uEdge * f + uHov * 0.15) * uAmt);',
        '#include <tonemapping_fragment>', '#include <colorspace_fragment>', '}'].join('\n'),
      transparent: true, depthWrite: false,
    });
  }
  const addGhost = (m, k) => {
    const g = m.isSkinnedMesh ? new THREE.SkinnedMesh(m.geometry, ghostMats[k]) : new THREE.Mesh(m.geometry, ghostMats[k]);
    g.renderOrder = 3; g.raycast = () => {}; g.frustumCulled = m.frustumCulled; m.add(g);
    if (m.isSkinnedMesh) g.bind(skeleton, m.bindMatrix);
    m.userData.ghost = g;
  };

  /* Malhas (do Worker) */
  const meshes = [];
  if (status) status.textContent = 'Montando o modelo 3D';
  await meshP;
  rig.updateMatrixWorld(true);
  const matOf = (r) => mats[BONE_KEYS.includes(r.m) ? r.m : r.k];
  for (const r of parts.sort((a, b) => a.i - b.i)) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(r.P, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(r.N, 3));
    g.setAttribute('aThick', new THREE.BufferAttribute(r.T, 1));
    g.setAttribute('aOcc', new THREE.BufferAttribute(r.O, 1));
    g.setAttribute('aReg', new THREE.BufferAttribute(r.R, 2));
    g.setIndex(new THREE.BufferAttribute(r.idx, 1));
    g.computeBoundingSphere();
    const mat = matOf(r);
    let m;
    if (r.SI) {
      g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(r.SI, 4)); g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(r.SW, 4));
      m = new THREE.SkinnedMesh(g, mat); m.frustumCulled = false;
      rig.add(m); rig.updateMatrixWorld(true); m.bind(skeleton); m.userData.skin = true;
    } else { m = new THREE.Mesh(g, mat); (r.frame === 'hernia' ? herniaG : VG[r.frame]).add(m); }
    m.userData.key = r.k; m.userData.mesh = r.m;
    const gk = BONE_KEYS.includes(r.m) ? r.m : r.k;
    addGhost(m, gk);
    meshes.push(m);
  }
  const buildMs = performance.now() - t0;
  const meshByName = Object.fromEntries(meshes.map((m) => [m.userData.mesh, m]));

  /* Raízes: tubos refeitos a cada pose */
  const WS = 64, WR = 8;
  const wireGeo = (count) => {
    const g = new THREE.BufferGeometry(), vc = count * (WS * WR + 2);
    const dyn = (n) => new THREE.BufferAttribute(new Float32Array(vc * n), n).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('position', dyn(3)); g.setAttribute('normal', dyn(3));
    const idx = [];
    for (let w = 0; w < count; w++) {
      const b = w * (WS * WR + 2);
      for (let i = 0; i < WS - 1; i++) for (let r = 0; r < WR; r++) { const a = b + i * WR + r, c = b + i * WR + ((r + 1) % WR); idx.push(a, c, a + WR, c, c + WR, a + WR); }
      for (let r = 0; r < WR; r++) { const n = (r + 1) % WR; idx.push(b + WS * WR, b + n, b + r, b + WS * WR + 1, b + (WS - 1) * WR + r, b + (WS - 1) * WR + n); }
    }
    g.setIndex(idx);
    return g;
  };
  const coldRoots = ROOTS.filter((r) => !r.hot), hotRoots = ROOTS.filter((r) => r.hot);
  const wireMesh = new THREE.Mesh(wireGeo(coldRoots.length), wireMat), hotMesh = new THREE.Mesh(wireGeo(hotRoots.length), hotMat);
  for (const [m, list] of [[wireMesh, coldRoots], [hotMesh, hotRoots]]) { m.frustumCulled = false; m.userData.key = 'raiz'; m.userData.mesh = 'raiz'; m.userData.list = list; rig.add(m); meshes.push(m); }

  /* Pose: flexão distribuída entre os segmentos; cada vértebra gira em torno de um eixo no terço de trás do disco */
  let flex = 0;
  const D = Object.fromEntries(BONE_KEYS.map((k) => [k, new THREE.Matrix4()]));
  const PIV = J.slice(0, 5).map((j) => new THREE.Vector3(...toW(j.f, [0, 0, -j.bd * 0.35])));
  const mT = new THREE.Matrix4(), mR = new THREE.Matrix4(), mTi = new THREE.Matrix4();
  const tmpV = new THREE.Vector3(), tmpA = new THREE.Vector3(), tmpB = new THREE.Vector3();
  const qa = new THREE.Quaternion(), qb = new THREE.Quaternion(), pa = new THREE.Vector3(), pb = new THREE.Vector3(), sc1 = new THREE.Vector3(1, 1, 1);
  const boneIdx = { S: 0, L5: 1, L4: 2, L3: 3, L2: 4, L1: 5 };
  // ponto de repouso -> pose atual, misturando dois ossos (a mistura das posições basta para os fios)
  const xform = (p, ia, ib, w, out) => {
    tmpA.set(...p).applyMatrix4(D[BONE_KEYS[ia]]);
    if (w <= 0 || ia === ib) return out.copy(tmpA);
    tmpB.set(...p).applyMatrix4(D[BONE_KEYS[ib]]);
    return out.copy(tmpA).lerp(tmpB, w);
  };
  // hérnia: entre L5 e L4, e mais para trás e maior com a flexão (o disco é apertado na frente e empurra o núcleo para trás)
  const hBase = new THREE.Vector3(...toW(J45.f, HERN_BASE)), hBack = new THREE.Vector3(...toW(J45.f, [0, -0.05, -1])).sub(new THREE.Vector3(...toW(J45.f, [0, 0, 0]))).normalize();
  const HERN_C = toW(J45.f, [-0.84, -0.1, -J45.bd - 0.52]);
  const hernM = new THREE.Matrix4();
  let hernPush = 0;
  const herniaCenter = new THREE.Vector3();
  const condAmt = { hernia: 0, facetas: 0, estenose: 0, lombalgia: 0 };   // 0 a 1, animado
  let cond = null;
  const applyPose = (deg) => {
    flex = clamp(deg, FLEX_MIN, FLEX_MAX);
    D.S.identity();
    let prev = D.S;
    for (let i = 0; i < 5; i++) {
      const p = PIV[i];
      mT.makeTranslation(p.x, p.y, p.z); mTi.makeTranslation(-p.x, -p.y, -p.z); mR.makeRotationX(flex * SHARE[i] * DEG);
      D[BONE_KEYS[i + 1]].copy(prev).multiply(mT).multiply(mR).multiply(mTi);
      prev = D[BONE_KEYS[i + 1]];
    }
    for (const k of BONE_KEYS) { VG[k].matrix.copy(D[k]); skBones[boneIdx[k]].matrix.copy(D[k]); }
    // hérnia: meio do caminho entre L5 e L4 (posição e rotação), empurrada para trás na flexão
    D.L5.decompose(pa, qa, tmpV); D.L4.decompose(pb, qb, tmpV);
    qa.slerp(qb, 0.5); pa.lerp(pb, 0.5);
    hernM.compose(pa, qa, sc1);
    hernPush = clamp(flex / 40, -0.5, 1);
    const k = 1 + 0.22 * hernPush;
    mT.makeTranslation(hBase.x, hBase.y, hBase.z); mTi.makeTranslation(-hBase.x, -hBase.y, -hBase.z);
    const ms = new THREE.Matrix4().makeScale(k, 1 + 0.06 * hernPush, k), mp = new THREE.Matrix4().makeTranslation(hBack.x * 0.26 * hernPush, hBack.y * 0.26 * hernPush, hBack.z * 0.26 * hernPush);
    herniaG.matrix.copy(hernM).multiply(mp).multiply(mT).multiply(ms).multiply(mTi);
    herniaCenter.set(...HERN_C).applyMatrix4(herniaG.matrix);
    rig.updateMatrixWorld(true);
    updateWires();
    centerTarget();
  };

  /* Fios: pontos de controle presos aos ossos, curva lisa, empurrados para fora da hérnia (quando ela aparece) e
     apertados no canal (estenose). */
  const ctl = new THREE.Vector3(), jLoc = [0, 0, 0];
  const S45 = new THREE.Vector3(...J45.f.o);
  const crPoint = (p0, p1, p2, p3, t) => { const t2 = t * t, t3 = t2 * t; return [0, 1, 2].map((i) => 0.5 * ((2 * p1[i]) + (-p0[i] + p2[i]) * t + (2 * p0[i] - 5 * p1[i] + 4 * p2[i] - p3[i]) * t2 + (-p0[i] + 3 * p1[i] - 3 * p2[i] + p3[i]) * t3)); };
  let contactP = new THREE.Vector3(), contactD = 9;
  const wirePts = (root) => {
    const C = root.pts.map(([kind, vi, x, y, z]) => {
      let w, ia, ib, wt;
      if (kind === 'v') { w = toW(V[vi].f, [x, y, z]); ia = ib = vi + 1; wt = 0; }
      else if (kind === 's') { w = toW(SAC.f, [x, y, z]); ia = ib = 0; wt = 0; }
      else { const j = J[vi]; w = toW(j.f, [x, y, z]); ia = vi; ib = vi + 1; wt = sm01((y + j.h * 0.5 + 0.6) / (j.h + 1.2)); }
      // estenose: no nível L4-L5, o feixe do canal é apertado (mais na extensão, menos na flexão)
      const st = condAmt.estenose * clamp(1 - flex / 60, 0.45, 1.35);
      if (st > 0.001) {
        toL(J45.f, w[0], w[1], w[2], jLoc);
        const inCanal = abs(jLoc[0]) < 1.25 && jLoc[2] < -J45.bd - 0.3 && jLoc[2] > -J45.bd - 1.9;
        if (inCanal) {
          const b = Math.exp(-(jLoc[1] * jLoc[1]) / 2.2) * st;
          jLoc[0] *= 1 - 0.5 * b; jLoc[2] += (-J45.bd - 0.95 - jLoc[2]) * 0.45 * b;
          w = toW(J45.f, jLoc);
        }
      }
      xform(w, ia, ib, wt, ctl);
      return [ctl.x, ctl.y, ctl.z];
    });
    const ext = [C[0].map((v, i) => 2 * v - C[1][i]), ...C, C[C.length - 1].map((v, i) => 2 * v - C[C.length - 2][i])];
    const segs = C.length - 1, pts = [];
    for (let s = 0; s < WS; s++) { const u = (s / (WS - 1)) * segs, i = min(Math.floor(u), segs - 1); pts.push(crPoint(ext[i], ext[i + 1], ext[i + 2], ext[i + 3], u - i)); }
    // hérnia: empurra o fio para fora do bojo (só a raiz que passa por ali)
    if (root.hot) {
      contactD = 9;
      const hr = 0.46 * (1 + 0.22 * hernPush) * condAmt.hernia;
      for (let s = 1; s < WS - 1; s++) {
        const p = pts[s], dx = p[0] - herniaCenter.x, dy = (p[1] - herniaCenter.y) * 1.25, dz = p[2] - herniaCenter.z, d = len3(dx, dy, dz);
        if (d < contactD) { contactD = d; contactP.set(p[0], p[1], p[2]); }
        const need = hr + 0.08;
        if (d < need && d > 1e-4 && hr > 0.01) { const k = (need - d) / d; p[0] += dx * k; p[1] += dy * k / 1.25; p[2] += dz * k; }
      }
      for (let it = 0; it < 2; it++) for (let s = 1; s < WS - 1; s++) for (let c = 0; c < 3; c++) pts[s][c] = pts[s][c] * 0.6 + (pts[s - 1][c] + pts[s + 1][c]) * 0.2;
    }
    return pts;
  };
  let rootCut = 0, cutStart = false;
  // estenose (vista de cima, vértebras de cima apagadas): as raízes que saem acima de L4-L5 somem; as que descem pelo
  // canal (L5 e S1) são cortadas num plano logo acima do disco, com a ponta cheia (cortes, não agulhas)
  const cutPts = (pts) => {
    cutStart = false;
    const a = condAmt.estenose;
    if (a < 0.002 || rootCut) return pts;
    const cy = 0.55 + 30 * (1 - sm01(a)), ys = pts.map((p) => toL(J45.f, p[0], p[1], p[2], jLoc)[1]);
    let i = ys.findIndex((y) => y < cy);
    if (i <= 0) return pts;
    const f = (ys[i - 1] - cy) / (ys[i - 1] - ys[i] || 1), start = lerp3(pts[i - 1], pts[i], f);
    const poly = [start, ...pts.slice(i)], L = [0];
    for (let k = 1; k < poly.length; k++) L.push(L[k - 1] + len3(poly[k][0] - poly[k - 1][0], poly[k][1] - poly[k - 1][1], poly[k][2] - poly[k - 1][2]));
    const out = []; let k = 0;
    for (let sI = 0; sI < WS; sI++) { const t = (sI / (WS - 1)) * L[L.length - 1]; while (k < poly.length - 2 && L[k + 1] < t) k++; out.push(lerp3(poly[k], poly[k + 1], clamp01((t - L[k]) / (L[k + 1] - L[k] || 1)))); }
    cutStart = true;
    return out;
  };
  const fillWire = (g, w, pts, r0) => {
    const pos = g.attributes.position.array, nor = g.attributes.normal.array, b = w * (WS * WR + 2);
    let prevN = null;
    for (let s = 0; s < WS; s++) {
      const a = pts[max(s - 1, 0)], c = pts[min(s + 1, WS - 1)], p = pts[s];
      let T = nrm3([c[0] - a[0], c[1] - a[1], c[2] - a[2]]);
      let Nn = prevN ? prevN : (abs(T[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0]);
      const d = Nn[0] * T[0] + Nn[1] * T[1] + Nn[2] * T[2];
      Nn = nrm3([Nn[0] - T[0] * d, Nn[1] - T[1] * d, Nn[2] - T[2] * d]); prevN = Nn;
      const B = [T[1] * Nn[2] - T[2] * Nn[1], T[2] * Nn[0] - T[0] * Nn[2], T[0] * Nn[1] - T[1] * Nn[0]];
      const u = s / (WS - 1), e = clamp01(min(cutStart ? 1 : u / 0.03, (1 - u) / 0.08));
      let rad = r0 * (0.5 + 0.5 * sqrt(1 - (1 - e) * (1 - e))) * (1 - 0.35 * sm01((u - 0.7) / 0.3));
      // estenose (vista de cima, vértebras de cima apagadas): os fios acima de L4-L5 somem, para o canal ficar à vista
      if (condAmt.estenose > 0.01 && rootCut) rad *= 1 - condAmt.estenose;
      for (let r = 0; r < WR; r++) {
        const th = (r / WR) * Math.PI * 2, cr = cos(th), sr = sin(th), o = (b + s * WR + r) * 3;
        const nx = Nn[0] * cr + B[0] * sr, ny = Nn[1] * cr + B[1] * sr, nz = Nn[2] * cr + B[2] * sr;
        pos[o] = p[0] + nx * rad; pos[o + 1] = p[1] + ny * rad; pos[o + 2] = p[2] + nz * rad;
        nor[o] = nx; nor[o + 1] = ny; nor[o + 2] = nz;
      }
    }
    for (const [end, s, sg] of [[WS * WR, 0, -1], [WS * WR + 1, WS - 1, 1]]) {
      const p = pts[s], q = pts[s - sg] || p, t = nrm3([p[0] - q[0], p[1] - q[1], p[2] - q[2]]), o = (b + end) * 3;
      pos[o] = p[0] + t[0] * r0 * 0.4; pos[o + 1] = p[1] + t[1] * r0 * 0.4; pos[o + 2] = p[2] + t[2] * r0 * 0.4;
      nor[o] = t[0]; nor[o + 1] = t[1]; nor[o + 2] = t[2];
    }
  };
  function updateWires() {
    for (const m of [wireMesh, hotMesh]) {
      m.userData.list.forEach((root, w) => { rootCut = root.r < 4 ? 1 : 0; fillWire(m.geometry, w, cutPts(wirePts(root)), root.r === 5 ? 0.09 : 0.078); });
      m.geometry.attributes.position.needsUpdate = true; m.geometry.attributes.normal.needsUpdate = true;
      m.geometry.computeBoundingSphere();
    }
  }

  /* Brilho do contato hérnia-raiz (sprite aditivo, visto através do osso) */
  const glowTex = (() => {
    const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d');
    const r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    r.addColorStop(0, 'rgba(225,236,246,1)'); r.addColorStop(0.35, 'rgba(141,180,214,.55)'); r.addColorStop(1, 'rgba(79,131,174,0)');
    g.fillStyle = r; g.fillRect(0, 0, 64, 64);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
  })();
  const contact = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: 0x8db4d6, blending: THREE.AdditiveBlending, transparent: true, depthTest: false, depthWrite: false, toneMapped: false, opacity: 0 }));
  contact.scale.setScalar(1.7); contact.renderOrder = 5; contact.visible = false; rig.add(contact);
  const paintContact = () => {
    const k = condAmt.hernia * clamp(0.35 + 0.65 * (flex + 5) / 45, 0.15, 1);
    contact.position.copy(contactP).lerp(herniaCenter, 0.35);
    contact.material.opacity = 0.9 * k; contact.visible = k > 0.01;
    contact.scale.setScalar(1.3 + 0.9 * clamp(flex / 45, 0, 1));
    hotMat.emissive.setRGB(0.22 * k, 0.40 * k, 0.62 * k);
  };

  /* Câmera e controles */
  const controls = new OrbitControls(camera, canvas);
  controls.enableZoom = false; controls.enablePan = false;
  controls.enableDamping = true; controls.dampingFactor = 0.08; controls.rotateSpeed = 0.75;
  controls.minPolarAngle = 14 * DEG; controls.maxPolarAngle = 160 * DEG;
  // centro do modelo: média dos corpos (acompanha a flexão), um pouco abaixo por causa do sacro
  const target0 = new THREE.Vector3();
  const REST_C = (() => { const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; for (const p of [...V.map((v) => v.f.o), toW(SAC.f, [0, -12.1, 3.6]), toW(V[4].f, [0, 1.3, 0]), toW(V[4].f, [0, 0, -V[4].bd - V[4].sp - 1.9])]) for (let c = 0; c < 3; c++) { lo[c] = min(lo[c], p[c]); hi[c] = max(hi[c], p[c]); } return lo.map((v, c) => (v + hi[c]) / 2); })();
  const centerTarget = () => {
    tmpV.set(...REST_C);
    const top = new THREE.Vector3(...LV.L2.f.o).applyMatrix4(D.L2).sub(new THREE.Vector3(...LV.L2.f.o));
    target0.copy(tmpV).addScaledVector(top, 0.45);
    target0.y += W < 520 ? 1.6 : 1.5;   // um pouco acima do centro: o alto de L1 fica livre da barra de vistas
  };
  let baseDist = 80;
  const sph = new THREE.Spherical();
  const setCam = (az, pol, dist, tgt) => {
    sph.set(dist, pol, az);
    camera.position.setFromSpherical(sph).add(tgt);
    controls.target.copy(tgt);
    camera.lookAt(tgt);
  };

  let exploring = !coarse;
  const exploreBtn = $('[data-s-explore]');
  const setExplore = (on) => {
    exploring = on;
    controls.enabled = on;
    canvas.style.touchAction = on ? 'none' : 'pan-y';
    viewport.classList.toggle('is-exploring', on && coarse);
    if (exploreBtn) { exploreBtn.setAttribute('aria-pressed', String(on)); $('[data-s-explore-label]').textContent = on ? 'Concluir' : 'Explorar em 3D'; }
  };
  setExplore(exploring);
  if (coarse && exploreBtn) { exploreBtn.hidden = false; exploreBtn.addEventListener('click', () => { setExplore(!exploring); stopIdle(); }); }

  viewport.prepend(canvas);
  viewport.tabIndex = 0;

  /* Estado de seleção, condições, raio X e animações */
  let selected = null, hovered = null;
  const matState = new Map();
  const STRUCT_OF = { vert: ['corpo', 'facetas'], anel: ['disco'], nucleo: ['disco'], hernia: ['disco'], protrusao: ['disco'], osteo: ['facetas'], flavo: ['ligamento-amarelo'], 'flavo-esp': ['ligamento-amarelo'], musculo: ['musculos'], raiz: ['raiz'] };
  const keyOfMat = (k) => (BONE_KEYS.includes(k) ? 'vert' : k);
  for (const [k, m] of Object.entries(mats)) matState.set(m, { mk: k, key: keyOfMat(k), sel: 0, selT: 0, hov: 0, hovT: 0, op: 0, opT: 0, warm: 0, warmT: 0, cv: 0, cvT: 0, intro: 1 });
  for (const m of [wireMat, hotMat]) matState.set(m, { mk: 'raiz', key: 'raiz', sel: 0, selT: 0, hov: 0, hovT: 0, op: 0, opT: 0, warm: 0, warmT: 0, cv: 1, cvT: 1, intro: 1 });
  const COND_ONLY = { hernia: ['hernia'], protrusao: ['estenose'], 'flavo-esp': ['estenose'], osteo: ['facetas', 'estenose'] };
  const inSel = (key, s) => !!s && (STRUCT_OF[key] || []).includes(s);
  // peças que ficam à vista (inteiras ou meio transparentes) junto da estrutura escolhida, para ela não boiar no vazio
  const CONTEXT = { corpo: { anel: 0, nucleo: 0 }, 'ligamento-amarelo': { vert: 0.5 } };
  const ghostFor = (st) => {
    const key = st.key;
    if (selected) return inSel(key, selected) ? 0 : (CONTEXT[selected]?.[key] ?? 1);
    if (cond) {
      const c = CONDS[cond];
      if (c.hide?.includes(st.mk)) return 2;
      if (c.ghost?.includes(key)) return 1;
      if (key === 'musculo') return c.show?.includes('musculo') ? 0 : 1;
      return 0;
    }
    return key === 'musculo' ? 1 : 0;   // em repouso os músculos ficam escondidos (sem raio X): a coluna à vista
  };
  const REG_W = { corpo: [0, 1, 0], facetas: [0, 0, 1] };
  const refreshTargets = () => {
    for (const [m, st] of matState) {
      st.selT = inSel(st.key, selected) ? 1 : 0;
      st.hovT = inSel(st.key, hovered) && hovered !== selected ? 1 : 0;
      const g = ghostFor(st);
      st.opT = min(g, 1); st.hide = g === 2;
      st.cvT = COND_ONLY[st.key] ? (cond && COND_ONLY[st.key].includes(cond) ? 1 : 0) : 1;
      const c = cond && CONDS[cond];
      st.warmT = c && (c.warm?.includes(st.mk) || c.warmFacet?.includes(st.mk)) ? 1 : 0;
      const u = m.userData.u;
      if (!u) continue;
      if (st.key === 'vert') {
        u.uRegW.value.set(...(REG_W[selected] || [1, 0, 0]));
        u.uHovW.value.set(...(REG_W[hovered] || [1, 0, 0]));
        u.uWarmW.value.set(...(c?.warmFacet?.includes(st.mk) ? [0, 0, 1] : [1, 0, 0]));
      }
    }
    // com a estenose, o ligamento amarelo fino dá lugar ao espessado
    const fl = matState.get(mats.flavo);
    if (cond && CONDS[cond].hideFlavum) { fl.opT = 1; fl.hide = true; }
    invalidate();
  };

  let fly = null;
  const flyTo = (az, pol, dist, tgt, instant, dur = 1100, fe = null) => {
    const from = { tgt: controls.target.clone(), sph: new THREE.Spherical().setFromVector3(camera.position.clone().sub(controls.target)) };
    if (instant || reduce) { setCam(az, pol, dist, tgt); fly = null; invalidate(); return; }
    let dAz = az - from.sph.theta; dAz = atan2(sin(dAz), cos(dAz));
    fly = { t0: performance.now(), dur, fe, from, to: { az: from.sph.theta + dAz, pol, dist, tgt: tgt.clone() } };
    invalidate();
  };
  const anchorWorld = (k, out) => {
    if (k === 'hernia') return out.copy(herniaCenter).applyMatrix4(rig.matrixWorld);
    if (k === 'J1') return out.set(...J45.f.o).applyMatrix4(D.L5).applyMatrix4(rig.matrixWorld);
    if (k === 'L3') return out.set(...LV.L3.f.o).applyMatrix4(D.L3).applyMatrix4(rig.matrixWorld);
    const a = STRUCTS[k].anchor, b = a[0];
    out.set(...a[1]);
    if (b === 'J1') { tmpA.copy(out).applyMatrix4(D.L5); tmpB.copy(out).applyMatrix4(D.L4); out.copy(tmpA).lerp(tmpB, 0.5); }
    else if (b === 'J2') { tmpA.copy(out).applyMatrix4(D.L4); tmpB.copy(out).applyMatrix4(D.L3); out.copy(tmpA).lerp(tmpB, 0.5); }
    else out.applyMatrix4(D[b]);
    return out.applyMatrix4(rig.matrixWorld);
  };
  const wTmp = new THREE.Vector3();
  const goTo = (k, instant) => {
    scene.updateMatrixWorld();
    if (!k) {
      if (cond) { const c = CONDS[cond]; const tgt = anchorWorld(c.anchor, wTmp).clone().multiplyScalar(cond === 'estenose' ? 0.7 : 0.35).add(target0.clone().multiplyScalar(cond === 'estenose' ? 0.3 : 0.65)); flyTo(c.view[0] * DEG, c.view[1] * DEG, baseDist * c.view[2] * (W < 520 ? 1.2 : 1), tgt, instant); return; }
      flyTo(VIEWS.home[0] * DEG, VIEWS.home[1] * DEG, baseDist, target0, instant); return;
    }
    const [az, pol, dr] = STRUCTS[k].view;
    const tgt = anchorWorld(k, wTmp).clone().multiplyScalar(0.4).add(target0.clone().multiplyScalar(0.6));
    flyTo(az * DEG, pol * DEG, baseDist * dr * (W < 520 ? 1.16 : 1), tgt, instant);
  };

  /* Sobreposição: pinos numerados e rótulo de atlas */
  overlay.innerHTML = `<svg class="spine3d__leader" aria-hidden="true"><polyline points=""/><circle r="3.5"/></svg>
    <div class="spine3d__pins">${Object.keys(STRUCTS).map((k) => `<button type="button" class="spine3d__pin" tabindex="-1" data-s-pin="${k}" aria-hidden="true"><span>${NAMES[k]?.n ?? ''}</span><em>${NAMES[k]?.name ?? ''}</em></button>`).join('')}</div>
    <p class="spine3d__label"><span class="spine3d__label-fig"></span><em class="spine3d__label-name"></em></p>`;
  const pinEls = Object.fromEntries($$('[data-s-pin]').map((b) => [b.dataset.sPin, b]));
  const leader = $('.spine3d__leader'), leaderLine = leader.querySelector('polyline'), leaderDot = leader.querySelector('circle');
  const label = $('.spine3d__label');
  const chip = document.createElement('button');
  chip.type = 'button'; chip.className = 'spine3d__chip'; chip.hidden = true;
  chip.innerHTML = 'Ver ficha <span aria-hidden="true">↓</span>';
  viewport.append(chip);
  const narrow = matchMedia('(max-width: 699px)');
  // faixa livre do rótulo no visor estreito: abaixo da barra de vistas e acima do chip "Ver ficha" (antes ele encostava
  // na barra e cobria o chip em 320 a 360 px)
  let bandTop = 14, chipBand = 0;
  const measureBand = () => {
    const tb = $('[data-s-tools]');
    bandTop = tb && !tb.hidden ? max(14, tb.offsetTop + tb.offsetHeight + 8) : 14;
    chipBand = chip.hidden ? 0 : viewport.clientHeight - chip.offsetTop + 10;
  };
  el.__sChip = (k) => { chip.hidden = !(k && narrow.matches); chip.dataset.k = k || ''; measureBand(); };
  chip.addEventListener('click', () => { const p = el.querySelector(`[data-s-panel="${chip.dataset.k}"]`); chip.hidden = true; p?.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' }); });
  const pick = (k) => {
    const r = radios.find((x) => x.value === k);
    if (r && !r.checked) { el.__sCanvasPick = true; try { r.checked = true; r.dispatchEvent(new Event('change', { bubbles: true })); } finally { el.__sCanvasPick = false; } }
    if (r) el.__sChip(k);
  };
  const nearestPin = (e, k) => {
    if (!e.detail || (!e.clientX && !e.clientY)) return k;   // teclado ou clique sintético: o próprio pino
    let best = k, bd = Infinity;
    for (const [kk, b] of Object.entries(pinEls)) {
      if (b.classList.contains('is-selected') || b.classList.contains('is-muted')) continue;
      const cs = getComputedStyle(b);
      if (cs.display === 'none' || cs.pointerEvents === 'none' || +cs.opacity < 0.05) continue;
      const r = b.getBoundingClientRect(), d = Math.hypot(r.left + r.width / 2 - e.clientX, r.top + r.height / 2 - e.clientY);
      if (d < bd) { bd = d; best = kk; }
    }
    return best;
  };
  // arrastar a partir de um pino gira o modelo: o pointerdown segue para o canvas (OrbitControls captura o ponteiro);
  // sem arraste, o soltar no canvas escolhe a estrutura do pino. O click do pino fica para quando não houve captura.
  let pinDown = null, pinPickT = 0;
  Object.entries(pinEls).forEach(([k, b]) => {
    b.addEventListener('pointerdown', (e) => { if (e.button !== 0 || !e.isPrimary) return; pinDown = k; e.preventDefault(); canvas.dispatchEvent(new PointerEvent('pointerdown', e)); });
    b.addEventListener('click', (e) => { e.stopPropagation(); if (performance.now() - pinPickT < 500) return; stopIdle(); pick(nearestPin(e, k)); });
  });

  let W = 1, H = 1, labelSize = [160, 34];
  const proj = new THREE.Vector3();
  const updateOverlay = () => {
    for (const [k, b] of Object.entries(pinEls)) {
      anchorWorld(k, proj).project(camera);
      const x = (proj.x * 0.5 + 0.5) * W, y = (-proj.y * 0.5 + 0.5) * H;
      b.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
      b.classList.toggle('is-selected', k === selected);
      b.classList.toggle('is-hover', k === hovered);
      if (k === selected) {
        const right = x > W * 0.5, pad = W < 520 ? 14 : 26;
        const lw = labelSize[0], lh = labelSize[1];
        const lx = right ? W - pad - lw : pad;
        const under = x > lx - 14 && x < lx + lw + 14;
        const t0 = W < 520 ? bandTop : 14, b0 = W < 520 ? max(64, chipBand) : 64;
        let ly = clamp(y - (W < 520 ? 70 : 54), t0, max(t0, H - lh - b0));
        if (under) { ly = y - lh - 44 >= t0 ? y - lh - 44 : min(y + 44, H - lh - max(14, W < 520 ? chipBand : 0)); }
        label.style.transform = `translate(${lx}px, ${ly}px)`;
        if (under) {
          const ey = ly < y ? ly + lh + 6 : ly - 6;
          leaderLine.setAttribute('points', `${x.toFixed(1)},${y.toFixed(1)} ${x.toFixed(1)},${ey.toFixed(1)}`);
        } else {
          const ex = right ? lx - 10 : lx + lw + 10, ey = ly + lh * 0.62;
          const elbow = right ? min(ex - 16, max(x + 20, ex - 60)) : max(ex + 16, min(x - 20, ex + 60));
          leaderLine.setAttribute('points', `${x.toFixed(1)},${y.toFixed(1)} ${elbow.toFixed(1)},${ey.toFixed(1)} ${ex.toFixed(1)},${ey.toFixed(1)}`);
        }
        leaderDot.setAttribute('cx', x.toFixed(1)); leaderDot.setAttribute('cy', y.toFixed(1));
      }
    }
  };
  const setLabel = (k) => {
    overlay.classList.toggle('has-label', !!k);
    if (!k) return;
    label.querySelector('.spine3d__label-fig').textContent = `${NAMES[k].n}. `;
    label.querySelector('.spine3d__label-name').textContent = NAMES[k].name;
    labelSize = [label.offsetWidth, label.offsetHeight];
    measureBand();
  };

  /* Condições: botões no painel do controle; cada uma mostra as peças dela, acende em azul o que está alterado e leva
     a câmera ao lugar. Escolher uma condição limpa a estrutura; escolher uma estrutura mantém a condição à vista. */
  const condBtns = $$('[data-s-cond]');
  const note = $('[data-s-note]'), noteBase = note?.textContent || '';
  const setCond = (k, { instant } = {}) => {
    cond = k && CONDS[k] ? k : null;
    condBtns.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.sCond === cond)));
    el.dataset.sCond = cond || '';
    if (cond && selected) {
      selected = null; setLabel(null); chip.hidden = true;
      radios.forEach((r) => { r.checked = false; });
      $$('[data-s-panel]').forEach((p) => p.classList.toggle('is-active', p.dataset.sPanel === 'intro'));
      const c = $('[data-s-clear]'); if (c) c.hidden = true; el.dataset.sSelected = '';
    }
    $$('[data-s-view]').forEach((x) => x.setAttribute('aria-pressed', 'false'));
    refreshTargets();
    goTo(null, instant);
    stopIdle();
    paintNote();
  };
  condBtns.forEach((b) => b.addEventListener('click', () => setCond(cond === b.dataset.sCond ? null : b.dataset.sCond)));
  const paintNote = () => {
    if (!note) return;
    let t = noteBase;
    if (cond === 'hernia') t = flex > 15 ? 'Com o tronco dobrado para a frente, a frente do disco é apertada e o núcleo é empurrado para trás: a hérnia encosta mais na raiz.' : flex < -5 ? 'Ao inclinar o tronco para trás, a frente do disco se abre e a hérnia encosta menos na raiz.' : CONDS.hernia.text;
    else if (cond === 'estenose') t = flex < -5 ? 'Ao inclinar o tronco para trás, o canal fica mais estreito e os nervos ficam mais apertados.' : flex > 15 ? 'Ao dobrar o tronco para a frente, o canal se abre um pouco. Por isso, na estenose, muita gente alivia a dor ao se inclinar para a frente.' : CONDS.estenose.text;
    else if (cond) t = CONDS[cond].text;
    if (note.textContent !== t) note.textContent = t;
    note.classList.toggle('is-cond', !!cond);
    // ficha da condição, ao lado do modelo (no computador): o que se vê agora e o que está em destaque
    if (cond) {
      const c = CONDS[cond];
      for (const [sel, v] of [['[data-s-cond-title]', c.title], ['[data-s-cond-text]', t], ['[data-s-cond-key]', c.key], ['[data-s-cond-hint]', c.hint || '']]) { const e = $(sel); if (e && e.textContent !== v) e.textContent = v; }
    }
  };
  $('[data-s-cond-off]')?.addEventListener('click', () => { const k = cond; setCond(null); condBtns.find((b) => b.dataset.sCond === k)?.focus(); });

  const select = (k, { instant } = {}) => {
    selected = k && STRUCTS[k] ? k : null;
    if (selected) $$('[data-s-view]').forEach((x) => x.setAttribute('aria-pressed', 'false'));
    else chip.hidden = true;
    setLabel(selected);
    refreshTargets();
    goTo(selected, instant);
    stopIdle();
  };

  /* Ponteiro: toque/clique seleciona, passar o mouse realça */
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
  const visibleMesh = (m) => { const st = matState.get(m.material); return m.visible && (st?.opT ?? 0) < 0.5 && (st?.cvT ?? 1) > 0.5; };
  const keyOfHit = (h) => {
    const k = h.object.userData.key;
    if (k === 'vert') {
      const i = h.face ? h.face.a : -1, rg = h.object.geometry.attributes.aReg;
      if (i >= 0 && rg) { const b = rg.getX(i), f = rg.getY(i); return f > 0.5 ? 'facetas' : b > 0.5 ? 'corpo' : null; }
      return null;
    }
    return (STRUCT_OF[k] || [])[0] || null;
  };
  const hit = (cx, cy) => {
    const r = canvas.getBoundingClientRect();
    ndc.set(((cx - r.left) / r.width) * 2 - 1, -((cy - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    // as malhas com pele: o raio usa a pose atual (o three aplica o esqueleto no raycast de SkinnedMesh)
    const shown = meshes.filter(visibleMesh);
    const list = ray.intersectObjects(shown, false);
    for (const h of list) { const k = keyOfHit(h); if (k) return k; if (h.object.userData.key === 'vert') return null; }
    return null;
  };
  let down = null, hoverRaf = 0, lastMove = null;
  canvas.addEventListener('pointerdown', (e) => { down = { x: e.clientX, y: e.clientY, t: performance.now() }; stopIdle(); });
  canvas.addEventListener('pointerup', (e) => {
    if (!down) return;
    const moved = Math.hypot(e.clientX - down.x, e.clientY - down.y);
    if (moved < 7 && performance.now() - down.t < 600) {
      if (pinDown) { pinPickT = performance.now(); pick(nearestPin({ detail: 1, clientX: e.clientX, clientY: e.clientY }, pinDown)); }
      else { const k = hit(e.clientX, e.clientY); if (k) pick(k); }
    }
    down = null; pinDown = null;
  });
  canvas.addEventListener('pointercancel', () => { down = null; pinDown = null; });
  if (!coarse) {
    canvas.addEventListener('pointermove', (e) => {
      lastMove = e;
      if (hoverRaf || e.buttons) return;
      hoverRaf = requestAnimationFrame(() => {
        hoverRaf = 0;
        const k = hit(lastMove.clientX, lastMove.clientY);
        if (k !== hovered) { hovered = k; canvas.style.cursor = k ? 'pointer' : 'grab'; refreshTargets(); }
      });
    });
    canvas.addEventListener('pointerleave', () => { if (hovered) { hovered = null; refreshTargets(); } });
    canvas.style.cursor = 'grab';
  }
  controls.addEventListener('start', () => { stopIdle(); fly = null; });
  controls.addEventListener('change', () => invalidate());

  viewport.addEventListener('keydown', (e) => {
    if (e.target !== viewport) return;
    const s = fly ? new THREE.Spherical(fly.to.dist, fly.to.pol, fly.to.az) : new THREE.Spherical().setFromVector3(camera.position.clone().sub(controls.target));
    const tgtK = fly ? fly.to.tgt.clone() : controls.target.clone();
    const step = (e.repeat ? 4 : 12) * DEG;
    if (e.key === 'ArrowLeft') s.theta -= step; else if (e.key === 'ArrowRight') s.theta += step;
    else if (e.key === 'ArrowUp') s.phi = clamp(s.phi - step, controls.minPolarAngle, controls.maxPolarAngle);
    else if (e.key === 'ArrowDown') s.phi = clamp(s.phi + step, controls.minPolarAngle, controls.maxPolarAngle);
    else if (e.key === 'Escape' && coarse && exploring) { setExplore(false); return; }
    else return;
    e.preventDefault(); stopIdle();
    flyTo(s.theta, s.phi, s.radius, tgtK, false, e.repeat ? 160 : 420, (t) => 1 - (1 - t) ** 3);
  });

  /* Ferramentas: vistas e "ver inteiro" */
  const tools = $('[data-s-tools]'); if (tools) tools.hidden = false;
  $$('[data-s-view]').forEach((b) => b.addEventListener('click', () => {
    stopIdle();
    const [az, pol] = VIEWS[b.dataset.sView];
    $$('[data-s-view]').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
    const zoomed = selected || cond;
    flyTo(az * DEG, pol * DEG, zoomed ? camera.position.distanceTo(controls.target) : baseDist, zoomed ? controls.target.clone() : target0.clone(), false);
  }));
  const panelsReset = () => { $$('[data-s-panel]').forEach((p) => p.classList.toggle('is-active', p.dataset.sPanel === 'intro')); const c = $('[data-s-clear]'); if (c) c.hidden = true; el.dataset.sSelected = ''; };
  $('[data-s-reset]')?.addEventListener('click', () => {
    $$('[data-s-view]').forEach((x) => x.setAttribute('aria-pressed', 'false'));
    radios.forEach((r) => { r.checked = false; });
    panelsReset();
    cond = null; condBtns.forEach((b) => b.setAttribute('aria-pressed', 'false')); el.dataset.sCond = ''; paintNote();
    select(null);
    poseTo(0, () => { if (!selected && !cond) goTo(null); });   // "Ver inteiro" volta também a pose neutra
  });

  /* Controle: flexão e extensão do tronco */
  const gonio = $('[data-s-gonio]'); if (gonio) gonio.hidden = false;
  const range = $('[data-s-range]'), degOut = $('[data-s-deg]'), phaseEl = $('[data-s-phase]');
  if (range) range.disabled = false;
  condBtns.forEach((b) => { b.disabled = false; });
  const arm = $('[data-s-arm]'), sweepPath = $('[data-s-sweep]'), dial = $('[data-s-dial]');
  const paintGonio = (announceIt = true) => {
    const d = Math.round(flex);
    if (range && +range.value !== d) range.value = String(d);
    if (range) { const z = (0 - FLEX_MIN) / (FLEX_MAX - FLEX_MIN) * 100, p = (flex - FLEX_MIN) / (FLEX_MAX - FLEX_MIN) * 100; range.style.setProperty('--a', `${min(z, p).toFixed(1)}%`); range.style.setProperty('--b', `${max(z, p).toFixed(1)}%`); }
    if (announceIt && range && range.dataset.sLast !== String(d)) { range.dataset.sLast = String(d); range.setAttribute('aria-valuetext', `${degText(d)}, ${phaseText(d).toLowerCase()}`); }
    if (degOut) degOut.textContent = `${d > 0 ? '+' : d < 0 ? '−' : ''}${abs(d)}°`;
    if (phaseEl) phaseEl.textContent = phaseText(d);
    arm?.setAttribute('transform', `rotate(${flex.toFixed(1)} 100 100)`);
    if (sweepPath) {
      const t = flex * DEG, x = 100 + sin(t) * 64, y = 100 - cos(t) * 64;
      sweepPath.setAttribute('d', abs(flex) < 0.5 ? 'M100 36' : `M100 36 A64 64 0 0 ${flex > 0 ? 1 : 0} ${x.toFixed(2)} ${y.toFixed(2)}`);
    }
    paintNote();
    paintContact();
  };
  let poseAnim = null;
  const poseTo = (f, done) => {
    if (abs(f - flex) < 0.5) { done?.(); return; }
    if (reduce) { applyPose(f); paintGonio(); done?.(); invalidate(); return; }
    poseAnim = { t0: performance.now(), f0: flex, f1: f, dur: 900, tween: true, done }; invalidate();
  };
  const setPose = (deg, user = true) => {
    if (user) { poseAnim = null; stopIdle(); }
    applyPose(deg); paintGonio();
    if (!selected && !cond && !fly) setCam(sph.setFromVector3(camera.position.clone().sub(controls.target)).theta, sph.phi, sph.radius, target0);
    invalidate();
  };
  range?.addEventListener('input', () => setPose(+range.value));
  if (dial) {
    let dragging = false;
    const fromPointer = (e) => {
      const r = dial.getBoundingClientRect();
      const dx = (e.clientX - r.left) / r.width * 200 - 100, dy = (e.clientY - r.top) / r.height * 200 - 100;
      let a = atan2(dx, -dy) / DEG;
      a = clamp(a, FLEX_MIN, FLEX_MAX);
      setPose(a);
    };
    dial.querySelector('[data-s-arm]').style.cursor = 'grab';
    dial.addEventListener('pointerdown', (e) => { dragging = true; dial.setPointerCapture(e.pointerId); fromPointer(e); e.preventDefault(); });
    dial.addEventListener('pointermove', (e) => { if (dragging) fromPointer(e); });
    const end = () => { dragging = false; };
    dial.addEventListener('pointerup', end); dial.addEventListener('pointercancel', end);
    dial.style.touchAction = 'none';
  }
  const playBtn = $('[data-s-play]');
  if (playBtn && !reduce) {
    playBtn.hidden = false;
    playBtn.addEventListener('click', () => { stopIdle(); poseAnim = { t0: performance.now(), f0: flex, dur: 6200 }; invalidate(); });
  }
  // Roteiro do "Dobrar e esticar": inclina para a frente, volta, inclina para trás, volta ao neutro.
  const poseAt = (a, t) => {
    if (a.tween) return a.f0 + (a.f1 - a.f0) * ease(t);
    const seg = (x, x0, x1) => ease(clamp((x - x0) / (x1 - x0), 0, 1));
    return a.f0 + (40 - a.f0) * seg(t, 0, 0.3) - 58 * seg(t, 0.38, 0.7) + 18 * seg(t, 0.78, 1);
  };

  /* Laço de render sob demanda */
  let visible = true, running = false, needs = true, quiet = 0, idle = false;
  let idleT0 = performance.now();
  let introT0 = 0;   // pacote 6: sem abertura animada; peças entrando aos poucos pareciam osso cortado durante a carga
  const stopIdle = () => { idle = false; };
  let gate = true;
  const invalidate = () => { needs = true; if (!gate && !running && visible && !document.hidden) { running = true; warmT = 0; requestAnimationFrame(frame); } };
  let warmT = 0, good = 0, restored = false;
  let dpr0 = dpr;   // 3D leve: a sonda pode baixar para 1 (e aí a adaptação abaixo não sobe mais)
  let fpsEl = null, fpsN = 0, fpsT = performance.now(), slow = 0, frames = 0, lastFps = 0;
  if (debug) { fpsEl = document.createElement('p'); fpsEl.className = 'spine3d__debug'; viewport.append(fpsEl); }
  const sphNow = new THREE.Spherical();
  let wiresDirty = false;

  function frame(now) {
    if (!visible || document.hidden) { running = false; return; }
    let active = false;
    if (introT0) {
      const t = (now - introT0) / 2400;
      for (const st of matState.values()) {
        const delay = st.key === 'vert' ? 0 : st.key === 'anel' || st.key === 'nucleo' ? 0.2 : 0.36;
        st.intro = ease(clamp((t - delay) / 0.5, 0, 1));
      }
      if (t >= 1) introT0 = 0;
      active = true;
    }
    if (fly) {
      const t = clamp((now - fly.t0) / fly.dur, 0, 1), k = (fly.fe || ease)(t);
      const tgt = fly.from.tgt.clone().lerp(fly.to.tgt, k);
      setCam(fly.from.sph.theta + (fly.to.az - fly.from.sph.theta) * k, fly.from.sph.phi + (fly.to.pol - fly.from.sph.phi) * k, fly.from.sph.radius + (fly.to.dist - fly.from.sph.radius) * k, tgt);
      if (t >= 1) fly = null;
      active = true;
    }
    if (poseAnim) {
      const t = clamp((now - poseAnim.t0) / poseAnim.dur, 0, 1);
      applyPose(poseAt(poseAnim, t)); paintGonio(t >= 1);
      if (!selected && !cond && !fly) { sphNow.setFromVector3(camera.position.clone().sub(controls.target)); setCam(sphNow.theta, sphNow.phi, sphNow.radius, target0); }
      if (t >= 1) { const d = poseAnim.done; poseAnim = null; d?.(); }
      active = true;
    }
    if (idle && now - idleT0 > 25000) idle = false;
    if (idle && !fly) {
      const t = (now - idleT0) / 1000;
      setCam(VIEWS.home[0] * DEG + 0.26 * sin(t * 0.33), VIEWS.home[1] * DEG + 0.05 * sin(t * 0.21), baseDist, target0);
      active = true;
    }
    // condições: as peças entram e saem, e o fio da raiz se ajusta à hérnia e ao canal
    for (const k of Object.keys(condAmt)) {
      const goal = cond === k ? 1 : 0, v = condAmt[k];
      if (abs(goal - v) > 0.002) { condAmt[k] = reduce ? goal : v + (goal - v) * 0.12; active = true; wiresDirty = true; }
      else if (v !== goal) { condAmt[k] = goal; wiresDirty = true; }
    }
    if (wiresDirty) { updateWires(); paintContact(); wiresDirty = false; }
    for (const [m, st] of matState) {
      const sp = reduce ? 1 : 0.14;
      st.sel += (st.selT - st.sel) * sp; st.hov += (st.hovT - st.hov) * sp; st.op += (st.opT - st.op) * sp; st.warm += (st.warmT - st.warm) * sp; st.cv += (st.cvT - st.cv) * sp;
      if (abs(st.selT - st.sel) > 0.002 || abs(st.opT - st.op) > 0.002 || abs(st.hovT - st.hov) > 0.002 || abs(st.warmT - st.warm) > 0.002 || abs(st.cvT - st.cv) > 0.002) active = true;
      const u = m.userData.u;
      if (u) { u.uSel.value = st.sel; u.uHover.value = st.hov; u.uWarm.value = st.warm; }
      else {   // fios claros
        m.emissive.setRGB(0.08 + 0.2 * st.sel + 0.1 * st.hov, 0.085 + 0.36 * st.sel + 0.18 * st.hov, 0.09 + 0.48 * st.sel + 0.2 * st.hov);
        if (m === hotMat) { const k = condAmt.hernia * clamp(0.35 + 0.65 * (flex + 5) / 45, 0.15, 1) * (1 - st.sel); m.emissive.r += 0.22 * k; m.emissive.g += 0.36 * k; m.emissive.b += 0.55 * k; }
      }
      let base = (st.sel > 0.5 ? m.userData.selAlpha ?? 1 : m.userData.alpha ?? 1) * st.cv;
      if (st.mk === 'anel') base += (1 - base) * 0.85 * condAmt.estenose;   // na estenose o disco é o chão da cena: pedra cheia, não vidro cinza
      const ghostOp = u ? 1 - st.op : 1 - 0.72 * st.op;   // os fios ficam como um traço fino claro no raio X
      m.opacity = st.intro * ghostOp * base;
      m.transparent = m.opacity < 0.999;
      m.depthWrite = st.op < 0.5 && st.intro > 0.85 && base > 0.95;
      m.visible = st.intro > 0.005 && (u ? st.op < 0.985 : true) && st.cv > 0.01;
      const gm = ghostMats[st.mk];
      if (gm) {
        const restSoft = st.key === 'musculo' && selected !== 'musculos' && !(cond && CONDS[cond].show?.includes('musculo')) && st.hovT < 0.5;
        gm.uniforms.uAmt.value = st.op * st.intro * st.cv * (st.hide ? 0 : 1); gm.uniforms.uHov.value = st.hov;
        gm.visible = st.op > 0.015 && st.intro > 0.005 && st.cv > 0.01 && !restSoft && !st.hide;
      }
    }
    // peças que dividem material (discos de cima na estenose): somem por malha, quando as vértebras de cima já apagaram
    const hideSet = cond && CONDS[cond].hide, fadeOut = matState.get(mats.L4).op;
    for (const mesh of meshes) { mesh.renderOrder = (matState.get(mesh.material)?.op ?? 0) < 0.5 ? 0 : 2; mesh.visible = !(hideSet && hideSet.includes(mesh.userData.mesh) && fadeOut > 0.5); }
    if (controls.enabled && controls.update()) active = true;
    // a luz-chave segue a câmera, do alto e à esquerda dela
    keyOff.set(0.92, 0.62, 0.18).applyQuaternion(camera.quaternion).multiplyScalar(14); key.position.copy(keyOff); rim.position.set(-0.8, 0.3, -0.9).applyQuaternion(camera.quaternion).multiplyScalar(14);
    if (active || needs) {
      renderer.render(scene, camera);
      updateOverlay();
      needs = false; quiet = 0;
      frames++;
      if (!warmT) warmT = now;
      if (!active || now - warmT < 1000) { fpsN = 0; fpsT = now; }
      else {
        fpsN++;
        if (now - fpsT > 1000) {
          const fps = (fpsN * 1000) / (now - fpsT);
          lastFps = fps;
          if (fpsEl) fpsEl.textContent = `${fps.toFixed(0)} fps · ${renderer.info.render.triangles} triângulos · ${renderer.info.render.calls} chamadas · dpr ${dpr} · malha ${buildMs.toFixed(0)} ms`;
          const goal = min(hz, 120);
          if (fps < max(45, goal * 0.8)) {
            good = 0;
            if (dpr > 1 && ++slow >= 2) { dpr = max(1, +(dpr - 0.25).toFixed(2)); renderer.setPixelRatio(dpr); resize(); slow = 0; warmT = now; }
          } else {
            slow = 0;
            if (dpr < dpr0 && !restored && fps >= goal * 0.95 && ++good >= 4) { restored = true; dpr = dpr0; renderer.setPixelRatio(dpr); resize(); warmT = now; }
          }
          fpsN = 0; fpsT = now;
        }
      }
    } else quiet++;
    if (quiet > 20) { running = false; return; }
    requestAnimationFrame(frame);
  }

  /* Tamanho, visibilidade e perda de contexto */
  // altura útil do modelo: de cima de L1 ao cóccix (~29 cm); no visor estreito, folga para a barra de vistas e os botões
  const fit = (aspect) => { const half = Math.tan(camera.fov * DEG / 2); return max(19 / half, 10.4 / (half * aspect)) * (W < 520 ? 1.13 : 1); };
  const resize = () => {
    const r = viewport.getBoundingClientRect();
    W = max(1, r.width); H = max(1, r.height);
    renderer.setSize(W, H, false);
    camera.aspect = W / H;
    centerTarget();
    const nd = fit(camera.aspect);
    if (abs(nd - baseDist) > 0.01 && !selected && !cond) {
      const s = new THREE.Spherical().setFromVector3(camera.position.clone().sub(controls.target));
      baseDist = nd; setCam(s.theta || VIEWS.home[0] * DEG, s.phi || VIEWS.home[1] * DEG, baseDist, target0.clone());
    } else baseDist = nd;
    camera.updateProjectionMatrix();
    invalidate();
  };
  new ResizeObserver(resize).observe(viewport);
  const io = new IntersectionObserver(([e]) => {
    visible = e.isIntersecting;
    if (visible) invalidate();
    else if (coarse && exploring) setExplore(false);
  }, { rootMargin: '80px 0px' });
  io.observe(viewport);
  grainHole(viewport);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) invalidate(); });
  canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); el.dataset.sMode = 'static'; running = false; visible = false; });

  /* Começo */
  applyPose(0);
  refreshTargets();
  // peças escondidas em repouso (músculos) já nascem escondidas e as visíveis já nascem inteiras (cv): sem isso as peças
  // surgiam aos poucos por ~40 quadros depois de o modelo aparecer (num PC sem placa, segundos de página quase travada)
  for (const st of matState.values()) { st.op = st.opT; st.cv = st.cvT; st.warm = st.warmT; st.sel = st.selT; st.hov = st.hovT; }
  setCam(VIEWS.home[0] * DEG, VIEWS.home[1] * DEG, baseDist, target0);
  resize();
  setCam(VIEWS.home[0] * DEG, VIEWS.home[1] * DEG, baseDist, target0);
  paintGonio();
  contact.visible = true;
  const wasT = [...matState.keys()].map((m) => [m, m.transparent, m.visible]);
  const hiddenMeshes = meshes.filter((m) => !m.visible);
  try {
    for (const m of meshes) m.visible = true;
    for (const t of [false, true]) {
      for (const [m] of wasT) m.transparent = t;
      if (renderer.compileAsync) await renderer.compileAsync(scene, camera);
      else renderer.compile(scene, camera);
    }
  } catch { /* segue: compila no primeiro quadro */ }
  for (const [m, t] of wasT) m.transparent = t;
  hiddenMeshes.forEach((m) => { m.visible = false; });
  contact.visible = false;
  await nextFrame();
  idleT0 = performance.now();   // o balanço começa do zero: o 1º quadro coincide com a gravura
  gate = false;
  invalidate();
  // 3D leve: 15 quadros com o modelo ainda atrás da gravura (sonda do main.js). < 24 fps: densidade 1, sem voltar a
  // subir; < 15 fps: 'gravura' (o init oferece "Ver em 3D"). Quem pediu o 3D (botão) nunca volta para a gravura; sem placa
  // de vídeo, nem mede: já começa na densidade 1.
  const C3 = window.COE || window.Pastore || {};
  let nivel = 'ok', sondaFps = 0;
  if (pedido && C3.gpuLenta?.()) nivel = 'leve';
  else if (typeof C3.nivel3d === 'function') {
    await nextFrame(); await nextFrame();
    nivel = await C3.nivel3d(() => renderer.render(scene, camera), renderer.getContext());
    sondaFps = C3.nivel3d.ultimo || 0;
    if (pedido && nivel === 'gravura') nivel = 'leve';
  }
  if (nivel !== 'ok' && dpr > 1) { dpr = dpr0 = 1; renderer.setPixelRatio(1); resize(); }
  else if (nivel !== 'ok') dpr0 = 1;
  if (status) status.textContent = '';

  // Ferramentas para testes e para gerar a gravura estática.
  const pinsNow = () => { scene.updateMatrixWorld(); const out = {}; for (const k of Object.keys(STRUCTS)) { anchorWorld(k, proj).project(camera); out[k] = [+((proj.x * 0.5 + 0.5) * 100).toFixed(2), +((-proj.y * 0.5 + 0.5) * 100).toFixed(2)]; } return out; };
  return {
    nivel, sondaFps,
    select: (k, o) => select(k, o),
    condition: (k, o) => setCond(k, o),
    _mats: mats, _render: () => invalidate(), _three: () => ({ renderer, scene, camera }),
    setPose: (d) => setPose(d),
    view: (name) => $(`[data-s-view="${name}"]`)?.click(),
    stopIdle,
    info: () => ({ az: +(new THREE.Spherical().setFromVector3(camera.position.clone().sub(controls.target)).theta / DEG).toFixed(1), exploring, frames, visible, running, W, H, triangles: renderer.info.render.triangles, calls: renderer.info.render.calls, buildMs, dpr, flex, cond, selected, contact: +contactD.toFixed(3), fps: lastFps }),
    pins: pinsNow,
    settle: () => { for (const st of matState.values()) { st.intro = 1; st.op = st.opT; st.sel = st.selT; st.hov = st.hovT; st.warm = st.warmT; st.cv = st.cvT; } introT0 = 0; for (const k of Object.keys(condAmt)) condAmt[k] = cond === k ? 1 : 0; updateWires(); paintContact(); if (fly) { const f = fly; fly = null; setCam(f.to.az, f.to.pol, f.to.dist, f.to.tgt); } if (poseAnim) { const a = poseAnim; poseAnim = null; applyPose(a.f1 ?? a.f0); paintGonio(); } invalidate(); },
    cam: (az, pol, distRel = 1) => { stopIdle(); fly = null; setCam(az * DEG, pol * DEG, baseDist * distRel, target0); invalidate(); },
    still: async (w = 1200, h = 1500, az = VIEWS.home[0], pol = VIEWS.home[1], distRel = 1) => {
      stopIdle(); select(null, { instant: true });
      introT0 = 0;
      for (const st of matState.values()) { st.intro = 1; st.op = st.opT; st.sel = 0; st.hov = 0; st.cv = st.cvT; st.warm = st.warmT; }
      const prev = dpr;
      renderer.setPixelRatio(1); renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix();
      setCam(az * DEG, pol * DEG, fit(camera.aspect) * distRel, target0);
      keyOff.set(0.92, 0.62, 0.18).applyQuaternion(camera.quaternion).multiplyScalar(14); key.position.copy(keyOff); rim.position.set(-0.8, 0.3, -0.9).applyQuaternion(camera.quaternion).multiplyScalar(14);
      for (const [m, st] of matState) {
        const u = m.userData.u;
        m.opacity = (m.userData.alpha ?? 1) * st.cv; m.transparent = m.opacity < 1; m.depthWrite = m.opacity > 0.95; m.visible = st.op < 0.5 && st.cv > 0.5;
        if (u) { u.uSel.value = 0; u.uHover.value = 0; u.uGhost.value = 0; }
      }
      for (const g of Object.values(ghostMats)) g.visible = false;
      renderer.render(scene, camera);
      const url = canvas.toDataURL('image/png');
      const pins = pinsNow();
      renderer.setPixelRatio(prev); resize();
      return { url, pins };
    },
  };
}
