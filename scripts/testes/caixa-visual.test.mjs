// MEMÓRIA: não remover este import. Use npm test -- scripts/caixa-visual.test.mjs;
// systemd-run limita toda a árvore a 4 GiB, sem swap. Ver docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { abrir, paraNDJSON } from '../../src/lib/deck/ndjson.ts';
import { ESQUEMA_REGISTROS } from '../../src/lib/deck/esquema.ts';
import { VISUAIS_CAIXA, VISUAL_PADRAO_CAIXA } from '../../src/lib/blocos/caixa/visual.ts';

const deck = (visual) => ({
  titulo: 'Caixas',
  slides: [
    {
      id: 1,
      layout: 'coluna',
      square: false,
      category: 'A',
      number: '01',
      footer: '',
      blocks: [
        {
          id: 'c',
          type: 'caixa',
          data: { titulo: 'Definição', texto: 'Texto', estilo: 'normal', ...(visual ? { visual } : {}) },
        },
      ],
      grid: { colunas: [1], linhas: [1], areas: [['c']] },
    },
  ],
});
const linhaDaCaixa = (texto) => JSON.parse(texto.split('\n').find((linha) => linha.includes('"T":"caixa"')));

test('o visual padrão da caixa é a moldura e não vai ao arquivo', () => {
  assert.equal(VISUAL_PADRAO_CAIXA, 'moldura');
  assert.equal('visual' in linhaDaCaixa(paraNDJSON(deck())).d, false);
  assert.equal('visual' in linhaDaCaixa(paraNDJSON(deck('moldura'))).d, false);
});

test('todos os visuais não-padrão da caixa fazem a viagem de ida e volta', () => {
  const naoPadrao = VISUAIS_CAIXA.filter((v) => v !== VISUAL_PADRAO_CAIXA);
  assert.ok(naoPadrao.length >= 7);
  for (const visual of naoPadrao) {
    const texto = paraNDJSON(deck(visual));
    assert.equal(linhaDaCaixa(texto).d.visual, visual);
    assert.equal(abrir(texto).deck.slides[0].blocks[0].data.visual, visual);
  }

  // Arquivo que traz explicitamente o padrão "moldura" abre sem erro e limpa ao regravar.
  const explicito = paraNDJSON(deck('sombra')).replace('"visual":"sombra"', `"visual":"${VISUAL_PADRAO_CAIXA}"`);
  const aberto = abrir(explicito);
  assert.equal(aberto.ok, true, aberto.erro);
  assert.equal(aberto.deck.slides[0].blocks[0].data.visual, VISUAL_PADRAO_CAIXA);
  assert.equal('visual' in linhaDaCaixa(paraNDJSON(aberto.deck)).d, false);
});

test('visual desconhecido é recusado', () => {
  const texto = paraNDJSON(deck('sombra')).replace('"visual":"sombra"', '"visual":"neon"');
  const resultado = abrir(texto);
  assert.equal(resultado.ok, false);
  assert.match(resultado.erro, /visual/);
});

test('o esquema do arquivo lista os visuais da caixa', () => {
  const caixa = ESQUEMA_REGISTROS.oneOf.find((registro) => registro.properties?.T?.const === 'caixa');
  assert.deepEqual(caixa.properties.d.properties.visual.enum, [...VISUAIS_CAIXA]);
});
