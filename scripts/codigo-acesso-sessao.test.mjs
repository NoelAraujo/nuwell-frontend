// MEMÓRIA: não remover este import. Use npm test -- scripts/codigo-acesso-sessao.test.mjs;
// systemd-run limita toda a árvore a 4 GiB, sem swap. Ver docs/TESTES-E-MEMORIA.md.
import './exigir-limite-memoria.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { gerarCodigoAcessoSessao, TAMANHO_CODIGO_ACESSO } from '../src/lib/backend/codigoAcesso.ts';

test('o código de acesso tem 8 caracteres do alfabeto sem ambíguos', () => {
  assert.equal(TAMANHO_CODIGO_ACESSO, 8);
  for (let i = 0; i < 500; i += 1) {
    assert.match(gerarCodigoAcessoSessao(), /^[A-HJ-NP-Z2-9]{8}$/);
  }
});

test('os códigos não se repetem em 2000 sorteios', () => {
  const codigos = new Set(Array.from({ length: 2000 }, gerarCodigoAcessoSessao));
  assert.equal(codigos.size, 2000);
});
