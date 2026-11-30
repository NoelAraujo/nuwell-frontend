/**
 * O que cada passo da Eliminação Gaussiana mostra. O cálculo é do motor
 * (`gaussianElimination`, o mesmo do nuwell-frontend); aqui só se decide a apresentação:
 * fase, selo, células pivô/alvo/zeradas, fator da operação e variáveis já resolvidas.
 * Puro: não toca DOM nem Svelte.
 */

/** Um passo, no formato que o motor devolve. */
export interface PassoGaussBruto {
  kind: string;
  matrix: number[][];
  description: string;
  latexDescription: string;
  pivotRow: number;
  pivotCol: number;
  targetRow?: number;
  swapRows?: [number, number];
  solvedVarIndex?: number;
  solvedValue?: number;
}

export interface ResultadoGaussBruto {
  steps: PassoGaussBruto[];
  solution: number[] | null;
  hasUniqueSolution: boolean;
}

export type FaseGauss = 'inicio' | 'eliminacao' | 'troca' | 'regressiva' | 'aviso';

export interface FatorGauss {
  linhaAlvo: number;
  linhaPivo: number;
  colunaPivo: number;
  numerador: number;
  denominador: number;
  valor: number;
}

export interface VariavelResolvida {
  indice: number;
  rotulo: string;
  valor: number;
  /** A linha da matriz em que ela foi resolvida. */
  linha: number;
}

export interface PassoGauss {
  fase: FaseGauss;
  rotuloFase: string;
  selo: string;
  matriz: number[][];
  pivoLinha: number | null;
  pivoColuna: number | null;
  alvoLinha: number | null;
  trocaLinhas: [number, number] | null;
  /** Células já zeradas até este passo, como `linha:coluna`. */
  zeradas: ReadonlySet<string>;
  fator: FatorGauss | null;
  resolvidas: VariavelResolvida[];
  totalVariaveis: number;
  latex: string;
  descricao: string;
}

const EPS = 1e-10;

function faseDoPasso(kind: string): FaseGauss {
  if (kind.includes('swap')) return 'troca';
  if (kind.includes('backsub')) return 'regressiva';
  if (kind.includes('inconsistent') || kind.includes('infinite')) return 'aviso';
  if (kind.includes('init')) return 'inicio';
  return 'eliminacao';
}

function rotuloDaFase(kind: string): string {
  if (kind.includes('backsub')) return 'Substituição regressiva';
  if (kind.includes('swap')) return 'Troca de linhas';
  if (kind.includes('eliminate')) return 'Eliminação';
  if (kind.includes('inconsistent')) return 'Sem solução';
  if (kind.includes('infinite')) return 'Infinitas soluções';
  if (kind.includes('init')) return 'Matriz inicial';
  return 'Eliminação gaussiana';
}

const indiceOuNulo = (valor: number | undefined): number | null => (valor !== undefined && valor >= 0 ? valor : null);

export function derivarPassoGauss(passos: readonly PassoGaussBruto[], indice: number): PassoGauss {
  const passo = passos[indice]!;
  const anterior = indice > 0 ? passos[indice - 1]! : null;
  const fase = faseDoPasso(passo.kind);
  const pivoLinha = indiceOuNulo(passo.pivotRow);
  const pivoColuna = indiceOuNulo(passo.pivotCol);
  const alvoLinha = indiceOuNulo(passo.targetRow);

  const zeradas = new Set<string>();
  for (let i = 0; i <= indice; i += 1) {
    const p = passos[i]!;
    if (faseDoPasso(p.kind) === 'eliminacao' && p.targetRow !== undefined && p.pivotCol >= 0)
      zeradas.add(`${p.targetRow}:${p.pivotCol}`);
  }

  // O fator da operação, lido da matriz ANTERIOR: m = a(alvo,coluna) / a(pivô,coluna).
  const antes = anterior?.matrix;
  const fator: FatorGauss | null =
    pivoLinha !== null &&
    pivoColuna !== null &&
    alvoLinha !== null &&
    antes?.[pivoLinha] &&
    antes[alvoLinha] &&
    Math.abs(antes[pivoLinha]![pivoColuna]!) > EPS
      ? {
          linhaAlvo: alvoLinha,
          linhaPivo: pivoLinha,
          colunaPivo: pivoColuna,
          numerador: antes[alvoLinha]![pivoColuna]!,
          denominador: antes[pivoLinha]![pivoColuna]!,
          valor: antes[alvoLinha]![pivoColuna]! / antes[pivoLinha]![pivoColuna]!,
        }
      : null;

  const resolvidas = new Map<number, VariavelResolvida>();
  for (let i = 0; i <= indice; i += 1) {
    const p = passos[i]!;
    if (p.solvedVarIndex !== undefined && p.solvedVarIndex >= 0 && p.solvedValue !== undefined) {
      resolvidas.set(p.solvedVarIndex, {
        indice: p.solvedVarIndex,
        rotulo: `x${p.solvedVarIndex + 1}`,
        valor: p.solvedValue,
        linha: p.pivotRow,
      });
    }
  }
  const lista = [...resolvidas.values()].sort((a, b) => a.indice - b.indice);

  const linhas = passo.matrix.length;
  const variaveis = Math.max(0, (passo.matrix[0]?.length ?? 1) - 1);
  let selo: string;
  if (fase === 'inicio') selo = 'Início';
  else if (fase === 'troca' && passo.swapRows) selo = `L${passo.swapRows[0] + 1} ↔ L${passo.swapRows[1] + 1}`;
  else if (fase === 'regressiva')
    selo = passo.solvedVarIndex === undefined ? 'Início' : `Variável ${lista.length}/${variaveis}`;
  else if (fase === 'aviso') selo = 'Atenção';
  else if (pivoLinha !== null && pivoColuna !== null && alvoLinha !== null)
    selo = `Pivô ${pivoLinha + 1}/${Math.max(1, Math.min(linhas, variaveis))} · L${alvoLinha + 1}/${linhas}`;
  else selo = `${indice + 1}/${passos.length}`;

  return {
    fase,
    rotuloFase: rotuloDaFase(passo.kind),
    selo,
    matriz: passo.matrix,
    pivoLinha,
    pivoColuna,
    alvoLinha,
    trocaLinhas: passo.swapRows ?? null,
    zeradas,
    fator,
    resolvidas: lista,
    totalVariaveis: variaveis,
    latex: passo.latexDescription,
    descricao: passo.description,
  };
}
