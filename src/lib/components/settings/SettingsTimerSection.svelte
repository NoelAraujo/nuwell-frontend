<script lang="ts">
  import { formatTimerClock } from '../../presentation/formatTimerClock';
  import { segundosAteHorario } from '../../presentation/slideDimensions';
  import { editor } from '../../state/editor.svelte';
  import { MAX_TIMER_SECONDS } from '../../state/editorViewPreferences';
  import { t } from '../../state/idioma.svelte';
  import { presentationTimer } from '../../state/presentationTimer.svelte';
  import Icon from '../Icon.svelte';
  import SettingsSlider from '../SettingsSlider.svelte';

  let { active, dialogOpen }: { active: boolean; dialogOpen: boolean } = $props();

  let timerClockNow = $state(Date.now());
  const timeUntilEnd = $derived(
    formatTimerClock(
      editor.timerMode === 'end-time'
        ? presentationTimer.snapshot.finished
          ? 0
          : segundosAteHorario(editor.timerEndTime, new Date(timerClockNow))
        : presentationTimer.snapshot.secondsLeft,
    ),
  );

  $effect(() => {
    if (!dialogOpen || !active || editor.timerMode !== 'end-time') return;
    const interval = window.setInterval(() => {
      timerClockNow = Date.now();
    }, 1000);
    return () => window.clearInterval(interval);
  });

  function setTimerSeconds(value: number) {
    editor.timerSeconds = Math.max(0, Math.min(MAX_TIMER_SECONDS, Math.floor(value)));
  }

  function setTimerEndTime(value: string) {
    if (/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value)) editor.timerEndTime = value;
  }

  function resetTimer() {
    if (editor.timerMode === 'end-time') presentationTimer.setSeconds(segundosAteHorario(editor.timerEndTime));
    else presentationTimer.reset();
    if (editor.timerEnabled) presentationTimer.start();
  }
</script>

<section id="global-timer" class="appearance-panel" hidden={!active}>
  <div class="settings-section-heading">
    <h3>{t('settings.tabTimer')}</h3>
    <p>{t('settings.tabTimerDesc')}</p>
  </div>
  <div class="settings-row" id="global-timer-enabled-row">
    <div>
      <b>{t('settings.timerEnabled')}</b>
      <p>{t('settings.timerEnabledHelp')}</p>
    </div>
    <button
      class="settings-switch"
      type="button"
      id="global-timer-enabled"
      role="switch"
      aria-label={t('settings.timerEnabled')}
      aria-checked={editor.timerEnabled}
      onclick={() => (editor.timerEnabled = !editor.timerEnabled)}
    >
      <span></span>
    </button>
  </div>
  <div class="settings-row" id="global-timer-auto-advance-row">
    <div>
      <b>{t('settings.timerAutoAdvance')}</b>
      <p>{t('settings.timerAutoAdvanceHelp')}</p>
    </div>
    <button
      class="settings-switch"
      type="button"
      id="global-timer-auto-advance"
      disabled={!editor.timerEnabled}
      role="switch"
      aria-label={t('settings.timerAutoAdvance')}
      aria-checked={editor.timerAutoAdvance}
      onclick={() => {
        if (editor.timerEnabled) editor.timerAutoAdvance = !editor.timerAutoAdvance;
      }}
    >
      <span></span>
    </button>
  </div>
  <div
    id="global-timer-mode"
    class="settings-choices timer-mode-choices"
    role="radiogroup"
    aria-label={t('settings.timerMode')}
    tabindex="-1"
  >
    <button
      type="button"
      class="settings-choice"
      class:is-active={editor.timerMode === 'duration'}
      id="global-timer-duration-mode"
      role="radio"
      aria-checked={editor.timerMode === 'duration'}
      onclick={() => (editor.timerMode = 'duration')}
    >
      {t('settings.timerDurationMode')}{#if editor.timerMode === 'duration'}<Icon name="check" />{/if}
    </button>
    <button
      type="button"
      class="settings-choice"
      class:is-active={editor.timerMode === 'end-time'}
      id="global-timer-end-time-mode"
      role="radio"
      aria-checked={editor.timerMode === 'end-time'}
      onclick={() => (editor.timerMode = 'end-time')}
    >
      {t('settings.timerEndTimeMode')}{#if editor.timerMode === 'end-time'}<Icon name="check" />{/if}
    </button>
  </div>
  {#if editor.timerMode === 'duration'}
    <SettingsSlider
      id="global-timer-seconds"
      label={t('settings.timerDuration')}
      help={t('settings.timerDurationHelp')}
      min={0}
      max={MAX_TIMER_SECONDS}
      step={30}
      value={editor.timerSeconds}
      format={formatTimerClock}
      minLabel="0s"
      maxLabel="2h"
      oninput={setTimerSeconds}
    />
  {:else}
    <div class="settings-row timer-end-time-row">
      <div>
        <label for="global-timer-end-time"><b>{t('settings.timerEndTime')}</b></label>
        <p id="global-timer-end-time-help">{t('settings.timerEndTimeHelp')}</p>
      </div>
      <input
        id="global-timer-end-time"
        type="time"
        step="60"
        value={editor.timerEndTime}
        aria-describedby="global-timer-end-time-help"
        oninput={(event) => setTimerEndTime(event.currentTarget.value)}
      />
    </div>
    <div class="settings-row timer-countdown-row">
      <div>
        <b>{t('settings.timerEndCountdown')}</b>
        <p>{t('settings.timerEndCountdownHelp')}</p>
      </div>
      <output aria-live="off">{timeUntilEnd}</output>
    </div>
  {/if}
  <div class="settings-row timer-reset-row">
    <div>
      <b>{t('settings.timerReset')}</b>
      <p>{t('settings.timerResetHelp')}</p>
    </div>
    <button class="settings-action timer-reset-action" type="button" id="global-timer-reset" onclick={resetTimer}>
      <Icon name="reset" />{t('settings.timerReset')}
    </button>
  </div>
</section>
