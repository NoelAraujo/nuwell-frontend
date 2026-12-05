<script lang="ts">
  import { onDestroy, tick } from 'svelte';
  import '../../styles/sintaxe-fonte.css';
  import Icon from './Icon.svelte';
  import ColorControl from './ColorControl.svelte';
  import {
    classificarBlocosPorLinha,
    destacarMarkdownNuwell,
    faixasDeSlidesMarkdown,
    medirLinhasVisuais,
  } from './sintaxeFonte';
  import { encontrarOcorrenciasTexto } from './fonteArvoreArquivos';
  import {
    alternarEnvolucaoMarkdown,
    aplicarAssetMidia,
    aplicarCalloutRapido,
    aplicarMacroLatex,
    aplicarReferenciaLatex,
    aplicarSugestaoCampo,
    aplicarTemplateDiretiva,
    autoFecharAoEnter,
    continuarListaAoEnter,
    detectarGatilhoCallout,
    detectarGatilhoCampo,
    detectarGatilhoDiretiva,
    detectarGatilhoLatex,
    detectarGatilhoMidia,
    extrairLabelsMarkdown,
    filtrarAssetsMidia,
    filtrarCalloutsRapidos,
    filtrarMacrosLatex,
    filtrarTemplatesDiretiva,
    inserirNovoSlideAbaixo,
    mapearAssetsUsados,
    nomeArquivoImagemColada,
    sugerirCamposDiretiva,
    type AssetMidia,
    type CalloutRapido,
    type GatilhoCallout,
    type GatilhoCampo,
    type GatilhoDiretiva,
    type GatilhoLatex,
    type GatilhoMidia,
    type MacroLatex,
    type SugestaoCampo,
    type TemplateDiretivaMarkdown,
  } from './markdownComodidades';
  import { listarAssetsProjeto } from './assetsProjeto';
  import {
    calcularScrollTopParaLinha,
    desindentarSelecaoComEspacos,
    faixaDaLinhaNoTexto,
    indentarSelecaoComEspacos,
    mapaDeDiagnosticosPorLinha,
  } from './fonteAoVivoHelpers';
  import { construirArvoreArquivos, type NoArvoreOrigem } from './fonteArvoreArquivos';
  import {
    agruparSlidesPorSecao,
    assetsComoArquivos,
    caminhoDoAsset,
    rotuloSecao,
    snippetDoAsset,
    type SecaoResumo,
  } from './painelEstrutura';
  import { salvarImagemProjeto } from '../projetos/api';
  import { abrir, parsear, type Deck } from '../deck/ndjson';
  import { abreviarImagensLocais, restaurarImagensLocais, type TabelaImagensLocais } from '../markdown/imagensLocais';
  import { aplicarCorNoTrecho, paletaMarcadorInteligente, type AcaoCorInline } from '../math/coresInline';
  import { accent } from '../state/accent.svelte';
  import { ACENTO_OPCOES } from '../state/editorViewPreferences';
  import { tema } from '../state/tema.svelte';
  import { lerCorHarmonica } from '../coresHarmonicas';
  import { accent as corDestaqueAtual, palette as paletaHarmonica } from '../block-studio/cores';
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
  import {
    CHAVE_SEGUIR,
    CHAVE_SIDEBAR,
    CHAVE_WRAP,
    DEBOUNCE_MS,
    LAYOUTS_RAPIDOS,
    type Props,
  } from './painelMarkdownConfig';

  let { modo, onchangemodo, onclose, onselectslide, onopensettings }: Props = $props();

  const armazenamento = armazenamentoLocal();
  /** Altura fixa da linha no editor Markdown (sincronizada com CSS, calha e badges). */
  const MD_LINE_HEIGHT = 25;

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

  // #1b Autocomplete de mídia, campos de diretiva, LaTeX e callouts
  let gatilhoMidia = $state<GatilhoMidia | null>(null);
  let indiceMidia = $state(0);
  let gatilhoCampo = $state<GatilhoCampo | null>(null);
  let indiceCampo = $state(0);
  let gatilhoLatex = $state<GatilhoLatex | null>(null);
  let indiceLatex = $state(0);
  let gatilhoCallout = $state<GatilhoCallout | null>(null);
  let indiceCallout = $state(0);

  // #2 Sidebar estruturada e assets do projeto
  let sidebarAberta = $state(armazenamento.ler(CHAVE_SIDEBAR) === 'true');
  let assetsProjeto = $state<AssetMidia[]>([]);
  let assetsDoProjetoCarregado = '';
  let carregandoAssets = $state(false);
  let secoesExpandidas = $state<Set<string>>(new Set());
  let pastasAssetsAbertas = $state<Set<string>>(new Set());
  let previaAsset = $state<AssetMidia | null>(null);
  let criandoSecao = $state(false);
  let nomeNovaSecao = $state('');
  let inputArquivoEl = $state<HTMLInputElement>();
  let destinoUpload = $state<'autocomplete' | 'sidebar'>('autocomplete');
  let diagnosticoExpandido = $state(false);

  interface IsolamentoSecao {
    secao: string;
    prefixo: string;
    sufixo: string;
    indices: number[];
    inicioLinha: number;
  }
  let isolamento = $state<IsolamentoSecao | null>(null);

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

  const secoes = $derived(agruparSlidesPorSecao(editor.slides));
  const arvoreAssets = $derived(construirArvoreArquivos(assetsComoArquivos(assetsProjeto)));
  const assetsPorCaminho = $derived(new Map(assetsProjeto.map((asset) => [caminhoDoAsset(asset), asset])));

  const sugestoesCampo = $derived(
    gatilhoCampo ? sugerirCamposDiretiva(gatilhoCampo.diretiva, gatilhoCampo.chave, gatilhoCampo.filtro) : [],
  );
  const labelsDeck = $derived(extrairLabelsMarkdown(conteudo));
  const sugestoesLatex = $derived.by(() => {
    const gatilho = gatilhoLatex;
    if (!gatilho) return [] as Array<{ tipo: 'macro'; macro: MacroLatex } | { tipo: 'label'; label: string }>;
    if (gatilho.tipo === 'referencia') {
      const termo = gatilho.filtro.toLowerCase();
      return labelsDeck
        .filter((label) => !termo || label.toLowerCase().includes(termo))
        .map((label) => ({ tipo: 'label' as const, label }));
    }
    return filtrarMacrosLatex(gatilho.filtro).map((macro) => ({ tipo: 'macro' as const, macro }));
  });
  const calloutsFiltrados = $derived(gatilhoCallout ? filtrarCalloutsRapidos(gatilhoCallout.filtro) : []);
  const faixasVivasSlides = $derived(faixasDeSlidesMarkdown(conteudo));
  // O selo "Slide N" só importa com o menu de mídia aberto: evita varrer o deck a cada tecla.
  const assetsComUso = $derived(
    gatilhoMidia ? mapearAssetsUsados(assetsProjeto, conteudo, faixasVivasSlides) : assetsProjeto,
  );
  const assetsMidiaFiltrados = $derived.by(() => {
    const gatilho = gatilhoMidia;
    if (!gatilho) return [];
    const doTipo =
      gatilho.tipo === 'qualquer'
        ? assetsComUso
        : assetsComUso.filter((asset) => asset.pasta === (gatilho.tipo === 'imagem' ? 'imagens' : 'modelos'));
    return filtrarAssetsMidia(doTipo, gatilho.filtro);
  });

  const indicesVisiveis = $derived(isolamento ? isolamento.indices : editor.slides.map((_, indice) => indice));

  function indiceGlobalDeVisivel(indice: number): number {
    return indicesVisiveis[indice] ?? indice;
  }

  function indiceVisivelDeGlobal(indice: number): number {
    return indicesVisiveis.indexOf(indice);
  }

  function diagnosticosNoTextoVisivel(diagnosticosEntrada: readonly DiagnosticoMarkdown[]): DiagnosticoMarkdown[] {
    if (!isolamento) return [...diagnosticosEntrada];
    const deslocamento = isolamento.inicioLinha - 1;
    return diagnosticosEntrada.flatMap((diag) => {
      if (diag.linha === undefined) return [diag];
      const linha = diag.linha - deslocamento;
      return linha >= 1 && linha <= totalLinhas ? [{ ...diag, linha }] : [];
    });
  }

  let textareaEl = $state<HTMLTextAreaElement>();
  let gutterEl = $state<HTMLDivElement>();
  let backdropEl = $state<HTMLDivElement>();
  let badgesEl = $state<HTMLDivElement>();
  let highlightEl = $state<HTMLPreElement>();
  let popoverEl = $state<HTMLDivElement>();
  let corMenuEl = $state<HTMLDivElement>();
  let corMenuAberto = $state(false);
  let corTextoMd = $state('#dc2626');
  let corMarcadorMd = $state('#fde047');
  let slidePopoverIdx = $state<number | null>(null);

  const sugestoesMarcadorMd = $derived.by(() => {
    const id = accent.value;
    const opcao = ACENTO_OPCOES.find((item) => item.value === id);
    const base = opcao && opcao.amostra.startsWith('#') ? opcao.amostra : corDestaqueAtual();
    const fundo = editor.slide?.fundo;
    let corFundo = tema.value === 'dark' ? '#171f23' : '#ffffff';
    if (fundo?.tipo === 'cor' && fundo.cor) {
      const vinculo = lerCorHarmonica(fundo.cor);
      corFundo = vinculo ? (paletaHarmonica(vinculo.tipo, base)[vinculo.indice]?.color ?? corFundo) : fundo.cor;
    } else if (fundo?.tipo === 'imagem' && fundo.texto === 'claro') {
      corFundo = '#111c22';
    } else if (fundo?.tipo === 'imagem' && fundo.texto === 'escuro') {
      corFundo = '#ffffff';
    }
    return paletaMarcadorInteligente({ destaque: base, fundo: corFundo });
  });
  let popoverPos = $state<{ top: number; left: number }>({ top: 0, left: 0 });

  const blocosPorLinha = $derived(classificarBlocosPorLinha(conteudo, 'markdown'));

  let timerDebounce: ReturnType<typeof setTimeout> | undefined;
  let timerDestaque: ReturnType<typeof setTimeout> | undefined;
  let timerLinha: ReturnType<typeof setTimeout> | undefined;
  let rafManterScroll: number | undefined;
  let rafRolagem: number | undefined;
  let tokenRolagem = 0;
  let limparHighlightAtual: (() => void) | null = null;
  let ultimoNdjsonVisto = '';
  let ultimoModoVisto: ModoMarkdown | null = null;
  let ultimoSlideSincronizado = -1;
  let ultimoBlocoSelecionadoKey = '';

  const erros = $derived(diagnosticos.filter((d) => d.nivel === 'erro'));
  const avisos = $derived(diagnosticos.filter((d) => d.nivel === 'aviso'));
  const totalLinhas = $derived(Math.max(1, conteudo.split('\n').length));

  const faixaSlideAtivo = $derived.by(() => {
    if (isolamento) {
      const visivel = indiceVisivelDeGlobal(editor.active);
      const viva = visivel >= 0 ? faixasVivasSlides[visivel] : undefined;
      return viva ? { linhaInicio: viva.inicio, linhaFim: viva.fim } : null;
    }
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
    faixasVivasSlides.forEach((faixa, idxVisivel) => {
      const idxGlobal = indiceGlobalDeVisivel(idxVisivel);
      const numero = editor.slides[idxGlobal]?.number ?? String(idxGlobal + 1).padStart(2, '0');
      m.set(faixa.inicio, { idx: idxGlobal, numero, ativo: idxGlobal === editor.active });
    });
    return m;
  });

  const separadorPorLinha = $derived.by(() => {
    // eslint-disable-next-line svelte/prefer-svelte-reactivity -- Map local dentro de $derived.by; o derived já é reativo
    const m = new Map<number, { ativo: boolean }>();
    for (let i = 0; i < faixasVivasSlides.length - 1; i += 1) {
      const sep = faixasVivasSlides[i]!.brutoFim + 1;
      const atual = indiceGlobalDeVisivel(i);
      const proximo = indiceGlobalDeVisivel(i + 1);
      m.set(sep, { ativo: atual === editor.active || proximo === editor.active });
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

  function aplicarCorMarkdown(acao: AcaoCorInline) {
    if (!textareaEl) return;
    if (acao.tipo === 'cor') corTextoMd = acao.cor;
    else if (acao.tipo === 'marcador') corMarcadorMd = acao.cor;
    const res = aplicarCorNoTrecho(conteudo, textareaEl.selectionStart, textareaEl.selectionEnd, acao);
    conteudo = res.texto;
    void tick().then(() => {
      if (!textareaEl) return;
      textareaEl.focus({ preventScroll: true });
      textareaEl.setSelectionRange(res.selecaoInicio, res.selecaoFim);
      sincronizarScroll();
    });
    aoDigitar();
  }

  function aoClicarForaPopover(event: PointerEvent) {
    const alvo = event.target as Node | null;
    if (corMenuAberto) {
      const dentroCor =
        (alvo && corMenuEl?.contains(alvo)) ||
        (alvo instanceof Element &&
          Boolean(
            alvo.closest('.md-color-trigger, .nuwell-color-picker, [data-nuwell-color-picker], .color-picker-popover'),
          ));
      if (!dentroCor) corMenuAberto = false;
    }
    if (slidePopoverIdx === null) return;
    if (alvo && popoverEl?.contains(alvo)) return;
    if (alvo instanceof Element && alvo.closest('.md-slide-badge')) return;
    slidePopoverIdx = null;
  }

  function aoTeclarJanela(event: KeyboardEvent) {
    if (event.key === 'Escape') {
      if (corMenuAberto) corMenuAberto = false;
      if (slidePopoverIdx !== null) slidePopoverIdx = null;
    }
  }

  const mapaDiagnosticosPorLinha = $derived(mapaDeDiagnosticosPorLinha(diagnosticos));

  /**
   * Recalcula a fatia visível do modo foco a partir do documento inteiro.
   * O documento continua sendo a fonte da verdade; só o `<textarea>` vê a seção.
   */
  function fatiarDocumentoNaSecao(textoCompleto: string): string {
    const atual = isolamento;
    if (!atual) return textoCompleto;
    const indices = editor.slides
      .map((slide, indice) => (slide.secao?.trim() === atual.secao ? indice : -1))
      .filter((indice) => indice >= 0);
    if (!indices.length) {
      isolamento = null;
      return textoCompleto;
    }
    const faixas = faixasDeSlidesMarkdown(textoCompleto);
    const primeira = faixas[indices[0]!];
    const ultima = faixas[indices.at(-1)!];
    if (!primeira || !ultima) {
      isolamento = null;
      return textoCompleto;
    }
    const linhas = textoCompleto.split('\n');
    const inicio = primeira.brutoInicio;
    const fim = ultima.brutoFim;
    const prefixo = linhas.slice(0, inicio - 1).join('\n') + (inicio > 1 ? '\n' : '');
    const sufixo = (fim < linhas.length ? '\n' : '') + linhas.slice(fim).join('\n');
    const visivel = linhas.slice(inicio - 1, fim).join('\n');
    isolamento = { secao: atual.secao, prefixo, sufixo, indices, inicioLinha: inicio };
    return visivel;
  }

  function lerDeckDoTexto(ndjson: string): { deck: Deck; aviso?: string } | null {
    const estrito = abrir(ndjson);
    if (estrito.ok) return { deck: estrito.deck };
    const bruto = parsear(ndjson);
    if (bruto.ok) return { deck: bruto.deck, aviso: estrito.erro };
    return null;
  }

  function serializarDoEditor(modoAlvo: ModoMarkdown, manterScroll: boolean) {
    const ndjson = editor.paraNDJSON();
    const lido = lerDeckDoTexto(ndjson);
    if (!lido) {
      estado = 'erro';
      diagnosticos = [{ nivel: 'erro', mensagem: 'Não foi possível ler o deck atual para exibir em Markdown.' }];
      return;
    }
    const scrollAnterior = textareaEl?.scrollTop ?? 0;
    const res = deckParaMarkdown(lido.deck, { modo: modoAlvo, idioma: idioma.atual });
    const textoCompleto = abreviarImagensLocais(res.texto, imagensLocais);
    conteudo = fatiarDocumentoNaSecao(textoCompleto);
    mapa = res.mapa;
    ultimoNdjsonVisto = ndjson;
    ultimoModoVisto = modoAlvo;
    estado = 'sincronizado';
    diagnosticos = lido.aviso ? [{ nivel: 'aviso', mensagem: lido.aviso }] : [];
    if (manterScroll && textareaEl) {
      if (rafManterScroll !== undefined) cancelAnimationFrame(rafManterScroll);
      rafManterScroll = requestAnimationFrame(() => {
        rafManterScroll = undefined;
        if (textareaEl) {
          textareaEl.scrollTop = scrollAnterior;
          sincronizarScroll();
        }
      });
    }
  }

  function agendarRolagemParaLinha(linha: number) {
    if (rafManterScroll !== undefined) {
      cancelAnimationFrame(rafManterScroll);
      rafManterScroll = undefined;
    }
    if (rafRolagem !== undefined) {
      cancelAnimationFrame(rafRolagem);
      rafRolagem = undefined;
    }
    const token = ++tokenRolagem;
    void tick().then(() => {
      if (token !== tokenRolagem) return;
      rafRolagem = requestAnimationFrame(() => {
        rafRolagem = undefined;
        if (token !== tokenRolagem) return;
        rolarParaLinha(linha, false);
      });
    });
  }

  // Palco / Undo / WebSocket -> Markdown (não sobrescreve durante digitação própria)
  $effect(() => {
    const ndjsonAtual = editor.paraNDJSON();
    const modoAtual = modo;
    if (ndjsonAtual === ultimoNdjsonVisto && modoAtual === ultimoModoVisto) return;
    serializarDoEditor(modoAtual, ultimoModoVisto === modoAtual);
  });

  // Ao abrir o painel Markdown ou trocar de slide fora do textarea, rola até o slide atual
  $effect(() => {
    const indice = editor.active;
    const faixa = faixaSlideAtivo;
    if (!conteudo || !faixa || !textareaEl) return;
    if (indice === ultimoSlideSincronizado) return;
    const primeiraAbertura = ultimoSlideSincronizado === -1;
    ultimoSlideSincronizado = indice;
    if (!primeiraAbertura && document.activeElement === textareaEl) return;
    agendarRolagemParaLinha(faixa.linhaInicio);
  });

  // Seleção cruzada: clicar em bloco no palco rola o painel Markdown até a faixa dele (sem roubar foco)
  $effect(() => {
    const sel = editor.selectedBlock;
    if (!sel || !conteudo || !textareaEl) return;
    const key = `${sel.slideId}:${sel.blockId}`;
    if (key === ultimoBlocoSelecionadoKey) return;
    const faixaSlide = mapa.slides.find((s) => s.slideId === sel.slideId);
    const faixaBloco = faixaSlide?.blocos.find((b) => b.blockId === sel.blockId);
    if (!faixaBloco) return;
    ultimoBlocoSelecionadoKey = key;
    if (document.activeElement === textareaEl) return;
    agendarRolagemParaLinha(faixaBloco.linhaInicio);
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
    const alturaLinha = parseFloat(estilo.lineHeight) || MD_LINE_HEIGHT;
    textareaEl.scrollTop = calcularScrollTopParaLinha(
      linhaSegura,
      totalLinhas,
      alturaLinha,
      mapaLinhasVisuais?.deslocamentos,
      2,
    );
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
    if (idx >= 0) {
      const global = indiceGlobalDeVisivel(idx);
      if (global !== editor.active) {
        ultimoSlideSincronizado = global;
        onselectslide(global);
      }
    }
  }

  function aplicarAgora(): boolean {
    clearTimeout(timerDebounce);
    const ndjsonAntes = editor.paraNDJSON();
    const lido = lerDeckDoTexto(ndjsonAntes);
    if (!lido) return false;

    const slideAntes = editor.slide;
    const snapAntes = slideAntes ? criarSnapshotBlocos(slideAntes.blocks) : null;
    const idsDeSlidesAntes = new Set(editor.slides.map((slide) => slide.id));

    const textoCompleto = isolamento ? `${isolamento.prefixo}${conteudo}${isolamento.sufixo}` : conteudo;
    const res = reconciliarMarkdownNoDeck(lido.deck, restaurarImagensLocais(textoCompleto, imagensLocais), {
      modo,
      mapaAnterior: mapa,
      idioma: idioma.atual,
    });

    if (!res.ok) {
      estado = 'erro';
      diagnosticos = diagnosticosNoTextoVisivel(res.diagnosticos);
      return false;
    }

    diagnosticos = diagnosticosNoTextoVisivel(res.diagnosticos);
    if (res.ops.length > 0) {
      const aplicado = editor.aplicarTransacaoMarkdown(res.ops);
      if (!aplicado.ok) {
        estado = 'erro';
        diagnosticos = [{ nivel: 'erro', mensagem: aplicado.erro }];
        return false;
      }
      if (isolamento) {
        // Um slide criado dentro da seção isolada herda a seção; de outro modo ele
        // desapareceria do documento visível na próxima reconciliação.
        for (const slide of editor.slides) {
          if (!idsDeSlidesAntes.has(slide.id) && !slide.secao) slide.secao = isolamento.secao;
        }
      }
      ultimoNdjsonVisto = editor.paraNDJSON();
      atualizarFaixasDoMapa();
      if (isolamento) {
        const reconstruido = `${isolamento.prefixo}${conteudo}${isolamento.sufixo}`;
        const novaFatia = fatiarDocumentoNaSecao(reconstruido);
        if (novaFatia !== conteudo) conteudo = novaFatia;
      }
      if (snapAntes) destacarAlteracoesNoPalco(snapAntes);
    } else {
      ultimoNdjsonVisto = ndjsonAntes;
    }

    estado = 'sincronizado';
    return true;
  }

  /** Atualiza as faixas do mapa com o deck reaplicado, sem tocar no texto digitado. */
  function atualizarFaixasDoMapa() {
    const lido = lerDeckDoTexto(ultimoNdjsonVisto);
    if (lido) {
      mapa = deckParaMarkdown(lido.deck, { modo, idioma: idioma.atual }).mapa;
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

  function fecharMenus() {
    gatilhoDir = null;
    gatilhoMidia = null;
    gatilhoCampo = null;
    gatilhoLatex = null;
    gatilhoCallout = null;
  }

  function atualizarAutocomplete() {
    if (!textareaEl) {
      fecharMenus();
      return;
    }
    scrollTopEditor = textareaEl.scrollTop;
    const cursor = textareaEl.selectionStart;
    const midia = detectarGatilhoMidia(conteudo, cursor);
    const latex = midia ? null : detectarGatilhoLatex(conteudo, cursor);
    const callout = midia || latex ? null : detectarGatilhoCallout(conteudo, cursor);
    const campo = midia || latex || callout ? null : detectarGatilhoCampo(conteudo, cursor);
    const diretiva = midia || latex || callout || campo ? null : detectarGatilhoDiretiva(conteudo, cursor);
    gatilhoMidia = midia;
    gatilhoLatex = latex;
    gatilhoCallout = callout;
    gatilhoCampo = campo;
    gatilhoDir = diretiva;
    indiceAuto = 0;
    indiceMidia = 0;
    indiceCampo = 0;
    indiceLatex = 0;
    indiceCallout = 0;
  }

  const linhaDoMenu = $derived(
    gatilhoMidia?.linha ??
      gatilhoCampo?.linha ??
      gatilhoLatex?.linha ??
      gatilhoCallout?.linha ??
      gatilhoDir?.linha ??
      1,
  );

  function totalOpcoesMenu(): number {
    if (gatilhoMidia) return assetsMidiaFiltrados.length;
    if (gatilhoCampo) return sugestoesCampo.length;
    if (gatilhoLatex) return sugestoesLatex.length;
    if (gatilhoCallout) return calloutsFiltrados.length;
    if (gatilhoDir) return opcoesAutocomplete.length;
    return 0;
  }

  function moverIndiceMenu(delta: number) {
    const total = totalOpcoesMenu();
    if (total <= 0) return;
    if (gatilhoMidia) indiceMidia = (((indiceMidia + delta) % total) + total) % total;
    else if (gatilhoCampo) indiceCampo = (((indiceCampo + delta) % total) + total) % total;
    else if (gatilhoLatex) indiceLatex = (((indiceLatex + delta) % total) + total) % total;
    else if (gatilhoCallout) indiceCallout = (((indiceCallout + delta) % total) + total) % total;
    else indiceAuto = (((indiceAuto + delta) % total) + total) % total;
  }

  function substituirConteudo(res: { texto: string; cursor: number }) {
    conteudo = res.texto;
    fecharMenus();
    void tick().then(() => {
      if (!textareaEl) return;
      textareaEl.focus();
      textareaEl.setSelectionRange(res.cursor, res.cursor);
      sincronizarScroll();
    });
    aoDigitar();
  }

  function escolherTemplate(template: TemplateDiretivaMarkdown) {
    if (!gatilhoDir) return;
    substituirConteudo(aplicarTemplateDiretiva(conteudo, gatilhoDir, template));
  }

  function escolherMidia(asset: AssetMidia) {
    if (!gatilhoMidia) return;
    substituirConteudo(aplicarAssetMidia(conteudo, gatilhoMidia, asset));
  }

  function escolherCampo(sugestao: SugestaoCampo) {
    if (!gatilhoCampo) return;
    substituirConteudo(aplicarSugestaoCampo(conteudo, gatilhoCampo, sugestao));
  }

  function escolherLatex(item: { tipo: 'macro'; macro: MacroLatex } | { tipo: 'label'; label: string }) {
    if (!gatilhoLatex) return;
    substituirConteudo(
      item.tipo === 'macro'
        ? aplicarMacroLatex(conteudo, gatilhoLatex, item.macro)
        : aplicarReferenciaLatex(conteudo, gatilhoLatex, item.label),
    );
  }

  function escolherCallout(callout: CalloutRapido) {
    if (!gatilhoCallout) return;
    substituirConteudo(aplicarCalloutRapido(conteudo, gatilhoCallout, callout));
  }

  function escolherItemMenu() {
    if (gatilhoMidia) {
      const asset = assetsMidiaFiltrados[indiceMidia];
      if (asset) escolherMidia(asset);
      return;
    }
    if (gatilhoCampo) {
      const sugestao = sugestoesCampo[indiceCampo];
      if (sugestao) escolherCampo(sugestao);
      return;
    }
    if (gatilhoLatex) {
      const item = sugestoesLatex[indiceLatex];
      if (item) escolherLatex(item);
      return;
    }
    if (gatilhoCallout) {
      const callout = calloutsFiltrados[indiceCallout];
      if (callout) escolherCallout(callout);
      return;
    }
    const template = opcoesAutocomplete[indiceAuto];
    if (template) escolherTemplate(template);
  }

  const topoAutocomplete = $derived.by(() => {
    const total = totalOpcoesMenu();
    if (!total) return 12;
    const el = textareaEl;
    const estilo = el ? getComputedStyle(el) : null;
    const alturaLinha = (estilo ? parseFloat(estilo.lineHeight) : NaN) || MD_LINE_HEIGHT;
    const paddingTop = (estilo ? parseFloat(estilo.paddingTop) : NaN) || 12;
    const alturaVisivel = el?.clientHeight || 400;
    const alturaMenu = autoMenuEl?.offsetHeight || Math.min(280, total * 42 + 48);
    // Com quebra automática, a linha lógica ocupa N linhas visuais: medir pelo mapa.
    const linhaVisual = mapaLinhasVisuais
      ? (mapaLinhasVisuais.deslocamentos[linhaDoMenu - 1] ?? linhaDoMenu - 1)
      : linhaDoMenu - 1;
    const linhaTop = paddingTop + linhaVisual * alturaLinha - scrollTopEditor;
    const abaixo = linhaTop + alturaLinha + 4;
    if (abaixo + alturaMenu <= alturaVisivel - 8) return Math.max(8, abaixo);
    const acima = linhaTop - alturaMenu - 4;
    if (acima >= 8) return acima;
    return Math.max(8, Math.min(abaixo, alturaVisivel - alturaMenu - 8));
  });

  function alternarWordWrap() {
    wordWrap = !wordWrap;
    armazenamento.gravar(CHAVE_WRAP, String(wordWrap));
  }

  function alternarSidebar() {
    sidebarAberta = !sidebarAberta;
    armazenamento.gravar(CHAVE_SIDEBAR, String(sidebarAberta));
    if (sidebarAberta) void carregarAssets(false);
  }

  async function carregarAssets(forcar: boolean) {
    const nome = autossave.nome?.trim();
    if (!nome) {
      assetsProjeto = [];
      assetsDoProjetoCarregado = '';
      return;
    }
    if (!forcar && assetsDoProjetoCarregado === nome) return;
    carregandoAssets = true;
    const lista = await listarAssetsProjeto(nome).catch(() => []);
    if (autossave.nome?.trim() !== nome) {
      carregandoAssets = false;
      return;
    }
    assetsDoProjetoCarregado = nome;
    assetsProjeto = lista;
    carregandoAssets = false;
    if (previaAsset) {
      previaAsset = mapaAssetAtual(previaAsset) ?? null;
    }
  }

  function mapaAssetAtual(asset: AssetMidia): AssetMidia | undefined {
    return assetsProjeto.find((item) => item.pasta === asset.pasta && item.arquivo === asset.arquivo);
  }

  // Carrega a lista de assets quando um gatilho de mídia aparece ou a sidebar abre.
  $effect(() => {
    if (!gatilhoMidia && !sidebarAberta) return;
    void carregarAssets(false);
  });

  // A seção do slide ativo nasce expandida na primeira vez que aparece.
  $effect(() => {
    const slide = editor.slides[editor.active];
    if (!slide) return;
    const chaveSecao = slide.secao?.trim() || '__sem_secao__';
    const chaveSub = slide.subsecao?.trim() ? `${chaveSecao}\u0000${slide.subsecao.trim()}` : '';
    const faltando = [chaveSecao, chaveSub].filter((chave) => chave && !secoesExpandidas.has(chave));
    if (!faltando.length) return;
    secoesExpandidas = new Set([...secoesExpandidas, ...faltando]);
  });

  function alternarSecao(nome: string) {
    // eslint-disable-next-line svelte/prefer-svelte-reactivity -- cópia local antes de reatribuir o state
    const proximo = new Set(secoesExpandidas);
    if (proximo.has(nome)) proximo.delete(nome);
    else proximo.add(nome);
    secoesExpandidas = proximo;
  }

  function alternarPastaAsset(caminho: string) {
    // eslint-disable-next-line svelte/prefer-svelte-reactivity -- cópia local antes de reatribuir o state
    const proximo = new Set(pastasAssetsAbertas);
    if (proximo.has(caminho)) proximo.delete(caminho);
    else proximo.add(caminho);
    pastasAssetsAbertas = proximo;
  }

  function pastaAssetAberta(caminho: string): boolean {
    return pastasAssetsAbertas.has(caminho);
  }

  function rolarParaSlide(indiceGlobal: number) {
    if (isolamento && !indicesVisiveis.includes(indiceGlobal)) {
      sairDoIsolamento();
      void tick().then(() => rolarParaSlide(indiceGlobal));
      return;
    }
    onselectslide(indiceGlobal);
    const visivel = indiceVisivelDeGlobal(indiceGlobal);
    const faixa = faixasVivasSlides[visivel];
    if (faixa) rolarParaLinha(faixa.inicio, false);
  }

  function rolarParaSecao(secao: SecaoResumo) {
    const primeiro = secao.slides[0];
    if (primeiro) rolarParaSlide(primeiro.indice);
  }

  async function isolarSecao(secao: SecaoResumo) {
    if (!secao.slides.length) return;
    if (estado === 'aplicando') aplicarAgora();
    if (isolamento) {
      sairDoIsolamento();
      await tick();
    }
    await tick();
    const indices = secao.slides.map((slide) => slide.indice);
    const primeira = faixasVivasSlides[indices[0]!];
    const ultima = faixasVivasSlides[indices.at(-1)!];
    if (!primeira || !ultima) return;
    const linhas = conteudo.split('\n');
    const inicio = primeira.brutoInicio;
    const fim = ultima.brutoFim;
    const prefixo = linhas.slice(0, inicio - 1).join('\n') + (inicio > 1 ? '\n' : '');
    const sufixo = (fim < linhas.length ? '\n' : '') + linhas.slice(fim).join('\n');
    const visivel = linhas.slice(inicio - 1, fim).join('\n');
    fecharMenus();
    isolamento = { secao: secao.nome, prefixo, sufixo, indices, inicioLinha: inicio };
    conteudo = visivel;
    if (!indices.includes(editor.active)) onselectslide(indices[0]!);
    if (textareaEl) textareaEl.scrollTop = 0;
    sincronizarScroll();
  }

  function sairDoIsolamento() {
    if (!isolamento) return;
    fecharMenus();
    conteudo = `${isolamento.prefixo}${conteudo}${isolamento.sufixo}`;
    isolamento = null;
  }

  function adicionarSlideNaSecao(secao?: string) {
    const nomeSecao = secao ?? editor.slides[editor.active]?.secao ?? '';
    let indice = editor.slides.length;
    if (nomeSecao) {
      let ultimo = -1;
      editor.slides.forEach((slide, posicao) => {
        if ((slide.secao ?? '') === nomeSecao) ultimo = posicao;
      });
      if (ultimo >= 0) indice = ultimo + 1;
    }
    const criado = editor.addSlide(indice);
    if (criado === null) return;
    const slide = editor.slides[criado];
    if (slide && nomeSecao) slide.secao = nomeSecao;
    onselectslide(criado);
  }

  function criarSecao() {
    const nome = nomeNovaSecao.trim();
    if (!nome) return;
    if (isolamento) sairDoIsolamento();
    const criado = editor.addSlide(editor.slides.length);
    if (criado !== null) {
      const slide = editor.slides[criado];
      if (slide) slide.secao = nome;
      onselectslide(criado);
      secoesExpandidas = new Set([...secoesExpandidas, nome]);
    }
    nomeNovaSecao = '';
    criandoSecao = false;
  }

  function abrirUpload(destino: 'autocomplete' | 'sidebar') {
    destinoUpload = destino;
    inputArquivoEl?.click();
  }

  async function aoEscolherArquivoUpload(event: Event) {
    const input = event.currentTarget as HTMLInputElement;
    const arquivo = input.files?.[0];
    input.value = '';
    if (!arquivo) return;
    const nomeProjeto = autossave.nome?.trim();
    if (!nomeProjeto) {
      editor.announcement = pt
        ? 'Salve ou abra um projeto antes de enviar imagens.'
        : 'Open or save a project before uploading images.';
      return;
    }
    if (destinoUpload === 'autocomplete') {
      const gatilho = gatilhoMidia;
      enviandoImagem = true;
      try {
        const nomeArquivo = nomeArquivoImagemColada(arquivo.type, arquivo.name);
        await salvarImagemProjeto(nomeProjeto, nomeArquivo, arquivo);
        let cursorFinal: number | null = null;
        if (gatilho) {
          const res = aplicarAssetMidia(conteudo, gatilho, { pasta: 'imagens', arquivo: nomeArquivo });
          conteudo = res.texto;
          cursorFinal = res.cursor;
        }
        await carregarAssets(true);
        fecharMenus();
        if (cursorFinal !== null) {
          const posicao = cursorFinal;
          void tick().then(() => {
            textareaEl?.focus();
            textareaEl?.setSelectionRange(posicao, posicao);
          });
        }
        aoDigitar();
      } catch (erro) {
        editor.announcement =
          erro instanceof Error ? erro.message : pt ? 'Falha ao enviar imagem.' : 'Failed to upload image.';
      } finally {
        enviandoImagem = false;
      }
      return;
    }
    enviandoImagem = true;
    try {
      const nomeArquivo = nomeArquivoImagemColada(arquivo.type, arquivo.name);
      await salvarImagemProjeto(nomeProjeto, nomeArquivo, arquivo);
      await carregarAssets(true);
    } catch (erro) {
      editor.announcement =
        erro instanceof Error ? erro.message : pt ? 'Falha ao enviar imagem.' : 'Failed to upload image.';
    } finally {
      enviandoImagem = false;
    }
  }

  function inserirPreviaAsset() {
    if (previaAsset) inserirAssetNoCursor(previaAsset);
  }

  function inserirAssetNoCursor(asset: AssetMidia) {
    if (!textareaEl) return;
    const alt = asset.arquivo.replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' ');
    const snippet = snippetDoAsset(asset, alt);
    const inicio = textareaEl.selectionStart;
    const fim = textareaEl.selectionEnd;
    conteudo = `${conteudo.slice(0, inicio)}${snippet}${conteudo.slice(fim)}`;
    const cursor = inicio + snippet.length;
    void tick().then(() => {
      if (!textareaEl) return;
      textareaEl.focus();
      textareaEl.setSelectionRange(cursor, cursor);
    });
    aoDigitar();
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
    const alturaLinha = parseFloat(estilo.lineHeight) || MD_LINE_HEIGHT;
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
    if (!indicesVisiveis.length) return;
    const atualVisivel = indiceVisivelDeGlobal(editor.active);
    const base = atualVisivel >= 0 ? atualVisivel : 0;
    const alvoVisivel = Math.max(0, Math.min(indicesVisiveis.length - 1, base + delta));
    const alvoGlobal = indiceGlobalDeVisivel(alvoVisivel);
    if (alvoGlobal === editor.active) return;
    onselectslide(alvoGlobal);
    const faixa = faixasVivasSlides[alvoVisivel];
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

    // Navegação no menu de autocomplete (diretivas, mídia, campos, LaTeX ou callouts)
    if (totalOpcoesMenu() > 0) {
      if (event.key === 'ArrowDown') {
        event.preventDefault();
        moverIndiceMenu(1);
        return;
      }
      if (event.key === 'ArrowUp') {
        event.preventDefault();
        moverIndiceMenu(-1);
        return;
      }
      if (event.key === 'Enter' || event.key === 'Tab') {
        event.preventDefault();
        escolherItemMenu();
        return;
      }
      if (event.key === 'Escape') {
        event.preventDefault();
        fecharMenus();
        return;
      }
    } else if (gatilhoMidia && event.key === 'Escape') {
      event.preventDefault();
      fecharMenus();
      return;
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
      const res = alternarEnvolucaoMarkdown(conteudo, textareaEl.selectionStart, textareaEl.selectionEnd, marca);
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
      const lista = continuarListaAoEnter(conteudo, textareaEl.selectionStart);
      if (lista) {
        event.preventDefault();
        conteudo = lista.texto;
        void tick().then(() => {
          if (!textareaEl) return;
          textareaEl.setSelectionRange(lista.cursor, lista.cursor);
          sincronizarScroll();
        });
        aoDigitar();
        return;
      }
    }

    if (event.key === 'Tab' && textareaEl) {
      event.preventDefault();
      if (event.shiftKey) {
        const res = desindentarSelecaoComEspacos(conteudo, textareaEl.selectionStart, textareaEl.selectionEnd);
        conteudo = res.texto;
        void tick().then(() => {
          if (!textareaEl) return;
          textareaEl.focus();
          textareaEl.setSelectionRange(res.selecaoInicio, res.selecaoFim);
        });
      } else {
        const { texto, cursor } = indentarSelecaoComEspacos(
          conteudo,
          textareaEl.selectionStart,
          textareaEl.selectionEnd,
        );
        conteudo = texto;
        void tick().then(() => {
          if (!textareaEl) return;
          textareaEl.setSelectionRange(cursor, cursor);
        });
      }
      aoDigitar();
      return;
    }
  }

  onDestroy(() => {
    tokenRolagem += 1;
    if (rafManterScroll !== undefined) cancelAnimationFrame(rafManterScroll);
    if (rafRolagem !== undefined) cancelAnimationFrame(rafRolagem);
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
    <button
      type="button"
      class="md-icon-btn"
      class:is-active={sidebarAberta}
      aria-pressed={sidebarAberta}
      onclick={alternarSidebar}
      title={pt ? 'Estrutura e arquivos do projeto' : 'Structure and project files'}
      aria-label={pt ? 'Mostrar estrutura e arquivos' : 'Show structure and files'}
    >
      <Icon name="tree" />
    </button>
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

      <div class="md-color-anchor">
        <button
          type="button"
          class="md-icon-btn md-color-trigger"
          class:is-active={corMenuAberto}
          aria-haspopup="dialog"
          aria-expanded={corMenuAberto}
          aria-pressed={corMenuAberto}
          onmousedown={(event) => event.preventDefault()}
          onclick={() => {
            corMenuAberto = !corMenuAberto;
          }}
          title={pt ? 'Cor do texto e marca-texto' : 'Text color and highlight'}
          aria-label={pt ? 'Cor do texto e marca-texto' : 'Text color and highlight'}
        >
          <span class="md-color-glyph" aria-hidden="true">A</span>
        </button>
        {#if corMenuAberto}
          <div
            bind:this={corMenuEl}
            class="md-color-popover"
            role="dialog"
            tabindex="-1"
            aria-label={pt ? 'Cor do texto selecionado' : 'Selected text color'}
            onmousedown={(event) => {
              if (!(event.target instanceof HTMLInputElement)) event.preventDefault();
            }}
          >
            <div class="md-color-section">
              <div class="md-color-head">
                <span>{pt ? 'Cor da letra' : 'Text color'}</span>
                <button type="button" class="md-color-clear" onclick={() => aplicarCorMarkdown({ tipo: 'limpar' })}>
                  {pt ? 'Limpar' : 'Clear'}
                </button>
              </div>
              <ColorControl
                label={pt ? 'Cor da letra' : 'Text color'}
                value={corTextoMd}
                kind="text"
                allowAlpha={false}
                linkHarmony={true}
                oninput={(val) => aplicarCorMarkdown({ tipo: 'cor', cor: val })}
              />
            </div>
            <div class="md-color-section">
              <div class="md-color-head">
                <span>{pt ? 'Marca-texto' : 'Highlight'}</span>
              </div>
              <ColorControl
                label={pt ? 'Marca-texto' : 'Highlight'}
                value={corMarcadorMd}
                kind="background"
                items={sugestoesMarcadorMd}
                allowAlpha={true}
                oninput={(val) => aplicarCorMarkdown({ tipo: 'marcador', cor: val })}
              />
            </div>
          </div>
        {/if}
      </div>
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

  {#if isolamento}
    <div class="md-focus-bar" role="status">
      <Icon name="tree" />
      <span class="md-focus-copy">
        {pt ? 'Editando' : 'Editing'}:
        <strong>{rotuloSecao(isolamento.secao, pt)}</strong>
      </span>
      <button type="button" class="md-focus-exit" onclick={sairDoIsolamento}>
        {pt ? 'Ver documento inteiro' : 'View whole document'}
      </button>
    </div>
  {/if}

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

  <div class="md-workspace">
    {#if sidebarAberta}
      <aside class="md-sidebar" aria-label={pt ? 'Estrutura e arquivos do projeto' : 'Structure and project files'}>
        <div class="md-side-head">
          <span class="md-side-title">{pt ? 'Estrutura' : 'Structure'}</span>
          <span class="md-side-count">{secoes.length}</span>
          <div class="md-side-actions">
            <button
              type="button"
              class="md-side-textbtn"
              title={pt ? 'Nova seção' : 'New section'}
              onclick={() => {
                criandoSecao = !criandoSecao;
              }}
            >
              + {pt ? 'Seção' : 'Section'}
            </button>
            <button
              type="button"
              class="md-side-textbtn"
              title={pt ? 'Novo slide' : 'New slide'}
              onclick={() => adicionarSlideNaSecao()}
            >
              + Slide
            </button>
          </div>
        </div>

        {#if criandoSecao}
          <form
            class="md-side-form"
            onsubmit={(event) => {
              event.preventDefault();
              criarSecao();
            }}
          >
            <input
              class="md-side-input"
              bind:value={nomeNovaSecao}
              placeholder={pt ? 'Nome da seção' : 'Section name'}
              aria-label={pt ? 'Nome da nova seção' : 'New section name'}
            />
            <button type="submit" class="md-side-confirm">{pt ? 'Criar' : 'Create'}</button>
          </form>
        {/if}

        <div class="md-side-tree" role="tree" aria-label={pt ? 'Seções e slides' : 'Sections and slides'}>
          {#each secoes as secao (secao.nome || '__sem_secao__')}
            {@const chaveSecao = secao.nome || '__sem_secao__'}
            {@const aberta = secoesExpandidas.has(chaveSecao)}
            <div class="md-side-group" role="treeitem" aria-selected="false" aria-expanded={aberta}>
              <div class="md-side-row is-folder">
                <button
                  type="button"
                  class="md-side-caret"
                  aria-label={aberta
                    ? pt
                      ? 'Recolher seção'
                      : 'Collapse section'
                    : pt
                      ? 'Expandir seção'
                      : 'Expand section'}
                  onclick={() => alternarSecao(chaveSecao)}
                >
                  {aberta ? '▾' : '▸'}
                </button>
                <button
                  type="button"
                  class="md-side-row-main"
                  title={pt ? 'Duplo clique isola a seção' : 'Double-click to isolate the section'}
                  onclick={() => void rolarParaSecao(secao)}
                  ondblclick={() => void isolarSecao(secao)}
                >
                  <Icon name="folder" />
                  <span class="md-side-label">{rotuloSecao(secao.nome, pt)}</span>
                  <span class="md-side-count">{secao.slides.length}</span>
                </button>
                <button
                  type="button"
                  class="md-side-btn is-inline"
                  title={pt ? 'Isolar seção' : 'Isolate section'}
                  aria-label={pt ? 'Isolar seção' : 'Isolate section'}
                  onclick={() => void isolarSecao(secao)}
                >
                  <Icon name="eye" />
                </button>
              </div>
              {#if aberta}
                {#each secao.subsecoes as subsecao (subsecao.nome)}
                  {@const chaveSub = `${chaveSecao}\u0000${subsecao.nome}`}
                  {@const subAberta = secoesExpandidas.has(chaveSub)}
                  <div class="md-side-group" role="treeitem" aria-selected="false" aria-expanded={subAberta}>
                    <div class="md-side-row is-folder is-sub">
                      <button
                        type="button"
                        class="md-side-caret"
                        aria-label={subAberta
                          ? pt
                            ? 'Recolher subseção'
                            : 'Collapse subsection'
                          : pt
                            ? 'Expandir subseção'
                            : 'Expand subsection'}
                        onclick={() => alternarSecao(chaveSub)}
                      >
                        {subAberta ? '▾' : '▸'}
                      </button>
                      <button
                        type="button"
                        class="md-side-row-main"
                        onclick={() => {
                          const primeiro = subsecao.slides[0];
                          if (primeiro) rolarParaSlide(primeiro.indice);
                        }}
                      >
                        <Icon name="folder" />
                        <span class="md-side-label">{subsecao.nome}</span>
                        <span class="md-side-count">{subsecao.slides.length}</span>
                      </button>
                    </div>
                    {#if subAberta}
                      {#each subsecao.slides as slide (slide.indice)}
                        <button
                          type="button"
                          class="md-side-row is-slide is-deep"
                          class:is-current={slide.indice === editor.active}
                          onclick={() => rolarParaSlide(slide.indice)}
                        >
                          <span class="md-side-slide-num">{slide.numero}</span>
                          <span class="md-side-label">{slide.titulo}</span>
                        </button>
                      {/each}
                    {/if}
                  </div>
                {/each}
                {#each secao.slides as slide (slide.indice)}
                  {#if !editor.slides[slide.indice]?.subsecao?.trim()}
                    <button
                      type="button"
                      class="md-side-row is-slide"
                      class:is-current={slide.indice === editor.active}
                      onclick={() => rolarParaSlide(slide.indice)}
                    >
                      <span class="md-side-slide-num">{slide.numero}</span>
                      <span class="md-side-label">{slide.titulo}</span>
                    </button>
                  {/if}
                {/each}
              {/if}
            </div>
          {/each}
        </div>

        <div class="md-side-head">
          <span class="md-side-title">{pt ? 'Arquivos do projeto' : 'Project files'}</span>
          <span class="md-side-count">{assetsProjeto.length}</span>
          <div class="md-side-actions">
            <button
              type="button"
              class="md-side-btn"
              title={pt ? 'Enviar imagem do computador' : 'Upload image from computer'}
              aria-label={pt ? 'Enviar imagem' : 'Upload image'}
              disabled={enviandoImagem}
              onclick={() => abrirUpload('sidebar')}
            >
              <Icon name="upload" />
            </button>
            <button
              type="button"
              class="md-side-btn"
              title={pt ? 'Atualizar lista' : 'Refresh list'}
              aria-label={pt ? 'Atualizar lista' : 'Refresh list'}
              disabled={carregandoAssets}
              onclick={() => void carregarAssets(true)}
            >
              <Icon name="reset" />
            </button>
          </div>
        </div>

        {#snippet renderizarAssets(nos: readonly NoArvoreOrigem[], nivel: number)}
          {#each nos as no (no.caminho)}
            {#if no.tipo === 'pasta'}
              {@const aberta = pastaAssetAberta(no.caminho)}
              <button
                type="button"
                class="md-side-row is-folder is-asset"
                style={`--md-depth:${nivel}`}
                onclick={() => alternarPastaAsset(no.caminho)}
              >
                <span class="md-side-caret is-static">{aberta ? '▾' : '▸'}</span>
                <Icon name={aberta ? 'folder-open' : 'folder'} />
                <span class="md-side-label">{no.nome}</span>
                <span class="md-side-count">{no.filhos.length}</span>
              </button>
              {#if aberta}
                {@render renderizarAssets(no.filhos, nivel + 1)}
              {/if}
            {:else}
              {@const asset = assetsPorCaminho.get(no.caminho)}
              <button
                type="button"
                class="md-side-row is-file"
                class:is-current={Boolean(asset && previaAsset && caminhoDoAsset(previaAsset) === no.caminho)}
                style={`--md-depth:${nivel}`}
                onclick={() => {
                  previaAsset = asset ?? null;
                }}
              >
                <Icon name={no.extensao === 'imagem' ? 'image' : 'file'} />
                <span class="md-side-label">{no.nome}</span>
              </button>
            {/if}
          {/each}
        {/snippet}

        <div class="md-side-tree is-files" role="tree" aria-label={pt ? 'Imagens e modelos' : 'Images and models'}>
          {#if arvoreAssets.length}
            {@render renderizarAssets(arvoreAssets, 0)}
          {:else}
            <p class="md-side-empty">
              {carregandoAssets
                ? pt
                  ? 'Carregando arquivos…'
                  : 'Loading files…'
                : pt
                  ? 'Nenhuma imagem ou modelo no projeto.'
                  : 'No images or models in this project.'}
            </p>
          {/if}
        </div>

        {#if previaAsset}
          <div class="md-side-preview">
            <div class="md-side-preview-head">
              <span class="md-side-label">{previaAsset.arquivo}</span>
              <button
                type="button"
                class="md-side-btn"
                aria-label={pt ? 'Fechar prévia' : 'Close preview'}
                onclick={() => {
                  previaAsset = null;
                }}
              >
                <Icon name="close" />
              </button>
            </div>
            {#if previaAsset.pasta === 'imagens'}
              <img class="md-side-thumb" src={previaAsset.url} alt={previaAsset.arquivo} loading="lazy" />
            {:else}
              <div class="md-side-model">{pt ? 'Modelo 3D' : '3D model'}</div>
            {/if}
            <div class="md-side-preview-actions">
              <button type="button" class="md-side-confirm" onclick={inserirPreviaAsset}>
                {pt ? 'Inserir no cursor' : 'Insert at cursor'}
              </button>
            </div>
          </div>
        {/if}
      </aside>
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
            style:height={mapaLinhasVisuais ? `${(mapaLinhasVisuais.alturas[i] ?? 1) * MD_LINE_HEIGHT}px` : undefined}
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
              style:height={mapaLinhasVisuais ? `${(mapaLinhasVisuais.alturas[i] ?? 1) * MD_LINE_HEIGHT}px` : undefined}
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

        {#if gatilhoMidia}
          <div
            bind:this={autoMenuEl}
            class="md-autocomplete is-midia"
            style:top={`${topoAutocomplete}px`}
            role="listbox"
            aria-label={pt ? 'Imagens e modelos do projeto' : 'Project images and models'}
          >
            <button
              type="button"
              class="md-auto-upload"
              onmousedown={(event) => {
                event.preventDefault();
                abrirUpload('autocomplete');
              }}
            >
              <Icon name="upload" />
              {pt ? '+ Enviar imagem do computador…' : '+ Upload image from computer…'}
            </button>
            {#if carregandoAssets}
              <p class="md-auto-empty">{pt ? 'Carregando arquivos…' : 'Loading files…'}</p>
            {/if}
            {#each assetsMidiaFiltrados as asset, idx (`${asset.pasta}/${asset.arquivo}`)}
              <button
                type="button"
                role="option"
                aria-selected={idx === indiceMidia}
                class="md-auto-item is-midia"
                class:is-selected={idx === indiceMidia}
                onmousedown={(event) => {
                  event.preventDefault();
                  escolherMidia(asset);
                }}
              >
                {#if asset.pasta === 'imagens'}
                  <img class="md-auto-thumb" src={asset.url} alt="" loading="lazy" />
                {:else}
                  <span class="md-auto-thumb is-model" aria-hidden="true"><Icon name="file" /></span>
                {/if}
                <span class="md-auto-copy">
                  <strong>{asset.arquivo}</strong>
                  <small>{asset.pasta}</small>
                </span>
                {#if asset.usadoEm?.length}
                  <span class="md-auto-badge">Slide {asset.usadoEm.join(', ')}</span>
                {/if}
              </button>
            {:else}
              {#if !carregandoAssets}
                <p class="md-auto-empty">{pt ? 'Nenhum arquivo encontrado.' : 'No matching files.'}</p>
              {/if}
            {/each}
          </div>
        {:else if gatilhoCampo && sugestoesCampo.length > 0}
          <div
            bind:this={autoMenuEl}
            class="md-autocomplete"
            style:top={`${topoAutocomplete}px`}
            role="listbox"
            aria-label={pt ? 'Campos da diretiva' : 'Directive fields'}
          >
            {#each sugestoesCampo as sugestao, idx (sugestao.valor)}
              <button
                type="button"
                role="option"
                aria-selected={idx === indiceCampo}
                class="md-auto-item"
                class:is-selected={idx === indiceCampo}
                onmousedown={(event) => {
                  event.preventDefault();
                  escolherCampo(sugestao);
                }}
              >
                <span class="md-auto-dot" data-blk-tipo={gatilhoCampo.diretiva}></span>
                <span class="md-auto-copy">
                  <strong>{sugestao.rotulo}</strong>
                  {#if sugestao.detalhe}<small>{sugestao.detalhe}</small>{/if}
                </span>
                <code class="md-auto-id">{sugestao.valor}</code>
              </button>
            {/each}
          </div>
        {:else if gatilhoLatex && sugestoesLatex.length > 0}
          <div
            bind:this={autoMenuEl}
            class="md-autocomplete"
            style:top={`${topoAutocomplete}px`}
            role="listbox"
            aria-label={pt ? 'Macros LaTeX' : 'LaTeX macros'}
          >
            {#each sugestoesLatex as item, idx (item.tipo === 'macro' ? item.macro.comando : item.label)}
              <button
                type="button"
                role="option"
                aria-selected={idx === indiceLatex}
                class="md-auto-item"
                class:is-selected={idx === indiceLatex}
                onmousedown={(event) => {
                  event.preventDefault();
                  escolherLatex(item);
                }}
              >
                <span class="md-latex-glyph">{item.tipo === 'macro' ? item.macro.glifo : '⚓'}</span>
                <span class="md-auto-copy">
                  <strong>{item.tipo === 'macro' ? `\\${item.macro.comando}` : `\\ref{${item.label}}`}</strong>
                  <small>
                    {item.tipo === 'macro' ? (item.macro.descricao ?? 'LaTeX') : pt ? 'Rótulo do deck' : 'Deck label'}
                  </small>
                </span>
                <code class="md-auto-id">{item.tipo === 'macro' ? item.macro.insercao : item.label}</code>
              </button>
            {/each}
          </div>
        {:else if gatilhoCallout && calloutsFiltrados.length > 0}
          <div
            bind:this={autoMenuEl}
            class="md-autocomplete"
            style:top={`${topoAutocomplete}px`}
            role="listbox"
            aria-label={pt ? 'Callouts rápidos' : 'Quick callouts'}
          >
            {#each calloutsFiltrados as callout, idx (callout.id)}
              <button
                type="button"
                role="option"
                aria-selected={idx === indiceCallout}
                class="md-auto-item"
                class:is-selected={idx === indiceCallout}
                onmousedown={(event) => {
                  event.preventDefault();
                  escolherCallout(callout);
                }}
              >
                <span class="md-auto-dot" data-blk-tipo="caixa"></span>
                <span class="md-auto-copy">
                  <strong>{pt ? callout.rotuloPt : callout.rotuloEn}</strong>
                  <small>{pt ? 'Expande para :::caixa' : 'Expands to :::caixa'}</small>
                </span>
                <code class="md-auto-id">> [!{callout.id}]</code>
              </button>
            {/each}
          </div>
        {:else if gatilhoDir && opcoesAutocomplete.length > 0}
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

        <input
          bind:this={inputArquivoEl}
          class="md-file-input"
          type="file"
          accept="image/*"
          aria-hidden="true"
          tabindex="-1"
          onchange={aoEscolherArquivoUpload}
        />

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
          <div
            class="md-badges-canvas"
            style:height={`${(mapaLinhasVisuais?.totalVisuais ?? totalLinhas) * MD_LINE_HEIGHT}px`}
          >
            {#each faixasVivasSlides as faixa, idxVisivel (idxVisivel)}
              {@const idx = indiceGlobalDeVisivel(idxVisivel)}
              {@const slideItem = editor.slides[idx]}
              {@const numero = slideItem?.number ?? String(idx + 1).padStart(2, '0')}
              {@const temCustom = Boolean(slideItem?.motion?.transition || slideItem?.hidden || slideItem?.subslide)}
              {@const linhaVisualInicio = mapaLinhasVisuais?.deslocamentos[faixa.inicio - 1] ?? faixa.inicio - 1}
              <button
                type="button"
                class="md-slide-badge"
                class:is-active={idx === editor.active}
                class:is-open={slidePopoverIdx === idx}
                style:top={`${linhaVisualInicio * MD_LINE_HEIGHT + 2}px`}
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
      {#each diagnosticoExpandido ? diagnosticos : diagnosticos.slice(0, 4) as diag, index (index)}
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
      {#if diagnosticos.length > 4}
        <button
          type="button"
          class="md-diag-more"
          aria-expanded={diagnosticoExpandido}
          onclick={() => {
            diagnosticoExpandido = !diagnosticoExpandido;
          }}
        >
          {diagnosticoExpandido
            ? pt
              ? 'Mostrar menos'
              : 'Show fewer'
            : pt
              ? `+${diagnosticos.length - 4} outros`
              : `+${diagnosticos.length - 4} more`}
        </button>
      {/if}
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

  .md-focus-bar {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 5px 12px;
    border-bottom: 1px solid var(--line-soft);
    background: color-mix(in srgb, var(--accent) 9%, var(--surface-sunken));
    color: var(--ink);
    font-size: var(--font-size-xs);
    flex-shrink: 0;
  }

  .md-focus-copy {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .md-focus-exit {
    min-height: 24px;
    padding: 0 8px;
    border: 1px solid var(--line);
    border-radius: var(--radius-xs);
    background: var(--panel);
    color: var(--accent);
    font-size: var(--font-size-xs);
    font-weight: 600;
    cursor: pointer;
    white-space: nowrap;
  }

  .md-focus-exit:hover {
    border-color: var(--accent);
  }

  .md-workspace {
    flex: 1;
    min-height: 0;
    min-width: 0;
    display: flex;
    overflow: hidden;
  }

  .md-sidebar {
    width: 210px;
    flex: 0 0 210px;
    min-height: 0;
    display: flex;
    flex-direction: column;
    overflow-y: auto;
    padding: 8px 6px 12px;
    gap: 4px;
    border-right: 1px solid var(--line);
    background: var(--surface-sunken);
  }

  .md-side-head {
    display: flex;
    align-items: center;
    gap: 6px;
    padding: 6px 6px 4px;
    font-size: var(--font-size-2xs);
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.05em;
    color: var(--muted);
  }

  .md-side-title {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .md-side-count {
    margin-left: auto;
    font-variant-numeric: tabular-nums;
    opacity: 0.8;
  }

  .md-side-head .md-side-count {
    margin-left: 0;
  }

  .md-side-actions {
    margin-left: auto;
    display: flex;
    align-items: center;
    gap: 2px;
  }

  .md-side-btn {
    width: 22px;
    height: 22px;
    min-height: 22px;
    padding: 0;
    border: 0;
    border-radius: 5px;
    background: transparent;
    color: var(--muted);
    display: inline-flex;
    align-items: center;
    justify-content: center;
    cursor: pointer;
  }

  .md-side-btn:hover:not(:disabled) {
    background: var(--surface-hover);
    color: var(--ink);
  }

  .md-side-btn:disabled {
    opacity: 0.45;
    cursor: default;
  }

  .md-side-btn.is-inline {
    width: 20px;
    height: 20px;
    min-height: 20px;
    flex: none;
  }

  .md-side-textbtn {
    min-height: 20px;
    padding: 0 4px;
    border: 1px solid var(--line);
    border-radius: 4px;
    background: var(--panel);
    color: var(--muted);
    font-size: 9.5px;
    font-weight: 600;
    white-space: nowrap;
    cursor: pointer;
  }

  .md-side-textbtn:hover {
    border-color: var(--accent);
    color: var(--accent);
  }

  .md-side-form {
    display: flex;
    gap: 4px;
    padding: 2px 6px 6px;
  }

  .md-side-input {
    flex: 1;
    min-width: 0;
    height: 24px;
    padding: 0 6px;
    border: 1px solid var(--line);
    border-radius: 5px;
    background: var(--panel);
    color: var(--ink);
    font-size: var(--font-size-xs);
  }

  .md-side-input:focus {
    outline: none;
    border-color: var(--accent);
  }

  .md-side-confirm {
    min-height: 24px;
    padding: 0 8px;
    border: 1px solid var(--accent);
    border-radius: 5px;
    background: color-mix(in srgb, var(--accent) 14%, var(--panel));
    color: var(--accent);
    font-size: var(--font-size-xs);
    font-weight: 600;
    cursor: pointer;
  }

  .md-side-tree {
    display: flex;
    flex-direction: column;
    gap: 1px;
    padding-bottom: 6px;
  }

  .md-side-tree.is-files {
    border-top: 1px solid var(--line-soft);
    padding-top: 4px;
  }

  .md-side-group {
    display: flex;
    flex-direction: column;
    gap: 1px;
  }

  .md-side-row {
    display: flex;
    align-items: center;
    justify-content: flex-start;
    gap: 4px;
    width: 100%;
    min-height: 24px;
    padding: 2px 5px 2px calc(5px + (var(--md-depth, 0) * 10px));
    border: 0;
    border-radius: 5px;
    background: transparent;
    color: var(--ink);
    font-size: var(--font-size-xs);
    text-align: left;
    cursor: pointer;
  }

  .md-side-row:hover {
    background: var(--surface-hover);
  }

  .md-side-row.is-folder {
    font-weight: 600;
  }

  .md-side-row.is-sub {
    padding-left: 18px;
  }

  .md-side-row.is-slide {
    font-weight: 400;
    color: var(--muted);
  }

  .md-side-row.is-slide.is-deep {
    padding-left: 32px;
  }

  .md-side-row.is-current {
    background: var(--selected);
    color: var(--accent);
    font-weight: 600;
  }

  .md-side-row-main {
    flex: 1;
    min-width: 0;
    height: 20px;
    min-height: 0;
    display: flex;
    align-items: center;
    justify-content: flex-start;
    gap: 4px;
    padding: 0;
    border: 0;
    background: transparent;
    color: inherit;
    font: inherit;
    text-align: left;
    cursor: pointer;
  }

  .md-side-caret {
    width: 14px;
    height: 20px;
    min-height: 0;
    flex: none;
    padding: 0;
    border: 0;
    background: transparent;
    color: var(--muted);
    font-size: 9px;
    cursor: pointer;
  }

  .md-side-caret.is-static {
    display: inline-flex;
    justify-content: center;
  }

  .md-side-label {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .md-side-slide-num {
    flex: none;
    min-width: 18px;
    font-family: var(--font-mono);
    font-variant-numeric: tabular-nums;
    font-size: 9.5px;
    color: var(--muted);
  }

  .md-side-empty {
    margin: 4px 6px 8px;
    color: var(--muted);
    font-size: var(--font-size-xs);
    line-height: 1.35;
  }

  .md-side-preview {
    display: flex;
    flex-direction: column;
    gap: 6px;
    margin: 4px 4px 0;
    padding: 6px;
    border: 1px solid var(--line);
    border-radius: var(--radius-sm);
    background: var(--panel);
  }

  .md-side-preview-head {
    display: flex;
    align-items: center;
    gap: 4px;
    font-size: var(--font-size-xs);
    font-weight: 600;
  }

  .md-side-thumb {
    width: 100%;
    max-height: 120px;
    object-fit: contain;
    border-radius: var(--radius-xs);
    background: var(--surface-sunken);
  }

  .md-side-model {
    display: grid;
    place-items: center;
    min-height: 64px;
    border-radius: var(--radius-xs);
    background: var(--surface-sunken);
    color: var(--muted);
    font-size: var(--font-size-xs);
  }

  .md-side-preview-actions {
    display: flex;
    gap: 4px;
  }

  .md-file-input {
    display: none;
  }

  .md-editor-body {
    flex: 1;
    min-height: 0;
    display: grid;
    grid-template-columns: 48px minmax(0, 1fr);
    overflow: hidden;
    background: var(--panel);
  }

  .md-gutter {
    padding: 12px 0 36px;
    overflow: hidden;
    background: var(--surface-sunken);
    border-right: 1px solid var(--line-soft);
    user-select: none;
    font-family: var(--font-mono, ui-monospace, SFMono-Regular, Menlo, monospace);
    font-size: clamp(12.5px, 11.5px + 0.1vw, 14px);
    line-height: 25px;
    font-variant-numeric: tabular-nums;
    color: var(--muted);
    text-align: right;
  }

  .md-gutter-line {
    padding: 0 8px 0 4px;
    height: 25px;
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
    padding: 12px 0 36px;
    overflow: hidden;
    pointer-events: none;
    user-select: none;
    box-sizing: border-box;
  }

  .md-backdrop-line {
    position: relative;
    height: 25px;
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
    padding: 12px 0 36px;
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
    padding: 12px 36px 36px 16px;
    border: 0;
    background: transparent;
    color: var(--ink);
    font-family: var(--font-mono, ui-monospace, SFMono-Regular, Menlo, monospace);
    font-size: clamp(14.5px, 13px + 0.14vw, 16.5px);
    line-height: 25px;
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
    font-size: clamp(14.5px, 13px + 0.14vw, 16.5px);
    line-height: 25px;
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
    scrollbar-gutter: stable;
  }

  .md-highlight-layer.is-wrapped {
    padding-right: 16px;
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
  .md-auto-dot[data-blk-tipo='atividade'] {
    background: var(--accent);
  }
  .md-auto-dot[data-blk-tipo='dispositivo'] {
    background: var(--syn-blk-figura, var(--accent));
  }
  .md-auto-dot[data-blk-tipo='objeto3d'] {
    background: var(--syn-blk-figura, var(--accent));
  }
  .md-auto-dot[data-blk-tipo='dinamico'] {
    background: var(--syn-blk-equacao, var(--accent));
  }
  .md-auto-dot[data-blk-tipo='vazado'] {
    background: var(--syn-blk-titulo, var(--accent));
  }
  .md-auto-dot[data-blk-tipo='fonte'] {
    background: var(--syn-blk-codigo, var(--accent));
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

  .md-autocomplete.is-midia {
    max-width: 380px;
  }

  .md-auto-upload {
    position: sticky;
    top: 0;
    z-index: var(--layer-timer-foreground);
    display: flex;
    align-items: center;
    justify-content: flex-start;
    gap: 6px;
    width: 100%;
    min-height: 32px;
    padding: 4px 8px;
    border: 0;
    border-bottom: 1px solid var(--line-soft);
    border-radius: 7px 7px 0 0;
    background: var(--panel);
    color: var(--accent);
    font-size: var(--font-size-xs);
    font-weight: 600;
    text-align: left;
    cursor: pointer;
  }

  .md-auto-upload:hover {
    background: var(--surface-hover);
  }

  .md-auto-item.is-midia {
    min-height: 44px;
  }

  .md-auto-thumb {
    width: 36px;
    height: 36px;
    flex: none;
    object-fit: cover;
    border-radius: 5px;
    border: 1px solid var(--line-soft);
    background: var(--surface-sunken);
  }

  .md-auto-thumb.is-model {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    color: var(--muted);
  }

  .md-auto-badge {
    flex: none;
    padding: 1px 5px;
    border-radius: 999px;
    background: color-mix(in srgb, var(--accent) 14%, transparent);
    color: var(--accent);
    font-size: 9.5px;
    font-weight: 600;
    white-space: nowrap;
  }

  .md-auto-empty {
    margin: 4px 6px 6px;
    color: var(--muted);
    font-size: var(--font-size-xs);
  }

  .md-latex-glyph {
    width: 26px;
    flex: none;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    font-family: var(--font-mono);
    font-size: 15px;
    color: var(--accent);
  }

  .md-diag-more {
    align-self: flex-start;
    min-height: 24px;
    padding: 2px 8px;
    border: 0;
    border-radius: 6px;
    background: transparent;
    color: var(--accent);
    font-size: var(--font-size-xs);
    font-weight: 600;
    cursor: pointer;
  }

  .md-diag-more:hover {
    background: var(--surface-hover);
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

  .md-color-anchor {
    position: relative;
    display: inline-flex;
  }

  .md-color-glyph {
    font-size: 13px;
    font-weight: 700;
    line-height: 1;
    padding-bottom: 1px;
    border-bottom: 2.5px solid #dc2626;
  }

  .md-color-popover {
    position: absolute;
    top: calc(100% + 6px);
    right: 0;
    z-index: var(--layer-menu);
    min-width: 268px;
    padding: 10px 12px;
    border-radius: var(--radius-control, 10px);
    background: var(--panel, #ffffff);
    color: var(--ink, #111c22);
    border: 1px solid var(--line, var(--border));
    box-shadow: var(--shadow-popover, 0 10px 28px rgba(15, 23, 42, 0.16));
    display: grid;
    gap: 10px;
  }

  .md-color-section {
    display: grid;
    gap: 6px;
  }

  .md-color-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    font-size: 11px;
    font-weight: 600;
    color: var(--muted);
  }

  .md-color-clear {
    border: 0;
    background: transparent;
    color: var(--accent);
    font-size: 11px;
    font-weight: 600;
    cursor: pointer;
    padding: 0 2px;
  }

  .md-color-clear:hover {
    text-decoration: underline;
  }
</style>
