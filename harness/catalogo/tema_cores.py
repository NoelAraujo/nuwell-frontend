"""Configurações globais › tema, cor de destaque e fundo da tela cheia (entorno da apresentação)."""

_TEMA = 'Configurações globais › Tema claro / escuro'
_DESTAQUE = 'Configurações globais › Cor de destaque'
_ENTORNO = 'Configurações globais › Fundo e marca na tela cheia'

_CANTOS = {}
for _valor, _vertical, _lado in (
        ('top-left', ('superior', 'cima', 'alto', 'topo'), ('esquerdo', 'esquerda')),
        ('top-right', ('superior', 'cima', 'alto', 'topo'), ('direito', 'direita')),
        ('bottom-left', ('inferior', 'baixo', 'embaixo', 'rodape'), ('esquerdo', 'esquerda')),
        ('bottom-right', ('inferior', 'baixo', 'embaixo', 'rodape'), ('direito', 'direita'))):
    for _v in _vertical:
        for _l in _lado:
            for _meio in (' ', ' a ', ' na ', ' e ', ' e a ', ' a minha '):
                _CANTOS[_v + _meio + _l] = _valor

OPCOES = [
    {
        'id': 'aula.tema',
        'rotulo': 'tema claro ou escuro',
        'onde': _TEMA,
        'escopo': 'aula',
        'caminho': 'cfg.tema',
        'tipo': 'escolha',
        # "sistema" sozinho fica de fora: "o tema é o sistema solar" é conteúdo.
        'sinonimos': ['tema', 'modo', 'mode', 'tema da apresentacao', 'tema do site', 'tema do editor',
                      'aparencia do site', 'aparencia do editor', 'interface'],
        'valores': {'claro': 'light', 'light': 'light', 'diurno': 'light',
                    'escuro': 'dark', 'escura': 'dark', 'dark': 'dark', 'noturno': 'dark',
                    'do sistema': 'system', 'para sistema': 'system', 'do computador': 'system',
                    'automatico': 'system'},
        'exemplos': [('Mude para o modo escuro.', 'dark'), ('Volte o tema para claro.', 'light'),
                     ('Deixe o tema igual ao do computador.', 'system'), ('Ativa o modo noturno.', 'dark')],
    },
    {
        'id': 'aula.cor_de_destaque',
        'rotulo': 'cor de destaque',
        'onde': _DESTAQUE,
        'escopo': 'aula',
        'caminho': 'cfg.acento',
        'tipo': 'escolha',
        'sinonimos': ['cor de destaque', 'cor do destaque', 'destaque da apresentacao', 'cor da apresentacao',
                      'cor principal', 'cor do tema', 'cor de enfase', 'cor do site', 'cor do editor'],
        'valores': {'azul': 'blue', 'turquesa': 'teal', 'verde agua': 'teal', 'verde': 'green', 'ambar': 'amber',
                    'dourado': 'amber', 'laranja': 'orange', 'vermelho': 'red', 'vermelha': 'red', 'rosa': 'pink',
                    'roxo': 'purple', 'roxa': 'purple', 'violeta': 'purple', 'lilas': 'purple', 'ardosia': 'slate',
                    'cinza': 'slate', 'azul petroleo': 'petroleo', 'petroleo': 'petroleo', 'padrao': 'petroleo'},
        'exemplos': [('Coloque a cor de destaque verde.', 'green'), ('Quero a cor principal roxa.', 'purple'),
                     ('Volte a cor do tema para o padrão.', 'petroleo')],
    },
    {
        'id': 'aula.entorno_intensidade',
        'rotulo': 'intensidade da cor do fundo na tela cheia',
        'onde': _ENTORNO,
        'escopo': 'aula',
        'caminho': 'cfg.entorno.intensidade',
        'tipo': 'numero',
        'sinonimos': ['intensidade da cor', 'intensidade do entorno', 'cor do entorno',
                      'intensidade do fundo da apresentacao', 'intensidade do fundo da tela cheia',
                      'intensidade da cor da tela cheia', 'intensidade da cor de fundo da tela cheia',
                      'cor ao redor do slide', 'cor em volta do slide', 'cor em volta dos slides'],
        'minimo': 0, 'maximo': 100, 'passo': 5, 'padrao': 100,
        'exemplos': [('Deixe a intensidade da cor em 40%.', 40),
                     ('Diminua a intensidade do entorno.', ('relativo', -5)),
                     ('Coloque a cor ao redor do slide em 0.', 0)],
    },
    {
        'id': 'aula.entorno_posicao_imagem',
        'rotulo': 'posição do logo na tela cheia',
        'onde': _ENTORNO,
        'escopo': 'aula',
        'caminho': 'cfg.entorno.posicaoImagem',
        'tipo': 'escolha',
        # "logo" sozinho também quer dizer "em seguida": só com artigo.
        'sinonimos': ['o logo', 'a logo', 'o logotipo', 'a logomarca', 'a marca d\'agua', 'posicao do logo',
                      'posicao da logo', 'posicao do logotipo', 'posicao da logomarca',
                      'posicao da imagem do entorno', 'posicao da imagem da tela cheia', 'imagem do entorno',
                      'imagem da tela cheia'],
        'valores': _CANTOS,
        'exemplos': [('Coloque o logo no canto inferior esquerdo.', 'bottom-left'),
                     ('Mude a posição da logo para cima à direita.', 'top-right')],
    },
    {
        'id': 'aula.entorno_tamanho_imagem',
        'rotulo': 'tamanho do logo na tela cheia',
        'onde': _ENTORNO,
        'escopo': 'aula',
        'caminho': 'cfg.entorno.tamanhoImagem',
        'tipo': 'numero',
        'sinonimos': ['tamanho do logo', 'tamanho da logo', 'tamanho do logotipo', 'tamanho da logomarca',
                      'tamanho da marca d\'agua', 'tamanho da imagem do entorno', 'tamanho da imagem da tela cheia'],
        'minimo': 4, 'maximo': 30, 'passo': 1, 'padrao': 12,
        'exemplos': [('Deixe o tamanho do logo em 20.', 20), ('Aumente o tamanho da logo.', ('relativo', 1))],
    },
    {
        'id': 'aula.entorno_opacidade_imagem',
        'rotulo': 'opacidade do logo na tela cheia',
        'onde': _ENTORNO,
        'escopo': 'aula',
        'caminho': 'cfg.entorno.opacidadeImagem',
        'tipo': 'numero',
        'sinonimos': ['opacidade do logo', 'opacidade da logo', 'opacidade do logotipo', 'opacidade da logomarca',
                      'opacidade da marca d\'agua', 'opacidade da imagem do entorno',
                      'opacidade da imagem da tela cheia'],
        'minimo': 0, 'maximo': 100, 'passo': 5, 'padrao': 25,
        'exemplos': [('Coloque a opacidade do logo em 60%.', 60),
                     ('Diminua a opacidade da marca d\'água.', ('relativo', -5))],
    },
]
