/* Ombro 3D do site do Dr. Flávio Toledo (azul-noite, osso em marfim, realce em azul claro). Irmão do quadril 3D (hip3d.js): mesmas técnicas, código próprio.
   Contrato de módulos: export default async function init(el), montado pelo main.js perto da tela.
   O HTML (src/partials/shoulder3d-modulo.html) já traz o conteúdo: lista de estruturas (rádios), fichas,
   goniômetro e a gravura estática. Este módulo só acrescenta o 3D e as interações.

   Modelagem: cada osso é uma função de distância (SDF) feita de primitivas com união e subtração suaves,
   transformada em malha por "surface nets" (sem arquivos de modelo). As malhas são calculadas num Worker
   (o próprio arquivo, carregado como módulo); sem Worker, na thread principal. Cada vértice leva a espessura
   da peça (aThick) e a oclusão (aOcc) medidas pela SDF, para a luz atravessar a pedra.
   Cinemática: elevação do braço no plano da escápula, com o ritmo escapuloumeral (a escápula gira um terço da
   elevação, o úmero dois terços na glenoide) e rotação interna/externa no eixo da diáfise. A clavícula acompanha
   o acrômio girando na articulação esternoclavicular. Manguito, bíceps, cápsula e bursa são malhas com pele:
   cada vértice mistura a escápula e o úmero pelo seu peso.
   Sem WebGL 2: fica a gravura e a lista. Movimento reduzido: a gravura, com botão para abrir o 3D.
   ?debug na URL mostra FPS e triângulos. */

const VENDOR = new URL('../vendor/three-r170/', import.meta.url).href;
const DEG = Math.PI / 180;
const { sqrt, abs, max, min, sin, cos, atan2 } = Math;

/* ---------- SDF: primitivas ---------- */
const len3 = (x, y, z) => sqrt(x * x + y * y + z * z);
const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
const smin = (a, b, k) => { const h = max(k - abs(a - b), 0) / k; return min(a, b) - h * h * k * 0.25; };
const smax = (a, b, k) => { const h = max(k - abs(a - b), 0) / k; return max(a, b) + h * h * k * 0.25; };
const sphere = (x, y, z, r) => len3(x, y, z) - r;
function ellipsoid(x, y, z, a, b, c) {
  const k0 = len3(x / a, y / b, z / c), k1 = len3(x / (a * a), y / (b * b), z / (c * c));
  return k1 < 1e-9 ? -min(a, b, c) : (k0 * (k0 - 1)) / k1;
}
function capsule(x, y, z, ax, ay, az, bx, by, bz, ra, rb) {
  const px = x - ax, py = y - ay, pz = z - az, ux = bx - ax, uy = by - ay, uz = bz - az;
  let h = (px * ux + py * uy + pz * uz) / (ux * ux + uy * uy + uz * uz);
  h = h < 0 ? 0 : h > 1 ? 1 : h;
  return len3(px - ux * h, py - uy * h, pz - uz * h) - (ra + (rb - ra) * h);
}
const nrm3 = (v) => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
const dot3 = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross3 = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const add3 = (a, b, s = 1) => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s];
const mul3 = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
const lerp3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const sm01 = (t) => { t = clamp01(t); return t * t * (3 - 2 * t); };
// projeta um ponto na superfície zero de uma SDF (descida pelo gradiente)
function onSurf(f, p, it = 10) {
  let [x, y, z] = p; const e = 0.01;
  for (let i = 0; i < it; i++) {
    const d = f(x, y, z), gx = f(x + e, y, z) - f(x - e, y, z), gy = f(x, y + e, z) - f(x, y - e, z), gz = f(x, y, z + e) - f(x, y, z - e), l = len3(gx, gy, gz) || 1;
    x -= gx / l * d; y -= gy / l * d; z -= gz / l * d;
  }
  return [x, y, z];
}
// Catmull-Rom aberto por pontos de controle (extrapola as pontas)
const crAt = (C, u) => {
  const segs = C.length - 1, ext = [C[0].map((v, k) => 2 * v - C[1][k]), ...C, C[segs].map((v, k) => 2 * v - C[segs - 1][k])];
  const x = u * segs, i = min(Math.floor(x), segs - 1), t = x - i, t2 = t * t, t3 = t2 * t, p0 = ext[i], p1 = ext[i + 1], p2 = ext[i + 2], p3 = ext[i + 3];
  return p1.map((_, c) => 0.5 * (2 * p1[c] + (-p0[c] + p2[c]) * t + (2 * p0[c] - 5 * p1[c] + 4 * p2[c] - p3[c]) * t2 + (-p0[c] + 3 * p1[c] - 3 * p2[c] + p3[c]) * t3));
};

/* Faixa varrida (espinha e acrômio, clavícula): duas bordas (L e R) amostradas ao longo do comprimento, com raio em cada
   borda. A distância é a da faixa de triângulos entre as bordas, menos o raio interpolado: placa lisa de bordas
   redondas, que pode torcer (a espinha em pé vira o acrômio deitado). */
function closestTri(px, py, pz, a, b, c, out) {
  // Ericson, ClosestPtPointTriangle: devolve a distância ao quadrado e as coordenadas baricêntricas em out
  const abx = b[0] - a[0], aby = b[1] - a[1], abz = b[2] - a[2], acx = c[0] - a[0], acy = c[1] - a[1], acz = c[2] - a[2];
  const apx = px - a[0], apy = py - a[1], apz = pz - a[2];
  const d1 = abx * apx + aby * apy + abz * apz, d2 = acx * apx + acy * apy + acz * apz;
  let u, v, w;
  if (d1 <= 0 && d2 <= 0) { u = 1; v = 0; w = 0; } else {
    const bpx = px - b[0], bpy = py - b[1], bpz = pz - b[2];
    const d3 = abx * bpx + aby * bpy + abz * bpz, d4 = acx * bpx + acy * bpy + acz * bpz;
    if (d3 >= 0 && d4 <= d3) { u = 0; v = 1; w = 0; } else {
      const vc = d1 * d4 - d3 * d2;
      if (vc <= 0 && d1 >= 0 && d3 <= 0) { const t = d1 / (d1 - d3); u = 1 - t; v = t; w = 0; } else {
        const cpx = px - c[0], cpy = py - c[1], cpz = pz - c[2];
        const d5 = abx * cpx + aby * cpy + abz * cpz, d6 = acx * cpx + acy * cpy + acz * cpz;
        if (d6 >= 0 && d5 <= d6) { u = 0; v = 0; w = 1; } else {
          const vb = d5 * d2 - d1 * d6;
          if (vb <= 0 && d2 >= 0 && d6 <= 0) { const t = d2 / (d2 - d6); u = 1 - t; v = 0; w = t; } else {
            const va = d3 * d6 - d5 * d4;
            if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) { const t = (d4 - d3) / ((d4 - d3) + (d5 - d6)); u = 0; v = 1 - t; w = t; } else {
              const den = 1 / (va + vb + vc); v = vb * den; w = vc * den; u = 1 - v - w;
            }
          }
        }
      }
    }
  }
  const qx = a[0] * u + b[0] * v + c[0] * w - px, qy = a[1] * u + b[1] * v + c[1] * w - py, qz = a[2] * u + b[2] * v + c[2] * w - pz;
  out[0] = u; out[1] = v; out[2] = w;
  return qx * qx + qy * qy + qz * qz;
}
function makeSweep(rows, n = 28) {
  // rows: [L, R, rL, rR]
  const Ls = rows.map((r) => r[0]), Rs = rows.map((r) => r[1]), rl = rows.map((r) => [r[2], 0, 0]), rr = rows.map((r) => [r[3], 0, 0]);
  const L = [], R = [], RL = [], RR = [];
  for (let i = 0; i <= n; i++) { const u = i / n; L.push(crAt(Ls, u)); R.push(crAt(Rs, u)); RL.push(crAt(rl, u)[0]); RR.push(crAt(rr, u)[0]); }
  const tris = [];
  for (let i = 0; i < n; i++) {
    const a = L[i], b = R[i], c = L[i + 1], d = R[i + 1];
    const cen = mul3(add3(add3(a, b), add3(c, d)), 0.25);
    const rad = max(...[a, b, c, d].map((p) => len3(p[0] - cen[0], p[1] - cen[1], p[2] - cen[2]))) + max(RL[i], RR[i], RL[i + 1], RR[i + 1]);
    tris.push([a, b, c, RL[i], RR[i], RL[i + 1], cen, rad], [b, d, c, RR[i], RR[i + 1], RL[i + 1], cen, rad]);
  }
  const bc = [0, 0, 0];
  const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
  for (const p of [...L, ...R]) for (let c = 0; c < 3; c++) { lo[c] = min(lo[c], p[c] - 1); hi[c] = max(hi[c], p[c] + 1); }
  const f = (x, y, z) => {
    let best = 1e9;
    for (const t of tris) {
      const cd = len3(x - t[6][0], y - t[6][1], z - t[6][2]) - t[7];
      if (cd > best) continue;
      const d2 = closestTri(x, y, z, t[0], t[1], t[2], bc);
      const r = t[3] * bc[0] + t[4] * bc[1] + t[5] * bc[2];
      const d = sqrt(d2) - r;
      if (d < best) best = d;
    }
    return best;
  };
  f.lo = lo; f.hi = hi; f.L = L; f.R = R;
  return f;
}

/* ---------- Anatomia (ombro direito; Y para cima, +Z anterior, +X medial, lateral = -X; unidades ~cm) ----------
   Origem = centro da cabeça do úmero (centro de rotação da glenoumeral). Braço pendente, antebraço para a frente. */
const R_HEAD = 2.4, CART_H = 0.15;
const HA = nrm3([0.62, 0.70, -0.36]);                   // eixo da superfície articular da cabeça (para cima, para dentro, retrovertida)
const GN = nrm3([0.86, -0.06, -0.50]);                  // do centro da cabeça para o centro da glenoide (a glenoide olha para fora e para a frente)
const UP = [0, 1, 0];
const GE1 = nrm3(add3(UP, GN, -dot3(UP, GN)));          // "para cima" na face da glenoide
const GE2 = nrm3(cross3(GN, GE1));                      // "para a frente" na face da glenoide
const SM = nrm3([GN[0], 0, GN[2]]);                     // plano da escápula: da glenoide para a borda medial
const SNP = nrm3(cross3(UP, SM));                       // normal posterior do plano da escápula
const SNA = mul3(SNP, -1);
const G0 = mul3(GN, 2.3);                               // centro da face da glenoide
const P = (m, v, n = 0) => add3(add3(add3(G0, SM, m), UP, v), SNP, n);   // coordenadas no plano da escápula
const HUM_CUT = 12.2;                                   // a diáfise do úmero termina em y = -12,2 (degradê)

// Contorno da glenoide em pera (mais estreita em cima, com a incisura anterior), em raio na face.
function pearR(th) {
  const c = cos(th), s = sin(th);
  const H = c > 0 ? 1.55 : 2.0, W = 1.0 + 0.36 * sm01((0.45 - c) / 1.1);
  const r = 1 / sqrt((s / W) ** 2 + (c / H) ** 2);
  return r * (1 - 0.07 * Math.exp(-((th - 0.95) ** 2) / 0.06));
}
// coordenadas polares na glenoide: s ao longo do eixo (para dentro), r na face, th (0 = em cima, + = frente)
const gp = { s: 0, r: 0, th: 0 };
function glenPolar(x, y, z) {
  const s = x * GN[0] + y * GN[1] + z * GN[2];
  const qx = x - GN[0] * s, qy = y - GN[1] * s, qz = z - GN[2] * s;
  gp.s = s; gp.r = len3(qx, qy, qz); gp.th = atan2(qx * GE2[0] + qy * GE2[1] + qz * GE2[2], qx * GE1[0] + qy * GE1[1] + qz * GE1[2]);
  return gp;
}
// face óssea côncava: esfera grande (mais rasa que a cabeça); a cartilagem, mais grossa na periferia, completa o encaixe
const GCC = mul3(GN, -0.81), GC_R = 3.6;
function glenCup(x, y, z) {
  const { s, r, th } = glenPolar(x, y, z);
  if (s < 1.2 || s > 6.5) return max(1.2 - s, s - 6.5) + 0.5;
  const k = 1 - 0.34 * sm01((s - 2.7) / 1.5);                                  // colo da escápula afinando para dentro
  let d = max((r - pearR(th) * k) * 0.85, 2.02 - s, s - 4.8);
  d = smax(d, GC_R - len3(x - GCC[0], y - GCC[1], z - GCC[2]), 0.16);
  return d;
}

/* Corpo da escápula: placa fina triangular no plano da escápula, levemente curva (côncava na face costal, que encosta
   nas costelas), recortada pelo contorno das bordas; a borda inteira termina num rolo, e a borda lateral é um pilar. */
const SC_LOOP = [
  [1.7, 2.05], [3.0, 2.45], [3.9, 2.2], [4.6, 2.75], [6.4, 3.4], [8.6, 4.1], [9.4, 3.95], [10.1, 2.9], [10.3, 1.7],
  [10.0, -1.6], [9.5, -5.6], [8.8, -8.8], [8.0, -10.6], [7.4, -10.9], [6.8, -10.2], [5.6, -8.3], [3.6, -5.2], [2.3, -3.1], [1.45, -2.0], [1.1, -0.6], [1.15, 0.9],
];
const W_CEN = P(3.2, -1.0, 0), W_R = 30;
const WC = add3(W_CEN, SNA, W_R);                                               // centro da curvatura: do lado das costelas
// ponto na superfície média da placa (curva) com afastamento n para trás: espinha, pilar e fossas assentam na placa
const S3 = (m, v, n = 0) => add3(add3(WC, nrm3(add3(P(m, v), WC, -1)), W_R), SNP, n);
const SPOLY = (() => {
  const n = SC_LOOP.length, out = [];
  for (let i = 0; i < n; i++) {
    const p0 = SC_LOOP[(i - 1 + n) % n], p1 = SC_LOOP[i], p2 = SC_LOOP[(i + 1) % n], p3 = SC_LOOP[(i + 2) % n];
    for (let k = 0; k < 5; k++) { const t = k / 5, t2 = t * t, t3 = t2 * t; for (let c = 0; c < 2; c++) out.push(0.5 * (2 * p1[c] + (-p0[c] + p2[c]) * t + (2 * p0[c] - 5 * p1[c] + 4 * p2[c] - p3[c]) * t2 + (-p0[c] + 3 * p1[c] - 3 * p2[c] + p3[c]) * t3)); }
  }
  return out;
})();
function polySd(px, py, Pp) {
  const n = Pp.length / 2; let d = (px - Pp[0]) ** 2 + (py - Pp[1]) ** 2, s = 1;
  for (let i = 0, j = n - 1; i < n; j = i, i++) {
    const xi = Pp[2 * i], yi = Pp[2 * i + 1], ex = Pp[2 * j] - xi, ey = Pp[2 * j + 1] - yi, wx = px - xi, wy = py - yi;
    const h = clamp01((wx * ex + wy * ey) / (ex * ex + ey * ey)), bx = wx - ex * h, by = wy - ey * h;
    d = min(d, bx * bx + by * by);
    const c1 = py >= yi, c2 = py < Pp[2 * j + 1], c3 = ex * wy > ey * wx;
    if ((c1 && c2 && c3) || (!c1 && !c2 && !c3)) s = -s;
  }
  return s * sqrt(d);
}
// Relevo da face de trás: a placa engrossa só para trás perto da base da espinha e da borda lateral (o pilar), e fica
// fina no meio das fossas; a face das costelas continua lisa (côncava pela curva da placa).
const spineV = (m) => 1.55 + (10.15 - m) * 0.055;                               // altura da base da espinha na placa
const LAT_A = [1.5, -2.3], LAT_B = [7.2, -10.2], LAT_L = Math.hypot(LAT_B[0] - LAT_A[0], LAT_B[1] - LAT_A[1]);
function backLift(m, v, reg) {
  const sp = (1 - sm01(abs(v - spineV(m)) / 2.3)) * sm01((m - 2.2) / 1.2) * sm01((10.4 - m) / 1.2);
  const ld = abs((m - LAT_A[0]) * (LAT_B[1] - LAT_A[1]) - (v - LAT_A[1]) * (LAT_B[0] - LAT_A[0])) / LAT_L;
  const lat = (1 - sm01(ld / 2.0)) * sm01((-v - 1.2) / 1.5);
  return (0.8 * sp + 0.6 * lat * (1 - 0.5 * sp)) * sm01(1 + reg / 0.7);
}
function plate(x, y, z) {
  const sr = len3(x - WC[0], y - WC[1], z - WC[2]) - W_R;                        // + para trás (o centro da curva fica do lado das costelas)
  if (abs(sr) > 2.3) return abs(sr) - 1.25;
  const px = x - G0[0], py = y - G0[1], pz = z - G0[2];
  const m = px * SM[0] + py * SM[1] + pz * SM[2], v = py;
  const reg = polySd(m, v, SPOLY);
  const lift = backLift(m, v, reg) * 0.5;
  const qx = abs(sr - lift);
  const th = 0.15 + 0.21 * sm01(1 + reg / 1.15) + 0.18 * sm01((2.6 - m) / 2.2) * sm01(1 + reg / 3) + lift;   // fossa fina; borda em rolo; mais grossa perto do colo, da espinha e do pilar (só atrás)
  const qy = reg + th;
  return sqrt(max(qx, 0) ** 2 + max(qy, 0) ** 2) + min(max(qx, qy), 0) - th;
}
// pilar da borda lateral (do tubérculo infraglenoidal ao ângulo inferior)
const PILLAR = [[1.5, -2.3, 0], [2.6, -3.6, 0], [4.2, -5.9, 0.0], [5.8, -8.2, 0.0], [7.2, -10.2, 0.0]].map(([m, v, n]) => S3(m, v, n));
const PILLAR_R = [0.62, 0.5, 0.42, 0.34, 0.24];

// Espinha da escápula e acrômio numa faixa só: a espinha nasce em pé na face posterior e torce até virar o acrômio
// deitado sobre a cabeça do úmero. L: base da espinha (na placa) e depois a borda lateral do acrômio; R: crista e
// depois a borda medial do acrômio (onde fica a faceta da clavícula, na frente).
const ACR_ROWS = [
  [S3(10.15, 1.55, 0.1), S3(10.1, 1.75, 0.62), 0.34, 0.42],
  [S3(8.2, 1.65, 0.12), S3(8.15, 2.0, 1.3), 0.36, 0.56],
  [S3(6.2, 1.75, 0.14), S3(6.15, 2.35, 2.0), 0.36, 0.6],
  [S3(4.4, 1.85, 0.16), S3(4.35, 2.8, 2.62), 0.36, 0.62],
  [S3(2.9, 1.95, 0.24), S3(2.7, 3.38, 3.15), 0.36, 0.56],
  [P(1.5, 2.75, 1.4), P(0.6, 3.8, 3.45), 0.38, 0.46],
  [[-2.2, 3.75, -2.35], [-0.6, 4.1, -2.85], 0.44, 0.42],
  [[-2.7, 3.85, -0.5], [-0.6, 4.15, -0.75], 0.42, 0.4],
  [[-2.25, 3.68, 1.3], [-0.5, 4.0, 1.1], 0.38, 0.36],
  [[-1.45, 3.52, 2.0], [-0.95, 3.66, 1.95], 0.32, 0.3],
];
let ACR = null;
const acrSweep = () => ACR || (ACR = makeSweep(ACR_ROWS, 30));
const acromSdf = (x, y, z) => acrSweep()(x, y, z);
// processo coracoide: sobe do colo, dobra para a frente e para fora ("dedo dobrado"), ponta abaixo da clavícula
const CORA = [[3.65, 1.9, -1.55, 0.78], [3.55, 2.55, -0.45, 0.66]];
const CORA_ROWS = (() => {
  const C = [[3.55, 2.55, -0.45], [3.1, 2.78, 0.75], [2.3, 2.45, 2.1], [1.45, 1.95, 3.05], [1.0, 1.62, 3.45]];
  const W = [0.1, 0.26, 0.4, 0.5, 0.3], RR = [0.6, 0.47, 0.4, 0.38, 0.3];
  return C.map((c, i) => {
    const t = nrm3(add3(C[min(i + 1, C.length - 1)], C[max(i - 1, 0)], -1));
    const w = nrm3(cross3(UP, t));
    return [add3(c, w, W[i]), add3(c, w, -W[i]), RR[i], RR[i] * 0.86];   // a borda de fora (lateral) mais fina
  });
})();
let CRS = null;
const coraSweep = () => CRS || (CRS = makeSweep(CORA_ROWS, 16));
function scapAll(x, y, z) {
  let d = plate(x, y, z);
  d = smin(d, glenCup(x, y, z), 0.9);
  for (let i = 0; i < PILLAR.length - 1; i++) { const a = PILLAR[i], b = PILLAR[i + 1]; d = smin(d, capsule(x, y, z, a[0], a[1], a[2], b[0], b[1], b[2], PILLAR_R[i], PILLAR_R[i + 1]), 0.6); }
  // tubérculos supra e infraglenoidal
  { const p = add3(mul3(GN, 2.75), GE1, 1.55); d = smin(d, sphere(x - p[0], y - p[1], z - p[2], 0.42), 0.5); }
  { const p = add3(mul3(GN, 3.1), GE1, -2.2); d = smin(d, sphere(x - p[0], y - p[1], z - p[2], 0.55), 0.6); }
  // espinha + acrômio
  const ax = acrSweep();
  if (x > ax.lo[0] && x < ax.hi[0] && y > ax.lo[1] && y < ax.hi[1] && z > ax.lo[2] && z < ax.hi[2]) d = smin(d, ax(x, y, z), 0.7);   // filete largo: a espinha nasce da placa
  else d = min(d, max(ax.lo[0] - x, x - ax.hi[0], ax.lo[1] - y, y - ax.hi[1], ax.lo[2] - z, z - ax.hi[2]) + 0.5);
  // a concavidade da glenoide manda no encaixe (nada invade a face articular)
  d = smax(d, GC_R - len3(x - GCC[0], y - GCC[1], z - GCC[2]), 0.12);
  // coracoide (depois do recorte: a esfera da glenoide escavava a ponta, que virava uma "boca" oca)
  if (len3(x - 2.7, y - 2.3, z - 0.6) < 4.5) {
    let c = capsule(x, y, z, ...CORA[0].slice(0, 3), ...CORA[1].slice(0, 3), CORA[0][3], CORA[1][3]);
    c = smin(c, coraSweep()(x, y, z), 0.35);
    d = smin(d, c, 0.6);
  }
  return d;
}
// cartilagem da glenoide: entre a face óssea e uma esfera concêntrica com a cabeça (mais grossa na periferia)
const CG_IN = R_HEAD + CART_H + 0.02;
function glenCart(x, y, z) {
  const l = len3(x, y, z) || 1e-6;
  const { s, r, th } = glenPolar(x, y, z);
  return max(len3(x - GCC[0], y - GCC[1], z - GCC[2]) - (GC_R + 0.03), CG_IN - l, (r - (pearR(th) - 0.22)) * 0.85, 0.6 - s);
}
// Lábio da glenoide: anel de seção triangular em volta da borda (base grossa no osso, ponta fina sobre a cabeça)
const LAB_IN = CG_IN + 0.02;
function labrum(x, y, z) {
  const l = len3(x, y, z) || 1e-6;
  const { s, r, th } = glenPolar(x, y, z);
  if (s < 0.4) return 0.4 - s + 0.3;
  const R = pearR(th);
  const t = clamp01((r - (R - 0.45)) / 0.66);
  const thick = 0.05 + 0.48 * Math.pow(t, 0.85) * (1 + 0.08 * sin(3 * th + 0.4));
  const dr = max(LAB_IN - l, l - (LAB_IN + thick)), dt = max((R - 0.45) - r, r - (R + 0.22));
  return smax(dr * 0.85, dt * 0.85, 0.12);
}

/* Úmero proximal: cabeça (esfera), metáfise, tubérculo maior (lateral, com as facetas do manguito), tubérculo menor
   (na frente), sulco bicipital entre os dois e a diáfise, que termina em degradê. */
function humRaw(x, y, z) {
  let d = sphere(x, y, z, R_HEAD);
  d = smin(d, ellipsoid(x + 0.85, y + 1.35, z - 0.1, 1.95, 2.35, 1.85), 0.9);           // metáfise
  d = smin(d, ellipsoid(x + 2.0, y - 0.45, z + 0.35, 1.02, 1.45, 1.55), 0.85);          // tubérculo maior
  d = smin(d, ellipsoid(x + 1.7, y - 1.35, z + 0.15, 0.72, 0.5, 1.05), 0.6);            // faceta superior
  d = smin(d, ellipsoid(x - 0.0, y + 0.6, z - 1.95, 0.78, 1.0, 0.62), 0.6);             // tubérculo menor
  d = smin(d, capsule(x, y, z, -0.65, -2.0, 0.15, -0.4, -14.0, 0.4, 1.5, 1.08), 1.3);   // colo cirúrgico e diáfise
  d = smin(d, capsule(x, y, z, -1.55, -2.0, 1.25, -1.25, -6.6, 1.0, 0.36, 0.22), 0.7);   // lábio lateral do sulco
  d = smin(d, capsule(x, y, z, 0.2, -1.4, 1.75, -0.2, -5.6, 1.05, 0.3, 0.2), 0.7);       // lábio medial do sulco
  d = smin(d, ellipsoid(x + 1.5, y + 7.4, z - 0.55, 0.32, 1.35, 0.5), 0.7);             // tuberosidade deltoidea
  d = smax(d, -capsule(x, y, z, -0.75, 1.5, 2.55, -0.62, -6.0, 1.7, 0.4, 0.34), 0.3);     // sulco bicipital
  return d;
}
const humBone = (x, y, z) => max(humRaw(x, y, z), -HUM_CUT - 0.05 - y);
function headCart(x, y, z) {
  const l = len3(x, y, z) || 1e-6, b = l - R_HEAD;
  const c = (x * HA[0] + y * HA[1] + z * HA[2]) / l;
  const t = -0.06 + (CART_H + 0.06) * clamp01((c - 0.1) / 0.3);
  return max(b - t, -b - 0.2, -capsule(x, y, z, -0.75, 1.5, 2.55, -0.62, -6.0, 1.7, 0.5, 0.44));
}

/* Clavícula: S alongado; o terço lateral é achatado (largo de frente para trás) e encontra o acrômio na articulação
   acromioclavicular (uma fresta estreita); o resto é redondo e termina em degradê para o esterno. */
const CLAV_ROWS = (() => {
  const C = [[0.35, 4.12, 1.35], [1.9, 4.42, 2.25], [3.9, 4.6, 3.25], [6.3, 4.5, 3.95], [8.8, 4.3, 4.1], [11.3, 4.05, 3.8]];
  const W = [0.82, 0.72, 0.42, 0.12, 0.02, 0.0], RR = [0.4, 0.43, 0.5, 0.58, 0.62, 0.62];
  return C.map((c, i) => {
    const t = nrm3(add3(C[min(i + 1, C.length - 1)], C[max(i - 1, 0)], -1));
    const w = nrm3(cross3(UP, t));                    // horizontal, perpendicular ao eixo (frente-trás)
    return [add3(c, w, W[i]), add3(c, w, -W[i]), RR[i], RR[i]];
  });
})();
let CLV = null;
const clavSdf = (x, y, z) => (CLV || (CLV = makeSweep(CLAV_ROWS, 24)))(x, y, z);
const CLAV_CUT = 10.6;
const AC_PT = [-0.08, 4.02, 1.22];                     // centro da articulação acromioclavicular (repouso)
const SC_PT = [15.5, 3.6, 3.0];                        // articulação esternoclavicular (fora da cena): a clavícula gira aqui

/* ---------- Partes moles ---------- */
const scapRest = (x, y, z) => scapAll(x, y, z);
// Músculos do manguito como volumes lisos de fibras unidas (cápsulas encadeadas, ventre que afina até o tendão),
// assentados sobre os ossos e a cápsula na pose neutra. O ventre some em degradê perto da origem (o foco são os
// tendões que abraçam a cabeça). Peso de pele por vértice: 0 na origem (escápula), 1 na inserção (úmero).
function makeMuscle({ o, v, i, n, rad, around, k = 0.75, steps = 18, edge = false }) {
  const fibers = [];
  for (let f = 0; f < n; f++) {
    const t = f / (n - 1), C = [crAt(o, t), ...(v ? v.map((vv) => crAt(vv, t)) : []), crAt(i, t)];
    if (C.length === 2) C.splice(1, 0, lerp3(C[0], C[1], 0.5));
    const pts = []; for (let s = 0; s <= steps; s++) pts.push(crAt(C, s / steps));
    const R = pts.map((_, s) => rad(s / steps, t));
    for (let it = 0; it < 6; it++) {
      for (let s = 0; s <= steps; s++) {
        const p = pts[s], d = around(p[0], p[1], p[2]), need = R[s] * 0.92 + 0.03;
        if (d < need) { const e = 0.02, g = nrm3([around(p[0] + e, p[1], p[2]) - around(p[0] - e, p[1], p[2]), around(p[0], p[1] + e, p[2]) - around(p[0], p[1] - e, p[2]), around(p[0], p[1], p[2] + e) - around(p[0], p[1], p[2] - e)]); pts[s] = add3(p, g, need - d); }
      }
      if (it < 5) for (let s = 1; s < steps; s++) pts[s] = lerp3(pts[s], lerp3(pts[s - 1], pts[s + 1], 0.5), 0.5);
    }
    fibers.push({ pts, R, t });
  }
  const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
  for (const fb of fibers) fb.pts.forEach((p, s) => { for (let c = 0; c < 3; c++) { lo[c] = min(lo[c], p[c] - fb.R[s] - 1.0); hi[c] = max(hi[c], p[c] + fb.R[s] + 1.0); } });
  if (edge) {
    const pts = fibers.map((fb) => fb.pts[0]), R = fibers.map((fb) => fb.R[0] * 0.96);
    fibers.push({ pts, R, t: 0.5, edge: true });
  }
  const segs = [];
  fibers.forEach((fb, fi) => { for (let s = 0; s < fb.pts.length - 1; s++) { const a = fb.pts[s], b = fb.pts[s + 1]; segs.push([...a, ...b, fb.R[s], fb.R[s + 1], fb.edge ? 0 : (s + 0.5) / (fb.pts.length - 1), ...lerp3(a, b, 0.5), len3(b[0] - a[0], b[1] - a[1], b[2] - a[2]) / 2 + max(fb.R[s], fb.R[s + 1]), fi]); } });
  // dentro de uma fibra, união seca (sem os gomos que a união suave criava em cada emenda); entre fibras, suave
  const sdf = (x, y, z) => {
    let d = 9, cur = 9, cf = -1;
    for (const g of segs) {
      if (g[13] !== cf) { if (cf >= 0 && cur < 9) d = smin(d, cur, k); cur = 9; cf = g[13]; }
      if (len3(x - g[9], y - g[10], z - g[11]) - g[12] > min(cur, d + k)) continue;
      cur = min(cur, capsule(x, y, z, g[0], g[1], g[2], g[3], g[4], g[5], g[6], g[7]));
    }
    return cur < 9 ? smin(d, cur, k) : d;
  };
  const along = (x, y, z) => { let best = 1e9, u = 0; for (const g of segs) { const dd = (x - g[9]) ** 2 + (y - g[10]) ** 2 + (z - g[11]) ** 2; if (dd < best) { best = dd; u = g[8]; } } return u; };
  const stria = (x, y, z) => {
    let b1 = 1e9, b2 = 1e9, f1 = -1, u1 = 0;
    const best = new Map();
    for (const g of segs) {
      if (len3(x - g[9], y - g[10], z - g[11]) - g[12] > 1.0) continue;
      const d = capsule(x, y, z, g[0], g[1], g[2], g[3], g[4], g[5], g[6], g[7]), o2 = best.get(g[13]);
      if (o2 === undefined || d < o2[0]) best.set(g[13], [d, g[8]]);
    }
    for (const [fi, [d, u]] of best) { if (d < b1) { b2 = b1; b1 = d; f1 = fi; u1 = u; } else if (d < b2) b2 = d; }
    if (f1 < 0) return 0;
    const line = 1 - sm01(abs(b2 - b1) / 0.12), tone = 0.5 + 0.5 * sin(f1 * 2.4 + 0.7);
    return (0.22 * line + 0.08 * tone) * (1 - sm01((u1 - 0.6) / 0.16));
  };
  const mid = fibers[n >> 1].pts;   // (o rolo da origem fica no fim da lista)
  return { sdf, lo, hi, along, stria, fibers: fibers.filter((fb) => !fb.edge), mid, o: mid[0], ins: mid[mid.length - 1] };
}
// ponto na fossa: projeta no osso do lado de trás (side 1) ou da frente (side -1) do plano da escápula
const fossa = (m, v, side) => onSurf(plate, S3(m, v, side * 1.2), 12);
const CAPS_R = R_HEAD + CART_H + 0.2;                                           // raio da cápsula sobre a cabeça
// por onde as fibras não podem passar: ossos, a cartilagem e a cápsula (os tendões ficam por cima dela)
const cuffAround = (x, y, z) => min(scapAll(x, y, z), humRaw(x, y, z), len3(x, y, z) - CAPS_R - 0.06);
function buildCuff() {
  // ventre inteiro (da borda da escápula ao tendão), como os músculos do quadril: leque liso que converge num tendão
  // curto; as fibras do meio são mais grossas (ventre convexo) e as pontas, arredondadas (sem plano de corte)
  const fib = (r1, belly, u0 = 0.42, du = 0.42) => (u, t) => {
    const b = belly * (0.68 + 0.32 * sin(Math.PI * t)) * (0.82 + 0.18 * sin(Math.PI * clamp01(u / 0.7)));   // fibras da borda mais finas, mas sem abrir fresta entre elas
    return (b + (r1 - b) * sm01((u - u0) / du)) * (0.86 + 0.14 * sm01(u / 0.06)) * (u > 0.95 ? 1 - 0.3 * sm01((u - 0.95) / 0.05) : 1);
  };
  // supraespinal: da fossa acima da espinha (desde a borda medial), por baixo do acrômio e da articulação
  // acromioclavicular, sobre o alto da cabeça até a faceta superior do tubérculo maior
  const SUPRA = makeMuscle({
    o: [fossa(9.5, 2.35, 1), fossa(9.2, 3.55, 1)],
    v: [[fossa(6.4, 2.3, 1), fossa(6.4, 3.25, 1)], [[1.5, 3.15, -1.6], [1.75, 3.25, -0.25]], [[-0.35, 3.05, -0.75], [-0.1, 3.0, 0.55]]],
    i: [[-1.95, 2.25, -0.35], [-1.6, 2.4, 0.75]],
    n: 7, around: cuffAround, k: 0.45, rad: fib(0.2, 0.62, 0.5, 0.36), steps: 22, edge: true,
  });
  // infraespinal: da fossa abaixo da espinha (borda medial), por trás da cabeça, até a faceta média do tubérculo maior
  const INFRA = makeMuscle({
    o: [fossa(9.4, 0.7, 1), fossa(9.35, -3.1, 1), fossa(8.3, -7.0, 1)],
    v: [[fossa(5.9, 0.55, 1), fossa(5.6, -4.4, 1)], [[1.6, 1.2, -3.4], [1.9, -1.6, -3.1]], [[-0.5, 1.25, -2.9], [-0.35, -0.15, -3.0]]],
    i: [[-2.35, 1.35, -1.25], [-2.5, 0.55, -1.55]],
    n: 12, around: cuffAround, k: 0.45, rad: fib(0.2, 0.68), steps: 22, edge: true,
  });
  // redondo menor: da borda lateral (face de trás), por trás e por baixo da cabeça, até a faceta inferior do tubérculo maior
  const TMIN = makeMuscle({
    o: [fossa(5.1, -5.4, 1), fossa(6.7, -8.3, 1)],
    v: [[[1.5, -2.3, -3.0], [1.75, -3.6, -2.75]], [[-0.85, -0.85, -2.85], [-0.75, -2.0, -2.6]]],
    i: [[-2.45, -0.15, -1.6], [-2.2, -1.05, -1.5]],
    n: 5, around: cuffAround, k: 0.42, rad: fib(0.21, 0.56, 0.35, 0.45), steps: 20, edge: true,
  });
  // subescapular: da face costal (da frente) inteira da escápula, passando na frente da articulação, até o tubérculo menor
  const SUBS = makeMuscle({
    o: [fossa(9.0, 2.4, -1), fossa(9.4, -2.4, -1), fossa(8.2, -8.4, -1)],
    v: [[fossa(5.6, 1.7, -1), fossa(5.3, -5.2, -1)], [[2.75, 1.55, 1.25], [2.9, -2.2, 1.05]], [[1.35, 1.2, 2.65], [1.45, -1.25, 2.55]]],
    i: [[0.25, 0.55, 2.55], [0.35, -1.45, 2.3]],
    n: 13, around: cuffAround, k: 0.48, rad: fib(0.21, 0.72), steps: 22, edge: true,
  });
  // cabeça longa do bíceps: nasce larga no tubérculo supraglenoidal e no alto do lábio, passa achatada por dentro da
  // articulação, rente à cabeça, entra redonda no sulco entre os tubérculos e engrossa no ventre do braço (que some
  // no mesmo degradê da diáfise)
  const BO = add3(mul3(GN, 2.62), GE1, 1.45);
  const BP = [BO, [0.78, 2.6, 0.82], [-0.42, 1.85, 2.1], [-0.75, 0.4, 2.52], [-0.69, -2.4, 2.17], [-0.59, -6.0, 2.0], [-0.45, -9.0, 2.25], [-0.3, -12.6, 2.45]];
  const BW = [0.4, 0.34, 0.2, 0.05, 0, 0, 0, 0];
  const side = (i) => (i === 0 ? GE2 : nrm3(cross3(nrm3(BP[i]), nrm3(add3(BP[min(i + 1, BP.length - 1)], BP[max(i - 1, 0)], -1)))));
  const pair = (i) => [add3(BP[i], side(i), -BW[i]), add3(BP[i], side(i), BW[i])];
  const BIC = makeMuscle({
    o: pair(0), v: BP.slice(1, -1).map((_, j) => pair(j + 1)), i: pair(BP.length - 1),
    n: 5, around: (x, y, z) => min(scapAll(x, y, z), humRaw(x, y, z) + 0.2, len3(x, y, z) - CART_H - R_HEAD - 0.03), k: 0.24, steps: 36,
    rad: (u) => (0.12 + 0.07 * sm01((u - 0.14) / 0.16) + 0.16 * sm01((u - 0.66) / 0.3)) * (0.8 + 0.2 * sm01(u / 0.05)),
  });
  const REG = {};
  for (const [k, M, u0] of [['supraespinal', SUPRA, 0.74], ['infraespinal', INFRA, 0.76], ['redondo-menor', TMIN, 0.72], ['subescapular', SUBS, 0.76]]) { REG[k] = tendonRegion(M, u0); REG[k].c = M.mid[Math.round(0.42 * (M.mid.length - 1))]; }   // c: meio do ventre (a câmera mira o músculo inteiro)
  return { SUPRA, INFRA, TMIN, SUBS, BIC, REG };
}
// Músculos: ao escolher, acende com força só o trecho tendíneo; o ventre fica na pedra.
function tendonRegion(M, u0) {
  const f = M.fibers, mid = f[f.length >> 1].pts, at = (u) => mid[Math.round(u * (mid.length - 1))];
  let r = 0; for (const fb of f) { const s = Math.round(u0 * (fb.pts.length - 1)), p = fb.pts[s]; r = max(r, len3(p[0] - at(u0)[0], p[1] - at(u0)[1], p[2] - at(u0)[2]) + fb.R[s] + 0.3); }
  for (const fb of f) { const p = fb.pts[fb.pts.length - 1]; r = max(r, len3(p[0] - at(1)[0], p[1] - at(1)[1], p[2] - at(1)[2]) + 0.4); }
  return { a: at(u0), b: at(1), r: max(0.9, r) };
}
let CU = null;
const cuff = () => CU || (CU = buildCuff());
const MUS_KEYS = { supraespinal: 'SUPRA', infraespinal: 'INFRA', 'redondo-menor': 'TMIN', subescapular: 'SUBS', biceps: 'BIC' };
const musSdf = (k) => (x, y, z) => cuff()[MUS_KEYS[k]].sdf(x, y, z);
const musWeight = (k, u0, du) => (x, y, z) => sm01((cuff()[MUS_KEYS[k]].along(x, y, z) - u0) / du);

/* Cápsula articular: manga fina em volta da cabeça, presa no colo da glenoide (por fora do lábio) e no colo anatômico
   do úmero; embaixo é mais longa (recesso axilar), frouxa com o braço ao lado do corpo. */
const HCAPS = 0.06;
function capsulaSdf(x, y, z) {
  const l = len3(x, y, z) || 1e-6;
  if (l < 1.8 || l > 4.4) return abs(l - 3) - 1.0;
  const { r, th, s } = glenPolar(x, y, z);
  const cg = s / l;
  const R = pearR(th);
  const rimC = cos(Math.asin(min(0.97, (R + 0.34) / 3.15)));                       // cosseno do ângulo da borda (por fora do lábio)
  const ch = (x * HA[0] + y * HA[1] + z * HA[2]) / l;
  const low = sm01((-y / l - 0.2) / 0.6);                                          // embaixo, o recesso axilar
  const Rc = CAPS_R + 0.42 * sm01((cg - (rimC - 0.28)) / 0.26) + 0.22 * low * sm01((0.25 - ch) / 0.4);
  let d = abs(l - Rc - HCAPS) - HCAPS;
  d = smax(d, (cg - rimC) * l, 0.12);                                              // termina na borda da glenoide
  const cEnd = 0.04 - 0.3 * low;                                                   // no úmero: colo anatômico (mais baixo embaixo)
  d = smax(d, (cEnd - ch) * l, 0.12);
  return d;
}
const capsWeight = (x, y, z) => { const l = len3(x, y, z) || 1e-6; const c = (x * GN[0] + y * GN[1] + z * GN[2]) / l; return sm01((0.62 - c) / 0.8); };
/* Bursa subacromial: bolsa em lente entre o acrômio e o tendão do supraespinal, que se estende para fora sobre o
   tubérculo maior (porção subdeltoidea). */
const BUR_DIR = nrm3([-0.62, 1.0, 0.12]), BUR_E1 = nrm3(cross3(BUR_DIR, [0, 0, 1])), BUR_E2 = nrm3(cross3(BUR_E1, BUR_DIR));
function bursa(x, y, z) {
  const l = len3(x, y, z) || 1e-6;
  const a = (x * BUR_E1[0] + y * BUR_E1[1] + z * BUR_E1[2]) / l, b = (x * BUR_E2[0] + y * BUR_E2[1] + z * BUR_E2[2]) / l;
  const c = (x * BUR_DIR[0] + y * BUR_DIR[1] + z * BUR_DIR[2]) / l;
  const e = len3(a / 0.52, b / 0.62, 0) * (1 + 0.06 * sin(5 * a + 2 * b + 0.4)) + (c < 0 ? 9 : 0);
  const half = 0.035 + 0.1 * clamp01(1 - e * e);
  const base = 3.16;
  return smax(abs(l - base - half) - half, (e - 1) * 1.6, 0.12);
}
const bursaWeight = () => 0.5;

// Peças: [estrutura, sdf da grade, sdf do sombreamento, mínimo, máximo, passo, referencial, peso de pele]
// Referenciais: 's' escápula, 'h' úmero, 'c' clavícula; com peso, a malha tem pele entre escápula e úmero.
const PARTS = [
  ['escapula', scapAll, scapAll, [-3.9, -11.9, -8.4], [11.9, 5.4, 4.5], 0.16, 's'],
  ['cartilagem', glenCart, glenCart, [0.4, -2.6, -3.0], [3.4, 2.4, 1.4], 0.1, 's'],
  ['labio', labrum, labrum, [0.2, -2.9, -3.3], [3.4, 2.6, 1.7], 0.085, 's'],
  ['umero', humBone, humBone, [-3.5, -12.6, -2.7], [2.6, 2.6, 3.2], 0.15, 'h'],
  ['cartilagem', headCart, headCart, [-2.8, -2.8, -2.8], [2.8, 2.8, 2.8], 0.13, 'h'],
  ['clavicula', clavSdf, clavSdf, [-0.9, 2.9, -0.2], [12.4, 5.5, 5.2], 0.14, 'c'],
  ['capsula', capsulaSdf, capsulaSdf, [-3.6, -3.6, -3.6], [3.8, 3.6, 3.6], 0.085, 's', capsWeight],
  ['bursa', bursa, bursa, [-3.7, 1.0, -2.4], [0.9, 3.9, 2.4], 0.075, 's', bursaWeight],
  ['supraespinal', musSdf('supraespinal'), musSdf('supraespinal'), () => cuff().SUPRA.lo, () => cuff().SUPRA.hi, 0.15, 's', musWeight('supraespinal', 0.58, 0.3)],
  ['infraespinal', musSdf('infraespinal'), musSdf('infraespinal'), () => cuff().INFRA.lo, () => cuff().INFRA.hi, 0.16, 's', musWeight('infraespinal', 0.58, 0.3)],
  ['redondo-menor', musSdf('redondo-menor'), musSdf('redondo-menor'), () => cuff().TMIN.lo, () => cuff().TMIN.hi, 0.15, 's', musWeight('redondo-menor', 0.55, 0.32)],
  ['subescapular', musSdf('subescapular'), musSdf('subescapular'), () => cuff().SUBS.lo, () => cuff().SUBS.hi, 0.16, 's', musWeight('subescapular', 0.58, 0.3)],
  ['biceps', musSdf('biceps'), musSdf('biceps'), () => cuff().BIC.lo, () => cuff().BIC.hi, 0.08, 's', musWeight('biceps', 0.08, 0.16)],
];
const THIN = new Set(['cartilagem', 'labio', 'bursa', 'capsula', 'biceps']);
const STRIA = { supraespinal: 'SUPRA', infraespinal: 'INFRA', 'redondo-menor': 'TMIN', subescapular: 'SUBS' };

/* ---------- Surface nets: SDF -> malha suave (com pré-passo grosso) ---------- */
function surfaceNets(sdf, lo, hi, h, shade = sdf) {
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
  const V = new Int32Array(nx * ny * nz).fill(-1);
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
    V[I(i, j, k)] = pos.length / 3;
    pos.push(lo[0] + (i + sx / cnt) * h, lo[1] + (j + sy / cnt) * h, lo[2] + (k + sz / cnt) * h);
  }
  const idx = [];
  const quad = (a, b, c, d, out) => {
    if (a < 0 || b < 0 || c < 0 || d < 0) return;
    if (out) idx.push(a, b, c, a, c, d); else idx.push(a, c, b, a, d, c);
  };
  for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const in0 = F[I(i, j, k)] < 0;
    if (i < nx - 1 && j > 0 && k > 0 && in0 !== (F[I(i + 1, j, k)] < 0)) quad(V[I(i, j - 1, k - 1)], V[I(i, j, k - 1)], V[I(i, j, k)], V[I(i, j - 1, k)], in0);
    if (j < ny - 1 && i > 0 && k > 0 && in0 !== (F[I(i, j + 1, k)] < 0)) quad(V[I(i - 1, j, k - 1)], V[I(i - 1, j, k)], V[I(i, j, k)], V[I(i, j, k - 1)], in0);
    if (k < nz - 1 && i > 0 && j > 0 && in0 !== (F[I(i, j, k + 1)] < 0)) quad(V[I(i - 1, j - 1, k)], V[I(i, j - 1, k)], V[I(i, j, k)], V[I(i - 1, j, k)], in0);
  }
  const Pp = new Float32Array(pos), N = new Float32Array(pos.length), e = h * 0.3;
  const grad = (f, x, y, z, o) => {
    const a = f(x + e, y - e, z - e), b = f(x - e, y - e, z + e), c = f(x - e, y + e, z - e), d = f(x + e, y + e, z + e);
    o[0] = a - b - c + d; o[1] = -a - b + c + d; o[2] = -a + b - c + d;
    const l = len3(o[0], o[1], o[2]) || 1; o[0] /= l; o[1] /= l; o[2] /= l;
  };
  const g = [0, 0, 0];
  for (let p = 0; p < Pp.length; p += 3) {
    let x = Pp[p], y = Pp[p + 1], z = Pp[p + 2];
    const f = shade !== sdf && abs(shade(x, y, z)) < h * 1.2 ? shade : sdf;
    for (let it = 0; it < 2; it++) {
      const d = max(-h * 0.5, min(h * 0.5, f(x, y, z)));
      grad(f, x, y, z, g); x -= g[0] * d; y -= g[1] * d; z -= g[2] * d;
    }
    grad(f, x, y, z, g);
    Pp[p] = x; Pp[p + 1] = y; Pp[p + 2] = z; N[p] = g[0]; N[p + 1] = g[1]; N[p + 2] = g[2];
  }
  return { P: Pp, N, idx: Pp.length / 3 > 65535 ? new Uint32Array(idx) : new Uint16Array(idx) };
}
const THICK_STEPS = [0.18, 0.4, 0.7, 1.1, 1.6, 2.3, 3.2, 4.4];
function thickness(Pp, N, sdf) {
  const T = new Float32Array(Pp.length / 3);
  for (let v = 0, p = 0; p < Pp.length; p += 3, v++) {
    let prev = 0, prevD = -0.05, t = 4.8;
    for (const s of THICK_STEPS) {
      const d = sdf(Pp[p] - N[p] * s, Pp[p + 1] - N[p + 1] * s, Pp[p + 2] - N[p + 2] * s);
      if (d > 0) { t = prev + (s - prev) * clamp01(-prevD / (d - prevD || 1)); break; }
      prev = s; prevD = d;
    }
    T[v] = max(t, 0.1);
  }
  return T;
}
function occlusion(Pp, N, sdf) {
  const O = new Float32Array(Pp.length / 3);
  for (let v = 0, p = 0; p < Pp.length; p += 3, v++) {
    let o = 0;
    for (const [d, w] of [[0.3, 0.45], [0.75, 0.35], [1.5, 0.2]]) o += w * clamp01((d - sdf(Pp[p] + N[p] * d, Pp[p + 1] + N[p + 1] * d, Pp[p + 2] + N[p + 2] * d)) / d);
    O[v] = clamp01(o * 1.6);
  }
  return O;
}
function buildPart(i, fine) {
  const [k, sdf, shade, lo0, hi0, h, frame, weight] = PARTS[i];
  const lo = typeof lo0 === 'function' ? lo0() : lo0, hi = typeof hi0 === 'function' ? hi0() : hi0;
  const { P: Pp, N, idx } = surfaceNets(sdf, lo, hi, h * (THIN.has(k) ? min(fine, 1.12) : k === 'escapula' ? min(fine, 1.06) : fine), shade)   // a placa da escápula é fina: com o passo x1,3 do celular abria furos;
  // a oclusão das peças finas mede também os ossos em volta (cantos escuros onde a peça encosta)
  const occ = frame === 'h' ? (x, y, z) => min(sdf(x, y, z), humRaw(x, y, z)) : sdf;
  const r = { i, k, frame, P: Pp, N, T: thickness(Pp, N, sdf), O: occlusion(Pp, N, occ), idx };
  const st = STRIA[k];
  if (st) { const M = cuff()[st]; for (let v = 0; v < r.O.length; v++) r.O[v] = min(1, r.O[v] + M.stria(Pp[v * 3], Pp[v * 3 + 1], Pp[v * 3 + 2])); }
  if (weight) {
    const n = Pp.length / 3; let W = new Float32Array(n); for (let v = 0; v < n; v++) W[v] = weight(Pp[v * 3], Pp[v * 3 + 1], Pp[v * 3 + 2]);
    const S = new Float32Array(n), Cc = new Float32Array(n);
    for (let it = 0; it < 8; it++) {
      S.fill(0); Cc.fill(0);
      for (let t = 0; t < idx.length; t += 3) { const a = idx[t], b = idx[t + 1], c = idx[t + 2]; S[a] += W[b] + W[c]; S[b] += W[a] + W[c]; S[c] += W[a] + W[b]; Cc[a] += 2; Cc[b] += 2; Cc[c] += 2; }
      const Wn = new Float32Array(n); for (let v = 0; v < n; v++) Wn[v] = Cc[v] ? W[v] * 0.4 + 0.6 * S[v] / Cc[v] : W[v]; W = Wn;
    }
    r.W = W;
  }
  return r;
}

/* O mesmo arquivo roda como Worker: calcula as malhas e devolve os buffers. */
const IN_WORKER = typeof WorkerGlobalScope !== 'undefined' && typeof self !== 'undefined' && self instanceof WorkerGlobalScope;
if (IN_WORKER) {
  self.onmessage = (e) => {
    const fine = e.data?.fine || 1;
    const list = Array.isArray(e.data?.parts) ? e.data.parts : PARTS.map((_, i) => i);
    for (const i of list) {
      const r = buildPart(i, fine);
      self.postMessage(r, [r.P.buffer, r.N.buffer, r.T.buffer, r.O.buffer, r.idx.buffer, ...(r.W ? [r.W.buffer] : [])]);
    }
    self.postMessage({ done: true, reg: e.data?.reg === false ? null : cuff().REG });   // as regiões dos músculos vêm de um Worker só
  };
}

/* ---------- Estruturas: vista da câmera e âncora do rótulo ---------- */
// view: [azimute (graus, de +Z para +X), polar (graus a partir de +Y), distância relativa]
// âncora: ['s' escápula | 'h' úmero | 'c' clavícula, x, y, z]
const STRUCTS = {
  escapula: { view: [-150, 80, 1], anchor: ['s', ...P(6.5, -3.5, 0.6)] },
  glenoide: { view: [-118, 92, 0.8], anchor: ['s', ...add3(mul3(GN, 2.45), GE2, 0.5)] },
  acromio: { view: [-62, 62, 0.82], anchor: ['s', -1.9, 4.25, 0.2] },
  clavicula: { view: [-18, 66, 0.9], anchor: ['c', 3.6, 4.75, 3.2] },
  umero: { view: [-46, 86, 0.95], anchor: ['h', -1.5, -4.5, 1.6] },
  supraespinal: { view: [-128, 46, 0.98], anchor: ['h', -0.9, 2.95, 0.2] },
  infraespinal: { view: [-138, 84, 1.0], anchor: ['h', -1.6, 1.0, -2.7] },
  'redondo-menor': { view: [-150, 98, 0.92], anchor: ['h', -1.6, -1.2, -2.6] },
  subescapular: { view: [12, 88, 0.98], anchor: ['h', 0.8, -0.2, 2.95] },
  bursa: { view: [-64, 70, 0.78], anchor: ['s', -1.75, 3.25, 0.4] },
  labio: { view: [-118, 92, 0.76], anchor: ['s', ...add3(mul3(GN, 2.2), GE1, -1.85)] },
  biceps: { view: [-34, 74, 0.84], anchor: ['h', -0.78, -1.6, 2.5] },
  capsula: { view: [-30, 100, 0.8], anchor: ['h', 0.9, -2.3, 1.25] },
};
const VIEWS = { front: [0, 86], side: [-90, 84], back: [180, 84], home: [-12, 80] };   // home: de frente e um pouco de lado (a cabeça do úmero se destaca da glenoide)
// Regiões da escápula (uma malha só): cápsula [a, b, raio] no referencial da escápula
const REGIONS = {
  acromio: { a: [-2.3, 3.9, -2.0], b: [-1.2, 3.85, 1.6], r: 1.55, ex: 0 },
  glenoide: { a: mul3(GN, 2.4), b: mul3(GN, 3.0), r: 2.25, ex: 0 },
};
const SCAP_REG = Object.keys(REGIONS);
const matKeyOf = (k) => (SCAP_REG.includes(k) ? 'escapula' : k);
const inSel = (k, s) => !!s && (k === matKeyOf(s));
let MUSCLE_REG = {};
const setMuscleReg = (reg) => { MUSCLE_REG = reg || {}; for (const [k, g] of Object.entries(MUSCLE_REG)) if (STRUCTS[k]) STRUCTS[k].anchor = ['h', ...lerp3(g.a, g.b, 0.62)]; };
function regionOf(x, y, z) {
  for (const [k, g] of Object.entries(REGIONS)) if (capsule(x, y, z, ...g.a, ...g.b, g.r, g.r) < 0) return k;
  return null;
}
// pontos do tubérculo maior (e da inserção do supraespinal) usados para medir o espaço sob o acrômio
const GT_PTS = [[-1.95, 2.15, -0.3], [-1.65, 2.25, 0.6], [-2.45, 1.55, -0.1], [-2.3, 1.75, 0.65], [-1.4, 2.4, 0.1]];

/* ---------- Material de ônix (mesmo do quadril: estratos, luz que atravessa, reflexo polido pequeno) ---------- */
const NOISE = /* glsl */`
varying vec3 vObj; varying vec3 vNObj; varying vec3 vVdObj; varying float vThick; varying float vWy; varying float vOcc;
uniform float uCutSph; uniform float uLig, uSel, uHover, uGhost, uGhostEdge, uVeinAmt, uCutPos, uScale, uSeed, uGlowAmt, uThick0, uDiff, uTau0, uDensK, uVeinW, uCloud, uRimK;
uniform vec3 uCutAxis, uBandDir, uAxis, uGlow, uMint, uCream, uHoney, uAmber, uSigma, uRimC, uBrass;
uniform vec3 uRegA, uRegB, uHovA, uHovB; uniform float uRegR, uRegX, uRegOn, uHovR, uHovX, uHovOn;
float kh3(vec3 p){ p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float kvn(vec3 x){ vec3 i = floor(x); vec3 f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(kh3(i), kh3(i + vec3(1,0,0)), f.x), mix(kh3(i + vec3(0,1,0)), kh3(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(kh3(i + vec3(0,0,1)), kh3(i + vec3(1,0,1)), f.x), mix(kh3(i + vec3(0,1,1)), kh3(i + vec3(1,1,1)), f.x), f.y), f.z); }
float kfbm2(vec3 p){ return 0.5 * kvn(p) + 0.25 * kvn(p * 2.03 + 7.1) + 0.125; }
float kh1(float n){ return fract(sin(n * 127.1 + uSeed * 31.7) * 43758.5453); }
vec3 gOnyxW;
float onyxT(vec3 p, float detail){
  vec3 q = p * uScale + vec3(uSeed, uSeed * 0.71, uSeed * 1.37);
  if (detail > 0.5) gOnyxW = vec3(kfbm2(q * 0.3), kfbm2(q * 0.3 + vec3(5.2, 1.3, 2.8)), kfbm2(q * 0.3 + vec3(9.7, 4.1, 7.3))) - 0.5;
  vec3 qw = q + gOnyxW * 3.2;
  float w2 = detail > 0.5 ? kvn(qw * 1.2 + 3.3) - 0.5 : 0.0;
  vec3 n = normalize(uAxis * 0.58 + uBandDir * 0.81);
  vec3 c = vec3(sin(uSeed * 1.9) * 2.8, cos(uSeed * 1.3) * 2.5, 1.6 + sin(uSeed) * 1.3);
  float t = (dot(qw, n) * 1.5 + length(qw - c) * 1.2 + w2 * 0.7) * 1.05;
  return t + 0.45 * sin(t * 0.53 + uSeed) + 0.26 * sin(t * 1.37 + 2.1);
}
vec4 onyxBand(float h){
  return h < 0.46 ? vec4(1.0, 0.99, 0.976, 0.05) : h < 0.72 ? vec4(0.90, 0.895, 0.875, -0.18) : h < 0.9 ? vec4(uCream, 0.22) : vec4(uHoney, 0.7);
}
vec3 onyxCol(float t, vec3 p, out float dens){
  float id = floor(t), f = fract(t), fw = max(fwidth(t), 1e-4);
  vec4 b = mix(onyxBand(kh1(id)), onyxBand(kh1(id + 1.0)), smoothstep(0.62, 0.98, f));
  b = mix(b, vec4(0.97, 0.962, 0.94, 0.08), smoothstep(0.25, 0.6, fw));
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
float kcap(vec3 p, vec3 a, vec3 b, float r){ vec3 pa = p - a, ba = b - a; float h = clamp(dot(pa, ba) / max(dot(ba, ba), 1e-5), 0.0, 1.0); return length(pa - ba * h) - r; }
float kregion(vec3 p, vec3 a, vec3 b, float r, float ex, float on){
  float m = (1.0 - smoothstep(-0.22, 0.22, kcap(p, a, b, r))) * (ex > 0.0 ? smoothstep(ex - 0.15, ex + 0.15, length(p)) : 1.0);
  return mix(1.0, m, on);
}
`;
function onyxMaterial(THREE, o) {
  const m = new THREE.MeshPhysicalMaterial({
    color: '#ffffff', roughness: o.roughness ?? 0.16, metalness: 0, envMapIntensity: o.env ?? 0.7,
    sheen: o.sheen ?? 0, sheenColor: new THREE.Color('#f1f4f7'), sheenRoughness: 0.6, transparent: true, opacity: 1,
  });
  const C = (c) => new THREE.Color(c);
  const u = {
    uLig: { value: o.lig ? 1 : 0 }, uSel: { value: 0 }, uHover: { value: 0 }, uGhost: { value: 0 }, uGhostEdge: { value: o.ghostEdge ?? 0.6 }, uVeinAmt: { value: o.veinAmt ?? 1 }, uGlowAmt: { value: o.glowAmt ?? 1 },
    uCutPos: { value: o.cutPos ?? 999 }, uCutSph: { value: o.cutSph ? 1 : 0 }, uCutAxis: { value: new THREE.Vector3(...(o.cutAxis || [0, 1, 0])) }, uScale: { value: o.scale ?? 0.5 }, uSeed: { value: o.seed ?? 0 },
    uBandDir: { value: new THREE.Vector3(...nrm3(o.bandDir || [1, 0, 0.42])) }, uThick0: { value: o.thick0 ?? 0.8 }, uDiff: { value: o.diff ?? 0.46 }, uTau0: { value: o.tau0 ?? 0.2 }, uDensK: { value: o.densK ?? 0.6 }, uVeinW: { value: o.veinW ?? 0.02 }, uCloud: { value: o.cloud ?? 0.28 },
    uGlow: { value: C(o.glow || '#FFE2B8').multiplyScalar(o.glowK ?? 1.45) }, uMint: { value: C('#8db4d6') },
    uCream: { value: C(o.cream || '#FBF7EE') }, uHoney: { value: C(o.honey || '#EADBBF') }, uAmber: { value: C(o.amber || '#C09A62') },
    uSigma: { value: new THREE.Vector3(...(o.sigma || [0.06, 0.12, 0.26])) },
    uAxis: { value: new THREE.Vector3(...nrm3(o.axis || [0, 1, 0])) }, uRimK: { value: o.rimK ?? (o.lig ? 0.22 : 0.75) }, uRimC: { value: C('#dbe7f1') }, uBrass: { value: C('#b7bfc4') },
    uRegA: { value: new THREE.Vector3() }, uRegB: { value: new THREE.Vector3() }, uRegR: { value: 1 }, uRegX: { value: 0 }, uRegOn: { value: 0 },
    uHovA: { value: new THREE.Vector3() }, uHovB: { value: new THREE.Vector3() }, uHovR: { value: 1 }, uHovX: { value: 0 }, uHovOn: { value: 0 },
  };
  m.userData.u = u;
  m.userData.alpha = o.alpha ?? 1;
  const fade = (o.cutPos ?? 999) < 900;
  m.userData.cut = fade;
  m.customProgramCacheKey = () => (fade ? 'pastore-onyx-ombro-1-fade' : 'pastore-onyx-ombro-1');
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, u);
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aThick; attribute float aOcc;\nvarying vec3 vObj; varying vec3 vNObj; varying vec3 vVdObj; varying float vThick; varying float vWy; varying float vOcc;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vObj = position; vNObj = normal; vThick = aThick; vOcc = aOcc;
        vWy = (modelMatrix * vec4(position, 1.0)).y;
        vVdObj = position - transpose(mat3(modelMatrix)) * (cameraPosition - modelMatrix[3].xyz);`);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>\n${NOISE}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        vec3 kV = normalize(vVdObj), kNo = normalize(vNObj);
        float kTh = vThick > 0.001 ? vThick : uThick0;
        vec3 kRd = normalize(kV - kNo * 0.55);
        float kD0, kD1, kD2;
        vec3 kP1 = vObj + kRd * min(0.8, kTh * 0.35), kP2 = vObj + kRd * min(2.2, kTh * 0.75);
        vec3 kC0 = onyxCol(onyxT(vObj, 1.0), vObj, kD0);
        vec3 kC1 = onyxCol(onyxT(kP1, 0.0), kP1, kD1);
        vec3 kC2 = onyxCol(onyxT(kP2, 0.0), kP2, kD2);
        kC0 = mix(kC0, vec3(dot(kC0, vec3(0.3, 0.59, 0.11))) * vec3(1.0, 0.99, 0.97), 0.65);
        kC1 = mix(kC1, vec3(dot(kC1, vec3(0.3, 0.59, 0.11))) * vec3(1.0, 0.985, 0.96), 0.3);
        vec3 kMilk = vec3(1.0, 0.99, 0.976);
        vec3 kStone = mix(kMilk, kC0, 0.6) * 0.34 + kC1 * 0.36 + kC2 * vec3(1.0, 0.97, 0.92) * 0.30;
        float kDens = kD0 * 0.3 + kD1 * 0.36 + kD2 * 0.34;
        vec3 kQc = vObj * uScale * 1.6 + uSeed * 1.7 + 11.0 + gOnyxW;
        float kCl = smoothstep(0.45, 0.78, kfbm2(kQc));
        kStone = mix(kStone, kMilk, uCloud * 1.5 * kCl);
        kDens *= 1.0 - 0.5 * kCl;
        float kXr = abs(kvn(vObj * uScale * 2.4 + vec3(uSeed, 2.0, 5.0) + gOnyxW * 2.0) - 0.5);
        float kXv = (1.0 - smoothstep(0.0, fwidth(kXr) * 1.3 + 0.004, kXr)) * smoothstep(0.5, 0.72, kvn(vObj * uScale * 0.5 + uSeed + 2.0));
        kStone = mix(kStone, vec3(1.07, 1.06, 1.04), 0.6 * kXv * (1.0 - uLig));
        kDens *= 1.0 - 0.45 * kXv;
        kStone = mix(vec3(dot(kStone, vec3(0.333))), kStone, uVeinAmt);
        kStone = mix(kStone, uCream, uLig * 0.85);
        float kSelM = uSel * kregion(vObj, uRegA, uRegB, uRegR, uRegX, uRegOn);
        float kHovM = uHover * kregion(vObj, uHovA, uHovB, uHovR, uHovX, uHovOn);
        float kAo = 1.0 - 0.62 * vOcc;
        float kCore = smoothstep(1.4, 4.0, kTh) * (1.0 - uLig);
        float kNv = clamp(abs(dot(kNo, kV)), 0.0, 1.0);
        diffuseColor.rgb = mix(kStone * uDiff * 0.6 * kAo * (1.0 - 0.3 * kCore * kNv), uMint * 0.85, kSelM * 0.75);`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = clamp(roughnessFactor + 0.08 * kDens, 0.05, 1.0);')
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        vec3 kv = normalize(vViewPosition);
        float kNdv = clamp(abs(dot(normal, kv)), 0.0, 1.0);
        float kFres = pow(1.0 - kNdv, 2.0);
        float kThin = 1.0 - smoothstep(0.4, 3.0, kTh);
        vec3 kTr = exp(-uSigma * (kTh * (uTau0 + 1.25 * uDensK * kDens) + 2.4 * kDens));
        vec3 kLb = normalize(vec3(-0.35, 0.5, -1.0));
        float kBack = pow(clamp(dot(-normal, kLb) * 0.5 + 0.5, 0.0, 1.0), 1.4);
        float kUnder = 1.0 + 0.35 * clamp(0.25 - vWy / 14.0, 0.0, 1.0);
        vec3 kGlow = uGlow * kTr * mix(vec3(1.0), kStone * kStone * 1.1, 0.6) * (0.3 + 0.95 * kBack) * kUnder * (0.5 + 0.9 * kFres) * (1.0 - 0.5 * vOcc);
        kGlow += uLig * kFres * vec3(0.10, 0.12, 0.15);
        kGlow += uGlow * 0.2 * kThin * kTr * (1.0 - uLig);
        kGlow *= 1.2 * (1.0 - 0.38 * kCore * kNv);
        kGlow += uRimC * uRimK * pow(1.0 - kNdv, 1.8) * (0.25 + 0.75 * kThin) * (1.0 - 0.6 * vOcc);
        totalEmissiveRadiance += (1.0 - 0.78 * kSelM) * uGlowAmt * kGlow;
        totalEmissiveRadiance += uMint * (kSelM * (0.22 + 0.9 * kFres) + kHovM * (0.06 + 0.55 * kFres));
        totalEmissiveRadiance = mix(totalEmissiveRadiance, vec3(0.78, 0.86, 0.95) * (0.08 + 0.9 * kFres), uGhost * 0.85);
        diffuseColor.a *= mix(1.0, 0.03 + uGhostEdge * kFres * kFres, uGhost);
        if (uCutPos < 900.0) {
          // pontas sem tampa (diáfise do úmero, clavícula, ventres do manguito e do bíceps): somem num degradê até o plano
          float kCd = uCutPos - (uCutSph > 0.5 ? length(vObj - uCutAxis) : dot(vObj, uCutAxis));   // plano, ou esfera em volta da inserção (borda curva)
          if (kCd < -0.06) discard;
          float kIgn = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
          diffuseColor.a *= smoothstep(0.0, uCutSph > 0.5 ? 3.4 : 2.6, kCd) * (0.97 + (kIgn - 0.5) * 0.06);
        }`);
  };
  return m;
}

/* ---------- Utilidades ---------- */
const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const nextFrame = () => new Promise((r) => requestAnimationFrame(() => r()));
const ELEV_MAX = 170, ROT_MIN = -60, ROT_MAX = 60, ARC_A = 60, ARC_B = 120;
const phaseText = (d) => (d === 0 ? 'Braço ao lado do corpo' : d < 60 ? 'Braço se afastando do corpo' : d <= 120 ? 'Entre 60° e 120°: espaço mais estreito' : 'Braço acima da cabeça');
const rotText = (r) => (r === 0 ? 'Rotação neutra' : r > 0 ? `${r}° de rotação interna` : `${-r}° de rotação externa`);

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
  const Pz = window.Pastore || {};
  const reduce = typeof Pz.reduceMotion === 'function' ? Pz.reduceMotion() : matchMedia('(prefers-reduced-motion: reduce)').matches;
  const radios = $$('input[name="shoulder-structure"]');
  const panels = $$('[data-o-panel]');
  const clearBtn = $('[data-o-clear]');
  const viewport = $('[data-o-viewport]');
  const drawer = $('[data-o-drawer]');
  if (drawer && matchMedia('(max-width: 699px)').matches) drawer.open = false;
  const status = $('[data-o-status]');
  // Pacote 6 (03/12/2026): "Comece pelo que você sente". Cada sintoma escolhe a estrutura da lista; depois da escolha,
  // a ficha vem para a tela só quando está fora dela (como block: 'nearest', descontando o cabeçalho e o índice fixo).
  const sints = $$('[data-o-sint]');
  const safeTop = () => {
    let t = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--header-h')) || 76;
    for (const e of document.querySelectorAll('.toc-m')) { const r = e.getBoundingClientRect(), pos = getComputedStyle(e).position; if ((pos === 'sticky' || pos === 'fixed') && r.top <= t + 1 && r.bottom > t) t = r.bottom; }
    return t + 12;
  };
  const revealPanel = (panel) => requestAnimationFrame(() => {
    if (!panel || !panel.getClientRects().length) return;
    const r = panel.getBoundingClientRect(), top = safeTop(), bottom = innerHeight - 16;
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
    panels.forEach((p) => p.classList.toggle('is-active', p.dataset.oPanel === (key || 'intro')));
    if (clearBtn) clearBtn.hidden = !key;
    el.dataset.oSelected = key || '';
    sints.forEach((b) => b.setAttribute('aria-pressed', String(!!key && b.dataset.oSint === key)));
    if (fromList && key && !matchMedia('(max-width: 699px)').matches) revealPanel(panels.find((x) => x.dataset.oPanel === key));
    const name = key && radios.find((r) => r.value === key)?.closest('label')?.querySelector('.shoulder3d__name')?.firstChild?.textContent.trim();
    announce.textContent = name ? `${name}: detalhes logo abaixo da lista` : '';
    if (fromList && key && matchMedia('(max-width: 699px)').matches) {
      if (el.dataset.oMode === '3d' && viewport) {
        const head = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--header-h')) || 76;
        requestAnimationFrame(() => { const top = viewport.getBoundingClientRect().top + scrollY - head - 12; if (abs(top - scrollY) > 40) scrollTo({ top, behavior: reduce ? 'auto' : 'smooth' }); el.__oChip?.(key); });
      } else {
        const panel = panels.find((p) => p.dataset.oPanel === key);
        revealPanel(panel);
      }
    }
  };
  radios.forEach((r) => r.addEventListener('change', () => { if (r.checked) { const fromModel = !!el.__oCanvasPick; showPanel(r.value, !fromModel && !el.__oSintPick); api?.select(r.value); } }));
  const clear = () => { radios.forEach((r) => { r.checked = false; }); showPanel(null); el.__oChip?.(null); api?.select(null); };
  clearBtn?.addEventListener('click', () => { clear(); radios[0]?.focus(); });
  showPanel(radios.find((r) => r.checked)?.value);
  sints.forEach((b) => b.addEventListener('click', () => {
    const r = radios.find((x) => x.value === b.dataset.oSint);
    if (!r) return;
    if (!r.checked) { el.__oSintPick = true; try { r.checked = true; r.dispatchEvent(new Event('change', { bubbles: true })); } finally { el.__oSintPick = false; } }
    el.__oChip?.(null);
    revealPanel(panels.find((x) => x.dataset.oPanel === r.value));
  }));

  // Rodada enxuta (17/12/2026): no celular, 4 sintomas + "Ver todos" e o goniômetro atrás de "Medir o movimento"
  // (o CSS esconde os dois botões a partir de 700 px, onde tudo fica à vista).
  const sintMais = $('[data-o-sint-mais]');
  if (sintMais && sints.length > 4) {
    sintMais.hidden = false;
    sintMais.addEventListener('click', () => {
      const on = !el.classList.contains('is-sint-all');
      el.classList.toggle('is-sint-all', on);
      sintMais.setAttribute('aria-expanded', String(on));
      sintMais.textContent = on ? 'Ver menos' : 'Ver todos os sintomas';
    });
  }
  const gonioBtn = $('[data-o-gonio-btn]');
  if (gonioBtn) {
    gonioBtn.hidden = false;
    gonioBtn.addEventListener('click', () => {
      const on = !el.classList.contains('is-gonio');
      el.classList.toggle('is-gonio', on);
      gonioBtn.setAttribute('aria-expanded', String(on));
    });
  }

  if (!hasWebGL2()) { el.dataset.oMode = 'static'; return; }

  const start = async (pedido = false) => {
    el.dataset.oMode = 'loading';
    if (status) status.textContent = 'Montando o modelo 3D';
    try {
      api = await build(el, { reduce, status, pedido });
      const show = async () => {
        const cur0 = radios.find((r) => r.checked)?.value;
        if (cur0) api.select(cur0, { instant: true });   // a câmera já no enquadramento final antes de o canvas aparecer
        await nextFrame(); await nextFrame();
        el.dataset.oMode = '3d';
        el.shoulder3d = { ...api, select: (k, o) => {
          const r = radios.find((x) => x.value === k);
          radios.forEach((x) => { x.checked = x === r; });
          showPanel(r ? k : null);
          api.select(r ? k : null, o);
        } };
        if (status) status.textContent = '';
      };
      // 3D leve: a sonda achou a placa lenta demais (< 15 fps). O modelo fica pronto atrás da gravura e só aparece pelo "Ver em 3D".
      if (api.nivel === 'gravura') {
        const b = api; api = null; el.dataset.oMode = 'static'; if (status) status.textContent = '';
        el.shoulder3d = { ...el.shoulder3d, nivel: b.nivel, sondaFps: b.sondaFps, _three: b._three };   // testes: o nível e a medida da sonda
        if (Pz.oferecer3d?.(el, $('[data-o-open]'), () => { api = b; return show().then(() => { viewport?.focus({ preventScroll: true }); return true; }).catch((err) => { el.dataset.oMode = 'static'; console.warn('[shoulder3d] ficou a gravura estática:', err); return false; }); })) return;
        api = b;
      }
      await show();
      return true;
    } catch (err) {
      el.dataset.oMode = 'static';
      if (status) status.textContent = '';
      console.warn('[shoulder3d] ficou a gravura estática:', err);
      return false;
    }
  };

  // 3D leve (docs/site-enxuto.md): WebGL sem placa de vídeo (renderização por software). O three.js nem baixa; fica a
  // gravura com "Ver em 3D", e o 3D só monta se a pessoa pedir (já na densidade 1).
  if (!reduce && typeof Pz.gpuLenta === 'function' && Pz.gpuLenta() && Pz.oferecer3d(el, $('[data-o-open]'), async () => { const ok = await start(true); if (ok) viewport?.focus({ preventScroll: true }); return ok; })) {
    el.shoulder3d = { start };
    return;
  }
  if (reduce) {
    const open = $('[data-o-open]');
    if (open) {
      open.hidden = false;
      open.addEventListener('click', async () => { open.hidden = true; await start(true); viewport?.focus({ preventScroll: true }); }, { once: true });
    }
    el.shoulder3d = { start };
    return;
  }
  await start();
}

/* Malhas: até 3 Workers em paralelo, com as peças pesadas (escápula, subescapular, bíceps, infraespinal: 0,6 a 0,9 s cada)
   em Workers diferentes. Num Worker só, as 13 peças levavam ~3,5 s em fila; em 3, ~1,5 s. Com 2 núcleos ou menos, 1 Worker.
   Se um Worker falhar (ou passar de 30 s), as peças que faltam são calculadas aqui, uma por quadro. */
const MESH_GROUPS = { 3: [[0, 11], [12, 9, 1, 2], [8, 10, 3, 4, 5, 6, 7]], 2: [[0, 11, 3, 4, 5, 6, 7], [12, 9, 8, 10, 1, 2]] };
function meshesFrom(fine, onPart) {
  return new Promise((resolve) => {
    const got = new Set(), ws = [];
    let fellBack = false, left = 0, reg = null, timer = 0;
    const local = async () => {
      if (fellBack) return; fellBack = true;
      clearTimeout(timer); ws.forEach((w) => w.terminate());
      for (let i = 0; i < PARTS.length; i++) { if (got.has(i)) continue; got.add(i); onPart(buildPart(i, fine)); await nextFrame(); }
      setMuscleReg(cuff().REG);
      resolve();
    };
    const cores = navigator.hardwareConcurrency || 2;
    const groups = (cores >= 4 ? MESH_GROUPS[3] : cores >= 3 ? MESH_GROUPS[2] : [PARTS.map((_, i) => i)]).map((g) => g.slice());
    PARTS.forEach((_, i) => { if (!groups.some((g) => g.includes(i))) groups[groups.length - 1].push(i); });   // nenhuma peça fica de fora
    timer = setTimeout(local, 30000);
    try {
      groups.forEach((g, n) => {
        const w = new Worker(import.meta.url, { type: 'module' });
        ws.push(w); left++;
        w.onmessage = (e) => {
          if (fellBack) return;
          if (e.data.done) {
            if (e.data.reg) reg = e.data.reg;
            w.terminate();
            if (--left === 0) { clearTimeout(timer); setMuscleReg(reg || cuff().REG); resolve(); }
            return;
          }
          got.add(e.data.i); onPart(e.data);
        };
        w.onerror = (e) => { e.preventDefault?.(); local(); };
        w.postMessage({ fine, parts: g, reg: n === 0 });
      });
    } catch { local(); }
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
  // O three.js só baixa depois do load e da primeira interação (ou 6 s de página quieta): a gravura é o pôster.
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
  const viewport = $('[data-o-viewport]');
  const overlay = $('[data-o-overlay]');
  const debug = /[?&]debug\b/.test(location.search);
  const radios = $$('input[name="shoulder-structure"]');
  const NAMES = Object.fromEntries(radios.map((r, i) => [r.value, { n: i + 1, name: r.closest('label').querySelector('.shoulder3d__name').childNodes[0].textContent.trim() }]));

  /* Renderizador */
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
  const maxDpr = coarse ? 1.5 : 1.25;
  let dpr = Math.min(window.devicePixelRatio || 1, maxDpr);
  renderer.setPixelRatio(dpr);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.0;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.setClearColor(0x000000, 0);
  const canvas = renderer.domElement;
  canvas.className = 'shoulder3d__canvas';
  canvas.setAttribute('aria-hidden', 'true');

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(28, 1, 1, 260);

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
  const key = new THREE.DirectionalLight(0xf1f4f7, 2.1); key.position.set(10, 10, 8); scene.add(key);
  const rim = new THREE.DirectionalLight(0x9aa6ae, 1.5); rim.position.set(-10, 5, -10); scene.add(rim);
  const rim2 = new THREE.DirectionalLight(0x8db4d6, 0.35); rim2.position.set(10, 2, -8); scene.add(rim2);
  const bounce = new THREE.DirectionalLight(0xc9dbea, 0.55); bounce.position.set(0, -9, 6); scene.add(bounce);
  const fillL = new THREE.DirectionalLight(0xf1f4f7, 0); scene.add(fillL); scene.add(fillL.target);
  const vKey = key.position.clone().normalize(), vUpC = new THREE.Vector3(), vRtC = new THREE.Vector3();

  /* Hierarquia: rig (tórax) > escápula (gira no plano dela) > úmero (gira no centro da cabeça); clavícula gira no esterno */
  const rig = new THREE.Group(); scene.add(rig);
  const scapG = new THREE.Group(); rig.add(scapG);
  const humG = new THREE.Group(); scapG.add(humG);
  const clavG = new THREE.Group(); rig.add(clavG);
  const groupOf = { s: scapG, h: humG, c: clavG };

  /* Materiais */
  const BONE = { veinAmt: 1, roughness: 0.08, env: 0.7, cream: '#FBF8F1', honey: '#E8CB98', amber: '#B98C55', glow: '#FFEBD0' };
  const mats = {
    escapula: onyxMaterial(THREE, { ...BONE, seed: 5.9, axis: SM, bandDir: [0, 1, 0], glowAmt: 0.78, diff: 0.56 }),   // semente 5,9: veios longos, sem mancha escura na espinha
    umero: onyxMaterial(THREE, { ...BONE, sigma: [0.045, 0.085, 0.17], cutAxis: [0, -1, 0], cutPos: HUM_CUT, seed: 6.6, axis: [0.02, -1, 0.02], bandDir: [0.9, 0.1, 0.42] }),
    clavicula: onyxMaterial(THREE, { ...BONE, cutAxis: [0.98, -0.06, -0.05], cutPos: CLAV_CUT, seed: 2.9, axis: [1, 0, 0.3], bandDir: [0, 1, 0.2] }),
    cartilagem: onyxMaterial(THREE, { ghostEdge: 0.25, cream: '#F8F4EA', honey: '#EAE0C9', amber: '#D2C09A', sigma: [0.09, 0.15, 0.3], glow: '#FFF3E0', glowK: 1.15, veinAmt: 0.35, roughness: 0.1, scale: 0.9, diff: 0.7 }),
    labio: onyxMaterial(THREE, { cream: '#F4EBDA', honey: '#E2CDA5', amber: '#B98F58', sigma: [0.08, 0.17, 0.36], glow: '#FFD49A', glowK: 1.05, veinAmt: 0.7, scale: 1.2, roughness: 0.22, sheen: 0.4, thick0: 0.5 }),
    bursa: onyxMaterial(THREE, { alpha: 0.62, ghostEdge: 0.35, cream: '#FFF7E8', honey: '#F0E2C6', amber: '#D2B486', sigma: [0.08, 0.16, 0.36], glow: '#FFEBCB', glowK: 1.35, veinAmt: 0.35, scale: 1.6, roughness: 0.08, diff: 0.55, env: 0.8 }),
  };
  mats.capsula = onyxMaterial(THREE, { ...BONE, seed: 2.2, alpha: 0.42, veinAmt: 0.35, scale: 0.8, ghostEdge: 0.3 });
  mats.capsula.userData.selAlpha = 0.82;
  // manguito: o mesmo ônix leitoso e translúcido dos músculos do quadril, com o ventre inteiro (sem corte)
  const MUS = { ...BONE, alpha: 0.9, veinAmt: 0.18, scale: 0.6, roughness: 0.22, honey: '#EEDDBC', amber: '#C9A77A', cloud: 0.5, glowAmt: 0.8, diff: 0.6, sheen: 0.5 };
  const CUFF_SEED = { supraespinal: 3.3, infraespinal: 5.1, 'redondo-menor': 7.7, subescapular: 8.4 };
  const cuffMat = (k, M) => onyxMaterial(THREE, { ...MUS, seed: CUFF_SEED[k], axis: nrm3(add3(M.o, M.ins, -1)), bandDir: [0, 1, 0] });
  const LIG = { lig: true, ghostEdge: 0.12, cream: '#F4F0E7', honey: '#E4DAC6', amber: '#BFA780', sigma: [0.08, 0.14, 0.28], glow: '#FFF0D8', glowK: 1.0, glowAmt: 0.55, veinAmt: 0.45, scale: 0.5, roughness: 0.38, sheen: 0.8, thick0: 0.3, diff: 0.66, bandDir: [1, 0, 0.3] };
  let cuffReady = false;
  const ensureCuffMats = () => {
    if (cuffReady) return; cuffReady = true;
    const C = cuff();
    mats.supraespinal = cuffMat('supraespinal', C.SUPRA); mats.infraespinal = cuffMat('infraespinal', C.INFRA);
    mats['redondo-menor'] = cuffMat('redondo-menor', C.TMIN); mats.subescapular = cuffMat('subescapular', C.SUBS);
    mats.biceps = onyxMaterial(THREE, { ...LIG, cutAxis: [0, -1, 0], cutPos: HUM_CUT - 0.4 });
  };

  /* Raio X: só a borda acesa, para as peças fora de foco */
  const ghostMats = {};
  const makeGhost = (k) => {
    const m = mats[k];
    const edge = ['escapula', 'umero', 'clavicula'].includes(k) ? 0.55 : k === 'cartilagem' ? 0.3 : 0.32;
    const fill = ['escapula', 'umero', 'clavicula'].includes(k) ? 0.15 : 0;
    const uu = m.userData.u;
    ghostMats[k] = new THREE.ShaderMaterial({
      uniforms: { uAmt: { value: 0 }, uHov: { value: 0 }, uEdge: { value: edge }, uCol: { value: new THREE.Color('#dbe7f1') }, uMint: { value: new THREE.Color('#8db4d6') }, uCutPos: uu.uCutPos, uCutAxis: uu.uCutAxis, uCutSph: uu.uCutSph, uFill: { value: fill } },
      vertexShader: ['#include <common>', '#include <skinning_pars_vertex>', 'attribute float aThick; varying vec3 vN; varying vec3 vV; varying vec3 vP; varying float vT;', 'void main() {',
        '#include <skinbase_vertex>', '#include <beginnormal_vertex>', '#include <skinnormal_vertex>', '#include <begin_vertex>', '#include <skinning_vertex>',
        '  vec4 mv = modelViewMatrix * vec4(transformed, 1.0); vN = normalize(normalMatrix * objectNormal); vV = -mv.xyz; vP = position; vT = aThick; gl_Position = projectionMatrix * mv; }'].join('\n'),
      fragmentShader: ['uniform float uAmt, uHov, uEdge, uCutPos, uCutSph, uFill; uniform vec3 uCol, uMint, uCutAxis; varying vec3 vN; varying vec3 vV; varying vec3 vP; varying float vT;',
        'void main() { float f = 1.0 - abs(dot(normalize(vN), normalize(vV))); f *= f;',
        '  float e = smoothstep(0.0, 1.0, clamp((uCutPos - (uCutSph > 0.5 ? length(vP - uCutAxis) : dot(vP, uCutAxis))) / 2.6, 0.0, 1.0));',
        '  vec3 c = mix(uCol, uMint, uHov) * (0.22 + 0.95 * f); gl_FragColor = vec4(c, (0.025 + uEdge * f + uHov * 0.15 + uFill * smoothstep(0.15, 1.1, vT)) * uAmt * e);',
        '#include <tonemapping_fragment>', '#include <colorspace_fragment>', '}'].join('\n'),
      transparent: true, depthWrite: false,
    });
  };
  const addGhost = (m, k) => {
    if (!ghostMats[k]) makeGhost(k);
    const g = m.isSkinnedMesh ? new THREE.SkinnedMesh(m.geometry, ghostMats[k]) : new THREE.Mesh(m.geometry, ghostMats[k]);
    g.renderOrder = 3; g.raycast = () => {}; g.frustumCulled = m.frustumCulled; m.add(g);
    if (m.isSkinnedMesh) g.bind(skeleton, m.bindMatrix);
  };
  /* Pele na placa de vídeo: as partes moles acompanham o úmero por um esqueleto de 4 ossos no centro da cabeça
     (0, 1/3, 2/3 e toda a rotação glenoumeral), filhos da escápula; cada vértice mistura os vizinhos pelo peso. */
  const BONES_N = 4, skBones = Array.from({ length: BONES_N }, () => new THREE.Bone());
  skBones.forEach((b) => scapG.add(b));
  const skeleton = new THREE.Skeleton(skBones);

  /* Malhas (do Worker) */
  const meshes = [];
  if (status) status.textContent = 'Montando o modelo 3D';
  await meshP;
  ensureCuffMats();
  scene.updateMatrixWorld(true);
  for (const r of parts.sort((a, b) => a.i - b.i)) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(r.P, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(r.N, 3));
    g.setAttribute('aThick', new THREE.BufferAttribute(r.T, 1));
    g.setAttribute('aOcc', new THREE.BufferAttribute(r.O, 1));
    g.setIndex(new THREE.BufferAttribute(r.idx, 1));
    g.computeBoundingSphere();
    let m;
    if (r.W) {
      const n = r.W.length, si = new Uint16Array(n * 4), sw = new Float32Array(n * 4);
      for (let v = 0; v < n; v++) { const x = clamp01(r.W[v]) * (BONES_N - 1), i = min(Math.floor(x), BONES_N - 2), f = x - i; si[v * 4] = i; si[v * 4 + 1] = i + 1; sw[v * 4] = 1 - f; sw[v * 4 + 1] = f; }
      g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4)); g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(sw, 4));
      m = new THREE.SkinnedMesh(g, mats[r.k]); m.frustumCulled = false;
      scapG.add(m); scapG.updateMatrixWorld(true); m.bind(skeleton); m.userData.skin = true;
    } else { m = new THREE.Mesh(g, mats[r.k]); groupOf[r.frame].add(m); }
    m.userData.key = r.k;
    addGhost(m, r.k);
    meshes.push(m);
  }
  const qI = new THREE.Quaternion();
  const skinMeshes = () => { skBones.forEach((b, i) => b.quaternion.slerpQuaternions(qI, humG.quaternion, i / (BONES_N - 1))); };
  const muscleRegions = () => {
    for (const [k, g] of Object.entries(MUSCLE_REG)) {
      const u = mats[k]?.userData.u; if (!u) continue;
      u.uRegOn.value = selected === k ? 1 : 0;
      if (selected !== k) continue;
      u.uRegA.value.set(...g.a); u.uRegB.value.set(...g.b); u.uRegR.value = g.r; u.uRegX.value = 0;
    }
  };
  const buildMs = performance.now() - t0;
  { const hm = parts.find((r) => r.k === 'umero'); if (hm) { const Pp = hm.P, pts = []; for (let p = 0; p < Pp.length; p += 3) { const x = Pp[p], y = Pp[p + 1], z = Pp[p + 2]; if (y > -1.5 && x < 0.5 && len3(x, y, z) > 2.3) pts.push([x, y, z]); } const st = Math.max(1, Math.floor(pts.length / 220)); GT_PTS.length = 0; for (let i = 0; i < pts.length; i += st) GT_PTS.push(pts[i]); } }
  const scapMesh = meshes.find((m) => m.userData.key === 'escapula');

  /* Pose: elevação no plano da escápula com o ritmo escapuloumeral, e rotação no eixo da diáfise */
  let elevDeg = 0, rotDeg = 0;
  const C_S = new THREE.Vector3(0.4, 3.3, -0.2);          // centro da rotação da escápula (perto da acromioclavicular)
  const vSN = new THREE.Vector3(...SNP), vShaft = new THREE.Vector3(0.03, -1, 0.02).normalize(), vSM = new THREE.Vector3(...SM);
  const qa = new THREE.Quaternion(), qb = new THREE.Quaternion(), qc = new THREE.Quaternion();
  const vAC = new THREE.Vector3(), vSC = new THREE.Vector3(...SC_PT), vAC0 = new THREE.Vector3(...AC_PT), d0 = new THREE.Vector3(), d1 = new THREE.Vector3();
  const tmpV = new THREE.Vector3();
  const humM = new THREE.Matrix4();
  const scapUp = (e) => e / 3;                             // a escápula gira um terço da elevação
  const applyPose = (deg, rot = rotDeg) => {
    elevDeg = clamp(deg, 0, ELEV_MAX); rotDeg = clamp(rot, ROT_MIN, ROT_MAX);
    const up = scapUp(elevDeg), gh = elevDeg - up;
    const tilt = 0.12 * max(0, elevDeg - 60);                   // inclinação posterior da escápula no fim da elevação
    qa.setFromAxisAngle(vSN, up * DEG); qb.setFromAxisAngle(vSM, -tilt * DEG);
    scapG.quaternion.copy(qa).multiply(qb);
    scapG.position.copy(C_S).sub(tmpV.copy(C_S).applyQuaternion(scapG.quaternion));
    // úmero: elevação na glenoide e rotação no eixo da diáfise (com a rotação externa que acompanha a elevação)
    const er = -45 * sm01((elevDeg - 10) / 90) - 0.3 * max(0, elevDeg - 110);   // o tubérculo maior passa por trás do acrômio no alto
    qa.setFromAxisAngle(vSN, gh * DEG); qc.setFromAxisAngle(vShaft, (rotDeg + er) * DEG);
    humG.quaternion.copy(qa).multiply(qc);
    // clavícula: gira no esterno para acompanhar a ponta do acrômio
    scapG.updateMatrix();
    vAC.copy(vAC0).applyMatrix4(scapG.matrix);
    d0.copy(vAC0).sub(vSC).normalize(); d1.copy(vAC).sub(vSC).normalize();
    clavG.quaternion.setFromUnitVectors(d0, d1);
    clavG.position.copy(vSC).sub(tmpV.copy(vSC).applyQuaternion(clavG.quaternion));
    rig.updateMatrixWorld(true);
    humM.copy(humG.matrix);
    skinMeshes();
    updateArc();
    measureImpact();
    centerTarget();
  };

  /* Arco de titânio (elevação), no plano da escápula em volta do ombro: só aparece quando a câmera olha esse plano */
  const ARC_R = 8.4;
  const vDown = new THREE.Vector3(0, -1, 0), vLat = new THREE.Vector3().crossVectors(vSN, vDown).normalize();
  const arcPt = (a, r = ARC_R) => new THREE.Vector3().addScaledVector(vDown, cos(a * DEG) * r).addScaledVector(vLat, sin(a * DEG) * r);
  const brassMat = new THREE.MeshStandardMaterial({ color: '#b7bfc4', metalness: 1, roughness: 0.32, envMapIntensity: 1.1, transparent: true, depthWrite: false });
  const mintMat = new THREE.MeshBasicMaterial({ color: '#8db4d6', transparent: true, opacity: 0.9, toneMapped: false, depthWrite: false });
  const amberMat = new THREE.MeshBasicMaterial({ color: '#4f83ae', transparent: true, opacity: 0.6, toneMapped: false, depthWrite: false });
  const arcG = new THREE.Group(); rig.add(arcG);
  const arcCurve = (a, b, n) => new THREE.CatmullRomCurve3(Array.from({ length: n + 1 }, (_, i) => arcPt(a + (b - a) * i / n)));
  arcG.add(new THREE.Mesh(new THREE.TubeGeometry(arcCurve(0, ELEV_MAX, 80), 160, 0.035, 6), brassMat));
  arcG.add(new THREE.Mesh(new THREE.TubeGeometry(arcCurve(ARC_A, ARC_B, 30), 60, 0.06, 6), amberMat));
  for (let a = 0; a <= ELEV_MAX; a += 10) {
    const major = a % 30 === 0 || a === ELEV_MAX, l = major ? 0.8 : 0.42;
    const tick = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, l, 5), brassMat);
    tick.position.copy(arcPt(a, ARC_R + l / 2));
    tick.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), arcPt(a, 1));
    arcG.add(tick);
  }
  const sweepGeo = new THREE.TubeGeometry(arcCurve(0, ELEV_MAX, ELEV_MAX), ELEV_MAX * 2, 0.07, 6);
  const sweep = new THREE.Mesh(sweepGeo, mintMat); arcG.add(sweep);
  const sweepPerDeg = sweepGeo.index.count / ELEV_MAX;
  const bead = new THREE.Mesh(new THREE.SphereGeometry(0.18, 16, 12), mintMat); arcG.add(bead);
  arcG.traverse((o) => { o.renderOrder = -1; });
  const headW = new THREE.Vector3();
  function updateArc() {
    headW.set(0, 0, 0).applyMatrix4(humG.matrixWorld);
    arcG.position.copy(headW);
    sweep.geometry.setDrawRange(0, Math.round(sweepPerDeg * elevDeg / 6) * 6);
    bead.position.copy(arcPt(elevDeg));
  }

  /* Espaço subacromial: distância do tubérculo maior ao acrômio (no referencial da escápula) */
  let impact = 0, gap = 9, gapRest = null;
  const glowTex = (() => {
    const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d');
    const r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    r.addColorStop(0, 'rgba(225,236,246,1)'); r.addColorStop(0.35, 'rgba(141,180,214,.55)'); r.addColorStop(1, 'rgba(79,131,174,0)');
    g.fillStyle = r; g.fillRect(0, 0, 64, 64);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
  })();
  const contact = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: 0x8db4d6, blending: THREE.AdditiveBlending, transparent: true, depthTest: false, depthWrite: false, toneMapped: false, opacity: 0 }));
  contact.scale.setScalar(1.7); contact.renderOrder = 5; contact.visible = false; scapG.add(contact);
  const cP = new THREE.Vector3();
  const measureImpact = () => {
    let d = 9;
    for (const p of GT_PTS) {
      tmpV.set(...p).applyMatrix4(humM);
      const e = acromSdf(tmpV.x, tmpV.y, tmpV.z);
      if (e < d) { d = e; cP.copy(tmpV); }
    }
    gap = d;
    if (gapRest === null) gapRest = d;
    // 0 com o braço ao lado do corpo; 1 quando o tubérculo passa mais perto do acrômio
    impact = clamp((gapRest - d) / max(0.2, gapRest * 0.55), 0, 1);
    contact.position.copy(cP).lerp(tmpV.set(-1.6, 3.45, 0.2), 0.45);
    const inArc = elevDeg >= ARC_A - 4 && elevDeg <= ARC_B + 4;
    const k = clamp((impact - 0.35) / 0.4, 0, 1) * (inArc ? 1 : 0);
    contact.material.opacity = 0.62 * k; contact.visible = k > 0.01;
  };

  /* Câmera e controles */
  const controls = new OrbitControls(camera, canvas);
  controls.enableZoom = false; controls.enablePan = false;
  controls.enableDamping = true; controls.dampingFactor = 0.08; controls.rotateSpeed = 0.75;
  controls.minPolarAngle = 22 * DEG; controls.maxPolarAngle = 150 * DEG;
  const target0 = new THREE.Vector3();
  const TGT_REST = new THREE.Vector3(2.4, -2.6, -1.4);
  const centerTarget = () => { const k = elevDeg / ELEV_MAX; target0.copy(TGT_REST).lerp(headW, 0.25 + 0.2 * k); target0.y += (W < 520 ? 0.6 - 1.3 * k : 3.2 * k); };   // celular: com o braço no alto o modelo sobe (a escápula não fica sob o botão; a diáfise encurta no degradê)
  let baseDist = 60;
  const sph = new THREE.Spherical();
  const setCam = (az, pol, dist, tgt) => {
    sph.set(dist, pol, az);
    camera.position.setFromSpherical(sph).add(tgt);
    controls.target.copy(tgt);
    camera.lookAt(tgt);
  };

  let exploring = !coarse;
  const exploreBtn = $('[data-o-explore]');
  const setExplore = (on) => {
    exploring = on;
    controls.enabled = on;
    canvas.style.touchAction = on ? 'none' : 'pan-y';
    viewport.classList.toggle('is-exploring', on && coarse);
    if (exploreBtn) { exploreBtn.setAttribute('aria-pressed', String(on)); $('[data-o-explore-label]').textContent = on ? 'Concluir' : 'Explorar em 3D'; }
  };
  setExplore(exploring);
  if (coarse && exploreBtn) { exploreBtn.hidden = false; exploreBtn.addEventListener('click', () => { setExplore(!exploring); stopIdle(); }); }

  viewport.prepend(canvas);
  viewport.tabIndex = 0;

  /* Estado de seleção, raio X e animações */
  let selected = null, hovered = null;
  const matState = new Map();
  for (const [k, m] of Object.entries(mats)) matState.set(m, { key: k, sel: 0, selT: 0, hov: 0, hovT: 0, op: 0, opT: 0, intro: 1 });
  const BONES = ['escapula', 'umero', 'clavicula'];
  const CUFF = ['supraespinal', 'infraespinal', 'redondo-menor', 'subescapular'];
  const SOFT = new Set(['capsula', 'bursa']);
  // contexto meio sólido ao escolher (0 = sólido, 1 = raio X): o bíceps no sulco do úmero, preso ao alto do lábio
  const CONTEXT = { biceps: { umero: 0.55, cartilagem: 0.55, labio: 0 } };
  const LATE = new Set(['biceps', 'supraespinal', 'infraespinal', 'redondo-menor', 'subescapular', 'capsula', 'bursa']);
  let isolateSet = null, impactOn = false;
  const ghostFor = (k) => {
    if (isolateSet) return isolateSet.has(k) ? 0 : 1;
    if (!selected) {
      if (impactOn) return SOFT.has(k) || (CUFF.includes(k) && k !== 'supraespinal') ? 1 : 0;
      return SOFT.has(k) || CUFF.includes(k) || k === 'biceps' ? 1 : 0;   // em repouso: ossos, cartilagem e lábio (partes moles só ao escolher, como no quadril)
    }
    if (inSel(k, selected)) return 0;
    const ctx = CONTEXT[selected]?.[k]; if (ctx !== undefined) return ctx;
    // ao escolher um tendão do manguito, os outros três ficam como raio X; ao escolher um osso, o manguito também
    return 1;
  };
  const setRegion = (u, pre, k) => {
    const g = REGIONS[k];
    u[`u${pre}On`].value = g ? 1 : 0;
    if (!g) return;
    u[`u${pre}A`].value.set(...g.a); u[`u${pre}B`].value.set(...g.b); u[`u${pre}R`].value = g.r; u[`u${pre}X`].value = g.ex;
  };
  const refreshTargets = () => {
    for (const st of matState.values()) {
      st.selT = inSel(st.key, selected) ? 1 : 0;
      st.hovT = inSel(st.key, hovered) && hovered !== selected ? 1 : 0;
      st.opT = ghostFor(st.key);
    }
    const su = mats.escapula.userData.u;
    setRegion(su, 'Reg', selected); setRegion(su, 'Hov', hovered);
    muscleRegions();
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
    const a = STRUCTS[k].anchor;
    out.set(a[1], a[2], a[3]);
    return out.applyMatrix4(groupOf[a[0]].matrixWorld);
  };
  const wTmp = new THREE.Vector3();
  const SMALL = { labio: 0.62, bursa: 0.66, glenoide: 0.66, biceps: 0.7, acromio: 0.72, capsula: 0.72 };
  const goTo = (k, instant) => {
    scene.updateMatrixWorld();
    if (!k) { flyTo(VIEWS.home[0] * DEG, VIEWS.home[1] * DEG, baseDist, target0, instant); return; }
    const [az, pol, dr] = STRUCTS[k].view;
    const c = MUSCLE_REG[k]?.c;
    const tgt = c ? anchorWorld(k, wTmp).clone().multiplyScalar(0.4).add(new THREE.Vector3(...c).applyMatrix4(scapG.matrixWorld).multiplyScalar(0.6))   // músculo do manguito: o ventre inteiro no quadro
      : anchorWorld(k, wTmp).clone().multiplyScalar(0.45).add(target0.clone().multiplyScalar(0.55));
    flyTo(az * DEG, pol * DEG, baseDist * (W < 520 && SMALL[k] ? SMALL[k] : dr), tgt, instant);
  };

  /* Sobreposição: pinos numerados e rótulo de atlas */
  overlay.innerHTML = `<svg class="shoulder3d__leader" aria-hidden="true"><polyline points=""/><circle r="3.5"/></svg>
    <div class="shoulder3d__pins">${Object.keys(STRUCTS).map((k) => `<button type="button" class="shoulder3d__pin" tabindex="-1" data-o-pin="${k}" aria-hidden="true"><span>${NAMES[k]?.n ?? ''}</span><em>${NAMES[k]?.name ?? ''}</em></button>`).join('')}</div>
    <p class="shoulder3d__label"><span class="shoulder3d__label-fig"></span><em class="shoulder3d__label-name"></em></p>`;
  const pinEls = Object.fromEntries($$('[data-o-pin]').map((b) => [b.dataset.oPin, b]));
  const leader = $('.shoulder3d__leader'), leaderLine = leader.querySelector('polyline'), leaderDot = leader.querySelector('circle');
  const label = $('.shoulder3d__label');
  const chip = document.createElement('button');
  chip.type = 'button'; chip.className = 'shoulder3d__chip'; chip.hidden = true;
  chip.innerHTML = 'Ver ficha <span aria-hidden="true">↓</span>';
  viewport.append(chip);
  const narrow = matchMedia('(max-width: 699px)');
  el.__oChip = (k) => { chip.hidden = !(k && narrow.matches); chip.dataset.k = k || ''; };
  chip.addEventListener('click', () => { const p = el.querySelector(`[data-o-panel="${chip.dataset.k}"]`); chip.hidden = true; p?.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' }); });
  const pick = (k) => {
    const r = radios.find((x) => x.value === k);
    if (r && !r.checked) { el.__oCanvasPick = true; try { r.checked = true; r.dispatchEvent(new Event('change', { bubbles: true })); } finally { el.__oCanvasPick = false; } }
    if (r) el.__oChip(k);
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
  // Área livre do visor: a barra de vistas em cima e o botão "Explorar em 3D" / chip embaixo (em px, medidos no resize)
  const SAFE = { top: 12, bot: 12, rects: [] };
  const measureSafe = () => {
    const vr = viewport.getBoundingClientRect(), rel = (b) => ({ x: b.left - vr.left, y: b.top - vr.top, w: b.width, h: b.height });
    const tb = tools && !tools.hidden ? tools.getBoundingClientRect() : null;
    const eb = exploreBtn && !exploreBtn.hidden ? exploreBtn.getBoundingClientRect() : null;
    SAFE.top = tb ? max(12, tb.bottom - vr.top + 6) : 12;
    SAFE.bot = eb ? max(12, vr.bottom - eb.top + 6) : 12;
    SAFE.rects = [tb, eb].filter(Boolean).map(rel);
  };
  // Pontos da estrutura escolhida (para o rótulo não cobrir a peça): vértices da malha, ou o eixo da região/tendão
  let selPts = [], lastCand = -1;
  const sampleSel = (k) => {
    selPts = []; lastCand = -1;
    if (!k) return;
    const reg = REGIONS[k] ? ['s', REGIONS[k]] : MUSCLE_REG[k] ? ['h', MUSCLE_REG[k]] : null;
    if (reg) {
      const [fr, g] = reg;
      for (let i = 0; i <= 6; i++) selPts.push({ g: groupOf[fr], p: new THREE.Vector3(...lerp3(g.a, g.b, i / 6)), r: g.r * 0.8 });
      return;
    }
    for (const m of meshes) {
      if (m.userData.key !== k) continue;
      const pos = m.geometry.attributes.position, st = max(1, Math.floor(pos.count / 160));
      for (let i = 0; i < pos.count; i += st) selPts.push({ m, i, r: 0 });
    }
  };
  const sv = new THREE.Vector3();
  const projSel = () => selPts.map((q) => {
    if (q.m) { sv.fromBufferAttribute(q.m.geometry.attributes.position, q.i); if (q.m.isSkinnedMesh) q.m.applyBoneTransform(q.i, sv); sv.applyMatrix4(q.m.matrixWorld); }
    else sv.copy(q.p).applyMatrix4(q.g.matrixWorld);
    const dz = sv.distanceTo(camera.position) || 1;
    sv.project(camera);
    return [(sv.x * 0.5 + 0.5) * W, (-sv.y * 0.5 + 0.5) * H, q.r ? q.r * H / (2 * Math.tan(camera.fov * DEG / 2) * dz) : 0];
  });
  const placeLabel = (x, y) => {
    const lw = labelSize[0], lh = labelSize[1], pad = W < 520 ? 10 : 22;
    const P = projSel(), obst = [...SAFE.rects];
    if (!chip.hidden) { const vr = viewport.getBoundingClientRect(), cb = chip.getBoundingClientRect(); obst.push({ x: cb.left - vr.left, y: cb.top - vr.top, w: cb.width, h: cb.height }); }
    const xs = [pad, W - pad - lw, clamp(x - lw / 2, pad, W - pad - lw)];
    const yLo = 8, yHi = H - lh - 8;
    const ys = [SAFE.top + 4, y - lh / 2, y - lh - 46, y + 46, H - SAFE.bot - lh - 6, y - (W < 520 ? 70 : 54)].map((v) => clamp(v, yLo, yHi));
    let best = null, bi = -1, bs = 1e9;
    xs.forEach((lx, ix) => ys.forEach((ly, iy) => {
      const ci = ix * ys.length + iy;
      let sc = 0;
      for (const [px, py, pr] of P) { const m = 8 + pr; if (px > lx - m && px < lx + lw + m && py > ly - m && py < ly + lh + m) sc += 1; }
      sc *= 36 / max(1, P.length / 12);   // cobrir a peça pesa mais que afastar o rótulo
      for (const o of obst) { const ox = max(0, min(lx + lw, o.x + o.w) - max(lx, o.x)), oy = max(0, min(ly + lh, o.y + o.h) - max(ly, o.y)); sc += ox * oy * 0.05; }
      const cx = clamp(x, lx, lx + lw), cy = clamp(y, ly, ly + lh), d = Math.hypot(x - cx, y - cy);
      if (d < 1) sc += 500;
      sc += d * 0.025 + max(0, 30 - d) * 0.4;
      if (ci === lastCand) sc -= 1.2;   // fica onde estava se a troca não ganha muito (sem pular durante o voo)
      if (sc < bs) { bs = sc; bi = ci; best = [lx, ly]; }
    }));
    lastCand = bi;
    const [lx, ly] = best;
    label.style.transform = `translate(${lx.toFixed(1)}px, ${ly.toFixed(1)}px)`;
    if (x >= lx - 4 && x <= lx + lw + 4) {   // acima ou abaixo do ponto: linha reta
      const ey = ly > y ? ly - 6 : ly + lh + 6;
      leaderLine.setAttribute('points', `${x.toFixed(1)},${y.toFixed(1)} ${x.toFixed(1)},${ey.toFixed(1)}`);
    } else {
      const right = lx > x, ex = right ? lx - 10 : lx + lw + 10, ey = clamp(y, ly + lh * 0.3, ly + lh * 0.7);
      const elbow = right ? min(ex - 16, max(x + 20, ex - 60)) : max(ex + 16, min(x - 20, ex + 60));
      leaderLine.setAttribute('points', `${x.toFixed(1)},${y.toFixed(1)} ${elbow.toFixed(1)},${ey.toFixed(1)} ${ex.toFixed(1)},${ey.toFixed(1)}`);
    }
    leaderDot.setAttribute('cx', x.toFixed(1)); leaderDot.setAttribute('cy', y.toFixed(1));
  };
  const updateOverlay = () => {
    for (const [k, b] of Object.entries(pinEls)) {
      anchorWorld(k, proj).project(camera);
      const x = (proj.x * 0.5 + 0.5) * W, y = (-proj.y * 0.5 + 0.5) * H;
      b.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
      b.classList.toggle('is-selected', k === selected);
      b.classList.toggle('is-hover', k === hovered);
      if (k === selected) placeLabel(x, y);
    }
  };
  const setLabel = (k) => {
    overlay.classList.toggle('has-label', !!k);
    if (!k) return;
    label.querySelector('.shoulder3d__label-fig').textContent = `${NAMES[k].n}. `;
    label.querySelector('.shoulder3d__label-name').textContent = NAMES[k].name;
    labelSize = [label.offsetWidth, label.offsetHeight];
    sampleSel(k);
  };

  const select = (k, { instant } = {}) => {
    selected = k && STRUCTS[k] ? k : null;
    if (selected) $$('[data-o-view]').forEach((x) => x.setAttribute('aria-pressed', 'false'));
    else chip.hidden = true;
    setLabel(selected);
    refreshTargets();
    goTo(selected, instant);
    stopIdle();
    if (selected && !instant && (elevDeg > 50 || abs(rotDeg) > 25)) poseTo(20, 0, () => { if (selected) goTo(selected); });
  };

  /* Ponteiro: toque/clique seleciona, passar o mouse realça */
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2(), loc = new THREE.Vector3();
  const keyOfHit = (h) => {
    const k = h.object.userData.key;
    if (k !== 'escapula') return k;
    loc.copy(h.point); scapMesh.worldToLocal(loc);
    return regionOf(loc.x, loc.y, loc.z) || 'escapula';
  };
  const hit = (cx, cy) => {
    const r = canvas.getBoundingClientRect();
    ndc.set(((cx - r.left) / r.width) * 2 - 1, -((cy - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    // malhas com pele: o raio usa a pose atual (o three aplica o esqueleto no raycast de SkinnedMesh)
    const shown = meshes.filter((m) => (matState.get(m.material)?.opT ?? 0) < 0.5);
    let list = ray.intersectObjects(shown, false);
    if (!list.length) list = ray.intersectObjects(meshes, false);
    if (!list.length) return null;
    const vis = list.filter((h) => (matState.get(h.object.material)?.opT ?? 0) < 0.5);
    for (const h of vis.length ? vis : list) { const k = keyOfHit(h); if (k && k !== 'cartilagem') return k; }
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
  const tools = $('[data-o-tools]'); if (tools) tools.hidden = false;
  $$('[data-o-view]').forEach((b) => b.addEventListener('click', () => {
    stopIdle();
    const [az, pol] = VIEWS[b.dataset.oView];
    $$('[data-o-view]').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
    flyTo(az * DEG, pol * DEG, selected ? camera.position.distanceTo(controls.target) : baseDist, selected ? controls.target.clone() : target0.clone(), false);
  }));
  const panelsReset = () => { $$('[data-o-panel]').forEach((p) => p.classList.toggle('is-active', p.dataset.oPanel === 'intro')); const c = $('[data-o-clear]'); if (c) c.hidden = true; el.dataset.oSelected = ''; };
  $('[data-o-reset]')?.addEventListener('click', () => {
    $$('[data-o-view]').forEach((x) => x.setAttribute('aria-pressed', 'false'));
    radios.forEach((r) => { r.checked = false; });
    panelsReset();
    select(null);
    poseTo(20, 0, () => { if (!selected) goTo(null); });
  });

  /* Goniômetro (elevação) e régua de rotação */
  const gonio = $('[data-o-gonio]'); if (gonio) gonio.hidden = false;
  const range = $('[data-o-range]'), degOut = $('[data-o-deg]'), phaseEl = $('[data-o-phase]');
  const rotRange = $('[data-o-rot]'), rotOut = $('[data-o-rot-out]');
  if (range) range.disabled = false;
  if (rotRange) rotRange.disabled = false;
  const note = $('[data-o-note]'), noteBase = note?.textContent || '';
  const arm = $('[data-o-arm]'), sweepPath = $('[data-o-sweep]'), dial = $('[data-o-dial]');
  let impactShown = false;
  const paintGonio = (announceIt = true) => {
    const d = Math.round(elevDeg), r = Math.round(rotDeg);
    if (range && +range.value !== d) range.value = String(d);
    range?.style.setProperty('--p', `${(elevDeg / ELEV_MAX * 100).toFixed(1)}%`);
    if (announceIt && range && range.dataset.oLast !== String(d)) { range.dataset.oLast = String(d); range.setAttribute('aria-valuetext', `${d} ${d === 1 ? 'grau' : 'graus'}, ${phaseText(d).toLowerCase()}`); }
    if (rotRange) {
      if (+rotRange.value !== r) rotRange.value = String(r);
      const a = (0 - ROT_MIN) / (ROT_MAX - ROT_MIN) * 100, b = (rotDeg - ROT_MIN) / (ROT_MAX - ROT_MIN) * 100;
      rotRange.style.setProperty('--a', `${min(a, b).toFixed(1)}%`); rotRange.style.setProperty('--b', `${max(a, b).toFixed(1)}%`);
      if (announceIt && rotRange.dataset.oLast !== String(r)) { rotRange.dataset.oLast = String(r); rotRange.setAttribute('aria-valuetext', rotText(r)); }
    }
    if (rotOut) rotOut.textContent = rotText(r);
    if (degOut) degOut.textContent = `${d}°`;
    if (phaseEl) phaseEl.textContent = phaseText(d);
    arm?.setAttribute('transform', `rotate(${elevDeg.toFixed(1)} 100 100)`);
    if (sweepPath) {
      const t = elevDeg * DEG, x = 100 - sin(t) * 50, y = 100 + cos(t) * 50;
      sweepPath.setAttribute('d', elevDeg < 0.5 ? 'M100 150' : `M100 150 A50 50 0 0 1 ${x.toFixed(2)} ${y.toFixed(2)}`);
    }
    const imp = elevDeg >= ARC_A && elevDeg <= ARC_B;
    if (note && imp !== impactShown) {
      impactShown = imp;
      note.textContent = imp ? 'Entre 60° e 120°, o tubérculo maior passa sob o acrômio e o espaço subacromial fica mais estreito: o tendão do supraespinal e a bursa ficam entre os dois ossos. É a faixa em que o impacto costuma doer.' : noteBase;
      note.classList.toggle('is-impact', imp);
      impactFrame(imp);
    }
  };
  // No arco, a câmera vai para a frente e para fora, um pouco de cima: o acrômio, o tubérculo e o tendão à vista.
  const IMPACT_PINS = ['acromio', 'supraespinal', 'bursa'];
  const impactFrame = (on) => {
    impactOn = on;
    refreshTargets();
    for (const [k, b] of Object.entries(pinEls)) b.classList.toggle('is-muted', on && !IMPACT_PINS.includes(k));
    if (selected) return;
    const s = new THREE.Spherical().setFromVector3(camera.position.clone().sub(controls.target));
    if (on) flyTo(26 * DEG, 74 * DEG, baseDist * (W < 520 ? 0.98 : 0.88), camTarget().clone(), false);
    else flyTo(s.theta, s.phi, baseDist, target0.clone(), false);
  };
  const impTgt = new THREE.Vector3();
  const camTarget = () => {
    if (!impactOn || selected) return target0;
    scene.updateMatrixWorld();
    tmpV.copy(cP).applyMatrix4(scapG.matrixWorld);
    return impTgt.copy(tmpV).multiplyScalar(0.55).addScaledVector(target0, 0.45);
  };
  let poseAnim = null;
  const poseTo = (f, r, done) => {
    if (abs(f - elevDeg) < 0.5 && abs(r - rotDeg) < 0.5) { done?.(); return; }
    if (reduce) { applyPose(f, r); paintGonio(); done?.(); invalidate(); return; }
    poseAnim = { t0: performance.now(), f0: elevDeg, r0: rotDeg, f1: f, r1: r, dur: 1000, tween: true, done }; invalidate();
  };
  const setPose = (deg, rot = rotDeg, user = true) => {
    if (user) { poseAnim = null; stopIdle(); }
    applyPose(deg, rot); paintGonio();
    if (!selected && !fly) setCam(sph.setFromVector3(camera.position.clone().sub(controls.target)).theta, sph.phi, sph.radius, camTarget());
    invalidate();
  };
  range?.addEventListener('input', () => setPose(+range.value));
  rotRange?.addEventListener('input', () => setPose(elevDeg, +rotRange.value));
  if (dial) {
    let dragging = false, last = elevDeg;
    const fromPointer = (e) => {
      const r = dial.getBoundingClientRect();
      const vb = dial.viewBox.baseVal, dx = (e.clientX - r.left) / r.width * vb.width + vb.x - 100, dy = (e.clientY - r.top) / r.height * vb.height + vb.y - 100;   // meio mostrador: o eixo fica na borda direita
      let a = atan2(-dx, dy) / DEG;
      if (a < 0) a = last > 85 ? ELEV_MAX : 0;
      a = clamp(a, 0, ELEV_MAX); last = a;
      setPose(a);
    };
    dial.querySelector('[data-o-arm]').style.cursor = 'grab';
    dial.addEventListener('pointerdown', (e) => { dragging = true; dial.setPointerCapture(e.pointerId); fromPointer(e); e.preventDefault(); });
    dial.addEventListener('pointermove', (e) => { if (dragging) fromPointer(e); });
    const end = () => { dragging = false; };
    dial.addEventListener('pointerup', end); dial.addEventListener('pointercancel', end);
    dial.style.touchAction = 'none';
  }
  const playBtn = $('[data-o-play]');
  if (playBtn && !reduce) {
    playBtn.hidden = false;
    playBtn.addEventListener('click', () => { stopIdle(); poseAnim = { t0: performance.now(), f0: elevDeg, r0: rotDeg, dur: 8400 }; invalidate(); });
  }
  // Roteiro do "Levantar e girar": sobe o braço até em cima, desce até 90°, gira para dentro e para fora, volta.
  const poseAt = (a, t) => {
    if (a.tween) { const k = ease(t); return [a.f0 + (a.f1 - a.f0) * k, a.r0 + (a.r1 - a.r0) * k]; }
    const seg = (x, x0, x1) => ease(clamp((x - x0) / (x1 - x0), 0, 1));
    const f = a.f0 + (165 - a.f0) * seg(t, 0, 0.3) - (165 - 90) * seg(t, 0.36, 0.52) - (90 - 20) * seg(t, 0.84, 1);
    const r = a.r0 - a.r0 * seg(t, 0, 0.2) + 45 * seg(t, 0.54, 0.64) - 90 * seg(t, 0.66, 0.76) + 45 * seg(t, 0.78, 0.86);
    return [f, r];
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
  if (debug) { fpsEl = document.createElement('p'); fpsEl.className = 'shoulder3d__debug'; viewport.append(fpsEl); }
  const sphNow = new THREE.Spherical(), camDir = new THREE.Vector3();
  let arcK = 1;
  // Diáfise do úmero: com o braço levantado ela sairia pela moldura; o degradê da ponta encurta até caber na área livre
  let humCut = HUM_CUT;
  const shaftP = new THREE.Vector3();
  const fitCut = (instant = false) => {
    let tmax = HUM_CUT;
    for (let t = 5; t <= HUM_CUT + 0.01; t += 0.4) {
      const f = (t - 2) / 12;
      shaftP.set(-0.65 + 0.25 * f, -t, 0.15 + 0.25 * f).applyMatrix4(humG.matrixWorld).project(camera);
      const x = (shaftP.x * 0.5 + 0.5) * W, y = (-shaftP.y * 0.5 + 0.5) * H;
      if (shaftP.z > 1 || x < 18 || x > W - 18 || y < SAFE.top + 10 || y > H - SAFE.bot) { tmax = t - 0.4; break; }
    }
    const goal = clamp(tmax, 7.2, HUM_CUT);   // o degradê (2,6 de comprimento) termina antes da borda
    humCut = instant || reduce ? goal : humCut + (goal - humCut) * 0.25;
    if (abs(goal - humCut) < 0.01) humCut = goal;
    mats.umero.userData.u.uCutPos.value = humCut;
    if (mats.biceps) mats.biceps.userData.u.uCutPos.value = humCut - 0.4;
    return humCut !== goal;
  };

  function frame(now) {
    if (!visible || document.hidden) { running = false; return; }
    let active = false;
    if (introT0) {
      const t = (now - introT0) / 2600;
      for (const st of matState.values()) {
        const delay = BONES.includes(st.key) ? 0 : st.key === 'cartilagem' || st.key === 'labio' ? 0.22 : 0.4;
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
      const [f, r] = poseAt(poseAnim, t);
      applyPose(f, r); paintGonio(t >= 1);
      if (!selected && !fly) { sphNow.setFromVector3(camera.position.clone().sub(controls.target)); setCam(sphNow.theta, sphNow.phi, sphNow.radius, camTarget()); }
      if (t >= 1) { const d = poseAnim.done; poseAnim = null; d?.(); }
      active = true;
    }
    if (idle && now - idleT0 > 25000) idle = false;
    if (idle && !fly) {
      const t = (now - idleT0) / 1000;
      setCam(VIEWS.home[0] * DEG + 0.26 * sin(t * 0.33), VIEWS.home[1] * DEG + 0.05 * sin(t * 0.21), baseDist, target0);
      active = true;
    }
    for (const [m, st] of matState) {
      const sp = reduce ? 1 : 0.14;
      st.sel += (st.selT - st.sel) * sp; st.hov += (st.hovT - st.hov) * sp; st.op += (st.opT - st.op) * sp;
      if (abs(st.selT - st.sel) > 0.002 || abs(st.opT - st.op) > 0.002 || abs(st.hovT - st.hov) > 0.002) active = true;
      m.userData.u.uSel.value = st.sel; m.userData.u.uHover.value = st.hov;
      const base = st.sel > 0.5 ? m.userData.selAlpha ?? 1 : m.userData.alpha;
      m.opacity = st.intro * (1 - st.op) * base;
      m.transparent = m.opacity < 0.999 || m.userData.cut;
      m.depthWrite = st.op < 0.5 && st.intro > 0.85 && base > 0.95;
      m.visible = st.intro > 0.005 && st.op < 0.985;
      const gm = ghostMats[st.key];
      if (!gm) continue;
      const restSoft = !selected && !isolateSet && (SOFT.has(st.key) || CUFF.includes(st.key) || st.key === 'biceps') && st.hovT < 0.5;   // em repouso, nem o raio X das partes escondidas
      gm.uniforms.uAmt.value = st.op * st.intro; gm.uniforms.uHov.value = st.hov;
      gm.visible = st.op > 0.015 && st.intro > 0.005 && !restSoft;
    }
    for (const mesh of meshes) mesh.renderOrder = (matState.get(mesh.material)?.op ?? 0) < 0.5 ? (LATE.has(mesh.userData.key) ? 1 : 0) : 2;   // partes moles com degradê depois dos ossos
    if (controls.enabled && controls.update()) active = true;
    camDir.copy(camera.position).sub(controls.target).normalize();
    {   // atrás do modelo a luz principal fica de costas: uma luz suave do alto e da esquerda da câmera dá o relevo
      const back = clamp((0.25 - camDir.dot(vKey)) / 0.8, 0, 1);
      fillL.intensity = 1.9 * back;
      { const u = mats.escapula.userData.u; u.uGlowAmt.value = 0.78 - 0.3 * back; u.uDiff.value = 0.56 + 0.16 * back; }   // de trás: menos brilho atravessando, mais luz na superfície (o relevo aparece)
      vUpC.set(0, 1, 0).applyQuaternion(camera.quaternion); vRtC.set(1, 0, 0).applyQuaternion(camera.quaternion);
      fillL.position.copy(controls.target).addScaledVector(camDir, 30).addScaledVector(vUpC, 22).addScaledVector(vRtC, -14);
      fillL.target.position.copy(controls.target);
    }
    arcK += ((selected ? 0 : 1) - arcK) * (reduce ? 1 : 0.14);
    if (abs((selected ? 0 : 1) - arcK) > 0.003) active = true;
    if (fitCut()) active = true;
    const face = clamp((abs(camDir.dot(vSN)) - 0.82) / 0.12, 0, 1) * matState.get(mats.umero).intro * arcK;
    brassMat.opacity = face; mintMat.opacity = face * 0.9; amberMat.opacity = face * 0.6; arcG.visible = face > 0.01;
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
  const fit = (aspect) => { const half = Math.tan(camera.fov * DEG / 2); const tall = aspect < 0.85 || W < 520; return max((tall ? 14.2 : 13.2) / half, 9.4 / (half * aspect)) * (aspect < 0.85 ? 1.08 : W < 520 ? 1.2 : 1); };
  const resize = () => {
    const r = viewport.getBoundingClientRect();
    W = max(1, r.width); H = max(1, r.height);
    renderer.setSize(W, H, false);
    if (r.bottom > -80 && r.top < innerHeight + 80) visible = true;   // trocar o tamanho limpa o canvas: redesenha já, sem esperar o observador
    camera.aspect = W / H;
    measureSafe();
    arcG.scale.setScalar(clamp(camera.aspect * 0.95, 0.72, 1));
    centerTarget();
    const nd = fit(camera.aspect);
    if (abs(nd - baseDist) > 0.01 && !selected) {
      const s = new THREE.Spherical().setFromVector3(camera.position.clone().sub(controls.target));
      baseDist = nd; setCam(s.theta || VIEWS.home[0] * DEG, s.phi || VIEWS.home[1] * DEG, baseDist, controls.target.clone());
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
  canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); el.dataset.oMode = 'static'; running = false; visible = false; });

  /* Começo */
  applyPose(0, 0); gapRest = gap;   // referência do espaço: braço ao lado do corpo
  applyPose(20, 0);                 // nasce igual à gravura (20° de elevação)
  refreshTargets();
  // As partes escondidas em repouso já nascem escondidas: antes o raio X esmaecia por ~40 quadros depois de o modelo
  // aparecer (num PC sem placa de vídeo, 8 a 15 s de página quase travada depois do "Ver em 3D").
  for (const st of matState.values()) { st.op = st.opT; st.sel = st.selT; st.hov = st.hovT; }
  setCam(VIEWS.home[0] * DEG, VIEWS.home[1] * DEG, baseDist, target0);
  resize();
  setCam(VIEWS.home[0] * DEG, VIEWS.home[1] * DEG, baseDist, target0);
  fitCut(true);
  paintGonio();
  contact.visible = true;
  // Antes de mostrar, só os programas do estado de agora. A outra versão (opaca/transparente) de cada peça compila depois
  // que o modelo aparece (warmOther, abaixo). Antes as duas versões compilavam aqui: ~9 s no Direct3D de uma placa
  // integrada, e o ombro levava 13 a 22 s para trocar a gravura pelo 3D. Sem placa de vídeo (3D pedido pelo botão), as duas
  // versões continuam compilando antes, com o selo "Montando o modelo 3D": compilar por software depois de mostrar
  // deixaria a página pesada justo quando a pessoa começa a girar o modelo.
  const soft = pedido && !!(window.COE || window.Pastore)?.gpuLenta?.();
  const wasT = [...matState.keys()].map((m) => [m, m.transparent]);
  try {
    if (soft) {
      for (const t of [false, true]) {
        for (const [m] of wasT) m.transparent = t;
        if (renderer.compileAsync) await renderer.compileAsync(scene, camera);
        else renderer.compile(scene, camera);
      }
    } else if (renderer.compileAsync) await renderer.compileAsync(scene, camera);
    else renderer.compile(scene, camera);
  } catch { /* segue: compila no primeiro quadro */ }
  for (const [m, t] of wasT) m.transparent = t;
  contact.visible = false; measureImpact();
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
  // Depois da sonda (para não pesar na medida), a outra versão de cada peça compila em paralelo, sem travar a página:
  // cópias rasas dos materiais com a transparência trocada, numa cena à parte com as luzes da cena real, aquecem o cache
  // de programas do three (a chave do programa é a mesma). Sem isso, a primeira escolha de uma estrutura (que deixa as
  // outras transparentes) pagaria a compilação de uma vez (0,4 a 0,7 s de página parada).
  const warmOther = () => {
    if (!renderer.compileAsync) return;
    try {
      const s2 = new THREE.Scene();
      for (const mesh of meshes) {
        const m = mesh.material;
        if (!matState.has(m)) continue;
        const m2 = Object.assign(Object.create(Object.getPrototypeOf(m)), m);
        m2._listeners = undefined; m2.transparent = !m.transparent;
        const p = mesh.isSkinnedMesh ? new THREE.SkinnedMesh(mesh.geometry, m2) : new THREE.Mesh(mesh.geometry, m2);
        if (mesh.isSkinnedMesh) p.bind(mesh.skeleton, mesh.bindMatrix);
        s2.add(p);
      }
      renderer.compileAsync(s2, camera, scene).catch(() => { /* compila na hora, se preciso */ });
    } catch { /* compila na hora, se preciso */ }
  };
  if (!soft) setTimeout(warmOther, 0);

  // Ferramentas para testes e para gerar a gravura estática.
  return {
    nivel, sondaFps,
    select: (k, o) => select(k, o),
    _mats: mats, _render: () => invalidate(), _three: () => ({ renderer, scene, camera }),
    isolate: (keys) => { isolateSet = keys ? new Set(keys) : null; refreshTargets(); },
    setPose: (d, r) => setPose(d, r ?? rotDeg),
    setElev: (d) => setPose(d),
    view: (name) => $(`[data-o-view="${name}"]`)?.click(),
    stopIdle,
    // pula as transições (capturas de teste): câmera, pose, raio X e entrada chegam ao fim
    settle: () => {
      stopIdle(); introT0 = 0;
      if (poseAnim) { const [f, r] = poseAt(poseAnim, 1); applyPose(f, r); paintGonio(); const d = poseAnim.done; poseAnim = null; d?.(); }
      if (fly) { setCam(fly.to.az, fly.to.pol, fly.to.dist, fly.to.tgt); fly = null; }
      fitCut(true);
      for (const st of matState.values()) { st.intro = 1; st.sel = st.selT; st.hov = st.hovT; st.op = st.opT; }
      invalidate();
    },
    info: () => ({ az: +(new THREE.Spherical().setFromVector3(camera.position.clone().sub(controls.target)).theta / DEG).toFixed(1), exploring, frames, visible, running, W, H, triangles: renderer.info.render.triangles, calls: renderer.info.render.calls, buildMs, dpr, elev: elevDeg, rot: rotDeg, gap: +gap.toFixed(3), gapRest: +(gapRest ?? 0).toFixed(3), impact, selected, fps: lastFps }),
    pins: () => {
      scene.updateMatrixWorld();
      const out = {};
      for (const k of Object.keys(STRUCTS)) { anchorWorld(k, proj).project(camera); out[k] = [+((proj.x * 0.5 + 0.5) * 100).toFixed(2), +((-proj.y * 0.5 + 0.5) * 100).toFixed(2)]; }
      return out;
    },
    cam: (az, pol, distRel = 1, tgt = null) => { stopIdle(); fly = null; setCam(az * DEG, pol * DEG, baseDist * distRel, tgt ? new THREE.Vector3(...tgt) : target0); invalidate(); },
    still: async (w = 1200, h = 1300, az = VIEWS.home[0], pol = VIEWS.home[1]) => {
      stopIdle(); select(null, { instant: true });
      for (const st of matState.values()) { st.intro = 1; st.op = st.opT = ghostFor(st.key); st.sel = 0; st.hov = 0; }
      introT0 = 0;
      const prev = dpr;
      renderer.setPixelRatio(1); renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix();
      setCam(az * DEG, pol * DEG, fit(camera.aspect), target0);
      for (const m of matState.keys()) { m.opacity = m.userData.alpha; m.transparent = m.opacity < 1 || !!m.userData.cut; m.depthWrite = true; m.visible = matState.get(m).op < 0.5; m.userData.u.uSel.value = 0; m.userData.u.uHover.value = 0; m.userData.u.uGhost.value = 0; }
      for (const g of Object.values(ghostMats)) g.visible = false;
      arcG.visible = false; contact.visible = false;
      mats.umero.userData.u.uCutPos.value = HUM_CUT; if (mats.biceps) mats.biceps.userData.u.uCutPos.value = HUM_CUT - 0.4;
      renderer.render(scene, camera);
      const url = canvas.toDataURL('image/png');
      const pins = {};
      scene.updateMatrixWorld();
      for (const k of Object.keys(STRUCTS)) { anchorWorld(k, proj).project(camera); pins[k] = [+((proj.x * 0.5 + 0.5) * 100).toFixed(2), +((-proj.y * 0.5 + 0.5) * 100).toFixed(2)]; }
      renderer.setPixelRatio(prev); resize();
      return { url, pins };
    },
  };
}

// Para testes em Node (geometria e tempos), sem efeito no navegador.
export const __t = { PARTS, buildPart, scapAll, humRaw, acromSdf, clavSdf, labrum, glenCart, capsulaSdf, bursa, cuff, GT_PTS, SNP, SM, GN, HA, P, AC_PT };
