// MEMÓRIA: não remover este import. Use npm test -- scripts/dinamico-modelo.test.mjs;
// systemd-run limita toda a árvore a 4 GiB, sem swap. Ver docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
// Contrato do bloco `dinamico` (docs/PROTOCOLO-DECK.md).
// Rodar: node --test scripts/dinamico-modelo.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TIPOS, TIPOS_INSERIVEIS, blocoNovo } from '../../src/lib/deck/catalogo.ts';
import { ESQUEMA_REGISTROS } from '../../src/lib/deck/esquema.ts';
import { FORMATO, VERSAO, idDeSlide, paraNDJSON, parsear, validar } from '../../src/lib/deck/ndjson.ts';
import {
  LIMITES_DINAMICO,
  coresDaPaleta,
  completarDadosDinamico,
  criarDadosDinamico,
  tirarPadroesDinamico,
  validarDadosDinamico,
} from '../../src/lib/blocos/dinamico/modelo.ts';

const custom = { fundo: '#000000', manchas: ['#111111', '#222222', '#333333', '#444444'] };

function deckCom(data) {
  return {
    titulo: 'T',
    slides: [
      {
        id: 1,
        layout: 'coluna',
        square: false,
        category: 'X',
        number: '01',
        footer: '',
        blocks: [{ id: 'fundo', type: 'dinamico', data }],
        grid: { colunas: [1], linhas: [1], areas: [['fundo']], rolagem: true },
      },
    ],
  };
}
const texto = (d) =>
  [
    { f: FORMATO, v: VERSAO, t: 'T' },
    {
      i: idDeSlide(1),
      T: 'slide',
      d: { categoria: 'X' },
      g: { base: 'coluna', colunas: [1], linhas: [1], areas: [['fundo']], rolagem: true },
    },
    { i: 'fundo', T: 'dinamico', d },
  ]
    .map((i) => JSON.stringify(i))
    .join('\n') + '\n';
const dadosGravados = (t) => JSON.parse(t.trimEnd().split('\n')[2]).d;

test('catálogo: tipo com renderizador e estúdio está disponível para inserção', () => {
  assert.ok(TIPOS.includes('dinamico'));
  assert.equal(TIPOS_INSERIVEIS.includes('dinamico'), true);
  assert.ok(TIPOS_INSERIVEIS.includes('comparacao'));
});

test('criarDadosDinamico: aurora com texto de exemplo, objetos novos, idioma', () => {
  const a = criarDadosDinamico(),
    b = criarDadosDinamico();
  assert.equal(a.paleta, 'aurora');
  assert.deepEqual(a.cores, coresDaPaleta('aurora'));
  assert.notEqual(a.titulo, '');
  assert.notEqual(a.subtitulo, '');
  assert.notEqual(a.cores, b.cores);
  assert.notEqual(a.cores.manchas, b.cores.manchas);
  assert.equal(validarDadosDinamico(a), null);
  assert.notEqual(criarDadosDinamico('en-US').titulo, a.titulo);
  assert.deepEqual(blocoNovo('dinamico', 'x').data, a);
});

test('paletas nomeadas têm os HEX do mockup', () => {
  assert.deepEqual(coresDaPaleta('aurora'), {
    fundo: '#0b1020',
    manchas: ['#22d3ee', '#8b5cf6', '#34d399', '#f472b6'],
  });
  assert.deepEqual(coresDaPaleta('entardecer'), {
    fundo: '#2a0f2e',
    manchas: ['#ff7a59', '#ffb347', '#c13584', '#5b2a86'],
  });
  assert.deepEqual(coresDaPaleta('oceano'), {
    fundo: '#06202b',
    manchas: ['#0ea5a4', '#3b82f6', '#67e8f9', '#164e63'],
  });
  assert.deepEqual(coresDaPaleta('papel'), { fundo: '#f6f1e7', manchas: ['#f4c7ab', '#bfd8d2', '#e8d5f2', '#fbe3a1'] });
  assert.deepEqual(coresDaPaleta('grafite'), {
    fundo: '#14161a',
    manchas: ['#475569', '#64748b', '#334155', '#94a3b8'],
  });
});

test('completarDadosDinamico: só ausências; não encobre valor inválido', () => {
  const c = completarDadosDinamico({});
  assert.deepEqual(c, {
    estilo: 'malha',
    paleta: 'aurora',
    velocidade: 1,
    suavidade: 9,
    grao: 0.12,
    titulo: '',
    subtitulo: '',
    alinhamento: 'esquerda',
    alinhamentoVertical: 'centro',
    escalaTitulo: 1,
    escalaSubtitulo: 1,
    tituloVisivel: true,
    subtituloVisivel: true,
    animacao: true,
    animarSemFoco: true,
    cores: coresDaPaleta('aurora'),
  });
  assert.equal(completarDadosDinamico({ paleta: 'oceano' }).cores.fundo, '#06202b');
  assert.equal(completarDadosDinamico({ paleta: 'custom' }).cores, undefined);
  assert.equal(completarDadosDinamico({ velocidade: 99 }).velocidade, 99);
  assert.equal(completarDadosDinamico({ paleta: 'x' }).cores, undefined);
  const entrada = {};
  completarDadosDinamico(entrada);
  assert.deepEqual(entrada, {});
});

test('validar: limites numéricos', () => {
  const L = LIMITES_DINAMICO;
  for (const [campo, min, max] of [
    ['velocidade', L.velocidadeMin, L.velocidadeMax],
    ['suavidade', L.suavidadeMin, L.suavidadeMax],
    ['grao', L.graoMin, L.graoMax],
  ]) {
    assert.equal(validarDadosDinamico({ [campo]: min }), null, `${campo} min`);
    assert.equal(validarDadosDinamico({ [campo]: max }), null, `${campo} max`);
    for (const ruim of [min - 0.01, max + 0.01, NaN, Infinity, '1'])
      assert.match(validarDadosDinamico({ [campo]: ruim }), new RegExp(campo), `${campo} ${String(ruim)}`);
  }
});

test('validar: textos, enums, cor do texto, tela e campos desconhecidos', () => {
  assert.equal(validarDadosDinamico({ titulo: 'a'.repeat(500), subtitulo: 'b'.repeat(2000) }), null);
  assert.match(validarDadosDinamico({ titulo: 'a'.repeat(501) }), /titulo/);
  assert.match(validarDadosDinamico({ subtitulo: 'b'.repeat(2001) }), /subtitulo/);
  assert.match(validarDadosDinamico({ titulo: 3 }), /titulo/);
  assert.match(validarDadosDinamico({ estilo: 'x' }), /estilo/);
  assert.match(validarDadosDinamico({ paleta: 'x' }), /paleta/);
  assert.equal(validarDadosDinamico({ alinhamento: 'direita' }), null);
  assert.match(validarDadosDinamico({ alinhamento: 'abaixo' }), /alinhamento/);
  assert.equal(validarDadosDinamico({ corTexto: '#FfFfFf' }), null);
  for (const ruim of ['#fff', 'white', '#gggggg', 1])
    assert.match(validarDadosDinamico({ corTexto: ruim }), /corTexto/);
  assert.equal(validarDadosDinamico({ tela: { modo: 'grade', rotulos: true } }), null);
  assert.match(validarDadosDinamico({ tela: { modo: 'cheia' } }), /modo/);
  assert.match(validarDadosDinamico({ tela: { rotulos: 'sim' } }), /rotulos/);
  assert.match(validarDadosDinamico({ tela: { pausa: true } }), /pausa/);
  assert.match(validarDadosDinamico({ pausado: true }), /pausado/, 'estado transitório não é aceito');
  assert.match(validarDadosDinamico({ quadro: 3 }), /quadro/);
  assert.notEqual(validarDadosDinamico(null), null);
  assert.notEqual(validarDadosDinamico([]), null);
});

test('validar: cores e paleta', () => {
  assert.match(validarDadosDinamico({ paleta: 'custom' }), /custom/);
  assert.equal(validarDadosDinamico({ paleta: 'custom', cores: custom }), null);
  assert.match(validarDadosDinamico({ paleta: 'custom', cores: { ...custom, fundo: 'preto' } }), /fundo/);
  assert.match(
    validarDadosDinamico({ paleta: 'custom', cores: { ...custom, manchas: custom.manchas.slice(0, 3) } }),
    /manchas/,
  );
  assert.match(
    validarDadosDinamico({ paleta: 'custom', cores: { ...custom, manchas: [...custom.manchas, '#555555'] } }),
    /manchas/,
  );
  assert.match(validarDadosDinamico({ paleta: 'custom', cores: { ...custom, extra: 1 } }), /extra/);
  assert.equal(validarDadosDinamico({ paleta: 'oceano', cores: coresDaPaleta('oceano') }), null);
  assert.equal(
    validarDadosDinamico({ paleta: 'oceano', cores: { fundo: '#06202B', manchas: coresDaPaleta('oceano').manchas } }),
    null,
    'caixa do hex não importa',
  );
  assert.match(validarDadosDinamico({ paleta: 'oceano', cores: custom }), /divergem/);
  assert.match(validarDadosDinamico({ cores: custom }), /divergem/, 'sem paleta = aurora');
});

test('tirarPadroesDinamico: tira padrões e cores derivadas, mantém o resto', () => {
  assert.deepEqual(tirarPadroesDinamico(completarDadosDinamico({})), {});
  const nomeada = tirarPadroesDinamico({
    ...criarDadosDinamico(),
    paleta: 'papel',
    cores: coresDaPaleta('papel'),
    estilo: 'conico',
  });
  assert.equal('cores' in nomeada, false);
  assert.equal(nomeada.paleta, 'papel');
  assert.equal(nomeada.estilo, 'conico');
  assert.ok(nomeada.titulo);
  const c = tirarPadroesDinamico({ ...completarDadosDinamico({ paleta: 'custom', cores: custom }) });
  assert.deepEqual(c.cores, custom);
  assert.deepEqual(tirarPadroesDinamico({ tela: { modo: 'sangria', rotulos: false } }), {});
  assert.deepEqual(tirarPadroesDinamico({ tela: { modo: 'grade', rotulos: false } }), { tela: { modo: 'grade' } });
  assert.deepEqual(tirarPadroesDinamico({ tela: { modo: 'sangria', rotulos: true } }), { tela: { rotulos: true } });
  const entrada = { velocidade: 1, tela: { modo: 'sangria' } };
  const copia = structuredClone(entrada);
  tirarPadroesDinamico(entrada);
  assert.deepEqual(entrada, copia);
});

test('roundtrip: bloco novo grava só o texto e volta idêntico', () => {
  const novo = criarDadosDinamico();
  const gravado = dadosGravados(paraNDJSON(deckCom(novo)));
  assert.deepEqual(gravado, { titulo: novo.titulo, subtitulo: novo.subtitulo });
  const lido = parsear(paraNDJSON(deckCom(novo)));
  assert.equal(lido.ok, true, lido.erro);
  assert.deepEqual(lido.deck.slides[0].blocks[0].data, novo);
});

test('roundtrip: valores fora do padrão e paleta custom', () => {
  const dados = {
    ...criarDadosDinamico(),
    estilo: 'conico',
    paleta: 'custom',
    cores: custom,
    velocidade: 0.2,
    suavidade: 18,
    grao: 0.4,
    alinhamento: 'direita',
    alinhamentoVertical: 'topo',
    escalaTitulo: 1.4,
    escalaSubtitulo: 0.8,
    corTexto: '#ffffff',
    tela: { modo: 'grade', rotulos: true },
  };
  const t = paraNDJSON(deckCom(dados));
  assert.deepEqual(dadosGravados(t).cores, custom);
  const lido = parsear(t);
  assert.equal(lido.ok, true, lido.erro);
  assert.deepEqual(lido.deck.slides[0].blocks[0].data, dados);
  assert.equal(paraNDJSON(lido.deck), t);
});

test('leitura: arquivo mínimo ganha defaults; texto vazio na leitura', () => {
  const r = parsear(texto({}));
  assert.equal(r.ok, true, r.erro);
  const d = r.deck.slides[0].blocks[0].data;
  assert.equal(d.titulo, '');
  assert.equal(d.subtitulo, '');
  assert.equal(d.velocidade, 1);
  assert.equal(d.suavidade, 9);
  assert.equal(d.grao, 0.12);
  assert.equal(d.estilo, 'malha');
  assert.equal(d.alinhamento, 'esquerda');
  assert.deepEqual(d.cores, coresDaPaleta('aurora'));
});

test('leitura valida o dado cru: inválido não é encoberto por padrão', () => {
  for (const d of [
    { velocidade: 0 },
    { suavidade: 19 },
    { grao: 0.5 },
    { paleta: 'custom' },
    { estilo: 'x' },
    { corTexto: 'azul' },
    { pausado: true },
    { tela: { x: 1 } },
    { titulo: 'a'.repeat(501) },
  ]) {
    const r = parsear(texto(d));
    assert.equal(r.ok, false, JSON.stringify(d));
    assert.match(r.erro, /Linha 3.*"fundo"/);
  }
});

test('validar(deck) e escrita recusam dado inválido em memória', () => {
  const ruim = { ...criarDadosDinamico(), velocidade: 5 };
  const v = validar(deckCom(ruim));
  assert.equal(v.ok, false);
  assert.ok(
    v.erros.some((e) => /velocidade/.test(e)),
    v.erros.join('\n'),
  );
  assert.throws(() => paraNDJSON(deckCom(ruim)), /velocidade/);
  assert.equal(validar(deckCom(criarDadosDinamico())).ok, true);
});

test('esquema declara o dinamico estrito', () => {
  const d = ESQUEMA_REGISTROS.oneOf.find((r) => r.properties?.T?.const === 'dinamico').properties.d;
  assert.equal(d.additionalProperties, false);
  assert.deepEqual([d.properties.velocidade.minimum, d.properties.velocidade.maximum], [0.2, 3]);
  assert.deepEqual([d.properties.suavidade.minimum, d.properties.suavidade.maximum], [2, 18]);
  assert.deepEqual([d.properties.grao.minimum, d.properties.grao.maximum], [0, 0.4]);
  assert.equal(d.properties.titulo.maxLength, 500);
  assert.equal(d.properties.subtitulo.maxLength, 2000);
  assert.deepEqual(d.properties.paleta.enum, ['aurora', 'entardecer', 'oceano', 'papel', 'grafite', 'pleiades', 'crab', 'pillars', 'custom']);
  assert.deepEqual(d.then.required, ['cores']);
  assert.equal(d.properties.cores.properties.manchas.minItems, 4);
});
