/**
 * O movimento das três variantes de voo foi inspirado em “Flight Warp 9”
 * de Mätes (Mä), da série Astro-3D — Starfield-Animations from 2018.
 * https://www.maetes.com/en/astro-3d/starfield-animations-from-2018
 */
import { CONSTELACOES } from '../../../modelo';
import type { DesenharCena } from '../../contrato';

// Asterismos esquemáticos em coordenadas locais. Cada segmento liga duas estrelas.
// Os caminhos compartilham vértices quando duas linhas se encontram.
function figura(id: keyof typeof CONSTELACOES, pontos: [number, number][], ...caminhos: number[][]) {
  const linhas: [number, number][] = [];
  for (const caminho of caminhos) {
    for (let i = 1; i < caminho.length; i++) linhas.push([caminho[i - 1], caminho[i]]);
  }
  return { id, pontos, linhas };
}
const figurasAdicionais = [
  figura(
    'aries',
    [
      [-65, 12],
      [16, -21],
      [55, -6],
      [63, 15],
    ],
    [0, 1, 2, 3],
  ),
  figura(
    'touro',
    [
      [-20, 12],
      [-75, -44],
      [-11, -8],
      [12, 15],
      [37, 34],
      [62, 43],
      [23, -10],
      [-4, -60],
    ],
    [1, 0, 3, 4, 5],
    [3, 2, 6, 7],
  ),
  figura(
    'gemeos',
    [
      [-39, -59],
      [7, -63],
      [-25, -27],
      [20, -30],
      [-9, 10],
      [37, 6],
      [-19, 61],
      [15, 52],
      [32, 62],
      [64, 47],
      [-59, -9],
      [53, -43],
    ],
    [0, 2, 4, 6],
    [4, 7],
    [1, 3, 5, 8],
    [5, 9],
    [10, 2, 3, 11],
  ),
  figura(
    'cancer',
    [
      [-7, -65],
      [1, -6],
      [5, 11],
      [-48, 46],
      [58, 51],
    ],
    [0, 1, 2, 3],
    [2, 4],
  ),
  figura(
    'leao',
    [
      [44, 38],
      [48, 8],
      [28, -9],
      [31, -40],
      [54, -53],
      [72, -32],
      [-30, 3],
      [-70, 40],
      [-25, 32],
    ],
    [0, 1, 2, 3, 4, 5],
    [1, 6, 7, 8, 0],
    [8, 6],
  ),
  figura(
    'virgem',
    [
      [-16, 49],
      [5, 9],
      [34, -19],
      [65, -38],
      [73, -10],
      [-28, -8],
      [-55, 3],
      [-84, -7],
      [0, -45],
      [31, 53],
    ],
    [0, 1, 2, 3, 4],
    [1, 5, 6, 7],
    [5, 8, 2],
    [1, 9],
  ),
  figura(
    'libra',
    [
      [-54, -8],
      [0, -52],
      [44, -17],
      [9, 12],
      [-32, 54],
      [62, 29],
    ],
    [0, 1, 2, 3, 0],
    [0, 4],
    [2, 5],
  ),
  figura(
    'escorpiao',
    [
      [25, -17],
      [51, -38],
      [68, -63],
      [75, -36],
      [61, -9],
      [9, 2],
      [3, 36],
      [-19, 55],
      [-51, 52],
      [-65, 33],
      [-56, 15],
      [-39, 17],
    ],
    [2, 1, 3],
    [1, 4],
    [1, 0, 5, 6, 7, 8, 9, 10, 11],
  ),
  figura(
    'sagitario',
    [
      [-37, 29],
      [-28, -16],
      [12, -47],
      [33, -15],
      [43, 30],
      [-73, -12],
      [64, -33],
      [75, 3],
    ],
    [0, 1, 2, 3, 4, 0],
    [1, 3],
    [0, 5, 1],
    [3, 6, 7, 4],
  ),
  figura(
    'capricornio',
    [
      [-73, -27],
      [-22, -9],
      [21, -19],
      [68, -42],
      [38, 5],
      [4, 42],
      [-33, 27],
    ],
    [0, 1, 2, 3, 4, 5, 6, 0],
  ),
  figura(
    'aquario',
    [
      [-17, -22],
      [-42, -37],
      [-7, -49],
      [5, -11],
      [43, -29],
      [76, -3],
      [-34, 4],
      [-65, 25],
      [-56, 53],
      [-14, 28],
      [8, 45],
    ],
    [1, 0, 2],
    [0, 3, 4, 5],
    [0, 6, 7, 8],
    [6, 9, 10],
  ),
  figura(
    'peixes',
    [
      [-73, 48],
      [-62, -25],
      [-74, -49],
      [-51, -57],
      [-39, -33],
      [-6, 24],
      [34, 9],
      [49, -12],
      [74, -7],
      [80, 12],
      [56, 23],
    ],
    [0, 1, 2, 3, 4, 1],
    [0, 5, 6, 7, 8, 9, 10, 6],
  ),
  figura(
    'menor',
    [
      [-77, 46],
      [-45, 42],
      [-12, 25],
      [4, -6],
      [48, 0],
      [61, -37],
      [16, -43],
    ],
    [0, 1, 2, 3, 4, 5, 6, 3],
  ),
  figura(
    'pegaso',
    [
      [-63, -46],
      [-55, 36],
      [23, 42],
      [28, -40],
      [49, 13],
      [76, 23],
      [66, -48],
      [86, -29],
    ],
    [0, 1, 2, 3, 0],
    [2, 4, 5],
    [3, 6, 7],
  ),
  figura(
    'andromeda',
    [
      [76, 32],
      [35, 18],
      [-6, 6],
      [-48, -19],
      [-84, -16],
      [1, -18],
      [-25, -44],
      [-50, -50],
    ],
    [0, 1, 2, 3, 4],
    [2, 5, 6, 7],
  ),
  figura(
    'centauro',
    [
      [-67, 50],
      [-34, 31],
      [0, -3],
      [33, 17],
      [64, 54],
      [51, -20],
      [21, -53],
      [-13, -39],
      [-50, -17],
      [70, -42],
    ],
    [0, 1, 2, 3, 4],
    [3, 5, 6, 7, 2],
    [7, 8],
    [5, 9],
  ),
  figura(
    'cao',
    [
      [-17, -25],
      [-36, -48],
      [-59, -25],
      [1, 12],
      [24, 42],
      [-12, 61],
      [62, 49],
      [31, -31],
      [48, -54],
    ],
    [0, 1, 2, 0, 3, 4, 5],
    [4, 6],
    [0, 7, 8],
  ),
  figura(
    'aguia',
    [
      [-14, -22],
      [-29, -35],
      [0, -7],
      [15, 9],
      [46, 46],
      [-53, 32],
      [54, -39],
      [24, -56],
    ],
    [1, 0, 2, 3, 4],
    [5, 2, 6, 7],
  ),
];
const figuras = [
  {
    id: 'orion',
    pontos: [
      [-48, -62],
      [42, -50],
      [-15, 3],
      [0, -2],
      [15, -7],
      [-37, 61],
      [45, 53],
    ],
    linhas: [
      [0, 1],
      [0, 2],
      [1, 4],
      [2, 3],
      [3, 4],
      [2, 5],
      [4, 6],
      [5, 6],
    ],
  },
  {
    id: 'cassiopeia',
    pontos: [
      [-84, -28],
      [-41, 21],
      [0, -13],
      [38, 28],
      [76, -38],
    ],
    linhas: [
      [0, 1],
      [1, 2],
      [2, 3],
      [3, 4],
    ],
  },
  {
    id: 'cruzeiro',
    pontos: [
      [-10, -57],
      [13, 64],
      [-43, 9],
      [39, -8],
    ],
    linhas: [
      [0, 1],
      [2, 3],
    ],
  },
  {
    id: 'ursa',
    pontos: [
      [-98, -33],
      [-62, -32],
      [-33, -12],
      [1, -5],
      [70, -17],
      [58, 29],
      [10, 34],
    ],
    linhas: [
      [0, 1],
      [1, 2],
      [2, 3],
      [3, 4],
      [4, 5],
      [5, 6],
      [6, 3],
    ],
  },
  {
    id: 'lira',
    pontos: [
      [-32, -59],
      [-5, -23],
      [37, -34],
      [60, 41],
      [17, 52],
      [-41, -19],
    ],
    linhas: [
      [0, 1],
      [1, 2],
      [2, 3],
      [3, 4],
      [4, 1],
      [1, 5],
      [5, 0],
    ],
  },
  {
    id: 'cisne',
    pontos: [
      [-41, 71],
      [0, 0],
      [26, -47],
      [-66, -34],
      [62, 33],
    ],
    linhas: [
      [0, 1],
      [1, 2],
      [3, 1],
      [1, 4],
    ],
  },

  ...figurasAdicionais,
] as const;

function sorte(i: number) {
  const n = Math.sin(i * 78.233 + 14.1) * 43758.5453;
  return n - Math.floor(n);
}

const campo = Array.from({ length: 1900 }, (_, i) => ({
  x: 1180 * (sorte(i * 4) - 0.5),
  y: 760 * (sorte(i * 4 + 1) - 0.5),
  z: sorte(i * 4 + 2),
  luz: sorte(i * 4 + 3),
}));

export const vooEstelar: DesenharCena = (ctx, { t, cores, voo, constelacoes, idioma, largura, altura }) => {
  const atlas = voo === 'atlas';
  const rapido = voo === 'rastros';
  const [branco, azul, ouro, fundo] = cores.manchas;
  const tempo = t * (rapido ? 0.115 : atlas ? 0.036 : 0.063);
  const panoramico = largura / altura > 1.9;
  const mostrarGradeAtlas = atlas && !panoramico;
  const raioVisivel = Math.hypot(largura, altura) / 2;
  const menor = Math.min(largura, altura);
  const tamanho = Math.min(1, menor / 460);
  const giro = atlas ? t * 0.037 : 0;
  const dx = Math.sin(t * 0.31) * (rapido ? 68 : 26);
  const dy = Math.sin(t * 0.23) * 17;
  ctx.save();
  ctx.translate(largura / 2, altura / 2);
  ctx.rotate(giro);
  ctx.lineCap = 'round';
  function estrela(x: number, y: number, raio: number, cor: string, alfa: number) {
    if (raio > 1.3) {
      const halo = ctx.createRadialGradient(x, y, 0, x, y, raio * 7);
      halo.addColorStop(0, cor);
      halo.addColorStop(1, cor + '00');
      ctx.globalCompositeOperation = 'screen';
      ctx.globalAlpha = alfa * 0.24;
      ctx.fillStyle = halo;
      ctx.fillRect(x - raio * 7, y - raio * 7, raio * 14, raio * 14);
      ctx.globalCompositeOperation = 'source-over';
    }
    ctx.fillStyle = cor;
    ctx.globalAlpha = alfa;
    ctx.beginPath();
    ctx.arc(x, y, raio, 0, Math.PI * 2);
    ctx.fill();
  }
  if (mostrarGradeAtlas) {
    ctx.strokeStyle = fundo;
    ctx.lineWidth = 0.7;
    ctx.globalAlpha = 0.42;
    ctx.beginPath();
    for (let i = 1; i * 72 <= raioVisivel; i++) {
      ctx.moveTo(i * 72, 0);
      ctx.arc(0, 0, i * 72, 0, Math.PI * 2);
    }
    for (let i = 0; i < 24; i++) {
      ctx.moveTo(72 * Math.cos((i * Math.PI) / 12), 72 * Math.sin((i * Math.PI) / 12));
      ctx.lineTo(raioVisivel * Math.cos((i * Math.PI) / 12), raioVisivel * Math.sin((i * Math.PI) / 12));
    }
    ctx.stroke();
  }
  for (const p of campo) {
    const z = 1 - ((p.z + tempo) % 1);
    const x = (p.x - dx) / z,
      y = (p.y * Math.max(1, altura / 600) - dy) / z;
    if (Math.abs(x) > raioVisivel + 28 || Math.abs(y) > raioVisivel + 28) continue;
    const cor = p.luz > 0.91 ? ouro : p.luz < 0.26 ? azul : branco;
    const alfa = Math.min(1, (1 - z) * 8, z * 12) * (0.3 + 0.7 * p.luz);
    if (rapido && z < 0.78) {
      const k = z / (z + 0.014);
      ctx.strokeStyle = cor;
      ctx.lineWidth = Math.min(2, 0.46 / z);
      ctx.globalAlpha = alfa * 0.52;
      ctx.beginPath();
      ctx.moveTo(x * k, y * k);
      ctx.lineTo(x, y);
      ctx.stroke();
    }
    estrela(x, y, Math.min(4, (0.21 + 0.55 * p.luz ** 3) / z), cor, alfa);
  }
  // Reutiliza cada trajetória só depois que a figura anterior desapareceu.
  const ativas = constelacoes ? figuras.filter((f) => constelacoes.includes(f.id)) : figuras;
  const vagas = Math.min(menor < 330 ? 2 : menor < 560 ? 4 : 6, ativas.length);
  for (let i = 0; i < vagas; i++) {
    const ciclo = tempo * 0.45 + i / vagas + (vagas === 1 ? 0.55 : 0.09);
    const indice = ativas.length <= vagas ? i : (vagas - 1 - i + Math.floor(ciclo) * vagas) % ativas.length;
    const { id, pontos, linhas } = ativas[indice];
    const nome = idioma === 'en-US' ? CONSTELACOES[id].en : CONSTELACOES[id].pt;
    const fase = ciclo % 1;
    // A trajetória acompanha a janela, enquanto a figura mantém a mesma escala nos dois eixos.
    const a = i * 2.4 + 0.42 + giro + (altura > largura ? Math.PI / 2 : 0);
    const profundidade = 0.48 / (1 - fase * 0.86);
    const escala = profundidade * tamanho;
    const x = largura * (0.235 * Math.cos(a) - dx / 1000) * profundidade;
    const y = altura * (0.24 * Math.sin(a) - dy / 600) * profundidade;
    const alfa = Math.max(0, Math.min(1, fase * 8, (0.83 - fase) * 9));
    if (!alfa) continue;
    ctx.save();
    ctx.rotate(-giro);
    ctx.translate(x, y);
    ctx.rotate(giro);
    ctx.scale(escala, escala);
    ctx.strokeStyle = atlas ? ouro : azul;
    ctx.lineWidth = 1 / escala;
    ctx.globalAlpha = alfa * 0.75;
    ctx.beginPath();
    const progresso = Math.max(0, (fase - 0.03) * 5);
    linhas.forEach(([u, v], j) => {
      const [ax, ay] = pontos[u],
        [bx, by] = pontos[v];
      const f = Math.max(0, Math.min(1, progresso * linhas.length - j));
      if (!f) return;
      ctx.moveTo(ax, ay);
      ctx.lineTo(ax + (bx - ax) * f, ay + (by - ay) * f);
    });
    ctx.stroke();
    pontos.forEach(([px, py], j) => {
      estrela(px, py, j === 0 ? 3.6 : 2.2, j === 0 ? ouro : branco, alfa);
      if (mostrarGradeAtlas && j === 0) {
        ctx.globalAlpha = alfa * 0.8;
        ctx.beginPath();
        ctx.arc(px, py, 8, 0, Math.PI * 2);
        ctx.stroke();
      }
    });
    ctx.rotate(-giro);
    const base = Math.max(...pontos.map(([px, py]) => px * Math.sin(giro) + py * Math.cos(giro))) + 12;
    ctx.translate(0, base);
    ctx.scale(1 / escala, 1 / escala);
    ctx.globalAlpha = alfa * Math.min(1, progresso);
    ctx.textAlign = 'center';
    ctx.font = (atlas ? 'italic ' : '') + (13 + 5 * escala) + 'px Georgia, serif';
    ctx.fillStyle = atlas ? ouro : branco;
    const linha = y + base * escala + 14;
    if (menor >= 240 && Math.abs(x) + ctx.measureText(nome).width / 2 + 8 < largura / 2 &&
        linha + 8 < altura / 2 && linha - 26 > -altura / 2) {
      ctx.fillText(nome, 0, 14);
    }
    ctx.restore();
  }
  ctx.restore();
};
