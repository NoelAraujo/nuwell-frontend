// MEMÓRIA: não remover este import. Use npm test -- scripts/coresHarmonicas.test.mjs;
// systemd-run limita toda a árvore a 4 GiB, sem swap. Ver docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { lerCorHarmonica, referenciaCorHarmonica } from '../../src/lib/coresHarmonicas.ts';
import { contrastRatio, declaracoesHarmonicas } from '../../src/lib/block-studio/cores.ts';
import { ACENTO_OPCOES } from '../../src/lib/state/editorViewPreferences.ts';
import { validarAparencia, abrir, paraNDJSON } from '../../src/lib/deck/ndjson.ts';
import { validarOpcoesLista } from '../../src/lib/blocos/lista/opcoes.ts';

test('paleta harmônica aceita somente referências conhecidas e conserva o vínculo no deck', () => {
  for (const tipo of ['text', 'background', 'annotation'])
    for (let indice = 0; indice < 4; indice++) {
      const ref = referenciaCorHarmonica(tipo, indice);
      assert.deepEqual(lerCorHarmonica(ref), { tipo, indice });
      assert.equal(validarAparencia({ corTexto: ref, corSecundaria: ref, corFundo: ref, borda: ref }), null);
      assert.deepEqual(validarOpcoesLista({ corMarcador: ref }), []);
    }
  const wire =
    [
      { f: 'nuwell/deck/1', v: 3, t: 'Cores' },
      {
        i: 's0000001',
        T: 'slide',
        d: { categoria: 'Teste' },
        g: { base: 'coluna', colunas: [1], linhas: [1], areas: [['lista']] },
      },
      {
        i: 'lista',
        T: 'lista',
        d: { itens: ['Item'], corMarcador: 'var(--harmonia-annotation-1)' },
        aparencia: { corTexto: '#123456', corSecundaria: 'var(--harmonia-text-2)' },
      },
    ]
      .map(JSON.stringify)
      .join('\n') + '\n';
  const opened = abrir(wire);
  assert.equal(opened.ok, true, opened.erro);
  const again = abrir(paraNDJSON(opened.deck));
  assert.equal(again.ok, true, again.erro);
  assert.deepEqual(again.deck, opened.deck);
});
test('variáveis arbitrárias, índices inválidos e injeções continuam recusados', () => {
  for (const value of [
    'var(--harmonia-text-4)',
    'var(--harmonia-text--1)',
    'var(--harmonia-outra-0)',
    'var(--accent)',
    'var(--harmonia-text-0);color:red',
    'var(--harmonia-text-0,red)',
    null,
    12,
  ]) {
    assert.equal(lerCorHarmonica(value), null);
    assert.ok(validarAparencia({ corTexto: value }));
    assert.ok(validarOpcoesLista({ corMarcador: value }).length);
  }
});

test('toda cor de destaque do menu é legível como texto em fundo claro e escuro', () => {
  for (const { value, amostra } of ACENTO_OPCOES) {
    for (const [fundo, papel, tema] of [
      ['claro', '#ffffff', false],
      ['escuro', '#171b20', true],
    ]) {
      const tons = declaracoesHarmonicas(amostra, tema);
      const cores = [0, 1, 2, 3].map((i) => tons[`--harmonia-text-${i}-${fundo}`]);
      assert.equal(new Set(cores).size, 4, `${value}: tons repetidos no fundo ${fundo}`);
      cores.forEach((cor, i) => {
        assert.ok(contrastRatio(cor, papel) >= 4.5, `${value} ${i} no ${fundo}: ${contrastRatio(cor, papel).toFixed(2)}`);
        assert.equal(tons[`--harmonia-text-${i}`], cor);
      });
      for (let i = 0; i < 4; i++) assert.ok(tons[`--harmonia-annotation-${i}-${fundo}`]);
    }
  }
});
