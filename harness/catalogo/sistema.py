"""Título e metadados, zoom da área de edição, PDF, incorporação automática e execução de código."""

_G = 'Configurações globais › '
_AVANCADO = _G + 'Avançado e sobre'
_DIMENSOES = _G + 'Dimensões'
_AREA = _G + 'Área de trabalho'


def _liga(id, rotulo, onde, caminho, sinonimos, exemplos, escopo='aula', **extra):
    return dict(id=id, rotulo=rotulo, onde=onde, escopo=escopo, caminho=caminho, tipo='liga',
                sinonimos=sinonimos, exemplos=exemplos, **extra)


def _texto(id, rotulo, onde, caminho, sinonimos, exemplos, escopo='aula'):
    return dict(id=id, rotulo=rotulo, onde=onde, escopo=escopo, caminho=caminho, tipo='texto',
                sinonimos=sinonimos, exemplos=exemplos)


OPCOES = [
    # --- título e metadados ---
    _texto('aula.titulo', 'título da apresentação', _DIMENSOES + ' › Metadados', 'titulo',
           ['titulo da apresentacao', 'nome da apresentacao', 'titulo da aula', 'nome da aula', 'titulo do deck'],
           [('Mude o título da apresentação para Teoria dos Grafos.', 'Teoria dos Grafos')]),
    _texto('aula.autor', 'autor', _DIMENSOES + ' › Metadados', 'm.autor',
           ['autor da apresentacao', 'autor da aula', 'nome do autor', 'autoria'],
           [('Defina o autor da aula como Ana Souza.', 'Ana Souza')]),
    _texto('aula.instituicao', 'instituição', _DIMENSOES + ' › Metadados', 'm.instituicao',
           ['instituicao da apresentacao', 'instituicao da aula', 'nome da instituicao', 'a instituicao para',
            'a instituicao como'],
           [('Coloque a instituição da aula como UFMG.', 'UFMG')]),
    _texto('aula.data', 'data da apresentação', _DIMENSOES + ' › Metadados', 'm.data',
           ['data da apresentacao', 'data da aula'],
           [('Mude a data da aula para 10/03/2027.', '10/03/2027')]),
    _texto('aula.assunto', 'assunto da apresentação', _DIMENSOES + ' › Metadados', 'm.assunto',
           ['assunto da apresentacao', 'assunto da aula', 'assunto nos metadados'],
           [('Defina o assunto da aula como Algoritmos.', 'Algoritmos')]),
    _texto('aula.idioma_conteudo', 'idioma do conteúdo', _DIMENSOES + ' › Metadados', 'm.idioma',
           ['idioma do conteudo', 'idioma da apresentacao', 'idioma da aula', 'idioma nos metadados'],
           [('Defina o idioma do conteúdo como pt-BR.', 'pt-BR')]),

    # --- perfis de um clique ---
    dict(id='editor.perfil_de_aula', rotulo='perfil de aula', onde=_G + 'Dimensões › Perfis', escopo='editor',
         caminho='perfil', tipo='escolha',
         sinonimos=['perfil de aula', 'perfil da aula', 'perfil de apresentacao', 'o perfil'],
         valores={'passo a passo': 'step-by-step', 'palestra limpa': 'clean-talk', 'impressao': 'print',
                  'apostila': 'print'},
         exemplos=[('Aplique o perfil de aula palestra limpa.', 'clean-talk')]),

    # --- área de trabalho ---
    dict(id='editor.zoom', rotulo='zoom da área de edição', onde=_AREA, escopo='editor', caminho='zoom', tipo='numero',
         sinonimos=['zoom do editor', 'zoom da edicao', 'zoom da area de edicao', 'zoom da mesa'],
         minimo=60, maximo=100, passo=5, padrao=100, exemplos=[('Mude o zoom do editor para 80%.', 80)]),

    # --- avançado ---
    _liga('aula.pdf_normalizar_zoom', 'normalizar o zoom ao gerar PDF', _AVANCADO, 'cfg.pdfNormalizarZoom',
          ['normalizar zoom', 'normalizacao do zoom', 'zoom ao gerar pdf', 'zoom ao gerar o pdf', 'zoom no pdf',
           'zoom do pdf'],
          [('Desative a normalização do zoom no PDF.', False)]),
    _liga('aula.auto_embed', 'incorporação automática de links', _AVANCADO, 'cfg.autoEmbed',
          ['auto-embed', 'auto embed', 'autoembed', 'incorporacao automatica', 'incorporar links',
           'embutir links', 'incorporar videos automaticamente'],
          [('Desative a incorporação automática.', False), ('Ative o auto-embed.', True)]),
    _liga('aula.codigo_remoto', 'execução remota de código', _AVANCADO + ' › Execução de código',
          'cfg.execucaoCodigo.remota',
          ['execucao remota', 'compiladores remotos', 'executar codigo remotamente', 'compilador externo'],
          [('Ative a execução remota de código.', True)]),
    _liga('aula.codigo_unkernel', 'execução de código com Linux unkernel', 'Bloco de código › Linux unkernel',
          'cfg.execucaoCodigo.unkernel', ['unkernel', 'linux no navegador'],
          [('Ative o Linux unkernel.', True)]),
]
