"""Configurações do slide atual: SlideSettingsDialog e LayoutPicker (escopo 'slide')."""

_ONDE = 'Configurações do slide › '


def _s(*nomes):
    """Cada nome seguido das formas de dizer "este slide"."""
    return [n + fim for n in nomes for fim in (' do slide', ' deste slide', ' neste slide', ' nesse slide',
                                                ' so do slide', ' so deste slide', ' so neste slide')]


def _o(nome, rotulo, onde, caminho, tipo, sinonimos, exemplos, **extra):
    return dict(id='slide.' + nome, rotulo=rotulo, onde=_ONDE + onde, escopo='slide', caminho=caminho,
                tipo=tipo, sinonimos=sinonimos, exemplos=exemplos, **extra)


def _porcento(maximo):
    return {palavra: n / 100 for n in range(0, maximo + 1, 5)
            for palavra in (str(n), '%d%%' % n, '%d por cento' % n)}


_TRANSICOES = {
    'nenhum': 'none', 'nenhuma': 'none', 'sem': 'none', 'dissolver': 'fade', 'esmaecer': 'fade', 'fade': 'fade',
    'deslizar': 'slide', 'deslizante': 'slide', 'fluxo': 'editorial', 'editorial': 'editorial',
    'transformar': 'morph', 'morph': 'morph', 'rolar': 'proof-scroll', 'profundidade': 'parallax',
    'parallax': 'parallax', 'queimar': 'burn', 'cubo': 'cube', 'moeda': 'flip', 'virar': 'flip', 'flip': 'flip',
}
_ENTRADAS = {
    'dissolver': 'fade', 'fade': 'fade', 'desfoque': 'blur-dim', 'deslizar para cima': 'slide-up',
    'subindo': 'slide-up', 'deslizar da esquerda': 'slide-left', 'da esquerda': 'slide-left', 'zoom': 'zoom',
    'caixa': 'box', 'neon': 'neon', 'sublinhar': 'underline', 'sublinhado': 'underline',
}
_DESTAQUES = {
    'caixa': 'box', 'caixa neon': 'neon-box', 'neon': 'neon-box', 'caixa tracejada': 'dashed-box',
    'tracejada': 'dashed-box', 'tracejado': 'dashed-box', 'minimalista': 'minimalist',
    'profissional': 'professional', 'halo suave': 'soft', 'halo': 'soft', 'suave': 'soft',
    'sublinhado': 'underline', 'negrito': 'bold',
}
_FUNDOS = {
    'branco': '#ffffff', 'preto': '#111111', 'cinza': '#6b7280', 'cinza claro': '#e5e7eb', 'vermelho': '#c62828',
    'azul': '#1e63d6', 'azul escuro': '#0d2a5c', 'azul claro': '#cfe3ff', 'verde': '#1b7f3b',
    'verde escuro': '#0f4d24', 'amarelo': '#f5c518', 'laranja': '#d9690f', 'roxo': '#6a3fc4', 'rosa': '#d6336c',
    'marrom': '#7a4a26', 'papel': '#f7f4ee', 'grafite': '#151a1e', 'escuro': '#151a1e',
    # as cores harmônicas do destaque, gravadas como referência
    'suave': 'var(--harmonia-background-0)', 'claro': 'var(--harmonia-background-1)',
    'medio': 'var(--harmonia-background-2)', 'destaque': 'var(--harmonia-text-1)',
    'profundo': 'var(--harmonia-text-2)', 'noite': 'var(--harmonia-text-3)',
}
_IMAGEM = {'fundo.tipo': 'imagem'}
_REVELAR = {'animacao.mode': 'reveal'}


def _granularidade(nome, rotulo, sinonimos, valores, exemplos):
    return _o('animacao_' + nome, rotulo, 'Animação', 'animacao.granularity.' + nome, 'escolha',
              sinonimos, exemplos, valores=valores)


OPCOES = [
    # Composição
    _o('colunas', 'colunas do slide', 'Composição', 'colunas', 'numero',
       # sem "colunas neste slide": "crie uma tabela com 3 colunas neste slide" é pedido de conteúdo
       ['colunas do slide', 'colunas deste slide', 'numero de colunas do slide', 'numero de colunas deste slide'],
       [('Mude o número de colunas do slide para 3.', 3)], minimo=1, maximo=4),
    _o('composicao', 'composição do slide', 'Composição', 'colunas', 'escolha',
       _s('composicao', 'layout'), [('Deixe o layout deste slide empilhado.', 1),
                                    ('Mude a composição do slide para 2 colunas.', 2)],
       valores={'empilhado': 1, 'empilhada': 1, 'uma coluna': 1, '1 coluna': 1, 'duas colunas': 2, '2 colunas': 2,
                'tres colunas': 3, '3 colunas': 3, 'quatro colunas': 4, '4 colunas': 4}),
    _o('proporcao_colunas', 'proporção das colunas', 'Composição', 'colunas', 'escolha',
       ['proporcao das colunas', 'proporcao entre as colunas', 'largura das colunas do slide',
        'largura das colunas deste slide'],
       [('Mude a proporção das colunas para 60/40.', [6, 4])],
       valores={'50/50': [5, 5], 'iguais': [5, 5], '60/40': [6, 4], '70/30': [7, 3], '40/60': [4, 6],
                '30/70': [3, 7]}),
    _o('densidade', 'densidade do slide', 'Composição › Mais opções', 'escalaTexto', 'escolha',
       _s('densidade', 'densidade do conteudo'),
       [('Use a densidade do slide compacta.', 0.9), ('Mude a densidade deste slide para generosa.', 1.2)],
       valores={'compacto': 0.9, 'compacta': 0.9, 'equilibrado': 1, 'equilibrada': 1, 'normal': 1,
                'generoso': 1.2, 'generosa': 1.2}),
    # "Destacar o bloco selecionado" também está aqui na tela; a entrada é editor.destaque_bloco (editor.py).

    # Rótulos
    _o('categoria', 'categoria do slide', 'Rótulos', 'categoria', 'texto',
       _s('categoria', 'rotulo de categoria'), [('Mude a categoria deste slide para Grafos.', 'Grafos')]),
    _o('rodape', 'rodapé do slide', 'Rótulos', 'rodape', 'texto',
       _s('rodape', 'texto do rodape'), [('Defina o rodapé deste slide como Capítulo 2.', 'Capítulo 2')]),
    _o('credito', 'crédito do slide', 'Rótulos', 'credito', 'texto',
       _s('credito', 'creditos'), [('Mude o crédito deste slide para Prof. Lima.', 'Prof. Lima')]),

    # Transição
    _o('transicao', 'transição deste slide', 'Transição', 'transicao.transition', 'escolha',
       ['transicao deste slide', 'transicao neste slide', 'transicao so deste slide', 'transicao so neste slide',
        'transicao so do slide', 'transicao do slide atual'],
       [('Mude a transição deste slide para cubo.', 'cube'), ('Deixe a transição do slide atual em moeda.', 'flip')],
       valores=_TRANSICOES),
    _o('transicao_velocidade', 'velocidade da transição deste slide', 'Transição', 'transicao.speed', 'numero',
       _s('velocidade da transicao'), [('Coloque a velocidade da transição deste slide em 1,5.', 1.5)],
       minimo=0.5, maximo=2, passo=0.1, padrao=1),

    # Animação
    _o('animacao_modo', 'animação deste slide', 'Animação', 'animacao.mode', 'escolha',
       _s('animacao', 'modo de animacao', 'animacao do conteudo'),
       [('Mude a animação deste slide para estático.', 'static'),
        ('Coloque a animação neste slide em revelar em etapas.', 'reveal')],
       valores={'estatico': 'static', 'estatica': 'static', 'nenhuma': 'static', 'sem': 'static',
                'revelar': 'reveal', 'revelar em etapas': 'reveal', 'abrindo espaco': 'grow', 'revelar abrindo espaco': 'grow', 'em etapas': 'reveal',
                'destacar': 'spotlight', 'destacar etapa atual': 'spotlight', 'spotlight': 'spotlight'}),
    _o('animacao_entrada', 'entrada dos fragmentos neste slide', 'Animação', 'animacao.appearStyle', 'escolha',
       _s('estilo de entrada', 'entrada dos fragmentos', 'entrada dos itens', 'efeito de entrada'),
       [('Use o efeito de entrada deste slide com zoom.', 'zoom')], valores=_ENTRADAS, tambem=_REVELAR),
    _o('animacao_destaque', 'estilo de destaque da etapa neste slide', 'Animação', 'animacao.spotlightStyle',
       'escolha', _s('estilo de destaque', 'destaque da etapa'),
       [('Mude o estilo de destaque deste slide para caixa tracejada.', 'dashed-box')],
       valores=_DESTAQUES, tambem={'animacao.mode': 'spotlight'}),
    _o('animacao_velocidade', 'velocidade da animação deste slide', 'Animação', 'animacao.speed', 'numero',
       _s('velocidade da animacao', 'velocidade de entrada'),
       [('Coloque a velocidade da animação deste slide em 2.', 2)], minimo=0.5, maximo=2, passo=0.1, padrao=1),
    _granularidade('list', 'revelação das listas neste slide',
                   _s('animacao das listas', 'revelacao das listas') + ['revele a lista deste slide',
                                                                        'revele as listas deste slide'],
                   {'por item': 'item', 'item por item': 'item', 'inteira': 'block', 'lista inteira': 'block'},
                   [('Revele a lista deste slide item por item.', 'item')]),
    _granularidade('text', 'revelação do texto neste slide',
                   _s('animacao do texto', 'revelacao do texto', 'animacao do texto longo'),
                   {'inteiro': 'block', 'por sentenca': 'sentence', 'por frase': 'sentence', 'por trecho': 'clause'},
                   [('Deixe a revelação do texto deste slide por frase.', 'sentence')]),
    _granularidade('table', 'revelação das tabelas neste slide',
                   _s('animacao da tabela', 'revelacao da tabela', 'animacao das tabelas'),
                   {'inteira': 'table', 'por linha': 'row', 'linha por linha': 'row', 'por celula': 'cell',
                    'celula por celula': 'cell'},
                   [('Coloque a animação da tabela deste slide linha por linha.', 'row')]),
    _granularidade('code', 'revelação do código neste slide',
                   _s('animacao do codigo', 'revelacao do codigo'),
                   {'inteiro': 'block', 'por linha': 'line', 'linha por linha': 'line', 'por grupo': 'group'},
                   [('Deixe a revelação do código neste slide por grupo.', 'group')]),
    _granularidade('block', 'revelação dos blocos complexos neste slide',
                   _s('animacao dos blocos complexos', 'revelacao dos blocos complexos', 'animacao dos blocos'),
                   {'bloco inteiro': 'block', 'inteiros': 'block', 'partes': 'parts', 'partes internas': 'parts'},
                   [('Mude a animação dos blocos complexos deste slide para partes internas.', 'parts')]),
    _o('equacao_morph', 'morph de equações neste slide', 'Animação', 'animacao.equationMorph', 'liga',
       _s('morph de equacoes', 'morph das equacoes', 'transformacao de equacoes'),
       [('Ative o morph de equações neste slide.', True), ('Desligue o morph de equações deste slide.', False)]),
    _o('equacao_morph_estilo', 'estilo do morph de equações neste slide', 'Animação',
       'animacao.equationMorphStyle', 'escolha', _s('estilo do morph', 'efeito do morph'),
       [('Use o estilo do morph deste slide como deslizar.', 'slide')],
       valores={'dissolver': 'fade', 'fade': 'fade', 'realce': 'box', 'caixa': 'box', 'deslizar': 'slide',
                'zoom': 'zoom'},
       tambem={'animacao.equationMorph': True}),
    _o('equacao_morph_fim', 'o que fica ao terminar o morph neste slide', 'Animação',
       'animacao.equationMorphCompletionView', 'escolha', _s('conclusao do morph', 'fim do morph'),
       [('No fim do morph deste slide, mostre todas as linhas.', 'all')],
       valores={'ultima linha': 'last', 'so a ultima': 'last', 'todas as linhas': 'all', 'todas': 'all'},
       tambem={'animacao.equationMorph': True}),

    # Fundo
    _o('fundo_cor', 'cor de fundo do slide', 'Fundo', 'fundo.cor', 'escolha',
       _s('fundo', 'cor de fundo', 'cor do fundo'),
       [('Mude a cor de fundo deste slide para azul escuro.', '#0d2a5c'),
        ('Coloque o fundo do slide em papel.', '#f7f4ee')],
       valores=_FUNDOS, tambem={'fundo.tipo': 'cor'}),
    _o('fundo_ajuste', 'enquadramento da imagem de fundo', 'Fundo', 'fundo.ajuste', 'escolha',
       ['enquadramento da imagem de fundo', 'ajuste da imagem de fundo', 'imagem de fundo'],
       [('Faça a imagem de fundo preencher o slide.', 'cover'), ('Ajuste da imagem de fundo: conter.', 'contain')],
       valores={'preencher': 'cover', 'cobrir': 'cover', 'conter': 'contain', 'inteira': 'contain'},
       tambem=_IMAGEM),
    _o('fundo_veu_cor', 'cor do véu do fundo', 'Fundo', 'fundo.veu.cor', 'escolha',
       ['cor do veu', 'veu de legibilidade', 'veu do fundo', 'veu'],
       [('Deixe o véu claro.', 'claro')], valores={'claro': 'claro', 'escuro': 'escuro'},
       tambem=dict(_IMAGEM, **{'fundo.veu.intensidade': 0.4})),
    _o('fundo_veu_intensidade', 'intensidade do véu', 'Fundo', 'fundo.veu.intensidade', 'escolha',
       ['intensidade do veu', 'opacidade do veu', 'intensidade do veu escuro'],
       [('Coloque a intensidade do véu em 60%.', 0.6)], valores=_porcento(90),
       tambem=dict(_IMAGEM, **{'fundo.veu.cor': 'escuro'})),
    _o('fundo_veu_claro_intensidade', 'intensidade do véu claro', 'Fundo', 'fundo.veu.intensidade', 'escolha',
       ['intensidade do veu claro', 'opacidade do veu claro'],
       [('Coloque a intensidade do véu claro em 30%.', 0.3)], valores=_porcento(90),
       tambem=dict(_IMAGEM, **{'fundo.veu.cor': 'claro'})),
    _o('fundo_desfoque', 'desfoque da imagem de fundo', 'Fundo', 'fundo.desfoque', 'numero',
       ['desfoque do fundo', 'desfoque da imagem de fundo', 'desfoque do plano de fundo'],
       [('Coloque o desfoque do fundo em 6.', 6)], minimo=0, maximo=16, passo=2, padrao=0, tambem=_IMAGEM),
    _o('fundo_opacidade', 'opacidade da imagem de fundo', 'Fundo', 'fundo.opacidade', 'escolha',
       ['opacidade da imagem de fundo', 'opacidade do fundo', 'transparencia da imagem de fundo'],
       [('Mude a opacidade da imagem de fundo para 50%.', 0.5)], valores=_porcento(100), tambem=_IMAGEM),
    _o('fundo_foco_x', 'foco horizontal da imagem de fundo', 'Fundo', 'fundo.foco.x', 'escolha',
       ['foco horizontal'], [('Mude o foco horizontal para a esquerda.', 0)],
       valores=dict(_porcento(100), esquerda=0, centro=0.5, meio=0.5, direita=1),
       tambem=dict(_IMAGEM, **{'fundo.foco.y': 0.5})),
    _o('fundo_foco_y', 'foco vertical da imagem de fundo', 'Fundo', 'fundo.foco.y', 'escolha',
       ['foco vertical'], [('Coloque o foco vertical no topo.', 0)],
       valores=dict(_porcento(100), topo=0, cima=0, centro=0.5, meio=0.5, baixo=1),
       tambem=dict(_IMAGEM, **{'fundo.foco.x': 0.5})),
    _o('fundo_contraste', 'contraste do texto sobre o fundo', 'Fundo', 'fundo.texto', 'escolha',
       ['contraste do texto'], [('Mude o contraste do texto para claro.', 'claro')],
       valores={'automatico': 'auto', 'auto': 'auto', 'claro': 'claro', 'escuro': 'escuro'}, tambem=_IMAGEM),
]
