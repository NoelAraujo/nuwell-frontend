<script lang="ts">
  import { onDestroy, onMount, untrack } from 'svelte';
  import type { ActivityProgressUnit, CodeActivity, CodeActivityStudentStatus } from '$lib/backend/codeActivity';
  import { ControladorDraftCodigo } from '../draft/controladorDraftCodigo.svelte';
  import { reconstruirCodigoLacunas } from '../atividades/lacunasCodigo';
  import { canRunLocally, runCode } from '../execucao/runCodeRuntime';
  import type { RunResult } from '../execucao/outputBlocks';

  export interface GapProgressUpdate {
    linesCompleted: number;
    totalLines: number;
    completedUnits: number;
    totalUnits: number;
    unit: ActivityProgressUnit;
    progressPercent: number;
    status: CodeActivityStudentStatus;
    lockCompletion?: boolean;
  }

  interface Props {
    activity: CodeActivity;
    sessionId: string;
    studentId: string;
    token: string;
    onprogress: (update: GapProgressUpdate) => void;
  }

  let { activity, sessionId, studentId, token, onprogress }: Props = $props();

  const segments = $derived(activity.gapSegments ?? activity.payload.gapSegments ?? [activity.sourceCode]);
  const gapMeta = $derived(activity.gapMeta ?? activity.payload.gapMeta ?? []);
  const totalGaps = $derived(Math.max(0, segments.length - 1));
  const instructions = $derived(activity.instructions ?? activity.payload.instructions ?? '');
  const allowRun = $derived(
    (activity.allowRun ?? activity.payload.allowRun ?? true) && canRunLocally(activity.language),
  );
  const allowRetry = $derived(activity.allowRetry ?? activity.payload.allowRetry ?? true);

  let answers = $state<string[]>(
    untrack(() =>
      Array.from(
        { length: Math.max(0, (activity.gapSegments ?? activity.payload.gapSegments ?? []).length - 1) },
        () => '',
      ),
    ),
  );
  let submittedCount = $state(0);
  let locked = $state(false);
  let submitStatus = $state('');

  let running = $state(false);
  let runResult = $state<RunResult | null>(null);
  let runDurationMs = $state<number | null>(null);
  let runAbort: AbortController | null = null;

  const controlador = untrack(
    () =>
      new ControladorDraftCodigo({
        sessionId: activity.sessionId || sessionId,
        activityId: activity.id,
        papel: 'student',
        studentId,
        obterToken: () => token,
      }),
  );

  const filledCount = $derived(answers.filter((value) => value.trim().length > 0).length);
  const allFilled = $derived(totalGaps > 0 && filledCount === totalGaps);
  const reconstructedCode = $derived(reconstruirCodigoLacunas(segments, answers));

  type TokenLinha =
    | { tipo: 'texto'; texto: string }
    | { tipo: 'lacuna'; indice: number; width: number; multiline: boolean; lines: number };

  const linhasCodigo = $derived.by(() => {
    const linhas: TokenLinha[][] = [[]];
    const empurrarTexto = (texto: string) => {
      const partes = texto.split('\n');
      partes.forEach((parte, i) => {
        if (i > 0) linhas.push([]);
        if (parte) linhas[linhas.length - 1]!.push({ tipo: 'texto', texto: parte });
      });
    };

    segments.forEach((seg, i) => {
      empurrarTexto(seg);
      if (i < totalGaps) {
        const meta = gapMeta[i] ?? { width: 12, multiline: false, lines: 1 };
        linhas[linhas.length - 1]!.push({
          tipo: 'lacuna',
          indice: i,
          width: meta.width,
          multiline: meta.multiline,
          lines: meta.lines,
        });
      }
    });
    return linhas;
  });

  function reportarProgresso(status: CodeActivityStudentStatus, lockCompletion = false) {
    const pct = totalGaps > 0 ? Math.round((filledCount / totalGaps) * 100) : 100;
    onprogress({
      linesCompleted: filledCount,
      totalLines: Math.max(1, totalGaps),
      completedUnits: filledCount,
      totalUnits: Math.max(1, totalGaps),
      unit: 'items',
      progressPercent: status === 'done' ? 100 : Math.min(99, pct),
      status,
      lockCompletion,
    });
  }

  function aoAlterarLacuna(indice: number, valor: string) {
    if (locked) return;
    answers[indice] = valor;
    submitStatus = '';
    const codigoAtual = reconstruirCodigoLacunas(segments, answers);
    controlador.aoDigitar(codigoAtual);
    reportarProgresso(filledCount > 0 ? 'typing' : 'idle', false);
  }

  function limparRespostas() {
    if (locked) return;
    answers = Array.from({ length: totalGaps }, () => '');
    runResult = null;
    runDurationMs = null;
    submitStatus = '';
    controlador.aoDigitar(reconstruirCodigoLacunas(segments, answers));
    reportarProgresso('idle', false);
  }

  async function executarCodigo() {
    if (!allowRun || running) return;
    if (!allFilled) {
      submitStatus = 'Preencha todas as lacunas antes de executar.';
      return;
    }
    submitStatus = '';
    running = true;
    runResult = null;
    runDurationMs = null;
    runAbort?.abort();
    const controller = new AbortController();
    runAbort = controller;
    const inicio = performance.now();

    try {
      const resultado = await runCode(reconstructedCode, activity.language, {
        signal: controller.signal,
        allowRemote: false,
      });
      if (!controller.signal.aborted) {
        runResult = resultado;
        runDurationMs = Math.round(performance.now() - inicio);
      }
    } finally {
      if (runAbort === controller) {
        runAbort = null;
        running = false;
      }
    }
  }

  function cancelarExecucao() {
    runAbort?.abort();
    runAbort = null;
    running = false;
    runResult = { blocks: [{ kind: 'info', text: 'Execução cancelada.' }], failed: true, meta: 'cancelled' };
  }

  async function enviarResposta() {
    if (locked) return;
    if (!allFilled) {
      submitStatus = 'Preencha todas as lacunas antes de enviar.';
      return;
    }

    const codigoAtual = reconstruirCodigoLacunas(segments, answers);
    controlador.aoDigitar(codigoAtual);
    await controlador.salvarEdicao();
    if (!allowRetry) {
      await controlador.entregar();
      locked = true;
    }

    submittedCount += 1;
    submitStatus = allowRetry
      ? `Resposta enviada (tentativa ${submittedCount}). Você pode ajustar e enviar novamente.`
      : 'Resposta enviada e travada.';
    reportarProgresso('done', !allowRetry);
  }

  onMount(() => {
    void controlador.iniciar();
    reportarProgresso('idle', false);
  });

  onDestroy(() => {
    runAbort?.abort();
    controlador.destroy();
  });
</script>

<section class="gap-activity" data-modalidade="lacunas">
  <header class="gap-header">
    <div>
      <h2>Complete o código</h2>
      {#if instructions}
        <p class="gap-instructions">{instructions}</p>
      {/if}
    </div>
    <div class="gap-header-meta">
      {#if activity.language}
        <span class="gap-lang-badge">{activity.language}</span>
      {/if}
      <span class="gap-counter">
        {filledCount}/{totalGaps}
        {totalGaps === 1 ? 'lacuna' : 'lacunas'}
      </span>
    </div>
  </header>

  <div class="gap-editor-card">
    <div class="gap-code-area" role="region" aria-label="Código com lacunas para preencher">
      {#each linhasCodigo as tokens, lineIdx (lineIdx)}
        <div class="gap-code-line">
          <span class="gap-line-num" aria-hidden="true">{lineIdx + 1}</span>
          <span class="gap-line-content">
            {#if tokens.length === 0}
              &nbsp;
            {:else}
              {#each tokens as token, tIdx (tIdx)}
                {#if token.tipo === 'texto'}
                  {token.texto}
                {:else if token.multiline}
                  <textarea
                    class="gap-input gap-input-multiline"
                    aria-label={`Lacuna ${token.indice + 1}`}
                    placeholder="preencha aqui"
                    rows={Math.max(2, token.lines)}
                    style={`width: min(100%, ${Math.max(18, token.width)}ch)`}
                    value={answers[token.indice] ?? ''}
                    disabled={locked}
                    autocomplete="off"
                    spellcheck="false"
                    oninput={(e) => aoAlterarLacuna(token.indice, e.currentTarget.value)}></textarea>
                {:else}
                  <input
                    type="text"
                    class="gap-input"
                    aria-label={`Lacuna ${token.indice + 1}`}
                    placeholder="preencha aqui"
                    style={`width: ${Math.max(10, Math.min(36, Math.max(token.width, (answers[token.indice] ?? '').length + 2)))}ch`}
                    value={answers[token.indice] ?? ''}
                    disabled={locked}
                    autocomplete="off"
                    spellcheck="false"
                    oninput={(e) => aoAlterarLacuna(token.indice, e.currentTarget.value)}
                  />
                {/if}
              {/each}
            {/if}
          </span>
        </div>
      {/each}
    </div>

    <footer class="gap-editor-footer">
      <span class="gap-footer-note">
        {#if allowRun}
          A execução acontece localmente no seu navegador.
        {:else}
          Preencha todas as lacunas e envie para o professor acompanhar.
        {/if}
      </span>
      <button
        type="button"
        class="gap-btn gap-btn-quiet"
        disabled={locked || filledCount === 0}
        onclick={limparRespostas}
      >
        Limpar respostas
      </button>
    </footer>
  </div>

  <div class="gap-actions-grid" class:single-panel={!allowRun}>
    {#if allowRun}
      <section class="gap-panel gap-output-panel" aria-label="Execução local">
        <div class="gap-panel-head">
          <h3>Resultado</h3>
          <span class="gap-panel-meta">
            {#if running}
              Executando no navegador…
            {:else if runDurationMs !== null}
              Execução local · {runDurationMs} ms
            {:else}
              Execução local no navegador
            {/if}
          </span>
        </div>

        <div class="gap-run-controls">
          <button
            type="button"
            class="gap-btn gap-btn-secondary"
            disabled={running || !allFilled}
            onclick={executarCodigo}
          >
            {running ? 'Executando…' : 'Executar programa'}
          </button>
          {#if running}
            <button type="button" class="gap-btn gap-btn-quiet" onclick={cancelarExecucao}>Cancelar</button>
          {/if}
        </div>

        <div class="gap-output-box" aria-live="polite">
          {#if running}
            <p class="gap-output-placeholder">Preparando runtime e executando…</p>
          {:else if runResult}
            {#each runResult.blocks as block, idx (idx)}
              <pre class={`gap-output-block is-${block.kind}`}>{block.label ? `${block.label}: ` : ''}{block.text}</pre>
            {/each}
          {:else}
            <p class="gap-output-placeholder">A saída do seu programa aparecerá aqui.</p>
          {/if}
        </div>
      </section>
    {/if}

    <section class="gap-panel gap-submit-panel" aria-label="Envio da resposta">
      <div>
        <h3>{submittedCount > 0 ? 'Resposta enviada' : 'Terminou?'}</h3>
        <p class="gap-submit-copy">
          {allowRetry
            ? 'Envie para o professor acompanhar seu código. Você pode corrigir e reenviar se precisar.'
            : 'Confira tudo antes de enviar; esta rodada permite apenas uma entrega.'}
        </p>
      </div>
      <button type="button" class="gap-btn gap-btn-primary" disabled={locked || !allFilled} onclick={enviarResposta}>
        {locked ? 'Resposta enviada' : submittedCount > 0 ? 'Reenviar resposta' : 'Enviar resposta'}
      </button>
      {#if submitStatus}
        <p class="gap-submit-status" role="status">{submitStatus}</p>
      {/if}
    </section>
  </div>
</section>

<style>
  .gap-activity {
    display: flex;
    flex-direction: column;
    gap: 16px;
    font-family: var(--font-ui);
    color: var(--ink);
  }

  .gap-header {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 12px;
  }

  .gap-header h2 {
    margin: 0;
    font-size: 18px;
    font-weight: 700;
    color: var(--ink);
  }

  .gap-instructions {
    margin: 4px 0 0;
    font-size: 13px;
    color: var(--muted);
    line-height: 1.45;
  }

  .gap-header-meta {
    display: flex;
    align-items: center;
    gap: 8px;
  }

  .gap-lang-badge,
  .gap-counter {
    padding: 4px 9px;
    border: 1px solid var(--line);
    border-radius: var(--radius-sm, 4px);
    background: var(--surface-sunken);
    font-size: 12px;
    color: var(--muted);
  }

  .gap-lang-badge {
    font-family: var(--font-mono);
  }

  .gap-counter {
    font-variant-numeric: tabular-nums;
    font-weight: 600;
    color: var(--accent);
    border-color: color-mix(in srgb, var(--accent) 30%, var(--line));
    background: var(--accent-soft);
  }

  .gap-editor-card {
    border: 1px solid var(--code-default-border, #cbd5e1);
    border-radius: var(--radius-sm, 4px);
    background: var(--panel);
    overflow: hidden;
  }

  .gap-code-area {
    padding: 14px 12px;
    background: var(--code-default-bg, #f8fafc);
    color: var(--code-default-fg, #0f172a);
    font: 13px/2 var(--font-mono);
    overflow-x: auto;
  }

  .gap-code-line {
    display: flex;
    align-items: baseline;
    white-space: pre;
    min-height: 2em;
  }

  .gap-line-num {
    width: 28px;
    flex: 0 0 28px;
    padding-right: 10px;
    text-align: right;
    color: var(--muted);
    user-select: none;
  }

  .gap-line-content {
    flex: 1;
    min-width: 0;
  }

  .gap-input {
    display: inline-block;
    padding: 2px 7px;
    border: 1.5px solid var(--accent);
    border-radius: var(--radius-sm, 4px);
    background: var(--panel);
    color: var(--ink);
    font: 13px/1.4 var(--font-mono);
    vertical-align: baseline;
    box-sizing: border-box;
    caret-color: var(--accent);
  }

  .gap-input:focus {
    outline: 2px solid color-mix(in srgb, var(--accent) 26%, transparent);
    outline-offset: 1px;
  }

  .gap-input:disabled {
    background: var(--surface-sunken);
    border-color: var(--line-strong);
    color: var(--muted);
  }

  .gap-input-multiline {
    vertical-align: top;
    resize: vertical;
    white-space: pre;
  }

  .gap-editor-footer {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    padding: 8px 14px;
    border-top: 1px solid var(--line-soft);
    background: var(--surface-sunken);
  }

  .gap-footer-note {
    font-size: 12px;
    color: var(--muted);
  }

  .gap-actions-grid {
    display: grid;
    grid-template-columns: minmax(0, 1.25fr) minmax(0, 0.75fr);
    gap: 14px;
    align-items: stretch;
  }

  .gap-actions-grid.single-panel {
    grid-template-columns: 1fr;
  }

  .gap-panel {
    display: flex;
    flex-direction: column;
    gap: 10px;
    padding: 14px 16px;
    border: 1px solid var(--line);
    border-radius: var(--radius-sm, 4px);
    background: var(--panel);
  }

  .gap-panel-head {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 8px;
  }

  .gap-panel h3 {
    margin: 0;
    font-size: 14px;
    font-weight: 700;
    color: var(--ink);
  }

  .gap-panel-meta {
    font-size: 12px;
    color: var(--muted);
  }

  .gap-run-controls {
    display: flex;
    align-items: center;
    gap: 8px;
  }

  .gap-output-box {
    min-height: 76px;
    max-height: 220px;
    overflow: auto;
    padding: 10px 12px;
    border: 1px solid var(--line-soft);
    border-radius: var(--radius-sm, 4px);
    background: var(--surface-sunken);
    font: 12px/1.55 var(--font-mono);
  }

  .gap-output-placeholder {
    margin: 0;
    color: var(--muted);
    font-family: var(--font-ui);
    font-size: 12px;
  }

  .gap-output-block {
    margin: 0 0 6px;
    white-space: pre-wrap;
    word-break: break-word;
    font: inherit;
  }

  .gap-output-block:last-child {
    margin-bottom: 0;
  }

  .gap-output-block.is-stderr,
  .gap-output-block.is-error,
  .gap-output-block.is-build {
    color: var(--danger, #a33131);
  }

  .gap-submit-panel {
    justify-content: space-between;
  }

  .gap-submit-copy {
    margin: 4px 0 0;
    font-size: 12px;
    color: var(--muted);
    line-height: 1.45;
  }

  .gap-submit-status {
    margin: 0;
    font-size: 12px;
    font-weight: 600;
    color: var(--accent);
  }

  .gap-btn {
    min-height: 36px;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 8px;
    padding: 8px 14px;
    border: 1px solid transparent;
    border-radius: var(--radius-sm, 4px);
    font: 600 13px/1.2 var(--font-ui);
    cursor: pointer;
  }

  .gap-btn:disabled {
    opacity: 0.48;
    cursor: not-allowed;
  }

  .gap-btn-primary {
    border-color: var(--accent);
    background: var(--accent);
    color: var(--ink-inverse, #fff);
  }

  .gap-btn-primary:hover:not(:disabled) {
    border-color: var(--accent-hover);
    background: var(--accent-hover);
  }

  .gap-btn-secondary {
    border-color: var(--line);
    background: var(--panel);
    color: var(--ink);
    font-weight: 500;
  }

  .gap-btn-secondary:hover:not(:disabled) {
    border-color: var(--line-strong);
    background: var(--surface-hover);
  }

  .gap-btn-quiet {
    background: transparent;
    color: var(--muted);
    font-weight: 500;
    padding-inline: 10px;
  }

  .gap-btn-quiet:hover:not(:disabled) {
    background: var(--surface-hover);
    color: var(--ink);
  }

  @media (max-width: 720px) {
    .gap-actions-grid {
      grid-template-columns: 1fr;
    }
  }
</style>
