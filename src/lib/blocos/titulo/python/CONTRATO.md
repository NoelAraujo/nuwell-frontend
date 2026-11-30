# Contrato do estado NDJSON de títulos

Este contrato descreve um formato auxiliar, isolado e versionado, para serializar as edições que existem no mockup do bloco título. Ele **não** é um deck `nuwell/deck/1`, não pode ser aberto como deck v2 e não contém slide/grade reais. O codec Python deve preservar o estado do mockup e normalizar apenas representações equivalentes (campos vazios/padrões e segmentação redundante), conforme descrito abaixo.

## Envelope NDJSON

A primeira linha é o cabeçalho do formato de estado:

```json
{ "f": "nuwell/title-state/1", "v": 1 }
```

Cada linha seguinte representa exatamente um bloco de título, com esta forma canônica mínima:

```json
{ "i": "slide08", "T": "titulo", "d": { "titulo": "...", "subtitulo": "..." }, "contexto": { "slide": "08" } }
```

`i` é o `id` do bloco no estado do mockup. `contexto.slide` é o rótulo/número de slide de contexto; não é um item `T:"slide"` nem implica grade. `T` fixo `titulo` é o tipo do bloco no contrato. `d` guarda conteúdo em Português. `tipoVisual` mapeia o campo do modelo `kind`, cujos valores atuais são `Título`, `Texto` e `Caixa`. `semSubtitulo` mapeia `showSubtitle` invertido (`true` quando `showSubtitle === false`); omissão significa subtítulo visível. `descricao` mapeia `description`; omissão/vazio significa string vazia.

`aparencia` contém **os nomes originais em inglês do estado do editor** para permitir mapeamento reversível e evitar alegar que são as chaves portuguesas de `BlockAppearance` de produção. O writer omite valores vazios ou padrão; o decoder restaura os defaults. Campos ausentes e explícitos com default são equivalentes após normalização.

`d.titulo` e `d.subtitulo` são obrigatórios, inclusive quando vazios. Os textos demonstrativos em `defaults.title` e `defaults.subtitle` não são defaults do conversor e nunca são inventados se campos faltarem. Plain text, inclusive `""`, é representado como string. Os registros não repetem `f`/`v`: o cabeçalho é uma linha separada.

## Campos e defaults do modelo

O inventário é de `quick-model.js` (`defaults` e `styleKeys`):

| Grupo     | Campo serializado    | Campo do modelo           | Default                          | Valores/regras atuais                          |
| --------- | -------------------- | ------------------------- | -------------------------------- | ---------------------------------------------- |
| Conteúdo  | `d.titulo`           | `title`                   | obrigatório, sem valor implícito | string, pode ser vazia                         |
| Conteúdo  | `d.subtitulo`        | `subtitle`                | obrigatório, sem valor implícito | string, pode ser vazia mesmo se oculto         |
| Conteúdo  | `d.semSubtitulo`     | inverso de `showSubtitle` | ausente (`false`)                | booleano; ocultar não apaga subtítulo          |
| Conteúdo  | `d.descricao`        | `description`             | `""`                             | string de contexto acessível                   |
| Conteúdo  | `d.tipoVisual`       | `kind`                    | `Título`                         | `Título`, `Texto`, `Caixa`                     |
| Aparência | `titleColor`         | `titleColor`              | `""`                             | vazio herda tema; ou cor hexadecimal `#RRGGBB` |
| Aparência | `subtitleColor`      | `subtitleColor`           | `""`                             | vazio herda tema; ou `#RRGGBB`                 |
| Aparência | `background`         | `background`              | `""`                             | vazio sem fundo próprio; ou `#RRGGBB`          |
| Aparência | `bgAlpha`            | `bgAlpha`                 | `100`                            | número 0–100                                   |
| Aparência | `align`              | `align`                   | `left`                           | `left`, `center`, `right`                      |
| Aparência | `vertical`           | `vertical`                | `center`                         | `start`, `center`, `end`                       |
| Aparência | `gap`                | `gap`                     | `1.2`                            | número 0–2 (UI step 0.1)                       |
| Aparência | `padding`            | `padding`                 | `32`                             | número 0–80 (UI step 4)                        |
| Aparência | `lineHeight`         | `lineHeight`              | `1.08`                           | número 1–1.6 (UI step 0.02)                    |
| Aparência | `subtitleLineHeight` | `subtitleLineHeight`      | `1.5`                            | número 1.1–2 (UI step 0.05)                    |
| Aparência | `balanced`           | `balanced`                | `false`                          | booleano                                       |
| Aparência | `opacity`            | `opacity`                 | `100`                            | número 30–100                                  |
| Aparência | `radius`             | `radius`                  | `0`                              | número 0–32                                    |
| Aparência | `border`             | `border`                  | `false`                          | booleano                                       |
| Aparência | `accentColor`        | `accentColor`             | `#256779`                        | hexadecimal; usado por `accent:true`           |
| Aparência | `highlightColor`     | `highlightColor`          | `#eee5d2`                        | hexadecimal; usado por `highlight:true`        |

Ordem `styleKeys` do código: `titleColor`, `subtitleColor`, `background`, `bgAlpha`, `align`, `vertical`, `gap`, `padding`, `lineHeight`, `subtitleLineHeight`, `balanced`, `opacity`, `radius`, `border`, `accentColor`, `highlightColor`. Os nomes `title`, `subtitle`, `showSubtitle`, `kind`, `description`, `marks`, `id`, `slide` não fazem parte de `styleKeys`.

Receitas de espaçamento são apenas atalhos de UI que escrevem esses números, não um campo persistido: Compacto = padding 16, gap 0.6, lineHeight 1.02, subtitleLineHeight 1.3; Padrão = 32, 1.2, 1.08, 1.5; Arejado = 48, 1.6, 1.2, 1.7. Não derivar uma etiqueta de receita se qualquer número divergir.

## Segmentos e marcas

No estado do editor, marcas são intervalos por campo (`marks.title`, `marks.subtitle`) sobre o texto correspondente. Plain text, inclusive vazio, é string; somente texto com atributos efetivos vira array rico de segmentos: strings para trechos sem marcas e objetos `{ "t": "texto", "a": { ...marcas } }` para trechos marcados. Marcas usam propriedades semânticas:

- `bold: true` para negrito.
- `accent: true` para cor de destaque herdada de `aparencia.accentColor`.
- `color: "#RRGGBB"` para cor explícita. A aplicação do editor remove `accent` quando se escolhe cor explícita e vice-versa.
- `highlight: true` para fundo de marca-texto herdado de `aparencia.highlightColor`; ou `highlight: "#RRGGBB"` para cor local explícita. A escolha explícita da cor no controle escreve a cor como string.
- `font` recebe um ID do catálogo: `""` (fonte do tema), `inter`, `roboto`, `open-sans`, `montserrat`, `lato`, `lora`, `merriweather`, `playfair-display`.
- `script: "super"` ou `script: "sub"`; os dois são mutuamente exclusivos no modelo. Este campo semântico combina/desdobra os booleanos internos `superscript`/`subscript`.

Os offsets originais `start`/`end` são índices UTF-16 de JavaScript (`String.length`/`slice`), com intervalo semiaberto `[start,end)`. Portanto caracteres fora do BMP contam como dois code units. Ao importar segmentos, calcular offsets UTF-16, não índices de code point Unicode nem bytes UTF-8. Intervalo vazio/zero, invertido, fora do texto ou que corte um par substituto é erro de validação; não fazer clamp silencioso.

Representação canônica de segmentos: string para conteúdo plain (incluindo vazio); array rico apenas quando há atributos efetivos. Array rico cobre todo o texto, sem lacunas. Segmentos adjacentes sem marcas são concatenados; segmentos adjacentes com mapas de marca idênticos são fundidos. Propriedades padrão/ausentes são removidas do mapa; não emitir `false` para marcas. Na leitura, aceitar string ou array rico; concatenar `t` na ordem para reconstruir o conteúdo e calcular offsets UTF-16. Mapa vazio equivale a trecho simples. Uma marca de cor/highlight explícita não deve ser normalizada para `true`, pois isso mudaria herança/semântica.

O `quick-model.runsFor` combina marcas sobrepostas com `Object.assign` na ordem do array de marcas; intervalos sobrepostos são tecnicamente tolerados, com propriedades posteriores prevalecendo. O formato de segmentos elimina sobreposição ao particionar limites. O roundtrip preserva a aparência resolvida por trecho, não a ordem/histórico das operações que produziram sobreposições. Conversões de tipo `Texto`/`Caixa` alteram a apresentação visual/fontes de tamanho, mas não os conteúdos nem as marcas.

## Roundtrip e normalização

O alvo é roundtrip normalizado: `decode(encode(state))` preserva conteúdo, comportamento visual e semântica de formatação; não preserva diferenças redundantes de representação. Casos mínimos:

1. Estado default completo → omitir campos de dados vazios e aparência com valores padrão na linha canônica; leitura restaura todos os defaults e resulta no mesmo estado normalizado.
2. Campo ausente, `""` para `description`/cores opcionais, ou `false` para `semSubtitulo` → equivalentes ao default correspondente. Não omitir `titulo`/`subtitulo` da estrutura lógica ao decodificar; ambos são strings exigidas pelo modelo.
3. `showSubtitle=false` e texto do subtítulo preservado → serializar `semSubtitulo:true`, sem descartar `subtitulo` nem suas marcas.
4. Texto vazio com marcas antigas → forma canônica `""`; nenhuma faixa vazia sobrevive. Texto contendo emoji antes de uma marca → offset da marca conta UTF-16 (emoji ocupa dois code units).
5. Trecho `accent:true` → mantém referência à cor de bloco, mesmo que `accentColor` mude; `color` explícito mantém sua cor. Analogamente `highlight:true` herda `highlightColor`, enquanto string explícita permanece local.
6. Negrito mais fonte mais script em um mesmo trecho → uma única marca de segmento com todas as propriedades, usando `script:"super"` ou `script:"sub"`; as duas formas simultâneas são inválidas.
7. Mudança de tipo visual entre `Título`, `Texto`, `Caixa` → persistir o tipo exato sem transformar em `T` do deck de produção; título de `Texto` usa tamanho/weight diferente, Caixa usa título grande.
8. Campo numérico com valor não default, inclusive valores fracionários editados, deve permanecer numericamente igual; não arredondar para os passos dos controles. Enum/cor inválidos devem gerar erro, em vez de descarte silencioso.

## Compatibilidade com o deck NDJSON de produção

O leitor/escritor de produção em `src/lib/deck/ndjson.ts` define `FORMATO = "nuwell/deck/1"`, versão 2, cabeçalho com título, tipos `titulo`/`texto`/`caixa` minúsculos e bloco de título com `d.titulo`/`d.subtitulo`. `BlockAppearance` de produção aceita somente `corTexto`, `corSecundaria`, `corFundo`, `borda`, `alinhamento`, `espaco`; o codec valida esses nomes e rejeita chaves de aparência extras. Esse conjunto não comporta diretamente `vertical`, alpha, padding, entrelinhas, balanceamento, opacidade, raio, borda booleana, cores de ênfase nem formatação rica por trecho. Assim, o formato auxiliar deve manter seu próprio cabeçalho/campos e nunca chamar seu resultado de deck v2 válido. Uma futura exportação ao deck exigiria uma transformação separada, necessariamente com perdas para recursos não representáveis.

## API e CLI do conversor

Em `titulo_ndjson.py`, as APIs são `editor_to_records(value)` (lista de objetos incluindo o cabeçalho), `editor_to_ndjson(value)` (texto NDJSON canônico) e `ndjson_to_editor(text)` (objeto editor `{"blocks":[...]}`). O módulo também oferece CLI `encode`, `decode` e `check`; `-` significa stdin/stdout, e `encode`/`decode` aceitam `-o/--output`.

Exemplos de execução usando os arquivos de exemplo do diretório `exemplos/`:

```sh
python3 titulo_ndjson.py encode exemplos/titulo-editor.json -o exemplos/titulo-exemplo.ndjson
python3 titulo_ndjson.py check exemplos/titulo-exemplo.ndjson
python3 titulo_ndjson.py decode exemplos/titulo-exemplo.ndjson -o /tmp/titulo-editor-restaurado.json
```

`check` valida o formato; `decode` restaura o estado do editor, não um deck importável na aplicação v2. `encode` seguido de `decode` seguido de `encode` produz NDJSON canônico estável: defaults omitidos são restaurados pelo decoder, sem inserir os textos demonstrativos do mockup.

O input pode ser um bloco individual ou `{"blocks":[...]}`. A saída de `decode` sempre usa esse envelope, inclusive para um bloco. Uma lista vazia é válida e vira somente o cabeçalho. IDs podem se repetir em slides distintos, mas não no mesmo contexto. Busca, zoom, seleção, ferramentas fixadas e biblioteca pessoal de estilos não são dados do bloco e não entram neste formato.

Valores falsos e `font:""` em intervalos precisam ser combinados com as marcas sobrepostas antes de removê-los: eles podem redefinir o negrito/fonte de um intervalo anterior. O codec preserva esse efeito e só omite a redundância nos segmentos finais. Referências `accent:true`/`highlight:true` continuam diferentes de cores fixas, mesmo que a cor atual seja igual.

O writer é determinístico neste contrato Python: cores normalizadas, defaults omitidos, chaves ordenadas, números integrais sem `.0` e LF final. Não afirma equivalência com todo serializer JavaScript/RFC 8785, nem equivalência algébrica de texto LaTeX. Um futuro writer em outra linguagem deve usar os mesmos casos de conformidade.

## Verificação executada

```sh
node testes-titulo/gerar-fixtures.mjs
python3 -m unittest -v test_titulo_ndjson test_titulo_ndjson_integracao
```

Passaram 18 testes, incluindo 500 blocos aleatórios e cinco snapshots extraídos/derivados do `quick-model.js` real. O oráculo usa `runsFor()` JavaScript para comparar a formatação por trecho e repete a comparação após trocar as cores globais de destaque/marca-texto. Também foram executados `encode`, `decode` e `check` nos arquivos de exemplo. Entradas inválidas não substituem um arquivo de saída já existente; a gravação válida usa arquivo temporário e substituição atômica.

Os testes verificam dados e a semântica usada pelo renderer, sem abrir navegador. O Python não monitora a página nem o arquivo em tempo real: a conexão desses snapshots ao editor fica na camada de integração.

Três agentes GPT Luna participaram do inventário, implementação e testes, com revisão e testes adicionais pelo agente principal. O Claude CLI foi acionado com o Sonnet 5.5 solicitado, mas a API recusou a execução por limite semanal; nenhuma revisão Claude foi recebida.

### Robustez de entrada

O leitor rejeita estruturas com mais de 64 níveis e converte erros de profundidade
ou de conversão de inteiros do parser JSON em `CodecError`. Números de aparência
fora dos limites são rejeitados sem conversão intermediária para float, inclusive
inteiros muito grandes. O CLI retorna código 2 e preserva o destino nessas falhas.

Testes adicionais: `python3 -m unittest -v test_titulo_ndjson_limites`.
Incluem 3.000 fragmentações equivalentes de texto rico, documento de 2.000 blocos,
limites numéricos e entradas JSON hostis. Não estabelecem limite seguro de tamanho
para um serviço público nem cobrem colaboração concorrente no navegador.
