/*
 * Cena "moldes-costura": peças de molde com pences, piques, fio do tecido
 * e margem tracejada; fitas métricas e alfinetes em leve paralaxe.
 */

import type { DesenharCena } from '../../contrato';
import { suavizar } from '../comum';
import type { Ctx, Paleta } from './auxiliares';
import { A, L, TAU, iniciar, onda } from './auxiliares';

/* ------------------------------------------------------------------ */
/* moldes-costura: peças de molde com pences, piques, fio do tecido e   */
/* margem tracejada; fitas métricas e alfinetes em leve paralaxe.       */
/* ------------------------------------------------------------------ */

function seta(ctx: Ctx, x1: number, y1: number, x2: number, y2: number): void {
  const a = Math.atan2(y2 - y1, x2 - x1);
  const h = 7;
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.moveTo(x2 - h * Math.cos(a - 0.4), y2 - h * Math.sin(a - 0.4));
  ctx.lineTo(x2, y2);
  ctx.lineTo(x2 - h * Math.cos(a + 0.4), y2 - h * Math.sin(a + 0.4));
  ctx.moveTo(x1 + h * Math.cos(a - 0.4), y1 + h * Math.sin(a - 0.4));
  ctx.lineTo(x1, y1);
  ctx.lineTo(x1 + h * Math.cos(a + 0.4), y1 + h * Math.sin(a + 0.4));
}

interface Peca {
  x: number;
  y: number;
  rot: number;
  prof: number;
  cor: number;
  cx: number;
  cy: number;
  contorno(c: Ctx): void;
  detalhes(c: Ctx): void;
}

const PECAS: readonly Peca[] = [
  {
    // Frente do corpo: pence de cintura e de busto, piques na cava e no meio.
    x: 46,
    y: 58,
    rot: -0.04,
    prof: 0.8,
    cor: 0,
    cx: 66,
    cy: 96,
    contorno(c) {
      c.moveTo(0, 0);
      c.quadraticCurveTo(38, 4, 48, -28);
      c.lineTo(118, -10);
      c.bezierCurveTo(104, 30, 108, 72, 136, 88);
      c.lineTo(126, 212);
      c.lineTo(0, 222);
      c.closePath();
    },
    detalhes(c) {
      c.moveTo(50, 220);
      c.lineTo(64, 120);
      c.lineTo(78, 217);
      c.moveTo(131, 140);
      c.lineTo(82, 122);
      c.lineTo(129, 164);
      c.moveTo(106, 48);
      c.lineTo(116, 48);
      c.moveTo(0, 110);
      c.lineTo(8, 110);
      seta(c, 26, 40, 26, 190);
    },
  },
  {
    // Manga: cabeça em sino, pence de cotovelo, piques simples e duplos.
    x: 880,
    y: 120,
    rot: 0.07,
    prof: 1,
    cor: 1,
    cx: 0,
    cy: 44,
    contorno(c) {
      c.moveTo(-82, 0);
      c.bezierCurveTo(-62, -16, -34, -86, 0, -88);
      c.bezierCurveTo(34, -86, 62, -16, 82, 0);
      c.lineTo(62, 176);
      c.quadraticCurveTo(0, 184, -62, 176);
      c.closePath();
    },
    detalhes(c) {
      c.moveTo(-70, 104);
      c.lineTo(-40, 112);
      c.lineTo(-68, 122);
      c.moveTo(0, -88);
      c.lineTo(0, -80);
      c.moveTo(-50, -53);
      c.lineTo(-43, -46);
      c.moveTo(50, -53);
      c.lineTo(43, -46);
      c.moveTo(57, -45);
      c.lineTo(50, -38);
      seta(c, 0, -60, 0, 150);
    },
  },
  {
    // Painel de saia evasê com duas pences de cintura.
    x: 128,
    y: 336,
    rot: -0.05,
    prof: 0.6,
    cor: 2,
    cx: 0,
    cy: 90,
    contorno(c) {
      c.moveTo(-46, 0);
      c.quadraticCurveTo(0, 9, 46, 0);
      c.lineTo(84, 170);
      c.quadraticCurveTo(0, 186, -84, 170);
      c.closePath();
    },
    detalhes(c) {
      c.moveTo(-28, 3);
      c.lineTo(-22, 52);
      c.lineTo(-16, 4);
      c.moveTo(16, 4);
      c.lineTo(22, 52);
      c.lineTo(28, 3);
      c.moveTo(60, 86);
      c.lineTo(70, 84);
      seta(c, 0, 30, 0, 150);
    },
  },
  {
    // Gola em meia-lua.
    x: 872,
    y: 394,
    rot: 0.1,
    prof: 0.9,
    cor: 3,
    cx: 0,
    cy: 8,
    contorno(c) {
      c.moveTo(-92, 0);
      c.quadraticCurveTo(0, -44, 92, 0);
      c.lineTo(80, 36);
      c.quadraticCurveTo(0, 0, -80, 36);
      c.closePath();
    },
    detalhes(c) {
      c.moveTo(0, -22);
      c.lineTo(0, -13);
      seta(c, -40, 4, 40, 4);
    },
  },
  {
    // Bolso com dobra superior.
    x: 700,
    y: 498,
    rot: -0.08,
    prof: 1.2,
    cor: 0,
    cx: 0,
    cy: 0,
    contorno(c) {
      c.moveTo(-36, -34);
      c.lineTo(36, -34);
      c.lineTo(36, 18);
      c.lineTo(0, 38);
      c.lineTo(-36, 18);
      c.closePath();
    },
    detalhes(c) {
      c.moveTo(-36, -20);
      c.lineTo(36, -20);
      seta(c, 0, -10, 0, 22);
    },
  },
];

/** x, y da cabeça, ângulo, índice de cor. */
const ALFINETES = [
  120, 120, 0.8, 0, 160, 232, -2.4, 1, 862, 70, 2.3, 2, 902, 250, 0.5, 0, 92, 468, -0.6, 3, 812, 400, 2.7, 1, 730, 476,
  -1.1, 2,
];

function desenharPeca(ctx: Ctx, pc: Peca, ox: number, oy: number, t: number, m: Paleta): void {
  ctx.save();
  ctx.translate(pc.x + ox * pc.prof, pc.y + oy * pc.prof);
  ctx.rotate(pc.rot + 0.015 * onda(t, 13, pc.x * 0.01));
  ctx.strokeStyle = m[pc.cor];
  ctx.fillStyle = m[pc.cor];
  ctx.beginPath();
  pc.contorno(ctx);
  ctx.globalAlpha = 0.06;
  ctx.fill();
  ctx.lineWidth = 1.6;
  ctx.globalAlpha = 0.62;
  ctx.stroke();
  // Linha de costura (margem) tracejada, correndo devagar.
  ctx.save();
  ctx.translate(pc.cx, pc.cy);
  ctx.scale(0.9, 0.9);
  ctx.translate(-pc.cx, -pc.cy);
  ctx.beginPath();
  pc.contorno(ctx);
  ctx.setLineDash([6, 5]);
  ctx.lineDashOffset = -t * 10;
  ctx.lineWidth = 1.2;
  ctx.globalAlpha = 0.42;
  ctx.stroke();
  ctx.restore();
  ctx.beginPath();
  pc.detalhes(ctx);
  ctx.lineWidth = 1.2;
  ctx.globalAlpha = 0.5;
  ctx.stroke();
  ctx.restore();
}

/** Fita métrica ondulada; as marcas deslizam com `desliza` (em unidades). */
function fita(
  ctx: Ctx,
  xa: number,
  xb: number,
  base: number,
  amp: number,
  fase: number,
  desliza: number,
  m: Paleta,
): void {
  const yf = (x: number): number => base + amp * Math.sin(x * 0.006 + fase);
  ctx.beginPath();
  ctx.moveTo(xa, yf(xa) - 11);
  for (let x = xa + 20; x < xb; x += 20) ctx.lineTo(x, yf(x) - 11);
  ctx.lineTo(xb, yf(xb) - 11);
  ctx.lineTo(xb, yf(xb) + 11);
  for (let x = xb - 20; x > xa; x -= 20) ctx.lineTo(x, yf(x) + 11);
  ctx.lineTo(xa, yf(xa) + 11);
  ctx.closePath();
  ctx.fillStyle = m[1];
  ctx.strokeStyle = m[1];
  ctx.globalAlpha = 0.13;
  ctx.fill();
  ctx.lineWidth = 1.2;
  ctx.globalAlpha = 0.5;
  ctx.stroke();
  const x0 = xa + (((-desliza % 10) + 10) % 10);
  ctx.beginPath();
  for (let x = x0; x < xb; x += 10) {
    const cm = Math.round((x - xa + desliza) / 10);
    const h = cm % 10 === 0 ? 9 : cm % 5 === 0 ? 6 : 3.5;
    const y = yf(x) - 11;
    ctx.moveTo(x, y);
    ctx.lineTo(x, y + h);
  }
  ctx.strokeStyle = m[3];
  ctx.lineWidth = 1;
  ctx.globalAlpha = 0.55;
  ctx.stroke();
  ctx.font = '600 8px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = m[3];
  for (let x = x0; x < xb; x += 10) {
    const cm = Math.round((x - xa + desliza) / 10);
    if (cm % 10 !== 0) continue;
    ctx.globalAlpha = 0.6 * suavizar((x - xa - 8) / 24) * suavizar((xb - x) / 24);
    ctx.fillText(String(cm % 150), x, yf(x) + 4);
  }
  // Ponteira metálica.
  ctx.beginPath();
  ctx.rect(xa - 6, yf(xa) - 12, 10, 24);
  ctx.fillStyle = m[3];
  ctx.globalAlpha = 0.35;
  ctx.fill();
  ctx.globalAlpha = 0.6;
  ctx.stroke();
}

const moldesCostura: DesenharCena = (ctx, { largura, altura, t, cores }) => {
  const m = cores.manchas;
  iniciar(ctx, largura, altura);
  const ox = 16 * onda(t, 14);
  const oy = 9 * onda(t, 10, 1.3);

  // Base de corte quadriculada, camada mais funda.
  const gx = (((ox * 0.25) % 40) + 40) % 40;
  const gy = (((oy * 0.25) % 40) + 40) % 40;
  ctx.beginPath();
  for (let x = gx - 40; x <= L; x += 40) {
    ctx.moveTo(x, 0);
    ctx.lineTo(x, A);
  }
  for (let y = gy - 40; y <= A; y += 40) {
    ctx.moveTo(0, y);
    ctx.lineTo(L, y);
  }
  ctx.strokeStyle = m[3];
  ctx.lineWidth = 1;
  ctx.globalAlpha = 0.05;
  ctx.stroke();

  for (const pc of PECAS) desenharPeca(ctx, pc, ox, oy, t, m);

  ctx.save();
  ctx.translate(ox * 1.3, oy * 1.3);
  fita(ctx, -30, 1030, 566, 9, 0.8 + 0.3 * onda(t, 14), t * 8, m);
  fita(ctx, 236, 764, 28, 6, 2 + 0.3 * onda(t, 12, 1), 40 + t * 5, m);
  // Alfinetes: haste fina e cabeça redonda.
  for (let i = 0; i < ALFINETES.length; i += 4) {
    const x = ALFINETES[i];
    const y = ALFINETES[i + 1];
    const a = ALFINETES[i + 2] + 0.05 * onda(t, 9, i);
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + 32 * Math.cos(a), y + 32 * Math.sin(a));
    ctx.strokeStyle = m[3];
    ctx.lineWidth = 1.1;
    ctx.globalAlpha = 0.6;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(x, y, 3.6, 0, TAU);
    ctx.fillStyle = m[ALFINETES[i + 3]];
    ctx.globalAlpha = 0.8;
    ctx.fill();
  }
  ctx.restore();
  ctx.restore();
};

export { moldesCostura };
