# nuwell.studio

**Resolva problemas da sua aula na hora, sem sair do slide.** 


Equações, gráficos, 3D, código e quizzes para a turma, tudo rodando no seu navegador.

**→ Experimente agora: [nuwell.studio](https://nuwell.studio)** (sem conta, sem instalar nada)

![Capa do Tour do Nuwell no editor](docs/imagens/editor-capa.webp)

## Para que serve

O Nuwell **não quer ser um PowerPoint nem um Beamer**. Ele existe para aquelas horas em que a aula precisa de um ajudinha (uma equação que precisa de um desenho frente da turma, um trecho de código que poderia ser executado, uma pergunta para a sala responder) e a solução existe em alguma outra ferramenta, mas exigiria tempo que você professor não tem. 

Aqui, a solução é instantânea e já está dentro do slide.

![Slide com equação, texto e citação no editor](docs/imagens/editor-movimento.webp)

- **Aula de exatas primeiro:** equações em LaTeX, gráficos e superfícies 3D, EDOs, tabelas, código que executa no navegador e figuras TikZ e Mermaid.
- **Atividades ao vivo:** quiz, enquete, resposta aberta e código, com os alunos entrando por um código de sessão, sem criar conta.
- **Comece pelo que você já tem:** importe PowerPoint, LibreOffice, Beamer, Markdown, Jupyter e Reveal.
- **Edição por IA:** o slide é um arquivo de texto aberto (`deck.ndjson`). Em Chrome e Edge, o Nuwell espelha o projeto numa pasta do seu computador, e cada projeto traz uma CLI (`nuwell.py`) com instruções para agentes de IA, que editam os slides com validação e sem quebrar o arquivo.
- **100% local, com propriedade total (ownership) dos seus dados:** seus projetos ficam no seu navegador ou no seu disco, em formato aberto, sem nuvem obrigatória, sem rastreamento e sem lock-in. Só as atividades ao vivo usam um servidor, e só durante a aula.

## Rodar no seu computador

Baixe o projeto (**Code → Download ZIP** aqui no GitHub, ou `git clone`) e execute o iniciador. Ele instala, compila e abre o editor sozinho.

| Sistema       | Como iniciar                       |
| ------------- | ---------------------------------- |
| Linux e macOS | `./iniciar.sh`                     |
| Windows       | clique duas vezes em `iniciar.bat` |

Precisa só do [Node.js 24 ou superior](https://nodejs.org). Na primeira vez leva alguns minutos; depois abre em segundos em `http://127.0.0.1:5190`, e seus projetos ficam na pasta `projetos/`. Depois de atualizar o código, use `./iniciar.sh --reconstruir`.

## Experimental: leia antes de confiar

O Nuwell é um projeto jovem. O núcleo (blocos, grade, NDJSON, equações e atividades ao vivo) é o que mais testamos. Há muita coisa **experimental**: o indicador de carga visual (S-score), a extração de curvas de figuras, a fidelidade das importações de PowerPoint, Beamer e Jupyter, e as cenas dinâmicas de fundo. Elas funcionam em alguns casos e falham em outros, e conferir o resultado é sempre uma boa ideia. A lista completa está em [docs/EXPERIMENTAL.md](docs/EXPERIMENTAL.md).

## Quer ajudar?

- **Bugs:** achou um problema? Abra uma issue. Correções por pull request são muito bem-vindas.
- **Design feito por humanos:** o visual de hoje, em especial os fundos dinâmicos, é provisório e foi montado só para provar que a ideia funciona. **Procuramos designers, ilustradores e animadores** que queiram expressar sua arte aqui: estilos, temas, cenas e composição que sirvam à aula sem distrair. Mande uma proposta por issue ou pull request, e até um "isto distrai" ajuda.

Veja o [CONTRIBUTING.md](CONTRIBUTING.md) e a [visão do projeto](docs/VISAO.md).

## Para desenvolvedores

Guia técnico, comandos, testes e arquitetura: [docs/DESENVOLVIMENTO.md](docs/DESENVOLVIMENTO.md). Backend das atividades ao vivo: repositório `nuwell-backend`.

Licença **AGPL-3.0-or-later**. 
