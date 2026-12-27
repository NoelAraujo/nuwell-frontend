"""Opções dos blocos tabela, comparacao (antes e depois) e timeline (linha do tempo)."""

_ROTULOS = {'tabela': 'Estúdio da tabela', 'comparacao': 'Estúdio de antes e depois',
            'timeline': 'Estúdio da linha do tempo'}

_CORES = {'azul': '#2563eb', 'azul escuro': '#1e3a8a', 'turquesa': '#0d9488', 'verde': '#16a34a',
          'ambar': '#d97706', 'amarelo': '#ca8a04', 'laranja': '#ea580c', 'vermelho': '#dc2626',
          'vermelha': '#dc2626', 'rosa': '#db2777', 'roxo': '#7c3aed', 'roxa': '#7c3aed',
          'cinza': '#64748b', 'preto': '#111827', 'preta': '#111827'}

_PALETAS = {p: p for p in ('bicolor', 'monochrome', 'viridis', 'gnuplot', 'plasma', 'inferno', 'magma', 'cividis',
                           'jet', 'hot', 'cool', 'rainbow', 'copper', 'ylorrd', 'bluered', 'greens', 'reds',
                           'spectral', 'rdylbu', 'prgn', 'brbg', 'pastel', 'set1', 'paired', 'dark2')}
_PALETAS.update({'bicromatico': 'bicolor', 'bicromatica': 'bicolor', 'monocromatico': 'monochrome',
                 'monocromatica': 'monochrome', 'arco-iris': 'rainbow', 'arco iris': 'rainbow', 'cobre': 'copper',
                 'blue-red': 'bluered', 'azul e vermelho': 'bluered', 'verdes': 'greens', 'vermelhos': 'reds',
                 'roxo e verde': 'prgn', 'marrom e verde': 'brbg', 'set 1': 'set1', 'dark 2': 'dark2'})


def _o(bloco, nome, rotulo, caminho, tipo, sinonimos, exemplos, **extra):
    return dict({'id': '%s.%s' % (bloco, nome), 'rotulo': rotulo, 'onde': _ROTULOS[bloco], 'escopo': 'bloco',
                 'bloco': bloco, 'caminho': caminho, 'tipo': tipo, 'sinonimos': sinonimos,
                 'exemplos': exemplos}, **extra)


def _porcento(minimo, maximo, divisor=100):
    """A tela mostra porcentagem e o arquivo guarda fração."""
    return {texto: n / divisor for n in range(minimo, maximo + 1) for texto in (str(n) + '%', str(n) + ' por cento')}


_GRAFICO_LIGADO = {'dados.grafico.ativo': True, 'dados.grafico.visao': 'ambos'}

_TABELA = [
    # aparência da tabela
    _o('tabela', 'zebra', 'linhas alternadas da tabela', 'dados.estilo.zebra', 'liga',
       ['zebra da tabela', 'zebra na tabela', 'a zebra', 'tabela zebrada', 'linhas alternadas', 'linhas zebradas'],
       [('Desative a zebra da tabela.', False), ('Ative as linhas alternadas.', True)]),
    _o('tabela', 'bordas', 'bordas entre as colunas da tabela', 'dados.estilo.bordas', 'liga',
       ['bordas da tabela', 'bordas na tabela', 'bordas entre colunas', 'bordas entre as colunas',
        'linhas entre as colunas', 'divisorias das colunas'],
       [('Tire as bordas da tabela.', False), ('Mostre as bordas entre as colunas.', True)]),
    _o('tabela', 'compacta', 'densidade compacta da tabela', 'dados.estilo.compacta', 'liga',
       ['densidade compacta', 'modo compacto da tabela', 'a tabela compacta', 'tabela no modo compacto'],
       [('Ative a densidade compacta.', True), ('Desative o modo compacto da tabela.', False)]),
    _o('tabela', 'alinhamento', 'alinhamento das colunas da tabela', 'dados.estilo.alinhamento', 'escolha',
       ['alinhamento da tabela', 'alinhamento das colunas', 'alinhe a tabela', 'alinhe as colunas',
        'alinhar a tabela', 'alinhar as colunas', 'texto da tabela', 'celulas da tabela'],
       [('Alinhe as colunas à direita.', 'right'), ('Mude o alinhamento da tabela para o centro.', 'center')],
       valores={'esquerda': 'left', 'centro': 'center', 'centralizado': 'center', 'centralizada': 'center',
                'centralizadas': 'center', 'centralize': 'center', 'meio': 'center', 'direita': 'right'}),
    # linha de resumo: a operação vem antes, para "linha de resumo com a média" escolher a média
    _o('tabela', 'resumo_operacao', 'operação da linha de resumo', 'dados.estilo.resumo.operacao', 'escolha',
       ['linha de resumo', 'resumo da tabela', 'rodape da tabela', 'linha de total', 'linha de totais'],
       [('Mostre a linha de resumo com a média.', 'media'), ('Use o máximo no rodapé da tabela.', 'max')],
       valores={'soma': 'soma', 'somas': 'soma', 'somando': 'soma', 'media': 'media', 'medias': 'media',
                'minimo': 'min', 'menor valor': 'min', 'maximo': 'max', 'maior valor': 'max'},
       tambem={'dados.estilo.resumo.ativo': True}),
    _o('tabela', 'resumo', 'linha de resumo da tabela', 'dados.estilo.resumo.ativo', 'liga',
       ['linha de resumo', 'resumo da tabela', 'rodape da tabela', 'linha de total', 'linha de totais'],
       [('Mostre a linha de total.', True), ('Esconda a linha de resumo.', False)]),
    # mapa de calor
    _o('tabela', 'calor', 'mapa de calor', 'dados.mapaCalor.ativo', 'liga',
       ['mapa de calor', 'heatmap'],
       [('Ative o mapa de calor.', True), ('Desligue o mapa de calor.', False)]),
    _o('tabela', 'calor_paleta', 'paleta do mapa de calor', 'dados.mapaCalor.paleta', 'escolha',
       ['paleta do mapa de calor', 'cores do mapa de calor', 'no mapa de calor', 'mapa de calor com a paleta',
        'paleta do mapa de calor da tabela', 'cores do mapa de calor da tabela', 'cores da tabela'],
       [('Use a paleta viridis no mapa de calor.', 'viridis'),
        ('Mude as cores da tabela para arco-íris.', 'rainbow')],
       valores=_PALETAS, tambem={'dados.mapaCalor.ativo': True}),
    _o('tabela', 'calor_escala', 'escala de comparação do mapa de calor', 'dados.mapaCalor.escala', 'escolha',
       ['escala do mapa de calor', 'escala de comparacao', 'compare o mapa de calor', 'comparacao do mapa de calor'],
       [('Mude a escala do mapa de calor para global.', 'global'), ('Compare o mapa de calor por linha.', 'linha')],
       valores={'por coluna': 'coluna', 'coluna': 'coluna', 'global': 'global', 'tabela toda': 'global',
                'toda a tabela': 'global', 'tabela inteira': 'global', 'por linha': 'linha', 'linha': 'linha'}),
    _o('tabela', 'calor_intensidade', 'intensidade do mapa de calor', 'dados.mapaCalor.intensidade', 'numero',
       ['intensidade do mapa de calor', 'intensidade da cor do mapa', 'mapa de calor mais forte',
        'mapa de calor mais fraco', 'intensidade das celulas'],
       [('Coloque a intensidade do mapa de calor em 60%.', 60),
        ('Aumente a intensidade do mapa de calor.', ('relativo', 5))],
       minimo=20, maximo=100, passo=5, padrao=85),
    _o('tabela', 'calor_legenda', 'legenda da escala do mapa de calor', 'dados.mapaCalor.legenda', 'liga',
       ['legenda da escala', 'legenda do mapa de calor'],
       [('Mostre a legenda da escala.', True), ('Tire a legenda do mapa de calor.', False)]),
    # "ocultar valores" é o contrário de ligar, por isso é escolha e não liga
    _o('tabela', 'calor_numeros', 'ocultação dos números nas células', 'dados.mapaCalor.ocultarValores', 'escolha',
       ['numeros nas celulas', 'numeros das celulas', 'valores nas celulas', 'valores das celulas'],
       [('Oculte os números nas células.', True), ('Mostre os valores das células.', False)],
       valores={'oculte': True, 'ocultar': True, 'esconda': True, 'esconder': True, 'tire': True,
                'remova': True, 'sem': True, 'mostre': False, 'mostrar': False, 'exiba': False, 'exibir': False}),
    # gráfico
    _o('tabela', 'grafico_visao', 'modo de exibição da tabela e do gráfico', 'dados.grafico.visao', 'escolha',
       ['modo de exibicao', 'exibicao do grafico', 'exibicao da tabela', 'no bloco de tabela', 'no bloco da tabela'],
       [('Mude o modo de exibição para somente gráfico.', 'grafico'),
        ('Coloque a exibição do gráfico como tabela e gráfico.', 'ambos')],
       valores={'somente tabela': 'tabela', 'so a tabela': 'tabela', 'apenas a tabela': 'tabela',
                'somente grafico': 'grafico', 'somente o grafico': 'grafico', 'so o grafico': 'grafico',
                'apenas o grafico': 'grafico', 'tabela e grafico': 'ambos', 'tabela + grafico': 'ambos',
                'os dois': 'ambos', 'ambos': 'ambos'},
       tambem={'dados.grafico.ativo': True}),
    _o('tabela', 'grafico_tipo', 'tipo do gráfico da tabela', 'dados.grafico.tipo', 'escolha',
       ['tipo de grafico', 'tipo do grafico', 'o grafico', 'grafico da tabela', 'grafico na tabela'],
       [('Mude o gráfico para pizza.', 'pizza'), ('Use o tipo de gráfico barras horizontais.', 'barras-horizontais'),
        ('Troque o gráfico da tabela por linhas.', 'linhas')],
       valores={'barras': 'barras', 'barras verticais': 'barras', 'colunas': 'barras',
                'barras horizontais': 'barras-horizontais', 'barras deitadas': 'barras-horizontais',
                'linhas': 'linhas', 'linha': 'linhas', 'dispersao': 'dispersao', 'pontos': 'dispersao',
                'pizza': 'pizza', 'setores': 'pizza'},
       tambem=_GRAFICO_LIGADO),
    _o('tabela', 'grafico', 'gráfico no bloco da tabela', 'dados.grafico.ativo', 'liga',
       ['o grafico', 'grafico da tabela', 'grafico na tabela', 'grafico no bloco'],
       [('Mostre o gráfico da tabela.', True), ('Tire o gráfico.', False)],
       tambem={'dados.grafico.visao': 'ambos'}),
    _o('tabela', 'grafico_espaco', 'espaço do gráfico ao lado da tabela', 'dados.grafico.proporcaoPainel', 'numero',
       ['espaco do grafico', 'largura do grafico', 'proporcao do grafico', 'tamanho do grafico'],
       [('Coloque o espaço do gráfico em 60%.', 60), ('Aumente o tamanho do gráfico.', ('relativo', 5))],
       minimo=30, maximo=70, passo=5, padrao=50),
    _o('tabela', 'grafico_paleta', 'paleta das séries do gráfico', 'dados.grafico.paleta', 'escolha',
       ['paleta do grafico', 'paleta das series', 'paleta de cores do grafico'],
       [('Use a paleta pastel no gráfico, como paleta das séries.', 'pastel'),
        ('Mude a paleta do gráfico para dark 2.', 'dark2')],
       valores=_PALETAS, tambem={'dados.grafico.cor': ''}),
    _o('tabela', 'grafico_cor', 'cor principal do gráfico', 'dados.grafico.cor', 'escolha',
       ['cor do grafico', 'cor das barras', 'cor das linhas do grafico', 'cor principal do grafico'],
       [('Mude a cor do gráfico para verde.', '#16a34a'), ('Pinte as barras: cor das barras vermelho.', '#dc2626')],
       valores=_CORES, tambem={'dados.grafico.paleta': ''}),
    _o('tabela', 'grafico_cor_destaque', 'cor do destaque no gráfico', 'dados.grafico.corDestaque', 'escolha',
       ['cor do destaque no grafico', 'cor do destaque do grafico', 'cor das barras destacadas'],
       [('Mude a cor do destaque do gráfico para laranja.', '#ea580c')], valores=_CORES),
    _o('tabela', 'grafico_titulo', 'título do gráfico', 'dados.grafico.titulo', 'texto',
       ['titulo do grafico'], [('Mude o título do gráfico para Vendas por região.', 'Vendas por região')]),
    _o('tabela', 'grafico_fonte', 'fonte dos dados do gráfico', 'dados.grafico.fonte', 'texto',
       ['fonte dos dados', 'fonte do grafico'], [('Defina a fonte dos dados como IBGE 2022.', 'IBGE 2022')]),
    _o('tabela', 'grafico_posicao_valores', 'posição dos valores nas barras', 'dados.grafico.posicaoValores', 'escolha',
       ['valores do grafico', 'valores das barras', 'numeros das barras', 'posicao dos valores'],
       [('Coloque os valores das barras dentro.', 'dentro'), ('Mude a posição dos valores para acima.', 'fora')],
       valores={'dentro': 'dentro', 'fora': 'fora', 'acima': 'fora', 'em cima': 'fora'},
       tambem={'dados.grafico.mostrarValores': True}),
    _o('tabela', 'grafico_valores', 'valores no gráfico', 'dados.grafico.mostrarValores', 'liga',
       ['valores no grafico', 'valores do grafico', 'valores das barras', 'numeros no grafico',
        'numeros das barras'],
       [('Mostre os valores no gráfico.', True), ('Esconda os valores das barras.', False)]),
    _o('tabela', 'grafico_sufixo', 'sufixo dos valores do gráfico', 'dados.grafico.sufixoValor', 'texto',
       ['sufixo do grafico', 'unidade do grafico', 'sufixo dos valores', 'unidade dos valores'],
       [('Defina o sufixo dos valores como ms.', 'ms')]),
    _o('tabela', 'grafico_casas', 'casas decimais do gráfico', 'dados.grafico.casasDecimais', 'numero',
       ['casas decimais do grafico', 'casas decimais no grafico', 'casas decimais do grafico da tabela'],
       [('Use 2 casas decimais no gráfico.', 2)], minimo=0, maximo=4),
    _o('tabela', 'grafico_y_min', 'mínimo do eixo Y', 'dados.grafico.eixoYMin', 'numero',
       ['eixo y minimo', 'minimo do eixo y', 'minimo do eixo vertical', 'minimo do eixo y da tabela',
        'minimo do grafico da tabela'],
       [('Coloque o mínimo do eixo Y da tabela em 10.', 10)]),
    _o('tabela', 'grafico_y_max', 'máximo do eixo Y', 'dados.grafico.eixoYMax', 'numero',
       ['eixo y maximo', 'maximo do eixo y', 'maximo do eixo vertical', 'maximo do eixo y da tabela',
        'maximo do grafico da tabela'],
       [('Coloque o máximo do eixo Y da tabela em 200.', 200)]),
    _o('tabela', 'grafico_legenda', 'legenda do gráfico', 'dados.grafico.legenda', 'liga',
       ['legenda do grafico', 'legenda no grafico'],
       [('Tire a legenda do gráfico.', False), ('Mostre a legenda do gráfico.', True)]),
    _o('tabela', 'grafico_eixos', 'grade e eixos do gráfico', 'dados.grafico.eixos', 'liga',
       ['grade e eixos', 'eixos do grafico', 'grade do grafico'],
       [('Esconda os eixos do gráfico.', False), ('Mostre a grade e eixos.', True)]),
]

_COMPARACAO = [
    _o('comparacao', 'direcao', 'direção da revelação', 'dados.revelacao.direcao', 'escolha',
       ['direcao da comparacao', 'direcao da revelacao', 'revelacao da comparacao', 'divisoria da comparacao',
        'direcao do antes e depois'],
       [('Mude a direção da comparação para horizontal.', 'horizontal'),
        ('Use a divisória da comparação na vertical.', 'vertical')],
       valores={'vertical': 'vertical', 'horizontal': 'horizontal', 'esquerda e direita': 'vertical',
                'lados': 'vertical', 'cima e baixo': 'horizontal', 'cima para baixo': 'horizontal'}),
    _o('comparacao', 'modo', 'modo de revelação ao apresentar', 'dados.revelacao.modo', 'escolha',
       ['revelacao da comparacao', 'modo da comparacao', 'modo de revelacao', 'comparacao ao apresentar',
        'revelacao do antes e depois'],
       [('Deixe a revelação da comparação automática.', 'automatico'), ('Mude o modo da comparação para manual.', 'manual')],
       valores={'manual': 'manual', 'automatico': 'automatico', 'automatica': 'automatico', 'sozinha': 'automatico'}),
    _o('comparacao', 'posicao_inicial', 'posição inicial da divisória', 'dados.revelacao.posicaoInicial', 'numero',
       ['posicao inicial da divisao', 'posicao inicial da divisoria', 'posicao da divisoria',
        'divisoria da comparacao', 'divisoria do antes e depois'],
       [('Coloque a posição inicial da divisória em 30%.', 30)], minimo=0, maximo=100, passo=10, padrao=50),
    _o('comparacao', 'duracao', 'duração da revelação automática', 'dados.revelacao.duracao', 'numero',
       ['duracao da comparacao', 'duracao da revelacao', 'tempo da revelacao', 'duracao do antes e depois'],
       [('Mude a duração da revelação para 8 segundos.', 8), ('Aumente a duração da comparação.', ('relativo', 1))],
       minimo=1, maximo=30, passo=1, padrao=5),
]

for _lado, _nome, _apelidos in (
        ('inicial', 'inicial', ['imagem inicial', 'camada inicial', 'primeira imagem', 'imagem de antes']),
        ('revelada', 'revelada', ['imagem revelada', 'camada revelada', 'segunda imagem', 'imagem de depois'])):
    _base = 'dados.%s.' % _lado
    _s = lambda *prefixos: ['%s %s' % (p, a) for p in prefixos for a in _apelidos]
    _a = _apelidos[0]
    _COMPARACAO += [
        _o('comparacao', 'nome_' + _nome, 'nome da imagem ' + _nome, _base + 'nome', 'texto',
           _s('nome da', 'titulo da'), [('Mude o nome da %s para Fachada.' % _a, 'Fachada')]),
        _o('comparacao', 'descricao_' + _nome, 'descrição da imagem ' + _nome, _base + 'descricao', 'texto',
           _s('descricao da'), [('Defina a descrição da %s como Vista da rua.' % _a, 'Vista da rua')]),
        _o('comparacao', 'credito_' + _nome, 'crédito da imagem ' + _nome, _base + 'credito', 'texto',
           _s('credito da'), [('Defina o crédito da %s como Arquivo Nacional.' % _a, 'Arquivo Nacional')]),
        _o('comparacao', 'encaixe_' + _nome, 'encaixe da imagem ' + _nome, _base + 'transformacao.encaixe', 'escolha',
           _s('encaixe da') + _apelidos,
           [('Mude o encaixe da %s para preencher.' % _a, 'cobrir'), ('Mostre a %s inteira.' % _a, 'conter')],
           valores={'preencher': 'cobrir', 'preencha': 'cobrir', 'cobrir': 'cobrir', 'recortar': 'cobrir',
                    'recortada': 'cobrir', 'conter': 'conter', 'inteira': 'conter', 'sem cortar': 'conter'}),
        # A tela fala em porcentagem; o segundo item atende "aumente" e o fator (1,5).
        _o('comparacao', 'ampliacao_' + _nome, 'ampliação da imagem ' + _nome, _base + 'transformacao.ampliacao',
           'escolha', _s('ampliacao da', 'zoom da'), [('Coloque o zoom da %s em 150%%.' % _a, 1.5)],
           valores=_porcento(50, 250)),
        _o('comparacao', 'ampliacao_passo_' + _nome, 'ampliação da imagem ' + _nome,
           _base + 'transformacao.ampliacao', 'numero', _s('ampliacao da', 'zoom da'),
           [('Aumente o zoom da %s.' % _a, ('relativo', 0.1))], minimo=0.5, maximo=2.5, passo=0.1, padrao=1),
    ]
    for _eixo, _direcao in (('x', 'horizontal'), ('y', 'vertical')):
        _valores = dict(_porcento(-50, 50), **{str(n): n / 100 for n in range(-50, 51)})
        _COMPARACAO.append(_o(
            'comparacao', 'posicao_%s_%s' % (_eixo, _nome), 'posição %s da imagem %s' % (_direcao, _nome),
            _base + 'transformacao.deslocamento.' + _eixo, 'escolha', _s('posicao %s da' % _direcao),
            [('Coloque a posição %s da %s em -20%%.' % (_direcao, _a), -0.2)], valores=_valores))


def _linha(*antes):
    """Sinônimos com "linha do tempo" e "timeline"."""
    return ['%s %s' % (a, n) for a in antes for n in ('linha do tempo', 'timeline')]


_DEIXE = ('deixe a', 'mude a', 'coloque a', 'vire a')

_TIMELINE = [
    _o('timeline', 'orientacao', 'orientação da linha do tempo', 'dados.orientacao', 'escolha',
       _linha('orientacao da', *_DEIXE),
       [('Deixe a linha do tempo na vertical.', 'vertical'), ('Mude a orientação da timeline para horizontal.', 'horizontal')],
       valores={'vertical': 'vertical', 'em pe': 'vertical', 'horizontal': 'horizontal', 'deitada': 'horizontal'}),
    _o('timeline', 'escala', 'espaçamento entre os eventos', 'dados.escala', 'escolha',
       _linha('espacamento da', 'escala da') + ['espacamento dos eventos', 'espacamento entre os eventos'],
       [('Mude o espaçamento dos eventos para proporcional.', 'proporcional'),
        ('Use a escala da linha do tempo uniforme.', 'uniforme')],
       valores={'proporcional': 'proporcional', 'proporcionais': 'proporcional', 'igual': 'uniforme',
                'iguais': 'uniforme', 'uniforme': 'uniforme'}),
    _o('timeline', 'detalhe', 'detalhe do evento selecionado', 'dados.detalhe', 'liga',
       ['detalhe do evento', 'detalhes dos eventos', 'painel de detalhe', 'detalhe da linha do tempo'],
       [('Esconda o detalhe do evento.', False), ('Mostre o painel de detalhe.', True)]),
    _o('timeline', 'estilo', 'estilo visual da linha do tempo', 'dados.estilo', 'escolha',
       _linha('estilo da', 'estilo visual da', 'visual da'),
       [('Mude o estilo da linha do tempo para cartão.', 'cartao'), ('Use o estilo da timeline cápsula.', 'capsula')],
       valores={'classico': 'classico', 'cartao': 'cartao', 'cartoes': 'cartao', 'trilho': 'trilho',
                'capsula': 'capsula', 'capsulas': 'capsula', 'pilula': 'capsula'}),
    _o('timeline', 'marcador', 'formato do marcador da linha do tempo', 'dados.marcador', 'escolha',
       _linha('marcador da', 'marcadores da') + ['marcador dos eventos', 'marcadores dos eventos'],
       [('Mude os marcadores da linha do tempo para losango.', 'losango'),
        ('Use o marcador dos eventos em círculo.', 'circulo')],
       valores={'losango': 'losango', 'losangos': 'losango', 'diamante': 'losango', 'circulo': 'circulo',
                'circulos': 'circulo', 'bolinha': 'circulo', 'bolinhas': 'circulo'}),
    # "cor de destaque" é da apresentação (globais.interpretar), por isso não é sinônimo aqui.
    _o('timeline', 'cor', 'cor da linha do tempo', 'dados.cor', 'escolha',
       _linha('cor da', 'cor dos marcadores da'),
       [('Mude a cor da linha do tempo para roxo.', '#7c3aed'),
        ('Use a cor da timeline igual à tinta do deck.', 'var(--deck-ink)')],
       valores=dict(_CORES, **{'tinta do deck': 'var(--deck-ink)', 'padrao': 'var(--deck-ink)'})),
    _o('timeline', 'revelacao', 'avanço dos eventos', 'dados.revelacao', 'escolha',
       ['avanco dos eventos', 'revelacao dos eventos', 'revele os eventos', 'mostre os eventos',
        'eventos da linha do tempo', 'eventos aparecam'],
       [('Revele os eventos um a um.', 'um-a-um'), ('Mude o avanço dos eventos para foco.', 'foco')],
       valores={'um a um': 'um-a-um', 'um por um': 'um-a-um', 'um de cada vez': 'um-a-um', 'foco': 'foco'}),
    _o('timeline', 'destaque', 'evento em destaque inicial', 'dados.destaque', 'escolha',
       ['evento em destaque', 'destaque inicial', 'evento destacado', 'destaque o evento'],
       [('Coloque o evento em destaque no 3.', 2), ('Destaque o evento 1.', 0)],
       valores=dict({str(n): n - 1 for n in range(1, 51)},
                    **{p: n for n, palavra in enumerate(('primeiro', 'segundo', 'terceiro', 'quarto', 'quinto',
                                                        'sexto', 'setimo', 'oitavo', 'nono', 'decimo'))
                       for p in (palavra,)})),
    _o('timeline', 'visao', 'visão da linha do tempo repartida', 'dados.visaoLinha', 'escolha',
       _linha('visao da') + ['linha repartida', 'linha do tempo repartida', 'timeline repartida'],
       [('Mude a visão da linha do tempo para inteira.', 'inteira'),
        ('Mostre a linha repartida com um trecho por slide.', 'trechos')],
       valores={'inteira': 'inteira', 'completa': 'inteira', 'trecho': 'trechos', 'trechos': 'trechos'}),
    _o('timeline', 'transicao', 'transição entre os slides da linha do tempo', 'dados.transicao', 'escolha',
       _linha('transicao da', 'passagem da') + ['transicao entre os trechos'],
       [('Mude a passagem da linha do tempo para corte.', 'corte'),
        ('Use a passagem da timeline com deslizar.', 'deslizar')],
       valores={'corte': 'corte', 'seca': 'corte', 'deslizar': 'deslizar', 'deslizante': 'deslizar',
                'continua': 'deslizar'}),
]

OPCOES = _TABELA + _COMPARACAO + _TIMELINE
