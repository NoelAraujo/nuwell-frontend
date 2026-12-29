// MEMÓRIA: não remover este import. Execute via npm test -- scripts/codigo-motores.test.mjs.
// systemd-run limita Node + Vite + Chrome; veja docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  applyTypingAutocomplete,
  autoAdvanceLineBreaks,
  computeDisplayLinePlan,
  createTypingSessionModel,
  getTypingStats,
  normalizeSequentialInput,
  stripCommentsForTyping,
} from '../../src/lib/blocos/codigo/atividades/studentTypingEngine.ts';
import {
  calculateProgress,
  createCodeReconstructionEngine,
  moveWithinUnlockedPool,
  splitSourceLines,
} from '../../src/lib/blocos/codigo/atividades/codeReconstructionEngine.ts';

// Casos portados dos testes Vitest do nuwell-frontend; motores copiados sem mudar a lógica.
describe('motor de digitação', () => {
  it('remove comentários mantendo o mapeamento das linhas exibidas', () => {
    const displayText = '# comentario\nprint("oi")';
    const typingText = stripCommentsForTyping(displayText, 'python');
    const plan = computeDisplayLinePlan(displayText, typingText);
    assert.equal(typingText, 'print("oi")');
    assert.deepEqual(
      plan.map(({ displayLine, typingLine, canType }) => ({ displayLine, typingLine, canType })),
      [
        { displayLine: 0, typingLine: -1, canType: false },
        { displayLine: 1, typingLine: 0, canType: true },
      ],
    );
    assert.equal(plan[1].order, 1);
  });

  it('preserva strings Python de três aspas e remove docstrings', () => {
    const multiline = '# titulo\nprint("""\nEra o ano de 3015.\n""")';
    const typingText = stripCommentsForTyping(multiline, 'codigo3.py');
    const plan = computeDisplayLinePlan(multiline, typingText);
    assert.equal(typingText, 'print("""\nEra o ano de 3015.\n""")');
    assert.deepEqual(
      plan.map((row) => row.canType),
      [false, true, true, true],
    );
    const withDocstring = 'def f():\n    """Doc\n    mais"""\n    x = """a"""\n    return x';
    assert.equal(stripCommentsForTyping(withDocstring, 'python'), 'def f():\n\n    x = """a"""\n    return x');
  });

  it('insere quebra e indentação estruturais depois de um prefixo válido', () => {
    const model = createTypingSessionModel('if ok:\n    print(ok)', 'if ok:\n    print(ok)');
    const normalized = normalizeSequentialInput(model, 'if ok:');
    assert.equal(autoAdvanceLineBreaks(model, normalized), 'if ok:\n    ');
  });

  it('mantém somente o primeiro caractere incorreto após a divergência', () => {
    const model = createTypingSessionModel('print("oi")', 'print("oi")');
    assert.equal(normalizeSequentialInput(model, 'prxnt'), 'prx');
  });

  it('completa o token esperado e avança o cursor', () => {
    const model = createTypingSessionModel('println("Shakira")', 'println("Shakira")');
    const result = applyTypingAutocomplete(model, '', 0);
    assert.equal(result?.value, 'println("Shakira")');
    assert.equal(result?.cursor, 'println("Shakira")'.length);
  });

  it('conclui pelos caracteres significativos após comentários e espaços estruturais', () => {
    const source = [
      '#include <iostream>',
      '',
      'int main() {',
      '    // Comentario de linha simples',
      '    std::cout << "waka waka he he" << std::endl;',
      '',
      '    /*',
      '     * Comentario multilinha em C++',
      '     * Saudacao a Shakira',
      '     */',
      '    std::cout << "Shakira" << std::endl;',
    ].join('\n');
    const typingText = stripCommentsForTyping(source, 'cpp');
    const model = createTypingSessionModel(source, typingText);
    let input = '';
    for (const char of typingText) {
      if (/\s/.test(char)) continue;
      input = autoAdvanceLineBreaks(model, normalizeSequentialInput(model, input + char));
    }
    const stats = getTypingStats(model, input);
    assert.equal(stats.completed, true);
    assert.equal(stats.progress, 100);
  });

  it('completa o token atravessando a quebra de linha', () => {
    const model = createTypingSessionModel('first;\nsecond;', 'first;\nsecond;');
    const result = applyTypingAutocomplete(model, 'first;', 6);
    assert.equal(result?.value, 'first;\nsecond;');
    assert.equal(result?.cursor, 'first;\nsecond;'.length);
  });

  it('não considera concluída uma fonte sem caracteres digitáveis', () => {
    const source = '# apenas comentário';
    const model = createTypingSessionModel(source, stripCommentsForTyping(source, 'python'));
    assert.deepEqual(getTypingStats(model, ''), {
      correctChars: 0,
      totalChars: 0,
      progress: 0,
      accuracy: 0,
      completed: false,
    });
  });
});

describe('motor de reconstrução', () => {
  it('reinicia sem travar quando a fonte tem uma linha', () => {
    const engine = createCodeReconstructionEngine('return 1');
    const progress = engine.reset();
    assert.equal(progress.totalLines, 1);
    assert.deepEqual(engine.getState().order, [0]);
  });

  it('preserva linhas bloqueadas ao mover as demais', () => {
    assert.deepEqual(moveWithinUnlockedPool([2, 0, 1, 3], new Set([0, 3]), 2, 0), [1, 0, 2, 3]);
  });

  it('não revela posições corretas antes de verificar', () => {
    const engine = createCodeReconstructionEngine('a\nb\nc', { random: () => 0.999 });
    assert.deepEqual(engine.getState().order, [0, 1, 2]);
    assert.deepEqual(engine.getProgress(), { hits: 0, totalLines: 3, percent: 0, completed: false });
  });

  it('bloqueia linhas corretas e calcula progresso na verificação', () => {
    const engine = createCodeReconstructionEngine('a\nb\nc', { random: () => 0.999 });
    engine.move(0, 1);
    const result = engine.verify();
    assert.ok(result.hits >= 1);
    assert.equal(result.totalLines, 3);
    assert.equal(result.percent, calculateProgress(result.order, result.lockedLineIds).percent);
  });

  it('preserva linhas vazias e newline final, normalizando CRLF como no motor original', () => {
    assert.deepEqual(splitSourceLines('a\r\n\r\nb\r\n'), ['a', '', 'b', '']);
    assert.deepEqual(splitSourceLines(''), []);
  });

  it('não permite mover linha bloqueada ou posição inválida nem mutar a ordem original', () => {
    const sourceOrder = [2, 0, 1, 3];
    assert.deepEqual(moveWithinUnlockedPool(sourceOrder, [0], 1, 3), sourceOrder);
    assert.deepEqual(moveWithinUnlockedPool(sourceOrder, [], -1, 2), sourceOrder);
    assert.deepEqual(moveWithinUnlockedPool(sourceOrder, [], 1, 9), sourceOrder);
    assert.deepEqual(moveWithinUnlockedPool(sourceOrder, [], 1.5, 2), sourceOrder);
    assert.deepEqual(sourceOrder, [2, 0, 1, 3]);
  });

  it('conclui, protege o estado contra mutação externa e limpa bloqueios ao reiniciar', () => {
    const engine = createCodeReconstructionEngine('a\nb', { random: () => 0.999 });
    assert.equal(engine.verify().completed, true);
    const state = engine.getState();
    state.order.reverse();
    state.sourceLines[0] = 'alterado';
    state.lockedLineIds.length = 0;
    assert.deepEqual(engine.getState().order, [0, 1]);
    assert.deepEqual(engine.getSourceLines(), ['a', 'b']);
    assert.equal(engine.getProgress().hits, 2);
    assert.equal(engine.reset().hits, 0);
    assert.equal(engine.getProgress().completed, false);
  });
});
