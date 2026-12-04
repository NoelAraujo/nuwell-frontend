<script lang="ts">
  import { tick } from 'svelte';
  import Filmstrip from './Filmstrip.svelte';
  import FonteSidebarOverleaf from './FonteSidebarOverleaf.svelte';
  import Icon from './Icon.svelte';
  import SlideStage from './SlideStage.svelte';
  import {
    encontrarOcorrenciasTexto,
    formatarTamanhoArquivo,
    inserirSnippetNoTexto,
    SNIPPETS_BEAMER,
    snippetArquivoParaFormato,
    tipoArquivoOrigem,
  } from './fonteArvoreArquivos';
  import type { ArquivoOrigemResumo } from '../importacao/vinculoFonte';
  import '../../styles/sintaxe-fonte.css';
  import { classificarBlocosPorLinha, destacarPorCaminho, medirLinhasVisuais } from './sintaxeFonte';
  import { faixaDaLinhaNoTexto, indentarSelecaoComEspacos, mapaDeDiagnosticosPorLinha } from './fonteAoVivoHelpers';
  import { editor } from '../state/editor.svelte';
  import { idioma } from '../state/idioma.svelte';
  import { monitorFonte } from '../projetos/monitorFonte.svelte';
  import { navegacao } from '../workspace/navegacao.svelte';
  import { armazenamentoLocal } from '../windows/armazenamento';
  import { contentScale } from '../zoom/contentScale.svelte';
  import {
    aplicarDestaqueTextoNoPalco,
    calcularFaixaSlideNoArquivo,
    criarSnapshotBlocos,
    detectarBlocosAlterados,
    encontrarSlidePorLinha,
    limparDestaqueTextoNoPalco,
  } from '../projetos/destaqueEdicaoFonte';
  import type { DiagnosticoFonte } from '../importacao/vinculoFonte';
  import type { BlockId } from '../types';
  import {
    CHAVE_LAYOUT,
    CHAVE_SIDEBAR,
    CHAVE_SPLIT,
    CHAVE_WRAP,
    DEBOUNCE_SALVAR_MS,
    ECO_SALVAMENTO_MS,
    limitarPercentualSplit,
    SPLIT_MAX,
    SPLIT_MIN,
    SPLIT_PADRAO,
    type ModoLayout,
  } from './fonteAoVivoConfig';

  interface Props {
    onpresent: () => void;
    onsettings: () => void;
    onselectslide: (index: number) => void;
  }

  let { onpresent, onsettings, onselectslide }: Props = $props();

  const armazenamento = armazenamentoLocal();

  function lerLayoutInicial(): ModoLayout {
    return armazenamento.ler(CHAVE_LAYOUT) === 'slides' ? 'slides' : 'dividido';
  }

  function lerSplitInicial(): number {
    const bruto = Number(armazenamento.ler(CHAVE_SPLIT));
    if (Number.isFinite(bruto) && bruto >= SPLIT_MIN && bruto <= SPLIT_MAX) return bruto;
    return SPLIT_PADRAO;
  }

  function lerSidebarInicial(): boolean {
    const salvo = armazenamento.ler(CHAVE_SIDEBAR);
    if (salvo === 'false') return false;
    if (salvo === 'true') return true;
    return typeof window !== 'undefined' ? !window.matchMedia('(max-width: 860px)').matches : true;
  }

  let layoutMode = $state<ModoLayout>(lerLayoutInicial());
  let sidebarAberta = $state<boolean>(lerSidebarInicial());
  let wordWrap = $state<boolean>(armazenamento.ler(CHAVE_WRAP) === 'true');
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
  let assetSelecionado = $state<ArquivoOrigemResumo | null>(null);
  let ultimaSelecaoEditor: { inicio: number; fim: number } | null = null;
  let imagemZoom = $state<number>(0); // 0 = ajustar (fit)
  let imagemDimensoes = $state<{ largura: number; altura: number } | null>(null);
  let buscaAberta = $state(false);
  let termoBusca = $state('');
  let indiceBusca = $state(0);
  let buscaInputEl: HTMLInputElement | undefined = $state();
  let snippetCopiado = $state(false);
  let timerSnippetCopiado: ReturnType<typeof setTimeout> | undefined;
  let splitPercent = $state<number>(lerSplitInicial());
  let arrastandoDivisor = $state(false);
  let isMobileSplit = $state(typeof window !== 'undefined' ? window.matchMedia('(max-width: 860px)').matches : false);
  let splitContainer: HTMLElement | undefined = $state();

  // Popover de status e diálogo de conversão
  let popoverAberto = $state(false);
  let popoverAnchor: HTMLDivElement | undefined = $state();
  let dialogConverter: HTMLDialogElement | undefined = $state();
  let convertendo = $state(false);
  let erroConversao = $state('');
  let caminhoCopiado = $state(false);
  let recompilando = $state(false);

  // Estado do editor de código local
  let arquivoAberto = $state('');
  let conteudo = $state('');
  let revisaoAtual = $state<string | null>(null);
  let ultimoConteudoSalvo = $state('');
  let carregandoArquivo = $state(false);
  let estadoSalvamento = $state<'limpo' | 'pendente' | 'salvando' | 'salvo' | 'erro'>('limpo');
  let erroSalvamento = $state('');
  let alteracaoExternaPendente = $state(false);
  let linhaDestacada = $state<number | null>(null);

  let textareaEl: HTMLTextAreaElement | undefined = $state();
  let gutterEl: HTMLDivElement | undefined = $state();
  let backdropEl: HTMLDivElement | undefined = $state();
  let highlightEl: HTMLPreElement | undefined = $state();
  let scrollTopCode = $state(0);

  const blocosPorLinha = $derived(
    classificarBlocosPorLinha(conteudo, /\.(?:md|markdown)$/i.test(arquivoAberto) ? 'markdown' : 'latex'),
  );

  let timerSalvar: ReturnType<typeof setTimeout> | undefined;
  let timerCopiado: ReturnType<typeof setTimeout> | undefined;
  let timerDestaqueLinha: ReturnType<typeof setTimeout> | undefined;
  let timerDestaqueEdicao: ReturnType<typeof setTimeout> | undefined;
  let timerFlashBloco: ReturnType<typeof setTimeout> | undefined;
  let limparDestaqueAtual: (() => void) | null = null;
  let ultimoSlideSnapshot: { id: number; blocos: Map<BlockId, { json: string; texto: string }> } | null = null;
  let ultimoSlideSincronizado = -1;
  let ultimoTokenExterno = 0;
  let ultimoSalvoEm = 0;
  let ultimoSalvoCaminho = '';

  const pt = $derived(idioma.atual === 'pt-BR');
  const sujo = $derived(conteudo !== ultimoConteudoSalvo);

  const arquivosEditaveis = $derived(monitorFonte.arquivosOrigem.filter((a) => a.editavel));

  const errosCount = $derived(monitorFonte.diagnosticos.filter((d) => d.nivel === 'erro').length);

  const avisosCount = $derived(monitorFonte.diagnosticos.filter((d) => d.nivel === 'aviso').length);

  const errosPorArquivo = $derived.by(() => {
    // eslint-disable-next-line svelte/prefer-svelte-reactivity -- Map local dentro de $derived.by; o derived já é reativo
    const mapa = new Map<string, number>();
    for (const d of monitorFonte.diagnosticos) {
      if (d.nivel !== 'erro') continue;
      const alvo = d.arquivo || monitorFonte.principal;
      if (!alvo) continue;
      mapa.set(alvo, (mapa.get(alvo) ?? 0) + 1);
    }
    return mapa;
  });

  const diagnosticosPorLinha = $derived.by(() => {
    if (!arquivoAberto) return new Map<number, 'erro' | 'aviso'>();
    const doArquivo = monitorFonte.diagnosticos.filter((d) => (d.arquivo || monitorFonte.principal) === arquivoAberto);
    return mapaDeDiagnosticosPorLinha(doArquivo);
  });

  const numeroLinhas = $derived(Math.max(1, conteudo.split('\n').length));

  const slideAtual = $derived(editor.slides[editor.active] ?? null);

  const faixaSlideAtivo = $derived(
    calcularFaixaSlideNoArquivo(editor.slides, slideAtual, arquivoAberto, monitorFonte.principal, numeroLinhas),
  );

  const htmlDestacado = $derived(destacarPorCaminho(arquivoAberto, conteudo, faixaSlideAtivo));

  const caminhoExibido = $derived(
    monitorFonte.caminhoOrigem || (monitorFonte.principal ? `origem/${monitorFonte.principal}` : 'origem/'),
  );

  const extensaoBadge = $derived(monitorFonte.formato === 'latex' ? '.tex' : '.md');

  const statusPillInfo = $derived.by(() => {
    if (monitorFonte.estado === 'erro' || errosCount > 0) {
      const n = Math.max(errosCount, 1);
      return {
        tom: 'erro' as const,
        rotulo: pt ? `Erro na fonte (${n})` : `Source error (${n})`,
      };
    }
    if (monitorFonte.pausado || monitorFonte.estado === 'pausado') {
      return {
        tom: 'pausado' as const,
        rotulo: pt ? 'Pausado' : 'Paused',
      };
    }
    if (monitorFonte.estado === 'compilando' || recompilando) {
      return {
        tom: 'compilando' as const,
        rotulo: pt ? 'Compilando…' : 'Compiling…',
      };
    }
    return {
      tom: 'ao-vivo' as const,
      rotulo: pt ? `Fonte ao vivo (${extensaoBadge})` : `Live source (${extensaoBadge})`,
    };
  });

  function definirLayout(modo: ModoLayout) {
    layoutMode = modo;
    armazenamento.gravar(CHAVE_LAYOUT, modo);
  }

  function alternarSidebar() {
    sidebarAberta = !sidebarAberta;
    armazenamento.gravar(CHAVE_SIDEBAR, String(sidebarAberta));
  }

  function selecionarItemArvore(arq: ArquivoOrigemResumo) {
    if (arq.editavel) {
      assetSelecionado = null;
      void abrirArquivo(arq.caminho);
    } else {
      if (textareaEl) {
        ultimaSelecaoEditor = { inicio: textareaEl.selectionStart, fim: textareaEl.selectionEnd };
      }
      assetSelecionado = arq;
      imagemZoom = 0;
      imagemDimensoes = null;
      snippetCopiado = false;
    }
  }

  async function criarArquivoOrigem(caminho: string): Promise<string | null> {
    const template = /\.md$/i.test(caminho)
      ? `# ${caminho.replace(/\.md$/i, '')}\n\n`
      : /\.tex$/i.test(caminho)
        ? `% ${caminho}\n\\begin{frame}{Novo slide}\n  \n\\end{frame}\n`
        : '';
    const res = await monitorFonte.salvarArquivo(caminho, template, null);
    if (!res.ok) return res.erro;
    await monitorFonte.listarOrigem();
    assetSelecionado = null;
    await abrirArquivo(caminho, { forcar: true });
    return null;
  }

  function alternarWordWrap() {
    wordWrap = !wordWrap;
    armazenamento.gravar(CHAVE_WRAP, String(wordWrap));
  }

  function inserirNoEditor(antes: string, depois = '') {
    if (!arquivoAberto) return;
    const vindoDeAsset = Boolean(assetSelecionado);
    assetSelecionado = null;
    void tick().then(() => {
      if (!textareaEl) return;
      let inicio: number;
      let fim: number;
      if (vindoDeAsset) {
        const salvo = ultimaSelecaoEditor;
        if (salvo && salvo.inicio > 0) {
          inicio = Math.min(salvo.inicio, conteudo.length);
          fim = Math.min(salvo.fim, conteudo.length);
        } else {
          const endDoc = conteudo.lastIndexOf('\\end{document}');
          inicio = endDoc >= 0 ? endDoc : conteudo.length;
          fim = inicio;
        }
      } else {
        inicio = textareaEl.selectionStart ?? conteudo.length;
        fim = textareaEl.selectionEnd ?? inicio;
      }
      const res = inserirSnippetNoTexto(conteudo, inicio, fim, antes, depois);
      conteudo = res.texto;
      agendarSalvamento();
      void tick().then(() => {
        if (!textareaEl) return;
        textareaEl.focus();
        textareaEl.setSelectionRange(res.selecaoInicio, res.selecaoFim);
      });
    });
  }

  const ocorrenciasBusca = $derived(encontrarOcorrenciasTexto(conteudo, termoBusca));

  function abrirBusca() {
    buscaAberta = true;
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
    const alturaLinha = parseFloat(estilo.lineHeight) || 19.375;
    textareaEl.scrollTop = Math.max(0, (linha - 4) * alturaLinha);
    sincronizarScrollGutter();
  }

  const arquivoAtualEhTex = $derived(!assetSelecionado && /\.tex$/i.test(arquivoAberto));
  const urlAssetBruto = $derived(assetSelecionado ? monitorFonte.urlArquivoBruto(assetSelecionado.caminho) : '');

  async function copiarSnippetAsset(texto: string) {
    try {
      await navigator.clipboard.writeText(texto);
      snippetCopiado = true;
      clearTimeout(timerSnippetCopiado);
      timerSnippetCopiado = setTimeout(() => {
        snippetCopiado = false;
      }, 1600);
    } catch {
      /* clipboard indisponível */
    }
  }

  function irParaSlidePeloOutline(indice: number) {
    onselectslide(indice);
    const alvo = editor.slides[indice]?.origem;
    if (alvo?.arquivo) {
      assetSelecionado = null;
      if (layoutMode !== 'dividido') definirLayout('dividido');
      void abrirArquivo(alvo.arquivo, { linha: alvo.linha ?? 1 });
    }
  }

  const caminhoBreadcrumb = $derived(assetSelecionado ? assetSelecionado.caminho : arquivoAberto);
  const segmentosBreadcrumb = $derived(caminhoBreadcrumb ? caminhoBreadcrumb.split('/') : []);
  const arquivoAbertoEhPrincipal = $derived(
    !assetSelecionado &&
      Boolean(
        arquivoAberto &&
        (arquivoAberto === monitorFonte.principal ||
          arquivosEditaveis.some((a) => a.caminho === arquivoAberto && a.principal)),
      ),
  );

  // Abre automaticamente o arquivo principal (ou o primeiro editável) quando a lista chega
  $effect(() => {
    const lista = arquivosEditaveis;
    if (!lista.length) return;
    if (arquivoAberto && lista.some((a) => a.caminho === arquivoAberto)) return;
    const principal = lista.find((a) => a.principal || a.caminho === monitorFonte.principal) ?? lista[0];
    if (principal) {
      void abrirArquivo(principal.caminho);
    }
  });

  // Observa mudanças externas via WebSocket
  $effect(() => {
    const alt = monitorFonte.ultimoArquivoAlterado;
    if (!alt || alt.token === ultimoTokenExterno) return;
    ultimoTokenExterno = alt.token;
    if (!arquivoAberto || alt.caminho !== arquivoAberto) return;
    if (ehEcoDoProprioSalvamento(alt.caminho)) return;
    if (sujo) {
      alteracaoExternaPendente = true;
    } else {
      void recarregarArquivoDoDisco(true);
    }
  });

  // Fecha popover ao clicar fora ou apertar Escape
  $effect(() => {
    if (!popoverAberto) return;
    const onPointerDown = (event: PointerEvent) => {
      if (popoverAnchor && !popoverAnchor.contains(event.target as Node | null)) {
        popoverAberto = false;
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') popoverAberto = false;
    };
    window.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  });

  // Ao trocar de slide pelo palco/miniaturas, mantém a faixa do slide visível no
  // código (sem roubar o foco); só rola quando ela está fora da vista.
  $effect(() => {
    const indice = editor.active;
    const faixa = faixaSlideAtivo;
    if (!faixa || !textareaEl || layoutMode !== 'dividido') return;
    if (indice === ultimoSlideSincronizado) return;
    ultimoSlideSincronizado = indice;
    if (document.activeElement === textareaEl) return;
    const estilo = getComputedStyle(textareaEl);
    const alturaLinha = parseFloat(estilo.lineHeight) || 19.375;
    const topoAlvo = Math.max(0, (faixa.inicio - 3) * alturaLinha);
    const visivelInicio = textareaEl.scrollTop;
    const visivelFim = visivelInicio + textareaEl.clientHeight;
    const linhaPos = (faixa.inicio - 1) * alturaLinha;
    const foraDaVista = linhaPos < visivelInicio || linhaPos > visivelFim - alturaLinha * 3;
    if (foraDaVista) {
      textareaEl.scrollTop = topoAlvo;
      sincronizarScrollGutter();
    }
  });

  // Destaca no slide o bloco e as letras alteradas após recompilação ao vivo
  $effect(() => {
    const atual = slideAtual;
    if (!atual) {
      ultimoSlideSnapshot = null;
      return;
    }
    const blocosAtuais = atual.blocks;
    if (ultimoSlideSnapshot && ultimoSlideSnapshot.id === atual.id) {
      const alteracoes = detectarBlocosAlterados(ultimoSlideSnapshot.blocos, blocosAtuais);
      if (alteracoes.length > 0) {
        const blocoPrincipal = alteracoes[0].blockId;
        editor.flash = { slide: atual.id, block: blocoPrincipal };
        clearTimeout(timerFlashBloco);
        timerFlashBloco = setTimeout(() => {
          if (editor.flash?.slide === atual.id && editor.flash.block === blocoPrincipal) {
            editor.flash = null;
          }
        }, 1900);

        clearTimeout(timerDestaqueEdicao);
        limparDestaqueAtual?.();
        void tick().then(() => {
          limparDestaqueAtual = aplicarDestaqueTextoNoPalco(alteracoes);
          timerDestaqueEdicao = setTimeout(() => {
            limparDestaqueAtual?.();
            limparDestaqueAtual = null;
          }, 2400);
        });
      }
    }
    ultimoSlideSnapshot = {
      id: atual.id,
      blocos: criarSnapshotBlocos(blocosAtuais),
    };
  });

  // Observa breakpoint mobile para alternar divisão horizontal (código em cima, slide embaixo)
  $effect(() => {
    if (typeof window === 'undefined') return;
    const mq = window.matchMedia('(max-width: 860px)');
    const atualizar = () => {
      isMobileSplit = mq.matches;
    };
    atualizar();
    mq.addEventListener('change', atualizar);
    return () => mq.removeEventListener('change', atualizar);
  });

  // Limpa timers ao desmontar
  $effect(() => {
    return () => {
      clearTimeout(timerSalvar);
      if (sujo) void salvarAgora();
      clearTimeout(timerCopiado);
      clearTimeout(timerSnippetCopiado);
      clearTimeout(timerDestaqueLinha);
      clearTimeout(timerDestaqueEdicao);
      clearTimeout(timerFlashBloco);
      limparDestaqueAtual?.();
      limparDestaqueTextoNoPalco();
    };
  });

  async function abrirArquivo(caminho: string, opcoes?: { linha?: number; forcar?: boolean }) {
    if (!caminho) return;
    if (caminho === arquivoAberto && !opcoes?.forcar) {
      if (typeof opcoes?.linha === 'number') {
        await irParaLinha(opcoes.linha);
      }
      return;
    }
    if (arquivoAberto && sujo) {
      await salvarAgora();
    }
    clearTimeout(timerSalvar);
    carregandoArquivo = true;
    erroSalvamento = '';
    alteracaoExternaPendente = false;
    const res = await monitorFonte.lerArquivo(caminho);
    carregandoArquivo = false;
    if (!res.ok) {
      erroSalvamento = res.erro;
      estadoSalvamento = 'erro';
      return;
    }
    arquivoAberto = res.caminho;
    conteudo = res.conteudo;
    ultimoConteudoSalvo = res.conteudo;
    revisaoAtual = res.revisao;
    estadoSalvamento = 'limpo';
    if (typeof opcoes?.linha === 'number') {
      await tick();
      await irParaLinha(opcoes.linha);
    }
  }

  async function recarregarArquivoDoDisco(preservarPosicao = false) {
    if (!arquivoAberto) return;
    const scrollAnterior = textareaEl?.scrollTop ?? 0;
    const selInicio = textareaEl?.selectionStart ?? 0;
    const res = await monitorFonte.lerArquivo(arquivoAberto);
    if (!res.ok) {
      erroSalvamento = res.erro;
      estadoSalvamento = 'erro';
      return;
    }
    clearTimeout(timerSalvar);
    conteudo = res.conteudo;
    ultimoConteudoSalvo = res.conteudo;
    revisaoAtual = res.revisao;
    alteracaoExternaPendente = false;
    estadoSalvamento = 'limpo';
    erroSalvamento = '';
    if (preservarPosicao && textareaEl) {
      await tick();
      const pos = Math.min(selInicio, conteudo.length);
      textareaEl.setSelectionRange(pos, pos);
      textareaEl.scrollTop = scrollAnterior;
      sincronizarScrollGutter();
    }
  }

  function manterRascunhoLocal() {
    alteracaoExternaPendente = false;
    revisaoAtual = null;
  }

  /**
   * O monitor avisa que o arquivo mudou logo depois de um salvamento nosso; esse
   * aviso é o eco do próprio salvamento e não deve recarregar o editor.
   */
  function ehEcoDoProprioSalvamento(caminho: string): boolean {
    return ultimoSalvoCaminho === caminho && Date.now() - ultimoSalvoEm < ECO_SALVAMENTO_MS;
  }

  async function salvarAgora() {
    clearTimeout(timerSalvar);
    if (!arquivoAberto || !sujo) return;
    const caminhoAlvo = arquivoAberto;
    const textoEnviar = conteudo;
    estadoSalvamento = 'salvando';
    erroSalvamento = '';
    const res = await monitorFonte.salvarArquivo(caminhoAlvo, textoEnviar, revisaoAtual);
    if (arquivoAberto !== caminhoAlvo) return;
    if (!res.ok) {
      estadoSalvamento = 'erro';
      erroSalvamento = res.erro;
      if (res.conflito) alteracaoExternaPendente = true;
      return;
    }
    revisaoAtual = res.revisao;
    ultimoConteudoSalvo = textoEnviar;
    ultimoSalvoEm = Date.now();
    ultimoSalvoCaminho = caminhoAlvo;
    alteracaoExternaPendente = false;
    estadoSalvamento = conteudo === ultimoConteudoSalvo ? 'salvo' : 'pendente';
  }

  function agendarSalvamento() {
    clearTimeout(timerSalvar);
    if (!sujo) {
      estadoSalvamento = 'limpo';
      return;
    }
    estadoSalvamento = 'pendente';
    erroSalvamento = '';
    timerSalvar = setTimeout(() => {
      void salvarAgora();
    }, DEBOUNCE_SALVAR_MS);
  }

  function aoEditarCodigo() {
    agendarSalvamento();
  }

  function aoTeclarNoCodigo(event: KeyboardEvent) {
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') {
      event.preventDefault();
      void salvarAgora();
      return;
    }
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'f') {
      event.preventDefault();
      abrirBusca();
      return;
    }
    if (event.key === 'Tab' && textareaEl) {
      event.preventDefault();
      const { texto, cursor } = indentarSelecaoComEspacos(conteudo, textareaEl.selectionStart, textareaEl.selectionEnd);
      conteudo = texto;
      agendarSalvamento();
      void tick().then(() => {
        if (!textareaEl) return;
        textareaEl.setSelectionRange(cursor, cursor);
      });
    }
  }

  function sincronizarScrollGutter() {
    if (textareaEl) {
      scrollTopCode = textareaEl.scrollTop;
      if (gutterEl) {
        gutterEl.scrollTop = textareaEl.scrollTop;
      }
      if (backdropEl) {
        backdropEl.scrollTop = textareaEl.scrollTop;
      }
      if (highlightEl) {
        highlightEl.scrollTop = textareaEl.scrollTop;
        highlightEl.scrollLeft = textareaEl.scrollLeft;
      }
    }
  }

  function aoMoverCursorNoCodigo() {
    if (!monitorFonte.seguirSlideEditado || !textareaEl || !arquivoAberto) return;
    const pos = textareaEl.selectionStart;
    const linhaCursor = conteudo.slice(0, pos).split('\n').length;
    const indice = encontrarSlidePorLinha(editor.slides, arquivoAberto, monitorFonte.principal, linhaCursor);
    if (indice >= 0 && indice !== editor.active) {
      ultimoSlideSincronizado = indice;
      onselectslide(indice);
    }
  }

  async function irParaLinha(linha: number) {
    const alvoLinha = Math.max(1, Math.min(linha, numeroLinhas));
    linhaDestacada = alvoLinha;
    clearTimeout(timerDestaqueLinha);
    timerDestaqueLinha = setTimeout(() => {
      linhaDestacada = null;
    }, 2200);

    await tick();
    if (!textareaEl) return;
    const { inicio, fim } = faixaDaLinhaNoTexto(conteudo, alvoLinha);
    textareaEl.focus();
    textareaEl.setSelectionRange(inicio, fim);
    const estilo = getComputedStyle(textareaEl);
    const alturaLinha = parseFloat(estilo.lineHeight) || 20;
    const alvoScroll = Math.max(0, (alvoLinha - 4) * alturaLinha);
    textareaEl.scrollTop = alvoScroll;
    sincronizarScrollGutter();
  }

  async function abrirDiagnostico(diag: DiagnosticoFonte) {
    const arquivo = diag.arquivo || monitorFonte.principal || arquivosEditaveis[0]?.caminho || '';
    popoverAberto = false;
    if (layoutMode !== 'dividido') definirLayout('dividido');
    if (arquivo) {
      await abrirArquivo(arquivo, { linha: diag.linha });
    } else if (typeof diag.linha === 'number') {
      await irParaLinha(diag.linha);
    }
  }

  async function irParaCodigoDoSlide() {
    const origem = slideAtual?.origem;
    if (!origem?.arquivo) return;
    if (layoutMode !== 'dividido') definirLayout('dividido');
    await abrirArquivo(origem.arquivo, { linha: origem.linha ?? 1 });
  }

  async function copiarCaminhoOrigem() {
    try {
      await navigator.clipboard.writeText(caminhoExibido);
      caminhoCopiado = true;
      clearTimeout(timerCopiado);
      timerCopiado = setTimeout(() => {
        caminhoCopiado = false;
      }, 1800);
    } catch {
      /* clipboard indisponível em contexto restrito */
    }
  }

  async function alternarSeguirSlide() {
    await monitorFonte.atualizar({ seguirSlideEditado: !monitorFonte.seguirSlideEditado });
  }

  async function alternarPausa() {
    await monitorFonte.atualizar({ pausado: !monitorFonte.pausado });
  }

  async function recompilarAgora() {
    recompilando = true;
    if (sujo) await salvarAgora();
    await monitorFonte.atualizar({ recompilar: true });
    recompilando = false;
  }

  function abrirDialogoConversao() {
    popoverAberto = false;
    erroConversao = '';
    dialogConverter?.showModal();
  }

  async function confirmarConversao() {
    convertendo = true;
    erroConversao = '';
    const res = await monitorFonte.converterParaEditavel();
    convertendo = false;
    if (!res.ok) {
      erroConversao = res.erro;
      return;
    }
    dialogConverter?.close();
  }

  /** Percentual do ponteiro sobre o divisor, no eixo do breakpoint atual (`null` = sem medida). */
  function percentualNaDivisoria(rect: DOMRect, evento: PointerEvent): number | null {
    if (isMobileSplit) {
      return rect.height > 0 ? ((evento.clientY - rect.top) / rect.height) * 100 : null;
    }
    const larguraSidebar = sidebarAberta && layoutMode === 'dividido' ? 232 : 0;
    const larguraUtil = rect.width - larguraSidebar;
    return larguraUtil > 0 ? ((evento.clientX - rect.left - larguraSidebar) / larguraUtil) * 100 : null;
  }

  function iniciarArrastoDivisor(event: PointerEvent) {
    if (!splitContainer) return;
    event.preventDefault();
    arrastandoDivisor = true;
    const alvo = event.currentTarget as HTMLElement;
    alvo.setPointerCapture(event.pointerId);
    const rect = splitContainer.getBoundingClientRect();

    const onMove = (e: PointerEvent) => {
      const percentual = percentualNaDivisoria(rect, e);
      if (percentual === null) return;
      splitPercent = limitarPercentualSplit(percentual);
    };

    const onUp = (e: PointerEvent) => {
      arrastandoDivisor = false;
      alvo.releasePointerCapture(e.pointerId);
      alvo.removeEventListener('pointermove', onMove);
      alvo.removeEventListener('pointerup', onUp);
      alvo.removeEventListener('pointercancel', onUp);
      armazenamento.gravar(CHAVE_SPLIT, String(splitPercent));
    };

    alvo.addEventListener('pointermove', onMove);
    alvo.addEventListener('pointerup', onUp);
    alvo.addEventListener('pointercancel', onUp);
  }

  function aoTeclarDivisor(event: KeyboardEvent) {
    const diminuir = isMobileSplit ? event.key === 'ArrowUp' : event.key === 'ArrowLeft';
    const aumentar = isMobileSplit ? event.key === 'ArrowDown' : event.key === 'ArrowRight';
    if (diminuir) {
      event.preventDefault();
      splitPercent = Math.max(SPLIT_MIN, splitPercent - 2);
      armazenamento.gravar(CHAVE_SPLIT, String(splitPercent));
    } else if (aumentar) {
      event.preventDefault();
      splitPercent = Math.min(SPLIT_MAX, splitPercent + 2);
      armazenamento.gravar(CHAVE_SPLIT, String(splitPercent));
    }
  }

  function rotuloSalvamento(): string {
    if (carregandoArquivo) return pt ? 'Carregando…' : 'Loading…';
    if (estadoSalvamento === 'salvando') return pt ? 'Salvando…' : 'Saving…';
    if (estadoSalvamento === 'pendente' || sujo) return pt ? 'Não salvo' : 'Unsaved';
    if (estadoSalvamento === 'erro') return erroSalvamento || (pt ? 'Erro ao salvar' : 'Save error');
    if (estadoSalvamento === 'salvo') return pt ? 'Salvo' : 'Saved';
    return '';
  }
</script>

<div class="fonte-shell" class:is-resizing={arrastandoDivisor} class:is-mobile-split={isMobileSplit}>
  <header class="fonte-header">
    <div class="fonte-header-left">
      <button
        type="button"
        class="fonte-back-btn"
        title={pt ? 'Voltar para projetos' : 'Back to projects'}
        aria-label={pt ? 'Voltar para projetos' : 'Back to projects'}
        onclick={() => void navegacao.irParaDashboard()}
      >
        <span aria-hidden="true">←</span>
        <span class="fonte-back-label">{pt ? 'Projetos' : 'Projects'}</span>
      </button>
      <span class="fonte-divider-v" aria-hidden="true"></span>
      <h1 class="fonte-doc-title" title={editor.title}>{editor.title}</h1>
    </div>

    <div class="fonte-header-center" bind:this={popoverAnchor}>
      <button
        type="button"
        class="fonte-status-pill"
        data-tom={statusPillInfo.tom}
        aria-expanded={popoverAberto}
        aria-haspopup="dialog"
        title={statusPillInfo.rotulo}
        onclick={() => {
          popoverAberto = !popoverAberto;
        }}
      >
        <span class="fonte-status-dot" aria-hidden="true"></span>
        <span class="fonte-status-label">{statusPillInfo.rotulo}</span>
        <svg
          class="fonte-chevron"
          viewBox="0 0 16 16"
          fill="none"
          stroke="currentColor"
          stroke-width="1.8"
          aria-hidden="true"
        >
          <path d="M4 6l4 4 4-4" stroke-linecap="round" stroke-linejoin="round" />
        </svg>
      </button>

      {#if popoverAberto}
        <div class="fonte-popover" role="dialog" aria-label={pt ? 'Opções da fonte ao vivo' : 'Live source options'}>
          <div class="fonte-pop-section">
            <span class="fonte-pop-label">{pt ? 'Visualização' : 'View mode'}</span>
            <div class="fonte-pop-mode-row" role="group" aria-label={pt ? 'Modo de visualização' : 'View mode'}>
              <button
                type="button"
                class="fonte-pop-mode-btn"
                aria-pressed={layoutMode === 'dividido'}
                onclick={() => {
                  definirLayout('dividido');
                  popoverAberto = false;
                }}
              >
                {pt ? 'Dividido (código + slides)' : 'Split (code + slides)'}
              </button>
              <button
                type="button"
                class="fonte-pop-mode-btn"
                aria-pressed={layoutMode === 'slides'}
                onclick={() => {
                  definirLayout('slides');
                  popoverAberto = false;
                }}
              >
                {pt ? 'Só slides' : 'Slides only'}
              </button>
            </div>
          </div>

          <div class="fonte-pop-section">
            <span class="fonte-pop-label">{pt ? 'Arquivo principal' : 'Main source file'}</span>
            <div class="fonte-pop-path-row">
              <code class="fonte-pop-path" title={caminhoExibido}>{caminhoExibido}</code>
              <button type="button" class="fonte-pop-copy" onclick={copiarCaminhoOrigem}>
                {caminhoCopiado ? (pt ? 'Copiado!' : 'Copied!') : pt ? 'Copiar caminho' : 'Copy path'}
              </button>
            </div>
          </div>

          <div class="fonte-pop-section fonte-pop-switch-row">
            <div class="fonte-pop-switch-text">
              <strong>{pt ? 'Seguir slide editado' : 'Follow edited slide'}</strong>
              <span>
                {pt ? 'Ir automaticamente ao slide alterado na fonte.' : 'Automatically jump to the modified slide.'}
              </span>
            </div>
            <button
              type="button"
              role="switch"
              class="settings-switch"
              aria-checked={monitorFonte.seguirSlideEditado}
              aria-label={pt ? 'Seguir slide editado' : 'Follow edited slide'}
              onclick={alternarSeguirSlide}
            >
              <span></span>
            </button>
          </div>

          <div class="fonte-pop-section fonte-pop-switch-row">
            <div class="fonte-pop-switch-text">
              <strong>{pt ? 'Rolagem vertical no slide' : 'Vertical slide scroll'}</strong>
              <span>
                {pt
                  ? 'Permite rolar o slide para caber texto ampliado.'
                  : 'Allow scrolling inside the slide to fit scaled text.'}
              </span>
            </div>
            <button
              type="button"
              role="switch"
              class="settings-switch"
              aria-checked={contentScale.alturaAcompanha}
              aria-label={pt ? 'Rolagem vertical no slide' : 'Vertical slide scroll'}
              onclick={() => contentScale.toggleAltura()}
            >
              <span></span>
            </button>
          </div>

          <div class="fonte-pop-actions">
            <button type="button" class="fonte-pop-action-btn" onclick={alternarPausa}>
              {monitorFonte.pausado
                ? pt
                  ? 'Retomar sincronização'
                  : 'Resume sync'
                : pt
                  ? 'Pausar sincronização'
                  : 'Pause sync'}
            </button>
            <button type="button" class="fonte-pop-action-btn" disabled={recompilando} onclick={recompilarAgora}>
              {recompilando ? (pt ? 'Recompilando…' : 'Recompiling…') : pt ? 'Recompilar agora' : 'Recompile now'}
            </button>
          </div>

          <div class="fonte-pop-actions">
            {#if slideAtual?.origem?.arquivo}
              <button
                type="button"
                class="fonte-pop-action-btn fonte-pop-jump-btn"
                onclick={() => {
                  popoverAberto = false;
                  void irParaCodigoDoSlide();
                }}
              >
                {pt ? 'Ir para o código' : 'Jump to code'}
              </button>
            {/if}
            <button
              type="button"
              class="fonte-pop-action-btn"
              onclick={() => {
                popoverAberto = false;
                onsettings();
              }}
            >
              {pt ? 'Configurações globais' : 'Global settings'}
            </button>
          </div>

          {#if monitorFonte.diagnosticos.length > 0}
            <div class="fonte-pop-section">
              <span class="fonte-pop-label">
                {pt
                  ? `Diagnósticos (${monitorFonte.diagnosticos.length})`
                  : `Diagnostics (${monitorFonte.diagnosticos.length})`}
              </span>
              <div class="fonte-pop-diag-list">
                {#each monitorFonte.diagnosticos as diag, i (i)}
                  <button
                    type="button"
                    class="fonte-pop-diag-item"
                    data-nivel={diag.nivel}
                    onclick={() => void abrirDiagnostico(diag)}
                  >
                    <span class="fonte-diag-badge" data-nivel={diag.nivel}>
                      {diag.nivel === 'erro' ? (pt ? 'Erro' : 'Error') : pt ? 'Aviso' : 'Warn'}
                    </span>
                    <span class="fonte-diag-body">
                      {#if diag.arquivo || diag.linha}
                        <strong class="fonte-diag-loc">
                          {diag.arquivo ?? monitorFonte.principal}{diag.linha ? `:${diag.linha}` : ''}
                        </strong>
                      {/if}
                      <span class="fonte-diag-msg">{diag.mensagem}</span>
                    </span>
                  </button>
                {/each}
              </div>
            </div>
          {/if}

          <div class="fonte-pop-footer">
            <button type="button" class="fonte-convert-btn" onclick={abrirDialogoConversao}>
              {pt ? 'Converter para projeto editável (NDJSON)' : 'Convert to editable project (NDJSON)'}
            </button>
          </div>
        </div>
      {/if}
    </div>

    <div class="fonte-header-right">
      <button
        type="button"
        class="present-button fonte-present-btn"
        title={pt ? 'Apresentar em tela cheia' : 'Present fullscreen'}
        onclick={onpresent}
      >
        <Icon name="play" /><span class="fonte-present-label">{pt ? 'Apresentar' : 'Present'}</span>
      </button>
    </div>
  </header>

  <main class="fonte-split" class:is-slides-only={layoutMode === 'slides'} bind:this={splitContainer}>
    {#if layoutMode === 'dividido'}
      {#if sidebarAberta}
        <FonteSidebarOverleaf
          arquivos={monitorFonte.arquivosOrigem}
          arquivoSelecionado={assetSelecionado ? assetSelecionado.caminho : arquivoAberto}
          arquivoSujo={!assetSelecionado && sujo}
          {errosPorArquivo}
          slides={editor.slides}
          slideAtivo={editor.active}
          formato={monitorFonte.formato ?? 'latex'}
          {pt}
          onabrirarquivo={selecionarItemArvore}
          oncriararquivo={criarArquivoOrigem}
          onirparaslide={irParaSlidePeloOutline}
          onrecolher={alternarSidebar}
          onconverter={abrirDialogoConversao}
        />
      {/if}

      <section
        class="fonte-editor-pane"
        style:flex-basis={isMobileSplit
          ? `${splitPercent}%`
          : `calc((100% - ${sidebarAberta ? 232 : 0}px) * ${splitPercent / 100})`}
        aria-label={pt ? 'Editor de código fonte' : 'Source code editor'}
      >
        <div class="fonte-editor-topbar">
          <div class="fonte-topbar-left">
            {#if !sidebarAberta}
              <button
                type="button"
                class="fonte-sidebar-toggle"
                title={pt ? 'Mostrar árvore de arquivos' : 'Show file tree'}
                aria-label={pt ? 'Mostrar árvore de arquivos' : 'Show file tree'}
                onclick={alternarSidebar}
              >
                <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true">
                  <rect x="2" y="2.5" width="12" height="11" rx="1.8" />
                  <path d="M6 2.5v11" />
                </svg>
                <span>{pt ? 'Arquivos' : 'Files'}</span>
              </button>
            {/if}
            <nav class="fonte-breadcrumb" aria-label={pt ? 'Arquivo aberto' : 'Open file'}>
              {#each segmentosBreadcrumb as seg, idx (idx)}
                {#if idx > 0}<span class="fonte-bc-sep" aria-hidden="true">/</span>{/if}
                <span class="fonte-bc-seg" class:is-leaf={idx === segmentosBreadcrumb.length - 1}>{seg}</span>
              {/each}
              {#if arquivoAbertoEhPrincipal}
                <span class="fonte-bc-main">{pt ? 'principal' : 'main'}</span>
              {/if}
              {#if !assetSelecionado && sujo}
                <span class="fonte-tab-dirty" title={pt ? 'Não salvo' : 'Unsaved'}></span>
              {/if}
            </nav>
          </div>
          <div class="fonte-topbar-right">
            {#if !assetSelecionado}
              <span class="fonte-save-indicator" data-estado={estadoSalvamento} title={erroSalvamento || undefined}>
                {rotuloSalvamento()}
              </span>
            {/if}
            <button
              type="button"
              class="fonte-recompile-btn"
              disabled={recompilando}
              title={pt ? 'Recompilar apresentação agora' : 'Recompile presentation now'}
              onclick={recompilarAgora}
            >
              <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true">
                <path d="M13.5 8a5.5 5.5 0 1 1-1.4-3.7" stroke-linecap="round" />
                <path d="M13.5 2.8v2.6h-2.6" stroke-linecap="round" stroke-linejoin="round" />
              </svg>
              <span>{recompilando ? (pt ? 'Compilando…' : 'Compiling…') : pt ? 'Recompilar' : 'Recompile'}</span>
            </button>
          </div>
        </div>

        {#if assetSelecionado}
          {@const tipoAsset = tipoArquivoOrigem(assetSelecionado.caminho)}
          {@const snippet = snippetArquivoParaFormato(assetSelecionado.caminho, monitorFonte.formato ?? 'latex')}
          {#if tipoAsset === 'imagem' && urlAssetBruto}
            <div class="fonte-img-viewer">
              <div class="fonte-img-toolbar">
                <span class="fonte-img-meta">
                  {#if imagemDimensoes}{imagemDimensoes.largura} × {imagemDimensoes.altura} px ·
                  {/if}
                  {formatarTamanhoArquivo(assetSelecionado.tamanho)}
                </span>
                <div class="fonte-img-zoom-group">
                  <button
                    type="button"
                    class="fonte-mini-btn"
                    aria-pressed={imagemZoom === 0}
                    onclick={() => {
                      imagemZoom = 0;
                    }}
                  >
                    {pt ? 'Ajustar' : 'Fit'}
                  </button>
                  <button
                    type="button"
                    class="fonte-mini-btn"
                    onclick={() => {
                      imagemZoom = Math.max(25, (imagemZoom || 100) - 25);
                    }}
                  >
                    −
                  </button>
                  <span class="fonte-img-zoom-val">{imagemZoom === 0 ? 'Auto' : `${imagemZoom}%`}</span>
                  <button
                    type="button"
                    class="fonte-mini-btn"
                    onclick={() => {
                      imagemZoom = Math.min(300, (imagemZoom || 100) + 25);
                    }}
                  >
                    +
                  </button>
                </div>
                <div class="fonte-img-actions">
                  {#if arquivoAberto}
                    <button
                      type="button"
                      class="fonte-banner-btn primary"
                      onclick={() => inserirNoEditor(`${snippet}\n`)}
                    >
                      {pt ? 'Inserir no código' : 'Insert in code'}
                    </button>
                  {/if}
                  <button type="button" class="fonte-banner-btn" onclick={() => void copiarSnippetAsset(snippet)}>
                    {snippetCopiado
                      ? pt
                        ? 'Copiado!'
                        : 'Copied!'
                      : pt
                        ? 'Copiar \\includegraphics'
                        : 'Copy \\includegraphics'}
                  </button>
                  <button
                    type="button"
                    class="fonte-banner-btn"
                    onclick={() => {
                      assetSelecionado = null;
                    }}
                  >
                    {pt ? 'Voltar ao código' : 'Back to code'}
                  </button>
                </div>
              </div>
              <div class="fonte-img-canvas">
                <img
                  src={urlAssetBruto}
                  alt={assetSelecionado.caminho}
                  class="fonte-img-preview"
                  class:is-fit={imagemZoom === 0}
                  style:width={imagemZoom > 0 ? `${imagemZoom}%` : undefined}
                  onload={(e) => {
                    const img = e.currentTarget as HTMLImageElement;
                    if (img.naturalWidth && img.naturalHeight) {
                      imagemDimensoes = { largura: img.naturalWidth, altura: img.naturalHeight };
                    }
                  }}
                />
              </div>
            </div>
          {:else if tipoAsset === 'pdf' && urlAssetBruto}
            <div class="fonte-img-viewer">
              <div class="fonte-img-toolbar">
                <span class="fonte-img-meta">
                  PDF · {formatarTamanhoArquivo(assetSelecionado.tamanho)}
                </span>
                <div class="fonte-img-actions">
                  <a class="fonte-banner-btn" href={urlAssetBruto} target="_blank" rel="noopener noreferrer">
                    {pt ? 'Abrir em nova aba' : 'Open in new tab'}
                  </a>
                  <button
                    type="button"
                    class="fonte-banner-btn"
                    onclick={() => {
                      assetSelecionado = null;
                    }}
                  >
                    {pt ? 'Voltar ao código' : 'Back to code'}
                  </button>
                </div>
              </div>
              <iframe class="fonte-pdf-frame" src={urlAssetBruto} title={assetSelecionado.caminho}></iframe>
            </div>
          {:else}
            <div class="fonte-asset-view">
              <div class="fonte-asset-card">
                <div class="fonte-asset-badge">{tipoAsset.toUpperCase()}</div>
                <h2 class="fonte-asset-name">{assetSelecionado.caminho.split('/').pop()}</h2>
                <code class="fonte-asset-path">{assetSelecionado.caminho}</code>
                <p class="fonte-asset-meta">
                  {formatarTamanhoArquivo(assetSelecionado.tamanho)}
                  · {pt ? 'Arquivo de recurso em origem/' : 'Asset file in origem/'}
                </p>
                <div class="fonte-asset-snippet">
                  <code>{snippet}</code>
                </div>
                <div class="fonte-asset-actions">
                  <button
                    type="button"
                    class="fonte-banner-btn primary"
                    onclick={() => void copiarSnippetAsset(snippet)}
                  >
                    {snippetCopiado ? (pt ? 'Copiado!' : 'Copied!') : pt ? 'Copiar caminho' : 'Copy path'}
                  </button>
                  <button
                    type="button"
                    class="fonte-banner-btn"
                    onclick={() => {
                      assetSelecionado = null;
                    }}
                  >
                    {pt ? 'Voltar ao código' : 'Back to code'}
                  </button>
                </div>
              </div>
            </div>
          {/if}
        {:else}
          {#if arquivoAberto}
            <div class="fonte-beamer-bar" role="toolbar" aria-label={pt ? 'Ferramentas do editor' : 'Editor toolbar'}>
              {#if arquivoAtualEhTex}
                <div class="fonte-beamer-snippets">
                  {#each SNIPPETS_BEAMER as sn (sn.id)}
                    <button
                      type="button"
                      class="fonte-mini-btn"
                      disabled={!arquivoAberto || carregandoArquivo}
                      onclick={() => inserirNoEditor(sn.antes, sn.depois)}
                    >
                      {pt ? sn.rotuloPt : sn.rotuloEn}
                    </button>
                  {/each}
                </div>
              {/if}
              <div class="fonte-beamer-utils">
                <button
                  type="button"
                  class="fonte-mini-btn"
                  aria-pressed={wordWrap}
                  title={pt ? 'Quebra automática de linha' : 'Toggle word wrap'}
                  onclick={alternarWordWrap}
                >
                  {pt ? 'Quebra' : 'Wrap'}
                </button>
                <button
                  type="button"
                  class="fonte-mini-btn"
                  aria-pressed={buscaAberta}
                  title={pt ? 'Buscar no arquivo (Ctrl/Cmd+F)' : 'Find in file (Ctrl/Cmd+F)'}
                  onclick={() => {
                    if (buscaAberta) buscaAberta = false;
                    else abrirBusca();
                  }}
                >
                  {pt ? 'Buscar' : 'Find'}
                </button>
              </div>
            </div>
          {/if}

          {#if buscaAberta}
            <div class="fonte-find-bar" role="search">
              <input
                bind:this={buscaInputEl}
                type="search"
                class="fonte-find-input"
                bind:value={termoBusca}
                placeholder={pt ? 'Buscar no arquivo…' : 'Find in file…'}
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
              <span class="fonte-find-count">
                {termoBusca.trim()
                  ? ocorrenciasBusca.length
                    ? `${(indiceBusca % ocorrenciasBusca.length) + 1}/${ocorrenciasBusca.length}`
                    : '0/0'
                  : ''}
              </span>
              <button
                type="button"
                class="fonte-mini-btn"
                disabled={!ocorrenciasBusca.length}
                onclick={() => irParaOcorrencia(-1)}
              >
                ↑
              </button>
              <button
                type="button"
                class="fonte-mini-btn"
                disabled={!ocorrenciasBusca.length}
                onclick={() => irParaOcorrencia(1)}
              >
                ↓
              </button>
              <button
                type="button"
                class="fonte-mini-btn"
                aria-label={pt ? 'Fechar busca' : 'Close find'}
                onclick={() => {
                  buscaAberta = false;
                  textareaEl?.focus();
                }}
              >
                ✕
              </button>
            </div>
          {/if}

          {#if alteracaoExternaPendente}
            <div class="fonte-external-banner" role="alert">
              <span>
                {pt
                  ? 'Este arquivo foi alterado no disco enquanto você tinha edições locais.'
                  : 'This file changed on disk while you had local edits.'}
              </span>
              <div class="fonte-external-actions">
                <button
                  type="button"
                  class="fonte-banner-btn primary"
                  onclick={() => void recarregarArquivoDoDisco(true)}
                >
                  {pt ? 'Recarregar do disco' : 'Reload from disk'}
                </button>
                <button type="button" class="fonte-banner-btn" onclick={manterRascunhoLocal}>
                  {pt ? 'Manter rascunho' : 'Keep draft'}
                </button>
              </div>
            </div>
          {/if}

          <div class="fonte-code-wrap">
            <div class="fonte-gutter" bind:this={gutterEl} aria-hidden="true">
              {#each Array.from({ length: numeroLinhas }, (_, idx) => idx + 1) as num (num)}
                {@const nivel = diagnosticosPorLinha.get(num)}
                {@const noSlideAtivo = Boolean(
                  faixaSlideAtivo && num >= faixaSlideAtivo.inicio && num <= faixaSlideAtivo.fim,
                )}
                <div
                  class="fonte-gutter-line"
                  style:height={mapaLinhasVisuais
                    ? `calc(${mapaLinhasVisuais.alturas[num - 1] ?? 1} * 1.55em)`
                    : undefined}
                  class:is-active-slide={noSlideAtivo}
                  class:is-dimmed={Boolean(faixaSlideAtivo && !noSlideAtivo)}
                  class:is-active-slide-start={faixaSlideAtivo?.inicio === num}
                  class:is-error={nivel === 'erro'}
                  class:is-warn={nivel === 'aviso'}
                  class:is-highlighted={linhaDestacada === num}
                >
                  {num}
                </div>
              {/each}
            </div>

            <div class="fonte-editor-surface">
              <div class="fonte-blocks-backdrop" bind:this={backdropEl} aria-hidden="true">
                {#each Array.from({ length: numeroLinhas }, (_, idx) => idx + 1) as num (num)}
                  {@const blocoLinha = blocosPorLinha.get(num)}
                  {@const noSlideAtivo = Boolean(
                    faixaSlideAtivo && num >= faixaSlideAtivo.inicio && num <= faixaSlideAtivo.fim,
                  )}
                  <div
                    class="fonte-backdrop-line syn-blk-band"
                    style:height={mapaLinhasVisuais
                      ? `calc(${mapaLinhasVisuais.alturas[num - 1] ?? 1} * 1.55em)`
                      : undefined}
                    data-blk-tipo={blocoLinha?.tipo}
                    class:is-blk-start={blocoLinha?.inicio}
                    class:is-blk-end={blocoLinha?.fim}
                    class:is-dimmed={Boolean(faixaSlideAtivo && !noSlideAtivo)}
                  >
                    {#if blocoLinha?.inicio && (!faixaSlideAtivo || noSlideAtivo) && faixaSlideAtivo?.inicio !== num}
                      <span class="syn-blk-label"><i></i>{blocoLinha.rotulo}</span>
                    {/if}
                  </div>
                {/each}
              </div>

              {#if faixaSlideAtivo}
                {@const inicioVisual =
                  mapaLinhasVisuais?.deslocamentos[faixaSlideAtivo.inicio - 1] ?? faixaSlideAtivo.inicio - 1}
                {@const fimVisual = mapaLinhasVisuais
                  ? (mapaLinhasVisuais.deslocamentos[faixaSlideAtivo.fim - 1] ?? faixaSlideAtivo.fim - 1) +
                    (mapaLinhasVisuais.alturas[faixaSlideAtivo.fim - 1] ?? 1)
                  : faixaSlideAtivo.fim}
                <div class="fonte-slide-backdrop" style:--scroll-top={`${scrollTopCode}px`} aria-hidden="true">
                  <div
                    class="fonte-slide-band"
                    style:top={`calc(12px + ${inicioVisual} * 1.55em - var(--scroll-top, 0px))`}
                    style:height={`calc(${Math.max(1, fimVisual - inicioVisual)} * 1.55em)`}
                  >
                    <span class="fonte-slide-band-badge">
                      Slide {slideAtual?.number || String(editor.active + 1).padStart(2, '0')}
                    </span>
                  </div>
                </div>
              {/if}

              <pre
                bind:this={highlightEl}
                class="fonte-highlight-layer"
                class:is-wrapped={wordWrap}
                aria-hidden="true"><!-- eslint-disable svelte/no-at-html-tags -- HTML do destaque da fonte; texto escapado por escaparHtml -->{@html htmlDestacado}<!-- eslint-enable svelte/no-at-html-tags --></pre>

              <textarea
                bind:this={textareaEl}
                class="fonte-textarea"
                class:is-wrapped={wordWrap}
                bind:value={conteudo}
                spellcheck="false"
                wrap={wordWrap ? 'soft' : 'off'}
                disabled={!arquivoAberto || carregandoArquivo}
                aria-label={arquivoAberto || (pt ? 'Código fonte' : 'Source code')}
                oninput={aoEditarCodigo}
                onkeydown={aoTeclarNoCodigo}
                onkeyup={aoMoverCursorNoCodigo}
                onmouseup={aoMoverCursorNoCodigo}
                onscroll={sincronizarScrollGutter}></textarea>
            </div>
          </div>
        {/if}

        <div class="fonte-diag-bar" class:has-errors={errosCount > 0}>
          <div class="fonte-diag-bar-head">
            <span>
              {#if monitorFonte.diagnosticos.length === 0}
                {pt ? 'Sem erros ou avisos' : 'No errors or warnings'}
              {:else}
                {pt
                  ? `${errosCount} erro(s), ${avisosCount} aviso(s)`
                  : `${errosCount} error(s), ${avisosCount} warning(s)`}
              {/if}
            </span>
            <span class="fonte-diag-shortcut">Ctrl/Cmd+S</span>
          </div>

          {#if monitorFonte.diagnosticos.length > 0}
            <div class="fonte-diag-list">
              {#each monitorFonte.diagnosticos as diag, i (i)}
                <button
                  type="button"
                  class="fonte-diag-row"
                  data-nivel={diag.nivel}
                  onclick={() => void abrirDiagnostico(diag)}
                >
                  <span class="fonte-diag-badge" data-nivel={diag.nivel}>
                    {diag.nivel === 'erro' ? (pt ? 'Erro' : 'Error') : pt ? 'Aviso' : 'Warn'}
                  </span>
                  {#if diag.arquivo || diag.linha}
                    <span class="fonte-diag-loc">
                      {diag.arquivo ?? monitorFonte.principal}{diag.linha ? `:${diag.linha}` : ''}
                    </span>
                  {/if}
                  <span class="fonte-diag-msg">{diag.mensagem}</span>
                </button>
              {/each}
            </div>
          {/if}
        </div>
      </section>

      <!-- svelte-ignore a11y_no_noninteractive_tabindex -->
      <!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
      <div
        class="fonte-divider"
        role="separator"
        aria-orientation={isMobileSplit ? 'horizontal' : 'vertical'}
        aria-label={pt ? 'Redimensionar painel de código e slides' : 'Resize code and slide panes'}
        aria-valuemin={SPLIT_MIN}
        aria-valuemax={SPLIT_MAX}
        aria-valuenow={Math.round(splitPercent)}
        tabindex="0"
        onpointerdown={iniciarArrastoDivisor}
        onkeydown={aoTeclarDivisor}
      ></div>
    {/if}

    <section class="fonte-stage-pane" aria-label={pt ? 'Palco de slides (somente leitura)' : 'Slide stage (read-only)'}>
      <div class="composition-body fonte-composition-host">
        <SlideStage somenteLeitura {onselectslide} />
        <Filmstrip somenteLeitura {onselectslide} />
      </div>
    </section>
  </main>
</div>

<dialog bind:this={dialogConverter} class="fonte-convert-dialog">
  <div class="fonte-dialog-head">
    <h2>{pt ? 'Converter para projeto editável (NDJSON)?' : 'Convert to editable project (NDJSON)?'}</h2>
  </div>
  <div class="fonte-dialog-body">
    <p>
      {pt
        ? 'Esta ação desvincula a apresentação do monitoramento ao vivo da pasta origem/ e libera a edição visual completa dos blocos no editor nuwell. Essa conversão é de mão única.'
        : 'This action detaches the presentation from live monitoring of the origem/ folder and unlocks full visual block editing in the nuwell editor. This conversion is one-way.'}
    </p>
    {#if erroConversao}
      <p class="fonte-dialog-error" role="alert">{erroConversao}</p>
    {/if}
  </div>
  <div class="fonte-dialog-actions">
    <button type="button" class="fonte-dialog-cancel" disabled={convertendo} onclick={() => dialogConverter?.close()}>
      {pt ? 'Cancelar' : 'Cancel'}
    </button>
    <button type="button" class="fonte-dialog-confirm" disabled={convertendo} onclick={() => void confirmarConversao()}>
      {convertendo ? (pt ? 'Convertendo…' : 'Converting…') : pt ? 'Converter agora' : 'Convert now'}
    </button>
  </div>
</dialog>

<style>
  .fonte-shell {
    display: flex;
    flex-direction: column;
    height: 100vh;
    width: 100%;
    overflow: hidden;
    background: var(--canvas);
    color: var(--ink);
  }

  .fonte-shell.is-resizing {
    user-select: none;
    cursor: col-resize;
  }

  /* ── Top bar ─────────────────────────────────────────────────────────── */
  .fonte-header {
    height: 52px;
    flex-shrink: 0;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    padding: 0 14px;
    background: var(--panel);
    border-bottom: 1px solid var(--line);
  }

  .fonte-header-left {
    display: flex;
    align-items: center;
    gap: 10px;
    min-width: 0;
    flex: 1 1 0;
  }

  .fonte-back-btn {
    border-color: transparent;
    background: transparent;
    padding: 4px 8px;
    min-height: 30px;
    font-size: var(--font-size-md);
    font-weight: 600;
    color: var(--muted);
    white-space: nowrap;
  }

  .fonte-back-btn:hover:not(:disabled) {
    color: var(--ink);
    background: var(--surface-hover);
  }

  .fonte-divider-v {
    width: 1px;
    height: 20px;
    background: var(--line);
    flex-shrink: 0;
  }

  .fonte-doc-title {
    font-size: var(--font-size-lg);
    font-weight: 700;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .fonte-header-center {
    position: relative;
    flex-shrink: 0;
  }

  .fonte-status-pill {
    display: inline-flex;
    align-items: center;
    gap: 7px;
    min-height: 30px;
    padding: 4px 11px;
    border-radius: var(--radius-pill);
    border: 1px solid var(--line);
    background: var(--surface-sunken);
    font-size: var(--font-size-md);
    font-weight: 600;
    color: var(--ink);
  }

  .fonte-status-pill[data-tom='ao-vivo'] {
    border-color: color-mix(in srgb, var(--success) 45%, var(--line));
    background: color-mix(in srgb, var(--success) 10%, var(--panel));
  }

  .fonte-status-pill[data-tom='pausado'] {
    border-color: color-mix(in srgb, var(--warning) 45%, var(--line));
    background: color-mix(in srgb, var(--warning) 10%, var(--panel));
  }

  .fonte-status-pill[data-tom='erro'] {
    border-color: var(--danger-line);
    background: var(--danger-soft);
    color: var(--danger-strong);
  }

  .fonte-status-dot {
    width: 8px;
    height: 8px;
    border-radius: 50%;
    background: var(--success);
    flex-shrink: 0;
  }

  .fonte-status-pill[data-tom='pausado'] .fonte-status-dot {
    background: var(--warning);
  }

  .fonte-status-pill[data-tom='compilando'] .fonte-status-dot {
    background: var(--accent);
  }

  .fonte-status-pill[data-tom='erro'] .fonte-status-dot {
    background: var(--danger);
  }

  .fonte-chevron {
    width: 14px;
    height: 14px;
    flex-basis: 14px;
    opacity: 0.7;
  }

  /* ── Status popover ──────────────────────────────────────────────────── */
  .fonte-popover {
    position: absolute;
    top: calc(100% + 8px);
    left: 50%;
    transform: translateX(-50%);
    width: min(380px, calc(100vw - 24px));
    background: var(--panel);
    border: 1px solid var(--line);
    border-radius: var(--radius-lg);
    box-shadow: var(--shadow-elevated);
    z-index: var(--layer-menu);
    padding: 12px;
    display: flex;
    flex-direction: column;
    gap: 12px;
  }

  .fonte-pop-section {
    display: flex;
    flex-direction: column;
    gap: 6px;
  }

  .fonte-pop-label {
    font-size: var(--font-size-xs);
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.04em;
    color: var(--muted);
  }

  .fonte-pop-path-row {
    display: flex;
    align-items: center;
    gap: 6px;
    background: var(--surface-sunken);
    border: 1px solid var(--line-mid);
    border-radius: var(--radius-sm);
    padding: 4px 6px 4px 8px;
  }

  .fonte-pop-path {
    flex: 1;
    min-width: 0;
    font-family: var(--font-mono);
    font-size: var(--font-size-sm);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .fonte-pop-copy {
    min-height: 24px;
    padding: 2px 8px;
    font-size: var(--font-size-xs);
    font-weight: 600;
    white-space: nowrap;
  }

  .fonte-pop-switch-row {
    flex-direction: row;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    padding: 8px 10px;
    border-radius: var(--radius-sm);
    background: var(--surface-sunken);
    border: 1px solid var(--line-soft);
  }

  .fonte-pop-switch-text {
    display: flex;
    flex-direction: column;
    gap: 2px;
  }

  .fonte-pop-switch-text strong {
    font-size: var(--font-size-md);
  }

  .fonte-pop-switch-text span {
    font-size: var(--font-size-sm);
    color: var(--muted);
  }

  .fonte-pop-actions {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 8px;
  }

  .fonte-pop-action-btn {
    min-height: 30px;
    font-size: var(--font-size-sm);
    font-weight: 600;
  }

  .fonte-pop-diag-list {
    display: flex;
    flex-direction: column;
    gap: 4px;
    max-height: 160px;
    overflow: auto;
  }

  .fonte-pop-diag-item {
    display: flex;
    align-items: flex-start;
    justify-content: flex-start;
    text-align: left;
    gap: 8px;
    width: 100%;
    min-height: 28px;
    padding: 6px 8px;
    border: 0;
    border-radius: var(--radius-sm);
    background: var(--surface-sunken);
    font-size: var(--font-size-sm);
  }

  .fonte-pop-diag-item:hover:not(:disabled) {
    background: var(--surface-hover);
  }

  .fonte-diag-body {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 2px;
    text-align: left;
  }

  .fonte-pop-footer {
    border-top: 1px solid var(--line-soft);
    padding-top: 10px;
  }

  .fonte-convert-btn {
    width: 100%;
    min-height: 34px;
    font-size: var(--font-size-md);
    font-weight: 700;
    background: var(--accent-soft);
    border-color: color-mix(in srgb, var(--accent) 40%, var(--line));
    color: var(--accent);
  }

  .fonte-convert-btn:hover:not(:disabled) {
    background: var(--selected);
  }

  /* ── Header right controls ───────────────────────────────────────────── */
  .fonte-header-right {
    display: flex;
    align-items: center;
    justify-content: flex-end;
    gap: 6px;
    flex: 1 1 0;
    min-width: 0;
  }

  .fonte-present-btn {
    min-height: 32px;
    padding: 5px 12px;
    font-size: var(--font-size-md);
    flex-shrink: 0;
  }

  .fonte-pop-jump-btn {
    color: var(--accent);
    border-color: color-mix(in srgb, var(--accent) 35%, var(--line));
    background: var(--accent-soft);
  }

  .fonte-pop-mode-row {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 6px;
  }

  .fonte-pop-mode-btn {
    min-height: 30px;
    padding: 4px 8px;
    font-size: var(--font-size-sm);
    font-weight: 600;
    color: var(--muted);
    background: var(--surface-sunken);
    border-color: var(--line-mid);
  }

  .fonte-pop-mode-btn[aria-pressed='true'] {
    background: var(--accent-soft);
    border-color: var(--accent);
    color: var(--accent);
    font-weight: 700;
  }

  /* ── Split layout ────────────────────────────────────────────────────── */
  .fonte-split {
    flex: 1 1 auto;
    min-height: 0;
    display: flex;
    width: 100%;
    overflow: hidden;
  }

  .fonte-editor-pane {
    display: flex;
    flex-direction: column;
    min-width: 240px;
    min-height: 0;
    flex-shrink: 0;
    background: var(--panel);
    border-right: 1px solid var(--line);
  }

  .fonte-divider {
    width: 6px;
    flex-shrink: 0;
    cursor: col-resize;
    background: transparent;
    position: relative;
    transition: background var(--motion-fast) ease;
  }

  .fonte-divider::after {
    content: '';
    position: absolute;
    inset: 0 2px;
    background: transparent;
  }

  .fonte-divider:hover::after,
  .fonte-divider:focus-visible::after {
    background: var(--accent-strong);
  }

  /* ── Overleaf-style editor topbar & asset inspector ──────────────────── */
  .fonte-editor-topbar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    min-height: 36px;
    padding: 0 10px;
    background: var(--surface-sunken);
    border-bottom: 1px solid var(--line);
    flex-shrink: 0;
  }

  .fonte-topbar-left {
    display: flex;
    align-items: center;
    gap: 8px;
    min-width: 0;
    flex: 1;
  }

  .fonte-topbar-right {
    display: flex;
    align-items: center;
    gap: 8px;
    flex-shrink: 0;
  }

  .fonte-sidebar-toggle {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    min-height: 26px;
    padding: 0 8px;
    border: 1px solid var(--line);
    border-radius: var(--radius-xs);
    background: var(--panel);
    color: var(--ink);
    font-size: var(--font-size-sm);
    font-weight: 600;
    flex-shrink: 0;
  }

  .fonte-sidebar-toggle svg {
    width: 13px;
    height: 13px;
    color: var(--muted);
  }

  .fonte-sidebar-toggle:hover:not(:disabled) {
    background: var(--surface-hover);
  }

  .fonte-breadcrumb {
    display: flex;
    align-items: center;
    gap: 4px;
    min-width: 0;
    overflow: hidden;
    font-family: var(--font-mono);
    font-size: var(--font-size-sm);
  }

  .fonte-bc-sep {
    color: var(--muted);
    opacity: 0.6;
  }

  .fonte-bc-seg {
    color: var(--muted);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .fonte-bc-seg.is-leaf {
    color: var(--ink);
    font-weight: 600;
  }

  .fonte-bc-main {
    font-family: var(--font-ui);
    font-size: var(--font-size-2xs);
    font-weight: 700;
    padding: 1px 6px;
    border-radius: var(--radius-pill);
    background: color-mix(in srgb, var(--accent) 14%, transparent);
    color: var(--accent);
    flex-shrink: 0;
    margin-left: 2px;
  }

  .fonte-tab-dirty {
    width: 6px;
    height: 6px;
    border-radius: 50%;
    background: var(--warning);
    flex-shrink: 0;
    margin-left: 2px;
  }

  .fonte-save-indicator {
    font-size: var(--font-size-xs);
    color: var(--muted);
    white-space: nowrap;
    flex-shrink: 0;
  }

  .fonte-save-indicator[data-estado='erro'] {
    color: var(--danger);
    font-weight: 600;
  }

  .fonte-recompile-btn {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    min-height: 26px;
    padding: 0 9px;
    border: 1px solid color-mix(in srgb, var(--accent) 36%, var(--line));
    border-radius: var(--radius-xs);
    background: color-mix(in srgb, var(--accent) 10%, var(--panel));
    color: var(--accent);
    font-size: var(--font-size-sm);
    font-weight: 600;
    white-space: nowrap;
  }

  .fonte-recompile-btn svg {
    width: 13px;
    height: 13px;
  }

  .fonte-recompile-btn:hover:not(:disabled) {
    background: var(--accent);
    border-color: var(--accent);
    color: var(--ink-inverse);
  }

  .fonte-asset-view {
    flex: 1 1 auto;
    min-height: 0;
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 24px;
    background: var(--panel);
    overflow: auto;
  }

  .fonte-asset-card {
    width: min(100%, 420px);
    padding: 20px;
    border: 1px solid var(--line);
    border-radius: var(--radius-md);
    background: var(--surface-sunken);
    display: flex;
    flex-direction: column;
    gap: 10px;
  }

  .fonte-asset-badge {
    align-self: flex-start;
    font-size: var(--font-size-2xs);
    font-weight: 700;
    letter-spacing: 0.05em;
    padding: 2px 7px;
    border-radius: var(--radius-pill);
    background: color-mix(in srgb, var(--accent) 14%, transparent);
    color: var(--accent);
  }

  .fonte-asset-name {
    margin: 0;
    font-size: calc(var(--font-size-lg) + 2px);
    font-weight: 700;
    color: var(--ink);
    overflow-wrap: anywhere;
  }

  .fonte-asset-path {
    font-family: var(--font-mono);
    font-size: var(--font-size-sm);
    color: var(--muted);
    overflow-wrap: anywhere;
  }

  .fonte-asset-meta {
    margin: 0;
    font-size: var(--font-size-sm);
    color: var(--muted);
  }

  .fonte-asset-snippet {
    padding: 8px 10px;
    border-radius: var(--radius-xs);
    border: 1px solid var(--line-soft);
    background: var(--panel);
    font-family: var(--font-mono);
    font-size: var(--font-size-sm);
    color: var(--ink);
    overflow-x: auto;
  }

  .fonte-asset-actions {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    margin-top: 4px;
  }

  /* ── Visualizador de imagem / PDF + barra Beamer + busca inline ──────── */
  .fonte-img-viewer {
    flex: 1 1 auto;
    min-height: 0;
    display: flex;
    flex-direction: column;
    background: var(--panel);
  }

  .fonte-img-toolbar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    padding: 6px 10px;
    border-bottom: 1px solid var(--line-soft);
    background: var(--surface-sunken);
    flex-shrink: 0;
  }

  .fonte-img-meta {
    font-size: var(--font-size-xs);
    font-variant-numeric: tabular-nums;
    color: var(--muted);
  }

  .fonte-img-zoom-group,
  .fonte-img-actions {
    display: flex;
    align-items: center;
    gap: 6px;
    flex-wrap: wrap;
  }

  .fonte-img-zoom-val {
    min-width: 36px;
    text-align: center;
    font-size: var(--font-size-xs);
    font-variant-numeric: tabular-nums;
    color: var(--muted);
  }

  .fonte-img-canvas {
    flex: 1 1 auto;
    min-height: 0;
    overflow: auto;
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 20px;
    background-color: var(--surface-sunken);
    background-image:
      linear-gradient(45deg, color-mix(in srgb, var(--line) 45%, transparent) 25%, transparent 25%),
      linear-gradient(-45deg, color-mix(in srgb, var(--line) 45%, transparent) 25%, transparent 25%),
      linear-gradient(45deg, transparent 75%, color-mix(in srgb, var(--line) 45%, transparent) 75%),
      linear-gradient(-45deg, transparent 75%, color-mix(in srgb, var(--line) 45%, transparent) 75%);
    background-size: 16px 16px;
    background-position:
      0 0,
      0 8px,
      8px -8px,
      -8px 0;
  }

  .fonte-img-preview {
    display: block;
    border-radius: var(--radius-xs);
    box-shadow: 0 6px 24px rgb(0 0 0 / 16%);
    background: var(--panel);
  }

  .fonte-img-preview.is-fit {
    max-width: 100%;
    max-height: 100%;
    object-fit: contain;
  }

  .fonte-pdf-frame {
    flex: 1 1 auto;
    width: 100%;
    min-height: 0;
    border: 0;
    background: var(--surface-sunken);
  }

  .fonte-beamer-bar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    min-height: 32px;
    padding: 3px 10px;
    border-bottom: 1px solid var(--line-soft);
    background: color-mix(in srgb, var(--surface-sunken) 65%, var(--panel));
    overflow-x: auto;
    flex-shrink: 0;
  }

  .fonte-beamer-snippets,
  .fonte-beamer-utils {
    display: flex;
    align-items: center;
    gap: 4px;
    flex-shrink: 0;
  }

  .fonte-mini-btn {
    min-height: 24px;
    padding: 0 7px;
    border: 1px solid transparent;
    border-radius: var(--radius-xs);
    background: transparent;
    color: var(--muted);
    font-size: var(--font-size-xs);
    font-weight: 600;
    white-space: nowrap;
  }

  .fonte-mini-btn:hover:not(:disabled) {
    background: var(--surface-hover);
    color: var(--ink);
  }

  .fonte-mini-btn[aria-pressed='true'] {
    background: var(--selected);
    border-color: color-mix(in srgb, var(--accent) 32%, transparent);
    color: var(--accent);
  }

  .fonte-find-bar {
    display: flex;
    align-items: center;
    gap: 6px;
    padding: 5px 10px;
    border-bottom: 1px solid var(--line-soft);
    background: var(--surface-sunken);
    flex-shrink: 0;
  }

  .fonte-find-input {
    flex: 1;
    min-width: 0;
    height: 26px;
    padding: 0 8px;
    border: 1px solid var(--line);
    border-radius: var(--radius-xs);
    background: var(--panel);
    color: var(--ink);
    font-size: var(--font-size-sm);
    font-family: var(--font-mono);
  }

  .fonte-find-input:focus {
    outline: none;
    border-color: var(--accent);
  }

  .fonte-find-count {
    font-size: var(--font-size-xs);
    font-variant-numeric: tabular-nums;
    color: var(--muted);
    min-width: 30px;
    text-align: center;
  }

  .fonte-textarea.is-wrapped {
    white-space: pre-wrap;
    overflow-wrap: break-word;
  }

  .fonte-external-banner {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    padding: 8px 10px;
    background: var(--marked-bg);
    border-bottom: 1px solid var(--marked-line);
    color: var(--marked-ink);
    font-size: var(--font-size-sm);
  }

  .fonte-external-actions {
    display: flex;
    align-items: center;
    gap: 6px;
  }

  .fonte-banner-btn {
    min-height: 26px;
    padding: 2px 9px;
    font-size: var(--font-size-xs);
    font-weight: 600;
  }

  .fonte-banner-btn.primary {
    background: var(--accent);
    border-color: var(--accent);
    color: var(--ink-inverse);
  }

  /* ── Code editor with synced line-number gutter ──────────────────────── */
  .fonte-code-wrap {
    flex: 1 1 auto;
    min-height: 0;
    display: flex;
    overflow: hidden;
    background: var(--panel);
  }

  .fonte-gutter {
    width: 46px;
    flex-shrink: 0;
    overflow: hidden;
    background: var(--surface-sunken);
    border-right: 1px solid var(--line-soft);
    padding: 12px 0;
    font-family: var(--font-mono);
    font-size: var(--font-size-md);
    line-height: 1.55;
    color: var(--muted);
    text-align: right;
    user-select: none;
  }

  .fonte-gutter-line {
    padding: 0 8px 0 4px;
    border-left: 3px solid transparent;
  }

  .fonte-gutter-line.is-dimmed {
    opacity: 0.42;
  }

  .fonte-gutter-line.is-active-slide {
    border-left-color: transparent;
    color: var(--ink);
  }

  .fonte-blocks-backdrop {
    position: absolute;
    inset: 0;
    padding: 12px 0;
    overflow: hidden;
    pointer-events: none;
    user-select: none;
    box-sizing: border-box;
  }

  .fonte-backdrop-line {
    position: relative;
    height: 1.55em;
    margin: 0 8px;
    box-sizing: border-box;
  }

  .fonte-gutter-line.is-active-slide-start {
    font-weight: 700;
  }

  .fonte-gutter-line.is-error {
    background: var(--danger-soft);
    color: var(--danger);
    font-weight: 700;
  }

  .fonte-gutter-line.is-warn {
    background: var(--marked-bg);
    color: var(--marked-ink);
    font-weight: 600;
  }

  .fonte-gutter-line.is-highlighted {
    background: var(--selected);
    color: var(--accent);
    font-weight: 700;
  }

  .fonte-editor-surface {
    position: relative;
    flex: 1 1 auto;
    min-width: 0;
    height: 100%;
    overflow: hidden;
    background: var(--panel);
    font-family: var(--font-mono);
    font-size: var(--font-size-md);
    line-height: 1.55;
  }

  .fonte-slide-backdrop {
    position: absolute;
    inset: 0;
    pointer-events: none;
    overflow: hidden;
  }

  .fonte-slide-band {
    position: absolute;
    left: 0;
    right: 0;
    background: transparent;
    border-top: 1px solid color-mix(in srgb, var(--accent) 22%, transparent);
    border-bottom: 1px solid color-mix(in srgb, var(--accent) 16%, transparent);
    transition:
      top 140ms ease-out,
      height 140ms ease-out;
  }

  .fonte-slide-band-badge {
    position: absolute;
    top: 2px;
    right: 10px;
    padding: 1px 6px;
    border-radius: var(--radius-xs);
    background: color-mix(in srgb, var(--accent) 16%, var(--panel));
    border: 1px solid color-mix(in srgb, var(--accent) 32%, transparent);
    color: var(--accent);
    font-family: var(--font-ui);
    font-size: var(--font-size-2xs);
    font-weight: 700;
    letter-spacing: 0.02em;
    line-height: 1.4;
  }

  .fonte-highlight-layer {
    position: absolute;
    inset: 0;
    margin: 0;
    padding: 12px;
    border: 0;
    background: transparent;
    color: var(--ink);
    font-family: var(--font-mono);
    font-size: var(--font-size-md);
    line-height: 1.55;
    tab-size: 2;
    white-space: pre;
    overflow: hidden;
    pointer-events: none;
    user-select: none;
    box-sizing: border-box;
  }

  .fonte-highlight-layer.is-wrapped {
    white-space: pre-wrap;
    overflow-wrap: break-word;
  }

  .fonte-textarea {
    position: relative;
    width: 100%;
    height: 100%;
    border: 0;
    resize: none;
    outline: none;
    padding: 12px;
    margin: 0;
    background: transparent;
    color: transparent;
    -webkit-text-fill-color: transparent;
    caret-color: var(--ink);
    font-family: var(--font-mono);
    font-size: var(--font-size-md);
    line-height: 1.55;
    tab-size: 2;
    white-space: pre;
    overflow: auto;
    box-sizing: border-box;
  }

  .fonte-textarea::selection {
    background: color-mix(in srgb, var(--accent) 26%, transparent);
    -webkit-text-fill-color: var(--ink);
  }

  :global(::highlight(fonte-editada)) {
    background-color: color-mix(in srgb, var(--accent) 28%, transparent);
    color: var(--accent-strong);
    text-decoration: underline 2px color-mix(in srgb, var(--accent) 72%, transparent);
  }

  .fonte-textarea:focus-visible {
    outline: none;
  }

  /* ── Diagnostics bottom bar ──────────────────────────────────────────── */
  .fonte-diag-bar {
    flex-shrink: 0;
    border-top: 1px solid var(--line);
    background: var(--surface-sunken);
    display: flex;
    flex-direction: column;
    max-height: 150px;
  }

  .fonte-diag-bar.has-errors .fonte-diag-bar-head {
    color: var(--danger-strong);
    background: var(--danger-soft);
  }

  .fonte-diag-bar-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 5px 10px;
    font-size: var(--font-size-xs);
    font-weight: 600;
    color: var(--muted);
  }

  .fonte-diag-shortcut {
    font-family: var(--font-mono);
    opacity: 0.75;
  }

  .fonte-diag-list {
    overflow: auto;
    border-top: 1px solid var(--line-soft);
    display: flex;
    flex-direction: column;
  }

  .fonte-diag-row {
    display: flex;
    align-items: baseline;
    justify-content: flex-start;
    text-align: left;
    gap: 8px;
    width: 100%;
    min-height: 26px;
    padding: 4px 10px;
    border: 0;
    border-radius: 0;
    border-bottom: 1px solid var(--line-soft);
    background: var(--panel);
    font-size: var(--font-size-sm);
  }

  .fonte-diag-row:hover:not(:disabled) {
    background: var(--surface-hover);
  }

  .fonte-diag-badge {
    font-size: var(--font-size-2xs);
    font-weight: 700;
    text-transform: uppercase;
    padding: 1px 5px;
    border-radius: var(--radius-xs);
    flex-shrink: 0;
  }

  .fonte-diag-badge[data-nivel='erro'] {
    background: var(--danger-soft);
    color: var(--danger);
  }

  .fonte-diag-badge[data-nivel='aviso'] {
    background: var(--marked-bg);
    color: var(--marked-ink);
  }

  .fonte-diag-loc {
    font-family: var(--font-mono);
    font-size: var(--font-size-xs);
    color: var(--muted);
    white-space: nowrap;
    flex-shrink: 0;
  }

  .fonte-diag-msg {
    flex: 1;
    min-width: 0;
    text-align: left;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  /* ── Right pane: read-only live stage ────────────────────────────────── */
  .fonte-stage-pane {
    flex: 1 1 0;
    min-width: 0;
    min-height: 0;
    display: flex;
    flex-direction: column;
    overflow: hidden;
    background: var(--canvas);
  }

  .fonte-composition-host {
    flex: 1 1 0;
    min-width: 0;
    min-height: 0;
    height: 100%;
  }

  /* ── Convert confirmation dialog ─────────────────────────────────────── */
  .fonte-convert-dialog {
    width: min(440px, calc(100vw - 24px));
    padding: 0;
  }

  .fonte-dialog-head {
    padding: 14px 18px;
    border-bottom: 1px solid var(--line);
  }

  .fonte-dialog-head h2 {
    font-size: var(--font-size-lg);
    font-weight: 700;
  }

  .fonte-dialog-body {
    padding: 16px 18px;
    display: flex;
    flex-direction: column;
    gap: 10px;
    font-size: var(--font-size-md);
    color: var(--muted);
    line-height: 1.5;
  }

  .fonte-dialog-error {
    color: var(--danger);
    font-weight: 600;
  }

  .fonte-dialog-actions {
    display: flex;
    align-items: center;
    justify-content: flex-end;
    gap: 8px;
    padding: 12px 18px;
    border-top: 1px solid var(--line-soft);
    background: var(--surface-sunken);
  }

  .fonte-dialog-cancel {
    min-height: 32px;
    font-size: var(--font-size-md);
  }

  .fonte-dialog-confirm {
    min-height: 32px;
    font-size: var(--font-size-md);
    font-weight: 700;
    background: var(--accent);
    border-color: var(--accent);
    color: var(--ink-inverse);
  }

  .fonte-dialog-confirm:hover:not(:disabled) {
    background: var(--accent-hover);
  }

  /* ── Mobile: divisão horizontal (código em cima, slide embaixo) ──────── */
  .fonte-shell.is-resizing.is-mobile-split {
    cursor: row-resize;
  }

  @media (max-width: 960px) {
    .fonte-back-label {
      display: none;
    }
  }

  @media (max-width: 860px) {
    .fonte-header {
      padding: 0 10px;
      gap: 8px;
    }

    .fonte-header-left {
      gap: 6px;
    }

    .fonte-doc-title {
      font-size: var(--font-size-md);
    }

    .fonte-split {
      flex-direction: column;
    }

    .fonte-editor-pane {
      width: 100%;
      min-width: 0;
      min-height: 150px;
      border-right: 0;
      border-bottom: 1px solid var(--line);
    }

    .fonte-divider {
      width: 100%;
      height: 10px;
      cursor: row-resize;
      touch-action: none;
      background: var(--surface-sunken);
      border-bottom: 1px solid var(--line-soft);
    }

    .fonte-divider::before {
      content: '';
      position: absolute;
      left: 50%;
      top: 50%;
      transform: translate(-50%, -50%);
      width: 36px;
      height: 3px;
      border-radius: var(--radius-pill);
      background: var(--line-strong);
    }

    .fonte-divider::after {
      inset: 3px 0;
    }

    .fonte-stage-pane {
      width: 100%;
      min-height: 200px;
    }
  }

  @media (max-width: 640px) {
    .fonte-status-label,
    .fonte-present-label {
      display: none;
    }

    .fonte-status-pill {
      padding: 4px 8px;
      gap: 4px;
    }

    .fonte-present-btn {
      width: 32px;
      padding: 0;
    }
  }
</style>
