"""Simulação de busca em grafo, uma página por passo -> o passo a passo nativo do bloco de grafos.

O professor redesenha o mesmo grafo e só muda as cores. Aqui se descobre o algoritmo, a origem e a ordem
da visita; as páginas só são trocadas se o algoritmo do site visitar os vértices na mesma ordem."""
import re
from collections import Counter

MINIMO = 4  # menos páginas que isso não é uma simulação
_NOMES = (('DFS', r'dfs|depth.first|em\s+profundidade'), ('BFS', r'bfs|breadth.first|em\s+largura'),
          ('Dijkstra', r'dijkstra'))
_CHAMADA = re.compile(r'^(\w+)\s*\(')


def _grafo(p):
    achados = [g for g in p['nativos'] if g['tipo'] == 'grafos']
    # A tabelinha da fila ou da pilha acompanha a simulação; o bloco animado já mostra esse estado.
    return achados[0] if len(achados) == 1 and all(g['tipo'] in ('grafos', 'tabela') for g in p['nativos']) else None


def _prosa(p):
    """Página com explicação não é só um passo: ela continua sendo um slide."""
    return any(len(re.findall(r'[^\W\d_]{3,}', l['texto'])) >= 4 for l in p['linhas'][1:])


def _mesmo(a, b):
    va, vb = ({v['id']: v for v in g['dados']['vertices']} for g in (a, b))
    arcos = lambda g: {(x['de'], x['para']) for x in g['dados']['arestas']}
    return va.keys() == vb.keys() and arcos(a) == arcos(b) and all(
        abs(va[i]['x'] - vb[i]['x']) < .6 and abs(va[i]['y'] - vb[i]['y']) < .6 for i in va)


def _titulo(p):
    return p['linhas'][0]['texto'].strip() if p['linhas'] else ''


def _seguidas(paginas):
    """Trechos de páginas com o mesmo grafo. O desenho voltar às cores do começo é outra simulação."""
    trechos, atual = [], []
    for p in paginas:
        g = None if p['escaneada'] or _prosa(p) else _grafo(p)
        if g and atual:
            antes, inicio = _grafo(atual[-1]), _grafo(atual[0])
            titulos = _titulo(p), _titulo(atual[-1])
            if _mesmo(inicio, g) and (titulos[0] == titulos[1] or all(map(_CHAMADA.match, titulos))) \
                    and not (g['cheios'] == inicio['cheios'] != antes['cheios']):
                atual.append(p)
                continue
        trechos.append(atual)
        atual = [p] if g else []
    return [t for t in trechos + [atual] if len(t) >= MINIMO]


def _algoritmo(paginas, trecho):
    """O nome está no título da simulação ou na última página que falou de algum algoritmo."""
    i = next(i for i, p in enumerate(paginas) if p is trecho[0])
    for texto in [' '.join(map(_titulo, trecho))] + [p['texto'] for p in paginas[max(i - 12, 0):i][::-1]]:
        vezes = Counter({nome: len(re.findall(padrao, texto, re.I)) for nome, padrao in _NOMES})
        (nome, n), (_, segundo) = vezes.most_common(2)
        if n > segundo:
            return nome
    return None


def _ordem(trecho, algoritmo):
    """A ordem em que os vértices mudam de cor, um de cada vez."""
    entrou, fechou = {}, {}
    for i, (a, b) in enumerate(zip(trecho, trecho[1:])):
        antes, depois = _grafo(a)['cheios'], _grafo(b)['cheios']
        mudou = [v for v in depois if depois[v] != antes[v]]
        if len(mudou) > 2:  # todos pintados de uma vez: só a preparação
            continue
        for v in mudou:
            entrou.setdefault(v, i)
            fechou[v] = i
    vez = fechou if algoritmo == 'Dijkstra' else entrou
    if len(set(vez.values())) < len(vez):
        return []
    return sorted(vez, key=vez.get)


def percorrer(dados):
    """A mesma visita do site (`src/lib/grafos/algoritmos.ts`) quando não há destino."""
    viz = {v['id']: [] for v in dados['vertices']}
    for a in dados['arestas']:
        viz[a['de']].append((a['para'], a['peso']))
        if not dados['dirigido']:
            viz[a['para']].append((a['de'], a['peso']))
    origem, visitados = dados['origem'], []
    if dados['algoritmo'] == 'DFS':
        def fundo(v):
            visitados.append(v)
            for u, _ in viz[v]:
                if u not in visitados:
                    fundo(u)
        fundo(origem)
        return visitados
    pesado = dados['algoritmo'] == 'Dijkstra'
    dist, fila = {origem: 0}, [origem]
    while fila:
        if pesado:
            fila.sort(key=dist.get)
        v = fila.pop(0)
        visitados.append(v)
        for u, peso in viz[v]:
            nova = dist[v] + (peso if pesado else 1)
            if u not in visitados and nova < dist.get(u, float('inf')):
                dist[u] = nova
                if u not in fila:
                    fila.append(u)
    return visitados


def _pesos(trecho):
    """O peso lido na maioria das páginas: a distância escrita junto de um nó às vezes parece um."""
    votos = {}
    for p in trecho:
        g = _grafo(p)
        if g['dados']['pesos']:
            for a in g['dados']['arestas']:
                votos.setdefault((a['de'], a['para']), Counter())[a['peso']] += 1
    return {par: v.most_common(1)[0][0] for par, v in votos.items()}


def _simulacao(paginas, trecho):
    algoritmo = _algoritmo(paginas, trecho)
    ordem = _ordem(trecho, algoritmo) if algoritmo else []
    if len(ordem) < 2:
        return None
    base = _grafo(trecho[0])['dados']
    pesos = _pesos(trecho) if algoritmo == 'Dijkstra' else {}
    if algoritmo == 'Dijkstra' and (not pesos or min(pesos.values()) < 0):
        return None
    vez = {v: i for i, v in enumerate(ordem)}
    # O site visita os vizinhos na ordem das arestas; a do professor é a das páginas.
    arestas = sorted(({**a, 'peso': pesos.get((a['de'], a['para']), a['peso'])} for a in base['arestas']),
                     key=lambda a: (vez.get(a['de'], 99), vez.get(a['para'], 99)))
    normal = Counter(v['tamanho'] for v in base['vertices']).most_common(1)[0][0]
    dados = {**base, 'vertices': [{**v, 'tamanho': normal} for v in base['vertices']], 'arestas': arestas,
             'pesos': bool(pesos), 'algoritmo': algoritmo, 'origem': ordem[0], 'destino': '', 'porEtapas': True,
             'modoInicial': 'demonstrar'}
    if percorrer(dados) != ordem:
        return None
    return {'titulo': _titulo(trecho[0]), 'dados': dados, 'paginas': (trecho[0]['n'], trecho[-1]['n'])}


def marcar(paginas):
    """Põe em `passos`, nas páginas de cada simulação, o grafo animado que as substitui."""
    for trecho in _seguidas(paginas):
        s = _simulacao(paginas, trecho)
        if s:
            for p in trecho:
                p['passos'] = s
