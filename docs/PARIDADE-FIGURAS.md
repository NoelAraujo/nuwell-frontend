# Paridade das famílias de figuras do legado

Fecha a lacuna "sem paridade medida por família" da linha **Figuras e gráficos
interativos** de [PARIDADE-LEGADO.md](PARIDADE-LEGADO.md). A prova é
[`scripts/figuras-familias-browser.test.mjs`](../scripts/figuras-familias-browser.test.mjs):
para cada família, um deck temporário com **uma equação representativa** é aberto
no editor real e a figura é renderizada com `grafico.ativo: true` e
`familia: <id>` explícita.

## Recorte

O legado registra **16 tipos visuais** em
`../../nuwell-frontend-legado/src/lib/math/math-engine/types/plot-types.js`
(despachados em `plot-engine-core.js` e `PlotView.tsx`). O baseline E2E do
legado, citado no HANDOFF de 2026-09-17 como "13 famílias", é o recorte deste
documento: as 13 abaixo. As três famílias restantes do registro visual
(`definite_integral`, `indefinite_integral`, `linear_constraint`) não fazem
parte daquele baseline; a classificação delas continua provada em
[`scripts/equacaoMotorParidade.test.mjs`](../scripts/equacaoMotorParidade.test.mjs),
sem prova de renderização de navegador neste recorte. O mapa de calor matricial
(`matrix_heatmap`) e as ferramentas algébricas também estão fora das 13 — são
outra família de figura/operação, não curvas/superfícies/campos.

## Mapa família → teste

| família                 | equação representativa                   | superfície no novo | subteste em `figuras-familias-browser.test.mjs` | estado  |
| ----------------------- | ---------------------------------------- | ------------------ | ----------------------------------------------- | ------- |
| `explicit_2d`           | `y=x^2`                                  | Plotly SVG         | `explicit_2d`                                   | coberta |
| `polar`                 | `r=1+\cos(\theta)`                       | Plotly SVG         | `polar`                                         | coberta |
| `surface_3d`            | `z=x^2+y^2`                              | Plotly WebGL + SVG | `surface_3d`                                    | coberta |
| `surface_3d_pm`         | `z=\pm\sqrt{x^2+y^2}`                    | Plotly WebGL + SVG | `surface_3d_pm`                                 | coberta |
| `contour_map`           | `z=x^2+y^2` (com `familia: contour_map`) | Plotly SVG         | `contour_map`                                   | coberta |
| `parametric_2d`         | `x=\cos(t), y=\sin(t)`                   | Plotly SVG         | `parametric_2d`                                 | coberta |
| `parametric_3d`         | `x=\cos(t), y=\sin(t), z=t`              | Plotly WebGL + SVG | `parametric_3d`                                 | coberta |
| `parametric_surface_3d` | `r(u,v)=(u,v,u^2+v^2)`                   | Plotly WebGL + SVG | `parametric_surface_3d`                         | coberta |
| `vector_field_2d`       | `F(x,y)=(-y,x)`                          | canvas 2D          | `vector_field_2d`                               | coberta |
| `vector_field_3d`       | `F(x,y,z)=(y,-x,z)`                      | Plotly WebGL + SVG | `vector_field_3d`                               | coberta |
| `ode_1st`               | `y'=y`                                   | canvas 2D          | `ode_1st`                                       | coberta |
| `ode_2nd`               | `y''+y=0`                                | canvas 2D          | `ode_2nd`                                       | coberta |
| `pde_heat`              | `u_t=u_{xx}`                             | Plotly WebGL + SVG | `pde_heat`                                      | coberta |

## Critério de prova

- **Editor real:** Vite + Chromium abrem `/?projeto=demo` com um `deck.ndjson`
  temporário (`NUWELL_PROJECT_ROOT`, removido no `finally`), um slide e um bloco
  `equacao`.
- **Família explícita:** `grafico.familia` recebe o id da tabela. Não se aceita
  a primeira detecção automática: `contour_map` usa a mesma equação de
  `surface_3d`, e sem a família explícita o teste não provaria a família certa.
- **Conteúdo não vazio:**
  - Plotly: `gd.data.length > 0` **e** pelo menos 5 nós de traço no
    `svg.main-svg` ou canvas de cena com dimensões úteis (casos 3D);
  - canvas 2D: canvas com mais de 10×10 e **mais de 100 pixels diferentes do
    canto superior esquerdo** (fundo chapado não passa).
- **Sem erro:** ausência de `.equation-visualization-error`, `aria-busy="false"`
  e zero mensagens de console `error`/`pageerror` na página.
- **Memória:** roda sob `systemd-run` com o teto de 4 GiB; a medição local ficou
  em ~3,6 GiB de pico.

## Lacunas

Nenhuma das 13 famílias falhou no novo. As lacunas de escopo são:

1. As três famílias visuais fora do baseline de 13 (integrais definida e
   indefinida, restrição linear) têm prova de classificação/números, mas não
   têm subteste de renderização de navegador neste arquivo.
2. `matrix_heatmap` (mapa de calor matricial) e as ferramentas algébricas não
   são famílias do recorte de curvas/superfícies/campos.

## Como reproduzir

```sh
npm test -- scripts/figuras-familias-browser.test.mjs
```

O teste imprime um subteste por família; a falha de uma família não impede as
demais de rodar.
