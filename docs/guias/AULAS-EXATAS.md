# Aulas de exatas com SymPy no harness

O harness de autoria do Nuwell tem uma ponte SymPy local e um caminho de aula de
exatas para o Granite. O Granite escreve os exercícios; o harness calcula as contas
e monta o exemplo resolvido e o problema extra. A explicação conceitual é um
texto-base fixo por operação, sem chamada ao modelo. A opção **Conferir contas com SymPy** do editor continua sendo
outra coisa: ela é a conferência posterior, no navegador, e segue desligada por padrão.

## Ponte local

- \`harness/harness/sympy_worker.py\` é um processo separado que lê um JSON, calcula e
  devolve outro JSON. Ele carrega as rodas locais de \`public/sympy-verificacao\`
  (SymPy 1.13.3 e mpmath 1.3.0), sem rede, sem instalação e sem \`parse_latex\`.
- \`harness/harness/sympy_local.py\` mantém um worker vivo (um pedido por linha) e
  limita cada pedido a 20 s. Se o limite estourar ou o processo morrer, ele é
  encerrado e outro sobe no pedido seguinte. Erro, tempo esgotado, saída inválida ou
  worker ausente viram \`{ok: false, erro: ...}\`.
- A entrada passa por um parser AST restrito: números racionais exatos, símbolos
  reais, soma/subtração/multiplicação/divisão/potência, funções trigonométricas,
  \`exp\`, \`log\`, \`sqrt\`, \`Abs\` e \`factorial\`, além de matrizes de até 4x4. Nomes
  seguidos de parênteses são chamadas e só as funções permitidas passam. O worker
  aceita \`^\` e multiplicação implícita comum na normalização, mas o prompt pede a
  sintaxe Python/SymPy.
- Operações: \`simplificar\`, \`expandir\`, \`fatorar\`, \`resolver\`, \`derivar\`,
  \`integrar\`, \`limite\`, \`serie\`, \`autovalores\`, \`autovetores\`, \`determinante\` e
  \`conferir\`. Em \`conferir\`, a semântica é conservadora: só devolve equivalente
  quando a diferença é zero, inconsistente quando sobra uma constante numérica
  diferente de zero e \`nao_verificado\` no resto.
- Integral indefinida devolve o resultado com a constante \`C\` e até quatro linhas
  intermediárias, anteriores ao resultado final. Integral que o SymPy não resolve
  volta como \`ok: false\`; não é apresentada como resolvida.

## Caminho de aula do Granite

\`harness/harness/aula_exatas.py\` só entra quando o pedido é feito ao Granite e tem:

- quantidade explícita de slides;
- pelo menos uma operação reconhecida na lista acima;
- um pedido explícito de exemplo resolvido, passo a passo ou problema com resposta;
- nenhuma fórmula explícita no pedido (sinais como \`=\`, \`^\`, chamadas de função,
  entre outros). Pedidos com fórmula, figuras, tabelas, unidades ou material seguem
  pelo caminho geral.

O plano usa um exemplo e/ou um problema extra. Os slides restantes, até a quantidade
pedida, são explicações conceituais. Se o pedido não comporta os componentes
explícitos, o caminho não é usado.

1. O harness monta a explicação com o texto-base da operação, sem chamar o
   Granite. Com mais de um slide de explicação, o primeiro leva o texto e os demais
   repartem os três tópicos; com mais de quatro, o pedido segue pelo caminho geral.
Se o enunciado vier com fórmula, número ou símbolo, o harness usa um enunciado
padrão da operação em vez de falhar.

2. O Granite devolve um lote de exercícios no formato estruturado: título, enunciado
   sem fórmula, operação, expressão em sintaxe Python/SymPy, variável e, quando cabe,
   ponto, ordem ou matriz. O enunciado é validado para não conter números, variáveis,
   funções, parênteses ou símbolos. O modelo não calcula a resposta.
3. O harness manda cada expressão ao worker SymPy, confere o resultado e monta o
   slide de exemplo com um bloco de equação alinhado.
4. No problema extra, o harness calcula a resposta. Se o pedido permite atividade, o
   modelo escreve três alternativas erradas; cada uma é simplificada pelo SymPy e
   descartada se for equivalente à correta. A correta é a resposta calculada. Se não
   for possível ter três alternativas confiáveis, o problema extra vira um slide
   resolvido, sem quiz. Se o pedido disser para não criar atividades, o caminho não
   cria quiz.
5. Falhas do modelo ou do worker, depois das tentativas previstas, devolvem erro e
   preservam o deck original: nenhum slide parcial é gravado.

A explicação conceitual é sempre texto do harness, escrito e revisado no código
(`_EXPLICACOES`). O caminho não afirma que unidades, hipóteses ou linguagem natural
foram verificadas. Só os resultados das contas e a alternativa correta do quiz são
calculados pelo SymPy.

## Limites

- A conferência do editor continua com a gramática conservadora descrita em
  CONFERENCIA-SYMPY.md. Ela não cobre integrais, derivadas, autovalores, séries nem
  matrizes; esses blocos aparecem como **não verificado** no cartão quando passam por
  ela. O cálculo do caminho de aula é feito antes, no worker do harness, e não
  depende dessa gramática.
- Pedidos com fórmula explícita não usam este caminho; seguem pelo agente geral. O
  caminho não tenta verificar explicações em linguagem natural nem escolher equações
  para slides que não pediram contas.
- O caminho é específico do Granite. Outros modelos continuam pelo caminho geral; a
  opção do editor funciona com qualquer modelo.
- O worker limita entrada, nós AST, matriz a 4x4, expoentes e tempo; uma expressão
  fora desses limites vira erro, nunca resultado.

## Arquivos

- \`harness/harness/sympy_worker.py\` e \`harness/harness/sympy_local.py\`: ponte local.
- \`harness/harness/aula_exatas.py\`: plano, prompts, validação e montagem dos slides.
- \`harness/harness/agente.py\`: entrada do caminho no bloco do Granite.
- \`harness/testes/test_sympy_local.py\`: 14 testes da ponte, com o worker real.
- \`harness/testes/test_aula_exatas.py\`: 8 testes do caminho, com um modelo simulado e
  o worker real.
- \`scripts/browser/granite-sympy-avaliacao.mjs\`: avaliação real, pelo site, com
  Ollama, Granite, Vite e Playwright. Ela sobe um harness próprio com o código atual,
  liga a conferência do editor e salva o projeto, o deck, a execução, o relatório e
  capturas em \`avaliacoes-granite-sympy/projetos/<slug>/\`. Não faz parte do gate.

## Testes e avaliação real

Os testes do harness usam o worker SymPy de verdade e por isso são mais lentos que os
testes comuns. Rode-os pelo limitador do projeto:

    cd /home/nuwell/Documents/tests/nuwell/nuwell-frontend
    ./scripts/teste-memoria-limitada.sh bash -c 'cd harness && python3 -B -m unittest discover -s testes -p test_aula_exatas.py -v'
    ./scripts/teste-memoria-limitada.sh bash -c 'cd harness && python3 -B -m unittest discover -s testes -p test_sympy_local.py -v'

A avaliação com Granite real é manual e exige o Ollama em
\`http://127.0.0.1:11434\` com o modelo \`granite4.1:3b\`:

    DBUS_SESSION_BUS_ADDRESS=unix:path=/run/user/1000/bus ./scripts/teste-memoria-limitada.sh node scripts/browser/granite-sympy-avaliacao.mjs
    DBUS_SESSION_BUS_ADDRESS=unix:path=/run/user/1000/bus ./scripts/teste-memoria-limitada.sh node scripts/browser/granite-sympy-avaliacao.mjs --titulo "Autovalores de matrizes" --pedido "Crie 3 slides para o ensino médio sobre autovalores de matrizes, com um exemplo resolvido usando equações passo a passo e um problema extra com a resposta."

A avaliação liga a opção **Conferir contas com SymPy** no navegador. O caminho do
harness já usa o SymPy de qualquer forma; a opção é a conferência posterior do
editor. Os projetos gerados ficam em \`avaliacoes-granite-sympy/projetos/\` e podem
ser abertos apontando \`NUWELL_PROJECT_ROOT\` para \`avaliacoes-granite-sympy/\`.
