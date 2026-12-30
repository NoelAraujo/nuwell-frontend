import { luminanciaHex } from '../../../../figura/contraste.ts';
import type { DesenharCena } from '../../contrato';
import { comAlfa, frac, suavizar } from '../comum';

const TAU = 2 * Math.PI;

function escalaDeCores(manchas: readonly string[]): string[] {
  const rgb = manchas.map((hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)));
  return Array.from({ length: 64 }, (_, i) => {
    const posicao = (i / 63) * 3;
    const inicio = Math.min(2, Math.floor(posicao));
    const fator = posicao - inicio;
    return `rgb(${rgb[inicio]!.map((a, canal) => Math.round(a + fator * (rgb[inicio + 1]![canal]! - a)))})`;
  });
}

function desenharGrade(ctx: CanvasRenderingContext2D, w: number, h: number, unidade: number, claro: boolean) {
  const linhas = (divisao: number, cor: string, opacidade: number) => {
    ctx.strokeStyle = cor;
    ctx.globalAlpha = opacidade;
    ctx.beginPath();
    for (let x = (w / 2) % divisao; x < w; x += divisao) {
      ctx.moveTo(x, 0);
      ctx.lineTo(x, h);
    }
    for (let y = (h / 2) % divisao; y < h; y += divisao) {
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
    }
    ctx.stroke();
  };
  ctx.lineWidth = 0.7;
  if (claro) {
    // Papel milimetrado: quartos de unidade claros, unidades inteiras mais fortes.
    linhas(unidade / 4, '#e9e9e9', 1);
    linhas(unidade, '#d3d3d3', 1);
  } else linhas(unidade, '#9faab5', 0.23);
  ctx.globalAlpha = claro ? 0.9 : 0.65;
  ctx.strokeStyle = claro ? '#787878' : '#9faab5';
  ctx.lineWidth = 1.1;
  ctx.beginPath();
  ctx.moveTo(0, h / 2);
  ctx.lineTo(w, h / 2);
  ctx.moveTo(w / 2, 0);
  ctx.lineTo(w / 2, h);
  ctx.stroke();
}

/**
 * Dois campos, escolhidos pela luminância do fundo:
 * - escuro: espiral linear com um zero deslocado, que deixa um lado livre para o texto;
 * - claro: campo quadrático (z² ∓ 4) com dois zeros que giram em torno da origem.
 */
export const vetores: DesenharCena = (ctx, { largura: w, altura: h, t, cores, alinhamentoTexto, areaLivre }) => {
  const claro = luminanciaHex(cores.fundo) > 0.6;
  const unidade = Math.min(w / 1000, h / 600) * 75;
  const passo = 0.55;
  const colunas = Math.floor(w / (2 * unidade * passo));
  const linhas = Math.floor(h / (2 * unidade * passo));
  const centroX = claro ? 0 : (w / unidade) * ((areaLivre ?? alinhamentoTexto) === 'direita' ? -0.225 : 0.225);
  const moduloMaximo = claro ? 40 : 23;
  const raioMaximo = Math.hypot(colunas * passo + Math.abs(centroX), linhas * passo);
  const fase = TAU * frac(t / 6);
  const giro = 0.48 * Math.sin(fase);
  const c = Math.cos(giro);
  const s = Math.sin(giro);
  const frente = -0.26 + 1.52 * frac(t / 3 + 0.2);
  const coresDasSetas = escalaDeCores(cores.manchas);
  desenharGrade(ctx, w, h, unidade, claro);

  for (let j = -linhas; j <= linhas; j++) {
    const y = j * passo;
    for (let i = -colunas; i <= colunas; i++) {
      const x = i * passo;
      const deslocamento = x - centroX;
      let vx: number;
      let vy: number;
      if (claro) {
        // Rθ F(R−θ p), com F(x, y) = (x² − y² − 4, 2xy): zeros em ±2(cos θ, sen θ).
        const u = x * x - y * y;
        const v = 2 * x * y;
        vx = c * (u - 4) + s * v;
        vy = c * v - s * (u + 4);
      } else {
        // Rθ A R−θ, com A = [[1, −2], [2, −1/2]], em torno do ponto deslocado.
        const a = c * deslocamento + s * y;
        const b = c * y - s * deslocamento;
        const u = a - 2 * b;
        const v = 2 * a - b / 2;
        vx = c * u - s * v;
        vy = s * u + c * v;
      }
      const modulo = Math.hypot(vx, vy);
      const px = w / 2 + x * unidade;
      const py = h / 2 - y * unidade;

      if (claro) {
        ctx.fillStyle = '#787878';
        ctx.globalAlpha = 0.66;
        ctx.beginPath();
        ctx.arc(px, py, unidade * 0.013, 0, TAU);
        ctx.fill();
      }
      if (modulo < 0.3) continue;

      const raio = Math.hypot(deslocamento, y) / raioMaximo;
      const distancia = (raio - frente) / 0.12;
      const pulso = Math.exp(-distancia * distancia);
      const opacidadeBase = 0.44 - 0.14 * raio;
      const dx = vx / modulo;
      const dy = -vy / modulo;
      const comprimento = unidade * 0.47 * (1 - Math.exp(-modulo / 10));
      const tx = px + dx * comprimento;
      const ty = py + dy * comprimento;
      const cabeca = Math.min(unidade * (0.088 + 0.019 * pulso), comprimento * 0.42);
      const bx = tx - dx * cabeca;
      const by = ty - dy * cabeca;
      const asa = cabeca * 0.47;
      const haste = Math.min(asa * 0.55, unidade * (0.0085 + 0.008 * pulso));
      const cor = coresDasSetas[Math.round(63 * Math.min(1, modulo / moduloMaximo))]!;
      ctx.fillStyle = cor;
      ctx.globalAlpha = opacidadeBase + (1 - opacidadeBase) * pulso;
      ctx.beginPath();
      ctx.moveTo(px + dy * haste, py - dx * haste);
      ctx.lineTo(bx + dy * haste, by - dx * haste);
      ctx.lineTo(bx + dy * asa, by - dx * asa);
      ctx.lineTo(tx, ty);
      ctx.lineTo(bx - dy * asa, by + dx * asa);
      ctx.lineTo(bx - dy * haste, by + dx * haste);
      ctx.lineTo(px - dy * haste, py + dx * haste);
      ctx.closePath();
      if (pulso > 0.2) {
        ctx.shadowColor = cor;
        ctx.shadowBlur = 2 + pulso * 5;
      }
      ctx.fill();
      ctx.shadowBlur = 0;
    }
  }

  ctx.globalAlpha = 1;
  ctx.strokeStyle = claro ? '#292633' : '#eff7ff';
  ctx.lineWidth = unidade * 0.016;
  const zeros = claro
    ? [
        [2 * c, 2 * s],
        [-2 * c, -2 * s],
      ]
    : [[centroX, 0]];
  for (const [x, y] of zeros) {
    ctx.beginPath();
    ctx.arc(w / 2 + x! * unidade, h / 2 - y! * unidade, unidade * 0.04, 0, TAU);
    ctx.stroke();
  }

  if (areaLivre) {
    const espelhar = areaLivre === 'direita';
    const veu = ctx.createLinearGradient(espelhar ? w : 0, 0, espelhar ? 0 : w, 0);
    for (let i = 0; i <= 20; i++) {
      const posicao = i / 20;
      const distancia = areaLivre === 'centro' ? Math.max(0, Math.abs(posicao - 0.5) - 0.24) : posicao - 0.45;
      veu.addColorStop(posicao, comAlfa(cores.fundo, 0.95 * (1 - suavizar(distancia / 0.17))));
    }
    ctx.fillStyle = veu;
    ctx.fillRect(0, 0, w, h);
  }
};
