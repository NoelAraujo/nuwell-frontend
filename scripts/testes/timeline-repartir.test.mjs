// MEMÓRIA: não remover este import. Execute via npm test -- scripts/timeline-repartir.test.mjs.
// systemd-run limita Node + Vite + Chrome; veja docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { transacao } from '../../src/lib/deck/operacoes.ts';
import { agruparLinhasTimeline } from '../../src/lib/blocos/timeline/ligacao.ts';
import {
  planejarRepartirLinha,
  prepararAplicacaoReparticao,
  prepararReparticao,
  validarPreviaReparticao,
} from '../../src/lib/blocos/timeline/repartir.ts';

function eventos(qtd) {
  return Array.from({ length: qtd }, (_, i) => ({
    quando: String(1960 + i),
    titulo: `Evento ${i + 1}`,
    texto: `Detalhe ${i + 1}`,
  }));
}

function slideBase(qtd = 5) {
  return {
    id: 1,
    layout: 'center',
    square: false,
    spacing: 'normal',
    category: 'História',
    number: '01',
    footer: 'Rodapé padrão',
    credit: 'Arquivo',
    notes: 'Nota privada do slide 1',
    blocks: [
      {
        id: 'tempo',
        type: 'timeline',
        data: {
          eventos: eventos(qtd),
          orientacao: 'horizontal',
          escala: 'uniforme',
          destaque: 0,
        },
      },
    ],
    grid: { colunas: [1], linhas: [1], areas: [['tempo']] },
  };
}

test('repartir: trechos equilibrados e quebras manuais sem mutar entrada', () => {
  const lista = eventos(7);
  const snapshot = JSON.stringify(lista);

  // 7 eventos em 3 slides => 3, 2, 2
  const porSlides = planejarRepartirLinha(lista, { slides: 3 });
  assert.deepEqual(
    porSlides.map((p) => p.length),
    [3, 2, 2],
  );
  assert.deepEqual(porSlides.flat(), lista);

  // 7 eventos, máximo 3 por slide => 3 partes equilibradas (3, 2, 2)
  const porMaximo = planejarRepartirLinha(lista, { eventosPorSlide: 3 });
  assert.deepEqual(
    porMaximo.map((p) => p.length),
    [3, 2, 2],
  );

  // Quebra manual antes do índice 2 (3º evento) e 5 slides no total:
  // Grupo 1 [0..2) -> 2 partes (1, 1); Grupo 2 [2..7) -> 3 partes (2, 2, 1)
  const comQuebra = planejarRepartirLinha(lista, { slides: 5, quebras: [2] });
  assert.deepEqual(
    comQuebra.map((p) => p.length),
    [1, 1, 2, 2, 1],
  );
  assert.equal(comQuebra[2][0].quando, '1962');
  assert.equal(JSON.stringify(lista), snapshot);

  assert.throws(() => planejarRepartirLinha(lista, {}), /quantidade de slides/);
  assert.throws(() => planejarRepartirLinha(lista, { slides: 2, eventosPorSlide: 2 }), /quantidade de slides/);
  assert.throws(() => planejarRepartirLinha(lista, { slides: 2, quebras: [0] }), /depois do primeiro/);
  assert.throws(() => planejarRepartirLinha(lista, { slides: 2, quebras: [2, 4] }), /não comporta/);
});

test('repartir: prévia, validação, transação atômica, propriedades do slide e reunião de volta', () => {
  const deck = { titulo: 'Teste', slides: [slideBase(5)] };
  const slideOriginal = deck.slides[0];
  const bloco = slideOriginal.blocks[0];
  const antes = JSON.stringify(deck);

  const previa = prepararReparticao(deck.slides, 1, bloco, { slides: 3, quebras: [2] });
  assert.equal(JSON.stringify(deck), antes, 'prepararReparticao não altera o deck');
  assert.equal(previa.partes.map((p) => p.length).join(','), '2,2,1');
  assert.equal(validarPreviaReparticao(deck.slides, 1, bloco, previa), true);

  const aplicado = prepararAplicacaoReparticao(deck.slides, 1, bloco, previa);
  assert.equal(aplicado.ok, true);
  const res = transacao(deck, aplicado.ops);
  assert.equal(res.ok, true);

  const slides = res.deck.slides;
  assert.equal(slides.length, 3);
  assert.equal(slides[0].notes, 'Nota privada do slide 1');
  assert.equal(slides[1].notes, undefined, 'notas não são duplicadas nos slides criados');
  assert.equal(slides[1].category, 'História');
  assert.equal(slides[1].footer, 'Rodapé padrão');
  assert.equal(slides[1].credit, 'Arquivo');
  assert.equal(slides[1].layout, 'center');

  const linha = slides[0].blocks[0].data.linha;
  assert.ok(linha);
  assert.equal(slides[1].blocks[0].data.linha, linha);
  assert.equal(slides[2].blocks[0].data.linha, linha);
  assert.equal('quebras' in slides[0].blocks[0].data, false, 'quebra manual nunca é gravada no bloco');

  const agrupada = agruparLinhasTimeline(slides).get(linha);
  assert.equal(agrupada.trechos.length, 3);
  assert.deepEqual(agrupada.eventos, bloco.data.eventos);

  // Prévia obsoleta é recusada
  const obsoleta = prepararAplicacaoReparticao(slides, 1, slides[0].blocks[0], previa);
  assert.equal(obsoleta.ok, false);
  assert.equal(obsoleta.stale, true);

  // Prévia adulterada é recusada
  const adulterada = structuredClone(previa);
  adulterada.partes[0].pop();
  assert.equal(validarPreviaReparticao(deck.slides, 1, bloco, adulterada), false);

  // Redistribuir linha já repartida para 2 slides preservando eventos
  const previaRedist = prepararReparticao(slides, slides[1].id, slides[1].blocks[0], { slides: 2 });
  assert.equal(validarPreviaReparticao(slides, slides[1].id, slides[1].blocks[0], previaRedist), true);
  const resRedist = transacao(res.deck, previaRedist.ops);
  assert.equal(resRedist.ok, true);
  assert.equal(resRedist.deck.slides.length, 2);
  assert.deepEqual(agruparLinhasTimeline(resRedist.deck.slides).get(linha).eventos, bloco.data.eventos);

  // Reunir de volta em uma transação única
  const previaReunir = prepararReparticao(
    resRedist.deck.slides,
    resRedist.deck.slides[1].id,
    resRedist.deck.slides[1].blocks[0],
    'reunir',
  );
  assert.equal(
    validarPreviaReparticao(
      resRedist.deck.slides,
      resRedist.deck.slides[1].id,
      resRedist.deck.slides[1].blocks[0],
      previaReunir,
    ),
    true,
  );
  const resReunir = transacao(resRedist.deck, previaReunir.ops);
  assert.equal(resReunir.ok, true);
  assert.equal(resReunir.deck.slides.length, 1);
  assert.equal(resReunir.deck.slides[0].blocks[0].data.linha, undefined);
  assert.deepEqual(resReunir.deck.slides[0].blocks[0].data.eventos, bloco.data.eventos);
});
