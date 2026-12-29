// MEMÓRIA: não remover este import. Execute via npm test -- scripts/timeline-integracao.test.mjs.
// systemd-run limita Node + Vite + Chrome; veja docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { collectSlideFragments } from '../../src/lib/slides/slideFragments.ts';
import { planejarDivisao, validarPreviaDivisao } from '../../src/lib/deck/dividir.ts';
import { apagarSlide, duplicarBloco, duplicarSlide } from '../../src/lib/deck/editar.ts';
import { criarDadosTimeline } from '../../src/lib/blocos/timeline/modelo.ts';
import { TIPOS_INSERIVEIS } from '../../src/lib/deck/catalogo.ts';

import { agruparLinhasTimeline, localizarTrechoTimeline } from '../../src/lib/blocos/timeline/ligacao.ts';
import { duplicarSlidesSelecionados, moverSelecaoUmaPosicao } from '../../src/lib/state/operacoesDeSlides.ts';

const timeline = (id = 'tempo') => ({ id, type: 'timeline', data: criarDadosTimeline() });
const slide = (blocks) => ({
  id: 1,
  layout: 'bento',
  number: '01',
  category: 'História',
  footer: '',
  square: false,
  blocks,
  grid: { colunas: [1], linhas: blocks.map(() => 1), areas: blocks.map((block) => [block.id]) },
});

test('timeline: fica disponível no menu de inserção após renderizador e estúdio', () => {
  assert.ok(TIPOS_INSERIVEIS.includes('timeline'));
});

test('timeline: etapas de apresentação são uma por evento, sem fragmentar o conteúdo do bloco', () => {
  const entrada = slide([timeline()]);
  const partes = [0, 1, 2].map((indice) => ({ blockId: 'tempo', part: `evento:${indice}` }));
  for (const text of ['block', 'sentence', 'clause']) {
    for (const block of ['block', 'parts']) {
      assert.deepEqual(
        collectSlideFragments(entrada, { block, text, list: 'item', code: 'line', table: 'cell' }),
        partes,
      );
    }
  }
  // Desligar fragmentação automática do slide suprime as etapas automáticas.
  entrada.autoFragment = false;
  assert.deepEqual(
    collectSlideFragments(entrada, { block: 'parts', text: 'clause', list: 'item', code: 'line', table: 'cell' }),
    [],
  );
});

test('timeline: divisão automática nunca reparte eventos; agrupamento explícito move blocos inteiros', () => {
  const bloco = timeline();
  bloco.data.eventos = Array.from({ length: 40 }, (_, index) => ({
    quando: String(1950 + index),
    titulo: `Evento ${index}`,
  }));
  assert.equal(planejarDivisao(slide([bloco]), { maxItensPorSlide: 1 }).ok, false);
  const entrada = slide([bloco, timeline('tempo-2'), timeline('tempo-3')]);
  const antes = structuredClone(entrada);
  const resultado = planejarDivisao(entrada, { blocosIndependentes: true, maxBlocosPorSlide: 1 });
  assert.equal(resultado.ok, true);
  assert.equal(resultado.tipoDeCorte, 'blocos');
  assert.deepEqual(
    resultado.slides.flatMap((segmento) => segmento.blocks),
    entrada.blocks,
  );
  assert.equal(validarPreviaDivisao(entrada, resultado.slides), true);
  assert.deepEqual(entrada, antes);
  resultado.slides[0].blocks[0].data.eventos[0].titulo = 'Alterado';
  assert.equal(entrada.blocks[0].data.eventos[0].titulo, 'Evento 0');
});

test('timeline: duplicação preserva opções e copia eventos profundamente, inclusive estado vazio', () => {
  for (const eventos of [criarDadosTimeline().eventos, []]) {
    const bloco = timeline();
    bloco.data = {
      eventos,
      orientacao: 'vertical',
      escala: 'proporcional',
      detalhe: false,
      marcador: 'losango',
      revelacao: 'um-a-um',
    };
    const entrada = slide([bloco]);
    const resultado = duplicarBloco(entrada, bloco.id);
    assert.ok(resultado);
    assert.notEqual(resultado.id, bloco.id);
    const copia = resultado.slide.blocks.find((item) => item.id === resultado.id);
    assert.deepEqual(copia.data, bloco.data);
    assert.notEqual(copia.data.eventos, bloco.data.eventos);
    if (eventos.length) {
      copia.data.eventos[0].titulo = 'Alterado';
      assert.notEqual(copia.data.eventos[0].titulo, bloco.data.eventos[0].titulo);
    }
  }
});

test('timeline: ordem, remoção e cópias independentes preservam a ligação original', () => {
  const slides = [1, 2, 3].map((id) => {
    const bloco = timeline();
    bloco.data = { linha: 'historia', eventos: [{ quando: String(id), titulo: String(id) }] };
    return { ...slide([bloco]), id };
  });
  const mapa = (lista) => agruparLinhasTimeline(lista).get('historia');
  assert.deepEqual(
    mapa(slides).eventos.map((e) => e.quando),
    ['1', '2', '3'],
  );
  const meio = localizarTrechoTimeline(mapa(slides), 2, 'tempo');
  assert.equal(meio.trecho.inicio, 1);
  assert.equal(meio.anterior.slideId, 1);
  assert.equal(meio.seguinte.slideId, 3);
  const movidos = moverSelecaoUmaPosicao(slides, [3], -1);
  assert.deepEqual(
    mapa(movidos).trechos.map((t) => t.slideId),
    [1, 3, 2],
  );
  const semMeio = apagarSlide(slides, 1).slides;
  assert.equal(localizarTrechoTimeline(mapa(semMeio), 1, 'tempo').seguinte.slideId, 3);
  const unico = localizarTrechoTimeline(mapa(apagarSlide(semMeio, 1).slides), 1, 'tempo');
  assert.equal(unico.anterior, null);
  assert.equal(unico.seguinte, null);
  for (const resultado of [duplicarSlide(slides, 0), duplicarSlidesSelecionados(slides, [1])]) {
    assert.equal(resultado.slides[1].blocks[0].data.linha, undefined);
    assert.deepEqual(resultado.slides[1].blocks[0].data.eventos, slides[0].blocks[0].data.eventos);
    assert.equal(mapa(resultado.slides).trechos.length, 3);
  }
  const copia = duplicarBloco(slides[0], 'tempo');
  assert.equal(copia.slide.blocks[1].data.linha, undefined);
  assert.equal(slides[0].blocks[0].data.linha, 'historia');
});
