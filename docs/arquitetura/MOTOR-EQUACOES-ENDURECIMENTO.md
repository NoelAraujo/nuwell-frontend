# Endurecimento do motor de equações (motor-seg)

Este documento registra o que mudou no motor vendorizado para tratar equações
de decks importados/compartilhados como **entrada não confiável**, sem alterar o
resultado de equações legítimas. A fonte editada é `vendor/equation-engine/origem/`;
o bundle `src/lib/block-studio/equacao/graficos/engine.bundle.js` é gerado por
`npm run build:equation-engine`. Hashes e a lista de arquivos estão em
`vendor/equation-engine/provenance.json` e no `README.md` do vendor.

## 1. Modelo de ameaça

A entrada hostil chega como LaTeX (texto do deck) e, depois do parser, como
expressão mathjs/nerdamer. O invariante é: **a entrada é estrutura de dados
matemática; nunca vira JavaScript, comando, acesso a arquivo/rede ou mutação de
estado global**. O teste adversarial usa um sentinela (`globalThis.__pwned`) e
verifica que ele permanece `0` em todos os caminhos.

Antes deste trabalho, dois sinks podiam executar JavaScript ou mutar a
instância global do mathjs:

1. `ode-field/ode-math.js` montava
   `new Function('x','y',…, "'use strict'; return (" + clean + ");")`. O
   saneamento não era whitelist: `x); globalThis.__pwned=1; (x` executava.
2. `entry.js` exportava `math` inteiro (`create(all)`), com `import`,
   `createUnit`, `evaluate`, `parse`, `simplify`, `derivative`, `resolve`,
   `help` e `typed`. `engine.math.evaluate('createUnit("foo","2 m")')`
   funcionava e o chamador podia reparsear/avaliar texto arbitrário.

O solver paramétrico (`parametric-surface-solver.js`) já havia sido endurecido
antes (item 3.3, `avaliarLimiteSeguro`), então não foi tocado de novo.

## 2. Antes/depois por sink

| sink | antes | depois | prova |
| --- | --- | --- | --- |
| `ode-math.parseMathFunction` | `new Function` com tradução textual; `;`, `)`, `=>`, aspas e identificadores desconhecidos passavam | avaliador aritmético por whitelist (`seguranca/avaliador-aritmetico.js`): números, variáveis `x,y,mu,alpha,beta,gamma,delta,a,b,c,d`, constantes `pi/PI/e/E`, `+ - * / ^ ** %`, parênteses e funções fixas (`sin`, `cos`, `tan`, `asin`, `acos`, `atan`, `atan2`, `sinh`, `cosh`, `tanh`, `exp`, `log`, `log2`, `log10`, `sqrt`, `cbrt`, `abs`, `sign`, `floor`, `ceil`, `round`, `trunc`, `min`, `max`, `pow`, `hypot`). Rejeição lança `ErroSegurancaMotor`; `bindMathFunction` mantém o contrato antigo (campo zero). | `scripts/motor-equacoes-seguranca.test.mjs` |
| `entry.js` / `engineMath.js` | `export { math }` com a instância `create(all)` | `entry.js` não exporta mais `math`; exporta `avaliarExpressao(expr, escopo)`, `LIMITES_MOTOR`, `ErroSegurancaMotor` e `CODIGOS_SEGURANCA`. A instância interna é um Proxy que valida texto e bloqueia `import`, `createUnit`, `simplify`, `resolve`, `help`, `typed`, `config`, `reviver`, `replacer`. | grep no app: nada usava `engine.math`; paridade migrou para `avaliarExpressao` |
| `math.evaluate`/`math.parse`/`math.compile`/`math.derivative` | recebiam texto vindo do parser sem validação própria | antes de chamar mathjs: tamanho, profundidade de agrupadores, tokens e cadeia de potência; depois do parse, AST iterativa rejeita `AccessorNode`, `FunctionAssignmentNode`, `BlockNode`, `ConditionalNode`, `ObjectNode`, `UnitNode`, `IndexNode`, strings em `ConstantNode`, símbolos perigosos e as funções `import`, `createUnit`, `evaluate`, `parse`, `simplify`, `derivative`, `resolve`, `help`, `typed`, `compile`, `constructor`, etc. Cache de 100 expressões evita repetir a validação nos laços de amostragem. | `math.evaluate('createUnit("foo","2 m")')` e `math.evaluate('1; globalThis.__pwned=1')` falham; `sin(pi/2)` continua `1` |
| `nerdamer-calculus-adapter.js` | `diff(${expression}, ${variable})`, `integrate(...)`, `defint(...)` com interpolação direta | `validarTextoNerdamer` (caracteres permitidos, nomes proibidos, `:=`, `;`, `$`, aspas, `\`, `{}`, comentários, profundidade) + `validarNomeVariavel` antes de montar a string. Inválido → `null` (caminho numérico segue). | derivada/integral/limite hostis retornam `null` sem sentinela |
| `nerdamer-limit-adapter.ts` | `limit(${expression}, ${variable}, ${target})` interpolado | mesma whitelist para expressão/variável/alvo; `Infinity`/`-Infinity` são alvos permitidos. | idem |
| `analysis.js` / `equation-type-registry.js` | qualquer tamanho/profundidade chegava ao parser | antes do parser: LaTeX até 25.000 caracteres e 14.000 níveis de agrupamento. `analyzeMathInput` devolve rejeição com `codigo` (`entrada-muito-longa`, `profundidade-excedida`, `limite-excedido`); `classifyLatex` devolve lista vazia. | entradas de 80.000 caracteres e 40.000 níveis retornam em < 3 s |
| `basic-plots.js` | `buildLinearSamples`/`buildSurfaceGrid` usavam o `sampleCount` recebido | `limitarAmostras` corta em 20.000 pontos por série/grade; chamadas atuais (401, 420, 801, 50×50) não mudam. | `buildLinearSamples(..., 1e9)` devolve 20.000 |
| `vector-plots.js` | `vectorField3D` iterava `i += 1` sobre o domínio do deck; `vectorField2D` sondava de 0,5 em 0,5 | `passoGrade` mantém o passo original em domínios normais e aumenta quando o intervalo exigiria mais que 200 pontos por eixo; a sondagem 2D usa no máximo ~400 pontos por eixo. | domínio `[-1e12, 1e12]` não trava |

## 3. Limites adotados

| limite | valor | onde | justificativa |
| --- | --- | --- | --- |
| `LATEX_MAX_CARACTERES` | 25.000 | `analysis.js`, `equation-type-registry.js` | preserva o caso de 20.801 caracteres da fixture e o de 24.003 (aninhamento 12.000) que o parser já recusa; corta 100k+ antes do parser. |
| `LATEX_MAX_PROFUNDIDADE` | 14.000 | idem | teto duro acima dos 12.000 níveis da fixture. O parser de LaTeX já recusa ~3.000 níveis em <20 ms; este limite existe para o caso extremo, sem mudar a mensagem de rejeição observada. |
| `EXPRESSAO_MAX_CARACTERES` | 24.000 | wrapper mathjs | cobre a expressão gigante da fixture (20.801) com folga; corta payloads maiores. |
| `EXPRESSAO_MAX_PROFUNDIDADE` | 128 | wrapper mathjs | fórmula real fica abaixo de 20 níveis; protege a pilha do parser. |
| `EXPRESSAO_MAX_TOKENS` | 50.000 | wrapper mathjs | a soma de 5.200 termos tem ~20.800 tokens; o teto corta entradas patológicas sem limitar a fixture. |
| `EXPRESSAO_MAX_CADEIA_POTENCIA` | 256 | wrapper mathjs e avaliador da EDO | `a^b^c^…` explode a recursão; soma de potências (`x^0+x^1+…`) tem cadeia 1 e continua aceita. |
| `ODE_MAX_CARACTERES` | 4.096 | avaliador da EDO | expressões de EDO/presets são curtas; 4.096 é folgado e limita o parser. |
| `ODE_MAX_PROFUNDIDADE` | 128 | avaliador da EDO | idem mathjs. |
| `ODE_MAX_TOKENS` | 10.000 | avaliador da EDO | idem. |
| `NERDAMER_MAX_CARACTERES` | 4.096 | adaptadores nerdamer | expressões simbólicas do motor são curtas. |
| `NERDAMER_MAX_PROFUNDIDADE` | 128 | adaptadores nerdamer | evita aninhamento patológico antes do parser simbólico. |
| `AMOSTRAS_MAX_POR_SERIE` | 20.000 | `buildLinearSamples`, grades de superfície/polar | os laços existentes vão até 1.200/801/50×50; o teto não restringe o que já existe e limita chamadas futuras. |
| passo de grade | ≤200 pontos/eixo | `vector-plots.js` | `vectorField3D` e a sondagem 2D não percorrem domínio arbitrário vindo do deck. |

Os limites não são um sandbox: são validação de entrada. Tempo não é
interrompível de dentro do thread; o plano de Worker/timeout continua em
`docs/MOTOR-EQUACOES-API.md` §8.

## 4. Códigos de rejeição/erro

- `entrada-muito-longa` — acima do teto de caracteres.
- `profundidade-excedida` — acima do teto de níveis.
- `limite-excedido` — tokens, cadeia de potência ou amostras acima do teto.
- `expressao-invalida` — caractere/identificador/função fora da whitelist.

O `ErroSegurancaMotor` carrega `codigo`, `detalhe.limite` e `detalhe.observado`.
Mensagens são texto humano; a decisão deve usar `codigo`.

## 5. O que NÃO foi coberto

- **Timeout/Worker não foram implementados.** Expressão dentro dos limites ainda
  pode consumir CPU em `simplify`/`limit`/nerdamer patológico. O Worker da API
  §8 continua sendo o lugar correto para `TEMPO_MAX_*` e `terminate()`.
- **Não há cancelamento cooperativo** nos solvers; `AbortSignal` só existe na
  renderização.
- **A validação mathjs é blocklist de nós/funções perigosas + limites**, não uma
  allowlist exaustiva de todas as funções matemáticas. Uma função nova do mathjs
  precisa ser revisada; a versão está pinada (15.2.0) e deve ser monitorada.
- **Nerdamer continua sendo um parser externo.** A whitelist reduz a superfície
  (sem `:=`, `;`, aspas, `\`, `$`), mas não é um sandbox formal.
- **O caminho de renderização DOM/Plotly não foi fuzzado** neste trabalho; os
  testes de navegador existentes não foram executados nesta sessão. Os limites de
  amostragem cobrem os laços de dados, não o custo do Plotly.
- **Configurações de canvas/partículas** (`particleCount`, densidade etc.) não
  foram limitadas; o foco foi a expressão matemática e a grade de amostragem.
- **A profundidade de 14.000 no LaTeX é um teto de emergência**, não a proteção
  principal: o parser já recusa ~3.000 níveis. Valores entre 3.000 e 14.000
  continuam sendo recusados pelo parser, não pelo `codigo` de segurança.
- **Implicit multiplication** no avaliador da EDO cobre só número seguido de
  identificador (`2x`, `2 sin(x)`). `2(x+1)` continua rejeitado, como antes o
  `new Function` resultava em campo zero.
- **O bundle não foi medido**; o Proxy adiciona uma validação por expressão
  única (cache de 100) e não altera o caminho de avaliação por ponto.

## 6. Como verificar

```sh
npm test -- scripts/motor-equacoes-seguranca.test.mjs
npm test -- scripts/equacaoMotorParidade.test.mjs
npm test -- scripts/mathText.test.mjs
npm test -- scripts/equacaoMotor.test.mjs
npm test -- scripts/equacaoPlotLabels.test.mjs
npm test -- scripts/produto-matricial-modelo.test.mjs
npm test -- scripts/sistema-linear-modelo.test.mjs
npm run build:equation-engine
npm run check:ci
```

Todos os comandos de teste passam pelo limitador de memória (`scripts/testes.sh`).

> Nota de ambiente: neste worktree o `node_modules` é um symlink para fora da
> área gravável e o sandbox recusa escrita em `node_modules/.vite-temp`; por
> isso `npm run check:ci` direto pode falhar com `EROFS` antes de checar o
> código. Nesta sessão o `svelte-check` foi executado com um `vite.config.ts`
> equivalente em `/tmp` (0 erros, 4 avisos) e os quatro checks
> (`check:layers`, `check:skeleton`, `check:content-scale`, `check:janelas`)
> passaram com 0 erros.
