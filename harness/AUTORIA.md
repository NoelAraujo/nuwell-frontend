# Autoria de aulas com agentes

Os padrões em `harness/autoria.py` descrevem como escolher a visualização e distribuir previsão, observação e interpretação. O assistente do editor oferece `padroes_de_autoria`, `criar_experimento` e `revisar_aula`. O experimento usa uma cena do catálogo e recebe do agente as três instruções. A abertura da cena mostra a observação pedida, sem o selo e os rótulos do catálogo, que costumam antecipar a resposta. A revisão aponta situações para conferir e a correção científica exige avaliação humana.

## Etapas com foco, zoom e fórmulas

`criar_experimento` aceita `etapas`. Elas entram depois da visão geral, no lugar das etapas do catálogo. Consulte os ids das peças com `cena3d_catalogo`.

```json
{
  "titulo": "Reflexão em um espelho",
  "cena": "opt-cena-reflexao",
  "previsao": "O espelho vai girar 30°. Quanto o raio refletido vai girar?",
  "observacao": "Localize o laser, o espelho e os dois anteparos.",
  "interpretacao": "Compare o giro medido com a sua previsão.",
  "etapas": [
    {"nome": "Antes do giro", "foco": ["p4"], "vista": {"zoom": 240}, "nota": "Meça $\\theta_i$."},
    {"nome": "Depois do giro", "foco": ["p4"], "vista": {"zoom": 150}, "params": {"p4": {"giro": 50}}, "nota": "Meça $\\Delta\\theta_r$."}
  ]
}
```

Escreva uma tarefa curta por etapa. A revisão avisa sobre notas longas, `$` sem par, cliques que não percorrem as etapas, cartões ocultos e excesso de blocos ao lado da cena.

## Cliente MCP local

Na raiz do repositório, prepare o ambiente opcional.

```sh
uv venv --python 3.14 harness/.venv-mcp
uv pip install --python harness/.venv-mcp/bin/python -r harness/requirements-mcp.txt
```

Configure o cliente em transporte stdio. Use o caminho absoluto do repositório.

```json
{
  "mcpServers": {
    "nuwell": {
      "command": "/caminho/nuwell-frontend/harness/.venv-mcp/bin/python",
      "args": ["-m", "harness.mcp_local"],
      "cwd": "/caminho/nuwell-frontend/harness"
    }
  }
}
```

Cada processo começa com uma aula vazia e mantém as alterações na memória. Defina `NUWELL_AUTORIA_SAIDA` com um caminho absoluto para gravar o NDJSON a cada edição. Use `carregar` para enviar um deck autorizado à sessão. Use `consultar` para descobrir os comandos, `aplicar` para editar e `exportar` para receber o NDJSON. A captura recebe o número do slide e opcionalmente o avanço da apresentação, começando em zero. Ela devolve um PNG e informações sobre as cenas e os blocos visíveis. O navegador usa o renderizador do Nuwell, Chrome e o limitador systemd do projeto. Clientes que filtram o ambiente precisam repassar o PATH e o acesso ao systemd do usuário, via XDG_RUNTIME_DIR ou DBUS_SESSION_BUS_ADDRESS.

A revisão visual cabe ao agente que recebe a imagem. O diagnóstico traz `ultimoPasso`, a etapa de cada cena e se ela carregou (`pronta`), a rolagem de cada bloco, `formulasPendentes` (LaTeX que não foi convertido), `cartoesCortados` e `falhas` de carregamento. Um passo além do último devolve erro. O limitador atende uma verificação por vez; se estiver ocupado, a captura espera até 45 segundos pela vez e só então pede para tentar depois. `figuras` diz se cada TikZ ou Mermaid compilou e, se não, o erro. O servidor usa a aula da sessão e o catálogo de peças do produto. Os testes criam seus próprios exemplos, sem coletar decks de projetos. O conteúdo da sessão e as capturas retornam ao cliente MCP.

Para conferir a instalação, crie uma atividade sintética pelo MCP e capture cada etapa:

```sh
./scripts/teste-memoria-limitada.sh harness/.venv-mcp/bin/python -B harness/testes/fumaca_mcp.py /tmp/capturas
```

## Comparação de modelos

Use o avaliador existente do harness com as tarefas sintéticas `experimento` e `aula`. Compare a taxa de sucesso e revise as capturas separadamente. Execute cada avaliação sob o limitador compartilhado conforme as regras de memória do projeto.

`criar_deducao` monta um slide com a dedução inteira em um bloco alinhado, resultado em caixa, conferência e figura opcional. `criar_pergunta` monta um quiz cujo gabarito comentado aparece no clique seguinte. Prefira os dois a blocos avulsos: cada equação solta encolhe sozinha para caber na própria linha, e as letras ficam desiguais.

`aplicar` avisa quando um slide passa de duas equações soltas ou de cinco blocos. `capturar` devolve a menor letra de cada bloco, em px de um slide de 1200 px de largura, e lista em `letraPequena` os que ficaram abaixo de 18. Texto dentro de figuras e cenas não entra nessa medida.
