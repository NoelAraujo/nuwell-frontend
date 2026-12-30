<script lang="ts">
  import { onMount } from 'svelte';
  import type { CoresDinamico, DadosDinamico } from '../modelo';
  import type { DesenharCena } from './contrato';
  import type { EstiloCientifico } from './estilos';
  import { carregarCena } from './registro';

  let {
    fotoCeleste,
    constelacoes,
    voo,
    estilo,
    alinhamentoTexto,
    areaLivre,
    cores,
    ativo = false,
    pausado = false,
    velocidade = 1,
    idioma = 'pt-BR',
  }: {
    fotoCeleste?: DadosDinamico['fotoCeleste'];
    constelacoes?: DadosDinamico['constelacoes'];
    voo?: DadosDinamico['voo'];
    estilo: EstiloCientifico;
    alinhamentoTexto?: DadosDinamico['alinhamento'];
    areaLivre?: DadosDinamico['alinhamento'];
    cores: CoresDinamico;
    ativo?: boolean;
    pausado?: boolean;
    velocidade?: number;
    idioma?: string;
  } = $props();
  // NASA Image and Video Library, identificadores originais do Spitzer e do Hubble.
  const fotos = {
    pleiades: new URL('./fotos/PIA09262.jpg', import.meta.url).href,
    crab: new URL('./fotos/PIA03606.jpg', import.meta.url).href,
    pillars: new URL('./fotos/GSFC_20171208_Archive_e000842.jpg', import.meta.url).href,
  };
  let foto = $state.raw<HTMLImageElement>();
  $effect(() => {
    foto = undefined;
    if (!fotoCeleste) return;
    const imagem = new Image();
    imagem.onload = () => { foto = imagem; };
    imagem.src = fotos[fotoCeleste];
    return () => { imagem.onload = null; };
  });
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
      visiveis = constelacoes,
      variante = voo,
      imagem = foto,
      paleta = cores;
    const idiomaAtual = idioma;
    const alinhamento = alinhamentoTexto;
    const livre = areaLivre;
    const movimento = ativo && !imprimindo,
      pausa = pausado,
      taxa = velocidade;
    // `revisao` não é usada no desenho: a leitura existe só para o efeito repetir
    // quando o ResizeObserver mede outro tamanho.
    void revisao;
    if (!el || !desenhar) return;
    const ctx = el.getContext('2d', { alpha: false });
    if (!ctx) return;
    // A transição de layout transforma os ancestrais. Meça a caixa antes
    // dessa transformação, inclusive quando só pintamos um quadro estático.
    const w = el.clientWidth;
    const h = el.clientHeight;
    if (!w || !h) return;
    const ratio = Math.min(
      window.devicePixelRatio || 1,
      1.5,
      1920 / Math.max(1, w),
      1080 / Math.max(1, h),
    );
    el.width = Math.max(1, Math.round(w * ratio));
    el.height = Math.max(1, Math.round(h * ratio));
    // Canvas limitado a 1920×1080 inclusive em 4K. O modelo nunca armazena quadros.
    // Cenas fixas usam recorte central. O voo recompõe o céu na área visível.
    const adaptar = estilo === 'vetores' || (estilo === 'estrelas' && variante);
    const escala = adaptar ? Math.max(el.width, el.height) / 1000 : Math.max(el.width / 1000, el.height / 600);
    const largura = adaptar ? el.width / escala : 1000;
    const altura = adaptar ? el.height / escala : 600;
    const x = (el.width - largura * escala) / 2;
    const y = (el.height - altura * escala) / 2;
    if (!movimento) tempo = 0;
    const pintar = () => {
      ctx.setTransform(escala, 0, 0, escala, x, y);
      ctx.globalCompositeOperation = 'source-over';
      ctx.setLineDash([]);
      ctx.globalAlpha = 1;
      ctx.fillStyle = paleta.fundo;
      ctx.fillRect(0, 0, largura, altura);
      if (imagem) {
        // Recorte central na caixa visível, inclusive nas cenas com escala fixa.
        const fator = Math.max(el.width / imagem.naturalWidth, el.height / imagem.naturalHeight);
        const wFoto = imagem.naturalWidth * fator;
        const hFoto = imagem.naturalHeight * fator;
        ctx.save();
        ctx.resetTransform();
        ctx.globalAlpha = 0.48;
        ctx.drawImage(imagem, (el.width - wFoto) / 2, (el.height - hFoto) / 2, wFoto, hFoto);
        ctx.restore();
      }
      ctx.save();
      desenhar(ctx, {
        largura,
        altura,
        t: tempo,
        cores: paleta,
        voo: variante,
        constelacoes: visiveis,
        idioma: idiomaAtual,
        alinhamentoTexto: alinhamento,
        areaLivre: livre,
      });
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
