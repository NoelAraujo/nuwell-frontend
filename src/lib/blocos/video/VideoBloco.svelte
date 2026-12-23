<script lang="ts">
  import { limitarConteudo } from '../../actions/limitarConteudo';
  import { contentScale } from '../../zoom/contentScale.svelte';
  import { canEmbedVideoIframe, resolveVideoEmbed, supportsCredentiallessIframe } from './embed';
  import { colaboracao } from '../../colaboracao/registro.svelte';
  import { arquivoVideoDoProjeto, enderecoVideo, lerVideoDoNavegador } from './arquivos';
  import type { DadosVideo } from './modelo';

  let {
    dados,
    projeto = '',
    editavel = false,
    idioma = 'pt-BR',
    cresce = false,
    onatualizar,
  }: {
    dados: DadosVideo;
    projeto?: string;
    editavel?: boolean;
    idioma?: 'pt-BR' | 'en-US';
    /** A linha da grade acompanha a altura do conteúdo: só a largura limita o texto. */
    cresce?: boolean;
    onatualizar?: (proximo: DadosVideo) => void;
  } = $props();

  let carregado = $state(false);
  let tocando = $state(false);
  let falhou = $state(false);
  let rascunhoUrl = $state('');
  let fonteLocal = $state('');
  let videoEl = $state<HTMLVideoElement>();

  const encaixe = $derived({
    ativo: !contentScale.conteudoPodePassar,
    escala: contentScale.value,
    eixo: cresce ? ('largura' as const) : ('ambos' as const),
    conteudo: JSON.stringify([dados, editavel, idioma]),
  });
  const embed = $derived(resolveVideoEmbed(dados.url));
  const podeIncorporar = $derived(canEmbedVideoIframe());
  const usarCredentialless = $derived(supportsCredentiallessIframe());
  const ingles = $derived(idioma === 'en-US');

  const palavras = $derived(
    ingles
      ? {
          vazio: 'Add a video (YouTube, Vimeo, Dailymotion or local file)',
          urlPlaceholder: 'https://youtu.be/... or /api/projetos/...',
          urlAria: 'Video URL',
          aplicar: 'Apply',
          incorporado: 'embedded video',
          fecharPrevia: 'Close preview',
          previaAria: 'Preview video',
          reproduzirEmbedAria: 'Play embedded video',
          assistirOriginal: 'Watch on original site',
          previa: 'Preview',
          abrir: 'Open',
          carregar: 'Load video',
          pausar: 'Pause video',
          reproduzir: 'Play video',
          videoLocal: 'Local video',
          erro: 'The video could not be loaded.',
        }
      : {
          vazio: 'Adicione um vídeo (YouTube, Vimeo, Dailymotion ou arquivo local)',
          urlPlaceholder: 'https://youtu.be/... ou /api/projetos/...',
          urlAria: 'URL do vídeo',
          aplicar: 'Aplicar',
          incorporado: 'vídeo incorporado',
          fecharPrevia: 'Fechar prévia',
          previaAria: 'Pré-visualizar vídeo',
          reproduzirEmbedAria: 'Reproduzir vídeo incorporado',
          assistirOriginal: 'Assistir no site original',
          previa: 'Prévia',
          abrir: 'Abrir',
          carregar: 'Carregar vídeo',
          pausar: 'Pausar vídeo',
          reproduzir: 'Reproduzir vídeo',
          videoLocal: 'Vídeo local',
          erro: 'Não foi possível carregar o vídeo.',
        },
  );

  $effect(() => {
    // Trocar a URL reinicia estado de erro e carregamento do player.
    const doProjeto = arquivoVideoDoProjeto(dados.url);
    // Em uma sala o arquivo pode terminar de baixar depois que o slide chegou.
    if (doProjeto) void colaboracao.videos[`${projeto}/${doProjeto}`];
    const url = enderecoVideo(dados.url, projeto);
    carregado = false;
    tocando = false;
    falhou = false;
    rascunhoUrl = dados.url;
    fonteLocal = '';
    let ativo = true;
    let objeto: string | undefined;
    void lerVideoDoNavegador(url)
      .then((blob) => {
        if (!ativo) return;
        objeto = blob ? URL.createObjectURL(blob) : undefined;
        fonteLocal = objeto ?? url;
      })
      .catch(() => {
        if (ativo) falhou = true;
      });
    return () => {
      ativo = false;
      if (objeto) URL.revokeObjectURL(objeto);
    };
  });

  function alternarReproducao() {
    if (!videoEl) return;
    if (videoEl.paused) {
      void videoEl.play().catch(() => {
        falhou = true;
      });
    } else {
      videoEl.pause();
    }
  }

  function ativarEmbed() {
    if (!embed) return;
    if (podeIncorporar) {
      carregado = true;
      return;
    }
    window.open(embed.sourceUrl, '_blank', 'noopener,noreferrer');
  }

  function aplicarUrl(event: SubmitEvent) {
    event.preventDefault();
    const limpa = rascunhoUrl.trim();
    if (!limpa || !onatualizar) return;
    onatualizar({ ...dados, url: limpa });
  }

  function pararEvento(evento: Event) {
    evento.stopPropagation();
  }

  function aoClicar(acao: () => void) {
    return (evento: MouseEvent) => {
      evento.stopPropagation();
      acao();
    };
  }

  function aplicarCredentialless(node: HTMLIFrameElement, ativo: boolean) {
    const sincronizar = (ligado: boolean) => {
      if (ligado) node.setAttribute('credentialless', '');
      else node.removeAttribute('credentialless');
    };
    sincronizar(ativo);
    return { update: sincronizar };
  }
</script>

<div
  class="d-video-block"
  class:satura={!cresce && !contentScale.conteudoPodePassar}
  data-video-provider={embed?.provider ?? 'local'}
>
  {#if !dados.url.trim()}
    <div class="d-video-empty" use:limitarConteudo={encaixe}>
      <p class="d-video-empty-title">{palavras.vazio}</p>
      {#if editavel && onatualizar}
        <form class="d-video-form" onsubmit={aplicarUrl}>
          <input
            type="text"
            inputmode="url"
            bind:value={rascunhoUrl}
            placeholder={palavras.urlPlaceholder}
            aria-label={palavras.urlAria}
            onpointerdown={pararEvento}
            onmousedown={pararEvento}
            onclick={pararEvento}
            onkeydown={pararEvento}
          />
          <button type="submit" onpointerdown={pararEvento} onmousedown={pararEvento} onclick={pararEvento}>
            {palavras.aplicar}
          </button>
        </form>
      {/if}
    </div>
  {:else if embed}
    <div class="d-video-stage d-video-embed" data-embed-loaded={carregado ? 'true' : 'false'}>
      {#if carregado && podeIncorporar}
        <iframe
          use:aplicarCredentialless={usarCredentialless}
          src={embed.playerUrl}
          title={`${embed.label} — ${palavras.incorporado}`}
          allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
          allowfullscreen
        ></iframe>
        {#if editavel}
          <button
            type="button"
            class="d-video-preview-toggle"
            onclick={aoClicar(() => {
              carregado = false;
            })}
          >
            {palavras.fecharPrevia}
          </button>
        {/if}
      {:else if editavel}
        <div
          class="d-video-poster-edit"
          style:background-image={embed.thumbnailUrl ? `url("${embed.thumbnailUrl}")` : undefined}
        >
          <span class="d-video-provider-chip">{embed.label}</span>
          <div class="d-video-edit-actions">
            <button
              type="button"
              class="d-video-preview-btn"
              aria-label={podeIncorporar ? palavras.previaAria : palavras.assistirOriginal}
              onclick={aoClicar(ativarEmbed)}
            >
              <span aria-hidden="true">▶</span>
              <span>{podeIncorporar ? palavras.previa : palavras.abrir}</span>
            </button>
          </div>
        </div>
      {:else if embed.thumbnailUrl}
        <button
          type="button"
          class="d-video-poster-btn"
          style:background-image={`url("${embed.thumbnailUrl}")`}
          aria-label={podeIncorporar ? palavras.reproduzirEmbedAria : palavras.assistirOriginal}
          onclick={aoClicar(ativarEmbed)}
        >
          <span class="d-video-play-badge" aria-hidden="true">▶</span>
          <span class="d-video-provider-chip">{embed.label}</span>
        </button>
      {:else}
        <div class="d-video-link-card" use:limitarConteudo={{ ...encaixe, eixo: 'ambos' }}>
          <span class="d-video-provider-chip">{embed.label}</span>
          <button type="button" class="d-video-open-btn" onclick={aoClicar(ativarEmbed)}>
            {podeIncorporar ? palavras.carregar : palavras.assistirOriginal}
          </button>
          <a href={embed.sourceUrl} target="_blank" rel="noopener noreferrer" onclick={pararEvento}>
            {embed.sourceUrl}
          </a>
        </div>
      {/if}
    </div>
  {:else}
    <div class="d-video-stage d-video-local">
      <video
        bind:this={videoEl}
        src={fonteLocal || undefined}
        poster={dados.poster}
        controls={Boolean(fonteLocal)}
        preload="metadata"
        playsinline
        loop={dados.loop}
        muted={dados.mudo}
        onplay={() => {
          tocando = true;
        }}
        onpause={() => {
          tocando = false;
        }}
        onerror={() => {
          falhou = true;
        }}
      >
        <track kind="captions" />
      </video>
      {#if !editavel}
        <button
          type="button"
          class="d-video-play-overlay"
          class:is-playing={tocando}
          aria-label={tocando ? palavras.pausar : palavras.reproduzir}
          onclick={aoClicar(alternarReproducao)}
        >
          <span aria-hidden="true">{tocando ? '❚❚' : '▶'}</span>
        </button>
      {:else}
        <span class="d-video-provider-chip">{palavras.videoLocal}</span>
      {/if}
    </div>
    {#if falhou}
      <p class="d-video-error">{palavras.erro}</p>
    {/if}
  {/if}

  {#if dados.legenda?.trim()}
    <div class="d-video-caption" use:limitarConteudo={encaixe}><p>{dados.legenda}</p></div>
  {/if}
</div>

<style>
  .d-video-block {
    display: flex;
    flex-direction: column;
    gap: 0.6cqw;
    width: 100%;
    height: 100%;
    min-height: 0;
  }

  /* O bloco não cresce: a área vazia e a legenda ficam nele, e o texto satura (`limitarConteudo`). */
  .satura .d-video-empty {
    min-height: 0;
  }
  .satura .d-video-caption {
    flex: 0 0 auto;
    max-height: 35%;
  }

  .d-video-stage {
    position: relative;
    flex: 1 1 auto;
    min-height: 0;
    width: 100%;
    aspect-ratio: 16 / 9;
    border-radius: var(--deck-radius, 0.6cqw);
    overflow: hidden;
    background: var(--surface-sunken);
    border: 1px solid var(--line-soft);
  }

  .d-video-stage iframe,
  .d-video-stage video {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    border: 0;
    object-fit: contain;
    background: var(--rail);
  }

  .d-video-poster-btn,
  .d-video-poster-edit {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    padding: 0;
    border: 0;
    background-size: cover;
    background-position: center;
    background-repeat: no-repeat;
    display: flex;
    align-items: center;
    justify-content: center;
  }

  .d-video-poster-btn {
    cursor: pointer;
  }

  .d-video-edit-actions {
    position: absolute;
    right: 0.8cqw;
    bottom: 0.8cqw;
    display: flex;
    gap: 0.5cqw;
  }

  .d-video-preview-btn,
  .d-video-preview-toggle {
    display: inline-flex;
    align-items: center;
    gap: 0.4cqw;
    padding: 0.35cqw 0.85cqw;
    min-height: 0;
    border: 1px solid color-mix(in srgb, var(--ink-inverse) 25%, transparent);
    border-radius: var(--radius-pill);
    background: var(--deck-caption-bg);
    color: var(--ink-inverse);
    font-size: min(2.6cqw, var(--deck-font-secundario));
    cursor: pointer;
  }

  .d-video-preview-toggle {
    position: absolute;
    top: 0.8cqw;
    right: 0.8cqw;
  }

  .d-video-play-badge,
  .d-video-play-overlay {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 4.8cqw;
    height: 4.8cqw;
    min-height: 0;
    padding: 0;
    border-radius: 50%;
    border: 0;
    background: var(--deck-caption-bg);
    color: var(--ink-inverse);
    /* O círculo tem 4,8cqw: o símbolo não passa dele. */
    font-size: min(2.6cqw, calc(2cqw * var(--deck-content-scale, 1) * var(--deck-slide-content-scale, 1)));
    transition:
      transform var(--motion-fast) ease,
      opacity var(--motion-fast) ease;
  }

  .d-video-play-overlay {
    position: absolute;
    left: 50%;
    top: 50%;
    transform: translate(-50%, -50%);
    opacity: 0;
    cursor: pointer;
  }

  .d-video-local:hover .d-video-play-overlay,
  .d-video-play-overlay:focus-visible,
  .d-video-play-overlay:not(.is-playing) {
    opacity: 0.92;
  }

  .d-video-provider-chip {
    position: absolute;
    top: 0.8cqw;
    left: 0.8cqw;
    padding: 0.25cqw 0.7cqw;
    border-radius: var(--radius-pill);
    background: var(--deck-caption-bg);
    color: var(--ink-inverse);
    font-size: min(2.6cqw, var(--deck-font-secundario));
  }

  .d-video-link-card {
    box-sizing: border-box;
    position: absolute;
    inset: 0;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 0.8cqw;
    padding: 1.4cqw;
    text-align: center;
  }

  .d-video-open-btn {
    padding: 0.5cqw 1.2cqw;
    min-height: 0;
    border: 1px solid var(--accent);
    border-radius: var(--radius-pill);
    background: var(--accent);
    color: var(--ink-inverse);
    font-size: var(--deck-font-secundario);
    font-weight: 600;
    cursor: pointer;
  }

  .d-video-open-btn:hover {
    background: var(--accent-hover);
    border-color: var(--accent-hover);
  }

  .d-video-link-card a {
    color: var(--accent);
    font-size: var(--deck-font-secundario);
    word-break: break-all;
    text-decoration: underline;
  }

  .d-video-empty {
    box-sizing: border-box;
    flex: 1 1 auto;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 0.8cqw;
    padding: 1.5cqw;
    border: 1px dashed var(--line-strong);
    border-radius: var(--deck-radius, 0.6cqw);
    background: var(--surface-sunken);
    text-align: center;
  }

  .d-video-empty-title {
    margin: 0;
    color: var(--deck-muted);
    font-size: var(--deck-font-secundario);
  }

  .d-video-form {
    display: flex;
    align-items: stretch;
    gap: 0.6cqw;
    width: min(88%, 52cqw);
  }

  .d-video-form input {
    flex: 1 1 auto;
    min-width: 0;
    padding: 0.55cqw 0.9cqw;
    border: 1px solid var(--line-strong);
    border-radius: var(--radius-sm);
    background: var(--panel);
    color: var(--ink);
    font-size: var(--deck-font-secundario);
    line-height: 1.3;
  }

  .d-video-form button {
    flex: 0 0 auto;
    padding: 0.55cqw 1.2cqw;
    min-height: 0;
    border: 1px solid var(--accent);
    border-radius: var(--radius-sm);
    background: var(--accent);
    color: var(--ink-inverse);
    font-size: var(--deck-font-secundario);
    font-weight: 700;
    line-height: 1.3;
    cursor: pointer;
  }

  .d-video-form button:hover {
    background: var(--accent-hover);
    border-color: var(--accent-hover);
  }

  .d-video-block :is(button, input, a):focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
  }

  .d-video-caption p {
    margin: 0;
  }
  .d-video-caption {
    color: var(--deck-muted);
    font-size: var(--deck-font-secundario);
    text-align: center;
  }

  .d-video-error {
    margin: 0;
    color: var(--danger);
    font-size: var(--deck-font-secundario);
    text-align: center;
  }

  @media (prefers-reduced-motion: reduce) {
    .d-video-play-badge,
    .d-video-play-overlay {
      transition: none;
    }
  }
</style>
