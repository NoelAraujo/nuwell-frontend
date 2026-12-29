// MEMÓRIA: não remover este import. Execute via npm test -- scripts/cena3d-matematica.test.mjs.
// systemd-run limita Node + Vite + Chrome; veja docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
import assert from 'node:assert/strict';
import test from 'node:test';
import matematica from '../../src/lib/cenas3d/catalog/matematica.js';
import { compilar } from '../../src/lib/cenas3d/catalog/matematica/expressao.js';
import { fontesTikz, guardarLeituraTikz, leituraTikz, usarLeitorTikz } from '../../src/lib/cenas3d/tikz.js';
import { registrar } from '../../src/lib/cenas3d/catalog/registro.js';
import { compilarTikzPreparadoSincrono } from '../../src/lib/tikz/proprio/compilador.ts';
import { carregarNucleoTikz } from '../../src/lib/tikz/proprio/nucleo.ts';
import { prepareTikzSource } from '../../src/lib/tikz/source.ts';
import { lerGrafico } from '../../src/lib/cenas3d/catalog/matematica/leitorGrafico.js';

const pecas = new Map(matematica.groups.flatMap((g) => g.parts).map((p) => [p.id, p]));
/** Leituras da peça com os padrões e as mudanças dadas, por nome. */
function leituras(id, mudancas = {}) {
  const peca = pecas.get(id);
  const valores = Object.fromEntries(peca.params.map((p) => [p.key, p.value]));
  return Object.fromEntries(peca.readings({ ...valores, ...mudancas }));
}
const calcular = (texto, valores = {}) => compilar(texto, Object.keys(valores))(valores);

test('fórmulas: precedência, produto implícito, vírgula decimal e funções em português', () => {
  for (const [texto, valores, esperado] of [
    ['10*t - 4.9*t^2', { t: 2 }, 0.4],
    ['-x^2', { x: 3 }, -9],
    ['2^3^2', {}, 512],
    ['2t', { t: 5 }, 10],
    ['3 sen(pi/2)', {}, 3],
    ['0,5*x', { x: 4 }, 2],
    ['raiz(x**2 + y**2)', { x: 3, y: 4 }, 5],
    ['(x + 1)(x - 1)', { x: 3 }, 8],
    ['2^-1', {}, 0.5],
    ['ln(e)', {}, 1],
    ['8/4/2', {}, 1],
    ['5 − 2 − 1', {}, 2],
  ])
    assert.ok(Math.abs(calcular(texto, valores) - esperado) < 1e-9, `${texto} = ${calcular(texto, valores)}`);
});

test('fórmulas: texto inválido é recusado com explicação e nunca executado', () => {
  for (const texto of [
    '',
    'x +',
    '(x',
    'x)',
    'sen x',
    'foo(x)',
    'x; y',
    'globalThis',
    'constructor',
    'x.constructor',
    'alert(1)',
    '__proto__',
    '1'.repeat(500),
  ])
    assert.throws(() => compilar(texto, ['x']), /\p{L}{3}/u, texto);
});

test('trajetória: posição, velocidade e aceleração conferem com a solução exata', () => {
  assert.deepEqual(leituras('mat-trajetoria', { andamento: 50 }), {
    Instante: '1 s',
    Posição: '(10; 0; 5,1) m',
    Velocidade: '10 m/s',
    Aceleração: '9,8 m/s²',
    'Caminho percorrido no total': leituras('mat-trajetoria')['Caminho percorrido no total'],
  });
  assert.equal(leituras('mat-trajetoria', { andamento: 0 }).Velocidade, '14,1 m/s');
  assert.equal(leituras('mat-trajetoria', { andamento: 100 }).Velocidade, '13,9 m/s');
  const helice = { x: '2*cos(t)', y: '2*sen(t)', z: '0.3*t', t1: 12.6 };
  assert.equal(leituras('mat-trajetoria', helice).Velocidade, '2,02 m/s');
  assert.equal(leituras('mat-trajetoria', helice).Aceleração, '2 m/s²');
});

test('trajetória em TikZ: curva inteira, rapidez constante e aceleração centrípeta', async () => {
  const pista = String.raw`\draw (0,0) -- (6,0) arc (-90:90:2) -- (0,4); \draw (0,0) -- (0,4); \node at (6,2) {C};`;
  const valores = { origem: 'tikz', tikz: pista, emPe: false, t1: 9.14 };
  assert.equal(leituras('mat-trajetoria', valores).TikZ, 'Lendo o TikZ…');

  const nucleo = await carregarNucleoTikz();
  usarLeitorTikz((fonte) => compilarTikzPreparadoSincrono(prepareTikzSource(fonte), nucleo).figura);
  const reta = leituras('mat-trajetoria', { ...valores, andamento: 16 });
  assert.equal(reta['Comprimento da curva 1 de 2'], '18,3 m', 'o arco e as duas retas são uma curva só');
  assert.equal(reta.Velocidade, '2 m/s');
  assert.equal(reta.Aceleração, '0 m/s²');
  const curva = leituras('mat-trajetoria', { ...valores, andamento: 50 });
  assert.equal(curva.Posição, '(8; 2; 0) m');
  assert.equal(curva.Velocidade, '2 m/s');
  assert.equal(curva.Aceleração, '2 m/s²');
  // Desenho sem z: em pé, o y do papel vira altura.
  assert.equal(leituras('mat-trajetoria', { ...valores, emPe: true, andamento: 50 }).Posição, '(8; 0; 2) m');
  // A curva pedida além da última é a última.
  assert.ok(leituras('mat-trajetoria', { ...valores, curva: 9 })['Comprimento da curva 2 de 2']);

  const tamanho = (corpo) => leituraTikz(corpo).desenho.curvas.map((c) => c.pontos.length > 1);
  assert.deepEqual(tamanho(String.raw`\draw (0,0) -- (1,0) plot[domain=1:3] (\x,{\x*\x-1}) -- (4,0);`), [true]);
  assert.deepEqual(tamanho(String.raw`\draw (0,0) -- (1,0); \draw (1,0) -- (2,0);`), [true, true]);
});

test('TikZ: só entra na lista de leitura quando a peça o mostra', () => {
  registrar(matematica);
  const peca = (params) => ({ id: 'a', fixture: 'mat-trajetoria', params });
  assert.deepEqual(fontesTikz({ objetos: [peca({})], etapas: [] }), [], 'por fórmulas não baixa o compilador');
  const etapas = [{ params: { a: { origem: 'tikz', tikz: 'B' } } }, {}];
  assert.deepEqual(fontesTikz({ objetos: [peca({ origem: 'tikz', tikz: 'A' })], etapas }), ['A', 'B']);
  guardarLeituraTikz('com erro', { erro: 'Falta um ponto e vírgula.' });
  assert.equal(leituras('mat-trajetoria', { origem: 'tikz', tikz: 'com erro' }).TikZ, 'Falta um ponto e vírgula.');
});

test('superfície: valor e derivadas no ponto conferem com a solução exata', () => {
  const sela = leituras('mat-superficie', { x0: 1, y0: -0.5 });
  assert.equal(sela['∂f/∂x'], '2');
  assert.equal(sela['∂f/∂y'], '1');
  assert.equal(sela['|∇f|'], '2,24');
  assert.equal(leituras('mat-superficie', { x0: 0 })['|∇f|'], '0');
});

test('terreno: água mais alta alaga mais e, no nível máximo, tudo', () => {
  const area = (agua) => parseFloat(leituras('mat-terreno', { agua })['Área alagada'].replace(',', '.'));
  const medidas = [0, 20, 40, 100].map(area);
  assert.equal(medidas[0], 0);
  assert.ok(medidas[1] < medidas[2] && medidas[2] < 100, String(medidas));
  assert.equal(medidas[3], 100);
});

test('erro de escrita aparece nas leituras, sem lançar exceção', () => {
  assert.match(leituras('mat-trajetoria', { x: '10*q' }).Fórmula, /x\(t\).*q/);
  assert.match(leituras('mat-trajetoria', { t0: 5, t1: 2 }).Fórmula, /fim/i);
  assert.match(leituras('mat-trajetoria', { z: '1/t' }).Fórmula, /finito/);
  assert.match(leituras('mat-superficie', { formula: 'x +' }).Fórmula, /incompleta/);
  assert.match(leituras('mat-superficie', { formula: 'sqrt(-1)' }).Fórmula, /valor/);
  assert.ok(leituras('mat-grafico', { codigo: 'nada aqui' }).Código);
});

test('gráfico por código: lê Python e Julia das cenas prontas', () => {
  assert.equal(leituras('mat-grafico').Séries, 'superfície');
  assert.equal(leituras('mat-grafico')['Valores lidos'], '3.600');
  const cena = matematica.scenes.find((c) => c.id === 'mat-cena-codigo');
  const codigos = [];
  cena.build({ part: () => 'a', pin() {}, step: (_n, _v, mudancas) => codigos.push(mudancas[0]?.[1].codigo) });
  const tipos = codigos.slice(1).map((c) => lerGrafico(c).series.map((s) => s.kind));
  assert.deepEqual(tipos, [['points'], ['line', 'points']]);
});
