<script lang="ts">
  import type { ActivityProgressUnit, CodeActivity, CodeActivityStudentStatus } from '$lib/backend/codeActivity';
  import {
    createCodeReconstructionEngine,
    type CodeReconstructionEngine,
    type CodeReconstructionEntry,
    type CodeReconstructionProgress,
    type CodeReconstructionVerifyResult,
  } from '../atividades/codeReconstructionEngine';

  export interface ReconstructionProgressUpdate {
    linesCompleted: number;
    totalLines: number;
    completedUnits: number;
    totalUnits: number;
    unit: ActivityProgressUnit;
    progressPercent: number;
    status: CodeActivityStudentStatus;
  }

  interface Props {
    activity: CodeActivity;
    onprogress: (update: ReconstructionProgressUpdate) => void;
  }

  let { activity, onprogress }: Props = $props();

  const sourceCode = $derived(activity.sourceCode || activity.payload?.sourceCode || '');

  let engine = $state<CodeReconstructionEngine | null>(null);
  let entries = $state<CodeReconstructionEntry[]>([]);
  let progress = $state<CodeReconstructionProgress>({
    hits: 0,
    totalLines: 0,
    percent: 0,
    completed: false,
  });
  let lastVerify = $state<CodeReconstructionVerifyResult | null>(null);
  let draggedPosition = $state<number | null>(null);
  let dragOverPosition = $state<number | null>(null);
  let lastActivityId = $state('');

  $effect(() => {
    if (activity.id !== lastActivityId) {
      lastActivityId = activity.id;
      const nextEngine = createCodeReconstructionEngine(sourceCode);
      engine = nextEngine;
      entries = nextEngine.getOrderedEntries();
      progress = nextEngine.getProgress();
      lastVerify = null;
      draggedPosition = null;
      dragOverPosition = null;
      // Quando o código tem apenas 1 linha, não há o que reordenar: verifica e conclui automaticamente (como no nuwell-frontend).
      if (progress.totalLines <= 1) {
        const verified = nextEngine.verify();
        lastVerify = verified;
        entries = nextEngine.getOrderedEntries();
        progress = nextEngine.getProgress();
        emitProgress(progress);
      }
    }
  });

  function emitProgress(nextProgress: CodeReconstructionProgress) {
    const total = Math.max(1, nextProgress.totalLines || activity.totalLines || 1);
    const update: ReconstructionProgressUpdate = {
      linesCompleted: nextProgress.hits,
      totalLines: total,
      completedUnits: nextProgress.hits,
      totalUnits: total,
      unit: activity.payload?.unit ?? 'lines',
      progressPercent: nextProgress.percent,
      status: nextProgress.completed ? 'done' : 'typing',
    };
    onprogress(update);
  }

  function findAdjacentUnlockedPosition(fromPosition: number, direction: -1 | 1): number | null {
    let cursor = fromPosition + direction;
    while (cursor >= 0 && cursor < entries.length) {
      if (!entries[cursor].locked) return cursor;
      cursor += direction;
    }
    return null;
  }

  function moveEntry(fromPosition: number, toPosition: number | null) {
    if (!engine || toPosition === null || fromPosition === toPosition) return;
    entries = engine.move(fromPosition, toPosition);
    progress = engine.getProgress();
  }

  function handleLineKeyDown(event: KeyboardEvent, position: number) {
    if (entries[position]?.locked) return;
    if (event.key === 'ArrowUp') {
      event.preventDefault();
      moveEntry(position, findAdjacentUnlockedPosition(position, -1));
    } else if (event.key === 'ArrowDown') {
      event.preventDefault();
      moveEntry(position, findAdjacentUnlockedPosition(position, 1));
    }
  }

  function handleVerify() {
    if (!engine) return;
    const result = engine.verify();
    lastVerify = result;
    entries = engine.getOrderedEntries();
    progress = engine.getProgress();
    emitProgress(progress);
  }

  function handleReset() {
    if (!engine) return;
    progress = engine.reset();
    entries = engine.getOrderedEntries();
    lastVerify = null;
    draggedPosition = null;
    dragOverPosition = null;
    emitProgress(progress);
  }

  function handleDragStart(event: DragEvent, position: number) {
    if (entries[position]?.locked) {
      event.preventDefault();
      return;
    }
    draggedPosition = position;
    if (event.dataTransfer) {
      event.dataTransfer.effectAllowed = 'move';
      event.dataTransfer.setData('text/plain', String(position));
    }
  }

  function handleDragOver(event: DragEvent, position: number) {
    if (draggedPosition === null || entries[position]?.locked) return;
    event.preventDefault();
    dragOverPosition = position;
  }

  function handleDrop(event: DragEvent, targetPosition: number) {
    event.preventDefault();
    const from = draggedPosition;
    draggedPosition = null;
    dragOverPosition = null;
    if (from === null || from === targetPosition || entries[targetPosition]?.locked) return;
    moveEntry(from, targetPosition);
  }

  function handleDragEnd() {
    draggedPosition = null;
    dragOverPosition = null;
  }
</script>

<div class="reconstruction-activity">
  <div class="reconstruction-toolbar">
    <div class="reconstruction-metrics">
      <span class="metric-pill">
        Acertos: <strong>{progress.hits}/{progress.totalLines}</strong>
      </span>
      <span class="metric-pill">
        Progresso: <strong>{progress.percent}%</strong>
      </span>
    </div>

    <div class="reconstruction-actions">
      <button type="button" class="btn-secondary" onclick={handleReset}> Reiniciar </button>
      <button type="button" class="btn-primary" onclick={handleVerify}> Verificar </button>
    </div>
  </div>

  {#if lastVerify}
    <div class="verify-banner" class:verify-success={lastVerify.completed} role="status" aria-live="polite">
      {#if lastVerify.completed}
        Todas as {lastVerify.totalLines} linhas estão na ordem correta!
      {:else}
        {lastVerify.hits} de {lastVerify.totalLines} linhas travadas na posição correta ({lastVerify.wrong} restante{lastVerify.wrong ===
        1
          ? ''
          : 's'}).
      {/if}
    </div>
  {/if}

  <ul class="line-list" aria-label="Linhas para ordenar">
    {#each entries as entry (entry.lineId)}
      {@const canMoveUp = !entry.locked && findAdjacentUnlockedPosition(entry.position, -1) !== null}
      {@const canMoveDown = !entry.locked && findAdjacentUnlockedPosition(entry.position, 1) !== null}
      <!-- svelte-ignore a11y_no_noninteractive_element_interactions, a11y_no_noninteractive_tabindex -->
      <li
        class="line-item"
        class:line-locked={entry.locked}
        class:line-wrong={lastVerify !== null && !entry.locked}
        class:line-dragging={draggedPosition === entry.position}
        class:line-drag-over={dragOverPosition === entry.position && draggedPosition !== entry.position}
        draggable={!entry.locked}
        tabindex={entry.locked ? -1 : 0}
        onkeydown={(e) => handleLineKeyDown(e, entry.position)}
        ondragstart={(e) => handleDragStart(e, entry.position)}
        ondragover={(e) => handleDragOver(e, entry.position)}
        ondrop={(e) => handleDrop(e, entry.position)}
        ondragend={handleDragEnd}
      >
        <span class="line-pos" aria-hidden="true">{entry.position + 1}</span>
        <code class="line-code">{(progress.completed ? entry.text : entry.text.trimStart()) || ' '}</code>
        <div class="line-controls">
          {#if entry.locked}
            <span class="lock-badge">Correta</span>
          {:else}
            <button
              type="button"
              class="move-btn"
              aria-label={`Mover linha ${entry.position + 1} para cima`}
              disabled={!canMoveUp}
              onclick={() => moveEntry(entry.position, findAdjacentUnlockedPosition(entry.position, -1))}
            >
              ↑
            </button>
            <button
              type="button"
              class="move-btn"
              aria-label={`Mover linha ${entry.position + 1} para baixo`}
              disabled={!canMoveDown}
              onclick={() => moveEntry(entry.position, findAdjacentUnlockedPosition(entry.position, 1))}
            >
              ↓
            </button>
          {/if}
        </div>
      </li>
    {/each}
  </ul>
</div>

<style>
  .reconstruction-activity {
    display: flex;
    flex-direction: column;
    gap: 12px;
    height: 100%;
    min-height: 0;
  }

  .reconstruction-toolbar {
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

  .reconstruction-metrics {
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

  .reconstruction-actions {
    display: flex;
    gap: 8px;
  }

  .btn-primary,
  .btn-secondary {
    padding: 7px 14px;
    border-radius: var(--radius-md);
    font-size: var(--font-size-md);
    font-weight: 600;
    cursor: pointer;
    border: 1px solid transparent;
    transition:
      background var(--motion-fast) ease,
      border-color var(--motion-fast) ease;
  }

  .btn-primary {
    background: var(--accent);
    color: var(--ink-inverse);
  }

  .btn-primary:hover {
    background: var(--accent-hover);
  }

  .btn-secondary {
    background: var(--panel);
    color: var(--ink);
    border-color: var(--line-strong);
  }

  .btn-secondary:hover {
    background: var(--surface-hover);
  }

  .verify-banner {
    padding: 9px 14px;
    border-radius: var(--radius-md);
    background: var(--marked-bg);
    border: 1px solid var(--marked-line);
    color: var(--marked-ink);
    font-size: var(--font-size-md);
  }

  .verify-banner.verify-success {
    background: #ecfdf5;
    border-color: #6ee7b7;
    color: #065f46;
  }

  .line-list {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 6px;
    overflow-y: auto;
  }

  .line-item {
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 8px 12px;
    background: var(--panel);
    border: 1px solid var(--line);
    border-radius: var(--radius-md);
    cursor: grab;
    transition:
      border-color var(--motion-fast) ease,
      background var(--motion-fast) ease;
  }

  .line-item:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 1px;
  }

  .line-item.line-locked {
    background: #f0fdf4;
    border-color: #86efac;
    cursor: default;
  }

  .line-item.line-wrong {
    border-color: var(--marked-line);
  }

  .line-item.line-dragging {
    opacity: 0.5;
  }

  .line-item.line-drag-over {
    border-color: var(--accent);
    background: var(--accent-soft);
  }

  .line-pos {
    width: 26px;
    height: 26px;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    border-radius: var(--radius-sm);
    background: var(--surface-sunken);
    color: var(--muted);
    font-size: var(--font-size-sm);
    font-weight: 600;
    flex-shrink: 0;
  }

  .line-code {
    flex: 1;
    min-width: 0;
    font-family: var(--font-mono);
    font-size: 13px;
    color: var(--ink);
    white-space: pre-wrap;
    word-break: break-word;
  }

  .line-controls {
    display: flex;
    align-items: center;
    gap: 4px;
    flex-shrink: 0;
  }

  .lock-badge {
    padding: 2px 8px;
    border-radius: var(--radius-pill);
    background: #dcfce7;
    color: #166534;
    font-size: var(--font-size-xs);
    font-weight: 600;
  }

  .move-btn {
    width: 28px;
    height: 28px;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    border: 1px solid var(--line-strong);
    border-radius: var(--radius-sm);
    background: var(--surface-sunken);
    color: var(--ink);
    font-size: 13px;
    cursor: pointer;
  }

  .move-btn:hover:not(:disabled) {
    background: var(--surface-hover);
    border-color: var(--accent);
  }

  .move-btn:disabled {
    opacity: 0.35;
    cursor: not-allowed;
  }
</style>
