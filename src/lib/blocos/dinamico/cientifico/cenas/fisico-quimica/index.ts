import type { DesenharCena } from '../../contrato';
import { frac, limitar, suaveEntre } from '../comum';

/*
 * Fundos de físico-química. Desenho vetorial estilizado (não é simulação
 * quantitativa). Tudo é função pura de t: nada de estado entre quadros.
 * A área de título (centro) recebe alfa reduzido por `foco`.
 */

type Ctx = CanvasRenderingContext2D;

const TAU = Math.PI * 2;
const NIVEIS = 5;

/** Pseudoaleatório determinístico em [0, 1). */
function sorteio(a: number, b = 0): number {
  return frac(Math.sin(a * 12.9898 + b * 78.233 + 1.7) * 43758.5453);
}

/** 1 nas bordas, ~0,2 na região central reservada para títulos. */
function foco(x: number, y: number, L: number, A: number): number {
  const dx = (x / L - 0.5) / 0.34;
  const dy = (y / A - 0.5) / 0.24;
  return 0.2 + 0.8 * suaveEntre(0.6, 1.2, Math.sqrt(dx * dx + dy * dy));
}

function nivel(f: number): number {
  return limitar(Math.round(((f - 0.2) / 0.8) * (NIVEIS - 1)), 0, NIVEIS - 1);
}

function fatorNivel(n: number): number {
  return 0.2 + (0.8 * n) / (NIVEIS - 1);
}

/**
 * Traça uma polilinha longa com alfa que diminui perto do centro.
 * Agrupa os segmentos em poucos níveis de alfa (um stroke por nível).
 */
function tracarPorFoco(
  ctx: Ctx,
  pts: Float64Array,
  niv: Uint8Array,
  n: number,
  alfa: number,
  L: number,
  A: number,
): void {
  if (n < 2 || alfa <= 0.002) return;
  for (let i = 0; i < n - 1; i++) {
    niv[i] = nivel(foco((pts[2 * i] + pts[2 * i + 2]) / 2, (pts[2 * i + 1] + pts[2 * i + 3]) / 2, L, A));
  }
  for (let lv = 0; lv < NIVEIS; lv++) {
    let aberto = false;
    let algum = false;
    ctx.beginPath();
    for (let i = 0; i < n - 1; i++) {
      if (niv[i] !== lv) {
        aberto = false;
        continue;
      }
      if (!aberto) {
        ctx.moveTo(pts[2 * i], pts[2 * i + 1]);
        aberto = true;
      }
      ctx.lineTo(pts[2 * i + 2], pts[2 * i + 3]);
      algum = true;
    }
    if (algum) {
      ctx.globalAlpha = alfa * fatorNivel(lv);
      ctx.stroke();
    }
  }
}

/** Esfera estilizada: disco de oclusão, preenchimento leve, contorno nítido e reflexo em arco. */
function bola(
  ctx: Ctx,
  x: number,
  y: number,
  r: number,
  cor: string,
  fundo: string,
  alfaPreench: number,
  alfaContorno: number,
  s: number,
): void {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, TAU);
  ctx.globalAlpha = 1;
  ctx.fillStyle = fundo;
  ctx.fill();
  ctx.globalAlpha = alfaPreench;
  ctx.fillStyle = cor;
  ctx.fill();
  ctx.globalAlpha = alfaContorno;
  ctx.strokeStyle = cor;
  ctx.lineWidth = 1.6 * s;
  ctx.stroke();
  if (r > 5 * s) {
    ctx.beginPath();
    ctx.arc(x - r * 0.12, y - r * 0.12, r * 0.58, Math.PI * 1.08, Math.PI * 1.42);
    ctx.globalAlpha = alfaContorno * 0.75;
    ctx.lineWidth = 1.3 * s;
    ctx.stroke();
  }
}

/* ------------------------------------------------------------------ */
/* Moléculas                                                           */
/* ------------------------------------------------------------------ */

/** Elementos: 0 carbono, 1 hidrogênio, 2 oxigênio, 3 nitrogênio (= índice em cores.manchas). */
type Atomo = readonly [x: number, y: number, z: number, elemento: number];
type Ligacao = readonly [a: number, b: number, ordem: number];
interface Molecula {
  readonly atomos: readonly Atomo[];
  readonly ligacoes: readonly Ligacao[];
}

const RAIO_ELEMENTO: readonly number[] = [0.42, 0.25, 0.4, 0.4];

const BENZENO: Molecula = {
  atomos: [
    [1, 0, 0, 0],
    [0.5, 0.866, 0, 0],
    [-0.5, 0.866, 0, 0],
    [-1, 0, 0, 0],
    [-0.5, -0.866, 0, 0],
    [0.5, -0.866, 0, 0],
    [1.75, 0, 0, 1],
    [0.875, 1.516, 0, 1],
    [-0.875, 1.516, 0, 1],
    [-1.75, 0, 0, 1],
    [-0.875, -1.516, 0, 1],
    [0.875, -1.516, 0, 1],
  ],
  ligacoes: [
    [0, 1, 2],
    [1, 2, 1],
    [2, 3, 2],
    [3, 4, 1],
    [4, 5, 2],
    [5, 0, 1],
    [0, 6, 1],
    [1, 7, 1],
    [2, 8, 1],
    [3, 9, 1],
    [4, 10, 1],
    [5, 11, 1],
  ],
};

const AGUA: Molecula = {
  atomos: [
    [0, -0.18, 0, 2],
    [-0.8, 0.42, 0, 1],
    [0.8, 0.42, 0, 1],
  ],
  ligacoes: [
    [0, 1, 1],
    [0, 2, 1],
  ],
};

const METANO: Molecula = {
  atomos: [
    [0, 0, 0, 0],
    [0.62, 0.62, 0.62, 1],
    [0.62, -0.62, -0.62, 1],
    [-0.62, 0.62, -0.62, 1],
    [-0.62, -0.62, 0.62, 1],
  ],
  ligacoes: [
    [0, 1, 1],
    [0, 2, 1],
    [0, 3, 1],
    [0, 4, 1],
  ],
};

const CO2: Molecula = {
  atomos: [
    [0, 0, 0, 0],
    [-1.15, 0, 0, 2],
    [1.15, 0, 0, 2],
  ],
  ligacoes: [
    [0, 1, 2],
    [0, 2, 2],
  ],
};

const AMONIA: Molecula = {
  atomos: [
    [0, -0.32, 0, 3],
    [0.95, 0.18, 0, 1],
    [-0.475, 0.18, 0.823, 1],
    [-0.475, 0.18, -0.823, 1],
  ],
  ligacoes: [
    [0, 1, 1],
    [0, 2, 1],
    [0, 3, 1],
  ],
};

/** Esqueleto C–C–O–H (etanol simplificado). */
const ETANOL: Molecula = {
  atomos: [
    [-1.25, 0.3, 0, 0],
    [-0.15, -0.3, 0, 0],
    [0.95, 0.3, 0, 2],
    [1.7, -0.2, 0, 1],
  ],
  ligacoes: [
    [0, 1, 1],
    [1, 2, 1],
    [2, 3, 1],
  ],
};

const MOLECULAS: readonly Molecula[] = [BENZENO, AGUA, METANO, CO2, AMONIA, ETANOL];

/** [x, y (frações), escala, molécula, giro em y (rad/s), oscilação em x, fase]. */
type Posicao = readonly [number, number, number, number, number, number, number];
const POSICOES_MOLECULAS: readonly Posicao[] = [
  [0.1, 0.2, 34, 0, 0.45, 0.3, 0.0],
  [0.31, 0.13, 40, 1, -0.6, 0.4, 1.3],
  [0.53, 0.11, 36, 2, 0.5, 0.35, 2.1],
  [0.75, 0.15, 40, 3, -0.42, 0.5, 3.4],
  [0.91, 0.32, 40, 4, 0.55, 0.3, 4.2],
  [0.08, 0.6, 38, 5, -0.5, 0.25, 5.0],
  [0.2, 0.86, 38, 2, -0.45, 0.4, 0.7],
  [0.45, 0.89, 36, 3, 0.55, 0.3, 2.6],
  [0.71, 0.85, 32, 0, -0.35, 0.25, 1.9],
  [0.92, 0.72, 42, 1, 0.5, 0.45, 3.9],
];

const moleculas: DesenharCena = (ctx, { largura: L, altura: A, t, cores }) => {
  const s = Math.min(L / 1000, A / 600);
  const cor = cores.manchas;
  const px = new Float64Array(12);
  const py = new Float64Array(12);
  const pz = new Float64Array(12);
  const pr = new Float64Array(12);
  const ordem = new Uint8Array(12);

  ctx.save();
  ctx.lineCap = 'butt';
  for (const [fx, fy, esc0, idx, wy, wx, fase] of POSICOES_MOLECULAS) {
    const mol = MOLECULAS[idx];
    const esc = esc0 * s;
    const cx = fx * L + 9 * s * Math.sin(t * 0.37 + fase * 1.7);
    const cy = fy * A + 7 * s * Math.cos(t * 0.29 + fase * 2.3);
    const fo = foco(cx, cy, L, A);

    const gz = fase * 0.7;
    const ay = fase + t * wy;
    const bx = 0.35 + 0.5 * Math.sin(t * wx + fase);
    const cZ = Math.cos(gz);
    const sZ = Math.sin(gz);
    const cY = Math.cos(ay);
    const sY = Math.sin(ay);
    const cX = Math.cos(bx);
    const sX = Math.sin(bx);

    const n = mol.atomos.length;
    for (let i = 0; i < n; i++) {
      const [x0, y0, z0] = mol.atomos[i];
      const x1 = x0 * cZ - y0 * sZ;
      const y1 = x0 * sZ + y0 * cZ;
      const x2 = x1 * cY + z0 * sY;
      const z2 = -x1 * sY + z0 * cY;
      const y3 = y1 * cX - z2 * sX;
      const z3 = y1 * sX + z2 * cX;
      const p = 1 + 0.12 * z3;
      px[i] = cx + x2 * esc * p;
      py[i] = cy + y3 * esc * p;
      pz[i] = z3;
      pr[i] = p;
      ordem[i] = i;
    }
    // Ordena por profundidade (inserção; no máximo 12 átomos).
    for (let i = 1; i < n; i++) {
      const v = ordem[i];
      let j = i - 1;
      while (j >= 0 && pz[ordem[j]] > pz[v]) {
        ordem[j + 1] = ordem[j];
        j--;
      }
      ordem[j + 1] = v;
    }

    // Ligações bicolores (metade com a cor de cada átomo).
    ctx.globalAlpha = 0.7 * fo;
    for (const [a, b, ord] of mol.ligacoes) {
      const xa = px[a];
      const ya = py[a];
      const xb = px[b];
      const yb = py[b];
      const dx = xb - xa;
      const dy = yb - ya;
      const len = Math.hypot(dx, dy) || 1;
      const nx = -dy / len;
      const ny = dx / len;
      const mx = (xa + xb) / 2;
      const my = (ya + yb) / 2;
      const pm = (pr[a] + pr[b]) / 2;
      ctx.lineWidth = (ord === 2 ? 2 : 3.2) * s * pm;
      for (let q = 0; q < ord; q++) {
        const o = ord === 1 ? 0 : (q === 0 ? -2.8 : 2.8) * s * pm;
        const ox = nx * o;
        const oy = ny * o;
        ctx.strokeStyle = cor[mol.atomos[a][3]];
        ctx.beginPath();
        ctx.moveTo(xa + ox, ya + oy);
        ctx.lineTo(mx + ox, my + oy);
        ctx.stroke();
        ctx.strokeStyle = cor[mol.atomos[b][3]];
        ctx.beginPath();
        ctx.moveTo(mx + ox, my + oy);
        ctx.lineTo(xb + ox, yb + oy);
        ctx.stroke();
      }
    }

    for (let q = 0; q < n; q++) {
      const i = ordem[q];
      const el = mol.atomos[i][3];
      const r = RAIO_ELEMENTO[el] * esc * pr[i];
      const sombra = 0.65 + 0.35 * limitar(pz[i] / 1.5, -1, 1);
      bola(ctx, px[i], py[i], r, cor[el], cores.fundo, (0.16 + 0.22 * sombra) * fo, (0.5 + 0.45 * sombra) * fo, s);
    }
  }
  ctx.restore();
};

/* ------------------------------------------------------------------ */
/* Cristal                                                             */
/* ------------------------------------------------------------------ */

const cristal: DesenharCena = (ctx, { largura: L, altura: A, t, cores }) => {
  const s = Math.min(L / 1000, A / 600);
  const cor = cores.manchas;
  const NI = 13;
  const NJ = 9;
  const IC = 6;
  const JC = 4;
  const esp = 112 * s;
  const th = -0.12;
  const a1x = esp * Math.cos(th);
  const a1y = esp * Math.sin(th);
  const a2x = -esp * 0.9 * Math.sin(th);
  const a2y = esp * 0.9 * Math.cos(th);
  const det = a1x * a2y - a2x * a1y;
  const coordI = (tx: number, ty: number): number => ((tx - L / 2) * a2y - a2x * (ty - A / 2)) / det + IC;
  const coordJ = (tx: number, ty: number): number => (a1x * (ty - A / 2) - (tx - L / 2) * a1y) / det + JC;

  const gx = new Float64Array(NI * NJ);
  const gy = new Float64Array(NI * NJ);
  const vis = new Uint8Array(NI * NJ);
  const margem = 40 * s;

  for (let j = 0; j < NJ; j++) {
    for (let i = 0; i < NI; i++) {
      const k = j * NI + i;
      const di = i - IC;
      const dj = j - JC;
      const bx = L / 2 + di * a1x + dj * a2x;
      const by = A / 2 + di * a1y + dj * a2y;
      // Onda de fônon atravessando a rede + agitação térmica individual.
      const ph = 0.62 * di + 0.41 * dj - 1.3 * t;
      const h1 = TAU * sorteio(k, 1);
      const h2 = TAU * sorteio(k, 2);
      const x = bx + s * (3.2 * Math.sin(ph) + 1.3 * Math.sin(2.1 * t + h1));
      const y = by + s * (2.4 * Math.cos(0.8 * ph + 0.7 * dj) + 1.3 * Math.cos(1.7 * t + h2));
      gx[k] = x;
      gy[k] = y;
      vis[k] = x > -margem && x < L + margem && y > -margem && y < A + margem ? 1 : 0;
    }
  }

  // Vacância: um sítio vazio na borda direita.
  const iv = limitar(Math.round(coordI(L * 0.93, A * 0.48)), 0, NI - 1);
  const jv = limitar(Math.round(coordJ(L * 0.93, A * 0.48)), 0, NJ - 1);
  const kv = jv * NI + iv;

  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  // Ligações agrupadas por nível de foco.
  ctx.strokeStyle = cor[3];
  ctx.lineWidth = 1.5 * s;
  for (let lv = 0; lv < NIVEIS; lv++) {
    let algum = false;
    ctx.beginPath();
    for (let j = 0; j < NJ; j++) {
      for (let i = 0; i < NI; i++) {
        const k = j * NI + i;
        if (k === kv) continue;
        if (i < NI - 1 && k + 1 !== kv && (vis[k] || vis[k + 1])) {
          if (nivel(foco((gx[k] + gx[k + 1]) / 2, (gy[k] + gy[k + 1]) / 2, L, A)) === lv) {
            ctx.moveTo(gx[k], gy[k]);
            ctx.lineTo(gx[k + 1], gy[k + 1]);
            algum = true;
          }
        }
        if (j < NJ - 1 && k + NI !== kv && (vis[k] || vis[k + NI])) {
          if (nivel(foco((gx[k] + gx[k + NI]) / 2, (gy[k] + gy[k + NI]) / 2, L, A)) === lv) {
            ctx.moveTo(gx[k], gy[k]);
            ctx.lineTo(gx[k + NI], gy[k + NI]);
            algum = true;
          }
        }
      }
    }
    if (algum) {
      ctx.globalAlpha = 0.42 * fatorNivel(lv);
      ctx.stroke();
    }
  }

  // Células unitárias destacadas (contorno tracejado em marcha lenta).
  ctx.setLineDash([6 * s, 5 * s]);
  ctx.lineDashOffset = -t * 10 * s;
  ctx.strokeStyle = cor[2];
  ctx.fillStyle = cor[2];
  ctx.lineWidth = 1.6 * s;
  for (let q = 0; q < 2; q++) {
    const tx = q === 0 ? L * 0.14 : L * 0.86;
    const ty = q === 0 ? A * 0.17 : A * 0.82;
    const ci = limitar(Math.floor(coordI(tx, ty)), 0, NI - 2);
    const cj = limitar(Math.floor(coordJ(tx, ty)), 0, NJ - 2);
    const k = cj * NI + ci;
    ctx.beginPath();
    ctx.moveTo(gx[k], gy[k]);
    ctx.lineTo(gx[k + 1], gy[k + 1]);
    ctx.lineTo(gx[k + NI + 1], gy[k + NI + 1]);
    ctx.lineTo(gx[k + NI], gy[k + NI]);
    ctx.closePath();
    ctx.globalAlpha = 0.07;
    ctx.fill();
    ctx.globalAlpha = 0.75;
    ctx.stroke();
  }

  // Marca da vacância.
  if (vis[kv]) {
    ctx.setLineDash([3 * s, 4 * s]);
    ctx.lineDashOffset = 0;
    ctx.strokeStyle = cor[0];
    ctx.globalAlpha = 0.55 * foco(gx[kv], gy[kv], L, A);
    ctx.beginPath();
    ctx.arc(gx[kv], gy[kv], 11 * s, 0, TAU);
    ctx.stroke();
  }
  ctx.setLineDash([]);

  // Íons: grandes (ânions) e pequenos (cátions) alternados.
  for (let j = 0; j < NJ; j++) {
    for (let i = 0; i < NI; i++) {
      const k = j * NI + i;
      if (!vis[k] || k === kv) continue;
      const fo = foco(gx[k], gy[k], L, A);
      const grande = (i + j) % 2 === 0;
      bola(ctx, gx[k], gy[k], (grande ? 11 : 6.5) * s, grande ? cor[0] : cor[1], cores.fundo, 0.3 * fo, 0.88 * fo, s);
    }
  }

  // Átomo intersticial saltando entre interstícios vizinhos.
  const ib = limitar(Math.floor(coordI(L * 0.12, A * 0.84)), 0, NI - 4);
  const jb = limitar(Math.floor(coordJ(L * 0.12, A * 0.84)), 0, NJ - 2);
  const SALTOS = [0, 1, 2, 1];
  const u = t / 4;
  const passo = ((Math.floor(u) % 4) + 4) % 4;
  const ka = jb * NI + ib + SALTOS[passo];
  const kb = jb * NI + ib + SALTOS[(passo + 1) % 4];
  const e = suaveEntre(0.6, 1, frac(u));
  const xa = (gx[ka] + gx[ka + 1] + gx[ka + NI] + gx[ka + NI + 1]) / 4;
  const ya = (gy[ka] + gy[ka + 1] + gy[ka + NI] + gy[ka + NI + 1]) / 4;
  const xb = (gx[kb] + gx[kb + 1] + gx[kb + NI] + gx[kb + NI + 1]) / 4;
  const yb = (gy[kb] + gy[kb + 1] + gy[kb + NI] + gy[kb + NI + 1]) / 4;
  const xi = xa + (xb - xa) * e;
  const yi = ya + (yb - ya) * e - Math.sin(Math.PI * e) * 9 * s;
  const foi = foco(xi, yi, L, A);
  bola(ctx, xi, yi, 5.5 * s, cor[2], cores.fundo, 0.45 * foi, 0.95 * foi, s);

  ctx.restore();
};

/* ------------------------------------------------------------------ */
/* Magnetismo                                                          */
/* ------------------------------------------------------------------ */

const CONSTANTES_LINHA: readonly number[] = [60, 92, 130, 178, 240];

function caminhoRetanguloArredondado(ctx: Ctx, x: number, y: number, w: number, h: number, r: number): void {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.arcTo(x + w, y, x + w, y + r, r);
  ctx.lineTo(x + w, y + h - r);
  ctx.arcTo(x + w, y + h, x + w - r, y + h, r);
  ctx.lineTo(x + r, y + h);
  ctx.arcTo(x, y + h, x, y + h - r, r);
  ctx.lineTo(x, y + r);
  ctx.arcTo(x, y, x + r, y, r);
  ctx.closePath();
}

const magnetismo: DesenharCena = (ctx, { largura: L, altura: A, t, cores }) => {
  const s = Math.min(L / 1000, A / 600);
  const cor = cores.manchas;
  const meia = 44 * s;
  const larg = 13 * s;
  const NP = 61;
  const pts = new Float64Array(2 * NP);
  const niv = new Uint8Array(NP);

  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  // Dois ímãs antiparalelos nas laterais, oscilando levemente.
  for (let q = 0; q < 2; q++) {
    const mx = q === 0 ? L * 0.1 : L * 0.9;
    const my = A * 0.5;
    const phi = q === 0 ? 0.14 * Math.sin(0.42 * t) : Math.PI + 0.14 * Math.sin(0.42 * t + 2.1);
    const cf = Math.cos(phi);
    const sf = Math.sin(phi);

    for (let ci = 0; ci < CONSTANTES_LINHA.length; ci++) {
      const C = CONSTANTES_LINHA[ci] * s * (1 + 0.035 * Math.sin(0.6 * t + ci * 1.3 + q));
      const alfa = 0.6 - 0.08 * ci;
      for (let lado = -1; lado <= 1; lado += 2) {
        // Linha de dipolo: r = C·sen²θ, θ medido a partir do polo norte.
        for (let p = 0; p < NP; p++) {
          const th = 0.04 + ((Math.PI - 0.08) * p) / (NP - 1);
          const sn = Math.sin(th);
          const r = C * sn * sn;
          const lx = lado * r * sn;
          const ly = -r * Math.cos(th);
          pts[2 * p] = mx + lx * cf - ly * sf;
          pts[2 * p + 1] = my + lx * sf + ly * cf;
        }
        ctx.strokeStyle = cor[q === 0 ? 2 : 3];
        ctx.lineWidth = 1.5 * s;
        tracarPorFoco(ctx, pts, niv, NP, alfa, L, A);

        // Seta no meio da linha (sentido N → S).
        const ax = mx + lado * C * cf;
        const ay = my + lado * C * sf;
        const dx = -sf;
        const dy = cf;
        const tam = 6 * s;
        ctx.globalAlpha = alfa * foco(ax, ay, L, A);
        ctx.beginPath();
        ctx.moveTo(ax - dx * tam + dy * tam * 0.8, ay - dy * tam - dx * tam * 0.8);
        ctx.lineTo(ax, ay);
        ctx.lineTo(ax - dx * tam - dy * tam * 0.8, ay - dy * tam + dx * tam * 0.8);
        ctx.stroke();

        // Traçador: cometa curto percorrendo a linha.
        const periodo = 5 + ci * 1.6;
        const uu = frac(t / periodo + sorteio(q * 20 + ci * 2 + (lado + 1) / 2, 3));
        const fade = Math.sin(Math.PI * uu);
        const th0 = 0.25 + uu * (Math.PI - 0.5);
        ctx.strokeStyle = cor[q === 0 ? 0 : 1];
        ctx.fillStyle = cor[q === 0 ? 0 : 1];
        ctx.lineWidth = 2.6 * s;
        let ux = 0;
        let uy = 0;
        for (let k = 0; k <= 6; k++) {
          const th = th0 - k * 0.045;
          const sn = Math.sin(th);
          const r = C * sn * sn;
          const lx = lado * r * sn;
          const ly = -r * Math.cos(th);
          const wx = mx + lx * cf - ly * sf;
          const wy = my + lx * sf + ly * cf;
          if (k === 0) {
            const fo = foco(wx, wy, L, A);
            ctx.globalAlpha = 0.9 * fade * fo;
            ctx.beginPath();
            ctx.arc(wx, wy, 2.8 * s, 0, TAU);
            ctx.fill();
          } else {
            ctx.globalAlpha = 0.75 * (1 - k / 7) * fade * foco(wx, wy, L, A);
            ctx.beginPath();
            ctx.moveTo(ux, uy);
            ctx.lineTo(wx, wy);
            ctx.stroke();
          }
          ux = wx;
          uy = wy;
        }
      }
    }
  }

  // Bússolas nas faixas superior e inferior, alinhadas ao campo somado.
  const fontes = [
    L * 0.1,
    A * 0.5,
    0.14 * Math.sin(0.42 * t),
    L * 0.9,
    A * 0.5,
    Math.PI + 0.14 * Math.sin(0.42 * t + 2.1),
  ];
  for (let b = 0; b < 14; b++) {
    const linha = b < 7 ? 0 : 1;
    const k = b % 7;
    const x = (0.22 + k * 0.093) * L;
    const y = (linha === 0 ? 0.1 : 0.9) * A + (k % 2 === 0 ? 0 : linha === 0 ? 14 : -14) * s;
    let bxs = 0;
    let bys = 0;
    for (let q = 0; q < 2; q++) {
      const rx = x - fontes[3 * q];
      const ry = y - fontes[3 * q + 1];
      const nxm = Math.sin(fontes[3 * q + 2]);
      const nym = -Math.cos(fontes[3 * q + 2]);
      const r = Math.hypot(rx, ry) || 1;
      const ex = rx / r;
      const ey = ry / r;
      const dot = nxm * ex + nym * ey;
      const r3 = r * r * r;
      bxs += (3 * dot * ex - nxm) / r3;
      bys += (3 * dot * ey - nym) / r3;
    }
    const psi = Math.atan2(bys, bxs) + 0.06 * Math.sin(1.1 * t + b * 1.7);
    const fo = foco(x, y, L, A);
    ctx.save();
    ctx.translate(x, y);
    ctx.beginPath();
    ctx.arc(0, 0, 15 * s, 0, TAU);
    ctx.strokeStyle = cor[3];
    ctx.lineWidth = 1.2 * s;
    ctx.globalAlpha = 0.35 * fo;
    ctx.stroke();
    ctx.rotate(psi);
    ctx.beginPath();
    ctx.moveTo(11 * s, 0);
    ctx.lineTo(0, 3.2 * s);
    ctx.lineTo(0, -3.2 * s);
    ctx.closePath();
    ctx.fillStyle = cor[0];
    ctx.globalAlpha = 0.85 * fo;
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(-11 * s, 0);
    ctx.lineTo(0, 3.2 * s);
    ctx.lineTo(0, -3.2 * s);
    ctx.closePath();
    ctx.strokeStyle = cor[1];
    ctx.lineWidth = 1.3 * s;
    ctx.globalAlpha = 0.75 * fo;
    ctx.stroke();
    ctx.restore();
  }

  // Corpos dos ímãs por cima das linhas.
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `700 ${Math.max(8, Math.round(13 * s))}px sans-serif`;
  for (let q = 0; q < 2; q++) {
    const mx = fontes[3 * q];
    const my = fontes[3 * q + 1];
    const phi = fontes[3 * q + 2];
    ctx.save();
    ctx.translate(mx, my);
    ctx.rotate(phi);
    caminhoRetanguloArredondado(ctx, -larg, -meia, 2 * larg, 2 * meia, 4 * s);
    ctx.globalAlpha = 1;
    ctx.fillStyle = cores.fundo;
    ctx.fill();
    for (let h = 0; h < 2; h++) {
      const c = cor[h];
      caminhoRetanguloArredondado(ctx, -larg, h === 0 ? -meia : 0, 2 * larg, meia, 4 * s);
      ctx.fillStyle = c;
      ctx.globalAlpha = 0.55;
      ctx.fill();
      ctx.strokeStyle = c;
      ctx.lineWidth = 2 * s;
      ctx.globalAlpha = 0.95;
      ctx.stroke();
      ctx.save();
      ctx.translate(0, h === 0 ? -meia / 2 : meia / 2);
      ctx.rotate(-phi);
      ctx.fillStyle = cores.fundo;
      ctx.globalAlpha = 0.95;
      ctx.fillText(h === 0 ? 'N' : 'S', 0, 0);
      ctx.restore();
    }
    ctx.restore();
  }

  ctx.restore();
};

/* ------------------------------------------------------------------ */
/* Interferência                                                       */
/* ------------------------------------------------------------------ */

const interferencia: DesenharCena = (ctx, { largura: L, altura: A, t, cores }) => {
  const s = Math.min(L / 1000, A / 600);
  const cor = cores.manchas;
  const xb = 70 * s;
  const yc = A / 2;
  const lam = 42 * s;
  const T = 2.6;
  const d = (210 + 20 * Math.sin(t * 0.23)) * s;
  const c = d / 2;
  const y1 = yc - c;
  const y2 = yc + c;
  const fase = frac(t / T);
  const rMax = Math.hypot(L - xb, A);
  const NA = 73;
  const NH = 48;
  const pts = new Float64Array(2 * NA);
  const niv = new Uint8Array(NA);

  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  // Frentes de onda (cristas) saindo das duas fendas.
  ctx.lineWidth = 1.3 * s;
  for (let q = 0; q < 2; q++) {
    const sy = q === 0 ? y1 : y2;
    ctx.strokeStyle = cor[q];
    for (let k = 0; ; k++) {
      const r = (k + fase) * lam;
      if (r > rMax) break;
      const alfa = 0.48 * suaveEntre(0, lam * 1.2, r) * Math.pow(1 - r / rMax, 0.7);
      for (let i = 0; i < NA; i++) {
        const ang = -Math.PI / 2 + (Math.PI * i) / (NA - 1);
        pts[2 * i] = xb + r * Math.cos(ang);
        pts[2 * i + 1] = sy + r * Math.sin(ang);
      }
      tracarPorFoco(ctx, pts, niv, NA, alfa, L, A);
    }
  }

  // Hipérboles: diferença de caminho Δ constante (ventres sólidos, nós tracejados).
  const hiperbole = (delta: number, alfa: number): void => {
    const a = delta / 2;
    const b2 = c * c - a * a;
    if (b2 <= 0) return;
    const b = Math.sqrt(b2);
    const surgir = suaveEntre(0, 0.35, b / c);
    const uMax = Math.asinh((L - xb) / b);
    for (let i = 0; i < NH; i++) {
      const u = (uMax * i) / (NH - 1);
      pts[2 * i] = xb + b * Math.sinh(u);
      pts[2 * i + 1] = yc + a * Math.cosh(u);
    }
    tracarPorFoco(ctx, pts, niv, NH, alfa * surgir, L, A);
  };
  const M = Math.floor(d / lam);
  ctx.strokeStyle = cor[2];
  ctx.lineWidth = 1.1 * s;
  for (let m = -M; m <= M; m++) hiperbole(m * lam, 0.3);
  ctx.strokeStyle = cor[3];
  ctx.setLineDash([3 * s, 6 * s]);
  for (let m = -M - 1; m <= M; m++) hiperbole((m + 0.5) * lam, 0.18);
  ctx.setLineDash([]);

  // Ondas planas chegando à barreira.
  ctx.strokeStyle = cor[2];
  ctx.lineWidth = 1.3 * s;
  for (let k = 0; k < 3; k++) {
    const x = xb - lam * (k + 1 - fase);
    if (x < -2 || x > xb) continue;
    ctx.globalAlpha = 0.45 * suaveEntre(0, lam * 0.6, xb - x) * suaveEntre(-2, lam * 0.4, x);
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, A);
    ctx.stroke();
  }

  // Barreira com fenda dupla.
  const gap = 8 * s;
  ctx.strokeStyle = cor[3];
  ctx.lineWidth = 6 * s;
  ctx.lineCap = 'butt';
  ctx.globalAlpha = 0.8;
  ctx.beginPath();
  ctx.moveTo(xb, 0);
  ctx.lineTo(xb, y1 - gap);
  ctx.moveTo(xb, y1 + gap);
  ctx.lineTo(xb, y2 - gap);
  ctx.moveTo(xb, y2 + gap);
  ctx.lineTo(xb, A);
  ctx.stroke();
  ctx.lineCap = 'round';

  // Fontes pulsando suavemente.
  for (let q = 0; q < 2; q++) {
    const sy = q === 0 ? y1 : y2;
    ctx.fillStyle = cor[q];
    ctx.strokeStyle = cor[q];
    ctx.globalAlpha = 0.9;
    ctx.beginPath();
    ctx.arc(xb, sy, 3.5 * s, 0, TAU);
    ctx.fill();
    ctx.globalAlpha = 0.35;
    ctx.lineWidth = 1.2 * s;
    ctx.beginPath();
    ctx.arc(xb, sy, (8 + 2.5 * Math.sin(TAU * fase)) * s, 0, TAU);
    ctx.stroke();
  }

  // Anteparo com o perfil de intensidade (franjas).
  const xs = L - 30 * s;
  const NY = 121;
  const dxs = xs - xb;
  ctx.beginPath();
  ctx.moveTo(xs, 0);
  for (let i = 0; i < NY; i++) {
    const y = (A * i) / (NY - 1);
    const delta = Math.hypot(dxs, y - y1) - Math.hypot(dxs, y - y2);
    const cs = Math.cos((Math.PI * delta) / lam);
    const env = 0.35 + 0.65 * Math.exp(-(((y - yc) / (0.42 * A)) ** 2));
    ctx.lineTo(xs - 42 * s * cs * cs * env, y);
  }
  ctx.lineTo(xs, A);
  ctx.closePath();
  ctx.fillStyle = cor[1];
  ctx.globalAlpha = 0.12;
  ctx.fill();
  ctx.strokeStyle = cor[1];
  ctx.lineWidth = 1.4 * s;
  ctx.globalAlpha = 0.7;
  ctx.stroke();
  ctx.strokeStyle = cor[3];
  ctx.lineWidth = 2 * s;
  ctx.globalAlpha = 0.55;
  ctx.beginPath();
  ctx.moveTo(xs, 0);
  ctx.lineTo(xs, A);
  ctx.stroke();

  ctx.restore();
};

/* ------------------------------------------------------------------ */
/* Difusão                                                             */
/* ------------------------------------------------------------------ */

const AMP_TRACADAS: readonly number[] = [40, 22, 11, 5];
const FREQ_TRACADAS: readonly number[] = [0.21, 0.53, 1.19, 2.6];
const AMP_SOLVENTE: readonly number[] = [12, 6, 3];
const FREQ_SOLVENTE: readonly number[] = [0.8, 1.9, 3.4];

/** Posição (x, y) de uma partícula em trajetória de soma de senoides; escreve em saida[o], saida[o+1]. */
function trajeto(
  semente: number,
  hx: number,
  hy: number,
  amp: readonly number[],
  freq: readonly number[],
  s: number,
  tt: number,
  saida: Float64Array,
  o: number,
): void {
  let x = hx;
  let y = hy;
  for (let k = 0; k < amp.length; k++) {
    const f = freq[k] * (0.8 + 0.4 * sorteio(semente, 10 + k));
    const g = freq[k] * (0.8 + 0.4 * sorteio(semente, 20 + k));
    x += amp[k] * s * Math.sin(f * tt + TAU * sorteio(semente, 30 + k));
    y += amp[k] * s * Math.cos(g * tt + TAU * sorteio(semente, 40 + k));
  }
  saida[o] = x;
  saida[o + 1] = y;
}

const difusao: DesenharCena = (ctx, { largura: L, altura: A, t, cores }) => {
  const s = Math.min(L / 1000, A / 600);
  const cor = cores.manchas;
  const NT = 16;
  const NS = 30;
  const AMOSTRAS = 28;
  const DT = 0.1;
  const pts = new Float64Array(2 * (AMOSTRAS + 1));

  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  // Fontes de soluto nos cantos com isolinhas de concentração se espalhando.
  for (let q = 0; q < 2; q++) {
    const fx = q === 0 ? 70 * s : L - 70 * s;
    const fy = q === 0 ? 80 * s : A - 80 * s;
    const sx = q === 0 ? 1 : -1;
    const c = cor[q === 0 ? 2 : 3];
    ctx.strokeStyle = c;
    ctx.fillStyle = c;
    ctx.lineWidth = 1.3 * s;
    ctx.setLineDash([2 * s, 6 * s]);
    for (let k = 0; k < 4; k++) {
      const u = frac(t / 14 + k / 4 + q * 0.125);
      const r = (26 + 230 * u) * s;
      const fo = foco(fx + sx * r * 0.707, fy + sx * r * 0.707, L, A);
      ctx.globalAlpha = 0.34 * Math.sin(Math.PI * u) * fo;
      ctx.lineDashOffset = -t * 4 * s;
      ctx.beginPath();
      ctx.arc(fx, fy, r, 0, TAU);
      ctx.stroke();
    }
    ctx.setLineDash([]);
    ctx.globalAlpha = 1;
    ctx.fillStyle = cores.fundo;
    ctx.beginPath();
    ctx.arc(fx, fy, 20 * s, 0, TAU);
    ctx.fill();
    ctx.fillStyle = c;
    ctx.globalAlpha = 0.2;
    ctx.fill();
    ctx.globalAlpha = 0.85;
    ctx.lineWidth = 1.6 * s;
    ctx.stroke();
    // Soluto compactado girando devagar dentro da gota.
    for (let k = 0; k < 5; k++) {
      const a = (TAU * k) / 5 + t * 0.35 * sx;
      ctx.globalAlpha = 0.8;
      ctx.beginPath();
      ctx.arc(fx + Math.cos(a) * 10 * s, fy + Math.sin(a) * 10 * s, 2.6 * s, 0, TAU);
      ctx.fill();
    }
  }

  // Moléculas de solvente: pontos pequenos com agitação rápida.
  ctx.fillStyle = cor[3];
  for (let i = 0; i < NS; i++) {
    const phi = (TAU * (i + 0.6 * sorteio(i, 50))) / NS + 0.15;
    const rx = (300 + 180 * sorteio(i, 51)) * s;
    const ry = (170 + 110 * sorteio(i, 52)) * s;
    trajeto(100 + i, L / 2 + rx * Math.cos(phi), A / 2 + ry * Math.sin(phi), AMP_SOLVENTE, FREQ_SOLVENTE, s, t, pts, 0);
    ctx.globalAlpha = 0.5 * foco(pts[0], pts[1], L, A);
    ctx.beginPath();
    ctx.arc(pts[0], pts[1], 2 * s, 0, TAU);
    ctx.fill();
  }

  // Partículas traçadas: trilha recente de movimento browniano aparente.
  for (let i = 0; i < NT; i++) {
    const phi = (TAU * (i + 0.5 * sorteio(i, 1))) / NT + 0.3;
    const rx = (400 + 80 * sorteio(i, 2)) * s;
    const ry = (215 + 60 * sorteio(i, 3)) * s;
    const hx = L / 2 + rx * Math.cos(phi);
    const hy = A / 2 + ry * Math.sin(phi);
    for (let j = 0; j <= AMOSTRAS; j++) {
      trajeto(i, hx, hy, AMP_TRACADAS, FREQ_TRACADAS, s, t - j * DT, pts, 2 * j);
    }
    const c = cor[i % 3];
    const fo = foco(pts[0], pts[1], L, A);
    ctx.strokeStyle = c;
    ctx.lineWidth = 1.5 * s;
    const PEDACO = 7;
    for (let p = 0; p * PEDACO < AMOSTRAS; p++) {
      const j0 = p * PEDACO;
      const j1 = Math.min(AMOSTRAS, j0 + PEDACO);
      ctx.globalAlpha = 0.55 * (1 - p / 4) * fo;
      ctx.beginPath();
      ctx.moveTo(pts[2 * j0], pts[2 * j0 + 1]);
      for (let j = j0 + 1; j <= j1; j++) ctx.lineTo(pts[2 * j], pts[2 * j + 1]);
      ctx.stroke();
    }
    bola(ctx, pts[0], pts[1], (4.5 + 1.5 * sorteio(i, 7)) * s, c, cores.fundo, 0.45 * fo, 0.95 * fo, s);
  }

  ctx.restore();
};

export const cenas: Record<string, DesenharCena> = {
  moleculas,
  cristal,
  magnetismo,
  interferencia,
  difusao,
};
