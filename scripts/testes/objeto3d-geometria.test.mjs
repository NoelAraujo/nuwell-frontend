// MEMÓRIA: não remover este import. Execute via npm test -- scripts/objeto3d-geometria.test.mjs.
// systemd-run limita Node + Vite + Chrome; veja docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  normalizacao,
  pontoDoPonteiro,
  posicaoOrbital,
  projecaoNoQuadro,
  distanciaParaSlider,
  sliderParaDistancia,
} from '../../src/lib/blocos/objeto3d/geometria.ts';
import { avisosCapacidade } from '../../src/lib/blocos/objeto3d/capacidade.ts';
import { criarDadosObjeto3d } from '../../src/lib/blocos/objeto3d/modelo.ts';
test('geometria normalizada, projeção, ponteiro sob zoom e aviso de aparelho fraco', () => {
  assert.deepEqual(normalizacao({ x: 2, y: 4, z: 6 }, { x: 6, y: 6, z: 8 }), {
    centro: { x: 4, y: 5, z: 7 },
    fator: 0.25,
  });
  assert.throws(() => normalizacao({ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 0 }));
  const c = criarDadosObjeto3d().camera;
  c.azimute = 0;
  c.elevacao = 0;
  assert.deepEqual(posicaoOrbital(c), { x: 0, y: 0, z: 2 });
  assert.deepEqual(pontoDoPonteiro(150, 100, { left: 50, top: 50, width: 200, height: 100 }), { x: 0.5, y: 0.5 });
  assert.deepEqual(projecaoNoQuadro({ x: 0, y: 0, z: 0 }), { x: 0.5, y: 0.5, visivel: true });
  assert.equal(projecaoNoQuadro({ x: 2, y: 0, z: 0 }).visivel, false);
  assert.ok(
    avisosCapacidade(
      { bytes: 30 * 1024 ** 2, triangulos: 400000, texturas: 1, extensoes: [], clipes: [] },
      { memoria: 1, nucleos: 2 },
    ).length >= 2,
  );
});

test('slider de distância usa os limites do bloco e escala logarítmica reversível', () => {
  assert.equal(sliderParaDistancia(0, 0.5, 10), 0.5);
  assert.equal(sliderParaDistancia(100, 0.5, 10), 10);
  assert.ok(Math.abs(sliderParaDistancia(50, 0.5, 10) - Math.sqrt(5)) < 1e-10);
  for (const d of [0.5, 1, 2, 5, 10])
    assert.ok(Math.abs(sliderParaDistancia(distanciaParaSlider(d, 0.5, 10), 0.5, 10) - d) < 1e-10);
  assert.equal(sliderParaDistancia(50, 2, 2), 2);
  assert.equal(distanciaParaSlider(2, 2, 2), 0);
  assert.equal(sliderParaDistancia(50, 4, 2), 4);
  assert.ok(Number.isFinite(distanciaParaSlider(NaN, -1, Infinity)));
  assert.ok(Math.abs(sliderParaDistancia(50, 1e-8, 1e8) - 1) < 1e-10);
});
