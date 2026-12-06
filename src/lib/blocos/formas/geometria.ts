// Geometria do bloco `formas`: todo formato é um contorno fechado com N pontos no
// quadrado -1..1, para qualquer um poder se transformar em qualquer outro.

export type Ponto = [number, number];
export const N = 120;
export const ALCAS = 12;
export const POR_ALCA = N / ALCAS;
export const mix = (a: number, b: number, t: number) => a + (b - a) * t;

export function reamostrar(v: Ponto[]): Ponto[] {
  const lados = v.map((a, i) => {
    const b = v[(i + 1) % v.length]!;
    return Math.hypot(b[0] - a[0], b[1] - a[1]);
  });
  const total = lados.reduce((s, l) => s + l, 0);
  const saida: Ponto[] = [];
  let i = 0,
    antes = 0;
  for (let k = 0; k < N; k++) {
    const d = (k / N) * total;
    while (i < v.length - 1 && antes + lados[i] <= d + 1e-9) antes += lados[i++];
    const a = v[i],
      b = v[(i + 1) % v.length],
      t = lados[i] ? (d - antes) / lados[i] : 0;
    saida.push([mix(a[0], b[0], t), mix(a[1], b[1], t)]);
  }
  return saida;
}
// Todas começam no topo e giram no sentido horário, para a transição não torcer.
const polar = (n: number, raio: (i: number) => number): Ponto[] =>
  Array.from({ length: n }, (_, i): Ponto => {
    const t = -Math.PI / 2 + (i / n) * 2 * Math.PI;
    return [Math.cos(t) * raio(i), Math.sin(t) * raio(i)];
  });
const circulo = polar(N, () => 1);
// Reparte os N pontos entre os trechos (um por lado ou curva), para cada canto cair exatamente num ponto.
function amostrar(trechos: Ponto[][]): Ponto[] {
  const medidas = trechos.map((t) => t.slice(1).map((b, i) => Math.hypot(b[0] - t[i][0], b[1] - t[i][1])));
  const comp = medidas.map((m) => m.reduce((a, b) => a + b, 0)),
    total = comp.reduce((a, b) => a + b, 0);
  const cotas = comp.map((c) => (c / total) * N),
    qtd = cotas.map((c) => Math.max(1, Math.floor(c)));
  const soma = () => qtd.reduce((a, b) => a + b, 0);
  while (soma() < N) {
    const i = cotas.reduce((m, c, j) => (c - qtd[j] > cotas[m] - qtd[m] ? j : m), 0);
    qtd[i]++;
  }
  while (soma() > N) {
    const i = qtd.reduce(
      (m, q, j) => (q > 1 && q - cotas[j] > qtd[m] - cotas[m] ? j : m),
      qtd.findIndex((q) => q > 1),
    );
    qtd[i]--;
  }
  const pts = trechos.flatMap((t, n) =>
    Array.from({ length: qtd[n] }, (_, k) => {
      let d = (k / qtd[n]) * comp[n],
        i = 0;
      while (i < medidas[n].length - 1 && d >= medidas[n][i]) d -= medidas[n][i++];
      const u = medidas[n][i] ? d / medidas[n][i] : 0;
      return [mix(t[i][0], t[i + 1][0], u), mix(t[i][1], t[i + 1][1], u)];
    }),
  );
  // Encaixa na caixa -1..1, a mesma das alças de redimensionar.
  const eixos = [0, 1].map((e) => {
    const v = pts.map((p) => p[e]),
      a = Math.min(...v),
      b = Math.max(...v);
    return [(a + b) / 2, (b - a) / 2];
  });
  return pts.map((p) => p.map((v, e) => (v - eixos[e]![0]!) / eixos[e]![1]!) as Ponto);
}
const poligono = (v: number[][]) => amostrar(v.map((a, i) => [a, v[(i + 1) % v.length]!] as Ponto[]));
const curva = (a: number, b: number, f: (t: number) => number[]) =>
  Array.from({ length: 121 }, (_, i) => f(mix(a, b, i / 120)) as Ponto);
const arco = (a: number, b: number, cx = 0, cy = 0, r = 1) =>
  curva(a, b, (g) => [cx + r * Math.cos((g * Math.PI) / 180), cy + r * Math.sin((g * Math.PI) / 180)]);
const regular = (n: number) => poligono(polar(n, () => 1));
const estrelada = (pontas: number, miolo: number) => poligono(polar(pontas * 2, (i) => (i % 2 ? miolo : 1)));
const coracao = (t: number) => [
  16 * Math.sin(t) ** 3,
  -(13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t)),
];

// chave: [grupo, nome, pontos, largura inicial, altura inicial]
const CATALOGO: Record<string, readonly [string, string, Ponto[], number?, number?]> = {
  circulo: ['Básicas', 'Círculo', circulo],
  quadrado: [
    'Básicas',
    'Retângulo',
    poligono([
      [0, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
      [-1, -1],
    ]),
    130,
    90,
  ],
  arredondado: [
    'Básicas',
    'Arredondado',
    amostrar([
      [
        [0, -1],
        [0.65, -1],
      ],
      arco(-90, 0, 0.65, -0.65, 0.35),
      [
        [1, -0.65],
        [1, 0.65],
      ],
      arco(0, 90, 0.65, 0.65, 0.35),
      [
        [0.65, 1],
        [-0.65, 1],
      ],
      arco(90, 180, -0.65, 0.65, 0.35),
      [
        [-1, 0.65],
        [-1, -0.65],
      ],
      arco(180, 270, -0.65, -0.65, 0.35),
      [
        [-0.65, -1],
        [0, -1],
      ],
    ]),
    130,
    90,
  ],
  triangulo: ['Básicas', 'Triângulo', regular(3), 120, 105],
  retangulo3: [
    'Básicas',
    'Tri. retângulo',
    poligono([
      [-1, -1],
      [1, 1],
      [-1, 1],
    ]),
  ],
  semicirculo: [
    'Básicas',
    'Semicírculo',
    amostrar([
      arco(-90, 0),
      [
        [1, 0],
        [-1, 0],
      ],
      arco(180, 270),
    ]),
    130,
    65,
  ],
  losango: [
    'Polígonos',
    'Losango',
    poligono([
      [0, -1],
      [1, 0],
      [0, 1],
      [-1, 0],
    ]),
    105,
    125,
  ],
  trapezio: [
    'Polígonos',
    'Trapézio',
    poligono([
      [0, -1],
      [0.55, -1],
      [1, 1],
      [-1, 1],
      [-0.55, -1],
    ]),
    130,
    85,
  ],
  paralelogramo: [
    'Polígonos',
    'Paralelogramo',
    poligono([
      [0, -1],
      [1, -1],
      [0.5, 1],
      [-1, 1],
      [-0.5, -1],
    ]),
    140,
    80,
  ],
  pentagono: ['Polígonos', 'Pentágono', regular(5), 115, 110],
  hexagono: ['Polígonos', 'Hexágono', regular(6), 100, 115],
  octogono: [
    'Polígonos',
    'Octógono',
    poligono([
      [0, -1],
      [0.42, -1],
      [1, -0.42],
      [1, 0.42],
      [0.42, 1],
      [-0.42, 1],
      [-1, 0.42],
      [-1, -0.42],
      [-0.42, -1],
    ]),
  ],
  estrela: ['Símbolos', 'Estrela', estrelada(5, 0.43), 120, 115],
  explosao: ['Símbolos', 'Explosão', estrelada(12, 0.72), 125, 125],
  cruz: [
    'Símbolos',
    'Cruz',
    poligono([
      [0, -1],
      [0.35, -1],
      [0.35, -0.35],
      [1, -0.35],
      [1, 0.35],
      [0.35, 0.35],
      [0.35, 1],
      [-0.35, 1],
      [-0.35, 0.35],
      [-1, 0.35],
      [-1, -0.35],
      [-0.35, -0.35],
      [-0.35, -1],
    ]),
  ],
  coracao: [
    'Símbolos',
    'Coração',
    amostrar([curva(0, Math.PI, coracao), curva(Math.PI, 2 * Math.PI, coracao)]),
    115,
    105,
  ],
  gota: [
    'Símbolos',
    'Gota',
    amostrar([curva(0, 2 * Math.PI, (t) => [Math.sin(t) * Math.sin(t / 2), -Math.cos(t)])]),
    85,
    120,
  ],
  lua: ['Símbolos', 'Lua', amostrar([arco(-90, -53), arco(-86.3, -273.7, 0.55, 0, 0.8), arco(53, 270)]), 90, 120],
  pizza: [
    'Símbolos',
    'Setor',
    amostrar([
      arco(-90, 180),
      [
        [-1, 0],
        [0, 0],
      ],
      [
        [0, 0],
        [0, -1],
      ],
    ]),
  ],
  seta: [
    'Processo',
    'Seta',
    poligono([
      [-0.2, -0.45],
      [0.15, -0.45],
      [0.15, -1],
      [1, 0],
      [0.15, 1],
      [0.15, 0.45],
      [-1, 0.45],
      [-1, -0.45],
    ]),
    140,
    75,
  ],
  seta2: [
    'Processo',
    'Seta dupla',
    poligono([
      [0, -0.45],
      [0.35, -0.45],
      [0.35, -1],
      [1, 0],
      [0.35, 1],
      [0.35, 0.45],
      [-0.35, 0.45],
      [-0.35, 1],
      [-1, 0],
      [-0.35, -1],
      [-0.35, -0.45],
    ]),
    150,
    70,
  ],
  etapa: [
    'Processo',
    'Etapa',
    poligono([
      [0, -1],
      [0.55, -1],
      [1, 0],
      [0.55, 1],
      [-1, 1],
      [-0.55, 0],
      [-1, -1],
    ]),
    130,
    70,
  ],
  balao: [
    'Processo',
    'Balão',
    amostrar([
      arco(-90, 105),
      [
        [-0.259, 0.966],
        [-0.75, 1.4],
      ],
      [
        [-0.75, 1.4],
        [-0.707, 0.707],
      ],
      arco(135, 270),
    ]),
    130,
    110,
  ],
  terminal: [
    'Fluxograma',
    'Terminal',
    amostrar([
      [
        [0, -1],
        [0.5, -1],
      ],
      arco(-90, 90, 0.5, 0, 1).map(([x, y]) => [0.5 + (x - 0.5) * 0.5, y]),
      [
        [0.5, 1],
        [-0.5, 1],
      ],
      arco(90, 270, -0.5, 0, 1).map(([x, y]) => [-0.5 + (x + 0.5) * 0.5, y]),
      [
        [-0.5, -1],
        [0, -1],
      ],
    ]),
    130,
    55,
  ],
  documento: [
    'Fluxograma',
    'Documento',
    amostrar([
      [
        [0, -1],
        [1, -1],
      ],
      [
        [1, -1],
        [1, 0.75],
      ],
      curva(1, -1, (x) => [x, 0.8 + 0.2 * Math.sin(x * Math.PI)]),
      [
        [-1, 0.8],
        [-1, -1],
      ],
      [
        [-1, -1],
        [0, -1],
      ],
    ]),
    120,
    85,
  ],
  banco: [
    'Fluxograma',
    'Banco de dados',
    amostrar([
      curva(-Math.PI / 2, 0, (t) => [Math.cos(t), -0.75 + 0.25 * Math.sin(t)]),
      [
        [1, -0.75],
        [1, 0.75],
      ],
      curva(0, Math.PI, (t) => [Math.cos(t), 0.75 + 0.25 * Math.sin(t)]),
      [
        [-1, 0.75],
        [-1, -0.75],
      ],
      curva(Math.PI, 1.5 * Math.PI, (t) => [Math.cos(t), -0.75 + 0.25 * Math.sin(t)]),
    ]),
    85,
    100,
  ],
  nuvem: ['Fluxograma', 'Nuvem', polar(N, (i) => 1 + 0.2 * Math.abs(Math.sin((i / N) * Math.PI * 7))), 140, 90],
  manual: [
    'Fluxograma',
    'Operação manual',
    poligono([
      [0, -1],
      [1, -1],
      [0.6, 1],
      [-0.6, 1],
      [-1, -1],
    ]),
    130,
    70,
  ],
  atraso: [
    'Fluxograma',
    'Atraso',
    amostrar([
      [
        [-0.2, -1],
        [0, -1],
      ],
      arco(-90, 90),
      [
        [0, 1],
        [-1, 1],
      ],
      [
        [-1, 1],
        [-1, -1],
      ],
      [
        [-1, -1],
        [-0.2, -1],
      ],
    ]),
    100,
    80,
  ],
  engrenagem: [
    'Engenharia',
    'Engrenagem',
    poligono(
      Array.from({ length: 10 }, (_, i) =>
        [
          [-0.17, 1],
          [0.17, 1],
          [0.28, 0.76],
          [0.72, 0.76],
        ].map(([d, r]) => {
          const t = -Math.PI / 2 + ((i + d) / 10) * 2 * Math.PI;
          return [r * Math.cos(t), r * Math.sin(t)];
        }),
      ).flat(),
    ),
    115,
    115,
  ],
  perfilI: [
    'Engenharia',
    'Perfil I',
    poligono([
      [0, -1],
      [1, -1],
      [1, -0.65],
      [0.2, -0.65],
      [0.2, 0.65],
      [1, 0.65],
      [1, 1],
      [-1, 1],
      [-1, 0.65],
      [-0.2, 0.65],
      [-0.2, -0.65],
      [-1, -0.65],
      [-1, -1],
    ]),
    85,
    115,
  ],
  perfilL: [
    'Engenharia',
    'Perfil L',
    poligono([
      [-1, -1],
      [-0.45, -1],
      [-0.45, 0.45],
      [1, 0.45],
      [1, 1],
      [-1, 1],
    ]),
    100,
    100,
  ],
  perfilT: [
    'Engenharia',
    'Perfil T',
    poligono([
      [0, -1],
      [1, -1],
      [1, -0.55],
      [0.22, -0.55],
      [0.22, 1],
      [-0.22, 1],
      [-0.22, -0.55],
      [-1, -0.55],
      [-1, -1],
    ]),
    100,
    100,
  ],
  funil: [
    'Engenharia',
    'Funil',
    poligono([
      [0, -1],
      [1, -1],
      [0.2, 0.2],
      [0.2, 1],
      [-0.2, 1],
      [-0.2, 0.2],
      [-1, -1],
    ]),
    90,
    110,
  ],
  tanque: [
    'Engenharia',
    'Tanque',
    amostrar([
      curva(-Math.PI / 2, 0, (t) => [Math.cos(t), -0.6 + 0.4 * Math.sin(t)]),
      [
        [1, -0.6],
        [1, 0.6],
      ],
      curva(0, Math.PI, (t) => [Math.cos(t), 0.6 + 0.4 * Math.sin(t)]),
      [
        [-1, 0.6],
        [-1, -0.6],
      ],
      curva(Math.PI, 1.5 * Math.PI, (t) => [Math.cos(t), -0.6 + 0.4 * Math.sin(t)]),
    ]),
    70,
    120,
  ],
  aerofolio: [
    'Engenharia',
    'Aerofólio',
    (() => {
      const lado = (u: number, k: number) => [
        2 * u - 1,
        k * (1.48 * Math.sqrt(u) - 0.63 * u - 1.76 * u ** 2 + 1.42 * u ** 3 - 0.51 * u ** 4),
      ];
      return amostrar([curva(0, 1, (u) => lado(u, -1)), curva(1, 0, (u) => lado(u, 0.55))]);
    })(),
    170,
    40,
  ],
  lenteConv: [
    'Física',
    'Lente conv.',
    amostrar([curva(-1, 1, (y) => [1 - y * y, y]), curva(1, -1, (y) => [y * y - 1, y])]),
    45,
    130,
  ],
  lenteDiv: [
    'Física',
    'Lente div.',
    amostrar([
      [
        [0, -1],
        [1, -1],
      ],
      curva(-1, 1, (y) => [0.35 + 0.65 * y * y, y]),
      [
        [1, 1],
        [-1, 1],
      ],
      curva(1, -1, (y) => [-0.35 - 0.65 * y * y, y]),
      [
        [-1, -1],
        [0, -1],
      ],
    ]),
    50,
    130,
  ],
  orbital: [
    'Química',
    'Orbital p',
    amostrar([
      curva(0, Math.PI, (t) => [Math.sin(t) * Math.sin(2 * t) * 0.9, -Math.sin(t)]),
      curva(Math.PI, 0, (t) => [Math.sin(t) * Math.sin(2 * t) * 0.9, Math.sin(t)]),
    ]),
    60,
    130,
  ],
  bequer: [
    'Química',
    'Béquer',
    poligono([
      [0, -1],
      [1, -1],
      [0.85, -0.85],
      [0.85, 0.85],
      [0.7, 1],
      [-0.7, 1],
      [-0.85, 0.85],
      [-0.85, -0.85],
      [-1, -1],
    ]),
    90,
    105,
  ],
  erlenmeyer: [
    'Química',
    'Erlenmeyer',
    poligono([
      [0, -1],
      [0.3, -1],
      [0.3, -0.35],
      [1, 0.8],
      [0.85, 1],
      [-0.85, 1],
      [-1, 0.8],
      [-0.3, -0.35],
      [-0.3, -1],
    ]),
    90,
    115,
  ],
  balaoVol: [
    'Química',
    'Balão vol.',
    amostrar([
      [
        [0, -1],
        [0.22, -1],
      ],
      [
        [0.22, -1],
        [0.22, -0.278],
      ],
      arco(-75, 255, 0, 0.35, 0.65).map(([x, y]) => [x * 1.31, y]),
      [
        [-0.22, -0.278],
        [-0.22, -1],
      ],
      [
        [-0.22, -1],
        [0, -1],
      ],
    ]),
    85,
    120,
  ],
  mancha: [
    'Livres',
    'Mancha',
    polar(N, (i) => {
      const t = (i / N) * 2 * Math.PI;
      return 1 + 0.16 * Math.sin(2 * t + 1) + 0.1 * Math.sin(3 * t + 4);
    }),
  ],
};

export { CATALOGO };
export const BASES: Readonly<Record<string, Ponto[]>> = {
  ...Object.fromEntries(Object.entries(CATALOGO).map(([k, v]) => [k, v[2]])),
  // Texto solto usa a caixa do retângulo para seleção, alinhamento e ligações.
  texto: CATALOGO.quadrado![2],
};
export const NOMES: Readonly<Record<string, string>> = {
  ...Object.fromEntries(Object.entries(CATALOGO).map(([k, v]) => [k, v[1]])),
  livre: 'Desenho',
  texto: 'Texto',
};
export const tamanhoInicial = (tipo: string) => ({ rx: CATALOGO[tipo]?.[3] ?? 110, ry: CATALOGO[tipo]?.[4] ?? 110 });
