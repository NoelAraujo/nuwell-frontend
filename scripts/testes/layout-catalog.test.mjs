// MEMÓRIA: não remover este import. Use npm test -- scripts/layout-catalog.test.mjs;
// systemd-run limita toda a árvore a 4 GiB, sem swap. Ver docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { LAYOUTS, matchesSearch } from '../../src/lib/data/layouts.ts';
import { EXTRA_LAYOUTS } from '../../src/lib/data/extraLayouts.ts';
import { PRESETS, gradeDoLayout } from '../../src/lib/deck/presets.ts';
import { validarGrade, ordemDeLeitura } from '../../src/lib/deck/grade.ts';
import { blocoNovo } from '../../src/lib/deck/catalogo.ts';
import { paraNDJSON, parsear } from '../../src/lib/deck/ndjson.ts';
import { ESQUEMA_GRADE } from '../../src/lib/deck/esquema.ts';

test('every catalog entry has a valid, distinct preset and is accepted by the schema', () => {
  assert.equal(new Set(LAYOUTS.map((x) => x.key)).size, LAYOUTS.length);
  const shapes = new Set();
  for (const layout of EXTRA_LAYOUTS) {
    assert.deepEqual(validarGrade(PRESETS[layout.key]), [], layout.key);
    const shape = JSON.stringify(PRESETS[layout.key]);
    assert.ok(!shapes.has(shape), layout.key);
    shapes.add(shape);
    assert.ok(ESQUEMA_GRADE.properties.base.enum.includes(layout.key));
    assert.ok(matchesSearch(layout, layout.name));
  }
});

for (const layout of EXTRA_LAYOUTS)
  test(`${layout.key}: preserves blocks with sparse and overflowing content and survives saving`, () => {
    for (const count of [1, 3, 8, 17]) {
      const types = ['titulo', 'texto', 'figura', 'indicador', 'lista', 'equacao', 'citacao', 'codigo', 'tabela'];
      const blocks = Array.from({ length: count }, (_, i) => blocoNovo(types[i % types.length], `bloco-${i}`));
      const ids = blocks.map((b) => b.id);
      const grid = gradeDoLayout(layout.key, blocks, ids);
      assert.deepEqual(validarGrade(grid), [], `${layout.key}/${count}`);
      assert.deepEqual(new Set(ordemDeLeitura(grid)), new Set(ids));
      const slide = { id: 1, number: '01', category: '', footer: '', square: false, layout: layout.key, blocks, grid };
      const result = parsear(paraNDJSON({ titulo: 'Layouts', slides: [slide] }));
      assert.equal(result.ok, true, JSON.stringify(result));
    }
  });
