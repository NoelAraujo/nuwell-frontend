import assert from 'node:assert/strict';
import test from 'node:test';
import { blocoPodeSerDividido, dividirBlocoEmPartes } from '../../src/lib/deck/dividirBloco.ts';
import { avaliarEntropiaSlide } from '../../src/lib/deck/entropia/index.ts';

test('dividirBlocoEmPartes quebra bloco texto por parágrafos em 2 slides ou blocos animados', () => {
  const bloco = {
    id: 'paredao',
    type: 'texto',
    data: {
      texto:
        'Primeiro parágrafo explicando o vetor de estado no espaço de Hilbert.\n\nSegundo parágrafo sobre medição projetiva e autovalores.\n\nTerceiro parágrafo sobre decoerência ambiental.',
    },
  };

  assert.equal(blocoPodeSerDividido(bloco), true);

  const paraSlides = dividirBlocoEmPartes(bloco, { modo: 'slides' });
  assert.ok(paraSlides && paraSlides.length === 2);
  assert.equal(paraSlides[0].id, 'paredao');
  assert.equal(paraSlides[1].id, 'paredao-2');

  const animado = dividirBlocoEmPartes(bloco, { modo: 'animado' });
  assert.ok(animado && animado.length === 3);
  assert.deepEqual(
    animado.map((b) => b.id),
    ['paredao', 'paredao-2', 'paredao-3'],
  );

  // Avaliar S-Score: 1 bloco gigante sem fragmentação > blocos quebrados com autoFragment
  const slideOriginal = {
    id: 1,
    layout: 'coluna',
    square: false,
    category: '',
    number: '01',
    footer: '',
    blocks: [bloco],
    grid: { colunas: [1], linhas: [1], areas: [['paredao']] },
  };
  const slideAnimado = {
    ...slideOriginal,
    autoFragment: true,
    blocks: animado,
    grid: { colunas: [1], linhas: [1, 1, 1], areas: [['paredao'], ['paredao-2'], ['paredao-3']] },
  };
  const rAntes = avaliarEntropiaSlide(slideOriginal);
  const rDepois = avaliarEntropiaSlide(slideAnimado);
  assert.ok(
    rDepois.bitsInstantaneos < rAntes.bitsInstantaneos,
    'quebrar em blocos animados deve reduzir carga de pico',
  );
});

test('dividirBlocoEmPartes quebra texto de parágrafo único por frases e retorna null para frase única', () => {
  const duasFrases = {
    id: 't1',
    type: 'texto',
    data: { texto: 'A função de onda evolui de forma unitária. A medição projeta o estado no autoespaço.' },
  };
  const partes = dividirBlocoEmPartes(duasFrases, { modo: 'slides' });
  assert.ok(partes && partes.length === 2);

  const umaFrase = { id: 't2', type: 'texto', data: { texto: 'Frase única curta.' } };
  assert.equal(dividirBlocoEmPartes(umaFrase, { modo: 'slides' }), null);
});

test('dividirBlocoEmPartes quebra lista, equação aligned e código', () => {
  const lista = {
    id: 'l1',
    type: 'lista',
    data: { titulo: 'Passos', itens: ['Passo 1', 'Passo 2', 'Passo 3', 'Passo 4'] },
  };
  const partesLista = dividirBlocoEmPartes(lista, { modo: 'slides' });
  assert.ok(partesLista && partesLista.length === 2);
  assert.equal(partesLista[0].data.titulo, 'Passos');
  assert.equal(partesLista[1].data.titulo, '');

  const eq = {
    id: 'eq1',
    type: 'equacao',
    data: {
      latex: '\\begin{aligned}\na &= 1 \\\\\nb &= 2 \\\\\nc &= 3 \\\\\nd &= 4\n\\end{aligned}',
      legenda: 'Resultado final',
    },
  };
  const partesEq = dividirBlocoEmPartes(eq, { modo: 'slides' });
  assert.ok(partesEq && partesEq.length === 2);
  assert.equal(partesEq[0].data.legenda, '');
  assert.equal(partesEq[1].data.legenda, 'Resultado final');

  const cod = {
    id: 'c1',
    type: 'codigo',
    data: {
      linguagem: 'python',
      titulo: 'ex.py',
      codigo: 'a = 1\nb = 2\n\nc = a + b\nprint(c)\nreturn c',
      linhasDestacadas: [1, 5],
    },
  };
  const partesCod = dividirBlocoEmPartes(cod, { modo: 'slides' });
  assert.ok(partesCod && partesCod.length === 2);
  assert.deepEqual(partesCod[0].data.linhasDestacadas, [1]);
  assert.deepEqual(partesCod[1].data.linhasDestacadas, [2]);
});
