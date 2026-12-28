// Peças passivas, ligações e placas. Contrato em ../../circuits/CONTRATO.md; visual em ../../circuits/LOOK.md.
//
// Unidades dos parâmetros: R em Ω; C em nF (cerâmico e poliéster) ou µF (eletrolítico); L em mH; potência em W.
// Terminais de dois pontos: a em x = −50 e b em x = +50 (no eletrolítico, a é o +).
import * as L from '../../circuits/look.js';
import { comLeiturasCA } from '../../circuits/leituras.js';
import { RoundedBoxGeometry } from '../../three.js';

const PI = Math.PI;
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
// Arredonda antes de escolher o prefixo: 0,000999999 A é "1 mA", e resíduos do solver são zero.
const si = (x, unidade) => L.si(Math.abs(x) < 1e-12 ? 0 : Number(x.toPrecision(3)), unidade);
const n3 = (x) => Number(x.toPrecision(3)).toLocaleString('pt-BR');
const dois = () => ({ a: [-50, 0, 4], b: [50, 0, 4] });
const resistencia = (R, extra = {}) => ({ id: 'r', type: 'R', nodes: ['a', 'b'], R, ...extra });

/** Tensão, corrente e potência instantâneas; vazio quando a peça não está em um circuito. */
function medidas(s, id, a = 'a', b = 'b') {
  if (!s) return [];
  return [
    ['Tensão', si(s.v[a] - s.v[b], 'V')],
    ['Corrente', si(s.i[id] ?? 0, 'A')],
    ['Potência', si(s.p[id] ?? 0, 'W')],
  ];
}
const queimado = (s, ...ids) => ids.some((id) => s?.burnt?.[id]);
const situacao = (s, ids, texto = 'Queimado (circuito aberto)') => (queimado(s, ...ids) ? [['Situação', texto]] : []);

/** Fumaça e fuligem quando um dos elementos queima; só cria o efeito se precisar. */
function dano(k, alvo, opcoes, ids, aoQueimar) {
  let fx,
    antes = false;
  return (s) => {
    const agora = queimado(s, ...ids);
    if (agora !== antes) {
      antes = agora;
      fx ??= L.burnEffect(k, alvo, opcoes);
      fx.set(agora);
      aoQueimar?.(agora);
    }
    if (agora) fx.tick(performance.now() / 1000);
  };
}

/* ================= Ligações e placas ================= */

const CORES_PADRAO_FIO = '#d42a25';
/** Mesmo traçado de L.wire (ends: 'pin'), para as bolinhas de corrente seguirem o cabo. */
function caminhoFio(dx, dy) {
  const p = [0, 0, 4],
    q = [dx, dy, 4];
  const h = clamp(Math.hypot(dx, dy) * 0.22, 10, 55),
    side = [-dy * 0.07, dx * 0.07];
  const start = [0, 0, 18],
    stop = [dx, dy, 18];
  const c1 = [dx * 0.08 + side[0], dy * 0.08 + side[1], 18 + h],
    c2 = [dx * 0.92 + side[0], dy * 0.92 + side[1], 18 + h];
  const points = [p];
  for (let i = 0; i <= 14; i++) {
    const t = i / 14,
      u = 1 - t,
      w = [u * u * u, 3 * u * u * t, 3 * u * t * t, t * t * t];
    points.push([0, 1, 2].map((j) => w[0] * start[j] + w[1] * c1[j] + w[2] * c2[j] + w[3] * stop[j]));
  }
  points.push(q);
  return points;
}

const fio = {
  id: 'elx-fio',
  name: 'Fio (jumper)',
  words: 'cabo jumper condutor ligação conexão wire',
  icon: 'M3 17c3 0 3-10 9-10s6 10 9 10M3 17v3M21 17v3',
  color: CORES_PADRAO_FIO,
  params: [
    { key: 'dx', label: 'Outra ponta em x', unit: 'mm', min: -900, max: 900, step: 6.25, value: 100 },
    { key: 'dy', label: 'Outra ponta em y', unit: 'mm', min: -900, max: 900, step: 6.25, value: 0 },
  ],
  readings: (v, s) => [
    ['Distância', n3(Math.hypot(v.dx, v.dy)) + ' mm'],
    ...(s
      ? [
          ['Corrente (a para b)', si(s.i.r ?? 0, 'A')],
          ['Potencial', si(s.v.a, 'V')],
        ]
      : []),
  ],
  model: 'Condutor de resistência 0,01 Ω; as pontas se ligam a terminais a até 6 mm.',
  circuit: (v) => ({
    terminals: { a: [0, 0, 4], b: [v.dx, v.dy, 4] },
    elements: [resistencia(0.01)],
    path: caminhoFio(v.dx, v.dy),
    wire: true,
  }),
  build(k, v, o) {
    // Com as duas pontas juntas, desloca 1 mm só no desenho: um tubo de comprimento zero não tem forma.
    const end = v.dx || v.dy ? [v.dx, v.dy, 4] : [1, 0, 4];
    L.wire(k, { from: [0, 0, 4], to: end, color: o?.color || CORES_PADRAO_FIO });
  },
};

const juncao = {
  id: 'elx-juncao',
  name: 'Ponto de junção',
  words: 'nó emenda derivação conexão solda',
  icon: 'M3 12h18M12 12v8M12 12m-3 0a3 3 0 1 0 6 0a3 3 0 1 0-6 0',
  readings: (v, s) => (s ? [['Potencial do nó', si(s.v.a, 'V')]] : []),
  model: 'Nó ideal: tudo o que toca este ponto fica no mesmo potencial.',
  circuit: () => ({ terminals: { a: [0, 0, 4] }, elements: [] }),
  build(k) {
    L.put(k, new k.T.CylinderGeometry(13, 14, 2.4, 40).rotateX(PI / 2), L.material('#2a2e36', 'plastic'), {
      at: [0, 0, 1.2],
    });
    L.put(k, new k.T.TorusGeometry(7, 2, 12, 36), L.material('#d6a93f', 'metal'), { at: [0, 0, 3] });
    L.pad(k, [0, 0, 4]);
    L.contactShadow(k, 26, 26);
  },
};

/** Sombra justa: a padrão avança 75 % além da placa e infla os limites da peça. */
const sombraPlaca = (k, w, d) => L.contactShadow(k, w / 1.7, d / 1.7);
const protoboard = {
  id: 'elx-protoboard',
  name: 'Protoboard',
  words: 'matriz de contatos breadboard montagem',
  icon: 'M3 5h18v14H3zM6 9h.01M10 9h.01M14 9h.01M18 9h.01M6 15h.01M10 15h.01M14 15h.01M18 15h.01M3 12h18',
  locked: true,
  board: true,
  params: [
    {
      key: 'tamanho',
      label: 'Tamanho',
      value: 'media',
      options: [
        ['pequena', 'Pequena (17 colunas)'],
        ['media', 'Meia placa (400 pontos)'],
        ['grande', 'Grande (830 pontos)'],
      ],
    },
  ],
  model:
    'Como a real: os 5 furos de cada coluna (a–e e f–j) são ligados por dentro, o canal separa as duas metades e cada trilha + ou − é contínua. Solte as peças sobre a placa para encaixar; desbloqueada (L), ela se move levando o que está nela.',
  circuit(v) {
    const { holes, links } = L.boardLayout(v.tamanho);
    return { terminals: Object.fromEntries(holes.map((h) => [h.name, [h.x, h.y, 4]])), links, elements: [] };
  },
  build(k, v) {
    const { w, d, cx } = L.boardLayout(v.tamanho);
    L.breadboard(k, { size: v.tamanho, shadow: false });
    L.contactShadow(k, w / 1.7, d / 1.7, { at: [cx, 0, 0] });
  },
};

const PLACAS = { pequena: [200, 150], media: [300, 200], grande: [400, 300] };
const placa = {
  id: 'elx-placa',
  name: 'Placa de montagem',
  words: 'placa circuito impresso pcb bancada base ilhas',
  icon: 'M3 4h18v16H3zM7 8h6v8h4M7 8m-1.5 0a1.5 1.5 0 1 0 3 0a1.5 1.5 0 1 0-3 0',
  locked: true,
  params: [
    {
      key: 'tamanho',
      label: 'Tamanho',
      value: 'media',
      options: [
        ['pequena', 'Pequena'],
        ['media', 'Média'],
        ['grande', 'Grande'],
      ],
    },
  ],
  model: 'Apenas apoio visual, com ilhas a cada 25 mm; não há trilhas elétricas.',
  build(k, v) {
    const [w, d] = PLACAS[v.tamanho] ?? PLACAS.media;
    const nx = Math.floor((w / 2 - 20) / 25),
      ny = Math.floor((d / 2 - 20) / 25);
    const pads = [];
    for (let i = -nx; i <= nx; i++) for (let j = -ny; j <= ny; j++) pads.push([i * 25, j * 25]);
    const silk = [{ text: 'PLACA DE MONTAGEM', at: [0, -d / 2 + 8], size: 7 }];
    L.pcb(k, { w, d, pads, silk, shadow: false });
    sombraPlaca(k, w, d);
  },
};

/* ================= Resistores ================= */

const ESCALA_POTENCIA = { 0.125: 0.78, 0.25: 1, 0.5: 1.15, 1: 1.35, 2: 1.6 };
const resistor = {
  id: 'elx-resistor',
  name: 'Resistor',
  words: 'resistência ohm código de cores carbono filme',
  icon: 'M2 12h4l2-4 3 8 3-8 3 8 2-4h3',
  params: [
    { key: 'R', label: 'Resistência', unit: 'Ω', min: 1, max: 10000000, step: 1, value: 1000 },
    {
      key: 'tol',
      label: 'Tolerância',
      value: '5',
      options: [
        ['10', '±10 %'],
        ['5', '±5 %'],
        ['2', '±2 %'],
        ['1', '±1 %'],
      ],
    },
    {
      key: 'potencia',
      label: 'Potência nominal',
      value: '0.25',
      options: [
        ['0.125', '1/8 W'],
        ['0.25', '1/4 W'],
        ['0.5', '1/2 W'],
        ['1', '1 W'],
        ['2', '2 W'],
      ],
    },
  ],
  readings: (v, s) =>
    s
      ? [...medidas(s, 'r'), ['Potência nominal', si(+v.potencia, 'W')], ...situacao(s, ['r'])]
      : [
          ['Resistência', si(v.R, 'Ω')],
          ['Faixas', L.resistorBands(v.R, +v.tol).join(', ')],
          ['Tensão máxima', si(Math.sqrt(v.R * +v.potencia), 'V')],
          ['Corrente máxima', si(Math.sqrt(+v.potencia / v.R), 'A')],
        ],
  model:
    'Lei de Ohm U = R·I e P = U·I. Queima se P passar da nominal por 0,5 s; a tolerância não altera o valor simulado.',
  circuit: (v) => ({ terminals: dois(), elements: [resistencia(v.R, { pmax: +v.potencia })] }),
  build(k, v) {
    const scale = ESCALA_POTENCIA[+v.potencia] ?? 1;
    const g = L.resistor(k, { ohms: v.R, tol: +v.tol, scale });
    k.onCircuit(dano(k, g, { at: [0, 0, 7 + 9.6 * scale], radius: 17 * scale }, ['r']));
  },
};

const CAIXA_POTENCIA = { 5: [54, 22], 10: [64, 27], 20: [72, 33] };
const resistorPotencia = {
  id: 'elx-resistor-potencia',
  name: 'Resistor de potência',
  words: 'fio porcelana cimento carga watts',
  icon: 'M2 12h4M18 12h4M6 7h12v10H6zM9 10v4M12 10v4M15 10v4',
  params: [
    { key: 'R', label: 'Resistência', unit: 'Ω', min: 0.1, max: 10000, step: 0.1, value: 10 },
    {
      key: 'potencia',
      label: 'Potência nominal',
      value: '10',
      options: [
        ['5', '5 W'],
        ['10', '10 W'],
        ['20', '20 W'],
      ],
    },
  ],
  readings: (v, s) =>
    s
      ? [...medidas(s, 'r'), ['Potência nominal', v.potencia + ' W'], ...situacao(s, ['r'])]
      : [
          ['Resistência', si(v.R, 'Ω')],
          ['Tensão máxima', si(Math.sqrt(v.R * +v.potencia), 'V')],
          ['Corrente máxima', si(Math.sqrt(+v.potencia / v.R), 'A')],
        ],
  model: 'Resistor de fio em corpo cerâmico; P = R·I². Indutância e variação com a temperatura são desprezadas.',
  circuit: (v) => ({ terminals: dois(), elements: [resistencia(v.R, { pmax: +v.potencia })] }),
  build(k, v) {
    const [len, lado] = CAIXA_POTENCIA[v.potencia] ?? CAIXA_POTENCIA[10];
    const g = k.group();
    const z = 5 + lado / 2;
    for (const s of [-1, 1])
      L.leg(
        k,
        [
          [s * 50, 0, 4],
          [s * (len / 2 - 4), 0, z],
        ],
        { lift: z, to: g, radius: 1.7 },
      );
    L.put(k, roundBox(k, len, lado, lado, 3), L.material('#c9c3b1', 'ceramic'), { at: [0, 0, z], to: g });
    for (const s of [-1, 1])
      L.put(k, roundBox(k, 2, lado - 7, lado - 7, 0.8), L.material('#8f8a7c', 'ceramic'), {
        at: [(s * len) / 2, 0, z],
        to: g,
      });
    const linhas = [`${v.potencia}W  ${si(v.R, 'Ω').replace(' ', '')}  J`, 'NW 2652'];
    L.decal(k, 'potres:' + linhas[0] + len, len - 6, lado - 8, texto(linhas, '#34302a'), {
      at: [0, -lado / 2 - 0.15, z],
      to: g,
      face: 'front',
    });
    L.decal(k, 'potres-topo:' + linhas[0] + len, len - 6, lado - 8, texto(linhas, '#34302a'), {
      at: [0, 0, z + lado / 2 + 0.15],
      to: g,
    });
    L.contactShadow(k, len, lado, { to: g });
    k.onCircuit(dano(k, g, { at: [0, 0, z + lado / 2], radius: lado * 0.8 }, ['r']));
  },
};

/** Trechos do potenciômetro: a–w tem R·pos e w–b o restante; cada um aguenta a sua fração da potência. */
function divisor(v, pmax) {
  const x = clamp(v.pos / 100, 0, 1);
  const trecho = (id, a, b, f) => ({
    id,
    type: 'R',
    nodes: [a, b],
    R: Math.max(0.5, v.R * f),
    pmax: pmax * Math.max(f, 0.02),
  });
  return [trecho('aw', 'a', 'w', x), trecho('wb', 'w', 'b', 1 - x)];
}
const terminaisPot = () => ({ a: [-25, 0, 4], w: [0, 0, 4], b: [25, 0, 4] });
const leiturasPot = (v, s) =>
  s
    ? [
        ['Tensão no cursor (w − a)', si(s.v.w - s.v.a, 'V')],
        ['Tensão total (b − a)', si(s.v.b - s.v.a, 'V')],
        ['Corrente a → w', si(s.i.aw ?? 0, 'A')],
        ['Corrente w → b', si(s.i.wb ?? 0, 'A')],
        ...situacao(s, ['aw', 'wb'], 'Trilha queimada'),
      ]
    : [
        ['R entre a e w', si((v.R * v.pos) / 100, 'Ω')],
        ['R entre w e b', si(v.R * (1 - v.pos / 100), 'Ω')],
      ];
const paramsPot = (R) => [
  { key: 'R', label: 'Resistência total', unit: 'Ω', min: 100, max: 1000000, step: 100, value: R },
  { key: 'pos', label: 'Cursor (de a para b)', unit: '%', min: 0, max: 100, step: 1, value: 50 },
];
const codigo = (ohms) => L.capCode(ohms * 1e-12); // mesmos três dígitos, em ohms

const potenciometro = {
  id: 'elx-potenciometro',
  name: 'Potenciômetro',
  words: 'resistor variável divisor de tensão reostato volume',
  icon: 'M12 9a6 6 0 1 0 0 .01M12 9v4M6 19v2M12 21v-3M18 19v2',
  params: paramsPot(10000),
  readings: leiturasPot,
  model: 'Dois resistores em série, R·x e R·(1 − x), lineares. Cada trecho suporta a sua fração de 0,5 W.',
  circuit: (v) => ({ terminals: terminaisPot(), elements: divisor(v, 0.5) }),
  build(k, v) {
    const g = k.group();
    // O corpo fica atrás das três pernas, que entram em furos da mesma fileira.
    const body = new k.T.Group();
    body.position.y = 28;
    g.add(body);
    L.put(k, cilindro(k, 27, 18), L.material('#b9c0c8', 'brushed'), { at: [0, 0, 19], to: body });
    L.put(k, cilindro(k, 25, 5), L.material('#6e4f2a', 'epoxy'), { at: [0, 0, 8.5], to: body });
    L.put(k, cilindro(k, 11, 5), L.material('#d5dae0', 'chrome'), { at: [0, 0, 30], to: body });
    for (const [nome, p] of Object.entries(terminaisPot())) {
      L.leg(k, [p, [p[0] * 0.56, 4, 12]], { lift: 12, to: g, radius: 1.6 });
      L.decal(k, 'pot-t:' + nome, 10, 10, texto([nome], '#1d2532'), { at: [p[0], -10, 4.3], to: g });
    }
    L.knob(k, { at: [0, 0, 32], to: body, r: 19, axis: 'z', value: v.pos / 100, color: '#23262d', scale: false });
    const valor = si(v.R, 'Ω');
    L.decal(k, 'pot:' + valor, 34, 9, texto([`B${codigo(v.R)}  ${valor}`], '#20242c'), {
      at: [0, -27.4, 19],
      to: body,
      face: 'front',
    });
    L.contactShadow(k, 54, 54, { at: [0, 28, 0], to: g });
    k.onCircuit(dano(k, g, { at: [0, 28, 38], radius: 24 }, ['aw', 'wb']));
  },
};

const trimpot = {
  id: 'elx-trimpot',
  name: 'Trimpot',
  words: 'ajuste resistor variável multivoltas calibração',
  icon: 'M5 5h14v12H5zM9 11h6M12 8v6M7 17v4M12 17v4M17 17v4',
  params: paramsPot(10000),
  readings: leiturasPot,
  model: 'Dois resistores em série, R·x e R·(1 − x), lineares. Cada trecho suporta a sua fração de 0,25 W.',
  circuit: (v) => ({ terminals: terminaisPot(), elements: divisor(v, 0.25) }),
  build(k, v) {
    const g = k.group();
    for (const p of Object.values(terminaisPot()))
      L.leg(k, [p, [p[0] * 0.55, 0, 16]], { lift: 11, to: g, radius: 1.3 });
    L.put(k, roundBox(k, 36, 36, 18, 2), L.material('#1f5fbf', 'gloss'), { at: [0, 0, 24], to: g });
    L.put(k, cilindro(k, 9, 3), L.material('#d6a93f', 'metal', { roughness: 0.3 }), { at: [5, 5, 34.3], to: g });
    L.put(k, roundBox(k, 15, 3, 1.2, 0.3), L.material('#4a3a12', 'metal'), { at: [5, 5, 36], to: g }).rotation.z =
      ((135 - 270 * clamp(v.pos / 100, 0, 1)) * PI) / 180;
    L.decal(k, 'trim:' + codigo(v.R), 24, 11, texto([codigo(v.R)], '#eef4ff'), {
      at: [0, -18.2, 25],
      to: g,
      face: 'front',
    });
    L.contactShadow(k, 36, 36, { to: g });
    k.onCircuit(dano(k, g, { at: [0, 0, 37], radius: 18 }, ['aw', 'wb']));
  },
};

const DECADAS = [
  ['d100k', 100000, '×100k'],
  ['d10k', 10000, '×10k'],
  ['d1k', 1000, '×1k'],
  ['d100', 100, '×100'],
  ['d10', 10, '×10'],
  ['d1', 1, '×1'],
];
const totalDecada = (v) => DECADAS.reduce((sum, [key, peso]) => sum + Math.round(v[key]) * peso, 0);
/** Cada resistor interno aguenta 0,5 W: limita pela maior década em uso. */
const correnteDecada = (v) => Math.sqrt(0.5 / (DECADAS.find(([key]) => v[key] > 0)?.[1] ?? 1));
const decada = {
  id: 'elx-decada',
  name: 'Década resistiva',
  words: 'caixa de décadas resistência variável precisão',
  icon: 'M3 7h18v10H3zM7 12a1.5 1.5 0 1 0 .01 0M12 12a1.5 1.5 0 1 0 .01 0M17 12a1.5 1.5 0 1 0 .01 0M6 17v3M18 17v3',
  params: DECADAS.map(([key, peso, label]) => ({
    key,
    label: 'Chave ' + label,
    min: 0,
    max: 9,
    step: 1,
    value: peso === 1000 ? 1 : 0,
  })),
  readings: (v, s) =>
    s
      ? [['Resistência', si(totalDecada(v), 'Ω')], ...medidas(s, 'r'), ...situacao(s, ['r'])]
      : [
          ['Resistência', si(totalDecada(v), 'Ω')],
          ['Corrente máxima', si(correnteDecada(v), 'A')],
        ],
  model: 'Soma das seis décadas (mínimo de 0,01 Ω). Cada resistor interno suporta 0,5 W.',
  circuit: (v) => ({
    terminals: { a: [-50, -75, 4], b: [50, -75, 4] },
    elements: [resistencia(Math.max(0.01, totalDecada(v)), { imax: correnteDecada(v) })],
  }),
  build(k, v) {
    const g = k.group();
    L.instrumentCase(k, { w: 270, d: 100, h: 46, to: g, color: '#2f4a5c', shadow: false });
    L.contactShadow(k, 230, 90, { to: g, opacity: 0.4 });
    const topo = 52.7;
    const valor = totalDecada(v);
    L.faceplate(k, {
      w: 260,
      h: 90,
      at: [0, 0, topo],
      to: g,
      flat: true,
      key: 'decada:' + valor,
      paint: (p) => {
        p.text('DÉCADA RESISTIVA', 0, 37, { size: 8 });
        DECADAS.forEach(([key, , label], i) => {
          const x = -105 + i * 42;
          p.box(x, 24, 18, 16, { fill: '#10141c', r: 2 });
          p.text(String(Math.round(v[key])), x, 24, { size: 13, color: '#ffffff' });
          p.text(label, x, -36, { size: 7 });
        });
      },
    });
    DECADAS.forEach(([key], i) =>
      L.knob(k, { at: [-105 + i * 42, -16, topo], to: g, r: 12, axis: 'z', value: v[key] / 9, scale: false }),
    );
    L.put(k, roundBox(k, 150, 24, 12, 2), L.material('#1f232b', 'plastic'), { at: [0, -58, 8], to: g });
    L.bananaJack(k, { at: [-50, -75, 4], color: 'red', to: g });
    L.bananaJack(k, { at: [50, -75, 4], color: 'black', to: g });
    k.onCircuit(dano(k, g, { at: [0, 0, 70], radius: 30 }, ['r']));
  },
};

/* ================= Capacitores e bobinas ================= */

function leiturasCapacitor(v, s, farads) {
  if (!s)
    return [
      ['Capacitância', si(farads, 'F')],
      ['Tensão máxima', v.tensao + ' V'],
      ['Carga na tensão máxima', si(farads * +v.tensao, 'C')],
    ];
  const u = s.v.a - s.v.b;
  return [
    ['Tensão', si(u, 'V')],
    ['Corrente', si(s.i.c ?? 0, 'A')],
    ['Carga', si(farads * u, 'C')],
    ['Energia', si((farads * u * u) / 2, 'J')],
    ...situacao(s, ['c', 'rev'], s.burnt?.rev ? 'Danificado por polaridade invertida' : 'Dielétrico rompido (aberto)'),
  ];
}
const capacitor = (farads, v) => ({ id: 'c', type: 'C', nodes: ['a', 'b'], C: farads, vmax: +v.tensao });
const tensoes = (lista, value) => ({
  key: 'tensao',
  label: 'Tensão máxima',
  value,
  options: lista.map((u) => [String(u), u + ' V']),
});
const modeloC = 'Capacitor ideal, I = C·dU/dt. Acima da tensão máxima por 0,5 s o dielétrico rompe e o circuito abre.';

const ceramico = {
  id: 'elx-capacitor-ceramico',
  name: 'Capacitor cerâmico',
  words: 'disco lentilha condensador',
  icon: 'M2 12h8M10 6v12M14 6v12M14 12h8',
  params: [
    { key: 'C', label: 'Capacitância', unit: 'nF', min: 0.001, max: 1000, step: 0.001, value: 100 },
    tensoes([16, 50, 100, 500], '50'),
  ],
  readings: (v, s) => leiturasCapacitor(v, s, v.C * 1e-9),
  model: modeloC,
  circuit: (v) => ({ terminals: dois(), elements: [capacitor(v.C * 1e-9, v)] }),
  build(k, v) {
    const g = L.ceramicCap(k, { farads: v.C * 1e-9, volts: +v.tensao });
    k.onCircuit(dano(k, g, { at: [0, 0, 44], radius: 17 }, ['c']));
  },
};

const eletrolitico = {
  id: 'elx-capacitor-eletrolitico',
  name: 'Capacitor eletrolítico',
  words: 'polarizado alumínio filtro condensador',
  icon: 'M2 12h8M10 6v12M15 6c-2 4-2 8 0 12M14 12h8M5 5v4M3 7h4',
  params: [
    { key: 'C', label: 'Capacitância', unit: 'µF', min: 1, max: 10000, step: 1, value: 470 },
    tensoes([6.3, 10, 16, 25, 35, 50, 100], '25'),
  ],
  readings: (v, s) => leiturasCapacitor(v, s, v.C * 1e-6),
  model:
    'Terminal a é o + (a faixa marca o −). Sobretensão rompe; invertido, passa a conduzir acima de ~1 V e é danificado.',
  circuit: (v) => ({
    terminals: dois(),
    elements: [
      capacitor(v.C * 1e-6, v),
      // Só conduz com polaridade invertida: é a corrente de fuga que aquece o eletrolítico.
      { id: 'rev', type: 'D', nodes: ['b', 'a'], Is: 1e-12, n: 2, rs: 10, imax: 0.002 },
    ],
  }),
  build(k, v) {
    const farads = v.C * 1e-6;
    const g = L.electrolytic(k, { farads, volts: +v.tensao });
    const R = clamp(12 + 3.2 * Math.log10(v.C), 11, 23),
      topo = 8 + R * 2.25;
    let estufado;
    k.onCircuit(
      dano(k, g, { at: [0, 0, topo], radius: R }, ['c', 'rev'], (sim) => {
        estufado ??= L.put(
          k,
          new k.T.SphereGeometry(R - 3, 32, 16).scale(1, 1, 0.38),
          L.material('#5b5247', 'metal', { roughness: 0.6 }),
          { at: [0, 0, topo - 0.5] },
        );
        estufado.visible = sim;
      }),
    );
  },
};

const poliester = {
  id: 'elx-capacitor-poliester',
  name: 'Capacitor de poliéster',
  words: 'filme MKT condensador',
  icon: 'M2 12h5M7 6h10v12H7zM10 9v6M14 9v6M17 12h5',
  params: [
    { key: 'C', label: 'Capacitância', unit: 'nF', min: 1, max: 4700, step: 1, value: 220 },
    tensoes([63, 100, 250, 400, 630], '250'),
  ],
  readings: (v, s) => leiturasCapacitor(v, s, v.C * 1e-9),
  model: modeloC,
  circuit: (v) => ({ terminals: dois(), elements: [capacitor(v.C * 1e-9, v)] }),
  build(k, v) {
    const g = L.filmCap(k, { farads: v.C * 1e-9, volts: +v.tensao });
    k.onCircuit(dano(k, g, { at: [0, 0, 38], radius: 19 }, ['c']));
  },
};

const resistenciaBobina = (v) => Math.max(0.05, v.rs);
const indutor = {
  id: 'elx-indutor',
  name: 'Indutor',
  words: 'bobina toroide solenoide choke',
  icon: 'M2 14h3a2.5 3 0 0 1 5 0a2.5 3 0 0 1 4 0a2.5 3 0 0 1 5 0h3',
  params: [
    { key: 'L', label: 'Indutância', unit: 'mH', min: 0.01, max: 10000, step: 0.01, value: 10 },
    { key: 'rs', label: 'Resistência do fio', unit: 'Ω', min: 0.05, max: 100, step: 0.05, value: 0.5 },
    { key: 'imax', label: 'Corrente máxima', unit: 'A', min: 0.05, max: 10, step: 0.05, value: 1 },
  ],
  readings: (v, s) =>
    s
      ? [
          ['Tensão', si(s.v.a - s.v.b, 'V')],
          ['Corrente', si(s.i.l ?? 0, 'A')],
          ['Energia', si((v.L * 1e-3 * (s.i.l ?? 0) ** 2) / 2, 'J')],
          ...situacao(s, ['l', 'r'], 'Enrolamento rompido'),
        ]
      : [
          ['Indutância', si(v.L * 1e-3, 'H')],
          ['τ = L/R do fio', si((v.L * 1e-3) / resistenciaBobina(v), 's')],
        ],
  model: 'U = L·dI/dt em série com a resistência do fio; sem saturação do núcleo nem capacitância parasita.',
  circuit: (v) => ({
    terminals: dois(),
    elements: [
      { id: 'l', type: 'L', nodes: ['a', 'm'], L: v.L * 1e-3, imax: v.imax },
      { id: 'r', type: 'R', nodes: ['m', 'b'], R: resistenciaBobina(v) },
    ],
  }),
  build(k, v) {
    // Mais indutância, mais espiras (só sugestivo).
    const g = L.toroid(k, { turns: 14 + 4 * Math.log10(v.L / 0.01) });
    const nome = si(v.L * 1e-3, 'H');
    L.decal(k, 'ind:' + nome, 30, 11, texto([nome], '#20242c'), { at: [0, 0, 1], to: g });
    k.onCircuit(dano(k, g, { at: [0, 0, 22], radius: 28 }, ['l']));
  },
};

/** Bobina em hélice no braço do núcleo, com carretel. */
function bobina(k, g, x, voltas, fioR) {
  const points = [];
  const raio = 23,
    z0 = 30,
    altura = 44;
  for (let i = 0; i <= voltas * 18; i++) {
    const t = i / (voltas * 18),
      a = -PI / 2 + t * voltas * PI * 2;
    points.push(new k.T.Vector3(x + raio * Math.cos(a), raio * Math.sin(a), z0 + t * altura));
  }
  L.put(k, cilindro(k, 20.5, altura + 4), L.material('#d9b23c', 'plastic'), { at: [x, 0, z0 + altura / 2], to: g });
  L.put(
    k,
    new k.T.TubeGeometry(new k.T.CatmullRomCurve3(points), voltas * 28, fioR, 7),
    L.material('#b8602a', 'enamel'),
    { to: g },
  );
  for (const z of [z0 - 4, z0 + altura + 4])
    L.put(k, cilindro(k, 27, 3), L.material('#23262d', 'plastic'), { at: [x, 0, z], to: g });
}
const transformador = {
  id: 'elx-transformador',
  name: 'Transformador',
  words: 'trafo primário secundário bobinas indução mútua',
  icon: 'M10 4v16M14 4v16M8 6c-4 0-4 4 0 4c-4 0-4 4 0 4c-4 0-4 4 0 4M16 6c4 0 4 4 0 4c4 0 4 4 0 4c4 0 4 4 0 4',
  params: [
    { key: 'ratio', label: 'Relação N1/N2', min: 0.1, max: 20, step: 0.1, value: 10 },
    { key: 'L1', label: 'Indutância do primário', unit: 'H', min: 0.1, max: 50, step: 0.1, value: 5 },
    { key: 'coupling', label: 'Acoplamento', min: 0.5, max: 0.999, step: 0.001, value: 0.995 },
    { key: 'imax', label: 'Corrente máxima no primário', unit: 'A', min: 0.05, max: 5, step: 0.05, value: 0.5 },
  ],
  readings: (v, s) =>
    s
      ? [
          ['Primário (p1 − p2)', si(s.v.p1 - s.v.p2, 'V')],
          ['Secundário (s1 − s2)', si(s.v.s1 - s.v.s2, 'V')],
          ['Corrente no primário', si(s.i.k ?? 0, 'A')],
          ['Relação N1/N2', n3(v.ratio)],
          ...situacao(s, ['k'], 'Enrolamento queimado'),
        ]
      : [
          ['Relação N1/N2', n3(v.ratio)],
          ['Indutância do secundário', si(v.L1 / v.ratio ** 2, 'H')],
          ['Us ideal com Up = 127 V', si(127 / v.ratio, 'V')],
        ],
  model:
    'Indutâncias acopladas: Us ≈ k·Up·N2/N1 em alternada; não transforma tensão contínua. Sem perdas no núcleo nem saturação.',
  circuit: (v) => ({
    terminals: { p1: [-100, -25, 4], p2: [-100, 25, 4], s1: [100, -25, 4], s2: [100, 25, 4] },
    elements: [
      {
        id: 'k',
        type: 'K',
        nodes: ['p1', 'p2', 's1', 's2'],
        ratio: v.ratio,
        L1: v.L1,
        coupling: v.coupling,
        imax: v.imax,
      },
    ],
  }),
  build(k, v) {
    const g = k.group();
    L.put(k, roundBox(k, 180, 80, 3, 1), L.material('#3b3f47', 'paint'), { at: [0, 0, 1.5], to: g });
    // Núcleo laminado em quadro: lâminas empilhadas em y.
    for (let i = 0; i < 9; i++) {
      const y = -16 + i * 4,
        mat = () => L.material(i % 2 ? '#5c6470' : '#707986', 'brushed', { metalness: 0.7 });
      for (const z of [13, 91]) L.put(k, roundBox(k, 128, 3.7, 20, 0.5), mat(), { at: [0, y, z], to: g });
      for (const x of [-54, 54]) L.put(k, roundBox(k, 20, 3.7, 58, 0.5), mat(), { at: [x, y, 52], to: g });
    }
    const voltas = (f) => Math.round(clamp(10 * f, 4, 20));
    const n1 = voltas(Math.sqrt(v.ratio)),
      n2 = voltas(1 / Math.sqrt(v.ratio));
    bobina(k, g, -54, n1, Math.min(1.8, 18 / n1));
    bobina(k, g, 54, n2, Math.min(1.8, 18 / n2));
    for (const [s, nome] of [
      [-1, 'P'],
      [1, 'S'],
    ]) {
      // As pontas saem de cima e de baixo da bobina e descem por fora até os terminais.
      for (const [y, z] of [
        [-25, 30],
        [25, 74],
      ]) {
        L.lead(
          k,
          [
            [s * 54, Math.sign(y) * 23, z],
            [s * 84, y, z],
            [s * 88, y, 4],
            [s * 100, y, 4],
          ],
          { to: g, radius: 1.5, color: '#b8602a' },
        );
        L.pad(k, [s * 100, y, 4], { to: g });
      }
      L.decal(k, 'trafo:' + nome, 18, 18, texto([nome], '#f1f3f6'), { at: [s * 78, 0, 3.3], to: g });
    }
    const relacao = `N1:N2 = ${n3(v.ratio)}:1`;
    L.decal(k, 'trafo:' + relacao, 74, 11, texto([relacao], '#f1f3f6'), { at: [0, -31, 3.3], to: g });
    L.contactShadow(k, 180, 80, { to: g });
    k.onCircuit(dano(k, g, { at: [-54, 0, 80], radius: 30 }, ['k']));
  },
};

/* ================= Proteção e sensores ================= */

const nomeCorrente = (a) => (a < 1 ? Math.round(a * 1000) + ' mA' : n3(a) + ' A');
const fusivel = {
  id: 'elx-fusivel',
  name: 'Fusível',
  words: 'proteção curto-circuito sobrecorrente vidro',
  icon: 'M2 12h4M18 12h4M6 8h12v8H6zM9 8v8M15 8v8M6 12h12',
  params: [
    {
      key: 'corrente',
      label: 'Corrente nominal',
      value: '0.5',
      options: [0.05, 0.1, 0.25, 0.5, 1, 2, 5].map((a) => [String(a), nomeCorrente(a)]),
    },
  ],
  readings: (v, s) =>
    s
      ? [
          ['Corrente', si(s.i.r ?? 0, 'A')],
          ['Corrente nominal', nomeCorrente(+v.corrente)],
          ['Estado', s.burnt?.r ? 'Queimado (aberto)' : 'Inteiro'],
          ['Tensão', si(s.v.a - s.v.b, 'V')],
        ]
      : [
          ['Corrente nominal', nomeCorrente(+v.corrente)],
          ['Rompe acima de', nomeCorrente(1.25 * +v.corrente)],
        ],
  model:
    'Modelo simplificado: rompe após 0,5 s acima de 1,25 vez a corrente nominal. O real segue uma curva tempo × corrente.',
  circuit: (v) => ({
    terminals: dois(),
    elements: [resistencia(Math.max(0.01, 0.1 / +v.corrente), { imax: 1.25 * +v.corrente })],
  }),
  build(k, v) {
    const g = k.group();
    const z = 22;
    L.put(k, roundBox(k, 86, 26, 7, 2), L.material('#23262d', 'plastic'), { at: [0, 0, 12], to: g });
    for (const s of [-1, 1]) {
      L.leg(
        k,
        [
          [s * 50, 0, 4],
          [s * 36, 0, 14],
        ],
        { lift: 14, to: g, radius: 1.6 },
      );
      for (const y of [-9.5, 9.5])
        L.put(k, roundBox(k, 9, 2, 18, 0.5), L.material('#d6a93f', 'metal'), { at: [s * 30, y, 15], to: g });
      L.put(k, cilindro(k, 10, 14, 'x'), L.material('#cdd3da', 'chrome'), { at: [s * 30, 0, z], to: g });
    }
    const elo = (x, len, inclinacao, dz) => {
      const m = L.put(k, cilindro(k, 0.9, len, 'x'), L.material('#e4e8ee', 'metal'), {
        at: [x, 0, z + dz],
        to: g,
      });
      m.rotation.y = inclinacao;
      return m;
    };
    const inteiro = elo(0, 46, 0, 0),
      pedacos = [elo(-15, 17, 0.32, -3), elo(16, 14, -0.45, -3.5)];
    pedacos.forEach((p) => (p.visible = false));
    const vidro = L.material('#dceeff', 'gloss', {
      transparent: true,
      opacity: 0.22,
      depthWrite: false,
      roughness: 0.04,
      clearcoat: 1,
    });
    L.put(k, cilindro(k, 9.4, 46, 'x'), vidro, { at: [0, 0, z], to: g });
    const fuligem = L.material('#2a1d14', 'plastic', { transparent: true, opacity: 0.6, depthWrite: false });
    const mancha = L.put(k, cilindro(k, 9.6, 14, 'x'), fuligem, { at: [1, 0, z], to: g });
    mancha.visible = false;
    const nome = nomeCorrente(+v.corrente);
    L.decal(k, 'fus:' + nome, 44, 9, texto([`F ${nome} 250V`], '#e8ecf2'), {
      at: [0, -13.2, 12],
      to: g,
      face: 'front',
    });
    L.contactShadow(k, 86, 26, { to: g });
    k.onCircuit((s) => {
      const rompido = !!s?.burnt?.r;
      inteiro.visible = !rompido;
      mancha.visible = rompido;
      pedacos.forEach((p) => (p.visible = rompido));
    });
  },
};

const lux = (v) => 10 ** (-2 + v.luz * 0.06);
const ohmsLdr = (v) => Math.min(1e6, 10000 * (lux(v) / 10) ** -0.7);
const ldr = {
  id: 'elx-ldr',
  name: 'LDR',
  words: 'fotorresistor sensor de luz célula fotoelétrica',
  icon: 'M12 14a6 6 0 1 0 .01 0M9 12h5v2h-4v2h5M4 3l4 4M10 2l2 4M2 9l4 2',
  params: [{ key: 'luz', label: 'Luz ambiente', unit: '%', min: 0, max: 100, step: 1, value: 50 }],
  readings: (v, s) => [['Iluminância', n3(lux(v)) + ' lx'], ['Resistência', si(ohmsLdr(v), 'Ω')], ...medidas(s, 'r')],
  model:
    'R = 10 kΩ·(E/10 lx)^−0,7, até 1 MΩ; a luz é o parâmetro da peça (escala logarítmica), não a das lâmpadas da cena.',
  circuit: (v) => ({ terminals: dois(), elements: [resistencia(ohmsLdr(v), { pmax: 0.1 })] }),
  build(k, v) {
    const g = k.group();
    for (const s of [-1, 1])
      L.leg(
        k,
        [
          [s * 50, 0, 4],
          [s * 9, 0, 11],
          [s * 9, 0, 15],
        ],
        { lift: 11, to: g, radius: 1.2, bend: 3 },
      );
    L.put(k, cilindro(k, 21, 9), L.material('#e0d3b4', 'ceramic'), { at: [0, 0, 18], to: g });
    L.decal(
      k,
      'ldr-face',
      40,
      40,
      (ctx, W) => {
        const c = W / 2;
        ctx.fillStyle = '#c9762f';
        ctx.beginPath();
        ctx.arc(c, c, c * 0.96, 0, PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#f0e3c0';
        ctx.lineWidth = W * 0.045;
        ctx.lineJoin = 'round';
        ctx.beginPath();
        for (let i = 0; i < 7; i++) {
          const y = c + (i - 3) * W * 0.11,
            half = Math.sqrt(Math.max(0, (c * 0.78) ** 2 - (y - c) ** 2)),
            lado = i % 2 ? -1 : 1;
          ctx.lineTo(c - lado * half, y);
          ctx.lineTo(c + lado * half, y);
        }
        ctx.stroke();
      },
      { at: [0, 0, 22.8], to: g },
    );
    L.put(
      k,
      new k.T.CircleGeometry(20.5, 48),
      L.material('#ffffff', 'gloss', { transparent: true, opacity: 0.1, depthWrite: false, clearcoat: 1 }),
      { at: [0, 0, 23.4], to: g },
    );
    L.glow(k, { at: [0, 0, 62], to: g, color: '#ffd45a', size: 64, level: v.luz / 100 });
    L.contactShadow(k, 42, 42, { to: g });
    k.onCircuit(dano(k, g, { at: [0, 0, 24], radius: 18 }, ['r']));
  },
};

const ohmsNtc = (v) => +v.r25 * Math.exp(v.beta * (1 / (v.temp + 273.15) - 1 / 298.15));
const ntc = {
  id: 'elx-ntc',
  name: 'Termistor NTC',
  words: 'sensor de temperatura térmico resistor',
  icon: 'M10 4a2 2 0 0 1 4 0v10a4 4 0 1 1-4 0zM12 9v8M3 20l4-4h0',
  params: [
    { key: 'temp', label: 'Temperatura', unit: '°C', min: -20, max: 120, step: 1, value: 25 },
    {
      key: 'r25',
      label: 'Resistência a 25 °C',
      value: '10000',
      options: [
        ['1000', '1 kΩ'],
        ['4700', '4,7 kΩ'],
        ['10000', '10 kΩ'],
        ['100000', '100 kΩ'],
      ],
    },
    { key: 'beta', label: 'Constante B', unit: 'K', min: 3000, max: 4500, step: 10, value: 3950 },
  ],
  readings: (v, s) => [['Resistência', si(ohmsNtc(v), 'Ω')], ['Temperatura', v.temp + ' °C'], ...medidas(s, 'r')],
  model: 'R = R25·exp[B·(1/T − 1/298,15 K)]. O autoaquecimento é desprezado: a temperatura é o parâmetro da peça.',
  circuit: (v) => ({ terminals: dois(), elements: [resistencia(ohmsNtc(v), { pmax: 0.5 })] }),
  build(k, v) {
    const g = k.group();
    for (const s of [-1, 1])
      L.leg(
        k,
        [
          [s * 50, 0, 4],
          [s * 13, 0, 11],
          [s * 6, 0, 16],
          [s * 6, 0, 22],
        ],
        { lift: 11, to: g, radius: 1.1 },
      );
    const mat = L.material('#1d4d3a', 'gloss');
    L.put(k, new k.T.SphereGeometry(15, 32, 24).scale(1, 0.4, 1), mat, { at: [0, 0, 32], to: g });
    for (const s of [-1, 1])
      L.put(k, new k.T.SphereGeometry(3.4, 16, 12).scale(1, 0.9, 1.9), mat, { at: [s * 6, 0, 20], to: g });
    const marca = codigo(+v.r25);
    L.decal(k, 'ntc:' + marca, 19, 12, texto(['NTC', marca], '#e9f3ec'), {
      at: [0, -6.3, 32],
      to: g,
      face: 'front',
    });
    // Halo quente ou frio conforme a temperatura ajustada.
    const desvio = v.temp - 25;
    L.glow(k, {
      at: [0, 0, 32],
      to: g,
      color: desvio > 0 ? '#ff6a2a' : '#5ab4ff',
      size: 70,
      level: clamp(Math.abs(desvio) / 95, 0, 0.7),
    });
    L.contactShadow(k, 32, 14, { to: g });
    k.onCircuit(dano(k, g, { at: [0, 0, 36], radius: 16 }, ['r']));
  },
};

/* ================= Auxiliares de desenho ================= */

const roundBox = (k, w, d, h, r) => new RoundedBoxGeometry(w, d, h, 3, Math.min(r, w / 2.05, d / 2.05, h / 2.05));
function cilindro(k, r, h, axis = 'z') {
  const g = new k.T.CylinderGeometry(r, r, h, 40);
  return axis === 'x' ? g.rotateZ(-PI / 2) : g.rotateX(PI / 2);
}
/** Pintor de linhas de texto centralizadas para L.decal. */
function texto(linhas, cor) {
  return (ctx, W, H) => {
    ctx.fillStyle = cor;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const passo = H / linhas.length;
    linhas.forEach((linha, i) => {
      let size = passo * 0.82;
      ctx.font = `700 ${size}px system-ui, sans-serif`;
      const largura = ctx.measureText(linha).width;
      if (largura > W * 0.94) ctx.font = `700 ${(size *= (W * 0.94) / largura)}px system-ui, sans-serif`;
      ctx.fillText(linha, W / 2, passo * (i + 0.5));
    });
  };
}

// Peças de bancada: não se encaixam na protoboard; ligam-se a ela com jumpers.
for (const p of [juncao, placa, decada, transformador]) p.bench = true;

export default comLeiturasCA({
  groups: [
    { name: 'Ligações e placas', parts: [fio, juncao, protoboard, placa] },
    { name: 'Resistores', parts: [resistor, resistorPotencia, potenciometro, trimpot, decada] },
    { name: 'Capacitores e bobinas', parts: [ceramico, eletrolitico, poliester, indutor, transformador] },
    { name: 'Proteção e sensores', parts: [fusivel, ldr, ntc] },
  ],
  scenes: [],
});
