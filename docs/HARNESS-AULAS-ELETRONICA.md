# Como avaliar uma aula de eletrônica gerada pelo harness

Referência inicial para aulas introdutórias com laboratório. A unidade de avaliação é uma atividade completa, que pode ocupar vários slides. O professor deve conseguir aplicar a atividade e conferir uma resposta usando o material entregue.

## O que os roteiros pedem

- [Bucknell, ELEC 101, Lab 3](https://www.eg.bucknell.edu/~kozick/elec10101/lab3/) trabalha montagem em protoboard e teste do divisor.
- [Colorado Boulder, PHYS 3330, Lab 2](https://physicslabs.colorado.edu/courses/phys-3330/lab-guides/lab2/) explora o efeito da carga e do próprio instrumento sobre o divisor. Use como extensão depois do caso ideal.
- [IFUSP, Laboratório de Eletromagnetismo, roteiro 3](https://fap.if.usp.br/~vannucci/2015_labEletromag_Roteiro3.pdf) pede determinar a constante de descarga e comparar teoria e medida com incertezas.

Esses exemplos documentam tarefas de laboratório. A prioridade de produto ainda precisa ser validada com professores.

## Rubrica proposta

Dê 0 se ausente, 1 se o professor precisar completar a atividade e 2 se estiver pronta para aplicar. Registre slide, bloco e evidência para cada nota. Marque como pendente o que exige inspeção visual ou execução.

| Critério | Evidência para 2 pontos |
| --- | --- |
| Objetivo | O aluno tem uma tarefa observável e sabe o que entregar. |
| Previsão | Há uma pergunta antes de revelar o resultado e dados suficientes para responder. |
| Representação | O aluno consegue localizar os mesmos componentes, nós e referências nas vistas relevantes. |
| Observação | A atividade identifica o instrumento, as pontas ou canais, a grandeza e a unidade. |
| Interpretação | Há um resultado de referência para o professor e uma explicação para um erro plausível. |
| Transferência | O aluno altera uma condição e justifica o novo resultado. |

Meta inicial de 10/12 por atividade, sem zeros ou pendências. Bloquear aprovação se o gabarito estiver errado, faltar um elemento citado ou houver divergência elétrica não explicada entre vistas do mesmo experimento. Não exigir 3D para ganhar pontos. Conferir legibilidade na projeção e se é possível pausar antes da resposta.

## Casos de referência em projetos/eletronica-deepseek/deck.ndjson

### Slides 14 a 16 e 19 a 20 · Identificar nós

O slide 19 repete a instrução de copiar e localizar números. O esquema b64 identifica R1 e D1, sem uma sequência de pontos numerados. Substituir a instrução por “Marque na placa os dois terminais que formam a junção entre R1 e D1. Se mover um deles para outro furo da mesma tira, o LED continua aceso?”

Mostrar a placa de cima e revelar as tiras condutoras após a resposta. Aceitar qualquer furo livre do mesmo nó. A conexão permanece. Mover para uma tira isolada abre o circuito. No slide 16, pedir que localizem os dois nós compartilhados por R2 e R3. Uma vista plana com realce por contorno e rótulo permite conferir isso sem girar a câmera.

### Slides 21 a 23 · Prever e medir tensão

O slide 23 tem esquema b76 e placa b77. A lista b75 só nomeia os temas. Usar esta sequência com fonte ideal de 5 V, R1 de 1 kΩ no lado positivo e R2 de 2 kΩ no retorno.

1. Antes da leitura, perguntar se a tensão na junção supera metade da tensão da fonte. Pedir uma previsão em volts.
2. Mostrar o voltímetro CC ideal com a ponta preta no negativo da fonte e a vermelha na junção. Registrar previsão, leitura e diferença. Deixar a leitura em branco até medir.
3. Revelar o cálculo de 5 × 2/3 ≈ 3,33 V. Se aparecer 1,67 V, conferir se foi medida a queda em R1 ou se os resistores foram trocados.
4. Acrescentar uma carga de 2 kΩ em paralelo com R2. Pedir nova previsão. A resistência inferior equivalente cai para 1 kΩ e a saída para 2,50 V. Destacar o ramo novo no esquema.

### Slides 28 a 31 · Ler a constante de tempo

O slide 29 usa 5 V, 1 kΩ e 100 µF em b97 e b98. Partindo de zero, a tensão atinge cerca de 3,16 V em 100 ms. A fonte CC permanente não inicia uma descarga por si só.

O slide 30 usa elx-cena-rc, definida em src/lib/cenas3d/catalog/eletronica/cenas.js. O gerador alterna entre 0 e 5 V a 100 Hz. A cena começa com τ de 1 ms e passa a 4,7 ms. Apresentar como segundo ensaio e explicitar a troca de fonte e capacitor. Cada semiciclo dura 5 ms.

- Mostrar entrada e tensão no capacitor no mesmo eixo temporal. Marcar o início do degrau e pedir que o aluno posicione o cursor em 63,2% da variação até o valor assintótico. Na descarga até zero, usar 36,8% da tensão inicial.
- Antes de trocar o resistor, perguntar se o capacitor chegará a 90% de 5 V no primeiro semiciclo partindo de zero. Com 1 ms chega a cerca de 99,3%. Com 4,7 ms chega a cerca de 65,5%. Distinguir a primeira subida do regime periódico.

## Como usar a primeira versão

Na pasta `harness`, execute `python3 -m harness.avaliar_eletronica ../projetos/eletronica-laboratorio/deck.ndjson --slides 3-6`. Acrescente `--modelo` para gerar a ficha JSON e use `--revisao ficha.json` depois de preenchê-la. Os alertas procuram padrões de texto e valores dos componentes. A conferência da topologia e da legibilidade fica com o professor.

Para gerar os dez slides em uma cópia de projeto, use `python3 -m harness.laboratorio_eletronica CAMINHO --base REVISAO`. A revisão vem de `python3 nuwell.py listar` na pasta do projeto. O comando substitui a aula da cópia com validação e backup.

No assistente, selecione o slide com um único esquema e peça “Converta o Circuitikz em 3D”. Para atualizar uma cena existente, use `cena3d_circuitikz(figura="b76", bloco="b77", slide="23")`. O conversor preserva o esquema e pede revisão se não puder interpretar uma ligação ou valor.

## Plano de evolução

1. Ampliar a avaliação dos três casos em harness/testes para outros circuitos. Separar verificações determinísticas de valores, unidades e conexões da revisão pedagógica. Inserir exemplos alterados com gabarito invertido, rótulo ausente e troca de escala sem aviso. O avaliador deve localizar cada falha e aceitar o segundo ensaio identificado.
2. Ampliar a cobertura da conversão na extensão harness/harness/extensoes/cena3d.mjs. Para figura existente, chamar lerCircuitikz de src/lib/cenas3d/circuits/tikz.js, apresentar componentes, valores, nós e avisos, adaptar para a montagem e comparar as conexões após posicionar. Preservar o original. Se houver ambiguidade, indicar o trecho para revisão. Para criação nova, reaproveitar a malha de harness/harness/pdfcircuito.py que alimenta as duas vistas em pdfrico.py.
3. Os sete esquemas circuitikz do deck foram convertidos em montagens pelo harness. Automatizar essa regressão com exemplos independentes do projeto local. Conferir polaridade, unidades e topologia contra as montagens existentes. Incluir o slide 9 como controle negativo, pois desenha resistores com retângulos TikZ. Não inferir conexões automaticamente nesse caso.
4. Vincular seleção de nó, tira da placa e ponto de medição. Começar pelo divisor. Depois acrescentar cursores no RC. Validar com professores medindo tempo de preparo, correções necessárias e se os alunos conseguem identificar o ponto de medida sem ajuda.

## Como projetar uma bancada com vários equipamentos

Uma vista deve responder a uma pergunta. Use a sequência abaixo como referência para o gerador e para a revisão do professor.

1. Peça a previsão antes da leitura. Coloque alternativas ou uma tabela de registro em outro slide.
2. Mostre a ligação ou o instrumento em detalhe. Em cada avanço, a câmera deve acompanhar a ação descrita no cartão. Se o aluno compara dois sinais, mantenha a mesma escala nas duas leituras.
3. Deixe a explicação do resultado e as contas longas para depois. Não repita a nota numa lista lateral ou no rodapé.

Nas ferramentas de cena, informe a pergunta em `nota`, uma expressão curta em `destaque` e os identificadores das peças em `foco`. As notas, os destaques e os rótulos aceitam LaTeX entre cifrões, como `$V_C(t)=V_0(1-e^{-t/\tau})$`. Uma cena sem esquema ocupa toda a área abaixo do título. Com esquema, recebe 70% da largura. A altura é fixa para evitar rolagem durante a projeção.

O harness completa as vistas ausentes em montagens com pelo menos dois elementos ativos, desconsiderando fios, suportes fixos e a própria placa. Comparações já ampliadas com foco simultâneo podem manter a câmera imóvel. Preserve o enquadramento quando só o valor de um componente muda. Para o circuito RC, a aula de referência separa a previsão no slide 9, a bancada no 10, o cálculo no 11 e a interpretação da carga residual no 12.
