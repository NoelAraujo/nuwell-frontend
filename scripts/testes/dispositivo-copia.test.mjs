// MEMÓRIA: manter o portão. npm test -- scripts/dispositivo-copia.test.mjs.
import '../exigir-limite-memoria.mjs';
import '../lib/registrar-runas.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { criarDadosDispositivo } from '../../src/lib/blocos/dispositivo/modelo.ts';

const { copiarImagensDispositivoNoDeck } = await import('../../src/lib/blocos/dispositivo/copia.ts');
test('cópia transfere duas telas e poster uma vez por asset, sem mutar a origem', async () => {
  const dados = criarDadosDispositivo();
  dados.aparelho = 'conjunto';
  dados.telas.principal.imagem = 'imagens/a.png';
  dados.telas.secundaria = { imagem: '/api/projetos/origem/imagens/a.png', alt: 'Celular', ajuste: 'inteira' };
  dados.poster = { imagem: 'imagens/poster.png', proporcao: 1.5 };
  const deck = { slides: [{ blocks: [{ id: 'd', type: 'dispositivo', data: dados }] }] },
    before = structuredClone(deck),
    prev = globalThis.fetch;
  const reads = [],
    writes = [];
  globalThis.fetch = async (url, opts) => {
    if (opts?.method === 'PUT') {
      writes.push(url);
      return new Response('{}');
    }
    reads.push(url);
    return new Response(new Blob(['imagem'], { type: 'image/png' }));
  };
  try {
    const out = await copiarImagensDispositivoNoDeck(deck, 'origem', 'destino', { espelhar: async () => {} });
    assert.equal(reads.length, 2);
    assert.equal(writes.length, 2);
    assert.deepEqual(deck, before);
    const d = out.slides[0].blocks[0].data;
    assert.equal(d.telas.principal.imagem, d.telas.secundaria.imagem);
    assert.equal(d.poster.proporcao, 1.5);
    assert.ok(d.poster.imagem.startsWith('imagens/dispositivo-copia-'));
  } finally {
    globalThis.fetch = prev;
  }
});
test('renomear e empacotar diretório preservam telas e poster com referências atualizadas', async () => {
  const { mkdtemp, readFile, rm, cp } = await import('node:fs/promises');
  const { tmpdir } = await import('node:os');
  const { join } = await import('node:path');
  const { abrirPastaDeProjetos } = await import('../../vite/projetos.ts');
  const root = await mkdtemp(join(tmpdir(), 'device-rename-'));
  try {
    const api = abrirPastaDeProjetos(root);
    const texto =
      [
        { f: 'nuwell/deck/1', v: 3, t: 'Dispositivo' },
        {
          i: 's0000001',
          T: 'slide',
          d: { categoria: 'Dispositivo' },
          g: { base: 'coluna', colunas: [1], linhas: [1], areas: [['d']] },
        },
        {
          i: 'd',
          T: 'dispositivo',
          d: {
            telas: { principal: { imagem: '/api/projetos/origem/imagens/tela.png' } },
            poster: { imagem: '/api/projetos/origem/imagens/poster.png', proporcao: 1.5 },
          },
        },
      ]
        .map((x) => JSON.stringify(x))
        .join('\n') + '\n';
    assert.equal((await api.salvar('origem', texto, null)).status, 200);
    await api.salvarImagem('origem', 'tela.png', Buffer.from('tela'), 'image/png');
    await api.salvarImagem('origem', 'poster.png', Buffer.from('poster'), 'image/png');
    const r = await api.renomear('origem', 'destino');
    assert.equal(r.status, 200);
    assert.ok(r.texto.includes('/api/projetos/destino/imagens/tela.png'));
    assert.ok(r.texto.includes('/api/projetos/destino/imagens/poster.png'));
    await cp(join(root, 'projetos/destino'), join(root, 'pacote'), { recursive: true });
    assert.equal(await readFile(join(root, 'pacote/imagens/tela.png'), 'utf8'), 'tela');
    assert.equal(await readFile(join(root, 'pacote/imagens/poster.png'), 'utf8'), 'poster');
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
