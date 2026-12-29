// MEMÓRIA: não remover este import. Use npm test -- scripts/beamer-model.test.mjs;
// systemd-run limita toda a árvore a 4 GiB, sem swap. Ver docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { abrir, paraNDJSON, VERSAO } from '../../src/lib/deck/ndjson.ts';
import { TIPOS, blocoNovo } from '../../src/lib/deck/catalogo.ts';
import { transacao, diferenciarDecks } from '../../src/lib/deck/operacoes.ts';
import { ESQUEMA_REGISTROS } from '../../src/lib/deck/esquema.ts';
const slide = (id = 1) => ({
  id,
  layout: 'coluna',
  square: false,
  category: 'Teste',
  number: String(id).padStart(2, '0'),
  footer: '',
  blocks: [blocoNovo('texto', 'intro')],
  grid: { colunas: [1], linhas: [1], areas: [['intro']], rolagem: true },
});
const deck = () => ({ titulo: 'Importada', slides: [slide()] });
test('v2 preserva metadados, origem e todas as famílias novas', () => {
  const d = deck();
  d.metadados = { autor: 'Ana', instituicao: 'USP', data: '2026', referencias: { a: 'Referência A' } };
  d.slides[0].secao = 'Parte I';
  d.slides[0].subsecao = 'Conceitos';
  d.slides[0].origem = { arquivo: 'main.tex', linha: 4 };
  for (const tipo of ['codigo', 'tabela', 'caixa', 'fonte']) d.slides[0].blocks.push(blocoNovo(tipo, tipo));
  d.slides[0].blocks.find((b) => b.type === 'tabela').data = { cabecalhos: ['A', 'B'], linhas: [['1', '2']] };
  const result = abrir(paraNDJSON(d));
  assert.equal(result.ok, true, result.erro);
  assert.deepEqual(result.deck, d);
  assert.equal(JSON.parse(paraNDJSON(d).split('\n')[0]).v, VERSAO);
  assert.equal(ESQUEMA_REGISTROS.oneOf.length, TIPOS.length + 2);
});
test('aceita somente v3; recusa v1, v2, versões inválidas, IDs instáveis e slides repetidos', () => {
  const text = paraNDJSON(deck());
  assert.equal(abrir(text).ok, true);
  for (const value of [1, 2, -1, 0, 1.5, 99])
    assert.equal(abrir(text.replace(`"v":${VERSAO}`, `"v":${value}`)).ok, false, `v${value} devia ser recusada`);
  assert.equal(abrir(text.replace('s0000001', 'sabcdefg')).ok, false);
  const lines = text.trim().split('\n');
  assert.equal(abrir([...lines, ...lines.slice(1)].join('\n')).ok, false);
});
test('transação valida estado final inteiro, permitindo bloco + grade juntos', () => {
  const original = deck(),
    saved = JSON.stringify(original);
  const result = transacao(original, [
    { op: 'insert', s: 's0000001', bloco: blocoNovo('codigo', 'code') },
    { op: 'grid', s: 's0000001', g: { colunas: [1], linhas: [1, 1], areas: [['intro'], ['code']] } },
  ]);
  assert.equal(result.ok, true, result.erro);
  assert.equal(result.deck.slides[0].blocks.length, 2);
  assert.equal(JSON.stringify(original), saved);
  const invalid = transacao(original, [
    { op: 'set', s: 's0000001', i: 'intro', d: { texto: 'Mudou' } },
    { op: 'grid', s: 's0000001', g: { colunas: [1], linhas: [1], areas: [['ausente']] } },
  ]);
  assert.equal(invalid.ok, false);
  assert.equal(JSON.stringify(original), saved);
});
test('recusa endereços inexistentes, remoção de dado obrigatório e tabela irregular', () => {
  for (const op of [
    { op: 'set', s: 's0000002', d: { footer: 'x' } },
    { op: 'set', s: 's0000001', i: 'intro', d: {}, unset: ['texto'] },
    { op: 'remove-slide', s: 's0000001' },
    { op: 'set', d: { slides: [] } },
  ])
    assert.equal(transacao(deck(), [op]).ok, false);
  const d = deck();
  d.slides[0].blocks = [{ id: 'tabela', type: 'tabela', data: { cabecalhos: ['A', 'B'], linhas: [['a']] } }];
  d.slides[0].grid.areas = [['tabela']];
  assert.equal(abrir(paraNDJSON(d)).ok, false);
});
test('diff reproduz alterações de conteúdo, metadados, composição e estrutura', () => {
  const before = deck(),
    after = deck();
  after.titulo = 'Nova';
  after.metadados = { autor: 'João' };
  after.slides = [slide(2), slide(1)];
  after.slides[1].blocks[0].data.texto = 'Alterada';
  after.slides[1].origem = { arquivo: 'a.tex' };
  after.slides[1].grid.rolagem = false;
  let applied = transacao(before, diferenciarDecks(before, after));
  assert.equal(applied.ok, true, applied.erro);
  after.slides.forEach((s, i) => (s.number = String(i + 1).padStart(2, '0')));
  assert.deepEqual(applied.deck, after);
  const structural = structuredClone(after);
  structural.slides.splice(1, 1);
  structural.slides[0].blocks.push(blocoNovo('fonte', 'raw'));
  applied = transacao(after, diferenciarDecks(after, structural));
  assert.equal(applied.ok, true, applied.erro);
  assert.deepEqual(applied.deck, structural);
  const textOnly = structuredClone(before);
  textOnly.slides[0].blocks[0].data.texto = 'Curto';
  const ops = diferenciarDecks(before, textOnly);
  assert.equal(ops.length, 1);
  assert.equal(ops[0].op, 'set');
  assert.equal(ops[0].i, 'intro');
  assert.ok(JSON.stringify(ops).length < paraNDJSON(textOnly).length);
});
test('arrays são substituídos e campos opcionais podem ser removidos', () => {
  const original = deck();
  original.slides[0].credit = 'Autor';
  original.slides[0].blocks.push(blocoNovo('lista', 'itens'));
  const result = transacao(original, [
    { op: 'set', s: 's0000001', d: {}, unset: ['credit'] },
    { op: 'set', s: 's0000001', i: 'itens', d: { itens: ['Um'] } },
  ]);
  assert.equal(result.ok, true, result.erro);
  assert.equal(result.deck.slides[0].credit, undefined);
  assert.deepEqual(result.deck.slides[0].blocks[1].data.itens, ['Um']);
});
