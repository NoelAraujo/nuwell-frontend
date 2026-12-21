import { num, palette } from '../kit.js';
import { avisar, criarEscala, eixos, gradiente, lembrar, malha, nuvem, tentar } from './desenho.js';
import { lerGrafico } from './leitorGrafico.js';

const MAXIMO_DE_PONTOS = 6000;
/** Largura, profundidade e altura quando cada eixo tem a própria escala, como no Matplotlib. */
const CAIXA = [170, 170, 110];
const NOMES = { points: 'pontos', line: 'linha', surface: 'superfície', wire: 'malha de arame' };
const EXEMPLO = `import numpy as np
import matplotlib.pyplot as plt
fig = plt.figure()
ax = fig.add_subplot(projection="3d")
x = np.linspace(-6, 6, 60)
y = np.linspace(-6, 6, 60)
X, Y = np.meshgrid(x, y)
Z = np.sin(np.sqrt(X**2 + Y**2))
ax.plot_surface(X, Y, Z, cmap="viridis")`;

const ler = lembrar((codigo) =>
  tentar(() => {
    const grafico = lerGrafico(codigo);
    for (const { kind, x } of grafico.series) {
      if (kind === 'volume') throw Error('Cortes de volume precisam de uma matriz de dados. Use surface ou scatter.');
      if (x.length > MAXIMO_DE_PONTOS) throw Error(`Use até ${num(MAXIMO_DE_PONTOS)} pontos por série.`);
    }
    return grafico;
  }),
);

function desenharSerie(k, serie, { ponto }, cores, tamanho) {
  const { kind, x, y, z, scalar, ink, size, radial } = serie;
  if (kind === 'points' || kind === 'line') {
    const lugares = x.map((_, i) => ponto([x[i], y[i], z[i]]));
    if (kind === 'line') return k.tube(lugares, 1.3, ink ?? palette.blue, { smooth: false, look: 'glow', sides: 8 });
    const valores = scalar ?? z;
    const [min, max] = [valores.reduce((a, b) => Math.min(a, b)), valores.reduce((a, b) => Math.max(a, b))];
    const tons = valores.map((v) => (ink ? new k.T.Color(ink) : cores((v - min) / (max - min || 1))));
    return nuvem(k, lugares, (size * tamanho) / 480, tons);
  }
  const [n, m] = [z.length, z[0].length];
  const lugar = (i, j) => ponto([x[i][j], y[i][j], z[i][j]]);
  if (kind === 'wire') {
    const linhas = [];
    // Malhas densas: uma linha a cada poucas basta para ler a forma.
    const passo = Math.max(1, Math.round(Math.max(n, m) / 24));
    for (let i = 0; i < n; i++)
      for (let j = 0; j < m; j++) {
        if (j % passo === 0 && i + 1 < n) linhas.push(lugar(i, j), lugar(i + 1, j));
        if (i % passo === 0 && j + 1 < m) linhas.push(lugar(i, j), lugar(i, j + 1));
      }
    return k.line(linhas, ink ?? palette.black, { pairs: true, opacity: 0.55 });
  }
  const valor = (i, j) => (radial ? Math.hypot(x[i][j], y[i][j], z[i][j]) : z[i][j]);
  let [min, max] = [Infinity, -Infinity];
  for (let i = 0; i < n; i++)
    for (let j = 0; j < m; j++) {
      min = Math.min(min, valor(i, j));
      max = Math.max(max, valor(i, j));
    }
  return malha(k, n, m, lugar, (i, j) => (ink ? new k.T.Color(ink) : cores((valor(i, j) - min) / (max - min || 1))));
}

export default {
  id: 'mat-grafico',
  name: 'Gráfico por código',
  words: 'python matplotlib julia makie scatter superfície dispersão dados matriz plot programação',
  icon: 'M3 3v18h18M8 14l-3-3 3-3M13 6l-2 10M16 8l3 3-3 3',
  params: [
    { key: 'codigo', label: 'Código em Python (Matplotlib) ou Julia (Makie)', value: EXEMPLO, max: 4000, lines: 12 },
    { key: 'pontos', label: 'Tamanho dos pontos', unit: '%', min: 40, max: 250, step: 10, value: 100 },
    { key: 'igual', label: 'Mesma escala nos três eixos', value: false },
  ],
  readings({ codigo }) {
    const { valor, erro } = ler(codigo);
    if (erro) return [['Código', erro]];
    const amostras = (s) => (Array.isArray(s.z[0]) ? s.z.length * s.z[0].length : s.z.length);
    return [
      ['Séries', valor.series.map((s) => NOMES[s.kind]).join(', ')],
      [
        'Valores lidos',
        num(
          valor.series.reduce((soma, s) => soma + amostras(s), 0),
          6,
        ),
      ],
      ...['x', 'y', 'z'].map((eixo, i) => [`Eixo ${eixo}`, valor.limits[i].map((n) => num(n)).join(' a ')]),
    ];
  },
  model:
    'O código é lido, não executado: valem linspace, meshgrid, vetores, fórmulas e as chamadas plot_surface, plot_wireframe, scatter e plot (em Julia, surface!, wireframe!, scatter! e lines!).',
  build(k, v) {
    const { valor, erro } = ler(v.codigo);
    if (erro) return avisar(k, erro);
    const escala = criarEscala(valor.limits, { caixa: v.igual ? undefined : CAIXA });
    eixos(k, escala);
    // As cores do leitor são as do exemplo em Julia; sem `cgrad` no código, vale a escala comum às outras peças.
    const cores = gradiente(k, /cgrad/.test(v.codigo) ? valor.palette : undefined);
    for (const serie of valor.series) desenharSerie(k, serie, escala, cores, v.pontos);
  },
};
