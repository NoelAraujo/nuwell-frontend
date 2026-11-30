import { superviseWorker } from './workerRunner.ts';
import type { OutputBlock, RunResult } from './outputBlocks';

const PYTHON_TIMEOUT_MS = 15000;

export interface PythonOptions {
  signal?: AbortSignal;
  strings: {
    stdoutLabel: string;
    stderrLabel: string;
    timeoutLabel: string;
    timeoutHint: string;
    localRuntimeFailed: string;
  };
}

/** Executa Python em Worker dedicado com Pyodide carregado sob demanda. */
export async function runPython(code: string, options: PythonOptions): Promise<RunResult> {
  const { strings, signal } = options;
  const raw = await superviseWorker(
    () => new Worker(new URL('./python.worker.ts', import.meta.url), { type: 'module' }),
    code,
    PYTHON_TIMEOUT_MS,
    signal,
  );

  if (raw.status === 'cancelled') {
    return { blocks: [{ kind: 'info', text: 'Execução cancelada.' }], failed: true, meta: 'cancelled' };
  }
  if (raw.status === 'timeout') {
    return {
      blocks: [{ kind: 'build', label: strings.timeoutLabel, text: strings.timeoutHint }],
      failed: true,
      meta: 'timeout',
    };
  }
  if (raw.status === 'crashed') {
    return {
      blocks: [{ kind: 'build', label: strings.localRuntimeFailed, text: raw.error ?? 'Worker Python encerrado.' }],
      failed: true,
    };
  }

  const blocks: OutputBlock[] = [];
  if (raw.output.trim()) blocks.push({ kind: 'stdout', label: strings.stdoutLabel, text: raw.output.trimEnd() });
  if (raw.error?.trim()) blocks.push({ kind: 'stderr', label: strings.stderrLabel, text: raw.error.trimEnd() });
  return { blocks, failed: Boolean(raw.error?.trim()) || raw.status !== 'ok' };
}
