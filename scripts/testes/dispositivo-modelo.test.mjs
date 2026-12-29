// MEMÓRIA: não remover este import. Execute via npm test -- scripts/dispositivo-modelo.test.mjs.
// systemd-run limita Node + Vite + Chrome; veja docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  LIMITES_DISPOSITIVO,
  completarDadosDispositivo,
  criarDadosDispositivo,
  tirarPadroesDispositivo,
  validarDadosDispositivo,
} from '../../src/lib/blocos/dispositivo/modelo.ts';
import { ESQUEMA_DADOS_DISPOSITIVO } from '../../src/lib/blocos/dispositivo/esquema.ts';

test('defaults: bloco vazio válido, telas sem imagem e objetos independentes', () => {
  const a = criarDadosDispositivo(),
    b = criarDadosDispositivo();
  assert.equal(validarDadosDispositivo(a), null);
  assert.equal(a.telas.principal.imagem, '');
  assert.equal(a.telas.principal.ajuste, 'preencher');
  assert.notEqual(a.pose, b.pose);
  assert.notEqual(a.telas, b.telas);
  a.deslocamento.x = 0.4;
  assert.equal(b.deslocamento.x, 0);
});

test('completar e tirar padrões fazem roundtrip sem mutação nem defaults gravados', () => {
  const original = criarDadosDispositivo();
  original.aparelho = 'conjunto';
  original.telas.principal.imagem = 'imagens/tela.png';
  original.telas.secundaria = { imagem: 'imagens/celular.webp', alt: 'Tela secundária', ajuste: 'inteira' };
  original.tamanho = 275;
  original.deslocamento = { x: -0.75, y: 0.4 };
  original.pose.rotacao = -32;
  original.poster = { imagem: 'imagens/poster.png', proporcao: 16 / 9 };
  const snapshot = structuredClone(original);
  const wire = tirarPadroesDispositivo(original);
  assert.deepEqual(original, snapshot, 'tirar padrões não deve mutar a origem');
  assert.equal('tamanho' in tirarPadroesDispositivo(criarDadosDispositivo()), false);
  assert.equal('pose' in tirarPadroesDispositivo(criarDadosDispositivo()), false);
  const semTogglesPadrao = tirarPadroesDispositivo({ sangria: false, rotulosSangria: false });
  assert.deepEqual(semTogglesPadrao, {});
  assert.deepEqual(completarDadosDispositivo(wire), original);
  assert.deepEqual(tirarPadroesDispositivo(criarDadosDispositivo()), {});
});

test('completar preenche apenas ausências e conserva entradas inválidas', () => {
  const resultado = completarDadosDispositivo({ aparelho: null, tamanho: 900, pose: { rotacao: Infinity } });
  assert.equal(resultado.aparelho, null);
  assert.equal(resultado.tamanho, 900);
  assert.equal(resultado.pose.rotacao, Infinity);
  assert.match(validarDadosDispositivo(resultado), /aparelho inválido/);
  assert.equal(completarDadosDispositivo({ orientacao: 'paisagem' }).orientacao, 'paisagem');
});

test('tamanho, deslocamento e pose aceitam limites e rejeitam fora da faixa, NaN e infinitos', () => {
  const d = criarDadosDispositivo();
  d.tamanho = LIMITES_DISPOSITIVO.tamanhoMin;
  d.deslocamento = { x: -1, y: 1 };
  d.pose = { rotacao: -180, inclinacao: 90, abertura: 0 };
  assert.equal(validarDadosDispositivo(d), null);
  for (const valor of [29, 401, NaN, Infinity, -Infinity]) {
    assert.match(validarDadosDispositivo({ tamanho: valor }), /tamanho precisa/);
  }
  for (const valor of [-1.01, 1.01, NaN, Infinity, -Infinity]) {
    assert.match(validarDadosDispositivo({ deslocamento: { x: valor } }), /deslocamento.x precisa/);
  }
  assert.match(validarDadosDispositivo({ pose: { rotacao: NaN } }), /rotacao precisa/);
  assert.match(validarDadosDispositivo({ pose: { inclinacao: -91 } }), /inclinacao precisa/);
  assert.match(validarDadosDispositivo({ pose: { abertura: Infinity } }), /abertura precisa/);
  assert.match(validarDadosDispositivo({ reflexo: 0.21 }), /reflexo precisa/);
});

test('enumerações, campos desconhecidos e secundaria são validados', () => {
  assert.match(validarDadosDispositivo({ aparelho: 'monitor' }), /aparelho inválido/);
  assert.match(validarDadosDispositivo({ cor: 'prata' }), /cor inválida/);
  assert.match(validarDadosDispositivo({ orientacao: 'diagonal' }), /orientacao inválida/);
  assert.match(validarDadosDispositivo({ campoInventado: true }), /campo desconhecido/);
  assert.match(validarDadosDispositivo({ telas: { principal: {}, telaExtra: {} } }), /campo desconhecido/);
  assert.match(validarDadosDispositivo({ telas: { secundaria: {} } }), /secundaria só é aceita/);
  assert.match(validarDadosDispositivo({ telas: { secundaria: {} }, aparelho: undefined }), /secundaria só é aceita/);
  assert.equal(validarDadosDispositivo({ aparelho: 'conjunto', telas: { secundaria: {} } }), null);
});

test('conjunto completa slot secundário vazio e mantém roundtrip estável sem padrões gravados', () => {
  const completo = completarDadosDispositivo({ aparelho: 'conjunto' });
  assert.deepEqual(completo.telas.secundaria, { imagem: '', alt: '', ajuste: 'preencher' });
  assert.equal(validarDadosDispositivo(completo), null);
  const wire = tirarPadroesDispositivo(completo);
  assert.deepEqual(wire, { aparelho: 'conjunto' });
  assert.deepEqual(completarDadosDispositivo(wire), completo);
  const comTelaSecundaria = completarDadosDispositivo({
    aparelho: 'conjunto',
    telas: { secundaria: { imagem: 'imagens/celular.svg' } },
  });
  const reaberto = completarDadosDispositivo(tirarPadroesDispositivo(comTelaSecundaria));
  assert.equal(reaberto.telas.secundaria.imagem, 'imagens/celular.svg');
});

test('referências de tela e poster aceitam assets do projeto e recusam URLs/caminhos externos', () => {
  for (const imagem of ['imagens/tela-1.png', 'imagens/logo.svg', '/api/projetos/demo-1/imagens/celular.webp']) {
    assert.equal(validarDadosDispositivo({ telas: { principal: { imagem } } }), null);
    assert.equal(validarDadosDispositivo({ poster: { imagem, proporcao: 1.5 } }), null);
  }
  for (const imagem of [
    'blob:https://x/a',
    'data:image/png;base64,AA',
    'file:///tmp/a.png',
    'https://example.com/a.png',
    '/tmp/a.png',
    'imagens/../segredo.png',
    'imagens/sub/a.png',
    'imagens/foto.bmp',
  ]) {
    assert.match(validarDadosDispositivo({ telas: { principal: { imagem } } }), /referência precisa/);
  }
  assert.match(validarDadosDispositivo({ poster: { imagem: 'imagens/p.png', proporcao: 0 } }), /proporcao precisa/);
  assert.match(validarDadosDispositivo({ poster: { imagem: '', proporcao: 1 } }), /imagem não pode ficar vazia/);
});

test('schema documenta limites, campos estritos e poster com proporção de origem', () => {
  assert.equal(ESQUEMA_DADOS_DISPOSITIVO.additionalProperties, false);
  assert.deepEqual(ESQUEMA_DADOS_DISPOSITIVO.properties.tamanho, { type: 'number', minimum: 30, maximum: 400 });
  assert.deepEqual(ESQUEMA_DADOS_DISPOSITIVO.properties.poster.required, ['imagem', 'proporcao']);
  assert.equal(
    ESQUEMA_DADOS_DISPOSITIVO.properties.telas.properties.principal.properties.imagem.pattern.includes('api/projetos'),
    true,
  );
  assert.equal(
    ESQUEMA_DADOS_DISPOSITIVO.properties.telas.properties.principal.properties.imagem.pattern.includes('[sS][vV][gG]'),
    true,
  );
  assert.equal('maxLength' in ESQUEMA_DADOS_DISPOSITIVO.properties.telas.properties.principal.properties.imagem, false);
});
