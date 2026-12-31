// MEMÓRIA: não remover este import. Execute com scripts/teste-memoria-limitada.sh node este-arquivo.
// systemd-run limita Node + Chrome; veja docs/guias/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const RAIZ = fileURLToPath(new URL('../../', import.meta.url));
const DIST = join(RAIZ, 'dist');
const ARQUIVOS = [
  'worker.js',
  'motor.py',
  'pyodide.js',
  'pyodide.asm.js',
  'pyodide.asm.wasm',
  'python_stdlib.zip',
  'pyodide-lock.json',
  'sympy-1.13.3-py3-none-any.whl',
  'mpmath-1.3.0-py3-none-any.whl',
];

function portaLivre() {
  return new Promise((resolve, reject) => {
    const sonda = createServer();
    sonda.once('error', reject);
    sonda.listen(0, '127.0.0.1', () => {
      const endereco = sonda.address();
      const porta = typeof endereco === 'object' && endereco ? endereco.port : 0;
      sonda.close(() => resolve(porta));
    });
  });
}

async function main() {
  for (const arquivo of ARQUIVOS) {
    const caminho = join(DIST, 'sympy-verificacao', arquivo);
    assert.ok(existsSync(caminho), 'build ausente: ' + caminho + '. Rode npm run build antes.');
  }
  const worker = await readFile(join(DIST, 'sympy-verificacao', 'worker.js'), 'utf8');
  assert.ok(worker.includes('await loadPyodide'), 'o worker do build não tem o carregamento corrigido');
  assert.ok(existsSync(join(DIST, 'index.html')), 'build sem index.html');

  const temp = await mkdtemp(join(tmpdir(), 'nuwell-sympy-producao-'));
  const porta = await portaLivre();
  const servidor = spawn(process.execPath, ['servidor/estatico.mjs'], {
    cwd: RAIZ,
    env: { ...process.env, PORT: String(porta), NUWELL_DIST: DIST, NUWELL_PROJECT_ROOT: temp },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let saida = '';
  let erroServidor = '';
  servidor.stdout.on('data', (pedaco) => {
    saida += pedaco.toString();
  });
  servidor.stderr.on('data', (pedaco) => {
    erroServidor += pedaco.toString();
  });

  let navegador;
  try {
    await new Promise((resolve, reject) => {
      const limite = setTimeout(() => reject(new Error('servidor não subiu. ' + erroServidor)), 30000);
      const olhar = () => {
        if (saida.includes('Nuwell estático em')) {
          clearTimeout(limite);
          resolve();
        }
      };
      servidor.stdout.on('data', olhar);
      servidor.once('exit', (codigo) => {
        clearTimeout(limite);
        reject(new Error('servidor saiu com código ' + codigo + '. ' + erroServidor));
      });
    });

    navegador = await chromium.launch({ executablePath: '/usr/bin/google-chrome', headless: true });
    const contexto = await navegador.newContext();
    const pagina = await contexto.newPage();
    const pedidos = [];
    contexto.on('request', (pedido) => pedidos.push(pedido.url()));
    const erros = [];
    pagina.on('pageerror', (erro) => erros.push(erro?.stack || String(erro)));
    const base = 'http://127.0.0.1:' + porta;
    await pagina.goto(base + '/health', { waitUntil: 'load' });

    const itens = [
      { indice: 0, a: '(x+x)', b: '(2*x)' },
      { indice: 1, a: '(2+2)', b: '5' },
      { indice: 2, a: 'x', b: '2' },
      { indice: 3, a: '(x**(-1))', b: 'x**(-1)' },
      { indice: 4, a: '((1)/(x))', b: '((1)/(x))' },
    ];
    const resultado = await pagina.evaluate(async (lote) => {
      const w = new Worker('/sympy-verificacao/worker.js');
      return await new Promise((resolve, reject) => {
        const limite = setTimeout(() => {
          w.terminate();
          reject(new Error('tempo esgotado no worker de produção'));
        }, 120000);
        const recebidos = [];
        w.onerror = (evento) => {
          clearTimeout(limite);
          w.terminate();
          reject(new Error('worker error: ' + (evento.message || 'erro')));
        };
        w.onmessage = (evento) => {
          const dado = evento.data;
          if (!dado || typeof dado !== 'object') return;
          if (dado.tipo === 'item') recebidos[dado.indice] = { estado: dado.estado, motivo: dado.motivo };
          if (dado.tipo === 'erro') {
            clearTimeout(limite);
            w.terminate();
            reject(new Error('worker respondeu erro: ' + String(dado.mensagem || '')));
          }
          if (dado.tipo === 'fim') {
            clearTimeout(limite);
            w.terminate();
            resolve(recebidos);
          }
        };
        w.postMessage({ id: 1, itens: lote });
      });
    }, itens);

    assert.equal(resultado[0]?.estado, 'equivalente');
    assert.equal(resultado[1]?.estado, 'inconsistente');
    assert.equal(resultado[2]?.estado, 'não verificado');
    assert.equal(resultado[3]?.estado, 'não verificado');
    assert.equal(resultado[4]?.estado, 'não verificado');
    assert.deepEqual(erros, []);

    const alvo = new URL(base);
    const externas = pedidos.filter((url) => {
      const endereco = new URL(url);
      return (endereco.protocol === 'http:' || endereco.protocol === 'https:') && endereco.host !== alvo.host;
    });
    assert.deepEqual(externas, [], 'requisições externas: ' + externas.join(', '));
    const locais = [...new Set(
      pedidos
        .filter((url) => new URL(url).pathname.startsWith('/sympy-verificacao/'))
        .map((url) => new URL(url).pathname),
    )];
    for (const esperado of [
      '/sympy-verificacao/worker.js',
      '/sympy-verificacao/motor.py',
      '/sympy-verificacao/pyodide.js',
      '/sympy-verificacao/pyodide.asm.wasm',
      '/sympy-verificacao/python_stdlib.zip',
    ]) {
      assert.ok(locais.includes(esperado), 'faltou ' + esperado + '; pedidos: ' + locais.sort().join(', '));
    }
    assert.ok(locais.some((caminho) => caminho.includes('sympy') && caminho.endsWith('.whl')));
    process.stdout.write('Conferência SymPy de produção: worker real carregado de dist, 5 casos conferidos, sem rede externa.\n');
  } finally {
    await navegador?.close().catch(() => {});
    if (servidor.exitCode === null) {
      servidor.kill('SIGTERM');
      await new Promise((resolve) => {
        const limite = setTimeout(() => {
          servidor.kill('SIGKILL');
          resolve();
        }, 5000);
        servidor.once('exit', () => {
          clearTimeout(limite);
          resolve();
        });
      });
    }
    await rm(temp, { recursive: true, force: true });
  }
}

await main();
