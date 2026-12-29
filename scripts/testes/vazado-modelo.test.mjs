// MEMÓRIA: não remover este import. Execute via npm test -- scripts/vazado-modelo.test.mjs.
// systemd-run limita Node + Vite + Chrome; veja docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  LIMITES_VAZADO,
  PADROES_VAZADO,
  completarDadosVazado,
  criarDadosVazado,
  tirarPadroesVazado,
  validarDadosVazado,
} from '../../src/lib/blocos/vazado/modelo.ts';
import { ESQUEMA_DADOS_VAZADO } from '../../src/lib/blocos/vazado/esquema.ts';

test('defaults: válidos, em PT e EN, com valores esperados', () => {
  const a = criarDadosVazado();
  assert.equal(validarDadosVazado(a), null);
  assert.equal(a.texto, 'Texto vazado');
  assert.equal(criarDadosVazado('en-US').texto, 'Cutout text');
  assert.equal(validarDadosVazado(criarDadosVazado('en-US')), null);
  assert.equal(a.fundo.tipo, 'cor');
  assert.equal(a.fundo.cor, '#285e71');
  assert.deepEqual(a.fundo.gradiente, { inicio: '#285e71', fim: '#172d46', angulo: 135 });
  assert.equal(a.visual.peso, 800);
  assert.equal(a.veu.opacidade, 0.7);
  assert.deepEqual(a.tela, { modo: 'automatica', rotulos: false });
  assert.deepEqual(a, PADROES_VAZADO);
});

test('cópias independentes: criar, completar e tirar não compartilham objetos', () => {
  const a = criarDadosVazado(),
    b = criarDadosVazado();
  assert.notEqual(a.fundo, b.fundo);
  assert.notEqual(a.fundo.foco, b.fundo.foco);
  a.fundo.foco.x = 0.1;
  a.visual.tamanho = 30;
  assert.equal(b.fundo.foco.x, 0.5);
  assert.equal(PADROES_VAZADO.fundo.foco.x, 0.5);
  const entrada = { fundo: { foco: { x: 0.2 } } };
  const completo = completarDadosVazado(entrada);
  assert.deepEqual(entrada, { fundo: { foco: { x: 0.2 } } }, 'não muta a entrada');
  assert.notEqual(completo.fundo.foco, entrada.fundo.foco);
  const comum = { visual: { tamanho: 20 } };
  const fora = tirarPadroesVazado(comum);
  assert.notEqual(fora.visual, comum.visual);
});

test('roundtrip: tirar padrões e completar reconstroem sem mutação', () => {
  const original = criarDadosVazado();
  original.texto = 'Olá\nmundo';
  original.fundo.tipo = 'imagem';
  original.fundo.imagem = 'imagens/foto.png';
  original.fundo.foco = { x: 0.2, y: 0.5 };
  original.visual.peso = 400;
  original.efeitos.desfoque = 1.5;
  original.movimento.kenBurns = true;
  const copia = structuredClone(original);
  const wire = tirarPadroesVazado(original);
  assert.deepEqual(original, copia);
  assert.deepEqual(wire, {
    texto: 'Olá\nmundo',
    fundo: { tipo: 'imagem', imagem: 'imagens/foto.png', foco: { x: 0.2 } },
    visual: { peso: 400 },
    efeitos: { desfoque: 1.5 },
    movimento: { kenBurns: true },
  });
  assert.deepEqual(completarDadosVazado(wire), original);
  assert.deepEqual(tirarPadroesVazado(criarDadosVazado()), {});
  assert.deepEqual(tirarPadroesVazado(criarDadosVazado('en-US')), { texto: 'Cutout text' });
});

test('completar preenche só ausências e conserva inválidos', () => {
  const r = completarDadosVazado({ visual: { peso: NaN }, veu: null });
  assert.ok(Number.isNaN(r.visual.peso));
  assert.equal(r.visual.familia, 'titulo');
  assert.equal(r.veu, null);
  assert.equal(r.texto, 'Texto vazado');
  assert.match(validarDadosVazado(r), /vazado\.visual\.peso/);
  assert.match(validarDadosVazado({ veu: r.veu }), /vazado\.veu/);
});

test('limites numéricos: bordas válidas; fora, NaN, infinito, null e tipos errados rejeitados', () => {
  const d = criarDadosVazado();
  d.visual = { ...d.visual, tamanho: 1, espacamento: -0.2, largura: 0.1, posicaoVertical: 0, peso: 100 };
  d.efeitos = { desfoque: 4, saturacao: 2, matiz: -180, vinheta: 1 };
  d.veu.opacidade = 1;
  d.fundo.foco = { x: 0, y: 1 };
  d.fundo.gradiente.angulo = 180;
  assert.equal(validarDadosVazado(d), null);
  assert.ok(LIMITES_VAZADO.tamanhoMax === 40);
  const casos = [
    [{ visual: { tamanho: 0.9 } }, /visual\.tamanho/],
    [{ visual: { tamanho: 41 } }, /visual\.tamanho/],
    [{ visual: { espacamento: 1.1 } }, /espacamento/],
    [{ visual: { largura: 0.09 } }, /largura/],
    [{ visual: { posicaoVertical: 1.1 } }, /posicaoVertical/],
    [{ visual: { peso: 450.5 } }, /peso/],
    [{ visual: { peso: 99 } }, /peso/],
    [{ visual: { peso: 901 } }, /peso/],
    [{ fundo: { foco: { x: -0.1 } } }, /foco\.x/],
    [{ efeitos: { desfoque: 4.1 } }, /desfoque/],
    [{ efeitos: { saturacao: 2.1 } }, /saturacao/],
    [{ efeitos: { matiz: 181 } }, /matiz/],
    [{ efeitos: { vinheta: -1 } }, /vinheta/],
    [{ veu: { opacidade: 1.01 } }, /opacidade/],
    [{ fundo: { gradiente: { angulo: -181 } } }, /angulo/],
    [{ visual: { tamanho: NaN } }, /tamanho/],
    [{ visual: { tamanho: Infinity } }, /tamanho/],
    [{ visual: { tamanho: -Infinity } }, /tamanho/],
    [{ visual: { tamanho: null } }, /tamanho/],
    [{ visual: { tamanho: '12' } }, /tamanho/],
  ];
  for (const [entrada, re] of casos) assert.match(validarDadosVazado(entrada), re);
});

test('enums, cores hex6 e booleanos', () => {
  assert.match(validarDadosVazado({ fundo: { tipo: 'video' } }), /fundo\.tipo/);
  assert.match(validarDadosVazado({ visual: { familia: 'serif' } }), /familia/);
  assert.match(validarDadosVazado({ visual: { alinhamento: 'justo' } }), /alinhamento/);
  assert.match(validarDadosVazado({ tela: { modo: 'cheia' } }), /tela\.modo/);
  for (const cor of ['#fff', '285e71', 'red', '#285e7', '#285e71ff', 'rgb(0,0,0)']) {
    assert.match(validarDadosVazado({ fundo: { cor } }), /cor hex/);
    assert.match(validarDadosVazado({ veu: { cor } }), /cor hex/);
  }
  assert.equal(validarDadosVazado({ fundo: { cor: '#AABBCC' } }), null);
  assert.match(validarDadosVazado({ visual: { italico: 1 } }), /booleano/);
  assert.match(validarDadosVazado({ movimento: { parallax: 'sim' } }), /booleano/);
  assert.match(validarDadosVazado({ tela: { rotulos: null } }), /booleano/);
});

test('referências de imagem aceitam assets do projeto e vazio; recusam o resto', () => {
  for (const imagem of ['', 'imagens/a.png', '/api/projetos/demo-1/imagens/b.webp']) {
    assert.equal(validarDadosVazado({ fundo: { imagem } }), null);
  }
  for (const imagem of [
    'blob:https://x/a',
    'data:image/png;base64,AA',
    'file:///tmp/a.png',
    'https://example.com/a.png',
    '/tmp/a.png',
    'imagens/../x.png',
    'imagens/sub/a.png',
    'imagens/foto.bmp',
    5,
    null,
  ]) {
    assert.match(validarDadosVazado({ fundo: { imagem } }), /imagem/);
  }
});

test('campos desconhecidos (raiz e profundos) e tipos errados são rejeitados', () => {
  assert.match(validarDadosVazado({ extra: 1 }), /campo desconhecido/);
  assert.match(validarDadosVazado({ fundo: { extra: 1 } }), /campo desconhecido/);
  assert.match(validarDadosVazado({ fundo: { foco: { z: 1 } } }), /campo desconhecido/);
  assert.match(validarDadosVazado({ fundo: { gradiente: { meio: '#000000' } } }), /campo desconhecido/);
  assert.match(validarDadosVazado({ visual: [] }), /objeto/);
  assert.match(validarDadosVazado(null), /objeto/);
  assert.match(validarDadosVazado([]), /objeto/);
  assert.match(validarDadosVazado({ texto: 5 }), /texto/);
});

test('texto: linhas, caracteres Unicode e fórmula de linha inteira', () => {
  assert.equal(validarDadosVazado({ texto: 'a\nb\nc' }), null);
  assert.match(validarDadosVazado({ texto: 'a\nb\nc\nd' }), /3 linhas/);
  assert.equal(validarDadosVazado({ texto: 'x'.repeat(80) }), null);
  assert.match(validarDadosVazado({ texto: 'x'.repeat(81) }), /80 caracteres/);
  assert.equal(validarDadosVazado({ texto: '😀'.repeat(80) }), null, 'conta pontos de código, não unidades UTF-16');
  assert.match(validarDadosVazado({ texto: '😀'.repeat(81) }), /80 caracteres/);
  assert.equal(validarDadosVazado({ texto: `$${'x'.repeat(1998)}$` }), null);
  assert.match(validarDadosVazado({ texto: `$${'x'.repeat(1999)}$` }), /fórmula/);
  assert.match(validarDadosVazado({ texto: `texto $${'x'.repeat(100)}$` }), /80 caracteres/, 'texto misto é cru');
  assert.equal(validarDadosVazado({ texto: '$\\frac{a' }), null, 'não valida sintaxe LaTeX');
  assert.equal(validarDadosVazado({ texto: '' }), null);
});

test('schema estrito e consistente com o modelo', () => {
  const s = ESQUEMA_DADOS_VAZADO;
  assert.equal(s.additionalProperties, false);
  for (const k of ['fundo', 'visual', 'veu', 'efeitos', 'movimento', 'tela'])
    assert.equal(s.properties[k].additionalProperties, false);
  assert.equal(s.properties.fundo.properties.foco.additionalProperties, false);
  assert.equal(s.properties.fundo.properties.gradiente.additionalProperties, false);
  assert.deepEqual(s.properties.visual.properties.tamanho, { type: 'number', minimum: 1, maximum: 40 });
  assert.deepEqual(s.properties.visual.properties.peso, { type: 'integer', minimum: 100, maximum: 900 });
  assert.deepEqual(s.properties.fundo.properties.tipo.enum, ['imagem', 'cor', 'gradiente']);
  assert.equal(s.properties.fundo.properties.imagem.pattern.includes('api/projetos'), true);
  assert.deepEqual(Object.keys(s.properties).sort(), Object.keys(criarDadosVazado()).sort());
  for (const k of Object.keys(PADROES_VAZADO.visual)) assert.ok(k in s.properties.visual.properties, k);
});

test('independência: alterar um bloco não afeta outro nem os padrões', () => {
  const a = completarDadosVazado({}),
    b = completarDadosVazado({});
  a.fundo.gradiente.inicio = '#ffffff';
  assert.equal(b.fundo.gradiente.inicio, '#285e71');
  assert.equal(PADROES_VAZADO.fundo.gradiente.inicio, '#285e71');
});

// Schema e runtime concordam sobre quebras CR/LF e limites de pontos Unicode.
test('schema texto mantém paridade com validador para linhas e fórmulas', () => {
  const regex = new RegExp(ESQUEMA_DADOS_VAZADO.properties.texto.pattern, 'u');
  const casos = [
    '',
    'a\nb\nc',
    'a\rb\rc',
    'a\r\nb\r\nc',
    'a\rb\rc\rd',
    'a\nb\nc\n',
    '😀'.repeat(80),
    '😀'.repeat(81),
    `$${'x'.repeat(1998)}$`,
    `$${'x'.repeat(1999)}$`,
    'a'.repeat(81),
    '$$',
    '$x$',
    'a\n\n',
  ];
  for (const texto of casos)
    assert.equal(regex.test(texto), validarDadosVazado({ texto }) === null, texto.slice(0, 20));
});
