// MEMÓRIA: não remover este import. Use npm test -- scripts/check-layers.test.mjs;
// systemd-run limita toda a árvore a 4 GiB, sem swap. Ver docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { findLayerViolations } from '../checks/check-layers.mjs';

test('rejects numeric CSS, inline styles, JS assignments and duplicated tokens', () => {
  for (const source of [
    '.menu { z-index: 999; }',
    '<div style="z-index:20">',
    'element.style.zIndex = "11000";',
    'const style = { zIndex: 50 };',
    ':root { --layer-menu: 60; }',
    'element.style.setProperty("z-index", "100");',
  ])
    assert.equal(findLayerViolations(source).length, 1, source);
});

test('allows semantic tokens and documented dynamic layer contracts', () => {
  for (const source of [
    '.menu { z-index: var(--layer-menu); }',
    'style: `z-index:${frame.z}`',
    'element.style.zIndex = String(firstLayer + ++index);',
    '/* old z-index: 100; */\n.menu { z-index:auto; }',
  ])
    assert.deepEqual(findLayerViolations(source), [], source);
});

test('reports the original line after multiline comments', () => {
  assert.equal(findLayerViolations('/* comment\n */\n.menu { z-index:2 }')[0].line, 3);
});

test('não lê o código de terceiros que o build grava em src/', async () => {
  const { ehArquivoGerado } = await import('../build/arquivosGerados.mjs');
  assert.ok(ehArquivoGerado('src/lib/block-studio/equacao/graficos/plotly.min.js'));
  assert.ok(ehArquivoGerado('src/lib/block-studio/equacao/graficos/engine.bundle.js'));
  assert.ok(!ehArquivoGerado('src/lib/block-studio/equacao/graficos/index.ts'));
});
