/** Auditoria comportamental: casos derivados dos testes legados contra o NOVO conversor.
 * Não altera código de produção. Não pertence à suíte verde padrão: lacunas saem com código 1.
 * --gravar atualiza a evidência em docs/evidencias/paridade-beamer-testes.json.
 */
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { converterBeamer } from '../../src/lib/importacao/beamer.ts';
const wrap = (body) =>
  String.raw`\documentclass{beamer}\begin{document}\begin{frame}{Teste}` + body + String.raw`\end{frame}\end{document}`;
const blocks = (result) => result.deck.slides.flatMap((s) => s.blocks);
const legacy = '../nuwell-backend/src/tests/';
const cases = [];
function add(id, arquivo, teste, body, verify, extra = {}) {
  cases.push({ id, origem: legacy + arquivo, testeLegado: teste, input: body, verify, extra });
}
add(
  'literal-barra',
  'beamer-text-cleanup.spec.js',
  'keeps literal LaTeX syntax written with \\textbackslash and escaped braces',
  String.raw`Sintaxe 2: Com \textbackslash text\{Max \} e \textbackslash text\{sujeito a\}`,
  (result) => {
    const text = blocks(result)
      .filter((b) => b.type === 'texto')
      .map((b) => b.data.texto)
      .join('\n');
    assert.equal(text, String.raw`Sintaxe 2: Com \text{Max } e \text{sujeito a}`);
    assert.equal(
      blocks(result).some((b) => b.type === 'fonte'),
      false,
    );
  },
);
add(
  'literal-lista',
  'beamer-text-cleanup.spec.js',
  'emits a code span for \\texttt{\\textbackslash ...} and keeps the backslash',
  String.raw`\begin{itemize}\item Use \texttt{\textbackslash input}.\end{itemize}`,
  (result) => {
    const list = blocks(result).find((b) => b.type === 'lista');
    assert.ok(list, 'Lista deveria continuar editável.');
    assert.equal(list.data.itens[0], String.raw`Use \input.`);
  },
);
add(
  'percentual-lista',
  'beamer-server-parser.spec.js',
  'preserva \\% no meio da frase mesmo quando a linha do item quebra',
  String.raw`\begin{itemize}\item respondem por \textbf{50\%} da malha: 555,1 t de
1.101,0 t.\end{itemize}`,
  (result) => {
    const list = blocks(result).find((b) => b.type === 'lista');
    assert.ok(list);
    assert.match(list.data.itens[0], /50%.*da malha: 555,1 t de/);
    assert.match(list.data.itens[0], /1\.101,0 t\./);
  },
);
add(
  'decoradores-tabular',
  'beamer-tabular.spec.js',
  'strips border bars, whitespace and @{} / !{} decorators',
  String.raw`\begin{tabular}{@{}lll@{}}Ano & Marco & Observação\\2006 & Álbum & Início\\\end{tabular}`,
  (result) => {
    const table = blocks(result).find((b) => b.type === 'tabela');
    assert.ok(table, 'Tabela simples deveria ser nativa.');
    assert.deepEqual(table.data.cabecalhos, ['Ano', 'Marco', 'Observação']);
    assert.deepEqual(table.data.linhas, [['2006', 'Álbum', 'Início']]);
  },
);
add(
  'taylor-booktabs-tabular',
  'beamer-tabular.spec.js',
  'strips @{} decorators and booktabs rules while retaining table cell text',
  String.raw`\begin{tabular}{@{}lll@{}}
    \toprule
    Ano & Marco & Observação \\
    \midrule
    2006 & Álbum de estreia & Início da carreira mainstream \\
    2014 & \textit{1989} & Transição pop consolidada \\
    2020 & \textit{folklore/evermore} & Fase de narrativa intimista \\
    2023+ & Eras Tour & Impacto global em escala massiva \\
    \bottomrule
  \end{tabular}`,
  (result) => {
    const table = blocks(result).find((b) => b.type === 'tabela');
    assert.ok(table, 'Tabela Taylor deveria ser nativa.');
    assert.deepEqual(table.data.cabecalhos, ['Ano', 'Marco', 'Observação']);
    assert.deepEqual(table.data.linhas, [
      ['2006', 'Álbum de estreia', 'Início da carreira mainstream'],
      ['2014', '1989', 'Transição pop consolidada'],
      ['2020', 'folklore/evermore', 'Fase de narrativa intimista'],
      ['2023+', 'Eras Tour', 'Impacto global em escala massiva'],
    ]);
    assert.equal(
      blocks(result).some((b) => b.type === 'fonte'),
      false,
    );
  },
);
add(
  'colunas-matematica',
  'beamer-server-parser.spec.js',
  'mantém as colunas lado a lado (md-columns) mesmo com matemática',
  String.raw`\begin{columns}[T]\begin{column}{0.45\linewidth}\includegraphics{img/x.png}\end{column}\begin{column}{0.55\linewidth}Ciclo $C_{10}$ mais duas cordas.\end{column}\end{columns}`,
  (result) => {
    const slide = result.deck.slides[0];
    assert.deepEqual(slide.grid.colunas, [0.45, 0.55]);
    assert.equal(slide.blocks.filter((b) => b.type === 'figura').length, 1);
    assert.ok(slide.blocks.some((b) => b.type === 'texto' && b.data.texto.includes('$C_{10}$')));
  },
);
add(
  'quebra-versus-matematica',
  'latex-math.spec.js',
  'normalizes \\\\[4pt] to a bare \\\\ inside aligned; extensão da fronteira para texto/figura',
  String.raw`Foto\\[4pt]\includegraphics{foto.png}`,
  (result) => {
    assert.equal(
      blocks(result).filter((b) => b.type === 'figura').length,
      1,
      'A quebra de linha não deve consumir a figura.',
    );
    assert.ok(!result.diagnosticos.some((d) => d.mensagem.includes('Equação sem fechamento')));
  },
);
add(
  'equacao-display',
  'latex-math.spec.js',
  'protects \\[...\\] display math',
  String.raw`Text \[\int_0^\infty e^{-x^2} dx\] more text`,
  (result) => {
    const equation = blocks(result).find((b) => b.type === 'equacao');
    assert.ok(equation);
    assert.equal(equation.data.latex, String.raw`\int_0^\infty e^{-x^2} dx`);
    assert.equal(blocks(result).filter((b) => b.type === 'texto').length, 2);
  },
);
add(
  'equacao-alinhada',
  'latex-math.spec.js',
  'protects \\begin{align}...\\end{align}',
  String.raw`\begin{align}a &= b \\ c &= d\end{align}`,
  (result) => {
    const equation = blocks(result).find((b) => b.type === 'equacao');
    assert.ok(equation);
    assert.match(equation.data.latex, /a &= b/);
    assert.match(equation.data.latex, /c &= d/);
    assert.equal(
      blocks(result).some((b) => b.type === 'fonte'),
      false,
    );
  },
);
add(
  'matriz-caixa',
  'latex-math.spec.js',
  'proteção de ambientes matemáticos, aplicada à composição block/$$ usada no ZIP',
  String.raw`\begin{exampleblock}{Matriz}$$T=\begin{bmatrix}1&0\\0&1\end{bmatrix}$$\end{exampleblock}`,
  (result) => {
    const box = blocks(result).find((b) => b.type === 'caixa');
    assert.ok(box, 'Caixa matemática não deveria virar fonte.');
    assert.match(box.data.texto, /\\begin\{bmatrix\}/);
    assert.equal(
      blocks(result).some((b) => b.type === 'fonte'),
      false,
    );
  },
);
add(
  'inclusao-recursiva',
  'beamer-macros.spec.js',
  'recursively resolves nested input directives through the resolver callback',
  String.raw`\input{parts/a}`,
  (result) => {
    assert.equal(result.deck.slides.length, 1);
    assert.ok(blocks(result).some((b) => b.type === 'texto' && b.data.texto === 'Incluído'));
    assert.equal(
      result.diagnosticos.some((d) => d.nivel === 'erro'),
      false,
    );
  },
  { raw: true, files: { 'parts/a.tex': String.raw`\input{b}`, 'parts/b.tex': wrap('Incluído') } },
);
add(
  'overlay-only',
  'beamer-text-cleanup.spec.js',
  'renders overlay-only fragments and strips speaker notes',
  String.raw`Antes \only<2>{Agora} \note{segredo} Depois`,
  (result) => {
    assert.equal(
      blocks(result).some((b) => b.type === 'fonte'),
      false,
      'Semântica de overlay ainda não tem representação nativa.',
    );
  },
);
const results = [];
for (const entry of cases) {
  const source = entry.extra.raw ? entry.input : wrap(entry.input);
  let result;
  try {
    result = converterBeamer(source, { filename: 'main.tex', files: entry.extra.files ?? {} });
    entry.verify(result);
    results.push({
      id: entry.id,
      origem: entry.origem,
      testeLegado: entry.testeLegado,
      entrada: source,
      status: 'PASS',
      tipos: blocks(result).map((b) => b.type),
    });
  } catch (error) {
    results.push({
      id: entry.id,
      origem: entry.origem,
      testeLegado: entry.testeLegado,
      entrada: source,
      status: 'FAIL',
      motivo: error.message.split('\n').slice(0, 3).join(' '),
      tipos: result ? blocks(result).map((b) => b.type) : [],
      diagnosticos: result?.diagnosticos ?? [],
    });
  }
}
const report = {
  data: new Date().toISOString(),
  node: process.version,
  metodo:
    'Casos adaptados para o conversor atual (Block/Grade), sem exigir HTML/Markdown idêntico. Alguns casos combinam o comportamento legado com a composição do ZIP; o título explicita essas extensões. Não executa renderizadores nem prova geometria/TikZ.',
  total: results.length,
  pass: results.filter((r) => r.status === 'PASS').length,
  fail: results.filter((r) => r.status === 'FAIL').length,
  casos: results,
};
console.log(JSON.stringify(report, null, 2));
if (process.argv.includes('--gravar')) {
  await mkdir('docs/evidencias', { recursive: true });
  await writeFile('docs/evidencias/paridade-beamer-testes.json', JSON.stringify(report, null, 2) + '\n');
}
if (report.fail) process.exitCode = 1;
