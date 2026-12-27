// Fundos dinâmicos, foto no estúdio e fogo: uma página, um deck.
// TEST_CONCURRENCY=1 npm test -- scripts/grupos/fundos-dinamico.test.mjs
import { criarGrupo } from './grupo.mjs';
import { caso } from './fundos-comum.mjs';
import { poseSangriaEApresentacao } from './fundos-casos-dinamico-palco.mjs';
import { edicaoInline, experiencia } from './fundos-casos-dinamico-edicao.mjs';
import { fotoEDinamico } from './fundos-casos-foto.mjs';
import { cacheDeMascaras, contextoPerdido } from './fundos-casos-burn.mjs';
import { criarDadosDinamico } from '../../src/lib/blocos/dinamico/modelo.ts';

const fundo = (i, estilo, paleta) => ({
  d: { categoria: 'Fundo dinâmico' },
  blocos: [{ i, T: 'dinamico', d: { ...criarDadosDinamico(), estilo, paleta, cores: undefined } }],
});

const cenarios = {
  // Os três primeiros são consecutivos: a apresentação avança de um para o outro.
  malha: fundo('dmalha', 'malha', 'aurora'),
  aurora: fundo('daurora', 'aurora', 'papel'),
  conico: fundo('dconico', 'conico', 'aurora'),
  edicao: {
    d: { categoria: 'Fundo' },
    blocos: [{ i: 'dedit', T: 'dinamico', d: { titulo: 'Título antigo', subtitulo: '' } }],
  },
  experiencia: {
    d: { categoria: 'Fundo' },
    blocos: [
      {
        i: 'dexp',
        T: 'dinamico',
        d: { titulo: 'Energia $E=mc^2$', subtitulo: 'Probabilidade $\\frac{1}{2}$', velocidade: 3 },
      },
    ],
  },
  foto: {
    d: { categoria: 'Foto' },
    blocos: [
      {
        i: 'foto',
        T: 'figura',
        d: {
          imagem: '/api/projetos/demo/imagens/foto.webp',
          alt: 'Cidade vista do alto',
          legenda: 'A cidade e suas conexões',
        },
      },
    ],
  },
};
const grupo = criarGrupo('fundos-dinamico', cenarios);

for (const [titulo, corpo] of [
  ['fundo dinâmico: pose, sangria, três estilos, escalas, apresentação', poseSangriaEApresentacao],
  ['o fundo dinâmico aceita editar título e subtítulo no palco', edicaoInline],
  ['dinâmico: LaTeX, navegação única, cores compartilhadas e movimento perceptível', experiencia],
  ['foto e dinâmico: configurar, cancelar, aplicar, reabrir, restaurar e histórico', fotoEDinamico],
  ['acquireStage devolve um contexto utilizável depois de webglcontextlost', contextoPerdido],
  ['variantsFor não retém variantes de todos os tamanhos de palco já vistos', cacheDeMascaras],
])
  caso(grupo, titulo, () => corpo(grupo, cenarios));
