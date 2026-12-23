/* Joelho 3D do site do Dr. Flávio Toledo (azul-noite, osso em marfim, realce em azul claro).
   Contrato de módulos: export default async function init(el), montado pelo main.js perto da tela.
   O HTML (src/partials/sec-joelho3d.html) já traz tudo o que é conteúdo: lista de estruturas (rádios),
   painéis, goniômetro e a gravura estática. Este módulo só acrescenta o 3D e as interações.

   Modelagem: cada osso é uma função de distância (SDF) feita de primitivas com união e subtração suaves,
   transformada em malha por "surface nets" na hora (sem arquivos de modelo). Cartilagens são camadas finas
   erguidas da própria malha do osso (cartLayer); meniscos são cunhas em C/O escavadas pela forma do côndilo.
   Ligamentos e tendões são feixes lisos que se refazem a cada ângulo, presos às inserções (contornam a anatomia).
   Cinemática: a tíbia gira em torno do centro do côndilo posterior; a patela corre pela tróclea mantendo
   o comprimento do tendão patelar (tabela resolvida na carga).
   Sem WebGL 2: fica a gravura e a lista. Com movimento reduzido: a gravura, com botão para abrir o 3D
   (sem balanço, sem animações; transições instantâneas). ?debug na URL mostra FPS e triângulos. */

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
function roundBox(x, y, z, bx, by, bz, r) {
  const qx = abs(x) - bx, qy = abs(y) - by, qz = abs(z) - bz;
  return len3(max(qx, 0), max(qy, 0), max(qz, 0)) + min(max(qx, max(qy, qz)), 0) - r;
}

/* ---------- Anatomia (joelho direito; Y para cima, +Z anterior, lateral = -X; unidades ~cm) ----------
   Origem = eixo de flexão (centro do côndilo posterior). Referência de forma: pranchas de atlas (Gray, Netter).
   Fêmur e tíbia são "lofts": uma seção elíptica que muda de tamanho com a altura (a diáfise abre em trompete até
   a metáfise, sem ombro), somada aos côndilos, à tróclea e às saliências por união suave. */
const sstep = (a, b, v) => { const t = clamp01((v - a) / (b - a)); return t * t * (3 - 2 * t); };
function loftEll(x, z, hx, hz, zc) { const ex = x / hx, ez = (z - zc) / hz; return (sqrt(ex * ex + ez * ez) - 1) * min(hx, hz); }
// Côndilos: seção sagital circular em torno do eixo de flexão (banda de rolamento), convexos também no plano coronal e
// com a face de fora abaulada (superquádrica (dx/A)² + (ρ/R)³ = 1): sem a "roda" de face chata que se via de lado.
function condyle(x, y, z, cx, cy, cz, R, A) {
  const dx = (x - cx) / A, yy = y - cy, zz = z - cz, rho = sqrt(yy * yy + zz * zz) / R;
  const f = dx * dx + rho * rho * rho, gx = 2 * dx / A, gr = 3 * rho * rho / R;
  return (f - 1) / max(sqrt(gx * gx + gr * gr), 0.6);
}
const condM = (x, y, z) => condyle(x, y, z, 2.08, -0.05, -0.02, 2.3, 1.62);
const condL = (x, y, z) => condyle(x, y, z, -2.02, 0.02, 0.04, 2.22, 1.52);
const condyles = (x, y, z) => min(condM(x, y, z), condL(x, y, z));
const FEMUR_CUT = 9.0, TIBIA_CUT = -9.5, FIBULA_CUT = -9.3;

function femurRaw(x, y, z) {
  // diáfise -> metáfise em trompete: alarga devagar e depois mais depressa perto dos côndilos
  // A seção cobre a largura dos epicôndilos já perto da linha deles; o centro recua um pouco ao descer (os côndilos
  // posteriores saem para trás da linha da diáfise, a face anterior segue reta até a tróclea).
  // De lado (como na radiografia de perfil): a cortical anterior da diáfise segue reta até a tróclea, e a posterior
  // passa perto do eixo de flexão, de modo que os côndilos posteriores saltam para trás da diáfise.
  const s = clamp01((8.2 - y) / 7.5), f = Math.pow(s, 1.7);
  const zF = 1.85 + 0.15 * f, zB = -0.6 - 1.65 * Math.pow(f, 2.2);
  let d = loftEll(x, z, 1.34 + 2.4 * f, (zF - zB) / 2, (zF + zB) / 2);
  d = smax(d, 0.7 - y, 1.5);                                                            // a seção termina sobre os côndilos
  d = smin(d, capsule(x, y, z, 0.05, 3.2, -0.95, 0.0, 9.6, -0.42, 0.22, 0.2), 0.8);     // linha áspera (crista baixa atrás)
  // côndilos: a roda só vale embaixo e atrás; em cima ela some dentro da metáfise (sem o "ombro de garrafa");
  // atrás ela sobe um pouco mais (os côndilos posteriores, abaixo da face poplítea)
  const cTop = (y - 1.25 - 0.35 * max(z, 0) - 0.45 * sstep(-0.8, -1.9, z)) * 0.9;
  d = smin(d, smax(condM(x, y, z), cTop, 0.9), 0.95);
  d = smin(d, smax(condL(x, y, z), cTop, 0.9), 0.95);
  // facetas da tróclea: a lateral mais alta e mais saliente que a medial
  d = smin(d, ellipsoid(x + 1.22, y - 1.25, z - 1.2, 1.35, 1.55, 1.02), 0.8);
  d = smin(d, ellipsoid(x - 1.18, y - 0.9, z - 1.12, 1.2, 1.3, 0.94), 0.8);
  // epicôndilos (o medial maior) e tubérculo do adutor
  d = smin(d, ellipsoid(x - 3.38, y - 0.45, z + 0.28, 0.52, 0.78, 0.74), 0.75);
  d = smin(d, ellipsoid(x + 3.26, y - 0.42, z + 0.3, 0.46, 0.66, 0.64), 0.75);
  d = smin(d, sphere(x - 2.95, y - 2.05, z - 0.05, 0.34), 0.95);                     // tubérculo do adutor
  // sulco da tróclea (desce entre as facetas e morre na fossa)
  const tq = sqrt((y - 0.3) * (y - 0.3) + z * z) - 2.72;
  const groove = max(sqrt(tq * tq + (x + 0.12) * (x + 0.12)) - 0.78, 0.35 - z, y - 2.7);
  d = smax(d, -groove, 0.5);
  // fossa intercondilar: arco em U aberto para trás e para baixo, com o teto subindo para trás
  const ax = x + 0.04, ay = y + 0.95 + 0.12 * min(z, 0);
  const arch = ay < 0 ? abs(ax) - 0.9 : sqrt(ax * ax + ay * ay) - 0.9;
  d = smax(d, -smax(arch, z - 0.85, 0.45), 0.32);
  return d;
}
const femurBone = (x, y, z) => max(femurRaw(x, y, z), y - FEMUR_CUT);
/* Cartilagens: camada fina (2 a 3 mm) tirada da própria malha do osso. Cada vértice sobe pela normal conforme uma
   máscara (elipses com borda em smoothstep); a espessura desce em rampa até zero na borda e termina um pouco abaixo da
   superfície do osso. Sem caixas de corte: nada de retângulos nem casca escondida dentro do osso. */
function femCartMask(x, y, z, nx, ny, nz) {
  // Uma peça só, em U invertido em volta da fossa: tróclea na frente, que desce e se abre nos dois côndilos até o alto
  // da face posterior. Só onde a normal é radial ao eixo de flexão (banda de rolamento): nada nas faces laterais, nas
  // paredes nem no teto da fossa.
  const med = x > 0, cx = med ? 2.1 : -2.02, hw = med ? 1.04 : 0.98;
  const th = atan2(z, -y), rl = sqrt(y * y + z * z) || 1, rad = (ny * y + nz * z) / rl;
  // côndilo: largura fixa embaixo; no alto da face posterior a mancha fecha em arco (elipse), sem canto reto
  const xc = 1 - sstep(0.55, 1.0, sqrt(((x - cx) / hw) ** 2 + (max(0, -1.2 - th) / 1.1) ** 2));
  const xt = 1 - sstep(0.7, 1.0, abs(x + 0.12) / 2.2);                // largura da tróclea
  const k = sstep(0.6, 1.5, th);                                       // da banda de rolamento para a tróclea
  const lat = sstep(0.3, -1.5, x);                                     // faceta lateral da tróclea mais alta
  const top = 2.1 - 0.4 * ((x + 0.12) / 2.1) ** 2 + 0.25 * lat;
  const wTop = z > 0 ? 1 - sstep(top - 0.55, top, y) : 1;
  return (xc + (xt - xc) * k) * sstep(-2.4, -2.2, th) * wTop * sstep(0.42, 0.72, rad);
}
function tibCartMask(x, y, z, nx, ny) {
  const mx = (x - 2.02) / 1.48, mz = (z + 0.32) / 1.9, lx = (x + 2.0) / 1.38, lz = (z + 0.42) / 1.66;
  const e = min(mx * mx + mz * mz, lx * lx + lz * lz);
  return (1 - sstep(0.55, 1.0, e)) * sstep(0.45, 0.8, ny) * sstep(-3.6, -3.1, y);
}
function patCartMask(x, y, z, nx, ny, nz) {
  const ex = x / (patRx(y) - 0.2), ey = (y - 0.35) / 1.5;
  return (1 - sstep(0.55, 1.0, ex * ex + ey * ey)) * sstep(0.35, 0.7, -nz);
}

/* Tíbia: platô numa peça só (borda arredondada), faceta medial oval e côncava, lateral menor e levemente
   convexa, eminência intercondilar com os dois tubérculos; metáfise que afina em curva até a diáfise. */
function tibTop(x, z) {
  let t = -2.8 + 0.05 * (z + 0.3);
  const mx = (x - 2.02) / 1.5, mz = (z + 0.32) / 1.95, mr = mx * mx + mz * mz;
  t -= 0.16 * (mr < 1 ? (1 - mr) * (1 - mr * 0.4) : 0);                                 // medial côncava
  const lx = (x + 2.0) / 1.38, lz = (z + 0.42) / 1.62, lr = lx * lx + lz * lz;
  t += 0.07 * (lr < 1 ? 1 - lr : 0);                                                    // lateral convexa
  const ex = x - 0.42, ez = z + 0.15, fx = x + 0.38, fz = z + 0.22;
  t += 0.4 * Math.exp(-(ex * ex / 0.11 + ez * ez / 0.36));                              // tubérculo medial
  t += 0.34 * Math.exp(-(fx * fx / 0.1 + fz * fz / 0.32));                              // tubérculo lateral
  t += 0.14 * Math.exp(-(x * x / 0.45 + ez * ez / 0.7));                                // crista entre eles
  t -= 0.1 * Math.exp(-(x * x / 0.7)) * (sstep(0.8, 1.7, z) + sstep(-1.1, -2.1, z));    // áreas intercondilares
  return t;
}
function tibiaRaw(x, y, z) {
  // Metáfise em trompete: os côndilos da tíbia descem quase retos por ~1 cm abaixo da borda e depois a seção afina em
  // curva côncava até a diáfise (de frente, sem o trapézio de quinas). Na largura a curva é mais funda que no sentido
  // anteroposterior.
  const s = clamp01((y + 9.3) / 6.9), fx = sstep(0, 1, Math.pow(s, 1.3)), fz = sstep(0, 1, Math.pow(s, 1.25));
  let d = loftEll(x - 0.1 * fx, z, 1.28 + 2.4 * fx, 1.12 + 1.26 * fz, -0.16 - 0.24 * fz);
  d = smax(d, -ellipsoid(x - 0.05, y + 2.85, z + 3.05, 0.9, 1.35, 0.95), 0.5);          // entalhe posterior (fossa do LCP)
  d = smax(d, (y - tibTop(x, z)) * 0.8, 0.85);                                          // platô, borda bem arredondada
  // tuberosidade: saliência alongada ~3 cm abaixo do platô, que continua na crista anterior (sem anel nem cratera)
  d = smin(d, ellipsoid(x - 0.35, y + 5.15, z - 1.74, 0.95, 1.45, 0.64), 1.1);
  d = smin(d, capsule(x, y, z, 0.34, -6.2, 1.2, 0.2, -10.4, 0.86, 0.36, 0.3), 1.2);     // crista anterior
  d = smin(d, ellipsoid(x + 2.6, y + 3.95, z - 1.05, 0.7, 0.55, 0.55), 0.9);            // tubérculo de Gerdy (baixo e largo)
  return d;
}

/* Fíbula: cabeça larga com o ápice (estiloide) para cima e para trás, colo e diáfise fina. A cabeça encosta na
   faceta posterolateral da tíbia (a tíbia é escavada por ela, sem folga). */
function fibulaBone(x, y, z) {
  let d = ellipsoid(x + 3.05, y + 4.4, z + 2.08, 0.9, 0.95, 0.8);
  d = smin(d, ellipsoid(x + 3.42, y + 3.58, z + 2.32, 0.36, 0.45, 0.34), 0.5);          // ápice
  d = smin(d, capsule(x, y, z, -2.98, -5.1, -1.98, -2.62, -10.5, -1.4, 0.55, 0.4), 1.1);
  return max(d, FIBULA_CUT - y);
}
// A tíbia não é mais escavada pela fíbula (a escavação deixava crateras e borda serrilhada): a cabeça da fíbula só
// encosta na faceta posterolateral.
const tibiaBone = (x, y, z) => max(tibiaRaw(x, y, z), TIBIA_CUT - y);

/* Meniscos: cunha em C apoiada no platô (a base segue a superfície da tíbia), escavada pelo côndilo em cima;
   a altura cai nos cornos, que afinam e entram na área intercondilar. */
// Seção em cunha como distância 2D verdadeira (triângulo de cantos arredondados): base no platô, parede externa alta,
// face de cima descendo até a borda interna fina. Antes era um campo de altura com inclinação infinita nas bordas, e o
// surface nets deixava dentes na borda (de lado, os meniscos liam como uma pilha de moedas).
function sdTri(px, py, ax, ay, bx, by, cx, cy) {
  const e0x = bx - ax, e0y = by - ay, e1x = cx - bx, e1y = cy - by, e2x = ax - cx, e2y = ay - cy;
  const v0x = px - ax, v0y = py - ay, v1x = px - bx, v1y = py - by, v2x = px - cx, v2y = py - cy;
  const h0 = clamp01((v0x * e0x + v0y * e0y) / (e0x * e0x + e0y * e0y)), h1 = clamp01((v1x * e1x + v1y * e1y) / (e1x * e1x + e1y * e1y)), h2 = clamp01((v2x * e2x + v2y * e2y) / (e2x * e2x + e2y * e2y));
  const q0x = v0x - e0x * h0, q0y = v0y - e0y * h0, q1x = v1x - e1x * h1, q1y = v1y - e1y * h1, q2x = v2x - e2x * h2, q2y = v2y - e2y * h2;
  const sg = Math.sign(e0x * e2y - e0y * e2x);
  const d = min(q0x * q0x + q0y * q0y, q1x * q1x + q1y * q1y, q2x * q2x + q2y * q2y);
  const s = min(sg * (v0x * e0y - v0y * e0x), sg * (v1x * e1y - v1y * e1x), sg * (v2x * e2y - v2y * e2x));
  return -sqrt(d) * Math.sign(s);
}
function meniscus(x, y, z, cx, cz, Ro, sz, gapA, gapHalf, horns) {
  const px = x - cx, pz = (z - cz) / sz, r = sqrt(px * px + pz * pz);
  let a = atan2(pz, px) - gapA; a = abs(atan2(sin(a), cos(a)));
  const hk = 0.55 + 0.45 * sstep(gapHalf, gapHalf + 1.1, a);                            // mais baixo perto dos cornos
  const y0 = tibTop(x, z) + 0.08, H = 0.62 * hk, ri = Ro - 0.98 - 0.12 * (1 - hk), W = Ro - ri;
  // cunha: borda interna fina (0,0.03), base até a parede externa (W,0), topo da parede (W-0.14,H)
  // borda de cima arredondada (raio 0,09) e parede externa inclinada: a quina viva serrilhava na grade e lia como moeda
  let d = sdTri(r - ri, y - y0, 0.07, 0.09, W - 0.1, 0.09, W - 0.36, H - 0.1) - 0.09;
  d = smax(d, -(condyles(x, y, z) - 0.3), 0.14);                                       // topo côncavo, moldado pelo côndilo
  d = smax(d, (gapHalf - a) * r, 0.25);
  // raízes dos cornos: tiras baixas que vão até a inserção na tíbia
  for (const h of horns) d = smin(d, capsule(x, y, z, h[0], tibTop(h[0], h[1]) + 0.18, h[1], h[2], tibTop(h[2], h[3]) + 0.12, h[3], 0.16, 0.12), 0.2);
  return d;
}
const menM = (x, y, z) => meniscus(x, y, z, 2.0, -0.36, 1.78, 1.2, Math.PI, 0.6, [[0.55, 1.05, 0.3, 1.45], [0.5, -1.65, 0.2, -1.6]]);
const menL = (x, y, z) => meniscus(x, y, z, -1.98, -0.42, 1.62, 1.02, 0, 0.34, [[-0.45, 0.5, -0.15, 0.55], [-0.45, -1.25, -0.15, -1.0]]);

/* Patela: base larga em cima, ápice embaixo; face anterior pouco convexa; face articular em V com a crista
   deslocada para o lado medial (faceta lateral maior), como nas pranchas. */
// Patela: osso espesso (cerca de 45% da largura) de perfil triangular: base larga e grossa em cima, ápice embaixo,
// onde nasce o tendão patelar. Face articular só nos 3/4 de cima, em V; o polo inferior não articula e sobe para a frente.
const PAT_RIDGE = 0.28, PAT_APEX = [0.02, -1.45, 0.22];   // ápice: onde nasce o tendão patelar
const patRx = (y) => 1.98 * (0.3 + 0.7 * sstep(-2.05, 0.75, y));                     // meia largura: estreita no ápice
const patBack = (x, y = 0.5) => -0.86 + 0.36 * abs(x - PAT_RIDGE) + 0.95 * sstep(-0.55, -2.0, y);
const patFront = (x, y) => 0.78 - 0.07 * x * x - 0.2 * sstep(0.9, 2.1, y) - 0.12 * sstep(-0.9, -2.1, y);
function patellaBone(x, y, z) {
  const rx = patRx(y), ex = x / rx, ey = (y - 0.02) / 2.02;
  const out = (sqrt(ex * ex + ey * ey) - 1) * min(rx, 1.6);                           // contorno de gota (de frente)
  let d = smax(out, z - patFront(x, y), 0.45);                                         // face anterior pouco convexa
  d = smax(d, patBack(x, y) - z, 0.4);                                                 // facetas em V
  return d;
}

/* ---------- Surface nets: SDF -> malha suave ---------- */
// Cede a vez à página a cada ~10 ms de cálculo: a montagem das malhas não trava a rolagem.
const yieldNow = () => (globalThis.scheduler?.yield ? globalThis.scheduler.yield() : new Promise((r) => setTimeout(r, 0)));
let sliceT = 0;
const breathe = async () => { const t = performance.now(); if (t - sliceT > 10) { await yieldNow(); sliceT = performance.now(); } };
async function surfaceNets(sdf, lo, hi, h) {
  const nx = Math.ceil((hi[0] - lo[0]) / h) + 1, ny = Math.ceil((hi[1] - lo[1]) / h) + 1, nz = Math.ceil((hi[2] - lo[2]) / h) + 1;
  const F = new Float32Array(nx * ny * nz);
  let n = 0;
  for (let k = 0; k < nz; k++) { await breathe(); const z = lo[2] + k * h; for (let j = 0; j < ny; j++) { const y = lo[1] + j * h; for (let i = 0; i < nx; i++) F[n++] = sdf(lo[0] + i * h, y, z); } }
  const sxy = nx * ny, I = (i, j, k) => i + nx * j + sxy * k;
  const V = new Int32Array(nx * ny * nz).fill(-1);
  const pos = [];
  const co = [0, 0, 0, 1, 0, 0, 0, 1, 0, 1, 1, 0, 0, 0, 1, 1, 0, 1, 0, 1, 1, 1, 1, 1];
  const E = [0, 1, 2, 3, 4, 5, 6, 7, 0, 2, 1, 3, 4, 6, 5, 7, 0, 4, 1, 5, 2, 6, 3, 7];
  const v = new Float64Array(8);
  for (let k = 0; k < nz - 1; k++) { if (!(k & 7)) await breathe(); for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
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
  } }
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
  // Leva cada vértice à superfície e tira a normal do gradiente da SDF (sombreado liso).
  const P = new Float32Array(pos), N = new Float32Array(pos.length), e = h * 0.3;
  const grad = (x, y, z, o) => {
    const a = sdf(x + e, y - e, z - e), b = sdf(x - e, y - e, z + e), c = sdf(x - e, y + e, z - e), d = sdf(x + e, y + e, z + e);
    o[0] = a - b - c + d; o[1] = -a - b + c + d; o[2] = -a + b - c + d;
    const l = len3(o[0], o[1], o[2]) || 1; o[0] /= l; o[1] /= l; o[2] /= l;
  };
  const g = [0, 0, 0];
  for (let p = 0; p < P.length; p += 3) {
    if (!(p % 6000)) await breathe();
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

/* ---------- Estruturas: malha, vista da câmera e âncora do rótulo ---------- */
// view: [azimute (graus, de +Z para +X), polar (graus a partir de +Y), distância relativa]
const STRUCTS = {
  femur: { view: [-28, 70, 1], anchor: ['f', 0.4, 5.6, 1.9] },
  tibia: { view: [-24, 98, 1], anchor: ['t', 0.6, -7.4, 1.3] },
  fibula: { view: [-95, 92, 0.92], anchor: ['t', -3.35, -7.2, -1.75] },
  patela: { view: [-18, 78, 0.82], anchor: ['p', 0.3, 0.2, 0.8] },
  cartilagem: { view: [-140, 66, 0.82], anchor: ['f', 2.0, -1.3, -2.05] },
  'menisco-medial': { view: [55, 50, 0.72], anchor: ['t', 3.1, -2.3, 1.2] },
  'menisco-lateral': { view: [-60, 50, 0.72], anchor: ['t', -3.1, -2.3, 0.9] },
  lca: { view: [-74, 82, 0.7], anchor: ['band', 'lca'] },   // de lado (o côndilo lateral fica em raio X): o feixe inteiro, do côndilo à eminência
  lcp: { view: [112, 82, 0.72], anchor: ['band', 'lcp'] },
  lcm: { view: [88, 88, 0.86], anchor: ['band', 'lcm'] },
  lcl: { view: [-88, 88, 0.86], anchor: ['band', 'lcl'] },
  'tendao-patelar': { view: [-48, 90, 0.8], anchor: ['band', 'tendao-patelar'] },
};
const VIEWS = { front: [-12, 82], side: [-90, 86], back: [180, 82], home: [-20, 78] };

// Feixes de fibras: pontos de controle por referencial (f = fêmur, t = tíbia, p = patela).
const BANDS = {
  // rope: cordão de secção redonda; sem rope: faixa achatada com chanfro, largura na direção hint (referencial do rig).
  // taut: vai reto de uma inserção à outra e só é empurrado para fora dos ossos (cordão tenso que contorna a anatomia).
  // hug: a face larga deita na superfície do osso; wrap: além disso o feixe é puxado de volta à superfície (colateral medial).
  // rot: torção da secção ao longo do feixe (radianos); flare: alargamento nas inserções (leque).
  // Rodada 2 de anatomia: 'm' = ponto entre a 1ª e a última inserção (fração, desvio no rig); wProf/thProf = largura e
  // meia espessura ao longo do feixe; flush = encosta no osso sem a folga das cartilagens; noPushEnd = fração final que
  // não é empurrada (o tendão afunda na diáfise e some); push: false = cruzados, curva lisa sem empurrões (sem lasca).
  // As pontas ficam um pouco dentro do osso: o feixe nasce da inserção, sem tampa à mostra.
  // Rodada 3: pullFrom = fração a partir da qual o wrap puxa o feixe para o osso (o quadríceps não desce da patela até o
  // fêmur em Z); flatEnds = cordão achatado e mais largo nas inserções (LCL); edgeFade = bordas laterais em degradê.
  lca: { pts: [['f', -1.0, -0.05, -1.6], ['m', 0.5, -0.12, 0.05, -0.05], ['t', 0.12, -2.95, 0.84]], wProf: [0.36, 0.7, 0.86, 1.0, 0.9], thProf: [0.2, 0.34, 0.38, 0.32, 0.16], flare: 0.45, ne: 2.0, tip: 0.2, hint: [0, 0, 1], normal: [1, 0, 0], rot: 1.6, fan: true, push: false },
  lcp: { pts: [['f', 0.84, -0.78, 0.38], ['m', 0.5, 0.06, 0.1, 0.12], ['t', 0.04, -3.6, -2.2]], wProf: [1.05, 0.98, 1.0, 1.12, 1.32], thProf: [0.3, 0.4, 0.42, 0.38, 0.24], flare: 0.3, ne: 2.0, tip: 0.04, hint: [0, 0, 1], normal: [1, 0, 0], rot: -1.3, fan: true, push: false },
  lcm: { pts: [['f', 3.74, 0.7, -0.36], ['t', 3.2, -3.05, -0.3], ['t', 1.2, -7.4, 0.4]], wProf: [0.4, 0.86, 0.98, 0.9, 0.7, 0.4], thProf: [0.02, 0.09, 0.11, 0.1, 0.08, 0.02], ne: 2.2, tip: 0.18, flare: 0.08, hint: [0, 0, 1], taut: true, wrap: true, hug: true, flush: true, clear: -0.03 },
  lcl: { pts: [['f', -3.6, 0.5, -0.42], ['t', -3.78, -4.14, -2.04]], w: 0.48, flare: 0.25, ramp: 0.4, rope: true, flatEnds: true, hug: true, hint: [0, 0, 1], twist: 2.6, taut: true, flush: true, clear: 0.02, tip: 0.12 },
  'tendao-patelar': { pts: [['p', 0.02, -0.5, 0.02], ['t', 0.35, -5.3, 1.66]], wProf: [2.3, 2.25, 2.0, 1.75, 1.55, 1.45], thProf: [0.24, 0.3, 0.29, 0.26, 0.2, 0.06], ramp: 0.25, ne: 1.7, tip: 0.03, fiber: 0.2, flare: 0.05, hint: [1, 0, 0], taut: true, skipPat: true, soft: true, clear: 0.02 },   // nasce dentro do terço inferior da patela: sem topo cortado
  // quadríceps: largo e achatado no polo superior da patela; sobe colado à face anterior do fêmur como uma lâmina fina
  // (sem o vão que fazia 'dois tubos') e some em degradê junto com a diáfise (ver mats.quad)
  quad: { pts: [['p', 0, 1.45, 0.05], ['f', 0.06, 5.0, 2.6], ['f', 0.08, 8.7, 2.02]], wProf: [2.5, 2.35, 2.1, 1.9, 1.8], thProf: [0.3, 0.34, 0.27, 0.2, 0.16], ne: 1.8, tip: 0.03, flare: 0.04, fiber: 0.2, hint: [1, 0, 0], taut: true, wrap: true, pullFrom: 0.25, pullRamp: 0.55, edgeFade: true, skipPat: true, clear: 0.06 },
};
// perfil ao longo do feixe (amostras igualmente espaçadas, interpolação suave)
const prof = (a, u) => { const f = clamp01(u) * (a.length - 1), i = min(Math.floor(f), a.length - 2), t = f - i, s = t * t * (3 - 2 * t); return a[i] + (a[i + 1] - a[i]) * s; };

/* ---------- Material de ônix (v2, o mesmo do quadril): faixas com profundidade, luz que atravessa a pedra
   (clara nas bordas finas, mel no miolo, pela espessura medida na SDF), reflexo polido pequeno. Sem verniz nem
   iridescência, que davam cara de resina. Pontas cortadas com degradê curto e filete de titânio no plano (rodada 2). ---------- */
const NOISE = /* glsl */`
varying vec3 vObj; varying vec3 vNObj; varying vec3 vVdObj; varying float vThick; varying float vWy; varying float vOcc;
uniform float uLig, uSel, uHover, uGhost, uGhostEdge, uVeinAmt, uCutY, uCutDir, uScale, uSeed, uGlowAmt, uThick0, uDiff, uTau0, uDensK, uVeinW, uCloud, uRimK;
uniform vec3 uBandDir, uAxis, uGlow, uMint, uBrass, uCream, uHoney, uAmber, uSigma, uRimC;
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
`;
function onyxMaterial(THREE, o) {
  // Os parâmetros antigos (color, vein, glow, roughness, sheen...) continuam valendo e viram a paleta e a luz do ônix novo.
  const C = (c) => new THREE.Color(c);
  const lig = (o.sheen ?? 0) >= 1, soft = (o.sheen ?? 0) > 0 && !lig;
  const base = C(o.color), vein = C(o.vein);
  const m = new THREE.MeshPhysicalMaterial({
    color: '#ffffff', roughness: lig ? (o.roughness ?? 0.5) * 0.8 : (o.roughness ?? 0.4) * 0.26, metalness: 0, envMapIntensity: o.env ?? 0.7,
    sheen: o.sheen ?? 0, sheenColor: new THREE.Color('#f1f4f7'), sheenRoughness: 0.6, transparent: true, opacity: 1,
  });
  const u = {
    uLig: { value: lig ? 1 : 0 }, uSel: { value: 0 }, uHover: { value: 0 }, uGhost: { value: 0 }, uGhostEdge: { value: o.ghostEdge ?? 0.6 }, uVeinAmt: { value: lig ? 0.45 : o.veinAmt ?? 1 },
    uGlowAmt: { value: (o.glowAmt ?? 1) * (lig ? 0.6 : 1) },
    uCutY: { value: o.cutY ?? 999 }, uCutDir: { value: o.cutDir ?? 1 }, uScale: { value: lig ? 0.5 : o.scale ?? 0.5 }, uSeed: { value: o.seed ?? 0 },
    uBandDir: { value: new THREE.Vector3(...(o.bandDir || [1, 0, 0.42])).normalize() }, uThick0: { value: lig ? 0.35 : 0.6 }, uDiff: { value: lig ? 0.66 : soft ? 0.55 : 0.46 },
    uTau0: { value: 0.2 }, uDensK: { value: 0.6 }, uVeinW: { value: 0.02 }, uCloud: { value: lig ? 0.2 : 0.28 },
    uAxis: { value: new THREE.Vector3(...(o.axis || [0, 1, 0])).normalize() }, uRimK: { value: lig ? 0.22 : o.rimK ?? 0.75 }, uRimC: { value: C('#dbe7f1') },
    uGlow: { value: C(o.glow).multiplyScalar(lig ? 1.0 : 1.4) }, uMint: { value: C('#8db4d6') }, uBrass: { value: C('#b7bfc4') },
    uCream: { value: base.clone().lerp(C('#FFFDF8'), 0.4) }, uHoney: { value: o.honey ? C(o.honey) : base.clone().lerp(vein, lig ? 0.45 : 0.6) }, uAmber: { value: o.amber ? C(o.amber) : vein.clone().multiplyScalar(0.85) },
    uSigma: { value: new THREE.Vector3(...((o.iridescence ?? 0) > 0.5 ? [0.1, 0.14, 0.24] : soft ? [0.08, 0.16, 0.32] : [0.06, 0.12, 0.26])) },
  };
  m.userData.u = u;
  m.customProgramCacheKey = () => 'pastore-onyx-knee-4';
  m.userData.cut = (o.cutY ?? 999) < 900;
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
        float isCut = step(-0.02, uCutDir * (vObj.y - uCutY));
        float kAo = 1.0 - 0.62 * vOcc;
        float kCore = smoothstep(1.4, 4.0, kTh) * (1.0 - uLig);
        float kNv = clamp(abs(dot(kNo, kV)), 0.0, 1.0);
        vec3 kcol = mix(kStone * uDiff * 0.6 * kAo * (1.0 - 0.3 * kCore * kNv), uBrass, isCut);
        diffuseColor.rgb = mix(kcol, uMint * 0.85, uSel * 0.75);`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(clamp(roughnessFactor + 0.08 * kDens, 0.05, 1.0), 0.3, isCut);')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor = mix(metalnessFactor, 1.0, isCut);')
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
        totalEmissiveRadiance += (1.0 - isCut) * (1.0 - 0.78 * uSel) * uGlowAmt * kGlow;
        totalEmissiveRadiance += uMint * (uSel * (0.22 + 0.9 * kFres) + uHover * (0.06 + 0.55 * kFres));
        totalEmissiveRadiance = mix(totalEmissiveRadiance, vec3(0.78, 0.86, 0.95) * (0.08 + 0.9 * kFres), uGhost * 0.85);
        diffuseColor.a *= mix(1.0, 0.03 + uGhostEdge * kFres * kFres, uGhost);
        if (uCutY < 900.0) {
          // Corte de prancha: degradê curto e limpo até o plano, um filete fino de titânio no plano e a tampa polida translúcida.
          float kCd = uCutDir * (uCutY - vObj.y);
          if (kCd < -0.06) discard;                                 // feixes passam do plano: o corte os apara
          float kFw = max(fwidth(kCd), 1e-4);
          float kIgn = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
          float kFade = smoothstep(0.0, 1.1, kCd);
          float kA = mix(0.62, 1.0, kFade) + (kIgn - 0.5) * 0.03;
          float kLine = (1.0 - smoothstep(0.7, 1.7, kCd / kFw)) * (1.0 - isCut);
          totalEmissiveRadiance = mix(totalEmissiveRadiance, uBrass * 1.25, kLine * (1.0 - uGhost));
          diffuseColor.a *= mix(mix(kA, 0.55, isCut), 1.0, kLine);
        }`);
  };
  return m;
}
// Atributos de sombreamento para o material: espessura da peça (luz que atravessa) e oclusão (cantos fundos).
const THICK_STEPS = [0.18, 0.4, 0.7, 1.1, 1.6, 2.3, 3.2, 4.4];
async function shadeAttrs(P, N, sdf) {
  const T = new Float32Array(P.length / 3), O = new Float32Array(P.length / 3);
  for (let v = 0, p = 0; p < P.length; p += 3, v++) {
    if (!(v % 2000)) await breathe();
    let prev = 0, prevD = -0.05, t = 4.8;
    for (const st of THICK_STEPS) {
      const d = sdf(P[p] - N[p] * st, P[p + 1] - N[p + 1] * st, P[p + 2] - N[p + 2] * st);
      if (d > 0) { t = prev + (st - prev) * clamp01(-prevD / (d - prevD || 1)); break; }
      prev = st; prevD = d;
    }
    T[v] = max(t, 0.12);
    let o = 0;
    for (const [d, w] of [[0.3, 0.45], [0.75, 0.35], [1.5, 0.2]]) o += w * clamp01((d - sdf(P[p] + N[p] * d, P[p + 1] + N[p + 1] * d, P[p + 2] + N[p + 2] * d)) / d);
    O[v] = clamp01(o * 1.6);
  }
  return { T, O };
}

// Camada de cartilagem sobre a malha de um osso. A borda é recortada na curva de nível da máscara (cada triângulo
// cortado no ponto exato da aresta, sem degraus da grade); cada vértice sobe pela normal com espessura em rampa,
// de zero na borda (rente ao osso) até tMax no miolo.
function cartLayer(THREE, P, N, idx, occ, mask, tMax) {
  const TH = 0.12, nv = P.length / 3, M = new Float32Array(nv);
  for (let v = 0, p = 0; v < nv; v++, p += 3) M[v] = mask(P[p], P[p + 1], P[p + 2], N[p], N[p + 1], N[p + 2]);
  const pos = [], nor = [], tk = [], oc = [], out = [];
  const vmap = new Int32Array(nv).fill(-1), emap = new Map();
  const emit = (x, y, z, nx, ny, nz, m, o) => {
    const t = -0.012 + (tMax + 0.012) * Math.sqrt(sstep(TH, 0.85, m)), l = len3(nx, ny, nz) || 1;
    nx /= l; ny /= l; nz /= l;
    pos.push(x + nx * t, y + ny * t, z + nz * t); nor.push(nx, ny, nz); tk.push(max(t, 0)); oc.push(o);
    return pos.length / 3 - 1;
  };
  const vert = (v) => {
    if (vmap[v] < 0) { const p = v * 3; vmap[v] = emit(P[p], P[p + 1], P[p + 2], N[p], N[p + 1], N[p + 2], M[v], occ[v]); }
    return vmap[v];
  };
  const edge = (a, b) => {
    const key = a < b ? a * nv + b : b * nv + a;
    let i = emap.get(key);
    if (i === undefined) {
      const f = clamp01((TH - M[a]) / (M[b] - M[a] || 1e-6)), pa = a * 3, pb = b * 3, L = (k) => P[pa + k] + (P[pb + k] - P[pa + k]) * f, LN = (k) => N[pa + k] + (N[pb + k] - N[pa + k]) * f;
      i = emit(L(0), L(1), L(2), LN(0), LN(1), LN(2), TH, occ[a] + (occ[b] - occ[a]) * f);
      emap.set(key, i);
    }
    return i;
  };
  const poly = [];
  for (let i = 0; i < idx.length; i += 3) {
    const tri = [idx[i], idx[i + 1], idx[i + 2]];
    const inn = tri.map((v) => M[v] >= TH);
    if (!inn[0] && !inn[1] && !inn[2]) continue;
    poly.length = 0;
    for (let e = 0; e < 3; e++) {   // recorte de Sutherland-Hodgman pela curva de nível
      const a = tri[e], b = tri[(e + 1) % 3];
      if (inn[e]) poly.push(vert(a));
      if (inn[e] !== inn[(e + 1) % 3]) poly.push(edge(a, b));
    }
    for (let k = 1; k < poly.length - 1; k++) out.push(poly[0], poly[k], poly[k + 1]);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(nor), 3));
  g.setIndex(out);
  g.computeVertexNormals();   // a normal acompanha a rampa da borda
  // perto da borda, a normal volta à do osso: sem sombra dura onde a camada encosta
  const NN = g.attributes.normal.array;
  for (let v = 0; v < tk.length; v++) {
    const k = clamp01(tk[v] / tMax * 1.6), o = v * 3;
    const x = NN[o] * k + nor[o] * (1 - k), y = NN[o + 1] * k + nor[o + 1] * (1 - k), z = NN[o + 2] * k + nor[o + 2] * (1 - k);
    const l = len3(x, y, z) || 1; NN[o] = x / l; NN[o + 1] = y / l; NN[o + 2] = z / l;
  }
  g.setAttribute('aThick', new THREE.BufferAttribute(new Float32Array(tk.map((t) => 0.12 + 1.6 * t)), 1));
  g.setAttribute('aOcc', new THREE.BufferAttribute(new Float32Array(oc), 1));
  return g;
}

/* ---------- Utilidades ---------- */
const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const nextFrame = () => new Promise((r) => requestAnimationFrame(() => r()));
const phaseText = (d) => (d === 0 ? 'Joelho estendido' : d <= 40 ? 'Leve flexão' : d <= 100 ? 'Flexão, como ao sentar' : 'Flexão profunda, como ao agachar');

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
  const radios = $$('input[name="knee-structure"]');
  const panels = $$('[data-k-panel]');
  const clearBtn = $('[data-k-clear]');
  const viewport = $('[data-k-viewport]');
  // Celular: a lista de estruturas começa recolhida (a gaveta abre com um toque).
  const drawer = $('[data-k-drawer]');
  if (drawer && matchMedia('(max-width: 699px)').matches) drawer.open = false;
  const status = $('[data-k-status]');
  // Site enxuto (17/12/2026): no celular o goniômetro fica recolhido atrás de "Medir o movimento".
  const gTgl = $('[data-k-gonio-tgl]');
  gTgl?.addEventListener('click', () => { const on = !el.classList.contains('is-gonio'); el.classList.toggle('is-gonio', on); gTgl.setAttribute('aria-expanded', String(on)); });
  // Pacote 6 (03/12/2026): "Comece pelo que você sente". Cada sintoma escolhe a estrutura da lista; depois da escolha,
  // a ficha vem para a tela só quando está fora dela (como block: 'nearest', descontando o cabeçalho).
  const sints = $$('[data-k-sint]');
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

  // Lista e painéis (funciona com ou sem 3D).
  // Região viva só com o nome da estrutura (o painel inteiro não é lido a cada troca).
  const announce = document.createElement('p');
  announce.className = 'sr-only'; announce.setAttribute('role', 'status');
  el.append(announce);
  const showPanel = (key, fromList = false) => {
    panels.forEach((p) => p.classList.toggle('is-active', p.dataset.kPanel === (key || 'intro')));
    if (clearBtn) clearBtn.hidden = !key;
    el.dataset.kSelected = key || '';
    sints.forEach((b) => b.setAttribute('aria-pressed', String(!!key && b.dataset.kSint === key)));
    if (fromList && key && !matchMedia('(max-width: 699px)').matches) revealPanel(panels.find((x) => x.dataset.kPanel === key));
    const name = key && radios.find((r) => r.value === key)?.closest('label')?.querySelector('.knee3d__name')?.firstChild?.textContent.trim();
    announce.textContent = name ? `${name}: detalhes logo abaixo da lista` : '';
    // Celular, escolha pela lista: com o 3D, a página sobe até o modelo (quem escolheu vê a estrutura acender e a câmera
    // girar até ela) e o chip 'Ver ficha' leva à ficha; sem o 3D, desce até a ficha, logo abaixo da lista.
    if (fromList && key && matchMedia('(max-width: 699px)').matches) {
      const live = el.dataset.kMode === '3d' && viewport;
      const target = live ? viewport : panels.find((p) => p.dataset.kPanel === key);
      requestAnimationFrame(() => target?.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: live ? 'start' : 'nearest' }));
      el.__kChip?.(live ? key : null);
    } else if (fromList) el.__kChip?.(null);
  };
  // Toque no próprio modelo (el.__kCanvasPick): não rola até a ficha; quem tocou fica vendo a estrutura acender e a câmera
  // ir até ela, e o chip 'Ver ficha' (criado no build) leva à ficha. A rolagem automática fica só para a escolha pela lista.
  radios.forEach((r) => r.addEventListener('change', () => { if (r.checked) { const fromModel = !!el.__kCanvasPick; showPanel(r.value, !fromModel && !el.__kSintPick); api?.select(r.value); } }));
  const clear = () => { radios.forEach((r) => { r.checked = false; }); showPanel(null); el.__kChip?.(null); api?.select(null); };
  clearBtn?.addEventListener('click', () => { clear(); radios[0]?.focus(); });
  showPanel(radios.find((r) => r.checked)?.value);
  sints.forEach((b) => b.addEventListener('click', () => {
    const r = radios.find((x) => x.value === b.dataset.kSint);
    if (!r) return;
    if (!r.checked) { el.__kSintPick = true; try { r.checked = true; r.dispatchEvent(new Event('change', { bubbles: true })); } finally { el.__kSintPick = false; } }
    el.__kChip?.(null);
    revealPanel(panels.find((x) => x.dataset.kPanel === r.value));
  }));

  if (!hasWebGL2()) { el.dataset.kMode = 'static'; return; }

  const start = async (pedido = false) => {
    el.dataset.kMode = 'loading';
    if (status) status.textContent = 'Montando o modelo 3D';
    try {
      api = await build(el, { reduce, status, pedido });
      const show = async () => {
        const cur0 = radios.find((r) => r.checked)?.value;
        if (cur0) api.select(cur0, { instant: true });   // a câmera já no enquadramento final antes de o canvas aparecer
        await nextFrame(); await nextFrame(); // o pôster só sai depois do primeiro quadro desenhado
        el.dataset.kMode = '3d';
        // O gancho público passa pela lista: marca o rádio, abre a ficha e acende a estrutura, como um toque.
        el.knee3d = { ...api, select: (k, o) => {
          const r = radios.find((x) => x.value === k);
          radios.forEach((x) => { x.checked = x === r; });
          showPanel(r ? k : null);
          api.select(r ? k : null, o);
        } };
        if (status) status.textContent = '';
      };
      // 3D leve: a sonda achou a placa lenta demais (< 15 fps). O modelo fica pronto atrás da gravura e só aparece pelo "Ver em 3D".
      if (api.nivel === 'gravura') {
        const b = api; api = null; el.dataset.kMode = 'static'; if (status) status.textContent = '';
        el.knee3d = { ...el.knee3d, nivel: b.nivel, sondaFps: b.sondaFps, _three: b._three };   // testes: o nível e a medida da sonda
        if (P.oferecer3d?.(el, $('[data-k-open]'), () => { api = b; return show().then(() => { viewport?.focus({ preventScroll: true }); return true; }).catch((err) => { el.dataset.kMode = 'static'; console.warn('[knee3d] ficou a gravura estática:', err); return false; }); })) return;
        api = b;
      }
      await show();
      return true;
    } catch (err) {
      el.dataset.kMode = 'static';
      if (status) status.textContent = '';
      console.warn('[knee3d] ficou a gravura estática:', err);
      return false;
    }
  };

  // 3D leve (docs/site-enxuto.md): WebGL sem placa de vídeo (renderização por software). O three.js nem baixa; fica a
  // gravura com "Ver em 3D", e o 3D só monta se a pessoa pedir (já na densidade 1).
  if (!reduce && typeof P.gpuLenta === 'function' && P.gpuLenta() && P.oferecer3d(el, $('[data-k-open]'), async () => { const ok = await start(true); if (ok) viewport?.focus({ preventScroll: true }); return ok; })) {
    el.knee3d = { start };
    return;
  }
  if (reduce) {
    const open = $('[data-k-open]');
    if (open) {
      open.hidden = false;
      open.addEventListener('click', async () => { open.hidden = true; await start(true); viewport?.focus({ preventScroll: true }); }, { once: true });
    }
    el.knee3d = { start };
    return;
  }
  await start();
}

async function build(el, { reduce, status, pedido = false }) {
  const [THREE, { OrbitControls }] = await Promise.all([
    import(`${VENDOR}three.module.min.js`),
    import(`${VENDOR}three-addons/OrbitControls.js`),
  ]);
  const $ = (s) => el.querySelector(s);
  const $$ = (s) => [...el.querySelectorAll(s)];
  const viewport = $('[data-k-viewport]');
  const overlay = $('[data-k-overlay]');
  const coarse = matchMedia('(pointer: coarse)').matches;
  const debug = /[?&]debug\b/.test(location.search), debugBands = debug;
  const radios = $$('input[name="knee-structure"]');
  const NAMES = Object.fromEntries(radios.map((r, i) => [r.value, { n: i + 1, name: r.closest('label').querySelector('.knee3d__name').childNodes[0].textContent.trim() }]));

  /* Renderizador */
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
  const maxDpr = coarse ? 1.5 : 1.25;   // 3D leve: desktop limitado a 1,25 nos cinco módulos
  let dpr = Math.min(window.devicePixelRatio || 1, maxDpr);
  renderer.setPixelRatio(dpr);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.0;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.setClearColor(0x000000, 0);
  const canvas = renderer.domElement;
  canvas.className = 'knee3d__canvas';
  canvas.setAttribute('aria-hidden', 'true');

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(28, 1, 1, 200);

  // Ambiente: estúdio procedural (caixas de luz frias, filete azul), só para reflexos.
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envScene = new THREE.Scene();
  envScene.background = new THREE.Color('#0b1b2a');
  const panel = (w, h, rgb, p, look = [0, 0, 0]) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(...rgb), side: THREE.DoubleSide }));
    m.position.set(...p); m.lookAt(...look); envScene.add(m);
  };
  // poucas fontes pequenas e fortes: o reflexo na pedra polida fica nítido e pequeno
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
  const key = new THREE.DirectionalLight(0xf1f4f7, 2.1); key.position.set(12, 9, 6); scene.add(key);
  // contraluz em titânio e um filete azul mais fraco do outro lado
  const rim = new THREE.DirectionalLight(0x9aa6ae, 1.5); rim.position.set(-10, 5, -10); scene.add(rim);
  const rim2 = new THREE.DirectionalLight(0x8db4d6, 0.35); rim2.position.set(10, 2, -8); scene.add(rim2);
  const bounce = new THREE.DirectionalLight(0xc9dbea, 0.55); bounce.position.set(0, -9, 6); scene.add(bounce);

  /* Hierarquia: rig (referencial do fêmur) > tíbia (gira em X) e patela */
  const rig = new THREE.Group(); scene.add(rig);
  const tibiaG = new THREE.Group(); rig.add(tibiaG);
  const patG = new THREE.Group(); rig.add(patG);
  const bandG = new THREE.Group(); rig.add(bandG);

  /* Materiais */
  // Ônix branco-mel do balcão: base clara, veios mel finos, polimento suave (menos brilho de plástico)
  const BONE = { color: '#F7F3EA', vein: '#D6C29E', honey: '#E8CB98', amber: '#B98C55', glow: '#FFEBD0', roughness: 0.36, clearcoat: 0.55, veinAmt: 0.7, iridescence: 0.15 };
  const mats = {
    // sementes escolhidas para a pose de capa: sem mancha escura no côndilo nem "olho" de faixas na tíbia
    femur: onyxMaterial(THREE, { ...BONE, cutY: FEMUR_CUT, cutDir: 1, seed: 15.6 }),
    tibia: onyxMaterial(THREE, { ...BONE, cutY: TIBIA_CUT, cutDir: -1, seed: 15.6 }),
    fibula: onyxMaterial(THREE, { ...BONE, cutY: FIBULA_CUT, cutDir: -1, seed: 5.7 }),
    patela: onyxMaterial(THREE, { ...BONE, seed: 8.3, scale: 0.8 }),
    cartilagem: onyxMaterial(THREE, { ghostEdge: 0.25, color: '#F4F0E6', vein: '#DDD3BE', glow: '#FFF3E0', veinAmt: 0.35, roughness: 0.2, glowAmt: 0.85, rimK: 0.45, scale: 1.1 }),   // marfim leitoso, um pouco mais frio que o osso
    'menisco-medial': onyxMaterial(THREE, { color: '#EEE2C8', vein: '#C9AE84', glow: '#FFDDAA', veinAmt: 0.7, scale: 1.2, roughness: 0.35, sheen: 0.6 }),
    'menisco-lateral': onyxMaterial(THREE, { color: '#EEE2C8', vein: '#C9AE84', glow: '#FFDDAA', veinAmt: 0.7, scale: 1.2, roughness: 0.35, sheen: 0.6, seed: 2 }),
  };
  const LIG = { ghostEdge: 0.12, color: '#F3EEE4', vein: '#D8CBB0', glow: '#FFF0D8', veinAmt: 0.3, scale: 1.6, roughness: 0.5, sheen: 1, iridescence: 0.2 };
  for (const k of ['lca', 'lcp', 'lcm', 'lcl', 'tendao-patelar', 'quad']) mats[k] = onyxMaterial(THREE, { ...LIG, seed: k.length * 1.7 });
  // Tendão do quadríceps: some em degradê junto com a diáfise, sem plano de corte nem filete de titânio (antes era cortado
  // reto no topo com aro de metal e o fêmur parecia "dois tubos"). O ajuste é só um acréscimo ao shader do ônix, depois
  // dele, no fim do fragmento; a função do material não muda.
  {
    const qm = mats.quad, prev = qm.onBeforeCompile, key = qm.customProgramCacheKey();
    qm.customProgramCacheKey = () => `${key}-qfade`;
    qm.onBeforeCompile = (s, r) => {
      prev(s, r);
      // vW: posição na largura (atributo aW); as bordas laterais também somem em degradê (sem aresta reta de lâmina)
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float aW;\nvarying float vQy;\nvarying float vW;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvQy = position.y; vW = aW;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vQy;\nvarying float vW;')
        .replace('#include <opaque_fragment>', `#include <opaque_fragment>\ngl_FragColor.a *= (1.0 - smoothstep(${(FEMUR_CUT - 2.6).toFixed(2)}, ${(FEMUR_CUT - 0.5).toFixed(2)}, vQy)) * (1.0 - smoothstep(0.42, 0.98, abs(vW)));`);
    };
  }

  /* Raio X: material leve (só a borda acesa) usado nas peças que saem de foco; evita sombrear camadas transparentes com o material físico */
  const ghostMats = {};
  const CUTS = { femur: [FEMUR_CUT, 1], tibia: [TIBIA_CUT, -1], fibula: [FIBULA_CUT, -1], quad: [FEMUR_CUT - 0.6, 1] };
  for (const k of Object.keys(mats)) {
    const edge = ['femur', 'tibia', 'fibula', 'patela'].includes(k) ? 0.55 : k === 'cartilagem' ? 0.3 : k.startsWith('menisco') ? 0.4 : 0.3;
    const [cutY, cutDir] = CUTS[k] || [999, 1];
    ghostMats[k] = new THREE.ShaderMaterial({
      uniforms: { uAmt: { value: 0 }, uHov: { value: 0 }, uEdge: { value: edge }, uCol: { value: new THREE.Color('#dbe7f1') }, uMint: { value: new THREE.Color('#8db4d6') }, uCutY: { value: cutY }, uCutDir: { value: cutDir } },
      vertexShader: 'varying vec3 vN; varying vec3 vV; varying float vY; void main() { vec4 mv = modelViewMatrix * vec4(position, 1.0); vN = normalize(normalMatrix * normal); vV = -mv.xyz; vY = position.y; gl_Position = projectionMatrix * mv; }',
      fragmentShader: ['uniform float uAmt, uHov, uEdge, uCutY, uCutDir; uniform vec3 uCol, uMint; varying vec3 vN; varying vec3 vV; varying float vY;',
        'void main() { float f = 1.0 - abs(dot(normalize(vN), normalize(vV))); f *= f;',
        '  float e = smoothstep(0.0, 1.0, clamp(uCutDir * (uCutY - vY) / 2.6, 0.0, 1.0));',
        '  vec3 c = mix(uCol, uMint, uHov) * (0.22 + 0.95 * f); gl_FragColor = vec4(c, (0.025 + uEdge * f + uHov * 0.15) * uAmt * e);',
        '#include <tonemapping_fragment>', '#include <colorspace_fragment>', '}'].join('\n'),
      transparent: true, depthWrite: false,
    });
  }
  const addGhost = (m, k) => { const g = new THREE.Mesh(m.geometry, ghostMats[k]); g.renderOrder = 3; g.raycast = () => {}; g.frustumCulled = m.frustumCulled; m.add(g); };

  /* Malhas procedurais (uma por quadro, para não travar a página) */
  const fine = coarse || innerWidth < 700 ? 1.3 : 1;
  const parts = [
    ['femur', femurBone, [-4.35, -2.7, -2.9], [4.55, 9.15, 2.8], 0.12, rig, [femCartMask, 0.22, [[-4.35, -2.7, -2.9], [4.55, 3.0, 2.8], 0.085]]],
    ['tibia', tibiaBone, [-4.15, -9.65, -3.15], [4.25, -1.9, 2.75], 0.12, tibiaG, [tibCartMask, 0.2, [[-4.15, -3.7, -3.15], [4.25, -1.9, 2.75], 0.065]]],
    ['fibula', fibulaBone, [-4.55, -9.45, -3.0], [-2.25, -2.95, -0.8], 0.09, tibiaG],
    ['menisco-medial', menM, [-0.1, -3.1, -2.9], [4.2, -1.75, 2.35], 0.045, tibiaG],
    ['menisco-lateral', menL, [-4.0, -3.05, -2.35], [0.1, -1.75, 1.65], 0.045, tibiaG],
    ['patela', patellaBone, [-2.3, -2.4, -1.3], [2.3, 2.5, 1.2], 0.07, patG, [patCartMask, 0.26]],
  ];
  const meshes = [];
  const t0 = performance.now();
  const addMesh = (k, g, parent) => {
    g.computeBoundingSphere();
    const m = new THREE.Mesh(g, mats[k]);
    m.userData.key = k;
    addGhost(m, k);
    parent.add(m); meshes.push(m);
  };
  for (const [k, sdf, lo, hi, h, parent, cart] of parts) {
    const { P: pos, N: nor, idx } = await surfaceNets(sdf, lo, hi, h * fine);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    g.setIndex(new THREE.BufferAttribute(idx, 1));
    const sh = await shadeAttrs(pos, nor, sdf);
    g.setAttribute('aThick', new THREE.BufferAttribute(sh.T, 1));
    g.setAttribute('aOcc', new THREE.BufferAttribute(sh.O, 1));
    addMesh(k, g, parent);
    if (cart && cart[2]) {
      // cartilagem numa grade mais fina só na região articular: a borda da camada não herda os degraus da grade do osso
      const c = await surfaceNets(sdf, cart[2][0], cart[2][1], cart[2][2] * fine), co = await shadeAttrs(c.P, c.N, sdf);
      addMesh('cartilagem', cartLayer(THREE, c.P, c.N, c.idx, co.O, cart[0], cart[1]), parent);
    } else if (cart) addMesh('cartilagem', cartLayer(THREE, pos, nor, idx, sh.O, cart[0], cart[1]), parent);
    await nextFrame();
  }
  const buildMs = performance.now() - t0;

  /* Cinemática */
  // A patela corre presa à superfície do fêmur: sulco da tróclea até ~90° e, depois, entre os côndilos até 130°. A tabela
  // (de 5 em 5°: flexão, x, y, z, giro da patela em graus) foi resolvida fora, na própria SDF do fêmur
  // (qa/work-joelho-r3/gen-pat.mjs): a patela gira 0,8 x a flexão, assenta no sulco (o x que a deixa mais funda) e a face
  // articular fica a 4,2 mm do osso, de modo que as duas cartilagens se tocam (sem vão escuro). Mudou o fêmur ou a
  // patela? Gere a tabela de novo.
  const PAT_TRACK = [[0,-0.2,1.067,3.38,0],[5,-0.2,0.813,3.382,4],[10,-0.2,0.564,3.364,8],[15,-0.2,0.322,3.33,12],[20,-0.203,0.087,3.283,16],[25,-0.217,-0.139,3.224,20],[30,-0.237,-0.358,3.155,24],[35,-0.245,-0.574,3.102,28],[40,-0.248,-0.785,3.04,32],[45,-0.249,-0.991,2.967,36],[50,-0.25,-1.193,2.885,40],[55,-0.25,-1.392,2.795,44],[60,-0.25,-1.585,2.694,48],[65,-0.253,-1.771,2.58,52],[70,-0.268,-1.949,2.453,56],[75,-0.287,-2.106,2.301,60],[80,-0.295,-2.259,2.146,64],[85,-0.298,-2.401,1.981,68],[90,-0.299,-2.535,1.81,72],[95,-0.3,-2.658,1.631,76],[100,-0.3,-2.768,1.442,80],[105,-0.303,-2.864,1.247,84],[110,-0.318,-2.947,1.045,88],[115,-0.337,-3,0.833,92],[120,-0.346,-3.048,0.622,96],[125,-0.349,-3.081,0.407,100],[130,-0.35,-3.1,0.191,104]];
  const patPose = (deg) => {
    const f = clamp(deg, 0, 130) / 5, i = min(Math.floor(f), PAT_TRACK.length - 2), t = f - i, a = PAT_TRACK[i], b = PAT_TRACK[i + 1];
    const L = (k) => a[k] + (b[k] - a[k]) * t;
    return { pos: [L(1), L(2), L(3)], rot: L(4) * DEG };
  };

  /* Feixes: cada ligamento ou tendão é um tubo liso (achatado com chanfro, ou redondo no cordão), com estrias leves
     na normal e pontas arredondadas e fechadas (sem as fibras soltas que serrilhavam as pontas). */
  const S = 40, R = 20;
  const bands = {};
  for (const [k, def] of Object.entries(BANDS)) {
    const vCount = S * R + 2;
    const g = new THREE.BufferGeometry();
    const dyn = (n) => new THREE.BufferAttribute(new Float32Array(vCount * n), n).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('position', dyn(3)); g.setAttribute('normal', dyn(3)); g.setAttribute('aThick', dyn(1));
    g.setAttribute('aOcc', new THREE.BufferAttribute(new Float32Array(vCount), 1));
    if (def.edgeFade) {   // posição na largura (-1 a 1) de cada vértice do anel: o shader apaga as bordas laterais
      const ne = def.ne ?? 2.4, aW = new Float32Array(vCount);
      for (let i = 0; i < S; i++) for (let r = 0; r < R; r++) { const c = cos((r / R) * Math.PI * 2); aW[i * R + r] = Math.sign(c) * Math.pow(abs(c), 2 / ne); }
      g.setAttribute('aW', new THREE.BufferAttribute(aW, 1));
    }
    const idx = [];
    for (let i = 0; i < S - 1; i++) for (let r = 0; r < R; r++) {
      const a = i * R + r, b = i * R + ((r + 1) % R), c = a + R, d = b + R;
      idx.push(a, b, c, b, d, c);
    }
    for (let r = 0; r < R; r++) { const n = (r + 1) % R; idx.push(S * R, n, r, S * R + 1, (S - 1) * R + r, (S - 1) * R + n); }
    g.setIndex(idx);
    const m = new THREE.Mesh(g, mats[k]);
    m.userData.key = k === 'quad' ? null : k;
    m.frustumCulled = false;
    addGhost(m, k);
    bandG.add(m);
    if (k !== 'quad') meshes.push(m);
    bands[k] = { def, g, m, center: new THREE.Vector3(), total: idx.length };
  }

  let flexDeg = 15;
  const tibM = new THREE.Matrix4(), patM = new THREE.Matrix4();
  const tmpV = new THREE.Vector3();
  const toRig = (spec) => {
    tmpV.set(spec[1], spec[2], spec[3]);
    if (spec[0] === 't') tmpV.applyMatrix4(tibM); else if (spec[0] === 'p') tmpV.applyMatrix4(patM);
    return [tmpV.x, tmpV.y, tmpV.z];
  };
  // Distância aos ossos no referencial do rig (para afastar as fibras das superfícies).
  const invT = new THREE.Matrix4(), invP = new THREE.Matrix4(), q = new THREE.Vector3();
  const boneDist = (x, y, z) => {
    // flush (colaterais): a superfície do próprio osso, sem a folga das cartilagens (nada de vão de ar)
    const flush = bandCtx?.flush;
    let d = femurRaw(x, y, z) - (y < 3 && !flush ? 0.22 : 0);
    q.set(x, y, z).applyMatrix4(invT);
    // tendão patelar (soft): passa à frente da gordura de Hoffa, sem contornar a borda do platô nem os cornos dos meniscos
    const soft = bandCtx?.soft;
    d = min(d, tibiaRaw(q.x, q.y, q.z) + (soft ? 0.12 : flush ? 0 : -0.15));
    if (q.x < -1.8 && q.y < -3.0) d = min(d, fibulaBone(q.x, q.y, q.z));
    if (!soft && q.y > -3.3 && q.y < -1.4) d = min(d, menM(q.x, q.y, q.z) + 0.05, menL(q.x, q.y, q.z) + 0.05);
    q.set(x, y, z).applyMatrix4(invP);
    if (q.lengthSq() < 16 && !bandCtx?.skipPat) d = min(d, patellaBone(q.x, q.y, q.z));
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
  const updateBand = (b) => {
    const { def, g } = b;
    bandCtx = def;
    const C = def.pts.map((sp) => (sp[0] === 'm' ? null : toRig(sp)));
    const C0 = C[0], C1 = C[C.length - 1];
    def.pts.forEach((sp, i) => { if (sp[0] === 'm') C[i] = [0, 1, 2].map((k) => C0[k] + (C1[k] - C0[k]) * sp[1] + sp[2 + k]); });
    const half = def.rope ? def.w * 0.5 : def.thProf ? max(...def.thProf) : def.th ?? 0.18;
    const need = half + (def.clear ?? 0.15);
    const pushTo = S - 1 - Math.round((S - 1) * (def.noPushEnd ?? 0));
    let pts;
    if (def.taut) {
      // tenso: reto de uma inserção à outra; só é empurrado para fora (alisa entre as passadas e termina empurrando)
      pts = [];
      const segs = C.length - 1;
      for (let s = 0; s < S; s++) { const u = (s / (S - 1)) * segs, i = min(Math.floor(u), segs - 1), t = u - i, A = C[i], Z = C[i + 1]; pts.push([A[0] + (Z[0] - A[0]) * t, A[1] + (Z[1] - A[1]) * t, A[2] + (Z[2] - A[2]) * t]); }
      // a folga cresce a partir das inserções (o feixe nasce da superfície, sem degrau perto do osso)
      // wrap: também puxa de volta os pontos que ficaram longe da superfície (o feixe deita no osso)
      const pushAll = (pull) => { for (let s = 1; s < min(S - 1, pushTo); s++) {
        const p = pts[s], nd = need * smooth01(min(s, S - 1 - s) / (S * (def.ramp ?? 0.16))), d = boneDist(p[0], p[1], p[2]);
        // pullRamp: o puxão entra aos poucos ao longo do feixe (o quadríceps desce da patela para a diáfise sem dobra em Z)
        const pw = pull && s >= pullS ? (def.pullRamp ? smooth01((s - pullS) / ((S - 1) * def.pullRamp)) : 1) : 0;
        if (d < nd || (pw > 0 && d < nd + 1.2)) { gradB(p[0], p[1], p[2], gtmp); const m = (nd - d) * (d < nd ? 1 : pw); p[0] += gtmp[0] * m; p[1] += gtmp[1] * m; p[2] += gtmp[2] * m; }
      } };
      const smoothAll = (k) => { for (let s = 1; s < S - 1; s++) for (let c = 0; c < 3; c++) pts[s][c] = pts[s][c] * (1 - k) + (pts[s - 1][c] + pts[s + 1][c]) * k * 0.5; };
      // empurra e alisa em passadas curtas e alternadas: a curva contorna o osso sem quinas (sem "canudo dobrado")
      const pull = !!def.wrap, pullS = Math.round((S - 1) * (def.pullFrom ?? 0));
      for (let it = 0; it < 6; it++) { pushAll(pull && it > 1); smoothAll(0.5); smoothAll(0.5); }
      pushAll(pull); smoothAll(0.25); pushAll(false);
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
    const ne = def.rope ? 2 : def.ne ?? 2.4, stripes = def.rope ? 9 : max(6, Math.round((def.w ?? def.wProf[0]) * 6));
    let prevW = null;
    const T = [0, 0, 0], W = [0, 0, 0], B = [0, 0, 0], h = def.hint || [1, 0, 0];
    for (let s = 0; s < S; s++) {
      const a = pts[max(s - 1, 0)], c = pts[min(s + 1, S - 1)], p = pts[s];
      T[0] = c[0] - a[0]; T[1] = c[1] - a[1]; T[2] = c[2] - a[2];
      let l = len3(...T) || 1; T[0] /= l; T[1] /= l; T[2] /= l;
      let hx = h[0], hy = h[1], hz = h[2];
      if (def.normal) {
        // largura = T x normal fixa (lado do osso): estável em qualquer flexão (com a dica fixa, o feixe virava de topo ao dobrar)
        const n = def.normal; hx = T[1] * n[2] - T[2] * n[1]; hy = T[2] * n[0] - T[0] * n[2]; hz = T[0] * n[1] - T[1] * n[0];
        if (len3(hx, hy, hz) < 0.2) { hx = h[0]; hy = h[1]; hz = h[2]; }
      } else if (def.hug) {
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
      let aw = (def.wProf ? prof(def.wProf, u) : def.w + ((def.wEnd ?? def.w) - def.w) * u) * 0.5 * flare * (0.35 + 0.65 * dome);
      let bw = (def.rope ? aw : def.thProf ? max(0.012, prof(def.thProf, u)) : half) * (0.35 + 0.65 * dome) / (def.fan ? Math.sqrt(flare) : 1);   // leque: mais largo e mais fino na inserção
      if (def.flatEnds) { const en = Math.pow(1 - sin(Math.PI * u), 2); aw *= 1 + 0.75 * en; bw *= 1 - 0.6 * en; }   // cordão que se achata na inserção
      const ang = (def.twist || 0) * u;
      if (def.rot) {   // torção real da secção (as fibras do cruzado giram cerca de 90° entre as inserções)
        const ra = def.rot * (u - 0.5), c = cos(ra), sn = sin(ra);
        for (let i = 0; i < 3; i++) { const w = W[i], bb = B[i]; W[i] = w * c + bb * sn; B[i] = bb * c - w * sn; }
      }
      for (let r = 0; r < R; r++) {
        const th = (r / R) * Math.PI * 2, cr = cos(th), sr = sin(th);
        const ex = Math.sign(cr) * Math.pow(abs(cr), 2 / ne), ey = Math.sign(sr) * Math.pow(abs(sr), 2 / ne);
        const o = (s * R + r) * 3;
        pos[o] = p[0] + W[0] * aw * ex + B[0] * bw * ey; pos[o + 1] = p[1] + W[1] * aw * ex + B[1] * bw * ey; pos[o + 2] = p[2] + W[2] * aw * ex + B[2] * bw * ey;
        // normal da superelipse + estrias leves (fibras) que correm ao longo do feixe (em hélice no cordão)
        const gx = Math.sign(cr) * Math.pow(abs(cr), 2 - 2 / ne) / aw, gy = Math.sign(sr) * Math.pow(abs(sr), 2 - 2 / ne) / bw;
        const gl = Math.hypot(gx, gy) || 1, st = (def.fiber ?? 0.13) * sin(th * stripes + ang * 3);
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
    if (debugBands) b.debug = { pat: patG.position.toArray().map((v) => +v.toFixed(2)), rot: +(patG.rotation.x / DEG).toFixed(1), flex: flexDeg, C, pts: pts.filter((_, i) => i % 5 === 0).map((p) => p.map((v) => +v.toFixed(2))) };
  };

  /* Arco de titânio do goniômetro, no lado de fora do joelho */
  const ARC_R = 6.5, ARC_X = -5.4;
  const arcPts = (from, to, n) => { const a = []; for (let i = 0; i <= n; i++) { const t = (from + (to - from) * (i / n)) * DEG; a.push(new THREE.Vector3(ARC_X, -ARC_R * cos(t), -ARC_R * sin(t))); } return a; };
  // o arco não grava profundidade e é desenhado antes: o osso sempre passa por cima dele
  const brassMat = new THREE.MeshStandardMaterial({ color: '#b7bfc4', metalness: 1, roughness: 0.32, envMapIntensity: 1.1, transparent: true, depthWrite: false });
  const mintMat = new THREE.MeshBasicMaterial({ color: '#8db4d6', transparent: true, opacity: 0.9, toneMapped: false, depthWrite: false });
  const arcG = new THREE.Group(); rig.add(arcG);
  arcG.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(arcPts(0, 130, 64)), 128, 0.03, 6), brassMat));
  for (let a = 0; a <= 130; a += 10) {
    const major = a % 30 === 0, l = major ? 0.7 : 0.38, t = a * DEG;
    const tick = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, l, 5), brassMat);
    tick.position.set(ARC_X, -(ARC_R + l / 2) * cos(t), -(ARC_R + l / 2) * sin(t));
    tick.rotation.x = t;
    arcG.add(tick);
  }
  const sweepGeo = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(arcPts(0, 130, 130)), 260, 0.06, 6);
  const sweep = new THREE.Mesh(sweepGeo, mintMat); arcG.add(sweep);
  const sweepPerDeg = (sweepGeo.index.count / 130);
  const bead = new THREE.Mesh(new THREE.SphereGeometry(0.16, 16, 12), mintMat); arcG.add(bead);
  arcG.traverse((o) => { o.renderOrder = -1; });

  const applyFlex = (deg) => {
    flexDeg = clamp(deg, 0, 130);
    const th = flexDeg * DEG;
    rig.rotation.x = -th / 2;
    tibiaG.rotation.x = th;
    const pose = patPose(flexDeg);
    patG.position.set(...pose.pos); patG.rotation.x = pose.rot;
    tibiaG.updateMatrix(); patG.updateMatrix();
    tibM.copy(tibiaG.matrix); patM.copy(patG.matrix);
    invT.copy(tibM).invert(); invP.copy(patM).invert();
    for (const b of Object.values(bands)) updateBand(b);
    if (selected) updateDim();
    sweep.geometry.setDrawRange(0, Math.round(sweepPerDeg * flexDeg / 6) * 6);
    bead.position.set(ARC_X, -ARC_R * cos(th), -ARC_R * sin(th));
    centerTarget();
  };

  /* Câmera e controles */
  const controls = new OrbitControls(camera, canvas);
  controls.enableZoom = false; controls.enablePan = false;
  controls.enableDamping = true; controls.dampingFactor = 0.08; controls.rotateSpeed = 0.75;
  controls.minPolarAngle = 22 * DEG; controls.maxPolarAngle = 150 * DEG;
  const target0 = new THREE.Vector3();
  // Alvo da câmera: centro da caixa dos ossos na pose atual (em flexão funda o modelo não fica num canto do quadro),
  // um pouco acima do centro, para sobrar espaço entre o topo do modelo e a barra de vistas.
  const boneBox = new THREE.Box3(), boxC = new THREE.Vector3();
  const centerTarget = () => {
    rig.updateMatrixWorld(true);
    boneBox.makeEmpty();
    for (const m of meshes) if (['femur', 'tibia', 'fibula', 'patela'].includes(m.userData.key)) boneBox.expandByObject(m);
    boneBox.getCenter(boxC);
    target0.set(boxC.x * 0.5, boxC.y + 1.0, boxC.z);
  };
  let baseDist = 46;
  const sph = new THREE.Spherical();
  const setCam = (az, pol, dist, tgt) => {
    sph.set(dist, pol, az);
    camera.position.setFromSpherical(sph).add(tgt);
    controls.target.copy(tgt);
    camera.lookAt(tgt);
  };

  let exploring = !coarse;
  const exploreBtn = $('[data-k-explore]');
  const setExplore = (on) => {
    exploring = on;
    controls.enabled = on;
    canvas.style.touchAction = on ? 'none' : 'pan-y';
    viewport.classList.toggle('is-exploring', on && coarse);
    if (exploreBtn) { exploreBtn.setAttribute('aria-pressed', String(on)); $('[data-k-explore-label]').textContent = on ? 'Concluir' : 'Explorar em 3D'; }
  };
  setExplore(exploring);
  if (coarse && exploreBtn) { exploreBtn.hidden = false; exploreBtn.addEventListener('click', () => { setExplore(!exploring); stopIdle(); }); }

  viewport.prepend(canvas);
  viewport.tabIndex = 0;

  /* Estado de seleção, fantasma e animações */
  let selected = null, hovered = null;
  const matState = new Map();
  for (const [k, m] of Object.entries(mats)) matState.set(m, { key: k, sel: 0, selT: 0, hov: 0, hovT: 0, op: 0, opT: 0, intro: 1 });
  const isSoft = (k) => !['femur', 'tibia', 'fibula', 'patela'].includes(k);
  let isolateSet = null;
  // 0 = sólido; 1 = raio X (só a borda acesa).
  const ghostFor = (k) => {
    if (isolateSet) return isolateSet.has(k) ? 0 : 1;
    if (!selected || k === selected) return 0;
    // Fora de foco tudo vira raio X (material leve), inclusive o tendão do quadríceps (antes ficava meio sólido e
    // parecia uma lâmina solta acima da patela).
    return 1;
  };
  const dimOf = new Map(), dimTmp = new THREE.Vector3(), dimA = new THREE.Vector3();
  const updateDim = () => {
    dimOf.clear();
    if (!selected || flexDeg <= 90) return;
    scene.updateMatrixWorld();
    anchorWorld(selected, dimA);
    for (const m of meshes) {
      const k = m.userData.key; if (!k || k === selected) continue;
      m.geometry.boundingSphere || m.geometry.computeBoundingSphere();
      dimTmp.copy(m.geometry.boundingSphere.center).applyMatrix4(m.matrixWorld);
      const f = clamp(1 - (dimTmp.distanceTo(dimA) - 4) / 7, 0.3, 1);
      dimOf.set(k, min(dimOf.get(k) ?? 1, f));
    }
  };
  const refreshTargets = () => {
    for (const st of matState.values()) { st.selT = st.key === selected ? 1 : 0; st.hovT = st.key === hovered && hovered !== selected ? 1 : 0; st.opT = ghostFor(st.key); }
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
  const anchorWorld = (key, out) => {
    const a = STRUCTS[key].anchor;
    if (a[0] === 'band') return out.copy(bands[a[1]].center).applyMatrix4(rig.matrixWorld);
    out.set(a[1], a[2], a[3]);
    if (a[0] === 't') out.applyMatrix4(tibiaG.matrixWorld); else if (a[0] === 'p') out.applyMatrix4(patG.matrixWorld); else out.applyMatrix4(rig.matrixWorld);
    return out;
  };
  const wTmp = new THREE.Vector3();
  const goTo = (key, instant) => {
    scene.updateMatrixWorld();
    if (!key) { flyTo(VIEWS.home[0] * DEG, VIEWS.home[1] * DEG, baseDist, target0, instant); return; }
    const [az, pol0, dr] = STRUCTS[key].view;
    // Aproxima pouco e mira só em parte na estrutura: o modelo inteiro continua dentro da moldura. Com o joelho muito
    // dobrado, mira no centro da caixa do modelo dobrado (target0) e olha mais de lado (de cima vira um bolo).
    const deep = flexDeg > 90, pol = deep ? max(pol0, 76) : pol0, wA = deep ? 0.2 : 0.35;
    const tgt = anchorWorld(key, wTmp).clone().multiplyScalar(wA).add(target0.clone().multiplyScalar(1 - wA));
    flyTo(az * DEG, pol * DEG, baseDist * Math.max(dr, 0.92), tgt, instant);
  };

  /* Sobreposição: pinos numerados e rótulo de atlas */
  overlay.innerHTML = `<svg class="knee3d__leader" aria-hidden="true"><polyline points=""/><circle r="3.5"/></svg>
    <div class="knee3d__pins">${Object.keys(STRUCTS).map((k) => `<button type="button" class="knee3d__pin" tabindex="-1" data-k-pin="${k}" aria-hidden="true"><span>${NAMES[k]?.n ?? ''}</span><em>${NAMES[k]?.name ?? ''}</em></button>`).join('')}</div>
    <p class="knee3d__label"><span class="knee3d__label-fig"></span><em class="knee3d__label-name"></em></p>`;
  const pinEls = Object.fromEntries($$('[data-k-pin]').map((b) => [b.dataset.kPin, b]));
  const leader = $('.knee3d__leader'), leaderLine = leader.querySelector('polyline'), leaderDot = leader.querySelector('circle');
  const label = $('.knee3d__label');
  // Chip 'Ver ficha' (celular): aparece quando a escolha vem do toque no modelo; leva à ficha da estrutura.
  const chip = document.createElement('button');
  chip.type = 'button'; chip.className = 'knee3d__chip'; chip.hidden = true;
  chip.innerHTML = 'Ver ficha <span aria-hidden="true">↓</span>';
  viewport.append(chip);
  const narrow = matchMedia('(max-width: 699px)');
  // com o chip à vista, a faixa livre de baixo para o rótulo fica acima dele (no celular estreito o rótulo cobria o chip)
  let chipBand = 0;
  el.__kChip = (k) => { chip.hidden = !(k && narrow.matches); chip.dataset.k = k || ''; chipBand = chip.hidden ? 0 : viewport.clientHeight - chip.offsetTop + 10; };
  chip.addEventListener('click', () => { const p = el.querySelector(`[data-k-panel="${chip.dataset.k}"]`); chip.hidden = true; p?.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' }); });
  const pick = (k) => {
    const r = radios.find((x) => x.value === k);
    if (r && !r.checked) { el.__kCanvasPick = true; try { r.checked = true; r.dispatchEvent(new Event('change', { bubbles: true })); } finally { el.__kCanvasPick = false; } }
    if (r) el.__kChip(k);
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

  let W = 1, H = 1, labelSize = [160, 34], bandTop = 14, bandBot = 64;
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
        // A etiqueta nunca cruza a linha: se o ponto fica embaixo dela, a etiqueta sobe (ou desce) e a linha chega na vertical.
        const under = x > lx - 14 && x < lx + lw + 14;
        let ly = clamp(y - (W < 520 ? 70 : 54), 14, H - lh - 64);
        if (W < 520) {
          // visor estreito: a etiqueta fica numa faixa livre (logo abaixo das vistas, ou acima do botão de baixo), longe
          // da estrutura; perto do ponto ela cobria o próprio ligamento
          ly = y - 36 > bandTop + lh ? bandTop : H - lh - max(bandBot, chip.hidden ? 0 : chipBand);
        } else if (under) { ly = y - lh - 44 >= 14 ? y - lh - 44 : min(y + 44, H - lh - 14); }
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
    label.querySelector('.knee3d__label-fig').textContent = `${NAMES[k].n}. `;
    label.querySelector('.knee3d__label-name').textContent = NAMES[k].name;
    labelSize = [label.offsetWidth, label.offsetHeight]; // mede uma vez (ler no laço forçaria layout a cada quadro)
    // faixas livres do visor estreito: abaixo da barra de vistas e acima do botão "Explorar em 3D"
    const vr = viewport.getBoundingClientRect(), tb = tools && !tools.hidden ? tools.getBoundingClientRect() : null;
    const eb = exploreBtn && !exploreBtn.hidden ? exploreBtn.getBoundingClientRect() : null;
    bandTop = tb ? max(14, tb.bottom - vr.top + 10) : 14;
    bandBot = eb ? max(14, vr.bottom - eb.top + 10) : 14;
  };

  /* Seleção */
  // Pose de leitura: ao escolher estas estruturas com o joelho muito dobrado, ele volta até este ângulo (o cruzado
  // anterior visto de topo a 130° vira duas bolinhas). A câmera já mira na pose final.
  const POSE = { lca: 35, lcp: 35, 'menisco-medial': 20, 'menisco-lateral': 20, lcm: 40, lcl: 40, cartilagem: 60 };
  let flexTween = null;
  const prepFlex = (to, instant) => {
    if (to == null || abs(to - flexDeg) < 0.5) return null;
    const from = flexDeg;
    flexAnim = null;
    applyFlex(to);                       // pose final: o alvo da câmera é calculado nela
    if (instant || reduce) { flexTween = null; paintGonio(); return null; }
    flexTween = { t0: performance.now(), from, to, dur: 950 };
    return from;
  };
  const undoFlex = (from) => { if (from != null) applyFlex(from); };
  const select = (key, { instant } = {}) => {
    selected = key && STRUCTS[key] ? key : null;
    const back = selected && flexDeg > (POSE[selected] ?? 999) ? prepFlex(POSE[selected], instant) : null;
    if (selected) $$('[data-k-view]').forEach((x) => x.setAttribute('aria-pressed', 'false'));   // a câmera vai para a vista da estrutura
    if (!selected) chip.hidden = true;
    setLabel(selected);
    updateDim();
    refreshTargets();
    goTo(selected, instant);
    undoFlex(back);
    stopIdle();
  };

  /* Ponteiro: toque/clique seleciona, passar o mouse realça */
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
  const hit = (cx, cy) => {
    const r = canvas.getBoundingClientRect();
    ndc.set(((cx - r.left) / r.width) * 2 - 1, -((cy - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    const list = ray.intersectObjects(meshes, false);
    if (!list.length) return null;
    // Prefere a estrutura em foco e, depois, a mais próxima que não esteja apagada.
    const vis = list.filter((h) => (matState.get(h.object.material)?.opT ?? 0) < 0.5);
    return ((vis[0] || list[0]).object.userData.key) || null;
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

  // Teclado no visualizador: setas giram, Enter/Espaço volta à vista inteira.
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
  const tools = $('[data-k-tools]'); if (tools) tools.hidden = false;
  $$('[data-k-view]').forEach((b) => b.addEventListener('click', () => {
    stopIdle();
    const [az, pol] = VIEWS[b.dataset.kView];
    $$('[data-k-view]').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
    flyTo(az * DEG, pol * DEG, selected ? camera.position.distanceTo(controls.target) : baseDist, selected ? controls.target.clone() : target0.clone(), false);
  }));
  $('[data-k-reset]')?.addEventListener('click', () => {
    $$('[data-k-view]').forEach((x) => x.setAttribute('aria-pressed', 'false'));
    radios.forEach((r) => { r.checked = false; });
    panelsReset();
    const back = prepFlex(15);           // "Ver inteiro" volta também a flexão (antes ficava em 130°)
    select(null);
    undoFlex(back);
  });
  const panelsReset = () => { $$('[data-k-panel]').forEach((p) => p.classList.toggle('is-active', p.dataset.kPanel === 'intro')); const c = $('[data-k-clear]'); if (c) c.hidden = true; el.dataset.kSelected = ''; };

  /* Goniômetro */
  const gonio = $('[data-k-gonio]'); if (gonio) gonio.hidden = false;
  const range = $('[data-k-range]'), degOut = $('[data-k-deg]'), phaseEl = $('[data-k-phase]');
  if (range) range.disabled = false;   // o goniômetro já vem no HTML (reserva o espaço); a régua só responde com o 3D pronto
  const arm = $('[data-k-arm]'), sweepPath = $('[data-k-sweep]'), dial = $('[data-k-dial]');
  const paintGonio = (announce = true) => {
    const d = Math.round(flexDeg);
    if (range && +range.value !== d) range.value = String(d);
    range?.style.setProperty('--p', `${(flexDeg / 130 * 100).toFixed(1)}%`);
    if (announce && range && range.dataset.kLast !== String(d)) { range.dataset.kLast = String(d); range.setAttribute('aria-valuetext', `${d} ${d === 1 ? 'grau' : 'graus'}, ${phaseText(d).toLowerCase()}`); }
    if (degOut) degOut.textContent = `${d}°`;
    if (phaseEl) phaseEl.textContent = phaseText(d);
    arm?.setAttribute('transform', `rotate(${flexDeg.toFixed(1)} 100 100)`);
    if (sweepPath) {
      const t = flexDeg * DEG, x = 100 - sin(t) * 64, y = 100 + cos(t) * 64;
      sweepPath.setAttribute('d', flexDeg < 0.5 ? 'M100 164' : `M100 164 A64 64 0 0 1 ${x.toFixed(2)} ${y.toFixed(2)}`);
    }
  };
  let flexAnim = null;
  // Ao passar de 60° sem estrutura escolhida, a câmera desliza para a vista lateral, a que mostra a flexão
  // (de frente, o joelho dobrado vira um bolo visto pelo eixo do fêmur).
  const sideAssist = (was) => {
    if (selected || was > 60 || flexDeg <= 60) return;
    const s = new THREE.Spherical().setFromVector3(camera.position.clone().sub(controls.target));
    if (abs(sin(s.theta)) > 0.8) return;
    const az = (sin(s.theta) > 0.2 ? -VIEWS.side[0] : VIEWS.side[0]) * DEG;
    $$('[data-k-view]').forEach((x) => x.setAttribute('aria-pressed', String(x.dataset.kView === 'side' && az < 0)));
    flyTo(az, VIEWS.side[1] * DEG, baseDist, target0.clone(), false);
  };
  const setFlex = (deg, user = true) => {
    if (user) { flexAnim = null; flexTween = null; stopIdle(); }
    const was = flexDeg;
    applyFlex(deg); paintGonio();
    sideAssist(was);
    if (!selected && !fly) setCam(sph.setFromVector3(camera.position.clone().sub(controls.target)).theta, sph.phi, sph.radius, target0);
    invalidate();
  };
  range?.addEventListener('input', () => setFlex(+range.value));
  if (dial) {
    let dragging = false, last = flexDeg;
    const fromPointer = (e) => {
      const r = dial.getBoundingClientRect();
      const dx = (e.clientX - r.left) / r.width * 200 - 100, dy = (e.clientY - r.top) / r.height * 200 - 100;
      let a = atan2(-dx, dy) / DEG;
      if (a < 0) a = last > 65 ? 130 : 0;
      a = clamp(a, 0, 130); last = a;
      setFlex(a);
    };
    const grip = dial.querySelector('[data-k-arm]');
    grip.style.cursor = 'grab';
    dial.addEventListener('pointerdown', (e) => { dragging = true; dial.setPointerCapture(e.pointerId); fromPointer(e); e.preventDefault(); });
    dial.addEventListener('pointermove', (e) => { if (dragging) fromPointer(e); });
    const end = () => { dragging = false; };
    dial.addEventListener('pointerup', end); dial.addEventListener('pointercancel', end);
    dial.style.touchAction = 'none';
  }
  const playBtn = $('[data-k-play]');
  if (playBtn && !reduce) {
    playBtn.hidden = false;
    playBtn.addEventListener('click', () => { stopIdle(); flexTween = null; flexAnim = { t0: performance.now(), from: flexDeg, dur: 5200 }; invalidate(); });
  }

  /* Laço de render sob demanda: só desenha quando algo muda e só com a seção visível */
  let visible = true, running = false, needs = true, quiet = 0, idle = false, idleT0 = performance.now();
  let introT0 = 0;   // sem abertura animada: o modelo nasce igual à gravura que ele substitui
  const stopIdle = () => { idle = false; };
  // Nada é desenhado antes de os shaders ficarem prontos (um render antes disso compilaria tudo de uma vez, travando).
  let shadersReady = false;
  const invalidate = () => { needs = true; if (shadersReady && !running && visible && !document.hidden) { running = true; warmT = 0; requestAnimationFrame(frame); } };
  // warmT: início da corrida atual de quadros; o 1º segundo (compilação dos shaders, retomada) não entra na medida.
  let warmT = 0, good = 0, measureFrom = Infinity;
  let dpr0 = dpr;   // 3D leve: a sonda pode baixar para 1 (e aí a adaptação abaixo não sobe mais)
  const setDpr = (v) => { dpr = v >= dpr0 ? dpr0 : Math.round(v * 4) / 4; renderer.setPixelRatio(dpr); resize(); };
  let fpsEl = null, fpsN = 0, fpsT = performance.now(), slow = 0, frames = 0;
  if (debug) { fpsEl = document.createElement('p'); fpsEl.className = 'knee3d__debug'; viewport.append(fpsEl); }
  const sphNow = new THREE.Spherical(), camDir = new THREE.Vector3();

  function frame(now) {
    if (!visible || document.hidden) { running = false; return; }
    let active = false;
    // Abertura: ossos acendem, cartilagem e meniscos chegam, fibras crescem, o joelho dobra de leve.
    if (introT0) {
      const t = (now - introT0) / 2600;
      for (const st of matState.values()) {
        const delay = ['femur', 'tibia', 'fibula', 'patela'].includes(st.key) ? 0 : st.key.startsWith('menisco') || st.key === 'cartilagem' ? 0.22 : 0.4;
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
    if (flexTween) {
      const t = clamp((now - flexTween.t0) / flexTween.dur, 0, 1);
      applyFlex(flexTween.from + (flexTween.to - flexTween.from) * ease(t)); paintGonio(t >= 1);
      if (t >= 1) flexTween = null;
      active = true;
    }
    if (flexAnim) {
      const t = clamp((now - flexAnim.t0) / flexAnim.dur, 0, 1);
      const peak = 125;
      const deg = t < 0.5 ? flexAnim.from + (peak - flexAnim.from) * ease(t * 2) : peak + (flexAnim.from - peak) * ease((t - 0.5) * 2);
      const was = flexDeg;
      applyFlex(deg); paintGonio(t >= 1);
      sideAssist(was);
      if (!selected && !fly) { sphNow.setFromVector3(camera.position.clone().sub(controls.target)); setCam(sphNow.theta, sphNow.phi, sphNow.radius, target0); }
      if (t >= 1) flexAnim = null;
      active = true;
    }
    if (idle && now - idleT0 > 25000) idle = false;
    if (idle && !fly) {
      // Balanço lento antes da primeira interação.
      // parado no ângulo da gravura enquanto ela se dissolve; o balanço entra devagar depois
      const t = max(0, (now - idleT0) / 1000 - 1.2), k = smooth01(t / 2.5);
      setCam(VIEWS.home[0] * DEG + k * 0.26 * sin(t * 0.33), VIEWS.home[1] * DEG + k * 0.05 * sin(t * 0.21), baseDist, target0);
      active = true;
    }
    for (const [m, st] of matState) {
      const sp = reduce ? 1 : 0.14;
      st.sel += (st.selT - st.sel) * sp; st.hov += (st.hovT - st.hov) * sp; st.op += (st.opT - st.op) * sp;
      if (abs(st.selT - st.sel) > 0.002 || abs(st.opT - st.op) > 0.002 || abs(st.hovT - st.hov) > 0.002) active = true;
      m.userData.u.uSel.value = st.sel; m.userData.u.uHover.value = st.hov;
      m.opacity = st.intro * (1 - st.op);
      m.transparent = true;   // sempre na mesma fila: evita uma segunda versão (opaca) de cada shader
      m.depthWrite = st.op < 0.5 && st.intro > 0.85;
      m.visible = st.intro > 0.005 && st.op < 0.985;
      const gm = ghostMats[st.key];
      gm.uniforms.uAmt.value = st.op * st.intro * (dimOf.get(st.key) ?? 1); gm.uniforms.uHov.value = st.hov;
      gm.visible = st.op > 0.015 && st.intro > 0.005;
    }
    for (const mesh of meshes) mesh.renderOrder = (matState.get(mesh.material)?.op ?? 0) < 0.5 ? 0 : 2;
    bands.quad.m.renderOrder = matState.get(mats.quad).op < 0.5 ? 0 : 2;
    if (controls.enabled && controls.update()) active = true;
    // O arco de titânio só aparece quando a câmera olha de lado (de frente ele vira um risco).
    camDir.copy(camera.position).sub(controls.target).normalize();
    const side = clamp((abs(camDir.x) - 0.8) / 0.12, 0, 1) * (matState.get(mats.femur).intro);
    brassMat.opacity = side; mintMat.opacity = side * 0.9; arcG.visible = side > 0.01;
    if (active || needs) {
      renderer.render(scene, camera);
      updateOverlay();
      needs = false; quiet = 0;
      frames++;
      // Desempenho: mede só quadros contínuos (animação ativa), nunca antes de o modelo assentar (2,5 s depois da
      // troca da gravura: compilação, envio das malhas e o pico da carga não contam) e sempre com 1 s de aquecimento
      // em cada corrida. Dois segundos seguidos abaixo de 45 fps baixam a densidade 0,25 por vez (até 1); quatro
      // segundos folgados (≥ 58 fps) sobem 0,25. Quando a cena para, o último quadro sai na densidade original.
      if (!warmT) warmT = now;
      if (!active || now - warmT < 1000 || now < measureFrom) { fpsN = 0; fpsT = now; }
      else {
        fpsN++;
        if (now - fpsT > 1000) {
          const fps = (fpsN * 1000) / (now - fpsT);
          if (fpsEl) fpsEl.textContent = `${fps.toFixed(0)} fps · ${renderer.info.render.triangles} triângulos · ${renderer.info.render.calls} chamadas · dpr ${dpr} · malha ${buildMs.toFixed(0)} ms`;
          if (fps < 45) {
            good = 0;
            if (dpr > 1 && ++slow >= 2) { setDpr(max(1, dpr - 0.25)); slow = 0; warmT = now; }
          } else {
            slow = 0;
            if (dpr < dpr0 && fps >= 58 && ++good >= 4) { setDpr(min(dpr0, dpr + 0.25)); good = 0; warmT = now; }
          }
          fpsN = 0; fpsT = now;
        }
      }
    } else quiet++;
    if (quiet > 20) {
      running = false;
      if (dpr < dpr0) setDpr(dpr0);   // ocioso: um quadro nítido na densidade original
      return;
    }
    requestAnimationFrame(frame);
  }

  /* Tamanho, visibilidade e perda de contexto */
  const resize = () => {
    const r = viewport.getBoundingClientRect();
    W = max(1, r.width); H = max(1, r.height);
    renderer.setSize(W, H, false);
    camera.aspect = W / H;
    arcG.scale.setScalar(clamp(camera.aspect * 0.95, 0.72, 1));   // o arco de titânio cabe no visor estreito
    // Enquadra a altura do modelo (~20 unidades) e, em telas estreitas, a largura.
    const vFov = camera.fov * DEG, half = Math.tan(vFov / 2);
    const needH = 12.6 / half, needW = 8.4 / (half * camera.aspect);   // folga de ~24 px entre o topo do modelo e a barra de vistas
    const nd = max(needH, needW) * (camera.aspect < 0.85 ? 1.12 : 1);   // visor em retrato: margem para a barra de vistas e o botão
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
  canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); el.dataset.kMode = 'static'; running = false; visible = false; });

  /* Começo */
  applyFlex(15);
  centerTarget();
  setCam(VIEWS.home[0] * DEG, VIEWS.home[1] * DEG, baseDist, target0);
  resize();
  setCam(VIEWS.home[0] * DEG, VIEWS.home[1] * DEG, baseDist, target0);
  paintGonio();
  // Compila os shaders antes de trocar a gravura pelo modelo (em paralelo, quando o navegador permite), para a troca
  // e o primeiro arraste não engasgarem.
  // compileAsync usa KHR_parallel_shader_compile: o Direct3D compila e liga os programas fora da thread principal e a
  // página segue respondendo (antes, a compilação do ônix era uma tarefa única de ~1,1 s). A gravura fica até isso acabar.
  try {
    await yieldNow();
    if (renderer.compileAsync) await renderer.compileAsync(scene, camera);
    else renderer.compile(scene, camera);
  } catch { /* segue sem aquecer */ }
  shadersReady = true;
  measureFrom = performance.now() + 2500;
  idleT0 = performance.now();   // o balanço começa do zero na troca: o 1º quadro coincide com a gravura
  setCam(VIEWS.home[0] * DEG, VIEWS.home[1] * DEG, baseDist, target0);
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
    band: (k) => bands[k].debug,
    isolate: (keys) => { isolateSet = keys ? new Set(keys) : null; refreshTargets(); },
    setFlex: (d) => setFlex(d),
    view: (name) => $(`[data-k-view="${name}"]`)?.click(),
    stopIdle,
    seed: (k, v) => { mats[k].userData.u.uSeed.value = v; invalidate(); },   // testes: escolher a semente das faixas de cada peça
    // câmera livre para testes: azimute e polar em graus, distância relativa, alvo opcional no mundo
    cam: (az, pol, dr = 1, tgt) => { stopIdle(); fly = null; setCam(az * DEG, pol * DEG, baseDist * dr, tgt ? new THREE.Vector3(...tgt) : target0.clone()); invalidate(); },
    info: () => ({ az: +(new THREE.Spherical().setFromVector3(camera.position.clone().sub(controls.target)).theta / DEG).toFixed(1), exploring, frames, visible, running, hidden: document.hidden, W, H, triangles: renderer.info.render.triangles, calls: renderer.info.render.calls, programs: renderer.info.programs?.length, buildMs, dpr, flex: flexDeg, selected }),
    pins: () => {
      scene.updateMatrixWorld();
      const out = {};
      for (const k of Object.keys(STRUCTS)) { anchorWorld(k, proj).project(camera); out[k] = [+((proj.x * 0.5 + 0.5) * 100).toFixed(2), +((-proj.y * 0.5 + 0.5) * 100).toFixed(2)]; }
      return out;
    },
    still: async (w = 1200, h = 1300) => {
      stopIdle(); select(null, { instant: true });
      for (const st of matState.values()) { st.intro = 1; st.op = st.opT = 0; st.sel = 0; st.hov = 0; }
      for (const b of Object.values(bands)) b.g.setDrawRange(0, Infinity);
      introT0 = 0;
      const prev = [W, H, dpr];
      renderer.setPixelRatio(1); renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix();
      const half = Math.tan(camera.fov * DEG / 2);
      setCam(VIEWS.home[0] * DEG, VIEWS.home[1] * DEG, max(12.6 / half, 8.4 / (half * camera.aspect)), target0);
      for (const m of matState.keys()) { m.opacity = 1; m.depthWrite = true; m.visible = true; m.userData.u.uSel.value = 0; m.userData.u.uHover.value = 0; m.userData.u.uGhost.value = 0; }
      renderer.render(scene, camera);
      const url = canvas.toDataURL('image/png');
      const pins = {};
      scene.updateMatrixWorld();
      for (const k of Object.keys(STRUCTS)) { anchorWorld(k, proj).project(camera); pins[k] = [+((proj.x * 0.5 + 0.5) * 100).toFixed(2), +((-proj.y * 0.5 + 0.5) * 100).toFixed(2)]; }
      renderer.setPixelRatio(prev[2]); resize();
      return { url, pins };
    },
  };
}
