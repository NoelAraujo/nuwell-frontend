/**
 * Animação "Revelar abrindo espaço": só os blocos que já apareceram ocupam o slide.
 * O primeiro fica com tudo; cada um que chega entra pela borda e os outros encolhem,
 * até o layout que o professor montou.
 *
 * Com blocos marcados (`data-abre-espaco`), só eles participam e repartem a área que
 * ocupam juntos; o resto do slide fica onde está.
 *
 * A grade não muda: cada bloco ganha largura, altura e deslocamento em relação à
 * própria área, medidos a partir do layout final. Vale também para os blocos de
 * posição livre ("Meu Rascunho"); os fixados ficam onde estão.
 */
type Retangulo = { x: number; y: number; w: number; h: number };
type Tamanho = Pick<Retangulo, 'w' | 'h'>;
type No = { eixo: 'x' | 'y'; filhos: No[] } | { ids: number[] };

const FOLGA = 2; // px: arredondamento da grade

const uniao = (rs: Retangulo[]): Retangulo => {
  const x = Math.min(...rs.map((r) => r.x));
  const y = Math.min(...rs.map((r) => r.y));
  return { x, y, w: Math.max(...rs.map((r) => r.x + r.w)) - x, h: Math.max(...rs.map((r) => r.y + r.h)) - y };
};

/** Divide o layout final por cortes que atravessam tudo: primeiro em linhas, depois em colunas. */
function dividir(ids: number[], finais: Retangulo[]): No {
  for (const eixo of ['y', 'x'] as const) {
    const tam = eixo === 'x' ? 'w' : 'h';
    const grupos: number[][] = [];
    let fim = -Infinity;
    for (const id of [...ids].sort((a, b) => finais[a]![eixo] - finais[b]![eixo])) {
      const r = finais[id]!;
      if (r[eixo] >= fim - FOLGA) grupos.push([id]);
      else grupos.at(-1)!.push(id);
      fim = Math.max(fim, r[eixo] + r[tam]);
    }
    if (grupos.length > 1) return { eixo, filhos: grupos.map((g) => dividir(g, finais)) };
  }
  if (ids.length === 1) return { ids };
  // Blocos livres sobrepostos não têm corte limpo: separa pela ordem dos centros,
  // no eixo em que eles mais se espalham.
  const centro = (id: number, eixo: 'x' | 'y') => finais[id]![eixo] + finais[id]![eixo === 'x' ? 'w' : 'h'] / 2;
  const espalha = (eixo: 'x' | 'y') =>
    Math.max(...ids.map((id) => centro(id, eixo))) - Math.min(...ids.map((id) => centro(id, eixo)));
  const eixo = espalha('x') >= espalha('y') ? 'x' : 'y';
  return { eixo, filhos: [...ids].sort((a, b) => centro(a, eixo) - centro(b, eixo)).map((id) => ({ ids: [id] })) };
}

const folhas = (no: No): number[] => ('ids' in no ? no.ids : no.filhos.flatMap(folhas));

/** Um ramo sem bloco visível não ocupa espaço; os irmãos repartem o que sobra. */
function dispor(no: No, visivel: boolean[], area: Retangulo, finais: Retangulo[], saida: Retangulo[]) {
  if ('ids' in no) {
    saida[no.ids[0]!] = area;
    return;
  }
  const tam = no.eixo === 'x' ? 'w' : 'h';
  const caixas = no.filhos.map((f) => uniao(folhas(f).map((id) => finais[id]!)));
  const vao = Math.max(0, caixas[1]![no.eixo] - (caixas[0]![no.eixo] + caixas[0]![tam]));
  const vivos = no.filhos.map((_, i) => i).filter((i) => folhas(no.filhos[i]!).some((id) => visivel[id]));
  const total = vivos.reduce((soma, i) => soma + caixas[i]![tam], 0);
  const livre = area[tam] - vao * (vivos.length - 1);
  let pos = area[no.eixo];
  for (const i of vivos) {
    const parte = (caixas[i]![tam] / total) * livre;
    dispor(no.filhos[i]!, visivel, { ...area, [no.eixo]: pos, [tam]: parte }, finais, saida);
    pos += parte + vao;
  }
}

/** A fatia sem espessura, na borda em que o espaço vai abrir: de onde o bloco nasce e para onde volta. */
function origem(arvore: No, id: number, visivel: boolean[], alvo: Retangulo): Retangulo {
  let no = arvore;
  let eixo: 'x' | 'y' = 'x';
  while ('filhos' in no) {
    const filho: No = no.filhos.find((f) => folhas(f).includes(id))!;
    eixo = no.eixo;
    if (!folhas(filho).some((o) => o !== id && visivel[o])) break;
    no = filho;
  }
  return eixo === 'x' ? { ...alvo, x: alvo.x + alvo.w, w: 0 } : { ...alvo, y: alvo.y + alvo.h, h: 0 };
}

const PROPRIEDADES = [
  'visibility',
  'width',
  'height',
  'translate',
  'justify-self',
  'align-self',
  'min-width',
  'min-height',
  'max-width',
  'max-height',
  'margin-right',
  'margin-bottom',
  'transition',
];

function apareceu(bloco: HTMLElement): boolean {
  if (bloco.dataset.fragmentState) return bloco.dataset.fragmentState !== 'future';
  const partes = bloco.querySelectorAll<HTMLElement>('[data-fragment-state]');
  return !partes.length || [...partes].some((p) => p.dataset.fragmentState !== 'future');
}

export function abrirEspaco(grade: HTMLElement, opcoes: { ativo: boolean; duracao: number }) {
  let { ativo, duracao } = opcoes;
  let antes = new Set<HTMLElement>();
  let quadro = 0;
  let timerFim = 0;
  let animarPendente = false;
  let fimDaAnimacao = 0;
  let mexidos = new Set<HTMLElement>();
  // O editor escreve posição e tamanho no `style` dos blocos livres: desfazer é devolver
  // o valor de antes, não apagar.
  const originais = new WeakMap<HTMLElement, string[]>();
  const deixados = new WeakMap<HTMLElement, string[]>();
  const lerEstilo = (bloco: HTMLElement) => PROPRIEDADES.map((p) => bloco.style.getPropertyValue(p));
  // Um valor diferente do que deixamos foi escrito pelo editor (o professor mudou o layout):
  // ele passa a ser o original.
  const atualizarOriginais = (bloco: HTMLElement) => {
    const antigos = originais.get(bloco);
    const nossos = deixados.get(bloco);
    originais.set(
      bloco,
      lerEstilo(bloco).map((valor, i) => (antigos && valor === nossos?.[i] ? antigos[i]! : valor)),
    );
  };
  const devolver = (bloco: HTMLElement, p: string) => {
    const valor = originais.get(bloco)?.[PROPRIEDADES.indexOf(p)];
    if (valor) bloco.style.setProperty(p, valor);
    else bloco.style.removeProperty(p);
  };

  const limpar = () => {
    clearTimeout(timerFim);
    timerFim = 0;
    for (const bloco of mexidos) {
      atualizarOriginais(bloco);
      for (const p of PROPRIEDADES) devolver(bloco, p);
      bloco.removeAttribute('data-abrindo');
      bloco.removeAttribute('data-abrindo-animando');
      deixados.delete(bloco);
      originais.delete(bloco);
    }
    mexidos = new Set();
    antes = new Set();
    animandoGrade(false);
  };

  /** A área unificada entra como um bloco só: os membros se repartem dentro dela. */
  const marcados = () => grade.querySelector(':scope > [data-abre-espaco]') !== null;
  let cacheAbsoluto = new WeakMap<HTMLElement, boolean>();
  const ehAbsolutoForaDaGrade = (b: HTMLElement) => {
    if (b.classList.contains('is-free-pos')) return false;
    const salvo = cacheAbsoluto.get(b);
    if (salvo !== undefined) return salvo;
    const resultado = getComputedStyle(b).position === 'absolute';
    cacheAbsoluto.set(b, resultado);
    return resultado;
  };
  const candidatosDaGrade = () => {
    const so = marcados();
    return [...grade.querySelectorAll<HTMLElement>(':scope > [data-block], :scope > .deck-area-unificada')].filter(
      (b) => (!so || b.hasAttribute('data-abre-espaco')) && !b.hidden && !b.classList.contains('is-fixado'),
    );
  };
  const blocosDaGrade = () => candidatosDaGrade().filter((b) => !ehAbsolutoForaDaGrade(b));

  const transicao = (...propriedades: string[]) => {
    const ms = matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : duracao;
    return propriedades.map((p) => `${p} ${ms}ms cubic-bezier(0.65, 0, 0.25, 1)`).join(', ');
  };
  // Trocar a transição por 'none' cortaria o esmaecimento do bloco que está entrando ou saindo.
  const soAparencia = () => transicao('opacity', 'filter');

  /**
   * Borda e margem interna não encolhem: pedir menos que elas deixava o bloco maior que o pedido, a soma com a margem
   * passava do tamanho final e as linhas da grade se mexiam (o título encolhia até o bloco seguinte entrar).
   */
  const medirMinimo = (bloco: HTMLElement): Tamanho => {
    const e = getComputedStyle(bloco);
    const soma = (...valores: string[]) => valores.reduce((total, v) => total + (parseFloat(v) || 0), 0);
    return {
      w: soma(e.paddingLeft, e.paddingRight, e.borderLeftWidth, e.borderRightWidth),
      h: soma(e.paddingTop, e.paddingBottom, e.borderTopWidth, e.borderBottomWidth),
    };
  };
  let minimos = new Map<HTMLElement, Tamanho>();

  /** Durante a animação ninguém no slide se encaixa de novo; no fim, todos medem o layout assentado. */
  const animandoGrade = (animando: boolean) => {
    if (grade.hasAttribute('data-abrindo-animando') === animando) return;
    grade.toggleAttribute('data-abrindo-animando', animando);
    if (animando) return;
    for (const b of grade.querySelectorAll('[data-block]'))
      b.dispatchEvent(new CustomEvent('contentgeometrychange', { bubbles: true }));
  };

  const por = (bloco: HTMLElement, destino: Retangulo, base: Retangulo, animar: boolean) => {
    const minimo = minimos.get(bloco);
    const alvo = { ...destino, w: Math.max(destino.w, minimo?.w ?? 0), h: Math.max(destino.h, minimo?.h ?? 0) };
    const estilo = bloco.style;
    estilo.transition = animar
      ? transicao('width', 'height', 'margin-right', 'margin-bottom', 'translate', 'opacity', 'filter', 'visibility')
      : soAparencia();
    devolver(bloco, 'visibility');
    estilo.justifySelf = 'start';
    estilo.alignSelf = 'start';
    estilo.minWidth = '0';
    estilo.minHeight = '0';
    estilo.maxWidth = 'none';
    estilo.maxHeight = 'none';
    estilo.width = `${alvo.w}px`;
    estilo.height = `${alvo.h}px`;
    estilo.translate = `${alvo.x - base.x}px ${alvo.y - base.y}px`;
    // Para a grade, o bloco continua do tamanho final: sem isto as colunas se mexem junto.
    estilo.marginRight = `${base.w - alvo.w}px`;
    estilo.marginBottom = `${base.h - alvo.h}px`;
  };

  function aplicar(animar: boolean) {
    // A captura do HTML exportado fotografa o passo 0: medidas fixas ficariam gravadas no arquivo.
    if (!ativo || grade.closest('#html-export-root')) return;
    const blocos = blocosDaGrade();
    if (blocos.length < 2) return;
    const visivel = blocos.map(apareceu);
    // Todos os blocos já visíveis e no layout original: nada a medir nem a mover (evita 3 reflows).
    if (mexidos.size === 0 && visivel.every(Boolean)) {
      antes = new Set(blocos);
      return;
    }
    // Mede o layout final: sem os nossos ajustes, e sem animar a volta.
    const atuais = blocos.map(lerEstilo);
    for (const b of blocos) {
      atualizarOriginais(b);
      // Tira o bloco da regra que desliga transições durante a medição de encaixe do texto.
      b.setAttribute('data-abrindo', '');
      b.style.transition = soAparencia();
      for (const p of PROPRIEDADES) if (p !== 'transition') devolver(b, p);
    }
    const finais = blocos.map((b) => ({ x: b.offsetLeft, y: b.offsetTop, w: b.offsetWidth, h: b.offsetHeight }));
    minimos = new Map(blocos.map((b) => [b, medirMinimo(b)]));
    const repor = (p: string, k: number) => blocos.forEach((b, i) => b.style.setProperty(p, atuais[i]![k]!));
    PROPRIEDADES.forEach((p, k) => p !== 'transition' && repor(p, k));
    // Fixa os valores antes de devolver a transição; senão ela partiria do layout final.
    void grade.offsetWidth;
    repor('transition', PROPRIEDADES.indexOf('transition'));
    blocos.forEach((b) => deixados.set(b, lerEstilo(b)));
    if (finais.some((r) => !r.w || !r.h)) return; // slide ainda fora da tela

    const arvore = dividir(
      finais.map((_, i) => i),
      finais,
    );
    // No caminho, os blocos ocupam o slide inteiro; com todos na tela vale o layout do professor.
    const ocupado = uniao(finais);
    const margens = getComputedStyle(grade);
    const topo = blocos[0]!.offsetParent === grade ? 0 : grade.offsetTop;
    const fundo = topo + grade.clientHeight - parseFloat(margens.paddingBottom);
    const area = marcados() ? ocupado : { ...ocupado, h: Math.max(ocupado.h, fundo - ocupado.y) };
    const alvos: Retangulo[] = [];
    if (visivel.every(Boolean)) alvos.push(...finais);
    else if (visivel.some(Boolean)) dispor(arvore, visivel, area, finais, alvos);
    const chegando = (i: number) => animar && visivel[i] && antes.size > 0 && !antes.has(blocos[i]!);
    blocos.forEach((b, i) => {
      if (chegando(i)) por(b, origem(arvore, i, visivel, alvos[i]!), finais[i]!, false);
    });
    void grade.offsetWidth; // fixa a posição de partida antes de animar
    blocos.forEach((b, i) => {
      mexidos.add(b);
      if (visivel[i]) por(b, alvos[i]!, finais[i]!, animar && antes.size > 0);
      else if (antes.has(b)) {
        // Voltou um passo: encolhe para a borda enquanto os outros crescem.
        const depois = visivel.map((v, k) => v || k === i);
        const lugar: Retangulo[] = [];
        dispor(arvore, depois, area, finais, lugar);
        por(b, origem(arvore, i, depois, lugar[i]!), finais[i]!, animar);
        b.style.visibility = 'hidden';
      } else {
        // Fora da tela: com "Desfocar" ele apareceria por cima de quem ocupa o seu lugar.
        b.style.visibility = 'hidden';
      }
    });
    blocos.forEach((b) => deixados.set(b, lerEstilo(b)));
    if (animar && antes.size > 0) {
      const ms = matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : duracao;
      fimDaAnimacao = performance.now() + ms;
      clearTimeout(timerFim);
      if (ms > 0) {
        for (const b of blocos) b.setAttribute('data-abrindo-animando', '');
        animandoGrade(true);
        timerFim = window.setTimeout(() => {
          timerFim = 0;
          for (const b of blocos) b.removeAttribute('data-abrindo-animando');
          animandoGrade(false);
        }, ms + 30);
      }
    }
    antes = new Set(blocos.filter((_, i) => visivel[i]));
  }

  // Um pedido sem animação no mesmo quadro (redimensionamento) não cancela o passo animado.
  const agendar = (animar: boolean) => {
    animarPendente ||= animar;
    cancelAnimationFrame(quadro);
    quadro = requestAnimationFrame(() => {
      aplicar(animarPendente);
      animarPendente = false;
    });
  };
  const passos = new MutationObserver((mudancas) => {
    if (!ativo) return;
    const mudouEstrutura = mudancas.some((m) => m.type === 'childList');
    if (mudouEstrutura) cacheAbsoluto = new WeakMap();
    const visiveis = candidatosDaGrade().filter(apareceu);
    if (visiveis.length !== antes.size || visiveis.some((b) => !antes.has(b))) agendar(true);
    // Mudança só de conteúdo: medir no meio da animação a cortaria.
    else if (performance.now() >= fimDaAnimacao && mudouEstrutura) agendar(false);
  });
  const tamanho = new ResizeObserver(() => {
    if (!ativo || performance.now() < fimDaAnimacao) return;
    agendar(false);
  });
  let observando = false;
  const conectar = () => {
    if (observando) return;
    observando = true;
    passos.observe(grade, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: ['data-fragment-state'],
    });
    tamanho.observe(grade);
  };
  const desconectar = () => {
    if (!observando) return;
    observando = false;
    passos.disconnect();
    tamanho.disconnect();
  };
  // Só observa o DOM quando a animação "abrir espaço" está ligada (nunca no editor nem nas miniaturas).
  if (ativo) {
    conectar();
    // Já na montagem: a transição entre slides mede os blocos antes do próximo quadro.
    aplicar(false);
  }

  return {
    update(novas: { ativo: boolean; duracao: number }) {
      // O objeto é recriado a cada passo; reaplicar sem mudança cortaria a animação.
      if (novas.ativo === ativo && novas.duracao === duracao) return;
      ({ ativo, duracao } = novas);
      if (!ativo) {
        desconectar();
        limpar();
      } else {
        conectar();
        agendar(false);
      }
    },
    destroy() {
      cancelAnimationFrame(quadro);
      clearTimeout(timerFim);
      desconectar();
    },
  };
}
