<script lang="ts" module>
  export { BLOCK_CLASS } from './deckSlideClasses';
  export { type AcaoDeGrade, type SwapView } from './deckSlideTipos';
</script>

<script lang="ts">
  import { abrirEspaco } from '../presentation/abrirEspaco';
  import { limitarConteudo } from '../actions/limitarConteudo';
  import { limitarAoRodape } from '../actions/limitarAoRodape';
  import { contrasteLegenda } from '../actions/contrasteLegenda';
  import { ajustarLegenda } from '../actions/ajustarLegenda';
  import { contentScale } from '../zoom/contentScale.svelte';
  import { BLOCK_CLASS } from './deckSlideClasses';
  import {
    CodeBlockLoader,
    RunCodeOverlayLoader,
    TikzFigureLoader,
    MermaidFigureLoader,
    MorphEquationLoader,
    EquacaoGraficoLoader,
    EquacaoMapaCalorLoader,
    EquacaoAnotadaLoader,
    DeducaoLoader,
    Objeto3dLoader,
    Cena3dLoader,
    GraficoCurvasPlotlyLoader,
    MovimentoLoader,
    ArtigoLoader,
    GrafosLoader,
    FundoDinamicoLoader,
    ComparacaoLoader,
    DispositivoLoader,
    TimelineLoader,
    FormasLoader,
    VazadoLoader,
    VideoBlocoLoader,
    RelogioBlocoLoader,
    AtividadeBlocoLoader,
    pedirComponente,
  } from './deckSlideCarregamento';
  import { swapLabel, temComentariosOuAnotacoes } from './deckSlideConsultas';
  import type { Props } from './deckSlideTipos';
  import { idioma, t } from '../state/idioma.svelte';
  import MathEquationEditor from './MathEquationEditor.svelte';
  import LatexMath from './LatexMath.svelte';
  import BeamerList from './BeamerList.svelte';
  import '../../styles/figure-code.css';
  import '../../styles/sangria.css';
  import './block-appearance.css';
  import { classesDaLista, estiloDaLista, inicioDaLista } from '../blocos/lista/opcoes';
  import './figure-caption.css';
  import SlideImage from './SlideImage.svelte';
  import MathText from './MathText.svelte';
  import RenderTitulo from '../blocos/titulo/RenderTitulo.svelte';
  import { compilarMovimento3d } from '../blocos/movimento/modelo';
  import { accent } from '../state/accent.svelte';
  import { tema } from '../state/tema.svelte';
  import {
    compositeOver,
    contrastRatio,
    INK_CLARO,
    INK_ESCURO,
    melhorTomContraste,
    palette,
  } from '../block-studio/cores';
  import { lerCorHarmonica } from '../coresHarmonicas';
  import { corMediaConhecida, medirCorMedia, tomDoFundo } from '../deck/tomDaImagem';
  import { autoEmbed } from '../state/autoEmbed.svelte';
  import { detectarUrlSolta } from '../blocos/urlStandalone';
  import { recompoerFiguraHarmonica, temCorHarmonicaNaFigura } from '../blocos/figura/recompoerHarmonia';
  import { tabNoCampoDeCodigo } from '../blocos/codigo/tabNoCodigo';
  import TabelaBloco from '../blocos/tabela/TabelaBloco.svelte';
  import { liveActivityStore } from '../backend/liveActivityStore.svelte';
  import { agruparLinhasTimeline, localizarTrechoTimeline } from '../blocos/timeline/ligacao';
  import { temEdicaoTitulo, estiloTitulo } from '../blocos/titulo/render';
  import '../blocos/titulo/render.css';
  import AlignedEquation from './AlignedEquation.svelte';
  import { deducaoAtiva } from '../block-studio/equacao/deducao/quadros';
  import { equationMorphRows } from '../slides/equationMorph/equationMorphUtils';
  import { equationFormatting } from '../math/equationFormatting';
  import { numerarEquacoes } from '../math/equationNumbering';
  import { chaveFigura, estiloDaLegenda, numerarFiguras } from '../deck/figuras';
  import { editor } from '../state/editor.svelte';
  import { equationLatex, legacyLatex } from '../math/equationLatex';
  import { etapasEquacao } from '../block-studio/equacao/etapas';
  import { loading } from '../actions/lazy';
  import { registrarFigura } from '../block-studio/figura/registro';
  import { skeleton as skeletonAction } from '../actions/skeleton';
  import {
    cssDaGrade,
    mesmaArea,
    redimensionarFaixas,
    retangulos,
    type EixoDaGrade,
    type Grade,
    type Retangulo,
  } from '../deck/grade';
  import { areasDeComposicao } from '../deck/composicaoExperimental';
  import { sangriaDoSlide } from '../deck/sangria';
  import { detectarPrefixoBloco } from '../deck/layoutLivre';
  import { figureGeometry } from '../deck/figureGeometry';
  import { PRESETS, TIPO_DA_VAGA } from '../deck/presets';
  import { CHAVE_I18N_DO_TIPO } from '../deck/catalogo';
  import { titleText } from '../data/slides';
  import { DEFAULT_SLIDE_CREDIT, type Block, type BlockId, type BlockType } from '../types';
  import { scheduleFragments } from '../slides/fragmentSchedule';
  import { collectSlideFragments } from '../slides/slideFragments';
  import { splitText } from '../slides/textFragments';
  import { groupCodeLine, lerTextoDoCampo, textoParaHtmlEditavel } from './deckSlideTexto';
  import { colaboracao } from '../colaboracao/registro.svelte';
  import { textMorphSegments, groupTextMorphSegments } from '../slides/equationMorph/equationMorphUtils';

  let {
    slide,
    selecaoExperimental = null,
    ajustandoDivisorias = false,
    mostrarVagasDaPrevia = false,
    slidesDaTimeline,
    projeto = '',
    previewBlockId,
    blockPreview,
    class: className = '',
    ariaHidden = false,
    unlabelled = false,
    eventoTimeline,
    etapaArtigo,
    swap = null,
    onvaga,
    highlight = null,
    selected = null,
    selecionadosNoPalco = [],
    onblockselect,
    onblockedit,
    onblockconfigure,
    onstartcodeactivity,
    onstartactivity,
    onendactivity,
    editMode = false,
    animarBlocos = false,
    persistCodeView = false,
    inlineEditBlock = null,
    oninlineedit,
    dragging = null,
    flashing = null,
    onresizegrid,
    skeleton = true,
    imageLoading = 'eager',
    alturaAcompanha = false,
    escalaConteudo,
    showLabels = true,
    equationNumbers,
    figureNumbers,
    presentation,
    onprefixoconvert,
    onslashmenu,
  }: Props & {
    onprefixoconvert?: (blockId: string, type: BlockType, textoLimpo: string) => void;
    onslashmenu?: (blockId: string, anchor: HTMLElement) => void;
  } = $props();
  let runOverlayBlock = $state<Extract<Block, { type: 'codigo' }> | null>(null);
  function abrirExecucaoCodigo(bloco: Extract<Block, { type: 'codigo' }>) {
    runOverlayBlock = bloco;
    void RunCodeOverlayLoader.pedir();
  }
  /** No palco, os ajustes de visualização do código valem para o bloco, não só para a prévia. */
  function atualizarPreferenciasCodigo(
    bloco: Extract<Block, { type: 'codigo' }>,
    patch: { numeracao?: boolean; quebraDeLinha?: boolean; compacto?: boolean; linhasDestacadas?: number[] },
  ) {
    const atual = slide.blocks.find((item) => item.id === bloco.id && item.type === 'codigo') as
      Extract<Block, { type: 'codigo' }> | undefined;
    const baseData = atual?.data ?? bloco.data;
    const resultado = editor.updateBlockContent(slide.id, bloco.id, { ...baseData, ...patch });
    if (!resultado.ok) editor.announcement = resultado.erro;
  }
  let slideElement: HTMLDivElement;
  const numeracao = $derived(equationNumbers ?? numerarEquacoes([slide]));
  const numerosFiguras = $derived(figureNumbers ?? numerarFiguras(editor.slides, slide));
  const escalaEfetiva = $derived(escalaConteudo ?? contentScale.value);
  /** Preso aos ids de quando foi criado: uma resposta atrasada não cai no slide aberto depois. */
  function gravarObjeto3d(slideId: typeof slide.id, blockId: BlockId) {
    return (patch: Partial<Extract<Block, { type: 'objeto3d' }>['data']>) => {
      const atual = editor.slides.find((s) => s.id === slideId)?.blocks.find((b) => b.id === blockId);
      if (atual?.type !== 'objeto3d') return;
      editor.updateBlockContent(slideId, blockId, { ...atual.data, ...patch });
    };
  }
  const editingBlock = (blockId: BlockId) => editMode || inlineEditBlock === blockId;

  const areas = $derived(retangulos(slide.grid));
  const temArea = (block: Block) => areas.has(block.id) || Boolean(block.pos);
  const areasCompostas = $derived(
    slide.grid.unificacoes?.length || selecaoExperimental ? areasDeComposicao(slide.grid) : [],
  );
  const grupos = $derived(areasCompostas.filter((area) => area.membros.length > 1));
  const grupoPorMembro = $derived(new Map(grupos.flatMap((area) => area.membros.map((id) => [id, area] as const))));
  const blocosPorId = $derived(new Map(slide.blocks.map((bloco) => [bloco.id, bloco])));
  const temVisualizacao = $derived(
    slide.blocks.some(
      (block) =>
        areas.has(block.id) &&
        block.type === 'equacao' &&
        (block.data.grafico?.ativo === true || block.data.heatmap?.ativo === true),
    ),
  );
  const visualizacaoUnica = $derived(areas.size === 1 && temVisualizacao);
  const linhasTimeline = $derived(
    slide.blocks.some((bloco) => bloco.type === 'timeline' && bloco.data.linha)
      ? agruparLinhasTimeline(slidesDaTimeline ?? editor.slides)
      : undefined,
  );

  function trechoTimeline(bloco: Extract<Block, { type: 'timeline' }>) {
    const linha = bloco.data.linha && linhasTimeline?.get(bloco.data.linha);
    if (!linha || linha.trechos.length < 2) return null;
    return localizarTrechoTimeline(linha, slide.id, bloco.id);
  }

  const sangria = $derived.by(() => {
    const bloco = areas.size === 1 ? slide.blocks.find((item) => areas.has(item.id)) : undefined;
    if (bloco?.type === 'timeline' && !bloco.pos && trechoTimeline(bloco)) return { id: bloco.id, rotulos: false };
    const resultado = sangriaDoSlide(slide);
    if (resultado && slide.blocks.find((item) => item.id === resultado.id)?.pos) return null;
    return resultado;
  });

  const rolagem = $derived(!sangria && !visualizacaoUnica && alturaAcompanha);
  /**
   * O bloco pode crescer na vertical? Com posição livre ele fica fora da grade: crescer não empurra ninguém, só cobre o
   * vizinho. Por isso mantém a caixa desenhada e o texto satura nela, salvo a opção global "texto pode passar do bloco".
   */
  const blocoCresce = (block: Block) => rolagem && (!block.pos || contentScale.conteudoPodePassar);
  const rolagemDaGrade = $derived(slide.grid.rolagem ?? (slide.layout === 'coluna' && slide.grid.vagas === undefined));
  const linhasAutomaticas = $derived(rolagem && rolagemDaGrade);
  const grid = $derived(cssDaGrade({ ...slide.grid, rolagem: linhasAutomaticas }, rolagem));
  /** Divisórias arrastáveis da grade: só no palco editável, fora de sangria e apresentação. */
  let gradeElement = $state<HTMLElement>();
  const podeRedimensionar = $derived(
    ajustandoDivisorias && Boolean(onresizegrid) && !sangria && !presentation && !swap,
  );
  interface GeometriaDivisorias {
    x: number;
    y: number;
    largura: number;
    altura: number;
    colunas: number[];
    linhas: number[];
  }
  let geometriaDivisorias = $state.raw<GeometriaDivisorias>();

  function posicoesDasDivisorias(faixas: string, espaco: string, margem: string, rolagem: number) {
    const tamanhos = faixas.trim().split(/\s+/).map(parseFloat);
    if (tamanhos.some((tamanho) => !Number.isFinite(tamanho))) return [];
    const intervalo = parseFloat(espaco) || 0;
    let posicao = (parseFloat(margem) || 0) - rolagem - intervalo / 2;
    return tamanhos.slice(0, -1).map((tamanho) => (posicao += tamanho + intervalo));
  }

  function medirDivisorias(elemento: HTMLElement) {
    const estilo = getComputedStyle(elemento);
    geometriaDivisorias = {
      x: elemento.offsetLeft + elemento.clientLeft,
      y: elemento.offsetTop + elemento.clientTop,
      largura: elemento.clientWidth,
      altura: elemento.clientHeight,
      colunas: posicoesDasDivisorias(
        estilo.gridTemplateColumns,
        estilo.columnGap,
        estilo.paddingLeft,
        elemento.scrollLeft,
      ),
      linhas: posicoesDasDivisorias(estilo.gridTemplateRows, estilo.rowGap, estilo.paddingTop, elemento.scrollTop),
    };
  }

  $effect(() => {
    const elemento = gradeElement;
    if (!elemento || !podeRedimensionar) {
      geometriaDivisorias = undefined;
      return;
    }
    const medir = () => medirDivisorias(elemento);
    const observador = new ResizeObserver(medir);
    observador.observe(elemento);
    for (const bloco of elemento.querySelectorAll('[data-block]:not([hidden])')) observador.observe(bloco);
    elemento.addEventListener('scroll', medir, { passive: true });
    return () => {
      observador.disconnect();
      elemento.removeEventListener('scroll', medir);
    };
  });

  $effect(() => {
    // As novas faixas já estão no DOM quando o efeito lê o layout calculado.
    void grid;
    if (gradeElement && podeRedimensionar) medirDivisorias(gradeElement);
  });

  function percentualDaDivisoria(pesos: number[], indice: number) {
    const total = pesos.reduce((soma, peso) => soma + peso, 0);
    const antes = pesos.slice(0, indice + 1).reduce((soma, peso) => soma + peso, 0);
    return Math.round((antes / total) * 100);
  }

  interface ArrastoDeGrade {
    eixo: EixoDaGrade;
    indice: number;
    inicial: Grade;
    tamanho: number;
    total: number;
    x: number;
    y: number;
    iniciado: boolean;
  }
  let arrastoDeGrade = $state<ArrastoDeGrade | null>(null);

  $effect(() => {
    if (!ajustandoDivisorias) terminarArrastoDeGrade();
  });

  function iniciarArrastoDeGrade(event: PointerEvent, eixo: EixoDaGrade, indice: number) {
    if (!onresizegrid || event.button !== 0) return;
    event.preventDefault();
    event.stopPropagation();
    (event.currentTarget as HTMLElement).setPointerCapture?.(event.pointerId);
    const caixa = gradeElement?.getBoundingClientRect();
    const pesos = eixo === 'coluna' ? slide.grid.colunas : slide.grid.linhas;
    arrastoDeGrade = {
      eixo,
      indice,
      inicial: $state.snapshot(slide.grid) as Grade,
      tamanho: (eixo === 'coluna' ? caixa?.width : caixa?.height) ?? 0,
      total: pesos.reduce((soma, peso) => soma + peso, 0),
      x: event.clientX,
      y: event.clientY,
      iniciado: false,
    };
  }

  function moverArrastoDeGrade(event: PointerEvent) {
    const atual = arrastoDeGrade;
    if (!atual || !onresizegrid || !atual.tamanho) return;
    const deslocamento = atual.eixo === 'coluna' ? event.clientX - atual.x : event.clientY - atual.y;
    if (!deslocamento && !atual.iniciado) return;
    // O histórico abre no primeiro movimento real: clicar sem arrastar não cria passo.
    if (!atual.iniciado) {
      atual.iniciado = true;
      onresizegrid({ tipo: 'inicio' });
    }
    const deltaFr = (deslocamento / atual.tamanho) * atual.total;
    onresizegrid({
      tipo: 'aplicar',
      grade: redimensionarFaixas(atual.inicial, atual.eixo, atual.indice, deltaFr),
    });
  }

  function terminarArrastoDeGrade() {
    if (!arrastoDeGrade) return;
    const iniciado = arrastoDeGrade.iniciado;
    arrastoDeGrade = null;
    if (iniciado) onresizegrid?.({ tipo: 'fim' });
  }

  function ajustarDivisoriaPorTeclado(event: KeyboardEvent, eixo: EixoDaGrade, indice: number) {
    if (!onresizegrid) return;
    const chave = event.key.toLowerCase();
    if (chave === 'home' || chave === 'enter') {
      event.preventDefault();
      onresizegrid({ tipo: 'resetar', eixo, indice });
      return;
    }
    const anterior = eixo === 'coluna' ? 'arrowleft' : 'arrowup';
    const seguinte = eixo === 'coluna' ? 'arrowright' : 'arrowdown';
    if (chave !== anterior && chave !== seguinte) return;
    event.preventDefault();
    const pesos = eixo === 'coluna' ? slide.grid.colunas : slide.grid.linhas;
    const total = pesos.reduce((soma, peso) => soma + peso, 0);
    const passo = (event.shiftKey ? 0.01 : 0.03) * total * (chave === anterior ? -1 : 1);
    onresizegrid({ tipo: 'inicio' });
    onresizegrid({
      tipo: 'aplicar',
      grade: redimensionarFaixas($state.snapshot(slide.grid) as Grade, eixo, indice, passo),
    });
    onresizegrid({ tipo: 'fim' });
  }

  function igualarDivisoria(eixo: EixoDaGrade, indice: number) {
    onresizegrid?.({ tipo: 'resetar', eixo, indice });
  }

  const credit = $derived(slide.credit ?? DEFAULT_SLIDE_CREDIT);
  const labelsVisible = $derived(showLabels && !slide.semRotulos && (!sangria || sangria.rotulos));
  // eslint-disable-next-line svelte/prefer-svelte-reactivity -- cache local de deduplicação de logs, não reativo
  const conflitosFiguraLogados = new Set<string>();
  let figurasRecompostas = $state<Record<string, string>>({});

  $effect(() => {
    const chaveAcento = accent.value;
    const candidatos = slide.blocks.filter(
      (b): b is Extract<Block, { type: 'figura' }> =>
        b.type === 'figura' && temCorHarmonicaNaFigura(b.data.edicaoFigura),
    );
    if (!candidatos.length) {
      if (Object.keys(figurasRecompostas).length) figurasRecompostas = {};
      return;
    }
    let ativo = true;
    void Promise.all(
      candidatos.map(async (bloco) => {
        try {
          const url = await recompoerFiguraHarmonica(bloco.data.edicaoFigura!, chaveAcento);
          return url ? ([bloco.id, url] as const) : null;
        } catch {
          return null;
        }
      }),
    ).then((resultados) => {
      if (!ativo) return;
      const proximo: Record<string, string> = {};
      for (const item of resultados) {
        if (item) proximo[item[0]] = item[1];
      }
      figurasRecompostas = proximo;
    });
    return () => {
      ativo = false;
    };
  });

  const preset = $derived(retangulos(PRESETS[slide.layout]));
  /** Nome do tipo que o layout pronto sugere para esta área reservada. */
  function sugestaoDaVaga(vaga: Retangulo): string | undefined {
    const nome = [...preset].find(([, caixa]) => mesmaArea(caixa, vaga))?.[0];
    const tipo = nome ? TIPO_DA_VAGA[nome] : undefined;
    const chave = tipo ? CHAVE_I18N_DO_TIPO[tipo] : undefined;
    return chave ? t(`structure.type.${chave}`) : undefined;
  }
  /**
   * Áreas reservadas só existem no palco do editor: sem `onvaga` (miniatura,
   * apresentação), na sangria ou com o layout rolando, elas não são desenhadas.
   */
  const vagasVisiveis = $derived(Boolean(onvaga) && !sangria && !(rolagem && slide.grid.rolagem));
  /** As áreas reservadas, com o tipo que o layout pronto sugere para cada uma. */
  const vagas = $derived(
    vagasVisiveis ? (slide.grid.vagas ?? []).map((vaga) => ({ vaga, sugestao: sugestaoDaVaga(vaga) })) : [],
  );
  const fragments = $derived(
    presentation
      ? collectSlideFragments(
          slide,
          presentation.granularity,
          Boolean(presentation.equationMorph && presentation.mode !== 'static'),
        )
      : [],
  );
  const fragmentIndexes = $derived(
    new Map(scheduleFragments(fragments).map((fragment) => [`${fragment.blockId}:${fragment.part}`, fragment.step])),
  );

  function etapaTimeline(id: BlockId): number | undefined {
    if (!presentation || presentation.mode === 'static' || presentation.timelineInitial) return;
    const inicio = fragmentIndexes.get(`${id}:evento:0`);
    return inicio === undefined ? undefined : Math.max(0, presentation.step - inicio);
  }

  /** Passo da animação de formas: quantos dos seus cliques já aconteceram. */
  function etapaFormas(bloco: Extract<Block, { type: 'formas' }>): number {
    if (!presentation) return 0;
    if (presentation.mode === 'static') return bloco.data.passos - 1;
    return passosRevelados(bloco.id);
  }

  function passosRevelados(id: string) {
    if (!presentation || presentation.mode === 'static') return 0;
    let etapa = 0;
    while (etapa < fragmentIndexes.size) {
      const inicio = fragmentIndexes.get(`${id}:passo:${etapa + 1}`);
      if (inicio === undefined || inicio > presentation.step) break;
      etapa++;
    }
    return etapa;
  }

  /** Opções do encaixe de conteúdo (`limitarConteudo`) do bloco, no regime de altura do slide. */
  function encaixeDoBloco(block: Block) {
    return {
      // O palco da dedução já se ajusta ao bloco; o encaixe levava o zoom dele a quase zero.
      ativo: !(block.type === 'equacao' && deducaoAtiva(block.data)),
      // A rolagem de slides (padrão) solta a ALTURA: o conteúdo cresce para baixo. Na
      // largura o encaixe continua necessário — sem ele a equação longa transbordava a
      // coluna em qualquer escala, porque o fator ficava preso em 1.
      eixo: blocoCresce(block) ? ('largura' as const) : ('ambos' as const),
      escala: escalaEfetiva,
      conteudo: JSON.stringify([block, slide.contentScale, editMode, inlineEditBlock]),
    };
  }

  $effect(() => {
    if (slide.blocks.some((block) => block.type === 'figura' && block.data.tikz !== undefined))
      pedirComponente(TikzFigureLoader, 'TikzFigure');
    if (slide.blocks.some((block) => block.type === 'figura' && block.data.figuraModelo !== undefined))
      pedirComponente(TikzFigureLoader, 'TikzFigure');
    if (slide.blocks.some((block) => block.type === 'figura' && block.data.mermaid !== undefined))
      pedirComponente(MermaidFigureLoader, 'MermaidFigure');
    for (const block of slide.blocks) {
      if (block.type === 'figura' && block.data.edicaoFigura && block.data.figuraModelo) {
        const chaveConflito = `${slide.id}:${block.id}`;
        if (!conflitosFiguraLogados.has(chaveConflito)) {
          conflitosFiguraLogados.add(chaveConflito);
          registrarFigura('deck: edição raster tem prioridade sobre modelo TikZ', {
            slideId: slide.id,
            blockId: block.id,
          });
        }
      }
    }
    if (slide.blocks.some((block) => block.type === 'codigo')) pedirComponente(CodeBlockLoader, 'CodeBlock');
    if (
      presentation?.equationMorph &&
      presentation.mode !== 'static' &&
      slide.blocks.some((block) => block.type === 'texto' || block.type === 'equacao')
    )
      pedirComponente(MorphEquationLoader, 'MorphEquation');
    if (slide.blocks.some((block) => block.type === 'equacao' && block.data.grafico?.ativo === true))
      pedirComponente(EquacaoGraficoLoader, 'EquacaoGrafico');
    if (slide.blocks.some((block) => block.type === 'equacao' && block.data.heatmap?.ativo === true))
      pedirComponente(EquacaoMapaCalorLoader, 'EquacaoMapaCalor');
    if (slide.blocks.some((block) => block.type === 'equacao' && deducaoAtiva(block.data)))
      pedirComponente(DeducaoLoader, 'Deducao');
    if (slide.blocks.some(temComentariosOuAnotacoes)) pedirComponente(EquacaoAnotadaLoader, 'EquacaoAnotada');
    for (const block of slide.blocks) {
      switch (block.type) {
        case 'objeto3d':
          pedirComponente(Objeto3dLoader, 'Objeto3d');
          break;
        case 'cena3d':
          pedirComponente(Cena3dLoader, 'Cena3d');
          break;
        case 'movimento':
          if (block.data.motor === 'formas3d') pedirComponente(Cena3dLoader, 'Cena3d');
          else pedirComponente(MovimentoLoader, 'Movimento');
          break;
        case 'artigo':
          pedirComponente(ArtigoLoader, 'Artigo');
          break;
        case 'grafos':
          pedirComponente(GrafosLoader, 'Grafos');
          break;
        case 'dinamico':
          pedirComponente(FundoDinamicoLoader, 'FundoDinamico');
          break;
        case 'comparacao':
          pedirComponente(ComparacaoLoader, 'Comparacao');
          break;
        case 'dispositivo':
          pedirComponente(DispositivoLoader, 'Dispositivo');
          break;
        case 'timeline':
          pedirComponente(TimelineLoader, 'Timeline');
          break;
        case 'formas':
          pedirComponente(FormasLoader, 'Formas');
          break;
        case 'vazado':
          pedirComponente(VazadoLoader, 'Vazado');
          break;
        case 'video':
          pedirComponente(VideoBlocoLoader, 'VideoBloco');
          break;
        case 'relogio':
          pedirComponente(RelogioBlocoLoader, 'RelogioBloco');
          break;
        case 'atividade':
          pedirComponente(AtividadeBlocoLoader, 'AtividadeBloco');
          break;
        case 'figura':
          if (block.data.curvasExtraidas?.traces?.length)
            pedirComponente(GraficoCurvasPlotlyLoader, 'GraficoCurvasPlotly');
          break;
        case 'texto':
          if (autoEmbed.ativo && detectarUrlSolta(block.data.texto)?.tipo === 'video')
            pedirComponente(VideoBlocoLoader, 'VideoBloco');
          break;
      }
    }
  });

  function salvarCampoInline(element: HTMLElement) {
    const blockId = element.dataset.inlineBlock;
    const field = element.dataset.inlineField;
    // Campo compartilhado: quem grava no deck é a sessão, a partir do documento da sala.
    if (!blockId || !field || element.dataset.colab) return;
    let value = lerTextoDoCampo(element);
    if (!value.trim()) {
      value = '';
      if (element.innerHTML !== '') element.innerHTML = '';
    }
    if (value !== (element.dataset.inlineOriginal ?? '')) {
      // Perda de foco e conclusão pelo lápis podem acontecer no mesmo gesto.
      element.dataset.inlineOriginal = value;
      oninlineedit?.(slide.id, blockId, field, value);
    }
  }

  /** Salva antes de desmontar os campos, mesmo sem um evento de perda de foco. */
  export function salvarEdicaoInline() {
    colaboracao.sessao?.gravar();
    slideElement?.querySelectorAll<HTMLElement>('[data-inline-field]').forEach(salvarCampoInline);
    slideElement?.querySelectorAll('math-field').forEach((field) => field.dispatchEvent(new Event('change')));
  }

  function fragmentAttributes(blockId: string, part: string): Record<string, string | number | boolean | undefined> {
    if (!presentation) return {};
    const index = fragmentIndexes.get(`${blockId}:${part}`);
    if (index === undefined) return {};
    // Transition pieces remain available even when progressive revelation is off.
    if (presentation.mode === 'static') return { 'data-flow-fragment': '' };
    const state = index < presentation.step ? 'past' : index === presentation.step ? 'current' : 'future';
    return {
      'data-flow-fragment': '',
      'data-fragment': '',
      'data-fragment-state': state,
      'data-fragment-index': index,
      'aria-hidden': state === 'future' ? true : undefined,
    };
  }

  /** O bloco aparece neste passo da apresentação (fora dela, aparece sempre). */
  function ativoNoPasso(block: Block): boolean {
    return (
      !presentation ||
      (presentation.active !== false &&
        (presentation.mode === 'static' || fragmentAttributes(block.id, '$block')['data-fragment-state'] !== 'future'))
    );
  }

  function equationFragmentAttributes(
    blockId: string,
    fragmentKey: string,
    rowCount: number,
  ): Record<string, string | number | boolean | undefined> {
    if (!presentation || presentation.mode === 'static') return { 'data-flow-fragment': '' };
    const index = fragmentIndexes.get(`${blockId}:${fragmentKey}:0`);
    if (index === undefined) return {};
    const lastStep = Math.max(...equationStepPositions(blockId, fragmentKey, rowCount).filter(Number.isFinite));
    const state = presentation.step < index ? 'future' : presentation.step <= lastStep ? 'current' : 'past';
    return {
      'data-flow-fragment': '',
      'data-fragment': '',
      'data-fragment-state': state,
      'data-fragment-index': index,
      'data-fragment-step-count': lastStep - index + 1,
      'aria-hidden': state === 'future' ? true : undefined,
    };
  }

  function equationStepPositions(blockId: string, key: string, count: number): number[] {
    return Array.from({ length: count }, (_, index) => fragmentIndexes.get(`${blockId}:${key}:${index}`) ?? Infinity);
  }

  function textParts(text: string): string[] {
    if (!presentation || presentation.granularity.text === 'block') return [text];
    return splitText(text, presentation.granularity.text);
  }

  /** Chave do campo na sala de edição em grupo; `null` fora dela. */
  function chaveColab(blockId: BlockId, field: string): string | null {
    // Itens podem mudar de lugar sem o deck local mudar ainda.
    void colaboracao.versao;
    return colaboracao.sessao?.chave(slide.id, blockId, field) ?? null;
  }

  function ligarColab(element: HTMLElement, chave: string) {
    return colaboracao.sessao!.ligar(element, chave);
  }

  function handleTextInlineInput(blockId: BlockId, field: string, el: HTMLElement) {
    const rawText = lerTextoDoCampo(el);
    if (rawText.trim() === '' && el.innerHTML !== '') {
      el.innerHTML = '';
      return;
    }
    if (field !== 'texto') return;
    const block = blocosPorId.get(blockId);
    if (!block || block.type !== 'texto') return;

    const textoNormalizado = rawText.replace(/\u00a0/g, ' ');
    if (textoNormalizado.trim() === '/' && onslashmenu) {
      el.innerHTML = '';
      onslashmenu(blockId, el);
      return;
    }

    if (onprefixoconvert) {
      const match = detectarPrefixoBloco(textoNormalizado);
      if (match) {
        el.innerHTML = '';
        el.dataset.inlineOriginal = '';
        onprefixoconvert(blockId, match.type, match.textoLimpo);
      }
    }
  }

  function handleInlineKeydown(event: KeyboardEvent) {
    const field = event.target instanceof Element ? event.target.closest<HTMLElement>('[data-inline-field]') : null;
    if (!field) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      field.blur();
      return;
    }
    const name = field.dataset.inlineField ?? '';
    if (
      event.key === 'Enter' &&
      /^(titulo|subtitulo|valor|unidade|alt|imagem|fonte|cabecalhos\.\d+|linhas\.\d+\.\d+)$/.test(name)
    ) {
      event.preventDefault();
      field.blur();
    }
  }

  function resolverCor(valor?: string): string | undefined {
    if (!valor) return undefined;
    void accent.value;
    void tema.value;
    const vinculo = lerCorHarmonica(valor);
    if (vinculo) return palette(vinculo.tipo)[vinculo.indice]?.color ?? valor;
    return valor;
  }

  /** Cor média da imagem de fundo, medida depois que ela carrega (ver `tomDaImagem.ts`). */
  let corMediaDoFundo = $state<{ src: string; cor: string | null } | null>(null);
  $effect(() => {
    const fundo = slide.fundo;
    const src = fundo?.tipo === 'imagem' ? fundo.imagem?.trim() : undefined;
    if (!src || corMediaConhecida(src) !== undefined) return;
    let vivo = true;
    void medirCorMedia(src).then((cor) => {
      if (vivo) corMediaDoFundo = { src, cor };
    });
    return () => {
      vivo = false;
    };
  });

  const fundoSlide = $derived.by(() => {
    void accent.value;
    const f = slide.fundo;
    if (!f) return null;
    const cor = f.tipo === 'cor' ? resolverCor(f.cor) : undefined;
    const imagem = f.tipo === 'imagem' && f.imagem?.trim() ? f.imagem.trim() : undefined;
    if (!cor && !imagem) return null;
    let tone: 'dark' | 'light' | undefined;
    let medido: { tone: 'dark' | 'light'; backdrop: string } | undefined;
    if (cor) {
      const efetiva = compositeOver(cor, '#ffffff');
      const autoTone = melhorTomContraste(cor, '#ffffff');
      if (f.texto === 'claro' && contrastRatio(INK_CLARO, efetiva) >= 4.5) tone = 'dark';
      else if (f.texto === 'escuro' && contrastRatio(INK_ESCURO, efetiva) >= 4.5) tone = 'light';
      else tone = autoTone;
    } else if (imagem) {
      // Sem escolha explícita, o tom vem do que a imagem mostra (opacidade e véu inclusos);
      // enquanto ela não foi medida, vale a regra antiga.
      const media = corMediaDoFundo?.src === imagem ? corMediaDoFundo.cor : corMediaConhecida(imagem);
      if (f.texto !== 'claro' && f.texto !== 'escuro' && media)
        medido = tomDoFundo({ media, opacidade: f.opacidade, veu: f.veu });
      if (f.texto === 'claro') tone = 'dark';
      else if (f.texto === 'escuro') tone = 'light';
      else if (medido) tone = medido.tone;
      else if (f.veu?.cor === 'claro' && f.veu.intensidade >= 0.35) tone = 'light';
      else tone = 'dark';
    }
    const backdrop = cor
      ? compositeOver(cor, '#ffffff')
      : (medido?.backdrop ?? (tone === 'light' ? '#ffffff' : '#0a1218'));
    const veuIntensidade = f.veu?.intensidade ?? 0;
    const veuBg =
      veuIntensidade > 0
        ? f.veu?.cor === 'claro'
          ? `rgba(255, 255, 255, ${veuIntensidade})`
          : `rgba(10, 18, 24, ${veuIntensidade})`
        : undefined;
    return {
      cor,
      imagem,
      ajuste: f.ajuste ?? 'cover',
      focoX: (f.foco?.x ?? 0.5) * 100,
      focoY: (f.foco?.y ?? 0.5) * 100,
      opacidade: f.opacidade ?? 1,
      desfoque: f.desfoque ?? 0,
      veuBg,
      tone,
      backdrop,
    };
  });

  function appearanceStyle(block: Block): string {
    const aparencia = block.aparencia;
    if (!aparencia) return '';
    // O vínculo com o destaque fica como variável: o CSS escolhe o tom pelo fundo do bloco.
    const vinculada = (valor?: string) => (valor && lerCorHarmonica(valor) ? valor : resolverCor(valor));
    const corTexto = vinculada(aparencia.corTexto);
    const corSecundaria = vinculada(aparencia.corSecundaria);
    const corFundo = resolverCor(aparencia.corFundo);
    const borda = vinculada(aparencia.borda);
    return [
      corTexto !== undefined && `--blk-cor: ${corTexto}`,
      corSecundaria !== undefined && `--blk-secundaria: ${corSecundaria}`,
      corFundo !== undefined && `--blk-fundo: ${corFundo}`,
      borda !== undefined && `--blk-borda: ${borda}`,
      aparencia.alinhamento !== undefined && `--blk-align: ${aparencia.alinhamento}`,
      aparencia.espaco !== undefined && `--blk-espaco: ${aparencia.espaco}em`,
    ]
      .filter(Boolean)
      .join('; ');
  }

  /** Classes do bloco: as do layout pronto mais os estados de interação do slide. */
  function classesDoBloco(block: Block, visivel: boolean): string[] {
    const id = block.id;
    const classes = [BLOCK_CLASS[block.type]];
    if (temEdicaoTitulo(block)) classes.push('titulo-editado');
    if (block.aparencia?.corTexto !== undefined) classes.push('blk-has-cor');
    if (block.aparencia?.corSecundaria !== undefined) classes.push('blk-has-secundaria');
    const backdrop = fundoSlide?.backdrop ?? '#ffffff';
    let fundoEfetivo = backdrop;
    if (block.aparencia?.corFundo !== undefined) {
      classes.push('blk-has-fundo');
      const corResolvida = resolverCor(block.aparencia.corFundo);
      if (corResolvida) {
        fundoEfetivo = compositeOver(corResolvida, backdrop);
        const tom = melhorTomContraste(corResolvida, backdrop);
        classes.push(tom === 'dark' ? 'blk-bg-dark' : 'blk-bg-light');
      }
    }
    if (block.aparencia?.borda !== undefined) {
      classes.push('blk-has-borda');
      if (
        block.type === 'caixa' &&
        block.aparencia.corSecundaria === undefined &&
        block.aparencia.corTexto === undefined
      ) {
        const bordaResolvida = resolverCor(block.aparencia.borda);
        if (bordaResolvida) {
          const bordaEfetiva = compositeOver(bordaResolvida, fundoEfetivo);
          if (contrastRatio(bordaEfetiva, fundoEfetivo) < 4.5) {
            classes.push('blk-borda-baixo-contraste');
          }
        }
      }
    }
    if (block.aparencia?.alinhamento !== undefined) classes.push('blk-has-align');
    if (block.aparencia?.alinhamento === 'center') classes.push('blk-align-center');
    if (block.aparencia?.alinhamento === 'right') classes.push('blk-align-right');
    if (block.aparencia?.alinhamentoVertical !== undefined) {
      classes.push('blk-has-valign', `blk-valign-${block.aparencia.alinhamentoVertical}`);
    }
    if (block.type === 'lista') classes.push(...classesDaLista(block.data));
    if (block.aparencia?.espaco !== undefined) classes.push('blk-has-espaco');
    if (block.type === 'equacao' && (block.data.grafico?.ativo === true || block.data.heatmap?.ativo === true))
      classes.push('has-equation-visualization');
    if (block.type === 'equacao' && block.data.latex !== undefined) classes.push('latex-equation');
    // Preserva a geometria de células fora da área original; a fonte vem do slide.
    // Onde a linha acompanha o conteúdo não: medir a fonte pela célula (container de
    // tamanho) faria a linha encolher a zero.
    if (block.pos) classes.push('is-free-pos');
    if (block.pinned) classes.push('is-fixado');
    if (visivel && !sangria && !rolagem && !block.pos && !mesmaArea(areas.get(id), preset.get(id)))
      classes.push('swapped-position');
    if (swap?.source === id) classes.push('swap-source');
    if (swap?.target === id) classes.push('swap-target');
    if (highlight === id) classes.push('is-highlighted');
    if (selecionadosNoPalco.includes(id)) classes.push('selecionado-no-palco');
    else if (selected === id) classes.push('is-selected');
    if (onblockselect && !swap && !editingBlock(block.id)) classes.push('is-selectable');
    if (dragging === id) classes.push('is-dragging');
    if (flashing === id) classes.push('is-flashing');
    return classes;
  }

  /** Posição inline do bloco: coordenadas absolutas em `%` quando `block.pos` está definido, ou área na grade. */
  function estiloPosicaoDoBloco(block: Block, sempreGrade = false): string {
    if (block.pos && !sangria) {
      const [x, y, w, h] = block.pos;
      const alturaFixa = [
        'figura',
        'dinamico',
        'vazado',
        'video',
        'cena3d',
        'artigo',
        'objeto3d',
        'grafos',
        'formas',
        'dispositivo',
      ].includes(block.type);
      const regraAltura =
        alturaFixa || !contentScale.conteudoPodePassar ? `height: ${h}%; min-height: 0` : `min-height: ${h}%`;
      return `position: absolute; grid-area: auto; left: ${x}%; top: ${y}%; width: ${w}%; ${regraAltura}; z-index: var(--layer-stage-timer)`;
    }
    return !sangria || sempreGrade ? `grid-area: ${block.id}` : '';
  }

  /** Estilo inline do bloco: área na grade ou posição livre, aparência, título e formatação da equação. */
  function estiloDoBloco(block: Block): string {
    const formatoEquacao = block.type === 'equacao' ? equationFormatting(block.data, block.aparencia) : null;
    // O canvas de anotações também empilha a expressão e a legenda no eixo vertical.
    const equacaoEmColuna =
      slide.layout === 'coluna' || rolagem || editMode || inlineEditBlock !== null || temComentariosOuAnotacoes(block);
    const equationAlignment =
      formatoEquacao &&
      block.type === 'equacao' &&
      block.data.grafico?.ativo !== true &&
      block.data.heatmap?.ativo !== true
        ? `justify-content:${equacaoEmColuna ? formatoEquacao.posicaoVertical : formatoEquacao.posicao};align-items:${equacaoEmColuna ? 'stretch' : formatoEquacao.posicaoVertical};text-align:${formatoEquacao.alinhamento}`
        : '';
    return [
      estiloPosicaoDoBloco(block),
      appearanceStyle(block),
      estiloTitulo(block),
      equationAlignment,
      block.type === 'lista' ? estiloDaLista(block.data) : '',
    ]
      .filter(Boolean)
      .join('; ');
  }

  function blockAttributes(block: Block) {
    const id = block.id;
    const visible = sangria?.id === id || temArea(block);
    const classes = classesDoBloco(block, visible);
    // Captura a troca deste render: um pointerout pode chegar depois que o modo desligou.
    const view = visible ? swap : null;
    const fragment = fragmentAttributes(id, '$block');
    if (fragment['data-fragment'] !== undefined) classes.push('nuwell-fragment');
    const tipoComGrupo =
      block.type === 'comparacao' ||
      block.type === 'dinamico' ||
      block.type === 'dispositivo' ||
      block.type === 'objeto3d';
    return {
      class: classes.join(' '),
      style: estiloDoBloco(block),
      hidden: !visible,
      inert: ajustandoDivisorias || undefined,
      'data-block': id,
      'data-block-type': block.type,
      ...(block.abreEspaco && { 'data-abre-espaco': '' }),
      ...(block.type === 'titulo' && block.data.descricao && { 'aria-description': block.data.descricao }),
      ...(block.aparencia && { 'data-aparencia': '' }),
      ...(block.type === 'titulo' && block.data.semSubtitulo && { 'data-sem-subtitulo': '' }),
      ...fragment,
      ...(view && {
        tabindex: 0,
        role: 'button',
        'aria-label': `Trocar posição: ${swapLabel(block)}`,
        'aria-pressed': view.source === id,
        onclick: (event: MouseEvent) => view.onchoose(id, event.currentTarget as HTMLElement),
        onkeydown: (event: KeyboardEvent) => {
          if (event.key !== 'Enter' && event.key !== ' ') return;
          event.preventDefault();
          view.onchoose(id, event.currentTarget as HTMLElement);
        },
        onpointerover: () => view.onindicate(id),
        onfocusin: () => view.onindicate(id),
        onpointerout: (event: PointerEvent) => {
          const element = event.currentTarget as HTMLElement;
          if (!element.contains(event.relatedTarget as Node | null) && !element.contains(document.activeElement))
            view.onrelease(id);
        },
        onfocusout: (event: FocusEvent) => {
          const element = event.currentTarget as HTMLElement;
          if (!element.contains(event.relatedTarget as Node | null) && !element.matches(':hover')) view.onrelease(id);
        },
      }),
      ...(!view &&
        !editingBlock(block.id) &&
        !selecaoExperimental &&
        onblockselect && {
          role: tipoComGrupo && selected === id ? 'group' : 'button',
          tabindex: 0,
          'aria-label': `Selecionar bloco: ${swapLabel(block)}`,
          onclick: () => onblockselect(slide.id, id),
          ...(onblockedit && {
            ondblclick: (event: MouseEvent) => {
              if (
                (event.target as Element).closest('button, a, input, textarea, select, math-field, [contenteditable]')
              )
                return;
              event.preventDefault();
              onblockedit(slide.id, id);
            },
          }),
          onkeydown: (event: KeyboardEvent) => {
            if (event.key !== 'Enter' && event.key !== ' ') return;
            event.preventDefault();
            onblockselect(slide.id, id);
          },
        }),
    };
  }
</script>

{#snippet quadroSubstituirImagem(block: Block)}
  <!-- Quadro de wireframe: o estúdio da figura rasteriza este SVG como imagem de partida. -->
  <svg
    class="figure-placeholder-frame"
    data-figure-placeholder
    viewBox="0 0 160 100"
    preserveAspectRatio="none"
    aria-hidden="true"
  >
    <rect x="0.5" y="0.5" width="159" height="99" /><path d="M0 0 160 100M160 0 0 100" />
  </svg>
  {#if onblockconfigure}
    <button
      type="button"
      class="figure-placeholder-badge"
      onclick={(event) => {
        event.stopPropagation();
        onblockconfigure?.(slide.id, block.id);
      }}
    >
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <rect x="3" y="4" width="18" height="16" rx="2" /><circle cx="9" cy="10" r="1.6" /><path
          d="m4 18 5-5 3 3 3-3 5 5"
        />
      </svg>{idioma.atual === 'pt-BR' ? 'Substituir imagem' : 'Replace image'}
    </button>
  {:else}
    <span class="figure-placeholder-badge">
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <rect x="3" y="4" width="18" height="16" rx="2" /><circle cx="9" cy="10" r="1.6" /><path
          d="m4 18 5-5 3 3 3-3 5 5"
        />
      </svg>{idioma.atual === 'pt-BR' ? 'Substituir imagem' : 'Replace image'}
    </span>
  {/if}
{/snippet}

{#snippet textField(blockId: BlockId, field: string, value: string, hyphenate = true)}
  {@const cleanValue = value.trim() ? value : ''}
  {@const chave = editingBlock(blockId) ? chaveColab(blockId, field) : null}
  {#if chave}{#key chave}<span
        class="inline-content-field"
        style="white-space: pre-wrap"
        contenteditable="true"
        role="textbox"
        tabindex="0"
        aria-label={`Editar ${field}`}
        data-inline-block={blockId}
        data-inline-field={field}
        data-colab={chave}
        spellcheck="false"
        onkeydown={handleInlineKeydown}
        use:ligarColab={chave}
      ></span>{/key}
  {:else if editingBlock(blockId)}{#key cleanValue}<span
        class="inline-content-field"
        contenteditable="true"
        role="textbox"
        tabindex="0"
        aria-label={`Editar ${field}`}
        data-inline-block={blockId}
        data-inline-field={field}
        data-inline-original={cleanValue}
        spellcheck="false"
        oninput={(event) => handleTextInlineInput(blockId, field, event.currentTarget)}
        onkeydown={handleInlineKeydown}
      >
        <!-- eslint-disable svelte/no-at-html-tags -- texto escapado por textoParaHtmlEditavel -->{@html textoParaHtmlEditavel(
          cleanValue,
        )}<!-- eslint-enable svelte/no-at-html-tags -->
      </span>{/key}
  {:else}<span><MathText text={value} {hyphenate} /></span>{/if}
{/snippet}

{#snippet fragmentText(blockId: string, key: string, text: string)}{#each textParts(text) as part, index (index)}<span
      class="nuwell-fragment-part"
      {...fragmentAttributes(blockId, `${key}:${index}`)}
    >
      <MathText text={part} hyphenate />
    </span>{/each}{/snippet}

<div
  bind:this={slideElement}
  class="deck-slide slide-surface {className}"
  class:square={slide.square}
  class:swap-mode={Boolean(swap)}
  class:content-edit-mode={editMode || inlineEditBlock !== null}
  class:has-dragging={Boolean(dragging)}
  data-sangria={sangria ? sangria.id : undefined}
  data-has-references={Boolean(slide.referencias?.length) || undefined}
  data-layout={slide.layout}
  data-spacing={slide.aparencia?.espaco === undefined ? slide.spacing : undefined}
  data-labels-hidden={!labelsVisible || undefined}
  data-slide-bg-tone={fundoSlide?.tone}
  style:background-color={fundoSlide?.cor}
  style:--slide-bg-papel={fundoSlide?.cor}
  style:--deck-slide-content-scale={slide.contentScale ?? 1}
  style:--deck-radius-base={`${editor.raioBlocos}cqw`}
  style:--deck-gap-base={`${slide.aparencia?.espaco ?? (slide.spacing === 'normal' ? 0.7 : editor.espacoBlocos)}cqw`}
  style:--deck-margin-base={`${slide.aparencia?.margem ?? editor.margemSlide}cqw`}
  data-presentation-mode={presentation?.mode === 'grow' ? 'reveal' : presentation?.mode}
  data-appear-style={presentation?.appearStyle}
  data-spotlight-style={presentation?.spotlightStyle}
  style:--fragment-duration={`${220 / (presentation?.speed ?? 1)}ms`}
  style:--fragment-flash-duration={`${900 / (presentation?.speed ?? 1)}ms`}
  aria-hidden={ariaHidden ? 'true' : undefined}
  aria-label={unlabelled ? undefined : `Slide: ${titleText(slide)}`}
>
  {#if fundoSlide?.imagem}
    <div class="deck-slide-bg" aria-hidden="true">
      <img
        src={fundoSlide.imagem}
        alt=""
        loading={imageLoading}
        decoding="async"
        style:object-fit={fundoSlide.ajuste}
        style:object-position={`${fundoSlide.focoX}% ${fundoSlide.focoY}%`}
        style:opacity={fundoSlide.opacidade}
        style:filter={fundoSlide.desfoque > 0 ? `blur(${fundoSlide.desfoque}px)` : undefined}
        style:transform={fundoSlide.desfoque > 0 ? 'scale(1.06)' : undefined}
      />
      {#if fundoSlide.veuBg}<div class="deck-slide-scrim" style:background={fundoSlide.veuBg}></div>{/if}
    </div>
  {/if}
  <div class="deck-board">
    {#if labelsVisible}<div class="deck-header" use:loading={{ wait: ['fonts'], mode: 'content', enabled: skeleton }}>
        <span><MathText text={slide.category} hyphenate /></span><span>{slide.number}</span>
      </div>{/if}
    <div
      class="deck-content"
      bind:this={gradeElement}
      use:abrirEspaco={{
        ativo:
          presentation?.mode === 'grow' || (presentation?.mode === 'reveal' && slide.blocks.some((b) => b.abreEspaco)),
        duracao: 700 / (presentation?.speed ?? 1),
      }}
      data-ajustando-divisorias={ajustandoDivisorias || undefined}
      data-linhas-automaticas={linhasAutomaticas || undefined}
      data-rolagem={rolagem ? '' : undefined}
      data-altura-fixa={!rolagem ? '' : undefined}
      style:grid-template-columns={grid.columns}
      style:grid-template-rows={grid.rows}
      style:grid-template-areas={grid.areas}
      onfocusout={(event) => {
        const element =
          event.target instanceof Element ? event.target.closest<HTMLElement>('[data-inline-field]') : null;
        if (
          !element ||
          (!editMode && element.dataset.inlineBlock !== inlineEditBlock) ||
          element.contains(event.relatedTarget as Node | null) ||
          (event.relatedTarget instanceof Element && event.relatedTarget.closest('[data-inline-color-bar]'))
        )
          return;
        const nextField =
          event.relatedTarget instanceof Element
            ? event.relatedTarget.closest<HTMLElement>('[data-inline-field]')
            : null;
        if (!editMode && nextField?.dataset.inlineBlock === inlineEditBlock) return;
        salvarCampoInline(element);
      }}
      use:loading={{ wait: ['fonts'], mode: 'content', enabled: skeleton }}
    >
      {#snippet renderBloco(block: Block)}
        {@const blockGranularity = presentation?.granularity}
        {@const blockEditing = editingBlock(block.id)}
        {#if blockPreview && block.id === previewBlockId}
          <section
            {...blockAttributes(block)}
            use:limitarConteudo={{
              ativo:
                !blocoCresce(block) &&
                !sangria &&
                block.type !== 'timeline' &&
                block.type !== 'vazado' &&
                block.type !== 'comparacao' &&
                block.type !== 'dinamico' &&
                block.type !== 'dispositivo' &&
                block.type !== 'objeto3d',
              escala: escalaEfetiva,
              conteudo: JSON.stringify([block, slide.contentScale, editMode, inlineEditBlock]),
            }}
            class:has-studio-preview={true}
          >
            {@render blockPreview()}
          </section>
        {:else if block.type === 'titulo'}
          <section {...blockAttributes(block)} use:limitarConteudo={encaixeDoBloco(block)}>
            <h1 {...fragmentAttributes(block.id, 'title:0')}>
              <RenderTitulo
                text={block.data.titulo}
                marks={block.data.formatacao?.titulo}
                editable={blockEditing}
                blockId={block.id}
                field="titulo"
                chaveColab={blockEditing ? chaveColab(block.id, 'titulo') : null}
                {ligarColab}
              />
            </h1>
            <p {...fragmentAttributes(block.id, 'subtitle:0')}>
              <RenderTitulo
                text={block.data.subtitulo}
                marks={block.data.formatacao?.subtitulo}
                editable={blockEditing}
                blockId={block.id}
                field="subtitulo"
                chaveColab={blockEditing ? chaveColab(block.id, 'subtitulo') : null}
                {ligarColab}
              />
            </p>
          </section>
        {:else if block.type === 'texto'}
          {@const urlEmbutida = !blockEditing && autoEmbed.ativo ? detectarUrlSolta(block.data.texto) : null}
          {@const morphSegments =
            !urlEmbutida && presentation && presentation.mode !== 'static'
              ? textMorphSegments(block.data.texto, presentation.granularity.text)
              : []}
          {@const hasMorphEquation = morphSegments.some((segment) => segment.type === 'equation')}
          <section
            {...blockAttributes(block)}
            use:limitarConteudo={{
              ativo: !blocoCresce(block) && !urlEmbutida,
              escala: escalaEfetiva,
              conteudo: JSON.stringify([block, slide.contentScale, editMode, inlineEditBlock, Boolean(urlEmbutida)]),
            }}
            class:has-equation-morph={hasMorphEquation}
            class:has-auto-embed={Boolean(urlEmbutida)}
            class:is-negrito={Boolean(block.data.negrito)}
            class:is-italico={Boolean(block.data.italico)}
          >
            {#if urlEmbutida?.tipo === 'imagem'}
              <figure class="auto-embed-figura">
                <img src={urlEmbutida.url} alt={urlEmbutida.alt} loading={imageLoading} decoding="async" />
              </figure>
            {:else if urlEmbutida?.tipo === 'video'}
              {#if VideoBlocoLoader.componente}{@const VideoBloco = VideoBlocoLoader.componente}
                <VideoBloco dados={{ url: urlEmbutida.url }} editavel={false} idioma={idioma.atual} />
              {/if}
            {:else if presentation && hasMorphEquation}
              {#each groupTextMorphSegments(morphSegments) as segment (segment.key)}
                {#if segment.type === 'equation'}
                  {#if presentation.equationMorph && fragmentIndexes.has(`${block.id}:${segment.key}:0`) && MorphEquationLoader.componente}{@const MorphEquation =
                      MorphEquationLoader.componente}{@const startStep =
                      fragmentIndexes.get(`${block.id}:${segment.key}:0`) ?? 0}
                    <div
                      class="math-display equation-morph-fragment"
                      {...equationFragmentAttributes(block.id, segment.key, segment.rows.length)}
                    >
                      <MorphEquation
                        rows={segment.rows}
                        staticLatex={segment.latex}
                        {startStep}
                        stepPositions={equationStepPositions(block.id, segment.key, segment.rows.length)}
                        currentStep={presentation.step}
                        mode={presentation.mode}
                        style={presentation.equationMorphStyle ?? 'fade'}
                        completionView={presentation.equationMorphCompletionView ?? 'last'}
                        speedFactor={1 / (presentation.speed ?? 1)}
                      />
                    </div>
                  {:else}<AlignedEquation
                      rows={segment.rows}
                      attributes={(rowIndex) => fragmentAttributes(block.id, `${segment.key}:${rowIndex}`)}
                    />{/if}
                {:else}
                  <p>
                    {#each segment.segments as part (part.key)}<span
                        class="nuwell-fragment-part"
                        {...fragmentAttributes(block.id, part.key)}
                      >
                        <MathText text={part.text} hyphenate />
                      </span>{/each}
                  </p>
                {/if}
              {/each}
            {:else}
              <p>
                {#if presentation && !blockEditing}{@render fragmentText(
                    block.id,
                    'text',
                    block.data.texto,
                  )}{:else}{@render textField(block.id, 'texto', block.data.texto)}{/if}
              </p>
            {/if}
          </section>
        {:else if block.type === 'indicador'}
          {@const numeroIndicador = Number(String(block.data.valor ?? '').replace(',', '.'))}
          {@const valorFormatado =
            !blockEditing &&
            Number.isFinite(numeroIndicador) &&
            String(block.data.valor ?? '').trim() !== '' &&
            (block.data.casasDecimais !== undefined || block.data.separador !== undefined)
              ? numeroIndicador.toLocaleString(block.data.separador === 'dot-comma' ? 'pt-BR' : 'en-US', {
                  minimumFractionDigits: block.data.casasDecimais ?? 0,
                  maximumFractionDigits: block.data.casasDecimais ?? 4,
                })
              : block.data.valor}
          {@const temProgresso =
            (block.data.minimo !== undefined || block.data.maximo !== undefined) &&
            Number.isFinite(numeroIndicador) &&
            String(block.data.valor ?? '').trim() !== ''}
          {@const progressoMin = block.data.minimo ?? 0}
          {@const progressoMax = block.data.maximo ?? 100}
          {@const progressoPct =
            temProgresso && progressoMax > progressoMin
              ? Math.max(0, Math.min(100, ((numeroIndicador - progressoMin) / (progressoMax - progressoMin)) * 100))
              : 0}
          <section {...blockAttributes(block)} use:limitarConteudo={encaixeDoBloco(block)}>
            <strong {...fragmentAttributes(block.id, 'value:0')}>
              {#if block.data.posicaoUnidade === 'before'}
                <span class="metric-unit">{@render textField(block.id, 'unidade', block.data.unidade)}</span><span
                  class="metric-value"
                >
                  {@render textField(block.id, 'valor', valorFormatado)}
                </span>
              {:else}
                <span class="metric-value">{@render textField(block.id, 'valor', valorFormatado)}</span><span
                  class="metric-unit"
                >
                  {@render textField(block.id, 'unidade', block.data.unidade)}
                </span>
              {/if}
            </strong>
            {#if temProgresso}
              <div
                class="metric-progress"
                role="progressbar"
                aria-valuemin={progressoMin}
                aria-valuemax={progressoMax}
                aria-valuenow={numeroIndicador}
              >
                <span style:width={`${progressoPct}%`}></span>
              </div>
            {/if}
            <p {...fragmentAttributes(block.id, 'legend:0')}>
              {@render textField(block.id, 'legenda', block.data.legenda)}
            </p>
          </section>
        {:else if block.type === 'timeline'}
          {@const trecho = trechoTimeline(block)}
          {@const etapa = etapaTimeline(block.id)}
          {@const inteira = trecho && block.data.visaoLinha === 'inteira'}
          {@const fixado =
            eventoTimeline === undefined
              ? undefined
              : Math.min(eventoTimeline, Math.max(0, block.data.eventos.length - 1))}
          {@const posicao = fixado ?? etapa}
          <section {...blockAttributes(block)} data-timeline-grow={blocoCresce(block) || undefined}>
            {#if temArea(block) && TimelineLoader.componente}{@const Timeline = TimelineLoader.componente}
              <Timeline
                dados={inteira
                  ? {
                      ...block.data,
                      eventos: trecho.eventos,
                      destaque: trecho.trecho.inicio + (block.data.destaque ?? 0),
                      revelacao: 'foco',
                    }
                  : block.data}
                {projeto}
                etapa={inteira && posicao !== undefined
                  ? trecho.trecho.inicio + Math.min(posicao, Math.max(0, block.data.eventos.length - 1))
                  : posicao}
                selecionado={fixado === undefined ? undefined : (inteira ? trecho.trecho.inicio : 0) + fixado}
                anterior={!inteira && trecho?.anterior
                  ? { data: trecho.anterior.bloco.data.eventos.at(-1)?.quando }
                  : undefined}
                seguinte={!inteira && trecho?.seguinte
                  ? { data: trecho.seguinte.bloco.data.eventos[0]?.quando }
                  : undefined}
                estatico={ariaHidden ||
                  Boolean(swap) ||
                  (presentation
                    ? presentation.mode === 'static' || presentation.active === false
                    : Boolean(onblockselect) && selected !== block.id)}
                animar={Boolean(presentation && presentation.active !== false && presentation.mode !== 'static')}
                idioma={idioma.atual}
              />
            {/if}
          </section>
        {:else if block.type === 'formas'}
          <section {...blockAttributes(block)}>
            {#if temArea(block) && FormasLoader.componente}{@const Formas = FormasLoader.componente}
              <Formas
                dados={block.data}
                etapa={etapaFormas(block)}
                animar={Boolean(
                  presentation && presentation.active !== false && presentation.mode !== 'static' && !swap,
                )}
              />
            {/if}
          </section>
        {:else if block.type === 'movimento'}
          <section {...blockAttributes(block)}>
            {#if temArea(block)}
              {#if block.data.motor === 'formas3d'}
                {#if Cena3dLoader.componente}{@const Cena3d = Cena3dLoader.componente}
                  <Cena3d
                    dados={compilarMovimento3d(block.data)}
                    {projeto}
                    etapa={Math.max(0, Math.min(block.data.passos - 1, passosRevelados(block.id)))}
                    estatico={ariaHidden ||
                      Boolean(swap) ||
                      Boolean(presentation && (presentation.mode === 'static' || presentation.active === false))}
                    apresentacao={Boolean(
                      presentation && presentation.active !== false && presentation.mode !== 'static' && !swap,
                    )}
                  />
                {/if}
              {:else if MovimentoLoader.componente}{@const Movimento = MovimentoLoader.componente}
                <Movimento
                  dados={block.data}
                  controles={!ariaHidden && !swap && presentation?.mode !== 'static'}
                  etapa={Math.max(0, Math.min(block.data.passos - 1, passosRevelados(block.id)))}
                  animar={Boolean(
                    presentation && presentation.active !== false && presentation.mode !== 'static' && !swap,
                  )}
                />
              {/if}
            {/if}
          </section>
        {:else if block.type === 'grafos'}
          <section {...blockAttributes(block)}>
            {#if temArea(block) && GrafosLoader.componente}{@const Grafos = GrafosLoader.componente}
              <Grafos
                dados={block.data}
                {projeto}
                etapa={block.data.passo + (block.data.porEtapas ? passosRevelados(block.id) : 0)}
                estatico={ariaHidden ||
                  Boolean(swap) ||
                  Boolean(presentation && (presentation.mode === 'static' || presentation.active === false))}
                apresentacao={Boolean(
                  presentation && presentation.active !== false && presentation.mode !== 'static' && !swap,
                )}
                ativo={!ariaHidden && !swap && (!presentation || presentation.active !== false)}
              />
            {/if}
          </section>
        {:else if block.type === 'cena3d'}
          <section {...blockAttributes(block)} data-cena3d-grow={blocoCresce(block) || undefined}>
            {#if temArea(block) && Cena3dLoader.componente}{@const Cena3d = Cena3dLoader.componente}
              <Cena3d
                dados={block.data}
                {projeto}
                etapa={block.data.etapa + (block.data.porEtapas ? passosRevelados(block.id) : 0)}
                estatico={ariaHidden ||
                  Boolean(swap) ||
                  Boolean(presentation && (presentation.mode === 'static' || presentation.active === false))}
                apresentacao={Boolean(
                  presentation && presentation.active !== false && presentation.mode !== 'static' && !swap,
                )}
                ativo={!ariaHidden && !swap && (!presentation || presentation.active !== false)}
              />
            {/if}
          </section>
        {:else if block.type === 'artigo'}
          <section {...blockAttributes(block)} data-artigo-grow={blocoCresce(block) || undefined}>
            {#if temArea(block) && ArtigoLoader.componente}{@const Artigo = ArtigoLoader.componente}
              <Artigo
                dados={block.data}
                {projeto}
                {imageLoading}
                etapa={block.data.passoInicial +
                  (block.data.porEtapas ? (etapaArtigo ?? passosRevelados(block.id)) : 0)}
                estatico={ariaHidden ||
                  Boolean(swap) ||
                  Boolean(presentation && (presentation.mode === 'static' || presentation.active === false))}
                apresentacao={Boolean(
                  presentation && presentation.active !== false && presentation.mode !== 'static' && !swap,
                )}
                ativo={!ariaHidden && !swap && (!presentation || presentation.active !== false)}
              />
            {/if}
          </section>
        {:else if block.type === 'video'}
          <section {...blockAttributes(block)}>
            {#if VideoBlocoLoader.componente}{@const VideoBloco = VideoBlocoLoader.componente}
              <VideoBloco
                dados={block.data}
                {projeto}
                editavel={!presentation && !ariaHidden && !swap}
                cresce={blocoCresce(block)}
                idioma={idioma.atual}
                onatualizar={(proximo) => {
                  const alvo = slide.blocks.find((b) => b.id === block.id && b.type === 'video');
                  if (alvo && alvo.type === 'video') alvo.data = proximo;
                }}
              />
            {/if}
          </section>
        {:else if block.type === 'relogio'}
          <section {...blockAttributes(block)}>
            {#if RelogioBlocoLoader.componente}{@const RelogioBloco = RelogioBlocoLoader.componente}
              <RelogioBloco
                dados={block.data}
                interativo={!ariaHidden && !swap}
                idioma={idioma.atual}
                cresce={blocoCresce(block)}
              />
            {/if}
          </section>
        {:else if block.type === 'comparacao'}
          <section {...blockAttributes(block)} data-comparison-grow={blocoCresce(block) || undefined}>
            {#if temArea(block) && ComparacaoLoader.componente}{@const Comparacao =
                ComparacaoLoader.componente}<Comparacao
                dados={block.data}
                {projeto}
                {imageLoading}
                idioma={idioma.atual}
                chave={`${slide.id}:${block.id}`}
                interativo={Boolean(presentation)}
                ativo={ativoNoPasso(block)}
                exploravel={!presentation &&
                  !ariaHidden &&
                  !swap &&
                  !editMode &&
                  (!onblockselect || selected === block.id)}
              />{/if}
          </section>
        {:else if block.type === 'vazado'}
          <section {...blockAttributes(block)}>
            {#if temArea(block) && VazadoLoader.componente}{@const Vazado = VazadoLoader.componente}<Vazado
                dados={block.data}
                {projeto}
                {imageLoading}
                apresentacaoAtiva={Boolean(
                  presentation &&
                  presentation.active !== false &&
                  (presentation.mode === 'static' ||
                    fragmentAttributes(block.id, '$block')['data-fragment-state'] !== 'future'),
                )}
              />{/if}
          </section>
        {:else if block.type === 'objeto3d'}
          <section {...blockAttributes(block)} data-object3d-grow={blocoCresce(block) || undefined}>
            {#if temArea(block) && Objeto3dLoader.componente}{@const Objeto3d = Objeto3dLoader.componente}<Objeto3d
                dados={block.data}
                {projeto}
                estatico={ariaHidden ||
                  Boolean(swap) ||
                  (!presentation && Boolean(onblockselect) && selected !== block.id)}
                apresentacao={Boolean(presentation)}
                ativo={ativoNoPasso(block)}
                onchange={!presentation && !ariaHidden && !swap ? gravarObjeto3d(slide.id, block.id) : undefined}
                onconfigurar={onblockconfigure ? () => onblockconfigure?.(slide.id, block.id) : undefined}
                oncatalogos={onblockconfigure ? () => onblockconfigure?.(slide.id, block.id, true) : undefined}
              />{/if}
          </section>
        {:else if block.type === 'dispositivo'}
          <section {...blockAttributes(block)} data-device-grow={blocoCresce(block) || undefined}>
            {#if temArea(block) && DispositivoLoader.componente}{@const Dispositivo =
                DispositivoLoader.componente}<Dispositivo
                dados={block.data}
                {projeto}
                estatico={ariaHidden || Boolean(swap) || (!presentation && selected !== block.id)}
                apresentacao={Boolean(presentation)}
                ativo={ativoNoPasso(block)}
              />{/if}
          </section>
        {:else if block.type === 'atividade'}
          {@const progressoDaAtividade =
            liveActivityStore.activeProgress?.activity.slideId === `${slide.id}:${block.id}`
              ? liveActivityStore.activeProgress
              : null}
          <section
            {...blockAttributes(block)}
            use:limitarConteudo={{
              ativo: !blocoCresce(block),
              escala: escalaEfetiva,
              conteudo: JSON.stringify([block, slide.contentScale, editMode, progressoDaAtividade?.summary]),
            }}
          >
            {#if temArea(block) && AtividadeBlocoLoader.componente}{@const AtividadeBloco =
                AtividadeBlocoLoader.componente}
              <AtividadeBloco
                dados={block.data}
                progresso={progressoDaAtividade}
                revelarCorreta={false}
                permitirAlternarGabarito={!presentation && !ariaHidden && !swap}
                vinculados={block.data.referencias?.length ?? 0}
                idioma={idioma.atual}
                interativo={Boolean(onstartactivity) &&
                  !ariaHidden &&
                  !swap &&
                  !editMode &&
                  (!presentation || presentation.active !== false)}
                oniniciar={() => onstartactivity?.(slide.id, block)}
                onencerrar={() => onendactivity?.()}
                onmonitor={() => liveActivityStore.alternarMonitor()}
                monitorVisivel={!liveActivityStore.monitorOculto}
              />
            {/if}
          </section>
        {:else if block.type === 'dinamico'}
          <section {...blockAttributes(block)}>
            {#if temArea(block) && FundoDinamicoLoader.componente}{@const FundoDinamico =
                FundoDinamicoLoader.componente}{#snippet campoDinamico(
                field: 'titulo' | 'subtitulo',
                valor: string,
              )}{@render textField(block.id, field, valor, false)}{/snippet}
              <FundoDinamico
                dados={block.data}
                animar={presentation
                  ? ativoNoPasso(block) &&
                    (block.data.animarSemFoco !== false ||
                      fragmentAttributes(block.id, '$block')['data-fragment-state'] !== 'past')
                  : animarBlocos}
                idioma={idioma.atual}
                campo={blockEditing ? campoDinamico : undefined}
              />{/if}
          </section>
        {:else if block.type === 'figura'}
          {@const geometry = figureGeometry(block.data.opcoesLatex)}
          {@const temFiguraTikz = block.data.tikz !== undefined || block.data.figuraModelo !== undefined}
          {@const temFiguraMermaid =
            block.data.mermaid !== undefined &&
            block.data.figuraModelo === undefined &&
            !(block.data.tikz ?? '').trim()}
          {@const renderizarMermaid = temFiguraMermaid && !block.data.edicaoFigura}
          {@const renderizarTikz = temFiguraTikz && !renderizarMermaid && !block.data.edicaoFigura}
          {@const semImagem = !renderizarTikz && !renderizarMermaid && !block.data.imagem.trim()}
          {@const fonte = block.data.fonte ?? ''}
          {@const estiloLegenda = estiloDaLegenda(block.data)}
          {@const legendaLigada = estiloLegenda !== 'nenhuma'}
          {@const legendaAbaixo = estiloLegenda === 'academica' || estiloLegenda === 'simples'}
          {@const temLegenda = legendaLigada && Boolean(block.data.legenda.trim() || fonte.trim())}
          {@const crescerFigura = alturaAcompanha && !block.pos}
          {@const estiloDoQuadro = crescerFigura
            ? geometry.wrapperStyle.replace('height:100%', 'height:auto')
            : legendaAbaixo
              ? geometry.wrapperStyle.replace(/;?height:100%/, '')
              : geometry.wrapperStyle}
          {@const escalaFigura = block.data.escalaImagem ?? 1}
          {@const estiloDoQuadroVetor =
            escalaFigura !== 1
              ? [estiloDoQuadro, `transform:scale(${escalaFigura})`, 'transform-origin:center center']
                  .filter(Boolean)
                  .join(';')
              : estiloDoQuadro}
          <figure
            {...blockAttributes(block)}
            data-legenda={estiloLegenda}
            data-alinha-x={block.aparencia?.alinhamento}
            data-alinha-y={block.aparencia?.alinhamentoVertical}
            data-posicao-legenda={block.data.posicaoLegenda}
            data-fundo-legenda={block.data.fundoLegenda}
            data-rotulo-legenda={block.data.rotuloLegenda || undefined}
            use:limitarConteudo={{
              ativo: !rolagem && !sangria,
              escala: escalaEfetiva,
              conteudo: [
                block.data.imagem,
                block.data.edicaoFigura?.pixels,
                block.data.opcoesLatex,
                block.data.tikz,
                block.data.figuraModelo,
                block.data.mermaid,
                block.data.curvasExtraidas,
                block.data.legenda,
                fonte,
                estiloLegenda,
                block.data.posicaoLegenda,
                block.data.escalaImagem,
                appearanceStyle(block),
                slide.contentScale,
                blockEditing,
              ],
            }}
            style={[estiloPosicaoDoBloco(block, true), appearanceStyle(block), geometry.angle ? 'overflow:visible' : '']
              .filter(Boolean)
              .join(';')}
            data-media-grow={crescerFigura || undefined}
            data-graphics-clip={geometry.clip || undefined}
            use:loading={{ wait: ['images'], key: block.data.imagem, enabled: skeleton && !renderizarTikz }}
          >
            {#if renderizarMermaid}
              <div
                class="figure-media"
                style={estiloDoQuadroVetor}
                data-mermaid-pendente="true"
                {...fragmentAttributes(block.id, 'image:0')}
                use:skeletonAction={skeleton && !MermaidFigureLoader.componente}
              >
                {#if MermaidFigureLoader.componente}{@const MermaidFigure = MermaidFigureLoader.componente}
                  <MermaidFigure
                    source={block.data.mermaid ?? ''}
                    editable={false}
                    compact
                    allowGrow={crescerFigura}
                    {skeleton}
                    label={block.data.alt || 'Diagrama Mermaid'}
                  />
                {/if}
              </div>
            {:else if renderizarTikz}
              <div
                class="figure-media"
                style={estiloDoQuadroVetor}
                data-tikz-pendente={renderizarTikz ? 'true' : undefined}
                {...fragmentAttributes(block.id, 'image:0')}
                use:skeletonAction={skeleton && !TikzFigureLoader.componente}
              >
                {#if TikzFigureLoader.componente}{@const TikzFigure = TikzFigureLoader.componente}
                  <TikzFigure
                    source={block.data.tikz ?? ''}
                    modelo={block.data.figuraModelo}
                    motor={block.data.tikzMotor ?? 'auto'}
                    libraries={block.data.tikzBibliotecas ?? []}
                    opcoesLatex={block.data.opcoesLatex}
                    etapa={presentation && presentation.active !== false && presentation.mode !== 'static' && !swap
                      ? passosRevelados(block.id)
                      : undefined}
                    atributosDaEtapa={(n) => fragmentAttributes(block.id, `passo:${n}`)}
                    interactive={(Boolean(presentation) || (Boolean(onblockselect) && !swap)) && !editMode}
                    editable={false}
                    compact
                    allowGrow={crescerFigura}
                    {skeleton}
                    label={block.data.alt || 'Diagrama TikZ'}
                  />
                {/if}
              </div>
            {:else if block.data.curvasExtraidas?.traces?.length}
              <div class="figure-media" {...fragmentAttributes(block.id, 'image:0')}>
                {#if GraficoCurvasPlotlyLoader.componente}{@const GraficoCurvasPlotly =
                    GraficoCurvasPlotlyLoader.componente}
                  <GraficoCurvasPlotly
                    dados={block.data.curvasExtraidas}
                    interativo={Boolean(presentation) || !ariaHidden}
                  />
                {/if}
              </div>
            {:else if semImagem}
              <div class="figure-media figure-media--vazia" {...fragmentAttributes(block.id, 'image:0')}>
                {@render quadroSubstituirImagem(block)}
              </div>
            {:else if sangria?.id === block.id}<div class="figure-media figure-media--sangria">
                <img
                  class="coast-art"
                  src={figurasRecompostas[block.id] ?? block.data.edicaoFigura?.pixels ?? block.data.imagem}
                  alt={block.data.alt}
                  loading={imageLoading}
                  draggable="false"
                  ondragstart={(event) => event.preventDefault()}
                  style:object-position={`${(block.data.focoImagem?.x ?? 0.5) * 100}% ${(block.data.focoImagem?.y ?? 0.5) * 100}%`}
                  style:transform={`scale(${block.data.ampliacaoImagem ?? 1})`}
                  style:transform-origin={`${(block.data.focoImagem?.x ?? 0.5) * 100}% ${(block.data.focoImagem?.y ?? 0.5) * 100}%`}
                />
              </div>
            {:else}<div class="figure-media" style={estiloDoQuadro}>
                <SlideImage
                  attributes={{
                    ...fragmentAttributes(block.id, 'image:0'),
                    class: 'coast-art',
                    style: [
                      geometry.imageStyle,
                      block.data.edicaoFigura?.modelo.fit === 'cover'
                        ? 'object-fit:cover'
                        : block.data.edicaoFigura?.modelo.fit === 'contain'
                          ? 'object-fit:contain'
                          : '',
                    ]
                      .filter(Boolean)
                      .join(';'),
                  }}
                  src={figurasRecompostas[block.id] ?? block.data.imagem}
                  alt={block.data.alt}
                  loading={imageLoading}
                  trim={geometry.trim}
                  naturalScale={geometry.naturalScale}
                  allowGrow={crescerFigura}
                  fitToFrame={!block.data.opcoesLatex?.trim()}
                  baseScale={block.data.escalaImagem ?? 1}
                />
              </div>{/if}
            {#if blockEditing}<div class="figure-inline-editor">
                {#if block.data.mermaid !== undefined}<span class="figure-editor-label">
                    Código Mermaid
                  </span>{@render textField(block.id, 'mermaid', block.data.mermaid, false)}
                {:else if block.data.tikz !== undefined}<span class="figure-editor-label">
                    Código TikZ
                  </span>{@render textField(block.id, 'tikz', block.data.tikz, false)}
                {:else}<span class="figure-editor-label">Imagem</span>{@render textField(
                    block.id,
                    'imagem',
                    block.data.imagem,
                    false,
                  )}{/if}
                <span class="figure-editor-label">Descrição</span>{@render textField(
                  block.id,
                  'alt',
                  block.data.alt,
                  false,
                )}
              </div>{/if}
            <!-- A legenda existe sempre (oculta quando vazia): a prévia do estúdio troca o estilo e o texto sem remontar o bloco. -->
            <figcaption
              {...temLegenda ? fragmentAttributes(block.id, 'caption:0') : {}}
              class:editing={blockEditing}
              hidden={!temLegenda && !(blockEditing && legendaLigada)}
              use:contrasteLegenda={{
                fundo: block.data.fundoLegenda,
                automatico: block.data.contrasteAutomaticoLegenda,
                veu: block.data.veuLegenda,
              }}
              use:ajustarLegenda={{
                ativo: legendaLigada,
                chave: JSON.stringify([
                  block.data.legenda,
                  fonte,
                  estiloLegenda,
                  slide.contentScale,
                  escalaEfetiva,
                  blockEditing,
                  alturaAcompanha,
                  block.data.posicaoLegenda,
                  block.data.rotuloLegenda,
                ]),
              }}
            >
              <span class="figure-caption-label" data-legenda-rotulo>
                {idioma.atual === 'pt-BR' ? 'Figura' : 'Figure'}
                {numerosFiguras.get(chaveFigura(slide.id, block.id)) ?? 1}
              </span>
              <span class="figure-caption-text" data-legenda-texto hidden={!block.data.legenda.trim() && !blockEditing}>
                {@render textField(block.id, 'legenda', block.data.legenda)}
              </span>
              <span class="figure-caption-source" data-legenda-fonte hidden={!fonte.trim() && !blockEditing}>
                <strong>{idioma.atual === 'pt-BR' ? 'Fonte' : 'Source'}:</strong>
                <span data-legenda-fonte-texto>{@render textField(block.id, 'fonte', fonte)}</span>
              </span>
            </figcaption>
          </figure>
        {:else if block.type === 'lista'}
          <section {...blockAttributes(block)} use:limitarConteudo={encaixeDoBloco(block)}>
            {#if block.data.titulo || blockEditing}<h2 {...fragmentAttributes(block.id, 'list-title:0')}>
                {@render textField(block.id, 'titulo', block.data.titulo)}
              </h2>{/if}
            {#if blockEditing}
              {#if block.data.ordenada}<ol start={inicioDaLista(block.data)}>
                  {#each block.data.estrutura ?? block.data.itens.map( (texto) => ({ texto }) ) as item, index (index)}<li>
                      {@render textField(
                        block.id,
                        block.data.estrutura ? `estrutura.${index}.texto` : `itens.${index}`,
                        item.texto,
                      )}
                    </li>{/each}
                </ol>
              {:else}<ul>
                  {#each block.data.estrutura ?? block.data.itens.map( (texto) => ({ texto }) ) as item, index (index)}<li>
                      {@render textField(
                        block.id,
                        block.data.estrutura ? `estrutura.${index}.texto` : `itens.${index}`,
                        item.texto,
                      )}
                    </li>{/each}
                </ul>{/if}
            {:else}<BeamerList
                items={block.data.estrutura ?? block.data.itens.map((texto) => ({ texto }))}
                ordered={block.data.ordenada}
                start={inicioDaLista(block.data)}
                attributes={(index) => fragmentAttributes(block.id, `item:${index}`)}
                solutionAttributes={(index) => fragmentAttributes(block.id, `solution:${index}`)}
                hideSolutions={block.data.solucoes === 'ocultas'}
              />{/if}
          </section>
        {:else if block.type === 'equacao'}
          {@const formato = equationFormatting(block.data, block.aparencia)}
          {@const latex =
            block.data.latex !== undefined
              ? equationLatex(block.data)
              : `\\frac{${legacyLatex(block.data.numerador ?? '')}}{${legacyLatex(block.data.denominador ?? '')}}`}
          {@const latexPalco =
            !presentation && block.data.linhasVisiveis !== undefined
              ? etapasEquacao(latex, block.data.linhasVisiveis).latexVisivel
              : latex}
          {@const rows = presentation && presentation.mode !== 'static' ? equationMorphRows(block) : []}
          <section {...blockAttributes(block)} use:limitarConteudo={encaixeDoBloco(block)}>
            {#if block.data.grafico?.ativo === true}
              {#if EquacaoGraficoLoader.componente}{@const EquacaoGraficoC =
                  EquacaoGraficoLoader.componente}<EquacaoGraficoC
                  data={block.data}
                  slideContentScale={slide.contentScale ?? 1}
                />
              {:else}<div class="equation-slide-visualization eq-plot" use:skeletonAction={skeleton}></div>{/if}
            {:else if block.data.heatmap?.ativo === true}
              {#if EquacaoMapaCalorLoader.componente}{@const EquacaoMapaCalorC =
                  EquacaoMapaCalorLoader.componente}<EquacaoMapaCalorC
                  data={block.data}
                  slideContentScale={slide.contentScale ?? 1}
                  isSlide
                />
              {:else}<div class="equation-slide-visualization eq-plot" use:skeletonAction={skeleton}></div>{/if}
            {:else if deducaoAtiva(block.data)}
              <div class="d-deducao" data-deducao-grow={blocoCresce(block) || undefined}>
                {#if DeducaoLoader.componente}{@const Deducao = DeducaoLoader.componente}
                  <Deducao
                    dados={deducaoAtiva(block.data)!}
                    quadro={presentation && presentation.active !== false && presentation.mode !== 'static' && !swap
                      ? passosRevelados(block.id)
                      : undefined}
                    escala={formato.escala}
                    cor={formato.cor}
                    velocidade={presentation?.speed ?? 1}
                    atributos={(q) => (q > 0 ? fragmentAttributes(block.id, `passo:${q}`) : {})}
                  />
                {/if}
              </div>
            {:else if temComentariosOuAnotacoes(block)}
              {#if EquacaoAnotadaLoader.componente}{@const EquacaoAnotadaC = EquacaoAnotadaLoader.componente}
                <EquacaoAnotadaC
                  atributos={rows.length ? equationFragmentAttributes(block.id, 'equation', rows.length) : {}}
                  latex={latexPalco}
                  documento={block.data.anotacoesEquacao}
                  data={block.data}
                  appearance={block.aparencia}
                  remedirChave={presentation?.active}
                  visiveis={presentation?.mode === 'reveal' && rows.length
                    ? equationStepPositions(block.id, 'equation', rows.length).filter((p) => p <= presentation.step)
                        .length
                    : undefined}
                />
              {:else}<span style:font-size={`${formato.escala}em`} style:color={formato.cor}>
                  <LatexMath latex={latexPalco} />
                </span>{/if}
              {#if block.data.legenda.trim() || blockEditing}<p {...fragmentAttributes(block.id, 'caption:0')}>
                  {@render textField(block.id, 'legenda', block.data.legenda)}
                </p>{/if}
            {:else if presentation && rows.length > 1 && presentation.equationMorph && fragmentIndexes.has(`${block.id}:equation:0`) && MorphEquationLoader.componente}{@const MorphEquation =
                MorphEquationLoader.componente}{@const startStep = fragmentIndexes.get(`${block.id}:equation:0`) ?? 0}
              <div
                class="equation-morph-fragment"
                style:color={formato.cor}
                {...equationFragmentAttributes(block.id, 'equation', rows.length)}
              >
                <MorphEquation
                  {rows}
                  fontScale={formato.escala}
                  alignment={formato.alinhamento}
                  staticLatex={latex}
                  {startStep}
                  stepPositions={equationStepPositions(block.id, 'equation', rows.length)}
                  currentStep={presentation.step}
                  mode={presentation.mode}
                  style={presentation.equationMorphStyle ?? 'fade'}
                  completionView={presentation.equationMorphCompletionView ?? 'last'}
                  speedFactor={1 / (presentation.speed ?? 1)}
                />
              </div>
              <p {...fragmentAttributes(block.id, 'caption:0')}>
                {@render textField(block.id, 'legenda', block.data.legenda)}
              </p>
            {:else if presentation && rows.length > 1}
              <AlignedEquation
                {rows}
                fontScale={formato.escala}
                color={formato.cor}
                alignment={formato.alinhamento}
                attributes={(index) => fragmentAttributes(block.id, `equation:${index}`)}
              />
              <p {...fragmentAttributes(block.id, 'caption:0')}>
                {@render textField(block.id, 'legenda', block.data.legenda)}
              </p>
            {:else}
              <div {...fragmentAttributes(block.id, 'fraction:0')} style:text-align={formato.alinhamento}>
                {#if blockEditing}<MathEquationEditor
                    color={formato.cor}
                    alignment={formato.alinhamento === 'justify' ? 'left' : formato.alinhamento}
                    size={`${formato.escala}em`}
                    label={idioma.atual === 'pt-BR' ? 'Editar equação' : 'Edit equation'}
                    value={equationLatex(block.data)}
                    oncommit={(value) => oninlineedit?.(slide.id, block.id, 'latex', value)}
                  />{:else}<span
                    data-equacao-latex={latexPalco}
                    style:font-size={`${formato.escala}em`}
                    style:color={formato.cor}
                  >
                    <LatexMath latex={latexPalco} />
                  </span>{/if}
              </div>
              {#if block.data.latex === undefined && !blockEditing}<b {...fragmentAttributes(block.id, 'result:0')}>
                  <LatexMath latex={legacyLatex(block.data.resultado ?? '')} />
                </b>{/if}
              {#if block.data.legenda.trim() || blockEditing}<p {...fragmentAttributes(block.id, 'caption:0')}>
                  {@render textField(block.id, 'legenda', block.data.legenda)}
                </p>{/if}
            {/if}
            {#if block.data.numerada === true && block.data.grafico?.ativo !== true && block.data.heatmap?.ativo !== true && numeracao.has(block.id)}
              <span class="eq-num" style:color={formato.cor}>({numeracao.get(block.id)})</span>
            {/if}
          </section>
        {:else if block.type === 'codigo'}
          <section
            {...blockAttributes(block)}
            use:limitarConteudo={encaixeDoBloco(block)}
            use:limitarAoRodape={rolagem}
          >
            {#if blockEditing}
              <!-- Recria o campo quando o valor salvo muda: o navegador troca os nós de texto ao digitar, e atualizar o nó antigo deixaria o código em dobro. -->
              {#key block.data.codigo}<pre class="deck-code-renderer"><code
                    class="inline-content-field"
                    contenteditable="true"
                    aria-label="Editar código"
                    data-inline-block={block.id}
                    data-inline-field="codigo"
                    data-inline-original={block.data.codigo}
                    onkeydown={tabNoCampoDeCodigo}
                    spellcheck="false">{block.data.codigo}</code
                  ></pre>{/key}
            {:else if CodeBlockLoader.componente}{@const CodeBlock = CodeBlockLoader.componente}
              <CodeBlock
                code={block.data.codigo}
                language={block.data.linguagem}
                title={block.data.titulo}
                lineNumbers={block.data.numeracao}
                softWrap={block.data.quebraDeLinha}
                highlightedLines={block.data.linhasDestacadas}
                compact={block.data.compacto}
                executar={block.data.executar}
                backgroundColor={block.aparencia?.corFundo}
                onrun={() => abrirExecucaoCodigo(block)}
                onstartactivity={onstartcodeactivity ? (mode) => onstartcodeactivity(slide.id, block, mode) : undefined}
                onviewchange={persistCodeView && !presentation
                  ? (patch) => atualizarPreferenciasCodigo(block, patch)
                  : undefined}
                interactive={!ariaHidden && !swap && !editMode && (!presentation || presentation.active !== false)}
                forceExpanded={Boolean(
                  presentation && presentation.mode !== 'static' && blockGranularity?.code !== 'block',
                )}
                {skeleton}
                granularity={blockGranularity?.code ?? 'line'}
                attributes={(index, group) =>
                  fragmentAttributes(
                    block.id,
                    blockGranularity?.code === 'group' ? `code-group:${group}` : `code-line:${index}`,
                  )}
              />
            {:else}
              <pre class="deck-code-renderer" use:skeletonAction={skeleton}><code
                  data-language={block.data.linguagem || 'plaintext'}
                  >{#each block.data.codigo.split('\n') as line, index (index)}{#if line.trim() && blockGranularity?.code !== 'block'}<span
                        {...fragmentAttributes(
                          block.id,
                          blockGranularity?.code === 'group'
                            ? `code-group:${groupCodeLine(block.data.codigo, index)}`
                            : `code-line:${index}`,
                        )}>{line}</span
                      >{:else}{line}{/if}{#if index < block.data.codigo.split('\n').length - 1}<!-- eslint-disable svelte/no-at-html-tags -- quebra de linha constante -->{@html '\n'}<!-- eslint-enable svelte/no-at-html-tags -->{/if}{/each}</code
                ></pre>
            {/if}
          </section>
        {:else if block.type === 'tabela'}
          <section {...blockAttributes(block)} use:limitarConteudo={encaixeDoBloco(block)}>
            <TabelaBloco
              dados={block.data}
              slideId={slide.id}
              blockId={block.id}
              publicarEstadoVisual={!ariaHidden && !presentation}
              {blockEditing}
              interactive={!ariaHidden && !swap && !editMode}
              {blockGranularity}
              fragmentAttributes={(alvo) => fragmentAttributes(block.id, alvo)}
              {textField}
            />
          </section>
        {:else if block.type === 'caixa'}
          <section
            {...blockAttributes(block)}
            use:limitarConteudo={encaixeDoBloco(block)}
            data-box-style={block.data.estilo}
            data-box-visual={block.data.visual ?? 'moldura'}
          >
            {#if block.data.titulo || blockEditing}<h2>
                <span class="caixa-titulo-texto" {...fragmentAttributes(block.id, 'box-title:0')}>
                  {@render textField(block.id, 'titulo', block.data.titulo, false)}
                </span>
              </h2>{/if}
            <div class="caixa-corpo">
              {#if block.data.conteudo?.length}
                {#each block.data.conteudo as parte, index (index)}
                  {#if parte.tipo === 'equacao'}<div
                      class="box-equation"
                      {...fragmentAttributes(block.id, `box-content:${index}`)}
                    >
                      {#if blockEditing}<MathEquationEditor
                          label={idioma.atual === 'pt-BR' ? 'Editar equação da caixa' : 'Edit box equation'}
                          value={parte.latex}
                          oncommit={(value) => oninlineedit?.(slide.id, block.id, `conteudo.${index}.latex`, value)}
                        />{:else}<LatexMath latex={parte.latex} />{/if}
                    </div>
                  {:else if parte.tipo === 'lista'}
                    {#if blockEditing}<ul>
                        {#each parte.estrutura as item, itemIndex (itemIndex)}<li>
                            {@render textField(block.id, `conteudo.${index}.estrutura.${itemIndex}.texto`, item.texto)}
                          </li>{/each}
                      </ul>
                    {:else}<BeamerList
                        items={parte.estrutura}
                        ordered={parte.ordenada}
                        path={`box:${index}`}
                        attributes={(path) => fragmentAttributes(block.id, `item:${path}`)}
                        solutionAttributes={(path) => fragmentAttributes(block.id, `solution:${path}`)}
                      />{/if}
                  {:else}<p {...fragmentAttributes(block.id, `box-content:${index}`)}>
                      {@render textField(
                        block.id,
                        `conteudo.${index}.texto`,
                        blockEditing ? parte.texto : parte.texto.trimEnd(),
                      )}
                    </p>{/if}
                {/each}
              {:else}<p {...fragmentAttributes(block.id, 'box-content:0')}>
                  {@render textField(block.id, 'texto', blockEditing ? block.data.texto : block.data.texto.trimEnd())}
                </p>{/if}
            </div>
          </section>
        {:else if block.type === 'fonte'}
          <section {...blockAttributes(block)} use:limitarConteudo={encaixeDoBloco(block)}>
            <p class="source-reason" {...fragmentAttributes(block.id, 'reason:0')}>
              {@render textField(block.id, 'motivo', block.data.motivo, false)}
            </p>
            <pre>{#if blockEditing}{#key block.data.codigo}<code
                    class="inline-content-field"
                    contenteditable="true"
                    aria-label="Editar código-fonte"
                    data-inline-block={block.id}
                    data-inline-field="codigo"
                    data-inline-original={block.data.codigo}
                    onkeydown={tabNoCampoDeCodigo}
                    spellcheck="false">{block.data.codigo}</code
                  >{/key}{:else}<code
                  >{#each block.data.codigo.split('\n') as line, index (index)}{#if line.trim()}<span
                        {...fragmentAttributes(block.id, `source-line:${index}`)}>{line}</span
                      >{:else}{line}{/if}{#if index < block.data.codigo.split('\n').length - 1}<!-- eslint-disable svelte/no-at-html-tags -- quebra de linha constante -->{@html '\n'}<!-- eslint-enable svelte/no-at-html-tags -->{/if}{/each}</code
                >{/if}</pre>
          </section>
        {:else if block.type === 'citacao'}
          <blockquote
            {...blockAttributes(block)}
            data-quote-style={block.data.estiloCitacao || undefined}
            use:limitarConteudo={encaixeDoBloco(block)}
          >
            <span {...fragmentAttributes(block.id, 'quote:0')}>
              {@render textField(block.id, 'texto', block.data.texto)}
            </span><cite {...fragmentAttributes(block.id, 'source:0')}>
              {@render textField(block.id, 'fonte', block.data.fonte)}
            </cite>
          </blockquote>
        {/if}
      {/snippet}
      {#each slide.blocks as block (block.id)}
        {@const area = grupoPorMembro.get(block.id)}
        {#if !area}
          {@render renderBloco(block)}
        {:else if area.id === block.id}
          <div
            class="deck-area-unificada"
            style:grid-column={`${area.caixa.c0 + 1} / ${area.caixa.c1 + 1}`}
            style:grid-row={`${area.caixa.l0 + 1} / ${area.caixa.l1 + 1}`}
          >
            {#each area.membros as id (id)}
              {@const membro = blocosPorId.get(id)}
              {#if membro}{@render renderBloco(membro)}{/if}
            {/each}
          </div>
        {/if}
      {/each}
      {#if selecaoExperimental}
        {#each areasCompostas as area (area.id)}
          <button
            type="button"
            class="deck-selecao-experimental"
            class:marcada={selecaoExperimental.selecionados.includes(area.id)}
            aria-pressed={selecaoExperimental.selecionados.includes(area.id)}
            aria-label={area.membros
              .map((id) => {
                const bloco = blocosPorId.get(id);
                return bloco ? swapLabel(bloco) : id;
              })
              .join(' · ')}
            style:grid-column={`${area.caixa.c0 + 1} / ${area.caixa.c1 + 1}`}
            style:grid-row={`${area.caixa.l0 + 1} / ${area.caixa.l1 + 1}`}
            onclick={() => selecaoExperimental?.alternar(area.id)}
          ></button>
        {/each}
      {/if}
      {#if mostrarVagasDaPrevia && !sangria}
        {#each slide.grid.vagas ?? [] as vaga (`${vaga.l0}:${vaga.c0}`)}
          <div
            class="deck-vaga-previa"
            aria-hidden="true"
            style:grid-column={`${vaga.c0 + 1} / ${vaga.c1 + 1}`}
            style:grid-row={`${vaga.l0 + 1} / ${vaga.l1 + 1}`}
          ></div>
        {/each}
      {/if}
      {#each vagas as { vaga, sugestao }, indice (`${vaga.l0}:${vaga.c0}`)}
        {@const destino = Boolean(swap?.source)}
        <button
          type="button"
          class="deck-vaga"
          class:is-destino={destino}
          data-vaga={indice}
          style:grid-column={`${vaga.c0 + 1} / ${vaga.c1 + 1}`}
          style:grid-row={`${vaga.l0 + 1} / ${vaga.l1 + 1}`}
          aria-label={destino
            ? 'Mover o bloco para esta área vazia'
            : `Área vazia${sugestao ? ` (${sugestao})` : ''}: inserir bloco`}
          title={destino ? 'Mover o bloco para cá' : 'Inserir bloco nesta área'}
          onclick={(event) => onvaga?.(indice, event.currentTarget)}
        >
          <span class="deck-vaga-mais" aria-hidden="true">+</span>
          <span class="deck-vaga-nome">{destino ? 'Mover para cá' : (sugestao ?? 'Área vazia')}</span>
        </button>
      {/each}
    </div>
    {#if podeRedimensionar && geometriaDivisorias}
      <div
        class="deck-divisorias"
        style:left={`${geometriaDivisorias.x}px`}
        style:top={`${geometriaDivisorias.y}px`}
        style:width={`${geometriaDivisorias.largura}px`}
        style:height={`${geometriaDivisorias.altura}px`}
      >
        {#each geometriaDivisorias.colunas as posicao, indice (indice)}
          <!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions (WAI splitter: divisória ajustável por teclado e ponteiro.) -->
          <div
            class="deck-divisoria deck-divisoria--coluna"
            style:left={`${posicao}px`}
            hidden={posicao < 0 || posicao > geometriaDivisorias.largura}
            role="separator"
            aria-orientation="vertical"
            aria-valuemin="0"
            aria-valuemax="100"
            aria-valuenow={percentualDaDivisoria(slide.grid.colunas, indice)}
            aria-label={t('stage.resizeColumns', { index: indice + 1, next: indice + 2 })}
            title={t('stage.resetColumns')}
            tabindex="0"
            onpointerdown={(event) => iniciarArrastoDeGrade(event, 'coluna', indice)}
            onpointermove={moverArrastoDeGrade}
            onpointerup={terminarArrastoDeGrade}
            onpointercancel={terminarArrastoDeGrade}
            onlostpointercapture={terminarArrastoDeGrade}
            ondblclick={() => igualarDivisoria('coluna', indice)}
            onkeydown={(event) => ajustarDivisoriaPorTeclado(event, 'coluna', indice)}
          >
            <span class="deck-divisoria-alca" aria-hidden="true"></span>
            <span class="deck-divisoria-alca" aria-hidden="true"></span>
          </div>
        {/each}
        {#if !linhasAutomaticas && !slide.grid.rolagem}
          {#each geometriaDivisorias.linhas as posicao, indice (indice)}
            <!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions (WAI splitter: divisória ajustável por teclado e ponteiro.) -->
            <div
              class="deck-divisoria deck-divisoria--linha"
              style:top={`${posicao}px`}
              hidden={posicao < 0 || posicao > geometriaDivisorias.altura}
              role="separator"
              aria-orientation="horizontal"
              aria-valuemin="0"
              aria-valuemax="100"
              aria-valuenow={percentualDaDivisoria(slide.grid.linhas, indice)}
              aria-label={t('stage.resizeRows', { index: indice + 1, next: indice + 2 })}
              title={t('stage.resetRows')}
              tabindex="0"
              onpointerdown={(event) => iniciarArrastoDeGrade(event, 'linha', indice)}
              onpointermove={moverArrastoDeGrade}
              onpointerup={terminarArrastoDeGrade}
              onpointercancel={terminarArrastoDeGrade}
              onlostpointercapture={terminarArrastoDeGrade}
              ondblclick={() => igualarDivisoria('linha', indice)}
              onkeydown={(event) => ajustarDivisoriaPorTeclado(event, 'linha', indice)}
            >
              <span class="deck-divisoria-alca" aria-hidden="true"></span>
              <span class="deck-divisoria-alca" aria-hidden="true"></span>
            </div>
          {/each}
        {/if}
      </div>
    {/if}
    {#if slide.referencias?.length}
      <aside class="slide-ref-bar" aria-label="Referências deste slide">
        {#each slide.referencias as ref (ref.chave)}<div class="ref-entry" class:ref-entry--missing={ref.ausente}>
            <strong>
              {ref.rotulo.startsWith('[') && ref.rotulo.endsWith(']') ? ref.rotulo : `[${ref.rotulo}]`}
            </strong><span>{ref.texto}</span>
          </div>{/each}
      </aside>
    {/if}
    {#if labelsVisible}<div class="deck-footer" use:loading={{ wait: ['fonts'], mode: 'content', enabled: skeleton }}>
        <span><MathText text={slide.footer} hyphenate /></span>{#if credit}<span>
            <MathText text={credit} hyphenate />
          </span>{/if}
      </div>{/if}
  </div>
</div>
{#if runOverlayBlock && RunCodeOverlayLoader.componente}
  {@const RunCodeOverlay = RunCodeOverlayLoader.componente}
  <RunCodeOverlay
    open={true}
    code={runOverlayBlock.data.codigo}
    language={runOverlayBlock.data.linguagem}
    title={runOverlayBlock.data.titulo}
    onclose={() => {
      runOverlayBlock = null;
    }}
  />
{/if}

<style>
  .d-activity {
    position: relative;
    min-width: 0;
    min-height: 0;
    overflow: hidden;
  }
  .d-grafos,
  .d-cena3d,
  .d-artigo,
  .d-formas {
    container-type: normal;
    display: grid;
    grid-template: minmax(0, 1fr) / minmax(0, 1fr);
    align-self: stretch;
    justify-self: stretch;
    width: 100%;
    min-width: 0;
    min-height: 0;
    overflow: hidden;
    padding: 0;
  }
  .d-deducao {
    width: 100%;
    height: 100%;
    min-height: 0;
  }
  .d-deducao[data-deducao-grow] {
    height: auto;
    aspect-ratio: 2/1;
  }
  /* Com rolagem a linha tem a altura do conteúdo, e a cena não tem altura própria. */
  .d-cena3d[data-cena3d-grow],
  .d-artigo[data-artigo-grow] {
    aspect-ratio: 16/9;
  }
  .d-timeline {
    position: relative;
    container-type: normal;
    min-width: 0;
    min-height: 0;
    overflow: hidden;
    padding: 0;
  }
  .d-timeline[data-timeline-grow] {
    min-height: 32cqw;
  }
  .d-object3d {
    position: relative;
    container-type: normal;
    min-width: 0;
    min-height: 0;
    overflow: hidden;
    padding: 0;
  }
  .d-object3d[data-object3d-grow] {
    aspect-ratio: 16/9;
  }
  .d-device {
    position: relative;
    container-type: normal;
    min-width: 0;
    min-height: 0;
    overflow: hidden;
    padding: 0;
  }
  .d-device[data-device-grow] {
    aspect-ratio: 16/9;
  }
  .d-comparison {
    position: relative;
    container-type: normal;
    min-width: 0;
    min-height: 0;
    overflow: hidden;
  }
  .d-comparison[data-comparison-grow] {
    aspect-ratio: 16/9;
  }

  .d-list,
  .d-list ul,
  .d-list ol {
    font-size: var(--deck-font-corpo);
    color: var(--deck-ink);
  }
  .d-list ul,
  .d-list ol {
    margin: 0;
    padding-inline-start: 1.4em;
    line-height: 1.45;
  }
  .d-list ul {
    list-style: disc;
  }
  .d-list ol {
    list-style: decimal;
  }
  .d-list li::before {
    content: none;
  }
  .d-list li + li {
    margin-top: var(--lista-espaco, 0.3em);
  }
  .box-equation {
    font-size: var(--deck-font-destaque);
    /* Só rola na horizontal. Integrais, frações e índices passam alguns pixels
       da linha; o respiro os acomoda sem criar uma barra vertical por fórmula. */
    overflow: auto hidden;
    flex-shrink: 0;
    padding-block: 0.25em;
    margin-block: 0.35em;
  }
  .d-box :global(.math-display) {
    text-align: var(--blk-align, left);
  }
  .d-code,
  .d-table,
  .d-box,
  .d-source {
    min-width: 0;
    min-height: 0;
    overflow: auto;
    font-size: var(--deck-font-corpo);
  }
  .d-code pre,
  .d-source pre {
    margin: 0;
    padding: 1em;
    white-space: pre;
    font:
      var(--deck-font-corpo)/1.55 ui-monospace,
      monospace;
  }
  .d-code {
    background: color-mix(in srgb, currentColor 5%, transparent);
    border-radius: var(--radius-sm);
  }
  /* Caixa (destaque do Beamer): a cor vem da variação; o visual (moldura, sublinhado, sombra) vem de `data-box-visual`. */
  .d-box {
    --caixa-cor: var(--accent);
    --caixa-tinta: var(--harmonia-text-0, var(--accent));
    --caixa-papel: var(--blk-fundo, var(--slide-bg-papel, var(--panel)));
  }
  .d-box[data-box-style='alerta'] {
    --caixa-cor: var(--danger);
    --caixa-tinta: var(--texto-alerta, var(--danger));
  }
  .d-box[data-box-style='exemplo'] {
    --caixa-cor: var(--success);
    --caixa-tinta: var(--texto-exemplo, var(--success));
  }
  .d-box h2 {
    margin: 0;
    line-height: 1.25;
    font-weight: 600;
    color: var(--caixa-tinta);
  }
  .d-box h2 > .caixa-titulo-texto {
    display: inline-block;
  }
  .d-box p,
  .d-box ul,
  .d-box ol {
    line-height: 1.45;
  }

  /* Moldura: o título "corta" o filete de cima. O filete é a borda do `.caixa-corpo`, um filho direto do bloco: assim ele recebe o
     mesmo `zoom` do encaixe que o título e o texto (um pseudo-elemento do bloco não recebe e saía do lugar no zoom). */
  .d-box[data-box-visual='moldura'] {
    display: flex;
    flex-direction: column;
    padding: 0;
  }
  .d-box[data-box-visual='moldura'] > h2 {
    flex: none;
    position: relative;
    z-index: var(--layer-slide-detail);
    display: block;
    width: fit-content;
    max-width: calc(100% - 1.4em);
    margin: 0 0 0 0.7em;
    padding: 0 0.4em;
    background: var(--caixa-papel);
    font-size: var(--deck-font-subtitulo);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .d-box[data-box-visual='moldura'] > .caixa-corpo {
    flex: 1 1 auto;
    min-height: 0;
    border: max(1px, 0.04em) solid var(--caixa-cor);
    padding: calc(var(--deck-font-subtitulo) * 0.625 * var(--caixa-razao-titulo, 1) + 0.1em) 0.7em 0.45em;
    margin-top: calc(var(--deck-font-subtitulo) * -0.625 * var(--caixa-razao-titulo, 1));
  }
  .d-box[data-box-visual='moldura'] > .caixa-corpo:first-child {
    margin-top: 0;
    padding-top: 0.65em;
  }

  /* Sublinhado tipográfico: sem caixa, só o traço sob o título. */
  .d-box[data-box-visual='sublinhado'] {
    padding: 0.05em 0 0.1em;
  }
  .d-box[data-box-visual='sublinhado'] > h2 {
    display: block;
    width: fit-content;
    margin-bottom: 0.3em;
    padding-bottom: 0.08em;
    border-bottom: max(2px, 0.09em) solid var(--caixa-cor);
    font-size: var(--deck-font-subtitulo);
  }

  /* Sombra dura: borda grossa, fundo tingido e sombra deslocada sem desfoque. */
  /* O espaço interno mora nos filhos (que recebem o `zoom` do encaixe): padding no próprio bloco cresce com a escala do texto e, no zoom máximo, não deixa sobrar lugar para o conteúdo. A borda e a sombra têm largura limitada pelo mesmo motivo. */
  .d-box[data-box-visual='sombra'] {
    --sombra: clamp(3px, 0.3em, 8px);
    margin: 0 var(--sombra) var(--sombra) 0;
    padding: 0;
    border: clamp(1.5px, 0.06em, 3px) solid var(--deck-ink);
    background: color-mix(in srgb, var(--caixa-cor) 9%, var(--panel));
    box-shadow: var(--sombra) var(--sombra) 0 var(--caixa-cor);
  }
  .d-box[data-box-visual='sombra'] > .caixa-corpo {
    padding: 0.3em 0.7em 0.55em;
  }
  .d-box[data-box-visual='sombra'] > h2 {
    display: block;
    width: fit-content;
    margin: 0.45em 0.7em 0;
    padding: 0.03em 0.4em;
    background: var(--caixa-cor);
    color: var(--ink-inverse);
    font-size: calc(var(--deck-font-subtitulo) * 0.72);
    letter-spacing: 0;
  }

  /* Faixa superior cheia (editorial / livro-texto). */
  .d-box[data-box-visual='faixa'] {
    display: flex;
    flex-direction: column;
    padding: 0;
    border: max(1px, 0.04em) solid color-mix(in srgb, var(--caixa-cor) 32%, var(--line));
    border-radius: var(--radius-lg);
    background: var(--caixa-papel);
    overflow: hidden;
  }
  .d-box[data-box-visual='faixa'] > h2 {
    flex: none;
    padding: 0.42em 0.75em;
    background: var(--caixa-cor);
    color: var(--ink-inverse);
    font-size: calc(var(--deck-font-subtitulo) * 0.88);
  }
  .d-box[data-box-visual='faixa'] > .caixa-corpo {
    flex: 1 1 auto;
    min-height: 0;
    padding: 0.6em 0.75em;
  }

  /* Cantoneiras técnicas (blueprint / engenharia). */
  .d-box[data-box-visual='cantoneiras'] {
    --canto-comp: clamp(14px, 0.9em, 26px);
    --canto-esp: max(2px, 0.07em);
    display: flex;
    flex-direction: column;
    padding: 0.55em 0.8em;
    background:
      linear-gradient(var(--caixa-cor), var(--caixa-cor)) top left / var(--canto-comp) var(--canto-esp) no-repeat,
      linear-gradient(var(--caixa-cor), var(--caixa-cor)) top left / var(--canto-esp) var(--canto-comp) no-repeat,
      linear-gradient(var(--caixa-cor), var(--caixa-cor)) top right / var(--canto-comp) var(--canto-esp) no-repeat,
      linear-gradient(var(--caixa-cor), var(--caixa-cor)) top right / var(--canto-esp) var(--canto-comp) no-repeat,
      linear-gradient(var(--caixa-cor), var(--caixa-cor)) bottom left / var(--canto-comp) var(--canto-esp) no-repeat,
      linear-gradient(var(--caixa-cor), var(--caixa-cor)) bottom left / var(--canto-esp) var(--canto-comp) no-repeat,
      linear-gradient(var(--caixa-cor), var(--caixa-cor)) bottom right / var(--canto-comp) var(--canto-esp) no-repeat,
      linear-gradient(var(--caixa-cor), var(--caixa-cor)) bottom right / var(--canto-esp) var(--canto-comp) no-repeat;
  }
  .d-box[data-box-visual='cantoneiras'] > h2 {
    margin-bottom: 0.3em;
    font-size: var(--deck-font-subtitulo);
  }
  .d-box[data-box-visual='cantoneiras'] > .caixa-corpo {
    flex: 1 1 auto;
    min-height: 0;
  }

  /* Fundo tonal sem borda (cartão moderno). */
  .d-box[data-box-visual='tonal'] {
    display: flex;
    flex-direction: column;
    padding: 0.65em 0.85em;
    border-radius: 12px;
    background: color-mix(in srgb, var(--caixa-cor) 9%, var(--panel));
  }
  .d-box[data-box-visual='tonal'] > h2 {
    margin-bottom: 0.3em;
    font-size: var(--deck-font-subtitulo);
  }
  .d-box[data-box-visual='tonal'] > .caixa-corpo {
    flex: 1 1 auto;
    min-height: 0;
  }

  /* Cápsula flutuante (pill badge sobre borda arredondada). */
  .d-box[data-box-visual='capsula'] {
    display: flex;
    flex-direction: column;
    padding: 0;
  }
  .d-box[data-box-visual='capsula'] > h2 {
    flex: none;
    position: relative;
    z-index: var(--layer-slide-detail);
    display: block;
    width: fit-content;
    max-width: calc(100% - 1.6em);
    margin: 0 0 0 0.8em;
    padding: 0.22em 0.72em;
    border-radius: 999px;
    background: var(--caixa-cor);
    color: var(--ink-inverse);
    font-size: calc(var(--deck-font-subtitulo) * 0.72);
    font-weight: 650;
    letter-spacing: 0;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .d-box[data-box-visual='capsula'] > .caixa-corpo {
    flex: 1 1 auto;
    min-height: 0;
    border: max(1px, 0.045em) solid color-mix(in srgb, var(--caixa-cor) 35%, var(--line));
    border-radius: 12px;
    padding: calc(var(--deck-font-subtitulo) * 0.65 * var(--caixa-razao-titulo, 1) + 0.2em) 0.8em 0.55em;
    margin-top: calc(var(--deck-font-subtitulo) * -0.56 * var(--caixa-razao-titulo, 1));
    background: var(--caixa-papel);
  }
  .d-box[data-box-visual='capsula'] > .caixa-corpo:first-child {
    margin-top: 0;
    padding-top: 0.65em;
  }

  /* Régua superior pesada (estilo revista / Nature). */
  .d-box[data-box-visual='regua'] {
    display: flex;
    flex-direction: column;
    padding: 0.45em 0.1em 0.2em;
    border-top: max(3px, 0.12em) solid var(--caixa-cor);
  }
  .d-box[data-box-visual='regua'] > h2 {
    margin-bottom: 0.3em;
    font-size: var(--deck-font-subtitulo);
  }
  .d-box[data-box-visual='regua'] > .caixa-corpo {
    flex: 1 1 auto;
    min-height: 0;
  }
  .d-source pre {
    font-size: var(--deck-font-secundario);
    height: auto;
    flex: 1;
  }
  .d-source {
    display: flex;
    flex-direction: column;
    border: 1px dashed currentColor;
  }
  .source-reason {
    padding: 0.6em 1em;
    font-size: var(--deck-font-secundario);
    font-weight: 600;
  }
  .slide-ref-bar {
    flex: 0 0 auto;
    margin-top: 0.7cqw;
    max-height: 7.5cqw;
    overflow: auto;
    border-top: 1px solid var(--deck-faint);
    padding-top: 0.45cqw;
    color: var(--deck-muted);
    font-size: calc(var(--deck-font-secundario) * 0.62);
    line-height: 1.35;
  }
  .ref-entry {
    display: grid;
    grid-template-columns: auto 1fr;
    gap: 0.5em;
  }
  .ref-entry strong {
    color: var(--deck-ink);
  }
  .ref-entry--missing {
    font-style: normal;
    color: var(--danger);
  }
  /* Áreas reservadas da composição: só existem no palco do editor. */
  .deck-vaga {
    all: unset;
    box-sizing: border-box;
    min-width: 0;
    min-height: 0;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 0.3cqw;
    overflow: hidden;
    border: 1px dashed color-mix(in srgb, var(--deck-ink) 28%, transparent);
    border-radius: var(--deck-radius);
    background: color-mix(in srgb, var(--deck-ink) 3%, transparent);
    color: var(--deck-faint);
    font-family: var(--font-ui);
    font-size: clamp(10px, 1cqw, 13px);
    line-height: 1.2;
    letter-spacing: 0;
    cursor: pointer;
    transition:
      border-color var(--motion-fast) var(--motion-ease),
      background-color var(--motion-fast) var(--motion-ease),
      color var(--motion-fast) var(--motion-ease);
  }
  .deck-vaga-mais {
    font-size: 1.7em;
    line-height: 1;
    font-weight: 300;
  }
  .deck-vaga-nome {
    max-width: 100%;
    padding-inline: 0.4cqw;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .deck-vaga:hover,
  .deck-vaga:focus-visible,
  .deck-vaga.is-destino {
    border-color: var(--accent);
    background: color-mix(in srgb, var(--accent) 8%, transparent);
    color: var(--accent);
  }
  .deck-vaga:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
  }
  @media (prefers-reduced-motion: reduce) {
    .deck-vaga {
      transition: none;
    }
  }
  .deck-slide[data-has-references]:not([data-sangria]) .deck-content {
    height: calc(43cqw * (1.7777778 / var(--slide-ratio, 1.7777778)) + var(--deck-margin-gain-top));
  }
  .has-auto-embed {
    display: flex;
    flex-direction: column;
    min-height: 0;
  }
  .auto-embed-figura {
    margin: 0;
    width: 100%;
    height: 100%;
    flex: 1 1 auto;
    min-height: 0;
    display: flex;
    align-items: center;
    justify-content: center;
    overflow: hidden;
    border-radius: var(--deck-radius);
  }
  .auto-embed-figura img {
    max-width: 100%;
    max-height: 100%;
    width: auto;
    height: auto;
    object-fit: contain;
    border-radius: var(--deck-radius);
    display: block;
  }
  .d-text.is-negrito p {
    font-weight: 700;
  }
  .d-text.is-italico p {
    font-style: italic;
  }
  .metric-progress {
    width: 100%;
    height: max(6px, 0.45cqw);
    border-radius: 999px;
    background: color-mix(in srgb, var(--deck-ink, var(--ink)) 14%, transparent);
    overflow: hidden;
    margin-block: 0.45cqw;
  }
  .metric-progress > span {
    display: block;
    height: 100%;
    border-radius: inherit;
    background: var(--blk-secundaria, var(--deck-accent, var(--accent)));
    transition: width 180ms ease;
  }
  blockquote[data-quote-style='sideBand'] {
    border-inline-start: max(3px, 0.28cqw) solid var(--blk-secundaria, var(--deck-accent, var(--accent)));
    padding-inline-start: 1.2cqw;
  }
  blockquote[data-quote-style='quoteDecorative']::before {
    content: '“';
    display: block;
    font-family: Georgia, serif;
    font-size: 3.2em;
    line-height: 0.7;
    color: var(--blk-secundaria, var(--deck-accent, var(--accent)));
    opacity: 0.55;
    margin-bottom: 0.15em;
  }
  .deck-content {
    position: relative;
  }
  .deck-content :global(img) {
    user-select: none;
    -webkit-user-drag: none;
  }

  .deck-content:has(:global(.is-free-pos)) {
    min-height: 100%;
  }

  .deck-content :global(.is-free-pos:not([hidden])) {
    box-sizing: border-box;
    position: absolute !important;
    grid-column: auto !important;
    grid-row: auto !important;
    grid-area: auto !important;
    align-self: auto !important;
    justify-self: auto !important;
    margin: 0 !important;
    max-width: none !important;
    display: flex !important;
    flex-direction: column;
  }
  .deck-content :global(.d-dynamic.is-free-pos:not([hidden])) {
    padding: 0;
    overflow: hidden;
    min-width: 0;
    min-height: 0;
  }
  .deck-content :global(.d-dynamic.is-free-pos:not([hidden]) > .fundo-dinamico) {
    flex: 1 1 auto;
    width: 100%;
    height: 100%;
    min-width: 0;
    min-height: 0;
    overflow: hidden;
  }
  .deck-divisorias {
    position: absolute;
    z-index: var(--layer-slide-detail);
    pointer-events: none;
  }
  .deck-divisoria {
    position: absolute;
    display: flex;
    align-items: center;
    justify-content: space-between;
    pointer-events: auto;
    touch-action: none;
  }
  .deck-divisoria[hidden] {
    display: none;
  }
  .deck-divisoria::before {
    content: '';
    position: absolute;
    border-radius: 999px;
    background: color-mix(in srgb, var(--accent) 72%, var(--panel));
  }
  .deck-divisoria:hover::before,
  .deck-divisoria:focus-visible::before,
  .deck-divisoria:active::before {
    background: var(--accent);
  }
  .deck-divisoria:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 1px;
    border-radius: var(--radius-sm);
  }
  .deck-divisoria--coluna {
    inset-block: 0;
    width: 16px;
    flex-direction: column;
    transform: translateX(-50%);
    cursor: col-resize;
  }
  .deck-divisoria--coluna::before {
    inset-block: 8px;
    width: 2px;
  }
  .deck-divisoria--linha {
    inset-inline: 0;
    height: 16px;
    transform: translateY(-50%);
    cursor: row-resize;
  }
  .deck-divisoria--linha::before {
    inset-inline: 8px;
    height: 2px;
  }
  .deck-divisoria-alca {
    box-sizing: border-box;
    flex: 0 0 auto;
    width: 10px;
    height: 10px;
    margin: 3px;
    border: 1.5px solid var(--accent-ink);
    border-radius: 50%;
    background: var(--panel);
    pointer-events: none;
  }
  .deck-divisoria:hover .deck-divisoria-alca,
  .deck-divisoria:focus-visible .deck-divisoria-alca,
  .deck-divisoria:active .deck-divisoria-alca {
    background: var(--accent-ink);
  }
  .deck-area-unificada {
    display: flex;
    flex-direction: column;
    min-width: 0;
    min-height: 0;
    overflow: hidden;
    border-radius: var(--deck-radius);
    box-shadow: inset 0 0 0 1px color-mix(in srgb, currentColor 22%, transparent);
    gap: calc(var(--deck-gap) * 0.25);
  }
  .deck-area-unificada > :global([data-block]) {
    flex: 1 1 0;
    min-height: 0;
    min-width: 0;
    overflow: hidden;
    margin: 0;
  }
  .deck-content[data-linhas-automaticas] .deck-area-unificada > :global([data-block]) {
    flex-basis: auto;
  }
  .deck-content > .deck-selecao-experimental {
    position: relative;
    z-index: var(--layer-slide-detail);
    align-self: stretch;
    min-height: 0;
    min-width: 0;
    padding: 0;
    background: transparent;
    border: 1px dashed var(--accent);
    border-radius: var(--deck-radius);
    cursor: pointer;
  }
  .deck-content > .deck-selecao-experimental:hover,
  .deck-content > .deck-selecao-experimental.marcada {
    border-style: solid;
    box-shadow: inset 0 0 0 2px var(--accent);
    background: color-mix(in srgb, var(--accent) 16%, transparent);
  }
  .deck-vaga-previa {
    min-height: 0;
    min-width: 0;
    border: 1px dashed var(--accent);
    border-radius: var(--deck-radius);
    pointer-events: none;
  }
</style>
