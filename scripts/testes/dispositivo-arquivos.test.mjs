// MEMÓRIA: não remover este import. Execute via npm test -- scripts/dispositivo-arquivos.test.mjs.
// systemd-run limita Node + Vite + Chrome; veja docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
import '../lib/registrar-runas.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { prepararImagemDispositivo } from '../../src/lib/blocos/dispositivo/assets.ts';
import { criarDadosDispositivo } from '../../src/lib/blocos/dispositivo/modelo.ts';

const { imagensDoDispositivo, persistirAssetDispositivo, reescreverReferenciasDispositivo, urlImagemDispositivo } =
  await import('../../src/lib/blocos/dispositivo/arquivos.ts');

const png = () => new Blob([new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0, 0, 0, 0])], { type: 'image/png' });
const comBitmap = async (f, dimensoes = { width: 100000, height: 75000 }) => {
  const anterior = globalThis.createImageBitmap;
  globalThis.createImageBitmap = async () => ({ ...dimensoes, close() {} });
  try {
    return await f();
  } finally {
    globalThis.createImageBitmap = anterior;
  }
};

test('coleta as referências únicas das telas e do poster', () => {
  const dados = criarDadosDispositivo();
  dados.aparelho = 'conjunto';
  dados.telas.principal.imagem = 'imagens/tela.png';
  dados.telas.secundaria = { imagem: 'imagens/tela.png', alt: '', ajuste: 'preencher' };
  dados.poster = { imagem: '/api/projetos/demo/imagens/poster.svg', proporcao: 4 / 3 };
  assert.deepEqual(imagensDoDispositivo(dados), ['imagens/tela.png', '/api/projetos/demo/imagens/poster.svg']);
  assert.deepEqual(imagensDoDispositivo(criarDadosDispositivo()), []);
});

test('reescrita substitui refs em todas as posições, preserva o original e rejeita destino inválido', () => {
  const dados = criarDadosDispositivo();
  dados.aparelho = 'conjunto';
  dados.telas.principal.imagem = 'imagens/a.png';
  dados.telas.secundaria = { imagem: 'imagens/b.svg', alt: '', ajuste: 'preencher' };
  dados.poster = { imagem: 'imagens/p.webp', proporcao: 1.6 };
  const trocado = reescreverReferenciasDispositivo(
    dados,
    new Map([
      ['imagens/a.png', 'imagens/a-copy.png'],
      ['imagens/b.svg', 'imagens/b-copy.svg'],
      ['imagens/p.webp', 'imagens/p-copy.webp'],
    ]),
  );
  assert.equal(trocado.telas.principal.imagem, 'imagens/a-copy.png');
  assert.equal(trocado.telas.secundaria.imagem, 'imagens/b-copy.svg');
  assert.equal(trocado.poster.imagem, 'imagens/p-copy.webp');
  assert.equal(dados.telas.principal.imagem, 'imagens/a.png');
  assert.throws(
    () => reescreverReferenciasDispositivo(dados, new Map([['imagens/a.png', 'file:///tmp/x.png']])),
    /Referência reescrita inválida/,
  );
});

test('resolve somente refs locais do projeto, mantendo URL persistida de outro projeto', () => {
  assert.equal(urlImagemDispositivo('imagens/tela.png', 'aula-1'), '/api/projetos/aula-1/imagens/tela.png');
  assert.equal(
    urlImagemDispositivo('/api/projetos/origem/imagens/tela.svg', 'destino'),
    '/api/projetos/origem/imagens/tela.svg',
  );
  assert.equal(urlImagemDispositivo('', 'aula-1'), '');
  assert.throws(() => urlImagemDispositivo('imagens/../fora.png', 'aula-1'), /Referência de imagem inválida/);
  assert.throws(() => urlImagemDispositivo('imagens/tela.png', '../fora'), /Referência de imagem inválida/);
  assert.throws(() => urlImagemDispositivo('https://example.org/tela.png', 'aula-1'), /Referência de imagem inválida/);
});

test('prepara imagem por assinatura e decode sem teto próprio de dimensão', async () => {
  const asset = await comBitmap(() => prepararImagemDispositivo(png()));
  assert.equal(asset.extensao, 'png');
  assert.equal(asset.tipo, 'image/png');
  assert.equal(asset.largura, 100000);
  assert.equal(asset.altura, 75000);
  await assert.rejects(
    comBitmap(() => prepararImagemDispositivo(new Blob(['not an image']))),
    /Escolha uma imagem/,
  );
  await assert.rejects(
    comBitmap(() => prepararImagemDispositivo(new Blob([]))),
    /vazia/,
  );
});

test('decode de SVG usa Image quando createImageBitmap falha e sempre libera object URL', async () => {
  const bitmapAnterior = globalThis.createImageBitmap;
  const imageAnterior = globalThis.Image;
  const criarAnterior = URL.createObjectURL;
  const revogarAnterior = URL.revokeObjectURL;
  let revogada = '';
  class ImageFake {
    naturalWidth = 1600;
    naturalHeight = 900;
    src = '';
    async decode() {
      return undefined;
    }
  }
  const svg = new Blob(['<svg xmlns="http://www.w3.org/2000/svg" width="16" height="9"></svg>']);
  globalThis.createImageBitmap = async () => {
    throw new Error('unsupported SVG');
  };
  globalThis.Image = ImageFake;
  URL.createObjectURL = () => 'blob:device-test';
  URL.revokeObjectURL = (url) => {
    revogada = url;
  };
  try {
    const asset = await prepararImagemDispositivo(svg);
    assert.equal(asset.extensao, 'svg');
    assert.equal(asset.largura, 1600);
    assert.equal(asset.altura, 900);
    assert.equal(revogada, 'blob:device-test');
  } finally {
    globalThis.createImageBitmap = bitmapAnterior;
    globalThis.Image = imageAnterior;
    URL.createObjectURL = criarAnterior;
    URL.revokeObjectURL = revogarAnterior;
  }
});

test('upload só troca a referência depois de sucesso e guarda proporção original do poster', async () => {
  const dados = criarDadosDispositivo();
  dados.telas.principal.imagem = 'imagens/anterior.png';
  const antes = structuredClone(dados);
  const asset = await comBitmap(() => prepararImagemDispositivo(png()));
  const fetchAnterior = globalThis.fetch;
  const chamadas = [];
  globalThis.fetch = async (url, opcoes) => {
    chamadas.push({ url, opcoes });
    return { ok: true, json: async () => ({}) };
  };
  try {
    const resultado = await persistirAssetDispositivo(
      'demo',
      dados,
      'poster',
      asset,
      { espelhar: async () => {} },
      16 / 9,
    );
    assert.deepEqual(dados, antes);
    assert.equal(resultado.dados.telas.principal.imagem, 'imagens/anterior.png');
    assert.match(resultado.dados.poster.imagem, /^imagens\/dispositivo-poster-/);
    assert.equal(resultado.dados.poster.proporcao, 16 / 9);
    assert.equal(chamadas.length, 1);
    assert.equal(chamadas[0].opcoes.method, 'PUT');
  } finally {
    globalThis.fetch = fetchAnterior;
  }
});

test('falha de upload mantém intacta a referência anterior', async () => {
  const dados = criarDadosDispositivo();
  dados.telas.principal.imagem = 'imagens/anterior.png';
  const antes = structuredClone(dados);
  const asset = await comBitmap(() => prepararImagemDispositivo(png()));
  const fetchAnterior = globalThis.fetch;
  globalThis.fetch = async () => ({ ok: false, status: 413, json: async () => ({ erro: 'rejeitado pelo servidor' }) });
  try {
    await assert.rejects(
      persistirAssetDispositivo('demo', dados, 'telas.principal', asset, { espelhar: async () => {} }),
      /rejeitado pelo servidor/,
    );
    assert.deepEqual(dados, antes);
  } finally {
    globalThis.fetch = fetchAnterior;
  }
});
