// MEMÓRIA: não remover este import. Execute via npm test -- scripts/unificar-blocos.test.mjs.
// systemd-run limita Node; veja docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { podeUnificarBlocos, unificarBlocos } from '../../src/lib/deck/unificarBlocos.ts';

const titulo = (id, data = {}) => ({
  id,
  type: 'titulo',
  data: { titulo: 'Título principal', subtitulo: '', ...data },
});

const texto = (id, conteudo, extra = {}) => ({
  id,
  type: 'texto',
  data: { texto: conteudo, ...extra },
});

const equacao = (id, latex, extra = {}) => ({
  id,
  type: 'equacao',
  data: { latex, legenda: '', ...extra },
});

const figura = (id, extra = {}) => ({
  id,
  type: 'figura',
  data: { tipo: 'imagem', imagem: 'assets/grafico.png', alt: 'Gráfico', legenda: '', ...extra },
});

const lista = (id, itens, extra = {}) => ({
  id,
  type: 'lista',
  data: { titulo: '', itens, ...extra },
});

const caixa = (id, extra = {}) => ({
  id,
  type: 'caixa',
  data: { titulo: '', texto: '', estilo: 'normal', ...extra },
});

const codigo = (id, linguagem, fonte, extra = {}) => ({
  id,
  type: 'codigo',
  data: { linguagem, codigo: fonte, ...extra },
});

const citacao = (id, corpo, fonte = '') => ({
  id,
  type: 'citacao',
  data: { texto: corpo, fonte },
});

const indicador = (id, valor, unidade = '', legenda = '') => ({
  id,
  type: 'indicador',
  data: { valor, unidade, legenda },
});

test('rejeita seleções com menos de dois blocos', () => {
  assert.equal(podeUnificarBlocos([]).ok, false);
  assert.equal(podeUnificarBlocos([texto('t1', 'Só um')]).ok, false);
  assert.equal(unificarBlocos([texto('t1', 'Só um')]), null);
});

test('equacao + equacao delega a unirEquacoes e rejeita grafico, heatmap ou label', () => {
  const eq1 = equacao('e1', 'x = 1', { legenda: 'Primeira' });
  const eq2 = equacao('e2', 'y = x + 2', { legenda: 'Segunda' });
  const eq3 = equacao('e3', 'z = 3');

  const check = podeUnificarBlocos([eq1, eq2, eq3]);
  assert.equal(check.ok, true);
  assert.equal(check.modo, 'alinhar-equacoes');
  assert.equal(check.tipoDestino, 'equacao');

  const unido = unificarBlocos([eq1, eq2, eq3]);
  assert.ok(unido && unido.type === 'equacao');
  assert.equal(unido.id, 'e1');
  assert.match(unido.data.latex ?? '', /\\begin\{aligned\}/);
  assert.match(unido.data.latex ?? '', /x &= 1/);
  assert.match(unido.data.latex ?? '', /y &= x \+ 2/);
  assert.match(unido.data.latex ?? '', /z &= 3/);
  assert.equal(unido.data.legenda, 'Primeira\nSegunda');

  const comGrafico = equacao('eg', 'f(x)=x^2', { grafico: { ativo: true } });
  const comHeatmap = equacao('eh', 'f(x,y)=xy', { heatmap: { ativo: true } });
  const comLabel = equacao('el', 'E=mc^2', { label: 'eq:einstein' });
  assert.equal(podeUnificarBlocos([eq1, comGrafico]).ok, false);
  assert.equal(podeUnificarBlocos([eq1, comHeatmap]).ok, false);
  assert.equal(podeUnificarBlocos([eq1, comLabel]).ok, false);
  assert.equal(unificarBlocos([eq1, comLabel]), null);
});

test('equacao + titulo/texto preenche legenda e depois anotacoes', () => {
  const eq = equacao('e1', 'a^2 + b^2 = c^2');
  const tit = titulo('t1', { titulo: 'Teorema de Pitágoras' });
  const txt = texto('p1', 'Válido para triângulos retângulos.');

  const check = podeUnificarBlocos([tit, eq, txt]);
  assert.equal(check.ok, true);
  assert.equal(check.modo, 'legendar-equacao');

  const unido = unificarBlocos([tit, eq, txt]);
  assert.ok(unido && unido.type === 'equacao');
  assert.equal(unido.id, 'e1');
  assert.equal(unido.data.legenda, 'Teorema de Pitágoras');
  assert.equal(unido.data.anotacoes, 'Válido para triângulos retângulos.');
});

test('figura + titulo incorpora em legenda e promove estiloLegenda ausente ou nenhuma para simples', () => {
  const fig = figura('f1', { estiloLegenda: 'nenhuma' });
  const tit = titulo('t1', { titulo: 'Distribuição térmica', subtitulo: 'Amostra A' });

  const check = podeUnificarBlocos([fig, tit]);
  assert.equal(check.ok, true);
  assert.equal(check.modo, 'legendar-figura');

  const unido = unificarBlocos([fig, tit]);
  assert.ok(unido && unido.type === 'figura');
  assert.equal(unido.data.legenda, 'Distribuição térmica\nAmostra A');
  assert.equal(unido.data.estiloLegenda, 'simples');

  const figSobreposta = figura('f2', { legenda: 'Original', estiloLegenda: 'sobreposta' });
  const unidoSobreposta = unificarBlocos([figSobreposta, texto('p1', 'Detalhe adicional')]);
  assert.ok(unidoSobreposta && unidoSobreposta.type === 'figura');
  assert.equal(unidoSobreposta.data.legenda, 'Original\nDetalhe adicional');
  assert.equal(unidoSobreposta.data.estiloLegenda, 'sobreposta');
});

test('figura + citacao incorpora legenda, fonte e promove estiloLegenda para academica', () => {
  const fig = figura('f1');
  const cit = citacao('c1', 'Medições em laboratório de óptica.', 'Silva et al., 2025');

  const unido = unificarBlocos([fig, cit]);
  assert.ok(unido && unido.type === 'figura');
  assert.equal(unido.data.legenda, 'Medições em laboratório de óptica.');
  assert.equal(unido.data.fonte, 'Silva et al., 2025');
  assert.equal(unido.data.estiloLegenda, 'academica');
});

test('titulo + titulo e titulo + texto absorvem em subtitulo ou descricao', () => {
  const t1 = titulo('t1', { titulo: 'Introdução', semSubtitulo: true });
  const p1 = texto('p1', 'Contexto histórico');
  const t2 = titulo('t2', { titulo: 'Detalhes complementares' });

  const unido = unificarBlocos([p1, t1, t2]);
  assert.ok(unido && unido.type === 'titulo');
  assert.equal(unido.id, 't1');
  assert.equal(unido.data.subtitulo, 'Contexto histórico');
  assert.equal(unido.data.semSubtitulo, undefined);
  assert.equal(unido.data.descricao, 'Detalhes complementares');
});

test('texto + texto concatena com dupla quebra de linha', () => {
  const p1 = texto('p1', 'Primeiro parágrafo.');
  const p2 = texto('p2', 'Segundo parágrafo.');
  const p3 = texto('p3', 'Terceiro parágrafo.');

  const check = podeUnificarBlocos([p1, p2, p3]);
  assert.equal(check.ok, true);
  assert.equal(check.modo, 'concatenar-texto');

  const unido = unificarBlocos([p1, p2, p3]);
  assert.ok(unido && unido.type === 'texto');
  assert.equal(unido.id, 'p1');
  assert.equal(unido.data.texto, 'Primeiro parágrafo.\n\nSegundo parágrafo.\n\nTerceiro parágrafo.');
});

test('lista + lista mescla itens e preserva estrutura quando presente', () => {
  const l1 = lista('l1', ['Item A'], { estrutura: [{ texto: 'Item A', rotulo: 'A' }] });
  const l2 = lista('l2', ['Item B', 'Item C'], { titulo: 'Tópicos' });

  const unido = unificarBlocos([l1, l2]);
  assert.ok(unido && unido.type === 'lista');
  assert.equal(unido.data.titulo, 'Tópicos');
  assert.deepEqual(unido.data.itens, ['Item A', 'Item B', 'Item C']);
  assert.deepEqual(unido.data.estrutura, [{ texto: 'Item A', rotulo: 'A' }, { texto: 'Item B' }, { texto: 'Item C' }]);
});

test('texto + lista e lista + titulo enriquecem a lista corretamente', () => {
  const p1 = texto('p1', 'Primeiro passo\nSegundo passo\n\nTerceiro passo');
  const tit = titulo('t1', { titulo: 'Roteiro' });
  const l1 = lista('l1', ['Passo inicial'], { estrutura: [{ texto: 'Passo inicial' }] });

  const check = podeUnificarBlocos([p1, l1, tit]);
  assert.equal(check.ok, true);
  assert.equal(check.modo, 'enriquecer-lista');

  const unido = unificarBlocos([p1, l1, tit]);
  assert.ok(unido && unido.type === 'lista');
  assert.equal(unido.id, 'l1');
  assert.equal(unido.data.titulo, 'Roteiro');
  assert.deepEqual(unido.data.itens, ['Passo inicial', 'Primeiro passo', 'Segundo passo', 'Terceiro passo']);
  assert.equal(unido.data.estrutura?.length, 4);
});

test('caixa + texto migra texto existente para conteudo e caixa aceita titulo, lista e equacao', () => {
  const cx = caixa('c1', { texto: 'Resumo prévio' });
  const p1 = texto('p1', 'Explicação complementar');

  const unidoTexto = unificarBlocos([cx, p1]);
  assert.ok(unidoTexto && unidoTexto.type === 'caixa');
  assert.deepEqual(unidoTexto.data.conteudo, [
    { tipo: 'texto', texto: 'Resumo prévio' },
    { tipo: 'texto', texto: 'Explicação complementar' },
  ]);
  assert.equal(unidoTexto.data.texto, 'Resumo prévio\nExplicação complementar');

  const tit = titulo('t1', { titulo: 'Definição' });
  const l1 = lista('l1', ['Ponto 1', 'Ponto 2'], { ordenada: true });
  const eq1 = equacao('e1', 'F = m a');
  const unidoRico = unificarBlocos([tit, cx, l1, eq1]);
  assert.ok(unidoRico && unidoRico.type === 'caixa');
  assert.equal(unidoRico.data.titulo, 'Definição');
  assert.deepEqual(unidoRico.data.conteudo, [
    { tipo: 'texto', texto: 'Resumo prévio' },
    { tipo: 'lista', estrutura: [{ texto: 'Ponto 1' }, { texto: 'Ponto 2' }], ordenada: true },
    { tipo: 'equacao', latex: 'F = m a' },
  ]);
});

test('codigo + codigo concatena apenas mesma linguagem (case-insensitive) e codigo + titulo preenche titulo', () => {
  const py1 = codigo('c1', 'Python', 'def f(x):\n    return x + 1', { linhasDestacadas: [2] });
  const py2 = codigo('c2', 'python', 'print(f(2))', { linhasDestacadas: [1] });
  const js = codigo('c3', 'javascript', 'console.log(3);');

  const okMesma = podeUnificarBlocos([py1, py2]);
  assert.equal(okMesma.ok, true);
  assert.equal(okMesma.modo, 'concatenar-codigo');

  const unido = unificarBlocos([py1, py2]);
  assert.ok(unido && unido.type === 'codigo');
  assert.equal(unido.data.codigo, 'def f(x):\n    return x + 1\n\nprint(f(2))');
  assert.deepEqual(unido.data.linhasDestacadas, [2, 4]);

  const dif = podeUnificarBlocos([py1, js]);
  assert.equal(dif.ok, false);
  assert.equal(unificarBlocos([py1, js]), null);

  const rotulado = unificarBlocos([titulo('t1', { titulo: 'Exemplo em Python' }), py1]);
  assert.ok(rotulado && rotulado.type === 'codigo');
  assert.equal(rotulado.data.titulo, 'Exemplo em Python');

  assert.equal(podeUnificarBlocos([py1, texto('p1', 'Comentário solto')]).ok, false);
});

test('citacao + titulo/texto preenche fonte se vazia ou concatena em texto', () => {
  const c1 = citacao('q1', 'Penso, logo existo.');
  const u1 = unificarBlocos([c1, titulo('t1', { titulo: 'Descartes' })]);
  assert.ok(u1 && u1.type === 'citacao');
  assert.equal(u1.data.fonte, 'Descartes');
  assert.equal(u1.data.texto, 'Penso, logo existo.');

  const c2 = citacao('q2', 'Primeira frase.', 'Autora');
  const u2 = unificarBlocos([c2, texto('p1', 'Segunda frase.')]);
  assert.ok(u2 && u2.type === 'citacao');
  assert.equal(u2.data.fonte, 'Autora');
  assert.equal(u2.data.texto, 'Primeira frase.\n\nSegunda frase.');
});

test('indicador + titulo/texto preenche legenda', () => {
  const ind = indicador('i1', '98', '%', '');
  const u = unificarBlocos([ind, texto('p1', 'Taxa de aprovação')]);
  assert.ok(u && u.type === 'indicador');
  assert.equal(u.data.legenda, 'Taxa de aprovação');
});

test('autocontidos aceitam apenas titulo/texto quando possuem campo compativel e rejeitam pares', () => {
  const vid = { id: 'v1', type: 'video', data: { url: 'https://youtu.be/abc' } };
  const rel = { id: 'r1', type: 'relogio', data: { modo: 'cronometro', duracaoSegundos: 300 } };
  const grf = {
    id: 'g1',
    type: 'grafos',
    data: { titulo: '', vertices: [], arestas: [], origem: '', destino: '' },
  };
  const c3d = {
    id: 's1',
    type: 'cena3d',
    data: { cena: 'opt-cena-mach-zehnder', titulo: '', etapa: 0, porEtapas: true, notas: true, girar: true, transicao: 1000 },
  };
  const din = {
    id: 'd1',
    type: 'dinamico',
    data: {
      estilo: 'malha',
      paleta: 'aurora',
      cores: { fundo: '#0b1020', manchas: ['#22d3ee', '#8b5cf6', '#34d399', '#f472b6'] },
      velocidade: 1,
      suavidade: 9,
      grao: 0.12,
      titulo: '',
      subtitulo: '',
      alinhamento: 'esquerda',
    },
  };
  const atv = { id: 'a1', type: 'atividade', data: { modalidade: 'quiz', pergunta: 'Qual é?', opcoes: ['A', 'B'] } };
  const tab = { id: 'tb1', type: 'tabela', data: { cabecalhos: ['A'], linhas: [['1']] } };

  const uVid = unificarBlocos([vid, texto('p1', 'Demonstração do experimento')]);
  assert.ok(uVid && uVid.type === 'video');
  assert.equal(uVid.data.legenda, 'Demonstração do experimento');

  const uRel = unificarBlocos([rel, titulo('t1', { titulo: 'Tempo de debate' })]);
  assert.ok(uRel && uRel.type === 'relogio');
  assert.equal(uRel.data.titulo, 'Tempo de debate');

  const uGrf = unificarBlocos([grf, titulo('t1', { titulo: 'Grafo de rotas' })]);
  assert.ok(uGrf && uGrf.type === 'grafos');
  assert.equal(uGrf.data.titulo, 'Grafo de rotas');

  const uC3d = unificarBlocos([c3d, titulo('t1', { titulo: 'Interferômetro' })]);
  assert.ok(uC3d && uC3d.type === 'cena3d');
  assert.equal(uC3d.data.titulo, 'Interferômetro');

  const uDin = unificarBlocos([din, titulo('t1', { titulo: 'Capa' }), texto('p1', 'Subtítulo da aula')]);
  assert.ok(uDin && uDin.type === 'dinamico');
  assert.equal(uDin.data.titulo, 'Capa');
  assert.equal(uDin.data.subtitulo, 'Subtítulo da aula');

  const uAtv = unificarBlocos([atv, titulo('t1', { titulo: 'Quiz 1' }), texto('p1', 'Considere g = 10 m/s².')]);
  assert.ok(uAtv && uAtv.type === 'atividade');
  assert.equal(uAtv.data.titulo, 'Quiz 1');
  assert.equal(uAtv.data.pergunta, 'Qual é?\n\nConsidere g = 10 m/s².');

  // Tabela não possui campo de título/legenda de bloco
  assert.equal(podeUnificarBlocos([tab, titulo('t1', { titulo: 'Dados' })]).ok, false);
  assert.equal(podeUnificarBlocos([tab, texto('p1', 'Nota')]).ok, false);

  // Autocontidos não unificam entre si nem com blocos ricos
  assert.equal(podeUnificarBlocos([vid, { ...vid, id: 'v2' }]).ok, false);
  assert.equal(podeUnificarBlocos([grf, c3d]).ok, false);
  assert.equal(podeUnificarBlocos([vid, equacao('e1', 'x=1')]).ok, false);
});

test('tipos estritamente proibidos e combinacoes incompativeis sempre retornam ok: false', () => {
  const proibidos = [
    { id: 'o1', type: 'objeto3d', data: {} },
    { id: 'dv1', type: 'dispositivo', data: {} },
    { id: 'tl1', type: 'timeline', data: {} },
    { id: 'fm1', type: 'formas', data: {} },
    { id: 'cp1', type: 'comparacao', data: {} },
    { id: 'vz1', type: 'vazado', data: {} },
    { id: 'fn1', type: 'fonte', data: { formato: 'latex', codigo: '\\LaTeX', motivo: 'raw' } },
  ];

  const eq = equacao('e1', 'x = 1');
  const tit = titulo('t1', { titulo: 'Rótulo' });

  for (const bloco of proibidos) {
    const rEq = podeUnificarBlocos([bloco, eq]);
    assert.equal(rEq.ok, false, `${bloco.type} + equacao deve falhar`);
    assert.ok(rEq.motivo.length > 0);
    assert.equal(unificarBlocos([bloco, eq]), null);

    const rTit = podeUnificarBlocos([bloco, tit]);
    assert.equal(rTit.ok, false, `${bloco.type} + titulo deve falhar`);
  }

  // Combinações incompatíveis entre tipos não-proibidos
  assert.equal(podeUnificarBlocos([figura('f1'), eq]).ok, false);
  assert.equal(podeUnificarBlocos([figura('f1'), lista('l1', ['a'])]).ok, false);
  assert.equal(podeUnificarBlocos([eq, lista('l1', ['a'])]).ok, false);
  assert.equal(podeUnificarBlocos([caixa('c1'), caixa('c2')]).ok, false);
  assert.equal(podeUnificarBlocos([figura('f1'), figura('f2')]).ok, false);
});

test('unificarBlocos não muta os blocos originais', () => {
  const l1 = lista('l1', ['A'], { estrutura: [{ texto: 'A' }] });
  const p1 = texto('p1', 'B\nC');
  const snapshot = JSON.stringify([l1, p1]);

  const unido = unificarBlocos([l1, p1]);
  assert.ok(unido && unido.type === 'lista');
  assert.equal(unido.data.itens.length, 3);
  assert.equal(JSON.stringify([l1, p1]), snapshot);
});
