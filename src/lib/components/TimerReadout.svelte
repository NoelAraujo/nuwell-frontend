<script lang="ts">
  import { presentationTimer } from '../state/presentationTimer.svelte';
  import { formatTimerClock } from '../presentation/formatTimerClock';
  import { editor } from '../state/editor.svelte';
  import { idioma, t } from '../state/idioma.svelte';
  import { segundosAteHorario } from '../presentation/slideDimensions';
  import Icon from './Icon.svelte';

  let { className = 'stage-timer-row' }: { className?: string } = $props();

  const pt = $derived(idioma.atual === 'pt-BR');
  const txt = (portugues: string, ingles: string) => (pt ? portugues : ingles);
  const finished = $derived(presentationTimer.snapshot.finished || presentationTimer.snapshot.secondsLeft <= 0);
  const running = $derived(presentationTimer.snapshot.running && !finished);
  const timerState = $derived(finished ? 'finished' : running ? 'running' : 'paused');
  const status = $derived(finished ? t('timer.finished') : running ? t('timer.remaining') : t('timer.paused'));
  const time = $derived(formatTimerClock(presentationTimer.snapshot.secondsLeft));

  let menuOpen = $state(false);
  let container = $state<HTMLDivElement>();

  function toggleMenu() {
    menuOpen = !menuOpen;
  }

  function reiniciar() {
    if (editor.timerMode === 'end-time') presentationTimer.setSeconds(segundosAteHorario(editor.timerEndTime));
    else presentationTimer.setSeconds(editor.timerSeconds);
    if (editor.timerEnabled) presentationTimer.start();
    menuOpen = false;
  }

  function iniciarOuPausar() {
    if (finished) {
      reiniciar();
      return;
    }
    if (running) presentationTimer.pause();
    else {
      editor.timerEnabled = true;
      presentationTimer.start();
    }
    menuOpen = false;
  }

  function escolherMinutos(minutos: number) {
    editor.timerMode = 'duration';
    editor.timerSeconds = minutos * 60;
    editor.timerEnabled = true;
    presentationTimer.setSeconds(minutos * 60);
    presentationTimer.start();
    menuOpen = false;
  }

  $effect(() => {
    if (!menuOpen) return;
    const fecharFora = (event: PointerEvent) => {
      const target = event.target;
      if (target instanceof Node && !container?.contains(target)) menuOpen = false;
    };
    const fecharEsc = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      event.stopPropagation();
      menuOpen = false;
    };
    document.addEventListener('pointerdown', fecharFora, true);
    window.addEventListener('keydown', fecharEsc, true);
    return () => {
      document.removeEventListener('pointerdown', fecharFora, true);
      window.removeEventListener('keydown', fecharEsc, true);
    };
  });
</script>

<div class={className}>
  <div class="stage-timer-wrap" bind:this={container}>
    <button
      type="button"
      class="stage-timer"
      data-state={timerState}
      aria-haspopup="dialog"
      aria-expanded={menuOpen}
      aria-label={`${t('timer.label')}: ${time} — ${status}`}
      onclick={toggleMenu}
    >
      <Icon name="clock" />
      <span>{status}</span>
      <time role="timer" aria-live="off">{time}</time>
      <Icon name="down" />
    </button>
    {#if menuOpen}
      <div class="stage-timer-menu" role="dialog" aria-label={txt('Cronômetro', 'Timer')}>
        <div class="stage-timer-actions">
          <button type="button" onclick={iniciarOuPausar}>
            <Icon name={running ? 'pause' : 'play'} />
            {running ? txt('Pausar', 'Pause') : txt('Iniciar', 'Start')}
          </button>
          <button type="button" onclick={reiniciar}>
            <Icon name="reset" />{txt('Reiniciar', 'Restart')}
          </button>
        </div>
        <div class="stage-timer-presets" role="group" aria-label={txt('Presets de duração', 'Duration presets')}>
          {#each [15, 30, 50] as minutos (minutos)}
            <button type="button" onclick={() => escolherMinutos(minutos)}>{minutos} min</button>
          {/each}
        </div>
      </div>
    {/if}
  </div>
</div>

<style>
  .stage-timer-wrap {
    position: relative;
    display: inline-flex;
  }
  .stage-timer {
    cursor: pointer;
    color: inherit;
    font: inherit;
  }
  .stage-timer:hover,
  .stage-timer[aria-expanded='true'] {
    border-color: var(--line);
    background: var(--surface-hover);
  }
  .stage-timer > :global(svg:last-child) {
    width: 12px;
    height: 12px;
    color: var(--muted);
  }
  .stage-timer-menu {
    position: absolute;
    /* Abre para cima: o cronômetro fica no rodapé do slide e, para baixo, o menu forçaria a rolagem. */
    bottom: calc(100% + 6px);
    right: 0;
    z-index: var(--layer-menu);
    display: flex;
    flex-direction: column;
    gap: 4px;
    width: 224px;
    padding: 8px;
    border: 1px solid var(--line-strong);
    border-radius: var(--radius-md);
    background: var(--panel);
    color: var(--ink);
    box-shadow: var(--shadow-dialog);
  }
  .stage-timer-actions {
    display: grid;
    grid-template-columns: repeat(2, 1fr);
    gap: 4px;
  }
  .stage-timer-actions button {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 7px;
    padding: 6px 8px;
    border: 0;
    border-radius: var(--radius-sm);
    background: transparent;
    color: var(--ink);
    font-size: var(--font-size-sm);
    white-space: nowrap;
  }
  .stage-timer-actions button:hover {
    background: var(--surface-hover);
    color: var(--accent);
  }
  .stage-timer-actions button :global(svg) {
    width: 14px;
    height: 14px;
  }
  .stage-timer-presets {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    gap: 4px;
    padding-top: 6px;
    border-top: 1px solid var(--line);
  }
  .stage-timer-presets button {
    padding: 5px 4px;
    border: 1px solid var(--line);
    border-radius: var(--radius-sm);
    background: var(--panel);
    color: var(--ink);
    font-size: var(--font-size-xs, 11px);
  }
  .stage-timer-presets button:hover {
    border-color: var(--accent);
    color: var(--accent);
  }
</style>
