<script lang="ts">
  import { onDestroy, tick, untrack } from 'svelte';
  import { editor } from '../state/editor.svelte';
  import { idioma } from '../state/idioma.svelte';
  import { autossave } from '../projetos/autossave.svelte';
  import { titleText } from '../data/slides';
  import type { Slide } from '../types';
  import Icon from './Icon.svelte';

  let {
    slide,
    index,
    onnavigate,
    onclose,
  }: { slide: Slide; index: number; onnavigate?: (index: number) => void; onclose: () => void } = $props();
  let field: HTMLTextAreaElement;
  let value = $state(untrack(() => slide.notes ?? ''));
  let notesState = $state<'saved' | 'dirty' | 'saving' | 'error'>('saved');
  let timer: ReturnType<typeof setTimeout> | undefined;
  let snapshotId = untrack(() => slide.id);
  let snapshotValue = untrack(() => value);
  let writeSerial = 0;
  const SAVE_DEBOUNCE_MS = 500;
  /** Ritmo médio de fala usado para estimar a duração do slide a partir das palavras. */
  const PALAVRAS_POR_MINUTO = 130;

  const pt = $derived(idioma.atual === 'pt-BR');
  const heading = $derived(pt ? 'Anotações' : 'Notes');
  const textareaLabel = $derived(pt ? 'Anotações do slide atual' : 'Notes for current slide');
  const placeholder = $derived(pt ? 'Anotações da fala' : 'Speaker notes');
  const palavras = $derived.by(() => {
    const texto = value.trim();
    return texto ? texto.split(/\s+/).filter(Boolean).length : 0;
  });
  const tempoDeFala = $derived.by(() => {
    if (!palavras) return '';
    const segundos = Math.max(1, Math.round((palavras / PALAVRAS_POR_MINUTO) * 60));
    const minutos = Math.floor(segundos / 60);
    const resto = segundos % 60;
    if (!minutos) return pt ? `~${segundos} s` : `~${segundos}s`;
    if (!resto) return pt ? `~${minutos} min` : `~${minutos} min`;
    return pt ? `~${minutos} min ${resto} s` : `~${minutos} min ${resto}s`;
  });
  const rotuloDaContagem = $derived.by(() => {
    if (!palavras) return pt ? 'Sem palavras' : 'No words';
    const contagem = pt
      ? `${palavras} palavra${palavras === 1 ? '' : 's'}`
      : `${palavras} word${palavras === 1 ? '' : 's'}`;
    return `${contagem} · ${tempoDeFala} ${pt ? 'de fala' : 'speaking'}`;
  });

  const conflictMessage = $derived(
    idioma.atual === 'pt-BR'
      ? 'Há conflito com a versão salva; resolva no cabeçalho'
      : 'There is a conflict with the saved version; resolve it in the header',
  );
  /** Rótulo do estado de salvamento, cruzando o estado local com o do autosave. */
  function rotuloDoEstado(): string {
    const pt = idioma.atual === 'pt-BR';
    if (notesState === 'saving') return pt ? 'Salvando…' : 'Saving…';
    if (notesState === 'error') {
      if (autossave.estado === 'conflito') return conflictMessage;
      if (autossave.estado === 'sem-servidor' || !autossave.pronto) {
        return pt
          ? 'Alterações mantidas no editor; salvamento indisponível'
          : 'Changes remain in the editor; saving is unavailable';
      }
      return pt ? 'Não foi possível salvar. Tente novamente.' : 'Could not save. Try again.';
    }
    if (notesState === 'dirty') return pt ? 'Alterações pendentes…' : 'Changes pending…';
    if (autossave.estado === 'salvo') return pt ? 'Salvo automaticamente' : 'Saved automatically';
    if (autossave.estado === 'conflito') return conflictMessage;
    if (autossave.estado === 'sem-servidor' || !autossave.pronto) {
      return pt ? 'Salvamento indisponível neste momento' : 'Saving is unavailable right now';
    }
    return pt ? 'Alterações no editor' : 'Changes are in the editor';
  }
  const stateLabel = $derived(rotuloDoEstado());

  $effect(() => {
    const id = slide.id;
    const notes = slide.notes ?? '';
    if (id === snapshotId && notes === snapshotValue) return;
    if (id !== snapshotId) {
      void flush();
      snapshotId = id;
      value = notes;
      snapshotValue = notes;
      notesState = 'saved';
    } else if (notes !== snapshotValue) {
      if (timer !== undefined) clearTimeout(timer);
      timer = undefined;
      writeSerial++;
      value = notes;
      snapshotValue = notes;
      notesState = 'saved';
    }
  });

  void tick().then(() => field?.focus({ preventScroll: true }));

  function scheduleSave() {
    notesState = 'dirty';
    if (timer !== undefined) clearTimeout(timer);
    timer = setTimeout(() => {
      timer = undefined;
      void flush();
    }, SAVE_DEBOUNCE_MS);
  }

  async function flush() {
    if (timer !== undefined) clearTimeout(timer);
    timer = undefined;
    const id = snapshotId;
    const notes = value;
    if (notes === snapshotValue) return true;
    const serial = ++writeSerial;
    if (!editor.slides.some((item) => item.id === id)) return false;
    try {
      editor.setSlideNotes(id, notes);
      snapshotValue = notes;
    } catch {
      if (serial === writeSerial && snapshotId === id) notesState = 'error';
      return false;
    }
    notesState = 'saving';
    try {
      const saved = await autossave.flush();
      if (serial === writeSerial && snapshotId === id) {
        notesState = saved ? 'saved' : 'error';
      }
      return saved;
    } catch {
      if (serial === writeSerial && snapshotId === id) notesState = 'error';
      return false;
    }
  }

  function onInput(event: Event) {
    value = (event.currentTarget as HTMLTextAreaElement).value;
    scheduleSave();
  }

  function close() {
    void flush();
    onclose();
  }

  /** Troca de slide sem fechar o card; o efeito acima grava o texto do slide que sai. */
  function navegar(delta: -1 | 1) {
    const destino = index + delta;
    if (destino < 0 || destino >= editor.slides.length) return;
    if (onnavigate) onnavigate(destino);
    else editor.selectSlide(destino);
  }

  function onCardKeydown(event: KeyboardEvent) {
    if (event.key !== 'Escape') return;
    event.preventDefault();
    event.stopPropagation();
    close();
  }

  function flushOnPageExit() {
    // flush() synchronously applies the current textarea value to the deck
    // before its first await; the existing autosave adapter starts the write.
    void flush();
  }

  // Remoção do slide durante o debounce: grava o texto no slide ANTES do editor
  // fotografar o deck, para o desfazer devolver o slide já com a anotação.
  const offAntesDeRemover = editor.antesDeRemoverSlides((ids) => {
    if (ids.has(snapshotId) && value !== snapshotValue) void flush();
  });

  onDestroy(() => {
    offAntesDeRemover();
    void flush();
  });
</script>

<svelte:window onbeforeunload={flushOnPageExit} onpagehide={flushOnPageExit} />
<aside class="slide-notes-card" aria-labelledby="slide-notes-heading" onkeydowncapture={onCardKeydown}>
  <header class="slide-notes-header">
    <div class="slide-notes-heading-copy">
      <h2 id="slide-notes-heading">{heading}</h2>
      <p>Slide {index + 1} · {titleText(slide)}</p>
    </div>
    <div class="slide-notes-nav" role="group" aria-label={pt ? 'Navegar entre slides' : 'Navigate between slides'}>
      <button
        type="button"
        class="slide-notes-nav-button"
        disabled={index <= 0}
        aria-label={pt ? 'Slide anterior' : 'Previous slide'}
        title={pt ? 'Slide anterior' : 'Previous slide'}
        onclick={() => navegar(-1)}
      >
        <Icon name="chevron-left" />
      </button>
      <span class="slide-notes-nav-count" aria-hidden="true">{index + 1}/{editor.slides.length}</span>
      <button
        type="button"
        class="slide-notes-nav-button"
        disabled={index >= editor.slides.length - 1}
        aria-label={pt ? 'Próximo slide' : 'Next slide'}
        title={pt ? 'Próximo slide' : 'Next slide'}
        onclick={() => navegar(1)}
      >
        <Icon name="chevron-right" />
      </button>
    </div>
    <button
      type="button"
      class="slide-notes-close"
      aria-label={idioma.atual === 'pt-BR' ? 'Fechar anotações' : 'Close notes'}
      title={idioma.atual === 'pt-BR' ? 'Fechar anotações' : 'Close notes'}
      onclick={close}
    >
      <Icon name="close" />
    </button>
  </header>
  <label class="visually-hidden" for="slide-notes-textarea">{textareaLabel}</label>
  <textarea
    bind:this={field}
    id="slide-notes-textarea"
    {value}
    oninput={onInput}
    onblur={() => void flush()}
    {placeholder}
    spellcheck="true"></textarea>
  <footer class="slide-notes-footer" class:is-saving={notesState === 'saving'} class:is-error={notesState === 'error'}>
    <span class="slide-notes-state-dot" aria-hidden="true"></span>
    <span role="status" aria-live="polite">{stateLabel}</span>
    <span
      class="slide-notes-count"
      title={pt
        ? 'Contagem de palavras e tempo estimado a ~130 palavras por minuto'
        : 'Word count and time estimated at ~130 words per minute'}
    >
      {rotuloDaContagem}
    </span>
  </footer>
</aside>
