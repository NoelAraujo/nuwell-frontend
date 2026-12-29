// MEMÓRIA: não remover este import. Use npm test -- scripts/movimento-ndjson.test.mjs;
// systemd-run limita toda a árvore a 4 GiB, sem swap. Ver docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { abrir, paraNDJSON } from '../../src/lib/deck/ndjson.ts';
import { ESQUEMA_REGISTROS } from '../../src/lib/deck/esquema.ts';
import { validarDadosCena3d } from '../../src/lib/blocos/cena3d/modelo.ts';
import {
  CENAS_MOVIMENTO,
  CORPOS_MOVIMENTO,
  ESTILOS_MOVIMENTO,
  LIMITES_MOVIMENTO,
  MOTORES_MOVIMENTO,
  PADROES_MOVIMENTO,
  REPRODUCOES_MOVIMENTO,
  compilarMovimento3d,
  completarDadosMovimento,
  padroesDaCena,
  validarDadosMovimento,
} from '../../src/lib/blocos/movimento/modelo.ts';
import { ESQUEMA_DADOS_MOVIMENTO } from '../../src/lib/blocos/movimento/esquema.ts';
import {
  CORPOS_REALISTAS_MOVIMENTO,
  CORPOS_VETOR_MOVIMENTO,
  GRUPOS_CORPOS_MOVIMENTO,
  SPRITES_MOVIMENTO,
} from '../../src/lib/blocos/movimento/sprites.ts';
import { calcularIntervaloVisivel, calcularPaginasNavegaveis } from '../../src/lib/workspace/paginacao.ts';

const deckComMovimento = (dados) => ({
  titulo: 'Física',
  slides: [
    {
      id: 1,
      layout: 'coluna',
      square: false,
      category: 'Cinemática',
      number: '01',
      footer: '',
      blocks: [{ id: 'm', type: 'movimento', data: completarDadosMovimento(dados) }],
      grid: { colunas: [1], linhas: [1], areas: [['m']] },
    },
  ],
});

const linhaDoMovimento = (texto) => JSON.parse(texto.split('\n').find((linha) => linha.includes('"T":"movimento"')));

const ndjsonCruComD = (d) =>
  [
    JSON.stringify({ f: 'nuwell/deck/1', v: 3, t: 'Física' }),
    JSON.stringify({ i: 's0000001', T: 'slide', g: { base: 'coluna', colunas: [1], linhas: [1], areas: [['m']] } }),
    JSON.stringify({ i: 'm', T: 'movimento', d }),
  ].join('\n') + '\n';

test('modelo, sprites e esquema de movimento têm paridade exata 1-para-1', () => {
  const chavesModelo = Object.keys(PADROES_MOVIMENTO).sort();
  const chavesEsquema = Object.keys(ESQUEMA_DADOS_MOVIMENTO.properties).sort();
  assert.deepEqual(chavesEsquema, chavesModelo);

  const registro = ESQUEMA_REGISTROS.oneOf.find((r) => r.properties?.T?.const === 'movimento');
  assert.ok(registro, 'movimento deve estar em ESQUEMA_REGISTROS');
  assert.deepEqual(Object.keys(registro.properties.d.properties).sort(), chavesModelo);
  assert.equal(registro.properties.d.additionalProperties, false);
  assert.deepEqual(registro.properties.d.properties.cena.enum, [...CENAS_MOVIMENTO]);
  assert.deepEqual(registro.properties.d.properties.corpo.enum, [...CORPOS_MOVIMENTO]);
  assert.deepEqual(registro.properties.d.properties.estilo.enum, [...ESTILOS_MOVIMENTO]);
  assert.deepEqual(registro.properties.d.properties.motor.enum, [...MOTORES_MOVIMENTO]);
  assert.deepEqual(registro.properties.d.properties.reproducao.enum, [...REPRODUCOES_MOVIMENTO]);

  // Todos os corpos realistas têm sprite e pertencem a exatamente um grupo do estúdio.
  assert.equal(CORPOS_MOVIMENTO.length, CORPOS_VETOR_MOVIMENTO.length + CORPOS_REALISTAS_MOVIMENTO.length);
  const nosGrupos = GRUPOS_CORPOS_MOVIMENTO.flatMap(([, itens]) => itens);
  assert.deepEqual([...nosGrupos].sort(), [...CORPOS_MOVIMENTO].sort());
  for (const corpo of CORPOS_REALISTAS_MOVIMENTO) {
    assert.ok(SPRITES_MOVIMENTO[corpo]?.arquivo, `sprite ausente para ${corpo}`);
  }
});

test('viagem de ida e volta preserva padrões por cena e payload completo de 23 campos', () => {
  for (const cena of CENAS_MOVIMENTO) {
    const texto = paraNDJSON(deckComMovimento(padroesDaCena(cena)));
    assert.deepEqual(linhaDoMovimento(texto).d, { cena });
    const aberto = abrir(texto);
    assert.equal(aberto.ok, true, aberto.erro);
    assert.deepEqual(aberto.deck.slides[0].blocks[0].data, padroesDaCena(cena));
  }

  // Em MRU, v0=6 é padrão (some), enquanto v0=18 (padrão global) precisa ser gravado.
  const mruPadrao = paraNDJSON(deckComMovimento({ cena: 'mru', v0: 6 }));
  assert.equal('v0' in linhaDoMovimento(mruPadrao).d, false);
  const mruRapido = paraNDJSON(deckComMovimento({ cena: 'mru', v0: 18 }));
  assert.equal(linhaDoMovimento(mruRapido).d.v0, 18);
  assert.equal(abrir(mruRapido).deck.slides[0].blocks[0].data.v0, 18);

  // Todos os 23 campos fora do padrão (incluindo título com 120 code points de emoji).
  const titulo120 = '🚀'.repeat(LIMITES_MOVIMENTO.tituloMax);
  const completo = {
    reproducao: 'passos',
    motor: 'formas3d',
    cena: 'plano-inclinado',
    corpo: 'falcon9',
    estilo: 'tecnico',
    titulo: titulo120,
    v0: 12.5,
    aceleracao: -4.2,
    angulo: 45,
    raio: 180,
    gravidade: 1.62,
    passos: 10,
    mostrarTrajetoria: false,
    mostrarVetores: false,
    mostrarGrade: false,
    quadriculado: true,
    mostrarRotulos: false,
    girarCamera: true,
    corCorpo: '#112233',
    corVelocidade: '#22aa44',
    corAceleracao: '#ee3322',
    fundo: 'escuro',
    duracao: 1200,
  };
  const texto = paraNDJSON(deckComMovimento(completo));
  assert.equal(Object.keys(linhaDoMovimento(texto).d).length, Object.keys(PADROES_MOVIMENTO).length);
  const aberto = abrir(texto);
  assert.equal(aberto.ok, true, aberto.erro);
  assert.deepEqual(aberto.deck.slides[0].blocks[0].data, completo);
});

test('todos os corpos e estilos passam no round-trip NDJSON', () => {
  for (const corpo of CORPOS_MOVIMENTO) {
    const texto = paraNDJSON(deckComMovimento({ cena: 'obliquo', corpo }));
    const aberto = abrir(texto);
    assert.equal(aberto.ok, true, `${corpo}: ${aberto.erro}`);
    assert.equal(aberto.deck.slides[0].blocks[0].data.corpo, corpo);
  }
  for (const estilo of ESTILOS_MOVIMENTO) {
    const texto = paraNDJSON(deckComMovimento({ cena: 'circular', estilo }));
    const aberto = abrir(texto);
    assert.equal(aberto.ok, true, `${estilo}: ${aberto.erro}`);
    assert.equal(aberto.deck.slides[0].blocks[0].data.estilo, estilo);
  }
});

test('validarDadosMovimento e abrir() recusam rigorosamente entradas inválidas', () => {
  const invalidos = [
    ['d nulo', null],
    ['d array', []],
    ['sem cena', {}],
    ['cena desconhecida', { cena: 'queda-livre' }],
    ['campo desconhecido', { cena: 'mru', extra: 1 }],
    ['reproducao inválida', { cena: 'mru', reproducao: 'loop' }],
    ['motor inválido', { cena: 'mru', motor: 'webgl' }],
    ['corpo inválido', { cena: 'mru', corpo: 'elefante' }],
    ['estilo inválido', { cena: 'mru', estilo: 'neon' }],
    ['fundo inválido', { cena: 'mru', fundo: 'azul' }],
    ['titulo não-string', { cena: 'mru', titulo: 42 }],
    ['titulo > 120 code points', { cena: 'mru', titulo: 'a'.repeat(LIMITES_MOVIMENTO.tituloMax + 1) }],
    ['v0 negativo', { cena: 'mru', v0: -0.1 }],
    ['v0 acima do máximo', { cena: 'mru', v0: 100.1 }],
    ['aceleracao fora do limite', { cena: 'mruv', aceleracao: 41 }],
    ['angulo abaixo do mínimo', { cena: 'obliquo', angulo: 4 }],
    ['raio acima do máximo', { cena: 'circular', raio: 201 }],
    ['gravidade abaixo do mínimo', { cena: 'pendulo', gravidade: 0.5 }],
    ['passos fracionário', { cena: 'mru', passos: 4.5 }],
    ['passos fora do limite', { cena: 'mru', passos: 13 }],
    ['duracao fracionária', { cena: 'mru', duracao: 500.5 }],
    ['duracao abaixo do mínimo', { cena: 'mru', duracao: 50 }],
    ['flag não-booleana', { cena: 'mru', quadriculado: 'sim' }],
    ['cor curta #rgb', { cena: 'mru', corCorpo: '#123' }],
    ['cor nomeada', { cena: 'mru', corVelocidade: 'green' }],
    ['cor hex inválida', { cena: 'mru', corAceleracao: '#gggggg' }],
  ];
  for (const [caso, d] of invalidos) {
    assert.notEqual(validarDadosMovimento(d), null, `validarDadosMovimento devia recusar: ${caso}`);
    const aberto = abrir(ndjsonCruComD(d));
    assert.equal(aberto.ok, false, `abrir() devia recusar: ${caso}`);
  }
});

test('compilarMovimento3d produz DadosCena3d válido em todas as cenas, modos e estilos', () => {
  for (const cena of CENAS_MOVIMENTO) {
    for (const reproducao of REPRODUCOES_MOVIMENTO) {
      for (const estilo of ESTILOS_MOVIMENTO) {
        const dados = completarDadosMovimento({ cena, reproducao, estilo, motor: 'formas3d', corpo: 'falcon9' });
        const cena3d = compilarMovimento3d(dados);
        assert.equal(validarDadosCena3d(cena3d), null, `${cena}/${reproducao}/${estilo}`);
      }
    }
  }
});

test('utilitários de paginação do dashboard calculam intervalos e reticências corretamente', () => {
  assert.deepEqual(calcularIntervaloVisivel(1, 20, 0, 0), { inicio: 0, fim: 0 });
  assert.deepEqual(calcularIntervaloVisivel(1, 20, 20, 45), { inicio: 1, fim: 20 });
  assert.deepEqual(calcularIntervaloVisivel(3, 20, 5, 45), { inicio: 41, fim: 45 });

  assert.deepEqual(calcularPaginasNavegaveis(1, 0), []);
  assert.deepEqual(calcularPaginasNavegaveis(1, 1), [1]);
  assert.deepEqual(calcularPaginasNavegaveis(3, 7), [1, 2, 3, 4, 5, 6, 7]);
  assert.deepEqual(calcularPaginasNavegaveis(1, 10), [1, 2, '…', 10]);
  assert.deepEqual(calcularPaginasNavegaveis(5, 10), [1, '…', 4, 5, 6, '…', 10]);
  assert.deepEqual(calcularPaginasNavegaveis(10, 10), [1, '…', 9, 10]);
});
