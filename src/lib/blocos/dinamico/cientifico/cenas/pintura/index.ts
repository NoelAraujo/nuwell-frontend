import type { DesenharCena } from '../../contrato';
import { comAlfa, frac, ruido, suaveEntre } from '../comum';

/*
 * Grupo "pintura": cinco fundos de ateliê em Canvas 2D.
 * Canvas lógico 1000 × 600; t em segundos (já multiplicado pela velocidade).
 * Tudo é função pura de t (tabelas constantes calculadas uma vez; sem Math.random).
 * O centro (20–80 % × 30–70 %) fica livre para títulos.
 */

type Quadro = Parameters<DesenharCena>[1];
type Ctx = CanvasRenderingContext2D;
/** Bézier quadrática: x0, y0, controle x, controle y, x1, y1. */
type Bez = readonly [number, number, number, number, number, number];

const TAU = Math.PI * 2;
const N_BEZ = 20;

// ---------------------------------------------------------------------------
// Auxiliares
// ---------------------------------------------------------------------------

function iniciar(ctx: Ctx, q: Quadro): void {
  ctx.save();
  ctx.scale(q.largura / 1000, q.altura / 600);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.setLineDash([]);
}

/** Ponto, normal e ângulo da tangente; objeto reaproveitado (ler logo após a chamada). */
const P = { x: 0, y: 0, nx: 0, ny: 0, a: 0 };
function pontoBez(b: Bez, u: number): typeof P {
  const v = 1 - u;
  P.x = v * v * b[0] + 2 * v * u * b[2] + u * u * b[4];
  P.y = v * v * b[1] + 2 * v * u * b[3] + u * u * b[5];
  const dx = 2 * v * (b[2] - b[0]) + 2 * u * (b[4] - b[2]);
  const dy = 2 * v * (b[3] - b[1]) + 2 * u * (b[5] - b[3]);
  const l = Math.hypot(dx, dy) || 1;
  P.nx = -dy / l;
  P.ny = dx / l;
  P.a = Math.atan2(dy, dx);
  return P;
}

/** Acrescenta ao caminho atual a curva de u0 a u1, deslocada `off` na normal. */
function linhaBez(ctx: Ctx, b: Bez, u0: number, u1: number, off: number, abre = 0): void {
  for (let k = 0; k <= N_BEZ; k++) {
    const u = u0 + ((u1 - u0) * k) / N_BEZ;
    const p = pontoBez(b, u);
    const e = off * (1 + abre * (2 * u - 1) * (2 * u - 1));
    ctx.lineTo(p.x + p.nx * e, p.y + p.ny * e);
  }
}

function balancar(b: Bez, t: number, i: number, amp: number): Bez {
  return [
    b[0],
    b[1],
    b[2] + amp * Math.sin((TAU * t) / 11 + i * 1.3),
    b[3] + amp * 0.7 * Math.sin((TAU * t) / 13 + i * 1.7),
    b[4],
    b[5],
  ];
}

interface Gesto {
  ate: number;
  alfa: number;
  mao: number;
  erguer: number;
}
/** Gesto cíclico: pinta até `ate`, a ferramenta se ergue e a marca some antes de recomeçar. */
function gesto(t: number, periodo: number, fase: number): Gesto {
  const p = frac(t / periodo + fase);
  return {
    ate: suaveEntre(0, 0.75, p),
    alfa: 1 - suaveEntre(0.82, 1, p),
    mao: suaveEntre(0, 0.06, p) * (1 - suaveEntre(0.8, 0.92, p)),
    erguer: suaveEntre(0.75, 0.92, p),
  };
}

/** Pincelada com corpo translúcido e cerdas individuais (algumas secas, tracejadas). */
function tracoCerdas(ctx: Ctx, b: Bez, w: number, cor: string, ate: number, alfa: number, s: number): void {
  if (ate <= 0.01 || alfa <= 0.01) return;
  ctx.beginPath();
  linhaBez(ctx, b, 0, ate, 0);
  ctx.strokeStyle = comAlfa(cor, alfa * 0.16);
  ctx.lineWidth = w * 0.9;
  ctx.stroke();
  const nc = 9;
  for (let c = 0; c < nc; c++) {
    const r1 = ruido(s * 13 + c);
    const r2 = ruido(s * 7 + c * 3.1);
    const r3 = ruido(s * 5 + c * 1.9);
    const u0 = r1 * 0.07;
    const u1 = ate * (1 - r2 * 0.16);
    if (u1 <= u0) continue;
    ctx.setLineDash(r3 > 0.62 ? [18 + 40 * r1, 4 + 10 * r2] : []);
    ctx.lineWidth = (w / nc) * (0.7 + r3);
    ctx.strokeStyle = comAlfa(cor, alfa * (0.3 + 0.45 * r2));
    ctx.beginPath();
    linhaBez(ctx, b, u0, u1, (c / (nc - 1) - 0.5) * w, 0.12);
    ctx.stroke();
  }
  ctx.setLineDash([]);
}

/** Pincel com a ponta em (x, y); o cabo segue na direção `ang`. */
function pincel(
  ctx: Ctx,
  x: number,
  y: number,
  ang: number,
  comp: number,
  tinta: string,
  madeira: string,
  alfa: number,
): void {
  if (alfa <= 0.01) return;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(ang);
  ctx.globalAlpha = alfa;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.quadraticCurveTo(7, -8, 24, -6.5);
  ctx.lineTo(24, 6.5);
  ctx.quadraticCurveTo(7, 8, 0, 0);
  ctx.fillStyle = comAlfa(tinta, 0.85);
  ctx.fill();
  ctx.beginPath();
  for (let k = -1; k <= 1; k++) {
    ctx.moveTo(5, k);
    ctx.lineTo(22, k * 4);
  }
  ctx.strokeStyle = comAlfa(madeira, 0.45);
  ctx.lineWidth = 0.8;
  ctx.stroke();
  ctx.beginPath();
  ctx.rect(24, -6.5, 18, 13);
  ctx.fillStyle = comAlfa(madeira, 0.18);
  ctx.fill();
  ctx.moveTo(30, -6.5);
  ctx.lineTo(30, 6.5);
  ctx.moveTo(36, -6.5);
  ctx.lineTo(36, 6.5);
  ctx.strokeStyle = comAlfa(madeira, 0.8);
  ctx.lineWidth = 1.3;
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(42, -5.5);
  ctx.lineTo(comp - 8, -3.2);
  ctx.quadraticCurveTo(comp, 0, comp - 8, 3.2);
  ctx.lineTo(42, 5.5);
  ctx.closePath();
  ctx.fillStyle = comAlfa(madeira, 0.4);
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

/** Contorno orgânico fechado; `vieira` acrescenta recortes de couve-flor (marcas de aquarela). */
function caminhoBolha(
  ctx: Ctx,
  cx: number,
  cy: number,
  r: number,
  s: number,
  ph: number,
  rug: number,
  vieira = 0,
): void {
  ctx.beginPath();
  for (let i = 0; i < 48; i++) {
    const a = (i / 48) * TAU;
    const k =
      1 +
      rug *
        (0.55 * Math.sin(3 * a + s * 7 + ph) +
          0.3 * Math.sin(5 * a + s * 13 - ph * 0.7) +
          0.15 * Math.sin(11 * a + s * 3 + ph * 1.3)) +
      vieira * Math.abs(Math.sin(4.5 * a + s));
    ctx.lineTo(cx + Math.cos(a) * r * k, cy + Math.sin(a) * r * k);
  }
  ctx.closePath();
}

// ---------------------------------------------------------------------------
// 1. Pinceladas
// ---------------------------------------------------------------------------

const TRACOS: ReadonlyArray<readonly [Bez, number, number]> = [
  [[-20, 95, 150, 20, 330, 70], 46, 0],
  [[25, 178, 110, 120, 215, 38], 28, 2],
  [[640, 40, 800, 105, 1015, 52], 40, 1],
  [[955, 125, 895, 300, 965, 480], 34, 3],
  [[705, 565, 845, 500, 1015, 560], 50, 0],
  [[-15, 505, 150, 590, 330, 548], 44, 1],
  [[62, 235, 18, 350, 72, 470], 28, 3],
];
const VIVO: Bez = [350, 572, 500, 528, 675, 566];

const pinceladas: DesenharCena = (ctx, q) => {
  iniciar(ctx, q);
  const m = q.cores.manchas;
  TRACOS.forEach(([base, w, c], i) => {
    const b = balancar(base, q.t, i, 14);
    tracoCerdas(ctx, b, w, m[c], 1, 0.9, i + 1);
    const p = pontoBez(b, 1);
    const ex = p.x;
    const ey = p.y;
    const a = p.a;
    ctx.beginPath();
    for (let k = 0; k < 3; k++) {
      const d = 10 + ruido(i * 9 + k) * 24;
      const aa = a + (ruido(i * 4 + k) - 0.5) * 1.3;
      const r = 1.5 + ruido(i * 2 + k) * 2.5;
      ctx.moveTo(ex + Math.cos(aa) * d + r, ey + Math.sin(aa) * d);
      ctx.arc(ex + Math.cos(aa) * d, ey + Math.sin(aa) * d, r, 0, TAU);
    }
    ctx.fillStyle = comAlfa(m[c], 0.55);
    ctx.fill();
  });
  const g = gesto(q.t, 10, 0.55);
  tracoCerdas(ctx, VIVO, 30, m[2], g.ate, g.alfa * 0.95, 21);
  const p = pontoBez(VIVO, g.ate);
  const ang = -1.05 + 0.08 * Math.sin(q.t * 1.3);
  const sobe = 40 * g.erguer;
  pincel(ctx, p.x + Math.cos(ang) * sobe, p.y + Math.sin(ang) * sobe, ang, 160, m[2], m[3], g.mao);
  ctx.restore();
};

// ---------------------------------------------------------------------------
// 2. Aquarela
// ---------------------------------------------------------------------------

function borda(x: number, base: number, amp: number, s: number, ph: number): number {
  return (
    base +
    amp *
      (0.55 * Math.sin(x * 0.0105 + s * 2.1 + ph) +
        0.3 * Math.sin(x * 0.027 + s * 5.3 - ph * 1.4) +
        0.15 * Math.sin(x * 0.071 + s * 1.7 + ph * 0.6))
  );
}

function tracarBorda(ctx: Ctx, base: number, amp: number, s: number, ph: number, dy: number): void {
  for (let x = -10; x <= 1010; x += 20) ctx.lineTo(x, borda(x, base, amp, s, ph) + dy);
}

/** Faixa lavada (céu ou colina) com margem de pigmento acumulado na borda. */
function lavagem(
  ctx: Ctx,
  base: number,
  amp: number,
  s: number,
  ph: number,
  cima: boolean,
  cor: string,
  alfa: number,
): void {
  const y0 = cima ? -10 : 610;
  ctx.beginPath();
  ctx.moveTo(-10, y0);
  tracarBorda(ctx, base, amp, s, ph, 0);
  ctx.lineTo(1010, y0);
  ctx.closePath();
  ctx.fillStyle = comAlfa(cor, alfa);
  ctx.fill();
  ctx.beginPath();
  tracarBorda(ctx, base, amp, s, ph, 0);
  ctx.strokeStyle = comAlfa(cor, alfa * 2.8);
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.beginPath();
  tracarBorda(ctx, base, amp, s, ph, cima ? -4 : 4);
  ctx.strokeStyle = comAlfa(cor, alfa * 0.9);
  ctx.lineWidth = 3;
  ctx.stroke();
}

function lavaBolha(
  ctx: Ctx,
  cx: number,
  cy: number,
  r: number,
  s: number,
  ph: number,
  cor: string,
  alfa: number,
): void {
  caminhoBolha(ctx, cx, cy, r, s, ph, 0.13);
  ctx.fillStyle = comAlfa(cor, alfa);
  ctx.fill();
  ctx.strokeStyle = comAlfa(cor, alfa * 2.8);
  ctx.lineWidth = 1.5;
  ctx.stroke();
  caminhoBolha(ctx, cx, cy, r * 0.93, s, ph, 0.13);
  ctx.strokeStyle = comAlfa(cor, alfa * 0.9);
  ctx.lineWidth = 3;
  ctx.stroke();
}

const MANCHAS_AQ: ReadonlyArray<readonly [number, number, number, number]> = [
  [55, 300, 75, 2],
  [92, 362, 48, 0],
  [950, 300, 80, 1],
  [912, 365, 46, 3],
  [850, 110, 48, 0],
  [864, 100, 32, 2],
];
const FLORES_AQ: ReadonlyArray<readonly [number, number, number, number]> = [
  [62, 282, 24, 2],
  [944, 328, 28, 1],
  [820, 530, 20, 0],
];
const ESCORRIDOS = [70, 190, 640, 760, 905];

const aquarela: DesenharCena = (ctx, q) => {
  iniciar(ctx, q);
  const m = q.cores.manchas;
  const t = q.t;
  const ph = (TAU * t) / 13;
  lavagem(ctx, 100, 28, 1, ph, true, m[1], 0.12);
  lavagem(ctx, 58, 22, 2, -ph * 0.8, true, m[3], 0.1);
  ESCORRIDOS.forEach((x, i) => {
    const y0 = borda(x, 100, 28, 1, ph);
    const len = 22 + 16 * ruido(i + 1) + 8 * Math.sin((TAU * t) / 9 + i);
    ctx.beginPath();
    ctx.moveTo(x, y0 - 4);
    ctx.quadraticCurveTo(x + 1, y0 + len * 0.6, x + 1.5, y0 + len);
    ctx.strokeStyle = comAlfa(m[1], 0.25);
    ctx.lineWidth = 2.6;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(x + 1.5, y0 + len + 2, 3.2, 0, TAU);
    ctx.fillStyle = comAlfa(m[1], 0.32);
    ctx.fill();
  });
  lavagem(ctx, 470, 30, 3, ph * 0.7, false, m[2], 0.1);
  lavagem(ctx, 510, 24, 4, -ph * 0.6, false, m[0], 0.12);
  lavagem(ctx, 552, 16, 5, ph * 0.9, false, m[1], 0.14);
  // Esboço a lápis fixo: a lavagem escorre em relação a ele.
  ctx.beginPath();
  tracarBorda(ctx, 478, 30, 3, 0.4, 0);
  ctx.strokeStyle = comAlfa(m[3], 0.22);
  ctx.lineWidth = 0.9;
  ctx.stroke();
  MANCHAS_AQ.forEach(([x, y, r, c], i) => {
    const dx = 6 * Math.sin((TAU * t) / 12 + i * 1.9);
    const dy = 4 * Math.sin((TAU * t) / 15 + i * 2.3);
    lavaBolha(ctx, x + dx, y + dy, r * (1 + 0.04 * Math.sin((TAU * t) / 10 + i)), i + 1, ph + i, m[c], 0.13);
  });
  FLORES_AQ.forEach(([x, y, r, c], i) => {
    caminhoBolha(ctx, x, y, r * (1 + 0.05 * Math.sin((TAU * t) / 8 + i * 2)), i + 9, ph * 0.5, 0.06, 0.14);
    ctx.fillStyle = comAlfa(q.cores.fundo, 0.3);
    ctx.fill();
    ctx.strokeStyle = comAlfa(m[c], 0.38);
    ctx.lineWidth = 1.3;
    ctx.stroke();
  });
  ctx.restore();
};

// ---------------------------------------------------------------------------
// 3. Mistura de pigmentos
// ---------------------------------------------------------------------------

/** Faixa de espátula: área lisa entre duas bordas, com cristas nítidas. */
function faixa(ctx: Ctx, b: Bez, ate: number, w: number, off: number, cor: string, alfa: number): void {
  ctx.beginPath();
  linhaBez(ctx, b, 0, ate, off - w / 2);
  linhaBez(ctx, b, ate, 0, off + w / 2);
  ctx.closePath();
  ctx.fillStyle = comAlfa(cor, alfa);
  ctx.fill();
  ctx.strokeStyle = comAlfa(cor, alfa * 2);
  ctx.lineWidth = 1.2;
  ctx.stroke();
}

function espatula(ctx: Ctx, x: number, y: number, ang: number, madeira: string, alfa: number): void {
  if (alfa <= 0.01) return;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(ang);
  ctx.globalAlpha = alfa;
  ctx.strokeStyle = comAlfa(madeira, 0.8);
  ctx.lineWidth = 1.3;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.quadraticCurveTo(30, -17, 60, -4);
  ctx.lineTo(60, 4);
  ctx.quadraticCurveTo(30, 17, 0, 0);
  ctx.fillStyle = comAlfa(madeira, 0.22);
  ctx.fill();
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(60, 0);
  ctx.lineTo(76, -14);
  ctx.lineTo(92, -14);
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.lineWidth = 1.3;
  ctx.beginPath();
  ctx.moveTo(92, -20);
  ctx.lineTo(150, -20);
  ctx.quadraticCurveTo(160, -14, 150, -8);
  ctx.lineTo(92, -8);
  ctx.closePath();
  ctx.fillStyle = comAlfa(madeira, 0.4);
  ctx.fill();
  ctx.stroke();
  ctx.beginPath();
  ctx.rect(92, -21, 10, 14);
  ctx.fillStyle = comAlfa(madeira, 0.25);
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

const GOTAS_TOPO = [60, 150, 250, 700, 820, 930];
const BORRAO: Bez = [600, 548, 790, 592, 975, 505];

const misturaPigmentos: DesenharCena = (ctx, q) => {
  iniciar(ctx, q);
  const m = q.cores.manchas;
  const t = q.t;
  // Gotas escorrendo da borda superior.
  GOTAS_TOPO.forEach((x, i) => {
    const L = 30 + 40 * ruido(i + 3) + 14 * Math.sin((TAU * t) / 9 + i * 1.3);
    const w = 7 + 4 * ruido(i + 8);
    ctx.beginPath();
    ctx.moveTo(x - w / 2, -2);
    ctx.quadraticCurveTo(x - w * 0.3, L * 0.7, x - w * 0.6, L);
    ctx.arc(x, L, w * 0.6, Math.PI, 0, true);
    ctx.quadraticCurveTo(x + w * 0.3, L * 0.7, x + w / 2, -2);
    ctx.closePath();
    ctx.fillStyle = comAlfa(m[i % 4], 0.5);
    ctx.fill();
  });
  // Paleta de madeira com furo para o polegar.
  ctx.save();
  ctx.translate(150, 590);
  ctx.rotate(-0.12);
  ctx.beginPath();
  ctx.ellipse(0, 0, 260, 165, 0, 0, TAU);
  ctx.fillStyle = comAlfa(m[3], 0.1);
  ctx.fill();
  ctx.strokeStyle = comAlfa(m[3], 0.55);
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.save();
  ctx.clip();
  ctx.strokeStyle = comAlfa(m[3], 0.1);
  ctx.lineWidth = 1;
  for (let k = 0; k < 5; k++) {
    ctx.beginPath();
    ctx.ellipse(-60, 40, 120 + k * 28, 60 + k * 22, 0.1, Math.PI, TAU);
    ctx.stroke();
  }
  ctx.restore();
  ctx.beginPath();
  ctx.ellipse(170, -40, 22, 17, 0.3, 0, TAU);
  ctx.fillStyle = q.cores.fundo;
  ctx.fill();
  ctx.strokeStyle = comAlfa(m[3], 0.55);
  ctx.stroke();
  ctx.restore();
  // Montes de tinta pura e misturas (sobreposição translúcida).
  const montes: ReadonlyArray<readonly [number, number, number]> = [
    [30, 478, 0],
    [105, 455, 1],
    [190, 450, 2],
    [272, 468, 3],
  ];
  montes.forEach(([x, y, c], i) => {
    caminhoBolha(ctx, x, y, 17, i + 2, 0.4 * Math.sin((TAU * t) / 12 + i), 0.12);
    ctx.fillStyle = comAlfa(m[c], 0.72);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(x - 4, y - 4, 7, 3.6, 4.8);
    ctx.strokeStyle = comAlfa(q.cores.fundo, 0.5);
    ctx.lineWidth = 2;
    ctx.stroke();
  });
  const mistos: ReadonlyArray<readonly [number, number, number, number]> = [
    [75, 525, 0, 1],
    [195, 522, 1, 2],
  ];
  mistos.forEach(([x, y, a, b], i) => {
    const ph = (TAU * t) / 14 + i;
    caminhoBolha(ctx, x - 7, y, 22, i + 5, ph, 0.14);
    ctx.fillStyle = comAlfa(m[a], 0.38);
    ctx.fill();
    caminhoBolha(ctx, x + 7, y + 2, 21, i + 7, -ph, 0.14);
    ctx.fillStyle = comAlfa(m[b], 0.38);
    ctx.fill();
  });
  // Pincel mexendo a segunda mistura, com rastro em arco.
  const giro = (TAU * t) / 5;
  ctx.beginPath();
  ctx.arc(195, 522, 12, giro - 2.6, giro);
  ctx.strokeStyle = comAlfa(m[2], 0.55);
  ctx.lineWidth = 3;
  ctx.stroke();
  pincel(ctx, 195 + 12 * Math.cos(giro), 522 + 12 * Math.sin(giro), -0.95 + 0.06 * Math.sin(giro), 150, m[1], m[3], 1);
  // Espátula arrastando duas cores lado a lado.
  const g = gesto(t, 11, 0.5);
  if (g.ate > 0.01 && g.alfa > 0.01) {
    faixa(ctx, BORRAO, g.ate, 22, -7, m[0], 0.3 * g.alfa);
    faixa(ctx, BORRAO, g.ate, 22, 7, m[1], 0.3 * g.alfa);
    ctx.strokeStyle = comAlfa(m[3], 0.18 * g.alfa);
    ctx.lineWidth = 0.8;
    for (let k = 0; k < 5; k++) {
      ctx.beginPath();
      linhaBez(ctx, BORRAO, 0.02 + 0.05 * ruido(k), g.ate, (k - 2) * 6);
      ctx.stroke();
    }
  }
  const pe = pontoBez(BORRAO, g.ate);
  const angE = pe.a + Math.PI - 0.35;
  espatula(ctx, pe.x + Math.cos(angE) * 30 * g.erguer, pe.y - 30 * g.erguer, angE, m[3], g.mao);
  // Espiral de mistura com gotas orbitando.
  const rot = (TAU * t) / 16;
  for (let s = 0; s < 2; s++) {
    ctx.beginPath();
    for (let k = 0; k <= 60; k++) {
      const th = (k / 60) * 3.2 * Math.PI;
      const r = 6 + th * 7;
      const a = th + s * Math.PI + rot;
      ctx.lineTo(885 + Math.cos(a) * r, 280 + Math.sin(a) * r * 0.8);
    }
    ctx.strokeStyle = comAlfa(m[s], 0.4);
    ctx.lineWidth = 6;
    ctx.stroke();
    ctx.strokeStyle = comAlfa(m[s], 0.75);
    ctx.lineWidth = 1.2;
    ctx.stroke();
  }
  for (let k = 0; k < 4; k++) {
    const a = -rot * 0.6 + (k * TAU) / 4;
    const x = 885 + Math.cos(a) * 98;
    const y = 280 + Math.sin(a) * 80;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(a);
    ctx.beginPath();
    ctx.moveTo(0, -9);
    ctx.quadraticCurveTo(6, 0, 0, 5);
    ctx.quadraticCurveTo(-6, 0, 0, -9);
    ctx.fillStyle = comAlfa(m[k], 0.6);
    ctx.fill();
    ctx.restore();
  }
  ctx.restore();
};

// ---------------------------------------------------------------------------
// 4. Pontilhismo
// ---------------------------------------------------------------------------

interface Ponto {
  tx: number;
  ty: number;
  dx: number;
  dy: number;
  r: number;
  c: number;
  m: number;
  s: number;
}

const PERIODOS_PONTOS = [13, 11, 15, 12];

/** Motivos: 0 sol, 1 flor, 2 árvore, 3 mar com veleiro. Tabela constante. */
const PONTOS: readonly Ponto[] = (() => {
  const lista: Ponto[] = [];
  const add = (m: number, x: number, y: number, r: number, c: number): void => {
    const k = lista.length;
    const a = ruido(k * 1.7) * TAU;
    const d = 25 + ruido(k * 2.3) * 55;
    lista.push({ tx: x, ty: y, dx: Math.cos(a) * d, dy: Math.sin(a) * d, r, c, m, s: ruido(k * 3.1) });
  };
  const disco = (
    m: number,
    cx: number,
    cy: number,
    rx: number,
    ry: number,
    rot: number,
    n: number,
    cor: (i: number) => number,
    r: number,
  ): void => {
    for (let i = 0; i < n; i++) {
      const rr = Math.sqrt((i + 0.5) / n);
      const a = i * 2.39996;
      const lx = Math.cos(a) * rr * rx;
      const ly = Math.sin(a) * rr * ry;
      add(m, cx + lx * Math.cos(rot) - ly * Math.sin(rot), cy + lx * Math.sin(rot) + ly * Math.cos(rot), r, cor(i));
    }
  };
  disco(0, 115, 110, 48, 48, 0, 50, (i) => (i % 3 === 0 ? 2 : 1), 3.6);
  for (let k = 0; k < 12; k++) {
    const a = (k * TAU) / 12;
    for (let j = 0; j < 3; j++)
      add(0, 115 + Math.cos(a) * (62 + j * 14), 110 + Math.sin(a) * (62 + j * 14), 3.2 - j * 0.5, j % 2 ? 0 : 2);
  }
  for (let p = 0; p < 6; p++) {
    const a = (p * TAU) / 6 + 0.3;
    disco(1, 880 + Math.cos(a) * 36, 110 + Math.sin(a) * 36, 24, 11, a, 9, (i) => (i % 3 === 0 ? 1 : 0), 3.4);
  }
  disco(1, 880, 110, 12, 12, 0, 10, () => 2, 3.2);
  for (let k = 0; k < 9; k++) add(1, 882 + k * 2.6, 150 + k * 11, 2.8, 3);
  disco(1, 912, 205, 18, 7, -0.5, 7, (i) => (i % 2 ? 3 : 2), 2.8);
  disco(2, 85, 430, 42, 42, 0, 40, (i) => (i % 4 === 0 ? 1 : i % 2 ? 2 : 3), 3.5);
  disco(2, 140, 425, 46, 46, 1, 44, (i) => (i % 4 === 1 ? 1 : i % 2 ? 3 : 2), 3.5);
  disco(2, 110, 378, 40, 40, 2, 36, (i) => (i % 3 === 0 ? 1 : 2), 3.5);
  for (let k = 0; k < 12; k++) {
    add(2, 106, 474 + k * 10, 3, 3);
    add(2, 118, 479 + k * 10, 3, k % 3 === 0 ? 0 : 3);
  }
  for (let row = 0; row < 3; row++) {
    for (let k = 0; k < 19; k++) {
      add(3, 692 + k * 16 + row * 5, 532 + row * 22 + 7 * Math.sin(k * 0.8 + row), 3.3, (k + row) % 3 === 0 ? 1 : 0);
    }
  }
  for (let k = 0; k < 8; k++) add(3, 772 + k * 10, 512 + 4 * Math.sin((k / 7) * Math.PI), 3, 3);
  for (let r = 0; r < 7; r++) {
    const y = 445 + r * 9.5;
    const larg = ((y - 440) / 65) * 40;
    for (let x = 806; x <= 806 + larg; x += 9) add(3, x, y, 2.8, (r + Math.round(x)) % 2 ? 2 : 0);
  }
  return lista;
})();

const PERIMETRO = 2 * (968 + 568);

function pontoMoldura(s: number): [number, number] {
  const u = frac(s / PERIMETRO) * PERIMETRO;
  if (u < 968) return [16 + u, 16];
  if (u < 968 + 568) return [984, 16 + u - 968];
  if (u < 2 * 968 + 568) return [984 - (u - 968 - 568), 584];
  return [16, 584 - (u - 2 * 968 - 568)];
}

const pontilhismo: DesenharCena = (ctx, q) => {
  iniciar(ctx, q);
  const m = q.cores.manchas;
  const t = q.t;
  const ordem = PERIODOS_PONTOS.map((p) => 1 - 0.6 * (0.5 - 0.5 * Math.cos((TAU * t) / p)));
  for (let c = 0; c < 4; c++) {
    // Moldura pontilhada que desliza devagar.
    ctx.beginPath();
    for (let i = c; i < 128; i += 4) {
      const [x, y] = pontoMoldura(i * 24 + t * 10);
      ctx.moveTo(x + 2.4, y);
      ctx.arc(x, y, 2.4, 0, TAU);
    }
    ctx.fillStyle = comAlfa(m[c], 0.35);
    ctx.fill();
    ctx.beginPath();
    for (const p of PONTOS) {
      if (p.c !== c) continue;
      const kd = suaveEntre(0, 1, (ordem[p.m] - 0.3 * p.s) / 0.7);
      const x = p.tx + (1 - kd) * p.dx + 1.2 * Math.sin(t * 0.9 + p.s * TAU);
      const y = p.ty + (1 - kd) * p.dy + 1.2 * Math.cos(t * 0.8 + p.s * TAU);
      ctx.moveTo(x + p.r, y);
      ctx.arc(x, y, p.r, 0, TAU);
    }
    ctx.fillStyle = comAlfa(m[c], 0.85);
    ctx.fill();
  }
  ctx.restore();
};

// ---------------------------------------------------------------------------
// 5. Tela no cavalete
// ---------------------------------------------------------------------------

function quadroParede(ctx: Ctx, x: number, y: number, w: number, h: number, m: readonly string[], tipo: number): void {
  ctx.strokeStyle = comAlfa(m[3], 0.35);
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(x + 10, y);
  ctx.lineTo(x + w / 2, y - 18);
  ctx.lineTo(x + w - 10, y);
  ctx.stroke();
  ctx.save();
  ctx.beginPath();
  ctx.rect(x + 6, y + 6, w - 12, h - 12);
  ctx.clip();
  ctx.fillStyle = comAlfa(m[tipo ? 3 : 1], tipo ? 0.1 : 0.15);
  ctx.fill();
  ctx.beginPath();
  if (tipo) {
    ctx.ellipse(x + w / 2, y + h * 0.4, w * 0.18, h * 0.17, 0, 0, TAU);
    ctx.fillStyle = comAlfa(m[2], 0.32);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(x + w / 2, y + h, w * 0.38, h * 0.3, 0, Math.PI, TAU);
    ctx.fillStyle = comAlfa(m[0], 0.3);
  } else {
    ctx.moveTo(x, y + h * 0.7);
    ctx.quadraticCurveTo(x + w * 0.35, y + h * 0.4, x + w * 0.6, y + h * 0.65);
    ctx.quadraticCurveTo(x + w * 0.8, y + h * 0.8, x + w, y + h * 0.55);
    ctx.lineTo(x + w, y + h);
    ctx.lineTo(x, y + h);
    ctx.fillStyle = comAlfa(m[0], 0.3);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(x + w * 0.75, y + h * 0.3, 9, 0, TAU);
    ctx.fillStyle = comAlfa(m[2], 0.5);
  }
  ctx.fill();
  ctx.restore();
  ctx.strokeStyle = comAlfa(m[3], 0.5);
  ctx.lineWidth = 5;
  ctx.strokeRect(x, y, w, h);
  ctx.lineWidth = 1;
  ctx.strokeRect(x + 7, y + 7, w - 14, h - 14);
}

function tubo(
  ctx: Ctx,
  x: number,
  y: number,
  ang: number,
  comp: number,
  cor: string,
  contorno: string,
  gota: number,
): void {
  const h = 15;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(ang);
  ctx.beginPath();
  ctx.moveTo(0, -h * 0.8);
  ctx.lineTo(comp, -h);
  ctx.lineTo(comp + 10, -5);
  ctx.lineTo(comp + 10, 5);
  ctx.lineTo(comp, h);
  ctx.lineTo(0, h * 0.8);
  for (let k = 1; k < 6; k++) ctx.lineTo(k % 2 ? -4 : 0, h * 0.8 - (k * 1.6 * h) / 6);
  ctx.closePath();
  ctx.fillStyle = comAlfa(contorno, 0.12);
  ctx.fill();
  ctx.strokeStyle = comAlfa(contorno, 0.65);
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.beginPath();
  ctx.rect(comp * 0.3, -h * 0.82, comp * 0.45, h * 1.64);
  ctx.fillStyle = comAlfa(cor, 0.55);
  ctx.fill();
  ctx.stroke();
  if (gota > 0) {
    caminhoBolha(ctx, comp + 12 + 8 * gota, 2, 8 * gota, comp, gota, 0.1);
    ctx.fillStyle = comAlfa(cor, 0.7);
    ctx.fill();
  } else {
    ctx.beginPath();
    ctx.rect(comp + 10, -6, 14, 12);
    ctx.fillStyle = comAlfa(cor, 0.35);
    ctx.fill();
    ctx.moveTo(comp + 15, -6);
    ctx.lineTo(comp + 15, 6);
    ctx.moveTo(comp + 19, -6);
    ctx.lineTo(comp + 19, 6);
    ctx.stroke();
  }
  ctx.restore();
}

const NUVEM: Bez = [815, 232, 852, 200, 905, 226];
const GRAMA: Bez = [802, 412, 880, 392, 970, 416];

const telaPintura: DesenharCena = (ctx, q) => {
  iniciar(ctx, q);
  const m = q.cores.manchas;
  const t = q.t;
  const par = Math.sin((TAU * t) / 14);
  const parY = Math.cos((TAU * t) / 14);
  // Piso com tábuas em perspectiva.
  ctx.strokeStyle = comAlfa(m[3], 0.25);
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(0, 562);
  ctx.lineTo(1000, 562);
  for (let k = 0; k < 9; k++) {
    const x = k * 125 + par * 12;
    ctx.moveTo(x, 562);
    ctx.lineTo(x - 40, 600);
  }
  ctx.stroke();
  // Camada distante: quadros na parede.
  ctx.save();
  ctx.translate(par * 5, parY * 2);
  quadroParede(ctx, 55, 45, 125, 90, m, 0);
  quadroParede(ctx, 205, 32, 78, 104, m, 1);
  ctx.restore();
  // Camada média: cavalete com tela.
  ctx.save();
  ctx.translate(par * 10, 0);
  ctx.strokeStyle = comAlfa(m[3], 0.45);
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.moveTo(885, 598);
  ctx.lineTo(885, 40);
  ctx.stroke();
  ctx.strokeStyle = comAlfa(m[3], 0.7);
  ctx.lineWidth = 7;
  ctx.beginPath();
  ctx.moveTo(815, 598);
  ctx.lineTo(877, 22);
  ctx.moveTo(955, 598);
  ctx.lineTo(893, 22);
  ctx.moveTo(836, 482);
  ctx.lineTo(934, 482);
  ctx.stroke();
  const tx = 798;
  const ty = 170;
  const tw = 174;
  const th = 266;
  ctx.save();
  ctx.beginPath();
  ctx.rect(tx, ty, tw, th);
  ctx.fillStyle = comAlfa(m[3], 0.08);
  ctx.fill();
  ctx.clip();
  ctx.fillStyle = comAlfa(m[1], 0.16);
  ctx.fillRect(tx, ty, tw, th * 0.6);
  ctx.beginPath();
  ctx.arc(930, 222, 20, 0, TAU);
  ctx.fillStyle = comAlfa(m[2], 0.55);
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(tx, 330);
  ctx.quadraticCurveTo(850, 280, 900, 322);
  ctx.quadraticCurveTo(940, 352, 980, 300);
  ctx.lineTo(980, 440);
  ctx.lineTo(tx, 440);
  ctx.fillStyle = comAlfa(m[0], 0.3);
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(tx, 390);
  ctx.quadraticCurveTo(880, 350, 980, 380);
  ctx.lineTo(980, 440);
  ctx.lineTo(tx, 440);
  ctx.fillStyle = comAlfa(m[2], 0.25);
  ctx.fill();
  tracoCerdas(ctx, GRAMA, 16, m[1], 1, 0.8, 31);
  const g = gesto(t, 8, 0.5);
  tracoCerdas(ctx, NUVEM, 14, m[3], g.ate, g.alfa * 0.85, 33);
  ctx.restore();
  ctx.strokeStyle = comAlfa(m[3], 0.65);
  ctx.lineWidth = 3;
  ctx.strokeRect(tx, ty, tw, th);
  ctx.beginPath();
  ctx.rect(788, 436, 194, 10);
  ctx.rect(870, 158, 30, 12);
  ctx.fillStyle = comAlfa(m[3], 0.35);
  ctx.fill();
  ctx.lineWidth = 1.5;
  ctx.stroke();
  const pn = pontoBez(NUVEM, g.ate);
  const angP = -0.6 + 0.1 * Math.sin(t * 1.1);
  const sobe = 34 * g.erguer;
  pincel(ctx, pn.x + Math.cos(angP) * sobe, pn.y + Math.sin(angP) * sobe, angP, 150, m[3], m[3], g.mao);
  ctx.restore();
  // Camada próxima: pote com pincéis e tubos de tinta.
  ctx.save();
  ctx.translate(par * 18, parY * 1.5);
  const cabos = [-1.85, -1.57, -1.3];
  const comps = [175, 200, 165];
  for (let i = 0; i < 3; i++) {
    const a = cabos[i] + 0.04 * Math.sin((TAU * t) / 7 + i * 1.4);
    pincel(ctx, 90 + Math.cos(a) * comps[i], 585 + Math.sin(a) * comps[i], a + Math.PI, comps[i], m[i], m[3], 1);
  }
  ctx.beginPath();
  ctx.moveTo(42.4, 515);
  ctx.quadraticCurveTo(90, 511 + 3 * Math.sin(t * 1.4), 137.6, 515);
  ctx.lineTo(130, 592);
  ctx.lineTo(50, 592);
  ctx.closePath();
  ctx.fillStyle = comAlfa(m[1], 0.18);
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(38, 470);
  ctx.lineTo(50, 592);
  ctx.lineTo(130, 592);
  ctx.lineTo(142, 470);
  ctx.fillStyle = comAlfa(m[3], 0.06);
  ctx.fill();
  ctx.strokeStyle = comAlfa(m[3], 0.6);
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.beginPath();
  ctx.ellipse(90, 470, 52, 6, 0, 0, TAU);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(52, 486);
  ctx.lineTo(58, 574);
  ctx.strokeStyle = comAlfa(q.cores.fundo, 0.5);
  ctx.lineWidth = 3;
  ctx.stroke();
  tubo(ctx, 190, 568, -0.05, 90, m[0], m[3], 0);
  tubo(ctx, 330, 580, 0.08, 80, m[1], m[3], 0.85 + 0.2 * Math.sin((TAU * t) / 9));
  tubo(ctx, 470, 586, -0.03, 70, m[2], m[3], 0);
  ctx.restore();
  ctx.restore();
};

export const cenas: Record<string, DesenharCena> = {
  pinceladas,
  aquarela,
  'mistura-pigmentos': misturaPigmentos,
  pontilhismo,
  'tela-pintura': telaPintura,
};
