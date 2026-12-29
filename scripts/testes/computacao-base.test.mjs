// MEMÓRIA: não remover este import. Execute via npm test -- scripts/computacao-base.test.mjs.
// systemd-run limita Node + Vite + Chrome; veja docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
import assert from 'node:assert/strict';
import test from 'node:test';
import * as M from '../../src/lib/cenas3d/computacao/base.js';

test('somador completo bate com a aritmética nas 8 entradas', () => {
  for (let x = 0; x < 8; x++) {
    const e = { a: x & 1, b: (x >> 1) & 1, cin: (x >> 2) & 1 };
    const fim = M.propagar(M.SOMADOR_COMPLETO, e).at(-1);
    assert.equal(fim.s + 2 * fim.cout, e.a + e.b + e.cin);
  }
  const q = M.propagar(M.SOMADOR_COMPLETO, { a: 1, b: 0, cin: 1 });
  assert.equal(M.assentaEm(q, 'cout'), 3);
});

test('ripple e lookahead somam certo em todas as entradas e respeitam o pior caso', () => {
  for (const tipo of ['ripple', 'cla']) {
    let pior = 0;
    for (let a = 0; a < 16; a++)
      for (let b = 0; b < 16; b++)
        for (let c = 0; c < 2; c++) {
          const s = M.somar(tipo, a, b, c);
          assert.equal(s.resultado(99), a + b + c, `${tipo} ${a}+${b}+${c}`);
          pior = Math.max(pior, s.atraso);
        }
    assert.equal(pior, M.atrasoPiorCaso(tipo, 4));
  }
});

test('o caso da cena: 15 + 0 + 1 demora 9 no ripple e 4 no lookahead, e erra antes disso', () => {
  const r = M.somar('ripple', 15, 0, 1),
    c = M.somar('cla', 15, 0, 1);
  assert.equal(r.atraso, 9);
  assert.equal(c.atraso, 4);
  assert.equal(c.resultado(4), 16);
  assert.notEqual(r.resultado(4), 16);
});

test('flags da ALU conferem com a aritmética de 8 bits', () => {
  for (const op of ['add', 'sub'])
    for (let a = 0; a < 256; a += 5)
      for (let b = 0; b < 256; b += 7) {
        const f = M.alu(op, a, b);
        const exato = op === 'add' ? a + b : a - b;
        const sinal = op === 'add' ? M.comSinal(a) + M.comSinal(b) : M.comSinal(a) - M.comSinal(b);
        assert.equal(f.r, exato & 255);
        assert.equal(f.C, op === 'add' ? +(exato > 255) : +(a >= b));
        assert.equal(f.V, +(sinal > 127 || sinal < -128));
        assert.equal(f.Z, +((exato & 255) === 0));
      }
  assert.equal(M.alu('and', 12, 10).r, 8);
  assert.equal(M.alu('xor', 12, 10).r, 6);
});

test('o banco só muda na borda e com escrita habilitada', () => {
  assert.deepEqual(M.bancoNoCiclo(1).regs, [0, 0, 0, 0]);
  assert.deepEqual(M.bancoNoCiclo(2).regs, [0, 5, 0, 0]);
  assert.deepEqual(M.bancoNoCiclo(5).regs, [0, 5, 12, 17]);
  assert.deepEqual(M.bancoNoCiclo(6).regs, [0, 40, 12, 17]);
});

test('a CPU executa o programa, toma o desvio e pula uma instrução', () => {
  const { ciclos, regs, mem } = M.executar();
  assert.equal(ciclos.length, 8);
  assert.deepEqual(
    ciclos.map((c) => c.pc),
    [0, 4, 8, 12, 16, 20, 24, 32],
  );
  assert.ok(ciclos[6].desvia);
  assert.deepEqual(regs, [0, 5, 7, 12, 12, 7, 14, 0]);
  assert.equal(mem[0], 12);
  assert.equal(M.PERIODO, 800);
  assert.deepEqual(
    ['add', 'lw', 'sw', 'beq'].map(M.tempoDe),
    [600, 800, 700, 500],
  );
});
