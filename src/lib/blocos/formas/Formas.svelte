<script module lang="ts">
  import { estado } from './modelo';

  function rotulo(d: DadosFormas, passo: number): string {
    return d.formas
      .filter((f) => f.nasce <= passo)
      .map((f) => estado(f, passo))
      .filter((s) => !s.oculto && s.rotulo)
      .map((s) => s.rotulo)
      .join(', ');
  }
</script>

<script lang="ts">
  import { untrack } from 'svelte';
  import { cena, fotos, suavizar, transicao, type Quadro } from './desenho';
  import type { DadosFormas } from './modelo';

  let { dados, etapa = 0, animar = false }: { dados: DadosFormas; etapa?: number; animar?: boolean } = $props();

  const uid = $props.id();
  const passo = $derived(Math.max(0, Math.min(dados.passos - 1, etapa)));
  let quadro = $state.raw<Quadro>(untrack(() => fotos(dados, passo)));
  let pedido = 0;

  $effect(() => {
    const destino = fotos(dados, passo);
    const origem = untrack(() => quadro);
    const reduzido = matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (!animar || reduzido) {
      quadro = destino;
      return;
    }
    const duracao = dados.duracao;
    const inicio = performance.now();
    const tique = (agora: number) => {
      const u = Math.min(1, Math.max(0, (agora - inicio) / duracao));
      quadro = u < 1 ? transicao(origem, destino, suavizar(u)) : destino;
      if (u < 1) pedido = requestAnimationFrame(tique);
    };
    pedido = requestAnimationFrame(tique);
    return () => cancelAnimationFrame(pedido);
  });
</script>

<svg class="formas" data-fundo={dados.fundo} viewBox="0 0 960 540" role="img" aria-label={rotulo(dados, passo)}>
  <!-- eslint-disable-next-line svelte/no-at-html-tags -- SVG montado por desenho.ts a partir de dados validados e texto escapado -->
  {@html cena(dados, quadro, { uid })}
</svg>

<style>
  .formas {
    --formas-tinta: var(--deck-ink, currentColor);
    --formas-papel: var(--deck-bg, #fff);
    display: block;
    /* O CSS global fixa todo svg em 16px no eixo do flex: na posição livre a cena ficava minúscula. */
    flex: 1 1 auto;
    width: 100%;
    height: 100%;
    min-height: 0;
    aspect-ratio: 16 / 9;
    overflow: hidden;
  }
  .formas[data-fundo='claro'] {
    --formas-tinta: #16181d;
    --formas-papel: #fff;
  }
  .formas[data-fundo='escuro'] {
    --formas-tinta: #fff;
    --formas-papel: #14161c;
  }
</style>
