/** Supervisão comum: cada execução tem Worker novo, timeout e cancelamento. */
export const MAX_OUTPUT_CHARS = 65_536;

export interface WorkerRunResult {
  status: 'ok' | 'timeout' | 'crashed' | 'runtime' | 'cancelled';
  output: string;
  error?: string;
}

export function superviseWorker(
  createWorker: () => Worker,
  code: string,
  timeoutMs = 3000,
  signal?: AbortSignal,
): Promise<WorkerRunResult> {
  if (signal?.aborted) return Promise.resolve({ status: 'cancelled', output: '', error: 'Execução cancelada.' });
  return new Promise((resolve) => {
    let worker: Worker;
    try {
      worker = createWorker();
    } catch (error) {
      resolve({ status: 'crashed', output: '', error: error instanceof Error ? error.message : String(error) });
      return;
    }
    let settled = false;
    // eslint-disable-next-line prefer-const -- finish() lê timer antes da atribuição; const cairia em TDZ.
    let timer: ReturnType<typeof setTimeout> | undefined;
    const finish = (result: WorkerRunResult) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      signal?.removeEventListener('abort', abort);
      worker.onmessage = null;
      worker.onerror = null;
      worker.onmessageerror = null;
      worker.terminate();
      resolve(result);
    };
    const abort = () => finish({ status: 'cancelled', output: '', error: 'Execução cancelada.' });
    signal?.addEventListener('abort', abort, { once: true });
    if (signal?.aborted) {
      abort();
      return;
    }
    timer = setTimeout(
      () =>
        finish({
          status: 'timeout',
          output: '',
          error: `Interrompido após ${timeoutMs} ms — possível laço infinito.`,
        }),
      timeoutMs,
    );
    worker.onmessage = (event: MessageEvent<{ id: number; ok: boolean; output: string; error?: string }>) => {
      const data = event.data;
      if (data?.id !== 1) return;
      finish({
        status: data.ok ? 'ok' : 'runtime',
        output: String(data.output ?? '').slice(0, MAX_OUTPUT_CHARS),
        ...(data.error ? { error: String(data.error).slice(0, MAX_OUTPUT_CHARS) } : {}),
      });
    };
    worker.onerror = (event) =>
      finish({ status: 'crashed', output: '', error: event.message || 'O runtime encerrou inesperadamente.' });
    worker.onmessageerror = () =>
      finish({ status: 'crashed', output: '', error: 'Não foi possível ler a resposta da execução.' });
    try {
      worker.postMessage({ id: 1, code });
    } catch (error) {
      finish({ status: 'crashed', output: '', error: error instanceof Error ? error.message : String(error) });
    }
  });
}
