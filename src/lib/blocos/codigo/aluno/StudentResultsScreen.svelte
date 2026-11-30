<script lang="ts">
  import type { ActivityProgressUnit, CodeActivity } from '$lib/backend/codeActivity';
  import {
    formatarDuracao,
    formatarTituloAtividade,
    rotuloModoAtividade,
    rotuloUnidadeAtividade,
  } from '../atividades/formatacao';

  interface Props {
    activity: CodeActivity;
    studentName: string;
    progressPercent: number;
    linesCompleted: number;
    totalLines: number;
    completedUnits: number;
    totalUnits: number;
    unit: ActivityProgressUnit;
    accuracy?: number;
    tabCount: number;
    elapsedSeconds: number;
    remainingSeconds: number;
    endedByHost?: boolean;
    onreturn: () => void;
  }

  let {
    activity,
    studentName,
    progressPercent,
    linesCompleted,
    totalLines,
    completedUnits,
    totalUnits,
    unit,
    accuracy,
    tabCount,
    elapsedSeconds,
    remainingSeconds,
    endedByHost = false,
    onreturn,
  }: Props = $props();

  const formatDuration = formatarDuracao;
  const isCompleted = $derived(progressPercent >= 100);
  const modeLabel = $derived(rotuloModoAtividade(activity.mode));
  const unitLabel = $derived(rotuloUnidadeAtividade(unit, true));
  const activityTitle = $derived(formatarTituloAtividade(activity));
</script>

<section class="results-card" aria-labelledby="results-heading">
  <div class="results-header">
    <span class="results-badge" class:results-badge-done={isCompleted}>
      {isCompleted ? 'Concluído' : endedByHost ? 'Atividade encerrada' : 'Tempo esgotado'}
    </span>
    <h2 id="results-heading" class="results-title">
      {isCompleted ? `Parabéns, ${studentName}!` : `Resumo da atividade, ${studentName}`}
    </h2>
    <p class="results-subtitle">
      {activityTitle} · {modeLabel} ({activity.language})
    </p>
  </div>

  <div class="results-grid">
    <div class="stat-box">
      <span class="stat-label">Progresso</span>
      <strong class="stat-value">{Math.round(progressPercent)}%</strong>
    </div>

    <div class="stat-box">
      <span class="stat-label">Linhas concluídas</span>
      <strong class="stat-value">{linesCompleted} / {totalLines}</strong>
    </div>

    <div class="stat-box">
      <span class="stat-label">{unitLabel}</span>
      <strong class="stat-value">{completedUnits} / {totalUnits}</strong>
    </div>

    {#if typeof accuracy === 'number'}
      <div class="stat-box">
        <span class="stat-label">Precisão</span>
        <strong class="stat-value">{Math.round(accuracy)}%</strong>
      </div>
    {/if}

    <!-- `tabCount` refere-se à tecla TAB (autocompletar na digitação), não a abas do navegador. -->
    {#if activity.mode === 'typing'}
      <div class="stat-box">
        <span class="stat-label">Usos de TAB</span>
        <strong class="stat-value">{tabCount}x</strong>
      </div>
    {/if}

    <div class="stat-box">
      <span class="stat-label">Tempo decorrido</span>
      <strong class="stat-value">{formatDuration(elapsedSeconds)}</strong>
    </div>

    <div class="stat-box">
      <span class="stat-label">Tempo restante</span>
      <strong class="stat-value">{formatDuration(remainingSeconds)}</strong>
    </div>
  </div>

  <div class="results-footer">
    <button type="button" class="btn-return" onclick={onreturn}> Aguardar próxima atividade </button>
  </div>
</section>

<style>
  .results-card {
    max-width: 680px;
    width: 100%;
    margin: 24px auto;
    padding: 28px;
    background: var(--panel);
    border: 1px solid var(--line);
    border-radius: var(--radius-lg);
    box-shadow: var(--shadow-preview);
    display: flex;
    flex-direction: column;
    gap: 22px;
  }

  .results-header {
    display: flex;
    flex-direction: column;
    gap: 6px;
  }

  .results-badge {
    align-self: flex-start;
    padding: 3px 10px;
    border-radius: var(--radius-pill);
    background: var(--marked-bg);
    color: var(--marked-ink);
    font-size: var(--font-size-sm);
    font-weight: 600;
  }

  .results-badge-done {
    background: #dcfce7;
    color: #166534;
  }

  .results-title {
    margin: 0;
    font-size: 22px;
    color: var(--ink);
  }

  .results-subtitle {
    margin: 0;
    font-size: var(--font-size-md);
    color: var(--muted);
  }

  .results-grid {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(140px, 1fr));
    gap: 12px;
  }

  .stat-box {
    padding: 12px 14px;
    background: var(--surface-sunken);
    border: 1px solid var(--line-soft);
    border-radius: var(--radius-md);
    display: flex;
    flex-direction: column;
    gap: 4px;
  }

  .stat-label {
    font-size: var(--font-size-sm);
    color: var(--muted);
  }

  .stat-value {
    font-size: 20px;
    color: var(--ink);
  }

  .results-footer {
    display: flex;
    justify-content: flex-end;
  }

  .btn-return {
    padding: 10px 18px;
    border: 0;
    border-radius: var(--radius-md);
    background: var(--accent);
    color: var(--ink-inverse);
    font-size: var(--font-size-lg);
    font-weight: 600;
    cursor: pointer;
    transition: background var(--motion-fast) ease;
  }

  .btn-return:hover {
    background: var(--accent-hover);
  }
</style>
