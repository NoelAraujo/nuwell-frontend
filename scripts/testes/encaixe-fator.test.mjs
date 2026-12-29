// MEMÓRIA: não remover este import. Execute via npm test -- scripts/encaixe-fator.test.mjs;
// systemd-run limita toda a árvore a 4 GiB, sem swap. Ver docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { buscarMaiorFator } from '../../src/lib/actions/encaixe/buscarFator.ts';
import { criarControleDeOscilacao } from '../../src/lib/actions/encaixe/controleDeOscilacao.ts';

const proximo = (valor, alvo, tolerancia) => Math.abs(valor - alvo) <= tolerancia;

test('busca o maior fator em que o conteúdo cabe quando "cabe" é monotônico', () => {
  const fator = buscarMaiorFator((f) => f <= 0.6, 1);
  assert.ok(proximo(fator, 0.6, 0.01), `esperava ~0,6 e veio ${fator}`);
  assert.ok(fator <= 0.6, 'o fator devolvido tem de caber');
});

test('devolve o teto quando o conteúdo já cabe nele', () => {
  const chamadas = [];
  assert.equal(
    buscarMaiorFator((f) => {
      chamadas.push(f);
      return true;
    }, 0.5),
    0.5,
  );
  assert.deepEqual(chamadas, [0.5], 'só o teto é tentado');
});

test('"cabe" não monotônico: não se perde num mínimo local (cabe a 0,75 e a 0,5, mas não a 0,6)', () => {
  const cabe = (f) => f <= 0.5 || (f >= 0.7 && f <= 0.78);
  const fator = buscarMaiorFator(cabe, 1);
  assert.ok(cabe(fator), 'o fator devolvido tem de caber');
  assert.ok(fator >= 0.7, `deveria achar a faixa mais alta (0,7–0,78) e veio ${fator}`);
});

test('quando nada cabe devolve o piso, sem laço infinito', () => {
  assert.ok(buscarMaiorFator(() => false, 1) <= 0.001 + 1e-9);
});

test('controle de oscilação: tamanho repetido não gera medição; voltar a um tamanho antigo limita o fator', () => {
  const controle = criarControleDeOscilacao();
  assert.equal(controle.registrarTamanho(100, 50), true);
  assert.equal(controle.registrarTamanho(100, 50), false, 'mesmo tamanho seguido: nada a medir');
  assert.equal(controle.teto(), 1);

  controle.lembrar(0.6);
  assert.equal(controle.registrarTamanho(100, 80), true);
  assert.equal(controle.teto(), 1, 'tamanho novo: sem limite');
  assert.equal(controle.registrarTamanho(100, 50), true);
  assert.equal(controle.teto(), 0.6, 'voltou a um tamanho já visto: não passa do menor fator já achado');

  controle.reiniciar();
  assert.equal(controle.teto(), 1, 'novo ciclo esquece o histórico');
});
