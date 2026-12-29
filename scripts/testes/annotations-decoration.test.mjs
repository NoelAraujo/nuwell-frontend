// MEMÓRIA: não remover este import. Use npm test -- scripts/annotations-decoration.test.mjs;
// systemd-run limita toda a árvore a 4 GiB, sem swap. Ver docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { projetarChave } from '../../src/lib/math/annotations/decoration.ts';
import { posicionarAnotacoes, rotasAnotacoes } from '../../src/lib/math/annotations/layout.ts';

const alvo = { x: 0.4, y: 0.4, largura: 0.2, altura: 0.2 };
const nota = (x, y, largura = 0.18, altura = 0.1) => ({
  x,
  y,
  largura,
  altura,
  pendente: false,
  comentario: { id: 'nota', alvo: 'alvo', titulo: 'Termo' },
});

test('chave fica voltada para a legenda, inclusive quando ela está à esquerda ou à direita', () => {
  for (const [note, side] of [
    [nota(0.08, 0.45), 'left'],
    [nota(0.75, 0.45), 'right'],
    [nota(0.4, 0.1), 'above'],
    [nota(0.4, 0.8), 'below'],
  ]) {
    const { inicio } = projetarChave(alvo, note, 1000, 600);
    if (side === 'left') assert.ok(inicio.x < alvo.x);
    if (side === 'right') assert.ok(inicio.x > alvo.x + alvo.largura);
    if (side === 'above') assert.ok(inicio.y < alvo.y);
    if (side === 'below') assert.ok(inicio.y > alvo.y + alvo.altura);
  }
});

test('chave respeita o intervalo entre o termo e a legenda em vez de entrar no cartão', () => {
  const box = { x: 0.365, y: 0.3, largura: 0.07, altura: 0.3 };
  const note = nota(0.07, 0.4, 0.282, 0.1);
  const { inicio } = projetarChave(box, note, 1000, 600);
  assert.ok(inicio.x > note.x + note.largura);
  assert.ok(inicio.x < box.x);
});

test('curvas da chave permanecem no canvas em diferentes proporções e próximos às bordas', () => {
  for (const [width, height] of [
    [100, 70],
    [1000, 600],
    [350, 900],
  ]) {
    for (const box of [
      alvo,
      { x: 0, y: 0, largura: 0.2, altura: 0.2 },
      { x: 0.8, y: 0.8, largura: 0.2, altura: 0.2 },
    ]) {
      const shape = projetarChave(box, nota(0.7, 0.15), width, height);
      const numbers = shape.chave.match(/-?\d+(?:\.\d+)?(?:e[+-]?\d+)?/gi).map(Number);
      assert.ok(
        numbers.length > 8 &&
          numbers.every((value) => Number.isFinite(value) && value >= -1e-7 && value <= 1000 + 1e-7),
        shape.chave,
      );
    }
  }
});

test('chave reaproveita a composição automática da seta e seu conector parte da ponta', () => {
  const doc = {
    estilo: 'chamadas',
    alvos: [{ id: 'alvo', seletor: { tipo: 'trecho', inicio: 0, fim: 1, latex: 'x' } }],
    comentarios: [{ id: 'nota', alvo: 'alvo', titulo: 'Termo' }],
  };
  const options = { formula: alvo, medidas: { nota: { largura: 180, altura: 60 } } };
  const arrows = posicionarAnotacoes(doc, { alvo }, 1000, 600, options);
  const braces = posicionarAnotacoes({ ...doc, estilo: 'chaves' }, { alvo }, 1000, 600, options);
  assert.deepEqual(braces, arrows);
  const [route] = rotasAnotacoes('chaves', braces, { alvo }, 1000, 600, alvo);
  assert.deepEqual(route.pontos[0], projetarChave(alvo, braces[0], 1000, 600).inicio);
  assert.ok(route.pontos.every((point) => point.x >= 0 && point.x <= 1 && point.y >= 0 && point.y <= 1));
});
