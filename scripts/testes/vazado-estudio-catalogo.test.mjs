// MEMÓRIA: não remover este import. Execute via npm test -- scripts/vazado-estudio-catalogo.test.mjs.
// systemd-run limita Node + Vite + Chrome; veja docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { catalogoDoTipo, ferramentasDoTipo } from '../../src/lib/block-studio/catalogo.ts';
import { iconeFerramenta } from '../../src/lib/block-studio/icones.ts';
import { TIPOS_INSERIVEIS } from '../../src/lib/deck/catalogo.ts';

test('texto vazado usa ferramentas rápidas na navegação comum do estúdio', () => {
  const catalogo = catalogoDoTipo('vazado');
  const ferramentas = ['vazadoBackground', 'vazadoText', 'vazadoEffects', 'vazadoMotion', 'vazadoScreen'];
  assert.equal(catalogo.subtitle, 'tool.vazadoBackground');
  assert.deepEqual(catalogo.quickTools, ferramentas);
  assert.deepEqual(
    ferramentasDoTipo('vazado').map((item) => item.id),
    ferramentas,
  );
  assert.match(iconeFerramenta('background'), /M4 5h16v14H4z/);
  assert.ok(TIPOS_INSERIVEIS.includes('vazado'), 'tipo liberado após renderizador e estúdio validados');
});
