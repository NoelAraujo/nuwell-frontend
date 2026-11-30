import type { DesenharCena } from '../../contrato';
import { frac, ruido, suavizar } from '../comum';

/*
 * Fundos animados do grupo "matemática". Tudo é desenhado num espaço lógico
 * 1000 × 600 (escalado para largura × altura). Funções puras de t: nenhuma
 * aleatoriedade, nenhum estado entre quadros. A faixa central (20–80 % na
 * horizontal, 30–70 % na vertical) recebe peso de opacidade reduzido.
 */

const LARGURA = 1000;
const ALTURA = 600;
const TAU = Math.PI * 2;

/** 0,28 no miolo reservado ao título, 1 nas bordas. */
function pesoCentro(x: number, y: number): number {
  const dx = Math.max(200 - x, x - 800, 0) / 110;
  const dy = Math.max(180 - y, y - 420, 0) / 70;
  return 0.28 + 0.72 * suavizar(Math.max(dx, dy));
}

function iniciar(ctx: CanvasRenderingContext2D, largura: number, altura: number): void {
  ctx.save();
  ctx.scale(largura / LARGURA, altura / ALTURA);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
}

/* ------------------------------------------------------------------ */
/* cartesiano: plano com eixos, círculo trigonométrico gerando senoide, */
/* soma de Riemann com tangente móvel, rosácea polar e Lissajous.       */
/* ------------------------------------------------------------------ */

const cartesiano: DesenharCena = (ctx, { largura, altura, t, cores }) => {
  const [c0, c1, c2, c3] = cores.manchas;
  iniciar(ctx, largura, altura);

  const ox = 100;
  const oy = 500;

  // Grade milimetrada leve.
  ctx.lineWidth = 1;
  ctx.strokeStyle = c3;
  ctx.globalAlpha = 0.06;
  ctx.beginPath();
  for (let x = 50; x < LARGURA; x += 50) {
    ctx.moveTo(x, 0);
    ctx.lineTo(x, ALTURA);
  }
  for (let y = 0; y <= ALTURA; y += 50) {
    ctx.moveTo(0, y);
    ctx.lineTo(LARGURA, y);
  }
  ctx.stroke();

  // Eixos com marcas e setas.
  ctx.globalAlpha = 0.5;
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(0, oy);
  ctx.lineTo(978, oy);
  ctx.moveTo(ox, ALTURA);
  ctx.lineTo(ox, 222);
  for (let x = ox + 50; x < 960; x += 50) {
    ctx.moveTo(x, oy - 4);
    ctx.lineTo(x, oy + 4);
  }
  for (let y = oy - 50; y > 235; y -= 50) {
    ctx.moveTo(ox - 4, y);
    ctx.lineTo(ox + 4, y);
  }
  ctx.stroke();
  ctx.fillStyle = c3;
  ctx.beginPath();
  ctx.moveTo(992, oy);
  ctx.lineTo(976, oy - 5.5);
  ctx.lineTo(976, oy + 5.5);
  ctx.closePath();
  ctx.moveTo(ox, 208);
  ctx.lineTo(ox - 5.5, 224);
  ctx.lineTo(ox + 5.5, 224);
  ctx.closePath();
  ctx.fill();

  // Círculo trigonométrico na origem projetando seno e cosseno.
  const r = 55;
  const th = t * 0.7 + 0.6;
  const ang = th - Math.floor(th / TAU) * TAU;
  const px = ox + r * Math.cos(th);
  const py = oy - r * Math.sin(th);
  const x0 = 180;
  const k = 0.018;

  ctx.strokeStyle = c0;
  ctx.lineWidth = 1.5;
  ctx.globalAlpha = 0.5;
  ctx.beginPath();
  ctx.arc(ox, oy, r, 0, TAU);
  ctx.stroke();
  ctx.globalAlpha = 0.4 * suavizar(ang / 0.5) * suavizar((TAU - ang) / 0.5);
  ctx.beginPath();
  ctx.arc(ox, oy, 17, 0, -ang, true);
  ctx.stroke();
  ctx.globalAlpha = 0.8;
  ctx.beginPath();
  ctx.moveTo(ox, oy);
  ctx.lineTo(px, py);
  ctx.stroke();

  // Cosseno tracejado, seno contínuo.
  ctx.strokeStyle = c2;
  ctx.globalAlpha = 0.35;
  ctx.lineWidth = 1.4;
  ctx.setLineDash([6, 6]);
  ctx.beginPath();
  for (let x = x0; x <= LARGURA; x += 6) {
    const y = oy - r * Math.cos(th - (x - x0) * k);
    if (x === x0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.stroke();
  ctx.strokeStyle = c0;
  ctx.globalAlpha = 0.45;
  ctx.lineWidth = 1.1;
  ctx.setLineDash([3, 5]);
  ctx.beginPath();
  ctx.moveTo(px, py);
  ctx.lineTo(x0, py);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.globalAlpha = 0.8;
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  for (let x = x0; x <= LARGURA; x += 5) {
    const y = oy - r * Math.sin(th - (x - x0) * k);
    if (x === x0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.stroke();
  ctx.fillStyle = c0;
  ctx.globalAlpha = 0.95;
  ctx.beginPath();
  ctx.arc(px, py, 4, 0, TAU);
  ctx.moveTo(x0 + 4, py);
  ctx.arc(x0, py, 4, 0, TAU);
  ctx.fill();

  // Faixa superior: função, soma de Riemann e reta tangente.
  const f = (x: number): number =>
    112 + 38 * Math.sin(x * 0.0085 + t * 0.32) + 18 * Math.sin(x * 0.021 - t * 0.27 + 1.3);
  const base = 178;
  const passo = 38;
  ctx.fillStyle = c1;
  ctx.strokeStyle = c1;
  ctx.lineWidth = 1;
  ctx.globalAlpha = 0.08;
  ctx.beginPath();
  for (let x = 220; x + passo <= 990; x += passo) {
    const y = f(x + passo / 2);
    ctx.rect(x, y, passo, base - y);
  }
  ctx.fill();
  ctx.globalAlpha = 0.22;
  ctx.stroke();

  ctx.strokeStyle = c3;
  ctx.globalAlpha = 0.3;
  ctx.beginPath();
  ctx.moveTo(205, base);
  ctx.lineTo(LARGURA, base);
  ctx.stroke();

  ctx.strokeStyle = c1;
  ctx.globalAlpha = 0.85;
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  for (let x = 205; x <= LARGURA; x += 5) {
    const y = f(x);
    if (x === 205) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.stroke();

  const xt = 600 + 330 * Math.sin(t * 0.23);
  const yt = f(xt);
  const inclinacao = (f(xt + 1) - f(xt - 1)) / 2;
  const norma = Math.hypot(1, inclinacao);
  const ux = 85 / norma;
  const uy = (85 * inclinacao) / norma;
  ctx.strokeStyle = c2;
  ctx.lineWidth = 1.6;
  ctx.globalAlpha = 0.8;
  ctx.beginPath();
  ctx.moveTo(xt - ux, yt - uy);
  ctx.lineTo(xt + ux, yt + uy);
  ctx.stroke();
  ctx.setLineDash([3, 4]);
  ctx.globalAlpha = 0.4;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(xt, yt);
  ctx.lineTo(xt, base);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.fillStyle = cores.fundo;
  ctx.globalAlpha = 1;
  ctx.beginPath();
  ctx.arc(xt, yt, 5, 0, TAU);
  ctx.fill();
  ctx.globalAlpha = 0.95;
  ctx.lineWidth = 2;
  ctx.stroke();

  // Rosácea polar no canto superior esquerdo.
  const rcx = 100;
  const rcy = 112;
  const rr = 62;
  const giro = t * 0.12;
  const pulso = 0.84 + 0.16 * Math.sin(t * 0.45);
  ctx.strokeStyle = c3;
  ctx.lineWidth = 1;
  ctx.globalAlpha = 0.14;
  ctx.beginPath();
  ctx.arc(rcx, rcy, rr, 0, TAU);
  ctx.moveTo(rcx + rr * 0.5, rcy);
  ctx.arc(rcx, rcy, rr * 0.5, 0, TAU);
  for (let i = 0; i < 6; i++) {
    const a = (i * Math.PI) / 6;
    ctx.moveTo(rcx - (rr + 6) * Math.cos(a), rcy - (rr + 6) * Math.sin(a));
    ctx.lineTo(rcx + (rr + 6) * Math.cos(a), rcy + (rr + 6) * Math.sin(a));
  }
  ctx.stroke();
  ctx.beginPath();
  for (let i = 0; i <= 180; i++) {
    const a = (i / 180) * Math.PI;
    const raio = rr * pulso * Math.cos(3 * a);
    const x = rcx + raio * Math.cos(a + giro);
    const y = rcy + raio * Math.sin(a + giro);
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
  ctx.fillStyle = c3;
  ctx.globalAlpha = 0.07;
  ctx.fill();
  ctx.lineWidth = 1.7;
  ctx.globalAlpha = 0.65;
  ctx.stroke();

  // Curva de Lissajous à direita, com moldura e ponto móvel.
  const lx = 880;
  const ly = 310;
  const delta = t * 0.25;
  ctx.strokeStyle = c3;
  ctx.lineWidth = 1;
  ctx.globalAlpha = 0.12;
  ctx.strokeRect(lx - 78, ly - 92, 156, 184);
  ctx.strokeStyle = c2;
  ctx.lineWidth = 1.7;
  ctx.globalAlpha = 0.65;
  ctx.beginPath();
  for (let i = 0; i <= 220; i++) {
    const s = (i / 220) * TAU;
    const x = lx + 68 * Math.sin(3 * s + delta);
    const y = ly + 82 * Math.sin(2 * s);
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.stroke();
  const sl = t * 0.6;
  ctx.fillStyle = c2;
  ctx.globalAlpha = 0.95;
  ctx.beginPath();
  ctx.arc(lx + 68 * Math.sin(3 * sl + delta), ly + 82 * Math.sin(2 * sl), 3.8, 0, TAU);
  ctx.fill();

  ctx.restore();
};

/* ------------------------------------------------------------------ */
/* vetores: campo de quatro vórtices em órbita lenta + deriva; setas    */
/* numa grade esparsa e traçadores seguindo linhas de corrente.         */
/* ------------------------------------------------------------------ */

/** x, y, circulação (±1), raio da órbita, frequência, fase. */
const VORTICES: readonly number[] = [
  175, 145, 1, 28, 0.21, 0, 835, 455, 1, 30, 0.17, 2.1, 850, 140, -1, 24, 0.19, 4.2, 160, 465, -1, 26, 0.23, 1.1,
];
const N_VORTICES = 4;

const vetores: DesenharCena = (ctx, { largura, altura, t, cores }) => {
  const m = cores.manchas;
  iniciar(ctx, largura, altura);

  const centros = new Float64Array(N_VORTICES * 2);
  for (let k = 0; k < N_VORTICES; k++) {
    const b = k * 6;
    const a = t * VORTICES[b + 4] + VORTICES[b + 5];
    centros[k * 2] = VORTICES[b] + VORTICES[b + 3] * Math.cos(a);
    centros[k * 2 + 1] = VORTICES[b + 1] + VORTICES[b + 3] * Math.sin(a);
  }
  const derivaX = 0.22 + 0.08 * Math.sin(t * 0.13);
  const derivaY = 0.06 * Math.sin(t * 0.17 + 1);
  const v = new Float64Array(2);
  const campo = (x: number, y: number): void => {
    let vx = derivaX;
    let vy = derivaY;
    for (let k = 0; k < N_VORTICES; k++) {
      const dx = x - centros[k * 2];
      const dy = y - centros[k * 2 + 1];
      const g = (120 * VORTICES[k * 6 + 2]) / (dx * dx + dy * dy + 3600);
      vx -= dy * g;
      vy += dx * g;
    }
    v[0] = vx;
    v[1] = vy;
  };

  // Setas na grade (o miolo fica vazio).
  ctx.lineWidth = 1.6;
  for (let j = 0; j < 6; j++) {
    for (let i = 0; i < 11; i++) {
      const x = 45 + i * 91;
      const y = 50 + j * 100;
      const w = pesoCentro(x, y);
      if (w < 0.3) continue;
      campo(x, y);
      const mag = Math.hypot(v[0], v[1]);
      if (mag < 1e-6) continue;
      const forca = Math.min(1, mag / 0.8);
      const ux = v[0] / mag;
      const uy = v[1] / mag;
      const meio = (12 + 20 * forca) / 2;
      const cor = m[Math.floor(ruido(i * 17 + j * 31) * 3)];
      const tx = x + ux * meio;
      const ty = y + uy * meio;
      ctx.globalAlpha = (0.3 + 0.45 * forca) * w;
      ctx.strokeStyle = cor;
      ctx.fillStyle = cor;
      ctx.beginPath();
      ctx.moveTo(x - ux * meio, y - uy * meio);
      ctx.lineTo(tx - ux * 4, ty - uy * 4);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(tx, ty);
      ctx.lineTo(tx - ux * 7.5 - uy * 3.6, ty - uy * 7.5 + ux * 3.6);
      ctx.lineTo(tx - ux * 7.5 + uy * 3.6, ty - uy * 7.5 - ux * 3.6);
      ctx.closePath();
      ctx.fill();
    }
  }

  // Marcadores dos vórtices: ⊙ (sai do plano) e ⊗ (entra).
  ctx.strokeStyle = m[3];
  ctx.fillStyle = m[3];
  for (let k = 0; k < N_VORTICES; k++) {
    const cx = centros[k * 2];
    const cy = centros[k * 2 + 1];
    const sinal = VORTICES[k * 6 + 2];
    ctx.globalAlpha = 0.3;
    ctx.lineWidth = 1.2;
    ctx.setLineDash([4, 6]);
    ctx.lineDashOffset = -sinal * t * 8;
    ctx.beginPath();
    ctx.arc(cx, cy, 26, 0, TAU);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.globalAlpha = 0.6;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(cx, cy, 9, 0, TAU);
    ctx.stroke();
    if (sinal > 0) {
      ctx.beginPath();
      ctx.arc(cx, cy, 2.6, 0, TAU);
      ctx.fill();
    } else {
      ctx.beginPath();
      ctx.moveTo(cx - 4.5, cy - 4.5);
      ctx.lineTo(cx + 4.5, cy + 4.5);
      ctx.moveTo(cx + 4.5, cy - 4.5);
      ctx.lineTo(cx - 4.5, cy + 4.5);
      ctx.stroke();
    }
  }

  // Traçadores: trecho de linha de corrente com cauda que esmaece.
  const PASSOS = 72;
  const CAUDA = 18;
  const H = 6;
  ctx.lineWidth = 1.8;
  for (let k = 0; k < 10; k++) {
    const vi = k % N_VORTICES;
    const periodo = 8 + 5 * ruido(k * 3.1 + 2);
    const fase = frac(t / periodo + ruido(k * 7.3 + 1));
    const envelope = Math.sin(Math.PI * fase);
    const angulo = ruido(k * 5.7 + 3) * TAU;
    const raio = 50 + 70 * ruido(k * 9.1 + 4);
    let x = centros[vi * 2] + raio * Math.cos(angulo);
    let y = centros[vi * 2 + 1] + raio * Math.sin(angulo);
    const cabeca = fase * PASSOS;
    const inteiro = Math.floor(cabeca);
    const cor = m[k % 4];
    ctx.strokeStyle = cor;
    ctx.fillStyle = cor;
    let vivo = true;
    for (let s = 0; s <= inteiro; s++) {
      campo(x, y);
      const mag = Math.hypot(v[0], v[1]);
      if (mag < 1e-4) {
        vivo = false;
        break;
      }
      const passo = s < inteiro ? H : H * (cabeca - inteiro);
      const nx = x + (v[0] / mag) * passo;
      const ny = y + (v[1] / mag) * passo;
      const idade = s - (inteiro - CAUDA);
      if (idade > 0) {
        ctx.globalAlpha = 0.7 * envelope * pesoCentro(nx, ny) * (idade / CAUDA);
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(nx, ny);
        ctx.stroke();
      }
      x = nx;
      y = ny;
    }
    if (vivo) {
      ctx.globalAlpha = 0.9 * envelope * pesoCentro(x, y);
      ctx.beginPath();
      ctx.arc(x, y, 3, 0, TAU);
      ctx.fill();
    }
  }

  ctx.restore();
};

/* ------------------------------------------------------------------ */
/* grafo: nós na periferia, arestas finas, sinais percorrendo arestas e */
/* anéis suaves na chegada; hubs com anel tracejado girando.            */
/* ------------------------------------------------------------------ */

const NOS: readonly number[] = [
  70, 90, 190, 58, 118, 200, 58, 332, 172, 300, 92, 462, 212, 522, 330, 92, 462, 52, 592, 108, 702, 58, 832, 100, 942,
  62, 902, 222, 800, 282, 942, 372, 850, 470, 932, 552, 702, 532, 562, 492, 420, 552, 318, 462,
];
const N_NOS = NOS.length / 2;
const ARESTAS: readonly number[] = [
  0, 1, 0, 2, 1, 2, 1, 7, 2, 4, 2, 3, 3, 4, 3, 5, 4, 5, 5, 6, 4, 6, 6, 21, 21, 20, 20, 19, 19, 18, 18, 16, 16, 17, 17,
  15, 15, 16, 15, 14, 14, 13, 13, 12, 13, 11, 11, 12, 11, 10, 10, 9, 9, 8, 8, 7, 7, 2, 14, 16, 19, 21, 18, 17, 14, 11,
  4, 21, 9, 11,
];
const N_ARESTAS = ARESTAS.length / 2;

const grafo: DesenharCena = (ctx, { largura, altura, t, cores }) => {
  const m = cores.manchas;
  iniciar(ctx, largura, altura);

  const pos = new Float64Array(N_NOS * 2);
  const grau = new Uint8Array(N_NOS);
  for (let i = 0; i < N_NOS; i++) {
    pos[i * 2] = NOS[i * 2] + 7 * Math.sin(t * 0.37 + i * 1.9);
    pos[i * 2 + 1] = NOS[i * 2 + 1] + 6 * Math.cos(t * 0.31 + i * 2.7);
  }
  for (let e = 0; e < N_ARESTAS; e++) {
    grau[ARESTAS[e * 2]]++;
    grau[ARESTAS[e * 2 + 1]]++;
  }
  const raioNo = (i: number): number => 4 + 1.3 * grau[i];

  // Arestas.
  ctx.strokeStyle = m[3];
  ctx.lineWidth = 1.3;
  for (let e = 0; e < N_ARESTAS; e++) {
    const a = ARESTAS[e * 2];
    const b = ARESTAS[e * 2 + 1];
    const ax = pos[a * 2];
    const ay = pos[a * 2 + 1];
    const bx = pos[b * 2];
    const by = pos[b * 2 + 1];
    ctx.globalAlpha = 0.3 * pesoCentro((ax + bx) / 2, (ay + by) / 2);
    ctx.beginPath();
    ctx.moveTo(ax, ay);
    ctx.lineTo(bx, by);
    ctx.stroke();
  }

  // Sinais viajando (dois terços das arestas).
  for (let e = 0; e < N_ARESTAS; e++) {
    if (e % 3 === 2) continue;
    const ida = e % 2 === 0;
    const a = ARESTAS[e * 2 + (ida ? 0 : 1)];
    const b = ARESTAS[e * 2 + (ida ? 1 : 0)];
    const ax = pos[a * 2];
    const ay = pos[a * 2 + 1];
    const bx = pos[b * 2];
    const by = pos[b * 2 + 1];
    const p = frac(t / (3.6 + 3.2 * ruido(e * 4.1 + 7)) + ruido(e * 2.3 + 11));
    const q = suavizar(p);
    const qc = suavizar(Math.max(0, p - 0.08));
    const env = suavizar(p / 0.12) * suavizar((1 - p) / 0.12);
    const x = ax + (bx - ax) * q;
    const y = ay + (by - ay) * q;
    const w = pesoCentro(x, y);
    const cor = m[e % 3];
    ctx.strokeStyle = cor;
    ctx.fillStyle = cor;
    ctx.lineWidth = 2.4;
    ctx.globalAlpha = 0.45 * env * w;
    ctx.beginPath();
    ctx.moveTo(ax + (bx - ax) * qc, ay + (by - ay) * qc);
    ctx.lineTo(x, y);
    ctx.stroke();
    ctx.globalAlpha = 0.9 * env * w;
    ctx.beginPath();
    ctx.arc(x, y, 3.4, 0, TAU);
    ctx.fill();
  }

  // Nós.
  for (let i = 0; i < N_NOS; i++) {
    const x = pos[i * 2];
    const y = pos[i * 2 + 1];
    const w = pesoCentro(x, y);
    const r = raioNo(i);
    const cor = m[i % 3];
    ctx.globalAlpha = 1;
    ctx.fillStyle = cores.fundo;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, TAU);
    ctx.fill();
    ctx.fillStyle = cor;
    ctx.globalAlpha = 0.12 * w;
    ctx.fill();
    ctx.strokeStyle = cor;
    ctx.lineWidth = 1.6;
    ctx.globalAlpha = 0.85 * w;
    ctx.stroke();
    ctx.globalAlpha = 0.8 * w;
    ctx.beginPath();
    ctx.arc(x, y, 2, 0, TAU);
    ctx.fill();
    if (grau[i] >= 4) {
      ctx.globalAlpha = 0.4 * w;
      ctx.lineWidth = 1.1;
      ctx.setLineDash([3, 4]);
      ctx.lineDashOffset = (i % 2 === 0 ? 1 : -1) * t * 6;
      ctx.beginPath();
      ctx.arc(x, y, r + 6, 0, TAU);
      ctx.stroke();
      ctx.setLineDash([]);
    }
  }

  // Anéis de chegada: expandem e somem logo após um sinal atingir o nó.
  ctx.lineWidth = 1.3;
  for (let e = 0; e < N_ARESTAS; e++) {
    if (e % 3 === 2) continue;
    const p = frac(t / (3.6 + 3.2 * ruido(e * 4.1 + 7)) + ruido(e * 2.3 + 11));
    if (p >= 0.22) continue;
    const b = ARESTAS[e * 2 + (e % 2 === 0 ? 1 : 0)];
    const x = pos[b * 2];
    const y = pos[b * 2 + 1];
    const u = p / 0.22;
    ctx.strokeStyle = m[e % 3];
    ctx.globalAlpha = 0.35 * (1 - u) * pesoCentro(x, y);
    ctx.beginPath();
    ctx.arc(x, y, raioNo(b) + 3 + 16 * u, 0, TAU);
    ctx.stroke();
  }

  ctx.restore();
};

/* ------------------------------------------------------------------ */
/* tesselacao: favo hexagonal em que cada célula é um "cubo" isométrico */
/* (três losangos sombreados). Uma onda diagonal gira as divisões em    */
/* passos de 120° com pausa suave entre as fases.                       */
/* ------------------------------------------------------------------ */

const ALFAS_FACES: readonly number[] = [0.22, 0.12, 0.05];

function caminhoHex(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number): void {
  ctx.beginPath();
  for (let n = 0; n < 6; n++) {
    const a = Math.PI / 6 + (n * Math.PI) / 3;
    const x = cx + r * Math.cos(a);
    const y = cy + r * Math.sin(a);
    if (n === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
}

const tesselacao: DesenharCena = (ctx, { largura, altura, t, cores }) => {
  const m = cores.manchas;
  iniciar(ctx, largura, altura);

  const R = 64;
  const W = R * Math.sqrt(3);
  const H = 1.5 * R;

  for (let j = 0; j < 7; j++) {
    const cy = 20 + j * H;
    for (let i = 0; i < 10; i++) {
      const cx = i * W + (j % 2 === 1 ? W / 2 : 0);
      const w = pesoCentro(cx, cy);
      const h = ruido(i * 13.7 + j * 29.3);
      const cor = m[Math.floor(h * 4) % 4];

      // Fase da onda: rotação de 120° com aceleração e frenagem suaves.
      const p = t * 0.14 + cx * 0.0011 + cy * 0.0006 + (h - 0.5) * 0.12;
      const k = Math.floor(p);
      const f = p - k;
      const theta = Math.PI / 2 + (k + f - Math.sin(TAU * f) / TAU) * (TAU / 3);

      ctx.save();
      caminhoHex(ctx, cx, cy, R * 0.95);
      ctx.clip();
      ctx.fillStyle = cor;
      for (let q = 0; q < 3; q++) {
        const a = theta + (q * TAU) / 3;
        ctx.globalAlpha = ALFAS_FACES[q] * w;
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.lineTo(cx + 2 * R * Math.cos(a), cy + 2 * R * Math.sin(a));
        ctx.lineTo(cx + 2 * R * Math.cos(a + TAU / 6), cy + 2 * R * Math.sin(a + TAU / 6));
        ctx.lineTo(cx + 2 * R * Math.cos(a + TAU / 3), cy + 2 * R * Math.sin(a + TAU / 3));
        ctx.closePath();
        ctx.fill();
      }
      ctx.strokeStyle = cor;
      ctx.lineWidth = 1.1;
      ctx.globalAlpha = 0.3 * w;
      ctx.beginPath();
      for (let q = 0; q < 3; q++) {
        const a = theta + (q * TAU) / 3;
        ctx.moveTo(cx, cy);
        ctx.lineTo(cx + R * Math.cos(a), cy + R * Math.sin(a));
      }
      ctx.stroke();
      ctx.restore();

      caminhoHex(ctx, cx, cy, R * 0.95);
      ctx.strokeStyle = cor;
      ctx.lineWidth = 1.3;
      ctx.globalAlpha = 0.42 * w;
      ctx.stroke();
      ctx.fillStyle = cor;
      ctx.globalAlpha = 0.55 * w;
      ctx.beginPath();
      ctx.arc(cx, cy, 2, 0, TAU);
      ctx.fill();
    }
  }

  ctx.restore();
};

/* ------------------------------------------------------------------ */
/* bits: trilhas de circuito (cantos chanfrados, vias e pads) por onde  */
/* passam pacotes esparsos de 8 bits desenhados como glifos vetoriais.  */
/* ------------------------------------------------------------------ */

const CAMINHOS: readonly (readonly number[])[] = [
  [-20, 60, 290, 60, 330, 100, 670, 100, 710, 60, 1020, 60],
  [60, -20, 60, 240, 100, 280, 100, 620],
  [940, 620, 940, 360, 900, 320, 900, -20],
  [1020, 545, 690, 545, 650, 505, 350, 505, 310, 545, -20, 545],
  [210, 170, 240, 140, 740, 140, 770, 170],
  [790, 430, 760, 460, 260, 460, 230, 430],
];
const VELOCIDADES_BITS: readonly number[] = [34, 28, 30, 36, 24, 26];
const ESPACO_BITS = 19;
const GRUPO_BITS = 10;

function comprimento(c: readonly number[]): number {
  let s = 0;
  for (let i = 2; i < c.length; i += 2) s += Math.hypot(c[i] - c[i - 2], c[i + 1] - c[i - 1]);
  return s;
}

function pontoEm(c: readonly number[], d: number, saida: Float64Array): void {
  let resto = d;
  for (let i = 2; i < c.length; i += 2) {
    const dx = c[i] - c[i - 2];
    const dy = c[i + 1] - c[i - 1];
    const seg = Math.hypot(dx, dy);
    if (resto <= seg || i === c.length - 2) {
      const u = seg > 0 ? Math.min(1, resto / seg) : 0;
      saida[0] = c[i - 2] + dx * u;
      saida[1] = c[i - 1] + dy * u;
      return;
    }
    resto -= seg;
  }
  saida[0] = c[0];
  saida[1] = c[1];
}

function dentroDaTela(x: number, y: number): boolean {
  return x > 0 && x < LARGURA && y > 0 && y < ALTURA;
}

const bits: DesenharCena = (ctx, { largura, altura, t, cores }) => {
  const m = cores.manchas;
  iniciar(ctx, largura, altura);
  const pt = new Float64Array(2);

  // Trilhas, vias e pads.
  for (let p = 0; p < CAMINHOS.length; p++) {
    const c = CAMINHOS[p];
    const cor = m[2 + (p % 2)];
    ctx.strokeStyle = cor;
    ctx.fillStyle = cor;
    ctx.lineWidth = 1.4;
    for (let i = 2; i < c.length; i += 2) {
      ctx.globalAlpha = 0.28 * pesoCentro((c[i] + c[i - 2]) / 2, (c[i + 1] + c[i - 1]) / 2);
      ctx.beginPath();
      ctx.moveTo(c[i - 2], c[i - 1]);
      ctx.lineTo(c[i], c[i + 1]);
      ctx.stroke();
    }
    ctx.lineWidth = 1.2;
    for (let i = 2; i < c.length - 2; i += 2) {
      ctx.globalAlpha = 0.4 * pesoCentro(c[i], c[i + 1]);
      ctx.beginPath();
      ctx.arc(c[i], c[i + 1], 2.8, 0, TAU);
      ctx.stroke();
    }
    for (let i = 0; i < c.length; i += c.length - 2) {
      const x = c[i];
      const y = c[i + 1];
      if (!dentroDaTela(x, y)) continue;
      const w = pesoCentro(x, y);
      ctx.globalAlpha = 0.15 * w;
      ctx.fillRect(x - 6, y - 6, 12, 12);
      ctx.globalAlpha = 0.55 * w;
      ctx.strokeRect(x - 6, y - 6, 12, 12);
    }
  }

  // Pacotes de bits: cada posição carrega sempre o mesmo valor enquanto viaja.
  ctx.lineWidth = 1.6;
  for (let p = 0; p < CAMINHOS.length; p++) {
    const c = CAMINHOS[p];
    const total = comprimento(c);
    const desloc = t * VELOCIDADES_BITS[p];
    const nMin = Math.ceil(-desloc / ESPACO_BITS);
    const nMax = Math.floor((total - desloc) / ESPACO_BITS);
    for (let n = nMin; n <= nMax; n++) {
      const g = Math.floor(n / GRUPO_BITS);
      const k = n - g * GRUPO_BITS;
      if (k === 0 || k === GRUPO_BITS - 1) continue;
      if (ruido(g * 7.7 + p * 101.3) < 0.6) continue;
      const u = n * ESPACO_BITS + desloc;
      const fade = Math.max(0, Math.min(1, u / 50, (total - u) / 50));
      if (fade <= 0) continue;
      pontoEm(c, u, pt);
      const x = pt[0];
      const y = pt[1];
      const um = ruido(n * 3.3 + p * 57.1) > 0.5;

      ctx.globalAlpha = fade;
      ctx.fillStyle = cores.fundo;
      ctx.fillRect(x - 5.5, y - 8, 11, 16);

      ctx.globalAlpha = 0.85 * fade * pesoCentro(x, y);
      ctx.strokeStyle = um ? m[1] : m[0];
      ctx.beginPath();
      if (um) {
        ctx.moveTo(x - 2.6, y - 3.2);
        ctx.lineTo(x + 0.4, y - 5.6);
        ctx.lineTo(x + 0.4, y + 5.6);
        ctx.moveTo(x - 2.6, y + 5.6);
        ctx.lineTo(x + 3.4, y + 5.6);
      } else {
        ctx.ellipse(x, y, 3.4, 5.4, 0, 0, TAU);
      }
      ctx.stroke();
    }
  }

  ctx.restore();
};

export const cenas: Record<string, DesenharCena> = {
  cartesiano,
  vetores,
  grafo,
  tesselacao,
  bits,
};
