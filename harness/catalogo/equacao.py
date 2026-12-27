"""Opções do bloco de equação: texto, gráfico, mapa de calor e janelas de resolução passo a passo."""

_ONDE = 'Bloco de equação › '
_TEXTO, _GRAFICO, _MAPA = _ONDE + 'Expressão', _ONDE + 'Gráfico', _ONDE + 'Mapa de calor'
_AVANCADO, _FIGURA = _GRAFICO + ' › Opções avançadas', _GRAFICO + ' › Ajustes da figura'

# O gráfico e o mapa de calor são excludentes, como na interface.
_LIGA_GRAFICO = {'dados.grafico.ativo': True, 'dados.heatmap.ativo': False}
_LIGA_MAPA = {'dados.heatmap.ativo': True, 'dados.grafico.ativo': False}

_CORES = {'preto': '#000000', 'preta': '#000000', 'branco': '#ffffff', 'branca': '#ffffff', 'cinza': '#6b7280',
          'vermelho': '#dc2626', 'vermelha': '#dc2626', 'azul': '#2563eb', 'verde': '#16a34a',
          'amarelo': '#eab308', 'amarela': '#eab308', 'laranja': '#ea580c', 'roxo': '#7c3aed', 'roxa': '#7c3aed',
          'rosa': '#db2777'}

_PALETAS = {p: p for p in ('monochrome', 'viridis', 'magma', 'plasma', 'inferno', 'cividis', 'ylorrd', 'greens', 'reds',
                           'copper', 'hot', 'bicolor', 'bluered', 'cool', 'spectral', 'rdylbu', 'prgn', 'brbg',
                           'rainbow', 'jet', 'gnuplot', 'pastel', 'set1', 'paired', 'dark2')}
_PALETAS.update({'monocromatica': 'monochrome', 'azul e vermelho': 'bluered', 'duas cores': 'bicolor',
                 'arco-iris': 'rainbow', 'arco iris': 'rainbow', 'tons de verde': 'greens', 'tons de vermelho': 'reds',
                 'cobre': 'copper', 'viridis invertida': 'viridis_reversed', 'magma invertida': 'magma_reversed',
                 'plasma invertida': 'plasma_reversed', 'inferno invertida': 'inferno_reversed',
                 'bicolor invertida': 'bicolor_reversed'})


def _do_grafico(*nomes):
    """O nome da opção seguido de "do gráfico da equação/fórmula/função"."""
    return ['%s %s' % (nome, alvo) for nome in nomes
            for alvo in ('do grafico da equacao', 'do grafico da formula', 'do grafico da funcao',
                         'no grafico da equacao', 'no grafico da formula', 'no grafico da funcao', 'da funcao')]


def _opcao(nome, rotulo, onde, caminho, tipo, sinonimos, exemplos, **extra):
    return dict(id='bloco.equacao_%s' % nome, rotulo=rotulo, onde=onde, escopo='bloco', bloco='equacao',
                caminho=caminho, tipo=tipo, sinonimos=sinonimos, exemplos=exemplos, **extra)


def _grafico(nome, chave, rotulo, tipo, sinonimos, exemplos, onde=_GRAFICO, **extra):
    """Opção em d.grafico.opcoes: liga o gráfico, que é pré-requisito."""
    extra['tambem'] = dict(_LIGA_GRAFICO, **extra.get('tambem', {}))
    return _opcao(nome, rotulo, onde, 'dados.grafico.opcoes.%s' % chave, tipo, sinonimos, exemplos, **extra)


OPCOES = [
    # ── Expressão ──
    _opcao('modo_escrita', 'modo de escrita da equação', _TEXTO, 'dados.modoEscrita', 'escolha',
           ['modo de escrita da equacao', 'modo de escrita da formula', 'escrever a equacao como',
            'escrever a formula como', 'modo de escrita'],
           [('Mude o modo de escrita da equação para texto comum.', 'text'),
            ('Modo de escrita da fórmula: LaTeX.', 'latex')],
           valores={'formula': 'math', 'matematica': 'math', 'texto comum': 'text', 'texto': 'text', 'latex': 'latex'}),
    _opcao('legenda', 'legenda da equação', _TEXTO, 'dados.legenda', 'texto',
           ['legenda da equacao', 'legenda da formula'],
           [('Mude a legenda da equação para Segunda lei de Newton.', 'Segunda lei de Newton')]),
    _opcao('numerada', 'numeração da equação', _TEXTO, 'dados.numerada', 'liga',
           ['numerar equacao', 'numerar a equacao', 'numerar esta equacao', 'numerar essa equacao', 'numerar a formula',
            'numeracao da equacao', 'numeracao da formula', 'numero da equacao', 'numero da formula'],
           [('Ative a numeração da equação.', True), ('Tire o número da fórmula.', False),
            ('Quero numerar a equação.', True)]),
    _opcao('tamanho', 'tamanho da equação', _TEXTO, 'dados.tamanho', 'numero',
           ['tamanho da equacao', 'tamanho da formula', 'fonte da equacao', 'fonte da formula', 'a equacao maior',
            'a formula maior', 'a equacao menor', 'a formula menor'],
           [('Aumente o tamanho da equação.', ('relativo', 4)), ('Tamanho da fórmula em 48.', 48),
            ('Deixe a equação menor.', ('relativo', -4))],
           minimo=18, maximo=64, passo=4, padrao=32),
    _opcao('alinhamento', 'alinhamento da equação', _TEXTO, 'dados.alinhamento', 'escolha',
           ['alinhamento da equacao', 'alinhamento da formula', 'alinhe a equacao', 'alinhe a formula',
            'alinhar a equacao', 'alinhar a formula', 'centralize a equacao', 'centralize a formula'],
           [('Alinhe a equação à esquerda.', 'left'), ('Alinhamento da fórmula: direita.', 'right')],
           valores={'esquerda': 'left', 'centro': 'center', 'centralizado': 'center', 'centralizada': 'center',
                    'meio': 'center', 'direita': 'right'}),
    _opcao('alinhamento_vertical', 'alinhamento vertical da equação', _TEXTO, 'dados.alinhamentoVertical', 'escolha',
           ['alinhamento vertical da equacao', 'alinhamento vertical da formula', 'posicao vertical da equacao',
            'posicao vertical da formula'],
           [('Alinhamento vertical da equação no topo.', 'top'), ('Posição vertical da fórmula: base.', 'bottom')],
           valores={'topo': 'top', 'cima': 'top', 'centro': 'center', 'meio': 'center', 'centralizado': 'center',
                    'base': 'bottom', 'baixo': 'bottom'}),
    _opcao('cor', 'cor da equação', _TEXTO, 'dados.cor', 'escolha',
           ['cor da equacao', 'cor da formula'],
           [('Mude a cor da equação para azul.', '#2563eb')], valores=_CORES),
    _opcao('linhas_visiveis', 'linhas visíveis da equação', _ONDE + 'Etapas', 'dados.linhasVisiveis', 'numero',
           ['linhas visiveis da equacao', 'linhas visiveis da formula', 'etapas visiveis da equacao',
            'etapas da equacao', 'linhas da equacao'],
           [('Mostre 2 linhas da equação.', 2), ('Mostre mais etapas da equação.', ('relativo', 1))],
           minimo=1, passo=1, padrao=1),

    # ── Gráfico: ajustes gerais ──
    _opcao('grafico_ativo', 'gráfico da equação', _GRAFICO, 'dados.grafico.ativo', 'liga',
           ['grafico da equacao', 'grafico da formula', 'grafico desta equacao',
            'grafico dessa equacao'],
           [('Ative o gráfico da equação.', True), ('Desligue o gráfico da fórmula.', False)],
           tambem={'dados.heatmap.ativo': False}),
    _opcao('grafico_ajuste', 'ajuste da figura do gráfico', _GRAFICO, 'dados.grafico.ajuste', 'escolha',
           _do_grafico('ajuste da figura', 'ajuste') + ['ajuste do grafico da equacao'],
           [('Ajuste do gráfico da equação: preencher bloco.', 'fill')],
           valores={'conter': 'contain', 'contido': 'contain', 'preencher': 'fill', 'preenchido': 'fill'},
           tambem=_LIGA_GRAFICO),
    _opcao('grafico_zoom', 'zoom da figura do gráfico', _GRAFICO, 'dados.grafico.zoom', 'numero',
           _do_grafico('zoom') + ['zoom do grafico da equacao'],
           [('Aumente o zoom do gráfico da equação.', ('relativo', 10)), ('Zoom do gráfico da função em 150%.', 150)],
           minimo=50, maximo=200, passo=10, padrao=100, tambem=_LIGA_GRAFICO),
    _opcao('grafico_familia', 'representação do gráfico', _GRAFICO, 'dados.grafico.familia', 'escolha',
           ['representacao da equacao', 'representacao da formula', 'representacao da funcao',
            'representacao do grafico da equacao', 'tipo de grafico da equacao', 'tipo de grafico da funcao'],
           [('Mude a representação da função para curvas de nível.', 'contour_map'),
            ('Representação da equação: automática.', 'auto')],
           valores={'automatica': 'auto', 'automatico': 'auto', 'curvas de nivel': 'contour_map',
                    'contorno': 'contour_map', 'superficie': 'surface_3d', 'curva 2d': 'line_2d', 'polar': 'polar',
                    'volume': 'integral_volume'},
           tambem=_LIGA_GRAFICO),
    _opcao('grafico_titulo', 'título do gráfico da equação', _GRAFICO, 'dados.grafico.titulo', 'texto',
           ['titulo do grafico da equacao', 'titulo do grafico da formula', 'titulo do grafico da funcao'],
           [('Mude o título do gráfico da função para Parábola.', 'Parábola')], tambem=_LIGA_GRAFICO),
]

# ── Gráfico: liga/desliga (dados.grafico.opcoes.*) ──
for nome, chave, rotulo, sinonimos, frase in (
    ('mostrar_titulo', 'showTitle', 'título visível na figura',
     ['titulo na figura da equacao', 'titulo visivel do grafico da equacao', 'titulo na figura da funcao'],
     'o título na figura da equação'),
    ('grade', 'showGrid', 'grade de fundo do gráfico', _do_grafico('grade', 'grade de fundo', 'grade cartesiana'),
     'a grade do gráfico da equação'),
    ('grade_superficie', 'showSurfaceGrid', 'grade sobre a superfície',
     ['grade na superficie', 'grade da superficie', 'malha na superficie'], 'a grade na superfície'),
    ('numeracao_eixos', 'showAxisLabels', 'numeração dos eixos',
     ['numeracao dos eixos', 'numeros dos eixos'], 'a numeração dos eixos'),
    ('legenda_grafico', 'showLegend', 'legenda do gráfico',
     _do_grafico('legenda') + ['legenda do grafico da equacao'], 'a legenda do gráfico da equação'),
    ('escala_cores', 'showColorbar', 'escala de cores do gráfico',
     ['escala de cores do grafico', 'barra de cores', 'colorbar', 'colormap'], 'a barra de cores'),
    ('proporcao', 'enforce1to1', 'proporção 1:1 dos eixos',
     ['proporcao 1:1', 'proporcao dos eixos', 'eixos proporcionais'], 'a proporção 1:1'),
    ('rotacao', 'autoRotate', 'rotação automática do gráfico 3D',
     _do_grafico('rotacao automatica', 'rotacao') + ['rotacao do grafico 3d', 'rotacao automatica do grafico'],
     'a rotação automática do gráfico 3D'),
    ('fluxo', 'showFlow', 'campo de fluxo (fundo colorido e partículas)',
     ['campo de fluxo', 'particulas do campo', 'fundo colorido do campo'], 'o campo de fluxo'),
    ('flechas', 'showVectors', 'flechas de vetores', ['flechas de vetores', 'flechas do campo', 'setas do campo de fluxo'],
     'as flechas de vetores'),
    ('cometas', 'showTimeFlow', 'cometas de fundo', ['cometas de fundo', 'cometas'], 'os cometas de fundo'),
    ('campo_direcoes', 'showTimeField', 'campo de direções', ['campo de direcoes'], 'o campo de direções'),
    ('repetir', 'loopPens', 'repetição da animação do gráfico',
     ['repetir a animacao do grafico', 'repeticao da animacao do grafico', 'animacao do grafico em laco'],
     'a repetição da animação do gráfico'),
    ('economia', 'powerSaveMode', 'limite de 30 quadros por segundo',
     ['limite de quadros', 'limitar taxa de quadros', 'limitar a taxa de quadros', '30 fps'], 'o limite de quadros'),
    ('jobard', 'useJobardLefer', 'linhas uniformes (Jobard–Lefer)', ['linhas uniformes', 'jobard-lefer', 'jobard lefer'],
     'as linhas uniformes'),
    ('linhas_fundo', 'showFieldLines', 'linhas de fundo do campo vetorial',
     ['linhas de fundo do campo', 'setas de fundo do campo', 'campo estatico'], 'as linhas de fundo do campo'),
    ('corrente', 'useStreamlines', 'linhas de corrente', ['linhas de corrente'], 'as linhas de corrente'),
    ('curvas_nivel', 'showLevelCurves', 'curvas de nível da região factível',
     ['curvas de nivel da regiao', 'curvas iso-z', 'iso-z'], 'as curvas de nível da região'),
    ('gradiente', 'showGradient', 'vetor gradiente', ['vetor gradiente'], 'o vetor gradiente'),
    ('volume_superficie', 'volumeSurface', 'superfície sobre a região', ['superficie da regiao de integracao',
     'superficie da integral'], 'a superfície da integral'),
    ('volume_continuidade', 'volumeGhost', 'continuidade fora da região',
     ['continuidade fora da regiao', 'linhas da superficie inteira'], 'a continuidade fora da região'),
    ('volume_piso', 'volumeFloor', 'piso da integral', ['piso da integral'], 'o piso da integral'),
    ('volume_paredes', 'volumeWalls', 'paredes do sólido', ['paredes do solido'], 'as paredes do sólido'),
    ('volume_projecao', 'volumeProjection', 'projeção no plano xy', ['projecao no plano xy', 'projecao no plano'],
     'a projeção no plano xy'),
    ('volume_riemann', 'volumeRiemann', 'prismas de Riemann', ['prismas de riemann'], 'os prismas de Riemann'),
    ('volume_estimativa', 'volumeEstimate', 'estimativa numérica do volume', ['estimativa numerica'],
     'a estimativa numérica'),
    ('volume_cor', 'volumeColor', 'cor pelo valor de f', ['colorir pelo valor de f', 'cor pelo valor de f'],
     'a cor pelo valor de f'),
):
    OPCOES.append(_grafico(nome, chave, rotulo, 'liga', sinonimos,
                           [('Ative %s.' % frase, True), ('Desligue %s.' % frase, False)]))

# ── Gráfico: escolhas ──
_POSICOES = {'superior direita': 'top-right', 'superior esquerda': 'top-left', 'inferior direita': 'bottom-right',
             'inferior esquerda': 'bottom-left', 'fora a direita': 'right', 'a direita': 'right',
             'abaixo': 'bottom', 'embaixo': 'bottom'}
OPCOES += [
    _grafico('legenda_posicao', 'legendPosition', 'posição da legenda do gráfico', 'escolha',
             ['posicao da legenda do grafico', 'posicao da legenda da figura'] + _do_grafico('posicao da legenda'),
             [('Posição da legenda do gráfico: superior esquerda.', 'top-left'),
              ('Posição da legenda do gráfico da equação: abaixo.', 'bottom')], onde=_AVANCADO, valores=_POSICOES,
             tambem={'dados.grafico.opcoes.showLegend': True}),
    _grafico('destaque_cursor', 'hoverMode', 'destaque ao passar o cursor', 'escolha',
             ['destaque ao passar o cursor', 'destaque ao passar o mouse', 'destaque do cursor no grafico'],
             [('Destaque ao passar o mouse: comparar todas as curvas.', 'compare')], onde=_AVANCADO,
             valores={'ponto mais proximo': 'closest', 'comparar': 'compare', 'desativado': 'none', 'nenhum': 'none',
                      'desligue': 'none'}),
    _grafico('precisao', 'hoverPrecision', 'precisão do valor no gráfico', 'escolha',
             ['precisao do valor no grafico', 'casas decimais do grafico', 'precisao do grafico da equacao'],
             [('Casas decimais do gráfico: 3.', 3), ('Precisão do valor no gráfico: automática.', 'auto')],
             onde=_AVANCADO,
             valores=dict({str(n): n for n in range(9)}, automatica='auto', automatico='auto')),
    _grafico('arrastar', 'dragMode', 'ação de arrastar no gráfico', 'escolha',
             ['arrastar no grafico', 'ao arrastar o grafico', 'arrastar o grafico da equacao'],
             [('Ao arrastar o gráfico, mover.', 'pan'), ('Arrastar no gráfico para ampliar região.', 'zoom')],
             onde=_AVANCADO, valores={'ampliar': 'zoom', 'zoom': 'zoom', 'mover': 'pan', 'deslocar': 'pan'}),
    _grafico('estilo_3d', 'visualStyle', 'estilo visual do gráfico 3D', 'escolha',
             ['estilo visual do grafico', 'estilo visual 3d', 'estilo do grafico 3d', 'estilo do grafico da equacao'],
             [('Estilo visual do gráfico: blueprint.', 'blueprint'), ('Estilo do gráfico 3D editorial.', 'editorial')],
             onde=_AVANCADO, valores={'padrao': 'default', 'editorial': 'editorial', 'fundo branco': 'editorial',
                                      'blueprint': 'blueprint', 'personalizado': 'custom'}),
    _grafico('velocidade_rotacao', 'autoRotateSpeed', 'velocidade da rotação', 'escolha',
             ['velocidade da rotacao do grafico', 'velocidade da rotacao'],
             [('Velocidade da rotação: rápida.', 'fast')], onde=_AVANCADO,
             valores={'lenta': 'slow', 'devagar': 'slow', 'normal': 'normal', 'rapida': 'fast', 'rapido': 'fast'},
             tambem={'dados.grafico.opcoes.autoRotate': True}),
    _grafico('vista', 'cameraView', 'vista inicial do gráfico 3D', 'escolha',
             ['vista inicial do grafico', 'vista do grafico', 'vista inicial 3d', 'camera do grafico'],
             [('Vista inicial do gráfico: de cima.', 'top'), ('Vista do gráfico isométrica.', 'isometric')],
             onde=_AVANCADO, valores={'isometrica': 'isometric', 'de cima': 'top', 'superior': 'top',
                                      'frontal': 'front', 'de frente': 'front', 'lateral': 'side', 'de lado': 'side'}),
    _grafico('resolucao_png', 'exportScale', 'resolução do PNG do gráfico', 'escolha',
             ['resolucao do png', 'resolucao da imagem do grafico'],
             [('Resolução do PNG: muito alta.', 3), ('Resolução do PNG padrão.', 1)], onde=_AVANCADO,
             valores={'padrao': 1, 'alta': 2, '2x': 2, 'muito alta': 3, '3x': 3}),
    _grafico('fundo_png', 'exportBackground', 'fundo do PNG exportado', 'escolha',
             ['fundo do png', 'fundo da imagem exportada', 'fundo da exportacao do grafico'],
             [('Fundo do PNG transparente.', 'transparent')], onde=_AVANCADO,
             valores={'branco': 'white', 'transparente': 'transparent'}),
    _grafico('descricao', 'description', 'descrição da figura', 'texto',
             ['descricao da figura da equacao', 'descricao do grafico da equacao', 'descricao do grafico da funcao'],
             [('Mude a descrição do gráfico da função para Parábola voltada para cima.', 'Parábola voltada para cima')],
             onde=_AVANCADO),
    _grafico('modo_edo', 'viewMode', 'modo de visualização do campo de direções', 'escolha',
             ['modo de visualizacao do grafico', 'modo de visualizacao da equacao', 'modo de visualizacao do campo'],
             [('Modo de visualização do gráfico: retrato de fase.', 'phase'),
              ('Modo de visualização do campo: lado a lado.', 'split')],
             valores={'retrato de fase': 'phase', 'fase': 'phase', 'resposta no tempo': 'time', 'tempo': 'time',
                      'lado a lado': 'split'}),
    _grafico('posicao_equacao', 'equationPlacement', 'posição da equação original ao lado da figura', 'escolha',
             ['equacao original', 'posicao da equacao em relacao a figura'],
             [('Equação original acima da figura.', 'above'), ('Esconda a equação original.', 'hidden')],
             valores={'esquerda': 'left', 'acima': 'above', 'em cima': 'above', 'nao mostrar': 'hidden',
                      'esconda': 'hidden', 'oculte': 'hidden', 'so a figura': 'hidden'}),
    _grafico('cor_fluxo', 'flowColor', 'cor do fluxo', 'escolha', ['cor de fluxo', 'cor do fluxo'],
             [('Cor do fluxo branca.', 'white')],
             valores={'destaque': 'accent', 'acento': 'accent', 'branco': 'white', 'branca': 'white', 'cinza': 'gray',
                      'preto': 'black', 'preta': 'black'}),
    _grafico('paleta', 'palette', 'paleta de cores do gráfico', 'escolha',
             ['paleta do grafico da equacao', 'paleta do grafico da funcao', 'paleta do grafico 3d',
              'paleta da superficie', 'paleta do campo', 'esquema de cores do grafico'],
             [('Paleta do gráfico da função: viridis.', 'viridis'), ('Paleta da superfície arco-íris.', 'rainbow')],
             valores=_PALETAS),
    _grafico('integral_desenhar', 'volumeSistema', 'o que desenhar na integral', 'escolha',
             ['desenho da integral', 'na integral desenhe', 'desenhar na integral'],
             [('Na integral desenhe o integrando.', 'parametros')],
             valores={'superficie': 'superficie', 'integrando': 'parametros', 'parametros': 'parametros'}),
]
for nome, chave, rotulo, parte in (('cor_fundo_3d', 'background', 'cor de fundo do gráfico 3D', 'cor de fundo'),
                                   ('cor_malha_3d', 'mesh', 'cor da malha do gráfico 3D', 'cor da malha'),
                                   ('cor_eixos_3d', 'accent', 'cor dos eixos do gráfico 3D', 'cor dos eixos')):
    OPCOES.append(_grafico(nome, 'customColors.%s' % chave, rotulo, 'escolha',
                           ['%s 3d' % parte, '%s do grafico 3d' % parte, '%s do grafico da equacao' % parte],
                           [('Mude a %s do gráfico 3D para preto.' % parte, '#000000')], onde=_AVANCADO,
                           valores=_CORES, tambem={'dados.grafico.opcoes.visualStyle': 'custom'}))

# ── Gráfico: eixos ──
for eixo in 'xyz':
    E = eixo.upper()
    OPCOES += [
        _grafico('eixo_%s_titulo' % eixo, 'axis%sTitle' % E, 'título do eixo %s' % E, 'texto',
                 ['titulo do eixo %s' % eixo, 'nome do eixo %s' % eixo],
                 [('Nome do eixo %s: Tempo' % E, 'Tempo')], onde=_AVANCADO),
        _grafico('eixo_%s_unidade' % eixo, 'axis%sUnit' % E, 'unidade do eixo %s' % E, 'texto',
                 ['unidade do eixo %s' % eixo], [('Mude a unidade do eixo %s para kg.' % E, 'kg')], onde=_AVANCADO),
        _grafico('eixo_%s_escala' % eixo, 'axis%sScale' % E, 'escala do eixo %s' % E, 'escolha',
                 ['escala do eixo %s' % eixo, 'eixo %s em escala' % eixo],
                 [('Escala do eixo %s logarítmica.' % E, 'log'), ('Eixo %s em escala linear.' % E, 'linear')],
                 onde=_AVANCADO, valores={'linear': 'linear', 'logaritmica': 'log', 'log': 'log'}),
    ]

# ── Gráfico: janela exibida e domínio da malha (vazio na interface = automático) ──
for eixo in 'xyz':
    E = eixo.upper()
    for ponta, Ponta, palavra in (('min', 'Min', 'minimo'), ('max', 'Max', 'maximo')):
        falado = {'min': 'mínimo', 'max': 'máximo'}[ponta]
        for nome, chave, rotulo, sinonimos, frase in (
            ('janela', 'window', 'janela exibida',
             ['%s %s do grafico' % (eixo, palavra), '%s do eixo %s' % (palavra, eixo), 'eixo %s %s' % (eixo, palavra)],
             '%s do eixo %s' % (falado.capitalize(), E)),
            ('dominio', 'domain', 'domínio',
             ['dominio %s de %s' % (palavra, eixo), '%s %s do dominio' % (eixo, palavra),
              '%s do dominio em %s' % (palavra, eixo)],
             'Domínio %s de %s' % (falado, E)),
            ('fase', 'phase', 'janela do retrato de fase',
             ['%s %s do retrato de fase' % (eixo, palavra), '%s de %s no retrato de fase' % (palavra, eixo)],
             '%s %s do retrato de fase' % (E, falado)),
        ):
            if eixo == 'z' and chave != 'domain':
                continue
            OPCOES.append(_grafico('%s_%s_%s' % (nome, eixo, ponta), '%s%s%s' % (chave, E, Ponta),
                                   '%s: %s %s' % (rotulo, E, falado), 'numero', sinonimos,
                                   [('%s em -5.' % frase, -5)]))

# ── Gráfico: controles deslizantes ──
for nome, chave, rotulo, sinonimos, frase, minimo, maximo, passo, padrao, valor in (
    ('particulas', 'particleCount', 'quantidade de partículas',
     ['quantidade de particulas', 'numero de particulas'], 'a quantidade de partículas', 100, 5000, 200, 1200, 2000),
    ('velocidade_fluxo', 'particleSpeed', 'velocidade do fluxo', ['velocidade do fluxo', 'velocidade das particulas'],
     'a velocidade do fluxo', 0.1, 3, 0.2, 1, 2),
    ('rastro', 'trailLength', 'comprimento do rastro', ['comprimento do rastro', 'rastro das particulas'],
     'o comprimento do rastro', 0.5, 0.99, 0.02, 0.92, 0.9),
    ('opacidade_fluxo', 'heatmapOpacity', 'opacidade do fundo colorido',
     ['opacidade do heatmap', 'opacidade do fundo colorido'], 'a opacidade do heatmap', 0, 1, 0.1, 0.5, 0.4),
    ('densidade', 'fieldDensity', 'densidade das linhas de fundo',
     ['densidade das linhas', 'densidade do campo'], 'a densidade do campo', 8, 32, 2, 18, 24),
    ('dominio_campo', 'domain', 'domínio (±) do campo vetorial', ['dominio do campo'], 'o domínio do campo',
     0.3, 30, 1, 5, 8),
    ('espessura_linhas', 'lineWidth', 'espessura das linhas da região factível',
     ['espessura das linhas da regiao', 'espessura das linhas do grafico da equacao'],
     'a espessura das linhas da região', 1, 8, 0.5, 2, 4),
    ('volume_resolucao', 'volumeResolution', 'resolução da superfície', ['resolucao da superficie'],
     'a resolução da superfície', 20, 64, 4, 40, 48),
    ('volume_particao', 'volumePartition', 'partição de Riemann', ['particao de riemann', 'celulas de riemann'],
     'a partição de Riemann', 4, 18, 1, 8, 12),
    ('volume_exibido', 'volumeVisible', 'quanto do sólido exibir', ['quanto do solido exibir', 'quanto exibir do volume',
     'quanto do volume exibir'], 'quanto do sólido exibir', 20, 100, 10, 100, 60),
    ('volume_raio', 'volumeRaio', 'raio da integral', ['raio da integral', 'raio do solido'], 'o raio da integral',
     0, 10, 0.5, 0, 3),
):
    OPCOES.append(_grafico(nome, chave, rotulo, 'numero', sinonimos,
                           [('Ajuste %s para %s.' % (frase, valor), valor),
                            ('Aumente %s.' % frase, ('relativo', passo))],
                           minimo=minimo, maximo=maximo, passo=passo, padrao=padrao))

# ── Mapa de calor (d.heatmap.*) ──
_NOMES_MAPA = ['mapa de calor da matriz', 'mapa de calor da equacao', 'heatmap da matriz', 'heatmap da equacao']


def _do_mapa(prefixo):
    return ['%s %s' % (prefixo, alvo) for alvo in ('do mapa de calor', 'no mapa de calor', 'do heatmap', 'no heatmap')]


OPCOES += [
    _opcao('mapa_ativo', 'mapa de calor da matriz', _MAPA, 'dados.heatmap.ativo', 'liga', _NOMES_MAPA,
           [('Ative o mapa de calor da matriz.', True), ('Desligue o mapa de calor da equação.', False)],
           tambem={'dados.grafico.ativo': False}),
    _opcao('mapa_paleta', 'paleta do mapa de calor', _MAPA, 'dados.heatmap.palette', 'escolha',
           _do_mapa('paleta') + _do_mapa('cores'), [('Paleta do mapa de calor: magma.', 'magma')],
           valores=_PALETAS, tambem=_LIGA_MAPA),
    _opcao('mapa_titulo', 'título do mapa de calor', _MAPA, 'dados.heatmap.titulo', 'texto', _do_mapa('titulo'),
           [('Mude o título do mapa de calor para Correlação.', 'Correlação')], tambem=_LIGA_MAPA),
    _opcao('mapa_ajuste', 'ajuste do mapa de calor', _MAPA, 'dados.heatmap.ajuste', 'escolha', _do_mapa('ajuste'),
           [('Ajuste do mapa de calor: preencher.', 'fill')],
           valores={'conter': 'contain', 'contido': 'contain', 'preencher': 'fill', 'preenchido': 'fill'},
           tambem=_LIGA_MAPA),
    _opcao('mapa_zero', 'zero nas células do mapa de calor', _MAPA, 'dados.heatmap.showZero', 'liga',
           _do_mapa('zero') + _do_mapa('zeros') + ['zero nas celulas'],
           [('Mostre o zero nas células.', True), ('Esconda os zeros do mapa de calor.', False)], tambem=_LIGA_MAPA),
    # 'escolha', e não 'liga': a opção é negativa ("ocultar"), e "esconda" tem de gravar True.
    _opcao('mapa_sem_numeros', 'ocultar números do mapa de calor', _MAPA, 'dados.heatmap.hideLabels', 'escolha',
           _do_mapa('numeros') + _do_mapa('valores'),
           [('Esconda os números do mapa de calor.', True), ('Mostre os valores no mapa de calor.', False)],
           valores={'esconda': True, 'esconder': True, 'oculte': True, 'ocultar': True, 'tire': True, 'tirar': True,
                    'remova': True, 'sem': True, 'mostre': False, 'mostrar': False, 'exiba': False, 'exibir': False},
           tambem=_LIGA_MAPA),
]

# ── Janelas de resolução passo a passo: preferências da sessão (não vão no arquivo) ──
_PRODUTO, _SISTEMA = _ONDE + 'Produto matricial passo a passo', _ONDE + 'Sistema linear passo a passo'


def _editor(nome, rotulo, onde, tipo, sinonimos, exemplos, **extra):
    return dict(id='editor.equacao_%s' % nome, rotulo=rotulo, onde=onde, escopo='editor', caminho=nome, tipo=tipo,
                sinonimos=sinonimos, exemplos=exemplos, **extra)


OPCOES += [
    _editor('produto_modo', 'modo dos passos do produto matricial', _PRODUTO, 'escolha',
            ['passos do produto matricial', 'produto matricial passo', 'modo do produto matricial'],
            [('Passos do produto matricial: termo a termo.', 'termo'),
             ('Modo do produto matricial por célula.', 'celula')],
            valores={'celula': 'celula', 'celula a celula': 'celula', 'termo': 'termo', 'termo a termo': 'termo'}),
    _editor('produto_indices', 'índices no produto matricial', _PRODUTO, 'liga',
            ['indices do produto matricial', 'indices no produto matricial', 'indices das matrizes'],
            [('Mostre os índices das matrizes.', True), ('Esconda os índices do produto matricial.', False)]),
    _editor('produto_zoom', 'tamanho do texto do produto matricial (%)', _PRODUTO, 'numero',
            ['texto do produto matricial', 'zoom do produto matricial'],
            [('Aumente o texto do produto matricial.', ('relativo', 10)), ('Zoom do produto matricial em 150%.', 150)],
            minimo=50, maximo=500, passo=10, padrao=100),
    _editor('sistema_metodo', 'método do sistema linear', _SISTEMA, 'escolha',
            ['metodo do sistema linear', 'resolver o sistema linear por', 'sistema linear pelo metodo'],
            [('Método do sistema linear: Cramer.', 'cramer'), ('Método do sistema linear gráfico.', 'grafico')],
            valores={'gauss': 'gauss', 'escalonamento': 'gauss', 'cramer': 'cramer', 'grafico': 'grafico'}),
    _editor('sistema_formato', 'formato dos números no sistema linear', _SISTEMA, 'escolha',
            ['numeros do sistema linear', 'numeros no sistema linear', 'formato do sistema linear'],
            [('Números do sistema linear em decimal.', 'decimal'), ('Formato do sistema linear: fração.', 'fracao')],
            valores={'decimal': 'decimal', 'decimais': 'decimal', 'fracao': 'fracao', 'fracoes': 'fracao'}),
    # "rótulos" sozinho é a opção global dos slides: aqui o sinônimo é o nome das linhas e colunas.
    _editor('sistema_rotulos', 'nomes das linhas, colunas e eixos no sistema linear', _SISTEMA, 'liga',
            ['nomes das linhas e colunas', 'nomes das linhas do sistema linear', 'identificacao das linhas e colunas'],
            [('Mostre os nomes das linhas e colunas.', True), ('Esconda os nomes das linhas e colunas.', False)]),
    _editor('sistema_zoom', 'tamanho do texto do sistema linear (%)', _SISTEMA, 'numero',
            ['texto do sistema linear', 'zoom do sistema linear'],
            [('Diminua o texto do sistema linear.', ('relativo', -10)), ('Zoom do sistema linear em 120%.', 120)],
            minimo=50, maximo=500, passo=10, padrao=100),
]
