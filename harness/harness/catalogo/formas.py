"""Opções dos blocos relógio, fundo animado (dinamico) e diagrama de formas."""
from ..blocos import RAMOS


def _op(bloco, nome, rotulo, onde, caminho, tipo, sinonimos, exemplos, **extra):
    return dict(id='bloco.%s.%s' % (bloco, nome), rotulo=rotulo, onde=onde, escopo='bloco', bloco=bloco,
                caminho=caminho, tipo=tipo, sinonimos=sinonimos, exemplos=exemplos, **extra)


def _relogio(nome, rotulo, caminho, tipo, sinonimos, exemplos, **extra):
    return _op('relogio', nome, rotulo, 'Estúdio do bloco › Relógio', caminho, tipo, sinonimos, exemplos, **extra)


def _dinamico(nome, rotulo, aba, caminho, tipo, sinonimos, exemplos, **extra):
    return _op('dinamico', nome, rotulo, 'Estúdio do bloco › Fundo dinâmico › %s' % aba, caminho, tipo,
               sinonimos, exemplos, **extra)


def _formas(nome, rotulo, caminho, tipo, sinonimos, exemplos, **extra):
    return _op('formas', nome, rotulo, 'Estúdio do bloco › Formas › Cena', caminho, tipo, sinonimos, exemplos, **extra)


def _do_fundo(*inicios):
    """"cor do texto" -> "... do fundo animado", "... do fundo dinamico"."""
    return ['%s do %s' % (i, f) for i in inicios for f in ('fundo animado', 'fundo dinamico', 'bloco de fundo')]


# Nome na tela (sem acento) -> estilo gravado.
_ESTILOS = {
    'malha': 'malha', 'aurora': 'aurora', 'conico': 'conico',
    'insetos polinizadores': 'polinizadores', 'polinizadores': 'polinizadores', 'borboletas': 'borboletas',
    'celulas ao microscopio': 'celulas', 'celulas': 'celulas', 'helice de dna': 'dna', 'dna': 'dna',
    'rede de neuronios': 'neuronios', 'neuronios': 'neuronios', 'cardume de peixes': 'cardume',
    'cardume': 'cardume', 'peixes': 'cardume', 'agua e reflexos': 'agua', 'agua': 'agua', 'plancton': 'plancton',
    'aguas-vivas': 'aguas-vivas', 'aguas vivas': 'aguas-vivas', 'correntes oceanicas': 'correntes',
    'constelacoes': 'estrelas', 'estrelas': 'estrelas', 'orbitas planetarias': 'orbitas', 'orbitas': 'orbitas',
    'malha do espaco-tempo': 'espaco-tempo', 'espaco-tempo': 'espaco-tempo', 'espaco tempo': 'espaco-tempo',
    'ondas gravitacionais': 'ondas-gravitacionais', 'pulsar': 'pulsar', 'moleculas': 'moleculas',
    'rede cristalina': 'cristal', 'cristal': 'cristal', 'campo magnetico': 'magnetismo',
    'magnetismo': 'magnetismo', 'interferencia de ondas': 'interferencia', 'interferencia': 'interferencia',
    'difusao de particulas': 'difusao', 'difusao': 'difusao', 'plano cartesiano': 'cartesiano',
    'campo vetorial': 'vetores', 'vetores': 'vetores', 'grafo de conexoes': 'grafo', 'grafo': 'grafo',
    'tesselacao geometrica': 'tesselacao', 'tesselacao': 'tesselacao', 'fluxo de bits': 'bits', 'bits': 'bits',
    'curvas de nivel': 'topografia', 'topografia': 'topografia', 'vento e isobaras': 'vento', 'vento': 'vento',
    'chuva': 'chuva', 'placas tectonicas': 'tectonica', 'tectonica': 'tectonica', 'ciclo da agua': 'ciclo-agua',
    'partitura': 'partitura', 'ondas sonoras': 'ondas-sonoras', 'percussao': 'percussao',
    'cordas vibrantes': 'cordas-vibrantes', 'teclas de piano': 'piano', 'piano': 'piano',
    'redes sociais': 'redes-sociais', 'fluxos urbanos': 'fluxos-urbanos', 'migracoes': 'migracoes',
    'assembleia': 'assembleia', 'diversidade': 'diversidade-social', 'pontos de costura': 'pontos-costura',
    'trama de tecido': 'trama-tecido', 'moldes de costura': 'moldes-costura', 'linhas e agulhas': 'linhas-agulhas',
    'bordado': 'bordado', 'pinceladas': 'pinceladas', 'aquarela': 'aquarela',
    'mistura de pigmentos': 'mistura-pigmentos', 'pontilhismo': 'pontilhismo', 'atelie': 'tela-pintura',
    'escultura': 'escultura', 'mosaico': 'mosaico', 'composicao abstrata': 'composicao-abstrata',
    'gravura': 'gravura', 'origami': 'origami',
}

_ZODIACO = ['aries', 'touro', 'gemeos', 'cancer', 'leao', 'virgem', 'libra', 'escorpiao', 'sagitario',
            'capricornio', 'aquario', 'peixes']
_OUTRAS = {'ursa menor': 'menor', 'pegaso': 'pegaso', 'andromeda': 'andromeda', 'centauro': 'centauro',
           'cao maior': 'cao', 'aguia': 'aguia', 'orion': 'orion', 'cassiopeia': 'cassiopeia',
           'cruzeiro do sul': 'cruzeiro', 'ursa maior': 'ursa', 'lira': 'lira', 'cisne': 'cisne'}
_CONSTELACOES = dict({nome: [nome] for nome in _ZODIACO}, **{nome: [i] for nome, i in _OUTRAS.items()})
_CONSTELACOES.update({'zodiaco': _ZODIACO, 'todas': _ZODIACO + list(_OUTRAS.values()), 'nenhuma': []})

_CORES_TEXTO = {'branco': '#ffffff', 'branca': '#ffffff', 'preto': '#000000', 'preta': '#000000',
                'cinza': '#94a3b8', 'vermelho': '#ef4444', 'laranja': '#f97316', 'amarelo': '#facc15',
                'verde': '#22c55e', 'turquesa': '#14b8a6', 'ciano': '#22d3ee', 'azul': '#3b82f6',
                'roxo': '#8b5cf6', 'rosa': '#f472b6', 'vermelha': '#ef4444', 'amarela': '#facc15', 'roxa': '#8b5cf6'}

OPCOES = [
    # --- relógio ---
    _relogio('modo', 'modo do bloco de relógio', 'dados.modo', 'escolha',
             ['modo do relogio', 'modo do bloco de relogio', 'modo do cronometro', 'modo do bloco de cronometro'],
             [('Mude o modo do bloco de relógio para hora atual.', 'relogio'),
              ('Troque o modo do bloco de cronômetro para contagem regressiva.', 'cronometro')],
             valores={'cronometro': 'cronometro', 'contagem regressiva': 'cronometro', 'regressivo': 'cronometro',
                      'hora atual': 'relogio', 'hora certa': 'relogio', 'relogio ao vivo': 'relogio'}),
    _relogio('titulo', 'título do bloco de relógio', 'dados.titulo', 'texto',
             ['titulo do cronometro', 'titulo do bloco de cronometro', 'titulo do bloco de relogio',
              'rotulo do bloco de cronometro', 'rotulo do bloco de relogio'],
             [('Mude o título do bloco de cronômetro para Intervalo.', 'Intervalo')]),
    _relogio('duracaoSegundos', 'duração do cronômetro do bloco, em segundos', 'dados.duracaoSegundos', 'numero',
             ['duracao em segundos do cronometro', 'duracao em segundos do bloco de cronometro',
              'tempo em segundos do cronometro', 'tempo em segundos do bloco de cronometro',
              'bloco de cronometro em segundos'],
             [('Coloque o tempo em segundos do bloco de cronômetro para 90.', 90),
              ('Aumente o tempo em segundos do bloco de cronômetro.', ('relativo', 60))],
             minimo=1, maximo=86400, passo=60, padrao=300,
             tambem={'dados.modo': 'cronometro'}),
    _relogio('mostrarSegundos', 'segundos no mostrador', 'dados.mostrarSegundos', 'liga',
             ['segundos no bloco de relogio', 'segundos do bloco de relogio', 'segundos no bloco de cronometro',
              'segundos do bloco de cronometro', 'mostrador de segundos'],
             [('Esconda os segundos do bloco de cronômetro.', False),
              ('Mostre os segundos no bloco de relógio.', True)]),
    _relogio('mostrarData', 'data no relógio', 'dados.mostrarData', 'liga',
             ['data no relogio', 'data do relogio', 'data no bloco de relogio', 'data do bloco de relogio'],
             [('Mostre a data no bloco de relógio.', True), ('Esconda a data do bloco de relógio.', False)],
             tambem={'dados.modo': 'relogio'}),
    _relogio('formato12h', 'formato de hora do relógio', 'dados.formato12h', 'escolha',
             ['formato do relogio', 'formato do bloco de relogio', 'formato de hora', 'formato da hora'],
             [('Mude o formato do bloco de relógio para 12 horas.', True),
              ('Use o formato de hora de 24h no bloco de relógio.', False)],
             valores={'12 horas': True, '12h': True, 'am/pm': True, '24 horas': False, '24h': False},
             tambem={'dados.modo': 'relogio'}),

    # --- fundo animado: estilo ---
    _dinamico('estilo', 'estilo do fundo animado', 'Estilo', 'dados.estilo', 'escolha',
              ['estilo do fundo', 'desenho do fundo animado', *_do_fundo('estilo')],
              [('Mude o estilo do fundo animado para borboletas.', 'borboletas'),
               ('Troque o estilo do fundo dinâmico para curvas de nível.', 'topografia')],
              valores=_ESTILOS),
    _dinamico('paleta', 'paleta de cores do fundo animado', 'Estilo', 'dados.paleta', 'escolha',
              ['paleta do fundo', *_do_fundo('paleta', 'paleta de cores')],
              [('Mude a paleta do fundo animado para oceano.', 'oceano')],
              valores={'aurora': 'aurora', 'entardecer': 'entardecer', 'oceano': 'oceano', 'papel': 'papel',
                       'grafite': 'grafite', 'pleiades': 'pleiades', 'caranguejo': 'crab', 'crab': 'crab',
                       'pilares': 'pillars', 'pillars': 'pillars'},
              # paleta nomeada não grava cores, e escolher uma volta o texto ao automático (como no editor)
              tambem={'dados.cores': None, 'dados.corTexto': None}),
    _dinamico('voo', 'variante das constelações', 'Estilo', 'dados.voo', 'escolha',
              ['variante do ceu', 'variante das constelacoes', 'tipo de voo', *_do_fundo('variante')],
              [('Mude o tipo de voo para carta celeste.', 'atlas'),
               ('Troque a variante do céu para voo com rastros.', 'rastros')],
              valores={'voo suave': 'tracos', 'carta celeste': 'atlas', 'rastros': 'rastros'},
              tambem={'dados.estilo': 'estrelas'}),
    _dinamico('constelacoes', 'constelações visíveis', 'Estilo › Constelações', 'dados.constelacoes', 'escolha',
              ['constelacoes do fundo', 'constelacao do fundo', 'constelacoes do ceu', 'constelacao do ceu',
               'constelacoes visiveis', 'constelacao visivel'],
              [('Deixe a constelação visível só em Órion.', ['orion']),
               ('Coloque as constelações do céu no zodíaco.', _ZODIACO)],
              valores=_CONSTELACOES,
              # a lista só vale numa variante de voo
              tambem={'dados.estilo': 'estrelas', 'dados.voo': 'atlas'}),
    _dinamico('fotoCeleste', 'foto celeste de fundo', 'Estilo', 'dados.fotoCeleste', 'escolha',
              ['foto celeste', 'foto de fundo das constelacoes', 'foto da nasa no fundo', *_do_fundo('foto')],
              [('Coloque a foto celeste dos pilares.', 'pillars')],
              valores={'pleiades': 'pleiades', 'caranguejo': 'crab', 'crab': 'crab', 'pilares': 'pillars',
                       'pillars': 'pillars'},
              tambem={'dados.estilo': 'estrelas'}),

    # --- fundo animado: movimento ---
    _dinamico('animacao', 'movimento do fundo', 'Movimento', 'dados.animacao', 'liga',
              ['animacao do fundo', 'movimento do fundo', *_do_fundo('animacao', 'movimento')],
              [('Desligue a animação do fundo.', False), ('Ative o movimento do fundo dinâmico.', True)]),
    _dinamico('animarSemFoco', 'movimento contínuo do fundo', 'Movimento', 'dados.animarSemFoco', 'liga',
              ['animacao continua', 'movimento continuo do fundo', 'animacao continua do fundo animado',
               'movimento continuo do fundo animado'],
              [('Desligue a animação contínua do fundo.', False), ('Ative a animação contínua.', True)]),
    _dinamico('velocidade', 'velocidade do fundo', 'Movimento', 'dados.velocidade', 'numero',
              ['velocidade do fundo', 'velocidade da animacao do fundo', *_do_fundo('velocidade')],
              [('Mude a velocidade do fundo para 2.', 2),
               ('Diminua a velocidade do fundo animado.', ('relativo', -0.2))],
              minimo=0.2, maximo=3, passo=0.2, padrao=1),
    _dinamico('suavidade', 'suavidade do fundo', 'Movimento', 'dados.suavidade', 'numero',
              ['suavidade do fundo', 'desfoque do fundo animado', 'desfoque do fundo dinamico',
               *_do_fundo('suavidade')],
              [('Aumente a suavidade do fundo.', ('relativo', 1))],
              minimo=2, maximo=18, passo=1, padrao=9),
    _dinamico('grao', 'granulação do fundo', 'Movimento', 'dados.grao', 'numero',
              ['granulacao do fundo', 'grao do fundo', 'ruido do fundo', *_do_fundo('granulacao', 'grao')],
              [('Mude a granulação do fundo para 0,2.', 0.2)],
              minimo=0, maximo=0.4, passo=0.05, padrao=0.12),

    # --- fundo animado: texto ---
    # título e subtítulo (texto) antes das chaves de visibilidade, que repetem os mesmos nomes
    _dinamico('titulo', 'título do fundo animado', 'Texto', 'dados.titulo', 'texto',
              _do_fundo('titulo'),
              [('Mude o título do fundo animado para Boas-vindas.', 'Boas-vindas')]),
    _dinamico('subtitulo', 'subtítulo do fundo animado', 'Texto', 'dados.subtitulo', 'texto',
              _do_fundo('subtitulo'),
              [('Mude o subtítulo do fundo animado para Aula de hoje.', 'Aula de hoje')]),
    _dinamico('tituloVisivel', 'título visível no fundo animado', 'Texto', 'dados.tituloVisivel', 'liga',
              _do_fundo('titulo'),
              [('Esconda o título do fundo animado.', False)]),
    _dinamico('subtituloVisivel', 'subtítulo visível no fundo animado', 'Texto', 'dados.subtituloVisivel', 'liga',
              _do_fundo('subtitulo'),
              [('Esconda o subtítulo do fundo dinâmico.', False)]),
    _dinamico('escalaTitulo', 'tamanho do título do fundo animado', 'Texto', 'dados.escalaTitulo', 'numero',
              _do_fundo('tamanho do titulo', 'escala do titulo'),
              [('Aumente o tamanho do título do fundo animado.', ('relativo', 0.1))],
              minimo=0.5, maximo=3, passo=0.1, padrao=1),
    _dinamico('escalaSubtitulo', 'tamanho do subtítulo do fundo animado', 'Texto', 'dados.escalaSubtitulo', 'numero',
              _do_fundo('tamanho do subtitulo', 'escala do subtitulo'),
              [('Mude o tamanho do subtítulo do fundo animado para 1,5.', 1.5)],
              minimo=0.5, maximo=3, passo=0.1, padrao=1),
    _dinamico('alinhamento', 'alinhamento do texto do fundo animado', 'Texto', 'dados.alinhamento', 'escolha',
              ['alinhamento do fundo animado', *_do_fundo('alinhamento', 'alinhamento do texto', 'texto')],
              [('Mude o alinhamento do texto do fundo animado para o centro.', 'centro'),
               ('Mude o alinhamento do texto do fundo animado para a direita.', 'direita')],
              valores={'esquerda': 'esquerda', 'centro': 'centro', 'centralizado': 'centro', 'meio': 'centro',
                       'direita': 'direita'}),
    _dinamico('alinhamentoVertical', 'alinhamento vertical do texto do fundo animado', 'Texto',
              'dados.alinhamentoVertical', 'escolha',
              ['posicao vertical do texto do fundo animado',
               *_do_fundo('alinhamento vertical', 'alinhamento vertical do texto', 'texto')],
              [('Mude o alinhamento vertical do texto do fundo animado para o topo.', 'topo'),
               ('Coloque o texto do fundo animado embaixo.', 'base')],
              valores={'topo': 'topo', 'em cima': 'topo', 'base': 'base', 'embaixo': 'base'}),
    _dinamico('corTexto', 'cor do texto do fundo animado', 'Texto › Cor e contraste', 'dados.corTexto', 'escolha',
              _do_fundo('cor do texto', 'cor do titulo', 'cor da letra'),
              [('Mude a cor do texto do fundo animado para amarelo.', '#facc15')],
              valores=_CORES_TEXTO),

    # --- fundo animado: tela ---
    _dinamico('tela.modo', 'modo de tela do fundo animado', 'Tela', 'dados.tela.modo', 'escolha',
              ['modo de tela do fundo', 'deixe o fundo animado', 'deixe o fundo dinamico', *_do_fundo('modo de tela')],
              [('Deixe o fundo animado em tela cheia.', 'sangria'),
               ('Mude o modo de tela do fundo para grade.', 'grade')],
              valores={'tela cheia': 'sangria', 'sangria': 'sangria', 'grade': 'grade'}),
    _dinamico('tela.rotulos', 'rótulos do slide sobre o fundo em tela cheia', 'Tela', 'dados.tela.rotulos', 'liga',
              ['rotulos no bloco de fundo animado', 'rotulos do bloco de fundo animado',
               'rotulos no bloco de fundo dinamico', 'rotulos do bloco de fundo dinamico',
               'rotulos no bloco de fundo'],
              [('Mostre os rótulos no bloco de fundo animado.', True)]),

    # --- formas ---
    _formas('fundo', 'fundo do diagrama de formas', 'dados.fundo', 'escolha',
            ['fundo do diagrama de formas', 'fundo das formas', 'fundo do bloco de formas'],
            [('Mude o fundo do diagrama de formas para escuro.', 'escuro')],
            valores={'transparente': 'transparente', 'claro': 'claro', 'escuro': 'escuro'}),
    _formas('misturar', 'mistura de cores nas interseções', 'dados.misturar', 'liga',
            ['mistura de cores', 'misturar cores', 'misturar as cores das formas', 'mistura de cores das formas'],
            [('Desative a mistura de cores das formas.', False)]),
    _formas('duracao', 'duração da transição das formas, em milissegundos', 'dados.duracao', 'numero',
            ['duracao da transicao das formas', 'duracao da transicao do diagrama de formas',
             'duracao da animacao das formas'],
            [('Mude a duração da transição das formas para 1500.', 1500)],
            minimo=100, maximo=5000, passo=100, padrao=900),
    _formas('passos', 'número de passos do diagrama de formas', 'dados.passos', 'numero',
            ['passos das formas', 'passos do diagrama de formas', 'passos do bloco de formas'],
            [('Mude o número de passos do diagrama de formas para 4.', 4)],
            minimo=1, maximo=60, passo=1, padrao=1),
]


def _aceitas(opcoes):
    """O vendor/deck.schema.json pode estar atrás do site: só oferece o que o validador grava.

    Campos e valores novos do fundo animado aparecem sozinhos quando o esquema for atualizado.
    """
    saida = []
    for o in opcoes:
        campos = RAMOS[o['bloco']]['properties']['d']['properties']
        usados = [o['caminho'], *o.get('tambem', {})]
        if any(c.split('.')[1] not in campos for c in usados):
            continue
        aceitos = campos[o['caminho'].split('.')[1]].get('enum')
        if aceitos and o['tipo'] == 'escolha':
            o = dict(o, valores={p: v for p, v in o['valores'].items() if v in aceitos})
            o['exemplos'] = [(f, v) for f, v in o['exemplos'] if v in aceitos]
        saida.append(o)
    return saida


OPCOES = _aceitas(OPCOES)
