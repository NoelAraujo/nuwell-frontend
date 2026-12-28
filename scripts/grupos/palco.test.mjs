// Palco: uma página, um deck, um slide por cenário (antes, um Vite e um Chrome por arquivo).
// TEST_CONCURRENCY=1 npm test -- scripts/grupos/palco.test.mjs
import { criarGrupo } from './grupo.mjs';
import { carregador } from './palco-comum.mjs';
import * as listaFonte from './palco-casos-lista-fonte.mjs';
import * as caixaVisual from './palco-casos-caixa-visual.mjs';
import * as codigoArquivo from './palco-casos-codigo-arquivo.mjs';
import * as codigoTab from './palco-casos-codigo-tab.mjs';
import * as livresZoom from './palco-casos-livres-zoom.mjs';
import * as legendaZoom from './palco-casos-legenda-zoom.mjs';
import * as anotacoes from './palco-casos-anotacoes.mjs';
import * as aparencia from './palco-casos-aparencia.mjs';
import * as preferencias from './palco-casos-preferencias.mjs';
import * as imagensIdb from './palco-casos-imagens-idb.mjs';

const casos = [
  listaFonte, // primeiro: mede os três primeiros slides da tira
  caixaVisual,
  codigoArquivo,
  codigoTab,
  livresZoom,
  legendaZoom,
  anotacoes,
  aparencia,
  preferencias,
  imagensIdb,
];

const cenarios = Object.assign({}, ...casos.map((modulo) => modulo.cenarios), {
  // Os casos de zoom montam os próprios slides; o de IndexedDB nem usa o deck.
  zoom: { blocos: [{ i: 'base', T: 'texto', d: { texto: 'Base' } }] },
});

const grupo = criarGrupo('palco', cenarios);
const carregar = carregador(grupo, cenarios);
const caso = (titulo, corpo) => grupo.caso(titulo, () => corpo({ carregar }));
for (const modulo of casos) modulo.registrar(caso, grupo);
