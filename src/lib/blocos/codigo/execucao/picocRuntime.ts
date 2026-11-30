import { superviseWorker } from './workerRunner.ts';
/**
 * Execução local de C, supervisionando o worker do picoc.
 *
 * O picoc é um interpretador reduzido e feature-frozen: cobre laços, vetores,
 * ponteiros, structs, `string.h` e recursão, mas não C moderno. O que ele não
 * implementa vira erro reconhecível e sobe para a cascata remota — enquanto um
 * erro de sintaxe do aluno fica aqui mesmo, porque é material de aula.
 */
import type { OutputBlock, RunResult } from './outputBlocks';

/** Tempo máximo de execução. Os códigos de aula são simples; o que passa disso
 *  quase sempre é laço infinito, e a aula não pode esperar. */
const PICOC_TIMEOUT_MS = 3000;

type PicocStatus = 'ok' | 'timeout' | 'crashed' | 'runtime' | 'cancelled';

export interface PicocRawResult {
  status: PicocStatus;
  output: string;
  error?: string;
}

/** picoc imprime os próprios diagnósticos na saída, no formato `file.c:L:C`. */
function looksLikeDiagnostic(text: string): boolean {
  return /^file\.c:\d+:\d+/m.test(text);
}

/**
 * Mensagens típicas de recurso NÃO implementado pelo picoc, em oposição a erro
 * de sintaxe do próprio código. Só estas justificam ir para a rede.
 */
const PICOC_LIMITATION = /type not expected here|not supported|unknown (?:type|keyword)|undefined function/i;

/**
 * Roda o código num worker novo. Resolve sempre — nunca lança — com um status.
 * O worker é descartado em todo caminho de saída: depois de um travamento o
 * módulo WASM pode estar corrompido.
 */
export function runPicocRaw(code: string, signal?: AbortSignal): Promise<PicocRawResult> {
  return superviseWorker(
    () => new Worker(new URL('./picoc.worker.ts', import.meta.url), { type: 'module' }),
    code,
    PICOC_TIMEOUT_MS,
    signal,
  );
}

export interface PicocOptions {
  signal?: AbortSignal;
  /** Chamado quando o picoc não dá conta e vale tentar um compilador de verdade. */
  escalateToRemote?: () => Promise<RunResult>;
  /**
   * Executor de baixo nível. Existe para o teste injetar um dublê: o worker não
   * existe no jsdom, e a regra de "quando escalar" merece teste de verdade.
   */
  execute?: (code: string, signal?: AbortSignal) => Promise<PicocRawResult>;
  strings: {
    timeoutLabel: string;
    timeoutHint: string;
    localRuntimeFailed: string;
    compileErrorLabel: string;
    stdoutLabel: string;
    ranRemotely: string;
    localRuntimeUnavailable: string;
  };
}

/** Executa C localmente, escalando para o remoto só quando faz sentido. */
export async function runPicoc(code: string, options: PicocOptions): Promise<RunResult> {
  const { strings, escalateToRemote, execute = runPicocRaw } = options;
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

  if (result.status === 'crashed' || result.status === 'runtime') {
    // runtime local indisponível (ex.: worker bloqueado) → tenta o remoto
    if (escalateToRemote) {
      try {
        const remote = await escalateToRemote();
        remote.blocks.unshift({ kind: 'info', text: strings.localRuntimeUnavailable });
        return remote;
      } catch {
        // segue mostrando o erro local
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

  const text = (result.output || '').trimEnd();
  if (!text) return { blocks: [], failed: false };

  if (looksLikeDiagnostic(text)) {
    // Erro de sintaxe do aluno deve ser MOSTRADO — é o assunto da aula.
    // Já uma limitação do picoc não é erro do código: aí vale um compilador real.
    if (PICOC_LIMITATION.test(text) && escalateToRemote) {
      try {
        const remote = await escalateToRemote();
        remote.blocks.unshift({ kind: 'info', text: strings.ranRemotely });
        return remote;
      } catch {
        // sem rede: mostramos o diagnóstico local mesmo
      }
    }

    return {
      blocks: [{ kind: 'build', label: strings.compileErrorLabel, text }],
      failed: true,
    };
  }

  const blocks: OutputBlock[] = [{ kind: 'stdout', label: strings.stdoutLabel, text }];
  return { blocks, failed: false };
}
