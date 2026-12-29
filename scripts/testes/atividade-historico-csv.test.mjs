// MEMÓRIA: não remover este import. Use npm test -- scripts/atividade-historico-csv.test.mjs.
import '../exigir-limite-memoria.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  construirRodadaDoProgresso,
  gerarCsvRodada,
  gerarCsvRodadas,
} from '../../src/lib/blocos/atividade/historicoRodadas.ts';

test('gera CSV de quiz com nome, alternativa, gabarito, resultado, pontuação e nota_10', () => {
  const progresso = {
    activity: {
      id: 'act-1',
      kind: 'quiz.multiple-choice',
      sessionId: '372U9SYE',
      sessionCode: '372U9SYE',
      slideId: '1:q1',
      title: 'Quiz 1',
      status: 'ended',
      startedAt: Date.UTC(2026, 11, 3, 21, 0, 0),
      endedAt: Date.UTC(2026, 11, 3, 21, 5, 0),
      endsAt: Date.UTC(2026, 11, 3, 21, 5, 0),
      durationSeconds: 300,
      maxStudents: 40,
      payload: {
        question: 'Quanto é 2 + 2?',
        options: [
          { id: 'a', text: '3' },
          { id: 'b', text: '4' },
        ],
        correctOptionId: 'b',
      },
    },
    students: [
      { studentId: 's1', studentName: 'Capivara Azul', optionId: 'b', status: 'answered' },
      { studentId: 's2', studentName: 'Ana, Lima', optionId: 'a', status: 'answered' },
      { studentId: 's3', studentName: '=SUM(A1:A2)', optionId: undefined, status: 'joined' },
    ],
    summary: { totalParticipants: 3, totalAnswered: 2, optionCounts: { a: 1, b: 1 } },
  };

  const rodada = construirRodadaDoProgresso(progresso, 1);
  assert.equal(rodada.totalParticipantes, 3);
  assert.equal(rodada.totalRespondidos, 2);
  assert.equal(rodada.totalAcertos, 1);
  assert.equal(rodada.corretaLetra, 'B');

  const csv = gerarCsvRodada(rodada);
  assert.ok(
    csv.startsWith('\uFEFFrodada,data_hora,sessao,aluno,alternativa,resposta,gabarito,resultado,pontuacao,nota_10'),
  );
  assert.match(csv, /Capivara Azul,B,4,B - 4,acertou,1,10/);
  assert.match(csv, /"Ana, Lima",A,3,B - 4,errou,0,0/);
  assert.match(csv, /'=SUM\(A1:A2\),,,B - 4,sem_resposta,0,0/);
});

test('gera CSV consolidado de múltiplas rodadas de resposta aberta sem imagens', () => {
  const base = (id, texto, comImagem) => ({
    activity: {
      id,
      kind: 'open-response.text',
      sessionId: 'ABCD2345',
      sessionCode: 'ABCD2345',
      slideId: '2:o1',
      title: 'Aberta',
      status: 'ended',
      startedAt: Date.UTC(2026, 11, 3, 21, 0, 0),
      endedAt: Date.UTC(2026, 11, 3, 21, 2, 0),
      endsAt: Date.UTC(2026, 11, 3, 21, 2, 0),
      durationSeconds: 120,
      maxStudents: 40,
      payload: { prompt: 'Explique', maxLength: 200, allowImage: true, allowText: true },
    },
    responses: [
      {
        studentId: 's1',
        studentName: 'Bia',
        text: texto,
        status: 'submitted',
        ...(comImagem ? { image: { contentKey: 'k1', mimeType: 'image/webp', sizeBytes: 1000 } } : {}),
      },
    ],
    summary: { totalParticipants: 1, totalSubmitted: 1, totalTyping: 0 },
  });

  const r1 = construirRodadaDoProgresso(base('a1', 'Resposta 1', true), 1);
  const r2 = construirRodadaDoProgresso(base('a2', 'Resposta 2', false), 2);
  const csv = gerarCsvRodadas([r1, r2]);
  assert.ok(csv.includes('rodada,data_hora,sessao,aluno,resposta,tem_imagem,status'));
  assert.match(csv, /1,[^,]+,ABCD-2345,Bia,Resposta 1,sim,enviada/);
  assert.match(csv, /2,[^,]+,ABCD-2345,Bia,Resposta 2,nao,enviada/);
});
