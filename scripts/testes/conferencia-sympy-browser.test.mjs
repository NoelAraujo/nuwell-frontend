// MEMÓRIA: não remover este import. Execute via npm test -- scripts/testes/conferencia-sympy-browser.test.mjs.
// systemd-run limita Node + Vite + Chrome; veja docs/guias/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { createServer } from 'vite';

const RAIZ = fileURLToPath(new URL('../../', import.meta.url));
const FIXTURE = `conferencia-sympy-browser-${process.pid}.html`;
const PAGINA = `<!doctype html>
<html lang="pt-BR">
  <head>
    <meta charset="utf-8" />
    <title>Conferência SymPy</title>
  </head>
  <body>
    <p id="pagina">Fixture temporária da conferência SymPy.</p>
    <script type="module">
      import { conferir, extrair } from '/src/lib/harness/conferenciaSympy.ts';
      window.__conferencia = { conferir, extrair };
    </script>
  </body>
</html>
`;

const CASOS = [
  { latex: 'x+x=2x', estado: 'equivalente' },
  { latex: String.raw`\frac{0{,}109 - 0{,}013}{0{,}10}=0{,}96`, estado: 'equivalente' },
  { latex: '2+2=5', estado: 'inconsistente' },
  { latex: 'x=2', estado: 'não verificado' },
  { latex: String.raw`x^{-1}x^{2}=x`, estado: 'não verificado' },
  { latex: String.raw`\frac{1}{x}=x^{-1}`, estado: 'não verificado' },
];

let servidor;
let navegador;
let base;
let root;
let ambienteAnterior;

function deck(slideId, latexes) {
  const linhas = [
    JSON.stringify({ f: 'nuwell/deck/1', v: 3, t: 'Teste' }),
    JSON.stringify({
      i: slideId,
      T: 'slide',
      d: {},
      g: { base: 'coluna', areas: [], linhas: [1], colunas: [1] },
    }),
    ...latexes.map((latex, indice) => JSON.stringify({ i: 'e' + indice, T: 'equacao', d: { latex } })),
  ];
  return linhas.join('\n') + '\n';
}

async function abrirConferencia({ preparar } = {}) {
  const contexto = await navegador.newContext({ viewport: { width: 1200, height: 800 } });
  const pedidos = new Set();
  const registrar = (pedido) => pedidos.add(pedido.url());
  contexto.on('request', registrar);
  const pagina = await contexto.newPage();
  pagina.on('request', registrar);
  const erros = [];
  pagina.on('pageerror', (erro) => erros.push(erro?.stack || String(erro)));
  await contexto.addInitScript(() => {
    window.__rejeicoesNaoTratadas = [];
    window.addEventListener('unhandledrejection', (evento) => {
      const motivo = evento.reason;
      window.__rejeicoesNaoTratadas.push(motivo && motivo.stack ? motivo.stack : String(motivo));
    });
  });
  if (preparar) await preparar(contexto, pagina);
  await pagina.goto(`${base}/${FIXTURE}`, { waitUntil: 'load' });
  await pagina.waitForFunction(() => Boolean(window.__conferencia));
  return { contexto, pagina, pedidos, erros };
}

/** Confere os pedidos do worker/Pyodide/SymPy e devolve os caminhos locais, sem duplicatas. */
function verificarPedidosLocais(pedidos) {
  const alvo = new URL(base);
  const urls = [...pedidos];
  const externas = urls.filter((url) => {
    const endereco = new URL(url);
    return (endereco.protocol === 'http:' || endereco.protocol === 'https:') && endereco.host !== alvo.host;
  });
  assert.deepEqual(externas, [], `requisições externas: ${externas.join(', ')}`);
  const caminhos = [];
  for (const url of urls) {
    const endereco = new URL(url);
    if (!endereco.pathname.startsWith('/sympy-verificacao/')) continue;
    assert.equal(endereco.host, alvo.host, `arquivo do motor fora do origin: ${url}`);
    caminhos.push(endereco.pathname);
  }
  assert.ok(caminhos.length > 0, 'o worker local não foi requisitado');
  return [...new Set(caminhos)];
}

function conferirPedidosDoMotor(pedidos) {
  const caminhos = verificarPedidosLocais(pedidos);
  for (const caminho of [
    '/sympy-verificacao/worker.js',
    '/sympy-verificacao/motor.py',
    '/sympy-verificacao/pyodide.js',
    '/sympy-verificacao/pyodide.asm.wasm',
    '/sympy-verificacao/python_stdlib.zip',
  ]) {
    assert.ok(caminhos.includes(caminho), `faltou ${caminho}; pedidos: ${caminhos.sort().join(', ')}`);
  }
  assert.ok(
    caminhos.some((caminho) => caminho.includes('sympy') && caminho.endsWith('.whl')),
    `wheel do SymPy não foi local; pedidos: ${caminhos.sort().join(', ')}`,
  );
}

before(async () => {
  root = await mkdtemp(join(tmpdir(), 'nuwell-conferencia-sympy-'));
  ambienteAnterior = process.env.NUWELL_PROJECT_ROOT;
  process.env.NUWELL_PROJECT_ROOT = root;
  await writeFile(join(RAIZ, FIXTURE), PAGINA);
  servidor = await createServer({
    root: RAIZ,
    logLevel: 'error',
    cacheDir: join(root, '.vite'),
    server: { hmr: false, port: 0, host: '127.0.0.1' },
  });
  await servidor.listen();
  const endereco = servidor.httpServer.address();
  if (!endereco || typeof endereco === 'string') throw new Error('o Vite não informou a porta');
  base = `http://127.0.0.1:${endereco.port}`;
  navegador = await chromium.launch({ executablePath: '/usr/bin/google-chrome', headless: true });
});

after(async () => {
  await navegador?.close();
  await servidor?.close();
  if (ambienteAnterior === undefined) delete process.env.NUWELL_PROJECT_ROOT;
  else process.env.NUWELL_PROJECT_ROOT = ambienteAnterior;
  if (root) await rm(root, { recursive: true, force: true });
  await rm(join(RAIZ, FIXTURE), { force: true });
});

test(
  'worker real confere equivalência, inconsistência e domínios sem requisições externas',
  { timeout: 180000 },
  async () => {
    const sessao = await abrirConferencia();
    try {
      const ndjson = deck(
        's0000001',
        CASOS.map((caso) => caso.latex),
      );
      const resultado = await sessao.pagina.evaluate(async (linhas) => {
        const { extrair, conferir } = window.__conferencia;
        const itens = extrair(linhas, new Map()).itens;
        return { itens, resposta: await conferir(itens) };
      }, ndjson);
      assert.equal(resultado.itens.length, CASOS.length, 'cada caso precisa gerar um item');
      for (const item of resultado.itens) {
        assert.ok(item.lados[0] && item.lados[1], `lados ausentes em ${item.original}`);
      }
      assert.equal(resultado.resposta.problema, undefined);
      assert.deepEqual(
        resultado.resposta.itens.map((item) => item.estado),
        CASOS.map((caso) => caso.estado),
        'estados: ' + CASOS.map((caso) => `${caso.latex} => ${caso.estado}`).join('; '),
      );
      conferirPedidosDoMotor(sessao.pedidos);
    } finally {
      await sessao.contexto.close();
    }
  },
);

test('lotes sequenciais com conteúdos diferentes não misturam resultados', { timeout: 180000 }, async () => {
  const sessao = await abrirConferencia();
  try {
    const loteA = deck('s0000011', ['x+x=2x', '2+2=5']);
    const loteB = deck('s0000012', ['1+1=3', 'y+y=2y', 'x=2']);
    const resultado = await sessao.pagina.evaluate(
      async ({ a, b }) => {
        const { extrair, conferir } = window.__conferencia;
        const itensA = extrair(a, new Map()).itens;
        const itensB = extrair(b, new Map()).itens;
        const respostaA = await conferir(itensA);
        const respostaB = await conferir(itensB);
        const resumir = (resposta) => ({
          estados: resposta.itens.map((item) => item.estado),
          slides: [...new Set(resposta.itens.map((item) => item.slideId))],
          blocos: resposta.itens.map((item) => item.bloco),
          problema: resposta.problema ?? null,
        });
        return { a: resumir(respostaA), b: resumir(respostaB) };
      },
      { a: loteA, b: loteB },
    );
    assert.deepEqual(resultado.a.estados, ['equivalente', 'inconsistente']);
    assert.deepEqual(resultado.a.slides, ['s0000011']);
    assert.deepEqual(resultado.a.blocos, ['e0', 'e1']);
    assert.equal(resultado.a.problema, null);
    assert.deepEqual(resultado.b.estados, ['inconsistente', 'equivalente', 'não verificado']);
    assert.deepEqual(resultado.b.slides, ['s0000012']);
    assert.deepEqual(resultado.b.blocos, ['e0', 'e1', 'e2']);
    assert.equal(resultado.b.problema, null);
  } finally {
    await sessao.contexto.close();
  }
});

test(
  'falha ao carregar o worker devolve todos os itens não verificados com problema motor',
  { timeout: 90000 },
  async () => {
    const sessao = await abrirConferencia({
      preparar: async (contexto) => {
        await contexto.route('**/sympy-verificacao/worker.js', (rota) => rota.abort());
      },
    });
    try {
      const ndjson = deck('s0000020', ['x+x=2x', '2+2=5']);
      const resultado = await sessao.pagina.evaluate(async (linhas) => {
        const { extrair, conferir } = window.__conferencia;
        const itens = extrair(linhas, new Map()).itens;
        const resposta = await conferir(itens);
        await new Promise((resolver) => setTimeout(resolver, 200));
        return { resposta, rejeicoes: window.__rejeicoesNaoTratadas };
      }, ndjson);
      assert.equal(resultado.resposta.problema, 'motor');
      assert.equal(resultado.resposta.itens.length, 2);
      for (const item of resultado.resposta.itens) {
        assert.equal(item.estado, 'não verificado');
        assert.equal(item.motivo, 'motor');
      }
      assert.deepEqual(resultado.rejeicoes, []);
      assert.deepEqual(sessao.erros, []);
    } finally {
      await sessao.contexto.close();
    }
  },
);

test('timeout mínimo devolve itens não verificados com problema tempo', { timeout: 90000 }, async () => {
  const sessao = await abrirConferencia();
  try {
    const ndjson = deck('s0000030', ['x+x=2x', '2+2=5']);
    const resultado = await sessao.pagina.evaluate(async (linhas) => {
      const { extrair, conferir } = window.__conferencia;
      const itens = extrair(linhas, new Map()).itens;
      const resposta = await conferir(itens, { timeoutMs: 1 });
      await new Promise((resolver) => setTimeout(resolver, 200));
      return { resposta, rejeicoes: window.__rejeicoesNaoTratadas };
    }, ndjson);
    assert.equal(resultado.resposta.problema, 'tempo');
    assert.equal(resultado.resposta.itens.length, 2);
    for (const item of resultado.resposta.itens) {
      assert.equal(item.estado, 'não verificado');
      assert.equal(item.motivo, 'tempo');
    }
    assert.deepEqual(resultado.rejeicoes, []);
  } finally {
    await sessao.contexto.close();
  }
});

test(
  'cancelamento por AbortController devolve itens não verificados com problema cancelada',
  { timeout: 90000 },
  async () => {
    const sessao = await abrirConferencia();
    try {
      const ndjson = deck('s0000040', ['x+x=2x', '2+2=5']);
      const resultado = await sessao.pagina.evaluate(async (linhas) => {
        const { extrair, conferir } = window.__conferencia;
        const itens = extrair(linhas, new Map()).itens;
        const controlador = new AbortController();
        const promessa = conferir(itens, { sinal: controlador.signal });
        controlador.abort();
        const resposta = await promessa;
        await new Promise((resolver) => setTimeout(resolver, 200));
        return { resposta, rejeicoes: window.__rejeicoesNaoTratadas };
      }, ndjson);
      assert.equal(resultado.resposta.problema, 'cancelada');
      assert.equal(resultado.resposta.itens.length, 2);
      for (const item of resultado.resposta.itens) {
        assert.equal(item.estado, 'não verificado');
        assert.equal(item.motivo, 'cancelada');
      }
      assert.deepEqual(resultado.rejeicoes, []);
    } finally {
      await sessao.contexto.close();
    }
  },
);

test('item sem lados não carrega o worker nem o Pyodide', { timeout: 90000 }, async () => {
  const sessao = await abrirConferencia();
  try {
    const ndjson = deck('s0000050', [String.raw`\sqrt{x}=x`]);
    const resultado = await sessao.pagina.evaluate(async (linhas) => {
      const { extrair, conferir } = window.__conferencia;
      const itens = extrair(linhas, new Map()).itens;
      const resposta = await conferir(itens);
      await new Promise((resolver) => setTimeout(resolver, 400));
      return { itens, resposta };
    }, ndjson);
    assert.equal(resultado.itens.length, 1);
    assert.deepEqual(resultado.itens[0].lados, ['', '']);
    assert.equal(resultado.resposta.problema, undefined);
    assert.equal(resultado.resposta.itens.length, 1);
    assert.equal(resultado.resposta.itens[0].estado, 'não verificado');
    assert.equal(resultado.resposta.itens[0].motivo, 'fora-da-gramatica');
    const doMotor = [...sessao.pedidos].filter((url) => new URL(url).pathname.startsWith('/sympy-verificacao/'));
    assert.deepEqual(doMotor, [], `o worker não deveria carregar: ${doMotor.join(', ')}`);
  } finally {
    await sessao.contexto.close();
  }
});
