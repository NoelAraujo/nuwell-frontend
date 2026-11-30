/*
 * Cena "linhas-agulhas": carretéis nos cantos e linhas curvas passando
 * pelo olho de agulhas que flutuam junto às bordas.
 */

import type { DesenharCena } from '../../contrato';
import { frac } from '../comum';
import type { Ctx } from './auxiliares';
import { TAU, agulha, fioCurvo, iniciar, onda } from './auxiliares';

/* ------------------------------------------------------------------ */
/* linhas-agulhas: carretéis nos cantos, linhas curvas passando pelo    */
/* olho de agulhas que flutuam junto às bordas.                         */
/* ------------------------------------------------------------------ */

function carretel(ctx: Ctx, esc: number, linha: string, madeira: string, fundo: string, t: number): void {
  ctx.save();
  ctx.scale(esc, esc);
  ctx.lineWidth = 1.3;
  const flange = (y: number): void => {
    ctx.beginPath();
    ctx.ellipse(0, y, 34, 9, 0, Math.PI, TAU);
    ctx.ellipse(0, y + 5, 34, 9, 0, 0, Math.PI);
    ctx.closePath();
    ctx.fillStyle = fundo;
    ctx.globalAlpha = 1;
    ctx.fill();
    ctx.fillStyle = madeira;
    ctx.strokeStyle = madeira;
    ctx.globalAlpha = 0.16;
    ctx.fill();
    ctx.globalAlpha = 0.6;
    ctx.stroke();
    ctx.beginPath();
    ctx.ellipse(0, y, 34, 9, 0, 0, Math.PI);
    ctx.stroke();
  };
  flange(41);
  // Corpo com a linha enrolada.
  ctx.beginPath();
  ctx.moveTo(-26, -39);
  ctx.lineTo(-26, 41);
  ctx.ellipse(0, 41, 26, 6, 0, Math.PI, 0, true);
  ctx.lineTo(26, -39);
  ctx.closePath();
  ctx.fillStyle = fundo;
  ctx.globalAlpha = 1;
  ctx.fill();
  ctx.fillStyle = linha;
  ctx.strokeStyle = linha;
  ctx.globalAlpha = 0.3;
  ctx.fill();
  ctx.globalAlpha = 0.55;
  ctx.stroke();
  ctx.lineWidth = 1;
  for (let i = 0; i < 10; i++) {
    const fi = frac(i / 10 + t / 14);
    const y = -34 + 70 * fi;
    ctx.beginPath();
    ctx.moveTo(26 * Math.cos(0.1), y + 6 * Math.sin(0.1));
    ctx.ellipse(0, y, 26, 6, 0, 0.1, Math.PI - 0.1);
    ctx.globalAlpha = 0.5 * Math.sin(fi * Math.PI);
    ctx.stroke();
  }
  flange(-44);
  ctx.beginPath();
  ctx.ellipse(0, -44, 6, 2.2, 0, 0, TAU);
  ctx.fillStyle = fundo;
  ctx.globalAlpha = 1;
  ctx.fill();
  ctx.globalAlpha = 0.6;
  ctx.stroke();
  ctx.restore();
}

/** Carretel (x, y, ângulo, escala, lado da saída, cor, madeira) + agulha (x, y, ângulo, comp, deriva x/y, fase). */
interface Conjunto {
  cx: number;
  cy: number;
  ca: number;
  esc: number;
  lado: number;
  cor: number;
  madeira: number;
  ax: number;
  ay: number;
  aa: number;
  comp: number;
  mx: number;
  my: number;
  f: number;
}

const CONJUNTOS: readonly Conjunto[] = [
  {
    cx: 92,
    cy: 120,
    ca: -0.1,
    esc: 1,
    lado: 1,
    cor: 0,
    madeira: 3,
    ax: 420,
    ay: 62,
    aa: 0.04,
    comp: 140,
    mx: 40,
    my: 6,
    f: 0,
  },
  {
    cx: 908,
    cy: 478,
    ca: 0.1,
    esc: 1,
    lado: -1,
    cor: 1,
    madeira: 3,
    ax: 600,
    ay: 545,
    aa: Math.PI - 0.04,
    comp: 140,
    mx: 40,
    my: 6,
    f: 2,
  },
  {
    cx: 96,
    cy: 482,
    ca: 0.15,
    esc: 0.82,
    lado: -1,
    cor: 2,
    madeira: 3,
    ax: 50,
    ay: 395,
    aa: -Math.PI / 2 + 0.05,
    comp: 120,
    mx: 4,
    my: 22,
    f: 4,
  },
  {
    cx: 906,
    cy: 118,
    ca: -0.08,
    esc: 0.86,
    lado: 1,
    cor: 3,
    madeira: 0,
    ax: 952,
    ay: 205,
    aa: Math.PI / 2 - 0.05,
    comp: 120,
    mx: 4,
    my: 22,
    f: 1,
  },
];

const linhasAgulhas: DesenharCena = (ctx, { largura, altura, t, cores }) => {
  const m = cores.manchas;
  const fundo = cores.fundo;
  iniciar(ctx, largura, altura);

  // Fios soltos ondulando junto às bordas.
  for (let w = 0; w < 2; w++) {
    const base = w === 0 ? 20 : 584;
    const xa = w === 0 ? 600 : 150;
    ctx.beginPath();
    for (let x = xa; x <= xa + 260; x += 8) {
      const y = base + 5 * Math.sin(x * 0.018 + t * 0.7 + w) + 3 * Math.sin(x * 0.041 - t * 0.45);
      if (x === xa) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.strokeStyle = m[w === 0 ? 2 : 0];
    ctx.lineWidth = 1.3;
    ctx.globalAlpha = 0.32;
    ctx.stroke();
  }

  // Agulhas soltas, sem linha.
  agulha(ctx, 600, 128, 0.32 + 0.05 * onda(t, 10), 96, m[3], fundo, 0.5);
  agulha(ctx, 250, 500, -0.3 + 0.05 * onda(t, 12, 2), 96, m[3], fundo, 0.5);

  for (const c of CONJUNTOS) {
    const cos = Math.cos(c.ca);
    const sin = Math.sin(c.ca);
    const lx = c.lado * 26 * c.esc;
    const ly = 8 * c.esc;
    const sx = c.cx + cos * lx - sin * ly;
    const sy = c.cy + sin * lx + cos * ly;
    const ax = c.ax + c.mx * onda(t, 12, c.f);
    const ay = c.ay + c.my * onda(t, 9, c.f + 1);
    const ang = c.aa + 0.05 * onda(t, 7, c.f);
    const ux = Math.cos(ang);
    const uy = Math.sin(ang);
    const ex = ax + ux * c.comp * 0.1;
    const ey = ay + uy * c.comp * 0.1;

    ctx.save();
    ctx.translate(c.cx, c.cy);
    ctx.rotate(c.ca);
    carretel(ctx, c.esc, m[c.cor], m[c.madeira], fundo, t);
    ctx.restore();

    agulha(ctx, ax, ay, ang, c.comp, m[3], fundo, 0.75);

    // Linha do carretel até o olho, e a ponta que sobra do outro lado.
    ctx.beginPath();
    fioCurvo(ctx, sx, sy, ex, ey, 26 * onda(t, 8, c.f), 10 - 20 * onda(t, 11, c.f + 2));
    const vx = -uy;
    const vy = ux;
    const cai = 1 + 0.2 * onda(t, 6, c.f);
    ctx.moveTo(ex, ey);
    ctx.quadraticCurveTo(
      ex + vx * 14 + ux * 4,
      ey + vy * 14 + uy * 4,
      ex + vx * 30 * cai - ux * 16,
      ey + vy * 30 * cai - uy * 16,
    );
    ctx.strokeStyle = m[c.cor];
    ctx.lineWidth = 1.5;
    ctx.globalAlpha = 0.7;
    ctx.stroke();
  }
  ctx.restore();
};

export { linhasAgulhas };
