import { num, palette } from './kit.js';

/*
 * Convenções desta disciplina:
 * - Peças para montar circuitos têm terminais em x = ±50, y = 0 e contato em z = 4. Com as peças em múltiplos
 *   de 25, os terminais se encontram. A corrente convencional positiva vai de -x para +x.
 * - Nos gráficos: tensão em azul, corrente em laranja, entrada em verde-azulado e saída em roxo.
 * - Pontos amarelos: corrente convencional. Pontos azuis: elétrons, no sentido contrário.
 */
const TERM = 50;
const TRACK = 8;
const TAU = 2 * Math.PI;
const wave = { v: palette.blue, i: palette.orange, in: palette.teal, out: palette.purple };
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const range = (n, f) => Array.from({ length: n }, (_, i) => f(i));
const plain = (x, digits) =>
  x.toLocaleString('pt-BR', { minimumFractionDigits: digits, maximumFractionDigits: digits, useGrouping: false });
const PREFIXES = [
  [1e6, 'M'],
  [1e3, 'k'],
  [1, ''],
  [1e-3, 'm'],
  [1e-6, 'µ'],
  [1e-9, 'n'],
  [1e-12, 'p'],
];
/** Número com prefixo do SI: 0,0047 A vira 4,7 mA. */
function si(x, unit, digits = 3) {
  const size = Math.abs(x);
  if (size < 1e-13) return '0 ' + unit;
  const [scale, prefix] = PREFIXES.find(([s]) => size >= s * 0.9995) || PREFIXES.at(-1);
  return num(x / scale, digits) + ' ' + prefix + unit;
}
/** Verdadeiro no máximo 12 vezes por segundo, para textos e gráficos. */
function beats() {
  let last;
  return (t) => {
    const now = Math.floor(t * 12);
    return now !== last && ((last = now), true);
  };
}

/* ---------- Desenho ---------- */

/** Condutor com cantos vivos. */
function wire(k, points, color = palette.steel, { r = 1.5, to, look = 'metal' } = {}) {
  points.forEach((p, i) => {
    if (i) k.rod(points[i - 1], p, r, color, { to, look, sides: 12 });
    if (i && i < points.length - 1) k.mesh(new k.T.SphereGeometry(r, 12, 8), color, { at: p, to, look });
  });
}
const PLUS = palette.red,
  MINUS = palette.blue;
/** Terminais na altura comum. Cores opcionais marcam a polaridade. */
function pads(k, marks = [], xs = [-TERM, TERM]) {
  xs.forEach((x, i) => {
    k.cylinder(6.5, 2.4, marks[i] || palette.dark, { at: [x, 0, 1.2] });
    k.cylinder(4.6, 4, palette.brass, { at: [x, 0, 2], look: 'metal' });
  });
}
/** Texto ou desenho sobre uma face, com fundo transparente. draw(ctx) usa unidades da peça e origem no centro. */
function decal(k, w, h, draw, { at, to = k.root, flat } = {}) {
  const canvas = document.createElement('canvas');
  canvas.width = w * 8;
  canvas.height = h * 8;
  const ctx = canvas.getContext('2d');
  ctx.scale(8, 8);
  ctx.translate(w / 2, h / 2);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineCap = ctx.lineJoin = 'round';
  draw(ctx);
  const map = new k.T.CanvasTexture(canvas);
  map.colorSpace = k.T.SRGBColorSpace;
  map.anisotropy = 4;
  const geometry = new k.T.PlaneGeometry(w, h);
  if (!flat) geometry.rotateX(Math.PI / 2);
  const node = new k.T.Mesh(geometry, new k.T.MeshBasicMaterial({ map, transparent: true, depthWrite: false }));
  if (at) node.position.set(...at);
  to.add(node);
  return over(node);
}
/** Brilho suave que sempre encara a câmera. Sprite: fica fora do contorno de seleção. */
function glow(k, r, color, strength, at, to = k.root) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  const ctx = canvas.getContext('2d'),
    fade = ctx.createRadialGradient(64, 64, 0, 64, 64, 64),
    tint = new k.T.Color(color).getStyle();
  fade.addColorStop(0, tint);
  fade.addColorStop(0.35, tint.replace('rgb(', 'rgba(').replace(')', ',0.55)'));
  fade.addColorStop(1, tint.replace('rgb(', 'rgba(').replace(')', ',0)'));
  ctx.fillStyle = fade;
  ctx.fillRect(0, 0, 128, 128);
  const map = new k.T.CanvasTexture(canvas);
  map.colorSpace = k.T.SRGBColorSpace;
  const node = new k.T.Sprite(
    new k.T.SpriteMaterial({ map, transparent: true, opacity: clamp(strength, 0, 1), depthWrite: false }),
  );
  node.scale.setScalar(2 * r);
  node.position.set(...at);
  node.raycast = () => {};
  to.add(node);
}
/** Evita que uma face colada a outra cintile: a câmera distante deixa a profundidade pouco precisa. */
function over(node) {
  node.material.polygonOffset = true;
  node.material.polygonOffsetFactor = -1;
  node.material.polygonOffsetUnits = -6;
  return node;
}
const write = (k, text, size, color, opts) =>
  decal(
    k,
    size * Math.max(1.4, text.length * 0.75),
    size * 1.4,
    (ctx) => {
      ctx.font = `700 ${size}px system-ui, sans-serif`;
      ctx.fillStyle = color;
      ctx.fillText(text, 0, size * 0.06);
    },
    opts,
  );
/** Cargas em movimento ao longo do caminho. `.set(s)` desloca todas; a distância entre elas não muda. */
function stream(k, points, { color = palette.yellow, r = 2.5, gap = 15, to } = {}) {
  const at = points.map((p) => k.vec(...p)),
    marks = [0];
  for (let i = 1; i < at.length; i++) marks.push(marks[i - 1] + at[i].distanceTo(at[i - 1]));
  const total = marks.at(-1),
    count = Math.max(1, Math.round(total / gap)),
    pitch = total / count;
  const node = k.dots(
    range(count, () => points[0]),
    r,
    color,
    { look: 'glow', to },
  );
  node.set = (s) => {
    const first = ((s % pitch) + pitch) % pitch;
    let j = 1;
    node.place(
      range(count, (i) => {
        const d = first + i * pitch;
        while (j < at.length - 1 && d > marks[j]) j++;
        return at[j - 1]
          .clone()
          .lerp(at[j], (d - marks[j - 1]) / (marks[j] - marks[j - 1] || 1))
          .toArray();
      }),
    );
  };
  node.set(0);
  return node;
}
/** Gráfico em um quadro com pés. `z` é a borda de baixo. */
function plate(k, w, h, spec, [x, y, z]) {
  k.box(w + 6, 4, h + 6, palette.dark, { at: [x, y + 2.8, z + h / 2] });
  for (const side of [-1, 1])
    k.rod([x + side * w * 0.36, y + 2.8, 0], [x + side * w * 0.36, y + 2.8, z], 2, palette.steel, { look: 'metal' });
  return over(k.chart(w, h, spec, { at: [x, y, z + h / 2] }));
}
const board = (k, w, front, back) =>
  k.box(w, back - front, 5, palette.dark, { at: [0, (front + back) / 2, 2.5], round: 2 });
const track = (k, points) =>
  wire(
    k,
    points.map(([x, y]) => [x, y, TRACK]),
    palette.copper,
  );
/** Componente em escala `s` sobre a placa. `up` o deita no sentido de Y, com +x para o fundo. */
function put(k, x, y, s, up) {
  const g = k.group([x, y, TRACK - 4 * s]);
  g.scale.setScalar(s);
  if (up) g.rotation.z = Math.PI / 2;
  return g;
}
/** Caminho das cargas por dentro de um componente montado com put(). */
function across(x, y, s, up, height = 18) {
  const high = TRACK + (height - 4) * s;
  return [
    [-TERM, TRACK],
    [-TERM, high],
    [TERM, high],
    [TERM, TRACK],
  ].map(([d, z]) => (up ? [x, y + d * s, z] : [x + d * s, y, z]));
}

/* ---------- Componentes ---------- */

const BANDS = [
  ['preto', '#15181d'],
  ['marrom', '#7a4420'],
  ['vermelho', '#d5322c'],
  ['laranja', '#f07d1c'],
  ['amarelo', '#f5cf1b'],
  ['verde', '#1f9a55'],
  ['azul', '#2b58cf'],
  ['violeta', '#7d45b8'],
  ['cinza', '#8b929c'],
  ['branco', '#fbfbfb'],
];
const GOLD = ['ouro', '#c99a2e'],
  SILVER = ['prata', '#c3cad3'];
const TOLERANCE = { 1: BANDS[1], 5: GOLD, 10: SILVER };
/** Faixas pela norma IEC 60062: 4 faixas com 5 % e 10 %, 5 faixas com 1 %. */
function bandsOf(ohms, tol) {
  const digits = tol === 1 ? 3 : 2;
  let power = Math.floor(Math.log10(ohms) + 1e-9) - digits + 1,
    value = Math.round(ohms / 10 ** power);
  if (value === 10 ** digits) {
    value /= 10;
    power++;
  }
  return [
    ...[...String(value)].map((d) => BANDS[d]),
    power >= 0 ? BANDS[power] : power === -1 ? GOLD : SILVER,
    TOLERANCE[tol],
  ];
}
function drawResistor(k, to, ohms, tol = 5, hot = 0) {
  const z = 18,
    tint = new k.T.Color(tol === 1 ? '#86b7d6' : '#dfc293').lerp(new k.T.Color('#3b2416'), hot * 0.75);
  const body = k.lathe(
    [
      [1.5, -30],
      [7, -29.5],
      [10, -27],
      [11, -24],
      [11, -17],
      [8.6, -12.5],
      [8.6, 12.5],
      [11, 17],
      [11, 24],
      [10, 27],
      [7, 29.5],
      [1.5, 30],
    ],
    tint,
    { at: [0, 0, z], to },
  );
  body.rotation.y = Math.PI / 2;
  const bands = bandsOf(ohms, tol);
  bands.forEach(([, color], i) => {
    const edge = i === 0 || i === bands.length - 1;
    const x = i === 0 ? -20.5 : edge ? 20.5 : bands.length === 5 ? -8.5 + (i - 1) * 6.6 : -7.5 + (i - 1) * 7.5;
    over(
      k.cylinder((edge ? 11 : 8.6) + 0.5, 4.2, color, {
        at: [x, 0, z],
        axis: 'x',
        to,
        look: color === GOLD[1] || color === SILVER[1] ? 'metal' : 'matte',
      }),
    );
  });
  for (const s of [-1, 1])
    wire(
      k,
      [
        [s * TERM, 0, 4],
        [s * TERM, 0, z],
        [s * 29, 0, z],
      ],
      palette.steel,
      { to },
    );
}
/** Capacitor eletrolítico em pé. Negativo em -x, do lado da listra. */
function drawElectrolytic(k, to, text) {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 400;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#1f3157';
  ctx.fillRect(0, 0, 1024, 400);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  // A textura começa no fundo e passa por -x, pela frente e por +x. A listra negativa fica em -x, a um quarto da volta.
  ctx.fillStyle = '#c9d3e3';
  ctx.fillRect(178, 0, 156, 400);
  ctx.fillStyle = '#1f3157';
  for (const y of [90, 200, 310]) ctx.fillRect(226, y - 9, 60, 18);
  ctx.fillStyle = '#ffffff';
  ctx.font = '700 82px system-ui, sans-serif';
  text.split('\n').forEach((line, i) => ctx.fillText(line, 470, 150 + i * 100));
  const map = new k.T.CanvasTexture(canvas);
  map.colorSpace = k.T.SRGBColorSpace;
  map.anisotropy = 4;
  // Cilindro nasce em torno de Y; o giro leva Y para Z e o ângulo zero (+z) para a frente, por isso a meia-volta.
  const sleeve = new k.T.CylinderGeometry(17, 17, 44, 48, 1, true, Math.PI).rotateX(Math.PI / 2);
  const skin = k.mesh(sleeve, '#ffffff', { at: [0, 0, 38], to });
  skin.material.map = map;
  k.lathe(
    [
      [0, 13],
      [15, 13],
      [17, 16],
    ],
    palette.black,
    { to },
  );
  k.lathe(
    [
      [17, 60],
      [16, 62],
      [14.5, 61],
      [0, 61],
    ],
    palette.light,
    { look: 'metal', to },
  );
  for (const turn of [0, Math.PI / 2]) k.box(20, 1, 0.4, palette.steel, { at: [0, 0, 61.2], to }).rotation.z = turn;
  for (const s of [-1, 1])
    wire(
      k,
      [
        [s * TERM, 0, 4],
        [s * 8, 0, 8],
        [s * 8, 0, 14],
      ],
      palette.steel,
      { to },
    );
}
/** Capacitor cerâmico de disco, sem polaridade. */
function drawCeramic(k, to, code) {
  const color = '#d98a3a';
  const disc = k.sphere(19, color, { at: [0, 0, 36], to });
  disc.scale.y = 0.3;
  // O texto fica logo à frente do ponto mais saliente do disco.
  if (code) write(k, code, 11, '#3a1f08', { at: [0, -6, 36], to });
  for (const s of [-1, 1])
    wire(
      k,
      [
        [s * TERM, 0, 4],
        [s * 9, 0, 8],
        [s * 9, 0, 21],
      ],
      palette.steel,
      { to },
    );
}
/** Indutor toroidal em pé, com eixo em Y. */
function drawInductor(k, to, turns) {
  const z = 33,
    R = 19,
    r = 7.6,
    sweep = TAU * 0.84,
    start = -Math.PI / 2 + (TAU - sweep) / 2;
  k.torus(R, 6.2, '#3d4a5e', { axis: 'y', at: [0, 0, z], to });
  const around = (u) => {
    const a = start + sweep * u,
      b = TAU * turns * u,
      d = R + r * Math.cos(b);
    return [d * Math.cos(a), r * Math.sin(b), z + d * Math.sin(a)];
  };
  const coil = range(turns * 12 + 1, (i) => around(i / (turns * 12)));
  k.tube(coil, 1.15, palette.copper, { look: 'metal', sides: 7, to });
  for (const [s, end] of [
    [1, coil[0]],
    [-1, coil.at(-1)],
  ])
    wire(k, [[s * TERM, 0, 4], [s * 14, 0, 6], end], palette.copper, { r: 1.15, to });
}
/** Diodo axial. Anodo em -x; a faixa prateada marca o catodo. Devolve o corpo, para acender na condução. */
function drawDiode(k, to) {
  const z = 18,
    body = k.cylinder(9, 34, '#20242c', { at: [0, 0, z], axis: 'x', to });
  k.cylinder(9.3, 5, palette.light, { at: [11, 0, z], axis: 'x', look: 'metal', to });
  for (const s of [-1, 1])
    wire(
      k,
      [
        [s * TERM, 0, 4],
        [s * TERM, 0, z],
        [s * 17, 0, z],
      ],
      palette.steel,
      { to },
    );
  return body;
}
/** Bateria em bloco. Positivo em +x. */
function drawPack(k, to, volts) {
  k.box(66, 26, 26, '#2c3950', { at: [-3, 0, 17], to });
  k.box(12, 26.4, 26.4, PLUS, { at: [29, 0, 17], to });
  write(k, num(volts) + ' V', 13, '#ffffff', { at: [-3, -13.3, 17], to });
  write(k, '+', 14, '#ffffff', { at: [29, 0, 30.5], to, flat: true });
  write(k, '−', 14, '#ffffff', { at: [-28, 0, 30.5], to, flat: true });
  for (const s of [-1, 1])
    wire(
      k,
      [
        [s * TERM, 0, 4],
        [s * TERM, 0, 18],
        [s * 34, 0, 18],
      ],
      palette.steel,
      { to },
    );
}
/** Fonte alternada: disco com a senoide. */
function drawAC(k, to) {
  k.cylinder(23, 16, palette.steel, { at: [0, 0, 10], look: 'metal', to });
  k.cylinder(20.5, 1.2, palette.white, { at: [0, 0, 18.4], to });
  decal(
    k,
    36,
    36,
    (ctx) => {
      ctx.strokeStyle = wave.in;
      ctx.lineWidth = 3;
      ctx.beginPath();
      for (let x = -13; x <= 13; x++) ctx.lineTo(x, -9 * Math.sin((x / 13) * Math.PI));
      ctx.stroke();
    },
    { at: [0, 0, 19.4], flat: true, to },
  );
  for (const s of [-1, 1]) k.rod([s * TERM, 0, 4], [s * 22, 0, 4], 1.5, palette.steel, { to, look: 'metal' });
}
/** Lâmpada de filamento com soquete. `light` de 0 a 1. */
function drawLamp(k, to, light, broken) {
  k.cylinder(17, 9, palette.light, { at: [0, 0, 6], to });
  k.cylinder(8.5, 9, palette.brass, { at: [0, 0, 15], look: 'metal', to });
  for (const z of [12.5, 15, 17.5]) k.torus(8.5, 0.8, palette.brass, { at: [0, 0, z], look: 'metal', to });
  k.lathe(
    [
      [8, 19],
      [8.6, 23],
      [13, 30],
      [16, 38],
      [15.4, 45],
      [11.5, 51],
      [6, 54],
      [0, 54.8],
    ],
    broken ? '#6b6f78' : palette.glass,
    { look: 'glass', to },
  );
  const hot = new k.T.Color('#57483f').lerp(new k.T.Color('#ffd34d'), light);
  for (const s of [-1, 1]) k.rod([s * 3, 0, 18], [s * 7, 0, 38], 0.6, palette.steel, { to });
  const coil = range(9, (i) => [-7 + i * 1.75, 0, 38 + (i % 2 ? 4 : 0)]);
  const look = { look: light > 0.02 ? 'glow' : 'matte', smooth: false, to };
  if (broken) {
    k.tube(coil.slice(0, 4), 0.8, hot, look);
    k.tube(coil.slice(6), 0.8, hot, look);
  } else k.tube(coil, 0.8, hot, look);
  if (light > 0.02) {
    glow(k, 14, '#fff1a8', 0.35 + 0.65 * light, [0, 0, 39], to);
    glow(k, 26 + 22 * light, '#ffcf33', 0.2 + 0.75 * light, [0, 0, 39], to);
  }
}

/* ---------- Grupo: componentes ---------- */

const E24 = [10, 11, 12, 13, 15, 16, 18, 20, 22, 24, 27, 30, 33, 36, 39, 43, 47, 51, 56, 62, 68, 75, 82, 91];
const ohmsOf = ({ base, escala }) => (+base / 10) * 10 ** +escala;
const resistor = {
  id: 'ele-resistor',
  name: 'Resistor',
  words: 'resistência código de cores faixas e12 e24 potência ohm',
  icon: 'M2 12h4M18 12h4M6 8h12v8H6zM9 8v8M12 8v8M15.500 8v8',
  params: [
    { key: 'base', label: 'Valor (série E24)', value: '47', options: E24.map((n) => [String(n), plain(n / 10, 1)]) },
    {
      key: 'escala',
      label: 'Multiplicador',
      value: '2',
      options: ['1 Ω', '10 Ω', '100 Ω', '1 kΩ', '10 kΩ', '100 kΩ', '1 MΩ'].map((s, i) => [String(i), '× ' + s]),
    },
    {
      key: 'tol',
      label: 'Tolerância',
      value: '5',
      options: [
        ['1', '1 % (5 faixas)'],
        ['5', '5 % (4 faixas)'],
        ['10', '10 % (4 faixas)'],
      ],
    },
    { key: 'U', label: 'Tensão aplicada', unit: 'V', min: 0, max: 30, step: 0.5, value: 5 },
    { key: 'rotulo', label: 'Mostrar valor', value: true },
  ],
  readings(v) {
    const R = ohmsOf(v),
      P = v.U ** 2 / R;
    return [
      ['Resistência', si(R, 'Ω') + ' ± ' + v.tol + ' %'],
      ['Valores garantidos', si(R * (1 - v.tol / 100), 'Ω') + ' a ' + si(R * (1 + v.tol / 100), 'Ω')],
      ['Corrente', si(v.U / R, 'A')],
      ['Potência', si(P, 'W')],
      ['Limite de ¼ W', P > 0.25 ? 'ultrapassado' : 'respeitado'],
    ];
  },
  model: (v) =>
    'Faixas: ' +
    bandsOf(ohmsOf(v), +v.tol)
      .map(([name]) => name)
      .join(', ') +
    ' (IEC 60062). I = U/R e P = U²/R. Desenho ampliado.',
  build(k, v) {
    const R = ohmsOf(v);
    pads(k);
    drawResistor(k, k.root, R, +v.tol, clamp((v.U ** 2 / R / 0.25 - 1) / 2, 0, 1));
    if (v.rotulo) k.label(si(R, 'Ω'), [0, 0, 42]);
  },
};

const CERAMIC = { 101: 1e-10, 102: 1e-9, 103: 1e-8, 104: 1e-7, 224: 2.2e-7 };
const storage = ({ tipo, C, codigo, L }) => (tipo === 'ind' ? L / 1e3 : tipo === 'cer' ? CERAMIC[codigo] : C / 1e6);
const reativo = {
  id: 'ele-reativo',
  name: 'Capacitor e indutor',
  words: 'eletrolítico cerâmico toroide bobina reatância capacitância indutância energia',
  icon: 'M2 8h8M14 8h8M10 3v10M14 3v10M2 19h3a2 2 0 0 1 4 0a2 2 0 0 1 4 0a2 2 0 0 1 4 0h5',
  params: [
    {
      key: 'tipo',
      label: 'Tipo',
      value: 'ele',
      options: [
        ['ele', 'Capacitor eletrolítico'],
        ['cer', 'Capacitor cerâmico'],
        ['ind', 'Indutor toroidal'],
      ],
    },
    {
      key: 'C',
      label: 'Capacitância',
      unit: 'µF',
      min: 1,
      max: 4700,
      step: 1,
      value: 470,
      when: (v) => v.tipo === 'ele',
    },
    {
      key: 'codigo',
      label: 'Código',
      value: '104',
      options: Object.entries(CERAMIC).map(([code, F]) => [code, code + ' = ' + si(F, 'F')]),
      when: (v) => v.tipo === 'cer',
    },
    {
      key: 'L',
      label: 'Indutância',
      unit: 'mH',
      min: 0.1,
      max: 100,
      step: 0.1,
      value: 10,
      when: (v) => v.tipo === 'ind',
    },
    { key: 'U', label: 'Tensão', unit: 'V', min: 0, max: 25, step: 0.5, value: 12, when: (v) => v.tipo !== 'ind' },
    { key: 'I', label: 'Corrente', unit: 'A', min: 0, max: 3, step: 0.1, value: 1, when: (v) => v.tipo === 'ind' },
    { key: 'f', label: 'Frequência', unit: 'Hz', min: 10, max: 20000, step: 10, value: 60 },
  ],
  readings(v) {
    const x = storage(v),
      w = TAU * v.f;
    if (v.tipo === 'ind')
      return [
        ['Reatância indutiva', si(w * x, 'Ω')],
        ['Energia no campo', si((x * v.I ** 2) / 2, 'J')],
        ['Fluxo concatenado', si(x * v.I, 'Wb')],
      ];
    return [
      ['Capacitância', si(x, 'F')],
      ['Reatância capacitiva', si(1 / (w * x), 'Ω')],
      ['Carga', si(x * v.U, 'C')],
      ['Energia no campo', si((x * v.U ** 2) / 2, 'J')],
    ];
  },
  model: ({ tipo }) =>
    tipo === 'ind'
      ? 'X = 2πfL e W = LI²/2, sem resistência do fio nem saturação do núcleo. O número de espiras desenhado é ilustrativo.'
      : 'X = 1/(2πfC), Q = CU e W = CU²/2, componente ideal.' +
        (tipo === 'ele'
          ? ' A listra marca o terminal negativo.'
          : ' Código: dois algarismos e número de zeros, em pF.'),
  build(k, v) {
    pads(k, v.tipo === 'ele' ? [MINUS, PLUS] : []);
    if (v.tipo === 'ele') drawElectrolytic(k, k.root, Math.round(v.C) + ' µF\n25 V');
    if (v.tipo === 'cer') drawCeramic(k, k.root, v.codigo);
    if (v.tipo === 'ind') drawInductor(k, k.root, Math.round(8 + 2.2 * Math.sqrt(v.L)));
  },
};

// Queda de joelho (V), resistência dinâmica (Ω), corrente nominal e máxima (A) e cor.
const DIODES = {
  vermelho: [1.8, 10, 0.02, 0.03, '#f2382f'],
  verde: [2.1, 10, 0.02, 0.03, '#22b455'],
  azul: [3, 10, 0.02, 0.03, '#2f6bff'],
  branco: [3, 10, 0.02, 0.03, '#f4f7ff'],
  retificador: [0.7, 0.1, 1, 1, '#20242c'],
};
function ledState({ tipo, E, R, inverso }) {
  const [Vf, rd, nominal, max] = DIODES[tipo],
    I = inverso ? 0 : Math.max(0, (E - Vf) / (R + rd));
  const drop = inverso ? -E : I > 0 ? Vf + rd * I : E;
  const state = inverso
    ? 'bloqueado'
    : I === 0
      ? 'não conduz'
      : I > max
        ? 'queima'
        : I > nominal
          ? 'acima do nominal'
          : 'conduz';
  return { I, drop, state, burnt: I > max, light: clamp(I / nominal, 0, 1.4) };
}
const led = {
  id: 'ele-led',
  name: 'LED e diodo',
  words: 'semicondutor junção pn polarização queda 1n4007 luz',
  icon: 'M3 14h6M15 14h6M9 9v10l6-5zM15 9v10M14 6l3-3M18 8l3-3',
  params: [
    {
      key: 'tipo',
      label: 'Tipo',
      value: 'vermelho',
      options: [
        ['vermelho', 'LED vermelho'],
        ['verde', 'LED verde'],
        ['azul', 'LED azul'],
        ['branco', 'LED branco'],
        ['retificador', 'Diodo retificador'],
      ],
    },
    { key: 'E', label: 'Tensão da fonte', unit: 'V', min: 0, max: 12, step: 0.1, value: 9 },
    { key: 'R', label: 'Resistor em série', unit: 'Ω', min: 0, max: 2000, step: 10, value: 470 },
    { key: 'inverso', label: 'Polarização reversa', value: false },
  ],
  readings(v) {
    const { I, drop, state } = ledState(v),
      [Vf, rd, nominal] = DIODES[v.tipo],
      best = (v.E - Vf) / (nominal * 0.75) - rd;
    return [
      ['Corrente', si(I, 'A')],
      ['Tensão no componente', num(drop) + ' V'],
      ['Estado', state],
      ['Tensão no resistor', num(I * v.R) + ' V'],
      ['Resistor para ' + si(nominal * 0.75, 'A'), best > 0 ? si(best, 'Ω') : 'não é preciso'],
    ];
  },
  model:
    'I = (E − Vf)/(R + rd), com joelho Vf e resistência dinâmica rd fixos. Conduz do anodo (esquerda) para o catodo e queima acima de 30 mA (LED) ou 1 A (diodo). Fuga e ruptura reversa desprezadas.',
  build(k, v) {
    const { light, burnt } = ledState(v),
      color = DIODES[v.tipo][4];
    // Na polarização reversa, o anodo fica no negativo.
    pads(k, v.inverso ? [MINUS, PLUS] : [PLUS, MINUS]);
    if (v.tipo === 'retificador') {
      const body = drawDiode(k, k.root);
      if (burnt) body.material.color.set('#5a3a2a');
      return;
    }
    for (const s of [-1, 1])
      wire(k, [
        [s * TERM, 0, 4],
        [s * 7, 0, 10],
        [s * 7, 0, 38],
      ]);
    const tint = burnt ? '#3b3230' : color;
    // Taça do refletor no catodo, com o cristal dentro.
    k.lathe(
      [
        [0, 38],
        [4, 38],
        [8, 45],
      ],
      palette.steel,
      { look: 'metal', at: [3, 0, 0] },
    );
    k.rod([-7, 0, 38], [-7, 0, 48], 1.2, palette.steel, { look: 'metal' });
    k.lathe(
      [
        [0, 27],
        [20, 27],
        [20, 32],
        [16.5, 32.5],
        [16.5, 52],
        [14.5, 60],
        [9, 66.5],
        [0, 69],
      ],
      tint,
      { look: 'glass', opacity: burnt ? 0.85 : 0.5 },
    );
    if (light > 0.01 && !burnt) {
      k.sphere(7, v.tipo === 'branco' ? '#fff6cf' : color, {
        at: [3, 0, 47],
        look: 'flat',
        opacity: clamp(0.35 + light / 2, 0, 1),
      });
      glow(k, 34 + 14 * light, v.tipo === 'branco' ? '#ffe9a0' : color, 0.2 + 0.6 * light, [0, 0, 49]);
    }
  },
};

const KN = 10; // mA/V², para o MOSFET
const VT = 2;
/** Corrente de saída (mA) com tensão V entre coletor e emissor, ou entre dreno e fonte. */
function outputCurrent(v, V, drive = v.tipo === 'npn' ? v.Ib : v.Vgs) {
  if (v.tipo === 'npn') return ((v.beta * drive) / 1000) * Math.min(1, V / 0.2);
  const over = Math.max(0, drive - VT);
  return V < over ? KN * (over * V - V ** 2 / 2) : (KN * over ** 2) / 2;
}
function bias(v) {
  let low = 0,
    high = v.Vcc;
  for (let i = 0; i < 40; i++) {
    const mid = (low + high) / 2;
    if (outputCurrent(v, mid) > ((v.Vcc - mid) / v.R) * 1000) high = mid;
    else low = mid;
  }
  const I = ((v.Vcc - low) / v.R) * 1000,
    npn = v.tipo === 'npn';
  const on = npn ? v.Ib > 0 : v.Vgs > VT;
  const state = !on
    ? 'corte: chave aberta'
    : npn
      ? low < 0.2
        ? 'saturação: chave fechada'
        : 'ativa: amplificador'
      : low < v.Vgs - VT
        ? 'triodo: chave fechada'
        : 'saturação';
  return { V: on ? low : v.Vcc, I: on ? I : 0, state };
}
const transistor = {
  id: 'ele-transistor',
  name: 'Transistor',
  words: 'npn bjt mosfet bc548 amplificador chave saturação corte reta de carga',
  icon: 'M12 12m-9 0a9 9 0 1 0 18 0a9 9 0 1 0 -18 0M3 12h6M9 7v10M9 10l6-4M9 14l6 4M15 18l-3-.5M15 18l-1.500-2.600',
  params: [
    {
      key: 'tipo',
      label: 'Tipo',
      value: 'npn',
      options: [
        ['npn', 'Bipolar NPN'],
        ['mos', 'MOSFET canal N'],
      ],
    },
    {
      key: 'Ib',
      label: 'Corrente de base',
      unit: 'µA',
      min: 0,
      max: 200,
      step: 1,
      value: 50,
      when: (v) => v.tipo === 'npn',
    },
    { key: 'beta', label: 'Ganho β', min: 50, max: 400, step: 10, value: 200, when: (v) => v.tipo === 'npn' },
    {
      key: 'Vgs',
      label: 'Tensão de porta',
      unit: 'V',
      min: 0,
      max: 6,
      step: 0.1,
      value: 3.3,
      when: (v) => v.tipo === 'mos',
    },
    { key: 'R', label: 'Resistor de carga', unit: 'Ω', min: 100, max: 2000, step: 10, value: 470 },
    { key: 'Vcc', label: 'Alimentação', unit: 'V', min: 5, max: 15, step: 0.5, value: 12 },
  ],
  readings(v) {
    const { V, I, state } = bias(v),
      npn = v.tipo === 'npn';
    return [
      [npn ? 'Corrente de coletor' : 'Corrente de dreno', si(I / 1000, 'A')],
      [npn ? 'Tensão coletor-emissor' : 'Tensão dreno-fonte', num(V) + ' V'],
      ['Região', state],
      ['Potência no transistor', si((V * I) / 1000, 'W')],
    ];
  },
  model: ({ tipo }) =>
    tipo === 'npn'
      ? 'Ic = βIb até saturar em Vce ≈ 0,2 V, com carga do coletor à alimentação. Efeito Early desprezado.'
      : 'Modelo quadrático com Vt = 2 V e k = 10 mA/V²: Id = k(Vgs − Vt)²/2 na saturação. Modulação de canal desprezada.',
  build(k, v) {
    const npn = v.tipo === 'npn';
    k.box(140, 76, 4, palette.dark, { at: [0, 18, -2.2], round: 1.5 });
    pads(k, [], [-TERM, 0, TERM]);
    for (const s of [-1, 0, 1])
      wire(k, [
        [s * TERM, 0, 4],
        [s * 9, 0, 20],
        [s * 9, 0, 32],
      ]);
    if (npn) {
      // TO-92: face plana para a frente.
      const arc = range(25, (i) => {
        const a = -0.45 + ((Math.PI + 0.9) * i) / 24;
        return [17 * Math.cos(a), 17 * Math.sin(a)];
      });
      k.prism(arc, 34, '#20242c', { at: [0, 0, 47] });
      write(k, 'NPN', 9, '#e8edf5', { at: [0, -7.7, 49] });
    } else {
      k.box(38, 13, 30, '#20242c', { at: [0, 0, 46] });
      k.box(38, 3, 48, palette.steel, { at: [0, 8, 55], look: 'metal' });
      k.cylinder(5, 0.6, palette.dark, { at: [0, 6.3, 70], axis: 'y' });
      write(k, 'MOS N', 9, '#e8edf5', { at: [0, -6.8, 46] });
    }
    ['C', 'B', 'E'].forEach((name, i) =>
      k.label(npn ? name : 'GDS'[i], [(i - 1) * TERM, -15, 5], { size: 10, plate: true }),
    );
    const point = bias(v),
      top = Math.ceil((v.Vcc / v.R) * 1250);
    const drives = npn ? [40, 80, 120, 160, 200] : [3, 3.5, 4, 4.5, 5];
    const curve = (drive) => range(81, (i) => [(i / 80) ** 2 * v.Vcc, outputCurrent(v, (i / 80) ** 2 * v.Vcc, drive)]);
    plate(
      k,
      134,
      86,
      {
        x: [0, v.Vcc],
        y: [0, top],
        xlabel: npn ? 'Vce (V)' : 'Vds (V)',
        ylabel: npn ? 'Ic (mA)' : 'Id (mA)',
        title: 'Curvas de saída e reta de carga',
        series: [
          ...drives.map((d) => ({ points: curve(d), color: '#b9c4d6', width: 3 })),
          { points: curve(npn ? v.Ib : v.Vgs), color: wave.i, width: 5 },
          {
            points: [
              [0, (v.Vcc / v.R) * 1000],
              [v.Vcc, 0],
            ],
            color: wave.v,
            dashed: true,
          },
        ],
        marks: [{ at: [point.V, point.I], text: num(point.I) + ' mA' }],
      },
      [0, 46, 34],
    );
  },
};

const SOURCES = { pilha: 1.5, nove: 9, doze: 12 };
function supply(v) {
  if (v.tipo === 'fonte') {
    const I = Math.min(v.E / v.R, 3);
    return { E: v.E, I, U: I * v.R, limited: v.E / v.R > 3 };
  }
  const E = SOURCES[v.tipo],
    I = E / (v.R + v.r);
  return { E, I, U: E - v.r * I };
}
const bateria = {
  id: 'ele-bateria',
  name: 'Bateria e fonte',
  words: 'pilha gerador fem força eletromotriz resistência interna bancada alimentação',
  icon: 'M3 8h15v9H3zM18 11h3v3h-3M6.500 12.500h4M8.500 10.500v4M13 12.500h3',
  params: [
    {
      key: 'tipo',
      label: 'Tipo',
      value: 'nove',
      options: [
        ['pilha', 'Pilha AA de 1,5 V'],
        ['nove', 'Bateria de 9 V'],
        ['doze', 'Bateria de 12 V'],
        ['fonte', 'Fonte de bancada'],
      ],
    },
    {
      key: 'E',
      label: 'Tensão ajustada',
      unit: 'V',
      min: 0,
      max: 30,
      step: 0.1,
      value: 12,
      when: (v) => v.tipo === 'fonte',
    },
    { key: 'R', label: 'Resistência da carga', unit: 'Ω', min: 1, max: 1000, step: 1, value: 100 },
    {
      key: 'r',
      label: 'Resistência interna',
      unit: 'Ω',
      min: 0,
      max: 5,
      step: 0.1,
      value: 1.5,
      when: (v) => v.tipo !== 'fonte',
    },
  ],
  readings(v) {
    const { E, I, U, limited } = supply(v);
    return [
      [v.tipo === 'fonte' ? 'Tensão ajustada' : 'Força eletromotriz', num(E) + ' V'],
      ['Corrente', si(I, 'A') + (limited ? ', no limite' : '')],
      ['Tensão nos terminais', num(U) + ' V'],
      ['Potência na carga', si(U * I, 'W')],
      ...(v.tipo === 'fonte' ? [] : [['Perda interna', si(v.r * I * I, 'W')]]),
    ];
  },
  model: ({ tipo }) =>
    tipo === 'fonte'
      ? 'Fonte ideal com limite de 3 A: acima dele, a tensão cai para U = RI.'
      : 'U = E − rI e I = E/(R + r), com fem constante.',
  build(k, v) {
    pads(k, [MINUS, PLUS]);
    const lead = (s, points) => wire(k, [[s * TERM, 0, 5], ...points], s > 0 ? PLUS : MINUS, { r: 1.8, look: 'matte' });
    if (v.tipo === 'pilha') {
      const z = 16;
      k.cylinder(12, 50, '#2c3950', { at: [-12, 0, z], axis: 'x' });
      k.cylinder(12, 22, PLUS, { at: [24, 0, z], axis: 'x' });
      k.cylinder(11, 2, palette.steel, { at: [36, 0, z], axis: 'x', look: 'metal' });
      k.cylinder(11, 2, palette.steel, { at: [-38, 0, z], axis: 'x', look: 'metal' });
      k.cylinder(4, 5, palette.steel, { at: [38.5, 0, z], axis: 'x', look: 'metal' });
      write(k, '1,5 V', 10, '#ffffff', { at: [-12, -12.2, z] });
      write(k, '+', 12, '#ffffff', { at: [24, -12.2, z] });
      // Molas e lâminas do suporte.
      for (const s of [-1, 1]) {
        k.rod([s * TERM, 0, 4], [s * TERM, 0, z], 1.5, palette.steel, { look: 'metal' });
        k.rod([s * TERM, 0, z], [s * 39, 0, z], 1.5, palette.steel, { look: 'metal' });
      }
    }
    if (v.tipo === 'nove') {
      k.box(44, 27, 56, '#2c3950', { at: [0, 0, 28] });
      k.box(44.4, 27.4, 14, palette.brass, { at: [0, 0, 49], look: 'metal' });
      write(k, '9 V', 18, '#ffffff', { at: [0, -13.8, 24] });
      k.cylinder(5, 5, palette.steel, { at: [-11, 0, 58], look: 'metal' });
      k.cylinder(6.5, 5, palette.steel, { at: [11, 0, 58], look: 'metal', sides: 6 });
      for (const s of [-1, 1])
        lead(s, [
          [s * TERM, 0, 63],
          [s * 11, 0, 63],
          [s * 11, 0, 59],
        ]);
    }
    if (v.tipo === 'doze') {
      k.box(78, 42, 44, '#2c3950', { at: [0, 0, 22] });
      k.box(80, 44, 8, palette.black, { at: [0, 0, 47] });
      write(k, '12 V', 18, '#ffffff', { at: [0, -21.2, 22] });
      for (const s of [-1, 1]) {
        k.cylinder(5, 8, s > 0 ? PLUS : MINUS, { at: [s * 27, 0, 54], top: 4 });
        lead(s, [
          [s * TERM, 0, 58],
          [s * 27, 0, 58],
        ]);
      }
      write(k, '+', 12, '#ffffff', { at: [27, -15, 51.2], flat: true });
      write(k, '−', 12, '#ffffff', { at: [-27, -15, 51.2], flat: true });
    }
    if (v.tipo === 'fonte') {
      const { I, U, limited } = supply(v);
      k.box(112, 56, 66, palette.light, { at: [0, 42, 35] });
      k.box(106, 2, 60, palette.dark, { at: [0, 13.6, 35] });
      for (const x of [-42, 42]) k.box(12, 40, 3, palette.black, { at: [x, 42, 1.5] });
      over(
        k.panel(
          58,
          26,
          (ctx, W, H) => {
            ctx.textAlign = 'right';
            ctx.textBaseline = 'middle';
            ctx.font = `700 ${H * 0.4}px ui-monospace, monospace`;
            ctx.fillStyle = '#ff5a4d';
            ctx.fillText(plain(U, 2) + ' V', W * 0.94, H * 0.28);
            ctx.fillStyle = limited ? '#ff5a4d' : '#7fe08d';
            ctx.fillText(plain(I, 3) + ' A', W * 0.94, H * 0.74);
          },
          { at: [-18, 12.3, 47], background: '#10161f' },
        ),
      );
      for (const [x, z] of [
        [26, 48],
        [42, 48],
      ])
        k.cylinder(6, 6, palette.steel, { at: [x, 10, z], axis: 'y', look: 'metal' });
      for (const s of [-1, 1]) {
        k.cylinder(5, 8, s > 0 ? PLUS : MINUS, { at: [s * 34, 9, 18], axis: 'y' });
        lead(s, [
          [s * TERM, 0, 18],
          [s * 34, 0, 18],
          [s * 34, 6, 18],
        ]);
      }
    }
  },
};

const CHARGE = {
  key: 'carga',
  label: 'Mostrar',
  value: 'conv',
  options: [
    ['conv', 'Corrente convencional'],
    ['ele', 'Elétrons'],
  ],
};
const chargeLook = (carga) => (carga === 'ele' ? ['#4f8dff', -1] : [palette.yellow, 1]);
const fio = {
  id: 'ele-fio',
  name: 'Fio e chave',
  words: 'condutor interruptor ligação jumper corrente elétrons deriva',
  icon: 'M2 16h5M17 16h5M7 16m-1.500 0a1.500 1.500 0 1 0 3 0a1.500 1.500 0 1 0 -3 0M8 15l8-7M17 16m-1.500 0a1.500 1.500 0 1 0 3 0a1.500 1.500 0 1 0 -3 0',
  color: palette.red,
  params: [
    { key: 'L', label: 'Comprimento', min: 50, max: 400, step: 50, value: 100 },
    {
      key: 'forma',
      label: 'Forma',
      value: 'reto',
      options: [
        ['reto', 'Reto'],
        ['ele', 'Em L'],
        ['u', 'Em U'],
      ],
    },
    {
      key: 'lado',
      label: 'Comprimento da dobra',
      min: -300,
      max: 300,
      step: 25,
      value: 75,
      when: (v) => v.forma !== 'reto',
    },
    {
      key: 'chave',
      label: 'Chave',
      value: 'sem',
      options: [
        ['sem', 'Sem chave'],
        ['aberta', 'Aberta'],
        ['fechada', 'Fechada'],
      ],
    },
    {
      key: 'I',
      label: 'Corrente',
      unit: 'mA',
      min: -100,
      max: 100,
      step: 1,
      value: 20,
      when: (v) => v.chave !== 'aberta',
    },
    { ...CHARGE, options: [...CHARGE.options, ['nada', 'Nada']] },
  ],
  readings({ I, chave }) {
    const A = chave === 'aberta' ? 0 : I / 1000;
    return [
      ['Corrente', si(A, 'A')],
      ['Elétrons por segundo', num(Math.abs(A) / 1.602e-19)],
      ['Velocidade de deriva', num((Math.abs(A) / (8.5e28 * 1.602e-19 * 1e-6)) * 1000) + ' mm/s'],
    ];
  },
  model:
    'v = I/(nAe), cobre com seção de 1 mm². Fio e chave sem resistência. Na animação, a velocidade é proporcional à corrente, mas muito ampliada.',
  build(k, v, o) {
    const z = 7,
      half = v.L / 2,
      path = [
        [-half, 0, z],
        [half, 0, z],
      ];
    if (v.forma !== 'reto' && v.lado) path.push([half, v.lado, z]);
    if (v.forma === 'u' && v.lado) path.unshift([-half, v.lado, z]);
    const color = o.color || palette.red,
      look = { r: 2.2, look: 'matte' };
    if (v.chave === 'sem') wire(k, path, color, look);
    else {
      const at = path.findIndex(([x, y]) => x === -half && y === 0);
      wire(k, [...path.slice(0, at + 1), [-15, 0, z]], color, look);
      wire(k, [[15, 0, z], ...path.slice(at + 1)], color, look);
      k.box(42, 18, 4, palette.light, { at: [0, 0, 2] });
      for (const s of [-1, 1]) k.box(5, 9, 8, palette.brass, { at: [s * 15, 0, 7], look: 'metal' });
      const a = v.chave === 'fechada' ? 0 : 0.7,
        tip = [-15 + 34 * Math.cos(a), 0, 11.5 + 34 * Math.sin(a)];
      k.rod([-15, 0, 11.5], tip, 1.8, palette.steel, { look: 'metal' });
      k.rod(tip, [tip[0] + 10 * Math.cos(a), 0, tip[2] + 10 * Math.sin(a)], 3.2, palette.black);
    }
    for (const end of [path[0], path.at(-1)]) k.sphere(3.6, palette.brass, { at: end, look: 'metal' });
    if (v.carga === 'nada') return;
    const [tint, sign] = chargeLook(v.carga),
      dots = stream(k, path, { color: tint, r: 3.3 });
    let s = 0;
    return (t, dt) => dots.set((s += v.chave === 'aberta' ? 0 : sign * v.I * 1.2 * dt));
  },
};

const METER = {
  V: { unit: 'V', key: 'U', angle: -50 },
  A: { unit: 'mA', key: 'I', angle: 50 },
  R: { unit: 'kΩ', key: 'R', angle: 0 },
};
function meterShow(v) {
  const { key } = METER[v.funcao],
    value = v[key];
  const scale = v.faixa === 'auto' ? [2, 20, 200, 2000].find((r) => Math.abs(value) < r) : +v.faixa;
  const digits = 4 - String(scale).length;
  const over = !scale || Math.abs(value) >= scale;
  return { scale: scale || 2000, digits, text: over ? 'OL' : plain(value, digits).replace('-', '−'), over, value };
}
const multimetro = {
  id: 'ele-multimetro',
  name: 'Multímetro',
  words: 'voltímetro amperímetro ohmímetro medida leitura bancada',
  icon: 'M6 2h12v20H6zM8.500 5h7v4h-7zM12 15m-3 0a3 3 0 1 0 6 0a3 3 0 1 0 -6 0M12 15l1.500-1.500',
  params: [
    {
      key: 'funcao',
      label: 'Função',
      value: 'V',
      options: [
        ['V', 'Tensão contínua'],
        ['A', 'Corrente contínua'],
        ['R', 'Resistência'],
      ],
    },
    {
      key: 'U',
      label: 'Tensão medida',
      unit: 'V',
      min: -600,
      max: 600,
      step: 0.01,
      value: 9,
      when: (v) => v.funcao === 'V',
    },
    {
      key: 'I',
      label: 'Corrente medida',
      unit: 'mA',
      min: -1000,
      max: 1000,
      step: 0.1,
      value: 15,
      when: (v) => v.funcao === 'A',
    },
    {
      key: 'R',
      label: 'Resistência medida',
      unit: 'kΩ',
      min: 0,
      max: 1900,
      step: 0.1,
      value: 4.7,
      when: (v) => v.funcao === 'R',
    },
    {
      key: 'faixa',
      label: 'Escala (V, mA ou kΩ)',
      value: 'auto',
      options: [['auto', 'Automática'], ...['2', '20', '200', '2000'].map((r) => [r, r])],
    },
  ],
  readings(v) {
    const { scale, digits, text, over, value } = meterShow(v),
      { unit } = METER[v.funcao];
    return [
      ['Leitura', over ? 'OL' : text + ' ' + unit],
      ['Resolução', num(10 ** -digits) + ' ' + unit],
      ['Incerteza', over ? 'não se aplica' : '± ' + num(Math.abs(value) * 0.005 + 2 * 10 ** -digits, 2) + ' ' + unit],
      ['Ligação', { V: 'em paralelo', A: 'em série', R: 'componente desligado' }[v.funcao]],
      ['Escala', scale + ' ' + unit],
    ];
  },
  model: 'Visor de 3½ dígitos (1999 contagens) e exatidão de ±(0,5 % + 2 dígitos). Ponta vermelha à direita.',
  build(k, v) {
    const { text } = meterShow(v),
      { unit, angle } = METER[v.funcao];
    const g = k.group([0, 44, 0]);
    g.rotation.x = -0.42;
    k.box(72, 18, 112, palette.yellow, { at: [0, 4, 57], to: g, round: 5 });
    k.box(62, 4, 102, palette.dark, { at: [0, -5.5, 57], to: g, round: 1.5 });
    over(
      k.panel(
        52,
        25,
        (ctx, W, H) => {
          ctx.fillStyle = '#1b2430';
          ctx.textBaseline = 'middle';
          ctx.textAlign = 'right';
          ctx.font = `700 ${Math.min(H * 0.6, (W * 1.2) / text.length)}px ui-monospace, monospace`;
          ctx.fillText(text, W * 0.79, H * 0.55);
          ctx.font = `700 ${H * 0.25}px system-ui, sans-serif`;
          ctx.fillText(unit, W * 0.97, H * 0.75);
        },
        { at: [0, -7.8, 92], background: '#c9d6bd', to: g },
      ),
    );
    k.cylinder(17, 3, '#41526d', { at: [0, -8.5, 52], axis: 'y', to: g });
    const knob = k.group([0, -11.5, 52], g);
    knob.rotation.y = (angle * Math.PI) / 180;
    k.cylinder(11, 4, palette.black, { axis: 'y', to: knob });
    k.box(3, 2, 11, palette.white, { at: [0, -2.2, 6], to: knob });
    [
      ['V', METER.V.angle, 'V'],
      ['Ω', METER.R.angle, 'R'],
      ['A', METER.A.angle, 'A'],
    ].forEach(([name, deg, id]) => {
      const a = (deg * Math.PI) / 180;
      write(k, name, 8, id === v.funcao ? palette.yellow : '#aab6c8', {
        at: [23 * Math.sin(a), -7.8, 52 + 23 * Math.cos(a)],
        to: g,
      });
    });
    for (const s of [-1, 1]) {
      const color = s > 0 ? PLUS : palette.black;
      k.cylinder(4.5, 5, color, { at: [s * 15, -9, 15], axis: 'y', to: g });
      // Ponta metálica, cabo e fio até o borne.
      const tip = [s * TERM, 2, 8],
        neck = [s * TERM, 8, 22],
        grip = [s * TERM, 22, 54];
      k.rod(tip, neck, 1.2, palette.steel, { look: 'metal' });
      k.rod(neck, grip, 3.4, color);
      k.tube(
        [
          grip,
          [s * 51, 26, 63],
          [s * 49, 20, 66],
          [s * 40, 12, 46],
          [s * 26, 12, 24],
          [s * 15, 22, 17],
          [s * 15, 34, 17.5],
        ],
        1.5,
        color,
      );
    }
  },
};

/* ---------- Grupo: circuitos ---------- */

function lampsOf({ modo, E, R1, R2, queimada }) {
  const total = modo === 'uma' ? R1 : modo === 'serie' ? (queimada ? Infinity : R1 + R2) : 0;
  if (modo === 'paralelo') {
    const I1 = E / R1,
      I2 = queimada ? 0 : E / R2;
    return { I: I1 + I2, I1, I2, U1: E, U2: E, Req: E / (I1 + I2) };
  }
  const I = E / total;
  return { I, I1: I, I2: modo === 'uma' ? 0 : I, U1: I * R1, U2: queimada ? E : I * R2, Req: total };
}
const lampadas = {
  id: 'ele-lampadas',
  name: 'Série e paralelo',
  words: 'lâmpada associação resistores lei de ohm kirchhoff malha nó brilho',
  icon: 'M3 4v16M21 4v16M3 8h4M17 8h4M3 16h4M17 16h4M12 8m-5 0a5 3 0 1 0 10 0a5 3 0 1 0 -10 0M12 16m-5 0a5 3 0 1 0 10 0a5 3 0 1 0 -10 0',
  params: [
    {
      key: 'modo',
      label: 'Ligação',
      value: 'paralelo',
      options: [
        ['uma', 'Uma lâmpada'],
        ['serie', 'Em série'],
        ['paralelo', 'Em paralelo'],
      ],
    },
    { key: 'E', label: 'Tensão da bateria', unit: 'V', min: 1, max: 12, step: 0.5, value: 12 },
    { key: 'R1', label: 'Lâmpada 1', unit: 'Ω', min: 5, max: 50, step: 1, value: 10 },
    { key: 'R2', label: 'Lâmpada 2', unit: 'Ω', min: 5, max: 50, step: 1, value: 10, when: (v) => v.modo !== 'uma' },
    { key: 'queimada', label: 'Lâmpada 2 queimada', value: false, when: (v) => v.modo !== 'uma' },
    CHARGE,
  ],
  readings(v) {
    const { I, I1, I2, U1, U2, Req } = lampsOf(v);
    const one = v.modo === 'uma';
    return [
      ['Resistência equivalente', Number.isFinite(Req) ? num(Req) + ' Ω' : 'circuito aberto'],
      ['Corrente da bateria', num(I) + ' A'],
      ['Potência total', num(v.E * I) + ' W'],
      ['Lâmpada 1', num(U1) + ' V, ' + num(I1) + ' A'],
      ...(one ? [] : [['Lâmpada 2', num(U2) + ' V, ' + num(I2) + ' A']]),
    ];
  },
  model:
    'U = RI e P = UI, com lâmpadas de resistência constante e bateria ideal. Brilho pela potência; velocidade das cargas proporcional à corrente, muito ampliada.',
  build(k, v) {
    const now = v.modo === 'serie' && v.queimada ? { I: 0, I1: 0, I2: 0, U1: 0, U2: v.E } : lampsOf(v);
    const serie = v.modo === 'serie',
      both = v.modo === 'paralelo',
      W = 92,
      front = -44,
      back = 44,
      mid = 0;
    board(k, 214, -66, 68);
    const spots = both
      ? [
          [-38, mid],
          [38, back],
        ]
      : serie
        ? [
            [42, back],
            [-42, back],
          ]
        : [[0, back]];
    track(k, [
      [-40, front],
      [-W, front],
      [-W, back],
      [W, back],
      [W, front],
      [40, front],
    ]);
    if (both)
      track(k, [
        [-W, mid],
        [W, mid],
      ]);
    drawPack(k, put(k, 0, front, 0.8), v.E);
    spots.forEach(([x, y], i) => {
      const U = i ? now.U2 : now.U1,
        P = U * (i ? now.I2 : now.I1);
      const g = k.group([x, y, 4]);
      drawLamp(k, g, clamp(P / 14.4, 0, 1) ** 0.6, i === 1 && v.queimada);
      k.label(num(U) + ' V', [x, y, 72], { size: 11 });
    });
    const [color, sign] = chargeLook(v.carga),
      flat = (list) => list.map(([x, y]) => [x, y, TRACK]);
    const battery = across(0, front, 0.8);
    // Cada trecho tem a sua corrente. O mesmo espaçamento faz a contagem de cargas fechar em cada nó.
    const flows = both
      ? [
          [
            [
              ...flat([
                [-W, mid],
                [-W, front],
              ]),
              ...battery,
              ...flat([
                [W, front],
                [W, mid],
              ]),
            ],
            now.I,
          ],
          [
            flat([
              [W, mid],
              [-W, mid],
            ]),
            now.I1,
          ],
          [
            flat([
              [W, mid],
              [W, back],
              [-W, back],
              [-W, mid],
            ]),
            now.I2,
          ],
        ]
      : [
          [
            [
              ...battery,
              ...flat([
                [W, front],
                [W, back],
                [-W, back],
                [-W, front],
              ]),
              battery[0],
            ],
            now.I,
          ],
        ];
    const runs = flows.map(([path, I]) => ({ dots: stream(k, path, { color }), I, s: 0 }));
    return (t, dt) => {
      for (const run of runs) run.dots.set((run.s += sign * run.I * 22 * dt));
    };
  },
};

const HALF = 6;
const rc = {
  id: 'ele-rc',
  name: 'Circuito RC',
  words: 'carga descarga capacitor constante de tempo exponencial transitório',
  icon: 'M3 20V4M3 20h18M4 19c2-10 5-13 9-13c1 8 3 12 8 13',
  params: [
    { key: 'E', label: 'Tensão da bateria', unit: 'V', min: 1, max: 12, step: 0.5, value: 9 },
    { key: 'R', label: 'Resistência', unit: 'kΩ', min: 1, max: 10, step: 0.1, value: 2.2 },
    { key: 'C', label: 'Capacitância', unit: 'µF', min: 100, max: 1000, step: 10, value: 470 },
  ],
  readings({ E, R, C }) {
    const tau = (R * C) / 1000;
    return [
      ['Constante de tempo', si(tau, 's')],
      ['Carga a 99 %', si(tau * Math.log(100), 's')],
      ['Corrente inicial', si(E / R / 1000, 'A')],
      ['Carga final', si(C * E * 1e-6, 'C')],
      ['Energia final', si((C * 1e-6 * E * E) / 2, 'J')],
    ];
  },
  model:
    'Carga: v = E(1 − e^(−t/τ)). Descarga: v = V₀e^(−t/τ), com τ = RC. Em tempo real; a chave troca a cada 6 s. Componentes ideais.',
  still: 2,
  build(k, { E, R, C }) {
    const tau = (R * C) / 1000,
      full = E * (1 - Math.exp(-HALF / tau));
    const volts = (s) => (s < HALF ? E * (1 - Math.exp(-s / tau)) : full * Math.exp(-(s - HALF) / tau));
    board(k, 230, -56, 76);
    const pole = [-34, 34],
      A = [-64, 48],
      B = [-64, 20];
    track(k, [[-98, 28], [-98, 48], A]);
    track(k, [B, [-76, 20], [-76, -42]]);
    track(k, [
      [-98, -34],
      [-98, -42],
      [84, -42],
      [84, -38],
    ]);
    track(k, [pole, [-15, 34]]);
    track(k, [
      [55, 34],
      [84, 34],
      [84, 32],
    ]);
    drawPack(k, put(k, -98, -3, 0.62, true), E);
    drawResistor(k, put(k, 20, 34, 0.7), R * 1000);
    drawElectrolytic(k, put(k, 84, -3, 0.7, true), num(C) + ' µF\n16 V');
    for (const [x, y] of [pole, A, B]) k.cylinder(4, 8, palette.brass, { at: [x, y, 9], look: 'metal' });
    const blade = k.rod([...pole, 14], [...A, 14], 1.8, palette.light, { look: 'metal' });
    k.label(num(E) + ' V', [-98, -3, 34], { size: 10 });
    const reading = k.label('0,0 V', [84, -3, 66]);
    const flat = (...list) => list.map(([x, y]) => [x, y, TRACK]);
    const R1 = across(20, 34, 0.7),
      back = [...R1].reverse();
    const charge = [
      stream(k, [...flat([-98, 28], [-98, 48], A), [...pole, 13], ...R1, ...flat([84, 34], [84, 12])]),
      stream(k, flat([84, -18], [84, -42], [-98, -42], [-98, -30])),
    ];
    const drain = [
      stream(k, [
        ...flat([84, 12], [84, 34]),
        ...back,
        [...pole, 13],
        ...flat(B, [-76, 20], [-76, -42], [84, -42], [84, -18]),
      ]),
    ];
    const curve = range(241, (i) => [(i / 240) * 2 * HALF, volts((i / 240) * 2 * HALF)]);
    const spec = (s) => ({
      marks: [
        ...(tau < HALF ? [{ at: [tau, volts(tau)], text: 'τ: 63 %', color: '#5b6b84' }] : []),
        { at: [s, volts(s)] },
      ],
    });
    const chart = plate(
      k,
      170,
      92,
      {
        x: [0, 2 * HALF],
        y: [0, E],
        xlabel: 'tempo (s)',
        ylabel: 'tensão (V)',
        title: 'Tensão no capacitor',
        series: [{ points: curve, color: wave.v, fill: true }],
        ...spec(0),
      },
      [0, 64, 30],
    );
    const beat = beats();
    let side;
    return (t) => {
      const s = t % (2 * HALF),
        charging = s < HALF,
        V = volts(s);
      if (side !== charging) {
        side = charging;
        blade.place([...pole, 14], [...(charging ? A : B), 14]);
        charge.forEach((d) => (d.visible = charging));
        drain.forEach((d) => (d.visible = !charging));
      }
      // A carga que já passou é proporcional à tensão no capacitor.
      for (const d of charging ? charge : drain) d.set(((charging ? V : full - V) / E) * 160);
      if (!beat(t)) return;
      reading.write(plain(V, 1) + ' V');
      chart.plot(spec(s));
    };
  },
};

function impedance({ R, L, C, U, f }) {
  const w = TAU * f,
    X = (w * L) / 1000 - 1e6 / (w * C),
    Z = Math.hypot(R, X);
  return { X, Z, I: U / Z, phase: Math.atan2(X, R), f0: 1 / (TAU * Math.sqrt(L * C * 1e-9)) };
}
const rlc = {
  id: 'ele-rlc',
  name: 'Circuito RLC',
  words: 'ressonância impedância frequência fator de qualidade defasagem série filtro',
  icon: 'M3 20V4M3 20h18M4 18c5 0 5-13 8-13s3 13 9 13',
  params: [
    { key: 'R', label: 'Resistência', unit: 'Ω', min: 5, max: 100, step: 1, value: 20 },
    { key: 'L', label: 'Indutância', unit: 'mH', min: 20, max: 200, step: 1, value: 50 },
    { key: 'C', label: 'Capacitância', unit: 'µF', min: 2, max: 50, step: 0.5, value: 5 },
    { key: 'f', label: 'Frequência da fonte', unit: 'Hz', min: 20, max: 1000, step: 1, value: 250 },
    { key: 'U', label: 'Tensão eficaz', unit: 'V', min: 1, max: 20, step: 0.5, value: 10 },
  ],
  readings(v) {
    const { Z, I, phase, f0 } = impedance(v),
      deg = (phase * 180) / Math.PI;
    return [
      ['Ressonância', num(f0) + ' Hz, Q = ' + num((TAU * f0 * v.L) / 1000 / v.R)],
      ['Impedância', si(Z, 'Ω')],
      ['Corrente eficaz', si(I, 'A')],
      [
        'Defasagem',
        Math.abs(deg) < 0.5 ? 'em fase' : num(Math.abs(deg)) + '°, ' + (deg > 0 ? 'indutivo' : 'capacitivo'),
      ],
      ['Tensão eficaz no capacitor', num((I * 1e6) / (TAU * v.f * v.C)) + ' V'],
    ];
  },
  model:
    'Z = √(R² + (ωL − 1/ωC)²) e f₀ = 1/(2π√(LC)), regime senoidal permanente. Animação em câmera lenta; cargas com amplitude relativa à da ressonância.',
  build(k, v) {
    const { I, phase } = impedance(v),
      peak = v.U / v.R,
      { f0 } = impedance(v);
    const top = 30,
      low = -40;
    board(k, 270, -58, 74);
    track(k, [
      [-112, 25],
      [-112, top],
      [-80, top],
    ]);
    track(k, [
      [-20, top],
      [10, top],
    ]);
    track(k, [
      [80, top],
      [112, top],
      [112, 25],
    ]);
    track(k, [
      [-112, -35],
      [-112, low],
      [112, low],
      [112, -35],
    ]);
    drawAC(k, put(k, -112, -5, 0.6, true));
    drawResistor(k, put(k, -50, top, 0.6), v.R);
    drawInductor(k, put(k, 45, top, 0.7), Math.round(8 + 2.2 * Math.sqrt(v.L)));
    drawCeramic(k, put(k, 112, -5, 0.6, true));
    const flat = (...list) => list.map(([x, y]) => [x, y, TRACK]);
    const runs = [
      stream(k, [...flat([-112, 10], [-112, top]), ...across(-50, top, 0.6), ...flat([112, top], [112, 4])]),
      stream(k, flat([112, -14], [112, low], [-112, low], [-112, -20])),
    ];
    const ms = 2000 / v.f,
      cycle = (shift, color) => ({
        points: range(97, (i) => [(i / 96) * ms, Math.cos((i / 96) * 2 * TAU - shift)]),
        color,
      });
    // Mais pontos perto da ressonância, onde o pico pode ser muito estreito.
    const axis = [...range(201, (i) => 2 + i * 4.99), ...range(81, (i) => f0 * (1 + 0.3 * ((i - 40) / 40) ** 3))].sort(
      (a, b) => a - b,
    );
    plate(
      k,
      124,
      88,
      {
        x: [0, 1],
        y: [0, Number(peak.toPrecision(3))],
        xlabel: 'frequência (kHz)',
        ylabel: 'corrente (A)',
        title: 'Resposta em frequência',
        series: [{ points: axis.map((f) => [f / 1000, impedance({ ...v, f }).I]), color: wave.i, fill: true }],
        marks: [{ at: [v.f / 1000, I], text: num(v.f) + ' Hz' }],
      },
      [-67, 60, 42],
    );
    const marks = (a) => {
      const x = (a / TAU) * (ms / 2);
      return [
        { at: [x, Math.cos(a)], color: wave.v, text: 'v' },
        { at: [x, Math.cos(a - phase)], color: wave.i, text: 'i' },
      ];
    };
    const time = plate(
      k,
      124,
      88,
      {
        x: [0, Number(ms.toPrecision(2))],
        y: [-1, 1],
        xlabel: 'tempo (ms)',
        ylabel: 'valor / máximo',
        title: 'Tensão e corrente',
        series: [cycle(0, wave.v), cycle(phase, wave.i)],
        marks: marks(0),
      },
      [67, 60, 42],
    );
    const beat = beats();
    return (t) => {
      const a = (t * TAU * 0.4) % (2 * TAU);
      for (const run of runs) run.set(26 * (I / peak) * Math.sin(a - phase));
      if (beat(t)) time.plot({ marks: marks(a) });
    };
  },
};

const STEPS = 360;
/** Um período da saída em regime. Começa na crista, onde o capacitor sempre recarrega por inteiro. */
function rectify({ tipo, Up, C, R }) {
  const drop = tipo === 'ponte' ? 1.4 : 0.7,
    fade = C < 1 ? 0 : Math.exp(-1 / (60 * STEPS * R * C * 1e-6));
  const input = (i) => Up * Math.sin((TAU * i) / STEPS);
  const out = [],
    on = [];
  let V = Up - drop;
  for (let n = 1; n <= STEPS; n++) {
    const i = (n + STEPS / 4) % STEPS,
      raw = input(i),
      ready = Math.max(0, (tipo === 'ponte' ? Math.abs(raw) : raw) - drop);
    on[i] = ready > 0 && ready >= V * fade;
    V = Math.max(ready, V * fade);
    out[i] = V;
  }
  return { input, out, on, max: Math.max(...out), min: Math.min(...out), mean: out.reduce((a, b) => a + b) / STEPS };
}
const retificador = {
  id: 'ele-retificador',
  name: 'Retificador',
  words: 'diodo ponte meia onda onda completa filtro capacitor ondulação ripple fonte ca cc',
  icon: 'M2 15c2-9 5-9 6 0c2-9 5-9 6 0c2-9 5-9 6 0M2 20h20',
  params: [
    {
      key: 'tipo',
      label: 'Circuito',
      value: 'ponte',
      options: [
        ['meia', 'Meia onda'],
        ['ponte', 'Onda completa em ponte'],
      ],
    },
    { key: 'Up', label: 'Pico da entrada', unit: 'V', min: 3, max: 24, step: 0.5, value: 12 },
    { key: 'C', label: 'Capacitor de filtro', unit: 'µF', min: 0, max: 2200, step: 10, value: 100 },
    { key: 'R', label: 'Carga', unit: 'Ω', min: 50, max: 1000, step: 10, value: 220 },
  ],
  readings(v) {
    const { max, min, mean } = rectify(v);
    return [
      ['Tensão média', num(mean) + ' V'],
      ['Pico na carga', num(max) + ' V'],
      ['Ondulação pico a pico', num(max - min) + ' V'],
      ['Frequência da ondulação', (v.tipo === 'ponte' ? 120 : 60) + ' Hz'],
      ['Corrente média', si(mean / v.R, 'A')],
    ];
  },
  model:
    'Rede de 60 Hz, 0,7 V por diodo, fonte sem resistência e descarga exponencial em RC. Para C grande, a ondulação tende a U/(fRC), com f da ondulação. Câmera lenta.',
  still: 0.6,
  build(k, v) {
    const { input, out, on } = rectify(v),
      bridge = v.tipo === 'ponte',
      top = 42,
      low = -42,
      a = -100,
      b = -24;
    board(k, 240, -60, 78);
    drawAC(k, put(k, (a + b) / 2, 0, 0.6));
    track(k, [
      [a, 0],
      [(a + b) / 2 - 30, 0],
    ]);
    track(k, [
      [(a + b) / 2 + 30, 0],
      [b, 0],
    ]);
    const diodes = [
      [a, 21, 1],
      ...(bridge
        ? [
            [b, -21, 1],
            [b, 21, -1],
            [a, -21, -1],
          ]
        : []),
    ].map(([x, y, sign]) => ({
      body: drawDiode(k, put(k, x, y, 0.42, true)),
      sign,
    }));
    if (!bridge)
      track(k, [
        [b, 0],
        [b, low],
      ]);
    track(k, [
      [a, top],
      [98, top],
      [98, 35],
    ]);
    track(k, [
      [bridge ? a : b, low],
      [98, low],
      [98, -35],
    ]);
    const cx = 36,
      filter = v.C >= 1;
    if (filter) {
      track(k, [
        [cx, top],
        [cx, 32],
      ]);
      track(k, [
        [cx, -32],
        [cx, low],
      ]);
      drawElectrolytic(k, put(k, cx, 0, 0.64, true), num(v.C) + ' µF\n35 V');
    }
    drawResistor(k, put(k, 98, 0, 0.7, true), v.R);
    const flat = (...list) => list.map(([x, y]) => [x, y, TRACK]);
    const through = (x, y) => across(x, y, 0.42, true);
    const ac = [
      [b, 0, TRACK],
      [a, 0, TRACK],
    ];
    const load = stream(k, [
      ...flat([cx, top], [98, top]),
      ...across(98, 0, 0.7, true).reverse(),
      ...flat([98, low], [cx, low]),
    ]);
    const positive = stream(k, [
      ...flat([cx, low], [b, low]),
      ...(bridge ? through(b, -21) : []),
      ...ac,
      ...through(a, 21),
      ...flat([a, top], [cx, top]),
    ]);
    const negative = bridge
      ? stream(k, [
          ...flat([cx, low], [a, low]),
          ...through(a, -21),
          ...[...ac].reverse(),
          ...through(b, 21),
          ...flat([b, top], [cx, top]),
        ])
      : null;
    const ms = 1000 / 60,
      twice = (f) => range(2 * STEPS + 1, (i) => [(i / STEPS) * ms, f(i % STEPS)]);
    const marks = (i, lap) => [{ at: [(i / STEPS + lap) * ms, out[i]], color: wave.out, text: 'saída' }];
    const chart = plate(
      k,
      190,
      94,
      {
        x: [0, 33],
        y: [-v.Up, v.Up],
        xlabel: 'tempo (ms)',
        ylabel: 'tensão (V)',
        title: 'Entrada alternada e tensão na carga',
        series: [
          { points: twice(input), color: wave.in, dashed: true, width: 3 },
          { points: twice((i) => out[i]), color: wave.out, fill: true, width: 5 },
        ],
        marks: marks(0, 0),
      },
      [0, 66, 30],
    );
    const beat = beats();
    let s = 0,
      run = 0;
    return (t, dt) => {
      const turns = t / 3,
        i = Math.floor((turns % 1) * STEPS),
        sign = input(i) >= 0 ? 1 : -1;
      load.set((s += (out[i] / v.Up) * 50 * dt));
      const conducts = on[i];
      run += 60 * dt;
      positive.visible = conducts && sign > 0;
      if (positive.visible) positive.set(run);
      if (negative) {
        negative.visible = conducts && sign < 0;
        if (negative.visible) negative.set(run);
      }
      for (const d of diodes) {
        const lit = conducts && d.sign === sign;
        d.body.material.emissive.set(lit ? palette.orange : 0);
        d.body.material.emissiveIntensity = lit ? 0.9 : 0;
      }
      if (beat(t)) chart.plot({ marks: marks(i, Math.floor(turns % 2)) });
    };
  },
};

const ampGain = ({ modo, R1, Rf }) => (modo === 'inv' ? -Rf / R1 : 1 + Rf / R1);
const ampop = {
  id: 'ele-ampop',
  name: 'Amplificador operacional',
  words: 'ampop opamp inversor não inversor ganho saturação realimentação 741 circuito integrado',
  icon: 'M6 3v18l14-9zM2 8h4M2 16h4M20 12h2M8.500 8.500h3M8.500 15.500h3M10 14v3',
  params: [
    {
      key: 'modo',
      label: 'Montagem',
      value: 'inv',
      options: [
        ['inv', 'Inversor'],
        ['nao', 'Não inversor'],
      ],
    },
    { key: 'R1', label: 'R1', unit: 'kΩ', min: 1, max: 100, step: 1, value: 10 },
    { key: 'Rf', label: 'Rf (realimentação)', unit: 'kΩ', min: 1, max: 470, step: 1, value: 47 },
    { key: 'A', label: 'Amplitude da entrada', unit: 'V', min: 0.1, max: 5, step: 0.1, value: 1 },
    { key: 'Vcc', label: 'Alimentação simétrica', unit: '± V', min: 5, max: 15, step: 0.5, value: 12 },
  ],
  readings(v) {
    const g = ampGain(v),
      ideal = Math.abs(g * v.A),
      top = v.Vcc - 1.5;
    return [
      ['Ganho de tensão', num(g)],
      ['Pico sem limite', num(ideal) + ' V'],
      ['Pico na saída', num(Math.min(ideal, top)) + ' V'],
      ['Estado', ideal > top ? 'satura' : 'linear'],
      ['Maior entrada sem saturar', num(top / Math.abs(g)) + ' V'],
    ];
  },
  model: ({ modo }) =>
    (modo === 'inv' ? 'Vs = −(Rf/R1)·Ve' : 'Vs = (1 + Rf/R1)·Ve') +
    ', até saturar 1,5 V antes da alimentação. Seno de 1 kHz em câmera lenta. Fios de alimentação (pinos 4 e 7) omitidos.',
  build(k, v) {
    const inverting = v.modo === 'inv',
      g = ampGain(v),
      top = v.Vcc - 1.5;
    const input = (a) => v.A * Math.sin(a),
      output = (a) => clamp(g * input(a), -top, top);
    board(k, 240, -82, 96);
    // DIP-8 visto de cima: pinos 1 a 4 na frente e 8 a 5 no fundo, com o chanfro à esquerda.
    const chip = [12, 0];
    k.box(66, 34, 15, '#20242c', { at: [...chip, 18] });
    k.cylinder(5, 0.5, '#0d1016', { at: [chip[0] - 30, 0, 25.6] });
    k.cylinder(1.8, 0.5, palette.light, { at: [chip[0] - 22.5, -11, 25.7] });
    for (const side of [-1, 1])
      for (let i = 0; i < 4; i++) {
        const x = chip[0] - 22.5 + 15 * i;
        wire(
          k,
          [
            [x, side * 17, 17],
            [x, side * 23, 17],
            [x, side * 23, 5],
          ],
          palette.light,
          { r: 1.8 },
        );
      }
    decal(
      k,
      40,
      26,
      (ctx) => {
        ctx.strokeStyle = ctx.fillStyle = '#e8edf5';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(-11, -11);
        ctx.lineTo(-11, 11);
        ctx.lineTo(13, 0);
        ctx.closePath();
        ctx.stroke();
        ctx.font = '700 10px system-ui, sans-serif';
        ctx.fillText('−', -6, -4);
        ctx.fillText('+', -6, 4.5);
      },
      { at: [chip[0] + 4, 0, 25.8], flat: true },
    );
    const p2 = chip[0] - 7.5,
      p3 = chip[0] + 7.5,
      node = -42,
      front = -66,
      back = 42,
      left = -62;
    track(k, [
      [p2, -23],
      [p2, front],
      [-28, front],
    ]);
    track(k, [
      [p2, node],
      [left, node],
      [left, -32],
    ]);
    track(k, [
      [left, 32],
      [left, back],
      [p3, back],
      [p3, 23],
    ]);
    track(k, [
      [p3, back],
      [104, back],
    ]);
    track(k, [
      [p3, -23],
      [p3, front],
      [104, front],
    ]);
    track(k, [
      [-92, front],
      [-108, front],
    ]);
    drawResistor(k, put(k, -60, front, 0.64), v.R1 * 1000);
    drawResistor(k, put(k, left, 0, 0.64, true), v.Rf * 1000);
    const ends = [
      [-108, front, inverting ? 'Ve' : 'terra', inverting ? wave.in : palette.black],
      [104, front, inverting ? 'terra' : 'Ve', inverting ? palette.black : wave.in],
      [104, back, 'Vs', wave.out],
    ];
    for (const [x, y, name, color] of ends) {
      k.cylinder(6, 8, color, { at: [x, y, 9] });
      k.label(name, [x - Math.sign(x) * 8, y, 25], { size: 10, color });
    }
    k.label('R1', [-60, front, 34], { size: 9 });
    k.label('Rf', [left - 4, 0, 36], { size: 9 });
    const flow = stream(k, [
      [-100, front, TRACK],
      ...across(-60, front, 0.64),
      [p2, front, TRACK],
      [p2, node, TRACK],
      [left, node, TRACK],
      ...across(left, 0, 0.64, true),
      [left, back, TRACK],
      [p3, back, TRACK],
      [p3, 26, TRACK],
    ]);
    const marks = (a) => [
      { at: [a / TAU, input(a)], color: wave.in, text: 'Ve' },
      { at: [a / TAU, output(a)], color: wave.out, text: 'Vs' },
    ];
    const trace = (f, color, more) => ({ points: range(161, (i) => [i / 80, f((i / 80) * TAU)]), color, ...more });
    const chart = plate(
      k,
      180,
      94,
      {
        x: [0, 2],
        y: [-v.Vcc, v.Vcc],
        xlabel: 'tempo (ms)',
        ylabel: 'tensão (V)',
        title: 'Entrada e saída',
        series: [
          trace((a) => g * input(a), '#b9c4d6', { dashed: true, width: 3 }),
          trace(output, wave.out, { width: 5 }),
          trace(input, wave.in),
        ],
        marks: marks(0),
      },
      [0, 84, 28],
    );
    // Nenhuma corrente entra nos pinos 2 e 3: a mesma corrente passa por R1 e Rf, mesmo na saturação.
    const current = (a) => ((inverting ? input(a) : 0) - output(a)) / (v.A + top);
    const beat = beats();
    let s = 0;
    return (t, dt) => {
      const a = (t * TAU * 0.4) % (2 * TAU);
      flow.set((s += current(a) * 60 * dt));
      if (beat(t)) chart.plot({ marks: marks(a) });
    };
  },
};

/* ---------- Grupo: máquinas ---------- */

const motor = {
  id: 'ele-motor-cc',
  name: 'Motor CC',
  words: 'espira comutador coletor escovas força magnética torque regra da mão direita',
  icon: 'M2 6h4v12H2zM18 6h4v12h-4zM8 8h8v8H8zM12 16v5M9.500 21h5',
  params: [
    { key: 'I', label: 'Corrente', unit: 'A', min: -3, max: 3, step: 0.1, value: 2 },
    { key: 'B', label: 'Campo magnético', unit: 'T', min: 0.1, max: 0.4, step: 0.01, value: 0.3 },
    { key: 'N', label: 'Espiras', min: 5, max: 20, step: 1, value: 15 },
    { key: 'vetores', label: 'Mostrar forças e campo', value: true },
  ],
  readings({ I, B, N }) {
    const F = N * B * Math.abs(I) * 0.08,
      max = F * 0.05;
    return [
      ['Força em cada lado', num(F) + ' N'],
      ['Torque máximo', si(max, 'N·m')],
      ['Torque médio', si((max * 2) / Math.PI, 'N·m')],
      ['Giro visto do coletor', I === 0 ? 'parado' : I > 0 ? 'anti-horário' : 'horário'],
    ];
  },
  model:
    'F = NBIL, perpendicular a I e a B (regra da mão direita), e τ = NBIA|cos θ|. Bobina de 8 cm × 5 cm. Pontos: corrente convencional. Velocidade de giro ilustrativa, proporcional ao torque.',
  still: 0.4,
  build(k, { I, B, N, vetores }) {
    const z = 64,
      a = 31,
      push = N * B * I;
    k.box(168, 128, 6, palette.dark, { at: [0, -8, 3] });
    for (const [s, color, name] of [
      [-1, PLUS, 'N'],
      [1, MINUS, 'S'],
    ]) {
      k.box(26, 66, 84, color, { at: [s * 62, 8, 64], round: 2 });
      k.box(26, 66, 18, palette.steel, { at: [s * 62, 8, 14], look: 'metal' });
      write(k, name, 17, '#ffffff', { at: [s * 62, -25.4, 66] });
    }
    for (const y of [-64, 50]) {
      k.box(10, 5, z - 2, palette.steel, { at: [0, y, (z - 2) / 2 + 4], look: 'metal' });
      k.cylinder(7, 5.2, palette.brass, { at: [0, y, z], axis: 'y', look: 'metal' });
    }
    const rotor = k.group([0, 0, z]);
    k.rod([0, -71, 0], [0, 56, 0], 2.6, palette.steel, { to: rotor, look: 'metal' });
    const r = 1.2 + N * 0.07,
      loop = [
        [-8, -40, 0],
        [-8, -27, 0],
        [-a, -27, 0],
        [-a, 40, 0],
        [a, 40, 0],
        [a, -27, 0],
        [8, -27, 0],
        [8, -40, 0],
      ];
    wire(k, loop, palette.copper, { r, to: rotor });
    for (const s of [0, 1]) {
      const half = new k.T.CylinderGeometry(10, 10, 14, 24, 1, false, 0.14 + s * Math.PI, Math.PI - 0.28);
      k.mesh(half, palette.brass, { at: [0, -45, 0], to: rotor, look: 'metal', double: true });
    }
    const current = stream(k, loop, { r: r + 0.9, gap: 16, to: rotor });
    for (const s of [-1, 1]) {
      const color = s < 0 === I >= 0 ? PLUS : MINUS;
      k.box(8, 9, 9, palette.black, { at: [s * 14.5, -45, z] });
      k.rod([s * 18, -45, z], [s * 40, -45, z], 1.6, color);
      k.rod([s * 40, -45, z], [s * 40, -45, 6], 1.6, color);
      k.sphere(1.6, color, { at: [s * 40, -45, z] });
      k.cylinder(5, 5, color, { at: [s * 40, -45, 8] });
      write(k, s < 0 === I >= 0 ? '+' : '−', 12, '#ffffff', { at: [s * 40, -61, 6.2], flat: true });
    }
    const forces = [
      k.arrow([0, 0, 0], [0, 0, 1], palette.green, { r: 2.4 }),
      k.arrow([0, 0, 0], [0, 0, 1], palette.green, { r: 2.4 }),
    ];
    if (vetores) {
      k.arrow([-48, 34, 101], [48, 34, 101], palette.teal, { r: 1.4 });
      k.label('B', [0, 34, 110], { size: 10, color: palette.teal });
    }
    let angle = 0.35,
      s = 0;
    return (t, dt) => {
      angle += push * 0.3 * dt;
      const c = Math.cos(angle),
        h = Math.sin(angle);
      // Anti-horário para quem olha da frente: de +x para +z.
      rotor.rotation.y = -angle;
      // O comutador inverte a corrente na espira a cada meia-volta: o lado direito traz sempre o mesmo sentido.
      current.set((s += Math.sign(c) * I * 14 * dt));
      forces.forEach((arrow, i) => {
        const side = i ? -1 : 1,
          at = [side * a * c, 4, z + side * a * h];
        const F = vetores ? Math.sign(side * c) * push * 3.2 : 0;
        arrow.place(at, [at[0], at[1], at[2] + F]);
      });
    };
  },
};

const PHASES = [PLUS, palette.green, MINUS];
const girante = {
  id: 'ele-campo-girante',
  name: 'Motor trifásico',
  words: 'campo girante indução gaiola estator rotor escorregamento síncrona fasores trifásico',
  icon: 'M12 12m-9 0a9 9 0 1 0 18 0a9 9 0 1 0 -18 0M12 12m-4 0a4 4 0 1 0 8 0a4 4 0 1 0 -8 0M12 3v5M4.200 16.500l4.300-2.500M19.800 16.500l-4.300-2.500',
  params: [
    { key: 'f', label: 'Frequência', unit: 'Hz', min: 10, max: 60, step: 1, value: 60 },
    { key: 's', label: 'Escorregamento', unit: '%', min: 0, max: 100, step: 1, value: 5 },
    { key: 'troca', label: 'Trocar as fases B e C', value: false },
    { key: 'fases', label: 'Mostrar o campo de cada fase', value: true },
  ],
  readings({ f, s }) {
    return [
      ['Velocidade síncrona', num(60 * f, 4) + ' rpm'],
      ['Velocidade do rotor', num(60 * f * (1 - s / 100), 4) + ' rpm'],
      ['Frequência no rotor', num((f * s) / 100) + ' Hz'],
      ['Campo resultante', '1,5 B'],
    ];
  },
  model:
    'Dois polos: n = 60f, e o rotor gira a n(1 − s). Cada fase cria B·cos no seu eixo; a soma tem módulo constante de 1,5B. Animação 240 vezes mais lenta.',
  still: 0.5,
  build(k, { f, s, troca, fases }) {
    const x0 = -70,
      z = 74,
      D = 36;
    k.box(284, 60, 5, palette.dark, { at: [0, 0, 2.5] });
    const ring = new k.T.Shape().absarc(0, 0, 66, 0, TAU, false);
    ring.holes.push(new k.T.Path().absarc(0, 0, 50, 0, TAU, true));
    const frame = new k.T.ExtrudeGeometry(ring, { depth: D, bevelEnabled: false, curveSegments: 48 });
    k.mesh(frame.rotateX(Math.PI / 2), '#a9b8cc', { at: [x0, D / 2, z] });
    for (const side of [-1, 1]) k.box(18, 34, 16, palette.steel, { at: [x0 + side * 42, 0, 13], look: 'metal' });
    const coils = [0, 1, 2].map((p) =>
      [0, 1].map((half) => {
        const a = (p * TAU) / 3 + half * Math.PI,
          g = k.group([x0, 0, z]);
        // Giro de +x para +z, visto da frente.
        g.rotation.y = -a;
        k.box(17, D - 8, 13, '#8ea2bb', { at: [43, 0, 0], to: g });
        const sign = half ? 'ABC'[p] + '′' : 'ABC'[p];
        write(k, sign, 11, '#172338', { at: [x0 + 58 * Math.cos(a), -D / 2 - 0.4, z + 58 * Math.sin(a)] });
        return k.box(9, D - 1, 23, PHASES[p], { at: [43.5, 0, 0], to: g });
      }),
    );
    const rotor = k.group([x0, 0, z]);
    k.cylinder(31, D - 4, '#5a6a82', { axis: 'y', to: rotor });
    k.cylinder(4, D + 22, palette.light, { axis: 'y', to: rotor, look: 'metal' });
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * TAU;
      k.cylinder(2.5, D - 2, palette.copper, {
        at: [27 * Math.cos(a), 0, 27 * Math.sin(a)],
        axis: 'y',
        to: rotor,
        look: 'metal',
      });
    }
    const lane = -D / 2 - 13,
      hub = [x0, lane, z];
    const parts = PHASES.map((color) => k.arrow(hub, [x0, lane, z + 1], color, { r: 1.2 })),
      total = k.arrow(hub, [x0 + 33, lane, z], palette.purple, { r: 2.4 });
    const order = troca ? [0, -1, 1] : [0, 1, -1];
    const currents = (a) => order.map((n) => Math.cos(a - (n * TAU) / 3));
    const ms = 1000 / f;
    const marks = (a) => currents(a).map((y, p) => ({ at: [(a / TAU) * ms, y], color: PHASES[p], text: 'ABC'[p] }));
    const chart = plate(
      k,
      132,
      92,
      {
        x: [0, Number(ms.toPrecision(2))],
        y: [-1, 1],
        xlabel: 'tempo (ms)',
        ylabel: 'corrente / máxima',
        title: 'Correntes nas três fases',
        series: PHASES.map((color, p) => ({
          points: range(73, (i) => [(i / 72) * ms, currents((i / 72) * TAU)[p]]),
          color,
        })),
        marks: marks(0),
      },
      [70, 4, 28],
    );
    const beat = beats();
    let a = 0;
    return (t, dt) => {
      a += (TAU * f * dt) / 240;
      const i = currents(a),
        sum = [0, 0];
      i.forEach((value, p) => {
        const axis = (p * TAU) / 3,
          dx = 22 * value * Math.cos(axis),
          dz = 22 * value * Math.sin(axis);
        sum[0] += dx;
        sum[1] += dz;
        parts[p].place(hub, fases ? [x0 + dx, lane, z + dz] : hub);
        for (const coil of coils[p]) {
          coil.material.emissive.set(PHASES[p]);
          coil.material.emissiveIntensity = 0.65 * Math.abs(value);
        }
      });
      const tip = [x0 + sum[0], lane - 3, z + sum[1]];
      total.place([x0, lane - 3, z], tip);
      rotor.rotation.y = -(troca ? -1 : 1) * a * (1 - s / 100);
      if (beat(t)) chart.plot({ marks: marks(a % TAU) });
    };
  },
};

const trafo = {
  id: 'ele-transformador',
  name: 'Transformador',
  words: 'espiras primário secundário núcleo fluxo relação tensão elevador abaixador',
  icon: 'M10 3v18M14 3v18M3 4h3a2 2 0 0 1 0 4a2 2 0 0 1 0 4a2 2 0 0 1 0 4a2 2 0 0 1 0 4H3M21 4h-3a2 2 0 0 0 0 4a2 2 0 0 0 0 4a2 2 0 0 0 0 4a2 2 0 0 0 0 4h3',
  params: [
    { key: 'U1', label: 'Tensão no primário', unit: 'V', min: 10, max: 440, step: 1, value: 220 },
    { key: 'N1', label: 'Espiras no primário', min: 50, max: 1000, step: 50, value: 800 },
    { key: 'N2', label: 'Espiras no secundário', min: 50, max: 1000, step: 50, value: 200 },
    { key: 'R', label: 'Carga no secundário', unit: 'Ω', min: 5, max: 500, step: 5, value: 50 },
  ],
  readings({ U1, N1, N2, R }) {
    const U2 = (U1 * N2) / N1,
      I2 = U2 / R;
    return [
      ['Tensão no secundário', num(U2) + ' V'],
      ['Corrente no secundário', si(I2, 'A')],
      ['Corrente no primário', si((I2 * N2) / N1, 'A')],
      ['Potência transferida', si(U2 * I2, 'W')],
      [
        'Tipo',
        N2 === N1
          ? 'isolador, 1 : 1'
          : N2 > N1
            ? 'elevador, 1 : ' + num(N2 / N1)
            : 'abaixador, ' + num(N1 / N2) + ' : 1',
      ],
    ];
  },
  model:
    'U₁/U₂ = N₁/N₂ e U₁I₁ = U₂I₂: transformador ideal, valores eficazes. Cada volta desenhada vale 50 espiras. Pontos no núcleo: fluxo alternado, em câmera lenta.',
  build(k, { U1, N1, N2 }) {
    const base = 10,
      W = 124,
      H = 112,
      limb = 25;
    k.box(228, 76, 5, palette.dark, { at: [0, 0, 2.5] });
    for (const x of [-46, 46]) k.box(14, 44, 6, palette.steel, { at: [x, 0, 8], look: 'metal' });
    const { T } = k,
      rect = (w, h) => [new T.Vector2(-w, -h), new T.Vector2(w, -h), new T.Vector2(w, h), new T.Vector2(-w, h)];
    const shape = new T.Shape(rect(W / 2, H / 2));
    shape.holes.push(new T.Path(rect(W / 2 - limb, H / 2 - limb)));
    const middle = base + H / 2;
    // Chapas separadas por verniz, como no núcleo real.
    for (let i = 0; i < 7; i++) {
      const sheet = new T.ExtrudeGeometry(shape, { depth: 3.4, bevelEnabled: false }).rotateX(Math.PI / 2);
      k.mesh(sheet, i % 2 ? '#8494aa' : '#9dacc0', { at: [0, -14 + 4 * i + 3.7, middle] });
    }
    const xc = W / 2 - limb / 2,
      tall = H - 2 * limb - 8;
    for (const [side, N, color] of [
      [-1, N1, palette.copper],
      [1, N2, palette.orange],
    ]) {
      const turns = Math.max(1, Math.round(N / 50)),
        pitch = Math.min(5.6, tall / turns),
        r = Math.min(2.3, pitch * 0.46),
        height = pitch * turns;
      const hx = limb / 2 + r + 0.8,
        hy = 14 + r + 1;
      const coil = range(turns * 20 + 1, (i) => {
        const a = (side > 0 ? 0 : Math.PI) + (i / 20) * TAU,
          c = Math.cos(a),
          s = Math.sin(a);
        // Superelipse: contorno quadrado com cantos arredondados.
        const d = (Math.abs(c) ** 6 + Math.abs(s) ** 6) ** (-1 / 6);
        return [side * xc + hx * c * d, hy * s * d, middle - height / 2 + (height * i) / (turns * 20)];
      });
      k.tube(coil, r, color, { look: 'metal', sides: 7 });
      [coil[0], coil.at(-1)].forEach((end, i) => {
        const y = i ? 22 : -22,
          x = side * 100;
        wire(k, [end, [side * 86, y, end[2]], [x, y, end[2]], [x, y, 12]], color, { r: Math.min(r, 1.6) });
        k.cylinder(5.5, 8, palette.brass, { at: [x, y, 9], look: 'metal' });
      });
    }
    k.label(num(U1) + ' V', [-100, 0, 124], { size: 13 });
    k.label(num((U1 * N2) / N1) + ' V', [100, 0, 124], { size: 13 });
    const y = -15.4,
      px = xc,
      low = base + limb / 2,
      high = base + H - limb / 2;
    const flux = [
      [-px, y, low],
      [-px, y, high],
      [px, y, high],
      [px, y, low],
      [-px, y, low],
    ];
    const dots = stream(k, flux, { color: '#12b5d8', r: 2.4, gap: 12 });
    return (t) => dots.set(17 * Math.sin(t * 2.2));
  },
};

/* ---------- Grupo: sinais e digital ---------- */

const modulated = (v) => v.onda === 'am' || v.onda === 'fm';
const TDIV = [5e-5, 1e-4, 2e-4, 5e-4, 1e-3, 2e-3, 5e-3, 1e-2, 2e-2];
const VDIV = [0.05, 0.1, 0.2, 0.5, 1, 2, 5];
function scope(v) {
  const peak = v.A * (v.onda === 'am' ? 1 + v.m : 1),
    period = (modulated(v) ? 10 : 1) / v.f;
  const signal = (t) => {
    const p = v.f * t,
      u = p - Math.floor(p);
    if (v.onda === 'quadrada') return u < v.D / 100 ? v.A : -v.A;
    if (v.onda === 'triangular') return v.A * (1 - 4 * Math.abs(((u + 0.25) % 1) - 0.5));
    if (v.onda === 'serra') return v.A * (2 * u - 1);
    if (v.onda === 'am') return v.A * (1 + v.m * Math.sin((TAU * p) / 10)) * Math.sin(TAU * p);
    if (v.onda === 'fm') return v.A * Math.sin(TAU * p + v.beta * Math.sin((TAU * p) / 10));
    return v.A * Math.sin(TAU * p);
  };
  return {
    signal,
    period,
    tdiv: v.tdiv === 'auto' ? TDIV.find((d) => d * 10 >= 1.95 * period) || TDIV.at(-1) : +v.tdiv,
    vdiv: v.vdiv === 'auto' ? VDIV.find((d) => d * 4 >= peak) || VDIV.at(-1) : +v.vdiv,
    peak,
  };
}
const osciloscopio = {
  id: 'ele-osciloscopio',
  name: 'Osciloscópio',
  words: 'sinal onda senoide quadrada triangular modulação am fm varredura eficaz razão cíclica pwm',
  icon: 'M2 4h20v15H2zM5 7h9v9H5zM5 11.500c1.500-4 3-4 4.500 0s3 4 4.500 0M18 8.500v.1M18 13v.1',
  params: [
    {
      key: 'onda',
      label: 'Sinal',
      value: 'seno',
      options: [
        ['seno', 'Senoidal'],
        ['quadrada', 'Quadrada'],
        ['triangular', 'Triangular'],
        ['serra', 'Dente de serra'],
        ['am', 'Modulação AM'],
        ['fm', 'Modulação FM'],
      ],
    },
    { key: 'A', label: 'Amplitude', unit: 'V', min: 0.1, max: 10, step: 0.1, value: 3 },
    { key: 'f', label: 'Frequência', unit: 'Hz', min: 20, max: 5000, step: 10, value: 500 },
    {
      key: 'D',
      label: 'Razão cíclica',
      unit: '%',
      min: 0,
      max: 100,
      step: 1,
      value: 50,
      when: (v) => v.onda === 'quadrada',
    },
    { key: 'm', label: 'Índice de modulação', min: 0, max: 1, step: 0.05, value: 0.6, when: (v) => v.onda === 'am' },
    { key: 'beta', label: 'Índice de modulação', min: 0, max: 5, step: 0.1, value: 4, when: (v) => v.onda === 'fm' },
    {
      key: 'tdiv',
      label: 'Tempo por divisão',
      value: 'auto',
      options: [['auto', 'Automático'], ...TDIV.map((d) => [String(d), si(d, 's')])],
    },
    {
      key: 'vdiv',
      label: 'Tensão por divisão',
      value: 'auto',
      options: [['auto', 'Automática'], ...VDIV.map((d) => [String(d), si(d, 'V')])],
    },
  ],
  readings(v) {
    const { tdiv, vdiv, peak } = scope(v);
    const rms = {
      seno: v.A / Math.SQRT2,
      quadrada: v.A,
      triangular: v.A / Math.sqrt(3),
      serra: v.A / Math.sqrt(3),
      am: v.A * Math.sqrt((1 + v.m ** 2 / 2) / 2),
      fm: v.A / Math.SQRT2,
    }[v.onda];
    return [
      [modulated(v) ? 'Período da portadora' : 'Período', si(1 / v.f, 's')],
      ['Pico a pico', num(v.onda === 'quadrada' && v.D % 100 === 0 ? 0 : 2 * peak) + ' V'],
      ['Valor eficaz', num(rms) + ' V'],
      ...(v.onda === 'quadrada' ? [['Valor médio', num(v.A * ((2 * v.D) / 100 - 1)) + ' V']] : []),
      ['Escalas', si(tdiv, 's') + '/div e ' + si(vdiv, 'V') + '/div'],
    ];
  },
  model: (v) =>
    modulated(v)
      ? 'A frequência ajustada é a da portadora; a moduladora tem um décimo dela. ' +
        (v.onda === 'am' ? 's = A(1 + m·sen ωₘt)·sen ωₚt.' : 's = A·sen(ωₚt + β·sen ωₘt).')
      : 'Sinal ideal centrado em zero, disparo na borda de subida. Valor eficaz calculado em um período.',
  still: 2.4,
  build(k, v) {
    const { signal, tdiv, vdiv } = scope(v);
    k.box(164, 58, 102, palette.light, { at: [0, 8, 57], round: 4 });
    k.box(158, 4, 96, '#3b4a60', { at: [0, -21.5, 57] });
    for (const x of [-60, 60]) k.box(20, 44, 7, palette.black, { at: [x, 8, 3.5] });

    k.box(106, 2, 86, palette.black, { at: [-22, -24, 57] });
    const W = 100,
      H = 80;
    const trace = range(2401, (i) => [i / 2400, signal((i / 2400) * 10 * tdiv) / vdiv / 8]);
    const paint = (sweep) => (ctx, w, h) => {
      ctx.strokeStyle = '#2d4a44';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      for (let i = 1; i < 10; i++) {
        ctx.moveTo((w * i) / 10, 0);
        ctx.lineTo((w * i) / 10, h);
      }
      for (let i = 1; i < 8; i++) {
        ctx.moveTo(0, (h * i) / 8);
        ctx.lineTo(w, (h * i) / 8);
      }
      ctx.stroke();
      ctx.strokeStyle = '#5f8a80';
      ctx.beginPath();
      ctx.moveTo(w / 2, 0);
      ctx.lineTo(w / 2, h);
      ctx.moveTo(0, h / 2);
      ctx.lineTo(w, h / 2);
      ctx.stroke();
      const draw = (from, to, color, width) => {
        ctx.strokeStyle = color;
        ctx.lineWidth = width;
        ctx.lineJoin = 'round';
        ctx.beginPath();
        for (const [x, y] of trace) if (x >= from && x <= to) ctx.lineTo(x * w, h / 2 - y * h);
        ctx.stroke();
      };
      draw(0, 1, '#3fae7e', 4);
      draw(Math.max(0, sweep - 0.25), sweep, '#b9ffdf', 6);
      const here = trace[Math.min(2400, Math.round(sweep * 2400))];
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(here[0] * w, h / 2 - here[1] * h, 7, 0, 7);
      ctx.fill();
      ctx.fillStyle = '#d8efe6';
      ctx.font = '600 21px system-ui, sans-serif';
      ctx.textBaseline = 'alphabetic';
      ctx.textAlign = 'left';
      ctx.fillText(si(vdiv, 'V') + '/div', 10, h - 12);
      ctx.textAlign = 'right';
      ctx.fillText(si(tdiv, 's') + '/div', w - 10, h - 12);
    };
    const screen = over(k.panel(W, H, paint(0), { at: [-22, -25.2, 57], background: '#0d2320' }));
    const knob = (x, z, r, color) => {
      k.cylinder(r, 7, color, { at: [x, -26.5, z], axis: 'y', look: 'metal' });
      k.box(1.4, 0.8, r * 0.8, palette.black, { at: [x, -30.2, z + r * 0.5] });
    };
    knob(44, 88, 6.5, palette.steel);
    knob(64, 88, 6.5, palette.steel);
    knob(54, 64, 9, palette.steel);
    [palette.yellow, palette.teal, palette.light].forEach((color, i) =>
      k.box(8, 3, 4.5, color, { at: [42 + i * 12, -24.5, 46] }),
    );
    for (const [x, color] of [
      [44, palette.yellow],
      [64, palette.teal],
    ]) {
      k.cylinder(7, 2, color, { at: [x, -24.5, 25], axis: 'y' });
      k.cylinder(4.6, 12, palette.steel, { at: [x, -30, 25], axis: 'y', look: 'metal' });
      k.cylinder(1.5, 12.6, palette.brass, { at: [x, -30, 25], axis: 'y', look: 'metal' });
    }
    const beat = beats();
    return (t) => beat(t) && screen.redraw(paint((t / 3) % 1));
  },
};

const SERIES = {
  quadrada: { order: (n) => 2 * n - 1, b: (h) => 4 / (Math.PI * h), power: 1 },
  triangular: {
    order: (n) => 2 * n - 1,
    b: (h) => (8 / (Math.PI * h) ** 2) * (h % 4 === 1 ? 1 : -1),
    power: 1 / 3,
  },
  serra: { order: (n) => n, b: (h) => (2 / (Math.PI * h)) * (h % 2 ? 1 : -1), power: 1 / 3 },
};
const idealWave = (onda, u) => {
  const p = u - Math.floor(u);
  if (onda === 'quadrada') return p < 0.5 ? 1 : -1;
  if (onda === 'triangular') return 1 - 4 * Math.abs(((p + 0.25) % 1) - 0.5);
  return 2 * ((p + 0.5) % 1) - 1;
};
function harmonics({ onda, N }) {
  const { order, b } = SERIES[onda];
  return range(N, (i) => [order(i + 1), b(order(i + 1))]);
}
const sumAt = (terms, u) => terms.reduce((sum, [h, b]) => sum + b * Math.sin(TAU * h * u), 0);
const fourier = {
  id: 'ele-fourier',
  name: 'Soma de Fourier',
  words: 'série harmônicas espectro frequência gibbs onda quadrada síntese sinais',
  icon: 'M2 12h3V5h6v14h6V5h5M3 22h.1M7 22h.1M11 22h.1',
  params: [
    {
      key: 'onda',
      label: 'Onda desejada',
      value: 'quadrada',
      options: [
        ['quadrada', 'Quadrada'],
        ['triangular', 'Triangular'],
        ['serra', 'Dente de serra'],
      ],
    },
    { key: 'N', label: 'Termos somados', min: 1, max: 12, step: 1, value: 4 },
    { key: 'anda', label: 'Onda em movimento', value: true },
  ],
  readings(v) {
    const terms = harmonics(v),
      top = Math.max(...range(2001, (i) => sumAt(terms, i / 2000)));
    const power = terms.reduce((s, [, b]) => s + (b * b) / 2, 0) / SERIES[v.onda].power;
    return [
      ['Maior harmônica', terms.at(-1)[0] + 'ª'],
      ['Última amplitude', num(Math.abs(terms.at(-1)[1])) + ' A'],
      ['Potência da onda captada', num(power * 100) + ' %'],
      ['Sobressinal no salto', v.onda === 'triangular' ? 'não há salto' : num(Math.max(0, (top - 1) / 2) * 100) + ' %'],
    ];
  },
  model: ({ onda }) =>
    ({
      quadrada: 'f = Σ (4A/πn)·sen(nωt), n ímpar.',
      triangular: 'f = Σ ±(8A/π²n²)·sen(nωt), n ímpar.',
      serra: 'f = Σ ±(2A/πn)·sen(nωt), todo n.',
    })[onda] + ' Barras: amplitude de cada harmônica, o espectro. Com mais termos, o sobressinal tende a 9 % do salto.',
  build(k, v) {
    const terms = harmonics(v),
      left = -92,
      width = 150,
      zero = 52,
      scale = 33,
      front = -46;
    // A fundamental fica no fundo: as harmônicas menores, na frente, não a escondem.
    const row = (i) => 78 - i * 8.5;
    const depth = 152;
    k.box(226, depth, 5, palette.dark, { at: [0, front - 12 + depth / 2, 2.5] });
    /** Cordão de raio r ao longo da onda. Só os vértices mudam a cada quadro. */
    const cord = (y, r, f, color) => {
      const nu = 200;
      const shape = (shift) => {
        const z = range(nu + 3, (i) => zero + scale * f((2 * (i - 1)) / nu - shift)),
          dx = width / nu;
        return (a, b) => {
          const i = Math.round(a * nu) + 1,
            slope = (z[i + 1] - z[i - 1]) / (2 * dx),
            long = Math.hypot(1, slope),
            across = r * Math.cos(b * TAU);
          return [left + a * width - (across * slope) / long, y + r * Math.sin(b * TAU), z[i] + across / long];
        };
      };
      const node = k.surface(shape(0), color, { nu, nv: 6 });
      node.move = (shift) => node.place(shape(shift));
      return node;
    };
    const tint = (i) => new k.T.Color().setHSL(0.52 + 0.026 * i, 0.7, 0.45);
    const runs = terms.map(([h, b], i) => cord(row(i), 1.1, (u) => b * Math.sin(TAU * h * u), tint(i)));
    terms.forEach(([, b], i) => {
      const tall = Math.max(0.8, Math.abs(b) * 60);
      k.box(16, 5.5, tall, tint(i), { at: [92, row(i), 5 + tall / 2], round: 0.5 });
      k.line(
        [
          [left, row(i), zero],
          [left + width, row(i), zero],
        ],
        '#9fb0c6',
        { opacity: 0.45 },
      );
    });
    runs.push(cord(front, 1.9, (u) => sumAt(terms, u), palette.orange));
    const ideal = (shift) =>
      range(401, (i) => [left + (i / 400) * width, front, zero + scale * idealWave(v.onda, i / 200 - shift)]);
    const target = k.line(ideal(0), palette.black);
    k.rod([left, front, 5], [left, front, zero + scale * 1.4], 1.2, palette.steel, { look: 'metal' });
    k.label('soma', [left + width / 2, front - 10, 9], { size: 10, color: '#b4530c' });
    k.label('espectro', [92, row(0), 5 + Math.abs(terms[0][1]) * 60 + 14], { size: 10 });
    if (!v.anda) return;
    return (t) => {
      const shift = (t * 0.15) % 1;
      for (const run of runs) run.move(shift);
      target.place(ideal(shift));
    };
  },
};

const GATES = {
  and: ['E (AND)', (a, b) => a && b, 'S = A·B', '7408'],
  or: ['OU (OR)', (a, b) => a || b, 'S = A + B', '7432'],
  not: ['NÃO (NOT)', (a) => !a, 'S = A′', '7404'],
  nand: ['NÃO E (NAND)', (a, b) => !(a && b), 'S = (A·B)′', '7400'],
  nor: ['NÃO OU (NOR)', (a, b) => !(a || b), 'S = (A + B)′', '7402'],
  xor: ['OU exclusivo (XOR)', (a, b) => a !== b, 'S = A ⊕ B', '7486'],
  xnor: ['Coincidência (XNOR)', (a, b) => a === b, 'S = (A ⊕ B)′', '74266'],
};
const porta = {
  id: 'ele-porta',
  name: 'Porta lógica',
  words: 'digital and or not nand nor xor tabela verdade booleana computação',
  icon: 'M6 5h6a7 7 0 0 1 0 14H6zM2 9h4M2 15h4M19 12h3',
  params: [
    { key: 'tipo', label: 'Porta', value: 'and', options: Object.entries(GATES).map(([id, [name]]) => [id, name]) },
    { key: 'auto', label: 'Percorrer a tabela', value: false },
    { key: 'A', label: 'Entrada A', value: true, when: (v) => !v.auto },
    { key: 'B', label: 'Entrada B', value: false, when: (v) => !v.auto && v.tipo !== 'not' },
  ],
  readings(v) {
    const [, f, expression, chip] = GATES[v.tipo];
    return [
      ['Expressão', expression],
      ...(v.auto ? [] : [['Saída', f(v.A, v.B) ? '1 (verdadeiro)' : '0 (falso)']]),
      ['Circuito integrado', chip],
    ];
  },
  model:
    'Porta ideal, sem atraso de propagação. Vermelho aceso: nível 1. Apagado: nível 0. O apóstrofo indica negação.',
  build(k, v) {
    const [, f] = GATES[v.tipo],
      one = v.tipo === 'not',
      family = one ? 'not' : v.tipo.replace(/^n(?=and|or)/, '').replace('xnor', 'xor'),
      bubble = ['not', 'nand', 'nor', 'xnor'].includes(v.tipo);
    const z = 62,
      x0 = -62;
    k.box(250, 46, 5, palette.dark, { at: [0, 4, 2.5] });
    const { T } = k,
      shape = new T.Shape();
    let tip = 34,
      entry = -26;
    if (family === 'and') {
      shape
        .moveTo(-26, -28)
        .lineTo(6, -28)
        .absarc(6, 0, 28, -Math.PI / 2, Math.PI / 2, false)
        .lineTo(-26, 28);
    } else if (family === 'not') {
      shape.moveTo(-24, -28).lineTo(30, 0).lineTo(-24, 28);
      tip = 30;
      entry = -24;
    } else {
      shape.moveTo(-30, -28).quadraticCurveTo(18, -30, 38, 0).quadraticCurveTo(18, 30, -30, 28);
      shape.quadraticCurveTo(-12, 0, -30, -28);
      tip = 37;
      entry = -20;
    }
    const body = new T.ExtrudeGeometry(shape, {
      depth: 14,
      bevelEnabled: true,
      bevelSize: 1.5,
      bevelThickness: 1.5,
      curveSegments: 32,
    }).rotateX(Math.PI / 2);
    k.mesh(body, palette.blue, { at: [x0, 7, z] });
    if (family === 'xor')
      k.tube(
        range(13, (i) => {
          const s = i / 6 - 1;
          return [x0 - 38 + 9 * (1 - s * s), 0, z + 29 * s];
        }),
        2.4,
        palette.blue,
      );
    write(k, one ? '1' : { and: '&', or: '≥1', xor: '=1' }[family], 20, '#ffffff', {
      at: [x0 - (one ? 6 : 0), -8.8, z],
    });
    if (bubble) k.torus(5, 1.8, palette.blue, { axis: 'y', at: [x0 + tip + 7, 0, z] });
    const end = x0 + tip + (bubble ? 13 : 0);
    const lamp = (x, h, r) => {
      k.rod([x, 0, 5], [x, 0, h], 1.6, palette.steel, { look: 'metal' });
      return k.sphere(r, palette.dark, { at: [x, 0, h] });
    };
    const ins = (one ? [0] : [13, -13]).map((dz) => {
      k.rod([x0 - 48, 0, z + dz], [x0 + entry, 0, z + dz], 1.8, palette.steel, { look: 'metal' });
      // A entrada de cima fica recuada para a haste não passar pela de baixo.
      return lamp(x0 - 48 - (dz > 0 ? 8 : 0), z + dz, 7);
    });
    if (!one) k.rod([x0 - 56, 0, z + 13], [x0 - 48, 0, z + 13], 1.8, palette.steel, { look: 'metal' });
    k.rod([end, 0, z], [x0 + 64, 0, z], 1.8, palette.steel, { look: 'metal' });
    const out = lamp(x0 + 70, z, 9);
    const names = one
      ? [k.label('A', [x0 - 48, 0, z + 15], { size: 11 })]
      : [k.label('A', [x0 - 56, 0, z + 28], { size: 11 }), k.label('B', [x0 - 64, 0, z - 17], { size: 11 })];
    names.push(k.label('S', [x0 + 70, 0, z + 18], { size: 11 }));

    const rows = one
      ? [[0], [1]]
      : [
          [0, 0],
          [0, 1],
          [1, 0],
          [1, 1],
        ];
    const value = (row) => +f(...row.map(Boolean));
    const paint = (active) => (ctx, W, H) => {
      const heads = one ? ['A', 'S'] : ['A', 'B', 'S'],
        line = H / (rows.length + 1),
        cell = W / heads.length;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = palette.dark;
      ctx.fillRect(0, 0, W, line);
      ctx.fillStyle = '#ffe9a8';
      ctx.fillRect(0, line * (active + 1), W, line);
      const font = Math.min(line * 0.62, 62);
      ctx.font = `700 ${font}px system-ui, sans-serif`;
      ctx.fillStyle = '#ffffff';
      heads.forEach((h, i) => ctx.fillText(h, cell * (i + 0.5), line / 2));
      rows.forEach((row, r) =>
        [...row, value(row)].forEach((bit, i) => {
          ctx.fillStyle = bit ? PLUS : '#39455c';
          ctx.fillText(bit, cell * (i + 0.5), line * (r + 1.54));
        }),
      );
      ctx.strokeStyle = '#8fa0b8';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(W - cell, line);
      ctx.lineTo(W - cell, H);
      ctx.stroke();
    };
    const tall = one ? 60 : 92,
      cx = 78;
    k.box(86, 4, tall + 6, palette.dark, { at: [cx, 6.8, 18 + tall / 2] });
    for (const s of [-1, 1]) k.rod([cx + s * 30, 6.8, 4], [cx + s * 30, 6.8, 18], 2, palette.steel, { look: 'metal' });
    const table = over(k.panel(80, tall, paint(0), { at: [cx, 4, 18 + tall / 2] }));
    let shown;
    const show = (active) => {
      if (active === shown) return;
      shown = active;
      const row = rows[active];
      [...ins, out].forEach((node, i) => {
        const bit = i < row.length ? row[i] : value(row);
        node.material.color.set(bit ? PLUS : '#4a5870');
        node.material.emissive.set(bit ? PLUS : 0);
      });
      table.redraw(paint(active));
    };
    if (!v.auto) {
      show(one ? +v.A : 2 * v.A + +v.B);
      return;
    }
    show(0);
    return (t) => show(Math.floor(t / 1.6) % rows.length);
  },
};

/* ---------- Cenas ---------- */

const cenaLed = {
  id: 'ele-cena-led',
  name: 'LED com resistor',
  hint: 'O resistor limita a corrente',
  build({ part, pin, step }) {
    // Malha de 300 × 150 com peças na grade de 25. A corrente sai do positivo e segue no sentido anti-horário.
    part('ele-bateria', { x: 0, y: -100, params: { tipo: 'nove', r: 0, R: 600 } });
    const chave = part('ele-fio', { x: -100, y: -100, name: 'Chave', params: { chave: 'aberta', I: 0 } });
    const fios = [
      part('ele-fio', { x: 100, y: -100, params: { I: 0 } }),
      part('ele-fio', { x: 150, y: -25, turn: 90, params: { L: 150, I: 0 } }),
      part('ele-fio', { x: 0, y: 50, turn: 180, params: { I: 0 } }),
      part('ele-fio', { x: -150, y: -25, turn: -90, params: { L: 150, I: 0 } }),
    ];
    const resistor = part('ele-resistor', { x: -100, y: 50, params: { U: 0 } });
    const led = part('ele-led', { x: 100, y: 50, turn: 180, params: { E: 0 } });
    const noResistor = part('ele-multimetro', { x: -100, y: 50, name: 'Tensão no resistor', params: { U: 0 } });
    const noLed = part('ele-multimetro', { x: 100, y: 50, name: 'Tensão no LED', params: { U: 0 } });
    pin('Chave', chave, [0, -9, 2], [-75, 24], '#4053bb', [0]);
    const state = (R, label, I, closed = true) => {
      const [base, escala] = label;
      return [
        [chave, { chave: closed ? 'fechada' : 'aberta', I }],
        ...fios.map((fio) => [fio, { I }]),
        [resistor, { base, escala, U: (I * R) / 1000 }],
        [led, { E: closed ? 9 : 0, R }],
        [noResistor, { U: (I * R) / 1000 }],
        [noLed, { U: closed ? 9 - (I * R) / 1000 : 0 }],
      ];
    };
    const close = { turn: -14, tilt: 58, zoom: 165 };
    step('1. Antes: chave aberta', close, state(470, ['47', '2'], 0, false), {
      focus: [chave, led, noResistor, noLed],
      badge: 'I = 0 mA · U = 0 V',
      note: 'Com a chave aberta, observe os dois multímetros: ambos marcam 0 V e o LED está apagado.',
    });
    step('2. Depois: chave fechada, 470 Ω', close, state(470, ['47', '2'], 15), {
      focus: [chave, resistor, led, noResistor, noLed],
      badge: 'I = 15 mA · UR = 7,05 V',
      note: 'Fechada a chave, as cargas andam, o multímetro do resistor marca 7,05 V e o LED acende.',
    });
    step('3. Ação: trocar por 2 kΩ', close, state(2000, ['20', '3'], 7200 / 2010), {
      focus: [resistor, led, noResistor, noLed],
      badge: 'I = 3,58 mA · UR = 7,16 V · ULED = 1,84 V',
      note: 'Com 2 kΩ, a corrente cai para menos de um quarto: o brilho do LED fica bem mais fraco.',
    });
  },
};
const cenaLampadas = {
  id: 'ele-cena-lampadas',
  name: 'Série ou paralelo',
  hint: 'Mesma bateria, brilhos diferentes',
  build({ part, pin, step }) {
    const a = part('ele-lampadas', { x: -125, params: { modo: 'serie' }, name: 'Em série' }),
      b = part('ele-lampadas', { x: 125, name: 'Em paralelo' });
    pin('Série', a, [0, -66, 4], [0, 45], '#4053bb', [0, 1, 2]);
    pin('Paralelo', b, [0, -66, 4], [0, 45], '#4053bb', [0, 3]);
    const detalhe = { turn: -8, tilt: 58, zoom: 150, pan: [0, -0.1] };
    const camSerie = { turn: -8, tilt: 58, zoom: 200, pan: [0.3, -0.08] };
    const camParalelo = { turn: -8, tilt: 58, zoom: 200, pan: [-0.3, -0.08] };
    step('1. Montagem: série e paralelo', detalhe, [[a, { R2: 10, queimada: false }], [b, { R2: 10, queimada: false }]], {
      badge: 'Mesmas lâmpadas · ligações diferentes',
      focus: [a, b],
      note: 'Compare os dois circuitos: à esquerda as lâmpadas estão em série; à direita, em paralelo.',
    });
    step(
      '2. Antes: lâmpadas em série',
      camSerie,
      [[a, { R2: 10, queimada: false }], [b, { R2: 10, queimada: false }]],
      {
        focus: [a],
        badge: 'Duas lâmpadas no mesmo caminho',
        note: 'Na montagem à esquerda, siga o único caminho: a corrente atravessa as duas lâmpadas em sequência.',
      },
    );
    step(
      '3. Ação: queimar uma lâmpada em série',
      camSerie,
      [[a, { R2: 10, queimada: true }], [b, { R2: 10, queimada: false }]],
      {
        focus: [a],
        badge: 'O caminho em série é interrompido',
        note: 'A lâmpada queimada abre o único caminho; observe que a outra lâmpada em série também apaga.',
      },
    );
    step(
      '4. Depois: lâmpadas em paralelo',
      camParalelo,
      [[a, { R2: 10, queimada: true }], [b, { R2: 10, queimada: true }]],
      {
        focus: [b],
        badge: 'Ramos independentes',
        note: 'À direita, a lâmpada 2 queimada interrompe seu ramo; a lâmpada 1 continua acesa no ramo independente.',
      },
    );
  },
};
const cenaRetificador = {
  id: 'ele-cena-retificador',
  name: 'Da tomada ao contínuo',
  hint: 'Diodos retificam, capacitor alisa',
  build({ part, step }) {
    const a = part('ele-retificador', { size: 100, params: { tipo: 'meia', C: 0 } });
    const detalhe = { turn: -14, tilt: 60, zoom: 145, pan: [0, 0] };
    step('1. Antes: meia onda', detalhe, [], {
      badge: 'Uma alternância aproveitada',
      note: 'No gráfico de saída, acompanhe os pulsos acima do eixo: há um pulso para cada ciclo da entrada.',
    });
    step('2. Ação: ponte de diodos', detalhe, [[a, { tipo: 'ponte', C: 0 }]], {
      badge: 'Duas alternâncias aproveitadas',
      note: 'Com a ponte, os pulsos aparecem duas vezes por ciclo: a alternância negativa também é aproveitada.',
    });
    step('3. Ação: capacitor na saída', detalhe, [[a, { tipo: 'ponte', C: 1000 }]], {
      badge: 'Menor ondulação',
      note: 'O capacitor carrega nos picos e sustenta a saída: no gráfico, a tensão quase não cai entre eles.',
    });
  },
};
const cenaRessonancia = {
  id: 'ele-cena-ressonancia',
  name: 'Ressonância no RLC',
  hint: 'A corrente cresce na ressonância',
  build({ part, step }) {
    const a = part('ele-rlc', { size: 92, params: { f: 150 } });
    const detalhe = { turn: -12, tilt: 64, zoom: 145, pan: [0, 0] };
    step('1. Antes: abaixo da ressonância', detalhe, [], {
      badge: 'f = 150 Hz · f₀ ≈ 318 Hz',
      note: 'Olhe o valor de frequência no gráfico: 150 Hz fica abaixo do pico de ressonância, perto de 318 Hz.',
    });
    step('2. Ação: ajustar para 318 Hz', detalhe, [[a, { f: 318 }]], {
      badge: 'f₀ ≈ 318 Hz · I ≈ 0,50 A',
      note: 'No pico do gráfico, a corrente é máxima; as reatâncias indutiva e capacitiva se compensam.',
    });
    step('3. Ação: subir para 600 Hz', detalhe, [[a, { f: 600 }]], {
      badge: 'f = 600 Hz > f₀',
      note: 'À direita do pico, 600 Hz está acima da ressonância e predomina a reatância indutiva.',
    });
  },
};
const cenaMotor = {
  id: 'ele-cena-motor',
  name: 'Como gira um motor CC',
  hint: 'Força, torque e sentido do giro',
  build({ part, step }) {
    const a = part('ele-motor-cc', { size: 110, params: { I: 1 } });
    const detalhe = { turn: -30, tilt: 64, zoom: 150, pan: [0, 0] };
    step('1. Antes: corrente de 1 A', detalhe, [], {
      badge: 'I = 1 A · F = 0,36 N',
      note: 'Observe as setas de força nos dois lados da bobina: a corrente de 1 A produz torque no eixo.',
    });
    step('2. Ação: corrente de 3 A', detalhe, [[a, { I: 3 }]], {
      badge: 'I = 3 A · F = 1,08 N',
      note: 'As setas de força ficam maiores; a força em cada lado da bobina passa a 1,08 N.',
    });
    step('3. Ação: inverter a corrente', detalhe, [[a, { I: -3 }]], {
      badge: 'I = −3 A · F = 1,08 N',
      note: 'As forças apontam no sentido oposto: o torque e o sentido de rotação se invertem.',
    });
  },
};
const cenaFourier = {
  id: 'ele-cena-fourier',
  name: 'Onda quadrada com senoides',
  hint: 'Cada harmônica melhora a forma',
  build({ part, step }) {
    const a = part('ele-fourier', { size: 105, params: { N: 1 } });
    const detalhe = { turn: -22, tilt: 64, zoom: 150, pan: [0, 0] };
    step('1. Antes: uma harmônica', detalhe, [], {
      badge: '1 harmônica',
      note: 'No gráfico, uma senoide ainda não forma os trechos planos nem as bordas da onda quadrada.',
    });
    step('2. Ação: somar 12 harmônicas', detalhe, [[a, { N: 12 }]], {
      badge: '12 harmônicas',
      note: 'A curva fica mais próxima de uma onda quadrada, com trechos planos e transições mais íngremes.',
    });
    step('3. Ação: mudar para dente de serra', detalhe, [[a, { N: 12, onda: 'serra' }]], {
      badge: '12 harmônicas · dente de serra',
      note: 'Agora a soma forma uma rampa que retorna bruscamente ao início do ciclo.',
    });
  },
};

export default {
  id: 'eletrica',
  name: 'Elétrica',
  icon: 'M13 2L5 13h6l-1 9l9-12h-6z',
  groups: [
    { name: 'Componentes e medidas', parts: [bateria, fio, resistor, reativo, led, transistor, multimetro] },
    { name: 'Circuitos prontos', parts: [lampadas, rc, rlc, retificador, ampop] },
    { name: 'Máquinas elétricas', parts: [motor, girante, trafo] },
    { name: 'Sinais e digital', parts: [osciloscopio, fourier, porta] },
  ],
  scenes: [cenaLed, cenaLampadas, cenaRetificador, cenaRessonancia, cenaMotor, cenaFourier],
};
