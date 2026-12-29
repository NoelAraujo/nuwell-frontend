// MEMÓRIA: não remover este import. Execute via npm test -- scripts/objeto3d-catalogos.test.mjs.
// systemd-run limita Node + Vite + Chrome; veja docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { normalizarGrab3d, filtrarModelosCatalogo, urlGrab3d } from '../../src/lib/blocos/objeto3d/catalogos.ts';
import { criarCatalogos3d } from '../../vite/catalogos3d.ts';
const bruto = {
  slug: 'human-heart',
  name: { en: 'Human Heart' },
  category: 'anatomy',
  categoryName: 'Anatomy',
  license: 'CC0-1.0',
  page: 'https://grab3d.com/models/human-heart/',
  media: { thumbnailSmall: 'https://grab3d.com/m/heart.webp' },
  files: [{ format: 'glb', variant: 'light', bytes: 123, url: 'https://grab3d.com/dl/human-heart/heart.glb' }],
};
test('catálogo normaliza GLB, busca em português e recusa destinos externos', () => {
  const modelos = normalizarGrab3d({
    models: [
      bruto,
      { ...bruto, license: 'inexistente' },
      { ...bruto, files: [{ format: 'glb', variant: 'full', url: 'http://127.0.0.1/a.glb' }] },
    ],
  });
  assert.equal(modelos.length, 1);
  assert.equal(filtrarModelosCatalogo(modelos, 'coração').length, 1);
  assert.equal(filtrarModelosCatalogo(modelos, 'coração', 'animals').length, 0);
  for (const url of [
    'http://grab3d.com/a.glb',
    'https://grab3d.com.evil.test/a.glb',
    'https://evil.test/a.glb',
    'https://grab3d.com@127.0.0.1/a.glb',
    'https://grab3d.com:9000/dl/a/a.glb',
    'file:///tmp/a.glb',
  ])
    assert.equal(urlGrab3d(url, true), '');
});
test('proxy usa índice em cache, transmite somente arquivo cadastrado e bloqueia redirects externos', async () => {
  let chamadas = 0,
    externas = 0;
  const api = criarCatalogos3d(async (url) => {
    chamadas++;
    if (String(url).endsWith('models.json')) return Response.json({ models: [bruto] });
    if (String(url).startsWith('https://grab3d.com/m/'))
      return new Response('webp', { headers: { 'content-type': 'image/webp' } });
    if (String(url).startsWith('https://grab3d.com/'))
      return new Response('glb', { headers: { 'content-length': '3' } });
    externas++;
    throw Error('externa');
  });
  const servidor = createServer((req, res) => void api.atender(req, res));
  await new Promise((r) => servidor.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${servidor.address().port}`;
  try {
    assert.equal((await fetch(base + '/api/modelos3d/catalogo')).status, 200);
    assert.equal((await fetch(base + '/api/modelos3d/catalogo')).status, 200);
    assert.equal(chamadas, 1);
    assert.equal(await (await fetch(base + '/api/modelos3d/arquivo?id=human-heart&variante=light')).text(), 'glb');
    assert.equal((await fetch(base + '/api/modelos3d/arquivo?id=inexistente&variante=light')).status, 404);
    // O catálogo sai comprimido quando o cliente aceita gzip (o índice real tem ~2 MB).
    const comprimido = await fetch(base + '/api/modelos3d/catalogo', { headers: { 'accept-encoding': 'gzip' } });
    assert.equal(comprimido.status, 200);
    assert.equal((await comprimido.json()).modelos[0].id, 'human-heart');
    // A miniatura passa pelo servidor (o site é isolado e recusa imagem de outra origem sem CORP).
    const miniatura = await fetch(base + '/api/modelos3d/miniatura?id=human-heart');
    assert.equal(miniatura.status, 200);
    assert.equal(miniatura.headers.get('content-type'), 'image/webp');
    assert.equal(await miniatura.text(), 'webp');
    assert.equal((await fetch(base + '/api/modelos3d/miniatura?id=inexistente')).status, 404);
    assert.equal((await fetch(base + '/api/modelos3d/miniatura?id=../x')).status, 404);
    assert.equal(externas, 0);
  } finally {
    await new Promise((r) => servidor.close(r));
  }
  const bloqueado = criarCatalogos3d(
    async () => new Response(null, { status: 302, headers: { location: 'http://127.0.0.1/segredo' } }),
  );
  await assert.rejects(bloqueado.listar(), /não permitido/);
});
