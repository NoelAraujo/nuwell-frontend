<script lang="ts">
  import { svgGrafico2D, svgGrafico3D, VISAO_INICIAL } from './graficoSvg';
  import type { PassoGrafico, ResultadoGrafico } from './grafico';
  import type { ModoNumero } from './formatacao';
  import { preferenciasSistema as prefs } from './preferencias.svelte';

  let {
    res,
    passo,
    indicePasso,
    formato,
    rotulos,
  }: {
    res: ResultadoGrafico;
    passo: PassoGrafico;
    indicePasso: number;
    formato: ModoNumero;
    rotulos: boolean;
  } = $props();

  let largura = $state(0);
  let arrasto: { x: number; y: number; az: number; el: number } | null = null;
  let girando = $state(false);

  /**
   * Mede a largura disponível. A atualização espera o próximo quadro: o gráfico muda a altura do
   * próprio contêiner, e fazer isso DENTRO do callback do ResizeObserver gera o aviso do navegador
   * "ResizeObserver loop completed with undelivered notifications".
   */
  function observarLargura(el: HTMLElement) {
    let quadro = 0;
    const observador = new ResizeObserver(() => {
      cancelAnimationFrame(quadro);
      quadro = requestAnimationFrame(() => {
        largura = el.clientWidth;
      });
    });
    largura = el.clientWidth;
    observador.observe(el);
    return {
      destroy() {
        cancelAnimationFrame(quadro);
        observador.disconnect();
      },
    };
  }

  // O gráfico acompanha a largura disponível (o texto fica legível em qualquer janela).
  const lado = $derived(Math.max(260, Math.min(560, Math.floor(largura) || 480)));
  const svg = $derived(
    res.incognitas === 2
      ? svgGrafico2D(res, passo, lado, { formato, rotulos, visao: prefs.visao })
      : svgGrafico3D(res, passo, indicePasso, lado, { formato, rotulos, visao: prefs.visao }),
  );
  const em3D = $derived(res.incognitas === 3);

  function pressionar(evento: PointerEvent) {
    if (!em3D) return;
    arrasto = { x: evento.clientX, y: evento.clientY, az: prefs.visao.az, el: prefs.visao.el };
    (evento.currentTarget as HTMLElement).setPointerCapture(evento.pointerId);
    girando = true;
  }
  function mover(evento: PointerEvent) {
    if (!arrasto) return;
    prefs.visao = {
      az: arrasto.az + (evento.clientX - arrasto.x) * 0.5,
      el: Math.max(-85, Math.min(85, arrasto.el + (evento.clientY - arrasto.y) * 0.5)),
    };
  }
  function soltar() {
    arrasto = null;
    girando = false;
  }
</script>

<div class="sl-grafico-wrap">
  <!-- svelte-ignore a11y_no_static_element_interactions -->
  <div
    class="sl-grafico"
    class:sl-grafico--girando={girando}
    data-dim={res.incognitas}
    data-grafico
    use:observarLargura
    onpointerdown={pressionar}
    onpointermove={mover}
    onpointerup={soltar}
    onpointercancel={soltar}
  >
    <!-- eslint-disable-next-line svelte/no-at-html-tags -- SVG gerado por graficoSvg.ts só com números e rótulos fixos (sem texto do usuário) -->
    {@html svg}
  </div>
  {#if em3D}
    <button
      type="button"
      class="sl-vista"
      onclick={() => (prefs.visao = { ...VISAO_INICIAL })}
      title="Voltar à vista inicial"
    >
      ↺ Vista
    </button>
  {/if}
</div>
