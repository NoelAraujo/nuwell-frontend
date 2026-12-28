import { num, palette } from './kit.js';

// Cores com o mesmo significado em toda a disciplina.
const COR = {
  E: palette.orange,
  B: palette.teal,
  forca: palette.pink,
  v: palette.green,
  mais: palette.red,
  menos: palette.blue,
  norte: palette.red,
  sul: palette.blue,
  corrente: palette.yellow,
  luz: '#e8322d',
};
const K_E = 8.99e9,
  MU0 = 4e-7 * Math.PI,
  EPS0 = 8.854e-12,
  C = 2.998e8,
  QE = 1.602e-19;
const rad = (g) => (g * Math.PI) / 180,
  graus = (r) => (r * 180) / Math.PI,
  clamp = (x, a, b) => Math.max(a, Math.min(b, x)),
  faixa = (n, f) => Array.from({ length: n }, (_, i) => f(i));
const sinal = (x) => (x > 0 ? '+' : x < 0 ? '−' : '');

/** Limita a atualização de telas a 12 vezes por segundo. */
function ritmo() {
  let ultimo = -1;
  return (t) => {
    if (Math.abs(t - ultimo) < 0.083) return false;
    ultimo = t;
    return true;
  };
}
/** Cor aproximada da luz. Ultravioleta vira violeta e infravermelho vira vermelho-escuro. */
function corDaLuz(nm) {
  if (nm < 380) return '#8a3ff2';
  if (nm > 740) return '#8a1c14';
  const tons = [
    [380, 278],
    [440, 245],
    [490, 190],
    [520, 135],
    [575, 54],
    [600, 32],
    [645, 4],
    [740, 0],
  ];
  const i = tons.findIndex(([l]) => l >= nm),
    [l1, h1] = tons[Math.max(1, i)],
    [l0, h0] = tons[Math.max(1, i) - 1];
  return `hsl(${Math.round(h0 + ((h1 - h0) * (nm - l0)) / (l1 - l0))}, 92%, 48%)`;
}

/**
 * Muitos tubos finos em uma só malha: dezenas de linhas de campo custam um desenho.
 * `pontas`: frações do comprimento onde vai uma seta no sentido da linha.
 */
function fios(k, linhas, cor, { r = 0.6, lados = 6, pontas = [], ponta = 7, ...opts } = {}) {
  const pos = [],
    nor = [],
    idx = [];
  function tubo(pts, raio, fixa) {
    let n = null;
    const inicio = pos.length / 3;
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i],
        a = pts[Math.max(0, i - 1)],
        b = pts[Math.min(pts.length - 1, i + 1)];
      let t = fixa || [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
      const m = Math.hypot(...t) || 1;
      t = [t[0] / m, t[1] / m, t[2] / m];
      n ??= Math.abs(t[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0];
      const s = n[0] * t[0] + n[1] * t[1] + n[2] * t[2];
      n = [n[0] - s * t[0], n[1] - s * t[1], n[2] - s * t[2]];
      const q = Math.hypot(...n) || 1;
      n = [n[0] / q, n[1] / q, n[2] / q];
      const w = [t[1] * n[2] - t[2] * n[1], t[2] * n[0] - t[0] * n[2], t[0] * n[1] - t[1] * n[0]];
      for (let j = 0; j < lados; j++) {
        const c = Math.cos((j / lados) * 2 * Math.PI),
          d = Math.sin((j / lados) * 2 * Math.PI),
          g = raio(i);
        for (let e = 0; e < 3; e++) {
          const u = c * n[e] + d * w[e];
          pos.push(p[e] + g * u);
          nor.push(u);
        }
        if (!i) continue;
        const b0 = inicio + (i - 1) * lados,
          j1 = (j + 1) % lados;
        idx.push(b0 + j, b0 + j1, b0 + lados + j, b0 + j1, b0 + lados + j1, b0 + lados + j);
      }
    }
  }
  for (const pts of linhas) {
    if (pts.length < 2) continue;
    tubo(pts, () => r);
    for (const f of pontas) {
      const i = clamp(Math.round(f * (pts.length - 1)), 1, pts.length - 1),
        [a, b] = [pts[i - 1], pts[i]],
        d = b.map((c, e) => c - a[e]),
        m = Math.hypot(...d) || 1,
        // Em um segmento longo a fração vale dentro dele.
        x = pts.length === 2 ? f * m : m,
        em = (s) => a.map((c, e) => c + (d[e] / m) * (x + s * ponta));
      tubo([em(-0.5), em(-0.5), em(0.5)], (j) => (j === 1 ? ponta * 0.36 : 0), d);
    }
  }
  const { T } = k,
    g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(pos.length ? pos : [0, 0, 0], 3));
  g.setAttribute('normal', new T.Float32BufferAttribute(nor.length ? nor : [0, 0, 1], 3));
  g.setIndex(idx);
  return k.mesh(g, cor, { look: 'glow', ...opts });
}
/** Corta o segmento de a até b em traços, para usar em fios(). */
function tracos(a, b, traco = 5, vao = 4) {
  const m = Math.hypot(...b.map((c, e) => c - a[e])),
    em = (s) => a.map((c, e) => c + ((b[e] - c) * Math.min(s, m)) / (m || 1)),
    lista = [];
  for (let s = 0; s < m; s += traco + vao) lista.push([em(s), em(s + traco)]);
  return lista;
}
/** Segue um campo plano por Runge-Kutta de 2ª ordem, com passo constante, até `fim(x, y)`. */
function seguir(campo, x, y, sentido, fim, passo = 4, max = 110) {
  const pts = [[x, y]];
  for (let i = 0; i < max; i++) {
    let [u, v] = campo(x, y),
      m = Math.hypot(u, v);
    if (!(m > 1e-12)) break;
    [u, v] = campo(x + (sentido * passo * u) / m / 2, y + (sentido * passo * v) / m / 2);
    m = Math.hypot(u, v);
    if (!(m > 1e-12)) break;
    x += (sentido * passo * u) / m;
    y += (sentido * passo * v) / m;
    pts.push([x, y]);
    if (fim(x, y)) break;
  }
  return pts;
}
/** Gira uma linha (x, ρ) em torno do eixo X para ocupar o espaço. */
const girar = (pts, n, [cx, cy, cz]) =>
  faixa(n, (i) => {
    const c = Math.cos((i / n) * 2 * Math.PI),
      s = Math.sin((i / n) * 2 * Math.PI);
    return pts.map(([x, y]) => [cx + x, cy + y * s, cz + y * c]);
  });

/** Integral elíptica completa generalizada (algoritmo de Bulirsch). */
function cel(kc, p, c, s) {
  let k = Math.abs(kc) || 1e-9,
    pp = Math.sqrt(p),
    cc = c,
    ss = s / pp,
    em = 1,
    f = cc;
  cc += ss / pp;
  let g = k / pp;
  ss = 2 * (ss + f * g);
  pp += g;
  g = em;
  em += k;
  let kk = k;
  for (let i = 0; i < 20 && Math.abs(g - k) > g * 1e-5; i++) {
    k = 2 * Math.sqrt(kk);
    kk = k * em;
    f = cc;
    cc += ss / pp;
    g = kk / pp;
    ss = 2 * (ss + f * g);
    pp += g;
    g = em;
    em += k;
  }
  return ((Math.PI / 2) * (ss + cc * em)) / (em * (em + pp));
}
/**
 * Campo de um solenoide de raio a e meio comprimento b, eixo X (Derby e Olbert, 2010).
 * Um ímã cilíndrico com magnetização uniforme tem exatamente o mesmo campo B, por dentro e por fora.
 */
const campoSolenoide = (a, b) => (x, r) => {
  const p = Math.abs(Math.abs(r) - a) < 1e-4 ? a - 1e-4 : Math.abs(r),
    g = (a - p) / (a + p);
  let bx = 0,
    br = 0;
  for (const s of [1, -1]) {
    const z = x + s * b,
      q = Math.hypot(z, p + a),
      kc = Math.hypot(z, a - p) / q;
    br += (s * a * cel(kc, 1, 1, -1)) / q;
    bx += (s * z * cel(kc, g * g, 1, g)) / q;
  }
  return [(bx * a) / (a + p), br * Math.sign(r || 1)];
};
/** Linhas fechadas de B: partem do meio do corpo com fluxo igual entre elas e são espelhadas em x = 0. */
function lacos(a, b, n, [lx, ly]) {
  const campo = campoSolenoide(a, b);
  return faixa(n, (i) => {
    const r0 = a * Math.sqrt((i + 0.5) / n),
      fora = (x, y) => (x < 0 && y > a) || (x / lx) ** 2 + (y / ly) ** 2 > 1,
      meia = seguir(campo, 0, r0, 1, fora);
    const fim = meia.at(-1);
    if (fim[0] < 0) fim[0] = 0;
    return [
      ...meia
        .slice(1)
        .reverse()
        .map(([x, y]) => [-x, y]),
      ...meia,
    ];
  });
}
/** Ímã em barra ao longo de X: norte vermelho no lado +X, ou invertido. */
function barra(k, to, meio, espessura, { invertido = false, opacity = 1 } = {}) {
  for (const s of [-1, 1]) {
    const n = s > 0 !== invertido;
    k.box(meio, espessura, espessura, n ? COR.norte : COR.sul, { to, at: [(s * meio) / 2, 0, 0], round: 0.8, opacity });
    k.label(n ? 'N' : 'S', [s * meio * 0.62, -espessura / 2, 0], { to, plate: false, color: '#ffffff', size: 12 });
  }
}
function bussola(k, [x, y, z], r, angulo) {
  k.cylinder(r, 2.4, palette.dark, { at: [x, y, z + 1.2] });
  k.cylinder(r * 0.86, 0.6, palette.white, { at: [x, y, z + 2.6] });
  const g = k.group([x, y, z + 3.8]);
  g.rotation.z = angulo;
  for (const s of [1, -1])
    k.prism(
      [
        [0, -r * 0.22],
        [s * r * 0.8, 0],
        [0, r * 0.22],
      ],
      1,
      s > 0 ? COR.norte : COR.sul,
      { to: g, double: true },
    );
}

// ---------------------------------------------------------------- Eletricidade

const cargas = {
  id: 'cam-cargas',
  name: 'Cargas e linhas de campo',
  words: 'carga elétrica pontual dipolo coulomb campo elétrico eletrostática força',
  icon: 'M7 12m-3 0a3 3 0 1 0 6 0a3 3 0 1 0 -6 0M17 12m-3 0a3 3 0 1 0 6 0a3 3 0 1 0 -6 0M5.8 12h2.4M7 10.8v2.4M15.8 12h2.4M8 8c2-3 6-3 8 0M8 16c2 3 6 3 8 0',
  params: [
    { key: 'q1', label: 'Carga da esquerda', unit: 'nC', min: -4, max: 4, step: 1, value: 2 },
    { key: 'q2', label: 'Carga da direita', unit: 'nC', min: -4, max: 4, step: 1, value: -2 },
    { key: 'd', label: 'Distância', unit: 'cm', min: 4, max: 12, step: 0.5, value: 8 },
    {
      key: 'ver',
      label: 'Linhas',
      options: [
        ['espaco', 'No espaço'],
        ['plano', 'Só no plano'],
      ],
      value: 'espaco',
    },
    { key: 'forcas', label: 'Mostrar forças', value: false, when: ({ q1, q2 }) => q1 * q2 !== 0 },
  ],
  readings({ q1, q2, d }) {
    const m = d / 100,
      f = (K_E * q1 * q2 * 1e-18) / m ** 2,
      e = (K_E * (q1 - q2) * 1e-9) / (m / 2) ** 2;
    return [
      ['Força elétrica', f ? `${num(Math.abs(f) * 1e6)} µN, ${f > 0 ? 'repulsão' : 'atração'}` : 'nenhuma'],
      ['Campo no ponto médio', e ? `${num(Math.abs(e) / 1000)} kN/C, para a ${e > 0 ? 'direita' : 'esquerda'}` : '0'],
      ['Potencial no ponto médio', num((K_E * (q1 + q2) * 1e-9) / (m / 2)) + ' V'],
    ];
  },
  model:
    'E = k q/r² somado para as duas cargas, no vácuo. As linhas são integradas do campo e a quantidade delas é proporcional à carga.',
  build(k, { q1, q2, d, ver, forcas }) {
    const cz = 72,
      h = (d / 2) * 7.5,
      raio = 8.5,
      limite = 70;
    const lista = [
      { x: -h, q: q1 },
      { x: h, q: q2 },
    ];
    const campo = (x, y) => {
      let u = 0,
        w = 0;
      for (const { x: x0, q } of lista) {
        const r3 = Math.hypot(x - x0, y) ** 3 || 1e-9;
        u += (q * (x - x0)) / r3;
        w += (q * y) / r3;
      }
      return [u, w];
    };
    const chegou = (x, y) => lista.find((c) => c.q && Math.hypot(x - c.x, y) < raio - 1);
    const linhas = [],
      plano = ver === 'plano';
    for (const { x, q } of lista) {
      const n = Math.round(Math.abs(q) * 2);
      for (let i = 0; i < n; i++) {
        // Ângulos de fluxo igual: o número de linhas fica proporcional à carga.
        const c = 1 - (2 * i + 1) / n,
          pts = seguir(
            campo,
            x + raio * c,
            raio * Math.sqrt(1 - c * c),
            Math.sign(q),
            (px, py) => Math.hypot(px, py) > limite || chegou(px, py),
          );
        const fim = chegou(...pts.at(-1));
        // A linha que vem da outra carga já foi traçada a partir da positiva.
        if (q < 0) {
          if (fim) continue;
          pts.reverse();
        }
        linhas.push(...girar(pts, plano ? 2 : 6, [0, 0, cz]));
      }
    }
    fios(k, linhas, COR.E, { r: plano ? 1.1 : 0.95, lados: 6, pontas: [0.5], ponta: plano ? 9 : 8 });
    for (const { x, q } of lista) {
      if (q) {
        k.sphere(raio, q > 0 ? COR.mais : COR.menos, { at: [x, 0, cz] });
        k.label(sinal(q), [x, 0, cz], { plate: false, color: '#ffffff', size: 19 });
      }
    }
    if (forcas && q1 * q2) {
      const s = Math.sign(q1 * q2) * clamp(14 + 5 * Math.abs(q1 * q2) * (8 / d) ** 2, 14, 46);
      for (const { x } of lista) {
        const l = Math.sign(x),
          p = x + l * Math.sign(s) * raio;
        k.arrow([p, 0, cz], [p + l * s, 0, cz], COR.forca, { r: 2.2 });
      }
    }
  },
};

const DIELETRICOS = {
  ar: ['Ar', 1, palette.glass],
  poliestireno: ['Poliestireno', 2.6, '#7fa7c9'],
  papel: ['Papel', 3.5, '#c99a52'],
  vidro: ['Vidro pyrex', 4.7, '#4fae9b'],
  mica: ['Mica', 5.4, '#a8793f'],
};
function capacitorDe({ A, d, V, material, inserido, fonte }) {
  const c0 = (EPS0 * A * 1e-4) / (d / 1000),
    k = 1 + ((DIELETRICOS[material][1] - 1) * inserido) / 100,
    c = c0 * k,
    // Com a fonte desligada a carga fica presa nas placas e a tensão cai.
    u = material !== 'ar' && fonte === 'solta' ? V / k : V;
  return { c, u, q: c * u, e: u / (d / 1000), w: (c * u * u) / 2 };
}
const capacitor = {
  id: 'cam-capacitor',
  name: 'Capacitor de placas',
  words: 'condensador dielétrico capacitância placas paralelas campo uniforme energia',
  icon: 'M2 12h7M15 12h7M9 4v16M15 4v16M11 8h2M11 12h2M11 16h2',
  params: [
    { key: 'A', label: 'Área das placas', unit: 'cm²', min: 50, max: 400, step: 10, value: 250 },
    { key: 'd', label: 'Distância entre placas', unit: 'mm', min: 2, max: 10, step: 0.5, value: 6 },
    { key: 'V', label: 'Tensão da fonte', unit: 'V', min: 0, max: 1000, step: 20, value: 400 },
    {
      key: 'material',
      label: 'Dielétrico',
      options: Object.entries(DIELETRICOS).map(([id, [nome]]) => [id, nome]),
      value: 'ar',
    },
    {
      key: 'inserido',
      label: 'Dielétrico inserido',
      unit: '%',
      min: 0,
      max: 100,
      step: 5,
      value: 100,
      when: ({ material }) => material !== 'ar',
    },
    {
      key: 'fonte',
      label: 'Fonte',
      options: [
        ['ligada', 'Ligada'],
        ['solta', 'Desligada depois de carregar'],
      ],
      value: 'ligada',
      when: ({ material }) => material !== 'ar',
    },
  ],
  readings(v) {
    const { c, u, q, e, w } = capacitorDe(v);
    return [
      ['Capacitância', num(c * 1e12) + ' pF'],
      ['Tensão nas placas', num(u) + ' V'],
      ['Carga', num(q * 1e9) + ' nC'],
      ['Campo entre as placas', num(e / 1000) + ' kV/m'],
      ['Energia', num(w * 1e6) + ' µJ'],
    ];
  },
  model:
    'C = κε₀A/d, Q = CV e E = V/d, sem o efeito de borda. A distância entre as placas está ampliada e a quantidade de cargas é ilustrativa.',
  build(k, v) {
    const { material, inserido, fonte } = v,
      { u, q, e } = capacitorDe(v);
    const lado = Math.sqrt(v.A) * 5,
      g = v.d * 7,
      cz = 36 + lado / 2,
      solta = material !== 'ar' && fonte === 'solta';
    k.box(210, 96, 8, palette.dark, { at: [0, 0, 4] });
    for (const s of [-1, 1]) {
      const x = s * (g / 2 + 1.8);
      k.box(3.6, lado, lado, palette.steel, { at: [x, 0, cz], look: 'metal', round: 1 });
      k.cylinder(3, 30, palette.white, { at: [x + s * 3, 0, 8 + 15] });
      k.cylinder(5, 4, palette.black, { at: [x + s * 3, 0, 10] });
      k.cylinder(3, 8, s < 0 ? COR.mais : COR.menos, { at: [x + s * 5, 0, cz], axis: 'x' });
      const borne = [s * 24, -36, 18];
      k.tube(
        [[x + s * 8, 0, cz], [s * 78, 0, cz - 8], [s * 92, -10, 30], [s * 84, -32, 11], [s * 52, -36, 11], borne],
        1.3,
        s < 0 ? COR.mais : COR.menos,
      );
    }
    k.box(50, 22, 22, palette.black, { at: [0, -36, 19] });
    k.panel(
      40,
      13,
      (ctx, w, h) => {
        ctx.fillStyle = solta ? '#f6b73c' : '#7ef0b2';
        ctx.font = `700 ${h * 0.6}px system-ui, sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(solta ? 'desligada' : num(v.V) + ' V', w / 2, h * 0.54);
      },
      { at: [0, -47.3, 20], background: '#0c1a24', density: 6 },
    );
    if (material !== 'ar') {
      const [, , cor] = DIELETRICOS[material],
        sobe = (1 - inserido / 100) * (lado + 4);
      k.box(g - 1, lado * 0.98, lado * 0.98, cor, { at: [0, 0, cz + sobe], opacity: 0.38, round: 1 });
      // Moléculas polarizadas: o lado negativo aponta para a placa positiva.
      if (u > 0 && inserido > 0) {
        const alvo = [];
        for (const y of [-0.42, 0, 0.42])
          for (const z of [-0.375, -0.125, 0.125, 0.375]) {
            const h = cz + sobe + z * lado;
            if (h < cz + lado / 2 - 3) alvo.push([y * lado, h]);
          }
        const r = Math.min(2.4, g * 0.09);
        for (const [s, cor] of [
          [-1, COR.menos],
          [1, COR.mais],
        ])
          if (alvo.length)
            k.dots(
              alvo.map(([y, z]) => [s * r * 0.95, y, z]),
              r,
              cor,
            );
      }
    }
    if (u <= 0) return;
    const n = clamp(Math.round(3 + 5 * Math.sqrt((q * 1e9) / 900)), 3, 8),
      malha = faixa(n * n, (i) => [((i % n) + 0.5) / n - 0.5, (Math.floor(i / n) + 0.5) / n - 0.5]);
    for (const s of [-1, 1])
      k.dots(
        malha.map(([y, z]) => [(s * g) / 2, y * lado, cz + z * lado]),
        1.9,
        s < 0 ? COR.mais : COR.menos,
      );
    // Campo de duas faixas carregadas: uniforme no centro e curvo na borda.
    const a = lado / 2,
      placa = (x, z) => [
        Math.atan2(2 * a * x, x * x + z * z - a * a),
        0.5 * Math.log(((z + a) ** 2 + x * x) / ((z - a) ** 2 + x * x)),
      ];
    const campo = (x, z) => {
      const [p, r] = placa(x + g / 2, z),
        [s, w] = placa(x - g / 2, z);
      return [p - s, r - w];
    };
    const m = clamp(Math.round(2 + (3 * e) / 2e5), 2, 5),
      linhas = [],
      passo = Math.max(1.2, g / 14);
    const zs = [...faixa(m, (i) => ((i + 0.5) / m - 0.5) * lado * 0.9), a * 0.995, -a * 0.995];
    for (const z0 of zs) {
      const pts = seguir(campo, -g / 2 + 0.2, z0, 1, (x) => x > g / 2 - 0.3, passo, 60);
      for (const y of faixa(m, (i) => ((i + 0.5) / m - 0.5) * lado * 0.9))
        linhas.push(pts.map(([x, z]) => [x, y, cz + z]));
    }
    fios(k, linhas, COR.E, { r: 0.7, lados: 5, pontas: [0.55], ponta: Math.min(8, g * 0.35) });
  },
};

const graaff = {
  id: 'cam-graaff',
  name: 'Gerador de Van de Graaff',
  words: 'van de graaff eletrostática faísca descarga cúpula alta tensão cabelo',
  icon: 'M12 8m-5 0a5 5 0 1 0 10 0a5 5 0 1 0 -10 0M10.5 13v6M13.5 13v6M6 19h12v3H6zM19 5l2 2l-2 1l2 2',
  size: 80,
  still: 1.2,
  params: [
    { key: 'R', label: 'Raio da cúpula', unit: 'cm', min: 10, max: 25, step: 1, value: 16 },
    { key: 'i', label: 'Corrente da correia', unit: 'µA', min: 1, max: 10, step: 0.5, value: 4 },
    {
      key: 'perto',
      label: 'Na cúpula',
      options: [
        ['esfera', 'Esfera aterrada (faíscas)'],
        ['fitas', 'Fitas de papel'],
      ],
      value: 'esfera',
    },
  ],
  readings({ R, i }) {
    const V = (3e6 * R) / 100,
      q = (V * R) / 100 / K_E;
    return [
      ['Tensão máxima', num(V / 1000) + ' kV'],
      ['Carga máxima', num(q * 1e6) + ' µC'],
      ['Tempo para carregar', num(q / (i * 1e-6)) + ' s'],
      ['Energia na descarga', num((q * V) / 2) + ' J'],
    ];
  },
  model:
    'Esfera isolada: V = kQ/R. A carga cresce até o campo na superfície chegar a 3 MV/m, a rigidez do ar seco. A animação não mostra menos de 1,5 s por descarga.',
  build(k, { R, i, perto }) {
    const r = R * 2,
      cz = 142,
      q = (3e6 * (R / 100) ** 2) / K_E,
      periodo = Math.max(1.5, q / (i * 1e-6)),
      topo = cz - r * 0.2;
    k.box(92, 62, 26, palette.dark, { at: [0, 0, 13] });
    k.box(80, 52, 3, palette.steel, { at: [0, 0, 27.5], look: 'metal' });
    k.cylinder(5, 4, palette.red, { at: [-28, -32, 14], axis: 'y' });
    k.cylinder(6, 5, palette.steel, { at: [26, -33, 14], axis: 'y', look: 'metal' });
    k.cylinder(16, 5, palette.black, { at: [0, 0, 31] });
    // Cúpula aberta embaixo, por onde a coluna entra.
    k.lathe(
      faixa(30, (j) => {
        const a = rad(-66) + (rad(156) * j) / 29;
        return [r * Math.cos(a), cz + r * Math.sin(a)];
      }),
      palette.steel,
      { look: 'metal' },
    );
    const boca = r * Math.cos(rad(-66));
    k.torus(boca, 2, palette.steel, { look: 'metal', at: [0, 0, cz + r * Math.sin(rad(-66))] });
    const coluna = Math.min(12, boca - 2);
    k.cylinder(coluna, topo - 33, palette.glass, { at: [0, 0, (topo + 33) / 2], open: true, opacity: 0.35 });
    const rolo = coluna * 0.5;
    for (const z of [40, topo - 4])
      k.cylinder(rolo, coluna, palette.brass, { at: [0, 0, z], axis: 'y', look: 'metal' });
    for (const s of [-1, 1])
      k.box(0.9, coluna * 0.9, topo - 44, palette.wood, { at: [s * (rolo + 0.5), 0, (topo + 36) / 2] });
    const n = 9,
      correia = (t) => faixa(n, (j) => [rolo + 2, 0, 42 + (((j + t * (0.4 + i * 0.12)) % n) / n) * (topo - 50)]),
      sobem = k.dots(correia(0), 1.7, COR.mais);
    const aurea = Math.PI * (3 - Math.sqrt(5)),
      cargasDaCupula = faixa(70, (j) => {
        const z = 1 - (1.7 * ((j * 41) % 70) + 0.8) / 70,
          p = Math.sqrt(1 - z * z);
        return [(r + 0.6) * p * Math.cos(j * aurea), (r + 0.6) * p * Math.sin(j * aurea), cz + (r + 0.6) * z];
      }),
      cupula = k.dots(cargasDaCupula, 1.9, COR.mais);
    if (perto === 'fitas') {
      const fitas = faixa(12, (j) => {
        const a = (j / 12) * 2 * Math.PI,
          p = rad(38),
          giro = k.group([0, 0, cz]);
        giro.rotation.z = a;
        const pe = k.group([r * Math.sin(p), 0, r * Math.cos(p)], giro);
        k.box(3.2, 0.5, 34, j % 2 ? palette.pink : palette.purple, { to: pe, at: [0, 0, 17], round: 0.2 });
        return pe;
      });
      return (t) => {
        const c = 1 - Math.exp((-3 * t) / periodo);
        sobem.place(correia(t));
        cupula.place(cargasDaCupula.slice(0, Math.round(70 * c)));
        // Sem carga a fita repousa sobre a cúpula; carregada, aponta para fora.
        for (const [j, pe] of fitas.entries())
          pe.rotation.y = rad(38) + rad(96) * (1 - c) + 0.05 * c * Math.sin(t * 5 + j * 2);
      };
    }
    const ex = r + 34;
    k.sphere(9, palette.brass, { at: [ex, 0, cz], look: 'metal' });
    k.rod([ex, 0, 6], [ex, 0, cz - 8], 2.4, palette.steel, { look: 'metal' });
    k.cylinder(20, 6, palette.dark, { at: [ex, 0, 3] });
    k.tube(
      [
        [ex - 16, 0, 5],
        [ex - 22, 0, 2],
        [48, 0, 2],
        [44, 0, 8],
      ],
      1.2,
      palette.green,
    );
    const raio = (f) =>
        faixa(9, (j) => {
          const s = j === 0 || j === 8 ? 0 : 1,
            a = Math.sin(j * 91.7 + f * 37.3) * 5 * s,
            b = Math.sin(j * 47.1 + f * 71.9) * 5 * s;
          return [r + (j / 8) * 25, a, cz + b];
        }),
      faisca = faixa(3, () => k.rod([0, 0, 0], [0, 0, 1], 0.9, palette.purple, { look: 'glow' })),
      trechos = faixa(5, () => k.rod([0, 0, 0], [0, 0, 1], 0.9, palette.purple, { look: 'glow' }));
    const partes = [...faisca, ...trechos],
      clarao = k.sphere(5, '#b9a6ff', { at: [r + 25, 0, cz], look: 'glow', opacity: 0.6 });
    return (t) => {
      const fase = t % periodo,
        solta = t > periodo && fase < 0.22,
        c = solta ? 1 - fase / 0.22 : fase / periodo;
      sobem.place(correia(t));
      cupula.place(cargasDaCupula.slice(0, Math.round(70 * c)));
      const p = raio(Math.floor(t * 24));
      partes.forEach((h, j) => {
        h.visible = solta;
        h.place(p[j], p[j + 1]);
      });
      clarao.visible = solta;
    };
  },
};

// ---------------------------------------------------------------- Magnetismo

const ima = {
  id: 'cam-ima',
  name: 'Ímã em barra',
  words: 'magneto polo norte sul linhas de campo limalha bússola indução magnética',
  icon: 'M7 10h10v4H7zM12 10v4M7 10C3 3 21 3 17 10M7 14c-4 7 14 7 10 0',
  params: [
    { key: 'Br', label: 'Magnetização (remanência)', unit: 'T', min: 0.2, max: 1.4, step: 0.1, value: 1 },
    { key: 'L', label: 'Comprimento', unit: 'cm', min: 4, max: 12, step: 0.5, value: 8 },
    {
      key: 'ver',
      label: 'Mostrar',
      options: [
        ['linhas', 'Linhas de campo'],
        ['limalha', 'Limalha de ferro'],
        ['bussolas', 'Bússolas'],
      ],
      value: 'linhas',
    },
    { key: 'dentro', label: 'Ver o campo dentro do ímã', value: false, when: ({ ver }) => ver === 'linhas' },
  ],
  readings({ Br, L }) {
    // Cilindro de 2 cm de diâmetro com magnetização uniforme, no eixo.
    const B = (x) => (Br / 2) * ((L + x) / Math.hypot(1, L + x) - x / Math.hypot(1, x));
    return [
      ['Campo na face do polo', num(B(0) * 1000) + ' mT'],
      ['A 2 cm do polo', num(B(2) * 1000) + ' mT'],
      ['A 10 cm do polo', num(B(10) * 1000) + ' mT'],
    ];
  },
  model:
    'Magnetização uniforme, com o campo de um cilindro de 2 cm de diâmetro. Por fora, B vai do norte para o sul; por dentro, do sul para o norte.',
  build(k, { Br, L, ver, dentro }) {
    const e = 8,
      a = e,
      b = (L * e) / 2;
    if (ver === 'linhas') {
      const cz = 84,
        g = k.group([0, 0, cz]);
      barra(k, g, b, 2 * a * 0.9, dentro ? { opacity: 0.35 } : {});
      const n = clamp(Math.round(3 + 2.5 * Br), 3, 6),
        linhas = lacos(a, b, n, [108, 80]);
      fios(
        k,
        linhas.flatMap((l) => girar(l, 6, [0, 0, cz])),
        COR.B,
        { r: 0.85, lados: 6, pontas: dentro ? [0.1, 0.5, 0.9] : [0.1, 0.9], ponta: 8 },
      );
      return;
    }
    const campo = campoSolenoide(a, b),
      g = k.group([0, 0, 11]);
    k.box(210, 150, 3, ver === 'limalha' ? palette.white : palette.dark, {
      at: [0, 0, ver === 'limalha' ? 21.5 : 1.5],
    });
    if (ver === 'limalha') {
      barra(k, g, b, 2 * a * 0.9);
      for (const x of [-100, 100]) k.box(6, 146, 20, palette.wood, { at: [x, 0, 10] });
      k.box(2 * b, 15, 0.4, palette.light, { at: [0, 0, 23.1], opacity: 0.7, round: 0.1 });
      const graos = [];
      // Grade deslocada por uma sequência fixa, para o desenho não tremer entre quadros.
      for (let i = 0; i < 1500; i++) {
        const x = (((i * 0.7548777) % 1) - 0.5) * 200,
          y = (((i * 0.5698403) % 1) - 0.5) * 140,
          [u, w] = campo(x, y),
          m = Math.hypot(u, w),
          // Longe do ímã o campo não alinha todos os grãos.
          s = clamp(2.2 + 1.4 * Math.log10(m * Br * 40 + 0.2), 0.7, 4);
        graos.push([
          [x - (s * u) / m, y - (s * w) / m, 23.6],
          [x + (s * u) / m, y + (s * w) / m, 23.6],
        ]);
      }
      fios(k, graos, palette.black, { r: 0.42, lados: 3, look: 'flat' });
      return;
    }
    barra(k, g, b, 2 * a * 0.9);
    for (let i = -3; i <= 3; i++)
      for (let j = -2; j <= 2; j++) {
        const x = i * 29,
          y = j * 29;
        if (Math.abs(x) < b + 12 && Math.abs(y) < 22) continue;
        const [u, w] = campo(x, y);
        bussola(k, [x, y, 3], 11, Math.atan2(w, u));
      }
  },
};

const fio = {
  id: 'cam-fio',
  name: 'Campo de um fio reto',
  words: 'corrente oersted regra da mão direita campo magnético ampère bússola',
  icon: 'M12 2v20M12 2l-2 3M12 2l2 3M12 13m-5 0a5 2 0 1 0 10 0a5 2 0 1 0 -10 0M12 13m-10 0a10 4.5 0 1 0 20 0a10 4.5 0 1 0 -20 0',
  params: [
    { key: 'I', label: 'Corrente', unit: 'A', min: -20, max: 20, step: 1, value: 10 },
    { key: 'r', label: 'Distância até o fio', unit: 'cm', min: 2, max: 10, step: 0.5, value: 4 },
    { key: 'agulhas', label: 'Bússolas', value: true },
  ],
  readings: ({ I, r }) => [
    ['Campo em r', num((MU0 * Math.abs(I) * 1e6) / (2 * Math.PI * (r / 100))) + ' µT'],
    ['Sentido visto de cima', I > 0 ? 'anti-horário' : I < 0 ? 'horário' : 'sem campo'],
    ['Comparado ao da Terra', num((2e-7 * Math.abs(I)) / (r / 100) / 5e-5) + ' vezes'],
  ],
  model:
    'B = μ₀I/(2πr), fio reto e longo, sem o campo da Terra (cerca de 50 μT). Com o polegar no sentido da corrente, os dedos da mão direita dão o sentido de B.',
  build(k, { I, r, agulhas }) {
    const z0 = 48,
      alto = 158,
      s = Math.sign(I);
    k.box(180, 150, 2.4, palette.glass, { at: [0, 0, z0], opacity: 0.45 });
    for (const x of [-84, 84])
      for (const y of [-69, 69]) k.cylinder(2.6, z0, palette.steel, { at: [x, y, z0 / 2], look: 'metal' });
    k.cylinder(15, 6, palette.dark, { at: [0, 0, 3] });
    k.cylinder(2.4, alto, palette.copper, { at: [0, 0, alto / 2], look: 'metal' });
    const volta = (R, z) =>
      faixa(65, (i) => [R * Math.cos((s * i * Math.PI) / 32), R * Math.sin((s * i * Math.PI) / 32), z]);
    if (s) {
      // Raios em progressão geométrica: a densidade de linhas cai com 1/r, como o campo.
      const linhas = [12, 18.5, 28.5, 44, 68].map((R) => volta(R, z0 + 2.4));
      fios(k, linhas, COR.B, { r: 0.9, pontas: [0.12, 0.62], ponta: 9 });
      fios(
        k,
        [96, 134].flatMap((z) => [12, 18.5, 28.5].map((R) => volta(R, z))),
        COR.B,
        { r: 0.7, pontas: [0.78], ponta: 8, opacity: 0.55 },
      );
      const x = 13;
      k.arrow([x - 25, 0, s > 0 ? 106 : 134], [x - 25, 0, s > 0 ? 134 : 106], COR.corrente, { r: 2.2 });
      k.label('I', [x - 34, 0, 122], { size: 13 });
    }
    if (agulhas)
      for (let i = 0; i < 8; i++) {
        const a = ((i + 0.5) * Math.PI) / 4;
        bussola(k, [56 * Math.cos(a), 56 * Math.sin(a), z0 + 1.2], 8.5, s ? a + (s * Math.PI) / 2 : Math.PI / 2);
      }
    const y = -r * 8,
      B = (2e-7 * I) / (r / 100),
      zp = z0 + 9;
    fios(k, tracos([0, -3, zp], [0, y, zp], 3, 3), palette.dark, { r: 0.6, look: 'matte' });
    k.sphere(2.8, palette.dark, { at: [0, y, zp] });
    k.arrow([0, y, zp], [B * 4e5, y, zp], COR.B, { r: 2 });
    if (s) k.label('B', [s * Math.max(16, Math.abs(B) * 4e5 + 9), y, zp], { color: COR.B, size: 12 });
    const n = 8,
      eixo = (t) => faixa(n, (i) => [0, 0, 6 + ((((i + t * I * 0.12) % n) + n) % n) * ((alto - 10) / n)]),
      cargasNoFio = k.dots(eixo(0), 3.4, COR.corrente, { look: 'glow' });
    if (s) return (t) => cargasNoFio.place(eixo(t));
    cargasNoFio.visible = false;
  },
};

const solenoideDe = ({ N, I, L, nucleo }) => {
  const R = 0.04,
    l = L / 100,
    ar = (MU0 * N * I) / Math.hypot(l, 2 * R),
    // Fator desmagnetizante de um elipsoide com a proporção do núcleo.
    m = l / (2 * 0.028),
    q = Math.sqrt(m * m - 1),
    nd = ((m / q) * Math.log(m + q) - 1) / (m * m - 1),
    ganho = nucleo === 'ferro' ? 1000 / (1 + nd * 999) : 1;
  return { B: ar * ganho, ganho, n: N / l };
};
const solenoide = {
  id: 'cam-solenoide',
  name: 'Solenoide',
  words: 'bobina eletroímã espira campo magnético núcleo de ferro ampère',
  icon: 'M2 18V9M22 18V9M4 9a2 5 0 1 1 4 0a2 5 0 1 1 4 0a2 5 0 1 1 4 0a2 5 0 1 1 4 0M2 9h2M20 9h2',
  params: [
    { key: 'N', label: 'Número de espiras', min: 5, max: 30, step: 1, value: 16 },
    { key: 'I', label: 'Corrente', unit: 'A', min: -5, max: 5, step: 0.5, value: 2 },
    { key: 'L', label: 'Comprimento', unit: 'cm', min: 12, max: 30, step: 1, value: 20 },
    {
      key: 'nucleo',
      label: 'Núcleo',
      options: [
        ['ar', 'Ar'],
        ['ferro', 'Ferro'],
      ],
      value: 'ar',
    },
  ],
  readings(v) {
    const { B, ganho, n } = solenoideDe(v);
    return [
      ['Campo no centro', num(Math.abs(B) * 1000) + ' mT'],
      ['Espiras por metro', num(n) + ' /m'],
      ...(v.nucleo === 'ferro' ? [['Ganho do núcleo', num(ganho) + ' vezes']] : []),
      ['Polo norte', v.I > 0 ? 'à direita' : v.I < 0 ? 'à esquerda' : 'nenhum'],
    ];
  },
  model: ({ nucleo }) =>
    nucleo === 'ferro'
      ? 'B = μef·μ₀NI/√(L² + 4R²), com R = 4 cm. μef estima o núcleo curto de ferro com μr = 1000, sem saturação.'
      : 'B = μ₀NI/√(L² + 4R²) no centro, com R = 4 cm. As linhas são as de um solenoide finito com corrente uniforme.',
  build(k, { N, I, L, nucleo }) {
    const R = 20,
      l = L * 5,
      cz = 86,
      s = Math.sign(I),
      passo = l / N,
      grossura = Math.min(2, passo * 0.4);
    k.box(Math.max(130, l + 44), 56, 6, palette.wood, { at: [0, 0, 3] });
    // Com o ângulo crescendo em +X, corrente positiva produz B em +X (mão direita).
    const helice = (f) => {
      const a = f * N * 2 * Math.PI - Math.PI / 2;
      return [-l / 2 + f * l, R * Math.cos(a), cz + R * Math.sin(a)];
    };
    const pontos = faixa(N * 28 + 1, (i) => helice(i / (N * 28)));
    fios(k, [[[-l / 2, 0, 8], [-l / 2, 0, 40], ...pontos, [l / 2, 0, 40], [l / 2, 0, 8]]], palette.copper, {
      r: grossura,
      lados: 8,
      look: 'metal',
    });
    for (const x of [-1, 1]) {
      k.cylinder(4.5, 7, palette.black, { at: [(x * l) / 2, 0, 9] });
      k.cylinder(2.6, 3, palette.brass, { at: [(x * l) / 2, 0, 14], look: 'metal' });
    }
    if (nucleo === 'ferro') k.cylinder(13.5, l + 14, '#5b6675', { at: [0, 0, cz], axis: 'x', look: 'metal' });
    if (!s) return;
    const n = clamp(Math.round(2 + Math.abs(I) * 0.8 + (nucleo === 'ferro' ? 2 : 0)), 2, 8),
      linhas = lacos(R - 1, l / 2, n, [l / 2 + 62, 76]);
    fios(
      k,
      linhas.flatMap((p) => {
        const w = girar(p, 6, [0, 0, cz]);
        return s > 0 ? w : w.map((q) => q.reverse());
      }),
      COR.B,
      { r: 0.85, lados: 6, pontas: nucleo === 'ferro' ? [0.12, 0.88] : [0.12, 0.5, 0.88], ponta: 7 },
    );
    const ponta = l / 2 + (nucleo === 'ferro' ? 18 : 12);
    k.label('N', [s * ponta, 0, cz], { color: COR.norte, size: 14 });
    k.label('S', [-s * ponta, 0, cz], { color: COR.sul, size: 14 });
    const m = Math.min(60, N * 3),
      em = (t) =>
        faixa(m, (i) => {
          const f = (((i + t * I * 0.5) % m) + m) % m;
          return helice(f / m);
        }),
      corre = k.dots(em(0), grossura + 1.1, COR.corrente, { look: 'glow' });
    return (t) => corre.place(em(t));
  },
};

const PARTICULAS = {
  proton: ['Próton', 1.673e-27, 1],
  eletron: ['Elétron', 9.109e-31, -1],
  alfa: ['Partícula alfa', 6.645e-27, 2],
};
function orbitaDe({ particula, v, B, ang }) {
  const [, m, z] = PARTICULAS[particula],
    q = Math.abs(z) * QE,
    perp = v * 1e6 * Math.sin(rad(ang)),
    periodo = (2 * Math.PI * m) / (q * B);
  return {
    z,
    r: ang ? (m * perp) / (q * B) : 0,
    periodo,
    passo: ang < 90 ? v * 1e6 * Math.cos(rad(ang)) * periodo : 0,
    F: q * perp * B,
  };
}
const metros = (x) =>
  x === 0
    ? '0'
    : x < 1e-3
      ? num(x * 1e6) + ' µm'
      : x < 1e-2
        ? num(x * 1e3) + ' mm'
        : x < 1
          ? num(x * 100) + ' cm'
          : num(x) + ' m';
const lorentz = {
  id: 'cam-lorentz',
  name: 'Partícula em campo magnético',
  words: 'força de lorentz hélice cíclotron carga próton elétron helmholtz movimento circular',
  icon: 'M4 5a8 2.5 0 1 0 16 0a8 2.5 0 1 0 -16 0M12 9c6 0 6 3 0 3s-6 3 0 3s6 3 0 3M12 18m-2 2a2 2 0 1 0 4 0a2 2 0 1 0 -4 0',
  still: 1.4,
  params: [
    {
      key: 'particula',
      label: 'Partícula',
      options: Object.entries(PARTICULAS).map(([id, [nome]]) => [id, nome]),
      value: 'proton',
    },
    { key: 'v', label: 'Velocidade', unit: '10⁶ m/s', min: 1, max: 4, step: 0.1, value: 2.4 },
    { key: 'B', label: 'Campo magnético', unit: 'T', min: 0.3, max: 1, step: 0.05, value: 0.5 },
    { key: 'ang', label: 'Ângulo entre v e B', unit: '°', min: 0, max: 90, step: 1, value: 80 },
  ],
  readings(p) {
    const { r, periodo, passo, F } = orbitaDe(p);
    return [
      ['Raio', metros(r)],
      ['Período', num(periodo * 1e9) + ' ns'],
      ['Passo da hélice', metros(passo)],
      ['Força magnética', num(F) + ' N'],
    ];
  },
  model:
    'F = q v × B, r = mv⊥/(|q|B) e T = 2πm/(|q|B), sem relatividade nem outras forças. Cada partícula é desenhada em sua própria escala de comprimento.',
  build(k, p) {
    const { z } = orbitaDe(p),
      R = 112,
      base = 10,
      alto = 96,
      raio = 27 * (p.v / 2) * (0.5 / p.B) * Math.sin(rad(p.ang)),
      passo = 27 * (p.v / 2) * (0.5 / p.B) * Math.cos(rad(p.ang)) * 2 * Math.PI,
      plano = passo < 0.5;
    for (const h of [base - 3, base + alto]) {
      k.torus(R, 4.5, palette.copper, { at: [0, 0, h], look: 'metal' });
      k.torus(R, 2.4, palette.dark, { at: [0, 0, h + 4.2] });
    }
    for (const a of [45, 135, 225, 315])
      k.cylinder(2.4, alto, palette.steel, {
        at: [R * Math.cos(rad(a)), R * Math.sin(rad(a)), base + alto / 2],
        look: 'metal',
      });
    const campo = [];
    for (const a of [0, 60, 120, 180, 240, 300])
      campo.push([
        [100 * Math.cos(rad(a)), 100 * Math.sin(rad(a)), base],
        [100 * Math.cos(rad(a)), 100 * Math.sin(rad(a)), base + alto + 8],
      ]);
    fios(k, campo, COR.B, { r: 0.8, pontas: [0.5, 0.97], ponta: 9 });
    k.label('B', [100, 0, base + alto + 18], { color: COR.B, size: 13 });
    // Com B para cima, dv/dt = (q/m) v × B faz a carga positiva girar no sentido horário, vista de cima.
    const giro = -Math.sign(z),
      voltas = plano ? 1 : alto / passo,
      ponto = (f) => {
        const a = giro * f * voltas * 2 * Math.PI - Math.PI / 2;
        return [raio * Math.cos(a), raio * Math.sin(a), plano ? base + alto / 2 : base + f * alto];
      };
    const n = clamp(Math.round(voltas * 40), 24, 900),
      rastro = faixa(n + 1, (i) => ponto(i / n));
    fios(k, rastro.length ? [rastro] : [], palette.steel, { r: 0.8, look: 'matte' });
    const cor = z > 0 ? COR.mais : COR.menos,
      carga = k.sphere(6, cor),
      marca = k.label(z > 0 ? '+' : '−', [0, 0, 0], { plate: false, color: '#ffffff', size: 13 }),
      vel = k.arrow([0, 0, 0], [0, 0, 1], COR.v, { r: 1.7 }),
      forca = k.arrow([0, 0, 0], [0, 0, 1], COR.forca, { r: 1.7 });
    // A frequência de giro depende só de q, m e B; o desenho usa 0,5 volta por segundo em 0,5 T.
    const porSegundo = p.B / voltas,
      tam = 14 + 7 * p.v;
    return (t) => {
      const f = (t * porSegundo) % 1,
        at = ponto(f),
        a = giro * f * voltas * 2 * Math.PI - Math.PI / 2,
        w = Math.sin(rad(p.ang)) * giro;
      carga.position.set(...at);
      marca.position.set(...at);
      vel.place(at, [at[0] - tam * w * Math.sin(a), at[1] + tam * w * Math.cos(a), at[2] + tam * Math.cos(rad(p.ang))]);
      const c = 13 * p.v * p.B * Math.abs(w) * 1.6;
      forca.place(at, [at[0] - c * Math.cos(a), at[1] - c * Math.sin(a), at[2]]);
    };
  },
};

/** Fluxo e fem de um ímã de meio comprimento 4,3 cm que entra em uma bobina de raio 4 cm. */
const inducaoDe = ({ N, f, polo, mov }) => {
  const meio = 0.043,
    raio = 0.041,
    fluxo0 = 1.1 * 3.2e-4 * (polo === 'norte' ? 1 : -1),
    g = (x) => x / Math.hypot(x, raio),
    w = mov === 'parado' ? 0 : 2 * Math.PI * f,
    // Centro do ímã em relação ao centro da bobina, em metros.
    x = (t) => -0.083 + 0.066 * Math.cos(w * t + Math.PI),
    fluxo = (t) => (fluxo0 / 2) * (g(x(t) + meio) - g(x(t) - meio)),
    fem = (t) => (-N * (fluxo(t + 1e-4) - fluxo(t - 1e-4))) / 2e-4;
  const pico = w ? Math.max(...faixa(240, (i) => Math.abs(fem(i / 240 / f)))) : 0;
  return { x, fluxo, fem, pico };
};
const inducao = {
  id: 'cam-inducao',
  name: 'Indução de Faraday',
  words: 'lei de lenz fem induzida bobina ímã galvanômetro fluxo magnético gerador',
  icon: 'M2 10h8v4H2zM6 10v4M13 6a2 6 0 1 0 4 0a2 6 0 1 0 -4 0M13 6v12M17 6a2 6 0 1 1 4 0v12M17 18a2 3 0 0 0 4 0',
  still: 0.5,
  params: [
    { key: 'N', label: 'Espiras da bobina', min: 50, max: 400, step: 10, value: 200 },
    {
      key: 'mov',
      label: 'Ímã',
      options: [
        ['move', 'Em vaivém'],
        ['parado', 'Parado'],
      ],
      value: 'move',
    },
    {
      key: 'f',
      label: 'Idas e voltas por segundo',
      unit: 'Hz',
      min: 0.2,
      max: 1.2,
      step: 0.05,
      value: 0.5,
      when: ({ mov }) => mov === 'move',
    },
    {
      key: 'polo',
      label: 'Polo voltado para a bobina',
      options: [
        ['norte', 'Norte'],
        ['sul', 'Sul'],
      ],
      value: 'norte',
    },
  ],
  readings(v) {
    const { pico, fluxo } = inducaoDe(v),
      maior = v.mov === 'parado' ? Math.abs(fluxo(0)) : Math.abs(fluxo(0.5 / v.f));
    return [
      [v.mov === 'parado' ? 'Fluxo por espira' : 'Fluxo máximo por espira', num(maior * 1e3) + ' mWb'],
      ['Fem máxima', num(pico * 1000) + ' mV'],
      ['Corrente máxima', num((pico / 100) * 1000) + ' mA'],
    ];
  },
  model: 'ε = −N ΔΦ/Δt. Ímã de 1,1 T com polos pontuais, bobina de raio 4,1 cm e circuito de 100 Ω, sem autoindução.',
  build(k, v) {
    const { x, fem } = inducaoDe(v),
      e = 650,
      xc = 22,
      cz = 48,
      R = 27;
    k.box(290, 76, 6, palette.dark, { at: [0, 0, 3] });
    k.box(150, 10, 4, palette.steel, { at: [-68, 0, 8], look: 'metal' });
    // Bobina com suporte e fios até o galvanômetro.
    for (const s of [-1, 1]) {
      k.torus(R, 3.4, palette.wood, { at: [xc + s * 14, 0, cz], axis: 'x' });
      k.box(5, 34, 18, palette.wood, { at: [xc + s * 14, 0, 14] });
    }
    const voltas = clamp(Math.round(v.N / 20), 4, 16);
    fios(
      k,
      [
        faixa(voltas * 36 + 1, (i) => {
          const a = (i / 36) * 2 * Math.PI - Math.PI / 2;
          return [xc - 11 + (22 * i) / (voltas * 36), R * Math.cos(a), cz + R * Math.sin(a)];
        }),
      ],
      palette.copper,
      { r: Math.min(1.5, 10 / voltas), lados: 7, look: 'metal' },
    );
    for (const [x0, y, cor] of [
      [xc - 11, 10, palette.red],
      [xc + 11, -10, palette.black],
    ])
      k.tube(
        [
          [x0, 0, cz - R - 1],
          [x0, y, 11],
          [xc + 34, y * 1.6, 8],
          [84, y, 8],
          [92, y, 12],
        ],
        1.1,
        cor,
      );
    // Galvanômetro com zero no centro.
    k.box(62, 34, 54, palette.light, { at: [110, 0, 33], round: 3 });
    k.panel(
      52,
      40,
      (ctx, w, h) => {
        const s = w / 52;
        ctx.strokeStyle = ctx.fillStyle = '#273548';
        ctx.lineWidth = s * 0.7;
        ctx.beginPath();
        ctx.arc(w / 2, h - 5 * s, 28 * s, rad(-155), rad(-25));
        ctx.stroke();
        for (let i = -6; i <= 6; i++) {
          const a = rad(-90 + i * 10),
            r0 = (i % 3 ? 26 : 24) * s;
          ctx.beginPath();
          ctx.moveTo(w / 2 + r0 * Math.cos(a), h - 5 * s + r0 * Math.sin(a));
          ctx.lineTo(w / 2 + 28 * s * Math.cos(a), h - 5 * s + 28 * s * Math.sin(a));
          ctx.stroke();
        }
        ctx.font = `700 ${5 * s}px system-ui, sans-serif`;
        ctx.textAlign = 'center';
        ctx.fillText('0', w / 2, 13 * s + 6 * s);
        ctx.fillText('−', w / 2 - 21 * s, 30 * s);
        ctx.fillText('+', w / 2 + 21 * s, 30 * s);
      },
      { at: [110, -17.4, 37] },
    );
    k.cylinder(3.4, 3, palette.dark, { at: [110, -18.5, 22], axis: 'y' });
    const agulha = k.group([110, -19, 22]);
    k.box(1.3, 0.8, 27, palette.red, { to: agulha, at: [0, 0, 13.5], round: 0.2 });
    // Ímã preso a um carrinho no trilho.
    const meio = 28,
      movel = k.group([0, 0, cz]);
    barra(k, movel, meio, 15, { invertido: v.polo === 'sul' });
    k.cylinder(2.2, 18, palette.steel, { to: movel, at: [-meio - 9, 0, 0], axis: 'x', look: 'metal' });
    k.box(7, 9, cz - 7, palette.steel, { to: movel, at: [-meio - 18, 0, -(cz - 13) / 2 + 2], look: 'metal' });
    k.box(24, 18, 6, palette.orange, { to: movel, at: [-meio - 18, 0, 13 - cz] });
    const corrente = k.arrow([0, 0, 0], [0, 0, 1], COR.corrente, { r: 2 }),
      induzido = k.arrow([0, 0, 0], [0, 0, 1], COR.B, { r: 2 });
    const dura = v.mov === 'parado' ? 2 : 1 / v.f;
    const curva = {
      x: [0, dura],
      y: [-300, 300],
      xlabel: 'tempo (s)',
      ylabel: 'fem (mV)',
      series: [{ points: faixa(121, (i) => [(i / 120) * dura, fem((i / 120) * dura) * 1000]), color: palette.purple }],
    };
    const tela = k.chart(124, 70, curva, { at: [-62, 34, 118] });
    k.box(128, 2, 74, palette.dark, { at: [-62, 35.6, 118], round: 0.6 });
    for (const s of [-50, 50]) k.rod([-62 + s, 35.6, 6], [-62 + s, 35.6, 82], 1.8, palette.steel, { look: 'metal' });
    const vez = ritmo();
    return (t) => {
      movel.position.x = xc + x(t) * e;
      const u = fem(t),
        s = clamp(u / 0.2, -1.1, 1.1);
      agulha.rotation.y = s * rad(60);
      // Corrente positiva: anel de mão direita em torno de +X, que desce na frente da bobina.
      corrente.place([xc, -R - 5, cz + s * 17], [xc, -R - 5, cz - s * 17]);
      induzido.place([xc - s * 22, 0, cz + R + 13], [xc + s * 22, 0, cz + R + 13]);
      if (vez(t)) tela.plot({ marks: [{ at: [t % dura, fem(t % dura) * 1000], color: COR.forca }] });
    };
  },
};

// ---------------------------------------------------------------- Luz

const MEIOS = {
  ar: ['Ar', 1, palette.white],
  agua: ['Água', 1.333, palette.water],
  acrilico: ['Acrílico', 1.49, '#8bb4e8'],
  vidro: ['Vidro', 1.52, '#5fb8a6'],
  diamante: ['Diamante', 2.42, '#8f8fe0'],
};
const ondaEM = {
  id: 'cam-onda-em',
  name: 'Onda eletromagnética',
  words: 'luz radiação maxwell campo elétrico magnético polarização comprimento de onda',
  icon: 'M2 12h20M3 12c2-9 5-9 7 0s5 9 7 0M19 9l3 3l-3 3M5 12l-2 3M8.5 12l-2 3',
  params: [
    { key: 'lambda', label: 'Comprimento de onda no vácuo', unit: 'nm', min: 400, max: 700, step: 10, value: 600 },
    { key: 'E0', label: 'Amplitude de E', unit: 'V/m', min: 100, max: 1000, step: 50, value: 800 },
    {
      key: 'meio',
      label: 'Meio',
      options: [
        ['vacuo', 'Vácuo'],
        ['agua', 'Água'],
        ['vidro', 'Vidro'],
      ],
      value: 'vacuo',
    },
    {
      key: 'pol',
      label: 'Polarização',
      options: [
        ['linear', 'Linear'],
        ['circular', 'Circular'],
      ],
      value: 'linear',
    },
  ],
  readings({ lambda, E0, meio, pol }) {
    const n = MEIOS[meio]?.[1] ?? 1,
      media = (E0 * E0 * n) / (2 * MU0 * C);
    return [
      ['Frequência', num(C / (lambda * 1e-9) / 1e12) + ' THz'],
      ['Comprimento de onda no meio', num(lambda / n) + ' nm'],
      ['Velocidade', num(C / n) + ' m/s'],
      ['Amplitude de B', num(((E0 * n) / C) * 1e6) + ' µT'],
      ['Intensidade', num(pol === 'circular' ? 2 * media : media) + ' W/m²'],
    ];
  },
  model:
    'Onda plana: E, B e a direção de propagação são perpendiculares, com B = nE/c. E e B têm escalas próprias no desenho e o tempo está muito desacelerado.',
  build(k, { lambda, E0, meio, pol }) {
    const n = MEIOS[meio]?.[1] ?? 1,
      onda = lambda / 6.5 / n,
      largo = 240,
      cz = 64,
      amp = 12 + 0.036 * E0,
      circular = pol === 'circular' ? 1 : 0;
    if (n > 1) k.box(largo, 112, 112, MEIOS[meio][2], { at: [0, 0, cz], opacity: 0.12, round: 2 });
    k.rod([-largo / 2 - 8, 0, cz], [largo / 2 + 8, 0, cz], 0.9, palette.dark);
    k.arrow([largo / 2 + 6, 0, cz], [largo / 2 + 34, 0, cz], palette.dark, { r: 2, look: 'matte' });
    k.label('E', [-largo / 2 - 12, 0, cz + 28], { color: '#c05a10', size: 14 });
    k.label('B', [-largo / 2 - 12, -28, cz - 4], { color: COR.B, size: 14 });
    // A velocidade do desenho também cai com n: a frequência fica igual em todos os meios.
    const fase = (x, t) => ((x + largo / 2) / onda) * 2 * Math.PI - (t * 2 * Math.PI * 60) / (lambda / 6.5),
      E = (x, t) => [amp * circular * Math.cos(fase(x, t)), -amp * Math.sin(fase(x, t))],
      // B = x̂ × E: garante que E × B aponta para onde a onda vai.
      B = (x, t) => {
        const [y, z] = E(x, t);
        return [-z * 0.8, y * 0.8];
      };
    const campos = [
      [E, COR.E],
      [B, COR.B],
    ].map(([F, cor]) => {
      const folha = (t) => (a, b) => {
        const x = (a - 0.5) * largo,
          [y, z] = F(x, t);
        return [x, y * b, cz + z * b];
      };
      const passo = 8,
        xs = faixa(Math.floor(largo / passo) + 1, (i) => -largo / 2 + i * passo);
      return {
        F,
        folha,
        pele: k.surface(folha(0), cor, { nu: 96, nv: 1, opacity: 0.2, look: 'flat' }),
        curva: k.line(
          faixa(145, (i) => [(i / 144 - 0.5) * largo, 0, cz]),
          cor,
        ),
        setas: xs.map((x) => [x, k.arrow([x, 0, cz], [x, 0, cz + 1], cor, { r: 0.85 })]),
      };
    });
    return (t) => {
      for (const { F, folha, pele, curva, setas } of campos) {
        pele.place(folha(t));
        curva.place(
          faixa(145, (i) => {
            const x = (i / 144 - 0.5) * largo,
              [y, z] = F(x, t);
            return [x, y, cz + z];
          }),
        );
        for (const [x, s] of setas) {
          const [y, z] = F(x, t);
          s.place([x, 0, cz], [x, y, cz + z]);
        }
      }
    };
  },
};

function snell(n1, n2, i) {
  const s = (n1 * Math.sin(i)) / n2;
  if (s >= 1) return { total: true, R: 1 };
  const r = Math.asin(s),
    c1 = Math.cos(i),
    c2 = Math.cos(r),
    rs = ((n1 * c1 - n2 * c2) / (n1 * c1 + n2 * c2)) ** 2,
    rp = ((n1 * c2 - n2 * c1) / (n1 * c2 + n2 * c1)) ** 2;
  return { r, R: (rs + rp) / 2 };
}
const meiosOpcoes = Object.entries(MEIOS).map(([id, [nome, n]]) => [id, `${nome} (n = ${num(n)})`]);
const refracao = {
  id: 'cam-refracao',
  name: 'Refração e reflexão total',
  words: 'snell descartes índice dioptro ângulo limite fibra óptica disco de hartl laser',
  icon: 'M2 12h20M4 3l8 9l4 10M12 12L20 3M12 4v2M12 8v2M12 14v2M12 18v2',
  params: [
    { key: 'n1', label: 'Meio de onde vem a luz', options: meiosOpcoes, value: 'ar' },
    { key: 'n2', label: 'Meio de baixo', options: meiosOpcoes, value: 'vidro' },
    { key: 'ang', label: 'Ângulo de incidência', unit: '°', min: 0, max: 85, step: 1, value: 50 },
  ],
  readings({ n1, n2, ang }) {
    const a = MEIOS[n1][1],
      b = MEIOS[n2][1],
      { total, r, R } = snell(a, b, rad(ang));
    return [
      ['Ângulo de refração', total ? 'não há: reflexão total' : num(graus(r)) + '°'],
      ['Ângulo limite', a > b ? num(graus(Math.asin(b / a))) + '°' : 'não existe neste sentido'],
      ['Luz refletida', num(R * 100) + ' %'],
      ['Velocidade no meio de baixo', num(C / b) + ' m/s'],
    ];
  },
  model:
    'n₁ sen θ₁ = n₂ sen θ₂. A opacidade dos raios segue as equações de Fresnel para luz não polarizada, com um mínimo para continuarem visíveis.',
  build(k, { n1, n2, ang }) {
    const cz = 100,
      R = 72,
      i = rad(ang),
      a = MEIOS[n1],
      b = MEIOS[n2],
      { total, r, R: refletida } = snell(a[1], b[1], i);
    k.box(110, 60, 7, palette.dark, { at: [0, 8, 3.5] });
    k.box(16, 8, 30, palette.steel, { at: [0, 19, 20], look: 'metal' });
    k.cylinder(R + 13, 5, palette.dark, { at: [0, 13, cz], axis: 'y', sides: 80 });
    const disco = k.panel(
      2 * (R + 10),
      2 * (R + 10),
      (ctx, w) => {
        const c = w / 2,
          s = w / (2 * (R + 10));
        ctx.strokeStyle = ctx.fillStyle = '#39455c';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.font = `600 ${5.4 * s}px system-ui, sans-serif`;
        for (let g = 0; g < 360; g += 5) {
          const u = Math.sin(rad(g)),
            v = -Math.cos(rad(g)),
            longo = g % 15 === 0;
          ctx.lineWidth = (longo ? 0.55 : 0.3) * s;
          ctx.beginPath();
          ctx.moveTo(c + (R + 8.5) * s * u, c + (R + 8.5) * s * v);
          ctx.lineTo(c + (R + (longo ? 4.5 : 6.5)) * s * u, c + (R + (longo ? 4.5 : 6.5)) * s * v);
          ctx.stroke();
          // Os ângulos são contados a partir da normal, para os dois lados.
          const n = g % 180 > 90 ? 180 - (g % 180) : g % 180;
          if (g % 30 === 0) ctx.fillText(String(n), c + (R - 0.5) * s * u, c + (R - 0.5) * s * v);
        }
      },
      { at: [0, 10.2, cz] },
    );
    disco.geometry.dispose();
    disco.geometry = new k.T.CircleGeometry(R + 10, 80).rotateX(Math.PI / 2);
    const meia = (de) =>
      faixa(41, (j) => [66 * Math.cos(de + (j / 40) * Math.PI), 66 * Math.sin(de + (j / 40) * Math.PI)]);
    for (const [[, n, cor], de] of [
      [a, 0],
      [b, Math.PI],
    ])
      if (n > 1)
        k.prism(meia(de), 15, cor, {
          plane: 'xz',
          at: [0, 1, cz],
          opacity: clamp(0.18 + (n - 1) * 0.32, 0, 0.5),
          double: true,
        });
    const em = (g, d) => [d * Math.sin(g), 0, cz + d * Math.cos(g)];
    fios(k, tracos([0, 0, cz - 62], [0, 0, cz + 62], 4, 4), palette.dark, { r: 0.5, look: 'matte' });
    const O = [0, 0, cz],
      forca = (x) => (x < 1e-4 ? 0 : clamp(0.16 + 0.84 * x, 0, 1));
    fios(k, [[em(-i, 96), O]], COR.luz, { r: 1.3, pontas: [0.6], ponta: 10 });
    fios(k, [[O, em(i, 96)]], COR.luz, { r: 1.3, pontas: [0.62], ponta: 10, opacity: forca(refletida) });
    if (!total)
      fios(k, [[O, em(Math.PI - r, 96)]], COR.luz, { r: 1.3, pontas: [0.5], ponta: 10, opacity: forca(1 - refletida) });
    const laser = k.group([0, 0, cz]);
    laser.rotation.y = -i;
    k.cylinder(6, 30, palette.black, { to: laser, at: [0, 0, 111] });
    k.cylinder(6.3, 4, palette.red, { to: laser, at: [0, 0, 120] });
    k.cylinder(3, 3, palette.brass, { to: laser, at: [0, 0, 95], look: 'metal' });
    const arco = (de, ate, d) => faixa(17, (j) => em(de + ((ate - de) * j) / 16, d)),
      arcos = [];
    if (ang > 2) arcos.push(arco(-i, 0, 26));
    if (!total && r > 0.04) arcos.push(arco(Math.PI, Math.PI - r, 26));
    fios(k, arcos, palette.dark, { r: 0.6, look: 'matte' });
    if (ang > 2) k.label(num(ang) + '°', em(-i / 2, 41), { size: 11 });
    if (!total && r > 0.04) k.label(num(graus(r)) + '°', em(Math.PI - r / 2, 41), { size: 11 });
  },
};

const VIDROS = {
  crown: ['Crown (BK7)', 1.5046, 4200],
  flint: ['Flint (F2)', 1.5926, 9500],
};
const indiceDe = (material, nm) => VIDROS[material][1] + VIDROS[material][2] / nm ** 2;
const LUZES = { branca: [680, 620, 585, 540, 490, 450, 410], vermelha: [650], violeta: [405] };
/** Traça um raio por um prisma isósceles no plano XZ. Reflete por dentro quando não pode sair. */
function tracarPrisma(vertices, M, d, n) {
  const faces = vertices.map((p, i) => {
    const q = vertices[(i + 1) % 3],
      m = Math.hypot(q[0] - p[0], q[1] - p[1]);
    // Vértices em sentido anti-horário: a normal externa fica à direita da aresta.
    return { p, n: [(q[1] - p[1]) / m, -(q[0] - p[0]) / m] };
  });
  const refrata = ([dx, dz], [nx, nz], razao) => {
    const c = -(dx * nx + dz * nz),
      s = 1 - razao * razao * (1 - c * c);
    if (s < 0) return null;
    const e = razao * c - Math.sqrt(s);
    return [razao * dx + e * nx, razao * dz + e * nz];
  };
  const pts = [M];
  let p = M,
    u = refrata(d, faces[0].n, 1 / n),
    atual = faces[0];
  for (let i = 0; i < 6; i++) {
    let perto = null;
    for (const f of faces) {
      const c = u[0] * f.n[0] + u[1] * f.n[1];
      if (f === atual || c <= 1e-9) continue;
      const s = ((f.p[0] - p[0]) * f.n[0] + (f.p[1] - p[1]) * f.n[1]) / c;
      if (s > 1e-6 && (!perto || s < perto.s)) perto = { s, f };
    }
    p = [p[0] + u[0] * perto.s, p[1] + u[1] * perto.s];
    pts.push(p);
    atual = perto.f;
    const dentro = atual.n.map((c) => -c),
      sai = refrata(u, dentro, n);
    if (sai) return { pts, saida: sai, refletiu: i > 0 };
    const c = u[0] * atual.n[0] + u[1] * atual.n[1];
    u = [u[0] - 2 * c * atual.n[0], u[1] - 2 * c * atual.n[1]];
  }
  return { pts, saida: null, refletiu: true };
}
function prismaDe({ A, ang }, n) {
  const H = 66,
    m = rad(A / 2),
    w = H * Math.tan(m),
    d = [Math.cos(rad(ang) - m), Math.sin(rad(ang) - m)],
    V = [
      [0, H],
      [-w, 0],
      [w, 0],
    ],
    r = tracarPrisma(V, [-w * 0.46, H * 0.54], d, n);
  return {
    ...r,
    V,
    d,
    desvio: r.saida && !r.refletiu ? graus(Math.atan2(d[1], d[0]) - Math.atan2(r.saida[1], r.saida[0])) : null,
  };
}
const prisma = {
  id: 'cam-prisma',
  name: 'Prisma e dispersão',
  words: 'newton arco-íris espectro cores luz branca índice de refração',
  icon: 'M11 4l7 14H4zM1 14l7-3M14.5 10l8 1M15 11.5l7 3M15.6 13l6 5',
  params: [
    {
      key: 'luz',
      label: 'Luz',
      options: [
        ['branca', 'Branca'],
        ['vermelha', 'Laser vermelho (650 nm)'],
        ['violeta', 'Laser violeta (405 nm)'],
      ],
      value: 'branca',
    },
    {
      key: 'material',
      label: 'Vidro',
      options: Object.entries(VIDROS).map(([id, [nome]]) => [id, nome]),
      value: 'flint',
    },
    { key: 'ang', label: 'Ângulo de incidência', unit: '°', min: 35, max: 80, step: 1, value: 56 },
    { key: 'A', label: 'Ângulo do prisma', unit: '°', min: 30, max: 65, step: 1, value: 60 },
    {
      key: 'escala',
      label: 'Dispersão no desenho',
      options: [
        ['4', 'Ampliada 4 vezes'],
        ['1', 'Real'],
      ],
      value: '4',
    },
  ],
  readings(v) {
    const desvio = (nm) => prismaDe(v, indiceDe(v.material, nm)).desvio,
      texto = (x) => (x == null ? 'reflexão total' : num(x) + '°'),
      a = desvio(680),
      b = desvio(410);
    if (v.luz !== 'branca') {
      const nm = LUZES[v.luz][0];
      return [
        ['Índice de refração', num(indiceDe(v.material, nm), 4)],
        ['Desvio', texto(desvio(nm))],
      ];
    }
    return [
      ['Desvio do vermelho (680 nm)', texto(a)],
      ['Desvio do violeta (410 nm)', texto(b)],
      ['Abertura do espectro', a == null || b == null ? '—' : num(b - a) + '°'],
    ];
  },
  model: ({ escala }) =>
    'Lei de Snell nas duas faces, com n = A + B/λ² para cada cor.' +
    (escala === '4'
      ? ' O desenho amplia 4 vezes a diferença entre os índices; os resultados usam os valores reais.'
      : ''),
  build(k, v) {
    const x0 = -34,
      z0 = 52,
      quadro = [-126, 118, 14, 158],
      cores = LUZES[v.luz],
      nd = indiceDe(v.material, 560),
      exagero = v.escala === '4' && v.luz === 'branca' ? 4 : 1;
    k.box(256, 4, 150, palette.black, { at: [0, 22, 85], round: 1 });
    k.box(256, 60, 8, palette.dark, { at: [0, 0, 4] });
    const no = ([x, z]) => [x0 + x, 0, z0 + z],
      // Prolonga o raio até a borda do quadro.
      borda = ([x, z], [dx, dz]) => {
        const s = Math.min(
          dx > 0 ? (quadro[1] - x0 - x) / dx : dx < 0 ? (quadro[0] - x0 - x) / dx : Infinity,
          dz > 0 ? (quadro[3] - z0 - z) / dz : dz < 0 ? (quadro[2] - z0 - z) / dz : Infinity,
        );
        return [x + dx * s, z + dz * s];
      };
    const { V, d, pts: base } = prismaDe(v, nd),
      M = base[0],
      fonte = borda(M, [-d[0], -d[1]]),
      branca = v.luz === 'branca',
      corDaFonte = branca ? '#ffffff' : corDaLuz(cores[0]);
    const s = 0.86,
      inicio = [M[0] + (fonte[0] - M[0]) * s, M[1] + (fonte[1] - M[1]) * s];
    fios(k, [[no(inicio), no(M)]], corDaFonte, { r: branca ? 1.8 : 1.2, look: 'flat' });
    const lampada = k.group(no(inicio));
    lampada.rotation.y = Math.PI / 2 - Math.atan2(d[1], d[0]);
    k.cylinder(6, 18, palette.steel, { to: lampada, at: [0, 0, -9], look: 'metal' });
    k.cylinder(4, 2, palette.yellow, { to: lampada, at: [0, 0, 0.6], look: 'glow' });
    for (const nm of cores) {
      const cor = corDaLuz(nm),
        { pts, saida } = prismaDe(v, nd + exagero * (indiceDe(v.material, nm) - nd)),
        lista = pts.map(no);
      if (saida) {
        const fim = borda(pts.at(-1), saida);
        lista.push(no(fim));
        if (x0 + fim[0] > quadro[1] - 0.5)
          k.box(1.4, 24, 2.6, cor, { at: [quadro[1] - 0.4, 0, z0 + fim[1]], look: 'glow', round: 0.2 });
      }
      fios(
        k,
        lista.slice(1).map((p, i) => [lista[i], p]),
        cor,
        { r: 1.1, look: 'flat' },
      );
    }
    k.prism(V, 34, palette.glass, { plane: 'xz', at: [x0, 0, z0], opacity: 0.34, double: true });
    fios(
      k,
      [-17, 17].flatMap((y) => V.map((p, i) => [p, V[(i + 1) % 3]].map(([x, z]) => [x0 + x, y, z0 + z]))),
      palette.white,
      { r: 0.6, look: 'flat' },
    );
    k.box(40, 30, z0 - 8, palette.steel, { at: [x0, 0, (z0 + 8) / 2], look: 'metal' });
    k.box(4, 34, 146, palette.white, { at: [quadro[1] + 3, 0, 84], round: 0.8 });
  },
};

const TIPOS = {
  convergente: ['Lente convergente', 1, false],
  divergente: ['Lente divergente', -1, false],
  concavo: ['Espelho côncavo', 1, true],
  convexo: ['Espelho convexo', -1, true],
};
function imagemDe({ tipo, f, p, h }) {
  const foco = f * TIPOS[tipo][1],
    infinito = Math.abs(p - foco) < 1e-6,
    q = infinito ? Infinity : (p * foco) / (p - foco);
  return { foco, q, infinito, m: -q / p, hi: (-q / p) * h };
}
const imagem = {
  id: 'cam-imagem',
  name: 'Imagem em lente ou espelho',
  words: 'lente delgada espelho esférico convergente divergente côncavo convexo foco gauss raios principais lupa',
  icon: 'M12 3c3 5 3 13 0 18c-3-5-3-13 0-18M3 16V8M3 8l-1.5 2M3 8l1.5 2M3 8h9l9 9M3 8l18 8',
  params: [
    { key: 'tipo', label: 'Sistema', options: Object.entries(TIPOS).map(([id, [n]]) => [id, n]), value: 'convergente' },
    { key: 'f', label: 'Distância focal (módulo)', unit: 'cm', min: 6, max: 15, step: 0.5, value: 10 },
    { key: 'p', label: 'Distância do objeto', unit: 'cm', min: 3, max: 40, step: 0.5, value: 25 },
    { key: 'h', label: 'Altura do objeto', unit: 'cm', min: 3, max: 12, step: 0.5, value: 9 },
  ],
  readings(v) {
    const { q, m, hi, infinito } = imagemDe(v);
    if (infinito) return [['Imagem', 'no infinito: os raios saem paralelos']];
    const tamanho = Math.abs(m) > 1.005 ? 'maior' : Math.abs(m) < 0.995 ? 'menor' : 'do mesmo tamanho';
    return [
      ['Imagem', `${q > 0 ? 'real, invertida' : 'virtual, direita'}, ${tamanho}`],
      ['Distância da imagem', num(q) + ' cm'],
      ['Aumento', num(m) + ' vezes'],
      ['Altura da imagem', num(Math.abs(hi)) + ' cm'],
    ];
  },
  model:
    '1/f = 1/p + 1/q e A = −q/p, para raios próximos do eixo. A curvatura está exagerada. Tracejado: prolongamento dos raios até uma imagem virtual.',
  build(k, v) {
    const [, , espelho] = TIPOS[v.tipo],
      { foco, q, infinito, hi } = imagemDe(v),
      e = 3.1,
      cz = 70,
      a = 50,
      limX = 138,
      limZ = 61,
      P = v.p * e,
      F = foco * e,
      H = v.h * e * 0.9,
      Q = q * e,
      HI = hi * e * 0.9,
      lado = espelho ? -1 : 1;
    k.box(300, 12, 6, palette.dark, { at: [0, 0, 3] });
    fios(
      k,
      // Régua: um traço por centímetro, maior a cada cinco.
      faixa(91, (i) => [
        [(i - 45) * e, -6.2, i % 5 ? 4.2 : 1.5],
        [(i - 45) * e, -6.2, 5.6],
      ]),
      palette.light,
      { r: 0.35, lados: 4, look: 'flat' },
    );
    k.rod([-144, 0, cz], [144, 0, cz], 0.5, palette.dark);
    k.rod([0, 0, 6], [0, 0, cz - a - 2], 2.4, palette.steel, { look: 'metal' });
    k.box(16, 18, 6, palette.steel, { at: [0, 0, 8], look: 'metal' });
    const corpo = k.group([0, 0, cz]);
    corpo.rotation.y = Math.PI / 2;
    const curva = clamp(60 / v.f, 4, 9) * Math.sign(foco);
    if (espelho) {
      const perfil = (extra) => faixa(13, (i) => [(a * i) / 12, extra - curva * (i / 12) ** 2]);
      k.lathe(perfil(0), '#b9cbe0', { to: corpo, look: 'metal' });
      k.lathe(perfil(2.4), palette.dark, { to: corpo });
      k.torus(a, 1.6, palette.dark, { to: corpo, at: [0, 0, 1.2 - curva] });
    } else {
      const meia = (r) => (curva > 0 ? 1 + curva * (1 - r * r) : 1.4 - curva * r * r);
      k.lathe(
        [
          ...faixa(13, (i) => [(a * i) / 12, -meia(i / 12)]),
          ...faixa(13, (i) => [(a * (12 - i)) / 12, meia((12 - i) / 12)]),
        ],
        '#6fb6dc',
        { to: corpo, look: 'glass', opacity: 0.42 },
      );
      k.torus(a, 1.6, palette.dark, { to: corpo });
    }
    k.rod([-P, 0, 6], [-P, 0, cz], 1.2, palette.steel, { look: 'metal' });
    k.arrow([-P, 0, cz], [-P, 0, cz + H], palette.green, { r: 2.3 });
    const marcos = espelho
      ? [
          ['F', -F],
          ['C', -2 * F],
        ]
      : [
          ['F', -Math.abs(F)],
          ["F'", Math.abs(F)],
        ];
    for (const [nome, x] of marcos) {
      k.sphere(2, palette.dark, { at: [x, 0, cz] });
      k.label(nome, [x, 0, cz - 10], { size: 10 });
    }
    // Depois do elemento, a inclinação de cada raio muda de y/f. Vale até com o objeto no foco.
    const raios = [
      [H, 0],
      [0, -H / P],
    ];
    if (!infinito && Math.abs(HI) < a - 1) raios.push([HI, (HI - H) / P]);
    const reais = [],
      virtuais = [];
    for (const [y, s] of raios) {
      const depois = s - y / F,
        ate = (x) => {
          const z = y + depois * x;
          if (Math.abs(z) <= limZ || !depois) return [x, z];
          const c = Math.sign(z) * limZ;
          return [(c - y) / depois, c];
        };
      const [x1, z1] = ate(limX);
      reais.push(
        [
          [-P, 0, cz + H],
          [0, 0, cz + y],
        ],
        [
          [0, 0, cz + y],
          [lado * x1, 0, cz + z1],
        ],
      );
      if (Q < 0) {
        const [x2, z2] = ate(Math.max(Q, -limX));
        virtuais.push(...tracos([0, 0, cz + y], [lado * x2, 0, cz + z2], 4, 4));
      }
    }
    fios(k, reais, COR.luz, { r: 0.85, pontas: [0.5], ponta: 8 });
    if (virtuais.length) fios(k, virtuais, COR.luz, { r: 0.55, opacity: 0.6 });
    if (!infinito && Math.abs(Q) <= limX && Math.abs(HI) <= limZ)
      k.arrow([lado * Q, 0, cz], [lado * Q, 0, cz + HI], palette.purple, { r: 2.3, opacity: Q < 0 ? 0.55 : 1 });
  },
};

const fendas = {
  id: 'cam-fendas',
  name: 'Dupla fenda',
  words: 'young interferência difração franjas onda laser experimento',
  icon: 'M3 12h5M8 3v6M8 11v2M8 15v6M11 9a4 4 0 0 1 0 6M14 7a7 7 0 0 1 0 10M20 3v18M18 8h2M18 12h2M18 16h2',
  params: [
    { key: 'lambda', label: 'Comprimento de onda', unit: 'nm', min: 400, max: 700, step: 10, value: 630 },
    {
      key: 'n',
      label: 'Fendas abertas',
      options: [
        ['2', 'Duas'],
        ['1', 'Uma'],
      ],
      value: '2',
    },
    {
      key: 'd',
      label: 'Distância entre as fendas',
      unit: 'mm',
      min: 0.05,
      max: 0.2,
      step: 0.01,
      value: 0.12,
      when: ({ n }) => n === '2',
    },
    { key: 'L', label: 'Distância até o anteparo', unit: 'm', min: 1, max: 2.5, step: 0.1, value: 2 },
  ],
  readings({ lambda, n, d, L }) {
    const largura = num(((2 * lambda * 1e-9 * L) / 2e-5) * 1000) + ' mm';
    if (n === '1') return [['Largura do máximo central', largura]];
    return [
      ['Distância entre franjas claras', num(((lambda * 1e-9 * L) / (d * 1e-3)) * 1000) + ' mm'],
      ['Ângulo da primeira franja', num(graus(Math.asin((lambda * 1e-9) / (d * 1e-3)))) + '°'],
      ['Largura da envoltória', largura],
    ];
  },
  model:
    'I ∝ cos²(πd sen θ/λ)·sinc²(πa sen θ/λ), com fendas de a = 0,02 mm, longe das fendas. O anteparo mostra 8 cm. As ondas sobre a mesa são um esquema ampliado.',
  build(k, { lambda, n, d, L }) {
    const fundo = 60 * L,
      yb = -fundo / 2 + 26,
      yt = yb + fundo,
      cor = corDaLuz(lambda),
      z = 14,
      duas = n === '2',
      // Escalas escolhidas para os máximos do esquema caírem nas franjas do anteparo.
      afasta = duas ? d * 300 : 0,
      onda = lambda / 100;
    const rgb = new k.T.Color(cor).getRGB({}, k.T.SRGBColorSpace),
      tinta = [rgb.r, rgb.g, rgb.b].map((c) => c * 255);
    k.box(172, fundo + 4, 10, palette.dark, { at: [0, (yb + yt) / 2, 5], round: 1 });
    const pinta = (t) => (ctx, w, h) => {
      const img = ctx.createImageData(w, h),
        fase = t * 5,
        ky = (2 * Math.PI) / onda,
        fontes = duas ? [-afasta / 2, afasta / 2] : [0];
      for (let j = 0, p = 0; j < h; j++)
        for (let i = 0; i < w; i++, p += 4) {
          const x = ((i + 0.5) / w - 0.5) * 164,
            y = (1 - (j + 0.5) / h) * (fundo - 6);
          let u = 0;
          for (const s of fontes) {
            const r = Math.hypot(x - s, y) + 0.5;
            // A fenda estreita espalha pouco para os lados (fator de obliquidade).
            u += (Math.cos(ky * r - fase) * (y / r)) / Math.sqrt(1 + r / 18);
          }
          const g = clamp(0.1 + (u / fontes.length) * 1.5, 0, 1);
          img.data[p] = 12 + (tinta[0] - 12) * g;
          img.data[p + 1] = 20 + (tinta[1] - 20) * g;
          img.data[p + 2] = 34 + (tinta[2] - 34) * g;
          img.data[p + 3] = 255;
        }
      ctx.putImageData(img, 0, 0);
    };
    const mesa = k.panel(164, fundo - 6, pinta(0), { flat: true, density: 1.1, at: [0, (yb + yt) / 2, 10.4] });
    // Anteparo opaco com as fendas.
    const vao = 3,
      bordas = duas ? [-86, -afasta / 2, afasta / 2, 86] : [-86, 0, 86];
    for (let i = 1; i < bordas.length; i++) {
      const a = bordas[i - 1] + (i > 1 ? vao / 2 : 0),
        b = bordas[i] - (i < bordas.length - 1 ? vao / 2 : 0);
      k.box(b - a, 3, 28, palette.steel, { at: [(a + b) / 2, yb, z], look: 'metal', round: 0.4 });
    }
    // Laser e feixe, alargado para cobrir as duas fendas.
    const boca = yb - 34;
    k.cylinder(8, 42, palette.black, { at: [0, boca - 21, z + 1], axis: 'y' });
    k.cylinder(8.4, 5, cor, { at: [0, boca - 6, z + 1], axis: 'y' });
    k.box(24, 30, 6, palette.dark, { at: [0, boca - 21, 3] });
    const abre = afasta / 2 + 4;
    k.prism(
      [
        [-2, boca],
        [2, boca],
        [abre, yb - 1.6],
        [-abre, yb - 1.6],
      ],
      4,
      cor,
      { at: [0, 0, z], look: 'flat', opacity: 0.45 },
    );
    const brilho = (x) => {
      const s = x / L,
        b = (Math.PI * 2e-5 * s) / (lambda * 1e-9),
        env = Math.abs(b) < 1e-6 ? 1 : (Math.sin(b) / b) ** 2;
      return env * (duas ? Math.cos((Math.PI * d * 1e-3 * s) / (lambda * 1e-9)) ** 2 : 1);
    };
    const alto = 74;
    k.box(172, 4, alto + 14, palette.dark, { at: [0, yt + 3, (alto + 14) / 2], round: 1 });
    k.panel(
      164,
      alto,
      (ctx, w, h) => {
        const meio = Math.round(h * 0.46),
          img = ctx.createImageData(w, h - meio);
        for (let i = 0; i < w; i++) {
          // Média em três pontos evita serrilhado quando as franjas são finas.
          const x = ((i + 0.5) / w - 0.5) * 0.08,
            px = 0.08 / w / 3,
            g = Math.sqrt((brilho(x - px) + brilho(x) + brilho(x + px)) / 3);
          for (let j = 0; j < h - meio; j++) {
            const p = (j * w + i) * 4;
            for (let c = 0; c < 3; c++) img.data[p + c] = [10, 14, 22][c] * (1 - g) + tinta[c] * g;
            img.data[p + 3] = 255;
          }
        }
        ctx.putImageData(img, 0, meio);
        ctx.strokeStyle = cor;
        ctx.lineWidth = h * 0.012;
        ctx.lineJoin = 'round';
        ctx.beginPath();
        for (let i = 0; i <= w; i++) ctx.lineTo(i, meio - h * 0.04 - brilho((i / w - 0.5) * 0.08) * meio * 0.72);
        ctx.stroke();
        ctx.fillStyle = ctx.strokeStyle = '#39455c';
        ctx.font = `600 ${h * 0.075}px system-ui, sans-serif`;
        ctx.textBaseline = 'middle';
        ctx.fillText('Intensidade', w * 0.02, h * 0.07);
        ctx.fillRect(w * 0.86, h * 0.1, w / 8, h * 0.012);
        ctx.textAlign = 'center';
        ctx.fillText('1 cm', w * 0.86 + w / 16, h * 0.055);
      },
      { at: [0, yt + 0.8, 12 + alto / 2] },
    );
    const vez = ritmo();
    return (t) => {
      if (vez(t)) mesa.redraw(pinta(t));
    };
  },
};

// ---------------------------------------------------------------- Física moderna e astronomia

const serie = { 1: 'Lyman', 2: 'Balmer', 3: 'Paschen', 4: 'Brackett', 5: 'Pfund' };
const regiao = (nm) => (nm < 10 ? 'raios X' : nm < 380 ? 'ultravioleta' : nm <= 750 ? 'luz visível' : 'infravermelho');
const bohr = {
  id: 'cam-bohr',
  name: 'Átomo de Bohr',
  words: 'níveis de energia transição fóton hidrogênio órbita emissão absorção espectro quântica',
  icon: 'M12 12m-1.5 0a1.5 1.5 0 1 0 3 0a1.5 1.5 0 1 0 -3 0M12 12m-5 0a5 5 0 1 0 10 0a5 5 0 1 0 -10 0M12 12m-9 0a9 9 0 1 0 18 0a9 9 0 1 0 -18 0M18.4 5.6m-1 0a1 1 0 1 0 2 0a1 1 0 1 0 -2 0',
  still: 2.9,
  params: [
    {
      key: 'Z',
      label: 'Átomo com um elétron',
      options: [
        ['1', 'Hidrogênio (Z = 1)'],
        ['2', 'Hélio ionizado (Z = 2)'],
        ['3', 'Lítio ionizado (Z = 3)'],
      ],
      value: '1',
    },
    { key: 'ni', label: 'Nível inicial', min: 1, max: 6, step: 1, value: 3 },
    { key: 'nf', label: 'Nível final', min: 1, max: 6, step: 1, value: 2 },
  ],
  readings({ Z, ni, nf }) {
    const E = (n) => (-13.606 * Z * Z) / n ** 2,
      dE = Math.abs(E(nf) - E(ni)),
      nm = 1239.84 / dE;
    const raio = ['Raio da órbita final', num((0.0529 * nf * nf) / Z) + ' nm'];
    if (ni === nf) return [['Transição', 'nenhuma: mesmo nível'], ['Energia do nível', num(E(ni)) + ' eV'], raio];
    return [
      ['Transição', `${ni > nf ? 'emissão' : 'absorção'}${Z === '1' ? `, série de ${serie[Math.min(ni, nf)]}` : ''}`],
      ['Energia do fóton', num(dE) + ' eV'],
      ['Comprimento de onda', `${num(nm)} nm, ${regiao(nm)}`],
      raio,
    ];
  },
  model:
    'Eₙ = −13,6 Z²/n² eV e rₙ = 0,0529 n²/Z nm. No desenho as órbitas estão igualmente espaçadas; na realidade o raio cresce com n².',
  build(k, { Z, ni, nf }) {
    const z = 12,
      raio = (n) => 14 * n,
      E = (n) => (-13.606 * Z * Z) / n ** 2,
      nm = ni === nf ? 0 : 1239.84 / Math.abs(E(nf) - E(ni)),
      cor = ni === nf ? palette.steel : corDaLuz(nm);
    k.cylinder(94, 5, palette.black, { at: [0, 0, 2.5], sides: 80 });
    for (let n = 1; n <= 6; n++) {
      const ativo = n === ni || n === nf;
      k.torus(raio(n), ativo ? 1.1 : 0.55, ativo ? palette.yellow : palette.steel, {
        at: [0, 0, z],
        look: ativo ? 'glow' : 'matte',
      });
      k.label('n=' + n, [raio(n) * Math.cos(rad(-128)), raio(n) * Math.sin(rad(-128)), z + 1], {
        size: 6.5,
        plate: false,
        color: '#dfe6f0',
      });
    }
    k.sphere(4.6, COR.mais, { at: [0, 0, z], look: 'glow' });
    k.label(Z === '1' ? '+' : '+' + Z, [0, 0, z], { plate: false, color: '#ffffff', size: 8 });
    const eletron = k.sphere(4, COR.menos, { look: 'glow' });
    // Diagrama de níveis, com energias em escala.
    k.box(128, 3, 104, palette.dark, { at: [0, 100.5, 68], round: 1 });
    for (const s of [-1, 1]) k.box(5, 12, 18, palette.dark, { at: [s * 48, 100, 9] });
    k.panel(
      122,
      98,
      (ctx, w, h) => {
        const s = h / 98,
          y = (n) => (n ? 14 + 74 * (E(n) / E(1)) : 14) * s;
        ctx.textBaseline = 'middle';
        ctx.font = `600 ${5.2 * s}px system-ui, sans-serif`;
        ctx.setLineDash([3 * s, 3 * s]);
        ctx.strokeStyle = '#8ea2bb';
        ctx.lineWidth = 0.6 * s;
        ctx.beginPath();
        ctx.moveTo(22 * s, y(0));
        ctx.lineTo(90 * s, y(0));
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.fillStyle = '#39455c';
        ctx.fillText('0 eV', 94 * s, y(0) - 3 * s);
        for (let n = 1; n <= 6; n++) {
          const ativo = n === ni || n === nf;
          ctx.strokeStyle = ativo ? '#c98a00' : '#39455c';
          ctx.lineWidth = (ativo ? 1.5 : 0.8) * s;
          ctx.beginPath();
          ctx.moveTo(22 * s, y(n));
          ctx.lineTo(90 * s, y(n));
          ctx.stroke();
          if (n > 3) continue;
          ctx.textAlign = 'right';
          ctx.fillText('n = ' + n, 20 * s, y(n));
          ctx.textAlign = 'left';
          ctx.fillText(num(E(n)) + ' eV', 93 * s, y(n));
        }
        if (ni === nf) return;
        const a = y(ni),
          b = y(nf),
          u = Math.sign(b - a),
          m = Math.min(5 * s, Math.abs(b - a) * 0.6);
        ctx.strokeStyle = ctx.fillStyle = cor;
        ctx.lineWidth = 1.8 * s;
        ctx.beginPath();
        ctx.moveTo(56 * s, a);
        ctx.lineTo(56 * s, b - u * m);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(56 * s, b);
        ctx.lineTo(56 * s - m * 0.6, b - u * m);
        ctx.lineTo(56 * s + m * 0.6, b - u * m);
        ctx.fill();
      },
      { at: [0, 98.8, 68] },
    );
    const foton = k.group([0, 0, z]),
      rumo = rad(-28);
    foton.rotation.z = rumo;
    fios(k, [faixa(70, (i) => [i * 0.5 - 17, 0, 6 * Math.sin(i * 0.5) * Math.exp(-(((i - 34) / 17) ** 2))])], cor, {
      to: foton,
      r: 1.2,
    });
    k.cone(2.8, 7, cor, { to: foton, at: [21, 0, 0], axis: 'x', look: 'glow' });
    const emite = ni > nf;
    return (t) => {
      const c = t % 6,
        // O salto acontece em 2,4 s. A suavização curta só ajuda o olho a seguir o elétron.
        s = ni === nf ? 0 : clamp((c - 2.4) / 0.25, 0, 1) - clamp((c - 5.7) / 0.3, 0, 1),
        r = raio(ni) + (raio(nf) - raio(ni)) * s,
        ang = rumo + (c < 2.4 ? ((c - 2.4) * 4) / ni : ((c - 2.4) * 4) / nf);
      eletron.position.set(r * Math.cos(ang), r * Math.sin(ang), z);
      const d = emite ? raio(ni) + 14 + (c - 2.45) * 62 : raio(ni) + 14 + (2.4 - c) * 62;
      foton.visible = ni !== nf && (emite ? c > 2.45 && d < 168 : c < 2.4 && d < 168);
      foton.position.set(d * Math.cos(rumo), d * Math.sin(rumo), z + 2);
      foton.rotation.z = emite ? rumo : rumo + Math.PI;
    };
  },
};

const METAIS = {
  cesio: ['Césio', 2.1, '#d8b04a'],
  potassio: ['Potássio', 2.3, '#a9a3c4'],
  zinco: ['Zinco', 4.3, '#93a5b5'],
  platina: ['Platina', 5.6, '#c3c8cf'],
};
function fotoDe({ metal, lambda, I, V }) {
  const E = 1239.84 / lambda,
    fi = METAIS[metal][1],
    K = Math.max(0, E - fi),
    // Energias de saída distribuídas por igual entre zero e a máxima.
    passa = !K ? 0 : V >= 0 ? 1 : Math.max(0, 1 + V / K);
  // Para a mesma potência, luz de maior λ traz mais fótons.
  return { E, fi, K, i: I * passa };
}
const fotoeletrico = {
  id: 'cam-fotoeletrico',
  name: 'Efeito fotoelétrico',
  words: 'einstein fóton elétron função trabalho frequência de corte potencial de corte planck',
  icon: 'M6 6v14M6 20h-3M6 6h-3M21 2l-11 8M10 10l1-4M10 10l4-0.5M9 15h8M14 12l4 3l-4 3',
  still: 2,
  params: [
    { key: 'metal', label: 'Metal', options: Object.entries(METAIS).map(([id, [n]]) => [id, n]), value: 'potassio' },
    { key: 'lambda', label: 'Comprimento de onda', unit: 'nm', min: 150, max: 750, step: 5, value: 400 },
    { key: 'I', label: 'Fótons por segundo', unit: '%', min: 0, max: 100, step: 5, value: 60 },
    { key: 'V', label: 'Tensão no coletor', unit: 'V', min: -4, max: 4, step: 0.1, value: 1 },
  ],
  readings(v) {
    const { E, fi, K, i } = fotoDe(v);
    return [
      ['Energia do fóton', num(E) + ' eV'],
      ['Função trabalho', num(fi) + ' eV'],
      ['Energia cinética máxima', K ? num(K) + ' eV' : 'nenhum elétron sai'],
      ['Limiar do metal', num(1239.84 / fi) + ' nm'],
      ['Corrente relativa', num(i) + ' %'],
    ];
  },
  model:
    'Kmáx = hf − φ. Com tensão negativa a corrente zera em |V| = Kmáx/e. A corrente supõe energias de saída igualmente distribuídas; contagem e velocidade dos elétrons são ilustrativas.',
  build(k, v) {
    const { K, i, fi } = fotoDe(v),
      cz = 62,
      x0 = -56,
      vao = 112,
      cor = corDaLuz(v.lambda);
    k.box(220, 70, 8, palette.dark, { at: [0, 0, 4] });
    k.mesh(new k.T.CapsuleGeometry(33, 128, 14, 44).rotateZ(Math.PI / 2), '#8fc7e6', {
      at: [0, 0, cz],
      look: 'glass',
      opacity: 0.22,
    });
    for (const s of [-1, 1]) {
      k.cylinder(9, 14, palette.black, { at: [s * 98, 0, cz], axis: 'x' });
      k.box(12, 34, 24, palette.steel, { at: [s * 78, 0, 18], look: 'metal' });
    }
    // Catodo do metal escolhido e coletor.
    k.cylinder(24, 4, METAIS[v.metal][2], { at: [x0 - 2, 0, cz], axis: 'x', look: 'metal' });
    k.cylinder(20, 3, palette.dark, { at: [x0 + vao + 2, 0, cz], axis: 'x', look: 'metal' });
    k.rod([-96, 0, cz], [x0 - 3, 0, cz], 1.8, palette.steel, { look: 'metal' });
    k.rod([x0 + vao + 3, 0, cz], [96, 0, cz], 1.8, palette.steel, { look: 'metal' });
    for (const s of [-1, 1])
      k.tube(
        [
          [s * 104, 0, cz],
          [s * 116, 0, cz - 14],
          [s * 116, -22, 20],
          [s * 96, -38, 12],
          [s * 30, -42, 14],
        ],
        1.3,
        s < 0 ? palette.black : palette.red,
      );
    k.box(64, 26, 26, palette.light, { at: [0, -44, 13], round: 2 });
    k.panel(
      56,
      17,
      (ctx, w, h) => {
        ctx.font = `700 ${h * 0.36}px system-ui, sans-serif`;
        ctx.textBaseline = 'middle';
        ctx.fillStyle = '#ffd27a';
        ctx.fillText(`V = ${sinal(v.V)}${num(Math.abs(v.V))} V`, w * 0.06, h * 0.28);
        ctx.fillStyle = '#7ef0b2';
        ctx.fillText(`i = ${num(i, 2)} %`, w * 0.06, h * 0.74);
      },
      { at: [0, -57.3, 14], background: '#0c1a24', density: 6 },
    );
    // Lâmpada e feixe até a face do catodo voltada para o coletor.
    const de = [40, -62, 128],
      ate = [x0 + 1, 0, cz],
      dir = ate.map((c, e) => c - de[e]),
      m = Math.hypot(...dir),
      eixo = new k.T.Vector3(...dir).normalize();
    const lamp = k.group(de);
    lamp.quaternion.setFromUnitVectors(new k.T.Vector3(0, 0, 1), eixo);
    k.cylinder(9, 26, palette.black, { to: lamp, at: [0, 0, -14], top: 13 });
    k.cylinder(11.5, 2, cor, { to: lamp, at: [0, 0, 0.4], look: 'glow' });
    if (v.I > 0)
      k.cylinder(11, m, cor, {
        to: lamp,
        at: [0, 0, m / 2],
        top: 15,
        open: true,
        look: 'flat',
        opacity: 0.05 + 0.0016 * v.I,
      });
    const lado = new k.T.Vector3(0, 1, 0).cross(eixo).normalize(),
      outro = eixo.clone().cross(lado),
      desvio = (j) => {
        const a = j * 2.4,
          r = 11 * Math.sqrt(((j * 0.618) % 1) * 0.9);
        return lado
          .clone()
          .multiplyScalar(r * Math.cos(a))
          .addScaledVector(outro, r * Math.sin(a))
          .toArray();
      };
    const nf = Math.round(v.I * 0.26),
      feixe = faixa(Math.max(1, nf), desvio),
      ondeFoton = (t) =>
        feixe.map((p, j) => {
          const s = (t * 0.55 + j / feixe.length) % 1;
          return de.map((c, e) => c + dir[e] * s + p[e]);
        }),
      fotons = k.dots(ondeFoton(0), 2, cor, { look: 'glow' });
    fotons.visible = nf > 0;
    // v² = 1600·K em unidades do desenho; o campo entre as placas é uniforme.
    const ne = K > 0 ? Math.round(v.I * 0.2) : 0,
      ac = (800 * v.V) / vao,
      lista = faixa(Math.max(1, ne), (j) => {
        const energia = K * (0.12 + 0.88 * ((j * 0.618 + 0.4) % 1)),
          u = 40 * Math.sqrt(energia),
          delta = u * u + 2 * ac * vao;
        // Tempo até o coletor ou, se o elétron for freado, até voltar ao catodo.
        const voo = delta >= 0 ? (2 * vao) / (u + Math.sqrt(delta)) : (-2 * u) / ac;
        return {
          u,
          voo,
          y: 17 * Math.sin(j * 2.4) * Math.sqrt((j * 0.43) % 1),
          z: 17 * Math.cos(j * 2.4) * Math.sqrt((j * 0.43) % 1),
        };
      }),
      ciclo = clamp(Math.max(...lista.map((e) => e.voo)) * 1.1, 1.6, 8),
      ondeEletron = (t) =>
        lista.flatMap((e, j) => {
          const s = (t + (j * ciclo) / lista.length) % ciclo;
          return s > e.voo ? [] : [[x0 + 2 + e.u * s + (ac * s * s) / 2, e.y, cz + e.z]];
        }),
      eletrons = k.dots(
        lista.map(() => [0, 0, cz]),
        2.6,
        COR.menos,
        { look: 'glow' },
      );
    eletrons.visible = ne > 0;
    // Gráfico de Kmáx por frequência, com o ponto da luz atual.
    const f = C / (v.lambda * 1e-9) / 1e15,
      f0 = (fi * QE) / 6.626e-34 / 1e15;
    k.box(100, 2.4, 80, palette.dark, { at: [-58, 40, 140], round: 0.8 });
    k.rod([-58, 41, 8], [-58, 41, 100], 2, palette.steel, { look: 'metal' });
    k.chart(
      96,
      76,
      {
        x: [0, 2],
        y: [0, 6],
        xlabel: 'frequência (10¹⁵ Hz)',
        ylabel: 'Kmáx (eV)',
        series: [
          {
            points: [
              [0, 0],
              [f0, 0],
            ],
            color: palette.steel,
            dashed: true,
          },
          {
            points: [
              [f0, 0],
              [2, 4.1357 * (2 - f0)],
            ],
            color: palette.dark,
          },
        ],
        marks: [{ at: [f, K], color: cor }],
      },
      { at: [-58, 38.7, 140] },
    );
    return (t) => {
      if (nf) fotons.place(ondeFoton(t));
      if (ne) eletrons.place(ondeEletron(t));
    };
  },
};

/** Anomalia excêntrica: resolve E − e sen E = M por Newton. */
function excentrica(M, e) {
  let E = M + e * Math.sin(M);
  for (let i = 0; i < 12; i++) E -= (E - e * Math.sin(E) - M) / (1 - e * Math.cos(E));
  return E;
}
const kepler = {
  id: 'cam-kepler',
  name: 'Órbita de Kepler',
  words: 'leis de kepler elipse planeta áreas iguais período gravitação periélio afélio astronomia',
  icon: 'M12 12m-10 0a10 6 0 1 0 20 0a10 6 0 1 0 -20 0M17 12m-1.5 0a1.5 1.5 0 1 0 3 0a1.5 1.5 0 1 0 -3 0M17 12L5 7.5M17 12L2.500 10',
  params: [
    { key: 'a', label: 'Semieixo maior', unit: 'UA', min: 0.6, max: 2, step: 0.1, value: 1.6 },
    { key: 'e', label: 'Excentricidade', min: 0, max: 0.75, step: 0.01, value: 0.5 },
    { key: 'M', label: 'Massa da estrela', unit: 'M☉', min: 0.5, max: 2, step: 0.1, value: 1 },
    { key: 'setores', label: 'Áreas varridas em tempos iguais', value: true },
    { key: 'vetores', label: 'Mostrar velocidade e força', value: true },
  ],
  readings({ a, e, M }) {
    const v = (r) => 29.78 * Math.sqrt(M * (2 / r - 1 / a));
    return [
      ['Período', num(Math.sqrt(a ** 3 / M)) + ' anos'],
      ['Distância no periélio', num(a * (1 - e)) + ' UA'],
      ['Distância no afélio', num(a * (1 + e)) + ' UA'],
      ['Velocidade no periélio', num(v(a * (1 - e))) + ' km/s'],
      ['Velocidade no afélio', num(v(a * (1 + e))) + ' km/s'],
    ];
  },
  model:
    'T² = a³/M, em anos, UA e massas solares. A posição sai da equação de Kepler E − e sen E = 2πt/T. Cada setor tem a mesma área e dura 1/12 do período. Astros fora de escala.',
  build(k, { a, e, M, setores, vetores }) {
    const A = a * 58,
      B = A * Math.sqrt(1 - e * e),
      foco = A * e,
      z = 14,
      perto = A * (1 - e),
      em = (f) => {
        const E = excentrica(f * 2 * Math.PI, e);
        return [A * Math.cos(E), B * Math.sin(E), z];
      };
    if (setores)
      for (const par of [0, 1]) {
        const pos = [],
          { T } = k;
        for (let s = par; s < 12; s += 2)
          for (let j = 0; j < 12; j++)
            pos.push(
              foco,
              0,
              z - 1.5,
              ...em((s + j / 12) / 12).map((c, i) => c - (i === 2 ? 1.5 : 0)),
              ...em((s + (j + 1) / 12) / 12).map((c, i) => c - (i === 2 ? 1.5 : 0)),
            );
        const g = new T.BufferGeometry();
        g.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
        g.computeVertexNormals();
        k.mesh(g, par ? palette.purple : palette.yellow, { look: 'flat', opacity: par ? 0.3 : 0.5, double: true });
      }
    fios(
      k,
      [faixa(145, (i) => [A * Math.cos((i * Math.PI) / 72), B * Math.sin((i * Math.PI) / 72), z])],
      palette.dark,
      { r: 0.9, look: 'matte' },
    );
    k.sphere(Math.min(9, perto * 0.5) * Math.cbrt(M) ** 0.6, palette.yellow, { at: [foco, 0, z], look: 'glow' });
    if (e > 0.03) {
      k.sphere(1.6, palette.dark, { at: [-foco, 0, z] });
      k.label('Periélio', [A + 4, 0, z + 14], { size: 9 });
      k.label('Afélio', [-A - 4, 0, z + 14], { size: 9 });
    }
    const planeta = k.sphere(Math.min(5.5, perto * 0.32), COR.menos),
      vel = k.arrow([0, 0, 0], [0, 0, 1], COR.v, { r: 1.7 }),
      forca = k.arrow([0, 0, 0], [0, 0, 1], COR.forca, { r: 1.7 }),
      raio = k.rod([foco, 0, z], [A, 0, z], 0.5, palette.dark);
    const T = Math.sqrt(a ** 3 / M);
    return (t) => {
      // Um ano dura 5 s.
      const at = em((t / 5 / T) % 1),
        d = [foco - at[0], -at[1]],
        r = Math.hypot(...d),
        E = Math.atan2(at[1] / B, at[0] / A),
        u = [-A * Math.sin(E), B * Math.cos(E)],
        m = Math.hypot(...u),
        v = 29.78 * Math.sqrt(M * ((2 * 58) / r - 1 / a)) * 0.75,
        F = Math.min(r * 0.6, 34 * (perto / r) ** 2);
      planeta.position.set(...at);
      raio.place([foco, 0, z], at);
      vel.place(at, vetores ? [at[0] + (u[0] / m) * v, at[1] + (u[1] / m) * v, z] : at);
      forca.place(at, vetores ? [at[0] + (d[0] / r) * F, at[1] + (d[1] / r) * F, z] : at);
    };
  },
};

// Contornos simplificados, em graus de longitude e latitude.
const CONTINENTES = [
  [
    -81, -5, -77, 8, -71, 12, -60, 9, -50, 0, -35, -6, -39, -17, -48, -27, -58, -38, -67, -55, -74, -50, -71, -30, -70,
    -18,
  ],
  [
    -168, 66, -155, 71, -125, 70, -95, 73, -80, 73, -60, 58, -66, 45, -76, 36, -81, 26, -90, 30, -97, 26, -95, 17, -83,
    9, -105, 20, -117, 33, -124, 42, -130, 55, -152, 59,
  ],
  [-52, 82, -22, 81, -20, 72, -43, 60, -55, 70],
  [-17, 15, -10, 30, -5, 36, 11, 37, 32, 31, 43, 12, 51, 11, 40, -4, 40, -16, 32, -29, 19, -35, 12, -17, 9, 4, -8, 5],
  [
    -9, 37, -9, 43, -1, 47, 8, 55, 12, 66, 26, 71, 60, 69, 100, 77, 140, 73, 178, 68, 160, 60, 140, 55, 128, 42, 121,
    30, 108, 18, 103, 3, 97, 17, 88, 22, 78, 8, 72, 20, 60, 25, 55, 17, 44, 13, 35, 30, 28, 37, 20, 38, 12, 44,
  ],
  [114, -22, 122, -18, 130, -12, 137, -15, 142, -11, 150, -23, 153, -30, 147, -38, 138, -35, 130, -32, 115, -34],
  [-180, -78, -120, -73, -60, -66, 0, -70, 60, -67, 120, -66, 180, -78, 180, -90, -180, -90],
  [44, -16, 50, -15, 47, -25, 43, -22],
  [96, 5, 105, -6, 116, -9, 119, 5, 141, -3, 150, -9, 131, -1, 110, 2],
  [130, 31, 141, 37, 145, 44, 140, 40],
  [-5, 50, 1, 52, -3, 58, -6, 56],
];
/** Globo com continentes, girando em torno de Z. `sol`: direção da luz, para escurecer o lado da noite. */
function globo(k, r, at, inclinacao, sol) {
  const { T } = k,
    tela = document.createElement('canvas');
  tela.width = 512;
  tela.height = 256;
  const ctx = tela.getContext('2d');
  ctx.fillStyle = '#2f86cf';
  ctx.fillRect(0, 0, 512, 256);
  CONTINENTES.forEach((c, i) => {
    ctx.fillStyle = i === 6 || i === 2 ? '#f1f6fb' : '#4fa35a';
    ctx.beginPath();
    for (let j = 0; j < c.length; j += 2) ctx.lineTo(((c[j] + 180) / 360) * 512, ((90 - c[j + 1]) / 180) * 256);
    ctx.fill();
  });
  const eixo = k.group(at);
  eixo.rotation.y = inclinacao;
  const gira = k.group(undefined, eixo),
    bola = k.sphere(r, '#ffffff', { to: gira });
  bola.geometry.rotateX(Math.PI / 2);
  bola.material.map = new T.CanvasTexture(tela);
  bola.material.map.colorSpace = T.SRGBColorSpace;
  k.rod([0, 0, -r * 1.4], [0, 0, r * 1.4], r * 0.035, palette.dark, { to: eixo });
  const noite = k.mesh(
    new T.SphereGeometry(r * 1.015, 40, 16, 0, Math.PI * 2, 0, Math.PI / 2).rotateX(Math.PI / 2),
    '#0b1428',
    { at, look: 'flat', opacity: 0.6 },
  );
  noite.quaternion.setFromUnitVectors(new T.Vector3(0, 0, 1), new T.Vector3(...sol).negate().normalize());
  return { eixo, gira };
}

const MESES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
function dataDe(dia) {
  const dias = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  let d = clamp(Math.round(dia), 1, 365),
    m = 0;
  while (d > dias[m]) d -= dias[m++];
  return `${d} ${MESES[m]}`;
}
/** Ângulo da órbita contado do solstício de junho (21 jun, dia 172). */
const fimDeJunho = (dia) => (2 * Math.PI * (dia - 172)) / 365;
const estacoes = {
  id: 'cam-estacoes',
  name: 'Estações do ano',
  words: 'terra sol inclinação eixo solstício equinócio translação verão inverno astronomia',
  icon: 'M12 12m-3 0a3 3 0 1 0 6 0a3 3 0 1 0 -6 0M12 5v2M12 17v2M5 12h2M17 12h2M21 12m-2 0a2 2 0 1 0 4 0a2 2 0 1 0 -4 0M3 12m-2 0a2 2 0 1 0 4 0a2 2 0 1 0 -4 0M5 4a11 11 0 0 1 14 0M5 20a11 11 0 0 0 14 0',
  params: [
    { key: 'dia', label: 'Dia do ano', min: 1, max: 365, step: 1, value: 355 },
    { key: 'lat', label: 'Latitude', unit: '°', min: -90, max: 90, step: 1, value: -23 },
    { key: 'eixo', label: 'Inclinação do eixo', unit: '°', min: 0, max: 40, step: 0.1, value: 23.4 },
  ],
  readings({ dia, lat, eixo }) {
    const l = fimDeJunho(dia),
      decl = Math.asin(Math.sin(rad(eixo)) * Math.cos(l)),
      fi = rad(clamp(lat, -89.99, 89.99)),
      c = clamp(-Math.tan(fi) * Math.tan(decl), -1, 1),
      alt = 90 - Math.abs(lat - graus(decl)),
      q = Math.floor((((l / (2 * Math.PI)) % 1) + 1) * 4) % 4,
      sul = ['inverno', 'primavera', 'verão', 'outono'],
      norte = ['verão', 'outono', 'inverno', 'primavera'];
    return [
      ['Data', dataDe(dia)],
      [
        'Estação',
        !eixo
          ? 'não há estações'
          : lat === 0
            ? `sul: ${sul[q]}; norte: ${norte[q]}`
            : `${lat < 0 ? sul[q] : norte[q]} no hemisfério ${lat < 0 ? 'sul' : 'norte'}`,
      ],
      ['Duração do dia claro', num((24 / Math.PI) * Math.acos(c)) + ' h'],
      ['Sol ao meio-dia', alt > 0 ? num(alt) + '° de altura' : 'abaixo do horizonte'],
    ];
  },
  model:
    'sen δ = sen ε · cos λ e cos H = −tan φ · tan δ, com órbita circular e sem refração do ar. O eixo aponta sempre para a mesma direção. Tamanhos e distâncias fora de escala.',
  build(k, { dia, lat, eixo }) {
    const R = 100,
      z = 34,
      r = 24,
      l = fimDeJunho(dia),
      // Em junho a Terra está em −X e o polo norte, inclinado para +X, aponta para o Sol.
      em = (a, d = R) => [-d * Math.cos(a), -d * Math.sin(a)],
      [x, y] = em(l),
      sol = [-x / R, -y / R, 0];
    fios(k, [faixa(129, (i) => [...em((i * Math.PI) / 64), z])], palette.steel, {
      r: 0.7,
      look: 'matte',
      pontas: [0.375, 0.875],
      ponta: 8,
    });
    k.sphere(17, palette.yellow, { at: [0, 0, z], look: 'glow' });
    for (const [d, nome] of [
      [172, '21 jun'],
      [265, '22 set'],
      [355, '21 dez'],
      [80, '21 mar'],
    ]) {
      const a = fimDeJunho(d),
        // Afasta o rótulo quando a Terra está sobre a data.
        longe = Math.hypot(em(a)[0] - x, em(a)[1] - y) < 40 ? 44 : 18;
      k.sphere(2.4, palette.dark, { at: [...em(a), z] });
      k.label(nome, [...em(a, R + longe), z + 6], { size: 11 });
    }
    // Raios paralelos: cobrem o disco da Terra e mostram qual hemisfério recebe luz mais direta.
    const raios = [];
    for (const h of [-15, 0, 15])
      raios.push([
        [x + sol[0] * 68, y + sol[1] * 68, z + h],
        [x + sol[0] * 32, y + sol[1] * 32, z + h],
      ]);
    fios(k, raios, palette.orange, { r: 0.9, pontas: [0.94], ponta: 8 });
    const { eixo: globoEixo, gira } = globo(k, r, [x, y, z], rad(eixo), sol);
    const f = rad(lat);
    k.torus(Math.max(0.6, r * 1.02 * Math.cos(f)), 0.9, palette.yellow, {
      to: globoEixo,
      at: [0, 0, r * 1.02 * Math.sin(f)],
      look: 'glow',
    });
    k.label('N', [0, 0, r * 1.4 + 6], { to: globoEixo, size: 9 });
    return (t) => {
      gira.rotation.z = t * 0.8;
    };
  },
};

const SINODICO = 29.53;
const faseDe = (idade) => {
  const f = idade / SINODICO;
  if (f < 0.02 || f > 0.98) return 'Lua nova';
  if (f < 0.235) return 'Crescente côncava';
  if (f <= 0.265) return 'Quarto crescente';
  if (f < 0.48) return 'Crescente gibosa';
  if (f <= 0.52) return 'Lua cheia';
  if (f < 0.735) return 'Minguante gibosa';
  if (f <= 0.765) return 'Quarto minguante';
  return 'Minguante côncava';
};
const lua = {
  id: 'cam-lua',
  name: 'Fases da Lua',
  words: 'lua nova cheia crescente minguante terra sol eclipse mês sinódico astronomia',
  icon: 'M19 14.5A8 8 0 1 1 9.5 5a6.5 6.5 0 0 0 9.5 9.5M17 3v4M15 5h4',
  params: [
    { key: 'idade', label: 'Dias desde a lua nova', unit: 'd', min: 0, max: 29.5, step: 0.1, value: 4.5 },
    {
      key: 'de',
      label: 'Observador',
      options: [
        ['sul', 'Hemisfério sul'],
        ['norte', 'Hemisfério norte'],
      ],
      value: 'sul',
    },
  ],
  readings({ idade }) {
    const f = idade / SINODICO,
      h = (12 + 24 * f) % 24;
    return [
      ['Fase', faseDe(idade)],
      ['Parte iluminada', num(((1 - Math.cos(2 * Math.PI * f)) / 2) * 100) + ' %'],
      ['Ângulo com o Sol', num(Math.min(f, 1 - f) * 360) + '°'],
      ['Mais alta no céu', `perto das ${Math.round(h) % 24} h`],
    ];
  },
  model:
    'Parte iluminada = (1 − cos ψ)/2, com ψ = 360° · idade/29,53 d e movimento uniforme. A órbita real é inclinada 5°, por isso não há eclipse todo mês. Fora de escala.',
  build(k, { idade, de }) {
    const z = 24,
      R = 76,
      psi = (idade / SINODICO) * 2 * Math.PI,
      // O Sol está em −X e a Lua anda no sentido anti-horário, vista do norte.
      em = (a) => [-R * Math.cos(a), -R * Math.sin(a), z];
    const { T } = k,
      meia = (r, at, lado, cor, look) => {
        const g = new T.SphereGeometry(r, 36, 18, 0, Math.PI * 2, 0, Math.PI / 2).rotateZ((lado * Math.PI) / 2);
        return k.mesh(g, cor, { at, look });
      },
      bolinha = (r, at) => {
        meia(r, at, 1, '#efe6cf', 'matte');
        meia(r, at, -1, '#2b3446', 'matte');
      };
    fios(k, [faixa(97, (i) => em((i * Math.PI) / 48))], palette.steel, {
      r: 0.6,
      look: 'matte',
      pontas: [0.06, 0.56],
      ponta: 7,
    });
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4;
      if (Math.abs(Math.sin((a - psi) / 2)) > 0.14) bolinha(5, em(a));
    }
    bolinha(11, em(psi));
    globo(k, 17, [0, 0, z], rad(23.4), [-1, 0, 0]);
    fios(k, tracos([0, 0, z], em(psi), 4, 4), palette.dark, { r: 0.5, look: 'matte' });
    const raios = [-60, -30, 0, 30, 60].map((y) => [
      [-146, y, z],
      [-104, y, z],
    ]);
    fios(k, raios, palette.orange, { r: 1.1, pontas: [0.93], ponta: 9 });
    k.label('Luz do Sol', [-125, -84, z], { size: 10 });
    k.box(86, 3, 100, palette.dark, { at: [0, 97.5, 72], round: 1 });
    for (const s of [-30, 30]) k.box(5, 12, 24, palette.dark, { at: [s, 97, 12] });
    k.panel(
      80,
      94,
      (ctx, w, _h) => {
        const s = w / 80,
          cx = w / 2,
          cy = 40 * s,
          r = 29 * s,
          cresce = psi <= Math.PI,
          // No norte, a Lua crescente acende pela direita; no sul, pela esquerda.
          dir = cresce === (de === 'norte') ? 1 : -1;
        ctx.fillStyle = '#39445a';
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, 7);
        ctx.fill();
        ctx.fillStyle = '#f4ecd6';
        ctx.beginPath();
        for (let i = 0; i <= 60; i++) {
          const a = -Math.PI / 2 + (i * Math.PI) / 60;
          ctx.lineTo(cx + dir * r * Math.cos(a), cy + r * Math.sin(a));
        }
        for (let i = 60; i >= 0; i--) {
          const a = -Math.PI / 2 + (i * Math.PI) / 60;
          ctx.lineTo(cx + dir * r * Math.cos(a) * Math.cos(psi), cy + r * Math.sin(a));
        }
        ctx.fill();
        ctx.save();
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, 7);
        ctx.clip();
        ctx.fillStyle = '#00000024';
        const v = de === 'norte' ? 1 : -1;
        for (const [x, y, q] of [
          [-10, -11, 8],
          [5, -12, 6],
          [12, -4, 7],
          [-15, 2, 7],
          [-4, 14, 4],
        ]) {
          ctx.beginPath();
          ctx.arc(cx + v * x * s, cy + v * y * s, q * s, 0, 7);
          ctx.fill();
        }
        ctx.restore();
        ctx.fillStyle = '#ffffff';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.font = `700 ${7 * s}px system-ui, sans-serif`;
        ctx.fillText(faseDe(idade), cx, 78 * s);
        ctx.fillStyle = '#b8c6dc';
        ctx.font = `500 ${5 * s}px system-ui, sans-serif`;
        ctx.fillText('vista do hemisfério ' + de, cx, 87 * s);
      },
      { at: [0, 95.8, 72], background: '#101a2e' },
    );
  },
};

export default {
  id: 'campos',
  name: 'Campos e luz',
  icon: 'M13 2L5 13h6l-1 9l9-12h-6z',
  groups: [
    { name: 'Eletricidade', parts: [cargas, capacitor, graaff] },
    { name: 'Magnetismo', parts: [ima, fio, solenoide, lorentz, inducao] },
    { name: 'Luz e óptica', parts: [ondaEM, refracao, prisma, imagem, fendas] },
    { name: 'Moderna e astronomia', parts: [bohr, fotoeletrico, kepler, estacoes, lua] },
  ],
  scenes: [
    {
      id: 'cam-cena-cargas',
      name: 'Linhas de campo elétrico',
      hint: 'De uma carga ao dipolo',
      build({ part, step }) {
        const a = part('cam-cargas', { size: 140, params: { q1: 2, q2: 0 } });
        const geral = { turn: -18, tilt: 58, zoom: 108, pan: [0, 0] };
        const detalhe = { turn: -18, tilt: 72, zoom: 150, pan: [0, 0.15] };
        step('1. Uma carga', geral, [], {
          badge: 'q₁ = +2 nC',
          note: 'A esfera vermelha é a carga positiva; as linhas de campo partem dela e se espalham pelo espaço.',
        });
        step('2. Dipolo elétrico', detalhe, [[a, { q2: -2 }]], {
          badge: 'F = 5,62 µN · atração',
          focus: [a],
          note: 'Na região entre as esferas, as linhas ligam a carga positiva à negativa; as forças apontam uma para a outra.',
        });
        step('3. Mesmo sinal', detalhe, [[a, { q2: 2, forcas: true }]], {
          badge: 'F = 5,62 µN · repulsão',
          focus: [a],
          note: 'Entre as duas cargas positivas, as linhas se afastam; as setas de força apontam para fora.',
        });
      },
    },
    {
      id: 'cam-cena-inducao',
      name: 'Como nasce a corrente induzida',
      hint: 'Só a variação do fluxo conta',
      build({ part, pin, step }) {
        const a = part('cam-inducao', { size: 104, params: { mov: 'parado', N: 100 } });
        pin('Galvanômetro', a, [110, -17, 60], [20, -50], '#4053bb', [0, 1, 2, 3]);
        const geral = { turn: -14, tilt: 58, zoom: 108, pan: [0, 0] };
        const detalhe = { turn: -14, tilt: 70, zoom: 155, pan: [0, 0.08] };
        step('1. Ímã parado', geral, [], {
          badge: 'εmáx = 0 mV',
          note: 'O ímã e a bobina estão parados; observe o ponteiro do galvanômetro em zero.',
        });
        step('2. Mover o ímã', detalhe, [[a, { mov: 'move' }]], {
          badge: 'εmáx = 68,8 mV',
          focus: [a],
          note: 'A agulha do galvanômetro oscila quando o ímã vai e volta: a variação do fluxo gera fem de pico de 68,8 mV.',
        });
        step('3. Mais espiras', detalhe, [[a, { mov: 'move', N: 300 }]], {
          badge: 'εmáx = 206 mV',
          focus: [a],
          note: 'A bobina passa de 100 para 300 espiras; a mesma oscilação do ponteiro corresponde agora a 206 mV de pico.',
        });
        step('4. Inverter o polo', detalhe, [[a, { mov: 'move', N: 300, polo: 'sul' }]], {
          badge: 'εmáx = 206 mV · sinal invertido',
          focus: [a],
          note: 'Com o polo sul voltado para a bobina, a fem mantém 206 mV de pico e a agulha inverte o sentido.',
        });
      },
    },
    {
      id: 'cam-cena-reflexao',
      name: 'Da refração à reflexão total',
      hint: 'O ângulo limite do vidro',
      build({ part, step }) {
        const a = part('cam-refracao', { size: 118, params: { n1: 'vidro', n2: 'ar', ang: 30 } });
        const geral = { turn: -10, tilt: 58, zoom: 105, pan: [0, 0] };
        const detalhe = { turn: -10, tilt: 78, zoom: 145, pan: [0, 0.16] };
        step('1. Atravessa a interface', geral, [], {
          badge: 'θ = 30° < θc = 41,1°',
          note: 'No encontro dos meios, parte do raio sai do vidro para o ar; o ângulo incidente é menor que o limite.',
        });
        step('2. Perto do ângulo limite', detalhe, [[a, { n1: 'vidro', n2: 'ar', ang: 41 }]], {
          badge: 'θinc = 41° · θrefr = 85,7°',
          focus: [a],
          note: 'Observe o raio no ar, quase paralelo à interface: θinc = 41° e θrefr = 85,7°.',
        });
        step('3. Reflexão total', detalhe, [[a, { n1: 'vidro', n2: 'ar', ang: 60 }]], {
          badge: 'θinc = 60° > θc = 41,1°',
          focus: [a],
          note: 'Acima do ângulo limite, não há raio transmitido no ar; o raio refletido retorna pelo vidro.',
        });
      },
    },
    {
      id: 'cam-cena-lente',
      name: 'Do projetor à lupa',
      hint: 'Aproxime o objeto da lente',
      build({ part, step }) {
        const a = part('cam-imagem', { size: 118, params: { f: 10, p: 15, h: 8 } });
        const geral = { turn: -8, tilt: 58, zoom: 108, pan: [0, 0] };
        const detalhe = { turn: -8, tilt: 76, zoom: 150, pan: [0, 0.05] };
        step('1. Projetor', geral, [], {
          badge: 'p = 15 cm · q = 30 cm · A = −2',
          note: 'A seta invertida à direita da lente é a imagem real: fica a 30 cm e tem o dobro da altura do objeto.',
        });
        step('2. Objeto no foco', detalhe, [[a, { p: 10 }]], {
          badge: 'p = f = 10 cm · q → ∞',
          focus: [a],
          note: 'Com o objeto sobre o foco, os raios saem paralelos da lente; a imagem fica no infinito.',
        });
        step('3. Lupa', detalhe, [[a, { p: 5 }]], {
          badge: 'p = 5 cm · q = −10 cm · A = +2',
          focus: [a],
          note: 'Com o objeto entre a lente e o foco, veja o prolongamento tracejado: a imagem virtual fica direita e ampliada.',
        });
      },
    },
    {
      id: 'cam-cena-fotoeletrico',
      name: 'Um fóton para cada elétron',
      hint: 'Fótons energéticos liberam elétrons',
      build({ part, step }) {
        const a = part('cam-fotoeletrico', { size: 110, params: { lambda: 650, I: 100, V: 0 } });
        const geral = { turn: -14, tilt: 58, zoom: 105, pan: [0, 0] };
        const detalhe = { turn: -14, tilt: 72, zoom: 145, pan: [0, 0.06] };
        step('1. Fótons vermelhos', geral, [], {
          badge: 'Eγ = 1,91 eV < φ = 2,3 eV',
          note: 'Na placa de potássio, os fótons de 650 nm não liberam elétrons: 1,91 eV fica abaixo de φ = 2,3 eV.',
        });
        step('2. Fótons violetas', detalhe, [[a, { lambda: 400, I: 20 }]], {
          badge: 'Eγ = 3,10 eV > φ = 2,3 eV',
          focus: [a],
          note: 'A luz de 400 nm supera a função trabalho; observe elétrons saindo da placa e a corrente em 20%.',
        });
        step('3. Mais fótons', detalhe, [[a, { lambda: 400, I: 100 }]], {
          badge: '20% → 100%',
          focus: [a],
          note: 'Com mais fótons por segundo, a corrente indicada sobe de 20% para 100%; cada fóton continua com 3,10 eV.',
        });
      },
    },
    {
      id: 'cam-cena-estacoes',
      name: 'Por que há estações',
      hint: 'O eixo mantém a inclinação',
      build({ part, step }) {
        const a = part('cam-estacoes', { size: 124, params: { dia: 355 } });
        const geral = { turn: -22, tilt: 58, zoom: 105, pan: [0, 0] };
        const detalhe = { turn: -22, tilt: 68, zoom: 140, pan: [0, 0] };
        step('1. Verão no sul', geral, [], {
          badge: '21 de dezembro',
          note: 'Em 21 de dezembro, observe o eixo inclinado para o Sol: o hemisfério sul recebe luz mais direta.',
        });
        step('2. Inverno no sul', detalhe, [[a, { dia: 172 }]], {
          badge: '21 de junho',
          focus: [a],
          note: 'Em 21 de junho, o eixo mantém a direção; o hemisfério sul fica inclinado para longe do Sol e tem inverno.',
        });
        step('3. Eixo sem inclinação', detalhe, [[a, { dia: 172, eixo: 0 }]], {
          focus: [a],
          note: 'Com o eixo vertical, os dois hemisférios recebem iluminação equivalente; a duração do dia é 12 h e não há estações.',
        });
      },
    },
  ],
};
