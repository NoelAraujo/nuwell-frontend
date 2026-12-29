<script lang="ts">
  import { autossave } from '../projetos/autossave.svelte';
  import { tick, untrack } from 'svelte';
  import { titleText } from '../data/slides';
  import { editor } from '../state/editor.svelte';
  import { construirMapa2D, posicao2D } from '../presentation/navegacao2d';
  import ContentScaleDock from './ContentScaleDock.svelte';
  import LazySlide from './LazySlide.svelte';
  import Icon from './Icon.svelte';
  import SlideContextMenu from './SlideContextMenu.svelte';
  import { t, idioma } from '../state/idioma.svelte';
  import { filmstripCollapsedInitially, filmstripPreferences as prefs } from '../state/filmstripPreferences.svelte';
  import { slideNotes } from '../state/slideNotes.svelte';
  import { contentScale } from '../zoom/contentScale.svelte';
  import type { NivelAlertaEntropia } from '../deck/entropia/index';
  import { criarAvaliadorIncrementalDeNiveis } from '../deck/entropia/niveisDoDeck';
  import { numerarEquacoes } from '../math/equationNumbering';
  import { numerarFiguras } from '../deck/figuras';
  import './mesa-slides.css';
  import type Sortable from 'sortablejs';
  import { carregarSortable } from '../estrutura/sortable';
  import { ehArquivoCodigo } from '../blocos/codigo/codigoExtensoes';
  import { criarBloco } from '../deck/editar';
  import { TIPOS_DE_IMAGEM, slugDoTitulo } from '../deck/projetos';
  import { montarSlideEmBranco } from '../state/operacoesDeSlides';
  import { salvarImagemProjeto } from '../projetos/api';
  import { pastaLocal } from '../projetos/pastaLocal.svelte';
  import type { Slide } from '../types';

  type Filtro = 'all' | 'marked' | 'hidden' | 'notes';

  interface Props {
    onselectslide: (index: number) => void;
    somenteLeitura?: boolean;
    /** Arquivos de código soltos na mesa: abrem a janela de inserção em lote. */
    oncodigodrop?: (arquivos: File[]) => void;
  }
  let { onselectslide, somenteLeitura = false, oncodigodrop }: Props = $props();

  const api = editor;

  /** Altura mínima (px) da mesa ao redimensionar. */
  const RESIZE_MIN_HEIGHT = 280;
  /** Deslocamento (px) do ponteiro a partir do qual o gesto vira arrasto, não clique. */
  const DRAG_THRESHOLD = 4;
  const KEYBOARD_STEP = 16;
  const KEYBOARD_STEP_SHIFT = 48;

  /** Cada filtro da mesa: o slide passa quando o predicado devolve verdadeiro. */
  const FILTROS_DA_MESA: Readonly<Record<Filtro, (slide: Slide) => boolean>> = {
    all: () => true,
    marked: (slide) => Boolean(slide.marked),
    hidden: (slide) => Boolean(slide.hidden),
    notes: (slide) => Boolean(slide.notes?.trim()),
  };

  /** Pílulas do cabeçalho da mesa, na ordem em que aparecem: [pt-BR, en]. */
  const opcoesDeFiltro: ReadonlyArray<{ id: Filtro; rotulo: [string, string] }> = [
    { id: 'all', rotulo: ['Todos', 'All'] },
    { id: 'marked', rotulo: ['Marcados', 'Marked'] },
    { id: 'hidden', rotulo: ['Ocultos', 'Hidden'] },
    { id: 'notes', rotulo: ['Com anotações', 'With notes'] },
  ];

  /** Texto de busca sem acentos e em minúsculas: "secao" acha "Seção". */
  function normalizarBusca(texto: string): string {
    return texto
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLocaleLowerCase();
  }

  let items = $state<HTMLDivElement>();
  let section = $state<HTMLElement>();
  let resizeHandle = $state<HTMLDivElement>();
  let dragging = $state(false);
  let selecting = $state(false);
  let query = $state('');
  let filter = $state<Filtro>('all');
  let selected = $state<number[]>([]);
  let anchorId = $state<number | null>(editor.slide.id);
  let context = $state({ open: false, x: 0, y: 0, index: 0 });
  let jumpValue = $state(String(editor.active + 1));
  let height = $state(prefs.height);
  let viewportHeight = $state(typeof window === 'undefined' ? 720 : window.innerHeight);
  let pointerStart = $state<{ id: number; y: number; height: number; collapsed: boolean; maximized: boolean } | null>(
    null,
  );
  let sortableList = $state.raw<Sortable | null>(null);
  let arquivosArrastando = $state(false);
  let movedPointer = false;
  let suppressHandleClick = false;
  let lastActionRevision = untrack(() => editor.actionRevision);
  let restored = false;
  const english = $derived(idioma.atual !== 'pt-BR');
  const label = (pt: string, en: string) => (english ? en : pt);
  const slides = $derived(editor.slides.map((slide, index) => ({ slide, index })));
  // As miniaturas e o cálculo de entropia de todos os slides acompanham o zoom
  // com debounce para o arrasto do slider manter o palco principal fluido em 60 fps.
  let escalaMesa = $state(untrack(() => contentScale.value));
  $effect(() => {
    const alvo = contentScale.value;
    if (alvo === untrack(() => escalaMesa)) return;
    const timer = setTimeout(() => {
      escalaMesa = alvo;
    }, 140);
    return () => clearTimeout(timer);
  });
  const INTERVALO_ENTROPIA_BG_MS = 320;
  const avaliadorIncremental = criarAvaliadorIncrementalDeNiveis();
  let entropiaPorSlide = $state.raw<Map<number, NivelAlertaEntropia>>(new Map());
  $effect(() => {
    if (!editor.entropyEnabled) {
      entropiaPorSlide = new Map();
      return;
    }
    // Começa a calcular o S-Score em background assim que o deck abre (1 slide a
    // cada ~320 ms, < 1 ms por passo), sem nunca travar a abertura da mesa.
    const lista = editor.slides;
    const lang = idioma.atual;
    const escala = escalaMesa;
    void editor.actionRevision;
    entropiaPorSlide = avaliadorIncremental.preparar(lista, { idioma: lang, escalaConteudo: escala });
    let cancelado = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const proximoPasso = () => {
      if (cancelado) return;
      const res = avaliadorIncremental.avancarUm();
      if (res.mudou) entropiaPorSlide = res.niveis;
      if (!res.terminou) timer = setTimeout(proximoPasso, INTERVALO_ENTROPIA_BG_MS);
    };
    timer = setTimeout(proximoPasso, 400);
    return () => {
      cancelado = true;
      clearTimeout(timer);
    };
  });
  function mesmoMapa(a: ReadonlyMap<string, number> | undefined, b: ReadonlyMap<string, number>): boolean {
    if (!a || a.size !== b.size) return false;
    for (const [k, v] of b) if (a.get(k) !== v) return false;
    return true;
  }
  let numeracaoEquacoes = $state.raw<ReturnType<typeof numerarEquacoes> | undefined>(undefined);
  let numeracaoFiguras = $state.raw<ReturnType<typeof numerarFiguras> | undefined>(undefined);
  $effect(() => {
    if (editor.filmstripCollapsed) return;
    const eq = numerarEquacoes(editor.slides);
    if (!mesmoMapa(untrack(() => numeracaoEquacoes), eq)) numeracaoEquacoes = eq;
    const fig = numerarFiguras(editor.slides);
    if (!mesmoMapa(untrack(() => numeracaoFiguras), fig)) numeracaoFiguras = fig;
  });
  // Após a transição de fechamento (160 ms), coloca `.filmstrip-body` em
  // `content-visibility: hidden` para zerar layout/paint das miniaturas em cache.
  let corpoDormindo = $state(untrack(() => editor.filmstripCollapsed));
  $effect(() => {
    if (!editor.filmstripCollapsed) {
      corpoDormindo = false;
      return;
    }
    const timer = setTimeout(() => {
      corpoDormindo = true;
    }, 200);
    return () => clearTimeout(timer);
  });
  const corpoOculto = $derived(editor.filmstripCollapsed && corpoDormindo);
  const visibleSlides = $derived.by(() => {
    const termo = normalizarBusca(query.trim());
    return slides.filter(({ slide }) => {
      const textoDoSlide = normalizarBusca(`${titleText(slide)} ${slide.notes ?? ''}`);
      return (!termo || textoDoSlide.includes(termo)) && FILTROS_DA_MESA[filter](slide);
    });
  });
  const sections = $derived([
    ...new Set(editor.slides.map((slide) => slide.secao?.trim()).filter((value): value is string => Boolean(value))),
  ]);
  const mapa2d = $derived(construirMapa2D(editor.slides));
  const activeSlide = $derived(editor.slides[context.index]);
  const maxHeight = $derived(Math.max(180, Math.min(640, viewportHeight - 160)));
  const resizeMin = $derived(Math.min(RESIZE_MIN_HEIGHT, maxHeight));
  const effectiveHeight = $derived(prefs.maximized ? maxHeight : Math.max(resizeMin, Math.min(height, maxHeight)));
  // Para onde o duplo clique (ou Enter) leva a mesa: de 50% da altura máxima para cima expande a 100%; abaixo disso recolhe.
  // Recolhida expande; já em 100% não há para onde expandir, então recolhe. A seta da aba mostra esse destino.
  const proximaAcao = $derived<'expandir' | 'recolher'>(
    editor.filmstripCollapsed
      ? 'expandir'
      : prefs.maximized || effectiveHeight >= maxHeight - 1
        ? 'recolher'
        : effectiveHeight >= maxHeight / 2
          ? 'expandir'
          : 'recolher',
  );
  /** Reordenar por arrasto fica desligado na leitura, na busca e fora do filtro "Todos". */
  const reordenacaoDesabilitada = $derived(Boolean(somenteLeitura || query || filter !== 'all'));
  function persist() {
    prefs.height = height;
    prefs.gravar(editor.filmstripCollapsed);
  }

  /** O arrasto traz arquivos do sistema (não é o arrasto interno de miniaturas). */
  function arrastaArquivos(evento: DragEvent): boolean {
    return Boolean(evento.dataTransfer?.types.includes('Files'));
  }

  function aceitarArrasto(evento: DragEvent): void {
    if (somenteLeitura || !arrastaArquivos(evento)) return;
    evento.preventDefault();
    if (evento.dataTransfer) evento.dataTransfer.dropEffect = 'copy';
    arquivosArrastando = true;
  }

  function sairDoArrasto(evento: DragEvent): void {
    if (!arquivosArrastando) return;
    const destino = evento.relatedTarget;
    if (destino instanceof Node && section?.contains(destino)) return;
    arquivosArrastando = false;
  }

  /** Posição (índice zero-based) onde os slides soltos entram: depois da miniatura sob o ponteiro. */
  function indiceDeSoltura(evento: DragEvent): number {
    const alvo = evento.target instanceof Element ? evento.target.closest<HTMLElement>('.filmstrip-slide') : null;
    const indice = Number(alvo?.dataset.index);
    return Number.isInteger(indice) && editor.slides[indice]
      ? indice + 1
      : Math.min(editor.active + 1, editor.slides.length);
  }

  function extensaoDeImagem(arquivo: File): string | null {
    const porTipo = Object.entries(TIPOS_DE_IMAGEM).find(([, tipo]) => tipo === arquivo.type)?.[0];
    if (porTipo) return porTipo;
    const extensao = /\.([a-z0-9]+)$/i.exec(arquivo.name)?.[1]?.toLowerCase();
    return extensao && TIPOS_DE_IMAGEM[extensao] ? extensao : null;
  }

  /** Slide novo com uma figura já salva, na composição de um slide de referência. */
  function slideComFigura(imagem: string, alt: string, base: Slide): Slide {
    const vazio = montarSlideEmBranco(0, base);
    const slide = criarBloco(vazio, 'figura', null, { imagem }).slide;
    const bloco = slide.blocks[0];
    if (bloco?.type === 'figura') bloco.data.alt = alt;
    return slide;
  }

  function nomeBaseArquivo(caminho: string): string {
    const limpo = caminho.trim().split(/[?#]/, 1)[0] ?? '';
    const partes = limpo.replace(/\\/g, '/').split('/');
    return (partes[partes.length - 1] ?? '').trim().toLowerCase();
  }

  function lerArquivoComoDataUrl(arquivo: File): Promise<string> {
    return new Promise((resolve, reject) => {
      const leitor = new FileReader();
      leitor.onload = () => resolve(typeof leitor.result === 'string' ? leitor.result : '');
      leitor.onerror = () => reject(leitor.error ?? new Error('Não foi possível ler a imagem.'));
      leitor.readAsDataURL(arquivo);
    });
  }

  /** Os arquivos de apresentação viram slides na posição da soltura. */
  async function criarSlidesDosArquivos(
    arquivos: readonly File[],
    indice: number,
    reveals: ReadonlyMap<File, string>,
  ): Promise<void> {
    const projeto = autossave.nome || slugDoTitulo(editor.title);
    let cursor = indice;
    let criados = 0;
    let recusados = 0;

    const markdowns: File[] = [];
    const fontesTex: File[] = [];
    const apresentacoes: File[] = [];
    const demais: File[] = [];
    const imagensPorNome: Record<string, File> = Object.create(null);
    for (const arquivo of arquivos) {
      if (/\.(md|markdown)$/i.test(arquivo.name)) {
        markdowns.push(arquivo);
      } else if (/\.tex$/i.test(arquivo.name)) {
        fontesTex.push(arquivo);
      } else if (/\.(pptx|ipynb)$/i.test(arquivo.name) || reveals.has(arquivo)) {
        apresentacoes.push(arquivo);
      } else {
        demais.push(arquivo);
        if (extensaoDeImagem(arquivo)) {
          imagensPorNome[nomeBaseArquivo(arquivo.name)] = arquivo;
        }
      }
    }

    const imagensConsumidas: File[] = [];
    const urlsResolvidas: Array<{ arquivo: File; url: string }> = [];

    async function resolverImagemSolta(arquivo: File): Promise<string> {
      const jaResolvida = urlsResolvidas.find((item) => item.arquivo === arquivo);
      if (jaResolvida) return jaResolvida.url;
      const extensao = extensaoDeImagem(arquivo) ?? 'png';
      let url: string;
      if (autossave.nome) {
        const nome = `fig-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}.${extensao}`;
        url = await salvarImagemProjeto(projeto, nome, arquivo);
        await pastaLocal.espelharImagem(projeto, nome, arquivo);
      } else {
        url = await lerArquivoComoDataUrl(arquivo);
      }
      urlsResolvidas.push({ arquivo, url });
      return url;
    }

    async function vincularImagensDoSlide(slides: Slide[]): Promise<void> {
      if (Object.keys(imagensPorNome).length === 0) return;
      for (const slide of slides) {
        for (const bloco of slide.blocks) {
          if (bloco.type === 'figura' && typeof bloco.data.imagem === 'string' && bloco.data.imagem.trim()) {
            const ref = bloco.data.imagem.trim();
            if (/^(?:https?:|data:|blob:|\/)/i.test(ref)) continue;
            const arquivo = imagensPorNome[nomeBaseArquivo(ref)];
            if (!arquivo) continue;
            bloco.data.imagem = await resolverImagemSolta(arquivo);
            if (!imagensConsumidas.includes(arquivo)) imagensConsumidas.push(arquivo);
          }
        }
      }
    }

    async function vincularAssetsExtraidos(
      slides: Slide[],
      assets: Record<string, Uint8Array> | undefined,
    ): Promise<void> {
      if (!assets || !Object.keys(assets).length) return;
      // O mesmo recurso do PPTX pode aparecer em vários slides. O parser
      // entrega a mesma visão dos bytes em cada referência a essa mídia.
      // eslint-disable-next-line svelte/prefer-svelte-reactivity -- Map local efêmero dentro da importação
      const arquivosPorBytes = new Map<Uint8Array, File>();
      const resolverAssetNome = async (nomeBruto: string): Promise<string | null> => {
        const nome = nomeBruto.trim();
        const bytes = Object.hasOwn(assets, nome) ? assets[nome] : undefined;
        if (!bytes) return null;
        let arquivo = arquivosPorBytes.get(bytes);
        if (!arquivo) {
          const ext = /\.([a-z0-9]+)$/i.exec(nome)?.[1]?.toLowerCase() ?? 'png';
          arquivo = new File([new Uint8Array(bytes)], nome, { type: TIPOS_DE_IMAGEM[ext] ?? 'image/png' });
          arquivosPorBytes.set(bytes, arquivo);
        }
        return resolverImagemSolta(arquivo);
      };
      for (const slide of slides) {
        if (slide.fundo?.tipo === 'imagem' && typeof slide.fundo.imagem === 'string') {
          const resolvida = await resolverAssetNome(slide.fundo.imagem);
          if (resolvida) slide.fundo.imagem = resolvida;
        }
        for (const bloco of slide.blocks) {
          if (bloco.type === 'figura' && typeof bloco.data.imagem === 'string') {
            const resolvida = await resolverAssetNome(bloco.data.imagem);
            if (resolvida) bloco.data.imagem = resolvida;
          }
        }
      }
    }

    try {
      for (const arquivo of markdowns) {
        try {
          const { converterMarkdown } = await import('../importacao/markdown');
          const resultado = converterMarkdown(await arquivo.text(), { filename: arquivo.name, idioma: idioma.atual });
          await vincularImagensDoSlide(resultado.deck.slides);
          const ids = editor.insertSlidesAt(cursor, resultado.deck.slides);
          cursor += ids.length;
          criados += ids.length;
        } catch {
          // Conversão recusada: o arquivo não vira slide e o aviso final conta o descarte.
          recusados++;
        }
      }

      if (fontesTex.length) {
        const { converterBeamer } = await import('../importacao/beamer');
        const textos = await Promise.all(
          fontesTex.map(async (arquivo) => [arquivo.name, await arquivo.text()] as const),
        );
        // Soltos juntos, só o documento vira slides; os demais entram pelo \input dele.
        const documentos = textos.filter(([, texto]) => /\\documentclass|\\begin\{frame\}/.test(texto));
        if (!documentos.length) recusados += textos.length;
        for (const [filename, texto] of documentos) {
          const resultado = converterBeamer(texto, { filename, files: Object.fromEntries(textos) });
          if (!resultado.deck.slides.length || resultado.diagnosticos.some((d) => d.nivel === 'erro')) {
            recusados++;
            continue;
          }
          await vincularImagensDoSlide(resultado.deck.slides);
          const ids = editor.insertSlidesAt(cursor, resultado.deck.slides);
          cursor += ids.length;
          criados += ids.length;
        }
      }

      for (const arquivo of apresentacoes) {
        try {
          const html = reveals.get(arquivo);
          const ehJupyter = html === undefined && /\.ipynb$/i.test(arquivo.name);
          const opcoes = { filename: arquivo.name };
          const resultado =
            html !== undefined
              ? (await import('../importacao/revealHtml')).converterRevealHtml(html, opcoes)
              : ehJupyter
                ? (await import('../importacao/jupyter')).converterJupyter(await arquivo.text(), opcoes)
                : (await import('../importacao/pptx')).converterPptx(
                    new Uint8Array(await arquivo.arrayBuffer()),
                    opcoes,
                  );
          if (!resultado.deck.slides.length) {
            recusados++;
            continue;
          }
          await vincularAssetsExtraidos(resultado.deck.slides, resultado.assetsExtraidos);
          if (html !== undefined || ehJupyter) await vincularImagensDoSlide(resultado.deck.slides);
          const ids = editor.insertSlidesAt(cursor, resultado.deck.slides);
          cursor += ids.length;
          criados += ids.length;
        } catch {
          recusados++;
        }
      }

      for (const arquivo of demais) {
        if (imagensConsumidas.includes(arquivo)) continue;
        const extensao = extensaoDeImagem(arquivo);
        if (!extensao) {
          recusados++;
          continue;
        }
        if (!autossave.nome) {
          recusados++;
          continue;
        }
        const imagem = await resolverImagemSolta(arquivo);
        const base = editor.slides[Math.max(0, cursor - 1)] ?? editor.slide;
        const ids = editor.insertSlidesAt(cursor, [slideComFigura(imagem, arquivo.name.replace(/\.[^.]+$/, ''), base)]);
        cursor += ids.length;
        criados += ids.length;
      }
      const partes: string[] = [];
      if (criados)
        partes.push(
          criados === 1
            ? label('1 slide criado na mesa.', '1 slide created on the desk.')
            : label(`${criados} slides criados na mesa.`, `${criados} slides created on the desk.`),
        );
      if (recusados)
        partes.push(
          label(
            'Arquivos não reconhecidos foram ignorados (abra um projeto para soltar imagens).',
            'Unrecognized files were ignored (open a project to drop images).',
          ),
        );
      if (partes.length) editor.announcement = partes.join(' ');
    } catch (erro) {
      editor.announcement =
        erro instanceof Error
          ? erro.message
          : label('Não foi possível criar os slides.', 'Could not create the slides.');
    }
  }

  async function soltarArquivos(evento: DragEvent): Promise<void> {
    if (somenteLeitura || !arrastaArquivos(evento)) return;
    evento.preventDefault();
    arquivosArrastando = false;
    const arquivos = Array.from(evento.dataTransfer?.files ?? []);
    if (!arquivos.length) return;
    const indice = indiceDeSoltura(evento);
    // eslint-disable-next-line svelte/prefer-svelte-reactivity -- Map local efêmero durante o drop
    const reveals = new Map<File, string>();
    for (const arquivo of arquivos.filter((item) => /\.html?$/i.test(item.name))) {
      try {
        const html = await arquivo.text();
        const temEstruturaReveal =
          /<section\b/i.test(html) &&
          (/<div\b[^>]*\sclass\s*=\s*(["'])(?:[^"']*\s)?reveal(?:\s[^"']*)?\1/i.test(html) ||
            /\bReveal\s*\.\s*initialize\s*\(/.test(html));
        if (/\.reveal\.html?$/i.test(arquivo.name) || temEstruturaReveal) {
          reveals.set(arquivo, html);
        }
      } catch {
        editor.announcement = label('Não foi possível ler o arquivo HTML.', 'Could not read the HTML file.');
      }
    }
    const codigos = arquivos.filter(
      (arquivo) => !reveals.has(arquivo) && (ehArquivoCodigo(arquivo.name) || /\.zip$/i.test(arquivo.name)),
    );
    const slides = arquivos.filter(
      (arquivo) =>
        reveals.has(arquivo) ||
        /\.(md|markdown|tex|pptx|ipynb)$/i.test(arquivo.name) ||
        Boolean(extensaoDeImagem(arquivo)),
    );
    if (codigos.length && oncodigodrop) oncodigodrop(codigos);
    if (slides.length) void criarSlidesDosArquivos(slides, indice, reveals);
  }

  $effect(() => {
    if (restored) return;
    editor.filmstripCollapsed = filmstripCollapsedInitially ?? true;
    restored = true;
  });
  $effect(() => {
    const size = prefs.thumbnailSize;
    const showTitles = prefs.showTitles;
    section?.style.setProperty('--mesa-thumb-width', `${size}px`);
    section?.classList.toggle('show-titles', showTitles);
    if (!pointerStart) prefs.gravar(editor.filmstripCollapsed);
  });
  $effect(() => {
    const active = editor.active;
    jumpValue = String(active + 1);
    if (editor.filmstripCollapsed || dragging) return;
    // Slide 0 com rolagem no topo já está visível: evita reflow síncrono nos 200 cards.
    const scroller = items?.parentElement;
    if (active === 0 && scroller && scroller.scrollTop === 0) return;
    let quadro2 = 0;
    const quadro1 = requestAnimationFrame(() => {
      quadro2 = requestAnimationFrame(() => {
        items
          ?.querySelector<HTMLElement>(`.filmstrip-slide[data-index="${active}"]`)
          ?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      });
    });
    return () => {
      cancelAnimationFrame(quadro1);
      cancelAnimationFrame(quadro2);
    };
  });
  $effect(() => {
    const revision = editor.actionRevision;
    if (revision !== lastActionRevision) {
      lastActionRevision = revision;
      context.open = false;
    }
  });
  $effect(() => sortableList?.option('disabled', reordenacaoDesabilitada));
  $effect(() => {
    const valid = selected.filter((id) => editor.slides.some((slide) => slide.id === id));
    if (valid.length !== selected.length) selected = valid;
  });

  function focusThumbnail(id: number) {
    void tick().then(() =>
      items?.querySelector<HTMLElement>(`.mesa-thumb-button[data-slide-id="${id}"]`)?.focus({ preventScroll: true }),
    );
  }

  function reordered(slideId: number, from: number, to: number) {
    editor.moveSlide(from, to);
    editor.announcement = label(`Slide movido para a posição ${to + 1}.`, `Slide moved to position ${to + 1}.`);
    void tick().then(() => focusThumbnail(slideId));
  }

  function reorderSlides(element: HTMLDivElement) {
    let disposed = false;
    let originalOrder: number[] = [];
    // Nó (elemento OU marcador de texto/comentário do Svelte) que vinha logo depois do
    // item arrastado. Devolver o item antes DELE desfaz exatamente o que o Sortable fez.
    let restoreBefore: Node | null = null;
    void carregarSortable().then(
      (SortableJS) => {
        if (disposed) return;
        sortableList = SortableJS.create(element, {
          draggable: '.mesa-item-wrap',
          // As ações rápidas da miniatura respondem ao clique; não iniciam arrasto.
          filter: '.mesa-thumb-actions, .mesa-select-toggle',
          disabled: reordenacaoDesabilitada,
          direction: (_event, target, dragEl) => {
            const targetRect =
              target instanceof HTMLElement ? target.closest('.mesa-item-wrap')?.getBoundingClientRect() : undefined;
            if (!targetRect) return 'horizontal';
            const sourceRect = dragEl.getBoundingClientRect();
            return Math.abs(targetRect.top - sourceRect.top) > Math.abs(targetRect.left - sourceRect.left)
              ? 'vertical'
              : 'horizontal';
          },
          animation: matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 160,
          delay: 180,
          delayOnTouchOnly: true,
          touchStartThreshold: 5,
          fallbackTolerance: 5,
          scroll: true,
          scrollSensitivity: 50,
          scrollSpeed: 12,
          bubbleScroll: false,
          ghostClass: 'filmstrip-drop-slot',
          chosenClass: 'filmstrip-dragging',
          onStart: (event) => {
            if (reordenacaoDesabilitada) return;
            dragging = true;
            originalOrder = editor.slides.map((slide) => slide.id);
            restoreBefore = event.item.nextSibling;
          },
          onEnd: (event) => {
            const slideId = Number(event.item.dataset.slideId);
            const from = originalOrder.indexOf(slideId);
            const targetVisibleIndex = event.newDraggableIndex;
            // Quem reordena é o Svelte: o DOM volta ao estado de antes do arraste. Para o
            // último slide, o vizinho é o marcador de fim do {#each}, que fica ANTES do botão
            // "Novo slide"; recolocar o item depois desse marcador o tirava da lista que o
            // Svelte controla, e a mesa passava a mostrar uma ordem diferente da do deck.
            if (restoreBefore === null || restoreBefore.parentNode === element)
              element.insertBefore(event.item, restoreBefore);
            restoreBefore = null;
            dragging = false;
            sortableList?.option('disabled', reordenacaoDesabilitada);
            if (
              from < 0 ||
              targetVisibleIndex === undefined ||
              from === targetVisibleIndex ||
              originalOrder.length !== editor.slides.length ||
              originalOrder.some((id, index) => editor.slides[index]?.id !== id)
            )
              return;
            reordered(slideId, from, Math.min(targetVisibleIndex, originalOrder.length - 1));
          },
        });
      },
      () => {
        /* Alt+setas continua disponível sem SortableJS. */
      },
    );
    return {
      destroy() {
        disposed = true;
        dragging = false;
        sortableList?.destroy();
        sortableList = null;
      },
    };
  }

  function toggleCollapsed() {
    if (!editor.filmstripCollapsed) return collapse();
    editor.filmstripCollapsed = false;
    persist();
  }
  function resizeKeyboard(event: KeyboardEvent) {
    if (event.key === 'Escape' && pointerStart) {
      event.preventDefault();
      event.stopPropagation();
      cancelResize();
      return;
    }
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      followHandleAction();
      return;
    }
    let next = effectiveHeight;
    if (event.key === 'ArrowUp' || event.key === 'ArrowRight')
      next += event.shiftKey ? KEYBOARD_STEP_SHIFT : KEYBOARD_STEP;
    else if (event.key === 'ArrowDown' || event.key === 'ArrowLeft')
      next -= event.shiftKey ? KEYBOARD_STEP_SHIFT : KEYBOARD_STEP;
    else if (event.key === 'Home') next = RESIZE_MIN_HEIGHT;
    else if (event.key === 'End') next = maxHeight;
    else return;
    event.preventDefault();
    editor.filmstripCollapsed = false;
    height = Math.max(resizeMin, Math.min(maxHeight, next));
    prefs.maximized = height >= maxHeight - 2;
    persist();
  }
  function beginResize(event: PointerEvent) {
    if (event.button !== 0) return;
    event.preventDefault();
    pointerStart = {
      id: event.pointerId,
      y: event.clientY,
      height: effectiveHeight,
      collapsed: editor.filmstripCollapsed,
      maximized: prefs.maximized,
    };
    suppressHandleClick = false;
    movedPointer = false;
    (event.currentTarget as HTMLElement).focus({ preventScroll: true });
    (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
  }
  function resizePointer(event: PointerEvent) {
    if (!pointerStart || pointerStart.id !== event.pointerId) return;
    const delta = pointerStart.y - event.clientY;
    if (Math.abs(delta) > DRAG_THRESHOLD) movedPointer = true;
    if (movedPointer) {
      editor.filmstripCollapsed = false;
      prefs.maximized = false;
      height = Math.max(resizeMin, Math.min(maxHeight, pointerStart.height + delta));
    }
  }
  function finishResize(event: PointerEvent) {
    if (!pointerStart || pointerStart.id !== event.pointerId) return;
    pointerStart = null;
    if (resizeHandle?.hasPointerCapture(event.pointerId)) resizeHandle.releasePointerCapture(event.pointerId);
    suppressHandleClick = movedPointer;
    if (movedPointer) {
      prefs.maximized = height >= maxHeight - 1;
      persist();
    }
  }
  function cancelResize() {
    if (!pointerStart) return;
    const before = pointerStart;
    pointerStart = null;
    height = before.height;
    editor.filmstripCollapsed = before.collapsed;
    prefs.maximized = before.maximized;
    suppressHandleClick = true;
    if (resizeHandle?.hasPointerCapture(before.id)) resizeHandle.releasePointerCapture(before.id);
  }
  function maximize() {
    height = maxHeight;
    editor.filmstripCollapsed = false;
    prefs.maximized = true;
    persist();
  }
  function collapse() {
    if (selecting) toggleSelectionMode();
    editor.filmstripCollapsed = true;
    prefs.maximized = false;
    persist();
  }
  function followHandleAction() {
    if (proximaAcao === 'expandir') maximize();
    else collapse();
  }
  function handleDoubleClick(event: MouseEvent) {
    event.preventDefault();
    if (suppressHandleClick) return;
    followHandleAction();
  }
  /**
   * Duplica e deixa a mesa pronta para continuar trabalhando. A seleção só é
   * preservada quando o gesto veio da barra de seleção múltipla: no menu e no
   * Ctrl+D, manter `selecting` faria o próximo clique apenas marcar o slide em
   * vez de navegar (bug do "duplicar deixou o modo de seleção ligado").
   */
  function duplicateSelection(ids: number[], manterSelecao = false) {
    const result = api.duplicateSlides(ids);
    if (!result.length) return;
    const primeiro = result[0];
    selected = manterSelecao ? result : [];
    selecting = manterSelecao;
    anchorId = primeiro;
    onselectslide(editor.slides.findIndex((slide) => slide.id === primeiro));
    focusThumbnail(primeiro);
  }

  function insertBlank(index: number) {
    const insertedId = api.insertBlankSlide(index);
    if (insertedId === null) return;
    const inserted = editor.slides.findIndex((slide) => slide.id === insertedId);
    if (inserted >= 0) {
      onselectslide(inserted);
      void tick().then(() => {
        items
          ?.querySelector<HTMLElement>(`.filmstrip-slide[data-index="${inserted}"]`)
          ?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
        focusThumbnail(insertedId);
      });
    }
  }
  /** "Novo slide" (não o "slide em branco"): título + texto na composição atual. */
  function insertNewSlide(index: number) {
    const inserted = api.addSlide(index);
    if (inserted === null) return;
    const id = editor.slides[inserted].id;
    onselectslide(inserted);
    void tick().then(() => {
      items
        ?.querySelector<HTMLElement>(`.filmstrip-slide[data-index="${inserted}"]`)
        ?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      focusThumbnail(id);
    });
  }
  /**
   * Todo `+` da mesa é o MESMO gesto: clique cria o slide com título e texto;
   * Shift+clique cria o slide em branco.
   */
  function inserirSlideEm(index: number, evento: MouseEvent) {
    if (evento.shiftKey) insertBlank(index);
    else insertNewSlide(index);
  }
  /** Abre o menu do slide pelo botão `⋯` da miniatura (sem clique direito). */
  function abrirMenuDoThumb(evento: MouseEvent, index: number) {
    evento.preventDefault();
    evento.stopPropagation();
    const caixa = (evento.currentTarget as HTMLElement).getBoundingClientRect();
    context = { open: true, x: caixa.left, y: caixa.bottom + 4, index };
  }
  function toggleSelectionMode() {
    selecting = !selecting;
    if (!selecting) {
      selected = [];
      anchorId = null;
    }
  }
  function setSelected(index: number, event: MouseEvent | KeyboardEvent) {
    const slide = editor.slides[index];
    if (!slide) return;
    const anchor = editor.slides.findIndex((item) => item.id === anchorId);
    if (event.shiftKey && anchor >= 0) {
      const start = Math.min(anchor, index),
        end = Math.max(anchor, index);
      selected = [...new Set([...selected, ...slides.slice(start, end + 1).map(({ slide }) => slide.id)])];
      selecting = true;
    } else if (event.ctrlKey || event.metaKey || selecting) {
      selected = selected.includes(slide.id) ? selected.filter((id) => id !== slide.id) : [...selected, slide.id];
      anchorId = slide.id;
      selecting = true;
    } else {
      selected = [];
      anchorId = slide.id;
    }
    onselectslide(index);
  }
  /** Todos os slides da lista têm o sinal ligado? É o que o menu usa para alternar o estado. */
  function todosComSinal(ids: readonly (number | undefined)[], sinal: 'hidden' | 'marked' | 'subslide'): boolean {
    return ids.every((id) => editor.slides.find((slide) => slide.id === id)?.[sinal]);
  }
  function openContext(event: MouseEvent, index: number) {
    event.preventDefault();
    context = { open: true, x: event.clientX, y: event.clientY, index };
  }
  function actionContext(action: string, index: number, targetSection?: string) {
    const slide = editor.slides[index];
    const ids = selected.includes(slide?.id ?? -1) ? selected : slide ? [slide.id] : [];
    context.open = false;
    const indexes = ids.map((id) => editor.slides.findIndex((item) => item.id === id));
    if (action === 'insert-before') insertBlank(Math.min(...indexes));
    else if (action === 'insert-after') insertBlank(Math.max(...indexes) + 1);
    else if (action === 'new-slide-before') insertNewSlide(Math.min(...indexes));
    else if (action === 'new-slide-after') insertNewSlide(Math.max(...indexes) + 1);
    else if (action === 'duplicate') {
      duplicateSelection(ids);
    } else if (action === 'delete') {
      const ok = api.removeSlides(ids);
      if (ok) selected = [];
    } else if (action === 'back' || action === 'forward') {
      const offset = action === 'back' ? -1 : 1;
      api.moveSlidesBy(ids, offset);
    } else if (action === 'section' && targetSection) api.moveSlidesToSection(ids, targetSection);
    else if (action === 'hidden') api.setSlidesHidden(ids, !todosComSinal(ids, 'hidden'));
    else if (action === 'marked') api.setSlidesMarked(ids, !todosComSinal(ids, 'marked'));
    else if (action === 'subslide') api.setSlidesSubslide(ids, !todosComSinal(ids, 'subslide'));
    else if (action === 'notes' && slide) {
      onselectslide(index);
      slideNotes.open();
    }
    if (action !== 'notes' && editor.slides.length) focusThumbnail(editor.slide.id);
  }
  function openKeyboardMenu(event: KeyboardEvent, index: number) {
    if (!(event.shiftKey && event.key === 'F10') && event.key !== 'ContextMenu') return;
    event.preventDefault();
    const rect = (event.currentTarget as HTMLElement).getBoundingClientRect();
    context = { open: true, x: rect.left + Math.min(rect.width / 2, 100), y: rect.bottom, index };
  }
  function clearFilters() {
    query = '';
    filter = 'all';
  }
  function commitJump() {
    const number = Math.min(Number(jumpValue), editor.slides.length);
    jumpValue = String(number || editor.active + 1);
    if (number && number !== editor.active + 1) onselectslide(number - 1);
  }
  function normalizeTarget(target: EventTarget | null) {
    return target instanceof Element
      ? target.closest(
          'input,textarea,select,[contenteditable]:not([contenteditable="false"]),math-field,[role="textbox"],[role="menu"],.estrutura-flutuante,[role="tree"],dialog',
        )
      : null;
  }
  /** Alvo dos atalhos globais: a seleção, ou o slide ativo quando não há seleção. */
  const selectedOrActiveIds = () => (selected.length ? selected : [editor.slide.id]);
  /** O bloco só entra no caminho de atalho quando pertence ao slide aberto no palco. */
  const blocoSelecionado = () =>
    editor.selectedBlock?.slideId === editor.slide.id ? editor.selectedBlock.blockId : null;
  /** Esc nas ferramentas da mesa também a recolhe; com texto na busca, o primeiro Esc só limpa o campo. */
  function escNasFerramentas(event: KeyboardEvent): boolean {
    if (event.key !== 'Escape' || event.defaultPrevented || !(event.target instanceof HTMLInputElement)) return false;
    if (!event.target.closest('.mesa-tools-panel') || (event.target.type === 'search' && query)) return false;
    event.preventDefault();
    collapse();
    section?.querySelector<HTMLButtonElement>('.mesa-title')?.focus();
    return true;
  }
  function globalKeys(event: KeyboardEvent) {
    if (escNasFerramentas(event)) return;
    if (event.defaultPrevented || normalizeTarget(event.target) || document.querySelector('dialog[open]')) return;
    const bloco = somenteLeitura ? null : blocoSelecionado();
    if (!somenteLeitura && (event.ctrlKey || event.metaKey) && !event.altKey && event.key.toLowerCase() === 'd') {
      event.preventDefault();
      if (bloco) api.duplicateBlock(bloco);
      else duplicateSelection(selectedOrActiveIds());
    } else if (
      !somenteLeitura &&
      (event.key === 'Delete' || event.key === 'Backspace') &&
      !event.ctrlKey &&
      !event.metaKey &&
      !event.altKey
    ) {
      event.preventDefault();
      if (bloco) api.removeBlock(bloco);
      else if (api.removeSlides(selectedOrActiveIds())) selected = [];
    } else if (!somenteLeitura && event.altKey && (event.key === 'ArrowLeft' || event.key === 'ArrowRight')) {
      event.preventDefault();
      api.moveSlidesBy(selectedOrActiveIds(), event.key === 'ArrowLeft' ? -1 : 1);
    } else if (event.key === 'Escape') {
      if (context.open) {
        event.preventDefault();
        context.open = false;
        return;
      }
      if (pointerStart) {
        event.preventDefault();
        cancelResize();
        return;
      }
      if (selecting) {
        event.preventDefault();
        toggleSelectionMode();
        return;
      }
      if (!editor.filmstripCollapsed && section?.contains(document.activeElement)) {
        event.preventDefault();
        collapse();
        section.querySelector<HTMLButtonElement>('.mesa-title')?.focus();
      }
    }
  }
</script>

<svelte:window
  onkeydown={globalKeys}
  onresize={() => {
    viewportHeight = window.innerHeight;
  }}
/>
<section
  bind:this={section}
  class="filmstrip mesa-slides"
  class:is-collapsed={editor.filmstripCollapsed}
  class:is-resizing={pointerStart !== null}
  class:is-dragging={dragging}
  aria-label={label('Mesa de slides', 'Slide desk')}
  style={`--mesa-total-height:${effectiveHeight}px; --mesa-thumb-width:${prefs.thumbnailSize}px`}
  ondragover={aceitarArrasto}
  ondragleave={sairDoArrasto}
  ondrop={soltarArquivos}
>
  <div class="filmstrip-body" class:is-dormant={corpoOculto} id="mesa-body" inert={editor.filmstripCollapsed}>
    <!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions (WAI window splitter: separador ajustável por teclado e ponteiro com aria-valuenow.) -->
    <div
      bind:this={resizeHandle}
      class="mesa-resize"
      data-acao={proximaAcao}
      role="separator"
      tabindex="0"
      aria-orientation="horizontal"
      aria-label={label('Redimensionar mesa de slides', 'Resize slide desk')}
      aria-controls="filmstrip-items"
      aria-valuemin="0"
      aria-valuemax={maxHeight}
      aria-valuenow={editor.filmstripCollapsed ? 0 : effectiveHeight}
      aria-valuetext={editor.filmstripCollapsed
        ? label('Mesa recolhida', 'Slide desk collapsed')
        : `${Math.round(effectiveHeight)} px`}
      title={label('Arraste para ajustar a altura da mesa', 'Drag to resize the slide desk')}
      onpointerdown={beginResize}
      onpointermove={resizePointer}
      onpointerup={finishResize}
      onpointercancel={cancelResize}
      onlostpointercapture={finishResize}
      ondblclick={handleDoubleClick}
      onkeydown={resizeKeyboard}
    >
      <span class="mesa-resize-grip" aria-hidden="true"></span>
    </div>
    {#if arquivosArrastando}
      <div class="mesa-code-drop" role="status">
        <Icon name="upload" />
        <strong>{label('Solte os arquivos na mesa', 'Drop the files on the desk')}</strong>
        <span>
          {label(
            'Código abre a inserção em lote · imagens, Markdown, PowerPoint, Reveal.js e Jupyter viram slides na posição',
            'Code opens batch insert · images, Markdown, PowerPoint, Reveal.js and Jupyter become slides at the position',
          )}
        </span>
      </div>
    {/if}
    <div
      class="mesa-tools-panel"
      id="mesa-tools-panel"
      role="region"
      aria-label={label('Ferramentas da mesa', 'Slide desk tools')}
    >
      <div class="mesa-tools-find">
        <label class="mesa-search">
          <Icon name="search" /><input
            type="search"
            bind:value={query}
            placeholder={label('Buscar por título ou anotação', 'Search by title or notes')}
            aria-label={label('Buscar slide por título ou anotações', 'Search slides by title or notes')}
          />
        </label>
        <span class="mesa-search-status" role="status">
          {visibleSlides.length}
          {label('resultados', 'results')} · {editor.slides.filter((slide) => !slide.hidden).length}
          {label('visíveis', 'visible')} · {editor.slides.filter((slide) => slide.hidden).length}
          {label('ocultos', 'hidden')}
        </span>
      </div>
      <div class="mesa-tools-group">
        <div class="mesa-filters" role="group" aria-label={label('Filtrar slides', 'Filter slides')}>
          {#each opcoesDeFiltro as opcao (opcao.id)}
            <button
              type="button"
              class="mesa-pill"
              aria-pressed={filter === opcao.id}
              onclick={() => (filter = opcao.id)}
            >
              {label(...opcao.rotulo)}
            </button>
          {/each}
          {#if query || filter !== 'all'}<button type="button" class="mesa-quiet-button" onclick={clearFilters}>
              {label('Limpar', 'Clear')}
            </button>{/if}
        </div>
        <div class="mesa-view-controls">
          {#if !somenteLeitura}<button
              type="button"
              class="mesa-select-mode"
              aria-pressed={selecting}
              onclick={toggleSelectionMode}
            >
              <Icon name="select" /><span>{selecting ? label('Concluir', 'Done') : label('Selecionar', 'Select')}</span>
            </button>{/if}
          <label class="mesa-size">
            <span>{label('Miniaturas', 'Thumbnails')}</span><input
              type="range"
              min="100"
              max="220"
              step="4"
              bind:value={prefs.thumbnailSize}
              aria-label={label('Tamanho das miniaturas', 'Thumbnail size')}
            /><output>{prefs.thumbnailSize} px</output>
          </label>
          <label class="mesa-check">
            <span>{label('Mostrar títulos', 'Show titles')}</span><input
              type="checkbox"
              role="switch"
              bind:checked={prefs.showTitles}
            />
          </label>
        </div>
      </div>
    </div>
    {#if selecting || selected.length > 0}
      <div class="mesa-selection-tools" role="toolbar" aria-label={label('Ações da seleção', 'Selection actions')}>
        <div class="mesa-selection-summary">
          <span>{selected.length} {label('selecionados', 'selected')}</span><button
            type="button"
            disabled={!selected.length}
            onclick={() => {
              selected = [];
              anchorId = null;
            }}
          >
            {label('Limpar', 'Clear')}
          </button>
        </div>
        <button
          type="button"
          disabled={!visibleSlides.length || visibleSlides.every(({ slide }) => selected.includes(slide.id))}
          onclick={() => {
            selected = visibleSlides.map(({ slide }) => slide.id);
            anchorId = selected[0] ?? null;
          }}
        >
          {label('Selecionar todos', 'Select all')}
        </button><button
          type="button"
          disabled={!selected.length}
          onclick={() => api.setSlidesMarked(selected, !todosComSinal(selected, 'marked'))}
        >
          {label('Marcar / desmarcar', 'Mark / unmark')}
        </button><button
          type="button"
          disabled={!selected.length}
          onclick={() => {
            const hide = selected.some((id) => !editor.slides.find((slide) => slide.id === id)?.hidden);
            api.setSlidesHidden(selected, hide);
          }}
        >
          {label('Ocultar / exibir', 'Hide / show')}
        </button><button type="button" disabled={!selected.length} onclick={() => duplicateSelection(selected, true)}>
          <Icon name="copy" /><span>{label('Duplicar', 'Duplicate')}</span>
        </button><button
          type="button"
          class="mesa-delete-selection"
          disabled={!selected.length}
          onclick={() => {
            if (api.removeSlides(selected)) {
              selected = [];
              anchorId = null;
            }
          }}
        >
          <Icon name="trash" /><span>{label('Excluir', 'Delete')}</span>
        </button>
        <details class="mesa-selection-more">
          <summary>{label('Mais ações', 'More actions')}</summary>
          <div class="mesa-selection-more-actions">
            <button type="button" disabled={!selected.length} onclick={() => api.moveSlidesBy(selected, -1)}>
              {label('Mover para trás', 'Move backward')}
            </button><button type="button" disabled={!selected.length} onclick={() => api.moveSlidesBy(selected, 1)}>
              {label('Mover para frente', 'Move forward')}
            </button><label class="mesa-batch-section">
              <span>{label('Seção', 'Section')}</span><select
                disabled={!selected.length || !sections.length}
                onchange={(event) => {
                  const secao = event.currentTarget.value;
                  if (secao) api.moveSlidesToSection(selected, secao);
                  event.currentTarget.value = '';
                }}
              >
                <option value="">
                  {label('Mover para seção…', 'Move to section…')}
                </option>{#each sections as sectionName (sectionName)}<option value={sectionName}>
                    {sectionName}
                  </option>{/each}
              </select>
            </label>
          </div>
        </details>
      </div>
    {/if}
    <div class="mesa-scroll" data-lazy-root>
      {#if visibleSlides.length === 0}
        <div class="mesa-empty">
          <strong>{label('Nenhum slide encontrado', 'No slides found')}</strong><span>
            {label('Tente outra busca ou limpe os filtros', 'Try another search or clear the filters')}
          </span><button type="button" onclick={clearFilters}>
            {label('Limpar busca e filtros', 'Clear search and filters')}
          </button>
        </div>
      {:else}
        <h3 class="mesa-section-title">
          {query
            ? label('Resultados da busca', 'Search results')
            : filter === 'all'
              ? label('Todos os slides', 'All slides')
              : label(...opcoesDeFiltro.find((opcao) => opcao.id === filter)!.rotulo)}
        </h3>
        <div class="filmstrip-items mesa-items" id="filmstrip-items" bind:this={items} use:reorderSlides>
          <span class="visually-hidden" id="filmstrip-reorder-help">{t('filmstrip.reorderHelp')}</span>
          {#each visibleSlides as entry, visibleIndex (entry.slide.id)}
            {@const slide = entry.slide}
            {@const index = entry.index}
            {@const current = index === editor.active}
            {@const nivelEntropia = entropiaPorSlide.get(slide.id)}
            {@const pos2d = posicao2D(mapa2d, index)}
            {@const titulo = titleText(slide)}
            {@const ehSubslide = Boolean(slide.subslide) && index > 0}
            <div class="mesa-item-wrap" class:is-subslide-wrap={ehSubslide} data-slide-id={slide.id}>
              {#if !somenteLeitura && filter === 'all' && !query}
                {#if visibleIndex === 0}<button
                    type="button"
                    class="mesa-insert-between mesa-insert-before"
                    aria-label={label(
                      'Novo slide antes do primeiro (Shift: em branco)',
                      'New slide before the first (Shift: blank)',
                    )}
                    title={label('Novo slide aqui (Shift: em branco)', 'New slide here (Shift: blank)')}
                    onclick={(event) => inserirSlideEm(0, event)}
                  >
                    <Icon name="plus" />
                  </button>{/if}
                {#if index < editor.slides.length - 1}<button
                    type="button"
                    class="mesa-insert-between"
                    aria-label={label(
                      `Novo slide na posição ${index + 2} (Shift: em branco)`,
                      `New slide at position ${index + 2} (Shift: blank)`,
                    )}
                    title={label('Novo slide aqui (Shift: em branco)', 'New slide here (Shift: blank)')}
                    onclick={(event) => inserirSlideEm(index + 1, event)}
                  >
                    <Icon name="plus" />
                  </button>{/if}
              {/if}
              <div
                class="filmstrip-slide mesa-slide"
                class:is-current={current}
                class:is-marked={slide.marked}
                class:is-hidden={slide.hidden}
                class:is-subslide={ehSubslide}
                class:is-selected={selected.includes(slide.id)}
                data-index={index}
                data-visible-index={visibleIndex}
              >
                <div class="mesa-thumb-frame">
                  <button
                    type="button"
                    class="mesa-thumb-button"
                    aria-describedby={somenteLeitura ? undefined : 'filmstrip-reorder-help'}
                    aria-keyshortcuts={somenteLeitura ? undefined : 'Alt+ArrowLeft Alt+ArrowRight Shift+F10'}
                    aria-current={current ? 'page' : 'false'}
                    aria-label={`${label('Slide', 'Slide')} ${mapa2d.temSubslides ? pos2d.rotulo : index + 1}: ${titulo}${ehSubslide ? label(' (sub-slide vertical)', ' (vertical sub-slide)') : ''}${slide.hidden ? label(' (oculto)', ' (hidden)') : ''}${slide.marked ? label(' (marcado)', ' (marked)') : ''}`}
                    data-slide-id={slide.id}
                    onclick={(event) => (somenteLeitura ? onselectslide(index) : setSelected(index, event))}
                    onkeydown={(event) => {
                      if (somenteLeitura) return;
                      openKeyboardMenu(event, index);
                      if (event.altKey && (event.key === 'ArrowLeft' || event.key === 'ArrowRight')) {
                        event.preventDefault();
                        event.stopPropagation();
                        const alvos = selected.includes(slide.id) ? selected : [slide.id];
                        api.moveSlidesBy(alvos, event.key === 'ArrowLeft' ? -1 : 1);
                      }
                    }}
                    oncontextmenu={(event) => {
                      if (!somenteLeitura) openContext(event, index);
                    }}
                  >
                    <span class="filmstrip-number">{mapa2d.temSubslides ? pos2d.rotulo : String(index + 1)}</span>
                    <span class="thumb-preview" style:--deck-content-scale={String(escalaMesa)}>
                      <LazySlide
                        ativo={!editor.filmstripCollapsed}
                        projeto={autossave.nome || ''}
                        {slide}
                        ariaHidden
                        showLabels={editor.showSlideLabels}
                        alturaAcompanha={contentScale.alturaAcompanha}
                        escalaConteudo={escalaMesa}
                        equationNumbers={numeracaoEquacoes}
                        figureNumbers={numeracaoFiguras}
                      />
                    </span>
                    {#if nivelEntropia}<span
                        class="mesa-entropy-dot"
                        data-nivel={nivelEntropia}
                        role="img"
                        aria-label={nivelEntropia === 'red-flag'
                          ? label('Alerta · slide sobrecarregado', 'Red flag · overloaded slide')
                          : label('Atenção · densidade alta', 'Watch · high density')}
                        title={nivelEntropia === 'red-flag'
                          ? label('Alerta · slide sobrecarregado', 'Red flag · overloaded slide')
                          : label('Atenção · densidade alta', 'Watch · high density')}
                      ></span>{/if}
                    {#if slide.hidden}<span
                        class="mesa-badge hidden-badge"
                        role="img"
                        aria-label={label('Slide oculto', 'Hidden slide')}
                        title={label('Oculto na apresentação', 'Hidden in presentation')}
                      >
                        <Icon name="eye-off" />
                      </span>{/if}
                    {#if slide.marked}<span
                        class="mesa-badge marked-badge"
                        role="img"
                        aria-label={label('Slide marcado', 'Marked slide')}
                        title={label('Slide marcado', 'Marked slide')}
                      >
                        <Icon name="bookmark" />
                      </span>{/if}
                  </button>
                  {#if !somenteLeitura && !selecting}
                    <div
                      class="mesa-thumb-actions"
                      role="group"
                      aria-label={label(`Ações do slide ${index + 1}`, `Slide ${index + 1} actions`)}
                    >
                      <button
                        type="button"
                        class="mesa-thumb-action"
                        aria-label={label(`Duplicar slide ${index + 1}`, `Duplicate slide ${index + 1}`)}
                        title={label('Duplicar slide', 'Duplicate slide')}
                        onclick={(event) => {
                          event.stopPropagation();
                          duplicateSelection([slide.id]);
                        }}
                      >
                        <Icon name="copy" />
                      </button>
                      <button
                        type="button"
                        class="mesa-thumb-action"
                        aria-label={slide.hidden
                          ? label(`Exibir slide ${index + 1}`, `Show slide ${index + 1}`)
                          : label(`Ocultar slide ${index + 1}`, `Hide slide ${index + 1}`)}
                        title={slide.hidden
                          ? label('Exibir no deck', 'Show in deck')
                          : label('Ocultar do deck', 'Hide from deck')}
                        onclick={(event) => {
                          event.stopPropagation();
                          api.setSlidesHidden([slide.id], !slide.hidden);
                        }}
                      >
                        <Icon name={slide.hidden ? 'eye' : 'eye-off'} />
                      </button>
                      <button
                        type="button"
                        class="mesa-thumb-action"
                        aria-label={label(`Mais ações do slide ${index + 1}`, `More actions for slide ${index + 1}`)}
                        title={label('Mais ações', 'More actions')}
                        aria-haspopup="menu"
                        onclick={(event) => abrirMenuDoThumb(event, index)}
                      >
                        <span aria-hidden="true">⋯</span>
                      </button>
                    </div>
                  {/if}
                  {#if !somenteLeitura && selecting}<button
                      type="button"
                      class="mesa-select-toggle"
                      aria-pressed={selected.includes(slide.id)}
                      aria-label={selected.includes(slide.id)
                        ? label(`Desmarcar slide ${index + 1}`, `Deselect slide ${index + 1}`)
                        : label(`Selecionar slide ${index + 1}`, `Select slide ${index + 1}`)}
                      onclick={(event) => {
                        event.stopPropagation();
                        setSelected(index, event);
                      }}
                    >
                      <Icon name="check" />
                    </button>{/if}
                </div>
                {#if prefs.showTitles}<span class="mesa-caption" title={titulo}>{titulo}</span>{/if}
              </div>
            </div>
          {/each}
          {#if !somenteLeitura && filter === 'all' && !query}<button
              type="button"
              class="add-slide mesa-add-slide"
              title={label('Novo slide (Shift: em branco)', 'New slide (Shift: blank)')}
              onclick={(event) => inserirSlideEm(editor.slides.length, event)}
            >
              <Icon name="plus" /><span>{label('Novo slide', 'New slide')}</span>
            </button>{/if}
        </div>
      {/if}
    </div>
  </div>
  <footer class="filmstrip-bar mesa-bar">
    <div class="mesa-dock-start">
      <button
        type="button"
        class="filmstrip-toggle mesa-title"
        aria-expanded={!editor.filmstripCollapsed}
        aria-controls="mesa-body"
        onclick={toggleCollapsed}
      >
        <Icon name="down" /><span>{label('Mesa de slides', 'Slide desk')}</span>
      </button>

      <form
        class="mesa-page-number"
        onsubmit={(event) => {
          event.preventDefault();
          event.currentTarget.querySelector('input')?.blur();
        }}
      >
        <input
          type="text"
          inputmode="numeric"
          pattern="[0-9]*"
          aria-label={label('Número do slide atual', 'Current slide number')}
          value={jumpValue}
          onfocus={(event) => event.currentTarget.select()}
          onkeydown={(event) => {
            if (event.key === 'Escape') {
              event.stopPropagation();
              jumpValue = String(editor.active + 1);
              event.currentTarget.blur();
            }
          }}
          oninput={(event) => {
            event.currentTarget.value = event.currentTarget.value.replace(/[^0-9]/g, '');
            jumpValue = event.currentTarget.value;
          }}
          onblur={commitJump}
        /><span aria-hidden="true">/ {editor.slides.length}</span>
      </form>
    </div>
    <ContentScaleDock />
    <div class="mesa-actions">
      {#if !somenteLeitura}
        <button
          type="button"
          class="mesa-action"
          aria-label={label('Duplicar slide atual', 'Duplicate current slide')}
          title={label('Duplicar slide atual (Ctrl+D)', 'Duplicate current slide (Ctrl+D)')}
          aria-keyshortcuts="Control+D"
          onclick={() => duplicateSelection([editor.slide.id])}
        >
          <Icon name="copy" />
        </button>
        <button
          type="button"
          class="mesa-action mesa-add-action"
          aria-label={label(
            'Novo slide com título e texto depois do atual',
            'New slide with title and text after current',
          )}
          title={label('Novo slide (Shift: em branco)', 'New slide (Shift: blank)')}
          onclick={(event) => inserirSlideEm(editor.active + 1, event)}
        >
          <Icon name="plus" /><span>{label('Novo slide', 'New slide')}</span>
        </button>
      {/if}
    </div>
  </footer>
</section>
{#if !somenteLeitura}
  {@const idsDoMenu = selected.includes(activeSlide?.id ?? -1) ? selected : [activeSlide?.id]}
  <SlideContextMenu
    open={context.open}
    x={context.x}
    y={context.y}
    slideIndex={context.index}
    selectedIndexes={selected
      .map((id) => editor.slides.findIndex((slide) => slide.id === id))
      .filter((index) => index >= 0)}
    total={editor.slides.length}
    {sections}
    title={activeSlide ? titleText(activeSlide) : ''}
    hidden={todosComSinal(idsDoMenu, 'hidden')}
    marked={todosComSinal(idsDoMenu, 'marked')}
    subslide={todosComSinal(idsDoMenu, 'subslide')}
    onaction={actionContext}
    onclose={() => (context.open = false)}
  />
{/if}

<style>
  .mesa-code-drop {
    position: absolute;
    inset: 0;
    z-index: var(--layer-editor);
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 4px;
    border: 2px dashed var(--accent);
    border-radius: var(--radius-md);
    background: color-mix(in srgb, var(--panel) 88%, transparent);
    color: var(--ink);
    pointer-events: none;
  }

  .mesa-code-drop :global(svg) {
    width: 26px;
    height: 26px;
    color: var(--accent);
  }

  .mesa-code-drop strong {
    font-size: 13px;
    font-weight: 600;
  }

  .mesa-code-drop span {
    font-size: 11.5px;
    color: var(--muted);
  }

  .mesa-entropy-dot {
    position: absolute;
    inset-block-start: 6px;
    inset-inline-start: 50%;
    z-index: var(--layer-slide-detail);
    width: 8px;
    height: 8px;
    border-radius: var(--radius-pill);
    background: var(--warning);
    box-shadow: 0 0 0 1.5px var(--panel);
  }

  .mesa-entropy-dot[data-nivel='red-flag'] {
    background: var(--danger);
  }

  .mesa-slide.is-subslide {
    transform: translateY(4px);
    box-shadow: inset 3px 0 0 var(--accent);
  }
  .mesa-thumb-actions {
    position: absolute;
    inset-block-start: 4px;
    inset-inline-end: 4px;
    z-index: var(--layer-slide-detail);
    display: inline-flex;
    align-items: center;
    gap: 2px;
    padding: 2px;
    border-radius: var(--radius-sm);
    background: color-mix(in srgb, var(--panel) 92%, transparent);
    box-shadow: var(--shadow-tile);
    opacity: 0;
    pointer-events: none;
    transition: opacity var(--motion-fast) ease;
  }

  .mesa-slide:hover .mesa-thumb-actions,
  .mesa-slide:focus-within .mesa-thumb-actions {
    opacity: 1;
    pointer-events: auto;
  }

  .mesa-thumb-action {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 22px;
    height: 22px;
    min-height: 22px;
    padding: 0;
    border: 1px solid transparent;
    border-radius: var(--radius-sm);
    background: transparent;
    color: var(--muted);
    font-size: var(--font-size-md);
    line-height: 1;
  }

  .mesa-thumb-action :global(svg) {
    width: 13px;
    height: 13px;
    flex-basis: 13px;
  }

  .mesa-thumb-action:hover:not(:disabled) {
    background: var(--surface-hover);
    color: var(--ink);
  }

  .mesa-thumb-action[aria-haspopup='menu']:hover {
    border-color: var(--line);
  }

  @media (hover: none) {
    .mesa-thumb-actions {
      opacity: 1;
      pointer-events: auto;
    }
  }
</style>
