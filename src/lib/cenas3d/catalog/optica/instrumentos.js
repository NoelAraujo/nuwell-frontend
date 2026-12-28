// Instrumentos ópticos e cenas de associação de lentes e visão. Contrato em ../../optics/CONTRATO.md.
import { num, palette } from '../kit.js';
import { profile, screenImage } from '../../optics/waves.js';

/*
 * Convenções (kit, 1 unidade = 1 mm no tamanho 80):
 * - Centro óptico em z = 60 (AXIS), base em z = 0. A luz chega por −x e segue para +x.
 * - `giro` (graus, horário visto de cima, como `turn`) gira a cabeça da peça em torno do poste.
 * - Impactos em hits[id] representam a luz que chega ao elemento óptico.
 */
const AXIS = 60;
const D2R = Math.PI / 180;
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const sum = (list, f) => list.reduce((s, x) => s + f(x), 0);
const hitsOf = (light, id) => light?.hits?.[id] || [];
const mW = (x) => (x < 5e-4 ? '0 mW' : num(x, 3) + ' mW');
const aco = { dark: '#232b39', post: '#4b5668', holder: '#2f394b', knob: '#8a97ab' };

const MATERIAIS_PRISMA = {
  vidro: { n: 1.517, nome: 'Vidro (BK7)', cor: '#9ed6ee' },
  flint: { n: 1.62, nome: 'Vidro flint', cor: '#b9a8ea' },
  acrilico: { n: 1.491, nome: 'Acrílico', cor: '#9fe8d4' },
  diamante: { n: 2.417, nome: 'Diamante', cor: '#e4f4ff' },
};
const opcoesMaterialPrisma = Object.entries(MATERIAIS_PRISMA).map(([id, m]) => [id, m.nome]);

const LIQUIDOS = {
  agua: { n: 1.333, nome: 'Água', cor: '#4aa8e0' },
  alcool: { n: 1.361, nome: 'Álcool etílico', cor: '#b9e2f5' },
  oleo: { n: 1.47, nome: 'Óleo mineral', cor: '#e6c55c' },
  glicerina: { n: 1.473, nome: 'Glicerina', cor: '#d7e8f0' },
};
const opcoesLiquido = Object.entries(LIQUIDOS).map(([id, m]) => [id, `${m.nome} (n = ${num(m.n, 4)})`]);

const giroParam = { key: 'giro', label: 'Giro da peça', unit: '°', min: -180, max: 180, step: 1, value: 0 };

/* ---------- Desenho comum ---------- */

/** Base magnética, poste e suporte de poste até a altura `top`. */
function pedestal(k, top, { x = 0, round = false, to = k.root } = {}) {
  if (round) k.cylinder(22, 6, aco.dark, { at: [x, 0, 3], look: 'metal', to, sides: 32 });
  else k.box(44, 32, 6, aco.dark, { at: [x, 0, 3], look: 'metal', to, round: 1.4 });
  const len = top - 6;
  if (len < 1) return;
  k.cylinder(5.5, len, aco.post, { at: [x, 0, 6 + len / 2], look: 'metal', to, sides: 24 });
  const hold = Math.min(20, len);
  k.cylinder(8.5, hold, aco.holder, { at: [x, 0, 6 + hold / 2], look: 'metal', to, sides: 24 });
  k.cylinder(2, 8, palette.steel, { axis: 'y', at: [x, -11, 6 + hold * 0.6], look: 'metal', to, sides: 16 });
  k.cylinder(4, 4, aco.knob, { axis: 'y', at: [x, -16, 6 + hold * 0.6], look: 'metal', to, sides: 18 });
}

/** Gira pontos [x, y] em torno da origem: `g` graus no sentido horário visto de cima. */
function girar(points, g) {
  const c = Math.cos(g * D2R),
    s = Math.sin(g * D2R);
  return points.map(([x, y]) => [x * c + y * s, -x * s + y * c]);
}

/** Lente delgada de vidro como sólido de revolução em torno de x, posicionada em [x, 0, AXIS]. */
function lenteVidro(k, f, r, to, x = 0) {
  const S = clamp((r * r) / Math.abs(f || 1e6), 1.1, 0.38 * r),
    Rs = (r * r + S * S) / (2 * S),
    sag = (p) => Rs - Math.sqrt(Rs * Rs - p * p),
    te = 1.5,
    N = 10,
    half = (p) => (f > 0 ? te / 2 + (S - sag(p)) : te / 2 + sag(p));
  const prof = [];
  for (let i = 0; i <= N; i++) prof.push([(r * i) / N, -half((r * i) / N)]);
  for (let i = N; i >= 0; i--) prof.push([(r * i) / N, half((r * i) / N)]);
  const head = k.group([x, 0, AXIS], to);
  head.rotation.y = Math.PI / 2;
  k.lathe(prof, palette.glass, { to: head, look: 'glass', opacity: 0.42, sides: 32 });
}

/** Assinatura compacta de impactos em um detector para evitar redesenho desnecessário. */
function assinaturaHits(extra, hits) {
  const o0 = hits[0]?.opl || 0;
  return JSON.stringify([
    extra,
    hits.map((h) => [
      Math.round(h.local[0] * 100),
      Math.round(h.local[1] * 100),
      Math.round(h.power * 1e4),
      Math.round(h.wavelength),
      Math.round(((h.opl || 0) - o0) * 1e9),
      h.pattern ?? 0,
      Math.round((h.distance || 0) * 10),
    ]),
  ]);
}

/* ---------- 1. Prisma 45-90-45 de reflexão total ---------- */

const POLY_PRISMA_RETO = {
  cateto: [
    [-20, -20],
    [20, 20],
    [-20, 20],
  ],
  hipotenusa: [
    [-14, 36],
    [-14, -20],
    [14, 8],
  ],
};

const prismaReto = {
  id: 'opt-prisma-reto',
  name: 'Prisma 45-90-45',
  words: ['prisma', 'reto', 'reflexão total', 'periscópio', 'retrorrefletor', 'porro', '45-90-45'],
  icon: 'M5 19V5l14 14H5zM2 12h6M12 12v-7',
  size: 80,
  params: [
    {
      key: 'entrada',
      label: 'Face de entrada',
      options: [
        ['cateto', 'Entrada por um cateto (desvia 90°)'],
        ['hipotenusa', 'Entrada pela hipotenusa (retrorrefletor 180°)'],
      ],
      value: 'cateto',
    },
    { key: 'material', label: 'Material', options: opcoesMaterialPrisma, value: 'vidro' },
    giroParam,
  ],
  optics(v) {
    const base = POLY_PRISMA_RETO[v.entrada] || POLY_PRISMA_RETO.cateto;
    return [
      {
        id: 'prisma',
        type: 'solid',
        main: true,
        polygon: girar(base, v.giro),
        z: [AXIS - 20, AXIS + 20],
        n: v.material,
      },
    ];
  },
  readings(v) {
    const mat = MATERIAIS_PRISMA[v.material] || MATERIAIS_PRISMA.vidro;
    const tc = Math.asin(1 / mat.n) / D2R;
    return [
      ['Índice n (589 nm)', num(mat.n, 4)],
      ['Ângulo crítico θc = arcsen(1/n)', num(tc, 3) + '°'],
      ['Reflexão total a 45° (45° > θc)', tc < 45 ? 'Sim' : 'Não'],
      ['Desvio esperado', v.entrada === 'cateto' ? '90° (cateto → cateto)' : '180° (retrorrefletor)'],
    ];
  },
  model:
    'Reflexão total interna quando sen θ > 1/n (sen θc = 1/n). Para n > √2 (≈ 1,414), a incidência a 45° reflete 100% internamente; perdas por reflexão de Fresnel (~4% por face) ocorrem apenas na entrada e na saída.',
  build(k, v) {
    const mat = MATERIAIS_PRISMA[v.material] || MATERIAIS_PRISMA.vidro;
    const base = POLY_PRISMA_RETO[v.entrada] || POLY_PRISMA_RETO.cateto;
    const head = k.group([0, 0, 0]);
    head.rotation.z = -v.giro * D2R;
    pedestal(k, 32, { round: true });
    k.cylinder(38, 8, aco.holder, { at: [0, 0, 36], look: 'metal', to: head, sides: 36 });
    k.torus(37.5, 1, palette.steel, { at: [0, 0, 40], look: 'metal', to: head });
    k.box(10, 1.8, 0.8, palette.orange, { at: [-31, 0, 40.4], to: head, round: 0.2 });
    k.prism(base, 40, mat.cor, { at: [0, 0, AXIS], look: 'glass', opacity: 0.42, to: head });
  },
};

/* ---------- 2. Cubeta de vidro com líquido ---------- */

const cubeta = {
  id: 'opt-cubeta',
  name: 'Cubeta com líquido',
  words: ['cubeta', 'líquido', 'água', 'álcool', 'óleo', 'glicerina', 'snell', 'refração', 'deslocamento lateral'],
  icon: 'M5 5h14v14H5zM5 11h14M2 14h3M19 15h3',
  size: 80,
  params: [
    { key: 'liquido', label: 'Líquido', options: opcoesLiquido, value: 'agua' },
    { key: 'largura', label: 'Largura interna', unit: 'mm', min: 20, max: 60, step: 2, value: 40 },
    giroParam,
  ],
  optics(v) {
    const L = v.largura;
    const poly = [
      [-L / 2, -20],
      [L / 2, -20],
      [L / 2, 20],
      [-L / 2, 20],
    ];
    const liq = LIQUIDOS[v.liquido] || LIQUIDOS.agua;
    return [
      {
        id: 'cubeta',
        type: 'solid',
        main: true,
        polygon: girar(poly, v.giro),
        z: [AXIS - 20, AXIS + 20],
        n: liq.n,
      },
    ];
  },
  readings(v) {
    const liq = LIQUIDOS[v.liquido] || LIQUIDOS.agua;
    const n = liq.n;
    const tc = Math.asin(1 / n) / D2R;
    let inc = Math.abs(v.giro) % 180;
    if (inc > 90) inc = 180 - inc;
    let desl = '—';
    if (inc < 89.5) {
      const t1 = inc * D2R;
      const t2 = Math.asin(Math.sin(t1) / n);
      const d = (v.largura * Math.sin(t1 - t2)) / Math.cos(t2);
      desl = (Math.abs(d) < 1e-4 ? '0' : num(d, 3)) + ' mm';
    }
    return [
      ['Líquido', liq.nome],
      ['Índice n (589 nm)', num(n, 4)],
      ['Ângulo crítico θc', num(tc, 3) + '°'],
      ['Deslocamento lateral (giro atual)', desl],
    ];
  },
  model:
    'Lei de Snell n₁ sen θ₁ = n₂ sen θ₂ e deslocamento lateral d = L sen(θ₁ − θ₂) / cos θ₂. As paredes finas de vidro paralelas são desprezadas no traçado (o traçador não modela sólido dentro de sólido e o deslocamento de paredes finas paralelas é mínimo).',
  build(k, v) {
    const liq = LIQUIDOS[v.liquido] || LIQUIDOS.agua;
    const L = v.largura,
      W = 40,
      H = 46,
      t = 1.6;
    const head = k.group([0, 0, 0]);
    head.rotation.z = -v.giro * D2R;
    pedestal(k, 32, { round: true });
    k.cylinder(Math.max(32, L / 2 + 8), 6, aco.holder, { at: [0, 0, 35], look: 'metal', to: head, sides: 32 });
    const glass = { look: 'glass', opacity: 0.38, to: head, round: 0.25 };
    // Fundo e 4 paredes finas de vidro (topo aberto)
    k.box(L + 2 * t, W + 2 * t, 2, palette.glass, { at: [0, 0, AXIS - 21], ...glass });
    k.box(t, W + 2 * t, H, palette.glass, { at: [-(L / 2 + t / 2), 0, AXIS + 3], ...glass });
    k.box(t, W + 2 * t, H, palette.glass, { at: [L / 2 + t / 2, 0, AXIS + 3], ...glass });
    k.box(L, t, H, palette.glass, { at: [0, -(W / 2 + t / 2), AXIS + 3], ...glass });
    k.box(L, t, H, palette.glass, { at: [0, W / 2 + t / 2, AXIS + 3], ...glass });
    // Volume de líquido colorido translúcido e menisco superior
    k.box(L - 0.5, W - 0.5, 40, liq.cor, { at: [0, 0, AXIS], look: 'glass', opacity: 0.45, to: head, round: 0.2 });
    k.box(L - 0.6, W - 0.6, 0.7, '#ffffff', {
      at: [0, 0, AXIS + 20.1],
      look: 'glass',
      opacity: 0.48,
      to: head,
      round: 0.15,
    });
  },
};

/* ---------- 3. Expansor de feixe de Kepler ---------- */

const EXPANSOR_CFG = {
  2: { M: 2, f1: 50, f2: 100 },
  5: { M: 5, f1: 25, f2: 125 },
  10: { M: 10, f1: 15, f2: 150 },
};

const expansor = {
  id: 'opt-expansor',
  name: 'Expansor de feixe',
  words: ['expansor', 'feixe', 'kepler', 'afocal', 'telescópio', 'colimador', 'aumento'],
  icon: 'M2 10h4l12-4v12l-12-4H2zM6 10v4M18 6v12',
  size: 80,
  params: [
    {
      key: 'aumento',
      label: 'Aumento',
      options: [
        ['2', '2× (f₁ = 50, f₂ = 100 mm)'],
        ['5', '5× (f₁ = 25, f₂ = 125 mm)'],
        ['10', '10× (f₁ = 15, f₂ = 150 mm)'],
      ],
      value: '2',
    },
  ],
  optics(v) {
    const { f1, f2 } = EXPANSOR_CFG[v.aumento] || EXPANSOR_CFG['2'];
    const L = f1 + f2;
    return [
      { id: 'l1', type: 'lens', main: true, at: [-L / 2, 0, AXIS], normal: [1, 0, 0], f: f1, radius: 12 },
      { id: 'l2', type: 'lens', at: [L / 2, 0, AXIS], normal: [1, 0, 0], f: f2, radius: 26 },
    ];
  },
  readings(v) {
    const { M, f1, f2 } = EXPANSOR_CFG[v.aumento] || EXPANSOR_CFG['2'];
    return [
      ['Aumento M = f₂/f₁', num(M) + '×'],
      ['Focal de entrada f₁', num(f1) + ' mm'],
      ['Focal de saída f₂', num(f2) + ' mm'],
      ['Comprimento L = f₁ + f₂', num(f1 + f2) + ' mm'],
      ['Comportamento', 'Sistema afocal (inverte o feixe)'],
    ];
  },
  model:
    'Expansor afocal de Kepler: M = D₂/D₁ = f₂/f₁ com separação L = f₁ + f₂ entre as lentes. Lentes finas ideais, sem aberrações.',
  build(k, v) {
    const { f1, f2 } = EXPANSOR_CFG[v.aumento] || EXPANSOR_CFG['2'];
    const L = f1 + f2;
    // Base comum e dois postes
    k.box(L + 22, 36, 6, aco.dark, { at: [0, 0, 3], look: 'metal', round: 1.4 });
    const x1 = -L / 2 + 24,
      x2 = L / 2 - 24;
    for (const [x, top] of [
      [x1, AXIS - 14],
      [x2, AXIS - 28],
    ]) {
      const len = top - 6;
      k.cylinder(5, len, aco.post, { at: [x, 0, 6 + len / 2], look: 'metal', sides: 20 });
      k.cylinder(8, Math.min(18, len), aco.holder, { at: [x, 0, 6 + Math.min(18, len) / 2], look: 'metal', sides: 20 });
    }
    // Tubo metálico anodizado em três seções abertas para exibir as lentes
    const seg1 = Math.max(24, f1 * 0.7),
      seg2 = Math.max(24, L * 0.25),
      seg3 = L - seg1 - seg2;
    const xMid1 = -L / 2 + seg1 / 2,
      xMid2 = -L / 2 + seg1 + seg2 / 2,
      xMid3 = L / 2 - seg3 / 2;
    k.cylinder(14.2, seg1, '#263042', { axis: 'x', at: [xMid1, 0, AXIS], look: 'metal', open: true, sides: 32 });
    k.cylinder(14.2, seg2, '#2d394e', {
      axis: 'x',
      top: 28,
      at: [xMid2, 0, AXIS],
      look: 'metal',
      open: true,
      sides: 32,
    });
    k.cylinder(28, seg3, '#263042', { axis: 'x', at: [xMid3, 0, AXIS], look: 'metal', open: true, sides: 32 });
    // Anéis das extremidades e anel central de ajuste
    k.torus(14, 2, aco.knob, { axis: 'x', at: [-L / 2, 0, AXIS], look: 'metal' });
    k.torus(28, 2.4, aco.knob, { axis: 'x', at: [L / 2, 0, AXIS], look: 'metal' });
    k.torus(28.6, 1.4, palette.brass, { axis: 'x', at: [xMid3 - seg3 * 0.25, 0, AXIS], look: 'metal' });
    // Lentes visíveis nas pontas
    lenteVidro(k, f1, 12, k.root, -L / 2);
    lenteVidro(k, f2, 26, k.root, L / 2);
  },
};

/* ---------- 4. Lupa ---------- */

const lupa = {
  id: 'opt-lupa',
  name: 'Lupa',
  words: ['lupa', 'lente de aumento', 'microscópio simples', 'convergente', 'ampliação'],
  icon: 'M10.5 4a6.5 6.5 0 1 0 0 13a6.5 6.5 0 0 0 0-13zM15.5 15.5L21 21',
  size: 80,
  params: [
    { key: 'f', label: 'Distância focal', unit: 'mm', min: 25, max: 100, step: 5, value: 50 },
    { key: 'diametro', label: 'Diâmetro', unit: 'mm', min: 20, max: 45, step: 1, value: 35 },
  ],
  optics: (v) => [
    {
      id: 'lupa',
      type: 'lens',
      main: true,
      at: [0, 0, AXIS],
      normal: [1, 0, 0],
      f: v.f,
      radius: v.diametro / 2,
    },
  ],
  readings: (v) => [
    ['Distância focal f', num(v.f) + ' mm'],
    ['Aumento angular mínimo (250/f)', num(250 / v.f, 3) + '×'],
    ['Aumento máximo (1 + 250/f)', num(1 + 250 / v.f, 3) + '×'],
    ['Vergência V = 1/f', num(1000 / v.f, 3) + ' di'],
  ],
  model:
    'Aumento angular M = 250 mm / f (olho relaxado) até 1 + 250 mm / f (ponto próximo a 25 cm). Lente fina ideal, sem aberrações.',
  build(k, v) {
    const r = v.diametro / 2;
    const collarZ = AXIS - r - 4;
    // Suporte de bancada segurando o cabo
    k.cylinder(22, 6, aco.dark, { at: [0, 0, 3], look: 'metal', sides: 32 });
    k.cylinder(8.5, 10, aco.holder, { at: [0, 0, 11], look: 'metal', sides: 24 });
    // Cabo característico com virola em latão
    const handleH = Math.max(8, collarZ - 14);
    k.cylinder(4.6, handleH, '#5c3c24', { top: 3.8, at: [0, 0, 14 + handleH / 2], look: 'matte', sides: 24 });
    k.cylinder(4.2, 4.5, palette.brass, { at: [0, 0, collarZ - 1], look: 'metal', sides: 24 });
    // Aro de latão e lente biconvexa
    k.torus(r + 2.2, 2.2, palette.brass, { axis: 'x', at: [0, 0, AXIS], look: 'metal' });
    lenteVidro(k, v.f, r, k.root, 0);
  },
};

/* ---------- 5. Modelo de olho humano ---------- */

const OLHO_D = 40; // Comprimento axial didático (mm), escala 2× do olho humano (~20 mm)
const OLHO_X_CRIST = -10;
const OLHO_X_RETINA = 30;
const OLHO_X_CORR = -24;
const OLHO_DIST_CORR = OLHO_X_CRIST - OLHO_X_CORR; // 14 mm
const OLHO_V0 = { normal: 25, miopia: 28.5, hipermetropia: 21.5 };
const OLHO_NOME = { normal: 'Normal (emétrope)', miopia: 'Miopia', hipermetropia: 'Hipermetropia' };

function parametrosOlho(v) {
  const V0 = OLHO_V0[v.condicao] ?? 25;
  const V = V0 + v.acomodacao;
  const fc = 1000 / V;
  let fCorr = null;
  if (v.correcao === 'ideal') {
    const delta = 1 / OLHO_D - 1 / fc;
    if (Math.abs(delta) > 1e-6) fCorr = OLHO_DIST_CORR + 1 / delta;
  } else if (v.correcao === 'manual') {
    fCorr = Math.abs(v.grau) < 0.05 ? 1e6 : 1000 / v.grau;
  }
  return { V, fc, fCorr };
}

const olho = {
  id: 'opt-olho',
  name: 'Olho humano',
  words: ['olho', 'visão', 'miopia', 'hipermetropia', 'retina', 'cristalino', 'óculos', 'acomodação', 'emétrope'],
  icon: 'M2 12s4-6 10-6 10 6 10 6-4 6-10 6-10-6-10-6zM12 9a3 3 0 1 0 0 6a3 3 0 0 0 0-6z',
  size: 80,
  params: [
    {
      key: 'condicao',
      label: 'Condição visual',
      options: [
        ['normal', 'Normal (emétrope)'],
        ['miopia', 'Miopia'],
        ['hipermetropia', 'Hipermetropia'],
      ],
      value: 'normal',
    },
    { key: 'acomodacao', label: 'Acomodação', unit: 'di', min: 0, max: 10, step: 0.5, value: 0 },
    {
      key: 'correcao',
      label: 'Correção óptica',
      options: [
        ['nenhuma', 'Sem lente corretiva'],
        ['ideal', 'Lente corretiva ideal'],
        ['manual', 'Lente corretiva manual'],
      ],
      value: 'nenhuma',
    },
    {
      key: 'grau',
      label: 'Grau da lente corretiva',
      unit: 'di',
      min: -10,
      max: 10,
      step: 0.5,
      value: -3.5,
      when: (v) => v.correcao === 'manual',
    },
  ],
  optics(v) {
    const { fc, fCorr } = parametrosOlho(v);
    const els = [];
    if (fCorr !== null) {
      els.push({
        id: 'corretiva',
        type: 'lens',
        at: [OLHO_X_CORR, 0, AXIS],
        normal: [1, 0, 0],
        f: fCorr,
        radius: 15,
      });
    }
    els.push(
      {
        id: 'cristalino',
        type: 'lens',
        main: true,
        at: [OLHO_X_CRIST, 0, AXIS],
        normal: [1, 0, 0],
        f: fc,
        radius: 12,
      },
      {
        id: 'retina',
        type: 'screen',
        at: [OLHO_X_RETINA, 0, AXIS],
        normal: [1, 0, 0],
        size: [30, 30],
      },
    );
    return els;
  },
  readings(v, light) {
    const { V, fc, fCorr } = parametrosOlho(v);
    let pPrime = fc;
    if (fCorr !== null && Math.abs(fCorr) < 1e5) {
      const p = OLHO_DIST_CORR - fCorr;
      const inv = 1 / fc - 1 / p;
      pPrime = Math.abs(inv) > 1e-6 ? 1 / inv : Infinity;
    }
    const diff = pPrime - OLHO_D;
    const focoStr = !Number.isFinite(diff)
      ? 'No infinito'
      : Math.abs(diff) < 0.5
        ? 'Na retina (em foco)'
        : diff < 0
          ? `${num(-diff, 3)} mm antes da retina`
          : `${num(diff, 3)} mm depois da retina`;
    const hits = hitsOf(light, 'retina');
    const rows = [
      ['Condição', OLHO_NOME[v.condicao] || v.condicao],
      ['Foco do cristalino', `${num(fc, 3)} mm (${num(V, 3)} di)`],
      ['Posição do foco', focoStr],
    ];
    if (v.correcao !== 'nenhuma') {
      const grauEff = fCorr === null || Math.abs(fCorr) >= 1e5 ? 0 : 1000 / fCorr;
      rows.push(['Lente corretiva', num(grauEff, 3) + ' di']);
    }
    rows.push(['Potência na retina', mW(sum(hits, (h) => h.power))]);
    return rows.slice(0, 5);
  },
  model:
    'Modelo didático com comprimento axial D = 40 mm (escala 2× do olho humano de ~20 mm): 1/p + 1/p′ = V/1000 com V = V₀ + acomodação. Cristalino e lente corretiva são tratados como lentes finas ideais no ar.',
  build(k, v) {
    const { fc, fCorr } = parametrosOlho(v);
    pedestal(k, AXIS - 24, { x: 10, round: true });
    // Globo ocular translúcido aberto na frente para visualização dos raios internos
    const globoGeo = new k.T.SphereGeometry(23, 28, 18, 0, Math.PI * 2, 0.45, Math.PI - 0.9);
    globoGeo.rotateZ(Math.PI / 2);
    k.mesh(globoGeo, '#e6eef8', { at: [10, 0, AXIS], look: 'glass', opacity: 0.2, double: true });
    // Anel equatorial leve para definir o contorno do globo
    k.torus(23, 0.8, '#cbd5e1', { axis: 'y', at: [10, 0, AXIS], look: 'matte' });
    // Íris colorida e pupila aberta
    k.torus(13.2, 2.2, '#2d7bb8', { axis: 'x', at: [OLHO_X_CRIST - 2.5, 0, AXIS], look: 'matte' });
    // Cristalino
    lenteVidro(k, fc, 12, k.root, OLHO_X_CRIST);
    // Suporte e tela da retina com imagem dinâmica via screenImage
    k.box(2.2, 32, 32, '#4a1d1f', { at: [OLHO_X_RETINA + 1.3, 0, AXIS], look: 'matte', round: 0.6 });
    const RW = 96,
      RH = 96;
    const img = document.createElement('canvas');
    img.width = RW;
    img.height = RH;
    const ictx = img.getContext('2d');
    let signature = '';
    const paintRetina = (ctx, hits) => {
      ctx.save();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      if (hits.length) {
        const data = screenImage(hits, { w: RW, h: RH, width: 30, height: 30, magnify: 1 });
        ictx.putImageData(new ImageData(new Uint8ClampedArray(data), RW, RH), 0, 0);
        ctx.translate(RW, 0);
        ctx.scale(-1, 1);
        ctx.drawImage(img, 0, 0);
      } else {
        ctx.fillStyle = '#2d1518';
        ctx.fillRect(0, 0, RW, RH);
        ctx.strokeStyle = '#7f3b40';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(RW / 2 - 8, RH / 2);
        ctx.lineTo(RW / 2 + 8, RH / 2);
        ctx.moveTo(RW / 2, RH / 2 - 8);
        ctx.lineTo(RW / 2, RH / 2 + 8);
        ctx.stroke();
      }
      ctx.restore();
    };
    const retinaFace = k.panel(30, 30, (ctx) => paintRetina(ctx, []), { density: 3.2, at: [0, 0, AXIS] });
    retinaFace.geometry.rotateZ(-Math.PI / 2);
    retinaFace.position.x = OLHO_X_RETINA - 0.05;
    k.onLight((light) => {
      const hits = hitsOf(light, 'retina');
      const sig = assinaturaHits('retina', hits);
      if (sig === signature) return;
      signature = sig;
      retinaFace.redraw((ctx) => paintRetina(ctx, hits));
    });
    // Lente corretiva (óculos) à frente do olho quando ativa
    if (fCorr !== null) {
      k.torus(16.2, 1.5, aco.dark, { axis: 'x', at: [OLHO_X_CORR, 0, AXIS], look: 'metal' });
      k.cylinder(2.2, AXIS - 22, aco.post, { at: [OLHO_X_CORR, 0, (AXIS - 17) / 2 + 3], look: 'metal', sides: 16 });
      k.cylinder(11, 4, aco.dark, { at: [OLHO_X_CORR, 0, 2], look: 'metal', sides: 24 });
      lenteVidro(k, fCorr, 15, k.root, OLHO_X_CORR);
    }
  },
};

/* ---------- 6. Microscópio composto ---------- */

const MIC_OBJ = {
  4: { f: 40, cor: palette.red },
  10: { f: 20, cor: palette.yellow },
  20: { f: 12, cor: palette.green },
};
const MIC_OCU = { 5: 50, 10: 25 };

const microscopio = {
  id: 'opt-microscopio',
  name: 'Microscópio composto',
  words: ['microscópio', 'composto', 'objetiva', 'ocular', 'aumento', 'tubo', 'instrumento'],
  icon: 'M4 11h14v4H4zM2 12h2M18 10h4v6h-4zM8 15v5M14 15v5M5 20h14',
  size: 80,
  params: [
    {
      key: 'objetiva',
      label: 'Objetiva',
      options: [
        ['4', '4× (f₁ = 40 mm)'],
        ['10', '10× (f₁ = 20 mm)'],
        ['20', '20× (f₁ = 12 mm)'],
      ],
      value: '10',
    },
    {
      key: 'ocular',
      label: 'Ocular',
      options: [
        ['5', '5× (f₂ = 50 mm)'],
        ['10', '10× (f₂ = 25 mm)'],
      ],
      value: '10',
    },
    { key: 'tubo', label: 'Comprimento do tubo', unit: 'mm', min: 100, max: 200, step: 10, value: 140 },
  ],
  optics(v) {
    const f1 = (MIC_OBJ[v.objetiva] || MIC_OBJ['10']).f;
    const f2 = MIC_OCU[v.ocular] || 25;
    const L = v.tubo;
    return [
      { id: 'objetiva', type: 'lens', main: true, at: [-L / 2, 0, AXIS], normal: [1, 0, 0], f: f1, radius: 10 },
      { id: 'ocular', type: 'lens', at: [L / 2, 0, AXIS], normal: [1, 0, 0], f: f2, radius: 14 },
    ];
  },
  readings(v) {
    const f1 = (MIC_OBJ[v.objetiva] || MIC_OBJ['10']).f;
    const f2 = MIC_OCU[v.ocular] || 25;
    const L = v.tubo;
    const M = -(L / f1) * (250 / f2);
    return [
      ['Aumento total aproximado M', num(M, 3) + '×'],
      ['Objetiva f₁', num(f1) + ' mm'],
      ['Ocular f₂', num(f2) + ' mm'],
      ['Distância entre lentes L', num(L) + ' mm'],
    ];
  },
  model:
    'Aumento total aproximado M ≈ −(L/f₁)·(250 mm/f₂). Duas lentes finas coaxiais em tubo horizontal sobre bancada; aberrações ópticas são desprezadas.',
  build(k, v) {
    const obj = MIC_OBJ[v.objetiva] || MIC_OBJ['10'];
    const f2 = MIC_OCU[v.ocular] || 25;
    const L = v.tubo;
    // Base comum e dois postes
    k.box(L + 26, 36, 6, aco.dark, { at: [0, 0, 3], look: 'metal', round: 1.4 });
    for (const x of [-L * 0.3, L * 0.3]) {
      const len = AXIS - 16 - 6;
      k.cylinder(5, len, aco.post, { at: [x, 0, 6 + len / 2], look: 'metal', sides: 20 });
      k.cylinder(8, 16, aco.holder, { at: [x, 0, 14], look: 'metal', sides: 20 });
    }
    // Corpo do tubo principal (aberto nas pontas)
    const bodyLen = L - 24;
    k.cylinder(15.5, bodyLen, '#2b3547', { axis: 'x', at: [4, 0, AXIS], look: 'metal', open: true, sides: 32 });
    // Objetiva estreita na entrada (-L/2)
    k.cylinder(11.5, 16, palette.steel, {
      axis: 'x',
      top: 15.5,
      at: [-L / 2 + 8, 0, AXIS],
      look: 'metal',
      open: true,
      sides: 28,
    });
    k.torus(11.2, 1.4, obj.cor, { axis: 'x', at: [-L / 2 + 3, 0, AXIS], look: 'metal' });
    // Anel e botão lateral de foco
    k.torus(16.6, 1.6, palette.brass, { axis: 'x', at: [-L * 0.12, 0, AXIS], look: 'metal' });
    k.cylinder(5, 7, aco.knob, { axis: 'y', at: [-L * 0.12, -19, AXIS - 6], look: 'metal', sides: 20 });
    // Ocular larga na saída (+L/2)
    k.cylinder(16, 12, aco.dark, { axis: 'x', at: [L / 2 - 4, 0, AXIS], look: 'metal', open: true, sides: 28 });
    k.torus(16, 2.2, aco.dark, { axis: 'x', at: [L / 2, 0, AXIS], look: 'metal' });
    // Lentes de vidro
    lenteVidro(k, obj.f, 10, k.root, -L / 2);
    lenteVidro(k, f2, 14, k.root, L / 2);
  },
};

/* ---------- 7. Câmera / sensor com gráfico do perfil de intensidade ---------- */

const CAM_W = 60;
const CAM_H = 45;
const CAM_N = 256;

/** Calcula perfil 1D I(u) e detecta picos locais para estimar o espaçamento médio entre franjas (mm). */
function analisarPerfil(hits, ampliacao) {
  const n = CAM_N;
  const p = profile(hits, { n, width: CAM_W, magnify: ampliacao });
  let maxI = 0,
    mainIdx = -1;
  for (let i = 0; i < n; i++) {
    if (p[i] > maxI) {
      maxI = p[i];
      mainIdx = i;
    }
  }
  let cu = 0,
    ps = 0;
  for (const h of hits) {
    cu += h.local[0] * h.power;
    ps += h.power;
  }
  cu /= ps || 1;
  const toU = (i) => cu + (((i + 0.5) / n - 0.5) * CAM_W - cu) / ampliacao;
  const uMin = toU(0),
    uMax = toU(n - 1);
  if (maxI <= 1e-12) {
    return { p, maxI: 0, peaks: [], spacing: null, mainU: null, toU, uRange: [uMin, uMax] };
  }
  const thresh = maxI * 0.15;
  const raw = [];
  for (let i = 1; i < n - 1; i++) {
    if (p[i] >= thresh && p[i] >= p[i - 1] && p[i] > p[i + 1]) raw.push(i);
  }
  // Filtra picos muito próximos (< 3 amostras), mantendo o mais alto
  const peaks = [];
  for (const idx of raw) {
    if (peaks.length && idx - peaks.at(-1) < 3) {
      if (p[idx] > p[peaks.at(-1)]) peaks[peaks.length - 1] = idx;
    } else {
      peaks.push(idx);
    }
  }
  let spacing = null;
  if (peaks.length >= 2) {
    spacing = Math.abs(toU(peaks.at(-1)) - toU(peaks[0])) / (peaks.length - 1);
  }
  return { p, maxI, peaks, spacing, mainU: mainIdx >= 0 ? toU(mainIdx) : null, toU, uRange: [uMin, uMax] };
}

const camera = {
  id: 'opt-camera',
  name: 'Câmera / sensor',
  words: ['câmera', 'sensor', 'ccd', 'cmos', 'perfil', 'intensidade', 'gráfico', 'franjas', 'detector'],
  icon: 'M3 7h12v10H3zM15 10l6-3v10l-6-3zM6 14l2-3 2 2 2-4',
  size: 80,
  params: [{ key: 'ampliacao', label: 'Ampliação do perfil', unit: '×', min: 1, max: 50, step: 1, value: 10 }],
  optics: () => [
    {
      id: 'sensor',
      type: 'screen',
      main: true,
      at: [0, 0, AXIS],
      normal: [1, 0, 0],
      size: [CAM_W, CAM_H],
    },
  ],
  readings(v, light) {
    const hits = hitsOf(light, 'sensor');
    if (!hits.length) return [['Estado', 'Sem luz no sensor']];
    const P = sum(hits, (h) => h.power);
    const info = analisarPerfil(hits, v.ampliacao);
    return [
      ['Potência recebida', mW(P)],
      ['Espaçamento das franjas', info.spacing !== null ? num(info.spacing, 3) + ' mm' : '— (< 2 picos)'],
      ['Picos detectados', String(info.peaks.length)],
      ['Posição do pico principal', info.mainU !== null ? num(info.mainU, 3) + ' mm' : '—'],
    ];
  },
  model:
    'Sensor óptico de 60 × 45 mm que amostra o perfil horizontal I(u) em 256 pontos e estima o espaçamento médio entre picos adjacentes. A ampliação apenas dá zoom na janela analisada.',
  build(k, v) {
    pedestal(k, AXIS - 25, { x: 14 });
    // Corpo da câmera e janela do sensor voltada para −x
    k.box(28, 66, 50, '#222b3a', { at: [16, 0, AXIS], look: 'metal', round: 2 });
    k.box(3, 62, 47, aco.holder, { at: [1.5, 0, AXIS], look: 'metal', round: 0.8 });
    k.box(0.8, 58, 43, '#0e1726', { at: [0.1, 0, AXIS], look: 'metal', round: 0.2 });
    k.sphere(2.2, '#38ff74', { at: [24, -33.2, AXIS + 16], look: 'glow' });
    // Haste e moldura do gráfico acima da câmera
    k.cylinder(2.6, 12, palette.steel, { at: [16, 1.2, AXIS + 29], look: 'metal', sides: 16 });
    k.box(88, 2.4, 56, aco.dark, { at: [16, 1.5, AXIS + 58], look: 'metal', round: 1 });
    const half0 = CAM_W / (2 * v.ampliacao);
    const plot = k.chart(
      84,
      52,
      {
        x: [-half0, half0],
        y: [0, 1],
        xlabel: 'u (mm)',
        ylabel: 'I (rel.)',
        title: 'Perfil de intensidade I(u)',
        series: [],
        marks: [],
      },
      { at: [16, 0, AXIS + 58], density: 4 },
    );
    let signature = '';
    k.onLight((light) => {
      const hits = hitsOf(light, 'sensor');
      const sig = assinaturaHits(v.ampliacao, hits);
      if (sig === signature) return;
      signature = sig;
      if (!hits.length) {
        plot.plot({ x: [-half0, half0], y: [0, 1], title: 'Perfil I(u) · sem luz', series: [], marks: [] });
        return;
      }
      const info = analisarPerfil(hits, v.ampliacao);
      const pts = [];
      for (let i = 0; i < CAM_N; i++) {
        pts.push([info.toU(i), info.maxI > 0 ? info.p[i] / info.maxI : 0]);
      }
      const marks = [];
      if (info.mainU !== null) {
        const labelTxt = info.spacing !== null ? `Δu = ${num(info.spacing, 3)} mm` : `u = ${num(info.mainU, 3)} mm`;
        marks.push({ at: [info.mainU, 1], text: labelTxt, color: palette.red });
      }
      plot.plot({
        x: info.uRange,
        y: [0, 1.08],
        title: `Perfil I(u) · ${info.peaks.length} pico${info.peaks.length === 1 ? '' : 's'}`,
        series: [{ points: pts, color: palette.blue, fill: true, width: 3 }],
        marks,
      });
    });
  },
};

/* ---------- Cenas ---------- */

const bancada = (part) => {
  for (const x of [-200, 200]) part('opt-mesa', { x, params: { largura: 400, profundidade: 400 }, locked: true });
};

const cenaAssociacao = {
  id: 'opt-cena-associacao',
  name: 'Como lentes mudam a convergência',
  hint: 'Convergente e divergente',
  build({ part, pin, step }) {
    bancada(part);
    const laser = part('opt-laser', { x: -300, params: { raios: 9 }, name: 'Laser' });
    const l1 = part('opt-lente', { x: -100, params: { f: 100, diametro: 35 }, name: 'Lente convergente' });
    const l2 = part('opt-lente', { x: 100, params: { f: 50, diametro: 35 }, name: 'Lente ajustável' });
    const tela = part('opt-anteparo', { x: 260, name: 'Anteparo', params: { grade: true } });
    const camMontagem = { turn: -18, tilt: 38, zoom: 90 };
    const camAnteparo = { turn: -50, tilt: 55, zoom: 175, pan: [-0.22, 0.17] };
    const camLente = { turn: -35, tilt: 55, zoom: 230, pan: [-0.2, 0.15] };
    pin('Lente convergente', l1, [0, 0, 90], [-40, -60], '#4053bb', [0]);
    pin('Lente ajustável', l2, [0, 0, 90], [40, -60], '#4053bb', [0]);
    step('1. A montagem', camMontagem, [], {
      badge: 'f₁ = 100 mm · f₂ = 50 mm',
      note: 'A primeira lente focaliza o feixe entre as peças; a segunda recebe os raios depois desse cruzamento.',
    });
    step('2. Antes: anteparo', camAnteparo, [[l2, { f: 50 }]], {
      badge: 'f₂ = 50 mm',
      focus: [l2, tela],
      note: 'A segunda lente cruza os raios 100 mm depois dela, antes da tela; no anteparo eles chegam ainda próximos.',
    });
    step('3. Ação: trocar a segunda lente', camLente, [[l2, { f: -50 }]], {
      badge: 'f₂: +50 → −50 mm',
      focus: [l2],
      note: 'A primeira lente fica igual. Só a distância focal da segunda muda: agora ela é divergente.',
    });
    step('4. Depois: anteparo', camAnteparo, [[l2, { f: -50 }]], {
      badge: 'f₂ = −50 mm · feixe divergente',
      focus: [l2, tela],
      note: 'Na mesma tela, os pontos ficam muito mais afastados: o feixe diverge e não há foco depois da segunda lente.',
    });
  },
};

const cenaOlho = {
  id: 'opt-cena-olho',
  name: 'Como corrigir a miopia',
  hint: 'Lente divergente antes do olho',
  build({ part, pin, step }) {
    bancada(part);
    const laser = part('opt-laser', { x: -260, params: { raios: 9, lambda: '532' }, name: 'Feixe paralelo' });
    const eye = part('opt-olho', { x: 80, params: { condicao: 'normal' }, name: 'Olho humano' });
    const camMontagem = { turn: -24, tilt: 48, zoom: 100 };
    // Vista de cima: o leque de raios é horizontal, e a retina aparece de perfil.
    const camOlho = { turn: 0, tilt: 22, zoom: 280, pan: [-0.33, -0.02] };
    pin('Retina', eye, [30, 14, 60], [70, 40], '#4053bb', [1, 2, 3]);
    pin('Raios se cruzam antes', eye, [25.1, 0, 60], [-40, -85], '#b42318', [2]);
    step('1. A montagem', camMontagem, [], {
      badge: 'Foco na retina',
      note: 'O feixe paralelo entra no olho; o cristalino deve formar a imagem sobre a retina.',
    });
    step('2. Antes: olho normal', camOlho, [[eye, { condicao: 'normal', correcao: 'nenhuma' }]], {
      badge: 'Foco na retina',
      focus: [laser, eye],
      note: 'No olho normal, observe onde os raios se encontram: o foco cai sobre a retina.',
    });
    step('3. Ação: simular miopia', camOlho, [[eye, { condicao: 'miopia', correcao: 'nenhuma' }]], {
      badge: 'Foco 4,91 mm antes',
      focus: [laser, eye],
      note: 'A retina não mudou de posição; na miopia, os raios se cruzam 4,91 mm antes dela.',
    });
    step('4. Depois: correção', camOlho, [[eye, { condicao: 'miopia', correcao: 'ideal' }]], {
      badge: '−3,68 di · foco na retina',
      focus: [laser, eye],
      note: 'A lente divergente reduz a convergência antes do olho; agora os raios se encontram sobre a retina.',
    });
  },
};

export default {
  groups: [
    {
      name: 'Instrumentos',
      parts: [prismaReto, cubeta, expansor, lupa, olho, microscopio, camera],
    },
  ],
  scenes: [cenaAssociacao, cenaOlho],
};
