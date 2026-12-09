<script lang="ts">
  import type { ActivityProgressUnit, CodeActivity, CodeActivityStudentStatus } from '$lib/backend/codeActivity';
  import {
    applyTypingAutocomplete,
    autoAdvanceLineBreaks,
    createTypingSessionModel,
    getTypingStats,
    isLineComplete,
    mapTypingCursorToDisplay,
    maxAllowedCursorPos,
    normalizeSequentialInput,
    resetTypingAutocompleteState,
    type TypingAutocompleteState,
  } from '../atividades/studentTypingEngine';

  export interface TypingProgressUpdate {
    linesCompleted: number;
    totalLines: number;
    completedUnits: number;
    totalUnits: number;
    unit: ActivityProgressUnit;
    progressPercent: number;
    status: CodeActivityStudentStatus;
    accuracy: number;
    /**
     * Quantidade de vezes que o aluno usou a tecla TAB para autocompletar
     * código nesta atividade (não confundir com abas do navegador).
     */
    tabCount: number;
  }

  interface Props {
    activity: CodeActivity;
    tabCount?: number;
    onprogress: (update: TypingProgressUpdate) => void;
  }

  let { activity, tabCount = 0, onprogress }: Props = $props();

  const displayText = $derived(
    activity.payload?.displayTextContent ?? activity.displayTextContent ?? activity.sourceCode ?? '',
  );
  const typingText = $derived(
    activity.payload?.typingTextContent ?? activity.typingTextContent ?? activity.sourceCode ?? '',
  );
  const model = $derived(createTypingSessionModel(displayText, typingText));

  let userInput = $state('');
  let cursorPos = $state(0);
  let localTabCount = $state(0);
  let autocompleteState = $state<TypingAutocompleteState>(resetTypingAutocompleteState());
  let lastActivityId = $state('');
  let textareaEl = $state<HTMLTextAreaElement | null>(null);

  $effect(() => {
    if (activity.id !== lastActivityId) {
      lastActivityId = activity.id;
      userInput = '';
      cursorPos = 0;
      localTabCount = tabCount;
      autocompleteState = resetTypingAutocompleteState();
      requestAnimationFrame(() => textareaEl?.focus());
    }
  });

  const stats = $derived(getTypingStats(model, userInput));
  const typableLines = $derived(model.executionPlan.filter((line) => line.canType));
  const totalTypableLines = $derived(Math.max(1, typableLines.length));
  const linesCompleted = $derived(
    typableLines.filter((line) => isLineComplete(model, userInput, line.lineIndex)).length,
  );

  const displayCursor = $derived(mapTypingCursorToDisplay(model, cursorPos));

  const displayLines = $derived.by(() => {
    const rawLines = model.displayText.split('\n');
    let offset = 0;
    return rawLines.map((text, lineIndex) => {
      const startOffset = offset;
      offset += text.length + 1;
      const planRow = model.displayLinePlan[lineIndex];
      const canType = planRow ? planRow.canType : true;
      const chars = Array.from(text).map((ch, charIdx) => {
        const displayIdx = startOffset + charIdx;
        const typingIdx = model.displayToTypingMap[displayIdx] ?? -1;
        let state: 'typed' | 'error' | 'current' | 'remaining' | 'ignored' = 'remaining';
        if (!canType || typingIdx === -1) {
          state = 'ignored';
        } else if (typingIdx < userInput.length) {
          state = userInput[typingIdx] === model.typingText[typingIdx] ? 'typed' : 'error';
        } else if (displayIdx === displayCursor) {
          state = 'current';
        }
        return { ch, state, isCursor: displayIdx === displayCursor };
      });
      const lineEndCursor = startOffset + text.length === displayCursor;
      return {
        lineIndex,
        canType,
        chars,
        lineEndCursor,
      };
    });
  });

  function buildProgressUpdate(): TypingProgressUpdate {
    const totalUnits = Math.max(1, stats.totalChars);
    return {
      linesCompleted,
      totalLines: Math.max(1, activity.totalLines || totalTypableLines),
      completedUnits: stats.correctChars,
      totalUnits,
      unit: 'chars',
      progressPercent: stats.progress,
      status: stats.completed ? 'done' : 'typing',
      accuracy: stats.accuracy,
      tabCount: localTabCount,
    };
  }

  function emitProgress() {
    onprogress(buildProgressUpdate());
  }

  function syncTextarea(value: string, pos: number) {
    if (!textareaEl) return;
    textareaEl.value = value;
    textareaEl.setSelectionRange(pos, pos);
  }

  function handleInput(event: Event) {
    const target = event.currentTarget as HTMLTextAreaElement;
    const normalized = normalizeSequentialInput(model, target.value);
    const advanced = autoAdvanceLineBreaks(model, normalized);
    const nextPos = maxAllowedCursorPos(model, advanced);
    userInput = advanced;
    cursorPos = nextPos;
    autocompleteState = resetTypingAutocompleteState();
    syncTextarea(advanced, nextPos);
    emitProgress();
  }

  function handleKeyDown(event: KeyboardEvent) {
    if (event.key === 'Tab') {
      event.preventDefault();
      const result = applyTypingAutocomplete({
        model,
        userInput,
        cursorPos,
        previousState: autocompleteState,
        backwards: event.shiftKey,
      });
      if (result) {
        userInput = result.value;
        cursorPos = result.cursor;
        // `tabCount` mede quantos autocompletes via tecla TAB o aluno acionou.
        localTabCount += 1;
        autocompleteState = result.state;
        syncTextarea(result.value, result.cursor);
        emitProgress();
      }
    }
  }

  function focusInput() {
    textareaEl?.focus();
  }
</script>

<div class="typing-activity">
  <div class="typing-toolbar">
    <div class="typing-metrics">
      <span class="metric-pill">
        Progresso: <strong>{stats.progress}%</strong>
      </span>
      <span class="metric-pill">
        Linhas: <strong>{linesCompleted}/{totalTypableLines}</strong>
      </span>
      <span class="metric-pill">
        Caracteres: <strong>{stats.correctChars}/{stats.totalChars}</strong>
      </span>
      {#if localTabCount > 0}
        <span class="metric-pill">
          TAB: <strong>{localTabCount}x</strong>
        </span>
      {/if}
    </div>
    <span class="typing-hint">Dica: pressione <kbd>Tab</kbd> para autocompletar a próxima palavra</span>
  </div>

  <!-- svelte-ignore a11y_click_events_have_key_events -->
  <!-- svelte-ignore a11y_no_static_element_interactions -->
  <div class="code-stage" onclick={focusInput}>
    <div class="code-lines" aria-hidden="true">
      {#each displayLines as line (line.lineIndex)}
        <div class="code-line" class:code-line-ignored={!line.canType}>
          <span class="line-number">{line.lineIndex + 1}</span>
          <span class="line-content">
            {#if line.chars.length === 0}
              <span class="char-empty">&nbsp;</span>
            {:else}
              {#each line.chars as token, idx (idx)}
                <span class="char char-{token.state}" class:char-cursor={token.isCursor}>{token.ch}</span>
              {/each}
            {/if}
            {#if line.lineEndCursor}
              <span class="cursor-caret"></span>
            {/if}
          </span>
        </div>
      {/each}
    </div>

    <textarea
      bind:this={textareaEl}
      class="typing-hidden-input"
      aria-label="Área de digitação do código"
      autocomplete="off"
      autocapitalize="off"
      spellcheck={false}
      value={userInput}
      oninput={handleInput}
      onkeydown={handleKeyDown}></textarea>
  </div>
</div>

<style>
  .typing-activity {
    display: flex;
    flex-direction: column;
    gap: 12px;
    height: 100%;
    min-height: 0;
  }

  .typing-toolbar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    padding: 10px 14px;
    background: var(--panel);
    border: 1px solid var(--line);
    border-radius: var(--radius-lg);
  }

  .typing-metrics {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
  }

  .metric-pill {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    padding: 4px 10px;
    border-radius: var(--radius-pill);
    background: var(--surface-sunken);
    border: 1px solid var(--line-soft);
    font-size: var(--font-size-md);
    color: var(--ink);
  }

  .metric-warn {
    background: var(--marked-bg);
    border-color: var(--marked-line);
    color: var(--marked-ink);
  }

  .typing-hint {
    font-size: var(--font-size-sm);
    color: var(--muted);
  }

  .typing-hint kbd {
    padding: 1px 5px;
    border-radius: var(--radius-xs);
    border: 1px solid var(--line-strong);
    background: var(--surface-sunken);
    font-family: var(--font-mono);
    font-size: var(--font-size-xs);
  }

  .code-stage {
    position: relative;
    flex: 1;
    min-height: 260px;
    overflow: auto;
    padding: 16px;
    background: var(--code-default-bg, #f8fafc);
    color: var(--code-default-fg, #0f172a);
    border: 1px solid var(--code-default-border, var(--line-strong));
    border-radius: var(--radius-lg);
    font-family: var(--font-mono);
    font-size: 14px;
    line-height: 1.6;
    cursor: text;
  }

  .code-stage:focus-within {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
  }

  .code-lines {
    display: flex;
    flex-direction: column;
    white-space: pre;
    user-select: none;
  }

  .code-line {
    display: flex;
    align-items: baseline;
    min-height: 1.6em;
  }

  .code-line-ignored {
    opacity: 0.65;
    font-style: italic;
  }

  .line-number {
    width: 3ch;
    margin-right: 16px;
    text-align: right;
    color: var(--muted, #64748b);
    flex-shrink: 0;
  }

  .line-content {
    position: relative;
    flex: 1;
  }

  .char-typed {
    color: #166534;
  }

  .char-error {
    color: #b91c1c;
    background: rgba(220, 38, 38, 0.14);
    border-radius: 2px;
  }

  .char-remaining {
    color: #94a3b8;
  }

  .char-ignored {
    color: #64748b;
  }

  .char-current,
  .char-cursor {
    color: var(--code-default-fg, #0f172a);
    background: color-mix(in srgb, var(--accent) 18%, transparent);
    border-bottom: 2px solid var(--accent);
  }

  .cursor-caret {
    display: inline-block;
    width: 2px;
    height: 1.15em;
    vertical-align: text-bottom;
    background: var(--accent);
    animation: caret-blink 1s step-end infinite;
  }

  @keyframes caret-blink {
    50% {
      opacity: 0;
    }
  }

  .typing-hidden-input {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    opacity: 0;
    resize: none;
    border: 0;
    padding: 0;
    margin: 0;
    background: transparent;
    color: transparent;
    caret-color: transparent;
    cursor: text;
  }
</style>
