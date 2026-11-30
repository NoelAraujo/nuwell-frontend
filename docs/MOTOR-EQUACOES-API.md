# API e limites do motor de equações (TAREFA 3.3)

Documento de desenho. **Nada aqui muda o comportamento atual.** A implementação
do contrato é a TAREFA 3.4/3.5; esta etapa entrega o contrato tipado em
[`src/lib/block-studio/equacao/graficos/contrato.ts`](../src/lib/block-studio/equacao/graficos/contrato.ts)
(somente tipos e constantes, sem importar DOM/Svelte e sem ser importado por
ninguém ainda), os valores de limite propostos e o plano de segurança,
cancelamento e Worker.

Base observada: [`docs/PARIDADE-MOTOR-EQUACOES.md`](PARIDADE-MOTOR-EQUACOES.md)
e [`test-fixtures/motor-equacoes/casos.json`](../test-fixtures/motor-equacoes/casos.json)
(TAREFA 3.2). O motor real está em `vendor/equation-engine/` e o adaptador do
estúdio em `src/lib/block-studio/equacao/graficos/`.

## 1. Contrato em uma página

- **Versão:** `CONTRATO_VERSAO = 1`.
- **Entrada:** LaTeX + opções validadas. Na execução, também o id da operação.
- **Saída de classificação:** união discriminada exatamente com
  `tipo: 'candidatos' | 'rejeitado' | 'erro'`, sempre com `versao` e
  `familiasSuportadas`.
- **Saída de execução:** `tipo: 'resultado'` (passos e resultado JSON-safe), ou
  `'rejeitado'`, ou `'erro'`, reutilizando os mesmos enums.
- **Operações:** `limit`, `determinant`, `matrix_product`, `gaussian`,
  `root_finding`, `summation`, `simplex` — exatamente as chaves de
  `executarAcao` em `vendor/equation-engine/actions.js`.
- **Famílias:** `algebra`, `matrix`, `visualization`.
- **Tipos:** 24, na ordem de prioridade do registro (tabela da seção 5).
- **Rejeição e erro:** códigos de enum fechado; a mensagem é humana e não é
  chave de decisão.
- **Sem objeto de detecção na entrada:** as detecções atuais carregam closures
  (`limitAnalysis.evaluator`, por exemplo) e não são JSON-serializáveis. O
  motor resolve a detecção internamente a partir do LaTeX.

O contrato é uma fronteira de dados: nenhuma função, classe, `Map`, `Date`,
`BigInt`, ciclo ou nó de DOM atravessa a resposta. A camada que serializa deve
falhar (ou truncar de forma declarada) em vez de enviar algo não-JSON.

## 2. Entrada

```ts
interface EntradaAnalise {
  latex: string;
  opcoes: OpcoesMotor;
}

interface EntradaExecucao extends EntradaAnalise {
  operacao: OperacaoMotor;
}

interface OpcoesMotor {
  contexto: 'overlay' | 'slide';
  configuracao: ConfiguracaoValidada; // { validada: true, valores: {...} }
  sinal?: SinalCancelamento;
}
```

- **LaTeX** é sempre `string`; `null`, `undefined` e não-string são rejeitados
  com `entrada-invalida` antes de qualquer parser.
- **Opções validadas** vêm do schema da família (`settingsSchema` /
  `getPlotSchemaForType`). `configuracao.validada === true` é o token de que a
  camada de opções já fez o recorte de chaves; o motor ainda revalida limites,
  tipos e chaves desconhecidas, porque o contrato é público.
- **Contexto** `overlay` permite `showTitle` e `equationPlacement`; `slide`
  remove o que é exclusivo do overlay (`PLOT_OVERLAY_ONLY_FIELDS`). O motor não
  decide apresentação: só usa o contexto para validar o conjunto de chaves.
- **Cancelamento** é representado por `SinalCancelamento` (interface mínima,
  sem `AbortSignal` no arquivo de contrato). O adaptador do frontend converte
  `AbortSignal` para essa forma. O plano está na seção 8.
- **Proibido na entrada:** objeto de detecção pronto, função, `AbortSignal`,
  elemento DOM, `File`, `Blob`, URL, `Worker`, `MessagePort` e qualquer coisa
  que não seja JSON. Isso mantém a fronteira serializável e testável em Node.

### Por que não receber a detecção pronta

`classifyLatex` devolve `{ type, confidence, params }`, onde `type` é uma
instância de classe (com `buttonLabel`, `detect`, `excludes`) e `params` pode
conter closures — `LimitType` guarda `limitAnalysis` com um `evaluator`. Além
de não ser JSON, isso permitiria ao chamador escolher a família e os parâmetros
sem passar pela validação. A API recebe só o LaTeX e o id da operação; a
detecção é refeita/validada no motor. O custo já é medido: a classificação
inteira dos 79 casos da 3.2 ficou abaixo de 5 s, com máximo de 170 ms.

## 3. Saída

### 3.1 Classificação

```ts
type RespostaAnalise = ResultadoCandidatos | ResultadoRejeitado | ResultadoErro;

interface ResultadoCandidatos {
  tipo: 'candidatos';
  versao: 1;
  familiasSuportadas: FamiliaMotor[];
  latex: string;
  candidatos: CandidatoMotor[];
}

interface CandidatoMotor {
  id: IdTipoMotor;          // um dos 24 ids
  familia: FamiliaMotor;
  rotulo: string;
  confianca: number;        // [0, 1]
  renderizador?: TipoRenderizador;
  operacao?: OperacaoMotor;
  dados: Record<string, unknown>; // JSON-safe
}
```

`candidatos` preserva a ordem de prioridade e as coexistências observadas na
3.2 (`surface_3d` antes de `contour_map`; `gaussian` antes de `contour_map`).
Lista vazia não é erro: é `rejeitado` com código e motivo. A distinção entre
"não detectado" e "detectado mas não plotável" continua existindo, mas agora é
explicada por `codigo` — nunca por comparação de string de mensagem.

### 3.2 Rejeição

```ts
interface ResultadoRejeitado {
  tipo: 'rejeitado';
  versao: 1;
  familiasSuportadas: FamiliaMotor[];
  codigo: CodigoRejeicao;
  motivo: string;
  detalhe?: { campo?: string; limite?: number; observado?: number };
  operacao?: OperacaoMotor;
}
```

Enum fechado de `CodigoRejeicao`:

| código | quando |
| --- | --- |
| `entrada-vazia` | só espaços ou string vazia |
| `entrada-muito-longa` | acima de `LATEX_MAX_CARACTERES` |
| `profundidade-excedida` | acima de `LATEX_MAX_PROFUNDIDADE` |
| `entrada-nao-matematica` | texto livre, sem expressão reconhecível |
| `expressao-invalida` | sintaxe quebrada, lado direito inválido, operador órfão |
| `expressao-ambigua` | `42`, identidade/contradição numérica, múltiplas leituras |
| `familia-nao-suportada` | detectou algo fora dos 24 tipos ou do contexto |
| `tipo-nao-plotavel` | detectado sem candidato de figura (ex.: `limit`, somatório) |
| `matriz-dimensao-excedida` | dimensão/células/ordem acima do limite |
| `parametros-invalidos` | opção fora do schema ou faixa |
| `limite-excedido` | amostras/iterações/passos acima do teto |
| `tempo-excedido` | orçamento de tempo estourado |
| `cancelado` | `SinalCancelamento` disparou |
| `falha-interna` | exceção inesperada, já convertida em dado |

Mapeamento dos motivos observados na 3.2 (para a 3.4 não perder paridade):

| motivo observado | código |
| --- | --- |
| "Expressão vazia." | `entrada-vazia` |
| "Lado direito invalido" / "Entrada ... nao forma uma expressao matematica plotavel" | `expressao-invalida` / `entrada-nao-matematica` |
| "Expressao matricial detectada" / "Ambiente multi-linha" | `tipo-nao-plotavel` |
| "Equacao implicita" (somatório) / "lado direito 0" | `tipo-nao-plotavel` |
| identidade/contradição numérica / `42` | `expressao-ambigua` |
| determinante 4×4 sem detecção | `matriz-dimensao-excedida` |
| `u_t=\alpha u_{xx}` (variável não suportada) | `familia-nao-suportada` |

### 3.3 Erro

```ts
interface ResultadoErro {
  tipo: 'erro';
  versao: 1;
  familiasSuportadas: FamiliaMotor[];
  codigo: CodigoErro;
  mensagem: string;
  operacao?: OperacaoMotor;
}
```

`CodigoErro`: `operacao-nao-suportada`, `entrada-invalida`,
`limite-excedido`, `tempo-excedido`, `cancelado`, `falha-interna`.

Diferença prática: **rejeitado** é uma resposta matemática prevista (a entrada
não serve); **erro** é falha de contrato/execução (operação desconhecida,
orçamento estourado, exceção). Os dois são dados, não `throw`.

### 3.4 Execução

```ts
interface ResultadoExecucao {
  tipo: 'resultado';
  versao: 1;
  familiasSuportadas: FamiliaMotor[];
  latex: string;
  operacao: OperacaoMotor;
  titulo: string;
  passos: { latex?: string; texto?: string }[];
  resultado: unknown;     // JSON-safe
  truncado: boolean;      // true quando PASSOS_MAX_RESULTADO/SAIDA_MAX cortou
}
```

`passos` preserva o formato de `actions.js` (`latex` e/ou `texto`), mas sem
`undefined`: campos ausentes são omitidos. `resultado` é o `jsonSafe` do motor
original; números não finitos viram `null`, `BigInt` vira string e ciclos são
removidos — o contrato exige que a implementação mantenha essa propriedade.

## 4. Operações

Todas as operações são resolvidas a partir do LaTeX; a coluna "params" é o que
`actions.js` lê da detecção interna.

| operação | tipo detectado | params lidos | settings lidos | saída observada |
| --- | --- | --- | --- | --- |
| `limit` | `limit` | `limitAnalysis` (closure) | — | `kind`, `latex`, `numeric` |
| `determinant` | `determinant` | `matrixRows`, `numericMatrix` | — | `expansion`, passos |
| `matrix_product` | `matrix_product` | `leftMatrix`/`rightMatrix` | — | matriz resultante |
| `gaussian` | `gaussian` | `gaussianAnalysis.matrix` | — | `solution`, `hasUniqueSolution` |
| `root_finding` | `root_finding` | `mathJsExpr`/`equation`, `domain` | `x0`, `maxIterations`, `damped` | raízes, iterados |
| `summation` | `summation` | `sumAnalysis` | — | `total`, `totalTerms` |
| `simplex` | `simplex` | `matrix`, `vars`, `basicVars` | — | `status`, passos, básicas |

Regras:

1. `operacao` desconhecida → `erro`/`operacao-nao-suportada` (não `throw`).
2. A detecção precisa existir e ser compatível com a operação; senão
   `rejeitado`/`familia-nao-suportada` ou `tipo-nao-plotavel`.
3. `root_finding` já limita `maxIterations` a `1..100` em `actions.js`; a API
   fixa `ITERACOES_MAX_NEWTON = 100` e rejeita valores fora da faixa em vez de
   silenciosamente cortar.
4. `limit` e `summation` dependem de objetos calculados na detecção; por isso a
   execução **sempre** refaz a classificação. Não existe caminho "só params".
5. Nenhuma operação executa código de aluno. O executor de código (blocos,
   JavaScript/Python do usuário) não faz parte do motor e não deve ser
   importado pelo pacote.

## 5. Catálogo de famílias e tipos

Famílias: `algebra` (5 tipos), `matrix` (3) e `visualization` (16).

| id | família | operação |
| --- | --- | --- |
| `limit` | algebra | `limit` |
| `determinant` | matrix | `determinant` |
| `matrix_heatmap` | matrix | — |
| `matrix_product` | matrix | `matrix_product` |
| `definite_integral` | visualization | — |
| `simplex` | algebra | `simplex` |
| `indefinite_integral` | visualization | — |
| `gaussian` | algebra | `gaussian` |
| `pde_heat` | visualization | — |
| `ode_2nd` | visualization | — |
| `ode_1st` | visualization | — |
| `root_finding` | algebra | `root_finding` |
| `summation` | algebra | `summation` |
| `vector_field_3d` | visualization | — |
| `vector_field_2d` | visualization | — |
| `parametric_surface_3d` | visualization | — |
| `parametric_3d` | visualization | — |
| `parametric_2d` | visualization | — |
| `linear_constraint` | visualization | — |
| `surface_3d_pm` | visualization | — |
| `surface_3d` | visualization | — |
| `contour_map` | visualization | — |
| `polar` | visualization | — |
| `explicit_2d` | visualization | — |

`feasible_region` não é tipo do registry: é ferramenta complementar do Simplex
e candidato próprio (`TipoRenderizador`), como já acontece em `graficos/index.ts`.

## 6. Limites

Valores medidos na 3.2 (cgroup de 4 GiB, motor já compilado; tempos de relógio
de parede):

| fato medido | resultado |
| --- | --- |
| `y=` + 5.200 termos `x^n` = **20.801 caracteres** | aceito como `explicit_2d`, ~170 ms |
| 3.000 níveis de parênteses | rejeitado ("Lado direito invalido"), ~16 ms |
| 12.000 níveis de parênteses | rejeitado, ~71 ms, sem exceção |
| limite | ~1–6 ms |
| Newton | ~5–34 ms |
| todos os 79 casos de classificação | máximo 170 ms, nenhum > 5 s |

O motor **não tem corte explícito de tamanho, profundidade ou tempo** no
caminho de classificação. O caso de 20.801 caracteres foi aceito; os 12.000
níveis foram recusados pela validação sintática, não por um limite declarado.

### 6.1 Valores propostos

| limite | valor | unidade | imposto hoje? | justificativa |
| --- | --- | --- | --- | --- |
| `LATEX_MAX_CARACTERES` | **24.000** | caracteres | **não** | preserva os 20.801 medidos com folga de ~15%; corta entradas de 100k+ antes do parser |
| `LATEX_MAX_PROFUNDIDADE` | **128** | níveis | **não** | fórmulas reais ficam abaixo de 20; 128 fica longe dos 3.000 que já falham e protege a pilha do parser |
| `MATRIZ_MAX_DIMENSAO` | **16** | linhas ou colunas | **não** | cobre 2×2/3×3 do produto, determinante e sistemas; 16×16 já é grande para heatmap/passos |
| `MATRIZ_MAX_CELULAS` | **256** | células | **não** | 16×16; impede matrizes esparsas gigantes e passos O(n³) sem teto |
| `DETERMINANTE_MAX_ORDEM` | **3** | ordem | **sim** | `DeterminantType` só aceita 2×2 e 3×3; 4×4 hoje não detecta |
| `AMOSTRAS_MAX_POR_SERIE` | **2.000** | amostras | **sim** (fixo no código) | laços atuais vão até 1.200 (integrais), 801 (paramétricas) e 420 (polar); o teto não restringe o que já existe |
| `AMOSTRAS_TOTAIS_MAX` | **20.000** | amostras | **não** | várias séries × 2.000; limita memória do JSON de dados de gráfico |
| `ITERACOES_MAX_NEWTON` | **100** | iterações | **sim** | `actions.js` já faz `Math.min(100, …)` em `maxIterations` |
| `ITERACOES_MAX_SIMPLEX` | **24** | iterações | **sim** | laço do Simplex já para em `iteration < 24` |
| `TERMOS_MAX_SERIE` | **500** | termos | **sim** | `MAX_TOTAL_TERMS = 500` em somatório/produtório |
| `PASSOS_MAX_RESULTADO` | **500** | passos | **não** | evita serializar passos sem fim; 500 cobre os casos observados (Simplex 10, Newton ~15/raiz) |
| `TEMPO_MAX_CLASSIFICACAO_MS` | **1.000** | ms | **não** | máximo observado 170 ms; ~5,9× de folga |
| `TEMPO_MAX_OPERACAO_MS` | **3.000** | ms | **não** | Newton observado ≤ 34 ms; limite generoso para Simplex/limite |
| `TEMPO_MAX_TOTAL_MS` | **5.000** | ms | **não** | orçamento do pedido no Worker (classificação + execução) |
| `CACHE_MAX_ENTRADAS` | **20** | entradas | **sim** | `ANALYSIS_CACHE_MAX = 20` no registry |
| `SAIDA_MAX_CARACTERES` | **1.000.000** | caracteres | **não** | teto de JSON; acima disso a resposta é truncada com `truncado: true` |

### 6.2 O que hoje **não** é imposto

- tamanho do LaTeX (20.801 caracteres passaram);
- profundidade (3.000/12.000 níveis foram recusados pela sintaxe, não por um
  limite explícito);
- dimensão/células de matriz (não há checagem antes do solver);
- total de amostras por pedido;
- passos/tamanho da resposta;
- tempo (não há `timeout`; um `simplify`/`limit`/nerdamer patológico pode
  rodar até terminar ou estourar a pilha);
- cancelamento nas ações (`executarAcao` não recebe sinal; só a renderização
  Plotly/canvas usa `AbortSignal` hoje).

### 6.3 Onde aplicar

1. **Antes do parser:** `latex` é string? tamanho ≤ 24.000? profundidade
   estimada por contagem de `{`/`(`/`\begin` ≤ 128?
2. **Na classificação:** whitelist dos 24 ids; sem detecção → `rejeitado` com
   código; cache LRU de 20.
3. **Na validação da operação:** id em `OPERACOES_SUPORTADAS`; parâmetros
   exigidos presentes; dimensões/iterações dentro do teto.
4. **No cálculo:** amostras/iterações/termos limitados; checagem cooperativa
   de cancelamento a cada lote (ex.: 256 amostras ou 1 iteração).
5. **Na serialização:** `PASSOS_MAX_RESULTADO` e `SAIDA_MAX_CARACTERES`;
   `truncado: true` quando cortar.
6. **No Worker:** `TEMPO_MAX_TOTAL_MS` com `terminate()` se o prazo estourar.

## 7. Segurança

### 7.1 Invariante desejado

> A entrada é analisada como estrutura de dados matemática. Nunca é avaliada
> como JavaScript, comando de shell, acesso a arquivo ou rede.

Isso significa: LaTeX → tokenizer/AST → validação → expressão mathjs/AST →
avaliação numérica ou nerdamer. Não significa que a implementação atual já
cumpra o invariante em todos os caminhos: há dois `new Function` e um `fetch`
de desenvolvimento no código importado pelo motor (abaixo).

### 7.2 Onde mathjs e nerdamer avaliam strings hoje

| arquivo | chamada | o que entra |
| --- | --- | --- |
| `origem/src/lib/math/math-engine/domain-parser.js` | `math.evaluate` | limites de domínio |
| `.../equation-classifier.js` | `math.evaluate`, `math.parse(...).compile().evaluate` | coeficiente/lado direito |
| `.../equation-validator-core.js` | `math.parse`, `math.evaluate` | expressão combinada, lados, coeficientes |
| `.../ode-pattern-matcher.js` | `math.evaluate` | condições iniciais e coeficientes |
| `.../plots/basic-plots.js` | `math.evaluate`, `math.parse` | `expr`, `exprX/Y/Z`, `boundaryExpr` |
| `.../plots/integral-plots.js` | `math.evaluate` | integrando e limites |
| `.../plots/pde-plots.js` | `compiledAlpha.evaluate` | coeficiente de difusão |
| `.../plots/vector-plots.js` | `math.parse(...).compile().evaluate` | componentes do campo |
| `.../solvers/ode-numerical-solver.js` | `math.compile(expr)` | EDO |
| `.../types/root-finding-type.js` | `math.parse(...).compile()` | `mathJsExpr` |
| `modules/limit-classifier.ts` | `math.parse` / `compiled.evaluate` | expressão do limite |
| `modules/limit-engine.ts` | `math.parse(...).compile()` | expressão do limite |
| `modules/nerdamer-calculus-adapter.js` | `nerdamer(\`diff(...)\`)` etc. | expressão interpolada em string |
| `modules/nerdamer-limit-adapter.ts` | `nerdamer(\`limit(...)\`)`, `math.evaluate` | expressão e alvo |
| `math-modules/nerdamer-calculus-adapter.js` | `math.evaluate` | resultado simbólico |
| `actions.js` | indireto (solvers) | parâmetros da detecção |

O adaptador `graficos/index.ts` também chama `classifyEquationPlot` e
`classifyLatex` com o LaTeX cru; a renderização (`renderCandidate`) usa mathjs
e Plotly.

### 7.3 Superfície de risco encontrada

> **Atualização motor-seg (endurecimento):** os itens 1, 3 e 4 foram
> resolvidos; o item 7 foi mitigado por whitelist; o item 8 ganhou limites,
> mas continua sem timeout/Worker. O detalhe antes/depois, os valores e o que
> ficou aberto estão em
> [`MOTOR-EQUACOES-ENDURECIMENTO.md`](MOTOR-EQUACOES-ENDURECIMENTO.md).
>
> | item | estado após motor-seg |
> | --- | --- |
> | 1. `mathjs` com `create(all)` exportado | **resolvido**: `entry.js` não exporta mais `math`; a instância interna é validada por AST/limites e a API pública é `avaliarExpressao` |
> | 2. CVEs do parser mathjs | mantido pinado em 15.2.0; monitorar |
> | 3. `new Function` em `ode-math.js` | **resolvido**: avaliador aritmético por whitelist, sem `Function`/`eval` |
> | 4. `Function(...)` no solver paramétrico | **resolvido antes** (item 3.3, `avaliarLimiteSeguro`) |
> | 5. `fetch` DEV do monitor | fora do caminho de cálculo; não alterado |
> | 6. `localStorage`/`sessionStorage` | fronteira do frontend; não alterado |
> | 7. nerdamer interpolado | **mitigado**: whitelist de expressão/variável/alvo antes de `diff`/`integrate`/`defint`/`limit` |
> | 8. sem timeout | **parcial**: limites de tamanho/profundidade/tokens/cadeia e teto de amostragem; timeout/Worker seguem pendentes |


1. **`mathjs` com `create(all)`** (`engineMath.js`): todas as funções estão
   disponíveis, incluindo `import`, `createUnit`, `evaluate`, `parse`,
   `simplify`, `derivative`, `resolve` e `help`. A instância é exportada por
   `entry.js` (`export { math }`), então qualquer consumidor pode chamar
   `math.evaluate` diretamente. O parser de expressões do mathjs **não é um
   sandbox**; a própria documentação recomenda desabilitar
   `evaluate`, `parse`, `simplify` e `derivative` e não executar entrada
   arbitrária no servidor
   ([mathjs — Security](https://mathjs.org/docs/expressions/security.html)).
   **Status motor-seg:** resolvido — `entry.js` não exporta mais `math`; a
   instância interna valida tamanho/profundidade/AST e a API pública é
   `avaliarExpressao(expr, escopo)`.
2. **CVEs recentes do parser mathjs:** a versão instalada é **15.2.0**, fora das
   faixas afetadas por CVE-2026-41139 (13.1.0 até antes de 15.2.0) e
   CVE-2026-40897. Isso reduz o risco conhecido, mas não transforma o parser em
   sandbox; dependência deve ficar pinada e monitorada
   ([NVD CVE-2026-41139](https://nvd.nist.gov/vuln/detail/cve-2026-41139)).
3. **`new Function` em `ode-field/ode-math.js`:** `parseMathFunction` monta
   `new Function('x','y',…, "'use strict'; return (" + clean + ");")`. O
   saneamento atual traduz `^` para `**`, multiplicação implícita e nomes de
   `Math.*`, mas **não é uma whitelist**: não rejeita `;`, `)`, `=>`, strings
   ou identificadores desconhecidos. Hoje o caminho real da EDO injeta funções
   mathjs compiladas via `setFieldFunctions`, e os usos de `parseMathFunction`
   ficam nos presets/`ODESystem` internos; ainda assim, o sink não pode
   atravessar a fronteira do motor. **Status motor-seg:** resolvido — avaliador
   aritmético por whitelist, sem `Function`/`eval`; ver
   [`MOTOR-EQUACOES-ENDURECIMENTO.md`](MOTOR-EQUACOES-ENDURECIMENTO.md).
4. **`Function(...)` em `solvers/parametric-surface-solver.js`:** os limites de
   domínio escritos na entrada (`0 <= u,v < 2*pi`, etc.) são avaliados
   diretamente por `Function(\`'use strict'; return (${maxStr})\`)()`. É o
   ponto mais crítico: `maxStr` vem de um `(.+)` da entrada e não passa por
   AST. O solver é chamado por `equation-validator-core.js` e
   `equation-classifier.js`, então o `Function` pode rodar **já na
   classificação**, não só na renderização. Deve ser substituído por
   `math.parse` + avaliação numérica com whitelist **antes** de extrair o
   motor. **Status:** já resolvido no item 3.3 (`avaliarLimiteSeguro`).
5. **`fetch('/__dev-error')` em `monitoring/monitor.ts`:** só executa sob
   `import.meta.env.DEV`, mas é um sink de rede dentro do código do motor.
   Deve ser injetado como porta (ou removido) no pacote `motor`; o motor não
   faz rede.
6. **`localStorage`/`sessionStorage` em `browser/platform.ts`:** dependência
   de navegador, não de cálculo; pertence ao frontend (ver documento de
   fronteira).
7. **Nerdamer:** as adaptações interpolam a expressão em strings
   (`diff(${expression}, ${variable})`, `integrate(...)`, `defint(...)`,
   `limit(...)`). O nerdamer tem um `new Function` interno em
   `Symbol.build`, mas o motor não chama `.build()`; o caminho usado é
   `nerdamer(...)`/`mapped_function`, que reparseia a expressão. Ainda assim,
   a interpolação não é uma validação: um `:=`, `;` ou parêntese extra pode
   mudar a expressão interpretada. O motor deve tokenizar/validar antes de
   interpolar e proibir `:=` e separadores. **Status motor-seg:** mitigado —
   whitelist de expressão/variável/alvo antes de montar a string.
8. **Sem timeout:** um `simplify`/`limit`/nerdamer patológico pode consumir
   CPU até terminar; o `new Function` e o parser profundo podem estourar a
   pilha. A classificação captura exceções dos detectores
   (`equation-type-registry.classify`), mas a execução pode propagar
   `RangeError`. **Status motor-seg:** parcial — há limites de tamanho,
   profundidade, tokens, cadeia de potência e amostragem; timeout/Worker
   continuam pendentes (seção 8).

### 7.4 Como o motor restringe hoje

- O LaTeX passa por `ExpressionParser.validateEquation` e por um parser
  dedicado (`origem/src/lib/math/parse/`); sintaxe inválida não chega ao
  cálculo.
- Só as 24 famílias registradas são consideradas; detectores que lançam são
  capturados e a classificação segue.
- `actions.js` só executa 7 ids; o `default` lança
  `Ação matemática não suportada`.
- `jsonSafe` remove funções, ciclos, `undefined` e não finitos.
- O registry tem cache LRU de 20 análises.
- A renderização já aceita `AbortSignal`; as ações não.
- Não há `child_process`, `fs`, `require` de arquivo, `XMLHttpRequest` ou
  `fetch` no caminho de cálculo (o `fetch` do monitor é DEV e o único achado).

O que **não** existe hoje: whitelist de nós/funções mathjs, instância mathjs
restrita, bloqueio de `import`/`createUnit`/`evaluate`/`simplify`/`derivative`,
remoção de `new Function`, timeout e Worker. Portanto o invariante da seção
7.1 é o alvo da extração, não uma garantia atual.

### 7.5 Endurecimento obrigatório antes da extração

1. **Zero `eval`/`new Function`/`Function` no pacote `motor`.** Substituir
   `parametric-surface-solver` e `ode-math` por AST mathjs + avaliação
   numérica, ou por um interpretador próprio com operadores/funções
   allowlisted.
2. **Instância mathjs restrita.** Criar com um subconjunto explícito (não
   `all`) e remover/negar `import`, `createUnit`, `evaluate`, `parse`,
   `simplify`, `derivative`, `resolve`, `help`, `typed`. Não exportar `math`
   na API pública.
3. **Whitelist de AST.** Rejeitar `AssignmentNode`, `FunctionAssignmentNode`,
   `AccessorNode`, `ObjectNode`, `IndexNode` fora de matriz, `BlockNode`,
   `ConditionalNode` e `FunctionNode` cujo nome não esteja no catálogo da
   família. Validar identificadores contra as variáveis declaradas.
4. **Nerdamer com tokenização prévia.** Só aceitar expressão composta de
   números, variáveis permitidas, operadores e funções allowlisted; proibir
   `:=`, `;`, `$`, aspas, `\text`, comentários e nomes de função fora do
   catálogo. Se não for possível garantir, manter nerdamer fora do pacote e
   tratar limite/integral simbólico como operação opcional.
5. **Sem strings/unidades fora de contexto.** `StringNode`, `UnitNode` e
   matrizes só são permitidos nas famílias que os usam (matriz/heatmap);
   `createUnit` nunca.
6. **Tempo e cancelamento.** Orçamento por pedido, checagem cooperativa e
   Worker com `terminate()`; o Worker é isolamento de thread, **não** é
   sandbox de segurança.
7. **Sem rede no motor.** Remover o `fetch` DEV ou injetá-lo como porta; never
   `fs`, `child_process`, `import()` dinâmico de URL.
8. **Dependências pinadas.** mathjs 15.2.0+, nerdamer 1.1.13; revisar
   advisories a cada atualização e manter o lockfile.
9. **Testes de abuso.** Casos com `);`, `=>`, `import(...)`, `createUnit`,
   `f(x):=`, `\text{...}`, aninhamento 3.000/12.000, 20.801 caracteres e
   timeout; todos devem virar `rejeitado`/`erro` sem executar nada.

O **executor de código de alunos não faz parte do motor**. Se ele existe em
outro ponto do produto, é um subsistema separado, com sandbox própria; o
pacote `motor` não deve importá-lo nem compartilhar `mathjs` com ele.

## 8. Cancelamento e Worker (plano, sem implementar)

### 8.1 Cancelamento

- A API recebe `SinalCancelamento` (seção 2). O adaptador do frontend escuta
  `AbortSignal` e chama os ouvintes.
- Fases: fila → parse/validação → classificação → cálculo → serialização.
  Cada fase checa `cancelado` antes de começar e a cada lote de trabalho
  (ex.: 256 amostras, 1 iteração de Newton/Simplex, 1 detector).
- Cancelar produz `rejeitado`/`cancelado` (ou `erro`/`cancelado` se a
  operação já começou), nunca resultado parcial.
- Renderização Plotly/canvas já usa `AbortSignal`; a extração deve preservar
  esse caminho no frontend, mas o cálculo puro passa a aceitar o mesmo sinal.
- Timeout é um cancelamento por prazo: `TEMPO_MAX_*`; o Worker usa
  `terminate()` porque código síncrono não é interrompível de dentro.

### 8.2 Worker dedicado

- **Um Worker por host/aba**, módulo (`type: 'module'`), carregado sob demanda
  como o bundle atual (`carregarMotor` já é lazy).
- Protocolo em `contrato.ts`: `MensagemParaWorker` / `MensagemDoWorker`, com
  `id` de correlação; `cancelar` só atinge o pedido de mesmo `id`.
- O Worker importa o pacote `motor` puro (sem DOM/Plotly/canvas). O frontend
  recebe dados de gráfico prontos e renderiza no thread principal.
- Main thread: `postMessage` + `Promise` por `id`; timeout de
  `TEMPO_MAX_TOTAL_MS`; ao estourar, `terminate()` e recria o Worker.
- Coalescência: se uma nova análise chega enquanto a anterior roda, cancela a
  anterior e mantém só a última (o editor digita rápido).
- Limite de mensagem: `SAIDA_MAX_CARACTERES`; se o resultado for maior, o
  Worker trunca com `truncado: true` antes de postar.
- Sem DOM, sem `window`, sem `document`, sem Plotly, sem `fetch`, sem acesso a
  arquivo no Worker. O Worker não é fronteira de segurança; as regras da
  seção 7.5 valem dentro dele.
- Fallback: se `Worker` não estiver disponível, executar no thread principal
  com fatiamento cooperativo (somente para entradas pequenas) e o mesmo
  contrato.

## 9. Versionamento e compatibilidade

- `CONTRATO_VERSAO` começa em 1 e só muda com quebra de forma.
- Aditivo (novo campo opcional, novo código de rejeição, novo tipo) pode
  entrar em 1.x; remoção/renomeação/troca de semântica exige 2.
- A fixture da 3.2 é o oráculo de paridade: a 3.4/3.5 deve continuar
  reproduzindo os 79 casos de classificação e os 23 numéricos, com as mesmas
  tolerâncias, antes de ligar a API no frontend.
- `contrato.ts` não é importado por ninguém nesta etapa; quando for, a
  primeira implementação deve ser um adaptador fino sobre `vendor/`, não uma
  reescrita.

## 10. Critérios de aceite da 3.3

- [x] Contrato tipado com `CONTRATO_VERSAO = 1`, entrada, saída discriminada,
      famílias, 24 tipos, 7 operações e enums fechados.
- [x] Limites de tamanho, profundidade, matriz, amostras, iterações e tempo,
      com valores justificados e marcação do que já é imposto.
- [x] Segurança documentada com os sinks reais de mathjs/nerdamer,
      `new Function` e `fetch`, e o plano de endurecimento.
- [x] Cancelamento e Worker planejados, sem implementação.
- [x] Fronteira 3.4 em [`docs/MOTOR-EQUACOES-FRONTEIRA.md`](MOTOR-EQUACOES-FRONTEIRA.md).
- [x] `contrato.ts` sem imports e sem ser importado.
- [ ] `./scripts/teste-memoria-limitada.sh npm run check:ci` com 0 erros.

## 11. Referências

- [`docs/PARIDADE-MOTOR-EQUACOES.md`](PARIDADE-MOTOR-EQUACOES.md)
- [`vendor/equation-engine/README.md`](../vendor/equation-engine/README.md)
- [`vendor/equation-engine/actions.js`](../vendor/equation-engine/actions.js)
- [`vendor/equation-engine/entry.js`](../vendor/equation-engine/entry.js)
- [`vendor/equation-engine/bridge.js`](../vendor/equation-engine/bridge.js)
- [`src/lib/block-studio/equacao/graficos/index.ts`](../src/lib/block-studio/equacao/graficos/index.ts)
- [mathjs — Security](https://mathjs.org/docs/expressions/security.html)
- [NVD — CVE-2026-41139](https://nvd.nist.gov/vuln/detail/cve-2026-41139)
