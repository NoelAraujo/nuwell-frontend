// MEMÓRIA: não remover este import. Execute via npm test -- scripts/testes/conferencia-sympy.test.mjs.
// systemd-run limita Node + Vite + Chrome; veja docs/guias/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { abrir, idDeSlide, paraNDJSON } from '../../src/lib/deck/ndjson.ts';
import {
  chaveDaEquacao,
  compactarConferencia,
  extrair,
  fontesDaEquacao,
  idDeSlideDoNumero,
  impressaoDaEquacao,
  instantaneo,
  lerConferenciaSalva,
  mapaDeImpressoes,
} from '../../src/lib/harness/conferenciaSympy.ts';

const aligned = (linhas) => '\\begin{aligned}' + linhas.join('\\\\') + '\\end{aligned}';
const alignStar = (linhas) => '\\begin{align*}' + linhas.join('\\\\') + '\\end{align*}';

function deck(slides) {
  const linhas = [JSON.stringify({ f: 'nuwell/deck/1', v: 3, t: 'Teste' })];
  slides.forEach((blocos, i) => {
    linhas.push(
      JSON.stringify({ i: 's' + String(i + 1).padStart(7, '0'), T: 'slide', d: {}, g: { colunas: [1], linhas: [1], areas: [] } }),
    );
    for (const bloco of blocos) {
      linhas.push(JSON.stringify({ i: bloco.id, T: 'equacao', d: bloco.d }));
    }
  });
  return linhas.join('\n');
}

function itensDe(latex, deducao) {
  const d = { latex };
  if (deducao) d.deducao = deducao;
  const ndjson = deck([[{ id: 'eq', d }]]);
  return extrair(ndjson, new Map()).itens;
}

test('id de slide do editor coincide com o do NDJSON', () => {
  for (const id of [1, 7, 123, 9999999]) assert.equal(idDeSlideDoNumero(id), idDeSlide(id));
});

test('extrai igualdades simples do aligned e do align*', () => {
  const itens = itensDe(aligned(['x + x &= 2x', 'y &= y']));
  assert.equal(itens.length, 2);
  assert.deepEqual(itens[0].lados, ['(x+x)', '(2*x)']);
  assert.equal(itens[0].estado, 'não verificado');
  assert.deepEqual(itens[1].lados, ['y', 'y']);
  const star = itensDe(alignStar(['a &= b']));
  assert.deepEqual(star[0].lados, ['a', 'b']);
});

test('normaliza frações, números decimais e potências', () => {
  const itens = itensDe('\\frac{0{,}109 - 0{,}013}{0{,}10}=0{,}96');
  assert.equal(itens[0].lados[1], '(24/25)');
  assert.ok(itens[0].lados[0].includes('109/1000'));
  assert.ok(itens[0].lados[0].includes('13/1000'));
  assert.ok(itens[0].lados[0].includes('1/10'));
  const id = itensDe('(x+1)^{2}=x^{2}+2x+1');
  assert.equal(id.length, 1);
  assert.ok(id[0].lados[0].includes('**'));
  const neg = itensDe('x^{-1}x^{2}=x');
  assert.equal(neg.length, 1);
  assert.ok(neg[0].lados[0].includes('**'));
});

test('entradas fora da gramática não viram resultado', () => {
  for (const latex of [
    '\\vec r(t) = (x(t), y(t), z(t))',
    '\\sqrt{x^{2}}=x',
    '\\sin(x)=0',
    'x = 1 \\approx 1',
    '\\frac{\\mathrm d\\vec v}{\\mathrm dt}=0',
    '\\frac{dy}{dt}=0',
    'd^{2} y = d^{2} y',
  ]) {
    const itens = itensDe(latex);
    assert.equal(itens.length, 1, latex);
    assert.deepEqual(itens[0].lados, ['', '']);
    assert.equal(itens[0].estado, 'não verificado');
    assert.ok(itens[0].motivo);
  }
});

test('colunas independentes e afirmações separadas não viram cadeia falsa', () => {
  const itens = itensDe('\\begin{aligned}1&=1&2&=2\\end{aligned}');
  assert.equal(itens.length, 1);
  assert.deepEqual(itens[0].lados, ['', '']);
  assert.equal(itens[0].estado, 'não verificado');
  const cond = itensDe(aligned(['X&=y,\\qquad Z=v^2']));
  assert.equal(cond.length, 1);
  assert.deepEqual(cond[0].lados, ['', '']);
  const implies = itensDe(aligned(['a=b \\Rightarrow c=d']));
  assert.equal(implies.length, 1);
  assert.deepEqual(implies[0].lados, ['', '']);
});

test('cadeia verdadeira é verificada par a par', () => {
  const itens = itensDe('a = b = c');
  assert.equal(itens.length, 2);
  assert.deepEqual(itens.map((i) => i.lados), [['a', 'b'], ['b', 'c']]);
});

test('dedução ativa usa os passos, ignora d.latex e só lê conta no modo conta', () => {
  const deducao = {
    ativo: true,
    modo: 'conta',
    passos: [
      { latex: 'x = y', conta: ['x = y'] },
      { latex: 'z = w', regras: [{ latex: 'z = w' }] },
    ],
  };
  const d = { latex: 'NAO = USE', deducao };
  assert.deepEqual(fontesDaEquacao(d), ['x = y', 'x = y', 'z = w', 'z = w']);
  const inativa = { latex: 'p = q', deducao: { ativo: false, modo: 'conta', passos: [{ latex: 'NAO = USE' }] } };
  assert.deepEqual(fontesDaEquacao(inativa), ['p = q']);
  const anota = { deducao: { ativo: true, modo: 'anota', passos: [{ latex: 'a = b', conta: ['NAO = USE'] }] } };
  assert.deepEqual(fontesDaEquacao(anota), ['a = b']);
});

test('deduplica linhas repetidas dentro do mesmo bloco', () => {
  const deducao = { ativo: true, modo: 'anota', passos: [{ latex: 'x = y' }, { latex: 'x = y' }] };
  const itens = itensDe(undefined, deducao);
  assert.equal(itens.length, 1);
  assert.deepEqual(itens[0].lados, ['x', 'y']);
});

test('só equações alteradas entram, mesmo com id repetido em slides diferentes', () => {
  const antesDeck = deck([
    [{ id: 'eq', d: { latex: aligned(['x = y']) } }],
    [{ id: 'eq', d: { latex: aligned(['p = q']) } }],
  ]);
  const antes = instantaneo(antesDeck);
  const depois = deck([
    [{ id: 'eq', d: { latex: aligned(['x = y']) } }],
    [{ id: 'eq', d: { latex: aligned(['p = r']) } }],
  ]);
  const { itens } = extrair(depois, antes);
  assert.equal(itens.length, 1);
  assert.equal(itens[0].slide, 2);
  assert.equal(itens[0].slideId, 's0000002');
  assert.deepEqual(itens[0].lados, ['p', 'r']);
});

test('novo bloco em slide novo é capturado e bloco inalterado é ignorado', () => {
  const antes = instantaneo(deck([[{ id: 'eq', d: { latex: 'a = b' } }]]));
  const depois = deck([
    [{ id: 'eq', d: { latex: 'a = b' } }],
    [{ id: 'eq2', d: { latex: 'c = d' } }],
  ]);
  const { itens } = extrair(depois, antes);
  assert.equal(itens.length, 1);
  assert.equal(itens[0].slide, 2);
  assert.equal(itens[0].bloco, 'eq2');
});

test('lista é limitada com aviso de truncamento', () => {
  const linhas = [];
  for (let i = 0; i < 105; i++) linhas.push('x = ' + i);
  const { itens, truncada } = extrair(deck([[{ id: 'eq', d: { latex: aligned(linhas) } }]]), new Map());
  assert.equal(itens.length, 100);
  assert.equal(truncada, true);
});

test('impressão e mapa do editor permitem detectar equação desatualizada', () => {
  const dados = { latex: aligned(['x = y']) };
  const antes = impressaoDaEquacao(dados);
  const mapa = mapaDeImpressoes([{ id: 3, blocks: [{ id: 'eq', type: 'equacao', data: dados }] }]);
  const chave = chaveDaEquacao('s0000003', 'eq');
  assert.equal(mapa.get(chave), antes);
  const alterado = mapaDeImpressoes([{ id: 3, blocks: [{ id: 'eq', type: 'equacao', data: { latex: aligned(['x = z']) } }] }]);
  assert.notEqual(alterado.get(chave), antes);
  assert.equal(mapaDeImpressoes([{ id: 3, blocks: [{ id: 'eq', type: 'equacao', data: { latex: '' } }] }]).size, 0);
});

test('instantâneo aceita o Deck de paraNDJSON e compara com o estado anterior', () => {
  const texto = [
    { f: 'nuwell/deck/1', v: 3, t: 'Teste' },
    { i: 's0000001', T: 'slide', d: {}, g: { colunas: [1], linhas: [1], areas: [['eq']] } },
    { i: 'eq', T: 'equacao', d: { latex: 'x = y' } },
  ]
    .map((item) => JSON.stringify(item))
    .join('\n');
  const lido = abrir(texto);
  assert.equal(lido.ok, true);
  const antes = instantaneo(paraNDJSON(lido.deck));
  assert.equal(antes.size, 1);
  assert.equal(antes.get(chaveDaEquacao('s0000001', 'eq')), impressaoDaEquacao({ latex: 'x = y' }));
  lido.deck.slides[0].blocks[0].data.latex = 'x = z';
  const { itens } = extrair(paraNDJSON(lido.deck), antes);
  assert.equal(itens.length, 1);
  assert.deepEqual(itens[0].lados, ['x', 'z']);
});

test('resultado compactado e restaurado preserva apenas o estado conhecido', () => {
  const itens = [];
  for (let i = 0; i < 45; i++) {
    itens.push({
      slide: 1,
      slideId: 's0000001',
      bloco: 'eq',
      original: 'x = ' + i,
      lados: ['x', String(i)],
      estado: i === 0 ? 'equivalente' : 'não verificado',
      motivo: 'inconclusivo',
      impressao: 'imp-' + i,
    });
  }
  const salvo = compactarConferencia({ fase: 'concluida', itens, truncada: false });
  assert.equal(salvo.itens.length, 40);
  assert.equal(salvo.truncada, true);
  assert.deepEqual(salvo.itens[0].lados, ['', '']);
  const lido = lerConferenciaSalva(JSON.parse(JSON.stringify(salvo)));
  assert.equal(lido?.itens.length, 40);
  assert.equal(lido?.itens[0].estado, 'equivalente');
  assert.equal(lerConferenciaSalva({ fase: 'conferindo', itens: [] }), undefined);
  assert.equal(lerConferenciaSalva({ fase: 'concluida', itens: [{ slide: 1 }] })?.itens.length, 0);
  assert.equal(lerConferenciaSalva({ fase: 'concluida', itens: [], problema: 'tempo' })?.problema, 'tempo');
});
