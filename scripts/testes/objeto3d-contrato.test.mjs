// MEMÓRIA: não remover este import. Execute via npm test -- scripts/objeto3d-contrato.test.mjs.
// systemd-run limita Node + Vite + Chrome; veja docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  criarDadosObjeto3d,
  completarDadosObjeto3d,
  validarDadosObjeto3d,
  LIMITES_OBJETO3D,
} from '../../src/lib/blocos/objeto3d/modelo.ts';
import { blocoNovo, TIPOS, TIPOS_INSERIVEIS } from '../../src/lib/deck/catalogo.ts';
import { parsear, paraNDJSON, validar } from '../../src/lib/deck/ndjson.ts';
import { ESQUEMA_REGISTROS } from '../../src/lib/deck/esquema.ts';
import { duplicarBloco, duplicarSlide } from '../../src/lib/deck/editar.ts';
import { sangriaDoSlide } from '../../src/lib/deck/sangria.ts';
import { collectSlideFragments } from '../../src/lib/slides/slideFragments.ts';
const wire = (d = {}, T = 'objeto3d') =>
  [
    { f: 'nuwell/deck/1', v: 3, t: 'Objeto 3D' },
    {
      i: 's0000001',
      T: 'slide',
      d: { categoria: 'Objeto 3D' },
      g: { base: 'coluna', colunas: [1], linhas: [1], areas: [['modelo']] },
    },
    { i: 'modelo', T, d },
  ]
    .map((r) => JSON.stringify(r))
    .join('\n') + '\n';
const ler = (d = {}) => {
  const r = parsear(wire(d));
  assert.equal(r.ok, true, r.erro);
  return r.deck;
};
const rotulo = () => ({
  id: 'ponto-1',
  texto: 'Válvula',
  ponto: { x: 0.1, y: -0.2, z: 0.3 },
  caixa: { x: 0.8, y: 0.4 },
});

test('objeto3d: defaults independentes, estado vazio e giro livre; inserção integrada ao estúdio', () => {
  assert.ok(TIPOS.includes('objeto3d'));
  assert.ok(TIPOS_INSERIVEIS.includes('objeto3d'));
  const a = blocoNovo('objeto3d', 'a');
  const b = criarDadosObjeto3d();
  a.data.camera.alvo.x = 0.2;
  assert.equal(b.camera.alvo.x, 0);
  assert.equal(b.modelo.arquivo, '');
  assert.equal(b.camera.permitirGiro, true);
  assert.equal(validarDadosObjeto3d(b), null);
  const deck = ler();
  assert.equal(validar(deck).ok, true, JSON.stringify(validar(deck).erros));
  assert.deepEqual(parsear(paraNDJSON(deck)).deck, deck);
  assert.equal(sangriaDoSlide(deck.slides[0]), null);
});

test('objeto3d: todas as escolhas persistem sem perda, inclusive IDs e assets', () => {
  const dados = criarDadosObjeto3d();
  Object.assign(dados.modelo, {
    arquivo: 'modelos/coracao.glb',
    nome: 'Coração',
    escala: 2,
    orientacao: { x: 90, y: -90, z: 180 },
    pivo: { x: 0.2, y: 0, z: 0 },
  });
  dados.credito = { autor: 'Autora', licenca: 'CC BY 4.0', fonte: 'https://example.org/modelo', exigeAtribuicao: true };
  dados.camera = {
    azimute: -160,
    elevacao: 40,
    distancia: 3,
    alvo: { x: 0.1, y: 0.2, z: 0.3 },
    permitirGiro: false,
    zoomMin: 1,
    zoomMax: 8,
  };
  dados.luz = { predefinicao: 'contraste', intensidade: 2, sombraContato: false };
  dados.fundo = { tipo: 'tema', cor: '#123456' };
  dados.animacao = { clipe: 'Batimento', laco: false, velocidade: 0.5 };
  dados.rotacao = { eixo: 'z', velocidade: -30, modo: 'automatica', pausarAoInteragir: false };
  dados.rotulos = [rotulo()];
  dados.poster = { imagem: 'imagens/coracao.png', proporcao: 1.5 };
  const deck = ler(dados);
  const raw = paraNDJSON(deck);
  const r = parsear(raw);
  assert.equal(r.ok, true, r.erro);
  assert.deepEqual(r.deck.slides[0].blocks[0].data, dados);
  assert.equal(paraNDJSON(r.deck), raw);
  const copia = duplicarBloco(deck.slides[0], 'modelo');
  assert.ok(copia);
  copia.slide.blocks[1].data.rotulos[0].ponto.x = -0.5;
  assert.equal(deck.slides[0].blocks[0].data.rotulos[0].ponto.x, 0.1);
  assert.equal(copia.slide.blocks[1].data.modelo.arquivo, dados.modelo.arquivo);
  const slides = duplicarSlide(deck.slides, 0);
  assert.ok(slides);
  slides.slides[1].blocks[0].data.modelo.orientacao.x = 0;
  assert.equal(deck.slides[0].blocks[0].data.modelo.orientacao.x, 90);
  assert.deepEqual(
    collectSlideFragments(deck.slides[0], { text: 'word', list: 'item', code: 'line', table: 'row', equation: 'line' }),
    [{ blockId: 'modelo', part: '$block' }],
  );
});

test('objeto3d: dados parciais completam ausências sem mascarar erro; decks antigos abrem', () => {
  const dados = { modelo: { nome: 'Modelo sem arquivo' }, camera: { permitirGiro: false } };
  const copia = structuredClone(dados);
  const deck = ler(dados);
  assert.deepEqual(dados, copia);
  assert.equal(deck.slides[0].blocks[0].data.modelo.arquivo, '');
  assert.equal(deck.slides[0].blocks[0].data.camera.permitirGiro, false);
  assert.equal(completarDadosObjeto3d({ camera: null }).camera, null);
  const r = parsear(wire({ texto: 'Deck antigo' }, 'texto'));
  assert.equal(r.ok, true, r.erro);
  assert.equal(r.deck.slides[0].blocks[0].data.texto, 'Deck antigo');
});

test('objeto3d: rejeita valores inválidos na leitura, validação e escrita', () => {
  const invalidos = [
    { camera: null },
    { modelo: { escala: 0 } },
    { camera: { azimute: 181 } },
    { camera: { elevacao: 90 } },
    { camera: { alvo: { x: 1 } } },
    { camera: { zoomMin: 4, zoomMax: 3 } },
    { camera: { distancia: 20 } },
    { luz: { intensidade: -1 } },
    { fundo: { cor: 'red' } },
    { animacao: { velocidade: 0 } },
    { rotacao: { eixo: 'w' } },
    { cameraAtual: {} },
    { camera: { arrastando: true } },
    { rotulos: [rotulo(), rotulo()] },
    { rotulos: [{ ...rotulo(), id: '' }] },
    { rotulos: [{ ...rotulo(), texto: 'x'.repeat(LIMITES_OBJETO3D.textoRotulo + 1) }] },
    { rotulos: [{ ...rotulo(), ponto: { x: 0, y: 0 } }] },
    { rotulos: [{ ...rotulo(), caixa: { x: 100, y: 0 } }] },
    { rotulos: Array.from({ length: LIMITES_OBJETO3D.rotulos + 1 }, (_, i) => ({ ...rotulo(), id: `p${i}` })) },
    ...[
      'blob:123',
      'data:model/gltf-binary;base64,AA',
      '/tmp/a.glb',
      'modelos/../a.glb',
      'https://example.org/a.glb',
      'modelos/a.obj',
    ].map((arquivo) => ({ modelo: { arquivo } })),
    { poster: { imagem: '', proporcao: 1 } },
    { poster: { imagem: 'blob:123', proporcao: 1 } },
  ];
  for (const d of invalidos) {
    const r = parsear(wire(d));
    assert.equal(r.ok, false, JSON.stringify(d));
    assert.match(r.erro, /Linha 3.*modelo.*objeto3d/);
    const deck = ler();
    deck.slides[0].blocks[0].data = completarDadosObjeto3d(d);
    assert.equal(validar(deck).ok, false, JSON.stringify(d));
    assert.throws(() => paraNDJSON(deck), /objeto3d/);
  }
  for (const valor of [Infinity, NaN, -Infinity])
    assert.match(validarDadosObjeto3d({ modelo: { escala: valor } }), /limites/);
});

test('objeto3d: esquema fechado publicado e sem limites de tamanho do GLB', () => {
  const esquema = ESQUEMA_REGISTROS.oneOf.find((r) => r.properties?.T?.const === 'objeto3d').properties.d;
  assert.equal(esquema.additionalProperties, false);
  assert.equal(esquema.properties.rotulos.maxItems, 32);
  assert.equal(esquema.properties.rotulos.items.properties.texto.maxLength, 240);
  assert.equal(esquema.properties.modelo.properties.arquivo.maxLength, undefined);
  assert.equal(esquema.properties.modelo.properties.bytes, undefined);
});
