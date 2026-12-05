<script lang="ts">
  /**
   * Janela dedicada ao acompanhamento do professor.
   *
   * A rota não recebe código nem credenciais pela URL: a sessão vem do
   * `sessionStorage` já usado por `sessionStore` (a nova janela herda a cópia do
   * navegador) e os documentos são lidos/gravados pelas APIs autenticadas de
   * atividade e rascunho. A mesma conexão realtime de `codeActivityStore` é
   * reaproveitada, sem um segundo mecanismo de sincronização.
   */
  import { onMount } from 'svelte';
  import { formatarCodigoAcesso } from '../../backend/codigoAcesso';
  import { codeActivityStore } from '../../backend/codeActivityStore.svelte';
  import { sessionStore } from '../../backend/sessionStore.svelte';
  import { socketStore } from '../../backend/socketStore.svelte';
  import TeacherDraftPanel from './TeacherDraftPanel.svelte';
  import {
    atividadeExpirada,
    calcularSegundosRestantes,
    formatarDuracao,
    formatarTituloAtividade,
    rotuloConexaoSocket,
    rotuloModoAtividade,
  } from './atividades/formatacao';

  type EstadoCarregamento = 'carregando' | 'pronto' | 'sem-sessao' | 'erro';

  let estado = $state<EstadoCarregamento>('carregando');
  let erro = $state('');
  let recarregando = $state(false);
  let nowMs = $state(Date.now());

  const sessao = $derived(sessionStore.sessionId.trim());
  const progresso = $derived(codeActivityStore.activeProgress);
  const atividade = $derived(progresso?.activity ?? null);
  const alunos = $derived(progresso?.students ?? []);
  const resumo = $derived(progresso?.summary ?? null);
  const expirada = $derived(atividadeExpirada(atividade, nowMs));
  const atividadeVisivel = $derived(atividade && atividade.status === 'active' && !expirada ? atividade : null);
  const codigo = $derived(atividade?.sessionCode || sessao);
  const codigoFormatado = $derived(formatarCodigoAcesso(codigo || '------'));
  const titulo = $derived(formatarTituloAtividade(atividade));
  const modo = $derived(rotuloModoAtividade(atividade?.mode ?? 'typing'));
  const restante = $derived(calcularSegundosRestantes(atividade, nowMs));
  const conexao = $derived(rotuloConexaoSocket(socketStore.connectionStatus));

  /** Carrega a sessão autenticada e a atividade ativa da mesma sessão do editor. */
  async function carregar(): Promise<void> {
    if (recarregando) return;
    recarregando = true;
    erro = '';

    const sessionId = sessionStore.sessionId.trim();
    if (!sessionId) {
      estado = 'sem-sessao';
      recarregando = false;
      return;
    }

    estado = 'carregando';
    try {
      // O GET sem `activityId` devolve a atividade ativa da sessão. Limpar o
      // progresso local evita recarregar a última atividade que esta janela viu
      // quando o professor já iniciou outra.
      codeActivityStore.dismissMonitor();
      // `ensureTeacherSession` renova o token pelo backend, liga a sessão e
      // assina a mesma atualização realtime usada pelo monitor do editor.
      await codeActivityStore.ensureTeacherSession();
      const carregado = await codeActivityStore.refreshProgress({ notFoundIsEmpty: true });
      if (!carregado) {
        // Sem atividade o endpoint não devolve progresso; um erro de rede/API
        // fica registrado no store e merece a tela de falha.
        if (codeActivityStore.error) {
          erro = codeActivityStore.error;
          estado = 'erro';
        } else {
          estado = 'pronto';
        }
        return;
      }
      if (carregado.activity.sessionId !== sessionId) {
        erro = 'A atividade carregada não pertence à sessão desta janela.';
        estado = 'erro';
        return;
      }
      estado = 'pronto';
    } catch (falha) {
      erro = falha instanceof Error ? falha.message : 'Não foi possível carregar a atividade.';
      estado = 'erro';
    } finally {
      recarregando = false;
    }
  }

  function fecharJanela(): void {
    window.close();
  }

  onMount(() => {
    void carregar();
  });

  // Relógio local só para o prazo exibido; não interfere na sincronização.
  $effect(() => {
    if (atividade?.status !== 'active') return;
    nowMs = Date.now();
    const relogio = setInterval(() => {
      nowMs = Date.now();
    }, 1000);
    return () => clearInterval(relogio);
  });

  // Mesmo fallback do monitor do editor: 20 s com WebSocket, 5 s sem ele.
  // A atualização realtime continua sendo a de `codeActivityStore`; o polling
  // só cobre a chegada de uma atividade nova e a perda do socket.
  $effect(() => {
    if (estado !== 'pronto') return;
    const intervalo = socketStore.connectionStatus === 'connected' ? 20_000 : 5_000;
    const sincronizacao = setInterval(() => {
      void codeActivityStore.refreshProgress({ silent: true, notFoundIsEmpty: true });
    }, intervalo);
    return () => clearInterval(sincronizacao);
  });
</script>

<svelte:head>
  <title>Acompanhamento do professor · nuwell.studio</title>
  <meta name="robots" content="noindex" />
</svelte:head>

<main class="tcw-page">
  <header class="tcw-topbar">
    <div class="tcw-brand">
      <span class="tcw-mark" aria-hidden="true">N</span>
      <div class="tcw-brand-copy">
        <p class="tcw-kicker">nuwell.studio</p>
        <h1>Acompanhamento do professor</h1>
      </div>
    </div>

    <div class="tcw-topbar-meta">
      {#if codigo}
        <span class="tcw-session">Sessão <strong>{codigoFormatado}</strong></span>
      {/if}
      <span class="tcw-connection" data-status={socketStore.connectionStatus} title="Conexão em tempo real">
        <span class="tcw-connection-dot" aria-hidden="true"></span>
        {conexao}
      </span>
      <button
        type="button"
        class="tcw-button tcw-button-secondary"
        disabled={recarregando || estado === 'sem-sessao'}
        onclick={() => {
          void carregar();
        }}
      >
        {recarregando ? 'Atualizando…' : 'Tentar novamente'}
      </button>
      <button type="button" class="tcw-button tcw-button-secondary" onclick={fecharJanela}> Fechar janela </button>
    </div>
  </header>

  {#if estado === 'carregando'}
    <section class="tcw-state" role="status" aria-live="polite">
      <span class="tcw-spinner" aria-hidden="true"></span>
      <h2>Carregando o acompanhamento…</h2>
      <p>Conectando à sessão e buscando a atividade de código ativa.</p>
    </section>
  {:else if estado === 'sem-sessao'}
    <section class="tcw-state" role="alert">
      <span class="tcw-state-icon" aria-hidden="true">!</span>
      <h2>Esta janela não encontrou a sessão do professor</h2>
      <p>
        Abra o acompanhamento pelo botão <strong>“Abrir acompanhamento em outra janela”</strong> no monitor da atividade.
        A sessão é herdada da janela principal pelo navegador, sem colocar código na URL.
      </p>
      <p class="tcw-state-hint">
        Se a janela foi aberta por um atalho ou link copiado, volte ao editor e abra novamente por lá.
      </p>
      <div class="tcw-state-actions">
        <button
          type="button"
          class="tcw-button tcw-button-primary"
          disabled={recarregando}
          onclick={() => {
            void carregar();
          }}
        >
          Tentar novamente
        </button>
        <button type="button" class="tcw-button tcw-button-secondary" onclick={fecharJanela}>Fechar janela</button>
      </div>
    </section>
  {:else if estado === 'erro'}
    <section class="tcw-state" role="alert">
      <span class="tcw-state-icon is-danger" aria-hidden="true">!</span>
      <h2>Não foi possível carregar a atividade</h2>
      <p>{erro || 'A sessão não respondeu. Verifique a conexão e tente novamente.'}</p>
      <div class="tcw-state-actions">
        <button
          type="button"
          class="tcw-button tcw-button-primary"
          disabled={recarregando}
          onclick={() => {
            void carregar();
          }}
        >
          {recarregando ? 'Tentando…' : 'Tentar novamente'}
        </button>
        <button type="button" class="tcw-button tcw-button-secondary" onclick={fecharJanela}>Fechar janela</button>
      </div>
    </section>
  {:else if !atividade}
    <section class="tcw-state" role="status">
      <span class="tcw-state-icon" aria-hidden="true">∅</span>
      <h2>Nenhuma atividade de código ativa nesta sessão</h2>
      <p>
        A sessão pode ter expirado ou a atividade pode ter sido encerrada. Inicie uma atividade na janela principal e
        use “Tentar novamente” aqui.
      </p>
      <div class="tcw-state-actions">
        <button
          type="button"
          class="tcw-button tcw-button-primary"
          disabled={recarregando}
          onclick={() => {
            void carregar();
          }}
        >
          {recarregando ? 'Atualizando…' : 'Tentar novamente'}
        </button>
        <button type="button" class="tcw-button tcw-button-secondary" onclick={fecharJanela}>Fechar janela</button>
      </div>
    </section>
  {:else if !atividadeVisivel}
    <section class="tcw-state" role="status">
      <span class="tcw-state-icon" aria-hidden="true">✓</span>
      <h2>Esta atividade foi encerrada</h2>
      <p>O acompanhamento e a correção ficam disponíveis enquanto a atividade estiver em andamento.</p>
      <div class="tcw-state-actions">
        <button
          type="button"
          class="tcw-button tcw-button-primary"
          disabled={recarregando}
          onclick={() => {
            void carregar();
          }}
        >
          {recarregando ? 'Atualizando…' : 'Tentar novamente'}
        </button>
        <button type="button" class="tcw-button tcw-button-secondary" onclick={fecharJanela}>Fechar janela</button>
      </div>
    </section>
  {:else}
    <section class="tcw-workspace" aria-label="Acompanhamento da atividade de código">
      <div class="tcw-activity-head">
        <div class="tcw-activity-copy">
          <p class="tcw-kicker">Atividade em andamento</p>
          <h2>{titulo}</h2>
          <p class="tcw-activity-meta">
            <span>{modo}</span>
            {#if atividadeVisivel.language}<span>{atividadeVisivel.language}</span>{/if}
            <span>Tempo restante {formatarDuracao(restante)}</span>
          </p>
        </div>
        {#if resumo}
          <div class="tcw-summary" aria-label="Resumo da turma">
            <div class="tcw-stat">
              <span>Conectados</span>
              <strong>{resumo.connected}</strong>
            </div>
            <div class="tcw-stat">
              <span>Concluídos</span>
              <strong>{resumo.completed}/{resumo.total}</strong>
            </div>
            <div class="tcw-stat">
              <span>Média</span>
              <strong>{Math.round(resumo.averageProgress)}%</strong>
            </div>
          </div>
        {/if}
      </div>

      <div class="tcw-canvas">
        {#key atividadeVisivel.id}
          <TeacherDraftPanel
            sessionId={atividadeVisivel.sessionId || sessao}
            activityId={atividadeVisivel.id}
            students={alunos}
            linguagem={atividadeVisivel.language}
          />
        {/key}
      </div>
    </section>
  {/if}
</main>

<style>
  .tcw-page {
    display: flex;
    flex-direction: column;
    min-height: 100dvh;
    background:
      radial-gradient(circle at 14% 0%, color-mix(in srgb, var(--accent) 9%, transparent), transparent 32rem),
      var(--canvas);
    color: var(--ink);
    font-family: var(--font-ui);
  }

  .tcw-topbar {
    position: sticky;
    top: 0;
    z-index: var(--layer-editor);
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 12px 20px;
    padding: 12px clamp(14px, 2.4vw, 28px);
    border-bottom: 1px solid var(--line);
    background: color-mix(in srgb, var(--panel) 94%, transparent);
    backdrop-filter: blur(12px);
    -webkit-backdrop-filter: blur(12px);
  }

  .tcw-brand {
    display: flex;
    align-items: center;
    gap: 12px;
    min-width: 0;
  }

  .tcw-mark {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 40px;
    height: 40px;
    flex: 0 0 40px;
    border-radius: 11px;
    background: var(--accent);
    color: #fff;
    font-family: var(--font-mono);
    font-size: 1.35rem;
    font-weight: 800;
    letter-spacing: -0.04em;
    box-shadow: 0 6px 18px color-mix(in srgb, var(--accent) 28%, transparent);
  }

  .tcw-brand-copy {
    min-width: 0;
  }

  .tcw-kicker {
    margin: 0;
    color: var(--muted);
    font-family: var(--font-mono);
    font-size: 0.68rem;
    font-weight: 700;
    letter-spacing: 0.12em;
    text-transform: uppercase;
  }

  .tcw-brand-copy h1 {
    margin: 1px 0 0;
    color: var(--ink);
    font-size: clamp(1.05rem, 1.8vw, 1.4rem);
    font-weight: 800;
    letter-spacing: -0.015em;
    line-height: 1.15;
  }

  .tcw-topbar-meta {
    display: flex;
    align-items: center;
    justify-content: flex-end;
    flex-wrap: wrap;
    gap: 8px;
    min-width: 0;
  }

  .tcw-session {
    padding: 4px 9px;
    border: 1px solid var(--line);
    border-radius: var(--radius-pill);
    background: var(--surface-sunken);
    color: var(--muted);
    font-family: var(--font-mono);
    font-size: 0.72rem;
    white-space: nowrap;
  }

  .tcw-session strong {
    color: var(--ink);
    letter-spacing: 0.04em;
  }

  .tcw-connection {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    color: var(--muted);
    font-size: 0.76rem;
    font-weight: 600;
    white-space: nowrap;
  }

  .tcw-connection-dot {
    width: 7px;
    height: 7px;
    border-radius: 50%;
    background: var(--muted);
    opacity: 0.55;
  }

  .tcw-connection[data-status='connected'] .tcw-connection-dot {
    background: #2f9e66;
    opacity: 1;
  }

  .tcw-connection[data-status='connecting'] .tcw-connection-dot {
    background: #d97706;
    opacity: 1;
  }

  .tcw-button {
    min-height: 30px;
    padding: 5px 11px;
    border-radius: var(--radius-sm);
    font-size: 0.8rem;
    font-weight: 700;
    white-space: nowrap;
  }

  .tcw-button:disabled {
    cursor: wait;
  }

  .tcw-button-primary {
    border: 1px solid var(--accent);
    background: var(--accent);
    color: #fff;
  }

  .tcw-button-primary:hover:not(:disabled) {
    filter: brightness(1.06);
  }

  .tcw-button-secondary {
    border: 1px solid var(--line);
    background: var(--panel);
    color: var(--ink);
  }

  .tcw-button-secondary:hover:not(:disabled) {
    border-color: var(--accent);
    color: var(--accent);
  }

  .tcw-state {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 10px;
    width: min(620px, 100%);
    min-height: 0;
    flex: 1;
    margin: 0 auto;
    padding: clamp(28px, 7vh, 80px) 24px;
    text-align: center;
  }

  .tcw-state h2 {
    margin: 0;
    color: var(--ink);
    font-size: clamp(1.15rem, 2.2vw, 1.55rem);
    font-weight: 800;
    letter-spacing: -0.015em;
  }

  .tcw-state p {
    max-width: 52ch;
    margin: 0;
    color: var(--muted);
    font-size: 0.94rem;
    line-height: 1.6;
  }

  .tcw-state p strong {
    color: var(--ink);
  }

  .tcw-state-hint {
    font-size: 0.84rem;
  }

  .tcw-state-icon {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 46px;
    height: 46px;
    border: 1px solid var(--line);
    border-radius: 50%;
    background: var(--surface-sunken);
    color: var(--muted);
    font-family: var(--font-mono);
    font-size: 1.1rem;
    font-weight: 800;
  }

  .tcw-state-icon.is-danger {
    border-color: color-mix(in srgb, var(--danger) 42%, var(--line));
    background: color-mix(in srgb, var(--danger) 9%, var(--panel));
    color: var(--danger);
  }

  .tcw-state-actions {
    display: flex;
    align-items: center;
    justify-content: center;
    flex-wrap: wrap;
    gap: 8px;
    margin-top: 8px;
  }

  .tcw-spinner {
    width: 34px;
    height: 34px;
    border: 3px solid color-mix(in srgb, var(--accent) 18%, var(--line));
    border-top-color: var(--accent);
    border-radius: 50%;
    animation: tcw-spin 720ms linear infinite;
  }

  @keyframes tcw-spin {
    to {
      transform: rotate(360deg);
    }
  }

  .tcw-workspace {
    display: flex;
    flex: 1;
    flex-direction: column;
    gap: 14px;
    width: min(1680px, 100%);
    min-height: 0;
    margin: 0 auto;
    padding: clamp(14px, 2vw, 24px);
  }

  .tcw-activity-head {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 12px 24px;
  }

  .tcw-activity-copy {
    min-width: 0;
  }

  .tcw-activity-copy h2 {
    margin: 2px 0 0;
    color: var(--ink);
    font-size: clamp(1.05rem, 1.8vw, 1.35rem);
    font-weight: 800;
    letter-spacing: -0.015em;
  }

  .tcw-activity-meta {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 4px 10px;
    margin: 5px 0 0;
    color: var(--muted);
    font-size: 0.8rem;
    font-variant-numeric: tabular-nums;
  }

  .tcw-activity-meta span + span::before {
    content: '·';
    margin-inline-end: 10px;
    color: var(--line-mid, var(--line));
  }

  .tcw-summary {
    display: flex;
    align-items: stretch;
    gap: 1px;
    overflow: hidden;
    border: 1px solid var(--line);
    border-radius: var(--radius-md);
    background: var(--line);
    flex-shrink: 0;
  }

  .tcw-stat {
    display: flex;
    flex-direction: column;
    gap: 1px;
    min-width: 92px;
    padding: 7px 12px;
    background: var(--panel);
  }

  .tcw-stat span {
    color: var(--muted);
    font-size: 0.64rem;
    font-weight: 700;
    letter-spacing: 0.04em;
    text-transform: uppercase;
  }

  .tcw-stat strong {
    color: var(--ink);
    font-family: var(--font-mono);
    font-size: 0.98rem;
    font-variant-numeric: tabular-nums;
  }

  .tcw-canvas {
    display: flex;
    flex: 1;
    min-height: 0;
  }

  /*
   * A superfície cresce para a janela inteira; o painel de rascunho continua
   * sendo o mesmo componente usado no monitor, apenas com mais espaço.
   */
  .tcw-canvas :global(.teacher-draft) {
    flex: 1;
    min-height: 0;
    padding: clamp(10px, 1.4vw, 16px);
    border-radius: var(--radius-lg, var(--radius-md));
    background: var(--panel);
    box-shadow: 0 10px 30px rgb(0 0 0 / 7%);
  }

  .tcw-canvas :global(.tdp-layout) {
    flex: 1;
    min-height: 0;
    align-items: stretch;
    grid-template-columns: minmax(230px, 0.68fr) minmax(0, 1.65fr);
  }

  .tcw-canvas :global(.tdp-sidebar) {
    min-height: 0;
  }

  .tcw-canvas :global(.tdp-student-list) {
    flex: 1;
    min-height: 0;
    max-height: none;
  }

  .tcw-canvas :global(.tdp-editor-pane) {
    min-height: 0;
  }

  .tcw-canvas :global(.tdp-code) {
    flex: 1;
    min-height: 210px;
    max-height: none;
  }

  @media (max-width: 760px) {
    .tcw-topbar-meta {
      justify-content: flex-start;
    }

    .tcw-canvas :global(.tdp-layout) {
      grid-template-columns: minmax(0, 1fr);
    }

    .tcw-canvas :global(.tdp-editor-pane) {
      padding-top: 10px;
      padding-left: 0;
      border-top: 1px solid var(--line);
      border-left: 0;
    }

    .tcw-summary {
      width: 100%;
    }

    .tcw-stat {
      flex: 1;
      min-width: 0;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .tcw-spinner {
      animation-duration: 1.6s;
    }
  }
</style>
