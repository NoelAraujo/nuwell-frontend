# Relatório de código morto e dependências (item 6.3)

Data: 2026-11-29 · análise original no HEAD `1379521` · remoções de alta confiança aplicadas no worktree `.ws/morto-rem` (HEAD `1f86d5c`) em 2026-11-29.

## Escopo e método

- Foram analisados 980 arquivos de `src/`, `scripts/`, `vite/` e configs da raiz, incluindo
  591 módulos de `src/` (`.ts`, `.svelte.ts`, `.svelte` e `.js`).
- `scripts/relatorio-morto.mjs` usa o compilador TypeScript já instalado para montar o grafo de
  imports/reexports, resolver `$lib`, extensões, `import()`, `require`, `new URL(..., import.meta.url)`
  e `import.meta.glob`, e para cruzar os 40 pacotes diretos do `package.json`.
- `scripts/relatorio-duplicacao.mjs` compara janelas de 30 linhas não vazias (após `trim` e
  colapso de espaços) em arquivos distintos de `src/`.
- As duas análises são leves e foram executadas uma por vez, com heap limitado a 1 GiB. O
  limitador compartilhado respondeu 75 (lock ocupado por outro grupo) durante toda a sessão;
  o lock não foi removido. Nenhum teste ou navegador foi executado.
- Repro: `NODE_OPTIONS=--max-old-space-size=1024 node scripts/relatorio-morto.mjs` e
  `NODE_OPTIONS=--max-old-space-size=1024 node scripts/relatorio-duplicacao.mjs`.
  Os dois scripts passam no ESLint.

## Resumo

| Frente | Resultado | Confiança |
| --- | --- | --- |
| Dependências sem uso | 1 de 40: `mermaid` | alta no código; ver ressalva de roadmap |
| Arquivos de `src/` fora do grafo | 25; 10 candidatos a morto, 11 `.d.ts` ambientais, 2 usados só por teste, 2 intencionais/limítrofes | alta para os 10 |
| Exports nunca importados | 486 sinalizações: 21 de confiança alta, 347 médias, 118 baixas | alta para os 21 |
| Duplicação exata ≥ 30 linhas | 1 par (`Determinante.svelte` × `Limite.svelte`) | alta |

## (a) Dependências do `package.json` sem uso

### Achado

| Pacote | Evidência | Confiança |
| --- | --- | --- |
| `mermaid` (produção) | 0 ocorrências em `src/`, `scripts/`, `vite/` e configs, incluindo `import()`, `require()`, template strings, CSS e HTML. Só aparece em `package.json`, lockfile, `THIRD-PARTY-NOTICES.md` e no plano 5.4 (serviço Kroki futuro). O próprio `docs/PARIDADE-PARSERS-FRONTEND-BACKEND.md` registra “sem renderizador em `src/` (grep 0)”. | alta |

> **Mantido em 2026-11-29:** o pacote `mermaid` agora é usado em `src/lib/mermaid`; não remover.

Ressalva: `PLANO-PUBLICACAO.md` (5.4) prevê o companion `kroki-mermaid`; se houver intenção de
renderizar Mermaid no cliente, o pacote pode ter sido deixado para o roadmap. Fora esse caso,
não há uso atual.

### Falsos positivos prováveis (não são dependências mortas)

| Pacote | Uso real | Confiança |
| --- | --- | --- |
| `@lezer/common`, `@lezer/lr` | 19 e 9 arquivos de `vendor/tikz-editor` (28 referências no total), empacotados por `build:tikz-core`. | alta |
| `mathjs`, `nerdamer`, `mathjax-full` | `vendor/equation-engine` (`engineMath.js`, `titleMath.js`, `plotRenderer.js`) empacotado por `build:equation-engine`; o script também copia as licenças. | alta |
| `@types/node`, `@types/sortablejs`, `@types/three`, `@types/ws` | Tipos implícitos do `tsconfig`/svelte-check e dos pacotes `sortablejs`, `three` e `ws`. | alta |
| `prettier-plugin-svelte` | Listado em `plugins` de `.prettierrc.json`; não tem import estático. | alta |
| `typescript` | Entra pelo binário `svelte-check` (`npm run check`, `check:ci`) e pelo `tsconfig`; não é importado diretamente por `src/`. | alta |

## (b) Arquivos de `src/` nunca importados a partir das entradas

Entradas consideradas: `src/main.ts`, `src/App.svelte`, `index.html` (scripts de módulo),
334 scripts, 10 arquivos de `vite/`, 3 configs da raiz e os dois `import.meta.glob` de
`src/lib/data/slides.ts`. O grafo também segue `new URL(..., import.meta.url)` (4 workers).

### Candidatos a código morto (confiança alta)

Nenhum destes aparece em `src/`, `scripts/`, `vite/`, `docs/`, configs ou HTML fora do próprio
arquivo (checado por nome e por caminho):

| Arquivo | Linhas | Evidência | Confiança | Status |
| --- | --- | --- | --- | --- |
| `src/lib/workspace/DashboardInspector.svelte` | 382 | 0 imports/0 menções no repositório. | alta | removido em 2026-11-29 |
| `src/lib/blocos/figura/extratorCurvas/palette-helper.ts` | 234 | 0 imports/0 menções; não é usado pelos `.js` vizinhos. | alta | removido em 2026-11-29 |
| `src/lib/blocos/figura/extratorCurvas/curvePipelineTypes.ts` | 141 | 0 imports/0 menções; só tipos, sem consumidor. | alta | removido em 2026-11-29 |
| `src/lib/block-tools/catalog.ts` | 132 | Só é importado por `BlockToolControls.svelte` e `BlockToolPreview.svelte`, ambos mortos abaixo. | alta | removido em 2026-11-29 |
| `src/lib/components/BlockToolPreview.svelte` | 112 | 0 imports/0 menções. | alta | removido em 2026-11-29 |
| `src/lib/components/BlockToolControls.svelte` | 103 | 0 imports/0 menções. | alta | removido em 2026-11-29 |
| `src/lib/components/StructuredListEditor.svelte` | 80 | 0 imports/0 menções. | alta | removido em 2026-11-29 |
| `src/lib/components/BlockAnnotationStudio.svelte` | 70 | 0 imports/0 menções. | alta | removido em 2026-11-29 |
| `src/lib/components/ZoomStepper.svelte` | 59 | 0 imports/0 menções. | alta | removido em 2026-11-29 |
| `src/lib/components/WorkspaceIcon.svelte` | 25 | 0 imports/0 menções (só o próprio `export type WorkspaceIconName`). | alta | removido em 2026-11-29 |

### Fora da lista de remoção (falsos positivos ou caso intencional)

| Arquivo(s) | Motivo | Confiança de que não é morto |
| --- | --- | --- |
| `ambient.d.ts`, `data-extraction.d.ts`, `legend_extractor.d.ts`, `separation_lf_inference.d.ts`, `controlador.d.ts`, `fontes.d.ts`, `modelo.d.ts`, `tikz/proprio/vendor.d.ts`, `types/engine-bundle.d.ts`, `types/hyphenation.d.ts`, `vite-env.d.ts` | Declarações ambientais/companheiras de módulos JS ou de tipos globais (`declare module`, `vite/client`). O TypeScript as usa sem import de módulo. | alta (não remover) |
| `src/lib/components/ImportBeamerDialog.svelte` | Montado por `scripts/importacao-ui-browser.mjs` dentro de HTML gerado (`import Dialog from '/src/...'`); o parser de imports não vê a string. | alta (usado por teste) |
| `src/lib/components/WorkspacePreview.svelte` | Montado por módulo virtual em `scripts/comparacao-render-browser.test.mjs`. | alta (usado por teste) |
| `src/lib/slides/engine/particles.ts` | Só `scripts/flowEngine.test.mjs` importa `PROFILES`/`release`; `core.ts` tem a própria lógica de partículas e não o importa. | média (teste depende dele) |
| `src/lib/block-studio/equacao/graficos/contrato.ts` | O cabeçalho diz explicitamente que é “somente declaração” e “ainda não é importado por nenhum módulo”, à espera da extração 3.4; `docs/MOTOR-EQUACOES-API.md` o descreve. | alta (intencional) |
| `src/lib/block-studio/tabela/dados.ts` | Shim de 2 linhas (`export *`) para `blocos/tabela/dados.ts`; o consumidor real importa o módulo de domínio, não o shim. Pode ser caminho de compatibilidade. | média |

## (c) Exports nunca usados

Método: AST de TypeScript para declarar exports e imports; propagação por `export ... from` e
`export *`; import namespace/dinâmico marca todos os exports do alvo como usados; entradas e
módulos alcançados por glob também. Depois, cada candidato foi conferido por token global:
`mencoesGlobais = 1` significa que o nome só aparece na própria declaração.

- 486 sinalizações brutas; 21 com confiança alta, 347 médias e 118 baixas.
- Médias: 242 tipos, 79 valores e 26 re-exports/linhas compostas. Em geral são exports usados apenas dentro do próprio
  arquivo (o `export` é dispensável) ou nomes que colidem com outros identificadores. Exemplos:
  `StartQuizActivityRequest`, `LIVE_ACTIVITY_KINDS` (`backend/liveActivity.ts`),
  `geometria.ts` (8 exports usados só internamente) e `layout.ts` (8).
- Baixas: exports de arquivos não alcançados (incluindo `contrato.ts` e `.d.ts`) e casos de
  namespace/dinâmico. Não entram na lista de remoção.

### 21 exports de confiança alta (nome só na declaração; nenhum import no repositório)

| Arquivo:linha | Export | Tipo | Status |
| --- | --- | --- | --- |
| `src/lib/backend/authApi.ts:11` | `hasAuthApi` | função | removido em 2026-11-29 |
| `src/lib/backend/codeActivity.ts:18` | `CodeActivityKind` | tipo | removido em 2026-11-29 |
| `src/lib/backend/codeActivity.ts:24` | `LiveActivity` | interface | removido em 2026-11-29 |
| `src/lib/backend/codeActivity.ts:40` | `CodeActivityPayload` | interface | removido em 2026-11-29 |
| `src/lib/backend/codeActivity.ts:53` | `CodeActivitySummary` | tipo | removido em 2026-11-29 |
| `src/lib/backend/codeActivity.ts:58` | `EndCodeActivityRequest` | tipo | removido em 2026-11-29 |
| `src/lib/backend/jwt.ts:86` | `isStudentToken` | função | removido em 2026-11-29 |
| `src/lib/backend/liveActivity.ts:22` | `QuizStudentAnswer` | tipo | removido em 2026-11-29 |
| `src/lib/backend/liveActivity.ts:25` | `OpenResponseStudentEntry` | tipo | removido em 2026-11-29 |
| `src/lib/backend/liveActivity.ts:51` | `isCodeProgress` | função | removido em 2026-11-29 |
| `src/lib/blocos/codigo/aluno/studentIdentity.ts:66` | `clearSessionIdentity` | função | removido em 2026-11-29 |
| `src/lib/blocos/codigo/atividades/studentTypingEngine.ts:705` | `typingPosToLineIndex` | função | removido em 2026-11-29 |
| `src/lib/blocos/codigo/execucao/stdinDetector.ts:338` | `buildSuggestion` | função | removido em 2026-11-29 |
| `src/lib/blocos/figura/recompoerHarmonia.ts:85` | `limparCacheHarmonia` | função | removido em 2026-11-29 |
| `src/lib/estatisticas/api.ts:63` | `SemanaEstatisticas` | tipo | removido em 2026-11-29 |
| `src/lib/importacao/beamer-validacao.ts:76` | `validarDadosDeBloco` | função | mantido: `src/lib/importacao/` está com outro agente |
| `src/lib/markdown/tipos.ts:146` | `MAPA_SINTAXE_BLOCOS` | const | removido em 2026-11-29 |
| `src/lib/markdown/tipos.ts:176` | `CHAVES_APARENCIA_DIRETIVA` | const | removido em 2026-11-29 |
| `src/lib/math/annotations/layout.ts:390` | `RotaConectorMargem` | tipo | removido em 2026-11-29 |
| `src/lib/tikz/proprio/rotulos-canvas.ts:120` | `desenharRotulosCanvas` | função | removido em 2026-11-29 |
| `src/lib/workspace/filtros.ts:4` | `ModoFiltroDashboard` | tipo | removido em 2026-11-29 |

Para todos, a remoção segura é retirar apenas a palavra `export` (ou a declaração, quando ela
também não é usada internamente). `hasAuthApi`, `isStudentToken`, `isCodeProgress`,
`clearSessionIdentity`, `typingPosToLineIndex`, `buildSuggestion`, `limparCacheHarmonia` e
`desenharRotulosCanvas` têm corpo e podem ser removidos por inteiro; os demais são tipos/consts.

## (d) Duplicação grosseira

Critério: 30 ou mais linhas não vazias idênticas após normalização de espaços, em arquivos
distintos. Foram comparados 513 arquivos de `src/` (`.ts`, `.svelte.ts`, `.svelte`, `.js`,
`.css`, `.html`), sem os bundles gerados.

| Arquivo A | Arquivo B | Trecho | Evidência |
| --- | --- | --- | --- |
| `src/lib/block-studio/equacao/determinante/Determinante.svelte:48–83` | `src/lib/block-studio/equacao/limite/Limite.svelte:37–72` | 30 linhas não vazias / 845 caracteres, de `const noInicio = $derived(...)` até `<svelte:window onkeydowncapture={teclas} />` | bloco idêntico linha a linha após a normalização; confiança alta |

Não foi encontrado outro bloco exato com esse tamanho. A duplicação é a navegação por passos
(`noInicio`, `noFim`, `ir`, `confirmarCampo`, `teclas`) e o componente poderia compartilhar um
helper/action. Nada foi alterado.

## (e) Falsos positivos prováveis

- **Imports dinâmicos** (`import()` aparece 144 vezes em `src/`, incluindo tipos/comentários):
  `SobDemanda`/`{#await import(...)}` e
  `new URL(..., import.meta.url)` (4 workers) foram tratados como arestas; import namespace
  marca todos os exports do alvo como usados. Isso é conservador e pode esconder exports
  mortos em módulos carregados sob demanda, mas evita remoções erradas.
- **`import.meta.glob`**: só dois padrões, ambos de assets em `/examples/tour-nuwell/`, em
  `src/lib/data/slides.ts`; nenhum módulo de `src/` é carregado por glob.
- **Testes**: `ImportBeamerDialog.svelte`, `WorkspacePreview.svelte` e `particles.ts` só têm
  consumidores em testes; não são código morto enquanto os testes existirem.
- **`.d.ts` ambientais**: 11 arquivos citados acima; o grafo de imports não os visita porque
  são declarações, não módulos executáveis.
- **Build/vendor**: `@lezer/*`, `mathjs`, `nerdamer`, `mathjax-full` entram por fontes de
  `vendor/` empacotadas por scripts; `prettier-plugin-svelte` entra por config.
- **Bundles gerados**: `engine.bundle.js` (3,5 MB), `plotly.min.js` (4,8 MB) e
  `vendor/picoc.umd.js` foram excluídos da análise; são artefatos de build, não código nosso.
- **Intencionais**: `contrato.ts` (previsto para 3.4) e o shim `block-studio/tabela/dados.ts`
  não devem ser removidos só porque o grafo não os alcança.

## Lista priorizada — “seguro remover” (somente confiança alta)

1. **21 exports listados em (c)** — **feito em 2026-11-29:** 20 removidos (com os helpers internos
   que ficaram sem uso: `removerChave` em `studentIdentity.ts` e `EXAMPLE_BY_LANGUAGE` em
   `stdinDetector.ts`). `validarDadosDeBloco` foi mantido porque `src/lib/importacao/` está com
   outro agente.
2. **`palette-helper.ts` e `curvePipelineTypes.ts`** — **feito em 2026-11-29:** ambos removidos;
   reconfirmado que não havia imports (inclusive por barrel/glob).
3. **Cluster de UI morto** — **feito em 2026-11-29:** os 8 arquivos removidos em conjunto
   (`DashboardInspector.svelte`, `BlockAnnotationStudio.svelte`, `BlockToolControls.svelte`,
   `BlockToolPreview.svelte`, `StructuredListEditor.svelte`, `WorkspaceIcon.svelte`,
   `ZoomStepper.svelte` e `block-tools/catalog.ts`); o diretório `src/lib/block-tools/` ficou vazio
   e foi removido.
4. **`mermaid` do `package.json`** — **mantido em 2026-11-29:** agora é usado em
   `src/lib/mermaid`; não faz parte desta remoção.

### Mantidos por precaução (não remover nesta rodada)

- `src/lib/importacao/beamer-validacao.ts` → `validarDadosDeBloco`: área sob responsabilidade de
  outro agente.
- `SuggestionStrings` e `exampleFromLine` (`stdinDetector.ts`), `LiveActivityType`
  (`codeActivity.ts`): continuam exportados, mas são exports de confiança média (fora da lista de
  remoção); `exampleFromLine` segue usado por testes/consumidores eventuais do módulo.
- `src/lib/components/block-tool-preview.css` e `src/lib/components/zoom-stepper.css`: ficaram
  órfãos com a remoção de `BlockToolPreview.svelte`/`ZoomStepper.svelte`, mas não estavam listados
  no relatório; mantidos por escopo e registrados como candidatos a limpeza futura.

Não entram na lista: `contrato.ts`, `block-studio/tabela/dados.ts`, os 11 `.d.ts`, os três
arquivos usados só por testes e os 347 exports de confiança média.

## (f) Verificação após as remoções (2026-11-29)

- Reconfirmação por grep em `src/`, `scripts/`, `vite/`, configs, HTML, `import.meta.glob` e
  strings dinâmicas antes de cada lote; nenhum uso externo restante.
- `npm run check:ci`: **0 erros** após o lote 1 e após os lotes 2–4 (os 4 avisos são
  pré-existentes).
- Testes (`npm test -- <arquivo>`, um por vez, sob o limitador de memória):
  - `scripts/atividade-backend.test.mjs` — 15/15.
  - `scripts/codigo-backend.test.mjs` — 7/8; a única falha é ambiental (o `systemd-run` do
    limitador não repassa `BACKEND_DIR`, necessário para gerar contratos no teste).
  - `scripts/professor-tofu.test.mjs` — 1 falha pré-existente no reuso de token TOFU,
    reproduzida igualmente no HEAD limpo (`git archive`), sem relação com as remoções.
  - `scripts/codigo-motores.test.mjs`, `scripts/estatisticas.test.mjs`,
    `scripts/annotations-layout.test.mjs`, `scripts/dashboard-projetos.test.mjs` e
    `scripts/markdown-projecao.test.mjs` — passaram.
  - `scripts/executarCodigo.test.mjs` — 9/11; as 2 falhas (Worker sem rede e cascata remota
    Judge0/Wandbox) também ocorrem no HEAD limpo.
  - `scripts/tikz-rotulos-canvas-browser.test.mjs` — passou após copiar `katex` para um
    `node_modules` local, pois o Vite recusava o caminho real do symlink (fora do allow list).
- Não foram rodados os testes de integração que exigem backend real (`*integracao-real*`) nem a
  suíte inteira (o teto de 4 GiB já estoura no baseline).
