// MEMÓRIA: não remover este import. Use npm test -- scripts/annotations-draft.test.mjs;
// systemd-run limita toda a árvore a 4 GiB, sem swap. Ver docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { registrarOrigensAnotacoes, reconciliarRascunhoAnotacoes } from '../../src/lib/math/annotations/draft.ts';
import { validarDocumentoAnotacoes } from '../../src/lib/math/annotations/document.ts';

const documento = () => ({
  estilo: 'proximos',
  alvos: [{ id: 'x', seletor: { tipo: 'trecho', inicio: 0, fim: 1, latex: 'x' } }],
  comentarios: [{ id: 'nota', alvo: 'x', titulo: 'Variável' }],
});

test('restaurar a fonte recupera a associação de origem sem apagar edições da nota', () => {
  const base = documento(),
    before = JSON.stringify(base);
  const origens = registrarOrigensAnotacoes(new Map(), base, 'x+y');
  const alterado = reconciliarRascunhoAnotacoes(base, 'x+y', 'z+y', origens);
  assert.equal(alterado.alvos[0].seletor.tipo, 'pendente');
  alterado.comentarios[0].titulo = 'Título revisado';
  const restaurado = reconciliarRascunhoAnotacoes(alterado, 'z+y', 'x+y', origens);
  assert.deepEqual(restaurado.alvos, base.alvos);
  assert.equal(restaurado.comentarios[0].titulo, 'Título revisado');
  assert.equal(validarDocumentoAnotacoes(restaurado, 'x+y'), null);
  assert.equal(JSON.stringify(base), before);
});

test('novas notas guardam a própria fonte de origem e não a fonte inicial da sessão', () => {
  const base = documento();
  let origens = registrarOrigensAnotacoes(new Map(), base, 'x+y');
  const alterado = reconciliarRascunhoAnotacoes(base, 'x+y', 'z+y', origens);
  alterado.alvos.push({ id: 'y', seletor: { tipo: 'trecho', inicio: 2, fim: 3, latex: 'y' } });
  alterado.comentarios.push({ id: 'outra', alvo: 'y', titulo: 'Segundo termo' });
  origens = registrarOrigensAnotacoes(origens, alterado, 'z+y');
  const removido = reconciliarRascunhoAnotacoes(alterado, 'z+y', 'z+', origens);
  assert.equal(removido.alvos[1].seletor.tipo, 'pendente');
  const restaurado = reconciliarRascunhoAnotacoes(removido, 'z+', 'z+y', origens);
  assert.equal(restaurado.alvos[1].seletor.tipo, 'trecho');
  assert.deepEqual(restaurado.comentarios, alterado.comentarios);
  assert.equal(validarDocumentoAnotacoes(restaurado, 'z+y'), null);
});
