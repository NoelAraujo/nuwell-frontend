<script lang="ts">
  import { tick } from 'svelte';
  import { skeleton } from '../actions/skeleton';
  import { slugDoTitulo } from '../deck/projetos';
  import { listarProjetosComConfig } from '../projetos/api';
  import { autossave } from '../projetos/autossave.svelte';
  import { pastaLocal } from '../projetos/pastaLocal.svelte';
  import { editor } from '../state/editor.svelte';
  import { idioma } from '../state/idioma.svelte';
  import Icon from './Icon.svelte';
  import {
    arquivoParaBase64,
    formatarTamanhoArquivo,
    LIMITE_IMPORTACAO,
    LIMITE_IMPORTACAO_MB,
    type PedidoImportacao,
    type PreviaImportacao,
  } from '../importacao/pacote';

  interface Props {
    onopenprojects?: (modo?: 'novo' | 'salvar-como' | 'pasta') => void;
  }

  let { onopenprojects }: Props = $props();

  const label = (pt: string, en: string) => (idioma.atual === 'pt-BR' ? pt : en);

  let dialog: HTMLDialogElement;
  let input: HTMLInputElement;
  let arquivos = $state<File[]>([]);
  let principal = $state('');
  let modoDestino = $state<'novo' | 'substituir'>('novo');
  let nomePastaDestino = $state('');
  let pastaServidor = $state('projetos/');
  let pastaCustomizada = $state(false);
  let mostrarOpcoesAvancadas = $state(false);
  let busy = $state(false);
  let committing = $state(false);
  let dragging = $state(false);
  let error = $state('');
  let preview = $state<PreviaImportacao | null>(null);
  let controller: AbortController | null = null;
  let returnFocus: HTMLElement | null = null;
  const ENDPOINT_IMPORTACAO = '/api/importar/beamer';

  const candidatosTex = $derived(
    arquivos.map((file) => file.webkitRelativePath || file.name).filter((nome) => /\.(?:tex|md|markdown)$/i.test(nome)),
  );

  const temZip = $derived(arquivos.some((file) => /\.zip$/i.test(file.name)));
  const precisaEscolherPrincipal = $derived(candidatosTex.length > 1);
  const totalBytes = $derived(arquivos.reduce((acc, file) => acc + file.size, 0));
  const alvoSubstituicao = $derived(autossave.nome || slugDoTitulo(editor.title));

  const pastaExibida = $derived.by(() => {
    if (pastaLocal.ativa) return pastaLocal.nome;
    if (!pastaCustomizada) return 'projetos/';
    const partes = pastaServidor.replace(/\\/g, '/').split('/').filter(Boolean);
    return partes.length > 2 ? `…/${partes.slice(-2).join('/')}/` : `${pastaServidor}/`;
  });

  export async function open(modoInicial: 'novo' | 'substituir' = 'novo') {
    returnFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    modoDestino = modoInicial;
    error = '';
    mostrarOpcoesAvancadas = false;
    await tick();
    dialog.showModal();
    input?.focus();
    void listarProjetosComConfig()
      .then((info) => {
        pastaServidor = info.pasta;
        pastaCustomizada = info.customizada;
      })
      .catch(() => {});
  }

  async function cancelarPrevia() {
    if (preview) {
      const token = preview.token;
      preview = null;
      await fetch(`${ENDPOINT_IMPORTACAO}/${token}`, { method: 'DELETE' }).catch(() => {});
    }
  }

  function close() {
    if (committing) return;
    controller?.abort();
    controller = null;
    busy = false;
    dragging = false;
    void cancelarPrevia();
    dialog.close();
  }

  async function applyFiles(list: File[]) {
    await cancelarPrevia();
    arquivos = list;
    principal = '';
    nomePastaDestino = '';
    error = '';
  }

  async function select(event: Event) {
    const list = Array.from((event.target as HTMLInputElement).files ?? []);
    await applyFiles(list);
  }

  async function clearSelection() {
    if (busy) return;
    await applyFiles([]);
    if (input) input.value = '';
    input?.focus();
  }

  async function voltarParaSelecao() {
    if (busy) return;
    await cancelarPrevia();
    error = '';
    await tick();
    input?.focus();
  }

  function onDragOver(event: DragEvent) {
    event.preventDefault();
    if (!busy) dragging = true;
  }

  function onDragLeave(event: DragEvent) {
    if (
      event.currentTarget instanceof HTMLElement &&
      event.relatedTarget instanceof Node &&
      event.currentTarget.contains(event.relatedTarget)
    ) {
      return;
    }
    dragging = false;
  }

  async function onDrop(event: DragEvent) {
    event.preventDefault();
    dragging = false;
    if (busy) return;
    const dropped = Array.from(event.dataTransfer?.files ?? []);
    if (dropped.length) await applyFiles(dropped);
  }

  function abrirGerenciadorDePasta() {
    close();
    onopenprojects?.('pasta');
  }

  async function json(response: Response) {
    const data = await response.json();
    if (!response.ok) throw Error(data.erro ?? `HTTP ${response.status}`);
    return data;
  }

  async function prepare(event: SubmitEvent) {
    event.preventDefault();
    if (busy) return;
    if (!arquivos.length) {
      error = label('Selecione os arquivos da apresentação.', 'Select the presentation files.');
      input?.focus();
      return;
    }
    if (totalBytes > LIMITE_IMPORTACAO) {
      error = label(
        `Selecione até ${LIMITE_IMPORTACAO_MB} MB de arquivos.`,
        `Select up to ${LIMITE_IMPORTACAO_MB} MB of files.`,
      );
      return;
    }
    busy = true;
    error = '';
    const request = new AbortController();
    controller = request;
    try {
      const pedido: PedidoImportacao = {
        arquivos: await Promise.all(
          arquivos.map(async (file) => ({
            nome: file.webkitRelativePath || file.name,
            base64: await arquivoParaBase64(file),
          })),
        ),
        ...(principal.trim() && { principal: principal.trim() }),
      };
      const result = await json(
        await fetch(ENDPOINT_IMPORTACAO, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(pedido),
          signal: request.signal,
        }),
      );
      if (!request.signal.aborted) {
        preview = result;
        nomePastaDestino = result.nome;
      }
    } catch (cause) {
      if (!(cause instanceof DOMException && cause.name === 'AbortError')) {
        const mensagem = (cause as Error).message;
        error = mensagem;
        // O backend pede a escolha do .tex principal quando não consegue inferi-lo.
        if (/arquivo principal/i.test(mensagem)) mostrarOpcoesAvancadas = true;
      }
    } finally {
      if (controller === request) {
        busy = false;
        controller = null;
      }
    }
  }

  async function importNow() {
    if (!preview || busy) return;
    busy = true;
    committing = true;
    error = '';
    try {
      const slugCustom = nomePastaDestino.trim() ? slugDoTitulo(nomePastaDestino.trim()) : preview.nome;
      const bodyPayload =
        modoDestino === 'substituir'
          ? { substituir: alvoSubstituicao }
          : slugCustom !== preview.nome
            ? { nomeDestino: slugCustom }
            : undefined;
      const project = await json(
        await fetch(`${ENDPOINT_IMPORTACAO}/${preview.token}`, {
          method: 'POST',
          ...(bodyPayload && {
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify(bodyPayload),
          }),
        }),
      );
      autossave.adotarImportacao(project);
      preview = null;
      dialog.close();
    } catch (cause) {
      error = (cause as Error).message;
    } finally {
      busy = false;
      committing = false;
    }
  }
</script>

<dialog
  bind:this={dialog}
  class="import-dialog"
  aria-labelledby="import-title"
  oncancel={(event) => {
    event.preventDefault();
    close();
  }}
  onclose={() => returnFocus?.isConnected && returnFocus.focus()}
>
  <form class="sheet" onsubmit={prepare} aria-busy={busy}>
    <p class="visually-hidden" role="status">
      {busy
        ? committing
          ? label('Salvando o novo projeto…', 'Saving the new project…')
          : label('Convertendo apresentação…', 'Converting presentation…')
        : preview
          ? label('Conversão pronta para revisão.', 'Conversion ready for review.')
          : ''}
    </p>

    <header class="sheet-header">
      <div>
        <h2 id="import-title">{label('Importar Beamer', 'Import Beamer')}</h2>
        <p class="sheet-subtitle">
          <span>{pastaExibida}</span>
          <button type="button" class="text-link" onclick={abrirGerenciadorDePasta} disabled={busy}>
            {label('Alterar pasta…', 'Change folder…')}
          </button>
        </p>
      </div>
      <button
        type="button"
        class="close-btn"
        onclick={close}
        title={label('Fechar (Esc)', 'Close (Esc)')}
        aria-label={label('Fechar importação', 'Close import')}
        disabled={committing}
      >
        <Icon name="close" />
      </button>
    </header>

    <section class="destination-section" aria-label={label('Destino da importação', 'Import destination')}>
      <div class="section-heading">
        <span class="step-number" aria-hidden="true">1</span>
        <div>
          <h3>{label('Destino', 'Destination')}</h3>
          <p>
            {label(
              'Escolha onde os slides convertidos serão salvos.',
              'Choose where the converted slides will be saved.',
            )}
          </p>
        </div>
      </div>
      <div class="segmented-control" role="group" aria-label={label('Destino da importação', 'Import destination')}>
        <button
          type="button"
          class="segment-btn"
          class:is-active={modoDestino === 'novo'}
          aria-pressed={modoDestino === 'novo'}
          disabled={committing}
          onclick={() => {
            modoDestino = 'novo';
          }}
        >
          <span>{label('Novo projeto', 'New project')}</span>
          <small>{label('Criar uma apresentação separada', 'Create a separate presentation')}</small>
        </button>
        <button
          type="button"
          class="segment-btn"
          class:is-active={modoDestino === 'substituir'}
          aria-pressed={modoDestino === 'substituir'}
          disabled={committing}
          onclick={() => {
            modoDestino = 'substituir';
          }}
        >
          <span>{label('Substituir slides atuais', 'Replace current slides')}</span>
          <small>{label('Usar a apresentação aberta', 'Use the open presentation')}</small>
        </button>
      </div>
    </section>

    <input
      bind:this={input}
      id="beamer-files"
      class="sr-file-input"
      tabindex="-1"
      type="file"
      multiple
      accept=".tex,.bib,.md,.markdown,.zip,.png,.jpg,.jpeg,.svg,.webp,.gif,.avif,.pdf"
      onchange={select}
      disabled={busy}
    />

    {#if !preview}
      <div
        class="drop-surface"
        class:is-dragging={dragging}
        class:has-files={arquivos.length > 0}
        role="region"
        aria-label={label('Seleção de arquivos Beamer', 'Beamer file selection')}
        ondragover={onDragOver}
        ondragleave={onDragLeave}
        ondrop={onDrop}
      >
        {#if arquivos.length === 0}
          <div class="drop-empty">
            <div class="drop-icon"><Icon name="upload" /></div>
            <span class="step-caption">{label('2 · Arquivos da apresentação', '2 · Presentation files')}</span>
            <p class="drop-title">{label('Adicione seu pacote Beamer', 'Add your Beamer package')}</p>
            <p class="drop-hint">
              {label(
                'Solte um ZIP ou arquivos .tex aqui. Inclua também referências e imagens quando necessário.',
                'Drop a ZIP or .tex files here. Include references and images when needed.',
              )}
            </p>
            <button type="button" class="choose-btn" disabled={busy} onclick={() => input?.click()}>
              {label('Escolher arquivos…', 'Choose files…')}
            </button>
          </div>
        {:else}
          <div class="selected-header">
            <div class="selected-summary-wrap">
              <span class="step-caption">{label('2 · Arquivos da apresentação', '2 · Presentation files')}</span>
              <span class="selected-summary">
                {arquivos.length}
                {arquivos.length === 1
                  ? label('arquivo selecionado', 'file selected')
                  : label('arquivos selecionados', 'files selected')} · {formatarTamanhoArquivo(totalBytes)}
              </span>
            </div>
            <div class="selected-actions">
              <button type="button" class="text-link" disabled={busy} onclick={() => input?.click()}>
                {label('Trocar', 'Change')}
              </button>
              <button type="button" class="text-link" onclick={clearSelection} disabled={busy}>
                {label('Limpar', 'Clear')}
              </button>
            </div>
          </div>

          <div class="selected-list" role="list">
            {#each arquivos as file (file.webkitRelativePath || file.name)}
              {@const displayPath = file.webkitRelativePath || file.name}
              <div class="selected-row" role="listitem">
                <span class="selected-name" title={displayPath}>{displayPath}</span>
                <span class="selected-size">{formatarTamanhoArquivo(file.size)}</span>
              </div>
            {/each}
          </div>
        {/if}
      </div>

      {#if precisaEscolherPrincipal || temZip || mostrarOpcoesAvancadas || principal}
        <div class="main-file-section">
          {#if !precisaEscolherPrincipal && !mostrarOpcoesAvancadas && !principal}
            <button
              type="button"
              class="advanced-toggle"
              aria-expanded="false"
              onclick={() => {
                mostrarOpcoesAvancadas = true;
              }}
            >
              <span>{label('Opções avançadas', 'Advanced options')}</span>
              <span class="advanced-detail">
                {label('Especificar arquivo .tex principal', 'Specify the main .tex file')}
              </span>
              <Icon name="chevron-right" />
            </button>
          {:else}
            <div class="advanced-heading">
              <span>{label('Arquivo de entrada', 'Entry file')}</span>
              {#if !precisaEscolherPrincipal}
                <button
                  type="button"
                  class="text-link"
                  onclick={() => {
                    mostrarOpcoesAvancadas = false;
                    principal = '';
                  }}
                >
                  {label('Ocultar', 'Hide')}
                </button>
              {/if}
            </div>
            <label class="field-label" for="beamer-main">
              {label('Arquivo .tex principal', 'Main .tex file')}
              <span>{label('(quando há mais de um .tex)', '(when multiple .tex files exist)')}</span>
            </label>
            {#if candidatosTex.length > 1}
              <div class="tex-chips">
                {#each candidatosTex as texName (texName)}
                  <button
                    type="button"
                    class="tex-chip"
                    class:is-active={principal === texName}
                    onclick={() => {
                      principal = texName;
                    }}
                  >
                    {texName}
                  </button>
                {/each}
              </div>
            {/if}
            <input
              id="beamer-main"
              class="text-input"
              type="text"
              bind:value={principal}
              placeholder="main.tex"
              autocomplete="off"
              spellcheck="false"
              disabled={busy}
            />
          {/if}
        </div>
      {:else}
        <input id="beamer-main" type="hidden" bind:value={principal} />
      {/if}
    {:else}
      <section class="import-preview" aria-live="polite" use:skeleton={busy && 'content'}>
        <div class="section-heading preview-step-heading">
          <span class="step-number" aria-hidden="true">3</span>
          <div>
            <h3>{label('Revisar conversão', 'Review conversion')}</h3>
            <p>
              {label('Confira o resultado e escolha como continuar.', 'Review the result and choose how to continue.')}
            </p>
          </div>
        </div>
        <div class="preview-card">
          <div class="preview-head">
            <h3>{preview.titulo}</h3>
            <span class="slide-pill">{preview.slides} {preview.slides === 1 ? 'slide' : 'slides'}</span>
          </div>

          {#if modoDestino === 'substituir'}
            <p class="preview-destination">
              {label('Substituirá os slides atuais em', 'Will replace current slides in')}
              <code>{alvoSubstituicao}</code>
            </p>
          {:else}
            <div class="folder-field">
              <label for="beamer-folder-name">{label('Salvar na pasta', 'Save in folder')}</label>
              <input
                id="beamer-folder-name"
                class="text-input"
                type="text"
                maxlength="60"
                bind:value={nomePastaDestino}
                disabled={busy}
                spellcheck="false"
              />
            </div>
          {/if}
        </div>

        {#if preview.diagnosticos.length}
          <details class="notices-accordion">
            <summary>
              <span>{label('Observações da conversão', 'Conversion notes')}</span>
              <span class="notices-badge">{preview.diagnosticos.length}</span>
            </summary>
            <ul>
              <!-- diagnósticos não têm id; a ordem da lista é a identidade -->
              {#each preview.diagnosticos as d, index (index)}
                <li>{d.mensagem}</li>
              {/each}
            </ul>
          </details>
        {/if}
      </section>
    {/if}

    {#if error}
      <p class="alert-box" role="alert">{error}</p>
    {/if}

    <footer class="sheet-footer">
      {#if preview}
        <button type="button" class="secondary-btn" onclick={voltarParaSelecao} disabled={committing}>
          {label('Trocar arquivos', 'Change files')}
        </button>
      {/if}
      <span class="footer-spacer"></span>
      <button type="button" class="secondary-btn" onclick={close} disabled={committing}>
        {label('Cancelar', 'Cancel')}
      </button>
      {#if preview}
        <button type="button" class="primary-btn" disabled={busy} onclick={importNow}>
          {busy
            ? label('Importando…', 'Importing…')
            : modoDestino === 'substituir'
              ? label('Substituir slides', 'Replace slides')
              : label('Importar e abrir', 'Import and open')}
        </button>
      {:else}
        <button type="submit" class="primary-btn" disabled={busy || arquivos.length === 0}>
          {busy ? label('Convertendo…', 'Converting…') : label('Converter e revisar', 'Convert and review')}
        </button>
      {/if}
    </footer>
  </form>
</dialog>

<style>
  .import-dialog {
    width: min(560px, calc(100vw - 32px));
    max-height: calc(100dvh - 32px);
    padding: 0;
    border: 1px solid var(--line);
    border-radius: 16px;
    background: var(--panel);
    color: var(--ink);
    box-shadow: var(--shadow-dialog);
    overflow: hidden;
  }

  .import-dialog::backdrop {
    background: rgba(var(--n-900-rgb), 0.38);
    backdrop-filter: blur(4px);
  }

  .sheet {
    display: flex;
    flex-direction: column;
    gap: 26px;
    max-height: calc(100dvh - 32px);
    padding: 28px;
    box-sizing: border-box;
    overflow-y: auto;
  }

  h2,
  h3,
  p {
    margin: 0;
  }

  .sheet-header {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 16px;
  }

  .sheet-header h2 {
    font-size: 22px;
    font-weight: 700;
    letter-spacing: -0.02em;
    line-height: 1.2;
    color: var(--ink);
  }

  .sheet-subtitle {
    display: flex;
    align-items: center;
    gap: 8px;
    margin-top: 4px;
    font-size: 12px;
    color: var(--muted);
    flex-wrap: wrap;
  }

  .close-btn {
    display: grid;
    place-items: center;
    width: 36px;
    min-width: 36px;
    height: 36px;
    min-height: 36px;
    padding: 0;
    border: 0;
    border-radius: 6px;
    background: transparent;
    color: var(--muted);
    font-size: 13px;
    transition:
      transform 100ms ease-out,
      background-color 120ms ease;
  }

  .close-btn :global(svg) {
    width: 17px;
    height: 17px;
  }

  .close-btn:hover:not(:disabled) {
    background: var(--surface-hover);
    color: var(--ink);
  }

  .close-btn:active:not(:disabled) {
    transform: scale(0.95);
  }

  .segmented-control {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 10px;
  }

  .destination-section {
    display: flex;
    flex-direction: column;
    gap: 12px;
    padding-bottom: 19px;
    border-bottom: 1px solid var(--line-soft);
  }

  .segment-btn {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    justify-content: center;
    gap: 5px;
    min-height: 68px;
    padding: 11px 14px;
    border: 1px solid var(--line);
    border-radius: 8px;
    background: var(--surface-sunken);
    color: var(--muted);
    text-align: left;
    font-size: 13px;
    font-weight: 600;
    transition:
      border-color 140ms ease,
      background-color 140ms ease,
      color 140ms ease,
      transform 100ms ease-out;
  }

  .segment-btn:hover:not(:disabled):not(.is-active) {
    border-color: var(--line-strong);
    color: var(--ink);
    background: var(--panel);
  }

  .segment-btn.is-active {
    border-color: var(--accent);
    background: var(--panel);
    color: var(--ink);
    box-shadow: inset 0 0 0 1px var(--accent);
  }

  .segment-btn small {
    color: var(--muted);
    font-size: 11.5px;
    font-weight: 400;
    line-height: 1.35;
  }

  .segment-btn:active:not(:disabled) {
    transform: scale(0.98);
  }

  .sr-file-input {
    position: absolute;
    width: 1px;
    height: 1px;
    padding: 0;
    margin: -1px;
    overflow: hidden;
    clip: rect(0, 0, 0, 0);
    white-space: nowrap;
    border: 0;
  }

  .drop-surface {
    display: flex;
    flex-direction: column;
    border: 1px dashed var(--line-strong);
    border-radius: 9px;
    background: var(--surface-sunken);
    transition:
      border-color 150ms ease,
      background-color 150ms ease;
  }

  .drop-surface.has-files {
    border-style: solid;
    border-color: var(--line);
  }

  .drop-surface.is-dragging {
    border-style: solid;
    border-color: var(--accent);
    background: var(--selected);
  }

  .drop-empty {
    display: flex;
    flex-direction: column;
    align-items: center;
    text-align: center;
    padding: 32px 24px;
  }

  .drop-icon {
    display: grid;
    place-items: center;
    width: 38px;
    height: 38px;
    margin-bottom: 14px;
    border-radius: 9px;
    background: var(--selected);
    color: var(--accent);
  }

  .drop-title {
    font-size: 15px;
    font-weight: 600;
    color: var(--ink);
  }

  .drop-hint {
    max-width: 340px;
    margin-top: 6px;
    font-size: 12.5px;
    line-height: 1.5;
    color: var(--muted);
  }

  .step-caption {
    display: block;
    margin-bottom: 6px;
    color: var(--muted);
    font-size: 12px;
    font-weight: 600;
  }

  .choose-btn {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    height: 44px;
    margin-top: 14px;
    padding: 0 14px;
    border: 1px solid var(--line-strong);
    border-radius: 8px;
    background: var(--panel);
    color: var(--ink);
    font-size: 13px;
    font-weight: 600;
    cursor: pointer;
    user-select: none;
    transition:
      transform 100ms ease-out,
      border-color 120ms ease;
  }

  .choose-btn:hover:not(.is-disabled) {
    border-color: var(--accent);
  }

  .choose-btn:active:not(.is-disabled) {
    transform: scale(0.97);
  }

  .selected-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    padding: 14px 16px;
    border-bottom: 1px solid var(--line-soft);
  }

  .selected-summary {
    font-size: 12.5px;
    font-weight: 600;
    color: var(--ink);
    font-variant-numeric: tabular-nums;
  }

  .selected-summary-wrap {
    min-width: 0;
  }

  .selected-actions {
    display: flex;
    align-items: center;
    gap: 12px;
  }

  .selected-list {
    display: flex;
    flex-direction: column;
    max-height: 180px;
    overflow-y: auto;
    padding: 6px;
  }

  .selected-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    padding: 7px 10px;
    border-radius: 6px;
  }

  .selected-row:hover {
    background: var(--panel);
  }

  .selected-name {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-size: 12.5px;
    color: var(--ink);
  }

  .selected-size {
    flex: none;
    font-size: 11.5px;
    color: var(--muted);
    font-variant-numeric: tabular-nums;
  }

  .text-link {
    height: auto;
    min-height: 0;
    padding: 0;
    border: 0;
    background: none;
    color: var(--accent);
    font: inherit;
    font-size: 12px;
    font-weight: 500;
    cursor: pointer;
  }

  .text-link:hover:not(:disabled) {
    background: none;
    text-decoration: underline;
  }

  .main-file-section {
    display: flex;
    flex-direction: column;
    gap: 10px;
    padding: 2px 2px 0;
  }

  .advanced-toggle {
    display: flex;
    align-items: center;
    gap: 8px;
    width: 100%;
    min-height: 44px;
    padding: 8px 11px;
    border: 1px solid var(--line);
    border-radius: 8px;
    background: var(--panel);
    color: var(--ink);
    text-align: left;
    font: inherit;
    font-size: 12.5px;
    font-weight: 600;
  }

  .advanced-toggle:hover {
    border-color: var(--line-strong);
    background: var(--surface-hover);
  }

  .advanced-detail {
    flex: 1;
    color: var(--muted);
    font-size: 11.5px;
    font-weight: 400;
  }

  .advanced-toggle :global(svg) {
    width: 14px;
    height: 14px;
    color: var(--muted);
  }

  .advanced-heading {
    display: flex;
    justify-content: space-between;
    align-items: center;
    font-size: 12px;
    font-weight: 650;
    color: var(--ink);
  }

  .field-label {
    display: flex;
    align-items: baseline;
    gap: 6px;
    font-size: 12px;
    font-weight: 600;
    color: var(--ink);
  }

  .field-label span {
    font-size: 11.5px;
    font-weight: 400;
    color: var(--muted);
  }

  .tex-chips {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }

  .tex-chip {
    height: 26px;
    min-height: 26px;
    padding: 0 10px;
    border: 1px solid var(--line);
    border-radius: 999px;
    background: var(--surface-sunken);
    font-size: 11.5px;
  }

  .tex-chip.is-active {
    border-color: var(--accent);
    background: var(--selected);
    color: var(--accent);
    font-weight: 600;
  }

  .text-input {
    width: 100%;
    height: 44px;
    padding: 0 11px;
    border: 1px solid var(--line-strong);
    border-radius: 8px;
    background: var(--panel);
    color: var(--ink);
    font: inherit;
    font-size: 13px;
    box-sizing: border-box;
  }

  .text-input:focus-visible {
    border-color: var(--accent);
    outline: 2px solid var(--accent);
    outline-offset: 1px;
  }

  .import-preview {
    display: flex;
    flex-direction: column;
    gap: 16px;
  }

  .section-heading {
    display: flex;
    align-items: center;
    gap: 11px;
  }

  .section-heading h3 {
    font-size: 13px;
    font-weight: 650;
    line-height: 1.3;
    color: var(--ink);
  }

  .section-heading p {
    margin-top: 3px;
    font-size: 11.5px;
    line-height: 1.4;
    color: var(--muted);
  }

  .step-number {
    display: grid;
    place-items: center;
    flex: none;
    width: 25px;
    height: 25px;
    border: 1px solid var(--line);
    border-radius: 50%;
    background: var(--surface-sunken);
    color: var(--muted);
    font-size: 11px;
    font-weight: 700;
    font-variant-numeric: tabular-nums;
  }

  .preview-step-heading .step-number {
    border-color: var(--accent);
    background: var(--selected);
    color: var(--accent);
  }

  .preview-card {
    display: flex;
    flex-direction: column;
    gap: 12px;
    padding: 16px;
    border: 1px solid var(--line);
    border-radius: 10px;
    background: var(--surface-sunken);
  }

  .preview-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
  }

  .preview-head h3 {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-size: 15px;
    font-weight: 700;
    letter-spacing: -0.01em;
    color: var(--ink);
  }

  .slide-pill {
    flex: none;
    padding: 2px 8px;
    border-radius: 999px;
    background: var(--selected);
    color: var(--accent);
    font-size: 11px;
    font-weight: 700;
    font-variant-numeric: tabular-nums;
  }

  .preview-destination {
    font-size: 12.5px;
    color: var(--muted);
  }

  .preview-destination code {
    padding: 2px 6px;
    border-radius: 4px;
    background: var(--panel);
    color: var(--ink);
    font-size: 12px;
  }

  .folder-field {
    display: flex;
    flex-direction: column;
    gap: 5px;
  }

  .folder-field label {
    font-size: 11.5px;
    font-weight: 600;
    color: var(--muted);
  }

  .notices-accordion {
    border: 1px solid var(--line);
    border-radius: 8px;
    background: var(--panel);
    overflow: hidden;
  }

  .notices-accordion summary {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 10px 14px;
    cursor: pointer;
    list-style: none;
    font-size: 12.5px;
    font-weight: 600;
    color: var(--muted);
    user-select: none;
  }

  .notices-accordion summary::-webkit-details-marker {
    display: none;
  }

  .notices-accordion summary:hover {
    color: var(--ink);
    background: var(--surface-sunken);
  }

  .notices-badge {
    padding: 1px 7px;
    border-radius: 999px;
    background: var(--surface-hover);
    font-size: 11px;
    font-variant-numeric: tabular-nums;
  }

  .notices-accordion ul {
    margin: 0;
    padding: 4px 16px 12px 30px;
    max-height: 140px;
    overflow-y: auto;
    border-top: 1px solid var(--line-soft);
    font-size: 12px;
    line-height: 1.5;
    color: var(--muted);
  }

  .notices-accordion li + li {
    margin-top: 4px;
  }

  .alert-box {
    padding: 10px 12px;
    border: 1px solid var(--danger-line);
    border-radius: 8px;
    background: var(--danger-soft);
    color: var(--danger);
    font-size: 12.5px;
    line-height: 1.45;
  }

  .sheet-footer {
    display: flex;
    align-items: center;
    gap: 9px;
    padding-top: 6px;
    border-top: 1px solid var(--line-soft);
  }

  .footer-spacer {
    flex: 1;
  }

  .secondary-btn,
  .primary-btn {
    height: 40px;
    min-height: 40px;
    padding: 0 17px;
    border-radius: 7px;
    font-size: 12.5px;
    font-weight: 600;
    transition:
      transform 100ms ease-out,
      background-color 120ms ease;
  }

  .secondary-btn:focus-visible,
  .primary-btn:focus-visible,
  .advanced-toggle:focus-visible,
  .text-link:focus-visible,
  .tex-chip:focus-visible,
  .choose-btn:focus-visible,
  .close-btn:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
  }

  .secondary-btn {
    border: 1px solid var(--line-strong);
    background: var(--panel);
    color: var(--ink);
  }

  .secondary-btn:hover:not(:disabled) {
    background: var(--surface-hover);
  }

  .primary-btn {
    border: 1px solid var(--accent);
    background: var(--accent);
    color: var(--ink-inverse);
    font-weight: 700;
  }

  .primary-btn:hover:not(:disabled) {
    background: var(--accent-hover);
    border-color: var(--accent-hover);
  }

  .secondary-btn:active:not(:disabled),
  .primary-btn:active:not(:disabled) {
    transform: scale(0.97);
  }

  @media (max-width: 520px) {
    .sheet {
      gap: 22px;
      padding: 22px 18px;
    }

    .segmented-control {
      grid-template-columns: 1fr;
      gap: 8px;
    }

    .segment-btn {
      min-height: 56px;
    }

    .drop-empty {
      padding: 24px 16px;
    }

    .sheet-footer {
      flex-wrap: wrap;
    }

    .sheet-footer .footer-spacer {
      display: none;
    }

    .sheet-footer > :not(.footer-spacer) {
      flex: 1 1 auto;
    }

    .selected-header {
      align-items: flex-start;
    }

    .selected-actions {
      gap: 8px;
    }

    .sheet-footer .secondary-btn:first-child:nth-last-child(4) {
      flex: 1 0 100%;
    }

    .sheet-footer .secondary-btn,
    .sheet-footer .primary-btn {
      flex: 1;
      padding: 0 10px;
      white-space: nowrap;
    }
  }
</style>
