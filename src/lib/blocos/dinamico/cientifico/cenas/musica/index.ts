import type { DesenharCena } from '../../contrato';
import { frac, ruido, suavizar } from '../comum';

/*
 * Fundos animados do grupo "música". Espaço lógico 1000 × 600 (escalado para
 * largura × altura). Funções puras de t: sem estado entre quadros e sem
 * Math.random. Os objetos ficam nas faixas de borda; o miolo (20–80 % na
 * horizontal, 30–70 % na vertical) só recebe traços leves e passageiros.
 * Notas, claves e números são desenhados com caminhos, nunca com fontes.
 */

type Ctx = CanvasRenderingContext2D;

const LARGURA = 1000;
const ALTURA = 600;
const TAU = Math.PI * 2;

function iniciar(ctx: Ctx, largura: number, altura: number): void {
  ctx.save();
  ctx.scale(largura / LARGURA, altura / ALTURA);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
}

function linha(ctx: Ctx, x1: number, y1: number, x2: number, y2: number): void {
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.stroke();
}

/** Acrescenta um círculo ao caminho atual (sem traço de ligação). */
function circulo(ctx: Ctx, x: number, y: number, r: number): void {
  ctx.moveTo(x + r, y);
  ctx.arc(x, y, r, 0, TAU);
}

/**
 * Nota desenhada: 0 semínima, 1 mínima, 2 colcheia, 3 pausa de semínima.
 * Usa fillStyle/strokeStyle atuais; (x, y) é o centro da cabeça.
 */
function nota(ctx: Ctx, x: number, y: number, tipo: number, cima: boolean): void {
  if (tipo === 3) {
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(x - 3, y - 14);
    ctx.lineTo(x + 4, y - 6);
    ctx.lineTo(x - 3, y + 2);
    ctx.lineTo(x + 4, y + 9);
    ctx.quadraticCurveTo(x - 8, y + 6, x - 1, y + 18);
    ctx.stroke();
    return;
  }
  ctx.beginPath();
  ctx.ellipse(x, y, 7.5, 5.2, -0.35, 0, TAU);
  if (tipo === 1) {
    ctx.lineWidth = 2;
    ctx.stroke();
  } else {
    ctx.fill();
  }
  const d = cima ? -1 : 1;
  const sx = cima ? x + 6.8 : x - 6.8;
  const fy = y + 36 * d;
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(sx, y + 1.5 * d);
  ctx.lineTo(sx, fy);
  if (tipo === 2) ctx.bezierCurveTo(sx + 2, fy - 9 * d, sx + 13, fy - 12 * d, sx + 9, fy - 26 * d);
  ctx.stroke();
}

/* ------------------------------------------------------------------ */
/* partitura: pautas de sol (topo) e de fá (base) com notas deslizando */
/* sob um cursor de leitura; notas soltas sobem pelas margens.          */
/* ------------------------------------------------------------------ */

function claveSol(ctx: Ctx, x: number, y0: number): void {
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.moveTo(x - 5, y0 + 62);
  ctx.bezierCurveTo(x - 9, y0 + 70, x + 5, y0 + 72, x + 4, y0 + 60);
  ctx.lineTo(x - 1, y0 - 12);
  ctx.bezierCurveTo(x + 2, y0 - 22, x + 12, y0 - 14, x + 8, y0 - 2);
  ctx.bezierCurveTo(x + 4, y0 + 10, x - 14, y0 + 20, x - 13, y0 + 36);
  ctx.bezierCurveTo(x - 12, y0 + 50, x + 12, y0 + 50, x + 12, y0 + 38);
  ctx.bezierCurveTo(x + 12, y0 + 26, x - 4, y0 + 24, x - 5, y0 + 34);
  ctx.bezierCurveTo(x - 5, y0 + 40, x + 1, y0 + 43, x + 3, y0 + 40);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(x - 5, y0 + 62, 3, 0, TAU);
  ctx.fill();
}

function claveFa(ctx: Ctx, x: number, y0: number): void {
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.moveTo(x - 8, y0 + 12);
  ctx.bezierCurveTo(x - 10, y0 - 2, x + 16, y0 - 4, x + 15, y0 + 14);
  ctx.bezierCurveTo(x + 14, y0 + 30, x, y0 + 42, x - 12, y0 + 48);
  ctx.stroke();
  ctx.beginPath();
  circulo(ctx, x - 6, y0 + 12, 4);
  circulo(ctx, x + 23, y0 + 6, 2.6);
  circulo(ctx, x + 23, y0 + 18, 2.6);
  ctx.fill();
}

/** Algarismo 4 da fórmula de compasso, centrado em (x, y). */
function quatro(ctx: Ctx, x: number, y: number): void {
  ctx.beginPath();
  ctx.moveTo(x + 3, y + 11);
  ctx.lineTo(x + 3, y - 11);
  ctx.lineTo(x - 7, y + 4);
  ctx.lineTo(x + 7, y + 4);
  ctx.stroke();
}

const partitura: DesenharCena = (ctx, { largura, altura, t, cores }) => {
  const [c0, c1, c2, c3] = cores.manchas;
  iniciar(ctx, largura, altura);
  const N = 16;
  const CURSOR = 300;

  for (let s = 0; s < 2; s++) {
    const y0 = s === 0 ? 52 : 500;
    const tinta = s === 0 ? c1 : c0;
    const desloc = s * 0.37;

    // Cinco linhas, barra inicial e barra dupla final.
    ctx.strokeStyle = c3;
    ctx.globalAlpha = 0.38;
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    for (let k = 0; k < 5; k++) {
      ctx.moveTo(20, y0 + k * 12);
      ctx.lineTo(980, y0 + k * 12);
    }
    ctx.moveTo(20, y0);
    ctx.lineTo(20, y0 + 48);
    ctx.moveTo(970, y0);
    ctx.lineTo(970, y0 + 48);
    ctx.stroke();
    ctx.lineWidth = 4;
    linha(ctx, 978, y0, 978, y0 + 48);

    // Clave e fórmula 4/4.
    ctx.strokeStyle = tinta;
    ctx.fillStyle = tinta;
    ctx.globalAlpha = 0.7;
    if (s === 0) claveSol(ctx, 48, y0);
    else claveFa(ctx, 44, y0);
    ctx.lineWidth = 2.4;
    quatro(ctx, 86, y0 + 12);
    quatro(ctx, 86, y0 + 36);

    // Cursor de leitura.
    ctx.strokeStyle = c2;
    ctx.globalAlpha = 0.28;
    ctx.lineWidth = 2;
    linha(ctx, CURSOR, y0 - 16, CURSOR, y0 + 64);

    for (let i = 0; i < N; i++) {
      if (i % 4 === 3) {
        const ub = frac((i + 1) / N - t / 20 + desloc);
        const xb = 112 + ub * 856;
        ctx.strokeStyle = c3;
        ctx.globalAlpha = 0.38 * suavizar(Math.min(ub, 1 - ub) / 0.05);
        ctx.lineWidth = 1.4;
        linha(ctx, xb, y0, xb, y0 + 48);
      }
      const u = frac((i + 0.5) / N - t / 20 + desloc);
      const x = 112 + u * 856;
      const e = suavizar(Math.min(u, 1 - u) / 0.05);
      const r = ruido(i * 7.3 + s * 19.1);
      const tipo = r < 0.1 ? 3 : r < 0.32 ? 1 : r < 0.62 ? 2 : 0;
      ctx.globalAlpha = 0.75 * e;
      ctx.strokeStyle = tinta;
      ctx.fillStyle = tinta;
      if (tipo === 3) {
        nota(ctx, x, y0 + 24, 3, true);
        continue;
      }
      const bruto = 4 + 3.4 * Math.sin(i * 0.8 + s * 2.1) + (ruido(i + s * 31.7) - 0.5) * 4;
      const p = Math.max(-2, Math.min(10, Math.round(bruto)));
      const y = y0 + 48 - p * 6;
      // Linhas suplementares.
      ctx.strokeStyle = c3;
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      for (let q = -2; q >= p; q -= 2) {
        ctx.moveTo(x - 12, y0 + 48 - q * 6);
        ctx.lineTo(x + 12, y0 + 48 - q * 6);
      }
      for (let q = 10; q <= p; q += 2) {
        ctx.moveTo(x - 12, y0 + 48 - q * 6);
        ctx.lineTo(x + 12, y0 + 48 - q * 6);
      }
      ctx.stroke();
      ctx.strokeStyle = tinta;
      nota(ctx, x, y, tipo, p < 4);
      // Anel suave depois de cruzar o cursor.
      const d = CURSOR - x;
      if (d > 0 && d < 90) {
        ctx.strokeStyle = c2;
        ctx.globalAlpha = 0.45 * Math.sin((Math.PI * d) / 90);
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(x, y, 9 + d * 0.32, 0, TAU);
        ctx.stroke();
      }
    }
  }

  // Notas soltas subindo pelas margens laterais.
  ctx.fillStyle = c2;
  ctx.strokeStyle = c2;
  for (let k = 0; k < 8; k++) {
    const f = frac(t / 14 + ruido(k + 3.1));
    const x = (k % 2 ? 835 : 55) + ruido(k + 8.7) * 110 + 9 * Math.sin(f * TAU + k);
    const y = 425 - f * 260;
    ctx.globalAlpha = 0.4 * Math.sin(Math.PI * f);
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(0.15 * Math.sin(f * 5 + k));
    nota(ctx, 0, 0, k % 3, true);
    ctx.restore();
  }
  ctx.restore();
};

/* ------------------------------------------------------------------ */
/* ondas-sonoras: alto-falante emitindo frentes de onda, diapasão,      */
/* harmônicos 1–3 viajando no topo, osciloscópio com a soma e espectro. */
/* ------------------------------------------------------------------ */

const ondasSonoras: DesenharCena = (ctx, { largura, altura, t, cores }) => {
  const [c0, c1, c2, c3] = cores.manchas;
  const harm = [c1, c2, c3];
  iniciar(ctx, largura, altura);

  // Harmônicos no topo: mesma velocidade, frequência proporcional a n.
  for (let n = 1; n <= 3; n++) {
    const yc = 18 + n * 42;
    ctx.strokeStyle = c3;
    ctx.globalAlpha = 0.12;
    ctx.lineWidth = 1;
    linha(ctx, 70, yc, 960, yc);
    ctx.fillStyle = harm[n - 1];
    ctx.globalAlpha = 0.6;
    ctx.beginPath();
    for (let k = 0; k < n; k++) circulo(ctx, 42, yc + (k - (n - 1) / 2) * 9, 2.8);
    ctx.fill();
    ctx.strokeStyle = harm[n - 1];
    ctx.globalAlpha = 0.55;
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (let x = 70; x <= 960; x += 5) {
      const env = suavizar((x - 70) / 50) * suavizar((960 - x) / 50);
      const y = yc + 15 * env * Math.sin(TAU * n * ((x - 70) / 445 - t / 8));
      if (x === 70) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
  }

  // Alto-falante à esquerda com cone pulsando.
  const v = 2 * Math.sin(TAU * t * 0.75);
  ctx.strokeStyle = c3;
  ctx.fillStyle = c3;
  ctx.lineWidth = 2.4;
  ctx.globalAlpha = 0.1;
  ctx.fillRect(14, 272, 28, 56);
  ctx.beginPath();
  ctx.moveTo(42, 282);
  ctx.lineTo(92 + v, 228);
  ctx.lineTo(92 + v, 372);
  ctx.lineTo(42, 318);
  ctx.closePath();
  ctx.fill();
  ctx.globalAlpha = 0.55;
  ctx.strokeRect(14, 272, 28, 56);
  ctx.stroke();
  ctx.beginPath();
  ctx.ellipse(92 + v, 300, 9, 72, 0, -Math.PI / 2, Math.PI / 2);
  ctx.moveTo(66 + v * 0.6, 282);
  ctx.ellipse(66 + v * 0.6, 300, 6, 18, 0, -Math.PI / 2, Math.PI / 2);
  ctx.stroke();

  // Frentes de onda saindo do alto-falante.
  ctx.strokeStyle = c0;
  ctx.lineWidth = 2.4;
  for (let k = 0; k < 7; k++) {
    const f = frac(t / 7 + k / 7);
    const span = 0.8 - 0.3 * f;
    ctx.globalAlpha = 0.5 * (1 - f) * (1 - f) * suavizar(f / 0.06);
    ctx.beginPath();
    ctx.arc(100, 300, 20 + f * 330, -span, span);
    ctx.stroke();
  }

  // Diapasão à direita, hastes vibrando, e seus arcos para a esquerda.
  const vib = 2.6 * Math.sin(TAU * t * 1.3);
  ctx.strokeStyle = c3;
  ctx.fillStyle = c3;
  ctx.globalAlpha = 0.6;
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.moveTo(900 - vib, 225);
  ctx.lineTo(900, 425);
  ctx.arc(915, 425, 15, Math.PI, 0, true);
  ctx.lineTo(930 + vib, 225);
  ctx.moveTo(915, 440);
  ctx.lineTo(915, 552);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(915, 556, 7, 0, TAU);
  ctx.fill();
  ctx.strokeStyle = c1;
  ctx.lineWidth = 2;
  for (let k = 0; k < 5; k++) {
    const f = frac(t / 5 + k / 5);
    ctx.globalAlpha = 0.45 * (1 - f) * (1 - f) * suavizar(f / 0.08);
    ctx.beginPath();
    ctx.arc(915, 320, 30 + f * 190, Math.PI - 0.55, Math.PI + 0.55);
    ctx.stroke();
  }

  // Osciloscópio na base: componentes tênues e a soma em destaque.
  const ox = 250;
  const ow = 500;
  const oy = 520;
  const onda = (n: number, x: number): number => Math.sin(TAU * n * ((x - ox) / 250 - t / 8));
  ctx.strokeStyle = c3;
  ctx.lineWidth = 1;
  ctx.globalAlpha = 0.1;
  ctx.beginPath();
  for (let x = ox + 50; x < ox + ow; x += 50) {
    ctx.moveTo(x, 462);
    ctx.lineTo(x, 578);
  }
  for (let y = 491; y < 578; y += 29) {
    ctx.moveTo(ox, y);
    ctx.lineTo(ox + ow, y);
  }
  ctx.stroke();
  ctx.globalAlpha = 0.4;
  ctx.lineWidth = 1.6;
  ctx.strokeRect(ox, 462, ow, 116);
  for (let n = 1; n <= 3; n++) {
    ctx.strokeStyle = harm[n - 1];
    ctx.globalAlpha = 0.2;
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    for (let x = ox; x <= ox + ow; x += 5) {
      const y = oy + (22 / n) * onda(n, x);
      if (x === ox) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
  const soma = (x: number): number => oy + 22 * (onda(1, x) + onda(2, x) / 2 + onda(3, x) / 3);
  ctx.strokeStyle = c0;
  ctx.globalAlpha = 0.75;
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  for (let x = ox; x <= ox + ow; x += 4) {
    if (x === ox) ctx.moveTo(x, soma(x));
    else ctx.lineTo(x, soma(x));
  }
  ctx.stroke();
  const fv = frac(t / 6);
  const sx = ox + fv * ow;
  ctx.fillStyle = c2;
  ctx.globalAlpha = 0.8 * suavizar(Math.min(fv, 1 - fv) / 0.05);
  ctx.beginPath();
  ctx.arc(sx, soma(sx), 4, 0, TAU);
  ctx.fill();

  // Espectro: barras 1/n respirando no canto inferior esquerdo.
  for (let n = 1; n <= 6; n++) {
    const h = (92 / n) * (0.88 + 0.12 * Math.sin(t * 1.1 + n * 1.7));
    ctx.fillStyle = harm[(n - 1) % 3];
    ctx.globalAlpha = 0.4;
    ctx.fillRect(28 + (n - 1) * 26, 572 - h, 15, h);
  }
  ctx.strokeStyle = c3;
  ctx.lineWidth = 1.5;
  linha(ctx, 20, 574, 185, 574);
  ctx.restore();
};

/* ------------------------------------------------------------------ */
/* percussao: caixa com baquetas alternadas, prato no pedestal, bumbo, */
/* metrônomo e uma fileira de pulsos — tudo no mesmo andamento.         */
/* ------------------------------------------------------------------ */

/** Baqueta afilada do cabo (bx, by) até a ponta; ergue ∈ [0, 1]. */
function baqueta(ctx: Ctx, bx: number, by: number, hx: number, hy: number, ergue: number): void {
  const comp = Math.hypot(hx - bx, hy - by);
  ctx.save();
  ctx.translate(bx, by);
  ctx.rotate(Math.atan2(hy - by, hx - bx) - ergue * 0.5);
  ctx.beginPath();
  ctx.moveTo(0, -3.5);
  ctx.lineTo(comp - 10, -1.8);
  ctx.lineTo(comp - 10, 1.8);
  ctx.lineTo(0, 3.5);
  ctx.closePath();
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(comp - 5, 0, 6, 3.6, 0, 0, TAU);
  ctx.fill();
  ctx.restore();
}

/** Pontos de batida das baquetas na pele e seus cabos. */
const GOLPES = [
  { bx: -25, by: 330, hx: 128, hy: 470 },
  { bx: 45, by: 262, hx: 204, hy: 462 },
];

const percussao: DesenharCena = (ctx, { largura, altura, t, cores }) => {
  const [c0, c1, c2, c3] = cores.manchas;
  iniciar(ctx, largura, altura);
  const B = 1.2;

  // Metrônomo: pêndulo atinge o extremo a cada batida.
  ctx.strokeStyle = c3;
  ctx.fillStyle = c3;
  ctx.globalAlpha = 0.08;
  ctx.beginPath();
  ctx.moveTo(52, 205);
  ctx.lineTo(86, 28);
  ctx.lineTo(134, 28);
  ctx.lineTo(168, 205);
  ctx.closePath();
  ctx.fill();
  ctx.globalAlpha = 0.5;
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.strokeRect(44, 205, 132, 12);
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  for (let k = 0; k < 7; k++) {
    const w = k % 2 ? 5 : 9;
    ctx.moveTo(110 - w, 60 + k * 17);
    ctx.lineTo(110 + w, 60 + k * 17);
  }
  ctx.stroke();
  ctx.save();
  ctx.translate(110, 188);
  ctx.rotate(0.4 * Math.cos((Math.PI * t) / B));
  ctx.strokeStyle = c0;
  ctx.globalAlpha = 0.7;
  ctx.lineWidth = 2.5;
  linha(ctx, 0, 0, 0, -140);
  ctx.fillStyle = c2;
  ctx.fillRect(-9, -98, 18, 13);
  ctx.beginPath();
  ctx.arc(0, 0, 4, 0, TAU);
  ctx.fill();
  ctx.restore();

  // Caixa: casco, aros, tirantes e pele.
  const cx = 165;
  const cy = 468;
  const rx = 115;
  const ry = 28;
  const h = 78;
  ctx.fillStyle = c0;
  ctx.strokeStyle = c0;
  ctx.beginPath();
  ctx.moveTo(cx - rx, cy);
  ctx.lineTo(cx - rx, cy + h);
  ctx.ellipse(cx, cy + h, rx, ry, 0, Math.PI, 0, true);
  ctx.lineTo(cx + rx, cy);
  ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI, false);
  ctx.closePath();
  ctx.globalAlpha = 0.1;
  ctx.fill();
  ctx.globalAlpha = 0.55;
  ctx.lineWidth = 2.5;
  ctx.stroke();
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.ellipse(cx, cy, rx, ry, 0, 0, TAU);
  ctx.stroke();
  ctx.fillStyle = c1;
  ctx.globalAlpha = 0.1;
  ctx.beginPath();
  ctx.ellipse(cx, cy, rx - 5, ry - 3, 0, 0, TAU);
  ctx.fill();
  ctx.strokeStyle = c0;
  ctx.fillStyle = c0;
  ctx.lineWidth = 1.5;
  for (let k = 0; k < 8; k++) {
    const th = (Math.PI * (k + 0.5)) / 8;
    const x = cx + rx * Math.cos(th);
    const dy = ry * Math.sin(th);
    ctx.globalAlpha = 0.4;
    linha(ctx, x, cy + dy + 5, x, cy + h + dy - 5);
    ctx.globalAlpha = 0.5;
    ctx.fillRect(x - 3, cy + dy + h / 2 - 8, 6, 16);
  }

  // Ondulações na pele (recortadas) e baquetas alternadas a cada meia batida.
  ctx.save();
  ctx.beginPath();
  ctx.ellipse(cx, cy, rx - 5, ry - 3, 0, 0, TAU);
  ctx.clip();
  ctx.strokeStyle = c2;
  ctx.lineWidth = 1.6;
  for (let s = 0; s < 2; s++) {
    const g = GOLPES[s];
    const f = frac(t / B + s * 0.5);
    const raio = 6 + f * 95;
    ctx.globalAlpha = 0.45 * Math.pow(1 - f, 1.5);
    ctx.beginPath();
    ctx.ellipse(g.hx, g.hy, raio, raio * 0.26, 0, 0, TAU);
    ctx.moveTo(g.hx + raio * 0.6, g.hy);
    ctx.ellipse(g.hx, g.hy, raio * 0.6, raio * 0.156, 0, 0, TAU);
    ctx.stroke();
  }
  ctx.restore();
  ctx.fillStyle = c3;
  ctx.globalAlpha = 0.6;
  for (let s = 0; s < 2; s++) {
    const g = GOLPES[s];
    const ergue = Math.sin(Math.PI * Math.pow(frac(t / B + s * 0.5), 0.75)) ** 2;
    baqueta(ctx, g.bx, g.by, g.hx, g.hy, ergue);
  }

  // Prato no pedestal: oscila amortecido a cada quatro batidas.
  const idade = frac(t / (4 * B)) * 4 * B;
  const amort = Math.exp(-idade * 0.9);
  const inclina = -0.08 + 0.07 * amort * Math.sin(idade * 7);
  ctx.strokeStyle = c3;
  ctx.globalAlpha = 0.45;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(845, 105);
  ctx.lineTo(845, 345);
  ctx.moveTo(845, 290);
  ctx.lineTo(808, 340);
  ctx.moveTo(845, 290);
  ctx.lineTo(882, 340);
  ctx.stroke();
  ctx.save();
  ctx.translate(845, 105);
  ctx.rotate(inclina);
  ctx.fillStyle = c1;
  ctx.strokeStyle = c1;
  ctx.globalAlpha = 0.12;
  ctx.beginPath();
  ctx.ellipse(0, 0, 112, 17, 0, 0, TAU);
  ctx.fill();
  ctx.globalAlpha = 0.6;
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.globalAlpha = 0.22;
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let g = 32; g <= 80; g += 24) {
    ctx.moveTo(g, 0);
    ctx.ellipse(0, 0, g, (g * 17) / 112, 0, 0, TAU);
  }
  ctx.stroke();
  ctx.globalAlpha = 0.35;
  ctx.beginPath();
  ctx.ellipse(0, -3, 22, 8, 0, 0, TAU);
  ctx.fill();
  ctx.strokeStyle = c2;
  ctx.globalAlpha = 0.5;
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.ellipse(0, 0, 96, 14.5, 0, t * 1.3, t * 1.3 + 0.7);
  ctx.stroke();
  ctx.restore();
  ctx.strokeStyle = c1;
  ctx.lineWidth = 1.6;
  for (let lado = -1; lado <= 1; lado += 2) {
    const ex = 845 + lado * 112 * Math.cos(inclina);
    const ey = 105 + lado * 112 * Math.sin(inclina);
    const base = lado > 0 ? 0 : Math.PI;
    for (let k = 0; k < 3; k++) {
      ctx.globalAlpha = 0.45 * amort * (1 - k * 0.25);
      ctx.beginPath();
      ctx.arc(ex, ey, 10 + k * 7, base - 0.6, base + 0.6);
      ctx.stroke();
    }
  }

  // Bumbo de frente, cortado pela borda inferior direita; pulsa a cada 2 batidas.
  const kf = frac(t / (2 * B));
  const bump = (1 - kf) ** 3 * suavizar(kf / 0.05);
  const R = 140 * (1 + 0.012 * bump);
  const bx = 872;
  const by = 612;
  ctx.fillStyle = c0;
  ctx.strokeStyle = c0;
  ctx.globalAlpha = 0.07;
  ctx.beginPath();
  ctx.arc(bx, by, R, 0, TAU);
  ctx.fill();
  ctx.globalAlpha = 0.5;
  ctx.lineWidth = 5;
  ctx.stroke();
  ctx.globalAlpha = 0.3;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.arc(bx, by, R - 12, 0, TAU);
  ctx.stroke();
  ctx.strokeStyle = c3;
  ctx.globalAlpha = 0.45;
  ctx.lineWidth = 7;
  ctx.beginPath();
  for (let k = 0; k < 11; k++) {
    const th = Math.PI + ((k + 0.5) * Math.PI) / 11;
    ctx.moveTo(bx + Math.cos(th) * (R - 4), by + Math.sin(th) * (R - 4));
    ctx.lineTo(bx + Math.cos(th) * (R + 9), by + Math.sin(th) * (R + 9));
  }
  ctx.stroke();
  ctx.strokeStyle = c2;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(bx, by, R * 0.42, 0, TAU);
  ctx.stroke();
  ctx.globalAlpha = 0.4 * (1 - kf) * (1 - kf) * suavizar(kf / 0.05);
  ctx.beginPath();
  ctx.arc(bx, by, R * (0.42 + 0.5 * kf), 0, TAU);
  ctx.stroke();

  // Fileira de 8 pulsos (colcheias) na base, com acentos nos tempos fortes.
  const pos = frac(t / (4 * B)) * 8;
  ctx.strokeStyle = c3;
  ctx.globalAlpha = 0.15;
  ctx.lineWidth = 1;
  linha(ctx, 320, 562, 680, 562);
  ctx.fillStyle = c2;
  for (let i = 0; i < 8; i++) {
    let d = Math.abs(pos - i);
    d = Math.min(d, 8 - d);
    const g = suavizar(1 - d);
    ctx.globalAlpha = 0.16 + 0.5 * g;
    ctx.beginPath();
    ctx.arc(330 + i * 48.5, 562, (i % 4 === 0 ? 6.5 : 5) + 2.5 * g, 0, TAU);
    ctx.fill();
  }
  ctx.restore();
};

/* ------------------------------------------------------------------ */
/* cordas-vibrantes: monocórdio com modos 1–4 no topo, violão deitado   */
/* na base e lira na margem direita.                                    */
/* ------------------------------------------------------------------ */

const cordasVibrantes: DesenharCena = (ctx, { largura, altura, t, cores }) => {
  const [c0, c1, c2, c3] = cores.manchas;
  iniciar(ctx, largura, altura);

  // Monocórdio: cada corda num modo n, com envoltória e nós marcados.
  const xa = 70;
  const xb = 930;
  const comp = xb - xa;
  const S = 120;
  for (let j = 0; j < 4; j++) {
    const n = j + 1;
    const y0 = 40 + j * 38;
    const cor = cores.manchas[j];
    const osc = Math.cos((TAU * t * n) / 6 + j * 0.9);
    ctx.fillStyle = c3;
    ctx.strokeStyle = c3;
    ctx.globalAlpha = 0.45;
    ctx.beginPath();
    circulo(ctx, 40, y0, 4.5);
    circulo(ctx, 960, y0, 4.5);
    for (let a = xa; a <= xb; a += comp) {
      ctx.moveTo(a, y0);
      ctx.lineTo(a - 7, y0 + 11);
      ctx.lineTo(a + 7, y0 + 11);
      ctx.closePath();
    }
    ctx.fill();
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(40, y0);
    ctx.lineTo(xa, y0);
    ctx.moveTo(xb, y0);
    ctx.lineTo(960, y0);
    ctx.stroke();
    ctx.strokeStyle = cor;
    ctx.globalAlpha = 0.14;
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let sg = -1; sg <= 1; sg += 2) {
      for (let i = 0; i <= S; i++) {
        const y = y0 + sg * 13 * Math.sin((n * Math.PI * i) / S);
        if (i === 0) ctx.moveTo(xa, y);
        else ctx.lineTo(xa + (comp * i) / S, y);
      }
    }
    ctx.stroke();
    ctx.globalAlpha = 0.7;
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (let i = 0; i <= S; i++) {
      const y = y0 + 13 * osc * Math.sin((n * Math.PI * i) / S);
      if (i === 0) ctx.moveTo(xa, y);
      else ctx.lineTo(xa + (comp * i) / S, y);
    }
    ctx.stroke();
    ctx.fillStyle = cor;
    ctx.globalAlpha = 0.6;
    ctx.beginPath();
    for (let k = 1; k < n; k++) circulo(ctx, xa + (comp * k) / n, y0, 3);
    ctx.fill();
  }

  // Violão deitado na base: corpo, boca, cavalete, braço com trastes.
  ctx.fillStyle = c1;
  ctx.strokeStyle = c1;
  ctx.beginPath();
  ctx.moveTo(30, 530);
  ctx.bezierCurveTo(30, 470, 70, 452, 115, 452);
  ctx.bezierCurveTo(150, 452, 165, 476, 195, 478);
  ctx.bezierCurveTo(222, 480, 232, 466, 262, 467);
  ctx.bezierCurveTo(292, 468, 306, 495, 306, 530);
  ctx.bezierCurveTo(306, 565, 292, 592, 262, 593);
  ctx.bezierCurveTo(232, 594, 222, 580, 195, 582);
  ctx.bezierCurveTo(165, 584, 150, 608, 115, 608);
  ctx.bezierCurveTo(70, 608, 30, 590, 30, 530);
  ctx.closePath();
  ctx.globalAlpha = 0.1;
  ctx.fill();
  ctx.globalAlpha = 0.55;
  ctx.lineWidth = 2.5;
  ctx.stroke();
  ctx.fillStyle = c3;
  ctx.strokeStyle = c3;
  ctx.globalAlpha = 0.3;
  ctx.beginPath();
  ctx.arc(250, 530, 22, 0, TAU);
  ctx.fill();
  ctx.globalAlpha = 0.45;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  circulo(ctx, 250, 530, 27);
  circulo(ctx, 250, 530, 31);
  ctx.stroke();
  ctx.fillRect(88, 505, 12, 50);
  ctx.globalAlpha = 0.08;
  ctx.fillRect(306, 515, 574, 30);
  ctx.beginPath();
  ctx.moveTo(880, 513);
  ctx.lineTo(970, 500);
  ctx.lineTo(978, 560);
  ctx.lineTo(880, 547);
  ctx.closePath();
  ctx.fill();
  ctx.globalAlpha = 0.45;
  ctx.stroke();
  ctx.strokeRect(306, 515, 574, 30);
  const sela = 102;
  const escala = 880 - sela;
  ctx.beginPath();
  for (let k = 1; k <= 20; k++) {
    const x = 880 - escala * (1 - Math.pow(2, -k / 12));
    if (x < 312) break;
    ctx.moveTo(x, 515);
    ctx.lineTo(x, 545);
  }
  ctx.stroke();
  ctx.lineWidth = 4;
  linha(ctx, 880, 514, 880, 546);
  ctx.beginPath();
  for (let k = 3; k <= 17; k += 2) {
    if (k === 11 || k === 13) continue;
    const xm = 880 - escala * (1 - Math.pow(2, -(k - 0.5) / 12));
    circulo(ctx, xm, 530, 2.6);
  }
  const x12 = 880 - escala * (1 - Math.pow(2, -11.5 / 12));
  circulo(ctx, x12, 523, 2.6);
  circulo(ctx, x12, 537, 2.6);
  ctx.fill();
  ctx.lineWidth = 2;
  for (let k = 0; k < 3; k++) {
    const px = 902 + k * 24;
    linha(ctx, px, 509 - k * 3, px, 497);
    linha(ctx, px, 551 + k * 3, px, 563);
    ctx.beginPath();
    circulo(ctx, px, 493, 5);
    circulo(ctx, px, 567, 5);
    ctx.fill();
  }

  // Seis cordas do violão vibrando no modo fundamental.
  ctx.strokeStyle = c0;
  ctx.globalAlpha = 0.65;
  for (let s = 0; s < 6; s++) {
    const ys = 519 + s * 4.4;
    const amp = 2.6 * Math.sin(TAU * t * (0.55 + 0.12 * s) + s);
    ctx.lineWidth = 0.8 + s * 0.25;
    ctx.beginPath();
    for (let i = 0; i <= 48; i++) {
      const y = ys + amp * Math.sin((Math.PI * i) / 48);
      if (i === 0) ctx.moveTo(sela, y);
      else ctx.lineTo(sela + (escala * i) / 48, y);
    }
    const peg = 902 + (s % 3) * 24;
    ctx.lineTo(peg, s < 3 ? 509 - (s % 3) * 3 : 551 + (s % 3) * 3);
    ctx.stroke();
  }

  // Lira na margem direita.
  ctx.strokeStyle = c2;
  ctx.fillStyle = c2;
  ctx.globalAlpha = 0.55;
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(882, 420);
  ctx.bezierCurveTo(838, 370, 872, 262, 848, 196);
  ctx.moveTo(938, 420);
  ctx.bezierCurveTo(982, 370, 948, 262, 972, 196);
  ctx.stroke();
  ctx.lineWidth = 5;
  linha(ctx, 843, 214, 977, 214);
  ctx.beginPath();
  ctx.ellipse(910, 424, 48, 14, 0, 0, TAU);
  ctx.globalAlpha = 0.12;
  ctx.fill();
  ctx.globalAlpha = 0.5;
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.strokeStyle = c0;
  ctx.globalAlpha = 0.6;
  ctx.lineWidth = 1.4;
  for (let k = 0; k < 5; k++) {
    const x0 = 882 + k * 14;
    const amp = 3.2 * Math.sin(TAU * t * (0.4 + 0.07 * k) + k * 1.3);
    ctx.beginPath();
    for (let i = 0; i <= 20; i++) {
      const v = i / 20;
      const x = x0 + amp * Math.sin(Math.PI * v);
      if (i === 0) ctx.moveTo(x, 218);
      else ctx.lineTo(x, 218 + 196 * v);
    }
    ctx.stroke();
  }
  ctx.restore();
};

/* ------------------------------------------------------------------ */
/* piano: teclados espelhados nas bordas superior e inferior; teclas   */
/* baixam seguindo melodias em ciclo de 12 s e soltam notas discretas.  */
/* ------------------------------------------------------------------ */

const KW = LARGURA / 28;
const SEMI_BRANCA = [0, 2, 4, 5, 7, 9, 11];
const SEMI_PRETA = [1, 3, 6, 8, 10];
/** Índice da branca na oitava (-1 se preta) e branca à esquerda da preta. */
const BRANCA = [0, -1, 1, -1, 2, 3, -1, 4, -1, 5, -1, 6];
const PRETA = [-1, 0, -1, 1, -1, -1, 3, -1, 4, -1, 5, -1];
const MEL_BAIXO = [24, 28, 31, 36, 35, 31, 30, 26, 29, 33, 36, 41, 40, 36, 39, 31];
const MEL_ALTO = [12, 19, 16, 19, 14, 21, 17, 21, 10, 17, 13, 17, 12, 19, 15, 22];
const CICLO_PIANO = 12;

function teclaX(semi: number): number {
  const oit = Math.floor(semi / 12);
  const r = semi % 12;
  return BRANCA[r] >= 0 ? (oit * 7 + BRANCA[r] + 0.5) * KW : (oit * 7 + PRETA[r] + 1) * KW;
}

function idadeEvento(t: number, j: number, atraso: number): number {
  return frac((t - j * 0.75 - atraso) / CICLO_PIANO) * CICLO_PIANO;
}

function pressao(mel: readonly number[], semi: number, t: number, atraso: number): number {
  let p = 0;
  for (let j = 0; j < mel.length; j++) {
    if (mel[j] !== semi) continue;
    const a = idadeEvento(t, j, atraso);
    p = Math.max(p, suavizar(a / 0.15) * (1 - suavizar((a - 0.55) / 0.3)));
  }
  return p;
}

/** Teclado de 4 oitavas; `costas` é a borda das pretas, `sentido` aponta para a borda da tela. */
function teclado(
  ctx: Ctx,
  costas: number,
  sentido: number,
  mel: readonly number[],
  atraso: number,
  t: number,
  manchas: readonly string[],
  destaque: string,
): void {
  const fim = sentido > 0 ? ALTURA + 2 : -2;
  const topo = Math.min(costas, fim);
  const alto = Math.abs(fim - costas);
  for (let w = 0; w < 28; w++) {
    const p = pressao(mel, Math.floor(w / 7) * 12 + SEMI_BRANCA[w % 7], t, atraso);
    const x = w * KW + 1;
    ctx.fillStyle = manchas[3];
    ctx.globalAlpha = 0.06;
    ctx.fillRect(x, topo, KW - 2, alto);
    if (p > 0) {
      ctx.fillStyle = destaque;
      ctx.globalAlpha = 0.32 * p;
      ctx.fillRect(x, topo, KW - 2, alto);
      ctx.fillStyle = manchas[0];
      ctx.globalAlpha = 0.25 * p;
      ctx.fillRect(x, sentido > 0 ? costas : costas - 7 * p, KW - 2, 7 * p);
    }
    ctx.strokeStyle = manchas[3];
    ctx.globalAlpha = 0.35;
    ctx.lineWidth = 1.2;
    ctx.strokeRect(x, topo, KW - 2, alto);
  }
  for (let o = 0; o < 4; o++) {
    for (let b = 0; b < SEMI_PRETA.length; b++) {
      const semi = o * 12 + SEMI_PRETA[b];
      const p = pressao(mel, semi, t, atraso);
      const bw = KW * 0.58;
      const bh = 58 - 4 * p;
      const x = teclaX(semi) - bw / 2;
      const y = sentido > 0 ? costas : costas - bh;
      ctx.fillStyle = manchas[3];
      ctx.globalAlpha = 0.42;
      ctx.fillRect(x, y, bw, bh);
      if (p > 0) {
        ctx.fillStyle = destaque;
        ctx.globalAlpha = 0.5 * p;
        ctx.fillRect(x, y, bw, bh);
      }
    }
  }
  // Tampa e feltro.
  ctx.fillStyle = manchas[3];
  ctx.globalAlpha = 0.12;
  ctx.fillRect(0, sentido > 0 ? costas - 12 : costas, LARGURA, 12);
  ctx.strokeStyle = manchas[2];
  ctx.globalAlpha = 0.55;
  ctx.lineWidth = 2.5;
  linha(ctx, 0, costas, LARGURA, costas);
}

function notasSubindo(
  ctx: Ctx,
  costas: number,
  sentido: number,
  mel: readonly number[],
  atraso: number,
  t: number,
  cor: string,
): void {
  ctx.fillStyle = cor;
  ctx.strokeStyle = cor;
  for (let j = 0; j < mel.length; j++) {
    const a = idadeEvento(t, j, atraso);
    if (a > 4.4) continue;
    const q = a / 4.4;
    ctx.globalAlpha = 0.55 * Math.sin(Math.PI * q);
    ctx.save();
    ctx.translate(teclaX(mel[j]) + 7 * Math.sin(q * 4 + j), costas - sentido * (24 + q * 100));
    ctx.scale(0.8, 0.8);
    nota(ctx, 0, 0, j % 3, sentido > 0);
    ctx.restore();
  }
}

const piano: DesenharCena = (ctx, { largura, altura, t, cores }) => {
  const [c0, c1, c2, c3] = cores.manchas;
  iniciar(ctx, largura, altura);
  teclado(ctx, 505, 1, MEL_BAIXO, 0, t, cores.manchas, c1);
  teclado(ctx, 95, -1, MEL_ALTO, 0.375, t, cores.manchas, c2);
  notasSubindo(ctx, 505, 1, MEL_BAIXO, 0, t, c0);
  notasSubindo(ctx, 95, -1, MEL_ALTO, 0.375, t, c3);
  ctx.restore();
};

export const cenas: Record<string, DesenharCena> = {
  partitura,
  'ondas-sonoras': ondasSonoras,
  percussao,
  'cordas-vibrantes': cordasVibrantes,
  piano,
};
