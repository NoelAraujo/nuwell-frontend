// MEMÓRIA: não remover este import. Execute via npm test -- scripts/computacao-cpu.test.mjs.
// systemd-run limita Node + Vite + Chrome; veja docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  caminho,
  executar,
  montar,
  simularForaDeOrdem,
  simularPipeline,
  transacao,
} from '../../src/lib/cenas3d/computacao/cpu.js';

const DADOS = montar(['add x3,x1,x2', 'sub x4,x3,x1', 'and x5,x3,x4', 'or x6,x5,x3']);
const CARGA = montar(['lw x3,0(x1)', 'add x4,x3,x2', 'sub x5,x4,x1', 'sw x5,4(x1)']);
const LACO = montar(['addi x1,x0,5', 'laco: add x2,x2,x1', 'addi x1,x1,-1', 'bne x1,x0,laco', 'add x3,x2,x2']);
const INICIO = { regs: { x1: 100, x2: 7 }, mem: { 100: 20 } };

test('pipeline chega ao mesmo estado da execução sequencial em todas as opções', () => {
  for (const programa of [DADOS, CARGA, LACO]) {
    const ref = executar(programa, INICIO);
    for (const adiantamento of [false, true])
      for (const previsor of ['nunca', '1bit', '2bit']) {
        const s = simularPipeline(programa, { ...INICIO, adiantamento, previsor });
        assert.deepEqual(s.regs, ref.regs, `${programa[0].texto} ${adiantamento} ${previsor}`);
        assert.deepEqual(s.mem, ref.mem);
        assert.equal(s.retiradas, ref.ordem.length);
      }
  }
});

test('conflitos: paradas sem adiantamento, nenhuma na ULA com adiantamento, uma na carga-uso', () => {
  const sem = simularPipeline(DADOS, { adiantamento: false });
  assert.deepEqual([sem.total, sem.paradas], [14, 6]);
  const com = simularPipeline(DADOS);
  assert.deepEqual([com.total, com.paradas], [8, 0]);
  assert.deepEqual(com.ciclos[4].adiantou.map((a) => `${a.de} x${a.reg}`).sort(), ['EX/MEM x4', 'MEM/WB x3']);
  const carga = simularPipeline(CARGA, INICIO);
  assert.deepEqual([carga.total, carga.paradas], [9, 1]);
  assert.equal(carga.linhas[1].celulas[4], 'ID*');
  assert.equal(carga.ciclos[3].vazios.EX, 'bolha');
});

test('desvio: cada erro descarta o que foi buscado e o histórico reduz erros', () => {
  const nunca = simularPipeline(LACO, { previsor: 'nunca' });
  const hist = simularPipeline(LACO, { previsor: '2bit' });
  assert.equal(nunca.desvios, 5);
  assert.equal(nunca.erros, 4);
  // Só há uma instrução depois do laço: cada erro descarta 1, mas custa 2 ciclos.
  assert.equal(nunca.descartadas, 4);
  assert.equal(nunca.total, 17 + 4 + 2 * nunca.erros);
  assert.equal(hist.erros, 2);
  assert.ok(hist.total < nunca.total);
  const erro = nunca.ciclos.findIndex((c) => c.erro);
  assert.equal(nunca.ciclos[erro + 1].vazios.ID, 'descarte');
  assert.equal(nunca.ciclos[erro + 1].vazios.EX, 'descarte');
});

test('fora de ordem: mesmo resultado, menos ciclos, renomeação e retirada em ordem', () => {
  const programa = montar([
    'lw x1,0(x10)',
    'add x2,x1,x11',
    'mul x3,x12,x13',
    'add x4,x3,x11',
    'sub x5,x12,x11',
    'add x1,x13,x11',
    'add x6,x1,x5',
  ]);
  const estado = { regs: { x10: 100, x11: 2, x12: 6, x13: 7 }, mem: { 100: 40 } };
  const fora = simularForaDeOrdem(programa, estado);
  const ordem = simularForaDeOrdem(programa, { ...estado, emOrdem: true });
  const ref = executar(programa, estado);
  assert.deepEqual(fora.regs, ref.regs);
  assert.deepEqual(ordem.regs, ref.regs);
  assert.deepEqual([ordem.total, fora.total], [13, 9]);
  assert.ok(fora.instrucoes[2].inicio < fora.instrucoes[1].inicio, 'mul passa o add dependente');
  assert.notEqual(fora.instrucoes[0].destino, fora.instrucoes[5].destino);
  for (const s of [fora, ordem])
    s.instrucoes.reduce((antes, e) => {
      assert.ok(e.retirada >= antes && e.retirada > e.fim);
      return e.retirada;
    }, 0);
  const emissao = ordem.instrucoes.map((e) => e.inicio);
  assert.deepEqual(
    emissao,
    [...emissao].sort((a, b) => a - b),
  );
});

test('caminho da instrução calcula endereços, valores e fases ociosas', () => {
  const estado = { regs: { x1: 100, x2: 25 }, mem: { 108: 42 }, pc: 64 };
  const lw = caminho('lw x3,8(x1)', estado);
  assert.deepEqual([lw.resultado, lw.final, lw.proximo], [108, 42, 68]);
  assert.equal(caminho('add x3,x1,x2', estado).fases[3].usa.length, 0);
  assert.equal(caminho('sw x2,8(x1)', estado).fases[4].fios.length, 0);
  assert.equal(caminho('beq x1,x2,16', estado).proximo, 68);
  assert.equal(caminho('beq x1,x1,16', estado).proximo, 80);
});

test('barramentos: decodificação do mapa, sentido do dado e ROM protegida', () => {
  const ler = transacao({ endereco: 0x2004, dado: 90 });
  assert.equal(ler.alvo.id, 'ram');
  assert.equal(ler.fases[3].sentido, 'para-cpu');
  assert.equal(ler.fases[0].dado, null);
  assert.equal(transacao({ operacao: 'escrever', endereco: 0x8001 }).alvo.id, 'es');
  assert.equal(transacao({ operacao: 'escrever', endereco: 0xc010 }).aceita, false);
  assert.equal(transacao({ endereco: 0x9000 }).alvo, null);
});
