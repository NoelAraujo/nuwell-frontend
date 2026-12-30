import { aplicarAcaoGrafo, type AcaoGrafo } from '../deck/acoesGrafo';
import { referencias } from '../material/figuras';
import type { Opcao } from '../deck/opcoesColagem';
import { posicaoParaColagem } from '../deck/classificarColagem';
import { validar as validarColagem } from '../deck/ndjson';
import { reconciliarLinhasDestacadasCodigo } from '../blocos/codigo/modelo';
import { desvincularCopiaTimeline } from '../blocos/timeline/ligacao';
import { unirEquacoes } from '../deck/unirEquacoes';
import { unificarBlocos } from '../deck/unificarBlocos';
import {
  alinharBlocos,
  type ModoAlinhamentoBlocos,
  alinharSelecaoParcial,
  compilarPosicoesParaGrade,
  dividirPosicao,
  dividirTextoInteligente,
  type PosicaoLivre,
} from '../deck/layoutLivre';
import {
  VAZIO,
  igualarFaixas,
  inserirEmDirecao,
  inserirJunto,
  moverParaVaga,
  remover,
  retangulos,
  simplificarGrade,
  semVagas,
  trocar,
  type AcaoDeGrade,
  type DirecaoInsercao,
} from '../deck/grade';
import { sangriaDoSlide } from '../deck/sangria';
import { abrirEspacoSobreDinamico, dinamicoComoFundo } from '../deck/fundoDinamico';
import { calcularPesosProporcionais, comporAutomatico, gradeDoLayout, paresDeLeitura } from '../deck/presets';
import { notaDePratica, reunirPratica, type Questao } from '../material/pratica';
import type { CategoriaComentarioMaterial } from '../types';
import type { ResultadoAplicacaoDivisao } from '../deck/dividir';
import { dividirBlocoEmPartes } from '../deck/dividirBloco';
import { otimizarDeckGuloso, type ResultadoOtimizacaoDeck } from '../deck/entropia/otimizadorGuloso';
import { apagarBloco, apagarSlide, criarBloco, duplicarBloco, duplicarSlide, idLivre, renumerar } from '../deck/editar';
import {
  abrir as abrirNDJSONDoTexto,
  abrirDocumento,
  paraNDJSON as paraNDJSONDoDeck,
  idDeSlide,
  CONFIG_DECK_PADRAO,
  ESPACO_PADRAO_DOS_BLOCOS,
  ESPACO_MAXIMO_DOS_BLOCOS,
  MARGEM_MAXIMA_DO_SLIDE,
  MARGEM_PADRAO_DO_SLIDE,
  RAIO_PADRAO_DOS_BLOCOS,
  type ConfiguracoesDoDeck,
  type Deck,
} from '../deck/ndjson';
import { clonarJson } from '../deck/clonarJson';
import { transacao, type Operacao } from '../deck/operacoes';
import { slugDoTitulo } from '../deck/projetos';
import { desfazerPasso, limitarIndice, refazerPasso, registrarPasso, type SnapshotEditor } from './editor/historico';
import { aplicarDadosIniciais, posicionarCopiaLivre } from './editor/blocos';
import { posicaoNaGrade } from './editor/grade';
import { indiceDoUltimoSlide, reutilizarSlidesSemAlteracao } from './editor/persistencia';
import { criarSlideDerivado } from './editor/slides';
import { hiddenBlocks, initialSlides, padNumber, readingOrder, tituloInicial } from '../data/slides';
import { blocoNovo, CHAVE_I18N_DO_TIPO, NOME_DO_TIPO, type OpcoesDeBloco } from '../deck/catalogo';
import {
  DEFAULT_SLIDE_CREDIT,
  type Block,
  type BlockId,
  type BlockType,
  type LayoutKey,
  type Slide,
  type Spacing,
} from '../types';
import {
  duplicarSlidesSelecionados,
  ID_MAXIMO_DE_SLIDE,
  montarSlideEmBranco,
  moverSelecaoParaSecao,
  moverSelecaoUmaPosicao,
  proximoIdLivreDeSlide,
  slidesSemOsSelecionados,
} from './operacoesDeSlides';
import { editorViewPreferences } from './editorViewPreferences';
import { idioma, t } from './idioma.svelte';
import { tema } from './tema.svelte';
import { accent } from './accent.svelte';
import { execucaoCodigo } from './execucaoCodigo.svelte';
import { autoEmbed } from './autoEmbed.svelte';
import { pdfPreferencias } from './pdfPreferencias.svelte';
import { presentationSurround } from './presentationSurround.svelte';
import { presentationProportion } from './presentationProportion.svelte';
import { presentationNavigation } from '../presentation/presentationNavigation.svelte';
import { contentScale } from '../zoom/contentScale.svelte';
import {
  clampMotionSpeed,
  normalizeAnimationSettings,
  presentationMotion,
  type FragmentGranularity,
  type SlideAnimationSettings,
  type SlideTransitionOverride,
} from '../slides/presentationMotion.svelte';
import { untrack } from 'svelte';
import { presentationTimer } from './presentationTimer.svelte';
import { DEFAULT_SLIDE_HEIGHT_PX, DEFAULT_SLIDE_WIDTH_PX, segundosAteHorario } from '../presentation/slideDimensions';
import { clampZoom } from '../zoom/zoomLimits';

/** Teto da pilha de desfazer: um deck inteiro por gesto não pode crescer sem fim. */
const LIMITE_DO_HISTORICO = 40;
const preferenciasIniciais = editorViewPreferences.ler();
const TITULO_INICIAL = tituloInicial();
/**
 * A posição salva como estava ao carregar a página. O projeto chega do disco DEPOIS
 * (fetch assíncrono), e até lá o efeito do fim do arquivo já gravou o slide em que
 * o deck de exemplo abriu — ler a preferência nessa hora devolveria o slide 0 e o
 * F5 nunca voltaria ao lugar. A primeira abertura consome esta cópia; as seguintes
 * (watcher, conflito 409) usam a preferência viva, que já é o slide atual.
 */
let ultimoSlideDoBoot = preferenciasIniciais.ultimoSlide;

/** Estado do editor: slides, slide ativo, preferências de visualização e a troca de blocos. */
class Editor {
  slides = $state<Slide[]>(initialSlides());
  // Sem projeto no disco (ou fora do dev), o deck de exemplo também volta ao lugar.
  active = $state(indiceDoUltimoSlide({ titulo: TITULO_INICIAL, slides: this.slides }, ultimoSlideDoBoot));
  title = $state(TITULO_INICIAL);
  metadados = $state<Deck['metadados']>();
  zoom = $state(preferenciasIniciais.zoom);
  filmstripCollapsed = $state(preferenciasIniciais.filmstripCollapsed);
  timerEnabled = $state<boolean>(CONFIG_DECK_PADRAO.cronometro.ativo);
  timerAutoAdvance = $state<boolean>(CONFIG_DECK_PADRAO.cronometro.avancarAuto);
  showSlideCounter = $state<boolean>(CONFIG_DECK_PADRAO.mostrarContador);
  showSlideLabels = $state<boolean>(CONFIG_DECK_PADRAO.mostrarRotulos);
  entropyEnabled = $state<boolean>(CONFIG_DECK_PADRAO.entropia);
  timerSeconds = $state<number>(CONFIG_DECK_PADRAO.cronometro.segundos);
  timerMode = $state<'duration' | 'end-time'>(CONFIG_DECK_PADRAO.cronometro.modo);
  timerEndTime = $state<string>(CONFIG_DECK_PADRAO.cronometro.horarioFim);
  slideUnit = $state(preferenciasIniciais.slideUnit);
  slideWidthPx = $state(DEFAULT_SLIDE_WIDTH_PX);
  slideHeightPx = $state(DEFAULT_SLIDE_HEIGHT_PX);
  /** Curvatura dos cantos dos blocos, em % da largura do slide. Padrão: sem curvatura. */
  raioBlocos = $state(RAIO_PADRAO_DOS_BLOCOS);
  /** Espaço entre os blocos (o padding da grade), em % da largura do slide. */
  espacoBlocos = $state(ESPACO_PADRAO_DOS_BLOCOS);
  /** Margem entre os blocos e as bordas do slide, em % da largura. */
  margemSlide = $state(MARGEM_PADRAO_DO_SLIDE);

  swapActive = $state(false);
  swapSource = $state<BlockId | null>(null);
  swapTarget = $state<BlockId | null>(null);
  /** Mensagem lida pelo leitor de tela (`#swap-announcement`). */
  announcement = $state('');
  /** Bloco realçado no palco: a linha dele está sob o cursor no painel Estrutura. */
  highlight = $state<BlockId | null>(null);
  /** Bloco escolhido na árvore; permanece marcado depois que o cursor sai da linha. */
  selectedBlock = $state<{ slideId: number; blockId: BlockId } | null>(null);
  /** Liga/desliga a borda de seleção no palco sem perder qual bloco está selecionado. */
  selectionHighlight = $state(preferenciasIniciais.selectionHighlight);
  /** Bloco na mão durante um arrasto do painel Estrutura: contorno firme na posição proposta. */
  dragBlock = $state<BlockId | null>(null);
  /** Bloco que acabou de mudar de lugar: pisca no palco (o "olhe aqui" do meutemplate). */
  flash = $state<{ slide: number; block: BlockId } | null>(null);

  /** Quantos passos dá para desfazer/refazer. As interfaces leem isto; as pilhas não são reativas. */
  passos = $state(0);
  passosRefazer = $state(0);
  /** Sinal de um gesto concluído, inclusive quando a pilha chega ao seu teto. */
  actionRevision = $state(0);

  /** Exibe aviso visual (`EditorActionNotice`) e anuncia para leitores de tela. */
  notificar(mensagem: string): void {
    this.announcement = mensagem;
    this.actionRevision += 1;
  }
  /** O deck inteiro ANTES de cada gesto estrutural, do mais antigo ao mais recente. */
  #historico: SnapshotEditor[] = [];
  #refazer: SnapshotEditor[] = [];
  /** Um arrasto nas divisórias da grade já abriu o passo de histórico? */
  #gradeEmGesto = false;
  #antesDeRemover = new Set<(ids: ReadonlySet<number>) => void>();
  /** Origem da última alteração aplicada no deck (usada pelo painel Markdown). */
  ultimaOrigemAlteracao = $state<'visual' | 'markdown' | 'externo'>('visual');
  #ultimaEdicaoMarkdownEm = 0;

  /**
   * Permite a quem tem texto ainda não gravado (ex.: anotações em debounce) gravá-lo
   * no slide ANTES de ele ser removido, para a fotografia do desfazer já conter o texto.
   * O ouvinte roda de forma síncrona. Devolve a função que desregistra.
   */
  antesDeRemoverSlides(listener: (ids: ReadonlySet<number>) => void): () => void {
    this.#antesDeRemover.add(listener);
    return () => {
      this.#antesDeRemover.delete(listener);
    };
  }

  get slide(): Slide {
    return this.slides[this.active]!;
  }

  get podeDesfazer(): boolean {
    return this.passos > 0;
  }

  get podeRefazer(): boolean {
    return this.passosRefazer > 0;
  }

  // --- Desfazer (F0c: cada gesto volta em UM passo) ---------------------------
  //
  // A fotografia é do deck inteiro, tirada antes do gesto. É simples de propósito:
  // os gestos são poucos e o deck é pequeno; um log de operações daria o mesmo
  // resultado com muito mais código para manter.

  #registrar() {
    registrarPasso(
      this,
      this.#historico,
      this.#refazer,
      () => this.#fotografar(),
      LIMITE_DO_HISTORICO,
      () => {
        this.ultimaOrigemAlteracao = 'visual';
        this.#ultimaEdicaoMarkdownEm = 0;
      },
    );
  }

  /** A fotografia de agora, com as configurações se o passo que vai voltar também as tiver. */
  #fotografarComo(outra: SnapshotEditor): SnapshotEditor {
    const agora = this.#fotografar();
    if (outra.config) agora.config = clonarJson(this.#coletarConfiguracoesDoDeck());
    return agora;
  }

  #fotografar(): SnapshotEditor {
    return {
      title: this.title,
      metadados: $state.snapshot(this.metadados),
      width: this.slideWidthPx,
      height: this.slideHeightPx,
      raioBlocos: this.raioBlocos,
      espacoBlocos: this.espacoBlocos,
      margemSlide: this.margemSlide,
      slides: clonarJson(this.slides),
      active: this.active,
      selectedBlock: this.selectedBlock ? { ...this.selectedBlock } : null,
    };
  }

  /** Solta a seleção quando o bloco selecionado não existe mais em nenhum slide. */
  #descartarSelecaoOrfa() {
    const selecionado = this.selectedBlock;
    if (!selecionado) return;
    const existe = this.slides.some(
      (slide) => slide.id === selecionado.slideId && slide.blocks.some((block) => block.id === selecionado.blockId),
    );
    if (!existe) this.selectedBlock = null;
  }

  /**
   * Depois de um documento remoto: solta só o que aponta para bloco que sumiu (troca em
   * curso, realce, arrasto, piscada). Quem ainda existe segue como o usuário deixou.
   */
  #descartarTrocaERealcesOrfaos() {
    const existe = (id: BlockId | null, slide: Slide | undefined = undefined) =>
      id !== null && (slide ? [slide] : this.slides).some((item) => item.blocks.some((block) => block.id === id));
    const ativo = this.slides[this.active];
    if (!existe(this.swapSource, ativo)) this.swapSource = null;
    if (!existe(this.swapTarget, ativo)) this.swapTarget = null;
    if (!existe(this.highlight)) this.highlight = null;
    if (!existe(this.dragBlock)) this.dragBlock = null;
    if (
      this.flash &&
      !existe(
        this.flash.block,
        this.slides.find((item) => item.id === this.flash!.slide),
      )
    )
      this.flash = null;
  }

  /** Apaga os realces transitórios do palco (cursor na Estrutura, arrasto, piscada). */
  #limparRealces() {
    this.highlight = null;
    this.dragBlock = null;
    this.flash = null;
  }

  /** Adota o tamanho de slide e as configurações globais do deck lido (ou padrão quando ausentes). */
  #adotarTamanhoDoDeck(deck: Deck) {
    this.slideWidthPx = deck.slideSize?.widthPx ?? DEFAULT_SLIDE_WIDTH_PX;
    this.slideHeightPx = deck.slideSize?.heightPx ?? DEFAULT_SLIDE_HEIGHT_PX;
    this.raioBlocos = deck.aparencia?.raio ?? RAIO_PADRAO_DOS_BLOCOS;
    this.espacoBlocos = deck.aparencia?.espaco ?? ESPACO_PADRAO_DOS_BLOCOS;
    this.margemSlide = deck.aparencia?.margem ?? MARGEM_PADRAO_DO_SLIDE;
    this.#adotarConfiguracoesDoDeck(deck.config);
  }

  #coletarConfiguracoesDoDeck(): ConfiguracoesDoDeck {
    return {
      tema: tema.modo,
      acento: accent.value,
      escalaConteudo: contentScale.value,
      alturaAcompanha: contentScale.alturaAcompanha,
      conteudoPodePassar: contentScale.conteudoPodePassar,
      transicao: presentationMotion.transition,
      velocidadeTransicao: presentationMotion.transitionSpeed,
      animacao: presentationMotion.animation,
      entorno: {
        intensidade: presentationSurround.intensity,
        imagem: presentationSurround.image,
        tamanhoImagem: presentationSurround.imageSize,
        opacidadeImagem: presentationSurround.imageOpacity,
        posicaoImagem: presentationSurround.imagePosition,
      },
      proporcao: presentationProportion.mode,
      rolarAntesDeAvancar: presentationNavigation.scrollBeforeAdvance,
      mostrarContador: this.showSlideCounter,
      mostrarRotulos: this.showSlideLabels,
      entropia: this.entropyEnabled,
      cronometro: {
        ativo: this.timerEnabled,
        avancarAuto: this.timerAutoAdvance,
        segundos: this.timerSeconds,
        modo: this.timerMode,
        horarioFim: this.timerEndTime,
      },
      execucaoCodigo: {
        remota: execucaoCodigo.remotaPermitida,
        unkernel: execucaoCodigo.unkernelAtivo,
        distroUrl: execucaoCodigo.unkernelDistroUrl,
      },
      autoEmbed: autoEmbed.ativo,
      pdfNormalizarZoom: pdfPreferencias.normalizarZoom,
    };
  }

  #adotarConfiguracoesDoDeck(cfg?: ConfiguracoesDoDeck) {
    tema.aplicarDoDeck(cfg?.tema);
    accent.aplicarDoDeck(cfg?.acento);
    contentScale.aplicarDoDeck(cfg?.escalaConteudo, cfg?.alturaAcompanha, cfg?.conteudoPodePassar);
    presentationMotion.aplicarDoDeck({
      transicao: cfg?.transicao,
      velocidadeTransicao: cfg?.velocidadeTransicao,
      animacao: cfg?.animacao,
    });
    presentationSurround.aplicarDoDeck(cfg?.entorno);
    presentationProportion.aplicarDoDeck(cfg?.proporcao);
    presentationNavigation.aplicarDoDeck(cfg?.rolarAntesDeAvancar);
    execucaoCodigo.aplicarDoDeck(cfg?.execucaoCodigo);
    autoEmbed.aplicarDoDeck(cfg?.autoEmbed);
    pdfPreferencias.aplicarDoDeck(cfg?.pdfNormalizarZoom);
    this.showSlideCounter = cfg?.mostrarContador ?? CONFIG_DECK_PADRAO.mostrarContador;
    this.showSlideLabels = cfg?.mostrarRotulos ?? CONFIG_DECK_PADRAO.mostrarRotulos;
    this.entropyEnabled = cfg?.entropia ?? CONFIG_DECK_PADRAO.entropia;
    this.timerEnabled = cfg?.cronometro?.ativo ?? CONFIG_DECK_PADRAO.cronometro.ativo;
    this.timerAutoAdvance =
      this.timerEnabled && (cfg?.cronometro?.avancarAuto ?? CONFIG_DECK_PADRAO.cronometro.avancarAuto);
    this.timerSeconds = cfg?.cronometro?.segundos ?? CONFIG_DECK_PADRAO.cronometro.segundos;
    this.timerMode = cfg?.cronometro?.modo ?? CONFIG_DECK_PADRAO.cronometro.modo;
    this.timerEndTime = cfg?.cronometro?.horarioFim ?? CONFIG_DECK_PADRAO.cronometro.horarioFim;
  }

  /**
   * Termina de adotar um documento já validado: título, metadados, aparência e o
   * slide ativo de volta por id (o índice 0 quando ele sumiu). As três portas de
   * entrada do deck — arquivo, operações e Markdown — fazem esta mesma sequência,
   * nesta mesma ordem; `slides` já vem atribuído por quem chama.
   */
  #adotarDocumento(deck: Deck, activeId: number) {
    this.title = deck.titulo;
    this.metadados = deck.metadados;
    this.#adotarTamanhoDoDeck(deck);
    this.active = Math.max(
      0,
      this.slides.findIndex((slide) => slide.id === activeId),
    );
  }

  #restaurar(estado: SnapshotEditor) {
    this.actionRevision++;
    this.title = estado.title;
    this.metadados = estado.metadados;
    this.slideWidthPx = estado.width;
    this.slideHeightPx = estado.height;
    this.raioBlocos = estado.raioBlocos;
    this.espacoBlocos = estado.espacoBlocos;
    this.margemSlide = estado.margemSlide;
    this.slides = estado.slides;
    if (estado.config) this.#adotarConfiguracoesDoDeck(estado.config);
    this.active = Math.max(0, Math.min(estado.active, this.slides.length - 1));
    this.selectedBlock = estado.selectedBlock;
    this.clearSwapSource();
    this.#limparRealces();
  }

  /**
   * A interface avisa ANTES de um gesto que ela mesma calcula (o arrasto do painel
   * Estrutura, o Alt+↑/↓ num bloco): esses não passam por um método daqui, então
   * sem o aviso não haveria o que desfazer.
   */
  registrarGesto() {
    this.#registrar();
  }

  /**
   * Outro projeto entrou na tela. As fotografias são do anterior: desfazer até elas
   * poria o conteúdo dele no arquivo deste, e o autosave gravaria por cima.
   */
  esquecerHistorico() {
    this.#historico.length = 0;
    this.#refazer.length = 0;
    this.passos = 0;
    this.passosRefazer = 0;
  }

  /** O gesto não mudou nada (arrasto devolvido ao lugar): descarta a fotografia. */
  esquecerGesto() {
    this.#historico.pop();
    this.passos = this.#historico.length;
  }

  /**
   * Numa sala de edição em grupo, desfazer é só do que a própria pessoa fez: a
   * fotografia do deck inteiro voltaria o trabalho alheio.
   */
  historicoDaSala: { desfazer(): void; refazer(): void } | null = null;

  /** Documento vindo da sala: troca só o que mudou, sem criar passo de desfazer. */
  aplicarDaSala(deck: Deck): void {
    const activeId = this.slide?.id;
    const indice = this.active;
    this.slides = reutilizarSlidesSemAlteracao(this.slides, deck.slides);
    this.title = deck.titulo;
    this.metadados = deck.metadados;
    if (JSON.stringify(deck.slideSize) !== JSON.stringify(this.documentoAtual().slideSize))
      this.slideWidthPx = deck.slideSize?.widthPx ?? this.slideWidthPx;
    this.slideHeightPx = deck.slideSize?.heightPx ?? this.slideHeightPx;
    this.raioBlocos = deck.aparencia?.raio ?? this.raioBlocos;
    this.espacoBlocos = deck.aparencia?.espaco ?? this.espacoBlocos;
    this.margemSlide = deck.aparencia?.margem ?? this.margemSlide;
    if (deck.config && JSON.stringify(deck.config) !== JSON.stringify(this.#coletarConfiguracoesDoDeck()))
      this.#adotarConfiguracoesDoDeck(deck.config);
    const posicao = this.slides.findIndex((slide) => slide.id === activeId);
    this.active = posicao >= 0 ? posicao : limitarIndice(indice, this.slides.length);
    this.#descartarSelecaoOrfa();
    this.#descartarTrocaERealcesOrfaos();
  }

  /**
   * O assistente de IA escreve direto na apresentação aberta. Uma execução inteira
   * é um único passo de desfazer: só a primeira mudança abre o passo.
   */
  aplicarDoAssistente(deck: Deck, novoPasso: boolean) {
    const activeId = this.slide.id;
    if (novoPasso) this.#registrar();
    else this.actionRevision++;
    // Antes de adotar o documento: é essa adoção que já troca as configurações.
    const antes = this.#coletarConfiguracoesDoDeck();
    this.slides = reutilizarSlidesSemAlteracao(this.slides, deck.slides);
    this.#adotarDocumento(deck, activeId);
    const passo = this.#historico.at(-1);
    // Para o "desfazer" voltar também o relógio, o tema e o resto.
    if (passo && JSON.stringify(antes) !== JSON.stringify(this.#coletarConfiguracoesDoDeck()))
      passo.config ??= clonarJson(antes);
    this.#descartarSelecaoOrfa();
    this.#descartarTrocaERealcesOrfaos();
  }

  /** Desfaz o último gesto estrutural. Devolve `false` quando não havia o que desfazer. */
  desfazer(): boolean {
    return desfazerPasso(
      this,
      this.#historico,
      this.#refazer,
      (snapshot) => this.#fotografarComo(snapshot),
      (snapshot) => this.#restaurar(snapshot),
    );
  }

  /** Refaz o último gesto desfeito, mantendo o mesmo limite da pilha de histórico. */
  refazer(): boolean {
    return refazerPasso(
      this,
      this.#historico,
      this.#refazer,
      (snapshot) => this.#fotografarComo(snapshot),
      (snapshot) => this.#restaurar(snapshot),
      LIMITE_DO_HISTORICO,
    );
  }

  // --- Criar, duplicar e apagar (F0c) ----------------------------------------

  /**
   * Bloco novo no slide ativo, DEPOIS do bloco `depois` (sem `depois`, no fim).
   * Com `direcao`, entra exatamente naquele lado do bloco `depois`.
   * Devolve o id criado: a interface pisca e foca a linha nova com ele.
   */
  addBlock(
    tipo: BlockType,
    depois: BlockId | null = null,
    opcoes: OpcoesDeBloco = {},
    vaga?: number,
    direcao?: DirecaoInsercao,
  ): BlockId {
    this.#registrar();
    const base = abrirEspacoSobreDinamico(this.slide, tipo);
    const { slide, id } = criarBloco(base, tipo, depois, opcoes, idioma.atual, vaga, direcao);
    this.replaceSlides([slide]);
    const tipoName = t(`structure.type.${CHAVE_I18N_DO_TIPO[tipo]}`);
    this.announcement =
      idioma.atual === 'pt-BR' ? `Bloco "${NOME_DO_TIPO[tipo]}" criado.` : t('editor.blockCreated', { name: tipoName });
    return id;
  }

  /**
   * Bloco novo cujo conteúdo já nasce pronto (código solto, tabela de CSV,
   * figura arrastada). Um gesto só: criar e preencher não pedem dois Ctrl+Z.
   */
  addBlockWithData(
    tipo: BlockType,
    dados: Record<string, unknown>,
    depois: BlockId | null = null,
    vaga?: number,
  ): BlockId | null {
    this.#registrar();
    const base = abrirEspacoSobreDinamico(this.slide, tipo);
    const { slide, id } = criarBloco(base, tipo, depois, {}, idioma.atual, vaga);
    const bloco = slide.blocks.find((item) => item.id === id);
    if (!bloco) return null;
    aplicarDadosIniciais(bloco, dados);
    this.replaceSlides([slide]);
    const tipoName = t(`structure.type.${CHAVE_I18N_DO_TIPO[tipo]}`);
    this.announcement =
      idioma.atual === 'pt-BR' ? `Bloco "${NOME_DO_TIPO[tipo]}" criado.` : t('editor.blockCreated', { name: tipoName });
    return id;
  }

  /** Cópia do bloco logo depois dele, com id livre. `null` quando o bloco não existe. */
  duplicateBlock(id: BlockId, posLivre?: PosicaoLivre): BlockId | null {
    const feito = duplicarBloco(this.slide, id);
    if (!feito) return null;
    if (posLivre) {
      // No Alt+arraste só a cópia é livre. A grade e as vagas permanecem intactas.
      posicionarCopiaLivre(feito.slide, this.slide, feito.id, posLivre);
    }
    this.#registrar();
    this.replaceSlides([feito.slide]);
    this.announcement = idioma.atual === 'pt-BR' ? 'Bloco duplicado.' : t('editor.blockDuplicated');
    return feito.id;
  }

  /** Tira o bloco do slide. Apagar o ÚLTIMO é permitido — quem avisa é o painel. */
  removeBlock(id: BlockId): boolean {
    this.#registrar();
    const { slide, ficouSemBlocos } = apagarBloco(this.slide, id);
    this.replaceSlides([slide]);
    if (this.selectedBlock?.slideId === slide.id && this.selectedBlock.blockId === id) this.selectedBlock = null;
    this.announcement =
      idioma.atual === 'pt-BR'
        ? ficouSemBlocos
          ? 'Bloco apagado. O slide ficou sem blocos.'
          : 'Bloco apagado.'
        : ficouSemBlocos
          ? t('editor.blockDeletedEmpty')
          : t('editor.blockDeleted');
    return ficouSemBlocos;
  }

  /** Cria um bloco em qualquer slide (usado pelo modo Material do aluno ao inserir um bloco sincronizado). */
  addBlockToSlide(slideId: number, tipo: BlockType): BlockId | null {
    const alvo = this.slides.find((item) => item.id === slideId);
    if (!alvo) return null;
    this.#registrar();
    const { slide, id } = criarBloco(abrirEspacoSobreDinamico(alvo, tipo), tipo, null, {}, idioma.atual);
    this.replaceSlides([slide]);
    this.announcement =
      idioma.atual === 'pt-BR'
        ? `Bloco "${NOME_DO_TIPO[tipo]}" adicionado ao slide.`
        : t('editor.blockCreated', { name: t(`structure.type.${CHAVE_I18N_DO_TIPO[tipo]}`) });
    return id;
  }

  mergeEquations(id: BlockId, otherId: BlockId): boolean {
    const slide = unirEquacoes(this.slide, id, otherId);
    if (!slide) return false;
    const resultado = this.aplicarOperacoes([{ op: 'replace-slide', s: idDeSlide(slide.id), slide }]);
    if (!resultado.ok) {
      this.announcement = resultado.erro;
      return false;
    }
    this.selectedBlock = { slideId: slide.id, blockId: id };
    this.announcement =
      idioma.atual === 'pt-BR'
        ? 'Equações unidas. Desfazer restaura os dois blocos.'
        : 'Equations merged. Undo restores both blocks.';
    return true;
  }

  /**
   * Unifica semanticamente os blocos selecionados de um slide (em ordem de leitura)
   * em um único bloco resultante, removendo os demais do slide e da grade em 1 passo de histórico.
   */
  unificarBlocosNoSlide(slideId: number, blockIds: BlockId[]): BlockId | null {
    const slide = this.slides.find((item) => item.id === slideId);
    if (!slide) return null;

    const selecionados = new Set(blockIds);
    if (selecionados.size < 2) return null;

    const porId = new Map(slide.blocks.map((bloco) => [bloco.id, bloco]));
    const ordenados: Block[] = [];
    // eslint-disable-next-line svelte/prefer-svelte-reactivity -- coleção local, descartada ao fim da função
    const vistos = new Set<BlockId>();

    for (const id of readingOrder(slide)) {
      if (!selecionados.has(id) || vistos.has(id)) continue;
      const bloco = porId.get(id);
      if (bloco) {
        ordenados.push(clonarJson(bloco));
        vistos.add(id);
      }
    }
    for (const bloco of slide.blocks) {
      if (selecionados.has(bloco.id) && !vistos.has(bloco.id)) {
        ordenados.push(clonarJson(bloco));
        vistos.add(bloco.id);
      }
    }
    if (ordenados.length < 2) return null;

    const unificado = unificarBlocos(ordenados);
    if (!unificado) return null;

    const destinoId = unificado.id;
    const idsRemovidos = ordenados.map((bloco) => bloco.id).filter((id) => id !== destinoId);
    const removidosSet = new Set(idsRemovidos);

    let novaGrade = clonarJson(slide.grid);
    if (!retangulos(novaGrade).has(destinoId)) {
      const primeiroNaGrade = ordenados.find((bloco) => retangulos(novaGrade).has(bloco.id));
      if (primeiroNaGrade) {
        novaGrade = {
          ...novaGrade,
          areas: novaGrade.areas.map((linha) =>
            linha.map((celula) => (celula === primeiroNaGrade.id ? destinoId : celula)),
          ),
        };
      }
    }
    for (const id of idsRemovidos) {
      novaGrade = remover(novaGrade, id);
    }
    novaGrade = simplificarGrade(novaGrade);

    const novosBlocos = clonarJson(slide.blocks)
      .filter((bloco) => !removidosSet.has(bloco.id))
      .map((bloco) => (bloco.id === destinoId ? unificado : bloco));

    this.#registrar();
    this.replaceSlides([{ ...clonarJson(slide), blocks: novosBlocos, grid: novaGrade }]);
    this.selectedBlock = { slideId, blockId: destinoId };
    this.clearSwapSource();
    this.announcement =
      idioma.atual === 'pt-BR'
        ? 'Blocos unificados. Desfazer restaura os blocos originais.'
        : 'Blocks merged. Undo restores the original blocks.';
    return destinoId;
  }

  /**
   * Divide um bloco ao longo do eixo escolhido (`vertical` → direita, `horizontal` → abaixo).
   * Se o bloco já tiver posição livre (`pos`), divide apenas a geometria livre sem tocar na `Grade`;
   * caso contrário, divide na grade. Para blocos textuais (`texto`, `lista`, `citacao`, `caixa`,
   * `codigo`), particiona o conteúdo com `dividirTextoInteligente`. Grava 1 passo de histórico.
   */
  dividirBlocoNaGrade(
    slideId: number,
    blockId: BlockId,
    eixo: 'vertical' | 'horizontal',
    proporcao?: number,
  ): BlockId | null {
    const slide = this.slides.find((item) => item.id === slideId);
    const blocoOrigem = slide?.blocks.find((item) => item.id === blockId);
    if (!slide || !blocoOrigem) return null;

    const dividirConteudo = (original: Block, novoBloco: Block) => {
      if (original.type === 'texto' && novoBloco.type === 'texto') {
        const { primeiro, segundo } = dividirTextoInteligente(original.data.texto);
        original.data = { ...original.data, texto: primeiro };
        novoBloco.data = { ...original.data, texto: segundo };
      } else if (original.type === 'lista' && novoBloco.type === 'lista') {
        const { primeiro, segundo } = dividirTextoInteligente(original.data.itens.join('\n'));
        const itensPrimeiro =
          original.data.itens.length <= 1 ? [...original.data.itens] : primeiro ? primeiro.split('\n') : [];
        const itensSegundo = original.data.itens.length <= 1 ? [] : segundo ? segundo.split('\n') : [];

        const estOriginal = original.data.estrutura;
        const corteEst = estOriginal ? Math.ceil(estOriginal.length / 2) : 0;
        const estPrimeiro =
          estOriginal && estOriginal.length > 0
            ? estOriginal.length <= 1
              ? clonarJson(estOriginal)
              : clonarJson(estOriginal.slice(0, corteEst))
            : undefined;
        const estSegundo = estOriginal && estOriginal.length > 1 ? clonarJson(estOriginal.slice(corteEst)) : undefined;

        const dadosOrig = { ...clonarJson(original.data), itens: itensPrimeiro };
        if (estPrimeiro?.length) dadosOrig.estrutura = estPrimeiro;
        else delete dadosOrig.estrutura;

        const dadosNovo = { ...clonarJson(original.data), titulo: '', itens: itensSegundo };
        if (estSegundo?.length) dadosNovo.estrutura = estSegundo;
        else delete dadosNovo.estrutura;

        original.data = dadosOrig;
        novoBloco.data = dadosNovo;
      } else if (original.type === 'citacao' && novoBloco.type === 'citacao') {
        const { primeiro, segundo } = dividirTextoInteligente(original.data.texto);
        original.data = { ...original.data, texto: primeiro };
        novoBloco.data = { ...original.data, texto: segundo, fonte: '' };
      } else if (original.type === 'caixa' && novoBloco.type === 'caixa') {
        const { primeiro, segundo } = dividirTextoInteligente(original.data.texto);
        const dadosOrig = { ...clonarJson(original.data), texto: primeiro };
        const dadosNovo = { ...clonarJson(original.data), titulo: '', texto: segundo };
        if (original.data.conteudo && original.data.conteudo.length >= 2) {
          const corte = Math.ceil(original.data.conteudo.length / 2);
          dadosOrig.conteudo = clonarJson(original.data.conteudo.slice(0, corte));
          dadosNovo.conteudo = clonarJson(original.data.conteudo.slice(corte));
        } else {
          delete dadosNovo.conteudo;
        }
        original.data = dadosOrig;
        novoBloco.data = dadosNovo;
      } else if (original.type === 'codigo' && novoBloco.type === 'codigo') {
        const { primeiro, segundo } = dividirTextoInteligente(original.data.codigo);
        const linhasPrimeiro = primeiro.split('\n').length;
        const destaquesOrig = original.data.linhasDestacadas?.filter((l) => l >= 1 && l <= linhasPrimeiro);
        const destaquesNovo = segundo
          ? original.data.linhasDestacadas?.filter((l) => l > linhasPrimeiro).map((l) => l - linhasPrimeiro)
          : undefined;

        const dadosOrig = { ...clonarJson(original.data), codigo: primeiro };
        if (destaquesOrig?.length) dadosOrig.linhasDestacadas = destaquesOrig;
        else delete dadosOrig.linhasDestacadas;

        const dadosNovo = { ...clonarJson(original.data), codigo: segundo };
        delete dadosNovo.titulo;
        if (destaquesNovo?.length) dadosNovo.linhasDestacadas = destaquesNovo;
        else delete dadosNovo.linhasDestacadas;

        original.data = dadosOrig;
        novoBloco.data = dadosNovo;
      }
    };

    if (blocoOrigem.pos) {
      const dividida = dividirPosicao(blocoOrigem.pos, eixo, proporcao);
      if (!dividida) return null;

      const slideClone = clonarJson(slide);
      const original = slideClone.blocks.find((item) => item.id === blockId);
      if (!original) return null;

      const novoId = idLivre(
        slideClone.blocks.map((item) => item.id),
        blocoOrigem.type,
      );
      const novoBloco = blocoNovo(blocoOrigem.type, novoId, {}, idioma.atual);
      original.pos = dividida.primeira;
      novoBloco.pos = dividida.segunda;
      dividirConteudo(original, novoBloco);
      slideClone.blocks.push(novoBloco);

      this.#registrar();
      this.replaceSlides([slideClone]);
      this.selectedBlock = { slideId, blockId: novoId };
      this.clearSwapSource();
      this.announcement = idioma.atual === 'pt-BR' ? 'Bloco dividido.' : 'Block split.';
      return novoId;
    }

    const direcao: DirecaoInsercao = eixo === 'vertical' ? 'direita' : 'abaixo';
    const slideClone = clonarJson(slide);
    const { slide: comNovo, id: novoId } = criarBloco(
      slideClone,
      blocoOrigem.type,
      blockId,
      {},
      idioma.atual,
      undefined,
      direcao,
    );

    const caixaOrigem = retangulos(slideClone.grid).get(blockId);
    if (caixaOrigem) {
      const p = Math.min(
        Math.max(typeof proporcao === 'number' && Number.isFinite(proporcao) ? proporcao : 0.5, 0.22),
        0.78,
      );
      const vertical = direcao === 'abaixo';
      const faixas = vertical ? slideClone.grid.linhas : slideClone.grid.colunas;
      const faixaDoAlvo = vertical ? caixaOrigem.l1 - 1 : caixaOrigem.c1 - 1;
      const pesoDaFaixa = faixas[faixaDoAlvo] ?? 1;
      comNovo.grid = inserirEmDirecao(
        slideClone.grid,
        novoId,
        blockId,
        direcao,
        pesoDaFaixa * (1 - p),
        pesoDaFaixa * p,
      );
    }

    const original = comNovo.blocks.find((item) => item.id === blockId);
    const novoBloco = comNovo.blocks.find((item) => item.id === novoId);
    if (!original || !novoBloco) return null;

    dividirConteudo(original, novoBloco);

    this.#registrar();
    this.replaceSlides([comNovo]);
    this.selectedBlock = { slideId, blockId: novoId };
    this.clearSwapSource();
    this.announcement = idioma.atual === 'pt-BR' ? 'Bloco dividido na grade.' : 'Block split in grid.';
    return novoId;
  }

  /**
   * Cria um bloco livre no slide ativo com a posição `[x, y, w, h]` informada,
   * sem tocar em `slide.grid`. Blocos `texto` nascem vazios para digitação imediata.
   */
  criarBlocoLivre(
    type: BlockType,
    pos: PosicaoLivre,
    dados?: Record<string, unknown>,
    opcoes: OpcoesDeBloco = {},
  ): BlockId | null {
    if (!this.slide) return null;
    const id = idLivre(
      this.slide.blocks.map((bloco) => bloco.id),
      type,
    );
    const bloco = blocoNovo(type, id, opcoes, idioma.atual);
    if (bloco.type === 'texto') {
      bloco.data = { texto: '' };
    } else if (bloco.type === 'dinamico') {
      bloco.data.tela = { ...bloco.data.tela, modo: 'grade' };
    } else if (bloco.type === 'vazado') {
      bloco.data.tela = { ...bloco.data.tela, modo: 'grade' };
    }
    if (dados) Object.assign(bloco.data, dados);
    bloco.pos = [pos[0], pos[1], pos[2], pos[3]];

    this.#registrar();
    const base = abrirEspacoSobreDinamico(this.slide, type);
    if (base !== this.slide) this.replaceSlides([base]);
    this.slide.blocks.push(bloco);
    this.selectedBlock = { slideId: this.slide.id, blockId: id };
    this.clearSwapSource();
    const tipoName = t(`structure.type.${CHAVE_I18N_DO_TIPO[type]}`);
    this.announcement =
      idioma.atual === 'pt-BR' ? `Bloco "${NOME_DO_TIPO[type]}" criado.` : t('editor.blockCreated', { name: tipoName });
    return id;
  }

  acaoGrafo(id: BlockId, acao: AcaoGrafo, origem: string, destino: string) {
    const slide = aplicarAcaoGrafo(this.slide, id, acao, origem, destino, idioma.atual === 'en-US');
    if (!slide) return false;
    this.#registrar();
    this.replaceSlides([slide]);
    return true;
  }

  /**
   * Converte um bloco existente para `novoTipo`, preservando `id`, `pos`, `pinned`,
   * `aparencia` e migrando o texto principal quando aplicável.
   */
  converterTipoBloco(slideId: number, blockId: BlockId, novoTipo: BlockType, opcoes?: OpcoesDeBloco): void {
    const slide = this.slides.find((item) => item.id === slideId);
    if (!slide) return;
    const indice = slide.blocks.findIndex((item) => item.id === blockId);
    if (indice < 0) return;
    const bloco = slide.blocks[indice]!;
    if (bloco.type === novoTipo && !opcoes) return;

    let textoPrincipal: string;
    switch (bloco.type) {
      case 'titulo':
        textoPrincipal = bloco.data.titulo;
        break;
      case 'texto':
        textoPrincipal = bloco.data.texto;
        break;
      case 'lista':
        textoPrincipal = bloco.data.itens.join('\n');
        break;
      case 'citacao':
        textoPrincipal = bloco.data.texto;
        break;
      case 'caixa':
        textoPrincipal = bloco.data.texto;
        break;
      case 'codigo':
        textoPrincipal = bloco.data.codigo;
        break;
      case 'equacao':
        textoPrincipal = bloco.data.latex ?? '';
        break;
      default:
        textoPrincipal = '';
        break;
    }

    const novo = blocoNovo(novoTipo, bloco.id, opcoes ?? {}, idioma.atual);
    if (textoPrincipal.trim().length > 0) {
      switch (novo.type) {
        case 'titulo':
          novo.data.titulo = textoPrincipal.replace(/^#{1,6}\s+/, '');
          break;
        case 'texto':
          novo.data.texto = textoPrincipal;
          break;
        case 'lista': {
          const itens = textoPrincipal
            .split(/\r?\n/)
            .map((linha) => linha.trim())
            .filter(Boolean);
          if (itens.length > 0) novo.data.itens = itens;
          break;
        }
        case 'citacao':
          novo.data.texto = textoPrincipal.replace(/^>\s+/gm, '');
          break;
        case 'caixa':
          novo.data.texto = textoPrincipal.replace(/^!\s+/, '');
          break;
        case 'codigo':
          novo.data.codigo = textoPrincipal;
          break;
        case 'equacao':
          novo.data.latex = textoPrincipal;
          break;
        case 'dinamico':
          novo.data.titulo = Array.from(textoPrincipal).slice(0, 500).join('');
          break;
        case 'vazado': {
          const linhas = textoPrincipal
            .split(/\r?\n/)
            .slice(0, 3)
            .map((linha) => Array.from(linha).slice(0, 80).join(''));
          const textoLimpo = linhas.join('\n').trim();
          if (textoLimpo) novo.data.texto = textoLimpo;
          break;
        }
        case 'figura':
          novo.data.legenda = textoPrincipal;
          break;
        default:
          break;
      }
    }

    if (bloco.pos) {
      novo.pos = [bloco.pos[0], bloco.pos[1], bloco.pos[2], bloco.pos[3]];
      if (novo.type === 'dinamico') {
        novo.data.tela = { ...novo.data.tela, modo: 'grade' };
      } else if (novo.type === 'vazado') {
        novo.data.tela = { ...novo.data.tela, modo: 'grade' };
      }
    }
    if (bloco.pinned) novo.pinned = true;
    if (bloco.grupo !== undefined) novo.grupo = bloco.grupo;
    if (bloco.abreEspaco) novo.abreEspaco = true;
    if (bloco.aparencia) novo.aparencia = clonarJson(bloco.aparencia);

    this.#registrar();
    slide.blocks[indice] = novo;
    const tipoName = t(`structure.type.${CHAVE_I18N_DO_TIPO[novoTipo]}`);
    this.announcement =
      idioma.atual === 'pt-BR'
        ? `Bloco convertido para "${NOME_DO_TIPO[novoTipo]}".`
        : `Block converted to "${tipoName}".`;
  }

  /**
   * Atualiza em lote as posições livres (`pos`) dos blocos presentes no `mapa`.
   * Com `gravarHistorico = true`, abre um passo de desfazer antes da alteração.
   */
  atualizarPosicoesLivres(
    slideId: number,
    mapa: Record<BlockId, [number, number, number, number]>,
    gravarHistorico = false,
  ): void {
    const slide = this.slides.find((item) => item.id === slideId);
    if (!slide) return;
    const temAfetado = slide.blocks.some((bloco) => Object.prototype.hasOwnProperty.call(mapa, bloco.id));
    if (!temAfetado) return;
    if (gravarHistorico) this.#registrar();
    for (const bloco of slide.blocks) {
      const novaPos = mapa[bloco.id];
      if (novaPos) {
        bloco.pos = [novaPos[0], novaPos[1], novaPos[2], novaPos[3]];
      }
    }
  }

  /** Fixa ou desfixa um bloco na camada livre (ignorado pelo `Alt+L`), gravando histórico. */
  alternarPinBloco(slideId: number, blockId: BlockId): void {
    const slide = this.slides.find((item) => item.id === slideId);
    const bloco = slide?.blocks.find((item) => item.id === blockId);
    if (!bloco) return;
    this.#registrar();
    if (bloco.pinned) {
      delete bloco.pinned;
    } else {
      bloco.pinned = true;
    }
    this.announcement =
      idioma.atual === 'pt-BR'
        ? bloco.pinned
          ? 'Bloco fixado.'
          : 'Bloco desfixado.'
        : bloco.pinned
          ? 'Block pinned.'
          : 'Block unpinned.';
  }

  /** O bloco passa a aparecer no mesmo clique que `alvoId`; `null` o deixa sozinho. */
  juntarNaRevelacao(slideId: number, blockId: BlockId, alvoId: BlockId | null): void {
    const slide = this.slides.find((item) => item.id === slideId);
    const bloco = slide?.blocks.find((item) => item.id === blockId);
    const alvo = alvoId === null ? undefined : slide?.blocks.find((item) => item.id === alvoId);
    if (!slide || !bloco || bloco === alvo || (alvoId !== null && !alvo)) return;
    if (alvo ? alvo.grupo !== undefined && alvo.grupo === bloco.grupo : bloco.grupo === undefined) return;
    this.#registrar();
    if (alvo) {
      if (alvo.grupo === undefined) {
        const usados = new Set(slide.blocks.map((item) => item.grupo));
        let livre = 1;
        while (usados.has(livre)) livre++;
        alvo.grupo = livre;
      }
      bloco.grupo = alvo.grupo;
    } else delete bloco.grupo;
    // Grupo de um bloco só não quer dizer nada.
    for (const item of slide.blocks)
      if (item.grupo !== undefined && slide.blocks.filter((b) => b.grupo === item.grupo).length < 2) delete item.grupo;
  }

  /** Liga ou desliga o bloco em "abre espaço ao aparecer". */
  definirAbreEspaco(slideId: number, blockId: BlockId, abre: boolean): void {
    const bloco = this.slides.find((item) => item.id === slideId)?.blocks.find((item) => item.id === blockId);
    if (!bloco || Boolean(bloco.abreEspaco) === abre) return;
    this.#registrar();
    if (abre) bloco.abreEspaco = true;
    else delete bloco.abreEspaco;
  }

  /** Remove múltiplos blocos do slide e da grade em um único passo de histórico. */
  removerBlocos(slideId: number, blockIds: BlockId[]): void {
    const slide = this.slides.find((item) => item.id === slideId);
    if (!slide) return;
    const idsExistentes = blockIds.filter(
      (id, idx) => blockIds.indexOf(id) === idx && slide.blocks.some((bloco) => bloco.id === id),
    );
    if (idsExistentes.length === 0) return;

    this.#registrar();
    let atualizado = clonarJson(slide);
    let ficouSemBlocos = false;
    for (const id of idsExistentes) {
      const resultado = apagarBloco(atualizado, id);
      atualizado = resultado.slide;
      ficouSemBlocos = resultado.ficouSemBlocos;
    }
    this.replaceSlides([atualizado]);
    if (this.selectedBlock?.slideId === slideId && idsExistentes.includes(this.selectedBlock.blockId)) {
      this.selectedBlock = null;
    }
    this.clearSwapSource();
    this.announcement =
      idioma.atual === 'pt-BR'
        ? ficouSemBlocos
          ? 'Blocos apagados. O slide ficou sem blocos.'
          : idsExistentes.length === 1
            ? 'Bloco apagado.'
            : `${idsExistentes.length} blocos apagados.`
        : ficouSemBlocos
          ? t('editor.blockDeletedEmpty')
          : idsExistentes.length === 1
            ? t('editor.blockDeleted')
            : `${idsExistentes.length} blocks deleted.`;
  }

  /** Captura uma cópia profunda do slide para preview ao vivo (ex.: Dock Alt+L) ou restauração. */
  capturarSnapshotSlide(slideId: number): Slide | null {
    const slide = this.slides.find((item) => item.id === slideId);
    if (!slide) return null;
    return clonarJson(slide);
  }

  /**
   * Restaura o slide a partir de um snapshot previamente capturado.
   * Com `gravarHistorico = false` (padrão), não cria passo de desfazer — ideal para
   * preview ao vivo durante hover/navegação e cancelamento instantâneo com Esc.
   */
  restaurarSnapshotSlide(slideId: number, snapshot: Slide, gravarHistorico = false): void {
    const indice = this.slides.findIndex((item) => item.id === slideId);
    if (indice < 0) return;
    if (gravarHistorico) this.#registrar();
    const copia = clonarJson(snapshot);
    copia.id = slideId;
    this.slides[indice] = copia;
    this.#descartarSelecaoOrfa();
    this.#descartarTrocaERealcesOrfaos();
  }

  /** Cópia do slide `indice` logo depois dele. Devolve o índice novo, ou `null`. */
  duplicateSlide(indice = this.active): number | null {
    const feito = duplicarSlide(this.slides, indice);
    if (!feito) return null;
    this.#registrar();
    this.slides = feito.slides;
    this.active = feito.indice;
    this.announcement =
      idioma.atual === 'pt-BR'
        ? `Slide duplicado na posição ${feito.indice + 1}.`
        : t('editor.slideDuplicated', { index: feito.indice + 1 });
    return feito.indice;
  }

  /** Apaga o slide `indice`. O deck precisa de ao menos um: com um só, não apaga. */
  removeSlide(indice = this.active): boolean {
    const feito = apagarSlide(this.slides, indice);
    if (!feito) {
      this.announcement = idioma.atual === 'pt-BR' ? 'O deck precisa de ao menos um slide.' : t('editor.lastSlide');
      return false;
    }
    this.#registrar();
    this.slides = feito.slides;
    this.active = feito.indice;
    this.#descartarSelecaoOrfa();
    this.announcement = idioma.atual === 'pt-BR' ? 'Slide apagado.' : t('editor.slideDeleted');
    return true;
  }

  /** Insere um slide de fato vazio no índice zero-based e o torna ativo. Retorna o ID estável. */
  insertBlankSlide(index: number): number | null {
    if (!Number.isInteger(index) || index < 0 || index > this.slides.length) return null;
    const id = proximoIdLivreDeSlide(this.slides);
    if (id === null) return null;
    const base = this.slides[index] ?? this.slides[index - 1] ?? this.slide;
    const slide = montarSlideEmBranco(id, base);
    this.#registrar();
    this.clearSwapSource();
    this.slides.splice(index, 0, slide);
    this.slides = renumerar(this.slides);
    this.active = index;
    this.selectedBlock = null;
    this.announcement =
      idioma.atual === 'pt-BR'
        ? `Slide em branco inserido na posição ${index + 1}.`
        : t('editor.blankSlideInserted', { index: index + 1 });
    return id;
  }

  /** Duplica slides na ordem atual, inserindo cada cópia logo após a origem. Uma chamada é um gesto. */
  duplicateSlides(ids: number[]): number[] {
    const duplicado = duplicarSlidesSelecionados(this.slides, ids);
    if (!duplicado) return [];
    const { slides, novosIds } = duplicado;
    this.#registrar();
    this.slides = slides;
    this.active = this.slides.findIndex((slide) => slide.id === novosIds[0]);
    this.selectedBlock = null;
    this.announcement =
      idioma.atual === 'pt-BR'
        ? novosIds.length === 1
          ? 'Slide duplicado.'
          : `${novosIds.length} slides duplicados.`
        : novosIds.length === 1
          ? t('editor.slideDuplicatedOne')
          : t('editor.slidesDuplicated', { count: novosIds.length });
    return novosIds;
  }

  /** Remove a seleção como um gesto; se todos forem excluídos, deixa um slide em branco. */
  removeSlides(ids: number[]): boolean {
    const wanted = new Set(ids);
    const removing = this.slides.filter((slide) => wanted.has(slide.id));
    if (!removing.length) return false;
    const activeId = this.slide.id;
    const oldIndex = this.active;
    const base = this.slide;
    const removingIds = new Set(removing.map((slide) => slide.id));
    for (const listener of [...this.#antesDeRemover]) {
      try {
        listener(removingIds);
      } catch {
        /* um ouvinte com defeito não pode impedir a remoção */
      }
    }
    this.#registrar();
    if (removing.length >= this.slides.length) {
      const slideEmBranco: Slide = {
        id: 1,
        layout: 'stack',
        square: base.square,
        category: '',
        number: padNumber(1),
        footer: '',
        blocks: [],
        grid: { colunas: [1], linhas: [1], areas: [[VAZIO]] },
      };
      this.slides = [slideEmBranco];
      this.active = 0;
      this.#descartarSelecaoOrfa();
      this.announcement =
        idioma.atual === 'pt-BR'
          ? 'Todos os slides foram excluídos. Um slide em branco foi mantido.'
          : 'All slides deleted. One blank slide was kept.';
      return true;
    }
    this.slides = slidesSemOsSelecionados(this.slides, wanted);
    const activeIndex = this.slides.findIndex((slide) => slide.id === activeId);
    this.active = activeIndex >= 0 ? activeIndex : Math.min(oldIndex, this.slides.length - 1);
    this.#descartarSelecaoOrfa();
    this.announcement =
      idioma.atual === 'pt-BR'
        ? removing.length === 1
          ? 'Slide excluído.'
          : `${removing.length} slides excluídos.`
        : removing.length === 1
          ? t('editor.slideDeleted')
          : t('editor.slidesDeleted', { count: removing.length });
    return true;
  }

  /** Move a seleção uma posição, mantendo sua ordem e atualizando a seção ao cruzar uma fronteira. */
  moveSlidesBy(ids: number[], offset: -1 | 1): boolean {
    if (!this.slides.some((slide) => ids.includes(slide.id))) return false;
    const next = moverSelecaoUmaPosicao(this.slides, ids, offset);
    if (!next) return false;
    const activeId = this.slide.id;
    this.#registrar();
    this.slides = next;
    this.active = this.slides.findIndex((slide) => slide.id === activeId);
    this.announcement =
      idioma.atual === 'pt-BR' ? 'Ordem dos slides e seções atualizada.' : t('editor.slidesReordered');
    return true;
  }

  /** Reagrupa os slides escolhidos no fim da seção de destino, preservando a ordem interna. */
  moveSlidesToSection(ids: number[], section: string): boolean {
    const next = moverSelecaoParaSecao(this.slides, ids, section);
    if (!next) return false;
    const activeId = this.slide.id;
    this.#registrar();
    this.slides = next;
    this.active = this.slides.findIndex((slide) => slide.id === activeId);
    this.announcement =
      idioma.atual === 'pt-BR'
        ? `Slides movidos para a seção “${section}”.`
        : t('editor.slidesMovedToSection', { section });
    return true;
  }

  setSlidesHidden(ids: number[], hidden: boolean): void {
    const wanted = new Set(ids);
    const affected = this.slides.filter((slide) => wanted.has(slide.id) && slide.hidden !== hidden);
    if (!affected.length) return;
    this.#registrar();
    affected.forEach((slide) => {
      slide.hidden = hidden;
    });
    this.announcement =
      idioma.atual === 'pt-BR'
        ? hidden
          ? 'Slides ocultos na apresentação.'
          : 'Slides exibidos na apresentação.'
        : t(hidden ? 'editor.slidesHidden' : 'editor.slidesShown');
  }

  setSlidesMarked(ids: number[], marked: boolean): void {
    const wanted = new Set(ids);
    const affected = this.slides.filter((slide) => wanted.has(slide.id) && slide.marked !== marked);
    if (!affected.length) return;
    this.#registrar();
    affected.forEach((slide) => {
      slide.marked = marked;
    });
    this.announcement =
      idioma.atual === 'pt-BR'
        ? marked
          ? 'Slides marcados.'
          : 'Marcações removidas.'
        : t(marked ? 'editor.slidesMarked' : 'editor.marksRemoved');
  }

  setSlidesSubslide(ids: number[], subslide: boolean): void {
    const wanted = new Set(ids);
    const affected = this.slides.filter(
      (slide, idx) => wanted.has(slide.id) && idx > 0 && Boolean(slide.subslide) !== subslide,
    );
    if (!affected.length) return;
    this.#registrar();
    affected.forEach((slide) => {
      if (subslide) slide.subslide = true;
      else delete slide.subslide;
    });
    this.announcement =
      idioma.atual === 'pt-BR'
        ? subslide
          ? 'Convertido em sub-slide vertical.'
          : 'Promovido a slide principal.'
        : subslide
          ? 'Converted to vertical sub-slide.'
          : 'Promoted to main slide.';
  }

  setSlideNotes(slideId: number, notes: string, digitando = false): void {
    const slide = this.slides.find((item) => item.id === slideId);
    if (!slide || (slide.notes ?? '') === notes) return;
    if (digitando) this.#registrarDigitacaoMaterial('fala-' + slideId);
    else this.#registrar();
    slide.notes = notes === '' ? undefined : notes;
    this.announcement = idioma.atual === 'pt-BR' ? 'Anotações atualizadas no editor.' : t('editor.notesUpdated');
  }

  adicionarComentarioMaterial(
    slideId: number,
    opcoes: {
      blockId?: BlockId;
      cat?: CategoriaComentarioMaterial;
      texto?: string;
      depoisDeId?: string | null;
    } = {},
  ): string | null {
    const slide = this.slides.find((item) => item.id === slideId);
    if (!slide) return null;
    this.#registrar();
    const id = `mat-${slideId}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
    const novo = {
      id,
      ...(opcoes.blockId ? { blockId: opcoes.blockId } : {}),
      cat: opcoes.cat ?? 'explicacao',
      texto: opcoes.texto ?? '',
    };
    const lista = [...(slide.material ?? [])];
    if (opcoes.depoisDeId) {
      const idx = lista.findIndex((item) => item.id === opcoes.depoisDeId);
      if (idx >= 0) lista.splice(idx + 1, 0, novo);
      else lista.push(novo);
    } else {
      lista.push(novo);
    }
    slide.material = lista;
    return id;
  }

  /** A prosa do slide tem uma só fonte. Notas de blocos continuam independentes. */
  escreverMaterial(slideId: number, texto: string, comando = false) {
    const slide = this.slides.find(s => s.id === slideId);
    if (!slide) return;
    const vinculadas = (slide.material ?? []).filter(n => notaDePratica(n) || (n.blockId && slide.blocks.some(b => b.id === n.blockId)));
    const livre = slide.material?.find(n => !vinculadas.includes(n));
    if (comando) this.#registrar();
    else this.#registrarDigitacaoMaterial('prosa-' + slideId);
    if (texto) vinculadas.push({
      id: livre?.id ?? 'mat-' + slideId + '-' + Date.now().toString(36),
      cat: 'explicacao',
      texto,
    });
    slide.material = vinculadas.length ? vinculadas : undefined;
  }

  salvarPratica(slideId: number, questoes: Questao[], avulsas: Questao['enunciado'][]) {
    const slide = this.slides.find(s => s.id === slideId);
    if (!slide) return;
    const notas = reunirPratica(slide.material ?? [], questoes, avulsas);
    this.#registrar();
    slide.material = notas.length ? notas : undefined;
  }

  /** Insere uma sequência de notas livres como um único gesto de desfazer. */
  inserirSequenciaMaterial(
    slideId: number,
    itens: readonly { cat: CategoriaComentarioMaterial; texto: string }[],
    depoisDeId?: string,
    substituir = false,
  ): string[] {
    const slide = this.slides.find((item) => item.id === slideId);
    if (!slide || itens.length === 0) return [];

    const lista = [...(slide.material ?? [])];
    let ancoraIdx = substituir && depoisDeId ? lista.findIndex((item) => item.id === depoisDeId) : -1;
    if (ancoraIdx >= 0 && lista[ancoraIdx]!.blockId !== undefined) ancoraIdx = -1;
    this.#registrar();
    const ids: string[] = [];
    let insercaoIdx: number;
    if (ancoraIdx >= 0) {
      const ancora = lista[ancoraIdx]!;
      lista[ancoraIdx] = { id: ancora.id, cat: itens[0]!.cat, texto: itens[0]!.texto };
      ids.push(ancora.id);
      insercaoIdx = ancoraIdx + 1;
    } else {
      const depoisIdx = depoisDeId ? lista.findIndex((item) => item.id === depoisDeId) : -1;
      insercaoIdx = depoisIdx >= 0 ? depoisIdx + 1 : lista.length;
    }

    const novos = itens.slice(ids.length).map((item) => {
      const id = `mat-${slideId}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
      ids.push(id);
      return { id, cat: item.cat, texto: item.texto };
    });
    lista.splice(insercaoIdx, 0, ...novos);
    slide.material = lista;
    return ids;
  }

  /** Última digitação numa nota do material: letras seguidas na mesma nota são um passo só. */
  #digitacaoMaterial = { id: '', em: 0, revisao: -1 };
  /** O próximo texto do material abre um passo novo de desfazer, mesmo logo depois de digitar. */
  separarDigitacaoMaterial(): void {
    this.#digitacaoMaterial = { id: '', em: 0, revisao: -1 };
  }


  /** Abre um passo de desfazer, ou continua o da digitação em curso (até 1,8 s entre letras). */
  #registrarDigitacaoMaterial(id: string) {
    const ultima = this.#digitacaoMaterial;
    const agora = Date.now();
    // Qualquer outro gesto (inclusive desfazer) muda a revisão e encerra a digitação.
    if (ultima.id !== id || ultima.revisao !== this.actionRevision || agora - ultima.em >= 1800) this.#registrar();
    this.#digitacaoMaterial = { id, em: agora, revisao: this.actionRevision };
  }

  atualizarComentarioMaterial(
    slideId: number,
    comentarioId: string,
    patch: { texto?: string; cat?: CategoriaComentarioMaterial; blockId?: BlockId | null },
    registrarHistorico = false,
  ): void {
    const slide = this.slides.find((item) => item.id === slideId);
    const lista = slide?.material;
    if (!slide || !lista) return;
    const idx = lista.findIndex((item) => item.id === comentarioId);
    if (idx < 0) return;
    const atual = lista[idx]!;
    const proximo = {
      id: atual.id,
      ...(patch.blockId === null
        ? {}
        : patch.blockId !== undefined
          ? { blockId: patch.blockId }
          : atual.blockId !== undefined
            ? { blockId: atual.blockId }
            : {}),
      cat: patch.cat ?? atual.cat,
      texto: patch.texto ?? atual.texto,
    };
    if (atual.texto === proximo.texto && atual.cat === proximo.cat && atual.blockId === proximo.blockId) return;
    if (registrarHistorico) this.#registrar();
    else this.#registrarDigitacaoMaterial(comentarioId);
    const copia = [...lista];
    copia[idx] = proximo;
    slide.material = copia;
  }

  /** Figura recém-inserida cujo campo deve abrir pedindo a legenda. */
  legendaPedida = $state('');
  pedirLegenda(linha: string): void {
    this.legendaPedida = linha;
  }

  /** Troca `@fig:antigo` e `\\ref{fig:antigo}` em todo o material. Segue o passo de desfazer já aberto. */
  renomearFiguraMaterial(antigo: string, novo: string): void {
    for (const slide of this.slides) {
      if (!slide.material?.some((c) => c.texto.includes(`fig:${antigo}`))) continue;
      slide.material = slide.material.map((c) => ({
        ...c,
        texto: c.texto.replace(referencias(), (inteiro, a?: string, b?: string) =>
          (a ?? b) === antigo ? inteiro.replace(`fig:${antigo}`, `fig:${novo}`) : inteiro,
        ),
      }));
    }
  }

  /** Junta `origemId` no fim de `destinoId`, num passo só. Devolve onde os dois textos se encontram. */
  juntarComentariosMaterial(slideId: number, destinoId: string, origemId: string): number | null {
    const slide = this.slides.find((item) => item.id === slideId);
    const destino = slide?.material?.find((item) => item.id === destinoId);
    const origem = slide?.material?.find((item) => item.id === origemId);
    if (!slide?.material || !destino || !origem || destino === origem) return null;
    const emenda = destino.texto.length;
    const texto = destino.texto + origem.texto;
    this.#registrar();
    slide.material = slide.material
      .filter((item) => item.id !== origemId)
      .map((item) => (item.id === destinoId ? { ...item, texto } : item));
    return emenda;
  }

  /** Apagar ou recortar em vários campos conta como um único gesto. */
  apagarSelecaoMaterial(mudancas: { slideId: number; id: string; original: string; restante: string }[]) {
    const porSlide = new Map<number, Map<string, string>>();
    for (const {slideId, id, original, restante} of mudancas) {
      const slide = this.slides.find(s => s.id === slideId);
      if (slide?.material?.find(n => n.id === id)?.texto !== original) return false;
      const notas = porSlide.get(slideId) ?? new Map<string, string>();
      notas.set(id, restante);
      porSlide.set(slideId, notas);
    }
    if (!porSlide.size) return false;
    this.#registrar();
    for (const slide of this.slides) {
      const notas = porSlide.get(slide.id);
      if (!notas || !slide.material) continue;
      const itens = slide.material.flatMap(nota => {
        const texto = notas.get(nota.id);
        if (texto === undefined) return [nota];
        return texto ? [{...nota, texto}] : [];
      });
      slide.material = itens.length ? itens : undefined;
    }
    return true;
  }

  removerComentarioMaterial(slideId: number, comentarioId: string): void {
    const slide = this.slides.find((item) => item.id === slideId);
    if (!slide?.material?.length) return;
    const restante = slide.material.filter((item) => item.id !== comentarioId);
    if (restante.length === slide.material.length) return;
    this.#registrar();
    slide.material = restante.length ? restante : undefined;
  }

  // --- Dividir, derivar e reinserir blocos -----------------------------------

  /**
   * O slide que nasce de outro: herda seção, tema e aparência, mas não as
   * anotações nem os sinais de organização (marcado, oculto).
   */
  /**
   * Parte o slide em dois logo depois de `afterBlockId` (sem ele, na metade da
   * ordem de leitura). A segunda metade vira um slide novo imediatamente depois,
   * com a mesma seção e o mesmo tema, e o slide novo fica ativo. Um gesto só.
   */
  splitSlide(slideId: number, afterBlockId?: BlockId): boolean {
    const indice = this.slides.findIndex((slide) => slide.id === slideId);
    const origem = this.slides[indice];
    if (!origem) return false;
    const ordem = readingOrder(origem);
    if (ordem.length < 2) {
      const blocoUnico = ordem.length === 1 ? origem.blocks.find((b) => b.id === ordem[0]) : undefined;
      const partes = blocoUnico ? dividirBlocoEmPartes(blocoUnico, { modo: 'slides', idioma: idioma.atual }) : null;
      if (!blocoUnico || !partes || partes.length < 2) {
        this.announcement =
          idioma.atual === 'pt-BR'
            ? 'Este slide tem um bloco só e não há divisões internas disponíveis.'
            : 'This slide has a single block with no internal split points.';
        return false;
      }
      const id = proximoIdLivreDeSlide(this.slides);
      if (id === null) return false;
      const [parte1, parte2] = partes;
      const blocosPrimeira = origem.blocks.map((b) => (b.id === blocoUnico.id ? parte1! : b));
      const blocoSegunda = { ...parte2!, id: blocoUnico.id };
      const gradeSegunda = gradeDoLayout('coluna', [blocoSegunda], [blocoSegunda.id]);
      const primeiro: Slide = { ...origem, blocks: blocosPrimeira };
      const segundo = criarSlideDerivado(origem, id, [blocoSegunda], gradeSegunda);
      const resultado = this.aplicarOperacoes([
        { op: 'replace-slide', s: idDeSlide(origem.id), slide: primeiro },
        { op: 'insert-slide', slide: segundo, depois: idDeSlide(origem.id) },
      ]);
      if (!resultado.ok) {
        this.announcement = resultado.erro;
        return false;
      }
      const indiceNovo = this.slides.findIndex((slide) => slide.id === id);
      this.active = indiceNovo >= 0 ? indiceNovo : indice;
      this.selectedBlock = null;
      this.#limparRealces();
      this.announcement =
        idioma.atual === 'pt-BR'
          ? 'Bloco dividido em dois slides. Ctrl+Z desfaz.'
          : 'Block split into two slides. Ctrl+Z undoes it.';
      return true;
    }
    const corte = afterBlockId === undefined ? Math.ceil(ordem.length / 2) - 1 : ordem.indexOf(afterBlockId);
    if (corte < 0 || corte >= ordem.length - 1) {
      this.announcement =
        idioma.atual === 'pt-BR'
          ? 'Escolha um bloco que ainda tenha blocos depois dele.'
          : 'Choose a block that still has blocks after it.';
      return false;
    }
    const id = proximoIdLivreDeSlide(this.slides);
    if (id === null) return false;
    const primeiros = new Set(ordem.slice(0, corte + 1));
    const blocosPrimeira = origem.blocks.filter((bloco) => primeiros.has(bloco.id));
    const blocosSegunda = origem.blocks.filter((bloco) => !primeiros.has(bloco.id));
    const gradePrimeira = blocosSegunda.reduce((grade, bloco) => remover(grade, bloco.id), origem.grid);
    const gradeSegunda = gradeDoLayout(
      origem.layout,
      blocosSegunda,
      blocosSegunda.map((bloco) => bloco.id),
      origem.grid.vagas !== undefined,
    );
    const primeiro: Slide = { ...origem, blocks: blocosPrimeira, grid: gradePrimeira };
    const segundo = criarSlideDerivado(origem, id, blocosSegunda, gradeSegunda);
    const resultado = this.aplicarOperacoes([
      { op: 'replace-slide', s: idDeSlide(origem.id), slide: primeiro },
      { op: 'insert-slide', slide: segundo, depois: idDeSlide(origem.id) },
    ]);
    if (!resultado.ok) {
      this.announcement = resultado.erro;
      return false;
    }
    const indiceNovo = this.slides.findIndex((slide) => slide.id === id);
    this.active = indiceNovo >= 0 ? indiceNovo : indice;
    this.selectedBlock = null;
    this.#limparRealces();
    this.announcement =
      idioma.atual === 'pt-BR' ? 'Slide dividido em dois. Ctrl+Z desfaz.' : 'Slide split in two. Ctrl+Z undoes it.';
    return true;
  }

  /**
   * Quebra um bloco longo (`texto`, `lista`, `equacao` aligned ou `codigo`) em múltiplos
   * blocos no mesmo slide e ativa a revelação progressiva (`autoFragment: true`) para que
   * cada parte apareça com animação. Um único passo de histórico (Ctrl+Z desfaz).
   */
  splitBlockIntoAnimatedBlocks(slideId: number, blockId?: BlockId): boolean {
    const indice = this.slides.findIndex((slide) => slide.id === slideId);
    const origem = this.slides[indice];
    if (!origem) return false;
    const idsExistentes = new Set(origem.blocks.map((b) => b.id));
    const candidato =
      blockId !== undefined
        ? origem.blocks.find((b) => b.id === blockId)
        : origem.blocks.find(
            (b) => b.type !== 'titulo' && dividirBlocoEmPartes(b, { modo: 'animado', idioma: idioma.atual }) !== null,
          );
    const partes = candidato
      ? dividirBlocoEmPartes(candidato, { modo: 'animado', idioma: idioma.atual, idsExistentes })
      : null;
    if (!candidato || !partes || partes.length < 2) {
      this.announcement =
        idioma.atual === 'pt-BR'
          ? 'Nenhum bloco deste slide pode ser quebrado em etapas animadas.'
          : 'No block on this slide can be split into animated steps.';
      return false;
    }
    const novosBlocos = origem.blocks.flatMap((b) => (b.id === candidato.id ? partes : [b]));
    const novaGrade = gradeDoLayout(
      'coluna',
      novosBlocos,
      novosBlocos.map((b) => b.id),
    );
    if (origem.grid.rolagem) novaGrade.rolagem = true;
    const atualizado: Slide = {
      ...origem,
      layout: 'coluna',
      blocks: novosBlocos,
      grid: novaGrade,
      autoFragment: true,
    };
    const resultado = this.aplicarOperacoes([{ op: 'replace-slide', s: idDeSlide(origem.id), slide: atualizado }]);
    if (!resultado.ok) {
      this.announcement = resultado.erro;
      return false;
    }
    this.selectedBlock = null;
    this.#limparRealces();
    this.announcement =
      idioma.atual === 'pt-BR'
        ? `Bloco quebrado em ${partes.length} blocos com revelação animada. Ctrl+Z desfaz.`
        : `Block split into ${partes.length} blocks with animated reveal. Ctrl+Z undoes it.`;
    return true;
  }

  /**
   * Executa o otimizador guloso (ganho/custo) sobre toda a apresentação para eliminar
   * slides amarelos/vermelhos. Um único passo de histórico (Ctrl+Z restaura tudo).
   */
  optimizeDeckEntropy(escalaConteudo?: number): ResultadoOtimizacaoDeck {
    const res = otimizarDeckGuloso(this.slides, {
      idioma: idioma.atual,
      escalaConteudo,
    });
    if (res.passos.length === 0) {
      this.announcement =
        idioma.atual === 'pt-BR' ? 'Todos os slides já estão leves.' : 'All slides are already light.';
      return res;
    }
    this.#registrar();
    this.slides = res.slides;
    this.active = Math.min(this.active, Math.max(0, this.slides.length - 1));
    this.selectedBlock = null;
    this.#limparRealces();
    this.announcement =
      idioma.atual === 'pt-BR'
        ? `Deck aliviado: ${res.resumo.alertasAntes} → ${res.resumo.alertasDepois} alertas (${res.passos.length} ações). Ctrl+Z desfaz.`
        : `Deck lightened: ${res.resumo.alertasAntes} → ${res.resumo.alertasDepois} alerts (${res.passos.length} actions). Ctrl+Z undoes it.`;
    return res;
  }

  /**
   * Tira o bloco do slide e o leva para um slide novo logo depois, preservando o
   * conteúdo. É o "enviar para novo slide" dos blocos fora da grade.
   */
  moveBlockToNewSlide(slideId: number, blockId: BlockId): boolean {
    const indice = this.slides.findIndex((slide) => slide.id === slideId);
    const origem = this.slides[indice];
    const bloco = origem?.blocks.find((item) => item.id === blockId);
    if (!origem || !bloco) return false;
    const id = proximoIdLivreDeSlide(this.slides);
    if (id === null) return false;
    const movido = JSON.parse(JSON.stringify(bloco)) as Slide['blocks'][number];
    const semBloco = apagarBloco(origem, blockId).slide;
    const novo = criarSlideDerivado(origem, id, [movido], gradeDoLayout('coluna', [movido], [movido.id]));
    const resultado = this.aplicarOperacoes([
      { op: 'replace-slide', s: idDeSlide(origem.id), slide: semBloco },
      { op: 'insert-slide', slide: novo, depois: idDeSlide(origem.id) },
    ]);
    if (!resultado.ok) {
      this.announcement = resultado.erro;
      return false;
    }
    this.active = this.slides.findIndex((slide) => slide.id === id);
    this.selectedBlock = { slideId: id, blockId };
    this.#limparRealces();
    this.announcement = idioma.atual === 'pt-BR' ? 'Bloco enviado para um slide novo.' : 'Block moved to a new slide.';
    return true;
  }

  /** Devolve um bloco fora da grade à composição (numa área vazia ou numa linha nova). */
  reinstateHiddenBlock(slideId: number, blockId: BlockId): boolean {
    const slide = this.slides.find((item) => item.id === slideId);
    const bloco = slide?.blocks.find((item) => item.id === blockId);
    if (!slide || !bloco || retangulos(slide.grid).has(blockId)) return false;
    const grade = inserirJunto(slide.grid, blockId, null, false);
    const resultado = this.aplicarOperacoes([{ op: 'grid', s: idDeSlide(slide.id), g: grade }]);
    if (!resultado.ok) {
      this.announcement = resultado.erro;
      return false;
    }
    this.selectedBlock = { slideId, blockId };
    this.announcement = idioma.atual === 'pt-BR' ? 'Bloco reinserido na grade.' : 'Block restored to the grid.';
    return true;
  }

  /**
   * Insere slides prontos (importação de Markdown, imagens soltas na mesa) na
   * posição pedida, com ids novos e numeração refeita. Um gesto só.
   */
  insertSlidesAt(index: number, origens: readonly Slide[]): number[] {
    if (!Number.isInteger(index) || index < 0 || index > this.slides.length || !origens.length) return [];
    const usados = this.slides.map((slide) => slide.id);
    let proximo = Math.max(0, ...usados) + 1;
    const novos: Slide[] = [];
    for (const origem of origens) {
      while (usados.includes(proximo) && proximo <= ID_MAXIMO_DE_SLIDE) proximo++;
      if (proximo > ID_MAXIMO_DE_SLIDE) return [];
      const copia = clonarJson(origem);
      copia.id = proximo++;
      copia.number = '';
      copia.blocks.forEach(desvincularCopiaTimeline);
      usados.push(copia.id);
      novos.push(copia);
    }
    this.#registrar();
    const lista = [...this.slides];
    lista.splice(index, 0, ...novos);
    this.slides = renumerar(lista);
    this.active = index;
    this.selectedBlock = null;
    this.#limparRealces();
    this.announcement =
      idioma.atual === 'pt-BR'
        ? novos.length === 1
          ? 'Slide inserido.'
          : `${novos.length} slides inseridos.`
        : novos.length === 1
          ? 'Slide inserted.'
          : `${novos.length} slides inserted.`;
    return novos.map((slide) => slide.id);
  }

  /**
   * Aplica uma prévia de divisão como um único gesto desfazível. A prévia precisa
   * começar pelo slide original; grades e blocos são validados antes de registrar
   * histórico ou alterar qualquer estado do editor.
   *
   * `preparar` é o `prepararAplicacaoDivisao` (deck/dividir) já com a prévia: quem o
   * traz é o assistente, para o código de divisão (~13 KB) viajar no chunk dele e
   * não no bundle inicial. Ele roda AQUI, contra o deck de agora.
   */
  aplicarDivisao(preparar: (deck: readonly Slide[]) => ResultadoAplicacaoDivisao, quantos: number): boolean {
    const preparado = preparar(this.slides);
    if (!preparado.ok) {
      if (preparado.stale)
        this.announcement =
          idioma.atual === 'pt-BR'
            ? `${preparado.reason} Analise novamente antes de aplicar a divisão.`
            : t('editor.splitStale');
      return false;
    }

    this.#registrar();
    this.slides = preparado.slides;
    this.active = preparado.indice;
    this.clearSwapSource();
    this.swapActive = false;
    this.selectedBlock = null;
    this.#limparRealces();
    this.announcement =
      idioma.atual === 'pt-BR' ? `Slide dividido em ${quantos} slides.` : t('editor.deckSplit', { count: quantos });
    return true;
  }

  // --- O arquivo (F1) --------------------------------------------------------

  /** O deck no formato `deck.ndjson`: é o que o arquivo do projeto guarda. */
  paraNDJSON(): string {
    return paraNDJSONDoDeck(this.documentoAtual());
  }

  documentoAtual(): Deck {
    return {
      titulo: this.title,
      ...(this.metadados && { metadados: this.metadados }),
      slides: this.slides,
      slideSize: { widthPx: this.slideWidthPx, heightPx: this.slideHeightPx },
      aparencia: { raio: this.raioBlocos, espaco: this.espacoBlocos, margem: this.margemSlide },
      config: this.#coletarConfiguracoesDoDeck(),
    };
  }

  /**
   * Abre um `deck.ndjson` por cima do editor. Estrito como o codec: se o arquivo
   * não abrir INTEIRO, nada muda na tela. Desfazível num passo, como os outros
   * gestos — abrir o arquivo errado não é uma porta de mão única.
   */
  abrirNDJSON(texto: string): { ok: true } | { ok: false; erro: string } {
    const lido = abrirNDJSONDoTexto(texto);
    if (!lido.ok) return lido;
    this.#registrar();
    this.title = lido.deck.titulo;
    this.metadados = lido.deck.metadados;
    this.slides = lido.deck.slides;
    this.#adotarTamanhoDoDeck(lido.deck);
    this.active = indiceDoUltimoSlide(lido.deck, ultimoSlideDoBoot ?? undefined);
    ultimoSlideDoBoot = null;
    this.clearSwapSource();
    this.#limparRealces();
    this.announcement =
      idioma.atual === 'pt-BR'
        ? `Deck aberto: ${this.slides.length} slide(s).`
        : t('editor.deckOpened', { count: this.slides.length });
    return { ok: true };
  }

  /** Atualização externa preserva o slide ativo e reutiliza blocos sem mudança. */
  aplicarDocumentoRemoto(texto: string): { ok: true } | { ok: false; erro: string } {
    const read = abrirNDJSONDoTexto(texto);
    if (!read.ok) return read;
    const activeId = this.slide.id;
    this.#registrar();
    this.slides = reutilizarSlidesSemAlteracao(this.slides, read.deck.slides);
    this.#adotarDocumento(read.deck, activeId);
    this.#descartarSelecaoOrfa();
    this.#descartarTrocaERealcesOrfaos();
    return { ok: true };
  }

  selectSlide(index: number) {
    this.clearSwapSource();
    this.active = index;
  }

  /**
   * Slide novo 100% em branco, preservando apenas os metadados visuais do slide base.
   */
  addSlide(index = this.slides.length): number | null {
    if (!Number.isInteger(index) || index < 0 || index > this.slides.length) return null;
    const id = proximoIdLivreDeSlide(this.slides);
    if (id === null) return null;
    const base = this.slide;
    const slide: Slide = {
      id,
      ...(base.secao !== undefined && { secao: base.secao }),
      layout: base.layout,
      square: base.square,
      ...(base.spacing && { spacing: base.spacing }),
      category: base.category,
      number: padNumber(index + 1),
      footer: base.footer,
      ...(base.credit !== undefined && { credit: base.credit }),
      blocks: [],
      grid: { colunas: [1], linhas: [1], areas: [['.']] },
    };
    this.#registrar();
    this.clearSwapSource();
    this.slides.splice(index, 0, slide);
    this.slides = renumerar(this.slides);
    this.active = index;
    this.selectedBlock = null;
    this.announcement = idioma.atual === 'pt-BR' ? 'Slide novo criado.' : t('editor.slideCreated');
    return index;
  }

  /** Aplicar layout troca a grade pela do layout pronto, com cada bloco na vaga do mesmo tipo. */
  applyLayout(layout: LayoutKey, { encaixarNaGrade = false } = {}) {
    this.#registrar();
    if (encaixarNaGrade && sangriaDoSlide(this.slide)) {
      const bloco = this.slide.blocks[0]!;
      if (bloco.type === 'dinamico' || bloco.type === 'vazado') {
        bloco.data.tela = { ...bloco.data.tela, modo: 'grade' };
      } else {
        Object.assign(bloco.data, { sangria: false });
      }
    }
    this.clearSwapSource();
    const naGrade = this.slide.blocks.filter((b) => !b.pinned);
    const idsNaGrade = new Set(naGrade.map((b) => b.id));
    const ordem = readingOrder(this.slide).filter((id) => idsNaGrade.has(id));
    for (const bloco of naGrade) {
      delete bloco.pos;
    }
    this.slide.grid = gradeDoLayout(layout, naGrade, ordem, this.slide.grid.vagas !== undefined);
    this.slide.layout = layout;
  }

  /**
   * Composição automática: título compacto no topo e o resto do slide distribuído
   * pelos pesos intrínsecos de cada tipo (blocos pesados ganham a largura toda).
   */
  applyAutomaticLayout() {
    this.#registrar();
    this.clearSwapSource();
    const naGrade = this.slide.blocks.filter((b) => !b.pinned);
    const porId = new Map(naGrade.map((bloco) => [bloco.id, bloco]));
    const blocos = readingOrder(this.slide)
      .map((id) => porId.get(id))
      .filter((bloco): bloco is Block => bloco !== undefined);
    for (const bloco of naGrade) {
      delete bloco.pos;
    }
    const grade = comporAutomatico(blocos);
    if (this.slide.grid.vagas !== undefined) grade.vagas = [];
    this.slide.grid = grade;
    this.announcement = idioma.atual === 'pt-BR' ? 'Composição automática aplicada.' : t('editor.autoLayoutApplied');
  }

  /** Projeta a caixa de um bloco na grade para coordenadas percentuais `[x, y, w, h]`. */
  /**
   * "Meu Rascunho" (Alt+L): compila as posições livres (`pos`) do slide em uma `Grade`
   * determinística via `compilarPosicoesParaGrade`, aplica em `slide.grid` e limpa `pos`
   * dos blocos não fixados (blocos `pinned` permanecem flutuantes).
   */
  aplicarRascunhoParaGrade(slideId?: number, gravarHistorico = true): Slide['grid'] | null {
    const slide = slideId === undefined ? this.slide : this.slides.find((item) => item.id === slideId);
    if (!slide) return null;

    const blocosParaCompilar = slide.blocks.map((bloco) => ({
      id: bloco.id,
      type: bloco.type,
      pinned: bloco.pinned,
      pos: bloco.pos ?? posicaoNaGrade(slide, bloco.id) ?? undefined,
    }));
    const grade = compilarPosicoesParaGrade(blocosParaCompilar);
    if (slide.grid.vagas !== undefined) grade.vagas = [];

    if (gravarHistorico) this.#registrar();
    this.clearSwapSource();
    for (const bloco of slide.blocks) {
      if (!bloco.pinned) {
        delete bloco.pos;
      }
    }
    slide.grid = grade;
    this.announcement =
      idioma.atual === 'pt-BR' ? 'Rascunho livre compilado em grade.' : 'Freeform draft compiled into grid.';
    return grade;
  }

  copiarBlocos(ids: BlockId[]): Block[] {
    const copias: Block[] = [];
    for (const id of new Set(ids)) {
      const bloco = this.slide.blocks.find((b) => b.id === id);
      if (!bloco) continue;
      const pos = bloco.pos ?? posicaoNaGrade(this.slide, id);
      if (pos) copias.push(clonarJson({ ...bloco, pos }));
    }
    return copias;
  }

  /** Cada alternativa parte da composição anterior à colagem. */
  colarOpcao(base: Slide, opcao: Opcao): BlockId[] {
    if (this.slide.id !== base.id || !opcao.blocos.length) return [];
    const slide = clonarJson(base);
    const ids = slide.blocks.map((b) => b.id);
    const destino = slide.blocks.find((b) => b.id === opcao.destino);
    const novos = opcao.blocos.map((entrada) => {
      const id = destino?.id ?? idLivre(ids, entrada.original?.id ?? entrada.type);
      ids.push(id);
      const bloco = entrada.original ? clonarJson(entrada.original) : blocoNovo(entrada.type, id, {}, idioma.atual);
      bloco.id = id;
      if (entrada.original) {
        if (bloco.type === 'timeline') desvincularCopiaTimeline(bloco);
      } else Object.assign(bloco.data, clonarJson(entrada.data));
      if (entrada.pos) bloco.pos = [...entrada.pos];
      return bloco;
    });
    if (opcao.slides) {
      const paginas: Slide[] = [];
      const porPagina = Math.min(4, Math.ceil(novos.length / 2));
      const explicacoes = new Set(
        paresDeLeitura(
          novos,
          novos.map((b) => b.id),
        ).map(([id]) => id),
      );
      for (let i = 0; i < novos.length;) {
        let fim = Math.min(i + porPagina, novos.length);
        if (explicacoes.has(novos[fim - 1]!.id)) fim += fim === i + 1 ? 1 : -1;
        const blocks = novos.slice(i, fim);
        i = fim;
        paginas.push({
          id: 1,
          layout: 'stack',
          square: base.square,
          category: base.category,
          number: '',
          footer: base.footer,
          blocks,
          grid: {
            colunas: [1],
            linhas: blocks.map((b) => (b.type === 'titulo' ? 0.5 : 1)),
            areas: blocks.map((b) => [b.id]),
          },
        });
      }
      const indice = this.active;
      if (!this.insertSlidesAt(indice + 1, paginas).length) return [];
      this.slides[indice] = slide;
      return novos.map((b) => b.id);
    }
    if (destino) {
      if (destino.type !== novos[0]!.type) return [];
      destino.data = novos[0]!.data;
    } else {
      // As sequências precisam de linhas de altura natural: a altura livre em %
      // é apenas um mínimo e não prevê as quebras do texto nem as frações.
      const nativos = opcao.blocos.some((entrada) => entrada.original);
      const emFluxo =
        novos.length > 1 || (slide.grid.rolagem && !slide.blocks.some((b) => b.pos) && slide.blocks.length > 0);
      if (!nativos && emFluxo) {
        const grade = slide.grid;
        const naGrade = retangulos(grade);
        const pendentes = slide.blocks.filter((b) => b.pos && !b.pinned && !naGrade.has(b.id));
        for (const b of slide.blocks) {
          if (b.pos && !b.pinned) delete b.pos;
        }
        if (!naGrade.size) {
          grade.colunas = [1];
          grade.linhas = [];
          grade.areas = [];
        }
        grade.rolagem = true;
        if (grade.vagas) grade.vagas = [];
        for (const b of [...pendentes, ...novos]) {
          grade.linhas.push(b.type === 'equacao' ? 1.5 : 1);
          grade.areas.push(grade.colunas.map(() => b.id));
        }
      } else if (!nativos) {
        const ocupadas = slide.blocks.flatMap((b) => {
          const pos = b.pos ?? posicaoNaGrade(slide, b.id);
          return pos ? [pos] : [];
        });
        novos[0]!.pos = posicaoParaColagem(novos[0]!.type, ocupadas);
      }
      slide.blocks.push(...novos);
    }
    if (opcao.blocos.some((b) => b.original)) {
      try {
        if (!validarColagem({ titulo: this.title, slides: [slide] }).ok) return [];
      } catch {
        return [];
      }
    }
    this.#registrar();
    this.slides[this.active] = slide;
    this.clearSwapSource();
    this.selectedBlock = { slideId: slide.id, blockId: novos[0]!.id };
    return novos.map((b) => b.id);
  }

  alinharBlocosSelecionados(ids: BlockId[], modo: ModoAlinhamentoBlocos): boolean {
    const selecionados = [...new Set(ids)];
    if (selecionados.length < (modo.startsWith('distribuir') ? 3 : 2)) return false;
    const slide = this.slide;
    const posicoes: PosicaoLivre[] = [];
    for (const id of selecionados) {
      const bloco = slide.blocks.find((b) => b.id === id);
      if (!bloco) return false;
      const pos = bloco.pos ?? posicaoNaGrade(slide, id);
      if (!pos) return false;
      posicoes.push(pos);
    }
    const novas = alinharBlocos(posicoes, modo);
    const mapa = Object.fromEntries(selecionados.map((id, i) => [id, novas[i]!]));
    this.atualizarPosicoesLivres(slide.id, mapa, true);
    this.clearSwapSource();
    return true;
  }

  /**
   * "Auto-Grid Parcial" (Alt+L): alinha apenas os blocos selecionados dentro da sua
   * própria caixa envolvente via `alinharSelecaoParcial`, inicializando `pos` a partir
   * da grade quando necessário, com um único passo de histórico.
   */
  alinharSelecaoNoSlide(slideId: number | undefined, blockIds: BlockId[]): boolean {
    const slide = slideId === undefined ? this.slide : this.slides.find((item) => item.id === slideId);
    if (!slide) return false;
    const selecionados = new Set(blockIds);
    if (selecionados.size < 2) return false;

    const itens: Array<{ id: BlockId; pos: PosicaoLivre; pinned?: boolean }> = [];
    for (const bloco of slide.blocks) {
      if (!selecionados.has(bloco.id)) continue;
      const pos = bloco.pos ?? posicaoNaGrade(slide, bloco.id);
      if (!pos) continue;
      itens.push({ id: bloco.id, pos, pinned: bloco.pinned });
    }

    const alinhadas = alinharSelecaoParcial(itens, selecionados);
    if (alinhadas.size === 0) return false;

    this.#registrar();
    this.clearSwapSource();
    for (const bloco of slide.blocks) {
      const novaPos = alinhadas.get(bloco.id);
      if (novaPos) {
        bloco.pos = [novaPos[0], novaPos[1], novaPos[2], novaPos[3]];
      }
    }
    this.announcement = idioma.atual === 'pt-BR' ? 'Blocos selecionados alinhados.' : 'Selected blocks aligned.';
    return true;
  }

  /**
   * Gesto nas divisórias da grade (arrasto ou duplo clique). O `inicio` abre UM
   * passo de histórico; cada quadro do arrasto só aplica a grade recebida.
   */
  aplicarGestoDeGrade(acao: AcaoDeGrade) {
    if (acao.tipo === 'inicio') {
      if (this.#gradeEmGesto) return;
      this.#registrar();
      this.#gradeEmGesto = true;
      return;
    }
    if (acao.tipo === 'fim') {
      this.#gradeEmGesto = false;
      // Faixas vizinhas que ficaram idênticas viram uma só: sem divisória fantasma.
      const simplificada = simplificarGrade(this.slide.grid);
      if (JSON.stringify(simplificada) !== JSON.stringify(this.slide.grid)) this.slide.grid = simplificada;
      return;
    }
    if (acao.tipo === 'resetar') {
      if (!this.#gradeEmGesto) this.#registrar();
      this.slide.grid = igualarFaixas(this.slide.grid, acao.eixo, acao.indice);
      this.#gradeEmGesto = false;
      return;
    }
    if (!this.#gradeEmGesto) {
      this.#registrar();
      this.#gradeEmGesto = true;
    }
    this.slide.grid = acao.grade;
  }

  /** Pesos prontos das colunas (pills 50/50, 60/40…). Ignora valores inválidos. */
  setColumnWeights(pesos: readonly number[]): boolean {
    if (pesos.length !== this.slide.grid.colunas.length || pesos.some((peso) => !(peso > 0))) return false;
    if (JSON.stringify(pesos) === JSON.stringify(this.slide.grid.colunas)) return false;
    this.#registrar();
    this.slide.grid = { ...this.slide.grid, colunas: [...pesos] };
    return true;
  }

  /** Reequilibra as colunas pelo conteúdo de cada uma (teto de razão de 2,5:1). */
  balanceGridColumns(): boolean {
    const pesos = calcularPesosProporcionais(this.slide);
    if (pesos.length !== this.slide.grid.colunas.length) return false;
    this.#registrar();
    this.slide.grid = { ...this.slide.grid, colunas: pesos };
    this.announcement = idioma.atual === 'pt-BR' ? 'Colunas equilibradas pelo conteúdo.' : t('editor.gridBalanced');
    return true;
  }

  /** Densidade tipográfica DESTE slide (Compacto/Equilibrado/Generoso). */
  setSlideContentScale(escala: number) {
    const valor = clampZoom(escala);
    if ((this.slide.contentScale ?? 1) === valor) return;
    this.#registrar();
    // "Equilibrado" volta ao padrão: some com o campo em vez de gravar 1.
    if (valor === 1) delete this.slide.contentScale;
    else this.slide.contentScale = valor;
    this.announcement = idioma.atual === 'pt-BR' ? 'Densidade do slide atualizada.' : t('editor.slideDensityUpdated');
  }

  /**
   * Tira do slide os blocos que a composição deixou de fora e os leva para um
   * slide novo logo depois, com composição automática. Sem blocos ocultos, não
   * mexe em nada e devolve `false`.
   */
  moveHiddenBlocksToNewSlide(): boolean {
    const ocultos = hiddenBlocks(this.slide);
    const idsOcultos = new Set(ocultos.map((bloco) => bloco.id));
    const visiveis = new Set(this.slide.blocks.filter((bloco) => !idsOcultos.has(bloco.id)).map((bloco) => bloco.id));
    if (!ocultos.length) {
      this.announcement = idioma.atual === 'pt-BR' ? 'Nenhum bloco fora da composição.' : t('editor.noHiddenBlocks');
      return false;
    }
    const id = proximoIdLivreDeSlide(this.slides);
    if (id === null) return false;
    const indice = this.slides.indexOf(this.slide);
    const base = this.slide;
    const novo: Slide = {
      id,
      layout: base.layout,
      square: base.square,
      category: base.category,
      number: padNumber(indice + 2),
      footer: base.footer,
      ...(base.secao !== undefined && { secao: base.secao }),
      ...(base.spacing && { spacing: base.spacing }),
      blocks: JSON.parse(JSON.stringify(ocultos)) as Slide['blocks'],
      grid: comporAutomatico(ocultos),
    };
    this.#registrar();
    this.clearSwapSource();
    base.blocks = base.blocks.filter((bloco) => visiveis.has(bloco.id));
    this.slides.splice(indice + 1, 0, novo);
    this.slides = renumerar(this.slides);
    this.active = indice + 1;
    this.selectedBlock = null;
    this.announcement =
      idioma.atual === 'pt-BR'
        ? `${ocultos.length} bloco(s) movido(s) para um slide novo.`
        : t('editor.blocksMovedToNewSlide', { count: ocultos.length });
    return true;
  }

  /**
   * Manter a composição: as áreas sem bloco ficam reservadas (fantasmas no palco)
   * e o próximo bloco entra nelas. Ligar reaplica a composição do slide com as
   * áreas dela; desligar entrega as áreas vazias aos blocos vizinhos.
   */
  setKeepSlots(manter: boolean) {
    if (manter === (this.slide.grid.vagas !== undefined)) return;
    this.#registrar();
    this.clearSwapSource();
    this.slide.grid = manter
      ? gradeDoLayout(this.slide.layout, this.slide.blocks, readingOrder(this.slide), true)
      : semVagas(this.slide.grid);
    this.announcement =
      idioma.atual === 'pt-BR'
        ? manter
          ? 'Áreas vazias da composição mantidas.'
          : 'Áreas vazias removidas; os blocos ocupam o espaço.'
        : manter
          ? 'Empty layout areas kept.'
          : 'Empty areas removed; blocks fill the space.';
  }

  /** Leva um bloco para uma área reservada; a área que ele deixa fica reservada. */
  moveToSlot(id: BlockId, vaga: number) {
    if (!this.slide.grid.vagas?.[vaga]) return;
    this.#registrar();
    this.slide.grid = moverParaVaga(this.slide.grid, id, vaga);
    this.clearSwapSource();
    this.announcement = idioma.atual === 'pt-BR' ? 'Bloco movido para a área vazia.' : 'Block moved to the empty area.';
  }

  setSpacing(spacing: Spacing) {
    this.#registrar();
    this.slide.spacing = spacing;
  }

  setSlideBlockSpacing(slideId: number, espaco: number) {
    const slide = this.slides.find((item) => item.id === slideId);
    if (!slide) return;
    const valor = Math.max(0, Math.min(ESPACO_MAXIMO_DOS_BLOCOS, espaco));
    if (slide.aparencia?.espaco === valor && slide.spacing === undefined) return;
    this.#registrar();
    slide.aparencia = { ...slide.aparencia, espaco: valor };
    delete slide.spacing;
  }

  setSlideMargin(slideId: number, margem: number) {
    const slide = this.slides.find((item) => item.id === slideId);
    if (!slide) return;
    const valor = Math.max(0, Math.min(MARGEM_MAXIMA_DO_SLIDE, margem));
    if (slide.aparencia?.margem === valor) return;
    this.#registrar();
    slide.aparencia = { ...slide.aparencia, margem: valor };
  }

  clearSlideBlockSpacing(slideId: number) {
    const slide = this.slides.find((item) => item.id === slideId);
    if (!slide || (slide.aparencia?.espaco === undefined && slide.spacing === undefined)) return;
    this.#registrar();
    const aparencia = { ...slide.aparencia };
    delete aparencia.espaco;
    delete slide.spacing;
    if (Object.keys(aparencia).length) slide.aparencia = aparencia;
    else delete slide.aparencia;
  }

  clearSlideMargin(slideId: number) {
    const slide = this.slides.find((item) => item.id === slideId);
    if (!slide || slide.aparencia?.margem === undefined) return;
    this.#registrar();
    const aparencia = { ...slide.aparencia };
    delete aparencia.margem;
    if (Object.keys(aparencia).length) slide.aparencia = aparencia;
    else delete slide.aparencia;
  }

  setGlobalBlockSpacing(espaco: number) {
    const valor = Math.max(0, Math.min(ESPACO_MAXIMO_DOS_BLOCOS, espaco));
    const temSobrescritas = this.slides.some(
      (slide) => slide.aparencia?.espaco !== undefined || slide.spacing !== undefined,
    );
    if (this.espacoBlocos === valor && !temSobrescritas) return;
    if (temSobrescritas) this.#registrar();
    for (const slide of this.slides) {
      if (slide.aparencia?.espaco !== undefined || slide.spacing !== undefined) {
        const aparencia = { ...slide.aparencia };
        delete aparencia.espaco;
        delete slide.spacing;
        if (Object.keys(aparencia).length) slide.aparencia = aparencia;
        else delete slide.aparencia;
      }
    }
    this.espacoBlocos = valor;
  }

  setGlobalSlideMargin(margem: number) {
    const valor = Math.max(0, Math.min(MARGEM_MAXIMA_DO_SLIDE, margem));
    const temSobrescritas = this.slides.some((slide) => slide.aparencia?.margem !== undefined);
    if (this.margemSlide === valor && !temSobrescritas) return;
    if (temSobrescritas) this.#registrar();
    for (const slide of this.slides) {
      if (slide.aparencia?.margem === undefined) continue;
      const aparencia = { ...slide.aparencia };
      delete aparencia.margem;
      if (Object.keys(aparencia).length) slide.aparencia = aparencia;
      else delete slide.aparencia;
    }
    this.margemSlide = valor;
  }

  /**
   * O slide que a transação não mudou continua sendo o mesmo objeto. Trocar todos
   * faria o palco e as miniaturas redesenharem a apresentação inteira a cada tecla.
   */
  #trocarSoOsAlterados(antes: readonly Slide[], depois: Slide[]) {
    const vivos = new Map(this.slides.map((slide) => [slide.id, slide]));
    const anteriores = new Map(antes.map((slide) => [slide.id, JSON.stringify(slide)]));
    this.slides = depois.map((slide) =>
      anteriores.get(slide.id) === JSON.stringify(slide) ? (vivos.get(slide.id) ?? slide) : slide,
    );
  }

  /** UI e agente usam a mesma aplicação atômica, validada antes do histórico. */
  aplicarOperacoes(ops: readonly Operacao[], digitacao?: string): { ok: true } | { ok: false; erro: string } {
    const before = abrirDocumento(this.documentoAtual());
    if (!before.ok) return before;
    const result = transacao(before.deck, ops);
    if (!result.ok) return result;
    const activeId = this.slide.id;
    // Letras seguidas no mesmo campo são um passo só de desfazer.
    if (digitacao) this.#registrarDigitacaoMaterial(digitacao);
    else this.#registrar();
    this.#trocarSoOsAlterados(before.deck.slides, result.deck.slides);
    this.#adotarDocumento(result.deck, activeId);
    return { ok: true };
  }

  /**
   * Aplica um lote de `Operacao[]` vindo do painel Markdown ao vivo.
   * Coalesce digitação contínua em uma janela curta (1,8 s) para que Ctrl+Z
   * não desfaça letra por letra, e marca `ultimaOrigemAlteracao = 'markdown'`.
   */
  aplicarTransacaoMarkdown(ops: readonly Operacao[]): { ok: true } | { ok: false; erro: string } {
    if (!ops.length) return { ok: true };
    const before = abrirDocumento(this.documentoAtual());
    if (!before.ok) return before;
    const result = transacao(before.deck, ops);
    if (!result.ok) return result;
    const activeId = this.slide.id;
    const agora = Date.now();
    const coalescer =
      this.ultimaOrigemAlteracao === 'markdown' &&
      agora - this.#ultimaEdicaoMarkdownEm < 1800 &&
      this.#historico.length > 0 &&
      this.#refazer.length === 0;
    if (!coalescer) {
      this.#registrar();
    } else {
      this.actionRevision++;
    }
    this.ultimaOrigemAlteracao = 'markdown';
    this.#ultimaEdicaoMarkdownEm = agora;
    this.#trocarSoOsAlterados(before.deck.slides, result.deck.slides);
    this.#adotarDocumento(result.deck, activeId);
    return { ok: true };
  }

  updateBlockContent(
    slideId: number,
    blockId: BlockId,
    data: Record<string, unknown>,
    digitacao?: string,
  ): { ok: true } | { ok: false; erro: string } {
    const block = this.slides.find((slide) => slide.id === slideId)?.blocks.find((block) => block.id === blockId);
    if (!block) return { ok: false, erro: 'O bloco não existe mais.' };
    const reconciliado =
      block.type === 'codigo'
        ? reconciliarLinhasDestacadasCodigo(block.data as unknown as Record<string, unknown>, data)
        : { dados: data, removidas: [] };
    const result = this.aplicarOperacoes(
      [
        {
          op: 'set',
          s: idDeSlide(slideId),
          i: blockId,
          d: reconciliado.dados,
          unset: Object.keys(block.data).filter((key) => !(key in reconciliado.dados)),
        },
      ],
      digitacao,
    );
    if (result.ok)
      this.announcement = reconciliado.removidas.length
        ? idioma.atual === 'pt-BR'
          ? `Conteúdo atualizado. Destaques de linhas removidas da fonte foram retirados: ${reconciliado.removidas.join(', ')}.`
          : `Content updated. Highlights for lines removed from the source were cleared: ${reconciliado.removidas.join(', ')}.`
        : idioma.atual === 'pt-BR'
          ? 'Conteúdo atualizado.'
          : 'Content updated.';
    return result;
  }

  /** Edita título e metadados globais como um único gesto validado. */
  updateDeckMetadata(
    titulo: string,
    metadados: NonNullable<Deck['metadados']>,
  ): { ok: true } | { ok: false; erro: string } {
    const novoTitulo = titulo.trim();
    if (!novoTitulo)
      return {
        ok: false,
        erro: idioma.atual === 'pt-BR' ? 'Informe o título da apresentação.' : 'Enter a presentation title.',
      };
    const novosMetadados = JSON.parse(JSON.stringify(metadados)) as Deck['metadados'];
    if (!novosMetadados)
      return { ok: false, erro: idioma.atual === 'pt-BR' ? 'Os metadados são inválidos.' : 'The metadata is invalid.' };
    for (const [key, value] of Object.entries(novosMetadados.referencias ?? {})) {
      if (typeof value !== 'string' || !key.trim() || !value.trim())
        return {
          ok: false,
          erro:
            idioma.atual === 'pt-BR'
              ? 'Cada referência precisa de chave e valor.'
              : 'Each reference needs both a key and a value.',
        };
    }
    if (novoTitulo === this.title && JSON.stringify(novosMetadados) === JSON.stringify(this.metadados ?? {}))
      return { ok: true };
    const result = this.aplicarOperacoes([{ op: 'set', d: { titulo: novoTitulo, metadados: novosMetadados } }]);
    if (!result.ok) return result;
    this.announcement = idioma.atual === 'pt-BR' ? 'Título e metadados atualizados.' : 'Title and metadata updated.';
    return { ok: true };
  }

  setSlideLabel(slideId: number, field: 'category' | 'footer' | 'credit', value: string) {
    const slide = this.slides.find((item) => item.id === slideId);
    if (!slide || slide[field] === value) return;
    this.#registrar();
    slide[field] = value;
  }

  /**
   * Atualiza um rótulo (categoria, rodapé ou crédito) em TODOS os slides do deck,
   * sobrescrevendo inclusive slides personalizados localmente. Desfazível com Ctrl+Z.
   */
  setGlobalSlideLabel(field: 'category' | 'footer' | 'credit', value: string) {
    if (!this.slides.length) return;
    const fallback = field === 'credit' ? DEFAULT_SLIDE_CREDIT : '';
    const allEqual = this.slides.every((slide) => (slide[field] ?? fallback) === value);
    if (allEqual) return;
    this.#registrar();
    for (const slide of this.slides) {
      slide[field] = value;
    }
  }

  setSlideFundo(slideId: number, fundo: Slide['fundo']) {
    const slide = this.slides.find((item) => item.id === slideId);
    if (!slide) return;
    const next = fundo ? structuredClone($state.snapshot(fundo)) : undefined;
    if (JSON.stringify(slide.fundo ?? null) === JSON.stringify(next ?? null)) return;
    this.#registrar();
    if (next) slide.fundo = next;
    else delete slide.fundo;
  }

  /** Põe o bloco Fundo dinâmico atrás de todos os outros, como fundo do slide. Um passo de desfazer. */
  usarDinamicoComoFundo(slideId: number, blockId: BlockId): boolean {
    const alvo = this.slides.find((item) => item.id === slideId);
    const slide = alvo && dinamicoComoFundo(alvo, blockId);
    if (!slide) return false;
    this.#registrar();
    this.replaceSlides([slide]);
    this.#descartarSelecaoOrfa();
    this.announcement =
      idioma.atual === 'pt-BR'
        ? 'Fundo dinâmico aplicado ao slide. Os blocos ficam por cima dele.'
        : 'Dynamic background applied to the slide. Blocks stay on top of it.';
    return true;
  }

  applySlideFundoToAll(fundo: Slide['fundo']) {
    const next = fundo ? structuredClone($state.snapshot(fundo)) : undefined;
    this.#registrar();
    for (const slide of this.slides) {
      if (next) slide.fundo = structuredClone(next);
      else delete slide.fundo;
    }
    this.announcement =
      idioma.atual === 'pt-BR'
        ? next
          ? 'Fundo aplicado a todos os slides.'
          : 'Fundo restaurado em todos os slides.'
        : next
          ? 'Background applied to all slides.'
          : 'Background reset on all slides.';
  }

  setBlockAppearance(
    slideId: number,
    blockId: BlockId,
    patch: Partial<Record<'corTexto' | 'corSecundaria' | 'corFundo' | 'borda', string | undefined>>,
  ) {
    const block = this.slides.find((item) => item.id === slideId)?.blocks.find((b) => b.id === blockId);
    if (!block) return;
    const atual = { ...(block.aparencia ?? {}) };
    for (const [k, v] of Object.entries(patch) as [
      'corTexto' | 'corSecundaria' | 'corFundo' | 'borda',
      string | undefined,
    ][]) {
      if (v === undefined || v === '') delete atual[k];
      else atual[k] = v;
    }
    const proximo = Object.keys(atual).length ? atual : undefined;
    if (JSON.stringify(block.aparencia ?? null) === JSON.stringify(proximo ?? null)) return;
    this.#registrar();
    if (proximo) block.aparencia = proximo;
    else delete block.aparencia;
  }

  setSlideTransition(slideId: number, patch: Partial<SlideTransitionOverride>) {
    const slide = this.slides.find((item) => item.id === slideId);
    if (!slide) return;
    const base: SlideTransitionOverride = slide.motion?.transition ?? {
      transition: presentationMotion.transition,
      speed: presentationMotion.transitionSpeed,
    };
    const next: SlideTransitionOverride = {
      transition: patch.transition ?? base.transition,
      speed: patch.speed !== undefined ? clampMotionSpeed(patch.speed) : base.speed,
    };
    this.#registrar();
    slide.motion = { ...slide.motion, transition: next };
  }

  setSlideAnimation(slideId: number, patch: Partial<SlideAnimationSettings>) {
    const slide = this.slides.find((item) => item.id === slideId);
    if (!slide) return;
    const base = slide.motion?.animation ?? presentationMotion.animation;
    const next = normalizeAnimationSettings({
      ...base,
      ...patch,
      granularity: patch.granularity ? { ...base.granularity, ...patch.granularity } : { ...base.granularity },
    });
    this.#registrar();
    slide.motion = { ...slide.motion, animation: next };
  }

  setSlideAnimationGranularity<K extends keyof FragmentGranularity>(
    slideId: number,
    key: K,
    value: FragmentGranularity[K],
  ) {
    const slide = this.slides.find((item) => item.id === slideId);
    if (!slide) return;
    const base = slide.motion?.animation ?? presentationMotion.animation;
    this.setSlideAnimation(slideId, { granularity: { ...base.granularity, [key]: value } });
  }

  clearSlideMotion(slideId: number, kind?: 'transition' | 'animation') {
    const slide = this.slides.find((item) => item.id === slideId);
    if (!slide?.motion) return;
    const hadTransition = Boolean(slide.motion.transition);
    const hadAnimation = Boolean(slide.motion.animation);
    if (kind === 'transition' && !hadTransition) return;
    if (kind === 'animation' && !hadAnimation) return;
    this.#registrar();
    if (!kind) {
      delete slide.motion;
      return;
    }
    const next = { ...slide.motion };
    delete next[kind];
    if (!next.transition && !next.animation) delete slide.motion;
    else slide.motion = next;
  }

  clearAllSlidesMotion(kind?: 'transition' | 'animation') {
    const temAlgum = this.slides.some((slide) =>
      kind ? Boolean(slide.motion?.[kind]) : Boolean(slide.motion?.transition || slide.motion?.animation),
    );
    if (!temAlgum) return;
    this.#registrar();
    for (const slide of this.slides) {
      if (!slide.motion) continue;
      if (!kind) {
        delete slide.motion;
      } else {
        const next = { ...slide.motion };
        delete next[kind];
        if (!next.transition && !next.animation) delete slide.motion;
        else slide.motion = next;
      }
    }
  }

  toggleSemRotulos() {
    this.#registrar();
    this.slide.semRotulos = !this.slide.semRotulos;
  }

  toggleSquare() {
    this.#registrar();
    this.slide.square = !this.slide.square;
  }

  clearSwapSource() {
    this.swapSource = null;
    this.swapTarget = null;
  }

  setSwapMode(enabled: boolean) {
    this.clearSwapSource();
    this.swapActive = enabled;
    this.announcement =
      idioma.atual === 'pt-BR'
        ? enabled
          ? 'Selecione dois blocos para trocar suas posições. Esc cancela a seleção.'
          : 'Troca de posições encerrada.'
        : t(enabled ? 'editor.swapModeOn' : 'editor.swapModeOff');
  }

  chooseSwapSource(block: BlockId) {
    this.swapSource = block;
    this.announcement =
      idioma.atual === 'pt-BR'
        ? 'Primeiro bloco selecionado. Selecione o segundo bloco.'
        : t('editor.firstBlockSelected');
  }

  /** Cada bloco passa a ocupar a área do outro (troca os nomes na grade). */
  swapPositions(source: BlockId, target: BlockId) {
    this.#registrar();
    this.slide.grid = trocar(this.slide.grid, source, target);
    this.clearSwapSource();
    this.announcement =
      idioma.atual === 'pt-BR'
        ? 'Posições trocadas. Selecione outros dois blocos ou desative o ícone para concluir.'
        : t('editor.positionsSwapped');
  }

  /** Leva o slide de `from` para `to`; o número no canto de cada slide acompanha a ordem nova. */
  moveSlide(from: number, to: number) {
    if (
      !Number.isInteger(from) ||
      !Number.isInteger(to) ||
      from < 0 ||
      from >= this.slides.length ||
      this.slides.length < 2
    )
      return;
    const destination = Math.max(0, Math.min(to, this.slides.length - 1));
    if (from === destination) return;
    const activeId = this.slide.id;
    const targetSection = this.slides[destination]!.secao;
    this.#registrar();
    const [slide] = this.slides.splice(from, 1);
    slide!.secao = targetSection;
    this.slides.splice(destination, 0, slide!);
    this.slides = renumerar(this.slides);
    this.active = this.slides.findIndex((item) => item.id === activeId);
  }

  /**
   * Troca slides inteiros pelos calculados fora (o painel Estrutura calcula a
   * partir da fotografia do começo do arrasto). O slide ativo continua o mesmo.
   */
  replaceSlides(updated: readonly Slide[]) {
    const activeId = this.slide.id;
    for (const slide of updated) {
      const index = this.slides.findIndex((item) => item.id === slide.id);
      if (index >= 0) this.slides[index] = slide;
    }
    this.active = Math.max(
      0,
      this.slides.findIndex((item) => item.id === activeId),
    );
  }

  /** Limpa os slides da apresentação atual deixando apenas 1 slide limpo (desfazível com Ctrl+Z). */
  clearSlides() {
    this.#registrar();
    const base = this.slide;
    this.slides = [
      {
        id: 1,
        layout: 'stack',
        square: base?.square ?? false,
        category: 'SLIDE 1',
        number: '01',
        footer: base?.footer ?? '',
        ...(base?.credit !== undefined && { credit: base.credit }),
        blocks: [{ id: 'title', type: 'titulo', data: { titulo: this.title || 'Nova apresentação', subtitulo: '' } }],
        grid: { colunas: [1], linhas: [1], areas: [['title']] },
      },
    ];
    this.active = 0;
    this.clearSwapSource();
    this.swapActive = false;
    this.selectedBlock = null;
    this.#limparRealces();
    this.announcement = idioma.atual === 'pt-BR' ? 'Slides limpos.' : 'Slides cleared.';
  }

  /** Restaura a apresentação de exemplo padrão (desfazível com Ctrl+Z). */
  resetToExample() {
    this.#registrar();
    this.title = TITULO_INICIAL;
    this.metadados = undefined;
    this.slides = initialSlides();
    this.slideWidthPx = DEFAULT_SLIDE_WIDTH_PX;
    this.slideHeightPx = DEFAULT_SLIDE_HEIGHT_PX;
    this.raioBlocos = RAIO_PADRAO_DOS_BLOCOS;
    this.espacoBlocos = ESPACO_PADRAO_DOS_BLOCOS;
    this.margemSlide = MARGEM_PADRAO_DO_SLIDE;
    this.#adotarConfiguracoesDoDeck(undefined);
    this.active = 0;
    this.clearSwapSource();
    this.swapActive = false;
    this.selectedBlock = null;
    this.#limparRealces();
    this.announcement =
      idioma.atual === 'pt-BR' ? 'Apresentação de exemplo restaurada.' : 'Example presentation restored.';
  }

  /** Prepara um documento em branco com o título informado. */
  newBlankDeck(titulo: string) {
    this.#registrar();
    const cleanTitle = titulo.trim() || (idioma.atual === 'pt-BR' ? 'Nova apresentação' : 'New presentation');
    this.title = cleanTitle;
    this.metadados = undefined;
    this.slideWidthPx = DEFAULT_SLIDE_WIDTH_PX;
    this.slideHeightPx = DEFAULT_SLIDE_HEIGHT_PX;
    this.raioBlocos = RAIO_PADRAO_DOS_BLOCOS;
    this.espacoBlocos = ESPACO_PADRAO_DOS_BLOCOS;
    this.margemSlide = MARGEM_PADRAO_DO_SLIDE;
    this.#adotarConfiguracoesDoDeck(undefined);
    this.slides = [
      {
        id: 1,
        layout: 'stack',
        square: false,
        category: 'SLIDE 1',
        number: '01',
        footer: '',
        blocks: [{ id: 'title', type: 'titulo', data: { titulo: cleanTitle, subtitulo: '' } }],
        grid: { colunas: [1], linhas: [1], areas: [['title']] },
      },
    ];
    this.active = 0;
    this.clearSwapSource();
    this.swapActive = false;
    this.selectedBlock = null;
    this.#limparRealces();
  }
}

export const editor = new Editor();

// A preferência vem pronta do storage antes do primeiro estado reativo. Este root
// effect só grava alterações posteriores (e regrava defaults normalizados ao iniciar).
$effect.root(() => {
  $effect(() => {
    editorViewPreferences.atualizar({
      zoom: editor.zoom,
      filmstripCollapsed: editor.filmstripCollapsed,
      selectionHighlight: editor.selectionHighlight,
      slideUnit: editor.slideUnit,
    });
  });
});

// Mantém o motor desacoplado da interface: mudar a duração reinicia a contagem.
// O autoavanço só funciona com o cronômetro habilitado.
$effect.root(() => {
  $effect(() => {
    const seconds = editor.timerMode === 'end-time' ? segundosAteHorario(editor.timerEndTime) : editor.timerSeconds;
    presentationTimer.setSeconds(seconds);
    if (untrack(() => editor.timerEnabled)) presentationTimer.start();
  });
  $effect(() => {
    const enabled = editor.timerEnabled;
    if (!enabled) editor.timerAutoAdvance = false;
    if (enabled) {
      if (untrack(() => editor.timerMode) === 'end-time') {
        presentationTimer.setSeconds(segundosAteHorario(untrack(() => editor.timerEndTime)));
      }
      presentationTimer.start();
    } else presentationTimer.pause();
  });
});

// O último slide visitado também é preferência: reabrir o projeto volta a ele.
$effect.root(() => {
  $effect(() => {
    const slide = editor.slide;
    editorViewPreferences.atualizar({
      ultimoSlide: slide ? { projeto: slugDoTitulo(editor.title), slideId: slide.id, indice: editor.active } : null,
    });
  });
});

// O global vale só para os slides que não têm ajuste próprio. Trocar a transição
// ou a animação global NÃO pode apagar as sobrescritas feitas slide a slide.
// `clearAllSlidesMotion` continua disponível para um comando explícito "aplicar a todos".
