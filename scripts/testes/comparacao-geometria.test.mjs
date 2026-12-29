// MEMÓRIA: não remover este import. Use npm test -- scripts/comparacao-geometria.test.mjs;
// systemd-run limita toda a árvore a 4 GiB, sem swap. Ver docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { criarDadosComparacao } from '../../src/lib/blocos/comparacao/modelo.ts';
import {
  enquadrarImagemComparacao,
  pontoDaImagemNoQuadro,
  pontoDoQuadroNaImagem,
  anotacaoComparacaoVisivel,
  recorteInicialComparacao,
  caixaRotuloComparacao,
  fimConectorComparacao,
  percentualComparacao,
  organizarRotulosComparacao,
} from '../../src/lib/blocos/comparacao/geometria.ts';
const transformacao = (extra) => ({ ...criarDadosComparacao().inicial.transformacao, ...extra });
test('conter centraliza a imagem sem esticar; cobrir recorta preservando proporção', () => {
  assert.deepEqual(
    enquadrarImagemComparacao({ largura: 200, altura: 100 }, { largura: 400, altura: 400 }, transformacao()),
    { x: 0, y: 100, largura: 400, altura: 200 },
  );
  assert.deepEqual(
    enquadrarImagemComparacao(
      { largura: 200, altura: 100 },
      { largura: 400, altura: 400 },
      transformacao({ encaixe: 'cobrir' }),
    ),
    { x: -200, y: 0, largura: 800, altura: 400 },
  );
});
test('ampliação e deslocamento são relativos ao centro e ao quadro, não à imagem', () => {
  const rect = enquadrarImagemComparacao(
    { largura: 200, altura: 100 },
    { largura: 400, altura: 200 },
    transformacao({ ampliacao: 2, deslocamento: { x: 0.25, y: -0.25 } }),
  );
  assert.deepEqual(rect, { x: -100, y: -150, largura: 800, altura: 400 });
});
test('transformação/inversa conservam os pontos em diferentes quadros, encaixes, ampliações e deslocamentos', () => {
  const size = [
    { largura: 900, altura: 100 },
    { largura: 100, altura: 900 },
    { largura: 400, altura: 400 },
  ];
  for (const quadro of size)
    for (const imagem of size)
      for (const encaixe of ['conter', 'cobrir'])
        for (const ampliacao of [0.5, 1, 2.5])
          for (const x of [-0.5, 0, 0.5])
            for (const ponto of [
              { x: 0, y: 0 },
              { x: 0.3, y: 0.7 },
              { x: 1, y: 1 },
            ]) {
              const rect = enquadrarImagemComparacao(
                imagem,
                quadro,
                transformacao({ encaixe, ampliacao, deslocamento: { x, y: -x } }),
              );
              const reverse = pontoDoQuadroNaImagem(pontoDaImagemNoQuadro(ponto, rect), rect);
              assert.ok(Math.abs(reverse.x - ponto.x) < 1e-10);
              assert.ok(Math.abs(reverse.y - ponto.y) < 1e-10);
              assert.ok(Math.abs(rect.largura / rect.altura - imagem.largura / imagem.altura) < 1e-10);
            }
});
test('sem tamanho disponível não calcula uma imagem com NaN ou infinito', () => {
  for (const bad of [
    { largura: 0, altura: 1 },
    { largura: 1, altura: NaN },
    { largura: Infinity, altura: 1 },
  ])
    assert.equal(enquadrarImagemComparacao(bad, { largura: 400, altura: 200 }, transformacao()), null);
});
test('divisão e visibilidade usam o mesmo eixo e atribuem a fronteira à camada revelada', () => {
  const quadro = { largura: 400, altura: 200 };
  for (const direcao of ['vertical', 'horizontal']) {
    const centro = { x: 200, y: 100 };
    assert.equal(anotacaoComparacaoVisivel(centro, quadro, 'inicial', direcao, 50), false);
    assert.equal(anotacaoComparacaoVisivel(centro, quadro, 'revelada', direcao, 50), true);
    assert.equal(anotacaoComparacaoVisivel({ x: -1, y: 20 }, quadro, 'inicial', direcao, 100), false);
    assert.equal(anotacaoComparacaoVisivel({ x: 200, y: 201 }, quadro, 'revelada', direcao, 0), false);
    assert.equal(anotacaoComparacaoVisivel({ x: NaN, y: 20 }, quadro, 'revelada', direcao, 0), false);
  }
  assert.equal(recorteInicialComparacao('vertical', 25), 'inset(0 75% 0 0)');
  assert.equal(recorteInicialComparacao('horizontal', 25), 'inset(0 0 75% 0)');
});
test('caixas permanecem dentro do quadro sem alterar a posição persistida e conectores terminam na borda', () => {
  const caixa = { x: 1, y: 0 },
    before = { ...caixa };
  const rect = caixaRotuloComparacao(caixa, { largura: 400, altura: 200 }, { largura: 120, altura: 40 });
  assert.deepEqual(rect, { x: 280, y: 0, largura: 120, altura: 40 });
  assert.deepEqual(caixa, before);
  assert.deepEqual(fimConectorComparacao({ x: 200, y: 60 }, rect), { x: 280, y: 40 });
  assert.deepEqual(caixaRotuloComparacao(caixa, { largura: 30, altura: 10 }, { largura: 120, altura: 40 }), {
    x: 0,
    y: 0,
    largura: 30,
    altura: 10,
  });
});
test('percentual da prévia é finito e limitado sem gravar o estado transitório', () => {
  assert.equal(percentualComparacao(-1), 0);
  assert.equal(percentualComparacao(110), 100);
  assert.equal(percentualComparacao(NaN), 50);
  assert.equal(percentualComparacao(Infinity), 50);
});

test('extremos mostram só a camada integral, inclusive pontos na borda do quadro', () => {
  for (const direcao of ['vertical', 'horizontal'])
    for (const posicao of [0, 100])
      for (const ponto of [
        { x: 0, y: 0 },
        { x: 400, y: 200 },
      ])
        for (const camada of ['inicial', 'revelada'])
          assert.equal(
            anotacaoComparacaoVisivel(ponto, { largura: 400, altura: 200 }, camada, direcao, posicao),
            camada === (posicao === 0 ? 'revelada' : 'inicial'),
          );
});

test('rótulos em célula estreita se separam verticalmente sem alterar caixas persistidas', () => {
  const input = [
    { id: 'a', caixa: { x: 0, y: 150, largura: 124, altura: 40 } },
    { id: 'b', caixa: { x: 105, y: 150, largura: 130, altura: 40 } },
  ];
  const before = structuredClone(input);
  const result = organizarRotulosComparacao(input, { largura: 235, altura: 400 });
  assert.deepEqual(input, before);
  assert.equal(result[0].caixa.y, 150);
  assert.ok(Math.abs(result[1].caixa.y - 150) >= 44);
  assert.ok(result.every((r) => !r.sobreposto));
  const impossible = organizarRotulosComparacao(
    input.map((r) => ({ ...r, caixa: { ...r.caixa, y: 0 } })),
    { largura: 235, altura: 40 },
  );
  assert.equal(impossible[1].sobreposto, true);
});
