# Novidades de cada versão

O Nuwell lança uma versão nova a cada um ou dois meses, reunindo o que mudou nesse período. Correções urgentes saem antes, como `0.x.1`. Enquanto houver partes experimentais, os números ficam em `0.x`; o `1.0.0` vem quando o núcleo estiver estável.

## Não lançado

- **Texto sempre cabe no bloco:** ao aumentar o zoom, o texto cresce só até encher o bloco, sem cortar nem cobrir os vizinhos, em blocos livres, fundo dinâmico, relógio, vídeo, texto vazado, linha do tempo e cenas 3D. Para liberar o crescimento, use "Texto pode passar do tamanho do bloco" em Configurações globais → Projeção.
- **Fundo dinâmico atrás dos blocos:** agora também é fundo do slide (Configurações do slide → Fundo → Animado). Inserir um bloco num slide ocupado por ele o leva para trás sozinho.
- **Campo vetorial** do fundo dinâmico redesenhado, com duas variantes: fundo preto (padrão) e fundo branco em papel milimetrado.
- **Texto do fundo dinâmico:** no campo vetorial, só as setas em volta do texto se apagam; o título alinhado à base não encolhe mais.
- **Estúdio do bloco** reabre na última seção usada, mesmo depois de recarregar a página.
- **Desfazer** logo ao abrir um projeto não traz mais o conteúdo do deck anterior.
- **Formas em posição livre** voltam a ocupar o bloco inteiro.

## 0.1.0 — 30 de novembro de 2026

Primeira versão pública do Nuwell, em [nuwell.studio](https://nuwell.studio).

- **Editor de slides para aulas de exatas:** equações em LaTeX, gráficos e superfícies 3D, EDOs, tabelas, código que executa no navegador, figuras TikZ e Mermaid, tudo como blocos editáveis em uma grade.
- **100% local:** os projetos ficam no navegador ou numa pasta do computador, em formato aberto (`deck.ndjson`), sem conta e sem rastreamento.
- **Atividades ao vivo:** quiz, enquete, resposta aberta e código. O aluno entra por um código de sessão no formato `XXXX-XXXX`, marca a alternativa e confirma com "Enviar resposta" (a resposta só conta ao enviar e não pode ser trocada).
- **Controle da sessão ao vivo** em Configurações: gerar novo código (a atividade em andamento acompanha), pausar e retomar, e desconectar os alunos.
- **Importação** de PowerPoint, LibreOffice, Beamer, Markdown, Jupyter e Reveal.
- **Edição por IA:** cada projeto traz a CLI `nuwell.py` para agentes editarem o slide com validação; em Chrome e Edge o projeto pode ser espelhado numa pasta do disco.
- **Carregar arquivo de código** no bloco de código, por botão ou arrastando.
- **Proporção da apresentação** à escolha: preencher a tela ou manter a proporção do slide.
- **Iniciador automático** (`iniciar.sh` e `iniciar.bat`) para rodar o Nuwell no próprio computador.
- **Experimental:** o indicador de carga visual (S-score), a extração de curvas de figuras, a fidelidade das importações e as cenas dinâmicas de fundo. Veja [docs/EXPERIMENTAL.md](docs/EXPERIMENTAL.md).
