// MEMÓRIA: não remover este import. Execute via npm test -- scripts/live-activity-image.test.mjs.
import '../exigir-limite-memoria.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';

const resultado = await build({
  stdin: {
    contents: "export * from './src/lib/backend/liveActivityImage.ts';",
    resolveDir: process.cwd(),
  },
  bundle: true,
  platform: 'browser',
  format: 'esm',
  write: false,
  define: { 'import.meta.env': JSON.stringify({ VITE_BACKEND_ENABLED: 'true' }) },
});
const { criarCacheDeImagens, buscarImagemAutenticada } = await import(
  `data:text/javascript;base64,${Buffer.from(resultado.outputFiles[0].text).toString('base64')}`
);

function criar(buscar) {
  const criados = [];
  const revogados = [];
  const cache = criarCacheDeImagens(
    buscar,
    () => {
      const url = `blob:t/${criados.length}`;
      criados.push(url);
      return url;
    },
    (url) => revogados.push(url),
  );
  return { cache, criados, revogados };
}

test('cacheia por contentKey e compartilha busca simultânea', async () => {
  let chamadas = 0;
  const { cache, criados } = criar(async () => {
    chamadas += 1;
    return new Blob(['x'], { type: 'image/png' });
  });
  const [a, b] = await Promise.all([cache.obter('k1', '/api/x', 'tok'), cache.obter('k1', '/api/x', 'tok')]);
  assert.equal(a, b);
  assert.equal(await cache.obter('k1', '/api/x', 'tok'), a);
  assert.equal(chamadas, 1);
  assert.equal(criados.length, 1);
});

test('liberar revoga os object URLs e permite nova busca', async () => {
  const { cache, revogados } = criar(async () => new Blob(['x'], { type: 'image/png' }));
  const url = await cache.obter('k1', '/api/x', 'tok');
  cache.liberar();
  await new Promise((r) => setTimeout(r, 0));
  assert.deepEqual(revogados, [url]);
  assert.notEqual(await cache.obter('k1', '/api/x', 'tok'), url);
});

test('liberar durante a busca revoga o URL que acabou de nascer', async () => {
  let soltar;
  const { cache, revogados } = criar(() => new Promise((r) => (soltar = r)));
  const pendente = cache.obter('k1', '/api/x', 'tok');
  cache.liberar();
  soltar(new Blob(['x'], { type: 'image/png' }));
  await pendente;
  assert.equal(revogados.length, 1);
});

test('erro não fica em cache', async () => {
  let n = 0;
  const { cache } = criar(async () => {
    n += 1;
    if (n === 1) throw new Error('falhou');
    return new Blob(['x'], { type: 'image/png' });
  });
  await assert.rejects(cache.obter('k1', '/api/x', 'tok'));
  assert.match(await cache.obter('k1', '/api/x', 'tok'), /^blob:/);
});

test('buscarImagemAutenticada envia Bearer e valida status e tipo', async () => {
  const original = globalThis.fetch;
  const vistos = [];
  try {
    globalThis.fetch = async (url, init) => {
      vistos.push({ url: String(url), auth: new Headers(init.headers).get('Authorization') });
      return vistos.length === 1
        ? new Response(new Blob(['x'], { type: 'image/png' }), { status: 200 })
        : vistos.length === 2
          ? new Response('no', { status: 403 })
          : new Response(new Blob(['<svg/>'], { type: 'image/svg+xml' }), { status: 200 });
    };
    const blob = await buscarImagemAutenticada('/api/live-activity/S/open-response/A/image/K', 'tok-1');
    assert.equal(blob.type, 'image/png');
    assert.equal(vistos[0].auth, 'Bearer tok-1');
    await assert.rejects(buscarImagemAutenticada('/api/live-activity/S/open-response/A/image/K', 't'), /403/);
    await assert.rejects(buscarImagemAutenticada('/api/live-activity/S/open-response/A/image/K', 't'), /Tipo/);
    await assert.rejects(buscarImagemAutenticada('javascript:alert(1)', 't'), /inválida/);
  } finally {
    globalThis.fetch = original;
  }
});
