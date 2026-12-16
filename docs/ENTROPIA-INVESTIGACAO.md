# S-Score · estado da investigação em 16/12/2026

O S-Score estima a carga simultânea do slide. A escrita do LaTeX afetava a nota mesmo com projeção idêntica. A primeira correção trata as quebras de linha do arquivo.

## Evidência disponível

| Conjunto                          | Resultado local                                                                                         | Limite da interpretação                                                                               |
| --------------------------------- | ------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| 28 casos de calibração            | 28 faixas aceitas                                                                                       | As regras foram ajustadas com esses exemplos.                                                         |
| 18 controles de estrutura         | 13 → 16 acertos, três vermelhos preservados                                                             | Os casos 9 e 18 ainda divergem, em sentidos opostos. Ambos têm tabelas.                               |
| 50 slides de cinco aulas novas    | 16 acertos exatos, 22 de 23 alertas esperados, 21 alertas extras, quatro de quatro vermelhos detectados | Cada aula foi avaliada pelo próprio agente que a escreveu. Falta avaliação independente por docentes. |
| 940 combinações de texto e imagem | O ajuste estrutural final preservou notas, faixas e códigos de sugestão                                 | As combinações reutilizam 188 imagens em cinco volumes de texto.                                      |

As quatro faixas são simples, OK, atenção e vermelho. Na contagem binária de alertas, atenção e vermelho contam como positivos. O motor marcou 27 vermelhos entre os 50 slides, incluindo os dez de álgebra. O julgamento dos autores pode misturar carga visual, dificuldade conceitual e qualidade da explicação. O resultado de 16/50 continua em aberto.

## Pares de LaTeX no Chromium

Comparamos nove pares com imagens idênticas no KaTeX e dois controles com mudança visual, em área fixa de 1000 × 600. A comparação cobre a fórmula isolada. O motor recebeu um slide com título “Exemplo”, que por si só gera um alerta editorial. Evitar esse título ao estudar recomendações.

Nas cinco variações de quebras no arquivo, cada linha extra custava 12 bits. A derivação de cinco passos chegou a contar 17 linhas e passou de 39 para 77 pontos, em vermelho. Contando apenas separadores explícitos, os cinco pares passaram a coincidir. Revelar um passo ou cinco ainda resulta em 22 e 39 pontos. A matriz 2 × 2 recebe 25 e a 3 × 3 recebe 30. Espaços simples já eram estáveis. Chaves em potências, estilo e delimitadores ainda alteram os bits.

A correção preservou as faixas dos 18 controles e dos 50 slides, com 28/28 na calibração. Mudaram as notas do controle 10, de Cálculo 8 e 9 e de Álgebra 4. Em Cálculo 8 o texto superou a fórmula como maior contribuinte. A primeira sugestão mudou de separar a derivação para dividir o slide. O autor avaliou esse slide como OK.

**Hipótese rejeitada.** Retirar globalmente o custo das chaves de agrupamento, inclusive em fórmulas no texto, manteve 16/50 acertos exatos. Houve 20 alertas extras em vez de 21, mas duas omissões em vez de uma. Cálculo 8 melhorou e Cálculo 4 perdeu um alerta esperado. Não aplicar esse desconto geral.

## Comprimento da fórmula e divisão em blocos

Em um slide com título informativo, comparamos seis escritas de uma equação de dez caracteres. Espaços antes do sinal de igualdade levaram a fonte a 74, 75, 84, 85 e 100 caracteres. As imagens da fórmula no Chromium coincidiram. Sozinha, ela manteve 10 pontos. Ao lado de um polinômio longo, o slide passou de 72 para 77 no corte de 75 (competição entre protagonistas) e para 87 no de 85 (blocos densos e aperto). Agora os dois cortes ignoram espaços, quebras e recuos. Todas as duplas ficaram em 72. Os resultados exportados dos 18 controles e das 50 referências permaneceram idênticos aos da correção anterior. Os valores dos cortes continuam heurísticos.

Também simulamos de um a seis passos de uma resolução quadrática, em um ambiente aligned ou em blocos independentes. Com cinco passos, o primeiro recebeu 38 e atenção, o segundo 36 e OK. Com seis, 44 e atenção contra 45 e OK. O diagnóstico de cinco linhas reconhece uma derivação dentro de aligned. Não há evidência suficiente para tratar equações vizinhas como passos de uma derivação. A simulação não comparou a geometria final no editor.

## Tabelas e explicações

No Markdown dos controles 9 e 18, variamos a posição e a divisão do mesmo texto. A ordem não alterou a nota para um número fixo de blocos. O controle 9 manteve 49 e OK nas cinco variantes. No 18, juntar os dois parágrafos elevou a nota de 65 para 75. A carga textual passou de 112,6 para 129,8 bits e a penalização por desequilíbrio de 67,7 para 89,9. Verificar a altura realmente usada em relação à área reservada pelo importador.

**Resultado negativo.** Estender o teto por excesso de carga a uma tabela com texto em coluna única reduziu o controle 18 de 65 para 60 e Física 3 de 75 para 70. Nenhuma faixa mudou nos 68 casos. Não incorporar essa extensão com a evidência atual.

## Próximo experimento

1. Ampliar a amostra com pares inéditos de equações equivalentes. Variar espaços, quebras no arquivo, delimitadores e escrita de matrizes sem mudar o resultado renderizado. Incluir vetores, frações aninhadas e derivações em `aligned` com matrizes internas. Conferir a equivalência no navegador com a mesma fonte, escala e área.
2. Adicionar controles em que muda a projeção de fato. Comparar uma linha visível com cinco, uma matriz pequena com outra maior e passos revelados com todos os passos simultâneos. Separar casos de desenvolvimento e validação por aula antes de pontuar.
3. Registrar linhas visíveis, bits de texto, estrutura, conflito, pico, nota, faixa e primeira orientação. Comparar o mesmo conteúdo em um bloco e em vários. Verificar se o custo acompanha a carga exposta e se a ação recomendada reduz o problema.
4. Comparar cada alteração isoladamente. Procurar estabilidade nos pares equivalentes e sensibilidade nos controles de carga real. Medir alertas extras e omissões por disciplina. Preservar casos graves e não selecionar parâmetros pelo resultado das cinco aulas já examinadas.

### Onde procurar

- [modelo.ts](../src/lib/deck/entropia/modelo.ts) — `latexVisivelEquacao` conta separadores explícitos quando a expressão está completa. Os cortes de 75 e 85 caracteres em oratoria.ts e modelo.ts ainda incluem comandos de estilo. Comparar com o reconhecimento de ambientes em [etapas.ts](../src/lib/block-studio/equacao/etapas.ts). Uma linha interna de matriz pode ter custo visual sem ser uma etapa da derivação.
- [texto.ts](../src/lib/deck/entropia/texto.ts) — `contarComandosLatex` inclui sintaxe nos operadores e nos símbolos. Isolar o efeito de chaves, comandos de estilo e nomes de ambientes antes de alterar os pesos.
- [estrutura.ts](../src/lib/deck/entropia/estrutura.ts) e [markdown.ts](../src/lib/importacao/markdown.ts) — conferir se as alturas reservadas por `pesoLinhaMarkdown` refletem a área ocupada. Isolar a contribuição do número de blocos, principalmente depois do quarto.
- [diagnosticos.ts](../src/lib/deck/entropia/diagnosticos.ts) e [sugestoes.ts](../src/lib/deck/entropia/sugestoes.ts) — conferir se títulos, legendas e explicações de apoio geram orientações acionáveis. Testar tanto o editor quanto o modo de leitura.

## Decisões anteriores

- O gradiente usa 32 intervalos. Em fundo uniforme com ruído de luminância até ±3, o pico calculado é 6,71 e a largura do intervalo é 8. Essa garantia não vale perto de bordas.
- A penalidade por desequilíbrio de área é limitada ao excesso de carga apenas em uma coluna de texto com código ou equações. Estender o limite a todas as pilhas rebaixou 38 alertas com imagens. Remover a estrutura inteira elevou as omissões de 1 para 11 nas cinco aulas.
- Alterar os limiares gerais entre −10 e +10 pontos não superou 16/50. Manter os componentes interpretáveis. Os testes com redes neurais, Haar e índices de agrupamento não justificaram sua inclusão na nota individual.

## Verificação local

A partir da raiz do frontend, usar o [limitador de memória](TESTES-E-MEMORIA.md). Os conjuntos experimentais maiores ficam fora deste repositório.

```sh
npm test -- scripts/nuwell-entropy.test.mjs scripts/nuwell-entropy-oratoria.test.mjs scripts/otimizador-guloso.test.mjs scripts/dividir-bloco.test.mjs
npm run check
```

## Altura efetiva das tabelas no navegador

O componente DeckSlide foi montado com o CSS do editor no Chromium a 1280 e 900 px de largura. Foram 108 renderizações de oito slides com tabelas e dez montagens dos controles 9 e 18, incluindo repetições dos originais. Para cada montagem comparamos o peso fixo 1,45 com 0,28 e 0,20 por linha incluindo o cabeçalho, limitados a 1,45. A simulação altera somente o peso da linha da grade em uma cópia do slide. A altura da tabela vem do retângulo HTML e o tamanho efetivo da fonte é estimado pelo tamanho CSS multiplicado pelo zoom acumulado.

- No controle 18 a 1280 px, a tabela de 275 px recebeu 385, 348 e 298 px. O primeiro texto passou de 19,8 para 23,5 e 29,4 px. A penalidade por desequilíbrio caiu de 67,7 para 46,8 e 24,4 bits. A nota caiu de 65 para 60 e 53, sempre com atenção e sugestão de dividir. A 900 px, a fonte do primeiro texto passou de 13,5 para 16,6 e 20,8 px.
- No controle 9 a 1280 px, o texto passou de 24,8 para 30,7 px na alternativa de 0,20. A nota permaneceu 49 e OK. O desequilíbrio já era zero. A reserva excessiva não explica o alerta ausente.
- A 900 px, a tabela do controle 11 caiu de 10,8 para 8,1 px com 0,20. Também houve redução de fonte em tabelas de Estatística e Computação. Nenhuma das 108 áreas principais exigiu rolagem vertical. A ausência de rolagem não garante legibilidade.

**Decisão.** Descartar a troca global por peso proporcional ao número de linhas. Testar redistribuição apenas quando a tabela mantém a fonte original e o menor texto ganha legibilidade nas duas larguras. Comparar essa recomendação com dividir o slide antes de mudar os limiares. Ainda falta validação com leitores.

## Redistribuição com proteção da fonte

No Chromium, comparamos oito slides com tabelas em 900, 1280 e 1060 px de largura. Foram 144 renderizações, contando o original, três alternativas e as duas partes da candidata de divisão do otimizador. A candidata representa uma ação disponível antes da seleção final do otimizador.

A folga é a diferença entre a altura reservada e a ocupada pela tabela, dividida pela soma das alturas dos blocos. Usamos a menor fração entre 900 e 1280 px. Transferimos 50%, 75% ou 90% dessa folga aos parágrafos, proporcionalmente à sua altura reservada. Exigimos ganho de pelo menos 1 px na menor fonte dos parágrafos, preservação da menor fonte de cada bloco, nota sem aumento e ausência de rolagem na área principal. Nos blocos toleramos 1 px de arredondamento. Escolhemos o maior ganho mínimo nas duas larguras, com preferência pela menor mudança em empate. A largura de 1060 px ficou reservada para verificação.

| Caso        | Fração da folga | Menor fonte de parágrafo em 1280 px | Nota original → ajustada | Notas ao dividir |
| ----------- | --------------: | ----------------------------------: | -----------------------: | ---------------: |
| Física 3    |             50% |                      28,4 → 30,7 px |                  75 → 62 |          34 e 11 |
| Controle 9  |             50% |                      24,8 → 30,7 px |                  49 → 49 |           37 e 8 |
| Controle 18 |             75% |                      19,8 → 30,7 px |                  65 → 52 |          60 e 10 |

Os três ajustes passaram também em 1060 px. Os outros cinco slides ficaram sem ajuste elegível. Em Física 3, a divisão levou ambas as partes a OK e a redistribuição manteve atenção. No controle 18, dividir manteve o primeiro parágrafo pequeno, deixou a primeira parte em atenção e a segunda em simples. Redistribuir recuperou o tamanho do texto mantendo a tabela ao lado da explicação no mesmo slide. O controle 9 já estava em OK. O ganho de fonte não resolveu a divergência com a referência de atenção.

**Decisão experimental.** Priorizar uma prévia de redistribuição no controle 18. Preservar a opção de divisão quando reduzir a carga simultânea for importante. A sugestão atual de dividir persistiu em Física 3 e no controle 18 mesmo após redistribuir. A validação cobre outra largura dos mesmos slides. Faltam aulas inéditas e julgamento humano antes de alterar as recomendações do editor.

## Recomendação no painel do editor

Ao abrir o S-Score em um slide que já sugere divisão, o painel pode oferecer **Redistribuir espaço** antes de dividir. A ação é opcional e altera somente os pesos das linhas em um gesto reversível. Não altera os limiares, o otimizador automático ou o conteúdo.

A simulação usa a largura atual, 900 e 1280 px. Exige ao menos 1 px de ganho na menor fonte dos parágrafos em cada largura, preserva a menor fonte de cada bloco, rejeita transbordamento além da tolerância de arredondamento de 1 px e exige nota igual ou menor. O painel mostra a previsão para a largura atual. A comparação usa o tamanho CSS e o zoom acumulado. Sem medidas válidas a sugestão fica indisponível.

Aplica-se à altura fixa, uma coluna, uma tabela convencional, parágrafos e título opcional. Na rolagem vertical os pesos das linhas não controlam a altura. O painel também omite a ação em leitura, durante edição de conteúdo e com uma visualização local da tabela diferente da salva.

O teste de navegador monta o palco com o controle 18 em 1060 px, compara a previsão com a fonte e a nota após o clique, verifica a preservação dos blocos, desfaz e ativa a rolagem. Execute no frontend, passando o caminho do Chromium como argumento opcional se necessário.

```sh
./scripts/teste-memoria-limitada.sh node scripts/entropia-tabela-browser.mjs
```
