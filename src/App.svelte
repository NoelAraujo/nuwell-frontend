<script lang="ts">
  /** Mesa de composição: palco central, faixa de slides embaixo e a edição nas janelas. */
  import EditorHeader from '$lib/components/EditorHeader.svelte';
  import EditorActionNotice from '$lib/components/EditorActionNotice.svelte';
  import ResolucaoHost from '$lib/block-studio/equacao/ResolucaoHost.svelte';
  import FiguraEquacaoHost from '$lib/block-studio/equacao/FiguraEquacaoHost.svelte';
  import Filmstrip from '$lib/components/Filmstrip.svelte';
  import type BlockTitleStudioComponent from '$lib/components/BlockTitleStudio.svelte';
  import { assistente } from '$lib/harness/assistente.svelte';
  import type GlobalSettingsDialogComponent from '$lib/components/GlobalSettingsDialog.svelte';
  import LayoutMeasurer from '$lib/components/LayoutMeasurer.svelte';
  import AvisoDoArquivo from '$lib/projetos/AvisoDoArquivo.svelte';
  import PainelEstrutura from '$lib/estrutura/PainelEstrutura.svelte';
  import type PresentationDialogComponent from '$lib/components/PresentationDialog.svelte';
  import type PdfExportComponent from '$lib/components/PdfExport.svelte';
  import type HtmlExportComponent from '$lib/components/HtmlExport.svelte';
  import type ImportarCodigoLoteDialogComponent from '$lib/components/ImportarCodigoLoteDialog.svelte';
  import type SlideSettingsDialogComponent from '$lib/components/SlideSettingsDialog.svelte';
  import type DeckMetadataDialogComponent from '$lib/components/DeckMetadataDialog.svelte';
  import type CommandPaletteComponent from '$lib/components/CommandPalette.svelte';
  import SlideStage from '$lib/components/SlideStage.svelte';
  import ShortcutsDialog from '$lib/components/ShortcutsDialog.svelte';
  import { atualizarCoresHarmonicas } from '$lib/block-studio/cores';
  import { accent } from '$lib/state/accent.svelte';
  import { tema } from '$lib/state/tema.svelte';
  import { editor } from '$lib/state/editor.svelte';
  import { atalhosDaAjuda } from '$lib/state/shortcutsDialog.svelte';
  import { editorTitulo } from '$lib/state/editorTitulo.svelte';
  import { estadoEstudio } from '$lib/state/editorStudio.svelte';
  import { registrarFigura } from '$lib/block-studio/figura/registro';
  import { contentScale } from '$lib/zoom/contentScale.svelte';
  import { editorViewPreferences } from '$lib/state/editorViewPreferences';
  import {
    fitSlideToStage,
    STAGE_ENTROPY_SPACE_PX,
    STAGE_TIMER_SPACE_PX,
    type StageSize,
  } from '$lib/presentation/stageGeometry';
  import { animarTrocaDeSlide, cancelarTransicaoSlide, capturarSlideDoPalco } from '$lib/estrutura/transicaoSlide';
  import { idioma, t } from '$lib/state/idioma.svelte';
  import { autossave } from '$lib/projetos/autossave.svelte';
  import { recarregarSeVersaoNova } from '$lib/versaoDoApp';
  import type { BlockId, Measurement } from '$lib/types';
  import type { SelecaoDeComposicao } from '$lib/deck/composicaoExperimental';
  import type { DirecaoInsercao, Grade } from '$lib/deck/grade';
  import { editarCampo } from '$lib/components/editarCampo';
  import { temBackend } from '$lib/backend/configuracao';
  import { SobDemanda } from '$lib/windows/sobDemanda.svelte';
  import { blockStudioDialogLoader } from '$lib/block-studio/carregamento';
  import { monitorFonte } from '$lib/projetos/monitorFonte.svelte';
  import { navegacao } from '$lib/workspace/navegacao.svelte';
  import DashboardSkeleton from '$lib/workspace/DashboardSkeleton.svelte';
  import type DashboardProjetosComponent from '$lib/workspace/DashboardProjetos.svelte';
  import type FonteAoVivoViewComponent from '$lib/components/FonteAoVivoView.svelte';
  import type PainelMarkdownComponent from '$lib/components/PainelMarkdown.svelte';
  import type MaterialAlunoViewComponent from '$lib/material/MaterialAlunoView.svelte';
  import type { ModoMarkdown } from '$lib/markdown';
  import { armazenamentoLocal } from '$lib/windows/armazenamento';
  import { tick } from 'svelte';

  const caminhoAtual = typeof window !== 'undefined' ? window.location.pathname : '';
  const isStatsRoute = caminhoAtual === '/stats' || caminhoAtual === '/stats/';
  const isStatusRoute = caminhoAtual === '/status' || caminhoAtual === '/status/';
  /**
   * Janela privada do professor: não é o editor nem a apresentação. Ela lê a
   * sessão do `sessionStorage` e a atividade pelas APIs autenticadas.
   */
  const isTeacherCodeRoute = caminhoAtual === '/teacher-code' || caminhoAtual === '/teacher-code/';

  const isStudentJoinRoute =
    typeof window !== 'undefined' &&
    (window.location.pathname === '/join' ||
      window.location.pathname.startsWith('/join/') ||
      new URLSearchParams(window.location.search).has('join'));

  /**
   * A tela do editor é o que sobra: `/join`, `/stats`, `/status` e
   * `/teacher-code` também respondem `tela === 'editor'`, então as rotas
   * próprias ficam de fora.
   */
  const exibeEditor = $derived(
    !isStudentJoinRoute && !isTeacherCodeRoute && !isStatsRoute && !isStatusRoute && navegacao.tela === 'editor',
  );

  /**
   * As janelas e a apresentação ficam FORA do bundle inicial (`SobDemanda`): o
   * código de cada uma só baixa no primeiro clique no botão dela. Janela que estava
   * aberta antes do F5 carrega na hora, para reabrir sozinha como sempre. A
   * apresentação (swiper, motor de transições) também baixa no ócio, só em
   * produção: o botão "Apresentar" só espera por ela se o clique vier antes disso.
   */
  const SlideSettingsDialog = new SobDemanda<typeof SlideSettingsDialogComponent>(
    () => import('$lib/components/SlideSettingsDialog.svelte'),
    'slide-settings',
  );
  /** Assistente de IA local: só no dev, onde o Vite faz o proxy até o harness. */
  const AssistenteJanela = import.meta.env.DEV
    ? new SobDemanda(() => import('$lib/components/AssistenteJanela.svelte'), 'assistente-ia')
    : null;
  $effect(() => {
    if (AssistenteJanela && assistente.memoria.aberta) void pronto(AssistenteJanela, 'o assistente');
  });
  const GlobalSettingsDialog = new SobDemanda<typeof GlobalSettingsDialogComponent>(
    () => import('$lib/components/GlobalSettingsDialog.svelte'),
    'global-settings',
  );
  const PresentationDialog = new SobDemanda<typeof PresentationDialogComponent>(
    () => import('$lib/components/PresentationDialog.svelte'),
  );
  const PdfExport = new SobDemanda<typeof PdfExportComponent>(() => import('$lib/components/PdfExport.svelte'));
  const HtmlExport = new SobDemanda<typeof HtmlExportComponent>(() => import('$lib/components/HtmlExport.svelte'));
  /** Inserção em lote de códigos-fonte: baixa junto do primeiro clique no menu Arquivo. */
  const ImportarCodigoLote = new SobDemanda<typeof ImportarCodigoLoteDialogComponent>(
    () => import('$lib/components/ImportarCodigoLoteDialog.svelte'),
  );
  /** O editor de título flutua sobre um bloco: só baixa quando ele é aberto. */
  const BlockTitleStudio = new SobDemanda<typeof BlockTitleStudioComponent>(
    () => import('$lib/components/BlockTitleStudio.svelte'),
    'block-title-studio',
  );
  const BlockStudioDialog = blockStudioDialogLoader;
  const DashboardProjetos = new SobDemanda<typeof DashboardProjetosComponent>(
    () => import('$lib/workspace/DashboardProjetos.svelte'),
  );
  const FonteAoVivoView = new SobDemanda<typeof FonteAoVivoViewComponent>(
    () => import('$lib/components/FonteAoVivoView.svelte'),
  );
  const PainelMarkdown = new SobDemanda<typeof PainelMarkdownComponent>(
    () => import('$lib/components/PainelMarkdown.svelte'),
  );
  const MaterialAlunoView = new SobDemanda<typeof MaterialAlunoViewComponent>(
    () => import('$lib/material/MaterialAlunoView.svelte'),
  );
  const DeckMetadataDialog = new SobDemanda<typeof DeckMetadataDialogComponent>(
    () => import('$lib/components/DeckMetadataDialog.svelte'),
  );
  const CommandPalette = new SobDemanda<typeof CommandPaletteComponent>(
    () => import('$lib/components/CommandPalette.svelte'),
  );

  import { fonteInterface } from './lib/state/fonteInterface.svelte';
  fonteInterface.restaurar();
  const armazenamentoMd = armazenamentoLocal();
  const CHAVE_MD_ABERTO = 'nuwell-markdown:aberto';
  const CHAVE_MD_MODO = 'nuwell-markdown:modo';
  const CHAVE_MD_SPLIT = 'nuwell-markdown:split';
  let markdownAberto = $state(armazenamentoMd.ler(CHAVE_MD_ABERTO) === 'true');
  let modoTrabalho = $state<'slides' | 'material'>('slides');
  let transicaoModoToken = 0;
  let transicaoModo: ViewTransition | undefined;
  let modoMarkdown = $state<ModoMarkdown>(armazenamentoMd.ler(CHAVE_MD_MODO) === 'completo' ? 'completo' : 'limpo');

  const chaveModo = $derived('nuwell:modo:' + autossave.nome);
  $effect(() => {
    if (!autossave.pronto) return;
    modoTrabalho = armazenamentoMd.ler(chaveModo) === 'material' ? 'material' : 'slides';
    if (modoTrabalho === 'material') void pronto(MaterialAlunoView, 'o material do aluno');
  });

  // A transição do navegador anima as duas superfícies já compostas. Nunca clonamos
  // o DeckSlide nem alteramos suas dimensões durante o movimento.
  function superficieModo(modo: 'slides' | 'material') {
    return document.querySelector<HTMLElement>(
      modo === 'slides' ? '#main-preview > .slide-surface' : '.material-live-slide-frame .slide-surface',
    );
  }

  async function alterarModoTrabalho(novo: 'slides' | 'material') {
    const token = ++transicaoModoToken;
    transicaoModo?.skipTransition();
    if (modoTrabalho === novo) return;
    if (novo === 'material' && !(await pronto(MaterialAlunoView, 'o material do aluno'))) return;
    if (token !== transicaoModoToken) return;

    const trocar = () => {
      armazenamentoMd.gravar(chaveModo, novo);
      modoTrabalho = novo;
    };
    if (!document.startViewTransition || matchMedia('(prefers-reduced-motion: reduce)').matches) {
      trocar();
      return;
    }

    const origem = superficieModo(modoTrabalho);
    const id = origem?.dataset.slideId;
    // Aguarde a limpeza da transição anterior antes de reutilizar o nome.
    const nome = 'nuwell-slide';
    const anterior = transicaoModo;
    if (anterior) await anterior.finished.catch(() => {});
    if (token !== transicaoModoToken) return;
    if (origem && id) origem.style.viewTransitionName = nome;
    const animacao = document.startViewTransition(async () => {
      if (token !== transicaoModoToken) return;
      trocar();
      await tick();
      if (token !== transicaoModoToken) return;
      const destino = superficieModo(novo);
      if (destino && id && destino.dataset.slideId === id) destino.style.viewTransitionName = nome;
    });
    transicaoModo = animacao;
    try {
      await animacao.finished;
    } finally {
      if (origem) origem.style.removeProperty('view-transition-name');
      superficieModo(novo)?.style.removeProperty('view-transition-name');
      if (transicaoModo === animacao) transicaoModo = undefined;
    }
  }

  function irDoMaterialParaSlide(slideIndex: number, blockId?: BlockId) {
    alterarModoTrabalho('slides');
    if (slideIndex >= 0 && slideIndex < editor.slides.length) {
      editor.selectSlide(slideIndex);
      if (blockId) {
        const alvo = editor.slides[slideIndex];
        if (alvo) editor.selectedBlock = { slideId: alvo.id, blockId };
      }
    }
  }
  let markdownSplit = $state(
    (() => {
      const n = Number(armazenamentoMd.ler(CHAVE_MD_SPLIT));
      return Number.isFinite(n) && n >= 24 && n <= 72 ? n : 42;
    })(),
  );
  let arrastandoDivisorMd = $state(false);
  let workspaceSplitEl = $state<HTMLDivElement>();

  function alternarMarkdown() {
    markdownAberto = !markdownAberto;
    armazenamentoMd.gravar(CHAVE_MD_ABERTO, String(markdownAberto));
    if (markdownAberto) void PainelMarkdown.pedir();
  }

  function definirModoMarkdown(novo: ModoMarkdown) {
    modoMarkdown = novo;
    armazenamentoMd.gravar(CHAVE_MD_MODO, novo);
  }

  function iniciarArrastoDivisorMd(event: PointerEvent) {
    if (!workspaceSplitEl) return;
    event.preventDefault();
    arrastandoDivisorMd = true;
    const alvo = event.currentTarget as HTMLElement;
    alvo.setPointerCapture(event.pointerId);
    const mover = (e: PointerEvent) => {
      if (!workspaceSplitEl) return;
      const rect = workspaceSplitEl.getBoundingClientRect();
      if (rect.width <= 0) return;
      const pct = Math.max(24, Math.min(72, ((e.clientX - rect.left) / rect.width) * 100));
      markdownSplit = Math.round(pct * 10) / 10;
    };
    const parar = () => {
      arrastandoDivisorMd = false;
      armazenamentoMd.gravar(CHAVE_MD_SPLIT, String(markdownSplit));
      window.removeEventListener('pointermove', mover);
      window.removeEventListener('pointerup', parar);
      window.removeEventListener('pointercancel', parar);
    };
    window.addEventListener('pointermove', mover);
    window.addEventListener('pointerup', parar);
    window.addEventListener('pointercancel', parar);
  }
  let previaExperimental = $state.raw<{ slideId: number; grade: Grade } | null>(null);
  let slideAjustandoDivisorias = $state<number | null>(null);
  const ajustandoDivisorias = $derived(slideAjustandoDivisorias === editor.slide.id);
  let selecaoExperimental = $state.raw<SelecaoDeComposicao | null>(null);
  let settings = $state<SlideSettingsDialogComponent>();
  let globalSettings = $state<GlobalSettingsDialogComponent>();
  let presentation = $state<PresentationDialogComponent>();
  let pdfExport = $state<PdfExportComponent>();
  let htmlExport = $state<HtmlExportComponent>();
  let codigoLote = $state<ImportarCodigoLoteDialogComponent>();
  let deckMetadata = $state<DeckMetadataDialogComponent>();
  let commandPaletteOpen = $state(false);

  $effect(() => {
    assistente.exportar = async (formato) => {
      if (formato === 'pdf') {
        return (await pronto(PdfExport, 'a exportação de PDF')) && !!(await pdfExport?.open());
      }
      return (await pronto(HtmlExport, 'a exportação de HTML')) && !!(await htmlExport?.baixarPeloAssistente());
    };
    return () => { assistente.exportar = undefined; };
  });

  async function exportarPdf() {
    if (await pronto(PdfExport, 'a exportação de PDF')) {
      await pdfExport?.open();
    }
  }

  async function exportarHtml() {
    if (await pronto(HtmlExport, 'a exportação de HTML')) {
      htmlExport?.open();
    }
  }

  /** Abre o lote de código; `arquivos` vem do arrasto na mesa de slides. */
  async function abrirCodigoLoteEditor(arquivos?: File[]) {
    if (await pronto(ImportarCodigoLote, 'a janela de código-fonte')) await codigoLote?.abrir(arquivos);
  }

  function announce(message: string) {
    editor.announcement = message;
    editor.actionRevision++;
  }

  /** Falha ao baixar parte do app: se foi por versão nova publicada, recarrega a página. */
  const versaoNova = () =>
    recarregarSeVersaoNova(announce, () => autossave.flush(), { portugues: idioma.atual === 'pt-BR' });

  /** Garante o componente montado antes de abrir. `false` se o download falhou. */
  async function pronto(carga: SobDemanda<unknown>, nome: string): Promise<boolean> {
    if (carga.componente) return true;
    try {
      await carga.pedir();
    } catch {
      if (!(await versaoNova())) announce(`Não foi possível carregar ${nome}. Tente de novo.`);
      return false;
    }
    await tick();
    return true;
  }

  let palco = $state<ReturnType<typeof SlideStage>>();

  async function apresentar() {
    palco?.confirmarPreviaDeLayout();
    const slideInicial = editor.active;
    // O aviso de apresentação vazia deve aparecer no editor, antes de pedir
    // tela cheia ao navegador.
    if (editor.slides.every((slide) => slide.hidden)) {
      if (await pronto(PresentationDialog, 'a apresentação')) void presentation?.open(slideInicial, false);
      return;
    }
    if (PresentationDialog.componente && presentation) {
      await presentation.open(slideInicial, true);
      return;
    }
    let fullscreenRequest: Promise<boolean> | undefined;
    try {
      fullscreenRequest = document.documentElement.requestFullscreen?.({ navigationUI: 'hide' }).then(
        () => true,
        () => false,
      );
    } catch {
      fullscreenRequest = Promise.resolve(false);
    }

    if (!(await pronto(PresentationDialog, 'a apresentação'))) {
      const enteredFullscreen = await fullscreenRequest;
      if (enteredFullscreen && document.fullscreenElement === document.documentElement) {
        await document.exitFullscreen().catch(() => {});
      }
      return;
    }

    await fullscreenRequest;
    void presentation?.open(slideInicial, false);
  }

  $effect(() => {
    document.documentElement.lang = idioma.atual;
    document.documentElement.dataset.lang = idioma.atual;
    document.title = isStudentJoinRoute
      ? 'nuwell.studio · Entrar na sessão'
      : isTeacherCodeRoute
        ? 'nuwell.studio · Acompanhamento do professor'
        : t('app.title');
  });

  $effect(() => {
    // O editor de título só existe no palco: baixa o chunk quando o alvo aparece.
    const alvo = editorTitulo.alvo;
    if (!alvo) return;

    BlockTitleStudio.pedir().catch(async () => {
      // Um clique mais novo pode ter selecionado outro bloco enquanto o chunk baixava.
      if (editorTitulo.alvo !== alvo || (await versaoNova())) return;
      editorTitulo.alvo = null;
      announce(
        idioma.atual === 'pt-BR'
          ? 'Não foi possível carregar o editor de título. Tente novamente.'
          : 'Could not load the title editor. Please try again.',
      );
    });
  });

  $effect(() => {
    if (!estadoEstudio.aberto) return;
    BlockStudioDialog.pedir().catch(async (erro) => {
      registrarFigura('app: falhou ao carregar a janela do estúdio', { erro: String(erro) });
      if (!estadoEstudio.aberto || (await versaoNova())) return;
      estadoEstudio.fechar('falha ao carregar a janela do estúdio');
      announce(
        idioma.atual === 'pt-BR'
          ? 'Não foi possível carregar o estúdio do bloco. Tente novamente.'
          : 'Could not load the block studio. Please try again.',
      );
    });
  });

  $effect(() => {
    if (isStudentJoinRoute || isTeacherCodeRoute) return;
    navegacao.iniciar();
    if (navegacao.tela === 'dashboard') {
      void DashboardProjetos.pedir();
    } else {
      if (monitorFonte.ativo) void FonteAoVivoView.pedir();
      else if (markdownAberto) void PainelMarkdown.pedir();
      if (navegacao.consumirApresentarAoAbrir()) {
        void tick().then(() => apresentar());
      }
    }
  });

  $effect(() => {
    if (isStudentJoinRoute || isTeacherCodeRoute || import.meta.env.DEV) return;
    const baixar = () => {
      PresentationDialog.pedir().catch(() => {
        /* o clique tenta de novo */
      });
    };
    if (typeof requestIdleCallback === 'function') requestIdleCallback(baixar, { timeout: 3000 });
    else setTimeout(baixar, 1500);
  });

  /** Atualiza os tokens antes de redesenhar os seletores de cor dos estúdios. */
  $effect.pre(() => {
    if (accent.value === 'petroleo') delete document.documentElement.dataset.accent;
    else document.documentElement.dataset.accent = accent.value;
    if (tema.value === 'dark') document.documentElement.dataset.theme = 'dark';
    else delete document.documentElement.dataset.theme;
    atualizarCoresHarmonicas();
  });

  $effect(() => {
    document.documentElement.style.setProperty('--slide-ratio', String(editor.slideWidthPx / editor.slideHeightPx));
  });
  let estrutura = $state<PainelEstrutura>();
  let measurement = $state<Measurement | null>(null);
  /** O trilho esquerdo lê estes dois só para o estado visual dos botões. */
  const preferencias = editorViewPreferences.ler();
  let estruturaAberta = $state(preferencias.estruturaAberta);
  let stageElement = $state<HTMLElement>();
  let availableStage = $state<StageSize>({ width: 0, height: 0 });
  const stageSize = $derived(
    fitSlideToStage(
      availableStage,
      { width: editor.slideWidthPx, height: editor.slideHeightPx },
      editor.zoom,
      editor.timerEnabled ? STAGE_TIMER_SPACE_PX : 0,
    ),
  );

  $effect(() => {
    if (stageElement && stageSize.width > 0)
      stageElement.style.setProperty('--stage-frame-width', `${stageSize.width}px`);
    stageElement?.style.setProperty('--stage-entropy-space', `${STAGE_ENTROPY_SPACE_PX}px`);
    stageElement?.style.setProperty('--stage-timer-space', `${STAGE_TIMER_SPACE_PX}px`);
  });

  // A Mesa pode mudar de altura (e o editor pode ser montado depois de sair do
  // Dashboard): o palco usa o espaço real restante em vez dos 154 px fixos da
  // faixa antiga. Usar `$effect` garante reconectar o ResizeObserver toda vez
  // que `navegacao.tela` volta para `'editor'`.
  $effect(() => {
    if (!exibeEditor) {
      stageElement = undefined;
      return;
    }
    // Re-executa quando alterna entre editor normal, painel Markdown e Modo Fonte ao Vivo.
    void monitorFonte.ativo;
    void FonteAoVivoView.componente;
    void markdownAberto;
    void PainelMarkdown.componente;
    void modoTrabalho;
    const stage = document.querySelector<HTMLElement>('.composition-stage');
    const header = document.querySelector<HTMLElement>('.editor-header, .fonte-header');
    if (!stage) return;
    stageElement = stage;
    const resize = () => {
      const style = getComputedStyle(stage);
      if (header)
        document.documentElement.style.setProperty(
          '--editor-header-height',
          `${header.getBoundingClientRect().height}px`,
        );
      const height = Math.max(1, stage.clientHeight - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom));
      const width = Math.max(1, stage.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight));
      if (availableStage.width !== width || availableStage.height !== height) availableStage = { width, height };
    };
    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(stage);
    if (header) observer.observe(header);
    return () => {
      observer.disconnect();
      document.documentElement.style.removeProperty('--editor-header-height');
      if (stageElement === stage) stageElement = undefined;
    };
  });

  function navegarParaSlide(index: number) {
    slideAjustandoDivisorias = null;
    if (!Number.isInteger(index) || index < 0 || index >= editor.slides.length || index === editor.active) return;
    if (estrutura) {
      estrutura.navegarParaSlide(index);
      return;
    }
    cancelarTransicaoSlide();
    const origem = capturarSlideDoPalco();
    const indoParaSlideSeguinte = index > editor.active;
    editor.selectSlide(index);
    void tick().then(() => animarTrocaDeSlide(origem, indoParaSlideSeguinte));
  }

  $effect(() => {
    editorViewPreferences.atualizar({ estruturaAberta });
  });

  function concluirDivisorias() {
    slideAjustandoDivisorias = null;
    void tick().then(() =>
      document.querySelector<HTMLElement>('#slide-settings-trigger')?.focus({ preventScroll: true }),
    );
  }

  async function openSlideSettings() {
    slideAjustandoDivisorias = null;
    if (editor.swapActive) editor.setSwapMode(false);
    if (globalSettings?.isOpen()) globalSettings.close();
    if (await pronto(SlideSettingsDialog, 'as configurações do slide')) void settings?.open();
  }

  async function openGlobalSettings(section?: string) {
    if (editor.swapActive) editor.setSwapMode(false);
    if (settings?.isOpen()) settings.close();
    if (await pronto(GlobalSettingsDialog, 'as configurações')) globalSettings?.open(section);
  }

  /** Ponte da janela do slide: fecha as configurações do slide e abre o padrão global. */
  async function openGlobalMotionFromSlide() {
    if (settings?.isOpen()) settings.close();
    await openGlobalSettings('motion');
  }

  async function abrirMetadados() {
    if (await pronto(DeckMetadataDialog, 'os metadados')) {
      await tick();
      deckMetadata?.open();
    }
  }

  async function abrirPaletaDeComandos() {
    if (commandPaletteOpen) {
      commandPaletteOpen = false;
      return;
    }
    if (document.querySelector('dialog[open]')) return;
    if (await pronto(CommandPalette, 'a paleta de comandos')) commandPaletteOpen = true;
  }

  function fecharPaletaDeComandos() {
    commandPaletteOpen = false;
  }

  async function duplicarApresentacao() {
    await navegacao.irParaDashboard('copy');
  }

  function toggleSwap() {
    if (settings?.isOpen()) settings.close();
    editor.setSwapMode(!editor.swapActive);
  }

  function toggleEstrutura() {
    void estrutura?.toggle();
  }

  function abrirInserir(ancora: HTMLElement, depois?: BlockId | null, vaga?: number, direcao?: DirecaoInsercao) {
    void estrutura?.abrirPaleta(ancora, depois, vaga, direcao);
  }

  function selecionarBlocoNoPalco(slideId: number, blockId: BlockId) {
    void estrutura?.selecionarDoPalco(slideId, blockId);
  }

  function editarCampoNoPalco(slideId: number, blockId: BlockId, field: string, value: string) {
    const block = editor.slides.find((item) => item.id === slideId)?.blocks.find((item) => item.id === blockId);
    if (!block) return;
    const data = editarCampo($state.snapshot(block.data), field, value);
    if (!data) return;
    const result = editor.updateBlockContent(slideId, blockId, data);
    if (!result.ok) editor.announcement = result.erro;
  }

  /** Campos em que as setas e o desfazer pertencem ao próprio campo. */
  const EDITABLE_SELECTOR = 'input,textarea,select,[contenteditable]:not([contenteditable="false"]),math-field';
  const ARROW_BLOCKING_SELECTOR = `${EDITABLE_SELECTOR},[role="slider"],[role="tree"],[role="menu"],[role="listbox"],dialog`;
  const UNDO_BLOCKING_SELECTOR = `${EDITABLE_SELECTOR},[role="textbox"]`;

  /** Ctrl/Cmd+Z, Ctrl/Cmd+Shift+Z e Ctrl/Cmd+Y: devolve `true` se o atalho era de desfazer/refazer (tratado ou não). */
  function handleUndoRedoKey(event: KeyboardEvent): boolean {
    const key = event.key.toLowerCase();
    const isUndoRedo =
      (event.ctrlKey || event.metaKey) && !event.altKey && (key === 'z' || (!event.shiftKey && key === 'y'));
    if (!isUndoRedo) return false;
    const target = event.target instanceof Element ? event.target : null;
    if (target?.closest(UNDO_BLOCKING_SELECTOR) || document.querySelector('dialog[open]')) return true;
    event.preventDefault();
    event.stopPropagation();
    if (key === 'z' && !event.shiftKey) editor.desfazer();
    else editor.refazer();
    return true;
  }

  /** `?` abre o cheatsheet de atalhos, fora de campos de texto e de janelas abertas. */
  function handleShortcutsKey(event: KeyboardEvent): boolean {
    if (event.key !== '?' || event.altKey || event.ctrlKey || event.metaKey) return false;
    const target = event.target instanceof Element ? event.target : null;
    if (target?.closest(EDITABLE_SELECTOR) || document.querySelector('dialog[open]:not(.shortcuts-dialog)'))
      return false;
    event.preventDefault();
    atalhosDaAjuda.alternar();
    return true;
  }

  /** Setas esquerda/direita sem modificadores navegam entre slides. */
  function handleSlideArrowKey(event: KeyboardEvent): boolean {
    const isPlainArrow =
      (event.key === 'ArrowLeft' || event.key === 'ArrowRight') &&
      !event.defaultPrevented &&
      !event.altKey &&
      !event.ctrlKey &&
      !event.metaKey &&
      !event.shiftKey &&
      !document.querySelector('dialog:modal');
    if (!isPlainArrow) return false;
    const target = event.target instanceof Element ? event.target : null;
    if (target?.closest(ARROW_BLOCKING_SELECTOR)) return true;
    event.preventDefault();
    const next = editor.active + (event.key === 'ArrowRight' ? 1 : -1);
    if (next < 0 || next >= editor.slides.length) return true;
    const thumbnailFocused = Boolean(target?.closest('.filmstrip-slide'));
    navegarParaSlide(next);
    if (thumbnailFocused) {
      document
        .querySelector<HTMLElement>(`.filmstrip-slide[data-index="${next}"] .mesa-thumb-button`)
        ?.focus({ preventScroll: true });
    }
    return true;
  }

  /**
   * Esc das janelas é da própria janela (`JanelaFlutuante.svelte`): aqui só
   * sobra o modo de troca de blocos, que não é uma janela.
   */
  function onkeydown(event: KeyboardEvent) {
    if (event.defaultPrevented) return;
    if (handleShortcutsKey(event)) return;
    if (handleUndoRedoKey(event) || handleSlideArrowKey(event)) return;
    if (event.key !== 'Escape' || document.querySelector('dialog:modal')) return;
    if (event.target instanceof Element && event.target.closest('.mesa-slides,.slide-context-menu,.slide-notes-card'))
      return;
    if (ajustandoDivisorias) {
      event.preventDefault();
      concluirDivisorias();
      return;
    }
    if (editor.swapSource) {
      event.preventDefault();
      editor.clearSwapSource();
    } else if (editor.swapActive) {
      event.preventDefault();
      editor.setSwapMode(false);
      document.querySelector<HTMLElement>('#slide-swap-trigger')?.focus();
    }
  }

  function handleContentZoomKey(event: KeyboardEvent): boolean {
    if (event.defaultPrevented || !event.ctrlKey || event.altKey || event.metaKey) return false;
    if (event.key === '+' || event.key === '=') {
      event.preventDefault();
      contentScale.zoomIn();
      return true;
    }
    if (event.key === '-') {
      event.preventDefault();
      contentScale.zoomOut();
      return true;
    }
    return false;
  }

  /**
   * O ouvinte global de teclado: no Modo Fonte ao Vivo só as setas são do editor;
   * desfazer/refazer e Esc ficam com a tela de fonte, que tem os próprios campos.
   */
  function onDocumentKeydown(event: KeyboardEvent) {
    if (!exibeEditor) return;
    const key = event.key.toLowerCase();
    if ((event.ctrlKey || event.metaKey) && !event.altKey && key === 'k') {
      event.preventDefault();
      event.stopPropagation();
      void abrirPaletaDeComandos();
      return;
    }
    if (commandPaletteOpen) return;
    if (
      (!monitorFonte.ativo || document.getElementById('presentation-dialog')?.matches(':modal')) &&
      handleContentZoomKey(event)
    )
      return;
    if (monitorFonte.ativo) handleSlideArrowKey(event);
    else onkeydown(event);
  }
</script>

<svelte:document onkeydown={onDocumentKeydown} />

{#if isStatsRoute}
  {#await import('$lib/estatisticas/EstatisticasPage.svelte')}
    <div style="padding:24px;font-family:var(--font-ui);color:var(--ink)" role="status">Carregando estatísticas...</div>
  {:then mod}
    {@const EstatisticasPage = mod.default}
    <EstatisticasPage />
  {:catch}
    <div style="padding:24px;font-family:var(--font-ui);color:var(--danger)" role="alert">
      Não foi possível carregar a página de estatísticas.
    </div>
  {/await}
{:else if isStatusRoute}
  {#await import('$lib/status/StatusPage.svelte')}
    <div style="padding:24px;font-family:var(--font-ui);color:var(--ink)" role="status">Carregando status...</div>
  {:then mod}
    {@const StatusPage = mod.default}
    <StatusPage />
  {:catch}
    <div style="padding:24px;font-family:var(--font-ui);color:var(--danger)" role="alert">
      Não foi possível carregar a página de status.
    </div>
  {/await}
{:else if isTeacherCodeRoute}
  {#await import('$lib/blocos/codigo/TeacherCodeWindow.svelte')}
    <div style="padding:24px;font-family:var(--font-ui);color:var(--ink)" role="status">
      Carregando o acompanhamento do professor...
    </div>
  {:then mod}
    {@const TeacherCodeWindow = mod.default}
    <TeacherCodeWindow />
  {:catch}
    <div style="padding:24px;font-family:var(--font-ui);color:var(--danger)" role="alert">
      Não foi possível carregar o acompanhamento do professor.
    </div>
  {/await}
{:else if isStudentJoinRoute}
  {#await import('$lib/blocos/codigo/aluno/StudentSessionShell.svelte')}
    <div style="padding:24px;font-family:var(--font-ui);color:var(--ink)" role="status">Carregando sessão...</div>
  {:then mod}
    {@const StudentSessionShell = mod.default}
    <StudentSessionShell />
  {:catch}
    <div style="padding:24px;font-family:var(--font-ui);color:var(--danger)" role="alert">
      Não foi possível carregar a tela do aluno.
    </div>
  {/await}
{:else if navegacao.tela === 'dashboard'}
  {#if DashboardProjetos.componente}
    {@const TelaDashboard = DashboardProjetos.componente}
    <TelaDashboard />
  {:else}
    <DashboardSkeleton />
  {/if}
{:else if monitorFonte.ativo}
  {#if FonteAoVivoView.componente}
    {@const TelaFonte = FonteAoVivoView.componente}
    <TelaFonte onpresent={apresentar} onsettings={openGlobalSettings} onselectslide={navegarParaSlide} />
  {:else}
    <div style="padding:24px;font-family:var(--font-ui);color:var(--ink)" role="status">
      Carregando modo fonte ao vivo…
    </div>
  {/if}
  {#if GlobalSettingsDialog.componente}{@const Janela = GlobalSettingsDialog.componente}<Janela
      bind:this={globalSettings}
    />{/if}
  {#if PresentationDialog.componente}{@const Janela = PresentationDialog.componente}<Janela
      bind:this={presentation}
    />{/if}
  {#if PdfExport.componente}{@const ExportadorPdf = PdfExport.componente}<ExportadorPdf bind:this={pdfExport} />{/if}
  {#if HtmlExport.componente}{@const ExportadorHtml = HtmlExport.componente}<ExportadorHtml
      bind:this={htmlExport}
    />{/if}
  <AvisoDoArquivo />
{:else}
  <EditorHeader
    onsettings={openGlobalSettings}
    onpresent={apresentar}
    onopenmetadata={abrirMetadados}
    oninserircodigo={abrirCodigoLoteEditor}
    {markdownAberto}
    {modoMarkdown}
    ontogglemarkdown={alternarMarkdown}
    {modoTrabalho}
    onchangemodo={alterarModoTrabalho}
    onexportpdf={exportarPdf}
    onexporthtml={exportarHtml}
  />
  <EditorActionNotice />
  {#if modoTrabalho === 'material'}
    {#if MaterialAlunoView.componente}
      {@const VistaMaterial = MaterialAlunoView.componente}
      {#key chaveModo}<VistaMaterial onirparaslide={irDoMaterialParaSlide} />{/key}
    {:else}
      <div style="padding:24px;font-family:var(--font-ui);color:var(--muted)" role="status">
        Carregando material do aluno…
      </div>
    {/if}
  {:else}
    <div
      class="editor-split-shell"
      class:is-markdown-open={markdownAberto}
      class:is-resizing={arrastandoDivisorMd}
      style:--md-split={`${markdownSplit}%`}
      bind:this={workspaceSplitEl}
    >
      {#if markdownAberto}
        <div class="editor-markdown-pane">
          {#if PainelMarkdown.componente}
            {@const PainelMd = PainelMarkdown.componente}
            <PainelMd
              modo={modoMarkdown}
              onchangemodo={definirModoMarkdown}
              onclose={alternarMarkdown}
              onselectslide={navegarParaSlide}
              onopensettings={openSlideSettings}
            />
          {:else}
            <div style="padding:16px;font-family:var(--font-ui);color:var(--muted)" role="status">
              Carregando Markdown…
            </div>
          {/if}
        </div>
        <div
          class="editor-split-divider"
          role="separator"
          aria-orientation="vertical"
          aria-label="Redimensionar painel Markdown"
          onpointerdown={iniciarArrastoDivisorMd}
        ></div>
      {/if}
      <div class="composition-body">
        <SlideStage
          bind:this={palco}
          onsettings={openSlideSettings}
          onswap={toggleSwap}
          onestrutura={toggleEstrutura}
          oninserir={abrirInserir}
          onselectblock={selecionarBlocoNoPalco}
          oninlineedit={editarCampoNoPalco}
          onselectslide={navegarParaSlide}
          {estruturaAberta}
          previaExperimental={previaExperimental?.slideId === editor.slide.id ? previaExperimental.grade : null}
          {selecaoExperimental}
          {ajustandoDivisorias}
          onconcluirdivisorias={concluirDivisorias}
        />
        <Filmstrip onselectslide={navegarParaSlide} oncodigodrop={abrirCodigoLoteEditor} />
      </div>
    </div>
    <PainelEstrutura bind:this={estrutura} bind:aberta={estruturaAberta} />
  {/if}
  <!-- Edição em grupo (experimental): desligada sem a flag de build. -->
  {#if import.meta.env.VITE_COLAB === 'true' && temBackend()}
    {#await import('$lib/colaboracao/PainelColab.svelte') then { default: PainelColab }}<PainelColab />{/await}
  {/if}
  {#if SlideSettingsDialog.componente}{@const Janela = SlideSettingsDialog.componente}
    <Janela
      bind:this={settings}
      slide={editor.slide}
      {measurement}
      onapply={(layout) => editor.applyLayout(layout)}
      onkeepslots={(manter) => editor.setKeepSlots(manter)}
      onpreview={(previa) => (previaExperimental = previa)}
      onselecao={(selecao) => (selecaoExperimental = selecao)}
      onajustardivisorias={() => {
        settings?.close();
        slideAjustandoDivisorias = editor.slide.id;
        void tick().then(() => {
          document
            .querySelector<HTMLElement>('#main-preview .deck-divisorias [role="separator"]:not([hidden])')
            ?.focus({ preventScroll: true });
        });
      }}
      onopenglobalmotion={openGlobalMotionFromSlide}
    />
  {/if}
  {#if GlobalSettingsDialog.componente}{@const Janela = GlobalSettingsDialog.componente}<Janela
      bind:this={globalSettings}
    />{/if}
  {#if AssistenteJanela?.componente}{@const Janela = AssistenteJanela.componente}<Janela />{/if}
  {#if DeckMetadataDialog.componente}{@const JanelaMetadados = DeckMetadataDialog.componente}<JanelaMetadados
      bind:this={deckMetadata}
    />{/if}
  {#snippet studioLoadingOverlay(rotulo: string, aoFechar: () => void)}
    <div
      class="studio-loading-overlay"
      role="dialog"
      aria-modal="true"
      aria-busy="true"
      aria-label={rotulo}
      tabindex="-1"
      onclick={(evento) => {
        if (evento.target === evento.currentTarget) aoFechar();
      }}
      onkeydown={(evento) => {
        if (evento.key === 'Escape') aoFechar();
      }}
    >
      <div class="studio-loading-card">
        <span class="studio-loading-spinner" aria-hidden="true"></span>
        <span>{rotulo}</span>
      </div>
    </div>
  {/snippet}
  {#if editorTitulo.alvo && BlockTitleStudio.componente}
    {@const alvo = editorTitulo.alvo}{@const Janela = BlockTitleStudio.componente}
    {#key `${alvo.slideId}:${alvo.blockId}`}
      <Janela slideId={alvo.slideId} blockId={alvo.blockId} />
    {/key}
  {:else if editorTitulo.alvo}
    {@render studioLoadingOverlay(
      idioma.atual === 'pt-BR' ? 'Carregando editor de título…' : 'Loading title editor…',
      () => {
        editorTitulo.alvo = null;
      },
    )}
  {/if}
  {#if estadoEstudio.aberto && BlockStudioDialog.componente}{@const Janela = BlockStudioDialog.componente}<Janela
    />{:else if estadoEstudio.aberto}
    {@render studioLoadingOverlay(
      idioma.atual === 'pt-BR' ? 'Carregando estúdio do bloco…' : 'Loading block studio…',
      () => {
        estadoEstudio.fechar('cancelado durante o carregamento');
      },
    )}
  {/if}
  <ResolucaoHost />
  <FiguraEquacaoHost />
  {#if PresentationDialog.componente}{@const Janela = PresentationDialog.componente}<Janela
      bind:this={presentation}
    />{/if}
  <ShortcutsDialog />
  {#if PdfExport.componente}{@const ExportadorPdf = PdfExport.componente}<ExportadorPdf bind:this={pdfExport} />{/if}
  {#if HtmlExport.componente}{@const ExportadorHtml = HtmlExport.componente}<ExportadorHtml
      bind:this={htmlExport}
    />{/if}
  {#if ImportarCodigoLote.componente}{@const JanelaCodigo = ImportarCodigoLote.componente}<JanelaCodigo
      bind:this={codigoLote}
      modo="editor"
    />{/if}
  {#if commandPaletteOpen && CommandPalette.componente}{@const Paleta = CommandPalette.componente}<Paleta
      onclose={fecharPaletaDeComandos}
      onexportpdf={exportarPdf}
      onpresent={apresentar}
      ontogglemarkdown={alternarMarkdown}
      onduplicate={duplicarApresentacao}
      onbacktoprojects={() => void navegacao.irParaDashboard()}
      onopensettings={(section) => void openGlobalSettings(section)}
      ongotoslide={navegarParaSlide}
    />{/if}
  <span id="swap-announcement" class="visually-hidden" role="status" aria-live="polite">{editor.announcement}</span>
  {#if SlideSettingsDialog.componente}
    <LayoutMeasurer slide={editor.slide} onmeasure={(result) => (measurement = result)} />
  {/if}
  <AvisoDoArquivo />
{/if}

<style>
  :global(::view-transition-group(nuwell-slide)) {
    animation-duration: 450ms;
    animation-timing-function: cubic-bezier(.22,.78,.22,1);
    z-index: var(--layer-view-transition-slide);
  }

  :global(::view-transition-old(nuwell-slide)),
  :global(::view-transition-new(nuwell-slide)) {
    width: 100%;
    height: 100%;
    object-fit: contain;
    animation-duration: 450ms;
  }

  :global(::view-transition) {
    pointer-events: none;
  }

  .editor-split-shell {
    flex: 1;
    min-height: 0;
    min-width: 0;
    height: calc(100dvh - 54px);
    display: flex;
    overflow: hidden;
  }

  .editor-split-shell.is-resizing {
    user-select: none;
    cursor: col-resize;
  }

  .editor-markdown-pane {
    width: var(--md-split, 42%);
    min-width: 260px;
    max-width: 72%;
    height: 100%;
    min-height: 0;
    flex: none;
    overflow: hidden;
  }

  .editor-split-divider {
    width: 6px;
    margin-left: -3px;
    margin-right: -3px;
    flex: none;
    cursor: col-resize;
    position: relative;
    z-index: var(--layer-editor);
    background: transparent;
  }

  .editor-split-divider::after {
    content: '';
    position: absolute;
    inset: 0 2px;
    background: transparent;
    transition: background-color 120ms ease;
  }

  .editor-split-divider:hover::after,
  .editor-split-shell.is-resizing .editor-split-divider::after {
    background: var(--accent);
  }

  .editor-split-shell > .composition-body {
    flex: 1;
    min-width: 0;
    min-height: 0;
    height: 100%;
  }

  @media (max-width: 860px) {
    .editor-split-shell.is-markdown-open {
      flex-direction: column;
    }

    .editor-split-shell.is-markdown-open .editor-markdown-pane {
      width: 100%;
      max-width: none;
      height: 44%;
    }

    .editor-split-shell.is-markdown-open .editor-split-divider {
      display: none;
    }
  }

  .studio-loading-overlay {
    position: fixed;
    inset: 0;
    z-index: var(--layer-window);
    display: grid;
    place-items: center;
    padding: 16px;
    background: var(--overlay);
  }

  .studio-loading-card {
    display: inline-flex;
    align-items: center;
    gap: 12px;
    padding: 16px 22px;
    border: 1px solid var(--line);
    border-radius: var(--radius-window);
    background: var(--panel);
    color: var(--ink);
    box-shadow: var(--shadow-dialog);
    font: 500 14px/1.4 var(--font-ui);
  }

  .studio-loading-spinner {
    width: 18px;
    height: 18px;
    flex: 0 0 18px;
    border: 2.5px solid var(--line);
    border-top-color: var(--accent);
    border-radius: 50%;
    animation: studio-loading-spin 0.8s linear infinite;
  }

  @keyframes studio-loading-spin {
    to {
      transform: rotate(360deg);
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .studio-loading-spinner {
      animation: none;
      border-color: var(--accent);
    }
  }
</style>
