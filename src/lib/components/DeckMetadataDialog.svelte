<script lang="ts">
  import { tick } from 'svelte';
  import Icon from './Icon.svelte';
  import { editor } from '../state/editor.svelte';
  import { idioma } from '../state/idioma.svelte';
  import type { Deck } from '../deck/ndjson';

  const label = (pt: string, en: string) => (idioma.atual === 'pt-BR' ? pt : en);
  type ReferenceDraft = { id: number; key: string; value: string };
  let dialog: HTMLDialogElement;
  let titleDraft = $state('');
  let author = $state('');
  let institution = $state('');
  let date = $state('');
  let subject = $state('');
  let language = $state('');
  let references = $state<ReferenceDraft[]>([]);
  let additionalDetailsOpen = $state(false);
  let nextReferenceId = 0;
  let error = $state('');
  let returnFocus: HTMLElement | null = null;

  export async function open() {
    // Reabrir com a janela aberta (clique duplo durante o carregamento) não pode zerar os rascunhos.
    if (dialog?.open) {
      focusTitle();
      return;
    }
    returnFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const current = editor.metadados ?? {};
    titleDraft = editor.title;
    author = current.autor ?? '';
    institution = current.instituicao ?? '';
    date = current.data ?? '';
    subject = current.assunto ?? '';
    language = current.idioma ?? '';
    references = Object.entries(current.referencias ?? {}).map(([key, value]) => ({
      id: nextReferenceId++,
      key,
      value,
    }));
    additionalDetailsOpen = Boolean(
      current.data || current.idioma || current.assunto || Object.keys(current.referencias ?? {}).length,
    );
    error = '';
    await tick();
    dialog.showModal();
    focusTitle();
  }

  function focusTitle() {
    dialog.querySelector<HTMLInputElement>('#deck-metadata-title')?.focus();
  }

  function close() {
    dialog.close();
  }

  function addReference() {
    const reference: ReferenceDraft = { id: nextReferenceId++, key: '', value: '' };
    references = [...references, reference];
    tick().then(() => dialog.querySelector<HTMLInputElement>(`[data-reference-key="${reference.id}"]`)?.focus());
  }

  function removeReference(id: number) {
    references = references.filter((item) => item.id !== id);
  }

  function save(event: SubmitEvent) {
    event.preventDefault();
    const refs: Record<string, string> = {};
    for (const reference of references) {
      const key = reference.key.trim();
      const value = reference.value.trim();
      if (!key && !value) continue;
      if (!key || !value) {
        error = label(
          'Preencha a chave e o conteúdo de cada referência.',
          'Enter both the key and content for each reference.',
        );
        (
          dialog.querySelector<HTMLInputElement>(`[data-reference-key="${reference.id}"]`) ??
          dialog.querySelector<HTMLInputElement>(`[data-reference-value="${reference.id}"]`)
        )?.focus();
        return;
      }
      if (Object.hasOwn(refs, key)) {
        error = label(`A chave “${key}” aparece mais de uma vez.`, `The key “${key}” appears more than once.`);
        dialog.querySelector<HTMLInputElement>(`[data-reference-key="${reference.id}"]`)?.focus();
        return;
      }
      refs[key] = value;
    }
    const metadata: NonNullable<Deck['metadados']> = {
      ...(author.trim() && { autor: author.trim() }),
      ...(institution.trim() && { instituicao: institution.trim() }),
      ...(date.trim() && { data: date.trim() }),
      ...(subject.trim() && { assunto: subject.trim() }),
      ...(language.trim() && { idioma: language.trim() }),
      ...(Object.keys(refs).length && { referencias: refs }),
    };
    const result = editor.updateDeckMetadata(titleDraft, metadata);
    if (!result.ok) {
      error = result.erro;
      focusTitle();
      return;
    }
    close();
  }
</script>

<dialog
  bind:this={dialog}
  class="deck-metadata-dialog"
  aria-labelledby="deck-metadata-heading"
  oncancel={(event) => {
    event.preventDefault();
    close();
  }}
  onclose={() => returnFocus?.isConnected && returnFocus.focus()}
>
  <form class="metadata-form" onsubmit={save}>
    <header class="metadata-header">
      <div>
        <h2 id="deck-metadata-heading">{label('Título e metadados', 'Title and metadata')}</h2>
        <p>
          {label(
            'Organize as informações que acompanham esta apresentação',
            'Manage the information saved with this presentation',
          )}
        </p>
      </div>
      <button
        type="button"
        class="quiet-button"
        onclick={close}
        aria-label={label('Fechar metadados', 'Close metadata')}
      >
        <Icon name="close" />
      </button>
    </header>
    <div class="metadata-content">
      <section class="metadata-section" aria-labelledby="metadata-main-heading">
        <div class="section-heading">
          <h3 id="metadata-main-heading">{label('Apresentação', 'Presentation')}</h3>
          <p>{label('Campos principais para identificar o deck', 'The main fields used to identify this deck')}</p>
        </div>
        <div class="field-grid">
          <div class="field field-full">
            <label for="deck-metadata-title">{label('Título da apresentação', 'Presentation title')}</label>
            <input id="deck-metadata-title" name="title" maxlength="200" required bind:value={titleDraft} />
          </div>
          <div class="field">
            <label for="deck-metadata-author">{label('Autor', 'Author')}</label>
            <input id="deck-metadata-author" name="author" maxlength="200" bind:value={author} />
          </div>
          <div class="field">
            <label for="deck-metadata-institution">{label('Instituição', 'Institution')}</label>
            <input id="deck-metadata-institution" name="institution" maxlength="200" bind:value={institution} />
          </div>
        </div>
      </section>
      <details class="additional-details" bind:open={additionalDetailsOpen}>
        <summary>
          <span>
            <strong>{label('Informações adicionais', 'Additional information')}</strong><small>
              {label('Data, idioma, assunto e referências', 'Date, language, subject, and references')}
            </small>
          </span>
          <span class="summary-action">
            {additionalDetailsOpen ? label('Recolher', 'Collapse') : label('Expandir', 'Expand')}
          </span>
          <span class="summary-chevron" aria-hidden="true"><Icon name="down" /></span>
        </summary>
        <div class="additional-content">
          <div class="metadata-pair">
            <div class="field">
              <label for="deck-metadata-date">{label('Data', 'Date')}</label><input
                id="deck-metadata-date"
                name="date"
                maxlength="80"
                bind:value={date}
              />
            </div>
            <div class="field">
              <label for="deck-metadata-language">{label('Idioma do conteúdo', 'Content language')}</label><input
                id="deck-metadata-language"
                name="language"
                maxlength="80"
                bind:value={language}
                placeholder="pt-BR"
              />
            </div>
          </div>
          <div class="field">
            <label for="deck-metadata-subject">{label('Assunto', 'Subject')}</label>
            <textarea id="deck-metadata-subject" name="subject" maxlength="1000" rows="3" bind:value={subject}
            ></textarea>
          </div>
          <section class="references" aria-labelledby="deck-references-heading">
            <div class="references-heading">
              <div>
                <h3 id="deck-references-heading">{label('Referências', 'References')}</h3>
                <p>{label('Fontes bibliográficas usadas no deck', 'Bibliographic sources used in this deck')}</p>
              </div>
              <button type="button" class="quiet-button add-reference" onclick={addReference}>
                {label('Adicionar', 'Add')}
              </button>
            </div>
            {#each references as reference (reference.id)}
              <div class="reference-row">
                <div class="field">
                  <label class="visually-hidden" for="ref-key-{reference.id}">
                    {label('Identificador da referência', 'Reference identifier')}
                  </label>
                  <input
                    id="ref-key-{reference.id}"
                    data-reference-key={reference.id}
                    maxlength="120"
                    placeholder={label('Chave (ex.: smith2024)', 'Key (e.g. smith2024)')}
                    bind:value={reference.key}
                  />
                </div>
                <div class="field">
                  <label class="visually-hidden" for="ref-value-{reference.id}">
                    {label('Conteúdo da referência', 'Reference content')}
                  </label>
                  <textarea
                    id="ref-value-{reference.id}"
                    data-reference-value={reference.id}
                    maxlength="4000"
                    rows="2"
                    placeholder={label('Referência bibliográfica', 'Bibliographic reference')}
                    bind:value={reference.value}></textarea>
                </div>
                <button
                  type="button"
                  class="remove-reference"
                  aria-label={`${label('Remover referência', 'Remove reference')} ${reference.key || ''}`}
                  onclick={() => removeReference(reference.id)}
                >
                  <Icon name="close" />
                </button>
              </div>
            {:else}
              <p class="no-references">{label('Nenhuma referência adicionada', 'No references added')}</p>
            {/each}
          </section>
        </div>
      </details>
    </div>
    {#if error}<p class="metadata-error" role="alert">{error}</p>{/if}
    <footer class="metadata-footer">
      <button type="button" class="quiet-button" onclick={close}>{label('Cancelar', 'Cancel')}</button><button
        type="submit"
        class="present-button"
      >
        {label('Salvar metadados', 'Save metadata')}
      </button>
    </footer>
  </form>
</dialog>

<style>
  .deck-metadata-dialog {
    width: min(672px, calc(100vw - 32px));
    max-height: calc(100dvh - 32px);
    padding: 0;
    border: 1px solid var(--line);
    border-radius: var(--radius-window);
    background: var(--panel);
    color: var(--ink);
    box-shadow: var(--shadow-dialog);
    overflow: hidden;
  }
  .deck-metadata-dialog::backdrop {
    background: var(--overlay);
  }
  .metadata-form {
    display: grid;
    grid-template-rows: auto minmax(0, 1fr) auto;
    max-height: calc(100dvh - 32px);
    min-height: 0;
  }
  .metadata-header,
  .metadata-footer {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 16px;
    padding: 20px 24px;
  }
  .metadata-header {
    border-bottom: 1px solid var(--line-soft);
  }
  h2,
  h3,
  p {
    margin: 0;
  }
  .metadata-header h2 {
    font-size: 20px;
    line-height: 1.25;
    letter-spacing: 0;
    font-weight: 600;
  }
  .metadata-header p,
  .section-heading p,
  .references-heading p {
    margin-top: 4px;
    color: var(--muted);
    line-height: 1.5;
    font-size: 13px;
  }
  .metadata-header .quiet-button {
    width: 36px;
    height: 36px;
    min-height: 36px;
    padding: 0;
    flex: none;
  }
  .metadata-content {
    display: grid;
    align-content: start;
    gap: 20px;
    min-height: 0;
    padding: 20px 24px;
    overflow: auto;
  }
  .metadata-section {
    display: grid;
    gap: 16px;
  }
  .section-heading h3,
  .references-heading h3 {
    font-size: 14px;
    font-weight: 600;
    line-height: 1.35;
  }
  .field-grid {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 16px;
  }
  .field {
    display: grid;
    align-content: start;
    gap: 8px;
    min-width: 0;
  }
  .field-full {
    grid-column: 1/-1;
  }
  .field label {
    color: var(--ink);
    font-size: 13px;
    font-weight: 600;
  }
  .deck-metadata-dialog input,
  .deck-metadata-dialog textarea {
    width: 100%;
    min-width: 0;
    box-sizing: border-box;
    font: inherit;
    font-size: 14px;
    line-height: 1.4;
    min-height: 40px;
    padding: 8px 12px;
    border: 1px solid var(--line-strong);
    border-radius: var(--radius-control);
    background: var(--panel);
    color: inherit;
  }
  .deck-metadata-dialog input:focus-visible,
  .deck-metadata-dialog textarea:focus-visible {
    outline: 2px solid color-mix(in srgb, var(--accent) 28%, transparent);
    outline-offset: 1px;
    border-color: var(--accent);
  }
  .deck-metadata-dialog textarea {
    resize: vertical;
  }
  .additional-details {
    border-top: 1px solid var(--line);
    border-bottom: 1px solid var(--line);
  }
  .additional-details > summary {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    min-height: 64px;
    padding: 12px 0;
    cursor: pointer;
    list-style: none;
  }
  .additional-details > summary::-webkit-details-marker {
    display: none;
  }
  .additional-details > summary > span:first-child {
    display: grid;
    gap: 4px;
  }
  .additional-details > summary strong {
    font-size: 14px;
    font-weight: 600;
  }
  .additional-details > summary small {
    color: var(--muted);
    font-size: 12px;
    line-height: 1.4;
  }
  .summary-action {
    margin-inline-start: auto;
    color: var(--accent);
    font-size: 12px;
    font-weight: 500;
  }
  .summary-chevron {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 20px;
    height: 20px;
    flex: none;
    color: var(--muted);
    transition: transform var(--motion-base) var(--motion-ease);
  }
  .summary-chevron :global(svg) {
    width: 16px;
    height: 16px;
  }
  .additional-details[open] > summary .summary-chevron {
    transform: rotate(180deg);
  }
  .additional-details > summary:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 3px;
    border-radius: var(--radius-sm);
  }
  .additional-content {
    display: grid;
    gap: 16px;
    padding: 0 0 20px;
  }
  .metadata-pair {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 16px;
  }
  .references {
    display: grid;
    gap: 12px;
    padding-top: 16px;
    border-top: 1px solid var(--line-soft);
  }
  .references-heading {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
  }
  .references-heading .quiet-button {
    flex: 0 0 auto;
  }
  .reference-row {
    display: grid;
    grid-template-columns: minmax(144px, 0.85fr) minmax(224px, 2fr) 40px;
    align-items: start;
    gap: 12px;
  }
  .reference-row textarea {
    min-height: 40px;
  }
  .remove-reference {
    width: 40px;
    min-width: 40px;
    height: 40px;
    min-height: 40px;
    padding: 0;
    border-color: transparent;
    background: transparent;
    color: var(--muted);
  }
  .remove-reference:hover:not(:disabled) {
    background: var(--surface-hover);
    color: var(--ink);
  }
  .no-references {
    color: var(--muted);
    font-size: 13px;
  }
  .metadata-error {
    margin: 0 24px 8px;
    padding: 12px;
    border: 1px solid color-mix(in srgb, var(--danger) 30%, var(--line));
    border-radius: var(--radius-control);
    background: color-mix(in srgb, var(--danger) 6%, var(--panel));
    color: var(--danger);
    font-size: 13px;
    line-height: 1.45;
    white-space: pre-wrap;
  }
  .metadata-footer {
    align-items: center;
    justify-content: flex-end;
    gap: 12px;
    padding: 16px 24px;
    border-top: 1px solid var(--line-soft);
    background: var(--panel);
  }
  .metadata-footer button {
    min-height: 40px;
    border-radius: var(--radius-control);
    padding-inline: 16px;
    font-size: 14px;
  }
  .metadata-header .quiet-button,
  .remove-reference {
    display: grid;
    place-items: center;
    border-radius: var(--radius-control);
  }
  .metadata-header :global(svg),
  .remove-reference :global(svg) {
    width: 18px;
    height: 18px;
  }
  .deck-metadata-dialog :is(button, summary):focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 3px;
  }
  .deck-metadata-dialog ::selection {
    background: var(--selected);
    color: var(--ink);
  }
  .metadata-content {
    scrollbar-width: thin;
    scrollbar-color: var(--line-strong) transparent;
  }
  @media (max-width: 600px) {
    .metadata-header,
    .metadata-footer {
      padding: 16px;
    }
    .metadata-content {
      padding: 16px;
    }
    .field-grid,
    .metadata-pair {
      grid-template-columns: 1fr;
    }
    .field-full {
      grid-column: auto;
    }
    .reference-row {
      grid-template-columns: minmax(0, 1fr) 40px;
    }
    .reference-row .field:first-child {
      grid-column: 1/-1;
    }
    .reference-row .remove-reference {
      grid-column: 2;
      grid-row: 2;
    }
    .reference-row .field:nth-child(2) {
      grid-column: 1;
      grid-row: 2;
    }
    .metadata-error {
      margin-inline: 16px;
    }
  }
</style>
