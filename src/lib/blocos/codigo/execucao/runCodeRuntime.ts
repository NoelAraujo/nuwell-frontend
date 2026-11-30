/**
 * Dispatcher de execução de código nos slides:
 * - Local imediato: JS (Worker), C (picoc WASM), Python (Pyodide WASM), Shell (unkernel BusyBox WASM)
 * - Local via Linux em WebAssembly (`unkernel`): quando ativo + imagem ARM64 `.erofs` configurada
 * - Cascata remota (Judge0 → Wandbox): apenas quando o usuário ativa o opt-in nas Configurações Globais
 */
import { runJavaScript } from './javascriptRuntime.ts';
import { runPicoc } from './picocRuntime.ts';
import { runPython } from './pythonRuntime.ts';
import { runRemote } from './remoteProviders.ts';
import { runUnkernel } from './unkernelRuntime.ts';
import type { RunResult } from './outputBlocks';
import { getRuntimeStrategy, normalizeRunLanguage } from './runCodeLanguages.ts';
import { detectStdinReads, formatStdinDiagnostic } from './stdinDetector.ts';
import { editorViewPreferences } from '../../../state/editorViewPreferences.ts';

export interface RunCodeOptions {
  signal?: AbortSignal;
  /** Sobrescreve a preferência global `execucaoRemotaCodigo` para esta execução. */
  allowRemote?: boolean;
  /** Sobrescreve a preferência global `unkernelAtivo` para esta execução. */
  useUnkernel?: boolean;
  /** Sobrescreve a URL da imagem `.erofs` do `unkernel`. */
  unkernelDistroUrl?: string;
}

const strings = {
  stdoutLabel: 'Saída',
  stderrLabel: 'Erro',
  timeoutLabel: 'Tempo de execução excedido',
  timeoutHint: 'Verifique se há um laço infinito antes de executar novamente.',
  localRuntimeFailed: 'Não foi possível executar localmente',
  localRuntimeUnavailable: 'Runtime local indisponível; executado remotamente.',
  compileErrorLabel: 'Erro de compilação',
  ranRemotely: 'Executado remotamente.',
  remoteFailed: 'Não foi possível executar remotamente',
  remoteFailedHint: 'Verifique a conexão com a internet ou tente novamente em instantes.',
  allFailed: 'Nenhum compilador remoto respondeu.',
  unsupported: 'Linguagem não suportada para execução.',
};

export function canRunLocally(language: string): boolean {
  const normalized = normalizeRunLanguage(language);
  if (!normalized) return false;
  if (normalized === 'javascript' || normalized === 'c' || normalized === 'python' || normalized === 'shell') {
    return true;
  }
  const prefs = editorViewPreferences.ler();
  return prefs.unkernelAtivo && Boolean(prefs.unkernelDistroUrl);
}

export async function runCode(code: string, language: string, options: RunCodeOptions = {}): Promise<RunResult> {
  if (options.signal?.aborted) {
    return { blocks: [{ kind: 'info', text: 'Execução cancelada.' }], failed: true, meta: 'cancelled' };
  }
  const normalized = normalizeRunLanguage(language);
  if (!normalized) {
    return {
      blocks: [
        {
          kind: 'build',
          label: 'Linguagem indisponível',
          text: 'Esta linguagem tem apenas destaque de sintaxe no slide.',
        },
      ],
      failed: true,
      meta: 'unavailable',
    };
  }
  const reads = detectStdinReads(code, normalized);
  if (reads.length) {
    return {
      blocks: [{ kind: 'build', label: 'Entrada padrão indisponível', text: formatStdinDiagnostic(reads) }],
      failed: true,
      refusedLines: reads.map((read) => read.line),
      meta: 'stdin',
    };
  }
  const prefs = editorViewPreferences.ler();
  const allowRemote = options.allowRemote ?? prefs.execucaoRemotaCodigo;
  const useUnkernel = options.useUnkernel ?? prefs.unkernelAtivo;
  const distroUrl = options.unkernelDistroUrl ?? prefs.unkernelDistroUrl;

  const escalateToRemote = async (): Promise<RunResult> => {
    if (!allowRemote) {
      return {
        blocks: [
          {
            kind: 'build',
            label: 'Execução remota desativada',
            text: 'Configure uma imagem Linux ARM64 (.erofs) no unkernel para rodar localmente no navegador, ou ative "Execução remota de código" nas Configurações Globais.',
          },
        ],
        failed: true,
        meta: 'remote-disabled',
      };
    }
    return runRemote(code, normalized, { strings, signal: options.signal });
  };

  const strategy = getRuntimeStrategy(normalized);
  try {
    switch (strategy) {
      case 'picoc':
        return await runPicoc(code, { strings, signal: options.signal, escalateToRemote });
      case 'pyodide':
        return await runPython(code, { strings, signal: options.signal });
      case 'javascript':
        return await runJavaScript(code, { strings, signal: options.signal, escalateToRemote });
      case 'unkernel':
        return await runUnkernel(code, normalized, {
          strings,
          distroUrl,
          signal: options.signal,
        });
      case 'remote':
        // Sem runtime local, o unkernel ainda pode compilar localmente se estiver configurado.
        if (useUnkernel && distroUrl) {
          return await runUnkernel(code, normalized, {
            strings,
            distroUrl,
            signal: options.signal,
            escalateToRemote: allowRemote ? escalateToRemote : undefined,
          });
        }
        return await escalateToRemote();
    }
  } catch (error) {
    const ranLocally = strategy !== 'remote';
    return {
      blocks: [
        {
          kind: 'build',
          label: ranLocally ? strings.localRuntimeFailed : strings.remoteFailed,
          text: error instanceof Error ? error.message : String(error),
        },
        ...(ranLocally ? [] : [{ kind: 'info' as const, text: strings.remoteFailedHint }]),
      ],
      failed: true,
    };
  }
}
