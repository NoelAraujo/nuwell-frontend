"""Configurações globais › Transição e Animação (cfg.transicao, cfg.velocidadeTransicao, cfg.animacao)."""

_T = 'Configurações globais › Transição'
_A = 'Configurações globais › Animação'
_P = _A + ' › Etapas'
_E = _A + ' › Equações'


def _aula(nome, rotulo, onde, caminho, sinonimos, exemplos, valores=None, **mais):
    o = {'id': 'aula.' + nome, 'rotulo': rotulo, 'onde': onde, 'escopo': 'aula', 'caminho': caminho,
         'tipo': 'escolha' if valores else 'liga', 'sinonimos': sinonimos, 'exemplos': exemplos}
    if valores:
        o['valores'] = valores
    o.update(mais)
    return o


def _velocidade(nome, rotulo, onde, caminho, sinonimos, exemplos, **mais):
    return _aula(nome, rotulo, onde, caminho, sinonimos, exemplos, tipo='numero',
                 minimo=0.5, maximo=2, passo=0.2, padrao=1, **mais)


# "mais lenta" não serve como passo relativo (seria lido como aumento): vira uma velocidade fixa.
TRANSICOES = {
    'nenhuma': 'none', 'nenhum': 'none', 'sem': 'none', 'dissolver': 'fade', 'fade': 'fade', 'esmaecer': 'fade',
    'deslizar': 'slide', 'deslizante': 'slide', 'fluxo': 'editorial', 'editorial': 'editorial',
    'transformar': 'morph', 'morph': 'morph', 'rolar': 'proof-scroll', 'rolagem': 'proof-scroll',
    'profundidade': 'parallax', 'parallax': 'parallax', 'queimar': 'burn', 'cubo': 'cube', 'moeda': 'flip',
    'virar': 'flip', 'flip': 'flip',
}
MODOS = {
    'estatico': 'static', 'estatica': 'static', 'nenhuma': 'static', 'sem': 'static', 'desligue': 'static',
    'desligar': 'static', 'desative': 'static', 'desativar': 'static', 'tire': 'static', 'remova': 'static',
    'revelar': 'reveal', 'revele': 'reveal', 'revelar em etapas': 'reveal', 'etapas': 'reveal', 'em etapas': 'reveal',
    'passo a passo': 'reveal', 'abrindo espaco': 'grow', 'revelar abrindo espaco': 'grow', 'destacar': 'spotlight',
    'destacar etapa atual': 'spotlight', 'destaque': 'spotlight', 'spotlight': 'spotlight',
}
ENTRADAS = {
    'dissolver': 'fade', 'fade': 'fade', 'esmaecer': 'fade', 'desfoque': 'blur-dim', 'desfocar': 'blur-dim',
    'blur': 'blur-dim', 'deslizar para cima': 'slide-up', 'subindo': 'slide-up', 'para cima': 'slide-up',
    'deslizar da esquerda': 'slide-left', 'da esquerda': 'slide-left', 'esquerda': 'slide-left', 'zoom': 'zoom',
    'caixa': 'box', 'neon': 'neon', 'sublinhar': 'underline', 'sublinhado': 'underline',
}
DESTAQUES = {
    'caixa': 'box', 'neon': 'neon-box', 'caixa neon': 'neon-box', 'tracejada': 'dashed-box',
    'caixa tracejada': 'dashed-box', 'tracejado': 'dashed-box', 'minimalista': 'minimalist',
    'profissional': 'professional', 'halo': 'soft', 'halo suave': 'soft', 'suave': 'soft',
    'sublinhado': 'underline', 'negrito': 'bold',
}
ESTILOS_DE_MORPH = {'dissolver': 'fade', 'fade': 'fade', 'realce': 'box', 'caixa': 'box', 'deslizar': 'slide',
                    'zoom': 'zoom'}
CONCLUSOES_DE_MORPH = {'ultima': 'last', 'ultima linha': 'last', 'so a ultima': 'last', 'todas': 'all',
                       'todas as linhas': 'all'}
GRANULARIDADES = {
    'text': {'inteiro': 'block', 'de uma vez': 'block', 'frase': 'sentence', 'frases': 'sentence',
             'sentenca': 'sentence', 'sentencas': 'sentence', 'trecho': 'clause', 'trechos': 'clause'},
    'list': {'item': 'item', 'itens': 'item', 'topico': 'item', 'topicos': 'item', 'inteira': 'block',
             'de uma vez': 'block'},
    'table': {'inteira': 'table', 'de uma vez': 'table', 'linha': 'row', 'linhas': 'row', 'celula': 'cell',
              'celulas': 'cell'},
    'code': {'inteiro': 'block', 'de uma vez': 'block', 'linha': 'line', 'linhas': 'line', 'grupo': 'group',
             'grupos': 'group'},
    'block': {'inteiro': 'block', 'inteiros': 'block', 'partes': 'parts', 'partes internas': 'parts'},
}
_RITMO = {'lenta': 0.7, 'lentas': 0.7, 'devagar': 0.7, 'rapida': 1.5, 'rapidas': 1.5, 'depressa': 1.5}

OPCOES = [
    _aula('transicao', 'transição entre slides', _T, 'cfg.transicao',
          ['transicao entre slides', 'transicao entre os slides', 'transicao dos slides', 'transicao de slides',
           'transicao da aula', 'transicao da apresentacao', 'efeito de transicao', 'a transicao', 'as transicoes'],
          [('Coloque a transição entre slides em fluxo.', 'editorial'),
           ('Quero a transição de rolar.', 'proof-scroll'),
           ('Mude as transições para profundidade.', 'parallax'),
           ('Use a transição moeda.', 'flip')],
          TRANSICOES),
    _velocidade('velocidade_transicao', 'velocidade da transição', _T, 'cfg.velocidadeTransicao',
                ['velocidade da transicao', 'velocidade das transicoes', 'velocidade de transicao'],
                [('Coloque a velocidade da transição em 1,5.', 1.5),
                 ('Aumente a velocidade da transição.', ('relativo', 0.2)),
                 ('Diminua a velocidade das transições.', ('relativo', -0.2))]),
    _aula('ritmo_transicao', 'velocidade da transição', _T, 'cfg.velocidadeTransicao',
          ['velocidade da transicao mais', 'velocidade das transicoes mais', 'transicao mais', 'transicoes mais'],
          [('Deixe a transição mais lenta.', 0.7), ('Quero as transições mais rápidas.', 1.5)], _RITMO),

    _aula('animacao_modo', 'animação do conteúdo', _A, 'cfg.animacao.mode',
          ['use a animacao', 'modo de animacao', 'animacao do conteudo', 'animacao da aula', 'animacoes da aula',
           'animacao da apresentacao', 'animacoes da apresentacao', 'as animacoes', 'todas as animacoes',
           'a aula sem', 'a apresentacao sem', 'os slides sem'],
          [('Mude o modo de animação para revelar em etapas.', 'reveal'),
           ('Coloque a animação do conteúdo em destacar etapa atual.', 'spotlight'),
           ('Desligue as animações.', 'static'),
           ('Deixe a aula sem animação.', 'static'),
           ('Quero as animações da apresentação no modo estático.', 'static')],
          dict(MODOS, animacao='static', animacoes='static')),
    _aula('animacao_entrada', 'efeito de entrada das etapas', _A, 'cfg.animacao.appearStyle',
          ['animacao de entrada', 'efeito de entrada', 'estilo de entrada', 'entrada dos fragmentos',
           'entrada das etapas', 'estilo dos fragmentos'],
          [('Mude o efeito de entrada para zoom.', 'zoom'),
           ('Animação de entrada: deslizar da esquerda.', 'slide-left'),
           ('Quero a entrada das etapas com desfoque.', 'blur-dim')],
          ENTRADAS,
          tambem={'cfg.animacao.mode': 'reveal'}),
    _aula('animacao_destaque', 'estilo do destaque da etapa', _A, 'cfg.animacao.spotlightStyle',
          ['estilo de destaque', 'estilo do destaque', 'destaque da etapa', 'destaque das etapas',
           'estilo do spotlight'],
          [('Mude o estilo de destaque para caixa neon.', 'neon-box'),
           ('Use halo suave no destaque da etapa.', 'soft'),
           ('Estilo do destaque: caixa tracejada.', 'dashed-box')],
          DESTAQUES,
          tambem={'cfg.animacao.mode': 'spotlight'}),
    _velocidade('velocidade_animacao', 'velocidade da animação', _A, 'cfg.animacao.speed',
                ['velocidade da animacao', 'velocidade das animacoes', 'velocidade de aparicao',
                 'velocidade da aparicao'],
                [('Coloque a velocidade da animação em 2.', 2),
                 ('Diminua a velocidade das animações.', ('relativo', -0.2))]),
    _aula('ritmo_animacao', 'velocidade da animação', _A, 'cfg.animacao.speed',
          ['velocidade da animacao mais', 'velocidade das animacoes mais', 'animacao mais', 'animacoes mais'],
          [('Deixe as animações mais rápidas.', 1.5), ('Quero a animação mais devagar.', 0.7)], _RITMO),

    _aula('animacao_texto', 'revelação de textos longos', _P, 'cfg.animacao.granularity.text',
          ['animacao do texto', 'animacao dos textos', 'revelacao do texto', 'revele o texto', 'revelar o texto',
           'revele os textos', 'revelar os textos', 'textos longos', 'granularidade do texto'],
          [('Revele o texto frase por frase.', 'sentence'), ('Textos longos: por trecho.', 'clause'),
           ('Quero a animação do texto com o bloco inteiro.', 'block')],
          GRANULARIDADES['text']),
    _aula('animacao_lista', 'revelação das listas', _P, 'cfg.animacao.granularity.list',
          ['animacao das listas', 'animacao da lista', 'revele as listas', 'revelar as listas', 'revele a lista',
           'revelar a lista', 'granularidade das listas'],
          [('Revele as listas item por item.', 'item'), ('Quero a animação das listas com a lista inteira.', 'block')],
          GRANULARIDADES['list']),
    _aula('animacao_tabela', 'revelação das tabelas', _P, 'cfg.animacao.granularity.table',
          ['animacao da tabela', 'animacao das tabelas', 'revele a tabela', 'revele as tabelas',
           'revelar a tabela', 'revelar as tabelas', 'granularidade da tabela', 'granularidade das tabelas'],
          [('Revele as tabelas linha por linha.', 'row'), ('Animação da tabela por célula.', 'cell'),
           ('Revele a tabela inteira de uma vez.', 'table')],
          GRANULARIDADES['table']),
    _aula('animacao_codigo', 'revelação do código', _P, 'cfg.animacao.granularity.code',
          ['animacao do codigo', 'revele o codigo', 'revelar o codigo', 'revelacao do codigo',
           'granularidade do codigo'],
          [('Revele o código linha por linha.', 'line'), ('Animação do código por grupo.', 'group'),
           ('Revele o código inteiro de uma vez.', 'block')],
          GRANULARIDADES['code']),
    _aula('animacao_blocos', 'revelação dos blocos complexos', _P, 'cfg.animacao.granularity.block',
          ['blocos complexos', 'granularidade dos blocos'],
          [('Revele os blocos complexos por partes internas.', 'parts'), ('Blocos complexos: bloco inteiro.', 'block')],
          GRANULARIDADES['block']),

    _aula('morph_equacoes', 'morph de equações', _E, 'cfg.animacao.equationMorph',
          ['morph de equacoes', 'morph de equacao', 'morph das equacoes', 'morph nas equacoes', 'morph de formulas',
           'transformacao de equacoes', 'transformacao entre equacoes'],
          [('Ative o morph de equações.', True), ('Desligue a transformação de equações.', False)]),
    _aula('morph_estilo', 'estilo do morph de equações', _E, 'cfg.animacao.equationMorphStyle',
          ['estilo do morph', 'efeito do morph', 'estilo do morph de equacoes', 'efeito do morph de equacoes',
           'estilo do morph das equacoes', 'efeito do morph das equacoes'],
          [('Mude o estilo do morph de equações para zoom.', 'zoom'), ('Estilo do morph: realce.', 'box')],
          ESTILOS_DE_MORPH,
          tambem={'cfg.animacao.equationMorph': True}),
    _aula('morph_conclusao', 'linhas mostradas ao concluir o morph', _E, 'cfg.animacao.equationMorphCompletionView',
          ['conclusao do morph', 'conclusao do morph de equacoes', 'ao fim do morph de equacoes',
           'no fim do morph de equacoes', 'ao terminar o morph de equacoes', 'ao terminar o morph',
           'ao fim do morph', 'no fim do morph'],
          [('Ao terminar o morph de equações, mostre todas as linhas.', 'all'),
           ('Conclusão do morph: só a última linha.', 'last')],
          CONCLUSOES_DE_MORPH,
          tambem={'cfg.animacao.equationMorph': True}),
]
