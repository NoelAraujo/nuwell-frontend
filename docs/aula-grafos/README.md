# Grafos em 120 minutos · Qual caminho é melhor?

Turma inicial de graduação, sem programação ao vivo. Ao final, cada aluno deve modelar uma rede, prever uma etapa da busca e justificar quando minimizar trechos ou somar pesos. Use os três quadros de [rotas.tex](rotas.tex) ou o [PDF](rotas.pdf) nos minutos 0, 50 e 92. Mantenha os minutos de viagem em segredo até o segundo quadro.

## Referências e escolhas de aula

Consultei descrições oficiais dos vídeos e notas de aula. As atividades e a distribuição do tempo abaixo são propostas próprias.

- [Tom Leighton, MIT, Graph Theory and Coloring, vídeo](https://ocw.mit.edu/courses/6-042j-mathematics-for-computer-science-fall-2010/resources/lecture-6-graph-theory-and-coloring/). A ligação entre horários e coloração inspira o desafio final de mudar o significado de uma aresta.
- [Erik Demaine, MIT, Breadth-First Search, vídeo e notas](https://ocw.mit.edu/courses/6-006-introduction-to-algorithms-fall-2011/resources/lecture-13-breadth-first-search-bfs/). A sequência aplicações, representação por adjacência e busca orienta a primeira hora.
- [CS50 AI, Harvard, Search, notas ilustradas](https://cs50.harvard.edu/ai/notes/0/). A exploração de labirintos e a fronteira motivam a fila humana e a distinção entre explorar e reconstruir a rota.
- [Srini Devadas, MIT, Dijkstra, vídeo](https://ocw.mit.edu/courses/6-006-introduction-to-algorithms-fall-2011/resources/lecture-16-dijkstra/). Da discussão de caminhos mínimos, use aqui o caso de pesos não negativos. Reserve ordenação topológica para outra aula.

## Roteiro do professor

| Minutos | Condução | Resposta esperada ou decisão |
|---|---|---|
| 0–8 | Mostre o primeiro quadro. Cada um escreve a rota com menos trechos. Peça a alguém que defenda a outra rota como opção para chegar cedo. | A–B–T tem dois trechos. Ainda faltam os tempos para decidir qual é mais rápida. |
| 8–20 | Em duplas, definam o que são os pontos e as linhas. Se só for permitido ir de T para B nesse trecho, ainda vale o voto inicial? | Cinco vértices e cinco arestas. Com essa mão única, resta A–C–D–T. Volte ao mapa sem setas. |
| 20–32 | Metade da sala escreve as listas de vizinhos, metade desenha a matriz. Troquem e encontrem uma inconsistência se alguém apagar só a entrada B,T. | A tem B,C. B tem A,T. C tem A,D. D tem C,T. T tem B,D. A matriz é simétrica, com dez uns. |
| 32–43 | Distribua cartões A,B,C,D,T. Uma pessoa opera a fila, outra marca descobertos ao enfileirar. Vizinhos em ordem alfabética. Pause depois de expandir B. | Fila C,T. C sai antes de T. Ao expandir C a fila vira T,D. |
| 43–50 | Rode BFS até esgotar a fila. Pergunte se todos os visitados entram na rota. Peça uma justificativa por camadas. | Camadas A / B,C / T,D. A primeira descoberta de T ocorre na camada 2. Voltar pelos pais dá T,B,A. |
| 50–60 | Revele o segundo quadro. Dê 30 segundos de voto individual, um minuto de conversa e repita a votação. Ouça uma justificativa de cada grupo. | A–B–T leva 10 min. A–C–D–T leva 6. Só a segunda rota atende ao prazo. |
| 60–65 | Intervalo. Deixe a pergunta “Quando podemos ter certeza do tempo até T?” na tela. | Retome com uma hipótese da plateia. |
| 65–80 | Execute Dijkstra, parando quando T recebe 10. Pergunte se já podemos parar. Peça ao público para escolher o próximo vértice pela distância total provisória. | Após B, C custa 2. Depois D custa 4 e melhora T para 6. Com pesos não negativos, T pode ser fechado ao sair como mínimo. |
| 80–92 | Repita com dois voluntários. Um conta arestas, o outro soma minutos. Cada um registra o predecessor de T e explica em que momento o escolheu. | BFS mantém B. Dijkstra troca B por D. Se houver confusão, refaça só a atualização 4 + 2 < 10. |
| 92–105 | Mostre o terceiro quadro. Peça o limiar exato em que a escolha muda. Aceite duas rotas no empate. | Com tempo x em B–T, compare 1+x com 6. Empate em 5. Com 4 vence a rota por B. |
| 105–115 | Agora os cinco pontos são provas. Uma linha significa que há aluno em comum. Dois horários bastam? Dê dois minutos para tentar e peça uma prova. | O ciclo A–B–T–D–C–A é ímpar. Alternar dois horários falha no fechamento. Três bastam com grupos {A,T}, {B,D}, {C}. |
| 115–120 | Saída individual. “Qual busca minimiza baldeações se cada aresta representa uma troca? E minutos de viagem não negativos? Quando as duas metas coincidem?” | BFS, Dijkstra e, como condição suficiente, tempos iguais e positivos. Peça o exemplo de 10 contra 6 se a justificativa faltar. |

Se houver atraso, corte a construção da matriz e preserve a segunda votação. Sem celulares, use um ou dois dedos para indicar via B ou via C e peça que todos revelem juntos. Se houver unanimidade, peça um contraexemplo antes de avançar.

## Como montar hoje no Nuwell

Importe [rotas.tex](rotas.tex) e selecione o desenho no palco. No primeiro quadro, clique em **BFS · A → T**. No segundo, clique em **Dijkstra · A → T**. O atalho usa o primeiro e o último nó declarados e deixa a demonstração no passo inicial. Para escolher outros extremos ou DFS, abra **Transformar em grafo**.

Para perguntar antes de demonstrar, escolha **Transformar em grafo → Caminho com menos arestas** ou **Caminho de menor custo**. O editor converte a figura e cria a atividade vinculada com gabarito em uma única operação. A rodada é aberta separadamente. Em um grafo convertido, use **Ações do grafo → Restaurar TikZ original**. Desvincule as atividades de sequência antes da restauração.

O atalho reconhece nós nomeados com coordenadas cartesianas explícitas e uma ligação por comando de desenho. Todas devem ter peso numérico ou todas devem estar sem peso. Macros, orientações mistas e desenhos incompatíveis permanecem como figuras. O grafo adota a aparência nativa. Para material incompatível, use a alternativa manual abaixo.

### Alternativa manual

Importe o .tex para manter o contexto. Em um bloco Grafos, use Construir → Código e cole a lista abaixo em modo texto. Escolha 2D, posicione B acima de C e D como no original, defina A como origem e T como destino. Oculte os pesos na primeira rodada e exiba na segunda.

```text
A -- B : 1
B -- T : 9
A -- C : 2
C -- D : 2
D -- T : 2
```

Em Demonstrar, prepare BFS e Dijkstra no passo inicial. Em Atividade, vincule o bloco de grafo e escolha sequência no grafo. Gere o gabarito de caminho BFS para a primeira pergunta e de caminho Dijkstra para a segunda. Use a distribuição das sequências para discutir as duas rotas. O mapa de calor por vértice perde a ordem. Faça o empate oralmente para evitar corrigir por uma única sequência.

## Escopo do protótipo e próximos passos

1. **Converter figura em grafo (implementado para o subconjunto acima).** Em [beamer.ts](../../src/lib/importacao/beamer.ts), criarBlocoTikz guarda o código da figura. Reconhecer primeiro nós nomeados com coordenadas explícitas, linhas simples, setas uniformes e pesos numéricos. Separar o rótulo de peso do nó real. Preservar IDs, orientação vertical, posições relativas, caixa do slide e fonte original para desfazer. Se houver macros não resolvidas, desenhos parciais ou direções mistas, manter a figura e explicar o motivo. Oferecer colagem da lista de arestas via [texto.ts](../../src/lib/grafos/texto.ts). PDF achatado fica fora da primeira entrega.
2. **Ações na figura reconhecida (implementadas com seletores de origem e destino).** Oferecer “Demonstrar BFS”, “Demonstrar Dijkstra” e “Perguntar caminho”. Com extremos já definidos, um clique cria o bloco no lugar e deixa o passo zero visível ou prepara a pergunta vinculada. Sem extremos, pedir dois toques no desenho. Não adivinhar destinos. Desativar Dijkstra com pesos negativos. Criar atividade e abrir votação em momentos separados para o professor controlar a turma.
3. **Pausas por evento.** Usar [quadros do algoritmo](../../src/lib/grafos/algoritmos.ts) para parar na primeira descoberta do destino e na melhora de custo. Ocultar a próxima linha da tabela até o professor revelar. Recalcular os eventos ao editar pesos.
4. **Corrigir pelo objetivo.** Estender [sequência no grafo](../../src/lib/blocos/atividade/sequenciaGrafo.ts) para conferir extremos, arestas, direção e custo ótimo de qualquer rota submetida. Manter correção por ordem exata apenas quando o enunciado fixa desempate. Depois, criar uma atividade de coloração que marque conflitos e aceite permutações de cores.

### Critérios para o primeiro protótipo

- Importar os dois desenhos do exemplo como candidatos independentes. Cada um tem cinco vértices e cinco arestas. O segundo tem pesos 1, 9, 2, 2, 2. O terceiro quadro continua textual.
- Cronometrar da seleção da figura à demonstração pronta. Meta proposta de até 15 segundos na primeira configuração e um clique ao reutilizar origem e destino. Comparar com o tempo de colagem manual no mesmo arquivo.
- Conferir que revelar pesos não move os vértices, que desfazer recupera o TikZ e que reabrir preserva A e T. Confirmar custos 10 e 6 e aceitar ambas as rotas quando B–T vale 5.
- Testar um TikZ com aresta gerada por macro. Uma conversão incompleta deve manter o desenho original intacto.
