# Política de privacidade do Nuwell

Esta política explica quais dados o Nuwell trata, para que servem, por quanto tempo ficam guardados e como você pode exercer seus direitos, em conformidade com a Lei Geral de Proteção de Dados (Lei 13.709/2018). Ela complementa a visão do projeto, em `docs/VISAO.md`.

## Quem é o responsável

O Nuwell é mantido pela Equipe Nuwell, que é a responsável pelo tratamento dos dados. Para qualquer assunto de privacidade, abra uma issue no repositório público do projeto, ou, se o assunto for sensível, siga as instruções do `SECURITY.md`.

## O que fica só no seu dispositivo

Os projetos que você cria no editor, com seus slides, equações, imagens e configurações, ficam no navegador (IndexedDB e OPFS) ou, quando você usa a versão local, no seu computador. O Nuwell não envia esse conteúdo a nenhum servidor, e a importação de arquivos como PowerPoint, Beamer e Jupyter acontece inteiramente no seu navegador. Apagar os dados do site no navegador apaga esses projetos, por isso a forma de guardar uma cópia é exportar o projeto.

## O que passa por um servidor

Só as atividades ao vivo usam um servidor, e apenas durante a aula.

- Quando o professor abre uma sessão, o servidor guarda o código da sessão, o papel de cada participante, o nome que o professor informar e a configuração da atividade.
- Quando um aluno entra, ele informa apenas o código da sessão, e o servidor atribui a ele um nome de animal, como "Tritão", sem pedir nenhum dado pessoal. O servidor guarda esse nome, um identificador aleatório gerado no navegador, as respostas e o progresso na atividade e, em respostas abertas, o texto e a foto que o aluno enviar.
- Esses dados existem para que o professor veja a turma em tempo real e para que o aluno recupere sua resposta se recarregar a página.

O Nuwell não pede e-mail, telefone, documento, nome ou qualquer conta para participar de uma atividade. O aluno pode trocar o nome de animal a qualquer momento se quiser, por exemplo a pedido do professor, e nesse caso recomenda-se usar apenas o primeiro nome ou um apelido. A troca é sempre uma escolha do aluno.

## Por quanto tempo os dados ficam

Os dados de sessão e de atividade, incluindo nomes, respostas e fotos, expiram automaticamente em até quatro horas, sem que ninguém precise apagá-los. Quando o professor encerra a atividade, o acesso a ela é fechado, mas a expiração continua sendo a garantia final de que os dados somem. As salas de edição em grupo, com a apresentação compartilhada, os apelidos e as imagens enviadas, ficam no servidor por até 48 horas. Listas internas de abuso, usadas para conter uso malicioso, expiram em até doze horas.

## Métricas de uso

O Nuwell conta, de forma anônima e agregada, quantas aulas foram entregues, quantos alunos participaram, quantos arquivos foram importados e de qual formato, sem identificar ninguém. Essas métricas não usam cookies, não criam identificador de visitante no navegador e não registram nome, código de sessão, conteúdo de slide, texto digitado, endereço IP ou navegador em claro. Para evitar contar duas vezes a mesma entrada, o servidor guarda apenas um resumo irreversível, por até noventa dias, e os contadores agregados ficam por até quatrocentos dias. A coleta respeita o sinal Do Not Track do navegador. O detalhe técnico está em `docs/ESTATISTICAS.md`.

## Menores de idade

Alunos podem ser crianças ou adolescentes. Por isso quem entra numa atividade recebe um nome de animal e não informa nenhum dado pessoal. O Nuwell não exige conta, não usa os dados dos alunos para publicidade nem para perfil de comportamento e apaga tudo em poucas horas. Se um aluno trocar o nome ou enviar texto e foto numa resposta aberta, o conteúdo é de responsabilidade do professor que abriu a sessão, a quem cabe orientar a turma sobre o que enviar.

## Anúncios

O Nuwell pode vir a exibir anúncios para se manter. Se isso acontecer, os anúncios terão precedência inferior à das funcionalidades, respeitarão o equilíbrio visual da tela e não aparecerão de modo a distrair professor ou aluno durante a aula. Eles não usarão dados pessoais dos usuários, e esta política será atualizada, com aviso, antes de qualquer anúncio entrar no ar.

## Compartilhamento de dados

Os dados que o Nuwell coleta são as métricas anônimas e agregadas descritas acima, e todas elas já são públicas na página de estatísticas do site, de modo que não há dado coletado que fique escondido de você. O servidor é hospedado na Railway, que opera a infraestrutura onde as atividades ao vivo funcionam e coleta os dados de consumo de recursos, como uso de processamento, memória e banda. O Nuwell não envia a Railway o conteúdo das atividades, como nomes, respostas e fotos, nem o grava nos registros do servidor, e esses dados expiram em poucas horas. Nada disso é vendido nem acessado por terceiros. Se o monitoramento de erros estiver ativado, ele recebe apenas informações técnicas sobre falhas, sem o conteúdo das atividades.

## Seus direitos

Como os dados das atividades expiram em poucas horas e não são ligados a nenhuma conta, na maior parte dos casos não há nada a corrigir ou apagar depois desse prazo. Se você encontrar um problema de privacidade, abra uma issue no repositório público do projeto (ou siga o `SECURITY.md`, se o assunto for sensível). O código é aberto, e sugestões de melhoria na arquitetura para evitar vazamento de informações são bem-vindas por pull request.

## Segurança

Os dados trafegam por conexão criptografada, o acesso às rotas das atividades exige um token da sessão, o conteúdo importado é tratado como não confiável e o código do projeto é aberto (AGPL-3.0-or-later) para que qualquer pessoa possa auditá-lo. Vulnerabilidades podem ser relatadas conforme o `SECURITY.md`.

## Mudanças nesta política

Quando esta política mudar, a nova versão será publicada nesta página com a data da alteração, e mudanças que afetem o tratamento de dados de alunos serão avisadas com antecedência. Última atualização em 30 de novembro de 2026.
