import { num, palette } from '../kit.js';

/*
 * Óptica avançada: espectroscopia, fibra óptica, birrefringência e fotodetecção.
 * Contrato em ../../optics/CONTRATO.md.
 *
 * Convenções (kit, 1 unidade = 1 mm no tamanho 80):
 * - Centro óptico em z = 60 (AXIS), base em z = 0. A luz sai das fontes em +x.
 * - `giro` (graus, horário visto de cima, como `turn`) gira a cabeça da peça em torno de z.
 */

const AXIS = 60;
const D2R = Math.PI / 180;
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const sum = (list, f) => list.reduce((s, x) => s + f(x), 0);
const hitsOf = (light, id) => light?.hits?.[id] || [];
const aco = { dark: '#232b39', post: '#4b5668', holder: '#2f394b', knob: '#8a97ab' };
const mW = (x) => (x < 5e-4 ? '0 mW' : num(x, 3) + ' mW');

/* ---------- Desenho comum ---------- */

/** Base magnética, poste e suporte de poste. `top` é a altura do alto do poste. */
function pedestal(k, top, { x = 0, round = false, to = k.root } = {}) {
  if (round) k.cylinder(22, 6, aco.dark, { at: [x, 0, 3], look: 'metal', to });
  else k.box(44, 32, 6, aco.dark, { at: [x, 0, 3], look: 'metal', to, round: 1.4 });
  const len = top - 6;
  if (len < 1) return;
  k.cylinder(5.5, len, aco.post, { at: [x, 0, 6 + len / 2], look: 'metal', to });
  const hold = Math.min(20, len);
  k.cylinder(8.5, hold, aco.holder, { at: [x, 0, 6 + hold / 2], look: 'metal', to });
  k.cylinder(2, 8, palette.steel, { axis: 'y', at: [x, -11, 6 + hold * 0.6], look: 'metal', to });
  k.cylinder(4, 4, aco.knob, { axis: 'y', at: [x, -16, 6 + hold * 0.6], look: 'metal', to });
}

/** Textura transparente no plano xy. draw(ctx) usa mm com origem no centro; y para baixo no canvas. */
function decalXY(k, w, h, draw, { at, to = k.root } = {}) {
  const d = 6,
    canvas = document.createElement('canvas');
  canvas.width = Math.ceil(w * d);
  canvas.height = Math.ceil(h * d);
  const ctx = canvas.getContext('2d');
  ctx.scale(d, d);
  ctx.translate(w / 2, h / 2);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineCap = 'round';
  draw(ctx);
  const map = new k.T.CanvasTexture(canvas);
  map.colorSpace = k.T.SRGBColorSpace;
  map.anisotropy = 4;
  const node = new k.T.Mesh(
    new k.T.PlaneGeometry(w, h),
    new k.T.MeshBasicMaterial({
      map,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetUnits: -4,
    }),
  );
  node.position.set(...at);
  to.add(node);
  return node;
}

/** Textura transparente numa face voltada para −x. */
function decalX(k, w, h, draw, { at, to = k.root, density = 6 } = {}) {
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(w * density);
  canvas.height = Math.round(h * density);
  const ctx = canvas.getContext('2d');
  ctx.scale(density, density);
  ctx.translate(w / 2, h / 2);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineCap = 'round';
  draw(ctx);
  const map = new k.T.CanvasTexture(canvas);
  map.colorSpace = k.T.SRGBColorSpace;
  map.anisotropy = 4;
  const geometry = new k.T.PlaneGeometry(w, h).rotateX(Math.PI / 2).rotateZ(-Math.PI / 2);
  const node = new k.T.Mesh(
    geometry,
    new k.T.MeshBasicMaterial({ map, transparent: true, depthWrite: false, side: k.T.DoubleSide }),
  );
  node.position.set(...at);
  to.add(node);
  return node;
}

/** Gira pontos [x, y] em torno da origem: g graus no sentido horário visto de cima. */
function girar(points, g) {
  const c = Math.cos(g * D2R),
    s = Math.sin(g * D2R);
  return points.map(([x, y]) => [x * c + y * s, -x * s + y * c]);
}

/* ---------- 1. Lâmpada espectral de descarga ---------- */

const GASES = {
  sodio: {
    simbolo: 'Na',
    nome: 'Sódio (Na)',
    wavelength: [589.0, 589.6],
    weights: [0.65, 0.35],
    cor: '#ffba1a',
    linhas: '589,0 · 589,6 nm',
  },
  mercurio: {
    simbolo: 'Hg',
    nome: 'Mercúrio (Hg)',
    wavelength: [404.7, 435.8, 546.1, 577.0, 579.1],
    weights: [0.2, 0.25, 0.3, 0.13, 0.12],
    cor: '#4de4cc',
    linhas: '405 · 436 · 546 · 577 · 579 nm',
  },
  hidrogenio: {
    simbolo: 'H',
    nome: 'Hidrogênio (H)',
    wavelength: [410.2, 434.0, 486.1, 656.3],
    weights: [0.1, 0.18, 0.32, 0.4],
    cor: '#e845a2',
    linhas: '410 · 434 · 486 · 656 nm',
  },
  neonio: {
    simbolo: 'Ne',
    nome: 'Neônio (Ne)',
    wavelength: [585.2, 609.6, 614.3, 640.2, 650.7, 703.2],
    weights: [0.15, 0.15, 0.18, 0.24, 0.16, 0.12],
    cor: '#ff4824',
    linhas: '585 · 610 · 614 · 640 · 651 · 703 nm',
  },
};

const lampada = {
  id: 'opt-lampada',
  name: 'Lâmpada espectral',
  words: ['lâmpada', 'espectral', 'descarga', 'gás', 'sódio', 'mercúrio', 'hidrogênio', 'neônio', 'balmer', 'emissão'],
  icon: 'M9 3h6v13H9zM12 16v5M8 21h8M15 10h6M17 7l3-1M17 13l3 1',
  size: 80,
  params: [
    {
      key: 'gas',
      label: 'Gás do tubo',
      options: [
        ['sodio', 'Sódio (Na · 589,0 / 589,6 nm)'],
        ['mercurio', 'Mercúrio (Hg · 405–579 nm)'],
        ['hidrogenio', 'Hidrogênio (H · Balmer 410–656 nm)'],
        ['neonio', 'Neônio (Ne · 585–703 nm)'],
      ],
      value: 'hidrogenio',
    },
    { key: 'ligado', label: 'Ligada', value: true },
    { key: 'potencia', label: 'Potência', unit: 'mW', min: 1, max: 20, step: 1, value: 8 },
  ],
  optics(v) {
    const g = GASES[v.gas] || GASES.hidrogenio;
    return [
      {
        id: 'lampada',
        type: 'source',
        main: true,
        at: [38, 0, AXIS],
        normal: [1, 0, 0],
        wavelength: g.wavelength,
        weights: g.weights,
        power: v.potencia,
        on: v.ligado,
        beam: 1.0,
        rays: 1,
        coherent: false,
      },
    ];
  },
  readings(v) {
    const g = GASES[v.gas] || GASES.hidrogenio;
    return [
      ['Gás', g.nome],
      ['Número de linhas', String(g.wavelength.length)],
      ['Linhas principais', g.linhas],
      ['Potência total', v.ligado ? num(v.potencia) + ' mW' : '0 mW (desligada)'],
    ];
  },
  model:
    'Emissão atômica discreta: cada transição eletrônica produz um comprimento de onda característico (série de Balmer no H: 1/λ = R(1/4 − 1/n²)). A largura Doppler das linhas é desprezada.',
  build(k, v) {
    const g = GASES[v.gas] || GASES.hidrogenio;
    const cor = v.ligado ? g.cor : '#3a4658';
    const look = v.ligado ? 'glow' : 'matte';
    // Base e fonte metálica vertical
    k.box(78, 48, 8, aco.dark, { at: [-2, 0, 4], look: 'metal', round: 1.4 });
    k.box(40, 42, 98, '#2b3445', { at: [-18, 0, 57], look: 'metal', round: 2.2 });
    // Chaminé/alojamento frontal com janela lateral e fenda de saída em +x
    k.box(32, 34, 6, aco.holder, { at: [18, 0, 11], look: 'metal', round: 1 });
    k.box(32, 34, 6, aco.holder, { at: [18, 0, 102], look: 'metal', round: 1 });
    k.box(4, 34, 86, aco.dark, { at: [34, 0, 56.5], look: 'metal', round: 0.6 });
    // Fenda vertical de saída voltada para +x
    k.box(2.2, 4.5, 28, cor, { at: [36.2, 0, AXIS], look });
    // Tubo de descarga de vidro com núcleo luminoso
    k.cylinder(4.5, 80, palette.glass, { at: [18, 0, 56.5], look: 'glass', opacity: 0.38 });
    k.cylinder(2.4, 72, cor, { at: [18, 0, 56.5], look });
    k.cylinder(5.5, 8, palette.brass, { at: [18, 0, 18], look: 'metal' });
    k.cylinder(5.5, 8, palette.brass, { at: [18, 0, 95], look: 'metal' });
    // LED indicador e placa do gás
    k.sphere(2.2, v.ligado ? '#38ff74' : '#1a3322', { at: [-30, -21.2, 96], look: v.ligado ? 'glow' : 'matte' });
    k.panel(
      28,
      14,
      (ctx, w, h) => {
        ctx.fillStyle = '#111827';
        ctx.fillRect(0, 0, w, h);
        ctx.fillStyle = v.ligado ? g.cor : '#94a3b8';
        ctx.font = `800 ${h * 0.48}px system-ui, sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(g.simbolo, w * 0.25, h * 0.5);
        ctx.fillStyle = '#e2e8f0';
        ctx.textAlign = 'left';
        ctx.font = `600 ${h * 0.26}px system-ui, sans-serif`;
        ctx.fillText('DESCARGA', w * 0.45, h * 0.34);
        ctx.fillText(`${v.potencia} mW`, w * 0.45, h * 0.72);
      },
      { at: [-18, -21.2, 62], background: '#111827', density: 8 },
    );
  },
};

/* ---------- 2. Espectroscópio de rede com escala angular ---------- */

function uniqueWavelengths(hits) {
  const seen = [];
  for (const h of hits) {
    if (!seen.some((w) => Math.abs(w - h.wavelength) < 0.25)) seen.push(h.wavelength);
  }
  return seen.sort((a, b) => a - b);
}

const espectroscopio = {
  id: 'opt-espectroscopio',
  name: 'Espectroscópio',
  words: ['espectroscópio', 'espectrômetro', 'rede', 'difração', 'escala', 'angular', 'goniômetro', 'espectro'],
  icon: 'M12 4v16M4 17a8 8 0 0 1 16 0M2 12h10M12 12l7-4M12 12l7 4',
  size: 80,
  params: [{ key: 'linhas', label: 'Linhas por milímetro', unit: 'mm⁻¹', min: 100, max: 1200, step: 50, value: 600 }],
  optics(v) {
    return [
      {
        id: 'rede',
        type: 'grating',
        main: true,
        at: [0, 0, AXIS],
        normal: [1, 0, 0],
        radius: 18,
        lines: v.linhas,
        orders: 2,
      },
    ];
  },
  readings(v, light) {
    const hits = hitsOf(light, 'rede');
    const lambdas = hits.length ? uniqueWavelengths(hits) : [486.1, 656.3];
    const d = 1000 / v.linhas; // µm
    const rows = [['Passo da rede d', num(d, 3) + ' µm']];
    for (const lam of lambdas.slice(0, 4)) {
      const s = lam * v.linhas * 1e-6;
      const ang = s < 1 ? num(Math.asin(s) / D2R, 3) + '°' : '— (sem 1ª ordem)';
      rows.push([`θ₁ (${num(lam, 4)} nm${hits.length ? '' : ' · padrão'})`, ang]);
    }
    return rows;
  },
  model:
    'd sen θₘ = mλ, com d = 1/(linhas por mm). A escala semicircular graduada mostra os ângulos de difração de 1ª ordem; aberrações da colimação são desprezadas.',
  build(k, v) {
    pedestal(k, 32, { round: true });
    // Mesa semicircular graduada voltada para +x (de −60° a +60° no arco de saída)
    const R = 48;
    const semi = [[0, -R]];
    for (let a = -90; a <= 90; a += 6) semi.push([R * Math.cos(a * D2R), R * Math.sin(a * D2R)]);
    semi.push([0, R]);
    k.prism(semi, 6, aco.holder, { at: [0, 0, 35], look: 'metal' });
    k.cylinder(16, 8, aco.dark, { at: [0, 0, 36], look: 'metal' });
    decalXY(
      k,
      2 * R,
      2 * R,
      (ctx) => {
        ctx.strokeStyle = '#eef2f7';
        ctx.fillStyle = '#eef2f7';
        for (let a = -60; a <= 60; a += 5) {
          const big = a % 10 === 0,
            c = Math.cos(a * D2R),
            s = -Math.sin(a * D2R);
          const r1 = R - 1.5,
            r2 = R - (big ? 5.5 : 3.2);
          ctx.lineWidth = big ? 0.5 : 0.25;
          ctx.beginPath();
          ctx.moveTo(c * r1, s * r1);
          ctx.lineTo(c * r2, s * r2);
          ctx.stroke();
          if (a % 30 === 0) {
            ctx.font = '700 4.2px system-ui, sans-serif';
            const label = a > 0 ? `+${a}°` : `${a}°`;
            ctx.fillText(label, c * (R - 10.5), s * (R - 10.5));
          }
        }
        ctx.strokeStyle = palette.orange;
        ctx.lineWidth = 0.55;
        ctx.beginPath();
        ctx.moveTo(12, 0);
        ctx.lineTo(R - 1.5, 0);
        ctx.stroke();
      },
      { at: [0, 0, 38.2] },
    );
    // Suporte central e rede de difração
    k.box(4, 42, 4, aco.dark, { at: [0, 0, AXIS - 20], look: 'metal', round: 0.6 });
    k.box(4, 42, 4, aco.dark, { at: [0, 0, AXIS + 20], look: 'metal', round: 0.6 });
    k.box(4, 4, 36, aco.dark, { at: [0, -19, AXIS], look: 'metal', round: 0.6 });
    k.box(4, 4, 36, aco.dark, { at: [0, 19, AXIS], look: 'metal', round: 0.6 });
    k.box(1.2, 34, 36, palette.glass, { at: [0, 0, AXIS], look: 'glass', opacity: 0.36 });
    decalX(
      k,
      34,
      34,
      (ctx) => {
        const grad = ctx.createLinearGradient(-16, 0, 16, 0);
        ['#7f3fbf', '#3659d6', '#1d9a68', '#f0b429', '#e0433f'].forEach((c, i) => grad.addColorStop(i / 4, c));
        ctx.globalAlpha = 0.25;
        ctx.fillStyle = grad;
        ctx.fillRect(-16, -16, 32, 32);
        ctx.globalAlpha = 0.55;
        ctx.strokeStyle = '#0f172a';
        ctx.lineWidth = 0.2;
        const n = clamp(Math.round(v.linhas / 30), 6, 36);
        for (let i = 0; i < n; i++) {
          const x = -16 + (32 * (i + 0.5)) / n;
          ctx.beginPath();
          ctx.moveTo(x, -16);
          ctx.lineTo(x, 16);
          ctx.stroke();
        }
      },
      { at: [-0.8, 0, AXIS] },
    );
    // Tubo colimador aberto no lado −x (deixa o feixe atravessar livremente)
    k.cylinder(9, 24, aco.dark, { axis: 'x', at: [-26, 0, AXIS], look: 'metal', open: true });
    k.cylinder(2.5, 22, aco.post, { at: [-26, 0, 40], look: 'metal' });
    // Braço de luneta/observação apoiado sobre o setor graduado (fora do eixo central)
    const arm = k.group([0, 0, 0]);
    arm.rotation.z = 26 * D2R;
    k.box(38, 6, 3, palette.steel, { at: [25, 0, 39.8], look: 'metal', to: arm, round: 0.6 });
    k.cylinder(2.4, 16, aco.post, { at: [38, 0, 48], look: 'metal', to: arm });
    k.cylinder(5.5, 22, '#2b3445', { axis: 'x', at: [38, 0, AXIS], look: 'metal', to: arm });
    k.cylinder(6.5, 5, palette.brass, { axis: 'x', at: [50, 0, AXIS], look: 'metal', to: arm });
  },
};

/* ---------- 3. Fibra óptica ---------- */

const FIBER_PATH = [
  [-55, 0, AXIS],
  [-36, 12, AXIS],
  [-16, 24, AXIS],
  [0, 3, AXIS],
  [16, -18, AXIS],
  [36, -10, AXIS],
  [55, 0, AXIS],
];

const fibra = {
  id: 'opt-fibra',
  name: 'Fibra óptica',
  words: ['fibra', 'óptica', 'abertura numérica', 'na', 'atenuação', 'cabo', 'reflexão total', 'guia'],
  icon: 'M2 12h4c3 0 3-6 6-6s3 12 6 12h4M2 9v6M22 9v6',
  size: 80,
  params: [
    { key: 'na', label: 'Abertura numérica (NA)', min: 0.15, max: 0.65, step: 0.01, value: 0.35 },
    { key: 'comprimento', label: 'Comprimento da fibra', unit: 'm', min: 10, max: 5000, step: 10, value: 500 },
    { key: 'atenuacao', label: 'Atenuação α', unit: 'dB/km', min: 0.2, max: 20, step: 0.2, value: 2.0 },
    { key: 'giro', label: 'Giro da face de entrada', unit: '°', min: -45, max: 45, step: 1, value: 0 },
  ],
  optics(v) {
    const g = v.giro * D2R;
    return [
      {
        id: 'fibra',
        type: 'fiber',
        main: true,
        at: [-55, 0, AXIS],
        normal: [Math.cos(g), -Math.sin(g), 0],
        radius: 10,
        na: v.na,
        length: v.comprimento,
        attenuation: v.atenuacao,
        outAt: [55, 0, AXIS],
        outNormal: [1, 0, 0],
        path: FIBER_PATH,
        coneRays: 5,
      },
    ];
  },
  readings(v, light) {
    const thetaMax = Math.asin(clamp(v.na, 0, 1)) / D2R;
    const perdaDb = v.atenuacao * (v.comprimento / 1000);
    const trans = Math.pow(10, -perdaDb / 10);
    const hits = hitsOf(light, 'fibra');
    let estado = 'Sem luz incidente';
    if (hits.length) {
      const ang = hits[0].angle ?? Math.abs(v.giro);
      estado =
        ang <= thetaMax + 1e-6
          ? `Aceito (${num(ang, 3)}° ≤ ${num(thetaMax, 3)}°)`
          : `Rejeitado (${num(ang, 3)}° > ${num(thetaMax, 3)}°)`;
    }
    return [
      ['Abertura numérica NA', num(v.na, 3)],
      ['Ângulo máximo θ_máx = arcsen(NA)', num(thetaMax, 3) + '°'],
      ['Transmissão 10^(−αL/10)', num(trans * 100, 3) + ' %'],
      ['Perda total α·L', num(perdaDb, 3) + ' dB'],
      ['Feixe incidente', estado],
    ];
  },
  model:
    'NA = sen θ_máx = √(n_núcleo² − n_casca²) e P_saída = P_entrada · 10^(−αL/10). Dispersão modal e perdas por curvatura são desprezadas; o comprimento físico é maior que o cabo desenhado.',
  build(k, v) {
    pedestal(k, AXIS - 10, { x: -55, round: true });
    pedestal(k, AXIS - 10, { x: 55, round: true });
    // Conector SMA/FC de entrada (gira com v.giro)
    const inHead = k.group([-55, 0, AXIS]);
    inHead.rotation.z = -v.giro * D2R;
    k.cylinder(8.5, 6, aco.holder, { axis: 'x', at: [0, 0, 0], look: 'metal', to: inHead });
    k.cylinder(6, 12, palette.brass, { axis: 'x', at: [7, 0, 0], look: 'metal', to: inHead });
    k.cylinder(3.2, 4, palette.steel, { axis: 'x', at: [-3.5, 0, 0], look: 'metal', to: inHead });
    k.cylinder(2.2, 0.8, palette.teal, { axis: 'x', at: [-5.6, 0, 0], look: 'glow', to: inHead });
    // Conector SMA/FC de saída
    const outHead = k.group([55, 0, AXIS]);
    k.cylinder(8.5, 6, aco.holder, { axis: 'x', at: [0, 0, 0], look: 'metal', to: outHead });
    k.cylinder(6, 12, palette.brass, { axis: 'x', at: [-7, 0, 0], look: 'metal', to: outHead });
    k.cylinder(3.2, 4, palette.steel, { axis: 'x', at: [3.5, 0, 0], look: 'metal', to: outHead });
    k.cylinder(2.2, 0.8, palette.teal, { axis: 'x', at: [5.6, 0, 0], look: 'glow', to: outHead });
    // Cabo em S: casca translúcida + núcleo interno colorido
    k.tube(FIBER_PATH, 3.6, palette.glass, { look: 'glass', opacity: 0.42, smooth: true, sides: 14 });
    k.tube(FIBER_PATH, 1.3, palette.teal, { look: 'glow', smooth: true, sides: 10 });
  },
};

/* ---------- 4. Cristal de calcita birrefringente ---------- */

const calcita = {
  id: 'opt-calcita',
  name: 'Cristal de calcita',
  words: ['calcita', 'birrefringência', 'birrefringente', 'cristal', 'ordinário', 'extraordinário', 'uniaxial'],
  icon: 'M6 5h12l2 14H4zM2 12h5M17 10h5M17 14h5',
  size: 80,
  params: [
    { key: 'espessura', label: 'Espessura', unit: 'mm', min: 20, max: 60, step: 2, value: 40 },
    { key: 'eixo', label: 'Orientação do eixo óptico', unit: '°', min: 0, max: 180, step: 5, value: 0 },
    { key: 'giro', label: 'Giro do cristal', unit: '°', min: -60, max: 60, step: 1, value: 0 },
  ],
  optics(v) {
    const L = v.espessura;
    const e = v.eixo * D2R;
    const ax0 = Math.SQRT1_2;
    const ay0 = Math.SQRT1_2 * Math.cos(e);
    const az0 = Math.SQRT1_2 * Math.sin(e);
    const [[ax, ay]] = girar([[ax0, ay0]], v.giro);
    return [
      {
        id: 'calcita',
        type: 'solid',
        main: true,
        polygon: girar(
          [
            [-L / 2, -22],
            [L / 2, -22],
            [L / 2, 22],
            [-L / 2, 22],
          ],
          v.giro,
        ),
        z: [AXIS - 22, AXIS + 22],
        n: 'calcita_o',
        birefringent: { no: 'calcita_o', ne: 'calcita_e', axis: [ax, ay, az0] },
      },
    ];
  },
  readings(v) {
    const sep = v.espessura * Math.tan(6.2 * D2R);
    return [
      ['Índices (589 nm)', 'nₒ = 1,658 · nₑ = 1,486'],
      ['Birrefringência Δn = nₑ − nₒ', '−0,172'],
      ['Separação lateral estimada', num(sep, 3) + ' mm'],
      ['Eixo óptico', num(v.eixo) + '°'],
    ];
  },
  model:
    'Cristal uniaxial negativo (CaCO₃): divide o feixe em raio ordinário (nₒ = 1,658) e extraordinário (nₑ = 1,486) com polarizações ortogonais; faces paralelas mantêm os raios de saída paralelos.',
  build(k, v) {
    const L = v.espessura;
    const head = k.group([0, 0, 0]);
    head.rotation.z = -v.giro * D2R;
    pedestal(k, AXIS - 26, { round: true });
    k.cylinder(Math.max(24, L * 0.55), 5, aco.holder, { at: [0, 0, AXIS - 24.5], look: 'metal', to: head });
    // Bloco cristalino claro e translúcido
    k.box(L, 44, 44, '#e6f6ff', { at: [0, 0, AXIS], look: 'glass', opacity: 0.34, round: 0.6, to: head });
    // Seta interna sutil indicando o eixo óptico
    const e = v.eixo * D2R;
    const s = Math.min(L * 0.38, 16);
    const dx = s * Math.SQRT1_2;
    const dy = s * Math.SQRT1_2 * Math.cos(e);
    const dz = s * Math.SQRT1_2 * Math.sin(e);
    k.arrow([-dx, -dy, AXIS - dz], [dx, dy, AXIS + dz], palette.orange, { r: 0.75, to: head, look: 'glow' });
  },
};

/* ---------- 5. Fotodiodo de silício com visor de corrente ---------- */

const SI_CURVE = [
  [400, 0.18],
  [532, 0.34],
  [633, 0.44],
  [750, 0.53],
];

/** Responsividade típica do silício R(λ) em A/W por interpolação linear por trechos. */
function responsividadeSi(nm) {
  if (nm <= SI_CURVE[0][0]) return SI_CURVE[0][1];
  for (let i = 0; i < SI_CURVE.length - 1; i++) {
    const [x0, y0] = SI_CURVE[i];
    const [x1, y1] = SI_CURVE[i + 1];
    if (nm <= x1) return y0 + ((y1 - y0) * (nm - x0)) / (x1 - x0);
  }
  return SI_CURVE[SI_CURVE.length - 1][1];
}

function fmtCorrente(mA) {
  if (mA < 1e-4) return '0 µA';
  if (mA < 1) return num(mA * 1000, 3) + ' µA';
  return num(mA, 3) + ' mA';
}

function fmtTensao(V) {
  if (V < 1e-4) return '0 mV';
  if (V < 1) return num(V * 1000, 3) + ' mV';
  return num(V, 3) + ' V';
}

const fotodiodo = {
  id: 'opt-fotodiodo',
  name: 'Fotodiodo de silício',
  words: ['fotodiodo', 'silício', 'corrente', 'detector', 'sensor', 'responsividade', 'tensão', 'amperímetro'],
  icon: 'M3 12h5M8 7v10l7-5zM15 7v10M15 12h6M9 3l2 3M13 3l2 3',
  size: 80,
  params: [{ key: 'carga', label: 'Resistor de carga', unit: 'kΩ', min: 0.1, max: 10, step: 0.1, value: 1 }],
  optics() {
    return [{ id: 'fotodiodo', type: 'meter', main: true, at: [0, 0, AXIS], normal: [1, 0, 0], radius: 10 }];
  },
  readings(v, light) {
    const hits = hitsOf(light, 'fotodiodo');
    if (!hits.length) {
      return [
        ['Estado', 'Sem luz'],
        ['Resistor de carga', num(v.carga, 3) + ' kΩ'],
        ['Responsividade Si (633 nm)', '0,44 A/W'],
      ];
    }
    const P = sum(hits, (h) => h.power);
    const I = sum(hits, (h) => h.power * responsividadeSi(h.wavelength)); // mA
    const V = I * v.carga; // mA · kΩ = V
    const R = P > 0 ? I / P : responsividadeSi(633);
    return [
      ['Corrente I = Σ P·R(λ)', fmtCorrente(I)],
      ['Tensão na carga V = I·R', fmtTensao(V)],
      ['Responsividade R(λ)', num(R, 3) + ' A/W'],
      ['Potência recebida', mW(P)],
    ];
  },
  model:
    'I = R(λ)·P e V = I·R_carga, com curva típica de fotodiodo de silício (eficiência quântica ~80% no vermelho). Corrente de escuro e saturação são desprezadas.',
  build(k) {
    // Base compartilhada entre o poste do fotodiodo e o módulo medidor
    k.box(74, 48, 6, aco.dark, { at: [28, 0, 3], look: 'metal', round: 1.4 });
    k.cylinder(4.5, AXIS - 14, aco.post, { at: [6, 0, 6 + (AXIS - 14) / 2], look: 'metal' });
    k.cylinder(7.5, 16, aco.holder, { at: [6, 0, 14], look: 'metal' });
    // Cápsula metálica TO-5 com janela de vidro e chip de silício
    k.cylinder(9.5, 9, palette.steel, { axis: 'x', at: [4.5, 0, AXIS], look: 'metal' });
    k.cylinder(11.5, 2.2, palette.steel, { axis: 'x', at: [8.5, 0, AXIS], look: 'metal' });
    k.cylinder(7.6, 1.2, '#13203a', { axis: 'x', at: [0.3, 0, AXIS], look: 'matte' });
    k.cylinder(8.2, 0.8, palette.glass, { axis: 'x', at: [-0.4, 0, AXIS], look: 'glass', opacity: 0.45 });
    k.torus(8.6, 1.1, aco.knob, { axis: 'x', at: [-0.6, 0, AXIS], look: 'metal' });
    // Cabo coaxial ligando a cápsula ao visor digital
    k.tube(
      [
        [9.5, 0, AXIS],
        [22, 0, AXIS + 1],
        [32, 0, AXIS - 10],
        [36, 0, 36],
      ],
      1.2,
      palette.black,
      { smooth: true },
    );
    // Módulo com visor digital de corrente
    k.box(34, 42, 32, '#2b3445', { at: [46, 0, 22], look: 'metal', round: 2 });
    const screen = k.panel(
      30,
      14,
      (ctx, w, h) => {
        ctx.fillStyle = '#0a1924';
        ctx.fillRect(0, 0, w, h);
      },
      { density: 10, at: [46, -21.2, 24], background: '#0a1924' },
    );
    let last;
    const show = (text) => {
      if (text === last) return;
      last = text;
      screen.redraw((ctx, w, h) => {
        ctx.fillStyle = '#0a1924';
        ctx.fillRect(0, 0, w, h);
        ctx.fillStyle = '#6ce5ff';
        ctx.font = `700 ${h * 0.46}px ui-monospace, monospace`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(text, w / 2, h / 2 + h * 0.04);
      });
    };
    show('0 µA');
    k.onLight((light) => {
      const hits = hitsOf(light, 'fotodiodo');
      const I = sum(hits, (h) => h.power * responsividadeSi(h.wavelength));
      show(fmtCorrente(I));
    });
    k.cylinder(2, 1.8, palette.teal, { axis: 'y', at: [57, -21.4, 13], look: 'glow' });
  },
};

const COR_DESTAQUE = {
  laranja: palette.orange,
  azul: palette.blue,
  verde: palette.green,
  vermelho: palette.red,
};

const destaque = {
  id: 'opt-destaque',
  name: 'Anel de destaque',
  words: ['destaque', 'foco', 'anel', 'marcador', 'aula', 'indicação', 'realce'],
  icon: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 7v2M12 15v2M7 12h2M15 12h2',
  size: 80,
  params: [
    { key: 'ativo', label: 'Visível nesta etapa', value: true },
    { key: 'raio', label: 'Raio do anel', unit: 'mm', min: 15, max: 90, step: 1, value: 42 },
    {
      key: 'cor',
      label: 'Cor',
      options: [
        ['laranja', 'Laranja'],
        ['azul', 'Azul'],
        ['verde', 'Verde'],
        ['vermelho', 'Vermelho'],
      ],
      value: 'laranja',
    },
  ],
  readings: (v) => [
    ['Estado', v.ativo ? 'Ativo' : 'Oculto'],
    ['Raio', num(v.raio, 3) + ' mm'],
  ],
  model:
    'Elemento didático visual para destacar uma região da bancada durante uma etapa da aula; não interfere na luz.',
  build(k, v) {
    const cor = COR_DESTAQUE[v.cor] || palette.orange;
    const r = v.raio;
    if (!v.ativo) {
      k.torus(r, 1.2, cor, { at: [0, 0, 1.2], look: 'glass', opacity: 0.005 });
      return;
    }
    // Apenas um círculo fino e discreto no plano da mesa (sem aura nem marcas laterais).
    k.torus(r, 1.2, cor, { at: [0, 0, 1.2], look: 'glow', opacity: 0.75 });
  },
};

/* ---------- Cenas prontas ---------- */

const bancada = (part) => {
  for (const x of [-200, 200]) part('opt-mesa', { x, params: { largura: 400, profundidade: 400 }, locked: true });
};
const polar = (cx, cy, dist, ang) => [cx + dist * Math.cos(ang * D2R), cy + dist * Math.sin(ang * D2R)];

const cenaBrewster = {
  id: 'opt-cena-brewster',
  name: 'Reflexão de Brewster',
  hint: 'Reflexão mínima no vidro',
  build({ part, step }) {
    bancada(part);
    part('opt-laser', {
      x: -260,
      name: 'Laser polarizado (p)',
      params: { ligado: true, lambda: '594', potencia: 10, raios: 1, polarizado: true, angulo: 90 },
    });
    const b = part('opt-bloco', {
      x: 0,
      name: 'Placa de vidro',
      params: { forma: 'placa', material: 'vidro', giro: 40 },
    });
    const detectors = [];
    for (const theta of [40, 56.6, 70]) {
      const alfa = 180 - 2 * theta;
      const [x, y] = polar(0, 0, 180, alfa);
      detectors.push(
        part('opt-medidor', { x, y, turn: -alfa, name: `Refletido ${num(theta, 3)}°`, params: { ref: 10 } }),
      );
    }
    part('opt-anteparo', { x: 220, name: 'Feixe transmitido', params: { ampliacao: 1, grade: false } });
    const overview = { turn: -20, tilt: 58, zoom: 125 };
    const cam = { turn: -20, tilt: 48, zoom: 215, pan: [-0.08, 0.2] };
    const camPlaca = { turn: -20, tilt: 54, zoom: 220, pan: [-0.02, 0.12] };
    step('1. Montagem: placa e sensores', overview, [[b, { giro: 40 }]], {
      badge: 'p · 594 nm',
      note: 'A placa divide a luz entre reflexão e transmissão; os três medidores acompanham a reflexão p.',
    });
    step('2. Antes: detector a 40°', cam, [[b, { giro: 40 }]], {
      badge: '40° · 0,142 mW',
      focus: [b, detectors[0]],
      note: 'Olhe o visor do detector Refletido 40°: ele recebe 0,142 mW.',
    });
    step('3. Ação: girar a placa até Brewster', camPlaca, [[b, { giro: 56.6 }]], {
      badge: 'θB ≈ 56,6°',
      focus: [b],
      note: 'Giramos a placa para o ângulo de Brewster; agora confira o detector correspondente na próxima etapa.',
    });
    step('4. Depois: detector em Brewster', cam, [[b, { giro: 56.6 }]], {
      badge: '56,6° · sem luz',
      focus: [b, detectors[1]],
      note: 'No visor Refletido 56,6°, a reflexão p fica abaixo da leitura detectável.',
    });
    step('5. Reflexão a 70°', cam, [[b, { giro: 70 }]], {
      badge: '70° · 0,331 mW',
      focus: [b, detectors[2]],
      note: 'Ao girar além de Brewster, o detector Refletido 70° volta a receber luz: 0,331 mW.',
    });
  },
};

const cenaMachZehnder = {
  id: 'opt-cena-mach-zehnder',
  name: 'Interferômetro de Mach-Zehnder',
  hint: 'Dois caminhos separados e recombinados',
  build({ part, pin, step }) {
    bancada(part);
    part('opt-laser', {
      x: -260,
      y: -80,
      name: 'Laser He-Ne',
      params: { ligado: true, lambda: '633', potencia: 5, raios: 1, polarizado: false },
    });
    const d1 = part('opt-divisor', { x: -100, y: -80, name: 'Divisor D1', params: { razao: 0.5, polarizador: false } });
    part('opt-espelho', { x: 100, y: -80, name: 'Espelho M1', params: { giro: 45 } });
    const m2 = part('opt-espelho-micro', {
      x: -100,
      y: 80,
      name: 'Espelho móvel M2',
      params: { giro: -135, deslocamento: 0, inclinacao: 0.04 },
    });
    const d2 = part('opt-divisor', { x: 100, y: 80, name: 'Divisor D2', params: { razao: 0.5, polarizador: false } });
    const scr = part('opt-anteparo', {
      x: 240,
      y: 80,
      turn: 0,
      name: 'Saída 1 (anteparo)',
      params: { ampliacao: 28, grade: true },
    });
    const met = part('opt-medidor', { x: 100, y: 220, turn: -90, name: 'Saída 2 (medidor)', params: { ref: 5 } });
    const focoM2 = part('opt-destaque', {
      x: -100,
      y: 80,
      locked: true,
      name: 'Destaque M2',
      params: { ativo: false, raio: 44, cor: 'laranja' },
    });
    const focoSaida = part('opt-destaque', {
      x: 240,
      y: 80,
      locked: true,
      name: 'Destaque Saída 1',
      params: { ativo: false, raio: 66, cor: 'azul' },
    });
    const focoMed = part('opt-destaque', {
      x: 100,
      y: 250,
      locked: true,
      name: 'Destaque Saída 2',
      params: { ativo: false, raio: 56, cor: 'verde' },
    });

    // 1 a 2 rótulos curtos por etapa, sem poluir
    pin('D1 divide (50/50)', d1, [0, 0, 50], [-20, 62], '#4053bb', [0]);
    pin('Braço M2 (móvel)', m2, [0, 0, 84], [-40, -56], '#ee7d2b', [0]);
    pin('D2 recombina', d2, [0, 0, 82], [35, -52], '#4053bb', [0]);

    pin('Centro da cruz: faixa CLARA', scr, [0, 0, 75], [165, -20], '#3659d6', [1]);
    pin('Visor começa em 0,03 mW', met, [0, 0, 72], [0, -48], '#e0433f', [2]);
    pin('Micrômetro recua 224 nm', m2, [0, 0, 84], [-10, -68], '#ee7d2b', [3]);
    pin('Agora o centro está ESCURO!', scr, [0, 0, 75], [165, -20], '#e0433f', [4]);
    pin('Visor salta para 4,87 mW!', met, [0, 0, 72], [0, -48], '#1d9a68', [5]);

    // Vistas fixas de comparação (Antes vs Depois)
    const camAnteparo = { turn: -72, tilt: 72, zoom: 245, pan: [-0.12, 0.14] };
    const camMedidor = { turn: -48, tilt: 45, zoom: 230, pan: [-0.08, 0.24] };

    step(
      '1. A montagem',
      { turn: -24, tilt: 56, zoom: 108, pan: [0, 0] },
      [
        [m2, { deslocamento: 0 }],
        [focoM2, { ativo: false }],
        [focoSaida, { ativo: false }],
        [focoMed, { ativo: false }],
      ],
      {
        badge: '2 braços · 2 saídas',
        note: 'O laser se divide em D1, percorre dois caminhos separados (M1 e M2) e volta a se encontrar em D2.',
      },
    );
    step(
      '2. Antes: anteparo (claro)',
      camAnteparo,
      [
        [m2, { deslocamento: 0 }],
        [focoM2, { ativo: false }],
        [focoSaida, { ativo: true }],
        [focoMed, { ativo: false }],
      ],
      {
        badge: 'Recuo = 0 nm',
        phase: 'in',
        focus: [scr],
        note: 'Na Saída 1, a linha vertical no centro da grade cai sobre uma faixa CLARA brilhante.',
      },
    );
    step(
      '3. Antes: medidor (0,03 mW)',
      camMedidor,
      [
        [m2, { deslocamento: 0 }],
        [focoM2, { ativo: false }],
        [focoSaida, { ativo: false }],
        [focoMed, { ativo: true }],
      ],
      {
        badge: 'Recuo = 0 nm · 0,03 mW',
        phase: 'out',
        focus: [met],
        note: 'Na Saída 2, as ondas chegam fora de fase e se cancelam: o visor digital marca quase zero (0,03 mW).',
      },
    );
    step(
      '4. Recuo de λ/4 em M2',
      { turn: -20, tilt: 54, zoom: 235, pan: [0.22, 0.08] },
      [
        [m2, { deslocamento: 223.8 }],
        [focoM2, { ativo: true }],
        [focoSaida, { ativo: false }],
        [focoMed, { ativo: false }],
      ],
      {
        badge: 'Δd = 224 nm → ΔOPL = λ/2',
        focus: [m2],
        note: 'Recuamos o espelho M2 em apenas 224 nm. Isso atrasa o braço superior em exatamente meia onda (λ/2).',
      },
    );
    step(
      '5. Depois: anteparo (escuro)',
      camAnteparo,
      [
        [m2, { deslocamento: 223.8 }],
        [focoM2, { ativo: false }],
        [focoSaida, { ativo: true }],
        [focoMed, { ativo: false }],
      ],
      {
        badge: 'Deslocamento de ½ franja',
        phase: 'out',
        focus: [scr],
        note: 'Na mesma vista do anteparo: as franjas deslizaram meia largura e o centro da grade trocou para uma faixa ESCURA.',
      },
    );
    step(
      '6. Depois: medidor (4,87 mW)',
      camMedidor,
      [
        [m2, { deslocamento: 223.8 }],
        [focoM2, { ativo: false }],
        [focoSaida, { ativo: false }],
        [focoMed, { ativo: true }],
      ],
      {
        badge: '0,03 mW → 4,87 mW',
        phase: 'in',
        focus: [met],
        note: 'Na mesma vista do medidor: as ondas agora somam em fase e o visor salta de 0,03 mW para 4,87 mW!',
      },
    );
  },
};

const cenaDesvioMinimo = {
  id: 'opt-cena-desvio-minimo',
  name: 'Desvio mínimo do prisma',
  hint: 'Índice altera o desvio',
  build({ part, step }) {
    bancada(part);
    part('opt-laser', {
      x: -150,
      y: 0,
      name: 'Laser 594 nm',
      params: { ligado: true, lambda: '594', potencia: 5, raios: 1, polarizado: false },
    });
    const p = part('opt-prisma', {
      x: 0,
      y: 0,
      name: 'Prisma 60°',
      params: { angulo: 60, material: 'vidro', giro: 19 },
    });
    const [x, y] = polar(0, 0, 220, -40);
    part('opt-anteparo', { x, y, turn: 40, name: 'Anteparo', params: { ampliacao: 1, grade: true } });
    const cam = { turn: -10, tilt: 28, zoom: 195, pan: [0, 0] };
    const camPrisma = { turn: -10, tilt: 36, zoom: 225, pan: [0, 0.08] };
    step('1. Montagem: prisma e anteparo', { turn: -15, tilt: 35, zoom: 145, pan: [0, 0] }, [[p, { material: 'vidro', giro: 19 }]], {
      badge: 'A = 60° · λ = 594 nm',
      note: 'O feixe atravessa o prisma e chega ao anteparo; o material define o desvio mínimo.',
    });
    step('2. BK7: desvio mínimo', cam, [[p, { material: 'vidro', giro: 19 }]], {
      badge: 'n = 1,517 · δmín = 38,7°',
      focus: [p],
      note: 'No BK7, a CLI calcula desvio mínimo de 38,7° para este prisma de 60°.',
    });
    step('3. Ação: trocar para acrílico', camPrisma, [[p, { material: 'acrilico', giro: 18 }]], {
      badge: 'n: 1,517 → 1,491',
      focus: [p],
      note: 'Mantemos o prisma de 60° e trocamos apenas o material; compare o desvio calculado a seguir.',
    });
    step('4. Acrílico: desvio mínimo', cam, [[p, { material: 'acrilico', giro: 18 }]], {
      badge: 'δmín = 36,4°',
      focus: [p],
      note: 'No acrílico, o desvio mínimo calculado cai para 36,4°; o anteparo também mostra a posição do feixe.',
    });
    step('5. Flint: desvio mínimo', cam, [[p, { material: 'flint', giro: 24 }]], {
      badge: 'n = 1,62 · δmín = 48,2°',
      focus: [p],
      note: 'No flint, o desvio mínimo calculado sobe para 48,2°; confira a posição do feixe no anteparo.',
    });
  },
};

const cenaEspectro = {
  id: 'opt-cena-espectro',
  name: 'Linhas de emissão',
  hint: 'Assinaturas de três gases',
  build({ part, step }) {
    bancada(part);
    const lamp = part('opt-lampada', {
      x: -280,
      name: 'Lâmpada espectral',
      params: { gas: 'hidrogenio', ligado: true, potencia: 8 },
    });
    part('opt-espectroscopio', { x: -60, name: 'Espectroscópio', params: { linhas: 300 } });
    const screen = part('opt-anteparo', { x: 100, name: 'Anteparo', params: { ampliacao: 1, grade: true } });
    const cam = { turn: -75, tilt: 50, zoom: 260, pan: [0, 0.1] };
    const camLamp = { turn: -35, tilt: 58, zoom: 215, pan: [-0.12, 0.08] };
    step('1. Montagem: fonte, rede e tela', { turn: -35, tilt: 62, zoom: 120 }, [[lamp, { gas: 'hidrogenio' }]], {
      badge: '300 linhas/mm',
      note: 'A rede separa a luz da lâmpada; na tela, cada cor produz linhas em posições distintas.',
    });
    step('2. Hidrogênio: linhas de Balmer', cam, [[lamp, { gas: 'hidrogenio' }]], {
      badge: '410 · 434 · 486 · 656 nm',
      focus: [screen],
      note: 'No anteparo, procure as linhas de Balmer do hidrogênio, distribuídas entre 410 e 656 nm.',
    });
    step('3. Ação: trocar o gás da lâmpada', camLamp, [[lamp, { gas: 'mercurio' }]], {
      badge: 'H → Hg',
      focus: [lamp],
      note: 'Trocamos somente o gás; a rede e o anteparo permanecem fixos para comparar as linhas.',
    });
    step('4. Mercúrio: linhas detectadas', cam, [[lamp, { gas: 'mercurio' }]], {
      badge: '405 · 436 · 546 · 577 · 579 nm',
      focus: [screen],
      note: 'No anteparo, as cinco linhas próprias do mercúrio vão de 405 a 579 nm.',
    });
    step('5. Neônio: linhas detectadas', cam, [[lamp, { gas: 'neonio' }]], {
      badge: '585 · 610 · 614 · 640 · 651 · 703 nm',
      focus: [screen],
      note: 'No anteparo, as seis linhas do neônio se estendem de 585 a 703 nm.',
    });
  },
};

const cenaFibra = {
  id: 'opt-cena-fibra',
  name: 'Fibra óptica',
  hint: 'Luz guiada e atenuação',
  build({ part, step }) {
    bancada(part);
    part('opt-laser', {
      x: -260,
      name: 'Laser 633 nm',
      params: { ligado: true, lambda: '633', potencia: 10, raios: 1, polarizado: false },
    });
    const f = part('opt-fibra', {
      x: 0,
      name: 'Fibra óptica',
      params: { na: 0.35, comprimento: 500, atenuacao: 2, giro: 0 },
    });
    const diode = part('opt-fotodiodo', { x: 170, name: 'Fotodiodo de silício', params: { carga: 1 } });
    const camFibra = { turn: -20, tilt: 60, zoom: 200, pan: [0, 0] };
    const camDiode = { turn: 0, tilt: 68, zoom: 230, pan: [-0.4, 0.04] };
    step('1. Montagem: fibra e fotodiodo', { turn: -20, tilt: 60, zoom: 125 }, [[f, { giro: 0, comprimento: 500 }]], {
      badge: '500 m · 2 dB/km',
      note: 'A fibra guia a luz até o fotodiodo; o trecho desenhado representa 500 m de cabo.',
    });
    step('2. Antes: leitura após 500 m', camDiode, [[f, { giro: 0, comprimento: 500 }]], {
      badge: '4,77 mW · 2,1 mA',
      focus: [diode],
      note: 'Olhe o visor do fotodiodo: após 500 m, ele recebe 4,77 mW e gera 2,1 mA.',
    });
    step('3. Ação: aumentar o percurso', camFibra, [[f, { giro: 0, comprimento: 3000 }]], {
      badge: '500 m → 3 km',
      focus: [f],
      note: 'Aumentamos o comprimento representado para 3 km; a atenuação total passa de 1 dB a 6 dB.',
    });
    step('4. Depois: leitura após 3 km', camDiode, [[f, { giro: 0, comprimento: 3000 }]], {
      badge: '1,51 mW · 663 µA',
      focus: [diode],
      note: 'Na mesma vista do fotodiodo, a potência cai para 1,51 mW e a corrente para 663 µA.',
    });
  },
};

const cenaAiry = {
  id: 'opt-cena-airy',
  name: 'Anéis de Airy',
  hint: 'Abertura e padrão de difração',
  build({ part, step }) {
    bancada(part);
    part('opt-laser', {
      x: -280,
      name: 'Laser He-Ne',
      params: { ligado: true, lambda: '633', potencia: 5, raios: 1, polarizado: false },
    });
    const fenda = part('opt-fenda', {
      x: -80,
      name: 'Abertura / fio',
      params: { tipo: 'circular', largura: 150 },
    });
    const screen = part('opt-anteparo', { x: 280, name: 'Anteparo', params: { ampliacao: 28, grade: true } });
    const overview = { turn: -45, tilt: 62, zoom: 125 };
    const cam = { turn: -62, tilt: 68, zoom: 270, pan: [-0.5, 0.35] };
    const camAbertura = { turn: -35, tilt: 62, zoom: 220, pan: [0.19, -0.02] };
    step(
      'Abertura e anteparo',
      overview,
      [
        [fenda, { tipo: 'circular', largura: 150 }],
        [screen, { ampliacao: 6 }],
      ],
      { note: 'O diâmetro da abertura controla o tamanho do disco central de Airy.' },
    );
    step(
      '2. Antes: abertura de 150 µm',
      cam,
      [
        [fenda, { tipo: 'circular', largura: 150 }],
        [screen, { ampliacao: 6 }],
      ],
      {
        badge: 'D = 150 µm · raio ≈ 1,85 mm',
        focus: [screen],
        note: 'No anteparo, o primeiro mínimo fica a 1,85 mm do centro: esse é o raio do disco de Airy.',
      },
    );
    step(
      '3. Ação: reduzir a abertura',
      camAbertura,
      [
        [fenda, { tipo: 'circular', largura: 50 }],
        [screen, { ampliacao: 6 }],
      ],
      {
        badge: '150 µm → 50 µm',
        focus: [fenda],
        note: 'Reduzimos o diâmetro da abertura a um terço; o primeiro mínimo deve se afastar do centro.',
      },
    );
    step(
      '4. Depois: abertura de 50 µm',
      cam,
      [
        [fenda, { tipo: 'circular', largura: 50 }],
        [screen, { ampliacao: 6 }],
      ],
      {
        badge: 'D = 50 µm · raio ≈ 5,56 mm',
        focus: [screen],
        note: 'Na mesma vista do anteparo, o raio até o primeiro mínimo triplica: 5,56 mm.',
      },
    );
  },
};

export default {
  groups: [
    { name: 'Espectroscopia e óptica moderna', parts: [lampada, espectroscopio, fibra, calcita, fotodiodo, destaque] },
  ],
  scenes: [cenaBrewster, cenaMachZehnder, cenaDesvioMinimo, cenaEspectro, cenaFibra, cenaAiry],
};
