// MEMÓRIA: não remover este import. Execute via npm test -- scripts/autoria-codigo.test.mjs.
// systemd-run limita Node + Vite + Chrome; veja docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  chaveAutor,
  criarEstadoAutoria,
  registrarDigitacaoAutoria,
  registrarDocumentoAutoria,
  resetarAutoria,
  transferirAutoria,
  trechosDeAutoria,
} from '../../src/lib/blocos/codigo/draft/autoriaCodigo.ts';

function inicioDoTrecho(texto, trecho) {
  const escapado = trecho.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const exato = new RegExp(`(?<![\\p{ID_Continue}$])${escapado}(?![\\p{ID_Continue}$])`, 'u');
  return exato.exec(texto)?.index ?? texto.indexOf(trecho);
}

function marcasDoTrecho(texto, marcas, trecho) {
  const inicio = inicioDoTrecho(texto, trecho);
  assert.ok(inicio >= 0, `trecho ${JSON.stringify(trecho)} não encontrado`);
  return marcas.slice(inicio, inicio + trecho.length);
}

function assertTrecho(texto, marcas, trecho, autor) {
  assert.deepEqual(
    marcasDoTrecho(texto, marcas, trecho),
    new Array(trecho.length).fill(autor),
    `marcas de ${JSON.stringify(trecho)}`,
  );
}

function assertSemMarca(texto, marcas, trecho) {
  assert.deepEqual(
    marcasDoTrecho(texto, marcas, trecho),
    new Array(trecho.length).fill(null),
    `marcas de ${JSON.stringify(trecho)}`,
  );
}

describe('autoria por token', () => {
  it('marca só a variável alterada pelo aluno numa linha com muitas variáveis', () => {
    const antes = 'const total = a + b + c + d + e;';
    const depois = 'const total = a + b + x + d + e;';
    const estado = criarEstadoAutoria();
    registrarDocumentoAutoria(estado, { codigo: antes, editor: 'student' });

    registrarDocumentoAutoria(estado, { codigo: depois, editor: 'student' }, 'student');

    assert.equal(estado.marcas.length, depois.length);
    assertTrecho(depois, estado.marcas, 'x', 'student');
    assertSemMarca(depois, estado.marcas, 'total');
    assertSemMarca(depois, estado.marcas, 'a');
    assertSemMarca(depois, estado.marcas, 'd');
    assertSemMarca(depois, estado.marcas, 'e');
    assert.equal(estado.marcas.includes('teacher'), false);
  });

  it('professor altera outro token e preserva o destaque anterior do aluno', () => {
    const inicial = 'const total = a + b + c;';
    const doAluno = 'const total = a + x + c;';
    const doProfessor = 'const soma = a + x + c;';
    const estado = criarEstadoAutoria();
    registrarDocumentoAutoria(estado, { codigo: inicial, editor: 'student' });
    registrarDocumentoAutoria(estado, { codigo: doAluno, editor: 'student' }, 'student');

    registrarDocumentoAutoria(estado, { codigo: doProfessor, editor: 'teacher' }, 'teacher');

    assertTrecho(doProfessor, estado.marcas, 'x', 'student');
    assertTrecho(doProfessor, estado.marcas, 'soma', 'teacher');
    assertSemMarca(doProfessor, estado.marcas, 'a');
    assertSemMarca(doProfessor, estado.marcas, 'c');
    assert.equal(estado.editor, 'teacher');
  });

  it('preserva autoria ao inserir e remover texto, inclusive com quebra de linha', () => {
    const inicial = 'a + b;';
    const comLinha = 'a + b;\nconst c = 1;';
    const estado = criarEstadoAutoria();
    registrarDocumentoAutoria(estado, { codigo: inicial, editor: 'student' });
    registrarDocumentoAutoria(estado, { codigo: comLinha, editor: 'student' }, 'student');

    assert.equal(estado.marcas.length, comLinha.length);
    assertTrecho(comLinha, estado.marcas, 'const', 'student');
    assertTrecho(comLinha, estado.marcas, 'c', 'student');
    assertTrecho(comLinha, estado.marcas, '1', 'student');
    assertSemMarca(comLinha, estado.marcas, 'a');
    assertSemMarca(comLinha, estado.marcas, 'b');

    const recuado = 'a + b;\n    const c = 1;';
    registrarDocumentoAutoria(estado, { codigo: recuado, editor: 'student' }, 'student');
    assertTrecho(recuado, estado.marcas, 'const', 'student');
    assertSemMarca(recuado, estado.marcas, 'a');

    const removido = 'a + b;';
    registrarDocumentoAutoria(estado, { codigo: removido, editor: 'student' }, 'student');
    assert.equal(estado.marcas.length, removido.length);
    assertSemMarca(removido, estado.marcas, 'a');
    assertSemMarca(removido, estado.marcas, 'b');
    assert.equal(estado.marcas.includes('student'), false);
  });

  it('mantém alinhamento UTF-16 com acentos e caracteres fora do BMP', () => {
    const inicial = 'const ação = "olá 😀";';
    const depois = 'const saída = "olá 😀";';
    const estado = criarEstadoAutoria();
    registrarDocumentoAutoria(estado, { codigo: inicial, editor: 'student' });

    registrarDocumentoAutoria(estado, { codigo: depois, editor: 'student' }, 'student');

    assert.equal(estado.marcas.length, depois.length);
    assertTrecho(depois, estado.marcas, 'saída', 'student');
    assertSemMarca(depois, estado.marcas, '😀');
    assertSemMarca(depois, estado.marcas, 'olá');
    assert.equal(depois.length > Array.from(depois).length, true);
  });

  it('assumir e devolver sem mudança de código não transferem autoria', () => {
    const texto = 'const x = 1;';
    const estado = criarEstadoAutoria();
    registrarDocumentoAutoria(estado, { codigo: texto, editor: 'student' });
    registrarDocumentoAutoria(estado, { codigo: texto, editor: 'student' }, 'student');
    const antes = [...estado.marcas];

    registrarDocumentoAutoria(estado, { codigo: texto, editor: 'teacher' });
    assert.deepEqual(estado.marcas, antes);
    assert.equal(estado.editor, 'teacher');

    registrarDocumentoAutoria(estado, { codigo: texto, editor: 'student' });
    assert.deepEqual(estado.marcas, antes);
    assert.equal(estado.editor, 'student');
  });

  it('trocar de aluno reinicia as marcas do documento anterior', () => {
    const estado = criarEstadoAutoria();
    const inicial = 'const segredo = 41;';
    const doAlunoAnterior = 'const segredo = 42;';
    registrarDocumentoAutoria(estado, { codigo: inicial, editor: 'student' });
    registrarDocumentoAutoria(estado, { codigo: doAlunoAnterior, editor: 'student' }, 'student');
    assert.equal(estado.marcas.includes('student'), true);

    resetarAutoria(estado);
    assert.deepEqual(estado.marcas, []);
    assert.equal(estado.texto, '');
    assert.equal(estado.editor, null);

    const doNovoAluno = 'const outro = 7;';
    registrarDocumentoAutoria(estado, { codigo: doNovoAluno, editor: 'student' });
    assert.equal(estado.marcas.length, doNovoAluno.length);
    assert.equal(estado.marcas.includes('student'), false);
    assert.equal(estado.marcas.includes('teacher'), false);
  });

  it('GET inicial começa sem marca e a digitação local acompanha o overlay', () => {
    const inicial = 'function soma(a, b) {\n  return 0;\n}';
    const estado = criarEstadoAutoria();
    registrarDocumentoAutoria(estado, { codigo: inicial, editor: 'student' });
    assert.equal(estado.marcas.length, inicial.length);
    assert.equal(estado.marcas.includes('student'), false);
    assert.equal(estado.marcas.includes('teacher'), false);

    const digitado = 'function soma(a, b) {\n  return total;\n}';
    registrarDigitacaoAutoria(estado, digitado, 'student');
    assertTrecho(digitado, estado.marcas, 'total', 'student');
    assertSemMarca(digitado, estado.marcas, 'return');
    assertSemMarca(digitado, estado.marcas, 'soma');
  });

  it('troca de editor no evento infere o autor anterior sem inventar no GET', () => {
    const inicial = 'x = 1;';
    const corrigido = 'x = 2;';
    const estado = criarEstadoAutoria();
    registrarDocumentoAutoria(estado, { codigo: inicial, editor: 'teacher' });

    registrarDocumentoAutoria(estado, { codigo: corrigido, editor: 'student' });

    assertTrecho(corrigido, estado.marcas, '2', 'teacher');
    assertSemMarca(corrigido, estado.marcas, 'x');
  });
});

describe('trechos de autoria', () => {
  it('não transforma espaços, tabs ou quebras de linha em destaque', () => {
    const texto = 'const valor = 1;\n\treturn valor;';
    const marcas = transferirAutoria('', texto, [], 'student');
    const trechos = trechosDeAutoria(texto, marcas);

    assert.equal(trechos.map((trecho) => trecho.texto).join(''), texto);
    for (const trecho of trechos) {
      if (trecho.autor) {
        assert.equal(/^\s|\s$/u.test(trecho.texto), false, `trecho com borda branca: ${trecho.texto}`);
        assert.equal(/\s/u.test(trecho.texto), false, `trecho com espaço: ${trecho.texto}`);
      }
    }
    assert.equal(
      trechos
        .filter((trecho) => trecho.autor === 'student')
        .map((trecho) => trecho.texto)
        .join('|'),
      'const|valor|=|1;|return|valor;',
    );
  });

  it('expõe chaves estáveis para data-autor e para a legenda', () => {
    assert.equal(chaveAutor('teacher'), 'professor');
    assert.equal(chaveAutor('student'), 'aluno');
  });
});

describe('limites de desempenho', () => {
  it('não aloca LCS grande em uma alteração localizada de código extenso', () => {
    const antes = Array.from({ length: 2000 }, (_, indice) => `const v${indice} = ${indice};`).join('\n');
    const depois = antes.replace('const v1000 = 1000;', 'const v1000 = 2000;');
    const estado = criarEstadoAutoria();
    registrarDocumentoAutoria(estado, { codigo: antes, editor: 'student' });

    registrarDocumentoAutoria(estado, { codigo: depois, editor: 'student' }, 'student');

    assertTrecho(depois, estado.marcas, '2000', 'student');
    assertSemMarca(depois, estado.marcas, 'v1000');
    assert.equal(estado.marcas.length, depois.length);
  });
});
