// Conversões entre o texto do deck (com `\textcolor`/`\colorbox`), o texto visível com
// cores por caractere e o DOM do campo editável. Só o texto visível é sincronizado.
import { lerTextoDoCampo, textoParaHtmlEditavel } from '../components/deckSlideTexto';
import { parseMathText } from '../math/mathText';

export interface Letra {
  ch: string;
  cor: string | null;
  marca: string | null;
}

export const textoDe = (letras: readonly Letra[]): string => letras.map((letra) => letra.ch).join('');

/** Lê o DOM do campo. O `<br data-fim>` só existe para o cursor alcançar a última linha. */
export function lerLetras(raiz: Node, cor: string | null = null, marca: string | null = null): Letra[] {
  const saida: Letra[] = [];
  const visitar = (no: Node, corAtual: string | null, marcaAtual: string | null) => {
    for (const filho of no.childNodes) {
      if (filho instanceof Text) {
        for (const ch of filho.data.split('')) saida.push({ ch, cor: corAtual, marca: marcaAtual });
      } else if (filho instanceof HTMLBRElement) {
        if (!filho.dataset.fim) saida.push({ ch: '\n', cor: corAtual, marca: marcaAtual });
      } else if (filho instanceof HTMLElement) {
        visitar(filho, filho.dataset.inlineColor ?? corAtual, filho.dataset.inlineMark ?? marcaAtual);
      }
    }
  };
  visitar(raiz, cor, marca);
  return saida;
}

export function letrasDaFonte(fonte: string): Letra[] {
  if (!fonte.includes('\\textcolor') && !fonte.includes('\\colorbox'))
    return fonte.split('').map((ch) => ({ ch, cor: null, marca: null }));
  const div = document.createElement('div');
  div.innerHTML = textoParaHtmlEditavel(fonte);
  return lerLetras(div);
}

/** O mesmo elemento que o editor desenha para o comando, ainda sem conteúdo. */
function moldura(comando: 'textcolor' | 'colorbox', valor: string): HTMLElement {
  const div = document.createElement('div');
  div.innerHTML = textoParaHtmlEditavel(`\\${comando}{${valor}}{x}`);
  // Valor que não forma um comando (veio malformado de alguém): fica sem cor.
  const elemento = (div.firstElementChild as HTMLElement | null) ?? document.createElement('span');
  elemento.replaceChildren();
  return elemento;
}

function folhas(texto: string): Node[] {
  return texto
    .split('\n')
    .flatMap((linha, i) => [
      ...(i ? [document.createElement('br')] : []),
      ...(linha ? [document.createTextNode(linha)] : []),
    ]);
}

function agrupar<T>(itens: readonly T[], chave: (item: T) => string | null): { valor: string | null; itens: T[] }[] {
  const grupos: { valor: string | null; itens: T[] }[] = [];
  for (const item of itens) {
    const valor = chave(item);
    const ultimo = grupos.at(-1);
    if (ultimo && ultimo.valor === valor) ultimo.itens.push(item);
    else grupos.push({ valor, itens: [item] });
  }
  return grupos;
}

/**
 * Ajusta as cores para que a fonte gerada continue válida: cor que atravessa a borda de
 * uma fórmula passa a cobri-la inteira; chave sem par e barra solta no fim ficam sem cor.
 */
export function normalizar(letras: readonly Letra[]): Letra[] {
  const saida = letras.map((letra) => ({ ...letra }));
  const formulas: [number, number][] = [];
  let inicio = 0;
  for (const parte of parseMathText(textoDe(letras))) {
    if (parte.latex !== undefined) formulas.push([inicio, inicio + parte.text.length]);
    inicio += parte.text.length;
  }
  for (const tipo of ['cor', 'marca'] as const) {
    for (const [de, ate] of formulas) {
      for (const [borda, fora] of [
        [de, de - 1],
        [ate - 1, ate],
      ]) {
        const valor = saida[borda!]![tipo];
        if (valor !== null && saida[fora!]?.[tipo] === valor) {
          for (let i = de; i < ate; i++) saida[i]![tipo] = valor;
        }
      }
    }
    let base = 0;
    for (const { valor, itens } of agrupar(saida, (letra) => letra[tipo])) {
      if (valor !== null) {
        const abertas: number[] = [];
        const soltas: number[] = [];
        itens.forEach((letra, i) => {
          let barras = 0;
          while (saida[base + i - barras - 1]?.ch === '\\') barras++;
          if (barras % 2) return;
          if (letra.ch === '{') abertas.push(i);
          if (letra.ch === '}' && abertas.pop() === undefined) soltas.push(i);
        });
        for (const i of [...soltas, ...abertas]) itens[i]![tipo] = null;
        let barrasNoFim = 0;
        while (itens[itens.length - 1 - barrasNoFim]?.ch === '\\') barrasNoFim++;
        if (barrasNoFim % 2) itens.at(-1)![tipo] = null;
      }
      base += itens.length;
    }
  }
  return saida;
}

export function montarNos(letras: readonly Letra[]): Node[] {
  return agrupar(letras, (letra) => letra.cor).flatMap(({ valor: cor, itens }) => {
    const internos = agrupar(itens, (letra) => letra.marca).flatMap(({ valor: marca, itens: trecho }) => {
      if (marca === null) return folhas(textoDe(trecho));
      const elemento = moldura('colorbox', marca);
      elemento.append(...folhas(textoDe(trecho)));
      return [elemento];
    });
    if (cor === null) return internos;
    const elemento = moldura('textcolor', cor);
    elemento.append(...internos);
    return [elemento];
  });
}

export function desenhar(campo: HTMLElement, letras: readonly Letra[]): void {
  const nos = montarNos(letras);
  if (letras.at(-1)?.ch === '\n') {
    const fim = document.createElement('br');
    fim.dataset.fim = '1';
    nos.push(fim);
  }
  campo.replaceChildren(...nos);
}

/** Texto no formato do deck, pelo mesmo leitor que o editor usa nos campos. */
export function fonteDasLetras(letras: readonly Letra[]): string {
  if (letras.every((letra) => letra.cor === null && letra.marca === null)) return textoDe(letras);
  const div = document.createElement('div');
  div.append(...montarNos(letras));
  return lerTextoDoCampo(div);
}

export function indiceDoPonto(campo: HTMLElement, no: Node, deslocamento: number): number {
  const range = document.createRange();
  range.selectNodeContents(campo);
  range.setEnd(no, deslocamento);
  const div = document.createElement('div');
  div.append(range.cloneContents());
  return lerLetras(div).length;
}

export function pontoDoIndice(campo: HTMLElement, indice: number): [Node, number] {
  const caminhante = document.createTreeWalker(campo, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
  let resta = indice;
  for (let no = caminhante.nextNode(); no; no = caminhante.nextNode()) {
    if (no instanceof Text) {
      if (resta <= no.length) return [no, resta];
      resta -= no.length;
    } else if (no instanceof HTMLBRElement) {
      const posicao = Array.prototype.indexOf.call(no.parentNode!.childNodes, no) as number;
      if (resta === 0) return [no.parentNode!, posicao];
      if (!no.dataset.fim) resta--;
      if (resta === 0) return [no.parentNode!, posicao + 1];
    }
  }
  return [campo, campo.childNodes.length];
}

/** `[âncora, foco]` em índices do texto visível, ou `null` se a seleção está fora do campo. */
export function lerSelecao(campo: HTMLElement): [number, number] | null {
  const selecao = getSelection();
  if (!selecao?.anchorNode || !selecao.focusNode) return null;
  if (!campo.contains(selecao.anchorNode) || !campo.contains(selecao.focusNode)) return null;
  return [
    indiceDoPonto(campo, selecao.anchorNode, selecao.anchorOffset),
    indiceDoPonto(campo, selecao.focusNode, selecao.focusOffset),
  ];
}

export function selecionar(campo: HTMLElement, ancora: number, foco: number = ancora): void {
  getSelection()?.setBaseAndExtent(...pontoDoIndice(campo, ancora), ...pontoDoIndice(campo, foco));
}
