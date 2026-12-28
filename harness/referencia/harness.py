"""Teste: um modelo local (Ollama) cria um slide de BFS; o nuwell.py confere e devolve o erro para o modelo corrigir."""
import importlib.util, json, sys, time, urllib.request
from collections import deque
from pathlib import Path

NUWELL = Path(__file__).parent / 'nuwell.py'
AQUI = Path(__file__).parent
sys.dont_write_bytecode = True
spec = importlib.util.spec_from_file_location('nuwell', NUWELL)
nuwell = importlib.util.module_from_spec(spec)
spec.loader.exec_module(nuwell)

import os
import subprocess
MODELO = os.environ.get('MODELO', 'qwen3:8b')
PEDIDO = 'Crie um slide sobre busca em largura com um grafo de 8 vértices.'
MAX_VOLTAS = 4

FERRAMENTA = {'type': 'function', 'function': {
    'name': 'criar_slide_grafo',
    'description': 'Cria um slide com um grafo e uma atividade em que o aluno toca nos vértices na ordem da busca em largura.',
    'parameters': {'type': 'object', 'required': ['titulo', 'vertices', 'arestas', 'origem', 'destino', 'pergunta'], 'properties': {
        'titulo': {'type': 'string'},
        'vertices': {'type': 'array', 'items': {'type': 'string'}, 'description': 'Nomes curtos, como A, B, C.'},
        'arestas': {'type': 'array', 'items': {'type': 'string'}, 'description': 'Uma aresta por item, no formato "A-B".'},
        'origem': {'type': 'string'}, 'destino': {'type': 'string'},
        'pergunta': {'type': 'string', 'description': 'Pergunta para os alunos, em português.'}}}}}


def montar(a):
    """Converte os argumentos do modelo em um deck. Levanta ValueError com a mensagem que volta para o modelo."""
    vertices = a.get('vertices') or []
    if len(vertices) != 8 or len(set(vertices)) != 8:
        raise ValueError('São necessários exatamente 8 vértices diferentes; vieram %d.' % len(set(vertices)))
    arestas, viz = [], {v: [] for v in vertices}
    for item in a.get('arestas') or []:
        de, _, para = str(item).partition('-')
        de, para = de.strip(), para.strip()
        if de not in viz or para not in viz or de == para:
            raise ValueError('Aresta inválida: %r. Use "A-B" com vértices que existem.' % item)
        if para not in viz[de]:
            viz[de].append(para); viz[para].append(de); arestas.append({'de': de, 'para': para, 'peso': 1})
    origem, destino = a.get('origem'), a.get('destino')
    if origem not in viz or destino not in viz:
        raise ValueError('Origem e destino precisam ser vértices do grafo.')
    ordem, fila, nivel = [origem], deque([origem]), {origem: 0}
    while fila:
        u = fila.popleft()
        for v in viz[u]:
            if v not in nivel:
                nivel[v] = nivel[u] + 1; ordem.append(v); fila.append(v)
    if len(nivel) != 8:
        raise ValueError('O grafo precisa ser conexo. Sem ligação com a origem: %s.' % ', '.join(v for v in vertices if v not in nivel))
    # O harness posiciona os vértices por nível: o modelo não precisa acertar coordenadas.
    por_nivel = {}
    for v in ordem:
        por_nivel.setdefault(nivel[v], []).append(v)
    pontos = [{'id': v, 'x': n * 3 - 6, 'y': (len(g) - 1) * 1.5 - i * 3, 'z': 0} for n, g in por_nivel.items() for i, v in enumerate(g)]
    registros = [
        {'f': 'nuwell/deck/1', 'v': 3, 't': a['titulo']},
        {'i': 's0000001', 'T': 'slide', 'd': {'categoria': 'Grafos', 'rodape': ''}, 'g': {'base': 'coluna', 'areas': [['r'], ['s']], 'linhas': [3, 2], 'colunas': [1], 'rolagem': True}},
        {'i': 'r', 'T': 'grafos', 'd': {'titulo': a['titulo'][:60], 'dirigido': False, 'pesos': False, 'origem': origem, 'destino': destino, 'vertices': pontos, 'arestas': arestas}},
        {'i': 's', 'T': 'atividade', 'd': {'modalidade': 'sequencia-grafo', 'pergunta': a['pergunta'], 'referencias': ['r'], 'gabarito': ordem[:ordem.index(destino) + 1]}},
    ]
    texto = '\n'.join(json.dumps(r, ensure_ascii=False) for r in registros) + '\n'
    nuwell.validar_offline(texto)
    return texto


def chat(mensagens):
    corpo = {'model': MODELO, 'messages': mensagens, 'tools': [FERRAMENTA], 'stream': False, 'think': False, 'options': {'num_ctx': 4096, 'temperature': 0.7}}
    pedido = urllib.request.Request('http://127.0.0.1:11434/api/chat', json.dumps(corpo).encode(), {'Content-Type': 'application/json'})
    with urllib.request.urlopen(pedido, timeout=600) as resposta:
        return json.load(resposta)


def rodar(n):
    mensagens = [{'role': 'system', 'content': 'Você ajuda professores a montar slides. Use a ferramenta para criar o slide. Escreva em português do Brasil.'},
                 {'role': 'user', 'content': PEDIDO}]
    inicio, erros = time.time(), []
    for volta in range(1, MAX_VOLTAS + 1):
        msg = chat(mensagens)['message']
        mensagens.append(msg)
        chamadas = msg.get('tool_calls') or []
        if not chamadas:
            erros.append('não chamou a ferramenta')
            mensagens.append({'role': 'user', 'content': 'Chame a ferramenta criar_slide_grafo.'})
            continue
        args = chamadas[0]['function']['arguments']
        try:
            texto = montar(args)
        except Exception as erro:  # qualquer erro volta para o modelo corrigir
            erros.append(str(erro))
            mensagens.append({'role': 'tool', 'tool_name': 'criar_slide_grafo', 'content': 'Erro: %s' % erro})
            continue
        (AQUI / ('deck-%s-%d.ndjson' % (MODELO.replace(':', '-'), n))).write_text(texto, encoding='utf-8')
        return {'ok': True, 'voltas': volta, 'segundos': round(time.time() - inicio, 1), 'erros': erros, 'args': args}
    return {'ok': False, 'voltas': MAX_VOLTAS, 'segundos': round(time.time() - inicio, 1), 'erros': erros}


if __name__ == '__main__':
    for n in range(1, int(sys.argv[1]) + 1):
        resultado = rodar(n)
        # Onde o modelo está rodando (quanto coube na placa de vídeo) e quanta memória ela usa.
        resultado['ollama_ps'] = subprocess.run(['ollama', 'ps'], capture_output=True, text=True).stdout.strip().split('\n')[1:]
        resultado['gpu_mib'] = subprocess.run(['nvidia-smi', '--query-gpu=memory.used', '--format=csv,noheader'], capture_output=True, text=True).stdout.strip()
        print(json.dumps(resultado, ensure_ascii=False), flush=True)
