// MEMÓRIA: não remover este import. Use npm test -- scripts/comparacao-modelo.test.mjs;
// systemd-run limita toda a árvore a 4 GiB, sem swap. Ver docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  criarDadosComparacao,
  completarDadosComparacao,
  validarDadosComparacao,
  LIMITES_COMPARACAO,
} from '../../src/lib/blocos/comparacao/modelo.ts';
import { ESQUEMA_DADOS_COMPARACAO } from '../../src/lib/blocos/comparacao/esquema.ts';
import { ESQUEMA_REGISTROS } from '../../src/lib/deck/esquema.ts';
import { TIPOS, TIPOS_INSERIVEIS, blocoNovo } from '../../src/lib/deck/catalogo.ts';
import { abrir, parsear, paraNDJSON, validar } from '../../src/lib/deck/ndjson.ts';
import { duplicarBloco, duplicarSlide } from '../../src/lib/deck/editar.ts';
import { build } from 'esbuild';
// O módulo de movimento também importa o deck demonstrativo e sua imagem.
const movimento = await build({
  entryPoints: ['src/lib/deck/mover.ts'],
  bundle: true,
  write: false,
  format: 'esm',
  platform: 'node',
  loader: { '.webp': 'dataurl' },
  logLevel: 'silent',
});
const { moverEntreSlides } = await import(
  `data:text/javascript;base64,${Buffer.from(movimento.outputFiles[0].text).toString('base64')}`
);
import { transacao } from '../../src/lib/deck/operacoes.ts';
const copiar = (value) => JSON.parse(JSON.stringify(value));
const nota = (id = 'a1', camada = 'inicial') => ({
  id,
  camada,
  texto: 'Escamas',
  ponto: { x: 0.4, y: 0.6 },
  caixa: { x: 0.25, y: 0.8 },
});
const completo = () => ({
  ...criarDadosComparacao(),
  inicial: {
    ...criarDadosComparacao().inicial,
    imagem: 'imagens/exterior.png',
    descricao: 'Peixe por fora',
    credito: 'Autoria',
    transformacao: { encaixe: 'cobrir', ampliacao: 1.3, deslocamento: { x: -0.1, y: 0.2 } },
  },
  revelada: { ...criarDadosComparacao().revelada, imagem: '/api/projetos/demo/imagens/interior.webp' },
  anotacoes: [nota(), { ...nota('a2', 'revelada'), texto: 'Brânquias' }],
  revelacao: { direcao: 'horizontal', posicaoInicial: 37.5, modo: 'automatico', duracao: 8 },
});
const slide = (blocks, id = 1) => ({
  id,
  layout: 'coluna',
  category: 'Comparação',
  number: String(id).padStart(2, '0'),
  footer: '',
  square: false,
  blocks,
  grid: {
    colunas: [1],
    linhas: blocks.length ? blocks.map(() => 1) : [1],
    areas: blocks.length ? blocks.map((b) => [b.id]) : [['.']],
  },
});
const deck = (data = completo()) => ({
  titulo: 'Comparação',
  slides: [slide([{ id: 'comparacao', type: 'comparacao', data }])],
});
const wire = (data) =>
  [
    { f: 'nuwell/deck/1', v: 3, t: 'Teste' },
    { i: 's0000001', T: 'slide', d: { categoria: 'Teste' }, g: { colunas: [1], linhas: [1], areas: [['comparacao']] } },
    { i: 'comparacao', T: 'comparacao', d: data },
  ]
    .map((x) => JSON.stringify(x))
    .join('\n') + '\n';
// O PROTOCOLO-DECK.md foi removido; não há outro documento com a seção publicada.
// Preservamos aqui o exemplo NDJSON que ele divulgava, conferido contra o schema atual.
const EXEMPLO_PROTOCOLO =
  [
    { f: 'nuwell/deck/1', v: 3, t: 'Comparação do salmão' },
    {
      i: 's0000001',
      T: 'slide',
      d: { categoria: 'BIOLOGIA' },
      g: { base: 'coluna', colunas: [1], linhas: [1], areas: [['comparacao']] },
    },
    {
      i: 'comparacao',
      T: 'comparacao',
      d: {
        inicial: {
          imagem: 'imagens/exterior.png',
          nome: 'Exterior',
          descricao: 'Salmão visto de lado',
        },
        revelada: {
          imagem: 'imagens/interior.png',
          nome: 'Interior',
          descricao: 'Corte anatômico ilustrativo',
        },
        anotacoes: [
          {
            id: 'escamas',
            camada: 'inicial',
            texto: 'Escamas',
            ponto: { x: 0.4, y: 0.6 },
            caixa: { x: 0.3, y: 0.8 },
          },
          {
            id: 'branquias',
            camada: 'revelada',
            texto: 'Brânquias',
            ponto: { x: 0.8, y: 0.45 },
            caixa: { x: 0.85, y: 0.25 },
          },
        ],
        revelacao: { direcao: 'vertical', posicaoInicial: 50, modo: 'manual', duracao: 5 },
      },
    },
  ]
    .map((item) => JSON.stringify(item))
    .join('\n') + '\n';

test('defaults independentes: dois blocos e suas camadas não compartilham ajustes ou anotações', () => {
  const a = blocoNovo('comparacao', 'a');
  const b = blocoNovo('comparacao', 'b');
  assert.equal(validarDadosComparacao(a.data), null);
  a.data.inicial.transformacao.deslocamento.x = 0.3;
  a.data.anotacoes.push(nota());
  assert.equal(a.data.revelada.transformacao.deslocamento.x, 0);
  assert.equal(b.data.inicial.transformacao.deslocamento.x, 0);
  assert.deepEqual(b.data.anotacoes, []);
  assert.equal(b.data.revelacao.posicaoInicial, 50);
  assert.ok(TIPOS.includes('comparacao'));
  assert.ok(TIPOS_INSERIVEIS.includes('comparacao'));
});
test('round-trip de camadas, transformações, duas anotações, nomes e revelação não perde dados', () => {
  const input = deck();
  const before = copiar(input);
  const output = abrir(paraNDJSON(input));
  assert.equal(output.ok, true, output.erro);
  assert.deepEqual(output.deck, input);
  assert.deepEqual(input, before);
  assert.equal(paraNDJSON(output.deck), paraNDJSON(input));
});
test('bloco vazio ou com uma imagem abre, completa defaults recursivos e continua reeditável', () => {
  for (const input of [{}, { inicial: { imagem: 'imagens/fora.jpg', transformacao: { deslocamento: { x: 0.2 } } } }]) {
    const before = copiar(input);
    const output = abrir(wire(input));
    assert.equal(output.ok, true, output.erro);
    const data = output.deck.slides[0].blocks[0].data;
    assert.equal(data.revelada.imagem, '');
    assert.equal(data.inicial.transformacao.deslocamento.y, 0);
    assert.deepEqual(abrir(paraNDJSON(output.deck)).deck, output.deck);
    assert.deepEqual(input, before);
  }
});
test('leitura e escrita mantêm IDs de anotações estáveis e locais ao bloco', () => {
  const input = deck();
  input.slides[0].blocks.push({ id: 'segundo', type: 'comparacao', data: completo() });
  input.slides[0].grid.linhas.push(1);
  input.slides[0].grid.areas.push(['segundo']);
  assert.equal(abrir(paraNDJSON(input)).ok, true);
  const duplicate = completo();
  duplicate.anotacoes[1].id = duplicate.anotacoes[0].id;
  assert.match(validarDadosComparacao(duplicate), /id inválido ou repetido/);
});
const invalidos = [
  [
    'camada nula',
    (d) => {
      d.inicial = null;
    },
  ],
  [
    'camada em array',
    (d) => {
      d.revelada = [];
    },
  ],
  [
    'HTML renderizado extra',
    (d) => {
      d.html = '<div/>';
    },
  ],
  [
    'posição temporária',
    (d) => {
      d.posicaoAtual = 15;
    },
  ],
  [
    'reprodução temporária',
    (d) => {
      d.revelacao.reproduzindo = true;
    },
  ],
  [
    'transformação nula',
    (d) => {
      d.inicial.transformacao = null;
    },
  ],
  [
    'encaixe inválido',
    (d) => {
      d.inicial.transformacao.encaixe = 'stretch';
    },
  ],
  [
    'zoom fora do limite',
    (d) => {
      d.inicial.transformacao.ampliacao = 0;
    },
  ],
  [
    'zoom não finito',
    (d) => {
      d.inicial.transformacao.ampliacao = NaN;
    },
  ],
  [
    'deslocamento fora',
    (d) => {
      d.revelada.transformacao.deslocamento.x = 0.51;
    },
  ],
  [
    'posição fora',
    (d) => {
      d.revelacao.posicaoInicial = 101;
    },
  ],
  [
    'posição em texto',
    (d) => {
      d.revelacao.posicaoInicial = '50';
    },
  ],
  [
    'direção inválida',
    (d) => {
      d.revelacao.direcao = 'diagonal';
    },
  ],
  [
    'modo inválido',
    (d) => {
      d.revelacao.modo = 'auto';
    },
  ],
  [
    'duração fora',
    (d) => {
      d.revelacao.duracao = 31;
    },
  ],
  [
    'nota sem ponto',
    (d) => {
      delete d.anotacoes[0].ponto;
    },
  ],
  [
    'nota sem y',
    (d) => {
      delete d.anotacoes[0].ponto.y;
    },
  ],
  [
    'nota fora da imagem',
    (d) => {
      d.anotacoes[0].ponto.x = -1;
    },
  ],
  [
    'caixa fora do quadro',
    (d) => {
      d.anotacoes[0].caixa.y = 2;
    },
  ],
  [
    'nota sem texto útil',
    (d) => {
      d.anotacoes[0].texto = ' \n ';
    },
  ],
  [
    'nota longa',
    (d) => {
      d.anotacoes[0].texto = 'a'.repeat(LIMITES_COMPARACAO.texto + 1);
    },
  ],
  [
    'notas demais',
    (d) => {
      d.anotacoes = Array.from({ length: LIMITES_COMPARACAO.anotacoes + 1 }, (_, i) => nota(`a${i}`));
    },
  ],
  [
    'ID inválido',
    (d) => {
      d.anotacoes[0].id = 'a b';
    },
  ],
  [
    'camada da nota inválida',
    (d) => {
      d.anotacoes[0].camada = 'externa';
    },
  ],
];
for (const [name, change] of invalidos)
  test(`recusa ${name} na leitura e na validação do modelo interno`, () => {
    const data = completo();
    change(data);
    assert.equal(typeof validarDadosComparacao(data), 'string');
    assert.equal(validar(deck(data)).ok, false);
    const parsed = parsear(wire(data));
    assert.equal(parsed.ok, false);
    assert.match(parsed.erro, /Linha 3/);
  });
for (const imagem of [
  'blob:exemplo',
  'data:image/png;base64,AAAA',
  '/home/pessoa/foto.png',
  'https://site/foto.png',
  'imagens/../foto.png',
  'imagens/foto.svg',
  '/api/projetos/../imagens/a.png',
])
  test(`recusa referência não persistente/raster: ${imagem}`, () => {
    const data = completo();
    data.inicial.imagem = imagem;
    assert.notEqual(validarDadosComparacao(data), null);
    assert.equal(abrir(wire(data)).ok, false);
  });
test('limites inclusivos de coordenadas, zoom, tempo e percentual', () => {
  for (const n of [0, 1]) {
    const data = completo();
    data.anotacoes = [{ ...nota(), ponto: { x: n, y: n }, caixa: { x: n, y: n } }];
    data.revelacao.posicaoInicial = 100 * n;
    data.revelacao.duracao = n ? 30 : 1;
    data.inicial.transformacao.ampliacao = n ? 2.5 : 0.5;
    data.inicial.transformacao.deslocamento = { x: n ? 0.5 : -0.5, y: 0 };
    assert.equal(validarDadosComparacao(data), null);
    assert.equal(abrir(wire(data)).ok, true);
  }
});
test('texto usa limite de pontos Unicode, sem interpretar marcação como HTML', () => {
  const data = completo();
  data.anotacoes[0].texto = '🐟'.repeat(LIMITES_COMPARACAO.texto);
  assert.equal(validarDadosComparacao(data), null);
  data.anotacoes[0].texto = '<b>Texto literal</b>';
  assert.equal(abrir(wire(data)).deck.slides[0].blocks[0].data.anotacoes[0].texto, '<b>Texto literal</b>');
});
test('completar defaults preserva erro em vez de consertar silenciosamente ou mutar entrada', () => {
  const input = { inicial: { transformacao: { ampliacao: null } }, revelacao: { modo: 'inválido' } };
  const before = copiar(input);
  const result = completarDadosComparacao(input);
  assert.deepEqual(input, before);
  assert.equal(result.inicial.transformacao.ampliacao, null);
  assert.notEqual(validarDadosComparacao(result), null);
});
test('schema público incorpora contrato composto e limites, sem campo de estado de interação', () => {
  const block = ESQUEMA_REGISTROS.oneOf.find((x) => x.properties?.T?.const === 'comparacao');
  assert.deepEqual(block.properties.d, ESQUEMA_DADOS_COMPARACAO);
  const props = block.properties.d.properties;
  assert.equal(block.properties.d.additionalProperties, false);
  assert.equal(props.anotacoes.maxItems, LIMITES_COMPARACAO.anotacoes);
  assert.equal(props.revelacao.properties.posicaoInicial.maximum, 100);
  assert.equal(props.inicial.properties.transformacao.properties.ampliacao.minimum, 0.5);
  assert.equal(props.posicaoAtual, undefined);
});
test('duplicação de bloco/slide, movimento e operações preservam dados sem compartilhar referências', () => {
  const input = deck();
  const original = copiar(input);
  const duplicated = duplicarBloco(input.slides[0], 'comparacao');
  assert.deepEqual(duplicated.slide.blocks[1].data, completo());
  duplicated.slide.blocks[1].data.anotacoes[0].texto = 'Mudou';
  assert.deepEqual(input, original);
  const slides = duplicarSlide(input.slides, 0);
  assert.deepEqual(slides.slides[1].blocks[0].data, completo());
  slides.slides[1].blocks[0].data.anotacoes[0].texto = 'Alterada na cópia do slide';
  assert.deepEqual(input, original);
  const moved = moverEntreSlides(input.slides[0], slide([], 2), 'comparacao', 0);
  assert.deepEqual(moved.destino.blocks[0].data, completo());
  moved.destino.blocks[0].data.inicial.transformacao.ampliacao = 2;
  assert.deepEqual(input, original);
  const result = transacao(input, [
    { op: 'set', s: 's0000001', i: 'comparacao', d: { revelacao: { ...completo().revelacao, posicaoInicial: 75 } } },
  ]);
  assert.equal(result.ok, true, result.erro);
  assert.equal(result.deck.slides[0].blocks[0].data.revelacao.posicaoInicial, 75);
  assert.deepEqual(input, original);
});
test('deck v3 anterior continua abrindo, com tipos e campos preservados', () => {
  const old = deck();
  old.slides[0].blocks = TIPOS.filter((t) => t !== 'comparacao').map((t) => blocoNovo(t, t));
  old.slides[0].grid.linhas = old.slides[0].blocks.map(() => 1);
  old.slides[0].grid.areas = old.slides[0].blocks.map((b) => [b.id]);
  const result = abrir(paraNDJSON(old));
  assert.equal(result.ok, true, result.erro);
  assert.deepEqual(result.deck, old);
});

test('exemplo NDJSON embutido do bloco comparacao abre e completa o contrato', () => {
  const result = abrir(EXEMPLO_PROTOCOLO);
  assert.equal(result.ok, true, result.erro);
  assert.equal(result.deck.slides[0].blocks[0].data.anotacoes.length, 2);
});

test('operações recusam objeto composto parcial, preservando o modelo completo anterior', () => {
  const original = deck();
  const before = copiar(original);
  for (const patch of [{ inicial: { imagem: 'imagens/a.png' } }, { revelacao: { posicaoInicial: 25 } }]) {
    const result = transacao(original, [{ op: 'set', s: 's0000001', i: 'comparacao', d: patch }]);
    assert.equal(result.ok, false);
    assert.deepEqual(original, before);
  }
  assert.equal(validar(deck({})).ok, false, 'modelo interno não é o formato compacto do arquivo');
  assert.equal(abrir(wire({})).ok, true, 'arquivo vazio é completado na leitura');
});
test('escrita recusa estado temporário e dados incompletos antes de produzir arquivo inválido', () => {
  for (const data of [
    { ...completo(), posicaoAtual: 25 },
    { ...completo(), selecionada: 'a1' },
    { inicial: { imagem: '' } },
  ]) {
    assert.throws(() => paraNDJSON(deck(data)), /Bloco "comparacao"/);
  }
});
test('referências raster aceitam extensões maiúsculas, de acordo com a API de projetos', () => {
  for (const imagem of ['imagens/IMG_0042.JPG', '/api/projetos/demo/imagens/Peixe.PnG']) {
    const data = completo();
    data.inicial.imagem = imagem;
    assert.equal(validarDadosComparacao(data), null);
    assert.equal(abrir(wire(data)).ok, true);
  }
});
