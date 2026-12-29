// MEMÓRIA: não remover este import. Use npm test -- scripts/suspeitas-importacao.test.mjs;
// systemd-run limita toda a árvore a 4 GiB, sem swap. Ver docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
// Suspeitas do pente fino: importação Beamer/TikZ.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { converterBeamer } from '../../src/lib/importacao/beamer.ts';
import { criarCitacoes } from '../../src/lib/importacao/beamer-citacoes.ts';
import { prepareTikzSource } from '../../src/lib/tikz/source.ts';

const frame = (body) =>
  String.raw`\documentclass{beamer}\title{T}\begin{document}\begin{frame}{Tit}${body}\end{frame}\end{document}`;
const textos = (r) => JSON.stringify(r.deck.slides.flatMap((s) => s.blocks).map((b) => b.data));

test('minipage com opcional [t] e sem largura não vaza o opcional como texto', () => {
  const r = converterBeamer(frame(String.raw`\begin{minipage}[t]{0.5\textwidth}Olá mundo\end{minipage}`));
  assert.doesNotMatch(textos(r), /\[t\]/);
  const r2 = converterBeamer(frame(String.raw`\begin{minipage}[t]Olá mundo\end{minipage}`));
  assert.doesNotMatch(textos(r2), /\[t\]/);
});

test('% duplicado e \\\\% (comentário após quebra de linha)', () => {
  const r = converterBeamer(frame('Taxa 100\\%% comentário\n\nOutra linha\\\\% comentário oculto\nfim'));
  const t = textos(r);
  assert.match(t, /100%/);
  assert.doesNotMatch(t, /comentário oculto/);
  const r2 = converterBeamer(frame('Total 100%% resto do comentario\n\nfim'));
  assert.doesNotMatch(textos(r2), /resto do comentario/);
  assert.match(textos(r2), /Total 100/);
});

test('% logo após % (100%%) mantém o primeiro como texto? LaTeX: o primeiro % já comenta', () => {
  const r = converterBeamer(frame('A 100%% x\n\nB'));
  assert.doesNotMatch(textos(r), /\bx\b/);
});

test('camposBib: chave sem fechamento não perde o último caractere', () => {
  const refs = new Map([['k', { fonte: '@book{k,\n title = {Livro Grande', texto: '' }]]);
  const c = criarCitacoes('\\cite{k}', refs, () => {});
  c.iniciarSlide();
  c.substituir('\\cite{k}');
  assert.match(c.referenciasDoSlide()[0].texto, /Livro Grande/);
});

test('camposBib: aspas e valor sem delimitador', () => {
  const refs = new Map([
    ['k', { fonte: '@book{k,\n title = "Um titulo, com = igual", year = 2020,\n author = {A, B}}', texto: '' }],
  ]);
  const c = criarCitacoes('\\cite{k}', refs, () => {});
  c.iniciarSlide();
  c.substituir('\\cite{k}');
  const t = c.referenciasDoSlide()[0].texto;
  assert.match(t, /Um titulo, com = igual/);
  assert.match(t, /2020/);
});

test('tikz/source: \\usetikzlibrary comentado não é aplicado', () => {
  const p = prepareTikzSource(
    '% \\usetikzlibrary{decorations}\n\\begin{tikzpicture}\\draw (0,0)--(1,1);\\end{tikzpicture}',
  );
  assert.deepEqual(p.libraries, []);
  const q = prepareTikzSource('% \\usepackage{circuitikz}\n\\begin{tikzpicture}\\draw (0,0)--(1,1);\\end{tikzpicture}');
  assert.deepEqual(q.packages, []);
});

test('tikz/compiler: nova tentativa depois de falha de carga do runtime não pendura', async (t) => {
  // compiler.ts usa import.meta.env: copia para uma pasta temporária com a constante resolvida.
  const { mkdtempSync, readFileSync, rmSync, writeFileSync } = await import('node:fs');
  const { tmpdir } = await import('node:os');
  const dir = mkdtempSync(`${tmpdir()}/tikz-`);
  const base = new URL('../../src/lib/tikz/', import.meta.url);
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  writeFileSync(
    `${dir}/compiler.ts`,
    readFileSync(new URL('compiler.ts', base), 'utf8')
      .replace('import.meta.env.BASE_URL', "'/'")
      .replace("'./source'", "'./source.ts'")
      .replace(/from '([.][^']+)'/g, (_, caminho) => `from '${new URL(caminho, base).href}'`),
  );
  // DOM falso mínimo: <script> só dispara load/error quando o teste manda.
  const scripts = [];
  const mk = (tag) => {
    const ls = {};
    const el = {
      tag,
      dataset: {},
      style: {},
      remove() {
        const i = scripts.indexOf(el);
        if (i >= 0) scripts.splice(i, 1);
      },
      addEventListener(t, f) {
        (ls[t] ??= []).push(f);
      },
      fire(t) {
        if (el.disparou) return;
        el.disparou = true;
        (ls[t] ?? []).splice(0).forEach((f) => f());
        if (t === 'load') el.onload?.();
        if (t === 'error') el.onerror?.();
      },
      append(c) {
        if (c.tag === 'script') scripts.push(c);
      },
    };
    return el;
  };
  globalThis.window = globalThis;
  globalThis.document = {
    head: {
      append(c) {
        if (c.tag === 'script') scripts.push(c);
      },
    },
    body: mk('body'),
    querySelector(sel) {
      const m = /src="([^"]+)"/.exec(sel);
      return scripts.find((s) => s.src === m?.[1]) ?? null;
    },
    createElement: mk,
    addEventListener() {},
    removeEventListener() {},
  };
  const { compileTikz } = await import(`${dir}/compiler.ts`);
  const p1 = compileTikz('\\draw (0,0)--(1,1);');
  await new Promise((r) => setTimeout(r, 20));
  scripts[0].fire('error');
  await assert.rejects(p1, /carregar/);
  // segunda tentativa: um <script> que já disparou nunca dispara de novo (como no navegador)
  const p2 = compileTikz('\\draw (0,0)--(2,2);');
  await new Promise((r) => setTimeout(r, 20));
  for (const s of [...scripts]) s.fire('error');
  const resultado = await Promise.race([
    p2.then(
      () => 'ok',
      (e) => `rejeitou:${e.message}`,
    ),
    new Promise((r) => setTimeout(() => r('PENDURADO'), 300)),
  ]);
  assert.match(resultado, /rejeitou/, 'a segunda tentativa tem de reagir ao novo <script>, não pendurar');
});
