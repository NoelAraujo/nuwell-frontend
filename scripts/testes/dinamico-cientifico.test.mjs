// MEMÓRIA: manter o portão. Execute npm test -- scripts/dinamico-cientifico.test.mjs.
import '../exigir-limite-memoria.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { ESTILOS_CIENTIFICOS, GRUPOS_CIENTIFICOS } from '../../src/lib/blocos/dinamico/cientifico/estilos.ts';
import { criarDadosDinamico, validarDadosDinamico } from '../../src/lib/blocos/dinamico/modelo.ts';
import { parsear, paraNDJSON } from '../../src/lib/deck/ndjson.ts';
import { ESQUEMA_DADOS_DINAMICO } from '../../src/lib/blocos/dinamico/esquema.ts';

test(`${ESTILOS_CIENTIFICOS.length} estilos em ${GRUPOS_CIENTIFICOS.length} temas de cinco; contrato e NDJSON preservam cada escolha`, () => {
  assert.equal(ESTILOS_CIENTIFICOS.length, GRUPOS_CIENTIFICOS.length * 5);
  assert.equal(new Set(ESTILOS_CIENTIFICOS.map((e) => e.id)).size, ESTILOS_CIENTIFICOS.length);
  for (const id of ['biologia', 'aquatico', 'cosmos', 'fisico-quimica', 'matematica', 'terra'])
    assert.ok(
      GRUPOS_CIENTIFICOS.some((g) => g.id === id),
      'temas anteriores preservados',
    );
  for (const grupo of GRUPOS_CIENTIFICOS)
    assert.equal(ESTILOS_CIENTIFICOS.filter((e) => e.grupo === grupo.id).length, 5);
  for (const estilo of ESTILOS_CIENTIFICOS) {
    const dados = { ...criarDadosDinamico(), estilo: estilo.id };
    assert.equal(validarDadosDinamico(dados), null);
    assert.ok(ESQUEMA_DADOS_DINAMICO.properties.estilo.enum.includes(estilo.id));
    const raw = [
      { f: 'nuwell/deck/1', v: 3, t: 'Temas acadêmicos' },
      {
        i: 's0000001',
        T: 'slide',
        d: { categoria: 'Tema' },
        g: { base: 'coluna', colunas: [1], linhas: [1], areas: [['fundo']] },
      },
      { i: 'fundo', T: 'dinamico', d: dados },
    ]
      .map((r) => JSON.stringify(r))
      .join('\n');
    const leitura = parsear(raw);
    assert.equal(leitura.ok, true);
    assert.ok(paraNDJSON(leitura.deck).includes(`"estilo":"${estilo.id}"`));
  }
});
