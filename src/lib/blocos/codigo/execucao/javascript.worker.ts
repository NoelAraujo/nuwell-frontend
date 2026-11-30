/**
 * Worker que executa o JavaScript do slide no próprio navegador.
 *
 * POR QUE UM WORKER (e não `eval` na thread principal)
 * ----------------------------------------------------
 * O código é do professor e pode travar (`while (true) {}`). Aqui quem
 * supervisiona é o `javascriptRuntime`, que mata o worker por timeout — e cada
 * execução usa um worker novo, então estado ruim nunca vaza para a próxima.
 *
 * POR QUE ELE SUBSTITUI A CASCATA REMOTA
 * --------------------------------------
 * JavaScript não precisa de compilador: rodava no Judge0 e pagava o custo de
 * rede por algo que o navegador pode executar localmente.
 * No novo frontend não há fallback remoto: falha local vira diagnóstico.
 *
 * O QUE É BLOQUEADO
 * -----------------
 * O worker é same-origin, então o código do slide poderia chamar a API do
 * próprio app. Slides são autocontidos (a regra vale para stdin), então `fetch`,
 * `XMLHttpRequest` e `importScripts` são bloqueados como defesa de uso comum.
 * Isso não é sandbox de segurança: import() dinâmico, APIs de armazenamento
 * e outros globais exigem isolamento de origem/CSP próprios para código hostil.
 */
/// <reference lib="webworker" />
import { MAX_OUTPUT_CHARS } from './workerRunner.ts';
declare const self: DedicatedWorkerGlobalScope;

export interface JavaScriptRequest {
  id: number;
  code: string;
}

export interface JavaScriptResponse {
  id: number;
  ok: boolean;
  output: string;
  error?: string;
}

/** Onde a saída do `console` cai enquanto um código roda. */
let sink: ((line: string) => void) | null = null;

/** Serializa o valor como o console do DevTools faria, sem depender dele. */
function formatValue(value: unknown): string {
  if (typeof value === 'string') return value;
  if (value === null) return 'null';
  if (value === undefined) return 'undefined';
  if (typeof value === 'number' || typeof value === 'boolean' || typeof value === 'bigint') {
    return String(value);
  }
  if (typeof value === 'function') return `[Function: ${value.name || 'anônima'}]`;
  if (value instanceof Error) return `${value.name}: ${value.message}`;
  try {
    return JSON.stringify(value) ?? String(value);
  } catch {
    // Referência circular: o DevTools mostra `<ref *1>`; aqui basta o tipo.
    return String(value);
  }
}

const captureConsole = {
  log: (...args: unknown[]) => sink?.(args.map(formatValue).join(' ')),
  info: (...args: unknown[]) => sink?.(args.map(formatValue).join(' ')),
  debug: (...args: unknown[]) => sink?.(args.map(formatValue).join(' ')),
  warn: (...args: unknown[]) => sink?.(args.map(formatValue).join(' ')),
  error: (...args: unknown[]) => sink?.(args.map(formatValue).join(' ')),
};

const blockedNetwork = () => {
  throw new Error('Rede indisponível durante a execução do slide.');
};

for (const [name, value] of [
  ['console', captureConsole],
  ['fetch', blockedNetwork],
  ['XMLHttpRequest', undefined],
  ['importScripts', blockedNetwork],
  ['WebSocket', undefined],
] as const) {
  try {
    Object.defineProperty(self, name, { value, configurable: true, writable: true });
  } catch {
    // Alguns globais são somente-leitura neste navegador; seguir sem travar.
  }
}

/**
 * AsyncFunction permite await e não captura o escopo léxico deste módulo.
 * O código ainda enxerga os globais do Worker.
 */
async function execute(code: string): Promise<{ output: string; error?: string; ok: boolean }> {
  const lines: string[] = [];
  let outputSize = 0;
  sink = (line) => {
    if (outputSize + line.length + 1 > MAX_OUTPUT_CHARS) {
      throw new Error(`Saída excedeu o limite de ${MAX_OUTPUT_CHARS} caracteres.`);
    }
    outputSize += line.length + 1;
    lines.push(line);
  };

  try {
    const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor as new (
      body: string,
    ) => () => Promise<unknown>;
    const fn = new AsyncFunction('"use strict";\n' + code);
    await fn();
    return { output: lines.join('\n'), ok: true };
  } catch (error) {
    const message = error instanceof Error ? `${error.name}: ${error.message}` : `Erro: ${formatValue(error)}`;
    return { output: lines.join('\n'), error: message, ok: false };
  } finally {
    sink = null;
  }
}

self.onmessage = async (event: MessageEvent<JavaScriptRequest>) => {
  const { id, code } = event.data;
  const result = await execute(String(code ?? ''));
  const response: JavaScriptResponse = { id, ...result };
  self.postMessage(response);
};
