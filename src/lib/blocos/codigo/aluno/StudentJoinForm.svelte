<script lang="ts">
  let {
    accessCodeInput = $bindable(''),
    joining,
    joinError,
    onsubmit,
  }: {
    accessCodeInput: string;
    joining: boolean;
    joinError: string | null;
    onsubmit: (event: SubmitEvent) => void;
  } = $props();
</script>

<main class="gate-container">
  <section class="gate-card" aria-labelledby="join-heading">
    <div class="gate-brand">nuwell.studio · Sala do Aluno</div>
    <h1 id="join-heading" class="gate-title">Entrar na atividade</h1>
    <p class="gate-subtitle">Digite o código da sessão exibido pelo professor. Você não precisa informar seu nome.</p>

    <form class="gate-form" {onsubmit}>
      <label class="field">
        <span class="field-label">Código da sessão</span>
        <input
          type="text"
          class="field-input field-code"
          bind:value={accessCodeInput}
          placeholder="Ex: ABCD-2345"
          autocomplete="off"
          autocapitalize="characters"
          maxlength={64}
          required
        />
      </label>

      {#if joinError}
        <div class="gate-error" role="alert">{joinError}</div>
      {/if}

      <button type="submit" class="gate-submit" disabled={joining}>
        {joining ? 'Entrando...' : 'Entrar na sessão'}
      </button>
    </form>
  </section>
</main>

<style>
  .gate-container {
    flex: 1;
    display: grid;
    place-items: center;
    padding: 24px;
  }

  .gate-card {
    width: 100%;
    max-width: 420px;
    padding: 28px;
    background: var(--panel);
    border: 1px solid var(--line);
    border-radius: var(--radius-lg);
    box-shadow: var(--shadow-dialog);
    display: flex;
    flex-direction: column;
    gap: 14px;
  }

  .gate-brand {
    font-size: var(--font-size-sm);
    font-weight: 700;
    color: var(--accent);
    letter-spacing: 0.02em;
    text-transform: uppercase;
  }

  .gate-title {
    margin: 0;
    font-size: 22px;
    color: var(--ink);
  }

  .gate-subtitle {
    margin: 0;
    font-size: var(--font-size-md);
    color: var(--muted);
  }

  .gate-form {
    display: flex;
    flex-direction: column;
    gap: 14px;
    margin-top: 4px;
  }

  .field {
    display: flex;
    flex-direction: column;
    gap: 6px;
  }

  .field-label {
    font-size: var(--font-size-md);
    font-weight: 600;
    color: var(--ink);
  }

  .field-input {
    padding: 10px 12px;
    border: 1px solid var(--line-strong);
    border-radius: var(--radius-md);
    background: var(--panel);
    color: var(--ink);
    font-size: 14px;
    font-family: var(--font-ui);
  }

  .field-input:focus {
    outline: 2px solid var(--accent);
    outline-offset: 1px;
    border-color: var(--accent);
  }

  .field-code {
    font-family: var(--font-mono);
    font-size: 16px;
    font-weight: 700;
    letter-spacing: 0.1em;
    text-transform: uppercase;
  }

  .gate-error {
    padding: 10px 12px;
    border-radius: var(--radius-md);
    background: var(--danger-soft);
    border: 1px solid var(--danger-line);
    color: var(--danger);
    font-size: var(--font-size-md);
  }

  .gate-submit {
    padding: 11px 16px;
    border: 0;
    border-radius: var(--radius-md);
    background: var(--accent);
    color: var(--ink-inverse);
    font-size: 14px;
    font-weight: 600;
    cursor: pointer;
    transition: background var(--motion-fast) ease;
  }

  .gate-submit:hover:not(:disabled) {
    background: var(--accent-hover);
  }

  .gate-submit:disabled {
    opacity: 0.6;
    cursor: wait;
  }
</style>
