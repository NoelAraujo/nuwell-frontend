// MEMÓRIA: não remover este import. Use npm test -- scripts/tikz-configuracao.test.mjs;
// systemd-run limita toda a árvore a 4 GiB, sem swap. Ver docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { criarConfiguracaoTikz, CHAVE_MOTOR_PROPRIO } from '../../src/lib/tikz/configuracao.ts';
import { armazenamentoEmMemoria } from '../../src/lib/windows/armazenamento.ts';

test('flag respeita padrão, persiste override e notifica sem alterar decks', () => {
  const memoria = armazenamentoEmMemoria();
  const config = criarConfiguracaoTikz(memoria, false);
  assert.equal(config.ativo(), false);
  const estados = [];
  const desligar = config.assinar(() => estados.push(config.ativo()));
  config.definir(true);
  assert.equal(config.ativo(), true);
  assert.equal(criarConfiguracaoTikz(memoria, false).ativo(), true);
  config.definir(false);
  assert.equal(config.ativo(), false);
  config.definir(null);
  assert.equal(memoria.ler(CHAVE_MOTOR_PROPRIO), null);
  desligar();
  config.definir(true);
  assert.deepEqual(estados, [true, false, false]);
});

test('preferência inválida usa padrão e override false continua válido quando padrão muda para true', () => {
  const memoria = armazenamentoEmMemoria({ [CHAVE_MOTOR_PROPRIO]: 'corrompida' });
  const config = criarConfiguracaoTikz(memoria, true);
  assert.equal(config.ativo(), true);
  config.definir(false);
  assert.equal(config.ativo(), false);
  config.definir(null);
  assert.equal(config.ativo(), true);
});

test('padrão de produção é o motor próprio e override salvo false o desativa', async () => {
  const { MOTOR_PROPRIO_PADRAO } = await import('../../src/lib/tikz/configuracao.ts');
  assert.equal(MOTOR_PROPRIO_PADRAO, true);
  const limpo = criarConfiguracaoTikz(armazenamentoEmMemoria());
  assert.equal(limpo.ativo(), true);
  const salvo = criarConfiguracaoTikz(armazenamentoEmMemoria({ [CHAVE_MOTOR_PROPRIO]: 'false' }));
  assert.equal(salvo.ativo(), false);
});
