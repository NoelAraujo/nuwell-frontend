// MEMÓRIA: manter o portão. npm test -- scripts/dispositivo-contrato.test.mjs.
import '../exigir-limite-memoria.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { blocoNovo, CAPACIDADE_SANGRIA, TIPOS, TIPOS_INSERIVEIS } from '../../src/lib/deck/catalogo.ts';
import { parsear, paraNDJSON, validar } from '../../src/lib/deck/ndjson.ts';
import { ESQUEMA_REGISTROS } from '../../src/lib/deck/esquema.ts';
import { duplicarBloco } from '../../src/lib/deck/editar.ts';
import { sangriaDoSlide } from '../../src/lib/deck/sangria.ts';
import { ferramentasDoTipo } from '../../src/lib/block-studio/catalogo.ts';
import { collectSlideFragments } from '../../src/lib/slides/slideFragments.ts';
const wire = (d = {}) =>
  [
    { f: 'nuwell/deck/1', v: 3, t: 'Dispositivo' },
    {
      i: 's0000001',
      T: 'slide',
      d: { categoria: 'Dispositivo' },
      g: { base: 'coluna', colunas: [1], linhas: [1], areas: [['aparelho']] },
    },
    { i: 'aparelho', T: 'dispositivo', d },
  ]
    .map((r) => JSON.stringify(r))
    .join('\n') + '\n';
const ler = (d = {}) => {
  const r = parsear(wire(d));
  assert.equal(r.ok, true, r.erro);
  return r.deck;
};

test('dispositivo disponível para inserção com as seis ferramentas do estúdio', () => {
  assert.ok(TIPOS.includes('dispositivo'));
  assert.ok(TIPOS_INSERIVEIS.includes('dispositivo'));
  assert.equal(CAPACIDADE_SANGRIA.dispositivo, 'opcional');
  const b = blocoNovo('dispositivo', 'aparelho');
  assert.equal(b.type, 'dispositivo');
  assert.equal(b.data.aparelho, 'celular');
  assert.equal(b.data.telas.principal.imagem, '');
  assert.deepEqual(
    ferramentasDoTipo('dispositivo').map((t) => t.id),
    ['deviceType', 'deviceScreens', 'deviceAngle', 'deviceSize', 'deviceAppearance', 'deviceBehavior'],
  );
});
test('bloco sem imagem lê, edita, grava sem defaults e reabre', () => {
  const deck = ler();
  assert.equal(validar(deck).ok, true);
  assert.deepEqual(JSON.parse(paraNDJSON(deck).trim().split('\n').at(-1)).d, {});
  const b = deck.slides[0].blocks[0];
  b.data.tamanho = 300;
  b.data.deslocamento.x = -0.5;
  const r = parsear(paraNDJSON(deck));
  assert.equal(r.ok, true, r.erro);
  assert.equal(r.deck.slides[0].blocks[0].data.tamanho, 300);
  assert.equal(r.deck.slides[0].blocks[0].data.deslocamento.x, -0.5);
});
test('tamanho e deslocamento inválidos são recusados antes de completar defaults e antes de gravar', () => {
  for (const d of [{ tamanho: 29 }, { tamanho: 401 }, { deslocamento: { x: 1.01 } }, { deslocamento: { y: -1.01 } }]) {
    const r = parsear(wire(d));
    assert.equal(r.ok, false);
    assert.match(r.erro, /Linha 3.*aparelho/);
  }
  const deck = ler();
  deck.slides[0].blocks[0].data.tamanho = Infinity;
  assert.equal(validar(deck).ok, false);
  assert.throws(() => paraNDJSON(deck), /tamanho/);
});
test('duplicação é profunda e preserva referências; dispositivo é um único fragmento', () => {
  const deck = ler({ telas: { principal: { imagem: 'imagens/tela.svg', alt: 'Tela do aplicativo' } } });
  const slide = deck.slides[0];
  const copia = duplicarBloco(slide, 'aparelho');
  assert.ok(copia);
  copia.slide.blocks[1].data.pose.rotacao = 70;
  assert.notEqual(slide.blocks[0].data.pose.rotacao, 70);
  assert.equal(copia.slide.blocks[1].data.telas.principal.imagem, 'imagens/tela.svg');
  assert.deepEqual(
    collectSlideFragments(slide, { text: 'word', list: 'item', code: 'line', table: 'row', equation: 'line' }),
    [{ blockId: 'aparelho', part: '$block' }],
  );
});
test('sangria de dispositivo exige escolha explícita e um único bloco', () => {
  const slide = ler().slides[0];
  assert.equal(sangriaDoSlide(slide), null);
  slide.blocks[0].data.sangria = true;
  assert.deepEqual(sangriaDoSlide(slide), { id: 'aparelho', rotulos: false });
  slide.blocks.push(blocoNovo('texto', 'texto'));
  assert.equal(sangriaDoSlide(slide), null);
});
test('schema registra limites e decks antigos continuam válidos', () => {
  const schema = ESQUEMA_REGISTROS.oneOf.find((r) => r.properties?.T?.const === 'dispositivo').properties.d;
  assert.equal(schema.additionalProperties, false);
  assert.deepEqual([schema.properties.tamanho.minimum, schema.properties.tamanho.maximum], [30, 400]);
  const raw = wire().replace('"T":"dispositivo","d":{}', '"T":"texto","d":{"texto":"Deck antigo"}');
  const r = parsear(raw);
  assert.equal(r.ok, true, r.erro);
  assert.equal(r.deck.slides[0].blocks[0].type, 'texto');
});
