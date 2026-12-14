<script lang="ts">
  import { onMount, untrack } from 'svelte';
  import Icon from '../../components/Icon.svelte';
  import { ZOOM_DEFAULT, ZOOM_MAX, ZOOM_MIN } from '../../zoom/zoomLimits';
  import JanelaFlutuante from '../../windows/JanelaFlutuante.svelte';
  import { janela } from '../../windows/janelas.svelte';
  import CamposDoEsquema from './CamposDoEsquema.svelte';
  import EquacaoOpcoesAvancadas from './EquacaoOpcoesAvancadas.svelte';
  import ZoomTexto from './ZoomTexto.svelte';
  import { configuracoesCandidato, mensagemErro, renderizarCandidato } from './graficos/index';
  import type { ConfigSchema, VisualizacaoHandle } from './graficos/tipos';
  import type { FiguraDoTexto } from './figuraDeTexto';
  import { ID_JANELA_FIGURA, OPCOES_JANELA_FIGURA } from './resolucaoJanela';
  import { usarVisualizacaoCanvas } from './visualizacaoCanvas.svelte';
  import 'katex/dist/katex.min.css';
  import '../../../../vendor/equation-engine/origem/src/lib/math/ode-field/canvas-tokens.css';
  import './equacao.css';
  import '../estilos/controles.css';

  /**
   * A figura de uma fórmula achada no texto, na janela universal (`JanelaFlutuante`): arrasta pelo cabeçalho,
   * redimensiona pelas bordas e lembra posição e tamanho. A figura preenche a janela e é redesenhada ao redimensioná-la.
   */
  let { figura, onfechar }: { figura: FiguraDoTexto; onfechar: () => void } = $props();

  const memoria = janela<{ painel: boolean; zoom: number }>(ID_JANELA_FIGURA, OPCOES_JANELA_FIGURA);
  let host = $state<HTMLDivElement>();
  let jaAbriu = false;

  let esquema = $state<ConfigSchema | null>(null);
  /** O que a pessoa mudou na engrenagem; o resto vem dos padrões do esquema. */
  let opcoes = $state<Record<string, unknown>>({});
  let erroExportar = $state('');
  const painel = $derived(memoria.visao.painel === true);
  const zoom = $derived(Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, Number(memoria.visao.zoom ?? ZOOM_DEFAULT))));
  const zoomDaFigura = {
    get zoom() {
      return zoom;
    },
    ajustarZoom: (valor: number) => memoria.definirVisao({ zoom: valor }),
  };

  const padroes = $derived(esquema?.defaults ?? {});
  const campos = $derived(
    (esquema?.fields ?? []).filter(
      (campo) => !campo.modes || campo.modes.includes(String(opcoes.viewMode ?? padroes.viewMode ?? 'phase')),
    ),
  );
  const valorDe = (chave: string) => opcoes[chave] ?? padroes[chave] ?? '';
  const mudar = (chave: string, valor: unknown) => {
    opcoes = { ...opcoes, [chave]: valor };
  };

  async function desenhar(canvas: HTMLElement, sinal: AbortSignal): Promise<VisualizacaoHandle> {
    const lido = esquema ?? (await configuracoesCandidato({ plotCandidate: figura.plotCandidate }));
    if (sinal.aborted) throw new DOMException('Renderização cancelada.', 'AbortError');
    esquema = lido;
    return renderizarCandidato(canvas, {
      candidate: figura.plotCandidate,
      settings: { ...lido.defaults, title: '', ...opcoes },
      signal: sinal,
    });
  }

  const visualizacao = usarVisualizacaoCanvas({
    host: () => host,
    // Cada mudança da engrenagem redesenha a figura (o motor recebe as opções inteiras).
    assinatura: () => `${figura.id}:${JSON.stringify(opcoes)}`,
    chaveCamera: () => JSON.stringify([figura.id, opcoes.cameraView ?? 'isometric']),
    desenhar,
    // Tamanho nativo: o gráfico é desenhado (e exportado) no tamanho real da área da janela, não numa tela de 640×400 ampliada.
    ajuste: () => ({ ajuste: 'nativo' }),
    layout: () => ({ title: '', fontScale: zoom }),
    ajustarAoCriar: true,
  });

  // Ao redesenhar, o handle some por um instante. Se as opções avançadas sumissem junto, a lista encolheria e a rolagem do
  // painel voltaria ao topo: guarda o último que existiu e mantém o bloco montado.
  let ultimoHandle = $state.raw<VisualizacaoHandle | null>(null);
  $effect(() => {
    if (visualizacao.handle?.capabilities) ultimoHandle = visualizacao.handle;
  });

  async function baixar(formato: 'svg' | 'png') {
    const atual = visualizacao.handle;
    if (!atual) return;
    erroExportar = '';
    try {
      const ancora = document.createElement('a');
      ancora.href = await (formato === 'png' ? atual.exportPng(opcoes) : atual.exportSvg(opcoes));
      ancora.download = `grafico.${formato}`;
      ancora.click();
    } catch (falha) {
      erroExportar = mensagemErro(falha);
    }
  }

  onMount(() => memoria.abrir());

  // Fechar por qualquer caminho (X, Esc, memória) avisa quem hospeda a janela.
  $effect(() => {
    if (memoria.aberta) jaAbriu = true;
    else if (jaAbriu) untrack(onfechar);
  });
</script>

<JanelaFlutuante
  {memoria}
  titulo={figura.rotulo}
  className="eq-figura-dialog"
  redimensionarPorBordas
  rotuloFechar="Fechar figura da equação"
>
  {#snippet acoes()}
    <ZoomTexto prefs={zoomDaFigura} />
    <button
      type="button"
      class="icon-control"
      aria-label="Configurações da figura"
      aria-pressed={painel}
      aria-expanded={painel}
      title="Configurações da figura"
      onclick={() => memoria.definirVisao({ painel: !painel })}
    >
      <Icon name="settings" />
    </button>
  {/snippet}
  <div class="eq-figura-corpo" onkeydown={(evento) => evento.stopPropagation()} role="presentation">
    <div class="eq-figura-area">
      <div
        class="eq-plot eq-figura-tela"
        aria-label={`Figura: ${figura.rotulo}`}
        aria-busy={visualizacao.carregando}
        bind:this={host}
      ></div>
      {#if visualizacao.erro}<p class="equation-visualization-error" role="alert">{visualizacao.erro}</p>{/if}
    </div>
    {#if painel}
      <aside class="eq-figura-painel studio-controls" aria-label="Configurações da figura">
        <div class="studio-control-stack eq-config">
          <CamposDoEsquema {campos} valor={valorDe} padrao={(chave) => padroes[chave]} onchange={mudar} />
          {#if ultimoHandle?.capabilities}
            <EquacaoOpcoesAvancadas
              config={{ ...padroes, ...opcoes }}
              capabilities={ultimoHandle.capabilities}
              series={ultimoHandle.series ?? []}
              ready={!visualizacao.carregando}
              onchange={mudar}
              onreset={() => void visualizacao.handle?.resetView?.()}
            />
          {/if}
          <div class="studio-control-actions">
            <button type="button" disabled={!visualizacao.handle} onclick={() => baixar('png')}>Baixar PNG</button>
            <button type="button" disabled={!visualizacao.handle} onclick={() => baixar('svg')}>Baixar SVG</button>
          </div>
          {#if erroExportar}<p class="studio-control-note" role="alert">{erroExportar}</p>{/if}
        </div>
      </aside>
    {/if}
  </div>
</JanelaFlutuante>

<style>
  .eq-figura-corpo {
    box-sizing: border-box;
    display: flex;
    height: 100%;
    min-height: 0;
  }
  .eq-figura-area {
    box-sizing: border-box;
    display: flex;
    flex: 1;
    flex-direction: column;
    min-width: 0;
    padding: 12px;
  }
  .eq-figura-tela {
    flex: 1;
    min-height: 0;
    min-width: 0;
    overflow: hidden;
  }
  .eq-figura-painel {
    flex: 0 0 min(300px, 45%);
    min-width: 0;
    overflow-y: auto;
    padding: 12px;
    border-inline-start: 1px solid var(--line);
  }
</style>
