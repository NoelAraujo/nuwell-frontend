"""Opções dos blocos de texto: título, texto, caixa e lista."""

from ._comum import OCULTAR

_CORES = {
    'azul': '#1d4ed8', 'azul escuro': '#1e3a8a', 'azul claro': '#dbeafe',
    'verde': '#15803d', 'verde escuro': '#14532d', 'verde claro': '#dcfce7',
    'vermelho': '#b91c1c', 'vermelha': '#b91c1c', 'vermelho claro': '#fee2e2',
    'amarelo': '#facc15', 'amarela': '#facc15', 'amarelo claro': '#fef9c3',
    'laranja': '#c2410c', 'roxo': '#7e22ce', 'roxa': '#7e22ce', 'rosa': '#be185d',
    'turquesa': '#0f766e', 'petroleo': '#256779', 'marrom': '#78350f',
    'cinza': '#475569', 'cinza claro': '#f1f5f9', 'preto': '#111111', 'preta': '#111111',
    'branco': '#ffffff', 'branca': '#ffffff',
}
_ALINHAR = {
    'esquerda': 'left', 'direita': 'right', 'centro': 'center', 'centralize': 'center', 'centralizar': 'center',
    'centralizado': 'center', 'centralizada': 'center', 'centralizados': 'center', 'justificado': 'justify',
    'justificada': 'justify', 'justificar': 'justify', 'justifique': 'justify',
}
_VERTICAL = {'topo': 'top', 'em cima': 'top', 'cima': 'top', 'meio': 'center', 'centro': 'center',
             'base': 'bottom', 'embaixo': 'bottom', 'baixo': 'bottom', 'rodape': 'bottom'}


def _o(bloco, nome, rotulo, caminho, tipo, sinonimos, exemplos, onde, **extra):
    return dict({'id': '%s.%s' % (bloco, nome), 'rotulo': rotulo, 'onde': onde, 'escopo': 'bloco', 'bloco': bloco,
                 'caminho': caminho, 'tipo': tipo, 'sinonimos': sinonimos, 'exemplos': exemplos}, **extra)


def _cor(bloco, nome, rotulo, caminho, sinonimos, exemplos, onde, valores=_CORES, **extra):
    return _o(bloco, nome, rotulo, caminho, 'escolha', sinonimos, exemplos, onde, valores=valores, **extra)


def _numero(bloco, nome, rotulo, caminho, sinonimos, exemplos, onde, minimo, maximo, passo, padrao, **extra):
    return _o(bloco, nome, rotulo, caminho, 'numero', sinonimos, exemplos, onde,
              minimo=minimo, maximo=maximo, passo=passo, padrao=padrao, **extra)


# --- Título -------------------------------------------------------------------
_T = 'Estúdio do título › '
_ESTILO = 'aparencia.titulo.'
_COR_OU_TEMA = dict(_CORES, **{'do tema': '', 'padrao': ''})

OPCOES = [
    _cor('titulo', 'cor', 'cor do título', _ESTILO + 'titleColor',
         ['cor do titulo', 'cor no titulo', 'cor da letra do titulo'],
         [('Mude a cor do título para azul.', '#1d4ed8'), ('Volte a cor do título para a do tema.', '')],
         _T + 'Cor do título', valores=_COR_OU_TEMA, tambem={'aparencia.corTexto': ''}),
    _cor('titulo', 'cor_subtitulo', 'cor do subtítulo', _ESTILO + 'subtitleColor',
         ['cor do subtitulo', 'cor no subtitulo', 'cor da letra do subtitulo'],
         [('Deixe a cor do subtítulo cinza.', '#475569')],
         _T + 'Cor do subtítulo', valores=_COR_OU_TEMA, tambem={'aparencia.corSecundaria': ''}),
    _cor('titulo', 'fundo', 'cor de fundo do título', _ESTILO + 'background',
         ['fundo do titulo', 'fundo no titulo', 'cor de fundo do titulo', 'cor do fundo do titulo',
          'fundo do bloco de titulo'],
         [('Mude o fundo do título para azul claro.', '#dbeafe'), ('Mude a cor de fundo do título para preto.', '#111111')],
         _T + 'Cor de fundo', valores=dict(_CORES, **{'remova': '', 'tire': '', 'sem': ''}),
         tambem={'aparencia.corFundo': ''}),
    _numero('titulo', 'opacidade_fundo', 'opacidade do fundo do título', _ESTILO + 'bgAlpha',
            ['opacidade do fundo do titulo'], [('Coloque a opacidade do fundo do título em 60.', 60)],
            _T + 'Cor de fundo › Opacidade do fundo', 0, 100, 5, 100),
    _o('titulo', 'alinhamento', 'alinhamento do título', 'aparencia.alinhamento', 'escolha',
       ['alinhamento do titulo', 'alinhamento no titulo', 'alinhe o titulo', 'alinhar o titulo'],
       [('Alinhe o título à direita.', 'right'), ('Deixe o alinhamento do título no centro.', 'center')],
       _T + 'Alinhamento', valores=_ALINHAR),
    _o('titulo', 'vertical', 'posição vertical do título', _ESTILO + 'vertical', 'escolha',
       ['posicao vertical do titulo', 'alinhamento vertical do titulo'],
       [('Coloque a posição vertical do título no topo.', 'start')],
       _T + 'Posição vertical',
       valores={'topo': 'start', 'cima': 'start', 'meio': 'center', 'centro': 'center', 'base': 'end',
                'embaixo': 'end', 'baixo': 'end'}),
    _numero('titulo', 'distancia', 'distância entre título e subtítulo', _ESTILO + 'gap',
            ['distancia entre o titulo e o subtitulo', 'espaco entre o titulo e o subtitulo',
             'espaco entre titulo e subtitulo', 'distancia do subtitulo'],
            [('Aumente o espaço entre o título e o subtítulo.', ('relativo', 0.2))],
            _T + 'Distância', 0, 2, 0.2, 1.2),
    _numero('titulo', 'respiro', 'respiro nas bordas do título', _ESTILO + 'padding',
            ['respiro do titulo', 'respiro no titulo', 'respiro nas bordas do titulo', 'margem interna do titulo'],
            [('Coloque o respiro do título em 48.', 48)], _T + 'Respiro nas bordas', 0, 80, 4, 32),
    _numero('titulo', 'entrelinha', 'entrelinha do título', _ESTILO + 'lineHeight',
            ['entrelinha do titulo', 'entrelinhas do titulo'],
            [('Mude a entrelinha do título para 1,2.', 1.2)], _T + 'Espaçamento › Entrelinha do título',
            1, 1.6, 0.04, 1.08),
    _numero('titulo', 'entrelinha_subtitulo', 'entrelinha do subtítulo', _ESTILO + 'subtitleLineHeight',
            ['entrelinha do subtitulo', 'entrelinhas do subtitulo'],
            [('Aumente a entrelinha do subtítulo.', ('relativo', 0.1))], _T + 'Espaçamento › Entrelinha do subtítulo',
            1.1, 2, 0.1, 1.5),
    _o('titulo', 'equilibrar', 'equilibrar as linhas do título', _ESTILO + 'balanced', 'liga',
       ['equilibrio das linhas do titulo', 'linhas equilibradas no titulo', 'equilibrar as linhas do titulo',
        'equilibrar linhas do titulo'],
       [('Ative o equilíbrio das linhas do título.', True)], _T + 'Quebras de linha › Equilibrar linhas'),
    _numero('titulo', 'visibilidade', 'visibilidade do título', _ESTILO + 'opacity',
            ['opacidade do titulo', 'visibilidade do titulo'],
            [('Coloque a opacidade do título em 70.', 70)], _T + 'Acabamento › Visibilidade', 30, 100, 10, 100),
    _numero('titulo', 'arredondamento', 'arredondamento do bloco de título', _ESTILO + 'radius',
            ['arredondamento do titulo', 'cantos do titulo', 'cantos do bloco de titulo'],
            [('Coloque o arredondamento do título em 16.', 16)], _T + 'Acabamento › Arredondamento', 0, 32, 4, 0),
    _o('titulo', 'contorno', 'contorno do título', _ESTILO + 'border', 'liga',
       ['contorno do titulo', 'contorno no titulo', 'borda do titulo', 'borda no titulo'],
       [('Coloque um contorno no título.', True), ('Tire a borda do título.', False)],
       _T + 'Acabamento › Mostrar contorno'),
    _cor('titulo', 'cor_destaque_palavras', 'cor de destaque das palavras do título', _ESTILO + 'accentColor',
         ['cor de destaque do titulo', 'cor do destaque no titulo', 'cor das palavras destacadas do titulo'],
         [('Mude a cor de destaque do título para laranja.', '#c2410c')], _T + 'Destaque de palavras › Cor de destaque'),
    _cor('titulo', 'cor_marca_texto', 'cor do marca-texto do título', _ESTILO + 'highlightColor',
         ['cor do marca-texto do titulo', 'cor do marca texto do titulo', 'marca-texto do titulo'],
         [('Mude a cor do marca-texto do título para amarelo.', '#facc15')],
         _T + 'Destaque de palavras › Cor do marca-texto'),
    _o('titulo', 'subtitulo_visivel', 'subtítulo oculto', 'dados.semSubtitulo', 'escolha',
       ['o subtitulo', 'subtitulo visivel'],
       [('Esconda o subtítulo.', True), ('Mostre o subtítulo.', False)], _T + 'Mostrar subtítulo',
       valores=OCULTAR),
    _o('titulo', 'descricao', 'descrição acessível do título', 'dados.descricao', 'texto',
       ['descricao acessivel do titulo', 'texto alternativo do titulo', 'descricao para leitor de tela do titulo'],
       [('Defina a descrição acessível do título como: Capa da aula de grafos', 'Capa da aula de grafos')],
       _T + 'Descrição acessível'),
]

# Receitas de espaçamento e combinações de cores: um botão que grava vários campos.
for _nome, _sin, _padding, _gap, _linha, _sub in (
        ('compacto', 'compacto', 16, 0.6, 1.02, 1.3), ('padrao', 'padrao', 32, 1.2, 1.08, 1.5),
        ('arejado', 'arejado', 48, 1.6, 1.2, 1.7)):
    OPCOES.append(_o(
        'titulo', 'espacamento_' + _nome, 'espaçamento %s do título' % _sin, _ESTILO + 'padding', 'escolha',
        ['espacamento do titulo', 'o titulo mais ' + _sin, 'titulo com espacamento'],
        [('Mude o espaçamento do título para %s.' % ('padrão' if _nome == 'padrao' else _sin), _padding)],
        _T + 'Espaçamento', valores={_sin: _padding},
        tambem={_ESTILO + 'gap': _gap, _ESTILO + 'lineHeight': _linha, _ESTILO + 'subtitleLineHeight': _sub}))

for _nome, _rotulo, _texto, _sub, _fundo in (
        ('areia', 'Areia', '#4c352c', '#60483c', '#eee5d2'), ('noite', 'Noite', '#ffffff', '#d1e7ed', '#26383f')):
    OPCOES.append(_o(
        'titulo', 'paleta_' + _nome, 'combinação de cores %s no título' % _rotulo, _ESTILO + 'background', 'escolha',
        ['paleta do titulo', 'combinacao de cores do titulo', 'combinacao de cores no titulo', 'paleta no titulo'],
        [('Mude a paleta do título para %s.' % _rotulo, _fundo)], _T + 'Combinações de cores', valores={_nome: _fundo},
        tambem={_ESTILO + 'titleColor': _texto, _ESTILO + 'subtitleColor': _sub, _ESTILO + 'bgAlpha': 100,
                _ESTILO + 'opacity': 100, 'aparencia.corTexto': '', 'aparencia.corSecundaria': '',
                'aparencia.corFundo': ''}))

# --- Texto --------------------------------------------------------------------
_X = 'Estúdio de texto › '
OPCOES += [
    _cor('texto', 'cor', 'cor do parágrafo', 'aparencia.corTexto',
         ['cor do paragrafo', 'cor do bloco de texto', 'cor da letra do paragrafo', 'cor da letra do bloco de texto'],
         [('Mude a cor do parágrafo para azul.', '#1d4ed8')], _X + 'Cores › Cor do texto'),
    _cor('texto', 'cor_realce', 'cor do realce do parágrafo', 'aparencia.corSecundaria',
         ['cor do realce do paragrafo', 'cor do realce do bloco de texto', 'cor do destaque do paragrafo',
          'cor de destaque do bloco de texto'],
         [('Mude a cor do realce do parágrafo para amarelo.', '#facc15')], _X + 'Cores › Realce'),
    _cor('texto', 'fundo', 'fundo do parágrafo', 'aparencia.corFundo',
         ['fundo do paragrafo', 'fundo no paragrafo', 'fundo do bloco de texto', 'fundo no bloco de texto',
          'cor de fundo do paragrafo', 'cor de fundo do bloco de texto'],
         [('Mude o fundo do parágrafo para amarelo claro.', '#fef9c3')], _X + 'Cores › Fundo'),
    _o('texto', 'alinhamento', 'alinhamento do parágrafo', 'aparencia.alinhamento', 'escolha',
       ['alinhamento do paragrafo', 'alinhamento do bloco de texto', 'alinhe o paragrafo', 'alinhe o bloco de texto',
        'o paragrafo'],
       [('Justifique o paragrafo.', 'justify'), ('Alinhe o bloco de texto à direita.', 'right')],
       _X + 'Espaçamento › Alinhamento', valores=_ALINHAR),
    _o('texto', 'vertical', 'alinhamento vertical do parágrafo', 'aparencia.alinhamentoVertical', 'escolha',
       ['alinhamento vertical do paragrafo', 'alinhamento vertical do bloco de texto',
        'posicao vertical do paragrafo', 'posicao vertical do bloco de texto'],
       [('Coloque o alinhamento vertical do parágrafo no topo.', 'top')],
       _X + 'Espaçamento › Alinhamento vertical', valores=_VERTICAL),
    _numero('texto', 'entrelinha', 'entrelinha do parágrafo', 'aparencia.espaco',
            ['entrelinha do paragrafo', 'entrelinha do bloco de texto', 'espacamento do paragrafo',
             'espacamento entre as linhas do paragrafo', 'espacamento do bloco de texto'],
            [('Aumente a entrelinha do parágrafo.', ('relativo', 0.1))], _X + 'Espaçamento › Entrelinha',
            0, 2, 0.1, 0),
]

# --- Caixa --------------------------------------------------------------------
_C = 'Estúdio da caixa › '
OPCOES += [
    _o('caixa', 'estilo', 'estilo da caixa', 'dados.estilo', 'escolha',
       ['estilo da caixa', 'tipo da caixa', 'a caixa em', 'a caixa para', 'a caixa como'],
       [('Transforme a caixa em alerta.', 'alerta'), ('Mude o estilo da caixa para exemplo.', 'exemplo')],
       _C + 'Estilo', valores={'normal': 'normal', 'alerta': 'alerta', 'atencao': 'alerta', 'exemplo': 'exemplo'}),
    _o('caixa', 'visual', 'visual da caixa', 'dados.visual', 'escolha',
       ['visual da caixa', 'aparencia da caixa', 'a caixa com', 'formato da caixa'],
       [('Deixe a caixa com sombra.', 'sombra'), ('Mude o visual da caixa para sublinhado.', 'sublinhado')],
       _C + 'Visual', valores={
           'moldura': 'moldura', 'sublinhado': 'sublinhado', 'sombra': 'sombra',
           'faixa': 'faixa', 'cantoneiras': 'cantoneiras', 'tonal': 'tonal',
           'capsula': 'capsula', 'regua': 'regua',
       }),
    _cor('caixa', 'fundo', 'cor de fundo da caixa', 'aparencia.corFundo',
         ['fundo da caixa', 'fundo na caixa', 'cor de fundo da caixa', 'cor do fundo da caixa'],
         [('Mude o fundo da caixa para verde claro.', '#dcfce7')], _C + 'Cores › Fundo'),
    _cor('caixa', 'cor', 'cor do título da caixa', 'aparencia.corTexto',
         ['cor do titulo da caixa', 'cor do texto da caixa', 'cor da letra da caixa'],
         [('Mude a cor do título da caixa para vermelho.', '#b91c1c')], _C + 'Cores › Cor do título'),
    _cor('caixa', 'borda', 'cor da borda da caixa', 'aparencia.borda',
         ['borda da caixa', 'cor da borda da caixa', 'cor da moldura da caixa'],
         [('Mude a cor da borda da caixa para roxo.', '#7e22ce')], _C + 'Cores › Cor da borda'),
    _o('caixa', 'alinhamento', 'alinhamento da caixa', 'aparencia.alinhamento', 'escolha',
       ['alinhamento da caixa', 'alinhe a caixa', 'alinhe o texto da caixa', 'alinhamento do texto da caixa'],
       [('Alinhe o texto da caixa ao centro.', 'center')], _C + 'Espaçamento › Alinhamento', valores=_ALINHAR),
    _o('caixa', 'vertical', 'alinhamento vertical da caixa', 'aparencia.alinhamentoVertical', 'escolha',
       ['alinhamento vertical da caixa', 'posicao vertical da caixa', 'alinhamento vertical do texto da caixa'],
       [('Coloque o alinhamento vertical da caixa no meio.', 'center')],
       _C + 'Espaçamento › Alinhamento vertical', valores=_VERTICAL),
    _numero('caixa', 'espacamento', 'espaçamento da caixa', 'aparencia.espaco',
            ['espacamento da caixa', 'espaco da caixa', 'espacamento dentro da caixa'],
            [('Coloque o espaçamento da caixa em 0,8.', 0.8)], _C + 'Espaçamento', 0, 2, 0.1, 0),
]

# --- Lista --------------------------------------------------------------------
_L = 'Estúdio da lista › '
OPCOES += [
    # Antes de `numerada`: com o mesmo sinônimo, o estilo vence quando a frase diz qual é.
    _o('lista', 'estilo_numero', 'estilo dos números da lista', 'dados.estiloNumero', 'escolha',
       ['estilo da numeracao', 'estilo de numeracao', 'tipo de numeracao', 'numeracao da lista',
        'numeracao na lista', 'numere a lista com', 'numeros da lista'],
       [('Mude a numeração da lista para romana.', 'i.'), ('Mude o estilo da numeração para letras.', 'a)')],
       _L + 'Marcadores › Estilo do número',
       valores={'a)': 'a)', 'letras': 'a)', 'letras minusculas': 'a)', 'letras maiusculas': 'A.',
                'romanos': 'i.', 'romana': 'i.', 'romano': 'i.', 'parenteses': '1)', 'arabicos': '1.',
                'numeros com ponto': '1.'},
       tambem={'dados.ordenada': True}),
    _o('lista', 'numerada', 'numeração da lista', 'dados.ordenada', 'escolha',
       ['numeracao da lista', 'numeracao na lista', 'numeros na lista', 'numeracao nos itens', 'numeros nos itens',
        'lista numerada'],
       [('Tire a numeração da lista.', False), ('Coloque números nos itens.', True)], _L + 'Marcadores',
       valores={'coloque': True, 'use': True, 'ative': True, 'ligue': True, 'tire': False, 'remova': False,
                'desative': False, 'desligue': False, 'sem': False}),
    _o('lista', 'numerar', 'numeração da lista', 'dados.ordenada', 'escolha',
       ['a lista', 'os itens da lista', 'os itens'],
       [('Numere os itens da lista.', True)], _L + 'Marcadores',
       valores={'numere': True, 'numerar': True, 'enumere': True, 'enumerar': True, 'numerada': True}),
    _o('lista', 'marcador', 'símbolo dos marcadores da lista', 'dados.marcador', 'escolha',
       ['marcador da lista', 'marcadores da lista', 'simbolo da lista', 'simbolo dos itens', 'marcador dos itens',
        'marcadores dos itens'],
       [('Use seta como marcador da lista.', 'seta'), ('Tire os marcadores da lista.', 'nenhum')],
       _L + 'Marcadores › Símbolo',
       valores={'ponto': 'ponto', 'pontos': 'ponto', 'bolinha': 'ponto', 'bolinhas': 'ponto', 'traco': 'traco',
                'tracos': 'traco', 'travessao': 'traco', 'seta': 'seta', 'setas': 'seta', 'check': 'check',
                'visto': 'check', 'nenhum': 'nenhum', 'tire': 'nenhum', 'remova': 'nenhum', 'sem': 'nenhum'},
       tambem={'dados.ordenada': False}),
    _cor('lista', 'cor_marcador', 'cor dos marcadores da lista', 'dados.corMarcador',
         ['cor do marcador', 'cor dos marcadores', 'cor do marcador da lista', 'cor dos marcadores da lista',
          'cor das bolinhas'],
         [('Mude a cor dos marcadores da lista para laranja.', '#c2410c')], _L + 'Cores › Cor do marcador'),
    _numero('lista', 'inicio', 'número inicial da lista', 'dados.inicio',
            ['comece a lista', 'comece a numeracao', 'inicio da numeracao', 'numero inicial da lista',
             'numeracao da lista em', 'numeracao comece'],
            [('Comece a numeração no 5.', 5)], _L + 'Marcadores › Começar em', 0, 999, 1, 1,
            tambem={'dados.ordenada': True}),
    _o('lista', 'tamanho_titulo', 'tamanho do título da lista', 'dados.tamanhoTitulo', 'escolha',
       ['tamanho do titulo da lista', 'titulo da lista'],
       [('Deixe o título da lista menor.', 'menor')], _L + 'Título › Tamanho',
       valores={'menor': 'menor', 'igual': 'igual', 'mesmo tamanho': 'igual', 'maior': 'maior'}),
    _numero('lista', 'espaco_titulo', 'espaço abaixo do título da lista', 'dados.espacoTitulo',
            ['espaco abaixo do titulo da lista', 'espaco do titulo da lista', 'espaco entre o titulo e a lista',
             'espaco entre o titulo e os itens'],
            [('Aumente o espaço abaixo do título da lista.', ('relativo', 0.1))], _L + 'Título › Espaço',
            0, 2, 0.1, 0.4),
    _o('lista', 'colunas', 'colunas da lista', 'dados.colunas', 'escolha',
       ['colunas da lista', 'colunas na lista', 'a lista em'],
       [('Coloque a lista em duas colunas.', 2), ('Volte a lista em uma coluna.', 1)],
       _L + 'Espaçamento › Colunas',
       valores={'duas colunas': 2, '2 colunas': 2, 'duas': 2, 'uma coluna': 1, '1 coluna': 1}),
    _o('lista', 'disposicao', 'direção da lista', 'dados.disposicao', 'escolha',
       ['disposicao da lista', 'direcao da lista', 'itens da lista', 'a lista'],
       [('Coloque a lista na horizontal.', 'horizontal'), ('Deixe os itens da lista lado a lado.', 'horizontal')],
       _L + 'Espaçamento › Direção',
       valores={'horizontal': 'horizontal', 'lado a lado': 'horizontal', 'vertical': 'vertical',
                'um embaixo do outro': 'vertical'}),
    _o('lista', 'separador', 'separador da lista horizontal', 'dados.separador', 'escolha',
       ['separador da lista', 'separador dos itens', 'separacao dos itens'],
       [('Use ponto como separador dos itens.', 'ponto')], _L + 'Espaçamento › Separador',
       valores={'barra': 'barra', 'ponto': 'ponto', 'espaco': 'espaco'}, tambem={'dados.disposicao': 'horizontal'}),
    _o('lista', 'solucoes', 'quando as soluções da lista aparecem', 'dados.solucoes', 'escolha',
       ['solucoes da lista', 'solucoes dos itens', 'respostas da lista', 'respostas dos itens'],
       [('Mostre as soluções da lista no fim.', 'fim'), ('Esconda as respostas da lista.', 'ocultas')],
       _L + 'Itens › Soluções',
       valores={'fim': 'fim', 'final': 'fim', 'cada item': 'cada', 'cada um': 'cada', 'esconda': 'ocultas',
                'oculte': 'ocultas', 'ocultas': 'ocultas', 'escondidas': 'ocultas'}),
    _numero('lista', 'espacamento', 'espaçamento entre os itens da lista', 'aparencia.espaco',
            ['espaco entre os itens', 'espacamento entre os itens', 'espacamento da lista', 'espaco da lista'],
            [('Aumente o espaço entre os itens.', ('relativo', 0.1))], _L + 'Espaçamento', 0, 1.2, 0.1, 0.3),
    _o('lista', 'alinhamento', 'alinhamento da lista', 'aparencia.alinhamento', 'escolha',
       ['alinhamento da lista', 'alinhe a lista', 'alinhe os itens da lista'],
       [('Centralize a lista pelo alinhamento da lista no centro.', 'center'), ('Alinhe a lista à esquerda.', 'left')],
       _L + 'Espaçamento › Alinhamento', valores=_ALINHAR),
    _o('lista', 'vertical', 'alinhamento vertical da lista', 'aparencia.alinhamentoVertical', 'escolha',
       ['alinhamento vertical da lista', 'posicao vertical da lista'],
       [('Coloque o alinhamento vertical da lista no meio.', 'center')],
       _L + 'Espaçamento › Alinhamento vertical', valores=_VERTICAL),
    _cor('lista', 'cor', 'cor do texto da lista', 'aparencia.corTexto',
         ['cor do texto da lista', 'cor da letra da lista', 'cor dos itens', 'cor da lista'],
         [('Mude a cor do texto da lista para azul escuro.', '#1e3a8a')], _L + 'Cores › Cor do texto'),
    _cor('lista', 'cor_titulo', 'cor do título da lista', 'aparencia.corSecundaria',
         ['cor do titulo da lista', 'cor do titulo na lista'],
         [('Mude a cor do título da lista para verde.', '#15803d')], _L + 'Cores › Cor do título'),
]
