// AVISO DE MEMÓRIA: rode via `npm test -- scripts/bloco-relogio.test.mjs` (limitador cgroup de 4 GiB).
import '../exigir-limite-memoria.mjs';
import assert from 'node:assert/strict';
import test from 'node:test';
import { blocoNovo } from '../../src/lib/deck/catalogo.ts';
import { abrir, paraNDJSON } from '../../src/lib/deck/ndjson.ts';
import { deckParaMarkdown, reconciliarMarkdownNoDeck } from '../../src/lib/markdown/index.ts';

test('bloco relogio faz round-trip em deck.ndjson v3 nos modos cronometro e relogio', () => {
  const b1 = blocoNovo('relogio', 'b0000001');
  assert.equal(b1.type, 'relogio');
  b1.data.modo = 'cronometro';
  b1.data.titulo = 'Tempo da prova';
  b1.data.duracaoSegundos = 900;

  const b2 = blocoNovo('relogio', 'b0000002');
  assert.equal(b2.type, 'relogio');
  b2.data.modo = 'relogio';
  b2.data.titulo = 'Intervalo';
  b2.data.mostrarData = true;
  b2.data.formato12h = true;

  const ndjson = paraNDJSON({
    titulo: 'Aula com Relógio',
    slides: [
      {
        id: 1,
        number: '01',
        category: 'Tempo',
        footer: '',
        credit: '',
        square: false,
        layout: 'coluna',
        grid: { colunas: [1], linhas: [1, 1], areas: [['b0000001'], ['b0000002']], rolagem: true },
        blocks: [b1, b2],
      },
    ],
  });

  const aberto = abrir(ndjson);
  assert.equal(aberto.ok, true, aberto.ok ? '' : aberto.erro);
  if (!aberto.ok) return;
  const [r1, r2] = aberto.deck.slides[0].blocks;
  assert.ok(r1?.type === 'relogio' && r1.data.duracaoSegundos === 900 && r1.data.titulo === 'Tempo da prova');
  assert.ok(
    r2?.type === 'relogio' && r2.data.modo === 'relogio' && r2.data.mostrarData === true && r2.data.formato12h === true,
  );

  const { texto } = deckParaMarkdown(aberto.deck, { modo: 'completo' });
  assert.ok(texto.includes(':::relogio'));
  assert.ok(texto.includes('duracaoSegundos: 900'));

  const volta = reconciliarMarkdownNoDeck(aberto.deck, texto, { modo: 'completo' });
  assert.equal(volta.ok, true, JSON.stringify(volta));
  if (!volta.ok) return;
  const v1 = volta.deck.slides[0]?.blocks[0];
  assert.ok(v1?.type === 'relogio' && v1.data.duracaoSegundos === 900);
});
