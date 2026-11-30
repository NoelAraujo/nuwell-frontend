/**
 * Funções puras compartilhadas pelos dois editores de fonte
 * (`FonteAoVivoView` e `PainelMarkdown`). Nenhum estado reativo vive aqui: tudo
 * entra por parâmetro (ver a regra de componente do cartão da onda 2).
 */

/** Formato mínimo de diagnóstico consumido pelo gutter dos editores. */
export interface DiagnosticoComLinha {
  nivel: 'erro' | 'aviso';
  linha?: number;
}

const INDENTACAO = '  ';

/**
 * Mapa `linha -> gravidade` usado para marcar o gutter. Uma linha com erro
 * continua marcada como erro mesmo que também tenha aviso.
 */
export function mapaDeDiagnosticosPorLinha(
  diagnosticos: readonly DiagnosticoComLinha[],
): Map<number, 'erro' | 'aviso'> {
  const mapa = new Map<number, 'erro' | 'aviso'>();
  for (const d of diagnosticos) {
    if (typeof d.linha !== 'number' || d.linha < 1) continue;
    if (mapa.get(d.linha) !== 'erro') mapa.set(d.linha, d.nivel);
  }
  return mapa;
}

/**
 * Faixa de caracteres que a linha (1-based) ocupa no texto: conta o `\n` das
 * linhas anteriores e não inclui o `\n` do fim da própria linha.
 */
export function faixaDaLinhaNoTexto(texto: string, linha: number): { inicio: number; fim: number } {
  const linhas = texto.split('\n');
  let inicio = 0;
  for (let i = 0; i < linha - 1 && i < linhas.length; i += 1) {
    inicio += linhas[i].length + 1;
  }
  return { inicio, fim: inicio + (linhas[linha - 1]?.length ?? 0) };
}

/** Tab nos editores: insere dois espaços no lugar da seleção e deixa o cursor depois deles. */
export function indentarSelecaoComEspacos(
  texto: string,
  inicioDaSelecao: number,
  fimDaSelecao: number,
): { texto: string; cursor: number } {
  return {
    texto: `${texto.slice(0, inicioDaSelecao)}${INDENTACAO}${texto.slice(fimDaSelecao)}`,
    cursor: inicioDaSelecao + INDENTACAO.length,
  };
}
