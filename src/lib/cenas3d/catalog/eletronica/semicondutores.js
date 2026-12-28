// Semicondutores do laboratório de eletrônica: diodos, LEDs, fotossensores, transistores e tiristores.
// Contrato em ../../circuits/CONTRATO.md; visual em ../../circuits/LOOK.md. Parâmetros de datasheet (25 °C).
import * as L from '../../circuits/look.js';
import { comLeiturasCA } from '../../circuits/leituras.js';

const VT = 0.025852;

/** Is que faz o diodo (n, rs) cair `vf` volts com a corrente `i`. */
const isFor = (vf, i, n, rs) => i / (Math.exp((vf - i * rs) / (n * VT)) - 1);

/* ================= Leituras ================= */

const amp = (x) => (Math.abs(x) < 1e-9 ? '0 A' : L.si(x, 'A'));
const volt = (x) => (Math.abs(x) < 1e-6 ? '0 V' : L.si(x, 'V'));
const watt = (x) => (Math.abs(x) < 1e-9 ? '0 W' : L.si(x, 'W'));
const burnt = (s) => !!s?.burnt && Object.keys(s.burnt).length > 0;
const DAMAGED = ['Estado', 'Queimado (circuito aberto)'];

/* ================= Terminais ================= */

const LEFT = [-50, 0, 4];
const RIGHT = [50, 0, 4];
// Três pernas em linha, como no componente real: cada uma em uma coluna da protoboard.
const INLINE = [
  [-25, 0, 4],
  [0, 0, 4],
  [25, 0, 4],
];
const inline = (...names) => Object.fromEntries(names.map((n, i) => [n, INLINE[i]]));
const AXIAL = { a: LEFT, k: RIGHT };

/** Dano comum: escurece e solta fumaça quando algum elemento queima; `update` recebe o estado. */
function damage(k, target, update, at = [0, 0, 24], radius = 18) {
  const fx = L.burnEffect(k, target, { at, radius });
  k.onCircuit((s) => {
    fx.set(burnt(s));
    update?.(s);
  });
  return (t) => fx.tick(t);
}

/* ================= Diodos ================= */

function diodeReadings(state, rating) {
  if (!state) return rating;
  const v = state.v.a - state.v.k;
  const i = state.i.d;
  return [
    ['Tensão ânodo-cátodo', volt(v)],
    ['Corrente', amp(i)],
    ['Potência', watt(state.p.d)],
    burnt(state) ? DAMAGED : ['Polarização', i > 1e-5 ? 'direta, conduz' : i < -1e-5 ? 'reversa, ruptura' : 'bloqueado'],
  ];
}

function axialDiode({ id, name, words, kind, label, element, rating, model }) {
  return {
    id,
    name,
    words,
    icon: 'M2 12h6M16 12h6M8 6l8 6-8 6zM16 6v12',
    params: [],
    readings: (v, state) => diodeReadings(state, rating),
    model,
    circuit: () => ({ terminals: AXIAL, elements: [{ id: 'd', type: 'D', nodes: ['a', 'k'], ...element }] }),
    build(k) {
      return damage(k, L.diode(k, { kind, label }));
    },
  };
}

const retificador = axialDiode({
  id: 'elx-diodo-1n4007',
  name: 'Diodo retificador 1N4007',
  words: 'diodo retificador silício 1n4007 1n4001 fonte meia onda',
  kind: 'rectifier',
  label: '1N4007',
  element: { Is: 7.03e-9, n: 1.808, rs: 0.034, vz: 1000, imax: 1 },
  rating: [
    ['Queda direta a 1 A', '0,91 V'],
    ['Queda direta a 10 mA', '0,66 V'],
    ['Corrente direta máx.', '1 A'],
    ['Tensão reversa máx.', '1000 V'],
  ],
  model: 'Shockley I = Is·(e^(V/nVT) − 1) com rs = 34 mΩ, a 25 °C. Sem capacitância de junção nem recuperação reversa.',
});

const sinal = axialDiode({
  id: 'elx-diodo-1n4148',
  name: 'Diodo de sinal 1N4148',
  words: 'diodo sinal rápido vidro 1n4148 1n914 chaveamento',
  kind: 'signal',
  label: '4148',
  element: { Is: 2.52e-9, n: 1.752, rs: 0.568, vz: 110, imax: 0.3 },
  rating: [
    ['Queda direta a 10 mA', '0,69 V'],
    ['Queda direta a 1 mA', '0,58 V'],
    ['Corrente direta máx.', '300 mA'],
    ['Tensão reversa máx.', '100 V'],
  ],
  model: 'Shockley com Is = 2,52 nA, n = 1,75 e rs = 0,57 Ω, a 25 °C. O tempo de recuperação (4 ns) é desprezado.',
});

const schottky = axialDiode({
  id: 'elx-schottky',
  name: 'Diodo Schottky 1N5819',
  words: 'diodo schottky 1n5819 1n5817 baixa queda',
  kind: 'rectifier',
  label: '1N5819',
  element: { Is: 1e-6, n: 1.05, rs: 0.15, vz: 45, imax: 1 },
  rating: [
    ['Queda direta a 1 A', '0,53 V'],
    ['Queda direta a 100 mA', '0,33 V'],
    ['Corrente direta máx.', '1 A'],
    ['Tensão reversa máx.', '40 V'],
  ],
  model: 'Junção metal-semicondutor: Shockley com Is = 1 µA e rs = 0,15 Ω. A fuga reversa não cresce com a temperatura.',
});

/* ---------- Zener ---------- */

// Série 1N47xxA (1 W): tensão nominal medida em Izt, impedância Zzt.
const ZENERS = {
  '3.3': { code: '1N4728A', vz: 3.3, izt: 0.076, zzt: 10 },
  '4.7': { code: '1N4732A', vz: 4.7, izt: 0.053, zzt: 8 },
  '5.1': { code: '1N4733A', vz: 5.1, izt: 0.049, zzt: 7 },
  '6.2': { code: '1N4735A', vz: 6.2, izt: 0.041, zzt: 2 },
  '9.1': { code: '1N4739A', vz: 9.1, izt: 0.028, zzt: 5 },
  12: { code: '1N4742A', vz: 12, izt: 0.021, zzt: 9 },
  15: { code: '1N4744A', vz: 15, izt: 0.017, zzt: 14 },
};
/** O solver rompe com 1 mA em `vz` e inclinação 1,5·VT; desloca para passar por (Vz, Izt). */
function zenerElement(v) {
  const z = ZENERS[v.vz] ?? ZENERS['5.1'];
  const slope = 1.5 * VT;
  // rs limitada a 5 Ω para não exagerar a queda direta.
  const rs = Math.min(5, Math.max(0.5, z.zzt - slope / z.izt));
  return { Is: 1e-11, n: 1.2, rs, vz: z.vz - slope * Math.log(z.izt / 1e-3) - z.izt * rs, pmax: 1 };
}

const zener = {
  id: 'elx-zener',
  name: 'Diodo zener',
  words: 'diodo zener regulador referência de tensão 5v1 12v',
  icon: 'M2 12h6M16 12h6M8 6l8 6-8 6zM19 5l-3 2v10l-3 2',
  params: [
    {
      key: 'vz',
      label: 'Tensão zener',
      value: '5.1',
      options: ['3.3', '4.7', '5.1', '6.2', '9.1', '12', '15'].map((id) => [id, id.replace('.', ',') + ' V']),
    },
  ],
  readings(v, state) {
    const z = ZENERS[v.vz] ?? ZENERS['5.1'];
    if (!state)
      return [
        ['Modelo', `${z.code}, 1 W`],
        ['Tensão zener', `${k3(z.vz)} V em ${L.si(z.izt, 'A')}`],
        ['Corrente zener máx.', L.si(1 / z.vz, 'A')],
      ];
    const va = state.v.a - state.v.k,
      i = state.i.d;
    return [
      ['Tensão cátodo-ânodo', volt(-va)],
      ['Corrente reversa', amp(-i)],
      ['Potência', watt(state.p.d)],
      burnt(state) ? DAMAGED : ['Região', i < -1e-4 ? 'zener, regulando' : i > 1e-5 ? 'direta' : 'bloqueado'],
    ];
  },
  model:
    'Ruptura exponencial que passa por Vz em Izt, com resistência série de até 5 Ω. Sem deriva térmica; queima acima de 1 W.',
  circuit: (v) => ({ terminals: AXIAL, elements: [{ id: 'd', type: 'D', nodes: ['a', 'k'], ...zenerElement(v) }] }),
  build(k, v) {
    const label = v.vz.includes('.') ? v.vz.replace('.', 'V') : v.vz + 'V';
    return damage(k, L.diode(k, { kind: 'zener', label }));
  },
};
function k3(x) {
  return x.toLocaleString('pt-BR');
}

/* ---------- Ponte retificadora ---------- */

const BRIDGE = { pos: [-37.5, 0, 4], ac1: [-12.5, 0, 4], ac2: [12.5, 0, 4], neg: [37.5, 0, 4] };
const bridgeDiode = { type: 'D', Is: 7.03e-9, n: 1.808, rs: 0.04, vz: 1000, imax: 1.5 };

const ponte = {
  id: 'elx-ponte',
  name: 'Ponte retificadora W10M',
  words: 'ponte retificadora graetz onda completa w10m w04 fonte',
  icon: 'M12 3l9 9-9 9-9-9zM9 9l3 1-2 2zM15 15l-3-1 2-2z',
  params: [],
  readings(v, state) {
    if (!state)
      return [
        ['Corrente máx.', '1,5 A'],
        ['Tensão reversa máx.', '1000 V'],
        ['Queda na saída a 1 A', '2 × 0,92 V'],
      ];
    const load = state.i.d1 + state.i.d2;
    return [
      ['Entrada ~ (instantânea)', volt(state.v.ac1 - state.v.ac2)],
      ['Saída + −', volt(state.v.pos - state.v.neg)],
      ['Corrente de saída', amp(load)],
      burnt(state) ? DAMAGED : ['Potência na ponte', watt(state.p.d1 + state.p.d2 + state.p.d3 + state.p.d4)],
    ];
  },
  model: 'Quatro diodos de Shockley em ponte de Graetz. A saída fica cerca de duas quedas diretas abaixo do pico da entrada.',
  circuit: () => ({
    terminals: BRIDGE,
    elements: [
      { id: 'd1', nodes: ['ac1', 'pos'], ...bridgeDiode },
      { id: 'd2', nodes: ['ac2', 'pos'], ...bridgeDiode },
      { id: 'd3', nodes: ['neg', 'ac1'], ...bridgeDiode },
      { id: 'd4', nodes: ['neg', 'ac2'], ...bridgeDiode },
    ],
  }),
  build(k) {
    const g = k.group();
    for (const [x, y, z] of Object.values(BRIDGE))
      L.leg(
        k,
        [
          [x, y, z],
          [x * 0.5, 0, 14],
        ],
        { to: g, radius: 1.5 },
      );
    const body = new k.T.CylinderGeometry(28, 28, 26, 56).rotateX(Math.PI / 2);
    L.put(k, body, L.material('#1b1c20', 'epoxy'), { at: [0, 0, 25], to: g });
    L.decal(
      k,
      'elx-w10m',
      50,
      50,
      (ctx, W, H) => {
        ctx.fillStyle = '#cfd4da';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        const text = (s, x, y, size) => {
          ctx.font = `700 ${size * H}px ui-monospace, monospace`;
          ctx.fillText(s, x * W, y * H);
        };
        text('+', 0.14, 0.68, 0.22);
        text('~', 0.38, 0.72, 0.22);
        text('~', 0.62, 0.72, 0.22);
        text('−', 0.86, 0.68, 0.22);
        text('W10M', 0.5, 0.36, 0.17);
      },
      { at: [0, 0, 38.2], to: g },
    );
    L.contactShadow(k, 56, 56, { to: g });
    return damage(k, g, null, [0, 0, 40], 24);
  },
};

/* ================= LEDs ================= */

// Vf típica em 20 mA. n maior nos de InGaN mantém Is representável.
const LEDS = {
  red: { name: 'Vermelho', vf: 2.0, n: 2, rs: 8, nm: 630 },
  orange: { name: 'Laranja', vf: 2.05, n: 2, rs: 8, nm: 605 },
  yellow: { name: 'Amarelo', vf: 2.1, n: 2, rs: 8, nm: 590 },
  green: { name: 'Verde', vf: 2.2, n: 2, rs: 10, nm: 570 },
  blue: { name: 'Azul', vf: 3.2, n: 3, rs: 12, nm: 470 },
  white: { name: 'Branco', vf: 3.1, n: 3, rs: 12, nm: 0 },
};
const ledElement = ({ vf, n, rs }) => ({ type: 'D', Is: isFor(vf, 0.02, n, rs), n, rs, vz: 25, imax: 0.03 });

const led = {
  id: 'elx-led',
  name: 'LED 5 mm',
  words: 'led diodo emissor de luz vermelho verde azul amarelo branco laranja',
  icon: 'M2 14h6M16 14h6M8 8l8 6-8 6zM16 8v12M12 6l4-4M16 6l4-4',
  params: [{ key: 'cor', label: 'Cor', value: 'red', options: Object.entries(LEDS).map(([id, c]) => [id, c.name]) }],
  readings(v, state) {
    const c = LEDS[v.cor] ?? LEDS.red;
    if (!state)
      return [
        ['Queda a 20 mA', `${k3(c.vf)} V`],
        ['Corrente máx.', '30 mA'],
        ['Luz', c.nm ? `λ ≈ ${c.nm} nm` : 'branca (azul + fósforo)'],
      ];
    return [
      ['Tensão', volt(state.v.a - state.v.k)],
      ['Corrente', amp(state.i.d)],
      ['Potência', watt(state.p.d)],
      burnt(state) ? DAMAGED : ['Brilho (20 mA = 100 %)', Math.max(0, Math.round(state.i.d / 0.0002)) + ' %'],
    ];
  },
  model:
    'Diodo de Shockley ajustado à queda típica de cada cor em 20 mA. Precisa de resistor em série; queima acima de 30 mA.',
  circuit: (v) => ({
    terminals: AXIAL,
    elements: [{ id: 'd', nodes: ['a', 'k'], ...ledElement(LEDS[v.cor] ?? LEDS.red) }],
  }),
  build(k, v) {
    const node = L.led(k, { color: v.cor });
    return damage(k, node, (s) => node.set(burnt(s) ? 0 : (s.i.d ?? 0)), [0, 0, 36]);
  },
};

/* ---------- LED RGB ---------- */

const RGB_PINS = { r: [-75, 0, 4], com: [-25, 0, 4], g: [25, 0, 4], b: [75, 0, 4] };
const RGB_CHIPS = { r: LEDS.red, g: { vf: 3.1, n: 3, rs: 12 }, b: LEDS.blue };
const CHANNELS = ['r', 'g', 'b'];

const rgb = {
  id: 'elx-led-rgb',
  name: 'LED RGB',
  words: 'led rgb tricolor cátodo ânodo comum mistura de cores',
  icon: 'M6 20v-6a6 6 0 0 1 12 0v6M5 20h14M9 20v3M12 20v3M15 20v3',
  params: [
    {
      key: 'comum',
      label: 'Terminal comum',
      value: 'k',
      options: [
        ['k', 'Cátodo comum'],
        ['a', 'Ânodo comum'],
      ],
    },
  ],
  readings(v, state) {
    if (!state)
      return [
        ['Pinos', 'R · comum · G · B'],
        ['Queda a 20 mA', 'R 2 V · G 3,1 V · B 3,2 V'],
        ['Corrente máx. por cor', '30 mA'],
      ];
    return [
      ...[
        ['r', 'Vermelho'],
        ['g', 'Verde'],
        ['b', 'Azul'],
      ].map(([c, label]) => [label, state.burnt?.[c] ? 'queimado' : amp(state.i[c])]),
      ['Potência', watt(state.p.r + state.p.g + state.p.b)],
    ];
  },
  model:
    'Três diodos de Shockley com um terminal comum. A cor da cúpula é a soma aditiva das correntes; o olho não é calibrado.',
  circuit: (v) => ({
    terminals: RGB_PINS,
    elements: CHANNELS.map((c) => ({
      id: c,
      nodes: v.comum === 'a' ? ['com', c] : [c, 'com'],
      ...ledElement(RGB_CHIPS[c]),
    })),
  }),
  build(k, v) {
    const g = k.group(),
      T = k.T;
    const R = 15,
      z0 = 13;
    Object.values(RGB_PINS).forEach(([x, y, z], i) => {
      const inner = (i - 1.5) * 6.5;
      L.leg(
        k,
        [
          [x, y, z],
          [inner, 0, 10],
          [inner, 0, z0 + 3],
        ],
        { to: g, radius: 1.1, bend: 3 },
      );
    });
    const shell = L.material('#eef2f6', 'gloss', {
      transparent: true,
      opacity: 0.48,
      depthWrite: false,
      roughness: 0.2,
      emissive: new T.Color('#000000'),
      emissiveIntensity: 1,
    });
    const rim = new T.CylinderGeometry(R * 1.14, R * 1.14, 3.6, 48).rotateX(Math.PI / 2);
    L.put(k, rim, shell, { at: [0, 0, z0 + 1.8], to: g });
    const tube = new T.CylinderGeometry(R, R, 18, 48, 1, true).rotateX(Math.PI / 2);
    L.put(k, tube, shell, { at: [0, 0, z0 + 12.6], to: g });
    const dome = new T.SphereGeometry(R, 48, 16, 0, Math.PI * 2, 0, Math.PI / 2).rotateX(Math.PI / 2);
    L.put(k, dome, shell, { at: [0, 0, z0 + 21.6], to: g });
    L.put(k, new T.BoxGeometry(14, 6, 2), L.material('#c7ccd2', 'metal'), { at: [0, 0, z0 + 14], to: g });
    const dies = ['#ff2b1f', '#16d24a', '#2568ff'].map((hue, i) => {
      const die = L.put(k, new T.BoxGeometry(3, 3, 1.8), new T.MeshBasicMaterial({ color: '#4a4f57' }), {
        at: [(i - 1) * 4.2, 0, z0 + 16],
        to: g,
      });
      return { die, hue: new T.Color(hue) };
    });
    const halo = L.glow(k, { at: [0, 0, z0 + 20], to: g, color: '#ffffff', size: R * 7, level: 0 });
    L.contactShadow(k, R * 2, R * 2, { to: g });
    const mix = new T.Color(),
      off = new T.Color('#4a4f57');
    return damage(
      k,
      g,
      (s) => {
        const level = CHANNELS.map((c) =>
          s.burnt?.[c] ? 0 : Math.min(1, Math.max(0, Math.abs(s.i[c] ?? 0) / 0.02) ** 0.55),
        );
        const max = Math.max(...level);
        dies.forEach(({ die, hue }, i) => die.material.color.copy(off).lerp(hue, level[i]));
        mix.setRGB(...level.map((x) => (max ? x / max : 0)));
        shell.emissive.copy(mix).multiplyScalar(max * 0.8);
        halo.material.color.copy(mix);
        halo.set(max * 0.9);
      },
      [0, 0, 38],
    );
  },
};

/* ================= Fotossensores ================= */

const LUX = { key: 'lux', label: 'Iluminância', unit: 'lx', min: 0, max: 10000, step: 10, value: 500 };

const fotodiodo = {
  id: 'elx-fotodiodo',
  name: 'Fotodiodo BPW34',
  words: 'fotodiodo sensor de luz bpw34 célula solar',
  icon: 'M2 14h6M16 14h6M8 8l8 6-8 6zM16 8v12M20 2l-4 4M16 2l-4 4',
  params: [LUX],
  readings(v, state) {
    if (!state)
      return [
        ['Fotocorrente', amp(v.lux * 47e-9)],
        ['Tensão em aberto', volt(1.5 * VT * Math.log(1 + (v.lux * 47e-9) / 3.85e-9))],
        ['Sensibilidade', '47 nA/lx'],
      ];
    const va = state.v.a - state.v.k,
      reverse = v.lux * 47e-9 - state.i.d;
    return [
      ['Tensão ânodo-cátodo', volt(va)],
      ['Corrente (cátodo → ânodo)', amp(reverse)],
      ['Fotocorrente', amp(v.lux * 47e-9)],
      burnt(state) ? DAMAGED : ['Modo', va < -0.01 ? 'fotocondutivo' : va > 0.01 ? 'fotovoltaico' : 'curto'],
    ];
  },
  model:
    'Fonte de corrente de 47 nA/lx (luz de 2856 K) em paralelo com o diodo de Shockley. Sem capacitância nem resposta espectral.',
  circuit: (v) => ({
    terminals: AXIAL,
    elements: [
      { id: 'd', type: 'D', nodes: ['a', 'k'], Is: 3.85e-9, n: 1.5, rs: 1, vz: 60, pmax: 0.15 },
      { id: 'ph', type: 'I', nodes: ['k', 'a'], I: v.lux * 47e-9 },
    ],
  }),
  build(k) {
    const g = k.group(),
      T = k.T;
    for (const s of [-1, 1])
      L.leg(
        k,
        [
          [s * 50, 0, 4],
          [s * 24, 0, 11],
          [s * 17, 0, 11],
        ],
        { lift: 11, to: g, radius: 1.3 },
      );
    L.put(k, new T.BoxGeometry(38, 34, 12), L.material('#d9dde2', 'gloss'), { at: [0, 0, 11], to: g });
    L.put(k, new T.BoxGeometry(27, 27, 0.8), L.material('#1c2238', 'metal', { roughness: 0.18 }), {
      at: [0, 0, 17.3],
      to: g,
    });
    for (const x of [-7, 0, 7])
      L.put(k, new T.BoxGeometry(0.8, 24, 0.4), L.material('#c9b46a', 'metal'), { at: [x, 0, 17.9], to: g });
    // Marca do cátodo.
    L.put(k, new T.BoxGeometry(4, 34, 0.5), L.material('#22252b', 'plastic'), { at: [17, 0, 17.2], to: g });
    L.put(
      k,
      new T.BoxGeometry(34, 30, 2),
      L.material('#bfe4ff', 'gloss', { transparent: true, opacity: 0.22, depthWrite: false, roughness: 0.04 }),
      { at: [0, 0, 19], to: g },
    );
    L.contactShadow(k, 40, 36, { to: g });
    return damage(k, g);
  },
};

const PHOTO = { c: RIGHT, e: LEFT };
const fototransistor = {
  id: 'elx-fototransistor',
  name: 'Fototransistor',
  words: 'fototransistor sensor de luz infravermelho encoder',
  icon: 'M9 6v12M9 10l8-5M9 14l8 5M2 3l5 5M2 9l4 4',
  params: [LUX],
  readings(v, state) {
    if (!state)
      return [
        ['Corrente de coletor (ativa)', amp(v.lux * 5e-9 * 500)],
        ['Sensibilidade', '2,5 µA/lx'],
        ['Pinos', 'chanfro = coletor'],
        ['Vce máx. · P máx.', '32 V · 100 mW'],
      ];
    const vce = state.v.c - state.v.e,
      ic = state.i.rc;
    return [
      ['Tensão Vce', volt(vce)],
      ['Corrente de coletor', amp(ic)],
      ['Potência', watt(state.p.q)],
      burnt(state) ? DAMAGED : ['Região', ic < 1e-6 ? 'corte' : vce < 0.3 ? 'saturação' : 'ativa'],
    ];
  },
  model:
    'TBJ NPN (β = 500) com fotocorrente de 5 nA/lx na junção coletor-base. Sem efeito Early, corrente de escuro nem tempo de resposta.',
  circuit: (v) => ({
    terminals: PHOTO,
    elements: [
      { id: 'rc', type: 'R', nodes: ['c', 'ci'], R: 20, imax: 0.1 },
      { id: 'q', type: 'Q', nodes: ['ci', 'bi', 'e'], kind: 'npn', beta: 500, Is: 1e-14, pmax: 0.1 },
      { id: 'ph', type: 'I', nodes: ['ci', 'bi'], I: v.lux * 5e-9 },
    ],
  }),
  build(k) {
    // Encapsulamento de LED incolor; o chanfro da aba fica do lado do coletor (+x).
    return damage(k, L.led(k, { color: '#b9cbd8' }), null, [0, 0, 36]);
  },
};

/* ================= Transistores bipolares ================= */

function bjtReadings(v, state, sign, rating) {
  if (!state) return rating;
  const vbe = sign * (state.v.b - state.v.e),
    vce = sign * (state.v.c - state.v.e),
    ic = sign * state.i.rc,
    ib = sign * state.i.rb;
  const region = Math.abs(ic) < 2e-6 ? 'corte' : vce < 0 ? 'reversa' : vce < 0.3 ? 'saturação' : 'ativa';
  const tag = sign > 0 ? ['BE', 'CE'] : ['EB', 'EC'];
  return [
    [`V${tag[0]}`, volt(vbe)],
    [`V${tag[1]}`, volt(vce)],
    [sign > 0 ? 'Ib · Ic' : 'Ib (sai) · Ic (sai)', `${amp(ib)} · ${amp(ic)}`],
    ['Potência', watt(state.p.q)],
    burnt(state) ? DAMAGED : ['Região', region],
  ];
}

const HFE = { key: 'hfe', label: 'Ganho β (hFE)', min: 50, max: 600, step: 10, value: 290 };

// rc e rb são as resistências de corpo; o limite de corrente delas é o que queima a peça por excesso.
const bjtElements = (v, { kind, Is, rc, rb, ic, ib, pmax }) => [
  { id: 'rc', type: 'R', nodes: ['c', 'ci'], R: rc, imax: ic },
  { id: 'rb', type: 'R', nodes: ['b', 'bi'], R: rb, imax: ib },
  { id: 'q', type: 'Q', nodes: ['ci', 'bi', 'e'], kind, beta: v.hfe, Is, pmax },
];

const BJT_ICON = 'M2 12h7M9 6v12M9 10l8-6M9 14l8 6M17 20v-4M17 20h-4';

function bc(id, name, label, kind, words) {
  const sign = kind === 'npn' ? 1 : -1;
  const pins = inline('c', 'b', 'e');
  return {
    id,
    name,
    words,
    icon: BJT_ICON,
    params: [HFE],
    readings: (v, state) =>
      bjtReadings(v, state, sign, [
        ['Tipo', kind.toUpperCase()],
        ['Pinos (face plana)', 'C · B · E'],
        ['Ic máx.', '100 mA'],
        ['Vce máx. · P máx.', '45 V · 500 mW'],
      ]),
    model: 'Ebers-Moll com Is = 18 fA e β constante. Sem efeito Early, ruptura, capacitâncias nem variação térmica.',
    circuit: (v) => ({
      terminals: pins,
      elements: bjtElements(v, { kind, Is: 1.8e-14, rc: 1, rb: 10, ic: 0.2, ib: 0.05, pmax: 0.5 }),
    }),
    build(k) {
      return damage(k, L.to92(k, { label: [label, 'B'], terminals: [pins.c, pins.b, pins.e] }), null, [0, 0, 42]);
    },
  };
}
const bc547 = bc('elx-bc547', 'Transistor NPN BC547', 'BC547', 'npn', 'transistor tbj bjt npn bc547 bc548 amplificador chave');
const bc557 = bc('elx-bc557', 'Transistor PNP BC557', 'BC557', 'pnp', 'transistor tbj bjt pnp bc557 bc558');

const METAL_PINS = inline('e', 'b', 'c');
const n2222 = {
  id: 'elx-2n2222',
  name: 'Transistor NPN 2N2222A',
  words: 'transistor tbj bjt npn 2n2222 metálico to-18 potência pequena',
  icon: BJT_ICON,
  params: [{ ...HFE, value: 200 }],
  readings: (v, state) =>
    bjtReadings(v, state, 1, [
      ['Encapsulamento', 'TO-18 metálico'],
      ['Pinos', 'lingueta → E · B · C'],
      ['Ic máx.', '800 mA'],
      ['Vce máx. · P máx.', '40 V · 500 mW'],
    ]),
  model: 'Ebers-Moll com Is = 14 fA, β constante e 1,5 Ω no coletor. Sem efeito Early, ruptura nem variação térmica.',
  circuit: (v) => ({
    terminals: METAL_PINS,
    elements: bjtElements(v, { kind: 'npn', Is: 1.4e-14, rc: 1.5, rb: 5, ic: 0.8, ib: 0.2, pmax: 0.5 }),
  }),
  build(k) {
    const g = k.group(),
      T = k.T;
    for (const [x, y] of Object.values(METAL_PINS))
      L.leg(
        k,
        [
          [x, y, 4],
          [x * 0.3, 0, 14],
          [x * 0.3, 0, 22],
        ],
        { to: g, radius: 1.2 },
      );
    const can = L.material('#c3c9d0', 'metal', { roughness: 0.3 });
    const flange = new T.CylinderGeometry(20, 20, 4, 48).rotateX(Math.PI / 2);
    L.put(k, flange, can, { at: [0, 0, 21], to: g });
    const body = new T.CylinderGeometry(16, 16.5, 22, 48).rotateX(Math.PI / 2);
    L.put(k, body, can, { at: [0, 0, 34], to: g });
    // Lingueta a 45° do emissor, do lado oposto à base.
    L.put(k, new T.BoxGeometry(9, 6, 4), can, { at: [-15.5, 15.5, 21], rot: [0, 0, -Math.PI / 4], to: g });
    L.decal(
      k,
      'elx-2n2222',
      26,
      18,
      (ctx, W, H) => {
        ctx.fillStyle = '#23262c';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.font = `700 ${H * 0.36}px ui-monospace, monospace`;
        ctx.fillText('2N2222A', W / 2, H * 0.34, W * 0.96);
        ctx.fillText('NW 26', W / 2, H * 0.74, W * 0.8);
      },
      { at: [0, 0, 45.2], to: g },
    );
    L.contactShadow(k, 40, 40, { to: g });
    return damage(k, g, null, [0, 0, 48]);
  },
};

/* ================= MOSFET ================= */

// vth em módulo; k em A/V² (Id = k/2·(Vgs − vth)²); rd completa o RDS(on) do datasheet.
const MOSFETS = {
  '2n7000': { code: '2N7000', vth: 2.1, k: 0.15, rd: 1, imax: 0.5, pmax: 0.4, pins: 'S · G · D', on: '1,8 Ω' },
  irf540n: { code: 'IRF540N', vth: 3, k: 14, rd: 0.03, imax: 33, pmax: 2, big: 60, pins: 'G · D · S', on: '40 mΩ' },
  bs250: { code: 'BS250P', vth: 2.2, k: 0.05, rd: 5, imax: 0.23, pmax: 0.7, pins: 'D · G · S', on: '7,6 Ω' },
  irf9540n: { code: 'IRF9540N', vth: 3, k: 1.3, rd: 0.01, imax: 23, pmax: 2, big: 50, pins: 'G · D · S', on: '120 mΩ' },
};
function mosfetPins(model) {
  if (model === '2n7000') return inline('s', 'g', 'd');
  if (model === 'bs250') return inline('d', 'g', 's');
  return inline('g', 'd', 's');
}

function mosfet(id, name, kind, models, words) {
  const sign = kind === 'nmos' ? 1 : -1;
  const pick = (v) => (models.includes(v.modelo) ? v.modelo : models[0]);
  return {
    id,
    name,
    words,
    icon: 'M2 16h6M8 7v10M12 5v4M12 10v4M12 15v4M12 7h6V2M12 17h6v5M12 12h6v5',
    params: [
      { key: 'modelo', label: 'Modelo', value: models[0], options: models.map((m) => [m, MOSFETS[m].code]) },
      {
        key: 'dissipador',
        label: 'Dissipador',
        value: false,
        when: (v) => !!MOSFETS[pick(v)].big,
      },
    ],
    readings(v, state) {
      const m = MOSFETS[pick(v)];
      if (!state)
        return [
          [`|Vth| (limiar)`, `${k3(m.vth)} V`],
          ['RDS(on) com |Vgs| = 10 V', m.on],
          ['Pinos (frente)', m.pins],
          ['P máx.', `${k3(m.big && v.dissipador ? m.big : m.pmax)} W`],
        ];
      const vgs = sign * (state.v.g - state.v.s),
        vds = sign * (state.v.d - state.v.s),
        id_ = sign * state.i.rd;
      const region =
        vds < -0.3
          ? 'reversa (diodo de corpo)'
          : vgs <= m.vth
            ? 'corte'
            : vds < vgs - m.vth
              ? 'ôhmica (triodo)'
              : 'saturação';
      return [
        [sign > 0 ? 'Vgs' : 'Vsg', volt(vgs)],
        [sign > 0 ? 'Vds' : 'Vsd', volt(vds)],
        ['Corrente de dreno', amp(id_)],
        ['Potência', watt(state.p.q + state.p.rd)],
        burnt(state) ? DAMAGED : ['Região', region],
      ];
    },
    model:
      'Lei quadrática Id = k/2·(Vgs − Vth)², com diodo de corpo e resistência de dreno. Porta ideal: sem capacitância nem ruptura de óxido.',
    circuit(v) {
      const m = MOSFETS[pick(v)];
      const pmax = m.big && v.dissipador ? m.big : m.pmax;
      return {
        terminals: mosfetPins(pick(v)),
        elements: [
          { id: 'rd', type: 'R', nodes: ['d', 'di'], R: m.rd, imax: m.imax },
          { id: 'q', type: 'M', nodes: ['di', 'g', 's'], kind, vth: m.vth, k: m.k, pmax },
        ],
      };
    },
    build(k, v) {
      const model = pick(v),
        m = MOSFETS[model],
        pins = mosfetPins(model);
      const label = [m.code, 'NW 2652'];
      const node = m.big
        ? L.to220(k, { label, terminals: [pins.g, pins.d, pins.s], heatsink: !!v.dissipador })
        : L.to92(k, { label, terminals: [pins[model === 'bs250' ? 'd' : 's'], pins.g, pins[model === 'bs250' ? 's' : 'd']] });
      return damage(k, node, null, [0, 0, m.big ? 62 : 42]);
    },
  };
}
const nmos = mosfet('elx-mosfet-n', 'MOSFET canal N', 'nmos', ['2n7000', 'irf540n'], 'mosfet nmos canal n 2n7000 irf540 chave');
const pmos = mosfet('elx-mosfet-p', 'MOSFET canal P', 'pmos', ['bs250', 'irf9540n'], 'mosfet pmos canal p bs250 irf9540 chave');

/* ================= Tiristores ================= */

// TO-220. SCR TIC106D: K · A · G. TRIAC BTA06: MT1 · MT2 · G.
const SCR_PINS = inline('k', 'a', 'g');
const TRIAC_PINS = inline('mt1', 'mt2', 'g');

/** Par regenerativo PNP + NPN. `reb` define a corrente de manutenção. */
const latch = (n, anode, cathode, base, reb) => [
  { id: 'reb' + n, type: 'R', nodes: [anode, 'n' + n], R: reb },
  { id: 'qp' + n, type: 'Q', nodes: [base, 'n' + n, anode], kind: 'pnp', beta: 2, Is: 1e-13, pmax: 8 },
  { id: 'qn' + n, type: 'Q', nodes: ['n' + n, base, cathode], kind: 'npn', beta: 100, Is: 1e-13, pmax: 8 },
];

const scr = {
  id: 'elx-scr',
  name: 'SCR TIC106D',
  words: 'scr tiristor tic106 retificador controlado disparo alarme',
  icon: 'M2 12h6M16 12h6M8 6l8 6-8 6zM16 6v12M16 15l4 6',
  params: [],
  readings(v, state) {
    if (!state)
      return [
        ['Pinos (frente)', 'K · A · G'],
        ['Disparo (IGT)', '≈ 0,12 mA'],
        ['Manutenção (IH)', '≈ 4 mA'],
        ['Corrente máx.', '5 A'],
      ];
    const ia = state.i.ra;
    return [
      ['Tensão ânodo-cátodo', volt(state.v.a - state.v.k)],
      ['Corrente de ânodo', amp(ia)],
      ['Corrente de porta', amp(state.i.rg)],
      burnt(state) ? DAMAGED : ['Estado', ia > 1e-3 ? 'conduzindo (travado)' : 'bloqueado'],
    ];
  },
  model:
    'Par PNP-NPN realimentado, com resistores internos que fixam IGT e IH. Continua conduzindo sem porta até a corrente cair abaixo de IH.',
  circuit: () => ({
    terminals: SCR_PINS,
    elements: [
      { id: 'ra', type: 'R', nodes: ['a', 'm'], R: 0.04, imax: 5 },
      // Junção que dá o bloqueio reverso.
      { id: 'db', type: 'D', nodes: ['m', 'e'], Is: 1e-12, n: 1.2 },
      { id: 'rg', type: 'R', nodes: ['g', 'p1'], R: 20, imax: 0.2 },
      { id: 'rgk', type: 'R', nodes: ['p1', 'k'], R: 5600 },
      ...latch(1, 'e', 'k', 'p1', 150),
    ],
  }),
  build(k) {
    const node = L.to220(k, { label: ['TIC106D', 'NW 2652'], terminals: Object.values(SCR_PINS), heatsink: false });
    return damage(k, node, null, [0, 0, 56]);
  },
};

const fast = { type: 'D', Is: 1e-6, n: 1.05 };
const triac = {
  id: 'elx-triac',
  name: 'TRIAC BTA06',
  words: 'triac tiristor bta06 bt136 dimmer corrente alternada',
  icon: 'M2 12h5M17 12h5M7 4v16M17 4v16M7 7l10 3-10 3zM17 14l-10 3 10 3zM17 19l4 4',
  params: [],
  readings(v, state) {
    if (!state)
      return [
        ['Pinos (frente)', 'MT1 · MT2 · G'],
        ['Disparo (IGT)', 'I ≈ 7 · II e III ≈ 25 mA'],
        ['Manutenção (IH)', '≈ 15 mA'],
        ['Corrente máx.', '6 A'],
      ];
    const i = state.i.ra;
    return [
      ['Tensão MT2-MT1', volt(state.v.mt2 - state.v.mt1)],
      ['Corrente principal', amp(i)],
      ['Corrente de porta', amp(state.i.rg)],
      burnt(state) ? DAMAGED : ['Estado', Math.abs(i) > 5e-3 ? 'conduzindo' : 'bloqueado'],
    ];
  },
  model:
    'Dois pares PNP-NPN antiparalelos: dispara com porta positiva (quadrante I) ou negativa (II e III), como o BTA06-600CW, de 3 quadrantes. Sem dv/dt.',
  circuit: () => ({
    terminals: TRIAC_PINS,
    elements: [
      { id: 'ra', type: 'R', nodes: ['mt2', 'm'], R: 0.05, imax: 6 },
      { id: 'rg', type: 'R', nodes: ['g', 'gi'], R: 10, imax: 0.6 },
      { id: 'rgt', type: 'R', nodes: ['gi', 'mt1'], R: 470, pmax: 1 },
      // Sentido MT2 → MT1.
      { id: 'd1', nodes: ['m', 'a1'], ...fast },
      ...latch(1, 'a1', 'mt1', 'p1', 68),
      { id: 'rs1', type: 'R', nodes: ['p1', 'mt1'], R: 150 },
      { id: 'dg', nodes: ['gi', 'p1'], ...fast },
      // Sentido MT1 → MT2.
      { id: 'd2', nodes: ['mt1', 'a2'], ...fast },
      ...latch(2, 'a2', 'm', 'p2', 68),
      { id: 'rs2', type: 'R', nodes: ['p2', 'm'], R: 150 },
      // Porta negativa: base comum que puxa corrente da região N de cada par.
      // O resistor de base deixa a porta descer o bastante para disparar o quadrante III.
      { id: 'rb1', type: 'R', nodes: ['mt1', 'b1'], R: 68 },
      { id: 'rb2', type: 'R', nodes: ['mt1', 'b2'], R: 68 },
      // Limita o disparo do quadrante II para não roubar a corrente do par já travado.
      { id: 'rq', type: 'R', nodes: ['n1', 'c1'], R: 220 },
      { id: 'qg1', type: 'Q', nodes: ['c1', 'b1', 'gi'], kind: 'npn', beta: 5, Is: 1e-13 },
      { id: 'qg2', type: 'Q', nodes: ['n2', 'b2', 'gi'], kind: 'npn', beta: 5, Is: 1e-13 },
    ],
  }),
  build(k) {
    const node = L.to220(k, { label: ['BTA06', '600CW'], terminals: Object.values(TRIAC_PINS), heatsink: false });
    return damage(k, node, null, [0, 0, 56]);
  },
};

export default comLeiturasCA({
  groups: [
    { name: 'Diodos', parts: [retificador, sinal, schottky, zener, ponte] },
    { name: 'LEDs e sensores de luz', parts: [led, rgb, fotodiodo, fototransistor] },
    { name: 'Transistores e tiristores', parts: [bc547, n2222, bc557, nmos, pmos, scr, triac] },
  ],
  scenes: [],
});
