import assert from 'node:assert/strict';
import test from 'node:test';
import { avaliarEntropiaSlide, otimizarDeckGuloso } from '../../src/lib/deck/entropia/index.ts';

function slideBase(id, blocks, grid, extra = {}) {
  return {
    id,
    layout: 'coluna',
    square: false,
    category: '',
    number: String(id).padStart(2, '0'),
    footer: '',
    blocks,
    grid,
    ...extra,
  };
}

test('otimizador guloso (ganho/custo) elimina red-flags e preserva slides leves intactos', () => {
  const leve = slideBase(
    1,
    [
      { id: 't1', type: 'titulo', data: { titulo: 'Ganho medido no ensaio', subtitulo: 'Visão geral' } },
      { id: 'i1', type: 'indicador', data: { valor: '42', unidade: '%', legenda: 'ganho medido' } },
    ],
    { colunas: [1], linhas: [0.25, 1], areas: [['t1'], ['i1']] },
  );

  const tabelaDensa = slideBase(
    2,
    [
      { id: 't2', type: 'titulo', data: { titulo: 'Energia por amostra', subtitulo: '', semSubtitulo: true } },
      {
        id: 'tab',
        type: 'tabela',
        data: {
          cabecalhos: ['Amostra', 'L (nm)', 'E1 (eV)', 'E2 (eV)', 'Erro (%)'],
          linhas: [
            ['QW-01', '1.00', '0.376', '1.504', '1.2'],
            ['QW-02', '1.25', '0.241', '0.963', '0.9'],
            ['QW-03', '1.50', '0.167', '0.669', '1.4'],
            ['QW-04', '2.00', '0.094', '0.376', '0.8'],
            ['QW-05', '2.50', '0.060', '0.241', '1.1'],
          ],
        },
      },
    ],
    { colunas: [1], linhas: [0.2, 1], areas: [['t2'], ['tab']] },
  );

  const tresColunas = slideBase(
    3,
    [
      { id: 't3', type: 'titulo', data: { titulo: 'Três formulações', subtitulo: '', semSubtitulo: true } },
      {
        id: 'c1',
        type: 'texto',
        data: {
          texto:
            'Na formulação de Schrödinger os estados evoluem continuamente no tempo enquanto os operadores permanecem fixos em problemas unidimensionais e espectros atômicos.',
        },
      },
      {
        id: 'c2',
        type: 'texto',
        data: {
          texto:
            'Na formulação de Heisenberg o estado permanece estático e toda a dinâmica temporal passa para os operadores observáveis via comutadores com o hamiltoniano.',
        },
      },
      {
        id: 'c3',
        type: 'texto',
        data: {
          texto:
            'Na formulação de integrais de caminho de Feynman a amplitude soma todas as trajetórias possíveis ponderadas pela fase da ação clássica.',
        },
      },
    ],
    {
      colunas: [1, 1, 1],
      linhas: [0.18, 1],
      areas: [
        ['t3', 't3', 't3'],
        ['c1', 'c2', 'c3'],
      ],
    },
    { layout: 'columns' },
  );

  const derivacaoLonga = slideBase(
    4,
    [
      { id: 't4', type: 'titulo', data: { titulo: 'Derivação', subtitulo: '', semSubtitulo: true } },
      {
        id: 'eq',
        type: 'equacao',
        data: {
          latex: [
            '\\begin{aligned}',
            '1 &= \\int_0^L |\\psi_n(x)|^2\\,dx \\\\',
            '  &= |A|^2 \\int_0^L \\sin^2\\!\\left(\\frac{n\\pi x}{L}\\right)dx \\\\',
            '  &= |A|^2 \\int_0^L \\frac{1 - \\cos(2n\\pi x / L)}{2}\\,dx \\\\',
            '  &= |A|^2 \\left[\\frac{L}{2} - \\frac{L}{4n\\pi}\\sin(2n\\pi)\\right] \\\\',
            '  &\\Rightarrow A = \\sqrt{\\frac{2}{L}}',
            '\\end{aligned}',
          ].join('\n'),
          legenda: 'Normalização completa.',
        },
      },
    ],
    { colunas: [1], linhas: [0.2, 1], areas: [['t4'], ['eq']] },
  );

  const res = otimizarDeckGuloso([leve, tabelaDensa, tresColunas, derivacaoLonga]);

  assert.ok(res.passos.length > 0, 'deve aplicar ao menos uma ação');
  assert.equal(res.resumo.redFlagsDepois, 0, 'não deve restar nenhum red-flag');
  assert.equal(res.resumo.alertasDepois, 0, 'todos os slides devem ficar leves (ok)');
  assert.ok(res.resumo.scoreMedioDepois < res.resumo.scoreMedioAntes);

  // Slide 1 (já leve) permanece intacto
  assert.deepEqual(res.slides[0].blocks, leve.blocks);

  // Todos os IDs de slide são únicos
  const ids = new Set(res.slides.map((s) => s.id));
  assert.equal(ids.size, res.slides.length);

  // Equação aligned recebeu revelação linha a linha
  assert.ok(
    res.passos.some((p) => p.acao === 'equacao-linha-a-linha'),
    'deve preferir equação linha a linha pela alta razão ganho/custo',
  );

  // Nenhum slide final em atencao ou red-flag
  for (const s of res.slides) {
    const r = avaliarEntropiaSlide(s);
    assert.notEqual(r.nivel, 'red-flag');
    assert.notEqual(r.nivel, 'atencao');
  }
});

test('otimizador guloso não altera deck que já está todo leve', () => {
  const leve = slideBase(
    1,
    [
      { id: 't1', type: 'titulo', data: { titulo: 'Capa', subtitulo: 'Aula 1' } },
      { id: 'bg', type: 'dinamico', data: { titulo: 'Capa', subtitulo: 'Aula 1', estilo: 'aurora', paleta: 'oceano' } },
    ],
    { colunas: [1], linhas: [0.25, 1], areas: [['t1'], ['bg']] },
  );

  const res = otimizarDeckGuloso([leve]);
  assert.equal(res.passos.length, 0);
  assert.equal(res.resumo.alertasAntes, 0);
  assert.equal(res.resumo.alertasDepois, 0);
  assert.equal(res.slides.length, 1);
});

test('otimizador remove bloco vazio e faixa superior vazia acima de um quiz', () => {
  const slideComVazio = slideBase(
    6,
    [
      { id: 'vazio', type: 'texto', data: { texto: '   ' } },
      {
        id: 'quiz',
        type: 'atividade',
        data: {
          modalidade: 'quiz',
          titulo: 'Checagem',
          pergunta: 'Qual é a unidade de energia?',
          opcoes: ['Joule', 'Newton', 'Watt'],
          indiceCorreto: 0,
        },
      },
    ],
    { colunas: [1], linhas: [0.4, 0.6], areas: [['vazio'], ['quiz']] },
  );

  const res = otimizarDeckGuloso([slideComVazio]);
  assert.ok(res.passos.some((p) => p.acao === 'limpar-vazios'));
  assert.equal(res.slides[0].blocks.length, 1);
  assert.equal(res.slides[0].blocks[0].id, 'quiz');
  assert.equal(res.slides[0].grid.areas.length, 1);
  assert.deepEqual(res.slides[0].grid.areas, [['quiz']]);
});

test('otimizador remove vaga reservada (grid.vagas) acima de um quiz e expande o quiz', () => {
  const slideComVaga = slideBase(
    6,
    [
      {
        id: 'quiz',
        type: 'atividade',
        data: {
          modalidade: 'quiz',
          titulo: 'Checagem',
          pergunta: 'Qual é a unidade de energia?',
          opcoes: ['Joule', 'Newton', 'Watt'],
          indiceCorreto: 0,
        },
      },
    ],
    {
      colunas: [1],
      linhas: [0.35, 0.65],
      areas: [['.'], ['quiz']],
      vagas: [{ l0: 0, l1: 1, c0: 0, c1: 1 }],
    },
  );

  const res = otimizarDeckGuloso([slideComVaga]);
  assert.ok(res.passos.some((p) => p.acao === 'limpar-vazios'));
  assert.equal(res.slides[0].grid.vagas, undefined);
  assert.deepEqual(res.slides[0].grid.areas, [['quiz']]);
});

test('otimizador preserva a evidência e deixa a conclusão a cargo do autor', () => {
  for (const titulo of ['Introdução', 'Resultados']) {
    const slide = slideBase(
      1,
      [
        { id: 't', type: 'titulo', data: { titulo, subtitulo: 'Visão geral' } },
        { id: 'i', type: 'indicador', data: { valor: '42', unidade: '%', legenda: 'ganho medido' } },
      ],
      { colunas: [1], linhas: [0.25, 1], areas: [['t'], ['i']] },
    );
    const res = otimizarDeckGuloso([slide]);
    assert.equal(res.passos.length, 0);
    assert.deepEqual(res.slides[0].blocks, slide.blocks);
    assert.equal(res.resumo.alertasDepois, 1);
    assert.deepEqual(
      avaliarEntropiaSlide(res.slides[0]).sugestoes.map((s) => s.codigo),
      ['explicitar-conclusao'],
    );
  }
});
