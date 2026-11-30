<script lang="ts">
  import { onMount } from 'svelte';
  import type { CoresDinamico } from '../modelo';
  import type { DesenharCena } from './contrato';
  import type { EstiloCientifico } from './estilos';
  import { carregarCena } from './registro';

  let {
    estilo,
    cores,
    ativo = false,
    pausado = false,
    velocidade = 1,
    idioma = 'pt-BR',
  }: {
    estilo: EstiloCientifico;
    cores: CoresDinamico;
    ativo?: boolean;
    pausado?: boolean;
    velocidade?: number;
    idioma?: string;
  } = $props();
  let canvas = $state<HTMLCanvasElement>();
  let cena = $state<DesenharCena>();
  let falhou = $state(false);
  let revisao = $state(0);
  let tempo = 0;
  let imprimindo = $state(false);
  $effect(() => {
    const id = estilo;
    let vigente = true;
    cena = undefined;
    falhou = false;
    tempo = 0;
    carregarCena(id).then(
      (desenhar) => {
        if (vigente) cena = desenhar;
      },
      () => {
        if (vigente) falhou = true;
      },
    );
    return () => {
      vigente = false;
    };
  });
  onMount(() => {
    const observer = new ResizeObserver(() => {
      revisao += 1;
    });
    if (canvas) observer.observe(canvas);
    const print = matchMedia('print');
    const atualizarImpressao = () => {
      imprimindo = print.matches;
    };
    const antes = () => {
      imprimindo = true;
    };
    const depois = () => {
      imprimindo = false;
    };
    atualizarImpressao();
    print.addEventListener('change', atualizarImpressao);
    window.addEventListener('beforeprint', antes);
    window.addEventListener('afterprint', depois);
    return () => {
      observer.disconnect();
      print.removeEventListener('change', atualizarImpressao);
      window.removeEventListener('beforeprint', antes);
      window.removeEventListener('afterprint', depois);
    };
  });
  $effect(() => {
    const el = canvas,
      desenhar = cena,
      paleta = cores;
    const movimento = ativo && !imprimindo,
      pausa = pausado,
      taxa = velocidade;
    // `revisao` não é usada no desenho: a leitura existe só para o efeito repetir
    // quando o ResizeObserver mede outro tamanho.
    void revisao;
    if (!el || !desenhar) return;
    const ctx = el.getContext('2d', { alpha: false });
    if (!ctx) return;
    const rect = el.getBoundingClientRect();
    const ratio = Math.min(
      window.devicePixelRatio || 1,
      1.5,
      1920 / Math.max(1, rect.width),
      1080 / Math.max(1, rect.height),
    );
    el.width = Math.max(1, Math.round(rect.width * ratio));
    el.height = Math.max(1, Math.round(rect.height * ratio));
    // Canvas limitado a 1920×1080 inclusive em 4K. O modelo nunca armazena quadros.
    if (!movimento) tempo = 0;
    const pintar = () => {
      ctx.setTransform(el.width / 1000, 0, 0, el.height / 600, 0, 0);
      ctx.globalCompositeOperation = 'source-over';
      ctx.setLineDash([]);
      ctx.globalAlpha = 1;
      ctx.fillStyle = paleta.fundo;
      ctx.fillRect(0, 0, 1000, 600);
      ctx.save();
      desenhar(ctx, { largura: 1000, altura: 600, t: tempo, cores: paleta });
      ctx.restore();
    };
    pintar();
    if (!movimento || pausa) return;
    let frame = 0,
      anterior = 0;
    const tick = (agora: number) => {
      // Limita a 30 fps: adequado a fundos sem ocupar um núcleo desenhando a 120 Hz.
      if (!anterior || agora - anterior >= 1000 / 30) {
        if (anterior) tempo += Math.min((agora - anterior) / 1000, 0.1) * taxa;
        anterior = agora;
        pintar();
      }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  });
</script>

<canvas
  bind:this={canvas}
  class="fundo-cientifico"
  data-cena={estilo}
  data-pronto={Boolean(cena) || undefined}
  data-animando={(ativo && !imprimindo && !pausado && Boolean(cena)) || undefined}
  aria-hidden="true"
></canvas>
{#if falhou}<span class="cena-erro" role="status">
    {idioma === 'pt-BR' ? 'Não foi possível mostrar este estilo.' : 'This style could not be displayed.'}
  </span>{/if}

<style>
  .fundo-cientifico {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    pointer-events: none;
  }
  .cena-erro {
    position: absolute;
    bottom: 1em;
    left: 1em;
    font-size: inherit;
  }
</style>
