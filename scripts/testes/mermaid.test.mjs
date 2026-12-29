// MEMÓRIA: não remover este import. Use npm test -- scripts/mermaid.test.mjs;
// systemd-run limita toda a árvore a 4 GiB, sem swap. Ver docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { CacheMermaid } from '../../src/lib/mermaid/cache.ts';
import { chaveCacheMermaid, hashFonte } from '../../src/lib/mermaid/hash.ts';
import { ErroMermaid, detalheDoErro, erroDeRenderizacao } from '../../src/lib/mermaid/erro.ts';
import { sanitizarSvg } from '../../src/lib/mermaid/sanitizar.ts';
import { comTempoLimite, criarRenderizadorMermaid } from '../../src/lib/mermaid/renderizador.ts';
import { prepararMermaidColado } from '../../src/lib/deck/catalogo.ts';
import { converterMarkdown } from '../../src/lib/importacao/markdown.ts';
import { converterJupyter } from '../../src/lib/importacao/jupyter.ts';
import { converterRevealHtml } from '../../src/lib/importacao/revealHtml.ts';
import { converterBeamer } from '../../src/lib/importacao/beamer.ts';
import { deckParaMarkdown } from '../../src/lib/markdown/serializar.ts';
import { parsearMarkdownEstendido } from '../../src/lib/markdown/parsear.ts';

const SVG_NORMAL =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 40"><g class="node default"><rect x="1" y="2" width="30" height="20" fill="#ffffff" stroke="#333333"/><text x="5" y="16" font-family="Arial" text-anchor="middle">A &amp; B</text></g></svg>';

const SVG_HOSTIL = [
  '<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)">',
  '<script>alert(2)</script>',
  '<foreignObject><div xmlns="http://www.w3.org/1999/xhtml"><img src="x" onerror="alert(3)"></div></foreignObject>',
  '<a href="javascript:alert(4)"><text>texto seguro</text></a>',
  '<rect onclick="alert(5)" width="10" height="10"/>',
  '<use xlink:href="https://evil.example/icone.svg"/>',
  '<rect href="&#106;avascript:alert(6)" width="1" height="1"/>',
  '<style>@import url(https://evil.example/x.css); .x{fill:url(javascript:alert(7));behavior:url(#default#time2)}</style>',
  '</svg>',
].join('');

test('hash da fonte é determinístico e a chave separa tema e versão', () => {
  assert.equal(hashFonte('graph TD; A-->B'), hashFonte('graph TD; A-->B'));
  assert.notEqual(hashFonte('graph TD; A-->B'), hashFonte('graph TD; A-->C'));
  assert.match(hashFonte('x'), /^[0-9a-f]{16}$/);
  const claro = chaveCacheMermaid('graph TD; A-->B', 'claro', 'v1');
  const escuro = chaveCacheMermaid('graph TD; A-->B', 'escuro', 'v1');
  assert.notEqual(claro, escuro);
  assert.match(claro, /"claro"/);
});

test('cache LRU descarta a entrada mais antiga e promove leitura', () => {
  const cache = new CacheMermaid(2);
  cache.guardar('a', 'svg-a');
  cache.guardar('b', 'svg-b');
  assert.equal(cache.obter('a'), 'svg-a');
  cache.guardar('c', 'svg-c');
  assert.equal(cache.obter('b'), undefined);
  assert.equal(cache.obter('a'), 'svg-a');
  assert.equal(cache.obter('c'), 'svg-c');
  assert.equal(cache.tamanho, 2);
  cache.limpar();
  assert.equal(cache.tamanho, 0);
});

test('sanitização remove script, foreignObject, handlers, href perigoso e CSS ativo', () => {
  const limpo = sanitizarSvg(SVG_HOSTIL);
  for (const proibido of [
    '<script',
    '<foreignObject',
    '<img',
    'onload=',
    'onerror=',
    'onclick=',
    'javascript:',
    'vbscript:',
    '@import',
    'behavior:',
    'xlink:href',
    'https://evil',
  ]) {
    assert.equal(
      limpo.toLowerCase().includes(proibido.toLowerCase()),
      false,
      `não deveria conter ${proibido}: ${limpo}`,
    );
  }
  assert.equal(limpo.includes('&#'), false, 'atributo com entidade numérica não pode passar');
  assert.match(limpo, /<text>texto seguro<\/text>/);
  assert.match(limpo, /^<svg[\s>]/);
});

test('sanitização preserva o SVG legítimo do Mermaid (viewBox, classe, texto, atributos)', () => {
  const limpo = sanitizarSvg(SVG_NORMAL);
  assert.match(limpo, /viewBox="0 0 120 40"/);
  assert.match(limpo, /class="node default"/);
  assert.match(limpo, /fill="#ffffff"/);
  assert.match(limpo, /font-family="Arial"/);
  assert.match(limpo, /A &amp; B/);
});

test('erro tipado extrai linha do parser e mensagem de sintaxe', () => {
  const detalhe = detalheDoErro(new Error('Parse error on line 2:\nflowchart TD\n----------^\nExpecting ... got ...'));
  assert.match(detalhe, /linha 2/);
  const erro = erroDeRenderizacao(new Error('Parse error on line 7: Unexpected token'));
  assert.ok(erro instanceof ErroMermaid);
  assert.equal(erro.codigo, 'sintaxe');
  assert.match(erro.message, /Sintaxe Mermaid inválida/);
  assert.match(erro.message, /linha 7/);
});

test('comTempoLimite devolve o valor, estoura no prazo e respeita AbortSignal', async () => {
  assert.equal(await comTempoLimite(Promise.resolve(42), 100), 42);
  await assert.rejects(
    comTempoLimite(new Promise(() => {}), 25),
    (erro) => erro instanceof ErroMermaid && erro.codigo === 'tempo',
  );
  const controller = new AbortController();
  controller.abort();
  await assert.rejects(
    comTempoLimite(Promise.resolve(1), 100, controller.signal),
    (erro) => erro instanceof Error && erro.name === 'AbortError',
  );
});

function renderizadorFalso(render) {
  const estado = { inicializacoes: [], chamadas: [], ativos: 0, maxAtivos: 0 };
  const api = {
    initialize(config) {
      estado.inicializacoes.push(config);
    },
    async render(id, fonte) {
      estado.chamadas.push({ id, fonte });
      estado.ativos += 1;
      estado.maxAtivos = Math.max(estado.maxAtivos, estado.ativos);
      try {
        return await render(fonte);
      } finally {
        estado.ativos -= 1;
      }
    },
  };
  return { api, estado };
}

test('renderizador inicializa strict/startOnLoad=false, cacheia e sanitiza a saída', async () => {
  const { api, estado } = renderizadorFalso(async (fonte) => (fonte.includes('HOSTIL') ? SVG_HOSTIL : SVG_NORMAL));
  const renderizador = criarRenderizadorMermaid({ carregar: async () => api });
  const primeiro = await renderizador.renderizar('graph TD; A-->B', { tema: 'escuro' });
  assert.equal(primeiro.doCache, false);
  assert.equal(primeiro.tema, 'escuro');
  assert.equal(estado.inicializacoes.length, 1);
  assert.equal(estado.inicializacoes[0].securityLevel, 'strict');
  assert.equal(estado.inicializacoes[0].startOnLoad, false);
  assert.equal(estado.inicializacoes[0].theme, 'dark');
  assert.equal(estado.inicializacoes[0].htmlLabels, false);
  const segundo = await renderizador.renderizar('graph TD; A-->B', { tema: 'escuro' });
  assert.equal(segundo.doCache, true);
  assert.equal(estado.chamadas.length, 1);
  assert.equal(renderizador.tamanhoCache(), 1);

  const hostil = await renderizador.renderizar('HOSTIL');
  assert.equal(hostil.svg.includes('<script'), false);
  assert.equal(hostil.svg.includes('foreignObject'), false);
  assert.equal(hostil.svg.toLowerCase().includes('javascript:'), false);
});

test('renderizador é serial (uma renderização por vez) e troca de tema reinicializa', async () => {
  const { api, estado } = renderizadorFalso(async () => {
    await new Promise((resolve) => setTimeout(resolve, 10));
    return SVG_NORMAL;
  });
  const renderizador = criarRenderizadorMermaid({ carregar: async () => api });
  await Promise.all([
    renderizador.renderizar('graph TD; A-->B', { tema: 'claro' }),
    renderizador.renderizar('graph TD; B-->C', { tema: 'claro' }),
    renderizador.renderizar('graph TD; C-->D', { tema: 'claro' }),
  ]);
  assert.equal(estado.maxAtivos, 1);
  assert.equal(estado.chamadas.length, 3);
  await renderizador.renderizar('graph TD; A-->B', { tema: 'escuro' });
  assert.equal(estado.inicializacoes.length, 2);
  assert.deepEqual(
    estado.inicializacoes.map((config) => config.theme),
    ['default', 'dark'],
  );
});

test('renderizador traduz falha do Mermaid em erro tipado e não envenena a fila', async () => {
  let falhar = true;
  const { api } = renderizadorFalso(async () => {
    if (falhar) throw new Error('Parse error on line 3: Unexpected token');
    return SVG_NORMAL;
  });
  const renderizador = criarRenderizadorMermaid({ carregar: async () => api });
  await assert.rejects(
    renderizador.renderizar('graph TD;\n  A---'),
    (erro) => erro instanceof ErroMermaid && erro.codigo === 'sintaxe' && /linha 3/.test(erro.message),
  );
  falhar = false;
  const depois = await renderizador.renderizar('graph TD; A-->B');
  assert.match(depois.svg, /<svg/);
});

test('renderizador estoura o timeout sem travar a fila', async () => {
  const { api } = renderizadorFalso(() => new Promise(() => {}));
  const renderizador = criarRenderizadorMermaid({ carregar: async () => api, timeoutMs: 25 });
  await assert.rejects(
    renderizador.renderizar('graph TD; A-->B'),
    (erro) => erro instanceof ErroMermaid && erro.codigo === 'tempo',
  );
});

test('renderizador rejeita fonte vazia e fonte acima de 50 mil caracteres', async () => {
  const { api } = renderizadorFalso(async () => SVG_NORMAL);
  const renderizador = criarRenderizadorMermaid({ carregar: async () => api });
  await assert.rejects(renderizador.renderizar('   '), (erro) => erro.codigo === 'fonte-vazia');
  await assert.rejects(
    renderizador.renderizar('graph TD;\n' + 'A-->B\n'.repeat(10_000)),
    (erro) => erro.codigo === 'fonte-longa',
  );
});

test('prepararMermaidColado aceita a fonte ou a cerca e rejeita vazio/excesso', () => {
  assert.deepEqual(prepararMermaidColado('flowchart TD\n  A --> B'), { mermaid: 'flowchart TD\n  A --> B' });
  assert.deepEqual(prepararMermaidColado('```mermaid\nflowchart TD\n  A --> B\n```'), {
    mermaid: 'flowchart TD\n  A --> B',
  });
  assert.equal(prepararMermaidColado('   '), null);
  assert.equal(prepararMermaidColado('```mermaid\n```'), null);
  assert.equal(prepararMermaidColado('x'.repeat(50_001)), null);
});

test('importador Markdown transforma cerca mermaid em figura, não em código', () => {
  const resultado = converterMarkdown(['# Aula', '', '```mermaid', 'flowchart TD', '  A --> B', '```'].join('\n'));
  const blocos = resultado.deck.slides[0]?.blocks ?? [];
  const figura = blocos.find((bloco) => bloco.type === 'figura');
  assert.ok(figura, JSON.stringify(resultado.deck.slides));
  assert.equal(figura.data.mermaid, 'flowchart TD\n  A --> B');
  assert.equal(
    blocos.some((bloco) => bloco.type === 'codigo'),
    false,
  );
});

test('importador Jupyter (célula Markdown) e Reveal (language-mermaid) geram figura Mermaid', () => {
  const notebook = JSON.stringify({
    cells: [
      { cell_type: 'markdown', metadata: {}, source: ['```mermaid\n', 'sequenceDiagram\n', '  A->>B: oi\n', '```'] },
    ],
    metadata: {},
    nbformat: 4,
    nbformat_minor: 5,
  });
  const jupyter = converterJupyter(notebook);
  const blocoJupyter = jupyter.deck.slides[0]?.blocks.find((bloco) => bloco.type === 'figura');
  assert.ok(blocoJupyter, JSON.stringify(jupyter.deck.slides));
  assert.match(blocoJupyter.data.mermaid, /sequenceDiagram/);

  const reveal = converterRevealHtml(
    '<section><pre><code class="language-mermaid">classDiagram\n  A &lt;|-- B</code></pre></section>',
  );
  const blocoReveal = reveal.deck.slides[0]?.blocks.find((bloco) => bloco.type === 'figura');
  assert.ok(blocoReveal, JSON.stringify(reveal.deck.slides));
  assert.match(blocoReveal.data.mermaid, /classDiagram/);
});

test('importador Beamer converte lstlisting[language=mermaid] em figura Mermaid', () => {
  const tex = [
    '\\documentclass{beamer}',
    '\\begin{document}',
    '\\begin{frame}{Diagrama}',
    '\\begin{lstlisting}[language=mermaid]',
    'graph TD; A-->B',
    '\\end{lstlisting}',
    '\\end{frame}',
    '\\end{document}',
  ].join('\n');
  const resultado = converterBeamer(tex);
  const bloco = resultado.deck.slides[0]?.blocks.find((item) => item.type === 'figura');
  assert.ok(bloco, JSON.stringify(resultado.deck.slides));
  assert.equal(bloco.data.mermaid, 'graph TD; A-->B');
  assert.equal(
    resultado.deck.slides[0]?.blocks.some((item) => item.type === 'codigo'),
    false,
  );
});

test('parser/serializador Markdown do editor preserva a fonte Mermaid', () => {
  const limpo = '```mermaid\ngraph TD; A-->B\n```';
  const parseado = parsearMarkdownEstendido(limpo, { modo: 'limpo' });
  assert.equal(parseado.ok, true, JSON.stringify(parseado.diagnosticos));
  const bloco = parseado.slides[0]?.blocos.find((item) => item.type === 'figura');
  assert.ok(bloco, JSON.stringify(parseado.slides));
  assert.equal(bloco.data.mermaid, 'graph TD; A-->B');

  const deck = {
    titulo: 'Diagrama',
    slides: [
      {
        id: 1,
        layout: 'coluna',
        square: false,
        category: 'Teste',
        number: '01',
        footer: '',
        blocks: [
          {
            id: 'diagrama',
            type: 'figura',
            data: { tipo: 'imagem', imagem: '', alt: 'Diagrama Mermaid', legenda: '', mermaid: 'graph TD; A-->B' },
          },
        ],
        grid: { colunas: [1], linhas: [1], areas: [['diagrama']], rolagem: true },
      },
    ],
  };
  const serializado = deckParaMarkdown(deck, { modo: 'limpo' });
  assert.match(serializado.texto, /```mermaid/);
  assert.match(serializado.texto, /graph TD; A-->B/);
  const reparseado = parsearMarkdownEstendido(serializado.texto, { modo: 'limpo' });
  const bloco2 = reparseado.slides[0]?.blocos.find((item) => item.type === 'figura');
  assert.equal(bloco2?.data.mermaid, 'graph TD; A-->B');
});
