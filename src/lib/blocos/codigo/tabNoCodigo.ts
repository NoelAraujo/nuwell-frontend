/**
 * Tab dentro de um campo de código editável (contenteditable): recua com espaços em vez de
 * passar o foco ao próximo item. Shift+Tab desfaz o recuo. Com várias linhas selecionadas,
 * recua/desrecua todas.
 */

export const LARGURA_DO_RECUO = 4;

export interface EdicaoDeTexto {
  /** Posição (em caracteres do texto do campo) onde a edição começa. */
  inicio: number;
  /** Quantos caracteres são removidos a partir de `inicio`. */
  remover: number;
  inserir: string;
}

/**
 * As edições que o Tab faz no texto, da última para a primeira (assim as posições anteriores
 * continuam valendo ao aplicá-las em sequência).
 */
export function edicoesDoTab(
  texto: string,
  inicio: number,
  fim: number,
  desfazer: boolean,
  largura = LARGURA_DO_RECUO,
): EdicaoDeTexto[] {
  const comecoDaLinha = (pos: number) => texto.lastIndexOf('\n', pos - 1) + 1;
  const varias = texto.slice(inicio, fim).includes('\n');
  if (!desfazer && !varias) {
    // Tab simples: vai até a próxima coluna múltipla da largura (substitui a seleção, se houver).
    const coluna = inicio - comecoDaLinha(inicio);
    return [{ inicio, remover: fim - inicio, inserir: ' '.repeat(largura - (coluna % largura)) }];
  }
  const edicoes: EdicaoDeTexto[] = [];
  let linha = comecoDaLinha(inicio);
  const inicios: number[] = [];
  while (linha <= fim) {
    inicios.push(linha);
    const proximo = texto.indexOf('\n', linha);
    if (proximo < 0) break;
    linha = proximo + 1;
    // Seleção que termina no começo de uma linha não inclui essa linha.
    if (linha === fim && linha > inicio) break;
  }
  for (const pos of inicios.reverse()) {
    if (!desfazer) {
      if (texto[pos] !== '\n' && pos < texto.length)
        edicoes.push({ inicio: pos, remover: 0, inserir: ' '.repeat(largura) });
      continue;
    }
    let n = 0;
    if (texto[pos] === '\t') n = 1;
    else while (n < largura && texto[pos + n] === ' ') n++;
    if (n) edicoes.push({ inicio: pos, remover: n, inserir: '' });
  }
  return edicoes;
}

/** Onde a seleção fica depois de aplicar as edições. */
export function selecaoDepoisDoTab(
  texto: string,
  inicio: number,
  fim: number,
  edicoes: EdicaoDeTexto[],
): { novoInicio: number; novoFim: number } {
  if (!edicoes.length) return { novoInicio: inicio, novoFim: fim };
  if (edicoes.length === 1 && !texto.slice(inicio, fim).includes('\n') && edicoes[0].inserir) {
    const ponto = edicoes[0].inicio + edicoes[0].inserir.length;
    return { novoInicio: ponto, novoFim: ponto };
  }
  const comecoDaPrimeira = texto.lastIndexOf('\n', inicio - 1) + 1;
  // As edições vêm da última para a primeira linha; a da primeira linha é a última da lista.
  const primeira = edicoes.at(-1)!;
  const deltaPrimeira = primeira.inicio === comecoDaPrimeira ? primeira.inserir.length - primeira.remover : 0;
  const total = edicoes.reduce((soma, e) => soma + e.inserir.length - e.remover, 0);
  return { novoInicio: Math.max(comecoDaPrimeira, inicio + deltaPrimeira), novoFim: Math.max(inicio, fim + total) };
}

/** Posição de texto → nó e deslocamento no DOM do campo. */
function pontoNoCampo(campo: HTMLElement, posicao: number): { no: Node; deslocamento: number } {
  const andador = document.createTreeWalker(campo, NodeFilter.SHOW_TEXT);
  let resto = posicao;
  let ultimo: Text | null = null;
  for (let no = andador.nextNode() as Text | null; no; no = andador.nextNode() as Text | null) {
    ultimo = no;
    if (resto <= no.data.length) return { no, deslocamento: resto };
    resto -= no.data.length;
  }
  return ultimo ? { no: ultimo, deslocamento: ultimo.data.length } : { no: campo, deslocamento: 0 };
}

function posicaoDoPonto(campo: HTMLElement, no: Node, deslocamento: number): number {
  const trecho = document.createRange();
  trecho.selectNodeContents(campo);
  trecho.setEnd(no, deslocamento);
  return trecho.toString().length;
}

/** Trata a tecla Tab num campo de código; devolve `true` se a consumiu. */
export function tabNoCampoDeCodigo(event: KeyboardEvent): boolean {
  if (event.key !== 'Tab' || event.ctrlKey || event.metaKey || event.altKey) return false;
  const campo = event.currentTarget as HTMLElement;
  const selecao = window.getSelection();
  if (!selecao?.rangeCount || !campo.contains(selecao.anchorNode)) return false;
  event.preventDefault();
  const trecho = selecao.getRangeAt(0);
  const texto = campo.textContent ?? '';
  const inicio = posicaoDoPonto(campo, trecho.startContainer, trecho.startOffset);
  const fim = posicaoDoPonto(campo, trecho.endContainer, trecho.endOffset);
  const edicoes = edicoesDoTab(texto, inicio, fim, event.shiftKey);
  for (const edicao of edicoes) {
    const de = pontoNoCampo(campo, edicao.inicio);
    const ate = pontoNoCampo(campo, edicao.inicio + edicao.remover);
    const alvo = document.createRange();
    alvo.setStart(de.no, de.deslocamento);
    alvo.setEnd(ate.no, ate.deslocamento);
    selecao.removeAllRanges();
    selecao.addRange(alvo);
    // execCommand mantém o desfazer do navegador e dispara `input` como uma digitação.
    if (edicao.inserir) document.execCommand('insertText', false, edicao.inserir);
    else document.execCommand('delete');
  }
  const { novoInicio, novoFim } = selecaoDepoisDoTab(texto, inicio, fim, edicoes);
  const a = pontoNoCampo(campo, Math.max(0, novoInicio));
  const b = pontoNoCampo(campo, Math.max(0, novoFim));
  const final = document.createRange();
  final.setStart(a.no, a.deslocamento);
  final.setEnd(b.no, b.deslocamento);
  selecao.removeAllRanges();
  selecao.addRange(final);
  return true;
}
