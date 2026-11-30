# Bloco de título

Esta pasta concentra o estúdio visual de títulos, seu renderer e os contratos de dados.
`BlockTitleStudio.svelte` abre `EditorTitulo.svelte` pela opção **Estilo do título** no menu do bloco.

O estúdio edita os títulos existentes do deck. Cores, disposição, espaçamento, contraste,
estilos salvos/reutilizáveis, destaques por seleção, fontes sob demanda, sobrescrito e
subscrito vivem no `controlador.js`; a interface e a prévia usam o renderer do aplicativo.
A confirmação aplica uma transação ao editor, com desfazer/refazer. Conversões para Texto
ou Caixa mantêm o ID e a posição do bloco.

## Dados e compatibilidade

`tipos.ts` define o modelo rich. O estado do editor continua usando strings simples nos
campos `titulo` e `subtitulo`; marcas ficam em `formatacao` com intervalos UTF-16. O codec
`ndjson.ts` serializa runs rich, por exemplo:

```json
{ "titulo": ["Leia ", { "t": "com atenção", "a": { "bold": true, "highlight": "#fff2a8" } }] }
```

Aparecimento específico do editor fica em `aparencia.titulo`. A extensão é opcional no
NDJSON v2, então títulos antigos continuam legíveis e salváveis. Texto simples editado
no palco remapeia as marcas existentes. O renderer carrega fontes externas apenas quando
um bloco tem uma marca que as usa.

## Arquivos

- `EditorTitulo.svelte`: ciclo de vida da janela e conexão com o estado do deck.
- `RenderTitulo.svelte`, `render.ts`, `render.css`: saída visual no slide.
- `controlador.js`, `modelo.js`, `editor.html`, `titulo.css`: controles e modelo de edição.
- `adaptador.ts`, `texto.ts`, `ndjson.ts`, `tipos.ts`: conversão, ajustes de intervalos e validação.
- `fontes.js`: catálogo e carregamento sob demanda.
- `python/`: codec auxiliar do formato isolado do laboratório, com seu próprio contrato e testes. O codec de produção do deck é `ndjson.ts`.

Execute os testes focados com `npm run test:titulo` e as verificações gerais com `npm run check`.
