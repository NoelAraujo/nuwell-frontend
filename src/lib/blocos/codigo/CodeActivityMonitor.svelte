<script lang="ts">
  import { onMount } from 'svelte';
  import { codeActivityStore } from '../../backend/codeActivityStore.svelte';
  import { sessionStore } from '../../backend/sessionStore.svelte';
  import { socketStore } from '../../backend/socketStore.svelte';
  import { registrarEvento } from '../../analytics/registrar';
  import { idioma } from '../../state/idioma.svelte';
  import { ZOOM_DEFAULT, ZOOM_STEP } from '../../zoom/zoomLimits';
  import {
    atividadeExpirada,
    calcularPercentualTempoRestante,
    calcularSegundosRestantes,
    formatarDuracao,
    formatarTituloAtividade,
    rotuloModoAtividade,
  } from './atividades/formatacao';
  import MonitorListaAlunos from './monitor/MonitorListaAlunos.svelte';
  import TeacherDraftPanel from './TeacherDraftPanel.svelte';
  import { ehAtividadeCodigoComRascunho, ehAtividadeCodigoLivre, ehAtividadeLacunas } from './atividades/codigoLivre';
  import { BORDAS_JANELA, NOME_BORDA_JANELA, criarJanelaMonitor } from './monitor/monitorJanela.svelte';
  import { formatarCodigoAcesso } from '../../backend/codigoAcesso';
  import { ControlePausaSessao } from '../atividade/pausaSessao.svelte';

  const en = $derived(idioma.atual === 'en-US');
  const txt = (pt: string, inglês: string) => (en ? inglês : pt);
  const pausa = new ControlePausaSessao();

  const janela = criarJanelaMonitor();

  let nowMs = $state(Date.now());
  let copiedJoin = $state(false);
  let copiedCode = $state(false);
  let copyError = $state<string | null>(null);
  let openWindowError = $state<string | null>(null);

  onMount(() => {
    janela.sincronizarViewport();
    const aoRedimensionarJanela = () => janela.sincronizarViewport();
    window.addEventListener('resize', aoRedimensionarJanela);
    return () => window.removeEventListener('resize', aoRedimensionarJanela);
  });

  const progress = $derived(codeActivityStore.activeProgress);
  const activity = $derived(progress?.activity ?? null);
  const students = $derived(progress?.students ?? []);
  const summary = $derived(progress?.summary ?? null);
  const isExpired = $derived(atividadeExpirada(activity, nowMs));
  const isActive = $derived(activity?.status === 'active' && !isExpired);
  const isStarting = $derived(codeActivityStore.status === 'starting');
  const isEnding = $derived(codeActivityStore.status === 'ending');

  const accessCode = $derived(activity?.sessionCode || sessionStore.accessCode || sessionStore.sessionId || '------');
  const formattedAccessCode = $derived(formatarCodigoAcesso(accessCode));

  const joinPath = $derived(`/join?code=${encodeURIComponent(accessCode)}`);
  const joinUrl = $derived(typeof window !== 'undefined' ? `${window.location.origin}${joinPath}` : joinPath);
  /** Em localhost/127.0.0.1 o link não abre no celular do aluno; só o código funciona. */
  const localOrigin = $derived(
    typeof window !== 'undefined' &&
      (/^https?:\/\/(?:localhost|127\.0\.0\.1|\[::1\])(?::|\/|$)/.test(window.location.origin) ||
        window.location.protocol === 'file:'),
  );

  const modeLabel = $derived(rotuloModoAtividade(activity?.mode ?? 'typing'));
  const activityTitle = $derived(formatarTituloAtividade(activity));
  const isCompactStudentsView = $derived(janela.fontScale >= 1.35);
  const remainingSeconds = $derived(calcularSegundosRestantes(activity, nowMs));
  const remainingTimePercent = $derived(calcularPercentualTempoRestante(activity, remainingSeconds));
  const formattedRemaining = $derived(formatarDuracao(remainingSeconds));

  const isFreeCodeActivity = $derived(ehAtividadeCodigoLivre(activity));
  const isGapCodeActivity = $derived(ehAtividadeLacunas(activity));
  const hasDraftInspection = $derived(ehAtividadeCodigoComRascunho(activity));
  let draftOpen = $state(false);
  let draftActivityId = '';

  // A inspeção de código abre sozinha na edição livre e no completar código; nos modos
  // guiados fica recolhida para não interferir na digitação/reconstrução.
  $effect(() => {
    const id = activity?.id ?? '';
    if (id === draftActivityId) return;
    draftActivityId = id;
    draftOpen = hasDraftInspection;
  });

  $effect(() => {
    if (activity?.status !== 'active') return;
    nowMs = Date.now();
    const timer = setInterval(() => {
      nowMs = Date.now();
    }, 1000);
    return () => clearInterval(timer);
  });

  // Sincronização periódica com o backend (20 s quando o WebSocket está conectado, 5 s em fallback),
  // igual ao `CodeActivityMonitorOverlay.tsx` do nuwell-frontend.
  $effect(() => {
    const activityId = activity?.id;
    if (!activityId) return;
    const intervalMs = socketStore.connectionStatus === 'connected' ? 20_000 : 5_000;
    const pollId = setInterval(() => {
      void codeActivityStore.refreshProgress({ silent: true });
    }, intervalMs);
    return () => clearInterval(pollId);
  });

  $effect(() => {
    const id = activity?.id;
    if (id && activity?.status === 'active') void pausa.sincronizar();
  });

  async function copyCode() {
    if (typeof navigator === 'undefined' || !navigator.clipboard) {
      copyError = txt('Selecione o código e copie manualmente.', 'Select the code and copy it manually.');
      return;
    }
    try {
      await navigator.clipboard.writeText(formattedAccessCode);
      copiedCode = true;
      copyError = null;
      registrarEvento('invite_copied');
      setTimeout(() => {
        copiedCode = false;
      }, 2000);
    } catch {
      copiedCode = false;
      copyError = txt(
        'Não foi possível copiar. Selecione o código e copie manualmente.',
        'Could not copy. Select the code and copy it manually.',
      );
    }
  }

  async function copyJoinInfo() {
    if (typeof navigator === 'undefined' || !navigator.clipboard) {
      copyError = txt('Selecione o link e copie manualmente.', 'Select the link and copy it manually.');
      return;
    }
    try {
      await navigator.clipboard.writeText(joinUrl);
      copiedJoin = true;
      copyError = null;
      registrarEvento('invite_copied');
      setTimeout(() => {
        copiedJoin = false;
      }, 2000);
    } catch {
      copiedJoin = false;
      copyError = txt('Não foi possível copiar o link.', 'Could not copy the link.');
    }
  }

  /**
   * Abre a superfície privada em outra janela. Sem `noopener`: o navegador
   * copia o `sessionStorage` da sessão para a nova janela, e é só por ele que a
   * rota descobre a atividade. Código e documentos nunca entram na URL.
   */
  function openTeacherWindow() {
    openWindowError = null;
    if (typeof window === 'undefined') return;
    const janela = window.open('/teacher-code', '_blank');
    if (!janela) {
      openWindowError = txt(
        'O navegador bloqueou a nova janela. Permita pop-ups para este site e tente novamente.',
        'The browser blocked the new window. Allow pop-ups for this site and try again.',
      );
      return;
    }
    try {
      janela.focus();
    } catch {
      // Alguns navegadores não deixam focar; a janela já foi aberta.
    }
  }
</script>

<aside
  class="code-activity-monitor"
  class:is-collapsed={janela.collapsed}
  style:left={`${janela.retangulo.x}px`}
  style:top={`${janela.retangulo.y}px`}
  style:width={janela.collapsed ? undefined : `${janela.retangulo.largura}px`}
  style:height={janela.collapsed ? undefined : `${janela.retangulo.altura}px`}
  style:--cam-font-scale={String(janela.fontScale)}
  aria-label="Monitor da atividade de código"
>
  <!-- svelte-ignore a11y_no_static_element_interactions -->
  <header
    class="cam-header"
    onpointerdown={(evento) => janela.iniciarGesto(evento, 'arrasto')}
    onpointermove={janela.moverGesto}
    onpointerup={janela.encerrarGesto}
    onpointercancel={janela.encerrarGesto}
  >
    <div class="cam-header-main">
      <span class="cam-drag-grip" aria-hidden="true" title="Arraste para mover">⋮⋮</span>
      <strong class="cam-header-title">Monitor da atividade</strong>
      {#if activity}
        <span class="cam-mode-badge" data-mode={activity.mode}>{modeLabel}</span>
      {:else if isStarting}
        <span class="cam-status-pill">Iniciando…</span>
      {/if}
    </div>

    <div class="cam-header-actions">
      <div class="cam-font-scale" role="group" aria-label="Tamanho da fonte" data-cam-no-drag>
        <button
          type="button"
          class="cam-font-btn"
          disabled={janela.fontAtMin}
          onclick={() => janela.ajustarEscalaFonte(janela.fontScale - ZOOM_STEP)}
          title="Diminuir fonte"
          aria-label="Diminuir fonte"
        >
          A−
        </button>
        <span class="cam-font-value" aria-live="polite">{janela.fontPercent}%</span>
        <button
          type="button"
          class="cam-font-btn"
          disabled={janela.fontAtMax}
          onclick={() => janela.ajustarEscalaFonte(janela.fontScale + ZOOM_STEP)}
          title="Aumentar fonte"
          aria-label="Aumentar fonte"
        >
          A+
        </button>
        <button
          type="button"
          class="cam-font-btn cam-font-reset"
          disabled={janela.fontAtDefault}
          onclick={() => janela.ajustarEscalaFonte(ZOOM_DEFAULT)}
          title="Restaurar tamanho padrão (100%)"
          aria-label="Restaurar tamanho da fonte"
        >
          ↺
        </button>
      </div>
      {#if activity}
        <button
          type="button"
          class="cam-icon-btn"
          onclick={() => {
            void codeActivityStore.refreshProgress();
          }}
          title="Atualizar progresso"
          aria-label="Atualizar progresso"
        >
          ↻
        </button>
      {/if}
      <button
        type="button"
        class="cam-toggle-btn"
        onclick={() => {
          janela.collapsed = !janela.collapsed;
        }}
        aria-expanded={!janela.collapsed}
      >
        {janela.collapsed ? 'Mostrar' : 'Ocultar'}
      </button>
      {#if !isActive && !isStarting}
        <button
          type="button"
          class="cam-icon-btn"
          onclick={() => codeActivityStore.dismissMonitor()}
          title="Fechar monitor"
          aria-label="Fechar monitor"
        >
          ✕
        </button>
      {/if}
    </div>
  </header>

  {#if !janela.collapsed}
    <div class="cam-body">
      {#if codeActivityStore.error}
        <div class="cam-error" role="alert">
          <span>{codeActivityStore.error}</span>
          <button
            type="button"
            class="cam-error-dismiss"
            onclick={() => codeActivityStore.clearError()}
            aria-label="Dispensar aviso"
          >
            ✕
          </button>
        </div>
      {/if}

      {#if isStarting && !activity}
        <p class="cam-loading" role="status">Conectando à sessão e iniciando atividade…</p>
      {/if}

      <section class="cam-session-hero" aria-label="Código de acesso da sessão">
        <div class="cam-session-code-card">
          <span class="cam-session-hero-label">{txt('Código de acesso', 'Access code')}</span>
          <strong class="cam-session-code">{formattedAccessCode}</strong>
          <div class="cam-join-row">
            <span class="cam-join-text">
              {txt('Alunos: acesse', 'Students: open')} <code>/join</code>
              {txt('com o código', 'with the code')} <strong>{formattedAccessCode}</strong>
            </span>
            <span class="cam-copy-actions">
              <button type="button" class="cam-copy-btn cam-copy-code" onclick={copyCode}>
                {copiedCode ? txt('Código copiado', 'Code copied') : txt('Copiar código', 'Copy code')}
              </button>
              {#if !localOrigin}<button type="button" class="cam-copy-btn" onclick={copyJoinInfo}>
                  {copiedJoin ? txt('Link copiado', 'Link copied') : txt('Copiar link', 'Copy link')}
                </button>{/if}
            </span>
          </div>
          {#if localOrigin}<p class="cam-local-note">
              {txt(
                'O link só funciona na máquina do professor; use o código.',
                'The link only works on the teacher’s machine; use the code.',
              )}
            </p>{/if}
          {#if copyError}<p class="cam-copy-error" role="alert">{copyError}</p>{/if}
        </div>

        {#if activity}
          <div class="cam-timer-panel">
            <div class="cam-timer-row">
              <span class="cam-timer-label">Tempo restante</span>
              <strong
                class="cam-timer-digits"
                class:is-low={isActive && remainingSeconds <= 30}
                class:is-ended={!isActive}
              >
                {isActive ? formattedRemaining : 'Encerrada'}
              </strong>
            </div>
            <div class="cam-timer-track" aria-hidden="true">
              <div class="cam-timer-fill" style:width={`${isActive ? remainingTimePercent : 0}%`}></div>
            </div>
          </div>
        {/if}
      </section>

      {#if activity && summary}
        <div class="cam-meta">
          <div class="cam-title-row">
            <strong class="cam-title">{activityTitle}</strong>
            {#if activity.language}
              <span class="cam-lang">{activity.language}</span>
            {/if}
          </div>
          {#if socketStore.connectionStatus !== 'connected'}
            <p class="cam-socket-note" role="status">
              {socketStore.connectionStatus === 'connecting'
                ? 'Conectando ao tempo real…'
                : 'Tempo real indisponível; use atualizar para sincronizar.'}
            </p>
          {/if}
        </div>

        <div class="cam-summary" aria-label="Resumo da turma">
          <div class="cam-stat">
            <span class="cam-stat-label">Conectados</span>
            <strong class="cam-stat-value">{summary.connected}</strong>
          </div>
          <div class="cam-stat">
            <span class="cam-stat-label">Concluídos</span>
            <strong class="cam-stat-value">{summary.completed}/{summary.total}</strong>
          </div>
          <div class="cam-stat">
            <span class="cam-stat-label">Média</span>
            <strong class="cam-stat-value">{Math.round(summary.averageProgress)}%</strong>
          </div>
        </div>

        {#if isActive}
          <div class="cam-draft-bar">
            <button
              type="button"
              class="cam-draft-toggle"
              aria-expanded={draftOpen}
              onclick={() => {
                draftOpen = !draftOpen;
              }}
            >
              {isGapCodeActivity
                ? draftOpen
                  ? 'Ocultar código do aluno'
                  : 'Ver código do aluno'
                : draftOpen
                  ? 'Ocultar edição livre'
                  : 'Edição livre do aluno'}
            </button>
            {#if isFreeCodeActivity}
              <span class="cam-draft-hint">Atividade livre</span>
            {:else if isGapCodeActivity}
              <span class="cam-draft-hint">Completar código</span>
            {/if}
            <button type="button" class="cam-draft-window" onclick={openTeacherWindow}>
              <span aria-hidden="true">↗</span>
              Abrir acompanhamento em outra janela
            </button>
          </div>
          {#if openWindowError}
            <p class="cam-window-error" role="alert">{openWindowError}</p>
          {/if}
          {#if draftOpen}
            {#key activity.id}
              <TeacherDraftPanel
                sessionId={activity.sessionId || sessionStore.sessionId}
                activityId={activity.id}
                {students}
                linguagem={activity.language}
              />
            {/key}
          {/if}
        {/if}

        <MonitorListaAlunos {students} stacked={isCompactStudentsView} />

        <footer class="cam-footer">
          {#if activity.status === 'active'}
            {#if pausa.erro}<span class="cam-pause-error" role="alert">{pausa.erro}</span>{/if}
            <button
              type="button"
              class="cam-secondary-btn cam-pause-btn"
              aria-pressed={pausa.pausada}
              disabled={pausa.ocupado}
              onclick={() => {
                void pausa.alternar();
              }}
            >
              {pausa.ocupado
                ? txt('Aguarde…', 'Please wait…')
                : pausa.pausada
                  ? txt('Retomar', 'Resume')
                  : txt('Pausar', 'Pause')}
            </button>
            <button
              type="button"
              class="cam-end-btn"
              disabled={isEnding}
              onclick={() => {
                void codeActivityStore.endCurrentActivity();
              }}
            >
              {isEnding ? 'Encerrando…' : 'Encerrar atividade'}
            </button>
          {:else}
            <span class="cam-ended-note">Atividade encerrada</span>
            <button type="button" class="cam-secondary-btn" onclick={() => codeActivityStore.dismissMonitor()}>
              Fechar
            </button>
          {/if}
        </footer>
      {/if}
    </div>

    {#each BORDAS_JANELA as borda (borda)}
      <button
        type="button"
        class={`cam-resize-handle borda-${borda}`}
        data-cam-no-drag
        aria-label={`Redimensionar monitor pela ${borda.length === 1 ? 'borda' : 'canto'} ${NOME_BORDA_JANELA[borda]}`}
        title="Arraste para redimensionar; use as setas do teclado"
        onpointerdown={(evento) => janela.iniciarGesto(evento, 'redimensionamento', borda)}
        onpointermove={janela.moverGesto}
        onpointerup={janela.encerrarGesto}
        onpointercancel={janela.encerrarGesto}
        onkeydown={(evento) => janela.redimensionarPeloTeclado(evento, borda)}
      ></button>
    {/each}
  {/if}
</aside>

<style>
  .code-activity-monitor {
    position: fixed;
    z-index: var(--layer-window);
    min-width: 340px;
    min-height: 260px;
    max-width: calc(100vw - 16px);
    max-height: calc(100dvh - 16px);
    display: flex;
    flex-direction: column;
    border: 1px solid var(--line-mid, var(--line));
    border-radius: var(--radius-lg, var(--radius-md));
    background: color-mix(in srgb, var(--panel) 96%, transparent);
    color: var(--ink);
    box-shadow: var(--shadow-panel, 0 16px 48px rgb(0 0 0 / 34%));
    backdrop-filter: blur(12px);
    -webkit-backdrop-filter: blur(12px);
    font-family: var(--font-ui);
    font-size: var(--font-size-md, 13px);
    container-type: inline-size;
    overflow: hidden;
  }

  .code-activity-monitor.is-collapsed {
    width: auto;
    height: auto;
    min-width: 0;
    min-height: 0;
    max-width: calc(100vw - 28px);
    container-type: normal;
  }

  .cam-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 6px;
    padding: 8px 10px;
    border-bottom: 1px solid var(--line);
    background: color-mix(in srgb, var(--panel) 88%, var(--ink) 4%);
    cursor: grab;
    touch-action: none;
    user-select: none;
    flex-shrink: 0;
  }

  .cam-header:active {
    cursor: grabbing;
  }

  .code-activity-monitor.is-collapsed .cam-header {
    border-bottom: none;
  }

  .cam-header-main {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 5px;
    min-width: 0;
  }

  .cam-drag-grip {
    color: var(--muted);
    font-weight: 700;
    letter-spacing: -0.08em;
    opacity: 0.7;
    padding-inline-end: 2px;
  }

  .cam-header-title {
    font-size: 0.96em;
    font-weight: 700;
    color: var(--ink);
    white-space: nowrap;
  }

  .cam-mode-badge,
  .cam-status-pill {
    padding: 2px 7px;
    border-radius: var(--radius-sm);
    font-size: 0.82em;
    font-weight: 700;
    letter-spacing: 0.04em;
    text-transform: uppercase;
    background: color-mix(in srgb, var(--accent) 14%, transparent);
    color: var(--accent);
  }

  .cam-mode-badge[data-mode='reconstruction'] {
    background: color-mix(in srgb, #d97706 16%, transparent);
    color: #b45309;
  }

  .cam-header-actions {
    display: flex;
    align-items: center;
    gap: 4px;
    flex-shrink: 0;
  }

  .cam-font-scale {
    display: inline-flex;
    align-items: center;
    gap: 1px;
    padding: 1px 3px;
    border: 1px solid var(--line);
    border-radius: var(--radius-sm);
    background: var(--panel);
  }

  .cam-font-btn {
    min-width: 24px;
    height: 22px;
    padding: 0 4px;
    border: 1px solid transparent;
    border-radius: var(--radius-sm);
    background: transparent;
    color: var(--ink);
    font-size: 0.82em;
    font-weight: 700;
    line-height: 1;
  }

  .cam-font-btn:hover:not(:disabled) {
    border-color: var(--line);
    background: var(--surface-hover, color-mix(in srgb, var(--ink) 6%, transparent));
    color: var(--accent);
  }

  .cam-font-btn:disabled {
    opacity: 0.35;
    cursor: default;
  }

  .cam-font-value {
    min-width: 36px;
    text-align: center;
    color: var(--muted);
    font-family: var(--font-mono, ui-monospace, monospace);
    font-size: 0.8em;
    font-weight: 700;
    font-variant-numeric: tabular-nums;
  }

  .cam-header button,
  .cam-body button {
    font: inherit;
    cursor: pointer;
  }

  .cam-icon-btn,
  .cam-toggle-btn,
  .cam-copy-btn,
  .cam-secondary-btn {
    border: 1px solid var(--line);
    border-radius: var(--radius-sm);
    background: var(--panel);
    color: var(--ink);
    padding: 4px 9px;
    font-size: 0.88em;
    line-height: 1.3;
  }

  .cam-icon-btn:hover,
  .cam-toggle-btn:hover,
  .cam-copy-btn:hover,
  .cam-secondary-btn:hover {
    border-color: var(--accent);
  }

  .cam-body {
    flex: 1;
    min-height: 0;
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 12px;
    padding: 14px 16px 16px;
    font-size: calc(var(--font-size-md, 13px) * var(--cam-font-scale, 1));
    overflow-x: hidden;
    overflow-y: auto;
  }

  .cam-session-hero {
    display: flex;
    flex-direction: column;
    gap: 12px;
    min-width: 0;
    padding: 14px;
    border: 1px solid color-mix(in srgb, var(--accent) 26%, var(--line));
    border-radius: var(--radius-md);
    background: color-mix(in srgb, var(--accent) 6%, var(--panel));
    flex-shrink: 0;
  }

  .cam-session-code-card {
    display: flex;
    flex-direction: column;
    gap: 8px;
    min-width: 0;
    padding: 14px 16px;
    border-radius: var(--radius-md);
    background: linear-gradient(
      135deg,
      color-mix(in srgb, var(--accent) 22%, #0c1726) 0%,
      color-mix(in srgb, var(--accent) 32%, #132238) 100%
    );
    color: #f8fafc;
    box-shadow: inset 0 1px 0 rgb(255 255 255 / 10%);
    overflow: hidden;
  }

  .cam-session-hero-label {
    font-size: min(calc(0.78rem * var(--cam-font-scale, 1)), 4.6cqw);
    font-weight: 800;
    letter-spacing: 0.12em;
    text-transform: uppercase;
    color: rgb(248 250 252 / 82%);
    text-align: center;
    overflow-wrap: anywhere;
  }

  .cam-session-code {
    display: block;
    max-width: 100%;
    font-family: var(--font-mono, ui-monospace, SFMono-Regular, Menlo, monospace);
    font-size: min(calc(clamp(2.6rem, 13cqw, 4.5rem) * var(--cam-font-scale, 1)), 13cqw);
    font-weight: 800;
    letter-spacing: 0.06em;
    line-height: 1.05;
    text-align: center;
    color: #ffffff;
    white-space: nowrap;
    font-variant-ligatures: none;
    user-select: all;
  }

  .cam-session-code-card .cam-join-row {
    color: rgb(248 250 252 / 84%);
    padding-top: 6px;
    border-top: 1px solid rgb(255 255 255 / 14%);
  }

  .cam-session-code-card .cam-join-text {
    min-width: 0;
    overflow-wrap: anywhere;
  }

  .cam-session-code-card .cam-join-text code,
  .cam-session-code-card .cam-join-text strong {
    color: #ffffff;
  }

  .cam-session-code-card .cam-copy-btn {
    background: rgb(255 255 255 / 12%);
    border-color: rgb(255 255 255 / 24%);
    color: #ffffff;
    font-weight: 600;
    flex-shrink: 0;
  }

  .cam-session-code-card .cam-copy-btn:hover {
    background: rgb(255 255 255 / 20%);
    border-color: #ffffff;
  }
  .cam-copy-actions {
    display: inline-flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 6px;
  }
  .cam-session-code-card .cam-copy-code {
    background: #ffffff;
    border-color: #ffffff;
    color: #0c1726;
  }
  .cam-local-note,
  .cam-copy-error {
    margin: 0;
    font-size: 0.82em;
    color: rgb(248 250 252 / 78%);
  }
  .cam-copy-error {
    color: #fecaca;
  }

  .cam-timer-panel {
    display: flex;
    flex-direction: column;
    gap: 8px;
    min-width: 0;
  }

  .cam-timer-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 8px 12px;
    min-width: 0;
  }

  .cam-timer-label {
    font-weight: 700;
    font-size: 0.92em;
    color: var(--ink);
    min-width: 0;
    overflow-wrap: anywhere;
  }

  .cam-timer-digits {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    min-height: 34px;
    padding: 0.2em 0.65em;
    border-radius: var(--radius-sm);
    background: color-mix(in srgb, var(--accent) 18%, #0f1d2e);
    color: #ffffff;
    font-family: var(--font-mono, ui-monospace, monospace);
    font-size: min(calc(1.12rem * var(--cam-font-scale, 1)), 8cqw);
    font-weight: 700;
    white-space: nowrap;
  }

  .cam-timer-digits.is-low {
    background: color-mix(in srgb, var(--danger) 85%, #1a0808);
    color: #ffffff;
  }

  .cam-timer-digits.is-ended {
    background: color-mix(in srgb, var(--ink) 12%, transparent);
    color: var(--muted);
  }

  .cam-timer-track {
    position: relative;
    height: 12px;
    overflow: hidden;
    border-radius: 999px;
    background: color-mix(in srgb, var(--ink) 12%, transparent);
  }

  .cam-timer-fill {
    height: 100%;
    border-radius: inherit;
    background: linear-gradient(90deg, color-mix(in srgb, var(--accent) 75%, #38bdf8), var(--accent));
    transition: width 240ms ease;
  }

  .cam-error {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 8px;
    padding: 8px 10px;
    border-radius: var(--radius-sm);
    border: 1px solid color-mix(in srgb, var(--danger) 45%, transparent);
    background: color-mix(in srgb, var(--danger) 10%, transparent);
    color: var(--ink);
    font-size: 0.92em;
  }

  .cam-error-dismiss {
    border: none;
    background: transparent;
    color: inherit;
    padding: 0 4px;
    line-height: 1.2;
  }

  .cam-loading,
  .cam-socket-note {
    margin: 0;
    color: var(--muted);
    font-size: 0.92em;
    overflow-wrap: anywhere;
  }

  .cam-meta {
    display: flex;
    flex-direction: column;
    gap: 6px;
    min-width: 0;
    flex-shrink: 0;
  }

  .cam-title-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 6px 10px;
    min-width: 0;
  }

  .cam-title {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .cam-lang {
    font-family: ui-monospace, monospace;
    font-size: 0.85em;
    color: var(--muted);
    flex-shrink: 0;
  }

  .cam-join-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 8px;
    min-width: 0;
    font-size: min(0.88em, 4.5cqw);
    color: var(--muted);
  }

  .cam-join-text code {
    font-family: ui-monospace, monospace;
    color: var(--ink);
  }

  .cam-summary {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 8.2em), 1fr));
    gap: 8px;
    min-width: 0;
    flex-shrink: 0;
  }

  .cam-draft-bar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 6px;
    min-width: 0;
    flex-shrink: 0;
  }

  .cam-draft-toggle {
    padding: 5px 10px;
    border: 1px solid var(--line);
    border-radius: var(--radius-sm);
    background: var(--panel);
    color: var(--ink);
    font-size: 0.88em;
    font-weight: 600;
  }

  .cam-draft-toggle:hover {
    border-color: var(--accent);
    color: var(--accent);
  }

  .cam-draft-hint {
    padding: 2px 7px;
    border-radius: var(--radius-pill);
    background: color-mix(in srgb, var(--accent) 12%, transparent);
    color: var(--accent);
    font-size: 0.78em;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.04em;
  }

  .cam-draft-window {
    margin-inline-start: auto;
    padding: 5px 10px;
    border: 1px solid color-mix(in srgb, var(--accent) 45%, var(--line));
    border-radius: var(--radius-sm);
    background: color-mix(in srgb, var(--accent) 8%, var(--panel));
    color: var(--accent);
    font-size: 0.82em;
    font-weight: 700;
    text-align: left;
  }

  .cam-draft-window:hover {
    border-color: var(--accent);
    background: color-mix(in srgb, var(--accent) 13%, var(--panel));
  }

  .cam-window-error {
    margin: 0;
    padding: 6px 8px;
    border: 1px solid color-mix(in srgb, var(--danger) 42%, var(--line));
    border-radius: var(--radius-sm);
    background: color-mix(in srgb, var(--danger) 8%, var(--panel));
    color: var(--ink);
    font-size: 0.8em;
    line-height: 1.4;
  }

  .cam-stat {
    display: flex;
    flex-direction: column;
    gap: 2px;
    min-width: 0;
    padding: 8px 10px;
    border: 1px solid var(--line);
    border-radius: var(--radius-sm);
    background: color-mix(in srgb, var(--ink) 3%, transparent);
  }

  .cam-stat-label {
    font-size: 0.8em;
    color: var(--muted);
    overflow-wrap: anywhere;
  }

  .cam-stat-value {
    font-size: 1.1em;
    overflow-wrap: anywhere;
  }

  .cam-footer {
    display: flex;
    align-items: center;
    justify-content: flex-end;
    gap: 8px;
    flex-shrink: 0;
  }

  .cam-ended-note {
    margin-inline-end: auto;
    color: var(--muted);
    font-size: 0.9em;
  }
  .cam-pause-error {
    margin-inline-end: auto;
    color: var(--danger);
    font-size: 0.85em;
  }
  .cam-pause-btn[aria-pressed='true'] {
    border-color: var(--accent);
    color: var(--accent);
  }

  .cam-end-btn {
    border: 1px solid color-mix(in srgb, var(--danger) 55%, transparent);
    border-radius: var(--radius-sm);
    background: color-mix(in srgb, var(--danger) 14%, transparent);
    color: var(--danger);
    padding: 6px 14px;
    font-weight: 700;
  }

  .cam-end-btn:hover:not(:disabled) {
    background: color-mix(in srgb, var(--danger) 22%, transparent);
  }

  .cam-end-btn:disabled {
    opacity: 0.6;
    cursor: not-allowed;
  }

  .cam-resize-handle {
    position: absolute;
    padding: 0;
    border: 0;
    background: transparent;
    touch-action: none;
  }

  .cam-resize-handle:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: -3px;
  }

  .cam-resize-handle.borda-s {
    left: 14px;
    right: 14px;
    width: auto;
    height: 6px;
    min-height: 0;
  }
  .cam-resize-handle.borda-s {
    top: auto;
    bottom: 0;
    height: 10px;
    cursor: ns-resize;
  }

  .cam-resize-handle.borda-e,
  .cam-resize-handle.borda-w {
    top: 14px;
    bottom: 14px;
    width: 10px;
    height: auto;
    min-height: 0;
  }
  .cam-resize-handle.borda-e {
    left: auto;
    right: 0;
    cursor: ew-resize;
  }
  .cam-resize-handle.borda-w {
    left: 0;
    right: auto;
    cursor: ew-resize;
  }

  .cam-resize-handle.borda-se,
  .cam-resize-handle.borda-sw {
    width: 20px;
    height: 20px;
    min-height: 0;
  }
  .cam-resize-handle.borda-se {
    top: auto;
    bottom: 0;
    left: auto;
    right: 0;
    cursor: nwse-resize;
  }
  .cam-resize-handle.borda-sw {
    top: auto;
    bottom: 0;
    left: 0;
    right: auto;
    cursor: nesw-resize;
  }

  .cam-resize-handle.borda-se::after {
    position: absolute;
    right: 5px;
    bottom: 5px;
    width: 12px;
    height: 12px;
    content: '';
    color: color-mix(in srgb, var(--muted) 75%, transparent);
    background:
      linear-gradient(135deg, transparent 58%, currentColor 59% 64%, transparent 65%),
      linear-gradient(135deg, transparent 38%, currentColor 39% 44%, transparent 45%);
  }
</style>
