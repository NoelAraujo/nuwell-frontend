# Paridade do motor de equações (TAREFA 3.2)

Este documento fixa o comportamento **atual e observado** de `vendor/equation-engine/`.
Nada aqui descreve o comportamento desejado: os valores foram gerados executando o
motor real e estão congelados em
[`test-fixtures/motor-equacoes/casos.json`](../test-fixtures/motor-equacoes/casos.json).
O teste data-driven que os compara é
[`scripts/equacaoMotorParidade.test.mjs`](../scripts/equacaoMotorParidade.test.mjs).

- Baseline: worktree deste repositório, sem alteração em `vendor/` ou `src/`.
- Método: o motor é empacotado com **esbuild** e os aliases de
  `runtime`/`mathInstance` são trocados pelos adaptadores locais, exatamente como
  em `scripts/equacaoMotor.test.mjs`. Os testes rodam sob o limitador de memória
  (systemd-run, 4 GiB, sem swap).
- **Nenhuma renderização foi executada nesta etapa.** O eixo 3 apenas classifica
  quais famílias dependem de DOM/Plotly/canvas.

## 1. Classificação: famílias reconhecidas

O registro tem 24 tipos. A ordem da tabela é a ordem de prioridade do registro
(maior primeiro); a coluna "exemplo" é uma entrada realmente observada na fixture.
A coluna "schema" lista as chaves de configuração que a família expõe (quando há
schema de figura); tipos algébricos não têm schema de figura, apenas a ação.

| id | família | exemplo observado | opções do schema |
| --- | --- | --- | --- |
| `limit` | algebra | `\lim_{x\to0} \frac{\sin x}{x}` | — (ação de limite; sem schema de figura) |
| `determinant` | matrix | `\begin{vmatrix}1&2\\3&4\end{vmatrix}` | — (ação de determinante) |
| `matrix_heatmap` | matrix | `\begin{bmatrix}1&2\\3&4\end{bmatrix}` | `palette`, `showZero`, `hideLabels` |
| `matrix_product` | matrix | `\begin{bmatrix}1&2\end{bmatrix}\cdot\begin{bmatrix}3\\4\end{bmatrix}` | — (ação de produto) |
| `definite_integral` | visualization | `\int_0^1 x^2\,dx` | `showTitle`, `showGrid`, `showAxisLabels`, `showLegend`, `enforce1to1`, `windowXMin/Max`, `windowYMin/Max` |
| `simplex` | algebra | `\max Z = 3x + 2y\\x + y \leq 4\\x \leq 2\\y \leq 3\\x,y \geq 0` | — (ação Simplex; a ferramenta auxiliar `feasible_region` tem `palette`, `showLevelCurves`, `showGradient`, `showLegend`, `window*`, `lineWidth`) |
| `indefinite_integral` | visualization | `\int x^2\,dx` | mesmas chaves da integral definida (`show*`, `enforce1to1`, `window*`) |
| `gaussian` | algebra | `\begin{cases}x+y=2\\x-y=0\end{cases}` | — (ação de eliminação gaussiana) |
| `pde_heat` | visualization | `u_t=u_{xx}` | `showTitle`, `showGrid`, `showAxisLabels`, `showColorbar`, `palette`, `domainXMin/Max`, `domainYMin/Max` |
| `ode_2nd` | visualization | `y''+y=0` | `viewMode`, `equationPlacement` (só inline), `showFlow`, `particleCount`, `particleSpeed`, `trailLength`, `heatmapOpacity`, `palette`, `flowColor`, `useJobardLefer`, `showVectors`, `showGrid`, `showTimeFlow`, `showTimeField`, `loopPens`, `powerSaveMode`, `showLegend`, `phaseXMin/Max`, `phaseYMin/Max`, `windowXMin/Max`, `windowYMin/Max` |
| `ode_1st` | visualization | `y'=y` | mesmas chaves de `ode_2nd` |
| `root_finding` | algebra | `x^2-2=0` | — schema de figura; a ação lê `x0`, `maxIterations`, `damped` e `domain` em `settings` |
| `summation` | algebra | `\sum_{k=1}^{4} k^2` | — (ação de somatório/produtório) |
| `vector_field_3d` | visualization | `F(x,y,z)=(y,-x,z)` | `showTitle`, `showGrid`, `showSurfaceGrid`, `showAxisLabels`, `showColorbar`, `enforce1to1`, `palette`, `domainXMin/Max`, `domainYMin/Max`, `domainZMin/Max` |
| `vector_field_2d` | visualization | `F(x,y)=(-y,x)` | `showTitle` (overlay), `showFieldLines`, `fieldDensity`, `useStreamlines`, `showGrid`, `palette`, `particleCount`, `particleSpeed`, `trailLength`, `domain`, `showLegend`, `powerSaveMode`, `domainXMin/Max`, `domainYMin/Max` |
| `parametric_surface_3d` | visualization | `r(u,v)=(u,v,u^2+v^2)` | `showTitle`, `showGrid`, `showSurfaceGrid`, `showAxisLabels`, `showColorbar`, `enforce1to1`, `palette`, `domainXMin/Max`, `domainYMin/Max` |
| `parametric_3d` | visualization | `x=\cos(t), y=\sin(t), z=t` | mesmas chaves da superfície paramétrica 3D (`domainXMin/Max`, `domainYMin/Max`) |
| `parametric_2d` | visualization | `x=\cos(t), y=\sin(t)` | `showTitle`, `showGrid`, `showAxisLabels`, `showLegend`, `enforce1to1`, `windowXMin/Max`, `windowYMin/Max` |
| `linear_constraint` | visualization | `x+y\leq 4` | como o tipo não está no mapa de campos, herda o conjunto completo de plot: `showTitle`, `showGrid`, `showSurfaceGrid`, `showAxisLabels`, `showLegend`, `showColorbar`, `enforce1to1`, `palette`, além de `windowXMin/Max` e `windowYMin/Max` |
| `surface_3d_pm` | visualization | `z=\pm\sqrt{x^2+y^2}` | `showTitle`, `showGrid`, `showSurfaceGrid`, `showAxisLabels`, `showColorbar`, `enforce1to1`, `palette`, `domainXMin/Max`, `domainYMin/Max` |
| `surface_3d` | visualization | `z=x^2+y^2` | mesmas chaves de `surface_3d_pm` |
| `contour_map` | visualization | `z=x^2-y^2` | `showTitle`, `showGrid`, `showAxisLabels`, `showColorbar`, `palette`, `domainXMin/Max`, `domainYMin/Max` |
| `polar` | visualization | `r=1+\cos(\theta)` | `showTitle`, `showGrid`, `showAxisLabels`, `showLegend`, `enforce1to1`, `windowXMin/Max`, `windowYMin/Max` |
| `explicit_2d` | visualization | `y=x^2` | mesmas chaves de `polar` |

Notas de schema:

- `showTitle` é exclusivo do overlay (`PLOT_OVERLAY_ONLY_FIELDS`); no slide ele é
  omitido. `equationPlacement` do ODE também só existe no contexto inline.
- `window*` enquadra o Plotly; `domain*` recorta a amostragem. São semânticas
  diferentes (`AxisSemantics`) e não devem ser confundidas na etapa 3.4.
- O painel de paletas (`palette`) recebe as escolhas de `HEATMAP_PALETTES` no
  `settingsSchema`; a fixture lista apenas a chave, não o catálogo.

## 2. Classificação observada: ordem, coexistência e rejeições

A fixture tem **79 entradas** de classificação e cobre as **24 famílias**. Para
cada entrada registra: ids/famílias/confianças na ordem retornada por
`classifyLatex`, `plotable`, tipos de candidatos de `classifyEquationPlot` e o
motivo de rejeição. Observações relevantes:

- Prioridade manda na ordem. `z=x^2+y^2` retorna
  `surface_3d` (40) **e** `contour_map` (39), nessa ordem.
- `gaussian` (85) coexiste com `contour_map` (39) em um sistema 3x3
  (`\begin{cases}...\end{cases}`): o gaussiano exclui `surface_3d`/`surface_3d_pm`,
  mas não `contour_map`. A fixture fixa essa ordem.
- `matrix_product` **exige** o operador explícito `\cdot`. Duas matrizes
  justapostas (`\begin{bmatrix}...\end{bmatrix}\begin{bmatrix}...\end{bmatrix}`)
  caem em `matrix_heatmap`, não em produto.
- Determinante 4x4 não é detectado (`determinant` só aceita 2x2 e 3x3) e também
  não vira heatmap: `extractDeterminantMatrix` reconhece a matriz 4x4 e o
  `MatrixHeatmapType` se auto-exclui. Resultado observado: **nenhuma detecção**,
  apenas a rejeição de plot "Expressao matricial detectada".
- `u_t=\alpha u_{xx}` é **rejeitado**: o coeficiente `\alpha` é lido como variável
  estranha (o validador aceita apenas `x` e `t`). `u_t=(1+x)u_{xx}` passa e ainda
  produz um candidato `line_2d` além de `pde_heat`.
- Somatórios/produtórios são detectados (`summation`), mas `classifyEquationPlot`
  os rejeita como "Equacao implicita" por causa do `=` interno do subscrito.
- `x^2-2=0` e `x^3-8=0` detectam `root_finding`, mas o plot é rejeitado porque o
  lado direito `0` não é expressão interessante. `\cos(x)=0` também detecta
  `root_finding` e, além disso, produz `line_2d`.
- `x^2+y^2=4` foi classificado como `explicit_2d` (não como cônica/paramétrica);
  `x^2+y^2+z^2=1` foi classificado como `surface_3d_pm` (o solver de quádrica
  devolve a forma ±).
- `y=1` não gera detecção: o lado direito constante é recusado como pouco
  interessante para plot.
- `limit` detectado não é plotável: a rejeição observada é "Entrada ... nao forma
  uma expressao matematica plotavel".

## 3. Rejeições e ambiguidades observadas

A fixture guarda 35 entradas com rejeição de plot, 16 delas sem nenhuma detecção; a entrada vazia também não detecta, mas tem `rejection: null` e não entra nessa contagem.
Os casos mais informativos:

| entrada | detecção | rejeição/observação |
| --- | --- | --- |
| vazio (`"   "`) | nenhuma | sem rejeição (`rejection: null`); `classifyLatex` devolve `[]` |
| `Olá, como vai?` | nenhuma | não forma expressão matemática plotável |
| `y = (` | nenhuma | lado direito inválido |
| `\frac{1}{` | nenhuma | não forma expressão matemática plotável |
| `42` | nenhuma | ambígua para plot automático |
| `1+2=3` | nenhuma | identidade numérica, não há função para plotar |
| `1+1=3` | nenhuma | contradição numérica |
| `y = \cdot x` | nenhuma | lado direito inválido (operador órfão) |
| `u_{tt}=u_{xx}` | nenhuma | EDP de onda (`_tt`) não suportada; só difusão |
| `u_{xx}+u_{yy}=0` | nenhuma | Laplace/Poisson 2D não suportado |
| `z=x+y+z` | nenhuma | superfície com 3 variáveis independentes; máximo é 2 |
| `\begin{align}...\end{align}` | nenhuma | ambiente multi-linha não é plottável diretamente |
| `u_t=\alpha u_{xx}` | nenhuma | coeficiente de difusão com variável não suportada (`alpha`) |
| `\begin{vmatrix}...4x4...\end{vmatrix}` | nenhuma | determinante só 2x2/3x3 e heatmap suprimido pelo extrator de determinante |
| `\sum...` / `\prod...` | `summation` | plot rejeitado como equação implícita |
| `x^2-2=0` | `root_finding` | plot rejeitado: lado direito `0` não é expressão interessante |
| `y=1` | nenhuma | lado direito constante recusado |

Ambiguidades que a etapa 3.4 deve preservar (não "corrigir" sem decisão de produto):

- A mesma entrada pode abrir mais de um overlay (`surface_3d` + `contour_map`;
  `gaussian` + `contour_map`); a ordem é a prioridade do registro.
- Detecção e plotabilidade são eixos diferentes: `limit`, `summation` e
  `root_finding` são detectados sem candidato de plot; `gaussian` é detectado e
  ainda produz candidatos de linha/superfície no eixo de plot.
- Matriz quadrada ambígua: `\begin{bmatrix}...\end{bmatrix}` vira heatmap; o
  determinante exige `vmatrix`/`\det`; o produto exige `\cdot`.

## 4. Resultados numéricos observados

A fixture tem **23 casos**. Cada um guarda a entrada, o resultado observado e uma
tolerância; o teste compara com `assertPerto`. Os valores são os retornados por
`executarAcao`/`math.evaluate`, não valores recalculados à mão.

| id | operação | resultado observado | tolerância |
| --- | --- | --- | --- |
| `limite-sin-x-sobre-x` | limite | `kind=finite`, `latex=1`, `numeric=0.9999999998345933` | 1e-9 |
| `limite-1-sobre-x-infinito` | limite | `kind=finite`, `latex=0`, `numeric=0` | 1e-9 |
| `limite-1-menos-cos` | limite | `kind=finite`, `latex=\frac{1}{2}`, `numeric=0.5` | 1e-9 |
| `limite-1-sobre-x-zero` | limite | `kind=does-not-exist`, `latex=\text{nao existe}` | 1e-9 |
| `determinante-2x2` | determinante | `-2` | 1e-9 |
| `determinante-3x3` | determinante | `-3` | 1e-9 |
| `produto-linha-coluna` | produto | `[[11]]` | 1e-9 |
| `produto-2x2` | produto | `[[19,22],[43,50]]` | 1e-9 |
| `gauss-2x2-unico` | Gauss | `solution=[1,1]`, `hasUniqueSolution=true` | 1e-9 |
| `gauss-3x3-unico` | Gauss | `solution=[0.9999999999999998,2.0000000000000004,3.0000000000000004]` | 1e-9 |
| `gauss-inconsistente` | Gauss | `solution=null`, `hasUniqueSolution=false` | 1e-9 |
| `newton-raiz-2` | Newton | raízes `[-1.4142150878906254, 1.414215087890625]`, convergiu | 2e-6 |
| `newton-raiz-cubica-8` | Newton | raiz `[1.9999987792968745]`, convergiu | 2e-6 |
| `newton-cos` | Newton | raízes `[-4.712391357421874, -1.5707995605468754, 1.5707995605468745, 4.712391357421874]`, convergiu | 2e-6 |
| `somatorio-quadrados-1-4` | somatório | `total="30"`, 4 termos | 1e-9 |
| `somatorio-k-1-10` | somatório | `total="55"`, 10 termos | 1e-9 |
| `produtorio-1-4` | produtório | `total="24"`, 4 termos | 1e-9 |
| `simplex-max` | Simplex | `status=optimal`, 10 passos, básicas `["y","x","s3","Z"]` | 1e-9 |
| `avaliar-sin-pi-2` | `math.evaluate` | `1` | 1e-12 |
| `avaliar-polinomio` | `math.evaluate` | `5` (para `x=2`) | 1e-12 |
| `avaliar-sqrt-16` | `math.evaluate` | `4` | 1e-12 |
| `avaliar-exp-0` | `math.evaluate` | `2` (`exp(0)+log(e)`) | 1e-12 |
| `produto-incompativel` | produto | **falha observada**: `Error: As dimensoes internas das matrizes nao sao compativeis.` | — |

Observações numéricas:

- O determinante devolve `numericValue` como string (`"-2"`); o teste converte
  para número antes de comparar.
- O Gauss 3x3 devolve arredondamentos de ponto flutuante; por isso a comparação
  é por tolerância, não por igualdade exata.
- O Newton em modo `multi` devolve as raízes encontradas pelo scanner e os
  iterados; a fixture ordena as raízes e compara cada uma com tolerância 2e-6.
- `math.evaluate` usa a instância `engine.math` do adaptador local. `ln` não é
  função registrada nessa instância; `log` é o logaritmo natural (`log(e)=1`).

## 5. Limites observados (tamanho, profundidade, tempo)

Medições feitas dentro do cgroup de 4 GiB, com o motor já compilado. Tempos são
de relógio de parede e variam com a máquina; servem como ordem de grandeza, não
como contrato.

| entrada | tamanho/profundidade | observado |
| --- | --- | --- |
| `y=` + 5.200 termos `x^n` | **20.801 caracteres** | aceito como `explicit_2d`; ~170 ms; sem rejeição |
| `y=` + 3.000 pares de parênteses | 3.000 níveis | rejeitado como "Lado direito invalido"; ~16 ms; sem exceção |
| `y=` + 12.000 pares de parênteses | 12.000 níveis | rejeitado como "Lado direito invalido"; ~71 ms; sem exceção |
| limite/Newton | entradas curtas | limite ~1–6 ms; Newton ~5–34 ms |
| todos os 79 casos de classificação | — | nenhum > 5 s; máximo observado 170 ms |

O motor **não tem corte explícito de tamanho ou profundidade** no caminho de
classificação: o caso de 20.801 caracteres foi classificado normalmente, e a
entrada de 12.000 níveis foi recusada pela validação sintática (não por um limite
declarado). O `classifyLatex` do registry captura exceções dos detectores; o
`analyzeMathInput` captura exceções de parsing. Não foi observada exceção
propagada em nenhum dos casos acima.

Ruído de runtime observado (não é falha de teste):

- `[monitor] fallback: evaluateFiniteExpression: Parenthesis ) expected` em
  limites: o caminho legado tenta avaliar uma expressão que não é mathjs e cai
  no fallback; o resultado final do limite continua correto.
- `[monitor] fallback: detect:simplex: Maximum call stack size exceeded` em
  entradas muito grandes/aninhadas: o detector de Simplex lança, o registry
  captura e a classificação segue. Não houve propagação para o chamador.

## 6. Fronteira de DOM/Plotly/canvas (o que a etapa 3.4 separa)

O eixo de classificação e os solvers numéricos são **Node-safe**: foram
executados neste teste sem DOM. A renderização não é.

| dependência | famílias/caminho | observação |
| --- | --- | --- |
| **DOM + Plotly** | `explicit_2d`/`line_2d`, `polar`, `surface_3d`, `surface_3d_pm`, `contour_map`, `parametric_2d`, `parametric_3d`, `parametric_surface_3d`, `pde_heat`, `definite_integral`, `indefinite_integral`, `linear_constraint`, `vector_field_3d` | `renderCandidate` exige `container.replaceChildren`, carrega Plotly via `ensurePlotly()` e usa `plotly.newPlot/relayout/purge`. A exportação SVG/PNG usa DOM, `Image` e `canvas`. |
| **DOM + Plotly** | `matrix_heatmap` | detecção (`canGenerateMatrixHeatmap`) é pura; a renderização (`renderMatrixHeatmapInContainer`) usa `document`, estilos e Plotly. |
| **Canvas 2D + rAF** | `ode_1st`, `ode_2nd` | `OdeFieldEngine` desenha em três camadas de canvas, cria canvas offscreen, lê tokens de estilo do host e anima com `requestAnimationFrame`. Não usa Plotly. |
| **Canvas 2D + rAF** | `vector_field_2d` | `VectorFieldEngine` desenha em duas camadas de canvas, com `getContext('2d')` e `requestAnimationFrame`. Não usa Plotly. |
| **Plotly** | `vector_field_3d` | O 3D do motor é Plotly (`renderCandidate`), não canvas. |
| **DOM/Plotly auxiliar** | `feasible_region` (Simplex) | `buildFeasibleRegionTraces/Layout` + Plotly; não é um tipo do registry, mas complementa o Simplex. |
| **SVG/DOM** | títulos e exportação | `titleMath.js` cria/atualiza a camada de título; `exportFigure.js` compõe PNG/SVG. |
| **Three.js** | nenhuma família do vendor | Não há import de `three` em `vendor/equation-engine/`; o `three` do `package.json` pertence a outros pontos do app. |

A separação segura para a 3.4 é, portanto: **classificação + ações numéricas +
schemas** de um lado; **`renderCandidate`/`renderEngineCandidate` (Plotly),
`OdeFieldEngine`/`VectorFieldEngine` (canvas) e exportação (DOM/canvas)** do
outro. `settingsSchema` e `getPlotSchemaForType` são puros e podem ficar no lado
sem DOM.

## 7. Como reproduzir

```sh
./scripts/teste-memoria-limitada.sh npm test -- scripts/equacaoMotorParidade.test.mjs
```

O teste:

1. compila `vendor/equation-engine/entry.js` e `actions.js` com esbuild, usando
   os mesmos aliases de `runtime`/`mathInstance` de `equacaoMotor.test.mjs`;
2. importa o bundle de um diretório `os.tmpdir()` (nada é escrito no projeto);
3. percorre `classificacao`: compara ids/famílias/confianças, ordem, `plotable`,
   tipos de candidatos e rejeição/erro;
4. percorre `numericos`: executa a ação ou `math.evaluate` e compara com a
   tolerância registrada;
5. falha se a fixture deixar de cobrir as 24 famílias ou tiver menos de 60
   entradas de classificação / 20 numéricas.

Formato resumido da fixture:

```json
{
  "classificacao": [
    {
      "id": "surface-paraboloide",
      "latex": "z=x^2+y^2",
      "esperado": {
        "deteccoes": [{ "id": "surface_3d", "familia": "visualization", "confianca": 0.8 }],
        "plot": { "plotavel": true, "candidatos": ["surface_3d"], "rejeicao": null }
      },
      "observacao": { "tempoMs": 1 }
    }
  ],
  "numericos": [
    {
      "id": "determinante-2x2",
      "entrada": { "tipo": "determinant", "latex": "\\begin{vmatrix}1&2\\\\3&4\\end{vmatrix}" },
      "esperado": { "numericValue": -2, "size": 2 },
      "tolerancia": 1e-9
    }
  ]
}
```

Casos com rejeição muito longa (aninhamento profundo) usam
`rejeicaoContem` + `rejeicaoTamanho` em vez de copiar a string inteira; o teste
verifica o prefixo e o comprimento. Casos com exceção observada usam
`esperadoErro`.
