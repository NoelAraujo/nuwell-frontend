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
  import InlineTextColorBar from './InlineTextColorBar.svelte';
  import SlideBlockInserter from './SlideBlockInserter.svelte';
  import { idioma, t } from '../state/idioma.svelte';
  import { slideNotes } from '../state/slideNotes.svelte';
  import './slide-stage-notes.css';
  import type BlockToolsComponent from './BlockTools.svelte';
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
  import type { LayoutKey } from '../types';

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
  let larguraPalco = $state(0);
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
    if (somenteLeitura || !editor.selectedBlock || !(event.target instanceof Element)) return;
    if (preview?.contains(event.target) && event.target.closest('[data-block]')) return;
    // Mexer na interface flutuante (janelas) não é "clicar fora" do bloco.
    if (event.target.closest('dialog')) return;
    selecaoSemContorno = editor.selectedBlock;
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

  function alternarLayout() {
    layoutAberto = !layoutAberto;
  }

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

  /** Ctrl+V de imagem fora de campo de texto; o restante da colagem segue normal. */
  function colarArquivos(evento: ClipboardEvent) {
    if (somenteLeitura || ajustandoDivisorias || evento.defaultPrevented) return;
    const alvo = evento.target;
    if (
      alvo instanceof Element &&
      alvo.closest('input,textarea,select,[contenteditable]:not([contenteditable="false"]),math-field')
    )
      return;
    const arquivos = Array.from(evento.clipboardData?.files ?? []);
    if (!arquivos.length) return;
    evento.preventDefault();
    void inserirArquivos(arquivos);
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

<svelte:window onpointerdown={dispensarContorno} onpaste={colarArquivos} />

<main
  class="composition-stage"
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
        {larguraPalco}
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
    <div
      bind:this={preview}
      bind:clientWidth={larguraPalco}
      class="main-preview"
      id="main-preview"
      style:--deck-content-scale={contentScale.css}
    >
      <DeckSlide
        projeto={autossave.nome || ''}
        bind:this={slideView}
        slide={previaExperimental ? { ...editor.slide, grid: previaExperimental } : editor.slide}
        {selecaoExperimental}
        {ajustandoDivisorias}
        equationNumbers={numeracaoEquacoes}
        swap={!somenteLeitura &&
        !previaExperimental &&
        !selecaoExperimental &&
        !ajustandoDivisorias &&
        editor.swapActive
          ? swap
          : null}
        onvaga={somenteLeitura || editMode || previaExperimental || selecaoExperimental || ajustandoDivisorias
          ? undefined
          : vagaNoPalco}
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
        animarBlocos
        persistCodeView={!somenteLeitura}
        inlineEditBlock={somenteLeitura || ajustandoDivisorias ? null : inlineEditBlock}
        oninlineedit={somenteLeitura ? undefined : oninlineedit}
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
          bind:this={layoutGatilho}
          type="button"
          class="slide-layout-trigger icon-control"
          id="slide-layout-trigger"
          aria-label={idioma.atual === 'pt-BR' ? 'Layout do slide' : 'Slide layout'}
          title={idioma.atual === 'pt-BR' ? 'Layout do slide' : 'Slide layout'}
          aria-haspopup="menu"
          aria-expanded={layoutAberto}
          onclick={alternarLayout}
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
  {#if !somenteLeitura}
    <SlideBlockInserter
      {preview}
      slideId={editor.slide.id}
      disabled={Boolean(previaExperimental || selecaoExperimental || ajustandoDivisorias) ||
        emSangria ||
        editMode ||
        editor.swapActive ||
        !!editor.dragBlock}
      oninsert={(ancora, depois, direcao) => oninserir(ancora, depois, undefined, direcao)}
    />
  {/if}
</main>

{#if !somenteLeitura && !ajustandoDivisorias && toolBlock && toolTarget && !editMode && !editor.swapActive && BlockToolsLoader.componente}{@const BlockTools =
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

  @media (max-width: 700px) {
    .stage-edit-banner-hint {
      display: none;
    }

    .stage-layout-opcoes {
      grid-template-columns: minmax(0, 1fr);
    }
  }
</style>
