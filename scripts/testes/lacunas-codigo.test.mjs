import assert from 'node:assert/strict';
import test from 'node:test';
import {
  extrairEsqueletoLacunas,
  inserirIntervaloLacuna,
  reconstruirCodigoLacunas,
  removerIntervaloLacuna,
  sugerirLacunasPorDificuldade,
  validarIntervalosLacunas,
} from '../../src/lib/blocos/codigo/atividades/lacunasCodigo.ts';
import { montarPedidoInicioAtividadeCodigo } from '../../src/lib/blocos/codigo/atividades/prepararAtividade.ts';

test('extrairEsqueletoLacunas e reconstruirCodigoLacunas preservam texto exato e não vazam gabarito', () => {
  const source = 'def calcular_media(notas):\n    total = sum(notas)\n    return total / len(notas)\n';
  const g1 = { start: source.indexOf('sum(notas)'), end: source.indexOf('sum(notas)') + 'sum(notas)'.length };
  const g2 = { start: source.indexOf('len(notas)'), end: source.indexOf('len(notas)') + 'len(notas)'.length };

  assert.equal(validarIntervalosLacunas(source, [g1, g2]), true);
  const { segments, meta, skeleton } = extrairEsqueletoLacunas(source, [g1, g2]);

  assert.equal(segments.length, 3);
  assert.equal(meta.length, 2);
  assert.equal(skeleton.includes('sum(notas)'), false);
  assert.equal(skeleton.includes('len(notas)'), false);

  const rebuilt = reconstruirCodigoLacunas(segments, ['sum(notas)', 'len(notas)']);
  assert.equal(rebuilt, source);

  // Respostas com tamanho diferente e UTF-8
  const custom = reconstruirCodigoLacunas(segments, ['sum(notas) # café', 'max(1, len(notas))']);
  assert.equal(custom.includes('sum(notas) # café'), true);
  assert.equal(custom.includes('max(1, len(notas))'), true);
});

test('inserirIntervaloLacuna rejeita vazio e sobreposto e mantém ordenação', () => {
  const source = 'const a = 1 + 2;\nconst b = a * 3;';
  const r1 = inserirIntervaloLacuna(source, [], { start: 27, end: 32 });
  assert.equal(r1.ok, true);
  if (!r1.ok) return;

  const rOverlap = inserirIntervaloLacuna(source, r1.gaps, { start: 25, end: 29 });
  assert.equal(rOverlap.ok, false);
  if (!rOverlap.ok) assert.equal(rOverlap.motivo, 'sobreposto');

  const rEmpty = inserirIntervaloLacuna(source, r1.gaps, { start: 5, end: 6 });
  assert.equal(rEmpty.ok, false);
  if (!rEmpty.ok) assert.equal(rEmpty.motivo, 'vazio');

  const r2 = inserirIntervaloLacuna(source, r1.gaps, { start: 10, end: 15 });
  assert.equal(r2.ok, true);
  if (!r2.ok) return;
  assert.deepEqual(r2.gaps, [
    { start: 10, end: 15 },
    { start: 27, end: 32 },
  ]);

  assert.deepEqual(removerIntervaloLacuna(r2.gaps, 0), [{ start: 27, end: 32 }]);
});

test('sugerirLacunasPorDificuldade sugere 1, 2 e 3 lacunas válidas em Python e JS', () => {
  const py = [
    '# média',
    'def calcular_media(notas):',
    '    total = sum(notas)',
    '    media = total / len(notas)',
    '    return round(media, 2)',
  ].join('\n');

  const easy = sugerirLacunasPorDificuldade(py, 'python', 'easy');
  const med = sugerirLacunasPorDificuldade(py, 'python', 'medium');
  const hard = sugerirLacunasPorDificuldade(py, 'python', 'hard');

  assert.equal(easy.length, 1);
  assert.equal(med.length, 2);
  assert.equal(hard.length, 3);
  assert.equal(validarIntervalosLacunas(py, hard), true);
});

test('montarPedidoInicioAtividadeCodigo inclui campos de gaps quando mode=gaps', () => {
  const source = 'const x = 40 + 2;\nconsole.log(x);';
  const req = montarPedidoInicioAtividadeCodigo({
    sessionId: 'TEST1234',
    slideId: '1:b1',
    slideTitle: 'Soma',
    language: 'javascript',
    sourceCode: source,
    mode: 'gaps',
    gaps: [{ start: 10, end: 16 }],
    instructions: 'Complete a soma.',
    allowRun: true,
    allowRetry: false,
    durationSeconds: 300,
    maxStudents: 30,
  });

  assert.equal(req.mode, 'gaps');
  assert.deepEqual(req.gaps, [{ start: 10, end: 16 }]);
  assert.equal(req.instructions, 'Complete a soma.');
  assert.equal(req.allowRun, true);
  assert.equal(req.allowRetry, false);
});
