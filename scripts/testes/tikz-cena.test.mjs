// MEMÓRIA: não remover este import. Use npm test -- scripts/tikz-cena.test.mjs;
// systemd-run limita toda a árvore a 4 GiB, sem swap. Ver docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { criarCenaFigura } from '../../src/lib/tikz/proprio/cena.ts';
import { resolverIdentidadeFigura } from '../../src/lib/tikz/proprio/identidade.ts';

const identidade = resolverIdentidadeFigura({
  tinta: '#243c30',
  texto: '#243c30',
  secundaria: '#777777',
  acento: '#167084',
  familiaTexto: 'sans-serif',
  tamanhoTextoPx: 16,
});
function figura(dimensao = 2) {
  return {
    versao: 1,
    unidade: 'cm',
    dimensao,
    camera: { posicao: [0, 0, 12], alvo: [0, 0, 0], cima: [0, 1, 0] },
    elementos: [
      {
        id: 'linha',
        tipo: 'traco',
        papel: 'azul',
        trechos: [
          {
            pontos: [
              [-1, 0, 0],
              [1, 0, 0],
            ],
            fechado: false,
          },
        ],
        traco: true,
        peso: 1,
        tracejado: 'tracejado',
        setaInicio: false,
        setaFim: true,
        preenchimento: null,
        opacidade: 0.8,
      },
      { id: 'rotulo', tipo: 'texto', papel: 'tinta', pos: [0, 1, 0], tex: '$x$', escala: 1 },
    ],
  };
}

test('cena 2D frontal projeta rótulo e preserva IDs nos objetos desenhados', () => {
  const result = criarCenaFigura(figura(), identidade, { largura: 400, altura: 240, pixelsPorCm: 37.795 });
  assert.equal(result.camera.isOrthographicCamera, true);
  assert.deepEqual(
    result.rotulos.map((r) => r.id),
    ['rotulo'],
  );
  assert.equal(result.projetar([0, 0, 0]).visivel, true);
  const line = result.cena.children.find((obj) => obj.userData.id === 'linha');
  assert.ok(line);
  assert.equal(line.material.dashed, true);
  assert.equal(line.material.opacity, 0.8);
  result.descartar();
  assert.equal(result.cena.children.length, 0);
});

test('cena 3D respeita camera persistida e atualiza câmera fornecida sem WebGL', () => {
  const modelo = figura(3);
  modelo.camera = { posicao: [3, 4, 8], alvo: [0, 0, 0], cima: [0, 1, 0] };
  const result = criarCenaFigura(modelo, identidade, { largura: 300, altura: 200 });
  assert.equal(result.camera.isPerspectiveCamera, true);
  assert.deepEqual(result.camera.position.toArray(), [3, 4, 8]);
  assert.ok(result.projetar([0, 0, 0]).visivel);
  const custom = new THREE.PerspectiveCamera(40, 2, 0.1, 100);
  custom.position.set(0, 0, 10);
  const withCamera = criarCenaFigura(modelo, identidade, { largura: 100, altura: 100, camera: custom });
  assert.equal(custom.aspect, 1);
  withCamera.descartar();
  result.descartar();
});
