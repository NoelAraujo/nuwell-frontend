// Teste unitário da sincronia bidirecional Markdown ↔ Blocos Livres (`pos` e `pinned`).
// Obrigatório: rodar sob o limitador de memória (`npm test -- scripts/markdown-pos-livre.test.mjs`).
import '../exigir-limite-memoria.mjs';
import assert from 'node:assert/strict';
import test from 'node:test';
import { validar } from '../../src/lib/deck/ndjson.ts';
import { deckParaMarkdown } from '../../src/lib/markdown/serializar.ts';
import { reconciliarMarkdownNoDeck } from '../../src/lib/markdown/reconciliar.ts';

function deckComBlocosLivres() {
  const deck = {
    titulo: 'Blocos Livres',
    slides: [
      {
        id: 1,
        layout: 'stack',
        square: false,
        category: 'Palco Livre',
        number: '01',
        footer: '',
        // Criados fora de ordem visual em `slide.blocks`: equação embaixo, texto no meio, título no topo
        blocks: [
          {
            id: 'eq1',
            type: 'equacao',
            data: { latex: 'E = mc^2', legenda: '' },
            pos: [5, 60, 90, 20],
          },
          {
            id: 'txt1',
            type: 'texto',
            data: { texto: 'Parágrafo do meio.' },
            pos: [5, 30, 90, 20],
          },
          {
            id: 'tit1',
            type: 'titulo',
            data: { titulo: 'Título no topo', subtitulo: '', semSubtitulo: true },
            pos: [5, 5, 90, 15],
            pinned: true,
          },
        ],
        grid: { colunas: [1], linhas: [1], areas: [['.']] },
      },
    ],
  };
  const v = validar(deck);
  assert.equal(v.ok, true, `Deck inicial inválido: ${v.erros.join('; ')}`);
  return deck;
}

test('Blocos livres fora de ordem em slide.blocks serializam no Markdown na ordem visual (Título → Texto → Equação)', () => {
  const deck = deckComBlocosLivres();
  const { texto, mapa } = deckParaMarkdown(deck, { modo: 'limpo', idioma: 'pt-BR' });

  assert.equal(mapa.slides.length, 1);
  assert.deepEqual(
    mapa.slides[0].blocos.map((b) => b.blockId),
    ['tit1', 'txt1', 'eq1'],
  );

  const iTit = texto.indexOf('# Título no topo');
  const iTxt = texto.indexOf('Parágrafo do meio.');
  const iEq = texto.indexOf('E = mc^2');
  assert.ok(iTit >= 0 && iTxt > iTit && iEq > iTxt, `Ordem inesperada no Markdown:\n${texto}`);
});

test('Editar texto no Markdown (Modo Limpo) preserva pos e pinned de todos os blocos livres', () => {
  const deck = deckComBlocosLivres();
  const { texto } = deckParaMarkdown(deck, { modo: 'limpo', idioma: 'pt-BR' });
  const editado = texto.replace('Parágrafo do meio.', 'Parágrafo editado pelo Markdown.');

  const res = reconciliarMarkdownNoDeck(deck, editado, { modo: 'limpo', idioma: 'pt-BR' });
  assert.equal(res.ok, true, res.ok ? '' : res.diagnosticos.map((d) => d.mensagem).join('\n'));
  if (!res.ok) return;

  const slide = res.deck.slides[0];
  const tit = slide.blocks.find((b) => b.id === 'tit1');
  const txt = slide.blocks.find((b) => b.id === 'txt1');
  const eq = slide.blocks.find((b) => b.id === 'eq1');

  assert.ok(tit && txt && eq, 'Todos os 3 blocos devem ser preservados');
  assert.deepEqual(tit.pos, [5, 5, 90, 15]);
  assert.equal(tit.pinned, true);
  assert.equal(txt.data.texto, 'Parágrafo editado pelo Markdown.');
  assert.deepEqual(txt.pos, [5, 30, 90, 20]);
  assert.equal(txt.pinned, undefined);
  assert.deepEqual(eq.pos, [5, 60, 90, 20]);
  assert.equal(eq.pinned, undefined);
});

test('Reordenar blocos livres no Markdown troca os slots pos preservando blocos pinned parados', () => {
  const deck = deckComBlocosLivres();
  const mdReordenado = ['# Título no topo', '', '$$', 'E = mc^2', '$$', '', 'Parágrafo do meio.'].join('\n');

  const res = reconciliarMarkdownNoDeck(deck, mdReordenado, { modo: 'limpo', idioma: 'pt-BR' });
  assert.equal(res.ok, true, res.ok ? '' : res.diagnosticos.map((d) => d.mensagem).join('\n'));
  if (!res.ok) return;

  const slide = res.deck.slides[0];
  const tit = slide.blocks.find((b) => b.id === 'tit1');
  const txt = slide.blocks.find((b) => b.id === 'txt1');
  const eq = slide.blocks.find((b) => b.id === 'eq1');

  assert.ok(tit && txt && eq);
  // Bloco pinned permanece no topo
  assert.deepEqual(tit.pos, [5, 5, 90, 15]);
  assert.equal(tit.pinned, true);
  // Equação assumiu o slot do meio e Texto assumiu o slot de baixo
  assert.deepEqual(eq.pos, [5, 30, 90, 20]);
  assert.deepEqual(txt.pos, [5, 60, 90, 20]);

  // Re-serializando, a nova ordem visual do palco reflete Título → Equação → Texto
  const { mapa } = deckParaMarkdown(res.deck, { modo: 'limpo', idioma: 'pt-BR' });
  assert.deepEqual(
    mapa.slides[0].blocos.map((b) => b.blockId),
    ['tit1', 'eq1', 'txt1'],
  );
});

test('Título que já começa com # não serializa como # # titulo', () => {
  const deck = {
    titulo: 'Teste Heading',
    slides: [
      {
        id: 1,
        layout: 'stack',
        square: false,
        category: 'Heading',
        number: '01',
        footer: '',
        blocks: [
          {
            id: 'tit1',
            type: 'titulo',
            data: { titulo: '# meu titulo', subtitulo: '', semSubtitulo: true },
          },
        ],
        grid: { colunas: [1], linhas: [1], areas: [['tit1']] },
      },
    ],
  };

  const { texto } = deckParaMarkdown(deck, { modo: 'limpo', idioma: 'pt-BR' });
  assert.ok(texto.includes('# meu titulo'), `Esperava '# meu titulo' no Markdown:\n${texto}`);
  assert.ok(!texto.includes('# # meu titulo'), `Não deveria duplicar '# ':\n${texto}`);
});
