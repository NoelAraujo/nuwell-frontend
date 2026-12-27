// Vazado: uma página, um deck. Ficam em arquivos próprios: fundos-dinamico (o deck deles tem fórmulas,
// e o renderizador do vazado exige que o MathJax não carregue) e fundos-dispositivo (com as miniaturas
// 3D no mesmo deck, mudar o tamanho do slide no renderizador travava a página por mais de 30 s).
// TEST_CONCURRENCY=1 npm test -- scripts/grupos/fundos.test.mjs
import { criarGrupo } from './grupo.mjs';
import { caso } from './fundos-comum.mjs';
import { sangria } from './fundos-casos-vazado-sangria.mjs';
import { renderizador } from './fundos-casos-vazado-renderer.mjs';
import { ajustes } from './fundos-casos-vazado-ajustes.mjs';
import { estudioCompleto } from './fundos-casos-vazado-estudio.mjs';
import { criarDoZero } from './fundos-casos-vazado-criacao.mjs';
import { criarDadosVazado } from '../../src/lib/blocos/vazado/modelo.ts';

const vazado = (mudar) => {
  const dados = criarDadosVazado();
  mudar(dados);
  return dados;
};
const unico = (bloco, base = 'coluna') => ({
  d: { categoria: 'TESTE', rodape: '' },
  g: { base, colunas: [1], linhas: [1], areas: [[bloco.i]] },
  blocos: [bloco],
});

const cenarios = {
  // Os dois primeiros são consecutivos e abrem o deck: a apresentação (e o toque) partem daqui.
  sangria: {
    d: { categoria: 'ABERTURA', rodape: 'Rodapé de teste' },
    // Vagas e uma célula parcial: sangria deve ignorar a posição original na grade.
    g: {
      base: 'bento',
      colunas: [1, 1],
      linhas: [1, 1],
      areas: [
        ['sabre', '.'],
        ['.', '.'],
      ],
      vagas: [
        { l0: 0, l1: 1, c0: 1, c1: 2 },
        { l0: 1, l1: 2, c0: 0, c1: 2 },
      ],
    },
    blocos: [
      {
        i: 'sabre',
        T: 'vazado',
        d: vazado((d) => {
          d.texto = 'Abertura';
          d.fundo.tipo = 'imagem';
          d.fundo.imagem = 'imagens/grande.svg';
          d.fundo.alt = 'Imagem grande para testar movimento e filtros';
          d.efeitos.desfoque = 1;
          d.efeitos.saturacao = 1.25;
          d.movimento = { kenBurns: true, parallax: true, entrada: true };
        }),
      },
    ],
  },
  conteudo: unico({ i: 'sconteudo', T: 'texto', d: { texto: 'Segundo slide' } }, 'grid-four'),
  renderer: {
    d: { categoria: 'Teste', rodape: 'Renderizador' },
    g: { base: 'coluna', colunas: [1, 1, 1], linhas: [1], areas: [['rabre', 'rformula', 'rerro']] },
    blocos: [
      { i: 'rabre', T: 'vazado', d: { texto: 'W'.repeat(80), fundo: { tipo: 'imagem', imagem: '', cor: '#ffffff' } } },
      { i: 'rformula', T: 'vazado', d: { texto: 'formula' } },
      { i: 'rerro', T: 'vazado', d: { texto: 'Texto $\\frac{a}{b}$ misturado' } },
    ],
  },
  ajustes: unico({
    i: 'vaj',
    T: 'vazado',
    d: { texto: 'Italico visivel', fundo: { tipo: 'imagem', imagem: 'imagens/cena.svg' } },
  }),
  estudio: unico(
    {
      i: 'vest',
      T: 'vazado',
      d: vazado((d) => {
        d.fundo.tipo = 'imagem';
        d.fundo.imagem = 'imagens/foco.svg';
        d.fundo.alt = 'Imagem escura para teste de contraste';
      }),
    },
    'grid-four',
  ),
  vazio: { d: { categoria: 'ABERTURA' }, g: { base: 'coluna', colunas: [1], linhas: [1], areas: [['.']] }, blocos: [] },
};
const grupo = criarGrupo('fundos', cenarios);

for (const [titulo, corpo] of [
  ['vazado: sangria, grade, foco, rótulos, proporções, miniatura e apresentação', sangria],
  ['vazado: máscara, ajuste de texto e fórmula MathJax em SVG', renderizador],
  ['vazado: itálico visível, imagem carregada após editar e prévia de movimento', ajustes],
  ['texto vazado: ferramentas, contraste, upload, persistência e histórico', estudioCompleto],
  ['texto vazado: inserir do zero, configurar, salvar, reabrir e apresentar', criarDoZero],
])
  caso(grupo, titulo, () => corpo(grupo, cenarios));
