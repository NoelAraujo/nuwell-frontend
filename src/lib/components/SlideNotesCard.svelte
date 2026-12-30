<script lang="ts">
  import { onDestroy, tick, untrack } from 'svelte';
  import { editor } from '../state/editor.svelte';
  import { idioma } from '../state/idioma.svelte';
  import { slideNotes } from '../state/slideNotes.svelte';
  import { autossave } from '../projetos/autossave.svelte';
  import { titleText } from '../data/slides';
  import { blocosDoSlideEmOrdem, CATEGORIAS_COMENTARIO, resumoCurtoBloco } from '../material/blocosParaEstudo';
  import type { CategoriaComentarioMaterial, Slide } from '../types';
  import { campoDe } from '../material/camposAtivos';
  import CampoMaterial from '../material/CampoMaterial.svelte';
  import Icon from './Icon.svelte';

  let {
    slide,
    index,
    onnavigate,
    onclose,
  }: { slide: Slide; index: number; onnavigate?: (index: number) => void; onclose: () => void } = $props();

  let aba = $state<'material' | 'fala'>(untrack(() => (slideNotes.focusBlockId ? 'material' : 'fala')));
  let field = $state<HTMLTextAreaElement>();
  let value = $state(untrack(() => slide.notes ?? ''));
  let notesState = $state<'saved' | 'dirty' | 'saving' | 'error'>('saved');
  let timer: ReturnType<typeof setTimeout> | undefined;
  let snapshotId = untrack(() => slide.id);
  let snapshotValue = untrack(() => value);
  let writeSerial = 0;
  const SAVE_DEBOUNCE_MS = 500;
  const PALAVRAS_POR_MINUTO = 130;

  const pt = $derived(idioma.atual === 'pt-BR');
  const label = (p: string, e: string) => (pt ? p : e);
  const heading = $derived(pt ? 'Comentários e notas' : 'Comments & notes');
  const textareaLabel = $derived(pt ? 'Anotações da fala do slide atual' : 'Speaker notes for current slide');
  const placeholder = $derived(pt ? 'Anotações da fala' : 'Speaker notes');

  const blocos = $derived(blocosDoSlideEmOrdem(slide));
  const comentarios = $derived(slide.material ?? []);
  const blocoFocado = $derived(
    slideNotes.focusBlockId ? (blocos.find((b) => b.id === slideNotes.focusBlockId) ?? null) : null,
  );
  const comentariosVisiveis = $derived(
    blocoFocado ? comentarios.filter((c) => c.blockId === blocoFocado.id) : comentarios,
  );

  // Quando o usuário clica em "Comentar" em um bloco na BlockQuickPill,
  // abre na aba Material, cria um comentário vinculado se o bloco ainda não tiver nenhum e foca o campo.
  let ultimoFocoAtendido = '';
  $effect(() => {
    const bid = slideNotes.focusBlockId;
    const sid = slide.id;
    if (!bid) {
      ultimoFocoAtendido = '';
      return;
    }
    const chave = `${sid}:${bid}`;
    if (chave === ultimoFocoAtendido) return;
    if (!slide.blocks.some((b) => b.id === bid)) return;
    ultimoFocoAtendido = chave;
    aba = 'material';
    const existentes = (slide.material ?? []).filter((c) => c.blockId === bid);
    let alvoId: string | null = existentes[0]?.id ?? null;
    if (!alvoId) {
      alvoId = editor.adicionarComentarioMaterial(sid, { blockId: bid, cat: 'explicacao', texto: '' });
    }
    if (alvoId) {
      const focoId = alvoId;
      void tick().then(() => {
        campoDe(document.querySelector(`[data-card-comment="${CSS.escape(focoId)}"]`))?.focar();
      });
    }
  });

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
    if (aba === 'material') {
      const emBlocos = comentarios.filter((c) => c.blockId).length;
      const livres = comentarios.length - emBlocos;
      return pt ? `${emBlocos} em blocos · ${livres} livres` : `${emBlocos} on blocks · ${livres} free`;
    }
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
  function rotuloDoEstado(): string {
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
    return pt ? 'Sincronizado com o material' : 'Synced with student material';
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

  async function adicionarNovoComentario() {
    const id = editor.adicionarComentarioMaterial(slide.id, {
      blockId: blocoFocado?.id,
      cat: 'explicacao',
      texto: '',
    });
    if (!id) return;
    await tick();
    campoDe(document.querySelector(`[data-card-comment="${CSS.escape(id)}"]`))?.focar();
  }

  function close() {
    void flush();
    onclose();
  }

  function navegar(delta: -1 | 1) {
    const destino = index + delta;
    if (destino < 0 || destino >= editor.slides.length) return;
    slideNotes.clearFocusBlock();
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
    void flush();
  }

  const offAntesDeRemover = editor.antesDeRemoverSlides((ids) => {
    if (ids.has(snapshotId) && value !== snapshotValue) void flush();
  });

  onDestroy(() => {
    offAntesDeRemover();
    void flush();
  });
</script>

<svelte:window onbeforeunload={flushOnPageExit} onpagehide={flushOnPageExit} />
<aside class="slide-notes-card is-wide" aria-labelledby="slide-notes-heading" onkeydowncapture={onCardKeydown}>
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
      aria-label={pt ? 'Fechar anotações' : 'Close notes'}
      title={pt ? 'Fechar anotações' : 'Close notes'}
      onclick={close}
    >
      <Icon name="close" />
    </button>
  </header>

  <div class="slide-notes-tabs" role="tablist">
    <button
      type="button"
      role="tab"
      aria-selected={aba === 'material'}
      class:is-active={aba === 'material'}
      onclick={() => (aba = 'material')}
    >
      {label('Material do aluno', 'Student material')} ({comentarios.length})
    </button>
    <button
      type="button"
      role="tab"
      aria-selected={aba === 'fala'}
      class:is-active={aba === 'fala'}
      onclick={() => {
        aba = 'fala';
        void tick().then(() => field?.focus({ preventScroll: true }));
      }}
    >
      {label('Roteiro da fala', 'Speaker notes')}
    </button>
  </div>

  {#if aba === 'material'}
    <div class="slide-notes-material-body">
      {#if blocoFocado}
        <div class="slide-notes-filter-bar">
          <strong title={resumoCurtoBloco(blocoFocado)}>
            <Icon name="link" />
            <span>{resumoCurtoBloco(blocoFocado)}</span>
          </strong>
          <button type="button" onclick={() => slideNotes.clearFocusBlock()}>
            {label(`Ver todos (${comentarios.length})`, `Show all (${comentarios.length})`)}
          </button>
        </div>
      {/if}

      {#if comentariosVisiveis.length === 0}
        <p class="slide-notes-empty">
          {label(
            'Sem comentários neste slide. Adicione explicações conectadas aos blocos ou notas livres para o material do aluno.',
            'No comments on this slide yet. Add block-linked explanations or free notes for the student material.',
          )}
        </p>
      {:else}
        {#each comentariosVisiveis as item (item.id)}
          {@const ligado = Boolean(item.blockId && slide.blocks.some((b) => b.id === item.blockId))}
          <div class="slide-notes-comment-card" class:is-linked={ligado}>
            <div class="slide-notes-comment-link-row">
              <span class="slide-notes-comment-link-wrap">
                <Icon name={ligado ? 'link' : 'comment'} />
                <select
                  class="slide-notes-comment-select"
                  aria-label={label('Vincular comentário a um bloco', 'Link comment to a block')}
                  value={ligado ? (item.blockId ?? '') : ''}
                  onchange={(e) =>
                    editor.atualizarComentarioMaterial(
                      slide.id,
                      item.id,
                      { blockId: e.currentTarget.value || null },
                      true,
                    )}
                >
                  <option value="">{label('Material do aluno (livre)', 'Student material (free)')}</option>
                  {#each blocos as bloco (bloco.id)}
                    <option value={bloco.id}>{label('Bloco:', 'Block:')} {resumoCurtoBloco(bloco)}</option>
                  {/each}
                </select>
              </span>
              <button
                type="button"
                class="slide-notes-comment-del"
                title={label('Remover comentário', 'Remove comment')}
                onclick={() => editor.removerComentarioMaterial(slide.id, item.id)}
              >
                <Icon name="trash" />
              </button>
            </div>

            <div class="slide-notes-comment-cats">
              {#each ['explicacao', 'exemplo', 'erro'] as const as catKey (catKey)}
                <button
                  type="button"
                  class="slide-notes-cat-btn"
                  class:is-active={item.cat === catKey}
                  onclick={() =>
                    editor.atualizarComentarioMaterial(
                      slide.id,
                      item.id,
                      { cat: catKey as CategoriaComentarioMaterial },
                      true,
                    )}
                >
                  {pt ? CATEGORIAS_COMENTARIO[catKey].pt : CATEGORIAS_COMENTARIO[catKey].en}
                </button>
              {/each}
            </div>

            <CampoMaterial
              class="slide-notes-comment-input"
              data-card-comment={item.id}
              texto={item.texto}
              placeholder={label('Explique com Markdown e LaTeX…', 'Explain with Markdown and LaTeX…')}
              onmudar={(valor) => editor.atualizarComentarioMaterial(slide.id, item.id, { texto: valor })}
            />
          </div>
        {/each}
      {/if}

      <button type="button" class="slide-notes-add-btn" onclick={() => void adicionarNovoComentario()}>
        <Icon name="plus" />
        <span>
          {blocoFocado
            ? label('Novo comentário neste bloco', 'New comment on this block')
            : label('Novo comentário no material', 'New material comment')}
        </span>
      </button>
    </div>
  {:else}
    <label class="visually-hidden" for="slide-notes-textarea">{textareaLabel}</label>
    <textarea
      bind:this={field}
      id="slide-notes-textarea"
      {value}
      oninput={onInput}
      onblur={() => void flush()}
      {placeholder}
      spellcheck="true"></textarea>
  {/if}

  <footer class="slide-notes-footer" class:is-saving={notesState === 'saving'} class:is-error={notesState === 'error'}>
    <span class="slide-notes-state-dot" aria-hidden="true"></span>
    <span role="status" aria-live="polite">{stateLabel}</span>
    <span class="slide-notes-count">{rotuloDaContagem}</span>
  </footer>
</aside>
