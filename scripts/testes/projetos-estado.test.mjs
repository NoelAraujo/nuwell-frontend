// MEMÓRIA: não remover este import. Use npm test -- scripts/projetos-estado.test.mjs;
// systemd-run limita toda a árvore a 4 GiB, sem swap. Ver docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
// Pente fino: autossave, sincronização, pasta local e anúncios do editor.
// Os módulos `.svelte.ts` usam runes, então são carregados pelo próprio Vite (SSR) —
// sem o plugin da API de projetos, para o processo poder terminar.
// Rodar: node --test scripts/projetos-estado.test.mjs
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'vite';
import { svelte } from '@sveltejs/vite-plugin-svelte';

const dormir = (ms) => new Promise((r) => setTimeout(r, ms));
const DECK = (titulo = 'Deck', blocos = ['a', 'b']) =>
  [
    { f: 'nuwell/deck/1', v: 3, t: titulo },
    {
      i: 's0000001',
      T: 'slide',
      d: { categoria: 'T', rodape: '', cantosRetos: false },
      g: { base: 'coluna', colunas: [1], linhas: blocos.map(() => 1), areas: blocos.map((b) => [b]), rolagem: true },
    },
    ...blocos.map((id) => ({ i: id, T: 'equacao', d: { latex: 'y=x', legenda: id } })),
  ]
    .map((l) => JSON.stringify(l))
    .join('\n') + '\n';

// --- ambiente de navegador mínimo --------------------------------------------
class FakeWS {
  static OPEN = 1;
  static instancias = [];
  readyState = 0;
  sent = [];
  constructor(url) {
    this.url = url;
    FakeWS.instancias.push(this);
  }
  send(dado) {
    this.sent.push(JSON.parse(dado));
  }
  close() {
    this.readyState = 3;
  }
  abrir() {
    this.readyState = 1;
    this.onopen?.();
  }
  receber(msg) {
    this.onmessage?.({ data: JSON.stringify(msg) });
  }
}
globalThis.WebSocket = FakeWS;
globalThis.location = new URL('http://127.0.0.1:5190/');
globalThis.history = { state: null, replaceState() {} };

let server, Sincronizacao, autossave, editor, idioma, pastaLocal;
before(async () => {
  server = await createServer({
    configFile: false,
    root: process.cwd(),
    logLevel: 'error',
    cacheDir: '/tmp/nuwell-vcache-estado',
    plugins: [svelte()],
    server: { middlewareMode: true, hmr: false, watch: null },
    appType: 'custom',
    optimizeDeps: { noDiscovery: true },
  });
  ({ Sincronizacao } = await server.ssrLoadModule('/src/lib/projetos/sincronizacao.ts'));
  ({ autossave } = await server.ssrLoadModule('/src/lib/projetos/autossave.svelte.ts'));
  ({ editor } = await server.ssrLoadModule('/src/lib/state/editor.svelte.ts'));
  ({ idioma } = await server.ssrLoadModule('/src/lib/state/idioma.svelte.ts'));
  ({ pastaLocal } = await server.ssrLoadModule('/src/lib/projetos/pastaLocal.svelte.ts'));
});
after(async () => {
  await server.close();
});

// --- (4) sincronizacao.ts -----------------------------------------------------
test('sincronizacao: re-subscribe por patch com base divergente leva protocol', () => {
  FakeWS.instancias.length = 0;
  const sync = new Sincronizacao(
    'demo',
    DECK(),
    'r1',
    () => {},
    () => {},
  );
  const ws = FakeWS.instancias[0];
  ws.abrir();
  assert.equal(ws.sent[0].protocol, 1, 'o subscribe do onopen leva protocol');
  ws.receber({ type: 'patch', nome: 'demo', base: 'outra', revisao: 'r9', ops: [] });
  const resub = ws.sent[1];
  assert.equal(resub.type, 'subscribe');
  assert.equal(resub.protocol, 1, 're-subscribe sem protocol');
  sync.fechar();
});

// --- (3) pastaLocal ------------------------------------------------------------
function pastaFalsa() {
  const arquivos = new Map();
  const arquivo = (caminho) => ({
    async getFile() {
      return arquivos.get(caminho);
    },
    async createWritable() {
      let pendente = '';
      return {
        async write(dado) {
          await dormir(typeof dado === 'string' && dado.length > 100 ? 60 : 2);
          pendente = dado;
        },
        async close() {
          arquivos.set(caminho, pendente);
        },
      };
    },
  });
  const dir = (prefixo) => ({
    name: prefixo,
    async getDirectoryHandle(n) {
      return dir(`${prefixo}/${n}`);
    },
    async getFileHandle(n) {
      return arquivo(`${prefixo}/${n}`);
    },
    async removeEntry() {},
  });
  return { raiz: dir('raiz'), arquivos };
}

test('pastaLocal: gravações seguidas do mesmo arquivo terminam em ordem', async () => {
  const { raiz, arquivos } = pastaFalsa();
  pastaLocal.handle = raiz;
  pastaLocal.permissaoConcedida = true;
  const antigo = 'A'.repeat(500);
  await Promise.all([pastaLocal.espelharDeck('p', antigo), pastaLocal.espelharDeck('p', 'novo')]);
  assert.equal(arquivos.get('raiz/p/deck.ndjson'), 'novo');
  pastaLocal.handle = null;
});

// --- (1)(2) autossave ---------------------------------------------------------
function instalarFetch() {
  const puts = [];
  const soltar = [];
  globalThis.fetch = (url, init = {}) => {
    const metodo = init.method ?? 'GET';
    if (metodo === 'PUT') {
      puts.push({ url: String(url), body: JSON.parse(init.body) });
      return new Promise((resolve, reject) => {
        const ok = () => resolve(new Response(JSON.stringify({ revisao: `r${puts.length}` }), { status: 200 }));
        soltar.push(ok);
        init.signal?.addEventListener('abort', () => reject(init.signal.reason));
      });
    }
    return Promise.resolve(new Response(JSON.stringify({ erro: 'x' }), { status: 404 }));
  };
  return { puts, soltarTudo: () => soltar.splice(0).forEach((f) => f()) };
}

test('autossave: flush não fica pendurado quando o PUT trava', async () => {
  const { soltarTudo } = instalarFetch();
  const timeoutOriginal = AbortSignal.timeout;
  AbortSignal.timeout = () => timeoutOriginal.call(AbortSignal, 150); // não esperar o prazo real
  autossave.pronto = true;
  try {
    void autossave.forcarSalvar(); // PUT que nunca responde
    const resultado = await Promise.race([
      autossave.flush().then(() => 'terminou'),
      dormir(1500).then(() => 'pendurado'),
    ]);
    assert.equal(resultado, 'terminou');
  } finally {
    AbortSignal.timeout = timeoutOriginal;
    soltarTudo();
    await dormir(80);
  }
});

test('autossave: nenhum PUT órfão dispara depois de trocar de projeto', async () => {
  const { puts, soltarTudo } = instalarFetch();
  autossave.pronto = true;
  autossave.estado = 'inicial';
  const primeiro = autossave.forcarSalvar(); // fica gravando
  await dormir(20);
  void autossave.forcarSalvar(); // cai no ramo "já está gravando": agenda retentativa
  await dormir(20);
  assert.equal(puts.length, 1);
  // troca de projeto: lerProjeto -> 404, mas a sessão já foi interrompida
  await autossave.abrirProjetoExistente('outro');
  soltarTudo();
  await primeiro;
  const antes = puts.length;
  await dormir(1100); // mais que o ATRASO de 800 ms
  assert.equal(puts.length, antes, 'timer órfão gravou depois da troca');
});

test('desfazer nunca atravessa projetos: abrir ou importar outro zera o histórico', async () => {
  const fetchAnterior = globalThis.fetch;
  const nomeAnterior = autossave.nome;
  globalThis.fetch = async (url) => {
    const nome = /projetos\/([^/?]+)/.exec(String(url))?.[1];
    return new Response(JSON.stringify({ nome, texto: DECK(nome), revisao: `r-${nome}` }), {
      headers: { 'content-type': 'application/json' },
    });
  };
  try {
    editor.addSlide();
    assert.ok(editor.passos > 0);
    assert.equal(await autossave.aplicarDoDisco('aula-a', 'inicial'), true);
    assert.equal(editor.title, 'aula-a');
    assert.equal(editor.passos, 0);
    assert.equal(editor.desfazer(), false);
    assert.equal(editor.title, 'aula-a');

    // Recarregar o mesmo projeto continua sendo um passo desfazível.
    editor.addSlide();
    await autossave.aplicarDoDisco('aula-a', 'evento');
    assert.equal(editor.slides.length, 1);
    assert.equal(editor.desfazer(), true);
    assert.equal(editor.slides.length, 2);

    autossave.adotarImportacao({ nome: 'aula-b', texto: DECK('aula-b'), revisao: 'r-b' });
    assert.equal(editor.passos, 0);
    assert.equal(editor.passosRefazer, 0);
    assert.equal(editor.desfazer(), false);
    assert.equal(editor.title, 'aula-b');
  } finally {
    autossave.pronto = false;
    await dormir(20);
    autossave.nome = nomeAnterior;
    globalThis.fetch = fetchAnterior;
  }
});

// --- (5)(6) editor --------------------------------------------------------------
test('editor: documento remoto não deixa swapSource/realces apontando para bloco que sumiu', () => {
  assert.ok(editor.abrirNDJSON(DECK('D', ['a', 'b', 'c'])).ok);
  editor.swapActive = true;
  editor.chooseSwapSource('c');
  editor.swapTarget = 'c';
  editor.highlight = 'c';
  editor.dragBlock = 'c';
  editor.flash = { slide: 1, block: 'c' };
  assert.ok(editor.aplicarDocumentoRemoto(DECK('D', ['a', 'b'])).ok);
  assert.equal(editor.swapSource, null);
  assert.equal(editor.swapTarget, null);
  assert.equal(editor.highlight, null);
  assert.equal(editor.dragBlock, null);
  assert.equal(editor.flash, null);
});

test('editor: documento remoto preserva a troca em curso quando os blocos continuam existindo', () => {
  assert.ok(editor.abrirNDJSON(DECK('D', ['a', 'b', 'c'])).ok);
  editor.chooseSwapSource('a');
  assert.ok(editor.aplicarDocumentoRemoto(DECK('Outro título', ['a', 'b', 'c'])).ok);
  assert.equal(editor.swapSource, 'a');
});

test('editor: anúncios em en-US não saem em português', () => {
  idioma.atual = 'en-US';
  try {
    const EN_OK = (s) =>
      !/[áàâãéêíóôõúç]/i.test(s) && !/\b(Slide em|duplicad|exclu|Ordem|Anota|Deck aberto|Selecione|Troca)\b/i.test(s);
    const colhidos = [];
    const registrar = (rotulo) => colhidos.push([rotulo, editor.announcement]);
    assert.ok(editor.abrirNDJSON(DECK('D', ['a', 'b'])).ok);
    registrar('abrirNDJSON');
    editor.insertBlankSlide(0);
    registrar('insertBlankSlide');
    const ids = editor.slides.map((s) => s.id);
    editor.duplicateSlides([ids[0]]);
    registrar('duplicateSlides 1');
    editor.duplicateSlides(editor.slides.slice(0, 2).map((s) => s.id));
    registrar('duplicateSlides n');
    editor.moveSlidesBy([editor.slides[1].id], 1);
    registrar('moveSlidesBy');
    editor.moveSlidesToSection([editor.slides[0].id], 'Intro');
    registrar('moveSlidesToSection');
    editor.setSlidesHidden([editor.slides[0].id], true);
    registrar('setSlidesHidden');
    editor.setSlidesHidden([editor.slides[0].id], false);
    registrar('setSlidesHidden off');
    editor.setSlidesMarked([editor.slides[0].id], true);
    registrar('setSlidesMarked');
    editor.setSlidesMarked([editor.slides[0].id], false);
    registrar('setSlidesMarked off');
    editor.setSlideNotes(editor.slides[0].id, 'nota');
    registrar('setSlideNotes');
    editor.removeSlides([editor.slides[0].id]);
    registrar('removeSlides 1');
    editor.removeSlides(editor.slides.slice(0, 2).map((s) => s.id));
    registrar('removeSlides n');
    editor.setSwapMode(true);
    registrar('setSwapMode on');
    editor.setSwapMode(false);
    registrar('setSwapMode off');
    const ruins = colhidos.filter(([, msg]) => !msg || !EN_OK(msg));
    assert.deepEqual(ruins, [], 'anúncios em português com idioma en-US');
  } finally {
    idioma.atual = 'pt-BR';
  }
});

// --- comparação: helper legado de criar cópia, sem disco nem rede reais --------
function deckComparacaoParaCopia() {
  return (
    [
      { f: 'nuwell/deck/1', v: 3, t: 'Original' },
      {
        i: 's0000001',
        T: 'slide',
        d: { categoria: 'BIOLOGIA' },
        g: { colunas: [1], linhas: [1], areas: [['comparacao']] },
      },
      {
        i: 'comparacao',
        T: 'comparacao',
        d: { inicial: { imagem: 'imagens/fora.png' }, revelada: { imagem: 'imagens/dentro.png' } },
      },
    ]
      .map((x) => JSON.stringify(x))
      .join('\n') + '\n'
  );
}
for (const scenario of ['ok', 'falha-upload', 'edicao-durante-upload', 'edicao-durante-save'])
  test(`autossave: cópia de comparação ${scenario} preserva assets e edições da origem`, async () => {
    const oldFetch = globalThis.fetch,
      oldBitmap = globalThis.createImageBitmap;
    const puts = [];
    const png = Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a4xkAAAAASUVORK5CYII=',
      'base64',
    );
    assert.equal(editor.abrirNDJSON(deckComparacaoParaCopia()).ok, true);
    autossave.nome = 'origem';
    const before = editor.paraNDJSON();
    const estadoAntes = autossave.estado;
    globalThis.createImageBitmap = async () => ({ width: 1, height: 1, close() {} });
    globalThis.fetch = async (url, init = {}) => {
      const path = String(url),
        method = init.method ?? 'GET';
      if (method === 'GET')
        return path.includes('/imagens/')
          ? new Response(png, { headers: { 'content-type': 'image/png' } })
          : new Response('{}', { status: 404 });
      puts.push({ url: path, body: init.body });
      if (path.includes('/imagens/')) {
        if (scenario === 'falha-upload')
          return new Response(JSON.stringify({ erro: 'Falha simulada' }), { status: 400 });
        if (scenario === 'edicao-durante-upload') editor.title = 'Edição nova';
        return new Response('{}');
      }
      if (scenario === 'edicao-durante-save') editor.title = 'Edição nova';
      return new Response(JSON.stringify({ revisao: 'copiada' }));
    };
    try {
      const result = await autossave.criarNovoProjeto('Cópia arquivos', true);
      if (scenario === 'ok') {
        assert.equal(result.ok, true, result.erro);
        assert.equal(autossave.nome, 'copia-arquivos');
        assert.equal(puts.filter((p) => p.url.includes('/imagens/')).length, 2);
        const saved = puts.find((p) => !p.url.includes('/imagens/'));
        const data = JSON.parse(JSON.parse(saved.body).texto.trim().split('\n')[2]).d;
        assert.match(data.inicial.imagem, /^imagens\/comparacao-/);
        assert.match(data.revelada.imagem, /^imagens\/comparacao-/);
        assert.equal(editor.slides[0].blocks[0].data.inicial.imagem, data.inicial.imagem);
      } else {
        assert.equal(result.ok, false);
        assert.equal(autossave.nome, 'origem');
        if (scenario === 'falha-upload') {
          assert.equal(editor.paraNDJSON(), before);
          assert.equal(autossave.estado, estadoAntes);
        } else assert.equal(editor.title, 'Edição nova');
        if (scenario !== 'edicao-durante-save')
          assert.equal(puts.filter((p) => !p.url.includes('/imagens/')).length, 0);
      }
    } finally {
      globalThis.fetch = oldFetch;
      globalThis.createImageBitmap = oldBitmap;
    }
  });
