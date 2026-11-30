/** Folga (px) tolerada nas bordas, por causa de arredondamento de subpixel. */
const TOLERANCIA = 0.75;
/** Fração da altura de um trecho de texto a partir da qual a sobra acima/abaixo do bloco conta como transbordo. */
const SOBRA_TOLERADA_DO_TEXTO = 0.35;
const IGNORADOS = 'script,style,.katex-mathml,.ML__sr-only,.visually-hidden,[hidden]';
/** Menus flutuantes (`position: fixed`) vivem dentro do bloco mas não fazem parte do conteúdo medido nem recebem `zoom`. */
export const FLUTUANTES = '.deck-code-menu,[role="menu"]';

export interface MedidorDeTransbordo {
  /** Filhos diretos visíveis: são eles que recebem o `zoom` do encaixe. */
  readonly filhos: HTMLElement[];
  /** O conteúdo atual cabe no bloco? */
  cabe(): boolean;
}

/**
 * Fotografa a geometria do bloco `raiz` (caixas, filhos e trechos de texto) e devolve um medidor que responde se o conteúdo
 * cabe nele. O bloco não muda durante a busca do fator (só o `zoom` dos filhos), então a fotografia vale para todas as
 * tentativas de um mesmo encaixe.
 */
export function medirTransbordo(
  raiz: HTMLElement,
  { vertical = true }: { vertical?: boolean } = {},
): MedidorDeTransbordo {
  const estilo = getComputedStyle(raiz);
  const caixa = raiz.getBoundingClientRect();
  const escalaX = caixa.width / raiz.offsetWidth || 1;
  const escalaY = caixa.height / raiz.offsetHeight || 1;
  const conteudo = {
    esquerda: caixa.left + parseFloat(estilo.paddingLeft) * escalaX,
    direita: caixa.right - parseFloat(estilo.paddingRight) * escalaX,
    topo: caixa.top + parseFloat(estilo.paddingTop) * escalaY,
    base: caixa.bottom - parseFloat(estilo.paddingBottom) * escalaY,
  };
  // Um filho `position:absolute` (a legenda da equação, `bottom:1cqw`) se posiciona pela caixa de PADDING, não pela
  // de conteúdo: medi-lo contra a de conteúdo o deixava "sempre fora" e o encaixe levava a equação a ~2%.
  const preenchimento = {
    esquerda: caixa.left + parseFloat(estilo.borderLeftWidth) * escalaX,
    direita: caixa.right - parseFloat(estilo.borderRightWidth) * escalaX,
    topo: caixa.top + parseFloat(estilo.borderTopWidth) * escalaY,
    base: caixa.bottom - parseFloat(estilo.borderBottomWidth) * escalaY,
  };

  const posicionado = (elemento: Element | null) => {
    for (let atual = elemento; atual && atual !== raiz; atual = atual.parentElement) {
      if (getComputedStyle(atual).position === 'absolute') return true;
    }
    return false;
  };
  const filhos = [...raiz.children].filter(
    (elemento): elemento is HTMLElement =>
      elemento instanceof HTMLElement && !elemento.hidden && !elemento.matches(FLUTUANTES),
  );
  const textos = coletarTextos(raiz);

  // A caixa de um trecho de texto tem a altura da FONTE, não a da linha. Com `line-height` menor que a fonte (títulos: 1.08)
  // ela passa do bloco do texto em cima e embaixo sem que nada transborde. Sem descontar isso, um título encostado no topo
  // do bloco "nunca cabia" e era encolhido até sumir. Só se desconta sobra pequena: uma linha inteira fora do bloco
  // continua contando como transbordo.
  const blocoDoTexto = (texto: Text) => {
    let bloco = texto.parentElement;
    while (bloco && bloco !== raiz && getComputedStyle(bloco).display === 'inline') bloco = bloco.parentElement;
    return bloco && bloco !== raiz ? bloco.getBoundingClientRect() : null;
  };
  const aparar = (retangulo: DOMRect, bloco: DOMRect | null) => {
    if (!bloco || !retangulo.height) return retangulo;
    const limite = retangulo.height * SOBRA_TOLERADA_DO_TEXTO;
    const sobraCima = bloco.top - retangulo.top,
      sobraBaixo = retangulo.bottom - bloco.bottom;
    const topo = sobraCima > 0 && sobraCima <= limite ? bloco.top : retangulo.top;
    const base = sobraBaixo > 0 && sobraBaixo <= limite ? bloco.bottom : retangulo.bottom;
    return topo === retangulo.top && base === retangulo.bottom
      ? retangulo
      : new DOMRect(retangulo.x, topo, retangulo.width, base - topo);
  };
  const dentro = (retangulo: DOMRect, absoluto = false) => {
    const limite = absoluto ? preenchimento : conteudo;
    if (!retangulo.width || !retangulo.height) return true;
    const cabeNaLargura =
      retangulo.left >= limite.esquerda - TOLERANCIA && retangulo.right <= limite.direita + TOLERANCIA;
    if (!cabeNaLargura || !vertical) return cabeNaLargura;
    return retangulo.top >= limite.topo - TOLERANCIA && retangulo.bottom <= limite.base + TOLERANCIA;
  };
  const palavrasDentro = (texto: Text, absoluto: boolean) => {
    const bloco = blocoDoTexto(texto);
    const palavra = /\S+/g;
    for (let achado = palavra.exec(texto.data); achado; achado = palavra.exec(texto.data)) {
      const trecho = document.createRange();
      trecho.setStart(texto, achado.index);
      trecho.setEnd(texto, achado.index + achado[0].length);
      if ([...trecho.getClientRects()].some((retangulo) => !dentro(aparar(retangulo, bloco), absoluto))) return false;
    }
    return true;
  };
  const textoCabe = (texto: Text) => {
    const intervalo = document.createRange();
    intervalo.selectNodeContents(texto);
    const bloco = blocoDoTexto(texto);
    const absoluto = posicionado(texto.parentElement);
    const fora = [...intervalo.getClientRects()].filter((retangulo) => !dentro(aparar(retangulo, bloco), absoluto));
    // Com `white-space: pre-wrap` o espaço no fim da linha "pendura" para fora da caixa (invisível). Quando a linha enche
    // a largura, esse espaço passava da borda e "cabe" virava liga-desliga conforme a quebra de cada escala: o título
    // alternava entre dois tamanhos durante o zoom. Só conta o que passa quando se medem as palavras sem os espaços.
    return fora.length === 0 || palavrasDentro(texto, absoluto);
  };

  return {
    filhos,
    cabe() {
      if (raiz.scrollWidth > raiz.clientWidth + 1) return false;
      if (vertical && raiz.scrollHeight > raiz.clientHeight + 1) return false;
      if (filhos.some((filho) => !dentro(filho.getBoundingClientRect(), posicionado(filho)))) return false;
      return textos.every(textoCabe);
    },
  };
}

function coletarTextos(raiz: HTMLElement): Text[] {
  const textos: Text[] = [];
  const percurso = document.createTreeWalker(raiz, NodeFilter.SHOW_TEXT);
  for (let no = percurso.nextNode(); no; no = percurso.nextNode()) {
    if (no.textContent?.trim() && !no.parentElement?.closest(`${IGNORADOS},${FLUTUANTES}`)) textos.push(no as Text);
  }
  return textos;
}
