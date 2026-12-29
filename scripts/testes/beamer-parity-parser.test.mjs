// MEMÓRIA: não remover este import. Use npm test -- scripts/beamer-parity-parser.test.mjs;
// systemd-run limita toda a árvore a 4 GiB, sem swap. Ver docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { converterBeamer } from '../../src/lib/importacao/beamer.ts';

const frame = (body) =>
  String.raw`\documentclass{beamer}\begin{document}\begin{frame}{Teste}` + body + String.raw`\end{frame}\end{document}`;
const blocks = (result) => result.deck.slides.flatMap((slide) => slide.blocks);

test('listas preservam níveis aninhados e rótulos customizados em árvore', () => {
  const result = converterBeamer(
    frame(
      String.raw`\begin{itemize}\item[★] Raiz\begin{enumerate}\item[2a] Filho A\item Filho B\end{enumerate}\item Outra raiz\end{itemize}`,
    ),
  );
  const list = blocks(result).find((block) => block.type === 'lista');
  assert.ok(list, JSON.stringify(result.diagnosticos));
  assert.deepEqual(list.data.estrutura, [
    {
      texto: 'Raiz',
      rotulo: '★',
      ordenadaFilhos: true,
      filhos: [{ texto: 'Filho A', rotulo: '2a' }, { texto: 'Filho B' }],
    },
    { texto: 'Outra raiz' },
  ]);
  assert.equal(
    blocks(result).some((block) => block.type === 'fonte'),
    false,
  );
});

test('enumerate e description mantêm ordenação e rótulos sem fallback', () => {
  const result = converterBeamer(
    frame(
      String.raw`\begin{enumerate}\item[IV.] Quarto\end{enumerate}\begin{description}\item[Termo] Definição\end{description}`,
    ),
  );
  const lists = blocks(result).filter((block) => block.type === 'lista');
  assert.equal(lists.length, 2);
  assert.equal(lists[0].data.ordenada, true);
  assert.equal(lists[0].data.estrutura[0].rotulo, 'IV.');
  assert.equal(lists[1].data.estrutura[0].rotulo, 'Termo');
});

test('exampleblock guarda prosa e equação matricial na ordem original', () => {
  const result = converterBeamer(
    frame(
      String.raw`\begin{exampleblock}{Matriz}Antes $$T=\begin{bmatrix}1&0\\0&1\end{bmatrix}$$ Depois\end{exampleblock}`,
    ),
  );
  const box = blocks(result).find((block) => block.type === 'caixa');
  assert.ok(box, JSON.stringify(result.diagnosticos));
  assert.equal(box.data.estilo, 'exemplo');
  assert.deepEqual(box.data.conteudo, [
    { tipo: 'texto', texto: 'Antes' },
    { tipo: 'equacao', latex: String.raw`T=\begin{bmatrix}1&0\\0&1\end{bmatrix}` },
    { tipo: 'texto', texto: 'Depois' },
  ]);
  assert.equal(
    blocks(result).some((block) => block.type === 'fonte'),
    false,
  );
});

test('ambiente customizado puro com nome local conserva semântica de exampleblock', () => {
  const source =
    String.raw`\newenvironment{meuexemplo}{\begin{exampleblock}{Demonstração}}{\end{exampleblock}}` +
    frame(String.raw`\begin{meuexemplo}Texto de exemplo\end{meuexemplo}`);
  const result = converterBeamer(source);
  const box = blocks(result).find((block) => block.type === 'caixa');
  assert.ok(box, JSON.stringify(result.diagnosticos));
  assert.equal(box.data.titulo, 'Demonstração');
  assert.equal(box.data.estilo, 'exemplo');
  assert.equal(box.data.texto, 'Texto de exemplo');
});

test('listas dentro de exampleblock permanecem como conteúdo estruturado', () => {
  const result = converterBeamer(
    frame(
      String.raw`\begin{exampleblock}{Passos}\begin{enumerate}\item Primeiro\item Segundo\end{enumerate}\end{exampleblock}`,
    ),
  );
  const box = blocks(result).find((block) => block.type === 'caixa');
  assert.ok(box, JSON.stringify(result.diagnosticos));
  assert.deepEqual(box.data.conteudo, [
    { tipo: 'lista', ordenada: true, estrutura: [{ texto: 'Primeiro' }, { texto: 'Segundo' }] },
  ]);
});

test('lstlisting sem opção usa a linguagem declarada globalmente em lstset', () => {
  const result = converterBeamer(
    String.raw`\lstset{language=Python}\begin{frame}{Código}\begin{lstlisting}print('ok')\end{lstlisting}\end{frame}`,
  );
  assert.equal(blocks(result).find((block) => block.type === 'codigo')?.data.linguagem, 'Python');
});

test('citações associam referências estruturadas ao slide e preservam texto legível', () => {
  const result = converterBeamer(frame(String.raw`Consulte \citep{ana}.`), {
    files: { 'refs.bib': '@book{ana, author={Ana Silva}, title={Livro}, year={2024}}' },
  });
  const slide = result.deck.slides[0];
  assert.equal(slide.blocks.find((block) => block.type === 'texto')?.data.texto, 'Consulte [1].');
  assert.deepEqual(
    slide.referencias?.map(({ chave, rotulo, texto }) => ({ chave, rotulo, texto })),
    [{ chave: 'ana', rotulo: '1', texto: 'Ana Silva. Livro. 2024' }],
  );
});

test('listas com 3+ níveis aninhados, opções iniciais e comandos inline (alert, textcolor, textsubscript, href, url, footnote) não geram falso positivo \\end nem caem em fonte', () => {
  const result = converterBeamer(
    frame(String.raw`\begin{itemize}
    \small\setlength{\itemsep}{4pt}
    \item[\textbf{N1}] Item com \alert{destaque}, \textcolor{blue}{\textbf{aninhado}}, CO\textsubscript{2}, $10^3$\textsuperscript{m} e \href{https://nuwell.app}{portal}
    \begin{enumerate}[(a)]
      \item Nível 2 com \url{https://nuwell.app/docs?a=1&b=2#sec_1} e \footnote{nota interna}
      \begin{itemize}
        \item Nível 3 com \colorbox{yellow}{marca} e \beamergotobutton{Avançar}
      \end{itemize}
    \end{enumerate}
  \end{itemize}`),
  );
  assert.equal(
    blocks(result).some((block) => block.type === 'fonte'),
    false,
    JSON.stringify(result.diagnosticos),
  );
  const list = blocks(result).find((block) => block.type === 'lista');
  assert.ok(list);
  assert.equal(list.data.estrutura[0].rotulo, 'N1');
  assert.match(list.data.estrutura[0].texto, /destaque/);
  assert.match(list.data.estrutura[0].texto, /aninhado/);
  assert.match(list.data.estrutura[0].texto, /CO2/);
  assert.match(list.data.estrutura[0].texto, /portal \(https:\/\/nuwell\.app\)/);
  assert.equal(list.data.estrutura[0].ordenadaFilhos, true);
  const nivel2 = list.data.estrutura[0].filhos[0];
  assert.match(nivel2.texto, /https:\/\/nuwell\.app\/docs\?a=1&b=2#sec_1/);
  assert.match(nivel2.texto, /\(nota interna\)/);
  const nivel3 = nivel2.filhos[0];
  assert.match(nivel3.texto, /marca/);
  assert.match(nivel3.texto, /Avançar/);
});

test('comando desconhecido em sublista aninhada preserva a lista inteira como fonte com aviso', () => {
  const result = converterBeamer(
    frame(
      String.raw`\begin{itemize}\item Nível 1\begin{itemize}\item Subitem \macroInexistente{x}\end{itemize}\end{itemize}`,
    ),
  );
  const fonte = blocks(result).find((block) => block.type === 'fonte');
  assert.ok(fonte);
  assert.ok(result.diagnosticos.some((d) => d.mensagem.includes('\\macroInexistente')));
});

test('caixas suportam ambientes equation/align, listas multinível, wrappers center/quote e ambientes theorem/example/definition', () => {
  const result = converterBeamer(
    frame(String.raw`
    \begin{block}{Equação numerada e lista aninhada}
      Introdução com \alert{ênfase}
      \begin{equation}
        E = mc^2
      \end{equation}
      \begin{itemize}
        \item Passo 1
        \begin{enumerate}
          \item Subpasso 1.1
        \end{enumerate}
      \end{itemize}
    \end{block}
    \begin{theorem}[Pitágoras]
      \begin{center}
        $$a^2 + b^2 = c^2$$
      \end{center}
    \end{theorem}
    \begin{example}[Caso base]
      Resultado imediato.
    \end{example}
  `),
  );
  assert.equal(
    blocks(result).some((block) => block.type === 'fonte'),
    false,
    JSON.stringify(result.diagnosticos),
  );
  const caixas = blocks(result).filter((block) => block.type === 'caixa');
  assert.equal(caixas.length, 3);
  assert.deepEqual(
    caixas[0].data.conteudo.map((p) => p.tipo),
    ['texto', 'equacao', 'lista'],
  );
  assert.equal(caixas[0].data.conteudo[1].latex, 'E = mc^2');
  assert.equal(caixas[0].data.conteudo[2].estrutura[0].filhos[0].texto, 'Subpasso 1.1');
  assert.equal(caixas[1].data.titulo, 'Teorema (Pitágoras)');
  assert.equal(caixas[1].data.conteudo[0].tipo, 'equacao');
  assert.equal(caixas[2].data.titulo, 'Exemplo (Caso base)');
  assert.equal(caixas[2].data.estilo, 'exemplo');
});

test('textbackslash com chaves escapadas em títulos e no corpo, seletores usebeamer e notas do apresentador seguem paridade do backend', () => {
  const source = String.raw`
    \documentclass{beamer}
    \title{Demo}
    \subtitle{Subtítulo com \texttt{\textbackslash input}}
    \author{Equipe}
    \institute{Universidade X \hfill \includegraphics{logo.png} \begin{figure}\centering\includegraphics{marca.pdf}\end{figure} Programa Y}
    \date{\today}
    \begin{document}
    \begin{frame}\titlepage\end{frame}
    \begin{frame}{Sintaxe 2: Com \textbackslash text\{Max \} e \textbackslash text\{sujeito a\}}{Subtítulo do frame}
      {\usebeamerfont{title}\usebeamercolor[fg]{title}\bfseries Teoria dos Grafos e Emissões de CO\textsubscript{2}\par}
      Antes \note{segredo do apresentador} Depois
    \end{frame}
    \end{document}
  `;
  const result = converterBeamer(source, { hoje: new Date('2026-11-16T12:00:00Z') });
  assert.equal(result.deck.metadados.instituicao, 'Universidade X Programa Y');
  assert.equal(result.deck.metadados.data, '16 de novembro de 2026');
  const capa = result.deck.slides[0].blocks.find((b) => b.type === 'titulo');
  assert.match(capa.data.subtitulo, /Subtítulo com \\input/);
  const slide2 = result.deck.slides[1];
  const titulo2 = slide2.blocks.find((b) => b.type === 'titulo');
  assert.equal(titulo2.data.titulo, String.raw`Sintaxe 2: Com \text{Max } e \text{sujeito a}`);
  assert.equal(titulo2.data.subtitulo, 'Subtítulo do frame');
  const texto2 = slide2.blocks.find((b) => b.type === 'texto');
  assert.match(texto2.data.texto, /Teoria dos Grafos e Emissões de CO2/);
  assert.ok(!texto2.data.texto.includes('title[fg]'));
  assert.ok(!texto2.data.texto.includes('segredo'));
  assert.ok(result.diagnosticos.some((d) => d.mensagem.includes('\\note')));
});

test('tabelas com >{\\bfseries}, p{width}, !{\\vrule}, rowcolor, cellcolor, checkmark e tabularx sem mesclagem viram tabela editável', () => {
  const result = converterBeamer(
    frame(String.raw`
    \begin{tabular}{!{\color{teal}\vrule width 2pt} >{\bfseries}l >{\centering\arraybackslash\columncolor{success}}p{1cm} r}
      \noalign{\hrule height 2pt}
      \rowcolor{header}\color{white}\textbf{Item} & \textbf{Status} & \textbf{Valor} \\
      \cellcolor{rowodd} A & \checkmark & R\$\,100 \\
    \end{tabular}
    \begin{tabularx}{\textwidth}{l X r}
      \toprule
      Código & Descrição & Preço \\
      \midrule
      01 & Módulo base & 50 \\
      \bottomrule
    \end{tabularx}
  `),
  );
  const tabelas = blocks(result).filter((b) => b.type === 'tabela');
  assert.equal(tabelas.length, 2, JSON.stringify(result.diagnosticos));
  assert.deepEqual(tabelas[0].data.cabecalhos, ['Item', 'Status', 'Valor']);
  assert.deepEqual(tabelas[0].data.linhas, [['A', '✓', 'R$ 100']]);
  assert.deepEqual(tabelas[1].data.cabecalhos, ['Código', 'Descrição', 'Preço']);
  assert.deepEqual(tabelas[1].data.linhas, [['01', 'Módulo base', '50']]);
});

test('colunas com opção [T] em column, minipages lado a lado, quote, tableofcontents e axis/tikz inline são convertidos em blocos nativos', () => {
  const source = String.raw`
    \documentclass{beamer}
    \usepackage{pgfplots}
    \usepgfplotslibrary{polar}
    \begin{document}
    \subsection{Prévia}
    \section{Introdução}
    \subsection{Motivação}
    \begin{frame}{Sumário}
      \tableofcontents
    \end{frame}
    \begin{frame}{Layout e Mídia}
      \begin{minipage}{0.4\textwidth}
        \begin{quote}Citação em minipage.\end{quote}
      \end{minipage}\hfill
      \begin{minipage}{0.6\textwidth}
        \begin{axis}[width=5cm]\addplot {x^2};\end{axis}
      \end{minipage}
    \end{frame}
    \end{document}
  `;
  const result = converterBeamer(source);
  assert.equal(
    blocks(result).some((b) => b.type === 'fonte'),
    false,
    JSON.stringify(result.diagnosticos),
  );
  const toc = result.deck.slides[0].blocks.find((b) => b.type === 'lista');
  assert.deepEqual(toc.data.estrutura, [
    { texto: 'Tópicos', filhos: [{ texto: 'Prévia' }] },
    { texto: 'Introdução', filhos: [{ texto: 'Motivação' }] },
  ]);
  const slide2 = result.deck.slides[1];
  assert.deepEqual(slide2.grid.colunas, [0.4, 0.6]);
  assert.equal(slide2.blocks.find((b) => b.type === 'citacao')?.data.texto, 'Citação em minipage.');
  const fig = slide2.blocks.find((b) => b.type === 'figura');
  assert.match(fig.data.tikz, /\\usepgfplotslibrary\{polar\}/);
  assert.match(fig.data.tikz, /\\begin\{axis\}/);
});
