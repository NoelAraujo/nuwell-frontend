import type { DesenharCena } from '../../contrato';
import { frac, ruido, suavizar } from '../comum';

/*
 * Fundos animados do grupo "sociologia". Espaço lógico 1000 × 600 (escalado
 * para largura × altura). Funções puras de t: nenhuma aleatoriedade, nenhum
 * estado entre quadros (as variáveis de módulo abaixo são só rascunho de
 * geometria, sempre recalculadas). O miolo (20–80 % × 30–70 %) recebe peso de
 * opacidade reduzido para não competir com títulos.
 */

const LARGURA = 1000;
const ALTURA = 600;
const TAU = Math.PI * 2;
const LISO: number[] = [];

type Ctx = CanvasRenderingContext2D;
type Paleta = readonly [string, string, string, string];

/** Envelope 0 → 1 → 0 sem degraus para u ∈ [0, 1]. */
function janela(u: number, borda: number): number {
  return suavizar(u / borda) * suavizar((1 - u) / borda);
}

/** 0,25 no miolo reservado ao título, 1 nas bordas. */
function pesoCentro(x: number, y: number): number {
  const dx = Math.max(200 - x, x - 800, 0) / 110;
  const dy = Math.max(180 - y, y - 420, 0) / 70;
  return 0.25 + 0.75 * suavizar(Math.max(dx, dy));
}

function iniciar(ctx: Ctx, largura: number, altura: number): void {
  ctx.save();
  ctx.scale(largura / LARGURA, altura / ALTURA);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
}

function tinta(ctx: Ctx, cor: string, alfa: number): void {
  ctx.fillStyle = cor;
  ctx.strokeStyle = cor;
  ctx.globalAlpha = alfa;
}

/* Rascunho geométrico reutilizado (sem alocação por quadro). */
let px = 0;
let py = 0;
let pa = 0;
let ps = 0;
const ARCO = new Float64Array(6);

/** Arco quadrático entre dois círculos, abaulado para longe do centro da tela. */
function arco(ax: number, ay: number, ra: number, bx: number, by: number, rb: number, k: number): void {
  const mx = (ax + bx) / 2;
  const my = (ay + by) / 2;
  const cx = mx + (mx - 500) * k;
  const cy = my + (my - 300) * k;
  let dx = cx - ax;
  let dy = cy - ay;
  let d = Math.hypot(dx, dy) || 1;
  ARCO[0] = ax + (dx / d) * ra;
  ARCO[1] = ay + (dy / d) * ra;
  ARCO[2] = cx;
  ARCO[3] = cy;
  dx = cx - bx;
  dy = cy - by;
  d = Math.hypot(dx, dy) || 1;
  ARCO[4] = bx + (dx / d) * rb;
  ARCO[5] = by + (dy / d) * rb;
}

function noArco(u: number): void {
  const v = 1 - u;
  px = v * v * ARCO[0] + 2 * v * u * ARCO[2] + u * u * ARCO[4];
  py = v * v * ARCO[1] + 2 * v * u * ARCO[3] + u * u * ARCO[5];
}

function tracarArco(ctx: Ctx): void {
  ctx.beginPath();
  ctx.moveTo(ARCO[0], ARCO[1]);
  ctx.quadraticCurveTo(ARCO[2], ARCO[3], ARCO[4], ARCO[5]);
  ctx.stroke();
}

function retArred(ctx: Ctx, x: number, y: number, w: number, h: number, r: number): void {
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/** Busto (cabeça + ombros) com cabeça em (x, y); `mao` 0..1 levanta o braço direito. */
function busto(ctx: Ctx, x: number, y: number, s: number, mao: number): void {
  ctx.beginPath();
  ctx.arc(x, y, s, 0, TAU);
  ctx.moveTo(x - 1.7 * s, y + 3.4 * s);
  ctx.quadraticCurveTo(x - 1.7 * s, y + 1.45 * s, x, y + 1.45 * s);
  ctx.quadraticCurveTo(x + 1.7 * s, y + 1.45 * s, x + 1.7 * s, y + 3.4 * s);
  ctx.closePath();
  ctx.fill();
  if (mao > 0.01) {
    const hx = x + 1.9 * s + 0.3 * s * mao;
    const hy = y + 2.2 * s - 3.6 * s * mao;
    ctx.lineWidth = s * 0.55;
    ctx.beginPath();
    ctx.moveTo(x + 1.2 * s, y + 2.1 * s);
    ctx.lineTo(hx, hy);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(hx, hy, s * 0.42, 0, TAU);
    ctx.fill();
  }
}

/** Balão de fala com a ponta da cauda em (x, y); tipo 0 = reticências, 1 = linhas. */
function bolha(ctx: Ctx, x: number, y: number, w: number, h: number, cor: string, alfa: number, tipo: number): void {
  const bx = x - w * 0.35;
  const by = y - h - 5;
  tinta(ctx, cor, alfa * 0.22);
  ctx.beginPath();
  retArred(ctx, bx, by, w, h, h * 0.45);
  ctx.moveTo(x - 1, by + h - 1);
  ctx.lineTo(x, y);
  ctx.lineTo(x + 6, by + h - 1);
  ctx.fill();
  ctx.globalAlpha = alfa * 0.85;
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  retArred(ctx, bx, by, w, h, h * 0.45);
  ctx.stroke();
  ctx.beginPath();
  if (tipo === 0) {
    for (let i = 0; i < 3; i++) {
      const cx = bx + w * (0.3 + 0.2 * i);
      ctx.moveTo(cx + 1.4, by + h / 2);
      ctx.arc(cx, by + h / 2, 1.4, 0, TAU);
    }
    ctx.fill();
  } else {
    ctx.moveTo(bx + w * 0.22, by + h * 0.38);
    ctx.lineTo(bx + w * 0.78, by + h * 0.38);
    ctx.moveTo(bx + w * 0.22, by + h * 0.64);
    ctx.lineTo(bx + w * 0.58, by + h * 0.64);
    ctx.stroke();
  }
}

/** Pessoa caminhando de perfil, pés em (x, y). */
function caminhante(ctx: Ctx, x: number, y: number, h: number, fase: number): void {
  const p = Math.sin(fase);
  const quadril = y - h * 0.45;
  const pescoco = y - h * 0.76;
  ctx.lineWidth = h * 0.09;
  ctx.beginPath();
  ctx.moveTo(x - p * h * 0.17, y);
  ctx.lineTo(x, quadril);
  ctx.lineTo(x + p * h * 0.17, y);
  ctx.moveTo(x, quadril);
  ctx.lineTo(x + h * 0.03, pescoco);
  ctx.moveTo(x + p * h * 0.15, y - h * 0.48);
  ctx.lineTo(x + h * 0.02, pescoco + h * 0.05);
  ctx.lineTo(x - p * h * 0.15, y - h * 0.48);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(x + h * 0.04, y - h * 0.89, h * 0.1, 0, TAU);
  ctx.fill();
}

/* ------------------------------------------------------------------ */
/* redes-sociais: seis grupos de pessoas nas bordas, laços internos,  */
/* pontes entre grupos com envelopes e balões circulando.            */
/* ------------------------------------------------------------------ */

const GRUPOS = [
  [125, 128, 74, 5],
  [500, 82, 60, 4],
  [875, 128, 74, 5],
  [118, 474, 74, 5],
  [500, 522, 60, 4],
  [882, 474, 74, 5],
] as const;

const LACOS = [
  [0, 1, 0.45],
  [1, 2, 0.45],
  [0, 3, 0.28],
  [2, 5, 0.28],
  [3, 4, 0.45],
  [4, 5, 0.45],
] as const;

function membro(g: number, j: number, t: number): void {
  const [gx, gy, gr, n] = GRUPOS[g];
  const a = (j / n) * TAU - Math.PI / 2 + g * 0.6 + 0.14 * Math.sin(t * 0.45 + j * 1.7 + g);
  const r = gr * (0.58 + 0.04 * Math.sin(t * 0.6 + j));
  px = gx + Math.cos(a) * r;
  py = gy + Math.sin(a) * r;
}

function lacos(ctx: Ctx, m: Paleta, t: number, sinais: boolean): void {
  for (let i = 0; i < LACOS.length; i++) {
    const [ga, gb, k] = LACOS[i];
    const a = GRUPOS[ga];
    const b = GRUPOS[gb];
    for (let via = 0; via < 2; via++) {
      arco(a[0], a[1], a[2] * 0.95, b[0], b[1], b[2] * 0.95, k + via * 0.2);
      const cor = m[(ga + gb + via) % 4];
      if (!sinais) {
        tinta(ctx, cor, via === 0 ? 0.26 : 0.16);
        ctx.lineWidth = via === 0 ? 1.4 : 1;
        ctx.setLineDash(via === 0 ? LISO : [3, 6]);
        tracarArco(ctx);
        continue;
      }
      for (let s = 0; s < 2 - via; s++) {
        let u = frac(t / 7.5 + i * 0.29 + s * 0.5 + via * 0.17);
        const alfa = janela(u, 0.12) * 0.85;
        if (via === 1) u = 1 - u;
        noArco(u);
        const w = alfa * pesoCentro(px, py);
        if (w < 0.01) continue;
        const c = m[(ga + 2 + via) % 4];
        tinta(ctx, c, w * 0.3);
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        if (via === 0) {
          // envelope
          ctx.rect(px - 7, py - 4.5, 14, 9);
          ctx.fill();
          ctx.globalAlpha = w;
          ctx.beginPath();
          ctx.rect(px - 7, py - 4.5, 14, 9);
          ctx.moveTo(px - 7, py - 4.5);
          ctx.lineTo(px, py + 1);
          ctx.lineTo(px + 7, py - 4.5);
          ctx.stroke();
        } else {
          // balãozinho redondo
          ctx.arc(px, py, 5.5, 0, TAU);
          ctx.fill();
          ctx.globalAlpha = w;
          ctx.beginPath();
          ctx.arc(px, py, 5.5, 2.3, 2.3 + TAU - 0.5);
          ctx.lineTo(px - 7, py + 7);
          ctx.closePath();
          ctx.stroke();
        }
      }
    }
  }
  ctx.setLineDash(LISO);
}

const redesSociais: DesenharCena = (ctx, { largura, altura, t, cores }) => {
  const m = cores.manchas;
  iniciar(ctx, largura, altura);
  lacos(ctx, m, t, false);

  for (let g = 0; g < GRUPOS.length; g++) {
    const [gx, gy, gr, n] = GRUPOS[g];
    const w = pesoCentro(gx, gy);
    tinta(ctx, m[g % 4], 0.07 * w);
    ctx.beginPath();
    ctx.arc(gx, gy, gr, 0, TAU);
    ctx.fill();
    ctx.globalAlpha = 0.22 * w;
    ctx.lineWidth = 1.2;
    ctx.stroke();

    // Laços internos: anel e cordas.
    ctx.globalAlpha = 0.3 * w;
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let j = 0; j < n; j++) {
      membro(g, j, t);
      const x0 = px;
      const y0 = py;
      for (let d = 1; d <= 2; d++) {
        membro(g, (j + d) % n, t);
        ctx.moveTo(x0, y0);
        ctx.lineTo(px, py);
      }
    }
    ctx.stroke();

    for (let j = 0; j < n; j++) {
      membro(g, j, t);
      tinta(ctx, m[(g + j) % 4], 0.8 * w);
      busto(ctx, px, py - 13, 6.5, 0);
    }

    // Uma pessoa por grupo fala de cada vez.
    const ciclo = t / 2.8 + g * 0.45;
    membro(g, Math.floor(ciclo) % n, t);
    bolha(ctx, px + 4, py - 24, 22, 13, m[(g + 1) % 4], janela(frac(ciclo), 0.25) * 0.9 * w, g % 2);
  }

  lacos(ctx, m, t, true);
  ctx.restore();
};

/* ------------------------------------------------------------------ */
/* fluxos-urbanos: malha de ruas vista de cima, prédios em projeção   */
/* oblíqua plana, praças no miolo, carros e pedestres nas calçadas.   */
/* ------------------------------------------------------------------ */

const RUA_X = [62.5, 187.5, 312.5, 437.5, 562.5, 687.5, 812.5, 937.5];
const RUA_Y = [60, 180, 300, 420, 540];
const MEIA = 9;
const TRACO_RUA = [6, 8];
const ROTAS_CARRO = [
  [0, 0],
  [0, 4],
  [1, 0],
  [1, 7],
  [0, 1],
  [0, 3],
  [1, 1],
  [1, 6],
] as const;
const PEDESTRES = [
  [0, 0],
  [1, 0],
  [2, 0],
  [4, 0],
  [5, 0],
  [6, 0],
  [0, 1],
  [6, 1],
  [0, 2],
  [6, 2],
  [0, 3],
  [1, 3],
  [3, 3],
  [5, 3],
  [6, 3],
  [3, 0],
] as const;

function predio(ctx: Ctx, x: number, y: number, w: number, h: number, o: number, cor: string, peso: number): void {
  const rx = x + o * 0.6;
  const ry = y - o;
  tinta(ctx, cor, 0.16 * peso);
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.moveTo(x, y);
  ctx.lineTo(rx, ry);
  ctx.moveTo(x + w, y);
  ctx.lineTo(rx + w, ry);
  ctx.moveTo(x + w, y + h);
  ctx.lineTo(rx + w, ry + h);
  ctx.stroke();
  ctx.globalAlpha = 0.09 * peso;
  ctx.fillRect(rx, ry, w, h);
  ctx.globalAlpha = 0.34 * peso;
  ctx.strokeRect(rx, ry, w, h);
  ctx.globalAlpha = 0.2 * peso;
  ctx.strokeRect(rx + w * 0.2, ry + h * 0.25, w * 0.25, h * 0.22);
}

function quarteirao(ctx: Ctx, m: Paleta, x: number, y: number, w: number, h: number, sem: number): void {
  const peso = pesoCentro(x + w / 2, y + h / 2);
  const cor = m[Math.floor(ruido(sem) * 4)];
  if (peso < 0.45) {
    // Praça leve no miolo: caminhos e quatro árvores.
    tinta(ctx, cor, 0.08);
    ctx.lineWidth = 1;
    ctx.beginPath();
    retArred(ctx, x, y, w, h, 10);
    ctx.moveTo(x + w / 2 + 14, y + h / 2);
    ctx.arc(x + w / 2, y + h / 2, 14, 0, TAU);
    ctx.moveTo(x, y);
    ctx.lineTo(x + w, y + h);
    ctx.moveTo(x + w, y);
    ctx.lineTo(x, y + h);
    ctx.stroke();
    ctx.beginPath();
    for (let q = 0; q < 4; q++) {
      const ax = x + (q % 2 ? 0.8 : 0.2) * w;
      const ay = y + (q < 2 ? 0.22 : 0.78) * h;
      ctx.moveTo(ax + 5, ay);
      ctx.arc(ax, ay, 5, 0, TAU);
    }
    ctx.fill();
    return;
  }
  tinta(ctx, cor, 0.12 * peso);
  ctx.lineWidth = 1;
  ctx.beginPath();
  retArred(ctx, x, y, w, h, 6);
  ctx.stroke();
  const mx = w * (0.35 + 0.3 * ruido(sem + 1));
  const my = h * (0.35 + 0.3 * ruido(sem + 2));
  const lotes = ruido(sem + 3) < 0.3 ? 1 : 4;
  for (let q = 0; q < lotes; q++) {
    const lx = lotes === 1 || q % 2 === 0 ? x : x + mx;
    const ly = lotes === 1 || q < 2 ? y : y + my;
    const lw = lotes === 1 ? w : q % 2 === 0 ? mx : w - mx;
    const lh = lotes === 1 ? h : q < 2 ? my : h - my;
    const o = 3 + 9 * ruido(sem * 1.3 + q);
    predio(ctx, lx + 5, ly + 5 + o, lw - 10, lh - 10 - o, o, m[Math.floor(ruido(sem + q * 5.1) * 4)], peso);
  }
}

function noPerimetro(x: number, y: number, w: number, h: number, s: number): void {
  const p = 2 * (w + h);
  const u = ((s % p) + p) % p;
  if (u < w) {
    px = x + u;
    py = y;
    pa = 0;
  } else if (u < w + h) {
    px = x + w;
    py = y + u - w;
    pa = Math.PI / 2;
  } else if (u < 2 * w + h) {
    px = x + w - (u - w - h);
    py = y + h;
    pa = Math.PI;
  } else {
    px = x;
    py = y + h - (u - 2 * w - h);
    pa = -Math.PI / 2;
  }
}

function carro(ctx: Ctx, x: number, y: number, ang: number, cor: string, alfa: number): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(ang);
  tinta(ctx, cor, alfa * 0.1);
  ctx.beginPath();
  ctx.moveTo(8, -2);
  ctx.lineTo(24, -6);
  ctx.lineTo(24, 6);
  ctx.lineTo(8, 2);
  ctx.closePath();
  ctx.fill();
  ctx.globalAlpha = alfa * 0.5;
  ctx.beginPath();
  retArred(ctx, -8, -3.8, 16, 7.6, 2.6);
  ctx.fill();
  ctx.globalAlpha = alfa;
  ctx.lineWidth = 1.1;
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(3, -3);
  ctx.lineTo(3, 3);
  ctx.moveTo(-4.5, -3);
  ctx.lineTo(-4.5, 3);
  ctx.stroke();
  ctx.restore();
}

const fluxosUrbanos: DesenharCena = (ctx, { largura, altura, t, cores }) => {
  const m = cores.manchas;
  iniciar(ctx, largura, altura);

  for (let i = -1; i < RUA_X.length; i++) {
    const x0 = i < 0 ? -62.5 : RUA_X[i];
    for (let j = -1; j < RUA_Y.length; j++) {
      const y0 = j < 0 ? -60 : RUA_Y[j];
      quarteirao(ctx, m, x0 + MEIA + 5, y0 + MEIA + 5, 125 - 2 * MEIA - 10, 120 - 2 * MEIA - 10, i * 13 + j * 7 + 40);
    }
  }

  // Ruas em trechos entre cruzamentos (bordas contínuas, eixo tracejado).
  for (let passe = 0; passe < 2; passe++) {
    ctx.setLineDash(passe === 0 ? LISO : TRACO_RUA);
    ctx.lineWidth = 1;
    for (let i = 0; i < RUA_X.length; i++) {
      const X = RUA_X[i];
      for (let j = 0; j <= RUA_Y.length; j++) {
        const y0 = j === 0 ? -10 : RUA_Y[j - 1] + MEIA;
        const y1 = j === RUA_Y.length ? 610 : RUA_Y[j] - MEIA;
        tinta(ctx, m[3], (passe === 0 ? 0.3 : 0.14) * pesoCentro(X, (y0 + y1) / 2));
        ctx.beginPath();
        if (passe === 0) {
          ctx.moveTo(X - MEIA, y0);
          ctx.lineTo(X - MEIA, y1);
          ctx.moveTo(X + MEIA, y0);
          ctx.lineTo(X + MEIA, y1);
        } else {
          ctx.moveTo(X, y0);
          ctx.lineTo(X, y1);
        }
        ctx.stroke();
      }
    }
    for (let j = 0; j < RUA_Y.length; j++) {
      const Y = RUA_Y[j];
      for (let i = 0; i <= RUA_X.length; i++) {
        const x0 = i === 0 ? -10 : RUA_X[i - 1] + MEIA;
        const x1 = i === RUA_X.length ? 1010 : RUA_X[i] - MEIA;
        tinta(ctx, m[3], (passe === 0 ? 0.3 : 0.14) * pesoCentro((x0 + x1) / 2, Y));
        ctx.beginPath();
        if (passe === 0) {
          ctx.moveTo(x0, Y - MEIA);
          ctx.lineTo(x1, Y - MEIA);
          ctx.moveTo(x0, Y + MEIA);
          ctx.lineTo(x1, Y + MEIA);
        } else {
          ctx.moveTo(x0, Y);
          ctx.lineTo(x1, Y);
        }
        ctx.stroke();
      }
    }
  }
  ctx.setLineDash(LISO);

  // Faixas de pedestre nos cruzamentos das bordas.
  ctx.lineWidth = 2;
  for (let i = 0; i < RUA_X.length; i++) {
    for (let j = 0; j < RUA_Y.length; j++) {
      const X = RUA_X[i];
      const Y = RUA_Y[j];
      const w = pesoCentro(X, Y);
      if (w < 0.55) continue;
      tinta(ctx, m[(i + j) % 4], 0.22 * w);
      ctx.beginPath();
      for (let s = -1; s <= 1; s += 2) {
        for (let z = -6; z <= 6; z += 4) {
          ctx.moveTo(X + z, Y + s * (MEIA + 3));
          ctx.lineTo(X + z, Y + s * (MEIA + 8));
          ctx.moveTo(X + s * (MEIA + 3), Y + z);
          ctx.lineTo(X + s * (MEIA + 8), Y + z);
        }
      }
      ctx.stroke();
    }
  }

  // Pedestres contornando quarteirões, com rastro de passos.
  for (let k = 0; k < PEDESTRES.length; k++) {
    const [i, j] = PEDESTRES[k];
    const x = RUA_X[i] + MEIA + 3;
    const y = RUA_Y[j] + MEIA + 3;
    const w = 125 - 2 * MEIA - 6;
    const h = 120 - 2 * MEIA - 6;
    const sentido = k % 2 ? 1 : -1;
    const s0 = (ruido(k * 4.1) + (sentido * t) / (11 + 4 * ruido(k))) * 2 * (w + h);
    const cor = m[(k + 1) % 4];
    for (let r = 3; r >= 1; r--) {
      noPerimetro(x, y, w, h, s0 - sentido * r * 7);
      tinta(ctx, cor, (0.2 * (4 - r) * pesoCentro(px, py)) / 3);
      ctx.beginPath();
      ctx.arc(px, py, 1.3, 0, TAU);
      ctx.fill();
    }
    noPerimetro(x, y, w, h, s0);
    const peso = pesoCentro(px, py);
    tinta(ctx, cor, 0.55 * peso);
    ctx.beginPath();
    ctx.ellipse(px, py, 2.3, 5, pa + (sentido < 0 ? Math.PI : 0), 0, TAU);
    ctx.fill();
    tinta(ctx, m[k % 4], 0.9 * peso);
    ctx.beginPath();
    ctx.arc(px, py, 2.6, 0, TAU);
    ctx.fill();
  }

  // Carros em mão dupla: 16 veículos em oito rotas.
  for (let k = 0; k < 16; k++) {
    const [eixo, rua] = ROTAS_CARRO[k % 8];
    const sentido = k < 8 ? 1 : -1;
    const u = frac(t / (16 + 6 * ruido(k)) + ruido(k + 20));
    const pos = sentido > 0 ? -20 + u * 1040 : 1020 - u * 1040;
    let x: number;
    let y: number;
    let ang: number;
    if (eixo === 0) {
      x = pos;
      y = RUA_Y[rua] + sentido * 4.5;
      ang = sentido > 0 ? 0 : Math.PI;
    } else {
      x = RUA_X[rua] - sentido * 4.5;
      y = (pos * ALTURA) / LARGURA;
      ang = sentido > 0 ? Math.PI / 2 : -Math.PI / 2;
    }
    carro(ctx, x, y, ang, m[k % 4], 0.75 * pesoCentro(x, y));
  }

  ctx.restore();
};

/* ------------------------------------------------------------------ */
/* migracoes: regiões abstratas com contornos e casas, caminhos em    */
/* arco de mão dupla, grupos caminhando e praças de encontro.         */
/* ------------------------------------------------------------------ */

const REGIOES = [
  [130, 118, 86],
  [500, 64, 50],
  [870, 118, 86],
  [130, 486, 86],
  [500, 538, 50],
  [870, 486, 86],
] as const;

const CAMINHOS = [
  [0, 1],
  [1, 2],
  [0, 3],
  [2, 5],
  [3, 4],
  [4, 5],
] as const;

function casa(ctx: Ctx, x: number, y: number, s: number): void {
  ctx.beginPath();
  ctx.moveTo(x - s, y + s * 0.8);
  ctx.lineTo(x - s, y);
  ctx.lineTo(x, y - s * 0.9);
  ctx.lineTo(x + s, y);
  ctx.lineTo(x + s, y + s * 0.8);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(x, y + s * 0.8);
  ctx.lineTo(x, y + s * 0.25);
  ctx.stroke();
}

function regiao(ctx: Ctx, x: number, y: number, r: number, sem: number, t: number, cor: string): void {
  ctx.lineWidth = 1.2;
  for (let c = 0; c < 3; c++) {
    const f = 1 - c * 0.28;
    ctx.beginPath();
    for (let i = 0; i <= 30; i++) {
      const a = (i / 30) * TAU;
      const rr = r * f * (1 + 0.09 * Math.sin(3 * a + sem * 2.1 + c * 0.4 + t * 0.15) + 0.05 * Math.sin(5 * a + sem));
      const X = x + Math.cos(a) * rr;
      const Y = y + Math.sin(a) * rr * 0.82;
      if (i === 0) ctx.moveTo(X, Y);
      else ctx.lineTo(X, Y);
    }
    ctx.closePath();
    if (c === 0) {
      tinta(ctx, cor, 0.07);
      ctx.fill();
    }
    tinta(ctx, cor, 0.26 - c * 0.07);
    ctx.stroke();
  }
}

const migracoes: DesenharCena = (ctx, { largura, altura, t, cores }) => {
  const m = cores.manchas;
  iniciar(ctx, largura, altura);

  // Caminhos: ida (via 0) e volta (via 1), tracejado fluindo no sentido da marcha.
  ctx.lineWidth = 1.4;
  ctx.setLineDash([2, 7]);
  for (let i = 0; i < CAMINHOS.length; i++) {
    const a = REGIOES[CAMINHOS[i][0]];
    const b = REGIOES[CAMINHOS[i][1]];
    for (let via = 0; via < 2; via++) {
      arco(a[0], a[1], a[2] * 0.5, b[0], b[1], b[2] * 0.5, via ? 0.55 : 0.3);
      ctx.lineDashOffset = via ? t * 14 : -t * 14;
      tinta(ctx, m[(i + via * 2) % 4], 0.26);
      tracarArco(ctx);
    }
  }
  ctx.setLineDash(LISO);
  ctx.lineDashOffset = 0;

  for (let g = 0; g < REGIOES.length; g++) {
    const [x, y, r] = REGIOES[g];
    const cor = m[g % 4];
    regiao(ctx, x, y, r, g, t, cor);
    if (r > 60) {
      tinta(ctx, cor, 0.18);
      ctx.lineWidth = 1;
      for (let q = 0; q < 3; q++) {
        const a = g * 1.3 + q * 2.1;
        tinta(ctx, cor, 0.16);
        casa(ctx, x + Math.cos(a) * r * 0.4, y + Math.sin(a) * r * 0.3, 7);
        ctx.globalAlpha = 0.5;
        ctx.stroke();
      }
    } else {
      // Praça de encontro: ondas suaves e quatro pessoas em roda.
      ctx.lineWidth = 1.2;
      for (let q = 0; q < 2; q++) {
        const f = frac(t / 5 + q * 0.5);
        tinta(ctx, cor, (1 - f) * 0.3);
        ctx.beginPath();
        ctx.ellipse(x, y, 14 + 44 * f, (14 + 44 * f) * 0.8, 0, 0, TAU);
        ctx.stroke();
      }
      for (let q = 0; q < 4; q++) {
        const a = (q / 4) * TAU + t * 0.1 + g;
        tinta(ctx, m[(g + q + 1) % 4], 0.8);
        busto(ctx, x + Math.cos(a) * 20, y + Math.sin(a) * 12 - 10, 4.2, q === 0 ? 0.5 + 0.5 * Math.sin(t * 0.8) : 0);
      }
    }
  }

  // Grupos de duas ou três pessoas atravessando cada via.
  for (let i = 0; i < CAMINHOS.length; i++) {
    const a = REGIOES[CAMINHOS[i][0]];
    const b = REGIOES[CAMINHOS[i][1]];
    for (let via = 0; via < 2; via++) {
      arco(a[0], a[1], a[2] * 0.5, b[0], b[1], b[2] * 0.5, via ? 0.55 : 0.3);
      const base = t / (13 + 3 * ((i + via) % 3)) + ruido(i * 2 + via);
      const n = 2 + ((i + via) % 2);
      for (let q = 0; q < n; q++) {
        const u = frac(base - q * 0.035);
        noArco(via ? 1 - u : u);
        const alfa = janela(u, 0.1) * 0.85 * pesoCentro(px, py);
        if (alfa < 0.01) continue;
        tinta(ctx, m[(i + via * 2 + q) % 4], alfa);
        caminhante(ctx, px, py + 9 + (q % 2 ? 3 : -2), q === 2 ? 15 : 21, t * 6 + q * 1.3 + i);
      }
    }
  }

  ctx.restore();
};

/* ------------------------------------------------------------------ */
/* assembleia: roda de bancadas em semicírculos (topo e base), mãos   */
/* que se levantam devagar e falas alternadas em balões.              */
/* ------------------------------------------------------------------ */

/** cx, cy, rx, ry, pessoas, margem angular, escala, lado (1 = topo, -1 = base). */
const FILAS = [
  [500, -60, 400, 160, 9, 0.6, 4.4, 1],
  [500, -60, 500, 222, 11, 0.55, 5, 1],
  [500, 650, 520, 230, 13, 0.55, 6, -1],
  [500, 650, 420, 172, 11, 0.6, 6.8, -1],
  [500, 650, 320, 112, 9, 0.7, 7.6, -1],
] as const;
const TOTAL_ASSENTOS = 53;
const TRACO_RODA = [3, 9];

function lugar(f: number, j: number): void {
  const [cx, cy, rx, ry, n, mg, s, lado] = FILAS[f];
  const a = (lado > 0 ? 0 : Math.PI) + mg + ((Math.PI - 2 * mg) * j) / (n - 1);
  px = cx + rx * Math.cos(a);
  py = cy + ry * Math.sin(a) - 3.4 * s;
  ps = s;
}

function lugarGlobal(k: number): void {
  let f = 0;
  while (k >= FILAS[f][4]) {
    k -= FILAS[f][4];
    f++;
  }
  lugar(f, k);
}

const assembleia: DesenharCena = (ctx, { largura, altura, t, cores }) => {
  const m = cores.manchas;
  iniciar(ctx, largura, altura);

  // Roda tracejada unindo as duas bancadas.
  tinta(ctx, m[2], 0.1);
  ctx.lineWidth = 1;
  ctx.setLineDash(TRACO_RODA);
  ctx.lineDashOffset = -t * 4;
  ctx.beginPath();
  ctx.ellipse(500, 300, 475, 262, 0, 0, TAU);
  ctx.stroke();
  ctx.setLineDash(LISO);
  ctx.lineDashOffset = 0;

  let k = 0;
  for (let f = 0; f < FILAS.length; f++) {
    const [cx, cy, rx, ry, n, mg, s, lado] = FILAS[f];
    const a0 = (lado > 0 ? 0 : Math.PI) + mg;
    const a1 = a0 + Math.PI - 2 * mg;
    tinta(ctx, m[f % 4], 0.2);
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.ellipse(cx, cy, rx, ry, 0, a0 - 0.06, a1 + 0.06);
    ctx.stroke();
    ctx.globalAlpha = 0.1;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.ellipse(cx, cy, rx + s * 1.8, ry + s * 1.5, 0, a0 - 0.05, a1 + 0.05);
    ctx.stroke();
    for (let j = 0; j < n; j++, k++) {
      lugar(f, j);
      const mao = suavizar((Math.sin(t * 0.55 + ruido(k * 3.3) * TAU) - 0.72) / 0.28);
      tinta(ctx, m[Math.floor(ruido(k * 1.7 + 2) * 4)], 0.75 * pesoCentro(px, py + ps));
      busto(ctx, px, py, ps, mao);
    }
  }

  // Duas falas defasadas: sempre há alguém começando ou concluindo.
  for (let q = 0; q < 2; q++) {
    const ciclo = t / 3.2 + q * 0.5;
    const turno = Math.floor(ciclo);
    const env = janela(frac(ciclo), 0.22);
    if (env < 0.01) continue;
    const idx = 9 + Math.floor(ruido(turno * 7.3 + q * 31) * (TOTAL_ASSENTOS - 9));
    lugarGlobal(idx);
    const w = pesoCentro(px, py);
    const cor = m[(turno + q) % 4];
    tinta(ctx, cor, env * 0.35 * w);
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.arc(px, py, ps * 2, 0, TAU);
    ctx.stroke();
    for (let o = 0; o < 2; o++) {
      ctx.globalAlpha = env * (0.5 - 0.18 * o) * w;
      ctx.beginPath();
      ctx.arc(px - ps * 0.4, py, ps * (2.6 + o * 1.1), -0.55, 0.55);
      ctx.stroke();
    }
    bolha(ctx, px + ps * 0.6, py - ps * 1.7, 22 + ps * 1.5, 13 + ps * 0.3, cor, env * 0.9 * w, turno % 2);
  }

  ctx.restore();
};

/* ------------------------------------------------------------------ */
/* diversidade-social: coletivos de figuras variadas (alturas, corpos,*/
/* cadeira de rodas, bengala, crianças) de mãos dadas, cada uma com   */
/* seu ritmo; rodas laterais e fios de cor compartilhada.            */
/* ------------------------------------------------------------------ */

const FX = new Float64Array(16);
const FY = new Float64Array(16);
const FH = new Float64Array(16);
const FT = new Uint8Array(16);

function figura(
  ctx: Ctx,
  x: number,
  y: number,
  h: number,
  tipo: number,
  corpo: string,
  cabeca: string,
  alfa: number,
  giro: number,
): void {
  const r = h * (tipo === 5 ? 0.11 : 0.085);
  const ombro = y - h * 0.76;
  tinta(ctx, corpo, alfa);
  ctx.lineWidth = h * 0.07;
  ctx.beginPath();
  if (tipo === 3) {
    // Pessoa em cadeira de rodas, com raios girando devagar.
    const assento = y - h * 0.36;
    retArred(ctx, x - h * 0.1, ombro, h * 0.2, assento - ombro + h * 0.04, h * 0.08);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(x, assento);
    ctx.lineTo(x + h * 0.22, assento);
    ctx.lineTo(x + h * 0.24, y - h * 0.05);
    ctx.moveTo(x - h * 0.15, ombro + h * 0.06);
    ctx.lineTo(x - h * 0.15, assento + h * 0.04);
    ctx.stroke();
    const wx = x - h * 0.02;
    const wy = y - h * 0.2;
    const R = h * 0.2;
    ctx.lineWidth = h * 0.035;
    ctx.beginPath();
    ctx.arc(wx, wy, R, 0, TAU);
    for (let i = 0; i < 3; i++) {
      const a = giro + (i * Math.PI) / 3;
      ctx.moveTo(wx + Math.cos(a) * R, wy + Math.sin(a) * R);
      ctx.lineTo(wx - Math.cos(a) * R, wy - Math.sin(a) * R);
    }
    ctx.stroke();
  } else {
    const quadril = y - h * 0.4;
    if (tipo === 1) {
      // Casaco longo trapezoidal.
      ctx.moveTo(x - h * 0.09, ombro);
      ctx.lineTo(x + h * 0.09, ombro);
      ctx.lineTo(x + h * 0.17, y - h * 0.24);
      ctx.lineTo(x - h * 0.17, y - h * 0.24);
      ctx.closePath();
    } else {
      const larg = h * (tipo === 2 ? 0.17 : 0.12);
      retArred(ctx, x - larg, ombro, 2 * larg, quadril - ombro + h * 0.04, larg * 0.9);
    }
    ctx.fill();
    const topo = tipo === 1 ? y - h * 0.26 : quadril;
    ctx.beginPath();
    ctx.moveTo(x - h * 0.05, topo);
    ctx.lineTo(x - h * 0.06, y);
    ctx.moveTo(x + h * 0.05, topo);
    ctx.lineTo(x + h * 0.06, y);
    if (tipo === 4) {
      // Bengala.
      ctx.moveTo(x + h * 0.24, y);
      ctx.lineTo(x + h * 0.2, y - h * 0.46);
      ctx.quadraticCurveTo(x + h * 0.19, y - h * 0.53, x + h * 0.13, y - h * 0.5);
    }
    ctx.stroke();
  }
  ctx.fillStyle = cabeca;
  ctx.beginPath();
  ctx.arc(x, ombro - r * 1.25, r, 0, TAU);
  ctx.fill();
}

function braco(ctx: Ctx, sx: number, sy: number, hx: number, hy: number, h: number): void {
  ctx.lineWidth = h * 0.06;
  ctx.beginPath();
  ctx.moveTo(sx, sy);
  ctx.lineTo(hx, hy);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(hx, hy, h * 0.035, 0, TAU);
  ctx.fill();
}

function coletivos(
  ctx: Ctx,
  m: Paleta,
  t: number,
  chao: number,
  x0: number,
  x1: number,
  grupos: readonly number[],
  escala: number,
  sem: number,
): void {
  let total = 0;
  for (const g of grupos) total += g;
  const passo = (x1 - x0) / (total - 1 + (grupos.length - 1) * 0.9);

  let k = 0;
  let x = x0;
  for (let gi = 0; gi < grupos.length; gi++) {
    for (let q = 0; q < grupos[gi]; q++, k++, x += passo) {
      const id = sem + k;
      const tipo = Math.floor(ruido(id * 3.17) * 6);
      const freq = TAU / (1.8 + 2.6 * ruido(id * 9.1));
      const onda = Math.cos(t * freq + ruido(id) * TAU);
      FT[k] = tipo;
      FH[k] = escala * (tipo === 5 ? 62 : tipo === 3 ? 80 : 92 + 26 * ruido(id * 5.3));
      FX[k] = x + (tipo === 3 ? escala * 3 * onda : 0);
      FY[k] = chao - (tipo === 3 ? 0 : escala * 1.6 * (1 - onda));
    }
    x += passo * 0.9;
  }

  // Fios de cor compartilhada atravessando a faixa, em ritmos opostos.
  ctx.lineWidth = 2;
  for (let c = 0; c < 3; c++) {
    tinta(ctx, m[(c + sem) % 4], 0.12);
    ctx.beginPath();
    for (let X = -10; X <= 1010; X += 20) {
      const Y = chao - 42 * escala + 9 * escala * Math.sin(X * 0.012 + t * 0.7 * (c % 2 ? 1 : -1) + c * 2.1);
      if (X < 0) ctx.moveTo(X, Y);
      else ctx.lineTo(X, Y);
    }
    ctx.stroke();
  }

  // Fundos dos coletivos.
  k = 0;
  for (let gi = 0; gi < grupos.length; gi++) {
    const a = k;
    const b = k + grupos[gi] - 1;
    let hMax = 0;
    for (let i = a; i <= b; i++) hMax = Math.max(hMax, FH[i]);
    const xa = FX[a] - passo * 0.6;
    const xb = FX[b] + passo * 0.6;
    const ya = chao - hMax - 14 * escala;
    const w = pesoCentro((xa + xb) / 2, (ya + chao) / 2);
    tinta(ctx, m[(gi + sem) % 4], 0.07 * w);
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    retArred(ctx, xa, ya, xb - xa, chao + 10 - ya, Math.min(26, (xb - xa) / 2));
    ctx.fill();
    ctx.globalAlpha = 0.16 * w;
    ctx.stroke();
    k = b + 1;
  }

  // Figuras, depois braços (de mãos dadas dentro do coletivo, gestos nas pontas).
  k = 0;
  for (let gi = 0; gi < grupos.length; gi++) {
    const n = grupos[gi];
    for (let q = 0; q < n; q++, k++) {
      const id = sem + k;
      const h = FH[k];
      const ci = Math.floor(ruido(id * 2.3) * 4);
      const corpo = m[ci];
      const w = 0.82 * pesoCentro(FX[k], FY[k] - h / 2);
      figura(ctx, FX[k], FY[k], h, FT[k], corpo, m[(ci + 1 + Math.floor(ruido(id * 6.1) * 3)) % 4], w, t * 0.8);
      tinta(ctx, corpo, w);
      const sy = FY[k] - h * 0.72;
      for (let lado = -1; lado <= 1; lado += 2) {
        const sx = FX[k] + lado * h * 0.1;
        const viz = k + lado;
        const unido = lado < 0 ? q > 0 : q < n - 1;
        if (unido) {
          const hx = (FX[k] + FX[viz]) / 2;
          const hy = Math.max(FY[k] - FH[k] * 0.42, FY[viz] - FH[viz] * 0.42) + 3 * escala;
          braco(ctx, sx, sy, hx, hy, h);
          continue;
        }
        const gesto = Math.floor(ruido(id * 7.7 + lado) * 3);
        const fase = t * (1 + ruido(id * 1.9)) + id;
        const ang =
          gesto === 0
            ? -Math.PI / 2 + lado * (0.5 + 0.35 * Math.sin(fase * 2))
            : gesto === 1
              ? Math.PI / 2 - lado * (0.25 + 0.12 * Math.sin(fase))
              : (lado > 0 ? 0 : Math.PI) - lado * (0.3 + 0.2 * Math.sin(fase * 0.8));
        const L = h * 0.34;
        braco(ctx, sx, sy, sx + Math.cos(ang) * L, sy + Math.sin(ang) * L, h);
      }
    }
  }
}

function roda(ctx: Ctx, m: Paleta, t: number, cx: number, cy: number, n: number, sem: number): void {
  const giro = t * 0.09 * (sem % 2 ? 1 : -1);
  tinta(ctx, m[sem % 4], 0.08);
  ctx.beginPath();
  ctx.ellipse(cx, cy + 6, 66, 40, 0, 0, TAU);
  ctx.fill();
  // Mãos dadas: anel ligando os ombros.
  ctx.globalAlpha = 0.32;
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.ellipse(cx, cy + 4, 50, 22, 0, 0, TAU);
  ctx.stroke();
  for (let passe = 0; passe < 2; passe++) {
    for (let j = 0; j < n; j++) {
      const a = (j / n) * TAU + giro;
      const frente = Math.sin(a) > 0;
      if (frente !== (passe === 1)) continue;
      const pulo = 2 * (1 - Math.cos(t * (1.6 + 0.4 * j) + j));
      const s = 5 + 0.8 * Math.sin(a);
      tinta(ctx, m[(j + sem) % 4], 0.8);
      busto(
        ctx,
        cx + Math.cos(a) * 50,
        cy + Math.sin(a) * 22 - 3.4 * s - pulo,
        s,
        j === sem % n ? suavizar(0.5 + Math.sin(t * 0.7)) : 0,
      );
    }
  }
}

const GRUPOS_TOPO = [3, 4, 2, 3];
const GRUPOS_BASE = [4, 3, 5, 2];

const diversidadeSocial: DesenharCena = (ctx, { largura, altura, t, cores }) => {
  const m = cores.manchas;
  iniciar(ctx, largura, altura);
  coletivos(ctx, m, t, 168, 60, 940, GRUPOS_TOPO, 0.8, 0);
  coletivos(ctx, m, t, 580, 50, 950, GRUPOS_BASE, 1.02, 21);
  roda(ctx, m, t, 92, 300, 5, 1);
  roda(ctx, m, t, 908, 300, 5, 2);
  ctx.restore();
};

export const cenas: Record<string, DesenharCena> = {
  'redes-sociais': redesSociais,
  'fluxos-urbanos': fluxosUrbanos,
  migracoes,
  assembleia,
  'diversidade-social': diversidadeSocial,
};
