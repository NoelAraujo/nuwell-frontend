import type { DadosGrafos } from '../../grafos/tipos.ts';

export interface Circulo {
  x: number;
  y: number;
  r: number;
}

export interface Contorno {
  nome: string;
  /** Índice do primeiro vértice do conjunto, de onde vem a cor. */
  primeiro: number;
  pontos: Array<[number, number]>;
  /** Onde o nome é escrito, do lado de fora: -1 à esquerda, 1 à direita. */
  ancora: [number, number];
  lado: -1 | 1;
}

type Ponto = [number, number];
const giro = (o: Ponto, a: Ponto, b: Ponto) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);

function envoltoria(pontos: Ponto[]): Ponto[] {
  const ordem = [...pontos].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const meia = (lista: Ponto[]) => {
    const saida: Ponto[] = [];
    for (const p of lista) {
      while (saida.length > 1 && giro(saida[saida.length - 2]!, saida[saida.length - 1]!, p) <= 0) saida.pop();
      saida.push(p);
    }
    return saida.slice(0, -1);
  };
  return [...meia(ordem), ...meia(ordem.reverse())];
}

const dentro = (p: Ponto, poligono: Ponto[]) =>
  poligono.every((a, i) => giro(a, poligono[(i + 1) % poligono.length]!, p) >= 0);

/**
 * Um contorno em volta dos vértices de cada conjunto nomeado (`grupo` 1 é `conjuntos[0]`; sem grupo conta como 1).
 * Conjunto cujo contorno engoliria um vértice de fora não é desenhado: diria o contrário do que é.
 */
export function contornos(dados: DadosGrafos, circulos: ReadonlyArray<Circulo | undefined>, ocultos?: ReadonlySet<number>): Contorno[] {
  const todos = circulos.flatMap((c) => (c ? [c.x] : []));
  const meio = todos.reduce((s, x) => s + x, 0) / Math.max(1, todos.length);
  return (dados.conjuntos ?? []).flatMap((nome, g) => {
    const meus = dados.vertices.flatMap((v, i) => ((v.grupo ?? 1) - 1 === g && circulos[i] ? [i] : []));
    if (!meus.length || meus.some((i) => ocultos?.has(i))) return [];
    const pontos = envoltoria(
      meus.flatMap((i) => {
        const c = circulos[i]!;
        return Array.from({ length: 24 }, (_, k): Ponto => {
          const a = (k * Math.PI) / 12;
          return [c.x + c.r * Math.cos(a), c.y + c.r * Math.sin(a)];
        });
      }),
    );
    if (circulos.some((c, i) => c && !meus.includes(i) && dentro([c.x, c.y], pontos))) return [];
    const lado = meus.reduce((s, i) => s + circulos[i]!.x, 0) / meus.length >= meio ? 1 : -1;
    const ponta = pontos.reduce((a, b) => (b[0] * lado > a[0] * lado ? b : a));
    return [{ nome, primeiro: meus[0]!, pontos, ancora: [ponta[0], ponta[1]] as Ponto, lado: lado as -1 | 1 }];
  });
}
