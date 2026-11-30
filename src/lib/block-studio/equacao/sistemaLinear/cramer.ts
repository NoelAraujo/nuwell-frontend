/**
 * Regra de Cramer: x_i = det(A_i) / det(A), em que A_i é A com a coluna i trocada por b.
 *
 * A apresentação mostra os determinantes SÓ COM O RESULTADO (calculados por Laplace, pela
 * 1ª linha) e dá a ênfase às divisões. Puro: sem DOM e sem Svelte.
 */
import { quaseZero } from './formatacao.ts';

export interface PassoCramer {
  tipo: 'plano' | 'determinantes' | 'singular' | 'divisao';
  /** Variável (1…n) de uma divisão; `null` nos demais. */
  variavel: number | null;
  n: number;
  /** O sistema aumentado [A|b]. */
  aumentada: number[][];
  /** [A, A₁, …, Aₙ] (só `[A]` quando det(A) = 0). */
  matrizes: number[][][];
  /** Os determinantes, na mesma ordem de `matrizes`. */
  dets: number[];
  x: number | null;
  latex: string;
}

export interface ResultadoCramer {
  passos: PassoCramer[];
  solucao: number[] | null;
  /** Por que o método não se aplica (sistema não quadrado). */
  aviso: string;
}

const SUBSCRITOS = ['₀', '₁', '₂', '₃', '₄', '₅', '₆', '₇', '₈', '₉'];
/** `det(A)`, `det(A₁)`, … */
export const nomeDeterminante = (i: number): string =>
  i === 0
    ? 'det(A)'
    : `det(A${String(i)
        .split('')
        .map((d) => SUBSCRITOS[Number(d)])
        .join('')})`;

const copia = (m: number[][]): number[][] => m.map((linha) => [...linha]);

/** O menor M(1,j): a matriz sem a 1ª linha e sem a coluna j. */
const menor = (m: number[][], j: number): number[][] => m.slice(1).map((linha) => linha.filter((_, c) => c !== j));

/** Determinante por Laplace pela 1ª linha. */
export function determinanteLaplace(m: number[][]): number {
  if (m.length === 1) return m[0]![0]!;
  return m[0]!.reduce((soma, a, j) => soma + (j % 2 ? -1 : 1) * a * determinanteLaplace(menor(m, j)), 0);
}

/** A com a coluna `i` (1-based) trocada por `b`. */
export const trocarColuna = (a: number[][], b: number[], i: number): number[][] =>
  a.map((linha, r) => linha.map((v, c) => (c === i - 1 ? b[r]! : v)));

export function montarCramer(aumentada: number[][]): ResultadoCramer {
  const n = aumentada.length;
  const colunas = aumentada[0]?.length ?? 0;
  if (!n || colunas !== n + 1) {
    return {
      passos: [],
      solucao: null,
      aviso: `A regra de Cramer precisa de um sistema quadrado: o seu tem ${n} equação(ões) e ${Math.max(colunas - 1, 0)} incógnita(s). Use a eliminação gaussiana.`,
    };
  }
  const a = aumentada.map((linha) => linha.slice(0, n));
  const b = aumentada.map((linha) => linha[n]!);
  const matrizes = [a, ...Array.from({ length: n }, (_, k) => trocarColuna(a, b, k + 1))];
  const dets = matrizes.map(determinanteLaplace);
  const base = { n, aumentada: copia(aumentada), matrizes, dets, x: null, variavel: null };

  const passos: PassoCramer[] = [
    {
      ...base,
      tipo: 'plano',
      latex:
        '\\begin{aligned} x_{i} &= \\dfrac{\\det(A_{i})}{\\det(A)} \\\\ A_{i} &= A \\text{ com a coluna } i \\text{ trocada por } b \\end{aligned}',
    },
  ];

  if (quaseZero(dets[0]!)) {
    passos.push({
      ...base,
      tipo: 'singular',
      matrizes: [a],
      dets: [0],
      latex: '\\det(A) = 0 ;\\Rightarrow; \\text{a regra de Cramer não se aplica}',
    });
    return { passos, solucao: null, aviso: '' };
  }
  passos.push({ ...base, tipo: 'determinantes', latex: '' });
  const solucao: number[] = [];
  for (let i = 1; i <= n; i += 1) {
    const x = dets[i]! / dets[0]!;
    solucao.push(x);
    passos.push({ ...base, tipo: 'divisao', variavel: i, x, latex: '' });
  }
  return { passos, solucao, aviso: '' };
}
