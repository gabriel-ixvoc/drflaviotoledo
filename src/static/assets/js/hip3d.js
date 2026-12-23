/* Quadril 3D do site do Dr. Flávio Toledo (azul-noite, osso em marfim, realce em azul claro). Irmão do joelho 3D (knee3d.js): mesmas técnicas, código próprio.
   Contrato de módulos: export default async function init(el), montado pelo main.js perto da tela
   (na vitrine da home, montado pela troca "Joelho / Quadril" só quando a pessoa escolhe o quadril).
   O HTML (src/partials/hip3d-modulo.html) já traz o conteúdo: lista de estruturas (rádios), fichas,
   goniômetro e a gravura estática. Este módulo só acrescenta o 3D e as interações.

   Modelagem: cada osso é uma função de distância (SDF) feita de primitivas com união e subtração suaves,
   transformada em malha por "surface nets" (sem arquivos de modelo). As malhas são calculadas num Worker
   (o próprio arquivo, carregado como módulo), para a página não travar; sem Worker, na thread principal.
   Cada vértice leva a espessura da peça medida pela SDF (atributo aThick): o material usa isso para a luz
   atravessar a pedra, clara nas bordas finas e cor de mel no miolo.
   Cinemática: o fêmur gira em torno do centro da cabeça (esfera no encaixe do acetábulo): flexão no eixo
   transversal e rotação interna/externa no eixo mecânico. Ligamentos e tendões são feixes de fibras que se
   refazem a cada pose, empurrados para fora dos ossos.
   Sem WebGL 2: fica a gravura e a lista. Movimento reduzido: a gravura, com botão para abrir o 3D.
   ?debug na URL mostra FPS e triângulos. */

const VENDOR = new URL('../vendor/three-r170/', import.meta.url).href; // pasta com a versão no nome: o cache imutável nunca serve three velho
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

/* ---------- Anatomia (quadril direito; Y para cima, +Z anterior, +X medial, lateral = -X; unidades ~cm) ----------
   Origem = centro da cabeça do fêmur (centro de rotação). A hemipelve é inteira (da crista à sínfise púbica e à
   tuberosidade isquiática): sem plano de corte; só a diáfise do fêmur termina em degradê. */
const sm01 = (t) => { t = clamp01(t); return t * t * (3 - 2 * t); };
const R_HEAD = 2.3, CART_H = 0.18, CART_A = 0.2;
const R_SOCK = R_HEAD + CART_H + 0.05 + CART_A;             // fundo ósseo do acetábulo
const NECK = nrm3([-0.70, -0.68, -0.22]);                  // eixo do colo: ângulo cervicodiafisário ~126°, anteversão ~15°
const ACET = nrm3([-0.664, -0.707, 0.242]);                // abertura do acetábulo (inclinação ~45°, anteversão ~20°)
const FOVEA = nrm3([0.95, 0.12, -0.18]);
const FEMUR_CUT = 14.2;                                    // a diáfise termina em y = -14,2 (degradê)
const ACET_DOWN = nrm3(add3([0, -1, 0], ACET, -dot3([0, -1, 0], ACET))); // direção da incisura (embaixo, no plano da borda)
const FOSSA = [nrm3(add3(mul3(ACET, -0.95), ACET_DOWN, 0.3)), nrm3(add3(mul3(ACET, -0.6), ACET_DOWN, 0.8)), nrm3(add3(mul3(ACET, -0.2), ACET_DOWN, 0.98))];
const ANT = nrm3(add3([0, 0, 1], NECK, -NECK[2]));         // anterior, perpendicular ao colo
// projeta um ponto na superfície zero de uma SDF (descida pelo gradiente)
function onSurf(f, p, it = 10) {
  let [x, y, z] = p; const e = 0.01;
  for (let i = 0; i < it; i++) {
    const d = f(x, y, z), gx = f(x + e, y, z) - f(x - e, y, z), gy = f(x, y + e, z) - f(x, y - e, z), gz = f(x, y, z + e) - f(x, y, z - e), l = len3(gx, gy, gz) || 1;
    x -= gx / l * d; y -= gy / l * d; z -= gz / l * d;
  }
  return [x, y, z];
}
const lerp3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

/* Asa do ílio: placa curva (casca de esfera com centro do lado medial: côncava por dentro, a fossa ilíaca) recortada
   pelo contorno que passa pelos pontos de referência; a borda inteira (crista, espinhas, incisuras) termina num rolo. */
const LM = {
  ASIS: [-3.5, 6.8, 4.3], TUB: [-5.4, 10.0, 0.5], TOP: [-3.0, 12.3, -3.0], CRP: [1.5, 11.1, -6.1], PSIS: [4.3, 8.2, -7.3],
  PIIS: [4.6, 5.4, -6.8], GSN: [3.7, 1.9, -4.2], BODY: [0.6, 1.2, -0.6], AIIS: [-1.4, 3.8, 3.3], NOTCH: [-2.5, 5.3, 2.8],
};
const WING_LOOP = ['ASIS', 'TUB', 'TOP', 'CRP', 'PSIS', 'PIIS', 'GSN', 'BODY', 'AIIS', 'NOTCH'].map((k) => LM[k]);
const WN = (() => { let n = [0, 0, 0]; for (let i = 0; i < WING_LOOP.length; i++) { const a = WING_LOOP[i], b = WING_LOOP[(i + 1) % WING_LOOP.length]; n = add3(n, [(a[1] - b[1]) * (a[2] + b[2]), (a[2] - b[2]) * (a[0] + b[0]), (a[0] - b[0]) * (a[1] + b[1])]); } n = nrm3(n); return n[0] > 0 ? mul3(n, -1) : n; })(); // normal da face glútea (lateral)
const WU = (() => { const d = add3(LM.ASIS, LM.PSIS, -1); return nrm3(add3(d, WN, -dot3(d, WN))); })(); // de trás (EIPS) para a frente (EIAS)
const WV = (() => { const v = nrm3(cross3(WN, WU)); return v[1] < 0 ? mul3(v, -1) : v; })();
const W_CEN = mul3(WING_LOOP.reduce((s, p) => add3(s, p), [0, 0, 0]), 1 / WING_LOOP.length);
const W_R = 10.5;
const W0 = add3(W_CEN, WN, 0.9);
const WC = add3(W0, WN, -W_R);
const toUV = (p) => { const d = add3(p, W0, -1); return [dot3(d, WU), dot3(d, WV)]; };
// contorno liso: Catmull-Rom fechado pelos pontos de referência (7 amostras por trecho)
const WPOLY = (() => {
  const P = WING_LOOP.map(toUV), n = P.length, out = [];
  for (let i = 0; i < n; i++) {
    const p0 = P[(i - 1 + n) % n], p1 = P[i], p2 = P[(i + 1) % n], p3 = P[(i + 2) % n];
    for (let k = 0; k < 7; k++) { const t = k / 7, t2 = t * t, t3 = t2 * t; for (let c = 0; c < 2; c++) out.push(0.5 * (2 * p1[c] + (-p0[c] + p2[c]) * t + (2 * p0[c] - 5 * p1[c] + 4 * p2[c] - p3[c]) * t2 + (-p0[c] + 3 * p1[c] - 3 * p2[c] + p3[c]) * t3)); }
  }
  return out;
})();
function polySd(px, py, P) {
  const n = P.length / 2; let d = (px - P[0]) ** 2 + (py - P[1]) ** 2, s = 1;
  for (let i = 0, j = n - 1; i < n; j = i, i++) {
    const xi = P[2 * i], yi = P[2 * i + 1], ex = P[2 * j] - xi, ey = P[2 * j + 1] - yi, wx = px - xi, wy = py - yi;
    const h = clamp01((wx * ex + wy * ey) / (ex * ex + ey * ey)), bx = wx - ex * h, by = wy - ey * h;
    d = min(d, bx * bx + by * by);
    const c1 = py >= yi, c2 = py < P[2 * j + 1], c3 = ex * wy > ey * wx;
    if ((c1 && c2 && c3) || (!c1 && !c2 && !c3)) s = -s;
  }
  return s * sqrt(d);
}
const shellPt = (pu, pv, off = 0) => { const p = add3(add3(W0, WU, pu), WV, pv), d = nrm3(add3(p, WC, -1)); return add3(WC, d, W_R + off); };
function wing(x, y, z) {
  const qx = abs(len3(x - WC[0], y - WC[1], z - WC[2]) - W_R);
  if (qx > 1.6) return qx - 0.75;                                              // longe da casca: limite inferior basta
  const px = x - W0[0], py = y - W0[1], pz = z - W0[2];
  const reg = polySd(px * WU[0] + py * WU[1] + pz * WU[2], px * WV[0] + py * WV[1] + pz * WV[2], WPOLY);
  const th = 0.22 + 0.34 * sm01(1 + reg / 1.3);                                // fina no meio da fossa, rolo na borda
  const qy = reg + th;
  return sqrt(max(qx, 0) ** 2 + max(qy, 0) ** 2) + min(max(qx, qy), 0) - th;
}
function cupOuter(x, y, z) {
  const d = sphere(x - 0.5, y - 0.55, z + 0.15, 3.75);
  return smax(d, x * ACET[0] + y * ACET[1] + z * ACET[2] - 0.3, 0.5);           // borda no plano de abertura
}
// Moldura do forame obturado: ramos como barras arredondadas num laço fechado (sem placa furada).
const OB_RING = [
  [1.5, 0.0, 2.1, 1.2], [4.3, 0.35, 3.3, 0.82], [6.9, -0.35, 3.55, 0.95], [7.7, -2.6, 3.0, 1.0], [6.7, -5.0, 1.75, 0.74],
  [4.8, -6.65, -0.15, 0.7], [3.0, -6.95, -1.6, 0.86], [1.7, -4.6, -1.45, 1.12], [1.3, -2.3, 0.15, 1.15],
];
const OB_SEGS = (() => {
  const n = OB_RING.length, pts = [];
  for (let i = 0; i < n; i++) {
    const p0 = OB_RING[(i - 1 + n) % n], p1 = OB_RING[i], p2 = OB_RING[(i + 1) % n], p3 = OB_RING[(i + 2) % n];
    for (let k = 0; k < 5; k++) { const t = k / 5, t2 = t * t, t3 = t2 * t; pts.push([0, 1, 2, 3].map((c) => 0.5 * (2 * p1[c] + (-p0[c] + p2[c]) * t + (2 * p0[c] - 5 * p1[c] + 4 * p2[c] - p3[c]) * t2 + (-p0[c] + 3 * p1[c] - 3 * p2[c] + p3[c]) * t3))); }
  }
  return pts.map((a, i) => [...a, ...pts[(i + 1) % pts.length]]);
})();
function pelvisAll(x, y, z) {
  let d = wing(x, y, z);
  d = smin(d, capsule(x, y, z, 0.45, 1.2, -0.8, 0.2, 5.4, -1.7, 2.15, 0.9), 1.6);        // corpo do ílio
  d = smin(d, capsule(x, y, z, 0.9, 0.5, -2.0, 2.75, 2.15, -3.75, 1.25, 0.8), 1.5);      // coluna posterior: termina dentro da asa (a ponta saía como um pino atrás)
  d = smin(d, capsule(x, y, z, LM.AIIS[0], LM.AIIS[1], LM.AIIS[2], 0.6, 1.1, 2.4, 0.75, 1.0), 0.9); // coluna anterior
  d = smin(d, sphere(x - LM.ASIS[0], y - LM.ASIS[1], z - LM.ASIS[2], 0.55), 0.6);      // espinha ilíaca anterossuperior
  d = smin(d, sphere(x - LM.AIIS[0], y - LM.AIIS[1], z - LM.AIIS[2], 0.6), 0.6);       // espinha ilíaca anteroinferior
  d = smin(d, cupOuter(x, y, z), 1.0);
  // ísquio: corpo, tuberosidade e espinha
  // (o corpo alarga para baixo; tuberosidade larga e oval, virada para trás e para baixo; espinha baixa e triangular)
  d = smin(d, capsule(x, y, z, 1.2, -0.4, -2.4, 1.95, -5.0, -2.95, 1.3, 1.35), 1.2);
  d = smin(d, ellipsoid(x - 2.15, y + 6.0, z + 3.35, 1.45, 2.05, 1.5), 1.3);
  d = smin(d, ellipsoid(x - 2.45, y + 6.6, z + 3.95, 1.05, 1.35, 0.95), 1.0);           // face da tuberosidade (posteroinferior)
  d = smin(d, ellipsoid(x - 2.4, y + 1.75, z + 3.75, 0.42, 0.7, 0.55), 1.1);            // espinha isquiática
  // ramos e corpo do púbis
  if (x > -0.6 && y < 2.6 && z > -3.6) {
    let r = 9;
    for (const g of OB_SEGS) r = min(r, capsule(x, y, z, g[0], g[1], g[2], g[4], g[5], g[6], g[3], g[7]));
    r = smin(r, ellipsoid(x - 7.65, y + 1.7, z - 3.25, 0.95, 2.05, 1.25), 0.8);           // corpo do púbis
    r = smin(r, sphere(x - 6.5, y + 0.15, z - 4.25, 0.42), 0.5);                         // tubérculo púbico
    r = smin(r, sphere(x - 2.4, y - 1.15, z - 3.05, 0.6), 0.6);                          // eminência iliopúbica
    r = smax(r, x - 8.45, 0.35);                                                         // face da sínfise (oval, borda redonda)
    d = smin(d, r, 0.7);
  }
  // encaixe da cabeça, fossa (mais funda) e incisura do acetábulo
  d = smax(d, -sphere(x, y, z, R_SOCK), 0.22);
  { const l = len3(x, y, z) || 1e-6; let m = -1; for (const f of FOSSA) m = max(m, (x * f[0] + y * f[1] + z * f[2]) / l);
    d = smax(d, -max(l - (R_SOCK + 0.32), (0.9 - m) * l * 2.2), 0.15); }
  const nI = add3(mul3(ACET, 0.3), ACET_DOWN, 2.75);
  d = smax(d, -sphere(x - nI[0], y - nI[1], z - nI[2], 0.85), 0.35);
  return d;
}
const pelvisCut = pelvisAll;
const ACET_R = 4.35;
const pelvisRest = (x, y, z) => max(pelvisAll(x, y, z), ACET_R - len3(x - 0.2, y - 0.2, z));
const acetPart = (x, y, z) => max(pelvisAll(x, y, z), len3(x - 0.2, y - 0.2, z) - ACET_R);
function acetCart(x, y, z) {
  const l = len3(x, y, z) || 1e-6;
  const shell = max(l - (R_SOCK + 0.03), (R_SOCK - CART_A) - l);
  const s = (x * ACET[0] + y * ACET[1] + z * ACET[2]) / l;
  let m = -1;
  for (const f of FOSSA) m = max(m, (x * f[0] + y * f[1] + z * f[2]) / l);
  return max(shell, (s - 0.09) * l, (m - 0.9) * l * 2.2);                      // face semilunar (ferradura)
}
// Lábio: anel de seção triangular preso à borda óssea, abraçando a cabeça (base grossa na borda, ponta fina por fora).
// A borda livre é irregular (altura e espessura variam em volta do anel, mais alto em cima e na frente) e o anel abre
// embaixo, na incisura, onde o ligamento transverso (faixa baixa e fina) fecha a ferradura.
const LAB_IN = R_HEAD + CART_H + 0.03, LAB_S0 = 0.0, LAB_RIM = 0.11, LAB_TIP = 0.36;
const LAB_E2 = nrm3(cross3(ACET, ACET_DOWN));
function labrum(x, y, z) {
  const l = len3(x, y, z) || 1e-6;
  const s = (x * ACET[0] + y * ACET[1] + z * ACET[2]) / l;
  const th = atan2(x * LAB_E2[0] + y * LAB_E2[1] + z * LAB_E2[2], x * ACET_DOWN[0] + y * ACET_DOWN[1] + z * ACET_DOWN[2]);   // 0 = incisura
  const up = 0.5 - 0.5 * cos(th);                                                  // 0 embaixo, 1 em cima
  const tip = LAB_TIP - 0.07 + 0.1 * up + 0.035 * sin(3 * th + 0.7) + 0.02 * sin(7 * th + 2.1);
  const t = clamp01((s - LAB_RIM) / (tip - LAB_RIM));
  const thick = 0.3 + 0.16 * up + 0.05 * sin(2 * th + 1.3) + 0.03 * sin(5 * th + 0.4);
  const rOut = LAB_IN + 0.07 + thick * (1 - t) * (1 - t * 0.35);
  const dr = max(LAB_IN - l, l - rOut), ds = max(s - tip, LAB_S0 - s) * l;
  let d = smax(smax(dr, ds, 0.1) * 0.8, (0.5 - abs(th)) * l * 0.8, 0.22);          // aberto na incisura, pontas redondas
  if (abs(th) < 0.95) {                                                            // ligamento transverso
    const dt = max(max(LAB_IN + 0.02 - l, l - (LAB_IN + 0.24)), max(s - (LAB_RIM + 0.1), LAB_S0 - 0.03 - s) * l);
    d = smin(d, smax(dt * 0.8, (abs(th) - 0.72) * l * 0.8, 0.14), 0.12);
  }
  return d;
}

function femurNeck(x, y, z) {
  const n = NECK;
  const d = capsule(x, y, z, n[0], n[1], n[2], n[0] * 4.7, n[1] * 4.7, n[2] * 4.7, 1.3, 1.8);
  return smin(d, capsule(x, y + 0.32, z, n[0] * 1.8, n[1] * 1.8, n[2] * 1.8, n[0] * 4.6, n[1] * 4.6, n[2] * 4.6, 1.08, 1.55), 0.6);
}
function femurRaw(x, y, z) {
  let d = sphere(x, y, z, R_HEAD);
  d = smin(d, femurNeck(x, y, z), 0.75);                                        // colo (mais alto que largo)
  d = smin(d, ellipsoid(x + 5.0, y + 2.4, z + 1.3, 1.45, 2.2, 1.85), 0.9);       // trocânter maior
  d = smin(d, sphere(x + 4.85, y + 0.9, z + 1.7, 0.95), 0.8);                    // ponta do trocânter
  d = smin(d, capsule(x, y, z, -4.1, -3.6, -1.0, -2.75, -15.6, -0.35, 1.6, 1.3), 1.2); // diáfise
  d = smin(d, capsule(x, y, z, -4.9, -2.4, -2.45, -2.5, -6.1, -1.95, 0.55, 0.5), 0.7);  // crista intertrocantérica
  d = smin(d, capsule(x, y, z, -4.45, -1.8, 0.3, -2.55, -5.7, 0.45, 0.3, 0.3), 0.8);   // linha intertrocantérica
  d = smin(d, ellipsoid(x + 2.2, y + 6.15, z + 1.7, 0.75, 0.95, 0.72), 0.55);    // trocânter menor
  d = smax(d, -sphere(x + 4.1, y + 1.0, z + 2.6, 0.75), 0.4);                    // fossa trocantérica
  d = smax(d, -sphere(x - FOVEA[0] * 2.38, y - FOVEA[1] * 2.38, z - FOVEA[2] * 2.38, 0.42), 0.15); // fóvea
  return d;
}
const femurBone = (x, y, z) => max(femurRaw(x, y, z), -FEMUR_CUT - 0.05 - y);
function headCart(x, y, z) {
  const l = len3(x, y, z) || 1e-6, b = l - R_HEAD;
  const c = (x * NECK[0] + y * NECK[1] + z * NECK[2]) / l;
  const f = (x * FOVEA[0] + y * FOVEA[1] + z * FOVEA[2]) / l;
  const t = -0.06 + (CART_H + 0.06) * clamp01((0.42 - c) / 0.34) * clamp01((0.975 - f) / 0.02);
  return max(b - t, -b - 0.2);
}
// Bursa trocantérica: bolsa em lente (cheia no meio, afinando até a borda) deitada sobre a faceta lateral do trocânter
// maior, acompanhando a curva do osso; contorno oval irregular (não um disco).
function bursa(x, y, z) {
  const e = len3((x + 6.3) / 1.5, (y + 2.35) / 1.95, (z + 1.05) / 1.5) * (1 + 0.07 * sin(2.3 * y + 1.1 * z + 0.6) + 0.04 * sin(4.1 * z - 1.7 * y));
  const half = 0.05 + 0.17 * clamp01(1 - e * e);
  return smax(abs(femurRaw(x, y, z) - 0.07 - half) - half, (e - 1) * 1.5, 0.14);
}

/* Cápsula articular: manga fina em volta da cabeça e do colo, presa na borda do acetábulo (por fora do lábio) e na
   linha intertrocantérica (atrás, mais curta). Os ligamentos são espessamentos dela: iliofemoral em Y (Bigelow),
   pubofemoral embaixo e isquiofemoral atrás, em espiral. A malha é feita na pose neutra; cada vértice tem um peso
   (0 na borda do acetábulo, 1 no fêmur) e acompanha o fêmur pela fração da rotação (a manga torce como um tecido). */
const CAPS_R = 3.08;
// Manga em funil: larga na borda do acetábulo (por fora do lábio) e afinando ao longo do colo até a linha intertrocantérica
// (antes era uma esfera grande unida ao colo, que lia como um tambor facetado). Nunca entra no osso.
const sleeve = (x, y, z) => {
  const a = x * NECK[0] + y * NECK[1] + z * NECK[2];
  const rx = x - NECK[0] * a, ry = y - NECK[1] * a, rz = z - NECK[2] * a;
  const R = CAPS_R + (1.8 + 0.08 * (a - 2) - CAPS_R) * sm01((a - 0.2) / 2.6);
  const cone = len3(rx, ry * 0.94, rz) - R;
  if (abs(cone) > 1.6 && a < 2.0) return cone;
  const bone = femurRaw(x, y, z) - 0.05;
  // perto da linha intertrocantérica a manga deita no osso (sem boca aberta em volta do colo)
  return smin(cone + (bone - cone) * sm01((a - 2.0) / 1.2), bone, 0.25);
};
const rimPt = (toward, s = 0.18) => { const e = nrm3(add3(toward, ACET, -dot3(toward, ACET))); return add3(mul3(ACET, s), e, sqrt(CAPS_R * CAPS_R - s * s)); };
const capsPath = (pts, n = 5) => { const out = []; for (let i = 0; i < pts.length - 1; i++) for (let k = 0; k < n; k++) out.push(onSurf(sleeve, lerp3(pts[i], pts[i + 1], k / n), 6)); out.push(onSurf(sleeve, pts[pts.length - 1], 6)); return out; };
const Y_STEM = rimPt(LM.AIIS), Y_LAT = [-4.2, -1.75, 0.75], Y_MED = [-2.75, -5.0, 0.95];
const Y_FORK = onSurf(sleeve, lerp3(Y_STEM, lerp3(Y_LAT, Y_MED, 0.5), 0.36), 6);
const CAPS_LIGS = [
  [capsPath([Y_STEM, Y_FORK]), 0.85], [capsPath([Y_FORK, Y_LAT], 6), 0.62], [capsPath([Y_FORK, Y_MED], 7), 0.62],
  [capsPath([rimPt([1.6, -1.2, 2.4]), [-0.6, -3.3, 1.5], [-2.3, -4.6, 0.25]], 4), 0.55],                 // pubofemoral
  [capsPath([rimPt([1.2, -1.6, -2.6]), [-0.9, -1.7, -2.6], [-3.4, -1.4, -1.55]], 4), 0.58],               // isquiofemoral
].map(([path, r]) => ({ path, r }));
function capsLig(x, y, z) {
  let m = 0;
  for (const { path, r } of CAPS_LIGS) for (let i = 0; i < path.length - 1; i++) {
    const a = path[i], b = path[i + 1];
    m = max(m, 1 - clamp01((capsule(x, y, z, a[0], a[1], a[2], b[0], b[1], b[2], 0, 0)) / r));
  }
  return sm01(m);
}
// Membrana e ligamentos numa malha só: a manga tem meia espessura fina e engrossa sobre as faixas (Y de Bigelow,
// pubofemoral, isquiofemoral), que ficam em relevo liso; nas duas pontas (borda do acetábulo e linha intertrocantérica)
// a espessura afina e a borda é arredondada, para a manga parecer presa ao osso, sem aresta de corte.
const SUPN = nrm3(add3([0, 1, 0], NECK, -NECK[1]));
function capsulaSdf(x, y, z) {
  const sv = sleeve(x, y, z);
  if (abs(sv) > 1.3) return abs(sv) - 0.8;
  const m = sm01(capsLig(x, y, z) * 1.25);
  const s = x * ACET[0] + y * ACET[1] + z * ACET[2];
  const a = x * NECK[0] + y * NECK[1] + z * NECK[2], zl = x * ANT[0] + y * ANT[1] + z * ANT[2];
  const zu = x * SUPN[0] + y * SUPN[1] + z * SUPN[2];
  const aEnd = 4.0 + 0.55 * max(-1, min(1, zl / 1.6)) - 0.7 * sm01(zu / 1.8);   // atrás e em cima, a manga termina antes (sem aba sobre o trocânter)
  const tap = sm01((s - 0.12) / 0.9) * sm01((aEnd - a) / 0.9);
  // membrana fina (translúcida) e os três feixes em relevo nítido por cima; nas pontas tudo afina e deita no osso
  const th = 0.075 + 0.27 * m * (0.25 + 0.75 * tap);
  const d = abs(sv - 0.03 - th) - th;
  return smax(smax(d, 0.12 - s, 0.3), a - aEnd, 0.3);
}
const capsWeight = (x, y, z) => sm01(((x * ACET[0] + y * ACET[1] + z * ACET[2]) - 0.45) / 2.9);
// pontos de origem dos músculos na asa: um pouco abaixo da crista, na face de fora (glúteo) ou de dentro (ilíaco)
const wingPt = (k, t, side) => onSurf(pelvisAll, add3(lerp3(LM[k], W_CEN, t), WN, side * 1.6), 12);

/* Músculos como volumes lisos: cada um é a união suave de fibras (cápsulas encadeadas com raio de ventre que afina até
   o tendão), assentadas sobre o osso na pose neutra. A malha leva um peso de pele por vértice (0 na origem, 1 na
   inserção no fêmur) e acompanha a pose como a cápsula articular. */
const crAt = (C, u) => {
  const segs = C.length - 1, ext = [C[0].map((v, k) => 2 * v - C[1][k]), ...C, C[segs].map((v, k) => 2 * v - C[segs - 1][k])];
  const x = u * segs, i = min(Math.floor(x), segs - 1), t = x - i, t2 = t * t, t3 = t2 * t, p0 = ext[i], p1 = ext[i + 1], p2 = ext[i + 2], p3 = ext[i + 3];
  return [0, 1, 2].map((c) => 0.5 * (2 * p1[c] + (-p0[c] + p2[c]) * t + (2 * p0[c] - 5 * p1[c] + 4 * p2[c] - p3[c]) * t2 + (-p0[c] + 3 * p1[c] - 3 * p2[c] + p3[c]) * t3));
};
function makeMuscle({ o, v, i, n, rad, around, k = 0.75, steps = 18 }) {
  const fibers = [];
  for (let f = 0; f < n; f++) {
    const t = f / (n - 1), C = [crAt(o, t), ...(v ? [crAt(v, t)] : []), crAt(i, t)];
    if (!v) C.splice(1, 0, lerp3(C[0], C[1], 0.5));
    const pts = []; for (let s = 0; s <= steps; s++) pts.push(crAt(C, s / steps));
    const R = pts.map((_, s) => rad(s / steps, t));
    // assenta a fibra sobre o osso: empurra para fora até a distância do raio e alisa
    for (let it = 0; it < 6; it++) {
      for (let s = 0; s <= steps; s++) {
        const p = pts[s], d = around(p[0], p[1], p[2]), need = R[s] * 0.92 + 0.04;
        if (d < need) { const e = 0.02, g = nrm3([around(p[0] + e, p[1], p[2]) - around(p[0] - e, p[1], p[2]), around(p[0], p[1] + e, p[2]) - around(p[0], p[1] - e, p[2]), around(p[0], p[1], p[2] + e) - around(p[0], p[1], p[2] - e)]); pts[s] = add3(p, g, need - d); }
      }
      if (it < 5) for (let s = 1; s < steps; s++) pts[s] = lerp3(pts[s], lerp3(pts[s - 1], pts[s + 1], 0.5), 0.5);
    }
    fibers.push({ pts, R, t });
  }
  const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
  for (const fb of fibers) fb.pts.forEach((p, s) => { for (let c = 0; c < 3; c++) { lo[c] = min(lo[c], p[c] - fb.R[s] - 1.1); hi[c] = max(hi[c], p[c] + fb.R[s] + 1.1); } });
  const segs = [];
  fibers.forEach((fb, fi) => { for (let s = 0; s < fb.pts.length - 1; s++) { const a = fb.pts[s], b = fb.pts[s + 1]; segs.push([...a, ...b, fb.R[s], fb.R[s + 1], (s + 0.5) / (fb.pts.length - 1), ...lerp3(a, b, 0.5), len3(b[0] - a[0], b[1] - a[1], b[2] - a[2]) / 2 + max(fb.R[s], fb.R[s + 1]), fi]); } });
  const sdf = (x, y, z) => {
    let d = 9;
    for (const g of segs) {
      if (len3(x - g[9], y - g[10], z - g[11]) - g[12] > d + k) continue;
      d = smin(d, capsule(x, y, z, g[0], g[1], g[2], g[3], g[4], g[5], g[6], g[7]), k);
    }
    return d;
  };
  // peso de pele: posição ao longo da fibra mais próxima (0 = origem, 1 = inserção)
  const along = (x, y, z) => { let best = 1e9, u = 0; for (const g of segs) { const dd = (x - g[9]) ** 2 + (y - g[10]) ** 2 + (z - g[11]) ** 2; if (dd < best) { best = dd; u = g[8]; } } return u; };
  // estrias: linha fina onde duas fibras vizinhas se encontram (fronteira entre as duas mais próximas) e um tom leve
  // por fibra; somem no tendão (u > ~0,8), que é liso. Vai no atributo de oclusão (o material não muda).
  const stria = (x, y, z) => {
    let b1 = 1e9, b2 = 1e9, f1 = -1, u1 = 0;
    const best = new Map();
    for (const g of segs) {
      if (len3(x - g[9], y - g[10], z - g[11]) - g[12] > 1.2) continue;
      const d = capsule(x, y, z, g[0], g[1], g[2], g[3], g[4], g[5], g[6], g[7]), o = best.get(g[13]);
      if (o === undefined || d < o[0]) best.set(g[13], [d, g[8]]);
    }
    for (const [fi, [d, u]] of best) { if (d < b1) { b2 = b1; b1 = d; f1 = fi; u1 = u; } else if (d < b2) b2 = d; }
    if (f1 < 0) return 0;
    const line = 1 - sm01(abs(b2 - b1) / 0.16), tone = 0.5 + 0.5 * sin(f1 * 2.4 + 0.7);
    return (0.5 * line + 0.12 * tone) * (1 - sm01((u1 - 0.66) / 0.16));
  };
  return { sdf, lo, hi, along, stria, fibers, mid: fibers[n >> 1].pts[Math.round(steps * 0.45)] };
}
const boneRest = (x, y, z) => min(pelvisAll(x, y, z), femurRaw(x, y, z));
// Os músculos são montados sob demanda (no Worker, que faz as malhas): na thread principal, avaliar a módulo não custa
// os ~100 ms de assentar as fibras no osso. A thread principal recebe do Worker só as regiões dos tendões.
function buildMuscles() {
// glúteo médio: leque liso da face de fora da asa (abaixo da crista), que acompanha a curva da asa e converge num tendão
// curto e achatado na faceta lateral do trocânter maior (fibras juntas com união larga: sem sulcos)
const GLUT = makeMuscle({
  o: [wingPt('ASIS', 0.3, 1), wingPt('TUB', 0.26, 1), wingPt('TOP', 0.28, 1), wingPt('CRP', 0.36, 1)],
  v: [add3(lerp3(LM.ASIS, W_CEN, 0.55), WN, 1.7), add3(W_CEN, WN, 1.9), add3(lerp3(LM.CRP, W_CEN, 0.55), WN, 1.7)],
  i: [[-6.25, -1.95, -0.85], [-6.2, -1.55, -1.25], [-6.05, -1.2, -1.6]],
  n: 11, around: boneRest, k: 1.35,
  rad: (u, t) => (0.42 + 0.62 * Math.sin(Math.PI * min(1, u * 1.08)) * (1 - 0.55 * sm01((u - 0.6) / 0.35))) * (0.72 + 0.28 * Math.sin(Math.PI * t)),
});
// iliopsoas: ilíaco na fossa ilíaca + psoas que desce da coluna, à frente da cápsula, sobre a eminência iliopúbica, até o
// trocânter menor. O psoas começa afinando (ponta arredondada, sem plano de corte) e o conjunto vira um tendão estreito.
const PSOAS_TOP = [5.4, 12.6, -1.6];
const ILIAC = makeMuscle({
  o: [wingPt('ASIS', 0.34, -1), wingPt('TUB', 0.38, -1), wingPt('TOP', 0.4, -1), wingPt('CRP', 0.5, -1)],
  v: [[-0.6, 1.8, 4.3], [0.4, 1.5, 4.5], [1.2, 1.6, 4.4]],
  i: [[-1.95, -5.5, -1.05], [-1.85, -6.0, -1.35]],
  n: 10, around: (x, y, z) => min(boneRest(x, y, z), sleeve(x, y, z) - 0.12, labrum(x, y, z)), k: 1.25,
  rad: (u, t) => { const belly = 0.6 + 0.16 * Math.sin(Math.PI * t); return belly + (0.33 - belly) * sm01((u - 0.3) / 0.5); },
});
const PSOAS = makeMuscle({
  o: [PSOAS_TOP, add3(PSOAS_TOP, [0.5, -0.2, 0.9])],
  v: [[2.0, 2.4, 3.9], [2.5, 2.2, 3.7]],
  i: [[-1.9, -5.6, -1.2], [-1.8, -6.1, -1.45]],
  n: 3, around: (x, y, z) => min(boneRest(x, y, z), sleeve(x, y, z) - 0.12, labrum(x, y, z)), k: 0.9,
  rad: (u) => { const r = 0.9 + (0.36 - 0.9) * sm01((u - 0.35) / 0.45); return r * (0.55 + 0.45 * sm01(u / 0.2)); },   // começa afinando: ponta redonda, sem corte
});
const ILIO = {
  sdf: (x, y, z) => smin(ILIAC.sdf(x, y, z), PSOAS.sdf(x, y, z), 0.9),
  along: (x, y, z) => (ILIAC.sdf(x, y, z) < PSOAS.sdf(x, y, z) ? ILIAC : PSOAS).along(x, y, z),
  stria: (x, y, z) => (ILIAC.sdf(x, y, z) < PSOAS.sdf(x, y, z) ? ILIAC : PSOAS).stria(x, y, z),
  lo: ILIAC.lo.map((v, c) => min(v, PSOAS.lo[c])), hi: ILIAC.hi.map((v, c) => max(v, PSOAS.hi[c])),
  fibers: ILIAC.fibers, mid: ILIAC.mid,
};
return { GLUT, ILIO, REG: { 'gluteo-medio': tendonRegion(GLUT, 0.9), iliopsoas: tendonRegion(ILIO, 0.78, 0.3) } };   // realce só no tendão (~20% finais)
}
let MU = null;
const mus = () => MU || (MU = buildMuscles());
const glutSdf = (x, y, z) => mus().GLUT.sdf(x, y, z), ilioSdf = (x, y, z) => mus().ILIO.sdf(x, y, z);
const glutWeight = (x, y, z) => sm01((mus().GLUT.along(x, y, z) - 0.45) / 0.5);
const ilioWeight = (x, y, z) => sm01((mus().ILIO.along(x, y, z) - 0.55) / 0.42);

/* ---------- Surface nets: SDF -> malha suave (com pré-passo grosso: longe da superfície não avalia de novo) ---------- */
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
  // Leva cada vértice à superfície e tira a normal do gradiente. Nas peças recortadas de uma maior (acetábulo e resto
  // da pelve), a normal vem da peça inteira, para a emenda não aparecer.
  const P = new Float32Array(pos), N = new Float32Array(pos.length), e = h * 0.3;
  const grad = (f, x, y, z, o) => {
    const a = f(x + e, y - e, z - e), b = f(x - e, y - e, z + e), c = f(x - e, y + e, z - e), d = f(x + e, y + e, z + e);
    o[0] = a - b - c + d; o[1] = -a - b + c + d; o[2] = -a + b - c + d;
    const l = len3(o[0], o[1], o[2]) || 1; o[0] /= l; o[1] /= l; o[2] /= l;
  };
  const g = [0, 0, 0];
  for (let p = 0; p < P.length; p += 3) {
    let x = P[p], y = P[p + 1], z = P[p + 2];
    const f = shade !== sdf && abs(shade(x, y, z)) < h * 1.2 ? shade : sdf;
    for (let it = 0; it < 2; it++) {
      const d = max(-h * 0.5, min(h * 0.5, f(x, y, z)));
      grad(f, x, y, z, g); x -= g[0] * d; y -= g[1] * d; z -= g[2] * d;
    }
    grad(f, x, y, z, g);
    P[p] = x; P[p + 1] = y; P[p + 2] = z; N[p] = g[0]; N[p + 1] = g[1]; N[p + 2] = g[2];
  }
  return { P, N, idx: P.length / 3 > 65535 ? new Uint32Array(idx) : new Uint16Array(idx) };
}
// Espessura da peça em cada vértice: anda para dentro pela normal até sair do sólido.
const THICK_STEPS = [0.18, 0.4, 0.7, 1.1, 1.6, 2.3, 3.2, 4.4];
function thickness(P, N, sdf) {
  const T = new Float32Array(P.length / 3);
  for (let v = 0, p = 0; p < P.length; p += 3, v++) {
    let prev = 0, prevD = -0.05, t = 4.8;
    for (const s of THICK_STEPS) {
      const d = sdf(P[p] - N[p] * s, P[p + 1] - N[p + 1] * s, P[p + 2] - N[p + 2] * s);
      if (d > 0) { t = prev + (s - prev) * clamp01(-prevD / (d - prevD || 1)); break; }
      prev = s; prevD = d;
    }
    T[v] = max(t, 0.12);
  }
  return T;
}

// Oclusão ambiente por vértice (0 = livre, 1 = fundo de um canto), medida pela própria SDF ao sair pela normal.
function occlusion(P, N, sdf) {
  const O = new Float32Array(P.length / 3);
  for (let v = 0, p = 0; p < P.length; p += 3, v++) {
    let o = 0;
    for (const [d, w] of [[0.3, 0.45], [0.75, 0.35], [1.5, 0.2]]) o += w * clamp01((d - sdf(P[p] + N[p] * d, P[p + 1] + N[p + 1] * d, P[p + 2] + N[p + 2] * d)) / d);
    O[v] = clamp01(o * 1.6);
  }
  return O;
}

// Peças: [estrutura, sdf da grade, sdf do sombreamento, mínimo, máximo, passo, referencial, peso de pele]
// Passos escolhidos pelo que aparece: as cartilagens ficam quase todas dentro da junta (grade aberta); o lábio e a
// cápsula, finos, pedem grade mais fechada. Total ~200 mil triângulos no desktop e ~120 mil no celular (passo x1,3).
const PARTS = [
  ['pelve', pelvisRest, pelvisAll, [-6.5, -8.4, -8.9], [8.8, 13.8, 5.6], 0.175, 'p'],
  ['acetabulo', acetPart, pelvisAll, [-4.225, -4.2, -4.525], [4.6, 4.6, 4.4], 0.175, 'p'],   // mesma grade da pelve: a emenda não serrilha
  ['cartilagem', acetCart, acetCart, [-3.0, -3.0, -3.0], [3.0, 3.0, 3.0], 0.14, 'p'],
  ['labio', labrum, labrum, [-3.3, -3.3, -3.3], [3.3, 3.3, 3.3], 0.1, 'p'],
  ['femur', femurBone, femurBone, [-7.1, -14.6, -3.9], [2.6, 2.7, 2.7], 0.15, 'f'],
  ['cartilagem', headCart, headCart, [-2.6, -2.6, -2.6], [2.6, 2.6, 2.6], 0.17, 'f'],
  ['bursa', bursa, bursa, [-7.4, -4.7, -3.0], [-5.0, 0.1, 0.8], 0.09, 'f'],
  ['capsula', capsulaSdf, capsulaSdf, [-5.4, -6.3, -3.6], [3.5, 3.6, 3.7], 0.1, 'p', capsWeight],
  ['gluteo-medio', glutSdf, glutSdf, () => mus().GLUT.lo, () => mus().GLUT.hi, 0.21, 'p', glutWeight],
  ['iliopsoas', ilioSdf, ilioSdf, () => mus().ILIO.lo, () => mus().ILIO.hi, 0.235, 'p', ilioWeight],
];
const THIN = new Set(['cartilagem', 'labio', 'bursa', 'capsula']);
const STRIA = { 'gluteo-medio': () => mus().GLUT, iliopsoas: () => mus().ILIO };   // estrias das fibras (no atributo de oclusão)
function buildPart(i, fine) {
  const [k, sdf, shade, lo0, hi0, h, frame, weight] = PARTS[i];
  const lo = typeof lo0 === 'function' ? lo0() : lo0, hi = typeof hi0 === 'function' ? hi0() : hi0;
  // peças finas (cartilagens, lábio, bursa, cápsula) engrossam pouco a grade no celular: com o passo x1,3 abriam furos
  const { P, N, idx } = surfaceNets(sdf, lo, hi, h * (THIN.has(k) ? min(fine, 1.12) : fine), shade);
  const whole = k === 'pelve' || k === 'acetabulo' ? pelvisAll : sdf;
  const r = { i, k, frame, P, N, T: thickness(P, N, whole), O: occlusion(P, N, whole), idx };
  const st = STRIA[k];
  if (st) { const M = st(); for (let v = 0; v < r.O.length; v++) r.O[v] = min(1, r.O[v] + M.stria(P[v * 3], P[v * 3 + 1], P[v * 3 + 2])); }
  if (weight) {
    const n = P.length / 3; let W = new Float32Array(n); for (let v = 0; v < n; v++) W[v] = weight(P[v * 3], P[v * 3 + 1], P[v * 3 + 2]);
    // alisa o peso pela vizinhança da malha: sem degraus entre fibras quando o fêmur gira muito (pele contínua)
    const S = new Float32Array(n), C = new Float32Array(n);
    for (let it = 0; it < 8; it++) {
      S.fill(0); C.fill(0);
      for (let t = 0; t < idx.length; t += 3) { const a = idx[t], b = idx[t + 1], c = idx[t + 2]; S[a] += W[b] + W[c]; S[b] += W[a] + W[c]; S[c] += W[a] + W[b]; C[a] += 2; C[b] += 2; C[c] += 2; }
      const Wn = new Float32Array(n); for (let v = 0; v < n; v++) Wn[v] = C[v] ? W[v] * 0.4 + 0.6 * S[v] / C[v] : W[v]; W = Wn;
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
    for (let i = 0; i < PARTS.length; i++) {
      const r = buildPart(i, fine);
      self.postMessage(r, [r.P.buffer, r.N.buffer, r.T.buffer, r.O.buffer, r.idx.buffer, ...(r.W ? [r.W.buffer] : [])]);
    }
    self.postMessage({ done: true, reg: mus().REG });
  };
}

/* ---------- Estruturas: vista da câmera e âncora do rótulo ---------- */
// view: [azimute (graus, de +Z para +X), polar (graus a partir de +Y), distância relativa]
const LAB_ANCHOR = mul3(rimPt([-0.4, 0.9, 1.0], 0.62), 0.93);
const STRUCTS = {
  pelve: { view: [-28, 78, 1], anchor: ['p', ...add3(onSurf(pelvisAll, add3(lerp3(LM.TUB, W_CEN, 0.42), WN, 1.5), 14), WN, 0.12)] },
  acetabulo: { view: [-70, 104, 0.9], anchor: ['p', -2.55, 1.15, 0.85] },
  cabeca: { view: [-42, 78, 0.92], anchor: ['f', -0.9, 1.55, 1.45] },
  colo: { view: [-18, 92, 0.92], anchor: ['f', -2.55, -2.35, 0.75] },
  'trocanter-maior': { view: [-82, 84, 0.92], anchor: ['f', -6.15, -1.6, -0.6] },
  'trocanter-menor': { view: [150, 96, 0.92], anchor: ['f', -2.0, -6.3, -2.2] },
  cartilagem: { view: [-58, 66, 0.92], anchor: ['f', -0.35, 2.42, 0.55] },
  labio: { view: [-68, 106, 0.86], anchor: ['p', ...LAB_ANCHOR] },
  capsula: { view: [-14, 88, 0.92], anchor: ['f', ...add3(Y_FORK, Y_FORK, 0.04)] },
  bursa: { view: [-96, 88, 0.92], anchor: ['f', -7.15, -2.6, -0.85] },
  'gluteo-medio': { view: [-104, 80, 0.95], anchor: ['f', -6.1, -1.5, -1.2] },   // trocadas pelo meio do tendão quando o Worker responde (setMuscleReg)
  iliopsoas: { view: [30, 92, 1.12], anchor: ['f', -1.6, -3.2, 1.4] },   // mais longe: o ventre (que some em degradê) cabe abaixo da barra de vistas
};
const VIEWS = { front: [0, 84], side: [-90, 86], back: [180, 84], home: [-12, 76] };   // home: 3/4 anterior quase de frente (asa larga, cabeça no acetábulo à vista)
// Regiões do fêmur (uma malha só): cápsula [a, b, raio] no referencial do fêmur; ex = raio da cabeça a excluir.
const REGIONS = {
  'trocanter-menor': { a: [-2.2, -6.15, -1.7], b: [-2.2, -6.15, -1.7], r: 1.15, ex: 0 },
  'trocanter-maior': { a: [-5.0, -0.6, -1.6], b: [-5.1, -3.5, -1.2], r: 1.7, ex: 0 },
  cabeca: { a: [0, 0, 0], b: [0, 0, 0], r: 2.6, ex: 0 },
  colo: { a: mul3(NECK, 2.3), b: mul3(NECK, 4.25), r: 1.75, ex: 2.45 },
};
const FEMUR_REG = Object.keys(REGIONS);
const matKeyOf = (k) => (FEMUR_REG.includes(k) ? 'femur' : k);
const baseOf = (k) => k;   // malha -> estrutura da lista
// malha k pertence à estrutura escolhida s? (a pelve inclui o acetábulo, que é outra malha da mesma peça)
const inSel = (k, s) => !!s && (baseOf(k) === matKeyOf(s) || (s === 'pelve' && k === 'acetabulo'));
// Músculos: ao escolher, acende com força só o terço tendíneo (o nome na lista é "Tendão do ..."); o ventre fica na pedra.
const tendonRegion = (M, u0, extra = 0) => {
  const f = M.fibers, mid = f[f.length >> 1].pts, at = (u) => mid[Math.round(u * (mid.length - 1))];
  let r = 0; for (const fb of f) { const p = fb.pts[Math.round(u0 * (fb.pts.length - 1))]; r = max(r, len3(p[0] - at(u0)[0], p[1] - at(u0)[1], p[2] - at(u0)[2]) + fb.R[Math.round(u0 * (fb.pts.length - 1))] + 0.3); }
  return { a: at(u0), b: at(1), r: max(0.9, r) + extra };
};
let MUSCLE_REG = {};
// o pino e o rótulo apontam para o tendão (o nome na lista é 'Tendão do ...'), que acompanha o fêmur
const setMuscleReg = (reg) => { MUSCLE_REG = reg || {}; for (const [k, g] of Object.entries(MUSCLE_REG)) STRUCTS[k].anchor = ['f', ...lerp3(g.a, g.b, 0.5)]; };
function regionOf(x, y, z) {
  for (const [k, g] of Object.entries(REGIONS)) {
    if (g.ex && len3(x, y, z) < g.ex) continue;
    if (capsule(x, y, z, ...g.a, ...g.b, g.r, g.r) < 0) return k;
  }
  return null;
}

// Feixes dinâmicos (tubos refeitos a cada pose): não há mais no quadril; cápsula e músculos são malhas com pele.
const BANDS = {};

/* ---------- Material de ônix: faixas com profundidade, luz que atravessa (clara nas bordas finas, cor de mel no miolo),
   reflexo polido pequeno. Sem verniz (clearcoat) nem iridescência: é o que dava cara de resina. ---------- */
const NOISE = /* glsl */`
varying vec3 vObj; varying vec3 vNObj; varying vec3 vVdObj; varying float vThick; varying float vWy; varying float vOcc;
uniform float uLig, uSel, uHover, uGhost, uGhostEdge, uVeinAmt, uCutPos, uScale, uSeed, uGlowAmt, uThick0, uDiff, uTau0, uDensK, uVeinW, uCloud, uRimK;
uniform vec3 uCutAxis, uBandDir, uAxis, uGlow, uMint, uCream, uHoney, uAmber, uSigma, uRimC, uBrass;
uniform vec3 uRegA, uRegB, uHovA, uHovB; uniform float uRegR, uRegX, uRegOn, uHovR, uHovX, uHovOn;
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
    uCutPos: { value: o.cutPos ?? 999 }, uCutAxis: { value: new THREE.Vector3(...(o.cutAxis || [0, 1, 0])) }, uScale: { value: o.scale ?? 0.5 }, uSeed: { value: o.seed ?? 0 },
    uBandDir: { value: new THREE.Vector3(...nrm3(o.bandDir || [1, 0, 0.42])) }, uThick0: { value: o.thick0 ?? 0.8 }, uDiff: { value: o.diff ?? 0.46 }, uTau0: { value: o.tau0 ?? 0.2 }, uDensK: { value: o.densK ?? 0.6 }, uVeinW: { value: o.veinW ?? 0.02 }, uCloud: { value: o.cloud ?? 0.28 },
    uGlow: { value: C(o.glow || '#FFE2B8').multiplyScalar(o.glowK ?? 1.45) }, uMint: { value: C('#8db4d6') },
    uCream: { value: C(o.cream || '#FBF7EE') }, uHoney: { value: C(o.honey || '#EADBBF') }, uAmber: { value: C(o.amber || '#C09A62') },
    uSigma: { value: new THREE.Vector3(...(o.sigma || [0.06, 0.12, 0.26])) },
    uAxis: { value: new THREE.Vector3(...nrm3(o.axis || [0, 1, 0])) }, uRimK: { value: o.rimK ?? (o.lig ? 0.22 : 0.75) }, uRimC: { value: C('#dbe7f1') }, uBrass: { value: C('#b7bfc4') },
    uRegA: { value: new THREE.Vector3() }, uRegB: { value: new THREE.Vector3() }, uRegR: { value: 1 }, uRegX: { value: 0 }, uRegOn: { value: 0 },
    uHovA: { value: new THREE.Vector3() }, uHovB: { value: new THREE.Vector3() }, uHovR: { value: 1 }, uHovX: { value: 0 }, uHovOn: { value: 0 },
  };
  m.userData.u = u;
  m.userData.alpha = o.alpha ?? 1;   // peças que ficam um pouco translúcidas mesmo em foco (as fibras da cápsula)
  m.customProgramCacheKey = () => 'pastore-onyx-hip-3';
  m.userData.cut = (o.cutPos ?? 999) < 900;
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
        float kSelM = uSel * kregion(vObj, uRegA, uRegB, uRegR, uRegX, uRegOn);
        float kHovM = uHover * kregion(vObj, uHovA, uHovB, uHovR, uHovX, uHovOn);
        float kAo = 1.0 - 0.62 * vOcc;
        float kCore = smoothstep(1.4, 4.0, kTh) * (1.0 - uLig);   // miolo espesso um pouco mais escuro (profundidade)
        float kNv = clamp(abs(dot(kNo, kV)), 0.0, 1.0);
        diffuseColor.rgb = mix(kStone * uDiff * 0.6 * kAo * (1.0 - 0.3 * kCore * kNv), uMint * 0.85, kSelM * 0.75);`)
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
        totalEmissiveRadiance += uMint * (kSelM * (0.22 + 0.9 * kFres) + kHovM * (0.06 + 0.55 * kFres));
        totalEmissiveRadiance = mix(totalEmissiveRadiance, vec3(0.78, 0.86, 0.95) * (0.08 + 0.9 * kFres), uGhost * 0.85);
        diffuseColor.a *= mix(1.0, 0.03 + uGhostEdge * kFres * kFres, uGhost);
        if (uCutPos < 900.0) {
          // Corte de prancha (diáfise, ramos do púbis, ventre do iliopsoas): degradê curto e limpo e um filete fino de
          // titânio no plano de corte, no lugar do pontilhado.
          float kCd = uCutPos - dot(vObj, uCutAxis);
          if (kCd < -0.06) discard;                                 // feixes passam do plano: o corte os apara
          float kFw = max(fwidth(kCd), 1e-4);
          float kIgn = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
          float kCap = step(0.92, dot(kNo, uCutAxis)) * step(kCd, 0.06);
          float kA = mix(0.62, 1.0, smoothstep(0.0, 1.1, kCd)) + (kIgn - 0.5) * 0.03;
          float kLine = (1.0 - smoothstep(0.7, 1.7, kCd / kFw)) * (1.0 - kCap);
          totalEmissiveRadiance = mix(totalEmissiveRadiance, uBrass * 1.25, max(kLine, kCap * 0.35) * (1.0 - uGhost));
          diffuseColor.a *= mix(mix(kA, 0.55, kCap), 1.0, kLine);
        }`);
  };
  return m;
}

/* ---------- Utilidades ---------- */
const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const nextFrame = () => new Promise((r) => requestAnimationFrame(() => r()));
const FLEX_MAX = 110, ROT_MIN = -40, ROT_MAX = 30;
const phaseText = (d) => (d === 0 ? 'Quadril estendido, em pé' : d <= 35 ? 'Leve flexão, como ao caminhar' : d <= 95 ? 'Flexão, como ao sentar' : 'Flexão profunda, como ao calçar o sapato');
const rotText = (r) => (r === 0 ? 'Rotação neutra' : r > 0 ? `${r}° de rotação interna` : `${-r}° de rotação externa`);

// O grão da página (body::after, fixo por cima de tudo) abre um furo no visor do 3D: sobre a pedra clara ele virava
// areia e a pedra lia como sabão. O furo fica 12 px para dentro (na margem escura), então o atraso de um quadro na
// rolagem não aparece. As variáveis não são herdadas (@property no CSS do módulo): mudar não recalcula a página.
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

// Aquece os programas do PMREM (desfoque, painéis e caixa de fundo) com compileAsync antes do fromScene. Sem isso o
// fromScene compila tudo na hora e espera a placa (GetProgramiv): uma tarefa de 120 a 150 ms no Direct3D, no meio da
// rolagem. Usa campos internos do PMREMGenerator do three r170; se mudarem, cai no caminho normal.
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
  renderer.setRenderTarget(pmrem._pingPongRenderTarget || rt || null);   // mesma chave de programa do fromScene (sem tone mapping)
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
  const radios = $$('input[name="hip-structure"]');
  const panels = $$('[data-h-panel]');
  const clearBtn = $('[data-h-clear]');
  const viewport = $('[data-h-viewport]');
  const drawer = $('[data-h-drawer]');
  if (drawer && matchMedia('(max-width: 699px)').matches) drawer.open = false;
  const status = $('[data-h-status]');
  // Site enxuto (17/12/2026): no celular o goniômetro fica recolhido atrás de "Medir o movimento".
  const gTgl = $('[data-h-gonio-tgl]');
  gTgl?.addEventListener('click', () => { const on = !el.classList.contains('is-gonio'); el.classList.toggle('is-gonio', on); gTgl.setAttribute('aria-expanded', String(on)); });
  // Pacote 6 (03/12/2026): "Comece pelo que você sente". Cada sintoma escolhe a estrutura da lista; depois da escolha,
  // a ficha vem para a tela só quando está fora dela (como block: 'nearest', descontando o cabeçalho).
  const sints = $$('[data-h-sint]');
  const safeTop = () => {
    let t = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--header-h')) || 76;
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
    panels.forEach((p) => p.classList.toggle('is-active', p.dataset.hPanel === (key || 'intro')));
    if (clearBtn) clearBtn.hidden = !key;
    el.dataset.hSelected = key || '';
    sints.forEach((b) => b.setAttribute('aria-pressed', String(!!key && b.dataset.hSint === key)));
    if (fromList && key && !matchMedia('(max-width: 699px)').matches) revealPanel(panels.find((x) => x.dataset.hPanel === key));
    const name = key && radios.find((r) => r.value === key)?.closest('label')?.querySelector('.hip3d__name')?.firstChild?.textContent.trim();
    announce.textContent = name ? `${name}: detalhes logo abaixo da lista` : '';
    if (fromList && key && matchMedia('(max-width: 699px)').matches) {
      if (el.dataset.hMode === '3d' && viewport) {
        const head = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--header-h')) || 76;
        requestAnimationFrame(() => { const top = viewport.getBoundingClientRect().top + scrollY - head - 12; if (abs(top - scrollY) > 40) scrollTo({ top, behavior: reduce ? 'auto' : 'smooth' }); el.__hChip?.(key); });
      } else {
        const panel = panels.find((p) => p.dataset.hPanel === key);
        revealPanel(panel);
      }
    }
  };
  // Toque no próprio modelo (el.__hCanvasPick): não rola até a ficha; quem tocou fica vendo a estrutura acender e a câmera
  // ir até ela, e o chip 'Ver ficha' (criado no build) leva à ficha. A rolagem automática fica só para a escolha pela lista.
  radios.forEach((r) => r.addEventListener('change', () => { if (r.checked) { const fromModel = !!el.__hCanvasPick; showPanel(r.value, !fromModel && !el.__hSintPick); api?.select(r.value); } }));
  const clear = () => { radios.forEach((r) => { r.checked = false; }); showPanel(null); el.__hChip?.(null); api?.select(null); };
  clearBtn?.addEventListener('click', () => { clear(); radios[0]?.focus(); });
  showPanel(radios.find((r) => r.checked)?.value);
  sints.forEach((b) => b.addEventListener('click', () => {
    const r = radios.find((x) => x.value === b.dataset.hSint);
    if (!r) return;
    if (!r.checked) { el.__hSintPick = true; try { r.checked = true; r.dispatchEvent(new Event('change', { bubbles: true })); } finally { el.__hSintPick = false; } }
    el.__hChip?.(null);
    revealPanel(panels.find((x) => x.dataset.hPanel === r.value));
  }));

  if (!hasWebGL2()) { el.dataset.hMode = 'static'; return; }

  const start = async (pedido = false) => {
    el.dataset.hMode = 'loading';
    if (status) status.textContent = 'Montando o modelo 3D';
    try {
      api = await build(el, { reduce, status, pedido });
      const show = async () => {
        const cur0 = radios.find((r) => r.checked)?.value;
        if (cur0) api.select(cur0, { instant: true });   // a câmera já no enquadramento final antes de o canvas aparecer
        await nextFrame(); await nextFrame();
        el.dataset.hMode = '3d';
        el.hip3d = { ...api, select: (k, o) => {
          const r = radios.find((x) => x.value === k);
          radios.forEach((x) => { x.checked = x === r; });
          showPanel(r ? k : null);
          api.select(r ? k : null, o);
        } };
        if (status) status.textContent = '';
      };
      // 3D leve: a sonda achou a placa lenta demais (< 15 fps). O modelo fica pronto atrás da gravura e só aparece pelo "Ver em 3D".
      if (api.nivel === 'gravura') {
        const b = api; api = null; el.dataset.hMode = 'static'; if (status) status.textContent = '';
        el.hip3d = { ...el.hip3d, nivel: b.nivel, sondaFps: b.sondaFps, _three: b._three };   // testes: o nível e a medida da sonda
        if (P.oferecer3d?.(el, $('[data-h-open]'), () => { api = b; return show().then(() => { viewport?.focus({ preventScroll: true }); return true; }).catch((err) => { el.dataset.hMode = 'static'; console.warn('[hip3d] ficou a gravura estática:', err); return false; }); })) return;
        api = b;
      }
      await show();
      return true;
    } catch (err) {
      el.dataset.hMode = 'static';
      if (status) status.textContent = '';
      console.warn('[hip3d] ficou a gravura estática:', err);
      return false;
    }
  };

  // 3D leve (docs/site-enxuto.md): WebGL sem placa de vídeo (renderização por software). O three.js nem baixa; fica a
  // gravura com "Ver em 3D", e o 3D só monta se a pessoa pedir (já na densidade 1).
  if (!reduce && typeof P.gpuLenta === 'function' && P.gpuLenta() && P.oferecer3d(el, $('[data-h-open]'), async () => { const ok = await start(true); if (ok) viewport?.focus({ preventScroll: true }); return ok; })) {
    el.hip3d = { start };
    return;
  }
  if (reduce) {
    const open = $('[data-h-open]');
    if (open) {
      open.hidden = false;
      open.addEventListener('click', async () => { open.hidden = true; await start(true); viewport?.focus({ preventScroll: true }); }, { once: true });
    }
    el.hip3d = { start };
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
      setMuscleReg(mus().REG);
      resolve();
    };
    let w;
    try { w = new Worker(import.meta.url, { type: 'module' }); } catch { local(0); return; }
    const timer = setTimeout(() => { w.terminate(); local(got); }, 20000);
    w.onmessage = (e) => {
      if (fellBack) return;
      if (e.data.done) { clearTimeout(timer); w.terminate(); setMuscleReg(e.data.reg); resolve(); return; }
      got++; onPart(e.data);
    };
    w.onerror = (e) => { e.preventDefault?.(); clearTimeout(timer); w.terminate(); local(got); };
    w.postMessage({ fine });
  });
}

async function build(el, { reduce, status, pedido = false }) {
  const coarse = matchMedia('(pointer: coarse)').matches;
  const fine = coarse || innerWidth < 700 ? 1.3 : 1;
  // As malhas começam no Worker enquanto o three.js chega.
  const parts = [];
  // Frequência da tela (mediana do intervalo entre quadros), para a resolução adaptativa mirar 120 Hz onde houver.
  let hz = 60;
  (async () => { const t = []; let l = await new Promise(requestAnimationFrame); for (let i = 0; i < 24; i++) { const n = await new Promise(requestAnimationFrame); t.push(n - l); l = n; } t.sort((a, b) => a - b); hz = clamp(1000 / t[t.length >> 1], 30, 240); })();
  const t0 = performance.now();
  const meshP = meshesFrom(fine, (r) => parts.push(r));
  // O three.js (168 KB) só baixa depois do load: na carga inicial fica só a gravura, que serve de pôster.
  if (document.readyState !== 'complete') await new Promise((r) => addEventListener('load', r, { once: true }));
  // Na abertura da página, o three.js e a montagem (compilar shaders, criar malhas) esperam a primeira interação, ou 6 s
  // de página quieta: a gravura é o pôster e a página fica livre no carregamento. Quem já clicou (vitrine, botão) não espera.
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
  const viewport = $('[data-h-viewport]');
  const overlay = $('[data-h-overlay]');
  const debug = /[?&]debug\b/.test(location.search);
  const radios = $$('input[name="hip-structure"]');
  const NAMES = Object.fromEntries(radios.map((r, i) => [r.value, { n: i + 1, name: r.closest('label').querySelector('.hip3d__name').childNodes[0].textContent.trim() }]));

  /* Renderizador */
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
  const maxDpr = coarse ? 1.5 : 1.25;   // desktop com tela 2x: 1,25 segura 120 fps numa GPU integrada (o material de ônix pesa por pixel)
  let dpr = Math.min(window.devicePixelRatio || 1, maxDpr);
  renderer.setPixelRatio(dpr);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.0;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.setClearColor(0x000000, 0);
  const canvas = renderer.domElement;
  canvas.className = 'hip3d__canvas';
  canvas.setAttribute('aria-hidden', 'true');

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(28, 1, 1, 260);

  // Ambiente escuro com poucas fontes pequenas e fortes: o reflexo na pedra polida fica nítido e pequeno.
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envScene = new THREE.Scene();
  envScene.background = new THREE.Color('#0b1b2a');
  const panel = (w, h, rgb, p, look = [0, 0, 0]) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(...rgb), side: THREE.DoubleSide }));
    m.position.set(...p); m.lookAt(...look); envScene.add(m);
  };
  panel(5, 0.9, [9, 7.4, 5.2], [3, 9, 7]);         // painel de luz fria, em cima
  panel(0.6, 6, [3.2, 2.6, 1.8], [-8, 2, 5]);       // fresta lateral
  panel(10, 1.2, [1.6, 1.0, 0.5], [0, -8, 3]);      // brilho do balcão, embaixo
  panel(0.5, 4, [0.4, 1.3, 0.95], [8, 1, -6]);      // filete azul
  try { await warmPmrem(THREE, renderer, pmrem, envScene); } catch { /* compila no fromScene */ }
  const env = pmrem.fromScene(envScene, 0.02).texture;
  scene.environment = env;
  envScene.traverse((o) => { o.geometry?.dispose(); o.material?.dispose(); });
  pmrem.dispose();

  scene.add(new THREE.HemisphereLight(0xf1f4f7, 0x0b1b2a, 0.14));
  const key = new THREE.DirectionalLight(0xf1f4f7, 2.1); key.position.set(12, 9, 6); scene.add(key);
  const rim = new THREE.DirectionalLight(0x9aa6ae, 1.5); rim.position.set(-10, 5, -10); scene.add(rim);
  const rim2 = new THREE.DirectionalLight(0x8db4d6, 0.35); rim2.position.set(10, 2, -8); scene.add(rim2);
  const bounce = new THREE.DirectionalLight(0xc9dbea, 0.55); bounce.position.set(0, -9, 6); scene.add(bounce);

  /* Hierarquia: rig (pelve) > fêmur (gira em torno do centro da cabeça) */
  const rig = new THREE.Group(); scene.add(rig);
  const femurG = new THREE.Group(); rig.add(femurG);
  const bandG = new THREE.Group(); rig.add(bandG);

  /* Materiais */
  // sementes escolhidas para a pose de capa: sem faixa escura larga na asa do ílio nem no colo (rodada 2 da anatomia)
  const BONE = { veinAmt: 1, roughness: 0.08, env: 0.7, cream: '#FBF8F1', honey: '#E8CB98', amber: '#B98C55', glow: '#FFEBD0' };
  const mats = {
    pelve: onyxMaterial(THREE, { ...BONE, seed: 6.6, axis: WU, bandDir: WV }),
    acetabulo: onyxMaterial(THREE, { ...BONE, seed: 6.6, axis: WU, bandDir: WV }),
    femur: onyxMaterial(THREE, { ...BONE, cutAxis: [0, -1, 0], cutPos: FEMUR_CUT, seed: 6.6, axis: [0.11, -0.99, 0.054], bandDir: [0.9, 0.1, 0.42] }),
    cartilagem: onyxMaterial(THREE, { ghostEdge: 0.25, cream: '#F8F4EA', honey: '#EAE0C9', amber: '#D2C09A', sigma: [0.09, 0.15, 0.3], glow: '#FFF3E0', glowK: 1.15, veinAmt: 0.35, roughness: 0.1, scale: 0.9, diff: 0.7 }),
    labio: onyxMaterial(THREE, { cream: '#F4EBDA', honey: '#E2CDA5', amber: '#B98F58', sigma: [0.08, 0.17, 0.36], glow: '#FFD49A', glowK: 1.05, veinAmt: 0.7, scale: 1.2, roughness: 0.22, sheen: 0.4, thick0: 0.5 }),
    bursa: onyxMaterial(THREE, { alpha: 0.62, ghostEdge: 0.35, cream: '#FFF7E8', honey: '#F0E2C6', amber: '#D2B486', sigma: [0.08, 0.16, 0.36], glow: '#FFEBCB', glowK: 1.35, veinAmt: 0.35, scale: 1.6, roughness: 0.08, diff: 0.55, env: 0.8 }),
  };
  const LIG = { lig: true, ghostEdge: 0.12, cream: '#F4F0E7', honey: '#E4DAC6', amber: '#BFA780', sigma: [0.08, 0.14, 0.28], glow: '#FFF0D8', glowK: 1.0, glowAmt: 0.55, veinAmt: 0.45, scale: 0.5, roughness: 0.38, sheen: 0.8, thick0: 0.3, diff: 0.66, bandDir: [1, 0, 0.3] };
  // cápsula: a mesma pedra dos ossos, mais leitosa e translúcida em repouso (antes era o marfim cinzento dos feixes)
  mats.capsula = onyxMaterial(THREE, { ...BONE, seed: 2.2, alpha: 0.4, veinAmt: 0.35, scale: 0.8, ghostEdge: 0.3 });
  // músculos: o mesmo ônix leitoso e translúcido (antes um marfim opaco cor de massa); as bandas correm ao longo das
  // fibras (eixo e direção das bandas transversais ao leque) e as estrias vêm da oclusão da malha
  const MUS = { ...BONE, alpha: 0.8, veinAmt: 0.4, scale: 0.85, roughness: 0.14, honey: '#EEDDBC', amber: '#C9A77A', cloud: 0.36 };
  mats['gluteo-medio'] = onyxMaterial(THREE, { ...MUS, seed: 3.3, axis: WU, bandDir: WN });
  mats.iliopsoas = onyxMaterial(THREE, { ...MUS, seed: 8.4, axis: [1, 0, 0.2], bandDir: [0, 0, 1], cutAxis: [0.55, 0.83, 0], cutPos: 11.2 });
  mats.capsula.userData.selAlpha = 0.82;   // escolhida, a cápsula continua um pouco translúcida (lê como membrana)
  // Pontas sem tampa: a diáfise do fêmur e o ventre do psoas somem num degradê longo até o plano (antes, uma tampa
  // cinza chapada aparecia na vista do impacto). Só troca o trecho do corte no shader destes dois materiais.
  for (const k of ['femur', 'iliopsoas']) {
    const m = mats[k], ob = m.onBeforeCompile;
    m.customProgramCacheKey = () => 'pastore-onyx-hip-3-fade';
    m.onBeforeCompile = (s, r) => {
      ob(s, r);
      s.fragmentShader = s.fragmentShader.replace(/float kCap = [\s\S]*?diffuseColor\.a \*= mix\(mix\(kA, 0\.55, kCap\), 1\.0, kLine\);/,
        'diffuseColor.a *= smoothstep(0.0, 2.6, kCd) * (0.97 + (kIgn - 0.5) * 0.06);');
    };
  }

  /* Raio X: só a borda acesa, para as peças fora de foco */
  const ghostMats = {};
  for (const [k, m] of Object.entries(mats)) {
    const edge = ['pelve', 'acetabulo', 'femur'].includes(k) ? 0.55 : k === 'cartilagem' ? 0.3 : 0.32;
    const uu = m.userData.u;
    ghostMats[k] = new THREE.ShaderMaterial({
      uniforms: { uAmt: { value: 0 }, uHov: { value: 0 }, uEdge: { value: edge }, uCol: { value: new THREE.Color('#dbe7f1') }, uMint: { value: new THREE.Color('#8db4d6') }, uCutPos: uu.uCutPos, uCutAxis: uu.uCutAxis },
      // com as peças de pele (cápsula e músculos), o raio X também segue o esqueleto na placa de vídeo
      vertexShader: ['#include <common>', '#include <skinning_pars_vertex>', 'varying vec3 vN; varying vec3 vV; varying vec3 vP;', 'void main() {',
        '#include <skinbase_vertex>', '#include <beginnormal_vertex>', '#include <skinnormal_vertex>', '#include <begin_vertex>', '#include <skinning_vertex>',
        '  vec4 mv = modelViewMatrix * vec4(transformed, 1.0); vN = normalize(normalMatrix * objectNormal); vV = -mv.xyz; vP = position; gl_Position = projectionMatrix * mv; }'].join('\n'),
      fragmentShader: ['uniform float uAmt, uHov, uEdge, uCutPos; uniform vec3 uCol, uMint, uCutAxis; varying vec3 vN; varying vec3 vV; varying vec3 vP;',
        'void main() { float f = 1.0 - abs(dot(normalize(vN), normalize(vV))); f *= f;',
        '  float e = smoothstep(0.0, 1.0, clamp((uCutPos - dot(vP, uCutAxis)) / 2.6, 0.0, 1.0));',
        '  vec3 c = mix(uCol, uMint, uHov) * (0.22 + 0.95 * f); gl_FragColor = vec4(c, (0.025 + uEdge * f + uHov * 0.15) * uAmt * e);',
        '#include <tonemapping_fragment>', '#include <colorspace_fragment>', '}'].join('\n'),
      transparent: true, depthWrite: false,
    });
  }
  const addGhost = (m, k) => {
    const g = m.isSkinnedMesh ? new THREE.SkinnedMesh(m.geometry, ghostMats[k]) : new THREE.Mesh(m.geometry, ghostMats[k]);
    g.renderOrder = 3; g.raycast = () => {}; g.frustumCulled = m.frustumCulled; m.add(g);
    if (m.isSkinnedMesh) g.bind(skeleton, m.bindMatrix);
  };
  /* Pele na placa de vídeo: cápsula e músculos acompanham o fêmur por um esqueleto de 4 ossos no centro da cabeça
     (0, 1/3, 2/3 e toda a rotação do fêmur); cada vértice mistura os dois vizinhos pelo seu peso (0 na pelve, 1 no
     fêmur). Antes a pele era refeita na CPU a cada quadro e reenviada (perdia quadros ao dobrar e girar). */
  const BONES_N = 4, skBones = Array.from({ length: BONES_N }, () => new THREE.Bone());
  skBones.forEach((b) => rig.add(b));
  const skeleton = new THREE.Skeleton(skBones);

  /* Malhas (do Worker) */
  const meshes = [];
  if (status) status.textContent = 'Montando o modelo 3D';
  await meshP;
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
      rig.add(m); rig.updateMatrixWorld(true); m.bind(skeleton); m.userData.skin = true;
    } else { m = new THREE.Mesh(g, mats[r.k]); (r.frame === 'f' ? femurG : rig).add(m); }
    m.userData.key = baseOf(r.k);
    addGhost(m, r.k);
    meshes.push(m);
  }
  const qI = new THREE.Quaternion();
  const skinMeshes = () => { skBones.forEach((b, i) => b.quaternion.slerpQuaternions(qI, femurG.quaternion, i / (BONES_N - 1))); };
  const femurMesh = meshes.find((m) => m.userData.key === 'femur');
  const muscleRegions = () => {
    for (const [k, g] of Object.entries(MUSCLE_REG)) {
      const u = mats[k].userData.u;
      u.uRegOn.value = selected === k ? 1 : 0;   // realce só no tendão; o ventre fica na pedra
      if (selected !== k) continue;
      u.uRegA.value.set(...g.a); u.uRegB.value.set(...g.b); u.uRegR.value = g.r; u.uRegX.value = 0;   // o shader usa a posição de repouso (antes da pele)
    }
  };
  const buildMs = performance.now() - t0;

  /* Feixes: cada ligamento ou tendão é um tubo liso (achatado com chanfro, ou redondo no cordão), com estrias leves
     na normal e pontas arredondadas e fechadas (sem as fibras soltas que serrilhavam as pontas). */
  const S = 40, RB = 20, R = RB;
  const bands = {};
  for (const [name, def] of Object.entries(BANDS)) {
    const R = def.fibers ? 32 : RB, vCount = S * R + 2;   // lâminas de músculo: anel de 32 (16 fibras)
    const g = new THREE.BufferGeometry();
    const dyn = (n) => new THREE.BufferAttribute(new Float32Array(vCount * n), n).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('position', dyn(3)); g.setAttribute('normal', dyn(3)); g.setAttribute('aThick', dyn(1));
    g.setAttribute('aOcc', new THREE.BufferAttribute(new Float32Array(vCount), 1));
    const idx = [];
    for (let i = 0; i < S - 1; i++) for (let r = 0; r < R; r++) {
      const a = i * R + r, b = i * R + ((r + 1) % R), c = a + R, d = b + R;
      idx.push(a, b, c, b, d, c);
    }
    for (let r = 0; r < R; r++) { const n = (r + 1) % R; idx.push(S * R, n, r, S * R + 1, (S - 1) * R + r, (S - 1) * R + n); }
    g.setIndex(idx);
    const m = new THREE.Mesh(g, mats[def.key]);
    m.userData.key = def.key;
    m.frustumCulled = false;
    addGhost(m, def.key);
    bandG.add(m); meshes.push(m);
    bands[name] = { def, g, m, center: new THREE.Vector3(), total: idx.length };
  }

  let flexDeg = 0, rotDeg = 0;
  const femM = new THREE.Matrix4(), invF = new THREE.Matrix4();
  const tmpV = new THREE.Vector3(), q = new THREE.Vector3();
  const toRig = (spec) => { tmpV.set(spec[1], spec[2], spec[3]); if (spec[0] === 'f') tmpV.applyMatrix4(femM); return [tmpV.x, tmpV.y, tmpV.z]; };
  // Distância às superfícies no referencial da pelve (para afastar as fibras dos ossos, da cartilagem e do lábio).
  const boneDist = (x, y, z) => {
    let d = pelvisAll(x, y, z);
    if (len3(x, y, z) < 4.5) d = min(d, labrum(x, y, z));
    q.set(x, y, z).applyMatrix4(invF);
    d = min(d, femurRaw(q.x, q.y, q.z), len3(q.x, q.y, q.z) - R_HEAD - CART_H);
    if (bandCtx?.caps) d = min(d, len3(x, y, z) - CAPS_R - 0.14, femurNeck(q.x, q.y, q.z) - 0.66);   // passa à frente da cápsula
    return d;
  };
  const gradB = (x, y, z, o) => {
    const e = 0.05, a = boneDist(x + e, y - e, z - e), b = boneDist(x - e, y - e, z + e), c = boneDist(x - e, y + e, z - e), d = boneDist(x + e, y + e, z + e);
    o[0] = a - b - c + d; o[1] = -a - b + c + d; o[2] = -a + b - c + d;
    const l = len3(o[0], o[1], o[2]) || 1; o[0] /= l; o[1] /= l; o[2] /= l;
  };
  const crPoint = (p0, p1, p2, p3, t) => { const t2 = t * t, t3 = t2 * t; return p1.map((_, i) => 0.5 * ((2 * p1[i]) + (-p0[i] + p2[i]) * t + (2 * p0[i] - 5 * p1[i] + 4 * p2[i] - p3[i]) * t2 + (-p0[i] + 3 * p1[i] - 3 * p2[i] + p3[i]) * t3)); };
  const gtmp = [0, 0, 0];
  const nTmp = [0, 0, 0];
  let bandCtx = null;   // feixe em cálculo (boneDist pode ignorar a patela nos tendões que nascem nela)
  const smooth01 = (t) => { t = clamp01(t); return t * t * (3 - 2 * t); };
  // Lâmina de fibras (músculo): NW fibras lado a lado; a seção é o anel de cima (fibras + espessura) e de baixo.
  const RS = 32, NW = RS / 2;
  const polyAt = (L, t) => { const u = t * (L.length - 1), i = min(Math.floor(u), L.length - 2), k = u - i; return L.length === 1 ? L[0] : lerp3(L[i], L[i + 1], k); };
  const updateSheet = (b) => {
    const { def, g } = b;
    bandCtx = def;
    const O = def.fibers.o.map(toRig), I = def.fibers.i.map(toRig), V = def.fibers.v?.map(toRig);
    const thAt = (s, j) => {
      const u = s / (S - 1), a = (2 * j) / (NW - 1) - 1, e = clamp01(min(u, 1 - u) / (def.tip ?? 0.06));
      return (def.th + (def.thEnd - def.th) * smooth01(u)) * (0.16 + 0.84 * sqrt(max(0, 1 - a * a))) * (0.25 + 0.75 * sqrt(1 - (1 - e) * (1 - e)));
    };
    const F = [];
    for (let j = 0; j < NW; j++) {
      const t = j / (NW - 1), o = polyAt(O, t), i = polyAt(I, t);
      const C = V ? [o, polyAt(V, t), i] : [o, lerp3(o, i, 0.5), i];
      const ext = [C[0].map((v, k) => 2 * v - C[1][k]), ...C, C[C.length - 1].map((v, k) => 2 * v - C[C.length - 2][k])];
      const segs = C.length - 1, pts = [];
      for (let s = 0; s < S; s++) { const u = (s / (S - 1)) * segs, ii = min(Math.floor(u), segs - 1); pts.push(crPoint(ext[ii], ext[ii + 1], ext[ii + 2], ext[ii + 3], u - ii)); }
      F.push(pts);
    }
    if (def.bulge) for (let s = 1; s < S - 1; s++) {
      const u = s / (S - 1), k = def.bulge * sin(Math.PI * u) * (1 - 0.5 * u), m = F[NW >> 1][s].slice();
      for (let j = 0; j < NW; j++) for (let c = 0; c < 3; c++) F[j][s][c] += (F[j][s][c] - m[c]) * k;
    }
    const clear = def.clear ?? 0.06;
    for (let it = 0; it < 4; it++) {
      for (let j = 0; j < NW; j++) for (let s = 0; s < S; s++) {
        const p = F[j][s], need = clear + thAt(s, j), d = boneDist(p[0], p[1], p[2]);
        if (d < need) { gradB(p[0], p[1], p[2], gtmp); const m = need - d; p[0] += gtmp[0] * m; p[1] += gtmp[1] * m; p[2] += gtmp[2] * m; }
      }
      if (it === 3) break;
      for (let j = 0; j < NW; j++) for (let s = 1; s < S - 1; s++) for (let c = 0; c < 3; c++) F[j][s][c] = F[j][s][c] * 0.5 + (F[j][s - 1][c] + F[j][s + 1][c]) * 0.25;
      for (let j = 1; j < NW - 1; j++) for (let s = 1; s < S - 1; s++) for (let c = 0; c < 3; c++) F[j][s][c] = F[j][s][c] * 0.6 + (F[j - 1][s][c] + F[j + 1][s][c]) * 0.2;
    }
    const pos = g.attributes.position.array, thk = g.attributes.aThick.array;
    const nrm = [0, 0, 0];
    let ref = null;
    for (let s = 0; s < S; s++) {
      const sa = max(s - 1, 0), sb = min(s + 1, S - 1);
      const jm = NW >> 1, pm = F[jm][s];
      for (let j = 0; j < NW; j++) {
        const ja = max(j - 1, 0), jb = min(j + 1, NW - 1), p = F[j][s];
        const ds = add3(F[j][sb], F[j][sa], -1), dj = add3(F[jb][s], F[ja][s], -1);
        let n = nrm3(cross3(ds, dj));
        if (j === 0) { gradB(pm[0], pm[1], pm[2], nrm); const nm = nrm3(cross3(add3(F[jm][sb], F[jm][sa], -1), add3(F[jm + 1][s], F[jm - 1][s], -1))); ref = dot3(nm, nrm) < 0 ? -1 : 1; }
        n = mul3(n, ref);
        const th = thAt(s, j), top = (s * RS + j) * 3, bot = (s * RS + (RS - 1 - j)) * 3;
        // a lâmina fica do lado de fora: a face de baixo encosta no osso, a de cima leva o ventre
        pos[top] = p[0] + n[0] * th; pos[top + 1] = p[1] + n[1] * th; pos[top + 2] = p[2] + n[2] * th;
        pos[bot] = p[0] - n[0] * th; pos[bot + 1] = p[1] - n[1] * th; pos[bot + 2] = p[2] - n[2] * th;
        thk[s * RS + j] = thk[s * RS + (RS - 1 - j)] = max(0.08, 2 * th);
      }
    }
    for (const [end, s, sg] of [[S * RS, 0, -1], [S * RS + 1, S - 1, 1]]) {
      const c = [0, 0, 0]; for (let r = 0; r < RS; r++) { const o = (s * RS + r) * 3; c[0] += pos[o] / RS; c[1] += pos[o + 1] / RS; c[2] += pos[o + 2] / RS; }
      const p = F[NW >> 1][s], q2 = F[NW >> 1][s - sg] || p, tt = nrm3(add3(p, q2, -1));
      const o = end * 3; pos[o] = c[0] + tt[0] * 0.08; pos[o + 1] = c[1] + tt[1] * 0.08; pos[o + 2] = c[2] + tt[2] * 0.08; thk[end] = 0.1;
    }
    g.attributes.position.needsUpdate = true; g.attributes.aThick.needsUpdate = true;
    g.computeVertexNormals();
    // a ordem dos triângulos do anel pode deixar as normais para dentro: confere num vértice de cima no meio
    const na = g.attributes.normal.array, sm = S >> 1, jm = NW >> 1, vo = (sm * RS + jm) * 3;
    const pm = F[jm][sm], out = [pos[vo] - pm[0], pos[vo + 1] - pm[1], pos[vo + 2] - pm[2]];
    if (na[vo] * out[0] + na[vo + 1] * out[1] + na[vo + 2] * out[2] < 0) for (let i = 0; i < na.length; i++) na[i] = -na[i];
    g.computeBoundingSphere();
    const mid = F[NW >> 1][Math.floor(S * 0.45)]; b.center.set(mid[0], mid[1], mid[2]);
  };
  const updateBand = (b) => {
    if (b.def.fibers) { updateSheet(b); return; }
    const { def, g } = b;
    bandCtx = def;
    const C = def.pts.map(toRig);
    const half = def.rope ? def.w * 0.5 : def.th ?? 0.18;
    const need = half + (def.clear ?? 0.15);
    let pts;
    if (def.taut) {
      // tenso: reto de uma inserção à outra; só é empurrado para fora (alisa entre as passadas e termina empurrando)
      pts = [];
      const segs = C.length - 1;
      for (let s = 0; s < S; s++) { const u = (s / (S - 1)) * segs, i = min(Math.floor(u), segs - 1), t = u - i, A = C[i], Z = C[i + 1]; pts.push([A[0] + (Z[0] - A[0]) * t, A[1] + (Z[1] - A[1]) * t, A[2] + (Z[2] - A[2]) * t]); }
      // a folga cresce a partir das inserções (o feixe nasce da superfície, sem degrau perto do osso)
      const pushAll = () => { for (let s = 1; s < S - 1; s++) {
        const p = pts[s], nd = need * smooth01(min(s, S - 1 - s) / (S * 0.16)), d = boneDist(p[0], p[1], p[2]);
        if (d < nd) { gradB(p[0], p[1], p[2], gtmp); const m = nd - d; p[0] += gtmp[0] * m; p[1] += gtmp[1] * m; p[2] += gtmp[2] * m; }
      } };
      const smoothAll = (k) => { for (let s = 1; s < S - 1; s++) for (let c = 0; c < 3; c++) pts[s][c] = pts[s][c] * (1 - k) + (pts[s - 1][c] + pts[s + 1][c]) * k * 0.5; };
      smoothAll(0.5); smoothAll(0.5);
      pushAll(); pushAll(); pushAll();
      smoothAll(0.5); smoothAll(0.5); smoothAll(0.5); pushAll(); pushAll();
    } else {
      if (C.length === 2) C.splice(1, 0, C[0].map((v, i) => (v + C[1][i]) / 2));
      const ext = [C[0].map((v, i) => 2 * v - C[1][i]), ...C, C[C.length - 1].map((v, i) => 2 * v - C[C.length - 2][i])];
      const segs = C.length - 1;
      pts = [];
      for (let s = 0; s < S; s++) { const u = (s / (S - 1)) * segs, i = min(Math.floor(u), segs - 1), t = u - i; pts.push(crPoint(ext[i], ext[i + 1], ext[i + 2], ext[i + 3], t)); }
      for (let it = 0; it < (def.push === false ? 0 : 3); it++) {
        for (let s = 2; s < S - 2; s++) {
          const p = pts[s], d = boneDist(p[0], p[1], p[2]);
          if (d < need) { gradB(p[0], p[1], p[2], gtmp); const m = need - d; p[0] += gtmp[0] * m; p[1] += gtmp[1] * m; p[2] += gtmp[2] * m; }
        }
        for (let s = 1; s < S - 1; s++) for (let c = 0; c < 3; c++) pts[s][c] = pts[s][c] * 0.5 + (pts[s - 1][c] + pts[s + 1][c]) * 0.25;
      }
    }
    const pos = g.attributes.position.array, nor = g.attributes.normal.array, thk = g.attributes.aThick.array;
    const ne = def.rope ? 2 : def.ne ?? 2.4, stripes = def.rope ? 9 : max(6, Math.round(def.w * 6));
    let prevW = null;
    const T = [0, 0, 0], W = [0, 0, 0], B = [0, 0, 0], h = def.hint || [1, 0, 0];
    for (let s = 0; s < S; s++) {
      const a = pts[max(s - 1, 0)], c = pts[min(s + 1, S - 1)], p = pts[s];
      T[0] = c[0] - a[0]; T[1] = c[1] - a[1]; T[2] = c[2] - a[2];
      let l = len3(...T) || 1; T[0] /= l; T[1] /= l; T[2] /= l;
      let hx = h[0], hy = h[1], hz = h[2];
      if (def.hug) {
        // largura tangente ao osso: W = T x normal do osso (a face larga deita na superfície)
        gradB(p[0], p[1], p[2], nTmp);
        const wx = T[1] * nTmp[2] - T[2] * nTmp[1], wy = T[2] * nTmp[0] - T[0] * nTmp[2], wz = T[0] * nTmp[1] - T[1] * nTmp[0];
        if (len3(wx, wy, wz) > 0.3) { hx = wx; hy = wy; hz = wz; if (hx * h[0] + hy * h[1] + hz * h[2] < 0) { hx = -hx; hy = -hy; hz = -hz; } }
      }
      const dt = hx * T[0] + hy * T[1] + hz * T[2]; hx -= T[0] * dt; hy -= T[1] * dt; hz -= T[2] * dt;
      l = len3(hx, hy, hz) || 1; W[0] = hx / l; W[1] = hy / l; W[2] = hz / l;
      if (prevW) {
        if (W[0] * prevW[0] + W[1] * prevW[1] + W[2] * prevW[2] < 0) { W[0] = -W[0]; W[1] = -W[1]; W[2] = -W[2]; }
        // suaviza a rotação do referencial ao longo do feixe
        W[0] = W[0] * 0.6 + prevW[0] * 0.4; W[1] = W[1] * 0.6 + prevW[1] * 0.4; W[2] = W[2] * 0.6 + prevW[2] * 0.4;
        const d2 = W[0] * T[0] + W[1] * T[1] + W[2] * T[2]; W[0] -= T[0] * d2; W[1] -= T[1] * d2; W[2] -= T[2] * d2;
        l = len3(W[0], W[1], W[2]) || 1; W[0] /= l; W[1] /= l; W[2] /= l;
      }
      prevW = [W[0], W[1], W[2]];
      B[0] = T[1] * W[2] - T[2] * W[1]; B[1] = T[2] * W[0] - T[0] * W[2]; B[2] = T[0] * W[1] - T[1] * W[0];
      const u = s / (S - 1);
      const flare = 1 + (def.flare ?? 0.22) * Math.pow(1 - sin(Math.PI * u), 2);   // alarga nas inserções
      const e = clamp01(min(u, 1 - u) / (def.tip ?? 0.07)), dome = Math.sqrt(1 - (1 - e) * (1 - e));   // ponta arredondada
      const aw = (def.w + ((def.wEnd ?? def.w) - def.w) * u) * 0.5 * flare * (0.35 + 0.65 * dome);
      const bw = (def.rope ? aw : half) * (0.35 + 0.65 * dome);
      const ang = (def.twist || 0) * u;
      for (let r = 0; r < R; r++) {
        const th = (r / R) * Math.PI * 2, cr = cos(th), sr = sin(th);
        const ex = Math.sign(cr) * Math.pow(abs(cr), 2 / ne), ey = Math.sign(sr) * Math.pow(abs(sr), 2 / ne);
        const o = (s * R + r) * 3;
        pos[o] = p[0] + W[0] * aw * ex + B[0] * bw * ey; pos[o + 1] = p[1] + W[1] * aw * ex + B[1] * bw * ey; pos[o + 2] = p[2] + W[2] * aw * ex + B[2] * bw * ey;
        // normal da superelipse + estrias leves (fibras) que correm ao longo do feixe (em hélice no cordão)
        const gx = Math.sign(cr) * Math.pow(abs(cr), 2 - 2 / ne) / aw, gy = Math.sign(sr) * Math.pow(abs(sr), 2 - 2 / ne) / bw;
        const gl = Math.hypot(gx, gy) || 1, st = 0.13 * sin(th * stripes + ang * 3);
        const nx0 = gx / gl, ny0 = gy / gl, nx1 = nx0 - ny0 * st, ny1 = ny0 + nx0 * st;
        let mx = W[0] * nx1 + B[0] * ny1, my = W[1] * nx1 + B[1] * ny1, mz = W[2] * nx1 + B[2] * ny1;
        if (e < 1) { const k = 1 - dome, sg = u < 0.5 ? -1 : 1; mx += T[0] * sg * k; my += T[1] * sg * k; mz += T[2] * sg * k; }
        const ml = len3(mx, my, mz) || 1;
        nor[o] = mx / ml; nor[o + 1] = my / ml; nor[o + 2] = mz / ml;
        thk[s * R + r] = max(0.08, 2 * bw * Math.pow(abs(sr), 2 / ne) * (def.rope ? 1 : 0.9));
      }
    }
    // tampas: centro de cada ponta um pouco para fora, em domo
    for (const [end, s, sg] of [[S * R, 0, -1], [S * R + 1, S - 1, 1]]) {
      const p = pts[s], q = pts[s - sg] || p, tx = p[0] - q[0], ty = p[1] - q[1], tz = p[2] - q[2], tl = len3(tx, ty, tz) || 1;
      const o = end * 3, k = half * 0.5;
      pos[o] = p[0] + tx / tl * k; pos[o + 1] = p[1] + ty / tl * k; pos[o + 2] = p[2] + tz / tl * k;
      nor[o] = tx / tl; nor[o + 1] = ty / tl; nor[o + 2] = tz / tl; thk[end] = 0.1;
    }
    g.attributes.position.needsUpdate = true; g.attributes.normal.needsUpdate = true; g.attributes.aThick.needsUpdate = true;
    g.computeBoundingSphere();
    const mid = pts[Math.floor(S / 2)]; b.center.set(mid[0], mid[1], mid[2]);
  };

  /* Arco de titânio do goniômetro, do lado de fora do quadril */
  const ARC_R = 8.8, ARC_X = -8.9;
  const arcPts = (from, to, n) => { const a = []; for (let i = 0; i <= n; i++) { const t = (from + (to - from) * (i / n)) * DEG; a.push(new THREE.Vector3(ARC_X, -ARC_R * cos(t), ARC_R * sin(t))); } return a; };
  // o arco não grava profundidade e é desenhado antes: o osso sempre passa por cima dele
  const brassMat = new THREE.MeshStandardMaterial({ color: '#b7bfc4', metalness: 1, roughness: 0.32, envMapIntensity: 1.1, transparent: true, depthWrite: false });
  const mintMat = new THREE.MeshBasicMaterial({ color: '#8db4d6', transparent: true, opacity: 0.9, toneMapped: false, depthWrite: false });
  const arcG = new THREE.Group(); rig.add(arcG);
  arcG.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(arcPts(0, FLEX_MAX, 64)), 128, 0.035, 6), brassMat));
  for (let a = 0; a <= FLEX_MAX; a += 10) {
    const major = a % 30 === 0 || a === FLEX_MAX, l = major ? 0.8 : 0.42, t = a * DEG;
    const tick = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, l, 5), brassMat);
    tick.position.set(ARC_X, -(ARC_R + l / 2) * cos(t), (ARC_R + l / 2) * sin(t));
    tick.rotation.x = -t;
    arcG.add(tick);
  }
  const sweepGeo = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(arcPts(0, FLEX_MAX, FLEX_MAX)), FLEX_MAX * 2, 0.07, 6);
  const sweep = new THREE.Mesh(sweepGeo, mintMat); arcG.add(sweep);
  const sweepPerDeg = sweepGeo.index.count / FLEX_MAX;
  const bead = new THREE.Mesh(new THREE.SphereGeometry(0.18, 16, 12), mintMat); arcG.add(bead);
  arcG.traverse((o) => { o.renderOrder = -1; });

  // Impacto: no fim da flexão com rotação interna, o colo se aproxima da borda anterior do acetábulo.
  const NECK_PTS = [[-1.9, -0.9, 1.25], [-2.4, -1.6, 1.15], [-1.6, -1.6, 1.45], [-2.9, -2.2, 0.9]];
  let impact = 0;
  // Ponto de contato: um brilho azul macio (sprite aditivo, visto através do osso) entre o colo e a borda do acetábulo.
  const glowTex = (() => {
    const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d');
    const r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    r.addColorStop(0, 'rgba(225,236,246,1)'); r.addColorStop(0.35, 'rgba(141,180,214,.55)'); r.addColorStop(1, 'rgba(79,131,174,0)');
    g.fillStyle = r; g.fillRect(0, 0, 64, 64);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
  })();
  const contact = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: 0x8db4d6, blending: THREE.AdditiveBlending, transparent: true, depthTest: false, depthWrite: false, toneMapped: false, opacity: 0 }));
  contact.scale.setScalar(2.6); contact.renderOrder = 5; contact.visible = false; rig.add(contact);
  const cP = new THREE.Vector3();
  const measureImpact = () => {
    let d = 9;
    for (const p of NECK_PTS) {
      tmpV.set(...p).applyMatrix4(femM);
      const e = min(labrum(tmpV.x, tmpV.y, tmpV.z), cupOuter(tmpV.x, tmpV.y, tmpV.z) + 0.1);
      if (e < d) { d = e; cP.copy(tmpV); }
    }
    impact = clamp(1 - d / 0.9, 0, 1);
    // o brilho fica entre o colo e a borda: puxa o ponto do colo um pouco para o centro da cabeça (onde está a borda)
    contact.position.copy(cP).multiplyScalar(0.88);
    const k = clamp((impact - 0.6) / 0.3, 0, 1) * (rotDeg > 8 ? 1 : 0);
    contact.material.opacity = 0.85 * k; contact.visible = k > 0.01;
  };

  const applyPose = (deg, rot = rotDeg) => {
    flexDeg = clamp(deg, 0, FLEX_MAX); rotDeg = clamp(rot, ROT_MIN, ROT_MAX);
    femurG.rotation.set(-flexDeg * DEG, rotDeg * DEG, 0);
    femurG.updateMatrix();
    femM.copy(femurG.matrix); invF.copy(femM).invert();
    for (const b of Object.values(bands)) updateBand(b);
    skinMeshes();
    sweep.geometry.setDrawRange(0, Math.round(sweepPerDeg * flexDeg / 6) * 6);
    const th = flexDeg * DEG;
    bead.position.set(ARC_X, -ARC_R * cos(th), ARC_R * sin(th));
    measureImpact();
    centerTarget();
  };

  /* Câmera e controles */
  const controls = new OrbitControls(camera, canvas);
  controls.enableZoom = false; controls.enablePan = false;
  controls.enableDamping = true; controls.dampingFactor = 0.08; controls.rotateSpeed = 0.75;
  controls.minPolarAngle = 22 * DEG; controls.maxPolarAngle = 150 * DEG;
  const target0 = new THREE.Vector3();
  const centerTarget = () => { const k = (1 - cos(flexDeg * DEG)) / 2; target0.set(-0.5, -0.3 + (W < 520 ? 1.9 : 0) + 4.2 * k, 5.0 * k); };   // visor estreito: modelo um pouco mais baixo (a crista não encosta na barra de vistas)   // um pouco acima do centro: folga sob a barra de vistas
  let baseDist = 60;
  const sph = new THREE.Spherical();
  const setCam = (az, pol, dist, tgt) => {
    sph.set(dist, pol, az);
    camera.position.setFromSpherical(sph).add(tgt);
    controls.target.copy(tgt);
    camera.lookAt(tgt);
  };

  let exploring = !coarse;
  const exploreBtn = $('[data-h-explore]');
  const setExplore = (on) => {
    exploring = on;
    controls.enabled = on;
    canvas.style.touchAction = on ? 'none' : 'pan-y';
    viewport.classList.toggle('is-exploring', on && coarse);
    if (exploreBtn) { exploreBtn.setAttribute('aria-pressed', String(on)); $('[data-h-explore-label]').textContent = on ? 'Concluir' : 'Explorar em 3D'; }
  };
  setExplore(exploring);
  if (coarse && exploreBtn) { exploreBtn.hidden = false; exploreBtn.addEventListener('click', () => { setExplore(!exploring); stopIdle(); }); }

  viewport.prepend(canvas);
  viewport.tabIndex = 0;

  /* Estado de seleção, raio X e animações */
  let selected = null, hovered = null;
  const matState = new Map();
  for (const [k, m] of Object.entries(mats)) matState.set(m, { key: k, sel: 0, selT: 0, hov: 0, hovT: 0, op: 0, opT: 0, intro: 1 });
  const BONES = ['pelve', 'acetabulo', 'femur'];
  const SOFT = new Set(['capsula', 'bursa', 'gluteo-medio', 'iliopsoas']);
  let isolateSet = null;
  const ghostFor = (k) => {
    k = baseOf(k);
    if (isolateSet) return isolateSet.has(k) ? 0 : 1;
    // o glúteo médio, visto quase de perfil, virava um fio solto entre a crista e o trocânter: em repouso fica escondido
    if (!selected) return k === 'gluteo-medio' || k === 'iliopsoas' || k === 'bursa' || k === 'capsula' ? 1 : 0;   // em repouso, só ossos, cartilagem e lábio (partes moles em raio X)   // a bursa, de perfil, virava um disco cinza colado na cabeça
    if (inSel(k, selected)) return 0;
    return 1;
  };
  const setRegion = (u, pre, key) => {
    const g = REGIONS[key];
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
    const fu = mats.femur.userData.u;
    setRegion(fu, 'Reg', selected); setRegion(fu, 'Hov', hovered);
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
    if (a[0] === 'band') return out.copy(bands[a[1]].center).applyMatrix4(rig.matrixWorld);
    out.set(a[1], a[2], a[3]);
    return out.applyMatrix4(a[0] === 'f' ? femurG.matrixWorld : rig.matrixWorld);
  };
  const wTmp = new THREE.Vector3();
  const SMALL = { labio: 0.66, cartilagem: 0.7, bursa: 0.72, 'trocanter-menor': 0.78 };   // visor estreito: aproxima mais nas estruturas pequenas
  const goTo = (k, instant) => {
    scene.updateMatrixWorld();
    if (!k) { flyTo(VIEWS.home[0] * DEG, VIEWS.home[1] * DEG, baseDist, target0, instant); return; }
    const [az, pol, dr] = STRUCTS[k].view;
    const tgt = anchorWorld(k, wTmp).clone().multiplyScalar(0.35).add(target0.clone().multiplyScalar(0.65));
    flyTo(az * DEG, pol * DEG, baseDist * (W < 520 && SMALL[k] ? SMALL[k] : Math.max(dr, 0.92)), tgt, instant);
  };

  /* Sobreposição: pinos numerados e rótulo de atlas */
  overlay.innerHTML = `<svg class="hip3d__leader" aria-hidden="true"><polyline points=""/><circle r="3.5"/></svg>
    <div class="hip3d__pins">${Object.keys(STRUCTS).map((k) => `<button type="button" class="hip3d__pin" tabindex="-1" data-h-pin="${k}" aria-hidden="true"><span>${NAMES[k]?.n ?? ''}</span><em>${NAMES[k]?.name ?? ''}</em></button>`).join('')}</div>
    <p class="hip3d__label"><span class="hip3d__label-fig"></span><em class="hip3d__label-name"></em></p>`;
  const pinEls = Object.fromEntries($$('[data-h-pin]').map((b) => [b.dataset.hPin, b]));
  const leader = $('.hip3d__leader'), leaderLine = leader.querySelector('polyline'), leaderDot = leader.querySelector('circle');
  const label = $('.hip3d__label');
  // Chip 'Ver ficha' (celular): aparece quando a escolha vem do toque no modelo; leva à ficha da estrutura.
  const chip = document.createElement('button');
  chip.type = 'button'; chip.className = 'hip3d__chip'; chip.hidden = true;
  chip.innerHTML = 'Ver ficha <span aria-hidden="true">↓</span>';
  viewport.append(chip);
  const narrow = matchMedia('(max-width: 699px)');
  // faixa livre do rótulo no visor estreito: abaixo da barra de vistas e acima do chip "Ver ficha" (antes ele encostava
  // na barra e cobria o chip em 320 a 360 px)
  let bandTop = 14, chipBand = 0;
  const measureBand = () => {
    const tb = $('[data-h-tools]');
    bandTop = tb && !tb.hidden ? max(14, tb.offsetTop + tb.offsetHeight + 8) : 14;
    chipBand = chip.hidden ? 0 : viewport.clientHeight - chip.offsetTop + 10;
  };
  el.__hChip = (k) => { chip.hidden = !(k && narrow.matches); chip.dataset.k = k || ''; measureBand(); };
  chip.addEventListener('click', () => { const p = el.querySelector(`[data-h-panel="${chip.dataset.k}"]`); chip.hidden = true; p?.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' }); });
  const pick = (k) => {
    const r = radios.find((x) => x.value === k);
    if (r && !r.checked) { el.__hCanvasPick = true; try { r.checked = true; r.dispatchEvent(new Event('change', { bubbles: true })); } finally { el.__hCanvasPick = false; } }
    if (r) el.__hChip(k);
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
    label.querySelector('.hip3d__label-fig').textContent = `${NAMES[k].n}. `;
    label.querySelector('.hip3d__label-name').textContent = NAMES[k].name;
    labelSize = [label.offsetWidth, label.offsetHeight];
    measureBand();
  };

  const select = (k, { instant } = {}) => {
    selected = k && STRUCTS[k] ? k : null;
    if (selected) $$('[data-h-view]').forEach((x) => x.setAttribute('aria-pressed', 'false'));   // a câmera vai para a vista da estrutura
    else chip.hidden = true;
    setLabel(selected);
    refreshTargets();
    goTo(selected, instant);
    stopIdle();
    if (selected && !instant && (flexDeg > 45 || abs(rotDeg) > 20)) poseTo(20, 0, () => { if (selected) goTo(selected); });
  };

  /* Ponteiro: toque/clique seleciona, passar o mouse realça */
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2(), loc = new THREE.Vector3();
  const keyOfHit = (h) => {
    const k = h.object.userData.key;
    if (k !== 'femur') return k;
    loc.copy(h.point); femurMesh.worldToLocal(loc);
    return regionOf(loc.x, loc.y, loc.z);
  };
  const hit = (cx, cy) => {
    const r = canvas.getBoundingClientRect();
    ndc.set(((cx - r.left) / r.width) * 2 - 1, -((cy - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    const shown = meshes.filter((m) => (matState.get(m.material)?.opT ?? 0) < 0.5);
    let list = ray.intersectObjects(shown, false);
    if (!list.length) list = ray.intersectObjects(meshes, false);
    if (!list.length) return null;
    const vis = list.filter((h) => (matState.get(h.object.material)?.opT ?? 0) < 0.5);
    for (const h of vis.length ? vis : list) { const k = keyOfHit(h); if (k) return k; if (h.object.userData.key === 'femur') return null; }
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
    // Com um giro em curso, a tecla soma ao destino (e não à câmera do meio do caminho);
    // segurar a tecla dá passos menores e curtos, em ease-out, para girar contínuo (~120°/s).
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
  const tools = $('[data-h-tools]'); if (tools) tools.hidden = false;
  $$('[data-h-view]').forEach((b) => b.addEventListener('click', () => {
    stopIdle();
    const [az, pol] = VIEWS[b.dataset.hView];
    $$('[data-h-view]').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
    flyTo(az * DEG, pol * DEG, selected ? camera.position.distanceTo(controls.target) : baseDist, selected ? controls.target.clone() : target0.clone(), false);
  }));
  const panelsReset = () => { $$('[data-h-panel]').forEach((p) => p.classList.toggle('is-active', p.dataset.hPanel === 'intro')); const c = $('[data-h-clear]'); if (c) c.hidden = true; el.dataset.hSelected = ''; };
  $('[data-h-reset]')?.addEventListener('click', () => {
    $$('[data-h-view]').forEach((x) => x.setAttribute('aria-pressed', 'false'));
    radios.forEach((r) => { r.checked = false; });
    panelsReset();
    select(null);
    poseTo(20, 0, () => { if (!selected) goTo(null); });   // "Ver inteiro" volta também a pose (20° de flexão, rotação neutra)
  });

  /* Goniômetro (flexão) e régua de rotação */
  const gonio = $('[data-h-gonio]'); if (gonio) gonio.hidden = false;
  const range = $('[data-h-range]'), degOut = $('[data-h-deg]'), phaseEl = $('[data-h-phase]');
  const rotRange = $('[data-h-rot]'), rotOut = $('[data-h-rot-out]');
  if (range) range.disabled = false;
  if (rotRange) rotRange.disabled = false;
  const note = $('[data-h-note]'), noteBase = note?.textContent || '';
  const arm = $('[data-h-arm]'), sweepPath = $('[data-h-sweep]'), dial = $('[data-h-dial]');
  let impactShown = false;
  const paintGonio = (announceIt = true) => {
    const d = Math.round(flexDeg), r = Math.round(rotDeg);
    if (range && +range.value !== d) range.value = String(d);
    range?.style.setProperty('--p', `${(flexDeg / FLEX_MAX * 100).toFixed(1)}%`);
    if (announceIt && range && range.dataset.hLast !== String(d)) { range.dataset.hLast = String(d); range.setAttribute('aria-valuetext', `${d} ${d === 1 ? 'grau' : 'graus'}, ${phaseText(d).toLowerCase()}`); }
    if (rotRange) {
      if (+rotRange.value !== r) rotRange.value = String(r);
      const a = (0 - ROT_MIN) / (ROT_MAX - ROT_MIN) * 100, b = (rotDeg - ROT_MIN) / (ROT_MAX - ROT_MIN) * 100;
      rotRange.style.setProperty('--a', `${min(a, b).toFixed(1)}%`); rotRange.style.setProperty('--b', `${max(a, b).toFixed(1)}%`);
      if (announceIt && rotRange.dataset.hLast !== String(r)) { rotRange.dataset.hLast = String(r); rotRange.setAttribute('aria-valuetext', rotText(r)); }
    }
    if (rotOut) rotOut.textContent = rotText(r);
    if (degOut) degOut.textContent = `${d}°`;
    if (phaseEl) phaseEl.textContent = phaseText(d);
    arm?.setAttribute('transform', `rotate(${flexDeg.toFixed(1)} 100 100)`);
    if (sweepPath) {
      const t = flexDeg * DEG, x = 100 - sin(t) * 64, y = 100 + cos(t) * 64;
      sweepPath.setAttribute('d', flexDeg < 0.5 ? 'M100 164' : `M100 164 A64 64 0 0 1 ${x.toFixed(2)} ${y.toFixed(2)}`);
    }
    const imp = impact > 0.55 && rotDeg > 8;
    if (note && imp !== impactShown) {
      impactShown = imp;
      note.textContent = imp ? 'Nesta posição, com o quadril dobrado e girado para dentro, o colo do fêmur se aproxima da borda do acetábulo. É o movimento que costuma incomodar no impacto femoroacetabular.' : noteBase;
      note.classList.toggle('is-impact', imp);
      impactFrame(imp);
    }
  };
  // No impacto, a câmera se aproxima do colo e da borda anterossuperior do acetábulo e só ficam os pinos que importam.
  let impactOn = false;
  const IMPACT_PINS = ['colo', 'labio', 'acetabulo'];
  const impTgt = new THREE.Vector3(), impA = new THREE.Vector3(), impB = new THREE.Vector3();
  const camTarget = () => {
    if (!impactOn || selected) return target0;
    scene.updateMatrixWorld();
    anchorWorld('colo', impA); anchorWorld('labio', impB);
    return impTgt.copy(impA).add(impB).multiplyScalar(0.36).addScaledVector(target0, 0.28);   // mira entre o colo e a borda
  };
  const impactFrame = (on) => {
    impactOn = on;
    refreshTargets();
    for (const [k, b] of Object.entries(pinEls)) b.classList.toggle('is-muted', on && !IMPACT_PINS.includes(k));
    if (selected) return;
    const s = new THREE.Spherical().setFromVector3(camera.position.clone().sub(controls.target));
    if (on) flyTo(-30 * DEG, 36 * DEG, baseDist * (W < 520 ? 1.06 : 0.98), camTarget().clone(), false);   // celular: ~8% mais longe (a crista sai de baixo da barra)   // de cima e da frente: a junção cabeça-colo e a borda à vista, a diáfise sai para baixo
    else flyTo(s.theta, s.phi, baseDist, target0.clone(), false);
  };
  let poseAnim = null;
  const poseTo = (f, r, done) => {
    if (abs(f - flexDeg) < 0.5 && abs(r - rotDeg) < 0.5) { done?.(); return; }
    if (reduce) { applyPose(f, r); paintGonio(); done?.(); invalidate(); return; }
    poseAnim = { t0: performance.now(), f0: flexDeg, r0: rotDeg, f1: f, r1: r, dur: 900, tween: true, done }; invalidate();
  };
  const setPose = (deg, rot = rotDeg, user = true) => {
    if (user) { poseAnim = null; stopIdle(); }
    applyPose(deg, rot); paintGonio();
    if (!selected && !fly) setCam(sph.setFromVector3(camera.position.clone().sub(controls.target)).theta, sph.phi, sph.radius, camTarget());
    invalidate();
  };
  range?.addEventListener('input', () => setPose(+range.value));
  rotRange?.addEventListener('input', () => setPose(flexDeg, +rotRange.value));
  if (dial) {
    let dragging = false, last = flexDeg;
    const fromPointer = (e) => {
      const r = dial.getBoundingClientRect();
      const dx = (e.clientX - r.left) / r.width * 200 - 100, dy = (e.clientY - r.top) / r.height * 200 - 100;
      let a = atan2(-dx, dy) / DEG;
      if (a < 0) a = last > 55 ? FLEX_MAX : 0;
      a = clamp(a, 0, FLEX_MAX); last = a;
      setPose(a);
    };
    dial.querySelector('[data-h-arm]').style.cursor = 'grab';
    dial.addEventListener('pointerdown', (e) => { dragging = true; dial.setPointerCapture(e.pointerId); fromPointer(e); e.preventDefault(); });
    dial.addEventListener('pointermove', (e) => { if (dragging) fromPointer(e); });
    const end = () => { dragging = false; };
    dial.addEventListener('pointerup', end); dial.addEventListener('pointercancel', end);
    dial.style.touchAction = 'none';
  }
  const playBtn = $('[data-h-play]');
  if (playBtn && !reduce) {
    playBtn.hidden = false;
    playBtn.addEventListener('click', () => { stopIdle(); poseAnim = { t0: performance.now(), f0: flexDeg, r0: rotDeg, dur: 7600 }; invalidate(); });
  }
  // Roteiro do "Dobrar e girar": sobe a coxa, gira para dentro e para fora, volta.
  const poseAt = (a, t) => {
    if (a.tween) { const k = ease(t); return [a.f0 + (a.f1 - a.f0) * k, a.r0 + (a.r1 - a.r0) * k]; }
    const seg = (x, x0, x1) => ease(clamp((x - x0) / (x1 - x0), 0, 1));
    const f = a.f0 + (95 - a.f0) * seg(t, 0, 0.28) - (95 - 15) * seg(t, 0.78, 1);
    const r = a.r0 + (25 - a.r0) * seg(t, 0.3, 0.45) - 55 * seg(t, 0.47, 0.64) + 30 * seg(t, 0.66, 0.78);
    return [f, r];
  };

  /* Laço de render sob demanda */
  let visible = true, running = false, needs = true, quiet = 0, idle = false;
  let idleT0 = performance.now();
  let introT0 = 0;   // pacote 6: sem abertura animada; peças entrando aos poucos pareciam osso cortado durante a carga
  const stopIdle = () => { idle = false; };
  // Até os shaders compilarem em paralelo (compileAsync), nada é desenhado: a gravura segue como pôster e a página não trava.
  let gate = true;
  const invalidate = () => { needs = true; if (!gate && !running && visible && !document.hidden) { running = true; warmT = 0; requestAnimationFrame(frame); } };
  // warmT: início da corrida atual de quadros; o 1º segundo (compilação dos shaders, retomada) não entra na medida.
  let warmT = 0, good = 0, restored = false;
  let dpr0 = dpr;   // 3D leve: a sonda pode baixar para 1 (e aí a adaptação abaixo não sobe mais)
  let fpsEl = null, fpsN = 0, fpsT = performance.now(), slow = 0, frames = 0, lastFps = 0;
  if (debug) { fpsEl = document.createElement('p'); fpsEl.className = 'hip3d__debug'; viewport.append(fpsEl); }
  const sphNow = new THREE.Spherical(), camDir = new THREE.Vector3();

  function frame(now) {
    if (!visible || document.hidden) { running = false; return; }
    let active = false;
    if (introT0) {
      const t = (now - introT0) / 2600;
      for (const st of matState.values()) {
        const delay = BONES.includes(st.key) ? 0 : st.key === 'cartilagem' || st.key === 'labio' ? 0.22 : 0.4;
        st.intro = ease(clamp((t - delay) / 0.5, 0, 1));
      }
      for (const b of Object.values(bands)) b.g.setDrawRange(0, Math.round(b.total * ease(clamp((t - 0.38) / 0.5, 0, 1)) / 6) * 6);
      if (t >= 1) { introT0 = 0; for (const b of Object.values(bands)) b.g.setDrawRange(0, Infinity); }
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
      // em repouso, as partes moles (cápsula, bursa, músculos) não desenham nem o raio X: a capa fica limpa e a placa de vídeo
      // não paga três malhas transparentes na tela inteira (só aparecem com o ponteiro em cima ou quando escolhidas)
      const restSoft = !selected && !isolateSet && SOFT.has(st.key) && st.hovT < 0.5;
      gm.uniforms.uAmt.value = st.op * st.intro; gm.uniforms.uHov.value = st.hov;
      gm.visible = st.op > 0.015 && st.intro > 0.005 && !restSoft;
    }
    for (const mesh of meshes) mesh.renderOrder = (matState.get(mesh.material)?.op ?? 0) < 0.5 ? 0 : 2;
    if (controls.enabled && controls.update()) active = true;
    camDir.copy(camera.position).sub(controls.target).normalize();
    const side = clamp((abs(camDir.x) - 0.8) / 0.12, 0, 1) * matState.get(mats.femur).intro;
    brassMat.opacity = side; mintMat.opacity = side * 0.9; arcG.visible = side > 0.01;
    if (active || needs) {
      renderer.render(scene, camera);
      updateOverlay();
      needs = false; quiet = 0;
      frames++;
      // Desempenho: mede só quadros contínuos (animação ativa), depois de 1 s de aquecimento. Dois segundos seguidos
      // abaixo de 80% da frequência da tela baixam a densidade em 0,25; um segundo bom zera a contagem. Volta uma vez à densidade
      // original depois de 4 s folgados (≥ 95% da frequência).
      if (!warmT) warmT = now;
      if (!active || now - warmT < 1000) { fpsN = 0; fpsT = now; }
      else {
        fpsN++;
        if (now - fpsT > 1000) {
          const fps = (fpsN * 1000) / (now - fpsT);
          lastFps = fps;
          if (fpsEl) fpsEl.textContent = `${fps.toFixed(0)} fps · ${renderer.info.render.triangles} triângulos · ${renderer.info.render.calls} chamadas · dpr ${dpr} · malha ${buildMs.toFixed(0)} ms`;
          // abaixo de 80% da frequência da tela (até 120 Hz) por 2 s seguidos: a resolução desce 0,25 (até 1)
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
  // no visor estreito (celular) a barra de vistas e o botão "Explorar" cobrem as pontas: folga maior para a asa do ílio caber inteira
  const fit = (aspect) => { const half = Math.tan(camera.fov * DEG / 2); const tall = aspect < 0.85 || W < 520; return max((tall ? 16.6 : 15.6) / half, 9.8 / (half * aspect)) * (aspect < 0.85 ? 1.1 : W < 520 ? 1.24 : 1); };   // celular 4:5: o modelo ocupa o quadro (barra em cima, botões nos cantos de baixo)   // retrato ou visor estreito: margem para a barra e o botão
  const resize = () => {
    const r = viewport.getBoundingClientRect();
    W = max(1, r.width); H = max(1, r.height);
    renderer.setSize(W, H, false);
    camera.aspect = W / H;
    arcG.scale.setScalar(clamp(camera.aspect * 0.95, 0.72, 1));   // o arco de titânio cabe no visor estreito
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
  canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); el.dataset.hMode = 'static'; running = false; visible = false; });

  /* Começo */
  applyPose(20, 0);   // nasce igual à gravura (20° de flexão): o texto do goniômetro não muda e nada salta
  refreshTargets();   // estado inicial (o glúteo médio começa escondido)
  // as partes escondidas em repouso já nascem escondidas (antes, ~40 quadros de esmaecimento depois de o modelo aparecer)
  for (const st of matState.values()) { st.op = st.opT; st.sel = st.selT; st.hov = st.hovT; }
  setCam(VIEWS.home[0] * DEG, VIEWS.home[1] * DEG, baseDist, target0);
  resize();
  setCam(VIEWS.home[0] * DEG, VIEWS.home[1] * DEG, baseDist, target0);
  paintGonio();
  // Compila todos os programas sem bloquear a thread principal (KHR_parallel_shader_compile): o primeiro quadro não
  // paga a compilação do ônix (antes, uma tarefa longa de 0,4 a 0,7 s).
  contact.visible = true;
  // O three tem um programa para a peça opaca e outro para a transparente (bit "opaque" da chave). As peças nascem
  // transparentes (entrada) e ficam opacas no fim: as duas versões são compiladas agora (antes, a versão opaca
  // compilava no meio da animação, numa tarefa de ~1 s no /quadril/).
  const wasT = [...matState.keys()].map((m) => [m, m.transparent]);
  try {
    for (const t of [false, true]) {
      for (const [m] of wasT) m.transparent = t;
      if (renderer.compileAsync) await renderer.compileAsync(scene, camera);
      else renderer.compile(scene, camera);
    }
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

  // Ferramentas para testes e para gerar a gravura estática.
  return {
    nivel, sondaFps,
    select: (k, o) => select(k, o),
    _mats: mats, _render: () => invalidate(), _three: () => ({ renderer, scene, camera }),
    isolate: (keys) => { isolateSet = keys ? new Set(keys) : null; refreshTargets(); },
    setPose: (d, r) => setPose(d, r ?? rotDeg),
    setFlex: (d) => setPose(d),
    view: (name) => $(`[data-h-view="${name}"]`)?.click(),
    stopIdle,
    info: () => ({ az: +(new THREE.Spherical().setFromVector3(camera.position.clone().sub(controls.target)).theta / DEG).toFixed(1), exploring, frames, visible, running, W, H, triangles: renderer.info.render.triangles, calls: renderer.info.render.calls, buildMs, dpr, flex: flexDeg, rot: rotDeg, impact, selected, fps: lastFps }),
    pins: () => {
      scene.updateMatrixWorld();
      const out = {};
      for (const k of Object.keys(STRUCTS)) { anchorWorld(k, proj).project(camera); out[k] = [+((proj.x * 0.5 + 0.5) * 100).toFixed(2), +((-proj.y * 0.5 + 0.5) * 100).toFixed(2)]; }
      return out;
    },
    cam: (az, pol, distRel = 1) => { stopIdle(); fly = null; setCam(az * DEG, pol * DEG, baseDist * distRel, target0); invalidate(); },
    still: async (w = 1200, h = 1300, az = VIEWS.home[0], pol = VIEWS.home[1]) => {
      stopIdle(); select(null, { instant: true });
      for (const st of matState.values()) { st.intro = 1; st.op = st.opT = ghostFor(st.key); st.sel = 0; st.hov = 0; }
      for (const b of Object.values(bands)) b.g.setDrawRange(0, Infinity);
      introT0 = 0;
      const prev = dpr;
      renderer.setPixelRatio(1); renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix();
      setCam(az * DEG, pol * DEG, fit(camera.aspect), target0);
      for (const m of matState.keys()) { m.opacity = m.userData.alpha; m.transparent = m.opacity < 1 || !!m.userData.cut; m.depthWrite = true; m.visible = matState.get(m).op < 0.5; m.userData.u.uSel.value = 0; m.userData.u.uHover.value = 0; m.userData.u.uGhost.value = 0; }
      for (const g of Object.values(ghostMats)) g.visible = false;
      arcG.visible = false;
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
