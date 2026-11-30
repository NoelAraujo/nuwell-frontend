/*
 * Cena "pontos-costura": três trilhas de agulha nas bordas (alinhavo,
 * zigue-zague e corrente) com rastro esmaecendo; geometria de borda própria.
 */

import type { DesenharCena } from '../../contrato';
import { suavizar } from '../comum';
import type { Ctx } from './auxiliares';
import { A, L, TAU, agulha, iniciar, onda } from './auxiliares';

/* ------------------------------------------------------------------ */
/* pontos-costura: três trilhas nas bordas (alinhavo, zigue-zague e    */
/* corrente) formadas por uma agulha que avança; o rastro esmaece.     */
/* ------------------------------------------------------------------ */

const B = { x: 0, y: 0, tx: 1, ty: 0 };

function reta(x: number, y: number, tx: number, ty: number): void {
  B.x = x;
  B.y = y;
  B.tx = tx;
  B.ty = ty;
}

function arco(cx: number, cy: number, r: number, a: number): void {
  B.x = cx + r * Math.cos(a);
  B.y = cy + r * Math.sin(a);
  B.tx = -Math.sin(a);
  B.ty = Math.cos(a);
}

/** Ponto e tangente na distância u de um retângulo arredondado (horário). */
function pontoBorda(m: number, r: number, u: number): void {
  const w = L - 2 * m - 2 * r;
  const h = A - 2 * m - 2 * r;
  const q = (Math.PI * r) / 2;
  const per = 2 * (w + h) + 4 * q;
  let s = u - Math.floor(u / per) * per;
  const x0 = m + r;
  const y0 = m + r;
  const x1 = L - m - r;
  const y1 = A - m - r;
  if (s < w) return reta(x0 + s, m, 1, 0);
  s -= w;
  if (s < q) return arco(x1, y0, r, -Math.PI / 2 + s / r);
  s -= q;
  if (s < h) return reta(L - m, y0 + s, 0, 1);
  s -= h;
  if (s < q) return arco(x1, y1, r, s / r);
  s -= q;
  if (s < w) return reta(x1 - s, A - m, -1, 0);
  s -= w;
  if (s < q) return arco(x0, y1, r, Math.PI / 2 + s / r);
  s -= q;
  if (s < h) return reta(m, y1 - s, 0, -1);
  arco(x0, y0, r, Math.PI + (s - h) / r);
}

function retanguloBorda(ctx: Ctx, m: number, r: number): void {
  ctx.moveTo(m + r, m);
  ctx.arcTo(L - m, m, L - m, A - m, r);
  ctx.arcTo(L - m, A - m, m, A - m, r);
  ctx.arcTo(m, A - m, m, m, r);
  ctx.arcTo(m, m, L - m, m, r);
  ctx.closePath();
}

interface Trilha {
  m: number;
  r: number;
  per: number;
  n: number;
  tipo: 0 | 1 | 2;
  dir: 1 | -1;
  fase: number;
  vel: number;
  cor: number;
}

function trilha(
  m: number,
  r: number,
  passo: number,
  tipo: 0 | 1 | 2,
  dir: 1 | -1,
  fase: number,
  vel: number,
  cor: number,
): Trilha {
  const per = 2 * (L + A - 4 * m - 4 * r) + TAU * r;
  return { m, r, per, n: Math.floor(per / passo), tipo, dir, fase, vel, cor };
}

const TRILHAS: readonly Trilha[] = [
  trilha(30, 46, 22, 0, 1, 0.15, 62, 0),
  trilha(62, 38, 16, 1, -1, 0.55, 54, 1),
  trilha(96, 30, 18, 2, 1, 0.82, 48, 2),
];

function tracarPonto(ctx: Ctx, tr: Trilha, i: number): void {
  const sp = tr.per / tr.n;
  const s = i * sp;
  if (tr.tipo === 0) {
    pontoBorda(tr.m, tr.r, s - sp * 0.3);
    ctx.moveTo(B.x, B.y);
    pontoBorda(tr.m, tr.r, s + sp * 0.3);
    ctx.lineTo(B.x, B.y);
  } else if (tr.tipo === 1) {
    const lado = i % 2 === 0 ? 7 : -7;
    pontoBorda(tr.m, tr.r, s);
    ctx.moveTo(B.x - B.ty * lado, B.y + B.tx * lado);
    pontoBorda(tr.m, tr.r, s + sp);
    ctx.lineTo(B.x + B.ty * lado, B.y - B.tx * lado);
  } else {
    pontoBorda(tr.m, tr.r, s + sp * 0.5);
    const a = Math.atan2(B.ty, B.tx);
    const rx = sp * 0.62;
    ctx.moveTo(B.x + rx * Math.cos(a), B.y + rx * Math.sin(a));
    ctx.ellipse(B.x, B.y, rx, 4.5, a, 0, TAU);
  }
}

/** 0 → 1 logo após a agulha passar; esmaece suavemente no fim do rastro. */
function vidaPonto(tr: Trilha, i: number, frente: number): number {
  let idade = tr.dir * (frente - (i * tr.per) / tr.n);
  idade -= Math.floor(idade / tr.per) * tr.per;
  const vis = tr.per * 0.64;
  if (idade > vis) return 0;
  return suavizar(idade / 40) * (1 - suavizar((idade - vis + 460) / 460));
}

function botao(ctx: Ctx, x: number, y: number, ang: number, cor: string, linha: string, fundo: string): void {
  const r = 19;
  const d = r * 0.3;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(ang);
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, TAU);
  ctx.fillStyle = cor;
  ctx.strokeStyle = cor;
  ctx.globalAlpha = 0.12;
  ctx.fill();
  ctx.globalAlpha = 0.6;
  ctx.lineWidth = 1.4;
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.78, 0, TAU);
  ctx.globalAlpha = 0.32;
  ctx.stroke();
  ctx.beginPath();
  for (let k = 0; k < 4; k++) {
    const hx = k % 2 === 0 ? -d : d;
    const hy = k < 2 ? -d : d;
    ctx.moveTo(hx + 2.3, hy);
    ctx.arc(hx, hy, 2.3, 0, TAU);
  }
  ctx.fillStyle = fundo;
  ctx.globalAlpha = 0.9;
  ctx.fill();
  ctx.globalAlpha = 0.5;
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(-d, -d);
  ctx.lineTo(d, d);
  ctx.moveTo(d, -d);
  ctx.lineTo(-d, d);
  ctx.strokeStyle = linha;
  ctx.globalAlpha = 0.8;
  ctx.lineWidth = 2.2;
  ctx.stroke();
  ctx.restore();
}

const pontosCostura: DesenharCena = (ctx, { largura, altura, t, cores }) => {
  const m = cores.manchas;
  iniciar(ctx, largura, altura);

  // Marcação de giz tracejada sob cada trilha.
  ctx.setLineDash([3, 7]);
  ctx.lineWidth = 1;
  ctx.strokeStyle = m[3];
  ctx.globalAlpha = 0.14;
  ctx.beginPath();
  for (const tr of TRILHAS) retanguloBorda(ctx, tr.m, tr.r);
  ctx.stroke();
  ctx.setLineDash([]);

  for (let b = 0; b < 4; b++) {
    botao(ctx, b % 2 === 0 ? 176 : 824, b < 2 ? 160 : 440, 0.35 * onda(t, 11, b * 1.7), m[3], m[b % 3], cores.fundo);
  }

  for (const tr of TRILHAS) {
    const frente = tr.fase * tr.per + tr.dir * tr.vel * t;
    ctx.strokeStyle = m[tr.cor];
    ctx.lineWidth = tr.tipo === 2 ? 1.7 : 2.2;
    ctx.beginPath();
    for (let i = 0; i < tr.n; i++) if (vidaPonto(tr, i, frente) >= 0.995) tracarPonto(ctx, tr, i);
    ctx.globalAlpha = 0.72;
    ctx.stroke();
    for (let i = 0; i < tr.n; i++) {
      const v = vidaPonto(tr, i, frente);
      if (v <= 0.005 || v >= 0.995) continue;
      ctx.beginPath();
      tracarPonto(ctx, tr, i);
      ctx.globalAlpha = 0.72 * v;
      ctx.stroke();
    }

    // Agulha na frente da trilha, puxando uma alça de linha.
    pontoBorda(tr.m, tr.r, frente);
    const px = B.x;
    const py = B.y;
    const nx = -B.ty;
    const ny = B.tx;
    const ang = Math.atan2(tr.dir * B.ty, tr.dir * B.tx) + 0.1 * onda(t, 2.2, tr.fase * 9);
    const ux = Math.cos(ang);
    const uy = Math.sin(ang);
    const comp = 76;
    const ox = px - ux * comp * 0.82;
    const oy = py - uy * comp * 0.82;
    pontoBorda(tr.m, tr.r, frente - tr.dir * 30);
    const ex = ox + ux * comp * 0.1;
    const ey = oy + uy * comp * 0.1;
    const alca = 24 + 5 * onda(t, 3.1, tr.fase * 5);
    ctx.beginPath();
    ctx.moveTo(ex, ey);
    ctx.bezierCurveTo(ex + nx * alca - ux * 20, ey + ny * alca - uy * 20, B.x + nx * alca, B.y + ny * alca, B.x, B.y);
    ctx.lineWidth = 1.2;
    ctx.globalAlpha = 0.6;
    ctx.stroke();
    agulha(ctx, ox, oy, ang, comp, m[3], cores.fundo, 0.8);
  }
  ctx.restore();
};

export { pontosCostura };
