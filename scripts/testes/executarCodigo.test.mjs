// MEMÓRIA: não remover este import. Execute via npm test -- scripts/executarCodigo.test.mjs.
// systemd-run limita Node + Vite + Chrome; veja docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { Worker as NodeWorker } from 'node:worker_threads';
import { build } from 'esbuild';
import { avaliarCodigo, executarCodigoDoBloco } from '../../src/lib/block-studio/executarCodigo.ts';
import { getRuntimeStrategy, normalizeRunLanguage } from '../../src/lib/blocos/codigo/execucao/runCodeLanguages.ts';
import { canRunLocally, runCode } from '../../src/lib/blocos/codigo/execucao/runCodeRuntime.ts';
import { detectStdinReads, formatStdinDiagnostic } from '../../src/lib/blocos/codigo/execucao/stdinDetector.ts';
import { MAX_OUTPUT_CHARS, superviseWorker } from '../../src/lib/blocos/codigo/execucao/workerRunner.ts';

// Exercita o mesmo programa do Worker em uma thread real do Node; o adaptador
// converte apenas os eventos de transporte Web Worker ↔ worker_threads.
const bundle = await build({
  entryPoints: ['src/lib/blocos/codigo/execucao/javascript.worker.ts'],
  bundle: true,
  write: false,
  format: 'iife',
  target: 'es2022',
});
const workerProgram = `const { parentPort } = require('node:worker_threads');
  globalThis.self = globalThis;
  globalThis.postMessage = data => parentPort.postMessage(data);
  parentPort.on('message', data => self.onmessage?.({data}));
  ${bundle.outputFiles[0].text}`;

class BrowserWorkerAdapter {
  static instances = [];
  terminated = false;
  onmessage = null;
  onerror = null;
  onmessageerror = null;
  constructor(url) {
    assert.match(String(url), /javascript\.worker\.ts$/);
    this.thread = new NodeWorker(workerProgram, { eval: true });
    this.thread.on('message', (data) => this.onmessage?.({ data }));
    this.thread.on('error', (error) => this.onerror?.({ message: error.message }));
    BrowserWorkerAdapter.instances.push(this);
  }
  postMessage(message) {
    this.thread.postMessage(message);
  }
  terminate() {
    this.terminated = true;
    void this.thread.terminate();
  }
}

async function withWorker(run) {
  const previous = globalThis.Worker;
  globalThis.Worker = BrowserWorkerAdapter;
  try {
    await run();
  } finally {
    for (const worker of BrowserWorkerAdapter.instances) worker.terminate();
    globalThis.Worker = previous;
  }
}

test('executa programas e await em Worker, capturando stdout e erros sem perder a saída anterior', async () => {
  await withWorker(async () => {
    assert.equal(await avaliarCodigo('console.log(1 + 1)', 'js'), 'Saída\n2');
    assert.equal(await avaliarCodigo('console.log(await Promise.resolve("ok"))'), 'Saída\nok');
    assert.equal(await avaliarCodigo('undefined'), 'Execução concluída sem saída.');
    const result = await executarCodigoDoBloco('console.log("antes"); throw new Error("falhou")', 'javascript');
    assert.equal(result.failed, true);
    assert.equal(result.blocks[0].text, 'antes');
    assert.match(result.blocks[1].text, /falhou/);
    assert.match(await avaliarCodigo('console.log(await Promise.reject(new Error("falhou")))'), /falhou/);
    assert.match(await avaliarCodigo('1 +'), /SyntaxError/);
    assert.ok(BrowserWorkerAdapter.instances.every((worker) => worker.terminated));
  });
});

test('cada execução tem contexto novo e não altera o global da UI', async () => {
  await withWorker(async () => {
    await runCode('globalThis.__codigoTeste = "privado"; console.log("ok")', 'javascript');
    assert.equal(globalThis.__codigoTeste, undefined);
    const result = await runCode('console.log(typeof globalThis.__codigoTeste)', 'javascript');
    assert.equal(result.blocks[0].text, 'undefined');
  });
});

test('recusa stdin e linguagens sem runtime sem criar Worker nem acionar rede', async () => {
  const previousFetch = globalThis.fetch;
  const previousWorker = globalThis.Worker;
  globalThis.fetch = () => {
    throw new Error('Não deve haver rede');
  };
  globalThis.Worker = class {
    constructor() {
      throw new Error('Não deve criar Worker');
    }
  };
  try {
    assert.equal(canRunLocally('language-js'), true);
    assert.equal(canRunLocally('c'), true);
    assert.equal(canRunLocally('python'), true);
    for (const language of ['typescript', 'ts', 'plaintext', '']) {
      assert.equal(canRunLocally(language), false);
      const result = await runCode('codigo preservado', language);
      assert.equal(result.failed, true);
      assert.equal(result.meta, 'unavailable');
    }
    const result = await runCode('const resposta = prompt("Nome?");', 'javascript');
    assert.equal(result.meta, 'stdin');
    assert.deepEqual(result.refusedLines, [1]);

    const cResult = await runCode('int main() {\n  int x;\n  scanf("%d", &x);\n  return 0;\n}', 'c');
    assert.equal(cResult.failed, true);
    assert.equal(cResult.meta, 'stdin');
    assert.deepEqual(cResult.refusedLines, [3]);

    const pyResult = await runCode('nome = input("Nome: ")', 'python');
    assert.equal(pyResult.failed, true);
    assert.equal(pyResult.meta, 'stdin');
    assert.deepEqual(pyResult.refusedLines, [1]);
  } finally {
    globalThis.fetch = previousFetch;
    globalThis.Worker = previousWorker;
  }
});

test('erro ao criar Worker sem rede vira mensagem local legível', async () => {
  const previousFetch = globalThis.fetch;
  globalThis.fetch = () => Promise.reject(new Error('offline'));
  try {
    const result = await runCode('console.log("oi")', 'javascript');
    assert.equal(result.failed, true);
    // A mensagem deixou de expor o erro cru do Worker: o runner informa que o
    // runtime local falhou e anexa o aviso de execução remota desativada.
    assert.match(result.blocks[0].text, /Runtime local indisponível/);
    assert.equal(result.blocks.at(-1).label, 'Execução remota desativada');
  } finally {
    globalThis.fetch = previousFetch;
  }
});

test('cascata remota Judge0 -> Wandbox executa linguagens remotas e trata falhas', async () => {
  const previousFetch = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (url) => {
    calls.push(String(url));
    if (String(url).includes('judge0')) {
      return new Response(
        JSON.stringify({
          stdout: '42\n',
          stderr: null,
          compile_output: null,
          status: { id: 3, description: 'Accepted' },
        }),
        { status: 200 },
      );
    }
    throw new Error('unexpected url');
  };
  try {
    const ok = await runCode('int main() { return 0; }', 'cpp', { allowRemote: true });
    assert.equal(ok.failed, false);
    assert.equal(ok.blocks[0].text, '42');
    assert.equal(ok.meta, 'Judge0 · Accepted');
    assert.equal(calls.length, 1);

    // Fallback para Wandbox quando Judge0 falha
    calls.length = 0;
    globalThis.fetch = async (url) => {
      calls.push(String(url));
      if (String(url).includes('judge0')) return new Response('down', { status: 503 });
      return new Response(
        JSON.stringify({
          program_output: 'from-wandbox\n',
          program_error: '',
          compiler_error: '',
          status: '0',
        }),
        { status: 200 },
      );
    };
    const fallback = await runCode('public class Main {}', 'java', { allowRemote: true });
    assert.equal(fallback.failed, false);
    assert.equal(fallback.blocks[0].text, 'from-wandbox');
    assert.match(fallback.meta, /^Wandbox/);
    assert.equal(calls.length, 2);

    // Quando ambos falham, devolve erro legível sem lançar
    globalThis.fetch = async () => new Response('down', { status: 503 });
    const failed = await runCode('fn main() {}', 'rust', { allowRemote: true });
    assert.equal(failed.failed, true);
    assert.equal(failed.blocks[0].label, 'Não foi possível executar remotamente');
  } finally {
    globalThis.fetch = previousFetch;
  }
});

test('timeout mata laço infinito e a próxima execução funciona', async () => {
  await withWorker(async () => {
    const result = await superviseWorker(() => new BrowserWorkerAdapter('javascript.worker.ts'), 'while (true) {}', 80);
    assert.equal(result.status, 'timeout');
    assert.equal(BrowserWorkerAdapter.instances.at(-1).terminated, true);
    assert.equal((await runCode('console.log("recuperou")', 'javascript')).blocks[0].text, 'recuperou');
  });
});

test('cancelamento encerra Worker e sinal já cancelado não inicia execução', async () => {
  await withWorker(async () => {
    const controller = new AbortController();
    const pending = runCode('while (true) {}', 'javascript', { signal: controller.signal });
    controller.abort();
    assert.equal((await pending).meta, 'cancelled');
    assert.equal(BrowserWorkerAdapter.instances.at(-1).terminated, true);
    const count = BrowserWorkerAdapter.instances.length;
    assert.equal((await runCode('', 'javascript', { signal: controller.signal })).meta, 'cancelled');
    assert.equal(BrowserWorkerAdapter.instances.length, count);
  });
});

test('limita saída e mantém erro legível sem devolver payload excessivo', async () => {
  await withWorker(async () => {
    const result = await runCode('for (let i=0; i<10000; i++) console.log("abcdefghijklmnop")', 'javascript');
    assert.equal(result.failed, true);
    assert.ok(result.blocks.every((block) => block.text.length <= MAX_OUTPUT_CHARS));
    assert.match(result.blocks.at(-1).text, /Saída excedeu/);
  });
});

test('normalizeRunLanguage e getRuntimeStrategy resolvem aliases, prefixos, estratégias e nulos', () => {
  const cases = [
    ['js', 'javascript'],
    ['node', 'javascript'],
    ['language-js', 'javascript'],
    ['py', 'python'],
    ['python3', 'python'],
    ['lang-py', 'python'],
    ['c++', 'cpp'],
    ['cplusplus', 'cpp'],
    ['  C# ', 'csharp'],
    ['dotnet', 'csharp'],
    ['f90', 'fortran'],
    ['octave', 'matlab'],
    ['c', 'c'],
    ['java', 'java'],
    ['rust', 'rust'],
  ];
  for (const [input, expected] of cases) {
    assert.equal(normalizeRunLanguage(input), expected, input);
  }

  for (const unknown of ['typescript', 'ts', 'plaintext', 'unknown', '', '   ', null, undefined]) {
    assert.equal(normalizeRunLanguage(unknown), null, String(unknown));
  }

  assert.equal(getRuntimeStrategy('c'), 'picoc');
  assert.equal(getRuntimeStrategy('python'), 'pyodide');
  assert.equal(getRuntimeStrategy('javascript'), 'javascript');
  for (const remoteLang of ['cpp', 'java', 'csharp', 'go', 'rust', 'ruby', 'php', 'r', 'fortran', 'matlab']) {
    assert.equal(getRuntimeStrategy(remoteLang), 'remote', remoteLang);
  }
});

test('canRunLocally aceita javascript, c e python (inclusive aliases) e recusa java, rust e typescript', () => {
  for (const local of ['javascript', 'js', 'node', 'language-js', 'c', 'python', 'py', 'python3']) {
    assert.equal(canRunLocally(local), true, local);
  }
  for (const nonLocal of ['java', 'rust', 'typescript', 'ts', 'cpp', 'go', '']) {
    assert.equal(canRunLocally(nonLocal), false, nonLocal);
  }
});

test('detectStdinReads e formatStdinDiagnostic detectam stdin, ignoram comentários/strings e formatam caret', () => {
  // Python: detecta input() real e ignora comentários e docstrings/strings
  const pyCode = [
    '# nome = input("comentário")',
    '"""',
    'x = input("bloco")',
    '"""',
    'dica = "use input() aqui"',
    '  idade = input("Idade: ")',
  ].join('\n');
  const pyReads = detectStdinReads(pyCode, 'python');
  assert.equal(pyReads.length, 1);
  assert.deepEqual(
    { line: pyReads[0].line, column: pyReads[0].column, fn: pyReads[0].fn, text: pyReads[0].text },
    { line: 6, column: 10, fn: 'input', text: 'idade = input("Idade: ")' },
  );
  assert.equal(
    formatStdinDiagnostic(pyReads),
    'linha 6:11  idade = input("Idade: ")\n            ^^^^^ input lê da entrada padrão',
  );

  // C: scanf, getchar e fgets(..., stdin), ignorando comentários e literais
  const cCode = [
    '// scanf("%d", &x);',
    '/* getchar(); */',
    'const char *msg = "fgets(buf, 10, stdin)";',
    '  scanf("%d", &x);',
    '  int ch = getchar();',
    '  fgets(buf, sizeof(buf), stdin);',
  ].join('\n');
  const cReads = detectStdinReads(cCode, 'c');
  assert.deepEqual(
    cReads.map((r) => ({ line: r.line, fn: r.fn })),
    [
      { line: 4, fn: 'scanf' },
      { line: 5, fn: 'getchar' },
      { line: 6, fn: 'fgets' },
    ],
  );
  const cDiag = formatStdinDiagnostic(cReads);
  assert.match(cDiag, /^linha 4:3 {2}scanf\("%d", &x\);\n {11}\^\^\^\^\^ scanf lê da entrada padrão/m);
  assert.match(cDiag, /linha 5:12 {2}int ch = getchar\(\);\n {12}\^\^\^\^\^\^\^ getchar lê da entrada padrão/m);
  assert.match(cDiag, /linha 6:3 {2}fgets\(buf, sizeof\(buf\), stdin\);\n {11}\^\^\^\^\^ fgets lê da entrada padrão/m);

  // JavaScript: prompt, ignorando comentários e template strings
  const jsCode = ['// prompt("ignorado")', 'const texto = `prompt("ignorado")`;', 'const nome = prompt("Nome?");'].join(
    '\n',
  );
  const jsReads = detectStdinReads(jsCode, 'javascript');
  assert.equal(jsReads.length, 1);
  assert.equal(jsReads[0].line, 3);
  assert.equal(jsReads[0].fn, 'prompt');

  // Java: Scanner(System.in) deduplicado por linha, ignorando strings/comentários
  const javaCode = [
    '// new Scanner(System.in);',
    'String s = "new Scanner(System.in)";',
    'Scanner sc = new Scanner(System.in);',
  ].join('\n');
  const javaReads = detectStdinReads(javaCode, 'java');
  assert.equal(javaReads.length, 1);
  assert.equal(javaReads[0].line, 3);
  assert.equal(javaReads[0].fn, 'Scanner');
  assert.equal(detectStdinReads('System.out.println("ok");', 'java').length, 0);
});
