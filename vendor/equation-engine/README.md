# Motor de equações do novo frontend

O núcleo em `origem/` foi copiado de `nuwell-frontend`, mantendo a estrutura de
imports e o conteúdo dos arquivos. `provenance.json` registra o SHA-256 de cada
fonte. Esses fontes são compilados aqui; o app não importa o repositório irmão.

## Compilar e atualizar

```sh
npm run build:equation-engine
```

Os fontes de `origem/` já fazem parte deste repositório e são a única fonte do build:
não há reimportação de outro projeto. Para alterar o motor, edite os arquivos aqui
(e atualize o SHA-256 em `provenance.json`).

```sh
```

`npm run build` recompila o motor antes do Vite. MathJS, Nerdamer, Plotly, MathJax e esbuild
são dependências locais com versões registradas no lockfile. O build também copia
para `src/lib/block-studio/equacao/graficos/` as licenças/avisos de Plotly
(`PLOTLY.JS-DIST-MIN-LICENSE.txt`), MathJS (`MATHJS-LICENSE.txt` e
`MATHJS-NOTICE.txt`), Nerdamer (`NERDAMER-LICENSE.txt`), MathJax
(`MATHJAX-FULL-LICENSE.txt`), KaTeX (`KATEX-LICENSE.txt`) e mhchemparser
(`MHCHEMPARSER-LICENSE.txt`); as demais transitivas do bundle estão em
`THIRD-PARTY-NOTICES.md`. O Plotly continua carregado sob demanda.

## Licença

AGPL-3.0-or-later, © Equipe Nuwell. O núcleo em `origem/` foi
adaptado do `nuwell-frontend` legado, do mesmo autor, conforme
`provenance.json` (`autor`, `licenca`, `origem_detalhe`).

## Fronteiras da adaptação

- `origem/`: parser/AST, registro dos 24 tipos, análise, conversão LaTeX, solvers,
  amostragem, renderers Plotly, motores canvas de EDO/campo vetorial, paletas e
  schemas de configuração originais. As restrições matemáticas desses motores
  são preservadas; reconhecer uma expressão não garante convergência numérica.
- `engineMath.js`: instância compartilhada de MathJS e Nerdamer, com a mesma
  configuração da origem.
- `engineRuntime.js`: carrega o Plotly local; substitui o loader específico da
  aplicação antiga, sem copiar stores ou inicializar o frontend React.
- `plotRenderer.js`: ciclo de vida/exportação do Plotly e janela de visualização.
- `bridge.js`: encaminha cada família ao motor original correspondente. EDOs e
  campos vetoriais 2D usam seus motores canvas, incluindo gestos, animação,
  trajetórias, pausa e limpeza. Campos 3D continuam no Plotly. Inclui heatmap e a
  região viável, cuja ação é complementar ao registro padrão.
- `actions.js`: encaminha cálculos e passos às APIs originais de limite,
  determinante, produto matricial, Gauss, Newton, somatório/produtório e Simplex.
- `entry.js`: API pública usada pelo adaptador Svelte.

A interface React antiga não é montada. O estúdio Svelte consome as detecções,
os schemas e os passos calculados, sem simular resultados. O menu lista todas
as representações detectadas, incluindo ramos e ferramentas que coexistem.

## Controles do estúdio

`EquacaoConfig.svelte` adapta os schemas ao padrão visual do novo frontend:
booleanos usam `.settings-switch`, seletores nativos têm moldura e seta próprias,
e ranges usam `SettingsSlider.svelte`. Os rótulos são associados explicitamente
aos campos; switches funcionam por teclado e respeitam movimento reduzido e
cores forçadas. Matrizes numéricas detectadas pelo classificador original
oferecem uma ferramenta independente de mapa de calor no catálogo do estúdio;
ela reutiliza `matrix-heatmap.js` e as paletas originais, mas mantém configuração,
renderização e estado separados de `grafico`. Paleta, enquadramento, zoom,
exibição de zeros e rótulos ficam nessa ferramenta, não nos gráficos genéricos.
A ferramenta de gráfico só aparece quando há um candidato que o renderer
reconhece; matrizes não recebem um controle de gráfico sem visualização aplicável.
Configurações antigas salvas como `grafico.familia = "matrix_heatmap"` são
migradas para o campo `heatmap` ao abrir o deck. Para
produtos matriciais numéricos reconhecidos, a ferramenta colore os operandos,
já que o classificador prioriza a ação de produto e exclui o heatmap nessa expressão.

## Apresentação e capacidades

`presentation.js` aplica as preferências da receita depois do renderer original:
posição da legenda, nomes/unidades/escalas dos eixos, hover/precisão, arraste,
câmera 3D e estilos por chave semântica de série. Também captura a vista aplicada
para restaurá-la sem apagar aparência. `exportFigure.js` compõe o título com
PNG em 1×/2×/3× e SVG, com fundo branco ou transparente nos gráficos Plotly.
Preferências de exportação e descrição não recriam a figura nem descartam
trajetórias: são passadas ao handle no momento do download.
Os renderers canvas oferecem resolução e reset próprios; não expõem controles
Plotly nem transparência para fundos desenhados opacos.

## Persistência e exportação

A fonte continua sendo o LaTeX da equação. Ao ativar o gráfico, a representação e
suas opções ficam na receita `grafico`, confirmada por Aplicar no mesmo bloco.
O renderer do slide lê essa receita, incluindo título, enquadramento e zoom;
reabrir o estúdio permite continuar a edição. Desativar o gráfico recupera a
expressão. Enquanto ativo, os controles exclusivos da expressão ficam desabilitados.
“Ver original” substitui a prévia no próprio lugar, nos modos Bloco e No slide.

Títulos misturam texto e LaTeX: a prévia usa KaTeX e a exportação converte a
matemática em caminhos SVG com MathJax local. Isso também vale para EDOs e
campos vetoriais em canvas: o título reserva sua própria faixa e aparece acima
do fundo na exportação. O painel oferece download em SVG e PNG. Anotações da expressão usam o
runtime original de comentários por símbolo e metadados persistidos de cor,
seta, chave e rótulo. As ferramentas de cálculo abrem diálogos independentes;
não são opções de representação do gráfico.

A exportação SVG de gráficos Plotly é vetorial. Nos motores canvas, o SVG contém
a imagem PNG da composição. Os limites de tipos, dimensão de matrizes,
convergência, EDO não autônoma 3D e Simplex são os mesmos do código original.

## Modificações Nuwell (endurecimento contra entrada hostil)

Entradas de deck importado/compartilhado são não confiáveis. Os arquivos abaixo
foram **modificados em relação à origem** (hashes e descrição em
`provenance.json`; ver também `docs/MOTOR-EQUACOES-ENDURECIMENTO.md`):

- `origem/src/lib/math/seguranca/limites.js` (**novo**) — limites centralizados
  (LaTeX, expressão mathjs, EDO, nerdamer, amostras) e `ErroSegurancaMotor`.
- `origem/src/lib/math/seguranca/avaliador-aritmetico.js` (**novo**) —
  avaliador aritmético por whitelist, sem `eval`/`Function`.
- `origem/src/lib/math/ode-field/ode-math.js` — `parseMathFunction` deixou de
  montar `new Function`; aceita só números, variáveis, constantes e funções da
  tabela fixa.
- `origem/src/lib/math/math-engine/analysis.js` e
  `origem/src/lib/math/math-engine/equation-type-registry.js` — aplicam os
  limites de LaTeX antes do parser e devolvem rejeição tipada (ou lista vazia).
- `origem/src/lib/math/math-engine/plots/basic-plots.js` e
  `origem/src/lib/math/math-engine/plots/vector-plots.js` — teto de amostras e
  passo de grade limitado para domínio gigante.
- `origem/src/lib/math/math-modules/nerdamer-calculus-adapter.js` e
  `origem/src/lib/math/modules/nerdamer-limit-adapter.ts` — whitelist de
  expressão/variável/alvo antes de interpolar no nerdamer.
- `engineMath.js` — a instância mathjs interna ganhou validação de tamanho,
  profundidade, tokens, cadeia de potência e AST; `import`, `createUnit`,
  `simplify`, `resolve`, `help` e `typed` não são expostos. A função pública é
  `avaliarExpressao(expr, escopo)`.
- `entry.js` — não exporta mais `math` inteiro; exporta `avaliarExpressao`,
  `LIMITES_MOTOR`, `ErroSegurancaMotor` e `CODIGOS_SEGURANCA`.

## Verificação

```sh
npm test -- scripts/equacaoMotor.test.mjs
npm test -- scripts/equacaoMotorParidade.test.mjs
npm test -- scripts/motor-equacoes-seguranca.test.mjs
npm test -- scripts/mathText.test.mjs
npm test -- scripts/equacaoFamilias-browser.mjs
npm test -- scripts/equacaoEstudio-browser.mjs
npm test -- scripts/estudioNoSlide-browser.mjs
npm test -- scripts/equacaoFluxo-browser.mjs
npm test -- scripts/equacaoConfiguracoes-browser.mjs
npm test -- scripts/equacaoAnotacoes-browser.mjs
```

Os testes de motor verificam hashes, cobertura dos 24 IDs, entradas inválidas e
resultados numéricos dos solvers. Os testes de navegador usam o diálogo real,
renderers reais e rotas de assets interceptadas, sem gravar projetos do usuário.
