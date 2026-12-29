// MEMÓRIA: não remover este import. Use npm test -- scripts/annotations-structure.test.mjs;
// systemd-run limita toda a árvore a 4 GiB, sem swap. Ver docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  analisarEstruturaEquacao,
  offsetUnicodeParaUtf16,
  offsetUtf16ParaUnicode,
} from '../../src/lib/math/annotations/structure.ts';
import {
  reconciliarAlvoEquacao,
  reconciliarDocumentoAnotacoes,
  resolverRegiaoMatriz,
} from '../../src/lib/math/annotations/reconcile.ts';

test('usa pontos de código Unicode em todos os intervalos públicos', () => {
  const source = '😀+\\frac{α}{β}';
  const estrutura = analisarEstruturaEquacao(source);
  const frac = estrutura.nos.find((no) => no.tipo === 'fracao');
  assert.ok(frac);
  assert.equal(frac.latex, '\\frac{α}{β}');
  assert.equal(frac.inicio, 2);
  assert.equal(offsetUnicodeParaUtf16(source, 1), 2);
  assert.equal(offsetUtf16ParaUnicode(source, 1), 0); // offset dentro do par surrogate
  assert.equal(offsetUtf16ParaUnicode(source, 2), 1);
});

test('identifica frações, grupos, scripts, radicais e matrizes aninhadas', () => {
  const latex =
    '\\sqrt[3]{x_{i}^{2}+\\frac{a}{b}}+\\begin{aligned}u&=\\begin{bmatrix}q&q\\\\q&r\\end{bmatrix}\\\\v&=0\\end{aligned}';
  const { nos, matrizes } = analisarEstruturaEquacao(latex);
  assert.ok(nos.some((no) => no.tipo === 'radical'));
  assert.ok(nos.some((no) => no.tipo === 'fracao' && no.latex === '\\frac{a}{b}'));
  assert.ok(nos.some((no) => no.tipo === 'simbolo' && no.latex === 'x'));
  assert.ok(nos.some((no) => no.tipo === 'grupo' && no.latex === 'i'));
  assert.ok(nos.some((no) => no.tipo === 'grupo' && no.latex === 'x_{i}^{2}'));
  assert.equal(matrizes.length, 2);
  assert.deepEqual(
    matrizes.map((m) => [m.linhas, m.colunas]),
    [
      [2, 2],
      [2, 2],
    ],
  );
  assert.equal(matrizes[1].celulas[0].latex, 'q');
  assert.equal(matrizes[1].celulas[1].latex, 'q');
  assert.notEqual(matrizes[1].celulas[0].inicio, matrizes[1].celulas[1].inicio);
});

test('nós em fontes com emoji preservam spans exatos e scripts Unicode', () => {
  for (const latex of ['😀x+1', 'x_{😀}^{α}', '\\begin{matrix}😀&β\\\\x&γ\\end{matrix}']) {
    const estrutura = analisarEstruturaEquacao(latex);
    const pontos = Array.from(latex);
    for (const no of estrutura.nos) {
      assert.ok(no.fim > no.inicio, `${latex}: ${JSON.stringify(no)}`);
      assert.equal(pontos.slice(no.inicio, no.fim).join(''), no.latex, `${latex}: ${JSON.stringify(no)}`);
    }
    for (const matriz of estrutura.matrizes) {
      assert.equal(pontos.slice(matriz.inicio, matriz.fim).join(''), matriz.latex);
      for (const celula of matriz.celulas) assert.equal(pontos.slice(celula.inicio, celula.fim).join(''), celula.latex);
    }
  }
});

test('consome argumentos de array/alignedat e preserva linhas e células vazias', () => {
  const array = analisarEstruturaEquacao('\\begin{array}[t]{r|c}a&b\\\\c&d\\end{array}').matrizes[0];
  assert.deepEqual([array.linhas, array.colunas], [2, 2]);
  assert.deepEqual(
    array.celulas.map((cell) => cell.latex),
    ['a', 'b', 'c', 'd'],
  );

  const alignedat = analisarEstruturaEquacao('\\begin{alignedat}{2}a&=b&c&=d\\end{alignedat}').matrizes[0];
  assert.deepEqual([alignedat.linhas, alignedat.colunas], [1, 4]);

  const terminador = analisarEstruturaEquacao('\\begin{matrix}a&b\\\\\\end{matrix}').matrizes[0];
  assert.deepEqual([terminador.linhas, terminador.colunas], [1, 2]);

  const linhas = analisarEstruturaEquacao('\\begin{matrix}a&b\\\\\\\\c&\\end{matrix}').matrizes[0];
  assert.deepEqual([linhas.linhas, linhas.colunas], [3, 2]);
  assert.equal(linhas.celulas.length, 6);
  assert.deepEqual(
    linhas.celulas.filter((cell) => cell.linha === 1).map((cell) => cell.latex),
    ['', ''],
  );
  assert.deepEqual(
    linhas.celulas.filter((cell) => cell.linha === 2).map((cell) => cell.latex),
    ['c', ''],
  );
});

test('matrizes aninhadas não dividem células da matriz externa', () => {
  const { matrizes } = analisarEstruturaEquacao(
    '\\begin{matrix}\\begin{bmatrix}a&b\\\\c&d\\end{bmatrix}&z\\\\w&t\\end{matrix}',
  );
  assert.equal(matrizes.length, 2);
  const externa = matrizes.find((m) => m.linhas === 2 && m.colunas === 2);
  const interna = matrizes.find((m) => m !== externa);
  assert.ok(externa);
  assert.ok(interna);
  assert.deepEqual(
    externa.celulas.map((cell) => cell.latex),
    ['\\begin{bmatrix}a&b\\\\c&d\\end{bmatrix}', 'z', 'w', 't'],
  );
  assert.deepEqual(
    interna.celulas.map((cell) => cell.latex),
    ['a', 'b', 'c', 'd'],
  );
});

test('macros e ambientes desconhecidos não expõem argumentos como seletores falsos', () => {
  const { nos } = analisarEstruturaEquacao('\\custommacro[xy]{a}{b}+c+\\begin{unknown}x&y\\\\z\\end{unknown}+d');
  assert.equal(
    nos.some((no) => ['a', 'b', 'x', 'y', 'z', 'xy'].includes(no.latex)),
    false,
  );
  assert.ok(nos.some((no) => no.tipo === 'simbolo' && no.latex === 'c'));
  assert.ok(nos.some((no) => no.tipo === 'simbolo' && no.latex === 'd'));
  const unbraced = analisarEstruturaEquacao('\\unknown x+y');
  assert.equal(
    unbraced.nos.some((no) => no.latex === 'x' || no.latex === 'y'),
    false,
  );
});

test('wrappers suportados preservam conteúdo selecionável e comandos comuns', () => {
  const latex = 'y(t)=\\cos(t)+\\mathrm{d}x+\\text{abc}+\\vec{v}+\\textcolor{red}{x}+\\overset{!}{=}';
  const { nos } = analisarEstruturaEquacao(latex);
  for (const valor of ['y', 't', '\\cos', 'd', 'x', 'a', 'b', 'c', 'v', '!']) {
    assert.ok(
      nos.some((no) => no.latex === valor),
      `${valor} deve continuar selecionável`,
    );
  }
  assert.equal(
    nos.some((no) => no.latex === 'red'),
    false,
  );
  assert.ok(nos.some((no) => no.tipo === 'grupo' && no.latex === '\\vec{v}'));
  assert.ok(nos.some((no) => no.tipo === 'grupo' && no.latex === '\\overset{!}{=}'));
  for (const latex of [
    '\\dot x+y',
    '\\vec v+w',
    '\\hat \\beta+q',
    '\\boldsymbol \\alpha+r',
    '\\operatorname*{argmax}x',
  ]) {
    const parsed = analisarEstruturaEquacao(latex);
    for (const no of parsed.nos) assert.equal(Array.from(latex).slice(no.inicio, no.fim).join(''), no.latex);
    assert.ok(
      parsed.nos.some((no) => no.latex === '+') || latex.includes('operatorname'),
      `parser continua após wrapper unbraced: ${latex}`,
    );
  }
  const color = analisarEstruturaEquacao('\\color{red} x+y');
  assert.equal(
    color.nos.some((no) => no.latex === 'red'),
    false,
  );
  assert.ok(color.nos.some((no) => no.latex === 'x'));
});

test('scripts comandados, comentários e separadores com espaçamento mantêm intervalos exatos', () => {
  for (const latex of ['\\mathbf{v}^\\top+z', '\\frac{a}{b}^😀+z']) {
    const parsed = analisarEstruturaEquacao(latex);
    for (const no of parsed.nos) {
      assert.ok(no.fim > no.inicio);
      assert.equal(Array.from(latex).slice(no.inicio, no.fim).join(''), no.latex);
    }
    assert.ok(parsed.nos.some((no) => no.latex === 'z'));
  }
  assert.ok(analisarEstruturaEquacao('x% comentário com y\n+z').nos.some((no) => no.latex === 'z'));
  assert.equal(
    analisarEstruturaEquacao('x\\%y').nos.some((no) => no.latex === 'y'),
    true,
    'percent escapado é símbolo, não comentário',
  );
  assert.ok(
    analisarEstruturaEquacao('\\text{a% } fake \\end{text}\nb}').nos.some(
      (no) => no.latex === '\\text{a% } fake \\end{text}\nb}',
    ),
  );

  const matrix = analisarEstruturaEquacao('\\begin{matrix}a\\\\[2pt]b\\end{matrix}').matrizes[0];
  assert.deepEqual([matrix.linhas, matrix.colunas], [2, 1]);
  assert.deepEqual(
    matrix.celulas.map((cell) => cell.latex),
    ['a', 'b'],
  );

  const substack = analisarEstruturaEquacao('\\begin{matrix}\\substack{i\\\\j}&x\\\\y&z\\end{matrix}').matrizes[0];
  assert.deepEqual([substack.linhas, substack.colunas], [2, 2]);
  assert.equal(substack.celulas[0].latex, '\\substack{i\\\\j}');
  const commented = analisarEstruturaEquacao('\\begin{matrix}a% \\\\ fake row\n&b\\end{matrix}').matrizes[0];
  assert.deepEqual([commented.linhas, commented.colunas], [1, 2]);
});

test('resolve região retangular pela matriz e respeita limites exclusivos', () => {
  const estrutura = analisarEstruturaEquacao('\\begin{matrix}a&b&c\\\\d&e&f\\end{matrix}');
  const matriz = estrutura.matrizes[0];
  const targets = [
    {
      id: 'alvo-persistente',
      seletor: { tipo: 'matriz', inicio: matriz.inicio, fim: matriz.fim, latex: matriz.latex },
    },
  ];
  const regiao = resolverRegiaoMatriz(
    { tipo: 'regiaoMatriz', matriz: 'alvo-persistente', linhas: [0, 2], colunas: [1, 3] },
    estrutura,
    targets,
  );
  assert.deepEqual(
    regiao?.celulas.map((c) => c.latex),
    ['b', 'c', 'e', 'f'],
  );
  assert.equal(
    resolverRegiaoMatriz(
      { tipo: 'regiaoMatriz', matriz: 'alvo-persistente', linhas: [0, 3], colunas: [0, 1] },
      estrutura,
      targets,
    ),
    undefined,
  );
});

test('reconcilia somente conteúdo preservado fora da edição e mantém pendência anterior', () => {
  const before = 'x+\\frac{a}{b}+y';
  const target = { tipo: 'trecho', inicio: 0, fim: 1, latex: 'x' };
  assert.deepEqual(reconciliarAlvoEquacao(target, before, 'z+x+\\frac{a}{b}+y'), { ...target, inicio: 2, fim: 3 });
  const changed = reconciliarAlvoEquacao({ tipo: 'trecho', inicio: 7, fim: 8, latex: 'a' }, before, 'x+\\frac{c}{b}+y');
  assert.equal(changed.tipo, 'pendente');
  assert.equal(changed.anterior.latex, 'a');
  const noLongerNode = reconciliarAlvoEquacao({ tipo: 'trecho', inicio: 0, fim: 2, latex: '12' }, '12+x', '123+x');
  assert.equal(noLongerNode.tipo, 'pendente', 'substring igual que deixou de ser nó inteiro vira pendente');
  const pending = { tipo: 'pendente', motivo: 'manual', anterior: target };
  assert.deepEqual(reconciliarAlvoEquacao(pending, before, 'x'), pending);
});

test('reconcilia alvo matriz persistente antes da região dependente', () => {
  const latex = '\\begin{matrix}a&b\\\\c&d\\end{matrix}';
  const matriz = analisarEstruturaEquacao(latex).matrizes[0];
  const documento = {
    estilo: 'chamadas',
    alvos: [
      { id: 'persistente-m', seletor: { tipo: 'matriz', inicio: matriz.inicio, fim: matriz.fim, latex: matriz.latex } },
      {
        id: 'persistente-r',
        seletor: { tipo: 'regiaoMatriz', matriz: 'persistente-m', linhas: [0, 1], colunas: [1, 2] },
      },
    ],
    comentarios: [],
  };
  const atualizado = reconciliarDocumentoAnotacoes(documento, latex, `x+${latex}`);
  assert.deepEqual(
    atualizado.alvos.map((alvo) => alvo.seletor.tipo),
    ['matriz', 'regiaoMatriz'],
  );
  assert.equal(atualizado.alvos[0].seletor.inicio, matriz.inicio + 2);
  assert.equal(atualizado.alvos[1].seletor.matriz, 'persistente-m');
  assert.ok(
    resolverRegiaoMatriz(atualizado.alvos[1].seletor, analisarEstruturaEquacao(`x+${latex}`), atualizado.alvos),
  );
  const editado = reconciliarDocumentoAnotacoes(documento, latex, latex.replace('a', 'z'));
  assert.equal(editado.alvos[0].seletor.tipo, 'pendente');
  assert.equal(editado.alvos[1].seletor.tipo, 'pendente');
  assert.equal(editado.alvos[1].seletor.anterior.matriz, 'persistente-m');
});

test('preserva ocorrência duplicada mapeável pelo sufixo e não muta documento reativo', () => {
  const seletor = { tipo: 'trecho', inicio: 2, fim: 3, latex: 'x' };
  assert.deepEqual(reconciliarAlvoEquacao(seletor, 'x+x', 'a+x+x'), { ...seletor, inicio: 4, fim: 5 });
  const ambigua = reconciliarAlvoEquacao({ tipo: 'trecho', inicio: 0, fim: 1, latex: 'x' }, 'x+x', 'x+x+x');
  assert.equal(ambigua.tipo, 'pendente', 'duas alinhagens possíveis não escolhem uma ocorrência por conveniência');

  const source = '\\begin{matrix}a&b\\\\c&d\\end{matrix}';
  const matriz = analisarEstruturaEquacao(source).matrizes[0];
  const documento = {
    estilo: 'chamadas',
    alvos: [
      { id: 'm', seletor: { tipo: 'matriz', inicio: matriz.inicio, fim: matriz.fim, latex: matriz.latex } },
      { id: 'r', seletor: { tipo: 'regiaoMatriz', matriz: 'm', linhas: [0, 2], colunas: [0, 1] } },
    ],
    comentarios: [{ id: 'c', alvo: 'r', titulo: 'Nota', texto: 'x' }],
  };
  const antes = JSON.stringify(documento);
  const proxyDeep = (value) =>
    value && typeof value === 'object'
      ? new Proxy(value, {
          get(target, key, receiver) {
            const result = Reflect.get(target, key, receiver);
            return proxyDeep(result);
          },
        })
      : value;
  const reconciliado = reconciliarDocumentoAnotacoes(proxyDeep(documento), source, `😀+${source}`);
  assert.equal(reconciliado.alvos[0].seletor.inicio, matriz.inicio + 2);
  assert.equal(reconciliado.alvos[1].seletor.matriz, 'm');
  assert.equal(JSON.stringify(documento), antes);
});

test('deslocamentos gerados preservam índices de codepoint em seletores e regiões', () => {
  const prefixes = ['x+', '😀+', 'α😀+', '\\gamma+'];
  for (const prefix of prefixes) {
    const latex = `${prefix}\\begin{matrix}a&b\\\\c&d\\end{matrix}+z`;
    const estrutura = analisarEstruturaEquacao(latex);
    const matriz = estrutura.matrizes[0];
    const alvo = { tipo: 'matriz', inicio: matriz.inicio, fim: matriz.fim, latex: matriz.latex };
    const deslocado = `長+${latex}`;
    const novo = reconciliarAlvoEquacao(alvo, latex, deslocado);
    assert.equal(novo.tipo, 'matriz');
    assert.equal(novo.inicio, matriz.inicio + 2);
    const alvos = [{ id: 'm', seletor: novo }];
    const resolved = resolverRegiaoMatriz(
      { tipo: 'regiaoMatriz', matriz: 'm', linhas: [0, 2], colunas: [0, 2] },
      analisarEstruturaEquacao(deslocado),
      alvos,
    );
    assert.deepEqual(
      resolved?.celulas.map((c) => c.latex),
      ['a', 'b', 'c', 'd'],
    );
  }
});
