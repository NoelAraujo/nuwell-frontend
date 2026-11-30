# Paridade dos parsers: backend × frontend

Análise somente-leitura, 2026-06-09. Backend: `nuwell-backend/src/parsers/formats/*`
(11 adaptadores + `shared`), `src/services/presentation-builder/`,
`src/services/lessonParserService.js` e `src/routes/`. Frontend: worktree
`.ws/paridade-parsers`, `src/lib/importacao/*`, `vite/importacao.ts`,
`vite/servico.ts` e as telas de importação. Contexto: ADR-001
(`docs/ADR-001-site-oficial-estatico.md:12,17`) e item 5.1
(`PLANO-PUBLICACAO.md:139`).

## Sumário executivo

1. **O pipeline do backend não está morto: ele serve o frontend legado.** O
   `nuwell-frontend` (React, no disco ao lado) chama
   `/api/presentation-builder/*` (`nuwell-frontend/src/lib/professor-builder/api/presentationBuilderApi.ts:445-602`)
   e `/api/lesson/:id` (`.../src/lib/presentation/loadPresentation.ts:241`). O
   frontend novo (este repo) **não chama nenhuma dessas rotas** — não há
   `/api/presentation-builder` nem `/api/lesson` em `src/` nem em `vite/`.
2. **A importação multi-formato do frontend novo não roda no navegador.** Ela
   roda no servidor local do Vite: a UI chama `POST /api/importar/beamer`
   (`src/lib/workspace/import.ts:55`) e `vite/servico.ts:369` executa os
   conversores de `src/lib/importacao/` dentro do Node
   (`vite/importacao.ts:161-201`). No build de produção o modo padrão é
   `navegador` (`src/lib/projetos/modoArmazenamento.svelte.ts:4-15`) e a própria
   tela bloqueia tudo que não seja `.ndjson/.json`
   (`src/lib/workspace/DashboardDialogs.svelte:82-83,446-451`). Ou seja, o
   alvo do ADR-001 ("importador Beamer em módulo do cliente") **ainda não está
   implementado**.
3. **O frontend tem conversor para 9 dos 11 formatos** (beamer, image, jupyter,
   markdown, odp, org, pptx, reveal-html, source-code). Sete estão em paridade de
   conteúdo; **pptx e odp perdem matemática e geometria**. **CSV e vídeo-arquivo
   não têm importador no frontend novo**; áudio não existe em nenhum dos dois.
4. **Os recursos mais "caros" do backend não têm equivalente no frontend novo:**
   layout geométrico/colunas/colagem sobreposta de PPTX/ODP
   (`src/parsers/formats/shared/layout-emit.js:343-407`), matemática OMML/StarMath
   (`pptx/omml-parser.js`, `odp/odp-math.js`), recorte `srcRect`/`fo:clip` e
   rotação (`shared/crop-dialects.js:19-101`), renderização de Mermaid via Kroki
   (`src/services/mermaidRenderService.js`, `src/services/krokiClient.js:1-60`) e
   o manifesto de mídia `localasset://` (`shared/media-manifest.js:1-17`).
5. **O manifesto de mídia é um contrato do frontend legado**, não do backend: quem
   o produz é `nuwell-frontend/src/lib/professor-builder/slimOfficeArchive.ts:45,287`
   e quem resolve o recorte no navegador é `.../localMediaCrop.ts:35-56`. O
   frontend novo **não conhece `localasset://`** (grep em `src/` e `vite/`: 0
   ocorrências). O backend apenas lê o manifesto
   (`shared/media-manifest.js:103-120`).
6. **O corpus e os goldens do backend cobrem mais formatos do que as fixtures do
   frontend**, mas não cobrem tudo: não há `.odp`, `.org` nem vídeo em
   `aula-exemplo/`, e os goldens excluem explicitamente odp/org/image/video
   (`nuwell-backend/scripts/golden-fixtures.mjs:267-290`).

## Tabela por formato

Legenda de "quem chama no backend": **PIPELINE** =
`POST /api/presentation-builder/batches/:batchId/parse` e
`POST /api/presentation-builder/build` → `PresentationBuilderController`
(`src/routes/presentationBuilder.js:63-67,94-98`) →
`PresentationBuildService.parseBatch`
(`src/services/presentation-builder/PresentationBuildService.js:56-300`), que
resolve o adaptador em `ParserAdapterRegistry` (`src/parsers/default-registry.js:17-131`).
**LESSON** = `GET /api/lesson/:lessonId` (`src/routes/lesson.js:21`) →
`LessonController.getLesson` → `parseLessonMarkdown`
(`src/services/lessonParserService.js:135`).

| Formato | Extensões | Existe no frontend? (arquivo) | Cobre os mesmos recursos? (o que falta no frontend) | Quem chama no backend | Quem chamaria no frontend | Testes/fixtures (backend × frontend) | Veredito |
|---|---|---|---|---|---|---|---|
| **beamer** | `.tex` (+ `.bib`, imagens do pacote/zip) | Sim: `src/lib/importacao/beamer.ts:623` (+ `beamer-estrutura.ts`, `beamer-citacoes.ts`); despacho `vite/importacao.ts:171-172` | Cobre frames, `\input`/zip, macros, matemática, código, `tabular`, `columns`, TikZ (fonte), citações/bibliografia (`beamer.ts:574-594,700`), imagens com `trim/angle` preservados. **Falta:** overlays `<2->`/`\only`/`\uncover` viram conteúdo estático (`beamer.ts:745-746`; o viewer novo não lê `data-reveal-step`, grep 0 em `src/lib/slides/`); `beamerMeta` (seção/subseção/TOC, autor/instituto/data) não vai para o deck (`beamer-adapter.js:159-175`); `\note` é descartado nos dois lados (`beamer.ts:265-266`, `beamer/apply-rules.js:123`); formatação tipográfica e alinhamento de `tabular` simplificados com aviso (`beamer.ts:629-639,904`). | PIPELINE | `importWorkspaceBeamer` (`src/lib/workspace/import.ts:29-55`) → `POST /api/importar/beamer` (`vite/servico.ts:369`) → `vite/importacao.ts:171-172`; na UI `DashboardDialogs.svelte:454` | Backend: `src/tests/beamer-*.spec.js` (9 arquivos), `parser-snapshots.spec.js` (14 goldens), `layout-engine.spec.js`; corpus `aula-exemplo/aula-08-*`, `aula-10-figuras-com-legenda/beamer`, `aula-15-*`, `aula-pgfplots-test`. Frontend: `scripts/beamer.test.mjs`, `beamer-parity-parser.test.mjs`, `beamer-citacoes.test.mjs`, `beamer-composto.test.mjs`, `beamer-validacao.test.mjs`, `suspeitas-importacao.test.mjs`; fixtures `test-fixtures/corpus-importacao/beamer-simples`, `figuras-legenda-beamer`, `fisica-passo-a-passo`, `test-fixtures/beamer/composto-zips.zip` | **frontend já cobre** (residual P: overlays como etapas) |
| **csv** | `.csv`, `.tsv` | **Não** há importador de arquivo: `vite/importacao.ts:161-201` não tem branch `.csv` e `DashboardDialogs.svelte:82` não aceita csv. O estúdio de tabela cola TSV/CSV manualmente (`src/lib/blocos/tabela/dados.ts:272-320`) | Backend gera **um slide** com diretiva `:::table` e widget interativo (`data-csv-table-*`) com título, conteúdo base64 e separador (`csv-adapter.js:85-127`; `markdown/table-directive.js:180-200`). No frontend novo o equivalente seria o bloco `tabela` (`cabecalhos`/`linhas`) | PIPELINE | Ninguém hoje. Se migrar: `POST /api/importar/beamer` (novo branch em `vite/importacao.ts`) → bloco `tabela` | Backend: `src/parsers/formats/csv/csv-adapter.spec.js`; 3 goldens (`parser-snapshots-extra.spec.js`). Frontend: nenhum teste importa os `.csv` de `test-fixtures/corpus-importacao/tabelas/` (o único consumidor do corpus é `scripts/beamer.test.mjs:90-98`, que varre `.tex`) | **sem uso no frontend novo**; o legado aceita csv (upload sem filtro em `HomePresentationDropzone.tsx:174-184`) → **migrar P** (CSV→tabela) ou remover só com o legado |
| **image** | `.png .jpg .jpeg .gif .webp .svg .bmp .avif` | Sim: `src/lib/importacao/auxiliares.ts:79-92` (`converterImagensAvulsas`), extensões em `comum.ts:17-25`; despacho `vite/importacao.ts:196-198` | Backend: 1 slide `figure` por imagem, URL do batch e `linkedAsset` (`image-adapter.js:51-97`). Frontend: bloco `figura` com o asset materializado em `imagens/` (`vite/importacao.ts:211-263`). **Falta:** `bmp` (backend aceita, frontend não). | PIPELINE | `POST /api/importar/beamer` → `vite/importacao.ts:196-198` | Backend: sem teste dedicado do adaptador; `imageAdapter` é exercitado em `presentation-build-*.spec.js`; fora dos goldens (`golden-fixtures.mjs:277-282`). Frontend: `scripts/importadores-formatos.test.mjs:144-158` | **frontend já cobre** (P: `bmp`) |
| **jupyter** | `.ipynb` | Sim: `src/lib/importacao/jupyter.ts:132`; despacho `vite/importacao.ts:183-184` | Backend: células markdown/código, linguagem do kernel, `slide_type`, notas, outputs de imagem, `stream`, `error` (traceback) e `text/html` (DataFrame→tabela markdown ou texto) (`jupyter-adapter.js:288-390`; `notebook-outputs.js:255-333`); merge “último texto + código” (`jupyter-adapter.js:295-298`). Frontend: mesma estrutura de células/notas/imagens/`text/plain`/`stream` (`jupyter.ts:104-130,171-213`). **Falta:** outputs `text/html` (tabela de DataFrame) e `error`/traceback; `:::colunas` da célula markdown não sobrevive à fusão no slide (`jupyter.ts:194-197`). | PIPELINE | `POST /api/importar/beamer` → `vite/importacao.ts:183-184` | Backend: `jupyter-adapter.spec.js`, `notebook-outputs.spec.js`, `presentation-build-jupyter.spec.js`; 1 golden (`aula_09...ipynb`). Frontend: `scripts/importadores-formatos.test.mjs:23-48,216-238`; sem fixture `.ipynb` em `test-fixtures/` | **frontend já cobre** (P: `text/html` + `error`) |
| **markdown** | `.md`, `.markdown` | Sim: `src/lib/importacao/markdown.ts:235` + `src/lib/blocos/atividade/parserMarkdown.ts`; despacho `vite/importacao.ts:174-175` | Cobre `:::header`, `:::quiz/pool/open-response`, `:::caixa/indicador/timeline/comparacao/dinamico/dispositivo/vazado/objeto3d`, `:::colunas`, `:::figure/:::tikz/:::pgfplots`, tabelas pipe, código com linguagem, `$$…$$`, imagens. **Falta:** `:::table` (widget CSV e `source=` de arquivo do lote — `markdown/table-directive.js:1-200`, `markdown-slide-renderer.js:40-77`); `:::clock` (`blocks/clock.js`); `:::video` (`video-directive.js:1-50`); `id`/numeração/`@fig:` de figuras (`markdown-adapter.js:316-373`); listas aninhadas (só 1 nível, `parserMarkdown.ts:295-312`); **Mermaid** — o backend renderiza via Kroki (`markdown-adapter.js:34-48`) e o frontend transforma a cerca `mermaid` em bloco `codigo` (`parserMarkdown.ts:199`), sem renderizador em `src/` (grep 0). | PIPELINE; e LESSON (é o único adaptador do `lessonParserService`) | `POST /api/importar/beamer` → `vite/importacao.ts:175` | Backend: `markdown-adapter.spec.js`, `markdown-adapter-intermediate.spec.js`, `markdown-compiler.test.js`, `markdown-integration.spec.js`, `sanitize.spec.js`, `table-directive.spec.js`, `video-directive.spec.js`, `structured-blocks.spec.js`; 15 goldens. Frontend: `scripts/atividade-contrato.test.mjs:219-330`; `scripts/markdown-ao-vivo.test.mjs` cobre o parser do editor, não o importador; fixtures `figuras-legenda-markdown` e `tabelas-markdown.md` **não são usadas por teste** | **frontend já cobre o núcleo; migrar P** (`:::table`, `:::clock`, `:::video`, `@fig`) **+ M** (Mermaid) |
| **odp** | `.odp` | Sim: `src/lib/importacao/odp.ts:214`; despacho `vite/importacao.ts:180-181` | Cobre páginas, título/subtítulo, listas, tabelas (com `number-columns-repeated`), imagens (`Pictures/*`→asset), notas. **Falta:** matemática StarMath→LaTeX (`odp/odp-math.js`; grep de math no importador = 0); rotação `draw:transform` (`odp-parser.js:142-236`); recorte `fo:clip` (`shared/crop-dialects.js:84-101`); layout/colunas/colagem/`z-index` (`layout-emit.js:343-407`); cor de fundo e background image (`odp-parser.js:977-1003`); mesclas `number-columns-spanned` (backend expande com células vazias `odp-parser.js:330-356`; frontend ignora). | PIPELINE | `POST /api/importar/beamer` → `vite/importacao.ts:180-181` | Backend: `odp-adapter.spec.js`, `odp-parser.spec.js`, `odp-math.spec.js`, `presentation-build-*.spec.js`; **sem golden** (`OUT_OF_SCOPE`, `golden-fixtures.mjs:267-272`). Frontend: `scripts/importadores-formatos.test.mjs:118-143,216-242`; ZIP montado inline, sem fixture | **migrar M** (matemática + geometria) ou aceitar perda; conteúdo já coberto |
| **org** | `.org` | Sim: `src/lib/importacao/auxiliares.ts:109-250` (`converterOrg`); despacho `vite/importacao.ts:189-190` | Backend: headings com TODO/prioridade/tags (`org-parser.js:16-60`), código, quote, tabelas, links/imagens (`.png/.jpg/...`), `$$…$$`, ênfase; emite `orgMeta` (`org-adapter.js:43-53`) que **nenhum frontend consome**. Frontend cobre headings/listas/src/quote/tabelas/`[[file:...]]`/`$$...$$`/diretivas Nuwell. **Falta:** TODO/prioridade/tags (metadado sem consumidor) e listas aninhadas. | PIPELINE | `POST /api/importar/beamer` → `vite/importacao.ts:189-190` | Backend: `org-adapter.spec.js`, `presentation-build-org.spec.js`; **sem golden** (`golden-fixtures.mjs:273-276`). Frontend: `scripts/importadores-formatos.test.mjs:144-159,216-268`; sem fixture `.org` | **frontend já cobre** |
| **pptx** | `.pptx` | Sim: `src/lib/importacao/pptx.ts:266`; despacho `vite/importacao.ts:177-178` | Cobre slides na ordem de `presentation.xml`, parágrafos/listas, tabelas, notas, imagens (`ppt/media/*`→asset), diretivas Nuwell. **Falta:** OMML→LaTeX (`pptx/omml-parser.js`; grep de `m:oMath` no importador = 0); recorte `a:srcRect` e corte físico via ImageMagick (`pptx-parser.js:579-646`); rotação `a:xfrm/@rot` (`pptx-parser.js:198`); layout geométrico, colunas, colagem sobreposta e `z-index` (`shared/layout-emit.js:343-407`); cor/background do slide (`pptx-parser.js:1025`); mesclas `gridSpan/vMerge` ignoradas nos dois lados. | PIPELINE | `POST /api/importar/beamer` → `vite/importacao.ts:177-178` | Backend: `pptx-adapter.spec.js`, `pptx-omml-parser.spec.js`, `pptx-shape-extractor.spec.js`, `pptx-table-extractor.spec.js`; 1 golden (`aula_05...pptx`). Frontend: `scripts/importadores-formatos.test.mjs:83-117,161-215`; ZIP inline, sem fixture real | **migrar M** se fidelidade de layout/matemática for requisito; conteúdo já coberto |
| **reveal-html** | `.html`, `.htm`, `.reveal.html` | Sim: `src/lib/importacao/revealHtml.ts:277`; despacho `vite/importacao.ts:186-187` | Cobre seções 2D, notas `<aside class="notes">`, tabelas, títulos, código, listas, blockquote, `<video>`/`<iframe>` de provedor, `<figure>/<figcaption>`, imagens `data:`→asset, `$$…$$`/`\[…\]`, diretivas. **Falta:** SVG inline preservado (backend tokeniza, `reveal-html/media-math.js:1-38`; frontend remove tags, `revealHtml.ts:31-40`); `<canvas>` com placeholder (`media-math.js:40-58`); conversão de ambientes `align/gather` (`media-math.js:60-120`); `data-background-*`/`revealMeta` (`reveal-html-adapter.js:14-18`); áudio; sanitização real (o frontend só remove `script/style` e faz strip de tags). | PIPELINE | `POST /api/importar/beamer` → `vite/importacao.ts:186-187` | Backend: `reveal-html-adapter.spec.js`, `reveal-html-to-markdown.spec.js`, `presentation-build-reveal-html.spec.js`; 2 goldens. Frontend: `scripts/importadores-formatos.test.mjs:50-81,216-260`; fixture `figuras-legenda-reveal/*.html` **não usada por teste** | **frontend já cobre o essencial; migrar P** (SVG inline e math de ambiente) |
| **shared** (infra, não é formato) | — | Parcial: só o `video-embed` foi portado (`src/lib/blocos/video/embed.ts:1-6` declara a portagem). Não há manifesto de mídia, crop, layout-engine, figure-html nem table-classifier no frontend novo | Recursos do `shared`: manifesto `localasset://` (`media-manifest.js:1-17,103-120`), dialetos de recorte `srcRect`/`fo:clip` (`crop-dialects.js:19-101`), layout/colunas/colagem (`layout-emit.js:343-407`), markdown intermediário (`markdown-intermediate.js`), figure-html, table-classifier, video-embed. O frontend novo tem o seu próprio parser de figuras/tabelas e o port do video-embed, mas **nenhum suporte a `localasset://`** (grep 0). | Importado por beamer/pptx/odp/markdown e pelo build service | Nenhum equivalente; o `video-embed` é o único reaproveitado | Backend: `media-manifest.spec.js`, `crop-dialects.spec.js`, `image-crop.spec.js`, `localasset-ref.spec.js`, `layout-engine.spec.js`, `table-classifier.spec.js`, `video-embed.spec.js`. Frontend: `scripts/importadores-formatos.test.mjs` (vídeo no reveal), `src/lib/blocos/video/embed.ts` (sem teste próprio localizado) | **sem uso isolado: remover junto com o pipeline** (o manifesto e o crop só existem para o legado) |
| **source-code** | `.bib .c .cc .cpp .cxx .go .h .hpp .htm .html .java .jl .js .json .jsx .org .py .r .rb .rs .sh .sql .tex .toml .ts .tsx .txt .xml .yaml .yml` | Sim: `src/lib/importacao/auxiliares.ts:53-76` (`converterCodigoAvulso`), mas com lista menor (`:17-43`): py/js/ts/c/h/cpp/java/cs/go/rs/rb/php/r/f90/f95/m/sql/sh/bash | Backend: 1 slide `code` por arquivo, linguagem por extensão, escape HTML (`source-code-adapter.js:45-93`). Frontend: bloco `codigo` com `executar: true` (`auxiliares.ts:60-73`). **Falta:** extensões `.jl .json .htm/.html .tex .toml .txt .xml .yaml/.yml .bib` (backend → linguagem; frontend → “Formato não suportado” se for o principal). O frontend cobre mais linguagens (C#, PHP, Fortran, MATLAB). | PIPELINE | `POST /api/importar/beamer` → `vite/importacao.ts:192-195` | Backend: `presentation-build-source-code.spec.js`; 5 goldens (`aula_01...`). Frontend: `scripts/importadores-formatos.test.mjs:144-159`; sem fixture de código | **frontend já cobre o principal** (P: completar a lista de extensões) |
| **video** | `.mp4 .webm .mov .m4v .ogg .ogv .avi .mkv` | **Não** como arquivo. Existe bloco `video` por URL/path (`src/lib/blocos/video/modelo.ts:1-20`) e o importador Reveal aceita `<video>/<iframe>` (`revealHtml.ts:245-259`), mas `arquivoValido`/`selecionarArquivoPrincipal` só aceitam imagem (`src/lib/deck/projetos.ts:19-32,57`; `vite/importacao.ts:136,149-151`) | Backend: 1 slide markdown com `<video controls src="/api/presentation-builder/batches/.../files/...">` + asset (`video-adapter.js:51-93`). O frontend não tem storage de vídeo em projeto (só `imagens/` e `modelos/`, `src/lib/deck/projetos.ts:143`). | PIPELINE | Ninguém hoje; migrar exigiria upload/armazenamento de vídeo no navegador (novo caminho, não é só parser) | Backend: `presentation-build-video-embed.spec.js`, `video-embed.spec.js` (embed por URL); adaptador de arquivo sem teste dedicado e fora dos goldens (`golden-fixtures.mjs:283-289`). Frontend: nenhum teste de importação de vídeo-arquivo | **sem uso: não migrar** (M se o produto quiser upload de vídeo); remover com o legado |

## (a) Rotas do backend ligadas a parsers e quem as chama hoje

| Rota | O que faz | Consumidor no frontend novo | Consumidor legado |
|---|---|---|---|
| `POST /api/presentation-builder/batches` | cria lote de upload (`presentationBuilder.js:38-42`) | **nenhum** | `presentationBuilderApi.ts:445` |
| `POST /api/presentation-builder/batches/:id/files` | anexa arquivos (`:50-55`) | **nenhum** | `:487` |
| `GET /api/presentation-builder/batches/:id/files/:fileId` | serve bytes do lote (`:57-61`) | **nenhum** (o importador local grava assets em `imagens/`) | usado pelas URLs de asset do deck |
| `POST /api/presentation-builder/batches/:id/parse` | **executa todos os adaptadores** (`:63-67`) | **nenhum** | `:563` via `stores/presentation-builder/batchSyncHelpers.ts:38-77` |
| `GET /api/presentation-builder/batches/:id/progress` | progresso do parse (`:69-73`) | **nenhum** | `:585` |
| `PATCH .../files/order`, `DELETE .../files/:fileId`, `DELETE .../batches/:id` | gerir lote (`:75-92`) | **nenhum** | `presentationBuilderApi.ts:506,529,546` |
| `POST /api/presentation-builder/build` | parse (se preciso) + montagem final (`:94-98`) | **nenhum** | `:602` |
| `GET /api/lesson/:lessonId` | markdown → apresentação (`lesson.js:21`; `lessonParserService.js:135`) | **nenhum** (grep `/api/lesson` em `src/` = 0) | `loadPresentation.ts:241` |
| `GET /api/lesson/:lessonId/asset/:filename` | asset de aula (`lesson.js:26-31`) | **nenhum** | `loadPresentation.ts`/viewer |
| `GET /api/assets/:assetId` | asset registrado pelo builder (`app.js:137-140`; `routes/assets.js:35`) | **nenhum** | `presentationBuilderApi.ts:653`, `preparePresentationForViewer.ts:126` |
| `POST /api/upload`, `GET /api/file/:id` | arquivo efêmero (`routes/upload.js`) | **nenhum** | fluxo de materiais do legado |

Rotas que o frontend novo chama e que **não** são do backend:
`POST/GET/DELETE /api/importar/beamer[/:token]`
(`vite/servico.ts:369-386`), `/api/projetos*`, `/api/pdf`,
`/api/workspace`, `/api/status`, `/api/projetos-config` — todas do serviço local
do Vite. As únicas rotas realmente servidas pelo backend usadas pelo frontend
novo são `/api/auth`, `/api/code-activity`, `/api/live-activity` e
`/api/modelos3d` (grep `/api/` em `src/`), nenhuma delas de parser.

## (b) O que `aula-exemplo/` e os goldens cobrem que as fixtures do frontend não cobrem

**Corpus `nuwell-backend/aula-exemplo/`** — 58 arquivos: 15 `.md`, 14 `.tex`
(7 capítulos + 7 arquivos independentes), 3 `.csv`, 3 `.bib`, 1 `.ipynb`, 1 `.pptx`,
2 `.html`, 5 arquivos de código (`.jl/.py/.cpp/.sql/.go`), 14 imagens
(11 `.jpg`, 2 `.webp`, 1 `.png`; o 15º `.md` é `CREDITOS.md`). **Não há `.odp`, `.org` nem
vídeo.** `aula-tikz-test/` está vazia e não existe `aula-07`.

**Goldens** — 41 JSON: beamer 14, markdown 15, csv 3, jupyter 1, pptx 1,
reveal-html 2, source-code 5. O golden de beamer é um array de slides
(`parser-snapshots.spec.js:44-58`); os demais são
`{parserVersion,title,slides,linkedAssets,diagnostics}` com `content` em
markdown/HTML, e não blocos NDJSON (`parser-snapshots-extra.spec.js:7-20`).
`linkedAssets` é sempre `[]`; atividades ficam em `inlineActivities` e o
relógio em `clock`. ODP/org/image/video estão fora por escrito
(`scripts/golden-fixtures.mjs:267-290`).

**O que o corpus/goldens cobrem e as fixtures do frontend não:**

- **Jupyter real** (1 notebook com saída de imagem) e **PPTX real** (1 deck de
  planetas) — o frontend só tem ZIPs sintéticos montados inline
  (`scripts/importadores-formatos.test.mjs:83-143`).
- **Source-code nas 5 linguagens** (`aula-01-hello-world/slide-*.{jl,py,cpp,sql,go}`),
  com goldens linha a linha — o frontend testa a conversão, mas sem fixture.
- **CSV avulso** (`aula-13-tabelas/*.csv`, `aula-09.../planetas.csv`) e o widget
  `:::table` de `tabelas-markdown.md` — o frontend não tem importador de CSV.
- **Markdown e Beamer avançados**: quiz (`aula-03`), resposta aberta
  (`aula-04`), clock (`aula-16`), mermaid (`aula-17`), figuras com legenda/fonte
  (`aula-10`), matrizes/determinante/Gauss/EDOs/Newton/campo vetorial
  (`aula-11/12/14/99`), pgfplots (`aula-pgfplots-test`) e o Beamer composto com
  `\input` de 7 capítulos + `.bib` (`aula-08.../arquivo composto`). As fixtures
  do frontend cobrem 2 Beamer simples, 1 Beamer de figuras/citações, 1 físico,
  1 markdown de figuras e 1 de tabelas — **não** cobrem quiz/open-response/
  clock/mermaid, nem os capítulos compostos, nem pgfplots.
- **Citações/bibliografia com `.bib` real** e **TikZ/pgfplots** no Beamer.
- **`reveal` "relatório da missão"** (`aula-06.../exemplo-relatorio-missao.html`),
  ausente das fixtures do frontend (que só têm `figcaption`).

**O que o frontend cobre e o backend não tem golden:** nenhum `.odp`, `.org`,
imagem ou vídeo; portanto mudanças nesses adaptadores do backend não têm rede de
caracterização. Além disso, as fixtures do frontend são em boa parte **cópias
parciais** do corpus: comparando por nome de arquivo, 8 dos 13 textuais são
byte-a-byte iguais; `planetas.csv` e `tabelas-markdown.md` foram reescritos e
`exercicios-fisica.tex`/`gravidade-planetas.csv` não existem com esse nome no
corpus do backend — elas reduzem o corpus, quase não acrescentam casos novos.

## (c) Recomendação de migração, em ordem, com esforço

Pré-condição: **não remover nada do backend antes do corte do legado (5.6)**.
Hoje o único consumidor de `/api/presentation-builder/*` e `/api/lesson/*` é o
`nuwell-frontend`; o frontend novo não chama nenhuma dessas rotas.

1. **P — Fechar a importação no navegador (bloqueador do ADR-001).** Os
   conversores de `src/lib/importacao/` já são TypeScript puro (sem `fs`/DOM,
   `comum.ts:1-3`) e só são usados pelo Node em `vite/importacao.ts`. Falta
   executá-los no cliente (Web Worker), gravar assets/`deck.ndjson` no
   armazenamento do navegador e liberar `ACCEPT_IMPORT` quando
   `ehNavegador` (`DashboardDialogs.svelte:82-83,446-451`). Sem isso, o site
   estático continua só importando `.ndjson/.json`. Esforço **M**.
2. **P — Paridade de Markdown no importador novo:** `:::table` (tabela markdown
   e `source=`/csv), `:::clock`, `:::video`, `id`/`@fig:` com numeração e listas
   aninhadas (`markdown.ts:44-50`, `parserMarkdown.ts:251-312`). Cada item é
   **P**; o conjunto é **P/M**. É o maior ganho de paridade por esforço.
3. **P — Jupyter:** outputs `text/html` (DataFrame→tabela) e `error`
   (`notebook-outputs.js:255-333`) no `jupyter.ts:104-130`. **P**.
4. **P/M — Renderização de Mermaid:** hoje não existe em `src/` (grep 0). Opções:
   (a) renderizar no cliente (biblioteca Mermaid, **M**), (b) manter um serviço
   mínimo de render (Kroki) no backend e consumi-lo, (c) importar a cerca `mermaid` como
   código com aviso (**P**, mas perde o diagrama). Decidir junto com 5.2.
5. **M — Matemática de Office:** OMML (`pptx/omml-parser.js`) e StarMath
   (`odp/odp-math.js`) no importador novo. Sem isso, decks com equações em
   PowerPoint/Impress perdem as fórmulas. **M** cada.
6. **M — Geometria de Office (opcional):** colunas/colagem/`z-index`, recorte,
   rotação e background (`layout-emit.js:343-407`, `crop-dialects.js:19-101`) não
   têm representação no modelo de blocos atual. Migrar só se houver requisito de
   fidelidade visual; caso contrário, documentar a perda e manter o aviso.
   **M** (G se colagem/colunas forem requisito de fidelidade).
7. **P — Extensões e formatos pequenos:** completar a lista de código
   (`auxiliares.ts:17-43`), aceitar `bmp` (`comum.ts:17-25`), SVG inline e
   matemática de ambiente no Reveal (`revealHtml.ts:31-40`), overlays do Beamer
   como etapas (exige um campo de etapa no modelo; `slideFragments.ts` hoje
   fragmenta por granularidade, não por marcação). **P** cada; overlays **M**.
8. **M — Rede de segurança:** portar os 41 goldens do backend para snapshots
   semânticos dos conversores do frontend (entrada = mesmo corpus, saída =
   blocos), começando por markdown/beamer/jupyter/pptx. **M**.
9. **P (condicionado) — Depois do corte do legado (5.6):** remover `presentation-builder`,
   `lessonParserService`/`/api/lesson` e os adaptadores sem consumidor. O
   `csv` e o `video`-arquivo podem ser removidos sem migração se o produto não
   os quiser (o frontend novo não os oferece); `image`, `org` e `source-code`
   podem sair porque já têm equivalente; `beamer`, `markdown`, `jupyter`,
   `pptx`, `odp` e `reveal` só saem depois dos passos 1-8.

## (d) Riscos

1. **Remover o backend antes do 5.6 quebra o app em produção.** O legado usa
   builder e lesson; `PLANO-PUBLICACAO.md:141` já proíbe apagar legado antes do
   aceite de 5.6. O backend também copia `aula-exemplo/` para a imagem de
   produção (`nuwell-backend/Dockerfile:56`), então a rota `/api/lesson` continua
   servível no deploy.
2. **O contrato `localasset://` fica órfão.** O produtor é o legado
   (`slimOfficeArchive.ts:45,287`) e o consumidor de recorte é o legado
   (`localMediaCrop.ts:35-56`). O frontend novo não o entende (grep 0). Se o
   backend sair primeiro, decks antigos com mídia local quebram; se o legado sair
   primeiro, o manifesto/crop do backend vira código morto.
3. **Perda silenciosa de conteúdo na migração de decks.** O importador novo
   achata overlays (`beamer.ts:745-746`), ignora OMML/StarMath, `srcRect`,
   rotação, colagem/`z-index` e SVG inline do Reveal. São perdas que não geram
   erro: o deck “abre”, mas diferente.
4. **Mermaid não tem renderizador no frontend novo.** Se o backend for removido
   sem o passo 4, a cerca `mermaid` vira código em todos os decks novos.
5. **Sem importador no navegador, o site estático não importa nada além de
   NDJSON.** Qualquer remoção de backend antes do passo 1 deixa a importação
   multi-formato inacessível ao usuário final (produção usa
   `modoArmazenamento = 'navegador'`, `modoArmazenamento.svelte.ts:4`).
6. **Cobertura assimétrica:** ODP/org/image/video não têm golden no backend
   (`golden-fixtures.mjs:267-290`) e o frontend não tem fixture real de
   jupyter/pptx/odp/reveal/csv/código. Mudanças nesses pontos hoje passam sem
   teste de caracterização dos dois lados.
7. **Rotas caras e públicas:** `POST /api/presentation-builder/*` aceita até 50
   arquivos de 25 MB (`routes/presentationBuilder.js:15-21`), dispara
   ImageMagick (`src/utils/image-crop.js:4-28`) e chamadas ao Kroki
   (`krokiClient.js:1-60`). Há apenas o rate limit global de 15 min
   (`app.js:103-109`) e `abuseContainment`; o 5.1 pede limite por IP/sessão,
   cotas e fila para rotas caras.
8. **Bug de aceitação:** a UI aceita `.pdf` (`DashboardDialogs.svelte:82`), mas
   `converterPorFormato` (`vite/importacao.ts:161-201`) não tem branch para PDF —
   o usuário recebe “Formato não suportado”. Corrigir junto com o passo 1.
9. **Duplicação de comportamento:** os mesmos formatos são convertidos por dois
   códigos independentes (backend e frontend). Cada correção de recurso precisa
   ser feita duas vezes até o corte; os goldens do backend não valem para o
   frontend porque o modelo de saída é outro (HTML/markdown vs. blocos NDJSON).

## Não verificado

- Se o `nuwell-frontend` legado ainda está publicado/em uso em produção
  (o código e as chamadas existem; não consultei deploy).
- Se algum cliente externo (fora dos dois frontends) consome
  `/api/presentation-builder/*` ou `/api/lesson/*`.
- Cobertura real de OMML/StarMath nos decks dos professores (não há corpus).
- O conteúdo de `scripts/monitor-fonte.test.mjs` e a paridade do caminho
  “fonte ao vivo” (`vite/monitorFonte.ts`), que reusa os conversores mas não foi
  exercitado nesta análise.
