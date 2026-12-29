// MEMÓRIA: não remover este import. Use npm test -- scripts/titulo-ndjson.test.mjs;
// systemd-run limita toda a árvore a 4 GiB, sem swap. Ver docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { abrir, paraNDJSON, validar } from '../../src/lib/deck/ndjson.ts';
import { transacao } from '../../src/lib/deck/operacoes.ts';
import { ajustarFormatacao } from '../../src/lib/blocos/titulo/texto.ts';
import { montarEditorTitulo } from '../../src/lib/blocos/titulo/controlador.js';
import {
  encodeRich,
  decodeRich,
  titleDataFromWire,
  titleDataToWire,
  validarDadosTitulo,
  validarEstiloTitulo,
} from '../../src/lib/blocos/titulo/ndjson.ts';

const PYTHON_CODEC = new URL('../../src/lib/blocos/titulo/python/titulo_ndjson.py', import.meta.url).pathname;
const deck = (data) => ({
  titulo: 'Deck',
  slides: [
    {
      id: 1,
      layout: 'coluna',
      square: false,
      category: 'X',
      number: '01',
      footer: '',
      blocks: [{ id: 'intro', type: 'titulo', data }],
      grid: { colunas: [1], linhas: [1], areas: [['intro']] },
    },
  ],
});

function pythonEncode(input) {
  const directory = mkdtempSync(join(tmpdir(), 'title-codec-'));
  const file = join(directory, 'input.json');
  writeFileSync(file, JSON.stringify(input));
  try {
    return spawnSync('python3', [PYTHON_CODEC, 'encode', file], { encoding: 'utf8' });
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
}

test('rich canoniza runs, sobreposições e offsets UTF-16', () => {
  const text = 'A😀B';
  const marks = [
    { start: 1, end: 3, bold: true },
    { start: 1, end: 3, color: '#abc' },
  ];
  const wire = encodeRich(text, marks);
  assert.deepEqual(wire, ['A', { t: '😀', a: { bold: true, color: '#aabbcc' } }, 'B']);
  assert.deepEqual(decodeRich(wire), {
    text,
    marks: [{ start: 1, end: 3, bold: true, color: '#aabbcc' }],
  });
});

test('controlador recusa markup e documentos iniciais inválidos antes de criar estado', () => {
  const callbacks = { onapply() {}, oncancel() {}, onpreview() {} };
  const root = { querySelector: () => ({}) };
  const model = { id: 'title', title: 'Título', subtitle: '' };

  assert.throws(
    () => montarEditorTitulo({ querySelector: () => null }, { ...callbacks, initial: { blocks: [model] } }),
    /markup esperado/,
  );
  assert.throws(() => montarEditorTitulo(root, { ...callbacks, initial: { blocks: [] } }), /ao menos um bloco/);
  assert.throws(
    () => montarEditorTitulo(root, { ...callbacks, initial: { blocks: [model, model] } }),
    /Identificador inválido ou repetido/,
  );
});

test('propriedade: round-trip rich e canonização são estáveis em textos Unicode gerados', () => {
  const alphabet = ['a', 'ç', '😀', '𝄞', '\n', ' '];
  const colors = ['#123456', '#abcdef', '#aabbcc'];

  for (let sample = 1; sample <= 96; sample++) {
    const text = Array.from(
      { length: 1 + (sample % 19) },
      (_, index) => alphabet[(sample * 31 + index * 17 + index * index) % alphabet.length],
    ).join('');
    const boundaries = [0];
    for (const character of text) boundaries.push(boundaries.at(-1) + character.length);

    const marks = [];
    for (let index = 0; index < boundaries.length - 1; index++) {
      const end = boundaries[Math.min(index + 2, boundaries.length - 1)];
      if ((sample + index) % 3 === 0) marks.push({ start: boundaries[index], end, bold: true });
      if ((sample * 3 + index) % 7 === 0) {
        marks.push({
          start: boundaries[index],
          end: boundaries[index + 1],
          color: colors[(sample + index) % colors.length],
        });
      }
    }

    const encoded = encodeRich(text, marks);
    const decoded = decodeRich(encoded);
    assert.equal(decoded.text, text, `texto preservado no caso ${sample}`);
    assert.deepEqual(encodeRich(decoded.text, decoded.marks), encoded, `forma canônica idempotente no caso ${sample}`);
  }
});

test('deck abre e salva rich sem trocar o modelo interno; operações preservam extras', () => {
  const data = {
    titulo: 'Olá 😀',
    subtitulo: 'linha',
    formatacao: { titulo: [{ start: 4, end: 6, bold: true, accent: true }], subtitulo: [] },
    tipoVisual: 'Texto',
    descricao: 'Descrição',
    legado: { mantido: true },
  };
  const source = deck(data);
  source.slides[0].blocks[0].aparencia = { titulo: { align: 'left', accentColor: '#ABC', gap: 1.2 } };
  assert.equal(validar(source).ok, true);
  const saved = paraNDJSON(source);
  assert.match(saved, /"titulo":\{"accentColor":"#aabbcc"\}/);
  assert.match(saved, /"titulo":\["Olá ",\{"t":"😀","a":\{"bold":true,"accent":true\}\}\]/);
  const opened = abrir(saved);
  assert.equal(opened.ok, true);
  assert.deepEqual(opened.deck.slides[0].blocks[0].data, data);

  const changed = transacao(opened.deck, [
    {
      op: 'set',
      s: 's0000001',
      i: 'intro',
      d: { titulo: 'Novo', formatacao: { titulo: [], subtitulo: [] } },
    },
  ]);
  assert.equal(changed.ok, true);
  assert.equal(changed.deck.slides[0].blocks[0].data.titulo, 'Novo');
  assert.equal(changed.deck.slides[0].blocks[0].data.legado.mantido, true);
});

test('valida marcas inclusive em texto vazio, resets, scripts, Unicode e estilo', () => {
  assert.throws(() => encodeRich('', [{ start: 0, end: 1, bold: true }]), /intervalo/);
  assert.throws(() => encodeRich('', null), /lista/);
  assert.deepEqual(
    encodeRich('abc', [
      { start: 0, end: 3, highlight: true },
      { start: 1, end: 2, highlight: false },
    ]),
    [{ t: 'a', a: { highlight: true } }, 'b', { t: 'c', a: { highlight: true } }],
  );
  assert.throws(
    () =>
      encodeRich('ab', [
        { start: 0, end: 2, superscript: true },
        { start: 0, end: 2, subscript: true },
      ]),
    /ambíguo/,
  );
  assert.match(validarDadosTitulo({ titulo: 'x', subtitulo: '', descricao: '\ud800' }), /surrogate/);
  assert.match(validarDadosTitulo({ titulo: '\ud800', subtitulo: '' }), /surrogate/);
  assert.match(
    validarDadosTitulo({
      titulo: '😀',
      subtitulo: '',
      formatacao: { titulo: [{ start: 1, end: 2, bold: true }], subtitulo: [] },
    }),
    /surrogate|intervalo/,
  );
  assert.match(validarEstiloTitulo({ gap: 3 }), /intervalo/);
  assert.equal(validarEstiloTitulo({ align: 'center', accentColor: '#abc' }), null);
  assert.equal(validarEstiloTitulo({ align: 'justify' }), null);
  const python = pythonEncode({ id: 'justificado', title: 'Título', subtitle: '', align: 'justify' });
  assert.equal(python.status, 0, python.stderr);
  assert.equal(JSON.parse(python.stdout.trimEnd().split('\n')[1]).aparencia.align, 'justify');
});

test('wire rejeita formatacao interna e preserva chaves legadas desconhecidas', () => {
  assert.throws(() => titleDataFromWire({ titulo: 'a', subtitulo: 'b', formatacao: {} }), /não é permitida/);
  for (const invalid of [null, undefined, [], 'texto', 7]) {
    assert.throws(() => titleDataFromWire(invalid), /dados de título precisam ser objeto/);
  }
  const internal = titleDataFromWire({ titulo: 'a', subtitulo: 'b', oldField: 7 });
  assert.equal(internal.oldField, 7);
  assert.deepEqual(titleDataToWire({ ...internal, titulo: 'c' }), { titulo: 'c', subtitulo: 'b', oldField: 7 });
});

test('codec TS e Python concordam nos registros e nos erros de validação', () => {
  const input = {
    id: 'intro',
    title: 'A😀Z',
    subtitle: 'sub',
    marks: {
      title: [{ start: 1, end: 3, bold: true, color: '#abc' }],
      subtitle: [],
    },
  };
  const python = pythonEncode(input);
  assert.equal(python.status, 0, python.stderr);
  const pythonRecords = python.stdout.trimEnd().split('\n').map(JSON.parse);
  const tsRecord = JSON.parse(
    paraNDJSON(
      deck({
        titulo: 'A😀Z',
        subtitulo: 'sub',
        formatacao: { titulo: input.marks.title, subtitulo: [] },
      }),
    ).split('\n')[2],
  );
  assert.deepEqual(pythonRecords[1].d, tsRecord.d);

  const invalid = pythonEncode({ ...input, marks: { title: [{ start: 2, end: 3, bold: true }], subtitle: [] } });
  assert.equal(invalid.status, 2);
  assert.match(invalid.stderr, /surrogate/);
});

test('edição de texto simples ajusta marcas com offsets UTF-16 e mantém padrões ao redor', () => {
  const original = {
    titulo: 'antes 😀depois',
    subtitulo: '',
    formatacao: {
      titulo: [
        { start: 6, end: 8, bold: true },
        { start: 8, end: 13, accent: true },
      ],
      subtitulo: [],
    },
  };
  const adjusted = ajustarFormatacao(original, { titulo: 'antes X😀depois' });
  assert.deepEqual(adjusted.formatacao.titulo, [
    { start: 7, end: 9, bold: true },
    { start: 9, end: 14, accent: true },
  ]);
});

test('replace-block converte o tipo mantendo ID, posição e transação desfazível', () => {
  const original = deck({ titulo: 'Cabeçalho', subtitulo: 'Detalhe' });
  const converted = transacao(original, [
    {
      op: 'replace-block',
      s: 's0000001',
      i: 'intro',
      bloco: { id: 'intro', type: 'texto', data: { texto: 'Cabeçalho\n\nDetalhe' } },
    },
  ]);
  assert.equal(converted.ok, true);
  assert.equal(converted.deck.slides[0].blocks[0].type, 'texto');
  assert.deepEqual(converted.deck.slides[0].grid.areas, [['intro']]);
  assert.equal(original.slides[0].blocks[0].type, 'titulo');
  const bad = transacao(original, [
    {
      op: 'replace-block',
      s: 's0000001',
      i: 'intro',
      bloco: { id: 'different', type: 'texto', data: { texto: 'x' } },
    },
  ]);
  assert.equal(bad.ok, false);
});
