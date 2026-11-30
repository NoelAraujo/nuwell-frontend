/*
 * Cena "trama-tecido": tear visto de frente, com rolo de urdume, liços
 * alternando a cala, pente batendo e lançadeira tecendo sarja listrada.
 */

import type { DesenharCena } from '../../contrato';
import { frac, suavizar } from '../comum';
import { A, L, TAU, iniciar } from './auxiliares';

/* ------------------------------------------------------------------ */
/* trama-tecido: tear visto de frente. Rolo de urdume, liços que       */
/* alternam a cala, pente batendo e lançadeira tecendo sarja listrada. */
/* ------------------------------------------------------------------ */

const FELL = 450;
const PASSO_URDUME = 20;
const N_URDUME = 50;
const D_TRAMA = 12;
const TRAMA_COR = [0, 2, 0, 1];
const BANDAS_URDUME = [46, 150, 0.42, 150, 205, 0.27, 205, 395, 0.13, 395, FELL, 0.3];
const PASSES_URDUME = [-1, 1, 3];

function corUrdume(j: number): number {
  return j % 6 === 0 ? 1 : 3;
}

function corTrama(k: number): number {
  return TRAMA_COR[((Math.floor(k / 3) % 4) + 4) % 4];
}

const tramaTecido: DesenharCena = (ctx, { largura, altura, t, cores }) => {
  const m = cores.manchas;
  const fundo = cores.fundo;
  iniciar(ctx, largura, altura);
  const n = (t * 3) / D_TRAMA; // uma passada a cada 4 s
  const k0 = Math.floor(n);
  const p = n - k0;
  const cala = Math.cos(Math.PI * n);
  const ida = ((k0 % 2) + 2) % 2 === 0;
  const xs = -70 + 1140 * suavizar(Math.min(1, p * 1.12));
  const xLan = ida ? xs : L - xs;

  // Rolo de urdume girando devagar.
  ctx.strokeStyle = m[2];
  ctx.fillStyle = m[2];
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.rect(-10, 16, L + 20, 30);
  ctx.globalAlpha = 0.08;
  ctx.fill();
  ctx.globalAlpha = 0.45;
  ctx.stroke();
  ctx.lineWidth = 1;
  for (let i = 0; i < 7; i++) {
    const fi = frac(i / 7 + (t * 3) / 94);
    const y = 31 - 15 * Math.cos(fi * Math.PI);
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(L, y);
    ctx.globalAlpha = 0.3 * Math.sin(fi * Math.PI);
    ctx.stroke();
  }

  // Fios de urdume: fortes no alto, quase sumidos no miolo; o fio levantado realça.
  ctx.lineWidth = 2;
  for (let par = 0; par < 2; par++) {
    const lev = 0.75 + 0.25 * (par === 0 ? cala : -cala);
    for (let ci = 1; ci <= 3; ci += 2) {
      ctx.strokeStyle = m[ci];
      for (let b = 0; b < BANDAS_URDUME.length; b += 3) {
        ctx.beginPath();
        for (let j = par; j < N_URDUME; j += 2) {
          if (corUrdume(j) !== ci) continue;
          const x = 10 + j * PASSO_URDUME;
          ctx.moveTo(x, BANDAS_URDUME[b]);
          ctx.lineTo(x, BANDAS_URDUME[b + 1]);
        }
        ctx.globalAlpha = BANDAS_URDUME[b + 2] * lev;
        ctx.stroke();
      }
    }
  }

  // Dois quadros de liços sobem e descem em oposição.
  for (let par = 0; par < 2; par++) {
    const dy = (par === 0 ? 7 : -7) * cala;
    const yA = 84 + par * 6 + dy;
    const yB = 146 + par * 6 + dy;
    const yO = (yA + yB) / 2;
    ctx.beginPath();
    ctx.moveTo(0, yA);
    ctx.lineTo(L, yA);
    ctx.moveTo(0, yB);
    ctx.lineTo(L, yB);
    ctx.strokeStyle = m[2];
    ctx.lineWidth = 2;
    ctx.globalAlpha = 0.4;
    ctx.stroke();
    ctx.beginPath();
    for (let j = par; j < N_URDUME; j += 2) {
      const x = 10 + j * PASSO_URDUME;
      ctx.moveTo(x, yA);
      ctx.lineTo(x, yO - 4.5);
      ctx.moveTo(x + 2.2, yO);
      ctx.ellipse(x, yO, 2.2, 4.5, 0, 0, TAU);
      ctx.moveTo(x, yO + 4.5);
      ctx.lineTo(x, yB);
    }
    ctx.strokeStyle = m[3];
    ctx.lineWidth = 0.9;
    ctx.globalAlpha = 0.38;
    ctx.stroke();
  }

  // Pente: afasta durante a passada e bate quando ela termina.
  const yP = FELL - 8 - 24 * (0.5 - 0.5 * Math.cos(TAU * p));
  ctx.beginPath();
  for (let x = 5; x < L; x += 10) {
    ctx.moveTo(x, yP - 15);
    ctx.lineTo(x, yP - 1);
  }
  ctx.strokeStyle = m[2];
  ctx.lineWidth = 0.8;
  ctx.globalAlpha = 0.25;
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(0, yP - 16);
  ctx.lineTo(L, yP - 16);
  ctx.moveTo(0, yP);
  ctx.lineTo(L, yP);
  ctx.lineWidth = 2;
  ctx.globalAlpha = 0.5;
  ctx.stroke();

  // Tecido pronto descendo: urdume de base, trama e cruzamentos em sarja 2/2.
  ctx.lineCap = 'butt';
  ctx.lineWidth = 5.5;
  for (let ci = 1; ci <= 3; ci += 2) {
    ctx.beginPath();
    for (let j = 0; j < N_URDUME; j++) {
      if (corUrdume(j) !== ci) continue;
      ctx.moveTo(10 + j * PASSO_URDUME, FELL - 4);
      ctx.lineTo(10 + j * PASSO_URDUME, A);
    }
    ctx.strokeStyle = m[ci];
    ctx.globalAlpha = 0.5;
    ctx.stroke();
  }
  for (let pass = -1; pass < 3; pass++) {
    ctx.beginPath();
    for (let r = 0; r < 14; r++) {
      const k = k0 - r;
      if (pass >= 0 && corTrama(k) !== pass) continue;
      const y = FELL + (n - k) * D_TRAMA;
      const xa = r === 0 && !ida ? Math.max(0, xLan) : 0;
      const xb = r === 0 && ida ? Math.min(L, xLan) : L;
      if (xb <= xa) continue;
      ctx.moveTo(xa, y);
      ctx.lineTo(xb, y);
    }
    ctx.lineWidth = pass < 0 ? 8.5 : 6;
    ctx.strokeStyle = pass < 0 ? fundo : m[pass];
    ctx.globalAlpha = pass < 0 ? 0.85 : 0.75;
    ctx.stroke();
  }
  for (const pass of PASSES_URDUME) {
    ctx.beginPath();
    for (let r = 0; r < 14; r++) {
      const k = k0 - r;
      const y = FELL + (n - k) * D_TRAMA;
      for (let j = 0; j < N_URDUME; j++) {
        if ((((j + k) % 4) + 4) % 4 >= 2) continue;
        if (pass >= 0 && corUrdume(j) !== pass) continue;
        const x = 10 + j * PASSO_URDUME;
        if (r === 0 && (ida ? x > xLan : x < xLan)) continue;
        ctx.moveTo(x, y - D_TRAMA / 2 + 1.2);
        ctx.lineTo(x, y + D_TRAMA / 2 - 1.2);
      }
    }
    ctx.lineWidth = pass < 0 ? 8 : 5.5;
    ctx.strokeStyle = pass < 0 ? fundo : m[pass];
    ctx.globalAlpha = pass < 0 ? 0.85 : 0.78;
    ctx.stroke();
  }
  ctx.lineCap = 'round';

  // Lançadeira com a espiga de trama à vista.
  ctx.save();
  ctx.translate(xLan, FELL + p * D_TRAMA);
  ctx.beginPath();
  ctx.moveTo(-52, 0);
  ctx.bezierCurveTo(-30, -12, 30, -12, 52, 0);
  ctx.bezierCurveTo(30, 12, -30, 12, -52, 0);
  ctx.fillStyle = fundo;
  ctx.globalAlpha = 0.85;
  ctx.fill();
  ctx.fillStyle = m[3];
  ctx.globalAlpha = 0.22;
  ctx.fill();
  ctx.strokeStyle = m[3];
  ctx.lineWidth = 1.4;
  ctx.globalAlpha = 0.75;
  ctx.stroke();
  ctx.beginPath();
  ctx.rect(-22, -5, 44, 10);
  ctx.lineWidth = 1;
  ctx.globalAlpha = 0.5;
  ctx.stroke();
  ctx.beginPath();
  for (let i = -18; i <= 16; i += 4) {
    ctx.moveTo(i, -3.5);
    ctx.lineTo(i + 1.5, 3.5);
  }
  ctx.strokeStyle = m[corTrama(k0)];
  ctx.lineWidth = 1.3;
  ctx.globalAlpha = 0.85;
  ctx.stroke();
  ctx.restore();

  ctx.restore();
};

export { tramaTecido };
