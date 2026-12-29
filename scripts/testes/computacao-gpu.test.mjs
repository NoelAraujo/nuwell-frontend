// MEMÓRIA: não remover este import. Execute via npm test -- scripts/computacao-gpu.test.mjs.
// systemd-run limita Node + Vite + Chrome; veja docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
import assert from 'node:assert/strict';
import test from 'node:test';
import {
  CPU,
  H100,
  acessos,
  corrida,
  divergencia,
  escalonar,
  joelho,
  ocupacao,
  teto,
  totais,
  warpsParaEncher,
} from '../../src/lib/cenas3d/computacao/gpu.js';
import gpu from '../../src/lib/cenas3d/catalog/computacao/gpu.js';

const perto = (a, b, erro = 1e-9) => assert.ok(Math.abs(a - b) <= erro * Math.max(1, Math.abs(b)), `${a} ≠ ${b}`);

test('totais da H100', () => {
  assert.deepEqual(totais(), { nucleos: 16896, warps: 8448, threads: 270336 });
});

test('escalonador: a ocupação segue min(1, warps·k / (k + L))', () => {
  for (const calculo of [1, 4, 7])
    for (const latencia of [4, 20, 33])
      for (let warps = 1; warps <= 12; warps++)
        perto(ocupacao({ warps, calculo, latencia }), Math.min(1, (warps * calculo) / (calculo + latencia)));
  assert.equal(warpsParaEncher(4, 20), 6);
});

test('escalonador: um warp por ciclo e a espera dura a latência', () => {
  const { emitiu, estados } = escalonar({ warps: 3, calculo: 4, latencia: 20, ciclos: 60 });
  emitiu.forEach((quem, t) => {
    assert.equal(estados.filter((e) => e[t] === 'exec').length, quem < 0 ? 0 : 1);
  });
  assert.equal(estados[0].slice(4, 24).join(), Array(20).fill('mem').join());
  assert.equal(estados[0][24], 'exec');
});

test('divergência: o custo é a soma dos caminhos, não o número de threads', () => {
  const todos = divergencia({ padrao: 'todos' }),
    uma = divergencia({ padrao: 'uma' }),
    metade = divergencia({ padrao: 'metade' });
  assert.equal(todos.ciclos, 6);
  assert.equal(todos.eficiencia, 1);
  assert.equal(uma.ciclos, 10);
  assert.equal(metade.ciclos, 10);
  perto(uma.eficiencia, 0.6);
  perto(metade.eficiencia, 0.6);
  assert.equal(divergencia({ padrao: 'todas_else' }).ciclos, 6);
});

test('memória: transações de 32 B por padrão de acesso', () => {
  const casos = { 1: 4, 2: 8, 4: 16, 8: 32, 16: 32 };
  for (const [passo, n] of Object.entries(casos)) assert.equal(acessos({ passo: Number(passo) }).transacoes, n);
  assert.equal(acessos({ passo: 1 }).eficiencia, 1);
  assert.equal(acessos({ passo: 8 }).eficiencia, 0.125);
  assert.equal(acessos({ modo: 'aleatorio' }).transacoes, 32);
  // Cada thread aparece em exatamente uma palavra.
  const threads = acessos({ passo: 3 }).setores.flatMap((s) => s.palavras.filter((p) => p >= 0));
  assert.deepEqual(threads, [...Array(32).keys()]);
});

test('roofline: banda antes do joelho, pico depois', () => {
  perto(joelho(H100), 20);
  perto(teto(H100, 1 / 6), 3.35 / 6);
  assert.equal(teto(H100, 171), 67);
  perto(CPU.tflops, 0.896);
  perto(CPU.bandaGBs, 76.8);
});

test('CPU × GPU: lançamento, cópia e reuso decidem', () => {
  assert.ok(corrida({ n: 1e3 }).ganho < 1);
  assert.ok(corrida({ n: 1e8 }).ganho < 1);
  assert.ok(corrida({ n: 1e8, copiar: false }).ganho > 30);
  assert.ok(corrida({ n: 1e8, vezes: 100 }).ganho > 20);
  perto(corrida({ n: 1e8 }).gpu.copia, 0.01875);
  perto(corrida({ n: 1e8 }).cpu, 1.2e9 / 76.8e9);
});

test('peças e cenas da GPU têm ids da área e cenas válidas', () => {
  const pecas = gpu.groups.flatMap((g) => g.parts);
  for (const p of pecas) assert.match(p.id, /^cpt-gpu-/);
  assert.ok(gpu.scenes.length >= 4 && gpu.scenes.length <= 5);
  for (const cena of gpu.scenes) {
    assert.match(cena.id, /^cpt-cena-gpu-/);
    const usadas = [];
    let etapas = 0;
    cena.build({
      part(id, opts = {}) {
        const def = pecas.find((p) => p.id === id);
        assert.ok(def, id);
        usadas.push(def);
        return { id: String(usadas.length), def, ...opts };
      },
      pin() {},
      step(_, __, mudancas) {
        etapas++;
        for (const [o, valores] of mudancas)
          for (const [chave, valor] of Object.entries(valores)) {
            const p = o.def.params.find((x) => x.key === chave);
            assert.ok(p, `${cena.id}: ${chave}`);
            if (p.options)
              assert.ok(
                p.options.some(([v]) => v === valor),
                `${cena.id}: ${chave}=${valor}`,
              );
            else if (p.min != null) assert.ok(valor >= p.min && valor <= p.max, `${cena.id}: ${chave}=${valor}`);
          }
      },
    });
    assert.ok(etapas >= 4);
  }
});
