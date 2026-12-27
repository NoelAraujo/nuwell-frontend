<script lang="ts">
  import SettingsDisclosure from '../SettingsDisclosure.svelte';
  import { onDestroy } from 'svelte';
  import Icon from '../../components/Icon.svelte';
  import { LIMITE_VIDEO_PROJETO, tipoDoAsset } from '../../deck/projetos.ts';
  import { salvarAssetProjeto } from '../../projetos/api.ts';
  import { modoArmazenamento } from '../../projetos/modoArmazenamento.svelte.ts';
  import { resolveVideoEmbed } from '../../blocos/video/embed';
  import type { DadosVideo } from '../../blocos/video/modelo';

  let {
    dados,
    projeto,
    ferramenta,
    idioma = 'pt-BR',
    atualizar,
  }: {
    dados: DadosVideo;
    projeto: string;
    ferramenta: string;
    idioma?: 'pt-BR' | 'en-US';
    atualizar: (patch: Partial<DadosVideo>, unset?: string[]) => void;
  } = $props();

  const ingles = $derived(idioma === 'en-US');
  const embed = $derived(resolveVideoEmbed(dados.url));

  const palavras = $derived(
    ingles
      ? {
          url: 'Video URL',
          urlPlaceholder: 'https://youtu.be/... or /api/projetos/...',
          urlDicaVazia: 'Paste a YouTube, Vimeo, Dailymotion link or a local .mp4/.webm path.',
          urlDicaEmbed: (label: string) => `Detected provider: ${label} (privacy-preserving click-to-load embed).`,
          urlDicaLocal: 'Local / direct video file (HTML5 player).',
          legenda: 'Caption',
          legendaPlaceholder: 'Optional caption below the video',
          poster: 'Poster image (optional)',
          posterDica: 'Shown before playing local video files.',
          loop: 'Loop video',
          loopDica: 'Restarts local video automatically when it ends.',
          mudo: 'Start muted',
          mudoDica: 'Starts local video with audio muted.',
          notaEmbed: (label: string) =>
            `${label} embeds always load on click during presentation so no external player or cookies run while editing.`,
        }
      : {
          url: 'URL do vídeo',
          urlPlaceholder: 'https://youtu.be/... ou /api/projetos/...',
          urlDicaVazia: 'Cole um link do YouTube, Vimeo, Dailymotion ou caminho de vídeo local (.mp4/.webm).',
          urlDicaEmbed: (label: string) => `Provedor detectado: ${label} (incorporação com privacidade sob clique).`,
          urlDicaLocal: 'Arquivo de vídeo local / direto (player HTML5).',
          legenda: 'Legenda',
          legendaPlaceholder: 'Legenda opcional abaixo do vídeo',
          poster: 'Imagem de capa / poster (opcional)',
          posterDica: 'Exibida antes de iniciar vídeos locais.',
          loop: 'Repetir vídeo (loop)',
          loopDica: 'Reinicia vídeos locais automaticamente ao terminar.',
          mudo: 'Iniciar silenciado (mudo)',
          mudoDica: 'Inicia vídeos locais sem áudio.',
          notaEmbed: (label: string) =>
            `Vídeos incorporados (${label}) sempre carregam sob clique na apresentação, evitando cookies ou reprodução indesejada durante a edição.`,
        },
  );

  let selecionador = $state<HTMLInputElement>();
  let operacao = $state<AbortController>();
  let progresso = $state<number>();
  let erroEnvio = $state('');
  let nomeArquivo = $state('');

  onDestroy(() => operacao?.abort());

  async function enviar(evento: Event) {
    const input = evento.currentTarget as HTMLInputElement;
    const arquivo = input.files?.[0];
    input.value = '';
    if (!arquivo || operacao) return;
    erroEnvio = '';
    const extensao = /\.(mp4|webm)$/i.exec(arquivo.name)?.[1]?.toLowerCase();
    const id =
      crypto.randomUUID?.() ??
      Array.from(crypto.getRandomValues(new Uint32Array(4)), (n) => n.toString(16).padStart(8, '0')).join('');
    const nome = `video-${id}.${extensao}`;
    const tipo = tipoDoAsset('videos', nome);
    if (!tipo || !arquivo.size || arquivo.size > LIMITE_VIDEO_PROJETO) {
      erroEnvio = ingles
        ? 'Choose a non-empty MP4 or WebM up to 600 MB.'
        : 'Escolha um vídeo MP4 ou WebM de até 600 MB.';
      return;
    }

    const controle = new AbortController();
    const destino = projeto;
    const navegador = modoArmazenamento.ehNavegador;
    operacao = controle;
    progresso = undefined;
    nomeArquivo = arquivo.name;
    try {
      await salvarAssetProjeto(
        destino,
        'videos',
        nome,
        arquivo.slice(0, arquivo.size, tipo),
        controle.signal,
        navegador
          ? undefined
          : (fracao) => {
              progresso = fracao < 1 ? fracao : undefined;
            },
      );
      if (!controle.signal.aborted && destino === projeto) definirUrl(`videos/${nome}`);
    } catch (erro) {
      if (!controle.signal.aborted) {
        erroEnvio =
          erro instanceof DOMException && erro.name === 'QuotaExceededError'
            ? ingles
              ? 'There is not enough browser storage for this video.'
              : 'Falta espaço no navegador para guardar este vídeo.'
            : erro instanceof Error
              ? erro.message
              : ingles
                ? 'Could not save the video.'
                : 'Não foi possível guardar o vídeo.';
      }
    } finally {
      operacao = undefined;
    }
  }

  function definirUrl(valor: string) {
    atualizar({ url: valor.trim() });
  }

  function definirLegenda(valor: string) {
    if (valor.trim()) atualizar({ legenda: valor });
    else atualizar({}, ['legenda']);
  }

  function definirPoster(valor: string) {
    if (valor.trim()) atualizar({ poster: valor.trim() });
    else atualizar({}, ['poster']);
  }

  function alternarCampo(campo: 'loop' | 'mudo') {
    if (dados[campo]) atualizar({}, [campo]);
    else atualizar({ [campo]: true });
  }
</script>

<div class="video-estudio studio-control-stack">
  {#if ferramenta === 'videoSource' || !ferramenta}
    <div class="studio-control-field">
      <input bind:this={selecionador} type="file" accept=".mp4,.webm,video/mp4,video/webm" hidden onchange={enviar} />
      <div class="studio-control-actions">
        <button type="button" onclick={() => selecionador?.click()} disabled={Boolean(operacao)}>
          <Icon name="image" />{ingles ? 'Upload video' : 'Enviar vídeo'}
        </button>
        {#if operacao && !modoArmazenamento.ehNavegador}
          <button type="button" onclick={() => operacao?.abort()}>{ingles ? 'Cancel' : 'Cancelar'}</button>
        {/if}
      </div>
      {#if operacao}
        <p class="studio-control-note" role="status">{ingles ? 'Saving' : 'Guardando'} {nomeArquivo}</p>
        {#if progresso === undefined}
          <progress aria-label={ingles ? 'Saving video' : 'Guardando vídeo'}></progress>
        {:else}
          <progress max="1" value={progresso} aria-label={ingles ? 'Upload progress' : 'Progresso do envio'}></progress>
        {/if}
      {:else if erroEnvio}
        <p class="studio-control-note" role="alert">{erroEnvio}</p>
      {:else}
        <p class="studio-control-note">{ingles ? 'MP4 or WebM up to 600 MB' : 'MP4 ou WebM de até 600 MB'}</p>
      {/if}
    </div>

    <div class="studio-control-field">
      <label for="video-studio-url"><b>{palavras.url}</b></label>
      <input
        id="video-studio-url"
        type="url"
        value={dados.url}
        disabled={Boolean(operacao)}
        placeholder={palavras.urlPlaceholder}
        oninput={(e) => definirUrl(e.currentTarget.value)}
      />
      <p class="studio-control-note">
        {#if !dados.url.trim()}
          {palavras.urlDicaVazia}
        {:else if embed}
          {palavras.urlDicaEmbed(embed.label)}
        {:else}
          {palavras.urlDicaLocal}
        {/if}
      </p>
    </div>

    <div class="studio-control-field">
      <label for="video-studio-caption"><b>{palavras.legenda}</b></label>
      <input
        id="video-studio-caption"
        type="text"
        value={dados.legenda ?? ''}
        placeholder={palavras.legendaPlaceholder}
        oninput={(e) => definirLegenda(e.currentTarget.value)}
      />
    </div>

    {#if !embed}
      <SettingsDisclosure
        title={palavras.poster}
        summary={dados.poster ? (ingles ? 'Configured' : 'Configurada') : ingles ? 'Optional' : 'Opcional'}
      >
        <div class="studio-control-field">
          <label for="video-studio-poster"><b>{palavras.poster}</b></label>
          <input
            id="video-studio-poster"
            type="text"
            value={dados.poster ?? ''}
            placeholder="/api/projetos/.../imagens/capa.webp"
            oninput={(e) => definirPoster(e.currentTarget.value)}
          />
          <p class="studio-control-note">{palavras.posterDica}</p>
        </div>
      </SettingsDisclosure>
    {/if}
  {:else if ferramenta === 'videoPlayback'}
    <div class="video-switches">
      <div class="settings-row studio-switch-row video-switch-row">
        <div>
          <label for="video-sw-loop"><b>{palavras.loop}</b></label>
          <p>{palavras.loopDica}</p>
        </div>
        <button
          id="video-sw-loop"
          type="button"
          class="settings-switch studio-settings-switch"
          role="switch"
          aria-label={palavras.loop}
          aria-checked={Boolean(dados.loop)}
          disabled={Boolean(embed)}
          onclick={() => alternarCampo('loop')}
        >
          <span></span>
        </button>
      </div>

      <div class="settings-row studio-switch-row video-switch-row">
        <div>
          <label for="video-sw-mudo"><b>{palavras.mudo}</b></label>
          <p>{palavras.mudoDica}</p>
        </div>
        <button
          id="video-sw-mudo"
          type="button"
          class="settings-switch studio-settings-switch"
          role="switch"
          aria-label={palavras.mudo}
          aria-checked={Boolean(dados.mudo)}
          disabled={Boolean(embed)}
          onclick={() => alternarCampo('mudo')}
        >
          <span></span>
        </button>
      </div>
    </div>

    {#if embed}
      <p class="studio-control-note">{palavras.notaEmbed(embed.label)}</p>
    {/if}
  {/if}
</div>

<style>
  progress {
    width: 100%;
  }

  .video-estudio {
    padding-top: 8px;
  }

  .video-switches {
    display: flex;
    flex-direction: column;
  }

  .video-switch-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
  }

  .video-switch-row label {
    cursor: pointer;
    color: var(--ink);
  }

  .video-switch-row p {
    margin: 2px 0 0;
    color: var(--muted);
    font-size: var(--font-size-md);
  }
</style>
