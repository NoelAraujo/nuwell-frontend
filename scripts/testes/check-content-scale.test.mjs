// MEMÓRIA: não remover este import. Use npm test -- scripts/check-content-scale.test.mjs;
// systemd-run limita toda a árvore a 4 GiB, sem swap. Ver docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { findUnscaledFontSizes, scaleFontSizes } from '../checks/check-content-scale.mjs';

test('finds block font sizes in container units without the scale', () => {
  for (const css of [
    '.d-title h1{font-size:4.12cqw;line-height:1.08}',
    '.deck-slide[data-layout=split] .d-intro p{font-size:1.1cqw}',
    '.d-title.swapped-position h1{font-size:min(13cqw,18cqh);letter-spacing:-.035em}',
    '.d-equation p{position:absolute;font: .91cqw Heros,Arial,sans-serif}',
    '@container x (max-width:400px){.d-list h2{font-size:2cqw!important}}',
    '.deck-board{position:absolute;font-size:1.4cqw}',
  ])
    assert.equal(findUnscaledFontSizes(css).length, 1, css);
});

test('ignores slide chrome, UI and already scaled sizes', () => {
  for (const css of [
    '.deck-header{font-size:.85cqw}',
    '.deck-footer{font-size:.72cqw;color:#637365}',
    '.layout-goals button{font-size:11px}',
    '.d-title h1{font-size:calc(4.12cqw * var(--deck-content-scale, 1))}',
    '.d-quote cite{font-size:1em}',
  ])
    assert.deepEqual(findUnscaledFontSizes(css), [], css);
});

test('rewrites sizes, keeping !important, shorthand family and other declarations', () => {
  assert.equal(
    scaleFontSizes('.d-title h1{font-size:4.8cqw!important;line-height:1.2}'),
    '.d-title h1{font-size:calc(4.8cqw * var(--deck-content-scale, 1))!important;line-height:1.2}',
  );
  assert.equal(
    scaleFontSizes('.d-equation p{bottom:1cqw;font: .91cqw Heros,Arial}'),
    '.d-equation p{bottom:1cqw;font: calc(.91cqw * var(--deck-content-scale, 1)) Heros,Arial}',
  );
  assert.equal(
    scaleFontSizes('.deck-header{font-size:.85cqw}.d-x{font-size:min(5cqw,8cqh)}'),
    '.deck-header{font-size:.85cqw}.d-x{font-size:calc(min(5cqw,8cqh) * var(--deck-content-scale, 1))}',
  );
});
