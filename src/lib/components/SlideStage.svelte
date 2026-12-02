<script lang="ts">
  import { autossave } from '../projetos/autossave.svelte';
  import { onMount, tick } from 'svelte';
  import { contentScale } from '../zoom/contentScale.svelte';
  import { presentationMotion } from '../slides/presentationMotion.svelte';
  import { uiObjeto3d } from '../block-studio/objeto3d/ui.svelte';
  import { estadoEstudio } from '../state/editorStudio.svelte';
  import { editor } from '../state/editor.svelte';
  import { armazenamentoLocal } from '../windows/armazenamento';
  import type { BlockId } from '../types';
  import type { DirecaoInsercao } from '../deck/grade';
  import DeckSlide, { type AcaoDeGrade, type SwapView } from './DeckSlide.svelte';
  import EntropyBadge from './EntropyBadge.svelte';
  import { numerarEquacoes } from '../math/equationNumbering';
  import Icon from './Icon.svelte';
  import SlideBlockInserter from './SlideBlockInserter.svelte';
  import { idioma, t } from '../state/idioma.svelte';
  import { slideNotes } from '../state/slideNotes.svelte';
  import './slide-stage-notes.css';
  import type BlockToolsComponent from './BlockTools.svelte';
  import type TimerReadoutComponent from './TimerReadout.svelte';
  import type SlideNotesCardComponent from './SlideNotesCard.svelte';
  import type CodeActivityMonitorComponent from '../blocos/codigo/CodeActivityMonitor.svelte';
  import type LiveActivityMonitorComponent from '../blocos/atividade/LiveActivityMonitor.svelte';
  import { liveActivityStore } from '../backend/liveActivityStore.svelte';
  import { codeActivityStore } from '../backend/codeActivityStore.svelte';
  import { SobDemanda } from '../windows/sobDemanda.svelte';
  import { sangriaDoSlide } from '../deck/sangria';
  import { registrarFigura } from '../block-studio/figura/registro';

  // Componentes que aparecem só sob demanda (toolbar de bloco, cronômetro,
  // card de anotações): o código de cada um baixa no primeiro uso.
  const BlockToolsLoader = new SobDemanda<typeof BlockToolsComponent>(() => import('./BlockTools.svelte'));
  const TimerReadoutLoader = new SobDemanda<typeof TimerReadoutComponent>(() => import('./TimerReadout.svelte'));
  const SlideNotesCardLoader = new SobDemanda<typeof SlideNotesCardComponent>(() => import('./SlideNotesCard.svelte'));
  const LiveActivityMonitorLoader = new SobDemanda<typeof LiveActivityMonitorComponent>(
    () => import('../blocos/atividade/LiveActivityMonitor.svelte'),
  );
  const CodeActivityMonitorLoader = new SobDemanda<typeof CodeActivityMonitorComponent>(
    () => import('../blocos/codigo/CodeActivityMonitor.svelte'),
  );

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
  let preview = $state<HTMLDivElement>();
  let slideView: DeckSlide;
  let toolTarget = $state<{ slideId: number; blockId: BlockId; anchor: HTMLElement } | null>(null);
  let selecaoSemContorno = $state.raw<typeof editor.selectedBlock>(null);
  const contornoDispensado = $derived(selecaoSemContorno !== null && selecaoSemContorno === editor.selectedBlock);
  const destaqueAtivo = $derived(editor.selectionHighlight && !contornoDispensado);

  function dispensarContorno(event: PointerEvent) {
    if (somenteLeitura || !editor.selectedBlock || !(event.target instanceof Element)) return;
    if (event.target.closest('#slide-highlight-trigger')) return;
    if (preview?.contains(event.target) && event.target.closest('[data-block]')) return;
    selecaoSemContorno = editor.selectedBlock;
  }

  function alternarDestaque() {
    editor.selectionHighlight = !destaqueAtivo;
    selecaoSemContorno = null;
  }

  const toolBlock = $derived(
    toolTarget?.slideId === editor.slide.id
      ? editor.slide.blocks.find((block) => block.id === toolTarget?.blockId)
      : undefined,
  );
  const findBlockElement = (blockId: BlockId) =>
    preview?.querySelector<HTMLElement>(`[data-block="${CSS.escape(blockId)}"]`);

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
  $effect(() => {
    if (toolBlock && toolTarget && !editMode && !editor.swapActive) {
      BlockToolsLoader.pedir().catch((erro) => {
        if (toolBlock?.type === 'figura')
          registrarFigura('palco: falhou ao carregar a barra do bloco', { erro: String(erro) });
        editor.announcement = 'Não foi possível carregar as ferramentas do bloco. Tente de novo.';
        toolTarget = null;
      });
    }
  });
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
    mode: 'typing' | 'reconstruction',
  ) {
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
    // A atividade não tem campo inline: o botão abre direto o painel da pergunta.
    if (editor.slide.blocks.find((bloco) => bloco.id === blockId)?.type === 'atividade') {
      if (editor.swapActive) editor.setSwapMode(false);
      selectForTools(editor.slide.id, blockId);
      if (estadoEstudio.abrir(editor.slide.id, blockId)) estadoEstudio.ferramentaAtiva = 'activityContent';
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
      field?.focus({ preventScroll: true });
    });
  }

  function cancelBlockInline() {
    const original = inlineOriginal;
    inlineEditBlock = null;
    inlineOriginal = null;
    if (original) editor.updateBlockContent(original.slideId, original.blockId, original.data);
  }

  function configurarBloco(slideId: number, blockId: BlockId, catalogos = false) {
    if (slideId !== editor.slide.id || editor.swapActive) return;
    selectForTools(slideId, blockId);
    if (!estadoEstudio.abrir(slideId, blockId)) return;
    const ehObjeto3d = editor.slide.blocks.find((bloco) => bloco.id === blockId)?.type === 'objeto3d';
    if (!ehObjeto3d) return;
    estadoEstudio.ferramentaAtiva = 'object3dModel';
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

  /** Área vazia da composição: recebe o bloco escolhido na troca, ou abre o card de inserir nela. */
  function vagaNoPalco(indice: number, ancora: HTMLElement) {
    if (editor.swapActive) {
      if (editor.swapSource) editor.moveToSlot(editor.swapSource, indice);
      return;
    }
    oninserir(ancora, undefined, indice);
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

  function reequilibrarGradeSlide() {
    if (somenteLeitura || !editor.slide.grid || editor.slide.grid.colunas.length < 2) return;
    if (editor.balanceGridColumns()) anunciarMensagem('Colunas da grade equilibradas.', 'Grid columns balanced.');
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

<svelte:window onpointerdown={dispensarContorno} />

<main class="composition-stage" aria-label={t('stage.area')}>
  <div class="slide-frame" class:has-entropy={editor.entropyEnabled} class:has-timer={editor.timerEnabled}>
    {#if editor.entropyEnabled}
      <EntropyBadge
        slide={editor.slide}
        projeto={autossave.nome || ''}
        {somenteLeitura}
        onativarfragmentacao={ativarFragmentacaoSlide}
        onativarrolagem={ativarRolagemSlide}
        onconvertertabela={converterTabelaEmGrafico}
        onreequilibrargrade={reequilibrarGradeSlide}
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
    <div bind:this={preview} class="main-preview" id="main-preview" style:--deck-content-scale={contentScale.css}>
      <DeckSlide
        projeto={autossave.nome || ''}
        bind:this={slideView}
        slide={editor.slide}
        equationNumbers={numeracaoEquacoes}
        swap={!somenteLeitura && editor.swapActive ? swap : null}
        onvaga={somenteLeitura || editMode ? undefined : vagaNoPalco}
        onblockselect={somenteLeitura ? undefined : selectForTools}
        onblockedit={somenteLeitura ? undefined : editBlockOnDoubleClick}
        onblockconfigure={somenteLeitura ? undefined : configurarBloco}
        onstartcodeactivity={handleStageCodeActivity}
        onstartactivity={handleStageActivity}
        onendactivity={handleStageEndActivity}
        editMode={!somenteLeitura && editMode}
        animarBlocos
        persistCodeView={!somenteLeitura}
        inlineEditBlock={somenteLeitura ? null : inlineEditBlock}
        oninlineedit={somenteLeitura ? undefined : oninlineedit}
        highlight={entropyHighlight ?? (somenteLeitura || contornoDispensado ? null : editor.highlight)}
        selected={somenteLeitura || contornoDispensado
          ? null
          : (toolBlock?.id ??
            (destaqueAtivo && editor.selectedBlock?.slideId === editor.slide.id ? editor.selectedBlock.blockId : null))}
        dragging={somenteLeitura ? null : editor.dragBlock}
        alturaAcompanha={deveRolarConteudo}
        showLabels={editor.showSlideLabels}
        onresizegrid={somenteLeitura || emSangria ? undefined : redimensionarGrade}
        flashing={editor.flash?.slide === editor.slide.id ? editor.flash.block : null}
      />
    </div>
    {#if editor.timerEnabled && TimerReadoutLoader.componente}{@const TimerReadout =
        TimerReadoutLoader.componente}<TimerReadout />{/if}
    {#if !somenteLeitura}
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
          title={t('stage.insert')}
          aria-haspopup="menu"
          onclick={(event) => oninserir(event.currentTarget)}
        >
          <Icon name="plus" />
          <span class="stage-pill-label">{idioma.atual === 'pt-BR' ? 'Inserir' : 'Insert'}</span>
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
          type="button"
          class="slide-highlight-trigger icon-control"
          id="slide-highlight-trigger"
          aria-label={destaqueAtivo ? t('stage.hideHighlight') : t('stage.showHighlight')}
          title={destaqueAtivo ? t('stage.hideHighlight') : t('stage.showHighlight')}
          aria-pressed={destaqueAtivo}
          onclick={alternarDestaque}
        >
          <Icon name="highlight" />
          <span class="stage-pill-label">{idioma.atual === 'pt-BR' ? 'Destaque' : 'Highlight'}</span>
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
  </div>
  {#if !somenteLeitura && slideNotes.isOpen && SlideNotesCardLoader.componente}{@const SlideNotesCard =
      SlideNotesCardLoader.componente}
    <div class="slide-notes-layer" id="slide-notes-card">
      <SlideNotesCard slide={editor.slide} index={editor.active} onclose={closeNotes} />
    </div>
  {/if}
  {#if !somenteLeitura}
    <SlideBlockInserter
      {preview}
      slideId={editor.slide.id}
      disabled={emSangria || editMode || editor.swapActive || !!editor.dragBlock}
      oninsert={(ancora, depois, direcao) => oninserir(ancora, depois, undefined, direcao)}
    />
  {/if}
</main>

{#if !somenteLeitura && toolBlock && toolTarget && !editMode && !editor.swapActive && BlockToolsLoader.componente}{@const BlockTools =
    BlockToolsLoader.componente}<BlockTools
    block={toolBlock}
    anchor={toolTarget.anchor}
    editing={inlineEditBlock === toolBlock.id}
    onclose={() => {
      if (inlineEditBlock) {
        slideView?.salvarEdicaoInline();
        inlineEditBlock = null;
        inlineOriginal = null;
      }
      toolTarget = null;
    }}
    onedit={editBlockInline}
    oncancel={cancelBlockInline}
    oninsert={(ancora, depois) => oninserir(ancora, depois)}
    onreanchor={(blockId, anchor) => {
      toolTarget = { slideId: editor.slide.id, blockId, anchor };
    }}
  />{/if}
{#if showStageLiveMonitor && LiveActivityMonitorLoader.componente}{@const LiveActivityMonitor =
    LiveActivityMonitorLoader.componente}<LiveActivityMonitor />{/if}
{#if showStageCodeMonitor && CodeActivityMonitorLoader.componente}{@const CodeActivityMonitor =
    CodeActivityMonitorLoader.componente}<CodeActivityMonitor />{/if}
