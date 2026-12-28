// Esquemático convencional do mesmo circuito da bancada 3D. Puro (sem DOM, sem Three.js): o editor e a CLI
// (`formas3d.mjs esquema`) usam este arquivo.
//
//   peças (buildPiece + type, values, name, defName) ──► montarEsquema() ──► desenharEsquema(modelo, opções) → SVG
//
// Fios, protoboard e junções não são símbolos: só ligam nós. Disposição: fontes à esquerda, sinal para a direita,
// alimentação em cima, terra embaixo. As ligações são traçadas em uma grade de 10 px, com pontos nas junções.
import { connect } from './netlist.js';

const G = 10;
/** Alturas: trilho de alimentação, faixa de cima, linha do sinal, faixa de baixo, trilho do terra. */
const TOP = 20,
  UPPER = 90,
  MID = 200,
  LOWER = 310,
  GROUND = 400;
const NOT_SYMBOLS = new Set(['elx-fio', 'elx-juncao', 'elx-protoboard', 'elx-placa', 'elx-terra']);
const WIRE_OHMS = 0.0101;

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

/** 4700 → "4,7 kΩ". */
function si(x, unit, digits = 3) {
  if (!Number.isFinite(x)) return '—';
  const abs = Math.abs(x);
  if (abs < 1e-12) return `0 ${unit}`;
  const scale = [
    [1e6, 'M'],
    [1e3, 'k'],
    [1, ''],
    [1e-3, 'm'],
    [1e-6, 'µ'],
    [1e-9, 'n'],
    [1e-12, 'p'],
  ].find(([s]) => abs >= s * 0.9995) ?? [1e-12, 'p'];
  return `${Number((x / scale[0]).toPrecision(digits)).toLocaleString('pt-BR')} ${scale[1]}${unit}`;
}

/* ═════════════════ Desenho dos símbolos ═════════════════
 * Dois terminais: desenhados em pé, pinos em (0, −50) "a" e (0, +50) "b". Deitado é o mesmo desenho girado −90°,
 * com "a" à esquerda. `t` são textos, que acompanham o giro sem deitar. */
const path = (d, cls = 'sim') => `<path class="${cls}" d="${d}"/>`;
const circle = (x, y, r, cls = 'sim') => `<circle class="${cls}" cx="${x}" cy="${y}" r="${r}"/>`;
const leads = (h) => path(`M0 -50V${-h}M0 ${h}V50`);
const arrow = (x1, y1, x2, y2) => {
  const a = Math.atan2(y2 - y1, x2 - x1),
    tip = (d) => `${(x2 - 7 * Math.cos(a + d)).toFixed(1)} ${(y2 - 7 * Math.sin(a + d)).toFixed(1)}`;
  return path(`M${x1} ${y1}L${x2} ${y2}M${tip(0.5)}L${x2} ${y2}L${tip(-0.5)}`);
};
const zigzag = () => leads(24) + path('M0 -24L9 -20L-9 -12L9 -4L-9 4L9 12L-9 20L0 24');
const plates = () => leads(6) + path('M-16 -6H16M-16 6H16');
/** Diodo com o ânodo em "a". */
const diode = (bar = 'M-13 10H13') =>
  leads(10) + path('M-13 -10H13L0 10Z') + path(bar) + path('M0 -10V-10', 'sim');
const meter = (letter) => ({ svg: leads(20) + circle(0, 0, 20), t: [[0, 0, letter]] });
const sw = (closed, kind = 'chave') => {
  const ends = circle(0, -18, 3) + circle(0, 18, 3);
  if (kind === 'botao' || kind === 'botao-nf') {
    const x = closed ? 3 : 14;
    return leads(21) + ends + path(`M${x} -22V22M${x} 0H24M24 -8V8`);
  }
  return leads(21) + ends + path(closed ? 'M0 18L3 -17' : 'M0 18L19 -14');
};

const TWO = {
  resistor: () => ({ svg: zigzag() }),
  ldr: () => ({ svg: zigzag() + arrow(-32, -22, -14, -8) + arrow(-32, -6, -14, 8) }),
  ntc: () => ({ svg: zigzag() + path('M-18 20L18 -20M-18 20H-26'), t: [[-22, -16, '−t°']] }),
  decada: () => ({ svg: zigzag() + arrow(-18, 18, 18, -18) }),
  capacitor: () => ({ svg: plates() }),
  eletrolitico: () => ({
    svg: leads(6) + path('M-16 -6H16M-16 12Q0 0 16 12'),
    t: [[-20, -16, '+']],
  }),
  indutor: () => ({ svg: leads(24) + path('M0 -24a8 8 0 0 1 0 16a8 8 0 0 1 0 16a8 8 0 0 1 0 16') }),
  fusivel: () => ({ svg: leads(20) + path('M-9 -20H9V20H-9ZM0 -20V20') }),
  diodo: () => ({ svg: diode() }),
  zener: () => ({ svg: diode('M-19 4L-13 10H13L19 16') }),
  schottky: () => ({ svg: diode('M-13 16V10H13V4H7M-13 16H-7') }),
  led: () => ({ svg: diode() + arrow(14, -6, 28, -20) + arrow(16, 8, 30, -6) }),
  fotodiodo: () => ({ svg: diode() + arrow(30, -20, 16, -6) + arrow(32, -6, 18, 8) }),
  bateria: () => ({
    svg: leads(10) + path('M-18 -10H18M-18 4H18') + path('M-9 -3H9M-9 11H9', 'sim grosso') + path('M0 11V14'),
    t: [[-24, -16, '+']],
  }),
  fonte: () => ({
    svg: leads(22) + circle(0, 0, 22),
    t: [
      [0, -10, '+'],
      [0, 11, '−'],
    ],
  }),
  ac: (wave) => ({
    svg:
      leads(22) +
      circle(0, 0, 22) +
      // A onda fica sempre deitada: a fonte é sempre desenhada em pé.
      path(
        wave === 'square'
          ? 'M-13 0V-8H0V8H13V0'
          : wave === 'triangle'
            ? 'M-13 0L-6 -9L6 9L13 0'
            : 'M-13 0C-8 -14 -4 -12 0 0S8 14 13 0',
      ),
  }),
  chave: (p) => ({ svg: sw(p.closed, p.kind) }),
  lampada: () => ({ svg: leads(18) + circle(0, 0, 18) + path('M-13 -13L13 13M-13 13L13 -13') }),
  motor: () => meter('M'),
  voltimetro: () => meter('V'),
  amperimetro: () => meter('A'),
  medidor: (p) => meter(p.letter),
  buzzer: () => ({ svg: leads(16) + path('M-16 16H16M-16 16V0A16 16 0 0 1 16 0V16Z'), t: [] }),
  falante: () => ({ svg: leads(12) + path('M-8 -12H8V12H-8ZM8 -12L22 -24V24L8 12') }),
};

/* ═════════════════ Peça → unidades do esquema ═════════════════ */
const el = (piece, id) => piece.elements.find((e) => e.id === id) ?? piece.elements[0] ?? {};
const MODEL = {
  'elx-diodo-1n4007': '1N4007',
  'elx-diodo-1n4148': '1N4148',
  'elx-schottky': '1N5819',
  'elx-bc547': 'BC547',
  'elx-bc557': 'BC557',
  'elx-2n2222': '2N2222A',
  'elx-741': 'LM741',
  'elx-lm358': 'LM358',
  'elx-lm393': 'LM393',
  'elx-555': 'NE555',
  'elx-7805': '7805',
  'elx-7812': '7812',
  'elx-lm317': 'LM317',
  'elx-scr': 'TIC106D',
  'elx-triac': 'BTA06',
  'elx-7474': '74HC74',
  'elx-4027': 'CD4027',
  'elx-fototransistor': 'fototransistor',
};

/** Unidade de dois terminais: `a` é o positivo/ânodo, desenhado em cima (ou à esquerda). */
const two = (sym, ref, a, b, value, extra = {}) => ({ shape: 'two', sym, ref, pins: [a, b], value, ...extra });
/** Pino de um símbolo com vários pinos. `side` l|r|u|d; `io` in|out orienta a ordem da esquerda para a direita. */
const pin = (t, x, y, side, label = '', io = '') => ({ t, x, y, side, label, io });

/** Bloco retangular com pinos nomeados. Listas [terminal, nome]. */
function block(ref, value, { left = [], right = [], top = [], bottom = [] }, extra = {}) {
  const rows = Math.max(left.length, right.length, 1),
    cols = Math.max(top.length, bottom.length, 1);
  const chars = Math.max(0, ...[...left, ...right].map(([, n]) => n.length));
  const w = Math.ceil(Math.max(90, cols * 50 + 20, chars * 14 + 50) / 20) * 20,
    h = Math.ceil((rows * 30 + 30) / 20) * 20;
  const along = (i, n, span) => Math.round((-span * (n - 1)) / 2 / G) * G + span * i;
  const pins = [
    ...left.map(([t, n], i) => pin(t, -w / 2 - 20, along(i, left.length, 30), 'l', n, 'in')),
    ...right.map(([t, n], i) => pin(t, w / 2 + 20, along(i, right.length, 30), 'r', n, 'out')),
    ...top.map(([t, n], i) => pin(t, along(i, top.length, 50), -h / 2 - 20, 'u', n)),
    ...bottom.map(([t, n], i) => pin(t, along(i, bottom.length, 50), h / 2 + 20, 'd', n)),
  ];
  const draw = (used) => {
    let svg = `<rect class="corpo" x="${-w / 2}" y="${-h / 2}" width="${w}" height="${h}"/>`;
    const text = [];
    for (const p of used) {
      const inside = { l: [-w / 2, p.y], r: [w / 2, p.y], u: [p.x, -h / 2], d: [p.x, h / 2] }[p.side];
      svg += path(`M${p.x} ${p.y}L${inside[0]} ${inside[1]}`);
      const at = {
        l: [-w / 2 + 6, p.y + 4, 'start'],
        r: [w / 2 - 6, p.y + 4, 'end'],
        u: [p.x, -h / 2 + 14, 'middle'],
        d: [p.x, h / 2 - 6, 'middle'],
      }[p.side];
      text.push(`<text class="pino" x="${at[0]}" y="${at[1]}" text-anchor="${at[2]}">${esc(p.label)}</text>`);
    }
    return svg + text.join('');
  };
  return { shape: 'multi', sym: 'bloco', ref, value, pins, draw, w, h, centerText: true, ...extra };
}

function transistor(ref, value, names, pnp) {
  const { c, b, e } = names,
    top = pnp ? e : c,
    bottom = pnp ? c : e;
  const draw = (used) =>
    circle(4, 0, 24) +
    path('M-10 -15V15', 'sim grosso') +
    path(`M-40 0H-10M-10 -7L20 -22V-40M-10 7L20 22V40`) +
    // A seta do emissor aponta para fora no NPN e para a base no PNP.
    (pnp ? arrow(20, -22, -4, -10) : arrow(-10, 7, 16, 20)) +
    (used.some((p) => p.label === 'B') ? '' : arrow(-36, -22, -18, -8) + arrow(-36, -6, -18, 8));
  return {
    shape: 'multi',
    sym: 'transistor',
    ref,
    value,
    draw,
    w: 60,
    h: 60,
    attach: true,
    pins: [
      pin(b, -40, 0, 'l', 'B', 'in'),
      pin(top, 20, -40, 'u', pnp ? 'E' : 'C', pnp ? '' : 'out'),
      pin(bottom, 20, 40, 'd', pnp ? 'C' : 'E', pnp ? 'out' : ''),
    ].filter((p) => p.t),
  };
}

function mosfet(ref, value, pmos) {
  const draw = () =>
    path('M-40 0H-12M-12 -16V16') +
    path('M-4 -20V-8M-4 -6V6M-4 8V20', 'sim grosso') +
    path(`M-4 -14H20V-40M-4 14H20V40M-4 0H20V${pmos ? -14 : 14}`) +
    (pmos ? arrow(-4, 0, 14, 0) : arrow(14, 0, -3, 0)) +
    circle(4, 0, 27);
  return {
    shape: 'multi',
    sym: 'mosfet',
    ref,
    value,
    draw,
    w: 60,
    h: 60,
    attach: true,
    pins: [
      pin('g', -40, 0, 'l', 'G', 'in'),
      pin(pmos ? 's' : 'd', 20, -40, 'u', pmos ? 'S' : 'D', pmos ? '' : 'out'),
      pin(pmos ? 'd' : 's', 20, 40, 'd', pmos ? 'D' : 'S', pmos ? 'out' : ''),
    ],
  };
}

function opamp(ref, value, { minus, plus, out, vp, vn }) {
  const draw = (used) => {
    const has = (l) => used.some((p) => p.label === l);
    return (
      path('M-30 -40L40 0L-30 40Z', 'corpo') +
      path('M-50 -20H-30M-50 20H-30M40 0H60') +
      path('M-24 -20H-14M-24 20H-14M-19 15V25') +
      (has('V+') ? path('M0 -50V-23') : '') +
      (has('V−') ? path('M0 23V50') : '')
    );
  };
  return {
    shape: 'multi',
    sym: 'ampop',
    ref,
    value,
    draw,
    w: 90,
    h: 80,
    pins: [
      pin(minus, -50, -20, 'l', '−', 'in'),
      pin(plus, -50, 20, 'l', '+', 'in'),
      pin(out, 60, 0, 'r', 'OUT', 'out'),
      pin(vp, 0, -50, 'u', 'V+'),
      pin(vn, 0, 50, 'd', 'V−'),
    ].filter((p) => p.t),
  };
}

function gate(ref, value, fn, inputs, out, power) {
  const negated = ['not', 'nand', 'nor'].includes(fn),
    end = negated ? 38 : 30;
  const body = {
    not: 'M-30 -30L30 0L-30 30Z',
    and: 'M-30 -30H0A30 30 0 0 1 0 30H-30Z',
    or: 'M-30 -30Q0 -30 30 0Q0 30 -30 30Q-14 0 -30 -30Z',
    xor: 'M-30 -30Q0 -30 30 0Q0 30 -30 30Q-14 0 -30 -30ZM-37 -30Q-21 0 -37 30',
  }[{ nand: 'and', nor: 'or' }[fn] || fn];
  const ys = inputs.length === 1 ? [0] : [-20, 20];
  const stub = ['or', 'nor', 'xor'].includes(fn) ? -23 : -30;
  const draw = (used) =>
    path(body, 'corpo') +
    ys.map((y) => path(`M-50 ${y}H${inputs.length === 1 ? -30 : fn === 'xor' ? -30 : stub}`)).join('') +
    (negated ? circle(end - 4, 0, 4) : '') +
    path(`M${negated ? end : 30} 0H50`) +
    (used.some((p) => p.label === 'VCC') ? path('M-10 -50V-30') : '') +
    (used.some((p) => p.label === 'GND') ? path('M-10 50V30') : '');
  return {
    shape: 'multi',
    sym: 'porta',
    ref,
    value,
    draw,
    w: 80,
    h: 60,
    pins: [
      ...inputs.map((t, i) => pin(t, -50, ys[i], 'l', '', 'in')),
      pin(out, 50, 0, 'r', '', 'out'),
      ...(power ? [pin(power[0], -10, -50, 'u', 'VCC'), pin(power[1], -10, 50, 'd', 'GND')] : []),
    ],
  };
}

function potentiometer(value) {
  const draw = () => zigzag() + arrow(-40, 0, -11, 0);
  return {
    shape: 'multi',
    sym: 'potenciometro',
    ref: 'R',
    value,
    draw,
    w: 40,
    h: 80,
    labelSide: true,
    pins: [pin('a', 0, -50, 'u'), pin('w', -40, 0, 'l'), pin('b', 0, 50, 'd')],
  };
}

/** Chave de duas posições (também os contatos do relé). `pos` é o pino em que o comum encosta. */
function changeover(ref, value, com, first, second, pos) {
  const draw = () =>
    circle(-22, 0, 3) +
    circle(20, -20, 3) +
    circle(20, 20, 3) +
    path('M-50 0H-25M23 -20H50M23 20H50') +
    path(`M-19 -1L17 ${pos === first ? -18 : 18}`);
  return {
    shape: 'multi',
    sym: 'spdt',
    ref,
    value,
    draw,
    w: 80,
    h: 50,
    pins: [
      pin(com, -50, 0, 'l', 'C', 'in'),
      pin(first, 50, -20, 'r', '', 'out'),
      pin(second, 50, 20, 'r', '', 'out'),
    ],
  };
}

function transformer(ref, value) {
  const coil = (x, sweep) => `M${x} -30` + `a8 7.5 0 0 ${sweep} 0 15`.repeat(4);
  const draw = () =>
    path(coil(-14, 1) + coil(14, 0) + 'M-3 -30V30M3 -30V30') +
    path('M-50 -40H-14V-30M-14 30V40H-50M50 -40H14V-30M14 30V40H50');
  return {
    shape: 'multi',
    sym: 'transformador',
    ref,
    value,
    draw,
    w: 80,
    h: 100,
    pins: [
      pin('p1', -50, -40, 'l', '', 'in'),
      pin('p2', -50, 40, 'l', '', 'in'),
      pin('s1', 50, -40, 'r', '', 'out'),
      pin('s2', 50, 40, 'r', '', 'out'),
    ],
  };
}

function bridge(ref) {
  // Losango: ~ em cima e embaixo, + à direita, − à esquerda; os quatro diodos apontam para o +.
  const mini = (x, y, a) =>
    `<g transform="translate(${x} ${y}) rotate(${a})">${path('M-7 -5L5 0L-7 5ZM5 -6V6')}</g>`;
  const draw = () =>
    path('M0 -40L40 0L0 40L-40 0Z') +
    mini(20, -20, 45) +
    mini(20, 20, -45) +
    mini(-20, -20, -45) +
    mini(-20, 20, 45) +
    path('M0 -50V-40M0 40V50M40 0H50M-50 0H-40') +
    '<text class="pino" x="0" y="-24" text-anchor="middle">~</text><text class="pino" x="0" y="32" text-anchor="middle">~</text>' +
    '<text class="pino" x="29" y="4" text-anchor="middle">+</text><text class="pino" x="-29" y="4" text-anchor="middle">−</text>';
  return {
    shape: 'multi',
    sym: 'ponte',
    ref,
    value: '',
    draw,
    w: 80,
    h: 80,
    pins: [
      pin('ac1', 0, -50, 'u', '', 'in'),
      pin('ac2', 0, 50, 'd', '', 'in'),
      pin('pos', 50, 0, 'r', '', 'out'),
      pin('neg', -50, 0, 'l'),
    ],
  };
}

const DIP = (names) => names.map((n, i) => [`p${i + 1}`, n]);
const pick = (list, ...ts) => ts.map((t) => list[+t.slice(1) - 1]);
const QUAD = [
  ['1', '2', '3'],
  ['4', '5', '6'],
  ['9', '10', '8'],
  ['12', '13', '11'],
];
const GATES = {
  'elx-7400': ['nand', QUAD],
  'elx-7408': ['and', QUAD],
  'elx-7432': ['or', QUAD],
  'elx-7486': ['xor', QUAD],
  'elx-7402': [
    'nor',
    [
      ['2', '3', '1'],
      ['5', '6', '4'],
      ['8', '9', '10'],
      ['11', '12', '13'],
    ],
  ],
  'elx-7404': [
    'not',
    [
      ['1', '2'],
      ['3', '4'],
      ['5', '6'],
      ['9', '8'],
      ['11', '10'],
      ['13', '12'],
    ],
  ],
};
const COLORS = { red: 'vermelho', green: 'verde', yellow: 'amarelo', blue: 'azul', white: 'branco' };

/** Unidades (símbolos) de uma peça. `used(t)` diz se o terminal está ligado a alguma coisa. */
function unitsOf(piece, used) {
  const v = piece.values ?? {},
    type = piece.type,
    ohms = () => si(el(piece, 'r').R, 'Ω'),
    farads = () => si(el(piece, 'c').C, 'F');
  const block1 = (ref, value, pins, extra) => [block(ref, value, pins, extra)];
  if (GATES[type]) {
    const [fn, pins] = GATES[type];
    const all = pins.map((io, i) => ({ letter: 'ABCDEF'[i], io: io.map((p) => 'p' + p) }));
    const live = all.filter((g) => g.io.some(used));
    return (live.length ? live : all.slice(0, 1)).map((g, i) =>
      gate(
        'U',
        type.replace('elx-74', '74HC'),
        fn,
        g.io.slice(0, -1),
        g.io.at(-1),
        !i && (used('p14') || used('p7')) ? ['p14', 'p7'] : null,
      ),
    ).map((u, i) => Object.assign(u, { part: live[i]?.letter ?? 'A' }));
  }
  switch (type) {
    case 'elx-resistor':
    case 'elx-resistor-potencia':
      return [two('resistor', 'R', 'a', 'b', ohms())];
    case 'elx-decada':
      return [two('decada', 'R', 'a', 'b', ohms())];
    case 'elx-ldr':
      return [two('ldr', 'R', 'a', 'b', `LDR ${ohms()}`)];
    case 'elx-ntc':
      return [two('ntc', 'R', 'a', 'b', `NTC ${ohms()}`)];
    case 'elx-potenciometro':
    case 'elx-trimpot':
      return [potentiometer(`${si(v.R, 'Ω')} · ${v.pos}%`)];
    case 'elx-capacitor-ceramico':
    case 'elx-capacitor-poliester':
      return [two('capacitor', 'C', 'a', 'b', farads())];
    case 'elx-capacitor-eletrolitico':
      return [two('eletrolitico', 'C', 'a', 'b', farads())];
    case 'elx-indutor':
      return [two('indutor', 'L', 'a', 'b', si(el(piece, 'l').L, 'H'), { element: 'l' })];
    case 'elx-transformador':
      return [transformer('T', `${v.ratio}:1`)];
    case 'elx-fusivel':
      return [two('fusivel', 'F', 'a', 'b', `${String(v.corrente).replace('.', ',')} A`)];
    case 'elx-diodo-1n4007':
    case 'elx-diodo-1n4148':
      return [two('diodo', 'D', 'a', 'k', MODEL[type])];
    case 'elx-schottky':
      return [two('schottky', 'D', 'a', 'k', MODEL[type])];
    case 'elx-zener':
      return [two('zener', 'D', 'a', 'k', `${String(v.vz).replace('.', ',')} V`)];
    case 'elx-led':
      return [two('led', 'D', 'a', 'k', `LED ${COLORS[v.cor] ?? ''}`.trim())];
    case 'elx-nivel':
      return [two('led', 'D', 'in', 'gnd', 'LED de nível', { element: 'led' })];
    case 'elx-fotodiodo':
      return [two('fotodiodo', 'D', 'a', 'k', 'BPW34')];
    case 'elx-led-rgb':
      return ['r', 'g', 'b']
        .filter((c) => used(c) || (c === 'r' && !used('g') && !used('b')))
        .map((c) =>
          Object.assign(
            two(
              'led',
              'D',
              v.comum === 'a' ? 'com' : c,
              v.comum === 'a' ? c : 'com',
              { r: 'vermelho', g: 'verde', b: 'azul' }[c],
              { element: c },
            ),
            { part: c.toUpperCase() },
          ),
        );
    case 'elx-barras': {
      const list = Array.from({ length: 10 }, (_, i) => i + 1).filter((i) => used('a' + i));
      return (list.length ? list : [1]).map((i) =>
        Object.assign(two('led', 'D', 'a' + i, v.comum ? 'k' : 'k' + i, 'LED', { element: 'd' + i }), { part: `.${i}` }),
      );
    }
    case 'elx-ponte':
      return [bridge('D')];
    case 'elx-bc547':
    case 'elx-2n2222':
    case 'elx-bc557':
      return [transistor('Q', MODEL[type], { c: 'c', b: 'b', e: 'e' }, type === 'elx-bc557')];
    case 'elx-fototransistor':
      return [transistor('Q', 'foto', { c: 'c', e: 'e' }, false)];
    case 'elx-mosfet-n':
    case 'elx-mosfet-p':
      return [mosfet('Q', String(v.modelo ?? '').toUpperCase(), type === 'elx-mosfet-p')];
    case 'elx-scr':
    case 'elx-triac': {
      const triac = type === 'elx-triac';
      const [a, k] = triac ? ['mt2', 'mt1'] : ['a', 'k'];
      return [
        {
          shape: 'multi',
          sym: triac ? 'triac' : 'scr',
          ref: 'Q',
          value: MODEL[type],
          w: 50,
          h: 80,
          labelSide: true,
          draw: () =>
            path('M0 -50V-12M0 12V50') +
            (triac
              ? path('M-22 -12H22M-22 12H22M-22 -12H2L-10 12ZM-2 12H22L10 -12Z')
              : path('M-13 -12H13L0 12ZM-13 12H13')) +
            path('M-40 30H-16L-5 12'),
          pins: [pin(a, 0, -50, 'u'), pin(k, 0, 50, 'd'), pin('g', -40, 30, 'l', 'G', 'in')],
        },
      ];
    }
    case 'elx-741': {
      const extra = ['p1', 'p5', 'p8'].some(used);
      return extra
        ? block1('U', 'LM741', {
            left: [...pick(DIP(['OFS', 'IN−', 'IN+']), 'p1', 'p2', 'p3'), ['p5', 'OFS']],
            right: [['p6', 'OUT']],
            top: [['p7', 'V+']],
            bottom: [['p4', 'V−']],
          })
        : [opamp('U', 'LM741', { minus: 'p2', plus: 'p3', out: 'p6', vp: 'p7', vn: 'p4' })];
    }
    case 'elx-lm358':
    case 'elx-lm393': {
      const channels = [
        { part: 'A', minus: 'p2', plus: 'p3', out: 'p1' },
        { part: 'B', minus: 'p6', plus: 'p5', out: 'p7' },
      ];
      const live = channels.filter((c) => [c.minus, c.plus, c.out].some(used));
      return (live.length ? live : channels.slice(0, 1)).map((c, i) =>
        Object.assign(opamp('U', MODEL[type], { ...c, vp: i ? '' : 'p8', vn: i ? '' : 'p4' }), { part: c.part }),
      );
    }
    case 'elx-555':
      return block1('U', 'NE555', {
        left: [
          ['p7', 'DIS'],
          ['p6', 'THR'],
          ['p2', 'TRIG'],
          ['p5', 'CTRL'],
        ],
        right: [['p3', 'OUT']],
        top: [
          ['p8', 'VCC'],
          ['p4', 'RST'],
        ],
        bottom: [['p1', 'GND']],
      });
    case 'elx-7805':
    case 'elx-7812':
    case 'elx-lm317':
      return block1('U', MODEL[type], {
        left: [['in', 'IN']],
        right: [['out', 'OUT']],
        bottom: [type === 'elx-lm317' ? ['adj', 'ADJ'] : ['gnd', 'GND']],
      });
    case 'elx-7474': {
      const names = ['1CLR', '1D', '1CLK', '1PRE', '1Q', '1Q̅', 'GND', '2Q̅', '2Q', '2PRE', '2CLK', '2D', '2CLR', 'VCC'];
      const d = DIP(names);
      return block1('U', '74HC74', {
        left: pick(d, 'p2', 'p3', 'p4', 'p1', 'p12', 'p11', 'p10', 'p13'),
        right: pick(d, 'p5', 'p6', 'p9', 'p8'),
        top: [['p14', 'VCC']],
        bottom: [['p7', 'GND']],
      });
    }
    case 'elx-4027': {
      const d = DIP(
        ['Q2', 'Q̅2', 'CK2', 'RST2', 'K2', 'J2', 'SET2', 'VSS', 'SET1', 'J1', 'K1', 'RST1', 'CK1', 'Q̅1', 'Q1', 'VDD'],
      );
      return block1('U', 'CD4027', {
        left: pick(d, 'p10', 'p13', 'p11', 'p9', 'p12', 'p6', 'p3', 'p5', 'p7', 'p4'),
        right: pick(d, 'p15', 'p14', 'p1', 'p2'),
        top: [['p16', 'VDD']],
        bottom: [['p8', 'VSS']],
      });
    }
    case 'elx-contador': {
      const d = DIP(
        ['CLKA', 'ENA', 'Q1A', 'Q2A', 'Q3A', 'Q4A', 'RSTA', 'VSS', 'CLKB', 'ENB', 'Q1B', 'Q2B', 'Q3B', 'Q4B', 'RSTB', 'VDD'],
      );
      return block1('U', `CD${v.tipo}`, {
        left: pick(d, 'p1', 'p2', 'p7', 'p9', 'p10', 'p15'),
        right: pick(d, 'p3', 'p4', 'p5', 'p6', 'p11', 'p12', 'p13', 'p14'),
        top: [['p16', 'VDD']],
        bottom: [['p8', 'VSS']],
      });
    }
    case 'elx-display7':
      return block1('U', 'Display 7 seg.', {
        left: [
          ['a', 'A'],
          ['b', 'B'],
          ['c', 'C'],
          ['d', 'D'],
        ],
        top: [['vcc', 'VCC']],
        bottom: [['gnd', 'GND']],
      });
    case 'elx-arduino': {
      const all = [
        ...Array.from({ length: 6 }, (_, i) => ['a' + i, 'A' + i]),
        ...Array.from({ length: 12 }, (_, i) => ['d' + (i + 2), 'D' + (i + 2)]),
      ];
      const io = all.filter(([t]) => used(t));
      return block1(
        'A',
        'Arduino Uno',
        {
          left: [['vin', 'VIN'], ...io.filter(([t]) => t[0] === 'a')].filter(([t]) => used(t)),
          right: io.filter(([t]) => t[0] === 'd'),
          top: [
            ['5v', '5V'],
            ['3v3', '3V3'],
          ].filter(([t]) => used(t)),
          bottom: [
            ['gnd', 'GND'],
            ['gnd2', 'GND'],
            ['gnd3', 'GND'],
          ].filter(([t]) => used(t)),
        },
        { supply: ['5v', '3v3'] },
      );
    }
    case 'elx-hcsr04':
      return block1('U', 'HC-SR04', {
        left: [['trig', 'TRIG']],
        right: [['echo', 'ECHO']],
        top: [['vcc', 'VCC']],
        bottom: [['gnd', 'GND']],
      });
    case 'elx-lm35':
      return block1('U', 'LM35', { right: [['out', 'OUT']], top: [['vs', 'VS']], bottom: [['gnd', 'GND']] });
    case 'elx-pir':
      return block1('U', 'PIR', { right: [['out', 'OUT']], top: [['vcc', 'VCC']], bottom: [['gnd', 'GND']] });
    case 'elx-sg90':
      return block1('M', 'Servo SG90', {
        left: [['sinal', 'SINAL']],
        top: [['vcc', 'VCC']],
        bottom: [['gnd', 'GND']],
      });
    case 'elx-led-semaforo':
      return block1('U', 'Semáforo', {
        left: [
          ['r', 'R'],
          ['y', 'Y'],
          ['g', 'G'],
        ],
        bottom: [['gnd', 'GND']],
      });
    case 'elx-fonte':
      return [two('fonte', 'V', 'pos', 'neg', v.ligada ? si(v.tensao, 'V') : 'desligada', { source: true, element: 'src' })];
    case 'elx-fonte-dupla':
      return [
        Object.assign(
          two('fonte', 'V', 'pos', 'com', v.ligada ? si(v.tensao, 'V') : 'desligada', { source: true, element: 'vp' }),
          { part: '+' },
        ),
        Object.assign(
          two('fonte', 'V', 'com', 'neg', v.ligada ? si(v.tensao, 'V') : 'desligada', { source: true, element: 'vn' }),
          { part: '−', negative: true },
        ),
      ];
    case 'elx-gerador': {
      const src = el(piece, 'src');
      return [
        two('ac', 'V', 'pos', 'neg', `${si(2 * (src.amp ?? 0), 'Vpp')} ${si(src.freq ?? 0, 'Hz')}`, {
          source: true,
          signal: true,
          wave: src.wave,
          element: 'src',
        }),
      ];
    }
    case 'elx-transformador-tomada':
      return v.central && used('ct')
        ? block1('V', `${v.tensao} V~ 60 Hz`, {
            right: [
              ['pos', '~'],
              ['ct', 'CT'],
              ['neg', '~'],
            ],
          }, { source: true })
        : [two('ac', 'V', 'pos', 'neg', `${v.tensao} V~ 60 Hz`, { source: true, signal: true, wave: 'sine', element: 'src' })];
    case 'elx-pilha':
    case 'elx-pilhas':
    case 'elx-bateria9':
      return [two('bateria', 'V', 'pos', 'neg', si(el(piece, 'src').V, 'V'), { source: true, element: 'src' })];
    case 'elx-clipe-9v':
      return [two('bateria', 'V', 'mais', 'menos', si(v.tensao, 'V'), { source: true, element: 'v' })];
    case 'elx-fonte-mb102': {
      const rails = [
        [1, v.cima],
        [2, v.baixo],
      ].filter(([n]) => used('mais' + n));
      return (rails.length ? rails : [[1, v.cima]]).map(([n, volts]) =>
        Object.assign(
          two('fonte', 'V', 'mais' + n, 'menos' + n, v.ligada && +volts ? `${String(volts).replace('.', ',')} V` : 'desligada', {
            source: true,
            element: 'v' + n,
          }),
          { part: rails.length > 1 ? `.${n}` : '' },
        ),
      );
    }
    case 'elx-osciloscopio':
      return block1(
        'OSC',
        'Osciloscópio',
        {
          left: [
            ['ch1', 'CH1'],
            ['ch2', 'CH2'],
            ['gnd', 'GND'],
          ],
        },
        { instrument: true },
      );
    case 'elx-analisador-logico':
      return block1(
        'LA',
        'Analisador lógico',
        { left: ['d0', 'd1', 'd2', 'd3', 'gnd'].map((t) => [t, t.toUpperCase()]) },
        { instrument: true },
      );
    case 'elx-wattimetro':
      return block1(
        'W',
        'Wattímetro',
        {
          left: [
            ['ip', 'I+'],
            ['vp', 'V+'],
          ],
          right: [
            ['io', 'I−'],
            ['vn', 'V−'],
          ],
        },
        { instrument: true },
      );
    case 'elx-ponta-logica':
      return [two('medidor', 'PL', 'ponta', 'gnd', 'ponta lógica', { letter: 'PL', meter: true, element: 'entrada' })];
    case 'elx-voltimetro':
      return [two('voltimetro', 'VM', 'pos', 'neg', '', { meter: true, element: 'bobina' })];
    case 'elx-amperimetro':
      return [two('amperimetro', 'AM', 'pos', 'neg', '', { meter: true, element: 'bobina' })];
    case 'elx-multimetro': {
      if (used('a10') && used('vma'))
        return block1('MM', 'Multímetro', {
          left: [
            ['a10', '10A'],
            ['vma', 'V/mA'],
          ],
          bottom: [['com', 'COM']],
        });
      const hot = used('a10') || v.modo === 'a' ? 'a10' : 'vma';
      const [sym, mode] = {
        vdc: ['voltimetro', 'V CC'],
        vac: ['voltimetro', 'V CA'],
        ma: ['amperimetro', 'mA'],
        a: ['amperimetro', '10 A'],
        ohm: ['medidor', 'ohmímetro'],
        cont: ['medidor', 'continuidade'],
        diodo: ['medidor', 'teste de diodo'],
      }[v.modo] ?? ['voltimetro', ''];
      return [
        two(hot === 'a10' ? 'amperimetro' : sym, 'MM', hot, 'com', mode, {
          meter: true,
          letter: 'Ω',
          element: hot === 'a10' ? 'shunt10a' : v.modo === 'ma' ? 'fusivel' : v.modo === 'vdc' || v.modo === 'vac' ? 'entrada' : 'teste',
        }),
      ];
    }
    case 'elx-chave':
    case 'elx-chave-faca': {
      const closed = !!(v.ligada ?? v.fechada);
      return [two('chave', 'S', 'a', 'b', closed ? 'fechada' : 'aberta', { closed, element: 'sw' })];
    }
    case 'elx-botao':
    case 'elx-botao-nf': {
      const closed = type === 'elx-botao-nf' ? !v.apertado : !!v.apertado;
      return [
        two('chave', 'S', 'a', 'b', type === 'elx-botao-nf' ? 'botão NF' : 'botão NA', {
          closed,
          kind: type.slice(4),
          element: 'sw',
        }),
      ];
    }
    case 'elx-dip': {
      const n = +v.n || 4;
      const list = Array.from({ length: n }, (_, i) => i + 1).filter((i) => used('a' + i) || used('b' + i));
      return (list.length ? list : [1]).map((i) =>
        Object.assign(
          two('chave', 'S', 'a' + i, 'b' + i, v['s' + i] ? 'fechada' : 'aberta', { closed: !!v['s' + i], element: 's' + i }),
          { part: `.${i}` },
        ),
      );
    }
    case 'elx-spdt':
      return [changeover('S', '', 'c', 's1', 's2', v.posicao === '2' ? 's2' : 's1')];
    case 'elx-rele': {
      const on = !!piece.state && Math.abs(piece.state.i?.sens ?? 1) < 1e-3;
      return [
        two('indutor', 'K', 'bp', 'bn', `bobina ${v.bobina} V`, { element: 'r' }),
        Object.assign(changeover('K', 'contatos', 'com', 'nf', 'na', on ? 'na' : 'nf'), { part: ' ' }),
      ];
    }
    case 'elx-lampada':
      return [two('lampada', 'LP', 'a', 'b', `${si(v.vn, 'V')} ${si(v.pn, 'W')}`)];
    case 'elx-buzzer':
      return [two('buzzer', 'BZ', 'a', 'b', `${v.vn} V`, { element: 'r' })];
    case 'elx-falante':
      return [two('falante', 'LS', 'a', 'b', `${v.z} Ω`, { element: 'r' })];
    case 'elx-motor':
      return [two('motor', 'M', 'a', 'b', 'motor CC', { element: 'r' })];
    case 'elx-ventoinha':
      return [two('motor', 'M', 'a', 'b', 'ventoinha', { element: 'r' })];
    case 'elx-entrada':
      return v.modo === 'clock'
        ? [two('ac', 'V', 'out', 'gnd', `clock ${si(v.freq, 'Hz')}`, { source: true, signal: true, wave: 'square', element: 'gen' })]
        : [changeover('S', v.ligada ? 'entrada = 1' : 'entrada = 0', 'out', 'vcc', 'gnd', v.ligada ? 'vcc' : 'gnd')];
    default: {
      // Peça sem símbolo próprio: bloco com o nome de cada terminal.
      const names = Object.keys(piece.terminals);
      const half = Math.ceil(names.length / 2);
      return block1('U', piece.defName ?? type, {
        left: names.slice(0, half).map((t) => [t, t]),
        right: names.slice(half).map((t) => [t, t]),
      });
    }
  }
}

/* ═════════════════ Nós ═════════════════ */
/** Liga as peças e funde os nós unidos por fio (resistência desprezível). Devolve nó por terminal. */
function netsOf(pieces) {
  const netlist = connect(pieces);
  const parent = new Map();
  const find = (i) => {
    while (parent.has(i)) i = parent.get(i);
    return i;
  };
  const union = (a, b) => {
    a = find(a);
    b = find(b);
    if (a !== b) parent.set(a, b);
  };
  // Fios e ligações internas declaradas por peças com vários pinos iguais (GND do Arduino, negativo da fonte de
  // protoboard). Outras resistências pequenas (shunt de medidor) continuam sendo componentes.
  const wires = new Set(pieces.filter((p) => p.wire).map((p) => p.id));
  for (const e of netlist.elements) {
    const [id, name] = e.key.split(':');
    if (e.type === 'R' && e.R <= WIRE_OHMS && (wires.has(id) || /^(gnd\d|comum)$/.test(name)))
      union(e.nodes[0], e.nodes[1]);
  }
  const net = (id, t) => {
    const n = netlist.nets[`${id}.${t}`];
    return n === undefined ? undefined : find(n);
  };
  // Nós de referência: peça terra e os GND internos dos CIs.
  const grounds = new Set();
  for (const e of netlist.elements) if (e.type === 'GND') grounds.add(find(e.nodes[0]));
  return { net, grounds };
}

/* ═════════════════ Disposição ═════════════════ */
function assemble(pieces) {
  const { net, grounds } = netsOf(pieces);
  const symbols = pieces.filter((p) => !NOT_SYMBOLS.has(p.type) && !p.wire && !p.board);
  // Quantos terminais de peças de verdade há em cada nó.
  const count = new Map();
  for (const p of symbols)
    for (const t of Object.keys(p.terminals)) {
      const n = net(p.id, t);
      if (n !== undefined) count.set(n, (count.get(n) || 0) + 1);
    }
  const terra = new Set();
  for (const p of pieces)
    if (p.type === 'elx-terra') {
      const n = net(p.id, 'a');
      if (n !== undefined) terra.add(n);
    }
  for (const n of terra) grounds.add(n);

  const units = [];
  for (const piece of symbols) {
    const used = (t) => {
      const n = net(piece.id, t);
      return n !== undefined && (count.get(n) > 1 || terra.has(n));
    };
    for (const u of unitsOf(piece, used)) {
      const pins = u.shape === 'two' ? u.pins.map((t) => ({ t })) : u.pins;
      const list = [];
      for (const p of pins) {
        // Terminal solto: nos símbolos de vários pinos o pino some; nos de dois, fica a ponta aberta.
        const linked = used(p.t);
        if (!linked && u.shape === 'multi' && u.sym !== 'potenciometro' && u.sym !== 'spdt') continue;
        list.push({ ...p, net: linked ? net(piece.id, p.t) : `solto:${piece.id}.${p.t}`, open: !linked });
      }
      units.push({ ...u, pins: list, piece, order: units.length });
    }
  }
  if (!units.length) return { units: [], nets: new Map(), rails: new Map() };

  const netPins = new Map(); // nó → [pino]
  for (const u of units)
    for (const p of u.pins) {
      if (!netPins.has(p.net)) netPins.set(p.net, []);
      netPins.get(p.net).push(Object.assign(p, { unit: u }));
    }

  // Ilhas: partes sem ligação elétrica entre si são desenhadas lado a lado.
  const island = new Map();
  let islands = 0;
  for (const start of units) {
    if (island.has(start)) continue;
    const queue = [start];
    island.set(start, islands);
    while (queue.length) {
      const u = queue.pop();
      for (const p of u.pins)
        for (const q of netPins.get(p.net))
          if (!island.has(q.unit)) {
            island.set(q.unit, islands);
            queue.push(q.unit);
          }
    }
    islands += 1;
  }

  // Terra de cada ilha: peça terra ou GND de CI; senão o negativo de uma fonte.
  const rails = new Map(); // nó → 'gnd' | 'vcc' | 'vee'
  for (let i = 0; i < islands; i++) {
    const own = units.filter((u) => island.get(u) === i);
    const nets = new Set(own.flatMap((u) => u.pins.filter((p) => !p.open).map((p) => p.net)));
    let ground = [...nets].filter((n) => grounds.has(n));
    // Sem terra declarado, o negativo contínuo de uma ponte retificadora é a referência.
    if (!ground.length) ground = own.filter((u) => u.sym === 'ponte').flatMap((u) => u.pins.filter((p) => p.t === 'neg' && !p.open).map((p) => p.net));
    if (!ground.length) {
      const dual = own.find((u) => u.source && u.negative);
      const source = own.find((u) => u.source && u.shape === 'two');
      const named = own
        .flatMap((u) => u.pins)
        .find((p) => !p.open && /^(gnd\d?|neg|menos\d?|com)$/.test(p.t));
      const n = dual?.pins[0].net ?? source?.pins[1]?.net ?? named?.net;
      if (n !== undefined && nets.has(n)) ground = [n];
    }
    for (const n of ground) rails.set(n, 'gnd');
  }
  for (const u of units) {
    if (u.source && u.shape === 'two') {
      const [a, b] = u.pins;
      if (u.negative && !b.open && !rails.has(b.net)) rails.set(b.net, 'vee');
      else if (!u.signal && !a.open && !rails.has(a.net) && netPins.get(a.net).length >= 3) rails.set(a.net, 'vcc');
    }
    for (const p of u.pins)
      if (!p.open && !rails.has(p.net) && u.supply?.includes(p.t) && netPins.get(p.net).length >= 3)
        rails.set(p.net, 'vcc');
  }
  // Nó que alimenta o pino de cima de um CI e não sai de uma fonte conhecida (regulador) também é trilho.
  for (const [n, list] of netPins)
    if (!rails.has(n) && list.length >= 4 && list.some((p) => /^V(CC|DD|\+)$/.test(p.label ?? ''))) rails.set(n, 'vcc');

  // Coluna de cada nó de sinal: distância até uma fonte, seguindo da entrada para a saída.
  const rank = new Map();
  const spread = (queue) => {
    for (let h = 0; h < queue.length; h++) {
      const n = queue[h];
      for (const p of netPins.get(n) ?? []) {
        const u = p.unit;
        if (u.instrument || (u.meter && u.pins.every((q) => !rails.has(q.net)))) continue;
        // Pela saída não se volta à entrada.
        if (p.io === 'out') continue;
        for (const q of u.pins) {
          if (q.open || rails.has(q.net) || rank.has(q.net) || q.net === n) continue;
          if (p.io === 'in' && q.io === 'in') continue;
          rank.set(q.net, rank.get(n) + 1);
          queue.push(q.net);
        }
      }
    }
  };
  const starts = [];
  for (const u of units.filter((u) => u.source))
    for (const p of u.pins)
      if (!p.open && !rails.has(p.net) && !rank.has(p.net)) {
        rank.set(p.net, 0);
        starts.push(p.net);
      }
  for (const [n, kind] of rails) if (kind === 'vcc') rank.set(n, 0), starts.push(n);
  spread(starts);
  for (const u of units)
    for (const p of u.pins)
      if (!p.open && !rails.has(p.net) && !rank.has(p.net)) {
        rank.set(p.net, p.io === 'out' ? 1 : 0);
        spread([p.net]);
      }
  return { units, nets: netPins, rails, rank, island, islands };
}

/** Escolhe a posição e a orientação de cada símbolo. */
function place(model) {
  const { units, rails, rank, island, islands } = model;
  const level = (n) => ({ gnd: 2, vee: 3, vcc: 0 })[rails.get(n)] ?? 1;
  const at = (n) => rank.get(n) ?? 0;

  for (const u of units) {
    if (u.shape !== 'two') continue;
    let [a, b] = u.pins;
    const la = a.open ? 1 : level(a.net),
      lb = b.open ? 1 : level(b.net);
    u.flip = false;
    if (u.source) {
      u.place = 'source';
    } else if (la === 1 && lb === 1) {
      u.place = a.open || b.open ? 'loose' : 'series';
      // Da esquerda para a direita segundo a coluna do nó.
      if (at(a.net) > at(b.net)) u.flip = true;
    } else {
      u.flip = la > lb;
      const other = la === 1 ? a : lb === 1 ? b : null;
      u.place = other ? (Math.max(la, lb) > 1 ? 'lower' : 'upper') : 'across';
      u.signal_ = other?.net;
    }
  }
  const series = (u) => u.place === 'series';

  const key = (u) => {
    if (u.source) return -100 + u.order / 100;
    if (u.instrument) return 1000 + u.order / 100;
    const signal = u.pins.filter((p) => !p.open && !rails.has(p.net));
    if (u.shape === 'two') {
      if (series(u)) return (at(u.pins[0].net) + at(u.pins[1].net)) / 2 + 0.05;
      if (u.place === 'across') return -1 + u.order / 100;
      if (u.signal_ === undefined) return 500 + u.order / 100;
      return at(u.signal_) + (u.place === 'upper' ? 0.1 : 0.2) + (u.meter ? 0.3 : 0);
    }
    const inputs = signal.filter((p) => p.io === 'in');
    const list = inputs.length ? inputs : signal;
    return (list.length ? Math.max(...list.map((p) => at(p.net))) : 500) + 0.4;
  };

  let x0 = 60;
  let bottom = GROUND;
  for (let i = 0; i < islands; i++) {
    const own = units
      .filter((u) => island.get(u) === i)
      .map((u) => ({ u, k: key(u) }))
      .sort((a, b) => a.k - b.k || a.u.order - b.u.order)
      .map((e) => e.u);
    const columns = [];
    const pairs = new Map(); // pares de nós já usados por símbolos deitados
    const taken = new Set();

    // Resistores de coletor/emissor ficam na coluna do transistor, alinhados ao pino.
    const attached = new Map();
    for (const u of own.filter((u) => u.attach))
      for (const p of u.pins.filter((p) => p.side === 'u' || p.side === 'd')) {
        const want = p.side === 'u' ? 'upper' : 'lower';
        const mate = own.find((s) => s.shape === 'two' && s.place === want && s.signal_ === p.net && !taken.has(s) && !s.meter);
        if (!mate) continue;
        taken.add(mate);
        if (!attached.has(u)) attached.set(u, []);
        attached.get(u).push({ mate, p });
      }

    for (const u of own) {
      if (taken.has(u)) continue;
      if (u.shape === 'multi') {
        const y = u.source ? MID : MID;
        const items = [{ u, dx: 0, y }];
        let left = u.w / 2 + 30,
          right = u.w / 2 + (u.labelSide ? 100 : 30);
        for (const { mate, p } of attached.get(u) ?? []) {
          items.push({ u: mate, dx: p.x, y: mate.place === 'upper' ? UPPER : LOWER });
          right = Math.max(right, p.x + 100);
        }
        columns.push({ items, left, right, unit: u });
        continue;
      }
      if (series(u)) {
        const pair = u.pins
          .map((p) => p.net)
          .sort()
          .join('|');
        const same = pairs.get(pair);
        if (same) {
          same.column.items.push({ u, dx: 0, y: MID - 90 * same.n });
          same.n += 1;
          continue;
        }
        const column = { items: [{ u, dx: 0, y: MID }], left: 60, right: 60 };
        pairs.set(pair, { column, n: 1 });
        columns.push(column);
        continue;
      }
      const y = u.place === 'upper' ? UPPER : u.place === 'lower' ? LOWER : MID;
      // Um de cima e um de baixo no mesmo nó (divisor, polarização) dividem a coluna.
      if (u.place === 'upper' || u.place === 'lower') {
        const free = columns.find(
          (c) => c.shunt === u.signal_ && !c.items.some((it) => it.u.place === u.place),
        );
        if (free) {
          free.items.push({ u, dx: 0, y });
          continue;
        }
      }
      if (u.source) {
        // Fonte que não alimenta trilho fica embaixo, subindo até a linha do sinal.
        const top = u.pins[0];
        const sy = rails.get(top.net) === 'vcc' ? MID : u.negative ? LOWER : LOWER;
        columns.push({ items: [{ u, dx: 0, y: sy }], left: 70, right: 110 });
        continue;
      }
      columns.push({ items: [{ u, dx: 0, y }], left: 40, right: 110, shunt: u.signal_ });
    }

    // Fonte simétrica: a metade negativa fica embaixo da positiva.
    const positive = columns.find((c) => c.items[0].u.part === '+');
    const negative = columns.find((c) => c.items[0].u.negative);
    if (positive && negative) {
      positive.items[0].y = UPPER + 20;
      positive.items.push({ ...negative.items[0], y: LOWER - 20 });
      columns.splice(columns.indexOf(negative), 1);
    }

    let x = x0;
    for (const column of columns) {
      x += Math.ceil(column.left / G) * G;
      for (const item of column.items) {
        const u = item.u;
        u.x = x + item.dx;
        u.y = item.y;
      }
      x += Math.ceil(column.right / G) * G;
    }
    x0 = x + 60;
  }

  // Posições absolutas dos pinos.
  for (const u of units) {
    if (u.shape === 'two') {
      const horizontal = u.place === 'series';
      u.horizontal = horizontal;
      u.pins.forEach((p, i) => {
        const end = (i === 0) !== u.flip ? -50 : 50;
        p.px = u.x + (horizontal ? end : 0);
        p.py = u.y + (horizontal ? 0 : end);
        p.dir = horizontal ? (end < 0 ? 'l' : 'r') : end < 0 ? 'u' : 'd';
      });
      u.box = horizontal ? [u.x - 40, u.y - 20, u.x + 40, u.y + 20] : [u.x - 20, u.y - 40, u.x + 20, u.y + 40];
      u.label = horizontal ? [u.x - 40, u.y - 50, u.x + 40, u.y - 20] : [u.x + 20, u.y - 20, u.x + 90, u.y + 30];
    } else {
      for (const p of u.pins) {
        p.px = u.x + p.x;
        p.py = u.y + p.y;
        p.dir = p.side;
      }
      u.box = [u.x - u.w / 2, u.y - u.h / 2, u.x + u.w / 2, u.y + u.h / 2];
      if (u.sym === 'bloco') u.label = [u.x - u.w / 2, u.y - u.h / 2 - 34, u.x - 10, u.y - u.h / 2];
      else if (u.sym === 'spdt') u.label = [u.x - 40, u.y - 65, u.x + 40, u.y - 30];
      else if (u.labelSide) u.label = [u.x + 20, u.y - 20, u.x + 90, u.y + 30];
      else u.label = [u.x + 30, u.y - 45, u.x + 90, u.y - 10];
    }
    bottom = Math.max(bottom, u.box[3] + 40);
  }
  model.ground = Math.ceil(bottom / (2 * G)) * 2 * G;
  model.top = Math.floor(Math.min(TOP, ...units.map((u) => u.box[1] - 50)) / G) * G;
  model.width = x0;
}

/* ═════════════════ Roteamento ═════════════════ */
const STEP = [
  [1, 0],
  [0, 1],
  [-1, 0],
  [0, -1],
];
const DIRS = { r: 0, d: 1, l: 2, u: 3 };

function route(model) {
  const { units, nets, rails } = model;
  const minX = 0,
    minY = model.top - 60,
    maxX = model.width + 40,
    maxY = model.ground + 90;
  const W = Math.round((maxX - minX) / G) + 1,
    H = Math.round((maxY - minY) / G) + 1,
    N = W * H;
  const cellOf = (x, y) => Math.round((y - minY) / G) * W + Math.round((x - minX) / G);
  const area = new Int16Array(N); // custo do que ocupa a célula
  const paint = ([x1, y1, x2, y2], cost) => {
    for (let y = Math.ceil(y1 / G) * G; y <= y2; y += G)
      for (let x = Math.ceil(x1 / G) * G; x <= x2; x += G) {
        const c = cellOf(x, y);
        if (c >= 0 && c < N) area[c] = Math.max(area[c], cost);
      }
  };
  for (const u of units) {
    paint(u.label, 14);
    paint(u.box, 600);
  }
  const reserved = new Map(); // célula de pino → nó
  for (const u of units) for (const p of u.pins) reserved.set(cellOf(p.px, p.py), p.net);
  // bit 1: fio horizontal; bit 2: vertical; o dono de cada um.
  const hor = new Array(N),
    ver = new Array(N),
    knot = new Array(N);
  const edges = new Map(); // nó → Set 'a:b'
  const addEdge = (net, a, b) => {
    const [i, j] = a < b ? [a, b] : [b, a];
    edges.get(net).add(`${i}:${j}`);
    const horizontal = j - i === 1;
    (horizontal ? hor : ver)[i] = net;
    (horizontal ? hor : ver)[j] = net;
  };
  /** Marca quinas, pontas e junções do nó, onde outro fio não pode passar. */
  const seal = (net) => {
    const degree = new Map();
    for (const e of edges.get(net)) {
      const [a, b] = e.split(':').map(Number);
      for (const [c, other] of [
        [a, b],
        [b, a],
      ]) {
        if (!degree.has(c)) degree.set(c, []);
        degree.get(c).push(Math.abs(other - c) === 1 ? 'h' : 'v');
      }
    }
    for (const [c, list] of degree) if (list.length !== 2 || list[0] !== list[1]) knot[c] = net;
  };

  function search(net, from, dir, tree) {
    const dist = new Float64Array(N * 4).fill(Infinity),
      prev = new Int32Array(N * 4).fill(-1);
    const heap = [];
    const push = (d, s) => {
      heap.push([d, s]);
      let i = heap.length - 1;
      while (i > 0) {
        const parent = (i - 1) >> 1;
        if (heap[parent][0] <= d) break;
        heap[i] = heap[parent];
        heap[parent] = [d, s];
        i = parent;
      }
    };
    const pop = () => {
      const top = heap[0],
        last = heap.pop();
      if (heap.length) {
        let i = 0;
        for (;;) {
          let child = 2 * i + 1;
          if (child >= heap.length) break;
          if (child + 1 < heap.length && heap[child + 1][0] < heap[child][0]) child += 1;
          if (heap[child][0] >= last[0]) break;
          heap[i] = heap[child];
          i = child;
        }
        heap[i] = last;
      }
      return top;
    };
    dist[from * 4 + dir] = 0;
    push(0, from * 4 + dir);
    while (heap.length) {
      const [d, state] = pop();
      if (d > dist[state]) continue;
      const cell = state >> 2,
        way = state & 3;
      if (tree.has(cell)) {
        const out = [cell];
        for (let s = state; prev[s] >= 0; s = prev[s]) out.push(prev[s] >> 2);
        return out;
      }
      const x = cell % W,
        y = (cell / W) | 0;
      for (let turn = 0; turn < 4; turn++) {
        if (turn === ((way + 2) & 3)) continue;
        const nx = x + STEP[turn][0],
          ny = y + STEP[turn][1];
        if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
        const next = ny * W + nx;
        const horizontal = !(turn & 1);
        let cost = 1 + area[next];
        if (turn !== way) {
          cost += cell === from ? 40 : 6;
          // Não se vira em cima do fio de outro nó.
          if ((hor[cell] !== undefined && hor[cell] !== net) || (ver[cell] !== undefined && ver[cell] !== net))
            cost += 300;
        }
        const same = horizontal ? hor[next] : ver[next],
          cross = horizontal ? ver[next] : hor[next];
        if (same !== undefined && same !== net) cost += 400;
        if (cross !== undefined && cross !== net) cost += knot[next] !== undefined ? 400 : 14;
        if (reserved.has(next) && reserved.get(next) !== net) cost += 500;
        // Fios paralelos colados confundem a leitura.
        for (const side of horizontal ? [-W, W] : [-1, 1]) {
          const near = (horizontal ? hor : ver)[next + side];
          if (near !== undefined && near !== net) cost += 3;
        }
        const s = next * 4 + turn;
        if (d + cost < dist[s]) {
          dist[s] = d + cost;
          prev[s] = state;
          push(d + cost, s);
        }
      }
    }
    return null;
  }

  const order = [...nets]
    .filter(([, pins]) => pins.length > 1 || rails.has(pins[0].net))
    .sort((a, b) => {
      const rail = (n) => (rails.has(n) ? 0 : 1);
      const span = (pins) => {
        const xs = pins.map((p) => p.px),
          ys = pins.map((p) => p.py);
        return Math.max(...xs) - Math.min(...xs) + Math.max(...ys) - Math.min(...ys);
      };
      return rail(a[0]) - rail(b[0]) || span(a[1]) - span(b[1]);
    });

  const railCount = { gnd: 0, vcc: 0, vee: 0 };
  const grounds = [];
  for (const [net, pins] of order) {
    edges.set(net, new Set());
    const tree = new Set();
    const rest = [...pins];
    const kind = rails.get(net);
    let railY = null;
    if (kind) {
      const k = railCount[kind]++;
      railY = kind === 'vcc' ? model.top - 0 - 30 * k : kind === 'gnd' ? model.ground + 30 * k : model.ground + 30 * (k + 1);
      const xs = pins.map((p) => p.px + (p.dir === 'r' ? G : p.dir === 'l' ? -G : 0));
      const from = cellOf(Math.min(...xs), railY),
        to = cellOf(Math.max(...xs), railY);
      for (let c = from; c < to; c++) addEdge(net, c, c + 1);
      for (let c = from; c <= to; c++) tree.add(c);
    } else {
      const first = rest.shift();
      tree.add(cellOf(first.px, first.py));
    }
    while (rest.length) {
      // O pino mais perto do que já está ligado vem primeiro.
      const distance = (p) => {
        let best = Infinity;
        const px = (p.px - minX) / G,
          py = (p.py - minY) / G;
        for (const c of tree) best = Math.min(best, Math.abs((c % W) - px) + Math.abs(((c / W) | 0) - py));
        return best;
      };
      rest.sort((a, b) => distance(a) - distance(b));
      const p = rest.shift();
      const found = search(net, cellOf(p.px, p.py), DIRS[p.dir], tree);
      if (!found) continue;
      for (let i = 1; i < found.length; i++) addEdge(net, found[i - 1], found[i]);
      for (const c of found) tree.add(c);
    }
    seal(net);
    if (kind === 'gnd') {
      // O símbolo de terra pende do ponto mais à esquerda do trilho.
      let left = null;
      for (const c of tree) {
        if (((c / W) | 0) !== Math.round((railY - minY) / G)) continue;
        if (left === null || c < left) left = c;
      }
      const c = left ?? [...tree][0];
      grounds.push({ net, cell: c, x: minX + (c % W) * G, y: minY + ((c / W) | 0) * G });
    }
  }

  const point = (c) => [minX + (c % W) * G, minY + ((c / W) | 0) * G];
  const wires = [];
  const pinCells = new Map();
  for (const u of units)
    for (const p of u.pins) {
      const c = cellOf(p.px, p.py);
      pinCells.set(`${p.net}@${c}`, (pinCells.get(`${p.net}@${c}`) || 0) + 1);
    }
  for (const [net, set] of edges) {
    const degree = new Map();
    const rows = new Map(),
      cols = new Map();
    for (const e of set) {
      const [a, b] = e.split(':').map(Number);
      degree.set(a, (degree.get(a) || 0) + 1);
      degree.set(b, (degree.get(b) || 0) + 1);
      const horizontal = b - a === 1;
      const line = horizontal ? (a / W) | 0 : a % W;
      const map = horizontal ? rows : cols;
      if (!map.has(line)) map.set(line, []);
      map.get(line).push(a);
    }
    const segments = [];
    for (const [map, step] of [
      [rows, 1],
      [cols, W],
    ])
      for (const list of map.values()) {
        list.sort((a, b) => a - b);
        for (let i = 0; i < list.length; ) {
          let j = i;
          while (j + 1 < list.length && list[j + 1] === list[j] + step) j++;
          segments.push([point(list[i]), point(list[j] + step)]);
          i = j + 1;
        }
      }
    const junctions = [];
    for (const [c, n] of degree) {
      const extra = (pinCells.get(`${net}@${c}`) || 0) + (grounds.some((g) => g.net === net && g.cell === c) ? 1 : 0);
      if (n + extra >= 3) junctions.push(point(c));
    }
    wires.push({ net, rail: rails.get(net) ?? null, segments, junctions });
  }
  Object.assign(model, { wires, grounds });
}

/* ═════════════════ Referências e valores ═════════════════ */
/** "Rc 4,7 kΩ" → "Rc"; o valor já aparece no símbolo. */
const shortName = (name) => name.replace(/\s+\d+([.,]\d+)?\s*[pnµumkM]?[ΩFHVAW]?$/u, '').trim();

function references(units) {
  const byPiece = new Map();
  for (const u of [...units].sort((a, b) => a.x - b.x || a.y - b.y)) {
    if (!byPiece.has(u.piece.id)) byPiece.set(u.piece.id, []);
    byPiece.get(u.piece.id).push(u);
  }
  const custom = new Map(),
    taken = new Set();
  for (const [id, list] of byPiece) {
    const { name = '', defName = '' } = list[0].piece;
    if (!name || name === defName) continue;
    const short = shortName(name);
    if (/^[A-Z][A-Za-z]?\d{0,2}$/.test(short) && !taken.has(short)) {
      custom.set(id, { ref: short });
      taken.add(short);
    } else if (!name.startsWith(defName)) custom.set(id, { note: name.length > 24 ? name.slice(0, 23) + '…' : name });
  }
  const next = {};
  for (const [id, list] of byPiece) {
    let ref = custom.get(id)?.ref;
    if (!ref) {
      const prefix = list[0].ref;
      do ref = prefix + (next[prefix] = (next[prefix] || 0) + 1);
      while (taken.has(ref));
    }
    list.forEach((u, i) => {
      u.name = ref + (list.length > 1 || u.part?.startsWith('.') ? (u.part ?? '').trim() : '');
      u.note = i ? '' : (custom.get(id)?.note ?? '');
    });
  }
}

/** Monta o esquema: símbolos posicionados e fios traçados. */
function montarEsquema(pieces) {
  const model = assemble(pieces);
  if (!model.units.length) return { ...model, wires: [], grounds: [], bounds: [0, 0, 320, 120] };
  place(model);
  route(model);
  references(model.units);
  const xs = [],
    ys = [];
  for (const u of model.units) {
    xs.push(u.box[0], u.box[2], u.label[0], u.label[2] + 20);
    ys.push(u.box[1], u.box[3] + 30, u.label[1] - 10, u.label[3]);
    for (const p of u.pins) xs.push(p.px), ys.push(p.py);
    // Folga para textos, que só existem no desenho (valores ao vivo, nomes longos).
    if (u.shape === 'two' && u.horizontal) xs.push(u.x - 90, u.x + 90);
    else if (u.shape === 'two' || u.labelSide) xs.push(u.x + 165);
    else xs.push(u.box[0] - 55, u.box[2] + 90);
  }
  for (const w of model.wires) for (const s of w.segments) for (const [x, y] of s) xs.push(x), ys.push(y);
  for (const g of model.grounds) xs.push(g.x - 14, g.x + 14), ys.push(g.y + 34);
  const x = Math.min(...xs) - 20,
    y = Math.min(...ys) - 20;
  model.bounds = [x, y, Math.max(320, Math.max(...xs) - x + 20), Math.max(120, Math.max(...ys) - y + 20)];
  return model;
}

/* ═════════════════ SVG ═════════════════ */
const THEMES = {
  claro: { fundo: '#ffffff', tinta: '#161b26', fio: '#161b26', suave: '#4d586e', valor: '#2b3a8f', vivo: '#0b6b3c', erro: '#b4232f' },
  escuro: { fundo: '#12151d', tinta: '#eef1f8', fio: '#dfe5f2', suave: '#a9b4ca', valor: '#aebcff', vivo: '#6fe3a4', erro: '#ff8b93' },
};

const styleOf = (theme) => {
  const t = THEMES[theme],
    s = `.esquema-${theme}`;
  return `${s} .fundo{fill:${t.fundo}}${s} .sim,${s} .fio,${s} .corpo,${s} rect.corpo{fill:none;stroke:${t.tinta};stroke-width:2;stroke-linecap:round;stroke-linejoin:round}${s} .fio{stroke:${t.fio}}${s} .grosso{stroke-width:4}${s} .no{fill:${t.fio}}${s} .aberto{fill:${t.fundo};stroke:${t.tinta};stroke-width:2}${s} text{font-family:system-ui,-apple-system,"Segoe UI",sans-serif;fill:${t.tinta};paint-order:stroke;stroke:${t.fundo};stroke-width:4px;stroke-linejoin:round}${s} .ref{font-size:14px;font-weight:700}${s} .valor{font-size:13px;fill:${t.valor}}${s} .nota{font-size:11px;fill:${t.suave}}${s} .pino{font-size:11px;fill:${t.suave}}${s} .marca{font-size:15px;font-weight:700}${s} .vivo{font-size:12px;font-weight:600;fill:${t.vivo}}${s} .erro{font-size:12px;font-weight:700;fill:${t.erro}}`;
};

const text = (cls, x, y, value, anchor = 'start') =>
  value ? `<text class="${cls}" x="${x}" y="${y}" text-anchor="${anchor}">${esc(value)}</text>` : '';

/** Linhas de leitura ao vivo de um símbolo. */
function readingsOf(u, state) {
  if (!state) return [];
  if (state.burnt) return [['erro', 'queimado']];
  const volt = (p) => state.v?.[p.t];
  if (u.shape === 'two') {
    const [a, b] = u.pins;
    const element = u.element ?? u.piece.elements[0]?.id;
    const i = state.i?.[element];
    const va = volt(a),
      vb = volt(b);
    const V = va === undefined || vb === undefined ? '' : si(va - vb, 'V');
    const I = i === undefined ? '' : si(Math.abs(i), 'A');
    if (u.sym === 'voltimetro') return V ? [['vivo', V]] : [];
    if (u.sym === 'amperimetro') return I ? [['vivo', I]] : [];
    return [['vivo', [V, I].filter(Boolean).join(' · ')]];
  }
  if (u.sym === 'transistor' || u.sym === 'mosfet') {
    const top = u.pins.find((p) => p.side === 'u'),
      low = u.pins.find((p) => p.side === 'd');
    const i = state.i?.[u.sym === 'mosfet' ? 'rd' : u.pins.some((p) => p.label === 'B') ? 'rc' : 'q'];
    if (!top || !low) return [];
    return [['vivo', `${si(Math.abs(volt(top) - volt(low)), 'V')}${i === undefined ? '' : ' · ' + si(Math.abs(i), 'A')}`]];
  }
  return [];
}

/**
 * SVG do esquema. `tema`: 'claro' | 'escuro'. `valores`: (id da peça) => estado da simulação ({ v, i, burnt }),
 * para escrever tensões e correntes.
 */
function desenharEsquema(model, { tema = 'claro', valores = null, titulo = 'Diagrama do circuito' } = {}) {
  const theme = THEMES[tema] ? tema : 'claro';
  const [x, y, w, h] = model.bounds;
  let out = '';
  for (const wire of model.wires) {
    out += path(wire.segments.map(([[a, b], [c, d]]) => `M${a} ${b}L${c} ${d}`).join(''), 'fio');
    for (const [cx, cy] of wire.junctions) out += `<circle class="no" cx="${cx}" cy="${cy}" r="4.5"/>`;
  }
  for (const g of model.grounds)
    out += path(`M${g.x} ${g.y}v10M${g.x - 13} ${g.y + 10}h26M${g.x - 8} ${g.y + 16}h16M${g.x - 3} ${g.y + 22}h6`);
  for (const u of model.units) {
    const state = valores?.(u.piece.id);
    const live = state ? readingsOf(u, state).filter(([, v]) => v) : [];
    out += `<g data-peca="${esc(u.piece.id)}" data-simbolo="${u.sym}">`;
    if (u.shape === 'two') {
      const drawn = TWO[u.sym](u.sym === 'ac' ? u.wave : u);
      const turn = [u.horizontal ? 'rotate(-90)' : '', u.flip ? 'scale(1 -1)' : ''].join(' ').trim();
      // A onda da fonte CA não gira junto.
      out += `<g transform="translate(${u.x} ${u.y}) ${u.sym === 'ac' ? '' : turn}">${drawn.svg}</g>`;
      for (const [tx, ty, value] of drawn.t ?? []) {
        let px = tx,
          py = u.flip ? -ty : ty;
        if (u.horizontal) [px, py] = [py, -px];
        out += text('marca', u.x + px, u.y + py + 5, value, 'middle');
      }
      if (u.horizontal) {
        out += text('ref', u.x, u.y - (u.value ? 40 : 28), u.name, 'middle');
        out += text('valor', u.x, u.y - 25, u.value, 'middle');
        let line = u.y + 40;
        if (u.note) out += text('nota', u.x, line, u.note, 'middle'), (line += 15);
        for (const [cls, value] of live) out += text(cls, u.x, line, value, 'middle'), (line += 15);
      } else {
        let line = u.y - 8;
        for (const [cls, value] of [['ref', u.name], ['valor', u.value], ['nota', u.note], ...live])
          if (value) out += text(cls, u.x + 28, line, value), (line += 16);
      }
    } else {
      out += `<g transform="translate(${u.x} ${u.y})">${u.draw(u.pins.filter((p) => !p.open))}</g>`;
      if (u.sym === 'bloco') {
        out += text('ref', u.x - u.w / 2, u.y - u.h / 2 - 22, u.name);
        out += text('valor', u.x - u.w / 2, u.y - u.h / 2 - 7, u.value);
        out += text('nota', u.x - u.w / 2, u.y + u.h / 2 + 16, u.note);
        if (state?.v)
          for (const p of u.pins) {
            if (p.open || state.v[p.t] === undefined) continue;
            const dx = p.dir === 'l' ? -4 : p.dir === 'r' ? 4 : 5;
            out += text('vivo', p.px + dx, p.py - 5, si(state.v[p.t], 'V'), p.dir === 'l' ? 'end' : 'start');
          }
        if (state?.burnt) out += text('erro', u.x, u.y + 4, 'queimado', 'middle');
      } else if (u.sym === 'spdt') {
        let line = u.y - 33 - (u.value ? 15 : 0) - (u.note ? 15 : 0);
        for (const [cls, value] of [['ref', u.name], ['valor', u.value], ['nota', u.note]])
          if (value) out += text(cls, u.x, line, value, 'middle'), (line += 15);
      } else {
        const lx = u.labelSide ? u.x + 28 : u.x + 34;
        let line = u.labelSide ? u.y - 8 : u.y - 34;
        for (const [cls, value] of [['ref', u.name], ['valor', u.value], ['nota', u.note], ...live])
          if (value) out += text(cls, lx, line, value), (line += 16);
      }
    }
    for (const p of u.pins)
      if (p.open && u.shape === 'two') out += `<circle class="aberto" cx="${p.px}" cy="${p.py}" r="4"/>`;
    out += '</g>';
  }
  if (!model.units.length) out += text('nota', 160, 62, 'Nenhum componente para desenhar', 'middle');
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" class="esquema-svg esquema-${theme}" viewBox="${x} ${y} ${w} ${h}" width="${w}" height="${h}" role="img" aria-label="${esc(titulo)}">` +
    `<title>${esc(titulo)}</title><style>${styleOf(theme)}</style>` +
    `<rect class="fundo" x="${x}" y="${y}" width="${w}" height="${h}"/>${out}</svg>`
  );
}

export { desenharEsquema, montarEsquema };
