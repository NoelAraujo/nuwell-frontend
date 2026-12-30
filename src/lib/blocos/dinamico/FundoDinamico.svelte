<script lang="ts">
  import FundoCientifico from './cientifico/FundoCientifico.svelte';
  import { ehCientifico } from './cientifico/estilos';
  import { onMount, type Snippet } from 'svelte';
  import { limitarConteudo } from '../../actions/limitarConteudo';
  import { contentScale } from '../../zoom/contentScale.svelte';
  import MathText from '../../components/MathText.svelte';
  import { completarDadosDinamico, coresVisiveis, vooComTexto, type DadosDinamico } from './modelo';
  import { contrasteDoTexto, MANCHAS } from './contraste';
  import { reservarMovimento } from './movimento';
  /** `campo`: quando a edição direta está ativa, o dono desenha o campo editável do título/subtítulo no lugar do texto. */
  let {
    dados = {},
    animar = false,
    idioma = 'pt-BR',
    campo,
    areaTexto,
  }: {
    dados?: Partial<DadosDinamico>;
    animar?: boolean;
    idioma?: string;
    /** Como fundo do slide o texto fica nos blocos por cima: diz qual lado deixar livre. */
    areaTexto?: DadosDinamico['alinhamento'];
    campo?: Snippet<[field: 'titulo' | 'subtitulo', valor: string]>;
  } = $props();
  // O navegador rasteriza o pequeno ladrilho uma vez; não recalcula ruído em 4K por quadro.
  const graoSVG =
    'data:image/svg+xml,' +
    encodeURIComponent(
      '<svg xmlns="http://www.w3.org/2000/svg" width="128" height="128"><filter id="n"><feTurbulence type="fractalNoise" baseFrequency=".7" numOctaves="2" stitchTiles="stitch"/></filter><path fill="#808080" filter="url(#n)" d="M0 0h128v128H0z"/></svg>',
    );
  const modelo = $derived(completarDadosDinamico(dados) as unknown as DadosDinamico);
  const comTextoNoVoo = $derived(vooComTexto(modelo));
  const cores = $derived(
    comTextoNoVoo ? { ...modelo.cores, fundo: '#000000' } : coresVisiveis(modelo),
  );
  const contraste = $derived(contrasteDoTexto({ ...modelo, cores }));
  const titulo = $derived(modelo.tituloVisivel !== false ? modelo.titulo : '');
  const subtitulo = $derived(modelo.subtituloVisivel !== false ? modelo.subtitulo : '');
  let elemento = $state<HTMLDivElement>(),
    visivel = $state(false),
    documentoVisivel = $state(true),
    reduzido = $state(false),
    dono = $state(false);
  // O fundo tem altura própria: o texto satura dentro da margem em qualquer regime de altura do slide.
  const encaixe = $derived({
    ativo: !contentScale.conteudoPodePassar,
    escala: contentScale.value,
    // Tudo o que muda o tamanho ou a posição do texto pede nova medição do encaixe.
    conteudo: [
      titulo,
      subtitulo,
      modelo.alinhamento,
      modelo.alinhamentoVertical,
      modelo.escalaTitulo,
      modelo.escalaSubtitulo,
      comTextoNoVoo,
      Boolean(campo),
    ],
  });
  /** `animar` diz se o contexto permite movimento; `animacao` é a escolha da pessoa nas configurações do bloco. */
  const movimentoPermitido = $derived(animar && modelo.animacao !== false && visivel && documentoVisivel && !reduzido);
  const continuo = $derived(modelo.animarSemFoco !== false);
  const movendo = $derived(movimentoPermitido && dono);
  $effect(() => {
    if (!movimentoPermitido || !elemento) return;
    return reservarMovimento(
      () => (dono = false),
      () => (dono = true),
      { camada: elemento.closest('dialog'), exclusivo: !continuo },
    );
  });
  onMount(() => {
    const media = matchMedia('(prefers-reduced-motion: reduce)');
    const atualizar = () => {
      reduzido = media.matches;
      documentoVisivel = document.visibilityState === 'visible';
    };
    atualizar();
    media.addEventListener('change', atualizar);
    document.addEventListener('visibilitychange', atualizar);
    const observador = new IntersectionObserver((entries) => {
      visivel = entries.some((e) => e.isIntersecting);
    });
    if (elemento) observador.observe(elemento);
    return () => {
      observador.disconnect();
      media.removeEventListener('change', atualizar);
      document.removeEventListener('visibilitychange', atualizar);
    };
  });
</script>

<div
  class="fundo-dinamico"
  class:voo-com-texto={comTextoNoVoo}
  bind:this={elemento}
  data-estilo={modelo.estilo}
  data-movendo={movendo || undefined}
  data-alinhamento={modelo.alinhamento}
  data-alinhamento-vertical={modelo.alinhamentoVertical}
  style:background={cores.fundo}
  style:--dinamico-fundo={cores.fundo}
  style:color={contraste.cor}
  style:--dinamico-suavidade={`${modelo.suavidade}cqw`}
  style:--dinamico-velocidade={modelo.velocidade}
  style:--dinamico-escala-titulo={modelo.escalaTitulo}
  style:--dinamico-escala-subtitulo={modelo.escalaSubtitulo}
>
  {#if ehCientifico(modelo.estilo)}
    <FundoCientifico
      constelacoes={modelo.constelacoes}
      fotoCeleste={modelo.estilo === 'estrelas' ? modelo.fotoCeleste : undefined}
      voo={modelo.voo}
      estilo={modelo.estilo}
      alinhamentoTexto={titulo || subtitulo ? modelo.alinhamento : undefined}
      areaLivre={areaTexto}
      {cores}
      ativo={movendo}
      velocidade={modelo.velocidade}
      {idioma}
    />
  {:else}
    <div class="dinamico-pintura" aria-hidden="true">
      <div class="dinamico-manchas">
        <!-- Índice como chave: MANCHAS é uma lista fixa, sem id estável. -->
        {#each MANCHAS as mancha, i (i)}<div
            class="dinamico-mancha"
            style:left={`${mancha.x}%`}
            style:top={`${mancha.y}%`}
            style:width={`${mancha.largura}%`}
            style:height={`${mancha.altura}%`}
            style:--mancha-cor={cores.manchas[i]}
            style:--mancha-duracao={`${mancha.duracao / modelo.velocidade ** 1.5}s`}
            style:--mancha-atraso={`${-i * 3}s`}
            style:--mancha-direcao={i % 2 ? 'alternate-reverse' : 'alternate'}
          ></div>{/each}
      </div>
      <div
        class="dinamico-conico"
        style:background={`conic-gradient(from 25deg,${cores.manchas.join(',')},${cores.manchas[0]})`}
        style:animation-duration={`${36 / modelo.velocidade ** 1.5}s`}
      ></div>
      {#if modelo.grao > 0}<div
          class="dinamico-grao"
          style:opacity={modelo.grao}
          style:background-image={`url("${graoSVG}")`}
        ></div>{/if}
    </div>
  {/if}
  {#if campo}<div class="dinamico-texto" use:limitarConteudo={encaixe}>
      {#if modelo.tituloVisivel !== false}<h1 class="dinamico-campo">{@render campo('titulo', modelo.titulo)}</h1>{/if}
      {#if modelo.subtituloVisivel !== false}<p class="dinamico-campo">
          {@render campo('subtitulo', modelo.subtitulo)}
        </p>{/if}
    </div>
  {:else if titulo || subtitulo}<div class="dinamico-texto" use:limitarConteudo={encaixe}>
      {#if titulo}<h1>
          <MathText text={titulo} preserveLineBreaks />
        </h1>{/if}{#if subtitulo}<p>
          <MathText text={subtitulo} preserveLineBreaks />
        </p>{/if}
    </div>{/if}
</div>

<style>
  .fundo-dinamico {
    container-type: size;
    position: relative;
    width: 100%;
    height: 100%;
    min-height: 0;
    overflow: hidden;
    isolation: isolate;
  }
  .dinamico-pintura {
    container-type: size;
    position: absolute;
    inset: 0 auto auto 0;
    width: 50%;
    height: 50%;
    transform: scale(2);
    transform-origin: top left;
    overflow: hidden;
    pointer-events: none;
  }
  .dinamico-manchas {
    position: absolute;
    left: 50%;
    top: 50%;
    translate: -50% -50%;
    width: max(116cqw, calc(116cqh * 5 / 3));
    aspect-ratio: 5 / 3;
  }
  /* Em retrato, gira a composição inteira para distribuir as cores na vertical. */
  @container (aspect-ratio < 1) {
    .dinamico-manchas {
      width: max(116cqh, calc(116cqw * 5 / 3));
      rotate: 90deg;
    }
  }
  .dinamico-mancha {
    position: absolute;
    border-radius: 50%;
    background: radial-gradient(ellipse, var(--mancha-cor), transparent 72%);
    animation: none;
    filter: blur(calc(var(--dinamico-suavidade) * 0.5));
  }
  [data-movendo] .dinamico-mancha {
    animation: deriva var(--mancha-duracao) ease-in-out var(--mancha-atraso) infinite alternate;
    animation-direction: var(--mancha-direcao, alternate);
  }
  [data-estilo='aurora'] .dinamico-mancha {
    width: 38% !important;
    height: 170% !important;
    top: -35% !important;
    transform: rotate(24deg);
    border-radius: 40%;
  }
  [data-estilo='aurora'] .dinamico-mancha {
    filter: blur(calc(var(--dinamico-suavidade) * 0.275));
  }
  .dinamico-conico {
    display: none;
    position: absolute;
    inset: -45%;
    filter: blur(calc(var(--dinamico-suavidade) * 0.25));
    transform: rotate(0deg);
  }
  [data-estilo='conico'] .dinamico-conico {
    display: block;
  }
  [data-estilo='conico'] .dinamico-manchas {
    display: none;
  }
  [data-movendo] .dinamico-conico {
    animation-name: girar;
    animation-timing-function: linear;
    animation-iteration-count: infinite;
  }
  .dinamico-grao {
    position: absolute;
    inset: 0;
    background-repeat: repeat;
  }
  .dinamico-texto {
    position: absolute;
    inset: 12%;
    display: flex;
    flex-direction: column;
    justify-content: center;
    gap: 0.6em;
    overflow-wrap: anywhere;
  }
  /* Em edição, o campo vazio continua clicável (o texto some do fluxo quando não há nada escrito). */
  .dinamico-campo {
    min-height: 1.2em;
  }
  /* A letra passa um pouco da linha (1.08). Encostada na base, essa sobra contava como transbordo e o
     encaixe encolhia o texto; no topo e no centro, não. A folga é igual nas pontas para manter o centro. */
  .dinamico-texto > :first-child {
    padding-top: 0.2em;
  }
  .dinamico-texto > :last-child {
    padding-bottom: 0.2em;
  }
  .dinamico-texto h1 {
    margin: 0;
    font-size: calc(
      var(--titulo-dinamico, min(4.8cqw, 15cqh)) * var(--dinamico-escala-titulo, 1) * var(--deck-content-scale, 1) *
        var(--deck-slide-content-scale, 1)
    );
    font-weight: 700;
    line-height: 1.08;
    letter-spacing: -0.03em;
    text-wrap: balance;
  }
  .dinamico-texto p {
    margin: 0;
    font-size: calc(
      var(--subtitulo-dinamico, min(3cqw, 9cqh)) * var(--dinamico-escala-subtitulo, 1) * var(--deck-content-scale, 1) *
        var(--deck-slide-content-scale, 1)
    );
    line-height: 1.4;
    text-wrap: pretty;
  }
  [data-estilo='vetores'][data-alinhamento='esquerda'] .dinamico-texto {
    inset-inline: 9% 55%;
  }
  [data-estilo='vetores'][data-alinhamento='direita'] .dinamico-texto {
    inset-inline: 55% 9%;
  }
  [data-estilo='vetores'][data-alinhamento='centro'] .dinamico-texto {
    inset-inline: 15%;
  }
  /* Campo vetorial: cada texto apaga só as setas ao redor dele, não a coluna inteira. */
  [data-estilo='vetores'] .dinamico-texto {
    isolation: isolate;
    align-items: flex-start;
  }
  [data-estilo='vetores'][data-alinhamento='centro'] .dinamico-texto {
    align-items: center;
  }
  [data-estilo='vetores'][data-alinhamento='direita'] .dinamico-texto {
    align-items: flex-end;
  }
  [data-estilo='vetores'] .dinamico-texto :is(h1, p) {
    position: relative;
    max-width: 100%;
  }
  [data-estilo='vetores'] .dinamico-campo {
    min-width: min(6em, 100%);
  }
  [data-estilo='vetores'] .dinamico-texto :is(h1, p)::before {
    content: '';
    position: absolute;
    inset: 0;
    z-index: var(--layer-dynamic-text-backplate);
    border-radius: 0.4em;
    background: var(--dinamico-fundo);
    /* Só a sombra ultrapassa a caixa, sem aumentar a largura medida pelo encaixe. */
    box-shadow:
      0 0 0.35em 0.2em var(--dinamico-fundo),
      0 0 0.9em 0.45em var(--dinamico-fundo);
    pointer-events: none;
  }
  [data-alinhamento='centro'] .dinamico-texto {
    text-align: center;
  }
  [data-alinhamento='direita'] .dinamico-texto {
    text-align: right;
  }
  [data-alinhamento-vertical='topo'] .dinamico-texto {
    justify-content: flex-start;
  }
  [data-alinhamento-vertical='base'] .dinamico-texto {
    justify-content: flex-end;
  }
  .voo-com-texto .dinamico-texto {
    --titulo-dinamico: min(7.2cqw, 22cqh);
    --subtitulo-dinamico: min(4.5cqw, 14cqh);
    isolation: isolate;
  }
  .voo-com-texto .dinamico-texto :is(h1, p) {
    position: relative;
  }
  .voo-com-texto .dinamico-texto :is(h1, p)::before {
    content: '';
    position: absolute;
    /* Só a sombra ultrapassa a caixa, sem aumentar a largura medida pelo encaixe. */
    inset: 0;
    z-index: var(--layer-dynamic-text-backplate);
    background: black;
    box-shadow:
      0 0 0 1cqw black,
      0 0 4cqw 2cqw black;
    pointer-events: none;
  }
  /* Percursos opostos evitam que as quatro manchas apenas deslizem juntas.
     Velocidade não linear: 3× chega a ciclos de 4–7 s, mantendo 0,2× tranquilo. */
  @keyframes deriva {
    0% {
      translate: -22% -16%;
      scale: 0.9;
      rotate: -14deg;
    }
    50% {
      translate: 8% 22%;
      scale: 1.22;
      rotate: 10deg;
    }
    100% {
      translate: 32% -12%;
      scale: 1.08;
      rotate: 26deg;
    }
  }
  @keyframes girar {
    to {
      transform: rotate(360deg);
    }
  }
  @container (min-width: 1920px) {
    .dinamico-pintura {
      width: 25%;
      height: 25%;
      transform: scale(4);
    }
    .dinamico-mancha {
      filter: blur(calc(var(--dinamico-suavidade) * 0.25));
    }
    [data-estilo='aurora'] .dinamico-mancha {
      filter: blur(calc(var(--dinamico-suavidade) * 0.1375));
    }
    .dinamico-conico {
      filter: blur(calc(var(--dinamico-suavidade) * 0.125));
    }
  }
  @media (prefers-reduced-motion: reduce), print {
    .dinamico-mancha,
    .dinamico-conico {
      animation: none !important;
    }
  }
</style>
