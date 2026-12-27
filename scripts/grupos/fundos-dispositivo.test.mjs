// Dispositivo (aparelhos 3D): uma página, um deck.
// TEST_CONCURRENCY=1 npm test -- scripts/grupos/fundos-dispositivo.test.mjs
import { criarGrupo } from './grupo.mjs';
import { caso } from './fundos-comum.mjs';
import { estudioDoDispositivo } from './fundos-casos-dispositivo.mjs';
import { zoomSemPiscar } from './fundos-casos-dispositivo-zoom.mjs';
import { criarDadosDispositivo } from '../../src/lib/blocos/dispositivo/modelo.ts';

const unico = (bloco, base) => ({
  d: { categoria: 'TESTE', rodape: '' },
  g: { base, colunas: [1], linhas: [1], areas: [[bloco.i]] },
  blocos: [bloco],
});
const cenarios = {
  dispositivo: unico({ i: 'device', T: 'dispositivo', d: {} }, 'grid-four'),
  zoom: {
    d: { categoria: 'Dispositivo' },
    g: { base: 'coluna', areas: [['zd', 'zt']], linhas: [1], colunas: [1.4, 1] },
    blocos: [
      { i: 'zd', T: 'dispositivo', d: criarDadosDispositivo() },
      { i: 'zt', T: 'titulo', d: { titulo: 'Agora pode colocar celulares ou computadores', subtitulo: '' } },
    ],
  },
};
const grupo = criarGrupo('fundos-dispositivo', cenarios);

caso(grupo, 'dispositivo: estúdio, upload, Apply/poster, Cancelar, desfazer/refazer e reabrir', () =>
  estudioDoDispositivo(grupo, cenarios),
);
for (const selecionar of [false, true])
  caso(
    grupo,
    `zoom do conteúdo não faz o título nem o dispositivo piscarem (dispositivo ${selecionar ? 'selecionado' : 'sem seleção'})`,
    () => zoomSemPiscar(grupo, cenarios, selecionar),
  );
