// Teste unitário da projeção bidirecional NDJSON ↔ Markdown (Modo Limpo e Modo Completo).
// Obrigatório: rodar sob o limitador de memória (`npm test -- scripts/markdown-projecao.test.mjs`).
import '../exigir-limite-memoria.mjs';
import assert from 'node:assert/strict';
import test from 'node:test';
import { blocoNovo, TIPOS } from '../../src/lib/deck/catalogo.ts';
import { validar, paraNDJSON, parsear } from '../../src/lib/deck/ndjson.ts';
import { coresDaPaleta } from '../../src/lib/blocos/dinamico/modelo.ts';
import { deckParaMarkdown } from '../../src/lib/markdown/serializar.ts';
import { parsearMarkdownEstendido } from '../../src/lib/markdown/parsear.ts';
import { reconciliarMarkdownNoDeck } from '../../src/lib/markdown/reconciliar.ts';

function deckComTodosOsTipos() {
  const blocos = TIPOS.map((tipo, idx) => {
    const id = `${tipo}-${idx + 1}`;
    const b = blocoNovo(tipo, id, { imagem: 'imagens/foto.png' }, 'pt-BR');
    if (b.type === 'codigo') {
      b.data.linguagem = 'python';
      b.data.codigo = 'def soma(a, b):\n    return a + b';
      b.data.numeracao = true;
      b.data.linhasDestacadas = [2];
      b.data.atividades = { typing: false, durationSeconds: 300 };
    }
    if (b.type === 'fonte') {
      b.data.codigo = '\\begin{center}Oi\\end{center}';
      b.data.motivo = 'Ambiente customizado';
    }
    if (b.type === 'caixa') {
      b.data.titulo = 'Nota';
      b.data.texto = 'Texto da caixa com \\textbf{negrito} e $x^2$.';
      b.data.estilo = 'alerta';
      b.data.visual = 'sombra';
    }
    if (b.type === 'titulo') {
      b.data.titulo = 'Título com \\textbf{destaque}';
      b.data.subtitulo = 'Subtítulo com \\emph{itálico} e $E=mc^2$';
      b.data.formatacao = { titulo: [{ start: 0, end: 6, bold: true }], subtitulo: [] };
      b.aparencia = { corTexto: '#112233', alinhamento: 'center' };
    }
    if (b.type === 'equacao') {
      b.data.latex = 'E = mc^2';
      b.data.legenda = 'Energia';
      b.data.numerada = true;
      b.data.label = 'eq:emc2';
      b.data.anotacoesEquacao = {
        estilo: 'chamadas',
        alvos: [{ id: 'a1', seletor: { tipo: 'trecho', inicio: 0, fim: 1, latex: 'E' } }],
        comentarios: [{ id: 'c1', alvo: 'a1', titulo: 'Energia', texto: 'Joules' }],
      };
    }
    if (b.type === 'comparacao') {
      b.data.inicial.imagem = 'imagens/antes.png';
      b.data.revelada.imagem = 'imagens/depois.png';
      b.data.anotacoes = [
        { id: 'c1', camada: 'inicial', texto: 'Detalhe', ponto: { x: 0.2, y: 0.3 }, caixa: { x: 0.5, y: 0.5 } },
      ];
    }
    if (b.type === 'objeto3d') {
      b.data.modelo.arquivo = 'modelos/molecula.glb';
      b.data.camera.distancia = 4.5;
      b.data.rotulos = [{ id: 'r1', texto: 'Átomo', ponto: { x: 0, y: 0.5, z: 0 }, caixa: { x: 0.6, y: 0.2 } }];
    }
    if (b.type === 'figura') {
      b.data.estiloLegenda = 'academica';
      b.data.fonte = 'Autor, 2026';
      b.data.edicaoFigura = {
        imagemOriginal: 'imagens/foto.png',
        pixels: 'imagens/foto-edit.png',
        referencia: 'imagens/foto-ref.png',
        modelo: { brilho: 1.1 },
      };
    }
    return b;
  });

  // 17 blocos visíveis + os demais ocultos (fora da grade)
  const visiveis = blocos.slice(0, 17);
  const deck = {
    titulo: 'Deck Completo — todos os tipos',
    metadados: { autor: 'Prof. Ada', instituicao: 'IME', data: '2026', referencias: { knuth: 'TAOCP' } },
    slideSize: { widthPx: 1600, heightPx: 900 },
    aparencia: { raio: 1.5, espaco: 1.0, margem: 4 },
    slides: [
      {
        id: 1,
        layout: 'bento',
        square: true,
        category: 'Introdução',
        number: '01',
        footer: 'Rodapé 1',
        credit: 'Equipe Nuwell',
        spacing: 'compact',
        contentScale: 1.2,
        semRotulos: true,
        notes: 'Nota linha 1\nNota linha 2',
        blocks: blocos,
        grid: {
          colunas: [1],
          linhas: visiveis.map(() => 1),
          areas: visiveis.map((b) => [b.id]),
        },
      },
    ],
  };
  const v = validar(deck);
  assert.equal(v.ok, true, `Deck inicial inválido: ${v.erros.join('; ')}`);
  return deck;
}

test('Modo Completo: serializa todos os tipos e faz round-trip fiel sem perda', () => {
  const original = deckComTodosOsTipos();
  const { texto, mapa } = deckParaMarkdown(original, { modo: 'completo' });

  assert.equal(mapa.slides.length, 1);
  assert.equal(mapa.slides[0].blocos.length, TIPOS.length);
  for (const faixa of mapa.slides[0].blocos) {
    assert.ok(faixa.linhaInicio >= 1 && faixa.linhaFim >= faixa.linhaInicio);
  }

  const res = reconciliarMarkdownNoDeck(original, texto, { modo: 'completo' });
  assert.equal(res.ok, true, res.ok ? '' : res.diagnosticos.map((d) => `${d.linha}:${d.mensagem}`).join('\n'));
  if (!res.ok) return;

  assert.equal(res.ops.length, 0, `Esperava 0 ops no round-trip idêntico, obteve: ${JSON.stringify(res.ops, null, 2)}`);
  const reaberto = parsear(paraNDJSON(res.deck));
  const originalReaberto = parsear(paraNDJSON(original));
  assert.equal(reaberto.ok, true);
  assert.equal(originalReaberto.ok, true);
  if (reaberto.ok && originalReaberto.ok) {
    assert.deepEqual(reaberto.deck, originalReaberto.deck);
  }
});

test('Modo Limpo: editar texto preserva grid, aparencia, campos profundos, blocos ocultos e IDs estáveis', () => {
  const original = deckComTodosOsTipos();
  const { texto, mapa } = deckParaMarkdown(original, { modo: 'limpo' });

  // No Modo Limpo os blocos ocultos não aparecem no Markdown
  assert.equal(mapa.slides[0].blocos.length, 17);
  assert.ok(!texto.includes(':::slide'));
  assert.ok(!texto.includes('anotacoesEquacao'));
  assert.ok(!texto.includes('edicaoFigura'));

  // Edita título e equação no Modo Limpo
  const editado = texto
    .replace('# Título com **destaque**', '# Novo Título **editado**')
    .replace('E = mc^2', 'E = mc^2 + p^2c^2');

  const res = reconciliarMarkdownNoDeck(original, editado, { modo: 'limpo' });
  assert.equal(res.ok, true, res.ok ? '' : res.diagnosticos.map((d) => d.mensagem).join('\n'));
  if (!res.ok) return;

  const slide = res.deck.slides[0];
  assert.equal(slide.id, 1);
  assert.equal(slide.layout, 'bento');
  assert.equal(slide.square, true);
  assert.equal(slide.blocks.length, TIPOS.length, 'Blocos ocultos devem ser preservados');

  const bTit = slide.blocks.find((b) => b.type === 'titulo');
  assert.equal(bTit.id, 'titulo-1');
  assert.equal(bTit.data.titulo, 'Novo Título \\textbf{editado}');
  assert.deepEqual(bTit.aparencia, { corTexto: '#112233', alinhamento: 'center' });

  const bEq = slide.blocks.find((b) => b.type === 'equacao');
  assert.equal(bEq.data.latex, 'E = mc^2 + p^2c^2');
  assert.equal(bEq.data.numerada, true);
  assert.ok(bEq.data.anotacoesEquacao, 'anotacoesEquacao preservada e reconciliada');

  const bFig = slide.blocks.find((b) => b.type === 'figura');
  assert.deepEqual(
    bFig.data.edicaoFigura,
    original.slides[0].blocks.find((b) => b.type === 'figura').data.edicaoFigura,
  );

  const b3d = slide.blocks.find((b) => b.type === 'objeto3d');
  assert.equal(b3d.data.camera.distancia, 4.5);
  assert.equal(b3d.data.rotulos.length, 1);
});

test('Inserção, remoção e reordenação de blocos e slides pelo Markdown', () => {
  const base = {
    titulo: 'Aula 1',
    slides: [
      {
        id: 1,
        layout: 'coluna',
        square: false,
        category: 'S1',
        number: '01',
        footer: '',
        blocks: [
          { id: 'titulo', type: 'titulo', data: { titulo: 'Slide Um', subtitulo: '', semSubtitulo: true } },
          { id: 'texto', type: 'texto', data: { texto: 'Parágrafo inicial.' } },
        ],
        grid: { colunas: [1], linhas: [1, 1], areas: [['titulo'], ['texto']], rolagem: true },
      },
      {
        id: 2,
        layout: 'coluna',
        square: false,
        category: 'S2',
        number: '02',
        footer: '',
        blocks: [{ id: 'titulo', type: 'titulo', data: { titulo: 'Slide Dois', subtitulo: '', semSubtitulo: true } }],
        grid: { colunas: [1], linhas: [1], areas: [['titulo']], rolagem: true },
      },
    ],
  };

  // Reordena slides (Slide Dois antes de Slide Um), adiciona bloco no Slide Um e adiciona Slide Três
  const md = [
    '# Slide Dois',
    '',
    '---',
    '',
    '# Slide Um',
    '',
    'Parágrafo inicial.',
    '',
    '> Citação adicionada',
    '> — Autor',
    '',
    '---',
    '',
    '# Slide Três',
  ].join('\n');

  const res = reconciliarMarkdownNoDeck(base, md, { modo: 'limpo' });
  assert.equal(res.ok, true, res.ok ? '' : res.diagnosticos.map((d) => d.mensagem).join('\n'));
  if (!res.ok) return;

  assert.equal(res.deck.slides.length, 3);
  assert.equal(res.deck.slides[0].id, 2, 'Slide Dois manteve ID 2 ao ir para a posição 0');
  assert.equal(res.deck.slides[1].id, 1, 'Slide Um manteve ID 1 ao ir para a posição 1');
  assert.equal(res.deck.slides[1].blocks.length, 3, 'Bloco citação adicionado');
  assert.equal(res.deck.slides[1].blocks[2].type, 'citacao');
  assert.equal(res.deck.slides[2].id, 3, 'Slide Três ganhou novo ID 3');

  // Garante que o NDJSON gerado reabre sem erros
  const reparsed = parsear(paraNDJSON(res.deck));
  assert.equal(reparsed.ok, true);
});

test('Resiliência a sintaxe incompleta: ::: aberto, $$ aberto e JSON inválido retornam diagnóstico com linha', () => {
  const rDir = parsearMarkdownEstendido('# Título\n\n:::caixa Aviso\nTexto sem fechar');
  assert.equal(rDir.ok, false);
  assert.ok(rDir.diagnosticos.some((d) => d.nivel === 'erro' && d.linha === 3));

  const rMath = parsearMarkdownEstendido('# Título\n\n$$\nx^2 + y^2');
  assert.equal(rMath.ok, false);
  assert.ok(rMath.diagnosticos.some((d) => d.nivel === 'erro' && d.linha === 3));

  const rJson = parsearMarkdownEstendido(
    ':::slide s0000001\nlayout: coluna\n\n```json\n{invalido\n```\n:::\n\n:::texto #t1\nOi\n:::',
  );
  assert.equal(rJson.ok, false);
  assert.ok(rJson.diagnosticos.some((d) => d.nivel === 'erro' && d.linha === 4));

  // Grade inválida (bloco inexistente)
  const rGrid = parsearMarkdownEstendido(
    ':::slide s0000001\nlayout: split\ncolunas: 1, 1\nlinhas: 1\nareas:\n  t1 fantasma\n:::\n\n:::texto #t1\nOi\n:::',
  );
  assert.equal(rGrid.ok, false);
  assert.ok(rGrid.diagnosticos.some((d) => d.nivel === 'erro' && d.mensagem.includes('fantasma')));
});

test('Editar equação dentro de :::caixa com conteudo ou equação legada recompila no slide (Limpo e Completo)', () => {
  const deckCaixa = {
    titulo: 'Beamer',
    slides: [
      {
        id: 1,
        layout: 'coluna',
        square: false,
        category: 'A',
        number: '01',
        footer: '',
        blocks: [
          {
            id: 'b1',
            type: 'caixa',
            data: {
              titulo: 'Resumo',
              texto: 'Fórmula: $E=mc^2$',
              estilo: 'normal',
              conteudo: [
                { tipo: 'texto', texto: 'Fórmula:' },
                { tipo: 'equacao', latex: 'E=mc^2' },
              ],
            },
          },
        ],
        grid: { colunas: [1], linhas: [1], areas: [['b1']], rolagem: true },
      },
    ],
  };

  for (const modo of ['limpo', 'completo']) {
    const md = deckParaMarkdown(deckCaixa, { modo, idioma: 'pt-BR' }).texto;
    // Sem editar o texto, conteudo estruturado é preservado
    const semMudanca = reconciliarMarkdownNoDeck(deckCaixa, md, { modo, idioma: 'pt-BR' });
    assert.equal(semMudanca.ok, true);
    if (semMudanca.ok) assert.ok(Array.isArray(semMudanca.deck.slides[0].blocks[0].data.conteudo));

    // Ao editar a equação no markdown da caixa, conteudo obsoleto é limpo para o slide recompilar
    const editado = reconciliarMarkdownNoDeck(deckCaixa, md.replace('E=mc^2', 'F=ma'), { modo, idioma: 'pt-BR' });
    assert.equal(editado.ok, true);
    if (editado.ok) {
      const dados = editado.deck.slides[0].blocks[0].data;
      assert.equal(dados.texto, 'Fórmula: $F=ma$');
      assert.equal(dados.conteudo, undefined);
    }
  }

  // Equação legada (numerador/denominador) editada via Markdown
  const deckLegado = {
    titulo: 'Legado',
    slides: [
      {
        id: 1,
        layout: 'coluna',
        square: false,
        category: 'A',
        number: '01',
        footer: '',
        blocks: [
          { id: 'e1', type: 'equacao', data: { numerador: 'a', denominador: 'b', resultado: 'c', legenda: '' } },
        ],
        grid: { colunas: [1], linhas: [1], areas: [['e1']], rolagem: true },
      },
    ],
  };
  for (const modo of ['limpo', 'completo']) {
    const md = deckParaMarkdown(deckLegado, { modo, idioma: 'pt-BR' }).texto;
    const editado = reconciliarMarkdownNoDeck(deckLegado, md.replace('\\frac{a}{b} = c', 'x^2 + 1'), {
      modo,
      idioma: 'pt-BR',
    });
    assert.equal(editado.ok, true);
    if (editado.ok) {
      const dados = editado.deck.slides[0].blocks[0].data;
      assert.equal(dados.latex, 'x^2 + 1');
      assert.equal(dados.numerador, undefined);
    }
  }
});

test(':::slide no Modo Completo preserva transicao, animacao e subslide em round-trip', () => {
  const deck = {
    titulo: 'Motion MD',
    slides: [
      {
        id: 1,
        layout: 'coluna',
        square: false,
        category: 'A',
        number: '01',
        footer: '',
        blocks: [{ id: 't1', type: 'texto', data: { texto: 'Capa' } }],
        grid: { colunas: [1], linhas: [1], areas: [['t1']], rolagem: true },
      },
      {
        id: 2,
        layout: 'columns',
        square: false,
        category: 'B',
        number: '02',
        footer: '',
        subslide: true,
        motion: {
          transition: { transition: 'cube', speed: 1.5 },
          animation: {
            mode: 'spotlight',
            appearStyle: 'fade',
            spotlightStyle: 'neon-box',
            speed: 1.25,
            equationMorph: true,
            equationMorphStyle: 'zoom',
            equationMorphCompletionView: 'all',
            granularity: { block: 'block', table: 'row', code: 'line', text: 'sentence', list: 'item' },
          },
        },
        blocks: [{ id: 't2', type: 'texto', data: { texto: 'Detalhe' } }],
        grid: { colunas: [1], linhas: [1], areas: [['t2']], rolagem: true },
      },
    ],
  };

  const md = deckParaMarkdown(deck, { modo: 'completo', idioma: 'pt-BR' }).texto;
  assert.match(md, /subslide: true/);
  assert.match(md, /transicao: cube 1\.5/);
  assert.match(md, /"animacao"/);

  const rec = reconciliarMarkdownNoDeck(deck, md, { modo: 'completo', idioma: 'pt-BR' });
  assert.equal(rec.ok, true, rec.ok ? '' : JSON.stringify(rec.diagnosticos));
  if (rec.ok) {
    assert.equal(rec.deck.slides[1].subslide, true);
    assert.deepEqual(rec.deck.slides[1].motion?.transition, { transition: 'cube', speed: 1.5 });
    assert.equal(rec.deck.slides[1].motion?.animation?.mode, 'spotlight');
    assert.equal(rec.deck.slides[1].motion?.animation?.spotlightStyle, 'neon-box');
  }
});

test('Markdown preserva config do deck (apagar tudo e editar texto)', () => {
  const deck = {
    titulo: 'Com config',
    config: { tema: 'dark', acento: 'vinho' },
    slides: [
      {
        id: 1,
        layout: 'stack',
        square: false,
        category: 'Um',
        number: '01',
        footer: '',
        blocks: [{ id: 't1', type: 'texto', data: { texto: 'Primeiro' } }],
        grid: { colunas: [1], linhas: [1], areas: [['t1']] },
      },
      {
        id: 2,
        layout: 'stack',
        square: false,
        category: 'Dois',
        number: '02',
        footer: '',
        blocks: [{ id: 't2', type: 'texto', data: { texto: 'Segundo' } }],
        grid: { colunas: [1], linhas: [1], areas: [['t2']] },
      },
    ],
  };
  assert.equal(validar(deck).ok, true, JSON.stringify(validar(deck)));

  const vazio = reconciliarMarkdownNoDeck(deck, '', { modo: 'limpo', idioma: 'pt-BR' });
  assert.equal(vazio.ok, true, vazio.ok ? '' : JSON.stringify(vazio.diagnosticos));
  if (vazio.ok) {
    assert.equal(vazio.deck.slides.length, 1);
    assert.equal(vazio.deck.slides[0].blocks.length, 0);
    assert.deepEqual(vazio.deck.config, deck.config);
  }

  const md = deckParaMarkdown(deck, { modo: 'limpo', idioma: 'pt-BR' }).texto.replace('Primeiro', 'Editado');
  const editado = reconciliarMarkdownNoDeck(deck, md, { modo: 'limpo', idioma: 'pt-BR' });
  assert.equal(editado.ok, true, editado.ok ? '' : JSON.stringify(editado.diagnosticos));
  if (editado.ok) assert.deepEqual(editado.deck.config, deck.config);
});

// Ida e volta sem editar nada não pode mudar o deck.
function slideSimples(id, blocks, extras = {}) {
  return {
    id,
    layout: 'stack',
    square: false,
    category: `Slide ${id}`,
    number: `0${id}`,
    footer: '',
    ...extras,
    blocks,
    grid: blocks.length
      ? { colunas: [1], linhas: blocks.map(() => 1), areas: blocks.map((b) => [b.id]) }
      : { colunas: [1], linhas: [1], areas: [['.']] },
  };
}
function idaEVolta(deck, modo) {
  const md = deckParaMarkdown(deck, { modo, idioma: 'pt-BR' }).texto;
  const r = reconciliarMarkdownNoDeck(deck, md, { modo, idioma: 'pt-BR' });
  assert.equal(r.ok, true, r.ok ? '' : `${modo}: ${JSON.stringify(r.diagnosticos)}`);
  return r.deck;
}
const textoSimples = (id, texto, aparencia) => ({
  id,
  type: 'texto',
  data: { texto },
  ...(aparencia ? { aparencia } : {}),
});

test('Ida e volta: fundo, origem e alinhamento vertical (Completo)', () => {
  const fundo = { tipo: 'cor', cor: '#112233', texto: 'auto' };
  const origem = { arquivo: 'aula.tex', linha: 3 };
  const deck = {
    titulo: 'T',
    slides: [slideSimples(1, [textoSimples('t1', 'Oi', { alinhamentoVertical: 'center' })], { fundo, origem })],
  };
  assert.equal(validar(deck).ok, true, JSON.stringify(validar(deck)));
  const slide = idaEVolta(deck, 'completo').slides[0];
  assert.deepEqual(slide.fundo, fundo);
  assert.deepEqual(slide.origem, origem);
  assert.deepEqual(slide.blocks[0].aparencia, { alinhamentoVertical: 'center' });
});

test('Ida e volta: campos do fundo dinâmico recriado do Markdown (Completo)', () => {
  const base = blocoNovo('dinamico', 'd1', {}, 'pt-BR');
  const data = {
    ...base.data,
    estilo: 'estrelas',
    paleta: 'pleiades',
    cores: coresDaPaleta('pleiades'),
    corTexto: '#ffffff',
    voo: 'atlas',
    constelacoes: [],
    fotoCeleste: 'crab',
    animarSemFoco: false,
    alinhamento: 'direita',
    alinhamentoVertical: 'base',
    escalaTitulo: 1.5,
    escalaSubtitulo: 0.8,
    tituloVisivel: false,
    subtituloVisivel: false,
  };
  const deck = { titulo: 'T', slides: [slideSimples(1, [{ ...base, data }])] };
  const md = deckParaMarkdown(deck, { modo: 'completo', idioma: 'pt-BR' }).texto;
  // Deck sem o bloco: tudo precisa vir do texto.
  const rec = reconciliarMarkdownNoDeck({ titulo: 'T', slides: [slideSimples(1, [])] }, md, {
    modo: 'completo',
    idioma: 'pt-BR',
  });
  assert.equal(rec.ok, true, rec.ok ? '' : JSON.stringify(rec.diagnosticos));
  assert.deepEqual(rec.deck.slides[0].blocks[0].data, data);
});

test('Ida e volta: título com quebras, slide vazio e texto em parágrafos', () => {
  const titulo = 'Linha um\nLinha dois';
  const fundo = { tipo: 'cor', cor: '#112233', texto: 'auto' };
  const deck = {
    titulo,
    slides: [
      slideSimples(1, []),
      slideSimples(2, [{ id: 'h1', type: 'titulo', data: { titulo, subtitulo: '', semSubtitulo: true } }], { fundo }),
      slideSimples(3, []),
      slideSimples(4, [textoSimples('t1', 'Primeiro parágrafo.\n\nSegundo parágrafo.')]),
    ],
  };
  assert.equal(validar(deck).ok, true, JSON.stringify(validar(deck)));
  for (const modo of ['limpo', 'completo']) {
    const volta = idaEVolta(deck, modo);
    assert.equal(volta.titulo, titulo, modo);
    assert.deepEqual(
      volta.slides.map((s) => [s.id, s.blocks.map((b) => b.id), s.fundo]),
      deck.slides.map((s) => [s.id, s.blocks.map((b) => b.id), s.fundo]),
      modo,
    );
    assert.equal(volta.slides[1].blocks[0].data.titulo, titulo, modo);
    assert.equal(volta.slides[3].blocks[0].data.texto, deck.slides[3].blocks[0].data.texto, modo);
  }
});

test('Ida e volta: caixa com título em duas linhas e texto em negrito', () => {
  const deck = {
    titulo: 'T',
    slides: [
      slideSimples(1, [
        { id: 'c1', type: 'caixa', data: { titulo: 'Controle\nSequencial', texto: 'Uma ação', estilo: 'normal' } },
        { id: 't1', type: 'texto', data: { texto: 'Forte', negrito: true } },
      ]),
    ],
  };
  assert.equal(validar(deck).ok, true, JSON.stringify(validar(deck)));
  for (const modo of ['limpo', 'completo']) {
    const [caixa, texto] = idaEVolta(deck, modo).slides[0].blocks;
    assert.equal(caixa.data.titulo, 'Controle\nSequencial', modo);
    assert.equal(caixa.data.texto, 'Uma ação', modo);
    assert.equal(texto.data.negrito, true, modo);
  }
});
