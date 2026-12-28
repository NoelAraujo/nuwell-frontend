// Fontes de energia do laboratório de eletrônica. Contrato em ../../circuits/CONTRATO.md.
// Convenção: saída positiva à direita (x = +50, terminal `pos`) e negativa à esquerda (x = −50, `neg`).
// Os instrumentos de bancada têm os bornes em y = −75; as demais peças, em y = 0.
import { num } from '../kit.js';
import * as L from '../../circuits/look.js';

const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
/** Número com casas fixas e vírgula, para os visores (sem "-0,00"). */
const fix = (x, d = 2) => (Math.abs(x) < 0.5 / 10 ** d ? 0 : x).toFixed(d).replace('.', ',');
const volts = (x) => fix(x) + ' V';
const amps = (x) => (Math.abs(x) < 1 ? num(Math.abs(x) < 5e-7 ? 0 : x * 1000, 3) + ' mA' : num(x, 3) + ' A');
const watts = (x) => (Math.abs(x) < 1 ? num(Math.abs(x) < 5e-7 ? 0 : x * 1000, 3) + ' mW' : num(x, 3) + ' W');
const vab = (s, a = 'pos', b = 'neg') => (s?.v?.[a] ?? 0) - (s?.v?.[b] ?? 0);

/* ---------- Gabinete com bornes frontais ---------- */

const JACK_Y = -75;
const FRONT = -60; // face do gabinete
const PLATE = FRONT - 0.6;
const CONTROL = FRONT - 1.6;

/** Gabinete, avental dos bornes e painel serigrafado. `jacks`: [[x, cor, rótulo]]. */
function bench(k, { w, h, color, key, jacks, paint }) {
  L.instrumentCase(k, { w, d: 110, h, at: [0, FRONT + 55, 0], color });
  L.put(k, new k.T.BoxGeometry(w - 4, 10, 18), L.material('#1f232b', 'plastic'), { at: [0, -63, 9] });
  const top = h,
    bottom = 19,
    cz = (top + bottom) / 2;
  L.faceplate(k, {
    w: w - 10,
    h: top - bottom,
    at: [0, PLATE, cz],
    key,
    screws: false,
    paint: (g) => {
      // `at(z)` converte a altura na bancada para a coordenada do painel.
      const at = (z) => z - cz;
      for (const [x, , label] of jacks) g.text(label, x, at(26), { size: 8 });
      paint(g, at);
    },
  });
  for (const [x, hue] of jacks) L.bananaJack(k, { at: [x, JACK_Y, 4], color: hue });
}

/** Sinaleiro redondo com halo; `.set(bool)`. */
function lamp(k, x, z, color) {
  L.put(k, new k.T.SphereGeometry(3.2, 16, 10), L.material(color, 'gloss'), { at: [x, FRONT - 1, z] });
  const halo = L.glow(k, { at: [x, FRONT - 5, z], color, size: 22, level: 0 });
  return { set: (on) => halo.set(on ? 0.95 : 0) };
}

/** Saída com chave: a fonte liga em um nó interno e a chave leva ao borne. */
const switched = (id, on, from, to) => ({ id, type: 'SW', nodes: [from, to], closed: !!on });

const inLimit = (on, current, limit) => !!on && Math.abs(current) >= limit * 0.995;

/* ---------- Fonte de bancada ---------- */

const fonte = {
  id: 'elx-fonte',
  name: 'Fonte de bancada',
  words: ['fonte', 'alimentação', 'dc', 'cc', 'ajustável', 'regulada', 'limite de corrente', 'bancada'],
  icon: 'M3 5h18v13H3zM6 8h5v3H6zM13 8h5v3h-5zM8.5 13.5v.1M15.5 13.5v.1M7 18v2M17 18v2',
  params: [
    { key: 'tensao', label: 'Tensão', unit: 'V', min: 0, max: 30, step: 0.1, value: 5 },
    { key: 'limite', label: 'Limite de corrente', unit: 'A', min: 0.01, max: 3, step: 0.01, value: 1 },
    { key: 'ligada', label: 'Saída ligada', value: true },
  ],
  circuit: (v) => ({
    terminals: { neg: [-50, JACK_Y, 4], pos: [50, JACK_Y, 4] },
    elements: [
      { id: 'src', type: 'V', nodes: ['int', 'neg'], V: v.ligada ? v.tensao : 0, rs: 0.02, imax: v.limite },
      switched('saida', v.ligada, 'int', 'pos'),
    ],
  }),
  readings(v, state) {
    const u = state ? vab(state) : v.ligada ? v.tensao : 0,
      i = state?.i.src ?? 0;
    return [
      ['Tensão na saída', volts(u)],
      ['Corrente', amps(i)],
      ['Potência entregue', watts(u * i)],
      ['Modo', !v.ligada ? 'saída desligada' : inLimit(v.ligada, i, v.limite) ? 'CC (limitando)' : 'CV'],
    ];
  },
  model:
    'Fonte de tensão com resistência de saída de 0,02 Ω. Ao atingir o limite, passa a fonte de corrente (CC) e a tensão cai.',
  build(k, v) {
    bench(k, {
      w: 200,
      h: 130,
      color: '#3f5573',
      key: 'fonte',
      jacks: [
        [-50, 'black', '−'],
        [50, 'red', '+'],
      ],
      paint: (g, at) => {
        g.text('FONTE DC  0–30 V · 3 A', 0, at(126), { size: 6 });
        g.text('TENSÃO (V)', -48, at(84), { size: 6 });
        g.text('CORRENTE (A)', 48, at(84), { size: 6 });
        g.text('CV', -7, at(75), { size: 5.5 });
        g.text('CC', -7, at(64), { size: 5.5 });
        g.text('SAÍDA', 0, at(57), { size: 5.5 });
      },
    });
    const u = L.lcd(k, { w: 72, h: 25, at: [-48, CONTROL, 106], style: 'led', frame: 4 });
    const i = L.lcd(k, { w: 72, h: 25, at: [48, CONTROL, 106], style: 'led', frame: 4 });
    L.knob(k, { at: [-48, CONTROL, 58], r: 11, value: v.tensao / 30, labels: ['0', '15', '30'] });
    L.knob(k, { at: [48, CONTROL, 58], r: 11, value: v.limite / 3, labels: ['0', '1,5', '3'] });
    L.toggleSwitch(k, { at: [0, CONTROL, 44], on: v.ligada, axis: 'y' });
    const cv = lamp(k, 4, 75, '#2bd66a'),
      cc = lamp(k, 4, 64, '#ff4032');
    const show = (voltage, current) => {
      u.write(fix(voltage));
      i.write(fix(current, 3));
      const limiting = inLimit(v.ligada, current, v.limite);
      cc.set(limiting);
      cv.set(v.ligada && !limiting);
    };
    show(v.ligada ? v.tensao : 0, 0);
    k.onCircuit((s) => show(vab(s), s.i.src ?? 0));
  },
};

/* ---------- Fonte dupla simétrica ---------- */

const dupla = {
  id: 'elx-fonte-dupla',
  name: 'Fonte simétrica',
  words: ['fonte dupla', 'simétrica', '±12', '±15', 'amplificador operacional', 'bancada', 'negativa'],
  icon: 'M3 5h18v13H3zM6 9h4M8 7v4M14 9h4M7 14.5h.1M12 14.5h.1M17 14.5h.1M7 18v2M17 18v2',
  params: [
    { key: 'tensao', label: 'Tensão de cada lado (±)', unit: 'V', min: 0, max: 30, step: 0.1, value: 12 },
    { key: 'limite', label: 'Limite de corrente por lado', unit: 'A', min: 0.01, max: 2, step: 0.01, value: 0.5 },
    { key: 'ligada', label: 'Saída ligada', value: true },
  ],
  circuit(v) {
    const side = { type: 'V', V: v.ligada ? v.tensao : 0, rs: 0.02, imax: v.limite };
    return {
      terminals: { neg: [-50, JACK_Y, 4], com: [0, JACK_Y, 4], pos: [50, JACK_Y, 4] },
      elements: [
        { ...side, id: 'vp', nodes: ['intp', 'com'] },
        { ...side, id: 'vn', nodes: ['com', 'intn'] },
        switched('sp', v.ligada, 'intp', 'pos'),
        switched('sn', v.ligada, 'intn', 'neg'),
      ],
    };
  },
  readings(v, state) {
    const set = v.ligada ? v.tensao : 0,
      ip = state?.i.vp ?? 0,
      iN = state?.i.vn ?? 0,
      cc = [inLimit(v.ligada, ip, v.limite) && '+', inLimit(v.ligada, iN, v.limite) && '−'].filter(Boolean);
    return [
      ['+V (em relação ao comum)', volts(state ? vab(state, 'pos', 'com') : set)],
      ['−V (em relação ao comum)', volts(state ? vab(state, 'neg', 'com') : -set)],
      ['Corrente no lado +', amps(ip)],
      ['Corrente no lado −', amps(iN)],
      ['Modo', !v.ligada ? 'saída desligada' : cc.length ? `CC no lado ${cc.join(' e ')}` : 'CV'],
    ];
  },
  model:
    'Duas fontes em série com o ponto comum (0 V), ajustadas juntas (rastreio), cada uma com seu limite de corrente e 0,02 Ω de saída.',
  build(k, v) {
    bench(k, {
      w: 250,
      h: 130,
      color: '#474d5c',
      key: 'dupla',
      jacks: [
        [-50, 'blue', '−V'],
        [0, 'black', 'COM'],
        [50, 'red', '+V'],
      ],
      paint: (g, at) => {
        g.text('FONTE SIMÉTRICA ±30 V · 2 A', 0, at(126), { size: 6 });
        for (const [x, sign] of [
          [-72, '−'],
          [72, '+'],
        ]) {
          g.text(`${sign} TENSÃO (V)`, x, at(91), { size: 5.5 });
          g.text(`${sign} CORRENTE (A)`, x, at(57), { size: 5.5 });
          g.text('CC', x - 8, at(44), { size: 5.5 });
        }
        g.text('TENSÃO ±', 0, at(82), { size: 5.5 });
        g.text('LIMITE', 0, at(37), { size: 5.5 });
        g.text('SAÍDA', 110, at(52), { size: 5 });
      },
    });
    const screens = [-72, 72].map((x) => [
      L.lcd(k, { w: 66, h: 20, at: [x, CONTROL, 108], style: 'led', frame: 4 }),
      L.lcd(k, { w: 66, h: 20, at: [x, CONTROL, 74], style: 'led', frame: 4 }),
    ]);
    L.knob(k, { at: [0, CONTROL, 104], r: 10, value: v.tensao / 30, labels: ['0', '15', '30'] });
    L.knob(k, { at: [0, CONTROL, 58], r: 9, value: v.limite / 2, labels: ['0', '1', '2'] });
    L.toggleSwitch(k, { at: [110, CONTROL, 36], on: v.ligada, axis: 'y' });
    const lamps = [lamp(k, -70, 44, '#ff4032'), lamp(k, 74, 44, '#ff4032')];
    const show = (un, up, iN, ip) => {
      [
        [un, iN],
        [up, ip],
      ].forEach(([u, i], n) => {
        screens[n][0].write(fix(u));
        screens[n][1].write(fix(i, 3));
        lamps[n].set(inLimit(v.ligada, i, v.limite));
      });
    };
    const set = v.ligada ? v.tensao : 0;
    show(-set, set, 0, 0);
    k.onCircuit((s) => show(vab(s, 'neg', 'com'), vab(s, 'pos', 'com'), s.i.vn ?? 0, s.i.vp ?? 0));
  },
};

/* ---------- Gerador de funções ---------- */

const WAVES = { sine: 'SENOIDE', square: 'QUADRADA', triangle: 'TRIANGULAR' };
const SHAPE = {
  sine: (p) => Math.sin(2 * Math.PI * p),
  square: (p) => (Math.sin(2 * Math.PI * p) >= 0 ? 1 : -1),
  triangle: (p) => (2 / Math.PI) * Math.asin(Math.sin(2 * Math.PI * p)),
};
const RMS = { sine: 1 / Math.SQRT2, square: 1, triangle: 1 / Math.sqrt(3) };
const hertz = (v) => v.freq * Number(v.faixa);
const hzText = (f) => (f >= 1000 ? num(f / 1000, 4) + ' kHz' : num(f, 4) + ' Hz');

const gerador = {
  id: 'elx-gerador',
  name: 'Gerador de funções',
  words: ['gerador de sinal', 'funções', 'senoide', 'quadrada', 'triangular', 'onda', 'frequência', 'sinal', 'áudio'],
  icon: 'M3 5h18v13H3zM6 11c1.3-4 2.7-4 4 0s2.7 4 4 0M17 9v.1M17 13v.1M7 18v2M17 18v2',
  params: [
    {
      key: 'forma',
      label: 'Forma de onda',
      options: [
        ['sine', 'Senoide'],
        ['square', 'Quadrada'],
        ['triangle', 'Triangular'],
      ],
      value: 'sine',
    },
    { key: 'freq', label: 'Frequência', min: 0.1, max: 1000, step: 0.1, value: 1 },
    {
      key: 'faixa',
      label: 'Unidade da frequência',
      options: [
        ['1', 'Hz'],
        ['1000', 'kHz'],
      ],
      value: '1000',
    },
    { key: 'vpp', label: 'Amplitude pico a pico (vazio)', unit: 'V', min: 0, max: 20, step: 0.1, value: 5 },
    { key: 'offset', label: 'Offset (nível CC)', unit: 'V', min: -10, max: 10, step: 0.1, value: 0 },
    { key: 'ligada', label: 'Saída ligada', value: true },
  ],
  circuit: (v) => ({
    terminals: { neg: [-50, JACK_Y, 4], pos: [50, JACK_Y, 4] },
    elements: [
      {
        id: 'src',
        type: 'V',
        nodes: ['int', 'neg'],
        wave: v.ligada ? v.forma : 'dc',
        V: 0,
        amp: v.vpp / 2,
        freq: hertz(v),
        offset: v.offset,
        rs: 50,
      },
      switched('saida', v.ligada, 'int', 'pos'),
    ],
  }),
  readings(v, state) {
    const f = hertz(v),
      vrms = Math.hypot(v.offset, (v.vpp / 2) * RMS[v.forma]);
    return [
      ['Frequência', hzText(f)],
      ['Período', f > 1000 ? num(1e6 / f, 3) + ' µs' : num(1000 / f, 3) + ' ms'],
      ['Valor eficaz em vazio', volts(v.ligada ? vrms : 0)],
      ['Tensão instantânea na saída', volts(vab(state))],
      ['Corrente instantânea', amps(state?.i.src ?? 0)],
    ];
  },
  model:
    'v(t) = offset + (Vpp/2)·forma(2πft), em série com 50 Ω. Com carga R, a saída vale v·R/(R + 50 Ω). Sem limite de banda nem de tempo de subida.',
  build(k, v) {
    bench(k, {
      w: 240,
      h: 130,
      color: '#5a5348',
      key: 'gerador',
      jacks: [
        [-50, 'black', 'GND'],
        [50, 'red', 'SAÍDA 50 Ω'],
      ],
      paint: (g, at) => {
        g.text('GERADOR DE FUNÇÕES  0,1 Hz – 1 MHz', -20, at(126), { size: 6 });
        g.text('FREQUÊNCIA', 72, at(75), { size: 5.5 });
        g.text('AMPLITUDE', 50, at(35), { size: 5 });
        g.text('OFFSET', 95, at(35), { size: 5 });
        g.text('LIGA', -15, at(36), { size: 5.5 });
      },
    });
    k.box(142, 3, 76, '#14161b', { at: [-39, FRONT - 1.5, 86] });
    k.panel(
      134,
      68,
      (ctx, W, H) => {
        const s = W / 134;
        ctx.fillStyle = '#06182b';
        ctx.fillRect(0, 0, W, H);
        const text = (t, x, y, size, color = '#dff1ff', align = 'left') => {
          ctx.font = `700 ${size * s}px ui-monospace, "DejaVu Sans Mono", monospace`;
          ctx.fillStyle = color;
          ctx.textAlign = align;
          ctx.textBaseline = 'middle';
          ctx.fillText(t, x * s, y * s);
        };
        text(hzText(hertz(v)), 4, 8, 11, '#ffe45c');
        text(WAVES[v.forma], 130, 8, 6.5, '#8fd8ff', 'right');
        // Prévia: dois períodos; a linha tracejada é 0 V.
        const mid = 34,
          scale = 15 / Math.max(1, Math.abs(v.offset) + v.vpp / 2);
        ctx.strokeStyle = '#ffffff30';
        ctx.lineWidth = 0.4 * s;
        ctx.strokeRect(4 * s, 17 * s, 126 * s, 34 * s);
        ctx.setLineDash([2 * s, 2 * s]);
        ctx.beginPath();
        ctx.moveTo(4 * s, mid * s);
        ctx.lineTo(130 * s, mid * s);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.strokeStyle = v.ligada ? '#4fe3ff' : '#5c6b7a';
        ctx.lineWidth = 1.1 * s;
        ctx.beginPath();
        for (let n = 0; n <= 400; n++) {
          const y = v.offset + (v.vpp / 2) * SHAPE[v.forma]((n / 200) % 1);
          ctx.lineTo((4 + (126 * n) / 400) * s, (mid - y * scale) * s);
        }
        ctx.stroke();
        text(`${fix(v.vpp)} Vpp`, 4, 57, 6.5);
        text(`OFS ${fix(v.offset)} V`, 130, 57, 6.5, '#dff1ff', 'right');
        text('Z SAÍDA 50 Ω', 4, 64.5, 4.8, '#9bb6cc');
        text(v.ligada ? 'SAÍDA LIGADA' : 'SAÍDA DESLIGADA', 130, 64.5, 4.8, v.ligada ? '#5dff9a' : '#ff8a7a', 'right');
      },
      { at: [-39, FRONT - 3.3, 86], density: 6, background: '#06182b' },
    );
    L.knob(k, { at: [72, CONTROL, 101], r: 11, value: v.freq / 1000, labels: ['0', '500', '1k'] });
    L.knob(k, { at: [50, CONTROL, 55], r: 8, value: v.vpp / 20, labels: ['0', '20'] });
    L.knob(k, { at: [95, CONTROL, 55], r: 8, value: (v.offset + 10) / 20, labels: ['−', '0', '+'] });
    L.toggleSwitch(k, { at: [3, CONTROL, 36], on: v.ligada, axis: 'y' });
    lamp(k, 17, 36, '#2bd66a').set(v.ligada);
  },
};

/* ---------- Pilhas e baterias ---------- */

const CHEMISTRY = {
  alcalina: { name: 'Alcalina', emf: (c) => 1.0 + 0.59 * c ** 0.4, r: 0.15, r9: 1.7, cells9: 6 },
  zinco: { name: 'Zinco-carbono', emf: (c) => 0.9 + 0.68 * c ** 0.6, r: 0.5, r9: 10, cells9: 6 },
  nimh: { name: 'NiMH recarregável', emf: (c) => 1.05 + 0.35 * c ** 0.15, r: 0.03, r9: 0.8, cells9: 7 },
};
const chemistryParams = [
  {
    key: 'quimica',
    label: 'Tipo',
    options: Object.entries(CHEMISTRY).map(([id, c]) => [id, c.name]),
    value: 'alcalina',
  },
  { key: 'carga', label: 'Carga restante', unit: '%', min: 0, max: 100, step: 1, value: 100 },
];
/** f.e.m. e resistência interna de uma célula: a resistência sobe quando a carga acaba. */
function cell(v) {
  const c = CHEMISTRY[v.quimica],
    q = clamp(v.carga / 100, 0, 1),
    wear = 1 + 2 * (1 - q) ** 2;
  return { E: c.emf(q), r: c.r * wear, wear, c };
}
function nineVolt(v) {
  const { c, wear, E } = cell(v);
  return { E: E * c.cells9, r: c.r9 * wear };
}
const source = (E, r) => ({
  terminals: { neg: [-50, 0, 4], pos: [50, 0, 4] },
  elements: [{ id: 'src', type: 'V', nodes: ['pos', 'neg'], V: E, rs: r }],
});
function batteryReadings({ E, r }, state) {
  const i = state?.i.src ?? 0,
    u = state ? vab(state) : E;
  return [
    ['f.e.m. (em vazio)', volts(E)],
    ['Resistência interna', num(r, 3) + ' Ω'],
    ['Tensão nos terminais', volts(u)],
    ['Corrente', amps(i)],
    ['Perda interna (r·i²)', watts(r * i * i)],
  ];
}
const batteryModel =
  'U = E − r·i, com E e r aproximadas conforme o tipo e a carga. A descarga ao longo do tempo não é simulada.';
/** Halo de aquecimento quando a perda interna fica alta (curto-circuito). */
function overheating(k, at, r) {
  const halo = L.glow(k, { at, color: '#ff6a12', size: 80, level: 0 });
  k.onCircuit((s) => halo.set(clamp((r * (s.i.src ?? 0) ** 2 - 2) / 8, 0, 0.8)));
}

const SLEEVES = {
  alcalina: ['#22252b', '#c8862e', '#f4ead2', 'ALCALINA'],
  zinco: ['#b32b22', '#e8e4da', '#fff6e8', 'ZINCO-CARBONO'],
  nimh: ['#1f6a48', '#c9d2d6', '#eefaf2', 'Ni-MH 2000 mAh'],
};
/** Pilha AA deitada ao longo de x, de comprimento 64 (mais o ressalto). `dir` = lado do positivo. */
function aaCell(k, { at, dir = 1, r = 11, quimica = 'alcalina' }) {
  const [body, band, ink, text] = SLEEVES[quimica];
  const map = L.texture(`aa:${quimica}`, 512, 512, (ctx, W, H) => {
    ctx.fillStyle = body;
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = band; // faixa colorida no lado positivo
    ctx.fillRect(0, 0, W, H * 0.24);
    // u = 0,25 é a frente; o topo da textura é o lado positivo.
    for (const u of [0.17, 0.67]) {
      ctx.save();
      ctx.translate(u * W, H * 0.6);
      ctx.rotate(-Math.PI / 2);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = ink;
      ctx.font = '700 50px system-ui, sans-serif';
      ctx.fillText('AA 1,5 V'.replace('1,5', quimica === 'nimh' ? '1,2' : '1,5'), 0, -28, H * 0.66);
      ctx.font = '600 30px system-ui, sans-serif';
      ctx.fillText(text, 0, 28, H * 0.66);
      ctx.restore();
    }
    ctx.fillStyle = body;
    ctx.font = '800 80px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (let n = 0; n < 4; n++) ctx.fillText('+', (n / 4 + 0.17) * W, H * 0.12);
  });
  const g = new k.T.Group();
  g.position.set(...at);
  if (dir < 0) g.rotation.z = Math.PI;
  k.root.add(g);
  const tube = (radius, length) => new k.T.CylinderGeometry(radius, radius, length, 32).rotateZ(-Math.PI / 2);
  L.put(k, tube(r, 62), L.material('#ffffff', 'gloss', { map }), { to: g });
  const metal = () => L.material('#c9ced5', 'metal', { roughness: 0.25 });
  L.put(k, tube(r * 0.82, 1.2), metal(), { at: [-31.4, 0, 0], to: g });
  L.put(k, tube(r * 0.86, 1), metal(), { at: [31.3, 0, 0], to: g });
  L.put(k, tube(r * 0.33, 4), metal(), { at: [33.5, 0, 0], to: g });
  return g;
}

/** Rabicho vermelho/preto de (±x, y, z) até o terminal. */
function pigtail(k, sign, path) {
  L.lead(k, [...path, [sign * 50, 0, 4]], { radius: 1.8, color: sign > 0 ? '#d42a25' : '#1b1d22', bend: 6 });
  L.pad(k, [sign * 50, 0, 4]);
}

const pilha = {
  id: 'elx-pilha',
  name: 'Pilha AA',
  words: ['pilha', 'aa', 'célula', '1,5 v', 'bateria'],
  icon: 'M4 8h14v8H4zM18 10.5h2v3h-2M14 10v4M12 12h4M6 12h3',
  params: chemistryParams,
  circuit: (v) => {
    const { E, r } = cell(v);
    return source(E, r);
  },
  readings: (v, state) => batteryReadings(cell(v), state),
  model: batteryModel,
  build(k, v) {
    aaCell(k, { at: [0, 0, 12], quimica: v.quimica });
    for (const s of [-1, 1]) {
      // Lâmina de contato apoiada em cada polo.
      const x = s > 0 ? 36.8 : -33.3;
      L.put(k, new k.T.BoxGeometry(1.8, 9, 16), L.material('#c9ced5', 'metal'), { at: [x, 0, 10] });
      pigtail(k, s, [
        [x, 0, 6],
        [s * 42, 0, 4],
      ]);
    }
    L.contactShadow(k, 66, 22);
    overheating(k, [0, -14, 14], cell(v).r);
  },
};

function pack(v) {
  const { E, r } = cell(v),
    n = v.quantidade;
  return v.arranjo === 'serie' ? { E: n * E, r: n * r } : { E, r: r / n };
}
const pilhas = {
  id: 'elx-pilhas',
  name: 'Associação de pilhas',
  words: ['suporte de pilhas', 'série', 'paralelo', 'bateria', 'associação', 'porta-pilhas'],
  icon: 'M3 4h18v16H3zM6 8h11M6 12h11M6 16h11M18 8h.1M18 12h.1M18 16h.1',
  params: [
    { key: 'quantidade', label: 'Número de pilhas', min: 2, max: 6, step: 1, value: 4 },
    {
      key: 'arranjo',
      label: 'Associação',
      options: [
        ['serie', 'Série'],
        ['paralelo', 'Paralelo'],
      ],
      value: 'serie',
    },
    ...chemistryParams,
  ],
  circuit: (v) => {
    const { E, r } = pack(v);
    return source(E, r);
  },
  readings: (v, state) => batteryReadings(pack(v), state),
  model: (v) =>
    (v.arranjo === 'serie' ? 'Série: E = n·E₁ e r = n·r₁.' : 'Paralelo: E = E₁ e r = r₁/n.') +
    ' Pilhas idênticas; U = E − r·i.',
  build(k, v) {
    const n = v.quantidade,
      pitch = 20,
      half = (n * pitch) / 2,
      series = v.arranjo === 'serie',
      plastic = () => L.material('#1d2026', 'plastic'),
      brass = () => L.material('#cbd1d8', 'metal');
    const box = (w, d, h, at, mat) => L.put(k, new k.T.BoxGeometry(w, d, h), mat, { at });
    box(82, n * pitch + 6, 4, [0, 0, 2], plastic());
    for (const s of [-1, 1]) box(4, n * pitch + 6, 17, [s * 39, 0, 10.5], plastic());
    for (const s of [-1, 1]) box(82, 3, 13, [0, s * (half + 1.5), 8.5], plastic());
    for (let i = 0; i < n; i++) {
      const y = -half + pitch * (i + 0.5),
        dir = series && i % 2 ? -1 : 1;
      aaCell(k, { at: [-dir, y, 13], dir, r: 9, quimica: v.quimica });
      for (const s of [-1, 1]) box(1.5, 8, 12, [s * 36.2, y, 13], brass());
      // Ligações em série: uma ponte em cada extremidade, alternada.
      if (series && i < n - 1) box(2, pitch, 4, [(i % 2 ? -1 : 1) * 39, y + pitch / 2, 20], brass());
    }
    if (!series) for (const s of [-1, 1]) box(2, (n - 1) * pitch + 4, 4, [s * 39, 0, 20], brass());
    // Saídas: em série, o negativo sai da primeira pilha e o positivo da última.
    const first = -half + pitch / 2,
      lastDir = series && (n - 1) % 2 ? -1 : 1,
      last = series ? -first : first;
    pigtail(k, -1, [
      [-39, first, 19],
      [-46, first, 14],
    ]);
    // Número par em série: o positivo termina à esquerda e um fio passa por baixo até a direita.
    if (lastDir < 0)
      L.lead(
        k,
        [
          [-39, last, 19],
          [-39, half + 6, 19],
          [43, half + 6, 14],
          [46, 0, 6],
          [50, 0, 4],
        ],
        { radius: 1.8, color: '#d42a25', bend: 6 },
      );
    if (lastDir < 0) L.pad(k, [50, 0, 4]);
    else
      pigtail(k, 1, [
        [39, last, 19],
        [46, last, 14],
      ]);
    L.contactShadow(k, 82, n * pitch + 6);
    overheating(k, [0, -half - 8, 16], pack(v).r);
  },
};

const bateria = {
  id: 'elx-bateria9',
  name: 'Bateria 9 V',
  words: ['bateria', '9v', 'pp3', '6lr61', 'quadrada'],
  icon: 'M7 8h10v13H7zM9 5h2v3H9zM13 4h3v4h-3zM12 12v5M9.5 14.5h5',
  params: chemistryParams,
  circuit: (v) => {
    const { E, r } = nineVolt(v);
    return source(E, r);
  },
  readings: (v, state) => batteryReadings(nineVolt(v), state),
  model: batteryModel,
  build(k, v) {
    const [body, band, ink, text] = SLEEVES[v.quimica];
    k.box(46, 27, 72, body, { at: [0, 6, 36], round: 3.5 });
    k.box(46.4, 27.4, 5, '#c9ced5', { at: [0, 6, 72], look: 'metal' });
    L.decal(
      k,
      `bateria9:${v.quimica}`,
      40,
      62,
      (ctx, W, H) => {
        ctx.fillStyle = band;
        ctx.fillRect(0, 0, W, H * 0.3);
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = body;
        ctx.font = `800 ${H * 0.16}px system-ui, sans-serif`;
        ctx.fillText(v.quimica === 'nimh' ? '8,4 V' : '9 V', W / 2, H * 0.16);
        ctx.fillStyle = ink;
        ctx.font = `700 ${H * 0.075}px system-ui, sans-serif`;
        ctx.fillText(text, W / 2, H * 0.5, W * 0.94);
        ctx.fillText(v.quimica === 'nimh' ? '7H-R22' : v.quimica === 'zinco' ? '6F22' : '6LR61', W / 2, H * 0.64);
        ctx.font = `800 ${H * 0.11}px system-ui, sans-serif`;
        ctx.fillText('−', W * 0.22, H * 0.86);
        ctx.fillText('+', W * 0.78, H * 0.86);
      },
      { at: [0, -7.7, 37], face: 'front' },
    );
    // Encaixes: o macho (pequeno) é o positivo; a fêmea (sextavada) é o negativo.
    const metal = () => L.material('#cbd1d8', 'metal', { roughness: 0.25 });
    const post = (r, h, sides) => new k.T.CylinderGeometry(r, r, h, sides).rotateX(Math.PI / 2);
    L.put(k, post(8, 5, 6), metal(), { at: [-11, 6, 77] });
    L.put(k, post(5.5, 6, 24), metal(), { at: [11, 6, 77.5] });
    for (const s of [-1, 1]) {
      L.lead(
        k,
        [
          [s * 11, 6, 80],
          [s * 11, 6, 86],
          [s * 34, 3, 82],
          [s * 36, 0, 30],
          [s * 50, 0, 4],
        ],
        { radius: 2, color: s > 0 ? '#d42a25' : '#1b1d22', bend: 14 },
      );
      L.pad(k, [s * 50, 0, 4]);
    }
    L.contactShadow(k, 46, 27, { at: [0, 6, 0] });
    overheating(k, [0, -12, 40], nineVolt(v).r);
  },
};

/* ---------- Tomada e transformador ---------- */

/** Secundário: em vazio 10 % acima do nominal; a resistência dos enrolamentos dá a queda até o nominal. */
function secondary(v) {
  const vn = Number(v.tensao),
    In = Number(v.corrente);
  return { vn, In, vazio: 1.1 * vn, r: (0.1 * vn) / In, fuse: 1.5 * In };
}
const trafo = {
  id: 'elx-transformador-tomada',
  name: 'Transformador AC',
  words: ['tomada', 'transformador', 'rede', 'ac', 'ca', 'alternada', '60 hz', 'secundário', 'derivação central'],
  icon: 'M3 6v12M8 6c4 0 4 4 0 4 4 0 4 4 0 4 4 0 4 4 0 4M12 4v16M19 6c-4 0-4 4 0 4-4 0-4 4 0 4-4 0-4 4 0 4',
  params: [
    {
      key: 'tensao',
      label: 'Secundário (eficaz, total)',
      options: ['6', '9', '12', '15', '24'].map((x) => [x, x + ' V']),
      value: '12',
    },
    {
      key: 'corrente',
      label: 'Corrente nominal',
      options: [
        ['0.3', '300 mA'],
        ['0.5', '500 mA'],
        ['1', '1 A'],
        ['2', '2 A'],
      ],
      value: '1',
    },
    { key: 'central', label: 'Derivação central', value: false },
    { key: 'ligada', label: 'Ligado na tomada', value: true },
  ],
  circuit(v) {
    const { vazio, r, fuse } = secondary(v),
      parts = v.central ? 2 : 1;
    const winding = {
      type: 'V',
      wave: v.ligada ? 'sine' : 'dc',
      V: 0,
      amp: (vazio * Math.SQRT2) / parts,
      freq: 60,
      rs: r / parts,
    };
    const terminals = { neg: [-50, -50, 4], pos: [50, -50, 4] };
    if (v.central) terminals.ct = [0, -50, 4];
    return {
      terminals,
      elements: [
        { ...winding, id: 'src', nodes: ['int', v.central ? 'ct' : 'neg'] },
        ...(v.central ? [{ ...winding, id: 'src2', nodes: ['ct', 'neg'] }] : []),
        { id: 'fusivel', type: 'R', nodes: ['int', 'pos'], R: 0.05, imax: fuse },
      ],
    };
  },
  readings(v, state) {
    const { vn, vazio, fuse, In } = secondary(v);
    return [
      ['Nominal (eficaz)', v.central ? `${num(vn / 2)} + ${num(vn / 2)} V` : volts(vn)],
      ['Pico em vazio', volts(v.ligada ? vazio * Math.SQRT2 : 0)],
      ['Tensão instantânea', volts(vab(state))],
      ['Corrente instantânea', amps(state?.i.fusivel ?? 0)],
      ['Fusível', state?.burnt?.fusivel ? 'queimado' : `íntegro (${num(In)} A nom., ~${num(fuse * 1.1, 2)} A ef.)`],
    ];
  },
  model:
    'Secundário como fonte senoidal de 60 Hz com 1,1·Vn em vazio e r = 0,1·Vn/In, isolada da rede. O fusível abre com sobrecorrente mantida; o primário não é simulado.',
  build(k, v) {
    const { vn, In, fuse } = secondary(v);
    k.box(170, 130, 6, '#b7b2a4', { at: [0, 2, 3] });
    // Núcleo EI: pilha de chapas.
    for (let i = 0; i < 11; i++)
      k.box(86, 3.6, 66, i % 2 ? '#4a515c' : '#636b78', { at: [-12, -2 + i * 4, 39], look: 'metal', round: 0.6 });
    // Bobina: atravessa o núcleo e sobressai à frente e atrás, com o cobre à mostra e fita isolante no meio.
    k.box(46, 62, 32, '#d9a62e', { at: [-12, 18, 30], round: 9 });
    for (const x of [-18.5, -15.5, -12.5, 12.5, 15.5, 18.5])
      L.put(k, new k.T.BoxGeometry(1.9, 63, 33), L.material('#b8602a', 'enamel'), { at: [-12 + x, 18, 30] });
    for (const x of [-58, 34]) k.box(10, 50, 6, '#8d96a5', { at: [x, 18, 9], look: 'metal' });
    // Etiqueta com as tensões.
    const label = v.central ? `${num(vn / 2)}-0-${num(vn / 2)} V~` : `${num(vn)} V~`;
    L.decal(
      k,
      `trafo:${label}:${In}`,
      62,
      22,
      (ctx, W, H) => {
        ctx.fillStyle = '#e9e4d4';
        ctx.fillRect(0, 0, W, H);
        ctx.fillStyle = '#16181d';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.font = `800 ${H * 0.36}px system-ui, sans-serif`;
        ctx.fillText(label, W / 2, H * 0.28, W * 0.94);
        ctx.font = `700 ${H * 0.22}px system-ui, sans-serif`;
        ctx.fillText(`${num(In)} A · 60 Hz`, W / 2, H * 0.62, W * 0.94);
        ctx.fillText('PRI 127/220 V~', W / 2, H * 0.85, W * 0.94);
      },
      { at: [-12, -4.2, 59.5], face: 'front' },
    );
    // Tomada e cabo de rede.
    k.box(34, 14, 44, '#dcd8cc', { at: [62, 58, 28] });
    k.box(20, 12, 24, '#24272d', { at: [62, 47, v.ligada ? 30 : 40], round: 5 });
    k.tube(
      v.ligada
        ? [
            [62, 42, 30],
            [62, 26, 14],
            [38, 30, 30],
            [12, 34, 40],
          ]
        : [
            [62, 42, 40],
            [62, 22, 12],
            [40, 30, 28],
            [12, 34, 40],
          ],
      3.4,
      '#1b1d22',
    );
    // Fusível de vidro em seu suporte, à direita.
    const fusivel = new k.T.Group();
    fusivel.position.set(56, -18, 6);
    k.root.add(fusivel);
    const cylinder = (r, h) => new k.T.CylinderGeometry(r, r, h, 20);
    for (const s of [-1, 1])
      L.put(k, cylinder(5.4, 8), L.material('#c9ced5', 'metal'), { at: [0, s * 13, 9], to: fusivel });
    L.put(
      k,
      cylinder(4.8, 20),
      L.material('#dff2ff', 'gloss', { transparent: true, opacity: 0.35, depthWrite: false }),
      { at: [0, 0, 9], to: fusivel },
    );
    const wire = L.put(k, cylinder(0.7, 22), L.material('#d9dde2', 'metal'), { at: [0, 0, 9], to: fusivel });
    k.box(16, 36, 4, '#1d2026', { at: [56, -18, 8] });
    const fx = L.burnEffect(k, fusivel, { at: [56, -18, 18], radius: 12 });
    for (const [x, hue] of [[-50, 'black'], ...(v.central ? [[0, 'white']] : []), [50, 'red']])
      L.bananaJack(k, { at: [x, -50, 4], color: hue });
    k.box(120, 10, 14, '#1f232b', { at: [0, -40, 8] });
    L.contactShadow(k, 170, 130, { at: [0, 2, 0] });
    k.onCircuit((s) => {
      wire.visible = !s.burnt?.fusivel;
      fx.set(!!s.burnt?.fusivel);
    });
    return (t) => fx.tick(t);
  },
};

/* ---------- Terra ---------- */

const terra = {
  id: 'elx-terra',
  name: 'Terra (GND)',
  words: ['terra', 'gnd', 'massa', 'referência', 'aterramento', '0 v'],
  icon: 'M12 3v9M4 12h16M7 16h10M10 20h4',
  params: [],
  circuit: () => ({ terminals: { a: [0, 0, 4] }, elements: [{ id: 'gnd', type: 'GND', nodes: ['a'] }] }),
  readings: (v, state) => [['Potencial', volts(state?.v.a ?? 0)]],
  model: 'Define a referência de 0 V para as tensões do circuito ligado a este ponto.',
  build(k) {
    k.box(46, 44, 2.4, '#1f7a4a', { at: [0, -15, 1.2], round: 1 });
    const bar = (from, to) => L.lead(k, [from, to], { radius: 2.4, color: '#d4a843' });
    L.leg(k, [[0, 0, 4], [0, -13, 11]], { lift: 11, radius: 2.4, color: '#d4a843' });
    for (const [y, w] of [
      [-13, 34],
      [-22, 22],
      [-31, 10],
    ])
      bar([-w / 2, y, 11], [w / 2, y, 11]);
    L.contactShadow(k, 46, 44, { at: [0, -15, 0], opacity: 0.22 });
  },
};

// Peças de bancada: não se encaixam na protoboard; ligam-se a ela com jumpers.
for (const p of [fonte, dupla, gerador, pilha, pilhas, bateria, trafo]) p.bench = true;

export default {
  groups: [
    { name: 'Fontes de bancada', parts: [fonte, dupla, gerador] },
    { name: 'Pilhas e baterias', parts: [pilha, pilhas, bateria] },
    { name: 'Rede e referência', parts: [trafo, terra] },
  ],
  scenes: [],
};
