<script lang="ts">
  import { presentationTimer } from '../state/presentationTimer.svelte';
  import { formatTimerClock } from '../presentation/formatTimerClock';
  import { t } from '../state/idioma.svelte';
  import Icon from './Icon.svelte';

  let { className = 'stage-timer-row' }: { className?: string } = $props();

  const finished = $derived(presentationTimer.snapshot.finished || presentationTimer.snapshot.secondsLeft <= 0);
  const state = $derived(finished ? 'finished' : presentationTimer.snapshot.running ? 'running' : 'paused');
  const status = $derived(
    finished ? t('timer.finished') : presentationTimer.snapshot.running ? t('timer.remaining') : t('timer.paused'),
  );
  const time = $derived(formatTimerClock(presentationTimer.snapshot.secondsLeft));
</script>

<div class={className}>
  <div class="stage-timer" data-state={state}>
    <Icon name="clock" />
    <span>{status}</span>
    <time role="timer" aria-live="off" aria-label={`${t('timer.label')}: ${time} — ${status}`}>{time}</time>
  </div>
</div>
