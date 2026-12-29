// MEMÓRIA: não remover este import. Execute via npm test -- scripts/contratos-live.test.mjs.
// systemd-run limita Node + Vite + Chrome; veja docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { register } from 'node:module';

// O contrato gerado importa './live-activity-defaults' sem extensão (resolvido pelo Vite); o Node exige '.ts'.
register(
  'data:text/javascript,' +
    encodeURIComponent(`
  export async function resolve(especificador, contexto, proximo) {
    try { return await proximo(especificador, contexto); }
    catch (erro) {
      if (/^\\.\\.?\\//.test(especificador) && !/\\.[a-z]+$/.test(especificador)) return proximo(especificador + '.ts', contexto);
      throw erro;
    }
  }`),
  import.meta.url,
);
const contrato = await import('../../src/lib/backend/contratos/liveActivity.contract.ts');

const fixtures = JSON.parse(
  await readFile(new URL('../../test-fixtures/contratos/live-activity.json', import.meta.url), 'utf8'),
);

for (const [nome, casos] of Object.entries(fixtures)) {
  if (!nome.endsWith('Schema')) continue;
  test(`${nome}: mensagens aceitas e rejeitadas do contrato versionado`, () => {
    const schema = contrato[nome];
    assert.ok(schema, `schema ${nome} ausente no contrato`);
    for (const msg of casos.aceitas)
      assert.equal(schema.safeParse(msg).success, true, `deveria aceitar ${JSON.stringify(msg)}`);
    for (const msg of casos.rejeitadas)
      assert.equal(schema.safeParse(msg).success, false, `deveria rejeitar ${JSON.stringify(msg)}`);
  });
}
