// MEMÓRIA: não remover este import. Use npm test -- scripts/tikz-coordenador.test.mjs;
// systemd-run limita toda a árvore a 4 GiB, sem swap. Ver docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { criarCoordenadorTikz, ErroCompilacaoFigura } from '../../src/lib/tikz/coordenador.ts';
import { CacheLru, chaveCompilacaoTikz, chaveImagemFigura } from '../../src/lib/tikz/cache.ts';
import { prepareTikzSource } from '../../src/lib/tikz/source.ts';

const fonte = String.raw`\draw (0,0) -- (1,1);`;
const figura = () => ({
  versao: 1,
  unidade: 'cm',
  dimensao: 2,
  camera: { posicao: [0, 0, 10], alvo: [0, 0, 0], cima: [0, 1, 0] },
  elementos: [{ id: 'p1', tipo: 'ponto', papel: 'tinta', pos: [0, 0, 0], tamanho: 1 }],
});
const resultado = () => ({ figura: figura(), avisos: [], ms: 1 });
const sucesso = async () => resultado();
const svg = async () => '<svg/>';

test('auto usa próprio; tex pula próprio; próprio forçado não cai para TeX', async () => {
  let proprios = 0,
    tex = 0;
  const c = criarCoordenadorTikz({
    compilarProprio: async () => {
      proprios++;
      return resultado();
    },
    compilarTex: async () => {
      tex++;
      return '<svg/>';
    },
  });
  assert.equal((await c.compilar(fonte)).motor, 'proprio');
  assert.equal((await c.compilar(fonte, { motor: 'tex' })).motor, 'tex');
  await assert.rejects(c.compilar(String.raw`\pic {foo};`, { motor: 'proprio' }), ErroCompilacaoFigura);
  assert.equal(proprios, 1);
  assert.equal(tex, 1);
});

test('auto explica fallback por recurso, avisos, vazio e erro; ambos falhando mantém erro explícito', async () => {
  const valores = [
    {
      executar: async () => ({ ...resultado(), avisos: [{ codigo: 'teste', mensagem: 'Trecho desconhecido.' }] }),
      motivo: 'avisos',
    },
    { executar: async () => ({ ...resultado(), figura: { ...figura(), elementos: [] } }), motivo: 'figura-vazia' },
    {
      executar: async () => {
        throw new Error('Falhou próprio');
      },
      motivo: 'erro-proprio',
    },
  ];
  for (const { executar, motivo } of valores) {
    const c = criarCoordenadorTikz({ compilarProprio: executar, compilarTex: svg });
    const saida = await c.compilar(fonte);
    assert.equal(saida.motor, 'tex');
    assert.equal(saida.motivo.codigo, motivo);
    await assert.rejects(c.compilar(fonte, { motor: 'proprio' }), ErroCompilacaoFigura);
  }
  const c = criarCoordenadorTikz({
    compilarProprio: sucesso,
    compilarTex: async () => {
      throw new Error('Falhou TeX');
    },
  });
  await assert.rejects(
    c.compilar(String.raw`\pic {foo};`),
    (e) =>
      e.motor === 'tex' &&
      e.motivo.codigo === 'falha-tex' &&
      e.message === 'Falhou TeX' &&
      e.tentativaAnterior.codigo === 'pic',
  );
});

test('metadados chegam intactos ao TeX e opções de layout não invalidam o modelo', async () => {
  let recebido;
  let chamadas = 0;
  const c = criarCoordenadorTikz({
    compilarProprio: async () => {
      chamadas++;
      return resultado();
    },
    compilarTex: async (p) => {
      recebido = p;
      return '<svg/>';
    },
  });
  await c.compilar(fonte, {
    motor: 'tex',
    libraries: ['arrows.meta'],
    packages: ['amsmath'],
    opcoesLatex: 'width=.5\\linewidth',
  });
  assert.deepEqual(recebido.libraries, ['arrows.meta']);
  assert.deepEqual(recebido.packages, ['amsmath']);
  assert.equal(recebido.opcoesLatex, 'width=.5\\linewidth');
  await c.compilar(fonte, { opcoesLatex: 'scale=1' });
  await c.compilar(fonte, { opcoesLatex: 'scale=2' });
  assert.equal(chamadas, 1);
});

test('deduplica compilações e devolve modelos independentes', async () => {
  let chamadas = 0;
  const c = criarCoordenadorTikz({
    compilarProprio: async () => {
      chamadas++;
      await new Promise((r) => setTimeout(r, 5));
      return resultado();
    },
    compilarTex: svg,
  });
  const [a, b] = await Promise.all([c.compilar(fonte), c.compilar(fonte)]);
  a.figura.elementos[0].pos[0] = 99;
  assert.equal(b.figura.elementos[0].pos[0], 0);
  assert.equal((await c.compilar(fonte)).figura.elementos[0].pos[0], 0);
  assert.equal(chamadas, 1);
});

test('abortar um consumidor não cancela o outro; abortar todos encerra o trabalho', async () => {
  const controles = [];
  const c = criarCoordenadorTikz({
    compilarProprio: async (_p, { signal }) => {
      controles.push(signal);
      await new Promise((resolve, reject) => {
        const timer = setTimeout(resolve, 10);
        signal.addEventListener(
          'abort',
          () => {
            clearTimeout(timer);
            reject(new DOMException('abort', 'AbortError'));
          },
          { once: true },
        );
      });
      return resultado();
    },
    compilarTex: svg,
  });
  const a = new AbortController();
  const primeira = c.compilar(fonte, { signal: a.signal });
  const segunda = c.compilar(fonte);
  await Promise.resolve();
  a.abort();
  await assert.rejects(primeira, { name: 'AbortError' });
  assert.equal((await segunda).motor, 'proprio');
  assert.equal(controles[0].aborted, false);
  c.limparCache();
  const b = new AbortController();
  const cancelada = c.compilar(fonte, { signal: b.signal });
  await Promise.resolve();
  b.abort();
  await assert.rejects(cancelada, { name: 'AbortError' });
  assert.equal(controles[1].aborted, true);
  assert.equal((await c.compilar(fonte)).motor, 'proprio');
});

test('LRU libera imagens removidas; chave de imagem considera câmera, aparência e resolução', () => {
  const liberados = [];
  const cache = new CacheLru(2, (v) => liberados.push(v));
  cache.guardar('a', 1);
  cache.guardar('b', 2);
  assert.equal(cache.obter('a'), 1);
  cache.guardar('c', 3);
  assert.equal(cache.obter('b'), undefined);
  assert.deepEqual(liberados, [2]);
  cache.limpar();
  assert.equal(cache.tamanho, 0);
  assert.deepEqual(liberados, [2, 1, 3]);
  const f = figura();
  const vista = {
    figura: f,
    camera: f.camera,
    aparencia: { texto: '#000', tamanho: 16 },
    largura: 200,
    altura: 100,
    resolucao: 2,
    versaoDesenho: '1',
  };
  const chave = chaveImagemFigura(vista);
  for (const alteracao of [
    { largura: 300 },
    { altura: 200 },
    { resolucao: 1 },
    { camera: { ...f.camera, posicao: [1, 2, 3] } },
    { aparencia: { texto: '#fff', tamanho: 16 } },
  ]) {
    assert.notEqual(chaveImagemFigura({ ...vista, ...alteracao }), chave);
  }
  assert.equal(chaveImagemFigura({ ...vista, aparencia: { tamanho: 16, texto: '#000' } }), chave);
  assert.notEqual(
    chaveCompilacaoTikz(prepareTikzSource(fonte), '1'),
    chaveCompilacaoTikz(prepareTikzSource(fonte, { libraries: ['positioning'] }), '1'),
  );
});
