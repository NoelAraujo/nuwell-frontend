<script lang="ts">
  import { clampZoom } from '../../zoom/zoomLimits';
  import { onMount, untrack } from 'svelte';
  import { executarFerramenta, mensagemErro, type PlotCandidate, type ResultadoFerramenta } from './graficos/index';
  import LatexMath from '../../components/LatexMath.svelte';
  import JanelaFlutuante from '../../windows/JanelaFlutuante.svelte';
  import { janela } from '../../windows/janelas.svelte';
  import ProdutoMatricial from './produtoMatricial/ProdutoMatricial.svelte';
  import ZoomTexto from './ZoomTexto.svelte';
  import { preferenciasProduto } from './produtoMatricial/preferencias.svelte';
  import { matrizesDoProduto } from './produtoMatricial/modelo';
  import { matrizDoSistema } from './sistemaLinear/entrada';
  import { preferenciasSistema } from './sistemaLinear/preferencias.svelte';
  import SistemaLinear from './sistemaLinear/SistemaLinear.svelte';
  import Icon from '../../components/Icon.svelte';
  import NewtonRaphson from './newtonRaphson/NewtonRaphson.svelte';
  import Simplex from './simplex/Simplex.svelte';
  import Determinante from './determinante/Determinante.svelte';
  import Limite from './limite/Limite.svelte';
  import Somatorio from './somatorio/Somatorio.svelte';
  import { ID_JANELA_RESOLUCAO, OPCOES_JANELA_RESOLUCAO, rotuloDaFerramenta } from './resolucaoJanela';

  /**
   * A janela que RESOLVE uma ferramenta matemática reconhecida na equação. Um só
   * componente para os dois caminhos que a abrem: o estúdio da equação (aba LaTeX)
   * e o botão "Resolver" da barra do bloco. É uma `JanelaFlutuante`: arrasta pelo
   * cabeçalho, redimensiona e lembra posição e tamanho (docs/JANELAS.md).
   */
  let { candidato, latex, onfechar }: { candidato: PlotCandidate; latex: string; onfechar: () => void } = $props();

  const memoria = janela(ID_JANELA_RESOLUCAO, OPCOES_JANELA_RESOLUCAO);
  const TIPOS_TELA_RICA = new Set(['simplex', 'determinant', 'limit', 'summation']);

  let resultado = $state<ResultadoFerramenta | null>(null);
  let erro = $state('');
  let carregando = $state(false);
  let passo = $state(0);
  let zoomNewton = $state(1);
  let parametrosAbertos = $state(true);
  const parametrosId = $props.id();
  let jaAbriu = false;

  const ehNewton = $derived(candidato.type === 'root_finding');
  const preferenciasNewton = {
    get zoom() {
      return zoomNewton;
    },
    ajustarZoom(v: number) {
      zoomNewton = clampZoom(v);
    },
  };
  const ehProduto = $derived(candidato.type === 'matrix_product');
  const ehSistema = $derived(candidato.type === 'gaussian');
  const telaPropria = $derived(ehNewton || ehProduto || ehSistema);
  const ehTelaRica = $derived(TIPOS_TELA_RICA.has(candidato.type));
  const matrizesProduto = $derived(ehProduto ? matrizesDoProduto(candidato.params) : null);
  const matrizSistema = $derived(ehSistema ? matrizDoSistema(candidato.params) : null);
  const preferencias = $derived(ehNewton ? preferenciasNewton : ehSistema ? preferenciasSistema : preferenciasProduto);
  const corpoCheio = $derived(
    ehNewton ||
      (ehProduto && !!matrizesProduto) ||
      (ehSistema && !!matrizSistema) ||
      (ehTelaRica && !carregando && !erro && !!resultado),
  );

  async function calcular() {
    if (telaPropria) return;
    const ativo = candidato;
    carregando = true;
    erro = '';
    try {
      const valor = await executarFerramenta(ativo);
      if (ativo === candidato) {
        resultado = valor;
        passo = 0;
      }
    } catch (falha) {
      erro = mensagemErro(falha);
    } finally {
      carregando = false;
    }
  }

  onMount(() => {
    memoria.abrir();
    void calcular();
  });

  // Fechar por qualquer caminho (X, Esc, memória) avisa quem hospeda a janela.
  $effect(() => {
    if (memoria.aberta) jaAbriu = true;
    else if (jaAbriu) untrack(onfechar);
  });
</script>

<JanelaFlutuante
  {memoria}
  titulo={rotuloDaFerramenta(candidato)}
  className="eq-math-dialog"
  redimensionarPorBordas
  rotuloFechar="Fechar ferramenta matemática"
>
  {#snippet acoes()}
    {#if ehNewton}
      {@const rotulo = parametrosAbertos ? 'Recolher parâmetros' : 'Mostrar parâmetros'}
      <button
        class="icon-control parametros"
        type="button"
        aria-controls={parametrosId}
        aria-expanded={parametrosAbertos}
        aria-label={rotulo}
        title={rotulo}
        onclick={() => (parametrosAbertos = !parametrosAbertos)}
      >
        <Icon name="sliders" />
      </button>
    {/if}
    {#if telaPropria}<ZoomTexto prefs={preferencias} />{/if}
  {/snippet}
  <div
    class="eq-math-body"
    class:eq-math-body--cheio={corpoCheio}
    onkeydown={(event) => event.stopPropagation()}
    role="presentation"
  >
    {#if ehNewton}
      {#key candidato}
        <NewtonRaphson
          inicial={String(candidato.params.mathJsExpr ?? candidato.params.equation ?? '')}
          zoom={zoomNewton}
          {parametrosAbertos}
          {parametrosId}
        />
      {/key}
    {:else if ehProduto}
      {#if matrizesProduto}
        <ProdutoMatricial esquerda={matrizesProduto.esquerda} direita={matrizesProduto.direita} />
      {:else}
        <p role="alert">Este produto tem valores que não são números; o passo a passo precisa de matrizes numéricas.</p>
      {/if}
    {:else if ehSistema}
      {#if matrizSistema}
        <SistemaLinear aumentada={matrizSistema} />
      {:else}
        <p role="alert">Não consegui ler os coeficientes deste sistema; o passo a passo precisa de números.</p>
      {/if}
    {:else if carregando}
      <p role="status">Calculando…</p>
    {:else if erro}
      <p role="alert">{erro}</p>
    {:else if resultado && candidato.type === 'simplex'}
      <Simplex passos={resultado.passos} resultado={(resultado.resultado ?? {}) as Record<string, unknown>} />
    {:else if resultado && candidato.type === 'determinant'}
      <Determinante
        {latex}
        passos={resultado.passos}
        resultado={(resultado.resultado ?? {}) as Record<string, unknown>}
      />
    {:else if resultado && candidato.type === 'limit'}
      <Limite {latex} passos={resultado.passos} resultado={(resultado.resultado ?? {}) as Record<string, unknown>} />
    {:else if resultado && candidato.type === 'summation'}
      <Somatorio {latex} passos={resultado.passos} resultado={(resultado.resultado ?? {}) as Record<string, unknown>} />
    {:else}
      <LatexMath {latex} />
      {#if resultado}
        {@const atual = resultado.passos[passo]}
        <h3>{resultado.titulo}</h3>
        <div class="eq-math-step" aria-live="polite">
          {#if atual?.texto}<p>{atual.texto}</p>{/if}{#if atual?.latex}<LatexMath latex={atual.latex} />{/if}
        </div>
        <footer>
          <button type="button" disabled={passo === 0} onclick={() => passo--}>Anterior</button><span>
            Etapa {passo + 1} de {resultado.passos.length}
          </span><button type="button" disabled={passo >= resultado.passos.length - 1} onclick={() => passo++}>
            Próxima
          </button>
        </footer>
      {/if}
    {/if}
  </div>
</JanelaFlutuante>

<style>
  .parametros[aria-expanded='true'] {
    color: var(--accent);
    background: var(--accent-soft);
  }

  /* O conteúdo preenche a janela e rola dentro dela (a casca corta o excesso). */
  .eq-math-body {
    box-sizing: border-box;
    display: grid;
    align-content: start;
    gap: 22px;
    height: 100%;
    padding: 22px;
    overflow: auto;
  }
  /* Telas próprias e ricas: ocupam a janela inteira e gerenciam seu próprio rolamento. */
  .eq-math-body--cheio {
    display: flex;
    flex-direction: column;
    gap: 0;
    padding: 0;
    overflow: hidden;
  }
  h3 {
    font-size: 16px;
  }
  .eq-math-step {
    min-height: 120px;
    overflow: auto;
  }
  footer {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 16px;
  }
</style>
