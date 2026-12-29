// MEMÓRIA: não remover este import. Execute via npm test -- scripts/timeline-contrato.test.mjs.
// systemd-run limita Node + Vite + Chrome; veja docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  criarDadosTimeline,
  completarDadosTimeline,
  tirarPadroesTimeline,
  validarDadosTimeline,
  LIMITES_TIMELINE,
  PADROES_TIMELINE,
} from '../../src/lib/blocos/timeline/modelo.ts';
import { parsear, paraNDJSON, validar } from '../../src/lib/deck/ndjson.ts';
import { ESQUEMA_REGISTROS } from '../../src/lib/deck/esquema.ts';
import { blocoNovo, TIPOS, TIPOS_INSERIVEIS } from '../../src/lib/deck/catalogo.ts';

const wireTimeline = (d = {}, tipo = 'timeline') =>
  [
    { f: 'nuwell/deck/1', v: 3, t: 'Linha do tempo' },
    {
      i: 's0000001',
      T: 'slide',
      d: { categoria: 'HISTÓRIA' },
      g: { base: 'coluna', colunas: [1], linhas: [1], areas: [['historia']] },
    },
    { i: 'historia', T: tipo, d },
  ]
    .map((registro) => JSON.stringify(registro))
    .join('\n') + '\n';
function lerTimeline(d = {}) {
  const resultado = parsear(wireTimeline(d));
  assert.equal(resultado.ok, true, resultado.erro);
  return resultado.deck;
}

test('timeline: criação independente, exemplos explícitos e vazio distinto de criação', () => {
  const a = criarDadosTimeline(),
    b = criarDadosTimeline();
  assert.equal(a.eventos.length, 3);
  assert.equal(validarDadosTimeline(a), null);
  a.eventos[0].titulo = 'Alterado';
  assert.notEqual(a.eventos[0].titulo, b.eventos[0].titulo);
  assert.deepEqual(completarDadosTimeline({}), { eventos: [], ...PADROES_TIMELINE });
  assert.equal(validarDadosTimeline({ eventos: [] }), null);
  assert.match(validarDadosTimeline({ eventos: [{}] }), /quando/);
});

test('timeline: índices, números finitos, enumerações e estado temporário são estritos', () => {
  const base = criarDadosTimeline();
  for (const destaque of [-1, 3, 0.5, Infinity, NaN, '1', null])
    assert.match(validarDadosTimeline({ ...base, destaque }), /destaque/);
  assert.equal(validarDadosTimeline({ eventos: [], destaque: 0 }), null);
  assert.match(validarDadosTimeline({ eventos: [], destaque: 1 }), /destaque/);
  for (const valor of [NaN, Infinity, -Infinity, '2000', null])
    assert.match(validarDadosTimeline({ eventos: [{ quando: 'século XVIII', titulo: 'Evento', valor }] }), /valor/);
  assert.equal(validarDadosTimeline({ eventos: [{ quando: 'século XVIII', titulo: 'Evento', valor: -10.5 }] }), null);
  for (const [chave, valor] of [
    ['orientacao', 'diagonal'],
    ['escala', 'tempo'],
    ['revelacao', 'todos'],
    ['marcador', 'estrela'],
    ['detalhe', 1],
    ['cor', 'url(x)'],
    ['selecionado', 1],
    ['etapa', 2],
  ])
    assert.ok(validarDadosTimeline({ ...base, [chave]: valor }), chave);
  assert.equal(completarDadosTimeline({ eventos: null }).eventos, null);
  assert.match(validarDadosTimeline({ eventos: null }), /lista/);
});

test('timeline: limites Unicode, cores restritas e quantidade sem teto', () => {
  for (const chave of ['quando', 'titulo', 'texto']) {
    const evento = { quando: '2000', titulo: 'Evento', [chave]: '😀'.repeat(LIMITES_TIMELINE[chave]) };
    assert.equal(validarDadosTimeline({ eventos: [evento] }), null);
    assert.match(validarDadosTimeline({ eventos: [{ ...evento, [chave]: evento[chave] + 'x' }] }), new RegExp(chave));
  }
  assert.equal(
    validarDadosTimeline({ eventos: Array.from({ length: 1001 }, () => ({ quando: '2000', titulo: 'Evento' })) }),
    null,
  );
  for (const cor of ['#abc', '#AABBCC', 'var(--deck-ink)', 'var(--harmonia-annotation-3)'])
    assert.equal(validarDadosTimeline({ cor }), null);
  for (const cor of [
    'red',
    '#abcd',
    'var(--qualquer)',
    'var(--harmonia-text-4)',
    '#abc\n',
    '#abc\r\n',
    'var(--deck-ink)\n',
  ])
    assert.match(validarDadosTimeline({ cor }), /cor/);
});

test('timeline: escrita omite padrões e texto opcional vazio sem mutação', () => {
  const dados = completarDadosTimeline({ eventos: [{ quando: '2000', titulo: 'Evento', texto: '', valor: 0 }] });
  const antes = structuredClone(dados);
  const wire = tirarPadroesTimeline(dados);
  assert.deepEqual(wire, { eventos: [{ quando: '2000', titulo: 'Evento', valor: 0 }] });
  assert.deepEqual(dados, antes);
  assert.deepEqual(tirarPadroesTimeline(completarDadosTimeline({})), {});
  assert.equal(validarDadosTimeline(wire), null);
});

test('timeline: catálogo cria exemplos independentes nos dois idiomas e libera inserção', () => {
  assert.ok(TIPOS.includes('timeline'));
  assert.equal(TIPOS_INSERIVEIS.includes('timeline'), true);
  const pt = blocoNovo('timeline', 'historia');
  const en = blocoNovo('timeline', 'historia', {}, 'en-US');
  assert.equal(pt.type, 'timeline');
  assert.equal(pt.data.eventos.length, 3);
  assert.equal(en.data.eventos.length, 3);
  assert.equal(pt.data.eventos[0].titulo, 'Primeiro satélite');
  assert.equal(en.data.eventos[0].titulo, 'First satellite');
  const copia = blocoNovo('timeline', 'historia');
  pt.data.eventos[0].titulo = 'Alterado';
  assert.equal(copia.data.eventos[0].titulo, 'Primeiro satélite');
  for (const bloco of [copia, en]) {
    const deck = lerTimeline();
    deck.slides[0].blocks[0] = bloco;
    const reaberto = parsear(paraNDJSON(deck));
    assert.equal(reaberto.ok, true, reaberto.erro);
    assert.deepEqual(reaberto.deck, deck);
  }
});

test('timeline: codec preserva eventos, ordem do usuário, fórmulas e todas as opções', () => {
  const dados = {
    eventos: [
      { quando: '1969', titulo: '\\textbf{Lua}', texto: '$E=mc^2$', imagem: 'imagens/apollo.png', alt: 'Pouso na Lua' },
      { quando: 'séc. XVIII', titulo: 'Evento anterior', valor: -10.5 },
      { quando: '2000', titulo: 'Marco zero', texto: 'Texto curto', valor: 0 },
    ],
    orientacao: 'vertical',
    escala: 'proporcional',
    detalhe: false,
    marcador: 'losango',
    estilo: 'capsula',
    cor: 'var(--harmonia-annotation-2)',
    destaque: 2,
    revelacao: 'um-a-um',
  };
  const deck = lerTimeline(dados);
  assert.equal(validar(deck).ok, true);
  assert.deepEqual(deck.slides[0].blocks[0].data, dados);
  const arquivo = paraNDJSON(deck);
  assert.deepEqual(JSON.parse(arquivo.trimEnd().split('\n')[2]).d, dados);
  const reaberto = parsear(arquivo);
  assert.equal(reaberto.ok, true, reaberto.erro);
  assert.deepEqual(reaberto.deck, deck);
});

test('timeline: codec omite padrões e reabre vazio sem inventar exemplos; permite reeditar', () => {
  for (const entrada of [{}, { eventos: [] }, { eventos: [], ...PADROES_TIMELINE }]) {
    const deck = lerTimeline(entrada);
    const dados = deck.slides[0].blocks[0].data;
    assert.deepEqual(dados, { eventos: [], ...PADROES_TIMELINE });
    assert.equal(validar(deck).ok, true);
    const vazioGravado = paraNDJSON(deck);
    assert.deepEqual(JSON.parse(vazioGravado.trimEnd().split('\n')[2]).d, {});
    const reaberto = parsear(vazioGravado);
    assert.equal(reaberto.ok, true, reaberto.erro);
    assert.deepEqual(reaberto.deck, deck);
    dados.eventos.push({ quando: '2026', titulo: 'Adicionado depois de reabrir' });
    assert.equal(validar(deck).ok, true);
    const editado = parsear(paraNDJSON(deck));
    assert.equal(editado.ok, true, editado.erro);
    assert.deepEqual(editado.deck.slides[0].blocks[0].data.eventos, dados.eventos);
  }
});

test('timeline: codec recusa dados inválidos na leitura, na validação e antes da gravação', () => {
  const evento = { quando: '2026', titulo: 'Evento' };
  for (const [dados, campo] of [
    [{ eventos: [evento], destaque: 1 }, 'destaque'],
    [{ eventos: [], destaque: 1 }, 'destaque'],
    [{ eventos: [evento], destaque: -1 }, 'destaque'],
    [{ eventos: [evento], destaque: 0.5 }, 'destaque'],
    [{ eventos: null }, 'eventos'],
    [{ eventos: [{}] }, 'quando'],
    [{ eventos: [{ ...evento, titulo: '  ' }] }, 'titulo'],
    [{ eventos: [{ ...evento, quando: '' }] }, 'quando'],
    [{ eventos: [{ ...evento, valor: null }] }, 'valor'],
    [{ eventos: [evento], selecionado: 0 }, 'selecionado'],
    [{ eventos: [evento], etapa: 0 }, 'etapa'],
  ]) {
    const resultado = parsear(wireTimeline(dados));
    assert.equal(resultado.ok, false, JSON.stringify(dados));
    assert.match(resultado.erro, /Linha 3, bloco "historia"/);
    assert.match(resultado.erro, new RegExp(campo));
    const deck = lerTimeline();
    deck.slides[0].blocks[0].data = dados;
    const validacao = validar(deck);
    assert.equal(validacao.ok, false, JSON.stringify(dados));
    assert.ok(validacao.erros.some((erro) => erro.includes('historia') && erro.includes(campo)));
    assert.throws(() => paraNDJSON(deck), new RegExp(campo));
  }
  for (const valor of [NaN, Infinity, -Infinity]) {
    const deck = lerTimeline({ eventos: [evento] });
    deck.slides[0].blocks[0].data.eventos[0].valor = valor;
    assert.equal(validar(deck).ok, false);
    assert.throws(() => paraNDJSON(deck), /valor.*finito/);
  }
});

test('timeline: schema estrito reconhece o bloco e acompanha limites do modelo', () => {
  const schema = ESQUEMA_REGISTROS.oneOf.find((registro) => registro.properties?.T?.const === 'timeline').properties.d;
  assert.equal(schema.additionalProperties, false);
  assert.equal(schema.properties.eventos.items.additionalProperties, false);
  assert.equal('maxItems' in schema.properties.eventos, false);
  assert.deepEqual(schema.properties.eventos.items.required, ['quando', 'titulo']);
  for (const campo of ['quando', 'titulo']) {
    const regra = schema.properties.eventos.items.properties[campo];
    assert.equal(regra.maxLength, LIMITES_TIMELINE[campo]);
    assert.equal(new RegExp(regra.pattern).test(campo === 'quando' ? '1969' : 'Pouso na Lua'), true);
    assert.equal(new RegExp(regra.pattern).test(' \t\n'), false);
  }
  assert.equal(schema.properties.eventos.items.properties.texto.maxLength, LIMITES_TIMELINE.texto);
});

test('timeline: contrato mantém deck antigo editável e sem mudanças na gravação', () => {
  const arquivo = wireTimeline({ texto: 'Deck anterior à linha do tempo' }, 'texto');
  const resultado = parsear(arquivo);
  assert.equal(resultado.ok, true, resultado.erro);
  assert.equal(validar(resultado.deck).ok, true);
  assert.equal(resultado.deck.slides[0].blocks[0].type, 'texto');
  assert.equal(paraNDJSON(resultado.deck), arquivo);
});

test('timeline: vínculo opcional sobrevive ao NDJSON mesmo com um só trecho', () => {
  const deck = lerTimeline({ linha: 'corrida-espacial_1' });
  assert.equal(deck.slides[0].blocks[0].data.linha, 'corrida-espacial_1');
  assert.match(paraNDJSON(deck), /"linha":"corrida-espacial_1"/);
  assert.doesNotMatch(paraNDJSON(lerTimeline()), /"linha":/);
  for (const linha of ['', 'com espaço', 'abc\n', 'x'.repeat(65), 1]) {
    assert.equal(parsear(wireTimeline({ linha })).ok, false);
  }
});
