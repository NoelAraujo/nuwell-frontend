// circuitikz → circuito elétrico do laboratório. Puro (sem DOM, sem Three.js, sem TeX).
// Plano, subconjunto aceito e próximos passos: docs/PLANO-TIKZ-CIRCUITO-3D.md.
//
//   código ─► leitura (coordenadas, fios, componentes) ─► nós (quem encosta em quem) ─► peças do catálogo `elx-`
//
// A ligação sai da geometria do desenho: as mesmas âncoras do circuitikz, medidas com o TeX que o projeto embarca
// (1.8.5). Nada depende da imagem. O leitor não conhece posições em 3D: devolve, para cada peça, em que nó está cada
// terminal. Quem posiciona (bancada ou protoboard) parte daí.
//
// `% nuwell: R1 peca=elx-ldr luz=30` é comentário para o TeX e escolhe peça e parâmetros aqui.

const LIMITE = 50_000; // caracteres, como em lib/tikz/source.ts
const TOQUE = 0.02; // cm: distância em que dois pontos do desenho são o mesmo
const QUASE = 0.12; // cm: perto demais para ser de propósito
const COMPRIMENTO = 1.4; // cm: bipoles/length padrão, base de todas as medidas abaixo

/* ================= Tabelas do circuitikz ================= */

const variantes = (...nomes) =>
  nomes.flatMap((n) =>
    /^\w+D$/.test(n) || n === 'D' ? [n, n + '*', n + '-', n + 'o'] : [n, `full ${n}`, `empty ${n}`, `stroke ${n}`],
  );

/**
 * Componentes de `to[...]`. `corpo`: metade do comprimento do símbolo (cm); o resto do caminho é fio.
 * `mais`: por qual ponta entra o terminal positivo (`a` = início do caminho), conferido no desenho.
 */
const BIPOLOS = {
  resistor: {
    chaves: ['R', 'resistor', 'american resistor', 'european resistor', 'generic'],
    corpo: 0.56,
    prefixo: 'R',
    unidade: 'Ω',
  },
  reostato: {
    chaves: ['vR', 'variable resistor', 'variable american resistor', 'variable european resistor'],
    corpo: 0.56,
    prefixo: 'P',
    unidade: 'Ω',
  },
  potenciometro: {
    chaves: ['pR', 'potentiometer', 'american potentiometer', 'european potentiometer'],
    corpo: 0.56,
    prefixo: 'P',
    unidade: 'Ω',
    cursor: [0, 0.56],
  },
  ldr: {
    chaves: ['ldR', 'light dependent resistor', 'phR', 'photoresistor'],
    corpo: 0.56,
    prefixo: 'LDR',
    unidade: 'Ω',
  },
  ntc: { chaves: ['thR', 'thRn', 'thermistor', 'thermistor ntc'], corpo: 0.56, prefixo: 'NTC', unidade: 'Ω' },
  capacitor: { chaves: ['C', 'capacitor'], corpo: 0.14, prefixo: 'C', unidade: 'F' },
  eletrolitico: {
    chaves: ['eC', 'elko', 'ecapacitor', 'cC', 'curved capacitor'],
    corpo: 0.14,
    prefixo: 'C',
    unidade: 'F',
  },
  polar: { chaves: ['pC', 'polar capacitor'], corpo: 0.14, prefixo: 'C', unidade: 'F' },
  indutor: {
    chaves: ['L', 'inductor', 'cute inductor', 'american inductor', 'european inductor'],
    corpo: 0.42,
    prefixo: 'L',
    unidade: 'H',
  },
  diodo: { chaves: variantes('D', 'diode'), corpo: 0.28, prefixo: 'D' },
  schottky: { chaves: variantes('sD', 'Schottky diode'), corpo: 0.28, prefixo: 'D' },
  zener: { chaves: variantes('zD', 'Zener diode', 'zzD', 'ZZener diode'), corpo: 0.28, prefixo: 'DZ', unidade: 'V' },
  led: { chaves: variantes('leD', 'led'), corpo: 0.28, prefixo: 'LED' },
  fotodiodo: { chaves: variantes('pD', 'photodiode'), corpo: 0.28, prefixo: 'FD' },
  bateria: { chaves: ['battery', 'battery1', 'battery2'], corpo: 0.21, prefixo: 'B', unidade: 'V', rotulo: 'v' },
  fonte: {
    chaves: [
      ...['V', 'vsource', 'voltage source', 'dcvsource', 'vsourceAM', 'vsourceEU'],
      ...['american voltage source', 'european voltage source', 'ceV', 'vsourceC', 'cute european voltage source'],
    ],
    corpo: 0.42,
    prefixo: 'V',
    unidade: 'V',
    rotulo: 'v',
  },
  senoidal: {
    chaves: ['sV', 'vsourcesin', 'sinusoidal voltage source'],
    corpo: 0.42,
    prefixo: 'V',
    unidade: 'V',
    rotulo: 'v',
    onda: 'sine',
  },
  quadrada: {
    chaves: ['sqV', 'vsourcesquare', 'square voltage source'],
    corpo: 0.42,
    prefixo: 'V',
    unidade: 'V',
    rotulo: 'v',
    onda: 'square',
  },
  triangular: {
    chaves: ['tV', 'vsourcetri', 'triangle voltage source'],
    corpo: 0.42,
    prefixo: 'V',
    unidade: 'V',
    rotulo: 'v',
    onda: 'triangle',
  },
  lampada: { chaves: ['lamp', 'bulb', 'wbulb'], corpo: 0.42, prefixo: 'L', unidade: 'V' },
  chaveAberta: {
    chaves: [
      ...['switch', 'spst', 'cspst', 'closing switch', 'nos', 'normal open switch', 'onos', 'cnos'],
      ...['opening normal open switch', 'closing normal open switch', 'cosw', 'cute open switch'],
      ...['ccgsw', 'cute closing switch'],
    ],
    corpo: 0.245,
    prefixo: 'S',
  },
  chaveFechada: {
    chaves: [
      ...['ospst', 'opening switch', 'ncs', 'normal closed switch', 'oncs', 'cncs', 'opening normal closed switch'],
      ...['closing normal closed switch', 'ccsw', 'cute closed switch', 'cogsw', 'cute opening switch'],
    ],
    corpo: 0.245,
    prefixo: 'S',
  },
  botao: {
    chaves: ['nopb', 'push button', 'normally open push button', 'nopbc', 'normally open push button closed'],
    corpo: 0.35,
    prefixo: 'S',
  },
  botaoNF: {
    chaves: ['ncpb', 'normally closed push button', 'ncpbo', 'normally closed push button open'],
    corpo: 0.35,
    prefixo: 'S',
  },
  fusivel: {
    chaves: ['fuse', 'afuse', 'asymmetric fuse', 'wfuse', 'wiggly fuse'],
    corpo: 0.35,
    prefixo: 'F',
    unidade: 'A',
  },
  voltimetro: { chaves: ['voltmeter'], corpo: 0.42, prefixo: 'VM', unidade: 'V' },
  amperimetro: { chaves: ['ammeter'], corpo: 0.42, prefixo: 'AM', unidade: 'A' },
  falante: { chaves: ['loudspeaker'], corpo: 0.56, prefixo: 'FTE', unidade: 'Ω' },
  buzzer: { chaves: ['buzzer', 'rbuzzer'], corpo: 0.28, prefixo: 'BZ', unidade: 'V' },
  fio: { chaves: ['short', 'crossing', 'xing'], fio: true },
  aberto: { chaves: ['open'], aberto: true },
};
const BIPOLO_DE = new Map(Object.entries(BIPOLOS).flatMap(([tipo, b]) => b.chaves.map((c) => [c, tipo])));

/** Existem no circuitikz e têm sentido elétrico, mas o laboratório ainda não tem peça ou conversão. */
const SEM_PECA = {
  'fonte de corrente': [
    'I',
    'isource',
    'current source',
    'american current source',
    'european current source',
    'sI',
    'isourceAM',
    'dcisource',
  ],
  'fonte controlada': [
    'cV',
    'cI',
    'cvsource',
    'cisource',
    'controlled voltage source',
    'controlled current source',
    'csV',
    'csI',
    'american controlled voltage source',
    'american controlled current source',
  ],
  'termistor PTC': ['thRp', 'thermistor ptc'],
  'capacitor variável': ['vC', 'variable capacitor'],
  'indutor variável': ['vL', 'variable inductor'],
  'tiristor no caminho': ['Ty', 'thyristor', 'Tr', 'triac'],
  'medidor genérico (use voltmeter ou ammeter)': [
    'rmeter',
    'rmeterwa',
    'smeter',
    'ohmmeter',
    'oscope',
    'qvprobe',
    'qiprobe',
  ],
  'transistor no caminho (use node[npn])': ['Tnpn', 'Tpnp', 'Tnmos', 'Tpmos', 'Tnigfete', 'Tpigfete'],
};
const SEM_PECA_DE = new Map(Object.entries(SEM_PECA).flatMap(([nome, cs]) => cs.map((c) => [c, nome])));

const tbj = (sinal) => ({ B: [-0.84, 0], C: [0, 0.77 * sinal], E: [0, -0.77 * sinal] });
const mos = (sinal, g = 0) => ({ G: [-0.98, g], D: [0, 0.77 * sinal], S: [0, -0.77 * sinal] });
const portaUS = { 'in 1': [-1.386, 0.28], 'in 2': [-1.386, -0.28], out: [0.154, 0] };
const portaEU = { 'in 1': [-1.764, 0.2275], 'in 2': [-1.764, -0.2275], out: [0.196, 0] };
const portaIEEE = { 'in 1': [-1.0812, 0.28], 'in 2': [-1.0812, -0.28], out: [1.0812, 0] };

/** Componentes de `node[...]`: terminais na posição real das âncoras (cm, escala 1). */
const FORMAS = {
  'op amp': {
    tipo: 'ampop',
    prefixo: 'U',
    terminais: {
      '+': [-1.19, -0.49],
      '-': [-1.19, 0.49],
      out: [1.19, 0],
      up: [-0.0833, 0.539],
      down: [-0.0833, -0.539],
    },
  },
  npn: { tipo: 'npn', prefixo: 'Q', terminais: tbj(1) },
  pnp: { tipo: 'pnp', prefixo: 'Q', terminais: tbj(-1) },
  nmos: { tipo: 'nmos', prefixo: 'M', terminais: mos(1) },
  pmos: { tipo: 'pmos', prefixo: 'M', terminais: mos(-1) },
  nfet: { tipo: 'nmos', prefixo: 'M', terminais: mos(1) },
  pfet: { tipo: 'pmos', prefixo: 'M', terminais: mos(-1) },
  nigfete: { tipo: 'nmos', prefixo: 'M', terminais: mos(1, -0.2695) },
  pigfete: { tipo: 'pmos', prefixo: 'M', terminais: mos(-1, 0.2695) },
  spdt: {
    tipo: 'spdt',
    prefixo: 'S',
    terminais: { in: [-0.595, 0], 'out 1': [0.595, 0.315], 'out 2': [0.595, -0.315] },
  },
  elmech: { tipo: 'motor', prefixo: 'MT', terminais: { top: [0, 0.56], bottom: [0, -0.56] } },
  dipchip: { tipo: 'dip', prefixo: 'U' },
};
for (const fn of ['and', 'or', 'nand', 'nor', 'xor'])
  for (const [estilo, terminais] of [
    ['american', portaUS],
    ['european', portaEU],
    ['ieeestd', portaIEEE],
  ])
    FORMAS[`${estilo} ${fn} port`] = { tipo: 'porta', fn, prefixo: 'G', terminais };
FORMAS['american not port'] = { tipo: 'porta', fn: 'not', prefixo: 'G', terminais: { in: [-0.7, 0], out: [0.7, 0] } };
FORMAS['european not port'] = {
  tipo: 'porta',
  fn: 'not',
  prefixo: 'G',
  terminais: { in: [-1.764, 0], out: [0.196, 0] },
};
FORMAS['ieeestd not port'] = {
  tipo: 'porta',
  fn: 'not',
  prefixo: 'G',
  terminais: { in: [-0.8769, 0], out: [0.8769, 0] },
};

const ANCORA = {
  ...{ base: 'B', collector: 'C', emitter: 'E', gate: 'G', drain: 'D', source: 'S' },
  ...{ 'non inverting input': '+', 'inverting input': '-', 'v+': '+', 'v-': '-' },
};
const TERRAS = new Set([
  'ground',
  'rground',
  'sground',
  'tground',
  'cground',
  'nground',
  'pground',
  'eground',
  'sfground',
]);
const TRILHOS = new Set(['vcc', 'vdd', 'vee', 'vss']);
const JUNCOES = new Set(['circ', 'ocirc', 'fullcirc', 'diamondpole', 'odiamondpole', 'squarepole', 'osquarepole']);
/** Formas do circuitikz reconhecidas, sem conversão nesta versão. */
const FORMAS_SEM_PECA =
  /^(transformer|transformer core|gyrator|njfet|pjfet|nigbt|pigbt|nigfetd|pigfetd|nmosd|pmosd|hemt|triode|inst amp|fd op amp|gm amp|plain amp|buffer|schmitt|invschmitt|flipflop.*|muxdemux|ALU|rotaryswitch|bare7seg|qfpchip|.*(xnor|buffer|blank).* port|nujt|pujt|spdt.+|cute spdt.*|antenna|bareantenna)$/;

/** Chaves de `to[...]` sem efeito elétrico. */
const CHAVE_ROTULO = /^(l2?|a2?|v|i|f|label|annotation|voltage|current)([_^<>]|\^<|\^>|_<|_>|<\^|>\^|<_|>_)*$/;
const CHAVE_DESENHO =
  /^(color|draw|fill|text|thick|thin|very thick|very thin|ultra thick|line width|line cap|line join|rounded corners|sloped|(l2|a2|l|a|i|v|f|label|voltage|current)[ /].*|bipoles\/.*|resistors\/.*|capacitors\/.*|sources\/.*|diodes\/.*|font|red|blue|green|black|white|gray|orange|yellow|cyan|magenta|violet|purple|brown|pink|teal|t1?|text rotate|straight voltages|american.*|european.*|mirror|invert|mirrored|inverted|reversed|name|n|bipole nodes|cute.*|opacity|out|in|looseness|bend left|bend right|relative|every .*|node font|solid)$/;
const POLOS = /^[o*d.]?-[o*d.]?$/;
const SETA =
  /^(<.*|.*>|.*-(latex|stealth|Latex|Stealth|to)|(latex|stealth|Latex|Stealth)-.*|\{?(Latex|Stealth).*-.*|.*-\{.*\})$/;

/* ================= Peças do catálogo ================= */

/** Ordem dos terminais das peças de dois terminais: [primeiro ou positivo, segundo]. */
const PARES = {
  'elx-diodo-1n4007': ['a', 'k'],
  'elx-diodo-1n4148': ['a', 'k'],
  'elx-schottky': ['a', 'k'],
  'elx-zener': ['a', 'k'],
  'elx-led': ['a', 'k'],
  'elx-fotodiodo': ['a', 'k'],
  'elx-fonte': ['pos', 'neg'],
  'elx-gerador': ['pos', 'neg'],
  'elx-pilha': ['pos', 'neg'],
  'elx-pilhas': ['pos', 'neg'],
  'elx-bateria9': ['pos', 'neg'],
  'elx-voltimetro': ['pos', 'neg'],
  'elx-amperimetro': ['pos', 'neg'],
};
for (const id of [
  ...['resistor', 'resistor-potencia', 'capacitor-ceramico', 'capacitor-eletrolitico', 'capacitor-poliester'],
  ...['indutor', 'fusivel', 'ldr', 'ntc', 'chave', 'chave-faca', 'botao', 'botao-nf', 'lampada', 'buzzer', 'falante'],
  ...['motor', 'ventoinha'],
])
  PARES['elx-' + id] = ['a', 'b'];

const TRES = { npn: ['elx-bc547', 'elx-2n2222'], pnp: ['elx-bc557'], nmos: ['elx-mosfet-n'], pmos: ['elx-mosfet-p'] };
const PINOS_TRES = { B: 'b', C: 'c', E: 'e', G: 'g', D: 'd', S: 's' };

/** Amplificadores e comparadores: canal usado e pinos de alimentação. */
const AMPOPS = {
  'elx-741': { '+': 'p3', '-': 'p2', out: 'p6', up: 'p7', down: 'p4' },
  'elx-lm358': { '+': 'p3', '-': 'p2', out: 'p1', up: 'p8', down: 'p4' },
  'elx-lm393': { '+': 'p3', '-': 'p2', out: 'p1', up: 'p8', down: 'p4' },
};

const QUATRO = [['p1', 'p2', 'p3'], ['p4', 'p5', 'p6'], ['p9', 'p10', 'p8'], ['p12', 'p13', 'p11']]; // prettier-ignore
/** Pinos de cada porta do CI, saída por último. Alimentação: p14 e p7. */
const CIS_PORTA = {
  nand: ['elx-7400', QUATRO],
  nor: ['elx-7402', [['p2', 'p3', 'p1'], ['p5', 'p6', 'p4'], ['p8', 'p9', 'p10'], ['p11', 'p12', 'p13']]], // prettier-ignore
  not: ['elx-7404', [['p1', 'p2'], ['p3', 'p4'], ['p5', 'p6'], ['p9', 'p8'], ['p11', 'p10'], ['p13', 'p12']]], // prettier-ignore
  and: ['elx-7408', QUATRO],
  or: ['elx-7432', QUATRO],
  xor: ['elx-7486', QUATRO],
};
/** Inscrição do `dipchip` → peça. */
const CIS = [
  [/555/, 'elx-555', 8],
  [/741/, 'elx-741', 8],
  [/358/, 'elx-lm358', 8],
  [/393/, 'elx-lm393', 8],
  ...['00', '02', '04', '08', '32', '86'].map((n) => [new RegExp(`74[A-Z]*${n}(?!\\d)`, 'i'), `elx-74${n}`, 14]),
  [/74[A-Z]*74(?!\d)/i, 'elx-7474', 14],
  [/4027/, 'elx-4027', 16],
];
const PINOS_CI = Object.fromEntries(CIS.map(([, id, n]) => [id, n]));

const CORES_LED = [
  [/verm|red/i, 'red'],
  [/laranj|orange/i, 'orange'],
  [/amarel|yellow/i, 'yellow'],
  [/verde|green/i, 'green'],
  [/azul|blue/i, 'blue'],
  [/branc|white/i, 'white'],
];

/* ================= Erros e textos ================= */

class Falha extends Error {
  constructor(mensagem, em, codigo = 'sintaxe') {
    super(mensagem);
    this.em = em;
    this.codigo = codigo;
  }
}
const cm = (x) => String(Math.round(x * 100) / 100).replace('.', ',');
const ponto = (p) => `(${cm(p[0])}; ${cm(p[1])})`;

/** Nome conhecido mais parecido, para o "quis dizer". */
function parecido(texto, nomes) {
  const a = texto.toLowerCase();
  let melhor = null,
    menor = Math.max(1, Math.floor(a.length / 3)) + 1;
  for (const nome of nomes) {
    const b = nome.toLowerCase();
    if (Math.abs(a.length - b.length) >= menor) continue;
    let linha = Array.from({ length: b.length + 1 }, (_, j) => j);
    for (let i = 1; i <= a.length; i++) {
      const nova = [i];
      for (let j = 1; j <= b.length; j++)
        nova[j] = Math.min(linha[j] + 1, nova[j - 1] + 1, linha[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      linha = nova;
    }
    if (linha[b.length] < menor) [melhor, menor] = [nome, linha[b.length]];
  }
  return melhor;
}

const UNIDADES_TEX = {
  ...{ tera: 'T', giga: 'G', mega: 'M', kilo: 'k', milli: 'm', micro: 'µ', nano: 'n', pico: 'p' },
  ...{
    ohm: 'Ω',
    Omega: 'Ω',
    volt: 'V',
    farad: 'F',
    henry: 'H',
    hertz: 'Hz',
    ampere: 'A',
    watt: 'W',
    mu: 'µ',
    upmu: 'µ',
    textmu: 'µ',
  },
  ...{ textohm: 'Ω', beta: 'β' },
};
/** Texto TeX de um rótulo em texto simples: `$R_1=10\,\mathrm{k\Omega}$` → `R1=10kΩ`. */
function semTex(texto = '') {
  return texto
    .replace(/\\(?:SI|qty)\s*(?:\[[^\]]*\])?\s*\{([^{}]*)\}\s*\{([^{}]*)\}/g, '$1$2')
    .replace(/<([^<>]*)>/g, '$1')
    .replace(/\\([A-Za-z]+)\s*/g, (_, nome) => UNIDADES_TEX[nome] ?? (/^(quad|qquad)$/.test(nome) ? ' ' : ''))
    .replace(/\\[,;:! ]/g, '')
    .replace(/[${}_^]/g, '')
    .replace(/~/g, ' ')
    .replace(/[−–]/g, '-')
    .replace(/μ/g, 'µ')
    .trim();
}

const PREFIXOS = { T: 1e12, G: 1e9, M: 1e6, k: 1e3, K: 1e3, m: 1e-3, µ: 1e-6, u: 1e-6, n: 1e-9, p: 1e-12 };
const NUMERO =
  /(?<![\p{L}\d.,])([-+]?\d+(?:[.,]\d+)?)(?:[eE]([-+]?\d+))?\s*(?:([TGMkKmµunpR])(\d+)|([TGMkKmµunp])?\s*(Ω|[Oo]hms?|Hz|[VFHAWR])?)(?![\p{L}\d])/gu;
/** Valores com unidade em um texto: `[{ valor, unidade }]`, já em SI. `4k7`, `10 kΩ`, `100n`, `1e3` valem. */
function valores(texto) {
  const saida = [];
  for (const m of semTex(texto).matchAll(NUMERO)) {
    const [, inteiro, expoente, meio, resto, prefixo, unidade] = m;
    let n = Number((meio ? `${inteiro}.${resto}` : inteiro).replace(',', '.'));
    if (expoente) n *= 10 ** Number(expoente);
    const letra = meio ?? prefixo;
    n *= letra === 'R' ? 1 : (PREFIXOS[letra] ?? 1);
    const u = meio === 'R' || /^(R|ohms?)$/i.test(unidade ?? '') ? 'Ω' : (unidade ?? null);
    saida.push({ valor: Number(n.toPrecision(12)), unidade: u });
  }
  return saida;
}

/* ================= Leitura ================= */

const IDENTIDADE = [1, 0, 0, 1, 0, 0]; // x' = a·x + c·y + e; y' = b·x + d·y + f
const vezes = (m, n) => [
  m[0] * n[0] + m[2] * n[1],
  m[1] * n[0] + m[3] * n[1],
  m[0] * n[2] + m[2] * n[3],
  m[1] * n[2] + m[3] * n[3],
  m[0] * n[4] + m[2] * n[5] + m[4],
  m[1] * n[4] + m[3] * n[5] + m[5],
];
const leva = (m, [x, y]) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
const levaVetor = (m, [x, y]) => [m[0] * x + m[2] * y, m[1] * x + m[3] * y];
const gira = (graus) => {
  const t = (graus * Math.PI) / 180;
  return [Math.cos(t), Math.sin(t), -Math.sin(t), Math.cos(t), 0, 0];
};
const distancia = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]);
const entre = (p, q, t) => [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t];

const FIM = { '[': ']', '{': '}', '(': ')' };
/** Índice do fecho do grupo aberto em `i`, respeitando grupos internos e `\{`. */
function fecho(s, i) {
  const pilha = [FIM[s[i]]];
  for (let j = i + 1; j < s.length; j++) {
    if (s[j] === '\\') j++;
    else if (s[j] === pilha.at(-1)) {
      pilha.pop();
      if (!pilha.length) return j;
    } else if (s[j] === '{' || (s[j] === FIM_ABRE[pilha.at(-1)] && pilha.at(-1) !== '}')) pilha.push(FIM[s[j]]);
  }
  return -1;
}
const FIM_ABRE = { ']': '[', '}': '{', ')': '(' };

/** Divide no separador fora de grupos. Devolve [{ texto, em }] com a posição no original. */
function divide(s, separador, base = 0) {
  const partes = [];
  let inicio = 0;
  for (let i = 0; i <= s.length; i++) {
    if (s[i] === '\\') i++;
    else if (FIM[s[i]]) {
      const f = fecho(s, i);
      if (f > 0) i = f;
    } else if (i === s.length || s[i] === separador) {
      partes.push({ texto: s.slice(inicio, i), em: base + inicio });
      inicio = i + 1;
    }
  }
  return partes;
}
/** `[chave=valor, …]` → [{ chave, valor, em }]; `valor` é null sem `=`. */
function opcoes(s, base = 0) {
  return divide(s, ',', base)
    .filter((p) => p.texto.trim())
    .map(({ texto, em }) => {
      const partes = divide(texto, '=');
      const chave = partes[0].texto.trim().replace(/\s+/g, ' ');
      let valor = partes.length > 1 ? texto.slice(partes[1].em).trim() : null;
      if (valor?.[0] === '{' && fecho(valor, 0) === valor.length - 1) valor = valor.slice(1, -1).trim();
      return { chave, valor, em: em + texto.search(/\S/) };
    });
}

const CM = { cm: 1, mm: 0.1, in: 2.54, pt: 0.0351459804, bp: 0.0352777778, ex: 0.151, em: 0.3515 };
/** Expressão numérica: + − * / ( ), macros simples e unidades de comprimento (resultado em cm). */
function calcula(texto, macros, em) {
  let i = 0;
  const pula = () => {
    while (/[\s{}]/.test(texto[i] ?? '')) i++;
  };
  const erro = () => new Falha(`Não entendi o número "${texto.trim()}".`, em, 'numero');
  function atomo() {
    pula();
    if (texto[i] === '-' || texto[i] === '+') return texto[i++] === '-' ? -atomo() : atomo();
    if (texto[i] === '(') {
      i++;
      const v = soma();
      pula();
      if (texto[i++] !== ')') throw erro();
      return v;
    }
    const macro = /^\\([A-Za-z]+)/.exec(texto.slice(i));
    if (macro) {
      if (!macros.has(macro[1])) throw new Falha(`A macro \\${macro[1]} não foi definida.`, em, 'macro');
      i += macro[0].length;
      return macros.get(macro[1]);
    }
    const numero = /^(\d+\.?\d*|\.\d+)\s*(cm|mm|in|pt|bp|ex|em)?/.exec(texto.slice(i));
    if (!numero) throw erro();
    i += numero[0].length;
    return Number(numero[1]) * (CM[numero[2]] ?? 1);
  }
  function produto() {
    let v = atomo();
    for (pula(); texto[i] === '*' || texto[i] === '/'; pula()) v = texto[i++] === '*' ? v * atomo() : v / atomo();
    return v;
  }
  function soma() {
    let v = produto();
    for (pula(); texto[i] === '+' || texto[i] === '-'; pula()) v = texto[i++] === '+' ? v + produto() : v - produto();
    return v;
  }
  const v = soma();
  pula();
  if (i < texto.length || !Number.isFinite(v)) throw erro();
  return v;
}

/** Desenho lido: fios, pontos e componentes em cm, ainda sem nós elétricos. */
class Leitor {
  constructor(codigo) {
    this.original = codigo;
    this.erros = [];
    this.avisos = [];
    this.fios = []; // { p, q, em, salto? }
    this.vertices = []; // { p, em, passagem? }
    this.juncoes = []; // pontos com bolinha
    this.terras = [];
    this.trilhos = []; // { p, texto, negativo, em }
    this.componentes = [];
    this.nomes = new Map();
    this.diretivas = [];
    this.macros = new Map();
    this.matriz = IDENTIDADE;
    this.tamanho = 1; // bipoles/length ÷ 1,4 cm
    this.formaEscala = false; // transform shape
    this.americano = false; // tensões; o padrão do pacote é europeu
    this.portas = 'american';
    this.pilha = [];
    this.linhas = [0];
    for (let i = 0; i < codigo.length; i++) if (codigo[i] === '\n') this.linhas.push(i + 1);
    this.s = this.semComentarios(codigo);
    this.i = 0;
  }
  lugar(em) {
    let a = 0,
      b = this.linhas.length - 1;
    while (a < b) {
      const m = (a + b + 1) >> 1;
      if (this.linhas[m] <= em) a = m;
      else b = m - 1;
    }
    return { linha: a + 1, coluna: em - this.linhas[a] + 1 };
  }
  erro(codigo, mensagem, em) {
    this.erros.push({ codigo, mensagem, ...this.lugar(em) });
  }
  aviso(codigo, mensagem, em) {
    this.avisos.push({ codigo, mensagem, ...this.lugar(em) });
  }
  /** Comentários viram espaços, para as posições continuarem valendo. */
  semComentarios(s) {
    return s.replace(/(^|[^\\])((?:\\\\)*)%([^\n]*)/g, (tudo, antes, barras, texto, em) => {
      const d = /^\s*nuwell:\s*(.*)$/.exec(texto);
      if (d) this.diretivas.push({ texto: d[1].trim(), em: em + antes.length + barras.length });
      return antes + barras + ' '.repeat(texto.length + 1);
    });
  }
  pula() {
    while (/\s/.test(this.s[this.i] ?? '')) this.i++;
  }
  /** Lê o texto se ele vier a seguir. */
  tem(texto) {
    this.pula();
    if (!this.s.startsWith(texto, this.i)) return false;
    if (/[a-z]$/i.test(texto) && /[a-z]/i.test(this.s[this.i + texto.length] ?? '')) return false;
    this.i += texto.length;
    return true;
  }
  grupo(abre) {
    this.pula();
    if (this.s[this.i] !== abre) return null;
    const f = fecho(this.s, this.i);
    if (f < 0) throw new Falha(`Falta fechar "${abre}" com "${FIM[abre]}".`, this.i, 'grupo');
    const g = { texto: this.s.slice(this.i + 1, f), em: this.i + 1 };
    this.i = f + 1;
    return g;
  }
  proximo() {
    this.pula();
    return /^(\\?[A-Za-z]+|.)/.exec(this.s.slice(this.i, this.i + 40))?.[0] ?? 'fim do código';
  }

  /* ---------- Documento ---------- */

  le() {
    const ambiente = /\\begin\s*\{(circuitikz|tikzpicture)\}/g;
    const inicio = ambiente.exec(this.s);
    if (inicio) {
      this.preambulo(this.s.slice(0, inicio.index));
      const fim = this.s.indexOf(`\\end{${inicio[1]}}`, ambiente.lastIndex);
      if (fim < 0) this.erro('ambiente', `Falta \\end{${inicio[1]}}.`, inicio.index);
      const outro = ambiente.exec(this.s);
      if (outro && fim >= 0 && outro.index > fim)
        this.aviso('ambiente', 'Só o primeiro desenho é convertido; há outro a partir daqui.', outro.index);
      this.i = inicio.index + inicio[0].length;
      this.s = this.s.slice(0, fim < 0 ? undefined : fim);
      this.tenta(() => {
        const o = this.grupo('[') ?? (this.pula(), null);
        if (o) this.ambiente(opcoes(o.texto, o.em));
      });
    }
    for (this.pula(); this.i < this.s.length; this.pula()) {
      const antes = this.i;
      this.tenta(() => this.comando());
      if (this.i === antes) this.i++;
    }
    for (const p of this.pilha) this.erro('ambiente', 'Falta \\end{scope}.', p.em);
  }
  preambulo(texto) {
    for (const m of texto.matchAll(/\\usepackage\s*\[([^\]]*)\]\s*\{circuitikz\}/g))
      this.ambiente(opcoes(m[1], m.index), true);
    for (const m of texto.matchAll(
      /\\def\s*\\([A-Za-z]+)\s*\{([^{}]*)\}|\\newcommand\s*\{?\\([A-Za-z]+)\}?\s*\{([^{}]*)\}/g,
    ))
      this.macro(m[1] ?? m[3], m[2] ?? m[4], m.index);
    for (const m of texto.matchAll(/\\ctikzset\s*\{/g)) {
      const abre = m.index + m[0].length - 1,
        f = fecho(texto, abre);
      if (f > 0) this.ambiente(opcoes(texto.slice(abre + 1, f), abre + 1), true);
    }
  }
  macro(nome, valor, em) {
    try {
      this.macros.set(nome, calcula(valor, this.macros, em));
    } catch {
      // Macro de texto: só faz falta se alguém a usar como número, e aí o erro aponta o uso.
    }
  }
  /** Um erro não esconde os outros: pula até o fim do comando. */
  tenta(fn) {
    try {
      fn();
    } catch (e) {
      if (!(e instanceof Falha)) throw e;
      this.erro(e.codigo, e.message, e.em ?? this.i);
      while (this.i < this.s.length && this.s[this.i] !== ';') {
        const f = FIM[this.s[this.i]] ? fecho(this.s, this.i) : -1;
        this.i = f > 0 ? f + 1 : this.i + 1;
      }
      this.i++;
    }
  }
  comando() {
    const em = this.i;
    if (this.tem(';')) return;
    const m = /^\\([A-Za-z]+)\*?/.exec(this.s.slice(this.i, this.i + 40));
    if (!m) throw new Falha(`Esperava um comando como \\draw, encontrei "${this.proximo()}".`, em);
    this.i += m[0].length;
    const nome = m[1];
    if (['draw', 'path', 'filldraw', 'fill'].includes(nome)) return this.caminho(em);
    if (nome === 'node') {
      this.no(null, em);
      return this.fimDoComando(em);
    }
    if (nome === 'coordinate') {
      this.coordenadaNomeada(null, em);
      return this.fimDoComando(em);
    }
    if (nome === 'begin') return this.abreEscopo(em);
    if (nome === 'end') {
      const qual = this.grupo('{')?.texto.trim();
      if (qual !== 'scope' || !this.pilha.length) throw new Falha(`\\end{${qual}} sem \\begin.`, em, 'ambiente');
      const p = this.pilha.pop();
      Object.assign(this, p.estado);
      return;
    }
    if (nome === 'ctikzset') {
      const g = this.grupo('{');
      return void (g && this.ambiente(opcoes(g.texto, g.em), true));
    }
    if (nome === 'def' || nome === 'newcommand' || nome === 'pgfmathsetmacro' || nome === 'pgfmathsetmacros') {
      this.pula();
      const alvo = /^\{?\s*\\([A-Za-z]+)\s*\}?/.exec(this.s.slice(this.i, this.i + 60));
      if (!alvo) throw new Falha(`Não entendi este \\${nome}.`, em, 'macro');
      this.i += alvo[0].length;
      return this.macro(alvo[1], this.grupo('{')?.texto ?? '', em);
    }
    if (['tikzset', 'usetikzlibrary', 'definecolor', 'colorlet', 'tikzstyle'].includes(nome)) {
      if (nome === 'tikzset') this.aviso('estilo', 'Estilos de \\tikzset não são lidos; só o desenho os usa.', em);
      if (nome === 'tikzstyle') this.tem('=');
      while (this.grupo('{') || this.grupo('[') || this.tem('='));
      return;
    }
    if (/^(centering|small|footnotesize|scriptsize|tiny|large|normalsize|sffamily|noindent)$/.test(nome)) return;
    if (nome === 'foreach')
      throw new Falha('\\foreach ainda não é convertido: escreva cada componente por extenso.', em, 'nao-suportado');
    throw new Falha(`O comando \\${nome} não é convertido.`, em, 'nao-suportado');
  }
  fimDoComando(em) {
    if (!this.tem(';'))
      throw new Falha(`Falta ";" no fim do comando; encontrei "${this.proximo()}".`, em, 'ponto-e-virgula');
  }
  abreEscopo(em) {
    const qual = this.grupo('{')?.texto.trim();
    if (qual !== 'scope')
      throw new Falha(`O ambiente ${qual} dentro do desenho não é convertido.`, em, 'nao-suportado');
    const { matriz, tamanho, formaEscala, americano, portas } = this;
    this.pilha.push({ em, estado: { matriz, tamanho, formaEscala, americano, portas } });
    const o = this.grupo('[');
    if (o) this.ambiente(opcoes(o.texto, o.em));
  }
  numero(o) {
    return calcula(o.valor ?? '', this.macros, o.em);
  }
  /** Transformação dita pelas opções, na ordem em que aparecem (como no TikZ). */
  transforma(lista) {
    let m = IDENTIDADE;
    for (const o of lista) {
      const n = () => this.numero(o);
      if (o.chave === 'scale') m = vezes(m, [n(), 0, 0, n(), 0, 0]);
      else if (o.chave === 'xscale') m = vezes(m, [n(), 0, 0, 1, 0, 0]);
      else if (o.chave === 'yscale') m = vezes(m, [1, 0, 0, n(), 0, 0]);
      else if (o.chave === 'rotate') m = vezes(m, gira(n()));
      // Sem unidade, xshift está em pontos.
      else if (o.chave === 'xshift' || o.chave === 'yshift') {
        const v = n() * (/[a-z]{2}\s*$/.test(o.valor) ? 1 : CM.pt);
        m = vezes(m, [1, 0, 0, 1, ...(o.chave === 'xshift' ? [v, 0] : [0, v])]);
      } else if (o.chave === 'shift') {
        const [x, y] = this.coordenada((o.valor ?? '').trim().replace(/^\(|\)$/g, ''), o.em, IDENTIDADE);
        m = vezes(m, [1, 0, 0, 1, x, y]);
      }
    }
    return m;
  }
  ambiente(lista, circuitikz = false) {
    if (!circuitikz) this.matriz = vezes(this.matriz, this.transforma(lista));
    for (const o of lista) {
      if (/^(circuitikz\/)?bipoles\/length$/.test(o.chave)) this.tamanho = this.numero(o) / COMPRIMENTO;
      else if (o.chave === 'transform shape') this.formaEscala = o.valor !== 'false';
      else if (/^(american|americanvoltages?|american voltages?)$/.test(o.chave)) this.americano = true;
      else if (/^(european|europeanvoltages?|european voltages?)$/.test(o.chave)) this.americano = false;
      else if (o.chave === 'voltage' && o.valor) this.americano = o.valor === 'american';
      if (/^(american|europe?an|ieee(std)?) ?ports$/.test(o.chave))
        this.portas = o.chave.startsWith('am') ? 'american' : o.chave.startsWith('eu') ? 'european' : 'ieeestd';
      if (o.chave === 'logic ports' && /american|european|ieee/.test(o.valor))
        this.portas = o.valor === 'ieee' ? 'ieeestd' : o.valor;
      if (/^(x|y|z)$/.test(o.chave))
        throw new Falha(`Mudar o vetor ${o.chave} não é convertido; use scale.`, o.em, 'nao-suportado');
      if (/\/(scale|width|height)$/.test(o.chave) && circuitikz)
        this.aviso(
          'estilo',
          `"${o.chave}" muda o tamanho dos símbolos e não é lido; as ligações podem não encostar.`,
          o.em,
        );
    }
  }

  /* ---------- Coordenadas ---------- */

  /** Texto de dentro dos parênteses → ponto em cm no desenho. */
  coordenada(texto, em, matriz = this.matriz) {
    const t = texto.trim();
    if (t[0] === '$') return this.calc(t.replace(/^\$|\$$/g, ''), em);
    for (const op of ['|-', '-|']) {
      const k = this.foraDeGrupo(t, op);
      if (k < 0) continue;
      const lado = (s) => {
        const u = s
          .trim()
          .replace(/^\{([\s\S]*)\}$/, '$1')
          .trim();
        return this.coordenada(/^\([\s\S]*\)$/.test(u) ? u.slice(1, -1) : u, em, matriz);
      };
      const [p, q] = [lado(t.slice(0, k)), lado(t.slice(k + 2))];
      return op === '|-' ? [p[0], q[1]] : [q[0], p[1]];
    }
    const virgula = divide(t, ',');
    if (virgula.length === 2)
      return leva(matriz, virgula.map((p) => calcula(p.texto, this.macros, em))); // prettier-ignore
    if (virgula.length > 2) throw new Falha('Só coordenadas em duas dimensões são convertidas.', em, 'coordenada');
    const polar = divide(t, ':');
    if (polar.length === 2) {
      const [a, r] = polar.map((p) => calcula(p.texto, this.macros, em));
      return leva(matriz, levaVetor(gira(a), [r, 0]));
    }
    return this.referencia(t, em);
  }
  foraDeGrupo(t, op) {
    for (let i = 0; i < t.length; i++) {
      if (FIM[t[i]]) {
        const f = fecho(t, i);
        if (f > 0) i = f;
      } else if (t.startsWith(op, i)) return i;
    }
    return -1;
  }
  /** `$(A)+(1,0)$`, `$(A)!0.5!(B)$` e `$(A)+0.5*(B)$`. */
  calc(t, em) {
    let i = 0,
      total = [0, 0],
      sinal = 1;
    const pula = () => {
      while (/\s/.test(t[i] ?? '')) i++;
    };
    const lePonto = (matriz) => {
      pula();
      if (t[i] !== '(') throw new Falha(`Não entendi a conta "$${t}$".`, em, 'coordenada');
      const f = fecho(t, i);
      if (f < 0) throw new Falha(`Falta ")" em "$${t}$".`, em, 'coordenada');
      const p = this.coordenada(t.slice(i + 1, f), em, matriz);
      i = f + 1;
      return p;
    };
    for (let primeiro = true; pula(), i < t.length; primeiro = false) {
      if (t[i] === '+' || t[i] === '-') sinal = t[i++] === '-' ? -1 : 1;
      else if (!primeiro) throw new Falha(`Não entendi a conta "$${t}$".`, em, 'coordenada');
      pula();
      let fator = 1;
      if (t[i] !== '(') {
        const k = t.indexOf('*', i);
        if (k < 0) throw new Falha(`Não entendi a conta "$${t}$".`, em, 'coordenada');
        fator = calcula(t.slice(i, k), this.macros, em);
        i = k + 1;
      }
      // Depois do primeiro termo, números são deslocamentos: sem a translação do escopo.
      let p = lePonto(primeiro ? this.matriz : [...this.matriz.slice(0, 4), 0, 0]);
      pula();
      if (t[i] === '!') {
        const k = t.indexOf('!', i + 1);
        if (k < 0 || t.slice(i + 1, k).includes('('))
          throw new Falha(
            'Projeção e rotação em $…$ não são convertidas; use (A |- B) ou (A)!0.5!(B).',
            em,
            'nao-suportado',
          );
        const parte = calcula(t.slice(i + 1, k), this.macros, em);
        i = k + 1;
        p = entre(p, lePonto(this.matriz), parte);
      }
      total = [total[0] + sinal * fator * p[0], total[1] + sinal * fator * p[1]];
      sinal = 1;
    }
    return total;
  }
  referencia(t, em) {
    const nome = t.replace(/\s+/g, ' ');
    const k = nome.indexOf('.');
    const dono = this.nomes.get(k < 0 ? nome : nome.slice(0, k).trim());
    if (!dono) {
      const base = k < 0 ? nome : nome.slice(0, k);
      const dica = parecido(base, this.nomes.keys());
      throw new Falha(`O ponto (${nome}) não existe${dica ? `; quis dizer (${dica})?` : ' até aqui.'}`, em, 'nome');
    }
    if (dono.semPosicao)
      throw new Falha(
        `(${nome}) foi posicionado com "${dono.semPosicao}", que não é lido; use \\node … at (x,y).`,
        em,
        'nao-suportado',
      );
    if (k < 0) {
      if (dono.caixa) throw this.caixa(nome, em);
      dono.usado = true;
      return dono.p;
    }
    const pedida = nome.slice(k + 1).trim(),
      ancora = ANCORA[pedida] ?? pedida;
    if (ancora === 'center') return dono.p;
    if (dono.ancoras) {
      const p = dono.ancoras[ancora];
      if (p) return p;
      const dica = parecido(pedida, Object.keys(dono.ancoras));
      throw new Falha(
        `(${nome}): "${pedida}" não é um terminal de ${dono.oQue}. Terminais: ${Object.keys(dono.ancoras).join(', ')}${dica ? `; quis dizer "${dica}"?` : '.'}`,
        em,
        'ancora',
      );
    }
    if (dono.caixa) throw this.caixa(nome, em);
    if (dono.texto) this.aviso('ancora', `(${nome}) é a borda de um texto; usei o centro dele.`, em);
    dono.usado = true;
    return dono.p;
  }
  caixa(nome, em) {
    return new Falha(
      `(${nome}) é uma caixa sem significado elétrico. Use um componente do circuitikz, como dipchip.`,
      em,
      'nao-suportado',
    );
  }

  /* ---------- Caminhos ---------- */

  caminho(em) {
    const o = this.grupo('[');
    const lista = o ? opcoes(o.texto, o.em) : [];
    const setas = lista.some((x) => x.valor === null && SETA.test(x.chave) && !POLOS.test(x.chave)),
      tracejado = lista.some((x) => /dashed|dotted/.test(x.chave));
    const decorativo = setas || tracejado;
    const antes = this.matriz;
    this.matriz = vezes(this.matriz, this.transforma(lista));
    let caneta = null, // ponto atual
      base = null, // origem de ++ e +
      inicio = null,
      direcao = null; // do último fio, para saber se um vértice é passagem
    let ignorados = 0;
    const fio = (p, q, extra) => {
      if (decorativo) return void ignorados++;
      if (distancia(p, q) < 1e-6) return;
      const d = [(q[0] - p[0]) / distancia(p, q), (q[1] - p[1]) / distancia(p, q)];
      this.fios.push({ p, q, em: this.ultimo, ...extra });
      const passagem = !!direcao && direcao[0] * d[0] + direcao[1] * d[1] > 0.999;
      this.vertices.push({ p, em: this.ultimo, passagem }, { p: q, em: this.ultimo });
      direcao = d;
    };
    const vai = (alvo) => {
      caneta = alvo.p;
      if (!alvo.solto) base = alvo.p;
    };
    try {
      for (;;) {
        this.pula();
        this.ultimo = this.i;
        if (this.i >= this.s.length) throw new Falha('Falta ";" no fim do comando.', em, 'ponto-e-virgula');
        if (this.tem(';')) break;
        if (this.s[this.i] === '(' || this.s[this.i] === '+') {
          vai(this.alvo(base));
          inicio = caneta;
          direcao = null;
          continue;
        }
        if (this.tem('node')) {
          this.no(caneta, this.ultimo);
          continue;
        }
        if (this.tem('coordinate')) {
          this.coordenadaNomeada(caneta, this.ultimo);
          continue;
        }
        if (this.s[this.i] === '[') {
          this.grupo('[');
          continue;
        }
        const op = ['--', '-|', '|-', 'to', '..', 'rectangle', 'circle', 'ellipse', 'arc', 'grid', 'edge', 'plot', 'pic', 'let', 'sin', 'cos', 'parabola', '|', '-'].find((x) => this.tem(x)); // prettier-ignore
        if (!op) {
          const p = this.proximo();
          throw new Falha(
            /^\\(draw|node|path|end|begin|coordinate)/.test(p)
              ? `Falta ";" antes de ${p}.`
              : `Não entendi "${p}" neste caminho.`,
            this.ultimo,
            /^\\/.test(p) ? 'ponto-e-virgula' : 'sintaxe',
          );
        }
        if (op === 'rectangle' || op === 'grid') {
          this.grupo('[');
          vai(this.alvo(base));
          ignorados++;
          continue;
        }
        if (op === 'circle' || op === 'ellipse' || op === 'arc') {
          this.grupo('[') ?? this.grupo('(');
          ignorados++;
          continue;
        }
        if (!['--', '-|', '|-', 'to', '..'].includes(op))
          throw new Falha(`"${op}" não é convertido neste caminho.`, this.ultimo, 'nao-suportado');
        if (!caneta) throw new Falha('O caminho precisa começar por uma coordenada.', this.ultimo);

        const bipolo = op === 'to' ? this.grupo('[') : null;
        if (op === '..') {
          // Fio curvo: só as pontas importam.
          if (!this.tem('controls')) throw new Falha('Não entendi esta curva.', this.ultimo);
          this.alvo(base);
          if (this.tem('and')) this.alvo(base);
          if (!this.tem('..')) throw new Falha('Falta ".." no fim da curva.', this.ultimo);
        }
        // Nós entre a operação e o destino ficam no meio do trecho.
        const pendentes = [];
        for (;;) {
          const onde = (this.pula(), this.i);
          if (this.tem('node')) pendentes.push({ no: true, em: onde, ...this.dadosDoNoComTexto() });
          else if (this.tem('coordinate')) pendentes.push({ em: onde, ...this.dadosDoNo() });
          else break;
        }
        const partida = caneta;
        let fecha = false,
          alvo;
        if (this.tem('cycle')) {
          fecha = true;
          alvo = { p: inicio };
        } else alvo = this.alvo(base);
        const q = alvo.p;
        const canto = op === '-|' ? [q[0], partida[1]] : op === '|-' ? [partida[0], q[1]] : null;
        if (canto) {
          fio(partida, canto);
          fio(canto, q);
        } else if (op === 'to') {
          direcao = this.para(bipolo, partida, q, decorativo) ? null : (fio(partida, q, this.salto), direcao);
          this.salto = undefined;
        } else fio(partida, q);
        for (const n of pendentes) {
          const pos = n.lista.find((x) => x.chave === 'pos');
          const t = pos ? this.numero(pos) : n.lista.some((x) => x.chave === 'near start') ? 0.25 : n.lista.some((x) => x.chave === 'near end') ? 0.75 : n.lista.some((x) => x.chave === 'at start') ? 0 : n.lista.some((x) => x.chave === 'at end') ? 1 : 0.5; // prettier-ignore
          const p = canto
            ? t < 0.5
              ? entre(partida, canto, 2 * t)
              : entre(canto, q, 2 * t - 1)
            : entre(partida, q, t);
          if (n.no) this.poeNo(n, p);
          else this.nomes.set(n.nome, { p });
        }
        if (fecha) caneta = base = inicio;
        else vai(alvo);
      }
    } finally {
      this.matriz = antes;
    }
    if (ignorados)
      this.aviso(
        'decoracao',
        `${setas ? 'Seta' : tracejado ? 'Linha tracejada' : 'Forma geométrica'} tratada como anotação, sem ligação elétrica.`,
        em,
      );
  }
  /** Destino: `(x,y)`, `++(dx,dy)` ou `+(dx,dy)` (este não muda a origem dos próximos). */
  alvo(base) {
    this.pula();
    const em = this.i;
    const relativo = this.tem('++') ? 2 : this.tem('+') ? 1 : 0;
    const g = this.grupo('(');
    if (!g) throw new Falha(`Esperava uma coordenada, encontrei "${this.proximo()}".`, em, 'coordenada');
    if (!relativo) return { p: this.coordenada(g.texto, g.em) };
    if (!base) throw new Falha('Coordenada relativa sem ponto anterior.', em, 'coordenada');
    const d = this.coordenada(g.texto, g.em, [...this.matriz.slice(0, 4), 0, 0]);
    return { p: [base[0] + d[0], base[1] + d[1]], solto: relativo === 1 };
  }
  coordenadaNomeada(atual, em) {
    const { nome, at } = this.dadosDoNo();
    const p = at ?? atual;
    if (!nome) throw new Falha('Falta o nome: coordinate (A).', em);
    if (!p) throw new Falha(`Falta a posição de (${nome}): use \\coordinate (${nome}) at (x,y).`, em);
    this.nomes.set(nome, { p });
  }
  /** `[opções] (nome) at (x,y) {texto}`, em qualquer ordem. */
  dadosDoNo() {
    const n = { lista: [], nome: null, at: null, texto: '' };
    for (;;) {
      this.pula();
      let g;
      if ((g = this.grupo('['))) n.lista.push(...opcoes(g.texto, g.em));
      else if (this.tem('at')) {
        const c = this.grupo('(');
        if (!c) throw new Falha('Falta a coordenada depois de "at".', this.i, 'coordenada');
        n.at = this.coordenada(c.texto, c.em);
      } else if (!n.nome && (g = this.grupo('('))) n.nome = g.texto.trim().replace(/\s+/g, ' ');
      else break;
    }
    return n;
  }
  no(atual, em) {
    const n = { em, ...this.dadosDoNoComTexto() };
    this.poeNo(n, n.at ?? atual ?? leva(this.matriz, [0, 0]));
  }
  dadosDoNoComTexto() {
    const n = this.dadosDoNo();
    const g = this.grupo('{');
    if (!g) throw new Falha('Falta o texto do nó: termine com {}.', this.i);
    n.texto = g.texto;
    return n;
  }
  poeNo(n, p) {
    const chaves = new Set(n.lista.map((o) => o.chave));
    const tem = (conjunto) => [...chaves].find((c) => conjunto.has(c));
    const relativa = n.lista.find((o) => /^(above|below|left|right)( (left|right))?$/.test(o.chave) && /\bof\b/.test(o.valor ?? '')) ?? n.lista.find((o) => / of$/.test(o.chave)); // prettier-ignore
    const nomeia = (dados) => n.nome && this.nomes.set(n.nome, dados);

    if (tem(TERRAS)) {
      this.terras.push({ p, em: n.em });
      return nomeia({ p });
    }
    const trilho = tem(TRILHOS);
    if (trilho) {
      const rotulo = n.texto || n.lista.find((o) => o.chave === trilho)?.valor || '';
      this.trilhos.push({ p, texto: semTex(rotulo), negativo: /ee|ss/.test(trilho), em: n.em });
      return nomeia({ p });
    }
    if (tem(JUNCOES) || (chaves.has('circle') && [...chaves].some((c) => c === 'fill') && !n.texto.trim())) {
      this.juncoes.push({ p, em: n.em });
      return nomeia({ p });
    }
    const chaveForma = [...chaves]
      .map((c) => (/^(and|or|nand|nor|xor|not) port$/.test(c) ? `${this.portas} ${c}` : c))
      .find((c) => FORMAS[c]);
    if (!chaveForma) {
      const conhecida = [...chaves].find((c) => FORMAS_SEM_PECA.test(c) || SEM_PECA_DE.has(c));
      if (conhecida)
        throw new Falha(
          `node[${conhecida}] existe no circuitikz, mas ainda não tem conversão para o laboratório.`,
          n.em,
          'sem-peca',
        );
      const bipolo = [...chaves].find((c) => /shape$/.test(c) && BIPOLO_DE.has(c.slice(0, -5)));
      if (bipolo) throw new Falha(`Use to[${bipolo.slice(0, -5)}] em vez de node[${bipolo}].`, n.em, 'nao-suportado');
      return nomeia({
        p,
        texto: true,
        em: n.em,
        ...(chaves.has('draw') || chaves.has('rectangle') ? { caixa: true } : null),
        ...(relativa ? { semPosicao: relativa.chave } : null),
      });
    }
    if (relativa)
      throw new Falha(
        `Posicione node[${chaveForma}] com at (x,y): "${relativa.chave}" não é lido.`,
        n.em,
        'nao-suportado',
      );

    const forma = FORMAS[chaveForma];
    let terminais = forma.terminais;
    if (forma.tipo === 'dip') {
      const pinos = this.numero(n.lista.find((o) => o.chave === 'num pins') ?? { valor: '8', em: n.em });
      if (![8, 14, 16].includes(pinos))
        throw new Falha('dipchip: só há CIs de 8, 14 e 16 pinos (num pins=).', n.em, 'sem-peca');
      terminais = {};
      for (let k = 1; k <= pinos; k++) {
        const linha = k <= pinos / 2 ? k - 1 : pinos - k;
        terminais[`pin ${k}`] = [k <= pinos / 2 ? -1.12 : 1.12, ((pinos / 2 - 1) / 2 - linha) * 0.56];
      }
    }
    const entradas = n.lista.find((o) => o.chave === 'number inputs');
    if (entradas && Number(entradas.valor) !== 2)
      throw new Falha('Só há portas de duas entradas no laboratório.', entradas.em, 'sem-peca');
    if (chaves.has('noinv input up')) terminais = { ...terminais, '+': terminais['-'], '-': terminais['+'] };

    // A forma gira e espelha com as próprias opções; a escala do escopo só vale com `transform shape`.
    let m = this.transforma(n.lista);
    if (this.formaEscala) m = vezes([...this.matriz.slice(0, 4), 0, 0], m);
    const local = Object.fromEntries(
      Object.entries(terminais).map(([nome, q]) => [nome, leva(m, [q[0] * this.tamanho, q[1] * this.tamanho])]),
    );
    const pedida = n.lista.find((o) => o.chave === 'anchor')?.valor;
    let desvio = [0, 0];
    if (pedida && pedida !== 'center') {
      desvio = local[ANCORA[pedida] ?? pedida];
      if (!desvio)
        throw new Falha(
          `anchor=${pedida}: use um terminal (${Object.keys(local).join(', ')}) ou center.`,
          n.em,
          'ancora',
        );
    }
    const ancoras = Object.fromEntries(
      Object.entries(local).map(([nome, q]) => [nome, [p[0] + q[0] - desvio[0], p[1] + q[1] - desvio[1]]]),
    );
    const centro = [p[0] - desvio[0], p[1] - desvio[1]];
    nomeia({ p: centro, ancoras, oQue: n.nome });
    this.componentes.push({
      tipo: forma.tipo,
      simbolo: chaveForma,
      ...(forma.fn ? { fn: forma.fn } : null),
      prefixo: forma.prefixo,
      nome: n.nome,
      textos: [n.texto, ...n.lista.filter((o) => CHAVE_ROTULO.test(o.chave) && o.valor).map((o) => o.valor)],
      terminais: ancoras,
      centro,
      giro: (Math.atan2(m[1], m[0]) * 180) / Math.PI,
      em: n.em,
    });
  }

  /** `to[...]` com componente. Devolve false se for só fio. */
  para(grupo, p, q, decorativo) {
    const em = grupo?.em ?? this.ultimo;
    const lista = grupo ? opcoes(grupo.texto, grupo.em) : [];
    let tipo = null,
      escolha = null;
    const desconhecidas = [];
    for (const o of lista) {
      const nua = /^(V|sV|I|cV|cI)[_^<>]+$/.exec(o.chave)?.[1] ?? o.chave;
      if (BIPOLO_DE.has(nua)) {
        if (escolha && BIPOLO_DE.get(nua) !== tipo)
          throw new Falha(`Um to[...] leva um só componente; há "${escolha.chave}" e "${o.chave}".`, o.em);
        [tipo, escolha] = [BIPOLO_DE.get(nua), { ...o, nua }];
      } else if (SEM_PECA_DE.has(nua))
        throw new Falha(`to[${nua}]: ${SEM_PECA_DE.get(nua)} ainda não tem peça no laboratório.`, o.em, 'sem-peca');
      else if (
        !CHAVE_ROTULO.test(o.chave) &&
        !CHAVE_DESENHO.test(o.chave) &&
        !POLOS.test(o.chave) &&
        !SETA.test(o.chave)
      )
        desconhecidas.push(o);
    }
    const ruim = desconhecidas[0];
    if (!tipo && ruim) {
      const dica = parecido(ruim.chave, BIPOLO_DE.keys());
      throw new Falha(
        `Componente desconhecido: to[${ruim.chave}]${dica ? `; quis dizer "${dica}"?` : '.'}`,
        ruim.em,
        'componente',
      );
    }
    for (const o of desconhecidas)
      this.aviso(
        'opcao',
        /^\d/.test(o.chave)
          ? `"${o.chave}" ficou solto: ponha o valor entre chaves, como ${escolha.chave}={4,7k}.`
          : `A opção "${o.chave}" não é lida.`,
        o.em,
      );
    const polos = lista.find((o) => POLOS.test(o.chave))?.chave;
    if (polos && polos !== '-') {
      if (polos[0] !== '-') this.juncoes.push({ p, em });
      if (polos.at(-1) !== '-') this.juncoes.push({ p: q, em });
    }
    if (!tipo) return false;
    const b = BIPOLOS[tipo];
    if (b.fio) {
      if (escolha.chave !== 'short') this.salto = { salto: true };
      return false;
    }
    if (b.aberto || decorativo) return true;

    const L = distancia(p, q);
    if (L < 1e-3) throw new Falha(`${escolha.chave}: o componente começa e termina no mesmo ponto.`, em);
    const meio = b.corpo * this.tamanho;
    if (L < 2 * meio - 0.01)
      this.aviso('curto-demais', `${escolha.chave}: ${cm(L)} cm é menos que o símbolo (${cm(2 * meio)} cm).`, em);
    const u = [(q[0] - p[0]) / L, (q[1] - p[1]) / L],
      centro = entre(p, q, 0.5);
    const inverte = lista.some((o) => /^(invert|inverted|reversed)$/.test(o.chave) && o.valor !== 'false'),
      espelha = lista.some((o) => /^mirror(ed)?$/.test(o.chave) && o.valor !== 'false');
    const terminais = { a: p, b: q };
    if (b.cursor) {
      const [x, y] = b.cursor.map((v) => v * this.tamanho);
      const k = espelha ? -y : y;
      terminais.w = [centro[0] + u[0] * x - u[1] * k, centro[1] + u[1] * x + u[0] * k];
    }
    const nome = lista.find((o) => o.chave === 'n' || o.chave === 'name')?.valor ?? null;
    const pontas = [entre(p, q, Math.max(0, 0.5 - meio / L)), entre(p, q, Math.min(1, 0.5 + meio / L))];
    if (nome)
      this.nomes.set(nome, {
        p: centro,
        oQue: nome,
        ancoras: {
          left: pontas[inverte ? 1 : 0],
          right: pontas[inverte ? 0 : 1],
          ...(terminais.w ? { wiper: terminais.w } : null),
        },
      });
    const rotulos = lista.filter((o) => o.valor && CHAVE_ROTULO.test(o.chave));
    const daTensao = (o) => /^(v|voltage)/.test(o.chave);
    // `v=` de um resistor é a queda de tensão anotada, não o valor dele.
    const textos = [escolha.valor, ...rotulos.filter((o) => !/^[ifv]|^voltage|^current/.test(o.chave) || (b.rotulo === 'v' && daTensao(o))).map((o) => o.valor)]; // prettier-ignore
    const sentido = [escolha, ...rotulos.filter(daTensao)].some((o) => /<$|<[_^]$/.test(o.chave));
    this.componentes.push({
      tipo,
      simbolo: escolha.nua,
      prefixo: b.prefixo,
      nome,
      textos: textos.filter(Boolean),
      terminais,
      corpo: pontas,
      centro,
      giro: (Math.atan2(u[1], u[0]) * 180) / Math.PI,
      inverte,
      sentido,
      americano: /^american|AM$/.test(escolha.nua) || (this.americano && !/^european|EU$/.test(escolha.nua)),
      cores: lista.map((o) => `${o.chave} ${o.valor ?? ''}`).join(' '),
      em,
    });
    return true;
  }
}

/* ================= Nós elétricos ================= */

/** Distância de `p` ao segmento e posição (0 a 1) ao longo dele. */
function aoSegmento(p, { p: a, q: b }) {
  const d = [b[0] - a[0], b[1] - a[1]],
    n = d[0] * d[0] + d[1] * d[1];
  const t = n ? Math.max(0, Math.min(1, ((p[0] - a[0]) * d[0] + (p[1] - a[1]) * d[1]) / n)) : 0;
  return { t, d: distancia(p, entre(a, b, t)) };
}
function cruzamento(s, r) {
  const a = [s.q[0] - s.p[0], s.q[1] - s.p[1]],
    b = [r.q[0] - r.p[0], r.q[1] - r.p[1]],
    det = a[0] * b[1] - a[1] * b[0];
  if (Math.abs(det) < 1e-9) return null;
  const c = [r.p[0] - s.p[0], r.p[1] - s.p[1]],
    t = (c[0] * b[1] - c[1] * b[0]) / det,
    v = (c[0] * a[1] - c[1] * a[0]) / det;
  return t > 0 && t < 1 && v > 0 && v < 1 ? entre(s.p, s.q, t) : null;
}

/**
 * Junta o que se encosta. Regras (as mesmas de quem lê o desenho): ponta de fio, canto, terminal ou bolinha sobre um
 * condutor liga; dois fios que só se cruzam não ligam.
 */
function ligar(leitor) {
  const { fios, vertices, juncoes, terras, trilhos, componentes } = leitor;
  const pai = [];
  const novo = () => pai.push(pai.length) - 1;
  const raiz = (i) => {
    while (pai[i] !== i) i = pai[i] = pai[pai[i]];
    return i;
  };
  const une = (a, b) => (pai[raiz(a)] = raiz(b));

  const pontos = []; // { p, i, tipo, em }
  const poe = (p, tipo, extra) => {
    const x = { p, i: novo(), tipo, ...extra };
    pontos.push(x);
    return x;
  };
  const trechos = fios.map((f) => ({ ...f, i: novo() }));
  for (const v of vertices) poe(v.p, 'vertice', v);
  for (const j of juncoes) poe(j.p, 'juncao', j);
  const pontosTerra = terras.map((t) => poe(t.p, 'terra', t));
  const pontosTrilho = trilhos.map((t) => poe(t.p, 'trilho', t));
  for (const nome of leitor.nomes.values()) if (nome.texto && nome.usado) poe(nome.p, 'texto', nome);
  const corpos = [];
  for (const c of componentes) {
    c.pontos = {};
    for (const [t, p] of Object.entries(c.terminais)) c.pontos[t] = poe(p, 'terminal', { c, t, em: c.em });
    if (!c.corpo) continue;
    // Entre a ponta e o símbolo há fio: encostar nele é encostar no terminal.
    trechos.push({ p: c.terminais.a, q: c.corpo[0], i: c.pontos.a.i, em: c.em });
    trechos.push({ p: c.corpo[1], q: c.terminais.b, i: c.pontos.b.i, em: c.em });
    corpos.push({ p: c.corpo[0], q: c.corpo[1], c });
  }

  for (let i = 0; i < pontos.length; i++)
    for (let j = i + 1; j < pontos.length; j++)
      if (distancia(pontos[i].p, pontos[j].p) <= TOQUE) une(pontos[i].i, pontos[j].i);
  const noMeio = [];
  for (const x of pontos)
    for (const s of trechos) {
      const { t, d } = aoSegmento(x.p, s);
      if (d > TOQUE) continue;
      une(x.i, s.i);
      const L = distancia(s.p, s.q);
      if (x.passagem && t * L > TOQUE && (1 - t) * L > TOQUE) noMeio.push([x, s]);
    }
  for (const t of pontosTerra) une(t.i, pontosTerra[0].i);
  const porRotulo = new Map();
  for (const t of pontosTrilho) {
    const chave = t.texto.replace(/\s/g, '').toUpperCase();
    if (!chave) continue;
    if (porRotulo.has(chave)) une(t.i, porRotulo.get(chave).i);
    else porRotulo.set(chave, t);
  }

  /* Avisos sobre o que parece ligado e não está, ou o contrário. */
  const bolinha = (p) => pontos.some((x) => x.tipo === 'juncao' && distancia(x.p, p) <= TOQUE);
  const vistos = new Set();
  const umaVez = (codigo, p, mensagem, em) => {
    const chave = `${codigo}:${p.map((v) => v.toFixed(1))}`;
    if (vistos.has(chave)) return;
    vistos.add(chave);
    leitor.aviso(codigo, mensagem, em);
  };
  for (let i = 0; i < trechos.length; i++)
    for (let j = i + 1; j < trechos.length; j++) {
      const [s, r] = [trechos[i], trechos[j]];
      if (s.salto || r.salto || raiz(s.i) === raiz(r.i)) continue;
      const p = cruzamento(s, r);
      if (p)
        umaVez(
          'cruzamento',
          p,
          `Os fios se cruzam em ${ponto(p)} sem ligação. Se ligam, ponha node[circ]{} ali.`,
          r.em,
        );
    }
  for (const [x, s] of noMeio) {
    const f = fios.find((f) => f.p === x.p && f.em === x.em);
    const paralelo = (s.q[0] - s.p[0]) * (f.q[1] - f.p[1]) - (s.q[1] - s.p[1]) * (f.q[0] - f.p[0]);
    if (Math.abs(paralelo) > 1e-6 && !bolinha(x.p))
      umaVez(
        'ambiguo',
        x.p,
        `Em ${ponto(x.p)} há uma coordenada sobre outro fio: liguei os dois. Marque com node[circ]{}.`,
        x.em,
      );
  }
  for (const x of pontos) {
    for (const s of corpos) {
      const { t, d } = aoSegmento(x.p, s),
        L = distancia(s.p, s.q);
      if (d <= TOQUE && t * L > TOQUE && (1 - t) * L > TOQUE && x.c !== s.c)
        umaVez(
          'no-corpo',
          x.p,
          `Uma ponta cai em cima do símbolo de ${s.c.id} em ${ponto(x.p)}; isso não liga nada.`,
          x.em,
        );
    }
  }
  for (const x of pontos) {
    if (x.tipo !== 'vertice' && x.tipo !== 'terminal') continue;
    const perto = pontos.find(
      (y) => raiz(y.i) !== raiz(x.i) && distancia(x.p, y.p) <= QUASE && (y.tipo === 'vertice' || y.tipo === 'terminal'),
    );
    if (perto)
      umaVez(
        'quase',
        x.p,
        `Pontas a ${cm(distancia(x.p, perto.p))} cm em ${ponto(x.p)}: não se encostam, então não liguei.`,
        Math.max(x.em, perto.em),
      );
  }
  return { pontos, trechos, raiz, novo, une, pontosTerra, pontosTrilho };
}

/* ================= Do circuito às peças ================= */

const faixa = (n, min, max) => n >= min && n <= max;
const maisPerto = (n, lista) => lista.reduce((a, b) => (Math.abs(b - n) < Math.abs(a - n) ? b : a));
const br = (n) => String(Number(n.toPrecision(6))).replace('.', ',');

/** Peça, parâmetros e terminal positivo de um componente de dois terminais. */
function pecaDoBipolo(c, leitor) {
  const b = BIPOLOS[c.tipo];
  const lidos = c.textos.flatMap(valores);
  const erro = (mensagem, codigo = 'valor') => leitor.erro(codigo, `${c.id}: ${mensagem}`, c.em);
  const aviso = (mensagem, codigo = 'valor') => leitor.aviso(codigo, `${c.id}: ${mensagem}`, c.em);
  const valorEm = (unidade) => {
    const v = lidos.find((x) => x.unidade === unidade) ?? lidos.find((x) => x.unidade === null);
    return v?.valor ?? null;
  };
  const principal = b.unidade ? valorEm(b.unidade) : null;
  if (b.unidade && principal === null && lidos.length)
    erro(`o valor está em ${lidos[0].unidade}, e este componente se mede em ${b.unidade}.`, 'unidade');
  c.valor = principal;
  if (b.unidade) c.unidade = b.unidade;
  const semValor = (padrao) => {
    if (principal === null && !lidos.length) aviso(`sem valor; usei ${padrao}.`, 'sem-valor');
    return principal === null;
  };
  const fora = (texto) => erro(`${texto}.`, 'faixa');
  const direto = !c.inverte;

  switch (c.tipo) {
    case 'resistor': {
      if (semValor('1 kΩ')) return ['elx-resistor', { R: 1000 }];
      if (Number.isInteger(principal) && faixa(principal, 1, 1e7)) return ['elx-resistor', { R: principal }];
      if (faixa(principal, 0.1, 1e4)) {
        aviso(`${br(principal)} Ω não é inteiro; usei o resistor de potência, que aceita frações.`, 'troca');
        return ['elx-resistor-potencia', { R: principal }];
      }
      if (faixa(principal, 1, 1e7)) return ['elx-resistor', { R: Math.round(principal) }];
      fora(`${br(principal)} Ω está fora da faixa das peças (0,1 Ω a 10 MΩ)`);
      return ['elx-resistor', {}];
    }
    case 'reostato':
    case 'potenciometro': {
      if (semValor('10 kΩ')) return ['elx-potenciometro', { R: 10000 }];
      if (!faixa(principal, 100, 1e6)) fora(`${br(principal)} Ω está fora da faixa do potenciômetro (100 Ω a 1 MΩ)`);
      return ['elx-potenciometro', { R: principal }];
    }
    case 'ldr':
      if (principal !== null)
        aviso('a resistência do LDR vem da luz; ajuste com "% nuwell: ' + c.id + ' luz=50".', 'troca');
      return ['elx-ldr', {}];
    case 'ntc': {
      if (semValor('10 kΩ a 25 °C')) return ['elx-ntc', {}];
      const r25 = maisPerto(principal, [1000, 4700, 10000, 100000]);
      if (r25 !== principal) aviso(`usei o NTC de ${br(r25)} Ω, o mais próximo.`, 'troca');
      return ['elx-ntc', { r25: String(r25) }];
    }
    case 'capacitor':
    case 'eletrolitico':
    case 'polar': {
      const polar = c.tipo !== 'capacitor';
      if (c.tipo === 'polar')
        aviso('em pC a placa reta (+) fica no fim do caminho; prefira eC, que marca o +.', 'polaridade');
      const mais = c.tipo === 'polar' ? !direto : direto;
      if (semValor(polar ? '100 µF' : '100 nF'))
        return polar ? ['elx-capacitor-eletrolitico', { C: 100 }, mais] : ['elx-capacitor-ceramico', { C: 100 }];
      const uF = Number((principal * 1e6).toPrecision(9)),
        nF = Number((principal * 1e9).toPrecision(9));
      if (polar && uF >= 1 && uF <= 1e4 && Number.isInteger(uF)) return ['elx-capacitor-eletrolitico', { C: uF }, mais];
      if (!polar && faixa(nF, 0.001, 1000)) return ['elx-capacitor-ceramico', { C: nF }];
      if (faixa(nF, 1, 4700) && Number.isInteger(nF)) {
        if (polar) aviso(`não há eletrolítico de ${br(uF)} µF; usei o de poliéster.`, 'troca');
        return ['elx-capacitor-poliester', { C: nF }];
      }
      if (faixa(uF, 1, 1e4)) {
        const inteiro = Math.round(uF);
        aviso(`usei um eletrolítico de ${inteiro} µF${polar ? '' : ', com o + no início do caminho'}.`, 'troca');
        return ['elx-capacitor-eletrolitico', { C: inteiro }, mais];
      }
      fora(`${br(principal)} F está fora da faixa das peças (1 pF a 10 mF)`);
      return ['elx-capacitor-ceramico', {}];
    }
    case 'indutor': {
      if (semValor('10 mH')) return ['elx-indutor', { L: 10 }];
      const mH = Number((principal * 1e3).toPrecision(9));
      if (!faixa(mH, 0.01, 1e4)) fora(`${br(principal)} H está fora da faixa do indutor (10 µH a 10 H)`);
      return ['elx-indutor', { L: mH }];
    }
    case 'diodo':
      return [/4148/.test(c.textos.join()) ? 'elx-diodo-1n4148' : 'elx-diodo-1n4007', {}, direto];
    case 'schottky':
      return ['elx-schottky', {}, direto];
    case 'zener': {
      if (semValor('5,1 V')) return ['elx-zener', {}, direto];
      const vz = maisPerto(principal, [3.3, 4.7, 5.1, 6.2, 9.1, 12, 15]);
      if (vz !== principal) aviso(`usei o zener de ${br(vz)} V, o mais próximo.`, 'troca');
      return ['elx-zener', { vz: String(vz) }, direto];
    }
    case 'led': {
      const texto = [...c.textos.map(semTex), c.cores].join(' ');
      return ['elx-led', { cor: CORES_LED.find(([re]) => re.test(texto))?.[1] ?? 'red' }, direto];
    }
    case 'fotodiodo':
      return ['elx-fotodiodo', {}, direto];
    case 'bateria': {
      const V = semValor('9 V') ? 9 : Math.abs(principal),
        mais = principal < 0 ? !direto : direto;
      if (V === 9 || V === 1.5) {
        aviso(
          `usei uma ${V === 9 ? 'bateria de 9 V' : 'pilha AA'} real: tem resistência interna e, nova, passa um pouco da nominal.`,
          'troca',
        );
        return [V === 9 ? 'elx-bateria9' : 'elx-pilha', {}, mais];
      }
      const n = V / 1.5;
      if (Number.isInteger(n) && faixa(n, 2, 6)) {
        aviso(`usei ${n} pilhas AA em série: têm resistência interna e, novas, passam um pouco da nominal.`, 'troca');
        return ['elx-pilhas', { quantidade: n, arranjo: 'serie' }, mais];
      }
      if (V > 30) fora(`a fonte vai até 30 V, e o desenho pede ${br(V)} V`);
      return ['elx-fonte', { tensao: V }, mais];
    }
    case 'fonte': {
      // No símbolo americano o + é do desenho; no europeu, quem diz o sentido é a seta de `v`.
      let mais = c.americano ? direto : !c.sentido;
      if (semValor('5 V')) return ['elx-fonte', { tensao: 5 }, mais];
      if (principal < 0) mais = !mais;
      const V = Math.abs(principal);
      if (V > 30) fora(`a fonte vai até 30 V, e o desenho pede ${br(V)} V`);
      return ['elx-fonte', { tensao: V }, mais];
    }
    case 'senoidal':
    case 'quadrada':
    case 'triangular': {
      const amp = semValor('2,5 V de amplitude') ? 2.5 : Math.abs(principal);
      const hz = lidos.find((x) => x.unidade === 'Hz')?.valor;
      if (hz === undefined) aviso('sem frequência; usei 1 kHz. Escreva, por exemplo, l={5V, 60Hz}.', 'sem-valor');
      const f = hz ?? 1000;
      if (!faixa(f, 0.1, 1e6)) fora(`${br(f)} Hz está fora da faixa do gerador (0,1 Hz a 1 MHz)`);
      if (amp > 10) fora(`o gerador vai até 10 V de amplitude, e o desenho pede ${br(amp)} V`);
      const kilo = f >= 1000;
      return [
        'elx-gerador',
        { forma: b.onda, vpp: 2 * amp, freq: kilo ? f / 1000 : f, faixa: kilo ? '1000' : '1' },
        direto,
      ];
    }
    case 'lampada': {
      const params = {},
        W = lidos.find((x) => x.unidade === 'W')?.valor;
      if (principal !== null) {
        if (!faixa(principal, 1.5, 24)) fora(`a lâmpada vai de 1,5 a 24 V`);
        params.vn = principal;
      }
      if (W !== undefined) params.pn = W;
      return ['elx-lampada', params];
    }
    case 'chaveAberta':
      return ['elx-chave', { ligada: false }];
    case 'chaveFechada':
      return ['elx-chave', { ligada: true }];
    case 'botao':
      return ['elx-botao', { apertado: /closed|nopbc/.test(c.simbolo) }];
    case 'botaoNF':
      return ['elx-botao-nf', { apertado: /open|ncpbo/.test(c.simbolo) }];
    case 'fusivel': {
      if (semValor('500 mA')) return ['elx-fusivel', {}];
      const i = maisPerto(principal, [0.05, 0.1, 0.25, 0.5, 1, 2, 5]);
      if (i !== principal) aviso(`usei o fusível de ${br(i)} A, o mais próximo.`, 'troca');
      return ['elx-fusivel', { corrente: String(i) }];
    }
    case 'voltimetro':
      return [
        'elx-voltimetro',
        principal === null ? {} : { escala: String([1, 3, 10, 30, 100, 300].find((e) => e >= principal) ?? 300) },
        direto,
      ];
    case 'amperimetro':
      return [
        'elx-amperimetro',
        principal === null ? {} : { escala: String([0.001, 0.01, 0.1, 1, 5].find((e) => e >= principal) ?? 5) },
        direto,
      ];
    case 'falante':
      return ['elx-falante', principal === null ? {} : { z: String(maisPerto(principal, [4, 8, 16])) }];
    case 'buzzer':
      return ['elx-buzzer', principal === null ? {} : { vn: String(maisPerto(principal, [3, 5, 12])) }, direto];
  }
  throw new Error('Componente sem conversão: ' + c.tipo);
}

/** Identificador curto de um componente: nome dado, rótulo (`R_1`) ou prefixo numerado. */
function nomear(componentes) {
  const usados = new Set();
  const livre = (id) => id && !usados.has(id) && usados.add(id);
  for (const c of componentes) if (c.nome && livre(c.nome)) c.id = c.nome;
  for (const c of componentes) {
    if (c.id) continue;
    for (const texto of c.textos) {
      const rotulo = /^(\p{L}{1,4}\d{0,3}\p{L}{0,3})\s*(?:=|$|[,:( ])/u.exec(semTex(texto))?.[1];
      if (rotulo && !valores(texto.split('=')[0]).length && livre(rotulo)) {
        c.id = rotulo;
        break;
      }
    }
  }
  for (const c of componentes) for (let n = 1; !c.id; n++) if (livre(c.prefixo + n)) c.id = c.prefixo + n;
}

/** `R1 peca=elx-ldr luz=30` */
function lerDiretivas(leitor) {
  const saida = new Map();
  for (const { texto, em } of leitor.diretivas) {
    const [alvo, ...pares] = texto.split(/\s+/);
    const c = leitor.componentes.find((x) => x.id === alvo);
    if (!c) {
      const dica = parecido(alvo ?? '', leitor.componentes.map((x) => x.id)); // prettier-ignore
      leitor.erro('diretiva', `% nuwell: não há componente "${alvo}"${dica ? `; quis dizer "${dica}"?` : '.'}`, em);
      continue;
    }
    const d = saida.get(alvo) ?? { params: {}, em };
    for (const par of pares) {
      const m = /^([\w:-]+)=(.+)$/.exec(par);
      if (!m) leitor.erro('diretiva', `% nuwell: esperava chave=valor, encontrei "${par}".`, em);
      else if (m[1] === 'peca') d.peca = m[2];
      else {
        const [, chave, v] = m;
        const n = Number(v.replace(',', '.'));
        d.params[chave] = v === 'sim' ? true : v === 'nao' || v === 'não' ? false : Number.isNaN(n) ? v : n;
      }
    }
    saida.set(alvo, d);
  }
  return saida;
}

/**
 * Código circuitikz → circuito. Não lança: os problemas vêm em `erros` (nada deve ser montado) e `avisos`,
 * com linha e coluna.
 *
 * `pecas`: [{ id, peca: 'elx-…', params, ligacoes: { terminal: nó }, componentes: [id], linha, implicita? }].
 * `nos`: [{ id, terra, rotulo?, terminais: ['R1.a'] }]. `componentes` e `fios` guardam a posição no desenho (cm),
 * para montar a bancada com a mesma cara do esquema.
 */
export function lerCircuitikz(codigo) {
  const texto = String(codigo ?? '');
  const leitor = new Leitor(texto.length > LIMITE ? '' : texto);
  if (texto.length > LIMITE) leitor.erro('tamanho', 'O código passa de 50 mil caracteres.', 0);
  else leitor.le();
  const { componentes } = leitor;
  nomear(componentes);
  if (!componentes.length && !leitor.erros.length)
    leitor.erro('vazio', 'Não há componentes no desenho. Exemplo: \\draw (0,0) to[R=1k] (2,0);', 0);
  const diretivas = lerDiretivas(leitor);
  const rede = ligar(leitor);
  const { raiz, novo, une } = rede;

  /* Peças: cada ligação aponta para um índice de `rede`; os nomes dos nós saem no fim. */
  const pecas = [];
  const poe = (id, peca, params, ligacoes, extra) => {
    const p = { id, peca, params, ligacoes, ...extra };
    pecas.push(p);
    return p;
  };
  const pontoDe = (c, t) => c.pontos[t].i;
  const cis = new Map(); // fn → { peca, usadas }
  const alimentar = []; // ligações que pedem trilho: { peca, terminal, qual }
  let terra = rede.pontosTerra[0]?.i ?? null;

  for (const c of componentes) {
    const base = { componentes: [c.id], linha: leitor.lugar(c.em).linha };
    const d = diretivas.get(c.id);
    const params = (x) => ({ ...x, ...d?.params });
    const trocaRuim = (serve) => {
      if (!d?.peca || serve(d.peca)) return false;
      leitor.erro('diretiva', `${c.id}: ${d.peca} não tem os mesmos terminais deste símbolo.`, d.em);
      return true;
    };
    if (c.corpo) {
      const [a, b] = [pontoDe(c, 'a'), pontoDe(c, 'b')];
      const [padrao, valoresLidos, mais = true] = pecaDoBipolo(c, leitor);
      if (padrao === 'elx-potenciometro') {
        trocaRuim((x) => x === 'elx-potenciometro' || x === 'elx-trimpot');
        // Reostato: o cursor vai ligado ao fim da trilha.
        poe(c.id, d?.peca ?? padrao, params(valoresLidos), { a, b, w: c.pontos.w ? pontoDe(c, 'w') : b }, base);
        continue;
      }
      if (trocaRuim((x) => PARES[x])) continue;
      const peca = d?.peca ?? padrao;
      const [primeiro, segundo] = PARES[peca];
      poe(
        c.id,
        peca,
        params(peca === padrao ? valoresLidos : {}),
        { [primeiro]: mais ? a : b, [segundo]: mais ? b : a },
        base,
      );
      continue;
    }
    const inscricao = c.textos.map(semTex).join(' ');
    if (TRES[c.tipo]) {
      if (trocaRuim((x) => TRES[c.tipo].includes(x))) continue;
      const peca = d?.peca ?? (c.tipo === 'npn' && /2N?2222/i.test(inscricao) ? 'elx-2n2222' : TRES[c.tipo][0]);
      const modelo = /irf9?540/i.exec(inscricao) ? (c.tipo === 'nmos' ? 'irf540n' : 'irf9540n') : null;
      const ligacoes = Object.fromEntries(Object.keys(c.pontos).map((t) => [PINOS_TRES[t], pontoDe(c, t)]));
      poe(c.id, peca, params(modelo ? { modelo } : {}), ligacoes, base);
    } else if (c.tipo === 'spdt') {
      poe(
        c.id,
        'elx-spdt',
        params({}),
        { c: pontoDe(c, 'in'), s1: pontoDe(c, 'out 1'), s2: pontoDe(c, 'out 2') },
        base,
      );
    } else if (c.tipo === 'motor') {
      poe(c.id, 'elx-motor', params({}), { a: pontoDe(c, 'top'), b: pontoDe(c, 'bottom') }, base);
    } else if (c.tipo === 'ampop') {
      if (trocaRuim((x) => AMPOPS[x])) continue;
      const peca = d?.peca ?? (/358/.test(inscricao) ? 'elx-lm358' : /393/.test(inscricao) ? 'elx-lm393' : 'elx-741');
      const pinos = AMPOPS[peca];
      const p = poe(c.id, peca, params({}), Object.fromEntries(Object.entries(pinos).map(([t, pino]) => [pino, pontoDe(c, t)])), base); // prettier-ignore
      alimentar.push({ c, p, mais: pinos.up, menos: pinos.down, sozinho: ['up', 'down'].map((t) => c.pontos[t]) });
    } else if (c.tipo === 'dip') {
      const pinos = Object.keys(c.pontos).length;
      const achado = CIS.find(([re]) => re.test(inscricao));
      const peca = d?.peca ?? achado?.[1];
      if (!peca) {
        leitor.erro('sem-peca', `${c.id}: escreva o CI no texto do dipchip. Conheço 555, 741, LM358, LM393, 7400, 7402, 7404, 7408, 7432, 7486, 7474 e 4027.`, c.em); // prettier-ignore
        continue;
      }
      if (PINOS_CI[peca] !== pinos) {
        leitor.erro('pinos', `${c.id}: ${peca} tem ${PINOS_CI[peca] ?? 'outro número de'} pinos, e o desenho tem ${pinos} (num pins=).`, c.em); // prettier-ignore
        continue;
      }
      poe(c.id, peca, params({}), Object.fromEntries(Object.keys(c.pontos).map((t) => [t.replace('pin ', 'p'), pontoDe(c, t)])), base); // prettier-ignore
    } else if (c.tipo === 'porta') {
      const [peca, portas] = CIS_PORTA[c.fn];
      let ci = cis.get(c.fn);
      if (!ci || ci.usadas === portas.length) {
        const p = poe(`CI${[...cis.values()].reduce((n, x) => n + x.total, 0) + 1}`, peca, {}, {}, { componentes: [], linha: base.linha }); // prettier-ignore
        ci = { p, usadas: 0, total: (ci?.total ?? 0) + 1 };
        cis.set(c.fn, ci);
        alimentar.push({ c, p, mais: 'p14', menos: 'p7', logica: true });
      }
      const pinos = portas[ci.usadas++];
      const entradas = c.pontos.in ? ['in'] : ['in 1', 'in 2'];
      [...entradas, 'out'].forEach((t, k) => (ci.p.ligacoes[pinos[k]] = pontoDe(c, t)));
      ci.p.componentes.push(c.id);
    }
  }

  /* Alimentação que o esquema costuma omitir. */
  const conta = new Map();
  for (const x of rede.pontos) conta.set(raiz(x.i), (conta.get(raiz(x.i)) ?? 0) + 1);
  const solto = (x) => conta.get(raiz(x.i)) === 1;
  const eFonte = (p) => /^elx-(fonte|gerador|pilha|pilhas|bateria9)/.test(p.peca);
  const temFonte = (i) => pecas.some((p) => eFonte(p) && Object.values(p.ligacoes).some((n) => raiz(n) === raiz(i)));
  const precisaTerra = (motivo, em) => {
    if (terra === null) leitor.erro('sem-terra', `${motivo} precisa de um terra no desenho: node[ground]{}.`, em);
    return terra !== null;
  };
  const trilhos = new Map(); // raiz → { V, i, texto, em }
  for (const t of rede.pontosTrilho) {
    const lido = valores(t.texto).find((x) => x.unidade === 'V' || x.unidade === null)?.valor;
    if (lido === undefined) continue;
    const V = t.negativo && lido > 0 ? -lido : lido;
    const outro = trilhos.get(raiz(t.i));
    if (outro && outro.V !== V)
      leitor.erro('trilho', `${t.texto} e ${outro.texto} estão no mesmo nó: isso é um curto.`, t.em);
    else if (!temFonte(t.i) && V !== 0) trilhos.set(raiz(t.i), { V, i: t.i, texto: t.texto, em: t.em });
  }
  for (const t of rede.pontosTrilho)
    if (!trilhos.has(raiz(t.i)) && !temFonte(t.i))
      leitor.aviso(
        'sem-valor',
        `${t.texto || 'Este trilho'} não tem fonte nem valor. Escreva a tensão, como node[vcc]{5V}.`,
        t.em,
      );

  let duplaImplicita = null,
    cincoVolts = null;
  const fontes = [];
  for (const { c, p, mais, menos, sozinho, logica } of alimentar) {
    if (logica) {
      if (!precisaTerra(`A porta ${c.id}`, c.em)) continue;
      const vcc = rede.pontosTrilho.find((t) => /^(VCC|VDD|\+?5V)$/i.test(t.texto));
      if (!vcc && cincoVolts === null) {
        cincoVolts = novo();
        fontes.push({ V: 5, i: cincoVolts, linha: p.linha });
        leitor.aviso(
          'alimentacao',
          `${p.id} (${p.peca}): VCC não está no desenho; acrescentei uma fonte de 5 V.`,
          c.em,
        );
      }
      p.ligacoes[mais] = vcc?.i ?? cincoVolts;
      p.ligacoes[menos] = terra;
      continue;
    }
    if (!sozinho.some(solto)) continue;
    if (!sozinho.every(solto)) {
      leitor.aviso('alimentacao', `${c.id}: só um dos pinos de alimentação está ligado.`, c.em);
      continue;
    }
    if (!precisaTerra(`A alimentação de ${c.id}`, c.em)) continue;
    if (!duplaImplicita) {
      duplaImplicita = { pos: novo(), neg: novo(), linha: p.linha };
      leitor.aviso('alimentacao', `${c.id}: a alimentação não está no desenho; acrescentei uma fonte de ±12 V.`, c.em);
    }
    p.ligacoes[mais] = duplaImplicita.pos;
    p.ligacoes[menos] = duplaImplicita.neg;
  }
  if (duplaImplicita)
    poe('FONTE±12V', 'elx-fonte-dupla', { tensao: 12 }, { pos: duplaImplicita.pos, com: terra, neg: duplaImplicita.neg }, { componentes: [], linha: duplaImplicita.linha, implicita: true }); // prettier-ignore

  for (const t of trilhos.values()) {
    if (!precisaTerra(`O trilho ${t.texto}`, t.em)) continue;
    if (Math.abs(t.V) > 30) leitor.erro('faixa', `${t.texto}: a fonte vai até 30 V.`, t.em);
    fontes.push({ V: t.V, i: t.i, linha: leitor.lugar(t.em).linha });
  }
  const simetrica = fontes.find((f) => f.V > 0 && fontes.some((g) => g.V === -f.V));
  if (simetrica) {
    const menos = fontes.find((g) => g.V === -simetrica.V);
    poe(`FONTE±${br(simetrica.V)}V`, 'elx-fonte-dupla', { tensao: simetrica.V }, { pos: simetrica.i, com: terra, neg: menos.i }, { componentes: [], linha: simetrica.linha, implicita: true }); // prettier-ignore
  }
  for (const f of fontes) {
    if (simetrica && Math.abs(f.V) === simetrica.V) continue;
    const ligacoes = f.V > 0 ? { pos: f.i, neg: terra } : { pos: terra, neg: f.i };
    poe(`FONTE${f.V > 0 ? '' : '−'}${br(Math.abs(f.V))}V`, 'elx-fonte', { tensao: Math.abs(f.V) }, ligacoes, { componentes: [], linha: f.linha, implicita: true }); // prettier-ignore
  }
  if (terra !== null)
    poe('GND', 'elx-terra', {}, { a: terra }, { componentes: [], linha: leitor.lugar(leitor.terras[0].em).linha });

  /* Nomes dos nós, na ordem em que as peças os usam. */
  const nos = new Map();
  const rotulos = new Map(rede.pontosTrilho.filter((t) => t.texto).map((t) => [raiz(t.i), t.texto]));
  for (const p of pecas)
    for (const [t, i] of Object.entries(p.ligacoes)) {
      const r = raiz(i);
      if (!nos.has(r)) {
        const eTerra = terra !== null && r === raiz(terra);
        nos.set(r, {
          id: eTerra ? 'gnd' : '',
          terra: eTerra,
          ...(rotulos.has(r) ? { rotulo: rotulos.get(r) } : null),
          terminais: [],
        });
      }
      nos.get(r).terminais.push(`${p.id}.${t}`);
    }
  let n = 0;
  for (const no of nos.values()) if (!no.id) no.id = `n${++n}`;
  for (const p of pecas) for (const t of Object.keys(p.ligacoes)) p.ligacoes[t] = nos.get(raiz(p.ligacoes[t])).id;

  for (const c of componentes) {
    const p = pecas.find((x) => x.componentes.includes(c.id));
    if (!p) continue;
    if (c.corpo && raiz(pontoDe(c, 'a')) === raiz(pontoDe(c, 'b')))
      leitor.aviso('em-curto', `${c.id} está em curto: as duas pontas são o mesmo nó.`, c.em);
    for (const [t, x] of Object.entries(c.pontos))
      if (solto(x) && c.tipo !== 'dip' && !((t === 'up' || t === 'down') && c.tipo === 'ampop'))
        leitor.aviso('solto', `${c.id}: o terminal ${{ a: 'inicial', b: 'final', w: 'do cursor (wiper)' }[t] ?? t} não está ligado a nada.`, c.em); // prettier-ignore
  }
  if (componentes.length && !pecas.some(eFonte) && !leitor.erros.length)
    leitor.aviso('sem-fonte', 'O circuito não tem fonte: nenhuma corrente vai passar.', componentes[0].em);

  const porLugar = (a, b) => a.linha - b.linha || a.coluna - b.coluna;
  return {
    ok: !leitor.erros.length,
    erros: leitor.erros.sort(porLugar),
    avisos: leitor.avisos.sort(porLugar),
    pecas,
    nos: [...nos.values()],
    componentes: componentes.map((c) => ({
      id: c.id,
      tipo: c.tipo,
      simbolo: c.simbolo,
      ...(c.valor != null ? { valor: c.valor, unidade: c.unidade } : null),
      centro: c.centro,
      giro: c.giro,
      terminais: c.terminais,
      ...leitor.lugar(c.em),
    })),
    fios: leitor.fios.map((f, k) => ({ de: f.p, ate: f.q, no: nos.get(raiz(rede.trechos[k].i))?.id ?? null })),
  };
}

/**
 * Peças no formato de `connect` (netlist.js) e de `createSim`, com cada nó em um ponto próprio do espaço: serve para
 * simular o esquema sem posicionar nada e para conferir depois se a montagem ficou com as mesmas ligações.
 * `circuitoDe(peca, params)` devolve o `circuit(v)` da peça do catálogo.
 */
export function pecasSemPosicao({ pecas, nos }, circuitoDe) {
  const lugar = new Map(nos.map((no, k) => [no.id, [k * 100, 0, 4]]));
  let solto = 0;
  return pecas.map((p) => {
    const c = circuitoDe(p.peca, p.params);
    const terminals = {};
    for (const t of Object.keys(c.terminals)) terminals[t] = lugar.get(p.ligacoes[t]) ?? [100 * solto++, 1000, 4];
    return { id: p.id, terminals, elements: c.elements ?? [], links: c.links ?? null };
  });
}
