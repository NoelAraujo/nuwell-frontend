import type { DesenharCena } from '../../contrato';
import { frac, modulo, ruido, suaveEntre } from '../comum';

/*
 * Fundos animados de biologia. Tudo é vetorial e determinístico:
 * a "aleatoriedade" vem de `ruido(n)` (hash de seno), nunca de Math.random.
 * Coordenadas lógicas 1000 × 600; o miolo (20–80 % × 30–70 %) fica livre
 * para o título — as entidades moram nas bordas e somem no miolo via `alivio`.
 */

type Ctx = CanvasRenderingContext2D;
type Manchas = readonly [string, string, string, string];
type Pintar = (ctx: Ctx, t: number, m: Manchas, fundo: string) => void;
type Linha = readonly number[];

const TAU = Math.PI * 2;

// ---------------------------------------------------------------- auxiliares

/** 1 nas bordas; `minimo` dentro do miolo reservado ao título. */
function alivio(x: number, y: number, minimo: number): number {
  const dx = Math.max(0, Math.abs(x - 500) - 300);
  const dy = Math.max(0, Math.abs(y - 300) - 120);
  return minimo + (1 - minimo) * suaveEntre(0, 70, Math.hypot(dx, dy));
}

function quad(a: number, b: number, c: number, s: number): number {
  const u = 1 - s;
  return u * u * a + 2 * u * s * b + s * s * c;
}

function bez(a: number, b: number, c: number, d: number, s: number): number {
  const u = 1 - s;
  return u * u * u * a + 3 * u * u * s * b + 3 * u * s * s * c + s * s * s * d;
}

function preencher(ctx: Ctx, cor: string, alfa: number): void {
  ctx.globalAlpha = Math.max(0, Math.min(1, alfa));
  ctx.fillStyle = cor;
  ctx.fill();
}

function tracar(ctx: Ctx, cor: string, alfa: number, largura: number): void {
  ctx.globalAlpha = Math.max(0, Math.min(1, alfa));
  ctx.strokeStyle = cor;
  ctx.lineWidth = largura;
  ctx.stroke();
}

function circulo(ctx: Ctx, x: number, y: number, r: number): void {
  ctx.beginPath();
  ctx.arc(x, y, Math.max(0.1, r), 0, TAU);
}

function cena(pintar: Pintar): DesenharCena {
  return (ctx, { largura, altura, t, cores }) => {
    ctx.save();
    ctx.scale(largura / 1000, altura / 600);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    pintar(ctx, Number.isFinite(t) ? t : 0, cores.manchas, cores.fundo);
    ctx.restore();
  };
}

function folha(ctx: Ctx, x: number, y: number, ang: number, comp: number, cor: string, alfa: number): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(ang);
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.quadraticCurveTo(comp * 0.45, -comp * 0.38, comp, 0);
  ctx.quadraticCurveTo(comp * 0.45, comp * 0.38, 0, 0);
  preencher(ctx, cor, 0.28 * alfa);
  tracar(ctx, cor, 0.75 * alfa, 1.1);
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(comp * 0.85, 0);
  tracar(ctx, cor, 0.5 * alfa, 0.8);
  ctx.restore();
}

// ---------------------------------------------------------- polinizadores

/** [base x, corola x, corola y, raio, pétalas, cor, fase] — base abaixo da borda inferior. */
const FLORES: readonly Linha[] = [
  [40, 70, 455, 30, 6, 1, 0.0],
  [150, 175, 525, 20, 5, 2, 1.7],
  [255, 240, 562, 14, 5, 3, 3.1],
  [960, 925, 445, 32, 8, 1, 2.2],
  [850, 830, 515, 22, 5, 3, 4.0],
  [745, 760, 566, 14, 6, 2, 5.3],
];

/** Abelhas que pairam em oito sobre estas flores. */
const FLORES_VISITADAS: readonly number[] = [0, 3, 4];
const ABELHAS_EM_ROTA = 7;

function corola(ctx: Ctx, x: number, y: number, r: number, n: number, cor: string, centro: string, giro: number): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(giro);
  for (let k = 0; k < n; k++) {
    const a = (k * TAU) / n;
    ctx.beginPath();
    ctx.ellipse(Math.cos(a) * r * 0.56, Math.sin(a) * r * 0.56, r * 0.5, r * 0.26, a, 0, TAU);
    preencher(ctx, cor, 0.4);
    tracar(ctx, cor, 0.85, 1.2);
  }
  circulo(ctx, 0, 0, r * 0.28);
  preencher(ctx, centro, 0.9);
  for (let k = 0; k < n; k++) {
    const a = ((k + 0.5) * TAU) / n;
    circulo(ctx, Math.cos(a) * r * 0.42, Math.sin(a) * r * 0.42, Math.max(1, r * 0.05));
    preencher(ctx, centro, 0.8);
  }
  ctx.restore();
}

function balancoFlor(fase: number, t: number): number {
  return Math.sin(t * 0.7 + fase) * 7 + Math.sin(t * 1.31 + fase * 2) * 2;
}

function posAbelha(i: number, t: number): [number, number] {
  if (i < ABELHAS_EM_ROTA) {
    const sentido = i % 2 === 0 ? 1 : -1;
    const a = ruido(i + 1) * TAU + sentido * (0.16 + 0.1 * ruido(i + 3)) * t;
    const rx = 405 + 45 * ruido(i + 11);
    const ry = 236 + 30 * ruido(i + 19);
    return [
      500 + rx * Math.cos(a) + 26 * Math.sin(2.6 * a + i) + 9 * Math.sin(t * 1.7 + i * 2),
      300 + ry * Math.sin(a) + 20 * Math.cos(3.3 * a + i * 1.7) + 7 * Math.sin(t * 2.1 + i),
    ];
  }
  const f = FLORES[FLORES_VISITADAS[(i - ABELHAS_EM_ROTA) % FLORES_VISITADAS.length]];
  const fase = ruido(i + 7) * TAU;
  const u = 0.85 * t + fase;
  return [f[1] + 42 * Math.sin(u), f[2] - 40 + 16 * Math.sin(2 * u)];
}

function abelha(ctx: Ctx, bate: number, m: Manchas, fundo: string, alfa: number): void {
  // Asas (vistas de cima): abrem do dorso para os lados conforme `bate`.
  for (let lado = -1; lado <= 1; lado += 2) {
    const d = Math.PI - lado * (0.45 + 1.0 * bate);
    ctx.beginPath();
    ctx.ellipse(1 + Math.cos(d) * 6, Math.sin(d) * 6, 6.5, 2.9, d, 0, TAU);
    preencher(ctx, m[3], 0.26 * alfa);
    tracar(ctx, m[3], 0.7 * alfa, 0.9);
  }
  // Abdômen listrado.
  ctx.beginPath();
  ctx.ellipse(0, 0, 8, 4.8, 0, 0, TAU);
  preencher(ctx, m[0], 0.95 * alfa);
  ctx.save();
  ctx.clip();
  ctx.beginPath();
  ctx.moveTo(-5, -6);
  ctx.lineTo(-5, 6);
  ctx.moveTo(-1.5, -6);
  ctx.lineTo(-1.5, 6);
  ctx.moveTo(2, -6);
  ctx.lineTo(2, 6);
  tracar(ctx, fundo, 0.8 * alfa, 1.6);
  ctx.restore();
  ctx.beginPath();
  ctx.ellipse(0, 0, 8, 4.8, 0, 0, TAU);
  tracar(ctx, m[0], alfa, 0.8);
  // Cabeça, olhos, antenas e ferrão.
  circulo(ctx, 10, 0, 3.2);
  preencher(ctx, m[0], 0.95 * alfa);
  circulo(ctx, 11, -1.6, 0.9);
  preencher(ctx, fundo, 0.9 * alfa);
  circulo(ctx, 11, 1.6, 0.9);
  preencher(ctx, fundo, 0.9 * alfa);
  ctx.beginPath();
  ctx.moveTo(12, -1.5);
  ctx.quadraticCurveTo(14.5, -3, 16, -5.5);
  ctx.moveTo(12, 1.5);
  ctx.quadraticCurveTo(14.5, 3, 16, 5.5);
  ctx.moveTo(-8, 0);
  ctx.lineTo(-10.5, 0);
  tracar(ctx, m[0], 0.9 * alfa, 0.9);
}

function favos(ctx: Ctx, t: number, cor: string): void {
  const h = 19;
  const rq = Math.sqrt(3) * h;
  for (let c = 0; c < 9; c++) {
    for (let r = 0; r < 5; r++) {
      const x = 14 + c * 1.5 * h;
      const y = 10 + r * rq + (c % 2) * rq * 0.5;
      if (x / 235 + y / 150 > 1) continue;
      ctx.beginPath();
      for (let k = 0; k < 6; k++) {
        const a = (k * TAU) / 6;
        const px = x + Math.cos(a) * h * 0.92;
        const py = y + Math.sin(a) * h * 0.92;
        if (k === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      const mel = ruido(c * 7 + r * 13);
      if (mel > 0.45) preencher(ctx, cor, 0.07 + 0.07 * (0.5 + 0.5 * Math.sin(t * 0.5 + mel * TAU)));
      tracar(ctx, cor, 0.3, 1.3);
    }
  }
}

const polinizadores: DesenharCena = cena((ctx, t, m, fundo) => {
  favos(ctx, t, m[0]);

  // Ramo florido pendendo do canto superior direito.
  const pontaY = 92 + 5 * Math.sin(t * 0.5);
  const pontaX = 738 + 4 * Math.sin(t * 0.37 + 1);
  ctx.beginPath();
  ctx.moveTo(1010, 20);
  ctx.quadraticCurveTo(880, 128, pontaX, pontaY);
  tracar(ctx, m[2], 0.6, 2.6);
  for (let k = 0; k < 3; k++) {
    const s = 0.2 + k * 0.32;
    folha(
      ctx,
      quad(1010, 880, pontaX, s),
      quad(20, 128, pontaY, s),
      (k % 2 === 0 ? -1.9 : 1.5) + 0.1 * Math.sin(t * 0.6 + k),
      24,
      m[2],
      1,
    );
  }
  for (let k = 0; k < 3; k++) {
    const s = 0.38 + k * 0.295;
    const x = quad(1010, 880, pontaX, s);
    const y = quad(20, 128, pontaY, s) + 9;
    corola(ctx, x, y, 13 + 3 * ruido(k + 30), 5, m[3], m[0], k * 1.3 + 0.08 * Math.sin(t * 0.8 + k));
  }

  // Flores na borda inferior.
  for (const [bx, hx, hy, r, n, ci, fase] of FLORES) {
    const bal = balancoFlor(fase, t);
    const x = hx + bal;
    const y = hy + Math.abs(bal) * 0.2;
    const by = 612;
    const cx = bx + (hx - bx) * 0.15;
    const cy = (by + hy) / 2;
    ctx.beginPath();
    ctx.moveTo(bx, by);
    ctx.quadraticCurveTo(cx, cy, x, y);
    tracar(ctx, m[2], 0.6, 2.2);
    const lado = ruido(fase * 3) > 0.5 ? 1 : -1;
    folha(
      ctx,
      quad(bx, cx, x, 0.45),
      quad(by, cy, y, 0.45),
      -Math.PI / 2 + lado * 0.95 + bal * 0.01,
      r * 0.9 + 8,
      m[2],
      1,
    );
    corola(ctx, x, y, r, n, m[ci], m[0], fase + t * 0.04);
  }

  // Pólen subindo devagar das flores.
  for (let i = 0; i < 12; i++) {
    const f = FLORES[i % FLORES.length];
    const p = frac(t * 0.11 + ruido(i + 40));
    const x = f[1] + (ruido(i) - 0.5) * 34 + 10 * Math.sin(t * 0.6 + i);
    const y = f[2] - 12 - p * 90;
    circulo(ctx, x, y, 1.6);
    preencher(ctx, m[0], Math.sin(p * Math.PI) * 0.5);
  }

  // Rastros pontilhados das abelhas.
  const total = ABELHAS_EM_ROTA + FLORES_VISITADAS.length;
  ctx.save();
  ctx.setLineDash([1.5, 6]);
  for (let i = 0; i < total; i++) {
    ctx.beginPath();
    for (let k = 0; k < 12; k++) {
      const [x, y] = posAbelha(i, t - k * 0.12);
      if (k === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    const [x0, y0] = posAbelha(i, t);
    tracar(ctx, m[0], 0.22 * alivio(x0, y0, 0.2), 1.2);
  }
  ctx.restore();

  // Abelhas.
  for (let i = 0; i < total; i++) {
    const [x, y] = posAbelha(i, t);
    const [xa, ya] = posAbelha(i, t - 0.05);
    const esc = 1.05 + 0.4 * ruido(i + 50);
    const bate = 0.5 + 0.5 * Math.sin(t * 32 + i * 1.3);
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(Math.atan2(y - ya, x - xa));
    ctx.scale(esc, esc);
    abelha(ctx, bate, m, fundo, alivio(x, y, 0.35));
    ctx.restore();
  }
});

// -------------------------------------------------------------- borboletas

/** [eixo (0 horizontal, 1 vertical), faixa, velocidade px/s, deslocamento, escala, cor, cor2, fase] */
const BORBOLETAS: readonly Linha[] = [
  [0, 88, 40, 330, 1.15, 0, 2, 0.4],
  [0, 128, -34, 770, 0.9, 1, 3, 2.1],
  [0, 62, 30, 1100, 0.8, 2, 0, 4.0],
  [0, 505, -42, 450, 1.2, 3, 1, 1.2],
  [0, 548, 33, 960, 0.85, 0, 3, 3.3],
  [0, 470, 27, 170, 0.75, 1, 2, 5.1],
  [1, 78, 28, 460, 0.95, 2, 1, 2.7],
  [1, 925, -31, 600, 1.05, 3, 0, 0.9],
];

function posBorboleta(b: Linha, t: number): [number, number] {
  const eixo = b[0];
  const fase = b[7];
  const percurso = eixo === 0 ? 1300 : 900;
  const u = modulo(b[3] + b[2] * t + 12 * Math.sin(t * 0.7 + fase), percurso) - 150;
  const lateral = b[1] + 26 * Math.sin(t * 0.9 + fase) + 10 * Math.sin(t * 2.1 + fase * 2);
  return eixo === 0 ? [u, lateral] : [lateral, u];
}

function borboleta(ctx: Ctx, abertura: number, cor: string, cor2: string, fundo: string, alfa: number): void {
  // Frente = −y. A escala horizontal projeta o abrir e fechar das asas.
  for (let lado = -1; lado <= 1; lado += 2) {
    ctx.save();
    ctx.scale(lado * abertura, 1);
    ctx.beginPath();
    ctx.moveTo(0.5, -5);
    ctx.bezierCurveTo(8, -26, 30, -32, 35, -20);
    ctx.bezierCurveTo(38, -10, 22, -2, 0.5, -1);
    ctx.closePath();
    preencher(ctx, cor, 0.5 * alfa);
    tracar(ctx, cor, 0.95 * alfa, 1.3);
    ctx.beginPath();
    ctx.moveTo(0.5, 0);
    ctx.bezierCurveTo(20, -1, 29, 12, 22, 22);
    ctx.bezierCurveTo(15, 30, 4, 18, 0.5, 6);
    ctx.closePath();
    preencher(ctx, cor, 0.36 * alfa);
    tracar(ctx, cor, 0.9 * alfa, 1.2);
    ctx.beginPath();
    ctx.moveTo(1, -3);
    ctx.lineTo(29, -22);
    ctx.moveTo(1, -2);
    ctx.lineTo(31, -13);
    ctx.moveTo(1, 2);
    ctx.lineTo(20, 17);
    tracar(ctx, cor, 0.45 * alfa, 0.8);
    circulo(ctx, 25, -19, 4.2);
    preencher(ctx, cor2, 0.85 * alfa);
    circulo(ctx, 25, -19, 1.7);
    preencher(ctx, fundo, 0.9 * alfa);
    circulo(ctx, 17, 13, 3);
    preencher(ctx, cor2, 0.6 * alfa);
    ctx.restore();
  }
  ctx.beginPath();
  ctx.ellipse(0, 3, 2.3, 13, 0, 0, TAU);
  preencher(ctx, cor2, 0.95 * alfa);
  circulo(ctx, 0, -11, 2.8);
  preencher(ctx, cor2, 0.95 * alfa);
  ctx.beginPath();
  ctx.moveTo(-1, -13);
  ctx.quadraticCurveTo(-3, -21, -8, -25);
  ctx.moveTo(1, -13);
  ctx.quadraticCurveTo(3, -21, 8, -25);
  tracar(ctx, cor2, 0.8 * alfa, 1);
  circulo(ctx, -8, -25, 1.5);
  preencher(ctx, cor2, 0.9 * alfa);
  circulo(ctx, 8, -25, 1.5);
  preencher(ctx, cor2, 0.9 * alfa);
}

function raminho(
  ctx: Ctx,
  x0: number,
  y0: number,
  cx: number,
  cy: number,
  x1: number,
  y1: number,
  cor: string,
  t: number,
  fase: number,
): void {
  const bal = 6 * Math.sin(t * 0.45 + fase);
  const xf = x1 + bal;
  ctx.beginPath();
  ctx.moveTo(x0, y0);
  ctx.quadraticCurveTo(cx, cy, xf, y1);
  tracar(ctx, cor, 0.5, 2);
  for (let k = 0; k < 5; k++) {
    const s = 0.25 + k * 0.17;
    const x = quad(x0, cx, xf, s);
    const y = quad(y0, cy, y1, s);
    const dir = Math.atan2(quad(y0, cy, y1, s + 0.02) - y, quad(x0, cx, xf, s + 0.02) - x);
    const lado = k % 2 === 0 ? 1 : -1;
    folha(ctx, x, y, dir + lado * 0.8 + 0.08 * Math.sin(t * 0.7 + k + fase), 26 - k * 2.5, cor, 0.85);
  }
}

const borboletas: DesenharCena = cena((ctx, t, m, fundo) => {
  raminho(ctx, -5, 612, 30, 520, 72, 430, m[2], t, 0);
  raminho(ctx, 1005, 612, 975, 520, 930, 445, m[2], t, 2);
  raminho(ctx, -5, -5, 70, 35, 160, 26, m[2], t, 4);

  // Rastros leves (quebram na volta pela borda).
  ctx.save();
  ctx.setLineDash([1.5, 7]);
  for (const b of BORBOLETAS) {
    ctx.beginPath();
    let px = 0;
    let py = 0;
    for (let k = 0; k < 9; k++) {
      const [x, y] = posBorboleta(b, t - k * 0.25);
      if (k === 0 || Math.hypot(x - px, y - py) > 60) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
      px = x;
      py = y;
    }
    tracar(ctx, m[b[5]], 0.2, 1.1);
  }
  ctx.restore();

  for (const b of BORBOLETAS) {
    const fase = b[7];
    const [x, y] = posBorboleta(b, t);
    const [xa, ya] = posBorboleta(b, t - 0.06);
    const bater = t * 6.5 + fase;
    const planeio = suaveEntre(0.55, 0.95, 0.5 + 0.5 * Math.sin(t * 0.35 + fase * 1.7));
    const amplitude = 1 - 0.75 * planeio;
    const abertura = 1 - amplitude * 0.85 * (0.5 - 0.5 * Math.cos(bater));
    const sobe = -3 * Math.sin(bater) * amplitude;
    ctx.save();
    ctx.translate(x, y + sobe);
    ctx.rotate(Math.atan2(y - ya, x - xa) + Math.PI / 2);
    ctx.scale(b[4], b[4]);
    borboleta(ctx, Math.max(0.1, abertura), m[b[5]], m[b[6]], fundo, alivio(x, y, 0.3));
    ctx.restore();
  }
});

// ----------------------------------------------------------------- células

/** [x, y, raio, cor, fase] */
const CELULAS: readonly Linha[] = [
  [85, 95, 82, 0, 0.3],
  [300, 52, 50, 1, 1.9],
  [560, 30, 44, 2, 3.6],
  [790, 92, 68, 3, 5.0],
  [955, 250, 58, 1, 2.4],
  [925, 480, 84, 0, 4.2],
  [690, 560, 52, 2, 0.8],
  [430, 568, 58, 3, 3.0],
  [175, 500, 78, 1, 5.7],
  [38, 315, 52, 2, 1.4],
];

/** [x, y, cor] dos bacilos livres entre as células. */
const BACILOS: readonly Linha[] = [
  [215, 150, 2],
  [660, 150, 0],
  [835, 255, 3],
  [165, 335, 0],
  [305, 470, 3],
  [590, 468, 1],
  [845, 372, 2],
];

function raioCelula(a: number, r: number, f: number, t: number): number {
  return (
    r *
    (1 +
      0.05 * Math.sin(3 * a + f + t * 0.55) +
      0.035 * Math.sin(5 * a - t * 0.4 + 2 * f) +
      0.025 * Math.sin(2 * a + t * 0.3 + f * 3))
  );
}

function contorno(ctx: Ctx, x: number, y: number, r: number, f: number, t: number, fator: number): void {
  ctx.beginPath();
  for (let k = 0; k <= 72; k++) {
    const a = (k * TAU) / 72;
    const rr = raioCelula(a, r, f, t) * fator;
    const px = x + Math.cos(a) * rr;
    const py = y + Math.sin(a) * rr;
    if (k === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
}

function capsula(ctx: Ctx, comp: number, larg: number): void {
  const h = comp / 2;
  const r = larg / 2;
  ctx.beginPath();
  ctx.moveTo(-h + r, -r);
  ctx.lineTo(h - r, -r);
  ctx.arc(h - r, 0, r, -Math.PI / 2, Math.PI / 2);
  ctx.lineTo(-h + r, r);
  ctx.arc(-h + r, 0, r, Math.PI / 2, (3 * Math.PI) / 2);
  ctx.closePath();
}

function mitocondria(ctx: Ctx, x: number, y: number, comp: number, larg: number, ang: number, cor: string): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(ang);
  capsula(ctx, comp, larg);
  preencher(ctx, cor, 0.22);
  tracar(ctx, cor, 0.85, 1.2);
  const r = larg / 2;
  const util = comp - 2 * r;
  ctx.beginPath();
  for (let i = 0; i <= 6; i++) {
    const px = -comp / 2 + r + (util * i) / 6;
    const py = (i % 2 === 0 ? -1 : 1) * r * 0.62;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  tracar(ctx, cor, 0.6, 0.9);
  ctx.restore();
}

function celula(ctx: Ctx, c: Linha, t: number, m: Manchas): void {
  const [cx, cy, R, ci, f] = c;
  const x = cx + 12 * Math.sin(t * 0.23 + f);
  const y = cy + 9 * Math.cos(t * 0.19 + f * 1.3);
  const giro = f + 0.12 * Math.sin(t * 0.15 + f) + t * 0.02;
  const cor = m[ci];
  const cor2 = m[(ci + 1) % 4];

  // Membrana em bicamada.
  contorno(ctx, x, y, R, f, t, 1);
  preencher(ctx, cor, 0.08);
  tracar(ctx, cor, 0.8, 2.2);
  contorno(ctx, x, y, R, f, t, 1 - 5 / R);
  tracar(ctx, cor, 0.32, 1);

  // Grânulos do citoplasma.
  for (let k = 0; k < 7; k++) {
    const a = ruido(f * 10 + k) * TAU + t * 0.05;
    const d = R * (0.25 + 0.6 * ruido(f * 20 + k));
    circulo(ctx, x + Math.cos(a) * d, y + Math.sin(a) * d, 1.2);
    preencher(ctx, cor, 0.35);
  }

  // Núcleo com envelope poroso, nucléolo e cromatina.
  const nx = x + Math.cos(giro) * R * 0.12;
  const ny = y + Math.sin(giro) * R * 0.12;
  const nr = R * 0.33;
  // Retículo endoplasmático: arcos concêntricos ao núcleo.
  for (let k = 0; k < 3; k++) {
    ctx.beginPath();
    ctx.arc(nx, ny, nr * (1.4 + k * 0.2), giro + 2.2 + k * 0.15, giro + 3.6 - k * 0.1);
    tracar(ctx, cor, 0.32, 1);
  }
  contorno(ctx, nx, ny, nr, f + 1.7, t * 0.6, 1);
  preencher(ctx, cor, 0.18);
  tracar(ctx, cor, 0.75, 1.4);
  ctx.save();
  ctx.setLineDash([4, 3]);
  contorno(ctx, nx, ny, nr, f + 1.7, t * 0.6, 1.14);
  tracar(ctx, cor, 0.4, 1);
  ctx.restore();
  circulo(ctx, nx + Math.cos(giro + 1) * nr * 0.3, ny + Math.sin(giro + 1) * nr * 0.3, nr * 0.28);
  preencher(ctx, cor, 0.55);
  for (let k = 0; k < 3; k++) {
    const a = giro + 2.5 + k * 1.3;
    ctx.beginPath();
    ctx.arc(nx + Math.cos(a) * nr * 0.45, ny + Math.sin(a) * nr * 0.45, nr * 0.22, a, a + 1.7);
    tracar(ctx, cor, 0.45, 1);
  }

  // Mitocôndrias.
  const quantas = R >= 50 ? 3 : 1;
  for (let k = 0; k < quantas; k++) {
    const a = giro + 1.2 + k * 2.1;
    const d = R * 0.62;
    mitocondria(
      ctx,
      x + Math.cos(a) * d,
      y + Math.sin(a) * d,
      R * 0.3,
      R * 0.12,
      a + Math.PI / 2 + 0.3 * Math.sin(t * 0.3 + k + f),
      cor2,
    );
  }

  // Vesículas orbitando devagar.
  for (let k = 0; k < 4; k++) {
    const a = giro * 0.5 + k * 1.57 + 0.6 + t * 0.08;
    const d = R * (0.45 + 0.25 * ruido(k + f * 5));
    circulo(ctx, x + Math.cos(a) * d, y + Math.sin(a) * d, 2 + 2.5 * ruido(k + f * 9));
    preencher(ctx, cor2, 0.25);
    tracar(ctx, cor2, 0.7, 1);
  }
}

const celulas: DesenharCena = cena((ctx, t, m) => {
  for (const c of CELULAS) celula(ctx, c, t, m);

  // Bacilos com flagelo ondulante.
  for (let i = 0; i < BACILOS.length; i++) {
    const [bx, by, ci] = BACILOS[i];
    const x = bx + 15 * Math.sin(t * 0.31 + i * 1.7);
    const y = by + 11 * Math.cos(t * 0.27 + i * 2.3);
    const alfa = alivio(x, y, 0.35);
    const cor = m[ci];
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(ruido(i + 70) * TAU + 0.25 * Math.sin(t * 0.2 + i));
    capsula(ctx, 22, 8);
    preencher(ctx, cor, 0.22 * alfa);
    tracar(ctx, cor, 0.75 * alfa, 1.2);
    ctx.beginPath();
    for (let k = 0; k <= 12; k++) {
      const px = -11 - k * 1.6;
      const py = Math.sin(k * 0.9 - t * 6 + i) * 2.4 * (k / 12);
      if (k === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    tracar(ctx, cor, 0.55 * alfa, 0.9);
    ctx.restore();
  }

  // Barra de escala do microscópio.
  ctx.beginPath();
  ctx.moveTo(790, 586);
  ctx.lineTo(870, 586);
  ctx.moveTo(790, 581);
  ctx.lineTo(790, 591);
  ctx.moveTo(870, 581);
  ctx.lineTo(870, 591);
  tracar(ctx, m[0], 0.45, 1.6);
});

// ---------------------------------------------------------------------- DNA

const PASSO_HELICE = TAU / 250;
const AMPLITUDE_HELICE = 44;
/** Defasagem entre as fitas: produz sulcos maior e menor. */
const DEFASAGEM_FITAS = 2.4;
/** Índices de cor dos pares de bases (A–T, T–A, G–C, C–G). */
const PARES: readonly (readonly [number, number])[] = [
  [2, 3],
  [3, 2],
  [0, 1],
  [1, 0],
];

function eixoDNA(x: number, cy: number, t: number, idx: number): number {
  return cy + 12 * Math.sin(x * 0.0045 + t * 0.3 + idx * 2.3);
}

function fitasDNA(
  ctx: Ctx,
  cy: number,
  fase: number,
  t: number,
  idx: number,
  frente: boolean,
  m: Manchas,
  fundo: string,
): void {
  for (let fita = 0; fita < 2; fita++) {
    ctx.beginPath();
    let aberto = false;
    for (let x = -20; x <= 1020; x += 5) {
      const th = PASSO_HELICE * x + fase + fita * DEFASAGEM_FITAS;
      const z = Math.cos(th);
      if (frente ? z < -0.2 : z > 0.2) {
        aberto = false;
        continue;
      }
      const y = eixoDNA(x, cy, t, idx) + AMPLITUDE_HELICE * Math.sin(th);
      if (aberto) ctx.lineTo(x, y);
      else {
        ctx.moveTo(x, y);
        aberto = true;
      }
    }
    if (frente) {
      tracar(ctx, m[fita], 0.9, 4.4);
      tracar(ctx, fundo, 0.28, 1.3);
    } else {
      tracar(ctx, m[fita], 0.3, 2.6);
    }
  }
}

function helice(ctx: Ctx, cy: number, fase: number, t: number, idx: number, m: Manchas, fundo: string): void {
  fitasDNA(ctx, cy, fase, t, idx, false, m, fundo);
  for (let i = 0; i < 42; i++) {
    const x = -12 + i * 25;
    const th = PASSO_HELICE * x + fase;
    const eixo = eixoDNA(x, cy, t, idx);
    const ya = eixo + AMPLITUDE_HELICE * Math.sin(th);
    const yb = eixo + AMPLITUDE_HELICE * Math.sin(th + DEFASAGEM_FITAS);
    const za = Math.cos(th);
    const zb = Math.cos(th + DEFASAGEM_FITAS);
    const alfa = 0.28 + (0.4 * ((za + zb) / 2 + 1)) / 2;
    const [pa, pb] = PARES[Math.floor(ruido(i * 7.3 + idx * 91) * 4) % 4];
    const ym = (ya + yb) / 2;
    const fenda = Math.sign(yb - ya) * Math.min(1.6, Math.abs(yb - ya) / 2);
    ctx.beginPath();
    ctx.moveTo(x, ya);
    ctx.lineTo(x, ym - fenda);
    tracar(ctx, m[pa], alfa, 2.8);
    ctx.beginPath();
    ctx.moveTo(x, ym + fenda);
    ctx.lineTo(x, yb);
    tracar(ctx, m[pb], alfa, 2.8);
    circulo(ctx, x, ya, 2.4 + za * 0.8);
    preencher(ctx, m[0], 0.35 + (0.35 * (za + 1)) / 2);
    circulo(ctx, x, yb, 2.4 + zb * 0.8);
    preencher(ctx, m[1], 0.35 + (0.35 * (zb + 1)) / 2);
  }
  fitasDNA(ctx, cy, fase, t, idx, true, m, fundo);
}

/** Anel de purina (hexágono + pentágono) ou pirimidina (só hexágono), lado `s`. */
function nucleotideo(ctx: Ctx, s: number, purina: boolean, cor: string, alfa: number): void {
  ctx.beginPath();
  for (let k = 0; k < 6; k++) {
    const a = Math.PI / 6 + (k * TAU) / 6;
    const px = Math.cos(a) * s;
    const py = Math.sin(a) * s;
    if (k === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  if (purina) {
    // Pentágono fundido na aresta direita do hexágono.
    const cx = s * (0.866 + 0.688);
    const r5 = s * 0.851;
    ctx.moveTo(Math.cos(Math.PI / 6) * s, Math.sin(Math.PI / 6) * s);
    for (let k = 1; k <= 3; k++) {
      const a = (144 - k * 72) * (Math.PI / 180);
      ctx.lineTo(cx + Math.cos(a) * r5, Math.sin(a) * r5);
    }
    ctx.lineTo(Math.cos(-Math.PI / 6) * s, Math.sin(-Math.PI / 6) * s);
  }
  // Grupo substituinte.
  ctx.moveTo(Math.cos((7 * Math.PI) / 6) * s, Math.sin((7 * Math.PI) / 6) * s);
  ctx.lineTo(Math.cos((7 * Math.PI) / 6) * s * 1.7, Math.sin((7 * Math.PI) / 6) * s * 1.7);
  preencher(ctx, cor, 0.06 * alfa);
  tracar(ctx, cor, 0.6 * alfa, 1.3);
}

const dna: DesenharCena = cena((ctx, t, m, fundo) => {
  // Nucleotídeos soltos subindo pelas laterais.
  for (let i = 0; i < 8; i++) {
    const direita = i >= 4;
    const x = (direita ? 860 : 50) + ruido(i + 3) * 90 + 10 * Math.sin(t * 0.4 + i);
    const y = modulo(ruido(i + 13) * 760 - t * 10, 760) - 80;
    const borda = suaveEntre(-80, 40, y) * (1 - suaveEntre(560, 680, y));
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(i + t * 0.2 * (i % 2 === 0 ? 1 : -1));
    nucleotideo(ctx, 9 + ruido(i + 23) * 3, ruido(i + 33) > 0.45, m[(i + 2) % 4], 0.55 * borda);
    ctx.restore();
  }

  helice(ctx, 100, t * 0.8, t, 0, m, fundo);
  helice(ctx, 500, t * 0.7 + 1.3, t, 1, m, fundo);
});

// --------------------------------------------------------------- neurônios

/** [soma x, soma y, raio, c1x, c1y, c2x, c2y, fim x, fim y, cor, semente] — axônio em Bézier cúbica. */
const NEURONIOS: readonly Linha[] = [
  [110, 130, 16, 230, 200, 330, 40, 440, 80, 0, 1],
  [895, 115, 15, 800, 190, 690, 20, 575, 75, 1, 2],
  [120, 470, 17, 230, 410, 320, 590, 440, 535, 2, 3],
  [880, 485, 16, 790, 410, 700, 600, 570, 545, 3, 4],
  [45, 300, 12, 60, 250, 120, 230, 160, 215, 1, 5],
  [955, 300, 12, 945, 350, 900, 385, 860, 400, 0, 6],
];

/** [x, y] de astrócitos discretos ao fundo. */
const ASTROCITOS: readonly Linha[] = [
  [330, 140],
  [680, 470],
  [260, 560],
  [770, 150],
];

function dendrito(
  ctx: Ctx,
  x: number,
  y: number,
  ang: number,
  comp: number,
  nivel: number,
  sem: number,
  t: number,
  cor: string,
): void {
  const a = ang + 0.07 * Math.sin(t * 0.55 + sem * 1.7 + nivel);
  const x2 = x + Math.cos(a) * comp;
  const y2 = y + Math.sin(a) * comp;
  const curva = (ruido(sem) - 0.5) * comp * 0.35;
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.quadraticCurveTo((x + x2) / 2 - Math.sin(a) * curva, (y + y2) / 2 + Math.cos(a) * curva, x2, y2);
  tracar(ctx, cor, 0.85 - nivel * 0.17, 2.8 - nivel * 0.85);
  if (nivel >= 2) {
    circulo(ctx, x2, y2, 1.1);
    preencher(ctx, cor, 0.5);
    return;
  }
  const abre = 0.32 + ruido(sem + 3) * 0.25;
  const fator = 0.6 + ruido(sem + 5) * 0.15;
  dendrito(ctx, x2, y2, a - abre, comp * fator, nivel + 1, sem * 2.1 + 1, t, cor);
  dendrito(ctx, x2, y2, a + abre, comp * fator, nivel + 1, sem * 2.1 + 2, t, cor);
}

function brilhoChegada(s: number): number {
  return Math.max(suaveEntre(0.86, 1, s), 1 - suaveEntre(0, 0.14, s));
}

function neuronio(ctx: Ctx, n: Linha, t: number, m: Manchas, fundo: string): void {
  const [sx, sy, R, c1x0, c1y0, c2x0, c2y0, ex, ey, ci, sem] = n;
  const cor = m[ci];
  const corPulso = m[(ci + 2) % 4];
  const c1x = c1x0 + 8 * Math.sin(t * 0.4 + sem);
  const c1y = c1y0 + 6 * Math.cos(t * 0.33 + sem);
  const c2x = c2x0 + 7 * Math.cos(t * 0.37 + sem * 2);
  const c2y = c2y0 + 8 * Math.sin(t * 0.29 + sem);
  const eixoAng = Math.atan2(c1y0 - sy, c1x0 - sx);

  // Dendritos ramificados, opostos ao axônio.
  for (let j = 0; j < 5; j++) {
    const ang = eixoAng + Math.PI + (j - 2) * 0.62 + (ruido(sem * 13 + j) - 0.5) * 0.35;
    const comp = 28 + ruido(sem * 7 + j) * 12 + R * 0.3;
    dendrito(ctx, sx + Math.cos(ang) * R * 0.7, sy + Math.sin(ang) * R * 0.7, ang, comp, 0, sem * 10 + j, t, cor);
  }

  // Axônio e bainha de mielina segmentada (nós de Ranvier nos vãos).
  ctx.beginPath();
  ctx.moveTo(sx, sy);
  ctx.bezierCurveTo(c1x, c1y, c2x, c2y, ex, ey);
  tracar(ctx, cor, 0.8, 1.8);
  ctx.beginPath();
  for (let s = 0.16; s + 0.07 < 0.88; s += 0.09) {
    for (let q = 0; q <= 4; q++) {
      const ss = s + (0.07 * q) / 4;
      const px = bez(sx, c1x, c2x, ex, ss);
      const py = bez(sy, c1y, c2y, ey, ss);
      if (q === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
  }
  tracar(ctx, cor, 0.3, 7);

  // Pulsos: posição ao longo do axônio e brilho dos botões na chegada.
  const periodo = 4.6 + ruido(sem * 3) * 2.4;
  const s0 = frac(t / periodo + ruido(sem));
  const s1 = frac(s0 + 0.5);
  const brilho = Math.max(brilhoChegada(s0), brilhoChegada(s1));

  // Terminais com botões sinápticos.
  const tang = Math.atan2(ey - c2y, ex - c2x);
  for (let b = -1; b <= 1; b++) {
    const a = tang + b * 0.6 + 0.08 * Math.sin(t * 0.5 + sem + b);
    const L = 18 + 6 * ruido(sem + b + 5);
    const bx = ex + Math.cos(a) * L;
    const by = ey + Math.sin(a) * L;
    ctx.beginPath();
    ctx.moveTo(ex, ey);
    ctx.quadraticCurveTo(ex + Math.cos(tang) * L * 0.5, ey + Math.sin(tang) * L * 0.5, bx, by);
    tracar(ctx, cor, 0.7, 1.3);
    if (brilho > 0.01) {
      circulo(ctx, bx, by, 3.6 + 5 * brilho);
      preencher(ctx, corPulso, 0.16 * brilho);
    }
    circulo(ctx, bx, by, 3.6);
    preencher(ctx, cor, 0.35 + 0.4 * brilho);
    tracar(ctx, cor, 0.9, 1.1);
  }

  // Soma (cobre a origem do axônio e dos dendritos).
  ctx.beginPath();
  for (let k = 0; k <= 40; k++) {
    const a = (k * TAU) / 40;
    const r = R * (1 + 0.22 * Math.cos(3 * (a - eixoAng)) + 0.06 * Math.sin(5 * a + t * 0.8 + sem));
    const px = sx + Math.cos(a) * r;
    const py = sy + Math.sin(a) * r;
    if (k === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  preencher(ctx, fundo, 1);
  preencher(ctx, cor, 0.35);
  tracar(ctx, cor, 0.95, 1.6);
  circulo(ctx, sx, sy, R * 0.42);
  preencher(ctx, fundo, 0.7);
  tracar(ctx, cor, 0.6, 1);
  circulo(ctx, sx + R * 0.08, sy - R * 0.06, R * 0.14);
  preencher(ctx, cor, 0.8);

  // Pulsos com rastro curto.
  for (let p = 0; p < 2; p++) {
    const s = p === 0 ? s0 : s1;
    const env = suaveEntre(0, 0.08, s) * (1 - suaveEntre(0.9, 1, s));
    if (env <= 0.001) continue;
    for (let k = 4; k >= 1; k--) {
      const ss = s - k * 0.016;
      if (ss < 0) continue;
      circulo(ctx, bez(sx, c1x, c2x, ex, ss), bez(sy, c1y, c2y, ey, ss), 3 - k * 0.45);
      preencher(ctx, corPulso, 0.5 * (1 - k / 5) * env);
    }
    const px = bez(sx, c1x, c2x, ex, s);
    const py = bez(sy, c1y, c2y, ey, s);
    circulo(ctx, px, py, 8);
    preencher(ctx, corPulso, 0.16 * env);
    circulo(ctx, px, py, 3.2);
    preencher(ctx, corPulso, 0.95 * env);
  }
}

function astrocito(ctx: Ctx, x: number, y: number, i: number, t: number, cor: string): void {
  ctx.beginPath();
  for (let k = 0; k < 7; k++) {
    const a = (k * TAU) / 7 + ruido(i * 9 + k) * 0.5;
    const L = 14 + ruido(i * 5 + k) * 9;
    const dobra = 4 * Math.sin(t * 0.4 + i + k);
    ctx.moveTo(x, y);
    ctx.quadraticCurveTo(
      x + Math.cos(a) * L * 0.5 - Math.sin(a) * dobra,
      y + Math.sin(a) * L * 0.5 + Math.cos(a) * dobra,
      x + Math.cos(a) * L,
      y + Math.sin(a) * L,
    );
  }
  tracar(ctx, cor, 0.22, 1);
  circulo(ctx, x, y, 4);
  preencher(ctx, cor, 0.22);
}

const neuronios: DesenharCena = cena((ctx, t, m, fundo) => {
  for (let i = 0; i < ASTROCITOS.length; i++) {
    const [x, y] = ASTROCITOS[i];
    astrocito(ctx, x, y, i, t, m[3]);
  }
  for (const n of NEURONIOS) neuronio(ctx, n, t, m, fundo);
});

// ----------------------------------------------------------------- contrato

export const cenas: Record<string, DesenharCena> = {
  polinizadores,
  borboletas,
  celulas,
  dna,
  neuronios,
};
