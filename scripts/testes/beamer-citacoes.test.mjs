// MEMÓRIA: não remover este import. Use npm test -- scripts/beamer-citacoes.test.mjs;
// systemd-run limita toda a árvore a 4 GiB, sem swap. Ver docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { criarCitacoes } from '../../src/lib/importacao/beamer-citacoes.ts';
import { converterBeamer } from '../../src/lib/importacao/beamer.ts';
import { abrir, paraNDJSON } from '../../src/lib/deck/ndjson.ts';
const refs = new Map([
  [
    'ana',
    {
      fonte: '@book{ana,author={Ana Silva and Bob Souza},title={Texto & contexto},year={2024},publisher={Editora}}',
      texto: 'Ana Silva. Texto & contexto. 2024',
    },
  ],
]);
test('barra por slide deduplica chaves sem diferenciar caixa; mantém texto cru e autores', () => {
  const citations = criarCitacoes('', refs, () => {});
  citations.iniciarSlide();
  assert.equal(citations.substituir(String.raw`Veja \cite{ANA,ana}, \citep{ana}.`), 'Veja [1, 1], [1].');
  assert.deepEqual(citations.referenciasDoSlide(), [
    { chave: 'ana', rotulo: '1', texto: 'Ana Silva and Bob Souza. Texto & contexto. 2024. Editora' },
  ]);
  citations.iniciarSlide();
  assert.deepEqual(citations.referenciasDoSlide(), []);
});
test('autor-ano distingue citação textual e parentética e não escapa & duas vezes', () => {
  const citations = criarCitacoes(String.raw`\usepackage[authoryear]{natbib}`, refs, () => {});
  assert.equal(
    citations.substituir(
      String.raw`\citet{ana}; \citep{ana}; \citeauthor{ana}; \citeyear{ana}; \citeyearpar{ana}; \citealt{ana}`,
    ),
    'Silva & Souza (2024); (Silva & Souza, 2024); Silva & Souza; 2024; (2024); Silva & Souza, 2024',
  );
  assert.equal(citations.referenciasDoSlide()[0].rotulo, 'Silva & Souza, 2024');
});
test('estilo alphabetic usa sobrenome do primeiro autor, ordena por autor e separa múltiplas chaves com ponto e vírgula', () => {
  const multiRefs = new Map([
    ['zeta', { fonte: '@article{zeta,author={Zeta, Carlos and Alfa, Ana},title={Artigo Z},year={2021}}', texto: '' }],
    ['silva', { fonte: '@book{silva,author={Alice {Silva} and Bob Jones},title={Livro S},year={2018}}', texto: '' }],
    ['silva2', { fonte: '@book{silva2,author={Silva, Alice},title={Outro Livro},year={2018}}', texto: '' }],
    ['semAutor', { fonte: '@misc{semAutor,title={Sem Autor},year={2020}}', texto: '' }],
  ]);
  const citations = criarCitacoes(
    String.raw`\bibliographystyle{alpha}\cite{zeta,silva,silva2,semAutor}`,
    multiRefs,
    () => {},
  );
  citations.iniciarSlide();
  assert.equal(citations.substituir(String.raw`\cite*{silva,silva2,zeta,semAutor}`), '[Sil18; Sil18a; Zet21; Ref]');
});
test('referência não encontrada recebe diagnóstico e rodapé; nocite wildcard não cria referência falsa', () => {
  const warnings = [];
  const citations = criarCitacoes('', refs, (message) => warnings.push(message));
  assert.equal(citations.substituir(String.raw`\nocite{*}\cite{ausente}`), '[1]');
  assert.equal(citations.referenciasDoSlide()[0].ausente, true);
  assert.equal(warnings.length, 1);
});
test('citações importadas persistem por slide e voltam após abrir NDJSON', () => {
  const result = converterBeamer(
    String.raw`\begin{frame}{A}Veja \cite{ana}. \citep{ANA}.\end{frame}\begin{frame}{B}Sem citação\end{frame}`,
    { files: { 'refs.bib': refs.get('ana').fonte } },
  );
  const reopened = abrir(paraNDJSON(result.deck));
  assert.equal(reopened.ok, true, reopened.erro);
  assert.equal(reopened.deck.slides[0].referencias.length, 1);
  assert.match(reopened.deck.slides[0].referencias[0].texto, /Texto & contexto/);
  assert.equal(reopened.deck.slides[1].referencias?.length ?? 0, 0);
});

test('mudanças nas referências sincronizam por operação incremental e rejeitam dados inválidos', async () => {
  const { diferenciarDecks, transacao } = await import('../../src/lib/deck/operacoes.ts');
  const before = converterBeamer(String.raw`\begin{frame}{A}Texto\end{frame}`).deck;
  const after = structuredClone(before);
  after.slides[0].referencias = [{ chave: 'ana', rotulo: '1', texto: 'Ana. Livro. 2024' }];
  const synced = transacao(before, diferenciarDecks(before, after));
  assert.equal(synced.ok, true, synced.erro);
  assert.deepEqual(synced.deck.slides[0].referencias, after.slides[0].referencias);
  const invalid = transacao(before, [{ op: 'set', s: 's0000001', d: { referencias: [{ texto: 42 }] } }]);
  assert.equal(invalid.ok, false);
  assert.match(invalid.erro, /referências inválidas/);
});
