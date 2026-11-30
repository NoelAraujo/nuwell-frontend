# Fronteira entre interface e cálculo do motor de equações (TAREFA 3.4)

Documento de mapeamento. **Nada é extraído nesta etapa**: o código continua em
`vendor/equation-engine/` e em `src/lib/block-studio/equacao/`. O objetivo é
dizer, por família, o que vai para o pacote `motor`, o que fica no frontend e
em que ordem extrair. Depende do contrato fechado em
[`docs/MOTOR-EQUACOES-API.md`](MOTOR-EQUACOES-API.md).

Método: inspeção estática do código-fonte (TAREFA 3.2 já provou que
classificação e ações rodam em Node, sem DOM). Nenhuma renderização foi
executada para escrever este documento.

## 1. Como o mapa foi levantado

Comandos usados (globais, sem abrir o bundle gerado):

```sh
grep -rn --exclude=engine.bundle.js --exclude=plotly.min.js \
  -E "document\.|window\.|HTMLElement|requestAnimationFrame|Plotly|getContext|createElement|querySelector|ResizeObserver|new Image" \
  vendor/equation-engine src/lib/block-studio/equacao

grep -rn --include=*.ts --include=*.js --include=*.svelte \
  -E "from ['\"]three|@three" vendor/equation-engine src/lib/block-studio/equacao
```

- `engine.bundle.js` e `plotly.min.js` são artefatos de build, não fonte. O alvo
  da extração é `vendor/equation-engine/origem/` + os adaptadores `*.js` da raiz.
- **Three.js:** nenhuma ocorrência em `vendor/equation-engine/` nem em
  `src/lib/block-studio/equacao/`. O `three` do `package.json` pertence a
  outros pontos do app e não entra nesta fronteira.
- Canvas 2D aparece em duas famílias (EDO e campo vetorial 2D); o 3D do motor é
  Plotly, não Three/canvas.

## 2. Inventário de dependências

### 2.1 Camada de render do vendor (fica no frontend)

| arquivo | dependência | uso |
| --- | --- | --- |
| `plotRenderer.js` | DOM + Plotly | `renderCandidate`, container, `plotly.newPlot/relayout/purge`, `AbortSignal` |
| `bridge.js` | DOM + Plotly + canvas | `renderEngineCandidate`, `document.createElement('canvas')`, `ResizeObserver`, heatmap, região viável, export |
| `engineRuntime.js` | DOM + Plotly | injeta `<script src="plotly.min.js">` e lê `globalThis.Plotly` |
| `presentation.js` | DOM + Plotly | `window.matchMedia`, `pointerup`, `document.hidden`, relayout/restyle, câmera e rotação 3D |
| `titleMath.js` | DOM + KaTeX + MathJax | título misto texto/LaTeX, SVG via MathJax, `canvas` para medir |
| `exportFigure.js` | DOM + Plotly + canvas | SVG/PNG, `Image`, `canvas.toDataURL`, fundo |
| `fontScale.js` | DOM + Plotly | escala de fontes no layout vivo |
| `origem/.../math-modules/matrix-heatmap.js` | DOM + Plotly + KaTeX + CSS | grade do heatmap, `document`, estilos, `ensurePlotly` |
| `origem/.../shared/heatmap-accent-scale.js` | DOM | lê `documentElement[data-accent]/[data-theme]` |
| `origem/.../ode-field/ode-field-engine.js` | DOM + canvas + rAF | 3 camadas de canvas, offscreen, `requestAnimationFrame`, tokens do host |
| `origem/.../ode-field/{particle-engine,solution-cache,streamlines}.js` | canvas/rAF | animação, trajetórias, cache de soluções |
| `origem/.../vector-field/vector-field-engine.js` | DOM + canvas + rAF | 2 camadas, `getContext('2d')`, partículas |
| `origem/.../math-engine/plot-engine-core.js` | DOM + Plotly | `Plotly.newPlot`, `getBrowserDocument`, layout |
| `origem/.../plots/basic-plots.js` | Plotly (layout) + mathjs | amostragem **e** montagem de traces/layout no mesmo arquivo |
| `origem/.../plots/integral-plots.js` | Plotly + mathjs/nerdamer | amostras, regiões e traces |
| `origem/.../plots/pde-plots.js` | Plotly + mathjs | grade, animação de calor, traces |
| `origem/.../plots/vector-plots.js` | Plotly + mathjs | amostras de campo e traces 3D |
| `origem/.../shared/feasible-region-plotly.js` | Plotly | traces/layout da região viável |
| `origem/.../monitoring/monitor.ts` | `fetch` DEV + `localStorage` | `sendToDevSink` sob `import.meta.env.DEV`; `probeStorage` |
| `origem/.../browser/platform.ts` | DOM | `document`, storage, `window` |

### 2.2 Camada sem DOM do vendor (candidata ao pacote `motor`)

| arquivo | por que é Node-safe |
| --- | --- |
| `origem/.../parse/*` | tokenizer/parser/AST/printer puros |
| `origem/.../math-engine/{analysis,expression-parser,equation-validator-core,equation-classifier,domain-parser,ode-pattern-matcher,implicit-quadric-solver,variable-analyzer}` | parsing/validação/classificação; mathjs é dependência matemática, não DOM |
| `origem/.../math-engine/equation-type-registry.js` + `types/*` | registro e detectores; capturam exceções |
| `origem/.../components/overlays/shared/figureConfig/figureConfigSchemas.ts` | schemas puros (só texto/menus; sem DOM) |
| `origem/.../modules/{limit-engine,limit-classifier,matrix-parser,summation-example,product-example}` | cálculo puro (nerdamer/mathjs) |
| `origem/.../modules/{determinant,matrix-product,gaussian,newton-raphson,simplex}/*` | solvers puros |
| `origem/.../math-modules/nerdamer-{calculus,limit}-adapter` | nerdamer/mathjs; requer endurecimento (API §7) |
| `origem/.../ode-field/{ode-from-candidate,ode-math}` | matemática pura; `ode-math` tem `new Function` latente a remover |
| `origem/.../vector-field/{vector-field-from-candidate,field-expressions}` | matemática pura |
| `origem/.../math-engine/plots/scene-aspect.js`, `overlays/plot/candidateAspect.ts` | política pura de aspecto (entra no frontend, mas não tem DOM) |
| `origem/.../math/{heatmapChromeSize,shared/format,shared/linear-notation,shared/heatmap-palettes,runtimeI18n}` | utilitários puros; parte é apresentação (ver §4.2) |
| `origem/.../i18n/*.json` | dicionários; podem ficar no frontend |

### 2.3 Frontend Svelte/TS (`src/lib/block-studio/equacao`)

| grupo | arquivos | dependência |
| --- | --- | --- |
| casca do estúdio | `Equacao{Acoes,Anotacoes,Anotada,Config,Controles,Edicao,Ferramentas,Grafico,HeatmapConfig,HeatmapPreview,MapaCalor,OpcoesAvancadas,PaletaDropdown,Previa,Preview}.svelte`, `MenuEquacao.svelte`, `FiguraEquacao{Dialog,Host}.svelte`, `Resolucao{Dialog,Host}.svelte`, `CamposDoEsquema.svelte`, `SeletorConfig.svelte`, `ZoomTexto.svelte` | Svelte 5, DOM, KaTeX, controles |
| cálculo/apresentação por família | `determinante/Determinante.svelte`, `limite/Limite.svelte`, `newtonRaphson/NewtonRaphson.svelte`, `produtoMatricial/ProdutoMatricial.svelte`, `somatorio/Somatorio.svelte`, `simplex/Simplex.svelte`, `sistemaLinear/*.svelte` | DOM, KaTeX, SVG |
| modelos puros já separados | `sistemaLinear/{cramer,gauss,grafico,graficoSvg,formatacao,entrada}.ts`, `produtoMatricial/modelo.ts`, `graficos/receita.ts`, `etapas.ts` | sem DOM (graficoSvg devolve string SVG) |
| orquestração do motor | `graficos/index.ts`, `graficos/tipos.ts`, `heatmap/render.ts`, `heatmap/assinatura.ts`, `figuraDeTexto.ts`, `busca.ts` | `index.ts` importa o bundle dinamicamente e expõe `renderizarCandidato(container: HTMLElement)`; `tipos.ts` só tem tipos |
| ciclo de vida de canvas | `visualizacaoCanvas.svelte.ts`, `visualizacao.ts`, `estadoVisualizacao.ts`, `ui.svelte.ts` | Svelte runes, `ResizeObserver`, `document` |

## 3. Mapa por família

Legenda de esforço: **P** ≤ 1 dia, **M** 1–3 dias, **G** > 3 dias (inclui
refatoração de arquivos que hoje misturam cálculo e Plotly).

| família / tipo | detecção + cálculo (vai para `motor`) | render/controles (fica no frontend) | dados que cruzam | esforço |
| --- | --- | --- | --- | --- |
| `determinant` | `matrix-parser.ts`, `determinant-engine.ts`, `types/determinant-type.js` | `Determinante.svelte`, `sistemaLinear/MiniDeterminante.svelte`, `PassoCramer.svelte` (KaTeX) | `matrixRows`, `expansion`, passos `{latex,texto}` | **P** |
| `matrix_product` | `matrix-product-engine.ts`, `types/matrix-product-type.js` | `ProdutoMatricial.svelte` + `produtoMatricial/modelo.ts` (destaques/células) | matrizes, passos por célula | **P** |
| `summation` | `summation-example.ts`, `types/summation-type.js` | `Somatorio.svelte` (KaTeX, passos) | `sumAnalysis`, `total`, termos | **P** |
| `gaussian` | `gaussian-core.ts`, `types/gaussian-type.js` | `SistemaLinear.svelte` + `gauss.ts`/`cramer.ts`/`grafico.ts`/`graficoSvg.ts`; apresentação de pivôs/fases | `solution`, `steps`, matriz final | **M** |
| `root_finding` | `newton-raphson-engine.ts`, `types/root-finding-type.js` | `NewtonRaphson.svelte` (sliders `x0`, iterações, domínio) | raízes, iterados, convergência | **M** |
| `limit` | `limit-engine.ts`, `limit-classifier.ts`, `nerdamer-limit-adapter.ts`, `types/feature-types.js` (`LimitType`) | `Limite.svelte` (KaTeX) | `{kind, latex, numeric, passos}`; **não** o `evaluator` closure | **M** |
| `matrix_heatmap` | `matrix-parser.ts` + normalização de células; formatação de rótulo (`formatHeatmapCellLabel`) | `matrix-heatmap.js`, `heatmap/render.ts`, `EquacaoMapaCalor.svelte`, `heatmap-accent-scale.js`, paletas | matriz numérica, rótulos, paleta/opções | **M** |
| `simplex` | `simplex-engine.ts`, `feasible-region-engine.ts` (modelo puro) | `Simplex.svelte`; `feasible-region-plotly.js` (traces/layout) e Plotly | tableau, passos, modelo da região viável | **M/G** |
| `explicit_2d`, `polar`, `parametric_2d`, `linear_constraint` | `basic-plots.js` (amostragem) + `plot-types.js`; **separar** amostras de traces | `EquacaoGrafico.svelte`, `EquacaoPreview.svelte`, `plot-engine-core.js`, `plotRenderer.js`, `presentation.js` | séries `x/y`, domínio/janela, rótulos | **M** |
| `definite_integral`, `indefinite_integral`, `pde_heat` | `integral-plots.js`, `pde-plots.js`, `nerdamer-calculus-adapter.js`, `plot-types.js` | Plotly + `presentation.js` + `titleMath.js` | amostras, malha, valores simbólicos, regiões | **G** |
| `surface_3d`, `surface_3d_pm`, `contour_map`, `parametric_3d`, `parametric_surface_3d`, `vector_field_3d` | `basic-plots.js`, `vector-plots.js`, `parametric-surface-solver.js`, `scene-aspect.js`, `plot-types.js` | Plotly 3D, `presentation.js` (câmera/rotação), `exportFigure.js` | malhas `x/y/z`, amostras, domínio, cores | **G** |
| `ode_1st`, `ode_2nd` | `ode-from-candidate.js`, `ode-math.js` (após remover `new Function`), integração/spec | `ode-field-engine.js`, `particle-engine.js`, `solution-cache.js`, `streamlines.js`, `visualizacaoCanvas.svelte.ts` | `spec` (fnF/fnG, vars), condições iniciais, janela; **não** canvas/rAF | **G** |
| `vector_field_2d` | `vector-field-from-candidate.js`, `field-expressions.js` | `vector-field-engine.js`, canvas, partículas, `visualizacaoCanvas.svelte.ts` | componentes `u/v`, domínio, densidade | **G** |
| `feasible_region` (complemento) | `feasible-region-engine.ts` (modelo) | `feasible-region-plotly.js` + Plotly | restrições, vértices, traces | **M** |

Observações de paridade que a extração **não pode corrigir sem decisão de
produto** (ver 3.2 §3): ordem `surface_3d` → `contour_map`; `gaussian` +
`contour_map`; determinante 4×4 sem detecção; `summation` detectado mas não
plotável; `root_finding` com lado direito `0` rejeitado.

## 4. O corte proposto

### 4.1 Pacote `motor` (sem DOM, sem Svelte, sem Plotly/Three/canvas)

```
motor/
  contrato/        contrato.ts, validação de opções, códigos, limites
  latex/           tokenizer, parser, AST, validação, normalização
  classificacao/   registry, 24 tipos, análise, schemas puros
  calculo/         limit, determinant, matrix_product, gaussian,
                   root_finding, summation, simplex
  dados/           amostragem de curvas/superfícies/campos, integrais,
                   PDE, células de matriz — dados JSON, sem traces
  matematica/      mathjs restrito (sem import/createUnit/evaluate/parse/
                   simplify/derivative), adaptadores nerdamer endurecidos
  worker/          entrada do Worker, protocolo, cancelamento, timeout
```

Dependências permitidas: `mathjs` (subconjunto restrito), `nerdamer` (se o
endurecimento da API §7.5 for concluído), TypeScript/ESM. Proibidas: `svelte`,
`three`, `plotly.js`, `katex`, `mathjax-full`, `document`, `window`, `canvas`,
`requestAnimationFrame`, `ResizeObserver`, `fetch`, `fs`, `child_process`,
`eval`, `new Function`.

API pública planejada (implementação na 3.5, não nesta etapa):

- `analisar(EntradaAnalise): Promise<RespostaAnalise>`
- `executar(EntradaExecucao): Promise<RespostaExecucao>`
- `dadosDaFigura(candidato, opcoes): DadosFigura` — séries/malhas/células
  determinísticas, sem traces Plotly, para o frontend renderizar.
- `settingsSchema(candidato)` — metadados puros de opções; o frontend monta os
  controles.

`DadosFigura` deve ser JSON-safe e estável: mesmos pontos para as mesmas
opções (a fixture 3.2 é o oráculo). Nada de `Map`, classe, função ou objeto
Plotly.

### 4.2 Frontend (fica no app)

- **Render:** `plotRenderer.js`, `plot-engine-core.js`, `presentation.js`,
  `titleMath.js`, `fontScale.js`, `exportFigure.js`, `matrix-heatmap.js`,
  `feasible-region-plotly.js`.
- **Canvas/animação:** `ode-field-engine.js`, `particle-engine.js`,
  `solution-cache.js`, `streamlines.js`, `vector-field-engine.js`,
  `visualizacaoCanvas.svelte.ts`, `visualizacao.ts`.
- **Zoom/enquadramento/gestos:** `presentation.js` (rotação/câmera), controles
  de zoom do estúdio/slide, `ajustarCanvasVisualizacao`, reset de vista.
- **Controles e persistência:** todos os `.svelte`, `equacao.css`,
  `preferencias*.svelte.ts`, `receita.ts`, `estadoVisualizacao.ts`, NDJSON.
- **Título/exportação:** KaTeX/MathJax, `Image`, `canvas.toDataURL`, download.
- **Paletas/tema:** `heatmap-accent-scale.js`, `heatmap-palettes.ts`,
  `heatmapChromeSize.js` (pixels), `fontScale.js`.
- **Formatação/i18n de apresentação:** `shared/format.ts`,
  `linear-notation.ts`, `runtimeI18n.ts`, `plotLabels.js`.
- **Monitoramento:** `monitor.ts` como porta injetada; o `fetch` DEV e o
  `localStorage` não entram no pacote.
- **Executor de código de alunos:** fora do motor e fora desta fronteira.

### 4.3 O que exige refatoração (não é só mover arquivo)

1. `basic-plots.js`, `integral-plots.js`, `pde-plots.js` e `vector-plots.js`
   calculam amostras **e** montam traces/layout Plotly no mesmo arquivo. A
   extração precisa cortar em `calcularSerie(...)` (motor) e
   `montarTrace(...)`/`montarLayout(...)` (frontend).
2. `bridge.js` e `plotRenderer.js` fazem ciclo de vida, Plotly, canvas, export
   e apresentação no mesmo lugar. Só o roteamento de dados é reaproveitável.
3. `ode-field-engine.js` integra e desenha; separar `spec`/integração de
   camadas canvas, partículas, `rAF` e `ResizeObserver`.
4. `matrix-heatmap.js` mistura parse de matriz, KaTeX, estilos e Plotly;
   separar normalização/células (motor) de grade/tema (frontend).
5. `titleMath.js` e `exportFigure.js` são DOM/canvas puro; não há cálculo a
   extrair.
6. `entry.js` exporta `math` e importa CSS (`canvas-tokens.css`). O pacote não
   pode exportar a instância mathjs nem importar CSS; tokens viram opções.
7. `monitor.ts` deve ser injetado; `fetch`/storage não atravessam.
8. `new Function` em `parametric-surface-solver.js` e `ode-math.js` precisa
   morrer antes da extração (API §7.5); não é aceitável mover o sink para o
   pacote.

### 4.4 Dados que atravessam a fronteira

| dado | motor → frontend | decisão |
| --- | --- | --- |
| candidatos | id, família, rótulo, confiança, operação, `dados` JSON | contrato |
| séries 2D/3D | arrays de `x/y/z` + domínio + rótulos | motor calcula; frontend vira trace |
| malhas/heatmap | matriz de valores + rótulos | motor calcula; frontend desenha |
| passos de cálculo | `{latex?, texto?}` | motor calcula; frontend só renderiza |
| regiões viáveis | restrições/vértices/modelo | motor calcula modelo; frontend monta traces |
| opções | schema puro + valores validados | motor valida; frontend monta controles |
| handles/canvas/Plotly | — | nunca cruzam |

## 5. Ordem de extração

Pré-requisito para todas as ondas: contrato da 3.3 aceito, mathjs restrito,
`new Function` eliminado, worker/timeout mínimos e fixture 3.2 rodando.

| onda | famílias | por quê primeiro | esforço |
| --- | --- | --- | --- |
| 0 | fundação (`contrato`, `latex`, `classificacao`, `matematica` restrita) | sem isso, cada família duplica validação e segurança | **G** |
| 1 | `determinant`, `matrix_product`, `summation` | puros, poucos arquivos, alto valor de paridade | **P** |
| 2 | `gaussian`, `root_finding`, `limit` | solvers puros; `limit` exige endurecer nerdamer/closure | **M** |
| 3 | `matrix_heatmap`, `simplex`/`feasible_region` | separam extração de matriz e modelo viável do Plotly | **M/G** |
| 4 | `explicit_2d`, `polar`, `parametric_2d`, `linear_constraint` | amostragem 2D simples; exercita o corte `dados` × `trace` | **M** |
| 5 | integrais, `pde_heat`, superfícies, `contour_map`, `vector_field_3d` | mesma refatoração de amostras/traces, com 3D e animação | **G** |
| 6 | `ode_1st/2nd`, `vector_field_2d` | canvas/partículas/rAF acoplados; maior risco de regressão visual | **G** |

Regras por onda:

1. Mover uma família por vez; não misturar duas no mesmo commit.
2. Rodar os casos da família na fixture 3.2 (`npm test --
   scripts/equacaoMotorParidade.test.mjs`) e os testes de browser existentes.
3. Registrar diferenças antes de avançar; comportamento numérico e ordem de
   detecções são congelados.
4. Só remover o código antigo depois que o frontend consome o pacote e a
   paridade está verde.
5. Verificações pesadas seguem o limitador de memória, sequenciais.

## 6. Riscos e pendências

| risco | impacto | mitigação |
| --- | --- | --- |
| `new Function` em `parametric-surface-solver.js`/`ode-math.js` | execução de JS a partir de entrada, já na classificação (o solver é chamado pelo validador/classificador); bloqueia a extração | substituir por AST mathjs/whitelist (API §7.5) |
| mathjs `create(all)` + `export { math }` | superfície grande e API vazando parser | instância restrita; não exportar `math` |
| nerdamer global/interpolado | estado mutável, expressões alteradas, CPU | tokenizar/validar; considerar fora do pacote |
| amostragem e Plotly no mesmo arquivo | extração vira reescrita, risco de paridade | refatorar em duas funções antes de mover |
| canvas/rAF e estado de animação | mover quebra visual/gestos | motor só dados; frontend mantém engine e ciclo de vida |
| `entry.js` importa CSS e Plotly | pacote dependente de DOM/build | remover CSS; Plotly só no frontend |
| `limitAnalysis` com closure | impossível serializar | API refaz detecção; nunca atravessa |
| `monitor.ts` com `fetch` DEV | rede no pacote | porta injetada; remover do motor |
| bundle de ~3,5 MB com Plotly/mathjs | pacote pesado | Plotly/mathjax/katex ficam no frontend; medir o novo bundle |
| testes de browser pesados | tempo/memória | rodar pelo limitador, uma família por vez |

## 7. Não escopo

- Executor de código de alunos: não é motor, não é importado, não compartilha
  a instância mathjs.
- Reescrita dos solvers ou "correção" das ambiguidades da 3.2.
- Implementação do Worker/timeout nesta etapa (só plano no doc da API).
- Alteração de `package.json`, `package-lock.json`, `node_modules` ou build.
- Publicação/push.

## 8. Critérios de aceite da 3.4

- [x] Dependências de DOM/Svelte/Plotly/canvas/Three mapeadas por arquivo e por
      família.
- [x] Corte `motor` × frontend explícito, incluindo dados que cruzam.
- [x] Ordem de extração por família com esforço P/M/G e pré-requisitos.
- [x] Riscos de segurança/renderização e o que exige refatoração registrados.
- [x] Executor de código de alunos explicitamente fora.
- [ ] Implementação da separação (TAREFA 3.5) — não faz parte desta entrega.
