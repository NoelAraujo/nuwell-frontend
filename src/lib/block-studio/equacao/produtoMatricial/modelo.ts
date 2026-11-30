/**
 * Modelo puro do passo a passo do PRODUTO MATRICIAL (A × B = C).
 *
 * Nada aqui toca DOM nem Svelte: recebe o que `multiplyMatrices` (motor de
 * equações) devolve e decide o que a tela mostra em cada passo — quais células
 * ficam fortes, quais viram contexto, o que entra na fórmula em LaTeX. É o que
 * `scripts/produto-matricial-modelo.test.mjs` verifica.
 *
 * Dois modos de caminhar:
 *  - `celula`: um passo por célula de C (a conta inteira de uma vez);
 *  - `termo`: um passo por termo da soma, mais um passo final por célula.
 */

export type ModoPassos = 'celula' | 'termo';

export interface TermoProduto {
  k: number;
  esquerda: number;
  direita: number;
  produto: number;
  parcial: number;
}

export interface PassoProduto {
  /** `termo` = soma ainda em andamento; `final` = célula concluída. */
  tipo: 'termo' | 'final';
  linha: number;
  coluna: number;
  /** Termos já somados nesta célula, na ordem de k. */
  termos: TermoProduto[];
  parcial: number;
  valorFinal: number | null;
}

export interface ProdutoMatricial {
  esquerda: number[][];
  direita: number[][];
  resultado: number[][];
  /** Todos os passos (por termo e finais), na ordem em que acontecem. */
  passos: PassoProduto[];
}

/** O formato que `multiplyMatrices` (matrix-product-engine) devolve. */
export interface ProdutoBruto {
  leftMatrix: number[][];
  rightMatrix: number[][];
  result: number[][];
  steps: Array<{
    kind: 'term' | 'final';
    rowIndex: number;
    columnIndex: number;
    terms: Array<{ k: number; leftValue: number; rightValue: number; product: number; partial: number }>;
    partial: number;
    finalValue: number | null;
  }>;
}

export function produtoDoMotor(bruto: ProdutoBruto): ProdutoMatricial {
  return {
    esquerda: bruto.leftMatrix,
    direita: bruto.rightMatrix,
    resultado: bruto.result,
    passos: bruto.steps.map((passo) => ({
      tipo: passo.kind === 'final' ? 'final' : 'termo',
      linha: passo.rowIndex,
      coluna: passo.columnIndex,
      termos: passo.terms.map((t) => ({
        k: t.k,
        esquerda: t.leftValue,
        direita: t.rightValue,
        produto: t.product,
        parcial: t.partial,
      })),
      parcial: passo.partial,
      valorFinal: passo.finalValue,
    })),
  };
}

/** Passos que o modo percorre: `celula` só anda pelos finais, como no Nuwell. */
export function passosDoModo(passos: readonly PassoProduto[], modo: ModoPassos): PassoProduto[] {
  return modo === 'celula' ? passos.filter((p) => p.tipo === 'final') : [...passos];
}

/**
 * Ao trocar de modo, fica na MESMA célula (nunca volta ao início). De célula
 * para termo cai no passo final da célula; de termo para célula, também.
 */
export function indiceAoTrocarModo(
  atuais: readonly PassoProduto[],
  indice: number,
  novos: readonly PassoProduto[],
  modoNovo: ModoPassos,
): number {
  const atual = atuais[indice];
  if (!atual) return 0;
  const tipo = modoNovo === 'celula' || atual.tipo === 'final' ? 'final' : 'termo';
  const achado = novos.findIndex((p) => p.linha === atual.linha && p.coluna === atual.coluna && p.tipo === tipo);
  return achado >= 0 ? achado : 0;
}

export const chaveDaCelula = (linha: number, coluna: number): string => `${linha}-${coluna}`;

/** Células de C cujo passo final já aconteceu até `indice` (inclusive). */
export function celulasConcluidas(passos: readonly PassoProduto[], indice: number): Set<string> {
  const feitas = new Set<string>();
  for (const passo of passos.slice(0, indice + 1))
    if (passo.tipo === 'final') feitas.add(chaveDaCelula(passo.linha, passo.coluna));
  return feitas;
}

export interface Foco {
  linha: number;
  coluna: number;
  /** Índice do termo em análise; `null` = todos os termos da célula contam. */
  k: number | null;
}

/** O termo que a soma acabou de somar (último da lista) — `undefined` numa célula já concluída. */
const ultimoTermo = (passo: PassoProduto): TermoProduto | undefined => passo.termos[passo.termos.length - 1];

export function focoDoPasso(passo: PassoProduto): Foco {
  const termo = passo.tipo === 'termo' ? ultimoTermo(passo) : undefined;
  return { linha: passo.linha, coluna: passo.coluna, k: termo ? termo.k : null };
}

/** Como cada célula de A ou B aparece: forte (em análise), contexto (só pertence à linha/coluna) ou nenhum. */
export type DestaqueEntrada = 'forte' | 'contexto' | null;

export function destaqueEmA(linha: number, coluna: number, foco: Foco): DestaqueEntrada {
  if (linha !== foco.linha) return null;
  return foco.k === null || coluna === foco.k ? 'forte' : 'contexto';
}

export function destaqueEmB(linha: number, coluna: number, foco: Foco): DestaqueEntrada {
  if (coluna !== foco.coluna) return null;
  return foco.k === null || linha === foco.k ? 'forte' : 'contexto';
}

export type EstadoEmC = 'ativa' | 'parcial' | 'concluida' | 'pendente';

export function estadoEmC(
  linha: number,
  coluna: number,
  passo: PassoProduto,
  concluidas: ReadonlySet<string>,
): EstadoEmC {
  if (linha === passo.linha && coluna === passo.coluna) return passo.tipo === 'termo' ? 'parcial' : 'ativa';
  return concluidas.has(chaveDaCelula(linha, coluna)) ? 'concluida' : 'pendente';
}

/** O valor da célula ativa de C: a soma parcial enquanto o cálculo anda, o valor final depois. */
export function valorDaCelulaAtiva(passo: PassoProduto): number {
  return passo.valorFinal ?? passo.parcial;
}

export function formatarValor(valor: number): string {
  if (Math.abs(valor) < 1e-10) return '0';
  if (Number.isInteger(valor)) return String(valor);
  return String(Math.round(valor * 10000) / 10000);
}

/** Legenda só enquanto a soma anda; a célula concluída já aparece como C_ij na fórmula. */
export function legendaDoPasso(passo: PassoProduto, totalTermos: number): string {
  const termo = passo.tipo === 'termo' ? ultimoTermo(passo) : undefined;
  if (!termo) return '';
  return `Termo ${termo.k + 1} de ${totalTermos} · soma parcial ${formatarValor(passo.parcial)}`;
}

/** `#rrggbb` é o único formato de cor que o LaTeX aceita. */
const HEX_RGB = /^#[0-9a-f]{6}$/i;
const ehHex = (hex: string): boolean => HEX_RGB.test(hex);

/** Mistura dois `#rrggbb` (peso `peso` para `a`). O LaTeX só aceita cor concreta, sem transparência. */
export function misturarHex(a: string, b: string, peso: number): string {
  if (!ehHex(a) || !ehHex(b)) return a;
  const canal = (hex: string, i: number) => parseInt(hex.slice(1 + i * 2, 3 + i * 2), 16);
  return `#${[0, 1, 2]
    .map((i) =>
      Math.round(canal(a, i) * peso + canal(b, i) * (1 - peso))
        .toString(16)
        .padStart(2, '0'),
    )
    .join('')}`;
}

export interface CoresLatex {
  /** Valores vindos da linha de A. */
  linha: string;
  /** Valores vindos da coluna de B. */
  coluna: string;
  /** Resultado da célula. */
  resultado: string;
  /** Termos já somados (apagados). */
  apagado: string;
  /** Fundo da caixa que marca o termo atual. */
  caixa: string;
}

const cor = (hex: string, texto: string): string => `\\textcolor{${hex}}{${texto}}`;

/**
 * A conta da célula em quatro linhas alinhadas (símbolos, números, produtos,
 * resultado). Com `foco.k`, só o termo atual aparece em caixa; os já somados
 * ficam apagados. Sem `foco.k`, todos os termos contam e saem coloridos.
 */
export function latexDoPasso(passo: PassoProduto, cores: CoresLatex): string {
  const foco = focoDoPasso(passo);
  const i = passo.linha + 1;
  const j = passo.coluna + 1;
  const emFoco = (t: TermoProduto) => foco.k !== null && t.k === foco.k;
  const marcar = (t: TermoProduto, normal: string, apagado: string): string => {
    if (foco.k === null) return normal;
    return emFoco(t) ? `\\colorbox{${cores.caixa}}{$${normal}$}` : cor(cores.apagado, apagado);
  };
  const simbolico = (t: TermoProduto) => `a_{${i}${t.k + 1}}\\cdot b_{${t.k + 1}${j}}`;
  const numerico = (t: TermoProduto) =>
    `${cor(cores.linha, formatarValor(t.esquerda))}\\cdot${cor(cores.coluna, formatarValor(t.direita))}`;
  const numericoApagado = (t: TermoProduto) => `${formatarValor(t.esquerda)}\\cdot${formatarValor(t.direita)}`;

  const juntar = (partes: string[]) => partes.join(' + ');
  const linhas = [
    `C_{${i}${j}} &= ${juntar(passo.termos.map((t) => marcar(t, simbolico(t), simbolico(t))))}`,
    `&= ${juntar(passo.termos.map((t) => marcar(t, numerico(t), numericoApagado(t))))}`,
    `&= ${juntar(passo.termos.map((t) => marcar(t, formatarValor(t.produto), formatarValor(t.produto))))}`,
    `&= ${cor(cores.resultado, formatarValor(valorDaCelulaAtiva(passo)))}`,
  ];
  return `\\begin{aligned}\n${linhas.join(' \\\\\n')}\n\\end{aligned}`;
}

/** Devolve `valor` se já é `#rrggbb` (o único formato que o LaTeX aceita); senão, o padrão. */
export function hexOuPadrao(valor: string, padrao: string): string {
  const limpo = valor.trim();
  return ehHex(limpo) ? limpo : padrao;
}

/** As duas matrizes da detecção, na forma numérica; `null` se faltar alguma ou não for retangular. */
export function matrizesDoProduto(
  params: Record<string, unknown>,
): { esquerda: number[][]; direita: number[][] } | null {
  const numerica = (valor: unknown): number[][] | null =>
    Array.isArray(valor) &&
    valor.length > 0 &&
    valor.every((l) => Array.isArray(l) && l.length > 0 && l.every((c) => typeof c === 'number' && Number.isFinite(c)))
      ? (valor as number[][])
      : null;
  const esquerda = numerica(params.leftMatrix ?? params.matrixA ?? params.left);
  const direita = numerica(params.rightMatrix ?? params.matrixB ?? params.right);
  return esquerda && direita ? { esquerda, direita } : null;
}
