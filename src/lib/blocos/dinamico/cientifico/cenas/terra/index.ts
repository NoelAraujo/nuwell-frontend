import type { DesenharCena } from '../../contrato';
import { comAlfa, frac, limitar, ruido, suaveEntre } from '../comum';

/*
 * Grupo "terra": cinco fundos acadêmicos em Canvas 2D.
 * Canvas lógico 1000 × 600; t em segundos (já multiplicado pela velocidade).
 * Tudo é função pura de t: nenhum estado global mutável, nenhum Math.random.
 * O centro (20–80 % × 30–70 %) fica propositalmente mais vazio para títulos.
 */

type Quadro = Parameters<DesenharCena>[1];
type Ctx = CanvasRenderingContext2D;

const LARG = 1000;
const ALT = 600;
const TAU = Math.PI * 2;

// ---------------------------------------------------------------------------
// Auxiliares gerais
// ---------------------------------------------------------------------------

/** 1 nas bordas, ~0,22 no miolo reservado ao título. */
function pesoBorda(x: number, y: number): number {
  const dx = (x - 500) / 330;
  const dy = (y - 300) / 150;
  return 0.22 + 0.78 * suaveEntre(0.5, 1.3, dx * dx + dy * dy);
}

function preparar(ctx: Ctx, q: Quadro): void {
  ctx.save();
  ctx.scale(q.largura / LARG, q.altura / ALT);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.setLineDash([]);
}

function seta(ctx: Ctx, x: number, y: number, ang: number, comp: number, cabeca: number): void {
  const cx = Math.cos(ang);
  const sy = Math.sin(ang);
  const x0 = x - cx * comp * 0.5;
  const y0 = y - sy * comp * 0.5;
  const x1 = x + cx * comp * 0.5;
  const y1 = y + sy * comp * 0.5;
  ctx.beginPath();
  ctx.moveTo(x0, y0);
  ctx.lineTo(x1, y1);
  ctx.moveTo(x1 - cx * cabeca - sy * cabeca * 0.6, y1 - sy * cabeca + cx * cabeca * 0.6);
  ctx.lineTo(x1, y1);
  ctx.lineTo(x1 - cx * cabeca + sy * cabeca * 0.6, y1 - sy * cabeca - cx * cabeca * 0.6);
  ctx.stroke();
}

// ---------------------------------------------------------------------------
// Marching squares (curvas de nível e isóbaras)
// ---------------------------------------------------------------------------

const PASSO = 12.5;
const NX = 81; // 0..1000
const NY = 49; // 0..600

function interp(p: number, q: number, nivel: number): number {
  const d = q - p;
  return d === 0 ? 0.5 : (nivel - p) / d;
}

/** Acrescenta ao caminho atual os segmentos da isolinha `nivel`. */
function contornos(ctx: Ctx, v: Float32Array, nivel: number): void {
  for (let j = 0; j < NY - 1; j++) {
    const y0 = j * PASSO;
    const y1 = y0 + PASSO;
    for (let i = 0; i < NX - 1; i++) {
      const k = j * NX + i;
      const a = v[k];
      const b = v[k + 1];
      const c = v[k + NX + 1];
      const d = v[k + NX];
      const caso = (a > nivel ? 8 : 0) | (b > nivel ? 4 : 0) | (c > nivel ? 2 : 0) | (d > nivel ? 1 : 0);
      if (caso === 0 || caso === 15) continue;
      const x0 = i * PASSO;
      const x1 = x0 + PASSO;
      const tx = x0 + PASSO * interp(a, b, nivel);
      const ry = y0 + PASSO * interp(b, c, nivel);
      const bx = x0 + PASSO * interp(d, c, nivel);
      const ly = y0 + PASSO * interp(a, d, nivel);
      switch (caso) {
        case 1:
        case 14:
          ctx.moveTo(x0, ly);
          ctx.lineTo(bx, y1);
          break;
        case 2:
        case 13:
          ctx.moveTo(bx, y1);
          ctx.lineTo(x1, ry);
          break;
        case 3:
        case 12:
          ctx.moveTo(x0, ly);
          ctx.lineTo(x1, ry);
          break;
        case 4:
        case 11:
          ctx.moveTo(tx, y0);
          ctx.lineTo(x1, ry);
          break;
        case 5:
          ctx.moveTo(tx, y0);
          ctx.lineTo(x0, ly);
          ctx.moveTo(bx, y1);
          ctx.lineTo(x1, ry);
          break;
        case 6:
        case 9:
          ctx.moveTo(tx, y0);
          ctx.lineTo(bx, y1);
          break;
        case 7:
        case 8:
          ctx.moveTo(tx, y0);
          ctx.lineTo(x0, ly);
          break;
        case 10:
          ctx.moveTo(tx, y0);
          ctx.lineTo(x1, ry);
          ctx.moveTo(x0, ly);
          ctx.lineTo(bx, y1);
          break;
      }
    }
  }
}

// ---------------------------------------------------------------------------
// 1. Topografia
// ---------------------------------------------------------------------------

/** [x, y, amplitude, raio, fase]. Amplitude negativa = depressão. */
const COLINAS: readonly (readonly [number, number, number, number, number])[] = [
  [140, 120, 1.05, 170, 0.0],
  [870, 125, 0.92, 155, 1.7],
  [895, 495, 1.12, 185, 3.1],
  [105, 495, 0.84, 160, 4.4],
  [340, 615, 0.55, 115, 5.2],
  [690, -25, 0.6, 125, 2.3],
  [565, 600, -0.6, 105, 0.9],
];

const NIVEIS_NEGATIVOS: readonly number[] = [-0.12, -0.24, -0.36, -0.48];

const topografia: DesenharCena = (ctx, q) => {
  const { t, cores } = q;
  const m = cores.manchas;
  preparar(ctx, q);

  const nC = COLINAS.length;
  const par = new Float32Array(nC * 4);
  for (let c = 0; c < nC; c++) {
    const [bx, by, amp, raio, fase] = COLINAS[c];
    par[c * 4] = bx + 26 * Math.sin(t * 0.13 + fase);
    par[c * 4 + 1] = by + 18 * Math.sin(t * 0.11 + fase * 1.7);
    par[c * 4 + 2] = amp * (1 + 0.06 * Math.sin(t * 0.29 + fase * 2.1));
    par[c * 4 + 3] = 1 / (raio * raio);
  }

  // Campo de altitude com deformação de domínio: as curvas ondulam devagar.
  const campo = new Float32Array(NX * NY);
  for (let j = 0; j < NY; j++) {
    const y = j * PASSO;
    for (let i = 0; i < NX; i++) {
      const x = i * PASSO;
      const wx = x + 18 * Math.sin(y * 0.012 + t * 0.21);
      const wy = y + 14 * Math.sin(x * 0.01 - t * 0.17);
      let v = 0;
      for (let c = 0; c < nC; c++) {
        const dx = wx - par[c * 4];
        const dy = wy - par[c * 4 + 1];
        v += par[c * 4 + 2] * Math.exp(-(dx * dx + dy * dy) * par[c * 4 + 3]);
      }
      campo[j * NX + i] = v;
    }
  }

  // Cruzetas de quadrícula, só fora do miolo.
  ctx.strokeStyle = m[3];
  ctx.globalAlpha = 0.2;
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let gx = 100; gx <= 900; gx += 100) {
    for (let gy = 100; gy <= 500; gy += 100) {
      if (pesoBorda(gx, gy) < 0.7) continue;
      ctx.moveTo(gx - 4, gy);
      ctx.lineTo(gx + 4, gy);
      ctx.moveTo(gx, gy - 4);
      ctx.lineTo(gx, gy + 4);
    }
  }
  ctx.stroke();

  // Curvas positivas: os níveis sobem devagar, então os anéis nascem nos picos
  // e se afastam. Cada curva mantém identidade (cor e "curva mestra").
  const S = 0.07;
  const avanco = t * 0.075;
  const f = frac(avanco);
  const base = Math.floor(avanco);
  for (let k = 1; k <= 16; k++) {
    const nivel = (k - f) * S;
    const a = limitar((nivel - 0.03) / S, 0, 1) * limitar((16 * S - nivel) / S, 0, 1);
    if (a < 0.01) continue;
    const n = k + base;
    const mestra = n % 5 === 0;
    ctx.strokeStyle = m[Math.floor(n / 5) % 4];
    ctx.globalAlpha = a * (mestra ? 0.8 : 0.42);
    ctx.lineWidth = mestra ? 2.1 : 1.1;
    ctx.beginPath();
    contornos(ctx, campo, nivel);
    ctx.stroke();
  }

  // Depressão: curvas tracejadas.
  ctx.setLineDash([5, 5]);
  ctx.strokeStyle = m[3];
  ctx.lineWidth = 1.1;
  for (let k = 0; k < NIVEIS_NEGATIVOS.length; k++) {
    ctx.globalAlpha = 0.5 - k * 0.06;
    ctx.beginPath();
    contornos(ctx, campo, NIVEIS_NEGATIVOS[k]);
    ctx.stroke();
  }
  ctx.setLineDash([]);

  // Marcadores de cume (inversão aproximada da deformação).
  ctx.fillStyle = m[3];
  ctx.globalAlpha = 0.6;
  for (let c = 0; c < 4; c++) {
    const cx = par[c * 4];
    const cy = par[c * 4 + 1];
    let px = cx;
    let py = cy;
    for (let it = 0; it < 4; it++) {
      px = cx - 18 * Math.sin(py * 0.012 + t * 0.21);
      py = cy - 14 * Math.sin(px * 0.01 - t * 0.17);
    }
    ctx.beginPath();
    ctx.moveTo(px, py - 7);
    ctx.lineTo(px + 6, py + 4);
    ctx.lineTo(px - 6, py + 4);
    ctx.closePath();
    ctx.fill();
  }

  // Barra de escala (canto inferior esquerdo).
  ctx.globalAlpha = 0.55;
  ctx.strokeStyle = m[3];
  ctx.lineWidth = 1;
  for (let k = 0; k < 4; k++) {
    const x = 34 + k * 28;
    if (k % 2 === 0) ctx.fillRect(x, 570, 28, 5);
    ctx.strokeRect(x, 570, 28, 5);
  }

  // Rosa dos ventos mínima (canto superior direito).
  ctx.beginPath();
  ctx.moveTo(966, 22);
  ctx.lineTo(959, 44);
  ctx.lineTo(966, 39);
  ctx.closePath();
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(966, 22);
  ctx.lineTo(973, 44);
  ctx.lineTo(966, 39);
  ctx.closePath();
  ctx.stroke();

  ctx.restore();
};

// ---------------------------------------------------------------------------
// 2. Vento
// ---------------------------------------------------------------------------

/** [x, y, amplitude (+alta / −baixa), raio, fase]. */
const CENTROS_PRESSAO: readonly (readonly [number, number, number, number, number])[] = [
  [190, 150, 1.0, 200, 0.0],
  [830, 455, -1.0, 190, 1.3],
  [880, 105, -0.7, 150, 2.6],
  [150, 490, 0.75, 170, 3.9],
  [520, 650, -0.5, 150, 5.0],
  [480, -50, 0.45, 150, 0.7],
];

const K_VENTO = 13000;
const U_FUNDO = 12;
const V_MAX = 85;

/** Vento geostrófico estilizado: perpendicular ao gradiente + deriva leve. */
function ventoEm(par: Float32Array, x: number, y: number, saida: Float32Array): void {
  let gx = 0;
  let gy = 0;
  const n = par.length / 4;
  for (let c = 0; c < n; c++) {
    const dx = x - par[c * 4];
    const dy = y - par[c * 4 + 1];
    const inv = par[c * 4 + 3];
    const e = par[c * 4 + 2] * Math.exp(-(dx * dx + dy * dy) * inv);
    gx -= 2 * dx * inv * e;
    gy -= 2 * dy * inv * e;
  }
  let vx = gy * K_VENTO + U_FUNDO;
  let vy = -gx * K_VENTO;
  const mod = Math.hypot(vx, vy);
  if (mod > V_MAX) {
    vx *= V_MAX / mod;
    vy *= V_MAX / mod;
  }
  saida[0] = vx;
  saida[1] = vy;
}

/** Integra (RK2) por `dur` segundos; se `tracar`, acrescenta lineTo ao caminho. */
function integrar(
  ctx: Ctx,
  par: Float32Array,
  pos: Float32Array,
  vel: Float32Array,
  dur: number,
  tracar: boolean,
): void {
  if (dur <= 0) return;
  const passos = Math.max(1, Math.ceil(dur / 0.1));
  const h = dur / passos;
  for (let s = 0; s < passos; s++) {
    ventoEm(par, pos[0], pos[1], vel);
    const mx = pos[0] + vel[0] * h * 0.5;
    const my = pos[1] + vel[1] * h * 0.5;
    ventoEm(par, mx, my, vel);
    pos[0] += vel[0] * h;
    pos[1] += vel[1] * h;
    if (tracar) ctx.lineTo(pos[0], pos[1]);
  }
}

const vento: DesenharCena = (ctx, q) => {
  const { t, cores } = q;
  const m = cores.manchas;
  preparar(ctx, q);

  const nC = CENTROS_PRESSAO.length;
  const par = new Float32Array(nC * 4);
  for (let c = 0; c < nC; c++) {
    const [bx, by, amp, raio, fase] = CENTROS_PRESSAO[c];
    par[c * 4] = bx + 35 * Math.sin(t * 0.09 + fase);
    par[c * 4 + 1] = by + 22 * Math.cos(t * 0.07 + fase);
    par[c * 4 + 2] = amp * (1 + 0.08 * Math.sin(t * 0.35 + fase));
    par[c * 4 + 3] = 1 / (raio * raio);
  }

  // Graticulado do mapa abstrato.
  ctx.strokeStyle = m[3];
  ctx.globalAlpha = 0.06;
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let k = 0; k < 6; k++) {
    const y0 = 40 + k * 104;
    for (let x = 0; x <= LARG; x += 25) {
      const y = y0 + 0.00011 * (x - 500) * (x - 500);
      if (x === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
  }
  for (let k = 0; k < 9; k++) {
    const xb = -60 + k * 140;
    ctx.moveTo(xb, ALT);
    ctx.lineTo(500 + (xb - 500) * 0.82, 0);
  }
  ctx.stroke();

  // Isóbaras.
  const campo = new Float32Array(NX * NY);
  for (let j = 0; j < NY; j++) {
    const y = j * PASSO;
    for (let i = 0; i < NX; i++) {
      const x = i * PASSO;
      let v = 0;
      for (let c = 0; c < nC; c++) {
        const dx = x - par[c * 4];
        const dy = y - par[c * 4 + 1];
        v += par[c * 4 + 2] * Math.exp(-(dx * dx + dy * dy) * par[c * 4 + 3]);
      }
      campo[j * NX + i] = v;
    }
  }
  ctx.lineWidth = 1.3;
  for (let k = 0; k < 7; k++) {
    const nivel = 0.1 + k * 0.12;
    const a = 0.3 + 0.06 * k;
    ctx.globalAlpha = a;
    ctx.strokeStyle = m[0];
    ctx.beginPath();
    contornos(ctx, campo, nivel);
    ctx.stroke();
    ctx.strokeStyle = m[2];
    ctx.beginPath();
    contornos(ctx, campo, -nivel);
    ctx.stroke();
  }

  // Centros de alta (+) e baixa (−).
  ctx.lineWidth = 1.6;
  for (let c = 0; c < 4; c++) {
    const x = par[c * 4];
    const y = par[c * 4 + 1];
    const alta = par[c * 4 + 2] > 0;
    ctx.strokeStyle = alta ? m[0] : m[2];
    ctx.globalAlpha = 0.75;
    ctx.beginPath();
    ctx.arc(x, y, 14, 0, TAU);
    ctx.moveTo(x - 6, y);
    ctx.lineTo(x + 6, y);
    if (alta) {
      ctx.moveTo(x, y - 6);
      ctx.lineTo(x, y + 6);
    }
    ctx.stroke();
  }

  // Traçadores: cada um nasce, segue o vento por alguns segundos e some.
  const pos = new Float32Array(2);
  const vel = new Float32Array(2);
  const CAUDA = 1.3;
  for (let i = 0; i < 34; i++) {
    const P = 6 + 3 * ruido(i * 3.7 + 1);
    const tt = t + ruido(i * 9.1 + 2) * P;
    const ciclo = Math.floor(tt / P);
    const tau = tt - ciclo * P;
    pos[0] = ruido(i * 13.3 + ciclo * 7.77) * LARG;
    pos[1] = ruido(i * 5.9 + ciclo * 3.31) * ALT;
    const t0 = Math.max(0, tau - CAUDA);
    integrar(ctx, par, pos, vel, t0, false);
    const x0 = pos[0];
    const y0 = pos[1];
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    integrar(ctx, par, pos, vel, tau - t0, true);
    const x1 = pos[0];
    const y1 = pos[1];
    const env = suaveEntre(0, 0.9, tau) * suaveEntre(P, P - 1.4, tau);
    const a = 0.8 * env * pesoBorda(x1, y1);
    if (a < 0.01) continue;
    const cor = i % 2 === 0 ? m[1] : m[3];
    const grad = ctx.createLinearGradient(x0, y0, x1, y1);
    grad.addColorStop(0, comAlfa(cor, 0));
    grad.addColorStop(1, comAlfa(cor, a));
    ctx.globalAlpha = 1;
    ctx.strokeStyle = grad;
    ctx.lineWidth = 1.7;
    ctx.stroke();
    // Ponta em forma de seta, alinhada ao vento local.
    ventoEm(par, x1, y1, vel);
    const ang = Math.atan2(vel[1], vel[0]);
    const c = Math.cos(ang);
    const s = Math.sin(ang);
    ctx.globalAlpha = a;
    ctx.fillStyle = cor;
    ctx.beginPath();
    ctx.moveTo(x1 + c * 5, y1 + s * 5);
    ctx.lineTo(x1 - c * 3 - s * 3.5, y1 - s * 3 + c * 3.5);
    ctx.lineTo(x1 - c * 3 + s * 3.5, y1 - s * 3 - c * 3.5);
    ctx.closePath();
    ctx.fill();
  }

  ctx.restore();
};

// ---------------------------------------------------------------------------
// 3. Chuva
// ---------------------------------------------------------------------------

function caminhoBaseNuvem(ctx: Ctx, t: number, camada: number, fechar: boolean): void {
  const base = camada === 0 ? 22 : 8;
  const amp = camada === 0 ? 30 : 22;
  const largura = camada === 0 ? 130 : 95;
  const deriva = camada === 0 ? -0.04 : 0.05;
  ctx.beginPath();
  if (fechar) ctx.moveTo(0, 0);
  for (let x = 0; x <= LARG; x += 8) {
    const fase = (x * Math.PI) / largura + 0.7 * Math.sin(x * 0.004 + t * 0.09 + camada) + t * deriva;
    const y = base + amp * Math.pow(Math.abs(Math.sin(fase)), 0.55);
    if (x === 0 && !fechar) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  if (fechar) {
    ctx.lineTo(LARG, 0);
    ctx.closePath();
  }
}

function gota(ctx: Ctx, x: number, y: number, r: number): void {
  ctx.beginPath();
  ctx.moveTo(x, y - r * 2.7);
  ctx.bezierCurveTo(x + r * 0.4, y - r * 1.6, x + r, y - r * 0.8, x + r, y);
  ctx.arc(x, y, r, 0, Math.PI);
  ctx.bezierCurveTo(x - r, y - r * 0.8, x - r * 0.4, y - r * 1.6, x, y - r * 2.7);
  ctx.closePath();
}

const chuva: DesenharCena = (ctx, q) => {
  const { t, cores } = q;
  const m = cores.manchas;
  preparar(ctx, q);

  // Base de nuvem recortada no topo.
  for (let camada = 0; camada < 2; camada++) {
    const cor = camada === 0 ? m[3] : m[1];
    ctx.fillStyle = cor;
    ctx.globalAlpha = 0.07;
    caminhoBaseNuvem(ctx, t, camada, true);
    ctx.fill();
    ctx.strokeStyle = cor;
    ctx.globalAlpha = camada === 0 ? 0.4 : 0.28;
    ctx.lineWidth = 1.4;
    caminhoBaseNuvem(ctx, t, camada, false);
    ctx.stroke();
  }

  // Superfície da água: linhas de onda suaves na faixa inferior.
  ctx.strokeStyle = m[3];
  ctx.lineWidth = 1;
  for (let k = 0; k < 4; k++) {
    const y0 = 452 + k * 40;
    ctx.globalAlpha = 0.1 + k * 0.03;
    ctx.beginPath();
    for (let x = 0; x <= LARG; x += 10) {
      const y = y0 + 3 * Math.sin(x * 0.02 + t * 0.6 + k * 1.3) + 2 * Math.sin(x * 0.047 - t * 0.4 + k);
      if (x === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
  }

  const QUEDA = 1.35;
  const TOPO = 44;
  for (let i = 0; i < 26; i++) {
    const P = 3.4 + 2.2 * ruido(i * 1.91 + 0.3);
    const tt = t + ruido(i * 7.3 + 4.1) * P;
    const ciclo = Math.floor(tt / P);
    const tau = tt - ciclo * P;
    const xl = 30 + 940 * ruido(i * 11.7 + ciclo * 1.37);
    const yl = 470 + 116 * ruido(i * 3.1 + ciclo * 2.93);
    const esc = 0.7 + (0.5 * (yl - 470)) / 116; // mais perto = maior
    const cor = m[i % 3];
    ctx.strokeStyle = cor;
    ctx.fillStyle = cor;

    if (tau < QUEDA) {
      const u = tau / QUEDA;
      const y = TOPO + (yl - TOPO) * u;
      const x = xl - 0.1 * (yl - y);
      const a = 0.85 * suaveEntre(0, 0.12, u) * pesoBorda(x, y);
      // rastro
      ctx.globalAlpha = a * 0.3;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(x - 3, y - 34 * esc);
      ctx.lineTo(x - 0.4, y - 9 * esc);
      ctx.stroke();
      // gota
      gota(ctx, x, y, 3.2 * esc);
      ctx.globalAlpha = a * 0.35;
      ctx.fill();
      ctx.globalAlpha = a;
      ctx.lineWidth = 1.2;
      ctx.stroke();
      continue;
    }

    const idade = tau - QUEDA;
    const vida = P - QUEDA - 0.15;
    // Ondulações concêntricas (elipses = superfície vista em perspectiva).
    ctx.lineWidth = 1.3;
    for (let r = 0; r < 3; r++) {
      const ar = idade - r * 0.32;
      if (ar <= 0) continue;
      const u = ar / vida;
      if (u >= 1) continue;
      const raio = (5 + 46 * (1 - (1 - u) * (1 - u))) * esc;
      ctx.globalAlpha = 0.62 * (1 - u) * (1 - u) * (r === 0 ? 1 : 0.7) * suaveEntre(0, 0.06, ar);
      ctx.beginPath();
      ctx.ellipse(xl, yl, raio, raio * 0.3, 0, 0, TAU);
      ctx.stroke();
    }
    // Respingos breves.
    if (idade < 0.5) {
      const a = 0.6 * (1 - idade / 0.5);
      ctx.globalAlpha = a;
      ctx.beginPath();
      for (let k = 0; k < 4; k++) {
        const vx = (k - 1.5) * 26 * esc;
        const vy = -(70 + 22 * (k % 2)) * esc;
        const px = xl + vx * idade;
        const py = yl + vy * idade + 260 * idade * idade;
        ctx.moveTo(px + 1.5, py);
        ctx.arc(px, py, 1.5, 0, TAU);
      }
      ctx.fill();
    }
  }

  ctx.restore();
};

// ---------------------------------------------------------------------------
// 4. Tectônica
// ---------------------------------------------------------------------------

/** [x, y, modo]: 0 fixo (canto), 1 desliza em x (topo/base), 2 desliza em y (laterais), 3 livre. */
const NOS: readonly (readonly [number, number, number])[] = [
  [0, 0, 0],
  [1000, 0, 0],
  [1000, 600, 0],
  [0, 600, 0],
  [300, 0, 1],
  [238, 72, 3],
  [172, 165, 3],
  [0, 212, 2],
  [204, 262, 3],
  [182, 362, 3],
  [0, 452, 2],
  [128, 478, 3],
  [168, 600, 1],
  [712, 0, 1],
  [772, 88, 3],
  [838, 176, 3],
  [1000, 238, 2],
  [806, 296, 3],
  [828, 418, 3],
  [1000, 502, 2],
  [872, 520, 3],
  [852, 600, 1],
  [432, 0, 1],
  [468, 58, 3],
  [578, 66, 3],
  [626, 0, 1],
  [398, 600, 1],
  [448, 540, 3],
  [566, 528, 3],
  [612, 600, 1],
];

/** [cor, nós do polígono]. */
const PLACAS: readonly (readonly [number, readonly number[]])[] = [
  [3, [4, 22, 23, 24, 25, 13, 14, 15, 17, 18, 20, 21, 29, 28, 27, 26, 12, 11, 9, 8, 6, 5]],
  [0, [0, 4, 5, 6, 7]],
  [1, [7, 6, 8, 9, 10]],
  [2, [10, 9, 11, 12, 3]],
  [2, [13, 1, 16, 15, 14]],
  [0, [15, 16, 19, 18, 17]],
  [1, [18, 19, 2, 21, 20]],
  [1, [22, 23, 24, 25]],
  [0, [26, 27, 28, 29]],
];

const DIVERGENTE = 0;
const CONVERGENTE = 1;
const TRANSFORMANTE = 2;

/** [tipo, lado dos dentes, nós]. */
const LIMITES: readonly (readonly [number, number, readonly number[]])[] = [
  [CONVERGENTE, 1, [4, 5, 6]],
  [DIVERGENTE, 0, [7, 6]],
  [TRANSFORMANTE, 0, [6, 8, 9]],
  [CONVERGENTE, -1, [10, 9]],
  [DIVERGENTE, 0, [9, 11, 12]],
  [CONVERGENTE, 1, [22, 23, 24, 25]],
  [DIVERGENTE, 0, [13, 14, 15]],
  [TRANSFORMANTE, 0, [15, 16]],
  [CONVERGENTE, -1, [15, 17, 18]],
  [DIVERGENTE, 0, [18, 19]],
  [TRANSFORMANTE, 0, [18, 20, 21]],
  [DIVERGENTE, 0, [26, 27, 28, 29]],
];

/** Setas de movimento das placas: [x, y, ângulo]. */
const SETAS_PLACA: readonly (readonly [number, number, number])[] = [
  [86, 86, 0.6],
  [70, 330, -0.25],
  [66, 545, 0.35],
  [915, 70, Math.PI - 0.45],
  [930, 368, Math.PI + 0.2],
  [930, 560, Math.PI - 0.3],
  [330, 478, -2.55],
  [690, 140, -0.35],
];

const EPICENTROS: readonly number[] = [5, 9, 14, 17, 20, 27];

function comprimento(P: Float32Array, nos: readonly number[]): number {
  let L = 0;
  for (let k = 0; k < nos.length - 1; k++) {
    L += Math.hypot(P[nos[k + 1] * 2] - P[nos[k] * 2], P[nos[k + 1] * 2 + 1] - P[nos[k] * 2 + 1]);
  }
  return L;
}

/** out = [x, y, nx, ny, tx, ty] no comprimento de arco s. */
function amostrar(P: Float32Array, nos: readonly number[], s: number, out: Float32Array): void {
  const ult = nos.length - 2;
  for (let k = 0; k <= ult; k++) {
    const ax = P[nos[k] * 2];
    const ay = P[nos[k] * 2 + 1];
    const dx = P[nos[k + 1] * 2] - ax;
    const dy = P[nos[k + 1] * 2 + 1] - ay;
    const len = Math.hypot(dx, dy) || 1;
    if (s <= len || k === ult) {
      const u = limitar(s / len, 0, 1);
      out[0] = ax + dx * u;
      out[1] = ay + dy * u;
      out[2] = -dy / len;
      out[3] = dx / len;
      out[4] = dx / len;
      out[5] = dy / len;
      return;
    }
    s -= len;
  }
}

/** Polilinha paralela, amostrada, entre s0 e s1. */
function paralela(
  ctx: Ctx,
  P: Float32Array,
  nos: readonly number[],
  s0: number,
  s1: number,
  desl: number,
  tmp: Float32Array,
): void {
  if (s1 <= s0) return;
  const n = Math.max(1, Math.ceil((s1 - s0) / 8));
  for (let k = 0; k <= n; k++) {
    amostrar(P, nos, s0 + ((s1 - s0) * k) / n, tmp);
    const x = tmp[0] + tmp[2] * desl;
    const y = tmp[1] + tmp[3] * desl;
    if (k === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
}

const tectonica: DesenharCena = (ctx, q) => {
  const { t, cores } = q;
  const m = cores.manchas;
  preparar(ctx, q);

  // Posições dos nós com deslocamento discreto.
  const P = new Float32Array(NOS.length * 2);
  for (let i = 0; i < NOS.length; i++) {
    const [bx, by, modo] = NOS[i];
    P[i * 2] = bx + (modo === 1 || modo === 3 ? 7 * Math.sin(t * 0.21 + i * 1.73) : 0);
    P[i * 2 + 1] = by + (modo === 2 || modo === 3 ? 7 * Math.cos(t * 0.17 + i * 2.31) : 0);
  }

  // Preenchimento das placas.
  for (let p = 0; p < PLACAS.length; p++) {
    const [cor, nos] = PLACAS[p];
    ctx.fillStyle = m[cor];
    ctx.globalAlpha = p === 0 ? 0.025 : 0.06;
    ctx.beginPath();
    for (let k = 0; k < nos.length; k++) {
      const x = P[nos[k] * 2];
      const y = P[nos[k] * 2 + 1];
      if (k === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
    ctx.fill();
  }

  const tmp = new Float32Array(6);
  for (let e = 0; e < LIMITES.length; e++) {
    const [tipo, lado, nos] = LIMITES[e];
    const L = comprimento(P, nos);

    if (tipo === DIVERGENTE) {
      // Dorsal: linha dupla + faixas que se afastam simetricamente.
      ctx.strokeStyle = m[1];
      ctx.globalAlpha = 0.85;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      paralela(ctx, P, nos, 0, L, 2.6, tmp);
      paralela(ctx, P, nos, 0, L, -2.6, tmp);
      ctx.stroke();
      ctx.lineWidth = 1;
      for (let k = 0; k < 3; k++) {
        const d = frac(t * 0.11 + k / 3 + e * 0.13);
        const dist = 8 + 34 * d;
        const a = 0.45 * suaveEntre(0, 0.15, d) * (1 - d);
        if (a < 0.01) continue;
        ctx.globalAlpha = a;
        ctx.beginPath();
        paralela(ctx, P, nos, dist * 0.9, L - dist * 0.9, dist, tmp);
        paralela(ctx, P, nos, dist * 0.9, L - dist * 0.9, -dist, tmp);
        ctx.stroke();
      }
    } else if (tipo === CONVERGENTE) {
      // Subducção: linha forte, dentes triangulares e fossa tracejada.
      ctx.strokeStyle = m[0];
      ctx.fillStyle = m[0];
      ctx.globalAlpha = 0.85;
      ctx.lineWidth = 2.3;
      ctx.beginPath();
      for (let k = 0; k < nos.length; k++) {
        const x = P[nos[k] * 2];
        const y = P[nos[k] * 2 + 1];
        if (k === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
      ctx.globalAlpha = 0.7;
      ctx.beginPath();
      for (let s = 12; s < L - 6; s += 24) {
        amostrar(P, nos, s, tmp);
        const x = tmp[0];
        const y = tmp[1];
        const nx = tmp[2];
        const ny = tmp[3];
        const tx = tmp[4];
        const ty = tmp[5];
        ctx.moveTo(x - tx * 5, y - ty * 5);
        ctx.lineTo(x + tx * 5, y + ty * 5);
        ctx.lineTo(x + nx * lado * 9, y + ny * lado * 9);
        ctx.closePath();
      }
      ctx.fill();
      ctx.setLineDash([3, 6]);
      ctx.globalAlpha = 0.35;
      ctx.lineWidth = 1;
      ctx.beginPath();
      paralela(ctx, P, nos, 0, L, -lado * 8, tmp);
      ctx.stroke();
      ctx.setLineDash([]);
    } else {
      // Falha transformante: linha nítida e meias-setas opostas que deslizam.
      ctx.strokeStyle = m[2];
      ctx.globalAlpha = 0.85;
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      for (let k = 0; k < nos.length; k++) {
        const x = P[nos[k] * 2];
        const y = P[nos[k] * 2 + 1];
        if (k === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
      ctx.lineWidth = 1.3;
      ctx.globalAlpha = 0.65;
      ctx.beginPath();
      for (let j = 1; j <= 2; j++) {
        amostrar(P, nos, (L * j) / 3, tmp);
        const x = tmp[0];
        const y = tmp[1];
        const nx = tmp[2];
        const ny = tmp[3];
        const tx = tmp[4];
        const ty = tmp[5];
        const desliza = 3 * Math.sin(t * 0.7 + e + j);
        for (let sd = -1; sd <= 1; sd += 2) {
          const cx = x + nx * sd * 9 + tx * sd * desliza;
          const cy = y + ny * sd * 9 + ty * sd * desliza;
          const px = cx + tx * sd * 8;
          const py = cy + ty * sd * 8;
          ctx.moveTo(cx - tx * sd * 8, cy - ty * sd * 8);
          ctx.lineTo(px, py);
          ctx.lineTo(px - tx * sd * 4 + nx * sd * 3.5, py - ty * sd * 4 + ny * sd * 3.5);
        }
      }
      ctx.stroke();
    }
  }

  // Epicentros: anéis que se expandem devagar, sem piscar.
  ctx.strokeStyle = m[3];
  ctx.fillStyle = m[3];
  ctx.lineWidth = 1.2;
  for (let k = 0; k < EPICENTROS.length; k++) {
    const no = EPICENTROS[k];
    const x = P[no * 2];
    const y = P[no * 2 + 1];
    const fase = frac(t / 4.6 + k * 0.37);
    ctx.globalAlpha = 0.5 * suaveEntre(0, 0.08, fase) * (1 - fase) * (1 - fase);
    ctx.beginPath();
    ctx.arc(x, y, 3 + 24 * fase, 0, TAU);
    ctx.stroke();
    ctx.globalAlpha = 0.6;
    ctx.beginPath();
    ctx.arc(x, y, 2, 0, TAU);
    ctx.fill();
  }

  // Setas do movimento das placas.
  ctx.lineWidth = 1.6;
  for (let k = 0; k < SETAS_PLACA.length; k++) {
    const [x, y, ang] = SETAS_PLACA[k];
    const u = frac(t * 0.16 + k * 0.27);
    const d = (u - 0.5) * 22;
    ctx.strokeStyle = m[k % 4];
    ctx.globalAlpha = 0.55 * Math.sin(Math.PI * u);
    seta(ctx, x + Math.cos(ang) * d, y + Math.sin(ang) * d, ang, 30, 6);
  }

  ctx.restore();
};

// ---------------------------------------------------------------------------
// 5. Ciclo da água
// ---------------------------------------------------------------------------

/** Silhueta do terreno (x crescente): praia, planície e duas montanhas à direita. */
const TERRENO: readonly (readonly [number, number])[] = [
  [360, 600],
  [405, 512],
  [470, 498],
  [560, 492],
  [640, 484],
  [700, 470],
  [760, 450],
  [815, 412],
  [858, 385],
  [905, 428],
  [950, 400],
  [1000, 418],
];

const NIVEL_MAR = 512;
const LINHA_COSTA = 405;

function alturaTerreno(x: number): number {
  if (x <= TERRENO[0][0]) return ALT;
  for (let k = 0; k < TERRENO.length - 1; k++) {
    const [ax, ay] = TERRENO[k];
    const [bx, by] = TERRENO[k + 1];
    if (x <= bx) return ay + ((by - ay) * (x - ax)) / (bx - ax);
  }
  return TERRENO[TERRENO.length - 1][1];
}

function nuvem(ctx: Ctx, cx: number, cy: number, rx: number, ry: number, fase: number): void {
  ctx.beginPath();
  const N = 96;
  for (let k = 0; k <= N; k++) {
    const th = (k / N) * TAU;
    const c = Math.cos(th);
    const s = Math.sin(th);
    const topo = suaveEntre(0.35, -0.25, s);
    const r = 1 + 0.2 * topo * Math.pow(Math.abs(Math.sin(th * 3.5 + fase)), 0.6);
    const x = cx + rx * r * c;
    const y = s > 0 ? cy + ry * r * s * 0.45 : cy + ry * r * s;
    if (k === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
}

const cicloAgua: DesenharCena = (ctx, q) => {
  const { t, cores } = q;
  const m = cores.manchas;
  preparar(ctx, q);

  // Circuito discreto nas bordas, sentido horário:
  // evaporação (esq. ↑), transporte (topo →), precipitação (dir. ↓), escoamento (base ←).
  {
    const i = 14;
    const r = 46;
    ctx.beginPath();
    ctx.moveTo(i + r, i);
    ctx.arcTo(LARG - i, i, LARG - i, ALT - i, r);
    ctx.arcTo(LARG - i, ALT - i, i, ALT - i, r);
    ctx.arcTo(i, ALT - i, i, i, r);
    ctx.arcTo(i, i, LARG - i, i, r);
    ctx.closePath();
    ctx.setLineDash([2, 10]);
    ctx.lineDashOffset = -t * 16;
    ctx.strokeStyle = m[3];
    ctx.globalAlpha = 0.32;
    ctx.lineWidth = 1.4;
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.lineDashOffset = 0;
    ctx.globalAlpha = 0.5;
    ctx.lineWidth = 1.5;
    const vai = 3 * Math.sin(t * 0.9);
    ctx.beginPath();
    // topo →
    ctx.moveTo(496 + vai, i - 5);
    ctx.lineTo(502 + vai, i);
    ctx.lineTo(496 + vai, i + 5);
    // direita ↓
    ctx.moveTo(LARG - i - 5, 296 + vai);
    ctx.lineTo(LARG - i, 302 + vai);
    ctx.lineTo(LARG - i + 5, 296 + vai);
    // base ←
    ctx.moveTo(504 - vai, ALT - i - 5);
    ctx.lineTo(498 - vai, ALT - i);
    ctx.lineTo(504 - vai, ALT - i + 5);
    // esquerda ↑
    ctx.moveTo(i - 5, 304 - vai);
    ctx.lineTo(i, 298 - vai);
    ctx.lineTo(i + 5, 304 - vai);
    ctx.stroke();
  }

  // Oceano à esquerda.
  const ondaMar = (x: number): number =>
    NIVEL_MAR + 3.5 * Math.sin(x * 0.03 - t * 1.1) + 1.5 * Math.sin(x * 0.071 + t * 0.7);
  ctx.beginPath();
  for (let x = 0; x <= LINHA_COSTA; x += 9) {
    if (x === 0) ctx.moveTo(x, ondaMar(x));
    else ctx.lineTo(x, ondaMar(x));
  }
  ctx.lineTo(LINHA_COSTA, NIVEL_MAR);
  ctx.lineTo(360, ALT);
  ctx.lineTo(0, ALT);
  ctx.closePath();
  ctx.fillStyle = m[0];
  ctx.globalAlpha = 0.1;
  ctx.fill();
  ctx.strokeStyle = m[0];
  ctx.lineWidth = 1.5;
  for (let k = 0; k < 3; k++) {
    const dy = k * 24;
    const xf = LINHA_COSTA - 8 - k * 14;
    ctx.globalAlpha = 0.6 - k * 0.17;
    ctx.beginPath();
    for (let x = 0; x <= xf; x += 9) {
      const y = k === 0 ? ondaMar(x) : NIVEL_MAR + dy + 2.5 * Math.sin(x * 0.04 - t * 0.8 + k * 1.9);
      if (x === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
  }

  // Terreno.
  ctx.beginPath();
  for (let k = 0; k < TERRENO.length; k++) {
    const [x, y] = TERRENO[k];
    if (k === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.lineTo(LARG, ALT);
  ctx.closePath();
  ctx.fillStyle = m[2];
  ctx.globalAlpha = 0.08;
  ctx.fill();
  ctx.beginPath();
  for (let k = 1; k < TERRENO.length; k++) {
    const [x, y] = TERRENO[k];
    if (k === 1) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.strokeStyle = m[2];
  ctx.globalAlpha = 0.65;
  ctx.lineWidth = 1.6;
  ctx.stroke();
  // Neve nos picos.
  ctx.strokeStyle = m[3];
  ctx.globalAlpha = 0.55;
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(836, 401);
  ctx.lineTo(845, 396);
  ctx.lineTo(852, 403);
  ctx.lineTo(860, 395);
  ctx.lineTo(868, 401);
  ctx.lineTo(876, 398);
  ctx.moveTo(934, 410);
  ctx.lineTo(942, 407);
  ctx.lineTo(950, 413);
  ctx.lineTo(958, 406);
  ctx.lineTo(966, 409);
  ctx.stroke();

  // Rio descendo da montanha até o mar, com fluxo tracejado.
  ctx.beginPath();
  ctx.moveTo(905, 432);
  ctx.bezierCurveTo(880, 472, 820, 500, 740, 516);
  ctx.bezierCurveTo(660, 534, 540, 530, 440, 524);
  ctx.lineTo(398, 520);
  ctx.strokeStyle = m[0];
  ctx.globalAlpha = 0.3;
  ctx.lineWidth = 3.2;
  ctx.stroke();
  ctx.setLineDash([6, 14]);
  ctx.lineDashOffset = -t * 30;
  ctx.globalAlpha = 0.8;
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.lineDashOffset = 0;

  // Infiltração: pontos descendo sob as montanhas.
  ctx.fillStyle = m[0];
  ctx.beginPath();
  for (let col = 0; col < 3; col++) {
    const x = 775 + col * 80;
    const topo = alturaTerreno(x) + 14;
    for (let k = 0; k < 3; k++) {
      const u = frac(t * 0.12 + k / 3 + col * 0.21);
      const y = topo + (582 - topo) * u;
      ctx.moveTo(x + 1.8, y);
      ctx.arc(x, y, 1.8, 0, TAU);
    }
  }
  ctx.globalAlpha = 0.4;
  ctx.fill();

  // Sol.
  {
    const sx = 72;
    const sy = 72;
    ctx.fillStyle = m[1];
    ctx.strokeStyle = m[1];
    ctx.globalAlpha = 0.16;
    ctx.beginPath();
    ctx.arc(sx, sy, 22, 0, TAU);
    ctx.fill();
    ctx.globalAlpha = 0.75;
    ctx.lineWidth = 1.6;
    ctx.stroke();
    ctx.beginPath();
    for (let k = 0; k < 12; k++) {
      const ang = (k / 12) * TAU + t * 0.08;
      const r1 = 30;
      const r2 = 38 + 3 * Math.sin(t * 0.8 + k * 1.3);
      ctx.moveTo(sx + Math.cos(ang) * r1, sy + Math.sin(ang) * r1);
      ctx.lineTo(sx + Math.cos(ang) * r2, sy + Math.sin(ang) * r2);
    }
    ctx.globalAlpha = 0.55;
    ctx.stroke();
  }

  // Evaporação: fios ondulados subindo do mar.
  ctx.lineWidth = 1.6;
  ctx.setLineDash([7, 11]);
  ctx.lineDashOffset = -t * 24;
  for (let k = 0; k < 4; k++) {
    const x0 = 50 + k * 40;
    const cor = m[k % 2 === 0 ? 0 : 3];
    const grad = ctx.createLinearGradient(0, 500, 0, 175);
    grad.addColorStop(0, comAlfa(cor, 0));
    grad.addColorStop(0.2, comAlfa(cor, 0.6));
    grad.addColorStop(0.8, comAlfa(cor, 0.4));
    grad.addColorStop(1, comAlfa(cor, 0));
    ctx.strokeStyle = grad;
    ctx.globalAlpha = 1;
    ctx.beginPath();
    for (let y = 500; y >= 175; y -= 6) {
      const x = x0 + 7 * Math.sin(y * 0.045 + t * 1.1 + k * 1.7) + (500 - y) * 0.12;
      if (y === 500) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
  ctx.setLineDash([]);
  ctx.lineDashOffset = 0;

  // Vapor: pequenas bolhas que sobem e se dissipam.
  ctx.strokeStyle = m[3];
  ctx.lineWidth = 1;
  for (let i = 0; i < 8; i++) {
    const u = frac(t / 5.5 + i / 8);
    const x = 40 + 120 * ruido(i * 4.3 + 0.7) + u * 36 + 6 * Math.sin(t * 0.9 + i);
    const y = 498 - 300 * u;
    ctx.globalAlpha = 0.45 * Math.sin(Math.PI * u);
    ctx.beginPath();
    ctx.arc(x, y, 2 + 2.5 * u, 0, TAU);
    ctx.stroke();
  }

  // Nuvens: A (recebe vapor), B (chove) e uma pequena em trânsito pelo topo.
  ctx.lineWidth = 1.6;
  const ax = 250 + 20 * Math.sin(t * 0.23);
  const bx = 860 + 14 * Math.sin(t * 0.19 + 1.2);
  const desenhaNuvem = (cx: number, cy: number, rx: number, ry: number, fase: number, cor: string, a: number) => {
    nuvem(ctx, cx, cy, rx, ry, fase);
    ctx.fillStyle = cor;
    ctx.globalAlpha = 0.12 * a;
    ctx.fill();
    ctx.strokeStyle = cor;
    ctx.globalAlpha = 0.7 * a;
    ctx.stroke();
  };
  desenhaNuvem(ax, 104, 100, 40, t * 0.15, m[3], 1);
  desenhaNuvem(bx, 110, 112, 44, 1.3 - t * 0.12, m[1], 1);
  {
    const u = frac(t / 14);
    desenhaNuvem(400 + 330 * u, 60, 46, 17, 2 + t * 0.2, m[3], Math.sin(Math.PI * u));
  }

  // Precipitação sob a nuvem B, até o relevo.
  ctx.strokeStyle = m[1];
  ctx.lineWidth = 1.3;
  for (let i = 0; i < 18; i++) {
    const P = 1.25 + 0.3 * ruido(i * 2.3);
    const tt = t + ruido(i * 6.1 + 0.4) * P;
    const ciclo = Math.floor(tt / P);
    const u = tt / P - ciclo;
    const x0 = 795 + 150 * ruido(i * 4.1 + ciclo * 1.7);
    const topo = 140;
    const fundo = alturaTerreno(x0 + 30) - 6;
    const y = topo + (fundo - topo) * u;
    const x = x0 + 0.1 * (y - topo);
    if (x > 995) continue;
    ctx.globalAlpha = 0.65 * suaveEntre(0, 0.12, u) * suaveEntre(1, 0.9, u) * pesoBorda(x, y);
    ctx.beginPath();
    ctx.moveTo(x - 1.6, y - 16);
    ctx.lineTo(x, y);
    ctx.stroke();
  }

  ctx.restore();
};

// ---------------------------------------------------------------------------

export const cenas: Record<string, DesenharCena> = {
  topografia,
  vento,
  chuva,
  tectonica,
  'ciclo-agua': cicloAgua,
};
