<script lang="ts">
  import { onMount, tick, untrack } from 'svelte';
  import DeckSlide from '../components/DeckSlide.svelte';
  import Icon from '../components/Icon.svelte';
  import LatexMath from '../components/LatexMath.svelte';
  import { temNotacaoDeSlide } from './notacao';
  import TextoMaterial from './TextoMaterial.svelte';
  import { parseRichText } from '../math/mathText';
  import MathText from '../components/MathText.svelte';
  import { equationLatex } from '../math/equationLatex';
  import { editor } from '../state/editor.svelte';
  import { estadoEstudio } from '../state/editorStudio.svelte';
  import { idioma } from '../state/idioma.svelte';
  import { autossave } from '../projetos/autossave.svelte';
  import { armazenamentoLocal } from '../windows/armazenamento';
  import type { Block, BlockId, BlockType, ComentarioMaterial, Slide } from '../types';
  import {
    blocosDoSlideEmOrdem,
    CATEGORIAS_COMENTARIO,
    comentariosDoBloco,
    comentariosLivresDoSlide,
    descricaoBlocoVisual,
    ehBlocoVisual,
    rotuloTipoBloco,
  } from './blocosParaEstudo';
  import { selecaoMaterial } from './selecaoMaterial';
  import ResolucaoMaterial from './ResolucaoMaterial.svelte';
  import CampoMaterial from './CampoMaterial.svelte';
  import { campoDe, type ApiCampo } from './camposAtivos';
  import { montarAula, CURSOR, filtrarItensInserir, filtroDoMenu, type ItemInserir } from './escrita';
  import { novaFigura, TIPOS_DE_IMAGEM } from './figurasVivas.svelte';
  import { notaDePratica } from './pratica';
  import Exercicios from './Exercicios.svelte';
  import AcoesFormula from './AcoesFormula.svelte';
  import './material-aluno.css';

  const abas = [
    ['slide', 'Slide', 'Slide'],
    ['exercicios', 'Exercícios', 'Exercises'],
  ] as const;
  let painel = $state<(typeof abas)[number][0]>('slide');
  function navegarAbas(e: KeyboardEvent, i: number) {
    const alvo = ({ ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: abas.length - 1 } as Record<string, number>)[
      e.key
    ];
    if (typeof alvo !== 'number') return;
    e.preventDefault();
    const indice = (alvo + abas.length) % abas.length;
    painel = abas[indice]![0];
    (e.currentTarget as HTMLElement).parentElement?.querySelectorAll('button')[indice]?.focus();
  }
  function complementar(slide: Slide, texto: string) {
    const fonte = prosa(prosaDoSlide(slide));
    return inserirTexto({ slideId: slide.id, fonte, de: fonte.length, ate: fonte.length }, texto);
  }
  function prosaDoSlide(slide: Slide) {
    return comentariosLivresDoSlide(slide).filter((n) => !notaDePratica(n));
  }

  let {
    onirparaslide,
  }: {
    onirparaslide: (slideIndex: number, blockId?: BlockId) => void;
  } = $props();

  let raizMaterial = $state<HTMLDivElement>();
  type SubModo = 'documento' | 'slide';
  const memoria = armazenamentoLocal();
  const chave = untrack(() => 'nuwell:material:' + autossave.nome + ':');
  const CHAVE_FONTE = 'nuwell:material:escala-texto';
  const FONTE_MIN = 80;
  const FONTE_MAX = 220;
  const FONTE_PASSO = 10;
  const lerEscalaTexto = () => {
    const v = Number(memoria.ler(CHAVE_FONTE));
    return Number.isFinite(v) && v >= FONTE_MIN && v <= FONTE_MAX ? Math.round(v) : 100;
  };
  let escalaTexto = $state(lerEscalaTexto());
  function alterarEscalaTexto(novo: number) {
    escalaTexto = Math.max(FONTE_MIN, Math.min(FONTE_MAX, Math.round(novo)));
    memoria.gravar(CHAVE_FONTE, String(escalaTexto));
  }
  let subModo = $state<SubModo>(memoria.ler(chave + 'aba') === 'slide' ? 'slide' : 'documento');
  let iniciado = $state(false);
  onMount(() => {
    const id = memoria.ler(chave + 'slide');
    const i = editor.slides.findIndex((s) => String(s.id) === id);
    if (i >= 0) editor.selectSlide(i);
    iniciado = true;
  });
  $effect(() => {
    if (!iniciado) return;
    memoria.gravar(chave + 'aba', subModo);
    if (slideAtual) memoria.gravar(chave + 'slide', String(slideAtual.id));
  });
  function rolagem(el: HTMLElement, aba: string) {
    const k = chave + aba;
    const topo = Number(memoria.ler(k)) || 0;
    const salvar = () => memoria.gravar(k, String(el.scrollTop));
    const frame = requestAnimationFrame(() => {
      el.scrollTop = topo;
      el.addEventListener('scroll', salvar);
    });
    return {
      destroy() {
        cancelAnimationFrame(frame);
        el.removeEventListener('scroll', salvar);
      },
    };
  }
  let slashTarget = $state<{
    slideId: number;
    anchorId: string;
    filtro: string;
    indice: number;
    local: Insercao;
  } | null>(null);
  const itensSlash = $derived(
    slashTarget
      ? filtrarItensInserir(slashTarget.filtro).sort(
          (a, b) => GRUPOS_SLASH.indexOf(a.grupo) - GRUPOS_SLASH.indexOf(b.grupo),
        )
      : [],
  );
  const itemAtivo = $derived(itensSlash[slashTarget?.indice ?? 0]);
  let menuAcima = $state(false);
  const modelosAula = filtrarItensInserir('').filter((item) => item.grupo === 'aula');
  const GRUPOS_SLASH = ['texto', 'figuras', 'matematica', 'caixas', 'aula', 'slide'] as const;
  const NOMES_GRUPO = {
    texto: ['Texto', 'Text'],
    figuras: ['Figuras', 'Figures'],
    matematica: ['Matemática e dados', 'Math and data'],
    caixas: ['Destaques', 'Callouts'],
    aula: ['Modelos de aula', 'Lesson templates'],
  } as const;
  let liveFrameEl = $state<HTMLDivElement>();
  let liveFrameWidth = $state(520);

  const pt = $derived(idioma.atual === 'pt-BR');
  const label = (p: string, e: string) => (pt ? p : e);
  const slideAtual = $derived(editor.slides[editor.active] ?? editor.slides[0]);
  const slideW = $derived(editor.slideWidthPx);
  const slideH = $derived(editor.slideHeightPx);
  const liveScale = $derived(liveFrameWidth / slideW);

  $effect(() => {
    const el = liveFrameEl;
    if (!el) return;
    // O primeiro quadro da transição já precisa da largura final da prévia.
    if (el.clientWidth > 0) liveFrameWidth = el.clientWidth;
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver((entries) => {
      const w = entries[0]?.contentRect.width;
      if (w && w > 0) liveFrameWidth = w;
    });
    ro.observe(el);
    return () => ro.disconnect();
  });

  function editarBlocoNoSlide(slideId: number, block: Block, patch: Record<string, unknown>) {
    editor.updateBlockContent(
      slideId,
      block.id,
      { ...(block.data as unknown as Record<string, unknown>), ...patch },
      `${slideId}:${block.id}:${Object.keys(patch).join()}`,
    );
  }

  function irParaBloco(slideIndex: number, blockId?: BlockId) {
    slashTarget = null;
    onirparaslide(slideIndex, blockId);
  }

  /** Foca um campo do material; sem posição, o cursor vai para o fim. */
  async function focarCampo(seletor: string, posicao?: number) {
    await tick();
    campoDe(document.querySelector(`.material-wrap ${seletor}`))?.focar(posicao);
  }
  const focarNota = (id: string, posicao?: number) => focarCampo(`[data-mat-id="${CSS.escape(id)}"]`, posicao);

  async function adicionarNotaNoBloco(slideId: number, blockId: BlockId) {
    slashTarget = null;
    const id = editor.adicionarComentarioMaterial(slideId, { blockId, cat: 'explicacao', texto: '' });
    if (id) await focarNota(id);
  }

  const idRapido = (slideId: number) => `quick-${slideId}`;

  async function abrirSlash(slideId: number, anchorId: string, filtro: string, local: Insercao) {
    slashTarget = { slideId, anchorId, filtro, indice: 0, local };
    menuAcima = false;
    await tick();
    const menu = document.querySelector('.material-slash-menu');
    const linha = menu?.parentElement?.getBoundingClientRect();
    const selecao = window.getSelection();
    const cursor = selecao?.rangeCount ? selecao.getRangeAt(0).getBoundingClientRect() : null;
    if (menu instanceof HTMLElement && linha) {
      const ponto = cursor?.height ? cursor : linha;
      const topo = menu.closest('.material-doc-scroll, .material-split-left')?.getBoundingClientRect().top ?? 0;
      // Só abre para cima se couber inteiro; senão abre para baixo e a página rola até ele.
      menuAcima = innerHeight - ponto.bottom < menu.offsetHeight + 12 && ponto.top - topo > menu.offsetHeight + 12;
      menu.style.top = menuAcima ? 'auto' : ponto.bottom - linha.top + 4 + 'px';
      menu.style.bottom = menuAcima ? linha.bottom - ponto.top + 4 + 'px' : 'auto';
    }
    await tick();
    menu?.scrollIntoView({ block: 'nearest' });
  }

  let entradaFigura: HTMLInputElement;
  type Insercao = { slideId: number; fonte: string; de: number; ate: number };
  let resolucao = $state<{ local: Insercao; primeiro: number } | null>(null);

  function abrirPassos(local: Insercao) {
    const antes = local.fonte.slice(0, local.de);
    const trecho = antes.split(/^(?:#{1,6} |\*\*(?:Exercício|Exercise|Solução|Solution)\*\*)/m).at(-1) ?? '';
    const ultimo = Array.from(trecho.matchAll(/^\*\*(?:Passo|Step) (\d+)\*\*/gm)).at(-1);
    resolucao = { local, primeiro: Number(ultimo?.[1] ?? 0) + 1 };
  }

  async function fecharPassos(texto = '') {
    if (!resolucao) return;
    const { local } = resolucao;
    resolucao = null;
    await tick();
    const slide = editor.slides.find((s) => s.id === local.slideId);
    if (!slide) return;
    const fonte = prosa(prosaDoSlide(slide));
    if (fonte !== local.fonte) {
      if (texto) await inserirTexto({ slideId: slide.id, fonte, de: fonte.length, ate: fonte.length }, texto);
      return;
    }
    await inserirTexto(local, texto ? texto + '\n\n' : '');
  }

  let destinoFigura: Insercao | null = null;

  function prosa(notas: Pick<ComentarioMaterial, 'cat' | 'texto'>[]) {
    return notas
      .map(({ cat, texto }) => {
        if (cat === 'explicacao') return texto;
        if (cat === 'cabecalho') return '## ' + texto;
        const nome = CATEGORIAS_COMENTARIO[cat];
        return '**' + (pt ? nome.pt : nome.en) + '**\n' + texto;
      })
      .join('\n\n');
  }

  function destino(slideId: number): Insercao {
    const campo = campoDe(document.querySelector('[data-quick-slide="' + slideId + '"]'));
    const fonte = campo?.valor ?? '';
    const ate = campo?.fim ?? fonte.length;
    const inicio = campo?.inicio ?? ate;
    const linha = fonte.slice(0, inicio).split('\n').at(-1) ?? '';
    const de = filtroDoMenu(linha) === null ? inicio : inicio - linha.length;
    return { slideId, fonte, de, ate };
  }

  async function inserirTexto(local: Insercao, modelo: string) {
    const { slideId, fonte, de, ate } = local;
    const antes = fonte.slice(0, de);
    const depois = fonte.slice(ate);
    const separador = modelo && antes && !antes.endsWith('\n') ? '\n\n' : '';
    const fim = modelo && depois && !depois.startsWith('\n') ? '\n\n' : '';
    const texto = modelo.replace(CURSOR, '');
    const cursor = modelo.includes(CURSOR) ? modelo.indexOf(CURSOR) : texto.length;
    editor.escreverMaterial(slideId, antes + separador + texto + fim + depois, true);
    await focarCampo('[data-quick-slide="' + slideId + '"]', antes.length + separador.length + cursor);
  }

  async function receberFigura() {
    const arquivo = entradaFigura.files?.[0];
    const local = destinoFigura;
    entradaFigura.value = '';
    if (!arquivo || !local) return;
    const texto = await novaFigura(arquivo);
    const slide = editor.slides.find((s) => s.id === local.slideId);
    if (!texto || !slide) return;
    const fonte = prosa(prosaDoSlide(slide));
    await inserirTexto(
      fonte === local.fonte ? local : { slideId: slide.id, fonte, de: fonte.length, ate: fonte.length },
      texto,
    );
    editor.pedirLegenda(texto);
  }

  async function inserirPeloSlash(slideId: number, item: ItemInserir) {
    const local = slashTarget?.slideId === slideId ? slashTarget.local : destino(slideId);
    slashTarget = null;
    const atual = editor.slides.find((s) => s.id === slideId);
    if (!atual || prosa(prosaDoSlide(atual)) !== local.fonte) return;
    const { acao } = item;
    if ('passo' in acao) return abrirPassos(local);
    if ('figura' in acao) {
      destinoFigura = local;
      entradaFigura.click();
      return;
    }
    if ('bloco' in acao) {
      const novoBloco = editor.addBlockToSlide(slideId, acao.bloco as BlockType);
      if (!novoBloco) return;
      if (local.de !== local.ate) await inserirTexto(local, '');
      await focarCampo('[data-sync-block="' + CSS.escape(novoBloco) + '"] [data-campo-material]');
      return;
    }
    if ('sequencia' in acao) {
      const itens = montarAula(acao.sequencia, pt);
      if (itens[0]) itens[0].texto = CURSOR;
      await inserirTexto(local, prosa(itens));
      return;
    }
    await inserirTexto(local, prosa([{ cat: acao.cat, texto: acao.modelo ?? '' }]));
  }

  function escrever(slideId: number, valor: string, campo: ApiCampo, cursor = campo.inicio) {
    editor.escreverMaterial(slideId, valor);
    // O deslocamento vem da edição antes de o navegador normalizar a seleção.
    const comando = valor.slice(0, cursor).match(/(?:^|\s)(\/[\p{L}\d]*)$/u)?.[1];
    const filtro = comando ? filtroDoMenu(comando) : null;
    if (comando && filtro !== null && filtrarItensInserir(filtro).length) {
      void abrirSlash(slideId, idRapido(slideId), filtro, {
        slideId,
        fonte: valor,
        de: cursor - comando.length,
        ate: cursor,
      });
    } else slashTarget = null;
  }

  function aoTeclarMenu(event: KeyboardEvent): boolean {
    if (!slashTarget || !itensSlash.length) return false;
    if (event.ctrlKey || event.metaKey || event.altKey) {
      slashTarget = null;
      return false;
    }
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      const passo = event.key === 'ArrowDown' ? 1 : -1;
      slashTarget.indice = (slashTarget.indice + passo + itensSlash.length) % itensSlash.length;
      void tick().then(() =>
        document.querySelector('.material-slash-item.is-ativo')?.scrollIntoView({ block: 'nearest' }),
      );
      return true;
    }
    if (event.key === 'Tab' && !event.shiftKey) {
      event.preventDefault();
      document.querySelector<HTMLInputElement>('.material-slash-search input')?.focus();
      return true;
    }
    if (event.key === 'Enter') {
      event.preventDefault();
      const item = itensSlash[slashTarget.indice];
      if (item) void inserirPeloSlash(slashTarget.slideId, item);
      return true;
    }
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      slashTarget = null;
      return true;
    }
    return false;
  }

  /** Seta para cima no começo e para baixo no fim passam ao campo vizinho, como num documento só. */
  function irAoVizinho(event: KeyboardEvent, campo: ApiCampo): boolean {
    if (event.shiftKey || event.ctrlKey || event.metaKey || event.altKey || campo.inicio !== campo.fim) return false;
    const passo =
      event.key === 'ArrowUp' && campo.inicio === 0
        ? -1
        : event.key === 'ArrowDown' && campo.inicio === campo.valor.length
          ? 1
          : 0;
    if (!passo) return false;
    const campos = Array.from(document.querySelectorAll('.material-wrap [data-campo-material]'));
    const alvo = campoDe(campos[campos.indexOf(event.currentTarget as Element) + passo]);
    if (!alvo) return false;
    event.preventDefault();
    alvo.focar(passo < 0 ? undefined : 0);
    return true;
  }

  type DestinoBusca = { slideId?: number; seletor: string; pratica?: string };
  type EntradaBusca = DestinoBusca & { texto: string; tipo: string };
  type ResultadoBusca = DestinoBusca & { trecho: string; tipo: string; inicio?: number; fim?: number };
  let buscaAberta = $state(false);
  let mostrarResultados = $state(false);
  let consulta = $state('');
  let campoBusca = $state<HTMLInputElement>();
  let botaoBusca = $state<HTMLButtonElement>();
  let buscaPratica = $state<{ slideId: number; id: string; inicio?: number; fim?: number }>();
  const normalizar = (texto: string) => texto.normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase();
  const indiceBusca = $derived.by(() => {
    const entradas: EntradaBusca[] = [];
    if (!buscaAberta) return entradas;
    const titulo = { seletor: '.material-doc-title', tipo: label('Material', 'Material') };
    entradas.push({ ...titulo, texto: editor.title });
    for (const [i, slide] of editor.slides.entries()) {
      const slideId = slide.id;
      const tipo = 'Slide ' + (i + 1);
      for (const bloco of blocosDoSlideEmOrdem(slide)) {
        const seletor = `[data-sync-block="${CSS.escape(bloco.id)}"]`;
        if (bloco.type === 'titulo' || bloco.type === 'dinamico') {
          const alvo = { slideId, seletor: seletor + ' .material-slide-input-title', tipo };
          entradas.push({ ...alvo, texto: bloco.data.titulo });
        } else if (bloco.type === 'texto') {
          entradas.push({ slideId, seletor: seletor + ' .material-slide-input-body', tipo, texto: bloco.data.texto });
        }
      }
      const prosaAlvo = { slideId, seletor: `[data-quick-slide="${slideId}"]`, tipo };
      const fonte = prosa(prosaDoSlide(slide));
      entradas.push({ ...prosaAlvo, texto: fonte });
      const blocos = new Set(slide.blocks.map((bloco) => bloco.id));
      for (const nota of slide.material ?? []) {
        const categoria = CATEGORIAS_COMENTARIO[nota.cat];
        const rotulo = tipo + ' · ' + (pt ? categoria.pt : categoria.en);
        const id = CSS.escape(nota.id);
        if (notaDePratica(nota)) {
          entradas.push({ slideId, tipo: rotulo, texto: nota.texto, pratica: nota.id, seletor: '' });
        } else if (nota.blockId && blocos.has(nota.blockId)) {
          const alvo = { slideId, tipo: rotulo, seletor: `[data-mat-id="${id}"]` };
          entradas.push({ ...alvo, texto: nota.texto });
        }
      }
    }
    return entradas;
  });
  const termo = $derived(normalizar(consulta.trim()));
  const resultados = $derived.by(() => {
    if (!termo) return [];
    const encontrados: ResultadoBusca[] = [];
    for (const { texto, ...alvo } of indiceBusca) {
      const normalizado = normalizar(texto);
      const indice = normalizado.indexOf(termo);
      if (indice < 0) continue;
      // Converte o deslocamento normalizado de volta para a fonte, inclusive acentos combinados.
      let inicio = 0;
      let fim = 0;
      let offset = 0;
      for (const unidade of new Intl.Segmenter().segment(texto)) {
        if (offset <= indice) inicio = unidade.index;
        offset += normalizar(unidade.segment).length;
        fim = unidade.index + unidade.segment.length;
        if (offset >= indice + termo.length) break;
      }
      let de = Math.max(0, inicio - 38);
      let ate = Math.min(texto.length, fim + 60);
      const incluirInteiro = (inicioTrecho: number, fimTrecho: number) => {
        if (inicioTrecho < de && de < fimTrecho) de = inicioTrecho;
        if (inicioTrecho < ate && ate < fimTrecho) ate = fimTrecho;
      };
      for (const marca of texto.matchAll(/(\*\*|__|~~|`)[^\n]+?\1/g)) {
        incluirInteiro(marca.index, marca.index + marca[0].length);
      }
      let posicao = 0;
      for (const parte of parseRichText(texto)) {
        const limite = posicao + parte.text.length;
        if ('formato' in parte || parte.latex !== undefined) incluirInteiro(posicao, limite);
        posicao = limite;
      }
      const trecho = (de ? '…' : '') + texto.slice(de, ate) + (ate < texto.length ? '…' : '');
      encontrados.push({ ...alvo, trecho, inicio, fim });
    }
    return encontrados;
  });

  async function abrirBusca() {
    buscaAberta = true;
    mostrarResultados = true;
    slashTarget = null;
    await tick();
    campoBusca?.focus();
    campoBusca?.select();
  }

  async function fecharBusca() {
    consulta = '';
    buscaAberta = false;
    mostrarResultados = false;
    await tick();
    botaoBusca?.focus();
  }

  async function irAoResultado(resultado: ResultadoBusca) {
    mostrarResultados = false;
    slashTarget = null;
    if (resultado.pratica && resultado.slideId !== undefined) {
      const indice = editor.slides.findIndex((slide) => slide.id === resultado.slideId);
      if (indice < 0) return;
      subModo = 'slide';
      painel = 'exercicios';
      editor.selectSlide(indice);
      buscaPratica = { slideId: resultado.slideId, id: resultado.pratica, inicio: resultado.inicio, fim: resultado.fim };
      return;
    }
    if (resultado.slideId === undefined) subModo = 'documento';
    else if (subModo === 'slide') {
      const indice = editor.slides.findIndex((slide) => slide.id === resultado.slideId);
      if (indice < 0) return;
      editor.selectSlide(indice);
    }
    await tick();
    const escopo = resultado.slideId === undefined
      ? raizMaterial
      : raizMaterial?.querySelector(`[data-secao-material="${resultado.slideId}"]`);
    const alvo = escopo?.querySelector<HTMLElement>(resultado.seletor);
    if (alvo instanceof HTMLInputElement) {
      alvo.focus();
      if (resultado.inicio !== undefined) alvo.setSelectionRange(resultado.inicio, resultado.fim ?? resultado.inicio);
    } else {
      campoDe(alvo)?.focar(resultado.inicio ?? 0, resultado.fim);
    }
  }

  function onWindowKeydown(event: KeyboardEvent) {
    if ((event.ctrlKey || event.metaKey) && !event.altKey && !event.shiftKey &&
        event.key.toLowerCase() === 'f' && raizMaterial?.getClientRects().length &&
        !event.defaultPrevented && !document.querySelector('dialog[open]')) {
      event.preventDefault();
      void abrirBusca();
    }
    if (event.key === 'Escape' && slashTarget) {
      event.preventDefault();
      slashTarget = null;
    }
  }
</script>

<svelte:window onkeydown={onWindowKeydown} />
{#if resolucao}
  <ResolucaoMaterial
    primeiro={resolucao.primeiro}
    concluir={(texto) => void fecharPassos(texto)}
    cancelar={() => void fecharPassos()}
  />
{/if}
<input
  type="file"
  hidden
  data-figura-material
  accept={TIPOS_DE_IMAGEM}
  bind:this={entradaFigura}
  onchange={() => void receberFigura()}
/>

{#snippet menuSlash(slideId: number, slideIndex: number)}
  <div
    class="material-slash-menu"
    class:is-acima={menuAcima}
    role="group"
    tabindex="-1"
    aria-label={label('Inserir no material', 'Insert in material')}
  >
    <label class="material-slash-search">
      <Icon name="search" />
      <input
        type="search"
        onclick={(e) => e.stopPropagation()}
        role="combobox"
        aria-expanded="true"
        aria-controls="material-opcoes"
        aria-activedescendant={itemAtivo ? 'opcao-' + itemAtivo.id : undefined}
        aria-label={label('Buscar comando', 'Search commands')}
        placeholder={label('Buscar comando…', 'Search commands…')}
        value={slashTarget?.filtro ?? ''}
        oninput={(e) => {
          if (!slashTarget) return;
          slashTarget.filtro = e.currentTarget.value;
          slashTarget.indice = 0;
          const lista = document.getElementById('material-opcoes');
          if (lista) lista.scrollTop = 0;
        }}
        onkeydown={(e) => {
          e.stopPropagation();
          if (e.key === 'Escape' || e.key === 'Tab') {
            e.preventDefault();
            const local = slashTarget?.local;
            slashTarget = null;
            if (local) void focarCampo('[data-quick-slide="' + slideId + '"]', local.ate);
          } else if (['ArrowUp', 'ArrowDown', 'Enter'].includes(e.key)) aoTeclarMenu(e);
        }}
      />
    </label>
    {#if !itensSlash.length}<p class="material-slash-pe" role="status">
        {label('Nenhum comando encontrado', 'No commands found')}
      </p>{/if}
    <div class="material-slash-lista" id="material-opcoes" role="listbox" aria-label={label('Comandos', 'Commands')}>
      {#each GRUPOS_SLASH as grupo (grupo)}
        {@const itens = itensSlash.filter((item) => item.grupo === grupo)}
        {#if itens.length}
          <div class="material-slash-head">
            {grupo === 'slide'
              ? label(`Também no slide ${slideIndex + 1}`, `Also on slide ${slideIndex + 1}`)
              : NOMES_GRUPO[grupo][pt ? 0 : 1]}
          </div>
          <div class="material-slash-grade">
            {#each itens as item (item.id)}
              {@const ativo = itemAtivo === item}
              <button
                type="button"
                role="option"
                onpointerdown={(e) => e.preventDefault()}
                id={'opcao-' + item.id}
                tabindex="-1"
                aria-selected={ativo}
                aria-label={(pt ? item.pt : item.en).join(': ')}
                class="material-slash-item"
                class:is-sync={grupo === 'slide'}
                class:is-ativo={ativo}
                onpointermove={(e) => {
                  // Menu que abre debaixo do mouse parado não muda a escolha do teclado.
                  if (slashTarget && (e.movementX || e.movementY)) slashTarget.indice = itensSlash.indexOf(item);
                }}
                onclick={() => void inserirPeloSlash(slideId, item)}
              >
                <Icon name={item.icone} />
                <span class="material-slash-nome">{(pt ? item.pt : item.en)[0]}</span>
                {#if item.atalho}<kbd>{item.atalho}</kbd>{/if}
              </button>
            {/each}
          </div>
        {/if}
      {/each}
    </div>
    {#if itemAtivo}<p class="material-slash-pe">{(pt ? itemAtivo.pt : itemAtivo.en)[1]}</p>{/if}
  </div>
{/snippet}

{#snippet blocoDoSlide(slide: Slide, slideIndex: number, block: Block, entreBlocos: boolean)}
  {@const notas = comentariosDoBloco(slide, block.id)}
  {@const estiloCaixa = block.type === 'caixa' ? block.data.estilo : ''}
  {@const visual = ehBlocoVisual(block)}
  <div class="material-sync-group" data-sync-block={block.id}>
    <div
      class="material-on-slide"
      class:is-alerta={estiloCaixa === 'alerta'}
      class:is-exemplo={estiloCaixa === 'exemplo'}
      class:is-visual={visual}
      class:has-notes={notas.length > 0}
    >
      <div class="material-on-slide-bar">
        <span class="material-on-slide-label">
          <Icon name="presentation" />
          <span>{label(`No slide ${slideIndex + 1}`, `On slide ${slideIndex + 1}`)} · {rotuloTipoBloco(block)}</span>
        </span>
        <span class="material-on-slide-actions">
          <button
            type="button"
            class="material-on-slide-btn"
            onclick={() => void adicionarNotaNoBloco(slide.id, block.id)}
          >
            + {label('Nota do bloco', 'Block note')}
          </button>
          {#if visual}
            <button type="button" class="material-on-slide-btn" onclick={() => estadoEstudio.abrir(slide.id, block.id)}>
              {label('Editar bloco', 'Edit block')}
            </button>
          {/if}
          <button type="button" class="material-on-slide-btn" onclick={() => irParaBloco(slideIndex, block.id)}>
            {label('Ir ao slide', 'Go to slide')}
          </button>
        </span>
      </div>

      {#if block.type === 'titulo'}
        <CampoMaterial
          modo="slide"
          onkeydown={irAoVizinho}
          class="material-slide-input-title"
          texto={block.data.titulo}
          placeholder={label('Título do slide', 'Slide title')}
          rotulo={label(`Título do slide ${slideIndex + 1}`, `Slide ${slideIndex + 1} title`)}
          onmudar={(valor) => editarBlocoNoSlide(slide.id, block, { titulo: valor })}
        />
        {#if !block.data.semSubtitulo}
          <CampoMaterial
            modo="slide"
            onkeydown={irAoVizinho}
            class="material-slide-input-sub"
            texto={block.data.subtitulo}
            placeholder={label('Subtítulo do slide', 'Slide subtitle')}
            rotulo={label(`Subtítulo do slide ${slideIndex + 1}`, `Slide ${slideIndex + 1} subtitle`)}
            onmudar={(valor) => editarBlocoNoSlide(slide.id, block, { subtitulo: valor })}
          />
        {/if}
      {:else if block.type === 'dinamico'}
        <CampoMaterial
          modo="slide"
          onkeydown={irAoVizinho}
          class="material-slide-input-title"
          texto={block.data.titulo}
          placeholder={label('Título da capa', 'Cover title')}
          onmudar={(valor) => editarBlocoNoSlide(slide.id, block, { titulo: valor })}
        />
        {#if block.data.subtitulo}
          <CampoMaterial
            modo="slide"
            onkeydown={irAoVizinho}
            class="material-slide-input-sub"
            texto={block.data.subtitulo}
            placeholder={label('Subtítulo', 'Subtitle')}
            onmudar={(valor) => editarBlocoNoSlide(slide.id, block, { subtitulo: valor })}
          />
        {/if}
      {:else if block.type === 'texto'}
        <CampoMaterial
          modo="slide"
          onkeydown={irAoVizinho}
          class="material-slide-input-body"
          texto={block.data.texto}
          placeholder={label('Texto projetado no slide', 'Text projected on slide')}
          onmudar={(valor) => editarBlocoNoSlide(slide.id, block, { texto: valor })}
        />
      {:else if block.type === 'caixa'}
        {#if block.data.titulo}
          <CampoMaterial
            modo="slide"
            onkeydown={irAoVizinho}
            class="material-slide-input-sub is-forte"
            texto={block.data.titulo}
            placeholder={label('Título da caixa', 'Box title')}
            onmudar={(valor) => editarBlocoNoSlide(slide.id, block, { titulo: valor })}
          />
        {/if}
        <CampoMaterial
          modo="slide"
          onkeydown={irAoVizinho}
          class="material-slide-input-body"
          texto={block.data.texto}
          placeholder={label('Texto da caixa no slide', 'Box text on slide')}
          onmudar={(valor) => editarBlocoNoSlide(slide.id, block, { texto: valor })}
        />
      {:else if block.type === 'lista'}
        {#if block.data.titulo}
          <CampoMaterial
            modo="slide"
            onkeydown={irAoVizinho}
            class="material-slide-input-sub is-forte"
            texto={block.data.titulo}
            placeholder={label('Título da lista', 'List title')}
            onmudar={(valor) => editarBlocoNoSlide(slide.id, block, { titulo: valor })}
          />
        {/if}
        <CampoMaterial
          modo="slide"
          lista
          onkeydown={irAoVizinho}
          class="material-slide-input-body"
          texto={block.data.itens.join('\n')}
          placeholder={label('Um item por linha', 'One item per line')}
          onmudar={(valor) =>
            editarBlocoNoSlide(slide.id, block, {
              itens: valor.split('\n'),
            })}
        />
      {:else if block.type === 'citacao'}
        <CampoMaterial
          modo="slide"
          onkeydown={irAoVizinho}
          class="material-slide-input-body is-citacao"
          texto={block.data.texto}
          placeholder={label('Citação no slide', 'Quote on slide')}
          onmudar={(valor) => editarBlocoNoSlide(slide.id, block, { texto: valor })}
        />
        <CampoMaterial
          modo="slide"
          onkeydown={irAoVizinho}
          class="material-slide-input-sub"
          texto={block.data.fonte}
          placeholder={label('Fonte da citação', 'Quote source')}
          onmudar={(valor) => editarBlocoNoSlide(slide.id, block, { fonte: valor })}
        />
      {:else if block.type === 'indicador'}
        <div style="display:flex;align-items:baseline;gap:10px;flex-wrap:wrap">
          <span style="font-size:calc(var(--material-corpo) * 1.5);font-weight:600;color:var(--material-slide-ink)">
            {#if block.data.posicaoUnidade === 'before'}
              <MathText text={block.data.unidade} /><MathText text={block.data.valor} />
            {:else}
              <MathText text={block.data.valor} /><MathText text={block.data.unidade} />
            {/if}
          </span>
          <span style="font-size:var(--font-size-lg);color:var(--material-slide-muted)">
            <MathText text={block.data.legenda} />
          </span>
        </div>
      {:else if block.type === 'equacao'}
        {@const formula = equationLatex(block.data)}
        {#if formula}
          <div class="material-slide-math" data-equacao-latex={formula}>
            <LatexMath latex={formula} display={true} />
          </div>
        {/if}
        {#if block.data.legenda}
          <div class="material-slide-input-sub"><MathText text={block.data.legenda} /></div>
        {/if}
      {:else if block.type === 'codigo'}
        {#if block.data.titulo || block.data.linguagem}
          <div class="material-slide-input-sub" style="font-family:var(--font-mono);font-size:var(--font-size-xs)">
            <MathText text={block.data.titulo || block.data.linguagem} />
          </div>
        {/if}
        <pre class="material-slide-code"><code>{block.data.codigo}</code></pre>
      {:else if block.type === 'tabela'}
        <div class="material-slide-table-scroll">
          <table class="material-slide-table">
            <thead>
              <tr>
                {#each block.data.cabecalhos as col, hIdx (hIdx)}
                  <th><MathText text={col} /></th>
                {/each}
              </tr>
            </thead>
            <tbody>
              {#each block.data.linhas as linha, rIdx (rIdx)}
                <tr>
                  {#each linha as cel, cIdx (cIdx)}
                    <td><MathText text={cel} /></td>
                  {/each}
                </tr>
              {/each}
            </tbody>
          </table>
        </div>
      {:else if block.type === 'figura'}
        <div class="material-slide-visual-summary">
          {#if block.data.imagem && !block.data.tikz && !block.data.mermaid}
            <img
              class="material-slide-thumb"
              src={block.data.imagem}
              alt={block.data.alt || block.data.legenda || ''}
            />
          {/if}
          <span><MathText text={descricaoBlocoVisual(block)} /></span>
        </div>
      {:else}
        <div class="material-slide-visual-summary">
          <span><MathText text={descricaoBlocoVisual(block)} /></span>
        </div>
      {/if}
    </div>

    {#if notas.length > 0}
      <div class="material-linked-stack">
        {#each notas as nota (nota.id)}
          <div class="material-linked-row" data-linked-note={nota.id} data-kind={nota.cat}>
            <div class="material-linked-meta">
              <label class="material-note-kind">
                <select
                  aria-label={label('Tipo de comentário', 'Comment type')}
                  value={nota.cat}
                  onchange={(e) =>
                    editor.atualizarComentarioMaterial(
                      slide.id,
                      nota.id,
                      { cat: e.currentTarget.value as ComentarioMaterial['cat'] },
                      true,
                    )}
                >
                  {#each Object.entries(CATEGORIAS_COMENTARIO) as [tipo, nome] (tipo)}
                    <option value={tipo}>{pt ? nome.pt : nome.en}</option>
                  {/each}
                </select>
                <Icon name="down" />
              </label>
              <span class="material-linked-tools">
                <button
                  type="button"
                  class="material-mini-del"
                  aria-label={label('Remover nota', 'Remove note')}
                  title={label('Remover nota', 'Remove note')}
                  onclick={() => editor.removerComentarioMaterial(slide.id, nota.id)}
                >
                  <Icon name="trash" />
                </button>
              </span>
            </div>
            <CampoMaterial
              class="material-linked-input"
              data-mat-id={nota.id}
              texto={nota.texto}
              placeholder={label(
                'Explique este bloco: Markdown e LaTeX valem aqui…',
                'Explain this block: Markdown and LaTeX work here…',
              )}
              onkeydown={irAoVizinho}
              onmudar={(valor) => editor.atualizarComentarioMaterial(slide.id, nota.id, { texto: valor })}
            />
          </div>
        {/each}
      </div>
    {/if}
    {#if entreBlocos}
      <button
        type="button"
        class="material-inserir-entre"
        title={label('Escrever abaixo deste bloco apenas no material do aluno', 'Write below this block in the student material only')}
        onclick={() => void adicionarNotaNoBloco(slide.id, block.id)}
      >
        <Icon name="plus" />
        {label('Inserir texto aqui', 'Insert text here')}
      </button>
    {/if}
  </div>
{/snippet}

{#snippet corpoDaSecao(slide: Slide, slideIndex: number)}
  {@const blocos = blocosDoSlideEmOrdem(slide)}
  {@const livres = comentariosLivresDoSlide(slide)}
  {@const quickId = idRapido(slide.id)}

  <details class="material-roteiro">
    <summary>
      {label('Roteiro da fala', 'Speaker notes')} · {label('Fora do texto do aluno', 'Outside the student text')}
    </summary>
    <textarea
      rows="5"
      value={slide.notes ?? ''}
      aria-label={label('Roteiro da fala', 'Speaker notes')}
      placeholder={label(
        'Como abrir a aula? Que pergunta fazer à turma? O que retomar antes de avançar?',
        'How will you start? What will you ask the class? What should you revisit before moving on?',
      )}
      oninput={(e) => editor.setSlideNotes(slide.id, e.currentTarget.value, true)}></textarea>
    {#if !slide.notes}
      <button
        type="button"
        class="material-mini-cat"
        onclick={async (e) => {
          const campo = e.currentTarget.parentElement?.querySelector('textarea');
          const inicio = label('Abertura: ', 'Opening: ');
          editor.setSlideNotes(
            slide.id,
            inicio +
              label(
                '\n\nPergunta à turma: \n\nDemonstração: \n\nFechamento: ',
                '\n\nClass question: \n\nDemonstration: \n\nWrap-up: ',
              ),
          );
          await tick();
          campo?.focus();
          campo?.setSelectionRange(inicio.length, inicio.length);
        }}
      >
        {label('Usar roteiro guiado', 'Use guided outline')}
      </button>
    {/if}
  </details>
  {#each blocos as block, i (block.id)}
    {@render blocoDoSlide(slide, slideIndex, block, i + 1 < blocos.length)}
  {/each}

  {@const documento = prosa(livres.filter((n) => !notaDePratica(n)))}
  {#if !documento}
    <div class="material-modelos" role="group" aria-label={label('Modelos de aula', 'Lesson templates')}>
      {#each modelosAula as modelo (modelo.id)}
        <button
          type="button"
          class="material-mini-cat"
          title={(pt ? modelo.pt : modelo.en)[1]}
          onclick={() => void inserirPeloSlash(slide.id, modelo)}
        >
          {(pt ? modelo.pt : modelo.en)[0]}
        </button>
      {/each}
    </div>
  {/if}
  {@const quickSlash = slashTarget?.slideId === slide.id && slashTarget?.anchorId === quickId}
  <div class="material-prose-row" class:has-slash={quickSlash}>
    <CampoMaterial
      class="material-prose-input"
      data-quick-slide={slide.id}
      texto={documento}
      placeholder={label(
        'Escreva em Markdown e LaTeX, ou digite / para inserir…',
        'Write in Markdown and LaTeX, or type / to insert…',
      )}
      onmudar={(valor, campo, cursor) => escrever(slide.id, valor, campo, cursor)}
      oncomando={(e) => slashTarget?.slideId === slide.id && aoTeclarMenu(e)}
    />
    {#if quickSlash}
      {@render menuSlash(slide.id, slideIndex)}
    {/if}
    <div class="material-modelos material-aprofundamento">
      <button
        type="button"
        class="material-mini-cat"
        onclick={() =>
          complementar(
            slide,
            label(
              '## Aprofundamento\n\n' +
                CURSOR +
                '\n\n**Em que condições vale?**\n\n**Caso particular**\n\n**Conexão com outro conceito**',
              '## Further study\n\n' + CURSOR + '\n\n**When does this hold?**\n\n**Special case**\n\n**Related concept**',
            ),
          )}
      >
        {label('+ Aprofundamento', '+ Further study')}
      </button>
    </div>
  </div>
  {#if subModo === 'documento' && livres.some(notaDePratica)}
    <Exercicios {slide} compacto />
  {/if}
{/snippet}

<!-- svelte-ignore a11y_no_static_element_interactions -->
<div
  class="material-wrap"
  style:--material-escala={escalaTexto / 100}
  use:selecaoMaterial
  bind:this={raizMaterial}
  onclick={() => (slashTarget = null)}
  onkeydown={() => {}}
>
  <div class="material-subbar">
    <div class="material-subbar-tools">
      <div class="material-find-control" class:is-open={buscaAberta}>
        {#if buscaAberta}
          <div class="material-find-field">
            <Icon name="search" />
            <input
              type="search"
              bind:this={campoBusca}
              bind:value={consulta}
              onfocus={() => (mostrarResultados = true)}
              oninput={() => (mostrarResultados = true)}
              placeholder={label('Buscar no material…', 'Find in material…')}
              aria-label={label('Buscar no material', 'Find in material')}
              onkeydown={(e) => {
                if (e.key === 'Enter' && resultados[0] && !e.isComposing) {
                  e.preventDefault();
                  void irAoResultado(resultados[0]);
                }
                if (e.key === 'Escape') {
                  e.preventDefault();
                  e.stopPropagation();
                  void fecharBusca();
                }
              }}
            />
            <button
              type="button"
              class="material-find-close"
              aria-label={label('Fechar busca', 'Close search')}
              title={label('Fechar busca', 'Close search')}
              onclick={() => void fecharBusca()}
            >
              <Icon name="close" />
            </button>
          </div>
        {:else}
          <button
            type="button"
            class="material-find-toggle"
            bind:this={botaoBusca}
            onclick={() => void abrirBusca()}
          >
            <Icon name="search" />{label('Buscar no material', 'Find in material')}
          </button>
        {/if}
      </div>
      <div class="material-seg" role="tablist" aria-label={label('Formato do material', 'Material view')}>
        <button
          type="button"
          role="tab"
          aria-selected={subModo === 'documento'}
          class:is-active={subModo === 'documento'}
          onclick={() => {
            subModo = 'documento';
            slashTarget = null;
          }}
        >
          {label('Documento', 'Document')}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={subModo === 'slide'}
          class:is-active={subModo === 'slide'}
          onclick={() => {
            subModo = 'slide';
            slashTarget = null;
          }}
        >
          {label('Por slide', 'Per slide')}
        </button>
      </div>

      <div
        class="material-font-ctrl"
        role="group"
        aria-label={label('Tamanho da fonte do material', 'Material font size')}
      >
        <button
          type="button"
          class="material-font-btn"
          data-material-fonte="menos"
          disabled={escalaTexto <= FONTE_MIN}
          aria-label={label('Diminuir fonte do texto', 'Decrease text font size')}
          title={label('Diminuir fonte do texto', 'Decrease text font size')}
          onclick={() => alterarEscalaTexto(escalaTexto - FONTE_PASSO)}
        >
          A−
        </button>
        <button
          type="button"
          class="material-font-pct"
          data-material-fonte="reset"
          disabled={escalaTexto === 100}
          aria-label={label(
            `Tamanho da fonte ${escalaTexto}%. Clique para restaurar 100%`,
            `Font size ${escalaTexto}%. Click to reset to 100%`,
          )}
          title={label('Restaurar tamanho padrão (100%)', 'Reset to default size (100%)')}
          onclick={() => alterarEscalaTexto(100)}
        >
          {escalaTexto}%
        </button>
        <button
          type="button"
          class="material-font-btn"
          data-material-fonte="mais"
          disabled={escalaTexto >= FONTE_MAX}
          aria-label={label('Aumentar fonte do texto', 'Increase text font size')}
          title={label('Aumentar fonte do texto', 'Increase text font size')}
          onclick={() => alterarEscalaTexto(escalaTexto + FONTE_PASSO)}
        >
          A+
        </button>
      </div>
    </div>

    <div class="material-legend" aria-label={label('Legenda do material', 'Material legend')}>
      <span class="material-legend-item">
        <span class="material-swatch is-slide"></span>{label('No slide', 'On slide')}
      </span>
      <span class="material-legend-item">
        <span class="material-swatch is-linked"></span>{label('Nota do bloco', 'Block note')}
      </span>
      <span class="material-legend-item">
        <span class="material-swatch is-free"></span>{label('Texto normal', 'Regular text')}
      </span>
      <span class="material-legend-hint">
        <kbd>/</kbd>
        {label('inserir', 'insert')}
      </span>
      <span class="material-legend-hint">
        <kbd>$</kbd>
        {label('fórmula', 'formula')}
      </span>
      <span class="material-legend-hint">
        <kbd>\</kbd>
        {label('símbolos', 'symbols')}
      </span>
      <span class="material-legend-hint">
        <kbd>Tab</kbd>
        {label('próxima lacuna', 'next slot')}
      </span>
    </div>
    {#if buscaAberta && mostrarResultados && termo}
      <section class="material-find" aria-label={label('Buscar no material', 'Find in material')}>
        <div role="status">
          {label(`Resultados: ${resultados.length}`, `Results: ${resultados.length}`)}
        </div>
        {#if resultados.length}
          <ul>
            {#each resultados as resultado}
              <li>
                <button type="button" onclick={() => void irAoResultado(resultado)}>
                  <small>{resultado.tipo}</small><span class="material-find-preview"><TextoMaterial texto={resultado.trecho} previa /></span>
                </button>
              </li>
            {/each}
          </ul>
        {/if}
      </section>
    {/if}
  </div>

  {#if subModo === 'documento'}
    <div class="material-doc-scroll" use:rolagem={subModo}>
      <article class="material-doc-article">
        <header class="material-doc-cover">
          <label class="material-doc-heading">
            <input
              class="material-doc-title"
              type="text"
              value={editor.title}
              aria-label={label('Título do material', 'Material title')}
              oninput={(e) => {
                const v = e.currentTarget.value;
                if (v.trim()) editor.title = v;
              }}
            />
            {#if temNotacaoDeSlide(editor.title)}
              <span class="material-doc-title material-title-preview" aria-hidden="true"><MathText text={editor.title} /></span>
            {/if}
          </label>
          <p class="material-doc-sub">
            {label(
              'Os cartões cinza são o que aparece no slide, e editar aqui muda lá. As notas embaixo deles e o texto sem caixa só existem no material.',
              'Gray cards are what the slide shows, and editing here changes it there. Notes under them and unboxed text live only in the material.',
            )}
          </p>
        </header>

        {#each editor.slides as slide, idx (slide.id)}
          <section class="material-section" data-secao-material={slide.id}>
            <div class="material-section-meta">
              <span>Slide {idx + 1}{#if slide.category} · <MathText text={slide.category} />{/if}</span>
              <button type="button" class="material-section-jump" onclick={() => irParaBloco(idx)}>
                <Icon name="presentation" />
                <span>{label(`Abrir slide ${idx + 1}`, `Open slide ${idx + 1}`)}</span>
              </button>
            </div>
            {@render corpoDaSecao(slide, idx)}
          </section>
        {/each}
      </article>
    </div>
  {:else if slideAtual}
    <div class="material-split">
      <section class="material-split-left" use:rolagem={subModo}>
        <div class="material-split-inner" data-secao-material={slideAtual.id}>
          <nav class="material-slide-pager" aria-label={label('Navegação de slides', 'Slide navigation')}>
            {#if slideAtual.category}
              <span class="material-section-meta"><MathText text={slideAtual.category} /></span>
            {/if}
            <div class="material-slide-pager-btns">
              <button
                type="button"
                class="material-pager-btn"
                disabled={editor.active <= 0}
                aria-label={label('Slide anterior', 'Previous slide')}
                onclick={() => editor.selectSlide(editor.active - 1)}
              >
                <Icon name="chevron-left" />
                <span>{label('Anterior', 'Previous')}</span>
              </button>
              <span class="material-slide-count" role="status">
                {editor.active + 1} {label('de', 'of')} {editor.slides.length}
              </span>
              <button
                type="button"
                class="material-pager-btn material-pager-next"
                disabled={editor.active >= editor.slides.length - 1}
                aria-label={label('Próximo slide', 'Next slide')}
                onclick={() => editor.selectSlide(editor.active + 1)}
              >
                <span>{label('Próximo', 'Next')}</span>
                <Icon name="chevron-right" />
              </button>
            </div>
          </nav>
          {@render corpoDaSecao(slideAtual, editor.active)}
        </div>
      </section>

      <aside class="material-painel" aria-label={label('Estudo por slide', 'Study by slide')}>
        <div class="material-abas" role="tablist" aria-label={label('Recursos de estudo', 'Study tools')}>
          {#each abas as aba, i}
            <button
              type="button"
              role="tab"
              id={'mat-aba-' + aba[0]}
              aria-selected={painel === aba[0]}
              aria-controls="mat-painel"
              tabindex={painel === aba[0] ? 0 : -1}
              onclick={() => (painel = aba[0])}
              onkeydown={(e) => navegarAbas(e, i)}
            >
              {aba[pt ? 1 : 2]}
            </button>
          {/each}
        </div>
        {#key slideAtual.id + '-' + painel}
          <div
            id="mat-painel"
            role="tabpanel"
            tabindex="0"
            aria-labelledby={'mat-aba-' + painel}
            class:material-split-right={painel === 'slide'}
            class:material-recurso={painel !== 'slide'}
          >
            {#if painel === 'slide'}
              <span class="material-stage-badge">
                <Icon name="presentation" />
                <span>
                  {label(`Slide ${editor.active + 1} · Prévia ao vivo`, `Slide ${editor.active + 1} · Live preview`)}
                </span>
              </span>
              <div
                class="material-live-slide-frame"
                bind:this={liveFrameEl}
                style:aspect-ratio={`${slideW} / ${slideH}`}
              >
                <div
                  class="material-live-slide-scaler"
                  style:width={`${slideW}px`}
                  style:height={`${slideH}px`}
                  style:transform={`scale(${liveScale})`}
                >
                  <DeckSlide slide={slideAtual} />
                </div>
              </div>
              <button
                type="button"
                class="material-on-slide-btn"
                style="height:28px;padding:0 12px"
                onclick={() => irParaBloco(editor.active)}
              >
                {label('Editar layout no palco de slides', 'Edit layout on slide stage')}
              </button>
            {:else}
              <Exercicios slide={slideAtual} destinoBusca={buscaPratica} />
            {/if}
          </div>
        {/key}
      </aside>
    </div>
  {/if}
</div>

{#if raizMaterial}<AcoesFormula raiz={raizMaterial} />{/if}
