// MEMÓRIA: não remover este import. Execute via npm test -- scripts/vazado-contrato.test.mjs.
// systemd-run limita Node + Vite + Chrome; veja docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { blocoNovo, CAPACIDADE_SANGRIA, TIPOS, TIPOS_INSERIVEIS } from '../../src/lib/deck/catalogo.ts';
import { parsear, paraNDJSON, validar } from '../../src/lib/deck/ndjson.ts';
import { ESQUEMA_REGISTROS } from '../../src/lib/deck/esquema.ts';
import { duplicarBloco } from '../../src/lib/deck/editar.ts';
import { collectSlideFragments } from '../../src/lib/slides/slideFragments.ts';
const wire = (d = {}) =>
  [
    { f: 'nuwell/deck/1', v: 3, t: 'Texto vazado' },
    {
      i: 's0000001',
      T: 'slide',
      d: { categoria: 'ABERTURA' },
      g: { base: 'coluna', colunas: [1], linhas: [1], areas: [['abertura']] },
    },
    { i: 'abertura', T: 'vazado', d },
  ]
    .map((r) => JSON.stringify(r))
    .join('\n') + '\n';
const ler = (d = {}) => {
  const r = parsear(wire(d));
  assert.equal(r.ok, true, r.erro);
  return r.deck;
};

test('contrato reconhece vazado e libera inserção após renderizador e estúdio', () => {
  assert.ok(TIPOS.includes('vazado'));
  assert.equal(TIPOS_INSERIVEIS.includes('vazado'), true);
  assert.equal(CAPACIDADE_SANGRIA.vazado, 'automatica');
  const b = blocoNovo('vazado', 'abertura');
  assert.equal(b.type, 'vazado');
  assert.ok(b.data.texto.length > 0);
  assert.equal(b.data.fundo.tipo, 'cor');
});
test('dados incompletos e sem imagem reabrem sem gravar padrões', () => {
  const deck = ler();
  assert.equal(validar(deck).ok, true);
  assert.deepEqual(JSON.parse(paraNDJSON(deck).trim().split('\n').at(-1)).d, {});
  const incompleto = ler({ fundo: { tipo: 'imagem' } });
  assert.equal(incompleto.slides[0].blocks[0].data.fundo.imagem, '');
  assert.equal(parsear(paraNDJSON(incompleto)).ok, true);
});
test('alterações aninhadas e fórmula sobrevivem à leitura e gravação', () => {
  const d = {
    texto: 'Relatividade\n$E=mc^2$',
    fundo: { tipo: 'imagem', imagem: 'imagens/estrelas.webp', foco: { x: 0.2, y: 0.8 } },
    visual: { peso: 800 },
    efeitos: { matiz: 30 },
    tela: { modo: 'grade', rotulos: true },
  };
  const deck = ler(d);
  const reaberto = parsear(paraNDJSON(deck));
  assert.equal(reaberto.ok, true, reaberto.erro);
  assert.deepEqual(reaberto.deck.slides[0].blocks[0].data, deck.slides[0].blocks[0].data);
});
test('recusa inválidos antes dos defaults e também antes de gravar', () => {
  for (const d of [
    { texto: 'a\nb\nc\nd' },
    { texto: 'a'.repeat(81) },
    { fundo: { imagem: 'https://example.com/a.png' } },
    { efeitos: { saturacao: 3 } },
    { tela: { modo: 'outra' } },
    { movimento: { mouseX: 0.5 } },
  ]) {
    const r = parsear(wire(d));
    assert.equal(r.ok, false, JSON.stringify(d));
    assert.match(r.erro, /Linha 3.*abertura/);
  }
  const deck = ler();
  deck.slides[0].blocks[0].data.veu.opacidade = Infinity;
  assert.equal(validar(deck).ok, false);
  assert.throws(() => paraNDJSON(deck), /opacidade/);
});
test('duplicação profunda preserva referências e fragmentação é atômica', () => {
  const deck = ler({ fundo: { tipo: 'imagem', imagem: 'imagens/fundo.png' } });
  const slide = deck.slides[0];
  const copia = duplicarBloco(slide, 'abertura');
  assert.ok(copia);
  copia.slide.blocks[1].data.fundo.foco.x = 0.1;
  assert.notEqual(slide.blocks[0].data.fundo.foco.x, 0.1);
  assert.equal(copia.slide.blocks[1].data.fundo.imagem, 'imagens/fundo.png');
  assert.deepEqual(
    collectSlideFragments(slide, { text: 'word', list: 'item', code: 'line', table: 'row', equation: 'line' }),
    [{ blockId: 'abertura', part: '$block' }],
  );
});
test('schema estrito e compatibilidade com deck antigo', () => {
  const schema = ESQUEMA_REGISTROS.oneOf.find((r) => r.properties?.T?.const === 'vazado').properties.d;
  assert.equal(schema.additionalProperties, false);
  assert.ok(schema.properties.texto);
  assert.ok(schema.properties.tela);
  const r = parsear(wire().replace('"T":"vazado","d":{}', '"T":"texto","d":{"texto":"Antigo"}'));
  assert.equal(r.ok, true, r.erro);
  assert.equal(r.deck.slides[0].blocks[0].data.texto, 'Antigo');
});
