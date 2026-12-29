// MEMÓRIA: não remover este import. Use npm test -- scripts/beamer.test.mjs;
// systemd-run limita toda a árvore a 4 GiB, sem swap. Ver docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { converterBeamer } from '../../src/lib/importacao/beamer.ts';
import { abrir, paraNDJSON, validar } from '../../src/lib/deck/ndjson.ts';

const frame = (body) =>
  String.raw`\documentclass{beamer}\title{Teste}\begin{document}\begin{frame}{Título}${body}\end{frame}\end{document}`;
const todos = (r) => r.deck.slides.flatMap((s) => s.blocks);
function valido(r) {
  assert.equal(
    r.diagnosticos.some((d) => d.nivel === 'erro'),
    false,
    JSON.stringify(r.diagnosticos),
  );
  assert.deepEqual(validar(r.deck), { ok: true, erros: [] });
  assert.equal(abrir(paraNDJSON(r.deck)).ok, true);
}

test('frames, metadados, seções e matemática multilinha mantêm conteúdo/ordem', () => {
  const r = converterBeamer(
    String.raw`\title{Física}\author{Ana}\institute{USP}\section{Energia}\subsection{Cinética}\begin{frame}{Derivação}Antes\begin{align*}E &= mc^2 \\ &= 1\end{align*}Depois\end{frame}\frame{\frametitle{Segundo}Texto}`,
    { filename: 'main.tex' },
  );
  valido(r);
  assert.equal(r.deck.slides.length, 2);
  assert.equal(r.deck.metadados.autor, 'Ana');
  assert.equal(r.deck.slides[0].secao, 'Energia');
  assert.equal(r.deck.slides[0].subsecao, 'Cinética');
  assert.deepEqual(
    todos(r).map((b) => b.type),
    ['titulo', 'texto', 'equacao', 'texto', 'titulo', 'texto'],
  );
  assert.match(todos(r)[2].data.latex, /\\\\ &= 1/);
});
test('titlepage mostra autor, instituição e data sem duplicar metadados em slides normais', () => {
  const r = converterBeamer(
    String.raw`\title{Física}\author{Ana}\institute{USP}\date{2026}\begin{frame}\titlepage\end{frame}\begin{frame}{Conteúdo}Texto\end{frame}`,
  );
  valido(r);
  const titulos = r.deck.slides.map((s) => s.blocks.find((b) => b.type === 'titulo'));
  assert.deepEqual(
    titulos.map((b) => b?.data.subtitulo),
    ['Ana\nUSP\n2026', ''],
  );
  assert.equal(r.deck.metadados.autor, 'Ana');
});
test('macros com argumentos balanceados/opcionais e código literal', () => {
  const r = converterBeamer(
    String.raw`\newcommand{\dobro}[1]{#1+#1}\newcommand{\medida}[2][m]{#2 #1}` +
      frame(
        String.raw`\medida{2} e \medida[s]{3}\[\dobro{\frac{a}{b}}\]\begin{verbatim}\dobro{literal} % comentário literal\end{verbatim}`,
      ),
  );
  valido(r);
  assert.match(todos(r).find((b) => b.type === 'texto').data.texto, /2 m e 3 s/);
  assert.match(todos(r).find((b) => b.type === 'equacao').data.latex, /\\frac\{a\}\{b\}\+\\frac/);
  assert.match(todos(r).find((b) => b.type === 'codigo').data.codigo, /\\dobro\{literal\} % comentário literal/);
});
test('colunas tanto por ambiente quanto por comando preservam grade e pesos', () => {
  for (const content of [
    String.raw`\begin{column}{0.3\textwidth}A\end{column}\begin{column}{0.7\textwidth}B\end{column}`,
    String.raw`\column{0.3\textwidth}A\column{0.7\textwidth}B`,
  ]) {
    const r = converterBeamer(frame(String.raw`Antes\begin{columns}` + content + String.raw`\end{columns}Depois`));
    valido(r);
    const s = r.deck.slides[0];
    assert.deepEqual(s.grid.colunas, [0.3, 0.7]);
    assert.equal(s.grid.areas[0][0], s.grid.areas[0][1]);
    assert.deepEqual(s.grid.areas[2], ['b-3', 'b-4']);
    assert.equal(s.grid.areas.at(-1)[0], s.grid.areas.at(-1)[1]);
  }
});
test('quebra de linha com espaço antes de figura não abre matemática; opções de figura balanceadas são lidas', () => {
  const r = converterBeamer(
    frame(String.raw`Foto 1\\[4pt]\includegraphics[width=\linewidth,trim={1 2 3 4},clip]{images/foto.png} e \[x^2\]`),
  );
  valido(r);
  const figuras = todos(r).filter((b) => b.type === 'figura');
  assert.equal(figuras.length, 1);
  assert.equal(figuras[0].data.imagem, 'images/foto.png');
  assert.equal(figuras[0].data.opcoesLatex, 'width=\\linewidth,trim={1 2 3 4},clip');
  assert.equal(todos(r).filter((b) => b.type === 'equacao').length, 1);
  assert.ok(!r.diagnosticos.some((d) => d.mensagem.includes('Equação sem fechamento')));
});
test('listas, tabelas, caixas, imagens e legendas são blocos editáveis', () => {
  const r = converterBeamer(
    frame(
      String.raw`\begin{enumerate}\item Primeiro\item Segundo\end{enumerate}\begin{tabular}{lr}Nome & Valor\\A & $x$\\\end{tabular}\begin{alertblock}{Aviso}Leia\end{alertblock}\begin{figure}\includegraphics{foto.png}\caption{Legenda}\end{figure}`,
    ),
  );
  valido(r);
  assert.deepEqual(
    todos(r).map((b) => b.type),
    ['titulo', 'lista', 'tabela', 'caixa', 'figura'],
  );
  assert.deepEqual(todos(r)[2].data, { cabecalhos: ['Nome', 'Valor'], linhas: [['A', '$x$']] });
  assert.equal(todos(r)[4].data.legenda, 'Legenda');
  assert.ok(
    r.diagnosticos.some((d) => d.mensagem.includes('alinhamento central/direito tabular (lr)')),
    'Alinhamento direito ainda não é representado e deve ser avisado.',
  );
});
test('tabular Taylor com decoradores e booktabs vira tabela editável com texto legível', () => {
  const source = String.raw`\begin{tabular}{@{}lll@{}}
    \toprule
    Ano & Marco & Observação \\
    \midrule
    2006 & Álbum de estreia & Início da carreira mainstream \\
    2014 & \textit{1989} & Transição pop consolidada \\
    2020 & \textit{folklore/evermore} & Fase de narrativa intimista \\
    2023+ & Eras Tour & Impacto global em escala massiva \\
    \bottomrule
  \end{tabular}`;
  const r = converterBeamer(frame(source));
  valido(r);
  const table = todos(r).find((b) => b.type === 'tabela');
  assert.ok(table, 'Tabela com @{} e booktabs deveria ser nativa.');
  assert.deepEqual(table.data, {
    cabecalhos: ['Ano', 'Marco', 'Observação'],
    linhas: [
      ['2006', 'Álbum de estreia', 'Início da carreira mainstream'],
      ['2014', '1989', 'Transição pop consolidada'],
      ['2020', 'folklore/evermore', 'Fase de narrativa intimista'],
      ['2023+', 'Eras Tour', 'Impacto global em escala massiva'],
    ],
  });
  assert.equal(
    todos(r).some((b) => b.type === 'fonte'),
    false,
  );
  assert.equal(
    r.diagnosticos.some((d) => /comando\(s\) de célula sem representação/.test(d.mensagem)),
    false,
  );
  assert.equal(
    r.diagnosticos.some((d) => d.mensagem.includes('alinhamento') && d.mensagem.includes('tabular')),
    false,
    'Alinhamento à esquerda coincide com o alinhamento padrão do renderer.',
  );
});
test('bibliografia preserva entrada original nos metadados e resolve citação por chave', () => {
  const r = converterBeamer(frame(String.raw`Veja \citep{ana}.\bibliography{refs}`), {
    files: { 'refs.bib': '@book{ana, author={Ana Silva}, title={Livro}, year={2024}}' },
  });
  valido(r);
  assert.match(r.deck.metadados.referencias.ana, /@book\{ana/);
  assert.match(todos(r).find((b) => b.type === 'texto').data.texto, /\[1\]/);
  assert.equal(todos(r).find((b) => b.type === 'citacao').data.texto, 'Ana Silva. Livro. 2024');
});
test('inclusões relativas, ciclos, ausências e limites de expansão são diagnosticados', () => {
  const r = converterBeamer(String.raw`\input{parts/a}`, {
    filename: 'main.tex',
    files: { 'parts/a.tex': String.raw`\input{b}`, 'parts/b.tex': frame('Incluído') },
  });
  valido(r);
  assert.equal(r.deck.slides.length, 1);
  for (const result of [
    converterBeamer(String.raw`\input{a}`, { files: { 'a.tex': String.raw`\input{a}` } }),
    converterBeamer(String.raw`\input{ausente}`),
    converterBeamer(String.raw`\input{../../escape}`),
  ])
    assert.ok(result.diagnosticos.some((d) => d.nivel === 'erro'));
  const ciclo = converterBeamer(String.raw`\newcommand{\a}{\a\a}` + frame(String.raw`\a`));
  assert.ok(ciclo.diagnosticos.some((d) => /limite/i.test(d.mensagem)));
});
test('recurso desconhecido preserva fonte e avisa', () => {
  for (const latex of [String.raw`\comandoNovo{Original}`]) {
    const r = converterBeamer(frame(latex));
    valido(r);
    assert.equal(
      todos(r)
        .find((b) => b.type === 'fonte')
        .data.codigo.trim(),
      latex,
    );
    assert.ok(r.diagnosticos.length);
  }
});
test('lista com rótulo customizado e citações ausentes não perdem conteúdo; opções de frame são avisadas', () => {
  const r = converterBeamer(
    String.raw`\begin{frame}[plain]{Título}\begin{description}\item[Termo] Definição\end{description}\cite{nao-encontrada}\end{frame}`,
    { files: {} },
  );
  valido(r);
  assert.equal(todos(r).filter((b) => b.type === 'fonte').length, 0);
  assert.deepEqual(todos(r).find((b) => b.type === 'lista').data.estrutura, [{ texto: 'Definição', rotulo: 'Termo' }]);
  assert.equal(r.deck.slides[0].referencias[0].chave, 'nao-encontrada');
  assert.equal(r.deck.slides[0].referencias[0].ausente, true);
  assert.ok(r.diagnosticos.some((d) => d.mensagem.includes('Opções do frame')));
  assert.ok(r.diagnosticos.some((d) => d.mensagem.includes('não resolvida')));
});
test('labels e índices geram aviso localizado; comandos desconhecidos em lista/caixa preservam fonte', () => {
  const r = converterBeamer(
    String.raw`\begin{frame}{Título}Texto\label{sec:origem}\index{entrada}\begin{itemize}\item Primeiro \comandoDesconhecido{valor}\end{itemize}\begin{block}{Caixa}Texto \widgetNovo{x}\end{block}\begin{tabular}{c}\unknowncell{x}\end{tabular}\end{frame}`,
  );
  valido(r);
  const fontes = todos(r).filter((b) => b.type === 'fonte');
  assert.equal(fontes.length, 3);
  assert.ok(fontes.some((b) => b.data.codigo.includes('\\comandoDesconhecido{valor}')));
  assert.ok(fontes.some((b) => b.data.codigo.includes('\\widgetNovo{x}')));
  assert.ok(fontes.some((b) => b.data.codigo.includes('\\unknowncell{x}')));
  assert.ok(todos(r).some((b) => b.type === 'texto' && b.data.texto.includes('Texto')));
  assert.ok(r.diagnosticos.some((d) => /bloco b-2.*label\{sec:origem\}.*index\{entrada\}/.test(d.mensagem)));
});
test('entrada malformada e apresentação vazia falham explicitamente', () => {
  for (const s of ['', String.raw`\begin{frame}sem fim`])
    assert.ok(converterBeamer(s).diagnosticos.some((d) => d.nivel === 'erro'));
});
test('limite de arquivo conta bytes UTF-8, não unidades UTF-16', () => {
  const source = '\\begin{document}' + 'á'.repeat(2_500_100);
  assert.ok(source.length < 5_000_000);
  assert.ok(converterBeamer(source).diagnosticos.some((d) => d.mensagem.includes('5.000.000 bytes de texto UTF-8')));
});
test('fixture real Física: 16 slides, equações preservadas e round trip completo', () => {
  const source = readFileSync(
    new URL('../../test-fixtures/corpus-importacao/fisica-passo-a-passo/exercicios-fisica.tex', import.meta.url),
    'utf8',
  );
  const r = converterBeamer(source, { filename: 'fisica.tex' });
  valido(r);
  assert.equal(r.deck.slides.length, 16);
  assert.ok(todos(r).filter((b) => b.type === 'equacao').length >= 10);
  const round = abrir(paraNDJSON(r.deck));
  assert.deepEqual(
    round.deck.slides.map((s) => s.blocks),
    r.deck.slides.map((s) => s.blocks),
  );
});
const corpus = fileURLToPath(new URL('../../test-fixtures/corpus-importacao', import.meta.url));
function arquivos(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? arquivos(join(dir, e.name)) : [join(dir, e.name)],
  );
}
if (existsSync(corpus)) {
  const paths = arquivos(corpus);
  const tex = paths.filter(
    (p) =>
      p.endsWith('.tex') &&
      /\\(?:begin\{document\}|begin\{frame\})/.test(readFileSync(p, 'utf8')) &&
      !p.includes('/chapters/'),
  );
  for (const path of tex)
    test(`corpus antigo: ${relative(corpus, path)}`, () => {
      const dir = path.slice(0, path.lastIndexOf('/'));
      const files = Object.fromEntries(
        arquivos(dir)
          .filter((p) => /\.(tex|bib)$/.test(p))
          .map((p) => [relative(dir, p), readFileSync(p, 'utf8')]),
      );
      const r = converterBeamer(readFileSync(path, 'utf8'), { filename: path.split('/').at(-1), files });
      valido(r);
      assert.ok(r.deck.slides.length > 0);
      assert.equal(
        r.deck.slides.length,
        (readFileSync(path, 'utf8').match(/\\(?:begin\{frame\}|frame\s*\{)/g) || []).length || r.deck.slides.length,
      );
    });
}

test('matemática inline não sofre limpeza de texto e código não expande input/newcommand', () => {
  const r = converterBeamer(
    frame(
      String.raw`Leia \(\frac{1}{2}\) e $\textbf{x}$.\begin{verbatim}\input{ausente}\newcommand{\x}{corrompido}\end{verbatim}`,
    ),
  );
  valido(r);
  assert.match(todos(r).find((b) => b.type === 'texto').data.texto, /\\\(\\frac\{1\}\{2\}\\\)/);
  assert.match(todos(r).find((b) => b.type === 'texto').data.texto, /\\textbf\{x\}/);
  assert.match(todos(r).find((b) => b.type === 'codigo').data.codigo, /\\input\{ausente\}/);
});
test('origem aponta para arquivo incluído e linha da declaração do frame', () => {
  const r = converterBeamer(String.raw`\input{parts/a}`, {
    filename: 'main.tex',
    files: { 'parts/a.tex': '% comentário\n\\section{Teste}\n\\begin{frame}{Incluído}Texto\\end{frame}' },
  });
  valido(r);
  assert.deepEqual(r.deck.slides[0].origem, { arquivo: 'parts/a.tex', linha: 3 });
});

test('\\justifying não joga o parágrafo no fallback de fonte', () => {
  const r = converterBeamer(
    frame(String.raw`\justifying
Texto importante do slide.`),
  );
  valido(r);
  assert.equal(
    todos(r).some((b) => b.type === 'fonte'),
    false,
  );
  assert.match(todos(r).find((b) => b.type === 'texto').data.texto, /Texto importante do slide\./);
});
test('negrito que envolve matemática não deixa \\textbf cru no texto, lista ou tabela', () => {
  const r = converterBeamer(
    frame(
      String.raw`\textbf{1,5\(\times\)} mais\begin{itemize}\item curtos emitem \textbf{4,1\(\times\)} mais\end{itemize}\begin{tabular}{ll}\textbf{6 \(\to\) 4 equipes} & x \\ a & b\end{tabular}`,
    ),
  );
  valido(r);
  const todosTextos = JSON.stringify(
    todos(r)
      .filter((b) => b.type !== 'equacao')
      .map((b) => b.data),
  );
  assert.doesNotMatch(todosTextos, /textbf/);
  assert.match(todosTextos, /1,5\\\\\(\\\\times\\\\\)/);
});

test('multirow e multicolumn viram tabela achatada, com cabeçalho de duas linhas unido e aviso', () => {
  const r = converterBeamer(
    frame(
      String.raw`\begin{tabular}{|l|l|c|c|}\hline\multirow{2}{*}{\textbf{Turma}} & \multirow{2}{*}{\textbf{Disciplina}} & \multicolumn{2}{c|}{\textbf{Semestre}} \\ \cline{3-4} & & 1º & 2º \\ \hline \multirow{2}{*}{A} & Matemática & 87 & 91 \\ & Física & 74 & 78 \\ \hline\end{tabular}`,
    ),
  );
  valido(r);
  assert.equal(
    todos(r).some((b) => b.type === 'fonte'),
    false,
  );
  const t = todos(r).find((b) => b.type === 'tabela').data;
  assert.deepEqual(t.cabecalhos, ['Turma', 'Disciplina', 'Semestre 1º', 'Semestre 2º']);
  assert.deepEqual(t.linhas, [
    ['A', 'Matemática', '87', '91'],
    ['A', 'Física', '74', '78'],
  ]);
  assert.ok(r.diagnosticos.some((d) => /achatadas/.test(d.mensagem)));
});
test('multicolumn no rodapé da tabela completa a largura e mantém as colunas', () => {
  const r = converterBeamer(
    frame(
      String.raw`\begin{tabularx}{\textwidth}{l X r}\toprule Item & Descrição & Valor \\ \midrule a & b & 1 \\ \multicolumn{2}{l}{\textbf{Total}} & \textbf{1} \\ \bottomrule\end{tabularx}`,
    ),
  );
  valido(r);
  const t = todos(r).find((b) => b.type === 'tabela')?.data;
  assert.ok(t, 'virou tabela');
  assert.deepEqual(t.linhas.at(-1), ['Total', '', '1']);
});

test('\\date{\\today} vira a data da importação e a capa a mostra', () => {
  const r = converterBeamer(String.raw`\title{T}\author{Ana}\date{\today}\begin{frame}\titlepage\end{frame}`, {
    hoje: new Date('2026-11-16T12:00:00Z'),
  });
  valido(r);
  assert.equal(r.deck.metadados.data, '16 de novembro de 2026');
  assert.match(todos(r).find((b) => b.type === 'titulo').data.subtitulo, /16 de novembro de 2026/);
});

test('overlays viram conteúdo visível, sem fonte, com um aviso por slide', () => {
  const r = converterBeamer(
    frame(
      String.raw`\only<2>{Só no 2}\uncover<3->{Do 3 em diante}\begin{enumerate}[<+->]\item<1-> A\item B\end{enumerate}\begin{block}<2->{Título}Corpo\end{block}\textbf<2>{forte}`,
    ),
  );
  valido(r);
  assert.equal(
    todos(r).some((b) => b.type === 'fonte'),
    false,
  );
  const dump = JSON.stringify(todos(r).map((b) => b.data));
  for (const x of ['Só no 2', 'Do 3 em diante', 'Corpo', 'forte']) assert.match(dump, new RegExp(x));
  assert.equal(todos(r).find((b) => b.type === 'lista').data.itens.length, 2);
  assert.equal(r.diagnosticos.filter((d) => /overlay/i.test(d.mensagem)).length, 1);
});
test('desigualdade e \\only dentro de código não são tocados', () => {
  const r = converterBeamer(frame(String.raw`Se $x<y>z$ vale.\begin{verbatim}\only<2>{x}\end{verbatim}`));
  valido(r);
  assert.match(JSON.stringify(todos(r).map((b) => b.data)), /\\\\only<2>\{x\}/);
});
test('label em figure não vira bloco solto e \\ref mostra o número', () => {
  const r = converterBeamer(
    frame(
      String.raw`\begin{figure}\centering\includegraphics{a.png}\caption{L}\label{fig:a}\end{figure}Veja a Figura~\ref{fig:a} e \autoref{fig:a}.`,
    ),
  );
  valido(r);
  assert.equal(
    todos(r).some((b) => b.type === 'fonte'),
    false,
  );
  const txt = todos(r).find((b) => b.type === 'texto').data.texto;
  assert.match(txt, /Figura 1/);
  assert.doesNotMatch(txt, /fig:a/);
});
test('nota de rodapé não gruda no texto seguinte', () => {
  const r = converterBeamer(frame(String.raw`Texto\footnote{Nota.}seguinte`));
  valido(r);
  assert.match(todos(r).find((b) => b.type === 'texto').data.texto, /\(Nota\.\) seguinte/);
});
