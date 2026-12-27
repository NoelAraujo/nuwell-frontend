import { criarGrupo, assert } from './grupo.mjs';
const grupo = criarGrupo('fumaca', {
  lista: { blocos: [{ i: 'l', T: 'lista', d: { titulo: 'Itens', itens: ['um'] } }] },
  texto: { blocos: [{ i: 't', T: 'texto', d: { texto: 'dois' } }] },
});
for (const [n, id, palavra] of [['lista', 'l', /um/], ['texto', 't', /dois/], ['lista', 'l', /um/]])
  grupo.caso(`abre ${n}`, async ({ abrir, erros }) => {
    const page = await abrir(n);
    assert.match(await page.locator(`#main-preview [data-block=${id}]`).innerText(), palavra);
    assert.deepEqual(erros, []);
  });
