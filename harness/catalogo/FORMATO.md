# Formato de uma área do catálogo

Arquivo `harness/catalogo/<area>.py`, só dados (o que várias áreas repetem fica em `_comum.py`, que não é área):

    OPCOES = [{
        'id': 'aula.margem',                 # único: <escopo>.<nome>
        'rotulo': 'margem do slide',         # como aparece na resposta ao professor, em minúsculas
        'onde': 'Configurações globais › Espaçamento',   # onde fica na interface
        'escopo': 'aula',                    # 'aula' | 'slide' | 'bloco' | 'editor'
        'bloco': 'tabela',                   # só no escopo 'bloco': o tipo do bloco
        'caminho': 'ap.margem',              # aula: cfg.*, ap.*, m.*; slide: chave do slide; bloco: dados.* ou aparencia.*
        'tipo': 'numero',                    # 'liga' | 'escolha' | 'numero' | 'texto'
        'sinonimos': ['margem', 'margens'],  # minúsculas e SEM acento; o mais específico vence
        'valores': {'circulo': 'circle'},    # 'escolha': palavra (sem acento) -> valor gravado
        'minimo': 0, 'maximo': 6,            # 'numero'
        'passo': 1, 'padrao': 3,             # 'numero', opcional: permite "aumente"/"diminua"
        'tambem': {'cfg.cronometro.ativo': True},        # opcional: liga o que for pré-requisito
        'exemplos': [('Aumente a margem para 4.', 4)],   # pelo menos 1: (frase do professor, valor esperado)
    }]

- O valor é lido por código (`harness/globais.py`), sem modelo. A fonte da verdade sobre nomes e valores é o
  frontend (`deck/ndjson.ts`, `deck/configuracoesDeck.ts`, `blocos/<tipo>/modelo.ts`, `state/*`), e o
  validador `vendor/nuwell.py` precisa aceitar o que for gravado.
- `editor` = preferência de quem edita, que não vai no arquivo da aula. Para cada uma, crie também
  `nuwell-frontend/src/lib/harness/preferencias/<area>.ts`:

      import { algumaStore } from '../../state/....svelte';
      export const preferencias: Record<string, (valor: any) => void> = {
        'editor.nome': (valor) => { /* o mesmo que o clique na interface faz */ },
      };

- Ação destrutiva, que envia dados para fora, abre tela ou mexe em chave/senha NÃO entra no catálogo.
  Liste no seu relatório o que ficou de fora e o motivo.
- Conferir: `AREA=<area> timeout 100 python3 -B -m unittest testes.test_catalogo` na pasta nuwell-harness.
