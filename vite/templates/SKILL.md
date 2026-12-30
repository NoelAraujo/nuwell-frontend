---
name: editar-apresentacao-nuwell
description: Editar o deck.ndjson desta apresentação Nuwell com a CLI Python local, preservando IDs, composição e revisões do editor.
---

Use [nuwell.py](nuwell.py) para gerar e editar esta apresentação — **nunca escreva `deck.ndjson` diretamente à mão sem passar pelo `nuwell.py`**. O script usa Python 3.9+ sem pacotes externos. Tudo funciona **offline por padrão**, direto no disco: ler, conferir, simular e gravar. O editor não precisa estar aberto. A validação offline usa o `deck.schema.json` desta pasta. Com `--servidor URL` (ou `NUWELL_URL`) a validação e a gravação passam pelo editor.

**Padrão de resolução e layout:** antes de montar ou redimensionar slides, descubra a resolução do monitor atual com `python3 nuwell.py monitor` ou aplique direto com `python3 nuwell.py deck --monitor --base REVISAO`. Para slides em coluna única, prefira `"base": "coluna"` com `"rolagem": true` (em vez de `"stack"`).

Leia [AGENTS.md](AGENTS.md) para o contrato do arquivo e
[deck.schema.json](deck.schema.json) para os campos do cabeçalho, do slide e de cada tipo de bloco.

## Localizar conteúdo e revisão

Execute na pasta da apresentação; o script localiza o deck pela própria pasta:

```bash
python3 nuwell.py listar
python3 nuwell.py ler --slide s0000001
python3 nuwell.py ler --slide s0000001 --bloco intro
```

Guarde a `revisao` retornada. IDs de blocos são locais ao slide; sempre enderece
slide e bloco juntos. Nunca deduza o ID pelo número visual do slide.

## Alterar dados (`alterar` e `aplicar`)

Grave os campos desejados em um arquivo JSON UTF-8, por exemplo
`{"texto":"Novo parágrafo"}` em `dados.json`. `alterar` faz **merge recursivo** em
`d` (e em `aparencia` / `g`), preservando campos irmãos de subobjetos; um valor
`null` apaga a chave (e `--remover CAMPO ...` apaga chaves de primeiro nível de `d`):

```bash
python3 nuwell.py alterar --slide s0000001 --bloco intro --dados-arquivo dados.json --base REVISAO --simular
python3 nuwell.py alterar --slide s0000001 --bloco intro --dados-arquivo dados.json --base REVISAO
```

Para criar blocos/slides ou mudar a composição, prepare um NDJSON completo a
partir da revisão lida, incluindo bloco e grade na mesma alteração:

```bash
python3 nuwell.py conferir --arquivo proposta.ndjson
python3 nuwell.py aplicar --arquivo proposta.ndjson --base REVISAO --simular
python3 nuwell.py aplicar --arquivo proposta.ndjson --base REVISAO
```

Substitua `REVISAO` pelo SHA-256 recebido na leitura. Simular valida sem gravar.

Valores padrão não são gravados: não escreva `"rodape":""`, `"cantosRetos":false`,
`"legenda":""` e afins — campo ausente já vale o padrão (exceção: `latex` da
equação). Um slide mínimo é `{"i":"s0000002","T":"slide","d":{"categoria":"Aula"},"g":{...}}`.

## Tudo do slide e do deck é metadado

O que se muda no editor, no slide ou no deck, também se muda no `deck.ndjson`. Ficam
de fora apenas as janelas de apoio (calculadoras, resolução passo a passo, gráficos em
janela auxiliar) e as preferências globais de quem usa o editor (configuração global de
transição/animação, cronômetro global da apresentação, zoom, cor de destaque, unidade
das dimensões). **Sobrescritas individuais de transição e animação por slide** pertencem
ao deck (`d.transicao` e `d.animacao`), e o bloco persistente **`relogio`** (relógio ou
cronômetro no slide) também pertence ao deck.

### Cabeçalho do deck (`nuwell.py deck`)

```bash
python3 nuwell.py ler                      # o cabeçalho atual
python3 nuwell.py deck --monitor --base REVISAO
python3 nuwell.py deck --titulo 'Aula 3' --largura 1440 --altura 900 \
  --raio 1.5 --espaco 0 --margem 1 --base REVISAO --simular
python3 nuwell.py deck --metadados-arquivo meta.json --base REVISAO   # {"autor":"Ana","data":null}
python3 nuwell.py deck --restaurar-aparencia --base REVISAO
```

| Opção | Campo | Valores (padrão em negrito) |
| --- | --- | --- |
| `--titulo` | `t` | texto |
| `--monitor` | `sw` / `sh` | detecta automaticamente a resolução do monitor atual |
| `--largura` / `--altura` | `sw` / `sh` | px, 1 a 100000; **1920×1080** |
| `--raio` | `ap.raio` | curvatura dos cantos dos blocos, 0–3 (% da largura); **0** = retos |
| `--espaco` | `ap.espaco` | espaço entre blocos, 0–4; **0.7** |
| `--margem` | `ap.margem` | margem até a borda do slide, 0–6; **3** |
| `--restaurar-aparencia` | `ap` | apaga `ap` (volta raio, espaço e margem ao padrão) |
| `--metadados-arquivo` | `m` | `autor`, `instituicao`, `data`, `assunto`, `idioma`, `referencias` (objeto chave→texto); `null` apaga |

Escolher o padrão apaga a chave (`ap` some quando tudo é padrão).

### Slide (`nuwell.py slide` ou `alterar` sem `--bloco`)

Use `nuwell.py slide` para editar opções com flags tipadas (ou `alterar --slide S --dados-arquivo slide.json`):

```bash
python3 nuwell.py slide --slide s0000002 --categoria 'Limites' --cantos-retos --escala-texto 1.2 \
  --transicao morph --velocidade-transicao 1.25 --animacao-modo reveal --animacao-aparicao slide-up \
  --base REVISAO --simular
python3 nuwell.py slide --slide s0000002 --transicao global --animacao-modo global --base REVISAO
```

| Campo de `d` | Flag em `slide` | Valores |
| --- | --- | --- |
| `categoria` | `--categoria` | texto (`""` remove) |
| `rodape` | `--rodape` | texto (`""` remove) |
| `credito` | `--credito` | texto; ausente = marca padrão |
| `espacamento` | `--espacamento` | `normal`, `compact` (0.6), `airy` (1.6); `padrao` volta ao `ap.espaco` |
| `escalaTexto` | `--escala-texto` | 0.5–5 (`0` remove) |
| `cantosRetos` | `--cantos-retos` / `--sem-cantos-retos` | `true` (zera curvatura dos blocos neste slide) |
| `semRotulos` | `--sem-rotulos` / `--com-rotulos` | `true` (esconde categoria, número, rodapé e crédito) |
| `fragmentacaoAutomatica` | `--fragmentacao-automatica` / `--sem-fragmentacao-automatica` | `false` desliga revelação automática |
| `notes` | `--notes` | anotações do apresentador |
| `hidden` | `--oculto` / `--visivel` | `true` oculta na apresentação |
| `marked` | `--marcado` / `--desmarcado` | `true` marca na mesa de slides |
| `subslide` | `--subslide` / `--sem-subslide` | `true` marca como subslide |
| `secao` / `subsecao` | `--secao` / `--subsecao` | agrupamento na mesa |
| `transicao` | `--transicao`, `--velocidade-transicao` | `{transition: none\|fade\|editorial\|morph\|proof-scroll\|parallax\|burn\|cube\|flip, speed: 0.5..2}`; `--transicao global` remove |
| `animacao` | `--animacao-modo`, `--animacao-aparicao`, `--animacao-destaque`, `--animacao-velocidade`, `--animacao-morph`, `--animacao-morph-estilo`, `--animacao-morph-fim`, `--animacao-arquivo` | `{mode: static\|reveal\|spotlight\|grow, appearStyle, spotlightStyle, speed: 0.5..2, equationMorph, equationMorphStyle, equationMorphCompletionView: all\|last, granularity: {block, table, code, text, list}}`; `--animacao-modo global` remove |
| `fundo` | via `alterar` | `{"tipo":"cor","cor"}`, `{"tipo":"imagem","imagem"}` ou `{"tipo":"dinamico","dinamico":{"estilo":"vetores","paleta":"grafite"}}`: o fundo animado fica atrás de **todos** os blocos (prefira ao bloco `dinamico` quando houver outros blocos). `dinamico` aceita só `estilo`, `paleta`, `cores` (com `custom`), `velocidade`, `animacao`, `suavidade`, `grao`, `voo`, `constelacoes` e `fotoCeleste`. No estilo `vetores`, `paleta: "papel"` é o fundo branco e `areaTexto` (`esquerda`\|`centro`\|`direita`) deixa um lado livre para o texto. `veu` (`{cor, intensidade}`) suaviza imagem e fundo animado |
| `origem` | via `alterar` | `{"arquivo":"...","linha":12}` |
| `referencias` | via `alterar` | `[{"chave","rotulo","texto","ausente"?}]` |

### Grade (`g` do slide)

Use `alterar --slide S --grade-arquivo grade.json` para mesclar `colunas`, `linhas`
(pesos positivos), `areas` (matriz de IDs de bloco, `"."` = vazio), `base` (preset de
layout), `rolagem` (`true`/`false`) e `vagas` (`[{"c0":1,"c1":2,"l0":0,"l1":1}]`, fim
exclusivo sobre células `"."`); `null` apaga a chave. Cada ID em `areas` precisa existir
no slide e formar um retângulo. `unificacoes` lista grupos de IDs cujas áreas
juntas formam um retângulo. Cada membro conserva sua área em `areas` para poder
ser separado. Para criar blocos e grade juntos use `aplicar`.

**26 presets de `g.base`:**
- **Simples:** `coluna`, `stack`, `center`, `columns`, `three-columns`, `four-columns`, `two-bands`, `three-bands`, `four-bands`
- **Grades equilibradas:** `grid-four`, `grid-six`, `three-steps`, `comparison-summary`
- **Proporções e destaque:** `split`, `photo`, `focus-left`, `focus-right`, `editorial`, `editorial-margin`, `demonstration`, `panorama`
- **Mosaicos:** `bento`, `bento-main`, `bento-center`, `bento-tower`, `bento-rhythm`

### Aparência do bloco (`aparencia`)

Use `alterar --slide S --bloco B --aparencia-arquivo visual.json` (`null` apaga a chave):

| Campo de `aparencia` | Valores |
| --- | --- |
| `corTexto`, `corSecundaria`, `corFundo`, `borda` | cor CSS (`#rgb`, `#rrggbb`, `rgb()`, `hsl()`) ou token harmônico `var(--harmonia-{text,background,annotation}-{0..3})` |
| `alinhamento` | `left`, `center`, `right`, `justify` |
| `alinhamentoVertical` | `top`, `center`, `bottom` (blocos textuais: `texto`, `lista`, `caixa`, `citacao`, `indicador`) |
| `espaco` | 0–2 (em): espaço interno entre as partes do bloco |
| `titulo` | só no bloco `titulo`: `titleColor`, `subtitleColor`, `background`, `bgAlpha` (0–100), `align`, `vertical` (`start`\|`center`\|`end`), `gap` (0–2), `padding` (0–80), `lineHeight` (1–1.6), `subtitleLineHeight` (1.1–2), `balanced` (bool), `opacity` (30–100), `radius` (0–32), `border`, `accentColor`, `highlightColor` |

---

## Blocos com subcomando dedicado

### Bloco de grafos (`nuwell.py grafo`)

Cria, inspeciona, gera, edita e exporta blocos `grafos` completamente offline (ou via `--servidor`).

#### 1. Montar uma aula com algoritmo passo a passo (ex.: Dijkstra avançando a cada `→` / clique)

Use `--por-etapas true --passo 0` para que cada aperto de `→` (ou clique no passador) durante a apresentação avance **1 iteração do algoritmo** dentro do mesmo slide (visita de vértices, relaxamento de arestas, rota ótima) e só passe para o slide seguinte após o último passo:

```bash
# Criar registro completo de grafo 3D dirigido com Dijkstra por etapas
python3 nuwell.py grafo --bloco rede \
  --titulo "Caminho Mínimo · Dijkstra (A → F)" \
  --dirigido true --pesos true --plano 3d \
  --add-vertice A:-7,0,0 --add-vertice B:-3,4,1.2 --add-vertice C:-2,-3.5,-1 \
  --add-vertice D:2.5,3.8,-0.8 --add-vertice E:3,-3.2,1.2 --add-vertice F:7,0,0 \
  --add-aresta A:B:2 --add-aresta A:C:5 --add-aresta B:C:1 --add-aresta B:D:6 \
  --add-aresta C:E:2 --add-aresta D:F:2 --add-aresta E:D:1 --add-aresta E:F:6 \
  --algoritmo Dijkstra --origem A --destino F --passo 0 --por-etapas true \
  --velocidade 700 --zoom 1.1 --giro 18 --inclinacao 14
```

Para mostrar **um passo por slide separado** (caso queira textos/anotações diferentes em cada iteração), mantenha `--por-etapas false` e varie `--passo 0`, `--passo 1`, `--passo 2`, etc. em slides consecutivos.

#### 2. Personalizar vértices com ícones limpos ou modelos 3D (`.glb`)

Vértices aceitam `--icone` (emoji ou símbolo curto, exibido limpo sem bolinha de fundo) ou `--modelo` (arquivo `.glb` salvo em `modelos/` do projeto, normalizado automaticamente para o tamanho do vértice):

```bash
# Aplicar ícones e rótulos de cidades/locais nos vértices
python3 nuwell.py grafo --slide s0000001 --bloco rede --edit-vertice A --icone '🏛️' --rotulo 'Centro' --base REVISAO
python3 nuwell.py grafo --slide s0000001 --bloco rede --edit-vertice D --icone '🗼' --rotulo 'Torre' --base REVISAO
python3 nuwell.py grafo --slide s0000001 --bloco rede --edit-vertice F --icone '✈️' --rotulo 'Aeroporto' --base REVISAO

# Usar um modelo 3D (.glb) salvo em modelos/ do projeto como vértice
python3 nuwell.py grafo --slide s0000001 --bloco rede --edit-vertice D --modelo modelos/torre.glb --tamanho 1.3 --base REVISAO

# Remover ícone/modelo para voltar à forma geométrica (sphere, cube, cylinder, disc)
python3 nuwell.py grafo --slide s0000001 --bloco rede --edit-vertice D --icone '' --modelo '' --forma cube --cor '#16a99b' --base REVISAO
```

#### 3. Geradores, layouts, edição incremental, inspeção e intercâmbio v1

```bash
# Importar JSON do bloco ou NDJSON avulso grafo v1
python3 nuwell.py grafo --bloco rede --arquivo rede.json
python3 nuwell.py grafo --slide s0000001 --bloco rede --arquivo rede.json --base REVISAO --simular
python3 nuwell.py grafo --slide s0000001 --bloco rede --arquivo rede.json --base REVISAO

# Gerar um dos 11 modelos parametrizados offline (tree, bipartite, neural, smallworld, random, hypercube, grid, communities, complete, ring, star)
python3 nuwell.py grafo --slide s0000001 --bloco rede --gerar communities --param groups=3 --param each=5 --semente 42 --plano 3d --base REVISAO

# Editar vértices, arestas, renomear preservando referências e reorganizar layout (force, circle, sphere, spiral, groups, layers, levels)
python3 nuwell.py grafo --slide s0000001 --bloco rede --edit-aresta A:D --peso 1 --base REVISAO
python3 nuwell.py grafo --slide s0000001 --bloco rede --renomear-vertice A=Origem --base REVISAO
python3 nuwell.py grafo --slide s0000001 --bloco rede --layout sphere --plano 3d --zoom 1.2 --giro 30 --inclinacao 15 --base REVISAO

# Inspecionar e exportar para o formato avulso v1 do protótipo
python3 nuwell.py grafo --slide s0000001 --bloco rede --inspecionar
python3 nuwell.py grafo --slide s0000001 --bloco rede --exportar-v1 saida.ndjson
```

Sem `--slide`, o comando devolve um registro para incluir na proposta de `aplicar`, com o ID também na grade. Com `--slide`, modifica ou substitui um bloco existente preservando os demais blocos do slide. Para múltiplos grafos no mesmo slide, informe o `--bloco` correspondente e leia a revisão atualizada entre gravações. Vértices usam IDs locais únicos (limite 64). A projeção `2d` preserva a coordenada Z. No formato avulso v1, `modo` é convertido para `modoInicial`, campos transitórios (`painel`, `apresentar`, `selecao`, `reproduzir`) geram avisos e `passo: "fim"` seleciona o resultado.

### Cena 3D (`nuwell.py cena3d`)

Bloco `cena3d`: cena 3D didática (física, química, óptica, processos, mecânica, elétrica, matemática, mapas e formas) com etapas. Os modelos só são baixados quando o slide aparece. O catálogo vem do `deck.schema.json`, então os IDs abaixo são sempre os do seu pacote.

```bash
# Descobrir cenas, dicas e etapas (opcionalmente de uma disciplina: fisica, optica, quimica...)
python3 nuwell.py cena3d --listar optica

# Registro novo para incluir em `aplicar` (lembre de pôr o ID na grade do slide)
python3 nuwell.py cena3d --cena opt-cena-mach-zehnder --bloco cena

# Atualizar um bloco existente: começa na etapa 1, sem cartão de notas, sem avançar por clique
python3 nuwell.py cena3d --slide s0000001 --bloco cena --etapa 1 --sem-notas --sem-etapas --base REVISAO

# Montagem própria (JSON {"pecas":[],"marcas":[],"etapas":[]}); vale no lugar da cena
python3 nuwell.py cena3d --slide s0000001 --bloco cena --arquivo montagem.json --base REVISAO --simular
```

**Do zero, com as peças de `formas`** (prefixo `for-`: `for-cubo`, `for-esfera`, `for-cilindro`, `for-cone`, `for-piramide`, `for-cristal`, `for-toro`, `for-seta`, `for-texto` e `for-camada`; os parâmetros de cada uma estão em `deck.schema.json`/`--listar` e no editor). A montagem usa x para a direita, y para o fundo e `altura` para cima; `params` leva só o que foge do padrão; cada etapa guarda só as mudanças (`params` por id da peça, `foco` com os ids em destaque). `for-camada` é uma folha (`largura`/`comprimento` 40 a 600, `fundo`: `transparente`, `cor`, `imagem`, `relevo`, `agua`, `rocha`) que aceita `desenho` e `elevacao` (0 a 400), que as etapas interpolam para a vista explodida. As marcas (`pin`, `feixe`, `fluxo`) ficam presas à peça e não acompanham a `elevacao`: escreva o nome de cada camada no `desenho`.

```json
{
  "pecas": [
    {"id": "fundo", "peca": "for-camada", "nome": "Fundo", "cor": "#dfe8f7", "x": 0, "y": 0, "params": {"largura": 300, "comprimento": 240, "espessura": 3}},
    {"id": "bola", "peca": "for-esfera", "nome": "Bola", "cor": "#e0433f", "x": -60, "y": 0, "params": {"raio": 30}},
    {"id": "caixa", "peca": "for-cubo", "nome": "Caixa", "cor": "#3659d6", "x": 60, "y": 0, "params": {"largura": 50, "profundidade": 50, "altura": 50, "material": "metal"}},
    {"id": "titulo", "peca": "for-texto", "x": 0, "y": -90, "params": {"texto": "Bola e caixa", "altura": 22}},
    {"id": "folha", "peca": "for-camada", "nome": "Folha", "cor": "#ffffff", "x": 0, "y": 0, "altura": 90, "params": {"largura": 140, "comprimento": 100, "espessura": 0, "opacidade": 70},
     "desenho": [{"tipo": "elipse", "x": 40, "y": 40, "w": 120, "h": 120, "cor": "#e0433f"}, {"tipo": "texto", "x": 20, "y": 300, "w": 360, "h": 60, "cor": "#172338", "texto": "Desenho"}]}
  ],
  "marcas": [
    {"tipo": "fluxo", "ancoras": [{"peca": "bola", "ponto": [0, 0, 30]}, {"peca": "caixa", "ponto": [0, 0, 25]}], "cor": "#4053bb", "efeito": "particulas", "largura": 40, "densidade": 60, "velocidade": 4, "idaEVolta": false}
  ],
  "etapas": [
    {"nome": "Montagem", "vista": {"giro": -25, "inclinacao": 58, "zoom": 120}, "nota": "A bola e a caixa sobre o fundo."},
    {"nome": "A caixa em foco", "vista": {"giro": -25, "inclinacao": 58, "zoom": 160}, "params": {"folha": {"elevacao": 60}}, "foco": ["caixa"]}
  ]
}
```

Uma imagem do projeto entra como `"imagem": "foto.png"` (arquivo de `imagens/`) numa `for-camada` com `"fundo": "imagem"` e `"encaixe"` `cobrir`, `conter` ou `esticar`; se o arquivo não existir, a camada mostra a cor `cor`. No HTML exportado as imagens usadas vão embutidas.

Com `porEtapas` (padrão) cada clique mostra a próxima etapa a partir de `d.etapa`. `--cena` numa cena já personalizada descarta a montagem. Para religar `porEtapas`/`notas` ou mudar `girar`/`transicao`, use `alterar --dados-arquivo`.

### Bloco de texto, cores inline e marca-texto (`nuwell.py texto`)

`texto` edita o conteúdo, aplica formatação/cores em trechos específicos (`\textcolor{cor}{…}`,
`\colorbox{cor}{…}`, `\textbf{…}`, `\emph{…}`, `\underline{…}`, `\texttt{…}`) e ajusta a aparência
do bloco inteiro (`corTexto`, `corFundo`, `borda`, `alinhamento`, `espaco`). Funciona em blocos
`texto` e também em qualquer bloco com campo textual (via `--campo titulo`, `--campo legenda`, etc.).

```bash
# Colorir e marcar trechos específicos em um bloco existente (acompanha cor de destaque e tema claro/escuro):
python3 nuwell.py texto --slide s0000001 --bloco intro \
  --colorir 'álgebra linear' 'var(--harmonia-text-0)' \
  --marcar 'otimização' 'marcador:destaque' \
  --negrito 'astronomia' --base REVISAO --simular

# Trocar texto completo, definir cor do bloco inteiro ou limpar cores inline:
python3 nuwell.py texto --slide s0000001 --bloco intro --arquivo texto.txt \
  --cor-texto 'var(--harmonia-text-1)' --alinhamento left --base REVISAO
python3 nuwell.py texto --slide s0000001 --bloco intro --limpar-cor 'otimização' --base REVISAO
python3 nuwell.py texto --slide s0000001 --bloco intro --limpar-todas-cores --base REVISAO

# Offline (gera o registro JSON para colar numa proposta):
python3 nuwell.py texto --bloco resumo --conteudo 'Conceito central e exemplo prático.' \
  --colorir 'Conceito central' 'var(--harmonia-text-0)' --marcar 'exemplo prático' 'marcador:amarelo'
```

| Opção | Campo | Valores |
| --- | --- | --- |
| `--campo` | `d[campo]` | nome do campo textual (padrão **`texto`**; ex.: `titulo`, `subtitulo`, `legenda`) |
| `--conteudo` / `--arquivo` | `d[campo]` | define o texto completo (inline ou lido de arquivo UTF-8) |
| `--colorir TRECHO COR` | `\textcolor{COR}{TRECHO}` | repetível; prefira `var(--harmonia-text-0..3)` para acompanhar a cor de destaque do deck (aceita também `#hex` e nomes como `red`, `azul`, `accent`) |
| `--marcar TRECHO COR` | `\colorbox{COR}{TRECHO}` | repetível; prefira os 5 slots inteligentes **`marcador:destaque`**, **`marcador:amarelo`**, **`marcador:complementar`**, **`marcador:analogo`**, **`marcador:contraste`** — eles adaptam automaticamente ao tema claro/escuro e à cor de destaque mantendo contraste WCAG ≥ 4.5 (aceita também `#hex` e nomes) |
| `--negrito` / `--italico` / `--sublinhado` / `--codigo` | `\textbf` / `\emph` / `\underline` / `\texttt` | repetível; envolve `TRECHO` na marcação inline correspondente |
| `--limpar-cor TRECHO` / `--limpar-todas-cores` | remove `\textcolor`/`\colorbox` | remove cor/marca-texto de um trecho ou do campo inteiro |
| `--ocorrencia` | alvo da substituição | inteiro `>= 1` (padrão **`1`** = primeira ocorrência) ou `0` (todas) |
| `--cor-texto` / `--cor-fundo` / `--borda` | `aparencia.*` | cor CSS ou `var(--harmonia-{text,background,annotation}-{0..3})`; `""` volta ao tema |
| `--alinhamento` / `--alinhamento-vertical` / `--espaco` | `aparencia.*` | horizontal: `left`, `center`, `right`, `justify`; vertical: `top`, `center`, `bottom` (`""` remove); espaço `0..2` em (`-1` remove) |

**Boas práticas de cores no texto:**
- Use `var(--harmonia-text-0..3)` em `\textcolor` e `marcador:destaque|amarelo|complementar|analogo|contraste` em `\colorbox` sempre que quiser que o texto acompanhe automaticamente mudanças de cor de destaque e alternância entre tema claro e tema escuro.
- A mesma sintaxe inline (`\textcolor{...}{...}` e `\colorbox{...}{...}`) também funciona dentro de `lista`, `caixa`, `citacao`, `tabela`, `timeline` e `atividade`.

### Bloco de lista (`nuwell.py lista`)

`lista` monta os dados com as mesmas regras do estúdio: `itens` e `estrutura` saem
coerentes, escolher o padrão apaga a chave e valores inválidos são recusados antes de
gravar. Esboço (`--itens-arquivo`): um item por linha; recuo (2 espaços ou tab) vira
subitem (até 3 níveis); `- `, `1.`, `a)` somem; `[Termo] texto` põe termo antes do item;
`> resposta` logo abaixo é a solução do item. Aceita matemática (`$…$`, `\(…\)`, `$$…$$`,
`\[…\]`) e `\textbf{…}`, `\emph{…}`, `\textit{…}`, `\underline{…}`, `\texttt{…}`, `\textcolor{cor}{…}`, `\colorbox{cor}{…}`.

```bash
python3 nuwell.py lista --slide s0000001 --bloco passos --itens-arquivo itens.txt \
  --numeros --estilo-numero 'a)' --inicio 3 --subitens numeros \
  --cor-marcador 'var(--harmonia-annotation-1)' --base REVISAO --simular
# Offline (gera o registro JSON para colar numa proposta):
python3 nuwell.py lista --bloco trig --titulo 'Funções' --itens-arquivo curta.txt \
  --direcao horizontal --separador ponto --alinhamento center
```

| Opção | Campo | Valores (padrão em negrito) |
| --- | --- | --- |
| `--numeros` / `--pontos` | `d.ordenada` | `true` / **ausente** |
| `--estilo-numero` | `d.estiloNumero` | **`1.`**, `1)`, `a)`, `A.`, `i.` (só com números) |
| `--inicio` | `d.inicio` | inteiro 0–999, **1** |
| `--marcador` | `d.marcador` | **`ponto`**, `traco`, `seta`, `check`, `nenhum` |
| `--subitens` | `ordenadaFilhos` dos pais | `pontos`, `numeros` |
| `--cor-marcador` | `d.corMarcador` | cor CSS ou `var(--harmonia-...)`; `""` volta ao padrão |
| `--tamanho-titulo` | `d.tamanhoTitulo` | `menor`, `igual`, **`maior`** |
| `--espaco-titulo` | `d.espacoTitulo` | 0–2 (em) |
| `--colunas` | `d.colunas` | **1**, 2 |
| `--direcao` | `d.disposicao` | **`vertical`**, `horizontal` (≥2 itens curtos ≤15 chars, sem subitens/soluções) |
| `--separador` | `d.separador` | **`barra`**, `ponto`, `espaco` (horizontal) |
| `--solucoes` | `d.solucoes` | **`cada`**, `fim`, `ocultas` |
| `--espaco-itens` | `aparencia.espaco` | 0–2 (em), **0.3** |
| `--alinhamento` | `aparencia.alinhamento` | **`left`**, `center`, `right`, `justify` |
| `--cor-texto` / `--cor-titulo` | `aparencia.corTexto` / `corSecundaria` | cor CSS ou `var(--harmonia-...)`; `""` volta ao tema |

Para sublistas heterogêneas ou mais de 3 níveis (até 16), edite `d.estrutura` (`{texto, rotulo?, solucao?, ordenadaFilhos?, filhos?}`) via `alterar --dados-arquivo`.

### Bloco de formas (`T: "formas"`)

Formas, textos soltos e ligações animados em passos, num palco de 960×540. Edite com `alterar --dados-arquivo`.

```json
{"passos": 3,
 "formas": [{"id": "a", "base": {"forma": "circulo", "x": 400, "y": 270, "rx": 145, "ry": 145, "rotulo": "A"},
             "mud": {"1": {"amorfo": 0.7}, "2": {"blur": 28}}},
            {"id": "nota", "nasce": 1, "base": {"forma": "texto", "x": 480, "y": 480, "rotulo": "Interseção", "tam": 32}}],
 "ligacoes": [{"id": "l1", "de": "a", "para": "nota", "nasce": 1, "base": {"rotulo": "ver"}}]}
```

`base` é o estado em que o elemento nasce (`nasce`, padrão 0); `mud["k"]` guarda só o que muda a partir do passo `k`. Cada clique da apresentação avança um passo. `fundo`: **`transparente`**, `claro`, `escuro`; `misturar` (**`true`**); `duracao` em ms (**900**). `cor` aceita `#rrggbb` ou `auto` (cor do texto do tema).

### Bloco de movimento (`T: "movimento"`)

Simulações de física básica em 2D (`motor: "formas"`, padrão) ou 3D (`motor: "formas3d"`). O único campo obrigatório é `cena` (`mru`, `mruv`, `obliquo`, `circular`, `pendulo` ou `plano-inclinado`). Opções principais (não grave padrões da cena): `corpo` (8 vetores e 24 recortes realistas listados em `deck.schema.json`), `estilo` (**`classico`**, `estroboscopico`, `quadro-negro`, `tecnico`), `reproducao` (**`continuo`**, `passos`), `titulo` (≤120), `v0` (0–100), `aceleracao` (-40–40), `angulo` (5–85), `raio` (60–200), `gravidade` (1–25), `passos` (2–12), `quadriculado` (`false`), `mostrarTrajetoria`/`mostrarVetores`/`mostrarGrade`/`mostrarRotulos` (`true`), `girarCamera` (`false`), `corCorpo`/`corVelocidade`/`corAceleracao` (`#rrggbb`), `fundo` (**`transparente`**, `claro`, `escuro`) e `duracao` (100–5000 ms).

### Bloco de linha do tempo (`nuwell.py timeline`)

`eventos.json` é um array de `{quando (<=200), titulo (<=500), texto? (<=4000), imagem? (imagens/...), alt? (<=500), valor? (número finito)}`. `[]` esvazia o bloco.

```bash
python3 nuwell.py timeline --bloco cronologia --eventos-arquivo eventos.json \
  --escala proporcional --estilo cartao --cor 'var(--harmonia-annotation-1)'
python3 nuwell.py timeline --slide s0000001 --bloco cronologia --base REVISAO \
  --linha historia --visao-linha inteira --transicao deslizar --simular
```

| Opção | Campo | Valores (padrão em negrito) |
| --- | --- | --- |
| `--orientacao` | `d.orientacao` | **`horizontal`**, `vertical` |
| `--escala` | `d.escala` | **`uniforme`**, `proporcional` |
| `--detalhe` / `--sem-detalhe` | `d.detalhe` | **`true`** / `false` |
| `--marcador` | `d.marcador` | **`circulo`**, `losango` |
| `--estilo` | `d.estilo` | **`classico`**, `cartao`, `trilho`, `capsula` |
| `--cor` | `d.cor` | `#rgb`, `#rrggbb`, **`var(--deck-ink)`**, `var(--harmonia-...)` |
| `--destaque` | `d.destaque` | índice inteiro a partir de **0** |
| `--revelacao` | `d.revelacao` | **`foco`**, `um-a-um` |
| `--linha` | `d.linha` | ID `[a-zA-Z0-9][a-zA-Z0-9_-]{0,63}` ligando trechos em vários slides (`""` remove) |
| `--visao-linha` | `d.visaoLinha` | **`trechos`**, `inteira` |
| `--transicao` | `d.transicao` | **`deslizar`**, `corte` |

---

## Referência dos demais blocos (`alterar --dados-arquivo` / `aplicar`)

### Texto, título, caixa, indicador, citação e fonte
- **`titulo`**: `titulo` e `subtitulo` aceitam string ou array de rich runs `(string | {t, a: {bold?, color?, accent?, highlight?, font?, script?: "super"|"sub"}})[]` (`font`: `inter`, `roboto`, `open-sans`, `montserrat`, `lato`, `lora`, `merriweather`, `playfair-display`). **Nunca grave `d.formatacao` no NDJSON** (é recusado). Opcionais: `tipoVisual` (`"Título"`\|`"Texto"`\|`"Caixa"`), `semSubtitulo` (`boolean`), `descricao` (`string`). Estilo visual vai em `aparencia.titulo`.
- **`texto`**: `texto` (string com markup `$...$`, `\textbf`, `\emph`, `\textit`, `\underline`, `\texttt`, `\textcolor{cor}{...}` e `\colorbox{cor}{...}`; prefira `nuwell.py texto`).
- **`caixa`**: `titulo`, `texto`, `estilo` (**`normal`**, `alerta`, `exemplo`), `visual` (**`moldura`**, `sublinhado`, `faixa`, `cantoneiras`, `tonal`, `capsula`, `elevada`, `regua`, `sombra`), `conteudo?` (array de `{tipo:"texto",texto}`, `{tipo:"equacao",latex}` ou `{tipo:"lista",estrutura,ordenada}`).
- **`indicador`**: `valor` (string), `unidade` (string, ex. `" min"`), `legenda` (string).
- **`citacao`**: `texto` (string), `fonte` (string).
- **`fonte`**: `formato: "latex"` (padrão omitido), `codigo` (string), `motivo` (string).

### Código (`codigo`)
`d.codigo` (literal: preserve tabs, espaços finais e quebras) e `d.linguagem`. Opcionais (não grave padrões): `titulo` (`""`), `numeracao`, `quebraDeLinha`, `compacto` (`false`), `executar` (`true`), `linhasDestacadas` (inteiros únicos `1..N`), `atividades` (`{typing: true, reconstruction: true, durationSeconds: 30..7200 [600], maxStudents: 1..1000 [45]}`). Ao reduzir linhas, corrija `linhasDestacadas` na mesma alteração.

### Equação (`equacao`)
- **Fórmula e estilo**: `latex` (máx. 20.000 chars, nunca omitido), `legenda`, `modoEscrita` (**`math`**, `text`, `latex`), `tamanho` (18–64 px, padrão 32), `alinhamento` (`left`\|`center`\|`right`), `alinhamentoVertical` (`top`\|`center`\|`bottom`), `cor`, `numerada` (`boolean`), `label` (`string`), `linhasVisiveis` (int ≥ 1 em `aligned`).
- **Gráfico 2D/3D (`d.grafico`)**: `{ativo, familia?, titulo?, paleta?, eixos?, legenda?, xMin?, xMax?, ajuste?: "contain"|"fill", zoom?: 50..200, opcoes?}`. Em `opcoes` (3D): `visualStyle` (`default`\|`editorial`\|`blueprint`\|`custom`), `customColors` (`{background, mesh, accent}` em `#rrggbb`), `autoRotate` (`boolean`), `autoRotateSpeed` (`slow`\|`normal`\|`fast`), `cameraView` (`isometric`\|`top`\|`front`\|`side`). Em `opcoes` (2D/Plotly): `showLegend`, `legendPosition`, `seriesStyles`, `axis{X,Y,Z}{Title,Unit,Scale}`, `hoverMode`, `hoverPrecision`, `dragMode`, `exportScale`, `exportBackground`, `description`.
- **Heatmap de matriz (`d.heatmap`)**: `{ativo, palette?, showZero?, hideLabels?, titulo?, ajuste?: "contain"|"fill"}` (mutuamente exclusivo com `grafico.ativo`).
- **Anotações**: `anotacoes` (string simples) e `anotacoesEquacao` (documento estrutural v3: `{estilo, alvos, comentarios, marcas?}` — contrato completo em [AGENTS.md](AGENTS.md)).

### Tabela (`tabela`)
- **Dados**: `cabecalhos: string[]`, `linhas: string[][]` (retangular), `destaques?: number[]` (índices de linha base 0).
- **`estilo?`**: `{zebra?, bordas?, alinhamento?: "left"|"center"|"right", alinhamentoColunas?: Record<idx, align>, compacta?, resumo?: {ativo, operacao: "soma"|"media"|"min"|"max"}}`.
- **`mapaCalor?`**: `{ativo, paleta?, cor?, intensidade?: 20..100 [85], escala?: "global"|"coluna"|"linha", colunas?: number[], legenda?, ocultarValores?}`.
- **`grafico?`**: `{ativo?, visao?: "tabela"|"grafico"|"ambos", tipo: "barras"|"barras-horizontais"|"linhas"|"dispersao"|"pizza", colunaX?, series?: number[], paleta?, cor?, titulo?, fonte?, legenda?, eixos?, mostrarValores?, proporcaoPainel?: 30..70 [50]}`.

### Atividade (`atividade`) e Relógio (`relogio`)
- **`atividade`** (contrato fechado): `modalidade` (**obrigatório**: `quiz`\|`votacao`\|`resposta-aberta`\|`sequencia-grafo`), `titulo?` (≤200), `pergunta` (obrigatório, ≤4000, aceita `$...$`), `referencias?` (IDs de outros blocos do mesmo slide, sem autorreferência), `durationSeconds?` (30–7200), `maxStudents?` (1–1000).
  - Em `quiz`/`votacao`: `opcoes` (2–10 strings ≤500; proibidas em `resposta-aberta`); `indiceCorreto` (obrigatório em `quiz`, proibido em `votacao`/`resposta-aberta`).
  - Em `resposta-aberta`: `permiteTexto?` (padrão `true`), `permiteImagem?` (`false`; ao menos um `true`), `maxCaracteres?` (1–10000, padrão 500); todos proibidos em `quiz`/`votacao`.
  - Em `sequencia-grafo`: o aluno toca nos vértices em ordem. `referencias` precisa incluir um bloco `grafos` do mesmo slide; `gabarito?` é a lista de ids na ordem correta (proibido nas outras modalidades). Calcule o gabarito pelo algoritmo, nunca de cabeça (no editor: **Calcular gabarito**). Na aula, o monitor mostra só os caminhos que os alunos marcaram, sem certo nem errado.
- **`relogio`**: `modo` (**obrigatório**: `relogio`\|`cronometro`), `titulo?`, `duracaoSegundos?` (1–86400, padrão 300, só `cronometro`), `mostrarSegundos?` (padrão `true`), `mostrarData?` (`false`, `relogio`), `formato12h?` (`false`, `relogio`).

### Mídia e blocos visuais (`figura`, `comparacao`, `video`, `objeto3d`, `dinamico`, `dispositivo`, `vazado`, `artigo`)
- **`figura`**: `imagem` (`imagens/...`), `alt`, `legenda`, `tipo: "imagem"` (padrão), `estiloLegenda` (`nenhuma`\|`sobreposta`\|`academica`\|`simples`), `fonte?`, `posicaoLegenda` (`faixa`\|`inferior-esquerda`\|`inferior-direita`\|`superior-esquerda`\|`superior-direita`), `fundoLegenda` (`padrao`\|`vidro`\|`solido`\|`sombra`), `contrasteAutomaticoLegenda` (`false` habilita `veuLegenda` 0–0.95), `rotuloLegenda` (`boolean`), `sangria`, `rotulosSangria`, `focoImagem` (`{x, y}` 0–1), `ampliacaoImagem` (1–3), `curvasExtraidas?`. Para TikZ: `tikz`, `tikzBibliotecas?`, `opcoesLatex?`, `tikzMotor?` (`auto`\|`proprio`\|`tex`), `imagem: ""`. Para Mermaid: `mermaid` com a fonte (`graph TD`, `sequenceDiagram`, `classDiagram`…), `imagem: ""`; renderiza no navegador e tem prioridade menor que `tikz`/`figuraModelo`. Não grave SVG/PNG gerado (detalhes em [AGENTS.md](AGENTS.md)).
- **`comparacao`** (contrato fechado): `inicial` e `revelada` (`{imagem, nome, descricao, credito, transformacao: {encaixe: "conter"|"cobrir", ampliacao: 0.5..2.5, deslocamento: {x,y} -0.5..0.5}}`), `revelacao` (`{direcao: "vertical"|"horizontal", posicaoInicial: 0..100, modo: "manual"|"automatico", duracao: 1..30}`), `anotacoes` (até 50 de `{id, camada: "inicial"|"revelada", texto, ponto:{x,y}, caixa:{x,y}}`).
- **`video`**: `url` (obrigatório: YouTube/Vimeo/Dailymotion ou `.mp4`/`.webm`), `legenda?`, `poster?`, `loop?`, `mudo?`.
- **`objeto3d`** (contrato fechado): `modelo` (`{arquivo: "modelos/*.glb", nome, escala, orientacao:{x,y,z}, pivo:{x,y,z}}`), `camera` (`{azimute, elevacao, distancia, alvo, permitirGiro, zoomMin, zoomMax}` com `zoomMin <= distancia <= zoomMax`), `credito`, `luz` (`predefinicao: estudio|suave|contraste`, `intensidade`, `sombraContato`), `fundo` (`tipo: transparente|tema`, `cor`), `animacao` (`clipe`, `laco`, `velocidade`), `rotacao` (`eixo`, `velocidade`, `modo: desligada|automatica`, `pausarAoInteragir`), `rotulos` (até 32), `poster?`.
- **`dinamico`** (contrato fechado): `estilo` (`malha`\|`aurora`\|`conico` ou um dos 55 estilos científicos — veja `deck.schema.json`), `paleta` (`aurora`\|`entardecer`\|`oceano`\|`papel`\|`grafite`\|`pleiades`\|`crab`\|`pillars`\|`custom`), `cores` (`{fundo, manchas:[4x #rrggbb]}`, obrigatório só se `paleta:"custom"`), `titulo`, `subtitulo`, `alinhamento` (`esquerda`\|`centro`\|`direita`), `alinhamentoVertical` (`topo`\|`centro`\|`base`, padrão `centro`), `escalaTitulo`/`escalaSubtitulo` (0.5–3, padrão 1), `tituloVisivel`/`subtituloVisivel` (padrão `true`), `velocidade` (0.2–3), `suavidade` (2–18), `grao` (0–0.4), `animacao` (`boolean`, padrão `true`), `corTexto?` (`#rrggbb`), `tela` (`{modo: "grade"|"sangria", rotulos: boolean}`), `animarSemFoco` (padrão `true`; mantém o movimento com outro bloco em destaque), `voo?` (`tracos`\|`atlas`\|`rastros`, no estilo `estrelas`), `constelacoes?` (ids sem repetição listados em `deck.schema.json`; ausente mostra todas, `[]` nenhuma), `fotoCeleste?` (`pleiades`\|`crab`\|`pillars`). No Markdown completo (`:::dinamico #id`), `voo`, `constelacoes`, `fotoCeleste`, `animarSemFoco`, `alinhamentoVertical`, as escalas, a visibilidade, `cores` e `tela` vão em um sub-bloco `json` dentro da diretiva.
- **`dispositivo`** (contrato fechado): `aparelho` (`celular`\|`tablet`\|`notebook`\|`conjunto`), `orientacao` (`retrato`\|`paisagem`), `cor` (`titanio`\|`preto`\|`branco`\|`azul`\|`dourado`), `telas` (`{principal, secundaria?}` — `secundaria` só em `conjunto`; cada tela `{imagem, alt, ajuste: "preencher"|"inteira"}`), `pose` (`{rotacao, inclinacao, abertura}`), `tamanho` (30–400), `deslocamento` (`{x,y}` -1..1), `reflexo` (0–0.2), `sombra`, `fundo` (`claro`\|`escuro`\|`degrade`\|`transparente`), `comportamento` (`{travar, inclinarComMouse, flutuar}`), `sangria`, `rotulosSangria`, `poster?`.
- **`vazado`** (contrato fechado): `texto` (≤3 linhas), `fundo` (`{tipo: "imagem"|"cor"|"gradiente", imagem, alt, credito, foco, cor, gradiente: {inicio, fim, angulo}}`), `visual` (`familia: titulo|corpo|mono|geometrica|elegante|condensada|cartaz|manuscrita`, `peso: 100..900`, `italico`, `maiusculas`, `espacamento`, `alinhamento`, `tamanho`, `posicaoVertical`, `largura`), `veu` (`{cor, opacidade}`), `efeitos` (`{desfoque, saturacao, matiz, vinheta}`), `movimento` (`{kenBurns, parallax, entrada}`), `tela` (`{modo: "automatica"|"grade", rotulos}`).
- **`artigo`** (contrato fechado): `titulo?` (≤200), `paginas` (até 60 de `{id, imagem ("imagens/..." ou "/api/projetos/.../imagens/..."), largura? (1–16384), altura? (1–16384), rotulo? (≤80)}`, `id` único), `destaques` (até 60 de `{id, pagina (id de pagina existente), ordem? (1..60), area: {x, y, largura, altura}}` com coordenadas normalizadas `[0, 1]`, `largura`/`altura > 0` e `x + largura <= 1`, `y + altura <= 1`, `id` único), `estilo?` (`lente` [padrão] \| `marcador` \| `recortado` \| `dossie`), `entorno?` (`transparente` [padrão] \| `claro` \| `nogueira` \| `escuro` \| `laboratorio` \| `editorial` \| `engenharia` \| `cartografia` \| `pesquisador` \| `eletronica` \| `historia` \| `quimica` \| `arquitetura`), `dispositivo?` (`nenhum` [padrão] \| `celular` \| `tablet` \| `tablet-paisagem` \| `notebook`), `zoom?` (0.5–2.5, padrão `1`), `desfoque?` (0–20, padrão `5`), `porEtapas?` (booleano, padrão `true`), `passoInicial?` (inteiro `0..destaques.length`, padrão `0`).

---

## Validação, conflitos e preservação de arquivos

Toda gravação exige `--base`, relê o arquivo e compara o SHA-256 antes de trocar,
cria `deck.ndjson.backup` e grava por arquivo temporário e rename. Após gravar, use a
nova revisão retornada. O campo `modo` da resposta diz `offline` ou `servidor`.

O editor aberto observa o arquivo e atualiza a tela. Se ele tiver alterações ainda
não salvas, mostra um conflito e espera o usuário escolher qual versão manter.

### O que a validação offline não confere

- **Alvos de anotação de equação** (`d.anotacoesEquacao.alvos`) novos ou alterados,
  inclusive por mudança do `latex`: saber se o trecho é um nó da equação (ou as
  dimensões de uma matriz) exige o editor. A gravação offline é recusada; use
  `--servidor`. Ao `conferir` o próprio `deck.ndjson`, os alvos existentes não são
  reavaliados.
- Offline é mais rígido em alguns campos que o editor corrige sozinho (ajustes fora
  do schema em transição, animação e tabela). Ajuste o campo indicado no erro.
- `deck.schema.json` e `nuwell.py` precisam ser da mesma versão; atualize os dois juntos.

Se houver conflito, leia e reconcilie a alteração com o arquivo atual; não troque
apenas a revisão para forçar uma proposta antiga. Erros retornam JSON com
`ok: false` e código de saída diferente de zero.

Para validar e gravar pelo editor aberto, coloque `--servidor http://127.0.0.1:PORTA`
antes do comando, ou defina `NUWELL_URL`. Se o servidor informado falhar, o comando
termina com erro: não há troca silenciosa para offline. Preserve `imagens/`, `modelos/`, `origem/`, campos não editados,
diagnósticos e a origem de conteúdo convertido. As edições são no deck;
não reescrevem automaticamente o Beamer importado.
