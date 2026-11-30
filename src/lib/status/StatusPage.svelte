<script lang="ts">
  import { onMount } from 'svelte';
  import { alvoSaude, MENSAGEM_SAUDE_INDISPONIVEL, verificarSaude, type ResultadoSaude } from './health';

  type Estado = 'ocioso' | 'checando' | 'pronto' | 'indisponivel';

  let estado = $state<Estado>('ocioso');
  let mensagem = $state('');
  let controlador: AbortController | null = null;

  const alvo = alvoSaude();

  const statusPainel = $derived(
    estado === 'checando'
      ? 'checking'
      : estado === 'pronto'
        ? 'ready'
        : estado === 'indisponivel'
          ? 'unavailable'
          : 'idle',
  );

  const rotulo = $derived(
    estado === 'checando'
      ? 'Validando contrato do backend...'
      : estado === 'pronto'
        ? 'Backend pronto e payload canônico validado.'
        : estado === 'indisponivel'
          ? MENSAGEM_SAUDE_INDISPONIVEL
          : 'Pronto para validar a rota de saúde.',
  );

  async function testarApi() {
    controlador?.abort();
    const proximo = new AbortController();
    controlador = proximo;
    estado = 'checando';
    mensagem = '';

    try {
      const resultado: ResultadoSaude = await verificarSaude(proximo.signal);
      if (proximo.signal.aborted) return;
      estado = resultado.estado;
      if (resultado.estado === 'indisponivel') mensagem = resultado.mensagem;
    } catch (falha) {
      if (proximo.signal.aborted) return;
      estado = 'indisponivel';
      mensagem = falha instanceof Error ? falha.message : MENSAGEM_SAUDE_INDISPONIVEL;
    } finally {
      if (!proximo.signal.aborted) controlador = null;
    }
  }

  onMount(() => () => controlador?.abort());
</script>

<svelte:head>
  <title>Status da API · NuWell</title>
  <meta name="robots" content="noindex" />
</svelte:head>

<main class="status-page">
  <section class="status-shell" aria-labelledby="titulo-status">
    <div class="status-topbar">
      <a class="status-brand" href="/" aria-label="Voltar ao editor">Nuwell</a>
      <span class="status-route">/status</span>
    </div>

    <header class="status-header">
      <p class="status-kicker">Diagnóstico</p>
      <h1 id="titulo-status">Status da API</h1>
      <p>Valide a ponte local do V2 sem ocupar as telas principais da aula.</p>
    </header>

    <section class="health-status" data-status={statusPainel} aria-labelledby="titulo-painel-saude">
      <div class="health-status-main">
        <span class="health-status-dot" aria-hidden="true"></span>
        <div class="health-status-copy">
          <h2 class="health-status-title" id="titulo-painel-saude">API</h2>
          <p class="health-status-detail" aria-live="polite">{rotulo}</p>
          <p class="health-status-target">Alvo: {alvo}</p>
        </div>
      </div>

      <button class="health-status-button" type="button" onclick={testarApi} disabled={estado === 'checando'}>
        {estado === 'checando' ? 'Testando...' : 'Testar API'}
      </button>
    </section>

    {#if estado === 'indisponivel' && mensagem}
      <p class="status-mensagem" role="alert">Detalhe: {mensagem}</p>
    {/if}

    <section class="status-contract" aria-label="Contrato validado pela página de status">
      <dl>
        <div>
          <dt>Endpoint</dt>
          <dd>GET /health</dd>
        </div>
        <div>
          <dt>Envelope</dt>
          <dd>{'{ success, data, requestId }'}</dd>
        </div>
        <div>
          <dt>Alvo</dt>
          <dd>{alvo}</dd>
        </div>
      </dl>
    </section>
  </section>
</main>

<style>
  .status-page {
    min-height: 100svh;
    padding: clamp(1.25rem, 4vw, 3rem);
    color: var(--ink);
    background:
      linear-gradient(var(--line-soft) 1px, transparent 1px),
      linear-gradient(90deg, var(--line-soft) 1px, transparent 1px), var(--canvas);
    background-size: 44px 44px;
    font-family: var(--font-ui);
    font-size: var(--font-size-lg);
  }

  .status-shell {
    display: grid;
    gap: 1.25rem;
    width: min(780px, 100%);
    margin: 0 auto;
  }

  .status-topbar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 1rem;
  }

  .status-brand,
  .status-route,
  .status-kicker,
  .health-status-title,
  .health-status-button,
  .status-contract dt,
  .status-contract dd {
    font-family: var(--font-mono);
  }

  .status-brand {
    color: var(--ink);
    font-weight: 800;
    letter-spacing: 0.08em;
    text-decoration: none;
    text-transform: uppercase;
    border-radius: var(--radius-sm);
  }

  .status-brand:hover {
    color: var(--accent);
  }

  .status-brand:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 3px;
  }

  .status-route {
    color: var(--muted);
    font-size: 0.78rem;
  }

  .status-header {
    display: grid;
    gap: 0.55rem;
    padding-block: clamp(1.5rem, 5vw, 3.5rem) 0.25rem;
  }

  .status-kicker,
  .status-header p,
  .status-header h1 {
    margin: 0;
  }

  .status-kicker {
    color: var(--accent);
    font-size: 0.72rem;
    font-weight: 800;
    letter-spacing: 0.12em;
    text-transform: uppercase;
  }

  .status-header h1 {
    max-width: 12ch;
    color: var(--ink);
    font-size: clamp(2.5rem, 8vw, 5rem);
    line-height: 0.95;
    text-transform: uppercase;
  }

  .status-header p {
    max-width: 58ch;
    color: var(--muted);
    font-size: 1rem;
    line-height: 1.65;
  }

  .health-status {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 1rem;
    padding: 1rem;
    border: 1px solid var(--line);
    border-radius: var(--radius-md);
    background: var(--panel);
    box-shadow: var(--shadow-tile);
  }

  .health-status-main {
    display: flex;
    align-items: center;
    gap: 0.8rem;
    min-width: 0;
  }

  .health-status-dot {
    width: 0.7rem;
    height: 0.7rem;
    flex: 0 0 auto;
    border-radius: var(--radius-pill);
    background: var(--muted);
    box-shadow: 0 0 0 0.35rem var(--surface-sunken);
  }

  .health-status[data-status='ready'] .health-status-dot {
    background: var(--success);
    box-shadow: 0 0 0 0.35rem color-mix(in srgb, var(--success) 18%, #ffffff);
  }

  .health-status[data-status='checking'] .health-status-dot {
    background: var(--accent);
    animation: healthPulse 1s ease-in-out infinite;
  }

  .health-status[data-status='unavailable'] .health-status-dot {
    background: var(--danger);
    box-shadow: 0 0 0 0.35rem var(--danger-soft);
  }

  @keyframes healthPulse {
    0%,
    100% {
      opacity: 1;
    }

    50% {
      opacity: 0.45;
    }
  }

  .health-status-copy {
    display: grid;
    gap: 0.15rem;
    min-width: 0;
  }

  .health-status-title {
    margin: 0;
    color: var(--ink);
    font-size: 0.72rem;
    font-weight: 800;
    letter-spacing: 0.08em;
    text-transform: uppercase;
  }

  .health-status-detail,
  .health-status-target,
  .status-mensagem {
    margin: 0;
    color: var(--muted);
    font-size: 0.86rem;
    line-height: 1.35;
  }

  .health-status-target,
  .status-mensagem {
    overflow-wrap: anywhere;
  }

  .status-mensagem {
    color: var(--danger);
  }

  .health-status-button {
    flex: 0 0 auto;
    min-height: 2.4rem;
    padding: 0 1rem;
    border: 1px solid var(--line);
    border-radius: var(--radius-control);
    background: var(--surface-sunken);
    color: var(--ink);
    font-size: 0.72rem;
    font-weight: 800;
    letter-spacing: 0.05em;
    cursor: pointer;
  }

  .health-status-button:hover:not(:disabled) {
    border-color: var(--accent);
    background: var(--surface-hover);
    color: var(--accent);
  }

  .health-status-button:disabled {
    cursor: wait;
    opacity: 0.72;
  }

  .health-status-button:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
  }

  .status-contract {
    padding: 1rem;
    border: 1px solid var(--line);
    border-radius: var(--radius-md);
    background: var(--panel);
  }

  .status-contract dl {
    display: grid;
    gap: 0.75rem;
    margin: 0;
  }

  .status-contract div {
    display: grid;
    grid-template-columns: minmax(8rem, 0.45fr) 1fr;
    gap: 1rem;
    align-items: baseline;
  }

  .status-contract dt,
  .status-contract dd {
    margin: 0;
    font-size: 0.78rem;
    line-height: 1.45;
  }

  .status-contract dt {
    color: var(--muted);
  }

  .status-contract dd {
    color: var(--ink);
    overflow-wrap: anywhere;
  }

  @media (max-width: 620px) {
    .health-status,
    .status-contract div {
      grid-template-columns: 1fr;
    }

    .health-status {
      align-items: stretch;
      flex-direction: column;
    }

    .health-status-button {
      width: 100%;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .health-status-dot {
      animation: none !important;
    }
  }
</style>
