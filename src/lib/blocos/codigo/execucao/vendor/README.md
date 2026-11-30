# picoc.umd.js — não troque pelo pacote do npm

Interpretador C compilado para WASM (`picoc-js` 1.0.12, 818 KB), usado pelo
worker em `../picoc.worker.ts`.

## A alteração

Uma linha a mais em relação ao bundle publicado:

```js
exports.createModule = picoc;   // expõe o factory do Emscripten
```

## Por que ela é necessária

O bundle do npm (`picoc-js@1.0.12/dist/bundle.umd.js`) exporta **apenas**
`runC(code, write)`, que é _fire-and-forget_: ele dispara a inicialização do
WASM e retorna imediatamente, sem sinal de término. Medido no navegador:

| | saída após 8 ms | saída após 1500 ms |
|---|---|---|
| `runC` (npm) | *vazia* | `linha 0 / linha 1 / linha 2` |

Ou seja: com o bundle publicado só dá para saber que o programa acabou
**chutando um tempo de espera**. Numa aula isso significa ou cortar a saída de um
programa lento, ou fazer todo mundo esperar à toa.

Com `createModule` exposto, o worker usa `onRuntimeInitialized` + `runc()`, que é
síncrono — quando retorna, o programa terminou. Medido: **29–37 ms**, exato.

Por isso o arquivo é versionado aqui em vez de vir do CDN. Se um dia o
`picoc-js` publicar o factory, dá para voltar ao pacote do npm.
