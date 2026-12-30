/**
 * Figuras do material: `![legenda](imagens/a.png){#fig:nome}` sozinha na linha.
 * No texto, `@fig:nome` ou `\ref{fig:nome}` vira "Figura N"; o número segue a ordem do documento.
 */

export interface FiguraMaterial {
  legenda: string;
  src: string;
  /** Sem o prefixo `fig:`. Vazio: figura sem número. */
  nome: string;
}
const NOME = '[\\p{L}\\d](?:[\\p{L}\\d_-]*[\\p{L}\\d])?';
const LINHA = `^ {0,3}!\\[([^\\n]*?)\\]\\(([^()\\s]+)\\)(?:\\{#fig:(${NOME})\\})?[ \\t]*$`;
export const linhasDeFigura = () => new RegExp(LINHA, 'gmu');
export const referencias = () => new RegExp(`(?<![\\p{L}\\d])@fig:(${NOME})|\\\\ref\\{fig:(${NOME})\\}`, 'gu');

export function lerFigura(linha: string): FiguraMaterial | null {
  const m = new RegExp(LINHA, 'u').exec(linha.trim());
  return m && { legenda: m[1]!, src: m[2]!, nome: m[3] ?? '' };
}
export const escreverFigura = ({ legenda, src, nome }: FiguraMaterial): string =>
  `![${legenda.replace(/\s*\n\s*/g, ' ').replace(/\]\(/g, '] (')}](${src})${nome ? `{#fig:${nome}}` : ''}`;

/** "Plano inclinado!" → `plano-inclinado`. */
export const nomeDeFigura = (texto: string): string =>
  texto
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9_]+/g, '-')
    .replace(/^[-_]+|[-_]+$/g, '')
    .slice(0, 40)
    .replace(/[-_]+$/, '');

export function nomeLivre(base: string, usados: ReadonlySet<string>): string {
  const raiz = nomeDeFigura(base) || 'figura';
  let nome = raiz;
  for (let n = 2; usados.has(nome); n++) nome = `${raiz}-${n}`;
  return nome;
}
