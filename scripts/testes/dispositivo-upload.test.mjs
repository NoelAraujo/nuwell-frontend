// MEMÓRIA: manter o portão. npm test -- scripts/dispositivo-upload.test.mjs.
import '../exigir-limite-memoria.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { Readable } from 'node:stream';
import { mkdtemp, readFile, readdir, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { abrirPastaDeProjetos } from '../../vite/projetos.ts';

test('upload local acima de 20 MiB usa fluxo e falha mantém asset anterior sem temporários', async () => {
  const root = await mkdtemp(join(tmpdir(), 'nuwell-device-upload-'));
  try {
    const api = abrirPastaDeProjetos(root);
    const count = 21 * 32,
      chunk = Buffer.alloc(32768, 7);
    const stream = Readable.from(
      (function* () {
        for (let i = 0; i < count; i++) yield chunk;
      })(),
    );
    assert.equal((await api.salvarImagemFluxo('demo', 'tela.png', stream, 'image/png')).status, 200);
    const pasta = join(root, 'projetos/demo/imagens');
    assert.equal((await stat(join(pasta, 'tela.png'))).size, 21 * 1024 * 1024);
    await api.salvarImagem('demo', 'poster.png', Buffer.from('anterior'), 'image/png');
    const bad = Readable.from(
      (async function* () {
        yield Buffer.from('novo');
        throw new Error('interrompido');
      })(),
    );
    assert.equal((await api.salvarImagemFluxo('demo', 'poster.png', bad, 'image/png')).status, 400);
    assert.equal(await readFile(join(pasta, 'poster.png'), 'utf8'), 'anterior');
    assert.ok((await readdir(pasta)).every((n) => !n.endsWith('.tmp')));
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
