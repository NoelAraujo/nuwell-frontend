import type { DesenharCena } from '../../contrato';
import { frac, limitar, ruido, suavizar } from '../comum';

/*
 * Fundos animados do grupo "artes". Espaço lógico 1000 × 600 escalado para
 * largura × altura. Funções puras de t, sem aleatoriedade nem estado entre
 * quadros. Os objetos ficam nas margens; o miolo (20–80 % × 30–70 %) fica
 * livre para títulos.
 */

const LARGURA = 1000;
const ALTURA = 600;
const TAU = Math.PI * 2;
const TRACO = [6, 5];
const SEM_TRACO: number[] = [];

function iniciar(ctx: CanvasRenderingContext2D, largura: number, altura: number): void {
  ctx.save();
  ctx.scale(largura / LARGURA, altura / ALTURA);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
}

/** Caminho fechado a partir de coordenadas planas [x0, y0, x1, y1, …]. */
function poligono(ctx: CanvasRenderingContext2D, p: readonly number[]): void {
  ctx.beginPath();
  ctx.moveTo(p[0], p[1]);
  for (let i = 2; i < p.length; i += 2) ctx.lineTo(p[i], p[i + 1]);
  ctx.closePath();
}

function disco(ctx: CanvasRenderingContext2D, x: number, y: number, r: number): void {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, TAU);
}

/** Preenche o caminho atual com transparência leve e contorna com traço nítido. */
function plano(ctx: CanvasRenderingContext2D, cor: string, alfa: number, alfaLinha: number): void {
  ctx.fillStyle = cor;
  ctx.globalAlpha = alfa;
  ctx.fill();
  if (alfaLinha > 0) {
    ctx.strokeStyle = cor;
    ctx.globalAlpha = alfaLinha;
    ctx.stroke();
  }
}

/* ------------------------------------------------------------------ */
/* escultura: torre torcida, anel vazado com cordas, esfera entalhada   */
/* e móbile suspenso, todos sobre pedestais.                            */
/* ------------------------------------------------------------------ */

/** Prisma regular visto levemente de cima; só as faces frontais são pintadas. */
function prisma(
  ctx: CanvasRenderingContext2D,
  cx: number,
  base: number,
  alto: number,
  raio: number,
  lados: number,
  giro: number,
  cor: string,
): void {
  const k = 0.32;
  const topo = base - alto;
  const passo = TAU / lados;
  for (let i = 0; i < lados; i++) {
    const a1 = giro + i * passo;
    const a2 = a1 + passo;
    const normal = a1 + passo / 2;
    if (Math.sin(normal) <= 0.02) continue;
    const x1 = cx + raio * Math.cos(a1);
    const d1 = raio * k * Math.sin(a1);
    const x2 = cx + raio * Math.cos(a2);
    const d2 = raio * k * Math.sin(a2);
    ctx.beginPath();
    ctx.moveTo(x1, topo + d1);
    ctx.lineTo(x2, topo + d2);
    ctx.lineTo(x2, base + d2);
    ctx.lineTo(x1, base + d1);
    ctx.closePath();
    plano(ctx, cor, 0.08 + 0.26 * (0.5 + 0.5 * Math.cos(normal - 2.3)), 0.6);
  }
  ctx.beginPath();
  for (let i = 0; i < lados; i++) {
    const a = giro + i * passo;
    ctx.lineTo(cx + raio * Math.cos(a), topo + raio * k * Math.sin(a));
  }
  ctx.closePath();
  plano(ctx, cor, 0.36, 0.6);
}

/** Elipse externa com furo deslocado (sentido oposto → furo vazado). */
function anelVazado(ctx: CanvasRenderingContext2D, x: number, y: number, rx: number, ry: number): void {
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, 0, 0, TAU);
  const hx = x + rx * 0.1;
  const hy = y - ry * 0.12;
  ctx.moveTo(hx + rx * 0.46, hy);
  ctx.ellipse(hx, hy, rx * 0.46, ry * 0.44, 0, 0, TAU, true);
}

function sombra(ctx: CanvasRenderingContext2D, x: number, y: number, rx: number, cor: string): void {
  ctx.beginPath();
  ctx.ellipse(x, y, rx, rx * 0.1, 0, 0, TAU);
  ctx.fillStyle = cor;
  ctx.globalAlpha = 0.08;
  ctx.fill();
}

const escultura: DesenharCena = (ctx, { largura, altura, t, cores }) => {
  const [c0, c1, c2, c3] = cores.manchas;
  iniciar(ctx, largura, altura);
  ctx.lineWidth = 1.4;

  // Chão de galeria e sombras.
  ctx.strokeStyle = c3;
  ctx.globalAlpha = 0.22;
  ctx.beginPath();
  ctx.moveTo(20, 588);
  ctx.lineTo(300, 588);
  ctx.moveTo(400, 588);
  ctx.lineTo(600, 588);
  ctx.moveTo(700, 588);
  ctx.lineTo(980, 588);
  ctx.stroke();
  sombra(ctx, 130, 586, 96, c3);
  sombra(ctx, 870, 586, 90, c3);
  sombra(ctx, 500, 592, 70, c3);

  // Torre torcida: blocos quadrados girando em defasagem sobre pedestal.
  prisma(ctx, 130, 572, 92, 60, 4, Math.PI / 4, c3);
  for (let i = 0; i < 6; i++) {
    prisma(ctx, 130, 480 - i * 34, 34, 44 - i * 4, 4, t * 0.35 + i * 0.5, i % 2 ? c1 : c0);
  }
  disco(ctx, 130, 266, 11);
  plano(ctx, c2, 0.4, 0.75);

  // Anel vazado com cordas, girando em torno do eixo vertical.
  prisma(ctx, 870, 572, 110, 54, 6, 0.3, c3);
  ctx.strokeStyle = c3;
  ctx.globalAlpha = 0.6;
  ctx.beginPath();
  ctx.moveTo(870, 462);
  ctx.lineTo(870, 448);
  ctx.stroke();
  const giro = t * 0.42;
  const R = 74;
  const ay = 448 - R;
  const rx = Math.max(5, R * Math.abs(Math.cos(giro)));
  anelVazado(ctx, 870 + 12 * Math.sin(giro), ay, rx, R);
  plano(ctx, c2, 0.1, 0.35);
  anelVazado(ctx, 870, ay, rx, R);
  plano(ctx, c2, 0.26, 0.75);
  const hx = 870 + rx * 0.1;
  const hy = ay - R * 0.12;
  ctx.lineWidth = 1;
  ctx.strokeStyle = c0;
  ctx.globalAlpha = 0.6;
  ctx.beginPath();
  for (let j = -3; j <= 3; j++) {
    const f = j / 3.6;
    const h = R * 0.44 * Math.sqrt(1 - f * f);
    ctx.moveTo(hx + f * rx * 0.46, hy - h);
    ctx.lineTo(hx - f * rx * 0.28, hy + h);
  }
  ctx.stroke();
  ctx.lineWidth = 1.4;

  // Esfera entalhada no plinto baixo central.
  const sx = 500;
  const sy = 548;
  const sr = 34;
  ctx.beginPath();
  ctx.rect(446, 582, 108, 12);
  plano(ctx, c3, 0.14, 0.5);
  disco(ctx, sx, sy, sr);
  plano(ctx, c1, 0.22, 0.75);
  ctx.strokeStyle = c1;
  ctx.globalAlpha = 0.3;
  ctx.beginPath();
  for (let j = 0; j < 3; j++) {
    const m = Math.max(0.5, sr * Math.abs(Math.cos(t * 0.5 + (j * Math.PI) / 3)));
    ctx.moveTo(sx + m, sy);
    ctx.ellipse(sx, sy, m, sr, 0, 0, TAU);
  }
  ctx.stroke();
  const meio = -Math.PI / 2 + 0.6;
  const aberto = 0.22 + 0.32 * (0.5 + 0.5 * Math.cos(t * 0.5));
  const p1x = sx + sr * Math.cos(meio - aberto);
  const p1y = sy + sr * Math.sin(meio - aberto);
  const p2x = sx + sr * Math.cos(meio + aberto);
  const p2y = sy + sr * Math.sin(meio + aberto);
  const mx = sx + sr * 0.3 * Math.cos(meio);
  const my = sy + sr * 0.3 * Math.sin(meio);
  ctx.beginPath();
  ctx.moveTo(sx, sy);
  ctx.arc(sx, sy, sr + 0.5, meio - aberto, meio + aberto);
  ctx.closePath();
  ctx.fillStyle = cores.fundo;
  ctx.globalAlpha = 1;
  ctx.fill();
  poligono(ctx, [mx, my, p1x, p1y, sx, sy]);
  plano(ctx, c1, 0.4, 0.75);
  poligono(ctx, [mx, my, p2x, p2y, sx, sy]);
  plano(ctx, c1, 0.18, 0.75);

  // Móbile suspenso: dois braços em equilíbrio oscilante.
  ctx.lineWidth = 1.2;
  ctx.strokeStyle = c3;
  ctx.globalAlpha = 0.55;
  ctx.beginPath();
  ctx.moveTo(330, 0);
  ctx.lineTo(330, 38);
  ctx.stroke();
  ctx.save();
  ctx.translate(330, 38);
  ctx.rotate(0.12 * Math.sin((TAU * t) / 9));
  ctx.strokeStyle = c3;
  ctx.globalAlpha = 0.6;
  ctx.beginPath();
  ctx.moveTo(-130, 6);
  ctx.quadraticCurveTo(0, -8, 90, 4);
  ctx.moveTo(-130, 6);
  ctx.lineTo(-130, 32);
  ctx.moveTo(-60, 1);
  ctx.lineTo(-60, 22);
  ctx.moveTo(90, 4);
  ctx.lineTo(90, 34);
  ctx.stroke();
  disco(ctx, -130, 50, 18);
  plano(ctx, c0, 0.5, 0.8);
  ctx.beginPath();
  ctx.ellipse(-60, 34, 14, 9, 0.4, 0, TAU);
  plano(ctx, c2, 0.45, 0.8);
  ctx.save();
  ctx.translate(90, 34);
  ctx.rotate(0.18 * Math.sin((TAU * t) / 7 + 1));
  ctx.strokeStyle = c3;
  ctx.globalAlpha = 0.6;
  ctx.beginPath();
  ctx.moveTo(-55, 3);
  ctx.quadraticCurveTo(0, -6, 80, 2);
  ctx.moveTo(-55, 3);
  ctx.lineTo(-55, 22);
  ctx.moveTo(80, 2);
  ctx.lineTo(80, 16);
  ctx.stroke();
  disco(ctx, -55, 33, 11);
  plano(ctx, c1, 0.55, 0.8);
  ctx.beginPath();
  ctx.arc(80, 16, 15, 0, Math.PI);
  ctx.closePath();
  plano(ctx, c3, 0.45, 0.8);
  ctx.restore();
  ctx.restore();

  ctx.restore();
};

/* ------------------------------------------------------------------ */
/* mosaico: tesselas irregulares com rejunte em faixa reta e faixa      */
/* ondulada, roseta à esquerda e peixe à direita. Uma onda percorre as  */
/* peças, que se soltam do leito e voltam a encaixar.                   */
/* ------------------------------------------------------------------ */

interface Peca {
  p: number[];
  cx: number;
  cy: number;
  dx: number;
  dy: number;
  cor: number;
  alfa: number;
  u: number;
  giro: number;
  peixe: boolean;
}

const JUNTA = 2.2;

function peca(lista: Peca[], p: number[], cor: number, u: number, dx: number, dy: number, peixe = false): void {
  const n = p.length / 2;
  let cx = 0;
  let cy = 0;
  for (let i = 0; i < p.length; i += 2) {
    cx += p[i] / n;
    cy += p[i + 1] / n;
  }
  // Recolhe cada vértice em direção ao centro: o vão vira rejunte.
  for (let i = 0; i < p.length; i += 2) {
    const vx = p[i] - cx;
    const vy = p[i + 1] - cy;
    const f = Math.max(0, 1 - JUNTA / (Math.hypot(vx, vy) || 1));
    p[i] = cx + vx * f;
    p[i + 1] = cy + vy * f;
  }
  const k = lista.length;
  lista.push({
    p,
    cx,
    cy,
    dx,
    dy,
    cor,
    alfa: 0.26 + 0.14 * ruido(k * 4.1),
    u: frac(u),
    giro: ruido(k * 2.3) > 0.5 ? 0.22 : -0.22,
    peixe,
  });
}

/** Divide [12, 988] em larguras irregulares determinísticas. */
function fronteiras(semente: number): number[] {
  const xs = [12];
  for (let i = 0; xs[xs.length - 1] < 955; i++) xs.push(xs[xs.length - 1] + 30 + 16 * ruido(i + semente));
  xs[xs.length - 1] = 988;
  return xs;
}

function montarMosaico(): Peca[] {
  const lista: Peca[] = [];
  const padrao = [0, 1, 0, 2, 0, 1, 0, 3];

  // Faixa superior reta; fronteiras inclinadas compartilhadas entre vizinhas.
  const xs = fronteiras(3);
  const ult = xs.length - 1;
  const jt = (k: number): number => (k === 0 || k === ult ? 0 : (ruido(k * 7.3) - 0.5) * 12);
  const jb = (k: number): number => (k === 0 || k === ult ? 0 : (ruido(k * 5.9) - 0.5) * 12);
  for (let i = 0; i < ult; i++) {
    const a = xs[i];
    const b = xs[i + 1];
    const e = (ruido(i * 2.7) - 0.5) * 3;
    peca(
      lista,
      [a + jt(i), 16 + e, b + jt(i + 1), 16 - e, b + jb(i + 1), 76 + e, a + jb(i), 76 - e],
      padrao[i % 8],
      (a + b) / 2000,
      ruido(i * 1.7) - 0.5,
      1,
    );
  }

  // Faixa inferior ondulada.
  const ws = fronteiras(41);
  const yc = (x: number): number => 546 + 18 * Math.sin(x / 75 + 0.5);
  for (let i = 0; i < ws.length - 1; i++) {
    const a = ws[i];
    const b = ws[i + 1];
    const ja = i === 0 ? 0 : (ruido(i * 3.3) - 0.5) * 10;
    const jbb = i + 1 === ws.length - 1 ? 0 : (ruido((i + 1) * 3.3) - 0.5) * 10;
    peca(
      lista,
      [a + ja, yc(a) - 15, b + jbb, yc(b) - 15, b - jbb, yc(b) + 15, a - ja, yc(a) + 15],
      i % 5 === 2 ? 0 : i % 2 ? 1 : 2,
      1 - (a + b) / 2000,
      ruido(i * 1.9) - 0.5,
      -1,
    );
  }

  // Roseta: miolo octogonal, oito pétalas em pipa e anel de trapézios.
  const rx = 92;
  const ry = 300;
  const pol = (r: number, a: number, out: number[]): void => {
    out.push(rx + r * Math.cos(a), ry + r * Math.sin(a));
  };
  const miolo: number[] = [];
  for (let k = 0; k < 8; k++) pol(13, (k * TAU) / 8 + Math.PI / 8, miolo);
  peca(lista, miolo, 3, 0.05, 0, -1);
  for (let k = 0; k < 8; k++) {
    const a = (k * TAU) / 8 - Math.PI / 2;
    const p: number[] = [];
    pol(15, a, p);
    pol(36, a - 0.34, p);
    pol(62, a, p);
    pol(36, a + 0.34, p);
    peca(lista, p, k % 2 ? 2 : 0, 0.1 + k / 40, Math.cos(a), Math.sin(a));
  }
  for (let k = 0; k < 10; k++) {
    const a0 = (k * TAU) / 10 + (ruido(k + 9) - 0.5) * 0.08;
    const a1 = ((k + 1) * TAU) / 10 + (ruido(k + 10) - 0.5) * 0.08;
    const p: number[] = [];
    pol(68, a0, p);
    pol(68, a1, p);
    pol(82, a1, p);
    pol(82, a0, p);
    peca(lista, p, k % 2 ? 1 : 3, 0.35 + k / 40, Math.cos(a0), Math.sin(a0));
  }

  // Peixe voltado para a esquerda: tiras do corpo, cauda, barbatana e olho.
  const fx = 900;
  const fy = 300;
  const h = (x: number): number => 36 * Math.sqrt(Math.max(0, 1 - ((x + 10) / 52) ** 2));
  const cortes = [-62, -44, -26, -8, 10, 26, 42];
  for (let i = 0; i < cortes.length - 1; i++) {
    const a = cortes[i];
    const b = cortes[i + 1];
    const u = 0.55 + i * 0.03;
    peca(
      lista,
      [fx + a, fy - h(a), fx + b, fy - h(b), fx + b, fy + 1, fx + a, fy + 1],
      i === 0 ? 0 : 1,
      u,
      0,
      -1,
      true,
    );
    peca(
      lista,
      [fx + a, fy + 1, fx + b, fy + 1, fx + b, fy + h(b), fx + a, fy + h(a)],
      i === 0 ? 0 : 2,
      u + 0.015,
      0,
      1,
      true,
    );
  }
  peca(lista, [fx + 42, fy, fx + 76, fy - 32, fx + 66, fy], 3, 0.76, 1, -0.5, true);
  peca(lista, [fx + 42, fy, fx + 66, fy, fx + 76, fy + 32], 3, 0.77, 1, 0.5, true);
  peca(lista, [fx - 16, fy - 35, fx + 14, fy - 32, fx + 8, fy - 54], 0, 0.7, 0, -1, true);
  peca(lista, [fx - 51, fy - 12, fx - 41, fy - 12, fx - 41, fy - 2, fx - 51, fy - 2], 3, 0.6, -1, 0, true);
  return lista;
}

const PECAS = montarMosaico();

function tracarPeca(ctx: CanvasRenderingContext2D, pc: Peca, ox: number, oy: number, ang: number): void {
  const c = Math.cos(ang);
  const s = Math.sin(ang);
  ctx.beginPath();
  for (let i = 0; i < pc.p.length; i += 2) {
    const vx = pc.p[i] - pc.cx;
    const vy = pc.p[i + 1] - pc.cy;
    const x = pc.cx + ox + vx * c - vy * s;
    const y = pc.cy + oy + vx * s + vy * c;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
}

const mosaico: DesenharCena = (ctx, { largura, altura, t, cores }) => {
  const paleta = cores.manchas;
  iniciar(ctx, largura, altura);
  ctx.lineWidth = 1;

  // Filetes que emolduram as faixas.
  ctx.strokeStyle = paleta[3];
  ctx.globalAlpha = 0.3;
  ctx.beginPath();
  ctx.moveTo(12, 86);
  ctx.lineTo(988, 86);
  ctx.moveTo(12, 8);
  ctx.lineTo(988, 8);
  ctx.stroke();
  disco(ctx, 92, 300, 90);
  ctx.globalAlpha = 0.18;
  ctx.stroke();

  const nado = 6 * Math.sin((TAU * t) / 10);
  for (const pc of PECAS) {
    const s = frac(t / 12 - pc.u);
    const solta = Math.sin(Math.PI * suavizar((s - 0.8) / 0.2));
    const base = pc.peixe ? nado : 0;
    const cor = paleta[pc.cor];
    if (solta > 0.02) {
      // Leito vazio da peça enquanto ela está fora do lugar.
      tracarPeca(ctx, pc, 0, base, 0);
      ctx.strokeStyle = cor;
      ctx.globalAlpha = 0.2 * solta;
      ctx.stroke();
    }
    tracarPeca(ctx, pc, pc.dx * 10 * solta, base + pc.dy * 10 * solta, pc.giro * solta);
    ctx.fillStyle = cor;
    ctx.globalAlpha = pc.alfa;
    ctx.fill();
    ctx.strokeStyle = cor;
    ctx.globalAlpha = pc.alfa + 0.3;
    ctx.stroke();
  }
  ctx.restore();
};

/* ------------------------------------------------------------------ */
/* composicao-abstrata: círculos, planos, arcos e uma balança em        */
/* equilíbrio lento, tudo nas margens.                                  */
/* ------------------------------------------------------------------ */

const composicaoAbstrata: DesenharCena = (ctx, { largura, altura, t, cores }) => {
  const [c0, c1, c2, c3] = cores.manchas;
  iniciar(ctx, largura, altura);
  const f = TAU * t;

  // Grande arco no alto e duas linhas horizontais longas.
  ctx.lineWidth = 1.2;
  ctx.strokeStyle = c1;
  ctx.globalAlpha = 0.3;
  ctx.beginPath();
  ctx.arc(520, -420, 500, 0.95, 2.19);
  ctx.stroke();
  ctx.strokeStyle = c3;
  ctx.globalAlpha = 0.28;
  ctx.beginPath();
  ctx.moveTo(560, 166);
  ctx.lineTo(990, 166);
  ctx.moveTo(10, 452);
  ctx.lineTo(360, 452);
  ctx.stroke();

  // Círculo maior com anel aberto girando e ponto em órbita.
  disco(ctx, 150, 128, 90);
  plano(ctx, c0, 0.2, 0.55);
  disco(ctx, 222, 70, 26);
  plano(ctx, c2, 0.3, 0.6);
  ctx.lineWidth = 2;
  ctx.strokeStyle = c1;
  ctx.globalAlpha = 0.55;
  ctx.beginPath();
  ctx.arc(150, 128, 110, f / 14, f / 14 + 4.1);
  ctx.stroke();
  const ao = f / 11 + 0.8;
  disco(ctx, 150 + 110 * Math.cos(ao), 128 + 110 * Math.sin(ao), 7);
  plano(ctx, c3, 0.75, 0);

  // Planos retangulares superpostos que deslizam.
  ctx.lineWidth = 1.2;
  ctx.save();
  ctx.translate(805 + 12 * Math.sin(f / 13), 92);
  ctx.rotate(-0.13 + 0.03 * Math.sin(f / 10));
  ctx.beginPath();
  ctx.rect(-110, -42, 220, 84);
  plano(ctx, c2, 0.17, 0.5);
  ctx.beginPath();
  ctx.rect(40, -20, 86, 86);
  plano(ctx, c1, 0.22, 0.6);
  ctx.restore();

  // Diagonais paralelas no canto.
  ctx.strokeStyle = c3;
  ctx.globalAlpha = 0.5;
  for (let i = 0; i < 3; i++) {
    ctx.lineWidth = i === 1 ? 3 : 1.2;
    ctx.beginPath();
    ctx.moveTo(870 + i * 18, 0);
    ctx.lineTo(1000, 130 - i * 18);
    ctx.stroke();
  }

  // Meio disco no chão com arcos concêntricos que oscilam.
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.arc(130, 600, 112, Math.PI, TAU);
  ctx.closePath();
  plano(ctx, c1, 0.2, 0.55);
  ctx.lineWidth = 1.6;
  ctx.strokeStyle = c0;
  ctx.globalAlpha = 0.55;
  for (let i = 0; i < 3; i++) {
    const a0 = Math.PI + 0.25 + i * 0.35 + 0.35 * Math.sin(f / 12 + i);
    ctx.beginPath();
    ctx.arc(130, 600, 134 + i * 20, a0, a0 + 1);
    ctx.stroke();
  }
  ctx.lineWidth = 6;
  ctx.strokeStyle = c3;
  ctx.globalAlpha = 0.42;
  ctx.beginPath();
  ctx.moveTo(330, 590);
  ctx.lineTo(420, 490);
  ctx.stroke();

  // Balança: círculo e quadrado em equilíbrio sobre um fulcro.
  ctx.lineWidth = 1.2;
  poligono(ctx, [790, 548, 768, 588, 812, 588]);
  plano(ctx, c3, 0.3, 0.7);
  ctx.save();
  ctx.translate(790, 548);
  ctx.rotate(0.07 * Math.sin(f / 9));
  ctx.lineWidth = 3;
  ctx.strokeStyle = c3;
  ctx.globalAlpha = 0.7;
  ctx.beginPath();
  ctx.moveTo(-140, 0);
  ctx.lineTo(140, 0);
  ctx.stroke();
  ctx.lineWidth = 1.2;
  disco(ctx, -110, -28, 26);
  plano(ctx, c0, 0.35, 0.7);
  ctx.beginPath();
  ctx.rect(90, -42, 40, 40);
  plano(ctx, c2, 0.32, 0.7);
  ctx.restore();

  // Barras rítmicas à esquerda.
  ctx.beginPath();
  for (let i = 0; i < 6; i++) {
    const h = 34 + 52 * (0.5 + 0.5 * Math.sin(f / 8 + i * 0.8));
    ctx.rect(28 + i * 17, 300 - h / 2, 8, h);
  }
  plano(ctx, c2, 0.32, 0.6);

  // Grade de pontos pulsantes à direita.
  ctx.beginPath();
  for (let i = 0; i < 4; i++) {
    for (let j = 0; j < 5; j++) {
      const x = 880 + i * 22;
      const y = 248 + j * 22;
      const r = 2.4 + 1.6 * (0.5 + 0.5 * Math.sin(f / 7 - (i + j) * 0.5));
      ctx.moveTo(x + r, y);
      ctx.arc(x, y, r, 0, TAU);
    }
  }
  ctx.fillStyle = c1;
  ctx.globalAlpha = 0.6;
  ctx.fill();

  // Pequeno triângulo girando no alto.
  ctx.save();
  ctx.translate(480, 58);
  ctx.rotate(f / 16);
  poligono(ctx, [0, -22, 19, 11, -19, 11]);
  plano(ctx, c3, 0.28, 0.7);
  ctx.restore();

  ctx.restore();
};

/* ------------------------------------------------------------------ */
/* gravura: estampa entintada por rolo em vaivém, matriz com buril,     */
/* escala tonal de hachuras, talhos que nascem e prancha de tinta.      */
/* ------------------------------------------------------------------ */

/** Paisagem em hachuras dentro do retângulo; um único stroke. */
function estampa(ctx: CanvasRenderingContext2D, x0: number, y0: number, x1: number, y1: number): void {
  ctx.beginPath();
  for (let i = 0; i < 6; i++) {
    const y = y0 + 12 + i * 7;
    ctx.moveTo(x0 + 14 + i * 8, y);
    ctx.lineTo(x0 + 160 + 260 * (1 - i / 6), y);
  }
  const sx = x1 - 170;
  const sy = y0 + 42;
  const sr = 26;
  ctx.moveTo(sx + sr, sy);
  ctx.arc(sx, sy, sr, 0, TAU);
  for (let y = -sr + 4; y < sr; y += 5) {
    const w = Math.sqrt(sr * sr - y * y);
    ctx.moveTo(sx - w, sy + y);
    ctx.lineTo(sx + w, sy + y);
  }
  for (let x = x0 + 10; x < x1 - 10; x += 8) {
    ctx.moveTo(x, y0 + 70 - 26 * (0.5 + 0.5 * Math.sin((x - x0) / 120 + 1)));
    ctx.lineTo(x, y1 - 10);
  }
  for (let x = x0 + 10; x < x1 - 18; x += 6) {
    ctx.moveTo(x, y0 + 94 - 20 * (0.5 + 0.5 * Math.sin((x - x0) / 80 - 0.6)));
    ctx.lineTo(x + 8, y1 - 10);
  }
  for (let i = 0; i < 3; i++) {
    const bx = x0 + 470 + i * 34;
    const by = y0 + 22 + (i % 2) * 10;
    ctx.moveTo(bx - 7, by - 3);
    ctx.quadraticCurveTo(bx - 3, by - 4, bx, by);
    ctx.quadraticCurveTo(bx + 3, by - 4, bx + 7, by - 3);
  }
  ctx.moveTo(x0 + 10, y1 - 10);
  ctx.lineTo(x1 - 10, y1 - 10);
  ctx.stroke();
}

/** Buril: ponta em (x, y), haste e cabo em cogumelo atrás da direção ang. */
function buril(ctx: CanvasRenderingContext2D, x: number, y: number, ang: number, cor: string): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(ang);
  ctx.lineWidth = 2;
  ctx.strokeStyle = cor;
  ctx.globalAlpha = 0.8;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(-38, -7);
  ctx.stroke();
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.ellipse(-50, -9, 13, 8, 0.18, 0, TAU);
  plano(ctx, cor, 0.3, 0.75);
  ctx.restore();
}

const gravura: DesenharCena = (ctx, { largura, altura, t, cores }) => {
  const [c0, c1, c2, c3] = cores.manchas;
  iniciar(ctx, largura, altura);

  // Papel da estampa e marca da chapa.
  const x0 = 70;
  const x1 = 930;
  const y0 = 26;
  const y1 = 150;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.rect(x0 - 14, y0 - 12, x1 - x0 + 28, y1 - y0 + 24);
  plano(ctx, c3, 0.05, 0.3);
  ctx.strokeStyle = c3;
  ctx.globalAlpha = 0.2;
  ctx.strokeRect(x0 - 4, y0 - 4, x1 - x0 + 8, y1 - y0 + 8);

  // Rolo em vaivém: atrás dele a estampa ganha a tinta nova.
  const fase = t / 12;
  const volta = Math.floor(fase);
  const ida = ((volta % 2) + 2) % 2 === 0;
  const u = suavizar(frac(fase));
  const rx = ida ? x0 + (x1 - x0) * u : x1 - (x1 - x0) * u;
  const nova = ida ? c0 : c1;
  const velha = ida ? c1 : c0;
  ctx.lineWidth = 0.9;
  ctx.strokeStyle = velha;
  ctx.globalAlpha = 0.32;
  estampa(ctx, x0, y0, x1, y1);
  ctx.save();
  ctx.beginPath();
  if (ida) ctx.rect(x0 - 4, y0 - 4, rx - x0 + 4, y1 - y0 + 8);
  else ctx.rect(rx, y0 - 4, x1 - rx + 4, y1 - y0 + 8);
  ctx.clip();
  ctx.strokeStyle = nova;
  ctx.globalAlpha = 0.62;
  estampa(ctx, x0, y0, x1, y1);
  ctx.restore();

  const sentido = ida ? 1 : -1;
  const ym = (y0 + y1) / 2;
  ctx.lineWidth = 1.4;
  ctx.strokeStyle = c2;
  ctx.globalAlpha = 0.7;
  ctx.beginPath();
  ctx.moveTo(rx, y0 - 16);
  ctx.lineTo(rx - sentido * 34, ym);
  ctx.lineTo(rx, y1 + 16);
  ctx.stroke();
  ctx.lineWidth = 6;
  ctx.globalAlpha = 0.35;
  ctx.beginPath();
  ctx.moveTo(rx - sentido * 34, ym);
  ctx.lineTo(rx - sentido * 72, ym);
  ctx.stroke();
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.rect(rx - 11, y0 - 16, 22, y1 - y0 + 32);
  plano(ctx, c2, 0.24, 0.75);
  ctx.beginPath();
  ctx.moveTo(rx - 4, y0 - 12);
  ctx.lineTo(rx - 4, y1 + 12);
  ctx.moveTo(rx + 5, y0 - 12);
  ctx.lineTo(rx + 5, y1 + 12);
  ctx.globalAlpha = 0.4;
  ctx.stroke();

  // Escala tonal: quadrados com uma a quatro direções de hachura.
  for (let i = 0; i < 5; i++) {
    const y = 196 + i * 42;
    ctx.lineWidth = 1;
    ctx.strokeStyle = c3;
    ctx.globalAlpha = 0.4;
    ctx.strokeRect(34, y, 36, 36);
    ctx.save();
    ctx.beginPath();
    ctx.rect(34, y, 36, 36);
    ctx.clip();
    ctx.lineWidth = 0.9;
    ctx.strokeStyle = c0;
    ctx.globalAlpha = 0.6;
    ctx.beginPath();
    const passo = i === 0 ? 9 : 6;
    for (let d = 0; d <= 36; d += passo) {
      ctx.moveTo(34, y + d);
      ctx.lineTo(70, y + d);
      if (i >= 2) {
        ctx.moveTo(34 + d, y);
        ctx.lineTo(34 + d, y + 36);
      }
    }
    for (let d = -36; d <= 36 && i >= 3; d += 6) {
      ctx.moveTo(34 + d, y);
      ctx.lineTo(70 + d, y + 36);
      if (i >= 4) {
        ctx.moveTo(70 - d, y);
        ctx.lineTo(34 - d, y + 36);
      }
    }
    ctx.stroke();
    ctx.restore();
  }

  // Talhos à direita: cada linha nasce sob o buril, desce e se apaga.
  const s = t / 2.2;
  for (let j = 0; j < 8; j++) {
    const n = Math.floor(s) - j;
    const idade = s - n;
    const y = 196 + idade * 26;
    const prog = Math.min(1, idade);
    const alfa = 0.6 * limitar((8 - idade) / 1.5, 0, 1);
    if (prog <= 0 || alfa <= 0) continue;
    ctx.beginPath();
    for (let k = 0; k <= 24; k++) {
      const lado = k <= 12 ? -1 : 1;
      const g = (prog * (k <= 12 ? k : 24 - k)) / 12;
      const w = 0.3 + 1.6 * Math.sin(Math.PI * g);
      ctx.lineTo(850 + 110 * g, y + 5 * Math.sin(g * TAU * 0.9 + n * 0.8) + lado * w);
    }
    ctx.closePath();
    ctx.fillStyle = c1;
    ctx.globalAlpha = alfa;
    ctx.fill();
    if (j === 0) {
      const g = prog;
      const inclina = Math.atan(((5 * TAU * 0.9) / 110) * Math.cos(g * TAU * 0.9 + n * 0.8));
      buril(ctx, 850 + 110 * g, y + 5 * Math.sin(g * TAU * 0.9 + n * 0.8), inclina, c2);
    }
  }

  // Matriz chanfrada com veios gravados; o buril percorre um dos anéis.
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.rect(50, 444, 270, 134);
  plano(ctx, c3, 0.06, 0.45);
  ctx.beginPath();
  ctx.rect(58, 452, 254, 118);
  plano(ctx, c3, 0.06, 0.35);
  ctx.beginPath();
  ctx.moveTo(50, 444);
  ctx.lineTo(58, 452);
  ctx.moveTo(320, 444);
  ctx.lineTo(312, 452);
  ctx.moveTo(50, 578);
  ctx.lineTo(58, 570);
  ctx.moveTo(320, 578);
  ctx.lineTo(312, 570);
  ctx.stroke();
  const gx = 185;
  const gy = 511;
  ctx.save();
  ctx.beginPath();
  ctx.rect(58, 452, 254, 118);
  ctx.clip();
  ctx.lineWidth = 1.1;
  ctx.strokeStyle = c1;
  ctx.globalAlpha = 0.42;
  ctx.beginPath();
  for (let j = 0; j < 8; j++) {
    const ex = 16 + 16 * j;
    ctx.moveTo(gx + 6 * Math.sin(j) + ex, gy);
    ctx.ellipse(gx + 6 * Math.sin(j), gy, ex, 8 + 8 * j, 0.05 * j, 0, TAU);
  }
  ctx.stroke();
  ctx.restore();
  const th = t * 0.55;
  const erx = 96;
  const ery = 48;
  const ex0 = gx + 6 * Math.sin(5);
  ctx.lineWidth = 1.8;
  ctx.strokeStyle = c0;
  ctx.globalAlpha = 0.8;
  ctx.beginPath();
  ctx.ellipse(ex0, gy, erx, ery, 0, th - 2.2, th);
  ctx.stroke();
  buril(
    ctx,
    ex0 + erx * Math.cos(th),
    gy + ery * Math.sin(th),
    Math.atan2(ery * Math.cos(th), -erx * Math.sin(th)),
    c2,
  );

  // Prancha de tinta com rolo de entintar.
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.rect(680, 498, 280, 80);
  plano(ctx, c3, 0.07, 0.35);
  ctx.beginPath();
  ctx.rect(700, 510, 240, 56);
  plano(ctx, c1, 0.14, 0);
  ctx.strokeStyle = c1;
  ctx.globalAlpha = 0.14;
  ctx.beginPath();
  for (let x = 704; x < 940; x += 7) {
    ctx.moveTo(x, 512);
    ctx.lineTo(x, 564);
  }
  ctx.stroke();
  const bx = 820 + 85 * Math.sin((TAU * t) / 8);
  ctx.lineWidth = 1.4;
  ctx.strokeStyle = c2;
  ctx.globalAlpha = 0.7;
  ctx.beginPath();
  ctx.moveTo(bx, 504);
  ctx.lineTo(bx + 34, 538);
  ctx.lineTo(bx, 572);
  ctx.stroke();
  ctx.lineWidth = 6;
  ctx.globalAlpha = 0.35;
  ctx.beginPath();
  ctx.moveTo(bx + 34, 538);
  ctx.lineTo(bx + 88, 522);
  ctx.stroke();
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.rect(bx - 13, 504, 26, 68);
  plano(ctx, c2, 0.3, 0.75);
  ctx.globalAlpha = 0.4;
  ctx.beginPath();
  for (let j = 0; j < 3; j++) {
    const x = bx - 13 + 26 * frac(bx / 20 + j / 3);
    ctx.moveTo(x, 506);
    ctx.lineTo(x, 570);
  }
  ctx.stroke();

  ctx.restore();
};

/* ------------------------------------------------------------------ */
/* origami: tsuru batendo asas, barco nas ondas, leque abrindo, folha   */
/* com vincos e canto dobrando, e um tsuru menor.                       */
/* ------------------------------------------------------------------ */

/** Tsuru voltado para a esquerda; bater em [0, 1] ergue as asas. */
function tsuru(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  escala: number,
  bater: number,
  baterLonge: number,
  corA: string,
  corB: string,
): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(escala, Math.abs(escala));
  ctx.lineWidth = 1.2 / Math.abs(escala);
  poligono(ctx, [-12, -2, 16, -2, 14, -14 - 56 * baterLonge]);
  plano(ctx, corB, 0.16, 0.5);
  poligono(ctx, [-36, 0, 0, 0, 0, 22]);
  plano(ctx, corA, 0.34, 0.65);
  poligono(ctx, [0, 0, 36, 0, 0, 22]);
  plano(ctx, corA, 0.2, 0.65);
  poligono(ctx, [-24, 1, -10, 2, -68, -50]);
  plano(ctx, corB, 0.3, 0.65);
  poligono(ctx, [-68, -50, -82, -38, -62, -44]);
  plano(ctx, corB, 0.45, 0.65);
  poligono(ctx, [10, 2, 26, 1, 70, -50]);
  plano(ctx, corB, 0.24, 0.65);
  const ponta = -10 - 72 * bater;
  poligono(ctx, [-18, -1, 0, -1, -4, ponta]);
  plano(ctx, corA, 0.42, 0.7);
  poligono(ctx, [0, -1, 18, -1, -4, ponta]);
  plano(ctx, corA, 0.26, 0.7);
  ctx.restore();
}

const origami: DesenharCena = (ctx, { largura, altura, t, cores }) => {
  const [c0, c1, c2, c3] = cores.manchas;
  iniciar(ctx, largura, altura);
  const f = TAU * t;

  // Folha quadrada com vincos e canto que dobra e desdobra.
  ctx.save();
  ctx.translate(860, 118 + 4 * Math.sin(f / 11));
  ctx.rotate(0.15 + 0.06 * Math.sin(f / 12));
  ctx.lineWidth = 1.2;
  const h = 62;
  const dobra = 34 + 22 * Math.sin(f / 9);
  poligono(ctx, [-h, -h, h - dobra, -h, h, -h + dobra, h, h, -h, h]);
  plano(ctx, c2, 0.14, 0.6);
  ctx.strokeStyle = c2;
  ctx.globalAlpha = 0.4;
  ctx.setLineDash(TRACO);
  ctx.beginPath();
  ctx.moveTo(-h, 0);
  ctx.lineTo(h, 0);
  ctx.moveTo(0, -h);
  ctx.lineTo(0, h);
  ctx.stroke();
  ctx.setLineDash(SEM_TRACO);
  ctx.globalAlpha = 0.3;
  ctx.beginPath();
  ctx.moveTo(-h, -h);
  ctx.lineTo(h, h);
  ctx.moveTo(-h, h);
  ctx.lineTo(h - dobra / 2, -h + dobra / 2);
  ctx.stroke();
  poligono(ctx, [h - dobra, -h, h, -h + dobra, h - dobra, -h + dobra]);
  plano(ctx, c0, 0.38, 0.7);
  ctx.restore();

  // Tsurus: um grande no alto à esquerda, um pequeno à direita.
  tsuru(
    ctx,
    170,
    140 + 6 * Math.sin(f / 7),
    1.15,
    0.5 + 0.5 * Math.sin(f / 6),
    0.5 + 0.5 * Math.sin(f / 6 - 0.5),
    c0,
    c1,
  );
  tsuru(
    ctx,
    905,
    318 + 5 * Math.sin(f / 8 + 2),
    -0.6,
    0.5 + 0.5 * Math.sin(f / 5 + 1),
    0.5 + 0.5 * Math.sin(f / 5 + 0.5),
    c2,
    c3,
  );

  // Leque plissado abrindo e fechando a partir do canto inferior.
  const px = 80;
  const py = 580;
  const raio = 160;
  const centro = -1;
  const abertura = 1.3 + 0.35 * Math.sin(f / 10);
  const n = 10;
  const ri = raio * 0.32;
  ctx.lineWidth = 1.2;
  for (let i = 0; i < n; i++) {
    const a1 = centro - abertura / 2 + (abertura * i) / n;
    const a2 = a1 + abertura / n;
    const r1 = i % 2 ? raio * 0.94 : raio;
    const r2 = i % 2 ? raio : raio * 0.94;
    poligono(ctx, [
      px + ri * Math.cos(a1),
      py + ri * Math.sin(a1),
      px + r1 * Math.cos(a1),
      py + r1 * Math.sin(a1),
      px + r2 * Math.cos(a2),
      py + r2 * Math.sin(a2),
      px + ri * Math.cos(a2),
      py + ri * Math.sin(a2),
    ]);
    plano(ctx, c1, i % 2 ? 0.16 : 0.32, 0.55);
  }
  ctx.strokeStyle = c3;
  ctx.globalAlpha = 0.6;
  ctx.beginPath();
  for (let i = 0; i <= n; i++) {
    const a = centro - abertura / 2 + (abertura * i) / n;
    ctx.moveTo(px, py);
    ctx.lineTo(px + ri * 1.05 * Math.cos(a), py + ri * 1.05 * Math.sin(a));
  }
  ctx.stroke();
  ctx.lineWidth = 2;
  ctx.strokeStyle = c0;
  ctx.globalAlpha = 0.45;
  ctx.beginPath();
  for (let i = 0; i <= n; i++) {
    const a = centro - abertura / 2 + (abertura * i) / n;
    const r = raio * 0.8 * (i % 2 ? 0.94 : 1);
    ctx.lineTo(px + r * Math.cos(a), py + r * Math.sin(a));
  }
  ctx.stroke();
  ctx.lineWidth = 1.2;
  disco(ctx, px, py, 4);
  plano(ctx, c3, 0.7, 0);

  // Ondas e barco de papel balançando.
  ctx.lineWidth = 1.2;
  ctx.strokeStyle = c2;
  for (let i = 0; i < 3; i++) {
    ctx.globalAlpha = 0.45 - i * 0.1;
    ctx.beginPath();
    for (let x = 650; x <= 1000; x += 10) {
      ctx.lineTo(x, 552 + i * 12 + 4 * Math.sin(x / 30 - t * 1.2 + i));
    }
    ctx.stroke();
  }
  ctx.save();
  ctx.translate(840, 530 + 4 * Math.sin(f / 6));
  ctx.rotate(0.05 * Math.sin(f / 6 + 0.8));
  const vela = 6 * Math.sin(f / 8);
  poligono(ctx, [-36, -2, 0, -2, vela, -70]);
  plano(ctx, c0, 0.36, 0.7);
  poligono(ctx, [0, -2, 36, -2, vela, -70]);
  plano(ctx, c0, 0.2, 0.7);
  poligono(ctx, [-82, -16, 0, 4, -46, 22]);
  plano(ctx, c3, 0.3, 0.7);
  poligono(ctx, [0, 4, 46, 22, -46, 22]);
  plano(ctx, c3, 0.18, 0.7);
  poligono(ctx, [82, -16, 46, 22, 0, 4]);
  plano(ctx, c3, 0.3, 0.7);
  ctx.restore();

  ctx.restore();
};

export const cenas: Record<string, DesenharCena> = {
  escultura,
  mosaico,
  'composicao-abstrata': composicaoAbstrata,
  gravura,
  origami,
};
