"""Opções dos blocos de mídia: figura, vídeo, texto vazado e dispositivo."""

_FIG = 'Bloco Figura › Configurar bloco'
_VID = 'Bloco Vídeo › Configurar bloco'
_VAZ = 'Bloco Texto vazado › Configurar bloco'
_DIS = 'Bloco Dispositivo › Configurar bloco'


def _de(nomes, donos):
    """'desfoque' + 'do vazado' -> 'desfoque do vazado', para cada combinação."""
    return ['%s %s' % (n, d) for n in nomes for d in donos]


_V = ('do vazado', 'no vazado', 'do texto vazado', 'no texto vazado', 'do bloco vazado', 'no bloco vazado')
_F = ('da figura', 'da imagem')
_D = ('do aparelho', 'do dispositivo', 'do celular', 'do tablet', 'do notebook', 'do mockup')


def _op(bloco, nome, rotulo, onde, caminho, tipo, sinonimos, exemplos, **mais):
    return dict(id='%s.%s' % (bloco, nome), rotulo=rotulo, onde=onde, escopo='bloco', bloco=bloco,
                caminho=caminho, tipo=tipo, sinonimos=sinonimos, exemplos=exemplos, **mais)


def _porcento(bloco, nome, rotulo, onde, caminho, sinonimos, exemplos, minimo, maximo, padrao, passo=10,
              palavras=None, relativo=None, **mais):
    """Campo que a tela mostra em % e o arquivo guarda como fração. A segunda entrada é o 'aumente'/'diminua'."""
    valores = dict(palavras or {})
    for p in range(minimo, maximo + 1):
        fracao = p / 100
        valores[str(p)] = fracao
        for texto in ('%g' % fracao, '%.2f' % fracao):
            if '.' in texto:
                valores[texto] = valores[texto.replace('.', ',')] = fracao
    saida = [_op(bloco, nome, rotulo, onde, caminho, 'escolha', sinonimos, exemplos, valores=valores, **mais)]
    if relativo:
        saida.append(_op(bloco, nome + '-passo', rotulo, onde, caminho, 'numero', sinonimos, relativo,
                         minimo=minimo / 100, maximo=maximo / 100, padrao=padrao, passo=passo / 100, **mais))
    return saida


_CORES = {
    'preto': '#000000', 'preta': '#000000', 'branco': '#ffffff', 'branca': '#ffffff', 'cinza': '#6b7280',
    'vermelho': '#c62828', 'vermelha': '#c62828', 'laranja': '#ef6c00', 'amarelo': '#f9a825', 'amarela': '#f9a825',
    'verde': '#2e7d32', 'verde escuro': '#1b4d20', 'turquesa': '#00796b', 'petroleo': '#285e71',
    'azul': '#1565c0', 'azul claro': '#64b5f6', 'azul escuro': '#0d2b52', 'azul marinho': '#172d46',
    'roxo': '#6a1b9a', 'roxa': '#6a1b9a', 'rosa': '#c2185b', 'marrom': '#5d4037',
}


def _cor(nome, rotulo, caminho, sinonimos, exemplo, **mais):
    """Nome de cor e, na segunda entrada, o código #rrggbb escrito pelo professor."""
    frase, valor = exemplo
    return [
        _op('vazado', nome, rotulo, _VAZ, caminho, 'escolha', sinonimos, [exemplo], valores=_CORES, **mais),
        _op('vazado', nome + '-codigo', rotulo, _VAZ, caminho, 'texto', sinonimos,
            [('Mude a %s para #336699.' % sinonimos[0], '#336699')], **mais),
    ]


# --- figura ---

_SOBRE = {'dados.estiloLegenda': 'sobreposta'}
_VEU = {'dados.estiloLegenda': 'sobreposta', 'dados.fundoLegenda': 'vidro', 'dados.contrasteAutomaticoLegenda': False}
_CHEIA = {'dados.sangria': True}

FIGURA = [
    _op('figura', 'estilo-legenda', 'estilo da legenda da figura', _FIG, 'dados.estiloLegenda', 'escolha',
        _de(['estilo da legenda', 'estilo de legenda', 'tipo de legenda', 'formato da legenda'], _F)
        + ['estilo da legenda', 'estilo de legenda'],
        [('Mude o estilo da legenda para acadêmica.', 'academica'), ('Estilo da legenda da figura: simples.', 'simples')],
        valores={'nenhuma': 'nenhuma', 'sem legenda': 'nenhuma', 'sobreposta': 'sobreposta',
                 'academica': 'academica', 'simples': 'simples'}),
    _op('figura', 'mostrar-legenda', 'exibição da legenda da figura', _FIG, 'dados.estiloLegenda', 'escolha',
        _de(['legenda'], _F),
        [('Esconda a legenda da figura.', 'nenhuma'), ('Mostre a legenda da imagem.', 'sobreposta')],
        valores={'esconda': 'nenhuma', 'oculte': 'nenhuma', 'tire': 'nenhuma', 'remova': 'nenhuma',
                 'desative': 'nenhuma', 'mostre': 'sobreposta', 'exiba': 'sobreposta'}),
    _op('figura', 'legenda', 'legenda da figura', _FIG, 'dados.legenda', 'texto',
        _de(['legenda', 'texto da legenda'], _F),
        [('Troque a legenda da figura para Mapa do relevo.', 'Mapa do relevo')]),
    _op('figura', 'descricao', 'descrição alternativa da figura', _FIG, 'dados.alt', 'texto',
        _de(['descricao', 'descricao alternativa', 'texto alternativo'], _F),
        [('Mude a descrição alternativa da imagem para Gráfico de barras.', 'Gráfico de barras')]),
    _op('figura', 'fonte', 'fonte (crédito) da figura', _FIG, 'dados.fonte', 'texto',
        _de(['fonte', 'credito'], _F),
        [('Coloque a fonte da figura como IBGE 2022.', 'IBGE 2022')]),
    _op('figura', 'posicao-legenda', 'posição da legenda da figura', _FIG, 'dados.posicaoLegenda', 'escolha',
        ['posicao da legenda', 'lugar da legenda'],
        [('Coloque a posição da legenda no canto superior esquerdo.', 'superior-esquerda'),
         ('Posição da legenda: faixa.', 'faixa')],
        valores={'faixa': 'faixa', 'faixa inferior': 'faixa', 'inferior esquerdo': 'inferior-esquerda',
                 'inferior esquerda': 'inferior-esquerda', 'inferior direito': 'inferior-direita',
                 'inferior direita': 'inferior-direita', 'superior esquerdo': 'superior-esquerda',
                 'superior esquerda': 'superior-esquerda', 'superior direito': 'superior-direita',
                 'superior direita': 'superior-direita'},
        tambem=_SOBRE),
    _op('figura', 'fundo-legenda', 'fundo da legenda da figura', _FIG, 'dados.fundoLegenda', 'escolha',
        ['fundo da legenda'],
        [('Mude o fundo da legenda para vidro.', 'vidro'), ('Fundo da legenda: sombra.', 'sombra')],
        valores={'padrao': 'padrao', 'vidro': 'vidro', 'solido': 'solido', 'sombra': 'sombra'}, tambem=_SOBRE),
    _op('figura', 'contraste-legenda', 'contraste automático da legenda', _FIG, 'dados.contrasteAutomaticoLegenda',
        'liga', ['contraste automatico da legenda', 'contraste automatico'],
        [('Desative o contraste automático da legenda.', False), ('Ative o contraste automático.', True)],
        tambem={'dados.estiloLegenda': 'sobreposta', 'dados.fundoLegenda': 'vidro'}),
    *_porcento('figura', 'veu-legenda', 'véu da legenda', _FIG, 'dados.veuLegenda',
               ['veu da legenda', 'veu manual da legenda'], [('Coloque o véu da legenda em 40%.', 0.4)],
               0, 95, 0.65, relativo=[('Aumente o véu da legenda.', ('relativo', 0.1))], tambem=_VEU),
    _op('figura', 'rotulo-numero', 'rótulo "Figura N" na legenda', _FIG, 'dados.rotuloLegenda', 'liga',
        ['mostrar figura n', 'numero da figura', 'numeracao da figura'],
        [('Mostre o número da figura.', True), ('Tire a numeração da figura.', False)], tambem=_SOBRE),
    _op('figura', 'tela-cheia', 'figura ocupando a tela toda', _FIG, 'dados.sangria', 'liga',
        ['figura em tela cheia', 'imagem em tela cheia', 'figura em tela toda', 'imagem na tela toda',
         'figura na tela toda', 'figura ocupar a tela toda', 'imagem ocupar a tela toda', 'sangria da figura',
         'sangria da imagem'],
        [('Coloque a imagem em tela cheia.', True), ('Desative a sangria da figura.', False)]),
    _op('figura', 'rotulos-tela-cheia', 'rótulos do slide sobre a figura em tela cheia', _FIG,
        'dados.rotulosSangria', 'liga',
        ['rotulos na figura em tela cheia', 'rotulos na imagem em tela cheia', 'rotulos sobre a figura',
         'rotulos sobre a imagem', 'rotulos no bloco de figura'],
        [('Mostre os rótulos no bloco de figura.', True)], tambem=_CHEIA),
    _op('figura', 'foco', 'ponto de foco da imagem', _FIG, 'dados.focoImagem', 'escolha',
        ['foco da imagem', 'foco da figura', 'ponto de foco da imagem', 'ponto de foco da figura'],
        [('Coloque o foco da imagem no topo.', {'x': 0.5, 'y': 0}),
         ('Foco da figura no canto inferior direito.', {'x': 1, 'y': 1})],
        valores={'centro': {'x': 0.5, 'y': 0.5}, 'meio': {'x': 0.5, 'y': 0.5},
                 'topo': {'x': 0.5, 'y': 0}, 'cima': {'x': 0.5, 'y': 0}, 'base': {'x': 0.5, 'y': 1},
                 'baixo': {'x': 0.5, 'y': 1}, 'esquerda': {'x': 0, 'y': 0.5}, 'direita': {'x': 1, 'y': 0.5},
                 'superior esquerdo': {'x': 0, 'y': 0}, 'superior direito': {'x': 1, 'y': 0},
                 'inferior esquerdo': {'x': 0, 'y': 1}, 'inferior direito': {'x': 1, 'y': 1}},
        tambem=_CHEIA),
    _op('figura', 'ampliacao', 'ampliação da imagem em tela cheia', _FIG, 'dados.ampliacaoImagem', 'numero',
        ['ampliacao da imagem', 'ampliacao da figura', 'zoom da imagem', 'zoom da figura'],
        [('Coloque o zoom da imagem em 1,5.', 1.5), ('Aumente a ampliação da figura.', ('relativo', 0.2))],
        minimo=1, maximo=3, passo=0.2, padrao=1, tambem=_CHEIA),
    *_porcento('figura', 'tamanho', 'tamanho base da imagem', 'Bloco Figura › barra do bloco › Tamanho base',
               'dados.escalaImagem',
               ['tamanho da imagem', 'tamanho da figura', 'tamanho base da imagem', 'tamanho base da figura'],
               [('Coloque o tamanho da imagem em 80%.', 0.8)], 1, 200, 1,
               relativo=[('Diminua o tamanho da figura.', ('relativo', -0.1))]),
    _op('figura', 'alinhamento', 'alinhamento horizontal da imagem', _FIG, 'aparencia.alinhamento', 'escolha',
        ['alinhamento da imagem', 'alinhamento da figura', 'alinhamento horizontal da imagem',
         'alinhamento horizontal da figura', 'alinhe a imagem', 'alinhe a figura'],
        [('Alinhe a imagem à direita.', 'right'), ('Alinhamento da figura: esquerda.', 'left')],
        valores={'esquerda': 'left', 'centro': 'center', 'direita': 'right'}),
    _op('figura', 'alinhamento-vertical', 'alinhamento vertical da imagem', _FIG, 'aparencia.alinhamentoVertical',
        'escolha',
        ['alinhamento vertical da imagem', 'alinhamento vertical da figura', 'posicao vertical da imagem',
         'posicao vertical da figura'],
        [('Mude o alinhamento vertical da imagem para baixo.', 'bottom')],
        valores={'cima': 'top', 'topo': 'top', 'centro': 'center', 'meio': 'center', 'baixo': 'bottom',
                 'base': 'bottom'}),
    _op('figura', 'tikz-motor', 'motor de compilação TikZ', _FIG, 'dados.tikzMotor', 'escolha',
        ['motor tikz', 'motor do tikz', 'compilador tikz', 'compilador do tikz'],
        [('Mude o motor do TikZ para tex.', 'tex'), ('Motor TikZ: automático.', 'auto')],
        valores={'auto': 'auto', 'automatico': 'auto', 'proprio': 'proprio', 'tex': 'tex', 'latex': 'tex'}),
    _op('figura', 'tikz-opcoes', 'opções LaTeX da figura TikZ', _FIG, 'dados.opcoesLatex', 'texto',
        ['opcoes latex da figura', 'opcoes latex do tikz', 'opcoes do tikz'],
        [('Mude as opções do TikZ para "scale=1.5".', 'scale=1.5')]),
]

# --- vídeo ---

_DV = ('do video', 'no video')

VIDEO = [
    _op('video', 'url', 'endereço do vídeo', _VID, 'dados.url', 'texto',
        _de(['url', 'link', 'endereco'], _DV),
        [('Troque o link do vídeo para https://youtu.be/dQw4w9WgXcQ.', 'https://youtu.be/dQw4w9WgXcQ')]),
    _op('video', 'legenda', 'legenda do vídeo', _VID, 'dados.legenda', 'texto',
        ['legenda do video', 'legenda no video'],
        [('Mude a legenda do vídeo para Experimento de Young.', 'Experimento de Young')]),
    _op('video', 'capa', 'imagem de capa do vídeo', _VID, 'dados.poster', 'texto',
        _de(['capa', 'poster', 'imagem de capa'], _DV),
        [('Mude a capa do vídeo para imagens/capa.webp.', 'imagens/capa.webp')]),
    _op('video', 'repetir', 'repetição do vídeo', _VID, 'dados.loop', 'liga',
        ['loop do video', 'loop no video', 'video em loop', 'repeticao do video', 'repetir o video',
         'video repetindo'],
        [('Ative o loop do vídeo.', True), ('Desative a repetição do vídeo.', False),
         ('Coloque o vídeo em loop.', True)]),
    _op('video', 'mudo', 'vídeo iniciando mudo', _VID, 'dados.mudo', 'liga',
        ['video mudo', 'video no mudo', 'video do mudo', 'video silenciado', 'iniciar silenciado'],
        [('Coloque o vídeo no mudo.', True), ('Tire o vídeo do mudo.', False)]),
]

# --- texto vazado ---

_IMG = {'dados.fundo.tipo': 'imagem'}
_GRAD = {'dados.fundo.tipo': 'gradiente'}

VAZADO = [
    _op('vazado', 'texto', 'texto do vazado', _VAZ, 'dados.texto', 'texto',
        ['texto do vazado', 'texto do bloco vazado', 'texto do texto vazado', 'palavra do vazado',
         'palavra do texto vazado', 'frase do texto vazado'],
        [('Troque o texto do vazado para OCEANOS.', 'OCEANOS')]),
    _op('vazado', 'tipo-fundo', 'tipo de fundo do texto vazado', _VAZ, 'dados.fundo.tipo', 'escolha',
        _de(['tipo de fundo', 'fundo'], _V),
        [('Mude o fundo do texto vazado para gradiente.', 'gradiente'), ('Tipo de fundo do vazado: imagem.', 'imagem')],
        valores={'imagem': 'imagem', 'foto': 'imagem', 'cor': 'cor', 'cor solida': 'cor', 'gradiente': 'gradiente',
                 'degrade': 'gradiente'}),
    *_cor('cor-fundo', 'cor do fundo do texto vazado', 'dados.fundo.cor', _de(['cor do fundo', 'cor de fundo'], _V),
          ('Mude a cor do fundo do vazado para preto.', '#000000'), tambem={'dados.fundo.tipo': 'cor'}),
    *_cor('gradiente-inicio', 'cor inicial do gradiente', 'dados.fundo.gradiente.inicio',
          ['cor inicial do gradiente', 'primeira cor do gradiente', 'cor inicial do degrade',
           'primeira cor do degrade'],
          ('Mude a cor inicial do gradiente para azul.', '#1565c0'), tambem=_GRAD),
    *_cor('gradiente-fim', 'cor final do gradiente', 'dados.fundo.gradiente.fim',
          ['cor final do gradiente', 'segunda cor do gradiente', 'cor final do degrade', 'segunda cor do degrade'],
          ('Mude a cor final do degradê para roxo.', '#6a1b9a'), tambem=_GRAD),
    _op('vazado', 'angulo', 'ângulo do gradiente', _VAZ, 'dados.fundo.gradiente.angulo', 'numero',
        ['angulo do gradiente', 'angulo do degrade'],
        [('Coloque o ângulo do gradiente em 90.', 90), ('Aumente o ângulo do degradê.', ('relativo', 15))],
        minimo=-180, maximo=180, passo=15, padrao=135, tambem=_GRAD),
    _op('vazado', 'descricao', 'descrição alternativa da imagem do vazado', _VAZ, 'dados.fundo.alt', 'texto',
        _de(['descricao', 'descricao alternativa', 'texto alternativo', 'descricao da imagem'], _V),
        [('Mude a descrição da imagem do vazado para Ondas no mar.', 'Ondas no mar')]),
    _op('vazado', 'credito', 'crédito da imagem do vazado', _VAZ, 'dados.fundo.credito', 'texto',
        _de(['credito', 'credito da imagem'], _V),
        [('Coloque o crédito da imagem do vazado como NASA.', 'NASA')]),
    *_porcento('vazado', 'foco-x', 'foco horizontal da imagem do vazado', _VAZ, 'dados.fundo.foco.x',
               _de(['foco horizontal'], _V), [('Coloque o foco horizontal do vazado em 30%.', 0.3)], 0, 100, 0.5,
               palavras={'esquerda': 0, 'centro': 0.5, 'direita': 1}),
    *_porcento('vazado', 'foco-y', 'foco vertical da imagem do vazado', _VAZ, 'dados.fundo.foco.y',
               _de(['foco vertical'], _V), [('Foco vertical do vazado no topo.', 0)], 0, 100, 0.5,
               palavras={'topo': 0, 'cima': 0, 'centro': 0.5, 'base': 1, 'baixo': 1}),
    _op('vazado', 'familia', 'família tipográfica do vazado', _VAZ, 'dados.visual.familia', 'escolha',
        _de(['fonte', 'letra', 'tipo de letra', 'familia tipografica'], _V),
        [('Mude a fonte do vazado para monoespaçada.', 'mono'), ('Letra do texto vazado: corpo.', 'corpo')],
        valores={'titulo': 'titulo', 'corpo': 'corpo', 'mono': 'mono', 'monoespacada': 'mono'}),
    _op('vazado', 'tamanho', 'tamanho do texto vazado', _VAZ, 'dados.visual.tamanho', 'numero',
        _de(['tamanho', 'tamanho da letra', 'tamanho do texto', 'tamanho da fonte'], _V) + ['tamanho do texto vazado'],
        [('Coloque o tamanho do texto vazado em 20.', 20), ('Aumente o tamanho da letra do vazado.', ('relativo', 2))],
        minimo=1, maximo=40, passo=2, padrao=12),
    *_porcento('vazado', 'largura', 'largura máxima do texto vazado', _VAZ, 'dados.visual.largura',
               _de(['largura', 'largura maxima', 'largura do texto'], _V) + ['largura do texto vazado'],
               [('Coloque a largura do texto vazado em 70%.', 0.7)], 10, 100, 0.9,
               relativo=[('Diminua a largura do vazado.', ('relativo', -0.1))]),
    *_porcento('vazado', 'posicao-vertical', 'posição vertical do texto vazado', _VAZ, 'dados.visual.posicaoVertical',
               _de(['posicao vertical', 'altura do texto'], _V),
               [('Coloque a posição vertical do vazado em 20%.', 0.2), ('Posição vertical do vazado no topo.', 0)],
               0, 100, 0.5, palavras={'topo': 0, 'cima': 0, 'meio': 0.5, 'centro': 0.5, 'base': 1, 'baixo': 1}),
    _op('vazado', 'alinhamento', 'alinhamento do texto vazado', _VAZ, 'dados.visual.alinhamento', 'escolha',
        _de(['alinhamento', 'alinhamento do texto'], _V) + ['alinhamento do texto vazado', 'alinhe o texto vazado',
                                                          'alinhe o vazado'],
        [('Alinhe o texto vazado à esquerda.', 'esquerda'), ('Alinhamento do vazado: direita.', 'direita')],
        valores={'esquerda': 'esquerda', 'centro': 'centro', 'centralizado': 'centro', 'direita': 'direita'}),
    _op('vazado', 'peso', 'peso da letra do vazado', _VAZ, 'dados.visual.peso', 'escolha',
        _de(['peso', 'peso da letra', 'peso da fonte', 'espessura da letra'], _V),
        [('Mude o peso da letra do vazado para fino.', 300)],
        valores={**{str(p): p for p in range(100, 1000, 100)}, 'fino': 300, 'leve': 300, 'normal': 400,
                 'medio': 500, 'negrito': 700, 'grosso': 800, 'maximo': 900}),
    _op('vazado', 'peso-passo', 'peso da letra do vazado', _VAZ, 'dados.visual.peso', 'numero',
        _de(['peso', 'peso da letra', 'peso da fonte', 'espessura da letra'], _V),
        [('Aumente o peso da letra do vazado.', ('relativo', 100))], minimo=100, maximo=900, passo=100, padrao=800),
    _op('vazado', 'espacamento', 'espaçamento entre letras do vazado', _VAZ, 'dados.visual.espacamento', 'numero',
        _de(['espacamento', 'espacamento entre letras', 'espaco entre letras'], _V),
        [('Coloque o espaçamento entre letras do vazado em 0,2.', 0.2),
         ('Aumente o espaçamento do vazado.', ('relativo', 0.05))],
        minimo=-0.2, maximo=1, passo=0.05, padrao=0),
    _op('vazado', 'italico', 'itálico no texto vazado', _VAZ, 'dados.visual.italico', 'liga',
        _de(['italico'], _V) + ['vazado em italico', 'texto vazado em italico'],
        [('Coloque o texto vazado em itálico.', True), ('Tire o itálico do vazado.', False)]),
    _op('vazado', 'maiusculas', 'maiúsculas no texto vazado', _VAZ, 'dados.visual.maiusculas', 'liga',
        _de(['maiusculas'], _V) + ['vazado em maiusculas', 'texto vazado em maiusculas'],
        [('Coloque o vazado em maiúsculas.', True), ('Desative as maiúsculas do texto vazado.', False)]),
    *_cor('cor-veu', 'cor do véu do texto vazado', 'dados.veu.cor', _de(['cor do veu'], _V),
          ('Mude a cor do véu do vazado para branco.', '#ffffff')),
    *_porcento('vazado', 'veu', 'opacidade do véu do vazado', _VAZ, 'dados.veu.opacidade',
               _de(['veu', 'opacidade do veu'], _V) + ['opacidade do veu'],
               [('Coloque a opacidade do véu em 50%.', 0.5)], 0, 100, 0.7,
               relativo=[('Diminua o véu do vazado.', ('relativo', -0.1))]),
    _op('vazado', 'desfoque', 'desfoque da imagem do vazado', _VAZ, 'dados.efeitos.desfoque', 'numero',
        _de(['desfoque', 'borrao'], _V),
        [('Coloque o desfoque do vazado em 2.', 2), ('Aumente o desfoque do vazado.', ('relativo', 0.5))],
        minimo=0, maximo=4, passo=0.5, padrao=0),
    _op('vazado', 'saturacao', 'saturação da imagem do vazado', _VAZ, 'dados.efeitos.saturacao', 'numero',
        _de(['saturacao'], _V),
        [('Coloque a saturação do vazado em 0.', 0), ('Aumente a saturação do vazado.', ('relativo', 0.2))],
        minimo=0, maximo=2, passo=0.2, padrao=1),
    _op('vazado', 'matiz', 'matiz da imagem do vazado', _VAZ, 'dados.efeitos.matiz', 'numero', _de(['matiz'], _V),
        [('Coloque o matiz do vazado em -90.', -90)], minimo=-180, maximo=180, passo=15, padrao=0),
    *_porcento('vazado', 'vinheta', 'vinheta do vazado', _VAZ, 'dados.efeitos.vinheta', _de(['vinheta'], _V),
               [('Coloque a vinheta do vazado em 60%.', 0.6)], 0, 100, 0,
               relativo=[('Aumente a vinheta do vazado.', ('relativo', 0.1))]),
    _op('vazado', 'ken-burns', 'zoom lento (Ken Burns)', _VAZ, 'dados.movimento.kenBurns', 'liga',
        ['ken burns', 'zoom lento'] + _de(['ken burns', 'zoom lento'], _V),
        [('Ative o zoom lento no vazado.', True), ('Desative o Ken Burns.', False)]),
    _op('vazado', 'parallax', 'parallax do texto vazado', _VAZ, 'dados.movimento.parallax', 'liga',
        _de(['parallax'], _V),
        [('Ative o parallax no vazado.', True)]),
    _op('vazado', 'entrada', 'animação de entrada do texto vazado', _VAZ, 'dados.movimento.entrada', 'liga',
        _de(['animacao de entrada', 'animacao'], _V),
        [('Desative a animação de entrada do texto vazado.', False)]),
    _op('vazado', 'tela', 'uso do espaço pelo texto vazado', _VAZ, 'dados.tela.modo', 'escolha',
        ['uso do espaco do vazado', 'vazado em tela cheia', 'texto vazado em tela cheia', 'vazado na grade',
         'texto vazado na grade', 'modo de tela do vazado'],
        [('Mude o modo de tela do vazado para grade.', 'grade'),
         ('Modo de tela do vazado: automática.', 'automatica')],
        valores={'automatica': 'automatica', 'automatico': 'automatica', 'grade': 'grade'}),
    # "Mantenha o vazado na grade" e "vazado em tela cheia": o valor está no próprio nome.
    _op('vazado', 'tela-cheia', 'texto vazado em tela cheia', _VAZ, 'dados.tela.modo', 'escolha',
        ['vazado em tela cheia', 'vazado na tela cheia', 'vazado ocupar a tela toda'],
        [('Coloque o vazado em tela cheia.', 'automatica')],
        valores={'coloque': 'automatica', 'deixe': 'automatica', 'quero': 'automatica', 'ative': 'automatica',
                 'desative': 'grade', 'tire': 'grade'}),
    _op('vazado', 'na-grade', 'texto vazado dentro da grade', _VAZ, 'dados.tela.modo', 'escolha',
        ['vazado na grade', 'vazado dentro da grade'],
        [('Mantenha o vazado na grade.', 'grade')],
        valores={'coloque': 'grade', 'deixe': 'grade', 'mantenha': 'grade', 'quero': 'grade',
                 'tire': 'automatica'}),
    _op('vazado', 'rotulos', 'rótulos do slide sobre o texto vazado', _VAZ, 'dados.tela.rotulos', 'liga',
        ['rotulos no bloco vazado', 'rotulos do bloco vazado', 'rotulos sobre o vazado'],
        [('Mostre os rótulos no bloco vazado.', True), ('Esconda os rótulos do bloco vazado.', False)]),
]

# --- dispositivo ---

_AJUSTE = {'preencher': 'preencher', 'preencha': 'preencher', 'preenchida': 'preencher', 'inteira': 'inteira',
           'imagem inteira': 'inteira'}
_TROCA = ['aparelho para', 'tipo de aparelho', 'tipo do aparelho', 'tipo de dispositivo', 'tipo do dispositivo',
          'dispositivo para', 'mockup para', 'troque o aparelho', 'mude o aparelho', 'troque o dispositivo',
          'mude o dispositivo']


def _comportamento(nome, rotulo, sinonimos, exemplos):
    return _op('dispositivo', nome, rotulo, _DIS, 'dados.comportamento.%s' % nome, 'liga', sinonimos, exemplos)


DISPOSITIVO = [
    _op('dispositivo', 'aparelho', 'tipo de aparelho', _DIS, 'dados.aparelho', 'escolha', _TROCA,
        [('Troque o aparelho para notebook.', 'notebook'), ('Mude o dispositivo para tablet.', 'tablet'),
         ('Troque o aparelho para notebook e celular.', 'conjunto')],
        valores={'celular': 'celular', 'telefone': 'celular', 'smartphone': 'celular', 'tablet': 'tablet',
                 'notebook': 'notebook', 'laptop': 'notebook', 'conjunto': 'conjunto',
                 'notebook e celular': 'conjunto', 'celular e notebook': 'conjunto',
                 'notebook com celular': 'conjunto'}),
    _op('dispositivo', 'orientacao', 'orientação do aparelho', _DIS, 'dados.orientacao', 'escolha',
        _de(['orientacao'], _D) + ['celular em', 'celular na', 'tablet em', 'tablet na', 'aparelho em',
                                   'aparelho na'],
        [('Coloque o celular em paisagem.', 'paisagem'), ('Orientação do tablet: retrato.', 'retrato'),
         ('Deixe o celular na horizontal.', 'paisagem')],
        valores={'retrato': 'retrato', 'vertical': 'retrato', 'em pe': 'retrato', 'paisagem': 'paisagem',
                 'horizontal': 'paisagem', 'deitado': 'paisagem'}),
    _op('dispositivo', 'cor', 'cor do aparelho', _DIS, 'dados.cor', 'escolha',
        _de(['cor'], _D),
        [('Mude a cor do celular para dourado.', 'dourado'), ('Cor do aparelho: preto.', 'preto')],
        valores={'titanio': 'titanio', 'preto': 'preto', 'preta': 'preto', 'branco': 'branco', 'branca': 'branco',
                 'azul': 'azul', 'dourado': 'dourado', 'dourada': 'dourado'}),
    _op('dispositivo', 'descricao-tela', 'descrição alternativa da tela', _DIS, 'dados.telas.principal.alt', 'texto',
        ['descricao da tela', 'texto alternativo da tela', 'descricao alternativa da tela'],
        [('Mude a descrição da tela para Aplicativo de mapas.', 'Aplicativo de mapas')]),
    _op('dispositivo', 'descricao-tela-2', 'descrição alternativa da tela do celular (conjunto)', _DIS,
        'dados.telas.secundaria.alt', 'texto',
        ['descricao da tela secundaria', 'descricao da segunda tela', 'texto alternativo da segunda tela'],
        [('Mude a descrição da segunda tela para Menu do aplicativo.', 'Menu do aplicativo')]),
    _op('dispositivo', 'ajuste-tela', 'ajuste da imagem na tela', _DIS, 'dados.telas.principal.ajuste', 'escolha',
        ['imagem na tela do aparelho', 'imagem na tela do celular', 'imagem na tela do tablet',
         'imagem na tela do notebook', 'ajuste da tela', 'ajuste da imagem na tela', 'imagem da tela'],
        [('Ajuste da tela: inteira.', 'inteira'), ('Faça a imagem da tela preencher.', 'preencher')],
        valores=_AJUSTE),
    _op('dispositivo', 'ajuste-tela-2', 'ajuste da imagem na segunda tela', _DIS, 'dados.telas.secundaria.ajuste',
        'escolha', ['ajuste da segunda tela', 'ajuste da tela secundaria', 'imagem na segunda tela'],
        [('Ajuste da segunda tela: inteira.', 'inteira')], valores=_AJUSTE),
    _op('dispositivo', 'rotacao', 'rotação do aparelho', _DIS, 'dados.pose.rotacao', 'numero',
        _de(['rotacao', 'giro'], _D) + ['gire o celular', 'gire o aparelho', 'gire o notebook', 'gire o tablet'],
        [('Gire o celular para -30 graus.', -30), ('Aumente a rotação do aparelho.', ('relativo', 15))],
        minimo=-180, maximo=180, passo=15, padrao=25),
    _op('dispositivo', 'inclinacao', 'inclinação do aparelho', _DIS, 'dados.pose.inclinacao', 'numero',
        _de(['inclinacao'], _D),
        [('Coloque a inclinação do celular em 20.', 20), ('Diminua a inclinação do aparelho.', ('relativo', -10))],
        minimo=-90, maximo=90, passo=10, padrao=0),
    _op('dispositivo', 'abertura', 'abertura do notebook', _DIS, 'dados.pose.abertura', 'numero',
        ['abertura do notebook', 'abertura da tampa', 'abertura do laptop'],
        [('Coloque a abertura do notebook em 90.', 90)], minimo=0, maximo=180, passo=10, padrao=115),
    _op('dispositivo', 'tamanho', 'tamanho do aparelho', _DIS, 'dados.tamanho', 'numero',
        _de(['tamanho'], _D),
        [('Coloque o tamanho do celular em 150%.', 150), ('Aumente o tamanho do aparelho.', ('relativo', 10))],
        minimo=30, maximo=400, passo=10, padrao=100),
    *_porcento('dispositivo', 'posicao-x', 'posição horizontal do aparelho', _DIS, 'dados.deslocamento.x',
               _de(['posicao horizontal', 'deslocamento horizontal'], _D),
               [('Coloque a posição horizontal do celular em -30.', -0.3)], -100, 100, 0,
               palavras={'centro': 0}),
    *_porcento('dispositivo', 'posicao-y', 'posição vertical do aparelho', _DIS, 'dados.deslocamento.y',
               _de(['posicao vertical', 'deslocamento vertical'], _D),
               [('Posição vertical do aparelho em 25%.', 0.25)], -100, 100, 0, palavras={'centro': 0}),
    *_porcento('dispositivo', 'reflexo', 'reflexo da tela do aparelho', _DIS, 'dados.reflexo',
               _de(['reflexo'], _D) + _de(['reflexo'], ('da tela',)),
               [('Coloque o reflexo do celular em 10%.', 0.1)], 0, 20, 0.05, passo=2,
               relativo=[('Diminua o reflexo da tela.', ('relativo', -0.02))]),
    _op('dispositivo', 'sombra', 'sombra de apoio do aparelho', _DIS, 'dados.sombra', 'liga',
        _de(['sombra', 'sombra de apoio'], _D) + ['sombra de apoio'],
        [('Tire a sombra do celular.', False), ('Ative a sombra de apoio.', True)]),
    _op('dispositivo', 'fundo', 'fundo do bloco dispositivo', _DIS, 'dados.fundo', 'escolha',
        _de(['fundo', 'fundo atras'], _D),
        [('Mude o fundo do dispositivo para degradê.', 'degrade'), ('Fundo do celular: transparente.', 'transparente')],
        valores={'claro': 'claro', 'escuro': 'escuro', 'degrade': 'degrade', 'gradiente': 'degrade',
                 'transparente': 'transparente'}),
    _op('dispositivo', 'tela-cheia', 'aparelho preenchendo o slide', _DIS, 'dados.sangria', 'liga',
        ['aparelho em tela cheia', 'dispositivo em tela cheia', 'celular em tela cheia', 'notebook em tela cheia',
         'tablet em tela cheia', 'aparelho preencher o slide', 'sangria do aparelho', 'sangria do dispositivo'],
        [('Coloque o celular em tela cheia.', True), ('Desative a sangria do aparelho.', False)]),
    _op('dispositivo', 'rotulos', 'rótulos do slide com o aparelho em tela cheia', _DIS, 'dados.rotulosSangria',
        'liga', ['rotulos no bloco dispositivo', 'rotulos sobre o aparelho', 'rotulos no bloco de dispositivo'],
        [('Mostre os rótulos no bloco dispositivo.', True)], tambem={'dados.sangria': True}),
    _comportamento('travar', 'travamento do giro na apresentação',
                   ['trava de giro', 'travar o giro', 'giro travado', 'travar o aparelho', 'travar o celular'],
                   [('Ative a trava de giro.', True), ('Desative a trava de giro do aparelho.', False)]),
    _comportamento('inclinarComMouse', 'aparelho acompanhando o mouse',
                   ['acompanhar o mouse', 'seguir o mouse', 'inclinar com o mouse', 'acompanhando o mouse'],
                   [('Ative o acompanhar o mouse no celular.', True), ('Desative o seguir o mouse.', False)]),
    _comportamento('flutuar', 'aparelho flutuando',
                   ['aparelho flutuar', 'aparelho flutuando', 'celular flutuar', 'celular flutuando',
                    'tablet flutuando', 'notebook flutuando', 'flutuacao do aparelho', 'flutuacao do celular',
                    'efeito flutuar'],
                   [('Coloque o celular flutuando.', True), ('Desative a flutuação do aparelho.', False)]),
]

OPCOES = FIGURA + VIDEO + VAZADO + DISPOSITIVO
