// MEMÓRIA: não remover este import. Execute via npm test -- scripts/fonte-arvore-arquivos.test.mjs.
// systemd-run limita Node + Vite + Chrome; veja docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  aplicarTemplateDiretiva,
  autoFecharAoEnter,
  detectarGatilhoDiretiva,
  envolverSelecaoMarkdown,
  filtrarTemplatesDiretiva,
  inserirNovoSlideAbaixo,
  nomeArquivoImagemColada,
} from '../../src/lib/components/markdownComodidades.ts';
import { calcularScrollTopParaLinha } from '../../src/lib/components/fonteAoVivoHelpers.ts';
import {
  classificarBlocosPorLinha,
  destacarBibtex,
  destacarLatex,
  destacarMarkdownNuwell,
  destacarPorCaminho,
  faixasDeSlidesMarkdown,
} from '../../src/lib/components/sintaxeFonte.ts';
import {
  construirArvoreArquivos,
  contarErrosNaSubarvore,
  encontrarOcorrenciasTexto,
  formatarTamanhoArquivo,
  inserirSnippetNoTexto,
  pastasAncestrais,
  SNIPPETS_BEAMER,
  snippetLatexParaArquivo,
  tipoArquivoOrigem,
} from '../../src/lib/components/fonteArvoreArquivos.ts';

test('árvore de arquivos estilo Overleaf agrupa pastas, ordena naturalmente e prioriza o principal', () => {
  const arquivos = [
    { caminho: 'references-taylor.bib', editavel: true, tamanho: 900, principal: false },
    { caminho: 'chapters/10-final.tex', editavel: true, tamanho: 500, principal: false },
    { caminho: 'chapters/02-visao.tex', editavel: true, tamanho: 400, principal: false },
    { caminho: 'chapters/01-capa.tex', editavel: true, tamanho: 300, principal: false },
    { caminho: 'images/foto.jpg', editavel: false, tamanho: 42000, principal: false },
    { caminho: 'main.tex', editavel: true, tamanho: 1200, principal: true },
    { caminho: 'main.pdf', editavel: false, tamanho: 95000, principal: false },
  ];

  const arvore = construirArvoreArquivos(arquivos);
  // Pastas primeiro (chapters, images), depois principal (main.tex), depois editáveis (.bib), depois não-editáveis (.pdf)
  assert.deepEqual(
    arvore.map((n) => n.nome),
    ['chapters', 'images', 'main.tex', 'references-taylor.bib', 'main.pdf'],
  );

  const pastaChapters = arvore[0];
  assert.equal(pastaChapters.tipo, 'pasta');
  assert.deepEqual(
    pastaChapters.filhos.map((f) => f.nome),
    ['01-capa.tex', '02-visao.tex', '10-final.tex'],
  );

  const erros = new Map([
    ['chapters/02-visao.tex', 2],
    ['chapters/10-final.tex', 1],
  ]);
  assert.equal(contarErrosNaSubarvore(pastaChapters, erros), 3);
});

test('filtro, ancestrais, tipos e snippets LaTeX funcionam para .tex, .bib e imagens', () => {
  const arquivos = [
    { caminho: 'chapters/01-capa.tex', editavel: true, tamanho: 300, principal: false },
    { caminho: 'images/eras_tour.jpg', editavel: false, tamanho: 12000, principal: false },
  ];
  const filtrada = construirArvoreArquivos(arquivos, 'eras');
  assert.equal(filtrada.length, 1);
  assert.equal(filtrada[0].nome, 'images');
  assert.equal(filtrada[0].tipo === 'pasta' && filtrada[0].filhos[0].nome, 'eras_tour.jpg');

  assert.deepEqual(pastasAncestrais('chapters/sub/01.tex'), ['chapters', 'chapters/sub']);
  assert.equal(tipoArquivoOrigem('images/eras_tour.jpg'), 'imagem');
  assert.equal(tipoArquivoOrigem('refs.bib'), 'bib');
  assert.equal(
    snippetLatexParaArquivo('images/eras_tour.jpg'),
    '\\includegraphics[width=0.8\\linewidth]{images/eras_tour.jpg}',
  );
  assert.equal(snippetLatexParaArquivo('chapters/01-capa.tex'), '\\input{chapters/01-capa}');
  assert.equal(formatarTamanhoArquivo(2048), '2.0 KB');
});

test('snippets Beamer inserem envolvendo seleção e busca encontra todas as ocorrências', () => {
  const frame = SNIPPETS_BEAMER.find((s) => s.id === 'frame');
  assert.ok(frame);
  const res = inserirSnippetNoTexto('A Introdução B', 2, 12, frame.antes, frame.depois);
  assert.equal(res.texto, 'A \\begin{frame}{Introdução}\n  \n\\end{frame}\n B');
  assert.equal(res.texto.slice(res.selecaoInicio, res.selecaoFim), 'Introdução');

  const ocorrencias = encontrarOcorrenciasTexto('\\begin{frame} A \\end{frame}\n\\begin{FRAME} B', 'frame');
  assert.equal(ocorrencias.length, 3);
  assert.deepEqual(ocorrencias[0], { inicio: 7, fim: 12 });
});

test('syntax highlight preserva texto exato, escapa HTML e destaca LaTeX, BibTeX e diretivas Markdown nuwell', () => {
  const strip = (html) =>
    html
      .replace(/<[^>]+>/g, '')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&amp;/g, '&');

  const tex = '\\begin{frame}{Título}\n  $E = mc^2$ % comentário <tag>\n\\end{frame}';
  const htmlTex = destacarLatex(tex);
  assert.equal(strip(htmlTex), `${tex}\n`);
  assert.ok(htmlTex.includes('syn-keyword'));
  assert.ok(htmlTex.includes('syn-env">frame<'));
  assert.ok(htmlTex.includes('syn-math'));
  assert.ok(htmlTex.includes('syn-comment'));
  assert.ok(!htmlTex.includes('<tag>'));

  const bib = '@article{gagarin1961,\n  author = {Yuri},\n}';
  const htmlBib = destacarBibtex(bib);
  assert.equal(strip(htmlBib), `${bib}\n`);
  assert.ok(htmlBib.includes('syn-keyword">@article<'));
  assert.ok(htmlBib.includes('syn-key">author<'));

  const md = ':::timeline #tl-1\nlinha: l1\n- 1961 | Espaço | Yuri\n:::\n---\n# Título $x^2$';
  const htmlMd = destacarMarkdownNuwell(md);
  assert.equal(strip(htmlMd), `${md}\n`);
  assert.ok(htmlMd.includes('syn-directive">:::timeline<'));
  assert.ok(htmlMd.includes('syn-id">#tl-1<'));
  assert.ok(htmlMd.includes('syn-key">linha<'));
  assert.ok(htmlMd.includes('syn-sep">---<'));
  assert.ok(htmlMd.includes('syn-math">$x^2$<'));

  assert.equal(destacarPorCaminho('refs.bib', bib), htmlBib);
  assert.equal(destacarPorCaminho('aula.md', md), htmlMd);
  assert.equal(destacarPorCaminho('main.tex', tex), htmlTex);

  // Foco por profundidade: linhas fora da faixa ativa recebem syn-line-dim
  const mdFoco = destacarMarkdownNuwell(md, { inicio: 1, fim: 4 });
  assert.equal(strip(mdFoco), `${md}\n`);
  assert.ok(mdFoco.includes('<span class="syn-line-dim">'));

  // Classificação de blocos por linha (Markdown e LaTeX)
  const blocosMd = classificarBlocosPorLinha(md, 'markdown');
  assert.equal(blocosMd.get(1)?.tipo, 'timeline');
  assert.equal(blocosMd.get(1)?.inicio, true);
  assert.equal(blocosMd.get(4)?.fim, true);
  assert.equal(blocosMd.get(6)?.tipo, 'titulo');

  const blocosTex = classificarBlocosPorLinha(
    '\\begin{frame}{A}\n  \\begin{block}{B}\n    ok\n  \\end{block}\n\\end{frame}',
    'latex',
  );
  assert.equal(blocosTex.get(1)?.tipo, 'titulo');
  assert.equal(blocosTex.get(2)?.tipo, 'caixa');
  assert.equal(blocosTex.get(4)?.fim, true);

  // Faixas vivas de slides + classificação de parágrafos de texto comum
  const doc =
    ':::header\ntitulo: Demo\n:::\n\n# Slide 1\n\nParágrafo normal\nsegunda linha\n\n---\n\n# Slide 2\n\n:::timeline\n- 1961 | A | B\n:::';
  const faixas = faixasDeSlidesMarkdown(doc);
  assert.equal(faixas.length, 2);
  assert.deepEqual({ inicio: faixas[0].inicio, fim: faixas[0].fim }, { inicio: 5, fim: 8 });
  assert.deepEqual({ inicio: faixas[1].inicio, fim: faixas[1].fim }, { inicio: 12, fim: 16 });
  const blocosDoc = classificarBlocosPorLinha(doc, 'markdown');
  assert.equal(blocosDoc.get(7)?.tipo, 'texto');
  assert.equal(blocosDoc.get(8)?.tipo, 'texto');
  assert.equal(blocosDoc.get(8)?.fim, true);
});

test('comodidades Markdown: autocomplete ::: ou /, auto-fechamento, atalhos e nome de imagem', () => {
  // #1 Autocomplete ::: e /
  const g1 = detectarGatilhoDiretiva('# Slide\n\n:::tim', 15);
  assert.ok(g1);
  assert.equal(g1.filtro, 'tim');
  assert.equal(g1.gatilho, ':::');
  const opcoes = filtrarTemplatesDiretiva(g1.filtro);
  assert.equal(opcoes[0]?.id, 'timeline');
  const aplicado = aplicarTemplateDiretiva('# Slide\n\n:::tim', g1, opcoes[0]);
  assert.ok(aplicado.texto.includes(':::timeline\n- 1961 | '));

  const g2 = detectarGatilhoDiretiva('/cai', 4);
  assert.ok(g2 && g2.gatilho === '/' && g2.filtro === 'cai');

  // #2 Auto-fechamento ao Enter
  const fDir = autoFecharAoEnter(':::caixa destaque', 17);
  assert.ok(fDir && fDir.texto === ':::caixa destaque\n\n:::' && fDir.cursor === 18);
  assert.equal(autoFecharAoEnter(':::caixa\n\n:::', 8), null, 'não duplica fechamento existente');

  const fMath = autoFecharAoEnter('$$', 2);
  assert.ok(fMath && fMath.texto === '$$\n\n$$');

  const fCode = autoFecharAoEnter('```python', 9);
  assert.ok(fCode && fCode.texto === '```python\n\n```');

  // #4 Formatação inline e novo slide
  const bold = envolverSelecaoMarkdown('ola mundo', 4, 9, '**');
  assert.equal(bold.texto, 'ola **mundo**');
  const novo = inserirNovoSlideAbaixo('# S1\n\nTexto', 3, [{ inicio: 1, fim: 3 }]);
  assert.ok(novo.texto.endsWith('\n\n---\n\n# '));

  // #5 Nome de imagem seguro
  const nome = nomeArquivoImagemColada('image/png', 'Captura de Tela 01.PNG');
  assert.match(nome, /^[a-z0-9_-]+\.png$/);
});

test('calcularScrollTopParaLinha posiciona a linha alvo com e sem quebra de linha', () => {
  // Sem word wrap: linha 10 -> deslocamento 9 -> margem 2 -> 7 * 20 = 140
  assert.equal(calcularScrollTopParaLinha(10, 50, 20), 140);
  // Primeiras linhas nunca retornam scroll negativo
  assert.equal(calcularScrollTopParaLinha(1, 50, 20), 0);
  assert.equal(calcularScrollTopParaLinha(2, 50, 20), 0);
  // Com word wrap: usa o deslocamento visual acumulado da linha
  const deslocamentos = [0, 3, 6, 10, 11];
  assert.equal(calcularScrollTopParaLinha(4, 5, 20, deslocamentos), 160);
  // Clampa linhas acima do total
  assert.equal(calcularScrollTopParaLinha(99, 5, 20, deslocamentos), 180);
});
