// MEMÓRIA: não remover este import. Use npm test -- scripts/figuras-tikz-exemplos.test.mjs;
// systemd-run limita toda a árvore a 4 GiB, sem swap. Ver docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { EXEMPLOS } from '../../test-fixtures/tikz/exemplos.js';
import { compilarTikz, limitesDaFigura, pontosDaFigura } from '../../test-fixtures/tikz/compilador.js';

// Baseline da compilação dos exemplos do mockup. Contagens protegem a estrutura
// da cena; limites aproximados protegem escala, enquadramento e profundidade.
const BASELINE = {
  area: { elementos: 13, dimensao: 2, min: [-0.5, -0.5, 0], max: [6.09, 3.71, 0] },
  plano: { elementos: 12, dimensao: 2, min: [0, -0.32, 0], max: [6, 3.7, 0] },
  malha: { elementos: 19, dimensao: 2, min: [-1.7, -2.4, 0], max: [8.8, 0.5, 0] },
  esfera: { elementos: 22, dimensao: 3, min: [-2, -2, -2], max: [3, 3, 3] },
  onda: { elementos: 46, dimensao: 3, min: [0, -2.15, -1.4], max: [9.9, 2.45, 2.5] },
  rede: { elementos: 83, dimensao: 2, min: [-0.64, -2.9, 0], max: [8.44, 2.9, 0] },
  automato: { elementos: 25, dimensao: 2, min: [-1.6, -4.44, 0], max: [6.79, 2.39, 0] },
  trig: { elementos: 43, dimensao: 2, min: [-3.08, -3.08, 0], max: [3.81, 3.61, 0] },
  fourier: { elementos: 16, dimensao: 2, min: [-0.38, -2.25, 0], max: [9.12, 2.86, 0] },
  circuito: { elementos: 25, dimensao: 2, min: [-1.32, -0.54, 0], max: [8, 3.77, 0] },
  sela: { elementos: 31, dimensao: 3, min: [-2, -2, -1.75], max: [3.49, 3, 2.4] },
  cristal: { elementos: 32, dimensao: 3, min: [-0.42, -1.1, -0.42], max: [3.6, 3.6, 3.42] },
  solenoide: { elementos: 22, dimensao: 3, min: [-4.6, -3.8, -3.8], max: [5.29, 3.8, 3.8] },
  gauss: { elementos: 31, dimensao: 3, min: [-3.3, -2.86, -3.3], max: [3.3, 2.86, 3.8] },
  toro: { elementos: 38, dimensao: 3, min: [-3.3, -3.3, -2.1], max: [3.3, 3.3, 2] },
};

const TOLERANCIA_LIMITES = 0.03;

test('os 15 exemplos TikZ preservam estrutura, dimensão e limites do baseline', () => {
  assert.equal(EXEMPLOS.length, 15);
  assert.deepEqual(EXEMPLOS.map(({ id }) => id).sort(), Object.keys(BASELINE).sort());

  for (const exemplo of EXEMPLOS) {
    const esperado = BASELINE[exemplo.id];
    const { figura, avisos } = compilarTikz(exemplo.tikz);
    const limites = limitesDaFigura(figura);
    const contexto = `exemplo ${exemplo.id}`;

    assert.equal(figura.elementos.length, esperado.elementos, `${contexto}: contagem de elementos`);
    assert.equal(figura.dimensao, esperado.dimensao, `${contexto}: dimensão`);
    assert.deepEqual(avisos, [], `${contexto}: diagnósticos`);
    assert.ok(figura.elementos.length > 0, `${contexto}: cena não vazia`);

    for (const eixo of [0, 1, 2]) {
      assert.ok(Number.isFinite(limites.min[eixo]), `${contexto}: limite mínimo finito no eixo ${eixo}`);
      assert.ok(Number.isFinite(limites.max[eixo]), `${contexto}: limite máximo finito no eixo ${eixo}`);
      assert.ok(
        Math.abs(limites.min[eixo] - esperado.min[eixo]) <= TOLERANCIA_LIMITES,
        `${contexto}: min[${eixo}] esperado ${esperado.min[eixo]}, obtido ${limites.min[eixo]}`,
      );
      assert.ok(
        Math.abs(limites.max[eixo] - esperado.max[eixo]) <= TOLERANCIA_LIMITES,
        `${contexto}: max[${eixo}] esperado ${esperado.max[eixo]}, obtido ${limites.max[eixo]}`,
      );
    }

    const pontos = pontosDaFigura(figura);
    assert.ok(pontos.length > 0, `${contexto}: geometria presente`);
    assert.ok(
      pontos.every((p) => p.length === 3 && p.every(Number.isFinite)),
      `${contexto}: todas as coordenadas são 3D finitas`,
    );
    assert.ok(
      figura.elementos.every((el) => ['traco', 'texto', 'ponto', 'esfera'].includes(el.tipo)),
      `${contexto}: tipos de elemento reconhecidos`,
    );
  }
});
