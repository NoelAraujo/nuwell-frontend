// MEMÓRIA: não remover este import. Use npm test -- scripts/annotations-references.test.mjs;
// systemd-run limita toda a árvore a 4 GiB, sem swap. Ver docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { alvosReferenciados } from '../../src/lib/math/annotations/references.ts';
import { analisarEstruturaEquacao } from '../../src/lib/math/annotations/structure.ts';
import { registrarOrigensAnotacoes, reconciliarRascunhoAnotacoes } from '../../src/lib/math/annotations/draft.ts';
import { validarDocumentoAnotacoes } from '../../src/lib/math/annotations/document.ts';

test('remover uma nota não elimina a matriz de uma região pendente que pode ser restaurada', () => {
  const source = String.raw`\begin{matrix}a&b\\c&d\end{matrix}+x`;
  const matrix = analisarEstruturaEquacao(source).matrizes[0];
  const original = {
    estilo: 'proximos',
    alvos: [
      { id: 'm', seletor: { tipo: 'matriz', inicio: matrix.inicio, fim: matrix.fim, latex: matrix.latex } },
      { id: 'r', seletor: { tipo: 'regiaoMatriz', matriz: 'm', linhas: [0, 1], colunas: [0, 2] } },
    ],
    comentarios: [
      { id: 'nota', alvo: 'r', titulo: 'Região' },
      { id: 'outra', alvo: 'm', titulo: 'Remover' },
    ],
  };
  let origins = registrarOrigensAnotacoes(new Map(), original, source);
  const editedSource = source.replace('a&b', 'z&b');
  const edited = reconciliarRascunhoAnotacoes(original, source, editedSource, origins);
  assert.equal(edited.alvos[1].seletor.tipo, 'pendente');
  const comentarios = edited.comentarios.filter((item) => item.id !== 'outra');
  const usados = alvosReferenciados(comentarios, [], edited.alvos);
  const removed = { ...edited, comentarios, alvos: edited.alvos.filter((item) => usados.has(item.id)) };
  assert.deepEqual([...usados].sort(), ['m', 'r']);
  origins = registrarOrigensAnotacoes(origins, removed, editedSource);
  const restored = reconciliarRascunhoAnotacoes(removed, editedSource, source, origins);
  assert.equal(validarDocumentoAnotacoes(restored, source), null);
  assert.deepEqual(restored.alvos, original.alvos);
  assert.deepEqual(restored.comentarios, comentarios);
});

test('reassociação inclui a base que acabou de ser criada no conjunto candidato', () => {
  const alvos = [
    { id: 'r', seletor: { tipo: 'regiaoMatriz', matriz: 'nova', linhas: [0, 1], colunas: [0, 1] } },
    { id: 'nova', seletor: { tipo: 'matriz', inicio: 0, fim: 1, latex: 'x' } },
  ];
  const snapshot = JSON.stringify(alvos);
  assert.deepEqual([...alvosReferenciados([{ id: 'nota', alvo: 'r', titulo: 'Nota' }], [], alvos)].sort(), [
    'nova',
    'r',
  ]);
  assert.equal(JSON.stringify(alvos), snapshot);
});
