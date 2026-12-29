// MEMÓRIA: não remover este import. Execute via npm test -- scripts/objeto3d-arquivos.test.mjs.
// systemd-run limita Node + Vite + Chrome; veja docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { Readable } from 'node:stream';
import { mkdtemp, readFile, readdir, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { abrirPastaDeProjetos } from '../../vite/projetos.ts';
import { validarGlb } from '../../src/lib/blocos/objeto3d/validarGlb.ts';
import { glbFixture } from '../fixtures/objeto3d.mjs';
test('GLB: cabeçalhos, JSON, URI, extensões, bounds e ciclos; tamanho é estatística', async () => {
  const valido = glbFixture();
  const stats = await validarGlb(new Blob([valido]));
  assert.equal(stats.triangulos, 1);
  assert.equal(stats.bytes, valido.length);
  const assinatura = Buffer.from(valido);
  assinatura.writeUInt32LE(0, 0);
  const v1 = Buffer.from(valido);
  v1.writeUInt32LE(1, 4);
  const truncado = Buffer.from(valido);
  truncado[20] = 0;
  for (const bytes of [
    assinatura,
    v1,
    truncado,
    valido.subarray(0, 30),
    glbFixture({ buffers: [{ byteLength: 36, uri: 'https://example.org/a.bin' }] }),
    glbFixture({ extensionsRequired: ['CUSTOM_script'] }),
    glbFixture({ nodes: [{ children: [0] }] }),
    glbFixture({ bufferViews: [{ buffer: 0, byteOffset: 35, byteLength: 100 }] }),
  ])
    await assert.rejects(validarGlb(new Blob([bytes])), /GLB inválido/);
  const grande = glbFixture({}, 21 * 1024 * 1024);
  assert.ok((await validarGlb(new Blob([grande]))).bytes > 20 * 1024 * 1024);
});
test('GLB: fluxo acima de 20 MiB, cancelamento atômico e renomeação preservam modelos', async () => {
  const root = await mkdtemp(join(tmpdir(), 'nuwell-glb-upload-'));
  try {
    const api = abrirPastaDeProjetos(root),
      bytes = glbFixture({}, 21 * 1024 * 1024);
    assert.equal(
      (await api.salvarImagemFluxo('demo', 'modelo.glb', Readable.from([bytes]), 'model/gltf-binary', 'modelos'))
        .status,
      200,
    );
    const pasta = join(root, 'projetos/demo/modelos');
    assert.equal((await stat(join(pasta, 'modelo.glb'))).size, bytes.length);
    const bad = Readable.from(
      (async function* () {
        yield Buffer.from('novo');
        throw Error('cancelado');
      })(),
    );
    assert.equal((await api.salvarImagemFluxo('demo', 'modelo.glb', bad, 'model/gltf-binary', 'modelos')).status, 400);
    assert.ok((await readFile(join(pasta, 'modelo.glb'))).equals(bytes));
    assert.ok((await readdir(pasta)).every((n) => !n.endsWith('.tmp')));
    assert.equal(
      (await api.salvarImagemFluxo('demo', '../a.glb', Readable.from([]), 'model/gltf-binary', 'modelos')).status,
      400,
    );
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
