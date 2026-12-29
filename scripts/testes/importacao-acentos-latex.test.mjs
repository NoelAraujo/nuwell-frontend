// MEMÓRIA: não remover este import. Use npm test -- scripts/importacao-acentos-latex.test.mjs;
// systemd-run limita toda a árvore a 4 GiB, sem swap. Ver docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { converterAcentosLatex } from '../../src/lib/importacao/beamer-texto.ts';
import { converterBeamer } from '../../src/lib/importacao/beamer.ts';

const blocos = (resultado) => resultado.deck.slides.flatMap((slide) => slide.blocks);

test('converte os comandos de acento do LaTeX para Unicode, com e sem chaves', () => {
  assert.equal(converterAcentosLatex(String.raw`Refer\^encias e Cita\c{c}\~oes`), 'Referências e Citações');
  assert.equal(converterAcentosLatex(String.raw`\'e \`a \^o \"u \~n \c c`), 'é à ô ü ñ ç');
  assert.equal(converterAcentosLatex(String.raw`\v{s} \u{g} \H{o} \r{a} \.{z} \={a}`), 'š ğ ő å ż ā');
  assert.equal(converterAcentosLatex(String.raw`\'{\i} \'\i \^\j`), 'í í ĵ');
  assert.equal(converterAcentosLatex(String.raw`\ss \o \O \ae \AE \oe \OE \l \L \aa \AA`), 'ß ø Ø æ Æ œ Œ ł Ł å Å');
  assert.equal(converterAcentosLatex(String.raw`\c c \v s \u g`), 'ç š ğ');
});

test('não confunde comandos que apenas começam com a letra do acento', () => {
  const cru = String.raw`\cite{x} \cos \vec{v} \rho \underline{a} \Huge`;
  assert.equal(converterAcentosLatex(cru), cru);
});

test('título, itens e parágrafos do Beamer chegam sem comandos de acento', () => {
  const resultado = converterBeamer(String.raw`\documentclass{beamer}
\title{Aula 10 - Figuras, Refer\^encias e Cita\c{c}\~oes}
\begin{document}
\begin{frame}{Compara\c{c}\~ao com duas refer\^encias}
A figura mostra a Terra no espa\c{c}o e a refer\^encia ao \'{\i}ndice.
\begin{itemize}
\item Ora\c{c}\~ao com a\c{c}\~ao e refer\^encia.
\end{itemize}
\end{frame}
\end{document}`);
  assert.equal(resultado.deck.titulo, 'Aula 10 - Figuras, Referências e Citações');
  const todos = blocos(resultado);
  assert.equal(
    todos.some((bloco) => bloco.type === 'fonte'),
    false,
    `acentos não podem gerar fallback: ${JSON.stringify(resultado.diagnosticos)}`,
  );
  const titulo = todos.find((bloco) => bloco.type === 'titulo');
  assert.equal(titulo.data.titulo, 'Comparação com duas referências');
  const textos = todos
    .filter((bloco) => bloco.type === 'texto')
    .map((bloco) => bloco.data.texto)
    .join('\n');
  assert.match(textos, /Terra no espaço e a referência ao índice/);
  const lista = todos.find((bloco) => bloco.type === 'lista');
  assert.deepEqual(
    lista.data.estrutura.map((item) => item.texto),
    ['Oração com ação e referência.'],
  );
  assert.doesNotMatch(JSON.stringify(todos), /\\[\^~'`]|\\c\{/);
});

test('matemática e ambientes de código preservam \\^ e \\" literais', () => {
  const resultado = converterBeamer(String.raw`\documentclass{beamer}
\begin{document}
\begin{frame}{Guarda}
Antes do código.
\begin{lstlisting}
printf("a\^b e \"c\"");
\end{lstlisting}
Depois $a\^b$ e \begin{equation}x\^y\end{equation} ficam intactos.
\end{frame}
\end{document}`);
  const todos = blocos(resultado);
  const codigo = todos.find((bloco) => bloco.type === 'codigo');
  assert.equal(codigo.data.codigo, String.raw`printf("a\^b e \"c\"");`);
  const textos = todos
    .filter((bloco) => bloco.type === 'texto')
    .map((bloco) => bloco.data.texto)
    .join('\n');
  assert.match(textos, /Depois \$a\\\^b\$/);
  const equacao = todos.find((bloco) => bloco.type === 'equacao');
  assert.match(equacao.data.latex, /x\\\^y/);
});
