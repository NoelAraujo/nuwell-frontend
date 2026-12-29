// MEMÓRIA: não remover este import. Execute via npm test -- scripts/vazado-arquivos.test.mjs.
// systemd-run limita Node + Vite + Chrome; veja docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
import '../lib/registrar-runas.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { criarDadosVazado } from '../../src/lib/blocos/vazado/modelo.ts';
import { prepararImagemVazado, decodificarImagemVazado } from '../../src/lib/blocos/vazado/assets.ts';
import { validarMetadadosImagemProjeto } from '../../src/lib/deck/projetos.ts';

const { imagensDoVazado, reescreverReferenciasVazado, urlImagemVazado, persistirImagemVazado } =
  await import('../../src/lib/blocos/vazado/arquivos.ts');
const { copiarImagensVazadoNoDeck } = await import('../../src/lib/blocos/vazado/copia.ts');
const png = () => new Blob([new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10])], { type: 'text/plain' });
async function comBitmap(f, dimensoes = { width: 800, height: 600 }) {
  const anterior = globalThis.createImageBitmap;
  let fechados = 0;
  globalThis.createImageBitmap = async () => ({
    ...dimensoes,
    close() {
      fechados++;
    },
  });
  try {
    return await f(() => fechados);
  } finally {
    globalThis.createImageBitmap = anterior;
  }
}
async function comFetch(f, resposta) {
  const anterior = globalThis.fetch;
  const chamadas = [];
  globalThis.fetch = async (url, opcoes) => {
    chamadas.push({ url, opcoes });
    return resposta(url, opcoes);
  };
  try {
    await f(chamadas);
  } finally {
    globalThis.fetch = anterior;
  }
}
const dadosComImagem = () => {
  const d = criarDadosVazado();
  d.fundo.imagem = 'imagens/anterior.png';
  return d;
};

test('refs locais, fundo inativo e reescrita sem mutar; referências perigosas recusadas', () => {
  const dados = dadosComImagem();
  assert.deepEqual(imagensDoVazado(dados), ['imagens/anterior.png']);
  const novo = reescreverReferenciasVazado(dados, new Map([['imagens/anterior.png', 'imagens/nova.svg']]));
  assert.equal(novo.fundo.imagem, 'imagens/nova.svg');
  assert.equal(dados.fundo.imagem, 'imagens/anterior.png');
  assert.equal(urlImagemVazado('imagens/nova.svg', 'demo'), '/api/projetos/demo/imagens/nova.svg');
  assert.equal(
    urlImagemVazado('/api/projetos/origem/imagens/nova.svg', 'demo'),
    '/api/projetos/origem/imagens/nova.svg',
  );
  assert.equal(urlImagemVazado('', 'demo'), '');
  for (const ref of [
    'https://example.com/a.png',
    '//example.com/a.png',
    'blob:123',
    'imagens/../a.png',
    '/tmp/a.png',
    'imagens/a.exe',
  ]) {
    assert.throws(() => urlImagemVazado(ref, 'demo'), /inválida/);
    assert.throws(() => reescreverReferenciasVazado(dados, new Map([['imagens/anterior.png', ref]])), /inválida/);
  }
});
test('valida metadados e assinatura real, preserva bytes e libera bitmap', async () => {
  for (const args of [[0], [-1], [Infinity], [1, 0, 1], [1, 1, NaN], [1, 1]])
    assert.ok(validarMetadadosImagemProjeto(...args));
  assert.equal(validarMetadadosImagemProjeto(30 * 1024 * 1024, 100000, 70000), null);
  await comBitmap(async (fechados) => {
    const original = png();
    const asset = await prepararImagemVazado(original);
    assert.equal(asset.tipo, 'image/png');
    assert.equal(asset.largura, 800);
    assert.equal(fechados(), 1);
    assert.ok(Buffer.from(await asset.blob.arrayBuffer()).equals(Buffer.from(await original.arrayBuffer())));
    await assert.rejects(prepararImagemVazado(new Blob()), /vazia/);
    await assert.rejects(prepararImagemVazado(new Blob(['não é imagem'])), /válida/);
  });
  await comBitmap(() => assert.rejects(prepararImagemVazado(png()), /dimensões/), { width: 0, height: 1 });
});
test('fallback SVG e falha de decode revogam URLs temporárias', async () => {
  const antes = {
    bitmap: globalThis.createImageBitmap,
    Image: globalThis.Image,
    create: URL.createObjectURL,
    revoke: URL.revokeObjectURL,
  };
  let criadas = 0,
    revogadas = 0,
    falhar = false;
  globalThis.createImageBitmap = async () => {
    throw new Error('SVG');
  };
  globalThis.Image = class {
    naturalWidth = 300;
    naturalHeight = 200;
    src = '';
    async decode() {
      if (falhar) throw new Error('decode');
    }
  };
  URL.createObjectURL = () => {
    criadas++;
    return 'blob:test';
  };
  URL.revokeObjectURL = () => {
    revogadas++;
  };
  try {
    const svg = new Blob(['<svg xmlns="http://www.w3.org/2000/svg" width="300" height="200"/>']);
    assert.equal((await prepararImagemVazado(svg)).largura, 300);
    falhar = true;
    await assert.rejects(prepararImagemVazado(svg), /decodificar/);
    assert.equal(criadas, 2);
    assert.equal(revogadas, 2);
  } finally {
    globalThis.createImageBitmap = antes.bitmap;
    globalThis.Image = antes.Image;
    URL.createObjectURL = antes.create;
    URL.revokeObjectURL = antes.revoke;
  }
});
test('aborto durante decode fecha bitmap e antes de upload não faz requisição', async () => {
  await comBitmap(async (fechados) => {
    const abortar = new AbortController();
    await assert.rejects(
      decodificarImagemVazado(
        png(),
        () => {
          abortar.abort();
          throw abortar.signal.reason;
        },
        abortar.signal,
      ),
      /abort/i,
    );
    assert.equal(fechados(), 1);
    const asset = await prepararImagemVazado(png());
    await comFetch(
      async (chamadas) => {
        await assert.rejects(
          persistirImagemVazado('demo', dadosComImagem(), asset, { signal: abortar.signal, espelhar: async () => {} }),
          /abort/i,
        );
        assert.equal(chamadas.length, 0);
      },
      () => new Response('{}'),
    );
  });
});
test('upload usa API existente, snapshot do rascunho e só publica após espelho', async () => {
  await comBitmap(async () => {
    const dados = dadosComImagem(),
      asset = await prepararImagemVazado(png());
    let mirrors = 0;
    await comFetch(
      async (chamadas) => {
        const resultado = await persistirImagemVazado('demo', dados, asset, {
          espelhar: async () => {
            mirrors++;
            dados.texto = 'Edição posterior';
          },
        });
        assert.equal(mirrors, 1);
        assert.equal(resultado.dados.texto, 'Texto vazado');
        assert.equal(dados.fundo.imagem, 'imagens/anterior.png');
        assert.match(resultado.dados.fundo.imagem, /^imagens\/vazado-.*\.png$/);
        assert.equal(resultado.dados.fundo.tipo, 'imagem');
        assert.equal(chamadas.length, 1);
        assert.equal(chamadas[0].opcoes.method, 'PUT');
      },
      () => new Response('{}'),
    );
    await assert.rejects(persistirImagemVazado('demo', dados, { ...asset }, { espelhar: async () => {} }), /Prepare/);
  });
});
test('falha da API ou espelho e nova tentativa preservam anterior, sem DELETE', async () => {
  await comBitmap(async () => {
    const dados = dadosComImagem(),
      antes = structuredClone(dados),
      asset = await prepararImagemVazado(png());
    let falhar = true;
    await comFetch(
      async (chamadas) => {
        await assert.rejects(persistirImagemVazado('demo', dados, asset, { espelhar: async () => {} }), /rejeitado/);
        assert.deepEqual(dados, antes);
        falhar = false;
        await assert.rejects(
          persistirImagemVazado('demo', dados, asset, {
            espelhar: async () => {
              throw new Error('espelho falhou');
            },
          }),
          /espelho falhou/,
        );
        assert.deepEqual(dados, antes);
        const result = await persistirImagemVazado('demo', dados, asset, { espelhar: async () => {} });
        assert.notEqual(result.dados.fundo.imagem, antes.fundo.imagem);
        assert.deepEqual(dados, antes);
        assert.ok(chamadas.every((c) => c.opcoes.method === 'PUT'));
      },
      () => (falhar ? new Response('{"erro":"rejeitado"}', { status: 500 }) : new Response('{}')),
    );
  });
});
test('cópia deduplica URL canônica, preserva bytes, originais e fundos inativos', async () => {
  const a = dadosComImagem(),
    b = dadosComImagem();
  b.fundo.imagem = '/api/projetos/origem/imagens/anterior.png';
  const deck = {
      slides: [
        {
          blocks: [
            { id: 'a', type: 'vazado', data: a },
            { id: 'b', type: 'vazado', data: b },
          ],
        },
      ],
    },
    antes = structuredClone(deck),
    bytes = Buffer.from('bytes imagem');
  await comFetch(
    async (chamadas) => {
      const copia = await copiarImagensVazadoNoDeck(deck, 'origem', 'destino', {
        espelhar: async (_p, _a, blob) => assert.ok(Buffer.from(await blob.arrayBuffer()).equals(bytes)),
      });
      assert.equal(chamadas.length, 2);
      assert.deepEqual(deck, antes);
      assert.equal(copia.slides[0].blocks[0].data.fundo.imagem, copia.slides[0].blocks[1].data.fundo.imagem);
      assert.match(copia.slides[0].blocks[0].data.fundo.imagem, /^imagens\/vazado-copia-/);
    },
    (_url, opcoes) => (opcoes?.method === 'PUT' ? new Response('{}') : new Response(bytes)),
  );
});
test('falha na cópia não altera deck de origem', async () => {
  const deck = { slides: [{ blocks: [{ id: 'a', type: 'vazado', data: dadosComImagem() }] }] },
    antes = structuredClone(deck);
  await comFetch(
    async () => {
      await assert.rejects(
        copiarImagensVazadoNoDeck(deck, 'origem', 'destino', { espelhar: async () => {} }),
        /ler uma imagem/,
      );
      assert.deepEqual(deck, antes);
    },
    () => new Response('', { status: 404 }),
  );
});
