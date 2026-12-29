// MEMÓRIA: não remover este import. Use npm test -- scripts/comparacao-arquivos.test.mjs;
// systemd-run limita toda a árvore a 4 GiB, sem swap. Ver docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
import '../lib/registrar-runas.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { criarDadosComparacao, validarDadosComparacao } from '../../src/lib/blocos/comparacao/modelo.ts';
import { LIMITE_IMAGEM_PROJETO } from '../../src/lib/deck/projetos.ts';

const {
  prepararImagemComparacao,
  persistirTrocasComparacao,
  avisoSubstituicaoComparacao,
  imagensDaComparacao,
  urlImagemComparacao,
  copiarImagensComparacaoNoDeck,
  LIMITES_IMAGEM_COMPARACAO,
  FalhaArquivosComparacao,
} = await import('../../src/lib/blocos/comparacao/arquivos.ts');
const png = () =>
  new Blob(
    [
      Buffer.from(
        'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a4xkAAAAASUVORK5CYII=',
        'base64',
      ),
    ],
    { type: 'image/png' },
  );
const nota = (id, camada) => ({ id, camada, texto: 'Rótulo', ponto: { x: 0.5, y: 0.5 }, caixa: { x: 0.6, y: 0.3 } });
const base = () => ({
  ...criarDadosComparacao(),
  inicial: { ...criarDadosComparacao().inicial, imagem: 'imagens/anterior.png' },
  anotacoes: [nota('a', 'inicial'), nota('b', 'revelada')],
});
async function ambiente(fn, dimensoes = { width: 100, height: 60 }) {
  const oldBitmap = globalThis.createImageBitmap,
    oldFetch = globalThis.fetch;
  const calls = [],
    mirrors = [];
  let closed = 0;
  globalThis.createImageBitmap = async () => ({
    ...dimensoes,
    close() {
      closed++;
    },
  });
  globalThis.fetch = async (url, init) => {
    calls.push({ url, init });
    return new Response('{}', { status: 200 });
  };
  try {
    await fn({
      calls,
      mirrors,
      espelhar: async (...args) => {
        mirrors.push(args);
      },
      closed: () => closed,
    });
  } finally {
    globalThis.createImageBitmap = oldBitmap;
    globalThis.fetch = oldFetch;
  }
}
test('preparar valida sem rede: cancelar antes de Aplicar não grava nem muda referências', async () =>
  ambiente(async ({ calls, closed }) => {
    const dados = base(),
      before = structuredClone(dados);
    const prepared = await prepararImagemComparacao(png());
    assert.equal(prepared.largura, 100);
    assert.equal(prepared.altura, 60);
    assert.equal(closed(), 1);
    assert.equal(calls.length, 0);
    assert.deepEqual(dados, before);
    assert.ok(Object.isFrozen(prepared));
    assert.equal(LIMITES_IMAGEM_COMPARACAO.bytes, LIMITE_IMAGEM_PROJETO);
  }));
test('recusa vazio e tamanho maior que o teto antes de ler ou decodificar', async () =>
  ambiente(async ({ calls, closed }) => {
    await assert.rejects(prepararImagemComparacao(new Blob()), /vazia/);
    await assert.rejects(prepararImagemComparacao({ size: LIMITE_IMAGEM_PROJETO + 1 }), /20 MiB/);
    assert.equal(closed(), 0);
    assert.equal(calls.length, 0);
  }));
test('recusa SVG e formato desconhecido, usando os bytes como autoridade do MIME', async () =>
  ambiente(async () => {
    for (const file of [
      new Blob(['<svg xmlns="http://www.w3.org/2000/svg"/>'], { type: 'image/svg+xml' }),
      new Blob(['texto']),
    ])
      await assert.rejects(prepararImagemComparacao(file), /raster|tipo informado/);
    const preparada = await prepararImagemComparacao(
      new Blob([await png().arrayBuffer()], { type: 'application/octet-stream' }),
    );
    assert.equal(preparada.tipo, 'image/png');
    assert.equal(preparada.blob.type, 'image/png');
  }));
test('MIME vazio usa o conteúdo real para enviar JPEG com MIME correto', async () =>
  ambiente(async ({ calls, espelhar }) => {
    const image = await prepararImagemComparacao(
      new Blob([Uint8Array.of(255, 216, 255, 192, 0, 11, 8, 0, 1, 0, 1, 1, 1, 17, 0, 255, 217)]),
    );
    assert.equal(image.tipo, 'image/jpeg');
    assert.equal(image.blob.type, 'image/jpeg');
    assert.equal(image.extensao, 'jpg');
    await persistirTrocasComparacao('demo', criarDadosComparacao(), [{ lado: 'inicial', imagem: image }], { espelhar });
    assert.equal(calls[0].init.headers['content-type'], 'image/jpeg');
    assert.ok(calls[0].url.endsWith('.jpg'));
  }));
test('decodificação falha com mensagem útil e não envia arquivo', async () =>
  ambiente(async ({ calls }) => {
    globalThis.createImageBitmap = async () => {
      throw Error('decode');
    };
    await assert.rejects(prepararImagemComparacao(png()), /decodificar/);
    assert.equal(calls.length, 0);
  }));
for (const [width, height] of [
  [8193, 1],
  [8000, 8000],
  [0, 100],
  [NaN, 100],
])
  test(`recusa dimensões ${width}×${height} e fecha bitmap`, async () =>
    ambiente(
      async ({ closed, calls }) => {
        await assert.rejects(prepararImagemComparacao(png()), /8192 pixels/);
        assert.equal(closed(), 1);
        assert.equal(calls.length, 0);
      },
      { width, height },
    ));
test('aceita limites inclusivos de lado e área', async () => {
  for (const dims of [
    { width: 8192, height: 1 },
    { width: 8000, height: 4000 },
  ])
    await ambiente(async () => {
      assert.equal((await prepararImagemComparacao(png())).largura, dims.width);
    }, dims);
});
test('persistência usa API existente, nomes novos e referências relativas válidas, sem mutar original', async () =>
  ambiente(async ({ calls, mirrors, espelhar }) => {
    const dados = base(),
      before = structuredClone(dados),
      image = await prepararImagemComparacao(png());
    const result = await persistirTrocasComparacao(
      'demo',
      dados,
      [
        { lado: 'inicial', imagem: image, anotacoes: 'preservar' },
        { lado: 'revelada', imagem: image, anotacoes: 'preservar' },
      ],
      { espelhar },
    );
    assert.equal(calls.length, 2);
    assert.equal(mirrors.length, 2);
    assert.notEqual(result.arquivos[0], result.arquivos[1]);
    assert.match(calls[0].url, /^\/api\/projetos\/demo\/imagens\/comparacao-inicial-/);
    assert.equal(calls[0].init.method, 'PUT');
    assert.ok(calls[0].init.signal instanceof AbortSignal);
    assert.equal(result.dados.inicial.imagem, `imagens/${result.arquivos[0]}`);
    assert.equal(validarDadosComparacao(result.dados), null);
    assert.deepEqual(dados, before);
    assert.equal(result.avisos.length, 2);
    result.dados.anotacoes[0].texto = 'Outro';
    assert.deepEqual(dados, before);
  }));
test('troca com anotações exige decisão antes de qualquer upload, inclusive na segunda camada', async () =>
  ambiente(async ({ calls, espelhar }) => {
    const image = await prepararImagemComparacao(png());
    assert.equal(avisoSubstituicaoComparacao(base(), 'inicial').quantidade, 1);
    await assert.rejects(
      persistirTrocasComparacao(
        'demo',
        base(),
        [
          { lado: 'inicial', imagem: image, anotacoes: 'preservar' },
          { lado: 'revelada', imagem: image },
        ],
        { espelhar },
      ),
      /preservar ou remover/,
    );
    assert.equal(calls.length, 0);
  }));
test('remover anotações afeta somente a camada substituída e preserva enquadramento', async () =>
  ambiente(async ({ espelhar }) => {
    const dados = base();
    dados.inicial.transformacao.ampliacao = 1.4;
    const result = await persistirTrocasComparacao(
      'demo',
      dados,
      [{ lado: 'inicial', imagem: await prepararImagemComparacao(png()), anotacoes: 'remover' }],
      { espelhar },
    );
    assert.deepEqual(result.dados.anotacoes, [dados.anotacoes[1]]);
    assert.equal(dados.anotacoes.length, 2);
    assert.equal(result.dados.inicial.transformacao.ampliacao, 1.4);
  }));
test('falha no segundo upload mantém todos os dados antigos e relata arquivos novos sem DELETE', async () =>
  ambiente(async ({ calls, espelhar }) => {
    const dados = base(),
      before = structuredClone(dados),
      image = await prepararImagemComparacao(png());
    globalThis.fetch = async (url, init) => {
      calls.push({ url, init });
      return new Response(JSON.stringify({ erro: 'disco cheio' }), { status: calls.length === 2 ? 400 : 200 });
    };
    await assert.rejects(
      persistirTrocasComparacao(
        'demo',
        dados,
        [
          { lado: 'inicial', imagem: image, anotacoes: 'remover' },
          { lado: 'revelada', imagem: image, anotacoes: 'preservar' },
        ],
        { espelhar },
      ),
      (error) =>
        error instanceof FalhaArquivosComparacao &&
        error.arquivosGravados.length === 1 &&
        /referências anteriores/.test(error.message),
    );
    assert.deepEqual(dados, before);
    assert.ok(calls.every((c) => c.init.method === 'PUT'));
  }));
test('cancelamento durante upload impede confirmar resultado e não apaga arquivos', async () =>
  ambiente(async ({ calls, espelhar }) => {
    const dados = base(),
      before = structuredClone(dados),
      image = await prepararImagemComparacao(png()),
      controller = new AbortController();
    globalThis.fetch = async (url, init) => {
      calls.push({ url, init });
      controller.abort();
      return new Response('{}');
    };
    await assert.rejects(
      persistirTrocasComparacao('demo', dados, [{ lado: 'inicial', imagem: image, anotacoes: 'preservar' }], {
        espelhar,
        signal: controller.signal,
      }),
      FalhaArquivosComparacao,
    );
    assert.deepEqual(dados, before);
    assert.equal(calls.length, 1);
  }));
test('cancelamento anterior ao Aplicar não inicia upload', async () =>
  ambiente(async ({ calls, espelhar }) => {
    const controller = new AbortController();
    controller.abort();
    const imagem = await prepararImagemComparacao(png());
    await assert.rejects(
      persistirTrocasComparacao('demo', base(), [{ lado: 'inicial', imagem, anotacoes: 'preservar' }], {
        espelhar,
        signal: controller.signal,
      }),
      FalhaArquivosComparacao,
    );
    assert.equal(calls.length, 0);
  }));
test('preflight recusa projeto inválido, duplicata de camada, imagem não preparada e decisão inválida', async () =>
  ambiente(async ({ calls, espelhar }) => {
    const imagem = await prepararImagemComparacao(png());
    await assert.rejects(persistirTrocasComparacao('../x', base(), [], { espelhar }), /Projeto inválido/);
    for (const trocas of [
      [
        { lado: 'inicial', imagem, anotacoes: 'preservar' },
        { lado: 'inicial', imagem },
      ],
      [{ lado: 'inicial', imagem: { ...imagem } }],
      [{ lado: 'inicial', imagem, anotacoes: 'qualquer' }],
    ])
      await assert.rejects(persistirTrocasComparacao('demo', base(), trocas, { espelhar }));
    assert.equal(calls.length, 0);
  }));
test('resolver e listar encontra as duas imagens sem duplicar nem tratar anotações como arquivos', () => {
  const dados = base();
  dados.revelada.imagem = '/api/projetos/demo/imagens/interior.JPG';
  assert.deepEqual(imagensDaComparacao(dados), ['imagens/anterior.png', '/api/projetos/demo/imagens/interior.JPG']);
  assert.equal(urlImagemComparacao(dados.inicial.imagem, 'copia'), '/api/projetos/copia/imagens/anterior.png');
  assert.equal(urlImagemComparacao(dados.revelada.imagem, 'copia'), dados.revelada.imagem);
  assert.equal(urlImagemComparacao('', 'demo'), '');
  assert.throws(() => urlImagemComparacao('blob:x', 'demo'));
  assert.throws(() => urlImagemComparacao('imagens/a.png', '../x'));
});

test('cabeçalho com dimensões extremas é rejeitado antes da decodificação', async () =>
  ambiente(async ({ closed }) => {
    const bytes = new Uint8Array(await png().arrayBuffer());
    new DataView(bytes.buffer).setUint32(16, 90000);
    let decoded = false;
    globalThis.createImageBitmap = async () => {
      decoded = true;
      throw Error('Não deveria decodificar');
    };
    await assert.rejects(prepararImagemComparacao(new Blob([bytes], { type: 'image/png' })), /8192 pixels/);
    assert.equal(decoded, false);
    assert.equal(closed(), 0);
  }));
test('PUT com resposta perdida registra tentativa incerta sem presumir que o arquivo não existe', async () =>
  ambiente(async ({ espelhar }) => {
    const imagem = await prepararImagemComparacao(png());
    globalThis.fetch = async () => {
      throw new TypeError('Resposta perdida');
    };
    await assert.rejects(
      persistirTrocasComparacao('demo', base(), [{ lado: 'inicial', imagem, anotacoes: 'preservar' }], { espelhar }),
      (error) => error.arquivosGravados.length === 0 && error.arquivosTentados.length === 1,
    );
  }));

test('cancelar durante espelho pendente devolve erro sem confirmar referências', async () =>
  ambiente(async () => {
    const imagem = await prepararImagemComparacao(png()),
      dados = base(),
      before = structuredClone(dados),
      controller = new AbortController();
    const espelhar = () =>
      new Promise(() => {
        setTimeout(() => controller.abort(), 10);
      });
    await assert.rejects(
      persistirTrocasComparacao('demo', dados, [{ lado: 'inicial', imagem, anotacoes: 'preservar' }], {
        espelhar,
        signal: controller.signal,
      }),
      FalhaArquivosComparacao,
    );
    assert.deepEqual(dados, before);
  }));

test('cópia de asset já existente não impõe novos limites de dimensões e não o decodifica', async () =>
  ambiente(async ({ calls, espelhar }) => {
    const bytes = new Uint8Array(await png().arrayBuffer());
    new DataView(bytes.buffer).setUint32(16, 10000);
    globalThis.createImageBitmap = async () => {
      throw Error('Cópia não deve decodificar');
    };
    globalThis.fetch = async (url, init = {}) => {
      calls.push({ url, init });
      return init.method === 'PUT'
        ? new Response('{}')
        : new Response(bytes, { headers: { 'content-type': 'image/png' } });
    };
    const dados = criarDadosComparacao();
    dados.inicial.imagem = 'imagens/antiga.png';
    dados.revelada.imagem = '/api/projetos/origem/imagens/antiga.png';
    const deck = { titulo: 'Cópia', slides: [{ blocks: [{ id: 'comparacao', type: 'comparacao', data: dados }] }] };
    const result = await copiarImagensComparacaoNoDeck(deck, 'origem', 'destino', { espelhar });
    assert.equal(
      calls.filter((c) => c.init.method === 'PUT').length,
      1,
      'mesma referência normalizada é transferida uma vez',
    );
    assert.equal(result.slides[0].blocks[0].data.inicial.imagem, result.slides[0].blocks[0].data.revelada.imagem);
    assert.equal(dados.inicial.imagem, 'imagens/antiga.png');
  }));
test('cópia com erro posterior agrega os arquivos anteriores para diagnóstico', async () =>
  ambiente(async ({ espelhar }) => {
    const data = criarDadosComparacao();
    data.inicial.imagem = 'imagens/a.png';
    data.revelada.imagem = 'imagens/b.png';
    globalThis.fetch = async (url, init = {}) =>
      init.method === 'PUT'
        ? new Response('{}')
        : String(url).endsWith('/b.png')
          ? new Response('{}', { status: 404 })
          : new Response(await png().arrayBuffer(), { headers: { 'content-type': 'image/png' } });
    await assert.rejects(
      copiarImagensComparacaoNoDeck({ slides: [{ blocks: [{ type: 'comparacao', data }] }] }, 'origem', 'destino', {
        espelhar,
      }),
      (error) =>
        error.arquivosGravados.length === 1 &&
        error.arquivosTentados.length === 1 &&
        /origem foi mantida/.test(error.message),
    );
  }));
