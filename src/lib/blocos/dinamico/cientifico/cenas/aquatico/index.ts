import type { DesenharCena } from '../../contrato';
import { limitar } from '../comum';

/*
 * Fundos aquáticos em Canvas 2D (canvas lógico 1000 × 600).
 * Tudo é determinístico em t: posições vêm de um hash inteiro, nunca de Math.random.
 * A região central (20–80 % na horizontal, 30–70 % na vertical) fica mais leve
 * para os títulos: as entidades moram em faixas superior/inferior e colunas laterais.
 */

type Ctx = CanvasRenderingContext2D;
type Quadro = Parameters<DesenharCena>[1];

const W = 1000;
const H = 600;
const TAU = Math.PI * 2;

/** Hash inteiro → [0, 1). Determinístico e sem estado. */
function hash(n: number): number {
  let x = Math.imul((n | 0) ^ 0x9e3779b9, 0x85ebca6b);
  x ^= x >>> 13;
  x = Math.imul(x, 0xc2b2ae35);
  x ^= x >>> 16;
  return (x >>> 0) / 4294967296;
}

function rnd(i: number, k: number): number {
  return hash(i * 131 + k * 7919 + 17);
}

function envolver(v: number, min: number, max: number): number {
  const s = max - min;
  return min + ((((v - min) % s) + s) % s);
}

/** 1 fora da área de título; cai para ~0,35 no miolo, com rampa suave. */
function pesoCentro(x: number, y: number): number {
  const dx = limitar((300 - Math.abs(x - 500)) / 70, 0, 1);
  const dy = limitar((120 - Math.abs(y - 300)) / 60, 0, 1);
  return 1 - 0.65 * Math.min(dx, dy);
}

function abrir(ctx: Ctx, q: Quadro): void {
  ctx.save();
  ctx.scale(q.largura / W, q.altura / H);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
}

function bolha(ctx: Ctx, x: number, y: number, r: number, cor: string, alfa: number): void {
  ctx.strokeStyle = cor;
  ctx.globalAlpha = alfa;
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, TAU);
  ctx.stroke();
  ctx.globalAlpha = alfa * 0.8;
  ctx.beginPath();
  ctx.arc(x, y, r * 0.6, -2.6, -1.6);
  ctx.stroke();
}

/* ───────────────────────────── cardume ───────────────────────────── */

/** Peixe na origem, olhando para +x, comprimento L. `onda` ∈ [-1, 1] dobra corpo e cauda. */
function peixe(ctx: Ctx, L: number, onda: number, cor: string, fundo: string, alfa: number): void {
  const b = onda * 0.05 * L;
  ctx.fillStyle = cor;
  ctx.strokeStyle = cor;

  // cauda bifurcada, articulada no pedúnculo
  ctx.save();
  ctx.translate(-0.28 * L, b);
  ctx.rotate(onda * 0.38);
  ctx.beginPath();
  ctx.moveTo(0.04 * L, 0);
  ctx.lineTo(-0.2 * L, -0.17 * L);
  ctx.quadraticCurveTo(-0.12 * L, 0, -0.2 * L, 0.17 * L);
  ctx.closePath();
  ctx.globalAlpha = alfa * 0.45;
  ctx.fill();
  ctx.globalAlpha = alfa;
  ctx.stroke();
  ctx.restore();

  // corpo fusiforme
  ctx.beginPath();
  ctx.moveTo(0.5 * L, 0);
  ctx.bezierCurveTo(0.38 * L, -0.21 * L, -0.08 * L, -0.22 * L + b * 0.5, -0.3 * L, b);
  ctx.bezierCurveTo(-0.08 * L, 0.2 * L + b * 0.5, 0.38 * L, 0.19 * L, 0.5 * L, 0);
  ctx.closePath();
  ctx.globalAlpha = alfa * 0.55;
  ctx.fill();
  ctx.globalAlpha = alfa;
  ctx.stroke();

  // nadadeira dorsal, opérculo e peitoral
  ctx.globalAlpha = alfa * 0.8;
  ctx.beginPath();
  ctx.moveTo(0.12 * L, -0.17 * L);
  ctx.quadraticCurveTo(-0.02 * L, -0.31 * L, -0.13 * L, -0.15 * L + b * 0.4);
  ctx.moveTo(0.32 * L, -0.1 * L);
  ctx.quadraticCurveTo(0.27 * L, 0, 0.32 * L, 0.1 * L);
  ctx.moveTo(0.17 * L, 0.07 * L);
  ctx.lineTo(0.03 * L, 0.15 * L + onda * 0.03 * L);
  ctx.stroke();

  // olho
  ctx.globalAlpha = alfa;
  ctx.fillStyle = fundo;
  ctx.beginPath();
  ctx.arc(0.38 * L, -0.045 * L, 0.048 * L, 0, TAU);
  ctx.fill();
  ctx.fillStyle = cor;
  ctx.beginPath();
  ctx.arc(0.39 * L, -0.045 * L, 0.022 * L, 0, TAU);
  ctx.fill();
}

const cardume: DesenharCena = (ctx, q) => {
  const { t, cores } = q;
  const m = cores.manchas;
  abrir(ctx, q);

  // bolhas subindo nas laterais
  for (let i = 0; i < 10; i++) {
    const bx = i % 2 === 0 ? 40 + rnd(i, 1) * 140 : 820 + rnd(i, 1) * 140;
    const by = envolver(rnd(i, 3) * 640 - t * (20 + rnd(i, 2) * 16), -20, 620);
    bolha(ctx, bx + 6 * Math.sin(t * 1.4 + i * 2.1), by, 2.5 + rnd(i, 4) * 4, m[(i + 1) % 4], 0.4);
  }

  // quatro grupos: dois na faixa de cima (→), dois na de baixo (←)
  ctx.lineWidth = 1.2;
  for (let g = 0; g < 4; g++) {
    const superior = g < 2;
    const dir = superior ? 1 : -1;
    const faixa = superior ? 108 : 492;
    const vel = superior ? 46 : 38;
    const n = superior ? 11 : 10;
    const ancora = (g % 2) * 580 + (superior ? 0 : 290);
    for (let i = 0; i < n; i++) {
      const id = g * 20 + i;
      const fase = rnd(id, 3) * TAU;
      const ox = (rnd(id, 1) - 0.5) * 230;
      const oy = (rnd(id, 2) - 0.5) * 80;
      const avanco = vel * t + 9 * Math.sin(t * 0.7 + fase);
      const x = envolver(ancora + ox + dir * avanco, -80, 1080);
      const arg = x * 0.008 + g * 1.7 + t * 0.35;
      const y = faixa + oy * (1 + 0.15 * Math.sin(t * 0.5 + g)) + 14 * Math.sin(arg) + 3 * Math.sin(t * 1.3 + fase);
      const incl = 14 * 0.008 * Math.cos(arg);
      const ang = Math.atan2(incl * dir, dir) + 0.06 * Math.sin(t * 2.1 + fase);
      const L = 24 + rnd(id, 4) * 16;
      const alfa = 0.5 + (0.45 * (L - 24)) / 16;
      const cor = i % 5 === 4 ? m[(g + 2) % 4] : m[g];
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(ang);
      if (dir < 0) ctx.scale(1, -1);
      peixe(ctx, L, Math.sin(t * 7 + fase), cor, cores.fundo, alfa);
      ctx.restore();
    }
  }
  ctx.restore();
};

/* ─────────────────────────────── agua ─────────────────────────────── */

function ondaAgua(x: number, k: number, t: number): number {
  const amp = 11 - k * 1.4;
  return (
    34 +
    k * 27 +
    amp * Math.sin(x * (0.011 + k * 0.0016) - t * (0.85 + k * 0.12) + k * 1.3) +
    amp * 0.45 * Math.sin(x * 0.029 + t * (0.6 + k * 0.05) + k * 2.1)
  );
}

function causticaX(x: number, y: number, t: number): number {
  return x + 7 * Math.sin(x * 0.031 + y * 0.012 + t * 0.9) + 4 * Math.sin(y * 0.057 - t * 1.3 + x * 0.008);
}

function causticaY(x: number, y: number, t: number): number {
  return y + 6 * Math.cos(x * 0.024 - y * 0.035 - t * 0.8) + 3 * Math.sin(x * 0.061 + t * 1.1);
}

const agua: DesenharCena = (ctx, q) => {
  const { t, cores } = q;
  const m = cores.manchas;
  abrir(ctx, q);

  // feixes de luz oblíquos, chapados e muito leves, fora do miolo
  const feixes = [110, 250, 750, 890];
  for (let i = 0; i < feixes.length; i++) {
    const x0 = feixes[i] + 18 * Math.sin(t * 0.3 + i * 1.9);
    const y0 = ondaAgua(x0, 0, t);
    ctx.globalAlpha = 0.035 + 0.015 * Math.sin(t * 0.5 + i * 1.3);
    ctx.fillStyle = m[1];
    ctx.beginPath();
    ctx.moveTo(x0 - 15, y0);
    ctx.lineTo(x0 + 15, y0);
    ctx.lineTo(x0 + 95, 600);
    ctx.lineTo(x0 + 25, 600);
    ctx.closePath();
    ctx.fill();
  }

  // ar acima da superfície
  ctx.globalAlpha = 0.09;
  ctx.fillStyle = m[0];
  ctx.beginPath();
  ctx.moveTo(0, 0);
  for (let x = 0; x <= W; x += 20) ctx.lineTo(x, ondaAgua(x, 0, t));
  ctx.lineTo(W, 0);
  ctx.closePath();
  ctx.fill();

  // faixas alternadas entre cristas
  for (let k = 0; k < 5; k += 2) {
    ctx.globalAlpha = 0.06;
    ctx.fillStyle = m[(k + 1) % 4];
    ctx.beginPath();
    for (let x = 0; x <= W; x += 20) {
      if (x === 0) ctx.moveTo(x, ondaAgua(x, k, t));
      else ctx.lineTo(x, ondaAgua(x, k, t));
    }
    for (let x = W; x >= 0; x -= 20) ctx.lineTo(x, ondaAgua(x, k + 1, t));
    ctx.closePath();
    ctx.fill();
  }

  // linhas de onda nítidas
  for (let k = 0; k < 6; k++) {
    ctx.globalAlpha = 0.75 - k * 0.08;
    ctx.strokeStyle = m[k % 4];
    ctx.lineWidth = 2.2 - k * 0.25;
    ctx.beginPath();
    for (let x = 0; x <= W; x += 10) {
      if (x === 0) ctx.moveTo(x, ondaAgua(x, k, t));
      else ctx.lineTo(x, ondaAgua(x, k, t));
    }
    ctx.stroke();
  }

  // reflexos: traços curtos que deslizam sobre as cristas
  ctx.lineWidth = 2.4;
  for (let i = 0; i < 16; i++) {
    const k = i % 4;
    const sentido = k % 2 === 0 ? 1 : -1;
    const x = envolver(rnd(i, 1) * 1040 + sentido * t * (14 + rnd(i, 2) * 10), -20, 1020);
    const meio = 6 + 5 * (0.5 + 0.5 * Math.sin(t * 1.9 + i * 1.7));
    ctx.globalAlpha = 0.35 + 0.4 * (0.5 + 0.5 * Math.sin(t * 1.3 + i));
    ctx.strokeStyle = m[(k + 2) % 4];
    ctx.beginPath();
    ctx.moveTo(x - meio, ondaAgua(x - meio, k, t) - 4);
    ctx.quadraticCurveTo(x, ondaAgua(x, k, t) - 5, x + meio, ondaAgua(x + meio, k, t) - 4);
    ctx.stroke();
  }

  // cáusticas no fundo: rede de células arredondadas com vértices compartilhados
  const R = 24;
  const passoX = Math.sqrt(3) * R;
  const passoY = 1.5 * R;
  ctx.strokeStyle = m[2];
  for (let j = 0; j < 6; j++) {
    const cy = 452 + j * passoY;
    ctx.globalAlpha = 0.12 + 0.07 * j;
    ctx.lineWidth = 1 + 0.35 * j;
    ctx.beginPath();
    for (let i = -1; i < 26; i++) {
      const cx = i * passoX + (j % 2 === 1 ? passoX / 2 : 0);
      let a0 = Math.PI / 6 + 5 * (Math.PI / 3);
      let vx = causticaX(cx + R * Math.cos(a0), cy + R * Math.sin(a0), t);
      let vy = causticaY(cx + R * Math.cos(a0), cy + R * Math.sin(a0), t);
      a0 = Math.PI / 6;
      let nx = causticaX(cx + R * Math.cos(a0), cy + R * Math.sin(a0), t);
      let ny = causticaY(cx + R * Math.cos(a0), cy + R * Math.sin(a0), t);
      ctx.moveTo((vx + nx) / 2, (vy + ny) / 2);
      for (let a = 0; a < 6; a++) {
        vx = nx;
        vy = ny;
        const an = Math.PI / 6 + ((a + 1) % 6) * (Math.PI / 3);
        const bx = cx + R * Math.cos(an);
        const by = cy + R * Math.sin(an);
        nx = causticaX(bx, by, t);
        ny = causticaY(bx, by, t);
        ctx.quadraticCurveTo(vx, vy, (vx + nx) / 2, (vy + ny) / 2);
      }
    }
    ctx.stroke();
  }

  // bolhas nas laterais
  for (let i = 0; i < 8; i++) {
    const bx = i % 2 === 0 ? 50 + rnd(i, 5) * 120 : 830 + rnd(i, 5) * 120;
    const by = envolver(rnd(i, 6) * 460 + 180 - t * (16 + rnd(i, 7) * 12), 170, 620);
    const alfa = 0.45 * limitar((by - 170) / 50, 0, 1);
    bolha(ctx, bx + 5 * Math.sin(t * 1.2 + i), by, 2 + rnd(i, 8) * 3.5, m[3], alfa);
  }
  ctx.restore();
};

/* ───────────────────────────── plancton ───────────────────────────── */

function diatomaceaCentrica(ctx: Ctx, r: number, alfa: number): void {
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, TAU);
  ctx.globalAlpha = alfa * 0.14;
  ctx.fill();
  ctx.globalAlpha = alfa * 0.85;
  ctx.stroke();
  ctx.globalAlpha = alfa * 0.5;
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.42, 0, TAU);
  for (let k = 0; k < 14; k++) {
    const a = (k / 14) * TAU;
    ctx.moveTo(Math.cos(a) * r * 0.5, Math.sin(a) * r * 0.5);
    ctx.lineTo(Math.cos(a) * r * 0.9, Math.sin(a) * r * 0.9);
  }
  ctx.stroke();
  ctx.globalAlpha = alfa * 0.8;
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.12, 0, TAU);
  ctx.fill();
}

function diatomaceaPenada(ctx: Ctx, r: number, alfa: number): void {
  const rx = r * 1.7;
  const ry = r * 0.48;
  ctx.beginPath();
  ctx.ellipse(0, 0, rx, ry, 0, 0, TAU);
  ctx.globalAlpha = alfa * 0.14;
  ctx.fill();
  ctx.globalAlpha = alfa * 0.85;
  ctx.stroke();
  ctx.globalAlpha = alfa * 0.5;
  ctx.beginPath();
  ctx.moveTo(-rx * 0.85, 0);
  ctx.lineTo(-r * 0.15, 0);
  ctx.moveTo(r * 0.15, 0);
  ctx.lineTo(rx * 0.85, 0);
  for (let s = -6; s <= 6; s++) {
    if (s === 0) continue;
    const x = s * r * 0.22;
    const h = ry * Math.sqrt(Math.max(0, 1 - (x / rx) * (x / rx))) * 0.8;
    ctx.moveTo(x, -h);
    ctx.lineTo(x, -r * 0.14);
    ctx.moveTo(x, r * 0.14);
    ctx.lineTo(x, h);
  }
  ctx.stroke();
  ctx.globalAlpha = alfa * 0.8;
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.09, 0, TAU);
  ctx.fill();
}

function radiolario(ctx: Ctx, r: number, t: number, fase: number, alfa: number): void {
  ctx.globalAlpha = alfa * 0.6;
  ctx.beginPath();
  for (let k = 0; k < 12; k++) {
    const a = (k / 12) * TAU;
    const comp = r * (1.2 + 0.22 * (k % 2)) + 1.5 * Math.sin(t * 1.2 + k + fase);
    ctx.moveTo(Math.cos(a) * r * 0.6, Math.sin(a) * r * 0.6);
    ctx.lineTo(Math.cos(a) * comp, Math.sin(a) * comp);
  }
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.6, 0, TAU);
  ctx.globalAlpha = alfa * 0.14;
  ctx.fill();
  ctx.globalAlpha = alfa * 0.85;
  ctx.stroke();
  ctx.globalAlpha = alfa * 0.55;
  ctx.beginPath();
  for (let k = 0; k <= 6; k++) {
    const a = (k / 6) * TAU;
    if (k === 0) ctx.moveTo(Math.cos(a) * r * 0.36, Math.sin(a) * r * 0.36);
    else ctx.lineTo(Math.cos(a) * r * 0.36, Math.sin(a) * r * 0.36);
  }
  for (let k = 0; k < 6; k++) {
    const a = (k / 6) * TAU;
    ctx.moveTo(Math.cos(a) * r * 0.36, Math.sin(a) * r * 0.36);
    ctx.lineTo(Math.cos(a) * r * 0.6, Math.sin(a) * r * 0.6);
  }
  ctx.stroke();
  ctx.globalAlpha = alfa * 0.8;
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.14, 0, TAU);
  ctx.fill();
}

function copepode(ctx: Ctx, r: number, t: number, fase: number, alfa: number): void {
  const tique = r * 0.25 * Math.sin(t * 3 + fase);
  // antenas longas
  ctx.globalAlpha = alfa * 0.7;
  ctx.beginPath();
  ctx.moveTo(-r * 0.2, -r * 0.8);
  ctx.quadraticCurveTo(-r * 0.9, -r * 1.35, -r * 1.7, -r * 0.25 + tique);
  ctx.moveTo(r * 0.2, -r * 0.8);
  ctx.quadraticCurveTo(r * 0.9, -r * 1.35, r * 1.7, -r * 0.25 + tique);
  // furca
  ctx.moveTo(0, r * 1.22);
  ctx.lineTo(-r * 0.25, r * 1.65);
  ctx.moveTo(0, r * 1.22);
  ctx.lineTo(r * 0.25, r * 1.65);
  ctx.stroke();
  // prossoma
  ctx.beginPath();
  ctx.ellipse(0, -r * 0.15, r * 0.42, r * 0.75, 0, 0, TAU);
  ctx.globalAlpha = alfa * 0.16;
  ctx.fill();
  ctx.globalAlpha = alfa * 0.85;
  ctx.stroke();
  ctx.globalAlpha = alfa * 0.45;
  ctx.beginPath();
  for (let k = 0; k < 3; k++) {
    const y = -r * 0.2 + k * r * 0.25;
    ctx.moveTo(-r * 0.36, y);
    ctx.quadraticCurveTo(0, y + r * 0.1, r * 0.36, y);
  }
  ctx.stroke();
  // urossoma segmentado
  ctx.globalAlpha = alfa * 0.8;
  ctx.beginPath();
  for (let k = 0; k < 3; k++) {
    const y = r * 0.72 + k * r * 0.2;
    ctx.moveTo(r * 0.13 * (1 - k * 0.15), y);
    ctx.ellipse(0, y, r * 0.13 * (1 - k * 0.15), r * 0.1, 0, 0, TAU);
  }
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(0, -r * 0.72, r * 0.08, 0, TAU);
  ctx.fill();
}

function dinoflagelado(ctx: Ctx, r: number, t: number, fase: number, alfa: number): void {
  ctx.beginPath();
  ctx.moveTo(-r * 0.1, -r * 1.55);
  ctx.lineTo(r * 0.1, -r * 1.55);
  ctx.lineTo(r * 0.28, -r * 0.45);
  ctx.quadraticCurveTo(r * 0.62, -r * 0.2, r * 0.5, r * 0.25);
  ctx.lineTo(r * 0.78, r * 1.15);
  ctx.lineTo(r * 0.6, r * 1.18);
  ctx.lineTo(r * 0.25, r * 0.45);
  ctx.lineTo(-r * 0.15, r * 0.45);
  ctx.lineTo(-r * 0.38, r * 1.45);
  ctx.lineTo(-r * 0.55, r * 1.42);
  ctx.lineTo(-r * 0.5, r * 0.25);
  ctx.quadraticCurveTo(-r * 0.62, -r * 0.2, -r * 0.28, -r * 0.45);
  ctx.closePath();
  ctx.globalAlpha = alfa * 0.14;
  ctx.fill();
  ctx.globalAlpha = alfa * 0.85;
  ctx.stroke();
  // cíngulo e flagelo ondulante
  ctx.globalAlpha = alfa * 0.6;
  ctx.beginPath();
  ctx.moveTo(-r * 0.55, r * 0.02);
  ctx.quadraticCurveTo(0, r * 0.2, r * 0.56, r * 0.02);
  ctx.moveTo(r * 0.45, r * 0.12);
  for (let s = 1; s <= 10; s++) {
    const f = s / 10;
    ctx.lineTo(r * 0.45 + f * r * 1.3, r * 0.12 + r * 0.16 * f * Math.sin(f * 9 - t * 6 + fase));
  }
  ctx.stroke();
}

function cadeia(ctx: Ctx, r: number, t: number, fase: number, alfa: number): void {
  ctx.globalAlpha = alfa * 0.45;
  ctx.beginPath();
  for (let k = 0; k < 6; k++) {
    const u = (k - 2.5) * r * 0.58;
    const v = r * 0.35 * Math.sin(k * 0.9 + t * 0.8 + fase);
    if (k === 0) ctx.moveTo(u, v);
    else ctx.lineTo(u, v);
  }
  ctx.stroke();
  for (let k = 0; k < 6; k++) {
    const u = (k - 2.5) * r * 0.58;
    const v = r * 0.35 * Math.sin(k * 0.9 + t * 0.8 + fase);
    ctx.beginPath();
    ctx.arc(u, v, r * 0.26, 0, TAU);
    ctx.globalAlpha = alfa * 0.18;
    ctx.fill();
    ctx.globalAlpha = alfa * 0.85;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(u, v, r * 0.07, 0, TAU);
    ctx.fill();
  }
}

function volvox(ctx: Ctx, r: number, alfa: number): void {
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, TAU);
  ctx.globalAlpha = alfa * 0.12;
  ctx.fill();
  ctx.globalAlpha = alfa * 0.75;
  ctx.stroke();
  ctx.globalAlpha = alfa * 0.8;
  ctx.beginPath();
  for (let k = 0; k < 16; k++) {
    const a = (k / 16) * TAU;
    const x = Math.cos(a) * r * 0.86;
    const y = Math.sin(a) * r * 0.86;
    ctx.moveTo(x + r * 0.05, y);
    ctx.arc(x, y, r * 0.05, 0, TAU);
  }
  ctx.fill();
  for (let k = 0; k < 4; k++) {
    const a = (k / 4) * TAU + 0.4;
    const d = r * (0.38 + 0.08 * (k % 2));
    const x = Math.cos(a) * d;
    const y = Math.sin(a) * d;
    ctx.beginPath();
    ctx.arc(x, y, r * 0.2, 0, TAU);
    ctx.globalAlpha = alfa * 0.22;
    ctx.fill();
    ctx.globalAlpha = alfa * 0.7;
    ctx.stroke();
  }
}

const plancton: DesenharCena = (ctx, q) => {
  const { t, cores } = q;
  const m = cores.manchas;
  abrir(ctx, q);

  // neve marinha: partículas mínimas descendo devagar
  for (let i = 0; i < 18; i++) {
    const x = rnd(i, 11) * W + 10 * Math.sin(t * 0.3 + i);
    const y = envolver(rnd(i, 12) * 612 + t * (6 + rnd(i, 13) * 6), -6, 606);
    ctx.globalAlpha = 0.35 * pesoCentro(x, y);
    ctx.fillStyle = m[i % 4];
    ctx.beginPath();
    ctx.arc(x, y, 1 + rnd(i, 14) * 1.4, 0, TAU);
    ctx.fill();
  }

  // organismos num anel “superelíptico” que contorna a área de título
  const N = 28;
  ctx.lineWidth = 1.2;
  for (let i = 0; i < N; i++) {
    const a = ((i + rnd(i, 1) * 0.6) / N) * TAU;
    const c = Math.cos(a);
    const s = Math.sin(a);
    const k = 0.84 + rnd(i, 2) * 0.14;
    const ax = 500 + Math.sign(c) * Math.pow(Math.abs(c), 0.55) * 445 * k;
    const ay = 300 + Math.sign(s) * Math.pow(Math.abs(s), 0.55) * 255 * k;
    const p = rnd(i, 3) * TAU;
    const x = ax + 22 * Math.sin(t * 0.37 + p) + 9 * Math.sin(t * 0.91 + p * 1.7);
    const y = ay + 16 * Math.sin(t * 0.29 + p * 2.3) + 7 * Math.sin(t * 0.83 + p * 0.6);
    const tipo = i % 7;
    const r = 11 + rnd(i, 4) * 9;
    const giro = tipo === 0 || tipo === 6 ? t * 0.15 * (i % 2 === 0 ? 1 : -1) : 0;
    const rot = rnd(i, 5) * TAU + 0.35 * Math.sin(t * 0.4 + p) + giro;
    const alfa = (0.7 + rnd(i, 6) * 0.3) * pesoCentro(x, y);
    const cor = m[i % 4];
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rot);
    ctx.strokeStyle = cor;
    ctx.fillStyle = cor;
    if (tipo === 0) diatomaceaCentrica(ctx, r, alfa);
    else if (tipo === 1) diatomaceaPenada(ctx, r, alfa);
    else if (tipo === 2) radiolario(ctx, r, t, p, alfa);
    else if (tipo === 3) copepode(ctx, r, t, p, alfa);
    else if (tipo === 4) dinoflagelado(ctx, r, t, p, alfa);
    else if (tipo === 5) cadeia(ctx, r, t, p, alfa);
    else volvox(ctx, r, alfa);
    ctx.restore();
  }
  ctx.restore();
};

/* ─────────────────────────── aguas-vivas ─────────────────────────── */

/**
 * Água-viva com a borda do sino na origem. `c` ∈ [0, 1] é a contração do pulso.
 * Tentáculos e braços orais são desenhados antes do sino.
 */
function aguaViva(
  ctx: Ctx,
  w: number,
  h: number,
  c: number,
  comp: number,
  t: number,
  fase: number,
  cor: string,
  alfa: number,
): void {
  const bw = (w * (1 - 0.16 * c)) / 2;
  const bh = h * (1 + 0.12 * c);
  ctx.strokeStyle = cor;
  ctx.fillStyle = cor;

  // tentáculos finos
  const nt = 9;
  ctx.globalAlpha = alfa * 0.55;
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let k = 0; k < nt; k++) {
    const u = (k / (nt - 1)) * 2 - 1;
    const x0 = u * bw * 0.88;
    const len = comp * (0.8 + 0.2 * Math.sin(k * 2.3 + fase)) * (1 - 0.12 * c);
    ctx.moveTo(x0, 4);
    for (let s = 1; s <= 14; s++) {
      const f = s / 14;
      const x = x0 * (1 - 0.3 * f) + u * c * 6 * f + Math.sin(f * 5.5 - t * 2.1 + k * 0.8 + fase) * (2 + 9 * f);
      ctx.lineTo(x, 4 + f * len);
    }
  }
  ctx.stroke();

  // braços orais em fita
  ctx.globalAlpha = alfa * 0.35;
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  for (let k = 0; k < 4; k++) {
    const x0 = ((k - 1.5) / 1.5) * bw * 0.28;
    for (let fio = 0; fio < 2; fio++) {
      const desloc = fio * 2.1;
      ctx.moveTo(x0, 2);
      for (let s = 1; s <= 10; s++) {
        const f = s / 10;
        const x = x0 * (1 - 0.4 * f) + Math.sin(f * 7 - t * 1.6 + k * 1.3 + desloc + fase) * (2 + 6 * f);
        ctx.lineTo(x, 2 + f * comp * 0.55);
      }
    }
  }
  ctx.stroke();

  // sino com borda recortada
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(-bw, 0);
  ctx.bezierCurveTo(-bw * 1.02, -bh * 0.75, -bw * 0.6, -bh, 0, -bh);
  ctx.bezierCurveTo(bw * 0.6, -bh, bw * 1.02, -bh * 0.75, bw, 0);
  const n = 8;
  let px = bw;
  for (let k = 1; k <= n; k++) {
    const xk = bw - (2 * bw * k) / n;
    ctx.quadraticCurveTo((px + xk) / 2, 7 + 3 * c, xk, 0);
    px = xk;
  }
  ctx.closePath();
  ctx.globalAlpha = alfa * 0.2;
  ctx.fill();
  ctx.globalAlpha = alfa * 0.85;
  ctx.stroke();

  // subumbrela, canais radiais e gônadas
  ctx.lineWidth = 1.1;
  ctx.globalAlpha = alfa * 0.35;
  ctx.beginPath();
  ctx.moveTo(-bw * 0.72, 0);
  ctx.bezierCurveTo(-bw * 0.72, -bh * 0.55, -bw * 0.4, -bh * 0.72, 0, -bh * 0.72);
  ctx.bezierCurveTo(bw * 0.4, -bh * 0.72, bw * 0.72, -bh * 0.55, bw * 0.72, 0);
  for (let k = 0; k < 4; k++) {
    const u = (k - 1.5) / 1.5;
    ctx.moveTo(u * bw * 0.12, -bh * 0.8);
    ctx.lineTo(u * bw * 0.85, -1);
  }
  ctx.stroke();
  ctx.globalAlpha = alfa * 0.6;
  ctx.beginPath();
  for (let k = 0; k < 4; k++) {
    const u = (k - 1.5) / 1.5;
    const gx = u * bw * 0.42;
    ctx.moveTo(gx + bw * 0.1, -bh * 0.42);
    ctx.ellipse(gx, -bh * 0.42, bw * 0.1, bh * 0.13, 0, 0, TAU);
  }
  ctx.stroke();
}

const aguasVivas: DesenharCena = (ctx, q) => {
  const { t, cores } = q;
  const m = cores.manchas;
  abrir(ctx, q);

  // partículas em suspensão
  for (let i = 0; i < 16; i++) {
    const x = rnd(i, 21) * W + 8 * Math.sin(t * 0.25 + i * 1.3);
    const y = envolver(rnd(i, 22) * 612 + t * (4 + rnd(i, 23) * 4), -6, 606);
    ctx.globalAlpha = 0.3 * pesoCentro(x, y);
    ctx.fillStyle = m[(i + 2) % 4];
    ctx.beginPath();
    ctx.arc(x, y, 1 + rnd(i, 24) * 1.3, 0, TAU);
    ctx.fill();
  }

  // duas pequenas nas faixas de cima e de baixo, só balançando
  for (let j = 0; j < 2; j++) {
    const fase = rnd(j + 40, 5) * TAU;
    const om = TAU / (3 + j * 0.6);
    const phi = om * t + fase;
    const c = 0.5 - 0.5 * Math.cos(phi);
    const x = (j === 0 ? 330 : 680) + 28 * Math.sin(t * 0.18 + j * 2);
    const y = (j === 0 ? 76 : 476) + 5 * Math.cos(phi);
    const w = j === 0 ? 40 : 46;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(0.08 * Math.sin(t * 0.35 + fase));
    aguaViva(ctx, w, w * 0.66, c, j === 0 ? 66 : 78, t, fase, m[j === 0 ? 2 : 3], 0.6);
    ctx.restore();
  }

  // seis grandes subindo pelas colunas laterais, impulsionadas pelo pulso
  for (let j = 0; j < 6; j++) {
    const col = j % 2;
    const idx = Math.floor(j / 2);
    const fase = rnd(j, 5) * TAU;
    const om = TAU / (2.8 + rnd(j, 4) * 1.2);
    const phi = om * t + fase;
    const c = 0.5 - 0.5 * Math.cos(phi);
    const v = 13 + rnd(j, 6) * 5;
    const y0 = idx * 300 + col * 150 + rnd(j, 7) * 40;
    const y = envolver(y0 - v * t + (v / om) * 0.7 * Math.cos(phi), -180, 720);
    const x = (col === 0 ? 115 : 885) + (rnd(j, 1) - 0.5) * 30 + 12 * Math.sin(t * 0.23 + j);
    const w = 70 + rnd(j, 2) * 24;
    const comp = 110 + rnd(j, 3) * 50;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(0.07 * Math.sin(t * 0.31 + fase));
    aguaViva(ctx, w, w * 0.62, c, comp, t, fase, m[j % 4], 0.55 + rnd(j, 8) * 0.3);
    ctx.restore();
  }
  ctx.restore();
};

/* ──────────────────────────── correntes ──────────────────────────── */

function yCorrente(x: number, base: number, fase: number, amp: number, t: number): number {
  return base + amp * Math.sin(x * 0.0058 + fase + t * 0.13) + amp * 0.4 * Math.sin(x * 0.0135 + fase * 1.7 - t * 0.21);
}

const correntes: DesenharCena = (ctx, q) => {
  const { t, cores } = q;
  const m = cores.manchas;
  abrir(ctx, q);

  // 0–4: corrente superior (→); 5–9: contracorrente inferior (←); 10–11: linhas tênues no miolo
  for (let l = 0; l < 12; l++) {
    const grupo = l < 5 ? 0 : l < 10 ? 1 : 2;
    const k = grupo === 2 ? l - 10 : l % 5;
    const dir = grupo === 1 ? -1 : 1;
    const base = grupo === 0 ? 38 + k * 30 : grupo === 1 ? 444 + k * 30.5 : 240 + k * 120;
    const fase = grupo === 0 ? k * 0.22 : grupo === 1 ? 2.4 + k * 0.22 : 4.1 + k * 1.3;
    const amp = grupo === 2 ? 16 : 12;
    const nucleo = grupo === 2 ? 0.3 : 1 - Math.abs(k - 2) / 2;
    const v = 34 + 30 * nucleo;
    const peso = grupo === 2 ? 0.25 : 1;
    const cor = m[grupo === 0 ? k % 2 : grupo === 1 ? 2 + (k % 2) : 1];

    ctx.strokeStyle = cor;
    ctx.beginPath();
    for (let x = -20; x <= 1020; x += 20) {
      const y = yCorrente(x, base, fase, amp, t);
      if (x === -20) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.setLineDash([]);
    ctx.globalAlpha = 0.16 * peso;
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.setLineDash([22, 30]);
    ctx.lineDashOffset = -dir * v * t + k * 17;
    ctx.globalAlpha = 0.5 * peso;
    ctx.lineWidth = 2;
    ctx.stroke();

    // partículas carregadas pela linha, com rastro curto
    if (grupo === 2) continue;
    ctx.setLineDash([]);
    const pc = m[(k + 2 + grupo) % 4];
    ctx.strokeStyle = pc;
    ctx.fillStyle = pc;
    for (let p = 0; p < 3; p++) {
      const id = l * 7 + p;
      const x = envolver(rnd(id, 31) * 1080 + dir * v * 1.2 * t, -40, 1040);
      const y = yCorrente(x, base, fase, amp, t);
      ctx.globalAlpha = 0.6;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(x - dir * 26, yCorrente(x - dir * 26, base, fase, amp, t));
      ctx.quadraticCurveTo(x - dir * 13, yCorrente(x - dir * 13, base, fase, amp, t), x, y);
      ctx.stroke();
      ctx.globalAlpha = 0.85;
      ctx.beginPath();
      ctx.arc(x, y, 3, 0, TAU);
      ctx.fill();
    }
  }

  // vórtices laterais: espirais com traço tracejado girando e partículas em órbita
  for (let e = 0; e < 2; e++) {
    const cx = e === 0 ? 108 : 892;
    const cy = 300;
    const dir = e === 0 ? 1 : -1;
    const rot = dir * t * 0.35;
    const cor = m[e === 0 ? 1 : 3];
    ctx.strokeStyle = cor;
    ctx.beginPath();
    for (let th = 0; th <= Math.PI * 3.2; th += 0.15) {
      const r = 12 + (22 * th) / Math.PI;
      const a = th * dir + rot;
      const x = cx + r * Math.cos(a);
      const y = cy + 1.3 * r * Math.sin(a);
      if (th === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.setLineDash([]);
    ctx.globalAlpha = 0.15;
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.setLineDash([16, 22]);
    ctx.lineDashOffset = -t * 28;
    ctx.globalAlpha = 0.5;
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.setLineDash([]);

    const pc = m[e === 0 ? 0 : 2];
    ctx.strokeStyle = pc;
    ctx.fillStyle = pc;
    for (let k = 0; k < 7; k++) {
      const rr = 20 + k * 9.5;
      const om = 18 / rr;
      const a = rnd(k + e * 10, 41) * TAU + dir * om * t;
      const cauda = -0.35 * dir;
      ctx.globalAlpha = 0.55;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(cx + rr * Math.cos(a + cauda), cy + 1.3 * rr * Math.sin(a + cauda));
      ctx.quadraticCurveTo(
        cx + rr * Math.cos(a + cauda / 2) * 1.02,
        cy + 1.3 * rr * Math.sin(a + cauda / 2) * 1.02,
        cx + rr * Math.cos(a),
        cy + 1.3 * rr * Math.sin(a),
      );
      ctx.stroke();
      ctx.globalAlpha = 0.85;
      ctx.beginPath();
      ctx.arc(cx + rr * Math.cos(a), cy + 1.3 * rr * Math.sin(a), 2.6, 0, TAU);
      ctx.fill();
    }
  }
  ctx.restore();
};

export const cenas: Record<string, DesenharCena> = {
  cardume,
  agua,
  plancton,
  'aguas-vivas': aguasVivas,
  correntes,
};
