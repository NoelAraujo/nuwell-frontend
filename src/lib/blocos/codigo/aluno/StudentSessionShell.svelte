<script lang="ts">
  import { onDestroy, onMount } from 'svelte';
  import { createAuthToken } from '$lib/backend/authApi';
  import type {
    ActivityProgressUnit,
    CodeActivity,
    CodeActivityProgress,
    CodeActivityStudentStatus,
    ReportCodeActivityProgressRequest,
  } from '$lib/backend/codeActivity';
  import {
    atribuirNomeAluno,
    fetchCodeActivityProgress,
    renameStudent,
    reportCodeActivityProgress,
  } from '$lib/backend/codeActivityApi';
  import type { AtualizacaoCodigo, EventoCicloSessaoCodigo } from '$lib/backend/codeActivityRealtime';
  import { ApiError } from '$lib/backend/http';
  import { buildApiUrl } from '$lib/backend/apiFetch';
  import { fetchLiveSessionState } from '../../../backend/liveSessionApi';
  import { sessionStore } from '$lib/backend/sessionStore.svelte';
  import { socketStore } from '$lib/backend/socketStore.svelte';
  import { registrarEvento } from '$lib/analytics/registrar';
  import ReconstructionActivityView, { type ReconstructionProgressUpdate } from './ReconstructionActivityView.svelte';
  import StudentResultsScreen from './StudentResultsScreen.svelte';
  import TypingActivityView, { type TypingProgressUpdate } from './TypingActivityView.svelte';
  import FreeCodeActivityView from './FreeCodeActivityView.svelte';
  import GapCodeActivityView, { type GapProgressUpdate } from './GapCodeActivityView.svelte';
  import { ehAtividadeCodigoLivre, ehAtividadeLacunas } from '../atividades/codigoLivre';
  import StudentNameEditor from './StudentNameEditor.svelte';
  import StudentJoinForm from './StudentJoinForm.svelte';
  import AtividadeInterativaAluno from '../../atividade/aluno/AtividadeInterativaAluno.svelte';
  import { formatarCodigoAcesso, normalizarCodigoAcesso } from '../../../backend/codigoAcesso';
  import {
    atividadeExpirada,
    calcularSegundosRestantes,
    formatarDuracao,
    formatarTituloAtividade,
    rotuloConexaoSocket,
  } from '../atividades/formatacao';
  import {
    getStableStudentId,
    readInitialCodeFromUrl,
    readSessionIdentity,
    writeSessionIdentity,
  } from './studentIdentity';

  const PROGRESS_THROTTLE_MS = 850;
  const POLL_CONNECTED_MS = 30_000;
  const POLL_DISCONNECTED_MS = 2_500;

  /** Progresso local do aluno, antes de virar o corpo enviado ao backend. */
  interface ProgressoAluno {
    activityId: string;
    linesCompleted: number;
    totalLines: number;
    completedUnits: number;
    totalUnits: number;
    unit: ActivityProgressUnit;
    tabCount: number;
    progressPercent: number;
    status: CodeActivityStudentStatus;
  }

  const initialCode = readInitialCodeFromUrl();
  const initialIdentity = initialCode ? readSessionIdentity(initialCode) : null;
  const shouldAutoJoinInitial = normalizarCodigoAcesso(initialCode).length >= 3;

  let accessCodeInput = $state(initialCode || sessionStore.accessCode || '');
  let studentId = $state(initialIdentity?.studentId || getStableStudentId());
  let joinedSessionId = $state('');
  let joinedStudentName = $state('');
  let authToken = $state<string | null>(null);
  let temAtividadeInterativa = $state(false);
  let temResultadoInterativa = $state(false);
  let atividadeInterativaRef = $state<AtividadeInterativaAluno | null>(null);
  let mostrarResultadoCodigo = $state(false);
  let joining = $state(shouldAutoJoinInitial);
  let autoJoining = $state(shouldAutoJoinInitial);
  let joinError = $state<string | null>(null);
  let sessionPaused = $state(false);

  let activeActivity = $state<CodeActivity | null>(null);
  let dismissedActivityId = $state('');
  let completedActivityId = $state('');
  let timeoutReportedActivityId = $state('');
  let tabCount = $state(0);
  let nowMs = $state(Date.now());

  let progressPercent = $state(0);
  let linesCompleted = $state(0);
  let totalLines = $state(1);
  let completedUnits = $state(0);
  let totalUnits = $state(1);
  let progressUnit = $state<ActivityProgressUnit>('chars');
  let accuracy = $state<number | undefined>(undefined);
  let studentStatus = $state<CodeActivityStudentStatus>('idle');

  let unsubscribeSocket: (() => void) | null = null;
  let throttleTimer: ReturnType<typeof setTimeout> | null = null;
  let pendingProgressPayload: ProgressoAluno | null = null;
  let lastReportSentAt = 0;
  let localActivityStartMs = $state(Date.now());

  const isJoined = $derived(Boolean(joinedSessionId && authToken));

  const isActivityEndedByHost = $derived(Boolean(activeActivity && activeActivity.status === 'ended'));

  const isActivityVisible = $derived(
    Boolean(
      activeActivity && activeActivity.id !== dismissedActivityId && (!isActivityEndedByHost || mostrarResultadoCodigo),
    ),
  );

  const temResultadoEncerrada = $derived(
    temResultadoInterativa || Boolean(isActivityEndedByHost && !mostrarResultadoCodigo),
  );

  const isActivityExpired = $derived(atividadeExpirada(activeActivity, nowMs));

  const isActivityFinished = $derived.by(() => {
    if (!activeActivity) return false;
    return completedActivityId === activeActivity.id || activeActivity.status === 'ended' || isActivityExpired;
  });

  /** A edição livre usa o editor colaborativo e mantém os modos guiados no fluxo atual. */
  const isFreeCodeActivity = $derived(ehAtividadeCodigoLivre(activeActivity));
  const isGapCodeActivity = $derived(ehAtividadeLacunas(activeActivity));

  // Consulta o estado de pausa da sessão enquanto há atividade de código ativa.
  $effect(() => {
    const sid = joinedSessionId;
    const token = authToken;
    const ativa = isActivityVisible && Boolean(activeActivity) && !isActivityFinished;
    if (!sid || !token || !ativa) {
      sessionPaused = false;
      return;
    }
    let mounted = true;
    const verificarPausa = async () => {
      try {
        const estado = await fetchLiveSessionState(sid, token);
        if (!mounted) return;
        const estavaPausada = sessionPaused;
        sessionPaused = estado.paused;
        if (estavaPausada && !estado.paused && pendingProgressPayload) {
          const pendente = pendingProgressPayload;
          pendingProgressPayload = null;
          void sendProgressPayload(pendente);
        }
      } catch {
        // Sem conexão momentânea: mantém o estado anterior.
      }
    };
    void verificarPausa();
    const timer = setInterval(() => void verificarPausa(), 1500);
    return () => {
      mounted = false;
      clearInterval(timer);
    };
  });

  // Quando o cronômetro da atividade estoura (`nowMs >= endsAt`), o backend aceita um único envio
  // com `status: 'offline'` (`acceptsTimeoutFreeze` em `codeActivityService.js:174-179`) para
  // congelar o estado do aluno e não deixá-lo preso como `typing` no monitor do professor.
  $effect(() => {
    const activity = activeActivity;
    if (!activity || !isJoined || !isActivityExpired) return;
    if (timeoutReportedActivityId === activity.id) return;
    if (completedActivityId === activity.id || studentStatus === 'done' || progressPercent >= 100) return;
    timeoutReportedActivityId = activity.id;
    studentStatus = 'offline';
    void sendProgressNow('offline');
  });

  // Polling periódico de fallback (30 s quando o WebSocket está conectado, 2,5 s quando desconectado),
  // igual ao `useStudentActivityPolling.ts` do nuwell-frontend.
  $effect(() => {
    if (!isJoined || !joinedSessionId || !authToken) return;
    const intervalMs = socketStore.connectionStatus === 'connected' ? POLL_CONNECTED_MS : POLL_DISCONNECTED_MS;
    const pollId = setInterval(() => {
      void syncCurrentActivity();
    }, intervalMs);
    return () => clearInterval(pollId);
  });

  const remainingSeconds = $derived(calcularSegundosRestantes(activeActivity, nowMs));

  const elapsedSeconds = $derived.by(() => {
    if (!activeActivity) return 0;
    const start = activeActivity.startedAt || localActivityStartMs;
    const end = activeActivity.endedAt || nowMs;
    return Math.max(0, Math.floor((end - start) / 1000));
  });

  const connectionLabel = $derived(rotuloConexaoSocket(socketStore.connectionStatus));
  const activityDisplayTitle = $derived(formatarTituloAtividade(activeActivity));
  const formatClock = formatarDuracao;

  function resetActivityMetrics(activity: CodeActivity) {
    completedActivityId = '';
    timeoutReportedActivityId = '';
    tabCount = 0;
    progressPercent = 0;
    linesCompleted = 0;
    totalLines = Math.max(1, activity.totalLines || 1);
    completedUnits = 0;
    totalUnits = Math.max(1, activity.totalLines || 1);
    progressUnit = activity.payload?.unit ?? (activity.mode === 'reconstruction' ? 'lines' : 'chars');
    accuracy = undefined;
    studentStatus = 'typing';
    localActivityStartMs = Date.now();
  }

  function applyActivitySnapshot(payload: CodeActivityProgress, fromStartedEvent = false) {
    const next = payload.activity;
    const isNewActivity = !activeActivity || activeActivity.id !== next.id;
    activeActivity = next;

    if (isNewActivity || fromStartedEvent) {
      dismissedActivityId = '';
      mostrarResultadoCodigo = false;
      resetActivityMetrics(next);
    }

    const existingStudent = payload.students.find((s) => s.studentId === studentId);
    if (existingStudent && isNewActivity && !fromStartedEvent) {
      linesCompleted = existingStudent.linesCompleted;
      totalLines = existingStudent.totalLines;
      completedUnits = existingStudent.completedUnits ?? existingStudent.linesCompleted;
      totalUnits = existingStudent.totalUnits ?? existingStudent.totalLines;
      progressUnit = existingStudent.unit ?? progressUnit;
      tabCount = existingStudent.tabCount ?? 0;
      progressPercent = existingStudent.progressPercent;
      studentStatus = existingStudent.status;
      if (existingStudent.status === 'done' || existingStudent.progressPercent >= 100) {
        completedActivityId = next.id;
      }
    }
  }

  function handleRealtimeUpdate(atualizacao: AtualizacaoCodigo) {
    if (atualizacao.fase === 'started') {
      applyActivitySnapshot(atualizacao.progresso, true);
      // A edição livre só precisa avisar o monitor de que o aluno entrou; o
      // progresso guiado continua exclusivo de digitação/reconstrução.
      if (ehAtividadeCodigoLivre(atualizacao.progresso.activity)) void reportarEntradaAtividadeLivre();
      else void sendProgressNow('typing');
      return;
    }
    if (atualizacao.fase === 'ended') {
      activeActivity = atualizacao.progresso.activity;
      mostrarResultadoCodigo = false;
      return;
    }
    if (atualizacao.fase === 'progress') {
      if (!activeActivity || activeActivity.id === atualizacao.progresso.activity.id) {
        activeActivity = atualizacao.progresso.activity;
      }
    }
  }

  function handleSessionLifecycle(evento: EventoCicloSessaoCodigo) {
    if (evento.reason === 'restarted') {
      activeActivity = null;
      dismissedActivityId = '';
      completedActivityId = '';
      timeoutReportedActivityId = '';
      return;
    }
    joinError = 'A sessão foi encerrada pelo professor.';
    void leaveSession();
  }

  let syncingCurrentActivity = false;
  let lastSyncCurrentActivityAt = 0;

  async function syncCurrentActivity(force = false) {
    if (!joinedSessionId || !authToken) return;
    if (syncingCurrentActivity) return;
    if (!force && Date.now() - lastSyncCurrentActivityAt < 1500) return;
    syncingCurrentActivity = true;
    lastSyncCurrentActivityAt = Date.now();
    try {
      const snapshot = await fetchCodeActivityProgress(joinedSessionId, undefined, authToken);
      const previousId = activeActivity?.id;
      applyActivitySnapshot(snapshot, false);
      // Como o endpoint GET /progress higieniza `students: []` para o papel `student`,
      // reportamos presença imediatamente ao entrar em uma atividade ativa pela primeira vez.
      if (snapshot.activity.status === 'active' && snapshot.activity.id !== previousId && completedUnits === 0) {
        if (ehAtividadeCodigoLivre(snapshot.activity)) await reportarEntradaAtividadeLivre();
        else await sendProgressNow('typing');
      }
    } catch (error) {
      if (error instanceof ApiError && error.status === 404) {
        activeActivity = null;
        return;
      }
      tratarSessaoExpirada(error);
    } finally {
      syncingCurrentActivity = false;
    }
  }

  /** 401/403 significam sessão expirada: avisa o aluno e derruba a sessão local. */
  function tratarSessaoExpirada(error: unknown) {
    if (error instanceof ApiError && (error.status === 401 || error.status === 403)) {
      joinError = 'Sessão expirada ou inválida. Entre novamente.';
      void leaveSession();
    }
  }

  /** Corpo canônico do reporte de progresso — igual nos dois caminhos (fetch e beacon). */
  function montarCorpoProgresso(payload: ProgressoAluno): ReportCodeActivityProgressRequest {
    return {
      activityId: payload.activityId,
      studentId,
      studentName: joinedStudentName || 'Aluno',
      linesCompleted: payload.linesCompleted,
      totalLines: payload.totalLines,
      completedUnits: payload.completedUnits,
      totalUnits: payload.totalUnits,
      unit: payload.unit,
      tabCount: payload.tabCount,
      progressPercent: payload.progressPercent,
      status: payload.status,
    };
  }

  async function sendProgressPayload(payload: ProgressoAluno) {
    if (!joinedSessionId || !authToken) return;
    lastReportSentAt = Date.now();
    try {
      await reportCodeActivityProgress(joinedSessionId, montarCorpoProgresso(payload), authToken);
    } catch (error) {
      if (error instanceof ApiError && error.code === 'E_SESSION_PAUSED') {
        sessionPaused = true;
        pendingProgressPayload = payload;
        return;
      }
      tratarSessaoExpirada(error);
    }
  }

  function buildCurrentProgressPayload(overrideStatus?: CodeActivityStudentStatus): ProgressoAluno | null {
    if (!activeActivity) return null;
    return {
      activityId: activeActivity.id,
      linesCompleted,
      totalLines: Math.max(1, totalLines),
      completedUnits: Math.max(0, completedUnits),
      totalUnits: Math.max(1, totalUnits),
      unit: progressUnit,
      tabCount,
      progressPercent: Math.min(100, Math.max(0, progressPercent)),
      status: overrideStatus ?? studentStatus,
    };
  }

  async function sendProgressNow(overrideStatus?: CodeActivityStudentStatus) {
    if (throttleTimer) {
      clearTimeout(throttleTimer);
      throttleTimer = null;
    }
    pendingProgressPayload = null;
    const payload = buildCurrentProgressPayload(overrideStatus);
    if (payload) await sendProgressPayload(payload);
  }

  /**
   * Presença para a edição livre: reporta apenas que o aluno abriu a atividade,
   * sem avançar linhas/caracteres nem marcar conclusão. É o mínimo para o
   * monitor listar o aluno; o texto em si chega pelo rascunho (`/draft`).
   */
  async function reportarEntradaAtividadeLivre(): Promise<void> {
    if (!activeActivity) return;
    await sendProgressPayload({
      activityId: activeActivity.id,
      linesCompleted: 0,
      totalLines: Math.max(1, totalLines),
      completedUnits: 0,
      totalUnits: Math.max(1, totalUnits),
      unit: progressUnit,
      tabCount: 0,
      progressPercent: 0,
      status: 'typing',
    });
  }

  function scheduleProgressReport(immediate = false) {
    const payload = buildCurrentProgressPayload();
    if (!payload) return;

    if (immediate || payload.status === 'done') {
      void sendProgressNow(payload.status);
      return;
    }

    pendingProgressPayload = payload;
    const elapsed = Date.now() - lastReportSentAt;
    if (elapsed >= PROGRESS_THROTTLE_MS && !throttleTimer) {
      pendingProgressPayload = null;
      void sendProgressPayload(payload);
      return;
    }

    if (!throttleTimer) {
      throttleTimer = setTimeout(
        () => {
          throttleTimer = null;
          const queued = pendingProgressPayload;
          pendingProgressPayload = null;
          if (queued) void sendProgressPayload(queued);
        },
        Math.max(50, PROGRESS_THROTTLE_MS - elapsed),
      );
    }
  }

  function applyActivityProgress(
    update: TypingProgressUpdate | ReconstructionProgressUpdate,
    nextAccuracy: number | undefined,
    immediate: boolean,
  ) {
    if (sessionPaused) return;
    linesCompleted = update.linesCompleted;
    totalLines = update.totalLines;
    completedUnits = update.completedUnits;
    totalUnits = update.totalUnits;
    progressUnit = update.unit;
    progressPercent = update.progressPercent;
    studentStatus = update.status;
    accuracy = nextAccuracy;
    if (update.status === 'done' && activeActivity) {
      completedActivityId = activeActivity.id;
    }
    scheduleProgressReport(immediate);
  }

  function handleTypingProgress(update: TypingProgressUpdate) {
    // Nota para desenvolvedores: `tabCount` é o número de usos da tecla TAB (autocompletar)
    // durante a atividade de digitação, não trocas de aba do navegador ("browser tabs").
    tabCount = update.tabCount;
    applyActivityProgress(update, update.accuracy, update.status === 'done');
  }

  function handleReconstructionProgress(update: ReconstructionProgressUpdate) {
    applyActivityProgress(update, undefined, true);
  }

  function handleGapProgress(update: GapProgressUpdate) {
    if (sessionPaused) return;
    linesCompleted = update.linesCompleted;
    totalLines = update.totalLines;
    completedUnits = update.completedUnits;
    totalUnits = update.totalUnits;
    progressUnit = update.unit;
    progressPercent = update.progressPercent;
    studentStatus = update.status;
    accuracy = undefined;
    if (update.status === 'done' && update.lockCompletion && activeActivity) {
      completedActivityId = activeActivity.id;
    }
    scheduleProgressReport(update.status === 'done');
  }

  async function joinSession(event?: SubmitEvent) {
    event?.preventDefault();
    const code = normalizarCodigoAcesso(accessCodeInput);
    if (code.length < 3) {
      joinError = 'Informe o código da sessão (mínimo 3 caracteres).';
      return;
    }

    joining = true;
    joinError = null;
    try {
      const existing = readSessionIdentity(code);
      const stableId = existing?.studentId || getStableStudentId();
      studentId = stableId;

      const auth = await createAuthToken({
        sessionId: code,
        role: 'student',
        scope: 'session',
        studentKey: stableId,
      });

      // O servidor atribui um nome de animal (ou devolve o que o aluno já tinha); nenhum dado pessoal é
      // pedido na entrada. O aluno pode trocar o nome a qualquer momento depois de entrar.
      let resolvedName = existing?.studentName || 'Aluno';
      try {
        const atribuido = await atribuirNomeAluno(code, stableId, auth.token);
        if (atribuido?.name) resolvedName = atribuido.name;
      } catch {
        // Sem o servidor responder, segue com o último nome conhecido.
      }

      writeSessionIdentity(code, {
        studentId: stableId,
        studentName: resolvedName,
        joined: true,
      });

      sessionStore.setSessionId(code);
      sessionStore.setAccessCode(code);
      sessionStore.setRole('student');
      sessionStore.setUser(stableId);
      sessionStore.setAuthToken(auth.token);
      sessionStore.setSessionActive(true);

      registrarEvento('student_join');

      joinedSessionId = code;
      joinedStudentName = resolvedName;
      authToken = auth.token;

      unsubscribeSocket?.();
      unsubscribeSocket = socketStore.subscribe(
        code,
        handleRealtimeUpdate,
        () => {
          void syncCurrentActivity();
        },
        handleSessionLifecycle,
      );
      socketStore.connect(auth.token, code);

      await syncCurrentActivity();
    } catch (error) {
      joinError =
        error instanceof Error && error.message
          ? `Não foi possível entrar na sessão: ${error.message}`
          : 'Não foi possível conectar ao servidor da atividade.';
    } finally {
      joining = false;
      autoJoining = false;
    }
  }

  async function trocarNome(novoNome: string): Promise<void> {
    const renomeado = await renameStudent(joinedSessionId, novoNome, studentId, authToken ?? undefined);
    joinedStudentName = renomeado.name || novoNome;
    writeSessionIdentity(joinedSessionId, { studentId, studentName: joinedStudentName, joined: true });
  }

  function notifyOfflineBeacon() {
    if (!joinedSessionId || !authToken || !activeActivity || activeActivity.status !== 'active') return;
    if (studentStatus === 'done' || progressPercent >= 100) return;
    const payload = buildCurrentProgressPayload('offline');
    if (!payload) return;
    const url = buildApiUrl(`/api/code-activity/${encodeURIComponent(joinedSessionId)}/progress`);
    const body = JSON.stringify(montarCorpoProgresso(payload));
    if (typeof fetch === 'function') {
      void fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body,
        keepalive: true,
      }).catch(() => {
        // A página já está saindo e não há como repetir o aviso de desconexão.
      });
    }
  }

  async function leaveSession() {
    if (throttleTimer) {
      clearTimeout(throttleTimer);
      throttleTimer = null;
    }
    if (
      joinedSessionId &&
      authToken &&
      activeActivity &&
      activeActivity.status === 'active' &&
      studentStatus !== 'done' &&
      progressPercent < 100
    ) {
      try {
        await sendProgressNow('offline');
      } catch {
        // Ignora erro de rede ao sair.
      }
    }
    socketStore.socket?.emit('student:leave');
    unsubscribeSocket?.();
    unsubscribeSocket = null;
    socketStore.disconnect();
    sessionStore.clearSession();
    if (joinedSessionId) {
      writeSessionIdentity(joinedSessionId, {
        studentId,
        studentName: joinedStudentName,
        joined: false,
      });
    }
    joinedSessionId = '';
    authToken = null;
    activeActivity = null;
    dismissedActivityId = '';
    mostrarResultadoCodigo = false;
    completedActivityId = '';
    if (typeof window !== 'undefined' && (window.location.pathname !== '/join' || window.location.search)) {
      window.history.replaceState(null, '', '/join');
    }
  }

  function handleReturnToWaiting() {
    mostrarResultadoCodigo = false;
    if (activeActivity && activeActivity.status !== 'ended') {
      dismissedActivityId = activeActivity.id;
    }
  }

  function abrirResultadoEncerrada() {
    if (temResultadoInterativa) {
      atividadeInterativaRef?.abrirResultadoEncerrada();
      return;
    }
    if (isActivityEndedByHost) {
      mostrarResultadoCodigo = true;
    }
  }

  onMount(() => {
    const tickId = setInterval(() => {
      nowMs = Date.now();
    }, 1000);

    const onPageHide = () => {
      notifyOfflineBeacon();
      socketStore.socket?.emit('student:leave');
    };
    window.addEventListener('pagehide', onPageHide);

    if (shouldAutoJoinInitial) {
      void joinSession();
    }

    return () => {
      clearInterval(tickId);
      window.removeEventListener('pagehide', onPageHide);
    };
  });

  onDestroy(() => {
    if (throttleTimer) clearTimeout(throttleTimer);
    unsubscribeSocket?.();
    socketStore.disconnect();
  });
</script>

<div class="student-shell">
  <div class="student-bg" aria-hidden="true">
    <span class="student-bg-glyph glyph-sum">∑</span>
    <span class="student-bg-glyph glyph-int">∫</span>
    <span class="student-bg-glyph glyph-pi">π</span>
    <span class="student-bg-glyph glyph-lambda">λ</span>
    <span class="student-bg-glyph glyph-delta">Δ</span>
    <span class="student-bg-glyph glyph-inf">∞</span>
  </div>
  {#if !isJoined}
    {#if autoJoining}
      <main class="student-main">
        <section class="waiting-card" aria-live="polite" aria-busy="true">
          <div class="waiting-pulse" aria-hidden="true"></div>
          <h2 class="waiting-title">Entrando na sessão...</h2>
          <p class="waiting-subtitle">
            Conectando à sessão <strong>{formatarCodigoAcesso(normalizarCodigoAcesso(accessCodeInput))}</strong>.
          </p>
        </section>
      </main>
    {:else}
      <StudentJoinForm bind:accessCodeInput {joining} {joinError} onsubmit={joinSession} />
    {/if}
  {:else}
    <header class="student-header">
      <div class="header-left">
        <span class="session-badge">Sessão {formatarCodigoAcesso(joinedSessionId)}</span>
        <StudentNameEditor name={joinedStudentName} onrename={trocarNome} />
      </div>

      <div class="header-center">
        {#if isActivityVisible && activeActivity}
          <span class="activity-title">{activityDisplayTitle}</span>
          {#if !isActivityFinished && activeActivity.endsAt > 0}
            <span class="timer-pill" class:timer-urgent={remainingSeconds <= 30}>
              {formatClock(remainingSeconds)}
            </span>
          {/if}
        {/if}
      </div>

      <div class="header-right">
        <span class="conn-pill" class:conn-ok={socketStore.connectionStatus === 'connected'}>
          {connectionLabel}
        </span>
        <button type="button" class="leave-btn" onclick={leaveSession}> Sair </button>
      </div>
    </header>

    <main class="student-main">
      {#if !isActivityVisible || !activeActivity || isActivityFinished}
        <!-- Quiz, votação e resposta aberta: permanece montado quando não há atividade de código ativa para não perder eventos. -->
        <AtividadeInterativaAluno
          bind:this={atividadeInterativaRef}
          sessionId={joinedSessionId}
          {studentId}
          studentName={joinedStudentName}
          token={authToken!}
          agoraMs={nowMs}
          bind:temAtividade={temAtividadeInterativa}
          bind:temResultadoEncerrada={temResultadoInterativa}
          onautherror={() => {
            joinError = 'Sessão expirada ou inválida. Entre novamente.';
            void leaveSession();
          }}
        />
      {/if}
      {#if !temAtividadeInterativa}
        {#if !isActivityVisible || !activeActivity}
          <section class="waiting-card" aria-live="polite" data-tela-aula>
            <div class="waiting-pulse" aria-hidden="true"></div>
            {#if temResultadoEncerrada}
              <span class="waiting-badge">Atividade encerrada</span>
            {/if}
            <h2 class="waiting-title">A aula está acontecendo</h2>
            <p class="waiting-lead">
              Olhe para a aula. Voltamos para a atividade assim que o professor liberar novamente.
            </p>
            <p class="waiting-subtitle">
              Conectado à sessão <strong>{formatarCodigoAcesso(joinedSessionId)}</strong> como
              <strong>{joinedStudentName}</strong>.
            </p>
            {#if temResultadoEncerrada}
              <button type="button" class="waiting-result-btn" onclick={abrirResultadoEncerrada}>
                Ver resultado da atividade
              </button>
            {/if}
          </section>
        {:else if isActivityFinished}
          <StudentResultsScreen
            activity={activeActivity}
            studentName={joinedStudentName}
            {progressPercent}
            {linesCompleted}
            {totalLines}
            {completedUnits}
            {totalUnits}
            unit={progressUnit}
            {accuracy}
            {tabCount}
            {elapsedSeconds}
            {remainingSeconds}
            endedByHost={activeActivity.status === 'ended'}
            onreturn={handleReturnToWaiting}
          />
        {:else if isFreeCodeActivity}
          {#if sessionPaused}
            <p class="session-paused-banner" role="status" data-sessao-pausada>Sessão pausada pelo professor</p>
          {/if}
          <div class="code-activity-wrap" class:is-paused={sessionPaused} inert={sessionPaused}>
            {#key activeActivity.id}
              <FreeCodeActivityView
                activity={activeActivity}
                sessionId={joinedSessionId}
                {studentId}
                token={authToken ?? ''}
                {sessionPaused}
              />
            {/key}
          </div>
        {:else if isGapCodeActivity}
          {#if sessionPaused}
            <p class="session-paused-banner" role="status" data-sessao-pausada>Sessão pausada pelo professor</p>
          {/if}
          <div class="code-activity-wrap" class:is-paused={sessionPaused} inert={sessionPaused}>
            {#key activeActivity.id}
              <GapCodeActivityView
                activity={activeActivity}
                sessionId={joinedSessionId}
                {studentId}
                token={authToken ?? ''}
                onprogress={handleGapProgress}
              />
            {/key}
          </div>
        {:else if activeActivity.mode === 'typing'}
          {#if sessionPaused}
            <p class="session-paused-banner" role="status" data-sessao-pausada>Sessão pausada pelo professor</p>
          {/if}
          <div class="code-activity-wrap" class:is-paused={sessionPaused} inert={sessionPaused}>
            <TypingActivityView activity={activeActivity} {tabCount} onprogress={handleTypingProgress} />
          </div>
        {:else}
          {#if sessionPaused}
            <p class="session-paused-banner" role="status" data-sessao-pausada>Sessão pausada pelo professor</p>
          {/if}
          <div class="code-activity-wrap" class:is-paused={sessionPaused} inert={sessionPaused}>
            <ReconstructionActivityView activity={activeActivity} onprogress={handleReconstructionProgress} />
          </div>
        {/if}
      {/if}
    </main>
  {/if}
</div>

<style>
  .student-shell {
    position: fixed;
    inset: 0;
    z-index: var(--layer-window);
    isolation: isolate;
    display: flex;
    flex-direction: column;
    background: var(--canvas);
    color: var(--ink);
    font-family: var(--font-ui);
    overflow-y: auto;
    overflow-x: hidden;
  }

  .student-bg {
    position: fixed;
    inset: 0;
    z-index: var(--layer-student-background);
    pointer-events: none;
    overflow: hidden;
    background-image: radial-gradient(color-mix(in srgb, var(--accent) 26%, transparent) 1.25px, transparent 1.25px);
    background-size: 24px 24px;
  }

  .student-bg::after {
    content: '';
    position: absolute;
    inset: 0;
    background: radial-gradient(
      circle at 50% 50%,
      color-mix(in srgb, var(--canvas) 76%, transparent) 0%,
      color-mix(in srgb, var(--canvas) 22%, transparent) 46%,
      transparent 78%
    );
  }

  .student-bg-glyph {
    position: absolute;
    font-family: 'Cambria Math', 'STIX Two Text', Georgia, 'Times New Roman', serif;
    color: var(--accent);
    opacity: 0.088;
    line-height: 0.9;
    user-select: none;
  }

  .glyph-sum {
    top: 8%;
    left: 6%;
    font-size: clamp(92px, 12vw, 170px);
  }

  .glyph-int {
    bottom: 6%;
    left: 8%;
    font-size: clamp(98px, 13vw, 180px);
  }

  .glyph-pi {
    top: 10%;
    right: 7%;
    font-size: clamp(90px, 12vw, 165px);
  }

  .glyph-lambda {
    bottom: 8%;
    right: 8%;
    font-size: clamp(88px, 11.5vw, 160px);
  }

  .glyph-delta {
    top: 46%;
    left: 16%;
    font-size: clamp(54px, 6.5vw, 92px);
  }

  .glyph-inf {
    top: 48%;
    right: 16%;
    font-size: clamp(54px, 6.5vw, 92px);
  }

  .student-shell > :global(:not(.student-bg)) {
    position: relative;
    z-index: var(--layer-student-content);
  }

  @media (max-width: 640px) {
    .glyph-delta,
    .glyph-inf {
      display: none;
    }
  }

  .student-header {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    padding: 10px 20px;
    background: var(--panel);
    border-bottom: 1px solid var(--line);
  }

  .header-left,
  .header-center,
  .header-right {
    display: flex;
    align-items: center;
    gap: 10px;
  }

  .session-badge {
    padding: 3px 10px;
    border-radius: var(--radius-pill);
    background: var(--accent-soft);
    color: var(--accent);
    font-family: var(--font-mono);
    font-size: var(--font-size-md);
    font-weight: 700;
  }

  .activity-title {
    font-size: var(--font-size-lg);
    font-weight: 600;
    color: var(--ink);
  }

  .timer-pill {
    padding: 3px 10px;
    border-radius: var(--radius-pill);
    background: var(--surface-sunken);
    border: 1px solid var(--line-strong);
    font-family: var(--font-mono);
    font-size: var(--font-size-md);
    font-weight: 700;
  }

  .timer-pill.timer-urgent {
    background: var(--danger-soft);
    border-color: var(--danger-line);
    color: var(--danger);
  }

  .conn-pill {
    padding: 3px 9px;
    border-radius: var(--radius-pill);
    background: var(--marked-bg);
    color: var(--marked-ink);
    font-size: var(--font-size-sm);
    font-weight: 600;
  }

  .conn-pill.conn-ok {
    background: #dcfce7;
    color: #166534;
  }

  .leave-btn {
    padding: 5px 12px;
    border: 1px solid var(--line-strong);
    border-radius: var(--radius-md);
    background: var(--panel);
    color: var(--ink);
    font-size: var(--font-size-md);
    cursor: pointer;
  }

  .leave-btn:hover {
    background: var(--surface-hover);
  }

  .student-main {
    flex: 1;
    min-height: 0;
    width: 100%;
    max-width: 1040px;
    margin: 0 auto;
    padding: 18px 20px;
    display: flex;
    flex-direction: column;
  }

  .waiting-card {
    margin: auto;
    max-width: 480px;
    width: 100%;
    padding: 36px 28px;
    background: var(--panel);
    border: 1px solid var(--line);
    border-radius: var(--radius-lg);
    box-shadow: var(--shadow-preview);
    text-align: center;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 12px;
  }

  .waiting-pulse {
    width: 14px;
    height: 14px;
    border-radius: 50%;
    background: var(--accent);
    animation: student-pulse 1.5s ease-in-out infinite;
  }

  @keyframes student-pulse {
    0%,
    100% {
      transform: scale(1);
      opacity: 1;
    }
    50% {
      transform: scale(1.4);
      opacity: 0.45;
    }
  }

  .waiting-badge {
    padding: 3px 10px;
    border-radius: var(--radius-pill);
    background: var(--marked-bg);
    color: var(--marked-ink);
    font-size: var(--font-size-sm);
    font-weight: 600;
  }

  .waiting-title {
    margin: 0;
    font-size: 20px;
    color: var(--ink);
  }

  .waiting-lead {
    margin: 0;
    font-size: 15px;
    color: var(--ink);
    line-height: 1.5;
  }

  .waiting-subtitle {
    margin: 0;
    font-size: var(--font-size-md);
    color: var(--muted);
    line-height: 1.5;
  }

  .waiting-result-btn {
    margin-top: 6px;
    padding: 8px 14px;
    border: 1px solid var(--line-strong);
    border-radius: var(--radius-md);
    background: var(--panel);
    color: var(--ink);
    font-size: var(--font-size-md);
    font-weight: 600;
    cursor: pointer;
  }

  .waiting-result-btn:hover {
    background: var(--surface-hover);
  }

  .session-paused-banner {
    margin: 0 auto 12px;
    padding: 8px 14px;
    border-radius: var(--radius-md);
    background: color-mix(in srgb, var(--warn, #d97706) 16%, var(--panel));
    border: 1px solid color-mix(in srgb, var(--warn, #d97706) 45%, transparent);
    color: var(--ink);
    font-size: var(--font-size-md);
    font-weight: 600;
    text-align: center;
  }

  .code-activity-wrap {
    width: 100%;
    display: flex;
    flex-direction: column;
    align-items: center;
  }

  .code-activity-wrap.is-paused {
    opacity: 0.55;
    pointer-events: none;
  }
</style>
