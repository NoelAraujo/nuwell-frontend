// MEMÓRIA: não remover este import. Execute via npm test -- scripts/cena3d-desenho.test.mjs.
// systemd-run limita Node + Vite + Chrome; veja docs/TESTES-E-MEMORIA.md.
import './exigir-limite-memoria.mjs';
import assert from 'node:assert/strict';
import test from 'node:test';
import {
  alcaSob,
  caixaDeArrasto,
  formaDeArrasto,
  itemAcertado,
  itemDeTexto,
  itemSob,
  limitarItem,
  moverItem,
  redimensionarItem,
  simplificarTraco,
  tracoDeMao,
} from '../src/lib/block-studio/cena3d/desenho/gestos.ts';
import {
  acrescentarItem,
  duplicarItem,
  excluirItem,
  mudarItem,
  reordenarItem,
} from '../src/lib/block-studio/cena3d/desenho/itens.ts';
import { ESQUEMA_DADOS_CENA3D } from '../src/lib/blocos/cena3d/esquema.ts';
import { conferir } from '../src/lib/blocos/conferirEsquema.ts';

const retangulo = (extra = {}) => ({ tipo: 'retangulo', x: 100, y: 100, w: 80, h: 40, cor: '#112233', ...extra });
const valido = (itens) =>
  conferir(
    { pecas: [{ id: 'p1', peca: 'for-camada', x: 0, y: 0, desenho: itens }], marcas: [], etapas: [] },
    ESQUEMA_DADOS_CENA3D.properties.montagem,
    'montagem',
  );

test('arrastar de qualquer canto gera a mesma caixa; Shift faz um quadrado', () => {
  assert.deepEqual(caixaDeArrasto({ x: 50, y: 60 }, { x: 10, y: 20 }), { x: 10, y: 20, w: 40, h: 40 });
  assert.deepEqual(caixaDeArrasto({ x: 10, y: 10 }, { x: 70, y: 30 }, true), { x: 10, y: 10, w: 60, h: 60 });
  assert.deepEqual(caixaDeArrasto({ x: 70, y: 30 }, { x: 10, y: 10 }, true), { x: 10, y: -30, w: 60, h: 60 });
});

test('um clique sem arrasto cria uma forma de tamanho padrão centrada no ponto', () => {
  const forma = formaDeArrasto('elipse', { x: 200, y: 200 }, { x: 201, y: 200 }, '#ff5927');
  assert.deepEqual([forma.x, forma.y, forma.w, forma.h], [160, 160, 80, 80]);
  assert.equal(forma.tipo, 'elipse');
});

test('as quatro alças mantêm o canto oposto parado e nunca invertem a caixa', () => {
  const item = retangulo();
  const se = redimensionarItem(item, 'se', { x: 220, y: 200 });
  assert.deepEqual([se.x, se.y, se.w, se.h], [100, 100, 120, 100]);
  const no = redimensionarItem(item, 'no', { x: 60, y: 80 });
  assert.deepEqual([no.x, no.y, no.w, no.h], [60, 80, 120, 60]);
  const ne = redimensionarItem(item, 'ne', { x: 200, y: 60 });
  assert.deepEqual([ne.x, ne.y, ne.w, ne.h], [100, 60, 100, 80]);
  const so = redimensionarItem(item, 'so', { x: 40, y: 200 });
  assert.deepEqual([so.x, so.y, so.w, so.h], [40, 100, 140, 100]);
  const virado = redimensionarItem(item, 'se', { x: 50, y: 50 });
  assert.ok(virado.w >= 4 && virado.h >= 4, 'passou do canto oposto: para no mínimo');
  assert.equal(virado.x, 100);
});

test('Shift ao redimensionar mantém a proporção, de qualquer alça', () => {
  const item = retangulo({ w: 80, h: 40 });
  const maior = redimensionarItem(item, 'se', { x: 260, y: 150 }, true);
  assert.equal(maior.w / maior.h, 2);
  const noCantoDeCima = redimensionarItem(item, 'no', { x: 20, y: 90 }, true);
  assert.equal(noCantoDeCima.w / noCantoDeCima.h, 2);
  assert.equal(noCantoDeCima.x + noCantoDeCima.w, 180);
  assert.equal(noCantoDeCima.y + noCantoDeCima.h, 140);
});

test('mover deixa o item dentro da folha', () => {
  const movido = moverItem(retangulo(), 500, -500);
  assert.deepEqual([movido.x, movido.y], [320, 0]);
  assert.deepEqual([moverItem(retangulo(), 5, 7).x, moverItem(retangulo(), 5, 7).y], [105, 107]);
});

test('o traço à mão livre é simplificado, tem até 400 pontos e 3 casas', () => {
  const reta = Array.from({ length: 200 }, (_, i) => ({ x: i, y: 50 + (i % 2) * 0.3 }));
  assert.equal(simplificarTraco(reta, 1.5).length, 2, 'uma reta com tremor vira dois pontos');
  const espiral = Array.from({ length: 3000 }, (_, i) => ({
    x: 200 + (i / 20) * Math.cos(i / 9),
    y: 200 + (i / 20) * Math.sin(i / 9),
  }));
  const traco = tracoDeMao(espiral, '#293146');
  assert.ok(traco.pontos.length <= 800, `${traco.pontos.length / 2} pontos`);
  assert.ok(traco.pontos.length >= 40, 'a curva continua reconhecível');
  assert.ok(traco.pontos.every((p) => p >= 0 && p <= 1 && Math.abs(p * 1000 - Math.round(p * 1000)) < 1e-9));
  assert.equal(valido([traco]), null, 'cabe no esquema do bloco');
});

test('um ponto só vira uma bolinha com caixa mínima', () => {
  const ponto = tracoDeMao([{ x: 30, y: 40 }], '#000000');
  assert.ok(ponto.w >= 1 && ponto.h >= 1);
  assert.equal(valido([ponto]), null);
});

test('limitarItem respeita os limites do esquema', () => {
  const item = limitarItem({
    ...retangulo({ x: 5000, y: -5000, w: 9999, h: 0, cor: 'vermelho', opacidade: 300, organico: -4, suave: 99 }),
    texto: 'a'.repeat(300),
  });
  assert.equal(valido([item]), null);
  assert.equal(item.cor, '#6842e9');
  assert.equal(item.texto.length, 120);
  assert.ok(!('pontos' in item));
});

test('o texto mede a largura pela quantidade de letras', () => {
  const curto = itemDeTexto({ x: 10, y: 50 }, 'a', '#000000');
  const longo = itemDeTexto({ x: 10, y: 50 }, 'um texto bem maior', '#000000');
  assert.ok(longo.w > curto.w);
  assert.equal(longo.y + longo.h / 2, 50, 'o ponto clicado fica no meio da linha');
  assert.equal(valido([longo]), null);
});

test('clicar escolhe o item da frente; elipse e triângulo respeitam o contorno', () => {
  const fundo = retangulo({ x: 0, y: 0, w: 300, h: 300 });
  const frente = { tipo: 'elipse', x: 100, y: 100, w: 100, h: 100, cor: '#000000' };
  assert.equal(itemSob([fundo, frente], { x: 150, y: 150 }), 1);
  assert.equal(itemSob([fundo, frente], { x: 5, y: 5 }), 0);
  assert.equal(itemSob([fundo, frente], { x: 102, y: 102 }), 0, 'o canto da caixa da elipse é vazio');
  assert.equal(itemSob([fundo], { x: 350, y: 350 }), -1);
  const triangulo = { tipo: 'triangulo', x: 0, y: 0, w: 100, h: 100, cor: '#000000' };
  assert.ok(itemAcertado(triangulo, { x: 50, y: 70 }));
  assert.ok(!itemAcertado(triangulo, { x: 5, y: 5 }, 0));
});

test('o traço é escolhido perto da linha, não pela caixa', () => {
  const traco = tracoDeMao(
    [
      { x: 10, y: 10 },
      { x: 110, y: 110 },
    ],
    '#000000',
  );
  assert.equal(itemSob([traco], { x: 60, y: 61 }), 0);
  assert.equal(itemSob([traco], { x: 100, y: 15 }, 2), -1);
});

test('as alças ficam nos quatro cantos da caixa', () => {
  const item = retangulo();
  assert.equal(alcaSob(item, { x: 101, y: 99 }, 6), 'no');
  assert.equal(alcaSob(item, { x: 181, y: 141 }, 6), 'se');
  assert.equal(alcaSob(item, { x: 140, y: 120 }, 6), null);
});

test('a lista respeita o limite de 80 itens, duplica, exclui e reordena', () => {
  let itens = [];
  for (let i = 0; i < 80; i++) itens = acrescentarItem(itens, retangulo({ x: i })).itens;
  assert.equal(itens.length, 80);
  assert.equal(acrescentarItem(itens, retangulo()).itens, itens, 'o 81º não entra');
  assert.equal(duplicarItem(itens, 0).itens, itens);
  const tres = [retangulo({ x: 1 }), retangulo({ x: 2 }), retangulo({ x: 3 })];
  const copia = duplicarItem(tres, 0);
  assert.deepEqual([copia.indice, copia.itens.length, copia.itens[3].x], [3, 4, 16]);
  assert.deepEqual(excluirItem(tres, 1).itens.map((i) => i.x), [1, 3]);
  const frente = reordenarItem(tres, 0, 'frente');
  assert.deepEqual([frente.indice, frente.itens.map((i) => i.x)], [2, [2, 3, 1]]);
  const tras = reordenarItem(tres, 2, 'tras');
  assert.deepEqual([tras.indice, tras.itens.map((i) => i.x)], [0, [3, 1, 2]]);
  assert.equal(reordenarItem(tres, 2, 'frente').itens, tres, 'já está na frente');
});

test('mudarItem limita o campo e não toca nos outros itens', () => {
  const itens = [retangulo(), retangulo({ x: 5 })];
  const mudado = mudarItem(itens, 0, { opacidade: 400, cor: '#abc' });
  assert.equal(mudado[0].opacidade, 100);
  assert.equal(mudado[0].cor, '#abc');
  assert.equal(mudado[1], itens[1]);
  assert.equal(mudarItem(itens, 7, { cor: '#000' }), itens);
});
