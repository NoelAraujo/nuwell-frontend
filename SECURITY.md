# Política de segurança

## Como relatar uma vulnerabilidade

**Não abra uma issue pública.** Use o relato privado do GitHub: aba **Security → Report a vulnerability** deste repositório. Inclua passos para reproduzir, versão/commit afetado e o impacto que você enxerga.

Resposta inicial em até 7 dias. Corrigimos em ordem de gravidade e creditamos quem relatou, se desejar.

## Escopo

- O editor (este repositório) e o site estático publicado.
- Importação de arquivos (Beamer, ZIP, `deck.ndjson`): ZIP traversal, arquivos malformados, referências remotas, execução de conteúdo importado.
- Execução de código de alunos no navegador e carregamento de mídia/modelos 3D.

Fora do escopo: o modo local (`npm run serve:local` e o servidor de desenvolvimento) **não tem autenticação por desenho** e não deve ser exposto na internet; achados que dependam disso não são vulnerabilidades. Atividades ao vivo e autenticação do professor ficam no repositório `nuwell-backend`.

## Versões

Só a versão mais recente da branch principal recebe correções.
