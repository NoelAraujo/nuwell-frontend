import { num, palette } from './kit.js';

// Cores com significado fixo na disciplina.
const TRACAO = palette.blue,
  COMPRESSAO = palette.red,
  CARGA = palette.green,
  REACAO = palette.teal,
  CORTANTE = palette.purple,
  MOMENTO = palette.orange,
  CONCRETO = '#c9ced6',
  SOLO = '#c8a678';
const rad = Math.PI / 180,
  clamp = (x, a, b) => Math.min(b, Math.max(a, x)),
  faixa = (n, f) => Array.from({ length: n + 1 }, (_, i) => f(i / n)),
  circulo = (r, n = 40, cx = 0, cy = 0) =>
    Array.from({ length: n }, (_, i) => [
      cx + r * Math.cos((i / n) * 2 * Math.PI),
      cy + r * Math.sin((i / n) * 2 * Math.PI),
    ]);

/** Ampliação que respeita `limite` na figura. Arredonda para baixo: o fator informado é o desenhado. */
function ampliacao(valor, pedido, limite) {
  if (valor * pedido <= limite) return pedido;
  const a = limite / valor,
    casa = 10 ** (Math.floor(Math.log10(a)) - 1);
  return Math.floor(a / casa) * casa;
}
/** Sistema linear por eliminação de Gauss com pivô parcial. */
function resolver(A, b) {
  const n = b.length,
    M = A.map((row, i) => [...row, b[i]]);
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let i = c + 1; i < n; i++) if (Math.abs(M[i][c]) > Math.abs(M[p][c])) p = i;
    [M[c], M[p]] = [M[p], M[c]];
    for (let i = c + 1; i < n; i++) {
      const f = M[i][c] / M[c][c];
      if (f) for (let j = c; j <= n; j++) M[i][j] -= f * M[c][j];
    }
  }
  const x = Array(n).fill(0);
  for (let i = n - 1; i >= 0; i--) {
    let s = M[i][n];
    for (let j = i + 1; j < n; j++) s -= M[i][j] * x[j];
    x[i] = s / M[i][i];
  }
  return x;
}

/** Chapa com furos no plano XZ e espessura em Y, centrada em y = 0. */
function chapa(k, contorno, furos, espessura, color, opts = {}) {
  const pt = ([x, y]) => new k.T.Vector2(x, y),
    shape = new k.T.Shape(contorno.map(pt));
  for (const furo of furos) shape.holes.push(new k.T.Path(furo.map(pt)));
  const geometry = new k.T.ExtrudeGeometry(shape, { depth: espessura, bevelEnabled: false });
  geometry.translate(0, 0, -espessura / 2).rotateX(Math.PI / 2);
  return k.mesh(geometry, color, opts);
}
/** Seção [[y, n], ...] varrida por um eixo no plano XZ. n é a distância à esquerda do sentido do eixo. */
function varrido(k, secao, eixo, color, opts = {}) {
  const at = [],
    index = [],
    lados = secao.length,
    frames = eixo.map(([x, z], i) => {
      const a = eixo[Math.max(0, i - 1)],
        b = eixo[Math.min(eixo.length - 1, i + 1)],
        l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      return { x, z, nx: -(b[1] - a[1]) / l, nz: (b[0] - a[0]) / l };
    });
  const vertice = ({ x, z, nx, nz }, [y, n]) => at.push(x + n * nx, y, z + n * nz) / 3 - 1;
  // Seção redonda divide vértices entre faces; nas demais cada face tem os seus, para manter a aresta viva.
  for (let s = 0; s < lados; s++) {
    const base = at.length / 3;
    for (const f of frames) {
      vertice(f, secao[s]);
      vertice(f, secao[(s + 1) % lados]);
    }
    for (let i = 0; i < frames.length - 1; i++) {
      const v = base + 2 * i;
      index.push(v, v + 1, v + 2, v + 1, v + 3, v + 2);
    }
  }
  const tampa = k.T.ShapeUtils.triangulateShape(
    secao.map(([a, b]) => new k.T.Vector2(a, b)),
    [],
  );
  for (const f of [frames[0], frames.at(-1)]) {
    const base = at.length / 3;
    secao.forEach((p) => vertice(f, p));
    tampa.forEach((t) => index.push(...t.map((i) => base + i)));
  }
  const geometry = new k.T.BufferGeometry();
  geometry.setAttribute('position', new k.T.BufferAttribute(new Float32Array(at), 3));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  return k.mesh(geometry, color, { double: true, ...opts });
}
/** Faixa plana entre duas polilinhas, para diagramas desenhados sobre a peça. */
function entre(k, a, b, color, opts = {}) {
  const at = [],
    index = [];
  a.forEach((p, i) => {
    at.push(...p, ...b[i]);
    if (i) index.push(2 * i - 2, 2 * i - 1, 2 * i, 2 * i - 1, 2 * i + 1, 2 * i);
  });
  const geometry = new k.T.BufferGeometry();
  geometry.setAttribute('position', new k.T.BufferAttribute(new Float32Array(at), 3));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  return k.mesh(geometry, color, { look: 'flat', double: true, opacity: 0.35, ...opts });
}
/** Sólido de revolução parcial em torno de Z, com as faces do corte fechadas. contorno = [[raio, z], ...]. */
function corte(k, contorno, inicio, arco, color, opts = {}) {
  const g = k.group(opts.at, opts.to),
    pts = contorno.map(([r, z]) => new k.T.Vector2(r, z)),
    look = { ...opts, at: undefined, to: g, double: true };
  k.mesh(new k.T.LatheGeometry([...pts, pts[0]], opts.sides ?? 48, inicio, arco).rotateX(Math.PI / 2), color, look);
  for (const a of [inicio, inicio + arco])
    k.mesh(
      new k.T.ShapeGeometry(new k.T.Shape(pts)).rotateX(Math.PI / 2).rotateZ(a - Math.PI / 2),
      opts.face ?? color,
      look,
    );
  return g;
}
/** Seta curva de momento no plano XZ. */
function seta(k, [x, y, z], r, antihorario, color, opts = {}) {
  const s = antihorario ? 1 : -1,
    em = (a) => [x + s * r * Math.cos(a), y, z + r * Math.sin(a)],
    fim = (opts.fim ?? 190) * rad,
    g = k.group(undefined, opts.to);
  k.tube(
    faixa(20, (u) => em((opts.de ?? -40) * rad + u * (fim - (opts.de ?? -40) * rad))),
    opts.r ?? 1.1,
    color,
    { look: 'glow', to: g },
  );
  const p = em(fim);
  k.arrow(p, [p[0] - s * 7 * Math.sin(fim), y, p[2] + 7 * Math.cos(fim)], color, { r: opts.r ?? 1.1, to: g });
  return g;
}

// Símbolos de apoio. O ponto de apoio fica em (x, z) e a placa encosta em z - 18.
function base(k, x, z, to) {
  k.box(26, 22, 3, palette.dark, { at: [x, 0, z - 16.5], to });
  for (let i = -2; i <= 2; i++)
    k.rod([x + i * 5 + 2, -11.2, z - 15.4], [x + i * 5 - 2, -11.2, z - 17.6], 0.35, palette.white, { to, sides: 6 });
}
function apoioFixo(k, x, z, to) {
  k.prism([[-9, -15], [9, -15], [1.6, 0], [-1.6, 0]], 13, palette.steel, { plane: 'xz', at: [x, 0, z], to, look: 'metal' }); // prettier-ignore
  k.cylinder(2.6, 17, palette.yellow, { axis: 'y', at: [x, 0, z - 1.5], to });
  base(k, x, z, to);
}
function apoioMovel(k, x, z, to) {
  k.prism([[-8, -10], [8, -10], [1.6, 0], [-1.6, 0]], 13, palette.steel, { plane: 'xz', at: [x, 0, z], to, look: 'metal' }); // prettier-ignore
  k.cylinder(2.6, 17, palette.yellow, { axis: 'y', at: [x, 0, z - 1.5], to });
  for (const i of [-1, 1]) k.cylinder(2.5, 15, palette.brass, { axis: 'y', at: [x + i * 4.5, 0, z - 12.5], to });
  base(k, x, z, to);
}
/** Parede de engaste encostada em x. lado -1: parede à esquerda. */
function engaste(k, x, lado, altura, to) {
  k.box(9, 36, altura, CONCRETO, { at: [x + lado * 4.5, 0, altura / 2], to });
  for (let z = 5; z < altura - 2; z += 7)
    k.rod([x + lado * 9.3, -18.2, z - 3], [x + lado * 1.5, -18.2, z + 4], 0.4, palette.dark, { to, sides: 6 });
}

/* ───────────── Estruturas ───────────── */

const MODULO = { aco: 200, aluminio: 70, concreto: 25, madeira: 12 };
const secaoI = (b, h, t) => [
  [-b, -h],
  [b, -h],
  [b, -h + t],
  [t / 2, -h + t],
  [t / 2, h - t],
  [b, h - t],
  [b, h],
  [-b, h],
  [-b, h - t],
  [-t / 2, h - t],
  [-t / 2, -h + t],
  [-b, -h + t],
];
/** Viga por integração da linha elástica. M0 e R0 são as incógnitas na ponta esquerda. kN e m. */
function calcularViga({ apoio, carga, P, q, L, pos, mat, I }) {
  const EI = MODULO[mat] * I * 1e-2, // GPa·cm⁴ → kN·m²
    a = (L * pos) / 100,
    b = L - a,
    p = carga === 'q' ? 0 : P,
    w = carga === 'p' ? 0 : q,
    S = p * b + (w * L * L) / 2,
    T = (p * b * b) / 2 + (w * L ** 3) / 6,
    Y = (p * b ** 3) / 6 + (w * L ** 4) / 24;
  let R0,
    M0 = 0,
    giro = 0;
  if (apoio === 'bi') {
    R0 = S / L;
    giro = (Y - (R0 * L ** 3) / 6) / L;
  } else if (apoio === 'balanco') {
    R0 = p + w * L;
    M0 = -p * a - (w * L * L) / 2;
  } else if (apoio === 'misto') {
    R0 = (3 * ((S * L * L) / 2 - Y)) / L ** 3;
    M0 = S - R0 * L;
  } else {
    R0 = (12 * ((T * L) / 2 - Y)) / L ** 3;
    M0 = T / L - (R0 * L) / 2;
  }
  const pos0 = (x) => Math.max(0, x - a),
    V = (x, depois = x > a) => R0 - w * x - (depois ? p : 0),
    M = (x) => M0 + R0 * x - p * pos0(x) - (w * x * x) / 2,
    y = (x) => (giro * x + (M0 * x * x) / 2 + (R0 * x ** 3) / 6 - (p * pos0(x) ** 3) / 6 - (w * x ** 4) / 24) / EI;
  // O salto do cortante e os extremos do momento precisam entrar na amostra.
  const xs = faixa(60, (u) => u * L);
  for (const x of [a, R0 / (w || 1), (R0 - p) / (w || 1)]) if (x > 0 && x < L) xs.push(x);
  xs.sort((m, n) => m - n);
  const corte = xs.flatMap((x) => (x === a && p ? [[x, V(x, false)], [x, V(x, true)]] : [[x, V(x)]])), // prettier-ignore
    maior = (f) => xs.reduce((m, x) => (Math.abs(f(x)) > Math.abs(f(m)) + 1e-9 ? x : m), xs[0]);
  if (a === 0 && p) corte[0] = [0, V(0, true)];
  return { R0, RL: p + w * L - R0, M0, ML: M(L), a, p, w, L, xs, corte, M, y, xM: maior(M), xy: maior(y), maior };
}
const escalaViga = (v) => 100 + 8 * v.L;
function flechaViga(v, r) {
  const real = Math.abs(r.y(r.xy));
  return { real, amp: ampliacao((real * escalaViga(v)) / v.L, v.amp, 17) };
}
const viga = {
  id: 'mec-viga',
  name: 'Viga com diagramas',
  words: 'biapoiada engastada balanço cortante momento fletor flecha linha elástica cantilever',
  icon: 'M2 10h20M5 10l-2.5 5h5zM19 10l-2.5 5h5zM12 2v7M9.5 6.5L12 9l2.5-2.5M2 20q10-7 20 0',
  params: [
    {
      key: 'apoio',
      label: 'Apoios',
      options: [
        ['bi', 'Biapoiada'],
        ['balanco', 'Em balanço'],
        ['misto', 'Engastada e apoiada'],
        ['engaste', 'Biengastada'],
      ],
      value: 'bi',
    },
    {
      key: 'carga',
      label: 'Carga',
      options: [
        ['p', 'Concentrada'],
        ['q', 'Distribuída'],
        ['pq', 'As duas'],
      ],
      value: 'p',
    },
    { key: 'P', label: 'Força P', unit: 'kN', min: 0, max: 100, step: 1, value: 40, when: (v) => v.carga !== 'q' },
    { key: 'pos', label: 'Posição de P', unit: '% do vão', min: 0, max: 100, step: 1, value: 50, when: (v) => v.carga !== 'q' }, // prettier-ignore
    { key: 'q', label: 'Carga q', unit: 'kN/m', min: 0, max: 40, step: 1, value: 10, when: (v) => v.carga !== 'p' },
    { key: 'L', label: 'Vão', unit: 'm', min: 2, max: 10, step: 0.1, value: 6 },
    {
      key: 'mat',
      label: 'Material',
      options: [
        ['aco', 'Aço, 200 GPa'],
        ['aluminio', 'Alumínio, 70 GPa'],
        ['concreto', 'Concreto, 25 GPa'],
        ['madeira', 'Madeira, 12 GPa'],
      ],
      value: 'aco',
    },
    { key: 'I', label: 'Momento de inércia', unit: 'cm⁴', min: 500, max: 100000, step: 500, value: 8000 },
    { key: 'amp', label: 'Ampliar flecha', unit: 'vezes', min: 1, max: 200, step: 1, value: 50 },
    { key: 'diagramas', label: 'Diagramas V e M', value: true },
  ],
  readings(v) {
    const r = calcularViga(v),
      f = flechaViga(v, r),
      um = v.apoio === 'balanco';
    return [
      [um ? 'Reação no engaste' : 'Reações A e B', um ? num(r.R0) + ' kN' : `${num(r.R0)} e ${num(r.RL)} kN`],
      ['Cortante máximo', num(Math.max(...r.corte.map((p) => Math.abs(p[1])))) + ' kN'],
      ['Momento máximo', `${num(r.M(r.xM))} kN·m em x = ${num(r.xM)} m`],
      ['Flecha máxima', `${num(f.real * 1000)} mm em x = ${num(r.xy)} m`],
      ['Flecha na figura', 'ampliada ' + num(f.amp) + ' vezes'],
    ];
  },
  model:
    'EI·y″ = M(x), viga de Euler-Bernoulli, regime elástico, sem peso próprio. M positivo traciona a face de baixo e é desenhado para baixo; V positivo, para cima.',
  build(k, v) {
    const r = calcularViga(v),
      W = escalaViga(v),
      z0 = 24,
      { amp } = flechaViga(v, r),
      X = (x) => (x / v.L - 0.5) * W,
      Z = (x) => z0 + (r.y(x) * amp * W) / v.L;
    k.box(W + 44, 48, 2, palette.light, { at: [0, 4, -1] });
    varrido(k, secaoI(5, 6, 1.8), r.xs.map((x) => [X(x), Z(x)]), palette.steel, { look: 'metal' }); // prettier-ignore
    k.line([[X(0), -6, z0], [X(v.L), -6, z0]], palette.black, { dashed: true }); // prettier-ignore
    const engE = v.apoio !== 'bi',
      engD = v.apoio === 'engaste';
    if (engE) engaste(k, X(0), -1, 46);
    else apoioFixo(k, X(0), z0 - 6);
    if (engD) engaste(k, X(v.L), 1, 46);
    else if (v.apoio !== 'balanco') apoioMovel(k, X(v.L), z0 - 6);

    const maiorR = Math.max(Math.abs(r.R0), Math.abs(r.RL), 1e-9),
      reacao = (x, R, nome) => {
        if (Math.abs(R) < 0.005) return;
        k.arrow([x, -17, z0 - 4 - 18 * (R / maiorR) ** 0.5], [x, -17, z0 - 4], REACAO);
        k.label(nome + ' = ' + num(R) + ' kN', [x, -18, -6], { size: 8, color: REACAO });
      };
    reacao(X(0) + (engE ? 8 : 0), r.R0, v.apoio === 'balanco' ? 'R' : 'A');
    reacao(X(v.L) - (engD ? 8 : 0), r.RL, 'B');
    if (engE && Math.abs(r.M0) > 0.005) seta(k, [X(0) + 2, -19, z0], 14, true, REACAO, { de: -50, fim: 60 });
    if (engD && Math.abs(r.ML) > 0.005) seta(k, [X(v.L) - 2, -19, z0], 14, false, REACAO, { de: -50, fim: 60 });

    if (r.w) {
      const h = 9 + 0.35 * r.w,
        n = 10;
      for (let i = 0; i <= n; i++) {
        const x = (i / n) * v.L;
        k.arrow([X(x), 0, z0 + 8 + h], [X(x), 0, Z(x) + 6.5], CARGA, { r: 0.9 });
      }
      k.rod([X(0), 0, z0 + 8 + h], [X(v.L), 0, z0 + 8 + h], 0.9, CARGA, { look: 'glow' });
      k.label('q = ' + num(r.w) + ' kN/m', [X(v.L * (r.p && v.pos < 50 ? 0.78 : 0.22)), 0, z0 + 15 + h], { size: 8, color: CARGA }); // prettier-ignore
    }
    if (r.p) {
      const h = 17 + 0.18 * r.p + (r.w ? 9 + 0.35 * r.w : 0);
      k.arrow([X(r.a), -1, Z(r.a) + 6.5 + h], [X(r.a), -1, Z(r.a) + 6.5], CARGA, { r: 2 });
      k.label('P = ' + num(r.p) + ' kN', [X(r.a), -2, Z(r.a) + 13 + h], { size: 9, color: CARGA });
    }
    if (!v.diagramas) return;
    const alto = 92,
      largo = W + 44,
      z1 = 76;
    for (const s of [-1, 1]) k.rod([s * (W / 2 + 14), 25, 0], [s * (W / 2 + 14), 25, z1], 1.4, palette.steel);
    k.box(largo + 4, 2.4, alto + 4, palette.dark, { at: [0, 27, z1 + alto / 2] });
    const linhas = [
      { nome: 'V', un: 'kN', color: CORTANTE, pts: r.corte, marcas: [r.corte[0], r.corte.at(-1)] },
      { nome: 'M', un: 'kN·m', color: MOMENTO, pts: r.xs.map((x) => [x, r.M(x)]), baixo: true, marcas: [[r.xM, r.M(r.xM)]] }, // prettier-ignore
    ];
    k.panel(
      largo,
      alto,
      (c, w, h) => {
        const u = w / largo;
        linhas.forEach(({ nome, un, color, pts, baixo, marcas }, i) => {
          const topo = (i * h) / 2 + 9 * u,
            fundo = ((i + 1) * h) / 2 - 8 * u,
            lo = Math.min(0, ...pts.map((p) => p[1])),
            hi = Math.max(0, ...pts.map((p) => p[1]), lo + 1e-6),
            e = (fundo - topo) / (hi - lo),
            PX = (x) => w / 2 + X(x) * u,
            PY = (y) => (baixo ? topo + (y - lo) * e : fundo - (y - lo) * e);
          c.beginPath();
          c.moveTo(PX(0), PY(0));
          pts.forEach(([x, y]) => c.lineTo(PX(x), PY(y)));
          c.lineTo(PX(v.L), PY(0));
          c.closePath();
          c.fillStyle = color + '33';
          c.fill();
          c.lineWidth = 1 * u;
          c.lineJoin = 'round';
          c.strokeStyle = color;
          c.stroke();
          c.lineWidth = 0.6 * u;
          c.strokeStyle = '#39455c';
          c.beginPath();
          c.moveTo(PX(0), PY(0));
          c.lineTo(PX(v.L), PY(0));
          c.stroke();
          c.fillStyle = color;
          c.textBaseline = 'middle';
          c.textAlign = 'left';
          c.font = `700 ${9 * u}px system-ui, sans-serif`;
          c.fillText(nome, 5 * u, (topo + fundo) / 2 - 3 * u);
          c.font = `${5 * u}px system-ui, sans-serif`;
          c.fillText(un, 5 * u, (topo + fundo) / 2 + 5 * u);
          c.font = `600 ${7 * u}px system-ui, sans-serif`;
          for (const [x, y] of marcas) {
            if (Math.abs(y) < 0.005) continue;
            c.textAlign = x < v.L * 0.15 ? 'left' : x > v.L * 0.85 ? 'right' : 'center';
            c.fillText(num(y), PX(x) + (c.textAlign === 'center' ? 0 : x < v.L / 2 ? 2 : -2) * u, PY(y) + (y > 0 === !!baixo ? 5 : -4) * u); // prettier-ignore
          }
        });
        c.fillStyle = '#d4dae5';
        c.fillRect(3 * u, h / 2, w - 6 * u, 0.4 * u);
      },
      { at: [0, 25.6, z1 + alto / 2] },
    );
  },
};

/** Treliça plana pelo método dos nós. Devolve nós em metros e o esforço de cada barra, tração positiva. */
function calcularTrelica({ tipo, n, L, H, P, onde, no }) {
  const d = L / n,
    nos = faixa(n, (u) => [u * L, 0]),
    barras = [];
  const liga = (a, b, papel) => barras.push({ a, b, papel });
  for (let i = 0; i < n; i++) liga(i, i + 1, 'banzo inferior');
  if (tipo === 'warren') {
    for (let i = 0; i < n; i++) nos.push([(i + 0.5) * d, H]);
    for (let i = 0; i < n - 1; i++) liga(n + 1 + i, n + 2 + i, 'banzo superior');
    for (let i = 0; i < n; i++) {
      liga(i, n + 1 + i, 'diagonal');
      liga(n + 1 + i, i + 1, 'diagonal');
    }
  } else {
    const topo = (i) => n + i;
    for (let i = 1; i < n; i++) nos.push([i * d, H]);
    for (let i = 1; i < n - 1; i++) liga(topo(i), topo(i + 1), 'banzo superior');
    for (let i = 1; i < n; i++) liga(i, topo(i), 'montante');
    liga(0, topo(1), 'diagonal');
    liga(topo(n - 1), n, 'diagonal');
    for (let i = 1; i < n - 1; i++) {
      // Pratt: a diagonal desce para o centro. Howe: sobe para o centro.
      const desce = i < n / 2 === (tipo === 'pratt');
      if (desce) liga(topo(i), i + 1, 'diagonal');
      else liga(i, topo(i + 1), 'diagonal');
    }
  }
  const cargas = nos.map((_, i) =>
    onde === 'um' ? (i === clamp(Math.round(no), 1, n - 1) ? P : 0) : i > 0 && i < n ? P : 0,
  );
  // Incógnitas: barras, reação horizontal em 0 e verticais em 0 e n. Duas equações por nó.
  const A = nos.flatMap(() => [0, 0].map(() => Array(barras.length + 3).fill(0))),
    rhs = cargas.flatMap((p) => [0, p]);
  barras.forEach((m, j) => {
    const [x1, y1] = nos[m.a],
      [x2, y2] = nos[m.b],
      l = Math.hypot(x2 - x1, y2 - y1);
    A[2 * m.a][j] = (x2 - x1) / l;
    A[2 * m.a + 1][j] = (y2 - y1) / l;
    A[2 * m.b][j] = (x1 - x2) / l;
    A[2 * m.b + 1][j] = (y1 - y2) / l;
  });
  const m = barras.length;
  A[0][m] = A[1][m + 1] = A[2 * n + 1][m + 2] = 1;
  const x = resolver(A, rhs);
  barras.forEach((b, i) => (b.N = Math.abs(x[i]) < 1e-9 * (P + 1) ? 0 : x[i]));
  const extremo = (s) => barras.reduce((a, b) => (s * b.N > s * a.N + 1e-9 ? b : a));
  return { nos, barras, cargas, RA: x[m + 1], RB: x[m + 2], tracao: extremo(1), compressao: extremo(-1) };
}
const trelica = {
  id: 'mec-trelica',
  name: 'Treliça de ponte',
  words: 'pratt warren howe método dos nós barras tração compressão isostática',
  icon: 'M2 18h20L17 8H7zM7 8v10M12 8v10M17 8v10M7 8l5 10 5-10',
  params: [
    {
      key: 'tipo',
      label: 'Tipo',
      options: [
        ['pratt', 'Pratt'],
        ['howe', 'Howe'],
        ['warren', 'Warren'],
      ],
      value: 'pratt',
    },
    {
      key: 'n',
      label: 'Painéis',
      options: [
        ['4', '4'],
        ['6', '6'],
        ['8', '8'],
      ],
      value: '6',
    },
    { key: 'L', label: 'Vão', unit: 'm', min: 16, max: 40, step: 1, value: 24 },
    { key: 'H', label: 'Altura', unit: 'm', min: 3, max: 8, step: 0.1, value: 5 },
    {
      key: 'onde',
      label: 'Carga',
      options: [
        ['todos', 'Em todos os nós'],
        ['um', 'Em um nó'],
      ],
      value: 'todos',
    },
    { key: 'no', label: 'Nó carregado', min: 1, max: 7, step: 1, value: 3, when: (v) => v.onde === 'um' },
    { key: 'P', label: 'Força por nó', unit: 'kN', min: 10, max: 200, step: 5, value: 60 },
    { key: 'valores', label: 'Esforço em cada barra', value: false },
  ],
  readings(v) {
    const r = calcularTrelica({ ...v, n: +v.n });
    return [
      ['Reações A e B', `${num(r.RA)} e ${num(r.RB)} kN`],
      ['Maior tração', `${num(r.tracao.N)} kN, ${r.tracao.papel}`],
      ['Maior compressão', `${num(-r.compressao.N)} kN, ${r.compressao.papel}`],
      ['Barras + 3 = 2 × nós', `${r.barras.length} + 3 = 2 × ${r.nos.length}`],
    ];
  },
  model: (v) =>
    'ΣFx = ΣFy = 0 em cada nó, resolvido em conjunto. Nós rotulados, sem peso próprio. Azul: tração; vermelho: compressão; cinza: barra sem esforço. Grossura proporcional à força.' +
    (v.onde === 'um' && v.no > v.n - 1 ? ' O nó pedido não existe; a carga foi para o último nó interno.' : ''),
  build(k, v) {
    const n = +v.n,
      r = calcularTrelica({ ...v, n }),
      s = 190 / v.L,
      z0 = 46,
      fundo = 19,
      em = (i, y) => [(r.nos[i][0] - v.L / 2) * s, y, z0 + r.nos[i][1] * s],
      maior = Math.max(...r.barras.map((b) => Math.abs(b.N))),
      cor = (N) => (N === 0 ? palette.steel : N > 0 ? TRACAO : COMPRESSAO);
    for (const y of [-fundo, fundo]) {
      for (const b of r.barras)
        k.rod(em(b.a, y), em(b.b, y), 0.9 + (2.3 * Math.abs(b.N)) / maior, cor(b.N), { sides: 14 });
      r.nos.forEach((_, i) => k.cylinder(3.6, 5.4, palette.dark, { axis: 'y', at: em(i, y), sides: 20 }));
    }
    // Travessas e tabuleiro entre as duas treliças.
    for (let i = 0; i <= n; i++) k.rod(em(i, -fundo), em(i, fundo), 1.4, palette.steel, { sides: 10 });
    r.nos.forEach((_, i) => i > n && k.rod(em(i, -fundo), em(i, fundo), 0.9, palette.steel, { sides: 10 }));
    k.box(190, 30, 2, '#59667a', { at: [0, 0, z0 + 2.6] });
    for (let i = 0; i < 9; i++) k.box(10, 1, 0.5, palette.white, { at: [(i - 4) * 20, 0, z0 + 3.8], round: 0.1 });
    for (const lado of [-1, 1]) {
      const x = lado * 95;
      k.box(30, 58, 22, CONCRETO, { at: [x, 0, 11] });
      for (const y of [-fundo, fundo]) (lado < 0 ? apoioFixo : apoioMovel)(k, x, z0 - 4, k.group([0, y, 0]));
    }
    r.cargas.forEach((p, i) => {
      if (!p) return;
      const [x, , z] = em(i, 0);
      k.arrow([x, -fundo, z - 5], [x, -fundo, z - 17 - v.P * 0.11], CARGA, { r: 1.5 });
    });
    const alvo = v.onde === 'um' ? clamp(Math.round(v.no), 1, n - 1) : n / 2;
    k.label('P = ' + num(v.P) + ' kN', [em(alvo, 0)[0], -fundo - 2, z0 - 25 - v.P * 0.11], { size: 8, color: CARGA });
    if (v.valores)
      for (const b of r.barras) {
        const p = em(b.a, -fundo - 4),
          q = em(b.b, 0);
        k.label(num(b.N), [(p[0] + q[0]) / 2, p[1], (p[2] + q[2]) / 2], { size: 6.5, color: cor(b.N) });
      }
  },
};

/** Pórtico plano pelo método da rigidez: 4 nós, 3 barras, barras de mesma seção. kN e m. */
function calcularPortico({ base, L, h, H, q, I }) {
  const E = 200e6,
    EI = E * I * 1e-8,
    EA = E * 80e-4,
    nos = [
      [0, 0],
      [0, h],
      [L, h],
      [L, 0],
    ],
    K = Array.from({ length: 12 }, () => Array(12).fill(0)),
    F = Array(12).fill(0);
  F[3] = H;
  const barras = [0, 1, 2].map((e) => {
    const [x1, z1] = nos[e],
      [x2, z2] = nos[e + 1],
      l = Math.hypot(x2 - x1, z2 - z1),
      c = (x2 - x1) / l,
      s = (z2 - z1) / l,
      p = e === 1 ? -q : 0,
      a = EA / l,
      b = (12 * EI) / l ** 3,
      d = (6 * EI) / l ** 2,
      f = (4 * EI) / l;
    const kl = [
      [a, 0, 0, -a, 0, 0],
      [0, b, d, 0, -b, d],
      [0, d, f, 0, -d, f / 2],
      [-a, 0, 0, a, 0, 0],
      [0, -b, -d, 0, b, -d],
      [0, d, f / 2, 0, -d, f],
    ];
    const giro = [
      [c, s, 0, 0, 0, 0],
      [-s, c, 0, 0, 0, 0],
      [0, 0, 1, 0, 0, 0],
      [0, 0, 0, c, s, 0],
      [0, 0, 0, -s, c, 0],
      [0, 0, 0, 0, 0, 1],
    ];
    const fixos = [0, (-p * l) / 2, (-p * l * l) / 12, 0, (-p * l) / 2, (p * l * l) / 12];
    for (let i = 0; i < 6; i++)
      for (let m = 0; m < 6; m++) {
        F[3 * e + i] -= giro[m][i] * fixos[m];
        for (let j = 0; j < 6; j++)
          for (let o = 0; o < 6; o++) K[3 * e + i][3 * e + j] += giro[m][i] * kl[m][o] * giro[o][j];
      }
    return { l, c, s, p, kl, giro, fixos, x1, z1 };
  });
  const presos = [0, 1, 9, 10, ...(base === 'engaste' ? [2, 11] : [])];
  for (const i of presos) {
    K[i] = K[i].map((_, j) => (i === j ? 1 : 0));
    F[i] = 0;
  }
  const u = resolver(K, F);
  for (const [e, b] of barras.entries()) {
    const local = b.giro.map((row) => row.reduce((t, g, j) => t + g * u[3 * e + j], 0)),
      f = b.kl.map((row, i) => row.reduce((t, g, j) => t + g * local[j], b.fixos[i]));
    b.f = f;
    // M positivo traciona o lado -n da barra (embaixo, na viga).
    b.M = (x) => f[1] * x - f[2] + (b.p * x * x) / 2;
    b.desloc = (x) => {
      const t = x / b.l,
        v =
          local[1] * (1 - 3 * t * t + 2 * t ** 3) +
          local[2] * b.l * (t - 2 * t * t + t ** 3) +
          local[4] * (3 * t * t - 2 * t ** 3) +
          local[5] * b.l * (t ** 3 - t * t) +
          (b.p * x * x * (b.l - x) ** 2) / (24 * EI),
        a = local[0] + (local[3] - local[0]) * t;
      return [a * b.c - v * b.s, a * b.s + v * b.c];
    };
  }
  const [e1, , e3] = barras;
  return {
    barras,
    topo: u[3],
    // Reações: esforço na ponta da barra levado aos eixos globais.
    A: [e1.f[0] * e1.c - e1.f[1] * e1.s, e1.f[0] * e1.s + e1.f[1] * e1.c, e1.f[2]],
    B: [e3.f[3] * e3.c - e3.f[4] * e3.s, e3.f[3] * e3.s + e3.f[4] * e3.c, e3.f[5]],
    maior: Math.max(...barras.flatMap((b) => faixa(40, (t) => Math.abs(b.M(t * b.l))))),
  };
}
function flechaPortico(v, r) {
  const real = Math.max(...r.barras.flatMap((b) => faixa(20, (t) => Math.hypot(...b.desloc(t * b.l)))));
  return ampliacao(real * 18, v.amp, 13);
}
const portico = {
  id: 'mec-portico',
  name: 'Pórtico plano',
  words: 'quadro rígido galpão vento carga lateral momento rigidez',
  icon: 'M5 21V5h14v16M2 21h6M16 21h6M1 5h3M2.5 3.2L4.6 5 2.5 6.8',
  params: [
    {
      key: 'base',
      label: 'Base dos pilares',
      options: [
        ['engaste', 'Engastada'],
        ['rotula', 'Rotulada'],
      ],
      value: 'engaste',
    },
    { key: 'H', label: 'Força lateral', unit: 'kN', min: 0, max: 100, step: 1, value: 40 },
    { key: 'q', label: 'Carga na viga', unit: 'kN/m', min: 0, max: 40, step: 1, value: 12 },
    { key: 'L', label: 'Vão', unit: 'm', min: 4, max: 10, step: 0.1, value: 7 },
    { key: 'h', label: 'Altura', unit: 'm', min: 3, max: 6, step: 0.1, value: 4.5 },
    { key: 'I', label: 'Momento de inércia', unit: 'cm⁴', min: 2000, max: 60000, step: 500, value: 15000 },
    { key: 'amp', label: 'Ampliar deformação', unit: 'vezes', min: 1, max: 200, step: 1, value: 40 },
    { key: 'diagrama', label: 'Momento fletor', value: true },
  ],
  readings(v) {
    const r = calcularPortico(v);
    return [
      ['Momento máximo', num(r.maior) + ' kN·m'],
      ['Deslocamento do topo', `${num(r.topo * 1000)} mm`],
      ['Reações verticais', `${num(r.A[1])} e ${num(r.B[1])} kN`],
      ['Reações horizontais', `${num(r.A[0])} e ${num(r.B[0])} kN`],
      ['Deformação na figura', 'ampliada ' + num(flechaPortico(v, r)) + ' vezes'],
    ];
  },
  model:
    'Método da rigidez com K·u = F, barras de aço iguais, nós rígidos, área de 80 cm² e sem efeito de segunda ordem. O momento é desenhado no lado tracionado.',
  build(k, v) {
    const r = calcularPortico(v),
      s = 18,
      amp = flechaPortico(v, r),
      z0 = 20,
      em = (b, x) => [(b.x1 + b.c * x - v.L / 2) * s, z0 + (b.z1 + b.s * x) * s];
    k.box(v.L * s + 60, 50, 2, palette.light, { at: [0, 0, -1] });
    const rotas = r.barras.map((b) =>
      faixa(24, (t) => {
        const [x, z] = em(b, t * b.l),
          [dx, dz] = b.desloc(t * b.l);
        return [x + dx * amp * s, z + dz * amp * s];
      }),
    );
    for (const rota of rotas) varrido(k, secaoI(4.5, 4.5, 1.6), rota, palette.steel, { look: 'metal' });
    // Nó rígido: bloco no encontro de pilar e viga.
    for (const [x, z] of [rotas[1][0], rotas[1].at(-1)]) k.box(10, 10, 10, palette.dark, { at: [x, 0, z] });
    k.line(
      [em(r.barras[0], 0), em(r.barras[1], 0), em(r.barras[2], 0), em(r.barras[2], v.h)].map(([x, z]) => [x, -7, z]),
      palette.black,
      { dashed: true },
    );
    for (const x of [-1, 1].map((l) => (l * v.L * s) / 2)) {
      if (v.base === 'rotula') apoioFixo(k, x, 18);
      else {
        k.box(30, 30, 18, CONCRETO, { at: [x, 0, 9] });
        k.box(18, 18, 2, palette.dark, { at: [x, 0, 19] });
      }
    }
    const topo = z0 + v.h * s;
    if (v.H) {
      const [x, z] = rotas[1][0];
      k.arrow([x - 22 - v.H * 0.22, 0, z], [x - 5.5, 0, z], CARGA, { r: 2 });
      k.label('H = ' + num(v.H) + ' kN', [x - 24 - v.H * 0.15, 0, z + 12], { size: 9, color: CARGA });
    }
    if (v.q) {
      const h = 10 + v.q * 0.35,
        n = Math.round(v.L * 1.5);
      for (let i = 0; i <= n; i++) {
        const [x, z] = rotas[1][Math.round((i / n) * 24)];
        k.arrow([x, 0, topo + 16 + h], [x, 0, z + 5.5], CARGA, { r: 0.9 });
      }
      k.rod([rotas[1][0][0], 0, topo + 16 + h], [rotas[1].at(-1)[0], 0, topo + 16 + h], 0.9, CARGA, { look: 'glow' });
      k.label('q = ' + num(v.q) + ' kN/m', [0, 0, topo + 24 + h], { size: 9, color: CARGA });
    }
    if (!v.diagrama || r.maior < 1e-6) return;
    let pico = { M: 0 };
    for (const b of r.barras) {
      const pe = [],
        ponta = [];
      for (const t of faixa(40, (u) => u)) {
        const M = b.M(t * b.l),
          [x, z] = em(b, t * b.l),
          d = (-M / r.maior) * 24,
          p = [x - b.s * d, -8, z + b.c * d];
        pe.push([x, -8, z]);
        ponta.push(p);
        if (Math.abs(M) > Math.abs(pico.M) + 1e-6) pico = { M, p };
      }
      entre(k, pe, ponta, MOMENTO);
      k.line([pe[0], ...ponta, pe.at(-1)], MOMENTO);
    }
    k.sphere(1.8, MOMENTO, { at: pico.p });
    k.label(num(Math.abs(pico.M)) + ' kN·m', [pico.p[0], -9, pico.p[2] - 8], { size: 9, color: '#b3520f' });
  },
};

// Raiz de tan x = x, que define a coluna engastada e rotulada.
const X1 = 4.493409;
const FLAMBAGEM = {
  livre: { nome: 'Engastado e livre', K: 2, f: (u) => 1 - Math.cos((Math.PI * u) / 2) },
  rotulas: { nome: 'Duas rótulas', K: 1, f: (u) => Math.sin(Math.PI * u), onda: [0, 1] },
  misto: {
    nome: 'Engastado e rotulado',
    K: Math.PI / X1,
    f: (u) => (Math.sin(X1 * u) - X1 * Math.cos(X1 * u) + X1 * (1 - u)) / 6.2833,
    onda: [1 - Math.PI / X1, 1],
  },
  engastes: { nome: 'Dois engastes', K: 0.5, f: (u) => (1 - Math.cos(2 * Math.PI * u)) / 2, onda: [0.25, 0.75] },
};
const MATERIAL_PILAR = { aco: [200, 250], aluminio: [70, 240], madeira: [10, 30] };
function calcularPilar({ apoio, L, d, mat, P }) {
  const [E, fy] = MATERIAL_PILAR[mat],
    { K } = FLAMBAGEM[apoio],
    I = (Math.PI * (d / 100) ** 4) / 64,
    A = (Math.PI * (d / 100) ** 2) / 4,
    Pcr = (Math.PI ** 2 * E * 1e6 * I) / (K * L) ** 2,
    Py = fy * 1e3 * A;
  return { K, Pcr, Py, esbeltez: (K * L) / (d / 400), limite: Math.PI * Math.sqrt((E * 1e3) / fy), x: P / Pcr };
}
const pilar = {
  id: 'mec-pilar',
  name: 'Flambagem de pilar',
  words: 'coluna euler carga crítica esbeltez comprimento efetivo instabilidade',
  icon: 'M6 22h12M6 4h12M12 4q7 9 0 18M12 1v3',
  params: [
    { key: 'apoio', label: 'Extremidades', options: Object.entries(FLAMBAGEM).map(([id, a]) => [id, a.nome]), value: 'rotulas' }, // prettier-ignore
    { key: 'P', label: 'Carga aplicada', unit: 'kN', min: 0, max: 800, step: 1, value: 110 },
    { key: 'L', label: 'Comprimento', unit: 'm', min: 1, max: 6, step: 0.1, value: 3 },
    { key: 'd', label: 'Diâmetro', unit: 'cm', min: 4, max: 15, step: 0.1, value: 6 },
    {
      key: 'mat',
      label: 'Material',
      options: [
        ['aco', 'Aço'],
        ['aluminio', 'Alumínio'],
        ['madeira', 'Madeira'],
      ],
      value: 'aco',
    },
  ],
  readings(v) {
    const r = calcularPilar(v);
    return [
      ['Carga crítica de Euler', num(r.Pcr) + ' kN'],
      ['Comprimento efetivo', `${num(r.K * v.L)} m, K = ${num(r.K, 2)}`],
      ['Esbeltez', `${num(r.esbeltez)} (Euler vale acima de ${num(r.limite)})`],
      ['Carga de escoamento', num(r.Py) + ' kN'],
      ['Situação', v.P >= Math.min(r.Pcr, r.Py) ? (r.Pcr <= r.Py ? 'Flamba' : 'Escoa antes de flambar') : 'Estável'],
    ];
  },
  model: (v) =>
    `Pcr = π²EI/(KL)², seção cheia. A forma é a do 1º modo; a amplitude é ilustrativa e cresce com 1/(1 − P/Pcr), como em um pilar quase reto.` +
    (calcularPilar(v).esbeltez < calcularPilar(v).limite ? ' Este pilar é curto: a fórmula de Euler superestima a carga.' : ''), // prettier-ignore
  build(k, v) {
    const r = calcularPilar(v),
      { f, onda } = FLAMBAGEM[v.apoio],
      alto = 50 + 14 * v.L,
      raio = 1.6 + v.d * 0.32,
      z0 = 22,
      perto = r.x >= 1 ? 1 : Math.min(1, 0.045 / (1 - r.x)),
      desvio = 24 * perto,
      escoa = v.P >= r.Py,
      cor = r.x >= 1 || escoa ? COMPRESSAO : r.x > 0.7 ? palette.orange : palette.steel;
    const X = (u) => desvio * f(u),
      // O encurtamento do topo acompanha a curva para o comprimento do eixo não mudar.
      pts = faixa(48, (u) => u);
    let arco = 0;
    for (let i = 1; i < pts.length; i++) arco += Math.hypot(X(pts[i]) - X(pts[i - 1]), alto / 48);
    const h = alto - (arco - alto);
    k.box(84, 46, 8, palette.dark, { at: [0, 0, 4] });
    const fixoEmbaixo = v.apoio !== 'rotulas',
      rotulaEm = (z, s, x = 0) => {
        k.box(26, 26, 5, palette.steel, { at: [x, 0, z - s * 8], look: 'metal' });
        k.prism([[-8, -6 * s], [8, -6 * s], [0, 2 * s]], 15, palette.steel, { plane: 'xz', at: [x, 0, z], look: 'metal' }); // prettier-ignore
        k.cylinder(2.6, 19, palette.yellow, { axis: 'y', at: [x, 0, z] });
      };
    if (fixoEmbaixo) k.box(30, 30, z0 - 8, CONCRETO, { at: [0, 0, 8 + (z0 - 8) / 2] });
    else {
      k.box(26, 26, 4, palette.steel, { at: [0, 0, 10] });
      rotulaEm(z0, 1);
    }
    varrido(k, circulo(raio, 22), pts.map((u) => [X(u), z0 + u * h]), cor, { look: 'metal' }); // prettier-ignore
    k.line([[0, -raio - 1, z0], [0, -raio - 1, z0 + alto]], palette.black, { dashed: true }); // prettier-ignore
    const topo = z0 + h,
      xt = v.apoio === 'livre' ? X(1) : 0;
    if (v.apoio === 'rotulas' || v.apoio === 'misto') rotulaEm(topo, -1);
    else k.box(26, 26, 12, v.apoio === 'livre' ? palette.steel : CONCRETO, { at: [xt, 0, topo + 6] });
    const placa = topo + (v.apoio === 'rotulas' || v.apoio === 'misto' ? 10.5 : 12);
    if (v.apoio !== 'livre') {
      // Guias: o topo desce, mas não anda para o lado.
      for (const s of [-1, 1])
        k.rod([s * 34, 12, 8], [s * 34, 12, z0 + alto + 26], 2, palette.steel, { look: 'metal' });
      k.box(80, 8, 6, palette.dark, { at: [0, 12, placa + 3] });
      for (const s of [-1, 1]) k.cylinder(4, 10, palette.brass, { at: [s * 34, 12, placa + 3], look: 'metal' });
    }
    const seta0 = placa + (v.apoio === 'livre' ? 1 : 7);
    k.arrow([xt, 0, seta0 + 16 + Math.sqrt(v.P) * 0.9], [xt, 0, seta0], v.P ? CARGA : palette.steel, { r: 2.4 });
    k.label(`P = ${num(v.P)} kN`, [xt, 0, seta0 + 25 + Math.sqrt(v.P) * 0.9], { size: 9, color: CARGA });
    if (onda) {
      const [a, b] = onda.map((u) => z0 + u * h),
        x = 46;
      k.rod([x, 0, a], [x, 0, b], 0.6, CORTANTE);
      for (const z of [a, b]) k.rod([x - 4, 0, z], [x + 4, 0, z], 0.6, CORTANTE);
      for (const u of onda) k.sphere(raio * 0.62, palette.yellow, { at: [X(u), -raio * 0.75, z0 + u * h] });
      k.label('KL', [x + 9, 0, (a + b) / 2], { size: 9, color: CORTANTE });
    } else k.label('KL = 2L', [X(0.5) - 26, 0, z0 + h / 2], { size: 9, color: CORTANTE });
  },
};

/** Seção em retângulos [largura, altura, x, z] do centro de cada um, em mm, e o contorno para desenhar. */
function calcularPerfil({ forma, h, b, tw, tf, M }) {
  const w = Math.min(tw, b * 0.45),
    t = Math.min(tf, h * 0.45),
    alma = h - 2 * t;
  let partes,
    contorno,
    furos = [];
  if (forma === 'i') {
    partes = [[b, t, 0, t / 2], [w, alma, 0, h / 2], [b, t, 0, h - t / 2]]; // prettier-ignore
    contorno = [[-b / 2, 0], [b / 2, 0], [b / 2, t], [w / 2, t], [w / 2, h - t], [b / 2, h - t], [b / 2, h], [-b / 2, h], [-b / 2, h - t], [-w / 2, h - t], [-w / 2, t], [-b / 2, t]]; // prettier-ignore
  } else if (forma === 't') {
    partes = [[w, h - t, 0, (h - t) / 2], [b, t, 0, h - t / 2]]; // prettier-ignore
    contorno = [[-w / 2, 0], [w / 2, 0], [w / 2, h - t], [b / 2, h - t], [b / 2, h], [-b / 2, h], [-b / 2, h - t], [-w / 2, h - t]]; // prettier-ignore
  } else if (forma === 'u') {
    partes = [[b, t, 0, t / 2], [w, alma, w / 2 - b / 2, h / 2], [b, t, 0, h - t / 2]]; // prettier-ignore
    contorno = [[-b / 2, 0], [b / 2, 0], [b / 2, t], [w - b / 2, t], [w - b / 2, h - t], [b / 2, h - t], [b / 2, h], [-b / 2, h]]; // prettier-ignore
  } else {
    contorno = [[-b / 2, 0], [b / 2, 0], [b / 2, h], [-b / 2, h]]; // prettier-ignore
    if (forma === 'caixao') {
      partes = [[b, t, 0, t / 2], [w, alma, w / 2 - b / 2, h / 2], [w, alma, b / 2 - w / 2, h / 2], [b, t, 0, h - t / 2]]; // prettier-ignore
      furos = [[[w - b / 2, t], [b / 2 - w, t], [b / 2 - w, h - t], [w - b / 2, h - t]]]; // prettier-ignore
    } else partes = [[b, h, 0, h / 2]];
  }
  const A = partes.reduce((s, [B, H]) => s + B * H, 0),
    xc = partes.reduce((s, [B, H, x]) => s + B * H * x, 0) / A,
    zc = partes.reduce((s, [B, H, , z]) => s + B * H * z, 0) / A,
    Ix = partes.reduce((s, [B, H, , z]) => s + (B * H ** 3) / 12 + B * H * (z - zc) ** 2, 0),
    Iy = partes.reduce((s, [B, H, x]) => s + (H * B ** 3) / 12 + B * H * (x - xc) ** 2, 0);
  // σ em MPa: M em kN·m → N·mm.
  return { partes, contorno, furos, A, xc, zc, Ix, Iy, sigma: (z) => (-M * 1e6 * (z - zc)) / Ix };
}
const perfil = {
  id: 'mec-perfil',
  name: 'Perfil e tensão normal',
  words: 'seção transversal momento de inércia I T U caixão centroide linha neutra flexão módulo resistente',
  icon: 'M5 4h14v4h-5v8h5v4H5v-4h5V8H5z',
  params: [
    {
      key: 'forma',
      label: 'Seção',
      options: [
        ['i', 'I'],
        ['t', 'T'],
        ['u', 'U'],
        ['caixao', 'Caixão'],
        ['cheia', 'Retangular cheia'],
      ],
      value: 'i',
    },
    { key: 'h', label: 'Altura', unit: 'mm', min: 100, max: 600, step: 5, value: 400 },
    { key: 'b', label: 'Largura', unit: 'mm', min: 60, max: 400, step: 5, value: 240 },
    { key: 'tw', label: 'Espessura da alma', unit: 'mm', min: 4, max: 40, step: 1, value: 16, when: (v) => v.forma !== 'cheia' }, // prettier-ignore
    { key: 'tf', label: 'Espessura da mesa', unit: 'mm', min: 4, max: 50, step: 1, value: 26, when: (v) => v.forma !== 'cheia' }, // prettier-ignore
    { key: 'M', label: 'Momento fletor', unit: 'kN·m', min: 0, max: 500, step: 5, value: 200 },
  ],
  readings(v) {
    const r = calcularPerfil(v);
    return [
      ['Área', num(r.A / 100) + ' cm²'],
      ['Centroide, da base', num(r.zc) + ' mm'],
      ['Inércia em x e y', `${num(r.Ix / 1e4)} e ${num(r.Iy / 1e4)} cm⁴`],
      ['Módulo resistente', num(r.Ix / Math.max(r.zc, v.h - r.zc) / 1000) + ' cm³'],
      ['Tensão no topo e na base', `${num(r.sigma(v.h))} e ${num(r.sigma(0))} MPa`],
    ];
  },
  model:
    'I = Σ(I₀ + A·d²) e σ = −M·y/I, flexão em torno do eixo x, regime elástico, cantos vivos. M positivo traciona a base. Azul: tração; vermelho: compressão.',
  build(k, v) {
    const r = calcularPerfil(v),
      s = 0.22,
      S = (list) => list.map(([x, z]) => [x * s, z * s]),
      fundo = 110,
      frente = -fundo / 2,
      z0 = 14;
    const g = k.group([0, 10, z0]);
    chapa(k, S(r.contorno), r.furos.map(S), fundo, palette.steel, { to: g, look: 'metal' });
    for (const y of [-30, 34])
      k.box(Math.max(60, v.b * s + 24), 12, z0, palette.dark, { at: [0, 10 + y, z0 / 2 - 0.1] });
    // Face da frente colorida pela tensão.
    const pior = Math.max(Math.abs(r.sigma(0)), Math.abs(r.sigma(v.h))),
      claro = new k.T.Color('#f3f5f9'),
      tom = (z) => {
        const x = pior ? r.sigma(z) / pior : 0;
        return claro.clone().lerp(new k.T.Color(x > 0 ? TRACAO : COMPRESSAO), Math.abs(x) ** 0.8);
      };
    for (const [B, H, x, z] of r.partes)
      k.surface(
        (a, b) => [(x + (a - 0.5) * B) * s, frente - 0.4, (z + (b - 0.5) * H) * s],
        '#fff',
        { nu: 1, nv: 24, colors: (a, b) => tom(z + (b - 0.5) * H), look: 'flat', to: g },
      ); // prettier-ignore
    const meia = v.b * s * 0.5 + 16;
    k.line([[-meia, frente - 1, r.zc * s], [meia, frente - 1, r.zc * s]], palette.black, { dashed: true, to: g }); // prettier-ignore
    k.sphere(2, palette.yellow, { at: [r.xc * s, frente - 1, r.zc * s], to: g });
    k.label('LN', [-meia - 6, frente - 1, r.zc * s], { size: 8, to: g });
    if (pior < 1e-9) return;
    // Diagrama de tensões saindo da face: a seta puxa na tração e empurra na compressão.
    const x0 = (r.partes[0][0] < r.partes.at(-1)[0] ? 0 : r.xc) * s,
      alcance = 34 * (pior / (pior + 60)),
      ponta = (z) => [x0, frente - 1.4 - (alcance * Math.abs(r.sigma(z))) / pior, z * s],
      zs = faixa(12, (u) => u * v.h);
    entre(k, zs.map((z) => [x0, frente - 1.4, z * s]), zs.map(ponta), '#8a94a8', { to: g, opacity: 0.3 }); // prettier-ignore
    for (const z of zs) {
      const puxa = r.sigma(z) > 0,
        a = [x0, frente - 1.4, z * s],
        b = ponta(z);
      k.arrow(puxa ? a : b, puxa ? b : a, puxa ? TRACAO : COMPRESSAO, { r: 0.8, to: g });
    }
  },
};

const APOIOS = {
  fixo: { nome: 'Fixo (2º gênero)', livre: 'Giro', reacoes: 'Rx e Ry' },
  movel: { nome: 'Móvel (1º gênero)', livre: 'Deslocamento em x e giro', reacoes: 'Ry' },
  engaste: { nome: 'Engaste (3º gênero)', livre: 'Nenhum', reacoes: 'Rx, Ry e M' },
  guiado: { nome: 'Engaste deslizante', livre: 'Deslocamento em x', reacoes: 'Ry e M' },
};
const apoio = {
  id: 'mec-apoio',
  name: 'Apoio estrutural',
  words: 'vínculo reação engaste rolete pino grau de liberdade',
  icon: 'M2 7h20M12 7l-5 8h10zM5 19h14M7 19l-2 3M12 19l-2 3M17 19l-2 3',
  params: [
    { key: 'tipo', label: 'Tipo', options: Object.entries(APOIOS).map(([id, a]) => [id, a.nome]), value: 'fixo' },
    { key: 'reacoes', label: 'Mostrar reações', value: true },
    { key: 'mover', label: 'Animar movimento livre', value: true },
  ],
  readings: ({ tipo }) => [
    ['Movimento livre', APOIOS[tipo].livre],
    ['Reações', APOIOS[tipo].reacoes],
    ['Incógnitas', String(APOIOS[tipo].reacoes.split(/, | e /).length)],
  ],
  model: 'Vínculos no plano xz. Cada movimento impedido gera uma reação na mesma direção.',
  build(k, { tipo, reacoes, mover }) {
    const z0 = 34,
      esquerda = tipo === 'engaste' || tipo === 'guiado',
      x0 = esquerda ? -44 : 0,
      corpo = k.group([x0, 0, z0]);
    k.box(130, 44, 4, palette.light, { at: [0, 0, 2] });
    const barra = varrido(k, secaoI(5.5, 7, 2), esquerda ? [[0, 0], [96, 0]] : [[-52, 0], [52, 0]], palette.steel, { look: 'metal', to: corpo }); // prettier-ignore
    const rolos = [];
    if (tipo === 'fixo') {
      apoioFixo(k, 0, z0 - 7, k.group([0, 0, 0]));
      k.box(34, 28, 6, CONCRETO, { at: [0, 0, 6] });
    } else if (tipo === 'movel') {
      const g = k.group([0, 0, -z0], corpo);
      k.prism([[-9, -10], [9, -10], [1.6, 0], [-1.6, 0]], 13, palette.steel, { plane: 'xz', at: [0, 0, z0 - 7], to: g, look: 'metal' }); // prettier-ignore
      k.cylinder(2.6, 17, palette.yellow, { axis: 'y', at: [0, 0, z0 - 8.5], to: g });
      for (const i of [-1, 1]) rolos.push(k.cylinder(3.4, 15, palette.brass, { axis: 'y', at: [i * 5.5, 0, 13.6], look: 'metal' })); // prettier-ignore
      k.box(70, 28, 6.2, CONCRETO, { at: [0, 0, 7.1] });
      rolos.push(g);
    } else if (tipo === 'engaste') {
      const g = k.group([0, 0, 4]);
      engaste(k, x0, -1, 62, g);
    } else {
      k.box(60, 34, 15, CONCRETO, { at: [x0, 0, 11.5] });
      k.box(60, 34, 10, CONCRETO, { at: [x0, 0, z0 + 20.6] });
      k.box(60, 6, 36, CONCRETO, { at: [x0, 17, z0] });
      for (const z of [z0 - 11, z0 + 11.2])
        for (const i of [-1, 0, 1]) rolos.push(k.cylinder(3.9, 12, palette.brass, { axis: 'y', at: [x0 + i * 15, 0, z], look: 'metal' })); // prettier-ignore
    }
    if (reacoes) {
      const fr = -20,
        x = esquerda ? x0 + 6 : 0;
      k.arrow([x, fr, z0 - 30], [x, fr, z0 - 4], REACAO, { r: 1.9 });
      k.label('Ry', [x + 10, fr, z0 - 24], { size: 10, color: REACAO });
      if (tipo === 'fixo' || tipo === 'engaste') {
        k.arrow([x - 34, fr, z0], [x - 4, fr, z0], REACAO, { r: 1.9 });
        k.label('Rx', [x - 32, fr, z0 + 11], { size: 10, color: REACAO });
      }
      if (esquerda) {
        seta(k, [x, fr, z0], 20, true, REACAO, { de: 5, fim: 110, r: 1.6 });
        k.label('M', [x + 22, fr, z0 + 20], { size: 10, color: REACAO });
      }
    }
    if (!mover || tipo === 'engaste') return;
    return (t) => {
      const s = Math.sin(t * 1.6),
        dx = tipo === 'fixo' ? 0 : 9 * s;
      corpo.position.x = x0 + dx;
      if (tipo !== 'guiado') barra.rotation.y = 0.11 * Math.sin(t * 1.6 + 1.2);
      // Rolete sem escorregar: anda metade do que a peça anda.
      for (const [i, r] of rolos.entries())
        if (r !== rolos.at(-1) || tipo === 'guiado') {
          r.userData.x ??= r.position.x;
          r.position.x = r.userData.x + dx / 2;
          r.rotation.y = ((i < 3 ? 1 : -1) * dx) / 2 / 3.6;
        }
    };
  },
};

/* ───────────── Resistência dos materiais ───────────── */

// Curvas de engenharia. ep: fim do patamar; eu: deformação na tensão máxima; er: ruptura. MPa.
const METAIS = {
  aco: { nome: 'Aço doce', E: 200e3, fy: 250, fu: 400, fr: 320, ep: 0.02, eu: 0.15, er: 0.25, n: 2, pescoco: 0.4, color: '#93a4ba' }, // prettier-ignore
  aluminio: { nome: 'Alumínio 6061-T6', E: 69e3, fy: 276, fu: 310, fr: 265, ep: 0.004, eu: 0.09, er: 0.13, n: 2, pescoco: 0.28, color: '#c6ced9' }, // prettier-ignore
  cobre: { nome: 'Cobre recozido', E: 117e3, fy: 70, fu: 220, fr: 170, ep: 0.0006, eu: 0.35, er: 0.46, n: 3, pescoco: 0.5, color: palette.copper }, // prettier-ignore
  fofo: { nome: 'Ferro fundido cinzento', E: 100e3, fu: 200, eu: 0.005, er: 0.005, color: '#5b6472' },
};
function tensaoMetal(m, e) {
  if (!m.fy) return (m.E * e) / (1 + 300 * e);
  const ey = m.fy / m.E;
  if (e <= ey) return m.E * e;
  if (e <= m.ep) return m.fy;
  if (e <= m.eu) return m.fu - (m.fu - m.fy) * ((m.eu - e) / (m.eu - m.ep)) ** m.n;
  return m.fu - (m.fu - m.fr) * ((e - m.eu) / (m.er - m.eu)) ** 2;
}
function calcularTracao({ mat, avanco }) {
  const m = METAIS[mat],
    // O cubo dá tempo de ver o regime elástico, que cabe em menos de 1% da curva.
    e = m.er * (avanco / 100) ** 3,
    rompeu = avanco >= 99.5,
    fase = rompeu
      ? 'Rompido'
      : !m.fy
        ? 'Sem escoamento visível'
        : e <= m.fy / m.E
          ? 'Elástico'
          : e <= m.ep
            ? 'Escoamento'
            : e <= m.eu
              ? 'Encruamento'
              : 'Estricção';
  return { m, e, rompeu, fase, sigma: tensaoMetal(m, e) };
}
const tracao = {
  id: 'mec-tracao',
  name: 'Ensaio de tração',
  words: 'corpo de prova tensão deformação escoamento estricção ruptura dúctil frágil young',
  icon: 'M8 2h8v4l-2 3v6l2 3v4H8v-4l2-3V9L8 6z',
  params: [
    { key: 'mat', label: 'Material', options: Object.entries(METAIS).map(([id, m]) => [id, m.nome]), value: 'aco' },
    { key: 'avanco', label: 'Avanço do ensaio', unit: '%', min: 0, max: 100, step: 1, value: 92 },
    { key: 'd', label: 'Diâmetro inicial', unit: 'mm', min: 6, max: 20, step: 0.5, value: 12 },
    { key: 'grafico', label: 'Curva tensão-deformação', value: true },
  ],
  readings(v) {
    const { m, e, rompeu, fase, sigma } = calcularTracao(v),
      A = (Math.PI * v.d ** 2) / 4;
    return [
      ['Deformação', num(e * 100) + ' %'],
      ['Tensão', rompeu ? 'ruptura a ' + num(sigma) + ' MPa' : num(sigma) + ' MPa'],
      ['Força na máquina', rompeu ? '0 (rompido)' : num((sigma * A) / 1000) + ' kN'],
      ['Módulo de elasticidade', num(m.E / 1000) + ' GPa'],
      ['Fase', fase],
    ];
  },
  model:
    'Tensão e deformação de engenharia, σ = F/A₀ e ε = ΔL/L₀, com curvas típicas simplificadas. O avanço não é linear: ε = ε ruptura × (avanço)³. O alongamento do corpo de prova está em escala.',
  build(k, v) {
    const { m, e, rompeu, sigma } = calcularTracao(v),
      g = k.group([v.grafico ? -62 : 0, 0, 0]),
      r0 = 2.2 + v.d * 0.22,
      ombro = r0 + 4,
      L0 = 40,
      gap = rompeu ? 6 : 0,
      L = L0 * (1 + e),
      z0 = 46;
    // Antes da estricção o volume se conserva; depois, a seção encolhe só no centro.
    const ru = r0 / Math.sqrt(1 + Math.min(e, m.eu)),
      pesc = m.fy ? m.pescoco * clamp((e - m.eu) / (m.er - m.eu), 0, 1) : 0,
      raio = (u) => ru * (1 - pesc * Math.exp(-((((u - 0.5) * L) / (1.5 * r0)) ** 2))),
      perfilMeio = (a, b) => faixa(28, (t) => [raio(a + (b - a) * t), z0 + (a + (b - a) * t) * L]),
      opts = { look: 'metal', to: g };
    const rc = raio(0.5),
      bico = rompeu && m.fy ? rc * 0.7 : 0;
    k.lathe([[0, z0 - 18], [ombro, z0 - 18], [ombro, z0 - 5], ...perfilMeio(0, 0.5), ...(rompeu ? [[rc * 0.5, z0 + L / 2 + bico], [0, z0 + L / 2 + bico]] : [])], m.color, opts); // prettier-ignore
    k.lathe([...(rompeu ? [[0, z0 + L / 2 + bico], [rc * 0.5, z0 + L / 2 + bico]] : []), ...perfilMeio(0.5, 1), [ombro, z0 + L + 5], [ombro, z0 + L + 18], [0, z0 + L + 18]], m.color, { ...opts, at: [0, 0, gap] }); // prettier-ignore
    if (rompeu)
      for (const s of [0, gap])
        k.lathe(bico ? [[0, z0 + L / 2 + bico], [rc * 0.5, z0 + L / 2 + bico], [rc, z0 + L / 2]] : [[0, z0 + L / 2], [rc, z0 + L / 2]], '#4a5261', { to: g, at: [0, 0, s + (s ? -0.05 : 0.05)] }); // prettier-ignore
    // Marcas do comprimento de referência L0.
    for (const u of [0.04, 0.96]) k.torus(raio(u) + 0.15, 0.5, palette.yellow, { at: [0, 0, z0 + u * L + (u > 0.5 ? gap : 0)], to: g }); // prettier-ignore

    const topo = z0 + L + gap;
    k.box(98, 54, 14, palette.dark, { at: [0, 0, 7], to: g });
    k.box(30, 30, 6, palette.steel, { at: [0, 0, 17], to: g, look: 'metal' });
    for (const s of [-1, 1]) {
      k.rod([s * 38, 0, 14], [s * 38, 0, 152], 3.4, palette.light, { to: g, look: 'metal' });
      // Garras partidas: o corpo de prova aparece entre as duas metades.
      for (const z of [z0 - 13, topo + 13]) {
        k.box(8, 18, 16, palette.steel, { at: [s * (ombro + 4.2), 0, z], to: g, look: 'metal' });
        k.box(8, 22, 20, palette.dark, { at: [s * (ombro + 12), 0, z], to: g });
      }
    }
    k.box(2 * ombro + 32, 24, 8, palette.dark, { at: [0, 0, z0 - 23], to: g });
    k.box(96, 26, 15, palette.teal, { at: [0, 0, topo + 31], to: g });
    for (const s of [-1, 1]) k.cylinder(6.5, 19, palette.dark, { at: [s * 38, 0, topo + 31], to: g });
    k.box(98, 30, 9, palette.dark, { at: [0, 0, 156], to: g });
    k.rod([0, 0, topo + 38], [0, 0, 152], 4.5, palette.steel, { to: g, look: 'metal' });
    if (!rompeu && sigma > 1)
      k.arrow([0, -16, topo + 40], [0, -16, topo + 44 + (26 * sigma) / 400], TRACAO, { to: g, r: 2.2 });
    if (!v.grafico) return;
    for (const s of [-1, 1]) k.rod([66 + s * 48, 6, 0], [66 + s * 48, 6, 40], 1.6, palette.steel);
    k.box(60 * 2 + 4, 3, 98, palette.dark, { at: [66, 6, 88] });
    const x = [0, Math.ceil(m.er * 1100) / 10],
      curva = (a, b) => faixa(90, (u) => a + (b - a) * (m.fy ? u ** 2 : u)).map((d) => [d * 100, tensaoMetal(m, d)]);
    k.chart(
      120,
      94,
      {
        title: m.nome,
        x,
        y: [0, 450],
        xlabel: 'ε (%)',
        ylabel: 'σ (MPa)',
        series: [
          { points: curva(0, m.er), color: '#aeb8c8', dashed: true, width: 3 },
          { points: curva(0, e), color: TRACAO, width: 5, fill: true },
        ],
        marks: [{ at: [e * 100, sigma], text: num(sigma) + ' MPa', color: rompeu ? palette.red : TRACAO }],
      },
      { at: [66, 4.2, 88] },
    );
  },
};

const EIXOS = { aco: ['Aço', 80, 145], aluminio: ['Alumínio', 26, 160], latao: ['Latão', 38, 70] };
function calcularTorcao({ T, L, d, vazio, mat }) {
  const R = d / 2000,
    r = R * vazio,
    J = (Math.PI * (R ** 4 - r ** 4)) / 2,
    G = EIXOS[mat][1] * 1e9,
    teta = (T * L) / (G * J);
  return { J, teta, tau: (T * R) / J / 1e6, dentro: (T * r) / J / 1e6, amp: ampliacao(teta / rad, 10, 60) };
}
const torcao = {
  id: 'mec-torcao',
  name: 'Torção de eixo',
  words: 'torque cisalhamento ângulo de torção momento polar eixo vazado tubo',
  icon: 'M4 8h13M4 16h13M4 8v8M17 8a4 4 0 0 1 0 8a4 4 0 0 1 0-8M8 8l4 8M12 8l4 8M19 4q4 4 2 9',
  params: [
    { key: 'T', label: 'Torque', unit: 'N·m', min: 0, max: 5000, step: 20, value: 1200 },
    { key: 'd', label: 'Diâmetro', unit: 'mm', min: 30, max: 100, step: 1, value: 50 },
    { key: 'vazio', label: 'Furo ÷ diâmetro', min: 0, max: 0.9, step: 0.05, value: 0 },
    { key: 'L', label: 'Comprimento', unit: 'm', min: 0.5, max: 3, step: 0.05, value: 1.5 },
    { key: 'mat', label: 'Material', options: Object.entries(EIXOS).map(([id, m]) => [id, m[0]]), value: 'aco' },
  ],
  readings(v) {
    const r = calcularTorcao(v);
    return [
      ['Tensão na superfície', num(r.tau) + ' MPa'],
      ['Tensão no furo', v.vazio ? num(r.dentro) + ' MPa' : 'eixo cheio, 0 no centro'],
      ['Ângulo de torção', `${num(r.teta / rad)}° (figura × ${num(r.amp)})`],
      ['Momento polar J', num(r.J * 1e8) + ' cm⁴'],
      ['Situação', r.tau > EIXOS[v.mat][2] ? `Acima do escoamento, ${EIXOS[v.mat][2]} MPa` : 'Elástico'],
    ];
  },
  model:
    'θ = TL/(GJ) e τ = Tr/J, eixo circular em regime elástico. Cada reta da superfície vira uma hélice; a seção continua plana.',
  build(k, v) {
    const r = calcularTorcao(v),
      W = 60 + 34 * v.L,
      R = 5 + v.d * 0.2,
      dentro = R * v.vazio,
      z0 = 44,
      x0 = -W / 2,
      giro = r.teta * r.amp,
      em = (u, a, raio = R) => [x0 + u * W, -raio * Math.cos(a), z0 + raio * Math.sin(a)],
      // Visto da ponta livre, o torque positivo gira no sentido anti-horário.
      hel = (u, a) => a - giro * u;
    k.box(12, 74, 88, CONCRETO, { at: [x0 - 6, 0, 44] });
    k.box(W + 50, 74, 4, palette.light, { at: [6, 0, -2] });
    for (const y of [-26, 26])
      for (const z of [18, 70]) k.cylinder(2.6, 3, palette.dark, { axis: 'x', at: [x0 + 1, y, z], sides: 6 });
    k.cylinder(R + 7, 5, palette.dark, { axis: 'x', at: [x0 + 2.5, 0, z0] });
    k.surface((u, w) => em(u, w * 2 * Math.PI), palette.light, { nu: 1, nv: 56, look: 'metal' });
    if (dentro) k.surface((u, w) => em(u, w * 2 * Math.PI, dentro), palette.steel, { nu: 1, nv: 40 });
    const n = 12;
    for (let i = 0; i < n; i++)
      k.tube(faixa(16, (u) => em(u, hel(u, (i / n) * 2 * Math.PI), R + 0.1)), i ? 0.4 : 1.1, i ? palette.dark : palette.red, { sides: 6, smooth: true }); // prettier-ignore
    for (let i = 1; i < 8; i++) k.torus(R + 0.1, 0.35, palette.dark, { axis: 'x', at: [x0 + (i / 8) * W, 0, z0] });
    // Posição original da reta vermelha e ângulo na ponta.
    k.line([em(0, 0, R + 0.6), em(1, 0, R + 0.6)], palette.red, { dashed: true });
    const xf = x0 + W;
    const claro = new k.T.Color('#f3f0ff'),
      forte = new k.T.Color(CORTANTE);
    k.surface(
      (a, b) => {
        const p = dentro + (R - dentro) * b;
        return [xf + 0.2, -p * Math.cos(a * 2 * Math.PI), z0 + p * Math.sin(a * 2 * Math.PI)];
      },
      '#fff',
      {
        nu: 48,
        nv: 8,
        look: 'flat',
        colors: (a, b) => claro.clone().lerp(forte, v.T ? v.vazio + (1 - v.vazio) * b : 0),
      },
    );
    for (const a of [0, hel(1, 0)])
      k.rod([xf + 0.8, -dentro * Math.cos(a), z0 + dentro * Math.sin(a)], [xf + 0.8, -(R + 5) * Math.cos(a), z0 + (R + 5) * Math.sin(a)], 0.6, a ? palette.red : palette.black); // prettier-ignore
    if (!v.T) return;
    // Torque aplicado, em volta da ponta livre.
    const rt = R + 9,
      xt = xf + 5,
      ponto = (a) => [xt, -rt * Math.cos(a), z0 + rt * Math.sin(a)],
      fim = -70 * rad;
    k.tube(
      faixa(24, (u) => ponto(215 * rad + u * (fim - 215 * rad))),
      1.8,
      CARGA,
      { look: 'glow' },
    );
    const p = ponto(fim);
    k.arrow(p, [xt, p[1] + 11 * Math.sin(fim), p[2] - 11 * Math.cos(fim)], CARGA, { r: 1.8 });
    k.label('T = ' + num(v.T) + ' N·m', [xt, 0, z0 + rt + 10], { size: 10, color: CARGA });
  },
};

function calcularMohr({ sx, sy, txy, ang }) {
  const C = (sx + sy) / 2,
    d = (sx - sy) / 2,
    R = Math.hypot(d, txy),
    a = 2 * ang * rad;
  return {
    C,
    R,
    tp: R < 1e-9 ? 0 : Math.atan2(txy, d) / 2 / rad,
    sn: C + d * Math.cos(a) + txy * Math.sin(a),
    st: C - d * Math.cos(a) - txy * Math.sin(a),
    tn: -d * Math.sin(a) + txy * Math.cos(a),
  };
}
const mohr = {
  id: 'mec-mohr',
  name: 'Círculo de Mohr',
  words: 'estado plano de tensões principais cisalhamento elemento rotação',
  icon: 'M2 12h20M12 2v20M12 12m-7 0a7 7 0 1 0 14 0a7 7 0 1 0-14 0M7.5 17L16.5 7',
  params: [
    { key: 'sx', label: 'Tensão σx', unit: 'MPa', min: -100, max: 100, step: 1, value: 80 },
    { key: 'sy', label: 'Tensão σy', unit: 'MPa', min: -100, max: 100, step: 1, value: -20 },
    { key: 'txy', label: 'Tensão τxy', unit: 'MPa', min: -100, max: 100, step: 1, value: 40 },
    { key: 'ang', label: 'Giro do elemento', unit: '°', min: 0, max: 180, step: 1, value: 0 },
  ],
  readings(v) {
    const r = calcularMohr(v);
    return [
      ['Tensões principais', `${num(r.C + r.R)} e ${num(r.C - r.R)} MPa`],
      ['Cisalhamento máximo', num(r.R) + ' MPa'],
      ['Direção principal', r.R < 1e-9 ? 'qualquer uma' : num(r.tp) + '°'],
      ['Nas faces giradas: σx′, σy′', `${num(r.sn)} e ${num(r.st)} MPa`],
      ['Nas faces giradas: τx′y′', num(Math.abs(r.tn) < 1e-9 ? 0 : r.tn) + ' MPa'],
    ];
  },
  model:
    'Estado plano de tensões. Tração positiva; τ positivo aponta para +y na face +x. Com τ para baixo no gráfico, girar o elemento de θ anti-horário gira o diâmetro de 2θ no mesmo sentido.',
  build(k, v) {
    const r = calcularMohr(v),
      g = k.group([-68, 0, 78]),
      lado = 21,
      fr = 0,
      s = 0.17,
      corpo = k.group(undefined, g);
    k.box(60, 44, 5, palette.dark, { at: [-68, 12, 2.5] });
    k.rod([-68, 22, 5], [-68, 22, 78], 2.6, palette.steel, { look: 'metal' });
    k.rod([-68, 8, 78], [-68, 24, 78], 4, palette.steel, { look: 'metal' });
    corpo.rotation.y = -v.ang * rad;
    k.box(2 * lado, 16, 2 * lado, palette.light, { to: corpo });
    k.line([[0, -9, 0], [lado, -9, 0]], palette.black, { to: corpo }); // prettier-ignore
    // Eixos x e y fixos, para ler o giro.
    k.line([[-58, -8.6, 0], [58, -8.6, 0]], '#7c8799', { dashed: true, to: g }); // prettier-ignore
    const normal = (dir, sigma) => {
      const l = Math.abs(sigma) * s;
      if (l < 0.3) return;
      for (const o of [-1, 1]) {
        const a = dir.map((c) => c * o * (lado + 3)),
          b = dir.map((c) => c * o * (lado + 3 + l + 6));
        k.arrow(sigma > 0 ? a : b, sigma > 0 ? b : a, sigma > 0 ? TRACAO : COMPRESSAO, { to: corpo, r: 2 });
      }
    };
    normal([1, 0, 0], r.sn);
    normal([0, 0, 1], r.st);
    const c = Math.sign(r.tn) * Math.min(lado - 2, 5 + Math.abs(r.tn) * 0.14);
    if (Math.abs(r.tn) > 0.5)
      for (const o of [-1, 1]) {
        k.arrow([o * (lado + 2.5), -5 + fr, -c * o], [o * (lado + 2.5), -5 + fr, c * o], CORTANTE, { to: corpo, r: 1.4 }); // prettier-ignore
        k.arrow([-c * o, -5 + fr, o * (lado + 2.5)], [c * o, -5 + fr, o * (lado + 2.5)], CORTANTE, { to: corpo, r: 1.4 }); // prettier-ignore
      }
    const A = 122;
    for (const x of [-1, 1]) k.rod([62 + x * 50, 8, 0], [62 + x * 50, 8, 30], 1.6, palette.steel);
    k.box(A + 4, 3, A + 4, palette.dark, { at: [62, 8, 86] });
    k.panel(
      A,
      A,
      (ctx, w, h) => {
        const u = w / A,
          alcance = Math.max(20, Math.abs(r.C) + r.R, r.R) * 1.28,
          e = w / 2 / alcance,
          X = (x) => w / 2 + x * e,
          // τ positivo para baixo.
          Y = (y) => h / 2 + y * e,
          texto = (t, x, y, cor, tam = 6.5, al = 'center') => {
            ctx.font = `600 ${tam * u}px system-ui, sans-serif`;
            ctx.textAlign = al;
            ctx.textBaseline = 'middle';
            ctx.fillStyle = cor;
            ctx.fillText(t, x, y);
          },
          reta = (a, b, cor, l) => {
            ctx.strokeStyle = cor;
            ctx.lineWidth = l * u;
            ctx.beginPath();
            ctx.moveTo(...a);
            ctx.lineTo(...b);
            ctx.stroke();
          },
          ponto = (x, y, cor, t = 2) => {
            ctx.fillStyle = cor;
            ctx.beginPath();
            ctx.arc(x, y, t * u, 0, 7);
            ctx.fill();
          };
        reta([4 * u, h / 2], [w - 4 * u, h / 2], '#39455c', 0.6);
        reta([w / 2, 4 * u], [w / 2, h - 4 * u], '#39455c', 0.6);
        texto('σ', w - 7 * u, h / 2 - 6 * u, '#39455c', 8);
        texto('τ', w / 2 + 6 * u, h - 8 * u, '#39455c', 8);
        ctx.beginPath();
        ctx.arc(X(r.C), Y(0), r.R * e, 0, 7);
        ctx.fillStyle = '#6f52d91c';
        ctx.fill();
        ctx.strokeStyle = CORTANTE;
        ctx.lineWidth = 1.1 * u;
        ctx.stroke();
        reta([X(v.sx), Y(v.txy)], [X(v.sy), Y(-v.txy)], '#9aa6b8', 0.7);
        reta([X(r.sn), Y(r.tn)], [X(r.st), Y(-r.tn)], palette.black, 1);
        ponto(X(r.C), Y(0), '#39455c', 1.4);
        for (const x of [r.C + r.R, r.C - r.R]) ponto(X(x), Y(0), palette.yellow, 2.2);
        texto(num(r.C + r.R), X(r.C + r.R) + 2 * u, Y(0) - 6 * u, '#8a5a00', 6, 'center');
        if (r.R > alcance * 0.12) texto(num(r.C - r.R), X(r.C - r.R) - 2 * u, Y(0) - 6 * u, '#8a5a00', 6, 'center');
        ponto(X(r.st), Y(-r.tn), palette.teal);
        ponto(X(r.sn), Y(r.tn), palette.red);
        const fora = (x, y) => {
          const dx = X(x) - X(r.C),
            dy = Y(y) - Y(0),
            l = Math.hypot(dx, dy) || 1;
          return [X(x) + (dx / l) * 8 * u, Y(y) + (dy / l) * 8 * u + (l === 1 ? 9 * u : 0)];
        };
        texto('x′', ...fora(r.sn, r.tn), palette.red, 8);
        if (r.R > 1e-9) texto('y′', ...fora(r.st, -r.tn), palette.teal, 8);
      },
      { at: [62, 6.2, 86] },
    );
  },
};

function calcularVaso({ forma, p, D, t }) {
  const r = (D * 1000) / 2,
    h = (p * r) / t / (forma === 'esfera' ? 2 : 1),
    l = (p * r) / (2 * t),
    mises = Math.sqrt(h * h - h * l + l * l);
  return { r, h, l, mises, fs: 250 / mises, esbelto: r / t };
}
const vaso = {
  id: 'mec-vaso',
  name: 'Vaso de pressão',
  words: 'parede fina tensão circunferencial longitudinal caldeira cilindro esfera',
  icon: 'M7 7h10a5 5 0 0 1 0 10H7A5 5 0 0 1 7 7zM7 17v4M17 17v4M12 7v10M4 21h16',
  params: [
    {
      key: 'forma',
      label: 'Formato',
      options: [
        ['cilindro', 'Cilindro com calotas'],
        ['esfera', 'Esfera'],
      ],
      value: 'cilindro',
    },
    { key: 'p', label: 'Pressão interna', unit: 'MPa', min: 0, max: 10, step: 0.1, value: 2 },
    { key: 'D', label: 'Diâmetro interno', unit: 'm', min: 0.6, max: 2.4, step: 0.05, value: 1.2 },
    { key: 't', label: 'Espessura', unit: 'mm', min: 4, max: 40, step: 1, value: 12 },
  ],
  readings(v) {
    const r = calcularVaso(v);
    return [
      ['Tensão circunferencial', num(r.h) + ' MPa'],
      ['Tensão longitudinal', num(r.l) + ' MPa'],
      ['Tensão de von Mises', num(r.mises) + ' MPa'],
      ['Segurança, aço de 250 MPa', v.p ? num(r.fs) + (r.fs < 1 ? ': escoa' : '') : 'sem pressão'],
      ['Raio ÷ espessura', num(r.esbelto) + (r.esbelto < 10 ? ' (parede grossa)' : '')],
    ];
  },
  model: (v) =>
    (v.forma === 'esfera'
      ? 'σ = pr/(2t) em todas as direções.'
      : 'σc = pr/t e σl = pr/(2t), longe das calotas e dos apoios.') +
    ' Parede fina, r/t ≥ 10, pressão manométrica e sem peso próprio. Espessura ampliada na figura; setas na proporção das tensões.' +
    (calcularVaso(v).esbelto < 10 ? ' Aqui r/t < 10: use as equações de Lamé.' : ''),
  build(k, v) {
    const r = calcularVaso(v),
      R = 16 + v.D * 15,
      esp = 1.6 + v.t * 0.09,
      meio = v.forma === 'esfera' ? 0 : 42,
      z0 = R + esp + 14,
      g = k.group([0, 0, z0]);
    // Eixo do vaso em X. O quarto da frente e de cima, à esquerda, é retirado para mostrar a parede.
    g.rotation.y = Math.PI / 2;
    const casca = (s) => {
      const calota = (raio) => faixa(20, (u) => [raio * Math.sin((u * Math.PI) / 2), s * (meio + raio * Math.cos((u * Math.PI) / 2))]); // prettier-ignore
      return [...calota(R + esp), [R + esp, 0], [R, 0], ...calota(R).reverse()];
    };
    const look = { to: g, look: 'metal', face: palette.orange };
    corte(k, casca(1), 0, 2 * Math.PI, palette.steel, look);
    corte(k, casca(-1), 0, 1.5 * Math.PI, palette.steel, look);
    const face = corte(k, [[R, 0], [R + esp, 0], [R + esp, 0.1], [R, 0.1]], 1.5 * Math.PI, Math.PI / 2, palette.orange, { to: g }); // prettier-ignore
    face.position.z = -0.1;
    if (meio)
      for (const s of [-1, 1]) {
        const x = s * 30,
          berco = faixa(16, (u) => {
            const a = (210 + 120 * u) * rad;
            return [(R + esp + 0.4) * Math.cos(a), z0 + (R + esp + 0.4) * Math.sin(a)];
          });
        const m = chapa(k, [...berco, [R * 0.95, 4], [-R * 0.95, 4]], [], 9, palette.dark);
        m.rotation.z = Math.PI / 2;
        m.position.x = x;
        k.box(14, R * 2.1, 4, palette.dark, { at: [x, 0, 2] });
      }
    else {
      // Saia de apoio até tocar a esfera.
      const h = z0 - Math.sqrt((R + esp) ** 2 - (R * 0.6) ** 2);
      k.lathe([[R * 0.85, 0], [R * 0.85, 4], [R * 0.6, 4], [R * 0.6, h]], palette.dark); // prettier-ignore
    }
    k.cylinder(4, 13, palette.dark, { at: [meio ? 36 : 12, 8, z0 + (meio ? R + 4 : R * 0.93 + 3)] });
    k.cylinder(7, 3, palette.dark, { at: [meio ? 36 : 12, 8, z0 + (meio ? R + 10 : R * 0.93 + 10)] });
    if (!v.p) return;
    // Pressão empurrando a parede, vista pela abertura.
    const lp = 5 + 1.2 * v.p ** 0.8;
    for (const x of meio ? [-12, -28, -44] : [-R * 0.3, -R * 0.62])
      for (const a of [100, 135, 170, 205, 240, 275]) {
        const raio = (meio ? R : Math.sqrt(R * R - x * x)) - 0.8,
          em = (q) => [x, -q * Math.cos(a * rad), z0 + q * Math.sin(a * rad)];
        k.arrow(em(Math.max(1, raio - lp)), em(raio), CARGA, { r: 0.9 });
      }
    // Elemento de tensão na frente do trecho fechado.
    const xe = meio ? 20 : R * 0.45,
      ae = 48 * rad,
      raioEm = (x) => (meio ? R : Math.sqrt(Math.max(1, (R + esp) ** 2 - x * x)) - esp) + esp + 0.5,
      sup = (x, a, e = 0) => [x, -(raioEm(x) + e) * Math.cos(a), z0 + (raioEm(x) + e) * Math.sin(a)],
      m = 7,
      da = m / (R + esp);
    k.surface((a, b) => sup(xe + (a - 0.5) * 2 * m, ae + (b - 0.5) * 2 * da), palette.yellow, { nu: 10, nv: 10 });
    const lh = 24 * (r.h / (r.h + 60)),
      ll = lh * (r.l / r.h);
    for (const s of [-1, 1]) {
      const a0 = ae + s * da * 1.15,
        p0 = sup(xe, a0, 1.6),
        tg = [0, s * Math.sin(a0), s * Math.cos(a0)];
      k.arrow(p0, p0.map((c, i) => c + tg[i] * lh), TRACAO, { r: 1.5 }); // prettier-ignore
      const q0 = sup(xe + s * m * 1.15, ae, 1.6),
        q1 = meio ? [q0[0] + s * ll, q0[1], q0[2]] : null;
      if (q1) k.arrow(q0, q1, TRACAO, { r: 1.5 });
      else {
        // Na esfera a seta longitudinal segue a tangente do meridiano.
        const n = Math.hypot(xe, raioEm(xe)),
          c = raioEm(xe) / n,
          d = -xe / n;
        k.arrow(q0, [q0[0] + s * ll * c, q0[1] - s * ll * d * Math.cos(ae), q0[2] + s * ll * d * Math.sin(ae)], TRACAO, { r: 1.5 }); // prettier-ignore
      }
    }
  },
};

/* ───────────── Máquinas ───────────── */

const PRESSAO = 20 * rad,
  inv = (a) => Math.tan(a) - a;
/** Contorno de engrenagem com flancos de evolvente a 20°. Dente 0 no ângulo 0. Medidas em módulos. */
function dentes(z, m, { cabeca = 1, pe = 1.25, folga = 0.03 } = {}) {
  const rp = (z * m) / 2,
    rb = rp * Math.cos(PRESSAO),
    ra = rp + cabeca * m,
    rf = rp - pe * m,
    r0 = Math.max(rb, rf),
    // Meia espessura angular do dente no raio r.
    meia = (r) => Math.PI / (2 * z) - folga / z + inv(PRESSAO) - inv(Math.acos(Math.min(1, rb / r))),
    flanco = [...(rf < rb ? [[rf, meia(rb)]] : []), ...faixa(6, (u) => r0 + (ra - r0) * u ** 1.3).map((r) => [r, meia(r)])]; // prettier-ignore
  const pts = [];
  for (let i = 0; i < z; i++) {
    const c = (2 * Math.PI * i) / z;
    for (const [r, h] of flanco) pts.push([r * Math.cos(c - h), r * Math.sin(c - h)]);
    for (const [r, h] of [...flanco].reverse()) pts.push([r * Math.cos(c + h), r * Math.sin(c + h)]);
  }
  return pts;
}
/** Engrenagem no plano XZ dentro de um grupo. Girar: grupo.rotation.y = -ângulo. */
function engrenagem(k, [x, y, z], { n, m, color, eixo, opts = {} }) {
  const g = k.group([x, y, z], opts.to),
    r = (n * m) / 2,
    alma = r - 2.8 * m,
    furos = [];
  if (alma - eixo > 13)
    for (let i = 0; i < 5; i++) {
      const a = ((i + 0.5) / 5) * 2 * Math.PI,
        c = (alma + eixo + 3) / 2;
      furos.push(circulo(Math.min((alma - eixo - 8) / 2, c * 0.45), 24, c * Math.cos(a), c * Math.sin(a)));
    }
  chapa(k, dentes(n, m), furos, opts.largura ?? 10, color, { to: g, look: 'metal' });
  k.cylinder(eixo + 3, (opts.largura ?? 10) + 4, color, { axis: 'y', to: g, look: 'metal' });
  // Marca que deixa a rotação visível.
  k.cylinder(Math.max(1.3, m * 0.6), 1, palette.white, { axis: 'y', at: [r - 2.1 * m, -(opts.largura ?? 10) / 2 - 0.3, 0], to: g }); // prettier-ignore
  return g;
}
const rotacao = { key: 'rpm', label: 'Rotação de entrada', unit: 'rpm', min: 0, max: 60, step: 1, value: 10 };
function calcularPar({ z1, z2, m }) {
  const r = (z) => (z * m) / 2,
    a = r(z1) + r(z2),
    trecho = (z) => Math.sqrt((r(z) + m) ** 2 - (r(z) * Math.cos(PRESSAO)) ** 2) - r(z) * Math.sin(PRESSAO);
  return { i: z2 / z1, a, afasta: trecho(z1), aproxima: trecho(z2), passo: Math.PI * m * Math.cos(PRESSAO) };
}
const engrenagens = {
  id: 'mec-engrenagens',
  name: 'Par de engrenagens',
  words: 'evolvente relação de transmissão torque módulo redutor pinhão coroa dentes retos',
  icon: 'M8 10m-4 0a4 4 0 1 0 8 0a4 4 0 1 0-8 0M8 3v3M8 14v3M1 10h3M3 5l2 2M3 15l2-2M16 14m-3 0a3 3 0 1 0 6 0a3 3 0 1 0-6 0M16 17v3M19 14h3M18 16l2 2M18 12l2-2',
  params: [
    { key: 'z1', label: 'Dentes do pinhão', min: 18, max: 40, step: 1, value: 18 },
    { key: 'z2', label: 'Dentes da coroa', min: 18, max: 60, step: 1, value: 36 },
    { key: 'm', label: 'Módulo', unit: 'mm', min: 1, max: 6, step: 0.5, value: 3 },
    rotacao,
    { key: 'T', label: 'Torque de entrada', unit: 'N·m', min: 1, max: 100, step: 1, value: 10 },
    { key: 'linha', label: 'Linha de ação', value: true },
  ],
  readings(v) {
    const p = calcularPar(v);
    return [
      ['Relação de transmissão', num(p.i) + ' : 1'],
      ['Rotação de saída', num(v.rpm / p.i) + ' rpm, sentido oposto'],
      ['Torque de saída', num(v.T * p.i) + ' N·m'],
      ['Distância entre eixos', num(p.a) + ' mm'],
      ['Grau de recobrimento', num((p.afasta + p.aproxima) / p.passo)],
    ];
  },
  model:
    'n₁z₁ = n₂z₂ e T₂ = T₁z₂/z₁, sem perdas. Dentes retos de evolvente, ângulo de pressão de 20° e folga pequena. O desenho não muda com o módulo. Pontos amarelos: contato entre os dentes.',
  build(k, v) {
    const z1 = Math.round(v.z1),
      z2 = Math.round(v.z2),
      m = 2.3,
      p = calcularPar({ z1, z2, m }),
      r1 = (z1 * m) / 2,
      r2 = (z2 * m) / 2,
      x1 = -(p.a + r2 - r1) / 2,
      x2 = x1 + p.a,
      zc = Math.max(r1, r2) + m + 12;
    k.box(2 * (r1 + r2) + 24, 46, 6, palette.dark, { at: [0, 8, 3] });
    for (const x of [x1, x2]) {
      k.box(16, 8, zc + 8, '#59667a', { at: [x, 18, (zc + 8) / 2 + 3] });
      k.rod([x, -9, zc], [x, 26, zc], 4.5, palette.light, { look: 'metal' });
    }
    const a = engrenagem(k, [x1, 0, zc], { n: z1, m, color: palette.orange, eixo: 5 }),
      b = engrenagem(k, [x2, 0, zc], { n: z2, m, color: palette.teal, eixo: 5 });
    let contatos;
    const frente = -8,
      P = [x1 + r1, frente, zc],
      // Normal comum do flanco: direção em que o pinhão empurra a coroa.
      n = [Math.sin(PRESSAO), Math.cos(PRESSAO)],
      na = (s, y = frente) => [P[0] + s * n[0], y, P[2] + s * n[1]];
    if (v.linha) {
      for (const [x, r] of [[x1, r1], [x2, r2]]) k.line(faixa(90, (u) => [x + r * Math.cos(u * 2 * Math.PI), frente + 1, zc + r * Math.sin(u * 2 * Math.PI)]), palette.black, { dashed: true }); // prettier-ignore
      k.rod(na(-r1 * Math.sin(PRESSAO) - 6), na(r2 * Math.sin(PRESSAO) + 6), 0.5, palette.red);
      contatos = k.dots([P, P, P], 1.5, palette.yellow, { look: 'glow' });
    }
    return (t) => {
      const giro = (v.rpm / 60) * 2 * Math.PI * t;
      a.rotation.y = -giro;
      b.rotation.y = -(Math.PI + Math.PI / z2 - (giro * z1) / z2);
      if (!contatos) return;
      const rb = r1 * Math.cos(PRESSAO),
        s0 = rb * (giro + Math.PI / (2 * z1)),
        lista = [];
      for (let i = Math.ceil((-p.aproxima - s0) / p.passo); s0 + i * p.passo <= p.afasta; i++)
        lista.push(na(s0 + i * p.passo, -7));
      contatos.place(lista);
    };
  },
};

function calcularPlanetaria({ zs, zp, fixo, rpm }) {
  const zr = zs + 2 * zp;
  // [entrada, saída, relação entrada/saída]
  const [entra, sai, i] =
    fixo === 'coroa'
      ? ['Sol', 'porta-planetas', 1 + zr / zs]
      : fixo === 'braco'
        ? ['Sol', 'coroa', -zr / zs]
        : ['Coroa', 'porta-planetas', 1 + zs / zr];
  // Cada planeta só encaixa em múltiplos de 360°/(zs + zr).
  const encaixe = (2 * Math.PI) / (zs + zr);
  return {
    zr,
    entra,
    sai,
    i,
    saida: rpm / i,
    angulos: [0, 1, 2].map((n) => Math.round((n * (zs + zr)) / 3) * encaixe),
  };
}
const planetaria = {
  id: 'mec-planetaria',
  name: 'Engrenagem planetária',
  words: 'epicicloidal sol coroa porta-planetas redutor câmbio automático',
  icon: 'M12 12m-10 0a10 10 0 1 0 20 0a10 10 0 1 0-20 0M12 12m-3 0a3 3 0 1 0 6 0a3 3 0 1 0-6 0M12 5.7m-2.6 0a2.6 2.6 0 1 0 5.2 0a2.6 2.6 0 1 0-5.2 0M6.5 15.2m-2.6 0a2.6 2.6 0 1 0 5.2 0a2.6 2.6 0 1 0-5.2 0M17.5 15.2m-2.6 0a2.6 2.6 0 1 0 5.2 0a2.6 2.6 0 1 0-5.2 0',
  params: [
    { key: 'zs', label: 'Dentes do sol', min: 18, max: 42, step: 1, value: 24 },
    { key: 'zp', label: 'Dentes do planeta', min: 18, max: 30, step: 1, value: 18 },
    {
      key: 'fixo',
      label: 'Peça travada',
      options: [
        ['coroa', 'Coroa'],
        ['braco', 'Porta-planetas'],
        ['sol', 'Sol'],
      ],
      value: 'coroa',
    },
    rotacao,
  ],
  readings(v) {
    const r = calcularPlanetaria(v);
    return [
      ['Dentes da coroa', String(Math.round(r.zr))],
      ['Entrada e saída', `${r.entra} e ${r.sai}`],
      ['Relação de transmissão', num(Math.abs(r.i)) + ' : 1'],
      ['Rotação de saída', num(Math.abs(r.saida)) + ' rpm, ' + (r.i < 0 ? 'sentido oposto' : 'mesmo sentido')],
    ];
  },
  model:
    'Willis: (ωs − ωp)/(ωc − ωp) = −zc/zs, com p no porta-planetas, e zc = zs + 2zp. Os planetas ficam nos ângulos de encaixe mais próximos de 120°.',
  build(k, v) {
    const zs = Math.round(v.zs),
      zp = Math.round(v.zp),
      r = calcularPlanetaria({ ...v, zs, zp }),
      m = 1.75,
      ac = ((zs + zp) * m) / 2,
      fora = (r.zr * m) / 2 + 1.25 * m + 6,
      // A caixa envolvente da coroa girada chega a √2 do raio; o eixo sobe para nada passar da base.
      zc = fora * 1.42 + 2,
      travada = '#4a586d';
    k.box(fora * 1.5, 46, 6, palette.dark, { at: [0, 8, 3] });
    const coroa = k.group([0, 0, zc]);
    // O vão da coroa é uma engrenagem com cabeça e pé trocados.
    chapa(k, circulo(fora, 96), [dentes(r.zr, m, { cabeca: 1.25, pe: 1, folga: -0.03 })], 12, v.fixo === 'coroa' ? travada : palette.purple, { to: coroa, look: 'metal' }); // prettier-ignore
    for (let i = 0; i < 8; i++) {
      const a = ((i + 0.5) / 8) * 2 * Math.PI;
      k.cylinder(1.6, 1.2, i ? palette.light : palette.yellow, { axis: 'y', at: [(fora - 3) * Math.cos(a), -6.4, (fora - 3) * Math.sin(a)], to: coroa }); // prettier-ignore
    }
    // Berço: preso à coroa quando ela está travada; com roletes quando ela gira.
    if (v.fixo === 'coroa') k.box(fora * 0.9, 14, zc - fora + 2, travada, { at: [0, 0, (zc - fora + 2) / 2] });
    else
      for (const s of [-1, 1]) {
        const a = (270 + s * 32) * rad,
          q = fora + 4;
        k.cylinder(3.8, 13, palette.brass, {
          axis: 'y',
          at: [q * Math.cos(a), 0, zc + q * Math.sin(a)],
          look: 'metal',
        });
        k.box(6, 16, zc + q * Math.sin(a) - 4, palette.dark, { at: [q * Math.cos(a), 12, (zc + q * Math.sin(a)) / 2] });
      }
    k.box(14, 6, zc + 6, travada, { at: [0, 26, (zc + 6) / 2 + 2] });
    k.rod([0, -9, zc], [0, 30, zc], 4, palette.light, { look: 'metal' });
    const sol = engrenagem(k, [0, 0, zc], { n: zs, m, color: v.fixo === 'sol' ? travada : palette.yellow, eixo: 4 }),
      braco = k.group([0, 0, zc]),
      corBraco = v.fixo === 'braco' ? travada : palette.orange,
      planetas = r.angulos.map((a) => {
        const c = [ac * Math.cos(a), 0, ac * Math.sin(a)];
        k.rod([c[0], -7, c[2]], [c[0], 13, c[2]], 3.4, palette.light, { to: braco, look: 'metal' });
        // Braço atrás das engrenagens.
        const haste = k.prism([[0, -6], [ac, -5], [ac + 4, -2], [ac + 4, 2], [ac, 5], [0, 6]], 4, corBraco, { plane: 'xz', to: braco, at: [0, 11, 0], look: 'metal' }); // prettier-ignore
        haste.rotation.y = -a;
        return engrenagem(k, c, { n: zp, m, color: palette.teal, eixo: 3.4, opts: { to: braco } });
      });
    k.cylinder(10, 5, corBraco, { axis: 'y', at: [0, 11, 0], to: braco, look: 'metal' });
    return (t) => {
      const w = (v.rpm / 60) * 2 * Math.PI * t,
        s = v.fixo === 'sol' ? 0 : w,
        b = v.fixo === 'coroa' ? w / r.i : v.fixo === 'sol' ? w / r.i : 0,
        c = v.fixo === 'coroa' ? 0 : v.fixo === 'sol' ? w : w / r.i;
      sol.rotation.y = -s;
      coroa.rotation.y = -(c + (Math.PI * (zp + 1)) / r.zr);
      braco.rotation.y = -b;
      planetas.forEach((p, i) => {
        const a = r.angulos[i] + b;
        // Giro absoluto do planeta, descontado o do braço que o carrega.
        p.rotation.y = -(a + Math.PI + Math.PI / zp - ((s - a) * zs) / zp - b);
      });
    };
  },
};

const GAMA = 1.4;
function calcularMotor({ D, S, rc, n, lam }) {
  const Vd = (Math.PI * D ** 2 * S) / 4000, // cm³
    w = (n * 2 * Math.PI) / 60;
  return { Vd, up: (2 * S * n) / 60000, eta: 1 - rc ** (1 - GAMA), amax: (S / 2000) * w * w * (1 + 1 / lam) };
}
const TEMPOS = [
  ['Admissão', '#6db7e8', 0.3],
  ['Compressão', '#7d6ad6', 0.5],
  ['Combustão', '#ef6a2c', 0.75],
  ['Escape', '#8b8f98', 0.45],
];
const motor = {
  id: 'mec-motor',
  name: 'Motor de quatro tempos',
  words: 'biela manivela pistão otto cilindro admissão compressão combustão escape virabrequim',
  icon: 'M7 2v10M17 2v10M8 5h8v5H8zM12 8l3 9M12 18m-4 0a4 4 0 1 0 8 0a4 4 0 1 0-8 0',
  still: 0.7,
  params: [
    { key: 'D', label: 'Diâmetro do pistão', unit: 'mm', min: 60, max: 100, step: 1, value: 80 },
    { key: 'S', label: 'Curso', unit: 'mm', min: 60, max: 120, step: 1, value: 90 },
    { key: 'rc', label: 'Taxa de compressão', min: 7, max: 14, step: 0.5, value: 10 },
    { key: 'lam', label: 'Biela ÷ manivela', min: 3.5, max: 5, step: 0.1, value: 3.6 },
    { key: 'n', label: 'Rotação', unit: 'rpm', min: 600, max: 6000, step: 100, value: 3000 },
    { key: 'pv', label: 'Diagrama p-V', value: true },
  ],
  readings(v) {
    const r = calcularMotor(v);
    return [
      ['Cilindrada', num(r.Vd) + ' cm³'],
      ['Velocidade média do pistão', num(r.up) + ' m/s'],
      ['Aceleração máxima', num(r.amax) + ' m/s²'],
      ['Rendimento ideal de Otto', num(r.eta * 100) + ' %'],
    ];
  },
  model:
    'x = r·cosθ + √(l² − r²sen²θ). Ciclo Otto ideal, γ = 1,4 e pressão triplicada na combustão. Animação 100 vezes mais lenta; abertura das válvulas simplificada.',
  build(k, v) {
    const e = 0.36,
      S = v.S * e,
      D = v.D * e,
      r = S / 2,
      l = r * v.lam,
      g = k.group([v.pv ? -60 : 0, 0, 0]),
      zc = r + 16,
      hp = D * 0.34,
      saia = D * 0.2,
      morto = zc + r + l + hp,
      folga = S / (v.rc - 1),
      zh = morto + folga,
      z1 = zc + l - r - saia - 1,
      opts = { to: g, look: 'metal' };
    // Cilindro cortado ao meio, com aletas.
    const aletas = [];
    for (let z = z1 + 4; z + 3 < zh; z += 6) aletas.push([D / 2 + 3, z], [D / 2 + 8, z], [D / 2 + 8, z + 2.2], [D / 2 + 3, z + 2.2]); // prettier-ignore
    corte(k, [[D / 2, z1], [D / 2 + 3, z1], ...aletas, [D / 2 + 3, zh], [D / 2, zh]], Math.PI / 2, Math.PI, palette.steel, { ...opts, face: '#c4cedb' }); // prettier-ignore
    const fundo = D / 2 + 13;
    k.box(D + 60, D + 40, 6, palette.dark, { at: [0, 4, 3], to: g });
    k.box(D + 22, 8, zh - 4, '#59667a', { at: [0, fundo, (zh - 4) / 2 + 4], to: g });
    k.box(D + 18, D / 2 + 14, 14, '#59667a', { at: [0, (D / 2 + 14) / 2 + 3.5, zh + 7.5], to: g });
    // Dutos de admissão (azul) e escape (cinza).
    for (const [s, color] of [[-1, '#4d9fd6'], [1, '#777d88']]) k.cylinder(5, 14, color, { axis: 'x', at: [s * (D / 2 + 15), 10, zh + 7.5], ...opts }); // prettier-ignore
    k.cylinder(1.8, 14, palette.steel, { at: [0, 0, zh + 7], ...opts });
    k.cylinder(3, 12, palette.white, { at: [0, 0, zh + 18], to: g });
    k.cylinder(1.6, 5, palette.dark, { at: [0, 0, zh + 26], to: g });
    const faisca = k.sphere(2.6, palette.yellow, { at: [0, 0, zh - 1], look: 'glow', to: g });
    const valvulas = [-1, 1].map((s) => {
      const q = k.group([s * D * 0.28, 0, zh], g);
      k.lathe([[0, 0], [D * 0.17, 0], [D * 0.17, 1], [1.2, 4], [1.2, 30], [0, 30]], s < 0 ? '#4d9fd6' : '#8b5a4a', { ...opts, to: q }); // prettier-ignore
      k.cylinder(4, 1.6, palette.dark, { at: [0, 0, 30], to: q });
      return q;
    });
    const molas = [-1, 1].map((s) => k.spring([s * D * 0.28, 0, zh + 14.5], [s * D * 0.28, 0, zh + 29], { r: 3.2, wire: 0.6, turns: 5, to: g })); // prettier-ignore
    // Pistão com anéis, biela e virabrequim.
    const pistao = k.group(undefined, g),
      rp = D / 2 - 0.5;
    k.cylinder(rp, hp + saia, '#cfd6e0', { at: [0, 0, (hp - saia) / 2], to: pistao, look: 'metal' });
    for (const i of [0.16, 0.32, 0.48]) k.torus(rp, 0.55, palette.dark, { at: [0, 0, hp * (1 - i)], to: pistao });
    const biela = k.group(undefined, g),
      rm = Math.max(4, r * 0.36);
    // A biela passa na frente da saia, para o mecanismo ficar à vista.
    const yb = -D / 2 - 4;
    chapa(k, [[-2.6, 4], [-3.6, l - 5], [3.6, l - 5], [2.6, 4]], [], 4, palette.orange, { to: biela, look: 'metal' }); // prettier-ignore
    k.cylinder(5, 5, palette.orange, { axis: 'y', to: biela, look: 'metal' });
    k.cylinder(rm + 3, 5, palette.orange, { axis: 'y', at: [0, 0, l], to: biela, look: 'metal' });
    k.cylinder(2.4, D / 2 + 7, palette.light, { axis: 'y', at: [0, -D / 4 - 2.5, 0], to: pistao, look: 'metal' });
    const vira = k.group([0, 0, zc], g);
    k.rod([0, yb + 4, 0], [0, fundo + 12, 0], 4.2, palette.light, { to: vira, look: 'metal' });
    k.rod([0, yb - 4, r], [0, yb + 8, r], rm, palette.light, { to: vira, look: 'metal' });
    const contrapeso = faixa(18, (u) => {
      const a = (195 + 150 * u) * rad;
      return [(r + 9) * Math.cos(a), (r + 9) * Math.sin(a)];
    });
    chapa(k, [...contrapeso, [rm + 2, r], [rm * 0.7, r + rm + 1], [-rm * 0.7, r + rm + 1], [-rm - 2, r]], [], 5, palette.steel, { to: vira, at: [0, yb + 6, 0], look: 'metal' }); // prettier-ignore
    k.cylinder(r + 11, 6, palette.dark, { axis: 'y', at: [0, fundo + 9, 0], to: vira, look: 'metal' });
    const gas = k.cylinder(D / 2 - 0.4, 1, TEMPOS[0][1], { to: g, opacity: 0.5 }),
      rotulo = k.label(TEMPOS[0][0], [0, 0, zh + 46], { size: 12, to: g });

    // p-V ideal: V em múltiplos do volume morto, p em bar.
    const ciclo = (th) => {
      const fase = Math.floor(th / Math.PI) % 4,
        x = r * Math.cos(th) + Math.sqrt(l * l - (r * Math.sin(th)) ** 2),
        V = 1 + ((r + l - x) / S) * (v.rc - 1),
        p = fase === 1 ? (v.rc / V) ** GAMA : fase === 2 ? 3 * (v.rc / V) ** GAMA : 1;
      return { fase, x, V, p };
    };
    let grafico;
    const spec = (th) => {
      const { V, p, fase } = ciclo(th);
      return { marks: [{ at: [V, p], text: TEMPOS[fase][0], color: TEMPOS[fase][1] }] };
    };
    if (v.pv) {
      const adia = (f) => faixa(40, (u) => 1 + u * (v.rc - 1)).map((V) => [V, f * (v.rc / V) ** GAMA]),
        pmax = 3 * v.rc ** GAMA;
      for (const s of [-1, 1]) k.rod([62 + s * 44, 6, 0], [62 + s * 44, 6, 34], 1.6, palette.steel);
      k.box(114, 3, 88, palette.dark, { at: [62, 6, 78] });
      grafico = k.chart(
        110,
        84,
        {
          title: 'Ciclo Otto ideal',
          x: [0, v.rc],
          y: [0, Math.ceil(pmax / 10) * 10],
          xlabel: 'V ÷ V mínimo',
          ylabel: 'p (bar)',
          series: [
            { points: [...adia(1), [v.rc, 3], ...adia(3).reverse(), [1, v.rc ** GAMA]], color: MOMENTO, width: 4 },
            { points: [[1, 1], [v.rc, 1]], color: '#4d9fd6', width: 3 }, // prettier-ignore
          ],
          ...spec(0),
        },
        { at: [62, 4.2, 78] },
      );
    }
    let ultimo = -1;
    return (t) => {
      const th = (((v.n / 100 / 60) * 2 * Math.PI * t) % (4 * Math.PI)) + 1e-6,
        { fase, x } = ciclo(th),
        zp = zc + x,
        coroa = zp + hp;
      vira.rotation.y = th;
      pistao.position.z = zp;
      biela.position.set(0, yb, zp);
      // Da cabeça no pistão até o moente da manivela, que está abaixo.
      biela.rotation.y = Math.PI + Math.asin((-r * Math.sin(th)) / l);
      gas.scale.z = zh - coroa;
      gas.position.z = (zh + coroa) / 2;
      gas.material.color.set(TEMPOS[fase][1]);
      gas.material.opacity = TEMPOS[fase][2];
      rotulo.write(TEMPOS[fase][0]);
      faisca.visible = fase === 2 && th < 2.22 * Math.PI;
      valvulas.forEach((q, i) => {
        const abre = fase === (i ? 3 : 0) ? 4.5 * Math.sin(th) ** 2 : 0,
          xv = (i ? 1 : -1) * D * 0.28;
        q.position.z = zh - abre;
        molas[i].place([xv, 0, zh + 14.5], [xv, 0, zh + 29 - abre]);
      });
      if (grafico && Math.abs(t - ultimo) > 0.09) {
        ultimo = t;
        grafico.plot(spec(th));
      }
    };
  },
};

const LEIS = {
  mhs: {
    nome: 'Harmônica simples',
    s: (u) => (1 - Math.cos(Math.PI * u)) / 2,
    v: Math.PI / 2,
    a: Math.PI ** 2 / 2,
  },
  cicloidal: {
    nome: 'Cicloidal',
    s: (u) => u - Math.sin(2 * Math.PI * u) / (2 * Math.PI),
    v: 2,
    a: 2 * Math.PI,
  },
  parabolica: { nome: 'Aceleração constante', s: (u) => (u < 0.5 ? 2 * u * u : 1 - 2 * (1 - u) ** 2), v: 2, a: 4 },
};
const ROLETE = 8,
  REPOUSO = 60;
/** Elevação do seguidor, em mm, para o ângulo em graus: sobe, repousa, desce e repousa. */
function elevar({ lei, h, beta }, graus) {
  const g = ((graus % 360) + 360) % 360,
    { s } = LEIS[lei];
  if (g < beta) return h * s(g / beta);
  if (g < beta + REPOUSO) return h;
  if (g < 2 * beta + REPOUSO) return h * s(1 - (g - beta - REPOUSO) / beta);
  return 0;
}
function calcularCame(v) {
  const R = v.Rb + ROLETE,
    inclina = (g) => (elevar(v, g + 0.05) - elevar(v, g - 0.05)) / (0.1 * rad);
  let pressao = 0;
  for (let g = 0.5; g < v.beta; g++) pressao = Math.max(pressao, Math.atan(inclina(g) / (R + elevar(v, g))) / rad);
  const w = ((v.n * 2 * Math.PI) / 60 / (v.beta * rad)) * 1;
  return { R, inclina, pressao, vmax: (v.h / 1000) * LEIS[v.lei].v * w, amax: (v.h / 1000) * LEIS[v.lei].a * w * w };
}
const came = {
  id: 'mec-came',
  name: 'Came e seguidor',
  words: 'comando de válvulas lei de movimento ângulo de pressão cicloidal harmônico',
  icon: 'M12 15m-6 0a6 6 0 0 0 12 0c0-4-4-8-6-8s-6 4-6 8zM12 15h.01M12 7V2M9 2h6',
  params: [
    { key: 'lei', label: 'Lei de movimento', options: Object.entries(LEIS).map(([id, l]) => [id, l.nome]), value: 'cicloidal' }, // prettier-ignore
    { key: 'h', label: 'Elevação', unit: 'mm', min: 5, max: 20, step: 0.5, value: 16 },
    { key: 'Rb', label: 'Raio de base', unit: 'mm', min: 25, max: 45, step: 1, value: 30 },
    { key: 'beta', label: 'Ângulo de subida', unit: '°', min: 60, max: 140, step: 1, value: 100 },
    { key: 'n', label: 'Rotação', unit: 'rpm', min: 5, max: 600, step: 5, value: 120 },
  ],
  readings(v) {
    const r = calcularCame(v);
    return [
      ['Velocidade máxima', num(r.vmax) + ' m/s'],
      ['Aceleração máxima', num(r.amax) + ' m/s²'],
      ['Ângulo de pressão máximo', num(r.pressao) + '°' + (r.pressao > 30 ? ': acima de 30°' : '')],
      ['Raio do rolete', ROLETE + ' mm'],
    ];
  },
  model:
    'Subida, repouso de 60°, descida e repouso. O perfil é a curva paralela à trajetória do centro do rolete. tan φ = (ds/dθ)/(Rb + Rr + s). Animação a 10 rpm para a leitura; velocidade e aceleração usam a rotação escolhida.',
  build(k, v) {
    const { R, inclina } = calcularCame(v),
      zc = v.Rb + v.h + 14,
      gx = -58;
    // No ângulo de came g o rolete está no alto; no referencial do came, isso é a direção 90° - g.
    const perfilCame = faixa(240, (u) => u * 360)
      .slice(0, -1)
      .map((g) => {
        const q = R + elevar(v, g),
          dq = inclina(g),
          n = Math.hypot(q, dq),
          a = (90 - g) * rad,
          er = [Math.cos(a), Math.sin(a)],
          // et aponta para g crescente, isto é, sentido horário.
          et = [Math.sin(a), -Math.cos(a)];
        return [0, 1].map((i) => q * er[i] - (ROLETE * (q * er[i] - dq * et[i])) / n);
      });
    k.box(100, 50, 6, palette.dark, { at: [gx, 10, 3] });
    k.box(16, 8, zc + 8, '#59667a', { at: [gx, 22, (zc + 8) / 2 + 3] });
    const disco = k.group([gx, 0, zc]);
    chapa(k, perfilCame, [], 10, palette.orange, { to: disco, look: 'metal' });
    k.cylinder(11, 13, palette.steel, { axis: 'y', to: disco, look: 'metal' });
    k.cylinder(6, 40, palette.light, { axis: 'y', at: [0, 10, 0], to: disco, look: 'metal' });
    k.box(2.4, 1, 4, palette.dark, { at: [0, -6.6, 8.4], to: disco, round: 0.1 });
    k.line(circulo(v.Rb, 80).concat([[v.Rb, 0]]).map(([x, z]) => [x, -5.4, z]), palette.white, { to: disco, dashed: true }); // prettier-ignore
    // Guia fixa acima do ponto mais alto.
    const guia = zc + R + v.h + 34,
      alto = guia + 10;
    for (const s of [-1, 1]) k.box(8, 8, alto - 6, '#59667a', { at: [gx + s * 36, 22, alto / 2 + 3] });
    k.box(80, 8, 12, '#59667a', { at: [gx, 22, guia] });
    k.box(18, 26, 12, '#59667a', { at: [gx, 7, guia] });
    k.cylinder(6.4, 13, palette.brass, { at: [gx, 0, guia], look: 'metal' });
    const seguidor = k.group();
    const rolo = k.group(undefined, seguidor);
    k.cylinder(ROLETE, 8, palette.teal, { axis: 'y', to: rolo, look: 'metal' });
    k.cylinder(1.2, 8.6, palette.white, { axis: 'y', at: [5, 0, 0], to: rolo });
    k.cylinder(2.6, 20, palette.light, { axis: 'y', to: seguidor, look: 'metal' });
    for (const y of [-6.5, 6.5]) k.box(7, 3, 18, palette.steel, { at: [0, y, 6], to: seguidor, look: 'metal' });
    k.box(10, 16, 5, palette.steel, { at: [0, 0, 14], to: seguidor, look: 'metal' });
    k.rod([0, 0, 16], [0, 0, 62 + v.h], 3.6, palette.light, { to: seguidor, look: 'metal' });
    const mola = k.spring([0, 0, 0], [0, 0, 18], { r: 6, wire: 0.9, turns: 5 });
    for (const s of [-1, 1]) k.rod([58 + s * 46, 8, 0], [58 + s * 46, 8, 40], 1.6, palette.steel);
    k.box(118, 3, 88, palette.dark, { at: [58, 8, 84] });
    const marca = (g) => ({
        marks: [{ at: [g, elevar(v, g)], text: num(elevar(v, g), 2) + ' mm', color: palette.teal }],
      }),
      grafico = k.chart(
        114,
        84,
        {
          title: LEIS[v.lei].nome,
          x: [0, 360],
          y: [0, 25],
          xlabel: 'Ângulo do came (°)',
          ylabel: 's (mm)',
          series: [{ points: faixa(120, (u) => [u * 360, elevar(v, u * 359.99)]), color: MOMENTO, fill: true }],
          ...marca(0),
        },
        { at: [58, 6.2, 84] },
      );
    let ultimo = -1;
    return (t) => {
      const g = (t * 60) % 360,
        z = zc + R + elevar(v, g);
      disco.rotation.y = -g * rad;
      seguidor.position.set(gx, 0, z);
      rolo.rotation.y = ((g * rad) * R) / ROLETE; // prettier-ignore
      mola.place([gx, 0, z + 17], [gx, 0, guia - 6.5]);
      if (Math.abs(t - ultimo) > 0.09) {
        ultimo = t;
        grafico.plot(marca(g));
      }
    };
  },
};

/** Mecanismo de quatro barras: a manivela, b acoplador, c balancim, d base. */
function calcularBarras({ a, b, c, d }) {
  const lados = [a, b, c, d].sort((x, y) => x - y),
    [s, p, q, l] = lados,
    monta = l < s + p + q - 1e-9,
    soma = s + l - p - q,
    cosMin = (a * a + d * d - (b + c) ** 2) / (2 * a * d),
    cosMax = (a * a + d * d - (b - c) ** 2) / (2 * a * d),
    gira = cosMin <= -1 + 1e-9 && cosMax >= 1 - 1e-9;
  let tipo;
  const paralelo = a === c && b === d;
  if (!monta) tipo = 'Não fecha';
  else if (paralelo) tipo = 'Paralelogramo';
  else if (Math.abs(soma) < 1e-9) tipo = 'Ponto de mudança';
  else if (soma > 0) tipo = 'Duplo balancim (não Grashof)';
  else if (s === d) tipo = 'Dupla manivela';
  else if (s === a) tipo = 'Manivela e balancim';
  else if (s === c) tipo = 'Balancim e manivela';
  else tipo = 'Duplo balancim (Grashof)';
  const inicio = Math.acos(clamp(cosMax, -1, 1)),
    fim = cosMin <= -1 ? 2 * Math.PI - inicio : Math.acos(clamp(cosMin, -1, 1));
  // Posição para uma fase de 0 a 2π. Sem volta completa, a entrada vai e volta e troca de montagem no limite.
  const posicao = (fase) => {
    let th = fase,
      lado = 1;
    if (!gira) {
      const de = cosMax >= 1 ? -fim : inicio;
      th = (de + fim) / 2 - ((fim - de) / 2) * Math.cos(fase);
      lado = Math.sin(fase) >= 0 ? 1 : -1;
    }
    const A = [a * Math.cos(th), a * Math.sin(th)],
      f = Math.hypot(d - A[0], A[1]) || 1e-9,
      ex = [(d - A[0]) / f, -A[1] / f],
      u = (b * b - c * c + f * f) / (2 * f),
      h = Math.sqrt(Math.max(0, b * b - u * u)) * lado,
      // No paralelogramo o ramo aberto passa por A sobre o pivô do balancim; a forma fechada evita a indeterminação.
      B = paralelo ? [A[0] + d, A[1]] : [A[0] + u * ex[0] - h * ex[1], A[1] + u * ex[1] + h * ex[0]];
    return { th, A, B };
  };
  // Ângulo de transmissão nos dois extremos da distância entre A e o pivô do balancim.
  const trans = [Math.max(Math.abs(d - a), Math.abs(b - c)), Math.min(d + a, b + c)].map((f) => {
    const m = Math.acos(clamp((b * b + c * c - f * f) / (2 * b * c), -1, 1)) / rad;
    return Math.min(m, 180 - m);
  });
  return { monta, soma, tipo, gira, inicio, fim, cosMin, cosMax, posicao, transmissao: Math.min(...trans) };
}
const barras = {
  id: 'mec-quatro-barras',
  name: 'Quatro barras',
  words: 'mecanismo grashof manivela balancim acoplador curva cinemática',
  icon: 'M3 20h18M5 20l3-9 10-7 1 16M5 20h.01M19 20h.01M8 11h.01M18 4h.01',
  params: [
    { key: 'a', label: 'Manivela a', unit: 'mm', min: 20, max: 120, step: 1, value: 35 },
    { key: 'b', label: 'Acoplador b', unit: 'mm', min: 20, max: 120, step: 1, value: 90 },
    { key: 'c', label: 'Balancim c', unit: 'mm', min: 20, max: 120, step: 1, value: 70 },
    { key: 'd', label: 'Base d', unit: 'mm', min: 20, max: 120, step: 1, value: 100 },
    { key: 'alt', label: 'Altura do ponto P', unit: 'mm', min: 0, max: 60, step: 1, value: 35 },
    { key: 'rpm', label: 'Rotação', unit: 'rpm', min: 0, max: 60, step: 1, value: 15 },
  ],
  readings(v) {
    const r = calcularBarras(v),
      lados = [v.a, v.b, v.c, v.d].sort((x, y) => x - y);
    return [
      ['Mecanismo', r.tipo],
      ['Menor + maior', num(lados[0] + lados[3]) + ' mm'],
      ['Soma das outras duas', num(lados[1] + lados[2]) + ' mm'],
      ['Entrada a', !r.monta ? '—' : r.gira ? 'dá a volta completa' : `varre ${num((r.fim - (r.cosMax >= 1 ? -r.fim : r.inicio)) / rad)}°`], // prettier-ignore
      ['Ângulo de transmissão mínimo', r.monta ? num(r.transmissao) + '°' : '—'],
    ];
  },
  model:
    'Grashof: alguma barra gira por completo se menor + maior ≤ soma das outras. Sem volta completa, a manivela vai e volta e troca de montagem no limite. P fica sobre o meio do acoplador e traça a curva roxa.',
  build(k, v) {
    const r = calcularBarras(v),
      s = 0.85,
      meio = (v.d * s) / 2,
      elo = (n, y, color) => {
        const g = k.group(),
          w = 5,
          ponta = (cx, de) => faixa(10, (u) => [cx + w * Math.cos((de + 180 * u) * rad), w * Math.sin((de + 180 * u) * rad)]); // prettier-ignore
        chapa(k, [...ponta(n * s, -90), ...ponta(0, 90)], [], 4, color, { to: g, look: 'metal' });
        for (const x of [0, n * s]) k.cylinder(2.2, 5, palette.white, { axis: 'y', at: [x, 0, 0], to: g });
        g.position.y = y;
        return g;
      },
      P = ({ A, B }) => {
        const x = (B[0] - A[0]) / v.b,
          z = (B[1] - A[1]) / v.b;
        return [(A[0] + B[0]) / 2 - v.alt * z, (A[1] + B[1]) / 2 + v.alt * x];
      };
    const fases = faixa(160, (u) => r.posicao(u * 2 * Math.PI)),
      baixo = r.monta ? Math.min(0, ...fases.flatMap((f) => [f.A[1], f.B[1], P(f)[1]])) : 0,
      z0 = 20 - baixo * s,
      em = ([x, z], y) => [x * s - meio, y, z0 + z * s];
    k.box(Math.max(90, v.d * s + 50), 46, 6, palette.dark, { at: [0, 8, 3] });
    for (const x of [-1, 1]) {
      k.box(12, 6, z0 + 2, '#59667a', { at: [x * meio, 20, (z0 + 2) / 2 + 3] });
      k.cylinder(8, 6, '#59667a', { axis: 'y', at: [x * meio, 20, z0 + 4] });
      k.rod([x * meio, x < 0 ? -2 : -14, z0], [x * meio, 22, z0], 2.8, palette.light, { look: 'metal' });
    }
    if (v.d * s > 24) k.box(v.d * s - 12, 4, 6, '#59667a', { at: [0, 20, z0] });
    const ma = elo(v.a, 2, palette.orange),
      mb = elo(v.b, -4, r.monta ? palette.teal : palette.red),
      mc = elo(v.c, -10, palette.blue);
    ma.position.x = -meio;
    mc.position.x = meio;
    ma.position.z = mc.position.z = z0;
    if (!r.monta) {
      // As barras não se alcançam: cada uma fica parada, com o acoplador solto na frente.
      ma.rotation.y = -105 * rad;
      mc.rotation.y = -75 * rad;
      mb.position.set((-v.b * s) / 2, -30, 6);
      k.label('Não fecha: uma barra é maior que a soma das outras', [0, -20, z0 + Math.max(v.a, v.c) * s + 18], { size: 8, color: palette.red }); // prettier-ignore
      return;
    }
    k.line(fases.map((f) => em(P(f), -13)), palette.purple, {}); // prettier-ignore
    k.tube(fases.map((f) => em(P(f), -13)), 0.6, palette.purple, { sides: 6 }); // prettier-ignore
    const pinoA = k.cylinder(2.4, 13, palette.light, { axis: 'y', look: 'metal' }),
      pinoB = k.cylinder(2.4, 13, palette.light, { axis: 'y', look: 'metal' }),
      lados = v.alt > 6 ? [0, 1].map(() => k.rod([0, 0, 0], [0, 0, 1], 1.4, palette.teal, { look: 'metal' })) : [],
      ponto = k.sphere(3, palette.purple, { look: 'glow' });
    return (t) => {
      const f = r.posicao(((v.rpm / 60) * 2 * Math.PI * t + 0.9) % (2 * Math.PI)),
        A = em(f.A, -4),
        B = em(f.B, -4),
        p = em(P(f), -4);
      ma.rotation.y = -f.th;
      mb.position.set(...A);
      mb.rotation.y = -Math.atan2(f.B[1] - f.A[1], f.B[0] - f.A[0]);
      mc.rotation.y = -Math.atan2(f.B[1], f.B[0] - v.d);
      pinoA.position.set(A[0], -1.5, A[2]);
      pinoB.position.set(B[0], -7, B[2]);
      lados[0]?.place(A, p);
      lados[1]?.place(B, p);
      ponto.position.set(p[0], -9, p[2]);
    };
  },
};

/* ───────────── Civil e solo ───────────── */

/** Tensão vertical sob o canto de uma área b × l, na profundidade z, dividida pela pressão (Newmark). */
function canto(b, l, z) {
  if (b <= 0 || l <= 0) return 0;
  const r1 = b * b + z * z,
    r2 = l * l + z * z,
    r3 = Math.sqrt(b * b + l * l + z * z);
  return (Math.atan((b * l) / (z * r3)) + ((b * l * z) / r3) * (1 / r1 + 1 / r2)) / (2 * Math.PI);
}
/** Influência no plano central de uma sapata quadrada de lado B, a x do centro. */
function bulbo(B, x, z) {
  const m = B / 2,
    u = Math.abs(x);
  if (z < 1e-4) return u < m ? 1 : 0;
  return 2 * (canto(m + u, m, z) + (u < m ? canto(m - u, m, z) : -canto(u - m, m, z)));
}
/** Maior x em [0, teto] com f(x) ≥ alvo, para f decrescente. */
function cruzar(f, alvo, teto) {
  let a = 0,
    b = teto;
  for (let i = 0; i < 18; i++) {
    const m = (a + b) / 2;
    if (f(m) >= alvo) a = m;
    else b = m;
  }
  return a;
}
const sapata = {
  id: 'mec-sapata',
  name: 'Sapata e bulbo de tensões',
  words: 'fundação boussinesq newmark solo recalque tensão vertical geotecnia',
  icon: 'M10 2h4v7h5v4H5V9h5zM2 13h20M8 13c-2 9 10 9 8 0M5 13c-4 13 18 13 14 0',
  params: [
    { key: 'P', label: 'Carga do pilar', unit: 'kN', min: 100, max: 3000, step: 25, value: 800 },
    { key: 'B', label: 'Lado da sapata', unit: 'm', min: 1, max: 4, step: 0.05, value: 2 },
    { key: 'z', label: 'Profundidade lida', unit: 'm', min: 0.5, max: 8, step: 0.1, value: 2 },
    { key: 'adm', label: 'Tensão admissível', unit: 'kPa', min: 50, max: 600, step: 10, value: 250 },
  ],
  readings({ P, B, z, adm }) {
    const q = P / B ** 2;
    return [
      ['Tensão na base', num(q) + ' kPa'],
      ['Solo', q <= adm ? 'atende à tensão admissível' : 'acima da tensão admissível'],
      [`Acréscimo a ${num(z)} m`, num(q * bulbo(B, 0, z)) + ' kPa'],
      ['Pelo método 2 : 1', num(P / (B + z) ** 2) + ' kPa'],
      ['Bulbo de 10 %', num(cruzar((d) => bulbo(B, 0, d), 0.1, 20)) + ' m de profundidade'],
    ];
  },
  model:
    'Boussinesq integrado sob sapata quadrada (Newmark), no plano do centro. Solo elástico, homogêneo e semi-infinito; só o acréscimo da carga, sem o peso do solo e da sapata. Solo em escala.',
  build(k, { P, B, z, adm }) {
    const s = 15,
      largo = 210,
      fundo = 132,
      prof = 60,
      topo = fundo,
      b = B * s,
      q = P / B ** 2;
    k.box(largo, prof, fundo, SOLO, { at: [0, prof / 2, fundo / 2], round: 0.5 });
    k.box(largo, prof, 2, '#7f9b55', { at: [0, prof / 2, topo + 0.4], round: 0.5 });
    const tons = ['#fbeed2', '#fbdfae', '#f9cb86', '#f6b465', '#f19a4c', '#ea7d3c', '#df5f33', '#cf432d', '#b52a28'];
    k.panel(
      largo,
      fundo - 1,
      (c, w) => {
        const u = w / largo,
          X = (x) => w / 2 + x * s * u,
          Y = (d) => d * s * u;
        c.fillStyle = '#d9bd92';
        c.fillRect(0, 0, w, c.canvas.height);
        // Pontilhado regular que lembra corte de solo.
        c.fillStyle = '#b08f63';
        for (let j = 0; j < 22; j++)
          for (let i = 0; i < 35; i++) {
            c.beginPath();
            c.arc((i * 6 + (j % 2) * 3 + 1.5) * u, (j * 6 + 3 + (i % 3)) * u, 0.45 * u, 0, 7);
            c.fill();
          }
        tons.forEach((tom, i) => {
          const alvo = 0.1 * (i + 1),
            fim = cruzar((d) => bulbo(B, 0, d), alvo, 20),
            lado = faixa(44, (t) => fim * t ** 1.6).map((d) => [cruzar((x) => bulbo(B, x, d), alvo, 10), d]);
          c.beginPath();
          lado.forEach(([x, d]) => c.lineTo(X(x), Y(d)));
          lado.reverse().forEach(([x, d]) => c.lineTo(X(-x), Y(d)));
          c.closePath();
          c.fillStyle = tom;
          c.fill();
          c.strokeStyle = '#8a4b22';
          c.lineWidth = 0.35 * u;
          c.stroke();
          if (![0, 1, 2, 4, 7].includes(i)) return;
          if (fim * s > fundo - 4) return;
          c.fillStyle = i > 5 ? '#ffffff' : '#5c2c10';
          c.font = `600 ${Math.min(6, 3 + B) * u}px system-ui, sans-serif`;
          c.textAlign = 'center';
          c.textBaseline = 'bottom';
          c.fillText(num(alvo * 100) + ' %', X(0), Y(fim) - 0.8 * u);
        });
        // Régua de profundidade, em metros.
        c.strokeStyle = c.fillStyle = '#5c4426';
        c.lineWidth = 0.6 * u;
        c.textAlign = 'left';
        c.textBaseline = 'middle';
        c.font = `600 ${5 * u}px system-ui, sans-serif`;
        for (let d = 1; d <= 8; d++) {
          c.beginPath();
          c.moveTo(2 * u, Y(d));
          c.lineTo(6 * u, Y(d));
          c.stroke();
          c.fillText(d + ' m', 8 * u, Y(d));
        }
        c.setLineDash([3 * u, 2 * u]);
        c.strokeStyle = palette.black;
        c.beginPath();
        c.moveTo(22 * u, Y(z));
        c.lineTo(w - 4 * u, Y(z));
        c.stroke();
        c.setLineDash([]);
      },
      { at: [0, -0.4, (fundo - 1) / 2] },
    );
    const ponto = k.sphere(2.4, palette.blue, { at: [0, -1.5, topo - z * s] });
    ponto.renderOrder = 2;
    k.label(num(q * bulbo(B, 0, z)) + ' kPa', [largo / 2 - 26, -2, topo - z * s + 7], { size: 9, color: TRACAO });
    // Sapata, pilar e armadura cortados no plano do centro.
    const h = 5 + B * 2.2,
      lp = 7 + B * 1.5,
      cor = q > adm ? '#e79a94' : CONCRETO;
    k.prism([[-b / 2, 0], [b / 2, 0], [b / 2, h * 0.45], [lp / 2 + 1.5, h], [-lp / 2 - 1.5, h], [-b / 2, h * 0.45]], b / 2, cor, { plane: 'xz', at: [0, b / 4, topo + 1.4] }); // prettier-ignore
    k.box(lp, lp / 2, 34, cor, { at: [0, lp / 4, topo + 1.4 + h + 16], round: 0.4 });
    const n = Math.round(4 + B * 2);
    for (let i = 0; i <= n; i++) k.cylinder(0.7, 0.8, palette.dark, { axis: 'y', at: [((i / n) * 0.88 - 0.44) * b, -0.2, topo + 3.6], sides: 10 }); // prettier-ignore
    k.rod([-0.45 * b, -0.2, topo + 2.7], [0.45 * b, -0.2, topo + 2.7], 0.5, palette.dark, { sides: 8 });
    const alto = topo + h + 36;
    k.arrow([0, lp / 4, alto + 14 + P * 0.008], [0, lp / 4, alto], CARGA, { r: 2.4 });
    k.label('P = ' + num(P) + ' kN', [0, lp / 4, alto + 23 + P * 0.008], { size: 10, color: CARGA });
  },
};

const ESTADOS = { ativo: 'Ativo', repouso: 'Em repouso', passivo: 'Passivo' };
function calcularMuro({ H, gama, phi, q, rb, estado }) {
  const f = phi * rad,
    K =
      estado === 'ativo'
        ? Math.tan(Math.PI / 4 - f / 2) ** 2
        : estado === 'passivo'
          ? Math.tan(Math.PI / 4 + f / 2) ** 2
          : 1 - Math.sin(f),
    E1 = (K * gama * H * H) / 2,
    E2 = K * q * H,
    E = E1 + E2,
    Mt = (E1 * H) / 3 + (E2 * H) / 2,
    // Geometria proporcional a H: ponta, alma e base.
    B = rb * H,
    ponta = 0.15 * H,
    esp = 0.1 * H,
    talao = B - ponta - esp,
    pesos = [
      [25 * esp * 0.9 * H, ponta + esp / 2],
      [25 * esp * B, B / 2],
      [gama * talao * 0.9 * H, B - talao / 2],
    ],
    N = pesos.reduce((s, [w]) => s + w, 0),
    Mr = pesos.reduce((s, [w, x]) => s + w * x, 0);
  return { K, E, z: Mt / E, B, ponta, esp, talao, N, tomba: Mr / Mt, desliza: (N * Math.tan(f)) / E, topo: K * q, base: K * (q + gama * H) }; // prettier-ignore
}
const muro = {
  id: 'mec-muro',
  name: 'Muro de arrimo',
  words: 'contenção empuxo rankine ativo passivo talude tombamento deslizamento solo',
  icon: 'M7 3h3v14h9v3H3v-3h4zM10 5h11M21 5L13 17M18 9h-5M16 12h-3',
  params: [
    { key: 'estado', label: 'Estado do solo', options: Object.entries(ESTADOS), value: 'ativo' },
    { key: 'H', label: 'Altura', unit: 'm', min: 2, max: 8, step: 0.1, value: 4 },
    { key: 'phi', label: 'Ângulo de atrito', unit: '°', min: 20, max: 42, step: 1, value: 30 },
    { key: 'gama', label: 'Peso específico', unit: 'kN/m³', min: 14, max: 22, step: 0.5, value: 18 },
    { key: 'q', label: 'Sobrecarga', unit: 'kPa', min: 0, max: 50, step: 1, value: 10 },
    { key: 'rb', label: 'Base ÷ altura', min: 0.4, max: 0.8, step: 0.05, value: 0.7 },
  ],
  readings(v) {
    const r = calcularMuro(v),
      fs = (x) => num(x) + (x < 1 ? ': falha' : x < 1.5 ? ': abaixo de 1,5' : '');
    const lista = [
      ['Coeficiente K', num(r.K)],
      ['Empuxo por metro', num(r.E) + ' kN/m'],
      ['Altura do empuxo', num(r.z) + ' m da base'],
    ];
    // No passivo o solo resiste; não faz sentido verificar a estabilidade contra ele.
    return v.estado === 'passivo'
      ? lista
      : [...lista, ['Segurança ao tombamento', fs(r.tomba)], ['Segurança ao deslizamento', fs(r.desliza)]];
  },
  model: (v) =>
    (v.estado === 'repouso' ? 'K₀ = 1 − sen φ (Jaky).' : `K = tan²(45° ${v.estado === 'ativo' ? '−' : '+'} φ/2), Rankine.`) +
    ' σh = K(γz + q), no plano vertical do talão. Solo seco, sem coesão, atrito na base igual a tan φ, concreto de 25 kN/m³ e sobrecarga não contada a favor. A figura mantém a proporção, não a escala entre alturas.', // prettier-ignore
  build(k, v) {
    const r = calcularMuro(v),
      alto = 66 + 5 * v.H,
      s = alto / v.H,
      piso = 22,
      largo = 230,
      prof = 64,
      x0 = -72 - r.ponta * s, // pé do muro
      xa = x0 + r.ponta * s,
      xb = xa + r.esp * s,
      xt = x0 + r.B * s,
      dir = largo / 2,
      esq = -largo / 2,
      eb = r.esp * s,
      Z = (z) => piso + z * s;
    k.box(largo, prof, piso, '#a98a5f', { at: [0, prof / 2, piso / 2], round: 0.3 });
    // Solo contido: em cima do talão e atrás dele.
    k.prism([[xb, piso + eb], [xt, piso + eb], [xt, piso], [dir, piso], [dir, piso + alto], [xb, piso + alto]], prof, SOLO, { plane: 'xz', at: [0, prof / 2, 0] }); // prettier-ignore
    k.box(dir - xb, prof, 1.6, '#7f9b55', { at: [(dir + xb) / 2, prof / 2, piso + alto + 0.6], round: 0.2 });
    k.prism([[x0, piso], [xt, piso], [xt, piso + eb], [xb, piso + eb], [xb, piso + alto + 3], [xa, piso + alto + 3], [xa, piso + eb], [x0, piso + eb]], prof + 1.2, CONCRETO, { plane: 'xz', at: [0, prof / 2, 0] }); // prettier-ignore
    k.line([[xt, -1.4, piso + eb], [xt, -1.4, piso + alto]], palette.black, { dashed: true }); // prettier-ignore
    if (v.estado !== 'repouso') {
      const ang = (45 + ((v.estado === 'ativo' ? 1 : -1) * v.phi) / 2) * rad,
        corre = Math.min(dir - xt, alto / Math.tan(ang)),
        sobe = corre * Math.tan(ang);
      const cunha = [[xt, piso], [xt + corre, piso + sobe], ...(sobe < alto - 0.1 ? [[dir, piso + alto]] : []), [xt, piso + alto]]; // prettier-ignore
      chapa(k, cunha, [], 0.4, palette.yellow, { at: [0, -0.5, 0], opacity: 0.4, look: 'flat' });
      k.rod([xt, -1, piso], [xt + corre, -1, piso + sobe], 1, palette.red);
      k.label(num(ang / rad) + '°', [xt + 24, -2, piso + 7], { size: 9, color: COMPRESSAO });
    }
    if (v.q) {
      const h = 7 + v.q * 0.22;
      const de = Math.max(xb + 4, -60);
      for (let i = 0; i <= 9; i++) {
        const x = de + ((dir - 5 - de) * i) / 9;
        k.arrow([x, prof / 3, piso + alto + 2 + h], [x, prof / 3, piso + alto + 2], CARGA, { r: 0.8 });
      }
      k.rod([de, prof / 3, piso + alto + 2 + h], [dir - 5, prof / 3, piso + alto + 2 + h], 0.8, CARGA, {
        look: 'glow',
      });
      k.label('q = ' + num(v.q) + ' kPa', [dir - 40, prof / 3, piso + alto + 11 + h], { size: 9, color: CARGA });
    }
    // Diagrama de pressões sobre o plano do talão, empurrando o muro.
    const maxL = v.estado === 'ativo' ? 30 : v.estado === 'repouso' ? 38 : 62,
      L = (p) => (p / r.base) * maxL,
      sigma = (z) => r.topo + (r.base - r.topo) * (1 - z / v.H),
      zs = faixa(8, (u) => u * v.H);
    entre(k, zs.map((z) => [xt, -2, Z(z)]), zs.map((z) => [xt + L(sigma(z)), -2, Z(z)]), TRACAO, { opacity: 0.25 }); // prettier-ignore
    k.line([[xt, -2, Z(0)], [xt + L(r.base), -2, Z(0)], [xt + L(r.topo), -2, Z(v.H)], [xt, -2, Z(v.H)]], TRACAO); // prettier-ignore
    for (const z of zs) k.arrow([xt + L(sigma(z)), -2, Z(z)], [xt, -2, Z(z)], TRACAO, { r: 0.6 });
    const ze = Z(r.z);
    k.arrow([xt + maxL + 26, -5, ze], [xt + 1, -5, ze], COMPRESSAO, { r: 2 });
    k.label('E = ' + num(r.E) + ' kN/m', [xt + maxL + 36, -6, ze + 10], { size: 10, color: COMPRESSAO });
    k.label(num(r.base) + ' kPa', [xt + maxL + 6, -6, piso - 8], { size: 8, color: TRACAO });
    // Altura do muro.
    const xc = esq + 10;
    k.rod([xc, 0, piso], [xc, 0, piso + alto], 0.6, palette.dark);
    for (const z of [piso, piso + alto]) k.rod([xc - 4, 0, z], [xc + 4, 0, z], 0.6, palette.dark);
    k.label(num(v.H) + ' m', [xc, -1, piso + alto / 2], { size: 9 });
  },
};

/** Edifício de cisalhamento com N pavimentos iguais: modos exatos e resposta à base harmônica. */
function calcularEdificio({ N, m, kp, excita, f, zeta }) {
  const w0 = Math.sqrt((kp * 1e6) / (m * 1e3)),
    modos = Array.from({ length: N }, (_, j) => {
      const a = ((2 * j + 1) * Math.PI) / (2 * N + 1),
        phi = Array.from({ length: N }, (_, i) => Math.sin((i + 1) * a)),
        soma = phi.reduce((s, p) => s + p, 0),
        quad = phi.reduce((s, p) => s + p * p, 0);
      return { w: 2 * w0 * Math.sin(a / 2), phi, gama: soma / quad };
    });
  // Deslocamento relativo do piso i, em fase e em quadratura com a base, dividido pela amplitude dela.
  const relativo = (i, w) => {
    let re = 0,
      im = 0;
    for (const { w: wn, phi, gama } of modos) {
      const r = w / wn,
        A = 1 - r * r,
        B = 2 * (zeta / 100) * r,
        g = (gama * phi[i] * r * r) / (A * A + B * B);
      re += g * A;
      im += g * B;
    }
    return [re, im];
  };
  const amplia = (hz) => {
    const [re, im] = relativo(N - 1, hz * 2 * Math.PI);
    return Math.hypot(1 + re, im);
  };
  const modo = excita === 'base' ? null : modos[+excita - 1];
  return { modos, relativo, amplia, modo, hz: modo ? modo.w / (2 * Math.PI) : f };
}
const edificio = {
  id: 'mec-edificio',
  name: 'Edifício sob sismo',
  words: 'vibração modos dinâmica das estruturas ressonância terremoto frequência natural shear building',
  icon: 'M6 21q-2-9 1-18h10q-3 9-1 18M5.5 15h10M6 9h10M2 21h20',
  still: 0.635,
  params: [
    { key: 'N', label: 'Pavimentos', min: 3, max: 10, step: 1, value: 5 },
    {
      key: 'excita',
      label: 'Movimento',
      options: [
        ['base', 'Base vibrando'],
        ['1', '1º modo'],
        ['2', '2º modo'],
        ['3', '3º modo'],
      ],
      value: 'base',
    },
    { key: 'f', label: 'Frequência da base', unit: 'Hz', min: 0.2, max: 10, step: 0.05, value: 1.6, when: (v) => v.excita === 'base' }, // prettier-ignore
    { key: 'm', label: 'Massa por pavimento', unit: 't', min: 10, max: 200, step: 5, value: 50 },
    { key: 'kp', label: 'Rigidez por pavimento', unit: 'MN/m', min: 10, max: 300, step: 5, value: 100 },
    { key: 'zeta', label: 'Amortecimento', unit: '%', min: 1, max: 20, step: 0.5, value: 5, when: (v) => v.excita === 'base' }, // prettier-ignore
    { key: 'grafico', label: 'Resposta em frequência', value: true },
  ],
  readings(v) {
    const r = calcularEdificio({ ...v, N: Math.round(v.N) }),
      f1 = r.modos[0].w / (2 * Math.PI);
    return [
      ['Período fundamental', num(1 / f1) + ' s'],
      ['Frequências naturais', r.modos.slice(0, 3).map((m) => num(m.w / (2 * Math.PI))).join('; ') + ' Hz'], // prettier-ignore
      v.excita === 'base'
        ? ['Topo ÷ base', num(r.amplia(v.f)) + ' vezes']
        : ['Modo mostrado', `${v.excita}º, ${num(r.hz)} Hz`],
    ];
  },
  model:
    'Edifício de cisalhamento: lajes rígidas, massas e rigidezes iguais, M·ü + C·u̇ + K·u = 0 ou −M·üg em regime permanente. Deslocamentos ampliados e animação em câmera lenta.',
  build(k, v) {
    const N = Math.round(v.N),
      r = calcularEdificio({ ...v, N }),
      gx = v.grafico ? -62 : 0,
      pe = Math.min(26, 170 / N),
      z0 = 14,
      w = 31,
      d = 22;
    k.box(116, 76, 8, SOLO, { at: [gx, 0, 4] });
    const terra = k.box(84, 60, 6, palette.dark, { at: [gx, 0, 11] });
    const lajes = Array.from({ length: N }, (_, i) =>
      k.box(2 * w + 8, 2 * d + 8, 3.4, i === N - 1 ? palette.teal : palette.light, { at: [gx, 0, z0 + (i + 1) * pe] }),
    );
    // Todos os pilares em uma malha só; a deformada em S do trecho é aplicada aos vértices.
    const aneis = 8,
      pos = [],
      ref = [],
      index = [];
    for (let i = 0; i < N; i++)
      for (const x of [-w, 0, w])
        for (const y of [-d, d])
          for (const [p, q] of [
            [-1, -1],
            [1, -1],
            [1, 1],
            [-1, 1],
          ])
            // prettier-ignore
            for (let j = 0; j <= aneis; j++) {
              const u = j / aneis,
                n = pos.length / 3,
                l = 1.9;
              for (const c of [[p, q], [-q, p]]) { // prettier-ignore
                pos.push(x + c[0] * l, y + c[1] * l, z0 + (i + u) * pe);
                ref.push([i, 3 * u * u - 2 * u ** 3]);
              }
              if (j < aneis) index.push(n, n + 1, n + 2, n + 1, n + 3, n + 2);
            }
    const geometry = new k.T.BufferGeometry();
    geometry.setAttribute('position', new k.T.BufferAttribute(new Float32Array(pos), 3));
    geometry.setIndex(index);
    geometry.computeVertexNormals();
    const pilares = k.mesh(geometry, palette.steel, { double: true, at: [gx, 0, 0] });
    pilares.frustumCulled = false;

    // Amplitude de cada piso em relação à base, em fase e em quadratura.
    const forma = r.modo
      ? r.modo.phi.map((p) => [p / Math.max(...r.modo.phi.map(Math.abs)), 0])
      : Array.from({ length: N }, (_, i) => r.relativo(i, v.f * 2 * Math.PI));
    const base = r.modo ? 0 : 3.2,
      maior = Math.max(...forma.map((p) => Math.hypot(...p))),
      escala = r.modo ? 17 : Math.min(base, 22 / maior);
    const eixo = k.line(Array.from({ length: N + 1 }, () => [0, 0, 0]), palette.red, {}), // prettier-ignore
      nos = k.dots(Array.from({ length: N }, () => [0, 0, 0]), 2.2, palette.red, { look: 'glow' }); // prettier-ignore
    if (!r.modo) for (const s of [-1, 1]) k.arrow([gx + s * 46, -34, 11], [gx + s * 60, -34, 11], CARGA, { r: 1.6 });
    if (v.grafico) {
      const fim = Math.min(10, Math.max(4, (r.modos[2].w / (2 * Math.PI)) * 1.25)),
        zeta5 = calcularEdificio({ ...v, N, zeta: r.modo ? 5 : v.zeta }),
        pts = faixa(200, (u) => [u * fim, zeta5.amplia(Math.max(0.001, u * fim))]),
        teto = Math.ceil(Math.max(...pts.map((p) => p[1])) / 2) * 2;
      for (const s of [-1, 1]) k.rod([64 + s * 46, 8, 0], [64 + s * 46, 8, 34], 1.6, palette.steel);
      k.box(122, 3, 94, palette.dark, { at: [64, 8, 80] });
      k.chart(
        118,
        90,
        {
          title: 'Amplitude do topo ÷ base',
          x: [0, +fim.toPrecision(2)],
          y: [0, teto],
          xlabel: 'Frequência da base (Hz)',
          series: [{ points: pts, color: CORTANTE, fill: true }],
          marks: [{ at: [r.hz, zeta5.amplia(r.hz)], text: num(r.hz) + ' Hz', color: palette.red }],
        },
        { at: [64, 6.2, 80] },
      );
    }
    const at = geometry.attributes.position;
    return (t) => {
      const a = t * 2 * Math.PI * v.f,
        s = Math.sin(a),
        c = Math.cos(a),
        ug = base * s,
        x = [ug, ...forma.map(([re, im]) => ug + escala * (re * s - im * c))];
      terra.position.x = gx + ug;
      lajes.forEach((l, i) => (l.position.x = gx + x[i + 1]));
      for (let n = 0; n < ref.length; n++) {
        const [i, u] = ref[n];
        at.array[3 * n] = pos[3 * n] + x[i] + (x[i + 1] - x[i]) * u;
      }
      at.needsUpdate = true;
      eixo.place(x.map((q, i) => [gx + q, -d - 5, z0 + i * pe]));
      nos.place(x.slice(1).map((q, i) => [gx + q, -d - 5, z0 + (i + 1) * pe]));
    };
  },
};

export default {
  id: 'mecanica',
  name: 'Mecânica e civil',
  icon: 'M3 20h18M5 20V9l7-5 7 5v11M5 9h14M5 20L19 9M12 4v5',
  groups: [
    { name: 'Estruturas', parts: [viga, trelica, portico, pilar, perfil, apoio] },
    { name: 'Resistência dos materiais', parts: [tracao, torcao, mohr, vaso] },
    { name: 'Máquinas', parts: [engrenagens, planetaria, motor, came, barras] },
    { name: 'Civil e solo', parts: [sapata, muro, edificio] },
  ],
  scenes: [
    {
      id: 'mec-cena-viga',
      name: 'Onde o momento fletor cresce',
      hint: 'Posição da carga e momento',
      build({ part, step }) {
        const a = part('mec-viga', { params: { L: 6, P: 60, amp: 60 } });
        const geral = { turn: -14, tilt: 74, zoom: 185, pan: [0, 0.03] },
          detalhe = { turn: -14, tilt: 74, zoom: 185, pan: [0, 0.03] };
        step('Carga no meio', geral, [], {
          badge: 'Mmáx = 90 kN·m · RA = RB = 30 kN',
          note: 'Na viga, localize a carga no meio do vão e acompanhe o pico do diagrama M: 90 kN·m.',
        });
        step('Carga a 65% do vão', detalhe, [[a, { pos: 65 }]], {
          badge: 'Mmáx = 81,9 kN·m · RA/RB = 21/39 kN',
          note: 'A carga foi para 65% do vão: o pico de M cai para 81,9 kN·m; as reações passam a 21 e 39 kN.',
        });
        step('Carga junto ao apoio', detalhe, [[a, { pos: 85 }]], {
          badge: 'Mmáx = 45,9 kN·m · RA/RB = 9/51 kN',
          note: 'Com a carga a 85% do vão, compare o novo pico do diagrama M: 45,9 kN·m.',
        });
      },
    },
    {
      id: 'mec-cena-trelica',
      name: 'Tração e compressão nas treliças',
      hint: 'Pratt e Howe sob carga',
      build({ part, pin, step }) {
        const a = part('mec-trelica', { x: -125, params: { tipo: 'pratt', P: 30 }, name: 'Pratt' }),
          b = part('mec-trelica', { x: 125, params: { tipo: 'howe', P: 30 }, name: 'Howe' });
        const geral = { turn: -10, tilt: 74, zoom: 125 },
          detalhe = { turn: -10, tilt: 62, zoom: 125 };
        pin('Pratt', a, [0, 0, 85], [0, -38], '#4053bb', [0, 1]);
        pin('Howe', b, [0, 0, 85], [0, -38], '#4053bb', [0, 1]);
        step('Pratt e Howe', geral, [], {
          badge: 'Tração/compressão máx.: Pratt 96/108 kN · Howe 108/96 kN',
          note: 'Com 30 kN por nó, azul marca tração e vermelho marca compressão; compare as diagonais das duas treliças.',
        });
        step(
          'Carga concentrada no nó',
          detalhe,
          [
            [a, { onde: 'um', no: 2, P: 60 }],
            [b, { onde: 'um', no: 2, P: 60 }],
          ],
          {
            focus: [a, b],
            badge: 'P = 60 kN no nó 2 · tração máx. 64 kN · compressão máx. 64 kN',
            note: 'Agora só o nó 2 recebe carga: compare as cores com a etapa anterior; algumas barras deixam de trabalhar.',
          },
        );
      },
    },
    {
      id: 'mec-cena-flambagem',
      name: 'Como os apoios afetam a flambagem',
      hint: 'Quatro condições de apoio',
      build({ part, pin, step }) {
        const tipos = ['livre', 'rotulas', 'misto', 'engastes'],
          p = tipos.map((apoio, i) => part('mec-pilar', { x: (i - 1.5) * 118, params: { apoio, P: 20 }, name: FLAMBAGEM[apoio].nome })), // prettier-ignore
          carga = (P) => p.map((o) => [o, { P }]);
        const geral = { turn: -8, tilt: 76, zoom: 125 },
          detalhe = { turn: -8, tilt: 76, zoom: 125, pan: [0, 0] };
        pin('K = 2', p[0], [0, -20, 2], [0, 42], '#4053bb', [0, 1, 2, 3]);
        pin('K = 1', p[1], [0, -20, 2], [0, 42], '#4053bb', [0, 1, 2, 3]);
        pin('K = 0,7', p[2], [0, -20, 2], [0, 42], '#4053bb', [0, 1, 2, 3]);
        pin('K = 0,5', p[3], [0, -20, 2], [0, 42], '#4053bb', [0, 1, 2, 3]);
        step('Quatro tipos de apoio', geral, carga(20), {
          badge: 'P = 20 kN · Pcr = 34,9/140/285/558 kN',
          note: 'Compare os quatro pilares e seus apoios; o comprimento efetivo menor eleva a carga crítica.',
        });
        step('Compressão de 200 kN', detalhe, carga(200), {
          focus: p,
          badge: 'P = 200 kN · Pcr = 34,9/140/285/558 kN',
          note: 'A 200 kN, observe a curvatura: os pilares com menor restrição já ultrapassam sua carga crítica.',
        });
        step('Compressão de 300 kN', detalhe, carga(300), {
          focus: p,
          badge: 'P = 300 kN · Pcr = 34,9/140/285/558 kN',
          note: 'A 300 kN, acompanhe os quatro pilares: só o biengastado fica abaixo de sua carga crítica de 558 kN.',
        });
      },
    },
    {
      id: 'mec-cena-tracao',
      name: 'Como materiais dúcteis rompem',
      hint: 'Aço e ferro fundido',
      build({ part, step }) {
        const a = part('mec-tracao', { x: -135, params: { mat: 'aco', avanco: 15 }, name: 'Aço doce' }),
          b = part('mec-tracao', { x: 135, params: { mat: 'fofo', avanco: 50 }, name: 'Ferro fundido' });
        const geral = { turn: -10, tilt: 76, zoom: 130 },
          fragil = { turn: -10, tilt: 76, zoom: 175, pan: [-0.29, 0] },
          ductil = { turn: -10, tilt: 76, zoom: 175, pan: [0.27, 0] };
        step('Regime elástico', geral, [], {
          focus: [a, b],
          badge: 'Aço doce · ferro fundido',
          note: 'Compare os corpos de prova e os gráficos: ambos alongam sem deformação permanente nesta etapa.',
        });
        step(
          'Ruptura frágil',
          fragil,
          [
            [a, { avanco: 15 }],
            [b, { avanco: 100 }],
          ],
          {
            focus: [b],
            badge: 'Ferro fundido · σrupt = 200 MPa',
            note: 'No corpo de prova de ferro fundido, veja a separação sem pescoço; a ruptura ocorre a 200 MPa.',
          },
        );
        step(
          'Estricção do aço',
          ductil,
          [
            [a, { avanco: 96 }],
            [b, { avanco: 100 }],
          ],
          {
            focus: [a],
            badge: 'Aço · σ = 359 MPa · estricção',
            note: 'No corpo de prova de aço, observe o estreitamento local: perto da ruptura, a tensão já caiu a 359 MPa.',
          },
        );
      },
    },
    {
      id: 'mec-cena-reducao',
      name: 'Redutores paralelos e planetários',
      hint: 'Relação e sentido de rotação',
      build({ part, pin, step }) {
        const a = part('mec-engrenagens', { x: -115, params: { z1: 18, z2: 54, rpm: 20 } }),
          b = part('mec-planetaria', { x: 115, params: { zs: 24, zp: 24, rpm: 20 } });
        const geral = { turn: -16, tilt: 74, zoom: 110 },
          detalhe = { turn: -16, tilt: 74, zoom: 120, pan: [0, 0] };
        pin('Eixos paralelos', a, [20, 0, 140], [0, -44], '#4053bb', [0]);
        pin('Entrada e saída coaxiais', b, [0, 0, 98], [30, 150], '#4053bb', [0]);
        step('Dois redutores', geral, [], {
          badge: 'Engrenagens · planetária',
          note: 'Compare o redutor de eixos paralelos com o conjunto planetário compacto.',
        });
        step('Coroa como saída', detalhe, [[b, { fixo: 'braco' }]], {
          focus: [b],
          badge: 'Sol → coroa · 20 → 6,67 rpm · sentido oposto',
          note: 'Com o porta-planetas travado, siga o sol de entrada e a coroa de saída: ela gira ao contrário.',
        });
        step('Porta-planetas de saída', detalhe, [[b, { fixo: 'sol' }]], {
          focus: [b],
          badge: 'Coroa → porta-planetas · 20 → 15 rpm · mesmo sentido',
          note: 'Com o sol travado, acompanhe a coroa de entrada e o porta-planetas de saída, que giram juntos.',
        });
      },
    },
    {
      id: 'mec-cena-sismo',
      name: 'Qual prédio entra em ressonância?',
      hint: 'Altura muda a resposta sísmica',
      build({ part, step }) {
        const a = part('mec-edificio', { x: -135, params: { N: 3, f: 0.6 }, name: 'Prédio baixo' }),
          b = part('mec-edificio', { x: 135, params: { N: 9, f: 0.6 }, name: 'Prédio alto' }),
          base = (f) => [a, b].map((o) => [o, { f }]),
          geral = { turn: -12, tilt: 74, zoom: 110 },
          detalhe = { turn: -12, tilt: 74, zoom: 115, pan: [0, 0] };
        step('Excitação lenta', geral, base(0.6), {
          badge: 'f = 0,6 Hz · f₀ baixo/alto = 3,17/1,18 Hz',
          note: 'Compare o balanço dos dois topos: a base oscila a 0,6 Hz, abaixo das frequências naturais.',
        });
        step('Prédio alto ressoa', detalhe, base(1.18), {
          focus: [b],
          badge: 'Prédio alto · f = f₀ = 1,18 Hz · topo/base = 12,6×',
          note: 'No prédio alto à direita, a base chega a 1,18 Hz; observe o deslocamento maior no topo.',
        });
        step('Prédio baixo ressoa', detalhe, base(3.17), {
          focus: [a],
          badge: 'Prédio baixo · f = f₀ = 3,17 Hz · topo/base = 12,2×',
          note: 'Agora a base oscila a 3,17 Hz: no prédio baixo à esquerda, compare o balanço do topo.',
        });
      },
    },
  ],
};
