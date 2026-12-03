/**
 * Execução local no navegador via Linux em WebAssembly (`unkernel`).
 *
 * - `shell` (`sh`/`bash`) roda imediatamente no shell BusyBox embutido do
 *   kernel, sem nenhum download adicional além do módulo WASM sob demanda.
 * - Demais linguagens (C++, Go, Rust, Ruby, PHP, Java, C#, R, Fortran, MATLAB)
 *   podem rodar localmente quando uma imagem Linux ARM64 `.erofs` (ex.: Alpine
 *   ou Debian) é configurada em `unkernelDistroUrl`, lida sob demanda via HTTP
 *   Range requests.
 */
import type { BlockDevice, KernelHandle } from 'unkernel/web';
import type { OutputBlock, RunResult } from './outputBlocks';
import type { RunLanguage } from './runCodeLanguages.ts';

const UNKERNEL_TIMEOUT_MS = 20_000;

interface UnkernelRecipe {
  ext: string;
  requiresDistro: boolean;
  tool: string;
  timeoutMs?: number;
  buildShellCommand: (file: string) => string;
}

const RECIPES: Record<RunLanguage, UnkernelRecipe> = {
  shell: {
    ext: 'sh',
    requiresDistro: false,
    tool: 'sh',
    buildShellCommand: (file) => `sh "${file}"`,
  },
  c: {
    ext: 'c',
    requiresDistro: true,
    tool: 'gcc',
    buildShellCommand: (file) => `gcc -O2 -o /tmp/nuwell_run/a.out "${file}" -lm && /tmp/nuwell_run/a.out`,
  },
  cpp: {
    ext: 'cpp',
    requiresDistro: true,
    tool: 'g++',
    buildShellCommand: (file) => `g++ -O2 -std=c++17 -o /tmp/nuwell_run/a.out "${file}" && /tmp/nuwell_run/a.out`,
  },
  python: {
    ext: 'py',
    requiresDistro: true,
    tool: 'python3',
    buildShellCommand: (file) => `python3 "${file}"`,
  },
  javascript: {
    ext: 'js',
    requiresDistro: true,
    tool: 'node',
    buildShellCommand: (file) => `node "${file}"`,
  },
  go: {
    ext: 'go',
    requiresDistro: true,
    tool: 'go',
    timeoutMs: 60_000,
    buildShellCommand: (file) => `GOCACHE=/tmp/gocache go run "${file}"`,
  },
  rust: {
    ext: 'rs',
    requiresDistro: true,
    tool: 'rustc',
    buildShellCommand: (file) => `rustc -O -o /tmp/nuwell_run/a.out "${file}" && /tmp/nuwell_run/a.out`,
  },
  ruby: {
    ext: 'rb',
    requiresDistro: true,
    tool: 'ruby',
    buildShellCommand: (file) => `ruby "${file}"`,
  },
  php: {
    ext: 'php',
    requiresDistro: true,
    tool: 'php',
    buildShellCommand: (file) => `php "${file}"`,
  },
  java: {
    ext: 'java',
    requiresDistro: true,
    tool: 'javac',
    timeoutMs: 45_000,
    buildShellCommand: (file) => `javac -d /tmp/nuwell_run "${file}" && java -cp /tmp/nuwell_run Main`,
  },
  csharp: {
    ext: 'cs',
    requiresDistro: true,
    tool: 'mcs',
    buildShellCommand: (file) => `mcs -out:/tmp/nuwell_run/a.exe "${file}" && mono /tmp/nuwell_run/a.exe`,
  },
  r: {
    ext: 'R',
    requiresDistro: true,
    tool: 'Rscript',
    buildShellCommand: (file) => `Rscript "${file}"`,
  },
  fortran: {
    ext: 'f90',
    requiresDistro: true,
    tool: 'gfortran',
    buildShellCommand: (file) => `gfortran -O2 -o /tmp/nuwell_run/a.out "${file}" && /tmp/nuwell_run/a.out`,
  },
  matlab: {
    ext: 'm',
    requiresDistro: true,
    tool: 'octave',
    buildShellCommand: (file) => `XDG_RUNTIME_DIR=/tmp octave --quiet --no-gui "${file}"`,
  },
  julia: {
    ext: 'jl',
    requiresDistro: true,
    tool: 'julia',
    timeoutMs: 60_000,
    buildShellCommand: (file) => `julia "${file}"`,
  },
};

export interface UnkernelRawResult {
  status: 'ok' | 'unsupported' | 'missing-distro' | 'missing-tool' | 'timeout' | 'cancelled' | 'error';
  stdout: string;
  stderr: string;
  exitCode: number | null;
  detail?: string;
}

export interface UnkernelOptions {
  distroUrl?: string;
  signal?: AbortSignal;
  escalateToRemote?: () => Promise<RunResult>;
  execute?: (code: string, lang: RunLanguage, distroUrl: string, signal?: AbortSignal) => Promise<UnkernelRawResult>;
  strings: {
    stdoutLabel: string;
    stderrLabel: string;
    timeoutLabel: string;
    timeoutHint: string;
    localRuntimeFailed: string;
    localRuntimeUnavailable: string;
  };
}

let cachedVm: { key: string; handle: KernelHandle } | null = null;
let bootingVm: { key: string; promise: Promise<KernelHandle> } | null = null;

function criarBlocoEmMemoria(bytes: Uint8Array): BlockDevice {
  const tamanhoAlinhado = Math.ceil(bytes.byteLength / 512) * 512;
  return {
    size: tamanhoAlinhado,
    readOnly: true,
    blockSize: 512,
    read(off: number, views: Uint8Array[]) {
      let cursor = off;
      for (const view of views) {
        const disponivel = Math.max(0, Math.min(view.byteLength, bytes.byteLength - cursor));
        if (disponivel > 0) {
          view.set(bytes.subarray(cursor, cursor + disponivel));
        }
        if (disponivel < view.byteLength) {
          view.fill(0, disponivel);
        }
        cursor += view.byteLength;
      }
    },
    write() {
      return undefined;
    },
  };
}

export async function limparCacheUnkernel(): Promise<void> {
  const atual = cachedVm;
  cachedVm = null;
  if (atual) {
    try {
      await atual.handle.stop();
    } catch {
      /* ignore */
    }
  }
}

async function obterKernel(distroUrl: string): Promise<KernelHandle> {
  const key = distroUrl ? `distro:${distroUrl}` : 'base';
  if (cachedVm && cachedVm.key === key) return cachedVm.handle;

  if (cachedVm && cachedVm.key !== key) {
    await limparCacheUnkernel();
  }

  if (bootingVm && bootingVm.key === key) return bootingVm.promise;

  const promise = (async () => {
    const mod = await import('unkernel/web');
    const support = await mod.checkSupport();
    if (!support.ok) {
      throw new Error(
        `UNKERNEL_UNSUPPORTED:${support.problems.join('; ') || 'JSPI/WebAssembly indisponível neste navegador.'}`,
      );
    }

    let handle: KernelHandle;
    if (distroUrl.startsWith('idb://')) {
      const { obterDistroLocalBytes } = await import('./unkernelDistroStore');
      const local = await obterDistroLocalBytes();
      if (!local) {
        throw new Error('UNKERNEL_MISSING_DISTRO:Imagem local não encontrada no cache do navegador.');
      }
      handle = await mod.createKernel({
        distro: criarBlocoEmMemoria(local.bytes),
        worker: false,
      });
    } else {
      handle = await mod.createKernel({
        ...(distroUrl ? { distro: distroUrl } : {}),
        worker: true,
      });
    }

    void handle.exited.then(() => {
      if (cachedVm?.handle === handle) cachedVm = null;
    });
    cachedVm = { key, handle };
    return handle;
  })();

  bootingVm = { key, promise };
  try {
    return await promise;
  } finally {
    if (bootingVm?.promise === promise) bootingVm = null;
  }
}

export function montarComandoUnkernel(lang: RunLanguage): { recipe: UnkernelRecipe; script: string } {
  const recipe = RECIPES[lang];
  const filename = lang === 'java' ? '/tmp/nuwell_run/Main.java' : `/tmp/nuwell_run/main.${recipe.ext}`;
  const runCmd = recipe.buildShellCommand(filename);
  const checkTool =
    recipe.tool === 'sh'
      ? ''
      : `if ! command -v ${recipe.tool} >/dev/null 2>&1; then echo "__NUWELL_MISSING_TOOL__:${recipe.tool}" >&2; exit 127; fi; `;
  const script = `mkdir -p /tmp/nuwell_run && cat > "${filename}" && ${checkTool}${runCmd}`;
  return { recipe, script };
}

export async function runUnkernelRaw(
  code: string,
  lang: RunLanguage,
  distroUrl: string,
  signal?: AbortSignal,
): Promise<UnkernelRawResult> {
  if (signal?.aborted) {
    return { status: 'cancelled', stdout: '', stderr: '', exitCode: null };
  }
  const { recipe, script } = montarComandoUnkernel(lang);
  if (recipe.requiresDistro && !distroUrl.trim()) {
    return {
      status: 'missing-distro',
      stdout: '',
      stderr: '',
      exitCode: null,
      detail: `Requer imagem Linux ARM64 (.erofs) com ${recipe.tool}.`,
    };
  }

  let vm: KernelHandle;
  try {
    vm = await obterKernel(recipe.requiresDistro ? distroUrl.trim() : '');
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error);
    if (msg.startsWith('UNKERNEL_UNSUPPORTED:')) {
      return {
        status: 'unsupported',
        stdout: '',
        stderr: '',
        exitCode: null,
        detail: msg.slice('UNKERNEL_UNSUPPORTED:'.length),
      };
    }
    if (msg.startsWith('UNKERNEL_MISSING_DISTRO:')) {
      return {
        status: 'missing-distro',
        stdout: '',
        stderr: '',
        exitCode: null,
        detail: msg.slice('UNKERNEL_MISSING_DISTRO:'.length),
      };
    }
    return { status: 'error', stdout: '', stderr: '', exitCode: null, detail: msg };
  }

  const timeoutMs = recipe.timeoutMs ?? UNKERNEL_TIMEOUT_MS;
  const controller = new AbortController();
  const onAbort = () => controller.abort();
  signal?.addEventListener('abort', onAbort, { once: true });
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const res = await vm.exec('/bin/sh', ['-c', script], {
      input: code,
      encoding: 'utf8',
      timeout: timeoutMs,
      signal: controller.signal,
    });
    const missing = res.stderr.match(/__NUWELL_MISSING_TOOL__:([^\s]+)/);
    if (missing) {
      return {
        status: 'missing-tool',
        stdout: res.stdout,
        stderr: res.stderr.replace(/__NUWELL_MISSING_TOOL__:[^\n]+\n?/g, '').trim(),
        exitCode: res.exitCode,
        detail: missing[1],
      };
    }
    return {
      status: 'ok',
      stdout: res.stdout,
      stderr: res.stderr,
      exitCode: res.exitCode,
    };
  } catch (error) {
    if (signal?.aborted) return { status: 'cancelled', stdout: '', stderr: '', exitCode: null };
    if (controller.signal.aborted) return { status: 'timeout', stdout: '', stderr: '', exitCode: null };
    const msg = error instanceof Error ? error.message : String(error);
    return { status: 'error', stdout: '', stderr: '', exitCode: null, detail: msg };
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', onAbort);
  }
}

/** Falhas que impedem o unkernel de rodar localmente (e que o remoto ainda pode cobrir). */
type FalhaLocalUnkernel = Extract<UnkernelRawResult['status'], 'unsupported' | 'missing-distro' | 'missing-tool'>;

/** Diagnóstico legível por falha local: rótulo curto e o que fazer a seguir. */
function descreverFalhaLocalUnkernel(
  status: FalhaLocalUnkernel,
  lang: RunLanguage,
  detail: string | undefined,
): { label: string; text: string } {
  if (status === 'unsupported') {
    return {
      label: 'Navegador sem suporte ao unkernel (JSPI)',
      text: `O kernel Linux em WebAssembly precisa de WebAssembly JSPI (Chrome/Edge 137+ ou Firefox atual). Detalhe: ${detail ?? 'indisponível'}.`,
    };
  }
  if (status === 'missing-tool') {
    return {
      label: `Compilador ausente na imagem (${detail ?? lang})`,
      text: `A imagem configurada no unkernel não contém "${detail ?? lang}". Use uma imagem ARM64 com esse compilador ou ative a execução remota nas Configurações Globais.`,
    };
  }
  return {
    label: 'Imagem Linux (.erofs) não configurada',
    text: `Para compilar ${lang.toUpperCase()} localmente no navegador com unkernel, informe a URL de uma imagem ARM64 (.erofs) nas Configurações Globais (ex.: /distros/alpine.erofs), ou ative a execução remota.`,
  };
}

export async function runUnkernel(code: string, lang: RunLanguage, options: UnkernelOptions): Promise<RunResult> {
  const { strings, distroUrl = '', escalateToRemote, execute = runUnkernelRaw } = options;
  const result = await execute(code, lang, distroUrl, options.signal);

  if (result.status === 'cancelled') {
    return { blocks: [{ kind: 'info', text: 'Execução cancelada.' }], failed: true, meta: 'cancelled' };
  }

  if (result.status === 'timeout') {
    return {
      blocks: [
        {
          kind: 'build',
          label: strings.timeoutLabel,
          text: `Tempo limite de ${Math.round(UNKERNEL_TIMEOUT_MS / 1000)} s excedido no unkernel.`,
        },
        { kind: 'info', text: strings.timeoutHint },
      ],
      failed: true,
      meta: 'timeout',
    };
  }

  if (result.status === 'missing-distro' || result.status === 'missing-tool' || result.status === 'unsupported') {
    if (escalateToRemote) {
      return escalateToRemote();
    }
    const { label, text } = descreverFalhaLocalUnkernel(result.status, lang, result.detail);
    return {
      blocks: [{ kind: 'build', label, text }],
      failed: true,
      meta: `unkernel-${result.status}`,
    };
  }

  if (result.status === 'error') {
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
        { kind: 'build', label: strings.localRuntimeFailed, text: result.detail ?? 'Erro no runtime unkernel.' },
      ],
      failed: true,
      meta: 'unkernel-error',
    };
  }

  const blocks: OutputBlock[] = [];
  const stdout = result.stdout.trimEnd();
  const stderr = result.stderr.trimEnd();
  if (stdout) blocks.push({ kind: 'stdout', label: strings.stdoutLabel, text: stdout });
  if (stderr) blocks.push({ kind: 'stderr', label: strings.stderrLabel, text: stderr });

  const failed = (result.exitCode !== null && result.exitCode !== 0) || (!stdout && Boolean(stderr));
  return { blocks, failed, meta: 'unkernel' };
}
