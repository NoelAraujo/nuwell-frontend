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

## Grupo palco

`palco.test.mjs` reúne testes que antes subiam um Vite e um Chrome cada um (um
`palco-casos-*.mjs` por origem). `carregar('cenario')` (de `palco-comum.mjs`) zera o armazenamento do
navegador, grava uma cópia intacta do deck e carrega o app uma vez. Caso novo que precise do app
carregado do zero entra aqui; o que aceita só trocar de projeto usa `abrir` (mais rápido).

## Grupos `app`, `exportacao`, `blocos` e `estatico`

Testes independentes que passaram a rodar num processo só (`<grupo>-casos-*.mjs`, um por origem):

- `sessao-de-teste.mjs`: `subirEditor` e `abrirNavegador` no lugar de `createServer` e
  `chromium.launch`. Um Vite e um Chrome por processo; cada caso recebe contextos novos e
  `raizDaSessao()` vazia. Plugin só com `configureServer` + `middlewares.use` funciona.
- `site-estatico.mjs` (grupo `estatico`): o build do app é feito uma vez por processo.

Um caso sozinho: `npm test -- --test-name-pattern='título' scripts/grupos/<grupo>.test.mjs`.

Seguem em arquivo próprio: `comparacao-render` (o plugin transforma módulos),
`sessao-ao-vivo-configuracoes` (proxy de backend e `ACTIVITY_AUTH` na subida do servidor),
`colaboracao-*` (backend e Redis próprios; somados passam dos 300 s), `blocos-editor` (já é uma
sessão só) e os quatro que pedem Firefox.
