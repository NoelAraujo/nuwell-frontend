# Nuwell Harness: contrato entre as partes

Objetivo: o professor abre uma página local no navegador, pede uma aula a um modelo do Ollama e acompanha a montagem.
Tudo roda na máquina dele. Só biblioteca padrão do Python (3.11+) e HTML/CSS/JS sem dependências nem CDN.
Textos da interface e mensagens em português do Brasil, com frases completas.

Vive em `harness/` dentro do nuwell-frontend. A validação usa o `vite/templates/nuwell.py` do editor, e o esquema é gerado de
`src/lib/deck/esquema.ts` a cada partida (`harness/deck.schema.json`, fora do Git). `npm run dev` liga o harness sozinho.

## Donos dos arquivos (ninguém edita o do outro)
- A (blocos): `harness/blocos.py`, `testes/test_blocos.py`
- B (agente e servidor): `harness/__init__.py`, `harness/ollama.py`, `harness/agente.py`, `harness/servidor.py`, `testes/test_servidor.py`
- C (web): `web/index.html`, `web/app.js`, `web/estilo.css`

## blocos.py
```python
class Projeto:
    def __init__(self, texto_ndjson: str | None = None)
    def ferramentas(self) -> list[dict]            # formato de tools do Ollama
    def executar(self, nome: str, args: dict) -> str   # resultado para o modelo; ValueError = volta para o modelo corrigir; atômico
    def ndjson(self) -> str                        # deck completo e válido
    def resumo(self) -> dict  # {"titulo": str, "slides": [{"id","categoria","blocos":[{"id","tipo","rotulo"}]}]}
    def prompt_sistema(self) -> str
```
Cobrir TODOS os tipos de bloco do esquema e todas as configurações (dados do bloco, aparência, slide/layout/transição,
cabeçalho do deck). Como modelos pequenos não aguentam dezenas de esquemas grandes de uma vez, usar descoberta:
poucas ferramentas genéricas (ex.: `descrever_bloco(tipo)`, `adicionar_bloco`, `alterar_bloco`, `remover_bloco`,
`novo_slide`, `configurar_slide`, `configurar_aula`, `ver_aula`) mais atalhos para os blocos comuns e o grafo com atividade.
Blocos que dependem de arquivo (figura, vídeo, objeto 3D) não podem inventar caminhos.
Corrigir defeitos já vistos: itens de lista numerada não repetem "1."; grafos não precisam sair sempre como a mesma árvore.

## Eventos do agente (dicionários, na ordem em que acontecem)
`{"tipo": T, "seq": n, "t": segundos_desde_o_inicio, ...}`
- `inicio` {modelo, pedido}
- `pensando` {texto}   (pedaço incremental)
- `resposta` {texto}   (pedaço incremental)
- `ferramenta` {nome, args}
- `resultado` {nome, ok, texto}
- `aula` {resumo}      (depois de cada mudança)
- `fim` {estado: "concluido"|"cancelado"|"erro"|"limite", mensagem}

## HTTP (servidor.py, só em 127.0.0.1, porta 8790 ou --porta)
- `GET /` e arquivos de `web/`
- `GET /api/estado` -> {"ollama": {"ok","url","versao","erro"}, "modelos": [{"nome","tamanho","ferramentas": bool,"pensa": bool}], "execucao": {"id","estado"} | null, "aula": resumo, "fila": {"simultaneas","rodando","esperando"}}
- `POST /api/execucoes` {pedido, modelo, pensar, temperatura?, contexto?, max_voltas?} -> 201 {"id"} | 409 se já há uma rodando
- `GET /api/execucoes/<id>/eventos` -> SSE (`data: <json>\n\n`); reenvia desde o começo ou a partir de `?desde=seq`; termina após `fim`
- `POST /api/execucoes/<id>/cancelar` -> 200; fecha a conexão com o Ollama para parar a geração de verdade
- `GET /api/aula` -> {resumo, ndjson}
- `GET /api/aula/baixar` -> deck.ndjson como anexo
- `POST /api/aula/nova` -> aula vazia (409 se rodando)
- `POST /api/aula/desfazer` -> volta ao estado anterior à última execução
- `POST /api/aula/salvar` {nome} -> grava `<raiz>/projetos/<slug>/deck.ndjson` (raiz = --raiz ou a pasta do harness); nunca sobrescreve sem {"substituir": true}
Erros: {"erro": "frase em português"}.

- `POST /api/aula/carregar` {ndjson, slide} -> passa a trabalhar sobre a apresentação enviada

Sessões: cada apresentação tem a sua aula, execução e pilha de desfazer. Informe `"sessao"` no corpo dos POSTs
ou `?sessao=` nos GETs (sem isso, vale a sessão `padrao`).
Só os POSTs criam sessão; um GET de sessão desconhecida devolve uma aula vazia. O 409 vale por sessão. No máximo `--simultaneas`
execuções rodam ao mesmo tempo; as demais ficam `na-fila` e emitem `fila` {posicao} até chegar a vez.

Um pedido novo continua sobre a aula atual. Segurança: recusar Host que não seja 127.0.0.1/localhost e POST com Origin
estrangeiro ou Content-Type diferente de application/json. URL do Ollama: env OLLAMA_URL, padrão http://127.0.0.1:11434.
Rodar sozinho: `npm run harness`. Testes: `npm run test:harness`.

## Conexão, etapas e todos os slides

- `GET /api/conexao` devolve `{provedor: local|openrouter|deepseek, porta, chaves: {openrouter, deepseek}}` (`chaves` só diz se há uma guardada).
- `POST /api/conexao` com `{provedor, porta?, chave?}` testa e, se der certo, troca; `{esquecer: provedor}` apaga a chave. Recusado (409) com pedido em andamento. O Ollama é sempre `127.0.0.1`. Fica em `~/.config/nuwell-harness/conexao.json` (modo 600); `NUWELL_CONFIG` muda o arquivo.
- `POST /api/execucoes` aceita `todos: true`: o pedido é feito em cada slide, um de cada vez.
- `POST /api/execucoes` aceita `material_aluno: true`: liga o Material do aluno (`d.material`). Sem ele, e sem pedido explícito, só slides; ver [MATERIAL.md](MATERIAL.md).
- Eventos novos: `etapa {nome: entendendo|lendo|preparando|aplicando|conferindo}`, `tokens {total}` (pedaços escritos pelo modelo; nos provedores externos, só as respostas completas) e `slide {slide, de, situacao: analisando|alterado|igual|falhou}`.

## Conversa, propostas e consultas

- `POST /api/execucoes` aceita `conversa: true` (nada é editado), `historico: [{pergunta, resposta}]` (os 4 últimos valem) e `termometro: [{slide, nivel: simples|ok|atencao|red-flag, score, motivo}]`, calculado pelo editor.
- Evento `proposta {slide, mudancas: [{bloco, campo, indice, antes, depois}]}`: texto sugerido, ainda não gravado.
- `POST /api/aula/aplicar {sessao, mudancas}` grava o que a pessoa aprovou, sem usar o modelo, só onde o texto ainda é `antes`. Devolve `{ok, feitas}`; 409 se nada mais confere. Entra na pilha de desfazer.
- Perguntas sobre quantidade e tipos de bloco, atividades, gabaritos, notas do apresentador, vazios, ocultos, marcados, duração (estimativa), roteiro e tema são respondidas pelo próprio arquivo (`harness/consultas.py`), sem modelo.

- Evento `modo {conversa: true}`: o pedido é uma conversa; nada será editado.

- Evento `preferencia {id, valor}`: opção do editor, que a página aplica; a aula não muda.

- Evento `entendido {pedido}`: a fala curta ("agora em azul") já completada com a conversa.

- Configurações globais (relógio, tema, cor de destaque, transição, contador, rótulos, termômetro, autor) são lidas do pedido por `globais.interpretar`, sem modelo.

## Converter um PDF em slides

`POST /api/execucoes` aceita o campo `pdf` (o arquivo em base64, até 24 MB e 200 páginas), além de
`pedido`, `modelo` e `sessao`. Os eventos são os de qualquer execução: `ferramenta`/`resultado` por
grupo de páginas e `aula` a cada grupo gravado. Os slides são acrescentados à apresentação da sessão.

`modo_pdf` escolhe a montagem: `fiel` (padrão) repete a ordem e o empilhamento do professor; `melhorado` põe o texto
ao lado do desenho e o exemplo em caixa. No terminal: `python3 -m harness --pdf aula.pdf --modo-pdf fiel -o aula.ndjson`.

No `melhorado`, uma simulação de DFS, BFS ou Dijkstra (o mesmo grafo em 4 ou mais páginas, só mudando as cores) vira
um slide só, com o passo a passo nativo do bloco `grafos` (`pdfpassos`). A troca só acontece se o algoritmo do site
visitar os vértices na mesma ordem das páginas; as notas dizem quais páginas foram reunidas.

Os slides são montados pelas posições do PDF (`pdfaula`, `pdfdesenho`); o modelo só entra em página escaneada.
Círculos ligados por linhas viram `grafos` (nas mesmas posições), grade vira `tabela`, moldura e "Exemplo:" viram
`caixa` (no modo melhorado, também o "Exemplo:" e a definição com termo em negrito; o exemplo e o desenho dele saem com o mesmo `grupo` e aparecem no mesmo clique), programa vira `codigo`, "1. 2. 3." vira lista numerada. Só fotografia, ou desenho que nenhum bloco
representa, vira `figura`. As cores do PDF nunca são copiadas: a mais usada vira a cor de destaque da
apresentação e as outras, harmônicas dela.
