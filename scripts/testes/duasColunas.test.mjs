// MEMÓRIA: não remover este import. Use npm test -- scripts/duasColunas.test.mjs;
// systemd-run limita toda a árvore a 4 GiB, sem swap. Ver docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { planejarDuasColunas } from '../../src/lib/deck/duasColunas.ts';
import { validarPreviaDivisao, validarPreviaDuasColunas } from '../../src/lib/deck/dividir.ts';
import { ordemDeLeitura, validarGrade } from '../../src/lib/deck/grade.ts';

function slide(blocos, { ordem = blocos.map((block) => block.id), id = 14 } = {}) {
  return {
    id,
    layout: 'bento',
    square: false,
    spacing: 'normal',
    category: 'CIDADE',
    number: String(id),
    footer: 'Fonte',
    blocks: structuredClone(blocos),
    grid: { colunas: [1], linhas: ordem.map(() => 1), areas: ordem.map((blockId) => [blockId]) },
  };
}
const titulo = (id = 'title') => ({ id, type: 'titulo', data: { titulo: 'Tema', subtitulo: 'Contexto' } });
const texto = (value, id = 'body') => ({ id, type: 'texto', data: { texto: value, idioma: 'pt-BR' } });

test('divide texto em duas colunas no limite de parágrafo e preserva delimitador e dados', () => {
  const source = '  Parágrafo inicial.\r\n\r\nParágrafo final.  ';
  const entrada = slide([titulo(), texto(source)]);
  const antes = structuredClone(entrada);
  const result = planejarDuasColunas(entrada);
  assert.equal(result.ok, true);
  if (!result.ok) return;
  assert.equal(result.slide.layout, 'columns');
  assert.deepEqual(
    result.slide.blocks.map((block) => block.id),
    ['title', 'body', 'body-coluna-2'],
  );
  const left = result.slide.blocks[1];
  const right = result.slide.blocks[2];
  assert.equal(left.data.texto + '\r\n\r\n' + right.data.texto, source);
  assert.equal(left.data.idioma, 'pt-BR');
  assert.deepEqual(result.slide.grid, {
    colunas: [1, 1],
    linhas: [0.22, 0.78],
    areas: [
      ['title', 'title'],
      ['body', 'body-coluna-2'],
    ],
  });
  assert.deepEqual(validarGrade(result.slide.grid), []);
  assert.deepEqual(entrada, antes, 'planner não muta slide de origem');
});

test('ignora separadores de linha vazia dentro de matemática multiline', () => {
  const source = 'Parágrafo um.\n\n$$\\begin{aligned}\n a &= b\n\n c &= d\n\\end{aligned}$$\n\nParágrafo três.';
  const result = planejarDuasColunas(slide([texto(source)]));
  assert.equal(result.ok, true);
  if (!result.ok) return;
  const [left, right] = result.slide.blocks;
  assert.equal(left.data.texto + '\n\n' + right.data.texto, source);
  const formula = '$$\\begin{aligned}\n a &= b\n\n c &= d\n\\end{aligned}$$';
  assert.ok(
    left.data.texto.includes(formula) || right.data.texto.includes(formula),
    'a fórmula multilinha permanece inteira em uma coluna',
  );
});

test('gera ID novo sem colisão e mantém todo o conteúdo na ordem visual', () => {
  const entrada = slide([titulo('body-coluna-2'), texto('A.\n\nB.', 'body')]);
  const result = planejarDuasColunas(entrada);
  assert.equal(result.ok, true);
  if (!result.ok) return;
  assert.deepEqual(
    result.slide.blocks.map((block) => block.id),
    ['body-coluna-2', 'body', 'body-coluna-2-3'],
  );
  assert.deepEqual(ordemDeLeitura(result.slide.grid), ['body-coluna-2', 'body', 'body-coluna-2-3']);
});

test('mantém texto e equação atômicos em colunas paralelas', () => {
  const equation = { id: 'equation', type: 'equacao', data: { latex: 'x=2', legenda: 'Resultado', custom: true } };
  const entrada = slide([titulo(), texto('Explicação completa.', 'body'), equation]);
  const result = planejarDuasColunas(entrada);
  assert.equal(result.ok, true);
  if (!result.ok) return;
  assert.deepEqual(result.slide.blocks, entrada.blocks);
  assert.deepEqual(ordemDeLeitura(result.slide.grid), ['title', 'body', 'equation']);
  assert.deepEqual(result.slide.grid.areas, [
    ['title', 'title'],
    ['body', 'equation'],
  ]);
});

test('mantém dois textos atômicos sem título em colunas paralelas', () => {
  const entrada = slide([texto('A.', 'left'), texto('B.', 'right')]);
  const result = planejarDuasColunas(entrada);
  assert.equal(result.ok, true);
  if (result.ok) {
    assert.deepEqual(result.slide.grid, { colunas: [1, 1], linhas: [1], areas: [['left', 'right']] });
    assert.deepEqual(result.slide.blocks, entrada.blocks);
  }
});

test('recusa conteúdo sem fronteira segura ou pares não suportados', () => {
  assert.equal(planejarDuasColunas(slide([texto('Duas frases. Sem parágrafo explícito.')])).ok, false);
  assert.equal(planejarDuasColunas(slide([texto('Texto.'), { id: 'photo', type: 'figura', data: {} }])).ok, false);
  const hidden = slide([texto('A.\n\nB.')]);
  hidden.grid.areas = [['different']];
  assert.equal(planejarDuasColunas(hidden).ok, false);
});

test('validator aceita a proposta exata, permite otimizar grade sem mudar ordem e rejeita cortes adulterados', () => {
  const origem = slide([titulo(), texto('Primeiro parágrafo.\n\nSegundo parágrafo.')]);
  const plano = planejarDuasColunas(origem);
  assert.equal(plano.ok, true);
  if (!plano.ok) return;
  assert.equal(validarPreviaDuasColunas(origem, [plano.slide]), true);
  assert.equal(validarPreviaDivisao(origem, [plano.slide]), true);

  const otimizada = structuredClone(plano.slide);
  otimizada.layout = 'center';
  otimizada.contentScale = 1.4;
  assert.equal(validarPreviaDuasColunas(origem, [otimizada]), true);

  const adulterada = structuredClone(plano.slide);
  adulterada.blocks[1].data.texto = 'Segundo parágrafo.';
  adulterada.blocks[2].data.texto = 'Primeiro parágrafo.';
  assert.equal(validarPreviaDuasColunas(origem, [adulterada]), false);
  assert.equal(validarPreviaDivisao(origem, [adulterada]), false);
});

test('slide 14 real com rolagem vira duas colunas sem quebrar a equação align* nem semRotulos', () => {
  const origem = {
    id: 14,
    layout: 'coluna',
    square: false,
    semRotulos: true,
    category: 'FÍSICA / QUÂNTICA',
    number: '14',
    footer: 'Exercício 3 · desenvolvimento',
    blocks: [
      { id: 'title', type: 'titulo', data: { titulo: 'Quântica', subtitulo: 'Normalização' } },
      {
        id: 'derivacao',
        type: 'texto',
        data: {
          texto:
            'A autofunção agora fica apenas com o seno:\n\\[\n    \\psi_n(x)=A\\sin\\!\\left(\\frac{n\\pi x}{L}\\right).\n  \\]\n\nPara normalizar:\n\\begin{align*}\n    1 &= \\int_0^L |\\psi_n(x)|^2\\,dx \\\\\n      &= |A|^2\\int_0^L \\sin^2\\!\\left(\\frac{n\\pi x}{L}\\right)dx \\\\\n      &= |A|^2\\,\\frac{L}{2} \\\\\n      &\\Rightarrow A=\\sqrt{\\frac{2}{L}}.\n  \\end{align*}',
        },
      },
    ],
    grid: { colunas: [1], linhas: [1, 1], areas: [['title'], ['derivacao']], rolagem: true },
  };
  assert.equal(origem.grid.rolagem, true, 'a origem real usa a grade coluna rolável');

  const result = planejarDuasColunas(origem);
  assert.equal(result.ok, true, result.ok ? '' : result.reason);
  if (!result.ok) return;
  const bodies = result.slide.blocks.filter((block) => block.type === 'texto');
  assert.equal(bodies.length, 2);
  assert.ok(bodies.every((block) => block.type === 'texto'));
  const allText = bodies.map((block) => (block.type === 'texto' ? block.data.texto : ''));
  assert.ok(
    allText.some((value) => value.includes('\\begin{align*}') && value.includes('\\end{align*}')),
    'o ambiente align* fica completo em uma das colunas',
  );
  const joined = allText.join('\n\n');
  const original = origem.blocks.find((block) => block.id === 'derivacao');
  assert.ok(original && original.type === 'texto');
  assert.equal(joined, original.data.texto, 'as duas colunas reconstroem exatamente o texto de origem');
  assert.equal(result.slide.grid.rolagem, undefined, 'a nova grade deixa de rolar');
  assert.equal(result.slide.semRotulos, origem.semRotulos, 'metadata semRotulos é preservada');
  assert.equal(validarPreviaDuasColunas(origem, [result.slide]), true);
  assert.equal(validarPreviaDivisao(origem, [result.slide]), true, 'a aplicação aceita a prévia verificada');

  const adulterada = structuredClone(result.slide);
  adulterada.semRotulos = false;
  assert.equal(
    validarPreviaDuasColunas(origem, [adulterada]),
    false,
    'validator recusa alteração de metadata do slide',
  );
});
