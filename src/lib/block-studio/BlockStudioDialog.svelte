<script lang="ts">
  import { accent } from '../state/accent.svelte';
  import { autossave } from '../projetos/autossave.svelte';
  import { onMount, tick, untrack } from 'svelte';
  import { idioma } from '../state/idioma.svelte';
  import { estadoEstudio, type VistaEstudio } from '../state/editorStudio.svelte';
  import { editor } from '../state/editor.svelte';
  import { deducaoAtiva } from './equacao/deducao/quadros';
  import { sessaoEstudio } from './sessao.svelte';
  import { catalogoDoTipo, ferramentasDoTipo } from './catalogo';
  import { renderizarFerramenta, ligarControles } from './ferramentas';
  import { t, rotuloTipo, rotuloGrupo } from './i18n';
  import { iconeFerramenta } from './icones';
  import {
    FERRAMENTAS_BLOQUEADAS_COM_VISUALIZACAO,
    MOTIVO_FERRAMENTA_BLOQUEADA,
    ZOOM_MIN,
    ZOOM_MAX,
    ZOOM_PADRAO,
    FERRAMENTAS_LISTA,
    normalizar,
  } from './constantesEstudio';
  import type { Slide } from '../types';
  import { inserirJunto } from '../deck/grade';
  import DeckSlide from '../components/DeckSlide.svelte';
  import ComparacaoEstudio from './comparacao/ComparacaoEstudio.svelte';
  import TimelineEstudio from './timeline/TimelineEstudio.svelte';
  import GrafosEstudio from './GrafosEstudio.svelte';
  import GrafosPalco from './grafos/GrafosPalco.svelte';
  import FormasControles from './formas/FormasControles.svelte';
  import FormasPalco from './formas/FormasPalco.svelte';
  import { validarDadosGrafos } from '../blocos/grafos/modelo';
  import { validarDadosFormas } from '../blocos/formas/modelo';
  import VideoEstudio from './video/VideoEstudio.svelte';
  import RelogioEstudio from './relogio/RelogioEstudio.svelte';
  import { BORDAS_JANELA, NOME_BORDA_JANELA, criarJanelaMonitor } from '../blocos/codigo/monitor/monitorJanela.svelte';
  import AtividadeEstudio from './atividade/AtividadeEstudio.svelte';
  import AtividadePreviaAluno from './atividade/AtividadePreviaAluno.svelte';
  import { validarDadosAtividade } from '../blocos/atividade/modelo';
  import Timeline from '../blocos/timeline/Timeline.svelte';
  import { validarDadosTimeline } from '../blocos/timeline/modelo';
  import { prepararAplicacaoReparticao, type PreviaReparticao } from '../blocos/timeline/repartir';
  import { uiComparacao } from './comparacao/ui.svelte';
  import { slugDoTitulo } from '../deck/projetos';
  import { equationLatex } from '../math/equationLatex';
  import { analisarExpressao } from './equacao/graficos/index';
  import { detectarCandidatoHeatmap } from './equacao/heatmap/render';
  import { ehCandidatoHeatmap } from './equacao/heatmap/tipos';
  import TabelaEstudio from './tabela/TabelaEstudio.svelte';
  import TabelaControles from './tabela/TabelaControles.svelte';
  import FiguraEstudio from './figura/FiguraEstudio.svelte';
  import ListaControles from './lista/ListaControles.svelte';
  import Objeto3dEstudio from './objeto3d/Objeto3dEstudio.svelte';
  import GaleriaObjeto3d from './objeto3d/GaleriaObjeto3d.svelte';
  import Objeto3d from '../blocos/objeto3d/Objeto3d.svelte';
  import { uiObjeto3d } from './objeto3d/ui.svelte';
  import { validarDadosObjeto3d } from '../blocos/objeto3d/modelo';
  import { enviarAssetObjeto3d } from '../blocos/objeto3d/arquivos';
  import DispositivoEstudio from './dispositivo/DispositivoEstudio.svelte';
  import Dispositivo from '../blocos/dispositivo/Dispositivo.svelte';
  import { uiDispositivo } from './dispositivo/ui.svelte';
  import { validarDadosDispositivo } from '../blocos/dispositivo/modelo';
  import { prepararImagemDispositivo } from '../blocos/dispositivo/assets';
  import { persistirAssetDispositivo } from '../blocos/dispositivo/arquivos';
  import DinamicoEstudio from './dinamico/DinamicoEstudio.svelte';
  import CodigoEstudio from './codigo/CodigoEstudio.svelte';
  import { validarDadosDinamico } from '../blocos/dinamico/modelo';
  import FundoDinamico from '../blocos/dinamico/FundoDinamico.svelte';
  import VazadoEstudio from './vazado/VazadoEstudio.svelte';
  import Vazado from '../blocos/vazado/Vazado.svelte';
  import { validarDadosVazado } from '../blocos/vazado/modelo';
  import type { ResultadoContrasteVazado } from '../blocos/vazado/contraste';
  import ArtigoEstudio from './artigo/ArtigoEstudio.svelte';
  import ArtigoPalco from './artigo/ArtigoPalco.svelte';
  import { uiArtigo } from './artigo/ui.svelte';
  import { validarDadosArtigo } from '../blocos/artigo/modelo';
  import type EquacaoPreviaComponent from './equacao/EquacaoPrevia.svelte';
  import type EquacaoControlesComponent from './equacao/EquacaoControles.svelte';
  import type Formas3dJanelaComponent from './cena3d/Formas3dJanela.svelte';
  import type Cena3dOpcoesComponent from './cena3d/Cena3dOpcoes.svelte';
  import {
    acoesGrafico,
    graficoAtivo as graficoEquacaoAtivo,
    heatmapAtivo as heatmapEquacaoAtivo,
    uiEquacao,
  } from './equacao/ui.svelte';
  import { uiEquacaoBusca } from './equacao/busca';
  import { labelsDasEquacoes, normalizarLabelEquacao, numerarEquacoes } from '../math/equationNumbering';
  import { SobDemanda } from '../windows/sobDemanda.svelte';
  import { skeleton as skeletonAction } from '../actions/skeleton';
  import '../blocos/titulo/titulo.css';
  import './estilos/block-studio.css';
  import './estilos/controles.css';
  import './estilos/modal-referencia.css';
  import './estilos/navegacao-opcoes.css';

  /** O estúdio é uma janela: arrasta pelo cabeçalho, redimensiona pelas laterais e pela base, e lembra posição e tamanho. */
  const janela = criarJanelaMonitor({
    storageKey: 'nuwell:block-studio-bounds',
    fontScaleStorageKey: 'nuwell:block-studio-font-scale',
    padrao: { largura: 1240, altura: 820 },
    minimo: { largura: 760, altura: 520 },
    centralizarInicial: true,
  });
  let dialogEl = $state<HTMLDialogElement>();
  let controlsEl = $state<HTMLDivElement>();
  let htmlHostEl = $state<HTMLDivElement>();
  let ultimoAlvoHtml = '';
  let larguraPrevia = $state(0);
  let previewEl = $state<HTMLElement>();
  let searchEl = $state<HTMLInputElement>();
  let pickerAberto = $state(false);
  let pickerEl = $state<HTMLDivElement>();
  let desligarControles: (() => void) | null = null;
  let devolverFoco: HTMLElement | null = null;
  let vazadoOcupado = $state(false);
  let contrasteVazado = $state<ResultadoContrasteVazado | null>(null);
  let erroContrasteVazado = $state(false);
  let analiseVisualizacoesPendente = $state(true);
  let graficoDisponivel = $state(false);
  let heatmapDisponivel = $state(false);
  let versaoAnaliseVisualizacoes = 0;
  /** A última ação de Aplicar concluiu; o rodapé confirma sem fechar a janela. */
  let aplicado = $state(false);

  // O estúdio de equação é o mais pesado: a árvore inteira dele só desce quando
  // o bloco aberto é uma equação, seguindo o padrão SobDemanda das janelas.
  const EquacaoPreviaLoader = new SobDemanda<typeof EquacaoPreviaComponent>(
    () => import('./equacao/EquacaoPrevia.svelte'),
  );
  const EquacaoControlesLoader = new SobDemanda<typeof EquacaoControlesComponent>(
    () => import('./equacao/EquacaoControles.svelte'),
  );

  // A cena 3D (painel e prévia) só é baixada quando o bloco aberto é uma cena 3D.
  const Cena3dOpcoesLoader = new SobDemanda<typeof Cena3dOpcoesComponent>(() => import('./cena3d/Cena3dOpcoes.svelte'));
  const Formas3dLoader = new SobDemanda<typeof Formas3dJanelaComponent>(() => import('./cena3d/Formas3dJanela.svelte'));
  let formas3dAberta = $state(false);

  const bloco = $derived(sessaoEstudio.rascunho);
  /** Cena 3D em "Bloco": a prévia vira o editor (Na cena | palco) e o painel da direita traz as propriedades. */
  let timelineSelecionado = $state<number | undefined>();
  let medidasTimeline = $state<{
    largura: number;
    altura: number;
    fonteData: number;
    fonteTitulo: number;
    alturaDetalhe: number;
  }>();
  const tipo = $derived(bloco?.type);
  const projetoAtual = $derived(autossave.nome || slugDoTitulo(editor.title));
  /** Prévia/upload em curso: Aplicar, Cancelar e Restaurar esperam terminar. */
  const ocupado = $derived(
    uiDispositivo.ocupado || vazadoOcupado || uiObjeto3d.ocupado || uiObjeto3d.aplicando || uiArtigo.ocupado,
  );
  const graficoAtivo = $derived(bloco?.type === 'equacao' && graficoEquacaoAtivo());
  const heatmapAtivo = $derived(bloco?.type === 'equacao' && heatmapEquacaoAtivo());
  const visualizacaoAtiva = $derived(graficoAtivo || heatmapAtivo);
  const deducaoLigada = $derived(!visualizacaoAtiva && bloco?.type === 'equacao' && Boolean(deducaoAtiva(bloco.data)));
  const blocoPreview = $derived(estadoEstudio.comparar ? sessaoEstudio.base : bloco);
  const latexEquacao = $derived(bloco?.type === 'equacao' ? equationLatex(bloco.data) : '');
  /** Escolher o modelo do objeto 3D usa a área principal para a galeria, no lugar da prévia. */
  const galeriaObjeto3dAberta = $derived(
    bloco?.type === 'objeto3d' && uiObjeto3d.catalogoAberto && estadoEstudio.ferramentaAtiva === 'object3dModel',
  );
  const ferramentaLista = $derived(FERRAMENTAS_LISTA.find((id) => id === estadoEstudio.ferramentaAtiva));
  function ferramentaBloqueada(id: string) {
    return (
      (visualizacaoAtiva && FERRAMENTAS_BLOQUEADAS_COM_VISUALIZACAO.includes(id)) ||
      // O slide mostra os passos da dedução: editar a expressão ali não mudaria nada.
      (deducaoLigada && id !== 'deducao' && FERRAMENTAS_BLOQUEADAS_COM_VISUALIZACAO.includes(id))
    );
  }
  /** Célula real do bloco no palco (fora do diálogo, com largura) — alvo da captura de pôster. */
  function celulaVisivelDoBloco(id: string): HTMLElement | undefined {
    return [...document.querySelectorAll<HTMLElement>('[data-block]')].find(
      (el) => el.dataset.block === id && !el.closest('dialog') && el.getBoundingClientRect().width > 0,
    );
  }
  function observarProporcaoTimeline(node: HTMLElement) {
    const id = sessaoEstudio.rascunho?.id;
    if (!id) return;
    const original = document.querySelector<HTMLElement>(`#main-preview [data-block="${CSS.escape(id)}"] .timeline`);
    const slide = node.querySelector<HTMLElement>('.deck-slide');
    const previa = node.querySelector<HTMLElement>('.timeline');
    const atualizar = () => {
      if (!original) return;
      const largura = original?.getBoundingClientRect().width ?? 0;
      const altura = original?.getBoundingClientRect().height ?? 0;
      if (largura > 0 && altura > 0) {
        const estilo = getComputedStyle(original);
        const tamanho = (seletor: string, fallback: number) => {
          const elemento = original.querySelector<HTMLElement>(seletor);
          return elemento ? parseFloat(getComputedStyle(elemento).fontSize) || fallback : fallback;
        };
        medidasTimeline = {
          largura: original.clientWidth,
          altura: original.clientHeight,
          fonteData: tamanho('.sonda.data', parseFloat(estilo.fontSize) || 14),
          fonteTitulo: tamanho('.sonda.titulo', 16),
          alturaDetalhe: original.querySelector<HTMLElement>('.detalhe')?.offsetHeight ?? 0,
        };
        const caixaPrevia = previa?.getBoundingClientRect();
        const caixaSlide = slide?.getBoundingClientRect();
        if (
          caixaPrevia &&
          caixaSlide &&
          caixaPrevia.width &&
          caixaPrevia.height &&
          caixaSlide.width &&
          caixaSlide.height
        ) {
          const razaoAlvo = largura / altura;
          const razaoAtual = caixaPrevia.width / caixaPrevia.height;
          if (Math.abs(razaoAlvo - razaoAtual) > 0.003) {
            slide!.style.aspectRatio = `${((caixaSlide.width / caixaSlide.height) * razaoAlvo) / razaoAtual}`;
          }
        }
      }
    };
    atualizar();
    const observer = original ? new ResizeObserver(atualizar) : null;
    if (original) observer?.observe(original);
    if (previa) observer?.observe(previa);
    return { destroy: () => observer?.disconnect() };
  }
  const catalogo = $derived(tipo ? catalogoDoTipo(tipo) : null);
  const todasFerramentas = $derived.by(() => {
    const ferramentas = tipo ? ferramentasDoTipo(tipo) : [];
    if (tipo !== 'equacao') return ferramentas;
    return ferramentas.filter(
      (tool) =>
        (tool.id !== 'plot' ||
          graficoDisponivel ||
          (analiseVisualizacoesPendente && estadoEstudio.ferramentaAtiva === 'plot')) &&
        (tool.id !== 'equationHeatmap' ||
          heatmapDisponivel ||
          (analiseVisualizacoesPendente && estadoEstudio.ferramentaAtiva === 'equationHeatmap')),
    );
  });

  /** A busca aparece nos blocos com muitas opções para localizar qualquer ajuste rapidamente. */
  const mostrarBusca = $derived(todasFerramentas.length >= 5);
  const mostrarBarraDeAbas = $derived(todasFerramentas.length > 1);

  const ferramentasVisiveis = $derived.by(() => {
    const consulta = normalizar(estadoEstudio.busca.trim());
    if (!consulta) return todasFerramentas;
    return todasFerramentas.filter((tool) => {
      const alvo = normalizar(
        `${t(tool.label)} ${rotuloGrupo(tool.group)} ${tool.terms ?? ''} ${tool.id} ${tipo === 'equacao' ? uiEquacaoBusca(tool.id) : ''}`,
      );
      return consulta.split(/\s+/).every((termo) => alvo.includes(termo));
    });
  });

  const gruposFerramentas = $derived.by(() => {
    const grupos: Array<{ id: string; label: string; tools: typeof ferramentasVisiveis }> = [];
    for (const tool of ferramentasVisiveis) {
      const existente = grupos.find((item) => item.id === tool.group);
      if (existente) existente.tools.push(tool);
      else grupos.push({ id: tool.group, label: rotuloGrupo(tool.group), tools: [tool] });
    }
    return grupos;
  });

  const ferramentaAtivaObj = $derived(
    todasFerramentas.find((tool) => tool.id === estadoEstudio.ferramentaAtiva) ?? null,
  );

  function escolherFerramentaNoPicker(id: string) {
    abrirFerramenta(id);
    pickerAberto = false;
    estadoEstudio.busca = '';
  }

  function navegarFerramenta(delta: -1 | 1) {
    const lista = todasFerramentas.filter((tool) => !ferramentaBloqueada(tool.id));
    if (lista.length <= 1) return;
    const atual = lista.findIndex((tool) => tool.id === estadoEstudio.ferramentaAtiva);
    const proximo = ((atual < 0 ? 0 : atual) + delta + lista.length) % lista.length;
    abrirFerramenta(lista[proximo]!.id);
    pickerAberto = false;
  }

  function alternarPicker() {
    pickerAberto = !pickerAberto;
    if (pickerAberto && mostrarBusca) {
      void tick().then(() => searchEl?.focus());
    }
  }

  $effect(() => {
    if (!pickerAberto) return;
    const aoClicarFora = (event: MouseEvent) => {
      if (pickerEl && !pickerEl.contains(event.target as Node)) {
        pickerAberto = false;
      }
    };
    const aoTeclar = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        pickerAberto = false;
      }
    };
    document.addEventListener('pointerdown', aoClicarFora);
    document.addEventListener('keydown', aoTeclar, true);
    return () => {
      document.removeEventListener('pointerdown', aoClicarFora);
      document.removeEventListener('keydown', aoTeclar, true);
    };
  });

  // Ferramenta ativa sempre existe: ao abrir outra sessão ou ao filtrar por busca,
  // a primeira aba disponível assume o lugar de uma ferramenta removida.
  $effect(() => {
    const lista = ferramentasVisiveis;
    if (!lista.length) return;
    if (!lista.some((tool) => tool.id === estadoEstudio.ferramentaAtiva)) {
      estadoEstudio.ferramentaAtiva = lista[0]!.id;
    }
    if (deducaoLigada && ferramentaBloqueada(estadoEstudio.ferramentaAtiva)) estadoEstudio.ferramentaAtiva = 'deducao';
  });

  /** Slide temporário com o rascunho isolado — prévia real do produto. */
  const slideBloco = $derived.by((): Slide | null => {
    const b = blocoPreview;
    const origem = sessaoEstudio.slide;
    if (!b || !origem) return null;
    return {
      ...origem,
      blocks: [{ ...b }],
      // A cena 3D ocupa a prévia inteira; os demais, meia largura.
      grid:
        b.type === 'cena3d'
          ? { base: 'grid-four', colunas: [1], linhas: [1], areas: [[b.id]] }
          : { base: 'grid-four', colunas: [1, 1], linhas: [1], areas: [[b.id, '.']] },
      layout: 'center',
      semRotulos: true,
    } as Slide;
  });

  /** Slide real com o rascunho no lugar do bloco original (para "No slide"). */
  const slideComRascunho = $derived.by((): Slide | null => {
    const b = blocoPreview;
    const origem = sessaoEstudio.slide;
    if (!b || !origem) return null;
    let grid = origem.grid;
    let depois = b.id;
    for (const novo of estadoEstudio.comparar ? [] : sessaoEstudio.blocosNovos) {
      grid = inserirJunto(grid, novo.id, depois, true);
      depois = novo.id;
    }
    return {
      ...origem,
      credit: '',
      blocks: [
        ...origem.blocks.map((item) => (item.id === b.id ? { ...b } : item)),
        ...(estadoEstudio.comparar ? [] : sessaoEstudio.blocosNovos),
      ],
      grid,
    };
  });

  // Numeração das equações do deck com o rascunho substituindo o bloco persistido.
  const numeracaoEquacoes = $derived(numerarEquacoes(editor.slides, sessaoEstudio.rascunho));

  /** O rótulo LaTeX mora no rodapé: ele vale para qualquer ferramenta de equação. */
  const equacaoDados = $derived(sessaoEstudio.rascunho?.type === 'equacao' ? sessaoEstudio.rascunho.data : null);
  const labelsEmUso = $derived(labelsDasEquacoes(editor.slides));
  const labelDuplicado = $derived.by(() => {
    const label = equacaoDados?.label?.trim();
    if (!label) return false;
    const dono = labelsEmUso.get(label);
    return dono !== undefined && dono !== sessaoEstudio.rascunho?.id;
  });
  function definirLabel(value: string) {
    const limpo = normalizarLabelEquacao(value);
    if (limpo) sessaoEstudio.atualizarDados({ label: limpo });
    else sessaoEstudio.atualizarDados({}, ['label']);
  }

  function abrirFerramenta(id: string) {
    if (ferramentaBloqueada(id)) return;
    estadoEstudio.ferramentaAtiva = id;
  }

  function selecionarEventoTimeline(indice: number) {
    timelineSelecionado = indice;
    abrirFerramenta('timelineEvents');
  }

  function aplicarReparticaoTimeline(previa: PreviaReparticao): { ok: true } | { ok: false; erro: string } {
    if (!sessaoEstudio.endereco || sessaoEstudio.rascunho?.type !== 'timeline') {
      return { ok: false, erro: 'Sessão de estúdio inválida.' };
    }
    const preparado = prepararAplicacaoReparticao(
      editor.slides,
      sessaoEstudio.endereco.slideId,
      sessaoEstudio.rascunho,
      previa,
    );
    if (!preparado.ok) return { ok: false, erro: preparado.reason };
    const resultado = editor.aplicarOperacoes(preparado.ops);
    if (!resultado.ok) return resultado;
    const indiceBase = editor.slides.findIndex((slide) => slide.id === preparado.slideId);
    if (indiceBase >= 0) editor.selectSlide(indiceBase);
    fechar();
    return { ok: true };
  }

  /** `fecharDepois`: "Aplicar e fechar" grava e fecha; "Aplicar" grava e segue ajustando. */
  async function aplicar(fecharDepois = false) {
    estadoEstudio.mensagem = '';
    if (
      bloco?.type === 'codigo' &&
      controlsEl?.querySelector<HTMLInputElement>('input[data-k="linhasDestacadas"]:invalid')
    ) {
      estadoEstudio.mensagem = t('code.linesInvalid');
      controlsEl.querySelector<HTMLInputElement>('input[data-k="linhasDestacadas"]')?.reportValidity();
      return;
    }
    if (ocupado) return;
    if (bloco?.type === 'objeto3d') {
      await tick(); // Confirma os campos sincronizados pelo último gesto antes de capturar o poster.
      const erro = validarDadosObjeto3d(bloco.data);
      if (erro) {
        estadoEstudio.mensagem = erro;
        return;
      }
      const credito = bloco.data.credito;
      if (
        bloco.data.modelo.arquivo &&
        credito.exigeAtribuicao &&
        (!credito.autor.trim() || !credito.licenca.trim() || !credito.fonte.trim())
      ) {
        estadoEstudio.mensagem = 'Preencha autor, licença e fonte do modelo.';
        return;
      }
      if (bloco.data.modelo.arquivo) {
        const endereco = sessaoEstudio.endereco;
        uiObjeto3d.aplicando = true;
        uiObjeto3d.erro = '';
        try {
          if (!uiObjeto3d.controle) throw new Error('Aguarde a prévia do modelo antes de aplicar.');
          const celula = celulaVisivelDoBloco(bloco.id);
          const rect = celula?.getBoundingClientRect();
          const blob = await uiObjeto3d.controle.capturar(rect?.height ? rect.width / rect.height : undefined);
          if (sessaoEstudio.endereco !== endereco) return;
          const imagem = await enviarAssetObjeto3d(projetoAtual, 'imagens', blob);
          if (sessaoEstudio.endereco !== endereco) return;
          const bitmap = await createImageBitmap(blob);
          const proporcao = bitmap.width / bitmap.height;
          bitmap.close();
          sessaoEstudio.atualizarDados({ poster: { imagem, proporcao } });
        } catch (e) {
          uiObjeto3d.erro = e instanceof Error ? e.message : String(e);
          estadoEstudio.mensagem = uiObjeto3d.erro;
          return;
        } finally {
          uiObjeto3d.aplicando = false;
        }
      }
    }
    if (bloco?.type === 'dispositivo') {
      const erro = validarDadosDispositivo(bloco.data);
      if (erro) {
        estadoEstudio.mensagem = erro;
        return;
      }
      const endereco = sessaoEstudio.endereco;
      const projetoDispositivo = projetoAtual;
      const dadosDispositivo = JSON.parse(JSON.stringify(bloco.data)) as typeof bloco.data;
      const atual = () => sessaoEstudio.endereco === endereco && projetoAtual === projetoDispositivo;
      uiDispositivo.ocupado = true;
      uiDispositivo.erro = '';
      try {
        if (!uiDispositivo.capturar) throw new Error('Aguarde a prévia antes de aplicar.');
        const celula = celulaVisivelDoBloco(bloco.id);
        const alvo = bloco.data.sangria ? celula?.closest('.deck-slide') : celula;
        const rect = alvo?.getBoundingClientRect();
        const blob = await uiDispositivo.capturar(rect && rect.height ? rect.width / rect.height : undefined);
        if (!atual()) return;
        const preparado = await prepararImagemDispositivo(blob);
        if (!atual()) return;
        const resultado = await persistirAssetDispositivo(
          projetoDispositivo,
          dadosDispositivo,
          'poster',
          preparado,
          {},
          preparado.largura / preparado.altura,
        );
        if (!atual()) return;
        sessaoEstudio.atualizarDados({ poster: resultado.dados.poster });
      } catch (e) {
        uiDispositivo.erro = e instanceof Error ? e.message : String(e);
        estadoEstudio.mensagem = uiDispositivo.erro;
        return;
      } finally {
        uiDispositivo.ocupado = false;
      }
    }
    if (bloco?.type === 'comparacao') {
      const endereco = sessaoEstudio.endereco;
      const result = await uiComparacao.aplicar();
      if (sessaoEstudio.endereco !== endereco) return;
      if (!result.ok) {
        estadoEstudio.mensagem = result.erro;
        return;
      }
      fechar();
      return;
    }
    if (graficoAtivo && !uiEquacao.pronto) {
      estadoEstudio.mensagem = uiEquacao.erro || 'Aguarde a geração do gráfico antes de aplicar.';
      return;
    }
    if (bloco?.type === 'grafos') {
      const erro = validarDadosGrafos(bloco.data);
      if (erro) {
        estadoEstudio.mensagem = erro;
        return;
      }
    }
    if (bloco?.type === 'formas') {
      const erro = validarDadosFormas(bloco.data);
      if (erro) {
        estadoEstudio.mensagem = erro;
        return;
      }
    }
    if (bloco?.type === 'timeline') {
      const erro = validarDadosTimeline(bloco.data);
      if (erro) {
        estadoEstudio.mensagem = erro;
        return;
      }
    }
    if (bloco?.type === 'atividade') {
      const erro = validarDadosAtividade(bloco.data);
      if (erro) {
        estadoEstudio.mensagem = erro;
        return;
      }
    }
    if (bloco?.type === 'dinamico') {
      const erro = validarDadosDinamico(bloco.data);
      if (erro) {
        estadoEstudio.mensagem = erro;
        return;
      }
    }
    if (bloco?.type === 'vazado') {
      const erro = validarDadosVazado(bloco.data);
      if (erro) {
        estadoEstudio.mensagem = erro;
        return;
      }
    }
    if (bloco?.type === 'artigo') {
      const erro = validarDadosArtigo(bloco.data);
      if (erro) {
        estadoEstudio.mensagem = erro;
        return;
      }
    }
    if (bloco?.type === 'equacao') acoesGrafico.atual?.guardarCamera();
    const resultado = sessaoEstudio.aplicar();
    if (!resultado.ok) {
      estadoEstudio.mensagem = resultado.erro;
      return;
    }
    void autossave.forcarSalvar();
    // A sessão já renovou a base: o próximo Aplicar parte deste estado.
    aplicado = true;
    if (fecharDepois) fechar();
  }

  function fechar() {
    if (ocupado) return;
    const foco = devolverFoco;
    if (bloco?.type === 'comparacao') uiComparacao.limpar();
    contrasteVazado = null;
    erroContrasteVazado = false;
    uiObjeto3d.catalogoAberto = false;
    estadoEstudio.fechar();
    void tick().then(() => foco?.focus?.({ preventScroll: true }));
  }

  function cancelar() {
    fechar();
  }

  $effect(() => {
    void sessaoEstudio.endereco;
    formas3dAberta = untrack(() => sessaoEstudio.rascunho?.type === 'cena3d');
    if (untrack(() => formas3dAberta))
      void Formas3dLoader.pedir().catch((erro) => {
        console.warn('[nuwell:lazy] Falha ao carregar o editor de formas 3D:', erro);
        formas3dAberta = false;
      });
  });

  /** "Concluir" do editor de formas 3D: grava pelo mesmo caminho do estúdio (desfazer e autosave do site). */
  function concluirFormas3d(patch: Record<string, unknown>, unset: string[]): string | null {
    sessaoEstudio.atualizarDados(patch, unset);
    const resultado = sessaoEstudio.aplicar();
    if (!resultado.ok) return resultado.erro;
    queueMicrotask(() => {
      formas3dAberta = false;
      fechar();
    });
    return null;
  }

  function restaurar() {
    if (ocupado) return;
    if (bloco?.type === 'comparacao') uiComparacao.restaurar();
    else sessaoEstudio.restaurar();
    estadoEstudio.mensagem = t('studio.restored');
  }

  function definirVista(vista: VistaEstudio) {
    estadoEstudio.vista = vista;
  }

  function zoom(delta: number) {
    estadoEstudio.zoom = Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, estadoEstudio.zoom + delta));
  }

  function tecla(event: KeyboardEvent) {
    if (bloco?.type === 'figura') return;
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      cancelar();
    }
  }

  $effect(() => {
    void sessaoEstudio.endereco?.blockId;
    aplicado = false;
  });

  $effect(() => {
    if (sessaoEstudio.sujo) aplicado = false;
  });

  $effect(() => {
    const expressao = latexEquacao;
    const versao = ++versaoAnaliseVisualizacoes;
    analiseVisualizacoesPendente = true;
    graficoDisponivel = false;
    heatmapDisponivel = false;
    if (!expressao.trim()) {
      analiseVisualizacoesPendente = false;
      limparVisualizacoesIndisponiveis();
      return;
    }

    void analisarExpressao(expressao)
      .then(async (analysis) => {
        const heatmap = await detectarCandidatoHeatmap(expressao, analysis);
        if (versao !== versaoAnaliseVisualizacoes) return;
        graficoDisponivel = analysis.candidates.some(
          (candidate) => candidate.kind === 'plot' && !ehCandidatoHeatmap(candidate),
        );
        heatmapDisponivel = Boolean(heatmap);
        analiseVisualizacoesPendente = false;
        limparVisualizacoesIndisponiveis();
      })
      .catch((error) => {
        if (versao !== versaoAnaliseVisualizacoes) return;
        analiseVisualizacoesPendente = false;
        console.error('[nuwell:equacao] Falha ao analisar as visualizações:', error);
        untrack(() => {
          if (estadoEstudio.ferramentaAtiva === 'plot' || estadoEstudio.ferramentaAtiva === 'equationHeatmap') {
            estadoEstudio.ferramentaAtiva = ferramentasDoTipo('equacao')[0]?.id ?? '';
          }
        });
      });

    return () => {
      if (versao === versaoAnaliseVisualizacoes) versaoAnaliseVisualizacoes++;
    };
  });

  function limparVisualizacoesIndisponiveis() {
    untrack(() => {
      if (!graficoDisponivel && bloco?.type === 'equacao' && bloco.data.grafico?.ativo) {
        sessaoEstudio.atualizarDados({ grafico: { ...bloco.data.grafico, ativo: false } });
      }
      if (!heatmapDisponivel && bloco?.type === 'equacao' && bloco.data.heatmap?.ativo) {
        sessaoEstudio.atualizarDados({ heatmap: { ...bloco.data.heatmap, ativo: false } });
      }
      if (!graficoDisponivel && estadoEstudio.ferramentaAtiva === 'plot')
        estadoEstudio.ferramentaAtiva = ferramentasDoTipo('equacao')[0]?.id ?? '';
      if (!heatmapDisponivel && estadoEstudio.ferramentaAtiva === 'equationHeatmap')
        estadoEstudio.ferramentaAtiva = ferramentasDoTipo('equacao')[0]?.id ?? '';
    });
  }

  $effect(() => {
    if (tipo !== 'equacao') return;
    void EquacaoPreviaLoader.pedir().catch((erro) =>
      console.warn('[nuwell:lazy] Falha ao carregar a prévia da equação:', erro),
    );
    void EquacaoControlesLoader.pedir().catch((erro) =>
      console.warn('[nuwell:lazy] Falha ao carregar os controles da equação:', erro),
    );
  });

  $effect(() => {
    if (tipo !== 'cena3d') return;
    void Cena3dOpcoesLoader.pedir().catch((erro) =>
      console.warn('[nuwell:lazy] Falha ao carregar as opções da cena 3D:', erro),
    );
  });

  $effect(() => {
    void sessaoEstudio.endereco;
    untrack(() => {
      uiDispositivo.erro = '';
      uiObjeto3d.erro = '';
      uiObjeto3d.clipes = [];
      uiObjeto3d.modo = 'camera';
      uiObjeto3d.testar = false;
      uiObjeto3d.selecionado = '';
      uiObjeto3d.catalogoAberto =
        sessaoEstudio.rascunho?.type === 'objeto3d' && !sessaoEstudio.rascunho.data.modelo.arquivo;
    });
  });

  let contextoComparacao: { endereco: typeof sessaoEstudio.endereco; projeto: string } | null = null;
  $effect(() => {
    const endereco = sessaoEstudio.endereco;
    const projeto = projetoAtual;
    if (tipo !== 'comparacao' || !endereco) {
      contextoComparacao = null;
      return;
    }
    if (contextoComparacao?.endereco === endereco && contextoComparacao.projeto !== projeto) {
      contextoComparacao = null;
      untrack(fechar);
      return;
    }
    contextoComparacao = { endereco, projeto };
    untrack(() => uiComparacao.iniciar(projeto, endereco));
    return () => uiComparacao.limpar();
  });

  const TIPOS_ESTUDIO_SVELTE = new Set([
    'grafos',
    'formas',
    'timeline',
    'video',
    'relogio',
    'atividade',
    'comparacao',
    'equacao',
    'objeto3d',
    'cena3d',
    'dispositivo',
    'dinamico',
    'codigo',
    'tabela',
    'vazado',
    'artigo',
  ]);

  const htmlControles = $derived.by(() => {
    void accent.value; // As amostras e o HEX acompanham o destaque ativo.
    const ativa = estadoEstudio.ferramentaAtiva;
    const alvo = bloco;
    if (!ativa || !alvo || TIPOS_ESTUDIO_SVELTE.has(alvo.type) || (alvo.type === 'lista' && ferramentaLista)) return '';
    try {
      return renderizarFerramenta(alvo.type, ativa, alvo);
    } catch (error) {
      console.error('[nuwell:estudio]', error);
      return `<p class="studio-control-note">${t('studio.error')}</p>`;
    }
  });

  $effect(() => {
    // Atualiza o HTML dos controles sem destruir o campo enquanto o usuário digita ou arrasta.
    const html = htmlControles;
    const raiz = htmlHostEl;
    const chaveAlvo = `${bloco?.id ?? ''}:${estadoEstudio.ferramentaAtiva}`;
    if (!raiz) {
      desligarControles?.();
      desligarControles = null;
      ultimoAlvoHtml = '';
      return;
    }
    const ativo = document.activeElement;
    const editandoCampo =
      ultimoAlvoHtml === chaveAlvo &&
      ativo instanceof HTMLElement &&
      raiz.contains(ativo) &&
      (ativo instanceof HTMLTextAreaElement ||
        (ativo instanceof HTMLInputElement &&
          (ativo.type === 'text' || ativo.type === 'range' || ativo.type === 'color')));
    if (!editandoCampo) {
      raiz.innerHTML = html;
      ultimoAlvoHtml = chaveAlvo;
    }
    desligarControles?.();
    desligarControles = null;
    if (!html) return;
    desligarControles = ligarControles(raiz, previewEl ?? raiz);
  });

  $effect(() => {
    // Uma nova sessão também precisa reabrir o elemento se o close anterior
    // ainda estiver na fila de eventos nativos do navegador.
    if (!estadoEstudio.aberto || !sessaoEstudio.endereco || !dialogEl) return;
    if (!dialogEl.open) {
      devolverFoco = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      janela.sincronizarViewport();
      dialogEl.showModal();
      void tick().then(() => (searchEl?.isConnected ? searchEl : dialogEl)?.focus({ preventScroll: true }));
    }
    return () => {
      desligarControles?.();
      desligarControles = null;
    };
  });

  onMount(() => {
    return () => {
      desligarControles?.();
    };
  });

  const rotuloAbertura = $derived.by(() => {
    if (!bloco) return '';
    const base = t('studio.editType', {
      type: rotuloTipo(bloco.type).toLocaleLowerCase(idioma.atual).replace('3d', '3D'),
    });
    const ferramenta = estadoEstudio.ferramentaAtiva
      ? todasFerramentas.find((tool) => tool.id === estadoEstudio.ferramentaAtiva)
      : null;
    return ferramenta ? `${base} · ${t(ferramenta.label)}` : base;
  });
</script>

{#snippet objeto3dNoSlide()}<Objeto3d
    dados={blocoPreview?.type === 'objeto3d' ? blocoPreview.data : (bloco!.data as never)}
    projeto={projetoAtual}
    editavel={!estadoEstudio.comparar && !uiObjeto3d.testar}
    apresentacao={uiObjeto3d.testar}
    modo={uiObjeto3d.modo}
    onchange={(patch) => sessaoEstudio.atualizarDados(patch)}
    oncontrole={(controle) => (uiObjeto3d.controle = controle)}
    onpronto={(clipes) => (uiObjeto3d.clipes = clipes)}
    onponto={(ponto) => {
      if (bloco?.type === 'objeto3d' && uiObjeto3d.selecionado)
        sessaoEstudio.atualizarDados({
          rotulos: bloco.data.rotulos.map((r) => (r.id === uiObjeto3d.selecionado ? { ...r, ponto } : r)),
        });
    }}
  />{/snippet}

{#snippet dispositivoNoSlide()}<Dispositivo
    dados={blocoPreview?.type === 'dispositivo' ? blocoPreview.data : (bloco!.data as never)}
    projeto={projetoAtual}
    editavel={!estadoEstudio.comparar}
    modo={estadoEstudio.ferramentaAtiva === 'deviceSize' ? 'mover' : 'girar'}
    onchange={(patch) => sessaoEstudio.atualizarDados(patch)}
    oncaptura={(capturar) => {
      uiDispositivo.capturar = capturar;
      return () => {
        if (uiDispositivo.capturar === capturar) uiDispositivo.capturar = null;
      };
    }}
  />{/snippet}

{#snippet comparacaoNoSlide()}<ComparacaoEstudio />{/snippet}
{#snippet timelineNoSlide()}<Timeline
    dados={blocoPreview?.type === 'timeline' ? blocoPreview.data : (bloco!.data as never)}
    projeto={projetoAtual}
    selecionado={estadoEstudio.comparar ? undefined : timelineSelecionado}
    onselecionar={selecionarEventoTimeline}
    idioma={idioma.atual}
  />{/snippet}
{#snippet dinamicoNoSlide()}<FundoDinamico
    dados={blocoPreview?.type === 'dinamico' ? blocoPreview.data : bloco?.type === 'dinamico' ? bloco.data : {}}
    animar
    idioma={idioma.atual}
  />{/snippet}
{#snippet vazadoNoSlide()}
  {#if blocoPreview?.type === 'vazado'}
    <Vazado
      dados={blocoPreview.data}
      apresentacaoAtiva={estadoEstudio.ferramentaAtiva === 'vazadoMotion' && !estadoEstudio.comparar}
      projeto={projetoAtual}
      avisosDeAutoria
      editavel={!estadoEstudio.comparar}
      onfoco={(foco) => sessaoEstudio.atualizarDados({ fundo: { ...blocoPreview.data.fundo, foco } })}
      oncontraste={(resultado, erro) => {
        contrasteVazado = resultado;
        erroContrasteVazado = erro;
      }}
    />
  {/if}
{/snippet}

{#snippet visualizacaoNoSlide()}
  {#if EquacaoPreviaLoader.componente}{@const Previa = EquacaoPreviaLoader.componente}<Previa compacto />{/if}
{/snippet}

<svelte:window onkeydown={tecla} onresize={() => janela.sincronizarViewport()} />

{#if estadoEstudio.aberto && bloco && catalogo}
  {#if bloco.type === 'figura'}
    <!-- Uma montagem por sessão: abrir outra figura (ou a mesma de novo) com o estado
         ainda "aberto" reaproveitaria o componente, e o onMount que chama o runtime
         não rodaria — o clique em "Configurar bloco" não faria nada. -->
    {#key sessaoEstudio.endereco}<FiguraEstudio />{/key}
  {:else}
    <dialog
      bind:this={dialogEl}
      class="generic-studio block-studio-reference is-flutuante"
      style:visibility={formas3dAberta && bloco.type === 'cena3d' ? 'hidden' : undefined}
      aria-label={rotuloAbertura}
      style:left={`${janela.retangulo.x}px`}
      style:top={`${janela.retangulo.y}px`}
      style:width={`${janela.retangulo.largura}px`}
      style:height={`${janela.retangulo.altura}px`}
      onclose={() => {
        // close é assíncrono: uma janela já reaberta pertence à sessão nova.
        if (!dialogEl?.open) cancelar();
      }}
    >
      <div class="titulo-editor">
        <div class="q-studio" data-open="true">
          <!-- svelte-ignore a11y_no_static_element_interactions -->
          <header
            class="studio-header"
            onpointerdown={(evento) => janela.iniciarGesto(evento, 'arrasto')}
            onpointermove={janela.moverGesto}
            onpointerup={janela.encerrarGesto}
            onpointercancel={janela.encerrarGesto}
            inert={uiObjeto3d.aplicando ||
              (bloco.type === 'dispositivo' && uiDispositivo.ocupado) ||
              (bloco.type === 'vazado' && vazadoOcupado) ||
              (bloco.type === 'artigo' && uiArtigo.ocupado)}
          >
            <div class="identity">
              <span class="type-symbol" aria-hidden="true">
                <svg
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  stroke-width="1.5"
                  stroke-linecap="round"
                  stroke-linejoin="round"
                >
                  <path d={bloco.type === 'equacao' ? 'M18 4H6l6 8-6 8h12' : 'M5 5h14M5 10h14M5 15h9M5 20h7'} />
                </svg>
              </span>
              <div><h2 data-host-title>{rotuloAbertura}</h2></div>
            </div>
            <div class="header-actions">
              <button
                type="button"
                data-host-compare
                aria-pressed={estadoEstudio.comparar}
                onclick={() => (estadoEstudio.comparar = !estadoEstudio.comparar)}
              >
                {estadoEstudio.comparar ? t('studio.edited') : t('studio.compare')}
              </button>
              <button type="button" class="icon-button" aria-label={t('studio.close')} onclick={cancelar}>
                <svg
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  stroke-width="1.5"
                  stroke-linecap="round"
                  aria-hidden="true"
                >
                  <path d="m6 6 12 12M18 6 6 18" />
                </svg>
              </button>
            </div>
          </header>

          <div
            class="studio-body"
            inert={uiObjeto3d.aplicando ||
              (bloco.type === 'dispositivo' && uiDispositivo.ocupado) ||
              (bloco.type === 'vazado' && vazadoOcupado) ||
              (bloco.type === 'artigo' && uiArtigo.ocupado)}
          >
            <section class="preview" aria-label={t('studio.view')}>
              <header class="preview-toolbar">
                <div class="view-switch" role="group" aria-label={t('studio.viewSwitch')}>
                  <button
                    type="button"
                    data-host-view="block"
                    aria-pressed={estadoEstudio.vista === 'bloco'}
                    onclick={() => definirVista('bloco')}
                  >
                    <span>{bloco.type === 'atividade' ? t('studio.viewStudent') : t('studio.viewBlock')}</span>
                  </button>
                  <button
                    type="button"
                    data-host-view="slide"
                    aria-pressed={estadoEstudio.vista === 'slide'}
                    onclick={() => definirVista('slide')}
                  >
                    <span>{t('studio.viewSlide')}</span>
                  </button>
                </div>
                <div class="zoom">
                  <button
                    type="button"
                    class="icon-button"
                    aria-label={idioma.atual === 'en-US' ? 'Zoom out' : 'Diminuir zoom'}
                    onclick={() => zoom(-10)}
                  >
                    <svg
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      stroke-width="1.5"
                      stroke-linecap="round"
                      aria-hidden="true"
                    >
                      <path d="M5 12h14" />
                    </svg>
                  </button>
                  <button type="button" data-host-fit onclick={() => (estadoEstudio.zoom = ZOOM_PADRAO)}>
                    <output>{estadoEstudio.zoom}%</output>
                  </button>
                  <button
                    type="button"
                    class="icon-button"
                    aria-label={idioma.atual === 'en-US' ? 'Zoom in' : 'Aumentar zoom'}
                    onclick={() => zoom(10)}
                  >
                    <svg
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      stroke-width="1.5"
                      stroke-linecap="round"
                      aria-hidden="true"
                    >
                      <path d="M5 12h14M12 5v14" />
                    </svg>
                  </button>
                </div>
              </header>
              <div class="preview-canvas">
                {#if galeriaObjeto3dAberta}<GaleriaObjeto3d />{:else}
                  <div class="studio-preview-frame" bind:clientWidth={larguraPrevia}>
                    <div
                      class="generic-preview-content"
                      class:is-comparing={estadoEstudio.comparar}
                      style:width={larguraPrevia ? `${larguraPrevia}px` : undefined}
                      style:zoom={`${estadoEstudio.zoom}%`}
                      bind:this={previewEl}
                    >
                      {#if estadoEstudio.vista === 'bloco' && estadoEstudio.comparar && slideBloco}
                        <DeckSlide
                          projeto={autossave.nome || ''}
                          slide={slideBloco}
                          equationNumbers={numeracaoEquacoes}
                          ariaHidden
                          unlabelled
                          skeleton={false}
                        />
                      {:else if estadoEstudio.vista === 'bloco' && bloco.type === 'formas'}
                        <FormasPalco onferramenta={abrirFerramenta} />
                      {:else if estadoEstudio.vista === 'bloco' && bloco.type === 'grafos'}
                        <GrafosPalco onferramenta={abrirFerramenta} projeto={projetoAtual} />
                      {:else if estadoEstudio.vista === 'bloco' && bloco.type === 'objeto3d'}
                        <DeckSlide
                          projeto={autossave.nome || ''}
                          slide={slideBloco!}
                          unlabelled
                          skeleton={false}
                          previewBlockId={bloco.id}
                          blockPreview={objeto3dNoSlide}
                        />
                      {:else if estadoEstudio.vista === 'bloco' && bloco.type === 'dispositivo'}
                        <DeckSlide
                          projeto={autossave.nome || ''}
                          slide={slideBloco!}
                          unlabelled
                          skeleton={false}
                          previewBlockId={bloco.id}
                          blockPreview={dispositivoNoSlide}
                        />
                      {:else if estadoEstudio.vista === 'bloco' && bloco.type === 'dinamico'}
                        <DeckSlide
                          projeto={autossave.nome || ''}
                          slide={slideBloco!}
                          equationNumbers={numeracaoEquacoes}
                          unlabelled
                          skeleton={false}
                          previewBlockId={bloco.id}
                          blockPreview={dinamicoNoSlide}
                        />
                      {:else if estadoEstudio.vista === 'bloco' && bloco.type === 'vazado'}
                        <DeckSlide
                          projeto={autossave.nome || ''}
                          slide={slideBloco!}
                          unlabelled
                          skeleton={false}
                          previewBlockId={bloco.id}
                          blockPreview={vazadoNoSlide}
                        />
                      {:else if estadoEstudio.vista === 'bloco' && bloco.type === 'artigo'}
                        <ArtigoPalco
                          dados={bloco.data}
                          projeto={projetoAtual}
                          atualizar={(patch, unset = []) => sessaoEstudio.atualizarDados(patch, unset)}
                        />
                      {:else if estadoEstudio.vista === 'bloco' && bloco.type === 'tabela'}
                        <TabelaEstudio modo={estadoEstudio.ferramentaAtiva || 'editTable'} />
                      {:else if estadoEstudio.vista === 'bloco' && bloco.type === 'equacao'}
                        {#if EquacaoPreviaLoader.componente}{@const Previa = EquacaoPreviaLoader.componente}<Previa
                          />{:else}<div
                            class="eq-preview-loading"
                            style="min-height:240px"
                            use:skeletonAction={true}
                          ></div>{/if}
                      {:else if estadoEstudio.vista === 'bloco' && bloco.type === 'timeline' && slideBloco}
                        <div class="timeline-estudio-preview" use:observarProporcaoTimeline>
                          <DeckSlide
                            projeto={autossave.nome || ''}
                            slide={slideBloco}
                            unlabelled
                            skeleton={false}
                            previewBlockId={bloco.id}
                            blockPreview={timelineNoSlide}
                          />
                        </div>
                      {:else if estadoEstudio.vista === 'bloco' && bloco.type === 'atividade' && slideComRascunho}
                        <AtividadePreviaAluno slide={slideComRascunho} {bloco} idioma={idioma.atual} />
                      {:else if estadoEstudio.vista === 'bloco' && bloco.type === 'comparacao' && slideBloco}
                        <DeckSlide
                          projeto={projetoAtual}
                          slide={slideBloco}
                          unlabelled
                          previewBlockId={bloco.id}
                          blockPreview={comparacaoNoSlide}
                        />
                      {:else if estadoEstudio.vista === 'bloco' && slideBloco}
                        <DeckSlide
                          projeto={autossave.nome || ''}
                          slide={slideBloco}
                          equationNumbers={numeracaoEquacoes}
                          ariaHidden
                          unlabelled
                        />
                      {:else if estadoEstudio.vista === 'slide' && slideComRascunho}
                        <div class="real-slide-preview">
                          <DeckSlide
                            projeto={autossave.nome || ''}
                            slide={slideComRascunho}
                            equationNumbers={numeracaoEquacoes}
                            ariaHidden={bloco.type !== 'comparacao'}
                            unlabelled
                            highlight={bloco.id}
                            selected={bloco.id}
                            previewBlockId={bloco.id}
                            blockPreview={!estadoEstudio.comparar && bloco.type === 'objeto3d'
                              ? objeto3dNoSlide
                              : !estadoEstudio.comparar && bloco.type === 'dispositivo'
                                ? dispositivoNoSlide
                                : !estadoEstudio.comparar && bloco.type === 'comparacao'
                                  ? comparacaoNoSlide
                                  : bloco.type === 'vazado'
                                    ? vazadoNoSlide
                                    : !estadoEstudio.comparar && bloco.type === 'equacao' && visualizacaoAtiva
                                      ? visualizacaoNoSlide
                                      : undefined}
                          />
                        </div>
                      {/if}
                    </div>
                  </div>
                {/if}
              </div>
            </section>

            <aside class="settings-panel">
              {#if mostrarBarraDeAbas}
                <div class="studio-picker" bind:this={pickerEl}>
                  <div class="studio-picker-bar">
                    <button
                      type="button"
                      class="studio-picker-trigger"
                      aria-haspopup="listbox"
                      aria-expanded={pickerAberto}
                      aria-controls="studio-picker-popover"
                      onclick={alternarPicker}
                    >
                      <span class="studio-picker-crumb">
                        {#if ferramentaAtivaObj}
                          <small>{rotuloGrupo(ferramentaAtivaObj.group)}</small>
                          <span class="studio-picker-sep" aria-hidden="true">›</span>
                          <strong>{t(ferramentaAtivaObj.label)}</strong>
                        {/if}
                      </span>
                      <span class="studio-picker-caret" aria-hidden="true">▾</span>
                    </button>
                    <button
                      type="button"
                      class="studio-picker-step"
                      aria-label="Seção anterior"
                      title="Seção anterior"
                      onclick={() => navegarFerramenta(-1)}
                    >
                      ‹
                    </button>
                    <button
                      type="button"
                      class="studio-picker-step"
                      aria-label="Próxima seção"
                      title="Próxima seção"
                      onclick={() => navegarFerramenta(1)}
                    >
                      ›
                    </button>
                  </div>

                  <div id="studio-picker-popover" class="studio-picker-popover" hidden={!pickerAberto}>
                    {#if mostrarBusca}
                      <label class="studio-picker-search">
                        <svg
                          viewBox="0 0 24 24"
                          fill="none"
                          stroke="currentColor"
                          stroke-width="1.6"
                          stroke-linecap="round"
                          aria-hidden="true"
                        >
                          <circle cx="10.5" cy="10.5" r="6.5" /><path d="m16 16 4 4" />
                        </svg>
                        <input
                          bind:this={searchEl}
                          type="search"
                          class="studio-search"
                          placeholder={t('studio.searchPlaceholder')}
                          aria-label={t('studio.search')}
                          bind:value={estadoEstudio.busca}
                        />
                      </label>
                    {/if}
                    <div
                      class="studio-picker-groups"
                      role="tablist"
                      aria-orientation="vertical"
                      aria-label={t('studio.tools')}
                    >
                      {#each gruposFerramentas as grupo (grupo.id)}
                        <div class="studio-picker-group">
                          <span>{grupo.label}</span>
                          {#each grupo.tools as tool (tool.id)}
                            <button
                              type="button"
                              role="tab"
                              class="studio-picker-item studio-tab"
                              class:is-active={estadoEstudio.ferramentaAtiva === tool.id}
                              id={`studio-tab-${tool.id}`}
                              aria-selected={estadoEstudio.ferramentaAtiva === tool.id}
                              aria-controls="studio-tool-panel"
                              data-studio-tab={tool.id}
                              data-module-tool={tool.id}
                              data-options-open={tool.id}
                              disabled={ferramentaBloqueada(tool.id)}
                              title={ferramentaBloqueada(tool.id)
                                ? deducaoLigada
                                  ? 'Desligue a dedução animada para editar a expressão'
                                  : MOTIVO_FERRAMENTA_BLOQUEADA
                                : t(tool.label)}
                              onclick={() => escolherFerramentaNoPicker(tool.id)}
                            >
                              <span class="studio-picker-item-label">
                                <!-- eslint-disable-next-line svelte/no-at-html-tags -- SVG estático montado por iconeFerramenta (paths fixos em icones.ts) -->
                                {@html iconeFerramenta(tool.icon ?? tool.id)}
                                <span>{t(tool.label)}</span>
                              </span>
                              {#if estadoEstudio.ferramentaAtiva === tool.id}
                                <span class="studio-picker-check" aria-hidden="true">✓</span>
                              {/if}
                            </button>
                          {/each}
                        </div>
                      {/each}
                      {#if gruposFerramentas.length === 0}
                        <p class="studio-picker-empty">{t('studio.noResults')}</p>
                      {/if}
                    </div>
                  </div>
                </div>
              {/if}

              <div class="panel-content" data-host-panel>
                {#if visualizacaoAtiva}<div class="studio-controls eq-visualization-active-note">
                    <p class="studio-control-note">
                      O bloco está exibindo uma visualização. Desative-a no controle correspondente para editar a
                      expressão ou suas anotações.
                    </p>
                  </div>{/if}
                {#if ferramentasVisiveis.length && estadoEstudio.ferramentaAtiva}
                  <div class="studio-options-detail">
                    <section
                      id="studio-tool-panel"
                      class="tool studio-tool is-expanded"
                      aria-labelledby={mostrarBarraDeAbas ? `studio-tab-${estadoEstudio.ferramentaAtiva}` : undefined}
                      data-tool={estadoEstudio.ferramentaAtiva}
                    >
                      <header class="studio-section-heading">
                        {#if ferramentaAtivaObj && mostrarBarraDeAbas}
                          <span class="studio-section-eyebrow">{rotuloGrupo(ferramentaAtivaObj.group)}</span>
                        {/if}
                        <h3>
                          {t(ferramentaAtivaObj?.label ?? '')}
                        </h3>
                      </header>
                      <div
                        class="tool-content block-studio-controls studio-controls"
                        data-tool-slot
                        bind:this={controlsEl}
                      >
                        {#if bloco.type === 'grafos'}
                          <GrafosEstudio
                            idioma={idioma.atual}
                            projeto={projetoAtual}
                            dados={bloco.data}
                            aparencia={bloco.aparencia ?? {}}
                            ferramenta={estadoEstudio.ferramentaAtiva}
                            aula={estadoEstudio.ferramentaAtiva === 'grafosAula'}
                            atualizar={(patch) => sessaoEstudio.atualizarDados(patch)}
                            atualizarAparencia={(patch) => sessaoEstudio.atualizarAparencia(patch)}
                          />
                        {:else if bloco.type === 'formas'}
                          <FormasControles ferramenta={estadoEstudio.ferramentaAtiva} onferramenta={abrirFerramenta} />
                        {:else if bloco.type === 'timeline'}
                          <TimelineEstudio
                            dados={bloco.data}
                            atualizar={(patch, unset = []) => sessaoEstudio.atualizarDados(patch, unset)}
                            ferramenta={estadoEstudio.ferramentaAtiva}
                            selecionado={timelineSelecionado}
                            onselecionar={selecionarEventoTimeline}
                            medidas={medidasTimeline}
                            projeto={projetoAtual}
                            idioma={idioma.atual}
                            slides={editor.slides}
                            slideId={sessaoEstudio.endereco?.slideId}
                            {bloco}
                            eventosBase={sessaoEstudio.base?.type === 'timeline'
                              ? sessaoEstudio.base.data.eventos.length
                              : undefined}
                            onrepartir={aplicarReparticaoTimeline}
                            onabrirferramenta={abrirFerramenta}
                          />
                        {:else if bloco.type === 'video'}
                          <VideoEstudio
                            dados={bloco.data}
                            projeto={projetoAtual}
                            ferramenta={estadoEstudio.ferramentaAtiva}
                            idioma={idioma.atual}
                            atualizar={(patch, unset = []) => sessaoEstudio.atualizarDados(patch, unset)}
                          />
                        {:else if bloco.type === 'relogio'}
                          <RelogioEstudio
                            dados={bloco.data}
                            idioma={idioma.atual}
                            atualizar={(patch, unset = []) => sessaoEstudio.atualizarDados(patch, unset)}
                          />
                        {:else if bloco.type === 'atividade'}
                          <AtividadeEstudio
                            dados={bloco.data}
                            aparencia={bloco.aparencia ?? {}}
                            ferramenta={estadoEstudio.ferramentaAtiva}
                            chaveBloco={sessaoEstudio.slide ? `${sessaoEstudio.slide.id}:${bloco.id}` : ''}
                            atualizar={(patch, unset = []) => sessaoEstudio.atualizarDados(patch, unset)}
                            atualizarAparencia={(patch) => sessaoEstudio.atualizarAparencia(patch)}
                            irmaos={sessaoEstudio.slide?.blocks.filter((item) => item.id !== bloco.id) ?? []}
                            novos={sessaoEstudio.blocosNovos}
                            criarApoio={(novo) => sessaoEstudio.adicionarBlocoNovo(novo)}
                            removerApoio={(id) => sessaoEstudio.removerBlocoNovo(id)}
                          />
                        {:else if bloco.type === 'comparacao'}
                          <ComparacaoEstudio modo="controles" ferramenta={estadoEstudio.ferramentaAtiva} />
                        {:else if bloco.type === 'equacao'}
                          {#if EquacaoControlesLoader.componente}{@const Controles =
                              EquacaoControlesLoader.componente}<Controles />{/if}
                        {:else if bloco.type === 'lista' && ferramentaLista}
                          <ListaControles ferramenta={ferramentaLista} />
                        {:else if bloco.type === 'cena3d'}
                          {#if Cena3dOpcoesLoader.componente}{@const Opcoes = Cena3dOpcoesLoader.componente}<Opcoes
                              dados={bloco.data}
                              atualizar={(patch) => sessaoEstudio.atualizarDados(patch)}
                              abrirEditor={() => (formas3dAberta = true)}
                            />{/if}
                        {:else if bloco.type === 'objeto3d'}
                          <Objeto3dEstudio
                            dados={bloco.data}
                            projeto={projetoAtual}
                            ferramenta={estadoEstudio.ferramentaAtiva}
                            atualizar={(patch, unset = []) => sessaoEstudio.atualizarDados(patch, unset)}
                          />
                        {:else if bloco.type === 'dispositivo'}
                          <DispositivoEstudio
                            dados={bloco.data}
                            projeto={projetoAtual}
                            ferramenta={estadoEstudio.ferramentaAtiva}
                            atualizar={(patch, unset = []) => sessaoEstudio.atualizarDados(patch, unset)}
                          />
                        {:else if bloco.type === 'dinamico'}
                          {#key estadoEstudio.ferramentaAtiva}<DinamicoEstudio
                              dados={bloco.data}
                              ferramenta={estadoEstudio.ferramentaAtiva}
                              atualizar={(patch, unset = []) => sessaoEstudio.atualizarDados(patch, unset)}
                            />{/key}
                        {:else if bloco.type === 'codigo'}
                          <CodigoEstudio
                            dados={bloco.data}
                            aparencia={bloco.aparencia ?? {}}
                            ferramenta={estadoEstudio.ferramentaAtiva}
                            atualizar={(patch, unset = []) => sessaoEstudio.atualizarDados(patch, unset)}
                            atualizarAparencia={(patch) => sessaoEstudio.atualizarAparencia(patch)}
                          />
                        {:else if bloco.type === 'tabela'}
                          <TabelaControles ferramenta={estadoEstudio.ferramentaAtiva} />
                        {:else if bloco.type === 'vazado'}
                          <VazadoEstudio
                            dados={bloco.data}
                            projeto={projetoAtual}
                            ferramenta={estadoEstudio.ferramentaAtiva}
                            contraste={contrasteVazado}
                            erroContraste={erroContrasteVazado}
                            atualizar={(patch, unset = []) => sessaoEstudio.atualizarDados(patch, unset)}
                            onocupado={(emCurso) => (vazadoOcupado = emCurso)}
                          />
                        {:else if bloco.type === 'artigo'}
                          <ArtigoEstudio
                            dados={bloco.data}
                            projeto={projetoAtual}
                            atualizar={(patch, unset = []) => sessaoEstudio.atualizarDados(patch, unset)}
                          />
                        {:else}
                          <div class="studio-html-controls" bind:this={htmlHostEl}></div>
                        {/if}
                      </div>
                    </section>
                  </div>
                {:else if mostrarBusca && !ferramentasVisiveis.length}
                  <p class="studio-options-empty">{t('studio.noResults')}</p>
                {/if}
              </div>
            </aside>
          </div>

          <footer class="studio-footer">
            <button type="button" class="quiet" data-host-reset disabled={ocupado} onclick={restaurar}>
              {t('studio.restore')}
            </button>
            {#if equacaoDados}
              <div class="eq-ref-field">
                <label for="eq-block-label">{t('studio.eqLabel')}</label>
                <input
                  id="eq-block-label"
                  type="text"
                  value={equacaoDados.label ?? ''}
                  placeholder={t('studio.eqLabelPlaceholder')}
                  spellcheck="false"
                  autocomplete="off"
                  disabled={estadoEstudio.comparar}
                  aria-invalid={labelDuplicado || undefined}
                  title={labelDuplicado ? t('studio.eqLabelDup') : t('studio.eqLabelHint')}
                  oninput={(event) => definirLabel(event.currentTarget.value)}
                />
                {#if labelDuplicado}<span class="eq-ref-warn" role="status">{t('studio.eqLabelDup')}</span>{/if}
              </div>
            {/if}
            <span class="block-studio-state" aria-live="polite">
              {estadoEstudio.mensagem ||
                (sessaoEstudio.sujo ||
                (bloco.type === 'comparacao' && Object.values(uiComparacao.pendentes).some(Boolean))
                  ? t('studio.dirty')
                  : aplicado
                    ? t('studio.applied')
                    : t('studio.local'))}
            </span>
            <div class="studio-footer-actions">
              <button type="button" disabled={ocupado} onclick={cancelar}>{t('studio.cancel')}</button>
              <button
                type="button"
                disabled={estadoEstudio.comparar ||
                  ocupado ||
                  (bloco.type === 'comparacao' && uiComparacao.ocupado) ||
                  (graficoAtivo && !uiEquacao.pronto)}
                onclick={() => aplicar(false)}
              >
                {bloco.type === 'dispositivo' && uiDispositivo.ocupado ? 'Salvando…' : t('studio.apply')}
              </button>
              <button
                type="button"
                class="primary"
                disabled={estadoEstudio.comparar ||
                  ocupado ||
                  (bloco.type === 'comparacao' && uiComparacao.ocupado) ||
                  (graficoAtivo && !uiEquacao.pronto)}
                onclick={() => aplicar(true)}
              >
                {t('studio.applyClose')}
              </button>
            </div>
          </footer>
        </div>
      </div>
      {#each BORDAS_JANELA as borda (borda)}
        <button
          type="button"
          class={`studio-resize borda-${borda}`}
          data-cam-no-drag
          aria-label={`Redimensionar o estúdio pela ${borda.length === 1 ? 'borda' : 'canto'} ${NOME_BORDA_JANELA[borda]}`}
          title="Arraste para redimensionar; use as setas do teclado"
          onpointerdown={(evento) => janela.iniciarGesto(evento, 'redimensionamento', borda)}
          onpointermove={janela.moverGesto}
          onpointerup={janela.encerrarGesto}
          onpointercancel={janela.encerrarGesto}
          onkeydown={(evento) => janela.redimensionarPeloTeclado(evento, borda)}
        ></button>
      {/each}
      {#if formas3dAberta && bloco.type === 'cena3d' && Formas3dLoader.componente}
        {@const Janela = Formas3dLoader.componente}
        <Janela
          dados={bloco.data}
          projeto={projetoAtual}
          bloco={bloco.id}
          concluir={concluirFormas3d}
          opcoes={(patch, unset) => {
            sessaoEstudio.atualizarDados(patch, unset);
            formas3dAberta = false;
          }}
        />
      {/if}
    </dialog>
  {/if}
{/if}
