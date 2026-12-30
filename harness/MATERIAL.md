# Material do aluno no harness

O deck guarda, em cada slide, um texto de estudo que **não é projetado**: `d.material`, uma lista de notas
`{id, cat, texto, blockId?}`. O editor mostra isso no modo **Material** (Documento / Por slide).

## Regra de ouro: por padrão o professor recebe só slides

O harness **não escreve material** a menos que alguém peça. Duas formas, e só duas:

1. **Opção ligada.**
   - Assistente gráfico do editor: Opções › Criação de slides › *Escrever também o material do aluno*
     (vai no pedido como `material_aluno: true`; guardada junto com as outras opções).
   - Página do próprio harness (`npm run harness`): Configurações avançadas › *Escrever também o material do aluno*.
   - Terminal: `python3 -m harness --material "Crie uma aula sobre ..."`.
   - API: `POST /api/execucoes` com `"material_aluno": true`.
2. **Pedido explícito**, com todas as letras: "com material do aluno", "inclua exercícios resolvidos",
   "lista de exercícios para casa", "apostila", "texto para o estudante"... Frases negativas
   ("sem material do aluno", "não crie exercícios") desligam. `material.py` decide (`pedido_explicito`).
   "Material de apoio" **não** conta: é o texto-fonte que a pessoa anexa, outra coisa.

Sem nenhuma das duas:
- o prompt diz ao modelo que o material está **desligado** (`material.SEM_MATERIAL`);
- a ferramenta `adicionar_material` nem é oferecida e, se chamada, é recusada;
- `configurar_slide` recusa o campo `material`.

Com uma delas, o prompt ganha `material.COM_MATERIAL` e a ferramenta aparece. Material **nunca** cria
slides nem muda os blocos: só acrescenta notas ao `d.material` de slides existentes.

## Como escrever o material (o que o modelo recebe)

Ferramenta `adicionar_material(slide, categoria, texto, bloco?)`, uma nota por chamada.

| categoria | uso |
| --- | --- |
| `cabecalho` | título de seção |
| `explicacao` | parágrafo corrido |
| `exemplo` | exercício **resolvido**: enunciado e `**Passo 1**`, `**Passo 2**`..., conta em `$$...$$` |
| `erro` | erro comum |
| `exercicio` | exercício **proposto** para fazer em casa |
| `solucao` | resolução passo a passo do `exercicio` imediatamente anterior, com resultado final |

Texto em Markdown com LaTeX (`$...$`, `$$...$$`), até 6000 letras, cifrões pareados. `bloco` (id de um bloco do slide)
prende a nota àquele bloco; vazio é texto livre do slide. As contas do gabarito têm de ser refeitas antes de gravar.

## Para quem edita o harness

- `harness/material.py`: decisão (`liberado`), prompts e validação (`conferir_nota`).
- `Projeto.definir_material(ligar)` liga por execução; `agente.executar(..., material=bool)` chama.
- Testes: `harness/testes/test_material.py` (`npm run test:harness`).
