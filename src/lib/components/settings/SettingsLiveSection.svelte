<script lang="ts">
  import { codeActivityStore } from '../../backend/codeActivityStore.svelte';
  import { gerarCodigoAcessoSessao } from '../../backend/codigoAcesso';
  import { temBackend } from '../../backend/configuracao';
  import { liveActivityStore } from '../../backend/liveActivityStore.svelte';
  import {
    disconnectLiveSessionStudents,
    fetchLiveSessionState,
    pauseLiveSession,
    restartLiveSession,
    resumeLiveSession,
  } from '../../backend/liveSessionApi';
  import { sessionStore } from '../../backend/sessionStore.svelte';
  import { garantirSessaoProfessor } from '../../backend/teacherSession';
  import { t } from '../../state/idioma.svelte';

  let { active, dialogOpen }: { active: boolean; dialogOpen: boolean } = $props();

  let livePaused = $state(false);
  let liveLoading = $state(false);
  let liveMessage = $state('');
  let liveError = $state('');
  let liveBusy = $state<'pause' | 'restart' | 'disconnect' | null>(null);
  let liveConfirmRestart = $state(false);
  let liveConfirmDisconnect = $state(false);
  let liveRequest = 0;

  const liveAvailable = $derived(temBackend() && Boolean(sessionStore.sessionId) && sessionStore.isSessionActive);
  const liveUnavailableReason = $derived(
    !temBackend()
      ? t('settings.liveSessionUnavailableBackend')
      : !sessionStore.sessionId || !sessionStore.isSessionActive
        ? t('settings.liveSessionUnavailableSession')
        : '',
  );

  function liveFailure(error: unknown, fallback: string) {
    return error instanceof Error && error.message ? error.message : fallback;
  }

  $effect(() => {
    if (!dialogOpen || !active || !liveAvailable) return;
    const sessionId = sessionStore.sessionId;
    const request = ++liveRequest;
    let cancelled = false;
    liveLoading = true;
    liveError = '';
    void (async () => {
      try {
        const estado = await fetchLiveSessionState(sessionId);
        if (!cancelled && request === liveRequest) livePaused = estado.paused;
      } catch (error) {
        if (!cancelled && request === liveRequest) {
          liveError = liveFailure(error, t('settings.liveSessionLoadFailed'));
        }
      } finally {
        if (!cancelled && request === liveRequest) liveLoading = false;
      }
    })();
    return () => {
      cancelled = true;
    };
  });

  async function toggleLivePause() {
    if (!liveAvailable || liveBusy) return;
    liveBusy = 'pause';
    liveError = '';
    liveMessage = '';
    try {
      const estado = livePaused
        ? await resumeLiveSession(sessionStore.sessionId)
        : await pauseLiveSession(sessionStore.sessionId);
      livePaused = estado.paused;
      liveMessage = estado.paused ? t('settings.liveSessionPausedMessage') : t('settings.liveSessionResumedMessage');
    } catch (error) {
      liveError = liveFailure(error, t('settings.liveSessionActionFailed'));
    } finally {
      liveBusy = null;
    }
  }

  async function restartLiveSessionWithNewCode() {
    liveConfirmRestart = false;
    if (!liveAvailable || liveBusy) return;
    liveBusy = 'restart';
    liveError = '';
    liveMessage = '';
    const oldSessionId = sessionStore.sessionId;
    const newSessionId = gerarCodigoAcessoSessao();
    try {
      const estado = await restartLiveSession(oldSessionId, newSessionId);
      livePaused = estado.paused;
      sessionStore.setSessionId(newSessionId);
      sessionStore.setAccessCode(newSessionId);
      sessionStore.setAuthToken(null);
      await garantirSessaoProfessor();
      await liveActivityStore.migrarAtividadeParaSessaoNova();
      await codeActivityStore.migrarAtividadeParaSessaoNova();
      liveMessage = t('settings.liveSessionRestartedMessage', { code: newSessionId });
    } catch (error) {
      liveError = liveFailure(error, t('settings.liveSessionActionFailed'));
    } finally {
      liveBusy = null;
    }
  }

  async function disconnectLiveStudents() {
    liveConfirmDisconnect = false;
    if (!liveAvailable || liveBusy) return;
    liveBusy = 'disconnect';
    liveError = '';
    liveMessage = '';
    try {
      const estado = await disconnectLiveSessionStudents(sessionStore.sessionId);
      liveMessage = t('settings.liveSessionDisconnectedMessage', {
        count: estado.disconnectedStudents ?? 0,
      });
    } catch (error) {
      liveError = liveFailure(error, t('settings.liveSessionActionFailed'));
    } finally {
      liveBusy = null;
    }
  }
</script>

<section id="global-live-session" class="appearance-panel" hidden={!active}>
  <div class="settings-section-heading">
    <h3>{t('settings.liveSession')}</h3>
    <p>{t('settings.liveSessionDescription')}</p>
  </div>
  {#if !liveAvailable}
    <p id="global-live-session-unavailable" class="live-session-unavailable">
      {liveUnavailableReason}
    </p>
  {/if}
  <fieldset
    class="settings-subsection live-session-controls"
    disabled={!liveAvailable}
    aria-describedby={!liveAvailable ? 'global-live-session-unavailable' : undefined}
  >
    <legend>{t('settings.liveSessionState')}</legend>
    <div class="settings-row live-session-state">
      <div>
        <b data-live-session-state={livePaused ? 'paused' : 'active'}>
          {livePaused ? t('settings.liveSessionPaused') : t('settings.liveSessionActive')}
        </b>
        <p>
          {t('settings.liveSessionCode')}:
          <code id="global-live-session-code" class="live-session-code">
            {sessionStore.accessCode || sessionStore.sessionId || '---- ----'}
          </code>
        </p>
      </div>
      {#if liveLoading}<small>{t('settings.liveSessionLoading')}</small>{/if}
    </div>
    <div class="settings-row">
      <div>
        <b>{livePaused ? t('settings.liveSessionResume') : t('settings.liveSessionPause')}</b>
        <p>{t('settings.liveSessionPauseHelp')}</p>
      </div>
      <button
        type="button"
        class="settings-action"
        id="global-live-session-pause"
        aria-pressed={livePaused}
        disabled={liveBusy !== null}
        onclick={toggleLivePause}
      >
        {livePaused ? t('settings.liveSessionResume') : t('settings.liveSessionPause')}
      </button>
    </div>
    <div class="settings-row live-session-destructive">
      <div>
        <b>{t('settings.liveSessionRestart')}</b>
        <p>{t('settings.liveSessionRestartHelp')}</p>
      </div>
      {#if liveConfirmRestart}
        <div class="live-session-confirm" role="group" aria-label={t('settings.liveSessionRestartConfirm')}>
          <p>{t('settings.liveSessionRestartConfirm')}</p>
          <div class="live-session-confirm-actions">
            <button
              type="button"
              class="settings-action is-danger"
              disabled={liveBusy !== null}
              onclick={restartLiveSessionWithNewCode}
            >
              {t('settings.liveSessionConfirm')}
            </button>
            <button type="button" class="settings-action is-secondary" onclick={() => (liveConfirmRestart = false)}>
              {t('settings.liveSessionCancel')}
            </button>
          </div>
        </div>
      {:else}
        <button
          type="button"
          class="settings-action is-danger"
          id="global-live-session-restart"
          disabled={liveBusy !== null}
          onclick={() => (liveConfirmRestart = true)}
        >
          {t('settings.liveSessionRestart')}
        </button>
      {/if}
    </div>
    <div class="settings-row live-session-destructive">
      <div>
        <b>{t('settings.liveSessionDisconnect')}</b>
        <p>{t('settings.liveSessionDisconnectHelp')}</p>
      </div>
      {#if liveConfirmDisconnect}
        <div class="live-session-confirm" role="group" aria-label={t('settings.liveSessionDisconnectConfirm')}>
          <p>{t('settings.liveSessionDisconnectConfirm')}</p>
          <div class="live-session-confirm-actions">
            <button
              type="button"
              class="settings-action is-danger"
              disabled={liveBusy !== null}
              onclick={disconnectLiveStudents}
            >
              {t('settings.liveSessionConfirm')}
            </button>
            <button type="button" class="settings-action is-secondary" onclick={() => (liveConfirmDisconnect = false)}>
              {t('settings.liveSessionCancel')}
            </button>
          </div>
        </div>
      {:else}
        <button
          type="button"
          class="settings-action is-danger"
          id="global-live-session-disconnect"
          disabled={liveBusy !== null}
          onclick={() => (liveConfirmDisconnect = true)}
        >
          {t('settings.liveSessionDisconnect')}
        </button>
      {/if}
    </div>
  </fieldset>
  {#if liveError}<p class="live-session-feedback is-error" role="status">{liveError}</p>{/if}
  {#if liveMessage}<p class="live-session-feedback" role="status" data-live-session-message>
      {liveMessage}
    </p>{/if}
</section>
