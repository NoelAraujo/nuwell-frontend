<script lang="ts">
  /**
   * Paleta de comandos do editor (Ctrl/Cmd+K). Reaproveita o índice de busca das
   * configurações globais para navegar até cada seção/ajuste e reúne ações
   * diretas do editor num único campo com navegação por teclado.
   */
  import { onMount } from 'svelte';
  import { editor } from '../state/editor.svelte';
  import { idioma, t } from '../state/idioma.svelte';
  import { tema } from '../state/tema.svelte';
  import { presentationMotion } from '../slides/presentationMotion.svelte';
  import { sessionStore } from '../backend/sessionStore.svelte';
  import { temBackend } from '../backend/configuracao';
  import { fetchLiveSessionState, pauseLiveSession, resumeLiveSession } from '../backend/liveSessionApi';
  import { normalizeGlobalSettingsQuery, searchGlobalSettings } from '../settings/globalSettings';
  import { CATEGORY_LABEL_KEYS, buildSearchIndex, type Section } from './globalSettingsData';
  import Icon, { type IconName } from './Icon.svelte';

  interface Props {
    onclose: () => void;
    onexportpdf: () => void;
    onpresent: () => void;
    ontogglemarkdown: () => void;
    onduplicate: () => void;
    onbacktoprojects: () => void;
    onopensettings: (section: Section) => void;
    ongotoslide: (index: number) => void;
  }

  let {
    onclose,
    onexportpdf,
    onpresent,
    ontogglemarkdown,
    onduplicate,
    onbacktoprojects,
    onopensettings,
    ongotoslide,
  }: Props = $props();

  interface Command {
    id: string;
    label: string;
    hint?: string;
    terms?: string;
    icon: IconName;
    run: () => void | Promise<void>;
  }

  const pt = $derived(idioma.atual === 'pt-BR');
  const txt = (portugues: string, ingles: string) => (pt ? portugues : ingles);

  let query = $state('');
  let activeIndex = $state(0);
  let searchInput = $state<HTMLInputElement>();
  let liveBusy = $state(false);

  onMount(() => {
    searchInput?.focus();
  });

  const settingsIndex = $derived(
    buildSearchIndex({
      language: idioma.atual,
      animationMode: presentationMotion.animation.mode,
      equationMorph: presentationMotion.animation.equationMorph,
      timerMode: editor.timerMode,
    }),
  );

  const directCommands = $derived<Command[]>([
    {
      id: 'export-pdf',
      label: txt('Exportar PDF', 'Export PDF'),
      hint: 'PDF',
      icon: 'file',
      run: onexportpdf,
    },
    {
      id: 'duplicate',
      label: txt('Duplicar apresentação', 'Duplicate presentation'),
      icon: 'copy',
      run: onduplicate,
    },
    {
      id: 'present',
      label: txt('Apresentar', 'Present'),
      icon: 'play',
      run: onpresent,
    },
    {
      id: 'toggle-markdown',
      label: txt('Alternar Markdown', 'Toggle Markdown'),
      icon: 'code',
      run: ontogglemarkdown,
    },
    {
      id: 'toggle-theme',
      label: txt('Alternar tema', 'Toggle theme'),
      icon: 'highlight',
      terms: 'tema theme claro escuro light dark',
      run: () => tema.alternar(),
    },
    {
      id: 'toggle-language',
      label: txt('Alternar idioma', 'Toggle language'),
      icon: 'compare',
      terms: 'idioma language português english',
      run: () => idioma.alternar(),
    },
    ...(temBackend() && sessionStore.isSessionActive
      ? [
          {
            id: 'toggle-live-session',
            label: txt('Pausar/Retomar sessão ao vivo', 'Pause/resume live session'),
            icon: 'clock' as IconName,
            terms: 'sessão ao vivo live session pausar retomar pause resume',
            run: toggleLiveSession,
          } satisfies Command,
        ]
      : []),
    {
      id: 'back-to-projects',
      label: txt('Voltar aos Projetos', 'Back to Projects'),
      icon: 'folder',
      run: onbacktoprojects,
    },
  ]);

  const settingsCommands = $derived<Command[]>(
    settingsIndex.map((entry) => ({
      id: `settings-${entry.section}-${entry.kind}-${entry.label}`,
      label: entry.kind === 'category' ? txt('Abrir configurações: ', 'Open settings: ') + entry.label : entry.label,
      hint: t(CATEGORY_LABEL_KEYS[entry.section]),
      terms: entry.terms,
      icon: 'settings' as IconName,
      run: () => onopensettings(entry.section),
    })),
  );

  const slideCommands = $derived.by<Command[]>(() => {
    const normalized = normalizeGlobalSettingsQuery(query);
    if (!normalized) return [];
    if (!/slide|navegar|ir para/.test(normalized) && !/^\d+$/.test(normalized)) return [];
    return editor.slides.map((slide, index) => ({
      id: `slide-${slide.id}`,
      label: `${txt('Ir para slide', 'Go to slide')} ${index + 1}`,
      hint: slide.category || undefined,
      terms: `slide ${index + 1} ir para navegar`,
      icon: 'presentation' as IconName,
      run: () => ongotoslide(index),
    }));
  });

  const allCommands = $derived<Command[]>([...directCommands, ...settingsCommands, ...slideCommands]);

  const filtered = $derived.by(() => {
    const normalized = normalizeGlobalSettingsQuery(query);
    if (!normalized) return allCommands.slice(0, 14);
    return searchGlobalSettings(
      allCommands.map((command) => ({
        section: command.id,
        label: command.label,
        kind: 'setting' as const,
        terms: `${command.hint ?? ''} ${command.terms ?? ''}`,
        command,
      })),
      query,
      14,
    ).map((entry) => entry.command);
  });

  $effect(() => {
    if (activeIndex >= filtered.length) activeIndex = Math.max(0, filtered.length - 1);
  });

  $effect(() => {
    document.querySelector<HTMLElement>(`[data-command-index="${activeIndex}"]`)?.scrollIntoView({ block: 'nearest' });
  });

  async function toggleLiveSession() {
    if (liveBusy || !sessionStore.sessionId) return;
    liveBusy = true;
    try {
      const estado = await fetchLiveSessionState(sessionStore.sessionId);
      if (estado.paused) await resumeLiveSession(sessionStore.sessionId);
      else await pauseLiveSession(sessionStore.sessionId);
    } catch {
      editor.notificar(txt('Não foi possível alternar a sessão ao vivo.', 'Could not toggle the live session.'));
    } finally {
      liveBusy = false;
    }
  }

  function executar(command: Command | undefined) {
    if (!command) return;
    onclose();
    void command.run();
  }

  function handleKeydown(event: KeyboardEvent) {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      onclose();
      return;
    }
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      if (filtered.length) activeIndex = (activeIndex + 1) % filtered.length;
      return;
    }
    if (event.key === 'ArrowUp') {
      event.preventDefault();
      if (filtered.length) activeIndex = (activeIndex - 1 + filtered.length) % filtered.length;
      return;
    }
    if (event.key === 'Enter') {
      event.preventDefault();
      executar(filtered[activeIndex]);
    }
  }

  function handleBackdropClick(event: MouseEvent) {
    if (event.target === event.currentTarget) onclose();
  }
</script>

<div class="command-palette-backdrop" role="presentation" onclick={handleBackdropClick}>
  <div
    class="command-palette"
    role="dialog"
    aria-modal="true"
    aria-label={txt('Paleta de comandos', 'Command palette')}
  >
    <div class="command-palette-search">
      <Icon name="search" />
      <input
        bind:this={searchInput}
        bind:value={query}
        type="text"
        autocomplete="off"
        spellcheck="false"
        aria-label={txt('Buscar comandos, slides e configurações', 'Search commands, slides, and settings')}
        placeholder={txt('Buscar comandos, slides e configurações…', 'Search commands, slides, and settings…')}
        aria-controls="command-palette-results"
        aria-activedescendant={filtered.length ? `command-option-${activeIndex}` : undefined}
        onkeydown={handleKeydown}
      />
      <kbd>Esc</kbd>
    </div>
    <div id="command-palette-results" class="command-palette-results" role="listbox">
      {#each filtered as command, index (command.id)}
        <button
          type="button"
          id={`command-option-${index}`}
          role="option"
          aria-selected={index === activeIndex}
          data-command-index={index}
          class:is-active={index === activeIndex}
          onmousemove={() => (activeIndex = index)}
          onclick={() => executar(command)}
        >
          <Icon name={command.icon} />
          <span class="command-palette-label">{command.label}</span>
          {#if command.hint}<small>{command.hint}</small>{/if}
        </button>
      {/each}
      {#if filtered.length === 0}
        <p class="command-palette-empty">
          {txt('Nenhum comando encontrado. Tente outro termo.', 'No command found. Try another term.')}
        </p>
      {/if}
    </div>
    <div class="command-palette-footer">
      <span><kbd>↑</kbd><kbd>↓</kbd> {txt('navegar', 'navigate')}</span>
      <span><kbd>Enter</kbd> {txt('executar', 'run')}</span>
      <span><kbd>Esc</kbd> {txt('fechar', 'close')}</span>
    </div>
  </div>
</div>

<style>
  .command-palette-backdrop {
    position: fixed;
    inset: 0;
    z-index: var(--layer-window);
    display: flex;
    justify-content: center;
    align-items: flex-start;
    padding: min(16vh, 140px) 16px 24px;
    background: color-mix(in srgb, var(--ink) 28%, transparent);
  }
  .command-palette {
    width: min(640px, 100%);
    max-height: min(68vh, 560px);
    display: flex;
    flex-direction: column;
    overflow: hidden;
    border: 1px solid var(--line-strong);
    border-radius: var(--radius-lg, 10px);
    background: var(--panel);
    color: var(--ink);
    box-shadow: var(--shadow-dialog);
  }
  .command-palette-search {
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 12px 14px;
    border-bottom: 1px solid var(--line);
  }
  .command-palette-search :global(svg) {
    width: 18px;
    height: 18px;
    flex: none;
    color: var(--muted);
  }
  .command-palette-search input {
    flex: 1;
    min-width: 0;
    border: 0;
    outline: 0;
    background: transparent;
    color: var(--ink);
    font: inherit;
    font-size: var(--font-size-lg);
  }
  .command-palette kbd {
    padding: 2px 5px;
    border: 1px solid var(--line);
    border-radius: 4px;
    background: var(--surface-sunken, var(--panel));
    color: var(--muted);
    font-family: var(--font-mono, monospace);
    font-size: var(--font-size-xs, 11px);
  }
  .command-palette-results {
    flex: 1;
    min-height: 0;
    overflow-y: auto;
    padding: 6px;
  }
  .command-palette-results button {
    display: flex;
    align-items: center;
    gap: 10px;
    width: 100%;
    padding: 9px 10px;
    border: 0;
    border-radius: var(--radius-sm);
    background: transparent;
    color: var(--ink);
    text-align: left;
  }
  .command-palette-results button.is-active {
    background: var(--surface-hover);
    color: var(--accent);
  }
  .command-palette-results button :global(svg) {
    width: 16px;
    height: 16px;
    flex: none;
    color: var(--muted);
  }
  .command-palette-results button.is-active :global(svg) {
    color: var(--accent);
  }
  .command-palette-label {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-size: var(--font-size-md);
  }
  .command-palette-results small {
    flex: none;
    max-width: 40%;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    color: var(--muted);
    font-size: var(--font-size-xs, 11px);
  }
  .command-palette-empty {
    padding: 20px 14px;
    color: var(--muted);
    font-size: var(--font-size-md);
    text-align: center;
  }
  .command-palette-footer {
    display: flex;
    justify-content: flex-end;
    gap: 14px;
    padding: 8px 14px;
    border-top: 1px solid var(--line);
    color: var(--muted);
    font-size: var(--font-size-xs, 11px);
  }
  .command-palette-footer span {
    display: inline-flex;
    align-items: center;
    gap: 3px;
  }
</style>
