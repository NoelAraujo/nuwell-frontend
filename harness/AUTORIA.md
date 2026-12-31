# Autoria de aulas com agentes

## Quebrar um slide existente

`dividir_slide` parte uma lista (por padrão, um item por slide) ou um texto (um parágrafo ou frase por slide) em slides novos, sem reescrever o conteúdo. Copia o título, as configurações e o layout do slide; `quantidade` agrupa as unidades em N slides. A divisão automática exige exatamente um bloco de lista ou texto e nenhum outro bloco além do título. Para outros casos, `duplicar_slide` copia o slide inteiro ao lado para a edição manual.

Para mudar uma propriedade de aparência em vários blocos (por exemplo, a cor do texto de todos os blocos `texto` dos slides 2 a 5), use `estilizar_blocos` com `tipo`, `aparencia` e `slides`. O valor `"destaque"` em `corTexto` vira `var(--harmonia-text-0)`, que acompanha a cor de destaque e a legibilidade do fundo.

## Trechos, LaTeX e gráficos

`formatar_trecho` colore ou realça apenas um trecho de texto em qualquer campo de texto, sem reescrever o resto. `formatar_trecho_em_slides` faz o mesmo em todas as ocorrências do termo nos slides escolhidos; pedidos objetivos como deixar "X" em destaque em cada slide são resolvidos por ele sem o modelo. Nos campos comuns grava a marcação `\textcolor{cor}{...}`/`\colorbox{cor}{...}`; em títulos (que usam texto rico) grava a cor nos runs, preservando a formatação. O trecho precisa ser único no campo; `campo` (ex.: `texto`, `titulo`, `itens.0`, `legenda`) resolve casos ambíguos. Blocos `codigo`, `artigo` e campos técnicos não aceitam essa marcação; títulos com LaTeX pedem cor pela aparência, para a fórmula não ser perdida.

`anotar_equacao` adiciona anotações estruturadas (alvo no LaTeX + comentário) e preenche alvos, posições e ids. `criar_deducao` continua sendo o caminho para slides de dedução. `grafico_da_equacao` liga/desliga o gráfico de uma equação; `procurar_opcoes` consulta o catálogo do editor e devolve rótulos, caminhos e valores editáveis de qualquer bloco (inclusive os caminhos do gráfico da equação); `definir_campo` grava o caminho escolhido. Para descobrir todos os campos de um bloco, inclusive os não estruturados, `ver_campos` e `definir_campo` continuam valendo para todos os tipos.

## Termômetro, carga e provedores

Pedidos sobre layout, colunas, carga visual ou termômetro recebem, no contexto de edição, as notas por slide do termômetro (nível, carga e sugestão do editor) para escolher entre colunas, grade, densidade ou divisão. O termômetro continua sendo uma medida de carga, não uma correção de conteúdo.

Ao trocar de provedor no editor, o harness descarrega o modelo que ocupava a GPU no provedor anterior: pede `/unload` ao Strata e descarrega os modelos carregados do Ollama. Assim, alternar entre o Qwen4 no Strata e um modelo local do Ollama libera a VRAM. Trocar só o modelo dentro do Ollama ainda depende do `keep_alive` do próprio Ollama.

O padrão de execução é de 60 voltas e 600 mil tokens; o servidor aceita `max_voltas` de 1 a 100.

## Modelos pequenos

O prompt de edição leva as duas últimas trocas da conversa, para que um pedido curto como "esta em branco" não chegue sem o pedido anterior. `adicionar_bloco` tem os tipos como enum no esquema, move um `slide` que o modelo tenha colocado dentro de `dados` para o argumento `slide` e `novo_slide` recusa ids de slide/bloco no campo `categoria`; um slide atual vazio também libera ferramentas de adição mesmo quando o pedido não fala em criar. Isso reduz os erros de esquema do granite 3B, mas não o transforma num modelo confiável para tarefas longas; para montar ou continuar uma aula, use o Qwen4 no Strata.

## Sugestões no terminal

Na pasta `harness/`, execute `python3 -m pip install -r requirements-cli.txt` e abra
`python3 -m harness` sem passar um pedido. Digite `Crie uma a` para ver a continuação
em cinza. **Tab** aceita a sugestão, **Enter** envia e **↑/↓** percorrem o histórico.
Continue digitando para substituir a sugestão. Com `/anexar`, `/pdf` ou `/salvar`,
use Tab para completar caminhos.

As sugestões usam o histórico local, o título da apresentação e frases comuns.
O CLI só envia o pedido ao provedor quando você confirma. Sem `prompt-toolkit`,
a entrada simples continua disponível com o suporte do readline.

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

## Aula guiada a partir de um PDF

O modo `guiada` reescreve um PDF como aula para projetar: uma ideia por slide, dedução com conta à parte, um só destaque de cor. Fica em `harness/aulaguiada.py`.

```sh
cd harness
python3 -m harness --pdf aula.pdf --modo-pdf guiada --provedor claude --modelo haiku -o aula.ndjson
python3 -m harness --pdf aula.pdf --modo-pdf guiada --provedor openrouter --modelo qwen/qwen3.6-35b-a3b -o aula.ndjson
```

`--provedor claude` usa o Claude Code instalado e o login da pessoa, sem ferramentas e sem acesso ao projeto. No editor, a opção é "Aula guiada", com o provedor escolhido nas opções.

O modelo escreve só conteúdo, em JSON. As etapas:

1. Roteiro por trecho de páginas e errata, uma página por pedido, em paralelo. Com duas páginas no mesmo pedido, o modelo conserta o erro de cabeça e não avisa.
2. Costura (ordem, títulos, repetições) e cobertura (inventário contra roteiro, figuras que faltam), ao mesmo tempo, sobre a mesma lista numerada.
3. Escrita e revisão de cada trecho, em paralelo. Um pedido que demora mais de 60 s ganha uma cópia, e vale a que chegar primeiro.
4. Captura das figuras, para o modelo olhar e corrigir, em até duas rodadas. Usa o navegador e o limitador de memória.

O que dá para conferir sem modelo é script, não regra no prompt: `defeitos()` compila o LaTeX no KaTeX, mede linhas e notas, exige o alvo de cada conta e, em `sobreposicoes()`, acha rótulos do TikZ uns sobre os outros ou sobre retas. Cada defeito volta ao modelo na revisão. `_uniforme()` unifica seno e diferencial. Grade, cores, animação e câmera saem de `gravar()`.

Exemplos nos prompts são de outros assuntos, para a aula não sair copiada deles. A referência de estilo é `projetos/cinematica-nova-opus`; não copie conteúdo dela para os prompts.

## Material do aluno (só quando pedido)

O deck tem `d.material` por slide (texto de estudo, exercícios resolvidos e propostos). O harness **só o escreve** com a opção *Material do aluno* ligada (`material_aluno` no pedido, `--material` no terminal) ou se o professor pedir isso explicitamente; do contrário entrega só slides. Regras e categorias em [MATERIAL.md](MATERIAL.md).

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

## Slides explicativos com Granite no Ollama

Na pasta `harness/`, execute `python3 -m harness --modelo granite4.1:3b --abrir "Crie 3 slides sobre fotossíntese"`.

Para pedidos diretos de 1 a 12 slides sobre um assunto, `granite.py` pede um slide por vez em JSON.
O harness monta os blocos e tenta novamente uma vez se faltar conteúdo ou o título se repetir.
A sequência só entra na apresentação ao final. Revise os fatos e a disposição dos blocos.
Pedidos com recursos específicos, como figuras e quizzes, seguem o fluxo geral e podem exigir suporte a ferramentas.

## Séries factuais no Granite

Exemplo de pedido único para substituir a apresentação aberta

> Substitua os slides atuais e crie 12 slides, um por constelação do Zodíaco. Mostre apenas o período de nascimento e o Cavaleiro de Ouro associado, sem quiz.

Sem a instrução inicial de substituição, o harness acrescenta a série. O harness consulta as páginas públicas de signos da Wikipédia e de personagens do CavZodiaco.
Só os endereços fixos são consultados. O texto da apresentação fica local.
O Granite planeja a sequência e extrai os dados de cada slide das fontes.
Em caso de divergência, o harness reduz o contexto e repete a ficha até duas vezes.
A série só é gravada quando as doze fichas passam pela validação. Esse fluxo exige internet.

## Edição no assistente

O número do bloco segue a ordem no slide, começando em 1. Números dentro de aspas fazem parte do texto.
Pedidos curtos com uma operação explícita são resolvidos pelo harness sem depender de uma chamada ao modelo.

- Adicione uma caixa no slide 1 com o texto “A luz se propaga no vácuo”.
- Mova o bloco 3 do slide 1 para a posição 2.
- Mude o texto do bloco 2 do slide 1 para “A luz é uma onda eletromagnética”.
- Aplique a transição fade no slide 1.
- Aplique a animação de zoom no slide 2.
- Duplique o slide 2.

No assistente do editor, “Exporte a apresentação em PDF” e “Exporte a apresentação em HTML”
usam os exportadores do navegador. O HTML gerado pelo assistente omite notas do apresentador.
Use o menu Arquivo para personalizar a exportação. O terminal orienta a abrir o editor.
