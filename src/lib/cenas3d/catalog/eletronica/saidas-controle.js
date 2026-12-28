// Peças de eletrônica: chaves, relé e saídas (luz, som, movimento). Contrato em ../../circuits/CONTRATO.md.
//
// Motor CC e ventoinha: força contraeletromotriz só com elementos do solver (analogia eletromecânica).
//   J dω/dt = K·i − b·ω   é a mesma equação de   C de/dt = i − e/Rb,   com e = K·ω, C = J/K², Rb = K²/b.
//   Circuito: a ─ R (enrolamento) ─ L ─ [C ∥ Rb] ─ b. A tensão no capacitor é a f.c.e.m.; ω = i(Rb)·Rb/K.
//   Carga viscosa reduz Rb; eixo travado faz Rb ≈ 0. O estado (rotação) passa de um quadro ao outro no capacitor.
//
// Relé: o solver só tem contato fechado quando a bobina conduz (normalmente aberto). O normalmente fechado usa
// um circuito auxiliar interno e isolado: uma fonte alimenta o resistor `sens`; a bobina fecha um curto em
// paralelo com ele; o contato NF é comandado pela corrente de `sens`.
import { T } from '../../three.js';
import * as L from '../../circuits/look.js';
import { comLeiturasCA } from '../../circuits/leituras.js';

const PI = Math.PI;
const TAU = PI * 2;
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const si = (x, unit) => L.si(Math.abs(x) < 1e-7 ? 0 : x, unit);
const drop = (s, a, b) => (s ? s.v[a] - s.v[b] : 0);
const pair = () => ({ a: [-50, 0, 4], b: [50, 0, 4] });

/* ================= Construção comum ================= */

/** Borne de parafuso em latão, com o topo da arruela no ponto elétrico (z = 4). */
function post(k, x, y, to = k.root) {
  const brass = L.material('#d3a53e', 'metal', { roughness: 0.3 });
  L.put(k, new T.CylinderGeometry(7, 7, 2.4, 28).rotateX(PI / 2), brass, { at: [x, y, 4.2], to });
  L.put(k, new T.CylinderGeometry(3.8, 4.6, 3.2, 24).rotateX(PI / 2), brass, { at: [x, y, 6.8], to });
  L.put(k, new T.BoxGeometry(6.4, 1.3, 1), L.material('#4a3812', 'metal'), {
    at: [x, y, 8.6],
    rot: [0, 0, 0.5],
    to,
    shadow: false,
  });
}
/** Duas pernas de x = ±50 (furos da protoboard) até o corpo, que começa em x = ±`inner`, na altura `z`. */
function legs(k, inner, z = 12, to = k.root) {
  for (const s of [-1, 1]) L.leg(k, [[s * 50, 0, 4], [s * (inner - 3), 0, z]], { lift: z, radius: 1.8, to });
}
/** Base isolante de 4 de altura, centrada em (x, y). */
function base(k, w, d, { x = 0, y = 0, color = '#2b303a', kind = 'plastic', to = k.root } = {}) {
  L.put(k, rounded(w, d, 4, 1.6), L.material(color, kind), { at: [x, y, 2], to });
  L.contactShadow(k, w, d, { at: [x, y, 0], to });
}
/** Caixa com os cantos arredondados no plano XY. */
function rounded(w, d, h, r = 3) {
  const s = new T.Shape(),
    x = w / 2,
    y = d / 2;
  s.moveTo(-x + r, -y);
  s.lineTo(x - r, -y);
  s.quadraticCurveTo(x, -y, x, -y + r);
  s.lineTo(x, y - r);
  s.quadraticCurveTo(x, y, x - r, y);
  s.lineTo(-x + r, y);
  s.quadraticCurveTo(-x, y, -x, y - r);
  s.lineTo(-x, -y + r);
  s.quadraticCurveTo(-x, -y, -x + r, -y);
  const g = new T.ExtrudeGeometry(s, { depth: h, bevelEnabled: false, curveSegments: 6 });
  return g.translate(0, 0, -h / 2);
}
const cylZ = (r, h, top = r, sides = 40) => new T.CylinderGeometry(top, r, h, sides).rotateX(PI / 2);
const cylY = (r, h, top = r, sides = 40) => new T.CylinderGeometry(top, r, h, sides);
const cylX = (r, h, sides = 32) => new T.CylinderGeometry(r, r, h, sides).rotateZ(-PI / 2);
const group = (k, at, to = k.root) => {
  const g = new T.Group();
  if (at) g.position.set(...at);
  to.add(g);
  return g;
};

/** Texto impresso. `face: 'front'` fica em pé olhando para −Y. */
function ink(k, text, w, h, at, { color = '#e8ecf2', face = 'top', to } = {}) {
  return L.decal(
    k,
    `saidas:${text}:${w}x${h}:${color}`,
    w,
    h,
    (ctx, W, H) => {
      ctx.fillStyle = color;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      let size = H * 0.8;
      ctx.font = `700 ${size}px system-ui, sans-serif`;
      const wide = ctx.measureText(text).width;
      if (wide > W * 0.95) ctx.font = `700 ${(size *= (W * 0.95) / wide)}px system-ui, sans-serif`;
      ctx.fillText(text, W / 2, H / 2);
    },
    { at, to, face },
  );
}

/* ================= Som (só quando a peça pede) ================= */

let audio = null;
const voices = new WeakMap();
/** Mantém um tom ligado enquanto for chamada; sem chamadas por 250 ms (pausa, peça apagada), silencia. */
function tone(key, freq, level, type = 'sine') {
  const Context = globalThis.AudioContext;
  if (!Context || !(level > 0.001) || !(freq >= 20 && freq <= 16000)) return;
  audio ??= new Context();
  if (audio.state === 'suspended') audio.resume().catch(() => {});
  let voice = voices.get(key);
  if (!voice) {
    const osc = audio.createOscillator(),
      gain = audio.createGain();
    gain.gain.value = 0;
    osc.connect(gain).connect(audio.destination);
    osc.start();
    voice = { osc, gain };
    voices.set(key, voice);
  }
  voice.osc.type = type;
  voice.osc.frequency.setTargetAtTime(freq, audio.currentTime, 0.01);
  voice.gain.gain.setTargetAtTime(Math.min(0.08, level), audio.currentTime, 0.02);
  clearTimeout(voice.timer);
  voice.timer = setTimeout(() => {
    voice.gain.gain.setTargetAtTime(0, audio.currentTime, 0.02);
    voice.osc.stop(audio.currentTime + 0.2);
    voices.delete(key);
  }, 250);
}

/* ================= Chaves ================= */

const contactReadings = (state, id, closed, a, b) => [
  ['Contato', closed ? 'Fechado' : 'Aberto'],
  ['Tensão no contato', si(drop(state, a, b), 'V')],
  ['Corrente', si(state?.i[id] ?? 0, 'A')],
];
const CONTACT_MODEL = 'Contato ideal: 10 mΩ fechado, circuito aberto quando solto; sem repique nem arco.';

const chave = {
  id: 'elx-chave',
  name: 'Chave liga/desliga',
  words: 'interruptor alavanca switch spst',
  icon: 'M3 17h18M6 17v-3h12v3M12 14l5-8',
  params: [{ key: 'ligada', label: 'Ligada', value: false }],
  circuit: (v) => ({ terminals: pair(), elements: [{ id: 'sw', type: 'SW', nodes: ['a', 'b'], closed: !!v.ligada }] }),
  readings: (v, s) => contactReadings(s, 'sw', v.ligada, 'a', 'b'),
  model: CONTACT_MODEL,
  build(k, v) {
    legs(k, 26, 14);
    L.put(k, rounded(56, 34, 16, 5), L.material('#3a404c', 'gloss'), { at: [0, 0, 17] });
    L.contactShadow(k, 60, 40);
    L.toggleSwitch(k, { at: [0, 0, 24], on: !!v.ligada });
    ink(k, 'O', 10, 11, [-19, 0, 25.3]);
    ink(k, 'I', 10, 11, [19, 0, 25.3]);
  },
};

const chaveFaca = {
  id: 'elx-chave-faca',
  name: 'Chave faca',
  words: 'interruptor didático faca lâmina',
  icon: 'M3 18h18M6 18v-3M18 18v-3M6 15l11-9',
  params: [{ key: 'fechada', label: 'Fechada', value: false }],
  circuit: (v) => ({ terminals: pair(), elements: [{ id: 'sw', type: 'SW', nodes: ['a', 'b'], closed: !!v.fechada }] }),
  readings: (v, s) => contactReadings(s, 'sw', v.fechada, 'a', 'b'),
  model: CONTACT_MODEL,
  build(k, v) {
    L.knifeSwitch(k, { closed: !!v.fechada });
  },
};

function button(nc) {
  return {
    id: nc ? 'elx-botao-nf' : 'elx-botao',
    name: nc ? 'Botão NF' : 'Botão NA',
    words: `botão pulsante push button campainha normalmente ${nc ? 'fechado' : 'aberto'}`,
    icon: nc ? 'M4 16h16M7 16v-3M17 16v-3M6 13h12M12 13V6M9 6h6' : 'M4 18h16M7 18v-3M17 18v-3M6 11h12M12 11V5M9 5h6',
    params: [{ key: 'apertado', label: 'Apertado', value: false }],
    circuit: (v) => ({
      terminals: pair(),
      elements: [{ id: 'sw', type: 'SW', nodes: ['a', 'b'], closed: nc ? !v.apertado : !!v.apertado }],
    }),
    readings: (v, s) => contactReadings(s, 'sw', nc ? !v.apertado : v.apertado, 'a', 'b'),
    model: `Pulsante normalmente ${nc ? 'fechado' : 'aberto'}; o aperto é o parâmetro (use etapas para mostrar). ${CONTACT_MODEL}`,
    build(k, v) {
      legs(k, 22, 13);
      L.put(k, rounded(40, 40, 13, 4), L.material('#23262d', 'plastic'), { at: [0, 0, 13.5] });
      L.contactShadow(k, 44, 44);
      L.pushButton(k, { at: [0, 0, 19], pressed: !!v.apertado, color: nc ? 'red' : 'green', r: 12 });
      ink(k, nc ? 'NF' : 'NA', 16, 8, [0, -16.5, 20.4]);
    },
  };
}

const spdt = {
  id: 'elx-spdt',
  name: 'Chave duas posições',
  words: 'spdt reversora paralela three way hotel seletora',
  icon: 'M3 12h5M8 12l9-5M17 7h4M17 17h4',
  params: [
    {
      key: 'posicao',
      label: 'Posição',
      options: [
        ['1', 'Saída 1'],
        ['0', 'Centro (desligada)'],
        ['2', 'Saída 2'],
      ],
      value: '1',
    },
  ],
  circuit: (v) => ({
    terminals: { s1: [-25, 0, 4], c: [0, 0, 4], s2: [25, 0, 4] },
    elements: [
      { id: 'um', type: 'SW', nodes: ['c', 's1'], closed: v.posicao === '1' },
      { id: 'dois', type: 'SW', nodes: ['c', 's2'], closed: v.posicao === '2' },
    ],
  }),
  readings: (v, s) => [
    ['Comum ligado a', { 0: 'nenhuma saída', 1: 'saída 1', 2: 'saída 2' }[v.posicao]],
    ['Corrente na saída 1', si(s?.i.um ?? 0, 'A')],
    ['Corrente na saída 2', si(s?.i.dois ?? 0, 'A')],
  ],
  model: 'Um polo, duas posições, com centro desligado. Contatos ideais de 10 mΩ, sem repique.',
  build(k, v) {
    for (const x of [-25, 0, 25]) L.leg(k, [[x, 0, 4], [x * 0.8, 0, 16]], { lift: 12, radius: 1.8 });
    L.put(k, rounded(62, 30, 16, 4), L.material('#1f5a8a', 'gloss'), { at: [0, 0, 22] });
    L.contactShadow(k, 62, 34);
    // A alavanca inclina para o lado da saída escolhida (esquerda = saída 1).
    const sw = L.toggleSwitch(k, { at: [0, 0, 30], on: v.posicao === '2' });
    if (v.posicao === '0') sw.children.at(-1).rotation.set(0, 0, 0);
    ink(k, '1', 10, 10, [-22, 0, 30.4]);
    ink(k, '2', 10, 10, [22, 0, 30.4]);
    ink(k, 'C', 9, 9, [0, -13, 30.4]);
  },
};

const dipX = (n, i) => -25 * (n / 2) + 25 * i;
const dip = {
  id: 'elx-dip',
  name: 'DIP switch',
  words: 'chaves endereço configuração microchaves',
  icon: 'M3 6h18v12H3zM7 9v6M11 9v6M15 9v6M6 11h2M10 13h2M14 11h2',
  params: [
    {
      key: 'n',
      label: 'Chaves',
      options: [
        ['4', '4 chaves'],
        ['8', '8 chaves'],
      ],
      value: '4',
    },
    ...Array.from({ length: 8 }, (_, i) => ({
      key: 's' + (i + 1),
      label: `Chave ${i + 1} ligada`,
      value: false,
      when: (v) => i < +v.n,
    })),
  ],
  circuit(v) {
    const terminals = {},
      elements = [];
    for (let i = 0; i < +v.n; i++) {
      const j = i + 1,
        x = dipX(+v.n, i);
      terminals['a' + j] = [x, -50, 4];
      terminals['b' + j] = [x, 50, 4];
      elements.push({ id: 's' + j, type: 'SW', nodes: ['a' + j, 'b' + j], closed: !!v['s' + j] });
    }
    return { terminals, elements };
  },
  readings(v, s) {
    const n = +v.n,
      ids = Array.from({ length: n }, (_, i) => 's' + (i + 1));
    return [
      ['Código (1 → ' + n + ')', ids.map((id) => (v[id] ? '1' : '0')).join('')],
      ['Ligadas', `${ids.filter((id) => v[id]).length} de ${n}`],
      ['Soma das correntes', si(ids.reduce((sum, id) => sum + Math.abs(s?.i[id] ?? 0), 0), 'A')],
    ];
  },
  model: 'Chaves independentes, pino da frente ao de trás. Ligada (ON) com a alavanca para o fundo; 10 mΩ fechada.',
  build(k, v) {
    const n = +v.n,
      w = n * 25,
      cx = -12.5;
    L.put(k, rounded(w, 62, 16, 3), L.material('#b4231f', 'gloss'), { at: [cx, 0, 13] });
    L.contactShadow(k, w, 70, { at: [cx, 0, 0] });
    for (let i = 0; i < n; i++) {
      const x = dipX(n, i),
        on = !!v['s' + (i + 1)];
      for (const s of [-1, 1]) {
        L.leg(k, [[x, s * 50, 4], [x, s * 29, 12]], { lift: 12, radius: 1.8, bend: 3 });
      }
      L.put(k, rounded(12, 34, 1, 2), L.material('#2a0d0c', 'rubber'), { at: [x, 0, 21.2], shadow: false });
      L.put(k, rounded(10, 15, 7, 2), L.material('#eceae4', 'plastic'), { at: [x, on ? 9 : -9, 24] });
      ink(k, String(i + 1), 10, 8, [x, -25, 21.4]);
    }
    ink(k, 'ON ▲', 24, 8, [dipX(n, 0) + 4, 25, 21.4]);
  },
};

/* ================= Relé ================= */

const COILS = { 5: 70, 6: 100, 12: 400 };
const rele = {
  id: 'elx-rele',
  // O corpo taparia os furos das próprias tiras: liga-se por jumpers.
  bench: true,
  name: 'Relé',
  words: 'relay bobina contator eletromagnético na nf',
  icon: 'M3 4h18v16H3zM7 8v8M7 9l3 1.5-3 1.5 3 1.5M13 16l5-7M13 16h-2M18 9h1',
  params: [
    {
      key: 'bobina',
      label: 'Bobina',
      options: [
        ['5', '5 V · 70 Ω'],
        ['6', '6 V · 100 Ω'],
        ['12', '12 V · 400 Ω'],
      ],
      value: '5',
    },
  ],
  circuit(v) {
    const R = COILS[v.bobina],
      vn = +v.bobina;
    const lim = { pickup: (0.7 * vn) / R, drop: (0.25 * vn) / R };
    return {
      // Pinos em linha, um por coluna da protoboard: bobina à esquerda, contatos à direita.
      terminals: {
        bp: [-50, 0, 4],
        bn: [-25, 0, 4],
        nf: [0, 0, 4],
        com: [25, 0, 4],
        na: [50, 0, 4],
      },
      elements: [
        { id: 'r', type: 'R', nodes: ['bp', 'm'], R, pmax: (2.2 * vn * vn) / R },
        { id: 'bobina', type: 'L', nodes: ['m', 'bn'], L: R * 1e-3 },
        { id: 'na', type: 'SW', nodes: ['com', 'na'], controlledBy: 'bobina', imax: 10, ...lim },
        // Auxiliar interno do contato NF (ver o cabeçalho).
        { id: 'vaux', type: 'V', nodes: ['x1', 'x0'], V: 5 },
        { id: 'raux', type: 'R', nodes: ['x1', 'y'], R: 1000 },
        { id: 'sens', type: 'R', nodes: ['y', 'x0'], R: 1000 },
        { id: 'curto', type: 'SW', nodes: ['y', 'x0'], controlledBy: 'bobina', ...lim },
        { id: 'nf', type: 'SW', nodes: ['com', 'nf'], controlledBy: 'sens', pickup: 1e-3, drop: 8e-4, imax: 10 },
      ],
    };
  },
  readings(v, s) {
    const vn = +v.bobina,
      on = !!s && Math.abs(s.i.sens) < 1e-3;
    return [
      ['Armadura', on ? 'Atraída (COM–NA)' : 'Em repouso (COM–NF)'],
      ['Corrente na bobina', si(s?.i.bobina ?? 0, 'A')],
      ['Atraca com', si((0.7 * vn) / COILS[v.bobina], 'A')],
      ['Solta abaixo de', si((0.25 * vn) / COILS[v.bobina], 'A')],
      ['Corrente no contato', si(on ? (s?.i.na ?? 0) : (s?.i.nf ?? 0), 'A')],
    ];
  },
  model: (v) =>
    `Bobina de ${COILS[v.bobina]} Ω em série com ${COILS[v.bobina]} mH, atraca a 70 % e solta a 25 % da tensão nominal. Contatos até 10 A, isolados da bobina, sem repique.`,
  build(k, v) {
    const copper = L.material('#c9773f', 'metal', { roughness: 0.42 }),
      steel = L.material('#aab2bc', 'brushed'),
      brass = L.material('#d3a53e', 'metal'),
      black = L.material('#181a20', 'plastic');
    for (const [x, name] of [
      [-50, '+'],
      [-25, '−'],
      [0, 'NF'],
      [25, 'COM'],
      [50, 'NA'],
    ]) {
      L.leg(k, [[x, 0, 4], [x, 14, 13]], { lift: 13, radius: 1.8 });
      ink(k, name, 20, 9, [x, -12, 4.3]);
    }
    // O corpo fica atrás da fileira de pinos.
    const g = group(k, [0, 42, 8]);
    L.put(k, rounded(120, 62, 4, 3), L.material('#14633f', 'gloss'), { at: [0, 0, 2], to: g });
    L.contactShadow(k, 120, 66, { at: [0, 42, 0] });
    // Base moldada e bobina em pé com núcleo.
    L.put(k, rounded(66, 56, 5, 3), black, { at: [0, 0, 6.5], to: g });
    for (const z of [12, 44]) L.put(k, cylZ(19, 3), black, { at: [-12, 0, z], to: g });
    L.put(k, cylZ(16, 29), copper, { at: [-12, 0, 28], to: g });
    for (let i = 0; i < 17; i++)
      L.put(k, new T.TorusGeometry(16.1, 0.65, 6, 36), L.material(i % 2 ? '#b8662f' : '#d98a4b', 'metal'), {
        at: [-12, 0, 14.6 + i * 1.7],
        to: g,
        shadow: false,
      });
    L.put(k, cylZ(6, 8), steel, { at: [-12, 0, 48], to: g });
    // Culatra em L e armadura que bascula sobre ela.
    L.put(k, new T.BoxGeometry(5, 18, 46), steel, { at: [-32, 0, 32], to: g });
    const arm = group(k, [-32, 0, 56], g);
    L.put(k, new T.BoxGeometry(46, 17, 3), steel, { at: [22, 0, 0], to: arm });
    L.put(k, new T.BoxGeometry(14, 6, 1.6), brass, { at: [49, 0, -1], to: arm });
    L.put(k, new T.SphereGeometry(2.8, 16, 10), L.material('#e8ecf0', 'chrome'), { at: [55, 0, -1], to: arm });
    // Contatos fixos: NF em cima, NA embaixo.
    for (const [z, reach] of [
      [61, 'nf'],
      [47, 'na'],
    ]) {
      L.put(k, new T.BoxGeometry(3, 8, z - 8), brass, { at: [31, reach === 'nf' ? 9 : -9, (z + 8) / 2], to: g });
      L.put(k, new T.BoxGeometry(12, 8, 2), brass, { at: [26, reach === 'nf' ? 6 : -6, z], to: g });
      L.put(k, new T.SphereGeometry(2.8, 16, 10), L.material('#e8ecf0', 'chrome'), {
        at: [23, reach === 'nf' ? 3 : -3, z - (reach === 'nf' ? 1.5 : -1.5)],
        to: g,
      });
    }
    // Capa transparente.
    const cover = L.material('#4aa3ff', 'gloss', { transparent: true, opacity: 0.16, depthWrite: false });
    L.put(k, rounded(74, 60, 62, 5), cover, { at: [0, 0, 38], to: g, shadow: false });
    ink(k, `SRD-${v.bobina.padStart(2, '0')}VDC`, 52, 9, [0, -30.6, 20], { face: 'front', to: g });
    ink(k, '10 A 250 V~', 46, 8, [0, -30.6, 11], { face: 'front', to: g });
    const place = (on) => (arm.rotation.y = on ? 0.085 : -0.075);
    place(false);
    const fx = L.burnEffect(k, g, { at: [-12, 42, 78], radius: 20 });
    k.onCircuit((s) => {
      place(Math.abs(s.i.sens) < 1e-3);
      fx.set(!!s.burnt?.r);
      fx.tick(performance.now() / 1000);
    });
  },
};

/* ================= Luz ================= */

const lampada = {
  id: 'elx-lampada',
  bench: true,
  name: 'Lâmpada',
  words: 'incandescente bulbo filamento luz soquete',
  icon: 'M9 18h6M10 21h4M12 3a6 6 0 0 0-3.5 10.9V16h7v-2.100A6 6 0 0 0 12 3zM10 13l2-3 2 3',
  params: [
    { key: 'vn', label: 'Tensão nominal', unit: 'V', min: 1.5, max: 24, step: 0.5, value: 6 },
    { key: 'pn', label: 'Potência nominal', unit: 'W', min: 0.5, max: 25, step: 0.5, value: 3 },
  ],
  circuit: (v) => ({
    terminals: pair(),
    elements: [{ id: 'f', type: 'R', nodes: ['a', 'b'], R: (v.vn * v.vn) / v.pn, pmax: 1.5 * v.pn }],
  }),
  readings: (v, s) => [
    ['Resistência', si((v.vn * v.vn) / v.pn, 'Ω')],
    ['Tensão', si(drop(s, 'a', 'b'), 'V')],
    ['Corrente', si(s?.i.f ?? 0, 'A')],
    ['Potência', si(s?.p.f ?? 0, 'W')],
    ['Filamento', s?.burnt?.f ? 'Rompido' : 'Inteiro'],
  ],
  model: 'Resistência constante R = Vn²/Pn (valor a quente: não há o pico de partida do filamento frio). Queima acima de 1,5 × Pn.',
  build(k, v) {
    L.put(k, cylZ(40, 8, 37), L.material('#c4c0b4', 'ceramic'), { at: [0, 0, 4] });
    L.contactShadow(k, 80, 80);
    for (const s of [-1, 1]) {
      L.put(k, new T.BoxGeometry(32, 8, 1.6), L.material('#c9a13b', 'metal'), { at: [s * 36, 0, 8.6] });
      post(k, s * 50, 0);
      L.put(k, cylZ(8, 4), L.material('#c4c0b4', 'ceramic'), { at: [s * 50, 0, 2] });
    }
    const brass = L.material('#c8b27a', 'metal', { roughness: 0.32 });
    L.put(k, cylZ(17, 24), brass, { at: [0, 0, 20] });
    for (let i = 0; i < 6; i++) L.put(k, new T.TorusGeometry(17, 1.3, 8, 40), brass, { at: [0, 0, 12 + i * 3.6] });
    const glass = L.material('#dcefff', 'gloss', {
      transparent: true,
      opacity: 0.16,
      depthWrite: false,
      roughness: 0.04,
      clearcoat: 1,
      emissive: new T.Color('#ffb54a'),
      emissiveIntensity: 0,
      side: T.DoubleSide,
    });
    const profile = [
      [14, 30],
      [15, 40],
      [23, 52],
      [28, 64],
      [27, 76],
      [21, 86],
      [11, 92],
      [0.1, 94],
    ].map(([r, z]) => new T.Vector2(r, z));
    const bulb = L.put(k, new T.LatheGeometry(profile, 48).rotateX(PI / 2), glass, { shadow: false });
    bulb.renderOrder = 3;
    L.put(k, cylZ(5, 16, 3), L.material('#bfe0f5', 'gloss', { transparent: true, opacity: 0.35 }), { at: [0, 0, 39] });
    for (const s of [-1, 1])
      L.lead(k, [[s * 3, 0, 32], [s * 5, 0, 52], [s * 11, 0, 68]], { radius: 0.7, color: '#8d949c' });
    const hot = new T.MeshBasicMaterial({ color: '#6b6258', toneMapped: false });
    const coil = (from, to) => {
      const points = [];
      for (let i = 0; i <= 90; i++) {
        const t = from + ((to - from) * i) / 90,
          a = t * 11 * TAU;
        points.push(new T.Vector3(-11 + 22 * t, Math.cos(a) * 2.2, 68 + Math.sin(a) * 2.2 + Math.sin(PI * t) * 3));
      }
      return new T.TubeGeometry(new T.CatmullRomCurve3(points), 120, 0.75, 6);
    };
    const whole = L.put(k, coil(0, 1), hot, { shadow: false });
    const broken = group(k);
    const dead = L.material('#3a332d', 'metal');
    L.put(k, coil(0, 0.42), dead, { to: broken, shadow: false });
    const hanging = L.put(k, coil(0.58, 1), dead, { to: broken, shadow: false });
    hanging.position.z = -4;
    broken.visible = false;
    const halo = L.glow(k, { at: [0, 0, 68], color: '#ffb347', size: 190, level: 0 });
    const core = L.glow(k, { at: [0, 0, 68], color: '#fff0c8', size: 62, level: 0 });
    const spill = L.glow(k, { at: [0, 0, 12], color: '#ffbf60', size: 160, level: 0 });
    const cold = new T.Color('#6b6258'),
      red = new T.Color('#c22d05'),
      orange = new T.Color('#ff8a1f'),
      white = new T.Color('#fff3d0');
    let level = 0,
      last = null;
    k.onCircuit((s) => {
      const burnt = !!s.burnt?.f,
        target = burnt ? 0 : clamp(Math.abs(s.p.f) / v.pn, 0, 1.6);
      // Inércia térmica de 30 ms de tempo simulado (mudanças paradas entram direto).
      const step = last == null ? 0 : s.t - last;
      last = s.t;
      level = step > 1e-5 ? level + (target - level) * (1 - Math.exp(-step / 0.03)) : target;
      whole.visible = !burnt;
      broken.visible = burnt;
      // Temperatura sobe com a potência: vermelho escuro → laranja → amarelo quase branco.
      if (level < 0.12) hot.color.copy(cold).lerp(red, level / 0.12);
      else if (level < 0.5) hot.color.copy(red).lerp(orange, (level - 0.12) / 0.38);
      else hot.color.copy(orange).lerp(white, clamp((level - 0.5) / 0.5, 0, 1));
      const light = clamp(level, 0, 1.5) ** 1.4;
      halo.set(light * 0.75);
      core.set(light);
      spill.set(light * 0.3);
      glass.emissiveIntensity = light * 0.3;
      glass.opacity = burnt ? 0.34 : 0.16 + 0.08 * Math.min(1, light);
      glass.color.set(burnt ? '#5a5550' : '#dcefff');
    });
  },
};

const SEG_COLORS = ['green', 'green', 'green', 'green', 'green', 'yellow', 'yellow', 'yellow', 'red', 'red'];
const barras = {
  id: 'elx-barras',
  name: 'Barra de LEDs',
  words: 'display de barras bargraph vu medidor nível',
  icon: 'M3 7h18v10H3zM6 9v6M9 9v6M12 9v6M15 9v6M18 9v6',
  params: [
    {
      key: 'cor',
      label: 'Cor',
      options: [
        ['vu', 'Verde, amarelo e vermelho'],
        ['red', 'Vermelho'],
        ['green', 'Verde'],
        ['blue', 'Azul'],
      ],
      value: 'vu',
    },
    { key: 'comum', label: 'Catodo comum', value: true },
  ],
  circuit(v) {
    const terminals = {},
      elements = [];
    for (let i = 0; i < 10; i++) {
      terminals['a' + (i + 1)] = [-125 + 25 * i, -50, 4];
      if (!v.comum) terminals['k' + (i + 1)] = [-125 + 25 * i, 50, 4];
      // Is de LED: cerca de 1,9 V a 10 mA.
      elements.push({
        id: 'd' + (i + 1),
        type: 'D',
        nodes: ['a' + (i + 1), v.comum ? 'k' : 'k' + (i + 1)],
        Is: 1.2e-18,
        n: 2,
        rs: 8,
        imax: 0.03,
      });
    }
    if (v.comum) terminals.k = [125, 50, 4];
    return { terminals, elements };
  },
  readings(v, s) {
    const i = Array.from({ length: 10 }, (_, n) => s?.i['d' + (n + 1)] ?? 0);
    return [
      ['Segmentos acesos', `${i.filter((x) => x > 5e-4).length} de 10`],
      ['Corrente total', si(i.reduce((a, b) => a + Math.max(0, b), 0), 'A')],
      ['Maior corrente num LED', si(Math.max(...i), 'A')],
      ['Queimados', String(Object.keys(s?.burnt ?? {}).length)],
    ];
  },
  model: (v) =>
    `Dez LEDs (cerca de 1,9 V a 10 mA, mesma curva em todas as cores), máximo 30 mA cada: use um resistor por segmento. ${v.comum ? 'Catodos unidos no terminal K, atrás à direita.' : 'Cada LED tem ânodo na frente e catodo atrás.'}`,
  build(k, v) {
    const cx = -12.5;
    L.put(k, rounded(254, 54, 24, 3), L.material('#17191f', 'epoxy'), { at: [cx, 0, 17] });
    L.contactShadow(k, 220, 70, { at: [cx, 0, 0] });
    const leg = (x, y, inner) => {
      L.leg(k, [[x, y, 4], [x, inner, 9]], { lift: 9, radius: 2, bend: 3 });
    };
    const bars = [];
    for (let i = 0; i < 10; i++) {
      const x = -125 + 25 * i,
        hue = L.LED_COLORS[v.cor === 'vu' ? SEG_COLORS[i] : v.cor];
      leg(x, -50, -22);
      if (!v.comum) leg(x, 50, 22);
      const off = new T.Color(hue).multiplyScalar(0.16).add(new T.Color('#2a2a2e')),
        mat = new T.MeshBasicMaterial({ color: off, toneMapped: false });
      L.put(k, rounded(16, 34, 2, 2), mat, { at: [x, 0, 29.6], shadow: false });
      const halo = L.glow(k, { at: [x, 0, 33], color: hue, size: 48, level: 0 });
      bars.push({ mat, halo, off, on: new T.Color(hue) });
      ink(k, String(i + 1), 14, 8, [x, -22.5, 29.4], { color: '#8f96a3' });
    }
    if (v.comum) {
      leg(125, 50, 20);
      L.lead(k, [[125, 20, 9], [112, 20, 9]], { radius: 2 });
      ink(k, 'K', 12, 12, [125, 34, 0.6], { color: '#273548' });
    }
    k.onCircuit((s) => {
      bars.forEach((bar, i) => {
        const id = 'd' + (i + 1),
          amp = s.i[id] ?? 0;
        const b = s.burnt?.[id] || amp < 8e-5 ? 0 : clamp((amp / 0.012) ** 0.55, 0, 1);
        if (s.burnt?.[id]) bar.mat.color.set('#0a0806');
        else bar.mat.color.copy(bar.off).lerp(bar.on, b);
        bar.halo.set(b * 0.55);
      });
    });
  },
};

/* ================= Som ================= */

const buzzer = {
  id: 'elx-buzzer',
  name: 'Buzzer',
  words: 'sirene bipe campainha apito piezo ativo',
  icon: 'M4 9h4l5-4v14l-5-4H4zM16 9a4 4 0 0 1 0 6M19 6a8 8 0 0 1 0 12',
  params: [
    {
      key: 'vn',
      label: 'Tensão nominal',
      options: [
        ['3', '3 V'],
        ['5', '5 V'],
        ['12', '12 V'],
      ],
      value: '5',
    },
    { key: 'som', label: 'Tocar som', value: false },
  ],
  circuit: (v) => ({
    terminals: pair(),
    elements: [
      { id: 'd', type: 'D', nodes: ['a', 'm'], Is: 1e-12, n: 1 },
      { id: 'r', type: 'R', nodes: ['m', 'b'], R: (+v.vn - 0.62) / 0.03, pmax: 2.6 * (+v.vn - 0.62) * 0.03 },
    ],
  }),
  readings: (v, s) => [
    ['Situação', s?.burnt?.r ? 'Queimado' : (s?.i.r ?? 0) > 0.01 ? 'Apitando' : 'Mudo'],
    ['Tensão (a − b)', si(drop(s, 'a', 'b'), 'V')],
    ['Corrente', si(s?.i.r ?? 0, 'A')],
    ['Frequência do bipe', '2,3 kHz'],
  ],
  model: 'Buzzer ativo polarizado (+ em a): diodo em série com resistor, 30 mA na tensão nominal; o oscilador interno não é simulado.',
  build(k, v) {
    legs(k, 27, 12);
    L.contactShadow(k, 62, 62);
    const body = group(k, [0, 0, 4]);
    const black = L.material('#15161b', 'plastic');
    L.put(k, cylZ(29, 32, 28, 56), black, { at: [0, 0, 20], to: body });
    L.put(k, new T.TorusGeometry(26, 2, 10, 56), black, { at: [0, 0, 36], to: body });
    L.put(k, cylZ(5.5, 1), L.material('#030305', 'rubber'), { at: [0, 0, 36.4], to: body, shadow: false });
    L.put(k, new T.TorusGeometry(6, 1.2, 8, 32), black, { at: [0, 0, 36.6], to: body });
    ink(k, '+', 14, 14, [-17, 0, 36.4], { to: body });
    ink(k, `${v.vn} V`, 22, 9, [0, -15, 36.4], { to: body });
    ink(k, '+', 14, 14, [-50, -14, 4.3]);
    const rings = [0, 1, 2].map(() => {
      const m = new T.MeshBasicMaterial({ color: '#3659d6', transparent: true, depthWrite: false });
      const ring = L.put(k, new T.TorusGeometry(1, 0.035, 6, 48), m, { at: [0, 0, 40], shadow: false });
      ring.raycast = () => {};
      ring.visible = false;
      return ring;
    });
    const fx = L.burnEffect(k, body, { at: [0, 0, 40], radius: 18 });
    let playing = false;
    k.onCircuit((s) => {
      playing = (s.i.r ?? 0) > 0.01 && !s.burnt?.r;
      fx.set(!!s.burnt?.r);
      if (playing && v.som) tone(k.root, 2300, 0.03 * clamp(s.i.r / 0.03, 0, 1.3), 'square');
    });
    return (t) => {
      fx.tick(t);
      rings.forEach((ring, i) => {
        ring.visible = playing;
        const life = (t * 1.2 + i / 3) % 1;
        ring.scale.setScalar(10 + life * 40);
        ring.position.z = 40 + life * 34;
        ring.material.opacity = (1 - life) * 0.7;
      });
    };
  },
};

const falante = {
  id: 'elx-falante',
  name: 'Alto-falante',
  words: 'speaker som caixa áudio cone',
  icon: 'M4 9h4l6-5v16l-6-5H4zM17 8v8M20 5v14',
  params: [
    {
      key: 'z',
      label: 'Impedância',
      options: [
        ['4', '4 Ω'],
        ['8', '8 Ω'],
        ['16', '16 Ω'],
      ],
      value: '8',
    },
    {
      key: 'w',
      label: 'Potência máxima',
      options: [
        ['0.5', '0,5 W'],
        ['1', '1 W'],
        ['5', '5 W'],
      ],
      value: '1',
    },
    { key: 'som', label: 'Tocar som', value: false },
  ],
  circuit: (v) => ({
    terminals: pair(),
    probes: ['a', 'b'],
    elements: [
      { id: 'r', type: 'R', nodes: ['a', 'm'], R: +v.z, pmax: +v.w },
      { id: 'l', type: 'L', nodes: ['m', 'b'], L: 2e-4 },
    ],
  }),
  readings: (v, s) => [
    ['Tensão', si(drop(s, 'a', 'b'), 'V')],
    ['Corrente', si(s?.i.r ?? 0, 'A')],
    ['Potência instantânea', si(s?.p.r ?? 0, 'W')],
    ['Tensão de pico máxima (senoide)', si(Math.sqrt(2 * +v.w * +v.z), 'V')],
    ['Bobina', s?.burnt?.r ? 'Queimada' : 'Inteira'],
  ],
  model: (v) =>
    `Bobina móvel de ${v.z} Ω e 0,2 mH, sem ressonância mecânica. Queima se a potência passar de ${v.w.replace('.', ',')} W; o som usa a frequência medida no sinal (20 Hz a 16 kHz), em tom senoidal.`,
  build(k, v) {
    base(k, 128, 70);
    for (const s of [-1, 1]) {
      post(k, s * 50, 0);
      L.wire(k, {
        from: [s * 50, 0, 7],
        to: [s * 14, 22, 40],
        color: s < 0 ? 'red' : 'black',
        radius: 1.5,
        rise: 14,
        ends: 'none',
      });
    }
    const zc = 56,
      body = group(k);
    const steel = L.material('#8d949e', 'brushed'),
      black = L.material('#16171c', 'rubber');
    L.put(k, rounded(40, 20, 8, 3), L.material('#2b303a', 'plastic'), { at: [0, 6, 8], to: body });
    // Ímã, cesto e aro, com o eixo em Y (frente em −Y).
    L.put(k, cylY(22, 16), L.material('#3a3d44', 'metal', { roughness: 0.6 }), { at: [0, 22, zc], to: body });
    L.put(k, cylY(17, 4), steel, { at: [0, 32, zc], to: body });
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * TAU + PI / 6;
      L.lead(
        k,
        [
          [Math.cos(a) * 20, 14, zc + Math.sin(a) * 20],
          [Math.cos(a) * 46, -8, zc + Math.sin(a) * 46],
        ],
        { radius: 2.4, to: body, color: '#70767f' },
      );
    }
    L.put(k, new T.TorusGeometry(47, 4.5, 12, 64).rotateX(PI / 2), steel, { at: [0, -8, zc], to: body });
    const cone = group(k, [0, -6, zc], body);
    const paper = L.material('#2c2a28', 'rubber', { side: T.DoubleSide });
    L.put(
      k,
      new T.LatheGeometry(
        [
          [14, 16],
          [24, 9],
          [34, 3],
          [40, 0],
        ].map(([r, y]) => new T.Vector2(r, y)),
        56,
      ),
      paper,
      { to: cone },
    );
    L.put(k, new T.SphereGeometry(15, 32, 16, 0, TAU, 0, PI / 2), L.material('#8a8f99', 'brushed'), {
      at: [0, 14, 0],
      rot: [PI, 0, 0],
      to: cone,
    });
    // Suspensão de borracha.
    L.put(k, new T.TorusGeometry(42.5, 3.2, 12, 64).rotateX(PI / 2), black, { at: [0, -8, zc], to: body });
    ink(k, `${v.z} Ω  ${v.w.replace('.', ',')} W`, 46, 10, [0, -22, 4.3]);
    const fx = L.burnEffect(k, body, { at: [0, -6, zc + 20], radius: 20 });
    let push = 0,
      shake = 0,
      lo = Infinity,
      hi = -Infinity,
      mid = 0,
      amp = 0,
      high = false,
      lastRise = null,
      freq = 0;
    k.onCircuit((s) => {
      const smp = s.samples;
      for (let i = 0; i < (smp?.t.length ?? 0); i++) {
        const u = smp.a[i] - smp.b[i],
          t = smp.t[i];
        lo = Math.min(lo, u);
        hi = Math.max(hi, u);
        const band = Math.max(1e-3, amp * 0.2);
        if (!high && u > mid + band) {
          high = true;
          if (lastRise != null && t > lastRise) freq = 1 / (t - lastRise);
          lastRise = t;
          // O centro e a amplitude valem pelo ciclo que terminou.
          mid = (lo + hi) / 2;
          amp = (hi - lo) / 2;
          lo = hi = u;
        } else if (high && u < mid - band) high = false;
      }
      // Sem cruzamentos há muito tempo: o sinal parou.
      if (lastRise == null || s.t - lastRise > 3 / (freq || 1)) {
        freq = 0;
        mid = (mid + drop(s, 'a', 'b')) / 2;
      }
      const dead = !!s.burnt?.r;
      const peak = Math.sqrt(2 * +v.w * +v.z);
      push = dead ? 0 : clamp(((s.i.r ?? 0) * +v.z) / peak, -1, 1);
      shake = !dead && freq ? clamp(amp / peak, 0, 1) : 0;
      cone.position.y = -6 - push * 5;
      fx.set(dead);
      if (v.som && !dead && freq) tone(k.root, freq, 0.08 * shake);
    });
    return (t) => {
      fx.tick(t);
      cone.position.y = -6 - push * 5 - Math.sin(t * 90) * shake * 1.5;
    };
  },
};

/* ================= Motores ================= */

/** Rotor em vazio: ω = e/K. Ver o cabeçalho. */
const MOTOR = { vn: 6, Ra: 5, K: 0.009, Rb: 80, C: 0.04, La: 2e-3 };
const FAN = { vn: 12, Ra: 20, K: 0.038, Rb: 100, C: 0.05, La: 5e-3 };
const friction = (m, v) => (v.travado ? 1e-3 : 1 / (1 / m.Rb + (v.carga ?? 0) / 100 / 4));
const rotor = (m, v) => ({
  terminals: pair(),
  elements: [
    { id: 'r', type: 'R', nodes: ['a', 'n1'], R: m.Ra, pmax: (1.2 * m.vn * m.vn) / m.Ra },
    { id: 'l', type: 'L', nodes: ['n1', 'n2'], L: m.La },
    { id: 'j', type: 'C', nodes: ['n2', 'b'], C: m.C },
    { id: 'atrito', type: 'R', nodes: ['n2', 'b'], R: friction(m, v) },
  ],
});
/** f.c.e.m. e velocidade angular (rad/s), com sinal. */
function spin(m, v, s) {
  const emf = v.travado ? 0 : (s?.i.atrito ?? 0) * friction(m, v);
  return { emf, w: emf / m.K };
}
function rotorReadings(m, v, s) {
  const { emf, w } = spin(m, v, s),
    rpm = Math.round((w * 30) / PI);
  return [
    ['Rotação', `${Math.abs(rpm).toLocaleString('pt-BR')} rpm${rpm ? (rpm > 0 ? ' (anti-horário)' : ' (horário)') : ''}`],
    ['Corrente', si(s?.i.r ?? 0, 'A')],
    ['f.c.e.m.', si(emf, 'V')],
    ['Tensão (a − b)', si(drop(s, 'a', 'b'), 'V')],
    ['Enrolamento', s?.burnt?.r ? 'Queimado' : v.travado ? 'Eixo travado' : 'Inteiro'],
  ];
}
const rotorModel = (m) =>
  `R = ${m.Ra} Ω, f.c.e.m. e = K·ω (K = ${String(m.K).replace('.', ',')} V·s/rad), inércia e atrito viscoso; sem atrito seco (parte com qualquer tensão). Queima travado acima de ${Math.round(m.vn * 1.1)} V; o giro desenhado é muito mais lento que o real.`;
/** Gira o grupo conforme o circuito. A velocidade desenhada é comprimida para não haver efeito estroboscópico. */
function spinner(k, m, v, wheel, fx, blur) {
  let speed = 0,
    alive = 0;
  k.onCircuit((s) => {
    const { w } = spin(m, v, s),
      nominal = (m.vn * 0.85) / m.K,
      x = Math.abs(w) / nominal;
    speed = s.burnt?.r || x < 0.01 ? 0 : Math.sign(w) * Math.min(16, 12 * Math.sqrt(x));
    alive = 0.2;
    fx.set(!!s.burnt?.r);
  });
  return (t, dt) => {
    fx.tick(t);
    // Sem estado novo (simulação pausada), o rotor para.
    if (alive > 0) wheel.rotation.y -= speed * dt;
    alive -= dt;
    if (blur) {
      blur.material.opacity = alive > 0 ? Math.min(0.2, Math.abs(speed) / 70) : 0;
      blur.visible = blur.material.opacity > 0.01;
    }
  };
}

const motor = {
  id: 'elx-motor',
  name: 'Motor CC',
  words: 'motor corrente contínua dc hobby rotação',
  icon: 'M5 8h11v9H5zM16 12h5M2 12h3M8 15V10l2.500 3 2.500-3v5',
  params: [
    { key: 'carga', label: 'Carga no eixo', unit: '%', min: 0, max: 100, step: 5, value: 0, when: (v) => !v.travado },
    { key: 'travado', label: 'Travar o eixo', value: false },
  ],
  circuit: (v) => rotor(MOTOR, v),
  readings: (v, s) => rotorReadings(MOTOR, v, s),
  model: rotorModel(MOTOR),
  build(k, v) {
    base(k, 128, 84);
    for (const s of [-1, 1]) {
      post(k, s * 50, 0);
      L.wire(k, {
        from: [s * 50, 0, 7],
        to: [s * 13, 33, 38],
        color: s < 0 ? 'red' : 'black',
        radius: 1.8,
        rise: 20,
        ends: 'none',
      });
    }
    const zc = 36,
      body = group(k);
    // Berço, lata com faces chanfradas e tampa isolante atrás.
    L.put(k, rounded(46, 44, 12, 4), L.material('#2f6b4f', 'plastic'), { at: [0, 0, 10], to: body });
    L.put(k, cylY(25, 52), L.material('#b9c0c8', 'brushed'), { at: [0, 0, zc], to: body });
    for (const y of [-27, 27]) L.put(k, cylY(23.5, 3), L.material('#8f969f', 'metal'), { at: [0, y, zc], to: body });
    L.put(k, cylY(21, 6), L.material('#e9e4d6', 'plastic'), { at: [0, 31, zc], to: body });
    for (const s of [-1, 1])
      L.put(k, new T.BoxGeometry(5, 8, 9), L.material('#c9a13b', 'metal'), { at: [s * 13, 33, zc + 3], to: body });
    L.put(k, cylY(8, 6), L.material('#d3a53e', 'metal'), { at: [0, -30, zc], to: body });
    ink(k, '+', 12, 12, [-50, -20, 4.3]);
    ink(k, '6 V CC', 30, 9, [0, -10, zc + 25.4]);
    L.put(k, cylY(3, 20), L.material('#e2e6ea', 'chrome'), { at: [0, -40, zc], to: body });
    // Hélice de duas pás no eixo, para o giro aparecer.
    const wheel = group(k, [0, -48, zc], body);
    L.put(k, cylY(6, 9), L.material('#e2e6ea', 'chrome'), { to: wheel });
    for (const s of [-1, 1]) {
      const blade = group(k, undefined, wheel);
      blade.rotation.y = s < 0 ? PI : 0;
      const mesh = L.put(k, new T.SphereGeometry(1, 24, 14), L.material(s < 0 ? '#e0433f' : '#f0b429', 'gloss'), {
        at: [18, 0, 0],
        rot: [0.45, 0, 0],
        to: blade,
      });
      mesh.scale.set(15, 1.6, 7.5);
    }
    if (v.travado)
      L.put(k, rounded(9, 9, 66, 2), L.material('#c32b24', 'gloss'), { at: [27, -48, 33], to: body });
    const fx = L.burnEffect(k, body, { at: [0, 0, zc + 30], radius: 22 });
    return spinner(k, MOTOR, v, wheel, fx);
  },
};

const ventoinha = {
  id: 'elx-ventoinha',
  name: 'Ventoinha',
  words: 'ventilador cooler fan exaustor 12 V',
  icon: 'M4 4h16v16H4zM12 12c-1-5 4-6 4-3M12 12c5-1 6 4 3 4M12 12c1 5-4 6-4 3M12 12c-5 1-6-4-3-4',
  params: [{ key: 'travado', label: 'Travar as pás', value: false }],
  circuit: (v) => rotor(FAN, v),
  readings: (v, s) => rotorReadings(FAN, v, s),
  model: `${rotorModel(FAN)} Ventoinhas reais de computador são sem escovas e não invertem o giro.`,
  build(k, v) {
    const zc = 68,
      body = group(k);
    const black = L.material('#1b1d23', 'plastic');
    base(k, 128, 56);
    for (const s of [-1, 1]) {
      post(k, s * 50, 0);
      L.wire(k, {
        from: [s * 50, 0, 7],
        to: [s * 30, 13, 16],
        color: s < 0 ? 'red' : 'black',
        radius: 1.6,
        rise: 10,
        ends: 'none',
      });
    }
    // Moldura quadrada com abertura circular.
    const frame = new T.Shape();
    const h = 56,
      r = 10;
    frame.moveTo(-h + r, -h);
    frame.lineTo(h - r, -h);
    frame.quadraticCurveTo(h, -h, h, -h + r);
    frame.lineTo(h, h - r);
    frame.quadraticCurveTo(h, h, h - r, h);
    frame.lineTo(-h + r, h);
    frame.quadraticCurveTo(-h, h, -h, h - r);
    frame.lineTo(-h, -h + r);
    frame.quadraticCurveTo(-h, -h, -h + r, -h);
    const hole = new T.Path();
    hole.absarc(0, 0, 51, 0, TAU, true);
    frame.holes.push(hole);
    for (const sx of [-1, 1])
      for (const sz of [-1, 1]) {
        const screw = new T.Path();
        screw.absarc(sx * 46, sz * 46, 4.5, 0, TAU, true);
        frame.holes.push(screw);
      }
    const geometry = new T.ExtrudeGeometry(frame, { depth: 28, bevelEnabled: false, curveSegments: 40 });
    geometry.rotateX(PI / 2).translate(0, 14, 0);
    L.put(k, geometry, black, { at: [0, 0, zc], to: body });
    // Cubo do motor preso por três braços atrás.
    L.put(k, cylY(17, 6), black, { at: [0, 11, zc], to: body });
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * TAU - PI / 2;
      L.lead(
        k,
        [
          [0, 11, zc],
          [Math.cos(a) * 52, 11, zc + Math.sin(a) * 52],
        ],
        { radius: 2.6, to: body, color: '#2a2d35' },
      );
    }
    const wheel = group(k, [0, -2, zc], body);
    const plastic = L.material('#3b404b', 'gloss', { side: T.DoubleSide });
    L.put(k, cylY(19, 18), plastic, { to: wheel });
    // Pá curva e torcida, repetida sete vezes.
    const blade = new T.PlaneGeometry(1, 1, 8, 8),
      p = blade.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const u = p.getX(i) + 0.5,
        w = p.getY(i),
        radius = 18 + u * 30,
        angle = w * (0.62 + 0.2 * u) + u * 0.45;
      p.setXYZ(i, Math.cos(angle) * radius, w * 17 + Math.sin(PI * (w + 0.5)) * 2, Math.sin(angle) * radius);
    }
    blade.computeVertexNormals();
    for (let i = 0; i < 7; i++) L.put(k, blade, plastic, { rot: [0, (i / 7) * TAU, 0], to: wheel });
    L.put(k, cylY(11, 0.8), L.material('#d9dde3', 'brushed'), { at: [0, -9.4, 0], to: wheel });
    L.put(k, new T.BoxGeometry(3, 0.6, 9), L.material('#e0433f', 'plastic'), { at: [0, -10, 5.500], to: wheel });
    const blurMaterial = new T.MeshBasicMaterial({ color: '#9aa6b8', transparent: true, opacity: 0, depthWrite: false });
    const blur = L.put(k, new T.RingGeometry(19, 49, 56).rotateX(PI / 2), blurMaterial, {
      at: [0, -6, zc],
      shadow: false,
      to: body,
    });
    blur.visible = false;
    ink(k, '12 V  0,1 A', 44, 9, [0, -14.4, zc - 53], { face: 'front' });
    ink(k, '+', 12, 12, [-50, -19, 4.3]);
    if (v.travado) L.put(k, cylX(3.5, 104), L.material('#c32b24', 'gloss'), { at: [0, -17, zc + 24], to: body });
    const fx = L.burnEffect(k, body, { at: [0, 0, zc + 50], radius: 24 });
    return spinner(k, FAN, v, wheel, fx, blur);
  },
};

// Peças de bancada: não se encaixam na protoboard; ligam-se a ela com jumpers.
for (const p of [chaveFaca, lampada, falante, motor, ventoinha]) p.bench = true;

export default comLeiturasCA({
  groups: [
    { name: 'Chaves e botões', parts: [chave, chaveFaca, button(false), button(true), spdt, dip] },
    { name: 'Relé, luz e som', parts: [rele, lampada, barras, buzzer, falante] },
    { name: 'Motores', parts: [motor, ventoinha] },
  ],
  scenes: [],
});
