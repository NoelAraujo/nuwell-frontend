# nuwell.studio

**Prepare aulas de exatas com menos trabalho e mostre o que a turma precisa ver na hora.**


Equações, gráficos, 3D, código e quizzes para a turma, tudo rodando no seu navegador.

**→ Experimente agora: [nuwell.studio](https://nuwell.studio)** (sem conta, sem instalar nada)

![Capa do Tour do Nuwell no editor](docs/guias/imagens/editor-capa.webp)

## Para que serve

**Conseguir mostrar o que a turma precisa ver para entender, no momento em que faz falta.**

**Antes da aula**, aproveite o material que você já tem. Cole LaTeX para criar equações editáveis, adapte calculadoras e simulações aos exemplos do seu livro e prepare atividades de código no próprio slide.

**Durante a aula**, aumente o conteúdo quando a projeção estiver difícil de ler, mostre uma dedução por etapas ou mude um parâmetro para demonstrar o efeito enquanto a turma ainda está com a dúvida.

**A confiança vem de ferramentas verificáveis.** A IA pode ajudar a elaborar a aula e configurar exemplos. Nas ferramentas validadas, os cálculos e as simulações usam regras implementadas e testadas. Assim, o professor pode conferir as hipóteses e os resultados do recurso que vai apresentar.

![Slide com equação, texto e citação no editor](docs/guias/imagens/editor-movimento.webp)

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

O Nuwell é um projeto jovem. O núcleo (blocos, grade, NDJSON, equações e atividades ao vivo) é o que mais testamos. Há muita coisa **experimental**: o indicador de carga visual (S-score), a extração de curvas de figuras, a fidelidade das importações de PowerPoint, Beamer e Jupyter, e as cenas dinâmicas de fundo. Elas funcionam em alguns casos e falham em outros, e conferir o resultado é sempre uma boa ideia. A lista completa está em [docs/guias/EXPERIMENTAL.md](docs/guias/EXPERIMENTAL.md).

## Quer ajudar?

- **Bugs:** achou um problema? Abra uma issue. Correções por pull request são muito bem-vindas.
- **Design feito por humanos:** o visual de hoje, em especial os fundos dinâmicos, é provisório e foi montado só para provar que a ideia funciona. **Procuramos designers, ilustradores e animadores** que queiram expressar sua arte aqui: estilos, temas, cenas e composição que sirvam à aula sem distrair. Mande uma proposta por issue ou pull request, e até um "isto distrai" ajuda.

Veja o [CONTRIBUTING.md](CONTRIBUTING.md) e a [visão do projeto](docs/guias/VISAO.md).

## Para desenvolvedores

Guia técnico, comandos, testes e arquitetura: [docs/guias/DESENVOLVIMENTO.md](docs/guias/DESENVOLVIMENTO.md). Backend das atividades ao vivo: repositório `nuwell-backend`.

Licença **AGPL-3.0-or-later**. 
