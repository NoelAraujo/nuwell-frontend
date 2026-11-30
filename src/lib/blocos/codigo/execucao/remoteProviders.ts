/**
 * Cascata de compiladores remotos (Judge0 → Wandbox).
 *
 * Só entra em ação para linguagens que não rodam localmente no navegador
 * (C++, Java, C#, Go, Rust, Ruby, PHP, R, Fortran, MATLAB) ou quando o
 * runtime local de C/JS não consegue executar um trecho e solicita fallback.
 */
import type { OutputBlock, RunResult } from './outputBlocks';
import type { RunLanguage } from './runCodeLanguages';

const REMOTE_TIMEOUT_MS = 20000;
const JUDGE0_STATUS_ACCEPTED = 3;
const WANDBOX_STATUS_SUCCESS = '0';

interface RemoteRun {
  stdout: string;
  stderr: string;
  build: string;
  failed: boolean;
  meta: string;
}

interface RemoteProvider {
  name: string;
  supports: (lang: RunLanguage) => boolean;
  execute: (code: string, lang: RunLanguage, signal: AbortSignal) => Promise<RemoteRun>;
}

const JUDGE0_IDS: Partial<Record<RunLanguage, number>> = {
  c: 103,
  cpp: 105,
  python: 109,
  java: 91,
  csharp: 51,
  javascript: 102,
  go: 107,
  rust: 108,
  ruby: 72,
  php: 98,
  fortran: 59,
  matlab: 66,
  r: 99,
};

const WANDBOX_COMPILERS: Partial<Record<RunLanguage, string>> = {
  c: 'gcc-head-c',
  cpp: 'gcc-head',
  python: 'cpython-head',
  java: 'openjdk-jdk-22+36',
  csharp: 'mono-6.12.0.199',
  javascript: 'nodejs-20.17.0',
  go: 'go-1.23.2',
  rust: 'rust-1.82.0',
  ruby: 'ruby-3.4.9',
  php: 'php-8.3.12',
  r: 'r-4.4.1',
};

/** JSON de API externa: o tipo só vale depois desta checagem em runtime. */
const ehObjeto = (valor: unknown): valor is Record<string, unknown> =>
  typeof valor === 'object' && valor !== null && !Array.isArray(valor);

/** Campo de resposta externa: ausente, nulo ou de outro tipo vale como texto vazio. */
const campoTexto = (valor: unknown): string => (typeof valor === 'string' ? valor : '');

const PROVIDERS: RemoteProvider[] = [
  {
    name: 'Judge0',
    supports: (lang) => JUDGE0_IDS[lang] !== undefined,
    async execute(code, lang, signal) {
      const response = await fetch('https://ce.judge0.com/submissions?base64_encoded=false&wait=true', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ language_id: JUDGE0_IDS[lang], source_code: code, stdin: '' }),
        signal,
      });
      if (!response.ok) throw new Error(`Judge0 respondeu ${response.status}`);

      const bruto: unknown = await response.json();
      const corpo: Record<string, unknown> = ehObjeto(bruto) ? bruto : {};
      const statusBruto = corpo.status;
      const status = ehObjeto(statusBruto) ? statusBruto : null;
      return {
        stdout: campoTexto(corpo.stdout),
        stderr: campoTexto(corpo.stderr),
        build: campoTexto(corpo.compile_output),
        failed:
          Boolean(campoTexto(corpo.compile_output)) ||
          Boolean(statusBruto && (!status || status.id !== JUDGE0_STATUS_ACCEPTED)),
        meta: status ? campoTexto(status.description) : '',
      };
    },
  },
  {
    name: 'Wandbox',
    supports: (lang) => WANDBOX_COMPILERS[lang] !== undefined,
    async execute(code, lang, signal) {
      const response = await fetch('https://wandbox.org/api/compile.json', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code, compiler: WANDBOX_COMPILERS[lang], options: '', stdin: '' }),
        signal,
      });
      if (!response.ok) throw new Error(`Wandbox respondeu ${response.status}`);

      const bruto: unknown = await response.json();
      const corpo: Record<string, unknown> = ehObjeto(bruto) ? bruto : {};
      return {
        stdout: campoTexto(corpo.program_output),
        stderr: campoTexto(corpo.program_error),
        build: campoTexto(corpo.compiler_error),
        failed: corpo.status !== WANDBOX_STATUS_SUCCESS,
        meta: `exit ${String(corpo.status)}`,
      };
    },
  },
];

export interface RemoteStrings {
  compileErrorLabel: string;
  stdoutLabel: string;
  stderrLabel: string;
  allFailed: string;
  unsupported: string;
}

export interface RemoteOptions {
  strings: RemoteStrings;
  signal?: AbortSignal;
  onProgress?: (providerName: string) => void;
}

function combineSignals(timeoutMs: number, external?: AbortSignal): AbortSignal {
  const timeout = AbortSignal.timeout(timeoutMs);
  if (!external) return timeout;
  if (typeof AbortSignal.any === 'function') return AbortSignal.any([external, timeout]);
  const controller = new AbortController();
  const abort = () => controller.abort(external.reason ?? timeout.reason);
  if (external.aborted || timeout.aborted) abort();
  else {
    external.addEventListener('abort', abort, { once: true });
    timeout.addEventListener('abort', abort, { once: true });
  }
  return controller.signal;
}

export async function runRemote(code: string, lang: RunLanguage, options: RemoteOptions): Promise<RunResult> {
  const { strings, signal, onProgress } = options;
  const usable = PROVIDERS.filter((provider) => provider.supports(lang));
  if (usable.length === 0) throw new Error(strings.unsupported);

  const attempts: string[] = [];

  for (const provider of usable) {
    if (signal?.aborted) {
      return { blocks: [{ kind: 'info', text: 'Execução cancelada.' }], failed: true, meta: 'cancelled' };
    }
    try {
      onProgress?.(provider.name);
      const result = await provider.execute(code, lang, combineSignals(REMOTE_TIMEOUT_MS, signal));
      const blocks: OutputBlock[] = [];
      if (result.build.trim()) {
        blocks.push({ kind: 'build', label: strings.compileErrorLabel, text: result.build.trimEnd() });
      }
      if (result.stdout.trim()) {
        blocks.push({ kind: 'stdout', label: strings.stdoutLabel, text: result.stdout.trimEnd() });
      }
      if (result.stderr.trim()) {
        blocks.push({ kind: 'stderr', label: strings.stderrLabel, text: result.stderr.trimEnd() });
      }
      return {
        blocks,
        failed: result.failed,
        meta: [provider.name, result.meta].filter(Boolean).join(' · '),
      };
    } catch (error) {
      if (signal?.aborted) {
        return { blocks: [{ kind: 'info', text: 'Execução cancelada.' }], failed: true, meta: 'cancelled' };
      }
      const message = error instanceof Error ? error.message : String(error);
      attempts.push(
        `${provider.name}: ${error instanceof Error && error.name === 'TimeoutError' ? `sem resposta em ${REMOTE_TIMEOUT_MS} ms` : message}`,
      );
    }
  }

  throw new Error(`${strings.allFailed}\n${attempts.join('\n')}`);
}
