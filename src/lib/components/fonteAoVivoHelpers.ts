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

/**
 * Calcula o `scrollTop` alvo para posicionar uma linha (1-based) perto do topo
 * do editor, respeitando linhas quebradas quando `deslocamentosVisuais` existe.
 */
export function calcularScrollTopParaLinha(
  linha: number,
  totalLinhas: number,
  alturaLinha: number,
  deslocamentosVisuais?: readonly number[],
  margemLinhas = 2,
): number {
  const totalSeguro = Math.max(1, totalLinhas);
  const linhaSegura = Math.max(1, Math.min(linha, totalSeguro));
  const linhaVisual = deslocamentosVisuais?.[linhaSegura - 1] ?? linhaSegura - 1;
  const alturaSegura = Number.isFinite(alturaLinha) && alturaLinha > 0 ? alturaLinha : 20;
  return Math.max(0, (linhaVisual - margemLinhas) * alturaSegura);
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

/**
 * Shift+Tab nos editores: remove até dois espaços (ou um tab) do começo de cada
 * linha tocada pela seleção. Sem seleção, desindenta a linha do cursor.
 */
export function desindentarSelecaoComEspacos(
  texto: string,
  inicioDaSelecao: number,
  fimDaSelecao: number,
): { texto: string; selecaoInicio: number; selecaoFim: number } {
  const inicio = Math.max(0, Math.min(inicioDaSelecao, texto.length));
  const fim = Math.max(inicio, Math.min(fimDaSelecao, texto.length));
  const inicioLinha = texto.lastIndexOf('\n', inicio - 1) + 1;
  const fimLinhaBruto = texto.indexOf('\n', fim);
  const fimLinha = fimLinhaBruto < 0 ? texto.length : fimLinhaBruto;
  const bloco = texto.slice(inicioLinha, fimLinha);
  const linhas = bloco.split('\n');

  let removidosAcumulados = 0;
  let posicaoOriginal = inicioLinha;
  const infoLinhas = linhas.map((linha) => {
    const corte = /^\t/.test(linha) ? 1 : Math.min(INDENTACAO.length, /^ +/.exec(linha)?.[0].length ?? 0);
    const info = { posicaoOriginal, corte, removidosAcumulados };
    removidosAcumulados += corte;
    posicaoOriginal += linha.length + 1;
    return info;
  });

  const mapearPosicao = (alvo: number): number => {
    if (alvo <= inicioLinha) return alvo;
    let posLinha = inicioLinha;
    for (let i = 0; i < linhas.length; i += 1) {
      const fimDaLinha = posLinha + linhas[i]!.length;
      if (alvo <= fimDaLinha) {
        const dentroDoPrefixo = Math.max(0, Math.min(infoLinhas[i]!.corte, alvo - posLinha));
        return alvo - infoLinhas[i]!.removidosAcumulados - dentroDoPrefixo;
      }
      posLinha = fimDaLinha + 1;
    }
    return alvo - removidosAcumulados;
  };

  const novoBloco = linhas.map((linha, indice) => linha.slice(infoLinhas[indice]!.corte)).join('\n');
  const novoTexto = `${texto.slice(0, inicioLinha)}${novoBloco}${texto.slice(fimLinha)}`;
  return {
    texto: novoTexto,
    selecaoInicio: Math.max(inicioLinha, mapearPosicao(inicio)),
    selecaoFim: Math.max(inicioLinha, mapearPosicao(fim)),
  };
}
