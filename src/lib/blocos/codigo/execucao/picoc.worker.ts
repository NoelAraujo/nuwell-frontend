/**
 * Worker que executa C com o picoc (interpretador em WASM).
 *
 * Por que um Worker: o código é do professor e pode travar (`while(1){}`) ou
 * corromper o runtime. Na thread principal isso congelaria a aula inteira.
 * Aqui quem supervisiona é o `picocRuntime`, que mata o worker por timeout —
 * e cada execução usa um worker novo, então estado ruim nunca vaza para a
 * próxima rodada.
 *
 * Não configuramos `Module.stdin`: slides são autocontidos. Se algum
 * `getchar` escapar do detector, ele vê EOF na hora em vez de pendurar.
 */
/// <reference lib="webworker" />
import picocUrl from './vendor/picoc.umd.js?url';
import { MAX_OUTPUT_CHARS } from './workerRunner.ts';

export interface PicocRequest {
  id: number;
  code: string;
}

export interface PicocResponse {
  id: number;
  ok: boolean;
  output: string;
  error?: string;
}

interface PicocModule {
  onRuntimeInitialized: () => void;
  runc: (code: string, write: (line: string) => void) => void;
}

interface PicocGlobal {
  /** Factory do Emscripten. Só existe por causa do patch local (ver vendor/README.md). */
  createModule?: () => PicocModule;
}

declare const self: DedicatedWorkerGlobalScope & { picocjs?: PicocGlobal };

/**
 * O bundle é UMD e não tem export: ele se registra em `self.picocjs`.
 * Um worker `type: 'module'` não tem `importScripts`, então carregamos via
 * `import()` dinâmico — o UMD detecta que não há CommonJS/AMD e cai no ramo
 * que grava no global, que é exatamente o que queremos.
 */
let loading: Promise<PicocGlobal> | null = null;

function loadPicoc(): Promise<PicocGlobal> {
  if (!loading) {
    loading = import(/* @vite-ignore */ picocUrl).then(() => {
      const api = self.picocjs;
      if (!api?.createModule) {
        throw new Error('picoc carregou sem expor createModule (patch do vendor ausente?)');
      }
      return api;
    });
  }
  return loading;
}

self.onmessage = async (event: MessageEvent<PicocRequest>) => {
  const { id, code } = event.data;
  const chunks: string[] = [];
  let outputSize = 0;
  let replied = false;

  const reply = (payload: Omit<PicocResponse, 'id'>) => {
    if (replied) return;
    replied = true;
    self.postMessage({ id, ...payload } satisfies PicocResponse);
  };

  try {
    const api = await loadPicoc();
    const picoc = api.createModule!();

    picoc.onRuntimeInitialized = () => {
      try {
        // runc() é síncrono: quando retorna, o programa já terminou.
        picoc.runc(code, (line) => {
          if (outputSize + line.length + 1 > MAX_OUTPUT_CHARS) {
            throw new Error(`Saída excedeu o limite de ${MAX_OUTPUT_CHARS} caracteres.`);
          }
          outputSize += line.length + 1;
          chunks.push(line);
        });
        reply({ ok: true, output: chunks.join('\n') });
      } catch (error) {
        reply({
          ok: false,
          output: chunks.join('\n'),
          error: error instanceof Error ? error.message : String(error),
        });
      }
    };
  } catch (error) {
    reply({
      ok: false,
      output: chunks.join('\n'),
      error: error instanceof Error ? error.message : String(error),
    });
  }
};
