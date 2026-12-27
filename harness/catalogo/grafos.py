"""Opções do bloco de grafos (estúdio: Construir, Explorar, Demonstrar e Aparência)."""

_EXPLORAR = 'Estúdio de grafos › Explorar'
_DEMONSTRAR = 'Estúdio de grafos › Demonstrar'
_CONSTRUIR = 'Estúdio de grafos › Construir'
_APARENCIA = 'Estúdio de grafos › Aparência'

_ALGORITMOS = {'bfs': 'BFS', 'busca em largura': 'BFS', 'dfs': 'DFS', 'busca em profundidade': 'DFS',
               'dijkstra': 'Dijkstra', 'prim': 'Prim', 'kruskal': 'Kruskal', 'propagacao': 'Propagação'}
# 'tema' e 'padrao' apagam a cor do bloco (botão "Usar do tema").
_CORES = {'branco': '#ffffff', 'preto': '#000000', 'cinza': '#64748b', 'azul': '#2563eb', 'verde': '#16a34a',
          'vermelho': '#dc2626', 'vermelha': '#dc2626', 'amarelo': '#facc15', 'amarela': '#facc15',
          'laranja': '#ea580c', 'roxo': '#7c3aed', 'roxa': '#7c3aed', 'rosa': '#db2777',
          'turquesa': '#0d9488', 'tema': '', 'padrao': ''}
_CORES.update({'branca': '#ffffff', 'preta': '#000000'})


def _o(nome, rotulo, onde, caminho, tipo, sinonimos, exemplos, **mais):
    return dict({'id': 'grafos.' + nome, 'rotulo': rotulo, 'onde': onde, 'escopo': 'bloco', 'bloco': 'grafos',
                 'caminho': caminho, 'tipo': tipo, 'sinonimos': sinonimos, 'exemplos': exemplos}, **mais)


def _numero(nome, rotulo, onde, caminho, sinonimos, exemplos, minimo, maximo, passo, padrao, **mais):
    return _o(nome, rotulo, onde, caminho, 'numero', sinonimos, exemplos,
              minimo=minimo, maximo=maximo, passo=passo, padrao=padrao, **mais)


def _cor(nome, rotulo, caminho, sinonimos, exemplos):
    return _o(nome, rotulo, _APARENCIA, caminho, 'escolha', sinonimos, exemplos, valores=_CORES)


OPCOES = [
    _o('titulo', 'título do grafo', _CONSTRUIR, 'dados.titulo', 'texto',
       ['titulo do grafo', 'nome do grafo'],
       [('Mude o título do grafo para Rotas e custos.', 'Rotas e custos')]),
    _o('dirigido', 'arestas dirigidas', _CONSTRUIR + ' › Projeção e câmera', 'dados.dirigido', 'liga',
       ['arestas dirigidas', 'arestas direcionadas', 'setas nas arestas', 'setas do grafo', 'direcao das arestas'],
       [('Ative as arestas dirigidas.', True), ('Tire as setas do grafo.', False)]),
    _o('pesos', 'pesos das arestas', _CONSTRUIR + ' › Projeção e câmera', 'dados.pesos', 'liga',
       ['pesos das arestas', 'pesos nas arestas', 'pesos do grafo', 'custos das arestas'],
       [('Mostre os pesos das arestas.', True), ('Esconda os pesos do grafo.', False)]),
    _o('plano', 'visualização 2D ou 3D do grafo', _CONSTRUIR + ' › Projeção e câmera', 'dados.plano', 'escolha',
       ['plano do grafo', 'projecao do grafo', 'visualizacao do grafo', 'grafo para', 'mostre o grafo em'],
       [('Mude o grafo para 3D.', '3d'), ('Deixe a projeção do grafo em 2D.', '2d')],
       valores={'2d': '2d', '3d': '3d'}),
    _o('layout', 'organização dos vértices', _CONSTRUIR + ' › Organização espacial', 'dados.layout', 'escolha',
       ['layout do grafo', 'organizacao do grafo', 'organize o grafo', 'organize os vertices',
        'disposicao dos vertices'],
       [('Organize o grafo em círculo.', 'circulo'), ('Mude o layout do grafo para níveis.', 'niveis')],
       # valores aceitos pelo harness (_posicionar), que calcula as posições
       valores={'forca': 'forca', 'forcas': 'forca', 'circulo': 'circulo', 'circular': 'circulo', 'grade': 'grade',
                'niveis': 'niveis', 'automatico': 'auto'}),
    _numero('giro', 'giro do grafo', _CONSTRUIR + ' › Projeção e câmera', 'dados.giro',
            ['giro do grafo', 'rotacao do grafo', 'gire o grafo'],
            [('Defina o giro do grafo em 90 graus.', 90)], -180, 180, 15, 25, tambem={'dados.plano': '3d'}),
    _numero('inclinacao', 'inclinação do grafo', _CONSTRUIR + ' › Projeção e câmera', 'dados.inclinacao',
            ['inclinacao do grafo', 'incline o grafo'],
            [('Ajuste a inclinação do grafo para 40.', 40)], -180, 180, 10, 20, tambem={'dados.plano': '3d'}),
    _numero('zoom', 'zoom do grafo', _CONSTRUIR + ' › Projeção e câmera', 'dados.zoom',
            ['zoom do grafo', 'zoom no grafo'],
            [('Coloque o zoom do grafo em 1,5.', 1.5), ('Aumente o zoom do grafo.', ('relativo', 0.2))],
            0.1, 5, 0.2, 1),

    _o('origem', 'vértice de origem', _EXPLORAR + ' › Vizinhança', 'dados.origem', 'texto',
       ['vertice de origem', 'vertice inicial', 'origem do grafo', 'origem da busca'],
       [('Mude o vértice de origem para B.', 'B')]),
    _o('destino', 'vértice de destino', _DEMONSTRAR, 'dados.destino', 'texto',
       ['vertice de destino', 'vertice final', 'destino do grafo', 'destino da busca'],
       [('Defina o destino da busca como C.', 'C')]),
    _numero('profundidade', 'profundidade da vizinhança', _EXPLORAR + ' › Vizinhança', 'dados.profundidade',
            ['profundidade da vizinhanca', 'alcance da vizinhanca', 'profundidade do grafo'],
            [('Defina a profundidade da vizinhança como 2.', 2)], 0, 100, 1, 100),
    _o('profundidade_ilimitada', 'profundidade da vizinhança', _EXPLORAR + ' › Vizinhança', 'dados.profundidade',
       'escolha', ['profundidade da vizinhanca', 'alcance da vizinhanca'],
       [('Deixe o alcance da vizinhança ilimitado.', 100)],
       valores={'ilimitada': 100, 'ilimitado': 100, 'sem limite': 100}),
    _o('ocultar_exterior', 'ocultar vértices fora do alcance', _EXPLORAR + ' › Vizinhança',
       'dados.ocultarExterior', 'liga',
       # "ocultar" já é palavra de desligar: o sinônimo fala de isolar a vizinhança.
       ['isolamento da vizinhanca', 'isolar a vizinhanca', 'vizinhanca isolada'],
       [('Ative o isolamento da vizinhança.', True), ('Desative o isolamento da vizinhança.', False)]),
    _o('mostrar_distancias', 'distâncias nos rótulos dos vértices', _EXPLORAR + ' › Vizinhança',
       'dados.mostrarDistancias', 'liga',
       ['distancias nos rotulos', 'distancias nos vertices', 'distancias no grafo', 'distancias do grafo'],
       [('Mostre as distâncias nos vértices.', True), ('Esconda as distâncias do grafo.', False)]),

    _o('por_etapas', 'avanço por clique na apresentação', _DEMONSTRAR, 'dados.porEtapas', 'liga',
       ['grafo por clique', 'grafo por etapas', 'algoritmo por clique', 'algoritmo por etapas',
        'avanco por clique no grafo', 'avancar o grafo por clique', 'avancar o algoritmo por clique'],
       [('Ative o avanço por clique no grafo.', True), ('Desative o algoritmo por etapas.', False)]),
    _o('algoritmo', 'algoritmo demonstrado', _DEMONSTRAR, 'dados.algoritmo', 'escolha',
       ['algoritmo do grafo', 'algoritmo no grafo', 'algoritmo da demonstracao', 'mude o algoritmo',
        'troque o algoritmo'],
       [('Troque o algoritmo para busca em profundidade.', 'DFS'), ('Use Dijkstra como algoritmo do grafo.', 'Dijkstra')],
       valores=_ALGORITMOS, tambem={'dados.passo': 0}),
    _numero('saltos', 'limite de saltos da propagação', _DEMONSTRAR, 'dados.saltos',
            ['limite de saltos', 'saltos da propagacao'],
            [('Defina o limite de saltos como 3.', 3)], 0, 64, 1, 2, tambem={'dados.passo': 0}),
    _numero('passo', 'passo inicial da demonstração', _DEMONSTRAR, 'dados.passo',
            ['passo inicial', 'passo do grafo', 'passo do algoritmo', 'passo da demonstracao'],
            [('Coloque o passo inicial em 4.', 4)], 0, 10000, 1, 0),
    _numero('velocidade', 'velocidade da reprodução do grafo', _DEMONSTRAR + ' › Velocidade de reprodução',
            'dados.velocidade',
            ['velocidade do grafo', 'velocidade do algoritmo', 'velocidade da reproducao',
             'velocidade de reproducao', 'velocidade da demonstracao'],
            [('Aumente a velocidade do algoritmo.', ('relativo', 200)), ('Velocidade do grafo em 1200.', 1200)],
            150, 1800, 200, 800),

    _cor('cor_fundo', 'cor de fundo do grafo', 'aparencia.corFundo',
         ['cor de fundo do grafo', 'fundo do grafo', 'fundo do bloco de grafo'],
         [('Mude a cor de fundo do grafo para preto.', '#000000'), ('Deixe o fundo do grafo no padrão.', '')]),
    _cor('cor_texto', 'cor do texto e dos rótulos do grafo', 'aparencia.corTexto',
         ['cor do texto do grafo', 'cor das letras do grafo', 'cor dos rotulos do grafo'],
         [('Mude a cor do texto do grafo para azul.', '#2563eb')]),
    _cor('cor_borda', 'cor da borda do grafo', 'aparencia.borda',
         ['cor da borda do grafo', 'borda do grafo'],
         [('Coloque a borda do grafo em verde.', '#16a34a')]),
    _numero('espaco', 'espaço interno do grafo', _APARENCIA, 'aparencia.espaco',
            ['espaco interno do grafo', 'margem interna do grafo', 'respiro do grafo'],
            [('Aumente o espaço interno do grafo.', ('relativo', 0.2)), ('Espaço interno do grafo em 1.', 1)],
            0, 2, 0.2, 0),

    {'id': 'editor.grafos_comparar', 'rotulo': 'comparação de algoritmos', 'onde': _DEMONSTRAR + ' › Comparar algoritmos',
     'escopo': 'editor', 'caminho': 'grafos.comparar', 'tipo': 'liga',
     'sinonimos': ['comparacao de algoritmos do grafo', 'comparador de algoritmos', 'comparacao no grafo'],
     'exemplos': [('Ative o comparador de algoritmos.', True), ('Desligue a comparação no grafo.', False)]},
    {'id': 'editor.grafos_algoritmo_comparar', 'rotulo': 'algoritmo da comparação',
     'onde': _DEMONSTRAR + ' › Comparar algoritmos', 'escopo': 'editor', 'caminho': 'grafos.algoritmoComparar',
     'tipo': 'escolha', 'valores': _ALGORITMOS,
     'sinonimos': ['compare o grafo com', 'comparar o grafo com', 'algoritmo de comparacao', 'compare o algoritmo com'],
     'exemplos': [('Compare o algoritmo com Prim.', 'Prim')]},
]
