import { superviseWorker } from './workerRunner.ts';
/**
 * Execução local de JavaScript, supervisionando o worker do navegador.
 *
 * O navegador é o runtime natural de JavaScript: roda em milissegundos e
 * funciona sem internet. Antes esta linguagem ia para a cascata remota (Judge0)
 * e herdava o pior dos dois mundos — espera de rede e indisponibilidade de
 * serviço público — para fazer o que a própria máquina do aluno já faz.
 *
 * O que o worker NÃO cobre é `prompt()`/`readline`: slide é autocontido, e o
 * detector de stdin recusa o código antes de chegar aqui.
 */
import type { OutputBlock, RunResult } from './outputBlocks';

/** Mesmo teto do picoc: código de aula é curto, o que passa disso é laço infinito. */
const JAVASCRIPT_TIMEOUT_MS = 3000;

type JavaScriptStatus = 'ok' | 'timeout' | 'crashed' | 'runtime' | 'cancelled';

export interface JavaScriptRawResult {
  status: JavaScriptStatus;
  output: string;
  error?: string;
}

/**
 * Roda o código num worker novo. Resolve sempre — nunca lança — com um status.
 * O worker é descartado em todo caminho de saída: um laço infinito só termina
 * quando o worker morre.
 */
export function runJavaScriptRaw(code: string, signal?: AbortSignal): Promise<JavaScriptRawResult> {
  return superviseWorker(
    () => new Worker(new URL('./javascript.worker.ts', import.meta.url), { type: 'module' }),
    code,
    JAVASCRIPT_TIMEOUT_MS,
    signal,
  );
}

export interface JavaScriptOptions {
  signal?: AbortSignal;
  strings: {
    stdoutLabel: string;
    stderrLabel: string;
    timeoutLabel: string;
    timeoutHint: string;
    localRuntimeFailed: string;
    localRuntimeUnavailable: string;
  };
  /** Última rede de proteção: só usada se o worker não puder rodar. */
  escalateToRemote?: () => Promise<RunResult>;
  /** Injetável nos testes. */
  execute?: (code: string, signal?: AbortSignal) => Promise<JavaScriptRawResult>;
}

export async function runJavaScript(code: string, options: JavaScriptOptions): Promise<RunResult> {
  const { strings, escalateToRemote, execute = runJavaScriptRaw } = options;
  const result = await execute(code, options.signal);

  if (result.status === 'cancelled') {
    return { blocks: [{ kind: 'info', text: result.error ?? 'Execução cancelada.' }], failed: true, meta: 'cancelled' };
  }

  if (result.status === 'timeout') {
    return {
      blocks: [
        { kind: 'build', label: strings.timeoutLabel, text: result.error ?? '' },
        { kind: 'info', text: strings.timeoutHint },
      ],
      failed: true,
      meta: 'timeout',
    };
  }

  if (result.status === 'crashed') {
    // Worker bloqueado (CSP, navegador antigo): a rede ainda pode salvar a aula.
    if (escalateToRemote) {
      try {
        const remote = await escalateToRemote();
        remote.blocks.unshift({ kind: 'info', text: strings.localRuntimeUnavailable });
        return remote;
      } catch {
        // sem rede também: mostramos o erro local
      }
    }

    return {
      blocks: [
        {
          kind: 'build',
          label: strings.localRuntimeFailed,
          text: result.error ?? 'erro desconhecido',
        },
      ],
      failed: true,
    };
  }

  const output = (result.output || '').trimEnd();

  if (result.status === 'runtime') {
    // Erro de execução é o bug do aluno e é MATERIAL DE AULA: mostramos o de
    // verdade, não uma mensagem genérica. A saída anterior vem junto porque é
    // comum o erro acontecer depois de vários `console.log`.
    const blocks: OutputBlock[] = [];
    if (output) blocks.push({ kind: 'stdout', label: strings.stdoutLabel, text: output });
    blocks.push({
      kind: 'stderr',
      label: strings.stderrLabel,
      text: result.error ?? 'erro desconhecido',
    });
    return { blocks, failed: true };
  }

  if (!output) return { blocks: [], failed: false };
  return { blocks: [{ kind: 'stdout', label: strings.stdoutLabel, text: output }], failed: false };
}
