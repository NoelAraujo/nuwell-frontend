// AVISO DE MEMÓRIA: rode via `npm test -- scripts/grafico-limites.test.mjs` (limitador cgroup de 4 GiB).
import '../exigir-limite-memoria.mjs';
import '../lib/registrar-runas.mjs';
import assert from 'node:assert/strict';
import test from 'node:test';

const { gerarGraficoTabelaSvg } = await import('../../src/lib/blocos/tabela/grafico.ts');

const gerar = (grafico) =>
  gerarGraficoTabelaSvg({
    cabecalhos: ['Nome', 'Valor'],
    linhas: [
      ['a', '10'],
      ['b', '90'],
      ['c', '20'],
    ],
    grafico: { ativo: true, series: [1], ...grafico },
    colunasNumericas: [1],
    parseNumero: Number,
  }).svg;

const numeros = (svg, regex) => [...svg.matchAll(regex)].map((m) => m.slice(1).map(Number));

test('barras verticais respeitam os limites do eixo', () => {
  for (const limites of [{ eixoYMin: 50 }, { eixoYMax: 50 }, { eixoYMin: 80, eixoYMax: 20 }]) {
    const barras = numeros(
      gerar({ tipo: 'barras', ...limites }),
      /<rect x="[\d.]+" y="(-?[\d.]+)" width="[\d.]+" height="([\d.]+)"/g,
    );
    assert.equal(barras.length, 3);
    for (const [y, altura] of barras) assert.ok(y >= 17.9 && y + altura <= 282.1, `${y} ${altura}`);
  }
  const cortadas = numeros(gerar({ tipo: 'barras', eixoYMin: 50 }), /height="([\d.]+)" rx="2.5"/g).flat();
  assert.equal(cortadas[0], 0);
  assert.ok(cortadas[1] > 0);
});

test('linhas e pontos não saem do plot', () => {
  const svg = gerar({ tipo: 'linhas', eixoYMax: 50 });
  assert.equal(numeros(svg, /<circle cx="[\d.]+" cy="(-?[\d.]+)"/g).length, 2);
  const polilinhas = [...svg.matchAll(/<polyline points="([^"]+)"/g)].map((m) => m[1]);
  assert.equal(polilinhas.length, 2);
  for (const ponto of polilinhas.join(' ').split(' ')) assert.ok(Number(ponto.split(',')[1]) >= 17.9, ponto);
});

test('barras horizontais desenham referência, sufixo e limites', () => {
  const svg = gerar({
    tipo: 'barras-horizontais',
    mostrarValores: true,
    sufixoValor: '%',
    eixoYMax: 50,
    linhasReferencia: [{ valor: 30, rotulo: 'META' }],
  });
  assert.match(svg, /META/);
  assert.match(svg, /90%/);
  for (const [x, largura] of numeros(svg, /<rect x="([\d.]+)" y="[\d.]+" width="([\d.]+)"/g))
    assert.ok(x + largura <= 560, `${x} ${largura}`);
});

test('números seguem o idioma pedido, com pt-BR por padrão', () => {
  const params = {
    cabecalhos: ['Nome', 'Valor'],
    linhas: [['a', '2.5']],
    grafico: { ativo: true, series: [1], tipo: 'barras', mostrarValores: true },
    colunasNumericas: [1],
    parseNumero: Number,
  };
  assert.match(gerarGraficoTabelaSvg(params).svg, />2,5</);
  assert.match(gerarGraficoTabelaSvg({ ...params, locale: 'en-US' }).svg, />2\.5</);
});
