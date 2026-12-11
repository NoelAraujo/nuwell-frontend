// Núcleo do encaixe de conteúdo (docs/ENCAIXE-DE-CONTEUDO.md) em JavaScript puro, sem dependências: o editor o usa por
// `limitarConteudo` e a exportação HTML o embute no player (`?raw`), para o HTML refazer o encaixe quando o zoom muda.
// Só `export function`/`export const` no nível de cima: o player tira o `export` e embrulha tudo numa função.
// Tipos em `nucleo.d.ts`.

/** Folga (px) tolerada nas bordas, por causa de arredondamento de subpixel. */
const TOLERANCIA = 0.75;
/** Fração da altura de um trecho de texto a partir da qual a sobra acima/abaixo do bloco conta como transbordo. */
const SOBRA_TOLERADA_DO_TEXTO = 0.35;
const IGNORADOS = 'script,style,.katex-mathml,.ML__sr-only,.visually-hidden,[hidden]';
/** Menus flutuantes (`position: fixed`) vivem dentro do bloco mas não fazem parte do conteúdo medido nem recebem `zoom`. */
export const FLUTUANTES = '.deck-code-menu,[role="menu"]';

/**
 * Fotografa a geometria do bloco `raiz` (caixas, filhos e trechos de texto) e devolve um medidor que responde se o conteúdo
 * cabe nele. O bloco não muda durante a busca do fator (só o `zoom` dos filhos), então a fotografia vale para todas as
 * tentativas de um mesmo encaixe.
 */
export function medirTransbordo(raiz, { vertical = true } = {}) {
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

  const posicionado = (elemento) => {
    for (let atual = elemento; atual && atual !== raiz; atual = atual.parentElement) {
      if (getComputedStyle(atual).position === 'absolute') return true;
    }
    return false;
  };
  const filhos = [...raiz.children].filter(
    (elemento) => elemento instanceof HTMLElement && !elemento.hidden && !elemento.matches(FLUTUANTES),
  );
  const textos = coletarTextos(raiz);
  // Texto numa linha só dentro de quem esconde o excesso (o título da moldura da caixa: `nowrap` + `overflow: hidden`)
  // fica dentro do bloco mas cortado pela caixa dele: sem olhar para ela, o título era encolhido só até a borda do
  // bloco e perdia o fim ("Evitar sobreaj").
  const recortadores = new Set();
  for (const texto of textos) {
    for (let atual = texto.parentElement; atual && atual !== raiz; atual = atual.parentElement) {
      const visual = getComputedStyle(atual);
      const esconde = visual.overflowX === 'hidden' || visual.overflowX === 'clip';
      if (esconde && (visual.whiteSpace.startsWith('nowrap') || visual.textOverflow === 'ellipsis'))
        recortadores.add(atual);
    }
  }

  // A caixa de um trecho de texto tem a altura da FONTE, não a da linha. Com `line-height` menor que a fonte (títulos: 1.08)
  // ela passa do bloco do texto em cima e embaixo sem que nada transborde. Sem descontar isso, um título encostado no topo
  // do bloco "nunca cabia" e era encolhido até sumir. Só se desconta sobra pequena: uma linha inteira fora do bloco
  // continua contando como transbordo.
  const blocoDoTexto = (texto) => {
    let bloco = texto.parentElement;
    while (bloco && bloco !== raiz && getComputedStyle(bloco).display === 'inline') bloco = bloco.parentElement;
    return bloco && bloco !== raiz ? bloco.getBoundingClientRect() : null;
  };
  const aparar = (retangulo, bloco) => {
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
  const dentro = (retangulo, absoluto = false) => {
    const limite = absoluto ? preenchimento : conteudo;
    if (!retangulo.width || !retangulo.height) return true;
    const cabeNaLargura =
      retangulo.left >= limite.esquerda - TOLERANCIA && retangulo.right <= limite.direita + TOLERANCIA;
    if (!cabeNaLargura || !vertical) return cabeNaLargura;
    return retangulo.top >= limite.topo - TOLERANCIA && retangulo.bottom <= limite.base + TOLERANCIA;
  };
  const palavrasDentro = (texto, absoluto) => {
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
  const textoCabe = (texto) => {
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

  const linhasCabemEm = (elemento) => {
    for (const recortador of recortadores) {
      if (!elemento.contains(recortador)) continue;
      if (recortador.clientWidth && recortador.scrollWidth > recortador.clientWidth + 1) return false;
    }
    return true;
  };

  return {
    filhos,
    linhasCabem: linhasCabemEm,
    cabe() {
      if (raiz.scrollWidth > raiz.clientWidth + 1) return false;
      if (vertical && raiz.scrollHeight > raiz.clientHeight + 1) return false;
      if (filhos.some((filho) => !dentro(filho.getBoundingClientRect(), posicionado(filho)))) return false;
      if (!linhasCabemEm(raiz)) return false;
      return textos.every(textoCabe);
    },
  };
}

function coletarTextos(raiz) {
  const textos = [];
  const percurso = document.createTreeWalker(raiz, NodeFilter.SHOW_TEXT);
  for (let no = percurso.nextNode(); no; no = percurso.nextNode()) {
    if (no.textContent?.trim() && !no.parentElement?.closest(`${IGNORADOS},${FLUTUANTES}`)) textos.push(no);
  }
  return textos;
}

/** Redução entre uma tentativa e a seguinte na descida do fator. */
const PASSO_ENCAIXE = 0.93;
/** O fator não desce abaixo disto na descida em passos (o conteúdo some antes). */
const FATOR_MINIMO_DA_DESCIDA = 0.02;
/** Piso do refinamento, usado quando nem o último passo da descida coube. */
const FATOR_MINIMO = 0.001;
const ITERACOES_DO_REFINAMENTO = 7;

/**
 * Maior fator (0–`teto`) em que o conteúdo cabe. `cabe` aplica o fator e diz se coube.
 *
 * "Cabe" NÃO é monotônico no fator: texto quebrado em coluna estreita pode caber a 0,75 e não a 0,6 (outra quebra de
 * linha). A bisecção pura caía em mínimos locais diferentes a cada escala e o tamanho efetivo pulava (42 → 67 → 77 px)
 * enquanto o slider arrastava. Aqui se desce em passos fixos até o primeiro fator que cabe e só então se refina entre ele e o
 * passo anterior: o resultado é o maior fator viável, estável.
 *
 * Com `teto` abaixo de 1 o próprio teto é tentado primeiro. O chamador reaplica o fator devolvido.
 */
export function buscarMaiorFator(cabe, teto) {
  if (teto < 1 && cabe(teto)) return teto;

  let acima = teto,
    abaixo = FATOR_MINIMO;
  for (let fator = teto * PASSO_ENCAIXE; fator > FATOR_MINIMO_DA_DESCIDA; fator *= PASSO_ENCAIXE) {
    if (cabe(fator)) {
      abaixo = fator;
      break;
    }
    acima = fator;
  }
  for (let i = 0; i < ITERACOES_DO_REFINAMENTO; i++) {
    const meio = (abaixo + acima) / 2;
    if (cabe(meio)) abaixo = meio;
    else acima = meio;
  }
  return abaixo;
}

/**
 * Encaixa o bloco `raiz`: escolhe o `zoom` dos filhos diretos para o conteúdo caber (docs/ENCAIXE-DE-CONTEUDO.md).
 *
 * Duas etapas. Primeiro, o filho com texto de uma linha só cortado (o título da moldura da caixa) ganha um teto próprio:
 * encolhe só o que precisa para a linha caber. Depois, um fator comum para todos, respeitando esses tetos. Assim o
 * título longo não arrasta o texto da caixa: o texto só encolhe se faltar espaço para ele.
 *
 * `originais`: `zoom` de cada filho antes do encaixe (número; ausente = 1). `medidor`: o de `medirTransbordo`, se quem
 * chama já o tem. Devolve o fator comum.
 */
export function encaixarBloco(raiz, { vertical = true, teto = 1, originais = new Map(), medidor } = {}) {
  const medida = medidor ?? medirTransbordo(raiz, { vertical });
  const { filhos } = medida;
  const base = filhos.map((filho) => originais.get(filho) ?? 1);
  const tetos = filhos.map(() => teto);
  const aplicar = (fator) => {
    filhos.forEach((filho, i) => {
      filho.style.zoom = String(Math.min(fator, tetos[i]) * base[i]);
    });
  };
  aplicar(teto);
  filhos.forEach((filho, i) => {
    if (medida.linhasCabem(filho)) return;
    tetos[i] = buscarMaiorFator((fator) => {
      filho.style.zoom = String(fator * base[i]);
      return medida.linhasCabem(filho);
    }, teto);
    filho.style.zoom = String(tetos[i] * base[i]);
  });
  if (medida.cabe()) return teto;
  const fator = buscarMaiorFator((tentativa) => {
    aplicar(tentativa);
    return medida.cabe();
  }, teto);
  aplicar(fator);
  return fator;
}
