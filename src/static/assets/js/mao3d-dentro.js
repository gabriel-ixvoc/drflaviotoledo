/* Laboratório: a mão "por dentro". Estruturas internas esquemáticas (ossos, nervo, tendões, polias, fáscia, cisto),
   todas procedurais, em gravura (azul-noite, hachura e contorno azul claro), e uma animação curta em loop para cada
   condição. A pele, a malha das pregas e as estruturas dos dedos deformam juntas por cinemática simples (rotação em
   cada articulação, com pesos suaves calculados pela posição). Tudo em coordenadas canônicas (polegar em +x); o grupo
   das estruturas é espelhado em x (MIRROR), como a pele. Ilustração esquemática, fora de escala. */
let THREE;   // recebido de montaDentro (Three.js é carregado sob demanda pelo componente)

const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len = a => Math.hypot(a[0], a[1], a[2]);
const nrm = a => mul(a, 1 / (len(a) || 1));
const rad = d => d * Math.PI / 180;
const V3 = a => new THREE.Vector3(a[0], a[1], a[2]);
const onda = (t, T) => 0.5 - 0.5 * Math.cos(2 * Math.PI * (t % T) / T);   // 0 → 1 → 0, suave
const eio = x => x * x * (3 - 2 * x);
function distSeg(p, a, b) { const ab = sub(b, a); const t = clamp(dot(sub(p, a), ab) / dot(ab, ab), 0, 1); return len(sub(p, add(a, mul(ab, t)))); }
function distPoli(p, pts) { let m = Infinity; for (let i = 0; i < pts.length - 1; i++) m = Math.min(m, distSeg(p, pts[i], pts[i + 1])); return m; }
function rot(v, J, a, th) {   // Rodrigues, em lugar
  const c = Math.cos(th), s = Math.sin(th);
  let x = v[0], y = v[1], z = v[2];
  if (J) { x -= J[0]; y -= J[1]; z -= J[2]; }
  const d = (a[0] * x + a[1] * y + a[2] * z) * (1 - c);
  const rx = x * c + (a[1] * z - a[2] * y) * s + a[0] * d;
  const ry = y * c + (a[2] * x - a[0] * z) * s + a[1] * d;
  const rz = z * c + (a[0] * y - a[1] * x) * s + a[2] * d;
  v[0] = rx + (J ? J[0] : 0); v[1] = ry + (J ? J[1] : 0); v[2] = rz + (J ? J[2] : 0);
}

export const TEXTOS_DENTRO = {
  'tunel-do-carpo': { fig: 'O túnel do carpo por dentro',
    texto: 'O nervo mediano (traço claro) passa junto com os tendões flexores por baixo do ligamento do punho. Quando o espaço diminui, o nervo é comprimido e os dedos que ele alcança podem formigar.' },
  'dedo-em-gatilho': { fig: 'O dedo em gatilho por dentro',
    texto: 'O tendão que dobra o dedo desliza por baixo de uma polia na base do dedo. Um espessamento no tendão pode prender na entrada dessa polia: o dedo fica dobrado e solta de uma vez.' },
  'de-quervain': { fig: 'De Quervain por dentro',
    texto: 'Dois tendões do polegar passam juntos por um túnel na lateral do punho. Com a bainha inflamada e mais grossa, dobrar o polegar e inclinar o punho para o lado do mínimo costuma doer.' },
  'rizartrose': { fig: 'A rizartrose por dentro',
    texto: 'A base do polegar se apoia num osso do punho, o trapézio. Com o desgaste, a cartilagem (camada clara) afina, os ossos ficam mais próximos e a base do polegar pode se deslocar um pouco.' },
  'dupuytren': { fig: 'Dupuytren por dentro',
    texto: 'Sob a pele da palma há uma lâmina fina de tecido, a fáscia. Na contratura de Dupuytren, ela forma nódulos e cordões que encurtam e, aos poucos, podem puxar o dedo para dentro.' },
  'cisto-sinovial': { fig: 'O cisto sinovial por dentro',
    texto: 'O cisto é uma bolsa com líquido ligada à cápsula da articulação por um pedículo fino. Ele pode aumentar e diminuir com o tempo.' },
};

export function montaDentro({ THREE: T, naPele, DEDOS, POLEGAR, MIRROR, uPele, geoPele, geoTracos, grupo, braco = null }) {
  THREE = T;
  /* ---------- pose e cadeias (dedos, polegar, punho) ---------- */
  const pose = { dedos: { 2: [0, 0, 0], 3: [0, 0, 0], 4: [0, 0, 0], 5: [0, 0, 0] }, polegar: [0, 0, 0], punho: 0, bojo: null };
  const zeraPose = () => { for (const k in pose.dedos) pose.dedos[k] = [0, 0, 0]; pose.polegar = [0, 0, 0]; pose.punho = 0; pose.bojo = null; };
  const CAD = [];
  DEDOS.forEach(D => {
    const lat = [Math.cos(D.s), -Math.sin(D.s), 0];
    CAD.push({ id: D.id, poli: D.pts, raio: D.r[0], J: [D.pts[0], D.pts[1], D.pts[2]], d: [D.dirs[0], D.dirs[0], D.dirs[1]],
      lim: [[-0.06, 0.06], [-0.035, 0.035], [-0.03, 0.03]], eixo: [lat, lat, lat], ang: () => pose.dedos[D.id] });
  });
  const Pp = POLEGAR.pts;
  const t0 = nrm(sub(Pp[1], Pp[0])), t1 = nrm(sub(Pp[2], Pp[1])), t2 = nrm(sub(Pp[3], Pp[2]));
  const nTh = nrm([-0.62, 0.05, 0.78]), nCmc = nrm([-0.75, -0.05, 0.65]), foraTh = nrm([0.62, -0.05, -0.78]);
  CAD.push({ id: 1, poli: Pp, raio: 0.10, J: [Pp[0], Pp[1], Pp[2]], d: [t0, t0, t1], lim: [[0.0, 0.16], [-0.04, 0.04], [-0.035, 0.035]],
    eixo: [nrm(cross(t0, nCmc)), nrm(cross(t1, nTh)), nrm(cross(t2, nTh))], ang: () => pose.polegar });

  function pesosDe(p) {
    const ds = CAD.map(c => distPoli(p, c.poli));
    const c = [];
    CAD.forEach((C, i) => {
      let m = 1 - smooth(C.raio * 1.25, C.raio * 2.3, ds[i]); if (m <= 0.001) return;
      let outro = Infinity; ds.forEach((d, j) => { if (j !== i && d < outro) outro = d; });
      m *= smooth(0, 0.04, outro - ds[i]); if (m <= 0.001) return;
      const w = C.J.map((J, k) => m * smooth(C.lim[k][0], C.lim[k][1], dot(sub(p, J), C.d[k])));
      if (w[0] + w[1] + w[2] > 0.001) c.push([i, w[0], w[1], w[2]]);
    });
    return { c, ww: smooth(-0.10, 0.12, p[1]) };
  }
  const ativa = i => { const A = CAD[i].ang(); return A[0] || A[1] || A[2]; };
  function aplica(p, n, pw, pele) {
    for (const [i, w0, w1, w2] of pw.c) {
      const C = CAD[i], A = C.ang(), ws = [w0, w1, w2];
      for (let k = 2; k >= 0; k--) {
        const th = rad(A[k]) * ws[k]; if (Math.abs(th) < 1e-5) continue;
        rot(p, C.J[k], C.eixo[k], th); if (n) rot(n, null, C.eixo[k], th);
      }
    }
    if (pose.punho && pw.ww > 0) { const th = rad(pose.punho) * pw.ww; rot(p, [0, 0, 0], [0, 0, 1], th); if (n) rot(n, null, [0, 0, 1], th); }
    if (pele && pose.bojo && n) {
      const b = pose.bojo, dx = p[0] - b.c[0], dy = p[1] - b.c[1], dz = p[2] - b.c[2];
      const g = Math.exp(-(dx * dx + dy * dy + dz * dz) / (b.r * b.r)) * b.k;
      p[0] += n[0] * g; p[1] += n[1] * g; p[2] += n[2] * g;
    }
  }
  const deformaPonto = p => { const q = p.slice(); aplica(q, null, pesosDe(p), false); return q; };

  /* geometria deformável: guarda a base canônica e os pesos de cada vértice */
  function deformavel(geo, espelhada, pele) {
    const pa = geo.attributes.position, na = geo.attributes.normal, N = pa.count, sx = espelhada ? MIRROR : 1;
    const base = new Float32Array(N * 3), baseN = new Float32Array(N * 3), pesos = new Array(N);
    const porCadeia = CAD.map(() => []);
    for (let i = 0; i < N; i++) {
      base[i * 3] = sx * pa.getX(i); base[i * 3 + 1] = pa.getY(i); base[i * 3 + 2] = pa.getZ(i);
      baseN[i * 3] = sx * na.getX(i); baseN[i * 3 + 1] = na.getY(i); baseN[i * 3 + 2] = na.getZ(i);
      pesos[i] = pesosDe([base[i * 3], base[i * 3 + 1], base[i * 3 + 2]]);
      pesos[i].c.forEach(([ci]) => porCadeia[ci].push(i));
    }
    return { geo, sx, pele, base, baseN, pesos, porCadeia: porCadeia.map(a => Uint32Array.from(a)), antes: new Set(), escala: null, centros: geo.userData.centros, ts: geo.userData.ts, tudoAntes: false };
  }
  const P = [0, 0, 0], Nn = [0, 0, 0];
  function atualiza(D, forcaTudo) {
    const pos = D.geo.attributes.position.array, nor = D.geo.attributes.normal.array, N = D.pesos.length;
    const agora = new Set(); CAD.forEach((c, i) => { if (ativa(i)) agora.add(i); });
    const tudo = forcaTudo || !!pose.punho || !!pose.bojo || !!D.escala || D.tudoAntes;
    const faz = i => {
      P[0] = D.base[i * 3]; P[1] = D.base[i * 3 + 1]; P[2] = D.base[i * 3 + 2];
      Nn[0] = D.baseN[i * 3]; Nn[1] = D.baseN[i * 3 + 1]; Nn[2] = D.baseN[i * 3 + 2];
      if (D.escala && D.centros) {
        const s = D.escala(D.ts[i]), c = D.centros;
        P[0] = c[i * 3] + (P[0] - c[i * 3]) * s; P[1] = c[i * 3 + 1] + (P[1] - c[i * 3 + 1]) * s; P[2] = c[i * 3 + 2] + (P[2] - c[i * 3 + 2]) * s;
      }
      aplica(P, Nn, D.pesos[i], D.pele);
      pos[i * 3] = D.sx * P[0]; pos[i * 3 + 1] = P[1]; pos[i * 3 + 2] = P[2];
      nor[i * 3] = D.sx * Nn[0]; nor[i * 3 + 1] = Nn[1]; nor[i * 3 + 2] = Nn[2];
    };
    if (tudo) for (let i = 0; i < N; i++) faz(i);
    else { new Set([...agora, ...D.antes]).forEach(ci => { const l = D.porCadeia[ci]; for (let k = 0; k < l.length; k++) faz(l[k]); }); }
    D.antes = agora; D.tudoAntes = !!pose.punho || !!pose.bojo || !!D.escala;
    D.geo.attributes.position.needsUpdate = true; D.geo.attributes.normal.needsUpdate = true;
  }

  /* ---------- material de gravura para as estruturas ---------- */
  const hex = h => new THREE.Vector3(((h >> 16) & 255) / 255, ((h >> 8) & 255) / 255, (h & 255) / 255);
  const k = { uDentro: { value: 0 } };
  function mat(cor, o = {}) {
    const m = matBase(cor, o);
    m.userData.tipo = Object.keys(COR).find(k => COR[k] === cor) || 'outro'; m.userData.opc = o;
    return m;
  }
  function matBase(cor, o = {}) {
    return new THREE.ShaderMaterial({
      uniforms: {
        uCor: { value: hex(cor) }, uTinta: uPele.uTinta, uFreq: uPele.uFreq, uTempo: uPele.uTempo, uDentro: k.uDentro, uDist: uPele.uDist,
        uVerm: { value: hex(0xA9CBE8) }, uVermB: { value: hex(0xF1F4F7) },
        uFibra: { value: o.fibra || 0 }, uFaixa: { value: o.faixa || 0 }, uDesliza: { value: 0 }, uOndaK: { value: 0 }, uOndaVerm: { value: o.ondaVerm ? 1 : 0 },
        uBrilho: { value: 0 }, uPisca: { value: 0 }, uVidro: { value: o.vidro ? 1 : 0 }, uRim: { value: o.rim ?? 0.75 }, uAlpha: { value: o.alpha ?? 1 },
        uDor: { value: 0 }, uDorT: { value: 0.5 }, uDorL: { value: 0 }, uLinhas: { value: o.linhas ?? (cor === COR.osso || cor === COR.ossoFraco ? OSSO_LINHAS : 1) },
      },
      transparent: true, depthWrite: !o.vidro, side: o.vidro ? THREE.DoubleSide : THREE.FrontSide,
      vertexShader: /* glsl */`
        varying vec3 vPos; varying vec3 vN; varying vec3 vV; varying vec2 vUv;
        void main(){ vPos = position; vUv = uv; vec4 mv = modelViewMatrix * vec4(position, 1.0);
          vN = normalize(normalMatrix * normal); vV = -mv.xyz; gl_Position = projectionMatrix * mv; }`,
      fragmentShader: /* glsl */`
        uniform vec3 uCor, uTinta, uVerm, uVermB; uniform float uFreq, uTempo, uDentro, uDist, uFibra, uFaixa, uDesliza, uOndaK, uOndaVerm;
        uniform float uBrilho, uPisca, uVidro, uRim, uAlpha, uDor, uDorT, uDorL, uLinhas;
        varying vec3 vPos; varying vec3 vN; varying vec3 vV; varying vec2 vUv;
        // traço de ~1 px que some quando fica denso demais para a tela (sem tremular ao girar)
        float traco(float v, float w){ float fw = max(fwidth(v), 1e-4); float d = abs(fract(v) - 0.5);
          return (1.0 - smoothstep(0.0, w, d / fw)) * (1.0 - smoothstep(0.22, 0.45, fw)); }
        void main(){
          vec3 N = normalize(vN), V = normalize(vV); if (!gl_FrontFacing) N = -N;
          vec3 L = normalize(vec3(-0.45, 0.65, 0.62));
          float lam = dot(N, L) * 0.5 + 0.5;
          // gravura em linha branca: fundo escuro, a luz vira traço (mais traços onde bate luz)
          vec3 cor = mix(uCor * 0.12, uCor * 0.55, smoothstep(0.2, 0.95, lam));
          float f = uFreq * 1.5;
          float h1 = traco(dot(vPos, normalize(vec3(0.25, 1.0, 0.15))) * f, 0.55);
          float h2 = traco(dot(vPos, normalize(vec3(1.0, -0.3, 0.4))) * f * 1.15, 0.5);
          cor += uCor * 0.75 * h1 * smoothstep(0.35, 0.8, lam) * uLinhas;
          cor += uCor * 0.5 * h2 * smoothstep(0.7, 0.95, lam) * uLinhas * uLinhas;
          if (uFibra > 0.0) cor += uCor * 0.45 * traco(vUv.y * uFibra, 0.5) * smoothstep(0.25, 0.75, lam);
          if (uFaixa > 0.0) cor += uTinta * traco(vUv.x * uFaixa + uDesliza, 0.6) * 0.18;
          // contorno fino de gravura
          float ndv = 1.0 - abs(dot(N, V));
          float rim = smoothstep(0.80, 0.95, ndv);
          cor = mix(cor, uTinta * 0.95, rim * uRim);
          cor += uTinta * smoothstep(0.55, 0.8, ndv) * 0.08 * uRim;
          // formigamento: pulsos que correm pelo nervo (brilho claro nos ramos)
          float w = fract(vUv.x * 3.0 - uTempo * 1.1);
          float pulso = smoothstep(0.0, 0.05, w) * (1.0 - smoothstep(0.05, 0.25, w)) * uOndaK;
          cor += mix(vec3(0.95, 0.97, 1.0), uVermB, uOndaVerm) * pulso * mix(0.8, 0.55, uOndaVerm);
          cor += uTinta * uBrilho * 0.22;
          // dor / inflamação: brilho azul claro baixo, só no ponto, pulsando devagar
          float zona = uDorL > 0.0 ? exp(-pow((vUv.x - uDorT) / uDorL, 2.0)) : 1.0;
          float bate = uPisca > 0.5 ? 0.72 + 0.28 * sin(uTempo * 2.2) : 1.0;
          float dor = uDor * zona * bate;
          cor = mix(cor, cor * 0.55 + uVerm * 0.55, dor * 0.6);
          cor += uVermB * (smoothstep(0.45, 0.95, ndv) * 0.32 + 0.06) * dor;
          // profundidade: o que está atrás escurece
          float prof = smoothstep(uDist - 0.25, uDist + 0.55, length(vV));
          cor *= 1.0 - 0.5 * prof;
          // o antebraço esmaece no fundo, junto com a pele (nada termina em toco no meio do quadro)
          float a = uAlpha * smoothstep(0.35, 1.0, uDentro) * smoothstep(-0.86, -0.42, vPos.y);
          if (uVidro > 0.5) { float fib = uFibra > 0.0 ? traco(vUv.y * uFibra, 0.5) : 0.0; a *= 0.26 + 0.6 * smoothstep(0.4, 0.95, ndv) + 0.3 * fib; cor = mix(uCor * (0.25 + 0.3 * lam), uTinta, smoothstep(0.5, 0.95, ndv)) + uTinta * fib * 0.35 + uVermB * dor * 0.25 + uTinta * uBrilho * 0.15; }
          gl_FragColor = vec4(cor, a);
        }`,
    });
  }
  /* nos ossos a hachura fica leve: cheia, de perto, ela lia como listras regulares (anéis) */
  const OSSO_LINHAS = 0.38;
  // paleta: osso e grafite frios, nervo quase branco, ligamento e fáscia em titânio azulado (detalhe), cartilagem em osso, cisto em azul claro
  const COR = { osso: 0x8E9496, ossoFraco: 0x464C4F, nervo: 0xDCE8F2, tendao: 0xB3BCBE, lig: 0x9FB3C4, fascia: 0x7F93A6, cartil: 0xF4F3EF, cisto: 0x8DB4D6 };

  /* ---------- geometria ---------- */
  /* tubo ao longo de uma curva (Catmull-Rom); seção elíptica opcional (o.up fixa a orientação); rFn(t) muda o raio */
  function amostraTubo(pts, o, pos, nor, uv, cen, ts, rFn) {
    const segs = o.segs || 56, R = o.radial || 10, fecha = !!o.fecha;
    const curva = new THREE.CatmullRomCurve3(pts.map(V3), fecha, 'centripetal');
    const n = fecha ? segs : segs + 1;
    let prevN = null, k = 0, q = 0;
    const tg = new THREE.Vector3(), c = new THREE.Vector3(), Nv = new THREE.Vector3(), Bv = new THREE.Vector3(), nn = new THREE.Vector3(), up = o.up ? V3(o.up) : null;
    for (let i = 0; i < n; i++) {
      const t = i / segs; curva.getPointAt(t, c); curva.getTangentAt(t, tg).normalize();
      if (up) { Bv.crossVectors(tg, up).normalize(); Nv.crossVectors(Bv, tg).normalize(); }
      else {
        if (!prevN) { const a = Math.abs(tg.z) < 0.9 ? new THREE.Vector3(0, 0, 1) : new THREE.Vector3(1, 0, 0); prevN = a.sub(tg.clone().multiplyScalar(a.dot(tg))).normalize(); }
        Nv.copy(prevN).addScaledVector(tg, -prevN.dot(tg)).normalize(); prevN.copy(Nv); Bv.crossVectors(tg, Nv);
      }
      const s = rFn ? rFn(t) : 1, rN = o.r * s, rB = o.r * (o.razao || 1) * s;
      for (let j = 0; j <= R; j++) {
        const a = j / R * Math.PI * 2, co = Math.cos(a), si = Math.sin(a);
        pos[k] = c.x + Nv.x * co * rN + Bv.x * si * rB; pos[k + 1] = c.y + Nv.y * co * rN + Bv.y * si * rB; pos[k + 2] = c.z + Nv.z * co * rN + Bv.z * si * rB;
        nn.set(0, 0, 0).addScaledVector(Nv, co * rB).addScaledVector(Bv, si * rN).normalize();
        nor[k] = nn.x; nor[k + 1] = nn.y; nor[k + 2] = nn.z;
        if (uv) { uv[q] = t; uv[q + 1] = j / R; cen[k] = c.x; cen[k + 1] = c.y; cen[k + 2] = c.z; ts[q / 2] = t; }
        k += 3; q += 2;
      }
    }
    return curva;
  }
  function tubo(pts, o = {}) {
    const segs = o.segs || 56, R = o.radial || 10, fecha = !!o.fecha, n = (fecha ? segs : segs + 1) * (R + 1);
    const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), uv = new Float32Array(n * 2), cen = new Float32Array(n * 3), ts = new Float32Array(n), idx = [];
    const curva = amostraTubo(pts, o, pos, nor, uv, cen, ts, null);
    for (let i = 0; i < segs; i++) {
      const i2 = fecha ? (i + 1) % segs : i + 1;
      for (let j = 0; j < R; j++) { const a = i * (R + 1) + j, b = i2 * (R + 1) + j, c = b + 1, d = a + 1; idx.push(a, d, b, b, d, c); }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    g.setIndex(idx);
    g.userData = { centros: cen, ts, curva, pts, o };
    return g;
  }
  /* tubo "vivo": refeito a cada quadro pelos pontos de controle já deformados (sem dobra na articulação) */
  function refazTubo(V) {
    const g = V.geo, pts = g.userData.pts.map(p => deformaPonto(p));
    g.userData.curva = amostraTubo(pts, g.userData.o, g.attributes.position.array, g.attributes.normal.array, null, null, null, V.escala);
    g.attributes.position.needsUpdate = true; g.attributes.normal.needsUpdate = true;
    g.computeBoundingSphere();
  }
  /* osso longo em torno: base e cabeça mais largas, diáfise fina, pontas arredondadas */
  function osso(a, b, r, o = {}) {
    const A = V3(a), B = V3(b), L = A.distanceTo(B), N = 40, pf = [];
    const base = o.base ?? 0.4, cab = o.cabeca ?? 0.32;
    pf.push(new THREE.Vector2(0, 0));
    for (let i = 1; i < N; i++) {
      const s = i / N, f = 0.6 + base * Math.exp(-((s / 0.17) ** 2)) + cab * Math.exp(-(((1 - s) / 0.15) ** 2)), rr = r * f;
      const de = Math.min(s, 1 - s) * L, tampa = de < rr ? Math.sqrt(Math.max(0, rr * rr - (rr - de) ** 2)) / rr : 1;   // ponta em meia-esfera
      pf.push(new THREE.Vector2(rr * tampa, s * L));
    }
    pf.push(new THREE.Vector2(0, L));
    const g = new THREE.LatheGeometry(pf, 16);
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), B.clone().sub(A).normalize()));
    g.translate(A.x, A.y, A.z);
    return g;
  }
  const capsula = (a, b, r) => osso(a, b, r);
  function elip(c, rr, dirY, seg = 20) {
    const g = new THREE.SphereGeometry(1, seg, Math.round(seg * 0.7));
    g.scale(rr[0], rr[1], rr[2]);
    if (dirY) g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), V3(nrm(dirY))));
    if (c) g.translate(c[0], c[1], c[2]);
    return g;
  }
  /* pontos guiados pela pele: na pele (direção n) e afundados prof */
  const sob = (p, n, prof) => { const s = naPele(p, n, 0); return sub(s.p, mul(s.n, prof)); };
  const palmar = (D, k) => { const lat = [Math.cos(D.s), -Math.sin(D.s), 0]; return nrm(cross(lat, D.dirs[Math.min(k, 2)])); };
  const noDedo = (D, k, f, extra = [0, 0, 0]) => add(add(D.pts[k], mul(palmar(D, k), D.r[k] * f)), extra);   // ponto k do dedo, deslocado para a palma

  /* ---------- montagem das cenas ---------- */
  const raiz = new THREE.Group(); raiz.scale.x = MIRROR; raiz.visible = false; grupo.add(raiz);
  let pele = null, tracosD = null;   // pesos da pele: calculados na primeira vez que se abre por dentro
  const CENAS = {}, CONSTROI = {};
  const garante = slug => { if (!CENAS[slug] && CONSTROI[slug]) CONSTROI[slug](); return CENAS[slug]; };
  function cenaNova(slug) { const g = new THREE.Group(); g.visible = false; raiz.add(g); return (CENAS[slug] = { g, itens: [], rotulos: [], dfm: [] }); }
  function peca(C, geo, m, o = {}) {
    const me = new THREE.Mesh(geo, m); me.renderOrder = 0;
    if (o.pos) me.position.set(...o.pos);
    C.g.add(me); C.itens.push(me);
    if (o.vivo) { const d = { vivo: true, geo, escala: null }; C.dfm.push(d); me.userData.dfm = d; me.frustumCulled = false; }
    else if (o.deforma !== false && !o.pos) { const d = deformavel(geo, false, false); C.dfm.push(d); me.userData.dfm = d; }
    return me;
  }
  // ossos do carpo em arco (côncavo para a palma): fileira proximal e distal
  const zArco = x => -0.07 + 0.09 * (x / 0.2) ** 2;
  function carpo(C, forte, alpha = 1) {
    const m = mat(forte ? COR.osso : COR.ossoFraco, { rim: forte ? 0.8 : 0.45, alpha });
    [[0.17, 0.035, 'escafoide'], [0.06, 0.04], [-0.06, 0.04], [-0.15, 0.05, 'pisiforme']].forEach(([x, y, n]) =>
      peca(C, elip([x, y, zArco(x) + (n === 'pisiforme' ? 0.05 : 0)], n === 'pisiforme' ? [0.035, 0.035, 0.03] : [0.052, 0.048, 0.043]), m, { deforma: false }));
    [[0.18, 0.165], [0.08, 0.17], [-0.02, 0.175], [-0.13, 0.17]].forEach(([x, y]) =>
      peca(C, elip([x, y, zArco(x)], [0.048, 0.052, 0.043]), m, { deforma: false }));
    peca(C, elip([-0.15, 0.19, zArco(-0.15) + 0.055], [0.02, 0.03, 0.025]), m, { deforma: false });   // gancho do hamato
    peca(C, elip([0.21, 0.12, zArco(0.21) + 0.04], [0.022, 0.03, 0.022]), m, { deforma: false });    // tubérculo do trapézio
    return m;
  }
  const D2 = DEDOS[0], D3 = DEDOS[1], D4 = DEDOS[2], D5 = DEDOS[3];
  const pulsa = (fixo) => (fixo ? 0 : 1);

  /* 1. túnel do carpo: o canal visto em perspectiva, de baixo */
  CONSTROI['tunel-do-carpo'] = () => {
    const C = cenaNova('tunel-do-carpo');
    carpo(C, true);
    // ligamento: faixa fina em arco, apoiada no pisiforme/hamato e no escafoide/trapézio
    // em vidro: o teto do canal fica translúcido (nervo e tendões aparecem por baixo), com as fibras transversais e
    // as bordas em traço; opaco, de frente, ele lia como um bloco
    const lig = mat(COR.lig, { fibra: 16, rim: 1, alpha: 0.9, linhas: 0, vidro: true });
    const gLig = tubo([[0.225, 0.11, 0.035], [0.15, 0.11, 0.078], [0.03, 0.11, 0.098], [-0.09, 0.11, 0.09], [-0.185, 0.11, 0.04]], { r: 0.048, razao: 0.11, up: [0, 1, 0], segs: 56, radial: 20 });
    const mLig = peca(C, gLig, lig);
    // tendões flexores (um por dedo, esquemático) e o flexor longo do polegar
    const ten = mat(COR.tendao, { fibra: 6, rim: 0.85, linhas: 0 });
    const tx = { 2: 0.075, 3: 0.03, 4: -0.02, 5: -0.065 };
    [D2, D3, D4, D5].forEach(D => peca(C, tubo([[tx[D.id] * 0.85, -0.95, 0.0], [tx[D.id], -0.05, 0.004], [tx[D.id], 0.11, 0.006 - Math.abs(tx[D.id]) * 0.1], [D.b[0] * 0.8, 0.55, 0.03],
      noDedo(D, 0, 0.35), noDedo(D, 1, 0.35), noDedo(D, 2, 0.35), add(noDedo(D, 3, 0.3), mul(D.dirs[2], -0.04))], { r: 0.0125, segs: 80, radial: 9 }), ten));
    peca(C, tubo([[0.10, -0.95, 0.0], [0.12, -0.05, 0.008], [0.125, 0.11, 0.012], [0.24, 0.26, 0.04], add(Pp[1], mul(nTh, 0.035)), add(Pp[2], mul(nTh, 0.03)), add(sub(Pp[3], mul(t2, 0.04)), mul(nTh, 0.025))], { r: 0.0125, segs: 70, radial: 9 }), ten);
    // nervo mediano e ramos (polegar, indicador, médio e metade do anelar)
    const nerv = mat(COR.nervo, { rim: 0.6, linhas: 0, fibra: 8 });
    // o tronco termina logo depois do ligamento; dali os ramos se abrem em leque (antes, saíam de um ponto no meio da palma, em estrela)
    const gN = tubo([[0.03, -0.98, 0.025], [0.03, -0.35, 0.055], [0.028, -0.05, 0.06], [0.03, 0.11, 0.055], [0.038, 0.2, 0.062], [0.045, 0.25, 0.066]], { r: 0.021, segs: 72, radial: 14 });
    let tTunel = 0.6, md = Infinity; for (let i = 0; i <= 100; i++) { const q = gN.userData.curva.getPointAt(i / 100); const d = Math.abs(q.y - 0.11); if (d < md) { md = d; tTunel = i / 100; } }
    const mN = peca(C, gN, nerv);
    const ramo = mat(COR.nervo, { rim: 0.5, ondaVerm: true, linhas: 0 });
    const R0 = [0.045, 0.25, 0.066];
    [
      [R0, [0.11, 0.31, 0.075], [0.27, 0.36, 0.1], add(Pp[1], mul(nTh, 0.05)), add(Pp[2], mul(nTh, 0.045)), add(sub(Pp[3], mul(t2, 0.03)), mul(nTh, 0.035))],
      [R0, [0.09, 0.40, 0.07], [0.19, 0.68, 0.07], noDedo(D2, 0, 0.6), noDedo(D2, 1, 0.6), noDedo(D2, 2, 0.6), add(noDedo(D2, 3, 0.5), mul(D2.dirs[2], -0.03))],
      [R0, [0.055, 0.42, 0.07], [0.075, 0.68, 0.07], noDedo(D3, 0, 0.6), noDedo(D3, 1, 0.6), noDedo(D3, 2, 0.6), add(noDedo(D3, 3, 0.5), mul(D3.dirs[2], -0.03))],
      [R0, [0.015, 0.41, 0.07], [-0.045, 0.67, 0.07], noDedo(D4, 0, 0.6, [0.035, 0, 0]), noDedo(D4, 1, 0.6, [0.03, 0, 0]), noDedo(D4, 2, 0.6, [0.028, 0, 0]), add(noDedo(D4, 3, 0.5, [0.022, 0, 0]), mul(D4.dirs[2], -0.03))],
    ].forEach(pts => peca(C, tubo(pts, { r: 0.0085, segs: 80, radial: 7 }), ramo));
    C.rotulos = [
      // ordem = prioridade na disputa por espaço (no celular, o ligamento desce para baixo da faixa)
      { txt: 'Ossos do carpo', p: [-0.11, 0.2, zArco(-0.11) + 0.03], lado: 'd' },
      { txt: 'Ligamento do punho', p: [0.225, 0.11, 0.035], lado: 'e' },
      { txt: 'Nervo mediano', p: [0.03, -0.3, 0.055], lado: 'e' },
      { txt: 'Tendões flexores', p: [-0.06, 0.5, 0.035], lado: 'd' },
    ];
    C.vista = { alvo: [0.06, 0.38, 0.03], dir: [0.0, -0.3, 0.95], altura: 2.5 };
    C.pele = { dor: [0.03, 0.11, 0.1], dorR: 0.14 };
    C.tick = (t, fixo, a) => {
      const u = (fixo ? 1 : onda(t, 5.5)) * a;
      mLig.userData.dfm.escala = () => 1 + 0.3 * u;
      lig.uniforms.uBrilho.value = 0.25 * u;
      mN.userData.dfm.escala = s => 1 - 0.45 * u * Math.exp(-(((s - tTunel) / 0.06) ** 2));
      nerv.uniforms.uDor.value = 0.9 * u; nerv.uniforms.uDorT.value = tTunel; nerv.uniforms.uDorL.value = 0.13;
      nerv.uniforms.uPisca.value = pulsa(fixo); nerv.uniforms.uOndaK.value = fixo ? 0 : 0.5 * u; nerv.uniforms.uBrilho.value = 0.3 * u;
      ramo.uniforms.uOndaK.value = fixo ? 0 : 0.9 * u; ramo.uniforms.uDor.value = fixo ? 0.22 * u : 0; ramo.uniforms.uBrilho.value = 0.25 * u;
      uPele.uDedosK.value = u; uPele.uDorK.value = 0.6 * u;
    };
  };

  /* 2. dedo em gatilho (dedo médio, os outros esmaecidos) */
  CONSTROI['dedo-em-gatilho'] = () => {
    const C = cenaNova('dedo-em-gatilho');
    const D = D3, ossoM = mat(COR.osso, { rim: 0.85 });
    const dors = (k, f) => mul(palmar(D, k), -D.r[k] * f);
    peca(C, capsula([0.075, 0.25, -0.03], add(sub(D.pts[0], mul(D.dirs[0], 0.03)), [0, 0, -0.02]), 0.03), ossoM);
    for (let k = 0; k < 3; k++) peca(C, capsula(add(add(D.pts[k], mul(D.dirs[k], 0.03)), dors(k, 0.15)), add(sub(D.pts[k + 1], mul(D.dirs[k], k === 2 ? 0.05 : 0.03)), dors(k, 0.15)), 0.026 - k * 0.0035), ossoM);
    const ten = mat(COR.tendao, { fibra: 6, faixa: 40, rim: 0.85, linhas: 0 });
    const gT = tubo([[0.07, -0.25, 0.0], [0.075, 0.2, 0.02], [0.085, 0.6, 0.035], noDedo(D, 0, 0.42), add(noDedo(D, 0, 0.42), mul(D.dirs[0], 0.12)), noDedo(D, 1, 0.42), noDedo(D, 2, 0.4), add(noDedo(D, 3, 0.35), mul(D.dirs[2], -0.05))], { r: 0.0145, segs: 100, radial: 12 });
    const mT = peca(C, gT, ten, { vivo: true });
    const A1 = add(noDedo(D, 0, 0.42), mul(D.dirs[0], 0.035));
    let tA1 = 0, md = Infinity; for (let i = 0; i <= 200; i++) { const q = gT.userData.curva.getPointAt(i / 200); const d = q.distanceTo(V3(A1)); if (d < md) { md = d; tA1 = i / 200; } }
    const anel = (c, dir, r, lat0, esp) => {
      const lat = nrm(lat0), pn = nrm(cross(dir, lat)), pts = [];
      for (let i = 0; i < 18; i++) { const a = i / 18 * Math.PI * 2; pts.push(add(c, add(mul(lat, Math.cos(a) * r), mul(pn, Math.sin(a) * r)))); }
      return tubo(pts, { r: esp, razao: 0.26, up: dir, fecha: true, segs: 36, radial: 10 });
    };
    const lat = [Math.cos(D.s), -Math.sin(D.s), 0];
    const pol = mat(COR.lig, { rim: 1, fibra: 14 });
    peca(C, anel(A1, D.dirs[0], 0.024, lat, 0.024), pol);
    const pol2 = mat(COR.fascia, { rim: 0.8, alpha: 0.6 });
    peca(C, anel(add(noDedo(D, 0, 0.42), mul(D.dirs[0], D.L[0] * 0.5)), D.dirs[0], 0.023, lat, 0.02), pol2);
    C.rotulos = [
      { txt: 'Nódulo preso na polia A1', p: () => { const q = gT.userData.curva.getPointAt(clamp(C.nod, 0, 1)); return [q.x, q.y, q.z]; }, cru: true, lado: 'd' },
      { txt: 'Tendão flexor', p: [0.085, 0.55, 0.035], lado: 'd' },
      { txt: 'Falanges', p: add(D.pts[1], mul(D.dirs[1], 0.12)), lado: 'e' },
    ];
    C.nod = tA1 + 0.06;
    // vista lateral do dedo semifletido, com a polia A1 no terço central; cabe também o dedo esticado do ciclo (a ponta não sai do quadro)
    C.vista = { alvo: [0.05, 1.15, 0.3], dir: [-1, -0.06, 0.1], altura: 1.8, largura: 0.6 };
    C.pele = { foco: D.pts[1], focoR: 0.42, focoK: 0.9, dor: A1, dorR: 0.08 };
    C.tick = (t, fixo, a) => {
      let f, nod, trava = 0;
      if (fixo) { f = 1; nod = tA1 - 0.035; trava = 1; }
      else {
        const s = t % 5.4;
        if (s < 1.7) { const e = eio(s / 1.7); f = e; nod = tA1 + 0.06 - 0.10 * e; trava = e * 0.5; }
        else if (s < 2.9) { const q = (s - 1.7) / 1.2; const tr = Math.abs(Math.sin(q * Math.PI * 3)); f = 1 - 0.06 * tr * (1 - q * 0.3); nod = tA1 - 0.04 + 0.012 * tr; trava = 0.6 + 0.4 * q; }
        else if (s < 3.05) { const q = (s - 2.9) / 0.15; f = 1 - (1 - (1 - q) ** 3); nod = tA1 - 0.04 + 0.10 * q; trava = 1; }
        else { const q = (s - 3.05) / 2.35; f = 0; nod = tA1 + 0.06; trava = Math.max(0, 1 - q * 2.5); }
      }
      f *= a; C.nod = nod;
      // semifletido (não fechado): o dedo fica dentro da silhueta; os vizinhos acompanham um pouco, como na mão de verdade
      pose.dedos[3] = [15 * f, 25 * f, 10 * f];
      pose.dedos[2] = pose.dedos[4] = [10 * f, 17 * f, 6 * f]; pose.dedos[5] = [9 * f, 15 * f, 5 * f];
      mT.userData.dfm.escala = s => 1 + 0.9 * a * Math.exp(-(((s - nod) / 0.02) ** 2));
      ten.uniforms.uDesliza.value = -f * 2.2;
      ten.uniforms.uDor.value = 0.9 * a; ten.uniforms.uDorT.value = nod; ten.uniforms.uDorL.value = 0.03; ten.uniforms.uPisca.value = pulsa(fixo);
      pol.uniforms.uDor.value = 0.65 * trava * a; pol.uniforms.uPisca.value = pulsa(fixo);
      uPele.uDorK.value = 0.45 * trava * a;
    };
  };

  /* 3. De Quervain */
  CONSTROI['de-quervain'] = () => {
    const C = cenaNova('de-quervain');
    const ossoM = mat(COR.osso, { rim: 0.85 }), fraco = mat(COR.ossoFraco, { rim: 0.5, alpha: 0.7 });
    peca(C, capsula([0.06, -1.0, -0.02], [0.13, -0.10, -0.01], 0.08), fraco, { deforma: false });
    peca(C, elip([0.17, -0.06, -0.01], [0.065, 0.058, 0.056]), fraco, { deforma: false });
    peca(C, capsula([-0.16, -1.0, -0.04], [-0.17, -0.10, -0.04], 0.055), fraco, { deforma: false });
    peca(C, elip([0.20, 0.05, -0.015], [0.048, 0.048, 0.043]), fraco);
    peca(C, capsula(add(Pp[0], mul(t0, 0.03)), sub(Pp[1], mul(t0, 0.025)), 0.036), ossoM);
    peca(C, capsula(add(Pp[1], mul(t1, 0.025)), sub(Pp[2], mul(t1, 0.022)), 0.031), ossoM);
    peca(C, capsula(add(Pp[2], mul(t2, 0.022)), sub(Pp[3], mul(t2, 0.04)), 0.027), ossoM);
    const ten = mat(COR.tendao, { fibra: 6, faixa: 36, rim: 0.85, linhas: 0 });
    const lado = (y, z, prof) => sob([0.1, y, z], [1, 0, 0], prof);
    const apl = tubo([lado(-0.98, 0.03, 0.05), lado(-0.7, 0.03, 0.05), lado(-0.3, 0.035, 0.04), lado(-0.06, 0.02, 0.035), lado(0.06, 0.03, 0.035), add(add(Pp[0], mul(t0, 0.07)), mul(foraTh, 0.035))], { r: 0.011, segs: 70, radial: 9 });
    const epb = tubo([lado(-0.98, -0.02, 0.05), lado(-0.7, -0.02, 0.05), lado(-0.3, -0.015, 0.04), lado(-0.06, -0.025, 0.035), lado(0.07, -0.005, 0.035), add(add(Pp[1], mul(t0, -0.05)), mul(foraTh, 0.055)), add(add(Pp[1], mul(t1, 0.05)), mul(foraTh, 0.045))], { r: 0.0105, segs: 80, radial: 9 });
    peca(C, apl, ten, { vivo: true }); peca(C, epb, ten, { vivo: true });
    const bai = mat(COR.lig, { rim: 1, vidro: true, fibra: 16 });
    const gB = tubo([lado(-0.20, 0.003, 0.035), lado(-0.08, 0.0, 0.035), lado(0.02, 0.004, 0.034)], { r: 0.03, razao: 1.25, up: [1, 0, 0], segs: 28, radial: 24 });
    const mB = peca(C, gB, bai);
    C.rotulos = [
      { txt: 'Bainha dos tendões', p: lado(-0.10, 0.0, 0.0), lado: 'd' },
      { txt: 'Tendões do polegar', p: add(Pp[0], add(mul(t0, 0.12), mul(foraTh, 0.05))), lado: 'd' },
      { txt: 'Rádio', p: [0.1, -0.55, -0.02], lado: 'e' },
    ];
    C.vista = { alvo: [0.24, 0.12, 0.0], dir: [0.75, -0.08, 0.66], altura: 1.55, largura: 0.95 };
    C.pele = { dor: lado(-0.08, 0.0, -0.01), dorR: 0.12 };
    C.tick = (t, fixo, a) => {
      const u = (fixo ? 1 : onda(t, 5.5)) * a;
      pose.polegar = [30 * u, 50 * u, 42 * u]; pose.punho = 24 * u;
      mB.userData.dfm.escala = s => (0.55 + 0.45 * Math.sin(Math.PI * s)) * (1 + 0.4 * u);
      bai.uniforms.uDor.value = 0.6 * u; bai.uniforms.uBrilho.value = 0.25 * u; bai.uniforms.uPisca.value = pulsa(fixo);
      ten.uniforms.uDesliza.value = u * 1.5;
      uPele.uDorK.value = 0.5 * u;
    };
  };

  /* 4. Rizartrose */
  CONSTROI['rizartrose'] = () => {
    const C = cenaNova('rizartrose');
    const ossoM = mat(COR.osso, { rim: 0.85 }), fraco = mat(COR.ossoFraco, { rim: 0.5, alpha: 0.75 });
    const J0 = sub(Pp[0], mul(t0, 0.075));
    peca(C, elip(J0, [0.052, 0.048, 0.048]), ossoM, { deforma: false });   // trapézio
    peca(C, elip([0.14, -0.02, -0.03], [0.062, 0.043, 0.043]), fraco, { deforma: false });   // escafoide
    peca(C, elip([0.10, 0.10, -0.04], [0.038, 0.043, 0.038]), fraco, { deforma: false });   // trapezoide
    // referência para a mão ser reconhecível de longe: os outros ossos do carpo, os quatro metacarpos inteiros e o fim do rádio e da ulna
    [[[0.03, -0.01, -0.035], [0.045, 0.04, 0.04]], [[-0.07, 0.0, -0.04], [0.04, 0.038, 0.036]],                  // semilunar, piramidal
     [[0.02, 0.115, -0.04], [0.045, 0.056, 0.042]], [[-0.085, 0.105, -0.04], [0.045, 0.05, 0.04]]]               // capitato, hamato
      .forEach(([c, r]) => peca(C, elip(c, r), fraco, { deforma: false }));
    const baseMeta = { 2: [0.125, 0.2, -0.035], 3: [0.025, 0.21, -0.04], 4: [-0.075, 0.2, -0.04], 5: [-0.16, 0.18, -0.035] };
    [D2, D3, D4, D5].forEach(D => peca(C, capsula(baseMeta[D.id], add(sub(D.b, mul(D.dirs[0], 0.055)), [0, 0, -0.02]), D.id === 5 ? 0.026 : 0.03), fraco, { deforma: false }));
    peca(C, capsula([0.05, -0.95, -0.03], [0.12, -0.085, -0.03], 0.06), fraco, { deforma: false });    // rádio
    peca(C, capsula([-0.155, -0.95, -0.045], [-0.135, -0.07, -0.045], 0.04), fraco, { deforma: false }); // ulna
    peca(C, capsula(add(Pp[1], mul(t1, 0.025)), sub(Pp[2], mul(t1, 0.022)), 0.031), fraco);
    peca(C, capsula(add(Pp[2], mul(t2, 0.022)), sub(Pp[3], mul(t2, 0.04)), 0.027), fraco);
    const meta = new THREE.Group(); C.g.add(meta);
    const gM = capsula(sub(Pp[0], mul(t0, 0.012)), sub(Pp[1], mul(t0, 0.025)), 0.04);
    const mM = new THREE.Mesh(gM, ossoM); meta.add(mM); C.itens.push(mM);
    const cart = mat(COR.cartil, { rim: 0.6, linhas: 0.4 });
    const Jc = sub(Pp[0], mul(t0, 0.038));
    const disco = c => { const g = new THREE.Group(); g.position.set(...c); g.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), V3(t0)); const me = new THREE.Mesh(elip(null, [0.046, 0.0075, 0.044], null, 28), cart); g.add(me); C.itens.push(me); return g; };
    const dA = disco(sub(Jc, mul(t0, 0.009))); C.g.add(dA);
    const dB = disco(add(Jc, mul(t0, 0.009))); meta.add(dB);
    const lat = nrm(cross(t0, [0, 0, 1]));
    const osteo = [add(Jc, mul(lat, 0.046)), add(Jc, mul(lat, -0.046))].map(c => { const me = new THREE.Mesh(elip(null, [0.011, 0.011, 0.011], null, 12), ossoM); me.position.set(...c); C.g.add(me); C.itens.push(me); return me; });
    C.rotulos = [
      { txt: 'Trapézio', p: sub(J0, [0.0, 0.046, 0]), lado: 'd' },
      { txt: '1º metacarpo', p: add(Pp[0], mul(t0, 0.17)), lado: 'd' },
      { txt: 'Cartilagem', p: add(add(Jc, mul(lat, -0.05)), mul(t0, 0.03)), lado: 'e' },
    ];
    // a mão inteira em vista dorsorradial, com o 1º metacarpo e o trapézio perto do centro
    C.vista = { alvo: [0.31, 0.26, 0.06], dir: [0.82, -0.08, -0.55], altura: 1.55, largura: 0.62 };
    C.pele = { dor: Jc, dorR: 0.11 };
    C.tick = (t, fixo, a) => {
      const u = (fixo ? 1 : onda(t, 6)) * a;
      dA.scale.y = dB.scale.y = 1 - 0.72 * u;
      meta.position.set(...add(mul(t0, -0.012 * u), mul(nrm([0.7, 0, -0.7]), 0.016 * u)));
      osteo.forEach(o => o.scale.setScalar(0.001 + u));
      cart.uniforms.uDor.value = 0.55 * u; cart.uniforms.uPisca.value = pulsa(fixo);
      uPele.uDorK.value = 0.45 * u;
    };
  };

  /* 5. Dupuytren (anelar e mínimo) */
  CONSTROI['dupuytren'] = () => {
    const C = cenaNova('dupuytren');
    const fas = mat(COR.fascia, { rim: 0.8, alpha: 0.5, linhas: 0.4 });
    const ap = sob([0.0, 0.14, 0.2], [0, 0, 1], 0.02);
    [D2, D3, D4, D5].forEach(D => peca(C, tubo([ap, sob([D.b[0] * 0.55, 0.5, 0.2], [0, 0, 1], 0.022), sob([D.b[0], 0.86, 0.2], [0, 0, 1], 0.022)], { r: 0.003, razao: 2.6, up: [0, 0, 1], segs: 30, radial: 10 }), fas));
    peca(C, tubo([sob([0.30, 0.80, 0.2], [0, 0, 1], 0.022), sob([0.0, 0.84, 0.2], [0, 0, 1], 0.022), sob([-0.33, 0.76, 0.2], [0, 0, 1], 0.022)], { r: 0.003, razao: 2.6, up: [0, 0, 1], segs: 30, radial: 10 }), fas);
    const cor = mat(COR.lig, { rim: 0.95, fibra: 6, linhas: 0 });
    const gC = tubo([sob([-0.07, 0.42, 0.2], [0, 0, 1], 0.02), sob([-0.10, 0.70, 0.2], [0, 0, 1], 0.02), noDedo(D4, 0, 0.78), add(noDedo(D4, 0, 0.8), mul(D4.dirs[0], D4.L[0] * 0.55)), noDedo(D4, 1, 0.8), add(noDedo(D4, 1, 0.75), mul(D4.dirs[1], 0.06))], { r: 0.0105, segs: 80, radial: 10 });
    const mC = peca(C, gC, cor, { vivo: true });
    const gC5 = tubo([sob([-0.17, 0.5, 0.2], [0, 0, 1], 0.02), sob([-0.27, 0.72, 0.2], [0, 0, 1], 0.02), noDedo(D5, 0, 0.78), add(noDedo(D5, 0, 0.8), mul(D5.dirs[0], D5.L[0] * 0.6))], { r: 0.0075, segs: 60, radial: 8 });
    const mC5 = peca(C, gC5, cor, { vivo: true });
    const pNod = sob([-0.10, 0.72, 0.2], [0, 0, 1], 0.025);
    const nodM = mat(COR.lig, { rim: 0.95 });
    const nod = peca(C, elip(null, [0.04, 0.045, 0.026], null, 28), nodM, { pos: pNod });
    C.rotulos = [
      { txt: 'Fáscia da palma', p: sob([0.16, 0.55, 0.2], [0, 0, 1], 0.02), lado: 'd' },
      { txt: 'Nódulo', p: pNod, lado: 'e' },
      { txt: 'Cordão', p: () => { const q = gC.userData.curva.getPointAt(0.66); return [q.x, q.y, q.z]; }, cru: true, lado: 'e' },
    ];
    C.vista = { alvo: [-0.12, 0.85, 0.08], dir: [-0.75, -0.2, 0.62], altura: 1.7, largura: 0.9 };
    C.pele = { dor: pNod, dorR: 0.1 };
    C.tick = (t, fixo, a) => {
      let u;
      if (fixo) u = 1; else { const s = t % 7; u = s < 4.2 ? eio(s / 4.2) : s < 5.5 ? 1 : 1 - eio((s - 5.5) / 1.5); }
      u *= a;
      pose.dedos[4] = [50 * u, 62 * u, 12 * u]; pose.dedos[5] = [30 * u, 38 * u, 6 * u];
      mC.userData.dfm.escala = () => 1 + 1.0 * u; mC5.userData.dfm.escala = () => 1 + 0.8 * u;
      nod.scale.setScalar(0.45 + 0.55 * u);
      cor.uniforms.uDor.value = 0.3 * u; cor.uniforms.uPisca.value = pulsa(fixo);
      nodM.uniforms.uDor.value = 0.85 * u; nodM.uniforms.uPisca.value = pulsa(fixo);
      uPele.uDorK.value = 0.35 * u;
    };
  };

  /* 6. Cisto sinovial (dorso do punho): o cisto em primeiro plano */
  CONSTROI['cisto-sinovial'] = () => {
    const C = cenaNova('cisto-sinovial');
    carpo(C, true, 0.85);
    const cap = mat(COR.fascia, { rim: 0.7, alpha: 0.2, linhas: 0.3 });
    peca(C, elip([0.03, 0.10, -0.118], [0.2, 0.13, 0.014]), cap, { deforma: false });
    const ten = mat(COR.tendao, { fibra: 5, rim: 0.5, alpha: 0.4, linhas: 0 });
    [D2, D3, D4, D5].forEach(D => peca(C, tubo([sob([D.b[0] * 0.4, -0.95, -0.1], [0, 0, -1], 0.022), sob([D.b[0] * 0.45, -0.6, -0.1], [0, 0, -1], 0.022), sob([D.b[0] * 0.6, 0.06, -0.1], [0, 0, -1], 0.024), sob([D.b[0] * 0.95, 0.55, -0.05], [0, 0, -1], 0.022), sob([D.b[0], 0.9, -0.05], [0, 0, -1], 0.03)], { r: 0.007, segs: 50, radial: 8 }), ten, { deforma: false }));
    const ped = mat(COR.lig, { rim: 0.9, linhas: 0 });
    const cC = [0.10, 0.03, -0.18];
    peca(C, tubo([[0.115, 0.05, -0.10], [0.112, 0.042, -0.12], [0.105, 0.035, -0.145]], { r: 0.007, segs: 12, radial: 8 }), ped, { deforma: false });
    const cis = mat(COR.cisto, { vidro: true, rim: 1 });
    const mCis = peca(C, elip(null, [0.088, 0.078, 0.062], null, 40), cis, { pos: cC });
    C.rotulos = [
      { txt: 'Cisto', p: add(cC, [0.07, -0.03, -0.03]), lado: 'd' },
      { txt: 'Cápsula da articulação', p: [0.1, 0.2, -0.125], lado: 'd' },
      { txt: 'Ossos do punho', p: [-0.06, 0.035, zArco(-0.06) - 0.04], lado: 'e' },
    ];
    C.vista = { alvo: [0.06, 0.14, -0.12], dir: [0.35, 0.14, -0.93], altura: 1.2, largura: 0.75 };
    C.pele = { foco: [0.06, 0.06, -0.1], focoR: 0.6, focoK: 0.3, dor: cC, dorR: 0.13 };
    C.tick = (t, fixo, a) => {
      let u;
      if (fixo) u = 1; else { const s = t % 7; u = s < 4.2 ? eio(s / 4.2) : s < 5.5 ? 1 : 1 - eio((s - 5.5) / 1.5); }
      u *= a;
      mCis.scale.setScalar(0.3 + 0.7 * u);
      pose.bojo = u > 0.01 ? { c: [cC[0], cC[1], cC[2] - 0.01], r: 0.13, k: 0.075 * u } : null;
      ped.uniforms.uDor.value = 0.6 * u; ped.uniforms.uPisca.value = pulsa(fixo);
      cis.uniforms.uDor.value = 0.7 * u; cis.uniforms.uBrilho.value = 0.4 * u; cis.uniforms.uPisca.value = pulsa(fixo);
      uPele.uDorK.value = 0.3 * u;
    };
  };


  /* ---------- cenas só dos renders estáticos (scripts/mao-3d/render.mjs) ---------- */
  const lerp3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
  const anelEm = (c, eixo, r, esp, inclina = 0) => {
    const e = nrm(eixo), u0 = nrm(cross(e, Math.abs(e[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0])), v0 = cross(e, u0), pts = [];
    for (let i = 0; i < 20; i++) { const a = i / 20 * Math.PI * 2; pts.push(add(c, add(add(mul(u0, Math.cos(a) * r), mul(v0, Math.sin(a) * r)), mul(e, Math.cos(a) * inclina)))); }
    return tubo(pts, { r: esp, fecha: true, segs: 40, radial: 8 });
  };
  const tPerto = (g, p) => { let tb = 0, md = Infinity; for (let i = 0; i <= 200; i++) { const q = g.userData.curva.getPointAt(i / 200); const d = q.distanceTo(V3(p)); if (d < md) { md = d; tb = i / 200; } } return tb; };
  function metacarpos(C, m, quais = [2, 3, 4, 5]) {
    const base = { 2: [0.14, 0.24, -0.04], 3: [0.05, 0.25, -0.045], 4: [-0.05, 0.24, -0.04], 5: [-0.14, 0.23, -0.035] };
    DEDOS.filter(D => quais.includes(D.id)).forEach(D => peca(C, osso(base[D.id], sub(D.pts[0], mul(D.dirs[0], 0.03)), 0.026), m, { deforma: false }));
  }

  /* 7. Fraturas do punho: rádio distal com traço de fratura, ulna, carpo e escafoide */
  CONSTROI['fraturas'] = () => {
    const C = cenaNova('fraturas');
    const ossoM = mat(COR.osso, { rim: 0.85 }), fraco = mat(COR.ossoFraco, { rim: 0.5, alpha: 0.8 });
    carpo(C, true);
    peca(C, osso([0.11, -0.95, -0.02], [0.15, -0.04, -0.01], 0.07, { cabeca: 0.75, base: 0.15 }), ossoM, { deforma: false });   // rádio
    peca(C, osso([-0.17, -0.95, -0.04], [-0.17, -0.07, -0.04], 0.045, { cabeca: 0.35, base: 0.2 }), ossoM, { deforma: false }); // ulna
    peca(C, elip([-0.175, -0.04, -0.03], [0.022, 0.035, 0.022]), ossoM, { deforma: false });                                // estiloide da ulna
    metacarpos(C, fraco);
    const traco = mat(COR.lig, { rim: 1, linhas: 0 });
    peca(C, anelEm([0.135, -0.2, -0.015], [0.08, 1, 0.1], 0.085, 0.006, 0.025), traco, { deforma: false });     // traço da fratura do rádio
    peca(C, anelEm([0.17, 0.035, zArco(0.17)], [0.6, 0.8, 0.1], 0.05, 0.0045), traco, { deforma: false });      // escafoide (cintura)
    C.rotulos = [];
    C.vista = { alvo: [0.03, 0.0, 0.0], dir: [0.3, -0.12, 0.95], altura: 1.7 };
    C.pele = { dor: [0.13, -0.2, 0.06], dorR: 0.16 };
    C.tick = (t, fixo, a) => { traco.uniforms.uDor.value = 0.95 * a; uPele.uDorK.value = 0.45 * a; };
  };

  /* 8. Lesões de tendão: flexores do indicador cortados na falange proximal e o nervo digital */
  CONSTROI['lesoes-de-tendao'] = () => {
    const C = cenaNova('lesoes-de-tendao');
    const D = D2, ossoM = mat(COR.osso, { rim: 0.85 }), fraco = mat(COR.ossoFraco, { rim: 0.5, alpha: 0.75 });
    const dors = (k, f) => mul(palmar(D, k), -D.r[k] * f);
    peca(C, osso([0.14, 0.24, -0.04], sub(D.pts[0], mul(D.dirs[0], 0.03)), 0.028), ossoM);
    for (let k = 0; k < 3; k++) peca(C, osso(add(add(D.pts[k], mul(D.dirs[k], 0.03)), dors(k, 0.15)), add(sub(D.pts[k + 1], mul(D.dirs[k], k === 2 ? 0.05 : 0.03)), dors(k, 0.15)), 0.026 - k * 0.0035), ossoM);
    metacarpos(C, fraco, [3, 4]);
    const Pc = add(add(D.pts[0], mul(D.dirs[0], D.L[0] * 0.5)), mul(palmar(D, 0), D.r[0] * 0.42));
    const ten = mat(COR.tendao, { fibra: 6, rim: 0.85, linhas: 0 });
    const gA = tubo([[0.2, 0.3, 0.02], [0.24, 0.62, 0.035], noDedo(D, 0, 0.42), sub(Pc, mul(D.dirs[0], 0.025))], { r: 0.0145, segs: 60, radial: 10 });
    const gB = tubo([add(Pc, mul(D.dirs[0], 0.03)), noDedo(D, 1, 0.42), noDedo(D, 2, 0.4), add(noDedo(D, 3, 0.35), mul(D.dirs[2], -0.05))], { r: 0.0135, segs: 50, radial: 10 });
    const mA = peca(C, gA, ten), tenB = mat(COR.tendao, { fibra: 6, rim: 0.85, linhas: 0 }), mB = peca(C, gB, tenB);
    const lat = [Math.cos(D.s), -Math.sin(D.s), 0];
    const nerv = mat(COR.nervo, { rim: 0.6, linhas: 0, fibra: 8 });
    const lado = (k, f = 0.55) => add(noDedo(D, k, f), mul(lat, D.r[k] * 0.62));
    const gN = tubo([[0.16, 0.36, 0.07], [0.23, 0.66, 0.07], lado(0), lado(1), lado(2), add(lado(3, 0.45), mul(D.dirs[2], -0.04))], { r: 0.0085, segs: 70, radial: 8 });
    peca(C, gN, nerv);
    const tN = tPerto(gN, add(Pc, mul(lat, D.r[0] * 0.62)));
    C.rotulos = [];
    C.vista = { alvo: [0.27, 1.12, 0.06], dir: [0.5, -0.12, 0.86], altura: 1.3 };
    C.pele = { dor: Pc, dorR: 0.09, foco: D.pts[1], focoR: 0.5, focoK: 0.5 };
    C.tick = (t, fixo, a) => {
      ten.uniforms.uDor.value = 0.9 * a; ten.uniforms.uDorT.value = 1; ten.uniforms.uDorL.value = 0.07;
      tenB.uniforms.uDor.value = 0.9 * a; tenB.uniforms.uDorT.value = 0; tenB.uniforms.uDorL.value = 0.1;
      nerv.uniforms.uDor.value = 0.6 * a; nerv.uniforms.uDorT.value = tN; nerv.uniforms.uDorL.value = 0.035;
      uPele.uDorK.value = 0.4 * a;
    };
  };

  if (braco) {
    const E = braco.E, S = braco.s, A = braco.a, EY = E[1] + 0.03;
    const noBraco = (ds, da, dx = 0) => [E[0] + dx, E[1] + S[1] * ds + A[1] * da, E[2] + S[2] * ds + A[2] * da];
    function ossosCotovelo(C, forte) {
      const m = mat(forte ? COR.osso : COR.ossoFraco, { rim: forte ? 0.85 : 0.5, alpha: forte ? 1 : 0.85 });
      peca(C, osso(noBraco(1.55, -0.02), noBraco(0.12, 0.0), 0.075, { cabeca: 0.9, base: 0.1 }), m, { deforma: false });     // úmero
      peca(C, elip([0, EY - 0.01, -0.03], [0.24, 0.085, 0.1]), m, { deforma: false });                                          // côndilos
      peca(C, elip([-0.34, EY + 0.01, -0.07], [0.06, 0.055, 0.055]), m, { deforma: false });                                    // epicôndilo medial
      peca(C, elip([0.31, EY + 0.02, -0.05], [0.05, 0.05, 0.05]), m, { deforma: false });                                       // epicôndilo lateral
      peca(C, elip([0, EY - 0.07, -0.15], [0.075, 0.09, 0.065]), m, { deforma: false });                                        // olécrano
      peca(C, osso([-0.02, EY - 0.04, -0.12], [-0.17, -0.07, -0.04], 0.045, { cabeca: 0.3, base: 0.5 }), m, { deforma: false }); // ulna
      peca(C, osso([0.19, EY + 0.08, -0.01], [0.15, -0.04, -0.01], 0.042, { cabeca: 0.7, base: 0.45 }), m, { deforma: false });  // rádio
      return m;
    }

    /* 9. Túnel cubital: o nervo ulnar atrás do epicôndilo medial, até o mínimo e o anelar */
    CONSTROI['tunel-cubital'] = () => {
      const C = cenaNova('tunel-cubital');
      ossosCotovelo(C, true);
      carpo(C, false, 0.8);
      const nerv = mat(COR.nervo, { rim: 0.6, linhas: 0, fibra: 8 });
      const P3 = [-0.35, EY - 0.02, -0.165];
      const gN = tubo([noBraco(1.35, -0.16, -0.17), noBraco(0.7, -0.17, -0.26), noBraco(0.28, -0.15, -0.33), P3, [-0.29, EY + 0.28, -0.08], [-0.24, EY + 0.95, 0.0],
        [-0.21, -1.0, 0.04], [-0.19, -0.35, 0.06], [-0.18, 0.06, 0.085], [-0.2, 0.3, 0.075]], { r: 0.02, segs: 140, radial: 12 });
      const mN = peca(C, gN, nerv);
      const tT = tPerto(gN, P3);
      const ramo = mat(COR.nervo, { rim: 0.5, ondaVerm: true, linhas: 0 });
      const R0 = [-0.2, 0.3, 0.075];
      [[R0, [-0.26, 0.62, 0.07], noDedo(D5, 0, 0.6), noDedo(D5, 1, 0.6), noDedo(D5, 2, 0.6), add(noDedo(D5, 3, 0.5), mul(D5.dirs[2], -0.03))],
        [R0, [-0.12, 0.64, 0.07], noDedo(D4, 0, 0.6, [-0.035, 0, 0]), noDedo(D4, 1, 0.6, [-0.03, 0, 0]), noDedo(D4, 2, 0.6, [-0.028, 0, 0]), add(noDedo(D4, 3, 0.5, [-0.022, 0, 0]), mul(D4.dirs[2], -0.03))],
      ].forEach(pts => peca(C, tubo(pts, { r: 0.0085, segs: 80, radial: 7 }), ramo));
      const teto = mat(COR.lig, { fibra: 12, rim: 1, linhas: 0, vidro: true });
      peca(C, tubo([[-0.42, EY + 0.03, -0.1], [-0.36, EY - 0.02, -0.215], [-0.22, EY - 0.08, -0.24], [-0.1, EY - 0.1, -0.235]], { r: 0.03, razao: 0.25, up: [0, 1, 0], segs: 30, radial: 14 }), teto, { deforma: false });
      C.rotulos = [];
      C.vista = { alvo: [-0.2, EY + 0.75, 0.35], dir: [-0.88, -0.12, -0.46], altura: 3.0 };
      C.pele = { dor: P3, dorR: 0.17, dedos: 'ulnar' };
      C.tick = (t, fixo, a) => {
        nerv.uniforms.uDor.value = 0.95 * a; nerv.uniforms.uDorT.value = tT; nerv.uniforms.uDorL.value = 0.06;
        ramo.uniforms.uDor.value = 0.35 * a; teto.uniforms.uDor.value = 0.4 * a;
        uPele.uDorK.value = 0.55 * a; uPele.uDedosK.value = a;
      };
    };

    /* 10. Epicondilite lateral (cotovelo de tenista): origem dos extensores no epicôndilo lateral */
    CONSTROI['epicondilite'] = () => {
      const C = cenaNova('epicondilite');
      ossosCotovelo(C, false);
      const ten = mat(COR.tendao, { fibra: 7, rim: 0.85, linhas: 0 });
      const O = [0.35, EY + 0.04, -0.04];
      const afina = s => 1.9 - 1.1 * smooth(0.05, 0.5, s);   // ventre muscular perto do cotovelo, tendão no punho
      const tubos = [
        [O, [0.31, EY + 0.4, -0.06], [0.25, -1.4, -0.1], [0.17, -0.45, -0.13], [0.09, -0.03, -0.13], [0.06, 0.24, -0.09]],      // extensor radial curto do carpo
        [add(O, [-0.03, 0.02, -0.04]), [0.24, EY + 0.45, -0.12], [0.14, -1.45, -0.16], [0.03, -0.45, -0.16], [-0.01, -0.03, -0.14], [-0.03, 0.2, -0.1]], // extensor dos dedos
        [[0.38, EY - 0.22, 0.0], [0.36, EY + 0.3, 0.0], [0.27, -1.45, -0.04], [0.2, -0.45, -0.09], [0.15, -0.03, -0.11], [0.15, 0.24, -0.08]],           // extensor radial longo
      ].map((pts, i) => { const g = tubo(pts, { r: 0.016, segs: 120, radial: 10 }); const m = i === 0 ? ten : mat(COR.tendao, { fibra: 7, rim: 0.85, linhas: 0 }); return { me: peca(C, g, m, { deforma: false }), m, g }; });
      tubos.forEach(({ g }) => { const pos = g.attributes.position.array, cen = g.userData.centros, ts = g.userData.ts; for (let i = 0; i < ts.length; i++) { const f = afina(ts[i]); for (let k = 0; k < 3; k++) pos[i * 3 + k] = cen[i * 3 + k] + (pos[i * 3 + k] - cen[i * 3 + k]) * f; } });
      C.rotulos = [];
      C.vista = { alvo: [0.3, EY + 0.6, 0.25], dir: [0.95, -0.05, 0.3], altura: 2.6 };
      C.pele = { dor: O, dorR: 0.15 };
      C.tick = (t, fixo, a) => {
        tubos.forEach(({ m }, i) => { m.uniforms.uDor.value = (i === 0 ? 0.95 : 0.55) * a; m.uniforms.uDorT.value = 0; m.uniforms.uDorL.value = 0.12; });
        uPele.uDorK.value = 0.55 * a;
      };
    };
  }

  /* ---------- controle ---------- */
  let atual = null, t0Anim = 0;
  return {
    TEXTOS: TEXTOS_DENTRO,
    triangulos: slug => { const C = garante(slug); return C ? C.itens.reduce((q, m) => q + m.geometry.index.count / 3, 0) : 0; },
    vista: slug => garante(slug) && CENAS[slug].vista,
    cena: slug => garante(slug),
    dor: slug => (garante(slug) && CENAS[slug].pele && CENAS[slug].pele.dor) || null,
    rotulos: slug => (garante(slug) ? CENAS[slug].rotulos : []),
    mundo: (p, cru) => { const v = typeof p === 'function' ? p() : p, q = cru ? v : deformaPonto(v); return new THREE.Vector3(MIRROR * q[0], q[1], q[2]); },
    escolhe(slug) { const t = performance.now(); atual = garante(slug) ? slug : null; this.cenaMs = Math.round(performance.now() - t); t0Anim = performance.now(); for (const s in CENAS) CENAS[s].g.visible = s === atual; },
    /* k: 0..1 (transição pele → dentro); fixo: movimento reduzido */
    tick(agora, kk, fixo) {
      k.uDentro.value = kk; raiz.visible = kk > 0.001 && !!atual;
      if (!pele) { const t = performance.now(); pele = deformavel(geoPele, true, true); tracosD = deformavel(geoTracos, true, false); this.pesosMs = Math.round(performance.now() - t); }
      zeraPose(); uPele.uDedosK.value = 0; uPele.uDorK.value = 0; uPele.uFocoK.value = 0;
      const C = atual && CENAS[atual];
      if (C) {
        C.dfm.forEach(d => { d.escala = null; });
        const pe = C.pele || {};
        if (pe.foco) { uPele.uFocoC.value.set(MIRROR * pe.foco[0], pe.foco[1], pe.foco[2]); uPele.uFocoR.value = pe.focoR; uPele.uFocoK.value = pe.focoK * kk; }
        if (pe.dor) { uPele.uDorC.value.set(MIRROR * pe.dor[0], pe.dor[1], pe.dor[2]); uPele.uDorR.value = pe.dorR; }
        C.tick((agora - t0Anim) / 1000, fixo, kk);
      }
      atualiza(pele); atualiza(tracosD);
      if (C) C.dfm.forEach(d => (d.vivo ? refazTubo(d) : atualiza(d, true)));
    },
  };
}
