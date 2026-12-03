<script lang="ts">
  import { onMount } from 'svelte';
  import Icon from '../../components/Icon.svelte';
  import { execucaoCodigo } from '../../state/execucaoCodigo.svelte';
  import { idioma } from '../../state/idioma.svelte';
  import {
    DISTROS_OFICIAIS,
    baixarDistroOficial,
    formatarBytes,
    obterDistroLocalMeta,
    removerDistroLocal,
    salvarDistroDeArquivo,
    type DistroOficialId,
    type ProgressoDownloadDistro,
    type UnkernelDistroMeta,
  } from './execucao/unkernelDistroStore';
  import { limparCacheUnkernel } from './execucao/unkernelRuntime';

  let {
    compacto = false,
    onpronto,
  }: {
    compacto?: boolean;
    onpronto?: () => void;
  } = $props();

  let metaLocal = $state<UnkernelDistroMeta | null>(null);
  let baixandoId = $state<DistroOficialId | null>(null);
  let importando = $state(false);
  let progresso = $state<ProgressoDownloadDistro | null>(null);
  let erro = $state<string | null>(null);
  let inputArquivoEl = $state<HTMLInputElement | null>(null);
  let controller: AbortController | null = null;

  const URL_IMAGEM_COMPILADORES = '/api/unkernel/distros/nuwell-compilers.erofs';
  const usandoStreamingCompiladores = $derived(execucaoCodigo.unkernelDistroUrl === URL_IMAGEM_COMPILADORES);
  const ocupado = $derived(baixandoId !== null || importando);
  const porcentagem = $derived.by(() => {
    if (!progresso || !progresso.total || progresso.total <= 0) return null;
    return Math.min(100, Math.round((progresso.carregado / progresso.total) * 100));
  });
  const pt = $derived(idioma.atual === 'pt-BR');

  async function ativarStreamingCompiladores() {
    if (ocupado) return;
    erro = null;
    if (!execucaoCodigo.unkernelAtivo) {
      execucaoCodigo.setUnkernelAtivo(true);
    }
    execucaoCodigo.setUnkernelDistroUrl(URL_IMAGEM_COMPILADORES);
    await limparCacheUnkernel();
    onpronto?.();
  }

  async function desativarStreaming() {
    if (ocupado) return;
    execucaoCodigo.setUnkernelDistroUrl('');
    await limparCacheUnkernel();
  }

  onMount(() => {
    void carregarMeta();
    return () => {
      controller?.abort();
      controller = null;
    };
  });

  async function carregarMeta() {
    metaLocal = await obterDistroLocalMeta();
  }

  async function baixar(id: DistroOficialId) {
    if (ocupado) return;
    erro = null;
    baixandoId = id;
    progresso = { carregado: 0, total: null };
    controller = new AbortController();
    try {
      if (!execucaoCodigo.unkernelAtivo) {
        execucaoCodigo.setUnkernelAtivo(true);
      }
      const meta = await baixarDistroOficial(
        id,
        (p) => {
          progresso = p;
        },
        controller.signal,
      );
      await limparCacheUnkernel();
      metaLocal = meta;
      onpronto?.();
    } catch (e) {
      if (controller.signal.aborted) {
        erro = null;
      } else {
        erro = e instanceof Error ? e.message : String(e);
      }
    } finally {
      baixandoId = null;
      progresso = null;
      controller = null;
    }
  }

  function cancelarDownload() {
    controller?.abort();
  }

  async function aoEscolherArquivo(evento: Event) {
    const input = evento.currentTarget as HTMLInputElement;
    const arquivo = input.files?.[0];
    input.value = '';
    if (!arquivo || ocupado) return;
    erro = null;
    importando = true;
    try {
      if (!execucaoCodigo.unkernelAtivo) {
        execucaoCodigo.setUnkernelAtivo(true);
      }
      const meta = await salvarDistroDeArquivo(arquivo);
      await limparCacheUnkernel();
      metaLocal = meta;
      onpronto?.();
    } catch (e) {
      erro = e instanceof Error ? e.message : String(e);
    } finally {
      importando = false;
    }
  }

  async function remover() {
    if (ocupado) return;
    erro = null;
    try {
      await removerDistroLocal();
      await limparCacheUnkernel();
      metaLocal = null;
    } catch (e) {
      erro = e instanceof Error ? e.message : String(e);
    }
  }
</script>

<div class="unkernel-distro-card" class:is-compacto={compacto}>
  <div class="unkernel-distro-head">
    <strong>
      {pt ? 'Imagem Linux ARM64 (.erofs) no navegador' : 'In-browser ARM64 Linux image (.erofs)'}
    </strong>
    <p>
      {pt
        ? 'Baixe uma imagem oficial em 1 clique — ela fica salva no navegador (IndexedDB) e funciona offline.'
        : 'Download an official image in 1 click — cached locally in your browser (IndexedDB) for offline use.'}
    </p>
  </div>

  {#if usandoStreamingCompiladores}
    <div class="unkernel-distro-status" role="status">
      <div class="unkernel-distro-status-info">
        <span class="unkernel-distro-badge">
          <Icon name="check" />
          <span>{pt ? 'Streaming sob demanda' : 'On-demand streaming'}</span>
        </span>
        <span class="unkernel-distro-name">nuwell-compilers.erofs</span>
        <span class="unkernel-distro-size">
          {pt ? 'C/C++, Go, Rust, Java, C#, Ruby, PHP, R, Fortran, Octave, Julia' : 'All compilers via HTTP Range'}
        </span>
      </div>
      <button type="button" class="unkernel-distro-remove" onclick={desativarStreaming} disabled={ocupado}>
        <Icon name="close" />
        <span>{pt ? 'Desativar' : 'Disable'}</span>
      </button>
    </div>
  {:else if metaLocal && execucaoCodigo.unkernelDistroUrl.startsWith('idb://')}
    <div class="unkernel-distro-status" role="status">
      <div class="unkernel-distro-status-info">
        <span class="unkernel-distro-badge">
          <Icon name="check" />
          <span>{pt ? 'Pronto offline' : 'Ready offline'}</span>
        </span>
        <span class="unkernel-distro-name">{metaLocal.nome}</span>
        <span class="unkernel-distro-size">{formatarBytes(metaLocal.tamanhoBytes)}</span>
      </div>
      <button type="button" class="unkernel-distro-remove" onclick={remover} disabled={ocupado}>
        <Icon name="trash" />
        <span>{pt ? 'Remover' : 'Remove'}</span>
      </button>
    </div>
  {/if}

  {#if baixandoId !== null && progresso}
    <div class="unkernel-distro-progress" role="status" aria-live="polite">
      <div class="unkernel-distro-progress-meta">
        <span>
          {pt ? 'Baixando' : 'Downloading'}
          {baixandoId}.erofs…
          {#if progresso.total}
            {formatarBytes(progresso.carregado)} / {formatarBytes(progresso.total)}
            ({porcentagem}%)
          {:else}
            {formatarBytes(progresso.carregado)}
          {/if}
        </span>
        <button type="button" class="unkernel-distro-cancel" onclick={cancelarDownload}>
          {pt ? 'Cancelar' : 'Cancel'}
        </button>
      </div>
      <div class="unkernel-distro-bar" aria-hidden="true">
        <div
          class="unkernel-distro-bar-fill"
          class:is-indeterminate={porcentagem === null}
          style={porcentagem !== null ? `width: ${porcentagem}%` : undefined}
        ></div>
      </div>
    </div>
  {/if}

  <div class="unkernel-distro-actions">
    <button
      type="button"
      class="unkernel-distro-btn"
      class:is-primary={!usandoStreamingCompiladores}
      disabled={ocupado}
      title={pt
        ? 'Usa a imagem completa do Nuwell sob demanda (HTTP Range) sem baixar o arquivo inteiro.'
        : 'Uses the full Nuwell compiler image on demand (HTTP Range) without downloading the full file.'}
      onclick={ativarStreamingCompiladores}
    >
      <Icon name="play" />
      <span>
        {pt ? 'Usar todos os compiladores (online)' : 'Use all compilers (online)'}
      </span>
    </button>

    {#each DISTROS_OFICIAIS as distro (distro.id)}
      <button
        type="button"
        class="unkernel-distro-btn"
        disabled={ocupado}
        title={pt ? distro.descricaoPt : distro.descricaoEn}
        onclick={() => baixar(distro.id)}
      >
        <Icon name="download" />
        <span>
          {pt
            ? `Baixar ${distro.id === 'alpine' ? 'Alpine' : 'Debian'}`
            : `Download ${distro.id === 'alpine' ? 'Alpine' : 'Debian'}`}
          <small>({distro.tamanhoAproximado})</small>
        </span>
      </button>
    {/each}

    <button type="button" class="unkernel-distro-btn" disabled={ocupado} onclick={() => inputArquivoEl?.click()}>
      <Icon name="upload" />
      <span>
        {importando ? (pt ? 'Salvando…' : 'Saving…') : pt ? 'Carregar .erofs do PC…' : 'Load .erofs from disk…'}
      </span>
    </button>

    <input
      bind:this={inputArquivoEl}
      type="file"
      accept=".erofs,.ext4,application/octet-stream"
      class="unkernel-distro-file-input"
      onchange={aoEscolherArquivo}
    />
  </div>

  {#if erro}
    <p class="unkernel-distro-error" role="alert">{erro}</p>
  {/if}
</div>

<style>
  .unkernel-distro-card {
    display: flex;
    flex-direction: column;
    gap: 10px;
    padding: 12px 14px;
    border: 1px solid var(--line, var(--border));
    border-radius: var(--radius-md, 10px);
    background: var(--surface-sunken, rgba(127, 127, 127, 0.06));
  }
  .unkernel-distro-card.is-compacto {
    margin-top: 8px;
    padding: 10px 12px;
  }

  .unkernel-distro-head strong {
    display: block;
    font-size: 0.86rem;
    font-weight: 600;
    color: var(--ink);
  }
  .unkernel-distro-head p {
    margin: 3px 0 0;
    font-size: 0.78rem;
    line-height: 1.4;
    color: var(--muted, var(--ink-muted));
  }

  .unkernel-distro-status {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    flex-wrap: wrap;
    padding: 7px 10px;
    border-radius: 8px;
    background: color-mix(in srgb, var(--accent, #2563eb) 10%, transparent);
    border: 1px solid color-mix(in srgb, var(--accent, #2563eb) 28%, transparent);
  }
  .unkernel-distro-status-info {
    display: flex;
    align-items: center;
    gap: 8px;
    flex-wrap: wrap;
    font-size: 0.78rem;
  }
  .unkernel-distro-badge {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    font-weight: 600;
    color: var(--accent, #2563eb);
  }
  .unkernel-distro-badge :global(svg) {
    width: 14px;
    height: 14px;
  }
  .unkernel-distro-name {
    font-family: var(--font-mono, ui-monospace, monospace);
    font-weight: 600;
    color: var(--ink);
  }
  .unkernel-distro-size {
    color: var(--muted, var(--ink-muted));
  }

  .unkernel-distro-remove,
  .unkernel-distro-cancel {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    padding: 4px 8px;
    border-radius: 6px;
    border: 1px solid var(--line, var(--border));
    background: var(--panel);
    color: var(--ink);
    font-size: 0.75rem;
    cursor: pointer;
  }
  .unkernel-distro-remove :global(svg) {
    width: 13px;
    height: 13px;
  }
  .unkernel-distro-remove:hover:not(:disabled),
  .unkernel-distro-cancel:hover:not(:disabled) {
    border-color: var(--danger, #dc2626);
    color: var(--danger, #dc2626);
  }

  .unkernel-distro-progress {
    display: flex;
    flex-direction: column;
    gap: 6px;
  }
  .unkernel-distro-progress-meta {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    font-size: 0.76rem;
    color: var(--ink);
  }
  .unkernel-distro-bar {
    height: 6px;
    border-radius: 999px;
    background: color-mix(in srgb, var(--ink) 12%, transparent);
    overflow: hidden;
  }
  .unkernel-distro-bar-fill {
    height: 100%;
    border-radius: 999px;
    background: var(--accent, #2563eb);
    transition: width 120ms linear;
  }
  .unkernel-distro-bar-fill.is-indeterminate {
    width: 35%;
    animation: unkernel-bar-slide 1.2s ease-in-out infinite;
  }
  @keyframes unkernel-bar-slide {
    0% {
      transform: translateX(-100%);
    }
    100% {
      transform: translateX(300%);
    }
  }

  .unkernel-distro-actions {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
  }
  .unkernel-distro-btn {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    padding: 7px 11px;
    border-radius: 8px;
    border: 1px solid var(--line, var(--border));
    background: var(--panel);
    color: var(--ink);
    font-size: 0.78rem;
    font-weight: 500;
    cursor: pointer;
    transition:
      border-color 120ms ease,
      background 120ms ease;
  }
  .unkernel-distro-btn :global(svg) {
    width: 14px;
    height: 14px;
    flex-shrink: 0;
  }
  .unkernel-distro-btn small {
    opacity: 0.75;
    font-weight: 400;
  }
  .unkernel-distro-btn:hover:not(:disabled) {
    border-color: var(--accent, #2563eb);
  }
  .unkernel-distro-btn.is-primary {
    background: var(--accent, #2563eb);
    border-color: var(--accent, #2563eb);
    color: #fff;
  }
  .unkernel-distro-btn.is-primary:hover:not(:disabled) {
    filter: brightness(1.06);
  }
  .unkernel-distro-btn:disabled {
    opacity: 0.55;
    cursor: not-allowed;
  }

  .unkernel-distro-file-input {
    display: none;
  }

  .unkernel-distro-error {
    margin: 0;
    padding: 7px 10px;
    border-radius: 7px;
    background: color-mix(in srgb, var(--danger, #dc2626) 12%, transparent);
    border: 1px solid color-mix(in srgb, var(--danger, #dc2626) 35%, transparent);
    color: var(--danger, #dc2626);
    font-size: 0.76rem;
    line-height: 1.4;
  }
</style>
