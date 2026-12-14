<script lang="ts">
  import { onDestroy, untrack } from 'svelte';
  import LatexMath from '../../components/LatexMath.svelte';
  import MathEquationEditor from '../../components/MathEquationEditor.svelte';
  import { assinaturaConfigGrafico, opcoesDaEquacao, tituloDoGrafico } from './graficos/receita';
  import { coresAtivas3D, estiloVisual3D } from './graficos/estilo3d';
  import { ajustarCanvasVisualizacao } from './visualizacao';
  import { acoesGrafico, uiEquacao, type AcoesGrafico, type FerramentaEquacao } from './ui.svelte';
  import { equationLatex } from '../../math/equationLatex';
  import { equationFormatting } from '../../math/equationFormatting';
  import { numerarEquacoes } from '../../math/equationNumbering';
  import { etapasEquacao } from './etapas';
  import { sessaoEstudio } from '../sessao.svelte';
  import type { BlockData } from '../../types';
  import {
    analisarExpressao,
    configuracoesCandidato,
    mensagemErro,
    renderizarCandidato,
    selecionarCandidato,
    validarLimites,
  } from './graficos/index';
  import type { VisualizacaoHandle } from './graficos/tipos';
  import { ehCandidatoHeatmap } from './heatmap/tipos';
  import { editor } from '../../state/editor.svelte';
  import { autossave } from '../../projetos/autossave.svelte';
  import { pastaLocal } from '../../projetos/pastaLocal.svelte';
  import { salvarImagemProjeto } from '../../projetos/api';
  import { slugDoTitulo } from '../../deck/projetos';
  import { estadoEstudio } from '../../state/editorStudio.svelte';
  // O motor renderiza títulos em KaTeX e tokens do canvas de campos — ambos só
  // descem junto deste componente, que já é carregado sob demanda.
  import 'katex/dist/katex.min.css';
  import '../../../../vendor/equation-engine/origem/src/lib/math/ode-field/canvas-tokens.css';
  import './equacao.css';

  type Equacao = BlockData['equacao'];
  let { modo = 'latex', compacto = false }: { modo?: FerramentaEquacao; compacto?: boolean } = $props();
  const dados = $derived(sessaoEstudio.rascunho?.type === 'equacao' ? (sessaoEstudio.rascunho.data as Equacao) : null);
  const aparencia = $derived(sessaoEstudio.rascunho?.type === 'equacao' ? sessaoEstudio.rascunho.aparencia : undefined);
  const formato = $derived(equationFormatting(dados, aparencia));
  const latex = $derived(dados ? equationLatex(dados) : '');
  const etapaPreview = $derived(etapasEquacao(latex, Number(dados?.linhasVisiveis ?? 1)));
  const assinaturaGrafico = $derived(assinaturaConfigGrafico(dados?.grafico));
  const graficoAtivo = $derived(dados?.grafico?.ativo === true);
  const ehCena3D = $derived(uiEquacao.capabilities.scene === true);
  const estilo3d = $derived(ehCena3D ? estiloVisual3D(dados?.grafico?.opcoes) : 'default');
  const cores3d = $derived(ehCena3D ? coresAtivas3D(dados?.grafico?.opcoes) : null);
  const numeracao = $derived(numerarEquacoes(editor.slides, sessaoEstudio.rascunho));
  const numeroEquacao = $derived(
    dados?.numerada === true && !graficoAtivo ? numeracao.get(sessaoEstudio.endereco?.blockId ?? '') : undefined,
  );
  let conteinerGrafico = $state<HTMLDivElement>();
  let handleGrafico = $state.raw<VisualizacaoHandle | null>(null);
  let trabalho: AbortController | null = null;
  let cameraGuardada: Record<string, unknown> | null = null;
  let chaveCamera = '';
  let inserindo = $state(false);

  function encerrar() {
    trabalho?.abort();
    trabalho = null;
    cameraGuardada = handleGrafico?.getCamera?.() ?? cameraGuardada;
    handleGrafico?.dispose();
    handleGrafico = null;
  }

  async function gerarGrafico() {
    encerrar();
    const container = conteinerGrafico;
    const equacao = dados;
    if (!container || !equacao?.grafico?.ativo || modo !== 'plot') return;
    container.replaceChildren();
    const abort = new AbortController();
    trabalho = abort;
    const expressao = latex;
    const config = equacao.grafico;
    const novaChave = JSON.stringify([expressao, config.familia ?? 'auto', config.opcoes?.cameraView ?? 'isometric']);
    if (novaChave !== chaveCamera) {
      cameraGuardada = null;
      chaveCamera = novaChave;
    }
    uiEquacao.iniciar();
    // Cada execução tem seu próprio nó: uma resposta antiga nunca limpa a prévia nova.
    const alvo = document.createElement('div');
    alvo.className = 'equation-visualization-canvas';
    container.append(alvo);
    ajustarTamanho();
    try {
      if (!expressao.trim()) throw new Error('Digite uma expressão LaTeX para gerar o gráfico.');
      const analise = await analisarExpressao(expressao);
      if (abort.signal.aborted) return;
      const analiseDoGrafico = {
        ...analise,
        candidates: analise.candidates.filter((candidate) => !ehCandidatoHeatmap(candidate)),
      };
      const { candidato, renderizaveis } = selecionarCandidato(analiseDoGrafico, String(config.familia ?? 'auto'));
      uiEquacao.candidatos = renderizaveis;
      if (!candidato) {
        uiEquacao.schema = null;
        uiEquacao.interativo = false;
        throw new Error(
          !renderizaveis.length
            ? (analise.errors[0]?.message ??
                analise.rejection?.reason ??
                'Nenhuma família de gráfico compatível foi detectada.')
            : 'A representação escolhida não é compatível com esta expressão. Selecione “Detectar da expressão”.',
        );
      }
      uiEquacao.ativo = candidato.id;
      const schema = await configuracoesCandidato(candidato);
      if (abort.signal.aborted) return;
      uiEquacao.schema = schema;
      uiEquacao.defaults = schema.defaults ?? {};
      const settings = opcoesDaEquacao(equacao, schema);
      validarLimites(settings);
      const handle = await renderizarCandidato(alvo, {
        candidate: candidato.plotCandidate,
        settings,
        signal: abort.signal,
      });
      if (abort.signal.aborted) {
        handle.dispose();
        return;
      }
      if (cameraGuardada && handle.getCamera) await handle.updateLayout({ 'scene.camera': cameraGuardada });
      if (abort.signal.aborted) {
        handle.dispose();
        return;
      }
      handleGrafico = handle;
      uiEquacao.concluir(handle);
      ajustarTamanho();
    } catch (error) {
      if (abort.signal.aborted) return;
      alvo.remove();
      uiEquacao.falhar(mensagemErro(error));
    }
  }

  $effect(() => {
    const container = conteinerGrafico;
    const alvo = modo;
    void compacto;
    void latex;
    void assinaturaGrafico;
    void sessaoEstudio.endereco?.blockId;
    if (graficoAtivo && alvo === 'plot' && container)
      untrack(() => {
        void gerarGrafico();
      });
    else untrack(encerrar);
    return encerrar;
  });

  $effect(() => {
    const handle = handleGrafico;
    const titulo = tituloDoGrafico(dados?.grafico);
    if (!handle) return;
    void handle
      .updateLayout({ title: titulo })
      .then(ajustarTamanho)
      .catch((error) => {
        if (handle === handleGrafico) uiEquacao.erro = mensagemErro(error);
      });
  });

  function ajustarTamanho() {
    const container = conteinerGrafico;
    const canvas = container?.firstElementChild as HTMLElement | null;
    if (container && canvas && ajustarCanvasVisualizacao(container, canvas, dados?.grafico)) handleGrafico?.resize();
  }

  $effect(() => {
    const container = conteinerGrafico;
    if (!container) return;
    void dados?.grafico?.ajuste;
    void dados?.grafico?.zoom;
    ajustarTamanho();
    const observer = new ResizeObserver(ajustarTamanho);
    observer.observe(container);
    return () => observer.disconnect();
  });

  async function exportarGrafico(formato: 'svg' | 'png') {
    try {
      if (!handleGrafico || uiEquacao.carregando) throw new Error('Gere um gráfico antes de baixá-lo.');
      const handle = handleGrafico;
      const url = await (formato === 'png'
        ? handle.exportPng(dados?.grafico?.opcoes)
        : handle.exportSvg(dados?.grafico?.opcoes));
      if (handle !== handleGrafico) return;
      const ancora = document.createElement('a');
      ancora.href = url;
      ancora.download = `grafico.${formato}`;
      ancora.click();
    } catch (error) {
      uiEquacao.erro = mensagemErro(error);
    }
  }

  async function inserirGrafico() {
    if (inserindo) return;
    inserindo = true;
    const handle = handleGrafico;
    const endereco = sessaoEstudio.endereco;
    const origem = sessaoEstudio.rascunho;
    const abort = trabalho;
    try {
      if (!handle || uiEquacao.carregando || !endereco || !origem)
        throw new Error('Gere um gráfico antes de inseri-lo no slide.');
      const png = await handle.exportPng(dados?.grafico?.opcoes);
      if (abort?.signal.aborted) return;
      const blob = await (await fetch(png)).blob();
      const nomeProjeto = autossave.nome || slugDoTitulo(editor.title);
      const id = `grafico-${crypto.randomUUID()}`;
      const arquivo = `${id}.png`;
      const imagem = await salvarImagemProjeto(nomeProjeto, arquivo, blob);
      await pastaLocal.espelharImagem(nomeProjeto, arquivo, blob);
      if (abort?.signal.aborted || sessaoEstudio.endereco !== endereco) return;
      sessaoEstudio.adicionarBloco({
        id,
        type: 'figura',
        data: {
          tipo: 'imagem',
          imagem,
          alt: `Gráfico de ${latex}`,
          legenda: String(dados?.grafico?.titulo ?? ''),
        },
      });
      estadoEstudio.mensagem = 'Gráfico preparado. Clique em Aplicar para inseri-lo no slide.';
    } catch (error) {
      if (abort?.signal.aborted) return;
      uiEquacao.erro = mensagemErro(error);
    } finally {
      inserindo = false;
    }
  }

  // O painel de controles dispara ações tipadas; a prévia atende enquanto estiver montada.
  $effect(() => {
    const acoes: AcoesGrafico = {
      gerar: () => {
        void gerarGrafico();
      },
      exportar: (formato) => {
        void exportarGrafico(formato);
      },
      inserir: () => {
        void inserirGrafico();
      },
      pausar: (pausado) => handleGrafico?.pause?.(pausado),
      limpar: () => handleGrafico?.clear?.(),
      guardarCamera: () => {
        const camera = handleGrafico?.getCamera?.() ?? cameraGuardada;
        const config = dados?.grafico;
        if (camera && config?.ativo)
          sessaoEstudio.atualizarDados({ grafico: { ...config, opcoes: { ...config.opcoes, camera3d: camera } } });
      },
      restaurarVista: () => {
        void handleGrafico?.resetView?.().catch((error) => {
          uiEquacao.erro = mensagemErro(error);
        });
      },
    };
    acoesGrafico.atual = acoes;
    return () => {
      if (acoesGrafico.atual === acoes) acoesGrafico.atual = null;
    };
  });

  onDestroy(() => {
    encerrar();
    uiEquacao.reiniciar();
  });
</script>

{#if dados}
  <div
    class="eq-preview"
    class:is-embedded={compacto}
    style:--equation-size={`${formato.tamanho}px`}
    style:--equation-color={formato.cor ?? 'var(--ink)'}
    style:--equation-align={formato.alinhamento}
    style:justify-content={formato.posicaoVertical}
  >
    {#if modo === 'latex' || modo === 'annotate'}
      <div
        class="eq-live"
        style:font-size={`${formato.tamanho}px`}
        style:color={formato.cor}
        style:text-align={formato.alinhamento}
      >
        <MathEquationEditor
          value={latex}
          mode={dados.modoEscrita ?? 'math'}
          alignment={formato.alinhamento === 'justify' ? 'left' : formato.alinhamento}
          color={formato.cor}
          size={formato.tamanho}
          label="Editar equação"
          oninput={(value) => sessaoEstudio.atualizarDados({ latex: value })}
          oncommit={(value) => sessaoEstudio.atualizarDados({ latex: value })}
        />
        {#if dados.legenda}
          <p class="eq-caption">{dados.legenda}</p>
        {/if}
      </div>
    {:else if modo === 'plot' && !graficoAtivo}
      <div class="eq-live">
        <div class="eq-expression-surface"><LatexMath {latex} /></div>
        {#if dados.legenda}<p class="eq-caption">{dados.legenda}</p>{/if}
        {#if !compacto}<p class="eq-help">Ative o gráfico para visualizar a figura da expressão.</p>{/if}
      </div>
    {:else if modo === 'plot'}
      <div class="eq-plot-wrap">
        {#if !compacto}<div class="eq-plot-head">
            <strong>Gráfico da expressão</strong>
            <span>{latex || '—'}</span>
          </div>{/if}
        {#if uiEquacao.carregando}
          <p class="eq-help" role="status">Gerando gráfico da expressão…</p>
        {:else if uiEquacao.erro}
          <p class="eq-validation is-invalid" role="status">{uiEquacao.erro}</p>
        {/if}
        {#if inserindo}<p class="eq-help" role="status">Preparando imagem do gráfico…</p>{/if}
        <div
          class="eq-plot"
          data-plot-style={estilo3d}
          style:--eq-plot-bg={cores3d?.background}
          style:--eq-plot-mesh={cores3d?.mesh}
          style:--eq-plot-accent={cores3d?.accent}
          aria-label={String(dados.grafico?.opcoes?.description || 'Gráfico da equação')}
          aria-busy={uiEquacao.carregando}
          bind:this={conteinerGrafico}
        ></div>
      </div>
    {:else if modo === 'steps'}
      <div class="eq-live eq-step-view">
        <div class="eq-expression-surface"><LatexMath latex={etapaPreview.latexVisivel} /></div>
        {#if dados.legenda}<p class="eq-caption">{dados.legenda}</p>{/if}
        <output class="eq-step-progress" aria-live="polite">
          Linhas visíveis: {etapaPreview.linhasVisiveis} de {etapaPreview.linhas.length}
        </output>
        {#if !etapaPreview.temAligned || etapaPreview.linhas.length < 2}
          <p class="eq-help">
            Use a ferramenta LaTeX para separar a expressão em linhas dentro de <code>aligned</code>.
          </p>
        {/if}
      </div>
    {/if}
    {#if numeroEquacao}<span class="eq-num" style:color={formato.cor}>({numeroEquacao})</span>{/if}
  </div>
{/if}
