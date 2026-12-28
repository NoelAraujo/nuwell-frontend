"""Cada comando com um exemplo válido, sem modelo: prova que todos geram blocos que o nuwell.py aceita."""
import aula
exemplos = [('novo_slide', {'categoria': 'BFS'}), ('adicionar_texto', {'texto': 'A busca visita por camadas.'}),
    ('adicionar_lista', {'titulo': 'Passos', 'itens': ['Enfileire a origem.', 'Visite os vizinhos.']}),
    ('adicionar_equacao', {'latex': 'O(V+E)'}), ('adicionar_codigo', {'linguagem': 'python', 'codigo': 'print(1)'}),
    ('adicionar_tabela', {'cabecalhos': ['Vértice', 'Nível'], 'linhas': [['A', '0']]}),
    ('adicionar_linha_do_tempo', {'eventos': [{'quando': '1945', 'titulo': 'Zuse'}, {'quando': '1959', 'titulo': 'Moore'}]}),
    ('adicionar_quiz', {'pergunta': 'Qual estrutura?', 'opcoes': ['Fila', 'Pilha'], 'indiceCorreto': 0}),
    ('adicionar_votacao', {'pergunta': 'Ficou claro?', 'opcoes': ['Sim', 'Não']}),
    ('adicionar_resposta_aberta', {'pergunta': 'Explique a fila.'}),
    ('adicionar_grafo_com_atividade', {'titulo': 'Mapa', 'vertices': list('ABCDEFGH'), 'arestas': ['A-B','A-C','B-D','D-E','E-F','E-H','C-G','G-H'], 'origem': 'A', 'destino': 'H', 'pergunta': 'Qual a ordem?'})]
a = aula.Aula()
for nome, args in exemplos:
    try:
        a.executar(nome, args); print('ok   ', nome)
    except Exception as erro:
        print('FALHA', nome, str(erro)[:300])
antes = a.texto(a.slides)
try:
    a.executar('adicionar_quiz', {'pergunta': 'x', 'opcoes': ['só uma'], 'indiceCorreto': 5}); print('FALHA: aceitou quiz inválido')
except Exception as erro:
    assert a.texto(a.slides) == antes; print('ok    quiz inválido recusado:', str(erro)[:120])
