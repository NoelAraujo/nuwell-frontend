/*
 * Cena "bordado": bastidores com flor e mandala geométrica, barras de ponto
 * cruz; o risco fica visível e os pontos são refeitos um a um pela agulha.
 */

import type { DesenharCena } from '../../contrato';
import { frac, suavizar } from '../comum';
import type { Ctx, Paleta } from './auxiliares';
import { TAU, agulha, fioCurvo, iniciar, onda } from './auxiliares';

/* ------------------------------------------------------------------ */
/* bordado: bastidores com flor e mandala geométrica, barras de ponto   */
/* cruz. O risco fica sempre visível; os pontos esmaecem até ele e são  */
/* refeitos um a um pela agulha, sem sumir de repente.                  */
/* ------------------------------------------------------------------ */

interface Desenho {
  seg: Float32Array;
  cor: Uint8Array;
  n: number;
}

type Adicionar = (x1: number, y1: number, x2: number, y2: number, cor: number) => void;

function criarDesenho(gerar: (add: Adicionar) => void): Desenho {
  const s: number[] = [];
  const c: number[] = [];
  gerar((x1, y1, x2, y2, cor) => {
    s.push(x1, y1, x2, y2);
    c.push(cor);
  });
  return { seg: Float32Array.from(s), cor: Uint8Array.from(c), n: c.length };
}

function cruz(add: Adicionar, x: number, y: number, cor: number): void {
  add(x - 3.4, y - 3.4, x + 3.4, y + 3.4, cor);
  add(x - 3.4, y + 3.4, x + 3.4, y - 3.4, cor);
}

function no(add: Adicionar, x: number, y: number, cor: number): void {
  add(x - 1.5, y - 1.5, x + 1.5, y + 1.5, cor);
  add(x - 1.5, y + 1.5, x + 1.5, y - 1.5, cor);
}

const FLORAL = criarDesenho((add) => {
  // Haste em ponto haste ao longo de uma cúbica.
  const H = [12, 96, -26, 64, 24, 30, 0, -4];
  const cub = (s: number, k: number): number => {
    const u = 1 - s;
    return u * u * u * H[k] + 3 * u * u * s * H[k + 2] + 3 * u * s * s * H[k + 4] + s * s * s * H[k + 6];
  };
  for (let i = 0; i < 16; i++) {
    const s = i / 16;
    const s2 = Math.min(1, s + 0.09);
    add(cub(s, 0) + 1.2, cub(s, 1), cub(s2, 0) - 1.2, cub(s2, 1), 2);
  }
  // Folhas em ponto espinha.
  const folha = (bx: number, by: number, tx: number, ty: number, w: number): void => {
    const dx = tx - bx;
    const dy = ty - by;
    const d = Math.hypot(dx, dy);
    const nx = -dy / d;
    const ny = dx / d;
    for (let i = 1; i < 7; i++) {
      const a = i / 7;
      const a2 = Math.min(1, a + 0.12);
      const e = w * Math.sin(Math.PI * a);
      const vx = bx + dx * a2;
      const vy = by + dy * a2;
      add(bx + dx * a + nx * e, by + dy * a + ny * e, vx, vy, 2);
      add(bx + dx * a - nx * e, by + dy * a - ny * e, vx, vy, 2);
    }
  };
  folha(6, 66, -42, 40, 12);
  folha(10, 44, 48, 22, 11);
  // Pétalas em ponto cheio.
  for (let k = 0; k < 6; k++) {
    const th = (k * TAU) / 6 - Math.PI / 2;
    const ux = Math.cos(th);
    const uy = Math.sin(th);
    for (let i = 1; i < 8; i++) {
      const a = i / 8;
      const r = 10 + 32 * a;
      const hw = 11 * Math.sin(Math.PI * a);
      const x = ux * r;
      const y = -24 + uy * r;
      add(x - uy * hw, y + ux * hw, x + uy * hw, y - ux * hw, 0);
    }
  }
  // Miolo em nós franceses.
  no(add, 0, -24, 3);
  for (let k = 0; k < 6; k++) no(add, 5 * Math.cos((k * TAU) / 6), -24 + 5 * Math.sin((k * TAU) / 6), 3);
  // Botões em ponto margarida (alças com laçada na ponta).
  const BROTOS = [-62, -58, 62, -58, 50, 66];
  for (let b = 0; b < BROTOS.length; b += 2) {
    const bx = BROTOS[b];
    const by = BROTOS[b + 1];
    const a0 = Math.atan2(by, bx);
    for (let l = -1; l <= 1; l++) {
      const a = a0 + l * 0.6;
      const ux = Math.cos(a);
      const uy = Math.sin(a);
      let px = bx;
      let py = by;
      for (let q = 1; q <= 6; q++) {
        const f = (q / 6) * TAU;
        const al = 8 - 8 * Math.cos(f);
        const pe = 3.5 * Math.sin(f);
        const nx = bx + ux * al - uy * pe;
        const ny = by + uy * al + ux * pe;
        add(px, py, nx, ny, 1);
        px = nx;
        py = ny;
      }
      add(bx + ux * 16, by + uy * 16, bx + ux * 18.5, by + uy * 18.5, 1);
    }
  }
  // Pontos de semente ao redor.
  for (let i = 0; i < 10; i++) {
    const a = (i * TAU) / 10 + 0.2;
    const x = 94 * Math.cos(a);
    const y = 94 * Math.sin(a);
    add(x + 2 * Math.sin(a), y - 2 * Math.cos(a), x - 2 * Math.sin(a), y + 2 * Math.cos(a), 3);
  }
});

const GEOMETRICO = criarDesenho((add) => {
  // Losango em ponto cruz, de dentro para fora.
  const CORES_ANEL = [3, 0, 0, 2];
  for (let anel = 0; anel <= 3; anel++) {
    for (let i = -anel; i <= anel; i++) {
      const j = anel - Math.abs(i);
      cruz(add, i * 8, j * 8, CORES_ANEL[anel]);
      if (j !== 0) cruz(add, i * 8, -j * 8, CORES_ANEL[anel]);
    }
  }
  // Círculo em ponto alinhavo.
  for (let i = 0; i < 48; i += 2) {
    const a1 = (i * TAU) / 48;
    const a2 = ((i + 1) * TAU) / 48;
    add(44 * Math.cos(a1), 44 * Math.sin(a1), 44 * Math.cos(a2), 44 * Math.sin(a2), 3);
  }
  // Raios e estrela de oito pontas em ponto atrás.
  const atras = (x1: number, y1: number, x2: number, y2: number, cor: number): void => {
    const k = Math.max(2, Math.round(Math.hypot(x2 - x1, y2 - y1) / 9));
    for (let s = 0; s < k; s++) {
      const a = s / k + 0.08 / k;
      const b = (s + 1) / k - 0.08 / k;
      add(x1 + (x2 - x1) * a, y1 + (y2 - y1) * a, x1 + (x2 - x1) * b, y1 + (y2 - y1) * b, cor);
    }
  };
  for (let q = 0; q < 16; q += 2) {
    const a = (q * TAU) / 16 - Math.PI / 2;
    atras(50 * Math.cos(a), 50 * Math.sin(a), 88 * Math.cos(a), 88 * Math.sin(a), 0);
  }
  for (let q = 0; q < 16; q++) {
    const a1 = (q * TAU) / 16 - Math.PI / 2;
    const a2 = ((q + 1) * TAU) / 16 - Math.PI / 2;
    const r1 = q % 2 === 0 ? 96 : 54;
    const r2 = q % 2 === 0 ? 54 : 96;
    atras(r1 * Math.cos(a1), r1 * Math.sin(a1), r2 * Math.cos(a2), r2 * Math.sin(a2), 1);
  }
});

const BARRA = criarDesenho((add) => {
  const ZZ = [0, 1, 2, 1];
  for (let i = 0; i < 26; i++) cruz(add, 712 + i * 10, 22 + ZZ[i % 4] * 10, i % 8 < 4 ? 0 : 1);
  for (let i = 0; i < 18; i++) cruz(add, 956 + ZZ[i % 4] * 10, 62 + i * 10, i % 8 < 4 ? 1 : 0);
  for (let i = 0; i < 26; i++) cruz(add, 288 - i * 10, 578 - ZZ[i % 4] * 10, i % 8 < 4 ? 0 : 1);
  for (let i = 0; i < 18; i++) cruz(add, 44 - ZZ[i % 4] * 10, 538 - i * 10, i % 8 < 4 ? 1 : 0);
});

/** Ciclo u ∈ [0, 1): completo, esmaece até o risco, refeito ponto a ponto. */
function progresso(u: number, i: number, n: number): number {
  if (u < 0.25) return 1;
  if (u < 0.37) return 1 - suavizar((u - 0.25) / 0.12);
  return suavizar((u - 0.37 - (0.58 * i) / n) / 0.035);
}

function linhaSeg(ctx: Ctx, s: Float32Array, i: number): void {
  ctx.moveTo(s[i * 4], s[i * 4 + 1]);
  ctx.lineTo(s[i * 4 + 2], s[i * 4 + 3]);
}

function bordar(ctx: Ctx, d: Desenho, u: number, m: Paleta, largura: number): void {
  for (let c = 0; c < 4; c++) {
    ctx.strokeStyle = m[c];
    ctx.beginPath();
    for (let i = 0; i < d.n; i++) if (d.cor[i] === c) linhaSeg(ctx, d.seg, i);
    ctx.lineWidth = 0.9;
    ctx.globalAlpha = 0.13;
    ctx.stroke();
    ctx.beginPath();
    for (let i = 0; i < d.n; i++) if (d.cor[i] === c && progresso(u, i, d.n) >= 0.995) linhaSeg(ctx, d.seg, i);
    ctx.lineWidth = largura;
    ctx.globalAlpha = 0.85;
    ctx.stroke();
  }
  for (let i = 0; i < d.n; i++) {
    const k = progresso(u, i, d.n);
    if (k <= 0.005 || k >= 0.995) continue;
    ctx.beginPath();
    linhaSeg(ctx, d.seg, i);
    ctx.strokeStyle = m[d.cor[i]];
    ctx.globalAlpha = 0.85 * k;
    ctx.stroke();
  }
}

function agulhaBordado(ctx: Ctx, d: Desenho, u: number, t: number, m: Paleta, fundo: string): void {
  const a = suavizar((u - 0.37) / 0.03) * (1 - suavizar((u - 0.95) / 0.04));
  if (a <= 0.01) return;
  const f = Math.min(d.n - 1.001, Math.max(0, ((u - 0.37) / 0.58) * d.n));
  const i = Math.floor(f);
  const r = f - i;
  const s = d.seg;
  const x = s[i * 4 + 2] + (s[i * 4 + 6] - s[i * 4 + 2]) * r;
  const y = s[i * 4 + 3] + (s[i * 4 + 7] - s[i * 4 + 3]) * r;
  const ang = -0.9 + 0.12 * onda(t, 1.4);
  const comp = 90;
  const ox = x - Math.cos(ang) * comp * 0.92;
  const oy = y - Math.sin(ang) * comp * 0.92;
  const ex = ox + Math.cos(ang) * comp * 0.1;
  const ey = oy + Math.sin(ang) * comp * 0.1;
  ctx.beginPath();
  fioCurvo(ctx, ex, ey, x, y, 22, 12);
  ctx.strokeStyle = m[d.cor[i]];
  ctx.lineWidth = 1.2;
  ctx.globalAlpha = 0.7 * a;
  ctx.stroke();
  agulha(ctx, ox, oy, ang, comp, m[3], fundo, 0.8 * a);
}

function bastidor(
  ctx: Ctx,
  x: number,
  y: number,
  ang: number,
  d: Desenho,
  u: number,
  t: number,
  m: Paleta,
  fundo: string,
  largura: number,
): void {
  const R = 112;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(ang);
  ctx.scale(0.9, 0.9);
  // Tecido esticado com trama fina.
  ctx.save();
  ctx.beginPath();
  ctx.arc(0, 0, R, 0, TAU);
  ctx.fillStyle = m[3];
  ctx.globalAlpha = 0.05;
  ctx.fill();
  ctx.clip();
  ctx.beginPath();
  for (let v = -R; v <= R; v += 6) {
    ctx.moveTo(v, -R);
    ctx.lineTo(v, R);
    ctx.moveTo(-R, v);
    ctx.lineTo(R, v);
  }
  ctx.strokeStyle = m[3];
  ctx.lineWidth = 0.6;
  ctx.stroke();
  ctx.restore();

  bordar(ctx, d, u, m, largura);
  agulhaBordado(ctx, d, u, t, m, fundo);

  // Aro interno, aro externo com abertura e presilha de parafuso.
  ctx.strokeStyle = m[3];
  ctx.beginPath();
  ctx.arc(0, 0, R + 2, 0, TAU);
  ctx.lineWidth = 4;
  ctx.globalAlpha = 0.4;
  ctx.stroke();
  const g0 = -Math.PI / 2 + 0.1;
  const g1 = -Math.PI / 2 - 0.1 + TAU;
  ctx.beginPath();
  ctx.arc(0, 0, R + 8, g0, g1);
  ctx.lineWidth = 7;
  ctx.globalAlpha = 0.14;
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(0, 0, R + 4.5, g0, g1);
  ctx.moveTo((R + 11.5) * Math.cos(g0), (R + 11.5) * Math.sin(g0));
  ctx.arc(0, 0, R + 11.5, g0, g1);
  ctx.lineWidth = 1;
  ctx.globalAlpha = 0.55;
  ctx.stroke();
  ctx.beginPath();
  ctx.rect(-13, -R - 26, 9, 18);
  ctx.rect(4, -R - 26, 9, 18);
  ctx.moveTo(-19, -R - 17);
  ctx.lineTo(16, -R - 17);
  ctx.moveTo(25, -R - 17);
  ctx.arc(20, -R - 17, 5, 0, TAU);
  ctx.moveTo(18, -R - 20);
  ctx.lineTo(18, -R - 14);
  ctx.moveTo(22, -R - 20);
  ctx.lineTo(22, -R - 14);
  ctx.lineWidth = 1.3;
  ctx.globalAlpha = 0.6;
  ctx.stroke();
  ctx.restore();
}

const bordado: DesenharCena = (ctx, { largura, altura, t, cores }) => {
  const m = cores.manchas;
  iniciar(ctx, largura, altura);
  bastidor(ctx, 120, 152 + 4 * onda(t, 10), 0.05 * onda(t, 13), FLORAL, frac(t / 24 + 0.02), t, m, cores.fundo, 2.2);
  bastidor(
    ctx,
    880,
    448 + 4 * onda(t, 11, 2),
    -0.2 + 0.05 * onda(t, 14, 1),
    GEOMETRICO,
    frac(t / 29 + 0.1),
    t,
    m,
    cores.fundo,
    1.8,
  );
  const ub = frac(t / 21 + 0.12);
  bordar(ctx, BARRA, ub, m, 1.8);
  agulhaBordado(ctx, BARRA, ub, t, m, cores.fundo);
  ctx.restore();
};

export { bordado };
