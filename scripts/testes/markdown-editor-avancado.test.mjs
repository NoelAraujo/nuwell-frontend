// MEMÓRIA: não remover este import. Execute via npm test -- scripts/markdown-editor-avancado.test.mjs.
import '../exigir-limite-memoria.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  alternarEnvolucaoMarkdown,
  aplicarAssetMidia,
  aplicarCalloutRapido,
  aplicarMacroLatex,
  aplicarReferenciaLatex,
  continuarListaAoEnter,
  detectarGatilhoCallout,
  detectarGatilhoCampo,
  detectarGatilhoLatex,
  detectarGatilhoMidia,
  filtrarAssetsMidia,
  filtrarMacrosLatex,
  sugerirCamposDiretiva,
  TEMPLATES_DIRETIVAS_MARKDOWN,
} from '../../src/lib/components/markdownComodidades.ts';
import { desindentarSelecaoComEspacos } from '../../src/lib/components/fonteAoVivoHelpers.ts';
import { snippetArquivoParaFormato } from '../../src/lib/components/fonteArvoreArquivos.ts';
import { converterMarkdown } from '../../src/lib/importacao/markdown.ts';

test('templates de diretiva cobrem quiz, votação, mídia rica e fonte', () => {
  const ids = new Set(TEMPLATES_DIRETIVAS_MARKDOWN.map((item) => item.id));
  for (const id of [
    'quiz',
    'votacao',
    'resposta-aberta',
    'mermaid',
    'tikz',
    'dispositivo',
    'objeto3d',
    'dinamico',
    'vazado',
    'fonte',
    'slide',
  ]) {
    assert.ok(ids.has(id), `template ausente: ${id}`);
  }
});

test('Ctrl+B/I/M/E alterna em vez de duplicar marcadores', () => {
  assert.deepEqual(alternarEnvolucaoMarkdown('**texto**', 2, 7, '**'), {
    texto: 'texto',
    selecaoInicio: 0,
    selecaoFim: 5,
  });
  assert.deepEqual(alternarEnvolucaoMarkdown('**texto**', 4, 4, '**'), {
    texto: 'texto',
    selecaoInicio: 2,
    selecaoFim: 2,
  });
  assert.deepEqual(alternarEnvolucaoMarkdown('abc', 1, 2, '**'), {
    texto: 'a**b**c',
    selecaoInicio: 3,
    selecaoFim: 4,
  });
  assert.deepEqual(alternarEnvolucaoMarkdown('**negrito**', 0, 11, '**'), {
    texto: 'negrito',
    selecaoInicio: 0,
    selecaoFim: 7,
  });
});

test('Shift+Tab desindenta a seleção e preserva os limites', () => {
  const texto = '  a\n    b\n  c';
  const res = desindentarSelecaoComEspacos(texto, 0, texto.length);
  assert.equal(res.texto, 'a\n  b\nc');
  assert.equal(res.selecaoInicio, 0);
  assert.equal(res.selecaoFim, res.texto.length);
});

test('Enter continua listas e remove o marcador de um item vazio', () => {
  assert.deepEqual(continuarListaAoEnter('- item', 6), { texto: '- item\n- ', cursor: 9 });
  assert.deepEqual(continuarListaAoEnter('1. item', 7), { texto: '1. item\n2. ', cursor: 11 });
  assert.deepEqual(continuarListaAoEnter('  * item', 8), { texto: '  * item\n  * ', cursor: 13 });
  assert.deepEqual(continuarListaAoEnter('- ', 2), { texto: '', cursor: 0 });
  assert.equal(continuarListaAoEnter('texto', 5), null);
});

test('gatilhos de mídia reconhecem Markdown, campos e /img', () => {
  const markdown = detectarGatilhoMidia('![foto](', 8);
  assert.equal(markdown?.tipo, 'imagem');
  assert.equal(markdown?.formato, 'markdown');
  assert.equal(markdown?.inicioSubstituicao, 8);

  const campo = detectarGatilhoMidia(':::comparacao\ninicial: fo', 25);
  assert.equal(campo?.formato, 'campo');
  assert.equal(campo?.tipo, 'imagem');
  assert.equal(campo?.filtro, 'fo');

  const modelo = detectarGatilhoMidia(':::objeto3d\nmodelo: ', 19);
  assert.equal(modelo?.tipo, 'modelo');

  const comando = detectarGatilhoMidia('/img fo', 7);
  assert.equal(comando?.formato, 'comando');
  assert.equal(comando?.inicioSubstituicao, 0);

  const incompleto = detectarGatilhoMidia('![](', 4);
  assert.ok(incompleto);
  const aplicado = aplicarAssetMidia('![](', incompleto, { pasta: 'imagens', arquivo: 'aula.png' });
  assert.equal(aplicado.texto, '![](imagens/aula.png)');
  assert.equal(aplicado.cursor, '![](imagens/aula.png)'.length);
});

test('filtro de mídia prioriza prefixo do nome do arquivo', () => {
  const assets = [
    { pasta: 'imagens', arquivo: 'fundo.png', url: '' },
    { pasta: 'imagens', arquivo: 'foto-aula.png', url: '' },
    { pasta: 'modelos', arquivo: 'foto.glb', url: '' },
  ];
  const filtrados = filtrarAssetsMidia(assets, 'imagens/foto');
  assert.deepEqual(
    filtrados.map((item) => item.arquivo),
    ['foto-aula.png', 'foto.glb'],
  );
});

test('autocomplete de campo sugere chaves e valores de layout', () => {
  const gatilho = detectarGatilhoCampo(':::slide\nlayout: co', 18);
  assert.equal(gatilho?.diretiva, 'slide');
  assert.equal(gatilho?.chave, 'layout');
  assert.equal(gatilho?.modo, 'valor');
  const sugestoes = sugerirCamposDiretiva('slide', 'layout', 'co');
  assert.ok(sugestoes.some((item) => item.valor === 'coluna'));
  assert.ok(sugestoes.some((item) => item.valor === 'columns'));
  const chaves = sugerirCamposDiretiva('caixa', '', 'tit');
  assert.ok(chaves.some((item) => item.valor === 'titulo'));
});

test('LaTeX dentro de $...$ sugere macros e referencia labels do deck', () => {
  const macro = detectarGatilhoLatex('$\\fra', 5);
  assert.equal(macro?.tipo, 'macro');
  assert.ok(macro);
  assert.ok(filtrarMacrosLatex(macro.filtro).some((item) => item.comando === 'frac'));
  const aplicado = aplicarMacroLatex('$\\fra', macro, filtrarMacrosLatex('frac')[0]);
  assert.equal(aplicado.texto, '$\\frac{}{}');
  assert.equal(aplicado.cursor, 1 + 6);

  const referencia = detectarGatilhoLatex('$\\ref{eq', 8);
  assert.equal(referencia?.tipo, 'referencia');
  assert.equal(referencia?.referencia, 'ref');
  assert.ok(referencia);
  const refAplicada = aplicarReferenciaLatex('$\\ref{eq', referencia, 'eq:energia');
  assert.equal(refAplicada.texto, '$\\ref{eq:energia}');

  assert.equal(detectarGatilhoLatex('\\frac', 5), null);
});

test('callout `> [!` expande para :::caixa', () => {
  const gatilho = detectarGatilhoCallout('> [!al', 6);
  assert.equal(gatilho?.filtro, 'al');
  const callout = { id: 'alerta', rotuloPt: 'Alerta', rotuloEn: 'Warning', antes: ':::alerta\n' };
  assert.ok(gatilho);
  const res = aplicarCalloutRapido('> [!al', gatilho, callout);
  assert.equal(res.texto, ':::alerta\ntitulo: \n\n:::');
  assert.equal(res.cursor, ':::alerta\ntitulo: '.length);
});

test('includes Markdown expandem arquivos e interrompem ciclos', () => {
  const files = {
    'main.md': '# Aula\n\n<!-- @include partes/um.md -->\n\n<!-- @include partes/dois.md -->\n',
    'partes/um.md': '## Um\n\nTexto um.\n',
    'partes/dois.md': '## Dois\n\n<!-- @include partes/tres.md -->\n',
    'partes/tres.md': 'Texto três.\n',
  };
  const res = converterMarkdown(files['main.md'], { filename: 'main.md', files });
  assert.equal(res.diagnosticos.filter((d) => d.nivel === 'erro').length, 0);
  const textos = res.deck.slides.flatMap((slide) => slide.blocks.map((b) => b.data.texto ?? b.data.titulo ?? ''));
  assert.ok(textos.includes('Texto um.'));
  assert.ok(textos.includes('Texto três.'));

  const ciclo = {
    'a.md': '# A\n\n<!-- @include b.md -->\n',
    'b.md': '## B\n\n<!-- @include a.md -->\n',
  };
  const comCiclo = converterMarkdown(ciclo['a.md'], { filename: 'a.md', files: ciclo });
  assert.ok(comCiclo.diagnosticos.some((d) => /circular/i.test(d.mensagem)));

  const custom = converterMarkdown('# X\n\n<!-- @include outro.md -->\n', {
    filename: 'x.md',
    incluir: (caminho) => (caminho === 'outro.md' ? '## Y\n\nok\n' : undefined),
  });
  assert.equal(custom.deck.slides.length, 1);
});

test('snippets respeitam o formato Markdown do projeto', () => {
  assert.equal(snippetArquivoParaFormato('imagens/foto.png', 'markdown'), '![](imagens/foto.png)');
  assert.equal(snippetArquivoParaFormato('capitulos/01.md', 'markdown'), '<!-- @include capitulos/01.md -->');
  assert.equal(snippetArquivoParaFormato('main.tex', 'markdown'), '<!-- @include main.tex -->');
  assert.equal(
    snippetArquivoParaFormato('imagens/foto.png', 'latex'),
    '\\includegraphics[width=0.8\\linewidth]{imagens/foto.png}',
  );
});
