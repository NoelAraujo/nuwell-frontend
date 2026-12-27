# Testes agrupados

Uma página do Chrome e um deck por grupo; cada cenário é um slide.

    TEST_CONCURRENCY=1 npm test -- scripts/grupos/<nome>.test.mjs

```js
import { criarGrupo, assert } from './grupo.mjs';
const grupo = criarGrupo('exemplo', {
  lista: { blocos: [{ i: 'l', T: 'lista', d: { titulo: 'Itens', itens: ['um'] } }] },
});
grupo.caso('a lista aparece no palco', async ({ abrir }) => {
  const page = await abrir('lista');
  assert.match(await page.locator('#main-preview [data-block=l]').innerText(), /um/);
});
```

Regras:
- Todo caso começa com `abrir(cenario)`: o deck volta ao original, sem recarregar a página.
- `localStorage`, `addStyleTag`, `addInitScript`, `route` e `emulateMedia` sobrevivem à troca de
  projeto: desfaça no próprio caso, ou deixe o teste fora do grupo.
- Ficam fora: testes que precisam do backend, de servidor ou plugin próprio, de recarregar a
  página, ou de exportar e abrir outro arquivo.
