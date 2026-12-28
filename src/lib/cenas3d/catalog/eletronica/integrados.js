// Peças de eletrônica (integrados e lógica). Contrato em ../../circuits/CONTRATO.md.
//
// O solver não tem pinos de alimentação em OPAMP/GATE/FF/COUNTER (saídas ideais referidas ao terra).
// Aqui cada chip os monta com elementos do contrato:
// - amp-op: estágio ideal de ±60 V, grampeado em µA por diodos ligados aos próprios pinos V+ e V−, seguido
//   de um seguidor com resistor de saída; a chave `sup` solta a saída sem alimentação.
// - LM317: o mesmo grampo limita o comum do regulador, o que reproduz a queda mínima sem instabilidade.
// - digitais: a saída passa por uma chave acionada pela corrente do resistor entre VCC e GND. A lógica segue essa
//   alimentação (`supply: 'sup'`): o GND do chip é um pino comum, sem terra implícito.
// - flip-flops com preset/clear: portas NAND cruzadas (o circuito interno clássico do 7474).
import * as L from '../../circuits/look.js';

/* ================= Comum ================= */

const R = (id, a, b, ohms) => ({ id, type: 'R', nodes: [a, b], R: ohms });
const V = (id, plus, minus, volts) => ({ id, type: 'V', nodes: [plus, minus], V: volts });
const clamp = (id, a, k) => ({ id, type: 'D', nodes: [a, k], Is: 1e-12, n: 0.5 });
const gate = (id, fn, inputs, out) => ({ id, type: 'GATE', fn, nodes: [...inputs, out], supply: 'sup' });
/** Chave fechada só quando o resistor `sup` (entre os pinos de alimentação) conduz o bastante. */
const powered = (id, a, b, ohms, volts = 3) => ({
  id,
  type: 'SW',
  nodes: [a, b],
  controlledBy: 'sup',
  pickup: volts / ohms,
  drop: (volts - 0.4) / ohms,
});

/** Tensão do terminal em relação ao pino de referência do chip. */
const rel = (s, pin, ref) => s.v[pin] - s.v[ref];
const volts = (k, x) => `${k(Math.abs(x) < 5e-4 ? 0 : x)} V`;
const amps = (x) => L.si(Math.abs(x) < 1e-7 ? 0 : x, 'A');
const br = (x, digits = 3) => Number(x.toPrecision(digits)).toLocaleString('pt-BR');
const U = (x) => volts(br, x);
const logic = (u, vcc = 5) => (u > 0.7 * vcc ? '1' : u < 0.3 * vcc ? '0' : '?');
/** Máximo absoluto da família 74HC. */
const VCC_HC = 7;
const supplyHC = (vcc, gnd) => ({ ...R('sup', vcc, gnd, 1500), vmax: VCC_HC });
/** Aviso de alimentação acima do que o 74HC aguenta. */
const overvoltage = (s, vcc, gnd) =>
  s.burnt?.sup
    ? [['Situação', `Queimado: VCC acima de ${VCC_HC} V`]]
    : rel(s, vcc, gnd) > VCC_HC
      ? [['Situação', `VCC acima de ${VCC_HC} V: vai queimar`]]
      : [];
/** Chip 74HC que escurece e solta fumaça quando queima. */
function chipHC(k, names, label) {
  chip(k, names, label);
  const fx = L.burnEffect(k, k.root, { at: [0, 0, 24], radius: 22 });
  k.onCircuit((s) => fx.set(!!s.burnt?.sup));
  return (t) => fx.tick(t);
}
const OFF = [['Situação', 'sem circuito']];

/** Chip DIP com o nome de cada pino impresso na bancada. `names` segue a numeração real (pino 1 primeiro). */
function chip(k, names, label) {
  // O traço de negação some em letra pequena: na bancada vira "/" na frente.
  const printed = names.map((n) => (n.includes('\u0305') ? '/' + n.replaceAll('\u0305', '') : n));
  L.dip(k, { pins: names.length, label: [label, 'NW 2652'], names: printed });
}

/** `circuit` de um DIP: terminais p1…pN na posição real de cada pino. */
const dipCircuit = (pins, elements) => ({
  terminals: Object.fromEntries(L.dipPins(pins).map((p, i) => [`p${i + 1}`, p])),
  elements,
});

const ICONS = {
  amp: 'M6 4v16l14-8zM2 8h4M2 16h4M20 12h2M9 9h3M10.5 7.5v3M9 15h3',
  dip: 'M7 4h10v16H7zM3 7h4M3 12h4M3 17h4M17 7h4M17 12h4M17 17h4M10 4a2 2 0 0 0 4 0',
  reg: 'M7 3h10v12H7zM9 15v6M12 15v6M15 15v6M12 6h.01',
  gate: 'M5 5h7a7 7 0 0 1 0 14H5zM2 9h3M2 15h3M19 12h3',
  ff: 'M7 4h10v16H7zM3 8h4M3 16h4M17 8h4M17 16h4M7 14l3 2-3 2',
  seg: 'M8 4h8M8 12h8M8 20h8M7 5v6M17 5v6M7 13v6M17 13v6',
  sw: 'M4 18h16v3H4zM10 18l5-12M15 4a2 2 0 1 0 .01 0',
  led: 'M7 15V9a5 5 0 0 1 10 0v6zM5 15h14M9 15v6M15 15v6',
};

/* ================= Amplificadores operacionais ================= */

/** Queda dos diodos de grampo com as poucas dezenas de µA que passam por eles. */
const DROP = 0.22;
/** Amplificador ideal com saída limitada pelos diodos: o nó `c` segue o ganho dentro do que os grampos deixam. */
const limited = (x, plus, minus) => [
  { id: `amp${x}`, type: 'OPAMP', nodes: [plus, minus, `d${x}`], gain: 1e5, vmin: -60, vmax: 60, rout: 1 },
  R(`rc${x}`, `d${x}`, `c${x}`, 1e6),
];
const follower = (id, from, to) => ({
  id,
  type: 'OPAMP',
  nodes: [from, to, to],
  gain: 1e5,
  vmin: -1e6,
  vmax: 1e6,
  rout: 1,
});

/** Um canal: entradas e saída são nomes de terminais; `low` é a folga da saída acima de V−. */
const opampChannel = (ch, plus, minus, out, vcc, vee, low, ohms) => [
  ...limited(ch, plus, minus),
  // O − de cada fonte é o próprio pino: num circuito sem terra, V− vira a referência.
  V(`vl${ch}`, `l${ch}`, vee, low + DROP),
  V(`vh${ch}`, `h${ch}`, vcc, -(1.5 + DROP)),
  clamp(`dh${ch}`, `c${ch}`, `h${ch}`),
  clamp(`dl${ch}`, `l${ch}`, `c${ch}`),
  follower(`buf${ch}`, `c${ch}`, `f${ch}`),
  R(`rs${ch}`, `f${ch}`, `m${ch}`, 300),
  powered(`sw${ch}`, `m${ch}`, out, ohms, 4),
];

/** Sem alimentação a saída fica solta: não há tensão a mostrar. */
const opampOut = (s, out, vcc, vee) => (rel(s, vcc, vee) < 4 ? '—' : U(s.v[out]));

function opampState(s, plus, minus, vcc, vee) {
  const supply = rel(s, vcc, vee),
    diff = rel(s, plus, minus);
  if (supply < -0.5) return 'alimentação invertida';
  if (supply < 4) return 'sem alimentação';
  if (Math.abs(diff) < 0.02) return 'região linear';
  return diff > 0 ? 'saturado em +' : 'saturado em −';
}

const amp741 = {
  id: 'elx-741',
  name: 'Amp-op 741',
  words: 'amplificador operacional lm741 ua741 inversor somador',
  icon: ICONS.amp,
  size: 80,
  params: [],
  circuit: () =>
    dipCircuit(8, [R('sup', 'p7', 'p4', 18000), ...opampChannel(1, 'p3', 'p2', 'p6', 'p7', 'p4', 1.5, 18000)]),
  readings: (v, s) =>
    s
      ? [
          ['Alimentação V+ − V−', U(rel(s, 'p7', 'p4'))],
          ['Diferença IN+ − IN−', U(rel(s, 'p3', 'p2'))],
          ['Saída (pino 6)', opampOut(s, 'p6', 'p7', 'p4')],
          ['Situação', opampState(s, 'p3', 'p2', 'p7', 'p4')],
        ]
      : OFF,
  model:
    'Ganho de 100 000; a saída para a 1,5 V de cada alimentação, com 300 Ω em série. A corrente da carga não passa pelos pinos de alimentação; sem taxa de subida, limite de frequência nem offset.',
  build: (k) => chip(k, ['OFS', 'IN−', 'IN+', 'V−', 'OFS', 'OUT', 'V+', 'NC'], 'LM741CN'),
};

const amp358 = {
  id: 'elx-lm358',
  name: 'Amp-op LM358',
  words: 'amplificador operacional duplo fonte simples',
  icon: ICONS.amp,
  size: 80,
  params: [],
  circuit: () =>
    dipCircuit(8, [
      R('sup', 'p8', 'p4', 10000),
      ...opampChannel(1, 'p3', 'p2', 'p1', 'p8', 'p4', 0.02, 10000),
      ...opampChannel(2, 'p5', 'p6', 'p7', 'p8', 'p4', 0.02, 10000),
    ]),
  readings: (v, s) =>
    s
      ? [
          ['Alimentação V+ − V−', U(rel(s, 'p8', 'p4'))],
          ['Saída A (pino 1)', opampOut(s, 'p1', 'p8', 'p4')],
          ['Canal A', opampState(s, 'p3', 'p2', 'p8', 'p4')],
          ['Saída B (pino 7)', opampOut(s, 'p7', 'p8', 'p4')],
          ['Canal B', opampState(s, 'p5', 'p6', 'p8', 'p4')],
        ]
      : OFF,
  model:
    'Dois amp-ops de ganho 100 000; a saída vai de quase V− até V+ − 1,5 V (serve em fonte simples), com 300 Ω em série. A corrente da carga não passa pelos pinos de alimentação; sem taxa de subida nem offset.',
  build: (k) => chip(k, ['OUT A', 'IN− A', 'IN+ A', 'V−', 'IN+ B', 'IN− B', 'OUT B', 'V+'], 'LM358P'),
};

/* ================= Comparador LM393 (coletor aberto) ================= */

const comparatorChannel = (ch, plus, minus, out) => [
  // Invertido: IN− > IN+ liga o transistor de saída.
  ...limited(ch, minus, plus),
  V(`vg${ch}`, `h${ch}`, 'p4', 4),
  clamp(`dh${ch}`, `c${ch}`, `h${ch}`),
  clamp(`dv${ch}`, `c${ch}`, 'p8'),
  clamp(`dl${ch}`, 'p4', `c${ch}`),
  { id: `q${ch}`, type: 'M', kind: 'nmos', nodes: [out, `c${ch}`, 'p4'], vth: 1.5, k: 0.03, body: false },
];

const comparatorText = (s, plus, minus, out) =>
  rel(s, 'p8', 'p4') < 2
    ? 'sem alimentação'
    : `${rel(s, plus, minus) > 0 ? 'aberta' : 'em nível baixo'} · ${U(rel(s, out, 'p4'))}`;

const lm393 = {
  id: 'elx-lm393',
  name: 'Comparador LM393',
  words: 'comparador de tensão coletor aberto histerese',
  icon: ICONS.amp,
  size: 80,
  params: [],
  circuit: () =>
    dipCircuit(8, [
      R('sup', 'p8', 'p4', 15000),
      ...comparatorChannel(1, 'p3', 'p2', 'p1'),
      ...comparatorChannel(2, 'p5', 'p6', 'p7'),
    ]),
  readings: (v, s) =>
    s
      ? [
          ['Alimentação', U(rel(s, 'p8', 'p4'))],
          ['A: IN+ − IN−', U(rel(s, 'p3', 'p2'))],
          ['Saída A (pino 1)', comparatorText(s, 'p3', 'p2', 'p1')],
          ['B: IN+ − IN−', U(rel(s, 'p5', 'p6'))],
          ['Saída B (pino 7)', comparatorText(s, 'p5', 'p6', 'p7')],
        ]
      : OFF,
  model:
    'Saída em coletor aberto: com IN+ < IN− puxa para o pino 4; caso contrário fica solta e precisa de um resistor de pull-up. Sem tensão de offset nem atraso.',
  build: (k) => chip(k, ['OUT A', 'IN− A', 'IN+ A', 'GND', 'IN+ B', 'IN− B', 'OUT B', 'VCC'], 'LM393N'),
};

/* ================= NE555 ================= */

const ne555 = {
  id: 'elx-555',
  name: 'NE555',
  words: 'temporizador astável monoestável pisca oscilador timer',
  icon: ICONS.dip,
  size: 80,
  params: [],
  circuit: () =>
    dipCircuit(8, [{ id: 'u', type: 'TIMER555', nodes: ['p1', 'p2', 'p3', 'p4', 'p5', 'p6', 'p7', 'p8'] }]),
  readings: (v, s) =>
    s
      ? [
          ['VCC', U(rel(s, 'p8', 'p1'))],
          ['Saída (pino 3)', U(rel(s, 'p3', 'p1'))],
          ['Disparo (pino 2)', U(rel(s, 'p2', 'p1'))],
          ['Limiar (pino 6)', U(rel(s, 'p6', 'p1'))],
          ['Controle (pino 5)', U(rel(s, 'p5', 'p1'))],
        ]
      : OFF,
  model:
    'Comparadores em 1/3 e 2/3 de VCC (divisor interno de 5 kΩ), latch, reset e descarga. No astável, f ≈ 1,44 / ((RA + 2RB)·C).',
  build: (k) => chip(k, ['GND', 'TRIG', 'OUT', 'RST', 'CTRL', 'THR', 'DIS', 'VCC'], 'NE555P'),
};

/* ================= Reguladores ================= */

function regulator({ id, name, words, part, names, roles, elements, readings, model }) {
  const terminals = {
    [roles[0]]: [-25, 0, 4],
    [roles[1]]: [0, 0, 4],
    [roles[2]]: [25, 0, 4],
  };
  return {
    id,
    name,
    words,
    icon: ICONS.reg,
    size: 80,
    params: [{ key: 'dissipador', label: 'Dissipador', value: true }],
    circuit: () => ({ terminals, elements }),
    readings: (v, s) => (s ? readings(s, v) : OFF),
    model,
    build(k, v) {
      L.to220(k, { label: [part, 'NW 2652'], heatsink: v.dissipador });
      Object.values(terminals).forEach(([x, y, z], i) => {
        L.decal(
          k,
          `elx-reg:${names[i]}`,
          22,
          12,
          (g, w, h) => {
            g.textAlign = 'center';
            g.textBaseline = 'middle';
            g.font = `700 ${h * 0.7}px system-ui, sans-serif`;
            g.strokeStyle = '#f4f6fa';
            g.lineWidth = h * 0.16;
            g.strokeText(names[i], w / 2, h / 2);
            g.fillStyle = '#152033';
            g.fillText(names[i], w / 2, h / 2);
          },
          { at: [x, y - 11, z + 0.3] },
        );
      });
    },
  };
}

/** Sem dissipador o TO-220 aguenta cerca de 1,5 W em ar parado; com ele, cerca de 15 W. */
const heat = (watts, v) => (watts > (v.dissipador ? 15 : 1.5) ? 'superaquecendo' : watts > 1 ? 'morno' : 'fria');

const fixedRegulator = (id, part, vout) =>
  regulator({
    id,
    name: `Regulador ${part.slice(2)}`,
    words: `regulador de tensão fixa ${part} fonte ${vout} volts`,
    part,
    names: ['IN', 'GND', 'OUT'],
    roles: ['in', 'gnd', 'out'],
    elements: [{ id: 'u', type: 'REG', nodes: ['in', 'gnd', 'out'], vout, dropout: 2, imax: 1.5 }],
    readings: (s, v) => [
      ['Entrada', U(rel(s, 'in', 'gnd'))],
      ['Saída', U(rel(s, 'out', 'gnd'))],
      ['Corrente de saída', amps(s.i.u)],
      ['Dissipação', `${br(Math.max(0, s.p.u))} W`],
      [
        'Situação',
        rel(s, 'in', 'gnd') < vout + 2 ? 'entrada insuficiente' : s.i.u > 1.49 ? 'limitando corrente' : heat(s.p.u, v),
      ],
    ],
    model: `Saída de ${vout} V enquanto a entrada for pelo menos 2 V maior; limite de 1,5 A. A temperatura só é indicada, sem proteção térmica.`,
  });

const lm317 = regulator({
  id: 'elx-lm317',
  name: 'Regulador LM317',
  words: 'regulador ajustável fonte variável',
  part: 'LM317T',
  names: ['ADJ', 'OUT', 'IN'],
  roles: ['adj', 'out', 'in'],
  elements: [
    // Um amplificador ajusta o comum do regulador até OUT − ADJ = 1,25 V, sem puxar corrente do ADJ.
    V('ref', 'mais', 'adj', 1.25),
    ...limited('e', 'mais', 'out'),
    V('vh', 'h', 'in', -(3.25 + DROP)),
    clamp('dh', 'ce', 'h'),
    follower('buf', 'ce', 'com'),
    { id: 'u', type: 'REG', nodes: ['in', 'com', 'out'], vout: 1.25, dropout: 2, imax: 1.5 },
    R('iadj', 'in', 'adj', 200000),
  ],
  readings: (s, v) => [
    ['Entrada − ADJ', U(rel(s, 'in', 'adj'))],
    ['Saída − ADJ', U(rel(s, 'out', 'adj'))],
    ['Corrente de saída', amps(s.i.u)],
    ['Dissipação', `${br(Math.max(0, s.p.u))} W`],
    [
      'Situação',
      s.i.u > 1.49 ? 'limitando corrente' : rel(s, 'out', 'adj') < 1.2 ? 'entrada insuficiente' : heat(s.p.u, v),
    ],
  ],
  model:
    'Mantém 1,25 V entre OUT e ADJ: Vsaída = 1,25·(1 + R2/R1), com R1 de OUT a ADJ (240 Ω) e R2 de ADJ ao terra. Queda mínima de 2 V, limite de 1,5 A, sem proteção térmica.',
});

/* ================= Portas lógicas 74HC ================= */

const QUAD = [
  ['1', '2', '3'],
  ['4', '5', '6'],
  ['9', '10', '8'],
  ['12', '13', '11'],
];
const GATES = {
  '00': { title: 'NAND', fn: 'nand', pins: QUAD },
  '02': {
    title: 'NOR',
    fn: 'nor',
    pins: [
      ['2', '3', '1'],
      ['5', '6', '4'],
      ['8', '9', '10'],
      ['11', '12', '13'],
    ],
  },
  '04': {
    title: 'NOT',
    fn: 'not',
    pins: [
      ['1', '2'],
      ['3', '4'],
      ['5', '6'],
      ['9', '8'],
      ['11', '10'],
      ['13', '12'],
    ],
  },
  '08': { title: 'AND', fn: 'and', pins: QUAD },
  32: { title: 'OR', fn: 'or', pins: QUAD },
  86: { title: 'XOR', fn: 'xor', pins: QUAD },
};

function gateChip(code, { title, fn, pins }) {
  const names = Array.from({ length: 14 }, () => '');
  names[6] = 'GND';
  names[13] = 'VCC';
  pins.forEach((io, i) => {
    const out = io.at(-1);
    io.slice(0, -1).forEach((pin, j) => (names[pin - 1] = `${i + 1}${'AB'[j]}`));
    names[out - 1] = `${i + 1}Y`;
  });
  const elements = [supplyHC('p14', 'p7')];
  pins.forEach((io, i) => {
    const out = io.at(-1);
    elements.push(
      gate(
        `g${i}`,
        fn,
        io.slice(0, -1).map((p) => `p${p}`),
        `y${i}`,
      ),
      powered(`s${i}`, `y${i}`, `p${out}`, 1500),
    );
  });
  return {
    id: `elx-74${code}`,
    name: `74HC${code} ${title}`,
    words: `porta lógica ${title} 74${code} 74ls${code} cmos ttl digital`,
    icon: ICONS.gate,
    size: 80,
    params: [],
    circuit: () => dipCircuit(14, elements),
    readings: (v, s) => {
      if (!s) return OFF;
      const on = rel(s, 'p14', 'p7') >= 3;
      const level = (p) => logic(rel(s, `p${p}`, 'p7'), rel(s, 'p14', 'p7'));
      return [
        ['VCC', U(rel(s, 'p14', 'p7'))],
        ...pins.map((io, i) => [
          `Porta ${i + 1}`,
          on && !s.burnt?.sup ? `${io.slice(0, -1).map(level).join(' ')} → ${level(io.at(-1))}` : 'sem alimentação',
        ]),
        ...overvoltage(s, 'p14', 'p7'),
      ];
    },
    model: `${pins.length} portas ${title}. Alimente com 3 a 6 V (acima de ${VCC_HC} V queima); saída até VCC ou GND do chip, entrada acima de VCC/2 vale 1, solta vale 0, sem atraso de propagação.`,
    build: (k) => chipHC(k, names, `SN74HC${code}N`),
  };
}

/* ================= Flip-flops ================= */

/**
 * Flip-flop D de borda de subida com PRE e CLR em nível baixo (seis NAND). A ordem das portas importa:
 * sem atraso, elas são reavaliadas uma de cada vez.
 */
const dCore = (x, d, clk, pre, clr) => [
  gate(`${x}n1`, 'nand', [pre, `${x}4`, `${x}2`], `${x}1`),
  gate(`${x}n2`, 'nand', [`${x}1`, clr, clk], `${x}2`),
  gate(`${x}n3`, 'nand', [`${x}2`, clk, `${x}4`], `${x}3`),
  gate(`${x}n4`, 'nand', [`${x}3`, clr, d], `${x}4`),
  gate(`${x}nq`, 'nand', [pre, `${x}2`, `${x}qn`], `${x}q`),
  gate(`${x}nn`, 'nand', [`${x}q`, clr, `${x}3`], `${x}qn`),
];

const state = (s, q, qn, vcc, gnd) =>
  rel(s, vcc, gnd) < 3 || s.burnt?.sup
    ? 'sem alimentação'
    : `Q = ${logic(rel(s, q, gnd), rel(s, vcc, gnd))} · Q̅ = ${logic(rel(s, qn, gnd), rel(s, vcc, gnd))}`;

const ffD = {
  id: 'elx-7474',
  name: 'Flip-flop D 74HC74',
  words: 'flip flop tipo d 7474 memória registrador divisor',
  icon: ICONS.ff,
  size: 80,
  params: [],
  circuit() {
    const elements = [supplyHC('p14', 'p7')];
    // [CLR, D, CLK, PRE, Q, Q̅]
    [
      ['p1', 'p2', 'p3', 'p4', 'p5', 'p6'],
      ['p13', 'p12', 'p11', 'p10', 'p9', 'p8'],
    ].forEach(([clr, d, clk, pre, q, qn], i) => {
      const x = `f${i}`;
      elements.push(
        R(`${x}pc`, clr, 'p14', 100000),
        R(`${x}pp`, pre, 'p14', 100000),
        ...dCore(x, d, clk, pre, clr),
        powered(`${x}sq`, `${x}q`, q, 1500),
        powered(`${x}sn`, `${x}qn`, qn, 1500),
      );
    });
    return dipCircuit(14, elements);
  },
  readings: (v, s) => {
    if (!s) return OFF;
    const n = (p) => logic(rel(s, p, 'p7'), rel(s, 'p14', 'p7'));
    return [
      ['VCC', U(rel(s, 'p14', 'p7'))],
      ['FF 1: D, CLK', `${n('p2')}, ${n('p3')}`],
      ['FF 1', state(s, 'p5', 'p6', 'p14', 'p7')],
      ['FF 2: D, CLK', `${n('p12')}, ${n('p11')}`],
      ['FF 2', state(s, 'p9', 'p8', 'p14', 'p7')],
      ...overvoltage(s, 'p14', 'p7'),
    ];
  },
  model:
    'Q copia D na borda de subida do CLK. PRE̅ e CLR̅ agem em nível baixo; soltos, ficam em 1 por um pull-up interno do modelo (no chip real, ligue-os ao VCC).',
  build: (k) =>
    chipHC(
      k,
      ['1CLR̅', '1D', '1CLK', '1PRE̅', '1Q', '1Q̅', 'GND', '2Q̅', '2Q', '2PRE̅', '2CLK', '2D', '2CLR̅', 'VCC'],
      'SN74HC74N',
    ),
};

const ffJK = {
  id: 'elx-4027',
  name: 'Flip-flop JK CD4027',
  words: 'flip flop jk 4027 toggle divisor de frequência 7476',
  icon: ICONS.ff,
  size: 80,
  params: [],
  circuit() {
    const elements = [R('sup', 'p16', 'p8', 1500)];
    // [J, K, CLK, SET, RESET, Q, Q̅]
    [
      ['p10', 'p11', 'p13', 'p9', 'p12', 'p15', 'p14'],
      ['p6', 'p5', 'p3', 'p7', 'p4', 'p1', 'p2'],
    ].forEach(([j, kk, clk, set, reset, q, qn], i) => {
      const x = `f${i}`;
      elements.push(
        gate(`${x}gs`, 'not', [set], `${x}pre`),
        gate(`${x}gr`, 'not', [reset], `${x}clr`),
        gate(`${x}gk`, 'not', [kk], `${x}nk`),
        gate(`${x}ga`, 'and', [j, `${x}qn`], `${x}a`),
        gate(`${x}gb`, 'and', [`${x}nk`, `${x}q`], `${x}b`),
        gate(`${x}gd`, 'or', [`${x}a`, `${x}b`], `${x}d`),
        ...dCore(x, `${x}d`, clk, `${x}pre`, `${x}clr`),
        powered(`${x}sq`, `${x}q`, q, 1500),
        powered(`${x}sn`, `${x}qn`, qn, 1500),
      );
    });
    return dipCircuit(16, elements);
  },
  readings: (v, s) => {
    if (!s) return OFF;
    const n = (p) => logic(rel(s, p, 'p8'), rel(s, 'p16', 'p8'));
    return [
      ['VDD', U(rel(s, 'p16', 'p8'))],
      ['FF 1: J, K, CLK', `${n('p10')}, ${n('p11')}, ${n('p13')}`],
      ['FF 1', state(s, 'p15', 'p14', 'p16', 'p8')],
      ['FF 2: J, K, CLK', `${n('p6')}, ${n('p5')}, ${n('p3')}`],
      ['FF 2', state(s, 'p1', 'p2', 'p16', 'p8')],
    ];
  },
  model:
    'Na borda de subida do CLK: J=K=0 mantém, J=1 liga, K=1 desliga, J=K=1 inverte. SET e RESET agem em nível alto; soltos, ficam inativos.',
  build: (k) =>
    chip(
      k,
      ['Q2', 'Q̅2', 'CLK2', 'RST2', 'K2', 'J2', 'SET2', 'VSS', 'SET1', 'J1', 'K1', 'RST1', 'CLK1', 'Q̅1', 'Q1', 'VDD'],
      'CD4027BE',
    ),
};

/* ================= Contador ================= */

const counter = {
  id: 'elx-contador',
  name: 'Contador CD4518/4520',
  words: 'contador década bcd binário 4518 4520 7490 7493',
  icon: ICONS.dip,
  size: 80,
  params: [
    {
      key: 'tipo',
      label: 'Chip',
      options: [
        ['4518', 'CD4518 (década, 0 a 9)'],
        ['4520', 'CD4520 (binário, 0 a 15)'],
      ],
      value: '4518',
    },
  ],
  circuit(v) {
    const elements = [R('sup', 'p16', 'p8', 1500)];
    // [CLK, EN, RESET, Q1…Q4]
    [
      ['p1', 'p2', 'p7', 'p3', 'p4', 'p5', 'p6'],
      ['p9', 'p10', 'p15', 'p11', 'p12', 'p13', 'p14'],
    ].forEach(([clk, en, reset, ...q], i) => {
      const x = `c${i}`;
      elements.push(
        R(`${x}pe`, en, 'p16', 100000),
        // Conta na subida do CLK com EN em 1, ou na descida do EN com CLK em 0.
        gate(`${x}ne`, 'not', [en], `${x}nen`),
        gate(`${x}or`, 'or', [clk, `${x}nen`], `${x}ck`),
        {
          id: `${x}`,
          type: 'COUNTER',
          nodes: [`${x}ck`, reset, `${x}q0`, `${x}q1`, `${x}q2`, `${x}q3`],
          modulo: v.tipo === '4520' ? 16 : 10,
          supply: 'sup',
        },
        ...q.map((pin, bit) => powered(`${x}s${bit}`, `${x}q${bit}`, pin, 1500)),
      );
    });
    return dipCircuit(16, elements);
  },
  readings: (v, s) => {
    if (!s) return OFF;
    const on = rel(s, 'p16', 'p8') >= 3;
    const value = (pins) =>
      pins.reduce((n, p, bit) => n + (rel(s, p, 'p8') > rel(s, 'p16', 'p8') / 2 ? 1 << bit : 0), 0);
    const text = (pins) => (on ? `${value(pins)} (${value(pins).toString(2).padStart(4, '0')})` : 'sem alimentação');
    return [
      ['VDD', U(rel(s, 'p16', 'p8'))],
      ['Contador A', text(['p3', 'p4', 'p5', 'p6'])],
      ['Contador B', text(['p11', 'p12', 'p13', 'p14'])],
    ];
  },
  model:
    'Dois contadores de 4 bits: avançam na subida do CLK com ENABLE em 1 (solto = 1 no modelo); RESET em 1 zera. Sem atraso entre os bits.',
  build: (k, v) =>
    chip(
      k,
      [
        'CLKA',
        'ENA',
        'Q1A',
        'Q2A',
        'Q3A',
        'Q4A',
        'RSTA',
        'VSS',
        'CLKB',
        'ENB',
        'Q1B',
        'Q2B',
        'Q3B',
        'Q4B',
        'RSTB',
        'VDD',
      ],
      `CD${v.tipo}BE`,
    ),
};

/* ================= Módulos didáticos ================= */

/** Placa do módulo sobre pinos, acima da protoboard. Devolve o grupo com a origem na altura da placa. */
function module_(k, w, d, terminals, silk) {
  const g = new k.T.Group();
  g.position.z = 9;
  k.root.add(g);
  L.pcb(k, {
    w,
    d,
    h: 3,
    to: g,
    pads: Object.values(terminals).map(([x, y]) => [x, y]),
    silk: silk.map(([text, x, y, size = 11]) => ({ text, at: [x, y], size })),
  });
  for (const [x, y] of Object.values(terminals)) {
    L.leg(k, [[x, y, 4]], { lift: 13.5, radius: 1.5 });
    L.pad(k, [x, y, 4], { to: g });
  }
  return g;
}

/* ---- decodificador + display ---- */

const SEG_PINS = {
  d: [-50, -75, 4],
  c: [-25, -75, 4],
  b: [0, -75, 4],
  a: [25, -75, 4],
  vcc: [-75, 25, 4],
  gnd: [75, 25, 4],
};
//            a  b  c  d  e  f  g
const DIGITS = [
  '1111110',
  '0110000',
  '1101101',
  '1111001',
  '0110011',
  '1011011',
  '1011111',
  '1110000',
  '1111111',
  '1111011',
  '1110111',
  '0011111',
  '1001110',
  '0111101',
  '1001111',
  '1000111',
];
/** Desenho do algarismo (a…g). Sem hexadecimal, 6 e 9 não têm cauda, como no CD4511; com ele, a cauda separa 6 de b. */
const segments = (digit, hex = false) =>
  !hex && digit === 6 ? '0011111' : !hex && digit === 9 ? '1110011' : DIGITS[digit];
/** [x, z, horizontal] de cada segmento, em torno do centro do mostrador. */
const SEGMENTS = [
  [0, 32, true],
  [17, 16, false],
  [17, -16, false],
  [0, -32, true],
  [-17, -16, false],
  [-17, 16, false],
  [0, 0, true],
];

const display = {
  id: 'elx-display7',
  // Módulo maior que a placa: fica na bancada.
  bench: true,
  name: 'Decodificador + display',
  words: 'display de 7 segmentos decodificador bcd 4511 7447 número',
  icon: ICONS.seg,
  size: 80,
  segments,
  params: [{ key: 'hex', label: 'Mostrar A a F (acima de 9)', value: false }],
  circuit: () => ({
    terminals: SEG_PINS,
    elements: [{ id: 'u', type: 'SEG7', nodes: ['a', 'b', 'c', 'd'], supply: 'sup' }, R('sup', 'vcc', 'gnd', 330)],
  }),
  readings: (v, s) => {
    if (!s) return OFF;
    const bit = (p) => (rel(s, p, 'gnd') > rel(s, 'vcc', 'gnd') / 2 ? 1 : 0);
    const on = rel(s, 'vcc', 'gnd') >= 3;
    return [
      ['VCC', U(rel(s, 'vcc', 'gnd'))],
      ['Entradas D C B A', `${bit('d')} ${bit('c')} ${bit('b')} ${bit('a')}`],
      [
        'Mostrando',
        !on
          ? 'apagado'
          : s.digit > 9 && !v.hex
            ? 'apagado (código acima de 9)'
            : (s.digit ?? 0).toString(16).toUpperCase(),
      ],
    ];
  },
  model:
    'A é o bit de peso 1 e D o de peso 8. Como o CD4511, apaga de 10 a 15 (a menos que se escolha hexadecimal). Os LEDs são representados por um consumo fixo de 330 Ω em VCC.',
  build(k, v) {
    const m = module_(k, 180, 180, SEG_PINS, [
      ['D', -50, -58],
      ['C', -25, -58],
      ['B', 0, -58],
      ['A', 25, -58],
      ['VCC', -73, 42],
      ['GND', 73, 42],
    ]);
    const T = k.T;
    L.put(k, new T.BoxGeometry(96, 30, 14), L.material('#14171d', 'epoxy'), { at: [-12, -25, 10], to: m });
    L.decal(
      k,
      'elx-4511',
      76,
      16,
      (g, w, h) => {
        g.fillStyle = '#b4bac2';
        g.font = `700 ${h * 0.7}px ui-monospace, monospace`;
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.fillText('CD4511BE', w / 2, h / 2);
      },
      { at: [-12, -25, 17.2], to: m },
    );
    for (let i = 0; i < 8; i++)
      for (const y of [-43, -7])
        L.put(k, new T.BoxGeometry(5, 7, 3), L.material('#c5ccd4', 'metal'), { at: [-54 + i * 12, y, 4.5], to: m });
    L.put(k, new T.BoxGeometry(70, 26, 100), L.material('#b9b6aa', 'plastic'), { at: [0, 45, 53], to: m });
    L.put(k, new T.BoxGeometry(62, 2, 92), L.material('#1a0d0d', 'gloss'), { at: [0, 31.5, 53], to: m });
    const bars = SEGMENTS.map(([x, z, flat]) => {
      // Barra hexagonal deitada ou em pé, com a inclinação de um dígito real.
      const shape = new T.Shape(
        [
          [-14, 0],
          [-10, 4],
          [10, 4],
          [14, 0],
          [10, -4],
          [-10, -4],
        ].map(([a, b]) => new T.Vector2(a, b)),
      );
      const geometry = new T.ShapeGeometry(shape);
      if (!flat) geometry.rotateZ(Math.PI / 2);
      geometry.rotateX(Math.PI / 2);
      const mesh = new T.Mesh(geometry, new T.MeshBasicMaterial({ color: '#3a1614', toneMapped: false }));
      mesh.position.set(x + z * 0.1, 30.3, 53 + z);
      m.add(mesh);
      return mesh;
    });
    k.onCircuit((s) => {
      const on = rel(s, 'vcc', 'gnd') >= 3 && !(s.digit > 9 && !v.hex);
      bars.forEach((bar, i) =>
        bar.material.color.set(on && segments(s.digit ?? 0, v.hex)[i] === '1' ? '#ff4a32' : '#3a1614'),
      );
    });
  },
};

/* ---- chave lógica ---- */

const SWITCH_PINS = { vcc: [-50, 25, 4], out: [50, 0, 4], gnd: [-50, -25, 4] };

const input = {
  id: 'elx-entrada',
  // Na protoboard, VCC e GND cairiam na mesma tira: liga-se por jumpers.
  bench: true,
  name: 'Entrada digital',
  words: 'chave lógica nível alto baixo clock pulso entrada binária',
  icon: ICONS.sw,
  size: 80,
  params: [
    {
      key: 'modo',
      label: 'Modo',
      options: [
        ['chave', 'Chave 0/1'],
        ['clock', 'Clock (onda quadrada)'],
      ],
      value: 'chave',
    },
    { key: 'ligada', label: 'Saída em 1', value: false, when: (v) => v.modo === 'chave' },
    {
      key: 'freq',
      label: 'Frequência',
      unit: 'Hz',
      min: 0.2,
      max: 1000,
      step: 0.1,
      value: 1,
      when: (v) => v.modo === 'clock',
    },
  ],
  circuit: (v) => ({
    terminals: SWITCH_PINS,
    elements:
      v.modo === 'clock'
        ? [
            {
              id: 'gen',
              type: 'V',
              nodes: ['out', 'gnd'],
              V: 0,
              wave: 'square',
              amp: 2.5,
              offset: 2.5,
              freq: v.freq,
              rs: 100,
            },
          ]
        : [
            { id: 'hi', type: 'SW', nodes: ['vcc', 'out'], closed: v.ligada },
            { id: 'lo', type: 'SW', nodes: ['out', 'gnd'], closed: !v.ligada },
          ],
  }),
  readings: (v, s) =>
    s
      ? [
          ['Saída', U(rel(s, 'out', 'gnd'))],
          ['Nível lógico', logic(rel(s, 'out', 'gnd'), v.modo === 'clock' ? 5 : rel(s, 'vcc', 'gnd'))],
        ]
      : OFF,
  model: (v) =>
    v.modo === 'clock'
      ? 'Gerador próprio de 0 a 5 V, ciclo de 50%; só precisa de OUT e GND.'
      : 'Chave de duas posições: liga OUT ao VCC (1) ou ao GND (0). Precisa dos três terminais.',
  build(k, v) {
    const m = module_(k, 140, 100, SWITCH_PINS, [
      ['VCC', -50, 41],
      ['GND', -50, -41],
      ['OUT', 50, -18],
      [v.modo === 'clock' ? 'CLOCK 0–5 V' : '1 ▲  ▼ 0', -2, 39, 9],
    ]);
    const lamp = L.led(k, { color: 'green', span: 24, at: [50, 30, 0], to: m, shadow: false });
    lamp.scale.setScalar(0.6);
    lamp.position.z = 2;
    let toggle = null;
    if (v.modo === 'chave') toggle = L.toggleSwitch(k, { at: [-5, 0, 3], to: m, on: v.ligada });
    else {
      L.put(k, new k.T.BoxGeometry(34, 34, 14), L.material('#8a919b', 'metal'), { at: [-5, 0, 10], to: m });
      L.decal(
        k,
        `elx-osc:${v.freq}`,
        32,
        20,
        (g, w, h) => {
          g.fillStyle = '#1b222c';
          g.font = `700 ${h * 0.42}px system-ui, sans-serif`;
          g.textAlign = 'center';
          g.textBaseline = 'middle';
          g.fillText(L.si(v.freq, 'Hz'), w / 2, h / 2);
        },
        { at: [-5, 0, 17.2], to: m },
      );
    }
    k.onCircuit((s) => {
      const high = rel(s, 'out', 'gnd') > (v.modo === 'clock' ? 2.5 : Math.max(1, rel(s, 'vcc', 'gnd') / 2));
      lamp.set(high ? 0.012 : 0);
      toggle?.set(v.ligada);
    });
  },
};

/* ---- LED de nível ---- */

const PROBE_PINS = { in: [-50, 0, 4], gnd: [50, 0, 4] };

const levelLed = {
  id: 'elx-nivel',
  name: 'LED de nível',
  words: 'indicador lógico led saída digital nível alto baixo',
  icon: ICONS.led,
  size: 80,
  params: [
    {
      key: 'cor',
      label: 'Cor',
      options: [
        ['red', 'Vermelho'],
        ['green', 'Verde'],
        ['yellow', 'Amarelo'],
      ],
      value: 'red',
    },
  ],
  circuit: () => ({
    terminals: PROBE_PINS,
    elements: [
      R('r', 'in', 'a', 470),
      { id: 'led', type: 'D', nodes: ['a', 'gnd'], Is: 1e-18, n: 2, rs: 8, imax: 0.03 },
    ],
  }),
  readings: (v, s) =>
    s
      ? [
          ['Tensão de entrada', U(rel(s, 'in', 'gnd'))],
          ['Corrente', amps(s.i.led)],
          ['Indicação', s.burnt?.led ? 'LED queimado' : s.i.led > 5e-4 ? 'aceso (1)' : 'apagado (0)'],
        ]
      : OFF,
  model: 'LED com resistor de 470 Ω em série (cerca de 6 mA em 5 V). Ele carrega a saída que mede.',
  build(k, v) {
    const m = module_(k, 140, 70, PROBE_PINS, [
      ['IN', -50, 20],
      ['GND', 50, 20],
      ['470 Ω', -30, -24, 9],
    ]);
    const lamp = L.led(k, { color: v.cor, at: [0, 0, 0], to: m, shadow: false });
    L.put(k, new k.T.BoxGeometry(14, 8, 4), L.material('#15171c', 'epoxy'), { at: [-30, -12, 5], to: m });
    const fx = L.burnEffect(k, lamp, { at: [0, 0, 33] });
    k.onCircuit((s) => {
      lamp.set(s.burnt?.led ? 0 : s.i.led);
      fx.set(!!s.burnt?.led);
    });
    return (t) => fx.tick(t);
  },
};

export default {
  groups: [
    { name: 'Analógicos', parts: [amp741, amp358, lm393, ne555] },
    {
      name: 'Reguladores',
      parts: [fixedRegulator('elx-7805', 'LM7805', 5), fixedRegulator('elx-7812', 'LM7812', 12), lm317],
    },
    { name: 'Portas lógicas', parts: Object.entries(GATES).map(([code, spec]) => gateChip(code, spec)) },
    { name: 'Sequenciais', parts: [ffD, ffJK, counter] },
    { name: 'Entradas e saídas digitais', parts: [input, levelLed, display] },
  ],
  scenes: [],
};
