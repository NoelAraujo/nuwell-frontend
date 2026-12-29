// MEMÓRIA: não remover este import. Use npm test -- scripts/figure-code.test.mjs;
// systemd-run limita toda a árvore a 4 GiB, sem swap. Ver docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { figureGeometry } from '../../src/lib/deck/figureGeometry.ts';
import {
  getCachedHighlightedCode,
  highlightCodeToHtml,
  loadHighlighter,
  normalizeHighlightLanguage,
} from '../../src/lib/deck/syntaxHighlighting.ts';

test('figura sem opções LaTeX preenche o maior quadro possível sem cortar nem distorcer', () => {
  const geometry = figureGeometry();
  assert.match(geometry.imageStyle, /width:100%/);
  assert.match(geometry.imageStyle, /height:100%/);
  assert.match(geometry.imageStyle, /object-fit:contain/);
});

test('opções LaTeX explícitas preservam dimensões, proporção, rotação e crop', () => {
  const geometry = figureGeometry(String.raw`width=0.7\linewidth,height=0.4\textheight,keepaspectratio,angle=8`);
  assert.match(geometry.imageStyle, /width:70%/);
  assert.match(geometry.imageStyle, /height:calc\(49cqw/);
  assert.match(geometry.imageStyle, /object-fit:contain/);
  assert.match(geometry.imageStyle, /rotate\(-8deg\)/);
  const cropped = figureGeometry(String.raw`trim={1 2 3 4},clip`);
  assert.deepEqual(cropped.trim, ['1pt', '2pt', '3pt', '4pt']);
});

test('usa highlight.js para realçar JavaScript sem alterar o código', async () => {
  const source = 'const total = 42; // ok';
  const html = await highlightCodeToHtml(source, 'js');
  assert.match(html, /class="hljs-keyword">const/);
  assert.match(html, /class="hljs-number">42/);
  assert.match(html, /class="hljs-comment">\/\/ ok/);
  assert.equal(html.replace(/<[^>]+>/g, ''), source);
});

test('highlight LaTeX commands, and load all reference languages locally', async () => {
  const source = String.raw`\includegraphics[width=\linewidth]{foto.png} % legenda`;
  const html = await highlightCodeToHtml(source, 'tex');
  assert.match(html, /hljs-keyword/);
  assert.match(html, /hljs-comment/);
  assert.equal(normalizeHighlightLanguage('language-tsx'), 'typescript');
  const hljs = await loadHighlighter();
  for (const language of [
    'bash',
    'c',
    'cpp',
    'css',
    'go',
    'ini',
    'java',
    'javascript',
    'json',
    'julia',
    'latex',
    'markdown',
    'plaintext',
    'python',
    'r',
    'ruby',
    'rust',
    'sql',
    'typescript',
    'xml',
    'yaml',
  ]) {
    assert.ok(hljs.getLanguage(language), `missing ${language}`);
  }
});

test('escapa código antes de devolver marcação highlight.js', async () => {
  const html = await highlightCodeToHtml('<img src=x onerror=alert(1)>', 'plaintext');
  assert.equal(html, '&lt;img src=x onerror=alert(1)&gt;');
});

test('carrega gramática sob demanda e popula cache síncrono para re-render sem espera', async () => {
  const snippet = 'def soma(a, b):\n    return a + b';
  assert.equal(getCachedHighlightedCode(snippet, 'Python'), null);
  const html = await highlightCodeToHtml(snippet, 'Python');
  assert.match(html, /hljs-keyword/);
  assert.equal(getCachedHighlightedCode(snippet, 'python'), html);
});
