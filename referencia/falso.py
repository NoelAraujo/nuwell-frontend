"""Modelo falso: responde sem ferramenta, depois com um grafo desconexo, depois certo. Confere o ciclo de correção."""
import harness
bom = {'titulo': 'Busca em largura', 'vertices': list('ABCDEFGH'), 'arestas': ['A-B','A-C','B-D','D-E','E-F','E-H','C-G','G-H'], 'origem': 'A', 'destino': 'H', 'pergunta': 'Em que ordem a busca visita os vértices?'}
chamada = lambda a: {'message': {'role': 'assistant', 'tool_calls': [{'function': {'name': 'criar_slide_grafo', 'arguments': a}}]}}
fila = [{'message': {'role': 'assistant', 'content': 'Claro!'}}, chamada({**bom, 'arestas': ['A-B']}), chamada(bom)]
harness.chat = lambda mensagens: fila.pop(0)
harness.MODELO = 'falso'
r = harness.rodar(1)
assert r['ok'] and r['voltas'] == 3 and len(r['erros']) == 2 and 'conexo' in r['erros'][1], r
print('ciclo de correção ok:', r['erros'])
