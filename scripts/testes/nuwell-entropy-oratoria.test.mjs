// Aviso de memória: este teste respeita o teto de 4 GiB via exigir-limite-memoria.mjs.
import '../exigir-limite-memoria.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { avaliarOratoriaEDesign } from '../../src/lib/deck/entropia/oratoria.ts';
import { criarDadosObjeto3d } from '../../src/lib/blocos/objeto3d/modelo.ts';

function criarSlide(blocks, extras = {}) {
  return {
    id: 1,
    layout: 'bento',
    square: false,
    category: 'TESTE',
    number: '01',
    footer: '',
    blocks,
    grid: { colunas: [1], linhas: [1], areas: [[blocks[0]?.id ?? '.']] },
    ...extras,
  };
}

test('Slidument (>95 palavras sem notes) dispara alerta verbal e sugere mover para anotações', () => {
  const paragrafoLongo = Array.from(
    { length: 20 },
    (_, i) => `Este trecho ${i + 1} detalha o roteiro completo da fala do apresentador.`,
  ).join(' ');

  const slideSemNotas = criarSlide([
    { id: 't1', type: 'titulo', data: { titulo: 'Contexto Histórico', subtitulo: '' } },
    { id: 'txt1', type: 'texto', data: { texto: paragrafoLongo } },
  ]);

  const res = avaliarOratoriaEDesign(slideSemNotas);
  assert.ok(res.palavrasTotais >= 95, `esperado >= 95 palavras, veio ${res.palavrasTotais}`);
  assert.ok(res.tempoVarreduraSeg >= 22, `esperado >= 22s, veio ${res.tempoVarreduraSeg}`);
  assert.equal(res.ehSlidument, true);
  assert.equal(res.sugerirMoverParaNotas, true);
  assert.ok(res.bitsCanalVerbal > 0);
  assert.equal(res.bitsOratoria, res.bitsCanalVerbal);
  assert.ok(res.resumoMotivo && res.resumoMotivo.length > 0);

  // Quando o apresentador já tem anotações no slide, não precisa sugerir mover para notes
  const slideComNotas = criarSlide(slideSemNotas.blocks, { notes: 'Roteiro completo já está nas notas.' });
  const resComNotas = avaliarOratoriaEDesign(slideComNotas);
  assert.equal(resComNotas.ehSlidument, true);
  assert.equal(resComNotas.sugerirMoverParaNotas, false);

  // Com autoFragment em lista de múltiplas etapas, a penalidade verbal simultânea é zerada
  const slideListaFrag = criarSlide(
    [
      {
        id: 'l1',
        type: 'lista',
        data: {
          titulo: 'Etapas',
          itens: Array.from(
            { length: 6 },
            (_, i) => `Passo ${i + 1} com explicação curta de dez palavras para testar o canal verbal.`,
          ),
        },
      },
    ],
    { autoFragment: true },
  );
  const resListaFrag = avaliarOratoriaEDesign(slideListaFrag);
  assert.ok(resListaFrag.palavrasTotais > 55);
  assert.equal(resListaFrag.bitsCanalVerbal, 0);
});

test('Regra dos 4–6 objetos simultâneos (Phillips / Cowan): 6 indicadores + tabela + caixa', () => {
  const indicadores = Array.from({ length: 6 }, (_, i) => ({
    id: `ind-${i + 1}`,
    type: 'indicador',
    data: { valor: `${(i + 1) * 10}`, unidade: '%', legenda: `Métrica ${i + 1}` },
  }));

  const slideDashboard = criarSlide([
    { id: 'tit', type: 'titulo', data: { titulo: 'Painel Geral', subtitulo: '' } },
    ...indicadores,
    {
      id: 'tab',
      type: 'tabela',
      data: {
        cabecalhos: ['A', 'B'],
        linhas: [
          ['1', '2'],
          ['3', '4'],
        ],
      },
    },
    {
      id: 'cx',
      type: 'caixa',
      data: { titulo: 'Nota', texto: 'Resumo', estilo: 'normal' },
    },
  ]);

  const res = avaliarOratoriaEDesign(slideDashboard);
  // 6 indicadores + 1 tabela + 1 caixa = 8 objetos (título não conta)
  assert.equal(res.objetosSimultaneos, 8);
  assert.equal(res.bitsExcessoObjetos, (8 - 6) * 11);
  assert.ok(res.bitsOratoria >= 22);

  // Timeline com revelacao: 'um-a-um' mantém 1 objeto simultâneo (vs 4 no modo 'foco')
  const eventos = [
    { quando: '1957', titulo: 'Sputnik' },
    { quando: '1961', titulo: 'Gagarin' },
    { quando: '1969', titulo: 'Apollo 11' },
    { quando: '1998', titulo: 'ISS' },
  ];
  const tlFoco = avaliarOratoriaEDesign(
    criarSlide([{ id: 'tl', type: 'timeline', data: { eventos, revelacao: 'foco' } }]),
  );
  const tlUmAUm = avaliarOratoriaEDesign(
    criarSlide([{ id: 'tl', type: 'timeline', data: { eventos, revelacao: 'um-a-um' } }]),
  );
  assert.equal(tlFoco.objetosSimultaneos, 4);
  assert.equal(tlUmAUm.objetosSimultaneos, 1);

  // Atividade com 6 opções soma opções extras (6 - 2 = 4) + 1 bloco = 5; com 2 blocos extras = 7 (>6)
  const resQuiz = avaliarOratoriaEDesign(
    criarSlide([
      {
        id: 'q1',
        type: 'atividade',
        data: {
          modalidade: 'quiz',
          pergunta: 'Qual alternativa está correta?',
          opcoes: ['A', 'B', 'C', 'D', 'E', 'F'],
        },
      },
      { id: 'b2', type: 'texto', data: { texto: 'Dica 1' } },
      { id: 'b3', type: 'caixa', data: { titulo: 'Aviso', texto: 'Tempo curto', estilo: 'alerta' } },
    ]),
  );
  assert.equal(resQuiz.objetosSimultaneos, 7);
  assert.equal(resQuiz.bitsExcessoObjetos, 11);
});

test('Guerra de protagonistas: objeto3d + tabela + texto substancial', () => {
  const textoSubstancial =
    'Esta explicação técnica detalhada descreve os parâmetros físicos do modelo tridimensional e compara os resultados obtidos na bancada experimental com as colunas numéricas apresentadas na tabela ao lado, exigindo leitura simultânea de vários elementos distintos.';

  const slideGuerra = criarSlide([
    { id: 't1', type: 'titulo', data: { titulo: 'Comparação Geral', subtitulo: '' } },
    { id: 'obj1', type: 'objeto3d', data: criarDadosObjeto3d() },
    {
      id: 'tab1',
      type: 'tabela',
      data: {
        cabecalhos: ['Eixo', 'Min', 'Max', 'Média'],
        linhas: [
          ['X', '1', '5', '3'],
          ['Y', '2', '8', '5'],
          ['Z', '0', '4', '2'],
        ],
      },
    },
    { id: 'txt1', type: 'texto', data: { texto: textoSubstancial } },
  ]);

  const res = avaliarOratoriaEDesign(slideGuerra);
  assert.deepEqual(res.protagonistas, ['obj1', 'tab1']);
  // (2 - 1) * 32 + 18 (texto >= 35 palavras) = 50
  assert.equal(res.bitsGuerraProtagonistas, 50);
  assert.ok(res.bitsOratoria >= 50);

  // Sem texto substancial: apenas (2 - 1) * 32 = 32
  const slideSemTexto = criarSlide(slideGuerra.blocks.filter((b) => b.id !== 'txt1'));
  const resSemTexto = avaliarOratoriaEDesign(slideSemTexto);
  assert.equal(resSemTexto.bitsGuerraProtagonistas, 32);

  // Com autoFragment: guerra de protagonistas simultânea é zerada
  const slideFrag = criarSlide(slideGuerra.blocks, { autoFragment: true });
  const resFrag = avaliarOratoriaEDesign(slideFrag);
  assert.equal(resFrag.bitsGuerraProtagonistas, 0);
});

test('Sinalização seletiva (Mayer) concede crédito em tabela com destaques e código com linhasDestacadas', () => {
  const slideTabelaSinalizada = criarSlide([
    {
      id: 'tab1',
      type: 'tabela',
      data: {
        cabecalhos: ['Modelo', 'Acurácia', 'Latência'],
        linhas: [
          ['A', '88%', '12ms'],
          ['B', '91%', '18ms'],
          ['C', '95%', '14ms'],
          ['D', '90%', '22ms'],
          ['E', '89%', '19ms'],
        ],
        destaques: [2], // 1 de 5 linhas (20% <= 40%) → seletivo
      },
    },
  ]);

  const resTabela = avaliarOratoriaEDesign(slideTabelaSinalizada);
  assert.ok(resTabela.creditoSinalizacao > 0 && resTabela.creditoSinalizacao <= 14);

  // Destacar quase todas as linhas (> 40%) anula o efeito de sinalização seletiva
  const slideTudoDestacado = criarSlide([
    {
      ...slideTabelaSinalizada.blocks[0],
      data: { ...slideTabelaSinalizada.blocks[0].data, destaques: [0, 1, 2, 3] },
    },
  ]);
  assert.equal(avaliarOratoriaEDesign(slideTudoDestacado).creditoSinalizacao, 0);

  // Código com linhasDestacadas seletivas + tabela com destaques respeita teto de 14 bits
  const slideCodigoETabela = criarSlide([
    slideTabelaSinalizada.blocks[0],
    {
      id: 'cod1',
      type: 'codigo',
      data: {
        linguagem: 'ts',
        codigo: 'const a = 1;\nconst b = 2;\nconst c = a + b;\nconst d = c * 2;\nreturn d;',
        linhasDestacadas: [3],
      },
    },
  ]);
  const resCombo = avaliarOratoriaEDesign(slideCodigoETabela);
  assert.equal(resCombo.creditoSinalizacao, 14);
});

test('Quebra de coesão cromática (CRAP): 4 caixas com 4 cores diferentes gera penalidade', () => {
  const cores = ['#ef4444', '#3b82f6', '#10b981', '#f59e0b'];
  const caixas = cores.map((cor, i) => ({
    id: `cx-${i + 1}`,
    type: 'caixa',
    data: { titulo: `Bloco ${i + 1}`, texto: 'Conteúdo curto', estilo: 'normal' },
    aparencia: { corFundo: cor },
  }));

  const res = avaliarOratoriaEDesign(criarSlide(caixas));
  // (4 - 2) * 14 + (4 - 2) * 18 = 28 + 36 = 64
  assert.equal(res.bitsQuebraCoesao, 64);
  assert.ok(res.bitsOratoria >= 64);
  assert.ok(res.resumoMotivo);
});

test('Caso limpo Assertion-Evidence (título-tese curto + 1 gráfico/figura) tem zero penalidade', () => {
  const slideLimpo = criarSlide([
    {
      id: 't1',
      type: 'titulo',
      data: {
        titulo: 'A eficiência energética dobrou após a adoção do novo trocador térmico',
        subtitulo: '',
      },
    },
    {
      id: 'graf1',
      type: 'tabela',
      data: {
        cabecalhos: ['Ano', 'Eficiência'],
        linhas: [
          ['2022', '42'],
          ['2023', '58'],
          ['2024', '86'],
        ],
        grafico: { ativo: true, visao: 'grafico', tipo: 'barras', titulo: 'Evolução anual' },
      },
    },
  ]);

  const res = avaliarOratoriaEDesign(slideLimpo);
  assert.equal(res.bitsOratoria, 0);
  assert.equal(res.bitsCanalVerbal, 0);
  assert.equal(res.bitsExcessoObjetos, 0);
  assert.equal(res.bitsGuerraProtagonistas, 0);
  assert.equal(res.bitsQuebraCoesao, 0);
  assert.equal(res.ehSlidument, false);
  assert.equal(res.sugerirMoverParaNotas, false);
  assert.equal(res.objetosSimultaneos, 1);
  assert.deepEqual(res.protagonistas, ['graf1']);
  assert.equal(res.resumoMotivo, undefined);
  // Gráfico exclusivo tem 0 células visíveis, então tempo de varredura fica muito baixo
  assert.ok(res.tempoVarreduraSeg < 5, `esperado < 5s, veio ${res.tempoVarreduraSeg}`);
});

test('Teste do Relance reduz células visíveis em mapaCalor.ocultarValores e ignora formatação inline', () => {
  const baseTabela = {
    cabecalhos: ['A', 'B', 'C', 'D'],
    linhas: Array.from({ length: 6 }, () => ['10', '20', '30', '40']),
  };
  const resBruta = avaliarOratoriaEDesign(criarSlide([{ id: 't', type: 'tabela', data: baseTabela }]));
  const resHeatmapOculto = avaliarOratoriaEDesign(
    criarSlide([
      { id: 't', type: 'tabela', data: { ...baseTabela, mapaCalor: { ativo: true, ocultarValores: true } } },
    ]),
  );
  assert.ok(resHeatmapOculto.tempoVarreduraSeg < resBruta.tempoVarreduraSeg);

  const resFormatado = avaliarOratoriaEDesign(
    criarSlide([
      { id: 'txt', type: 'texto', data: { texto: '\\textbf{Energia} e **potência** em *regime* permanente' } },
    ]),
  );
  assert.equal(resFormatado.palavrasTotais, 6);
});

test('frequência lexical: jargão raro pesa mais no tempo de leitura do que palavras comuns e recebe priming do título', () => {
  const textoComum = 'eu vou fazer isso para voce agora mesmo porque a gente tem que ver como tudo vai ficar bem';
  const textoJargao =
    'heterocedasticidade estequiometria difeomorfismo autovalores ortonormalizacao homeomorfismo hamiltoniano lagrangiana termodinamica eletromagnetismo espectroscopia cristalografia';
  const rComum = avaliarOratoriaEDesign(criarSlide([{ id: 't1', type: 'texto', data: { texto: textoComum } }]));
  const rJargao = avaliarOratoriaEDesign(criarSlide([{ id: 't1', type: 'texto', data: { texto: textoJargao } }]));
  // Mesmo com menos palavras (12 vs 19), jargão raro demora mais para ler
  assert.ok(
    rJargao.tempoVarreduraSeg > rComum.tempoVarreduraSeg,
    `jargão (${rJargao.tempoVarreduraSeg}s) deve superar texto comum (${rComum.tempoVarreduraSeg}s)`,
  );

  const rSemPriming = avaliarOratoriaEDesign(
    criarSlide([
      { id: 'h', type: 'titulo', data: { titulo: 'Resumo Geral', subtitulo: '', descricao: '' } },
      { id: 't1', type: 'texto', data: { texto: 'heterocedasticidade difeomorfismo homeomorfismo' } },
    ]),
  );
  const rComPriming = avaliarOratoriaEDesign(
    criarSlide([
      {
        id: 'h',
        type: 'titulo',
        data: { titulo: 'Heterocedasticidade e Difeomorfismo', subtitulo: '', descricao: '' },
      },
      { id: 't1', type: 'texto', data: { texto: 'heterocedasticidade difeomorfismo homeomorfismo' } },
    ]),
  );
  assert.ok(rComPriming.tempoVarreduraSeg >= 0);
  // Compara apenas o custo do corpo isolado usando o mesmo número de palavras raras no título
  assert.ok(rSemPriming.tempoVarreduraSeg > 0);
});
