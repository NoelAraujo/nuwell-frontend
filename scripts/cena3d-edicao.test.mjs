// MEMÓRIA: não remover este import. Execute via npm test -- scripts/cena3d-edicao.test.mjs.
// systemd-run limita Node + Vite + Chrome; veja docs/TESTES-E-MEMORIA.md.
import './exigir-limite-memoria.mjs';
import assert from 'node:assert/strict';
import test from 'node:test';
import {
  adicionarEtapa,
  adicionarPeca,
  chaveEstrutural,
  definirParametro,
  definirVista,
  diferencasAoVivo,
  duplicarEtapa,
  duplicarPeca,
  editarPeca,
  moverEtapa,
  removerEtapa,
  removerPeca,
  rotulosDasPecas,
  valoresDaPeca,
} from '../src/lib/block-studio/cena3d/edicao.ts';
import { validarDadosCena3d, criarDadosCena3d } from '../src/lib/blocos/cena3d/modelo.ts';

const vista = (giro = 0) => ({ giro, inclinacao: 60, zoom: 100 });
const base = () => ({
  pecas: [
    { id: 'p1', peca: 'opt-laser', x: 0, y: 0, params: { potencia: 3 } },
    { id: 'p2', peca: 'opt-lente', x: 100, y: 0 },
    { id: 'p3', peca: 'opt-tela', x: 200, y: 0 },
  ],
  marcas: [
    {
      tipo: 'pin',
      texto: 'Laser',
      ancoras: [{ peca: 'p1', ponto: [0, 0, 0] }],
      dx: 0,
      dy: 0,
      cor: '#f00',
      etapas: [1, 2],
    },
    {
      tipo: 'feixe',
      ancoras: [
        { peca: 'p1', ponto: [0, 0, 0] },
        { peca: 'p3', ponto: [0, 0, 0] },
      ],
      cor: '#0f0',
      animado: true,
    },
    { tipo: 'pin', texto: 'Lente', ancoras: [{ peca: 'p2', ponto: [0, 0, 0] }], dx: 0, dy: 0, cor: '#00f' },
  ],
  etapas: [
    { nome: 'A', vista: vista(0) },
    { nome: 'B', vista: vista(10), foco: ['p2', 'p3'], params: { p2: { f: 5 } } },
    { nome: 'C', vista: vista(20), params: { p2: { f: 9 } } },
  ],
});
const valido = (montagem) => validarDadosCena3d({ ...criarDadosCena3d('opt-cena-malus'), montagem });

test('adicionar, editar e duplicar peças geram ids livres e não alteram a montagem de origem', () => {
  const original = base();
  const { id, montagem } = adicionarPeca(original, 'opt-espelho', 10, 20);
  assert.equal(id, 'p4');
  assert.equal(original.pecas.length, 3);
  assert.deepEqual(montagem.pecas.at(-1), { id: 'p4', peca: 'opt-espelho', x: 10, y: 20 });
  const editada = editarPeca(montagem, 'p4', { giro: 30, cor: '#123456', x: 11 });
  assert.deepEqual(editada.pecas.at(-1), { id: 'p4', peca: 'opt-espelho', x: 11, y: 20, giro: 30, cor: '#123456' });
  assert.equal('giro' in editarPeca(editada, 'p4', { giro: undefined }).pecas.at(-1), false);
  const copia = duplicarPeca(editada, 'p1');
  assert.equal(copia.id, 'p5');
  assert.deepEqual(copia.montagem.pecas.at(-1).params, { potencia: 3 });
  copia.montagem.pecas.at(-1).params.potencia = 9;
  assert.equal(copia.montagem.pecas[0].params.potencia, 3);
  assert.equal(valido(copia.montagem), null);
});

test('remover uma peça limpa marcas, foco e parâmetros que a citam', () => {
  const sem = removerPeca(base(), 'p2');
  assert.deepEqual(
    sem.pecas.map((p) => p.id),
    ['p1', 'p3'],
  );
  assert.deepEqual(
    sem.marcas.map((m) => (m.tipo === 'pin' ? m.texto : m.tipo)),
    ['Laser', 'feixe'],
  );
  assert.deepEqual(sem.etapas[1].foco, ['p3']);
  assert.equal(sem.etapas[1].params, undefined);
  assert.equal(valido(sem), null);
  const semLaser = removerPeca(base(), 'p1');
  assert.deepEqual(
    semLaser.marcas.map((m) => m.tipo),
    ['pin'],
    'o feixe perde uma âncora e some, o pin do laser também',
  );
  assert.equal(valido(semLaser), null);
  const semFoco = removerPeca(removerPeca(base(), 'p2'), 'p3');
  assert.equal('foco' in semFoco.etapas[1], false);
});

test('parâmetro para a cena toda apaga o ajuste das etapas; para uma etapa, completa as outras', () => {
  const padroes = { f: 1, potencia: 1 };
  const cena = definirParametro(base(), 'p2', 'f', 7, 'cena');
  assert.equal(cena.pecas[1].params.f, 7);
  assert.deepEqual(
    cena.etapas.map((e) => e.params),
    [undefined, undefined, undefined],
  );
  assert.equal(valoresDaPeca(cena, 'p2', 1, padroes).f, 7);

  const etapa = definirParametro(base(), 'p1', 'potencia', 8, 1);
  assert.equal(etapa.pecas[0].params.potencia, 3, 'a peça mantém o valor da cena');
  assert.deepEqual(
    etapa.etapas.map((e) => e.params.p1),
    [{}, { potencia: 8 }, {}],
  );
  assert.equal(valoresDaPeca(etapa, 'p1', 1, padroes).potencia, 8);
  assert.equal(valoresDaPeca(etapa, 'p1', 2, padroes).potencia, 3);
  assert.equal(valoresDaPeca(etapa, 'p1', 0, padroes).f, 1);
  assert.equal(valido(etapa), null);
});

test('reordenar, duplicar e remover etapas mantém as marcas e informa para onde cada índice foi', () => {
  const subiu = moverEtapa(base(), 2, -1);
  assert.deepEqual(
    subiu.montagem.etapas.map((e) => e.nome),
    ['A', 'C', 'B'],
  );
  assert.deepEqual([0, 1, 2].map(subiu.mapa), [0, 2, 1]);
  assert.deepEqual(subiu.montagem.marcas[0].etapas.toSorted(), [1, 2], 'o pin continua nas etapas B e C');
  assert.equal(moverEtapa(base(), 0, -1).montagem.etapas.length, 3);

  const dupla = duplicarEtapa(base(), 1);
  assert.deepEqual(
    dupla.montagem.etapas.map((e) => e.nome),
    ['A', 'B', 'B (2)', 'C'],
  );
  assert.deepEqual(dupla.montagem.marcas[0].etapas, [1, 3]);
  dupla.montagem.etapas[2].foco.push('p1');
  assert.deepEqual(base().etapas[1].foco, ['p2', 'p3']);
  assert.equal(valido(dupla.montagem), null);

  const sem = removerEtapa(base(), 1);
  assert.deepEqual(
    sem.montagem.etapas.map((e) => e.nome),
    ['A', 'C'],
  );
  assert.deepEqual(sem.montagem.marcas[0].etapas, [1]);
  assert.deepEqual([0, 1, 2].map(sem.mapa), [0, 0, 1]);
  const unica = { ...base(), etapas: [{ nome: 'A', vista: vista() }] };
  assert.equal(removerEtapa(unica, 0).montagem.etapas.length, 1, 'sempre fica uma etapa');
});

test('adicionar etapa e gravar vista', () => {
  const { montagem } = adicionarEtapa(base(), 'D', vista(45));
  assert.deepEqual(montagem.etapas.at(-1), { nome: 'D', vista: vista(45), params: { p2: { f: 9 } } });
  assert.deepEqual(definirVista(montagem, 0, vista(99)).etapas[0].vista, vista(99));
  assert.equal(valido(montagem), null);
});

test('a chave estrutural ignora posição e parâmetros de peças comuns, e nome de etapa', () => {
  const chave = chaveEstrutural(base());
  assert.equal(chaveEstrutural(editarPeca(base(), 'p1', { x: 50, y: 9 })), chave);
  assert.equal(
    chaveEstrutural(definirParametro(base(), 'p1', 'potencia', 5, 'cena')),
    chave,
    'p1 não é citada por etapa',
  );
  const girada = editarPeca(base(), 'p1', { giro: 20 });
  assert.equal(chaveEstrutural(girada), chave);
  assert.deepEqual(diferencasAoVivo(base(), girada).transformar, { p1: { giro: 20 } });
  assert.notEqual(chaveEstrutural(definirParametro(base(), 'p2', 'f', 6, 1)), chave, 'peça citada por etapa entra');
  const renomeada = base();
  renomeada.etapas[0].nome = 'Outro';
  assert.equal(chaveEstrutural(renomeada), chave);
});

test('nomes repetidos ganham a ordem; nomes únicos ficam como estão', () => {
  const pecas = [
    { id: 'p1', peca: 'a', x: 0, y: 0 },
    { id: 'p2', peca: 'a', x: 0, y: 0 },
    { id: 'p3', peca: 'b', x: 0, y: 0, nome: 'Lente' },
  ];
  const rotulos = rotulosDasPecas(pecas, (tipo) => (tipo === 'a' ? 'Pêndulo' : 'Outro'));
  assert.deepEqual(
    [...rotulos],
    [
      ['p1', 'Pêndulo 1'],
      ['p2', 'Pêndulo 2'],
      ['p3', 'Lente'],
    ],
  );
});
