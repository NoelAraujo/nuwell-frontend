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
  encaixarFormulas(raiz);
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

  const estilos = new Map();
  const estiloDe = (elemento) => {
    let s = estilos.get(elemento);
    if (!s) {
      s = getComputedStyle(elemento);
      estilos.set(elemento, s);
    }
    return s;
  };
  const cachePosicionado = new Map();
  const posicionado = (elemento) => {
    if (!elemento || elemento === raiz) return false;
    const salvo = cachePosicionado.get(elemento);
    if (salvo !== undefined) return salvo;
    const resultado = estiloDe(elemento).position === 'absolute' || posicionado(elemento.parentElement);
    cachePosicionado.set(elemento, resultado);
    return resultado;
  };
  const cacheBloco = new Map();
  const encontrarBloco = (elemento) => {
    if (!elemento || elemento === raiz) return null;
    if (cacheBloco.has(elemento)) return cacheBloco.get(elemento);
    const resultado = estiloDe(elemento).display === 'inline' ? encontrarBloco(elemento.parentElement) : elemento;
    cacheBloco.set(elemento, resultado);
    return resultado;
  };

  const filhos = [...raiz.children].filter(
    (elemento) => elemento instanceof HTMLElement && !elemento.hidden && !elemento.matches(FLUTUANTES),
  );
  const filhosInfo = filhos.map((el) => ({ el, absoluto: posicionado(el) }));
  const { textos, formulas } = coletarConteudoMedivel(raiz);
  // Texto numa linha só dentro de quem esconde o excesso (o título da moldura da caixa: `nowrap` + `overflow: hidden`)
  // fica dentro do bloco mas cortado pela caixa dele: sem olhar para ela, o título era encolhido só até a borda do
  // bloco e perdia o fim ("Evitar sobreaj").
  const recortadores = new Set();
  const visitadosRecorte = new Set();
  for (const texto of textos) {
    for (let atual = texto.parentElement; atual && atual !== raiz; atual = atual.parentElement) {
      if (visitadosRecorte.has(atual)) break;
      visitadosRecorte.add(atual);
      const visual = estiloDe(atual);
      const esconde = visual.overflowX === 'hidden' || visual.overflowX === 'clip';
      if (esconde && (visual.whiteSpace.startsWith('nowrap') || visual.textOverflow === 'ellipsis'))
        recortadores.add(atual);
    }
  }

  // Pré-calcula o ancestral de bloco e se está em `position: absolute` uma única vez:
  // essas relações estruturais não mudam durante a busca do fator de zoom.
  const textosInfo = textos.map((no) => ({
    no,
    blocoEl: encontrarBloco(no.parentElement),
    absoluto: posicionado(no.parentElement),
  }));
  const formulasInfo = formulas.map((el) => ({
    el,
    blocoEl: encontrarBloco(el.parentElement),
    absoluto: posicionado(el),
  }));
  const intervalo = document.createRange();

  // A caixa de um trecho de texto tem a altura da FONTE, não a da linha. Com `line-height` menor que a fonte (títulos: 1.08)
  // ela passa do bloco do texto em cima e embaixo sem que nada transborde. Sem descontar isso, um título encostado no topo
  // do bloco "nunca cabia" e era encolhido até sumir. Só se desconta sobra pequena: uma linha inteira fora do bloco
  // continua contando como transbordo.
  let rectsDeBloco = null;
  const rectDoBloco = (blocoEl) => {
    if (!blocoEl) return null;
    let r = rectsDeBloco.get(blocoEl);
    if (r === undefined) {
      r = blocoEl.getBoundingClientRect();
      rectsDeBloco.set(blocoEl, r);
    }
    return r;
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
  const palavrasDentro = (texto, bloco, absoluto) => {
    const palavra = /\S+/g;
    for (let achado = palavra.exec(texto.data); achado; achado = palavra.exec(texto.data)) {
      intervalo.setStart(texto, achado.index);
      intervalo.setEnd(texto, achado.index + achado[0].length);
      const caixas = intervalo.getClientRects();
      for (let i = 0; i < caixas.length; i++) {
        if (!dentro(aparar(caixas[i], bloco), absoluto)) return false;
      }
    }
    return true;
  };
  const textoCabe = ({ no, blocoEl, absoluto }) => {
    intervalo.selectNodeContents(no);
    const bloco = rectDoBloco(blocoEl);
    const caixas = intervalo.getClientRects();
    let temFora = false;
    for (let i = 0; i < caixas.length; i++) {
      if (!dentro(aparar(caixas[i], bloco), absoluto)) {
        temFora = true;
        break;
      }
    }
    // Com `white-space: pre-wrap` o espaço no fim da linha "pendura" para fora da caixa (invisível). Quando a linha enche
    // a largura, esse espaço passava da borda e "cabe" virava liga-desliga conforme a quebra de cada escala: o título
    // alternava entre dois tamanhos durante o zoom. Só conta o que passa quando se medem as palavras sem os espaços.
    return !temFora || palavrasDentro(no, bloco, absoluto);
  };
  const formulaCabe = ({ el, blocoEl, absoluto }) => {
    const bloco = rectDoBloco(blocoEl);
    return dentro(aparar(el.getBoundingClientRect(), bloco), absoluto);
  };

  // A legenda da equação é `position: absolute` no rodapé do bloco: dentro dele, mas por cima da fórmula quando as duas
  // crescem. Encostar conta como não caber.
  const legendas = filhosInfo
    .filter(({ el, absoluto }) => absoluto && el.matches('.d-equation > p'))
    .map(({ el }) => el);
  const legendaCobreFormula = () =>
    legendas.some((legenda) => {
      const area = legenda.getBoundingClientRect();
      if (!area.width || !area.height) return false;
      const sobrepoe = (r) => {
        const altura = Math.min(r.bottom, area.bottom) - Math.max(r.top, area.top);
        const largura = Math.min(r.right, area.right) - Math.max(r.left, area.left);
        return largura > 0 && altura > r.height * SOBRA_TOLERADA_DO_TEXTO;
      };
      for (let i = 0; i < formulasInfo.length; i++) {
        const f = formulasInfo[i];
        if (f.absoluto || legenda.contains(f.el)) continue;
        if (sobrepoe(f.el.getBoundingClientRect())) return true;
      }
      for (let i = 0; i < textosInfo.length; i++) {
        const t = textosInfo[i];
        if (t.absoluto || legenda.contains(t.no)) continue;
        intervalo.selectNodeContents(t.no);
        const caixas = intervalo.getClientRects();
        for (let j = 0; j < caixas.length; j++) {
          if (sobrepoe(caixas[j])) return true;
        }
      }
      return false;
    });

  const linhasCabemEm = (elemento) => {
    for (const recortador of recortadores) {
      if (!elemento.contains(recortador)) continue;
      if (recortador.clientWidth && recortador.scrollWidth > recortador.clientWidth + 1) return false;
    }
    return true;
  };

  return {
    filhos,
    linear: textosInfo.length === 0,
    linhasCabem: linhasCabemEm,
    cabe() {
      if (raiz.scrollWidth > raiz.clientWidth + 1) return false;
      if (vertical && raiz.scrollHeight > raiz.clientHeight + 1) return false;
      for (let i = 0; i < filhosInfo.length; i++) {
        const { el, absoluto } = filhosInfo[i];
        if (!dentro(el.getBoundingClientRect(), absoluto)) return false;
      }
      if (!linhasCabemEm(raiz)) return false;
      if (vertical && legendas.length > 0 && legendaCobreFormula()) return false;
      rectsDeBloco = new Map();
      for (let i = 0; i < formulasInfo.length; i++) {
        if (!formulaCabe(formulasInfo[i])) return false;
      }
      for (let i = 0; i < textosInfo.length; i++) {
        if (!textoCabe(textosInfo[i])) return false;
      }
      return true;
    },
  };
}

/**
 * Fórmula mais larga que a caixa encolhe sozinha. Sem isto ela entrava no fator comum do bloco, e o título e o texto
 * da caixa encolhiam junto: duas caixas vizinhas saíam com letras de tamanhos diferentes.
 */
function encaixarFormulas(raiz) {
  for (const formula of raiz.querySelectorAll('.box-equation')) {
    formula.style.zoom = '';
    const cabe = () => formula.scrollWidth <= formula.clientWidth;
    if (!formula.clientWidth || cabe()) continue;
    formula.style.zoom = String(
      buscarMaiorFator((fator) => {
        formula.style.zoom = String(fator);
        return cabe();
      }, 1),
    );
  }
}

/**
 * Coleta nós de texto visíveis e fórmulas `.latex-math` como unidades coesas:
 * uma fórmula MathLive tem dezenas/centenas de text nodes internos cuja medição
 * individual custava centenas de ms durante a busca do fator.
 */
function coletarConteudoMedivel(raiz) {
  const textos = [];
  const formulas = [];
  const formulasRaiz = raiz.querySelectorAll('.latex-math');
  for (let i = 0; i < formulasRaiz.length; i++) {
    const f = formulasRaiz[i];
    if (f.closest(`${IGNORADOS},${FLUTUANTES}`)) continue;
    const visivel = f.querySelector(':scope > span[aria-hidden="true"]') ?? f;
    if (visivel instanceof HTMLElement) formulas.push(visivel);
  }
  const percurso = document.createTreeWalker(raiz, NodeFilter.SHOW_TEXT);
  for (let no = percurso.nextNode(); no; no = percurso.nextNode()) {
    if (!no.textContent?.trim()) continue;
    const pai = no.parentElement;
    if (!pai || pai.closest(`${IGNORADOS},${FLUTUANTES},.latex-math`)) continue;
    textos.push(no);
  }
  return { textos, formulas };
}

/** Redução entre uma tentativa e a seguinte na descida do fator. */
const PASSO_ENCAIXE = 0.93;
/** O fator não desce abaixo disto na descida em passos (o conteúdo some antes). */
const FATOR_MINIMO_DA_DESCIDA = 0.02;
/** Piso do refinamento, usado quando nem o último passo da descida coube. */
const FATOR_MINIMO = 0.001;
/** 4 iterações sobre a faixa de 7% dão ~0,44% de precisão (< 0,1 px) cortando 3 reflows por bloco. */
const ITERACOES_DO_REFINAMENTO = 4;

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
 * Caixa com moldura: o título pode ter teto de zoom próprio (abaixo), diferente do corpo. A subida do corpo até o meio
 * do título é medida em `em` do corpo, então precisa da razão entre os dois para o filete continuar no meio do título.
 */
export function alinharMoldura(raiz) {
  if (raiz.dataset.boxVisual !== 'moldura') return;
  const titulo = raiz.querySelector(':scope > h2');
  const corpo = raiz.querySelector(':scope > .caixa-corpo');
  if (!titulo || !corpo) return;
  const razao = (Number(titulo.style.zoom) || 1) / (Number(corpo.style.zoom) || 1);
  if (razao === 1) corpo.style.removeProperty('--caixa-razao-titulo');
  else corpo.style.setProperty('--caixa-razao-titulo', String(razao));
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
    alinharMoldura(raiz);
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
  alinharMoldura(raiz);
  if (medida.cabe()) return teto;
  const testar = (tentativa) => {
    aplicar(tentativa);
    return medida.cabe();
  };
  let fator;
  // Blocos sem texto corrido que quebra linha (ex.: equações puras) escalam
  // monotonicamente com `zoom`: estimar pela razão de transbordo corta ~10+ reflows.
  if (medida.linear && raiz.clientWidth > 0 && raiz.clientHeight > 0) {
    const rw = raiz.scrollWidth > raiz.clientWidth ? raiz.clientWidth / raiz.scrollWidth : 1;
    const rh = vertical && raiz.scrollHeight > raiz.clientHeight ? raiz.clientHeight / raiz.scrollHeight : 1;
    const razao = Math.min(rw, rh);
    if (razao > FATOR_MINIMO && razao < 0.96) {
      let acima = Math.min(teto, razao * 1.15);
      let abaixo = FATOR_MINIMO;
      const chute = Math.min(acima, Math.max(FATOR_MINIMO, razao * 0.98));
      if (testar(chute)) {
        abaixo = chute;
        // Garante que `acima` de fato não cabe (ou é o próprio teto).
        if (acima < teto && testar(acima)) {
          abaixo = acima;
          acima = teto;
        }
        for (let i = 0; i < ITERACOES_DO_REFINAMENTO; i++) {
          const meio = (abaixo + acima) / 2;
          if (testar(meio)) abaixo = meio;
          else acima = meio;
        }
        fator = abaixo;
      } else {
        fator = buscarMaiorFator(testar, chute);
      }
    }
  }
  if (fator === undefined) fator = buscarMaiorFator(testar, teto);
  aplicar(fator);
  return fator;
}

// Figura: a legenda divide o bloco com a imagem. O editor usa `ajustarLegenda` e `SlideImage`; o player do HTML
// chama as mesmas funções quando o zoom muda.

/** Fração da área da imagem que a legenda pode ocupar: sobreposta, num canto ou abaixo da imagem. */
const TETO_LEGENDA_SOBREPOSTA = 0.22;
const TETO_LEGENDA_CANTO = 0.4;
const TETO_LEGENDA_ABAIXO = 0.35;

/** Tira o corte de linhas aplicado por `encaixarLegenda`. */
export function limparLegenda(legenda) {
  legenda.style.removeProperty('max-height');
  legenda.style.removeProperty('--legenda-linhas');
  delete legenda.dataset.legendaCortada;
}

/**
 * A legenda começa no papel secundário do slide e só diminui se não couber; se nem no piso couber, corta linhas.
 * Medidas em pixels de layout, independentes da escala visual do palco. Devolve a área da imagem medida (ou null).
 */
export function encaixarLegenda(legenda) {
  limparLegenda(legenda);
  const figura = legenda.parentElement;
  if (legenda.hidden || !figura) return null;
  const midia = figura.querySelector(':scope > .figure-media');
  const slide = legenda.closest('.deck-slide');
  if (!midia || !slide || !slide.offsetWidth) return null;
  const estilo = getComputedStyle(legenda);
  const abaixo = estilo.position !== 'absolute';
  const canto = figura.dataset.posicaoLegenda && figura.dataset.posicaoLegenda !== 'faixa';
  const teto = abaixo ? TETO_LEGENDA_ABAIXO : canto ? TETO_LEGENDA_CANTO : TETO_LEGENDA_SOBREPOSTA;
  // Nunca mais alta que o bloco: enquanto a imagem carrega, a área dela chega a
  // medir várias vezes a altura da figura por um quadro.
  const altura = () => Math.min(midia.offsetHeight, figura.clientHeight);
  const desejada = parseFloat(estilo.getPropertyValue('--deck-font-secundario'));
  if (!Number.isFinite(desejada) || desejada <= 0) return midia;
  // O piso não cresce com o zoom: com letra de conteúdo enorme, a legenda ainda pode
  // voltar ao tamanho de leitura de um slide normal antes de cortar linhas.
  const minima = Math.min(desejada * 0.35, slide.offsetWidth * 0.014);
  const aplicar = (letra) => legenda.style.setProperty('font-size', `${letra.toFixed(2)}px`);
  // Área da imagem sem altura só é "ainda não medida" com a imagem carregando ou a
  // figura sem altura. Com a figura de altura fixa, a legenda grande demais esmaga
  // a imagem até zero: isso é transbordo, e a legenda precisa encolher.
  const imagem = midia.querySelector('img');
  const semMedida = () => !figura.clientHeight || (!!imagem && !imagem.complete);
  // Abaixo da imagem a legenda divide a altura com ela: a imagem cresce quando a
  // letra encolhe, por isso a medida é refeita a cada tentativa.
  const cabe = () => {
    const referencia = altura();
    if (!referencia && semMedida()) return true;
    return legenda.offsetHeight <= referencia * teto + 0.5 && legenda.scrollWidth <= legenda.clientWidth + 1;
  };
  aplicar(desejada);
  if (cabe()) return midia;
  aplicar(minima);
  if (!cabe()) {
    // Quantas linhas do texto cabem no teto, descontado o resto da legenda (fonte, rótulo, margens).
    const limite = altura() * teto;
    const corpo = legenda.querySelector('.figure-caption-text');
    const linha = parseFloat(getComputedStyle(legenda).lineHeight) || minima * 1.4;
    const resto = legenda.offsetHeight - (corpo ? corpo.offsetHeight : 0);
    legenda.style.setProperty('--legenda-linhas', String(Math.max(1, Math.floor((limite - resto) / linha))));
    legenda.style.setProperty('max-height', `${Math.floor(limite)}px`);
    legenda.dataset.legendaCortada = '';
    return midia;
  }
  let menor = minima;
  let maior = desejada;
  for (let i = 0; i < 10; i++) {
    const meio = (menor + maior) / 2;
    aplicar(meio);
    if (cabe()) menor = meio;
    else maior = meio;
  }
  aplicar(menor);
  return midia;
}

/** Com a legenda abaixo da imagem, a área da imagem é o quadro, não a figura inteira. */
export function caixaDaImagem(imagem) {
  const figura = imagem.closest('.d-photo');
  const legendaAbaixo = figura && (figura.dataset.legenda === 'academica' || figura.dataset.legenda === 'simples');
  return (legendaAbaixo ? imagem.parentElement : figura) || imagem.parentElement;
}

/**
 * Imagem inteira dentro do quadro (`data-ajuste-quadro`, altura fixa): a base é a imagem encaixada no quadro e o
 * zoom só a diminui (abaixo de 100%); acima disso o quadro limita. Devolve o tamanho aplicado (ou null).
 */
export function encaixarImagemNoQuadro(imagem, zoom) {
  if (!imagem.complete || !imagem.naturalWidth) return null;
  const caixa = caixaDaImagem(imagem);
  const largura = (caixa && caixa.clientWidth) || 0;
  const altura = (caixa && caixa.clientHeight) || 0;
  if (!(largura > 0) || !(altura > 0)) return null;
  const contem = getComputedStyle(imagem).objectFit === 'contain';
  const fator = contem ? Math.min(largura / imagem.naturalWidth, altura / imagem.naturalHeight) : 0;
  const base = contem
    ? { width: imagem.naturalWidth * fator, height: imagem.naturalHeight * fator }
    : { width: largura, height: altura };
  let w = Math.min(largura, Math.max(1, Math.round(base.width * Math.max(0.5, zoom))));
  let h = Math.max(1, Math.round((w * base.height) / base.width));
  if (h > altura) {
    h = Math.max(1, altura);
    w = Math.max(1, Math.round((h * base.width) / base.height));
  }
  imagem.style.width = `${w}px`;
  imagem.style.height = `${h}px`;
  imagem.style.maxWidth = '100%';
  imagem.style.maxHeight = 'none';
  return { width: w, height: h };
}
