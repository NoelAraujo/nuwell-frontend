# Conferência de contas com SymPy

A opção **Conferir contas com SymPy** fica nas opções do assistente de IA do editor.
Ela vem **desligada por padrão** e vale para os pedidos enviados com a opção ligada.
O pedido não vai para nenhum serviço externo por causa da conferência: o cálculo roda
no próprio navegador, em um Web Worker local.

O harness de autoria também tem um caminho de aulas de exatas que calcula contas com
o SymPy antes de montar os slides. Ele é separado desta opção e é descrito em
[AULAS-EXATAS.md](AULAS-EXATAS.md).

## O que a conferência faz

Depois que o assistente termina uma execução que criou ou alterou equações, o
frontend captura as igualdades dos blocos de equação que mudaram desde o início
daquela execução. A comparação usa um instantâneo das equações tirado antes de o
pedido ser enviado; por isso uma execução que altera o mesmo bloco em vários
passos não perde as mudanças intermediárias. A análise roda em segundo plano,
pode demorar e **não bloqueia** a criação ou a edição dos slides.

Para cada igualdade analisada o turno mostra:

- o slide (quando ele ainda existe, o número atual);
- o bloco de equação;
- a expressão na forma LaTeX em que ela foi encontrada;
- o resultado: **equivalente**, **inconsistente** ou **não verificado**.

A verificação **não modifica os slides**. Ela também não substitui valores nas
expressões e não afirma que unidades físicas, hipóteses do problema ou explicações
em linguagem natural foram verificadas. O próprio turno repete essa limitação.

## O que é considerado equivalente ou inconsistente

O motor usa uma gramática própria, restrita, e só conclui quando a diferença
simbólica é decidível:

- **equivalente**: a diferença entre os dois lados, expandida, é exatamente zero
  para todo o domínio seguro da gramática;
- **inconsistente**: a diferença é uma constante numérica diferente de zero, como
  em 2 + 2 = 5; não há valor real que torne os lados iguais;
- **não verificado**: todo o resto, incluindo condições como x = 2, identidades
  que dependem de hipóteses, expressões fora do formato, resultados inconclusivos,
  tempo esgotado ou falha do motor.

Para não produzir falsos positivos, a gramática rejeita divisões por expressões
com variáveis, expoentes negativos ou zero, raízes (inclusive potências
fracionárias), funções trigonométricas e logarítmicas, valor absoluto, vetores,
derivadas, integrais, somatórios, unidades e símbolos como aproximadamente,
desigualdades e implicações. Números decimais escritos com vírgula ou ponto são
tratados como racionais exatos do texto (por exemplo, 0{,}10 = 1/10); uma
aproximação escrita com o sinal de aproximadamente não é conferida.

A gramática aceita, entre outras formas simples:

- igualdades escalares em um único nível, inclusive cadeias do tipo a = b = c
  (cada par vizinho é conferido);
- ambientes aligned, align, align*, gathered, gather, gather*, split, equation,
  multline, flalign e variantes de alignat, com linhas separadas por dupla
  barra invertida;
- frações (frac, dfrac, tfrac), multiplicação por cdot e times, divisão por
  barra, div e frações, potências com expoente inteiro positivo até 8,
  parenteses e colchetes;
- variáveis de uma letra, com subscritos simples, e letras gregas minúsculas;
- em blocos com dedução ativa, os passos (latex), as regras exibidas e, no modo
  de conta, as linhas auxiliares; a cópia antiga do latex de topo é ignorada
  quando os passos estão ativos;
- destaque e caixa em volta de uma linha inteira (alvo, boxed, textcolor e color)
  são removidos apenas para interpretar o conteúdo interno.

O que ainda fica de fora, de propósito nesta primeira versão: igualdades escritas
dentro de blocos de texto, lista, caixa, legenda, anotações ou material do aluno;
dados e objetivo de uma dedução; formulas com funções, vetores, derivadas,
integrais, somas, raízes, unidades, condições, desigualdades e aproximações; e
qualquer formato que a gramática não reconheça. Essas linhas aparecem como
**não verificado** quando chegam a ser lidas como uma igualdade, ou são ignoradas
quando não são uma igualdade.

## Limites e isolamento

- A análise usa uma fila e um worker por vez, para não carregar vários Pyodide
  ao mesmo tempo.
- O worker local carrega Pyodide 0.27.7 (Python 3.12.7), SymPy 1.13.3 e mpmath
  1.3.0 de public/sympy-verificacao. Nada é buscado de CDN.
- O tempo total padrão é de 60 segundos. Ao estourar, o worker é encerrado e as
  igualdades ainda pendentes ficam como não verificado; as que já tinham sido
  respondidas são preservadas.
- São apresentadas no máximo 100 igualdades por execução. Se houver mais, a
  interface avisa que a lista foi limitada.
- O worker recebe apenas os lados já convertidos para o alfabeto restrito. A
  entrada não é executada como Python; o motor usa ast.parse com uma whitelist
  de nós, limites de tamanho, de grau, de expoente, de variáveis e de operações.
- Para limitar o armazenamento da conversa, o resultado guardado mantém no
  máximo 40 itens e encurta expressões muito longas; o resultado ao vivo pode
  mostrar até 100.
- Uma execução retomada depois de um F5 não tem o instantâneo inicial daquela aba.
  Nesse caso a conferência não é feita, em vez de tratar todas as equações do
  arquivo como novas.

## Resultado desatualizado

O resultado fica ligado ao turno e à apresentação certa, não à última execução
ou à apresentação que está aberta. Se a equação do bloco for editada depois da
análise, a interface compara o conteúdo atual com a impressão do conteúdo que foi
conferido e marca o item como **desatualizada**, mostrando-o como não verificado
para o conteúdo atual. A mesma comparação vale depois de recarregar o editor,
porque a conversa guarda o resultado e a impressão do bloco.

## Quando o motor não carrega

Se o worker não iniciar, se os arquivos locais do Pyodide ou do SymPy não
carregarem, se o worker falhar no meio da fila ou se o tempo esgotar, nenhuma
igualdade é mostrada como correta: o que não foi decidido fica **não verificado**
e o turno informa que o motor não carregou, que o tempo esgotou ou que a
conferência falhou. Falhas da conferência não alteram o estado da execução, os
slides ou as propostas do assistente.

O aviso da opção e o texto do turno deixam claro que a conferência cobre apenas
igualdades algébricas simples. Ela não verifica unidades, hipóteses do problema
nem explicações em linguagem natural.

## Arquivos e licenças

- public/sympy-verificacao/worker.js: worker clássico que carrega o motor local.
- public/sympy-verificacao/motor.py: gramática restrita e verificação simbólica.
- public/sympy-verificacao/: runtime do Pyodide, rodas do SymPy e do mpmath.
- public/sympy-verificacao/VERSAO.md: versões, origem, hashes e licenças.
- docs/legal/PROCEDENCIA-E-LICENCAS.md e docs/legal/THIRD-PARTY-NOTICES.md:
  registro de terceiros do Pyodide, SymPy, mpmath, CPython e Emscripten.
- src/lib/harness/conferenciaSympy.ts: leitura do LaTeX, instantâneo, extração,
  fila do worker e compactação do resultado.
- src/lib/harness/assistente.svelte.ts: ciclo de vida da conferência no turno.
- src/lib/components/AssistenteOpcoes.svelte: opção e aviso.
- src/lib/components/AssistenteTurno.svelte: exibição por igualdade e marca de
  desatualizada.

## Testes

Os testes de extração não precisam de navegador e ficam em
scripts/testes/conferencia-sympy.test.mjs. O teste do worker real usa Vite,
Playwright e um fixture temporário e fica em
scripts/testes/conferencia-sympy-browser.test.mjs. O fluxo pelo assistente do
editor (API do harness simulada com eventos e NDJSON final, projeto temporario
e worker real) fica em scripts/testes/conferencia-sympy-assistente.test.mjs; a
integracao com um processo real do harness e um modelo falso ainda nao esta
coberta por esse teste. O caminho de calculo do harness tem testes proprios em
harness/testes/test_sympy_local.py e harness/testes/test_aula_exatas.py, e uma
avaliacao real com Granite descrita em AULAS-EXATAS.md. Depois do build, o worker
real servido a partir de dist pode ser conferido com
scripts/browser/conferencia-sympy-producao.mjs.

Os comandos de teste seguem o limitador de memória do projeto (systemd-run,
MemoryMax de 4 GiB e lock compartilhado). Nunca rode node --test ou Playwright
diretamente no host. Use o harness de desenvolvimento:

  cd /home/nuwell/Documents/tests/nuwell/nuwell-dev-harness
  ./nuwell-dev verificar
  ./nuwell-dev pronto

Em um terminal comum do usuário, o systemd --user precisa do bus de sessão
normal. Se o ambiente tiver DBUS_SESSION_BUS_ADDRESS apontando para outro bus, o
limitador falha ao criar a unidade transitória; nesse caso use o bus do usuário,
por exemplo DBUS_SESSION_BUS_ADDRESS=unix:path=/run/user/1000/bus antes do
comando. Isso não substitui o limitador: continua sendo systemd-run com o mesmo
cgroup e o mesmo lock.
