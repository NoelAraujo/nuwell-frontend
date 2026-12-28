import { num, palette } from '../kit.js';

/*
 * Óptica geométrica. Contrato em ../../optics/CONTRATO.md.
 *
 * Convenções (kit, 1 unidade = 1 mm no tamanho 80):
 * - Centro óptico em z = 60, base em z = 0. A luz anda em +x. A luz que sai das fontes vai para +x.
 * - Fontes: opt-laser emite em [65, 0, 60]; opt-luz-branca em [40, 0, 60]; opt-objeto em [2 + deslocamento, 0, 60].
 * - Lentes (opt-lente, opt-lente-espessa) têm normal +x; funcionam de qualquer lado.
 * - Espelhos e divisor: a face útil olha para −x (de frente para um laser à esquerda) com `giro` = 0.
 *   opt-espelho/opt-espelho-curvo: normal [−cos g, sen g, 0]. opt-divisor: normal [−1, 1, 0]/√2 (g = 0);
 *   com g = 0 o ramo refletido sai para +y e o transmitido segue em +x.
 * - `giro` (graus, horário visto de cima, como `turn`) gira só a cabeça da peça em torno do poste; é um parâmetro
 *   para as etapas das cenas poderem girar a peça. Em opt-prisma e opt-bloco a cabeça inclui a mesa graduada.
 * - Face de entrada de opt-prisma (giro = 0): a esquerda, o vértice aponta para +y e a base para −y; a luz desvia para a base.
 *   Incidência = ângulo/2 + giro, no mínimo de desvio quando giro = θ − ângulo/2.
 * - opt-bloco: o semicilindro tem a face curva em −x e a face plana em x = 0, passando pelo eixo de giro.
 * - `deslocamento` (mm) em opt-lente e opt-objeto: translada a peça em +x (posição ao longo do trilho).
 */

/* ---------- Materiais (n em 589 nm; cópia reduzida da tabela de optics/light.js) ---------- */
const MATERIAIS = {
  vidro: { n: 1.517, nome: 'Vidro (BK7)', cor: '#9ed6ee' },
  flint: { n: 1.62, nome: 'Vidro flint', cor: '#b9a8ea' },
  acrilico: { n: 1.491, nome: 'Acrílico', cor: '#9fe8d4' },
  agua: { n: 1.333, nome: 'Água', cor: '#3b9bd9' },
  diamante: { n: 2.417, nome: 'Diamante', cor: '#e4f4ff' },
};
const opcoesMaterial = Object.entries(MATERIAIS).map(([id, m]) => [id, m.nome]);
const indice = (id) => (MATERIAIS[id] || MATERIAIS.vidro).n;
const AXIS = 60;
const D2R = Math.PI / 180;
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const aco = { dark: '#232b39', post: '#4b5668', holder: '#2f394b', knob: '#8a97ab' };
const C_LUZ = 299792.458; // c em THz·nm
const HC = 1239.84; // eV·nm

/** Cor aproximada de um comprimento de onda (nm). */
function corDe(nm) {
  let r, g, b;
  if (nm < 440) [r, g, b] = [(440 - nm) / 60, 0, 1];
  else if (nm < 490) [r, g, b] = [0, (nm - 440) / 50, 1];
  else if (nm < 510) [r, g, b] = [0, 1, (510 - nm) / 20];
  else if (nm < 580) [r, g, b] = [(nm - 510) / 70, 1, 0];
  else if (nm < 645) [r, g, b] = [1, (645 - nm) / 65, 0];
  else [r, g, b] = [1, 0, 0];
  const h = (x) =>
    Math.round(clamp(x, 0, 1) * 255)
      .toString(16)
      .padStart(2, '0');
  return '#' + h(r) + h(g) + h(b);
}

/* ---------- Desenho ---------- */

/** Base magnética, poste e suporte de poste (post holder). `top` é a altura do alto do poste. */
function pedestal(k, top, { x = 0, round = false, to = k.root } = {}) {
  if (round) k.cylinder(22, 6, aco.dark, { at: [x, 0, 3], look: 'metal', to });
  else k.box(44, 32, 6, aco.dark, { at: [x, 0, 3], look: 'metal', to, round: 1.4 });
  const len = top - 6;
  if (len < 1) return;
  k.cylinder(5.5, len, aco.post, { at: [x, 0, 6 + len / 2], look: 'metal', to });
  const hold = Math.min(20, len);
  k.cylinder(8.5, hold, aco.holder, { at: [x, 0, 6 + hold / 2], look: 'metal', to });
  k.cylinder(2, 8, palette.steel, { axis: 'y', at: [x, -11, 6 + hold * 0.6], look: 'metal', to });
  k.cylinder(4, 4, aco.knob, { axis: 'y', at: [x, -16, 6 + hold * 0.6], look: 'knurl', to });
}
/** Textura com fundo transparente. draw(ctx) usa mm e origem no centro; y para baixo no canvas. */
function decal(k, w, h, draw, { at, to = k.root } = {}) {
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
/** Disco graduado de 0° a 90° em cada quadrante a partir do eixo x (a normal da face plana). */
function transferidor(k, rad, z, to) {
  decal(
    k,
    2 * rad,
    2 * rad,
    (ctx) => {
      ctx.fillStyle = '#1b2433';
      ctx.beginPath();
      ctx.arc(0, 0, rad, 0, 7);
      ctx.fill();
      ctx.strokeStyle = ctx.fillStyle = '#eef2f7';
      for (let a = 0; a < 360; a += 5) {
        const big = a % 10 === 0,
          c = Math.cos(a * D2R),
          s = -Math.sin(a * D2R),
          r2 = rad - (big ? 4 : 2.3);
        ctx.lineWidth = big ? 0.42 : 0.24;
        ctx.beginPath();
        ctx.moveTo(c * (rad - 0.8), s * (rad - 0.8));
        ctx.lineTo(c * r2, s * r2);
        ctx.stroke();
        const q = a <= 90 ? a : a <= 180 ? 180 - a : a <= 270 ? a - 180 : 360 - a;
        if (big && q % 30 === 0 && q) {
          ctx.font = '700 3.6px system-ui, sans-serif';
          ctx.fillText(q + '°', c * (rad - 8.5), s * (rad - 8.5));
        }
      }
      ctx.strokeStyle = palette.orange;
      ctx.lineWidth = 0.5;
      ctx.beginPath();
      ctx.moveTo(-rad + 1, 0);
      ctx.lineTo(rad - 1, 0);
      ctx.stroke();
      ctx.setLineDash([2, 1.5]);
      ctx.strokeStyle = '#9fb3cc';
      ctx.lineWidth = 0.3;
      ctx.beginPath();
      ctx.moveTo(0, -rad + 1);
      ctx.lineTo(0, rad - 1);
      ctx.stroke();
    },
    { at: [0, 0, z], to },
  );
}
/** Gira uma lista de pontos [x, y] em torno da origem: g graus no sentido horário visto de cima. */
function girar(points, g) {
  const c = Math.cos(g * D2R),
    s = Math.sin(g * D2R);
  return points.map(([x, y]) => [x * c + y * s, -x * s + y * c]);
}
const rotNormal = (n, g) => [...girar([n], g)[0], 0];
const giroParam = { key: 'giro', label: 'Giro da peça', unit: '°', min: -180, max: 180, step: 1, value: 0 };
const deslocParam = {
  key: 'deslocamento',
  label: 'Posição ao longo do eixo',
  unit: 'mm',
  min: -300,
  max: 300,
  step: 1,
  value: 0,
};
const materialParam = (value) => ({ key: 'material', label: 'Material', options: opcoesMaterial, value });

/* ---------- Fontes ---------- */

const laser = {
  id: 'opt-laser',
  name: 'Laser',
  words: ['laser', 'feixe', 'fonte', 'luz', 'monocromática', 'hélio-neônio', 'diodo'],
  icon: 'M2 9h11v6H2zM13 12h9M5 9V6M5 15v3',
  params: [
    { key: 'ligado', label: 'Ligado', value: true },
    {
      key: 'lambda',
      label: 'Comprimento de onda',
      options: [
        ['405', '405 nm · violeta'],
        ['450', '450 nm · azul'],
        ['532', '532 nm · verde'],
        ['594', '594 nm · laranja'],
        ['633', '633 nm · vermelho (He-Ne)'],
        ['650', '650 nm · vermelho'],
      ],
      value: '633',
    },
    { key: 'potencia', label: 'Potência', unit: 'mW', min: 1, max: 20, step: 1, value: 5 },
    { key: 'raios', label: 'Raios do feixe', min: 1, max: 9, step: 1, value: 1 },
    { key: 'polarizado', label: 'Polarizado', value: false },
    {
      key: 'angulo',
      label: 'Ângulo da polarização',
      unit: '°',
      min: 0,
      max: 180,
      step: 1,
      value: 0,
      when: (v) => v.polarizado,
    },
  ],
  optics: (v) => [
    {
      id: 'laser',
      type: 'source',
      main: true,
      at: [65, 0, AXIS],
      normal: [1, 0, 0],
      wavelength: +v.lambda,
      power: v.potencia,
      on: v.ligado,
      beam: 1,
      rays: v.raios,
      width: v.raios > 1 ? 2 * v.raios : 0,
      polarization: v.polarizado ? v.angulo : null,
      coherent: true,
    },
    // O corpo do laser absorve a luz que volta (ex.: espelho de frente).
    {
      id: 'corpo',
      type: 'block',
      box: [
        [-70, -14, AXIS - 14],
        [62, 14, AXIS + 14],
      ],
    },
  ],
  readings(v) {
    const nm = +v.lambda,
      e = HC / nm;
    return [
      ['Comprimento de onda', num(nm) + ' nm'],
      ['Frequência f = c/λ', num(C_LUZ / nm, 4) + ' THz'],
      ['Energia do fóton E = hc/λ', num(e, 3) + ' eV'],
      ['Potência', num(v.potencia) + ' mW'],
      ['Fótons por segundo', num((v.potencia * 1e-3) / (e * 1.602177e-19), 3) + ' s⁻¹'],
    ];
  },
  model:
    'f = c/λ e E = hc/λ = 1239,84 eV·nm/λ. O feixe expandido tem largura de cerca de 2 mm por raio e ocupa o eixo óptico.',
  build(k, v) {
    const cor = corDe(+v.lambda);
    k.box(110, 36, 6, aco.dark, { at: [-5, 0, 3], look: 'metal', round: 1.4 });
    for (const x of [-38, 26]) {
      k.cylinder(5.5, 34, aco.post, { at: [x, 0, 23], look: 'metal' });
      k.cylinder(8.5, 14, aco.holder, { at: [x, 0, 13], look: 'metal' });
      k.torus(17.6, 1.7, aco.knob, { axis: 'x', at: [x, 0, AXIS], look: 'metal' });
    }
    k.cylinder(16.5, 125, '#2b3445', { axis: 'x', at: [-8, 0, AXIS], look: 'metal' });
    k.cylinder(12.5, 12, palette.steel, { axis: 'x', at: [59, 0, AXIS], look: 'metal' });
    k.cylinder(14.5, 6, aco.dark, { axis: 'x', at: [-73, 0, AXIS], look: 'metal' });
    k.cylinder(3.2, 0.6, v.ligado ? cor : '#10151e', {
      axis: 'x',
      at: [65.2, 0, AXIS],
      look: v.ligado ? 'glow' : 'matte',
    });
    k.tube(
      [
        [-76, 0, AXIS - 3],
        [-92, 0, AXIS - 8],
        [-108, 0, 30],
        [-118, 0, 6],
      ],
      1.8,
      aco.dark,
      { sides: 8 },
    );
    k.box(34, 1, 13, '#f0c419', { at: [-14, -16.4, 62], round: 0.3 });
    k.panel(
      32,
      11,
      (ctx, w, h) => {
        ctx.fillStyle = '#111827';
        ctx.beginPath();
        ctx.moveTo(h * 0.5, h * 0.08);
        ctx.lineTo(h * 0.92, h * 0.88);
        ctx.lineTo(h * 0.08, h * 0.88);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = '#f0c419';
        ctx.font = `700 ${h * 0.5}px system-ui, sans-serif`;
        ctx.textAlign = 'center';
        ctx.fillText('!', h * 0.5, h * 0.7);
        ctx.fillStyle = '#111827';
        ctx.textAlign = 'left';
        ctx.font = `800 ${h * 0.3}px system-ui, sans-serif`;
        ctx.fillText('LASER', h * 1.05, h * 0.38);
        ctx.font = `600 ${h * 0.24}px system-ui, sans-serif`;
        ctx.fillText(`${v.lambda} nm · ${v.potencia} mW`, h * 1.05, h * 0.78);
      },
      { at: [-14, -17, 62], background: '#f0c419', density: 8 },
    );
    k.sphere(2.2, v.ligado ? '#38ff74' : '#1a3322', { at: [-52, -15.3, 68], look: v.ligado ? 'glow' : 'matte' });
  },
};

const luzBranca = {
  id: 'opt-luz-branca',
  name: 'Luz branca',
  words: ['lanterna', 'luz', 'branca', 'fenda', 'policromática', 'espectro', 'lâmpada'],
  icon: 'M3 7h11v10H3zM14 12h7M17 8l3-2M17 16l3 2',
  params: [
    { key: 'ligado', label: 'Ligada', value: true },
    { key: 'raios', label: 'Raios', min: 1, max: 9, step: 1, value: 5 },
    { key: 'largura', label: 'Largura da fenda', unit: 'mm', min: 1, max: 20, step: 1, value: 8 },
  ],
  optics: (v) => [
    {
      id: 'luz',
      type: 'source',
      main: true,
      at: [40, 0, AXIS],
      normal: [1, 0, 0],
      wavelength: 'branca',
      power: 5,
      on: v.ligado,
      beam: 0.8,
      rays: v.raios,
      width: v.raios > 1 ? v.largura : 0,
      coherent: false,
    },
  ],
  readings: (v) => [
    ['Largura do feixe', num(v.largura) + ' mm'],
    ['Faixa de λ', '410 a 650 nm (7 cores)'],
  ],
  model:
    'Feixe colimado de luz branca, representada por sete comprimentos de onda de 410 a 650 nm com a potência dividida.',
  build(k, v) {
    pedestal(k, 38);
    k.box(70, 46, 50, '#d9dee6', { at: [-2, 0, AXIS], look: 'metal', round: 3 });
    k.box(72, 48, 6, aco.dark, { at: [-2, 0, 38], look: 'metal', round: 1 });
    for (let i = 0; i < 4; i++) k.box(5, 40, 1.2, aco.dark, { at: [-26 + i * 8, 0, 85.2], round: 0.3 });
    const gap = clamp(v.largura, 2, 22),
      side = (46 - gap) / 2;
    k.box(3, side, 36, aco.dark, { at: [34, -(gap / 2 + side / 2), AXIS] });
    k.box(3, side, 36, aco.dark, { at: [34, gap / 2 + side / 2, AXIS] });
    k.box(1, gap, 36, v.ligado ? '#fff4c8' : '#445064', { at: [33.4, 0, AXIS], look: v.ligado ? 'glow' : 'matte' });
    k.sphere(2.4, v.ligado ? '#38ff74' : '#1a3322', { at: [-30, -23.2, 76], look: v.ligado ? 'glow' : 'matte' });
  },
};

/** Pontos [y, z] ao longo da haste e das duas abas da ponta da seta. */
function pontosDaSeta(altura) {
  const haste = Array.from({ length: 12 }, (_, i) => [0, (altura * i) / 11]);
  const abas = [1, 2, 3].flatMap((i) => [-1, 1].map((lado) => [(lado * altura * i) / 10, altura * (1 - i / 9)]));
  return [...haste, ...abas];
}
const objeto = {
  id: 'opt-objeto',
  name: 'Objeto luminoso',
  words: ['objeto', 'seta', 'luminoso', 'imagem', 'caixa de luz', 'fonte pontual'],
  icon: 'M4 20V8M4 8l-3 4M4 8l3 4M10 6h10v14H10z',
  params: [
    { key: 'ligado', label: 'Ligado', value: true },
    { key: 'altura', label: 'Altura da seta', unit: 'mm', min: 5, max: 40, step: 1, value: 15 },
    { key: 'abertura', label: 'Abertura do leque', unit: '°', min: 2, max: 30, step: 1, value: 8 },
    deslocParam,
  ],
  optics: (v) => [
    {
      id: 'objeto',
      type: 'source',
      main: true,
      at: [2 + v.deslocamento, 0, AXIS],
      normal: [1, 0, 0],
      wavelength: 'branca',
      power: 5,
      on: v.ligado,
      beam: 0.5,
      rays: 7,
      spread: v.abertura,
      points: [
        [2 + v.deslocamento, 0, AXIS],
        [2 + v.deslocamento, 0, AXIS + v.altura],
      ],
      coherent: false,
    },
    {
      // O resto da seta: forma a imagem no anteparo sem encher a cena de raios.
      id: 'seta',
      type: 'source',
      hidden: true,
      at: [2 + v.deslocamento, 0, AXIS],
      normal: [1, 0, 0],
      wavelength: 600,
      power: 40,
      on: v.ligado,
      beam: 2.4,
      rays: 3,
      spread: v.abertura,
      points: pontosDaSeta(v.altura).map(([y, z]) => [2 + v.deslocamento, y, AXIS + z]),
      coherent: false,
    },
  ],
  readings: (v) => [
    ['Altura do objeto', num(v.altura) + ' mm'],
    ['Posição', num(v.deslocamento) + ' mm'],
  ],
  model:
    'A seta inteira emite luz. Só os raios da base (no eixo) e do topo são desenhados, sete de cada; a imagem se forma onde eles se cruzam.',
  build(k, v) {
    const g = k.group([v.deslocamento, 0, 0]),
      top = AXIS + v.altura + 10;
    pedestal(k, 42, { x: -24, to: g });
    k.box(46, 52, top - 42, '#d9dee6', { at: [-25, 0, (top + 42) / 2], look: 'metal', to: g, round: 2.5 });
    k.box(1.6, 50, top - 44, v.ligado ? '#fff7d6' : '#6b778a', {
      at: [-1.8, 0, (top + 44) / 2],
      look: v.ligado ? 'glow' : 'matte',
      to: g,
    });
    const cor = v.ligado ? palette.orange : '#7a5a3a',
      look = v.ligado ? 'glow' : 'matte';
    k.arrow([0.5, 0, AXIS], [0.5, 0, AXIS + v.altura], cor, { r: clamp(v.altura / 14, 0.8, 1.6), to: g, look });
    k.sphere(2.2, v.ligado ? '#38ff74' : '#1a3322', { at: [-30, -26.4, 48], look: v.ligado ? 'glow' : 'matte', to: g });
  },
};

/* ---------- Lentes e espelhos ---------- */

/** Lente delgada desenhada como lathe de vidro em torno de x. */
function lenteVidro(k, f, r, to) {
  const S = clamp((r * r) / Math.abs(f), 1.2, 0.4 * r),
    Rs = (r * r + S * S) / (2 * S),
    sag = (p) => Rs - Math.sqrt(Rs * Rs - p * p),
    te = f > 0 ? 1.6 : 1.6,
    N = 12,
    half = (p) => (f > 0 ? te / 2 + (S - sag(p)) : te / 2 + sag(p));
  const prof = [];
  for (let i = 0; i <= N; i++) prof.push([(r * i) / N, -half((r * i) / N)]);
  for (let i = N; i >= 0; i--) prof.push([(r * i) / N, half((r * i) / N)]);
  const head = k.group([0, 0, AXIS], to);
  head.rotation.y = Math.PI / 2;
  k.lathe(prof, palette.glass, { to: head, look: 'glass', opacity: 0.4 });
}
const lente = {
  id: 'opt-lente',
  name: 'Lente fina',
  words: ['lente', 'convergente', 'divergente', 'foco', 'distância focal', 'biconvexa', 'bicôncava'],
  icon: 'M12 3c-4 4-4 14 0 18c4-4 4-14 0-18zM2 12h6M16 12h6',
  params: [
    { key: 'f', label: 'Distância focal (f < 0: divergente)', unit: 'mm', min: -300, max: 300, step: 1, value: 100 },
    { key: 'diametro', label: 'Diâmetro', unit: 'mm', min: 10, max: 50, step: 1, value: 25 },
    deslocParam,
  ],
  optics: (v) => [
    {
      id: 'lente',
      type: 'lens',
      main: true,
      at: [v.deslocamento, 0, AXIS],
      normal: [1, 0, 0],
      f: v.f || 1e6,
      radius: v.diametro / 2,
    },
  ],
  readings: (v) => [
    ['Distância focal f', num(v.f) + ' mm'],
    ['Vergência V = 1/f', num(1000 / v.f, 3) + ' di'],
    ['Tipo', v.f > 0 ? 'Convergente (biconvexa)' : 'Divergente (bicôncava)'],
    ['Objeto em 2f', v.f > 0 ? `imagem real em ${num(2 * v.f)} mm` : 'imagem virtual'],
  ],
  model:
    'Lente fina ideal: 1/f = 1/p + 1/p′ e ampliação m = −p′/p. A espessura e as aberrações são desprezadas; a figura não está em escala.',
  build(k, v) {
    const r = v.diametro / 2,
      g = k.group([v.deslocamento, 0, 0]);
    pedestal(k, AXIS - r - 4.5, { to: g });
    k.torus(r + 2.4, 2.4, aco.dark, { axis: 'x', at: [0, 0, AXIS], look: 'metal', to: g });
    lenteVidro(k, v.f || 1e6, r, g);
  },
};

/** Polígono (plano xy) de uma lente espessa. Faces curvas com 65 vértices. */
function poligonoLente(forma, R, a, te) {
  const N = 64,
    sag = (y) => R - Math.sqrt(R * R - y * y),
    frente = forma !== 'plano-convexa-inv',
    traseira = forma !== 'plano-convexa',
    tc = te + (frente ? sag(a) : 0) + (traseira ? sag(a) : 0),
    ys = Array.from({ length: N + 1 }, (_, i) => -a + (2 * a * i) / N);
  const xb = (y) => tc / 2 - (traseira ? sag(y) : 0),
    xf = (y) => -tc / 2 + (frente ? sag(y) : 0);
  const poly = [];
  if (traseira) ys.forEach((y) => poly.push([xb(y), y]));
  else poly.push([tc / 2, -a], [tc / 2, a]);
  if (frente) [...ys].reverse().forEach((y) => poly.push([xf(y), y]));
  else poly.push([-tc / 2, a], [-tc / 2, -a]);
  return { poly, tc };
}
const lenteEspessa = {
  id: 'opt-lente-espessa',
  name: 'Lente espessa',
  words: ['lente', 'espessa', 'plano-convexa', 'biconvexa', 'aberração esférica', 'vidro', 'real'],
  icon: 'M8 4c-3 4-3 12 0 16h8c3-4 3-12 0-16zM2 12h4M18 12h4',
  params: [
    {
      key: 'forma',
      label: 'Forma',
      options: [
        ['biconvexa', 'Biconvexa'],
        ['plano-convexa', 'Plano-convexa (curva para a luz)'],
        ['plano-convexa-inv', 'Plano-convexa (plana para a luz)'],
      ],
      value: 'plano-convexa',
    },
    { key: 'R', label: 'Raio de curvatura', unit: 'mm', min: 30, max: 300, step: 1, value: 60 },
    { key: 'diametro', label: 'Diâmetro', unit: 'mm', min: 20, max: 50, step: 1, value: 40 },
    materialParam('vidro'),
  ],
  optics(v) {
    const a = v.diametro / 2,
      { poly } = poligonoLente(v.forma, Math.max(v.R, a * 1.05), a, 2);
    return [
      { id: 'lente', type: 'solid', main: true, polygon: poly, z: [AXIS - a, AXIS + a], n: v.material, smooth: true },
    ];
  },
  readings(v) {
    const a = v.diametro / 2,
      R = Math.max(v.R, a * 1.05),
      n = indice(v.material),
      { tc } = poligonoLente(v.forma, R, a, 2);
    const i1 = v.forma === 'plano-convexa-inv' ? 0 : 1 / R,
      i2 = v.forma === 'plano-convexa' ? 0 : -1 / R,
      f = 1 / ((n - 1) * (i1 - i2 + ((n - 1) * tc * i1 * i2) / n));
    return [
      ['f (equação do fabricante)', num(f) + ' mm'],
      ['Índice n (589 nm)', num(n, 4)],
      ['Espessura central', num(tc) + ' mm'],
      ['Aberração esférica', 'raios das bordas focalizam antes'],
    ];
  },
  model:
    '1/f = (n−1)[1/R₁ − 1/R₂ + (n−1)t/(nR₁R₂)], paraxial. A lente é uma barra de seção convexa (cilíndrica): os raios horizontais refratam por Snell, sem aproximação.',
  build(k, v) {
    const a = v.diametro / 2,
      { poly, tc } = poligonoLente(v.forma, Math.max(v.R, a * 1.05), a, 2);
    pedestal(k, AXIS - a - 4);
    k.box(Math.max(26, tc + 12), 30, 3, aco.holder, { at: [0, 0, AXIS - a - 1.5], look: 'metal', round: 0.8 });
    k.prism(poly, 2 * a, MATERIAIS[v.material].cor, { at: [0, 0, AXIS], look: 'glass', opacity: 0.38 });
  },
};

/** Cabeça de espelho: montagem cinemática com dois parafusos. `to` gira com `giro`. */
function suporteEspelho(k, r, to) {
  k.cylinder(r + 5, 10, '#1c2433', { axis: 'x', at: [11, 0, AXIS], look: 'metal', to });
  k.torus(r + 1, 1.3, '#1c2433', { axis: 'x', at: [0.8, 0, AXIS], look: 'metal', to });
  const off = 0.75 * (r + 5);
  for (const [y, z] of [
    [-off, AXIS],
    [0, AXIS + off],
  ]) {
    k.cylinder(2, 14, palette.steel, { axis: 'x', at: [22, y, z], look: 'metal', to });
    k.cylinder(5, 6, aco.knob, { axis: 'x', at: [30, y, z], look: 'knurl', to });
  }
}
const espelho = {
  id: 'opt-espelho',
  name: 'Espelho plano',
  words: ['espelho', 'plano', 'reflexão', 'lei da reflexão', 'suporte cinemático'],
  icon: 'M6 4l12 16M3 18h8M12 18l4-8',
  params: [{ key: 'diametro', label: 'Diâmetro', unit: 'mm', min: 12, max: 50, step: 1, value: 25 }, giroParam],
  optics: (v) => [
    {
      id: 'espelho',
      type: 'mirror',
      main: true,
      at: [0, 0, AXIS],
      normal: rotNormal([-1, 0], v.giro),
      R: 0,
      reflect: 0.98,
      radius: v.diametro / 2,
    },
  ],
  readings: (v) => [
    ['Refletividade', '98 %'],
    ['Incidência (feixe em +x)', num(Math.abs(v.giro)) + '°'],
    ['Desvio do feixe', num(180 - 2 * Math.abs(v.giro)) + '°'],
  ],
  model:
    'Lei da reflexão: ângulo de incidência = ângulo de reflexão, medidos da normal. Girar o espelho de θ gira o raio refletido de 2θ.',
  build(k, v) {
    const r = v.diametro / 2,
      head = k.group([0, 0, 0]);
    head.rotation.z = -v.giro * D2R;
    pedestal(k, AXIS - r - 5);
    k.cylinder(r, 6, '#e8eef6', { axis: 'x', at: [3, 0, AXIS], look: 'metal', to: head });
    k.cylinder(r - 0.4, 0.3, '#f8fafc', { axis: 'x', at: [-0.1, 0, AXIS], look: 'mirror', to: head });
    suporteEspelho(k, r, head);
  },
};

const espelhoCurvo = {
  id: 'opt-espelho-curvo',
  name: 'Espelho curvo',
  words: ['espelho', 'côncavo', 'convexo', 'esférico', 'foco', 'curvo', 'raio de curvatura'],
  icon: 'M14 4c-5 5-5 11 0 16M3 12h8M16 8l3-2M16 16l3 2',
  params: [
    { key: 'R', label: 'Raio de curvatura (R > 0: côncavo)', unit: 'mm', min: -400, max: 400, step: 1, value: 200 },
    { key: 'diametro', label: 'Diâmetro', unit: 'mm', min: 12, max: 50, step: 1, value: 25 },
    giroParam,
  ],
  optics: (v) => [
    {
      id: 'espelho',
      type: 'mirror',
      main: true,
      at: [0, 0, AXIS],
      normal: rotNormal([-1, 0], v.giro),
      R: v.R,
      reflect: 0.98,
      radius: v.diametro / 2,
    },
  ],
  readings: (v) => [
    ['Distância focal f = R/2', num(v.R / 2) + ' mm'],
    ['Tipo', v.R > 0 ? 'Côncavo (convergente)' : 'Convexo (divergente)'],
    ['Foco', v.R > 0 ? 'real, diante do espelho' : 'virtual, atrás do espelho'],
    ['Vergência', num(2000 / v.R, 3) + ' di'],
  ],
  model: 'Espelho esférico na aproximação paraxial: f = R/2 e 1/p + 1/p′ = 2/R. A curvatura desenhada é exagerada.',
  build(k, v) {
    const r = v.diametro / 2,
      head = k.group([0, 0, 0]);
    head.rotation.z = -v.giro * D2R;
    pedestal(k, AXIS - r - 5);
    const S = clamp((r * r) / (2 * Math.abs(v.R)), 1.2, 0.35 * r),
      Rs = (r * r + S * S) / (2 * S),
      sag = (p) => Rs - Math.sqrt(Rs * Rs - p * p),
      te = 2,
      conc = v.R > 0,
      N = 10,
      prof = [];
    // altura da face: côncavo recua no centro (altura = te + sag(p)), convexo avança (te + S − sag(p))
    const face = (p) => (conc ? te + sag(p) : te + S - sag(p));
    prof.push([0, 0], [r, 0]);
    for (let i = N; i >= 0; i--) prof.push([(r * i) / N, face((r * i) / N)]);
    const centro = face(0),
      lat = k.group([centro, 0, AXIS], head);
    lat.rotation.y = -Math.PI / 2;
    k.lathe(prof, '#eef4fb', { to: lat, look: 'mirror' });
    const base = k.group([centro, 0, 0], head);
    suporteEspelho(k, r, base);
  },
};

const divisor = {
  id: 'opt-divisor',
  name: 'Divisor de feixe',
  words: ['divisor', 'beam splitter', 'cubo', 'semitransparente', 'meio espelhado', 'polarizador'],
  icon: 'M5 5h14v14H5zM5 19L19 5M2 12h3',
  params: [
    { key: 'razao', label: 'Fração refletida', min: 0, max: 1, step: 0.05, value: 0.5 },
    { key: 'polarizador', label: 'Divisor polarizador (PBS)', value: false },
  ],
  optics: (v) => [
    {
      id: 'divisor',
      type: 'splitter',
      main: true,
      at: [0, 0, AXIS],
      normal: [-Math.SQRT1_2, Math.SQRT1_2, 0],
      size: [25 * Math.SQRT2, 25],
      ratio: v.razao,
      polarizing: v.polarizador,
    },
  ],
  readings: (v) => [
    ['Refletido (para +y)', v.polarizador ? 's: 100 %' : num(v.razao * 100) + ' %'],
    ['Transmitido (em +x)', v.polarizador ? 'p: 100 %' : num((1 - v.razao) * 100) + ' %'],
  ],
  model:
    'Cubo de 25 mm com camada a 45°: reflete a fração R e transmite 1 − R (absorção desprezada). No PBS, reflete a polarização s e transmite a p.',
  build(k, v) {
    const s = 12.5;
    pedestal(k, AXIS - s - 4);
    k.box(32, 32, 4, aco.holder, { at: [0, 0, AXIS - s - 2], look: 'metal', round: 0.8 });
    const glass = { look: 'glass', opacity: 0.34, at: [0, 0, AXIS] };
    k.prism(
      [
        [-s, -s],
        [s, -s],
        [s, s],
      ],
      2 * s,
      palette.glass,
      glass,
    );
    k.prism(
      [
        [-s, -s],
        [s, s],
        [-s, s],
      ],
      2 * s,
      palette.glass,
      glass,
    );
    const camada = k.box(0.5, 2 * s * Math.SQRT2, 2 * s, v.polarizador ? '#4a6fe0' : '#e4f2fb', {
      at: [0, 0, AXIS],
      look: 'glass',
      opacity: v.polarizador ? 0.7 : 0.55,
    });
    camada.rotation.z = -Math.PI / 4;
  },
};

/* ---------- Prismas e blocos ---------- */

const prisma = {
  id: 'opt-prisma',
  name: 'Prisma',
  words: ['prisma', 'dispersão', 'espectro', 'arco-íris', 'desvio mínimo', 'refração'],
  icon: 'M12 4l9 15H3zM2 14l6-2M16 12l6 4',
  params: [
    { key: 'angulo', label: 'Ângulo do vértice', unit: '°', min: 30, max: 90, step: 1, value: 60 },
    materialParam('vidro'),
    giroParam,
  ],
  optics(v) {
    const A = v.angulo * D2R,
      b = 2 * 50 * Math.sin(A / 2),
      h = 50 * Math.cos(A / 2),
      poly = girar(
        [
          [-b / 2, -h / 3],
          [b / 2, -h / 3],
          [0, (2 * h) / 3],
        ],
        v.giro,
      );
    return [{ id: 'prisma', type: 'solid', main: true, polygon: poly, z: [AXIS - 22, AXIS + 22], n: v.material }];
  },
  readings(v) {
    const n = indice(v.material),
      A = v.angulo * D2R,
      s = n * Math.sin(A / 2);
    if (s >= 1)
      return [
        ['Índice n (589 nm)', num(n, 4)],
        ['Desvio mínimo', 'não existe (reflexão total)'],
      ];
    const thetaI = Math.asin(s);
    return [
      ['Índice n (589 nm)', num(n, 4)],
      ['Desvio mínimo', num((2 * thetaI - A) / D2R, 3) + '°'],
      ['Incidência no mínimo', num(thetaI / D2R, 3) + '°'],
      ['Giro para o mínimo', num(thetaI / D2R - v.angulo / 2, 3) + '°'],
    ];
  },
  model:
    'δmín = 2·arcsen(n·sen(A/2)) − A, com n(λ) pela fórmula de Cauchy; o azul desvia mais que o vermelho. Seção reta triangular com lados de 50 mm.',
  build(k, v) {
    const head = k.group([0, 0, 0]);
    head.rotation.z = -v.giro * D2R;
    pedestal(k, 28, { round: true });
    k.cylinder(34, 10, aco.holder, { at: [0, 0, 33], look: 'metal', to: head });
    transferidor(k, 33, 38.1, head);
    const A = v.angulo * D2R,
      b = 2 * 50 * Math.sin(A / 2),
      h = 50 * Math.cos(A / 2);
    k.prism(
      [
        [-b / 2, -h / 3],
        [b / 2, -h / 3],
        [0, (2 * h) / 3],
      ],
      44,
      MATERIAIS[v.material].cor,
      { at: [0, 0, AXIS], look: 'glass', opacity: 0.4, to: head },
    );
  },
};

function poligonoBloco(forma) {
  if (forma === 'retangulo')
    return [
      [-30, -20],
      [30, -20],
      [30, 20],
      [-30, 20],
    ];
  if (forma === 'placa')
    return [
      [-4, -35],
      [4, -35],
      [4, 35],
      [-4, 35],
    ];
  const R = 40,
    N = 64,
    poly = [];
  for (let i = 0; i <= N; i++) {
    const a = Math.PI / 2 + (Math.PI * i) / N;
    poly.push([R * Math.cos(a), R * Math.sin(a)]);
  }
  return poly;
}
const bloco = {
  id: 'opt-bloco',
  name: 'Bloco de vidro',
  words: ['bloco', 'semicilindro', 'snell', 'refração', 'ângulo crítico', 'reflexão total', 'placa', 'transferidor'],
  icon: 'M4 18a8 8 0 0 1 16 0zM12 18V4M12 10l6-4',
  params: [
    {
      key: 'forma',
      label: 'Forma',
      options: [
        ['semicilindro', 'Semicilindro'],
        ['retangulo', 'Bloco retangular'],
        ['placa', 'Placa de faces paralelas'],
      ],
      value: 'semicilindro',
    },
    materialParam('acrilico'),
    giroParam,
  ],
  optics: (v) => [
    {
      id: 'bloco',
      type: 'solid',
      main: true,
      polygon: girar(poligonoBloco(v.forma), v.giro),
      z: [AXIS - 12, AXIS + 12],
      n: v.material,
      smooth: v.forma === 'semicilindro',
    },
  ],
  readings(v) {
    const n = indice(v.material);
    return [
      ['Índice n (589 nm)', num(n, 4)],
      ['Ângulo crítico', n > 1 ? num(Math.asin(1 / n) / D2R, 3) + '°' : '—'],
      ['Lei de Snell', 'n₁ sen θ₁ = n₂ sen θ₂'],
    ];
  },
  model:
    'Snell: n₁ sen θ₁ = n₂ sen θ₂; reflexão total quando sen θ > 1/n. No semicilindro, o raio entra pelo centro da face curva e não desvia.',
  build(k, v) {
    const head = k.group([0, 0, 0]);
    head.rotation.z = -v.giro * D2R;
    pedestal(k, 38, { round: true });
    k.cylinder(58, 10, aco.holder, { at: [0, 0, 43], look: 'metal', to: head });
    transferidor(k, 56, 48.1, head);
    k.prism(poligonoBloco(v.forma), 24, MATERIAIS[v.material].cor, {
      at: [0, 0, AXIS],
      look: 'glass',
      opacity: 0.42,
      to: head,
    });
  },
};

/* ---------- Bancada ---------- */

const mesa = {
  id: 'opt-mesa',
  name: 'Mesa óptica',
  words: ['mesa', 'bancada', 'breadboard', 'furos', 'base'],
  icon: 'M3 8h18v4H3zM6 12v7M18 12v7M7 10h.01M12 10h.01M17 10h.01',
  locked: true,
  params: [
    { key: 'largura', label: 'Largura', unit: 'mm', min: 200, max: 400, step: 50, value: 400 },
    { key: 'profundidade', label: 'Profundidade', unit: 'mm', min: 200, max: 400, step: 50, value: 300 },
  ],
  readings: (v) => [
    ['Dimensões', `${num(v.largura)} × ${num(v.profundidade)} mm`],
    [
      'Furos',
      `${num((2 * Math.floor((v.largura / 2 - 12) / 25) + 1) * (2 * Math.floor((v.profundidade / 2 - 12) / 25) + 1))} (M6, a cada 25 mm)`,
    ],
  ],
  model:
    'Mesa óptica com furos roscados a cada 25 mm, de tamanho real, para prender as peças na altura do eixo óptico.',
  build(k, v) {
    const W = v.largura,
      D = v.profundidade;
    // Corpo principal da mesa rebaixado sob a chapa superior (z = -8..-2.4) para abrir cavidade real nos furos.
    k.box(W, D, 5.6, '#7f8b9e', { at: [0, 0, -5.2], look: 'metal', round: 1.2 });
    // Laterais finas fechando o perímetro de z = -2.4 até z = 0.
    k.box(W, 3, 2.5, '#8d99ab', { at: [0, D / 2 - 1.5, -1.25], look: 'metal', round: 0.4 });
    k.box(W, 3, 2.5, '#8d99ab', { at: [0, -D / 2 + 1.5, -1.25], look: 'metal', round: 0.4 });
    k.box(3, D - 6, 2.5, '#8d99ab', { at: [W / 2 - 1.5, 0, -1.25], look: 'metal', round: 0.4 });
    k.box(3, D - 6, 2.5, '#8d99ab', { at: [-W / 2 + 1.5, 0, -1.25], look: 'metal', round: 0.4 });
    const kx = Math.floor((W / 2 - 12) / 25) * 25,
      ky = Math.floor((D / 2 - 12) / 25) * 25;
    const plate = k.panel(
      W,
      D,
      (ctx, w, h) => {
        // Chapa superior em aço inox escovado horizontal.
        const bg = ctx.createLinearGradient(0, 0, w, h);
        bg.addColorStop(0, '#b5c0cf');
        bg.addColorStop(0.5, '#a6b2c2');
        bg.addColorStop(1, '#b1bccb');
        ctx.fillStyle = bg;
        ctx.fillRect(0, 0, w, h);
        let seed = 9182;
        const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
        for (let y = 0; y < h; y += 2) {
          ctx.fillStyle = rand() > 0.5 ? 'rgba(255,255,255,0.06)' : 'rgba(25,35,50,0.05)';
          ctx.fillRect(0, y, w, 1);
        }
        ctx.strokeStyle = 'rgba(255,255,255,0.28)';
        ctx.lineWidth = 2;
        ctx.strokeRect(2, 2, w - 4, h - 4);
      },
      { flat: true, density: 2, lit: true, metalness: 0.32, roughness: 0.44 },
    );
    // A textura só dá acabamento ao aço. Cada abertura compartilha o contorno do chanfro.
    const { T } = k;
    const outline = new T.Shape();
    outline.moveTo(-W / 2, -D / 2);
    outline.lineTo(W / 2, -D / 2);
    outline.lineTo(W / 2, D / 2);
    outline.lineTo(-W / 2, D / 2);
    outline.closePath();
    const coords = [];
    const radius = 4,
      sides = 24;
    for (let x = -kx; x <= kx; x += 25) {
      for (let y = -ky; y <= ky; y += 25) {
        coords.push([x, y]);
        outline.holes.push(new T.Path().absarc(x, y, radius, 0, Math.PI * 2, true));
      }
    }
    const top = new T.ShapeGeometry(outline, sides / 2);
    const { position, uv } = top.attributes;
    for (let i = 0; i < position.count; i++) uv.setXY(i, position.getX(i) / W + 0.5, position.getY(i) / D + 0.5);
    plate.geometry.dispose();
    plate.geometry = top;
    plate.material.polygonOffset = false;

    const bevelGeo = new T.CylinderGeometry(radius, 3, 0.55, sides, 1, true).rotateX(Math.PI / 2);
    const bevelMat = new k.T.MeshStandardMaterial({
      color: '#526075',
      metalness: 0.65,
      roughness: 0.35,
      envMapIntensity: 0.35,
      side: k.T.DoubleSide,
    });
    const bevels = new k.T.InstancedMesh(bevelGeo, bevelMat, coords.length);
    bevels.receiveShadow = true;
    const threadGeo = new T.CylinderGeometry(3, 3, 2, sides, 1, true).rotateX(Math.PI / 2);
    const threadMat = new k.T.MeshStandardMaterial({
      color: '#0e141f',
      metalness: 0.1,
      roughness: 0.92,
      envMapIntensity: 0.05,
      side: k.T.DoubleSide,
    });
    const threads = new k.T.InstancedMesh(threadGeo, threadMat, coords.length);
    // Fundo escuro dentro da cavidade (sem brilho de envMap) para dar sensação real de furo profundo.
    k.box(W - 6, D - 6, 0.4, '#0c111a', { at: [0, 0, -2.5], look: 'flat', castShadow: false, receiveShadow: false });
    const m = new k.T.Matrix4();
    coords.forEach(([x, y], i) => {
      m.makeTranslation(x, y, -0.275);
      bevels.setMatrixAt(i, m);
      m.makeTranslation(x, y, -1.55);
      threads.setMatrixAt(i, m);
    });
    bevels.instanceMatrix.needsUpdate = true;
    threads.instanceMatrix.needsUpdate = true;
    k.root.add(bevels, threads);
  },
};

const trilho = {
  id: 'opt-trilho',
  name: 'Trilho óptico',
  words: ['trilho', 'régua', 'banco óptico', 'milímetros', 'bancada'],
  icon: 'M2 10h20v5H2zM5 10v3M9 10v2M13 10v3M17 10v2',
  locked: true,
  params: [{ key: 'comprimento', label: 'Comprimento', unit: 'mm', min: 200, max: 400, step: 50, value: 400 }],
  readings: (v) => [
    ['Comprimento', num(v.comprimento) + ' mm'],
    ['Graduação', '1 mm; números a cada 50 mm'],
  ],
  model:
    'Trilho com régua em milímetros: marcas curtas a cada 10 mm e longas, numeradas, a cada 50 mm. O zero fica na extremidade esquerda.',
  build(k, v) {
    const L = v.comprimento;
    k.box(L, 50, 11, '#b9c3d1', { at: [0, 0, -5.5], look: 'metal', round: 1 });
    k.box(L - 4, 6, 0.4, '#232b39', { at: [0, 0, 0.0] });
    k.panel(
      L,
      10,
      (ctx, w, h) => {
        const sc = w / L;
        ctx.fillStyle = '#172338';
        ctx.strokeStyle = '#172338';
        ctx.textAlign = 'center';
        ctx.font = `700 ${h * 0.42}px system-ui, sans-serif`;
        for (let m = 0; m <= L; m += 10) {
          const big = m % 50 === 0;
          ctx.lineWidth = big ? 2.4 : 1.2;
          ctx.beginPath();
          ctx.moveTo(m * sc, 0);
          ctx.lineTo(m * sc, h * (big ? 0.34 : 0.2));
          ctx.stroke();
          if (big) ctx.fillText(String(m), Math.min(Math.max(m * sc, 16), w - 16), h * 0.78);
        }
      },
      { at: [0, -25.1, -5.5], density: 3, background: '#e9eef5' },
    );
  },
};

/* ---------- Cenas ---------- */

/** Duas mesas de 400 × 400 mm lado a lado (o verificador limita cada peça a 420 mm); furos alinhados a múltiplos de 25. */
const bancada = (part) => {
  for (const x of [-200, 200]) part('opt-mesa', { x, params: { largura: 400, profundidade: 400 }, locked: true });
};
const polar = (cx, cy, dist, ang) => [cx + dist * Math.cos(ang * D2R), cy + dist * Math.sin(ang * D2R)];

const cenaReflexao = {
  id: 'opt-cena-reflexao',
  name: 'Como o espelho desvia a luz',
  hint: 'Giro duplica o desvio',
  build({ part, pin, step }) {
    bancada(part);
    const laser = part('opt-laser', { x: -320, name: 'Laser' });
    const m = part('opt-espelho', { x: -100, params: { giro: 20 }, name: 'Espelho' });
    const telas = [];
    for (const theta of [20, 50]) {
      const alfa = 180 - 2 * theta,
        [x, y] = polar(-100, 0, 200, alfa);
      telas.push(part('opt-anteparo', { x, y, turn: -alfa, name: `Anteparo ${theta}°` }));
    }
    const camMontagem = { turn: -25, tilt: 42, zoom: 92, pan: [0.14, 0] };
    const camAntes = { turn: -25, tilt: 38, zoom: 150, pan: [0.14, 0] };
    const camEspelho = { turn: -25, tilt: 42, zoom: 190, pan: [0.14, 0] };
    pin('Espelho: giro θ, desvio 2θ', m, [0, 0, 90], [60, -60], '#4053bb', [0]);
    step('Montagem refletora', camMontagem, [], {
      badge: 'θᵢ = θᵣ',
      note: 'O raio incidente e o refletido ficam em lados opostos da normal ao espelho.',
    });
    step('Antes: feixe refletido', camAntes, [], {
      badge: 'θᵢ = θᵣ = 20°',
      focus: [laser, m, ...telas],
      note: 'O feixe chega ao anteparo de 20°; o anteparo de 50° ainda não recebe luz.',
    });
    step('Ação: espelho gira 30°', camEspelho, [[m, { giro: 50 }]], {
      badge: 'Giro: 20° → 50°',
      focus: [m],
      note: 'Ao girar o espelho, a normal também gira; o raio refletido muda o dobro do ângulo.',
    });
    step('Depois: feixe refletido', camAntes, [[m, { giro: 50 }]], {
      badge: 'Δθᵣ = 60°',
      focus: [laser, m, ...telas],
      note: 'Na mesma vista, a mancha passa ao outro anteparo: o raio refletido gira 60°, o dobro do espelho.',
    });
  },
};

const cenaSnell = {
  id: 'opt-cena-snell',
  name: 'Quando ocorre reflexão total',
  hint: 'Ângulo crítico no acrílico',
  build({ part, step }) {
    bancada(part);
    const laser = part('opt-laser', { x: -320, name: 'Laser' });
    const b = part('opt-bloco', { x: 0, params: { giro: 20 }, name: 'Semicilindro' });
    const telas = [];
    for (const d of [10.66, 90]) {
      const [x, y] = polar(0, 0, 190, d);
      telas.push(part('opt-anteparo', { x, y, turn: -d, name: `Anteparo ${num(d, 3)}°` }));
    }
    const camMontagem = { turn: -15, tilt: 40, zoom: 92 };
    const camComparacao = { turn: -15, tilt: 42, zoom: 145 };
    const camBloco = { turn: -15, tilt: 42, zoom: 190 };
    step('Luz no acrílico', camMontagem, [], {
      badge: 'n = 1,491',
      note: 'A luz entra pela face curva e chega à face plana por dentro do acrílico; acompanhe o raio até o anteparo.',
    });
    step('Abaixo do ângulo crítico', camComparacao, [], {
      badge: 'θc = 42,1°',
      focus: [laser, b, ...telas],
      note: 'A 20°, abaixo de θc, o raio atravessa a face plana e chega ao anteparo próximo.',
    });
    step('Incidência aumenta', camBloco, [[b, { giro: 45 }]], {
      badge: '20° → 45°',
      focus: [b],
      note: 'Gire o bloco até a incidência superar o ângulo crítico do acrílico.',
    });
    step('Reflexão total interna', camComparacao, [[b, { giro: 45 }]], {
      badge: '45° > 42,1°',
      focus: [laser, b, ...telas],
      note: 'A 45° supera θc: o feixe é refletido na face plana e segue até o anteparo de 90°.',
    });
  },
};

const cenaImagem = {
  id: 'opt-cena-imagem',
  name: 'Como a distância muda a imagem',
  hint: 'Imagem real em uma lente',
  build({ part, step }) {
    bancada(part);
    const o = part('opt-objeto', { x: -202, params: { altura: 15, abertura: 7 }, name: 'Objeto' });
    const l = part('opt-lente', { x: 0, params: { f: 100, diametro: 50 }, name: 'Lente f = 100 mm' });
    const tela = part('opt-anteparo', {
      x: 200,
      name: 'Anteparo',
      params: { ampliacao: 2, grade: true },
    });
    const camMontagem = { turn: -25, tilt: 42, zoom: 92 };
    const camAula = { turn: -62, tilt: 62, zoom: 165, pan: [0.02, -0.04] };
    step('Objeto, lente e tela', camMontagem, [], {
      badge: 'f = 100 mm',
      note: 'A lente convergente projeta uma imagem real no anteparo; a posição do objeto muda onde ela se forma.',
    });
    step('Objeto em 2f', camAula, [], {
      badge: 'p = 200 mm · m ≈ −1',
      focus: [o, l, tela],
      note: 'Em p = 2f, a imagem se forma a 2f depois da lente: veja na tela a seta invertida, do mesmo tamanho.',
    });
    step(
      'Objeto entre f e 2f',
      camAula,
      [
        [o, { deslocamento: -50 }],
        [l, { deslocamento: -100 }],
      ],
      {
        badge: 'p = 150 mm · m ≈ −2',
        focus: [o, l, tela],
        note: 'Lente e objeto recuam no trilho: q = 300 mm, e a imagem cai de novo na tela, invertida e com o dobro do tamanho.',
      },
    );
    step(
      'Objeto além de 2f',
      camAula,
      [
        [o, { deslocamento: -50 }],
        [l, { deslocamento: 50 }],
      ],
      {
        badge: 'p = 300 mm · m ≈ −0,5',
        focus: [o, l, tela],
        note: 'Agora a lente avança até 150 mm da tela: a imagem segue nítida e invertida, com metade do tamanho.',
      },
    );
  },
};

const cenaPrisma = {
  id: 'opt-cena-prisma',
  name: 'Como o prisma separa as cores',
  hint: 'Índice muda o desvio',
  build({ part, pin, step }) {
    bancada(part);
    part('opt-luz-branca', { x: -340, y: 130, params: { raios: 3, largura: 3 }, name: 'Luz branca' });
    const p = part('opt-prisma', { x: -250, y: 130, params: { giro: 24 }, name: 'Prisma' });
    const [x, y] = polar(-250, 130, 400, -45.5);
    // Tela 1,5× maior (o lift negativo mantém o centro no eixo óptico) para comparar os espectros inteiros.
    const tela = part('opt-anteparo', { x, y, turn: 45.5, size: 120, lift: -30, name: 'Anteparo', params: { ampliacao: 3 } });
    const camMontagem = { turn: -10, tilt: 42, zoom: 90 };
    const camComparacao = { turn: -112, tilt: 66, zoom: 240, pan: [-0.34, 0.17] };
    pin('Prisma', p, [0, 0, 90], [-50, -60], '#4053bb', [0]);
    step('Luz branca no prisma', camMontagem, [], {
      badge: '7 cores',
      note: 'O prisma refrata cada comprimento de onda por um ângulo diferente e forma um espectro.',
    });
    step('Antes: espectro no BK7', camComparacao, [], {
      badge: 'n = 1,517',
      focus: [p, tela],
      note: 'Na tela, observe as manchas coloridas separadas: o BK7 desvia cada cor por um ângulo diferente.',
    });
    step('Depois: espectro no flint', camComparacao, [[p, { material: 'flint', giro: 24 }]], {
      badge: 'n = 1,62',
      focus: [p, tela],
      note: 'Na mesma tela, o flint espalha mais as cores: compare a distância entre as manchas com o BK7.',
    });
  },
};

const cenaTelescopio = {
  id: 'opt-cena-telescopio',
  name: 'Como funciona o telescópio de Kepler',
  hint: 'Lentes deixam o feixe afocal',
  build({ part, pin, step }) {
    bancada(part);
    part('opt-laser', { x: -320, params: { raios: 9 }, name: 'Feixe paralelo' });
    const l1 = part('opt-lente', { x: -100, params: { f: 50, diametro: 30 }, name: 'Objetiva' });
    const l2 = part('opt-lente', { x: -25, params: { f: 25, diametro: 30 }, name: 'Ocular' });
    const tela = part('opt-anteparo', { x: 100, name: 'Anteparo', params: { ampliacao: 3, grade: true } });
    const camMontagem = { turn: -15, tilt: 40, zoom: 90 };
    const camSaida = { turn: -48, tilt: 55, zoom: 220, pan: [0, 0.05] };
    pin('Objetiva', l1, [0, 0, 90], [-30, -55], '#4053bb', [0]);
    pin('Ocular', l2, [0, 0, 90], [30, -55], '#4053bb', [0]);
    step('Duas lentes de Kepler', camMontagem, [], {
      badge: 'L = f₁ + f₂ = 75 mm',
      note: 'A objetiva e a ocular ficam separadas pela soma das distâncias focais.',
    });
    step('Antes: saída paralela', camSaida, [], {
      badge: 'Aumento angular = 2×',
      focus: [l1, l2, tela],
      note: 'Com 75 mm entre as lentes, o feixe sai paralelo e com metade da largura: veja os pontos juntos na tela.',
    });
    step('Ação: ocular 15 mm mais perto', camSaida, [[l2, { deslocamento: -15 }]], {
      badge: 'L = 60 mm < 75 mm',
      focus: [l1, l2, tela],
      note: 'Com 60 mm, o feixe sai divergente (fora da condição afocal): os pontos se espalham na tela.',
    });
  },
};

export default {
  groups: [
    { name: 'Fontes', parts: [laser, luzBranca, objeto] },
    { name: 'Lentes e espelhos', parts: [lente, lenteEspessa, espelho, espelhoCurvo, divisor] },
    { name: 'Prismas e blocos', parts: [prisma, bloco] },
    { name: 'Bancada', parts: [mesa, trilho] },
  ],
  scenes: [cenaReflexao, cenaSnell, cenaImagem, cenaPrisma, cenaTelescopio],
};
