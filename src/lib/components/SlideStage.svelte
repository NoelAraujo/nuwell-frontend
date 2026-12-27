<script lang="ts">
  import { autossave } from '../projetos/autossave.svelte';
  import { onMount, tick } from 'svelte';
  import { contentScale } from '../zoom/contentScale.svelte';
  import { presentationMotion } from '../slides/presentationMotion.svelte';
  import { uiObjeto3d } from '../block-studio/objeto3d/ui.svelte';
  import { estadoEstudio } from '../state/editorStudio.svelte';
  import { abrirEstudioTitulo } from '../state/editorTitulo.svelte';
  import { editor } from '../state/editor.svelte';
  import { armazenamentoLocal } from '../windows/armazenamento';
  import type { BlockId } from '../types';
  import type { DirecaoInsercao } from '../deck/grade';
  import DeckSlide, { type AcaoDeGrade, type SwapView } from './DeckSlide.svelte';
  import EntropyBadge from './EntropyBadge.svelte';
  import { numerarEquacoes } from '../math/equationNumbering';
  import Icon from './Icon.svelte';
  import InlineTextColorBar from './InlineTextColorBar.svelte';
  import { idioma, t } from '../state/idioma.svelte';
  import { slideNotes } from '../state/slideNotes.svelte';
  import './slide-stage-notes.css';
  import type TimerReadoutComponent from './TimerReadout.svelte';
  import type SlideNotesCardComponent from './SlideNotesCard.svelte';
  import type CodeActivityMonitorComponent from '../blocos/codigo/CodeActivityMonitor.svelte';
  import type ConfigurarAtividadeLacunasDialogComponent from '../blocos/codigo/ConfigurarAtividadeLacunasDialog.svelte';
  import type LiveActivityMonitorComponent from '../blocos/atividade/LiveActivityMonitor.svelte';
  import { liveActivityStore } from '../backend/liveActivityStore.svelte';
  import { codeActivityStore } from '../backend/codeActivityStore.svelte';
  import { SobDemanda } from '../windows/sobDemanda.svelte';
  import { sangriaDoSlide } from '../deck/sangria';
  import { registrarFigura } from '../block-studio/figura/registro';
  import { salvarImagemProjeto } from '../projetos/api';
  import { pastaLocal } from '../projetos/pastaLocal.svelte';
  import { TIPOS_DE_IMAGEM, slugDoTitulo } from '../deck/projetos';
  import { ehArquivoCodigo, extensaoDoArquivo, linguagemPorExtensao } from '../blocos/codigo/codigoExtensoes';
  import type { Grade } from '../deck/grade';
  import type { SelecaoDeComposicao } from '../deck/composicaoExperimental';
  import type { BlockType, LayoutKey, Slide } from '../types';
  import LayoutAltLDock from './LayoutAltLDock.svelte';
  import MultiSelectBar from './MultiSelectBar.svelte';
  import StageFreeOverlay from './StageFreeOverlay.svelte';
  import BlockCatalogPalette, { registrarRecenteBloco } from './BlockCatalogPalette.svelte';
  import { NOME_DO_TIPO } from '../deck/catalogo';
  import { ranquearLayoutsPorEntropia } from '../deck/entropia/ranquearLayouts';
  import { podeUnificarBlocos } from '../deck/unificarBlocos';
  import { ordenarBlocosVisualmente, type ModoAlinhamentoBlocos, type PosicaoLivre } from '../deck/layoutLivre';
  import { capturarRetangulosBlocos, animarFlipBlocos } from '../deck/flipMorph';
  import PilulaColagem from './PilulaColagem.svelte';
  import { clonarJson } from '../deck/clonarJson';
  import type { Block } from '../types';
  import { MIME_BLOCOS, deslocarGrupo, opcoesColagem, type Opcao, type Entrada } from '../deck/opcoesColagem';

  // Componentes que aparecem só sob demanda (cronômetro,
  // card de anotações): o código de cada um baixa no primeiro uso.
  const TimerReadoutLoader = new SobDemanda<typeof TimerReadoutComponent>(() => import('./TimerReadout.svelte'));
  const SlideNotesCardLoader = new SobDemanda<typeof SlideNotesCardComponent>(() => import('./SlideNotesCard.svelte'));
  const LiveActivityMonitorLoader = new SobDemanda<typeof LiveActivityMonitorComponent>(
    () => import('../blocos/atividade/LiveActivityMonitor.svelte'),
  );
  const CodeActivityMonitorLoader = new SobDemanda<typeof CodeActivityMonitorComponent>(
    () => import('../blocos/codigo/CodeActivityMonitor.svelte'),
  );
  const ConfigurarLacunasLoader = new SobDemanda<typeof ConfigurarAtividadeLacunasDialogComponent>(
    () => import('../blocos/codigo/ConfigurarAtividadeLacunasDialog.svelte'),
  );
  let lacunasAlvo = $state<{
    slideId: number;
    block: Extract<import('../types').Block, { type: 'codigo' }>;
  } | null>(null);

  let {
    onsettings = () => {},
    onswap = () => {},
    onestrutura = () => {},
    oninserir = () => {},
    onselectblock = () => {},
    oninlineedit = () => {},
    onselectslide,
    estruturaAberta = false,
    somenteLeitura = false,
    previaExperimental = null,
    selecaoExperimental = null,
    ajustandoDivisorias = false,
    onconcluirdivisorias,
  }: {
    onsettings?: () => void;
    onswap?: () => void;
    /** Abre/fecha o painel flutuante de Estrutura (o botão à esquerda do slide). */
    onestrutura?: () => void;
    /** Recebe o próprio botão para o card de inserir ancorar nele; `direcao` é a borda clicada. */
    oninserir?: (ancora: HTMLElement, depois?: BlockId | null, vaga?: number, direcao?: DirecaoInsercao) => void;
    /** Selecionar um bloco no palco sincroniza a árvore Estrutura. */
    onselectblock?: (slideId: number, blockId: BlockId) => void;
    oninlineedit?: (slideId: number, blockId: BlockId, field: string, value: string) => void;
    /** Mantém a seleção do palco sincronizada com a Estrutura. */
    onselectslide?: (index: number) => void;
    /** Só para o estado visual do botão (aria-pressed). */
    estruturaAberta?: boolean;
    /** Oculta controles de edição por bloco e estúdios (usado no Modo Fonte ao Vivo). */
    somenteLeitura?: boolean;
    previaExperimental?: Grade | null;
    selecaoExperimental?: SelecaoDeComposicao | null;
    ajustandoDivisorias?: boolean;
    onconcluirdivisorias?: () => void;
  } = $props();

  const emSangria = $derived(Boolean(sangriaDoSlide(editor.slide)));
  $effect(() => {
    if (emSangria && editor.swapActive) editor.setSwapMode(false);
  });
  const swapLabel = $derived(editor.swapActive ? t('stage.swapDone') : t('stage.swap'));
  const numeracaoEquacoes = $derived(numerarEquacoes(editor.slides));
  const deveRolarConteudo = $derived(contentScale.alturaAcompanha);
  let editMode = $state(false);
  let inlineOriginal: { slideId: number; blockId: BlockId; data: Record<string, unknown> } | null = null;
  let inlineEditBlock = $state<BlockId | null>(null);
  /** Largura da área de prévia do slide (o selo de entropia usa para a prévia da redistribuição). */
  let larguraPrevia = $state(0);
  let preview = $state<HTMLDivElement>();
  let slideView: DeckSlide;
  let toolTarget = $state<{ slideId: number; blockId: BlockId; anchor: HTMLElement } | null>(null);
  let selecaoSemContorno = $state.raw<typeof editor.selectedBlock>(null);
  const contornoDispensado = $derived(selecaoSemContorno !== null && selecaoSemContorno === editor.selectedBlock);
  const destaqueAtivo = $derived(editor.selectionHighlight && !contornoDispensado);
  // Ligar o destaque de novo (preferência do slide) devolve o contorno na hora.
  let destaqueAnterior = editor.selectionHighlight;
  $effect(() => {
    const atual = editor.selectionHighlight;
    if (atual === destaqueAnterior) return;
    destaqueAnterior = atual;
    selecaoSemContorno = null;
  });

  function dispensarContorno(event: PointerEvent) {
    if (somenteLeitura || !(event.target instanceof Element)) return;
    if (!event.target.closest('.pilula-colagem')) menuColagem = null;
    if (
      event.target.closest('dialog') ||
      event.target.closest('.pilula-colagem') ||
      event.target.closest('.block-quick-pill') ||
      event.target.closest('.stage-free-overlay') ||
      event.target.closest('.block-catalog-palette') ||
      event.target.closest('.multi-select-bar') ||
      event.target.closest('.alt-l-dock') ||
      event.target.closest('.block-tools-layer') ||
      event.target.closest('.nuwell-color-picker') ||
      event.target.closest('[data-nuwell-color-picker]') ||
      event.target.closest('.color-picker-popover') ||
      event.target.closest('[data-inline-color-bar]')
    ) {
      return;
    }
    const clicouEmBloco = Boolean(preview?.contains(event.target) && event.target.closest('[data-block]'));
    if (clicouEmBloco) return;

    if (inlineEditBlock) {
      slideView?.salvarEdicaoInline();
      inlineEditBlock = null;
      inlineOriginal = null;
      if (document.activeElement instanceof HTMLElement && preview?.contains(document.activeElement)) {
        document.activeElement.blur();
      }
    }
    toolTarget = null;
    if (multiSelectedIds.length > 0 && !preview?.contains(event.target)) {
      multiSelectedIds = [];
    }
    if (editor.selectedBlock) {
      selecaoSemContorno = editor.selectedBlock;
    }
  }

  // --- Padrão Livre → Alt+L (Dock, Seleção Múltipla, Pílula e Posição Livre) ---
  let altLDockAberto = $state(false);
  let larguraPalco = $state(0);
  const layoutsVisiveis = $derived(altLDockAberto && !somenteLeitura);
  const layoutsAbaixo = $derived(larguraPalco < 880);
  let altLIndice = $state(0);
  let rascunhoAtivoDock = $state(false);
  let altLSnapshot = $state.raw<Slide | null>(null);
  let ultimoAltLSnapshot = $state.raw<Slide | null>(null);
  let multiSelectedIds = $state<BlockId[]>([]);
  let multiBarPos = $state<{ leftPct: number; topPct: number }>({ leftPct: 50, topPct: 12 });
  let lacoVisual = $state<{ x: number; y: number; w: number; h: number; criar: boolean; rotulo?: string } | null>(null);
  let paletaInserirAncora = $state<HTMLElement | null>(null);
  let slashPaletteTarget = $state<{ blockId: BlockId; anchor: HTMLElement } | null>(null);
  let armedType = $state<BlockType | null>(null);
  let cursorArmadoPos = $state<{ x: number; y: number } | null>(null);

  const temRascunhoLivre = $derived((altLSnapshot ?? editor.slide).blocks.some((b) => Boolean(b.pos)));

  const layoutsRanqueados = $derived(
    altLDockAberto
      ? ranquearLayoutsPorEntropia(altLSnapshot ?? editor.slide, {
          escalaConteudo: contentScale.value,
          idioma: idioma.atual === 'pt-BR' ? 'pt-BR' : 'en',
        })
      : { top4: [], extras: [] },
  );

  const blocosMultiSelecionados = $derived(
    multiSelectedIds
      .map((id) => editor.slide.blocks.find((b) => b.id === id))
      .filter((b): b is NonNullable<typeof b> => Boolean(b)),
  );

  const resultadoUnificacao = $derived(podeUnificarBlocos(blocosMultiSelecionados));

  let ultimoSlideIdDock = editor.slide.id;
  $effect(() => {
    const atualId = editor.slide.id;
    if (atualId === ultimoSlideIdDock) return;
    ultimoSlideIdDock = atualId;
    menuColagem = null;
    altLDockAberto = false;
    rascunhoAtivoDock = false;
    altLSnapshot = null;
    multiSelectedIds = [];
    paletaInserirAncora = null;
    slashPaletteTarget = null;
    armedType = null;
  });

  function ajustarSelecao(modo: ModoAlinhamentoBlocos) {
    if (somenteLeitura) return;
    const antes = capturarRetangulosBlocos(preview ?? null);
    if (editor.alinharBlocosSelecionados(multiSelectedIds, modo)) {
      animarFlipBlocos(preview ?? null, antes);
    }
  }

  function alinharSelecaoParcialPalco() {
    if (somenteLeitura || multiSelectedIds.length < 2) return;
    const antes = capturarRetangulosBlocos(preview ?? null);
    if (editor.alinharSelecaoNoSlide(editor.slide.id, multiSelectedIds)) {
      animarFlipBlocos(preview ?? null, antes);
      anunciarMensagem('Seleção alinhada em grade parcial.', 'Selection aligned into a partial grid.');
    }
  }

  function abrirDockAltL() {
    if (somenteLeitura || editMode || ajustandoDivisorias || emSangria) return;
    if (inlineEditBlock) {
      slideView?.salvarEdicaoInline();
      inlineEditBlock = null;
      inlineOriginal = null;
    }
    if (multiSelectedIds.length >= 2) {
      alinharSelecaoParcialPalco();
      return;
    }
    const snap = editor.capturarSnapshotSlide(editor.slide.id);
    altLSnapshot = snap;
    altLDockAberto = true;
    altLIndice = 0;
    toolTarget = null;
    const temPos = Boolean(snap?.blocks.some((b) => Boolean(b.pos)));
    if (temPos) {
      preverRascunhoAltL();
      return;
    }
    rascunhoAtivoDock = false;
    const primeiro = layoutsRanqueados.top4[0];
    if (primeiro) {
      preverLayoutAltL(primeiro.key);
    }
  }

  function ciclarProximoLayoutAltL() {
    const lista = layoutsRanqueados.top4.length ? layoutsRanqueados.top4 : [];
    if (!lista.length) return;
    altLIndice = (altLIndice + 1) % lista.length;
    const alvo = lista[altLIndice];
    if (alvo) preverLayoutAltL(alvo.key);
  }

  function trocarBlocosNoPalco(idA: BlockId, idB: BlockId) {
    const slide = editor.slide;
    const bA = slide.blocks.find((b) => b.id === idA);
    const bB = slide.blocks.find((b) => b.id === idB);
    if (!bA || !bB) return;
    if (bA.pos && bB.pos) {
      const posA: PosicaoLivre = [...bA.pos];
      const posB: PosicaoLivre = [...bB.pos];
      editor.atualizarPosicoesLivres(slide.id, { [idA]: posB, [idB]: posA }, true);
    } else {
      editor.swapPositions(idA, idB);
    }
  }

  function preverRascunhoAltL() {
    const antes = capturarRetangulosBlocos(preview ?? null);
    rascunhoAtivoDock = true;
    if (altLSnapshot) {
      editor.restaurarSnapshotSlide(editor.slide.id, altLSnapshot, false);
    }
    editor.aplicarRascunhoParaGrade(editor.slide.id, false);
    animarFlipBlocos(preview ?? null, antes);
  }

  function confirmarRascunhoAltL() {
    const antes = capturarRetangulosBlocos(preview ?? null);
    if (altLSnapshot) {
      ultimoAltLSnapshot = altLSnapshot;
      editor.restaurarSnapshotSlide(editor.slide.id, altLSnapshot, false);
    }
    editor.aplicarRascunhoParaGrade(editor.slide.id, true);
    animarFlipBlocos(preview ?? null, antes);
    altLDockAberto = false;
    rascunhoAtivoDock = false;
    altLSnapshot = null;
    anunciarMensagem(
      'Rascunho compilado em grade (Alt+Shift+L desfaz).',
      'Draft compiled into grid (Alt+Shift+L undoes).',
    );
  }

  function preverLayoutAltL(key: LayoutKey) {
    const antes = capturarRetangulosBlocos(preview ?? null);
    rascunhoAtivoDock = false;
    const idx = layoutsRanqueados.top4.findIndex((item) => item.key === key);
    if (idx >= 0) altLIndice = idx;
    if (altLSnapshot) {
      editor.restaurarSnapshotSlide(editor.slide.id, altLSnapshot, false);
    }
    editor.applyLayout(key);
    animarFlipBlocos(preview ?? null, antes);
  }

  function confirmarLayoutAltL(key: LayoutKey) {
    const antes = capturarRetangulosBlocos(preview ?? null);
    if (altLSnapshot) {
      ultimoAltLSnapshot = altLSnapshot;
      editor.restaurarSnapshotSlide(editor.slide.id, altLSnapshot, false);
    }
    editor.applyLayout(key);
    animarFlipBlocos(preview ?? null, antes);
    altLDockAberto = false;
    rascunhoAtivoDock = false;
    altLSnapshot = null;
    anunciarMensagem('Layout aplicado (Alt+Shift+L desfaz).', 'Layout applied (Alt+Shift+L undoes).');
  }

  function cancelarLayoutAltL() {
    const antes = capturarRetangulosBlocos(preview ?? null);
    if (altLSnapshot) {
      editor.restaurarSnapshotSlide(editor.slide.id, altLSnapshot, false);
      animarFlipBlocos(preview ?? null, antes);
    }
    altLDockAberto = false;
    rascunhoAtivoDock = false;
    altLSnapshot = null;
  }

  function desfazerUltimoAltL() {
    if (!ultimoAltLSnapshot || ultimoAltLSnapshot.id !== editor.slide.id) return;
    const antes = capturarRetangulosBlocos(preview ?? null);
    editor.restaurarSnapshotSlide(editor.slide.id, ultimoAltLSnapshot, true);
    animarFlipBlocos(preview ?? null, antes);
    ultimoAltLSnapshot = null;
    anunciarMensagem('Layout anterior restaurado.', 'Previous layout restored.');
  }

  function converterBlocoPorPrefixo(blockId: BlockId, novoTipo: BlockType, textoLimpo: string) {
    if (somenteLeitura) return;
    const slideId = editor.slide.id;
    inlineEditBlock = null;
    inlineOriginal = null;
    editor.converterTipoBloco(slideId, blockId, novoTipo);
    if (novoTipo === 'titulo' || novoTipo === 'citacao' || novoTipo === 'caixa') {
      editor.updateBlockContent(slideId, blockId, { texto: textoLimpo });
    } else if (novoTipo === 'lista') {
      editor.updateBlockContent(slideId, blockId, { itens: [textoLimpo || 'Item'] });
    } else if (novoTipo === 'codigo') {
      editor.updateBlockContent(slideId, blockId, { codigo: textoLimpo });
    } else if (novoTipo === 'equacao') {
      editor.updateBlockContent(slideId, blockId, { tex: textoLimpo });
    }
    registrarRecenteBloco(novoTipo);
    void tick().then(() => {
      selectForTools(slideId, blockId);
      if (
        novoTipo === 'titulo' ||
        novoTipo === 'lista' ||
        novoTipo === 'citacao' ||
        novoTipo === 'codigo' ||
        novoTipo === 'equacao' ||
        novoTipo === 'caixa'
      ) {
        editBlockInline(blockId);
      }
    });
  }

  function abrirMenuBarraInline(blockId: BlockId, anchor: HTMLElement) {
    if (somenteLeitura) return;
    const slideId = editor.slide.id;
    inlineEditBlock = null;
    inlineOriginal = null;
    selectForTools(slideId, blockId);
    slashPaletteTarget = { blockId, anchor };
  }

  function criarTextoNoVazio(event: MouseEvent) {
    if (somenteLeitura || editMode || editor.swapActive || ajustandoDivisorias || emSangria ||
        previaExperimental || armedType || event.shiftKey || event.defaultPrevented || !preview) return;
    if (!(event.target instanceof Element) || event.target.closest(
      '[data-block],button,input,textarea,select,[contenteditable],.block-quick-pill,.stage-free-overlay,.multi-select-bar,.alt-l-dock,.block-catalog-palette',
    )) return;
    const rect = (preview.querySelector('.deck-content') ?? preview).getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const x = Math.max(0, Math.min(66, ((event.clientX - rect.left) / rect.width) * 100 - 17));
    const y = Math.max(0, Math.min(86, ((event.clientY - rect.top) / rect.height) * 100 - 7));
    event.preventDefault();
    const id = editor.criarBlocoLivre('texto', [x, y, 34, 14]);
    if (id) void tick().then(() => {
      selectForTools(editor.slide.id, id);
      editBlockInline(id);
    });
  }

  let ignorarCliqueDoLaco = false;

  function cliqueNoPalco(event: MouseEvent) {
    if (ignorarCliqueDoLaco && event.detail) {
      ignorarCliqueDoLaco = false;
      event.stopPropagation();
      event.preventDefault();
      return;
    }
    if (somenteLeitura || editMode || inlineEditBlock || editor.swapActive || ajustandoDivisorias ||
        previaExperimental || !(event.target instanceof Element) || !preview) return;
    const bloco = event.target.closest<HTMLElement>('[data-block]');
    const id = bloco?.dataset.block;
    if (!id || event.target.closest('button, a, input, textarea, select, math-field, [contenteditable]')) return;
    if (!event.ctrlKey && !event.metaKey) {
      multiSelectedIds = [];
      return;
    }
    event.stopPropagation();
    event.preventDefault();
    const atuais: BlockId[] = multiSelectedIds.length ? multiSelectedIds : toolBlock ? [toolBlock.id] : [];
    const ids = atuais.includes(id) ? atuais.filter((outro) => outro !== id) : [...atuais, id];
    toolTarget = null;
    selecaoSemContorno = editor.selectedBlock;
    multiSelectedIds = ids.length > 1 ? ids : [];
    if (ids.length === 1) selectForTools(editor.slide.id, ids[0]!);
    if (ids.length > 1) {
      const palco = preview.getBoundingClientRect();
      const caixa = bloco!.getBoundingClientRect();
      multiBarPos = { leftPct: (caixa.left + caixa.width / 2 - palco.left) * 100 / palco.width,
        topPct: (caixa.top - palco.top) * 100 / palco.height };
    }
  }

  function caixasDoLaco(el: HTMLElement): DOMRect[] {
    const formula = el.querySelector('[data-equacao-latex] .latex-math');
    if (formula) return [formula.getBoundingClientRect()];
    const texto = el.querySelector(':scope > p, :scope > h1');
    if (texto && (el.dataset.blockType === 'texto' || el.dataset.blockType === 'titulo')) {
      const intervalo = document.createRange();
      intervalo.selectNodeContents(texto);
      const caixas = Array.from(intervalo.getClientRects()).filter((r) => r.width && r.height);
      if (caixas.length) return caixas;
    }
    return [el.getBoundingClientRect()];
  }

  function iniciarLacoOuCriacao(event: PointerEvent) {
    ignorarCliqueDoLaco = false;
    if (
      somenteLeitura ||
      editMode ||
      editor.swapActive ||
      ajustandoDivisorias ||
      emSangria ||
      event.button !== 0 ||
      !preview
    ) {
      return;
    }
    const target = event.target as Element | null;
    if (
      !target ||
      target.closest('a,input,textarea,select,math-field,[contenteditable="true"]') ||
      (!armedType && target.closest('[data-block]') &&
        (event.shiftKey || !target.closest('[data-block-type="equacao"],[data-block-type="texto"]'))) ||
      target.closest('.pilula-colagem') ||
      target.closest('.block-quick-pill') ||
      target.closest('.stage-free-overlay') ||
      target.closest('.multi-select-bar') ||
      target.closest('.alt-l-dock') ||
      target.closest('.block-catalog-palette') ||
      (target.closest('button') && !target.closest('.deck-vaga'))
    ) {
      return;
    }
    // Se algum bloco estava em edição inline, conclui antes de desenhar ou selecionar no vazio
    if (inlineEditBlock) {
      slideView?.salvarEdicaoInline();
      inlineEditBlock = null;
      inlineOriginal = null;
    }
    const tipoCriar: BlockType | null = armedType ?? (event.shiftKey ? 'texto' : null);
    const criar = tipoCriar !== null;
    if (criar) {
      event.preventDefault();
      event.stopPropagation();
    }
    const inicioEmBloco = target.closest('[data-block]');
    if (!criar && !inicioEmBloco) event.preventDefault();
    const pRect = preview.getBoundingClientRect();
    const startX = event.clientX;
    const startY = event.clientY;
    let moveu = false;

    if (!criar && !inicioEmBloco) {
      multiSelectedIds = [];
      toolTarget = null;
    }

    const onMove = (ev: PointerEvent) => {
      if (Math.hypot(ev.clientX - startX, ev.clientY - startY) < 6) return;
      if (!moveu && !criar) {
        toolTarget = null;
        selecaoSemContorno = editor.selectedBlock;
        window.getSelection()?.removeAllRanges();
      }
      moveu = true;
      const x0 = Math.max(0, Math.min(startX, ev.clientX) - pRect.left);
      const y0 = Math.max(0, Math.min(startY, ev.clientY) - pRect.top);
      const x1 = Math.min(pRect.width, Math.max(startX, ev.clientX) - pRect.left);
      const y1 = Math.min(pRect.height, Math.max(startY, ev.clientY) - pRect.top);
      lacoVisual = {
        x: x0,
        y: y0,
        w: x1 - x0,
        h: y1 - y0,
        criar,
        rotulo: tipoCriar ? `+ ${NOME_DO_TIPO[tipoCriar]}` : undefined,
      };

      if (!criar && preview) {
        const selLeft = Math.min(startX, ev.clientX);
        const selRight = Math.max(startX, ev.clientX);
        const selTop = Math.min(startY, ev.clientY);
        const selBottom = Math.max(startY, ev.clientY);
        const hits: BlockId[] = [];
        let minL = Infinity;
        let maxR = -Infinity;
        let minT = Infinity;
        for (const el of preview.querySelectorAll<HTMLElement>('.deck-content > [data-block]:not([hidden])')) {
          const r = el.getBoundingClientRect();
          if (caixasDoLaco(el).some((c) => c.width && c.height && c.right > selLeft &&
              c.left < selRight && c.bottom > selTop && c.top < selBottom)) {
            const id = el.dataset.block;
            if (id) {
              hits.push(id);
              minL = Math.min(minL, r.left - pRect.left);
              maxR = Math.max(maxR, r.right - pRect.left);
              minT = Math.min(minT, r.top - pRect.top);
            }
          }
        }
        multiSelectedIds = hits;
        if (hits.length >= 2) {
          multiBarPos = {
            leftPct: (((minL + maxR) / 2) / pRect.width) * 100,
            topPct: (minT / pRect.height) * 100,
          };
        }
      }
    };

    const onUp = (ev: PointerEvent) => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      lacoVisual = null;
      if (moveu && !criar) ignorarCliqueDoLaco = true;

      if (criar && tipoCriar) {
        const contentEl = preview?.querySelector<HTMLElement>('.deck-content') ?? preview;
        if (!contentEl) return;
        const cRect = contentEl.getBoundingClientRect();
        const ehTextoDireto = tipoCriar === 'texto' || tipoCriar === 'titulo' || tipoCriar === 'citacao';
        let pos: PosicaoLivre;
        if (moveu && cRect.width > 0 && cRect.height > 0) {
          const x = Math.max(0, Math.min(82, ((Math.min(startX, ev.clientX) - cRect.left) / cRect.width) * 100));
          const y = Math.max(0, Math.min(86, ((Math.min(startY, ev.clientY) - cRect.top) / cRect.height) * 100));
          const w = Math.max(18, Math.min(100 - x, (Math.abs(ev.clientX - startX) / cRect.width) * 100));
          const h = Math.max(12, Math.min(96 - y, (Math.abs(ev.clientY - startY) / cRect.height) * 100));
          pos = [Math.round(x * 10) / 10, Math.round(y * 10) / 10, Math.round(w * 10) / 10, Math.round(h * 10) / 10];
        } else {
          const x = Math.max(2, Math.min(64, ((startX - cRect.left) / Math.max(1, cRect.width)) * 100));
          const y = Math.max(2, Math.min(76, ((startY - cRect.top) / Math.max(1, cRect.height)) * 100));
          pos = [Math.round(x * 10) / 10, Math.round(y * 10) / 10, 34, ehTextoDireto ? 14 : 28];
        }
        const novoId = editor.criarBlocoLivre(tipoCriar, pos);
        if (armedType && !ev.shiftKey) {
          armedType = null;
          cursorArmadoPos = null;
        }
        if (novoId) {
          void tick().then(() => {
            selectForTools(editor.slide.id, novoId);
            if (ehTextoDireto) editBlockInline(novoId);
          });
        }
        return;
      }

      if (moveu && multiSelectedIds.length === 1) {
        const unicoId = multiSelectedIds[0]!;
        multiSelectedIds = [];
        selectForTools(editor.slide.id, unicoId);
      }
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  }

  function aoTeclarNoPalco(event: KeyboardEvent) {
    if (somenteLeitura || document.querySelector('dialog:modal')) return;
    if ((event.ctrlKey || event.metaKey) && event.code === 'KeyV') {
      simplesAte = event.shiftKey ? performance.now() + 1500 : 0;
    }
    if (event.key === 'Escape' && menuColagem) {
      menuColagem = null;
      return;
    }
    if (event.altKey && event.code === 'KeyL') {
      if (editMode || ajustandoDivisorias) return;
      event.preventDefault();
      if (event.shiftKey) {
        desfazerUltimoAltL();
      } else if (altLDockAberto) {
        ciclarProximoLayoutAltL();
      } else {
        abrirDockAltL();
      }
      return;
    }
    if ((event.ctrlKey || event.metaKey) && event.code === 'KeyG' && multiSelectedIds.length >= 2) {
      if (resultadoUnificacao.ok) {
        event.preventDefault();
        executarUnificacaoMultipla();
      }
      return;
    }
    if (event.key === 'Escape') {
      if (armedType) {
        event.preventDefault();
        armedType = null;
        cursorArmadoPos = null;
        return;
      }
      if (paletaInserirAncora) {
        event.preventDefault();
        paletaInserirAncora = null;
        return;
      }
      if (slashPaletteTarget) {
        event.preventDefault();
        slashPaletteTarget = null;
        return;
      }
      if (multiSelectedIds.length > 0) {
        event.preventDefault();
        multiSelectedIds = [];
      }
      return;
    }
    const alvoTexto =
      document.activeElement instanceof HTMLElement &&
      (document.activeElement.isContentEditable ||
        document.activeElement.tagName === 'INPUT' ||
        document.activeElement.tagName === 'TEXTAREA' ||
        document.activeElement.tagName === 'MATH-FIELD' ||
        document.activeElement.tagName === 'SELECT');
    if (!alvoTexto && !editMode && !inlineEditBlock && !ajustandoDivisorias && toolBlock && toolTarget) {
      if (atalhoDoBlocoSelecionado(event, toolBlock)) return;
    }
    if (
      !alvoTexto &&
      !editMode &&
      !inlineEditBlock &&
      !ajustandoDivisorias &&
      !event.ctrlKey &&
      !event.metaKey &&
      !event.altKey &&
      event.key.toLowerCase() === 'b'
    ) {
      const btn = document.getElementById('slide-inserir-trigger');
      if (btn) {
        event.preventDefault();
        paletaInserirAncora = paletaInserirAncora ? null : btn;
      }
    }
  }

  /** Atalhos com um bloco selecionado: Enter edita, Delete exclui, Ctrl+D duplica, setas movem, Esc solta. */
  function atalhoDoBlocoSelecionado(event: KeyboardEvent, bloco: NonNullable<typeof toolBlock>): boolean {
    if (document.querySelector('dialog:modal')) return false;
    const ctrl = event.ctrlKey || event.metaKey;
    if (!ctrl && !event.altKey && event.key === 'Tab' && !event.defaultPrevented) {
      const { visiveis } = ordenarBlocosVisualmente(editor.slide);
      const atual = visiveis.findIndex((b) => b.id === bloco.id);
      if (atual < 0 || visiveis.length < 2) return false;
      const indice = (atual + (event.shiftKey ? -1 : 1) + visiveis.length) % visiveis.length;
      event.preventDefault();
      selectForTools(editor.slide.id, visiveis[indice]!.id);
      return true;
    }
    if (!ctrl && !event.altKey && event.key === 'Enter') {
      event.preventDefault();
      editBlockInline(bloco.id);
      return true;
    }
    if (!ctrl && !event.altKey && (event.key === 'Delete' || event.key === 'Backspace')) {
      event.preventDefault();
      toolTarget = null;
      editor.removeBlock(bloco.id);
      return true;
    }
    if (ctrl && !event.shiftKey && event.code === 'KeyD') {
      event.preventDefault();
      duplicarBlocoDoPalco(bloco.id);
      return true;
    }
    if (!ctrl && !event.altKey && event.key === 'Escape') {
      event.preventDefault();
      toolTarget = null;
      selecaoSemContorno = editor.selectedBlock;
      return true;
    }
    const passo = event.shiftKey ? 5 : 1;
    const delta: Record<string, [number, number]> = {
      ArrowLeft: [-passo, 0],
      ArrowRight: [passo, 0],
      ArrowUp: [0, -passo],
      ArrowDown: [0, passo],
    };
    const d = delta[event.key];
    if (d && !ctrl && !event.altKey && bloco.pos) {
      event.preventDefault();
      const [x, y, w, h] = bloco.pos;
      const nx = Math.max(0, Math.min(100 - w, x + d[0]));
      const ny = Math.max(0, Math.min(100 - h, y + d[1]));
      editor.atualizarPosicoesLivres(editor.slide.id, { [bloco.id]: [nx, ny, w, h] }, true);
      return true;
    }
    return false;
  }

  function executarUnificacaoMultipla() {
    if (multiSelectedIds.length < 2 || !resultadoUnificacao.ok) return;
    const unificadoId = editor.unificarBlocosNoSlide(editor.slide.id, multiSelectedIds);
    multiSelectedIds = [];
    if (unificadoId) {
      anunciarMensagem('Blocos unificados.', 'Blocks merged.');
    }
  }

  function executarExclusaoMultipla() {
    if (!multiSelectedIds.length) return;
    editor.removerBlocos(editor.slide.id, multiSelectedIds);
    multiSelectedIds = [];
    toolTarget = null;
  }

  const toolBlock = $derived(
    toolTarget?.slideId === editor.slide.id
      ? editor.slide.blocks.find((block) => block.id === toolTarget?.blockId)
      : undefined,
  );
  const findBlockElement = (blockId: BlockId) =>
    preview?.querySelector<HTMLElement>(`[data-block="${CSS.escape(blockId)}"]`);

  // Ao converter o tipo de um bloco (ex.: texto -> dinamico), o DeckSlide desmonta o elemento antigo
  // e monta um novo nó DOM com o mesmo data-block; re-ancoramos toolTarget automaticamente.
  $effect(() => {
    const alvo = toolTarget;
    const tipoAtual = toolBlock?.type;
    if (!alvo || !tipoAtual) return;
    if (alvo.anchor.isConnected) return;
    const { slideId, blockId } = alvo;
    void tick().then(() => {
      if (toolTarget?.blockId !== blockId || editor.slide.id !== slideId) return;
      const novoAnchor = findBlockElement(blockId);
      if (novoAnchor) {
        toolTarget = { slideId, blockId, anchor: novoAnchor };
      } else {
        toolTarget = null;
      }
    });
  });

  function selectForTools(slideId: number, blockId: BlockId) {
    selecaoSemContorno = null;
    onselectblock(slideId, blockId);
    const anchor = findBlockElement(blockId);
    if (anchor) toolTarget = { slideId, blockId, anchor };
    if (editor.slide.blocks.find((block) => block.id === blockId)?.type === 'figura') {
      registrarFigura('palco: figura selecionada', {
        slideId,
        blockId,
        achouElemento: Boolean(anchor),
        slideAtual: editor.slide.id,
      });
    }
  }
  // Diagnóstico: um clique na figura que o palco ignora (modo de edição ou troca de
  // posições ligados) não chega a `selectForTools` — sem isso, o log ficaria mudo.
  $effect(() => {
    const alvo = preview;
    if (!alvo) return;
    const aoClicar = (event: MouseEvent) => {
      const bloco = (event.target as Element | null)?.closest?.<HTMLElement>('[data-block-type="figura"]');
      if (!bloco) return;
      registrarFigura('palco: clique na figura', {
        blockId: bloco.dataset.block,
        modoEdicao: editMode,
        trocaDePosicao: editor.swapActive,
        editandoNoPalco: inlineEditBlock,
        selecionavel: bloco.classList.contains('is-selectable'),
      });
    };
    alvo.addEventListener('click', aoClicar, true);
    return () => alvo.removeEventListener('click', aoClicar, true);
  });
  let ultimoSlideId = editor.slide.id;
  $effect(() => {
    const slideAtualId = editor.slide.id;
    const trocouSlide = slideAtualId !== ultimoSlideId;
    ultimoSlideId = slideAtualId;
    if (editMode || editor.swapActive || toolTarget?.slideId !== slideAtualId) toolTarget = null;
    if (inlineEditBlock && (trocouSlide || editMode || editor.swapActive)) {
      if (!trocouSlide) slideView?.salvarEdicaoInline();
      inlineEditBlock = null;
      inlineOriginal = null;
    }
  });
  // Cada componente sob demanda baixa no primeiro motivo para aparecer.
  const avisarFalhaDeCarga = (nome: string) => (erro: unknown) =>
    console.warn(`[nuwell:lazy] Falha ao carregar ${nome}:`, erro);
  $effect(() => {
    if (editor.timerEnabled) void TimerReadoutLoader.pedir().catch(avisarFalhaDeCarga('TimerReadout'));
  });
  $effect(() => {
    if (slideNotes.isOpen) void SlideNotesCardLoader.pedir().catch(avisarFalhaDeCarga('SlideNotesCard'));
  });
  let notesTrigger = $state<HTMLButtonElement>();
  let notesReturnFocus: HTMLElement | null = null;
  const editModeStorageKey = 'nuwell:slide-inline-edit-mode';
  const storage = armazenamentoLocal();

  onMount(() => {
    editMode = storage.ler(editModeStorageKey) === 'true';
  });

  function setEditMode(enabled: boolean) {
    editMode = enabled;
    storage.gravar(editModeStorageKey, String(enabled));
  }

  /** Sai do modo de edição de texto, gravando o campo em edição antes de fechar. */
  function sairDoModoEdicao() {
    if (inlineEditBlock) {
      slideView?.salvarEdicaoInline();
      inlineEditBlock = null;
      inlineOriginal = null;
    }
    setEditMode(false);
  }

  // O banner do topo promete Esc: quem o cumpre é este ouvinte, e só com o modo
  // ligado. Um campo de edição inline trata o próprio Esc antes (defaultPrevented).
  $effect(() => {
    if (!editMode) return;
    const aoTeclar = (evento: KeyboardEvent) => {
      if (evento.key !== 'Escape' || evento.defaultPrevented) return;
      if (document.querySelector('dialog:modal')) return;
      evento.preventDefault();
      sairDoModoEdicao();
    };
    window.addEventListener('keydown', aoTeclar);
    return () => window.removeEventListener('keydown', aoTeclar);
  });

  // --- Popover rápido de layout ---------------------------------------------
  /** Os layouts mais usados no dia a dia; o seletor completo fica em "Mais opções". */
  const LAYOUTS_RAPIDOS: readonly { key: LayoutKey; pt: string; en: string }[] = [
    { key: 'coluna', pt: 'Uma coluna', en: 'One column' },
    { key: 'stack', pt: 'Empilhado', en: 'Stacked' },
    { key: 'columns', pt: 'Duas colunas', en: 'Two columns' },
    { key: 'center', pt: 'Título central', en: 'Centered title' },
    { key: 'split', pt: 'Dividido', en: 'Split' },
    { key: 'photo', pt: 'Imagem em destaque', en: 'Featured image' },
  ];
  let layoutAberto = $state(false);
  let layoutGatilho = $state<HTMLButtonElement>();

  function aplicarLayoutRapido(key: LayoutKey) {
    editor.applyLayout(key);
    layoutAberto = false;
  }

  function abrirMaisOpcoesDeSlide() {
    layoutAberto = false;
    onsettings();
  }

  $effect(() => {
    if (!layoutAberto) return;
    const aoApontar = (evento: PointerEvent) => {
      const alvo = evento.target;
      if (alvo instanceof Node && layoutGatilho?.contains(alvo)) return;
      if (alvo instanceof Element && alvo.closest('.stage-layout-popover')) return;
      layoutAberto = false;
    };
    const aoTeclar = (evento: KeyboardEvent) => {
      if (evento.key !== 'Escape') return;
      evento.preventDefault();
      layoutAberto = false;
      layoutGatilho?.focus({ preventScroll: true });
    };
    window.addEventListener('pointerdown', aoApontar, true);
    window.addEventListener('keydown', aoTeclar);
    return () => {
      window.removeEventListener('pointerdown', aoApontar, true);
      window.removeEventListener('keydown', aoTeclar);
    };
  });

  // --- Arquivos soltos ou colados no palco ----------------------------------
  let arquivosArrastando = $state(false);
  let inserindoArquivos = $state(false);
  const arrastaArquivos = (evento: DragEvent) => Boolean(evento.dataTransfer?.types.includes('Files'));

  function aceitarArquivosNoPalco(evento: DragEvent) {
    if (somenteLeitura || !arrastaArquivos(evento)) return;
    evento.preventDefault();
    if (evento.dataTransfer) evento.dataTransfer.dropEffect = ajustandoDivisorias ? 'none' : 'copy';
    arquivosArrastando = !ajustandoDivisorias;
  }

  function sairDoArrastoDeArquivos(evento: DragEvent) {
    if (!arquivosArrastando) return;
    const destino = evento.relatedTarget;
    if (destino instanceof Node && (evento.currentTarget as HTMLElement | null)?.contains(destino)) return;
    arquivosArrastando = false;
  }

  function soltarArquivosNoPalco(evento: DragEvent) {
    if (somenteLeitura || !arrastaArquivos(evento)) return;
    evento.preventDefault();
    arquivosArrastando = false;
    if (ajustandoDivisorias) return;
    const arquivos = Array.from(evento.dataTransfer?.files ?? []);
    if (arquivos.length) void inserirArquivos(arquivos);
  }

  type MenuColagem = {
    base: Slide; opcoes: Opcao[]; atual: number; ancora: HTMLElement; revisao: number;
  };
  let menuColagem = $state.raw<MenuColagem | null>(null);
  let ultimaCopia = '';
  let repeticao = 0;
  let simplesAte = 0;

  function ignorarTransferencia(evento: ClipboardEvent) {
    const editavel = 'input,textarea,select,[contenteditable]:not([contenteditable="false"]),math-field,[role="textbox"]';
    return somenteLeitura || ajustandoDivisorias || evento.defaultPrevented || previaExperimental ||
      document.querySelector('dialog:modal') || document.activeElement?.closest(editavel) ||
      (evento.target instanceof Element && evento.target.closest(editavel));
  }

  function copiarNoPalco(evento: ClipboardEvent) {
    if (ignorarTransferencia(evento) || !evento.clipboardData || window.getSelection()?.toString()) return;
    const ids = multiSelectedIds.length ? multiSelectedIds : toolBlock ? [toolBlock.id] : [];
    const blocos = editor.copiarBlocos(ids);
    if (!blocos.length) return;
    const json = JSON.stringify(blocos);
    const texto = blocos.map((b) => {
      if (b.type === 'tabela') return [b.data.cabecalhos, ...b.data.linhas].map((l) => l.join('\t')).join('\n');
      if (b.type === 'lista') return b.data.itens.map((v) => '- ' + v).join('\n');
      const dados = b.data as Record<string, unknown>;
      return ['texto', 'latex', 'codigo', 'titulo', 'mermaid', 'tikz', 'imagem', 'url']
        .map((k) => dados[k]).find((v) => typeof v === 'string' && v) ?? NOME_DO_TIPO[b.type];
    }).join('\n\n');
    const envelope = document.createElement('div');
    envelope.dataset.nuwellBlocos = json;
    envelope.textContent = texto;
    evento.clipboardData.setData('text/plain', texto);
    evento.clipboardData.setData('text/html', envelope.outerHTML);
    evento.clipboardData.setData(MIME_BLOCOS, json);
    evento.preventDefault();
    ultimaCopia = '';
    repeticao = 0;
    editor.announcement = blocos.length === 1 ? 'Bloco copiado.' : blocos.length + ' blocos copiados.';
  }

  function aplicarColagem(base: Slide, opcoes: Opcao[], atual = 0) {
    const opcao = opcoes[atual];
    if (!opcao || somenteLeitura || base.id !== editor.slide.id) return;
    const ids = editor.colarOpcao(base, opcao);
    if (!ids.length) {
      editor.announcement = 'Não foi possível inserir esses blocos.';
      return;
    }
    menuColagem = null;
    toolTarget = null;
    multiSelectedIds = [];
    if (opcao.slides) return;
    const revisao = editor.actionRevision;
    void tick().then(() => {
      if (base.id !== editor.slide.id || editor.actionRevision !== revisao) return;
      const ancora = findBlockElement(ids[0]!);
      if (!ancora) return;
      if (opcao.blocos.length > 1 && !opcao.blocos[0]?.original) {
        ancora.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      }
      if (ids.length === 1) selectForTools(base.id, ids[0]!);
      else if (opcao.blocos[0]?.original) {
        multiSelectedIds = ids;
        multiBarPos = { leftPct: 50, topPct: 12 };
      }
      if (opcoes.length > 1) menuColagem = { base, opcoes, atual, ancora, revisao };
    });
  }

  function colarArquivos(evento: ClipboardEvent) {
    if (ignorarTransferencia(evento)) return;
    const dados = evento.clipboardData;
    if (!dados) return;
    const texto = dados.getData('text/plain') || dados.getData('text/uri-list').split(/\r?\n/).find((v) => v && !v.startsWith('#')) || '';
    const html = dados.getData('text/html');
    const base = clonarJson(editor.slide);
    const alvo = menuColagem?.revisao === editor.actionRevision || multiSelectedIds.length ? undefined : toolBlock;
    menuColagem = null;
    const simples = performance.now() < simplesAte;
    simplesAte = 0;
    if (simples && texto) {
      evento.preventDefault();
      aplicarColagem(base, [{ nome: 'Texto', blocos: [{ type: 'texto', data: { texto } }] }]);
      return;
    }
    let json = dados.getData(MIME_BLOCOS);
    if (!json && html.includes('data-nuwell-blocos')) {
      const t = document.createElement('template');
      t.innerHTML = html;
      json = t.content.querySelector<HTMLElement>('[data-nuwell-blocos]')?.dataset.nuwellBlocos ?? '';
    }
    if (json) {
      try {
        const blocos: Block[] = JSON.parse(json);
        if (Array.isArray(blocos) && blocos.length && blocos.every((b) => b && Object.hasOwn(NOME_DO_TIPO, b.type)
          && b.data && typeof b.data === 'object' && typeof b.id === 'string' && Array.isArray(b.pos) && b.pos.length === 4 && b.pos.every(Number.isFinite))) {
          evento.preventDefault();
          repeticao = json === ultimaCopia ? repeticao + 1 : 1;
          ultimaCopia = json;
          aplicarColagem(base, [{ nome: 'Blocos', blocos: deslocarGrupo(blocos, repeticao) }]);
          return;
        }
      } catch { /* Um envelope inválido ainda pode conter texto legível. */ }
    }
    const arquivos = Array.from(dados.files);
    const imagem = arquivos.length === 1 && extensaoDeImagem(arquivos[0]!) ? arquivos[0] : null;
    if (arquivos.length && !imagem) {
      evento.preventDefault();
      void inserirArquivos(arquivos);
      return;
    }
    if (!texto.trim() && !imagem && !html) return;
    evento.preventDefault();
    const revisao = editor.actionRevision;
    function inserir(figura?: Entrada) {
      if (editor.actionRevision !== revisao || base.id !== editor.slide.id) return;
      const opcoes = opcoesColagem(texto, html, alvo, figura);
      if (!texto.trim() && opcoes[0]?.blocos[0]?.type === 'texto' && !opcoes[0].blocos[0].data.texto) return;
      aplicarColagem(base, opcoes);
    }
    if (!imagem) return inserir();
    if (imagem.type === 'image/svg+xml') {
      void imagem.text().then((svg) => inserir({ type: 'figura', data: {
        imagem: 'data:image/svg+xml,' + encodeURIComponent(svg), alt: imagem.name, legenda: '',
      } })).catch(() => { editor.announcement = 'Falha ao ler o SVG.'; });
      return;
    }
    const leitor = new FileReader();
    leitor.onload = () => inserir({ type: 'figura', data: { imagem: leitor.result, alt: imagem.name, legenda: '' } });
    leitor.onerror = () => { if (texto || html) inserir(); else editor.announcement = 'Falha ao ler a imagem.'; };
    leitor.readAsDataURL(imagem);
  }

  /** Extensão da imagem pelo tipo do arquivo; sem tipo, pelo nome. */
  function extensaoDeImagem(arquivo: File): string | null {
    const porTipo = Object.entries(TIPOS_DE_IMAGEM).find(([, tipo]) => tipo === arquivo.type)?.[0];
    if (porTipo) return porTipo;
    const extensao = extensaoDoArquivo(arquivo.name);
    return extensao && TIPOS_DE_IMAGEM[extensao] ? extensao : null;
  }

  /** CSV/TSV em cabeçalho + linhas, com aspas, vírgula ou tabulação e colunas alinhadas. */
  function tabelaDeDelimitado(texto: string, delimitador: string): { cabecalhos: string[]; linhas: string[][] } | null {
    const linhas: string[][] = [];
    let campo = '';
    let linha: string[] = [];
    let entreAspas = false;
    for (let i = 0; i < texto.length; i++) {
      const caractere = texto[i]!;
      if (entreAspas) {
        if (caractere !== '"') campo += caractere;
        else if (texto[i + 1] === '"') {
          campo += '"';
          i++;
        } else entreAspas = false;
      } else if (caractere === '"') entreAspas = true;
      else if (caractere === delimitador) {
        linha.push(campo);
        campo = '';
      } else if (caractere === '\n') {
        linha.push(campo);
        linhas.push(linha);
        linha = [];
        campo = '';
      } else if (caractere !== '\r') campo += caractere;
    }
    if (campo || linha.length) {
      linha.push(campo);
      linhas.push(linha);
    }
    const preenchidas = linhas.filter((celulas) => celulas.some((celula) => celula.trim() !== ''));
    if (!preenchidas.length) return null;
    const cabecalhos = preenchidas[0]!.map((celula) => celula.trim());
    const largura = cabecalhos.length;
    if (!largura) return null;
    return {
      cabecalhos,
      linhas: preenchidas
        .slice(1)
        .map((celulas) => Array.from({ length: largura }, (_, i) => (celulas[i] ?? '').trim())),
    };
  }

  async function inserirArquivos(arquivos: readonly File[]) {
    if (inserindoArquivos) return;
    inserindoArquivos = true;
    const projeto = autossave.nome || slugDoTitulo(editor.title);
    let figuras = 0;
    let codigos = 0;
    let tabelas = 0;
    let semProjeto = 0;
    let recusados = 0;
    try {
      for (const arquivo of arquivos) {
        const extensao = extensaoDeImagem(arquivo);
        if (extensao) {
          if (!autossave.nome) {
            semProjeto++;
            continue;
          }
          const nome = `fig-${Date.now().toString(36)}.${extensao}`;
          const imagem = await salvarImagemProjeto(projeto, nome, arquivo);
          await pastaLocal.espelharImagem(projeto, nome, arquivo);
          editor.addBlockWithData('figura', { imagem, alt: arquivo.name.replace(/\.[^.]+$/, '') });
          figuras++;
          continue;
        }
        if (ehArquivoCodigo(arquivo.name)) {
          const codigo = await arquivo.text();
          editor.addBlockWithData('codigo', { codigo, linguagem: linguagemPorExtensao(arquivo.name) ?? '' });
          codigos++;
          continue;
        }
        if (/\.(csv|tsv)$/i.test(arquivo.name)) {
          const dados = tabelaDeDelimitado(await arquivo.text(), /\.tsv$/i.test(arquivo.name) ? '\t' : ',');
          if (!dados) {
            recusados++;
            continue;
          }
          editor.addBlockWithData('tabela', dados);
          tabelas++;
          continue;
        }
        recusados++;
      }
      const partes: string[] = [];
      if (figuras) partes.push(idioma.atual === 'pt-BR' ? `${figuras} imagem(ns)` : `${figuras} image(s)`);
      if (codigos) partes.push(idioma.atual === 'pt-BR' ? `${codigos} código(s)` : `${codigos} source file(s)`);
      if (tabelas) partes.push(idioma.atual === 'pt-BR' ? `${tabelas} tabela(s)` : `${tabelas} table(s)`);
      const anuncio: string[] = [];
      if (partes.length)
        anuncio.push(
          idioma.atual === 'pt-BR'
            ? `Inserido no slide: ${partes.join(', ')}.`
            : `Inserted in the slide: ${partes.join(', ')}.`,
        );
      if (semProjeto)
        anuncio.push(
          idioma.atual === 'pt-BR'
            ? 'Abra um projeto para inserir imagens por arrasto.'
            : 'Open a project to insert images by drag.',
        );
      if (recusados)
        anuncio.push(
          idioma.atual === 'pt-BR' ? 'Arquivos não reconhecidos foram ignorados.' : 'Unrecognized files were ignored.',
        );
      if (anuncio.length) editor.announcement = anuncio.join(' ');
    } catch (erro) {
      editor.announcement =
        erro instanceof Error
          ? erro.message
          : idioma.atual === 'pt-BR'
            ? 'Não foi possível inserir os arquivos.'
            : 'Could not insert the files.';
    } finally {
      inserindoArquivos = false;
    }
  }

  // Trocar é trocar os nomes na grade: a fonte se ajusta à célula nova pelo CSS (`.swapped-position`).
  function choose(block: BlockId) {
    const source = editor.swapSource;
    if (!source) {
      editor.chooseSwapSource(block);
      return;
    }
    if (source === block) {
      editor.clearSwapSource();
      return;
    }
    editor.swapPositions(source, block);
  }

  const showStageCodeMonitor = $derived(codeActivityStore.monitorVisivel);

  $effect(() => {
    if (showStageCodeMonitor) {
      void CodeActivityMonitorLoader.pedir().catch(avisarFalhaDeCarga('CodeActivityMonitor'));
    }
  });

  async function handleStageCodeActivity(
    slideId: number,
    block: Extract<import('../types').Block, { type: 'codigo' }>,
    mode: 'typing' | 'reconstruction' | 'free' | 'gaps',
  ) {
    if (mode === 'gaps') {
      await ConfigurarLacunasLoader.pedir().catch(avisarFalhaDeCarga('ConfigurarAtividadeLacunasDialog'));
      lacunasAlvo = { slideId, block };
      return;
    }
    const [, { iniciarAtividadeDoBloco }] = await Promise.all([
      CodeActivityMonitorLoader.pedir().catch(avisarFalhaDeCarga('CodeActivityMonitor')),
      import('../blocos/codigo/atividades/sessaoAtividadeCodigo'),
    ]);
    iniciarAtividadeDoBloco({
      slideId,
      slides: editor.slides,
      fallbackSlide: editor.slide,
      block,
      mode,
    });
  }

  async function confirmarLacunasPalco(
    configLacunas: import('../blocos/codigo/atividades/sessaoAtividadeCodigo').ConfiguracaoAtividadeLacunas,
  ) {
    const alvo = lacunasAlvo;
    lacunasAlvo = null;
    if (!alvo) return;
    const [, { iniciarAtividadeDoBloco }] = await Promise.all([
      CodeActivityMonitorLoader.pedir().catch(avisarFalhaDeCarga('CodeActivityMonitor')),
      import('../blocos/codigo/atividades/sessaoAtividadeCodigo'),
    ]);
    iniciarAtividadeDoBloco({
      slideId: alvo.slideId,
      slides: editor.slides,
      fallbackSlide: editor.slide,
      block: alvo.block,
      mode: 'gaps',
      configLacunas,
    });
  }

  const showStageLiveMonitor = $derived(liveActivityStore.monitorVisivel);
  $effect(() => {
    if (showStageLiveMonitor) void LiveActivityMonitorLoader.pedir().catch(avisarFalhaDeCarga('LiveActivityMonitor'));
  });

  async function handleStageActivity(slideId: number, block: Extract<import('../types').Block, { type: 'atividade' }>) {
    const [, { iniciarAtividadeInterativa }] = await Promise.all([
      LiveActivityMonitorLoader.pedir().catch(avisarFalhaDeCarga('LiveActivityMonitor')),
      import('../blocos/atividade/sessaoAtividade'),
    ]);
    await iniciarAtividadeInterativa({ slideId, slides: editor.slides, fallbackSlide: editor.slide, block });
  }

  async function handleStageEndActivity() {
    const { encerrarAtividadeInterativa } = await import('../blocos/atividade/sessaoAtividade');
    await encerrarAtividadeInterativa();
  }

  function toggleEditMode() {
    if (editMode || inlineEditBlock) slideView?.salvarEdicaoInline();
    if (inlineEditBlock) {
      inlineEditBlock = null;
      return;
    }
    if (editMode) {
      setEditMode(false);
      return;
    }
    if (editor.swapActive) editor.setSwapMode(false);
    setEditMode(true);
  }

  function editBlockInline(blockId: BlockId) {
    if (inlineEditBlock) slideView?.salvarEdicaoInline();
    if (inlineEditBlock === blockId) {
      inlineEditBlock = null;
      return;
    }
    // A atividade e a cena 3D não têm campo inline: o botão e o duplo clique abrem direto o estúdio.
    const tipo = editor.slide.blocks.find((bloco) => bloco.id === blockId)?.type;
    if (tipo === 'atividade' || tipo === 'cena3d') {
      if (editor.swapActive) editor.setSwapMode(false);
      selectForTools(editor.slide.id, blockId);
      if (estadoEstudio.abrir(editor.slide.id, blockId) && tipo === 'atividade')
        estadoEstudio.ferramentaAtiva = 'activityContent';
      return;
    }
    if (editor.swapActive) editor.setSwapMode(false);
    const original = editor.slide.blocks.find((block) => block.id === blockId);
    inlineOriginal = original
      ? { slideId: editor.slide.id, blockId, data: JSON.parse(JSON.stringify(original.data)) }
      : null;
    inlineEditBlock = blockId;
    void tick().then(() => {
      const block = findBlockElement(blockId);
      const field = block?.querySelector<HTMLElement>('[data-inline-block], math-field');
      if (field) {
        field.focus({ preventScroll: true });
        return;
      }
      // Bloco sem campo de texto inline (figura, dinâmico, 3D, formas…): o duplo clique abre o estúdio.
      if (inlineEditBlock === blockId) {
        inlineEditBlock = null;
        inlineOriginal = null;
      }
      abrirEstudioDoBloco(blockId);
    });
  }

  function cancelBlockInline() {
    const original = inlineOriginal;
    inlineEditBlock = null;
    inlineOriginal = null;
    if (original) editor.updateBlockContent(original.slideId, original.blockId, original.data);
  }

  function abrirEstudioDoBloco(blockId: BlockId) {
    if (inlineEditBlock) {
      slideView?.salvarEdicaoInline();
      inlineEditBlock = null;
      inlineOriginal = null;
    }
    const bloco = editor.slide.blocks.find((item) => item.id === blockId);
    if (!bloco) return;
    if (bloco.type === 'titulo') {
      abrirEstudioTitulo(editor.slide.id, blockId);
      return;
    }
    const figura = bloco.type === 'figura';
    if (figura) registrarFigura('palco: clicou em Configurar bloco', { slideId: editor.slide.id, blockId });
    const abriu = estadoEstudio.abrir(editor.slide.id, blockId);
    if (figura) {
      registrarFigura(abriu ? 'palco: estúdio pedido' : 'palco: estúdio NÃO abriu (bloco não encontrado)', {
        slideId: editor.slide.id,
        blockId,
      });
    }
  }

  function duplicarBlocoDoPalco(blockId: BlockId, posLivre?: PosicaoLivre) {
    const novoId = editor.duplicateBlock(blockId, posLivre);
    if (novoId) {
      void tick().then(() => selectForTools(editor.slide.id, novoId));
    }
    return novoId;
  }

  function configurarBloco(slideId: number, blockId: BlockId, catalogos = false) {
    if (slideId !== editor.slide.id || editor.swapActive) return;
    selectForTools(slideId, blockId);
    if (!estadoEstudio.abrir(slideId, blockId)) return;
    const bloco = editor.slide.blocks.find((item) => item.id === blockId);
    if (bloco?.type !== 'objeto3d') return;
    // O catálogo pede a aba Modelo; a configuração normal volta à última aba usada neste bloco.
    if (catalogos || !bloco.data.modelo.arquivo) estadoEstudio.ferramentaAtiva = 'object3dModel';
    uiObjeto3d.catalogoAberto = catalogos;
  }

  function editBlockOnDoubleClick(slideId: number, blockId: BlockId) {
    if (slideId !== editor.slide.id || editor.swapActive || editMode || inlineEditBlock === blockId) return;
    selectForTools(slideId, blockId);
    editBlockInline(blockId);
  }

  function selectSlide(index: number) {
    if (index < 0 || index >= editor.slides.length || index === editor.active) return;
    if (inlineEditBlock) {
      slideView?.salvarEdicaoInline();
      inlineEditBlock = null;
      inlineOriginal = null;
    }
    if (onselectslide) onselectslide(index);
    else editor.active = index;
  }

  function toggleNotes() {
    if (slideNotes.isOpen) {
      slideNotes.close();
      notesTrigger?.focus({ preventScroll: true });
      return;
    }
    notesReturnFocus = document.activeElement instanceof HTMLElement ? document.activeElement : (notesTrigger ?? null);
    slideNotes.open();
  }

  function closeNotes() {
    slideNotes.close();
    const target = notesReturnFocus?.isConnected ? notesReturnFocus : notesTrigger;
    target?.focus({ preventScroll: true });
  }

  let entropyHighlight = $state<BlockId | null>(null);

  $effect(() => {
    if (!editor.entropyEnabled) entropyHighlight = null;
  });

  /** Anúncio curto para leitores de tela, no idioma da interface. */
  function anunciarMensagem(pt: string, en: string) {
    editor.announcement = idioma.atual === 'pt-BR' ? pt : en;
  }

  function ativarFragmentacaoSlide() {
    if (somenteLeitura) return;
    if (editor.slide.autoFragment !== true) {
      editor.registrarGesto();
      editor.slide.autoFragment = true;
    }
    if (presentationMotion.animation.mode === 'static') {
      presentationMotion.updateAnimation('mode', 'reveal');
    }
    if (presentationMotion.animation.granularity.list === 'block') {
      presentationMotion.updateGranularity('list', 'item');
    }
    anunciarMensagem('Revelação progressiva ativada.', 'Progressive reveal enabled.');
  }

  function quebrarBlocoAnimadoSlide(blockId?: BlockId) {
    if (somenteLeitura) return;
    if (editor.splitBlockIntoAnimatedBlocks(editor.slide.id, blockId)) {
      if (presentationMotion.animation.mode === 'static') {
        presentationMotion.updateAnimation('mode', 'reveal');
      }
      anunciarMensagem('Bloco quebrado em etapas animadas.', 'Block split into animated steps.');
    }
  }

  function otimizarDeckSlide() {
    if (somenteLeitura) return null;
    const res = editor.optimizeDeckEntropy(contentScale.value);
    if (
      res.passos.some((p) => p.acao === 'ativar-fragmentacao' || p.acao === 'quebrar-blocos-animados') &&
      presentationMotion.animation.mode === 'static'
    ) {
      presentationMotion.updateAnimation('mode', 'reveal');
    }
    return res;
  }

  function ativarRolagemSlide() {
    if (!somenteLeitura && editor.slide.grid && !editor.slide.grid.rolagem) {
      editor.registrarGesto();
      editor.slide.grid = { ...editor.slide.grid, rolagem: true };
    }
    if (!contentScale.alturaAcompanha) contentScale.toggleAltura();
    anunciarMensagem('Rolagem vertical ativada.', 'Vertical scrolling enabled.');
  }

  /** Arrasto das divisórias da grade: um passo de histórico por gesto, no editor. */
  function redimensionarGrade(acao: AcaoDeGrade) {
    if (somenteLeitura) return;
    editor.aplicarGestoDeGrade(acao);
  }

  function redistribuirTabela(linhas: number[]) {
    if (somenteLeitura || deveRolarConteudo) return;
    editor.registrarGesto();
    editor.slide.grid = { ...editor.slide.grid, linhas: [...linhas] };
    anunciarMensagem(
      'Espaço redistribuído entre a tabela e o texto.',
      'Space redistributed between the table and text.',
    );
  }

  function reequilibrarGradeSlide() {
    if (somenteLeitura || !editor.slide.grid || editor.slide.grid.colunas.length < 2) return;
    if (editor.balanceGridColumns()) anunciarMensagem('Colunas da grade equilibradas.', 'Grid columns balanced.');
  }

  function corrigirContrasteBloco(blockId: BlockId) {
    if (somenteLeitura) return;
    const bloco = editor.slide.blocks.find((b) => b.id === blockId);
    if (!bloco?.aparencia) return;
    const proxima = { ...bloco.aparencia };
    delete proxima.corTexto;
    delete proxima.corFundo;
    editor.registrarGesto();
    bloco.aparencia = Object.keys(proxima).length > 0 ? proxima : undefined;
    anunciarMensagem('Contraste do tema restaurado.', 'Theme contrast restored.');
  }

  function converterTabelaEmGrafico(blockId: BlockId) {
    if (somenteLeitura) return;
    const bloco = editor.slide.blocks.find((b) => b.id === blockId);
    if (!bloco || bloco.type !== 'tabela') return;
    editor.updateBlockContent(editor.slide.id, blockId, {
      grafico: {
        tipo: bloco.data.grafico?.tipo ?? 'barras',
        ...bloco.data.grafico,
        ativo: true,
        visao: 'grafico',
      },
    });
  }

  const swap: SwapView = {
    get source() {
      return editor.swapSource;
    },
    get target() {
      return editor.swapTarget;
    },
    onchoose: (block) => choose(block),
    onindicate: (block) => {
      if (editor.swapSource && block !== editor.swapSource) editor.swapTarget = block;
    },
    onrelease: (block) => {
      if (editor.swapTarget === block) editor.swapTarget = null;
    },
  };
</script>

<svelte:window
  onpointerdown={dispensarContorno}
  onpointermove={(ev) => {
    if (armedType) cursorArmadoPos = { x: ev.clientX, y: ev.clientY };
  }}
  onkeydown={aoTeclarNoPalco}
  oncopy={copiarNoPalco}
  onpaste={colarArquivos}
/>

<main
  class="composition-stage"
  bind:offsetWidth={larguraPalco}
  class:com-layouts={layoutsVisiveis}
  class:layouts-abaixo={layoutsVisiveis && layoutsAbaixo}
  class:recebendo-arquivos={arquivosArrastando}
  aria-label={t('stage.area')}
  ondragover={aceitarArquivosNoPalco}
  ondragleave={sairDoArrastoDeArquivos}
  ondrop={soltarArquivosNoPalco}
>
  <div class="slide-frame" class:has-entropy={editor.entropyEnabled} class:has-timer={editor.timerEnabled}>
    {#if editor.entropyEnabled && !ajustandoDivisorias}
      <EntropyBadge
        slide={editor.slide}
        projeto={autossave.nome || ''}
        {somenteLeitura}
        ondividir={() => editor.splitSlide(editor.slide.id)}
        onquebrarblocos={quebrarBlocoAnimadoSlide}
        onotimizardeck={otimizarDeckSlide}
        onativarfragmentacao={ativarFragmentacaoSlide}
        onativarrolagem={ativarRolagemSlide}
        onconvertertabela={converterTabelaEmGrafico}
        oncorrigircontraste={corrigirContrasteBloco}
        onreequilibrargrade={reequilibrarGradeSlide}
        larguraPalco={larguraPrevia}
        onredistribuir={somenteLeitura ||
        deveRolarConteudo ||
        previaExperimental ||
        selecaoExperimental ||
        editMode ||
        inlineEditBlock ||
        emSangria
          ? undefined
          : redistribuirTabela}
        onabrirnotas={() => {
          if (!slideNotes.isOpen) toggleNotes();
        }}
        oninserirbloco={() => {
          const btn = document.getElementById('slide-inserir-trigger');
          if (btn) oninserir(btn);
        }}
        onhoverbloco={(id) => {
          entropyHighlight = id;
        }}
      />
    {/if}
    {#if editMode && !somenteLeitura}
      <div class="stage-edit-banner" role="status">
        <Icon name="edit" />
        <span>{idioma.atual === 'pt-BR' ? 'Modo edição de texto ativo' : 'Text edit mode is on'}</span>
        <span class="stage-edit-banner-hint">· Esc {idioma.atual === 'pt-BR' ? 'para sair' : 'to exit'}</span>
        <button type="button" class="stage-edit-banner-exit" onclick={sairDoModoEdicao}>
          {idioma.atual === 'pt-BR' ? 'Sair' : 'Exit'}
        </button>
      </div>
    {/if}
    <button
      type="button"
      class="slide-stage-nav slide-stage-prev"
      aria-label={idioma.atual === 'pt-BR' ? 'Slide anterior' : 'Previous slide'}
      title={idioma.atual === 'pt-BR' ? 'Slide anterior' : 'Previous slide'}
      disabled={editor.active <= 0}
      onclick={() => selectSlide(editor.active - 1)}
    >
      <Icon name="chevron-left" />
    </button>
    <button
      type="button"
      class="slide-stage-nav slide-stage-next"
      aria-label={idioma.atual === 'pt-BR' ? 'Próximo slide' : 'Next slide'}
      title={idioma.atual === 'pt-BR' ? 'Próximo slide' : 'Next slide'}
      disabled={editor.active >= editor.slides.length - 1}
      onclick={() => selectSlide(editor.active + 1)}
    >
      <Icon name="chevron-right" />
    </button>
    <!-- svelte-ignore a11y_no_static_element_interactions -->
    <div
      bind:this={preview}
      bind:clientWidth={larguraPrevia}
      class="main-preview"
      class:is-armed={Boolean(armedType)}
      id="main-preview"
      style:--deck-content-scale={contentScale.css}
      onclickcapture={cliqueNoPalco}
      onpointerdown={iniciarLacoOuCriacao}
      ondblclick={criarTextoNoVazio}
    >
      <DeckSlide
        projeto={autossave.nome || ''}
        bind:this={slideView}
        slide={previaExperimental ? { ...editor.slide, grid: previaExperimental } : editor.slide}
        {selecaoExperimental}
        selecionadosNoPalco={multiSelectedIds}
        {ajustandoDivisorias}
        equationNumbers={numeracaoEquacoes}
        swap={!somenteLeitura &&
        !previaExperimental &&
        !selecaoExperimental &&
        !ajustandoDivisorias &&
        editor.swapActive
          ? swap
          : null}
        onvaga={undefined}
        mostrarVagasDaPrevia={Boolean(previaExperimental)}
        onblockselect={somenteLeitura || previaExperimental || ajustandoDivisorias ? undefined : selectForTools}
        onblockedit={somenteLeitura || previaExperimental || ajustandoDivisorias ? undefined : editBlockOnDoubleClick}
        onblockconfigure={somenteLeitura || previaExperimental || selecaoExperimental || ajustandoDivisorias
          ? undefined
          : configurarBloco}
        onstartcodeactivity={handleStageCodeActivity}
        onstartactivity={handleStageActivity}
        onendactivity={handleStageEndActivity}
        editMode={!somenteLeitura && !ajustandoDivisorias && editMode}
        animarBlocos={!estadoEstudio.aberto}
        persistCodeView={!somenteLeitura}
        inlineEditBlock={somenteLeitura || ajustandoDivisorias ? null : inlineEditBlock}
        oninlineedit={somenteLeitura ? undefined : oninlineedit}
        onprefixoconvert={somenteLeitura ? undefined : converterBlocoPorPrefixo}
        onslashmenu={somenteLeitura ? undefined : abrirMenuBarraInline}
        highlight={ajustandoDivisorias
          ? null
          : (entropyHighlight ?? (somenteLeitura || contornoDispensado ? null : editor.highlight))}
        selected={somenteLeitura || ajustandoDivisorias || contornoDispensado
          ? null
          : (toolBlock?.id ??
            (destaqueAtivo && editor.selectedBlock?.slideId === editor.slide.id ? editor.selectedBlock.blockId : null))}
        dragging={somenteLeitura ? null : editor.dragBlock}
        alturaAcompanha={deveRolarConteudo}
        showLabels={editor.showSlideLabels}
        onresizegrid={somenteLeitura || emSangria || previaExperimental || selecaoExperimental
          ? undefined
          : redimensionarGrade}
        flashing={editor.flash?.slide === editor.slide.id ? editor.flash.block : null}
      />
      {#if lacoVisual}
        <div
          class={lacoVisual.criar ? 'stage-create-marquee' : 'stage-select-marquee'}
          style:left="{lacoVisual.x}px"
          style:top="{lacoVisual.y}px"
          style:width="{lacoVisual.w}px"
          style:height="{lacoVisual.h}px"
        >
          {#if lacoVisual.criar}
            <span class="stage-create-badge">{lacoVisual.rotulo ?? '+ Criar bloco'}</span>
          {/if}
        </div>
      {/if}
      {#if !somenteLeitura && !ajustandoDivisorias && !editMode && !editor.swapActive && toolBlock && toolTarget}
        <StageFreeOverlay
          {preview}
          slide={editor.slide}
          block={toolBlock}
          anchor={toolTarget.anchor}
          {multiSelectedIds}
          editing={inlineEditBlock === toolBlock.id}
          ondividir={(blockId, eixo, ratio) => {
            toolTarget = null;
            const novoId = editor.dividirBlocoNaGrade(editor.slide.id, blockId, eixo, ratio);
            if (novoId) {
              void tick().then(() => selectForTools(editor.slide.id, novoId));
            }
          }}
          onconverter={(blockId, novoTipo) => {
            if (inlineEditBlock === blockId) {
              slideView?.salvarEdicaoInline();
              inlineEditBlock = null;
              inlineOriginal = null;
            }
            editor.converterTipoBloco(editor.slide.id, blockId, novoTipo);
            void tick().then(() => selectForTools(editor.slide.id, blockId));
          }}
          onpin={(blockId) => editor.alternarPinBloco(editor.slide.id, blockId)}
          onconfigurar={abrirEstudioDoBloco}
          onduplicar={duplicarBlocoDoPalco}
          onexcluir={(blockId) => {
            toolTarget = null;
            editor.removeBlock(blockId);
          }}
          onedit={editBlockInline}
          oncancel={cancelBlockInline}
          oncommitpos={(mapa, gravarHistorico) => {
            editor.atualizarPosicoesLivres(editor.slide.id, mapa, gravarHistorico);
          }}
          onswap={trocarBlocosNoPalco}
          onabrir={editBlockInline}
        />
      {/if}
      {#if menuColagem && menuColagem.revisao === editor.actionRevision && menuColagem.base.id === editor.slide.id && !somenteLeitura}
        {@const menu = menuColagem}
        {#key menu}
          <PilulaColagem ancora={menu.ancora} atual={menu.atual}
            nomes={menu.opcoes.map((o) => o.nome || NOME_DO_TIPO[o.blocos[0]!.type])}
            escolher={(i) => { if (i !== menu.atual) aplicarColagem(menu.base, menu.opcoes, i); }}
            fechar={() => menuColagem = null} />
        {/key}
      {/if}
      {#if !somenteLeitura && !lacoVisual && multiSelectedIds.length >= 2}
        <MultiSelectBar
          count={multiSelectedIds.length}
          unificacao={resultadoUnificacao}
          leftPct={multiBarPos.leftPct}
          topPct={multiBarPos.topPct}
          onunificar={executarUnificacaoMultipla}
          onajustar={ajustarSelecao}
          onalinhar={abrirDockAltL}
          onexcluir={executarExclusaoMultipla}
        />
      {/if}
    </div>
    {#if editor.timerEnabled && TimerReadoutLoader.componente}{@const TimerReadout =
        TimerReadoutLoader.componente}<TimerReadout />{/if}
    {#if ajustandoDivisorias}
      <div class="stage-floating-pill">
        <span class="divisorias-instrucao" role="status">
          {idioma.atual === 'pt-BR'
            ? 'Arraste as alças. Duplo clique para igualar.'
            : 'Drag the handles. Double-click to equalize.'}
        </span>
        <button type="button" class="icon-control is-primary divisorias-concluir" onclick={onconcluirdivisorias}>
          <Icon name="check" />
          {idioma.atual === 'pt-BR' ? 'Concluir ajuste' : 'Done adjusting'}
        </button>
      </div>
    {:else if !somenteLeitura}
      <div
        class="stage-floating-pill"
        role="toolbar"
        aria-label={idioma.atual === 'pt-BR' ? 'Ferramentas do slide' : 'Slide tools'}
      >
        <button
          type="button"
          class="slide-inserir-trigger icon-control is-primary"
          id="slide-inserir-trigger"
          aria-label={t('stage.insert')}
          title={`${t('stage.insert')} (B)`}
          aria-haspopup="dialog"
          aria-expanded={Boolean(paletaInserirAncora)}
          onclick={(event) => {
            paletaInserirAncora = paletaInserirAncora ? null : event.currentTarget;
          }}
        >
          <Icon name="plus" />
          <span class="stage-pill-label">
            {armedType ? NOME_DO_TIPO[armedType] : idioma.atual === 'pt-BR' ? 'Inserir' : 'Insert'}
          </span>
        </button>
        <span class="stage-pill-sep" aria-hidden="true"></span>
        <button
          type="button"
          class="slide-estrutura-trigger icon-control"
          id="slide-estrutura-trigger"
          aria-label={t('stage.structure')}
          title={idioma.atual === 'pt-BR' ? 'Estrutura' : 'Structure'}
          aria-pressed={estruturaAberta}
          aria-expanded={estruturaAberta}
          onclick={onestrutura}
        >
          <Icon name="tree" />
          <span class="stage-pill-label">{idioma.atual === 'pt-BR' ? 'Estrutura' : 'Structure'}</span>
        </button>
        <button
          type="button"
          class="slide-edit-trigger icon-control"
          id="slide-edit-trigger"
          aria-label={editMode || inlineEditBlock
            ? idioma.atual === 'pt-BR'
              ? 'Concluir edição'
              : 'Finish editing'
            : idioma.atual === 'pt-BR'
              ? 'Editar conteúdo diretamente'
              : 'Edit content directly'}
          title={editMode || inlineEditBlock
            ? idioma.atual === 'pt-BR'
              ? 'Concluir edição'
              : 'Finish editing'
            : idioma.atual === 'pt-BR'
              ? 'Editar conteúdo diretamente'
              : 'Edit content directly'}
          aria-pressed={editMode || inlineEditBlock !== null}
          onclick={toggleEditMode}
        >
          <Icon name="edit" />
          <span class="stage-pill-label">{idioma.atual === 'pt-BR' ? 'Editar' : 'Edit'}</span>
        </button>
        {#if !emSangria}
          <button
            type="button"
            class="slide-swap-trigger icon-control"
            id="slide-swap-trigger"
            aria-label={swapLabel}
            aria-pressed={editor.swapActive}
            title={swapLabel}
            onclick={onswap}
          >
            <Icon name="swap" />
            <span class="stage-pill-label">{idioma.atual === 'pt-BR' ? 'Trocar' : 'Swap'}</span>
          </button>
        {/if}
        <button
          bind:this={layoutGatilho}
          type="button"
          class="slide-layout-trigger icon-control"
          id="slide-layout-trigger"
          aria-label={idioma.atual === 'pt-BR' ? 'Layout do slide (Alt+L)' : 'Slide layout (Alt+L)'}
          title={idioma.atual === 'pt-BR' ? 'Organizar layout (Alt+L)' : 'Organize layout (Alt+L)'}
          aria-haspopup="menu"
          aria-expanded={altLDockAberto}
          onclick={() => (altLDockAberto ? cancelarLayoutAltL() : abrirDockAltL())}
        >
          <Icon name="grid" />
          <span class="stage-pill-label">{idioma.atual === 'pt-BR' ? 'Layout' : 'Layout'}</span>
        </button>
        <span class="stage-pill-sep" aria-hidden="true"></span>
        <button
          bind:this={notesTrigger}
          type="button"
          class="slide-notes-trigger icon-control"
          aria-label={idioma.atual === 'pt-BR' ? 'Anotações do slide' : 'Slide notes'}
          aria-expanded={slideNotes.isOpen}
          aria-controls="slide-notes-card"
          title={idioma.atual === 'pt-BR' ? 'Anotações do slide' : 'Slide notes'}
          onclick={toggleNotes}
        >
          <Icon name="notes" />
          <span class="stage-pill-label">{idioma.atual === 'pt-BR' ? 'Notas' : 'Notes'}</span>
          {#if editor.slide.notes?.trim()}<span
              class="slide-notes-dot"
              aria-label={idioma.atual === 'pt-BR' ? 'Há anotações' : 'Has notes'}
            ></span>{/if}
        </button>
        <button
          type="button"
          class="slide-settings-trigger icon-control"
          id="slide-settings-trigger"
          aria-label={t('stage.settings')}
          title={t('stage.settings')}
          onclick={onsettings}
        >
          <Icon name="settings" />
          <span class="stage-pill-label">{idioma.atual === 'pt-BR' ? 'Slide' : 'Slide'}</span>
        </button>
      </div>
    {/if}
    {#if layoutAberto && !somenteLeitura}
      <div
        class="stage-layout-popover"
        role="menu"
        aria-label={idioma.atual === 'pt-BR' ? 'Layout do slide' : 'Slide layout'}
      >
        <p class="stage-layout-titulo">
          <Icon name="grid" />{idioma.atual === 'pt-BR' ? 'Layout do slide' : 'Slide layout'}
        </p>
        <div class="stage-layout-opcoes">
          {#each LAYOUTS_RAPIDOS as layout (layout.key)}
            <button
              type="button"
              role="menuitemradio"
              aria-checked={editor.slide.layout === layout.key}
              class:is-current={editor.slide.layout === layout.key}
              data-layout={layout.key}
              onclick={() => aplicarLayoutRapido(layout.key)}
            >
              <Icon name="grid" />
              <span>{idioma.atual === 'pt-BR' ? layout.pt : layout.en}</span>
            </button>
          {/each}
        </div>
        <button type="button" role="menuitem" class="stage-layout-mais" onclick={abrirMaisOpcoesDeSlide}>
          {idioma.atual === 'pt-BR' ? 'Mais opções de slide…' : 'More slide options…'}
        </button>
      </div>
    {/if}
  </div>
  {#if layoutsVisiveis}
    <LayoutAltLDock
      compacto={layoutsAbaixo}
      top4={layoutsRanqueados.top4}
      extras={layoutsRanqueados.extras}
      ativo={editor.slide.layout}
      temRascunho={temRascunhoLivre}
      rascunhoAtivo={rascunhoAtivoDock}
      onpreview={preverLayoutAltL}
      onconfirm={confirmarLayoutAltL}
      onpreviewrascunho={preverRascunhoAltL}
      onconfirmrascunho={confirmarRascunhoAltL}
      oncancel={cancelarLayoutAltL}
    />
  {/if}
  {#if !somenteLeitura && slideNotes.isOpen && SlideNotesCardLoader.componente}{@const SlideNotesCard =
      SlideNotesCardLoader.componente}
    <div class="slide-notes-layer" id="slide-notes-card">
      <SlideNotesCard
        slide={editor.slide}
        index={editor.active}
        onnavigate={(index) => selectSlide(index)}
        onclose={closeNotes}
      />
    </div>
  {/if}
  {#if arquivosArrastando && !somenteLeitura && !ajustandoDivisorias}
    <div class="stage-file-drop" role="status">
      <Icon name="upload" />
      <strong>{idioma.atual === 'pt-BR' ? 'Solte no palco' : 'Drop on the stage'}</strong>
      <span>
        {idioma.atual === 'pt-BR'
          ? 'Imagem, código-fonte ou CSV/TSV viram um bloco do slide'
          : 'Image, source code or CSV/TSV becomes a slide block'}
      </span>
    </div>
  {/if}
</main>

{#if paletaInserirAncora && !somenteLeitura}
  <BlockCatalogPalette
    anchor={paletaInserirAncora}
    {armedType}
    onselect={(tipo) => {
      registrarRecenteBloco(tipo);
      armedType = tipo;
      paletaInserirAncora = null;
      anunciarMensagem(
        `${NOME_DO_TIPO[tipo]} pronto — desenhe no slide ou clique (Esc cancela).`,
        `${NOME_DO_TIPO[tipo]} armed — drag or click on the slide (Esc cancels).`,
      );
    }}
    onclose={() => {
      paletaInserirAncora = null;
    }}
  />
{/if}
{#if slashPaletteTarget && !somenteLeitura}
  <BlockCatalogPalette
    anchor={slashPaletteTarget.anchor}
    onselect={(tipo) => {
      const alvo = slashPaletteTarget;
      slashPaletteTarget = null;
      if (!alvo) return;
      registrarRecenteBloco(tipo);
      const slideId = editor.slide.id;
      editor.converterTipoBloco(slideId, alvo.blockId, tipo);
      void tick().then(() => selectForTools(slideId, alvo.blockId));
    }}
    onclose={() => {
      slashPaletteTarget = null;
    }}
  />
{/if}
{#if armedType && cursorArmadoPos && !somenteLeitura}
  <div
    class="stage-armed-cursor"
    style:left="{cursorArmadoPos.x}px"
    style:top="{cursorArmadoPos.y}px"
    aria-hidden="true"
  >
    + {NOME_DO_TIPO[armedType]} · desenhe ou clique
  </div>
{/if}
<InlineTextColorBar ativo={!somenteLeitura && (editMode || inlineEditBlock !== null)} />
{#if showStageLiveMonitor && LiveActivityMonitorLoader.componente}{@const LiveActivityMonitor =
    LiveActivityMonitorLoader.componente}<LiveActivityMonitor />{/if}
{#if showStageCodeMonitor && CodeActivityMonitorLoader.componente}{@const CodeActivityMonitor =
    CodeActivityMonitorLoader.componente}<CodeActivityMonitor />{/if}
{#if lacunasAlvo && ConfigurarLacunasLoader.componente}{@const ConfigurarLacunas =
    ConfigurarLacunasLoader.componente}<ConfigurarLacunas
    open={true}
    sourceCode={lacunasAlvo.block.data.codigo}
    language={lacunasAlvo.block.data.linguagem}
    defaultTitle={lacunasAlvo.block.data.titulo || ''}
    onclose={() => {
      lacunasAlvo = null;
    }}
    onstart={confirmarLacunasPalco}
  />{/if}

<style>
  /* O dock de layouts flutua sobre o slide, como o painel Estrutura: não
     reserva espaço no palco, então abrir o dock não desloca nem encolhe o slide. */
  .composition-stage.com-layouts {
    --largura-layouts: 260px;
  }

  .composition-stage.com-layouts.layouts-abaixo {
    --altura-layouts: min(156px, 32dvh);
  }

  .slide-frame .stage-floating-pill .divisorias-concluir {
    width: auto;
    padding-inline: 10px;
    white-space: nowrap;
  }
  .divisorias-instrucao {
    padding-inline: 6px;
    color: var(--muted);
    font-size: var(--font-size-sm);
  }
  @media (max-width: 520px) {
    .divisorias-instrucao {
      display: none;
    }
  }

  .stage-edit-banner {
    position: absolute;
    inset-block-start: 8px;
    inset-inline-start: 50%;
    translate: -50% 0;
    z-index: var(--layer-slide-chrome);
    display: flex;
    align-items: center;
    gap: 6px;
    max-width: calc(100% - 16px);
    padding: 4px 6px 4px 10px;
    border: 1px solid color-mix(in srgb, var(--accent) 38%, var(--line));
    border-radius: var(--radius-pill);
    background: color-mix(in srgb, var(--panel) 92%, transparent);
    backdrop-filter: blur(10px);
    -webkit-backdrop-filter: blur(10px);
    color: var(--ink);
    box-shadow: var(--shadow-tile);
    font-size: var(--font-size-sm);
    font-weight: 500;
    white-space: nowrap;
    pointer-events: auto;
  }

  .stage-edit-banner :global(svg) {
    width: 14px;
    height: 14px;
    flex: 0 0 14px;
    color: var(--accent);
  }

  .stage-edit-banner-hint {
    color: var(--muted);
    font-weight: 400;
  }

  .stage-edit-banner-exit {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    min-height: 24px;
    padding: 2px 10px;
    border: 1px solid var(--line);
    border-radius: var(--radius-pill);
    background: var(--surface-hover);
    color: var(--ink);
    font-size: var(--font-size-sm);
    font-weight: 600;
  }

  .stage-edit-banner-exit:hover:not(:disabled) {
    background: var(--selected);
    border-color: var(--accent);
  }

  .stage-layout-popover {
    position: absolute;
    inset-block-start: 6px;
    inset-inline-start: 50%;
    translate: -50% 0;
    z-index: var(--layer-menu);
    width: min(320px, calc(100% - 16px));
    display: flex;
    flex-direction: column;
    gap: 8px;
    padding: 10px;
    border: 1px solid var(--line);
    border-radius: var(--radius-lg, 8px);
    background: var(--panel);
    box-shadow: var(--shadow-elevated);
  }

  .stage-layout-titulo {
    display: flex;
    align-items: center;
    gap: 6px;
    margin: 0;
    color: var(--muted);
    font-size: var(--font-size-xs);
    font-weight: 700;
    letter-spacing: 0.04em;
    text-transform: uppercase;
  }

  .stage-layout-titulo :global(svg) {
    width: 14px;
    height: 14px;
    flex: 0 0 14px;
  }

  .stage-layout-opcoes {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 4px;
  }

  .stage-layout-opcoes button {
    display: flex;
    align-items: center;
    justify-content: flex-start;
    gap: 8px;
    min-height: 34px;
    padding: 6px 8px;
    border: 1px solid transparent;
    border-radius: var(--radius-sm);
    background: transparent;
    color: var(--ink);
    text-align: left;
    font-size: var(--font-size-sm);
  }

  .stage-layout-opcoes button span {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    text-align: left;
  }

  .stage-layout-opcoes button :global(svg) {
    width: 15px;
    height: 15px;
    flex: 0 0 15px;
    color: var(--muted);
  }

  .stage-layout-opcoes button:hover:not(:disabled) {
    background: var(--surface-hover);
  }

  .stage-layout-opcoes button.is-current {
    border-color: var(--accent);
    background: var(--selected);
  }

  .stage-layout-opcoes button.is-current :global(svg) {
    color: var(--accent);
  }

  .stage-layout-mais {
    display: flex;
    align-items: center;
    justify-content: center;
    min-height: 30px;
    padding: 4px 8px;
    border: 1px solid var(--line);
    border-radius: var(--radius-sm);
    background: var(--surface-sunken);
    color: var(--ink);
    font-size: var(--font-size-sm);
    font-weight: 500;
  }

  .stage-layout-mais:hover:not(:disabled) {
    border-color: var(--accent);
    color: var(--accent);
  }

  .composition-stage.recebendo-arquivos :global(.main-preview) {
    outline: 2px dashed var(--accent);
    outline-offset: 6px;
    border-radius: var(--radius-sm);
  }

  .stage-file-drop {
    position: absolute;
    inset: 0;
    z-index: var(--layer-drag-preview);
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 6px;
    margin: 0 16px;
    border: 2px dashed var(--accent);
    border-radius: var(--radius-lg, 8px);
    background: color-mix(in srgb, var(--panel) 88%, transparent);
    backdrop-filter: blur(6px);
    -webkit-backdrop-filter: blur(6px);
    color: var(--ink);
    pointer-events: none;
  }

  .stage-file-drop :global(svg) {
    width: 28px;
    height: 28px;
    color: var(--accent);
  }

  .stage-file-drop strong {
    font-size: var(--font-size-md);
    font-weight: 600;
  }

  .stage-file-drop span {
    color: var(--muted);
    font-size: var(--font-size-sm);
    text-align: center;
    padding: 0 12px;
  }

  .main-preview :global(.deck-content > .selecionado-no-palco) {
    outline: 1px solid var(--accent);
    outline-offset: -1px;
    border-radius: 0;
  }

  .main-preview :global(.deck-content > .is-selectable:not(:has([contenteditable="true"]))) {
    user-select: none;
  }

  .stage-select-marquee {
    position: absolute;
    border: 1px solid var(--accent);
    background: color-mix(in srgb, var(--accent) 7%, transparent);
    border-radius: 0;
    pointer-events: none;
    z-index: var(--layer-drag-preview);
  }

  .stage-create-marquee {
    position: absolute;
    border: 1px dashed var(--accent);
    background: color-mix(in srgb, var(--accent) 5%, transparent);
    border-radius: 0;
    pointer-events: none;
    z-index: var(--layer-drag-preview);
  }

  .stage-create-badge {
    position: absolute;
    top: 6px;
    left: 8px;
    background: var(--accent);
    color: #fff;
    font-size: 10px;
    font-weight: 700;
    padding: 2px 7px;
    border-radius: var(--radius-pill);
    white-space: nowrap;
  }

  .main-preview.is-armed {
    cursor: crosshair;
  }

  .stage-armed-cursor {
    position: fixed;
    z-index: var(--layer-drag-preview);
    pointer-events: none;
    transform: translate(14px, 14px);
    background: var(--accent);
    color: #fff;
    font-size: var(--font-size-xs);
    font-weight: 600;
    padding: 4px 10px;
    border-radius: var(--radius-pill);
    box-shadow: var(--shadow-float);
    white-space: nowrap;
  }

  @media (max-width: 700px) {
    .stage-edit-banner-hint {
      display: none;
    }

    .stage-layout-opcoes {
      grid-template-columns: minmax(0, 1fr);
    }
  }
</style>
