// MEMÓRIA: não remover este import. Use npm test -- scripts/tikz-modelo.test.mjs;
// systemd-run limita toda a árvore a 4 GiB, sem swap. Ver docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { validarFiguraModelo, LIMITES_FIGURA } from '../../src/lib/tikz/proprio/modelo.ts';
import { ESQUEMA_FIGURA_MODELO } from '../../src/lib/tikz/proprio/schema.ts';

const camera = { posicao: [0, 0, 10], alvo: [0, 0, 0], cima: [0, 1, 0] };
const figura = () => ({
  versao: 1,
  unidade: 'cm',
  dimensao: 2,
  camera: structuredClone(camera),
  elementos: [
    {
      id: 'l1',
      tipo: 'traco',
      papel: 'azul',
      trechos: [
        {
          pontos: [
            [0, 0, 0],
            [1, 1, 0],
          ],
          fechado: false,
        },
      ],
      traco: true,
      peso: 1,
      tracejado: 'solido',
      setaInicio: false,
      setaFim: true,
      preenchimento: null,
      opacidade: 1,
    },
    { id: 't1', tipo: 'texto', papel: 'tinta', pos: [1, 2, 0], tex: 'x', escala: 1 },
    { id: 'p1', tipo: 'ponto', papel: 'vermelho', pos: [0, 0, 0], tamanho: 1 },
  ],
});

test('validates serializable elements, semantic style overrides and empty edited figures', () => {
  const f = figura();
  assert.equal(validarFiguraModelo(f), null);
  f.elementos[0].cor = '#12aBcD';
  f.elementos[0].preenchimento = { papel: 'azul', cor: null };
  f.elementos.push({ id: 's', tipo: 'esfera', papel: 'laranja', centro: [0, 0, 0], raio: 1, opacidade: 0.8 });
  f.dimensao = 3;
  assert.equal(validarFiguraModelo(f), null);
  f.elementos = [];
  assert.equal(validarFiguraModelo(f), null);
});

test('rejects unsupported versions, duplicate ids, extra keys and non-finite numbers', () => {
  const f = figura();
  f.versao = 2;
  assert.match(validarFiguraModelo(f), /Versão/);
  const duplicate = figura();
  duplicate.elementos[1].id = 'l1';
  assert.match(validarFiguraModelo(duplicate), /Elemento inválido/);
  const extra = figura();
  extra.elementos[0].arbitrary = true;
  assert.match(validarFiguraModelo(extra), /Traço inválido/);
  const nan = figura();
  nan.elementos[0].trechos[0].pontos[0][0] = Infinity;
  assert.match(validarFiguraModelo(nan), /Trecho inválido/);
});

test('checks camera, geometry dimension and configured size limits', () => {
  const cameraBad = figura();
  cameraBad.camera.cima = [0, 0, 2];
  assert.match(validarFiguraModelo(cameraBad), /câmera/);
  const planar = figura();
  planar.elementos[0].trechos[0].pontos[0][2] = 1;
  assert.match(validarFiguraModelo(planar), /plano/);
  const sphere = figura();
  sphere.elementos.push({ id: 's', tipo: 'esfera', papel: 'azul', centro: [0, 0, 0], raio: 1, opacidade: 1 });
  assert.match(validarFiguraModelo(sphere), /3D/);
  const tooMany = figura();
  tooMany.elementos = Array.from({ length: LIMITES_FIGURA.elementos + 1 }, (_, i) => ({
    id: `p${i}`,
    tipo: 'ponto',
    papel: 'tinta',
    pos: [0, 0, 0],
    tamanho: 1,
  }));
  assert.match(validarFiguraModelo(tooMany), /limite/);
});

test('checks ordered source ranges, Unicode text length and sparse arrays', () => {
  const range = figura();
  range.elementos[0].origem = [8, 3];
  assert.match(validarFiguraModelo(range), /Elemento inválido/);
  const unicode = figura();
  unicode.elementos[1].tex = '😀'.repeat(LIMITES_FIGURA.caracteresTexto + 1);
  assert.match(validarFiguraModelo(unicode), /Texto inválido/);
  const sparse = figura();
  // eslint-disable-next-line no-sparse-arrays -- caso intencional: array esparso deve ser rejeitado.
  sparse.camera.alvo = [0, , 0];
  assert.match(validarFiguraModelo(sparse), /Câmera/);
});

test('rejects constructor instances and non-JSON functions', () => {
  const instance = figura();
  instance.elementos[0] = new (class {
    constructor() {
      Object.assign(this, figura().elementos[0]);
    }
  })();
  assert.match(validarFiguraModelo(instance), /Elemento inválido/);
  const fn = figura();
  fn.extra = () => {};
  assert.match(validarFiguraModelo(fn), /Estrutura/);
});

test('does not mutate values and schema advertises strict versioned JSON', () => {
  const f = figura();
  const before = structuredClone(f);
  assert.equal(validarFiguraModelo(f), null);
  assert.deepEqual(f, before);
  assert.equal(ESQUEMA_FIGURA_MODELO.properties.versao.const, 1);
  assert.equal(ESQUEMA_FIGURA_MODELO.additionalProperties, false);
});
