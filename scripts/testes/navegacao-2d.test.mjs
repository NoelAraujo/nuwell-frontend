import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  construirMapa2D,
  moverHorizontal,
  moverLinear,
  moverVertical,
  posicao2D,
} from '../../src/lib/presentation/navegacao2d.ts';
import { converterRevealHtml } from '../../src/lib/importacao/revealHtml.ts';
import { abrir, paraNDJSON } from '../../src/lib/deck/ndjson.ts';

describe('navegacao2d e sub-slides verticais (Reveal.js)', () => {
  it('agrupa sub-slides sob a coluna anterior e calcula coordenadas H.V', () => {
    const slides = [
      { subslide: false }, // 0 -> 1
      { subslide: false }, // 1 -> 2.1
      { subslide: true }, // 2 -> 2.2
      { subslide: true }, // 3 -> 2.3
      { subslide: false }, // 4 -> 3
    ];
    const mapa = construirMapa2D(slides);
    assert.equal(mapa.temSubslides, true);
    assert.deepEqual(mapa.colunas, [[0], [1, 2, 3], [4]]);

    assert.equal(posicao2D(mapa, 0).rotulo, '1');
    assert.equal(posicao2D(mapa, 1).rotulo, '2.1');
    assert.equal(posicao2D(mapa, 2).rotulo, '2.2');
    assert.equal(posicao2D(mapa, 3).rotulo, '2.3');
    assert.equal(posicao2D(mapa, 4).rotulo, '3');

    // Horizontal salta entre colunas, sempre entrando no topo (row = 0)
    assert.equal(moverHorizontal(mapa, 0, 1), 1);
    assert.equal(moverHorizontal(mapa, 2, 1), 4);
    assert.equal(moverHorizontal(mapa, 2, -1), 0);

    // Vertical navega dentro da coluna atual
    assert.equal(moverVertical(mapa, 1, 1), 2);
    assert.equal(moverVertical(mapa, 2, 1), 3);
    assert.equal(moverVertical(mapa, 3, 1), 3);
    assert.equal(moverVertical(mapa, 2, -1), 1);

    // Linear percorre todos
    assert.equal(moverLinear(slides.length, 1, 1), 2);
  });

  it('importa <section> aninhadas do Reveal.js marcando subslide=true nos filhos 2..N e preserva no NDJSON v3', () => {
    const html = `
      <div class="reveal"><div class="slides">
        <section><h1>Capa</h1></section>
        <section>
          <section><h2>Tópico A</h2></section>
          <section><p>Detalhe vertical 1</p></section>
          <section><p>Detalhe vertical 2</p></section>
        </section>
        <section><h2>Conclusão</h2></section>
      </div></div>
    `;
    const res = converterRevealHtml(html, 'aula.reveal.html');
    assert.equal(res.deck.slides.length, 5);
    assert.equal(Boolean(res.deck.slides[0]?.subslide), false);
    assert.equal(Boolean(res.deck.slides[1]?.subslide), false);
    assert.equal(res.deck.slides[2]?.subslide, true);
    assert.equal(res.deck.slides[3]?.subslide, true);
    assert.equal(Boolean(res.deck.slides[4]?.subslide), false);

    // Round-trip NDJSON v3
    const ndjson = paraNDJSON({ titulo: res.deck.titulo, slides: res.deck.slides });
    const reaberto = abrir(ndjson);
    assert.equal(reaberto.ok, true);
    if (reaberto.ok) {
      assert.equal(reaberto.deck.slides[2]?.subslide, true);
      assert.equal(reaberto.deck.slides[3]?.subslide, true);
      assert.equal(reaberto.deck.slides[4]?.subslide, undefined);
    }
  });
});
