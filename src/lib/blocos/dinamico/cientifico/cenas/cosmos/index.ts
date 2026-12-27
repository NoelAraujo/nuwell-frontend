import { vooEstelar } from './voo';
import type { DesenharCena } from '../../contrato';
import { modulo, suaveEntre } from '../comum';

/*
 * Fundos animados do grupo "cosmos" (Canvas 2D, plano lógico 1000 × 600).
 *
 * Regras seguidas em todas as cenas:
 * - só cores.manchas e cores.fundo, com transparência via globalAlpha;
 * - determinístico (pseudoaleatório por hash inteiro, sem Math.random);
 * - região central (20–80% × 30–70%) atenuada para títulos;
 * - sem estado mutável no módulo; tabelas constantes são `as const`.
 */

type Quadro = Parameters<DesenharCena>[1];
type Ctx = CanvasRenderingContext2D;
type Manchas = Quadro['cores']['manchas'];

const L = 1000;
const A = 600;
const TAU = Math.PI * 2;

// ---------------------------------------------------------------------------
// Auxiliares

/** Hash inteiro → [0, 1). Determinístico. */
function acaso(n: number): number {
  let x = Math.imul((n | 0) ^ 0x2c1b3c6d, 0x297a2d39);
  x ^= x >>> 15;
  x = Math.imul(x, 0x85ebca6b);
  x ^= x >>> 13;
  x = Math.imul(x, 0xc2b2ae35);
  x ^= x >>> 16;
  return (x >>> 0) / 4294967296;
}

/** 1 fora da área de título; cai até `minimo` dentro de 20–80% × 30–70%. */
function pesoCentro(x: number, y: number, minimo: number): number {
  const ox = Math.max(200 - x, x - 800, 0);
  const oy = Math.max(180 - y, y - 420, 0);
  const d = Math.sqrt(ox * ox + oy * oy);
  return minimo + (1 - minimo) * suaveEntre(0, 90, d);
}

function preparar(ctx: Ctx, q: Quadro): void {
  ctx.save();
  ctx.scale(q.largura / L, q.altura / A);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
}

function disco(ctx: Ctx, x: number, y: number, r: number): void {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, TAU);
  ctx.fill();
}

/** Poucas estrelas fixas e discretas, com respiração lenta. */
function poeira(
  ctx: Ctx,
  m: Manchas,
  n: number,
  semente: number,
  t: number,
  alfa: number,
  yMin: number,
  yMax: number,
): void {
  for (let i = 0; i < n; i++) {
    const b = semente + i * 5;
    const x = acaso(b) * L;
    const y = yMin + acaso(b + 1) * (yMax - yMin);
    const r = 0.6 + acaso(b + 2) * 1.1;
    const resp = 0.75 + 0.25 * Math.sin(t * (0.25 + 0.2 * acaso(b + 3)) + TAU * acaso(b + 4));
    ctx.fillStyle = m[i % 4];
    ctx.globalAlpha = alfa * resp * pesoCentro(x, y, 0.3);
    disco(ctx, x, y, r);
  }
}

/** Esfera chapada: corpo, sombra em crescente (cor de fundo) e brilho. */
function esfera(
  ctx: Ctx,
  x: number,
  y: number,
  r: number,
  cor: string,
  brilho: string,
  fundo: string,
  luzX: number,
  luzY: number,
  alfa: number,
): void {
  ctx.fillStyle = cor;
  ctx.globalAlpha = alfa;
  disco(ctx, x, y, r);
  const dx = x - luzX;
  const dy = y - luzY;
  const d = Math.sqrt(dx * dx + dy * dy) || 1;
  ctx.save();
  ctx.beginPath();
  ctx.arc(x, y, r, 0, TAU);
  ctx.clip();
  ctx.fillStyle = fundo;
  ctx.globalAlpha = alfa * 0.5;
  disco(ctx, x + (dx / d) * r * 0.75, y + (dy / d) * r * 0.75, r);
  ctx.fillStyle = brilho;
  ctx.globalAlpha = alfa * 0.35;
  disco(ctx, x - (dx / d) * r * 0.4, y - (dy / d) * r * 0.4, r * 0.32);
  ctx.restore();
}

// ---------------------------------------------------------------------------
// 1. Estrelas em camadas com paralaxe

const CAMADAS = [
  { n: 26, vel: 3.2, raio: 0.8, variacao: 0.6, alfa: 0.5 },
  { n: 16, vel: 7.5, raio: 1.5, variacao: 0.8, alfa: 0.72 },
  { n: 8, vel: 15, raio: 5, variacao: 3.5, alfa: 0.85 },
] as const;

const CONSTELACOES = [
  {
    x: 96,
    y: 118,
    pontos: [0, 0, 38, -26, 82, -18, 118, -48, 96, 16],
    arestas: [0, 1, 1, 2, 2, 3, 2, 4],
  },
  {
    x: 640,
    y: 505,
    pontos: [0, 0, 34, 20, 74, 14, 110, 36, 66, -24, 28, -34],
    arestas: [0, 1, 1, 2, 2, 3, 2, 4, 4, 5, 5, 0],
  },
] as const;

function cintilante(ctx: Ctx, x: number, y: number, r: number, giro: number, alfa: number): void {
  ctx.globalAlpha = alfa * 0.1;
  disco(ctx, x, y, r * 1.1);
  ctx.globalAlpha = alfa;
  ctx.beginPath();
  for (let k = 0; k < 8; k++) {
    const ang = giro + (k * Math.PI) / 4;
    const rr = k % 2 === 0 ? r : r * 0.24;
    const px = x + Math.cos(ang) * rr;
    const py = y + Math.sin(ang) * rr;
    if (k === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fill();
  ctx.globalAlpha = alfa * 0.28;
  ctx.lineWidth = 0.7;
  const c = Math.cos(giro) * r * 2;
  const s = Math.sin(giro) * r * 2;
  ctx.beginPath();
  ctx.moveTo(x - c, y - s);
  ctx.lineTo(x + c, y + s);
  ctx.moveTo(x + s, y - c);
  ctx.lineTo(x - s, y + c);
  ctx.stroke();
}

function galaxia(
  ctx: Ctx,
  cx: number,
  cy: number,
  raio: number,
  incl: number,
  giro: number,
  corNucleo: string,
  corBraco: string,
  alfa: number,
): void {
  const ci = Math.cos(incl);
  const si = Math.sin(incl);
  const achat = 0.42;
  ctx.fillStyle = corNucleo;
  ctx.globalAlpha = alfa * 0.07;
  ctx.beginPath();
  ctx.ellipse(cx, cy, raio * 0.8, raio * 0.8 * achat, incl, 0, TAU);
  ctx.fill();
  ctx.globalAlpha = alfa * 0.14;
  ctx.beginPath();
  ctx.ellipse(cx, cy, raio * 0.36, raio * 0.36 * achat, incl, 0, TAU);
  ctx.fill();
  ctx.globalAlpha = alfa * 0.55;
  ctx.beginPath();
  ctx.ellipse(cx, cy, raio * 0.12, raio * 0.12 * achat, incl, 0, TAU);
  ctx.fill();

  ctx.strokeStyle = corBraco;
  for (let passe = 0; passe < 2; passe++) {
    ctx.lineWidth = passe === 0 ? 2.6 : 1;
    ctx.globalAlpha = alfa * (passe === 0 ? 0.13 : 0.45);
    const desvio = passe === 0 ? 0.12 : 0;
    for (let braco = 0; braco < 2; braco++) {
      ctx.beginPath();
      for (let k = 0; k <= 32; k++) {
        const s = k / 32;
        const ang = giro + braco * Math.PI + s * 3.3 + desvio;
        const r = raio * (0.1 + 0.9 * s);
        const u = r * Math.cos(ang);
        const v = r * Math.sin(ang) * achat;
        const x = cx + u * ci - v * si;
        const y = cy + u * si + v * ci;
        if (k === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
  }
}

const estrelas: DesenharCena = (ctx, q) => {
  if (q.voo) return vooEstelar(ctx, q);
  const { t, cores } = q;
  const m = cores.manchas;
  preparar(ctx, q);

  galaxia(ctx, 872, 108, 72, -0.45, 0.4 + t * 0.09, m[0], m[1], 0.9);

  const margem = 24;
  const lv = L + 2 * margem;
  const av = A + 2 * margem;

  for (let c = 0; c < CAMADAS.length; c++) {
    const cam = CAMADAS[c];

    // Constelações viajam junto da camada intermediária.
    if (c === 1) {
      ctx.strokeStyle = m[2];
      ctx.lineWidth = 0.9;
      for (let g = 0; g < CONSTELACOES.length; g++) {
        const con = CONSTELACOES[g];
        const gx = modulo(con.x - cam.vel * t + 160, L + 320) - 160;
        const gy = modulo(con.y + cam.vel * 0.18 * t + 110, A + 220) - 110;
        const p = con.pontos;
        const e = con.arestas;
        for (let k = 0; k < e.length; k += 2) {
          const x1 = gx + p[e[k] * 2];
          const y1 = gy + p[e[k] * 2 + 1];
          const x2 = gx + p[e[k + 1] * 2];
          const y2 = gy + p[e[k + 1] * 2 + 1];
          ctx.globalAlpha = 0.24 * pesoCentro((x1 + x2) / 2, (y1 + y2) / 2, 0.25);
          ctx.beginPath();
          ctx.moveTo(x1, y1);
          ctx.lineTo(x2, y2);
          ctx.stroke();
        }
        ctx.fillStyle = m[3];
        for (let k = 0; k < p.length; k += 2) {
          const x = gx + p[k];
          const y = gy + p[k + 1];
          ctx.globalAlpha = 0.85 * pesoCentro(x, y, 0.3);
          disco(ctx, x, y, 2.3);
        }
      }
    }

    for (let i = 0; i < cam.n; i++) {
      const id = (c * 100 + i) * 6;
      const x = modulo(acaso(id) * lv - cam.vel * t, lv) - margem;
      const y = modulo(acaso(id + 1) * av + cam.vel * 0.18 * t, av) - margem;
      const r = cam.raio + acaso(id + 2) * cam.variacao;
      const resp = 0.8 + 0.2 * Math.sin(t * (0.3 + 0.3 * acaso(id + 3)) + TAU * acaso(id + 4));
      const alfa = cam.alfa * resp * pesoCentro(x, y, 0.3);
      const cor = m[(i + c) % 4];
      ctx.fillStyle = cor;
      if (c < 2) {
        ctx.globalAlpha = alfa;
        disco(ctx, x, y, r);
      } else {
        ctx.strokeStyle = cor;
        cintilante(ctx, x, y, r, 0.15 * Math.sin(t * 0.2 + i) + acaso(id + 5) * 0.5, alfa);
      }
    }
  }

  ctx.restore();
};

// ---------------------------------------------------------------------------
// 2. Órbitas planetárias (órbitas circulares vistas inclinadas → elipses)

const PLANETAS = [
  { a: 82, r: 5, fase: 0.6, cor: 3 },
  { a: 138, r: 8, fase: 2.4, cor: 1 },
  { a: 200, r: 6.5, fase: 4.1, cor: 2 },
  { a: 305, r: 12, fase: 5.3, cor: 0 },
  { a: 420, r: 9.5, fase: 1.2, cor: 3 },
] as const;

/** Período estilizado (3ª lei de Kepler, escalada para segundos). */
function periodo(a: number): number {
  return 6 * Math.pow(a / 82, 1.5);
}

const orbitas: DesenharCena = (ctx, q) => {
  const { t, cores } = q;
  const m = cores.manchas;
  const fundo = cores.fundo;
  preparar(ctx, q);

  poeira(ctx, m, 18, 7000, t, 0.45, 10, 590);

  const sx = 790;
  const sy = 468;
  const rot = -0.2;
  const incl = 0.38;
  const cR = Math.cos(rot);
  const sR = Math.sin(rot);

  // Trajetórias.
  ctx.strokeStyle = m[1];
  ctx.lineWidth = 1;
  for (let i = 0; i < PLANETAS.length; i++) {
    const a = PLANETAS[i].a;
    ctx.globalAlpha = 0.17;
    ctx.beginPath();
    ctx.ellipse(sx, sy, a, a * incl, rot, 0, TAU);
    ctx.stroke();
  }

  // Cinturão de asteroides.
  ctx.fillStyle = m[2];
  for (let i = 0; i < 26; i++) {
    const a = 236 + 28 * acaso(900 + i);
    const th = TAU * acaso(950 + i) + (TAU * t) / periodo(a);
    const ex = a * Math.cos(th);
    const ey = a * incl * Math.sin(th);
    const x = sx + ex * cR - ey * sR;
    const y = sy + ex * sR + ey * cR;
    ctx.globalAlpha = 0.5 * pesoCentro(x, y, 0.35);
    disco(ctx, x, y, 0.9 + acaso(990 + i) * 1.1);
  }

  // Duas passadas: lado de trás (antes do Sol) e lado da frente.
  for (let passe = 0; passe < 2; passe++) {
    if (passe === 1) {
      // Sol: coroa em camadas, raios girando devagar, núcleo.
      ctx.fillStyle = m[0];
      const coroa = [66, 52, 40, 30] as const;
      const alfas = [0.035, 0.06, 0.09, 0.14] as const;
      for (let k = 0; k < 4; k++) {
        ctx.globalAlpha = alfas[k];
        disco(ctx, sx, sy, coroa[k] + 2 * Math.sin(t * 0.5 + k));
      }
      ctx.strokeStyle = m[0];
      ctx.lineWidth = 1.4;
      ctx.globalAlpha = 0.4;
      ctx.beginPath();
      for (let k = 0; k < 12; k++) {
        const ang = (k * TAU) / 12 + t * 0.05;
        const r2 = 42 + 5 * Math.sin(t * 0.7 + k * 1.3);
        ctx.moveTo(sx + Math.cos(ang) * 28, sy + Math.sin(ang) * 28);
        ctx.lineTo(sx + Math.cos(ang) * r2, sy + Math.sin(ang) * r2);
      }
      ctx.stroke();
      ctx.globalAlpha = 0.95;
      disco(ctx, sx, sy, 20);
      ctx.fillStyle = m[3];
      ctx.globalAlpha = 0.35;
      disco(ctx, sx - 5, sy - 5, 8);
    }

    for (let i = 0; i < PLANETAS.length; i++) {
      const p = PLANETAS[i];
      const th = p.fase + (TAU * t) / periodo(p.a);
      const st = Math.sin(th);
      if ((passe === 0) !== st < 0) continue;
      const b = p.a * incl;
      const ex = p.a * Math.cos(th);
      const ey = b * st;
      const x = sx + ex * cR - ey * sR;
      const y = sy + ex * sR + ey * cR;
      const cor = m[p.cor];
      const peso = pesoCentro(x, y, 0.45);

      // Rastro curto ao longo da órbita.
      ctx.strokeStyle = cor;
      ctx.lineWidth = 2;
      for (let j = 0; j < 3; j++) {
        ctx.globalAlpha = (0.32 - j * 0.1) * peso;
        ctx.beginPath();
        ctx.ellipse(sx, sy, p.a, b, rot, th - 0.28 * (j + 1), th - 0.28 * j);
        ctx.stroke();
      }
      esfera(ctx, x, y, p.r * (1 + 0.12 * st), cor, m[3], fundo, sx, sy, 0.95 * peso);
    }
  }

  // Planeta com anéis e lua (canto superior esquerdo).
  const gx = 165;
  const gy = 145;
  const gr = 30;
  const anel = -0.32;
  const ca = Math.cos(anel);
  const sa = Math.sin(anel);
  const phi = 0.7 + (TAU * t) / 9;
  const lx = 92 * Math.cos(phi);
  const ly = 26 * Math.sin(phi);
  const luaX = gx + lx * ca - ly * sa;
  const luaY = gy + lx * sa + ly * ca;
  const luaAtras = Math.sin(phi) < 0;

  ctx.strokeStyle = m[1];
  ctx.lineWidth = 0.8;
  ctx.globalAlpha = 0.16;
  ctx.beginPath();
  ctx.ellipse(gx, gy, 92, 26, anel, 0, TAU);
  ctx.stroke();

  if (luaAtras) esfera(ctx, luaX, luaY, 5, m[3], m[3], fundo, sx, sy, 0.75);

  const desenharAnel = (ini: number, fim: number): void => {
    ctx.strokeStyle = m[1];
    ctx.lineWidth = 6;
    ctx.globalAlpha = 0.3;
    ctx.beginPath();
    ctx.ellipse(gx, gy, 54, 14, anel, ini, fim);
    ctx.stroke();
    ctx.lineWidth = 1.2;
    ctx.globalAlpha = 0.6;
    ctx.beginPath();
    ctx.ellipse(gx, gy, 63, 16.5, anel, ini, fim);
    ctx.stroke();
  };
  desenharAnel(Math.PI, TAU);

  esfera(ctx, gx, gy, gr, m[2], m[3], fundo, sx, sy, 0.95);
  // Faixas atmosféricas.
  ctx.save();
  ctx.beginPath();
  ctx.arc(gx, gy, gr, 0, TAU);
  ctx.clip();
  ctx.translate(gx, gy);
  ctx.rotate(anel);
  ctx.strokeStyle = fundo;
  ctx.lineWidth = 4;
  ctx.globalAlpha = 0.18;
  ctx.beginPath();
  ctx.moveTo(-gr, -11);
  ctx.lineTo(gr, -11);
  ctx.moveTo(-gr, 5);
  ctx.lineTo(gr, 5);
  ctx.moveTo(-gr, 16);
  ctx.lineTo(gr, 16);
  ctx.stroke();
  ctx.restore();

  desenharAnel(0, Math.PI);
  if (!luaAtras) esfera(ctx, luaX, luaY, 5, m[3], m[3], fundo, sx, sy, 0.85);

  ctx.restore();
};

// ---------------------------------------------------------------------------
// 3. Espaço-tempo: lençol em perspectiva afundado por massas

interface Poco {
  x: number;
  z: number;
  a: number;
  s2: number;
}

function depressao(X: number, Z: number, pocos: readonly Poco[], t: number): number {
  let d = 0;
  for (let i = 0; i < pocos.length; i++) {
    const p = pocos[i];
    const dx = X - p.x;
    const dz = (Z - p.z) * 1.3;
    d += p.a / (1 + (dx * dx + dz * dz) / p.s2);
  }
  return d + 0.03 * Math.sin(2.4 * X + 3.1 * Z - 0.55 * t);
}

const espacoTempo: DesenharCena = (ctx, q) => {
  const { t, cores } = q;
  const m = cores.manchas;
  const fundo = cores.fundo;
  preparar(ctx, q);

  poeira(ctx, m, 18, 3100, t, 0.5, 14, 290);

  const xm = 0.62 + 0.05 * Math.sin(t * 0.31);
  const zm = 0.42 + 0.04 * Math.cos(t * 0.27);
  const ac = 0.9 + (TAU * t) / 11;
  const xc = xm + 0.3 * Math.cos(ac);
  const zc = zm + 0.17 * Math.sin(ac);
  const xl = -1.35;
  const zl = 0.88;
  const pocos: Poco[] = [
    { x: xm, z: zm, a: 0.85, s2: 0.045 },
    { x: xc, z: zc, a: 0.22, s2: 0.006 },
    { x: xl, z: zl, a: 0.4, s2: 0.03 },
  ];
  const px = (X: number, Z: number): number => 500 + (X * 560) / (1 + 1.5 * Z);
  const py = (X: number, Z: number): number => 150 + (470 + depressao(X, Z, pocos, t) * 170) / (1 + 1.5 * Z);

  // Linhas de X constante (fugindo para o horizonte), em 3 trechos de profundidade.
  ctx.strokeStyle = m[1];
  ctx.lineWidth = 1;
  const trechos = [0.4, 0.27, 0.14] as const;
  for (let j = 0; j <= 24; j++) {
    const X = -1.8 + j * 0.15;
    for (let k = 0; k < 3; k++) {
      ctx.globalAlpha = trechos[k];
      ctx.beginPath();
      for (let s = 0; s <= 12; s++) {
        const Z = k * 0.4 + (s / 12) * 0.4;
        const x = px(X, Z);
        const y = py(X, Z);
        if (s === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
  }
  // Linhas de Z constante.
  for (let i = 0; i <= 12; i++) {
    const Z = i * 0.1;
    ctx.globalAlpha = 0.06 + 0.36 * (1 - Z / 1.3);
    ctx.beginPath();
    for (let s = 0; s <= 60; s++) {
      const X = -2.2 + (s / 60) * 4.4;
      const x = px(X, Z);
      const y = py(X, Z);
      if (s === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
  }

  // Curvas de nível em torno da massa principal.
  ctx.strokeStyle = m[2];
  ctx.lineWidth = 1.2;
  for (let k = 0; k < 4; k++) {
    const r = (0.09 + k * 0.08) * (1 + 0.05 * Math.sin(t * 0.7 - k));
    ctx.globalAlpha = 0.34 - k * 0.07;
    ctx.beginPath();
    for (let s = 0; s <= 36; s++) {
      const ang = (s / 36) * TAU;
      const X = xm + r * Math.cos(ang);
      const Z = zm + (r / 1.3) * Math.sin(ang);
      const x = px(X, Z);
      const y = py(X, Z);
      if (s === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
  }

  // Raio de luz desviado pela massa, comparado com a trajetória reta.
  const zr = 0.14;
  ctx.strokeStyle = m[3];
  ctx.lineWidth = 1;
  ctx.globalAlpha = 0.2;
  ctx.setLineDash([5, 7]);
  ctx.beginPath();
  for (let s = 0; s <= 30; s++) {
    const X = -2 + (s / 30) * 4;
    const x = px(X, zr);
    const y = 150 + 470 / (1 + 1.5 * zr);
    if (s === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.stroke();
  ctx.setLineDash([]);
  const zRaio = (X: number): number => {
    const u = (X - xm) / 0.42;
    return zr + 0.11 / (1 + u * u);
  };
  ctx.lineWidth = 1.6;
  ctx.globalAlpha = 0.5;
  ctx.beginPath();
  for (let s = 0; s <= 60; s++) {
    const X = -2 + (s / 60) * 4;
    const Z = zRaio(X);
    const x = px(X, Z);
    const y = py(X, Z);
    if (s === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.stroke();
  const uf = modulo(t / 9, 1);
  const Xf = -2 + 4 * uf;
  const fx = px(Xf, zRaio(Xf));
  const fy = py(Xf, zRaio(Xf));
  const visFoton = suaveEntre(0, 0.08, uf) * (1 - suaveEntre(0.92, 1, uf));
  ctx.fillStyle = m[3];
  ctx.globalAlpha = 0.18 * visFoton;
  disco(ctx, fx, fy, 8);
  ctx.globalAlpha = 0.9 * visFoton;
  disco(ctx, fx, fy, 3.2);

  // Corpo no poço da esquerda.
  esfera(ctx, px(xl, zl), py(xl, zl) - 5, 8, m[2], m[3], fundo, 900, 120, 0.85);

  // Trajetória da companheira (projetada sobre o lençol).
  ctx.strokeStyle = m[3];
  ctx.lineWidth = 1;
  ctx.globalAlpha = 0.24;
  ctx.setLineDash([3, 6]);
  ctx.beginPath();
  for (let s = 0; s <= 40; s++) {
    const ang = (s / 40) * TAU;
    const X = xm + 0.3 * Math.cos(ang);
    const Z = zm + 0.17 * Math.sin(ang);
    const x = px(X, Z);
    const y = py(X, Z) - 6;
    if (s === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.stroke();
  ctx.setLineDash([]);

  const mx = px(xm, zm);
  const my = py(xm, zm) - 14;
  const cx = px(xc, zc);
  const cy = py(xc, zc) - 6;
  const raioM = 25 * (1.63 / (1 + 1.5 * zm));
  const raioC = 7.5 * (1.63 / (1 + 1.5 * zc));
  if (zc > zm) esfera(ctx, cx, cy, raioC, m[3], m[2], fundo, 900, 120, 0.9);
  ctx.fillStyle = m[0];
  ctx.globalAlpha = 0.1;
  disco(ctx, mx, my, raioM * 1.5);
  esfera(ctx, mx, my, raioM, m[0], m[3], fundo, 900, 120, 0.95);
  if (zc <= zm) esfera(ctx, cx, cy, raioC, m[3], m[2], fundo, 900, 120, 0.9);

  ctx.restore();
};

// ---------------------------------------------------------------------------
// 4. Ondas gravitacionais: binária, frentes quadrupolares, anel de partículas,
//    interferômetro em L e sinal "chirp".

const ondasGravitacionais: DesenharCena = (ctx, q) => {
  const { t, cores } = q;
  const m = cores.manchas;
  const fundo = cores.fundo;
  preparar(ctx, q);

  poeira(ctx, m, 14, 5300, t, 0.4, 10, 590);

  const bx = 175;
  const by = 432;
  const omega = TAU / 4.5;
  const fase = 0.8 + omega * t;

  // Frentes de onda: anéis que nascem pequenos, crescem e somem; deformação
  // quadrupolar com orientação "atrasada" pela distância (aspecto espiral).
  const n = 10;
  const lam = 82;
  const vel = 34;
  const rMax = n * lam;
  for (let k = 0; k < n; k++) {
    const r = modulo(vel * t + k * lam, rMax);
    const alfa = 0.45 * Math.pow(1 - r / rMax, 1.6) * suaveEntre(0, 40, r);
    if (alfa < 0.01) continue;
    const orient = 0.8 + omega * (t - r / vel);
    ctx.strokeStyle = k % 2 === 0 ? m[0] : m[1];
    ctx.lineWidth = 1.4;
    ctx.globalAlpha = alfa;
    ctx.beginPath();
    for (let s = 0; s <= 90; s++) {
      const ang = (s / 90) * TAU;
      const rr = r * (1 + 0.06 * Math.cos(2 * (ang - orient)));
      const x = bx + rr * Math.cos(ang);
      const y = by + rr * Math.sin(ang);
      if (s === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
  }

  // Binária compacta.
  ctx.strokeStyle = m[3];
  ctx.lineWidth = 0.8;
  ctx.globalAlpha = 0.25;
  ctx.beginPath();
  ctx.arc(bx, by, 14, 0, TAU);
  ctx.moveTo(bx + 20, by);
  ctx.arc(bx, by, 20, 0, TAU);
  ctx.stroke();
  ctx.lineWidth = 2;
  for (let j = 0; j < 3; j++) {
    ctx.globalAlpha = 0.4 - j * 0.12;
    ctx.beginPath();
    ctx.arc(bx, by, 14, fase - 0.4 * (j + 1), fase - 0.4 * j);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(bx, by, 20, fase + Math.PI - 0.4 * (j + 1), fase + Math.PI - 0.4 * j);
    ctx.stroke();
  }
  esfera(ctx, bx + 14 * Math.cos(fase), by + 14 * Math.sin(fase), 7, m[2], m[3], fundo, bx, by, 0.95);
  esfera(
    ctx,
    bx + 20 * Math.cos(fase + Math.PI),
    by + 20 * Math.sin(fase + Math.PI),
    5.5,
    m[3],
    m[2],
    fundo,
    bx,
    by,
    0.95,
  );

  // Anel de partículas livres (polarização "+").
  const ax = 838;
  const ay = 150;
  const ar = 60;
  const h = 0.26 * Math.sin((TAU * t) / 5 + 0.6);
  ctx.strokeStyle = m[1];
  ctx.lineWidth = 0.9;
  ctx.globalAlpha = 0.2;
  ctx.setLineDash([3, 5]);
  ctx.beginPath();
  ctx.arc(ax, ay, ar, 0, TAU);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.globalAlpha = 0.16;
  ctx.beginPath();
  ctx.moveTo(ax - ar * 1.4, ay);
  ctx.lineTo(ax + ar * 1.4, ay);
  ctx.moveTo(ax, ay - ar * 1.4);
  ctx.lineTo(ax, ay + ar * 1.4);
  ctx.stroke();
  ctx.strokeStyle = m[3];
  ctx.lineWidth = 1.2;
  ctx.globalAlpha = 0.4;
  ctx.beginPath();
  for (let s = 0; s <= 48; s++) {
    const ang = (s / 48) * TAU;
    const x = ax + ar * Math.cos(ang) * (1 + h / 2);
    const y = ay + ar * Math.sin(ang) * (1 - h / 2);
    if (s === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.stroke();
  ctx.fillStyle = m[3];
  ctx.globalAlpha = 0.9;
  for (let s = 0; s < 16; s++) {
    const ang = (s / 16) * TAU;
    disco(ctx, ax + ar * Math.cos(ang) * (1 + h / 2), ay + ar * Math.sin(ang) * (1 - h / 2), 3);
  }

  // Interferômetro em L: braços oscilam em oposição.
  const ix = 905;
  const iy = 545;
  const osc = Math.sin((TAU * t) / 5 + 0.6);
  const lx = 230 * (1 + 0.035 * osc);
  const ly = 170 * (1 - 0.035 * osc);
  ctx.strokeStyle = m[1];
  ctx.lineWidth = 1;
  ctx.globalAlpha = 0.38;
  ctx.beginPath();
  ctx.moveTo(ix, iy - 4);
  ctx.lineTo(ix - lx, iy - 4);
  ctx.moveTo(ix, iy + 4);
  ctx.lineTo(ix - lx, iy + 4);
  ctx.moveTo(ix - 4, iy);
  ctx.lineTo(ix - 4, iy - ly);
  ctx.moveTo(ix + 4, iy);
  ctx.lineTo(ix + 4, iy - ly);
  ctx.stroke();
  ctx.strokeStyle = m[0];
  ctx.lineWidth = 1.4;
  ctx.globalAlpha = 0.65;
  ctx.setLineDash([6, 9]);
  ctx.lineDashOffset = -t * 30;
  ctx.beginPath();
  ctx.moveTo(ix + 30, iy);
  ctx.lineTo(ix - lx + 3, iy);
  ctx.moveTo(ix, iy);
  ctx.lineTo(ix, iy - ly + 3);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.lineDashOffset = 0;
  ctx.fillStyle = m[2];
  ctx.globalAlpha = 0.9;
  ctx.fillRect(ix - lx - 3, iy - 12, 4, 24);
  ctx.fillRect(ix - 12, iy - ly - 3, 24, 4);
  // Divisor de feixe, laser e fotodetector.
  ctx.save();
  ctx.translate(ix, iy);
  ctx.rotate(Math.PI / 4);
  ctx.fillStyle = m[3];
  ctx.fillRect(-6, -1.5, 12, 3);
  ctx.restore();
  ctx.fillStyle = m[0];
  ctx.globalAlpha = 0.85;
  ctx.fillRect(ix + 30, iy - 6, 16, 12);
  ctx.fillStyle = m[3];
  ctx.beginPath();
  ctx.arc(ix, iy + 30, 7, Math.PI, TAU);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = m[3];
  ctx.lineWidth = 1;
  ctx.globalAlpha = 0.4;
  ctx.beginPath();
  ctx.moveTo(ix, iy + 4);
  ctx.lineTo(ix, iy + 23);
  ctx.stroke();

  // Sinal "chirp" no topo (frequência e amplitude crescentes, escoando).
  const cx0 = 260;
  const cx1 = 740;
  const cy = 68;
  ctx.strokeStyle = m[1];
  ctx.lineWidth = 1;
  ctx.globalAlpha = 0.16;
  ctx.beginPath();
  ctx.moveTo(cx0, cy);
  ctx.lineTo(cx1, cy);
  ctx.stroke();
  const env = (u: number): number => suaveEntre(0, 0.12, u) * (0.25 + 0.75 * u * u) * (1 - suaveEntre(0.9, 1, u));
  for (let lado = -1; lado <= 1; lado += 2) {
    ctx.globalAlpha = 0.13;
    ctx.beginPath();
    for (let s = 0; s <= 40; s++) {
      const u = s / 40;
      const x = cx0 + u * (cx1 - cx0);
      const y = cy + lado * 22 * env(u);
      if (s === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
  ctx.strokeStyle = m[3];
  ctx.lineWidth = 1.6;
  ctx.globalAlpha = 0.6;
  ctx.beginPath();
  for (let s = 0; s <= 200; s++) {
    const u = s / 200;
    const x = cx0 + u * (cx1 - cx0);
    const y = cy - 22 * env(u) * Math.sin(TAU * (2.5 * u + 5 * u * u) - (TAU * t) / 2.2);
    if (s === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.stroke();

  ctx.restore();
};

// ---------------------------------------------------------------------------
// 5. Pulsar: eixo magnético inclinado girando em torno do eixo de rotação
//    (feixes projetados), linhas de campo dipolares, nebulosa de vento,
//    remanescente de supernova, radiotelescópio e curva de luz.

const CHI = 1.05;
const INCL_EIXO = 0.3;
const OMEGA_PULSAR = TAU / 8;

/** Intensidade recebida: pulso principal + interpulso, transições suaves. */
function intensidade(psi: number): number {
  const c = Math.sin(psi);
  return Math.exp(-7 * (1 - c)) + 0.4 * Math.exp(-7 * (1 + c));
}

function feixe(
  ctx: Ctx,
  x: number,
  y: number,
  dx: number,
  dy: number,
  comp: number,
  abertura: number,
  cor: string,
  fundo: string,
  alfa: number,
): void {
  const tx = x + dx * comp;
  const ty = y + dy * comp;
  const nx = -dy;
  const ny = dx;
  const grad = ctx.createLinearGradient(x, y, tx, ty);
  grad.addColorStop(0, cor);
  grad.addColorStop(0.5, cor);
  grad.addColorStop(1, fundo);
  ctx.fillStyle = grad;
  const larguras = [1, 0.6, 0.28] as const;
  const alfas = [0.06, 0.07, 0.09] as const;
  for (let k = 0; k < 3; k++) {
    const w = comp * abertura * larguras[k];
    ctx.globalAlpha = alfa * alfas[k];
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(tx + nx * w, ty + ny * w);
    ctx.lineTo(tx - nx * w, ty - ny * w);
    ctx.closePath();
    ctx.fill();
  }
  ctx.strokeStyle = grad;
  ctx.lineWidth = 1.2;
  ctx.globalAlpha = alfa * 0.35;
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(x + dx * comp * 0.92, y + dy * comp * 0.92);
  ctx.stroke();
}

function radiotelescopio(ctx: Ctx, x: number, y: number, mira: number, cor: string, alfa: number): void {
  ctx.strokeStyle = cor;
  ctx.fillStyle = cor;
  ctx.lineWidth = 1.6;
  ctx.globalAlpha = alfa * 0.6;
  ctx.beginPath();
  ctx.moveTo(x - 16, y + 34);
  ctx.lineTo(x, y + 4);
  ctx.lineTo(x + 16, y + 34);
  ctx.moveTo(x - 24, y + 34);
  ctx.lineTo(x + 24, y + 34);
  ctx.stroke();
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(mira);
  ctx.beginPath();
  for (let s = 0; s <= 16; s++) {
    const v = -26 + (s / 16) * 52;
    const u = (v * v) / 56 - 6;
    if (s === 0) ctx.moveTo(u, v);
    else ctx.lineTo(u, v);
  }
  ctx.closePath();
  ctx.globalAlpha = alfa * 0.22;
  ctx.fill();
  ctx.globalAlpha = alfa * 0.85;
  ctx.stroke();
  ctx.lineWidth = 1;
  ctx.globalAlpha = alfa * 0.6;
  ctx.beginPath();
  ctx.moveTo(6, -26);
  ctx.lineTo(20, 0);
  ctx.lineTo(6, 26);
  ctx.stroke();
  ctx.globalAlpha = alfa;
  disco(ctx, 20, 0, 2.6);
  ctx.restore();
}

const pulsar: DesenharCena = (ctx, q) => {
  const { t, cores } = q;
  const m = cores.manchas;
  const fundo = cores.fundo;
  preparar(ctx, q);

  poeira(ctx, m, 24, 8800, t, 0.5, 10, 500);

  const x0 = 815;
  const y0 = 232;
  const ct = Math.cos(INCL_EIXO);
  const stt = Math.sin(INCL_EIXO);
  const psi = 0.9 + OMEGA_PULSAR * t;

  // Remanescente de supernova: cascas filamentares que evoluem devagar.
  ctx.lineWidth = 1.2;
  for (let k = 0; k < 3; k++) {
    const R = 128 + k * 24;
    ctx.strokeStyle = k === 1 ? m[1] : m[2];
    ctx.globalAlpha = 0.13 - k * 0.03;
    ctx.beginPath();
    for (let s = 0; s <= 64; s++) {
      const ang = (s / 64) * TAU;
      const r = R * (1 + 0.07 * Math.sin(3 * ang + k * 1.7 + 0.05 * t) + 0.04 * Math.sin(7 * ang - 0.11 * t + k));
      const x = x0 + r * Math.cos(ang);
      const y = y0 + r * Math.sin(ang) * 0.92;
      if (s === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
  }

  // Eixo magnético em 3D (y para cima, z para o observador) projetado na tela.
  const ux = Math.sin(CHI) * Math.cos(psi);
  const uy = Math.cos(CHI);
  const uz = Math.sin(CHI) * Math.sin(psi);
  const w = -uy;
  const sx = ux * ct - w * stt;
  const sy = ux * stt + w * ct;
  const proj = Math.sqrt(sx * sx + sy * sy) || 1;
  const dx = sx / proj;
  const dy = sy / proj;
  const comp = 760 * proj;
  const abertura = 0.1 + 0.06 * Math.abs(uz);

  const desenharFeixe = (sinal: number): void => {
    feixe(ctx, x0, y0, dx * sinal, dy * sinal, comp, abertura, m[0], fundo, 1);
  };
  // Feixe que se afasta do observador fica atrás da estrela.
  desenharFeixe(uz >= 0 ? -1 : 1);

  // Eixo de rotação (tracejado).
  const ex = stt;
  const ey = -ct;
  ctx.strokeStyle = m[3];
  ctx.lineWidth = 1;
  ctx.globalAlpha = 0.32;
  ctx.setLineDash([4, 6]);
  ctx.beginPath();
  ctx.moveTo(x0 - ex * 105, y0 - ey * 105);
  ctx.lineTo(x0 + ex * 105, y0 + ey * 105);
  ctx.stroke();
  ctx.setLineDash([]);

  // Linhas de campo dipolares (r = L·sen²θ) alinhadas ao eixo magnético.
  const nx = -dy;
  const ny = dx;
  ctx.strokeStyle = m[2];
  ctx.lineWidth = 1;
  const camadasCampo = [26, 46, 74] as const;
  for (let k = 0; k < 3; k++) {
    const Lc = camadasCampo[k];
    ctx.globalAlpha = 0.38 - k * 0.09;
    for (let lado = -1; lado <= 1; lado += 2) {
      ctx.beginPath();
      for (let s = 0; s <= 28; s++) {
        const th = 0.2 + (s / 28) * (Math.PI - 0.4);
        const sn = Math.sin(th);
        const r = Lc * sn * sn;
        const a = r * Math.cos(th) * proj;
        const b = r * sn * lado;
        const x = x0 + a * dx + b * nx;
        const y = y0 + a * dy + b * ny;
        if (s === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
  }

  // Nebulosa de vento: toros no plano equatorial, tracejado girando.
  ctx.strokeStyle = m[1];
  ctx.lineWidth = 1.4;
  ctx.setLineDash([10, 7]);
  ctx.lineDashOffset = -t * 9;
  ctx.globalAlpha = 0.34;
  ctx.beginPath();
  ctx.ellipse(x0, y0, 44, 11, INCL_EIXO, 0, TAU);
  ctx.stroke();
  ctx.globalAlpha = 0.18;
  ctx.lineDashOffset = t * 6;
  ctx.beginPath();
  ctx.ellipse(x0, y0, 66, 17, INCL_EIXO, 0, TAU);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.lineDashOffset = 0;

  // Estrela de nêutrons; halo cresce e diminui suavemente com o pulso.
  const brilho = intensidade(psi);
  ctx.fillStyle = m[3];
  ctx.globalAlpha = 0.06 + 0.08 * brilho;
  disco(ctx, x0, y0, 26);
  ctx.globalAlpha = 0.12 + 0.1 * brilho;
  disco(ctx, x0, y0, 16);
  esfera(ctx, x0, y0, 8.5, m[3], m[0], fundo, x0 - 40, y0 + 30, 1);

  desenharFeixe(uz >= 0 ? 1 : -1);

  // Radiotelescópio e curva de luz (pulso principal + interpulso).
  radiotelescopio(ctx, 82, 500, -0.75, m[2], 0.9);

  const gx0 = 150;
  const gx1 = 930;
  const gy = 572;
  const velGrafico = 55;
  ctx.strokeStyle = m[1];
  ctx.lineWidth = 1;
  ctx.globalAlpha = 0.2;
  ctx.beginPath();
  ctx.moveTo(gx0, gy);
  ctx.lineTo(gx1, gy);
  ctx.moveTo(gx0, gy);
  ctx.lineTo(gx0, gy - 56);
  ctx.stroke();
  ctx.strokeStyle = m[3];
  ctx.lineWidth = 1.5;
  ctx.globalAlpha = 0.6;
  ctx.beginPath();
  for (let s = 0; s <= 180; s++) {
    const x = gx0 + (s / 180) * (gx1 - gx0);
    const tt = t - (gx1 - x) / velGrafico;
    const y = gy - 3 - 48 * intensidade(0.9 + OMEGA_PULSAR * tt);
    if (s === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.stroke();
  ctx.fillStyle = m[3];
  ctx.globalAlpha = 0.9;
  disco(ctx, gx1, gy - 3 - 48 * brilho, 3);

  ctx.restore();
};

// ---------------------------------------------------------------------------

export const cenas: Record<string, DesenharCena> = {
  estrelas,
  orbitas,
  'espaco-tempo': espacoTempo,
  'ondas-gravitacionais': ondasGravitacionais,
  pulsar,
};
