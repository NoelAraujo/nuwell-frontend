<script lang="ts">
  import { onMount } from 'svelte';
  import 'katex/dist/katex.min.css';
  import './deducao.css';
  import { htmlDaLinha, htmlDoTexto } from './katex.ts';
  import { PalcoDeducao } from './palco.ts';
  import { quadrosDeducao } from './quadros.ts';
  import { semAlvo } from './pecas.ts';
  import type { DadosDeducao } from './tipos.ts';

  let {
    dados,
    quadro,
    escala = 1,
    cor,
    velocidade = 1,
    atributos = () => ({}),
  }: {
    dados: DadosDeducao;
    /** Quadro da apresentação; ausente mostra a dedução inteira, como no editor e no PDF. */
    quadro?: number;
    escala?: number;
    cor?: string;
    velocidade?: number;
    /** Atributos de fragmento do quadro em que cada linha aparece (HTML exportado). */
    atributos?: (quadro: number) => Record<string, string | number | boolean | undefined>;
  } = $props();

  let raiz = $state<HTMLElement>();
  let area = $state<HTMLElement>();
  let lista = $state<HTMLElement>();
  let largura = $state(0);
  let altura = $state(0);
  let naExportacao = $state(false);
  let fontes = $state(false);
  let ajuste = $state({ s: 1, x: 0, y: 0 });
  const vivo = $derived(quadro !== undefined && !naExportacao);
  const quadros = $derived(quadrosDeducao(dados));
  // O conteúdo decide quando refazer o palco; um objeto novo com os mesmos dados não.
  const chave = $derived(JSON.stringify([dados, escala, cor]));

  onMount(() => {
    naExportacao = Boolean(raiz?.closest('.html-export-offscreen'));
    // As medidas só valem com as fontes do KaTeX carregadas.
    void Promise.allSettled(
      ['KaTeX_Main', 'italic|KaTeX_Math', 'KaTeX_Size1', 'KaTeX_Size2', 'KaTeX_SansSerif'].map((f) => {
        const [estilo, familia] = f.includes('|') ? f.split('|') : ['', f];
        return document.fonts.load(`${estilo} 20px ${familia}`);
      }),
    ).then(() => (fontes = true));
  });

  /** Na lista, ao lado de cada linha: o que levou até ela ou, em linhas independentes, a explicação dela. */
  const notaDaLinha = (i: number) => dados.passos[dados.independentes ? i : i - 1]?.nota ?? '';

  let palco: PalcoDeducao | null = null;
  let feito = '';
  $effect(() => {
    if (!vivo || !area || !largura || !altura || !fontes) {
      palco = null;
      return;
    }
    const agora = `${chave}|${largura}|${altura}`;
    const novo = !palco || feito !== agora;
    if (novo) {
      palco = new PalcoDeducao(area, dados, { escala, cor });
      feito = agora;
    }
    palco!.ir(quadro ?? 0, !novo, velocidade);
  });

  $effect(() => {
    void chave;
    void fontes;
    if (vivo || !lista || !largura || !altura) return;
    const s = Math.min(1.6, largura / lista.offsetWidth, altura / lista.offsetHeight);
    ajuste = { s, x: (largura - lista.offsetWidth * s) / 2, y: (altura - lista.offsetHeight * s) / 2 };
  });
</script>

<div
  class="deducao"
  role="group"
  aria-label={dados.passos.map((p) => semAlvo(p.latex)).join('; ')}
  bind:this={raiz}
  bind:clientWidth={largura}
  bind:clientHeight={altura}
  style:color={cor}
>
  {#if vivo}
    <div class="ded-area" bind:this={area}></div>
  {:else}
    <div
      class="ded-lista"
      bind:this={lista}
      style:transform={`translate(${ajuste.x}px,${ajuste.y}px) scale(${ajuste.s})`}
    >
      {#each dados.passos as passo, i (i)}
        {@const visivel = quadros.findIndex((q) => q.passo === i)}
        <p>
          <!-- eslint-disable svelte/no-at-html-tags -- KaTeX com `trust` restrito a data-peca; o texto comum é escapado -->
          <span data-linha {...atributos(visivel)}>{@html htmlDaLinha(passo.latex)}</span>
          <span data-nota {...atributos(visivel)}>
            {#if passo.nome}<b>{@html htmlDoTexto(passo.nome)}</b>{/if}
            {@html htmlDoTexto(notaDaLinha(i))}
          </span>
          <!-- eslint-enable svelte/no-at-html-tags -->
        </p>
      {/each}
    </div>
  {/if}
</div>

<style>
  .ded-area {
    position: absolute;
    inset: 0;
  }
</style>
