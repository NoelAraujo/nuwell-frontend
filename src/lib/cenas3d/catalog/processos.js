import { num, palette } from './kit.js';

const g = 9.8;
const { PI, sin, cos, sqrt, exp, log, min, max, abs, round, floor } = Math;
const clamp = (x, a, b) => min(b, max(a, x)),
  lerp = (a, b, t) => a + (b - a) * t,
  frac = (x) => x - floor(x),
  times = (n, f) => Array.from({ length: n }, (_, i) => f(i)),
  pct = (x, d = 3) => num(100 * x, d) + ' %';
/** Número pseudoaleatório fixo para o par (i, j): a peça sai igual em toda montagem. */
const chance = (i, j = 0) => frac(sin(i * 12.9898 + j * 78.233 + 1) * 43758.5453);

// Cores com significado constante nesta disciplina.
const HEAT = ['#2b6fd6', '#7db4e8', '#f5b07a', '#e0433f'],
  REACTION = [palette.yellow, '#6fae62', palette.teal];
function mix(k, stops, t) {
  const p = clamp(t, 0, 1) * (stops.length - 1),
    i = min(floor(p), stops.length - 2);
  return '#' + new k.T.Color(stops[i]).lerp(new k.T.Color(stops[i + 1]), p - i).getHexString();
}

/** Arredonda os cantos de uma linha quebrada, como as curvas de uma tubulação. */
function bend(points, R = 13) {
  const out = [points[0]];
  for (let i = 1; i < points.length - 1; i++) {
    const p = points[i],
      toward = (q) => {
        const d = Math.hypot(...q.map((c, j) => c - p[j])),
          r = min(R, d * 0.48);
        return p.map((c, j) => c + ((q[j] - c) * r) / d);
      };
    const a = toward(points[i - 1]),
      b = toward(points[i + 1]);
    for (let s = 0; s <= 5; s++) {
      const u = s / 5;
      out.push(p.map((c, j) => (1 - u) ** 2 * a[j] + 2 * u * (1 - u) * c + u * u * b[j]));
    }
  }
  return [...out, points.at(-1)];
}
/** Posição ao longo de uma linha quebrada, de 0 a 1 por comprimento. */
function track(points) {
  const at = [0];
  for (let i = 1; i < points.length; i++)
    at.push(at[i - 1] + Math.hypot(...points[i].map((c, j) => c - points[i - 1][j])));
  const total = at.at(-1);
  const find = (s) => {
    const d = clamp(s, 0, 1) * total;
    let i = 1;
    while (i < at.length - 1 && at[i] < d) i++;
    const u = (d - at[i - 1]) / (at[i] - at[i - 1] || 1);
    return points[i].map((c, j) => lerp(points[i - 1][j], c, u));
  };
  find.length_ = total;
  return find;
}
/** Tubo translúcido com o fluido em movimento. Devolve move(t). */
function pipe(k, points, color, { r = 6, speed = 32, gap = 20, opacity = 0.5 } = {}) {
  const path = bend(points, r * 2.2),
    at = track(path),
    n = clamp(round(at.length_ / gap), 1, 40);
  k.tube(path, r, color, { smooth: false, sides: 14, opacity });
  const spots = (t) => times(n, (i) => at(frac(i / n + (t * speed) / at.length_)));
  const balls = k.dots(spots(0), r * 0.42, color);
  return (t) => balls.place(spots(t));
}
/** Flange com a face externa em `at`, voltada para `dir` (±x, ±y ou ±z). */
function flange(k, at, dir, { r = 11, color = palette.steel } = {}) {
  const axis = 'xyz'[dir.findIndex((c) => c)],
    back = (d) => at.map((c, i) => c - dir[i] * d);
  k.cylinder(r, 3, color, { at: back(1.5), axis, look: 'metal', sides: 28 });
  const i = 'xyz'.indexOf(axis);
  k.dots(
    times(6, (n) => {
      const p = back(3.6),
        a = (n * PI) / 3;
      p[(i + 1) % 3] += (r - 2.4) * cos(a);
      p[(i + 2) % 3] += (r - 2.4) * sin(a);
      return p;
    }),
    1.2,
    palette.dark,
  );
}
/** Pés verticais em volta do eixo, com sapatas. */
function feet(k, r, h, [x, y] = [0, 0], n = 4, start = PI / 4) {
  for (let i = 0; i < n; i++) {
    const a = start + (i * 2 * PI) / n,
      p = [x + r * cos(a), y + r * sin(a)];
    k.rod([...p, 0], [...p, h], 2.4, palette.steel, { look: 'metal' });
    k.cylinder(4.5, 2, palette.dark, { at: [...p, 1], sides: 20 });
  }
}
/** Berço para vaso horizontal de raio `r` com eixo em x e altura z. */
function saddle(k, x, z, r, w = 9) {
  const outline = [
    [-r * 0.85, 0],
    [r * 0.85, 0],
    ...times(13, (i) => {
      const a = lerp(-0.2, -PI + 0.2, i / 12);
      return [r * cos(a), z + r * sin(a)];
    }),
  ];
  const node = k.prism(outline, w, palette.steel, { plane: 'xz', at: [x, 0, 0], look: 'metal' });
  node.rotation.z = PI / 2;
}
/** Estrutura metálica que levanta um equipamento. */
function frame(k, w, d, h, x = 0) {
  if (h < 1) return;
  for (const i of [-1, 1])
    for (const j of [-1, 1]) {
      k.box(5, 5, h - 4, palette.steel, { at: [x + i * (w / 2 - 4), j * (d / 2 - 4), (h - 4) / 2], look: 'metal' });
      k.rod([x + i * (w / 2 - 4), j * (d / 2 - 4), 4], [x - i * (w / 2 - 4), j * (d / 2 - 4), h - 6], 1, palette.steel);
    }
  k.box(w, d, 4, palette.dark, { at: [x, 0, h - 2] });
}
/** Gráfico em um quadro com pés. `z` é a altura do centro. */
function board(k, [x, y, z], w, h, spec) {
  // O fundo fica a 2 unidades do gráfico: mais perto, os dois disputam a profundidade e aparecem listras.
  k.box(w + 6, 2.4, h + 6, palette.dark, { at: [x, y + 3.2, z] });
  for (const i of [-1, 1]) {
    k.box(4, 3, z - h / 2, palette.dark, { at: [x + i * w * 0.34, y + 3.2, (z - h / 2) / 2] });
    k.box(6, 26, 3, palette.dark, { at: [x + i * w * 0.34, y + 3.2, 1.5] });
  }
  return k.chart(w, h, spec, { at: [x, y, z] });
}
/** Limita a frequência de atualização de gráficos e textos. */
function slowly(fn, rate = 10) {
  let last = null;
  return (t) => {
    const now = floor(t * rate);
    if (now !== last) fn(t);
    last = now;
  };
}
const curve = (f, a, b, n = 60) => times(n + 1, (i) => [lerp(a, b, i / n), f(lerp(a, b, i / n))]);
const grafico = { key: 'grafico', label: 'Mostrar gráfico', value: true };

/* ---------- Equipamentos ---------- */

const TANK = { H: 2, scale: 50, Cd: 0.62, span: 600 };
/** Vazão de saída em L/s para o nível h (m). */
function tankOut({ saida, Qs, d, Qe }, h) {
  if (saida === 'gravidade') return 1000 * TANK.Cd * ((PI * (d / 1000) ** 2) / 4) * sqrt(2 * g * max(h, 0));
  return h > 0 ? Qs : min(Qs, Qe);
}
function tankRun(v) {
  const levels = [v.h0];
  let h = v.h0,
    full = null,
    empty = null;
  for (let s = 1; s <= TANK.span; s++) {
    for (let j = 0; j < 4; j++) h = clamp(h + ((v.Qe - tankOut(v, h)) / 1000 / v.A) * 0.25, 0, TANK.H);
    if (full == null && h >= TANK.H && levels.at(-1) < TANK.H) full = s;
    if (empty == null && h <= 0 && levels.at(-1) > 0) empty = s;
    levels.push(h);
  }
  return { levels, full, empty };
}
/** Casco aberto, água e nível. Devolve setLevel(0 a 1). */
function vessel(k, x, zb, R, H) {
  const z = zb + H / 2;
  k.cylinder(R + 4, 4, palette.steel, { at: [x, 0, zb - 2], look: 'metal' });
  k.cylinder(R + 1.2, H, '#6f9cc4', { at: [x, 0, z], open: true, opacity: 0.2, sides: 56 });
  for (const s of [0, 1]) k.torus(R + 1.2, 1.6, palette.steel, { at: [x, 0, zb + s * H], look: 'metal' });
  for (let i = 1; i < 4; i++)
    k.torus(R + 1.4, 0.45, palette.dark, { at: [x, 0, zb + (i * H) / 4], arc: PI / 4 }).rotation.z = -PI * 0.62;
  const water = k.cylinder(R, 1, palette.water, { at: [x, 0, zb], opacity: 0.72, sides: 56 }),
    top = k.cylinder(R - 0.4, 0.8, '#8fd0f2', { at: [x, 0, zb], opacity: 0.9, sides: 56 });
  return (level) => {
    const h = max(0.02, level) * H;
    water.scale.z = h;
    water.position.z = zb + h / 2;
    top.position.z = zb + h;
  };
}
const tanque = {
  id: 'pro-tanque',
  name: 'Tanque com nível',
  words: 'balanço de massa reservatório enchimento esvaziamento torricelli acúmulo transiente',
  icon: 'M6 5v14h12V5M6 11c2-2 4 2 6 0s4 2 6 0M2 4h5M18 17h4',
  size: 80,
  still: 8,
  params: [
    { key: 'Qe', label: 'Vazão de entrada', unit: 'L/s', min: 0, max: 20, step: 0.1, value: 8 },
    {
      key: 'saida',
      label: 'Saída',
      options: [
        ['gravidade', 'Por gravidade'],
        ['bomba', 'Vazão fixa'],
      ],
      value: 'gravidade',
    },
    {
      key: 'd',
      label: 'Diâmetro do orifício',
      unit: 'mm',
      min: 10,
      max: 100,
      step: 1,
      value: 55,
      when: (v) => v.saida === 'gravidade',
    },
    {
      key: 'Qs',
      label: 'Vazão de saída',
      unit: 'L/s',
      min: 0,
      max: 20,
      step: 0.1,
      value: 5,
      when: (v) => v.saida === 'bomba',
    },
    { key: 'A', label: 'Área da base', unit: 'm²', min: 1, max: 4, step: 0.1, value: 2 },
    { key: 'h0', label: 'Nível inicial', unit: 'm', min: 0, max: 2, step: 0.05, value: 0.2 },
    { key: 'base', label: 'Altura do suporte', unit: 'un.', min: 0, max: 150, step: 25, value: 0 },
    grafico,
  ],
  readings(v) {
    const { levels, full, empty } = tankRun(v),
      out = tankOut(v, v.h0),
      rate = v.Qe - out;
    const list = [
      ['Saída no início', num(out) + ' L/s'],
      ['Acúmulo no início', num(abs(rate) < 1e-9 ? 0 : rate) + ' L/s'],
      ['Nível em 10 min', num(levels.at(-1)) + ' m'],
    ];
    if (v.saida === 'gravidade') {
      const heq = (v.Qe / tankOut(v, 1)) ** 2;
      list.push(['Nível de equilíbrio', heq > TANK.H ? num(heq) + ' m (transborda)' : num(heq) + ' m']);
    }
    if (full) list.push(['Enche em', num(full / 60) + ' min']);
    else if (empty) list.push(['Esvazia em', num(empty / 60) + ' min']);
    return list;
  },
  model: (v) =>
    `A·dh/dt = Qₑ − Qₛ${v.saida === 'gravidade' ? ', com Qₛ = C·a·√(2gh) e C = 0,62' : ''}; densidade constante e tanque de 2 m de altura. A animação mostra 10 min em 20 s e recomeça.`,
  build(k, v) {
    const { levels } = tankRun(v),
      b = v.base,
      zb = 40 + b,
      R = sqrt(v.A / PI) * TANK.scale,
      H = TANK.H * TANK.scale;
    frame(k, 2 * R + 14, 2 * R + 14, b);
    if (b < 1) feet(k, R - 3, zb - 4);
    else k.cylinder(R - 2, 36, palette.dark, { at: [0, 0, b + 18], top: R - 1 });
    const setLevel = vessel(k, 0, zb, R, H),
      xi = -R * 0.45;
    const inflow = pipe(
      k,
      [
        [-75, 0, 150 + b],
        [xi, 0, 150 + b],
        [xi, 0, 136 + b],
      ],
      palette.water,
      { speed: v.Qe && 12 + 4 * v.Qe },
    );
    const outflow = pipe(
      k,
      [
        [R, 0, 50 + b],
        [75, 0, 50 + b],
      ],
      palette.water,
      { speed: 34 },
    );
    flange(k, [-75, 0, 150 + b], [-1, 0, 0]);
    flange(k, [75, 0, 50 + b], [1, 0, 0]);
    const jet = k.cylinder(0.8 + 0.8 * sqrt(v.Qe), 1, '#5fb4e6', { at: [xi, 0, 0], opacity: 0.8, sides: 16 });
    jet.visible = v.Qe > 0;
    const points = levels.filter((_, i) => i % 10 === 0).map((h, i) => [i / 6, h]);
    const spec = {
      x: [0, 10],
      y: [0, 2],
      xlabel: 'tempo (min)',
      ylabel: 'nível (m)',
      series: [{ points, color: palette.water, fill: true }],
    };
    const plot = v.grafico && board(k, [155, 0, 95 + b], 130, 100, spec);
    const now = (t) => ((t % 20) / 20) * TANK.span,
      mark = plot ? slowly((t) => plot.plot({ marks: [{ at: [now(t) / 60, levels[floor(now(t))]] }] })) : null;
    // A fase da saída acumula a vazão, para o fluido parar quando o tanque seca.
    let phase = 0;
    return (t, dt) => {
      const h = levels[floor(now(t))];
      setLevel(h / TANK.H);
      const low = zb + (h / TANK.H) * H,
        high = 137 + b;
      jet.scale.z = max(0.1, high - low);
      jet.position.z = (high + low) / 2;
      inflow(v.Qe ? t : 0);
      phase += dt * min(2, tankOut(v, h) / 8);
      outflow(phase);
      mark?.(t);
    };
  },
};

/** Reação A → B em fase líquida, com os mesmos dados no CSTR e no PFR para permitir comparar. */
const KIN = { k25: 0.02, Ea: 50000 };
const rateK = (T) => KIN.k25 * exp((-KIN.Ea / 8.314) * (1 / (T + 273.15) - 1 / 298.15));
function conversion({ V, Q, T, n, C0 }, kind) {
  const kt = (rateK(T) * V) / Q,
    m = kt * C0;
  if (n === '1') return kind === 'cstr' ? kt / (1 + kt) : 1 - exp(-kt);
  // Segunda ordem no CSTR: m(1−X)² = X. A forma abaixo evita a diferença de números próximos.
  return kind === 'cstr' ? (2 * m) / (2 * m + 1 + sqrt(1 + 4 * m)) : m / (1 + m);
}
const reactorParams = [
  { key: 'Q', label: 'Vazão', unit: 'L/min', min: 10, max: 200, step: 1, value: 50 },
  { key: 'V', label: 'Volume útil', unit: 'L', min: 100, max: 2000, step: 10, value: 1000 },
  { key: 'T', label: 'Temperatura', unit: '°C', min: 20, max: 90, step: 1, value: 50 },
  {
    key: 'n',
    label: 'Ordem da reação',
    options: [
      ['1', 'Primeira ordem'],
      ['2', 'Segunda ordem'],
    ],
    value: '1',
  },
  { key: 'C0', label: 'Concentração de A na entrada', unit: 'mol/L', min: 0.2, max: 3, step: 0.1, value: 1 },
];
const reactorReadings = (v, kind) => {
  const X = conversion(v, kind);
  return [
    ['Conversão de A', pct(X)],
    ['Tempo espacial V/Q', num(v.V / v.Q) + ' min'],
    ['k na temperatura', num(rateK(v.T)) + (v.n === '1' ? ' min⁻¹' : ' L/(mol·min)')],
    ['Cₐ na saída', num(v.C0 * (1 - X)) + ' mol/L'],
    ['Produção de B', num(v.Q * v.C0 * X) + ' mol/min'],
  ];
};
/** Gráfico de Levenspiel: a área destacada é V/Fₐ₀, o volume por vazão molar de A. */
function levenspiel(v, kind) {
  const X = conversion(v, kind),
    n = +v.n,
    inverse = (x) => 1 / (rateK(v.T) * (v.C0 * (1 - x)) ** n),
    // A escala usa a conversão do PFR, maior: assim os dois gráficos ficam comparáveis.
    top = max(8 * inverse(0), 1.25 * inverse(conversion(v, 'pfr')));
  const area =
    kind === 'cstr'
      ? [
          [0, inverse(X)],
          [X, inverse(X)],
          [X, 0],
        ]
      : curve(inverse, 0, X);
  return {
    x: [0, 1],
    y: [0, top],
    xlabel: 'conversão X',
    ylabel: '1/(−rₐ)  (L·min/mol)',
    title: 'Área = V/Fₐ₀',
    series: [
      { points: area, color: palette.teal, fill: true, width: 2.5 },
      { points: curve(inverse, 0, 0.995, 120), color: palette.dark },
    ],
    marks: [{ at: [X, inverse(X)], text: 'X = ' + num(X, 2), color: palette.teal }],
  };
}
const cstr = {
  id: 'pro-cstr',
  name: 'Reator CSTR',
  words: 'tanque agitado contínuo mistura perfeita conversão cinética levenspiel camisa reator químico',
  icon: 'M6 7h12v9a5 4 0 0 1 -5 4h-2a5 4 0 0 1 -5 -4zM12 2v13M8 15h8M10 2h4M3 10h3M18 17h3',
  still: 2,
  params: [...reactorParams, grafico],
  readings: (v) => reactorReadings(v, 'cstr'),
  model: (v) =>
    `V = Fₐ₀·X/(−rₐ), com −rₐ = k·Cₐ${v.n === '1' ? '' : '²'} e Arrhenius (k = 0,02 a 25 °C, Eₐ = 50 kJ/mol). Mistura perfeita, regime permanente, isotérmico e líquido de densidade constante.`,
  build(k, v) {
    const X = conversion(v, 'cstr'),
      tone = mix(k, REACTION, X),
      heat = mix(k, HEAT, (v.T - 20) / 70);
    feet(k, 47, 62);
    for (let i = 0; i < 4; i++) {
      const a = PI / 4 + (i * PI) / 2;
      k.box(10, 5, 4, palette.steel, { at: [43 * cos(a), 43 * sin(a), 62], look: 'metal' }).rotation.z = a;
    }
    const shell = [
      [0, 38],
      [18, 40],
      [30, 46],
      [36, 56],
      [36, 118],
    ];
    k.lathe(shell, '#6f9cc4', { opacity: 0.22 });
    k.lathe(
      [
        [36, 120],
        [32, 127],
        [20, 132],
        [0, 134],
      ],
      palette.steel,
      { look: 'metal' },
    );
    k.cylinder(41, 4, palette.steel, { at: [0, 0, 119], look: 'metal' });
    k.lathe(
      [
        [0, 39.5],
        [17, 41.5],
        [28, 47.5],
        [34, 57],
        [34, 104],
        [0, 104],
      ],
      tone,
      { opacity: 0.5 },
    );
    k.lathe(
      [
        [36.5, 52],
        [42, 55],
        [42, 97],
        [36.5, 100],
      ],
      heat,
      { opacity: 0.3 },
    );
    for (const z of [53, 99]) k.torus(39.5, 2, palette.steel, { at: [0, 0, z], look: 'metal' });
    k.box(20, 20, 9, palette.dark, { at: [0, 0, 138] });
    k.cylinder(10, 28, palette.blue, { at: [0, 0, 157] });
    k.cylinder(8, 4, palette.dark, { at: [0, 0, 173] });
    const shaft = k.group();
    k.rod([0, 0, 58], [0, 0, 134], 1.8, palette.steel, { look: 'metal', to: shaft });
    for (const z of [62, 84]) {
      k.cylinder(8, 2, palette.steel, { at: [0, 0, z], look: 'metal', to: shaft });
      for (let i = 0; i < 6; i++) {
        const a = (i * PI) / 3;
        k.box(9, 1.6, 8, palette.dark, { at: [12 * cos(a), 12 * sin(a), z], to: shaft }).rotation.z = a;
      }
    }
    const moves = [
      pipe(
        k,
        [
          [-75, 0, 125],
          [-25, 0, 125],
          [-25, 0, 108],
        ],
        palette.yellow,
        { r: 5 },
      ),
      pipe(
        k,
        [
          [0, 0, 39],
          [0, 0, 25],
          [75, 0, 25],
        ],
        tone,
      ),
      pipe(
        k,
        [
          [-75, 0, 75],
          [-42, 0, 75],
        ],
        heat,
        { r: 4 },
      ),
      pipe(
        k,
        [
          [42, 0, 75],
          [75, 0, 75],
        ],
        heat,
        { r: 4 },
      ),
    ];
    flange(k, [-75, 0, 125], [-1, 0, 0], { r: 10 });
    flange(k, [75, 0, 25], [1, 0, 0]);
    flange(k, [-75, 0, 75], [-1, 0, 0], { r: 8 });
    flange(k, [75, 0, 75], [1, 0, 0], { r: 8 });
    // A fração de partículas da cor do produto é a conversão.
    const n = 70,
      seed = times(n, (i) => [sqrt(chance(i, 1)) * 14 + 17, chance(i, 2) * 2 * PI, chance(i, 3) * 40 + 60]);
    const balls = k.dots(
      seed.map(() => [0, 0, 0]),
      1.7,
      '',
      { colors: times(n, (i) => ((i * 0.618) % 1 < X ? palette.teal : palette.yellow)) },
    );
    if (v.grafico) board(k, [155, 0, 90], 140, 112, levenspiel(v, 'cstr'));
    return (t) => {
      shaft.rotation.z = t * 5;
      moves.forEach((m) => m(t));
      balls.place(seed.map(([r, a, z], i) => [r * cos(a + t * 1.6), r * sin(a + t * 1.6), z + 6 * sin(t * 1.3 + i)]));
    };
  },
};

const pfr = {
  id: 'pro-pfr',
  name: 'Reator tubular PFR',
  words: 'fluxo pistonado tubular perfil concentração conversão reator químico plug flow',
  icon: 'M3 9h18v6H3zM8 9v6M12 9v6M16 9v6M1 12h2M21 12h2',
  still: 2,
  params: [
    ...reactorParams,
    {
      key: 'ver',
      label: 'Gráfico',
      options: [
        ['perfil', 'Perfil ao longo do reator'],
        ['levenspiel', 'Levenspiel'],
        ['nada', 'Sem gráfico'],
      ],
      value: 'perfil',
    },
  ],
  readings: (v) => reactorReadings(v, 'pfr'),
  model: (v) =>
    `dFₐ/dV = rₐ, com −rₐ = k·Cₐ${v.n === '1' ? '' : '²'} e Arrhenius (k = 0,02 a 25 °C, Eₐ = 50 kJ/mol). Fluxo pistonado, sem mistura axial, isotérmico e líquido de densidade constante.`,
  build(k, v) {
    const L = 200,
      R = 16,
      z = 50,
      at = (u) => conversion({ ...v, V: max(v.V * u, 1e-6) }, 'pfr');
    k.cylinder(R + 2, L, '#6f9cc4', { at: [0, 0, z], axis: 'x', open: true, opacity: 0.2 });
    for (const x of [-1, 1]) {
      k.cylinder(R + 6, 5, palette.steel, { at: [x * (L / 2 + 2.5), 0, z], axis: 'x', look: 'metal' });
      k.cylinder(x < 0 ? 6 : R + 2, 9, palette.steel, {
        at: [x * (L / 2 + 9.5), 0, z],
        axis: 'x',
        top: x < 0 ? R + 2 : 6,
        look: 'metal',
      });
      saddle(k, x * 62, z, R + 3);
      k.torus(R + 2.4, 1.6, palette.steel, { at: [x * 62, 0, z], axis: 'x', look: 'metal' });
      flange(k, [x * 125, 0, z], [x, 0, 0]);
    }
    const tone = times(41, (i) => mix(k, REACTION, at(i / 40)));
    k.surface((u, w) => [(u - 0.5) * L, -R * cos(2 * PI * w), z + R * sin(2 * PI * w)], '', {
      nu: 40,
      nv: 24,
      opacity: 0.62,
      colors: (u) => tone[round(u * 40)],
    });
    const inlet = pipe(
        k,
        [
          [-125, 0, z],
          [-L / 2 - 12, 0, z],
        ],
        tone[0],
      ),
      outlet = pipe(
        k,
        [
          [L / 2 + 12, 0, z],
          [125, 0, z],
        ],
        tone[40],
      );
    // Cada disco de partículas é um "pistão": todas avançam com a mesma velocidade.
    const ring = times(6, (i) => (i ? [10 * cos((i * 2 * PI) / 5), 10 * sin((i * 2 * PI) / 5)] : [0, 0])),
      spots = (t) => times(8, (j) => ring.map(([a, b]) => [(frac(j / 8 + t * 0.09) - 0.5) * (L - 6), a, z + b])).flat();
    const plugs = k.dots(spots(0), 1.6, '#41526d');
    if (v.ver !== 'nada') {
      // A margem do gráfico é proporcional à altura: assim o eixo x coincide com o reator.
      const h = 95,
        aligned = v.ver === 'perfil';
      const spec = aligned
        ? {
            x: [0, 1],
            y: [0, v.C0],
            xlabel: 'posição z/L',
            ylabel: 'C (mol/L)',
            series: [
              { points: curve((u) => v.C0 * (1 - at(u)), 0, 1), color: palette.yellow },
              { points: curve((u) => v.C0 * at(u), 0, 1), color: palette.teal },
            ],
            marks: [
              { at: [0.12, v.C0 * (1 - at(0.12))], text: 'A', color: '#b27c00' },
              { at: [0.88, v.C0 * at(0.88)], text: 'B', color: palette.teal },
            ],
          }
        : levenspiel(v, 'pfr');
      board(k, [aligned ? -0.05 * h : 0, 34, 138], aligned ? L + 0.22 * h : 140, h, spec);
    }
    return (t) => {
      inlet(t);
      outlet(t);
      plugs.place(spots(t));
    };
  },
};

const CP = 4.18;
/** Perfis de temperatura de um trocador com um passe. `TA` é o fluido dos tubos, que anda de x = 0 a 1. */
function exchange({ Tq, Tf, mq, mf, UA, arranjo, tubos }) {
  const hotIn = tubos === 'quente',
    counter = arranjo === 'contra',
    CA = CP * (hotIn ? mq : mf),
    CB = CP * (hotIn ? mf : mq),
    [TA0, TBin] = hotIn ? [Tq, Tf] : [Tf, Tq];
  const a = UA / CA,
    b = UA / CB,
    m = counter ? a - b : a + b,
    // Integral da diferença relativa de temperatura; o limite m → 0 é o caso de ΔT constante.
    area = (x) => (abs(m) < 1e-6 ? x : (1 - exp(-m * x)) / m);
  const D0 = counter ? (TA0 - TBin) / (1 + b * area(1)) : TA0 - TBin;
  const TB0 = TA0 - D0,
    A = (x) => TA0 - a * D0 * area(x),
    B = (x) => TB0 + (counter ? -1 : 1) * b * D0 * area(x);
  const d0 = abs(D0),
    d1 = abs(A(1) - B(1)),
    heat = CA * abs(A(1) - TA0),
    // Com as saídas quase iguais no paralelo, ln(Δ0/Δ1) perde precisão; Q/UA é o mesmo valor.
    lm = abs(d0 - d1) < 1e-6 * d0 ? d0 : d1 < 1e-6 * d0 ? heat / UA : (d0 - d1) / log(d0 / d1),
    outA = A(1),
    outB = counter ? B(0) : B(1);
  return {
    A,
    B,
    lm,
    heat,
    hotOut: hotIn ? outA : outB,
    coldOut: hotIn ? outB : outA,
    eff: heat / (min(CA, CB) * (Tq - Tf)),
  };
}
const trocador = {
  id: 'pro-trocador',
  name: 'Trocador de calor',
  words: 'casco e tubos contracorrente paralelo lmtd dtlm efetividade ntu aquecimento resfriamento',
  icon: 'M5 8h14v8H5zM5 8a4 4 0 0 0 0 8M19 8a4 4 0 0 1 0 8M8 11h8M8 13h8M8 8V4M16 16v4',
  still: 2,
  params: [
    { key: 'Tq', label: 'Entrada do fluido quente', unit: '°C', min: 60, max: 95, step: 1, value: 90 },
    { key: 'Tf', label: 'Entrada do fluido frio', unit: '°C', min: 5, max: 50, step: 1, value: 20 },
    { key: 'mq', label: 'Vazão quente', unit: 'kg/s', min: 0.2, max: 5, step: 0.1, value: 1.5 },
    { key: 'mf', label: 'Vazão fria', unit: 'kg/s', min: 0.2, max: 5, step: 0.1, value: 2 },
    { key: 'UA', label: 'UA (coeficiente × área)', unit: 'kW/K', min: 0.5, max: 30, step: 0.5, value: 8 },
    {
      key: 'arranjo',
      label: 'Escoamento',
      options: [
        ['contra', 'Contracorrente'],
        ['paralelo', 'Paralelo'],
      ],
      value: 'contra',
    },
    {
      key: 'tubos',
      label: 'Nos tubos passa o fluido',
      options: [
        ['quente', 'Quente'],
        ['frio', 'Frio'],
      ],
      value: 'quente',
    },
    { key: 'base', label: 'Altura do suporte', unit: 'un.', min: 0, max: 150, step: 25, value: 0 },
    grafico,
  ],
  readings(v) {
    const e = exchange(v);
    return [
      ['Saída do fluido quente', num(e.hotOut) + ' °C'],
      ['Saída do fluido frio', num(e.coldOut) + ' °C'],
      ['Calor trocado', num(e.heat) + ' kW'],
      ['ΔT médio logarítmico', num(e.lm) + ' °C'],
      ['Efetividade', pct(e.eff)],
    ];
  },
  model:
    'Q = UA·ΔTₗₘ = ṁ·c·ΔT em cada corrente, resolvido por ε-NTU. Um passe, água líquida (c = 4,18 kJ/kg·K), UA constante e sem perdas para o ambiente.',
  build(k, v) {
    const e = exchange(v),
      z = 75 + v.base,
      R = 26,
      L = 132,
      tone = (T) => mix(k, HEAT, (T - v.Tf) / (v.Tq - v.Tf));
    frame(k, 110, 56, v.base);
    const lift = k.group([0, 0, v.base]),
      low = { ...k, prism: (o, d, c, opts) => k.prism(o, d, c, { ...opts, to: lift }) };
    for (const x of [-27, 27]) saddle(low, x, 75, R + 1.5);
    k.cylinder(R + 1.5, L, '#6f9cc4', { at: [0, 0, z], axis: 'x', open: true, opacity: 0.16 });
    k.surface((u, w) => [(u - 0.5) * L, -R * cos(2 * PI * w), z + R * sin(2 * PI * w)], '', {
      nu: 30,
      nv: 28,
      opacity: 0.34,
      colors: (u) => tone(e.B(u)),
    });
    const bundle = [[0, 0], ...times(6, (i) => [14 * cos((i * PI) / 3), 14 * sin((i * PI) / 3)])];
    for (const [y, dz] of bundle)
      k.surface((u, w) => [(u - 0.5) * L, y - 4 * cos(2 * PI * w), z + dz + 4 * sin(2 * PI * w)], '', {
        nu: 24,
        nv: 12,
        colors: (u) => tone(e.A(u)),
      });
    for (let i = 0; i < 4; i++) {
      // Chicanas com janela alternada, em cima e embaixo.
      const side = i % 2 ? -1 : 1,
        cut = 0.95;
      const outline = times(33, (j) => {
        const a = lerp(cut, 2 * PI - cut, j / 32);
        return [-side * (R - 1) * cos(a), (R - 1) * sin(a)];
      });
      const node = k.prism(outline, 1.6, palette.dark, { at: [-39 + 26 * i, 0, z], opacity: 0.45 });
      node.rotation.y = PI / 2;
    }
    for (const x of [-1, 1]) {
      const T = e.A(x < 0 ? 0 : 1);
      for (const d of [0, 5])
        k.cylinder(R + 6, 4, palette.steel, { at: [x * (L / 2 + 2 + d), 0, z], axis: 'x', look: 'metal' });
      const head = k.lathe(
        [
          [R, 0],
          [R, 6],
          [R * 0.8, 13],
          [R * 0.4, 17],
          [6, 18],
        ],
        tone(T),
        { at: [x * (L / 2 + 9), 0, z], opacity: 0.75 },
      );
      head.rotation.y = (x * PI) / 2;
      flange(k, [x * 100, 0, z], [x, 0, 0]);
    }
    const zt = 125 + v.base,
      zb = 25 + v.base,
      back = v.arranjo === 'contra';
    const top = [
        [-100, 0, zt],
        [-50, 0, zt],
        [-50, 0, z + R],
      ],
      bottom = [
        [50, 0, z - R],
        [50, 0, zb],
        [100, 0, zb],
      ];
    flange(k, top[0], [-1, 0, 0]);
    flange(k, bottom[2], [1, 0, 0]);
    const rate = (m) => 22 + 10 * m,
      mA = v.tubos === 'quente' ? v.mq : v.mf,
      mB = v.tubos === 'quente' ? v.mf : v.mq;
    const moves = [
      pipe(
        k,
        [
          [-100, 0, z],
          [-L / 2 - 26, 0, z],
        ],
        tone(e.A(0)),
        { speed: rate(mA), gap: 12 },
      ),
      pipe(
        k,
        [
          [L / 2 + 26, 0, z],
          [100, 0, z],
        ],
        tone(e.A(1)),
        { speed: rate(mA), gap: 12 },
      ),
      pipe(k, back ? [...top].reverse() : top, tone(e.B(0)), { speed: rate(mB) }),
      pipe(k, back ? [...bottom].reverse() : bottom, tone(e.B(1)), { speed: rate(mB) }),
    ];
    // No casco, o fluido contorna o feixe e atravessa as janelas das chicanas.
    const n = 36,
      spots = (t) =>
        times(n, (i) => {
          const s = frac(i / n + (t * rate(mB)) / 260),
            u = back ? 1 - s : s,
            w = u * 5,
            swing = abs((w % 2) - 1) * 2 - 1,
            a = swing * 0.95,
            r = 20 + 3 * chance(i);
          return [(u - 0.5) * (L - 8), (i % 2 ? 1 : -1) * r * cos(a), z + r * sin(a)];
        });
    const balls = k.dots(spots(0), 1.7, tone(v.tubos === 'quente' ? v.Tf : v.Tq));
    if (v.grafico) {
      const h = 92,
        hot = v.tubos === 'quente' ? e.A : e.B,
        cold = v.tubos === 'quente' ? e.B : e.A;
      board(k, [0, 42, 190 + v.base], 190, h, {
        x: [0, 1],
        y: [0, 100],
        xlabel: 'posição x/L',
        ylabel: 'T (°C)',
        series: [
          { points: curve(hot, 0, 1), color: palette.red },
          { points: curve(cold, 0, 1), color: '#2b6fd6' },
        ],
      });
    }
    return (t) => {
      moves.forEach((m) => m(t));
      balls.place(spots(t));
    };
  },
};

/** McCabe-Thiele com volatilidade relativa constante, condensador total e refervedor parcial. */
function mccabe({ zF, xD, xB, alfa, q, fator }) {
  const eq = (x) => (alfa * x) / (1 + (alfa - 1) * x);
  let lo = 0,
    hi = 1;
  // Encontro da linha q com o equilíbrio; escrito sem divisão para valer também em q = 1.
  for (let i = 0; i < 60; i++) {
    const x = (lo + hi) / 2;
    if ((q - 1) * eq(x) - q * x + zF > 0) lo = x;
    else hi = x;
  }
  const xs = (lo + hi) / 2,
    ys = eq(xs),
    Rmin = (xD - ys) / (ys - xs),
    R = fator * Rmin,
    rect = (x) => (R * x + xD) / (R + 1);
  const xi = (zF - ((1 - q) * xD) / (R + 1)) / (q + ((1 - q) * R) / (R + 1)),
    yi = rect(xi),
    strip = (x) => xB + ((yi - xB) / (xi - xB)) * (x - xB);
  const steps = [[xD, xD]],
    xsOnTray = [];
  let x = xD,
    y = xD,
    N = 0,
    feed = 0;
  while (x > xB && N < 200) {
    const next = y / (alfa - (alfa - 1) * y);
    steps.push([next, y]);
    N += next < xB ? (x - xB) / (x - next) : 1;
    if (!feed && next < xi) feed = xsOnTray.length + 1;
    xsOnTray.push(next);
    x = next;
    y = x > xi ? rect(x) : strip(x);
    if (x > xB) steps.push([x, y]);
  }
  steps.push([x, max(0, min(y, x))]);
  return { eq, Rmin, R, xi, yi, steps, N, feed, xsOnTray, D: (zF - xB) / (xD - xB) };
}
const coluna = {
  id: 'pro-coluna',
  name: 'Coluna de destilação',
  words: 'mccabe thiele pratos estágios refluxo separação volatilidade refervedor condensador',
  icon: 'M6 5a3 3 0 0 1 6 0v14a3 3 0 0 1 -6 0zM6 8h6M6 11h6M6 14h6M6 17h6M12 5h6v4M12 19h6v-4M2 12h4',
  still: 2,
  params: [
    { key: 'zF', label: 'Fração do volátil na carga', min: 0.3, max: 0.6, step: 0.01, value: 0.5 },
    { key: 'xD', label: 'Fração no destilado', min: 0.9, max: 0.99, step: 0.005, value: 0.95 },
    { key: 'xB', label: 'Fração no fundo', min: 0.01, max: 0.1, step: 0.005, value: 0.05 },
    { key: 'alfa', label: 'Volatilidade relativa α', min: 1.5, max: 4, step: 0.05, value: 2.5 },
    { key: 'fator', label: 'Refluxo R/Rmín', min: 1.05, max: 5, step: 0.05, value: 1.5 },
    { key: 'q', label: 'Condição da carga q (1 = líquido saturado)', min: 0, max: 1, step: 0.05, value: 1 },
    grafico,
  ],
  readings(v) {
    const m = mccabe(v);
    return [
      ['Estágios teóricos', num(m.N) + ' (com o refervedor)'],
      ['Prato de alimentação', 'nº ' + m.feed + ', a partir do topo'],
      ['Refluxo mínimo', num(m.Rmin)],
      ['Refluxo R = L/D', num(m.R)],
      ['Destilado D/F', pct(m.D)],
    ];
  },
  model:
    'McCabe-Thiele: y = αx/(1+(α−1)x), vazões molares constantes em cada seção, condensador total e refervedor parcial. A figura mostra até 14 pratos por seção; a cor indica a fração do volátil.',
  build(k, v) {
    const m = mccabe(v),
      X = -75,
      blend = ['#e8833a', '#8fc7e8', '#2b6fd6'],
      tone = (x) => mix(k, blend, x);
    const at = (points) => points.map(([x, z]) => [X + x, 0, z]);
    feet(k, 21, 44, [X, 0]);
    k.lathe(
      [
        [0, 30],
        [14, 32],
        [22, 38],
        [24, 46],
        [24, 204],
        [21, 211],
        [12, 216],
        [0, 217],
      ],
      '#6f9cc4',
      { at: [X, 0, 0], opacity: 0.24 },
    );
    for (const z of [46, 125, 204]) k.torus(24.4, 1.7, palette.steel, { at: [X, 0, z], look: 'metal' });
    // O último estágio é o refervedor. A carga entra sempre em z = 125, entre as duas seções.
    const trays = m.xsOnTray.slice(0, -1),
      cut = clamp(m.feed - 1, 0, trays.length);
    const section = (list, from, to) => {
      const n = min(14, list.length),
        gap = (to - from) / max(n, 1);
      for (let i = 0; i < n; i++) {
        const x = list[n > 1 ? round((i * (list.length - 1)) / (n - 1)) : 0],
          z = from + gap * (i + 0.5),
          deep = min(5, abs(gap) * 0.45);
        k.cylinder(22.4, 1, palette.dark, { at: [X, 0, z], sides: 32 });
        k.cylinder(21.5, deep, tone(x), { at: [X, 0, z + 0.5 + deep / 2], opacity: 0.85, sides: 32 });
      }
    };
    section(trays.slice(0, cut), 194, 132);
    section(trays.slice(cut), 118, 78);
    k.cylinder(21.5, 12, tone(v.xB), { at: [X, 0, 43], opacity: 0.85 });
    const drum = (z, r, color) => {
      k.cylinder(r, 50, color, { at: [0, 0, z], axis: 'x', opacity: 0.6 });
      for (const s of [-1, 1]) {
        k.cylinder(r + 2.5, 3, palette.steel, { at: [s * 24, 0, z], axis: 'x', look: 'metal' });
        k.sphere(r, palette.steel, { at: [s * 25.5, 0, z], look: 'metal' }).scale.x = 0.3;
      }
    };
    drum(243, 12, palette.blue);
    drum(200, 10, tone(v.xD));
    drum(50, 13, palette.red);
    // Estrutura atrás dos vasos, com travessas que os sustentam.
    for (const s of [-1, 1]) k.box(4, 4, 236, palette.steel, { at: [s * 20, 17, 118], look: 'metal' });
    for (const z of [36, 188, 230]) k.box(44, 4, 3, palette.steel, { at: [0, 17, z], look: 'metal' });
    const top = tone(v.xD),
      low = tone(v.xB);
    const moves = [
      pipe(
        k,
        at([
          [-75, 125],
          [-24, 125],
        ]),
        tone(v.zF),
      ),
      pipe(
        k,
        at([
          [0, 216],
          [0, 268],
          [75, 268],
          [75, 255],
        ]),
        palette.orange,
        { r: 5 },
      ),
      pipe(
        k,
        at([
          [75, 231],
          [75, 210],
        ]),
        top,
        { r: 4 },
      ),
      pipe(
        k,
        at([
          [49, 200],
          [22, 200],
        ]),
        top,
        { r: 4, speed: 14 + 8 * min(m.R, 6) },
      ),
      pipe(
        k,
        at([
          [102, 200],
          [125, 200],
        ]),
        top,
        { r: 5 },
      ),
      pipe(
        k,
        at([
          [0, 31],
          [0, 14],
          [75, 14],
          [75, 37],
        ]),
        low,
        { r: 4 },
      ),
      pipe(
        k,
        at([
          [75, 63],
          [75, 74],
          [23, 74],
        ]),
        palette.orange,
        { r: 4 },
      ),
      pipe(
        k,
        at([
          [102, 50],
          [125, 50],
        ]),
        low,
        { r: 5 },
      ),
    ];
    flange(k, [X - 75, 0, 125], [-1, 0, 0]);
    flange(k, [X + 125, 0, 200], [1, 0, 0]);
    flange(k, [X + 125, 0, 50], [1, 0, 0]);
    const n = 46,
      spots = (t) =>
        times(n, (i) => {
          const a = chance(i, 4) * 2 * PI,
            r = 17 * sqrt(chance(i, 5));
          return [X + r * cos(a), r * sin(a), 60 + frac(chance(i, 6) + t * 0.12) * 146];
        });
    const vapor = k.dots(spots(0), 1.5, palette.orange);
    if (v.grafico)
      board(k, [143, 0, 120], 150, 150, {
        x: [0, 1],
        y: [0, 1],
        xlabel: 'x, fração no líquido',
        ylabel: 'y, fração no vapor',
        series: [
          {
            points: [
              [0, 0],
              [1, 1],
            ],
            color: palette.steel,
            width: 2,
          },
          { points: curve(m.eq, 0, 1), color: palette.dark },
          {
            points: [
              [v.xD, v.xD],
              [m.xi, m.yi],
            ],
            color: palette.blue,
            width: 3.5,
          },
          {
            points: [
              [m.xi, m.yi],
              [v.xB, v.xB],
            ],
            color: palette.orange,
            width: 3.5,
          },
          {
            points: [
              [v.zF, v.zF],
              [m.xi, m.yi],
            ],
            color: palette.green,
            width: 3.5,
            dashed: true,
          },
          { points: m.steps, color: palette.red, width: 2.5 },
        ],
        marks: [
          { at: [v.xD, v.xD], color: palette.blue },
          { at: [v.zF, v.zF], text: 'carga', color: palette.green },
          { at: [v.xB, v.xB], text: 'fundo', color: palette.orange },
        ],
      });
    return (t) => {
      moves.forEach((move) => move(t));
      vapor.place(spots(t));
    };
  },
};

/* ---------- Tubulação ---------- */

const FLUIDS = {
  agua: ['Água', 998, 1.0e-3, palette.water],
  oleo: ['Óleo leve', 870, 0.05, palette.brass],
  ar: ['Ar', 1.2, 1.8e-5, '#8fb7cf'],
};
function flowIn({ v, D, fluido }) {
  const [, rho, mu] = FLUIDS[fluido],
    d = D / 1000,
    Re = (rho * v * d) / mu,
    // Swamee-Jain para tubo liso; na transição é só uma estimativa.
    f = Re < 2300 ? 64 / Re : 0.25 / Math.log10(5.74 / Re ** 0.9) ** 2;
  return { Re, f, dp: (f * rho * v * v) / (2 * d), Q: (v * PI * d * d) / 4, rho };
}
const regime = (Re) => (Re < 2300 ? 'Laminar' : Re < 4000 ? 'Transição' : 'Turbulento');
const tubo = {
  id: 'pro-tubo',
  name: 'Escoamento em tubo',
  words: 'reynolds laminar turbulento transição perfil velocidade perda de carga darcy corante',
  icon: 'M2 7h20M2 17h20M6 9c6 0 6 6 0 6M6 12h12M15 10l3 2l-3 2',
  still: 3,
  params: [
    { key: 'v', label: 'Velocidade média', unit: 'm/s', min: 0.01, max: 3, step: 0.01, value: 0.05 },
    { key: 'D', label: 'Diâmetro interno', unit: 'mm', min: 10, max: 100, step: 1, value: 30 },
    { key: 'fluido', label: 'Fluido', options: Object.entries(FLUIDS).map(([id, f]) => [id, f[0]]), value: 'agua' },
    { key: 'L', label: 'Comprimento', unit: 'un.', min: 100, max: 400, step: 50, value: 250 },
    { key: 'perfil', label: 'Mostrar perfil de velocidade', value: true },
  ],
  readings(p) {
    const s = flowIn(p);
    return [
      ['Reynolds', num(s.Re)],
      ['Regime', regime(s.Re)],
      ['Vazão', num(s.Q * 1000) + ' L/s'],
      ['Fator de atrito (Darcy)', num(s.f)],
      ['Perda de pressão', num(s.dp) + ' Pa/m'],
    ];
  },
  model:
    'Re = ρvD/μ; f = 64/Re no laminar e Swamee-Jain para tubo liso no turbulento; Δp/L = f·ρv²/(2D). Escoamento desenvolvido a 20 °C. O diâmetro desenhado é fixo e a animação não segue a velocidade real.',
  build(k, p) {
    const { Re } = flowIn(p),
      { L } = p,
      R = 22,
      z = 50,
      color = FLUIDS[p.fluido][3],
      // 0 no laminar, 1 no turbulento desenvolvido.
      chaos = clamp((Re - 2300) / 1700, 0, 1),
      // Velocidade local dividida pela média: parábola ou lei da potência 1/7.
      shape = (r) => lerp(2 * (1 - r * r), 1.224 * max(1 - r, 0) ** (1 / 7), chaos),
      speed = 26 + 26 * clamp(Math.log10(p.v * 100) / 2.5, 0, 1);
    k.cylinder(R + 1.5, L, '#6f9cc4', { at: [0, 0, z], axis: 'x', open: true, opacity: 0.2 });
    k.cylinder(R, L, color, { at: [0, 0, z], axis: 'x', opacity: 0.22 });
    for (const s of [-1, 1]) {
      flange(k, [(s * L) / 2, 0, z], [s, 0, 0], { r: R + 9 });
      saddle(k, s * (L / 2 - 28), z, R + 2);
    }
    const n = round(L * 0.36),
      seeds = times(n, (i) => [chance(i, 1), 0.93 * sqrt(chance(i, 2)), chance(i, 3) * 2 * PI]);
    const spots = (t) =>
      seeds.map(([s, r, a], i) => {
        const x = frac(s + (t * speed * shape(r)) / L) * (L - 8),
          shake = chaos * 3.2,
          radius = min(R - 2, r * R + shake * sin(x * 0.13 + i * 2.1 + t * 3));
        return [x - L / 2 + 4, radius * cos(a + (shake * sin(x * 0.07 + i)) / 8), z + radius * sin(a)];
      });
    const balls = k.dots(spots(0), 1.4, color);
    // Filete de corante, como na experiência de Reynolds.
    const start = -L / 2 + 14;
    k.tube(
      [
        [start - 8, 0, z + R + 18],
        [start - 8, 0, z],
        [start, 0, z],
      ],
      1.5,
      palette.dark,
      { smooth: false },
    );
    k.sphere(5, palette.pink, { at: [start - 8, 0, z + R + 20] });
    const m = 90,
      wave = (strand, t) =>
        times(m, (i) => {
          const u = i / (m - 1),
            x = start + u * (L - 22),
            grow = chaos * min(1, u * 2.4) * (chaos < 1 ? 9 : 16),
            phase = strand * 2.4;
          return [
            x,
            grow * 0.8 * sin(x * 0.083 - t * 4 + phase) * cos(x * 0.031 + phase),
            z + grow * (0.6 * sin(x * 0.11 - t * 5 + phase) + 0.4 * sin(x * 0.23 - t * 7 + 2 * phase)),
          ];
        });
    const dye = times(chaos ? 4 : 1, (s) => k.tube(wave(s, 0), chaos ? 0.7 : 1.3, palette.pink, { sides: 6 }));
    if (p.perfil) {
      const x0 = L / 2 - 78,
        scale = 21,
        tip = (r) => [x0 + scale * shape(abs(r)), -0.5, z + r * R * 0.96];
      k.line(
        [
          [x0, -0.5, z - R],
          [x0, -0.5, z + R],
        ],
        palette.green,
      );
      k.tube(
        times(33, (i) => tip(-1 + i / 16)),
        0.8,
        palette.green,
        { look: 'glow', smooth: false, sides: 6 },
      );
      for (const r of [-0.8, -0.4, 0, 0.4, 0.8])
        k.arrow([x0, -0.5, z + r * R * 0.96], tip(r), palette.green, { r: 0.9 });
    }
    const paint = slowly((t) => dye.forEach((d, s) => d.place(wave(s, t))), 24);
    return (t) => {
      balls.place(spots(t));
      if (chaos) paint(t);
    };
  },
};

const linha = {
  id: 'pro-linha',
  name: 'Tubulação de ligação',
  words: 'cano tubo conexão joelho curva linha fluxograma ligar equipamentos corrente',
  icon: 'M2 6h8v12h12M2 3v6M22 15v6',
  color: palette.water,
  still: 1,
  params: [
    { key: 'x', label: 'Avanço', unit: 'un.', min: 0, max: 400, step: 50, value: 150 },
    { key: 'z0', label: 'Altura da entrada', unit: 'un.', min: 25, max: 300, step: 25, value: 50 },
    { key: 'z1', label: 'Altura da saída', unit: 'un.', min: 25, max: 300, step: 25, value: 100 },
    { key: 'y', label: 'Desvio para o fundo', unit: 'un.', min: -200, max: 200, step: 25, value: 0 },
    {
      key: 'quebra',
      label: 'Onde muda de altura',
      options: [
        ['meio', 'No meio'],
        ['inicio', 'Na entrada'],
        ['fim', 'Na saída'],
      ],
      value: 'meio',
    },
    {
      key: 'sentido',
      label: 'Escoamento',
      options: [
        ['1', 'Da esquerda para a direita'],
        ['-1', 'Da direita para a esquerda'],
        ['0', 'Parado'],
      ],
      value: '1',
    },
    { key: 'apoio', label: 'Apoio no piso', value: false },
  ],
  readings({ x, y, z0, z1 }) {
    return [
      ['Desnível', num(z1 - z0) + ' un.'],
      ['Comprimento', num(x + abs(y) + abs(z1 - z0)) + ' un.'],
    ];
  },
  model:
    'Liga dois bocais. As pontas caem na grade de 25 do editor quando o avanço é múltiplo de 50. A cor identifica a corrente.',
  build(k, p, o) {
    const { x, y, z0, quebra } = p,
      z1 = !x && !y && z0 === p.z1 ? z0 + 25 : p.z1,
      xm = quebra === 'inicio' ? -x / 2 : quebra === 'fim' ? x / 2 : 0;
    const raw = [
      [-x / 2, 0, z0],
      [xm, 0, z0],
      [xm, 0, z1],
      [xm, y, z1],
      [x / 2, y, z1],
    ];
    // Tira pontos repetidos e os que ficam no meio de um trecho reto.
    const points = raw.filter((q, i) => !i || q.some((c, j) => abs(c - raw[i - 1][j]) > 0.5));
    for (let i = points.length - 2; i > 0; i--) {
      const moved = (a, b) => points[a].findIndex((c, j) => abs(c - points[b][j]) > 0.5);
      if (moved(i, i - 1) === moved(i + 1, i)) points.splice(i, 1);
    }
    const unit = (a, b) => {
      const d = a.map((c, j) => c - b[j]),
        n = Math.hypot(...d);
      return d.map((c) => round(c / n));
    };
    const move = pipe(k, points, o.color, { speed: 32 * p.sentido });
    flange(k, points[0], unit(points[0], points[1]));
    flange(k, points.at(-1), unit(points.at(-1), points.at(-2)));
    if (p.apoio)
      for (let i = 1; i < points.length; i++) {
        const [a, b] = [points[i - 1], points[i]];
        if (abs(a[2] - b[2]) > 1 || Math.hypot(a[0] - b[0], a[1] - b[1]) < 45) continue;
        const c = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
        k.rod([...c, 0], [...c, a[2] - 7], 2.2, palette.steel, { look: 'metal' });
        k.box(16, 16, 3, palette.dark, { at: [...c, 1.5] });
        k.torus(7, 1.2, palette.dark, { at: [...c, a[2]], axis: abs(a[0] - b[0]) > 1 ? 'x' : 'y' });
      }
    return move;
  },
};

const TRIM = {
  gaveta: ['Gaveta', (x) => sqrt(x), 'abertura rápida, f = √x'],
  globo: ['Globo', (x) => x, 'linear, f = x'],
  borboleta: ['Borboleta', (x) => (x < 0.005 ? 0 : 50 ** (x - 1)), 'igual porcentagem, f = 50^(x−1)'],
};
const valveFlow = ({ tipo, x, kv, dp }) => kv * TRIM[tipo][1](x / 100) * sqrt(dp / 100);
const valvula = {
  id: 'pro-valvula',
  name: 'Válvula',
  words: 'gaveta globo borboleta abertura kv cv controle vazão registro',
  icon: 'M3 9l9 5l-9 5zM21 9l-9 5l9 5zM12 14V5M8 5h8',
  still: 1,
  params: [
    { key: 'tipo', label: 'Tipo', options: Object.entries(TRIM).map(([id, f]) => [id, f[0]]), value: 'globo' },
    { key: 'x', label: 'Abertura', unit: '%', min: 0, max: 100, step: 1, value: 60 },
    { key: 'dp', label: 'Queda de pressão', unit: 'kPa', min: 5, max: 400, step: 5, value: 100 },
    { key: 'kv', label: 'Kv aberta', unit: 'm³/h', min: 5, max: 100, step: 1, value: 25 },
    grafico,
  ],
  readings(v) {
    const Q = valveFlow(v);
    return [
      ['Vazão', num(Q) + ' m³/h'],
      ['Em litros por segundo', num(Q / 3.6) + ' L/s'],
      ['Kv nesta abertura', num(v.kv * TRIM[v.tipo][1](v.x / 100)) + ' m³/h'],
    ];
  },
  model: (v) =>
    `Q = Kv·f(x)·√(Δp/1 bar), água sem cavitação. Característica típica adotada para este tipo: ${TRIM[v.tipo][2]}.`,
  build(k, v) {
    const open = v.x / 100,
      z = 50,
      shell = { opacity: 0.3 },
      steel = { look: 'metal' },
      moving = open > 0.005;
    for (const s of [-1, 1]) flange(k, [s * 50, 0, z], [s, 0, 0], { r: 16 });
    let spot;
    const wheel = (at) => {
      k.torus(15, 2, palette.red, { at: [0, 0, at] });
      for (let i = 0; i < 3; i++) {
        const a = (i * 2 * PI) / 3 + open * 9;
        k.rod([0, 0, at], [14 * cos(a), 14 * sin(a), at], 1.2, palette.red);
      }
      k.cylinder(3, 4, palette.dark, { at: [0, 0, at] });
    };
    if (v.tipo === 'gaveta') {
      const rise = open * 21;
      k.cylinder(11, 94, '#6f9cc4', { at: [0, 0, z], axis: 'x', open: true, ...shell });
      k.cylinder(14, 34, '#6f9cc4', { at: [0, 0, 75], open: true, ...shell });
      k.cylinder(17, 4, palette.steel, { at: [0, 0, 93], ...steel });
      for (const s of [-1, 1]) k.torus(11.6, 1.8, palette.steel, { at: [s * 6, 0, z], axis: 'x', ...steel });
      k.cylinder(10.4, 6, palette.dark, { at: [0, 0, z + rise], axis: 'x' });
      k.rod([0, 0, z + rise + 9], [0, 0, 112 + rise], 1.8, palette.steel, steel);
      for (const s of [-1, 1]) k.rod([s * 8, 0, 94], [s * 4, 0, 113], 1.4, palette.steel, steel);
      wheel(116);
      // Sob a gaveta, a seção de passagem encolhe.
      spot = (s, y, dz) => {
        const x = (s - 0.5) * 96,
          near = exp(-((x / 13) ** 2));
        return [x, y, z + lerp(dz, (dz + 10) * open - 9.5, near * (1 - open * 0.6))];
      };
    } else if (v.tipo === 'globo') {
      const plug = 53 + open * 12;
      for (const s of [-1, 1]) k.cylinder(11, 30, '#6f9cc4', { at: [s * 33, 0, z], axis: 'x', open: true, ...shell });
      k.sphere(22, '#6f9cc4', { at: [0, 0, z], ...shell });
      k.cylinder(12, 4, palette.steel, { at: [0, 0, 73], ...steel });
      k.cylinder(8, 14, palette.steel, { at: [0, 0, 82], top: 5, ...steel });
      // Parede interna em S com a sede no centro.
      k.box(2, 24, 17, palette.dark, { at: [-10, 0, 58] });
      k.box(2, 24, 17, palette.dark, { at: [10, 0, 42] });
      k.torus(8.6, 1.9, palette.brass, { at: [0, 0, z], ...steel });
      k.cylinder(6.4, 5, palette.red, { at: [0, 0, plug], top: 8 });
      k.rod([0, 0, plug], [0, 0, 100 + open * 12], 1.8, palette.steel, steel);
      wheel(102 + open * 12);
      const path = track(
        bend(
          [
            [-49, 0, z],
            [-17, 0, 46],
            [-7, 0, 38],
            [0, 0, 40],
            [0, 0, 51],
            [5, 0, 56 + open * 5],
            [14, 0, 58],
            [20, 0, 51],
            [49, 0, z],
          ],
          5,
        ),
      );
      spot = (s, y, dz) => {
        const p = path(s),
          near = exp(-((p[0] / 16) ** 2));
        return [p[0] + dz * 0.4 * near, p[1] + y * lerp(1, 0.6, near), p[2] + dz * (1 - near)];
      };
    } else {
      const angle = (open * PI) / 2,
        c = cos(angle);
      k.cylinder(12, 94, '#6f9cc4', { at: [0, 0, z], axis: 'x', open: true, ...shell });
      k.cylinder(17, 12, palette.steel, { at: [0, 0, z], axis: 'x', opacity: 0.45 });
      const disc = k.cylinder(11.2, 2.4, palette.red, { at: [0, 0, z], axis: 'x' });
      disc.rotation.z = angle;
      k.rod([0, 0, z - 13], [0, 0, 88], 2, palette.steel, steel);
      k.cylinder(6, 16, palette.steel, { at: [0, 0, 74], ...steel });
      const lever = k.group([0, 0, 89]);
      // A alavanca fica alinhada ao tubo quando a válvula está aberta.
      lever.rotation.z = angle - PI / 2;
      k.box(44, 6, 4, palette.red, { at: [16, 0, 0], to: lever });
      spot = (s, y, dz) => {
        const x = (s - 0.5) * 96,
          near = exp(-((x / 13) ** 2)),
          side = y < 0 ? -1 : 1;
        return [x, lerp(y, side * (c * 11 + (abs(y) / 9) * (11 - c * 11)), near), z + dz * lerp(1, 0.8, near)];
      };
    }
    const n = 90,
      speed = 0.12 + 0.5 * min(1, valveFlow(v) / 60),
      // Fechada, a água fica parada a montante.
      spots = (t) =>
        times(n, (i) => {
          const a = chance(i, 2) * 2 * PI,
            r = 8.5 * sqrt(chance(i, 3)),
            s = moving ? frac(chance(i, 1) + t * speed) : chance(i, 1) * 0.36;
          return spot(s, r * cos(a), r * sin(a));
        });
    const balls = k.dots(spots(0), 1.4, palette.water);
    if (v.grafico) {
      const f = TRIM[v.tipo][1];
      board(k, [130, 0, 80], 120, 96, {
        x: [0, 100],
        y: [0, 100],
        xlabel: 'abertura (%)',
        ylabel: 'Kv (% do máximo)',
        series: [{ points: curve((x) => 100 * f(x / 100), 0, 100, 100), color: palette.water }],
        marks: [{ at: [v.x, 100 * f(open)] }],
      });
    }
    return moving ? (t) => balls.place(spots(t)) : null;
  },
};

const PUMP = { n0: 1750, H0: 32, a: 0.03, Qb: 18, eta: 0.78 };
/** Ponto de operação: curva da bomba (leis de semelhança) contra a curva do sistema. Vazão em L/s. */
function pumpPoint({ n, Hs, K }) {
  const r = n / PUMP.n0,
    H0 = PUMP.H0 * r * r,
    Q = sqrt(max(0, H0 - Hs) / (PUMP.a + K)),
    q = Q / (PUMP.Qb * r),
    eta = PUMP.eta * (1 - (q - 1) ** 2),
    H = H0 - PUMP.a * Q * Q;
  // ρgQH/η com η ∝ q(2 − q): o limite em vazão nula é finito.
  return { Q, H, H0, r, eta, P: (998 * g * H * PUMP.Qb * r) / 1000 / (PUMP.eta * (2 - q)) / 1000 };
}
const bomba = {
  id: 'pro-bomba',
  name: 'Bomba centrífuga',
  words: 'rotor voluta curva da bomba ponto de operação altura manométrica sistema recalque',
  icon: 'M12 14m-7 0a7 7 0 1 0 14 0V3h-5v4M12 14m-2 0a2 2 0 1 0 4 0a2 2 0 1 0 -4 0M2 14h8',
  still: 1,
  params: [
    { key: 'n', label: 'Rotação', unit: 'rpm', min: 900, max: 3500, step: 10, value: 1750 },
    { key: 'Hs', label: 'Altura estática', unit: 'm', min: 0, max: 60, step: 0.5, value: 10 },
    { key: 'K', label: 'Perdas do sistema', unit: 'm/(L/s)²', min: 0.005, max: 0.5, step: 0.005, value: 0.05 },
    grafico,
  ],
  readings(v) {
    const p = pumpPoint(v);
    if (p.Q < 1e-6)
      return [
        ['Vazão', '0 L/s'],
        ['Altura com vazão nula', num(p.H0) + ' m'],
        ['Situação', 'Não vence a altura estática'],
      ];
    return [
      ['Vazão', num(p.Q) + ' L/s'],
      ['Altura manométrica', num(p.H) + ' m'],
      ['Rendimento', pct(p.eta)],
      ['Potência no eixo', num(p.P) + ' kW'],
    ];
  },
  model:
    'Bomba: H = 32·(n/1750)² − 0,03·Q². Sistema: H = Hₑₛₜ + K·Q², com Q em L/s e água. Curva ilustrativa; rendimento máximo de 78 % em 18 L/s a 1750 rpm, deslocado pelas leis de semelhança.',
  build(k, v) {
    const p = pumpPoint(v),
      zc = 50,
      wide = 8;
    k.box(84, 116, 6, palette.dark, { at: [0, 24, 3] });
    k.box(34, 14, 14, palette.steel, { at: [0, 0, 12], look: 'metal' });
    k.box(34, 36, 24, palette.dark, { at: [0, 49, 18] });
    k.cylinder(19, 44, palette.blue, { at: [0, 50, zc], axis: 'y' });
    for (let i = 0; i < 6; i++) k.torus(19, 1, '#2a46ad', { at: [0, 33 + i * 7, zc], axis: 'y' });
    k.cylinder(15, 6, palette.dark, { at: [0, 75, zc], axis: 'y' });
    k.rod([0, 10, zc], [0, 29, zc], 5, palette.steel, { look: 'metal' });
    // Voluta: o raio cresce no sentido de giro, até o bocal de recalque em x = 25.
    const spiral = times(46, (i) => {
      const a = PI / 3 + (i / 45) * (2 * PI - PI / 3),
        r = 28 + (8 * i) / 45;
      return [r * cos(a), zc + r * sin(a)];
    });
    const outline = [[36, 96], [14, 96], ...spiral];
    k.prism(outline, 3, palette.steel, { plane: 'xz', at: [0, wide + 1.5, 0], look: 'metal' });
    k.prism(outline, 2 * wide, palette.water, { plane: 'xz', opacity: 0.26 });
    const wall = track([...outline.slice(1), outline[0]].slice(0, -1));
    k.surface(
      (u, w) => {
        const [x, z] = wall(u);
        return [x, lerp(-wide, wide, w), z];
      },
      palette.steel,
      { nu: 110, nv: 1, look: 'metal' },
    );
    k.box(2, 2 * wide, 46, palette.steel, { at: [36, 0, 73], look: 'metal', round: 0.4 });
    flange(k, [25, 0, 100], [0, 0, 1], { r: 15 });
    const rotor = k.group([0, 0, zc]);
    k.cylinder(25, 2, palette.light, { at: [0, 6, 0], axis: 'y', look: 'metal', to: rotor });
    k.cylinder(5, 12, palette.brass, { at: [0, 0, 0], axis: 'y', look: 'metal', to: rotor });
    for (let i = 0; i < 6; i++)
      k.surface(
        (u, w) => {
          const r = 6 + 18.5 * u,
            a = (i * PI) / 3 - 1.15 * u;
          return [r * cos(a), lerp(-6, 5, w), r * sin(a)];
        },
        palette.orange,
        { nu: 14, nv: 1, to: rotor },
      );
    const suction = pipe(
      k,
      [
        [-75, -25, zc],
        [0, -25, zc],
        [0, -wide, zc],
      ],
      palette.water,
      { r: 6, speed: 8 + 3 * p.Q, opacity: 0.45 },
    );
    flange(k, [-75, -25, zc], [-1, 0, 0]);
    // Trajetórias do olho do rotor até o recalque, dando a volta na voluta.
    const paths = times(8, (i) => {
      const a0 = (i * PI) / 4,
        points = times(12, (j) => {
          const a = a0 + j * 0.16,
            r = 5 + (j / 11) * 22;
          return [r * cos(a), zc + r * sin(a)];
        });
      let a = (a0 + 11 * 0.16) % (2 * PI);
      if (a >= PI / 3)
        for (; a < 2 * PI; a += 0.15) points.push([(28 + a * 0.45) * cos(a), zc + (28 + a * 0.45) * sin(a)]);
      return track([...points, [27, 66], [25, 98]].map(([x, z]) => [x, -2, z]));
    });
    const spots = (t) => paths.flatMap((path, i) => times(7, (j) => path(frac(j / 7 + i * 0.037 + t * (0.02 * p.Q)))));
    const balls = k.dots(spots(0), 1.5, '#1f6fae');
    if (v.grafico) {
      const Qmax = sqrt(p.H0 / PUMP.a),
        x = 10 * Math.ceil(Qmax / 10),
        y = 10 * Math.ceil(max(p.H0, v.Hs) / 9);
      board(k, [130, 0, 85], 140, 108, {
        x: [0, x],
        y: [0, y],
        xlabel: 'Q (L/s)',
        ylabel: 'H (m)',
        series: [
          { points: curve((Q) => p.H0 - PUMP.a * Q * Q, 0, Qmax), color: palette.blue },
          { points: curve((Q) => v.Hs + v.K * Q * Q, 0, x), color: palette.orange },
        ],
        marks: p.Q > 0 ? [{ at: [p.Q, p.H], text: 'operação' }] : [],
      });
    }
    // Giro cerca de 40 vezes mais lento: na rotação real as pás pareceriam paradas na tela.
    const w = ((v.n / 60) * 2 * PI) / 40;
    return (t) => {
      rotor.rotation.y = -w * t;
      suction(p.Q ? t : 0);
      balls.place(spots(t));
    };
  },
};

/* ---------- Energia e ambiente ---------- */

// Propriedades da água: pressão (MPa), T (°C), hl, hv (kJ/kg), sl, sv (kJ/kg·K).
const SAT = [
  [0.001, 6.97, 29.3, 2513.7, 0.1059, 8.9749],
  [0.005, 32.87, 137.75, 2560.7, 0.4762, 8.3938],
  [0.01, 45.81, 191.81, 2583.9, 0.6492, 8.1488],
  [0.02, 60.06, 251.42, 2608.9, 0.832, 7.9073],
  [0.05, 81.32, 340.54, 2645.2, 1.0912, 7.5931],
  [0.1, 99.61, 417.51, 2675, 1.3028, 7.3589],
  [1, 179.88, 762.51, 2777.1, 2.1381, 6.585],
  [2, 212.38, 908.47, 2798.3, 2.4467, 6.339],
  [4, 250.35, 1087.4, 2800.8, 2.7966, 6.0696],
  [6, 275.59, 1213.8, 2784.6, 3.0275, 5.8902],
  [8, 295.01, 1317.1, 2758.7, 3.2077, 5.745],
  [10, 311, 1407.8, 2725.5, 3.3603, 5.6159],
  [15, 342.16, 1610.3, 2610.8, 3.6848, 5.3108],
  [20, 365.75, 1826.6, 2412.1, 4.0146, 4.9269],
  [22.064, 373.95, 2084.3, 2084.3, 4.407, 4.407],
];
// Vapor superaquecido: pressão, h e s em 400, 500 e 600 °C.
const STEAM = [
  [1, 3264.5, 3479.1, 3698.6, 7.467, 7.7642, 8.0311],
  [2, 3248.4, 3468.3, 3690.7, 7.1292, 7.4337, 7.7043],
  [4, 3214.5, 3446, 3674.9, 6.7714, 7.0922, 7.3706],
  [6, 3178.3, 3423.1, 3658.8, 6.5432, 6.8826, 7.1693],
  [8, 3139.4, 3399.5, 3642.4, 6.3658, 6.7266, 7.0221],
  [10, 3097.5, 3375.1, 3625.8, 6.2141, 6.5995, 6.9045],
];
/** Linha da tabela na pressão P, interpolada em ln P. */
function row(table, P) {
  const i = clamp(
      table.findIndex((r) => r[0] >= P),
      1,
      table.length - 1,
    ),
    u = log(P / table[i - 1][0]) / log(table[i][0] / table[i - 1][0]);
  return table[i].map((c, j) => lerp(table[i - 1][j], c, u));
}
function rankineState({ Pc, T3, Pk, eta }) {
  const boil = row(SAT, Pc),
    cold = row(SAT, Pk / 1000),
    hot = row(STEAM, Pc),
    j = T3 < 500 ? 1 : 2,
    u = T3 < 500 ? (T3 - 400) / 100 : (T3 - 500) / 100;
  const h3 = lerp(hot[j], hot[j + 1], u),
    s3 = lerp(hot[j + 3], hot[j + 4], u),
    [, Tk, hl, hv, sl, sv] = cold;
  // Depois da saturação, vapor a baixa pressão com cₚ ≈ 2,0 kJ/kg·K.
  const wet = s3 <= sv,
    ideal = wet ? hl + ((s3 - sl) / (sv - sl)) * (hv - hl) : hv + 2 * (Tk + 273.15) * (exp((s3 - sv) / 2) - 1);
  const wt = (eta / 100) * (h3 - ideal),
    h4 = h3 - wt,
    x4 = (h4 - hl) / (hv - hl),
    T4 = x4 <= 1 ? Tk : Tk + (h4 - hv) / 2,
    s4 = x4 <= 1 ? sl + x4 * (sv - sl) : sv + 2 * log((T4 + 273.15) / (Tk + 273.15));
  const wp = 1.01 * (Pc - Pk / 1000),
    qin = h3 - hl - wp;
  return { boil, Tk, sl, s3, s4, T4, x4, wt, wp, qin, net: wt - wp, eff: (wt - wp) / qin };
}
const rankine = {
  id: 'pro-rankine',
  name: 'Ciclo Rankine',
  words: 'termelétrica vapor turbina caldeira condensador bomba termodinâmica entropia usina',
  icon: 'M3 20V8h7v12zM5 17c0-3 3-3 3 0M14 5l7-2v9l-7-2zM10 7h4M14 16h7v4h-7zM17 11v5M10 18h4',
  still: 1,
  params: [
    { key: 'Pc', label: 'Pressão da caldeira', unit: 'MPa', min: 1, max: 10, step: 0.1, value: 4 },
    { key: 'T3', label: 'Temperatura do vapor', unit: '°C', min: 400, max: 600, step: 5, value: 450 },
    { key: 'Pk', label: 'Pressão do condensador', unit: 'kPa', min: 5, max: 100, step: 1, value: 10 },
    { key: 'eta', label: 'Rendimento da turbina', unit: '%', min: 60, max: 100, step: 1, value: 85 },
    grafico,
  ],
  readings(v) {
    const s = rankineState(v);
    return [
      ['Rendimento térmico', pct(s.eff)],
      ['Trabalho líquido', num(s.net) + ' kJ/kg'],
      ['Calor na caldeira', num(s.qin) + ' kJ/kg'],
      ['Trabalho da bomba', num(s.wp) + ' kJ/kg'],
      ['Saída da turbina', s.x4 <= 1 ? 'título ' + num(s.x4) : 'superaquecida, ' + num(s.T4) + ' °C'],
    ];
  },
  model:
    'η = (wₜ − w_b)/q_caldeira, por kg de vapor. Tabelas de vapor interpoladas, bomba ideal, sem perda de pressão nas linhas e líquido saturado na saída do condensador.',
  build(k, v) {
    const s = rankineState(v),
      steel = { look: 'metal' },
      brick = '#a65f48';
    k.box(290, 84, 5, palette.dark, { at: [0, 4, 2.5] });
    // Caldeira aberta na frente.
    const B = -100;
    k.box(74, 5, 100, brick, { at: [B, 28, 55] });
    for (const i of [-1, 1]) k.box(5, 50, 100, brick, { at: [B + i * 35, 6, 55] });
    k.box(78, 54, 6, palette.steel, { at: [B, 5, 108], ...steel });
    k.box(66, 44, 6, '#5a4038', { at: [B, 5, 8] });
    k.cylinder(8, 46, palette.steel, { at: [B - 22, 18, 134], top: 6.5, ...steel });
    k.torus(6.6, 1.4, palette.red, { at: [B - 22, 18, 156] });
    const flames = times(5, (i) => {
      const f = k.group([B - 22 + i * 11, 6 + (i % 2) * 8, 11]);
      k.cone(6.5, 26, palette.orange, { at: [0, 0, 13], look: 'glow', opacity: 0.85, to: f });
      k.cone(3.6, 15, palette.yellow, { at: [0, -2.5, 7.5], look: 'glow', to: f });
      return f;
    });
    const coil = [
      [-65, 14],
      [-76, 14],
      [-76, 46],
      [-124, 46],
      [-124, 60],
      [-76, 60],
      [-76, 74],
      [-124, 74],
      [-124, 88],
      [-82, 88],
      [-82, 130],
      [18, 130],
      [18, 105],
    ];
    const line = (list) => list.map(([x, z]) => [x, -6, z]);
    const moves = [
      pipe(k, line(coil.slice(0, 5)), '#2b6fd6', { r: 3.4, speed: 22, opacity: 0.65 }),
      pipe(k, line(coil.slice(4, 9)), '#e9924f', { r: 3.4, speed: 30, opacity: 0.65 }),
      pipe(k, line(coil.slice(8)), palette.red, { r: 4, speed: 48, opacity: 0.6 }),
      pipe(
        k,
        line([
          [30, 22],
          [30, 14],
          [-65, 14],
        ]),
        '#2b6fd6',
        { r: 3.4, speed: 22, opacity: 0.65 },
      ),
    ];
    // Turbina sobre a mesa, com o condensador embaixo.
    k.box(142, 56, 4, palette.steel, { at: [70, -6, 62], ...steel });
    for (const x of [4, 136]) for (const y of [-30, 18]) k.box(5, 5, 56, palette.steel, { at: [x, y, 33], ...steel });
    const casing = k.lathe(
      [
        [0, 0],
        [11, 0],
        [13, 8],
        [24, 50],
        [24, 60],
        [0, 60],
      ],
      '#6f9cc4',
      { at: [10, -6, 90], opacity: 0.26 },
    );
    casing.rotation.y = PI / 2;
    const rotor = k.group([0, -6, 90]);
    k.rod([6, 0, 0], [84, 0, 0], 2.6, palette.steel, { ...steel, to: rotor });
    for (let i = 0; i < 5; i++) {
      const r = 10.5 + i * 2.7,
        star = times(48, (j) => {
          const a = (floor(j / 2) * 2 * PI) / 24 + (j % 2 ? 0.1 : 0),
            q = floor(j / 2) % 2 ? r : r * 0.62;
          return [q * cos(a), q * sin(a)];
        });
      k.prism(star, 4, i % 2 ? palette.light : palette.steel, {
        at: [20 + i * 10.5, 0, 0],
        ...steel,
        to: rotor,
      }).rotation.y = PI / 2;
    }
    k.cylinder(18, 42, palette.green, { at: [108, -6, 90], axis: 'x' });
    for (const x of [88, 128]) k.cylinder(19.5, 4, palette.dark, { at: [x, -6, 90], axis: 'x' });
    k.box(34, 26, 12, palette.dark, { at: [108, -6, 69] });
    k.box(14, 20, 24, palette.steel, { at: [60, -6, 54], opacity: 0.55 });
    k.cylinder(17, 78, '#6f9cc4', { at: [58, -6, 33], axis: 'x', opacity: 0.28 });
    for (const x of [19, 97]) k.cylinder(19, 4, palette.steel, { at: [x, -6, 33], axis: 'x', ...steel });
    for (const [y, z] of [
      [-14, 36],
      [-6, 40],
      [2, 36],
      [-10, 28],
      [-2, 28],
    ])
      k.rod([20, y, z], [96, y, z], 2.4, '#2b6fd6');
    const drops = k.dots(
      times(24, () => [0, 0, 0]),
      1.3,
      '#2b6fd6',
    );
    k.cylinder(10, 12, palette.blue, { at: [-28, -6, 16], axis: 'y' });
    k.cylinder(5, 15, palette.dark, { at: [-28, -6, 16], axis: 'y' });
    k.label('1', [8, -14, 24], { size: 12 });
    k.label('2', [-52, -14, 26], { size: 12 });
    k.label('3', [4, -10, 142], { size: 12 });
    k.label('4', [76, -14, 55], { size: 12 });
    if (v.grafico) {
      const [, Tb, , , sb, sg] = s.boil,
        dome = [...SAT.map((r) => [r[4], r[1]]), ...SAT.map((r) => [r[5], r[1]]).reverse()];
      const warm = SAT.filter((r) => r[4] > s.sl && r[4] < sb).map((r) => [r[4], r[1]]);
      const dry = curve(
        (x) => (Tb + 273.15) * ((v.T3 + 273.15) / (Tb + 273.15)) ** ((x - sg) / (s.s3 - sg)) - 273.15,
        sg,
        s.s3,
        12,
      );
      const exit =
        s.x4 > 1
          ? [
              [s.s4, s.T4],
              [row(SAT, v.Pk / 1000)[5], s.Tk],
            ]
          : [[s.s4, s.T4]];
      board(k, [52, 42, 205], 156, 112, {
        x: [0, 10],
        y: [0, 700],
        xlabel: 's (kJ/kg·K)',
        ylabel: 'T (°C)',
        series: [
          { points: dome, color: palette.steel, width: 3 },
          { points: [[s.sl, s.Tk], ...warm, [sb, Tb], [sg, Tb], ...dry], color: palette.red },
          { points: [[s.s3, v.T3], ...exit.slice(0, 1)], color: palette.green },
          { points: [...exit, [s.sl, s.Tk]], color: '#2b6fd6' },
        ],
        marks: [
          { at: [s.sl, s.Tk], text: '1, 2', color: '#2b6fd6' },
          { at: [s.s3, v.T3], text: '3', color: palette.red },
          { at: [s.s4, s.T4], text: '4', color: palette.green },
        ],
      });
    }
    return (t) => {
      moves.forEach((m) => m(t));
      rotor.rotation.x = t * 7;
      flames.forEach((f, i) => f.scale.set(1, 1, 0.85 + 0.2 * sin(t * 9 + i * 2) * cos(t * 5.3 + i)));
      drops.place(
        times(24, (i) => [24 + chance(i) * 70, -18 + 24 * chance(i, 2), 48 - frac(chance(i, 3) + t * 0.5) * 30]),
      );
    };
  },
};

/** Cp(λ) de Heier com passo zero: máximo de 0,48 perto de λ = 8. */
function powerCoefficient(tsr) {
  const i = 1 / tsr - 0.035;
  return max(0, 0.5176 * (116 * i - 5) * exp(-21 * i) + 0.0068 * tsr);
}
function windState({ v, R, tsr }) {
  const Cp = powerCoefficient(tsr),
    available = 0.5 * 1.225 * PI * R * R * v ** 3;
  let lo = 0,
    hi = 1 / 3;
  for (let i = 0; i < 40; i++) {
    const a = (lo + hi) / 2;
    if (4 * a * (1 - a) ** 2 < Cp) lo = a;
    else hi = a;
  }
  return { Cp, a: lo, available, P: available * Cp, w: (tsr * v) / R };
}
const eolica = {
  id: 'pro-eolica',
  name: 'Turbina eólica',
  words: 'vento betz tsr aerogerador potência renovável coeficiente de potência pás',
  icon: 'M12 9v13M12 9m-1 0a1 1 0 1 0 2 0a1 1 0 1 0 -2 0M12 8V1M13 10l6 4M11 10l-6 4M9 22h6',
  params: [
    { key: 'v', label: 'Velocidade do vento', unit: 'm/s', min: 3, max: 15, step: 0.1, value: 8 },
    { key: 'R', label: 'Raio do rotor', unit: 'm', min: 20, max: 60, step: 1, value: 40 },
    { key: 'tsr', label: 'Razão de ponta de pá λ', min: 2, max: 12, step: 0.1, value: 8 },
    { key: 'tubo', label: 'Mostrar tubo de corrente', value: true },
    grafico,
  ],
  readings(p) {
    const s = windState(p);
    return [
      ['Potência no vento', num(s.available / 1000) + ' kW'],
      ['Potência extraída', num(s.P / 1000) + ' kW'],
      ['Coeficiente Cp', num(s.Cp) + ' (' + pct(s.Cp / (16 / 27)) + ' de Betz)'],
      ['Rotação', num((s.w * 60) / (2 * PI)) + ' rpm'],
      ['Vento depois do rotor', num(p.v * (1 - 2 * s.a)) + ' m/s'],
    ];
  },
  model:
    'P = ½ρπR²v³·Cp(λ), com ρ = 1,225 kg/m³ e λ = ωR/v. Cp de Heier com passo zero; a esteira usa Cp = 4a(1−a)². Sem perdas no gerador nem limite de potência; a torre não está em escala.',
  build(k, p) {
    const s = windState(p),
      zh = 125,
      r = p.R * 1.35;
    k.cylinder(30, 4, '#7fb08a', { at: [0, 8, 2] });
    k.cylinder(13, 4, palette.steel, { at: [0, 8, 6] });
    k.cylinder(6.5, zh - 10, palette.white, { at: [0, 8, 8 + (zh - 10) / 2], top: 3.8 });
    k.box(11, 34, 11, palette.white, { at: [0, 12, zh], round: 4 });
    const rotor = k.group([0, -10, zh]);
    k.sphere(5.5, palette.light, { to: rotor });
    for (let i = 0; i < 3; i++) {
      const blade = k.group([0, 0, 0], rotor);
      blade.rotation.y = (i * 2 * PI) / 3;
      k.surface(
        (u, w) => {
          const d = 4 + (r - 4) * u,
            chord = u < 0.18 ? lerp(3, 8.5, u / 0.18) : lerp(8.5, 1.6, (u - 0.18) / 0.82),
            twist = 0.9 * (1 - u) ** 2 + 0.08,
            a = 2 * PI * w,
            x = chord * (0.5 * cos(a) + 0.2),
            y = chord * 0.1 * sin(a);
          return [x * cos(twist) - y * sin(twist), x * sin(twist) + y * cos(twist), d];
        },
        palette.white,
        { nu: 22, nv: 12, to: blade },
      );
      k.box(2.4, 1.6, r * 0.1, palette.red, { at: [0.6, -0.4, r * 0.82], to: blade });
    }
    let wind = null;
    if (p.tubo) {
      // O ar perde velocidade ao longo do eixo; a vazão constante faz o tubo de corrente abrir.
      const path = [[-105, 0]],
        speed = (y) => 1 - s.a * (1 + y / sqrt(r * r * 0.4 + y * y)),
        radius = (y) => r * sqrt((1 - s.a) / speed(y));
      while (path.at(-1)[0] < 105) {
        const [y, time] = path.at(-1);
        path.push([y + 5, time + 5 / speed(y + 2.5)]);
      }
      const total = path.at(-1)[1],
        place = (time) => {
          let i = 1;
          while (i < path.length - 1 && path[i][1] < time) i++;
          return lerp(path[i - 1][0], path[i][0], (time - path[i - 1][1]) / (path[i][1] - path[i - 1][1]));
        };
      for (let i = 0; i < 8; i++) {
        const a = (i * PI) / 4 + PI / 8;
        k.line(
          path.map(([y]) => [radius(y) * cos(a), y - 10, zh + radius(y) * sin(a)]),
          palette.teal,
          { opacity: 0.45 },
        );
      }
      const spots = (t) =>
        times(40, (i) => {
          const a = (i % 8) * (PI / 4) + PI / 8,
            y = place(frac(chance(i % 8) + floor(i / 8) / 5 + (t * p.v * 4) / total) * total);
          return [radius(y) * cos(a), y - 10, zh + radius(y) * sin(a)];
        });
      const balls = k.dots(spots(0), 1.3, palette.teal);
      wind = (t) => balls.place(spots(t));
    }
    if (p.grafico)
      board(k, [185, 20, 95], 140, 108, {
        x: [0, 12],
        y: [0, 0.7],
        xlabel: 'λ = ωR/v',
        ylabel: 'Cp',
        series: [
          {
            points: [
              [0, 16 / 27],
              [12, 16 / 27],
            ],
            color: palette.red,
            dashed: true,
            width: 3,
          },
          { points: curve(powerCoefficient, 1.5, 12, 80), color: palette.teal },
        ],
        marks: [
          { at: [0.8, 16 / 27], text: 'limite de Betz', color: palette.red },
          { at: [p.tsr, s.Cp], color: palette.teal },
        ],
      });
    return (t) => {
      rotor.rotation.y = s.w * t;
      wind?.(t);
    };
  },
};

const hidreletrica = {
  id: 'pro-hidreletrica',
  name: 'Usina hidrelétrica',
  words: 'barragem queda vazão turbina gerador potência energia reservatório renovável',
  icon: 'M2 8h6M8 5h3l7 15H8zM2 12c2-1 4 1 6 0M18 17c1-1 2 1 4 0M2 20h20',
  still: 1,
  params: [
    { key: 'H', label: 'Queda líquida', unit: 'm', min: 10, max: 150, step: 1, value: 80 },
    { key: 'Q', label: 'Vazão turbinada', unit: 'm³/s', min: 0, max: 600, step: 5, value: 200 },
    { key: 'eta', label: 'Rendimento total', unit: '%', min: 60, max: 95, step: 1, value: 88 },
  ],
  readings({ H, Q, eta }) {
    const P = (1000 * g * Q * H * eta) / 100 / 1e6;
    return [
      ['Potência elétrica', num(P) + ' MW'],
      ['Potência da água', num((g * Q * H) / 1000) + ' MW'],
      ['Energia em um dia', num(P * 24) + ' MWh'],
      ['Turbina usual', H < 30 ? 'Kaplan' : 'Francis'],
    ];
  },
  model:
    'P = η·ρ·g·Q·H, com ρ = 1000 kg/m³, g = 9,8 m/s² e H já sem as perdas no conduto. Corte esquemático, fora de escala.',
  build(k, { H, Q }) {
    const front = -26,
      deep = 60,
      mid = front + deep / 2,
      tail = 36,
      level = tail + 30 + H * 0.56,
      crest = level + 10,
      slab = { plane: 'xz', at: [0, mid, 0] },
      rock = '#8c7c69',
      cement = '#c3cad3';
    k.prism(
      [
        [-150, 0],
        [150, 0],
        [150, 20],
        [-150, 20],
      ],
      deep,
      rock,
      slab,
    );
    k.prism(
      [
        [-150, 20],
        [-128, 20],
        [-112, 26],
        [-150, 40],
      ],
      deep,
      '#7b6c5b',
      slab,
    );
    // Água, barragem e casa de força são cortadas no mesmo plano, à frente.
    k.prism(
      [
        [-150, 40],
        [-112, 26],
        [-96, 20],
        [-50, 20],
        [-50, level],
        [-150, level],
      ],
      deep - 1,
      palette.water,
      {
        ...slab,
        opacity: 0.62,
      },
    );
    k.prism(
      [
        [-50, 20],
        [44, 20],
        [44, 30],
        [-34, crest - 14],
        [-34, crest],
        [-50, crest],
      ],
      deep,
      cement,
      slab,
    );
    for (const y of [front + 3, front + deep - 3]) k.rod([-49, y, crest + 5], [-35, y, crest + 5], 0.8, palette.dark);
    k.prism(
      [
        [82, 20],
        [150, 20],
        [150, tail],
        [82, tail],
      ],
      deep - 1,
      palette.water,
      { ...slab, opacity: 0.62 },
    );
    // Casa de força aberta na frente.
    k.box(44, 4, 62, palette.light, { at: [62, front + deep - 4, 51] });
    k.box(48, 40, 4, palette.dark, { at: [62, mid + 10, 84] });
    k.box(40, 34, 3, palette.steel, { at: [64, mid + 11, 48], look: 'metal' });
    for (const x of [44, 82]) k.box(3, 3, 62, palette.steel, { at: [x, front + 12, 51], look: 'metal' });
    const inlet = lerp(tail, level, 0.5),
      path = [
        [-66, front, inlet],
        [-42, front, inlet],
        [30, front, 30],
        [50, front, 30],
      ];
    const water = pipe(k, path, palette.blue, { r: 7, speed: Q && 24 + Q / 8, opacity: 0.55 });
    k.box(4, 8, 30, palette.dark, { at: [-53, front, inlet + 8] });
    const tx = 64;
    k.torus(11, 5, palette.steel, { at: [tx, front, 30], look: 'metal' });
    k.rod([tx, front, 30], [tx, front, 62], 2.2, palette.steel, { look: 'metal' });
    k.cylinder(14, 14, palette.green, { at: [tx, front, 62] });
    k.cylinder(15.5, 3, palette.dark, { at: [tx, front, 54] });
    k.cylinder(5, 5, palette.dark, { at: [tx, front, 71] });
    const runner = k.group([tx, front, 30]);
    for (let i = 0; i < 8; i++) {
      const a = (i * PI) / 4;
      const blade = k.box(7, 1.4, 9, palette.orange, { at: [5.5 * cos(a), 5.5 * sin(a), 3], to: runner });
      blade.rotation.set(0.5, 0, a);
    }
    // Indicador de giro em cima do gerador.
    for (const i of [-1, 1]) k.sphere(1.8, palette.yellow, { at: [i * 3, 0, 42], to: runner });
    const out = pipe(
      k,
      [
        [tx, front, 24],
        [tx, front, 12],
        [104, front, 12],
        [104, front, 22],
      ],
      palette.blue,
      { r: 5, speed: Q && 24 + Q / 8, opacity: 0.55 },
    );
    // Cota da queda.
    k.line(
      [
        [-50, front - 2, level],
        [140, front - 2, level],
      ],
      palette.dark,
      { dashed: true },
    );
    k.arrow([128, front - 2, (level + tail) / 2], [128, front - 2, tail], palette.green, { r: 1.2 });
    k.arrow([128, front - 2, (level + tail) / 2], [128, front - 2, level], palette.green, { r: 1.2 });
    k.label('H = ' + num(H) + ' m', [112, front - 4, (level + tail) / 2], { size: 11 });
    return (t) => {
      water(Q ? t : 0);
      out(Q ? t : 0);
      runner.rotation.z = Q ? t * (2 + Q / 120) : 0;
    };
  },
};

function clarify({ Q, N0, A, vs }) {
  const load = Q / 1000 / A,
    ratio = vs / 1000 / load,
    settled = 0.95 * min(1, ratio),
    after = N0 * (1 - settled);
  return { load, ratio, settled, after, final: after * 0.03 };
}
const eta = {
  id: 'pro-eta',
  name: 'Estação de tratamento de água',
  words: 'eta saneamento coagulação floculação decantação filtração cloração turbidez ambiental',
  icon: 'M2 8v11h20V8M7 8v11M16 8v11M2 12h5M7 11l9 5M18 12h2M4 4v10',
  still: 2,
  params: [
    { key: 'Q', label: 'Vazão', unit: 'L/s', min: 10, max: 300, step: 5, value: 80 },
    { key: 'N0', label: 'Turbidez da água bruta', unit: 'uT', min: 5, max: 300, step: 5, value: 60 },
    { key: 'A', label: 'Área do decantador', unit: 'm²', min: 50, max: 600, step: 10, value: 250 },
    { key: 'vs', label: 'Velocidade de queda dos flocos', unit: 'mm/s', min: 0.1, max: 1, step: 0.05, value: 0.4 },
    { key: 'nomes', label: 'Mostrar nomes das etapas', value: true },
  ],
  readings(v) {
    const c = clarify(v);
    return [
      ['Taxa de aplicação', num(c.load * 86400) + ' m³/m²·dia'],
      ['Remoção no decantador', pct(c.settled)],
      ['Turbidez decantada', num(c.after) + ' uT'],
      ['Turbidez filtrada', num(c.final) + ' uT'],
      ['Limite de 0,5 uT', c.final <= 0.5 ? 'Atende' : 'Não atende'],
    ];
  },
  model:
    'Decantador ideal de Hazen: remoção = vₛ/(Q/A), até 95 %. O filtro retém 97 % do que resta, valor típico adotado. Tanques fora de escala.',
  build(k, v) {
    const c = clarify(v),
      muddy = ['#4aa7de', '#7fa9a8', '#b08a55'],
      tone = (N) => mix(k, muddy, sqrt(N / 300)),
      cement = '#cfd6de',
      zf = 8,
      zw = 56,
      D = 60;
    const tanks = [
      ['Coagulação', -150, -114, tone(v.N0)],
      ['Floculação', -110, -50, tone(v.N0)],
      ['Decantação', -46, 54, tone(lerp(v.N0, c.after, 0.6))],
      ['Filtração', 58, 102, tone(c.after)],
      ['Desinfecção', 106, 150, tone(c.final)],
    ];
    k.box(308, D + 6, zf, cement, { at: [0, 0, zf / 2] });
    k.box(308, 4, 56, cement, { at: [0, D / 2 + 1, 32] });
    k.box(308, 3, 12, cement, { at: [0, -D / 2 - 1.5, 10] });
    for (const x of [-152, -112, -48, 56, 104, 152]) k.box(4, D, 56, cement, { at: [x, 0, 32], round: 0.5 });
    tanks.forEach(([name, a, b, color], i) => {
      k.box(b - a, D - 1, zw - zf, color, { at: [(a + b) / 2, 0, (zw + zf) / 2], opacity: 0.5, round: 0.3 });
      if (v.nomes) k.label(name, [(a + b) / 2, 0, i % 2 ? 94 : 74], { size: 8.5 });
    });
    const motor = (x, y = 0) => {
      k.box(6, D + 4, 3, palette.dark, { at: [x, 0, 62] });
      k.cylinder(5, 11, palette.blue, { at: [x, y, 69] });
    };
    motor(-132);
    const fast = k.group([-132, 0, 24]);
    k.rod([0, 0, 0], [0, 0, 38], 1.3, palette.steel, { look: 'metal', to: fast });
    for (let i = 0; i < 4; i++) {
      const a = (i * PI) / 2;
      k.box(11, 2, 6, palette.orange, { at: [6 * cos(a), 6 * sin(a), 0], to: fast }).rotation.z = a;
    }
    const slow = [-95, -65].map((x) => {
      const w = k.group([x, 0, 32]);
      k.rod([0, -27, 0], [0, 27, 0], 1.4, palette.steel, { look: 'metal', to: w });
      for (let i = 0; i < 4; i++) {
        const a = (i * PI) / 2;
        for (const y of [-22, 22]) k.rod([0, y, 0], [12 * cos(a), y, 12 * sin(a)], 0.8, palette.steel, { to: w });
        k.box(4, 48, 1.4, palette.wood, { at: [12 * cos(a), 0, 12 * sin(a)], to: w }).rotation.y = -a + PI / 2;
      }
      return w;
    });
    // Lodo no fundo do decantador, mais espesso perto da entrada.
    k.prism(
      [
        [-46, zf],
        [54, zf],
        [54, zf + 2],
        [-20, zf + 5 + 8 * c.settled],
        [-46, zf + 3 + 8 * c.settled],
      ],
      D - 3,
      '#8a6a43',
      {
        plane: 'xz',
      },
    );
    [
      ['#8d8578', zf, 8],
      [palette.yellow, zf + 8, 13],
      ['#4a515d', zf + 21, 8],
    ].forEach(([color, z, h], i) =>
      k.box(43, D - 2, h, i === 1 ? '#e2c987' : color, { at: [80, 0, z + h / 2], round: 0.3 }),
    );
    k.cylinder(6, 34, palette.yellow, { at: [122, 42, 17] });
    k.sphere(6, palette.yellow, { at: [122, 42, 34] });
    k.tube(
      [
        [122, 42, 40],
        [122, 42, 66],
        [122, 10, 66],
        [122, 10, 52],
      ],
      1.2,
      palette.dark,
      { smooth: false },
    );
    const raw = pipe(
        k,
        [
          [-175, 0, 50],
          [-150, 0, 50],
        ],
        tone(v.N0),
        { gap: 10 },
      ),
      clean = pipe(
        k,
        [
          [150, 0, 25],
          [175, 0, 25],
        ],
        tone(c.final),
        { gap: 10 },
      );
    flange(k, [-175, 0, 50], [-1, 0, 0]);
    flange(k, [175, 0, 25], [1, 0, 0]);
    const spot = (n, j) => times(n, (i) => [chance(i, j), chance(i, j + 1), chance(i, j + 2)]),
      mud = spot(34, 1),
      flocs = spot(30, 5),
      fall = spot(44, 9),
      pace = 0.05 + 0.1 * (v.Q / 300);
    const small = k.dots(mud, 1.1, '#8a6a43'),
      mid = k.dots(flocs, 2, '#8a6a43'),
      big = k.dots(fall, 2.6, '#8a6a43');
    const count = (n) => Math.ceil(n * clamp(sqrt(v.N0 / 120), 0.25, 1));
    return (t) => {
      raw(t);
      clean(t);
      fast.rotation.z = t * 9;
      slow.forEach((w) => (w.rotation.y = t * 0.7));
      small.place(
        mud.slice(0, count(34)).map(([a, b, d], i) => {
          const r = 4 + 11 * a,
            w = b * 6.28 + t * (3 - 2 * a);
          return [-132 + r * cos(w), r * 1.6 * sin(w), 13 + 38 * frac(d + 0.04 * t * (i % 2 ? 1 : -1) + 1)];
        }),
      );
      mid.place(
        flocs.slice(0, count(30)).map(([a, b, d], i) => {
          const u = frac(a + t * pace);
          return [-107 + 54 * u, -24 + 48 * b, clamp(14 + 36 * d + 5 * sin(t * 0.8 + i), 12, 53)];
        }),
      );
      // Cada floco desce enquanto avança. Some ao tocar o lodo; os demais seguem para o filtro.
      big.place(
        fall.slice(0, count(44)).map(([a, b, d]) => {
          const u = frac(a + t * pace * 0.8),
            z = 53 - 4 * (1 - d) - d * 30 - u * 45 * c.ratio;
          return [-43 + 94 * u, -24 + 48 * b, max(z, zf + 3)];
        }),
      );
    };
  },
};

// Coeficientes de dispersão de Briggs para área rural, em metros.
const BRIGGS = {
  A: ['A, muito instável', 0.22, (x) => 0.2 * x],
  B: ['B, instável', 0.16, (x) => 0.12 * x],
  C: ['C, pouco instável', 0.11, (x) => (0.08 * x) / sqrt(1 + 0.0002 * x)],
  D: ['D, neutra', 0.08, (x) => (0.06 * x) / sqrt(1 + 0.0015 * x)],
  E: ['E, estável', 0.06, (x) => (0.03 * x) / (1 + 0.0003 * x)],
  F: ['F, muito estável', 0.04, (x) => (0.016 * x) / (1 + 0.0003 * x)],
};
const spread = (kind, x) => [(BRIGGS[kind][1] * x) / sqrt(1 + 0.0001 * x), BRIGGS[kind][2](x)];
/** Concentração no solo em µg/m³, com reflexão total. */
function ground({ Q, u, H, classe }, x, y = 0) {
  if (x < 1) return 0;
  const [sy, sz] = spread(classe, x);
  return ((1e6 * Q) / (PI * u * sy * sz)) * exp(-0.5 * (y / sy) ** 2 - 0.5 * (H / sz) ** 2);
}
function worst(v) {
  let best = [0, 0];
  for (let x = 50; x <= 10000; x *= 1.01) {
    const c = ground(v, x);
    if (c > best[1]) best = [x, c];
  }
  return best;
}
const pluma = {
  id: 'pro-pluma',
  name: 'Pluma de chaminé',
  words: 'gaussiana dispersão poluição atmosférica estabilidade pasquill vento emissão ar ambiental',
  icon: 'M3 21l1-12h3l1 12zM7 8c3-5 6 0 8-3s5 0 7-2M7 10c4 0 5 3 8 2s5 2 7 1',
  still: 4,
  params: [
    { key: 'Q', label: 'Emissão', unit: 'g/s', min: 1, max: 300, step: 1, value: 80 },
    { key: 'u', label: 'Vento', unit: 'm/s', min: 1, max: 12, step: 0.5, value: 5 },
    { key: 'H', label: 'Altura efetiva', unit: 'm', min: 20, max: 150, step: 1, value: 80 },
    {
      key: 'classe',
      label: 'Estabilidade',
      options: Object.entries(BRIGGS).map(([id, b]) => [id, b[0]]),
      value: 'D',
    },
    grafico,
  ],
  readings(v) {
    const [x, c] = worst(v),
      far = x > 9800,
      [sy, sz] = spread(v.classe, x);
    return [
      ['Maior concentração no solo', num(c) + ' µg/m³'],
      ['Distância do máximo', far ? 'além de 10 km' : num(x / 1000) + ' km'],
      [far ? 'σy e σz em 10 km' : 'σy e σz no máximo', num(sy) + ' m e ' + num(sz) + ' m'],
      ['No solo a 1 km', num(ground(v, 1000)) + ' µg/m³'],
    ];
  },
  model:
    'C(x, y, 0) = Q/(π·u·σy·σz)·exp(−y²/2σy²)·exp(−H²/2σz²), com σ de Briggs (rural) e reflexão total no solo. Na figura, 1 unidade vale 10 m no sentido do vento, 4 m na largura e 1 m na altura.',
  build(k, v) {
    const x0 = -168,
      W = 250,
      D = 130,
      heat = ['#cfe3cf', '#f4e3a0', '#f2a65a', '#d9433f'],
      // Escala logarítmica de 10 a 1000 µg/m³.
      tone = (c) => mix(k, heat, c < 1 ? 0 : (Math.log10(c) - 1) / 2);
    k.box(W, D, 4, '#b7cdb7', { at: [-65, 0, 2] });
    k.surface((a, b) => [lerp(-189, 59, a), lerp(-D / 2 + 1, D / 2 - 1, b), 4.4], '', {
      nu: 90,
      nv: 36,
      colors: (a, b, p) => tone(ground(v, (p[0] - x0) * 10, p[1] * 4)),
    });
    k.cylinder(8, v.H, palette.light, { at: [x0, 0, 4 + v.H / 2], top: 5 });
    for (const s of [0.86, 0.68])
      k.cylinder(5.2 + 3 * (1 - s), v.H * 0.08, palette.red, {
        at: [x0, 0, 4 + v.H * s],
        top: 5.2 + 3 * (1 - s) - 0.24,
      });
    k.box(22, 24, 16, palette.steel, { at: [x0 - 2, 26, 12] });
    // Contornos da pluma em 1 e 2 desvios-padrão, até o limite da figura.
    let reach = 222;
    while (reach > 20 && v.H + 2 * spread(v.classe, reach * 10)[1] > 215) reach -= 2;
    for (const [m, opacity] of [[1.2, 0.2]])
      k.surface(
        (a, b) => {
          const d = 2 + reach * a,
            [sy, sz] = spread(v.classe, d * 10),
            w = 2 * PI * b;
          return [
            x0 + d,
            clamp(((m * sy) / 4 + 3 * exp(-d / 8)) * cos(w), -80, 80),
            4.6 + max(0, v.H + (m * sz + 3 * exp(-d / 8)) * sin(w)),
          ];
        },
        '#5d6b80',
        { nu: 40, nv: 28, opacity },
      );
    const normal = (i, j) => sqrt(-2 * log(chance(i, j) + 1e-6)) * cos(2 * PI * chance(i, j + 1)),
      n = 190,
      seeds = times(n, (i) => [chance(i, 1), normal(i, 2), normal(i, 5)]);
    const spots = (t) => {
      const list = [];
      for (const [s, a, b] of seeds) {
        const d = 3 + frac(s + (t * (6 + 5 * v.u)) / 224) * 221,
          [sy, sz] = spread(v.classe, d * 10),
          y = (a * sy) / 4,
          z = abs(v.H + b * sz);
        if (abs(y) < 75 && z < 215) list.push([x0 + d, y, 5.5 + z]);
      }
      return list;
    };
    const smoke = k.dots(
      seeds.map(() => [0, 0, 0]),
      1.5,
      '#4c586b',
    );
    k.arrow([x0 - 20, -50, 30], [x0 - 20 + 8 + 4 * v.u, -50, 30], palette.green, { r: 1.5 });
    k.label('vento', [x0 - 2, -50, 41], { size: 10 });
    if (v.grafico) {
      const [x, c] = worst(v),
        span = x < 1000 ? 2 : x < 4000 ? 5 : 10;
      board(k, [150, 30, 80], 140, 106, {
        x: [0, span],
        y: [0, Number((c * 1.25).toPrecision(2))],
        xlabel: 'distância (km)',
        ylabel: 'C no solo (µg/m³)',
        series: [{ points: curve((d) => ground(v, d * 1000), 0, span, 160), color: palette.red, fill: true }],
        marks: x > 9800 ? [] : [{ at: [x / 1000, c], text: 'máximo' }],
      });
    }
    return (t) => smoke.place(spots(t));
  },
};

/* ---------- Produção e controle ---------- */

const BOX = 0.25;
/** Esteira com uma estação: cada peça ocupa 0,25 m e troca de lugar em 0,25/v. */
function lineState({ v, esp, tp }) {
  const arrive = esp / v,
    service = tp + BOX / v;
  return { arrive, service, jam: service > arrive, cycle: max(arrive, service) };
}
const esteira = {
  id: 'pro-esteira',
  name: 'Esteira com estação',
  words: 'produção linha de montagem gargalo takt cadência capacidade fila little wip',
  icon: 'M5 15a3 3 0 0 0 0 6h14a3 3 0 0 0 0-6zM4 9h5v6H4zM15 9h5v6h-5zM12 2v6M10 6l2 2l2-2',
  still: 1,
  params: [
    { key: 'v', label: 'Velocidade da esteira', unit: 'm/s', min: 0.05, max: 0.6, step: 0.01, value: 0.25 },
    { key: 'esp', label: 'Distância entre peças', unit: 'm', min: 0.3, max: 1.5, step: 0.05, value: 0.7 },
    { key: 'tp', label: 'Tempo na estação', unit: 's', min: 0.2, max: 8, step: 0.1, value: 1.2 },
  ],
  readings(p) {
    const s = lineState(p),
      inside = s.jam ? 1.2 / BOX + 1.2 / (p.v * s.cycle) : (2.4 / p.v + p.tp) / s.cycle;
    return [
      ['Chegada', num(60 / s.arrive) + ' peças/min'],
      ['Capacidade da estação', num(60 / s.service) + ' peças/min'],
      ['Produção', num(60 / s.cycle) + ' peças/min'],
      ['Estação', s.jam ? 'Gargalo, com fila' : pct(s.service / s.arrive) + ' ocupada'],
      ['Peças na esteira', num(inside, 2)],
    ];
  },
  model:
    'Chegada = v/distância; capacidade = 1/(tempo na estação + 0,25 m/v). A produção é a menor das duas, e as peças na esteira seguem a lei de Little. Esteira de 2,4 m em tempo real; a fila já está formada.',
  build(k, p) {
    const s = lineState(p),
      M = 100,
      zt = 62,
      steel = { look: 'metal' };
    for (const x of [-96, -32, 32, 96])
      for (const y of [-21, 21]) {
        k.rod([x, y, 0], [x, y, 48], 2, palette.steel, steel);
        k.cylinder(4, 2, palette.dark, { at: [x, y, 1] });
      }
    for (const y of [-22.5, 22.5]) k.box(244, 3, 10, palette.blue, { at: [0, y, 53] });
    // A correia tem seção em forma de pista: dois trechos retos e duas meias-voltas.
    const belt = [
      ...times(17, (i) => [120 + 8 * cos(PI / 2 - (i * PI) / 16), 53 + 8 * sin(PI / 2 - (i * PI) / 16)]),
      ...times(17, (i) => [-120 - 8 * sin((i * PI) / 16), 53 - 8 * cos((i * PI) / 16)]),
    ];
    k.prism(belt, 40, '#39424f', { plane: 'xz' });
    const ends = [-120, 120].map((x) => {
      const r = k.group([x, 0, 53]);
      k.cylinder(6.2, 48, palette.steel, { axis: 'y', ...steel, to: r });
      for (let i = 0; i < 3; i++)
        k.sphere(1.1, palette.dark, { at: [3.8 * cos((i * 2 * PI) / 3), -24, 3.8 * sin((i * 2 * PI) / 3)], to: r });
      return r;
    });
    const marks = times(12, () => k.box(1.6, 39, 0.5, '#6d7887', { at: [0, 0, 61.2] }));
    // Estação: pórtico, cabeçote e sinaleiro.
    for (const y of [-31, 31]) k.box(7, 7, 124, palette.dark, { at: [0, y, 62] });
    k.box(14, 70, 12, palette.dark, { at: [0, 0, 126] });
    const head = k.group([0, 0, 0]);
    k.cylinder(3, 34, palette.steel, { at: [0, 0, 17], ...steel, to: head });
    k.cylinder(8, 6, palette.orange, { to: head });
    k.cylinder(4, 10, s.jam ? palette.red : palette.green, { at: [0, -24, 137], look: 'glow' });
    const crate = (done) =>
      times(22, () => {
        const b = k.group();
        k.box(18, 22, 15, palette.wood, { to: b });
        k.box(18.4, 5, 15.3, done ? palette.green : '#d9b98c', { to: b });
        return b;
      });
    const before = crate(false),
      after = crate(true);
    const put = (list, xs) =>
      list.forEach((b, i) => {
        b.visible = i < xs.length;
        if (b.visible) b.position.set(xs[i] * M, 0, zt + 7.2);
      });
    return (t) => {
      const phase = t % s.cycle,
        left = [],
        right = [];
      let press;
      if (s.jam) {
        // Regime com gargalo: a fila avança uma posição a cada ciclo.
        const go = max(0, phase - p.tp) * p.v;
        press = phase < p.tp ? phase / p.tp : 0;
        for (let i = press ? 0 : 1; i * BOX - go < 1.2; i++) left.push(-i * BOX + go);
        for (let x = go + (phase < p.tp ? p.v * (s.cycle - p.tp) : 0), i = 0; i < 22; i++) {
          const at = phase < p.tp ? x + p.v * phase + i * p.v * s.cycle : x + i * p.v * s.cycle;
          if (at < 1.2) right.push(at);
        }
      } else {
        press = 0;
        const reach = 1.2 / p.v;
        for (let age = phase; age < 2 * reach + p.tp; age += s.cycle) {
          if (age < reach) left.push(-1.2 + age * p.v);
          else if (age < reach + p.tp) {
            press = (age - reach) / p.tp;
            left.push(0);
          } else right.push((age - reach - p.tp) * p.v);
        }
      }
      put(before, left);
      put(after, right);
      head.position.z = 96 - 13.5 * min(1, 5 * min(press, 1 - press));
      marks.forEach((m, i) => (m.position.x = frac(i / 12 + (t * p.v) / 2.4) * 238 - 119));
      ends.forEach((r) => (r.rotation.y = (t * p.v * M) / 8));
    };
  },
};

const ARM = { h: 0.4, a: 0.4, b: 0.35, tool: 0.1 };
const DEG = PI / 180;
/** Ângulos e posição da garra. Na inversa, resolve com o cotovelo para cima. */
function armPose(p) {
  const { h, a, b, tool } = ARM;
  let q1 = p.q1 * DEG,
    q2 = p.q2 * DEG,
    q3 = p.q3 * DEG,
    ok = true;
  if (p.modo === 'inversa') {
    const r = Math.hypot(p.px, p.py),
      z = p.pz + tool - h,
      c = (r * r + z * z - a * a - b * b) / (2 * a * b);
    ok = abs(c) <= 1;
    q1 = r > 1e-6 ? Math.atan2(p.py, p.px) : 0;
    q3 = -Math.acos(clamp(c, -1, 1));
    q2 = Math.atan2(z, r) - Math.atan2(b * sin(q3), a + b * cos(q3));
  }
  const r = a * cos(q2) + b * cos(q2 + q3);
  return {
    q: [q1, q2, q3],
    ok,
    r,
    at: [r * cos(q1), r * sin(q1), h + a * sin(q2) + b * sin(q2 + q3) - tool],
    det: a * b * sin(q3) * r,
  };
}
const direct = (v) => v.modo === 'direta',
  inverse = (v) => v.modo === 'inversa';
const robo = {
  id: 'pro-robo',
  name: 'Braço robótico',
  words: 'cinemática direta inversa juntas manipulador automação garra jacobiano',
  icon: 'M4 21h8M8 21v-5M8 14L12 5L19 9M19 9v5M17 17v-3h4v3M8 14m-2 0a2 2 0 1 0 4 0a2 2 0 1 0 -4 0',
  params: [
    {
      key: 'modo',
      label: 'Cinemática',
      options: [
        ['direta', 'Direta: informo os ângulos'],
        ['inversa', 'Inversa: informo a posição'],
      ],
      value: 'direta',
    },
    { key: 'q1', label: 'Base θ₁', unit: '°', min: -170, max: 170, step: 1, value: -20, when: direct },
    { key: 'q2', label: 'Ombro θ₂', unit: '°', min: 20, max: 130, step: 1, value: 75, when: direct },
    { key: 'q3', label: 'Cotovelo θ₃', unit: '°', min: -120, max: 0, step: 1, value: -85, when: direct },
    { key: 'px', label: 'Posição x', unit: 'm', min: -0.7, max: 0.7, step: 0.01, value: 0.45, when: inverse },
    { key: 'py', label: 'Posição y', unit: 'm', min: -0.7, max: 0.7, step: 0.01, value: -0.2, when: inverse },
    { key: 'pz', label: 'Altura z', unit: 'm', min: 0, max: 0.9, step: 0.01, value: 0.2, when: inverse },
    { key: 'alcance', label: 'Mostrar alcance', value: true },
  ],
  readings(p) {
    const s = armPose(p),
      m = (x) => num(round(x * 1000) / 1000) + ' m';
    const angles = s.q.map((q) => num(round(q / DEG))).join('°, ') + '°';
    if (!s.ok)
      return [
        ['Alvo', 'Fora de alcance'],
        ['Ponto mais próximo', s.at.map((x) => num(round(x * 100) / 100)).join('; ') + ' m'],
      ];
    return [
      ['x da garra', m(s.at[0])],
      ['y da garra', m(s.at[1])],
      ['z da garra', m(s.at[2])],
      ['θ₁, θ₂, θ₃', angles],
      [
        'Determinante do jacobiano',
        num(round(abs(s.det) * 1e5) / 1e5) + (abs(s.det) < 2e-3 ? ' m³ (singular)' : ' m³'),
      ],
    ];
  },
  model:
    'r = 0,40·cos θ₂ + 0,35·cos(θ₂+θ₃); z = 0,40 + 0,40·sen θ₂ + 0,35·sen(θ₂+θ₃) − 0,10. θ₃ é relativo ao braço e o punho mantém a garra na vertical. Limites das juntas não são aplicados na inversa.',
  build(k, p) {
    const s = armPose(p),
      M = 160,
      steel = { look: 'metal' },
      { h, a, b, tool } = ARM;
    k.box(72, 72, 5, palette.dark, { at: [0, 0, 2.5] });
    k.cylinder(24, 14, palette.steel, { at: [0, 0, 12], top: 20, ...steel });
    const base = k.group();
    base.rotation.z = s.q[0];
    k.cylinder(17, 22, palette.orange, { at: [0, 0, 30], top: 13, to: base });
    k.box(22, 11, 34, palette.orange, { at: [0, 0, 52], to: base, round: 4 });
    const joint = (at, r, wide) => {
      k.cylinder(r, wide, palette.dark, { at, axis: 'y', to: base });
      k.cylinder(r * 0.55, wide + 1.6, palette.light, { at, axis: 'y', ...steel, to: base });
    };
    const shoulder = [0, 0, h * M],
      elbow = [a * M * cos(s.q[1]), 0, shoulder[2] + a * M * sin(s.q[1])],
      wrist = [s.r * M, 0, elbow[2] + b * M * sin(s.q[1] + s.q[2])];
    k.rod(shoulder, elbow, 7, palette.orange, { to: base });
    k.rod(elbow, wrist, 5.2, palette.orange, { to: base });
    joint(shoulder, 11, 26);
    joint(elbow, 9, 20);
    joint(wrist, 6, 14);
    const hand = [wrist[0], 0, wrist[2] - tool * M];
    k.rod(wrist, [hand[0], 0, hand[2] + 9], 3, palette.steel, { ...steel, to: base });
    k.box(6, 18, 3, palette.dark, { at: [hand[0], 0, hand[2] + 8], to: base });
    for (const y of [-6.5, 6.5]) k.box(4, 2.4, 10, palette.dark, { at: [hand[0], y, hand[2] + 3], to: base });
    k.sphere(2.4, palette.pink, { at: hand, look: 'glow', to: base });
    for (const [tip, color] of [
      [[46, 0, 0], palette.red],
      [[0, 46, 0], palette.green],
      [[0, 0, 0], palette.blue],
    ])
      k.arrow([-58, -58, 4], [-58 + tip[0], -58 + tip[1], color === palette.blue ? 50 : 4], color, { r: 1.2 });
    k.label('x', [-4, -58, 6], { size: 10, color: palette.red });
    k.label('y', [-58, -4, 6], { size: 10, color: palette.green });
    k.label('z', [-58, -58, 58], { size: 10, color: palette.blue });
    if (p.alcance) {
      const R = (a + b) * M;
      k.torus(R, 0.7, palette.teal, { at: [0, 0, 1] });
      k.line(
        times(61, (i) => [R * cos((i * PI) / 60), 0, h * M + R * sin((i * PI) / 60)]),
        palette.teal,
        { dashed: true, to: base },
      );
      // Sombra da garra no piso, para ler x e y.
      k.line(
        [
          [0, 0, 1],
          [s.at[0] * M, s.at[1] * M, 1],
          [s.at[0] * M, s.at[1] * M, s.at[2] * M],
        ],
        palette.pink,
      );
    }
    if (inverse(p)) {
      const target = [p.px * M, p.py * M, p.pz * M + 0.1];
      k.torus(7, 0.9, s.ok ? palette.green : palette.red, { at: target, look: 'glow' });
      k.torus(7, 0.9, s.ok ? palette.green : palette.red, { at: target, axis: 'y', look: 'glow' });
    }
  },
};

const LOOP = { span: 800, stepAt: 40, upsetAt: 440, h0: 0.4, Qmax: 12, Cv: 5, A: 1, H: 2, lag: 8 };
/** Nível controlado pela vazão de entrada, com atraso de 8 s no sensor e na válvula. */
function pidRun({ acao, Kc, Ti, Td, sp, carga }) {
  const { span, stepAt, upsetAt, h0, Qmax, Cv, A, H, lag } = LOOP,
    u0 = (Cv * sqrt(h0 * H)) / Qmax,
    level = [h0],
    valve = [u0];
  let h = h0,
    seen = h0,
    u = u0,
    sum = 0;
  for (let s = 1; s <= span; s++) {
    const goal = s < stepAt ? h0 : sp / 100,
      load = s < upsetAt ? 1 : 1 + carga / 100;
    for (let j = 0; j < 2; j++) {
      const slope = (h - seen) / lag;
      seen += slope * 0.5;
      const e = goal - seen,
        raw = u0 + Kc * (e + sum - (acao === 'PID' ? Td * slope : 0)),
        out = clamp(raw, 0, 1);
      // O integrador para quando a válvula satura.
      if (acao !== 'P' && (raw === out || (raw - out) * e < 0)) sum += (e / Ti) * 0.5;
      u += ((out - u) / lag) * 0.5;
      h = clamp(h + ((u * Qmax - load * Cv * sqrt(max(h, 0) * H)) / 1000 / A / H) * 0.5, 0, 1);
    }
    level.push(h);
    valve.push(u);
  }
  return { level, valve };
}
const pid = {
  id: 'pro-pid',
  name: 'Controle PID de nível',
  words: 'malha fechada controlador proporcional integral derivativo setpoint sintonia automação',
  icon: 'M3 8v12h9V8M3 13h9M16 12m-4 0M19 10m-3 0a3 3 0 1 0 6 0a3 3 0 1 0 -6 0M12 14h4v-2M19 7V3H7v3',
  still: 12,
  params: [
    {
      key: 'acao',
      label: 'Controlador',
      options: [
        ['P', 'P'],
        ['PI', 'PI'],
        ['PID', 'PID'],
      ],
      value: 'PI',
    },
    { key: 'Kc', label: 'Ganho Kc', unit: '%/%', min: 0.5, max: 25, step: 0.1, value: 5 },
    {
      key: 'Ti',
      label: 'Tempo integral',
      unit: 's',
      min: 10,
      max: 300,
      step: 1,
      value: 70,
      when: (v) => v.acao !== 'P',
    },
    {
      key: 'Td',
      label: 'Tempo derivativo',
      unit: 's',
      min: 0,
      max: 30,
      step: 0.5,
      value: 10,
      when: (v) => v.acao === 'PID',
    },
    { key: 'sp', label: 'Nível desejado', unit: '%', min: 50, max: 85, step: 1, value: 70 },
    { key: 'carga', label: 'Aumento do consumo', unit: '%', min: 0, max: 40, step: 1, value: 25 },
    grafico,
  ],
  readings(v) {
    const { level } = pidRun(v),
      goal = v.sp / 100,
      size = goal - LOOP.h0,
      first = level.slice(LOOP.stepAt, LOOP.upsetAt),
      over = max(0, max(...first) - goal) / size;
    const late = first.findLastIndex((h) => abs(h - goal) > 0.05 * size),
      offset = (h) => num(round((goal - h) * 1000) / 10) + ' %';
    return [
      ['Sobressinal', pct(over < 5e-4 ? 0 : over, 2)],
      ['Acomodação (±5 %)', late >= first.length - 10 ? 'Não acomoda em 400 s' : late + 1 + ' s'],
      ['Erro antes da perturbação', offset(first.at(-1))],
      ['Erro no fim', offset(level.at(-1))],
    ];
  },
  model:
    'u = u₀ + Kc·(e + ∫e dt/Tᵢ − T_d·dy/dt); A·dh/dt = 12·u − 5·√h (L/s, h em m). Tanque de 1 m² × 2 m, atraso de 8 s no sensor e na válvula, válvula limitada de 0 a 100 %. A animação mostra 800 s em 20 s.',
  build(k, v) {
    const { level, valve } = pidRun(v),
      X = -25,
      zb = 40,
      R = 32,
      steel = { look: 'metal' };
    feet(k, R - 3, zb - 4, [X, 0]);
    const setLevel = vessel(k, X, zb, R, 100);
    const inflow = pipe(
        k,
        [
          [-175, 0, 150],
          [X - 12, 0, 150],
          [X - 12, 0, 136],
        ],
        palette.water,
        { r: 5 },
      ),
      outflow = pipe(
        k,
        [
          [X + R, 0, 50],
          [50, 0, 50],
        ],
        palette.water,
        { r: 5, gap: 14 },
      );
    flange(k, [-175, 0, 150], [-1, 0, 0], { r: 10 });
    flange(k, [50, 0, 50], [1, 0, 0], { r: 10 });
    k.rod([-155, 0, 0], [-155, 0, 144], 2.2, palette.steel, steel);
    k.box(16, 16, 3, palette.dark, { at: [-155, 0, 1.5] });
    const jet = k.cylinder(2.6, 1, '#5fb4e6', { at: [X - 12, 0, 100], opacity: 0.8, sides: 16 });
    // Válvula de controle com atuador de diafragma.
    const xv = -115;
    for (const i of [-1, 1]) {
      k.cylinder(i < 0 ? 11 : 4, 13, palette.dark, { at: [xv + i * 6.5, 0, 150], axis: 'x', top: i < 0 ? 4 : 11 });
      k.cylinder(12, 3, palette.steel, { at: [xv + i * 14, 0, 150], axis: 'x', ...steel });
    }
    k.rod([xv, 0, 154], [xv, 0, 176], 1.8, palette.steel, steel);
    k.lathe(
      [
        [3, 172],
        [15, 178],
        [15, 181],
        [9, 187],
        [0, 189],
      ],
      palette.orange,
      { at: [xv, 0, 0] },
    );
    const stem = k.cylinder(3.4, 2.4, palette.red, { at: [xv, 0, 160] });
    // Transmissor, controlador e sinais elétricos tracejados.
    k.box(10, 14, 18, palette.green, { at: [X - R - 9, 0, 90] });
    k.sphere(4, palette.green, { at: [X - R - 9, -7, 93] });
    k.box(34, 8, 28, palette.dark, { at: [-115, 0, 90] });
    k.rod([-115, 2, 0], [-115, 2, 76], 2.4, palette.steel, steel);
    k.box(22, 18, 3, palette.dark, { at: [-115, 2, 1.5] });
    const screen = k.panel(29, 22, () => {}, { at: [-115, -4.3, 90], background: '#0f2233' });
    const write = (h, u, goal) =>
      screen.redraw((ctx, w, H) => {
        const bar = (x, f, color) => {
          ctx.fillStyle = '#2b4256';
          ctx.fillRect(x * w, H * 0.12, w * 0.2, H * 0.58);
          ctx.fillStyle = color;
          ctx.fillRect(x * w, H * (0.7 - 0.58 * f), w * 0.2, H * 0.58 * f);
        };
        bar(0.1, goal, '#f8fafc');
        bar(0.4, h, '#5fc0ff');
        bar(0.7, u, '#ffab5e');
        ctx.fillStyle = '#dbe7f2';
        ctx.font = `600 ${H * 0.2}px system-ui, sans-serif`;
        ctx.textAlign = 'center';
        ['SP', 'h', 'u'].forEach((s, i) => ctx.fillText(s, w * (0.2 + 0.3 * i), H * 0.92));
      });
    const signal = (points) => k.line(points, palette.purple, { dashed: true });
    signal([
      [X - R - 14, -3, 90],
      [-98, -3, 90],
    ]);
    signal([
      [-132, -3, 90],
      [-142, -3, 90],
      [-142, -3, 180],
      [-130, -3, 180],
    ]);
    const series = (list) => list.filter((_, i) => i % 4 === 0).map((y, i) => [i * 4, 100 * y]);
    const plot = v.grafico
      ? board(k, [148, 0, 100], 166, 122, {
          x: [0, LOOP.span],
          y: [0, 100],
          xlabel: 'tempo (s)',
          ylabel: '%',
          title: 'Nível (azul) e válvula (laranja)',
          series: [
            {
              points: [
                [0, 40],
                [40, 40],
                [40, v.sp],
                [800, v.sp],
              ],
              color: palette.dark,
              dashed: true,
              width: 2.5,
            },
            { points: series(valve), color: palette.orange, width: 2.5 },
            { points: series(level), color: palette.water },
          ],
        })
      : null;
    let filled = 0,
      drained = 0;
    const show = slowly((i) => {
      plot?.plot({ marks: [{ at: [i, 100 * level[i]], color: palette.water }] });
      write(level[i], valve[i], i < LOOP.stepAt ? LOOP.h0 : v.sp / 100);
    }, 0.1);
    return (t, dt) => {
      const i = floor(((t % 20) / 20) * LOOP.span),
        h = level[i],
        top = zb + 100 * h;
      setLevel(h);
      jet.scale.set(sqrt(valve[i] / 0.6), sqrt(valve[i] / 0.6), max(0.1, 137 - top));
      jet.position.z = (137 + top) / 2;
      stem.position.z = 158 + 9 * valve[i];
      filled += dt * valve[i] * 1.8;
      drained += dt * sqrt(h) * (i < LOOP.upsetAt ? 1 : 1 + v.carga / 100);
      inflow(filled);
      outflow(drained);
      show(i);
    };
  },
};

/* ---------- Cenas ---------- */

const cold = palette.water,
  warm = palette.orange;
const fluxograma = {
  id: 'pro-cena-fluxograma',
  name: 'Do tanque ao reator aquecido',
  hint: 'Fluxo, calor e reação',
  build({ part, pin, step }) {
    // 50 L/min de solução aquosa: os mesmos 0,83 kg/s no tanque, no trocador e no reator.
    const feed = { Q: 50, mf: 0.83, Qe: 0.83 },
      base = { Tq: 90, Tf: 25, mq: 1.5, mf: feed.mf, UA: 3, arranjo: 'contra', tubos: 'frio' },
      heated = (change) => round(exchange({ ...base, ...change }).coldOut),
      displayTemp = (change) => num(Math.round(exchange({ ...base, ...change }).coldOut * 10) / 10);
    const tank = part('pro-tanque', {
      x: -325,
      y: -25,
      name: 'Tanque de carga',
      params: { Qe: feed.Qe, saida: 'bomba', Qs: feed.Qe, A: 2, h0: 1.4, grafico: false },
    });
    part('pro-linha', { x: -225, y: -25, color: cold, params: { x: 50, z0: 50, z1: 50 } });
    part('pro-bomba', { x: -125, params: { n: 1020, Hs: 10.5, K: 0.5, grafico: false } });
    part('pro-linha', { x: -50, color: cold, params: { x: 100, z0: 100, z1: 150, quebra: 'inicio' } });
    const heater = part('pro-trocador', { x: 100, name: 'Aquecedor', params: { ...base, base: 75, grafico: false } });
    part('pro-linha', { x: 225, color: warm, params: { x: 50, z0: 150, z1: 125 } });
    const reactor = part('pro-cstr', {
      x: 325,
      params: { Q: feed.Q, V: 1000, T: heated({}), n: '1', C0: 1, grafico: false },
    });
    const geral = { turn: -14, tilt: 70, zoom: 88 },
      detalhe = { turn: -14, tilt: 70, zoom: 120, pan: [0.1, 0] };
    pin('Carga', tank, [0, 0, 140], [-30, -55], '#4053bb', [0]);
    pin('Aquecedor', heater, [0, 0, 190], [0, -45], '#ee7d2b', [0, 1]);
    pin('Reator', reactor, [0, 0, 175], [0, -40], '#4053bb', [0, 3]);
    step('Fluxo do processo', geral, [], {
      badge: 'Carga → aquecimento → reação',
      note: 'A solução sai do tanque, recebe calor no trocador e segue para o reator.',
    });
    step('Saída do aquecedor', detalhe, [], {
      focus: [heater],
      badge: `UA = 3 kW/K · ${displayTemp({})} °C`,
      note: `A água entra a 25 °C e sai a ${displayTemp({})} °C, aquecida pela corrente quente de 90 °C.`,
    });
    step(
      'Mais troca térmica',
      detalhe,
      [
        [heater, { UA: 12 }],
        [reactor, { T: heated({ UA: 12 }) }],
      ],
      {
        focus: [heater],
        badge: `UA = 12 kW/K · ${displayTemp({ UA: 12 })} °C`,
        note: `Com mais área de troca, a saída sobe de ${displayTemp({})} para ${displayTemp({ UA: 12 })} °C.`,
      },
    );
    step(
      'Maior tempo no reator',
      { turn: -14, tilt: 70, zoom: 110, pan: [-0.25, 0] },
      [
        [heater, { UA: 12 }],
        [reactor, { T: heated({ UA: 12 }), V: 2000 }],
      ],
      {
        focus: [reactor],
        badge: `${displayTemp({ UA: 12 })} °C · τ = 40 min`,
        note: `O reator de 2.000 L recebe a corrente a ${displayTemp({ UA: 12 })} °C; V/Q dá 40 min.`,
      },
    );
  },
};

const bombeamento = {
  id: 'pro-cena-bombeamento',
  name: 'Como a válvula afeta a bomba',
  hint: 'Restrição muda vazão e altura',
  build({ part, pin, step }) {
    const open = { n: 1750, Hs: 10, K: 0.03 },
      shut = { ...open, K: 0.3 },
      fast = { ...shut, n: 2300 },
      flow = (p) => round(pumpPoint(p).Q * 10) / 10,
      valveState = (p) => {
        const q = pumpPoint(p).Q,
          kvEq = 3.6 / Math.sqrt(p.K * 0.0978),
          kv = 3.6 / Math.sqrt(open.K * 0.0978),
          dp = Math.min(400, Math.max(5, Math.round((((q * 3.6) / kvEq) ** 2 * 100) / 5) * 5));
        return { x: Math.round((kvEq / kv) * 100), kv: Math.round(kv), dp };
      };
    const low = part('pro-tanque', {
      x: -325,
      y: -25,
      name: 'Reservatório inferior',
      params: { Qe: flow(open), saida: 'bomba', Qs: flow(open), A: 3, h0: 1.5, grafico: false },
    });
    part('pro-linha', { x: -225, y: -25, color: cold, params: { x: 50, z0: 50, z1: 50 } });
    const pump = part('pro-bomba', { x: -125, params: open });
    part('pro-linha', { x: -50, color: cold, params: { x: 100, z0: 100, z1: 250, quebra: 'inicio' } });
    const valve = part('pro-valvula', {
      x: 50,
      lift: 200,
      params: { tipo: 'globo', ...valveState(open), grafico: false },
    });
    part('pro-linha', { x: 150, color: cold, params: { x: 100, z0: 250, z1: 250 } });
    const high = part('pro-tanque', {
      x: 275,
      name: 'Reservatório superior',
      params: { Qe: flow(open), saida: 'bomba', Qs: flow(open), A: 3, h0: 1, base: 100, grafico: false },
    });
    const geral = { turn: -8, tilt: 76, zoom: 85 },
      detalhe = { turn: -8, tilt: 76, zoom: 115, pan: [0, 0.08] };
    pin('Válvula', valve, [0, 0, 112], [0, -42], '#ee7d2b', [0, 1]);
    const at = (p) => [
      [pump, p],
      [valve, valveState(p)],
      [low, { Qe: flow(p), Qs: flow(p) }],
      [high, { Qe: flow(p), Qs: flow(p) }],
    ];
    step('Bomba e circuito', geral, at(open), {
      badge: 'Q = 19,1 L/s · H = 21 m',
      note: 'Com a válvula aberta, a curva da bomba e a do sistema se cruzam em 19,1 L/s e 21 m.',
    });
    step('Válvula aberta', detalhe, at(open), {
      focus: [pump, valve],
      badge: 'Q = 19,1 L/s · H = 21 m',
      note: 'Com a válvula aberta, o ponto de operação fica em 19,1 L/s e 21 m.',
    });
    step('Válvula restringida', detalhe, at(shut), {
      focus: [pump, valve],
      badge: 'Q = 8,16 L/s · H = 30 m',
      note: 'Fechar parcialmente a válvula reduz a vazão para 8,16 L/s e eleva a altura para 30 m.',
    });
    step('Rotação maior', detalhe, at(fast), {
      focus: [pump, valve],
      badge: 'Q = 11,7 L/s · H = 51,2 m',
      note: 'A 2.300 rpm e com a mesma válvula, a operação muda para 11,7 L/s e 51,2 m.',
    });
  },
};

const reatores = {
  id: 'pro-cena-reatores',
  name: 'Mistura completa ou fluxo pistonado?',
  hint: 'CSTR e PFR lado a lado',
  build({ part, pin, step }) {
    const same = { Q: 50, V: 1000, T: 50, n: '1', C0: 1 };
    const a = part('pro-cstr', { x: -180, params: { ...same, grafico: true } }),
      b = part('pro-pfr', { x: 180, params: { ...same, ver: 'levenspiel' } });
    const geral = { turn: -6, tilt: 74, zoom: 115 },
      detalhe = { turn: -6, tilt: 74, zoom: 115 };
    pin('Saída do CSTR', a, [60, 0, 72], [30, 55], '#4053bb', [0]);
    pin('PFR: perfil no caminho', b, [-60, 0, 68], [-30, 110], '#4053bb', [0]);
    step('Mistura e perfil', geral, [], {
      focus: [a, b],
      badge: 'X: CSTR 65,6 % · PFR 85,1 %',
      note: 'Com 1.000 L e 50 L/min, o tanque mistura a carga; X = 65,6% no CSTR e 85,1% no PFR.',
    });
    step(
      'Vazão maior',
      detalhe,
      [
        [a, { Q: 150 }],
        [b, { Q: 150 }],
      ],
      {
        focus: [a, b],
        badge: 'X: CSTR 38,8 % · PFR 47 %',
        note: 'A 150 L/min, o tempo cai para 6,67 min e X cai nos dois reatores.',
      },
    );
    step(
      'Cinética ordem 2',
      detalhe,
      [
        [a, { n: '2' }],
        [b, { n: '2' }],
      ],
      {
        focus: [a, b],
        badge: 'n = 2 · X: CSTR 49,2 % · PFR 65,6 %',
        note: 'Com n = 2 e 50 L/min, a conversão é 49,2% no CSTR e 65,6% no PFR.',
      },
    );
  },
};

const reynolds = {
  id: 'pro-cena-reynolds',
  name: 'Quando o escoamento fica turbulento',
  hint: 'Corante revela o regime',
  build({ part, pin, step }) {
    const size = { D: 30, L: 300 };
    const oil = part('pro-tubo', { y: 70, lift: 45, params: { ...size, v: 0.05, fluido: 'oleo' } }),
      water = part('pro-tubo', { y: -50, params: { ...size, v: 0.05 } });
    const geral = { turn: -10, tilt: 70, zoom: 130 },
      detalhe = { turn: -10, tilt: 70, zoom: 150, pan: [0, 0] };
    pin('Óleo', oil, [-60, 0, 74], [-20, -60], '#4053bb', [0, 1, 2]);
    pin('Água', water, [-60, 0, 28], [-30, 60], '#4053bb', [0, 1, 2]);
    const both = (v) => [
      [oil, { v }],
      [water, { v }],
    ];
    step('Regime laminar', geral, both(0.05), {
      focus: [oil, water],
      badge: 'Água: Re = 1.500 · óleo: Re ≈ 26',
      note: 'Nos tubos iguais, a água tem Re = 1.500 e o óleo ≈ 26; ambos mantêm filete laminar.',
    });
    step('Água em transição', detalhe, both(0.1), {
      focus: [water],
      badge: 'Água: Re = 2.990 · transição',
      note: 'Ao acelerar a água, Re chega a 2.990 e o filete começa a se espalhar.',
    });
    step('Água turbulenta', detalhe, both(1), {
      focus: [water],
      badge: 'Água: Re = 29.900',
      note: 'Com Re = 29.900, a água mistura o corante e deixa o regime laminar.',
    });
  },
};

const destilacao = {
  id: 'pro-cena-destilacao',
  name: 'Como o refluxo muda a destilação',
  hint: 'Refluxo e vaporização da carga',
  build({ part, pin, step }) {
    const c = part('pro-coluna', { x: -30 });
    const geral = { turn: -10, tilt: 76, zoom: 125, pan: [0, 0.07] },
      detalhe = { turn: -10, tilt: 76, zoom: 130, pan: [0, 0.07] };
    pin('Carga', c, [-150, 0, 125], [-30, -55], '#4053bb', [0]);
    pin('Destilado', c, [50, 0, 200], [45, -45], '#4053bb', [0]);
    pin('Produto de fundo', c, [50, 0, 50], [35, 65], '#4053bb', [0]);
    step('Coluna e produtos', geral, [], {
      badge: 'R/Rmín = 1,5 · 11,7 estágios',
      note: 'A coluna separa a carga em um produto de topo e outro de fundo.',
    });
    step('Perto do refluxo mínimo', detalhe, [[c, { fator: 1.05 }]], {
      badge: 'R/Rmín = 1,05 · 19,8 estágios',
      note: 'Ao baixar o refluxo para 1,05·Rmín, a coluna precisa de 19,8 estágios teóricos.',
    });
    step('Refluxo alto', detalhe, [[c, { fator: 5 }]], {
      badge: 'R/Rmín = 5 · 7,68 estágios',
      note: 'Com refluxo cinco vezes o mínimo, o cálculo mostra 7,68 estágios teóricos.',
    });
  },
};

const controle = {
  id: 'pro-cena-pid',
  name: 'Como cada ação do PID responde',
  hint: 'P, PI e PID comparados',
  build({ part, pin, step }) {
    const c = part('pro-pid', { x: -20, params: { acao: 'P', Kc: 5, Ti: 60, Td: 10, sp: 55, carga: 40 } });
    const geral = { turn: -10, tilt: 76, zoom: 130 },
      detalhe = { turn: -10, tilt: 76, zoom: 190, pan: [-0.16, 0.02] };
    pin('Controlador', c, [-115, 0, 76], [-65, 70], '#4053bb', [0]);
    pin('Válvula', c, [-115, 0, 189], [-30, -45], '#4053bb', [0]);
    pin('Sensor', c, [-66, 0, 82], [30, 115], '#4053bb', [0]);
    step('Proporcional, ganho baixo', geral, [], {
      badge: 'P · Kc = 5 · erro final = 4,3 %',
      note: 'O sensor mede o nível e a ação P abre a válvula na medida do erro; o nível para abaixo do desejado.',
    });
    step('Proporcional, ganho alto', detalhe, [[c, { acao: 'P', Kc: 20 }]], {
      badge: 'P · Kc = 20 · erro final = 1,2 %',
      note: 'Aumentar o ganho reduz o erro, mas não o elimina, e o nível sobe demais antes de acomodar (sobressinal de 17 %).',
    });
    step('Ação integral', detalhe, [[c, { acao: 'PI', Kc: 20 }]], {
      badge: 'PI · erro final = 0 % · acomoda em 175 s',
      note: 'A integral acumula o erro até zerá-lo, mas o nível ainda ultrapassa e oscila.',
    });
    step('Ação derivativa', detalhe, [[c, { acao: 'PID', Kc: 20 }]], {
      badge: 'PID · sobressinal 18 % → 5,5 % · 86 s',
      note: 'A derivativa freia a subida: o nível quase não ultrapassa e acomoda na metade do tempo.',
    });
  },
};

export default {
  id: 'processos',
  name: 'Processos',
  icon: 'M4 21V9a4 4 0 0 1 8 0v12zM4 13h8M12 9h8v6M16 15h8v6h-8zM1 17h3',
  groups: [
    { name: 'Equipamentos', parts: [tanque, cstr, pfr, trocador, coluna] },
    { name: 'Tubulação', parts: [tubo, linha, valvula, bomba] },
    { name: 'Energia e ambiente', parts: [rankine, eolica, hidreletrica, eta, pluma] },
    { name: 'Produção e controle', parts: [esteira, robo, pid] },
  ],
  scenes: [fluxograma, bombeamento, reatores, reynolds, destilacao, controle],
};
