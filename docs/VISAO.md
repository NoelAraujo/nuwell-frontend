# Visão do Nuwell

Este documento explica por que o Nuwell existe, para quem ele é feito e o que ele não pretende ser. Serve de critério para decidir o que entra no projeto e o que fica de fora, e uma proposta que não atende a nenhum dos princípios abaixo provavelmente não pertence aqui.

## Por que existe

Professores de ciências exatas gastam mais tempo lutando contra a ferramenta do que explicando. Ajustam caixas e margens, colam equações como imagem, refazem um gráfico porque o slide mudou de tamanho e convertem material entre PowerPoint, Beamer e Jupyter.

O Nuwell quer devolver esse tempo ao professor, de modo que você descreve o conteúdo e a ferramenta cuida da composição. Equações, gráficos, superfícies 3D, código e dinâmicas de sala fazem parte do slide, não são anexos.

## Para quem é

O Nuwell é feito primeiro para professores de exatas, como matemática, física, química, engenharia e computação, que dão aula ao vivo ou preparam material. É essa pessoa quem define as prioridades do projeto. Os alunos usam as atividades ao vivo, mas o editor é pensado para quem ensina.

## Princípios

- Ensinar vem primeiro, então cada recurso deve encurtar o caminho entre a ideia e o slide pronto, e um recurso que exige mais configuração do que economiza não entra.
- O trabalho é seu, e por isso os projetos ficam no seu navegador ou no seu computador, em formato aberto (texto NDJSON, exportável para Markdown), de modo que sair do Nuwell seja fácil e nada prenda você a um formato.
- Não há conta obrigatória nem rastreamento, ou seja, o editor funciona sem login e sem coleta de dados pessoais, e a única telemetria é anônima e agregada, sem identificadores, e está descrita em `docs/ESTATISTICAS.md`.
- Ciência é conteúdo de primeira classe, e por isso equações, gráficos, superfícies 3D, EDOs, tabelas e código são blocos nativos, editáveis e reproduzíveis, nunca imagens coladas.
- Você começa pelo que já tem, porque importar PowerPoint, LibreOffice, Beamer, Markdown, Jupyter e Reveal faz parte do produto e ninguém deveria refazer uma disciplina inteira só para experimentar.
- O Nuwell é seguro por padrão, e todo conteúdo importado ou compartilhado é tratado como não confiável, sendo sanitizado, limitado em tamanho e nunca executado como código vindo do arquivo.
- O projeto é honesto sobre o que é local e o que não é, e por isso precisa estar escrito, e ser verdade, o que fica no navegador, o que passa por um servidor e por quanto tempo.

## Privacidade, dita com precisão

- Os projetos do site oficial ficam no navegador (IndexedDB e OPFS), e nada é enviado a um servidor sem que você peça, de modo que exportar o projeto é a forma de fazer backup.
- As atividades ao vivo (quiz, enquete, resposta aberta e código) precisam de um servidor, mas só durante a aula, e seus dados são temporários e têm retenção curta.
- O código é aberto (AGPL-3.0-or-later), então quem quiser pode rodar tudo na própria máquina.

## O que o Nuwell não quer ser

- O Nuwell não é um clone do PowerPoint, já que seu foco é a composição por blocos e o conteúdo técnico, e não a edição livre pixel a pixel.
- O Nuwell não é um serviço que exige conta ou nuvem, já que o editor funciona sem login e sem rede.
- O Nuwell não é uma fonte de dados para vender, porque nada do que você faz nele é coletado com esse fim.
- O Nuwell não é uma vitrine de anúncios, e quando houver espaço publicitário para sustentar o projeto ele terá sempre precedência inferior à das funcionalidades, respeitará o equilíbrio visual da tela e não poderá tirar a atenção do professor ou do aluno durante a aula.

## Como as decisões são tomadas

O mantenedor decide com base em princípios públicos, e esta página é o critério dessas decisões.

- Uma proposta é aceita quando atende a um princípio e cabe na complexidade do projeto.
- Uma proposta é recusada citando o princípio que ela contraria, para que a decisão possa ser explicada e não pareça arbitrária.
- Mudanças grandes, como um novo tipo de bloco, uma mudança de formato ou uma nova dependência pesada, são discutidas por escrito em uma issue antes de virarem código.

## Onde ajudar

- Você pode criar novos blocos e famílias de figura, como equações, gráficos e cenas 3D, sempre acompanhados de teste.
- Você pode melhorar os importadores, dando mais fidelidade à leitura de PowerPoint, ODP, Beamer, Jupyter e Reveal.
- Você pode trabalhar em acessibilidade e idiomas, o que inclui a navegação por teclado, os leitores de tela e as traduções.
- Você pode escrever documentação e exemplos com aulas reais, de qualquer disciplina, desde que o material seja livre.
- Você pode relatar problemas de segurança de forma responsável, conforme o `SECURITY.md`.

Para contribuir, veja o `CONTRIBUTING.md`.
