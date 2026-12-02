<script lang="ts">
  import { onDestroy, tick } from 'svelte';
  import '../../styles/sintaxe-fonte.css';
  import Icon from './Icon.svelte';
  import {
    classificarBlocosPorLinha,
    destacarMarkdownNuwell,
    faixasDeSlidesMarkdown,
    medirLinhasVisuais,
  } from './sintaxeFonte';
  import { encontrarOcorrenciasTexto } from './fonteArvoreArquivos';
  import {
    aplicarTemplateDiretiva,
    autoFecharAoEnter,
    detectarGatilhoDiretiva,
    envolverSelecaoMarkdown,
    filtrarTemplatesDiretiva,
    inserirNovoSlideAbaixo,
    nomeArquivoImagemColada,
    type GatilhoDiretiva,
    type TemplateDiretivaMarkdown,
  } from './markdownComodidades';
  import { salvarImagemProjeto } from '../projetos/api';
  import { faixaDaLinhaNoTexto, indentarSelecaoComEspacos, mapaDeDiagnosticosPorLinha } from './fonteAoVivoHelpers';
  import { abrir } from '../deck/ndjson';
  import { abreviarImagensLocais, restaurarImagensLocais, type TabelaImagensLocais } from '../markdown/imagensLocais';
  import {
    deckParaMarkdown,
    reconciliarMarkdownNoDeck,
    type DiagnosticoMarkdown,
    type MapaMarkdown,
    type ModoMarkdown,
  } from '../markdown';
  import { autossave } from '../projetos/autossave.svelte';
  import {
    aplicarDestaqueTextoNoPalco,
    criarSnapshotBlocos,
    detectarBlocosAlterados,
    limparDestaqueTextoNoPalco,
  } from '../projetos/destaqueEdicaoFonte';
  import { editor } from '../state/editor.svelte';
  import { idioma, t } from '../state/idioma.svelte';
  import { armazenamentoLocal } from '../windows/armazenamento';
  import { TRANSITIONS, type SlideTransition } from '../slides/presentationMotionConfig';
  import type { LayoutKey } from '../types';
  import { CHAVE_SEGUIR, CHAVE_WRAP, DEBOUNCE_MS, LAYOUTS_RAPIDOS, type Props } from './painelMarkdownConfig';

  let { modo, onchangemodo, onclose, onselectslide, onopensettings }: Props = $props();

  const armazenamento = armazenamentoLocal();
  /** `nuwell-local:<id>` -> `data:` original; só o texto do painel usa as referências curtas. */
  const imagensLocais: TabelaImagensLocais = new Map();

  let seguirCursor = $state(armazenamento.ler(CHAVE_SEGUIR) !== 'false');
  let wordWrap = $state(armazenamento.ler(CHAVE_WRAP) === 'true');
  let larguraEditorWrap = $state(0);
  $effect(() => {
    const el = textareaEl;
    if (!el || !wordWrap || typeof ResizeObserver === 'undefined') {
      larguraEditorWrap = 0;
      return;
    }
    larguraEditorWrap = el.clientWidth;
    const ro = new ResizeObserver(() => {
      larguraEditorWrap = el.clientWidth;
    });
    ro.observe(el);
    return () => ro.disconnect();
  });
  const mapaLinhasVisuais = $derived.by(() => {
    void larguraEditorWrap;
    return medirLinhasVisuais(conteudo, textareaEl, wordWrap);
  });
  let conteudo = $state('');
  let mapa = $state<MapaMarkdown>({ slides: [] });
  let estado = $state<'sincronizado' | 'aplicando' | 'erro'>('sincronizado');
  let diagnosticos = $state<DiagnosticoMarkdown[]>([]);
  let linhaDestacada = $state<number | null>(null);

  // #1 Autocomplete de diretivas (::: ou /)
  let gatilhoDir = $state<GatilhoDiretiva | null>(null);
  let indiceAuto = $state(0);
  let scrollTopEditor = $state(0);
  let autoMenuEl = $state<HTMLDivElement>();

  // #3 Busca e substituição inline (Ctrl/Cmd+F / Ctrl/Cmd+H)
  let buscaAberta = $state(false);
  let mostrarSubstituir = $state(false);
  let termoBusca = $state('');
  let termoSubstituir = $state('');
  let indiceBusca = $state(0);
  let buscaInputEl = $state<HTMLInputElement>();

  // #5 Colar / arrastar imagem
  let arrastandoImagem = $state(false);
  let enviandoImagem = $state(false);

  const pt = $derived(idioma.atual === 'pt-BR');
  const opcoesAutocomplete = $derived(gatilhoDir ? filtrarTemplatesDiretiva(gatilhoDir.filtro) : []);
  const ocorrenciasBusca = $derived(encontrarOcorrenciasTexto(conteudo, termoBusca));

  let textareaEl = $state<HTMLTextAreaElement>();
  let gutterEl = $state<HTMLDivElement>();
  let backdropEl = $state<HTMLDivElement>();
  let badgesEl = $state<HTMLDivElement>();
  let highlightEl = $state<HTMLPreElement>();
  let popoverEl = $state<HTMLDivElement>();
  let slidePopoverIdx = $state<number | null>(null);
  let popoverPos = $state<{ top: number; left: number }>({ top: 0, left: 0 });

  const blocosPorLinha = $derived(classificarBlocosPorLinha(conteudo, 'markdown'));

  let timerDebounce: ReturnType<typeof setTimeout> | undefined;
  let timerDestaque: ReturnType<typeof setTimeout> | undefined;
  let timerLinha: ReturnType<typeof setTimeout> | undefined;
  let limparHighlightAtual: (() => void) | null = null;
  let ultimoNdjsonVisto = '';
  let ultimoModoVisto: ModoMarkdown | null = null;
  let ultimoBlocoSelecionadoKey = '';

  const erros = $derived(diagnosticos.filter((d) => d.nivel === 'erro'));
  const avisos = $derived(diagnosticos.filter((d) => d.nivel === 'aviso'));
  const totalLinhas = $derived(Math.max(1, conteudo.split('\n').length));

  const faixasVivasSlides = $derived(faixasDeSlidesMarkdown(conteudo));

  const faixaSlideAtivo = $derived.by(() => {
    const viva = faixasVivasSlides[editor.active];
    if (viva) return { linhaInicio: viva.inicio, linhaFim: viva.fim };
    const slideId = editor.slide?.id;
    if (slideId === undefined) return null;
    return mapa.slides.find((s) => s.slideId === slideId) ?? null;
  });

  const htmlDestacado = $derived(
    destacarMarkdownNuwell(
      conteudo,
      faixaSlideAtivo ? { inicio: faixaSlideAtivo.linhaInicio, fim: faixaSlideAtivo.linhaFim } : null,
    ),
  );

  const slidePorLinhaInicio = $derived.by(() => {
    // eslint-disable-next-line svelte/prefer-svelte-reactivity -- Map local dentro de $derived.by; o derived já é reativo
    const m = new Map<number, { idx: number; numero: string; ativo: boolean }>();
    faixasVivasSlides.forEach((faixa, idx) => {
      const numero = editor.slides[idx]?.number ?? String(idx + 1).padStart(2, '0');
      m.set(faixa.inicio, { idx, numero, ativo: idx === editor.active });
    });
    return m;
  });

  const separadorPorLinha = $derived.by(() => {
    // eslint-disable-next-line svelte/prefer-svelte-reactivity -- Map local dentro de $derived.by; o derived já é reativo
    const m = new Map<number, { ativo: boolean }>();
    for (let i = 0; i < faixasVivasSlides.length - 1; i += 1) {
      const sep = faixasVivasSlides[i]!.brutoFim + 1;
      m.set(sep, { ativo: i === editor.active || i + 1 === editor.active });
    }
    return m;
  });

  const slidePopover = $derived(slidePopoverIdx !== null ? (editor.slides[slidePopoverIdx] ?? null) : null);

  function abrirPopoverSlide(idx: number, event: MouseEvent) {
    event.stopPropagation();
    if (slidePopoverIdx === idx) {
      slidePopoverIdx = null;
      return;
    }
    if (idx !== editor.active) onselectslide(idx);
    const btn = event.currentTarget as HTMLElement;
    const rect = btn.getBoundingClientRect();
    const popW = 296;
    const popH = 330;
    const left = Math.max(8, Math.min(rect.right - popW, window.innerWidth - popW - 8));
    const cabeAbaixo = rect.bottom + 6 + popH <= window.innerHeight - 8;
    const top = cabeAbaixo ? rect.bottom + 6 : Math.max(8, rect.top - popH - 6);
    popoverPos = { top, left };
    slidePopoverIdx = idx;
  }

  function fecharPopoverSlide() {
    slidePopoverIdx = null;
  }

  function escolherLayoutPopover(layout: LayoutKey) {
    if (slidePopoverIdx === null) return;
    if (slidePopoverIdx !== editor.active) onselectslide(slidePopoverIdx);
    editor.applyLayout(layout);
  }

  function escolherTransicaoPopover(transicao: SlideTransition | 'global') {
    const s = slidePopover;
    if (!s) return;
    if (transicao === 'global') editor.clearSlideMotion(s.id, 'transition');
    else editor.setSlideTransition(s.id, { transition: transicao });
  }

  function alternarTogglePopover(campo: 'hidden' | 'marked' | 'subslide' | 'semRotulos' | 'square') {
    const s = slidePopover;
    if (!s || slidePopoverIdx === null) return;
    if (slidePopoverIdx !== editor.active) onselectslide(slidePopoverIdx);
    if (campo === 'hidden') editor.setSlidesHidden([s.id], !s.hidden);
    else if (campo === 'marked') editor.setSlidesMarked([s.id], !s.marked);
    else if (campo === 'subslide' && slidePopoverIdx > 0) editor.setSlidesSubslide([s.id], !s.subslide);
    else if (campo === 'semRotulos') editor.toggleSemRotulos();
    else if (campo === 'square') editor.toggleSquare();
  }

  function aoClicarForaPopover(event: PointerEvent) {
    if (slidePopoverIdx === null) return;
    const alvo = event.target as Node | null;
    if (alvo && popoverEl?.contains(alvo)) return;
    if (alvo instanceof Element && alvo.closest('.md-slide-badge')) return;
    slidePopoverIdx = null;
  }

  function aoTeclarJanela(event: KeyboardEvent) {
    if (event.key === 'Escape' && slidePopoverIdx !== null) {
      slidePopoverIdx = null;
    }
  }

  const mapaDiagnosticosPorLinha = $derived(mapaDeDiagnosticosPorLinha(diagnosticos));

  function serializarDoEditor(modoAlvo: ModoMarkdown, manterScroll: boolean) {
    const ndjson = editor.paraNDJSON();
    const parsed = abrir(ndjson);
    if (!parsed.ok) return;
    const scrollAnterior = textareaEl?.scrollTop ?? 0;
    const res = deckParaMarkdown(parsed.deck, { modo: modoAlvo, idioma: idioma.atual });
    conteudo = abreviarImagensLocais(res.texto, imagensLocais);
    mapa = res.mapa;
    ultimoNdjsonVisto = ndjson;
    ultimoModoVisto = modoAlvo;
    estado = 'sincronizado';
    diagnosticos = [];
    if (manterScroll && textareaEl) {
      requestAnimationFrame(() => {
        if (textareaEl) {
          textareaEl.scrollTop = scrollAnterior;
          sincronizarScroll();
        }
      });
    }
  }

  // Palco / Undo / WebSocket -> Markdown (não sobrescreve durante digitação própria)
  $effect(() => {
    const ndjsonAtual = editor.paraNDJSON();
    const modoAtual = modo;
    if (ndjsonAtual === ultimoNdjsonVisto && modoAtual === ultimoModoVisto) return;
    serializarDoEditor(modoAtual, ultimoModoVisto === modoAtual);
  });

  // Seleção cruzada: clicar em bloco no palco rola o painel Markdown até a faixa dele (sem roubar foco)
  $effect(() => {
    const sel = editor.selectedBlock;
    if (!sel || !textareaEl) return;
    const key = `${sel.slideId}:${sel.blockId}`;
    if (key === ultimoBlocoSelecionadoKey) return;
    ultimoBlocoSelecionadoKey = key;
    if (document.activeElement === textareaEl) return;
    const faixaSlide = mapa.slides.find((s) => s.slideId === sel.slideId);
    const faixaBloco = faixaSlide?.blocos.find((b) => b.blockId === sel.blockId);
    if (faixaBloco) {
      rolarParaLinha(faixaBloco.linhaInicio, false);
    }
  });

  function sincronizarScroll() {
    if (!textareaEl) return;
    scrollTopEditor = textareaEl.scrollTop;
    if (gutterEl) gutterEl.scrollTop = textareaEl.scrollTop;
    if (backdropEl) backdropEl.scrollTop = textareaEl.scrollTop;
    if (badgesEl) badgesEl.scrollTop = textareaEl.scrollTop;
    if (highlightEl) {
      highlightEl.scrollTop = textareaEl.scrollTop;
      highlightEl.scrollLeft = textareaEl.scrollLeft;
    }
  }

  function rolarParaLinha(linha: number, focar: boolean) {
    if (!textareaEl) return;
    const linhaSegura = Math.max(1, Math.min(linha, totalLinhas));
    const estilo = getComputedStyle(textareaEl);
    const alturaLinha = parseFloat(estilo.lineHeight) || 20;
    textareaEl.scrollTop = Math.max(0, (linhaSegura - 3) * alturaLinha);
    sincronizarScroll();
    linhaDestacada = linhaSegura;
    clearTimeout(timerLinha);
    timerLinha = setTimeout(() => {
      linhaDestacada = null;
    }, 1600);
    if (focar) {
      const { inicio } = faixaDaLinhaNoTexto(conteudo, linhaSegura);
      textareaEl.focus();
      textareaEl.setSelectionRange(inicio, inicio);
    }
  }

  /** Rola até a linha do diagnóstico e põe o cursor nela. */
  function irParaLinhaDoDiagnostico(linha: number | undefined) {
    if (linha) rolarParaLinha(linha, true);
  }

  function linhaDoCursor(): number {
    if (!textareaEl) return 1;
    const antes = conteudo.slice(0, textareaEl.selectionStart);
    return antes.split('\n').length;
  }

  function irParaSlideDoCursor() {
    const linha = linhaDoCursor();
    let idx = faixasVivasSlides.findIndex((s) => linha >= s.brutoInicio && linha <= s.brutoFim);
    if (idx < 0 && faixasVivasSlides.length > 0) {
      // Se o cursor caiu diretamente na linha do separador `---` (ou no cabeçalho), escolhe o slide seguinte/mais próximo.
      idx = faixasVivasSlides.findIndex((s) => s.brutoInicio > linha);
      if (idx < 0) idx = faixasVivasSlides.length - 1;
    }
    if (idx >= 0 && idx < editor.slides.length && idx !== editor.active) {
      onselectslide(idx);
    }
  }

  function aplicarAgora(): boolean {
    clearTimeout(timerDebounce);
    const ndjsonAntes = editor.paraNDJSON();
    const parsed = abrir(ndjsonAntes);
    if (!parsed.ok) return false;

    const slideAntes = editor.slide;
    const snapAntes = slideAntes ? criarSnapshotBlocos(slideAntes.blocks) : null;

    const res = reconciliarMarkdownNoDeck(parsed.deck, restaurarImagensLocais(conteudo, imagensLocais), {
      modo,
      mapaAnterior: mapa,
      idioma: idioma.atual,
    });

    if (!res.ok) {
      estado = 'erro';
      diagnosticos = res.diagnosticos;
      return false;
    }

    diagnosticos = res.diagnosticos;
    if (res.ops.length > 0) {
      const aplicado = editor.aplicarTransacaoMarkdown(res.ops);
      if (!aplicado.ok) {
        estado = 'erro';
        diagnosticos = [{ nivel: 'erro', mensagem: aplicado.erro }];
        return false;
      }
      ultimoNdjsonVisto = editor.paraNDJSON();
      atualizarFaixasDoMapa();
      if (snapAntes) destacarAlteracoesNoPalco(snapAntes);
    } else {
      ultimoNdjsonVisto = ndjsonAntes;
    }

    estado = 'sincronizado';
    return true;
  }

  /** Atualiza as faixas do mapa com o deck reaplicado, sem tocar no texto digitado. */
  function atualizarFaixasDoMapa() {
    const parsed = abrir(ultimoNdjsonVisto);
    if (parsed.ok) {
      mapa = deckParaMarkdown(parsed.deck, { modo, idioma: idioma.atual }).mapa;
    }
  }

  /** Destaque suave no palco para os blocos que a reconciliação alterou. */
  function destacarAlteracoesNoPalco(snapAntes: ReturnType<typeof criarSnapshotBlocos>) {
    const slide = editor.slide;
    if (!slide) return;
    const alteracoes = detectarBlocosAlterados(snapAntes, slide.blocks);
    if (!alteracoes.length) return;
    limparHighlightAtual?.();
    clearTimeout(timerDestaque);
    requestAnimationFrame(() => {
      limparHighlightAtual = aplicarDestaqueTextoNoPalco(alteracoes);
      timerDestaque = setTimeout(() => {
        limparHighlightAtual?.();
        limparHighlightAtual = null;
      }, 1500);
    });
  }

  function atualizarAutocomplete() {
    if (!textareaEl) {
      gatilhoDir = null;
      return;
    }
    scrollTopEditor = textareaEl.scrollTop;
    const g = detectarGatilhoDiretiva(conteudo, textareaEl.selectionStart);
    gatilhoDir = g;
    indiceAuto = 0;
  }

  const topoAutocomplete = $derived.by(() => {
    if (!gatilhoDir || !opcoesAutocomplete.length) return 12;
    const el = textareaEl;
    const estilo = el ? getComputedStyle(el) : null;
    const alturaLinha = (estilo ? parseFloat(estilo.lineHeight) : NaN) || 20;
    const paddingTop = (estilo ? parseFloat(estilo.paddingTop) : NaN) || 12;
    const alturaVisivel = el?.clientHeight || 400;
    const alturaMenu = autoMenuEl?.offsetHeight || Math.min(248, opcoesAutocomplete.length * 42 + 12);
    const linhaTop = paddingTop + (gatilhoDir.linha - 1) * alturaLinha - scrollTopEditor;
    const abaixo = linhaTop + alturaLinha + 4;
    if (abaixo + alturaMenu <= alturaVisivel - 8) return Math.max(8, abaixo);
    const acima = linhaTop - alturaMenu - 4;
    if (acima >= 8) return acima;
    return Math.max(8, Math.min(abaixo, alturaVisivel - alturaMenu - 8));
  });

  function escolherTemplate(template: TemplateDiretivaMarkdown) {
    if (!gatilhoDir) return;
    const res = aplicarTemplateDiretiva(conteudo, gatilhoDir, template);
    conteudo = res.texto;
    gatilhoDir = null;
    void tick().then(() => {
      if (!textareaEl) return;
      textareaEl.focus();
      textareaEl.setSelectionRange(res.cursor, res.cursor);
      sincronizarScroll();
    });
    aoDigitar();
  }

  function alternarWordWrap() {
    wordWrap = !wordWrap;
    armazenamento.gravar(CHAVE_WRAP, String(wordWrap));
  }

  function abrirBusca(comSubstituir = false) {
    buscaAberta = true;
    mostrarSubstituir = comSubstituir || mostrarSubstituir;
    void tick().then(() => {
      buscaInputEl?.focus();
      buscaInputEl?.select();
    });
  }

  function irParaOcorrencia(delta: number) {
    const total = ocorrenciasBusca.length;
    if (!total || !textareaEl) return;
    const prox = (((indiceBusca + delta) % total) + total) % total;
    indiceBusca = prox;
    const alvo = ocorrenciasBusca[prox]!;
    const buscaFocada = document.activeElement === buscaInputEl;
    textareaEl.setSelectionRange(alvo.inicio, alvo.fim);
    if (!buscaFocada) textareaEl.focus({ preventScroll: true });
    const linha = conteudo.slice(0, alvo.inicio).split('\n').length;
    const estilo = getComputedStyle(textareaEl);
    const alturaLinha = parseFloat(estilo.lineHeight) || 20;
    textareaEl.scrollTop = Math.max(0, (linha - 4) * alturaLinha);
    sincronizarScroll();
  }

  function substituirAtual() {
    const total = ocorrenciasBusca.length;
    if (!total) return;
    const alvo = ocorrenciasBusca[indiceBusca % total]!;
    conteudo = `${conteudo.slice(0, alvo.inicio)}${termoSubstituir}${conteudo.slice(alvo.fim)}`;
    aoDigitar();
    void tick().then(() => irParaOcorrencia(0));
  }

  function substituirTodas() {
    if (!ocorrenciasBusca.length) return;
    let saida = '';
    let pos = 0;
    for (const oc of ocorrenciasBusca) {
      saida += conteudo.slice(pos, oc.inicio) + termoSubstituir;
      pos = oc.fim;
    }
    saida += conteudo.slice(pos);
    conteudo = saida;
    indiceBusca = 0;
    aoDigitar();
  }

  function pularSlide(delta: number) {
    const prox = Math.max(0, Math.min(editor.slides.length - 1, editor.active + delta));
    if (prox === editor.active) return;
    onselectslide(prox);
    const faixa = faixasVivasSlides[prox];
    if (faixa) rolarParaLinha(faixa.inicio, true);
  }

  async function inserirImagemArquivo(file: File) {
    const nomeProjeto = autossave.nome?.trim();
    if (!nomeProjeto) {
      editor.announcement = pt
        ? 'Salve ou abra um projeto antes de colar imagens.'
        : 'Open or save a project before pasting images.';
      return;
    }
    enviandoImagem = true;
    try {
      const arquivo = nomeArquivoImagemColada(file.type, file.name);
      await salvarImagemProjeto(nomeProjeto, arquivo, file);
      const pos = textareaEl?.selectionStart ?? conteudo.length;
      const alt = (file.name || 'imagem').replace(/\.[^.]+$/, '');
      const snippet = `![${alt}](imagens/${arquivo})`;
      conteudo = `${conteudo.slice(0, pos)}${snippet}${conteudo.slice(textareaEl?.selectionEnd ?? pos)}`;
      aoDigitar();
      void tick().then(() => {
        if (!textareaEl) return;
        const fim = pos + snippet.length;
        textareaEl.focus();
        textareaEl.setSelectionRange(fim, fim);
      });
    } catch (erro) {
      editor.announcement =
        erro instanceof Error ? erro.message : pt ? 'Falha ao enviar imagem.' : 'Failed to upload image.';
    } finally {
      enviandoImagem = false;
    }
  }

  function aoColar(event: ClipboardEvent) {
    const itens = event.clipboardData?.items;
    if (!itens) return;
    for (const item of itens) {
      if (item.type.startsWith('image/')) {
        const file = item.getAsFile();
        if (file) {
          event.preventDefault();
          void inserirImagemArquivo(file);
          return;
        }
      }
    }
  }

  function aoArrastarSobre(event: DragEvent) {
    if (event.dataTransfer?.types?.includes('Files')) {
      event.preventDefault();
      arrastandoImagem = true;
    }
  }

  function aoSoltar(event: DragEvent) {
    arrastandoImagem = false;
    const files = event.dataTransfer?.files;
    if (!files?.length) return;
    const img = Array.from(files).find((f) => f.type.startsWith('image/'));
    if (!img) return;
    event.preventDefault();
    void inserirImagemArquivo(img);
  }

  function aoDigitar() {
    atualizarAutocomplete();
    estado = 'aplicando';
    clearTimeout(timerDebounce);
    timerDebounce = setTimeout(() => {
      aplicarAgora();
    }, DEBOUNCE_MS);
  }

  function aoMoverCursor() {
    atualizarAutocomplete();
    if (seguirCursor) irParaSlideDoCursor();
  }

  function trocarModo(novoModo: ModoMarkdown) {
    if (novoModo === modo) return;
    // Aplica pendência válida antes de alternar modo
    if (estado === 'aplicando') aplicarAgora();
    onchangemodo(novoModo);
    requestAnimationFrame(() => {
      const faixa = mapa.slides.find((s) => s.slideId === editor.slide?.id);
      if (faixa) rolarParaLinha(faixa.linhaInicio, false);
    });
  }

  function alternarSeguirCursor() {
    seguirCursor = !seguirCursor;
    armazenamento.gravar(CHAVE_SEGUIR, String(seguirCursor));
    if (seguirCursor) irParaSlideDoCursor();
  }

  function aoTeclar(event: KeyboardEvent) {
    const mod = event.ctrlKey || event.metaKey;
    const key = event.key.toLowerCase();

    // Navegação no menu de autocomplete (::: ou /)
    if (gatilhoDir && opcoesAutocomplete.length > 0) {
      if (event.key === 'ArrowDown') {
        event.preventDefault();
        indiceAuto = (indiceAuto + 1) % opcoesAutocomplete.length;
        return;
      }
      if (event.key === 'ArrowUp') {
        event.preventDefault();
        indiceAuto = (indiceAuto - 1 + opcoesAutocomplete.length) % opcoesAutocomplete.length;
        return;
      }
      if (event.key === 'Enter' || event.key === 'Tab') {
        event.preventDefault();
        escolherTemplate(opcoesAutocomplete[indiceAuto]!);
        return;
      }
      if (event.key === 'Escape') {
        event.preventDefault();
        gatilhoDir = null;
        return;
      }
    }

    // Salvar (Ctrl/Cmd+S)
    if (mod && key === 's') {
      event.preventDefault();
      if (aplicarAgora()) void autossave.forcarSalvar();
      return;
    }

    // Buscar (Ctrl/Cmd+F) e Substituir (Ctrl/Cmd+H)
    if (mod && key === 'f') {
      event.preventDefault();
      abrirBusca(false);
      return;
    }
    if (mod && key === 'h') {
      event.preventDefault();
      abrirBusca(true);
      return;
    }

    // Novo slide abaixo (Ctrl/Cmd+Enter)
    if (mod && event.key === 'Enter' && textareaEl) {
      event.preventDefault();
      const res = inserirNovoSlideAbaixo(conteudo, textareaEl.selectionStart, faixasVivasSlides);
      conteudo = res.texto;
      void tick().then(() => {
        if (!textareaEl) return;
        textareaEl.focus();
        textareaEl.setSelectionRange(res.cursor, res.cursor);
        sincronizarScroll();
      });
      aoDigitar();
      return;
    }

    // Pular slide anterior / próximo (Alt+↑ / Alt+↓)
    if (event.altKey && (event.key === 'ArrowUp' || event.key === 'ArrowDown')) {
      event.preventDefault();
      pularSlide(event.key === 'ArrowDown' ? 1 : -1);
      return;
    }

    // Formatação inline (Ctrl/Cmd+B, I, M, E)
    if (mod && textareaEl && (key === 'b' || key === 'i' || key === 'm' || key === 'e')) {
      event.preventDefault();
      const marca = key === 'b' ? '**' : key === 'i' ? '*' : key === 'm' ? '$' : '`';
      const res = envolverSelecaoMarkdown(conteudo, textareaEl.selectionStart, textareaEl.selectionEnd, marca);
      conteudo = res.texto;
      void tick().then(() => {
        if (!textareaEl) return;
        textareaEl.focus();
        textareaEl.setSelectionRange(res.selecaoInicio, res.selecaoFim);
      });
      aoDigitar();
      return;
    }

    // Auto-fechamento ao pressionar Enter em :::tipo, $$ ou ```
    if (
      event.key === 'Enter' &&
      !event.shiftKey &&
      !mod &&
      textareaEl &&
      textareaEl.selectionStart === textareaEl.selectionEnd
    ) {
      const auto = autoFecharAoEnter(conteudo, textareaEl.selectionStart);
      if (auto) {
        event.preventDefault();
        conteudo = auto.texto;
        void tick().then(() => {
          if (!textareaEl) return;
          textareaEl.setSelectionRange(auto.cursor, auto.cursor);
          sincronizarScroll();
        });
        aoDigitar();
        return;
      }
    }

    if (event.key === 'Tab' && textareaEl) {
      event.preventDefault();
      const { texto, cursor } = indentarSelecaoComEspacos(conteudo, textareaEl.selectionStart, textareaEl.selectionEnd);
      conteudo = texto;
      requestAnimationFrame(() => {
        if (textareaEl) {
          textareaEl.selectionStart = textareaEl.selectionEnd = cursor;
        }
      });
      aoDigitar();
    }
  }

  onDestroy(() => {
    clearTimeout(timerDebounce);
    if (estado === 'aplicando') aplicarAgora();
    clearTimeout(timerDestaque);
    clearTimeout(timerLinha);
    limparHighlightAtual?.();
    limparDestaqueTextoNoPalco();
  });
</script>

<svelte:window onpointerdown={aoClicarForaPopover} onkeydown={aoTeclarJanela} />

<aside class="painel-markdown" aria-label={t('markdown.panelLabel')}>
  <header class="md-header">
    <div class="md-mode-group" role="group" aria-label={t('markdown.panelLabel')}>
      <button
        type="button"
        class="md-mode-btn"
        class:is-active={modo === 'limpo'}
        aria-pressed={modo === 'limpo'}
        onclick={() => trocarModo('limpo')}
      >
        {t('markdown.modeClean')}
      </button>
      <button
        type="button"
        class="md-mode-btn"
        class:is-active={modo === 'completo'}
        aria-pressed={modo === 'completo'}
        onclick={() => trocarModo('completo')}
      >
        {t('markdown.modeFull')}
      </button>
    </div>

    <div class="md-status-wrap">
      {#if erros.length > 0}
        <button
          type="button"
          class="md-status-pill is-error"
          onclick={() => irParaLinhaDoDiagnostico(erros[0]?.linha)}
          title={erros[0]?.mensagem}
        >
          {t('markdown.errors', { count: erros.length })}
        </button>
      {:else if avisos.length > 0}
        <button
          type="button"
          class="md-status-pill is-warning"
          onclick={() => irParaLinhaDoDiagnostico(avisos[0]?.linha)}
          title={avisos[0]?.mensagem}
        >
          {t('markdown.warnings', { count: avisos.length })}
        </button>
      {:else if estado === 'aplicando'}
        <span class="md-status-pill is-applying">{t('markdown.applying')}</span>
      {:else}
        <span class="md-status-pill is-ok">{t('markdown.synced')}</span>
      {/if}

      <button
        type="button"
        class="md-icon-btn"
        class:is-active={wordWrap}
        aria-pressed={wordWrap}
        onclick={alternarWordWrap}
        title={pt ? 'Quebra automática de linha' : 'Toggle word wrap'}
        aria-label={pt ? 'Quebra automática de linha' : 'Toggle word wrap'}
      >
        <Icon name="wrap-text" />
      </button>
      <button
        type="button"
        class="md-icon-btn"
        class:is-active={buscaAberta}
        aria-pressed={buscaAberta}
        onclick={() => {
          if (buscaAberta) buscaAberta = false;
          else abrirBusca(false);
        }}
        title={pt ? 'Buscar e substituir (Ctrl/Cmd+F)' : 'Find and replace (Ctrl/Cmd+F)'}
        aria-label={pt ? 'Buscar no Markdown' : 'Find in Markdown'}
      >
        <svg
          viewBox="0 0 16 16"
          fill="none"
          stroke="currentColor"
          stroke-width="1.6"
          width="15"
          height="15"
          aria-hidden="true"
        >
          <circle cx="7" cy="7" r="4.5" />
          <path d="M10.5 10.5L14 14" stroke-linecap="round" />
        </svg>
      </button>
      <button
        type="button"
        class="md-icon-btn"
        class:is-active={seguirCursor}
        aria-pressed={seguirCursor}
        onclick={alternarSeguirCursor}
        title={t('markdown.followCursor')}
      >
        <Icon name="highlight" />
      </button>
      <button type="button" class="md-icon-btn" onclick={irParaSlideDoCursor} title={t('markdown.goToSlide')}>
        <Icon name="chevron-right" />
      </button>
      <button
        type="button"
        class="md-icon-btn"
        onclick={onclose}
        title={t('markdown.close')}
        aria-label={t('markdown.close')}
      >
        <Icon name="close" />
      </button>
    </div>
  </header>

  {#if buscaAberta}
    <div class="md-find-bar" role="search">
      <div class="md-find-row">
        <button
          type="button"
          class="md-find-btn"
          title={pt ? 'Mostrar/ocultar substituir (Ctrl/Cmd+H)' : 'Toggle replace (Ctrl/Cmd+H)'}
          onclick={() => {
            mostrarSubstituir = !mostrarSubstituir;
          }}
        >
          {mostrarSubstituir ? '▾' : '▸'}
        </button>
        <input
          bind:this={buscaInputEl}
          type="search"
          class="md-find-input"
          bind:value={termoBusca}
          placeholder={pt ? 'Buscar no Markdown…' : 'Find in Markdown…'}
          oninput={() => {
            indiceBusca = 0;
          }}
          onkeydown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              irParaOcorrencia(e.shiftKey ? -1 : 1);
            } else if (e.key === 'Escape') {
              e.preventDefault();
              buscaAberta = false;
              textareaEl?.focus();
            }
          }}
        />
        <span class="md-find-count">
          {termoBusca.trim()
            ? ocorrenciasBusca.length
              ? `${(indiceBusca % ocorrenciasBusca.length) + 1}/${ocorrenciasBusca.length}`
              : '0/0'
            : ''}
        </span>
        <button
          type="button"
          class="md-find-btn"
          disabled={!ocorrenciasBusca.length}
          onclick={() => irParaOcorrencia(-1)}
        >
          ↑
        </button>
        <button
          type="button"
          class="md-find-btn"
          disabled={!ocorrenciasBusca.length}
          onclick={() => irParaOcorrencia(1)}
        >
          ↓
        </button>
        <button
          type="button"
          class="md-find-btn"
          aria-label={pt ? 'Fechar busca' : 'Close find'}
          onclick={() => {
            buscaAberta = false;
            textareaEl?.focus();
          }}
        >
          ✕
        </button>
      </div>
      {#if mostrarSubstituir}
        <div class="md-find-row">
          <input
            type="text"
            class="md-find-input"
            bind:value={termoSubstituir}
            placeholder={pt ? 'Substituir por…' : 'Replace with…'}
            onkeydown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                substituirAtual();
              } else if (e.key === 'Escape') {
                e.preventDefault();
                buscaAberta = false;
                textareaEl?.focus();
              }
            }}
          />
          <button type="button" class="md-find-btn" disabled={!ocorrenciasBusca.length} onclick={substituirAtual}>
            {pt ? 'Substituir' : 'Replace'}
          </button>
          <button type="button" class="md-find-btn" disabled={!ocorrenciasBusca.length} onclick={substituirTodas}>
            {pt ? 'Todas' : 'All'}
          </button>
        </div>
      {/if}
    </div>
  {/if}

  <div
    class="md-editor-body"
    role="presentation"
    class:is-dropping={arrastandoImagem}
    ondragover={aoArrastarSobre}
    ondragleave={() => {
      arrastandoImagem = false;
    }}
    ondrop={aoSoltar}
  >
    <div class="md-gutter" bind:this={gutterEl} aria-hidden="true">
      {#each Array(totalLinhas) as _, i (i)}
        {@const num = i + 1}
        {@const nivel = mapaDiagnosticosPorLinha.get(num)}
        {@const noSlide = Boolean(
          faixaSlideAtivo && num >= faixaSlideAtivo.linhaInicio && num <= faixaSlideAtivo.linhaFim,
        )}
        {@const inicioSlide = Boolean(faixaSlideAtivo && num === faixaSlideAtivo.linhaInicio)}
        {@const fimSlide = Boolean(faixaSlideAtivo && num === faixaSlideAtivo.linhaFim)}
        <div
          class="md-gutter-line"
          style:height={mapaLinhasVisuais ? `${(mapaLinhasVisuais.alturas[i] ?? 1) * 20}px` : undefined}
          class:is-active-slide={noSlide}
          class:is-dimmed={Boolean(faixaSlideAtivo && !noSlide)}
          class:is-slide-start={inicioSlide}
          class:is-slide-end={fimSlide}
          class:is-error={nivel === 'erro'}
          class:is-warning={nivel === 'aviso'}
          class:is-flash={linhaDestacada === num}
        >
          {num}
        </div>
      {/each}
    </div>
    <div class="md-editor-surface">
      <div class="md-backdrop" bind:this={backdropEl} aria-hidden="true">
        {#each Array(totalLinhas) as _, i (i)}
          {@const num = i + 1}
          {@const nivel = mapaDiagnosticosPorLinha.get(num)}
          {@const noSlide = Boolean(
            faixaSlideAtivo && num >= faixaSlideAtivo.linhaInicio && num <= faixaSlideAtivo.linhaFim,
          )}
          {@const inicioSlide = Boolean(faixaSlideAtivo && num === faixaSlideAtivo.linhaInicio)}
          {@const fimSlide = Boolean(faixaSlideAtivo && num === faixaSlideAtivo.linhaFim)}
          {@const etiquetaSlide = slidePorLinhaInicio.get(num)}
          {@const sepSlide = separadorPorLinha.get(num)}
          {@const blocoLinha = blocosPorLinha.get(num)}
          <div
            class="md-backdrop-line syn-blk-band"
            style:height={mapaLinhasVisuais ? `${(mapaLinhasVisuais.alturas[i] ?? 1) * 20}px` : undefined}
            data-blk-tipo={blocoLinha?.tipo}
            class:is-blk-start={blocoLinha?.inicio}
            class:is-blk-end={blocoLinha?.fim}
            class:is-active-slide={noSlide}
            class:is-dimmed={Boolean(faixaSlideAtivo && !noSlide && !sepSlide)}
            class:is-slide-start={inicioSlide}
            class:is-slide-end={fimSlide}
            class:is-other-slide-start={Boolean(etiquetaSlide && !etiquetaSlide.ativo)}
            class:is-error={nivel === 'erro'}
            class:is-warning={nivel === 'aviso'}
            class:is-flash={linhaDestacada === num}
          >
            {#if !etiquetaSlide && blocoLinha?.inicio && (!faixaSlideAtivo || noSlide)}
              <span class="syn-blk-label"><i></i>{blocoLinha.rotulo}</span>
            {/if}
          </div>
        {/each}
      </div>
      <pre
        bind:this={highlightEl}
        class="md-highlight-layer"
        class:is-wrapped={wordWrap}
        aria-hidden="true"><!-- eslint-disable svelte/no-at-html-tags -- HTML do destaque Markdown; texto escapado por escaparHtml -->{@html htmlDestacado}<!-- eslint-enable svelte/no-at-html-tags --></pre>
      <textarea
        bind:this={textareaEl}
        bind:value={conteudo}
        class="md-textarea"
        class:is-wrapped={wordWrap}
        wrap={wordWrap ? 'soft' : 'off'}
        spellcheck="false"
        autocomplete="off"
        autocapitalize="off"
        aria-label={t('markdown.panelLabel')}
        oninput={aoDigitar}
        onscroll={sincronizarScroll}
        onkeydown={aoTeclar}
        onpaste={aoColar}
        onclick={aoMoverCursor}
        onkeyup={aoMoverCursor}></textarea>

      {#if gatilhoDir && opcoesAutocomplete.length > 0}
        <div
          bind:this={autoMenuEl}
          class="md-autocomplete"
          style:top={`${topoAutocomplete}px`}
          role="listbox"
          aria-label={pt ? 'Inserir bloco nuwell' : 'Insert nuwell block'}
        >
          {#each opcoesAutocomplete as item, idx (item.id)}
            <button
              type="button"
              role="option"
              aria-selected={idx === indiceAuto}
              class="md-auto-item"
              class:is-selected={idx === indiceAuto}
              onmousedown={(e) => {
                e.preventDefault();
                escolherTemplate(item);
              }}
            >
              <span class="md-auto-dot" data-blk-tipo={item.tipo}></span>
              <span class="md-auto-copy">
                <strong>{pt ? item.nomePt : item.nomeEn}</strong>
                <small>{pt ? item.descPt : item.descEn}</small>
              </span>
              <code class="md-auto-id">:::{item.id}</code>
            </button>
          {/each}
        </div>
      {/if}

      {#if arrastandoImagem || enviandoImagem}
        <div class="md-drop-hint" aria-live="polite">
          {enviandoImagem
            ? pt
              ? 'Enviando imagem…'
              : 'Uploading image…'
            : pt
              ? 'Solte a imagem para inserir no Markdown'
              : 'Drop image to insert into Markdown'}
        </div>
      {/if}
      <div class="md-badges-layer" bind:this={badgesEl}>
        <div class="md-badges-canvas" style:height={`${(mapaLinhasVisuais?.totalVisuais ?? totalLinhas) * 20}px`}>
          {#each faixasVivasSlides as faixa, idx (idx)}
            {@const slideItem = editor.slides[idx]}
            {@const numero = slideItem?.number ?? String(idx + 1).padStart(2, '0')}
            {@const temCustom = Boolean(slideItem?.motion?.transition || slideItem?.hidden || slideItem?.subslide)}
            {@const linhaVisualInicio = mapaLinhasVisuais?.deslocamentos[faixa.inicio - 1] ?? faixa.inicio - 1}
            <button
              type="button"
              class="md-slide-badge"
              class:is-active={idx === editor.active}
              class:is-open={slidePopoverIdx === idx}
              style:top={`${linhaVisualInicio * 20 + 1}px`}
              aria-haspopup="dialog"
              aria-expanded={slidePopoverIdx === idx}
              title={pt
                ? `Configurar Slide ${numero} (layout, transição e opções)`
                : `Configure Slide ${numero} (layout, transition & options)`}
              onclick={(e) => abrirPopoverSlide(idx, e)}
            >
              <span>Slide {numero}</span>
              {#if temCustom}<i class="md-badge-dot" aria-hidden="true"></i>{/if}
              <span class="md-badge-caret" aria-hidden="true">▾</span>
            </button>
          {/each}
        </div>
      </div>
    </div>
  </div>

  {#if slidePopover && slidePopoverIdx !== null}
    <div
      class="md-slide-popover"
      bind:this={popoverEl}
      role="dialog"
      aria-label={pt
        ? `Opções rápidas do Slide ${slidePopover.number}`
        : `Quick options for Slide ${slidePopover.number}`}
      style:top={`${popoverPos.top}px`}
      style:left={`${popoverPos.left}px`}
    >
      <div class="md-pop-head">
        <strong>Slide {slidePopover.number}</strong>
        <button type="button" class="md-pop-close" aria-label={pt ? 'Fechar' : 'Close'} onclick={fecharPopoverSlide}>
          ×
        </button>
      </div>

      <div class="md-pop-group">
        <span class="md-pop-label">{pt ? 'Layout' : 'Layout'}</span>
        <div class="md-pop-grid">
          {#each LAYOUTS_RAPIDOS as item (item.key)}
            <button
              type="button"
              class="md-pop-chip"
              class:is-selected={slidePopover.layout === item.key}
              onclick={() => escolherLayoutPopover(item.key)}
            >
              {pt ? item.pt : item.en}
            </button>
          {/each}
        </div>
      </div>

      <div class="md-pop-group">
        <span class="md-pop-label">{pt ? 'Transição deste slide' : 'Slide transition'}</span>
        <div class="md-pop-chips">
          <button
            type="button"
            class="md-pop-chip"
            class:is-selected={!slidePopover.motion?.transition}
            onclick={() => escolherTransicaoPopover('global')}
          >
            {pt ? 'Global' : 'Global'}
          </button>
          {#each TRANSITIONS as tr (tr.id)}
            <button
              type="button"
              class="md-pop-chip"
              class:is-selected={slidePopover.motion?.transition?.transition === tr.id}
              onclick={() => escolherTransicaoPopover(tr.id)}
            >
              {tr.label}
            </button>
          {/each}
        </div>
      </div>

      <div class="md-pop-group">
        <span class="md-pop-label">{pt ? 'Atalhos' : 'Quick toggles'}</span>
        <div class="md-pop-chips">
          <button
            type="button"
            class="md-pop-chip"
            class:is-selected={Boolean(slidePopover.hidden)}
            onclick={() => alternarTogglePopover('hidden')}
          >
            {pt ? 'Oculto' : 'Hidden'}
          </button>
          <button
            type="button"
            class="md-pop-chip"
            class:is-selected={Boolean(slidePopover.marked)}
            onclick={() => alternarTogglePopover('marked')}
          >
            {pt ? 'Marcado' : 'Marked'}
          </button>
          <button
            type="button"
            class="md-pop-chip"
            class:is-selected={Boolean(slidePopover.subslide)}
            disabled={slidePopoverIdx === 0}
            onclick={() => alternarTogglePopover('subslide')}
          >
            Subslide
          </button>
          <button
            type="button"
            class="md-pop-chip"
            class:is-selected={Boolean(slidePopover.semRotulos)}
            onclick={() => alternarTogglePopover('semRotulos')}
          >
            {pt ? 'Sem rótulos' : 'No labels'}
          </button>
          <button
            type="button"
            class="md-pop-chip"
            class:is-selected={Boolean(slidePopover.square)}
            onclick={() => alternarTogglePopover('square')}
          >
            {pt ? 'Cantos retos' : 'Square'}
          </button>
        </div>
      </div>

      {#if onopensettings}
        <div class="md-pop-foot">
          <button
            type="button"
            class="md-pop-more"
            onclick={() => {
              fecharPopoverSlide();
              onopensettings?.();
            }}
          >
            {pt ? 'Todas as configurações do slide…' : 'All slide settings…'}
          </button>
        </div>
      {/if}
    </div>
  {/if}

  {#if diagnosticos.length > 0}
    <div class="md-diagnostics" role="alert">
      <!-- diagnósticos não têm id; a ordem da lista é a identidade -->
      {#each diagnosticos.slice(0, 4) as diag, index (index)}
        <button
          type="button"
          class="md-diag-row"
          class:is-error={diag.nivel === 'erro'}
          onclick={() => irParaLinhaDoDiagnostico(diag.linha)}
        >
          {#if diag.linha}
            <span class="md-diag-line">{t('markdown.line', { line: diag.linha })}</span>
          {/if}
          <span class="md-diag-msg">{diag.mensagem}</span>
        </button>
      {/each}
    </div>
  {/if}
</aside>

<style>
  .painel-markdown {
    display: flex;
    flex-direction: column;
    height: 100%;
    min-width: 0;
    min-height: 0;
    background: var(--panel);
    border-right: 1px solid var(--line);
    overflow: hidden;
  }

  .md-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    padding: 8px 12px;
    border-bottom: 1px solid var(--line-soft);
    background: var(--surface-sunken);
    flex-wrap: wrap;
  }

  .md-mode-group {
    display: inline-flex;
    align-items: center;
    padding: 4px;
    border-radius: 8px;
    background: var(--panel);
    border: 1px solid var(--line);
    gap: 4px;
  }

  .md-mode-btn {
    min-height: 28px;
    padding: 0 8px;
    border: 0;
    border-radius: 4px;
    background: transparent;
    color: var(--muted);
    font-size: 12px;
    font-weight: 500;
    cursor: pointer;
    transition:
      background var(--motion-fast) var(--motion-ease),
      color var(--motion-fast) var(--motion-ease);
  }

  .md-mode-btn:hover:not(.is-active) {
    background: var(--surface-hover);
    color: var(--ink);
  }

  .md-mode-btn:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
  }

  .md-mode-btn.is-active {
    background: var(--selected);
    color: var(--accent);
    font-weight: 600;
  }

  .md-status-wrap {
    display: flex;
    align-items: center;
    gap: 4px;
  }

  .md-status-pill {
    display: inline-flex;
    align-items: center;
    min-height: 24px;
    padding: 0 8px;
    border-radius: 6px;
    border: 0;
    font-size: 12px;
    font-weight: 500;
    white-space: nowrap;
  }

  .md-status-pill.is-ok {
    background: var(--surface-hover);
    color: var(--muted);
  }

  .md-status-pill.is-applying {
    background: var(--selected);
    color: var(--accent);
  }

  .md-status-pill.is-error {
    background: color-mix(in srgb, var(--danger) 14%, transparent);
    color: var(--danger);
    cursor: pointer;
  }

  .md-status-pill.is-warning {
    background: color-mix(in srgb, var(--warning) 14%, transparent);
    color: var(--warning);
    cursor: pointer;
  }

  .md-icon-btn {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 28px;
    height: 28px;
    min-height: 28px;
    padding: 0;
    border: 1px solid transparent;
    border-radius: 6px;
    background: transparent;
    color: var(--muted);
    cursor: pointer;
    transition:
      background var(--motion-fast) var(--motion-ease),
      color var(--motion-fast) var(--motion-ease),
      border-color var(--motion-fast) var(--motion-ease);
  }

  .md-icon-btn:hover {
    background: var(--surface-hover);
    color: var(--ink);
  }

  .md-icon-btn:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
  }

  .md-icon-btn.is-active {
    border-color: var(--accent);
    background: var(--selected);
    color: var(--accent);
  }

  .md-editor-body {
    flex: 1;
    min-height: 0;
    display: grid;
    grid-template-columns: 44px minmax(0, 1fr);
    overflow: hidden;
    background: var(--panel);
  }

  .md-gutter {
    padding: 12px 0;
    overflow: hidden;
    background: var(--surface-sunken);
    border-right: 1px solid var(--line-soft);
    user-select: none;
    font-family: var(--font-mono, ui-monospace, SFMono-Regular, Menlo, monospace);
    font-size: 12px;
    line-height: 20px;
    font-variant-numeric: tabular-nums;
    color: var(--muted);
    text-align: right;
  }

  .md-gutter-line {
    padding: 0 8px 0 4px;
    height: 20px;
    box-sizing: border-box;
    border-left: 3px solid transparent;
  }

  .md-gutter-line.is-active-slide {
    border-left-color: var(--accent);
    color: var(--accent);
    font-weight: 600;
    background: color-mix(in srgb, var(--accent) 18%, transparent);
  }

  .md-gutter-line.is-slide-start {
    box-shadow: inset 0 1px 0 color-mix(in srgb, var(--accent) 38%, transparent);
  }

  .md-gutter-line.is-slide-end {
    box-shadow: inset 0 -1px 0 color-mix(in srgb, var(--accent) 38%, transparent);
  }

  .md-gutter-line.is-slide-start.is-slide-end {
    box-shadow:
      inset 0 1px 0 color-mix(in srgb, var(--accent) 38%, transparent),
      inset 0 -1px 0 color-mix(in srgb, var(--accent) 38%, transparent);
  }

  .md-gutter-line.is-dimmed {
    opacity: 0.42;
  }

  .md-gutter-line.is-error {
    border-left-color: var(--danger);
    color: var(--danger);
    background: color-mix(in srgb, var(--danger) 18%, transparent);
    font-weight: 600;
  }

  .md-gutter-line.is-warning {
    border-left-color: var(--warning);
    color: var(--warning);
    background: color-mix(in srgb, var(--warning) 14%, transparent);
  }

  .md-gutter-line.is-flash {
    background: color-mix(in srgb, var(--accent) 30%, transparent);
  }

  .md-editor-surface {
    position: relative;
    min-width: 0;
    min-height: 0;
    height: 100%;
    overflow: hidden;
  }

  .md-backdrop {
    position: absolute;
    inset: 0;
    padding: 12px 0;
    overflow: hidden;
    pointer-events: none;
    user-select: none;
    box-sizing: border-box;
  }

  .md-backdrop-line {
    position: relative;
    height: 20px;
    margin: 0 8px;
    box-sizing: border-box;
  }

  .md-backdrop-line.is-active-slide:not([data-blk-tipo]) {
    background: color-mix(in srgb, var(--accent) 3%, transparent);
  }

  .md-backdrop-line.is-slide-start {
    box-shadow: inset 0 1px 0 color-mix(in srgb, var(--accent) 22%, transparent);
  }

  .md-backdrop-line.is-slide-end {
    box-shadow: inset 0 -1px 0 color-mix(in srgb, var(--accent) 22%, transparent);
  }

  .md-backdrop-line.is-slide-start.is-slide-end {
    box-shadow:
      inset 0 1px 0 color-mix(in srgb, var(--accent) 32%, transparent),
      inset 0 -1px 0 color-mix(in srgb, var(--accent) 32%, transparent);
  }

  .md-backdrop-line.is-error {
    background: color-mix(in srgb, var(--danger) 14%, transparent);
  }

  .md-backdrop-line.is-warning {
    background: color-mix(in srgb, var(--warning) 12%, transparent);
  }

  .md-backdrop-line.is-flash {
    background: color-mix(in srgb, var(--accent) 22%, transparent);
  }

  .md-backdrop-line.is-other-slide-start {
    box-shadow: inset 0 1px 0 var(--line-soft);
  }

  .md-badges-layer {
    position: absolute;
    inset: 0;
    padding: 12px 0;
    overflow: hidden;
    pointer-events: none;
    z-index: var(--layer-menu-inline);
    box-sizing: border-box;
  }

  .md-badges-canvas {
    position: relative;
    width: 100%;
    pointer-events: none;
  }

  .md-slide-badge {
    position: absolute;
    right: 12px;
    padding: 0 7px;
    height: 18px;
    min-height: 18px;
    line-height: 16px;
    border-radius: 4px;
    background: var(--surface-sunken);
    border: 1px solid var(--line);
    color: var(--muted);
    font-family: var(--font-ui);
    font-size: var(--font-size-xs);
    font-weight: 500;
    font-variant-numeric: tabular-nums;
    letter-spacing: 0.01em;
    display: inline-flex;
    align-items: center;
    gap: 4px;
    pointer-events: auto;
    cursor: pointer;
    transition:
      background 120ms ease,
      border-color 120ms ease,
      color 120ms ease;
  }

  .md-slide-badge:hover,
  .md-slide-badge.is-open {
    background: color-mix(in srgb, var(--accent) 14%, var(--panel));
    border-color: color-mix(in srgb, var(--accent) 45%, transparent);
    color: var(--accent);
  }

  .md-slide-badge.is-active {
    background: color-mix(in srgb, var(--accent) 18%, var(--panel));
    border-color: color-mix(in srgb, var(--accent) 45%, transparent);
    color: var(--accent);
    font-weight: 600;
  }

  .md-badge-dot {
    width: 5px;
    height: 5px;
    border-radius: 50%;
    background: var(--accent);
    flex-shrink: 0;
  }

  .md-badge-caret {
    font-size: 9px;
    opacity: 0.72;
  }

  .md-slide-popover {
    position: fixed;
    z-index: var(--layer-menu);
    width: 296px;
    padding: 10px 12px;
    border-radius: var(--radius-md);
    background: var(--panel);
    border: 1px solid var(--line-strong);
    box-shadow: 0 12px 32px rgb(0 0 0 / 22%);
    display: flex;
    flex-direction: column;
    gap: 10px;
    color: var(--ink);
  }

  .md-pop-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    font-size: var(--font-size-sm);
    padding-bottom: 6px;
    border-bottom: 1px solid var(--line-soft);
  }

  .md-pop-close {
    width: 22px;
    height: 22px;
    min-height: 22px;
    padding: 0;
    border: 0;
    border-radius: var(--radius-xs);
    background: transparent;
    color: var(--muted);
    font-size: 15px;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    cursor: pointer;
  }

  .md-pop-close:hover {
    background: var(--surface-hover);
    color: var(--ink);
  }

  .md-pop-group {
    display: flex;
    flex-direction: column;
    gap: 5px;
  }

  .md-pop-label {
    font-size: var(--font-size-2xs);
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.05em;
    color: var(--muted);
  }

  .md-pop-grid {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 4px;
  }

  .md-pop-chips {
    display: flex;
    flex-wrap: wrap;
    gap: 4px;
  }

  .md-pop-chip {
    min-height: 25px;
    padding: 2px 8px;
    border: 1px solid var(--line);
    border-radius: var(--radius-xs);
    background: var(--surface-sunken);
    color: var(--ink);
    font-size: var(--font-size-xs);
    font-weight: 500;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    cursor: pointer;
  }

  .md-pop-chip:hover:not(:disabled) {
    border-color: var(--accent);
    color: var(--accent);
  }

  .md-pop-chip.is-selected {
    background: color-mix(in srgb, var(--accent) 16%, var(--panel));
    border-color: var(--accent);
    color: var(--accent);
    font-weight: 600;
  }

  .md-pop-chip:disabled {
    opacity: 0.42;
    cursor: not-allowed;
  }

  .md-pop-foot {
    padding-top: 6px;
    border-top: 1px solid var(--line-soft);
  }

  .md-pop-more {
    width: 100%;
    min-height: 28px;
    padding: 4px 8px;
    border: 0;
    border-radius: var(--radius-xs);
    background: transparent;
    color: var(--accent);
    font-size: var(--font-size-xs);
    font-weight: 600;
    display: flex;
    align-items: center;
    justify-content: flex-start;
    text-align: left;
    cursor: pointer;
  }

  .md-pop-more:hover {
    background: var(--surface-hover);
  }

  .md-highlight-layer {
    position: absolute;
    inset: 0;
    margin: 0;
    padding: 12px 16px;
    border: 0;
    background: transparent;
    color: var(--ink);
    font-family: var(--font-mono, ui-monospace, SFMono-Regular, Menlo, monospace);
    font-size: 13px;
    line-height: 20px;
    tab-size: 2;
    white-space: pre;
    overflow: hidden;
    pointer-events: none;
    user-select: none;
    box-sizing: border-box;
  }

  .md-textarea {
    position: relative;
    width: 100%;
    height: 100%;
    padding: 12px 16px;
    border: 0;
    outline: none;
    resize: none;
    background: transparent;
    color: transparent;
    -webkit-text-fill-color: transparent;
    caret-color: var(--ink);
    font-family: var(--font-mono, ui-monospace, SFMono-Regular, Menlo, monospace);
    font-size: 13px;
    line-height: 20px;
    tab-size: 2;
    white-space: pre;
    overflow: auto;
    box-sizing: border-box;
  }

  .md-textarea::selection {
    background: color-mix(in srgb, var(--accent) 26%, transparent);
    -webkit-text-fill-color: var(--ink);
  }

  .md-highlight-layer.is-wrapped,
  .md-textarea.is-wrapped {
    white-space: pre-wrap;
    overflow-wrap: break-word;
  }

  .md-find-bar {
    display: flex;
    flex-direction: column;
    gap: 6px;
    padding: 6px 10px;
    border-bottom: 1px solid var(--line-soft);
    background: var(--surface-sunken);
    flex-shrink: 0;
  }

  .md-find-row {
    display: flex;
    align-items: center;
    gap: 5px;
  }

  .md-find-input {
    flex: 1;
    min-width: 0;
    height: 26px;
    padding: 0 8px;
    border: 1px solid var(--line);
    border-radius: 6px;
    background: var(--panel);
    color: var(--ink);
    font-family: var(--font-mono);
    font-size: 12px;
  }

  .md-find-input:focus {
    outline: none;
    border-color: var(--accent);
  }

  .md-find-count {
    font-size: 11px;
    font-variant-numeric: tabular-nums;
    color: var(--muted);
    min-width: 30px;
    text-align: center;
  }

  .md-find-btn {
    min-height: 24px;
    padding: 0 7px;
    border: 1px solid var(--line);
    border-radius: 6px;
    background: var(--panel);
    color: var(--ink);
    font-size: 11.5px;
    font-weight: 500;
    white-space: nowrap;
  }

  .md-find-btn:hover:not(:disabled) {
    background: var(--surface-hover);
  }

  .md-autocomplete {
    position: absolute;
    left: 16px;
    right: 16px;
    max-width: 340px;
    max-height: 248px;
    overflow-y: auto;
    z-index: var(--layer-menu);
    padding: 4px;
    border: 1px solid var(--line);
    border-radius: 10px;
    background: var(--panel);
    box-shadow: var(--shadow-float, 0 12px 28px rgb(15 23 42 / 14%));
    display: flex;
    flex-direction: column;
    gap: 2px;
  }

  .md-auto-item {
    display: flex;
    align-items: center;
    justify-content: flex-start;
    text-align: left;
    gap: 8px;
    width: 100%;
    min-height: 36px;
    padding: 5px 8px;
    border: 0;
    border-radius: 7px;
    background: transparent;
    color: var(--ink);
    cursor: pointer;
  }

  .md-auto-item:hover,
  .md-auto-item.is-selected {
    background: var(--selected);
  }

  .md-auto-dot {
    width: 7px;
    height: 7px;
    border-radius: 50%;
    background: var(--accent);
    flex: none;
  }

  .md-auto-dot[data-blk-tipo='timeline'] {
    background: var(--syn-blk-timeline);
  }
  .md-auto-dot[data-blk-tipo='caixa'] {
    background: var(--syn-blk-caixa);
  }
  .md-auto-dot[data-blk-tipo='equacao'] {
    background: var(--syn-blk-equacao);
  }
  .md-auto-dot[data-blk-tipo='indicador'] {
    background: var(--syn-blk-indicador);
  }
  .md-auto-dot[data-blk-tipo='figura'] {
    background: var(--syn-blk-figura);
  }
  .md-auto-dot[data-blk-tipo='codigo'] {
    background: var(--syn-blk-codigo);
  }
  .md-auto-dot[data-blk-tipo='tabela'] {
    background: var(--syn-blk-tabela);
  }
  .md-auto-dot[data-blk-tipo='comparacao'] {
    background: var(--syn-blk-comparacao);
  }
  .md-auto-dot[data-blk-tipo='citacao'] {
    background: var(--syn-blk-citacao);
  }

  .md-auto-copy {
    flex: 1;
    min-width: 0;
    text-align: left;
  }

  .md-auto-copy strong {
    display: block;
    font-size: 12px;
    font-weight: 600;
    color: var(--ink);
  }

  .md-auto-copy small {
    display: block;
    font-size: 11px;
    color: var(--muted);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .md-auto-id {
    font-family: var(--font-mono);
    font-size: 10.5px;
    color: var(--muted);
    flex: none;
  }

  .md-editor-body.is-dropping {
    outline: 2px dashed var(--accent);
    outline-offset: -4px;
  }

  .md-drop-hint {
    position: absolute;
    inset: 12px;
    z-index: var(--layer-menu);
    display: grid;
    place-items: center;
    border-radius: 10px;
    background: color-mix(in srgb, var(--panel) 88%, transparent);
    border: 1.5px dashed var(--accent);
    color: var(--accent);
    font-size: 13px;
    font-weight: 600;
    pointer-events: none;
  }

  .md-diagnostics {
    display: flex;
    flex-direction: column;
    gap: 4px;
    max-height: 120px;
    overflow-y: auto;
    padding: 8px;
    border-top: 1px solid var(--line);
    background: var(--surface-sunken);
  }

  .md-diag-row {
    display: flex;
    align-items: baseline;
    justify-content: flex-start;
    text-align: left;
    gap: 8px;
    min-height: 28px;
    padding: 4px 8px;
    border: 0;
    border-radius: 6px;
    background: transparent;
    color: var(--ink);
    font-size: 12px;
    cursor: pointer;
    transition: background var(--motion-fast) var(--motion-ease);
  }

  .md-diag-row:hover {
    background: var(--surface-hover);
  }

  .md-diag-row:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: -2px;
  }

  .md-diag-row.is-error {
    color: var(--danger);
  }

  .md-diag-line {
    flex: none;
    font-weight: 600;
    font-variant-numeric: tabular-nums;
  }

  .md-diag-msg {
    flex: 1;
    text-align: left;
    overflow: hidden;
    text-overflow: ellipsis;
  }
</style>
