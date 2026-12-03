<script lang="ts">
  const SLOT_COUNT = 8;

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

  let slotEls = $state<(HTMLInputElement | null)[]>(Array.from({ length: SLOT_COUNT }, () => null));

  function cleanChars(raw: string): string {
    return raw
      .replace(/[^a-zA-Z0-9]/g, '')
      .toUpperCase()
      .slice(0, SLOT_COUNT);
  }

  function toSlots(raw: string): string[] {
    const clean = cleanChars(raw);
    return Array.from({ length: SLOT_COUNT }, (_, i) => clean[i] ?? '');
  }

  function formatSlots(chars: string[]): string {
    const left = chars.slice(0, 4).join('');
    const right = chars.slice(4).join('');
    return right ? `${left}-${right}` : left;
  }

  let slots = $state<string[]>(toSlots(accessCodeInput));

  $effect(() => {
    const external = cleanChars(accessCodeInput);
    const local = slots.join('');
    if (external !== local) {
      slots = toSlots(external);
    }
  });

  function commitSlots(next: string[]) {
    slots = next;
    accessCodeInput = formatSlots(next);
  }

  function fillFrom(startIndex: number, raw: string) {
    const chars = cleanChars(raw);
    if (!chars) {
      const cleared = [...slots];
      cleared[startIndex] = '';
      commitSlots(cleared);
      return;
    }
    const offset = chars.length === SLOT_COUNT ? 0 : startIndex;
    const next = chars.length === SLOT_COUNT ? Array.from({ length: SLOT_COUNT }, () => '') : [...slots];
    for (let i = 0; i < chars.length && offset + i < SLOT_COUNT; i += 1) {
      next[offset + i] = chars[i]!;
    }
    commitSlots(next);
    const nextIdx = Math.min(offset + chars.length, SLOT_COUNT - 1);
    slotEls[nextIdx]?.focus();
  }

  function handleInput(index: number, event: Event) {
    const input = event.currentTarget as HTMLInputElement;
    const clean = cleanChars(input.value);
    if (clean.length > 1) {
      fillFrom(index, clean);
      return;
    }
    const next = [...slots];
    next[index] = clean;
    input.value = clean;
    commitSlots(next);
    if (clean && index < SLOT_COUNT - 1) {
      slotEls[index + 1]?.focus();
    }
  }

  function handleKeyDown(index: number, event: KeyboardEvent) {
    if (event.key === 'Backspace') {
      if (!slots[index] && index > 0) {
        event.preventDefault();
        const next = [...slots];
        next[index - 1] = '';
        commitSlots(next);
        slotEls[index - 1]?.focus();
      }
    } else if (event.key === 'ArrowLeft' && index > 0) {
      event.preventDefault();
      slotEls[index - 1]?.focus();
    } else if (event.key === 'ArrowRight' && index < SLOT_COUNT - 1) {
      event.preventDefault();
      slotEls[index + 1]?.focus();
    }
  }

  function handlePaste(index: number, event: ClipboardEvent) {
    const text = event.clipboardData?.getData('text') ?? '';
    if (!text) return;
    event.preventDefault();
    fillFrom(index, text);
  }
</script>

<main class="gate-container">
  <section class="gate-card" aria-labelledby="join-heading">
    <div class="gate-brand">nuwell.studio · Sala do Aluno</div>
    <h1 id="join-heading" class="gate-title">Entrar na atividade</h1>
    <p class="gate-subtitle">Digite o código da sessão exibido pelo professor. Você não precisa informar seu nome.</p>

    <form class="gate-form" {onsubmit} novalidate>
      <div class="field">
        <label class="field-label" for="join-code-0">Código da sessão</label>
        <div class="code-slots" role="group" aria-label="8 caracteres do código">
          {#each [0, 1, 2, 3] as i (i)}
            <input
              bind:this={slotEls[i]}
              id={i === 0 ? 'join-code-0' : undefined}
              type="text"
              class="code-slot"
              inputmode="text"
              autocomplete="off"
              autocapitalize="characters"
              spellcheck="false"
              value={slots[i]}
              aria-label={i === 0 ? undefined : String(i + 1)}
              aria-invalid={joinError ? 'true' : undefined}
              disabled={joining}
              oninput={(e) => handleInput(i, e)}
              onkeydown={(e) => handleKeyDown(i, e)}
              onpaste={(e) => handlePaste(i, e)}
              onfocus={(e) => e.currentTarget.select()}
            />
          {/each}
          <span class="code-sep" aria-hidden="true">-</span>
          {#each [4, 5, 6, 7] as i (i)}
            <input
              bind:this={slotEls[i]}
              type="text"
              class="code-slot"
              inputmode="text"
              autocomplete="off"
              autocapitalize="characters"
              spellcheck="false"
              value={slots[i]}
              aria-label={String(i + 1)}
              aria-invalid={joinError ? 'true' : undefined}
              disabled={joining}
              oninput={(e) => handleInput(i, e)}
              onkeydown={(e) => handleKeyDown(i, e)}
              onpaste={(e) => handlePaste(i, e)}
              onfocus={(e) => e.currentTarget.select()}
            />
          {/each}
        </div>
      </div>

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
    max-width: 440px;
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
    gap: 8px;
  }

  .field-label {
    font-size: var(--font-size-md);
    font-weight: 600;
    color: var(--ink);
  }

  .code-slots {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr)) auto repeat(4, minmax(0, 1fr));
    align-items: center;
    gap: 6px;
  }

  .code-slot {
    width: 100%;
    height: 44px;
    padding: 0;
    border: 1px solid var(--line-strong);
    border-radius: var(--radius-md);
    background: var(--panel);
    color: var(--ink);
    font-family: var(--font-mono);
    font-size: 16px;
    font-weight: 700;
    text-align: center;
    font-variant-numeric: tabular-nums;
    text-transform: uppercase;
    transition:
      border-color var(--motion-fast) ease,
      background-color var(--motion-fast) ease;
  }

  .code-slot:focus {
    border-color: var(--accent);
    background: var(--accent-soft);
    outline: 2px solid var(--accent);
    outline-offset: 1px;
  }

  .code-slot[aria-invalid='true'] {
    border-color: var(--danger);
    background: var(--danger-soft);
  }

  .code-sep {
    color: var(--muted);
    font-family: var(--font-mono);
    font-size: 15px;
    font-weight: 600;
    text-align: center;
    user-select: none;
  }

  @media (max-width: 480px) {
    .gate-card {
      padding: 22px 18px;
    }

    .code-slots {
      gap: 4px;
    }

    .code-slot {
      height: 40px;
      font-size: 14px;
    }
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
