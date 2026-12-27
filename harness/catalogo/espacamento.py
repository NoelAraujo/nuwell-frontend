"""Tamanho do conteúdo, rolagem, cantos, espaçamento, margem e dimensões do slide."""

_BLOCOS = 'Configurações globais › Blocos e margens'
_ROLAGEM = 'Configurações globais › Projeção e rolagem'
_DIMENSOES = 'Configurações globais › Dimensões'
_CONTEUDO = 'Controle de tamanho do conteúdo'


def _aula(nome, rotulo, onde, caminho, tipo, sinonimos, exemplos, **resto):
    return dict(id='aula.' + nome, rotulo=rotulo, onde=onde, escopo='aula', caminho=caminho, tipo=tipo,
                sinonimos=sinonimos, exemplos=exemplos, **resto)


# --- tamanho do conteúdo ---
# Vem antes do número: "150%" é a escala 1,5, e não 150.
_TAMANHO = ['tamanho do conteudo', 'escala do conteudo', 'zoom do conteudo', 'tamanho do conteudo dos blocos',
            'tamanho do conteudo de todos os slides']
_PORCENTAGENS = dict({str(n): max(n, 50) / 100 for n in range(10, 501)}, padrao=1, normal=1)

OPCOES = []
for _nome, _verbos, _sinal in (('aumentar', ('aumente', 'aumenta', 'aumentar'), 1),
                               ('diminuir', ('diminua', 'diminui', 'diminuir', 'reduza', 'reduz', 'reduzir'), -1)):
    OPCOES.append(_aula(
        'escala_conteudo_%s' % _nome, 'tamanho do conteúdo', _CONTEUDO, 'cfg.escalaConteudo', 'escolha',
        ['%s %s' % (v, s) for v in _verbos for s in ('o tamanho do conteudo', 'o conteudo dos blocos', 'a escala do conteudo',
                                                     'o zoom do conteudo')],
        [('%s o tamanho do conteúdo em 20%%' % _verbos[0].capitalize(), ('relativo', _sinal * 0.2))],
        valores={'em %d%%' % n: ('relativo', _sinal * n / 100) for n in range(1, 401)},
        minimo=0.5, maximo=5, padrao=1))

OPCOES += [
    _aula('escala_conteudo_porcento', 'tamanho do conteúdo', _CONTEUDO, 'cfg.escalaConteudo', 'escolha', _TAMANHO,
          [('Coloque o tamanho do conteúdo em 150%', 1.5), ('Volte o tamanho do conteúdo ao padrão', 1)],
          valores=_PORCENTAGENS),
    _aula('escala_conteudo', 'tamanho do conteúdo', _CONTEUDO, 'cfg.escalaConteudo', 'numero',
          _TAMANHO + ['conteudo maior', 'conteudo menor', 'conteudo dos blocos maior', 'conteudo dos blocos menor'],
          [('Aumente o tamanho do conteúdo', ('relativo', 0.1)), ('Deixe o conteúdo menor', ('relativo', -0.1)),
           ('Escala do conteúdo 1,5', 1.5)],
          minimo=0.5, maximo=5, passo=0.1, padrao=1),
]

# --- rolagem e texto que passa do bloco ---
for _nome, _rotulo, _caminho, _sinonimos, _ligar, _negar in (
    ('altura_acompanha', 'rolagem vertical no slide (altura acompanha o conteúdo)', 'cfg.alturaAcompanha',
     ['altura acompanha', 'altura acompanhe o conteudo', 'altura acompanha o conteudo', 'altura acompanhar o conteudo',
      'rolagem no slide', 'rolagem nos slides', 'rolagem vertical', 'permitir rolagem', 'os slides rolarem',
      'que o slide role'],
     [('Ative a rolagem nos slides', True), ('Desligue a rolagem vertical', False)],
     'Não permita rolagem nos slides'),
    ('conteudo_pode_passar', 'texto pode passar do tamanho do bloco', 'cfg.conteudoPodePassar',
     ['conteudo pode passar', 'texto pode passar', 'conteudo passar do bloco', 'texto passar do bloco',
      'texto passe do bloco', 'conteudo passe do bloco', 'passar do tamanho do bloco', 'passe do tamanho do bloco',
      'ultrapassar o tamanho do bloco', 'ultrapasse o tamanho do bloco'],
     [('Permita que o texto passe do bloco', True), ('Permita que o texto passe do tamanho do bloco', True),
      ('Desative a opção conteúdo pode passar', False)],
     'Não permita que o texto passe do bloco'),
):
    # A negação vem antes: "não permita" não pode ligar.
    OPCOES.append(_aula(_nome + '_nao', _rotulo, _ROLAGEM, _caminho, 'escolha', _sinonimos, [(_negar, False)],
                        valores={'nao': False, 'impeca': False, 'proiba': False}))
    OPCOES.append(_aula(_nome, _rotulo, _ROLAGEM, _caminho, 'liga', _sinonimos, _ligar))

# --- cantos, espaço e margem (em % da largura do slide) ---
for _nome, _rotulo, _caminho, _sinonimos, _zero, _padrao, _maximo, _palavras, _exemplos in (
    ('raio', 'curvatura dos cantos dos blocos', 'ap.raio',
     ['curvatura dos blocos', 'curvatura dos cantos', 'curvatura das bordas', 'cantos dos blocos', 'raio dos cantos',
      'raio dos blocos', 'arredondamento dos blocos', 'arredondamento dos cantos', 'blocos arredondados'],
     0, 0, 3, ['retos', 'quadrados'],
     [('Coloque a curvatura dos blocos em 1,5', 1.5), ('Aumente o arredondamento dos cantos', ('relativo', 0.5))]),
    ('espaco', 'espaço entre blocos', 'ap.espaco',
     ['espaco entre blocos', 'espaco entre os blocos', 'espacamento entre blocos', 'espacamento entre os blocos',
      'distancia entre blocos', 'distancia entre os blocos'],
     0, 0.7, 4, [],
     [('Coloque o espaçamento entre os blocos em 2', 2), ('Diminua o espaço entre blocos', ('relativo', -0.5))]),
    ('margem', 'margem do slide', 'ap.margem',
     ['margem do slide', 'margem dos slides', 'margens do slide', 'margens dos slides', 'a margem para',
      'as margens para', 'margem entre os blocos e a borda'],
     0, 3, 6, [],
     [('Mude a margem para 4.', 4), ('Aumente a margem do slide', ('relativo', 0.5))]),
):
    OPCOES.append(_aula(
        _nome + '_palavra', _rotulo, _BLOCOS, _caminho, 'escolha', _sinonimos,
        [('Volte a %s ao padrão' % _sinonimos[0], _padrao), ('Zere a %s' % _sinonimos[0], _zero)],
        valores=dict({p: _zero for p in ['zero', 'zere', 'zerar', 'nenhuma', 'nenhum', 'tire', 'tira', 'remova',
                                         'remove'] + _palavras}, padrao=_padrao)))
    OPCOES.append(_aula(_nome, _rotulo, _BLOCOS, _caminho, 'numero', _sinonimos, _exemplos,
                        minimo=0, maximo=_maximo, passo=0.5, padrao=_padrao))

# --- formato e dimensões do slide ---
_FORMATO = ['formato do slide', 'formato dos slides', 'tamanho do slide', 'tamanho dos slides', 'resolucao do slide',
            'resolucao dos slides', 'resolucao para', 'resolucao da apresentacao', 'formato da apresentacao',
            'dimensoes do slide', 'dimensoes dos slides', 'slide em', 'slides em', 'slide no formato',
            'slides no formato', 'proporcao do slide em', 'proporcao dos slides em']
# Cada formato é uma opção, porque grava largura e altura juntas. "full hd" vem antes de "hd".
for _nome, _rotulo, _largura, _altura, _palavras, _frase in (
    ('full_hd', 'formato Full HD (1920×1080)', 1920, 1080,
     ['full hd', 'fullhd', '1080p', '16:9', '16 por 9', 'widescreen', '1920x1080', '1920 x 1080', '1920 por 1080',
      'padrao'], 'Mude o formato do slide para Full HD'),
    ('800x600', 'formato 800×600 (4:3)', 800, 600, ['800x600', '800 x 600', '800 por 600', '4:3', '4 por 3'],
     'Coloque os slides em 4:3'),
    ('hd', 'formato HD (1280×720)', 1280, 720, ['hd', '720p', '1280x720', '1280 x 720', '1280 por 720'],
     'Use o formato dos slides HD'),
    ('2_5k', 'formato 2.5K (2560×1440)', 2560, 1440,
     ['2.5k', '2,5k', '2k', '1440p', '2560x1440', '2560 x 1440', '2560 por 1440'], 'Mude a resolução do slide para 2.5K'),
    ('4k', 'formato 4K (3840×2160)', 3840, 2160, ['4k', '2160p', '3840x2160', '3840 x 2160', '3840 por 2160'],
     'Coloque a resolução para 4K'),
    ('a4_retrato', 'formato A4 retrato', 793.7, 1122.52, ['a4 retrato', 'a4 em retrato', 'a4 vertical', 'a4 em pe'],
     'Mude o tamanho do slide para A4 retrato'),
    ('a4_paisagem', 'formato A4 paisagem', 1122.52, 793.7,
     ['a4', 'a4 paisagem', 'a4 em paisagem', 'a4 horizontal', 'a4 deitado'], 'Coloque o slide no formato A4 paisagem'),
):
    OPCOES.append(_aula('formato_' + _nome, _rotulo, _DIMENSOES, 'sw', 'escolha', _FORMATO, [(_frase, _largura)],
                        valores={p: _largura for p in _palavras}, tambem={'sh': _altura}))

OPCOES += [
    _aula('largura', 'largura do slide (px)', _DIMENSOES, 'sw', 'numero',
          ['largura do slide', 'largura dos slides', 'largura da apresentacao'],
          [('Mude a largura do slide para 1600', 1600)], minimo=1, maximo=100000, passo=100, padrao=1920),
    _aula('altura', 'altura do slide (px)', _DIMENSOES, 'sh', 'numero',
          ['altura do slide', 'altura dos slides', 'altura da apresentacao'],
          [('Coloque a altura do slide em 900', 900)], minimo=1, maximo=100000, passo=100, padrao=1080),
    {'id': 'editor.unidade_das_dimensoes', 'rotulo': 'unidade de medida das dimensões', 'onde': _DIMENSOES,
     'escopo': 'editor', 'caminho': 'slideUnit', 'tipo': 'escolha',
     'sinonimos': ['unidade das dimensoes', 'unidade de medida das dimensoes', 'unidade de medida do slide',
                   'unidade do slide', 'dimensoes em', 'dimensoes do slide em', 'medidas do slide em'],
     'valores': {'centimetros': 'cm', 'centimetro': 'cm', 'cm': 'cm', 'pixels': 'px', 'pixel': 'px', 'px': 'px'},
     'exemplos': [('Mude a unidade das dimensões para centímetros', 'cm'), ('Mostre as medidas do slide em pixels', 'px')]},
    {'id': 'editor.usar_minha_tela', 'rotulo': 'slide na proporção da sua tela', 'onde': _DIMENSOES + ' › Usar minha tela',
     'escopo': 'editor', 'caminho': 'usarMinhaTela', 'tipo': 'liga',
     'sinonimos': ['usar minha tela', 'use minha tela', 'use a minha tela', 'tamanho da minha tela',
                   'dimensoes da minha tela', 'resolucao da minha tela', 'proporcao da minha tela',
                   'resolucao do meu monitor', 'tamanho do meu monitor'],
     'exemplos': [('Use o tamanho da minha tela nos slides', True), ('Ajuste o slide à resolução do meu monitor', True)]},
]
