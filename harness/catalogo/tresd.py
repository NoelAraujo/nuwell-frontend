"""Opções dos blocos Cena 3D e Objeto 3D (block-studio/cena3d e block-studio/objeto3d)."""

_CENA = 'Estúdio da Cena 3D › '
_OBJETO = 'Estúdio do Objeto 3D › '
_CORES = {'branco': '#ffffff', 'branca': '#ffffff', 'preto': '#000000', 'preta': '#000000',
          'cinza': '#64748b', 'azul': '#2563eb', 'azul escuro': '#152443', 'azul claro': '#dbeafe',
          'verde': '#16a34a', 'verde claro': '#dcfce7', 'vermelho': '#dc2626', 'vermelha': '#dc2626',
          'amarelo': '#facc15', 'amarela': '#facc15', 'amarelo claro': '#fef9c3', 'laranja': '#ea580c',
          'roxo': '#7c3aed', 'roxa': '#7c3aed', 'rosa': '#db2777'}


def _opcao(bloco, nome, rotulo, onde, caminho, tipo, sinonimos, exemplos, **extra):
    return dict(id='bloco.%s_%s' % (bloco, nome), rotulo=rotulo,
                onde=(_CENA if bloco == 'cena3d' else _OBJETO) + onde, escopo='bloco', bloco=bloco,
                caminho=caminho, tipo=tipo, sinonimos=sinonimos, exemplos=exemplos, **extra)


def _do_3d(*bases, alvos=('do objeto 3d', 'do modelo 3d', 'do objeto', 'do modelo')):
    """Cada base sozinha e seguida do alvo: o "3d" precisa sair junto, ou seria lido como o número."""
    return [s for base in bases for s in [base] + ['%s %s' % (base, a) for a in alvos]]


def _qualificado(*bases, alvos=('do objeto 3d', 'do modelo 3d', 'do objeto', 'do modelo')):
    """Só com o alvo: a base sozinha pegaria pedidos de outras áreas."""
    return ['%s %s' % (base, a) for base in bases for a in alvos]


def _da_cena(*bases):
    return _qualificado(*bases, alvos=('da cena 3d', 'da cena', 'na cena 3d', 'na cena'))


def _eixos(nome, rotulo, onde, caminho, bases, minimo, maximo, passo, exemplo):
    """Um controle deslizante por eixo (x, y, z). `bases` tem %s no lugar do eixo."""
    return [_opcao('objeto3d', '%s_%s' % (nome, e), '%s %s do modelo 3D' % (rotulo, e.upper()), onde,
                   '%s.%s' % (caminho, e), 'numero', _do_3d(*[b % e for b in bases]),
                   [(exemplo[0] % e.upper(), exemplo[1])], minimo=minimo, maximo=maximo, passo=passo, padrao=0)
            for e in 'xyz']


_ETAPAS = dict({str(n): n - 1 for n in range(1, 41)}, primeira=0, segunda=1, terceira=2, quarta=3, quinta=4,
               sexta=5, setima=6, oitava=7, nona=8, decima=9)

OPCOES = [
    # --- Cena 3D › Apresentação ----------------------------------------------
    _opcao('cena3d', 'titulo', 'título da cena 3D', 'Apresentação › Título', 'dados.titulo', 'texto',
           ['titulo da cena 3d', 'titulo da cena', 'titulo da simulacao 3d', 'titulo da simulacao'],
           [('Mude o título da cena 3D para Pêndulo simples.', 'Pêndulo simples')]),
    _opcao('cena3d', 'etapa', 'etapa inicial da cena 3D', 'Apresentação › Começar na etapa', 'dados.etapa', 'escolha',
           ['comecar na etapa', 'comece na etapa', 'comeca na etapa', 'iniciar na etapa', 'inicie na etapa',
            'etapa inicial', 'etapa inicial da cena 3d'],
           [('Comece na etapa 2 da cena 3D.', 1), ('A etapa inicial da cena deve ser a primeira.', 0)],
           valores=_ETAPAS),
    _opcao('cena3d', 'por_etapas', 'avanço de etapa a cada clique na cena 3D',
           'Apresentação › Avançar etapa a cada clique', 'dados.porEtapas', 'liga',
           ['avancar etapa a cada clique', 'avanco etapa a cada clique', 'etapa a cada clique',
            'etapas a cada clique', 'avanco por etapas da cena', 'etapas da cena por clique'],
           [('Desligue o avanço etapa a cada clique.', False), ('Ative avançar etapa a cada clique.', True)]),
    _opcao('cena3d', 'notas', 'explicações da cena 3D', 'Apresentação › Mostrar as explicações', 'dados.notas', 'liga',
           _da_cena('explicacoes', 'explicacao', 'cartao explicativo') +
           ['explicacoes das etapas', 'cartao explicativo da etapa', 'cartao explicativo'],
           [('Esconda as explicações da cena 3D.', False), ('Mostre o cartão explicativo da etapa.', True)]),
    _opcao('cena3d', 'girar', 'girar a cena 3D na apresentação', 'Apresentação › Deixar girar a cena',
           'dados.girar', 'liga',
           ['girar a cena 3d', 'girar a cena', 'giro da cena 3d', 'giro da cena', 'rotacao da cena 3d',
            'rotacao da cena', 'girar a simulacao'],
           [('Desative o giro da cena 3D.', False), ('Permita girar a cena na apresentação.', True)]),
    _opcao('cena3d', 'transicao', 'duração da passagem entre etapas da cena 3D (em ms)',
           'Apresentação › Duração da passagem entre etapas', 'dados.transicao', 'escolha',
           ['passagem entre etapas', 'passagem entre as etapas', 'transicao entre etapas', 'transicao entre as etapas',
            'tempo entre etapas', 'animacao entre etapas', 'animacao entre as etapas'],
           [('Mude a passagem entre etapas para 2 segundos.', 2000),
            ('Deixe a transição entre etapas com 0,5 segundo.', 500),
            ('Deixe a passagem entre etapas sem animação.', 0)],
           valores={'sem animacao': 0, 'instantanea': 0, '0': 0, '0,5': 500, '0.5': 500, 'meio segundo': 500,
                    '500': 500, '1': 1000, '1000': 1000, '1,5': 1500, '1.5': 1500, '1500': 1500, '2': 2000,
                    '2000': 2000, '2,5': 2500, '2.5': 2500, '2500': 2500, '3': 3000, '3000': 3000,
                    'rapida': 500, 'lenta': 2000, 'normal': 1050, 'padrao': 1050}),

    # --- Cena 3D › Aparência --------------------------------------------------
    _opcao('cena3d', 'cor_fundo', 'cor de fundo da cena 3D', 'Aparência › Fundo do bloco', 'aparencia.corFundo',
           'escolha', _da_cena('cor de fundo', 'cor do fundo', 'fundo'),
           [('Mude o fundo da cena 3D para preto.', '#000000'), ('Use a cor do tema no fundo da cena.', '')],
           valores=dict(_CORES, tema='')),
    _opcao('cena3d', 'cor_texto', 'cor do texto e dos rótulos da cena 3D', 'Aparência › Cor do texto e rótulos',
           'aparencia.corTexto', 'escolha',
           _da_cena('cor do texto', 'cor dos textos', 'cor das letras') +
           ['cor do texto e dos rotulos da cena 3d', 'cor do texto e dos rotulos da cena'],
           [('Coloque a cor do texto da cena 3D em branco.', '#ffffff')], valores=dict(_CORES, tema='')),
    _opcao('cena3d', 'cor_borda', 'cor da borda da cena 3D', 'Aparência › Cor da borda', 'aparencia.borda',
           'escolha', _da_cena('cor da borda', 'borda'),
           [('Mude a cor da borda da cena 3D para azul.', '#2563eb')], valores=dict(_CORES, tema='')),
    _opcao('cena3d', 'espaco', 'espaço interno da cena 3D', 'Aparência › Espaço interno', 'aparencia.espaco', 'numero',
           _qualificado('espaco interno', alvos=('da cena 3d', 'da cena', 'do bloco 3d')),
           [('Aumente o espaço interno da cena 3D para 1.', 1)], minimo=0, maximo=2, passo=0.2, padrao=0),

    # --- Objeto 3D › Modelo ---------------------------------------------------
    _opcao('objeto3d', 'nome', 'nome acessível do modelo 3D', 'Modelo › Nome acessível', 'dados.modelo.nome', 'texto',
           _do_3d('nome acessivel') + ['nome do modelo 3d', 'nome do objeto 3d'],
           [('Mude o nome acessível do modelo 3D para Coração humano.', 'Coração humano')]),
    _opcao('objeto3d', 'escala', 'escala do modelo 3D', 'Modelo › Escala do modelo', 'dados.modelo.escala', 'numero',
           ['escala do modelo 3d', 'escala do objeto 3d', 'escala do modelo', 'escala do objeto',
            'tamanho do modelo 3d', 'tamanho do objeto 3d'],
           [('Mude a escala do modelo 3D para 2.', 2)], minimo=0.01, maximo=100, passo=0.25, padrao=1),
    *_eixos('orientacao', 'rotação', 'Modelo › Orientação do modelo', 'dados.modelo.orientacao',
            ['orientacao %s', 'orientacao em %s', 'orientacao no eixo %s', 'rotacao %s do modelo',
             'rotacao %s do objeto'], -180, 180, 15, ('Coloque a orientação %s do modelo 3D em 90.', 90)),
    *_eixos('pivo', 'pivô', 'Modelo › Pivô', 'dados.modelo.pivo',
            ['pivo %s', 'pivo em %s', 'pivo no eixo %s'], -0.5, 0.5, 0.05,
            ('Mude o pivô %s do modelo 3D para 0,2.', 0.2)),
    _opcao('objeto3d', 'autor', 'autor no crédito do modelo 3D', 'Modelo › Crédito do modelo › Autor',
           'dados.credito.autor', 'texto',
           _do_3d('credito de autor') + _qualificado('autor') + ['autor do credito'],
           [('Mude o crédito de autor do modelo 3D para NASA.', 'NASA')]),
    _opcao('objeto3d', 'licenca', 'licença do modelo 3D', 'Modelo › Crédito do modelo › Licença',
           'dados.credito.licenca', 'texto', _qualificado('licenca') + ['licenca do credito'],
           [('Coloque a licença do modelo 3D como CC BY 4.0.', 'CC BY 4.0')]),
    _opcao('objeto3d', 'fonte', 'fonte do crédito do modelo 3D', 'Modelo › Crédito do modelo › Fonte',
           'dados.credito.fonte', 'texto', _qualificado('fonte') + ['fonte do credito'],
           [('Mude a fonte do modelo 3D para Sketchfab.', 'Sketchfab')]),
    _opcao('objeto3d', 'atribuicao', 'exigência de atribuição do modelo 3D',
           'Modelo › Crédito do modelo › Licença exige atribuição', 'dados.credito.exigeAtribuicao', 'liga',
           ['licenca exige atribuicao', 'exigencia de atribuicao', 'exigir atribuicao', 'atribuicao obrigatoria'],
           [('Ative a exigência de atribuição.', True), ('Desligue a atribuição obrigatória.', False)]),

    # --- Objeto 3D › Câmera ---------------------------------------------------
    _opcao('objeto3d', 'azimute', 'azimute da câmera do objeto 3D', 'Câmera › Azimute', 'dados.camera.azimute',
           'numero', _do_3d('azimute da camera', 'azimute'),
           [('Mude o azimute da câmera do objeto 3D para -45.', -45)],
           minimo=-180, maximo=180, passo=15, padrao=30),
    _opcao('objeto3d', 'elevacao', 'elevação da câmera do objeto 3D', 'Câmera › Elevação', 'dados.camera.elevacao',
           'numero', _do_3d('elevacao da camera'),
           [('Coloque a elevação da câmera em 45.', 45)], minimo=-89, maximo=89, passo=10, padrao=20),
    _opcao('objeto3d', 'distancia', 'distância da câmera do objeto 3D', 'Câmera › Distância', 'dados.camera.distancia',
           'numero', _do_3d('distancia da camera'),
           [('Mude a distância da câmera do objeto 3D para 3.', 3)], minimo=0.5, maximo=10, passo=0.5, padrao=2),
    _opcao('objeto3d', 'zoom_min', 'distância mínima da câmera do objeto 3D',
           'Câmera › Limites na apresentação › Distância mínima', 'dados.camera.zoomMin', 'numero',
           _do_3d('distancia minima da camera', 'zoom minimo da camera') +
           _qualificado('distancia minima', 'zoom minimo'),
           [('Mude a distância mínima do objeto 3D para 1.', 1)], minimo=0.01, maximo=10, passo=0.1, padrao=0.5),
    _opcao('objeto3d', 'zoom_max', 'distância máxima da câmera do objeto 3D',
           'Câmera › Limites na apresentação › Distância máxima', 'dados.camera.zoomMax', 'numero',
           _do_3d('distancia maxima da camera', 'zoom maximo da camera') +
           _qualificado('distancia maxima', 'zoom maximo'),
           [('Mude a distância máxima do objeto 3D para 20.', 20)], minimo=1, maximo=30, passo=1, padrao=10),
    _opcao('objeto3d', 'enquadramento', 'enquadramento do objeto 3D na apresentação (travado ou livre)',
           'Câmera › Limites na apresentação › Travar enquadramento', 'dados.camera.permitirGiro', 'escolha',
           _qualificado('enquadramento') + ['enquadramento na apresentacao', 'camera do objeto 3d',
                                            'camera do modelo 3d'],
           [('Trave o enquadramento do objeto 3D.', False), ('Libere o enquadramento na apresentação.', True)],
           valores={'trave': False, 'travar': False, 'trava': False, 'travado': False, 'fixe': False, 'fixo': False,
                    'libere': True, 'liberar': True, 'livre': True, 'solto': True, 'destrave': True,
                    'destravar': True}),
    _opcao('objeto3d', 'giro', 'giro do modelo 3D pelos alunos na apresentação',
           'Câmera › Limites na apresentação', 'dados.camera.permitirGiro', 'liga',
           ['girar o modelo 3d', 'girar o objeto 3d', 'girar o modelo na apresentacao',
            'girar o objeto na apresentacao', 'giro do modelo 3d', 'giro do objeto 3d'],
           [('Desative o giro do objeto 3D.', False), ('Permita girar o modelo na apresentação.', True)]),
    *_eixos('alvo', 'alvo da câmera em', 'Câmera › Alvo da câmera', 'dados.camera.alvo',
            ['alvo %s', 'alvo %s da camera', 'alvo da camera em %s', 'alvo da camera no eixo %s'], -0.5, 0.5, 0.05,
            ('Mude o alvo %s da câmera para -0,1.', -0.1)),

    # --- Objeto 3D › Luz e fundo ----------------------------------------------
    _opcao('objeto3d', 'iluminacao', 'iluminação do objeto 3D', 'Luz › Iluminação', 'dados.luz.predefinicao',
           'escolha', _qualificado('iluminacao', 'luz'),
           [('Mude a iluminação do objeto 3D para contraste.', 'contraste'),
            ('Use a luz suave: iluminação do modelo suave.', 'suave')],
           valores={'estudio': 'estudio', 'suave': 'suave', 'contraste': 'contraste'}),
    _opcao('objeto3d', 'intensidade', 'intensidade da luz do objeto 3D', 'Luz › Intensidade', 'dados.luz.intensidade',
           'numero', _do_3d('intensidade da luz', 'intensidade da iluminacao'),
           [('Coloque a intensidade da luz do objeto 3D em 1,5.', 1.5),
            ('Aumente a intensidade da iluminação.', ('relativo', 0.25))],
           minimo=0, maximo=3, passo=0.25, padrao=1),
    _opcao('objeto3d', 'sombra', 'sombra de contato do objeto 3D', 'Luz › Sombra de contato',
           'dados.luz.sombraContato', 'liga',
           ['sombra de contato', 'sombra do objeto 3d', 'sombra do modelo 3d', 'sombra do objeto', 'sombra do modelo'],
           [('Desligue a sombra de contato.', False), ('Ative a sombra do objeto 3D.', True)]),
    _opcao('objeto3d', 'fundo', 'fundo do objeto 3D', 'Luz › Fundo › Fundo do objeto', 'dados.fundo.tipo', 'escolha',
           _qualificado('fundo'),
           [('Deixe o fundo do objeto 3D transparente.', 'transparente'),
            ('Mude o fundo do modelo para a cor do tema.', 'tema')],
           valores={'transparente': 'transparente', 'tema': 'tema', 'solido': 'tema', 'opaco': 'tema'}),
    _opcao('objeto3d', 'cor_fundo', 'cor de fundo do objeto 3D', 'Luz › Fundo › Cor sólida', 'dados.fundo.cor',
           'escolha', _qualificado('cor de fundo', 'cor do fundo', 'cor solida'),
           [('Mude a cor de fundo do objeto 3D para preto.', '#000000'),
            ('Volte a cor do fundo do objeto 3D para a do tema.', '')],
           valores=dict(_CORES, tema=''), tambem={'dados.fundo.tipo': 'tema'}),

    # --- Objeto 3D › Animação e rotação ---------------------------------------
    _opcao('objeto3d', 'clipe', 'clipe de animação do objeto 3D', 'Animação › Clipe do arquivo',
           'dados.animacao.clipe', 'texto',
           _qualificado('clipe') + ['clipe de animacao', 'clipe do arquivo', 'clipe do arquivo 3d'],
           [('Mude o clipe de animação para Walk.', 'Walk')]),
    _opcao('objeto3d', 'laco', 'repetição em laço da animação do objeto 3D', 'Animação › Repetir em laço',
           'dados.animacao.laco', 'liga',
           ['repetir em laco', 'repeticao em laco', 'laco da animacao', 'animacao em laco', 'loop da animacao',
            'animacao em loop'],
           [('Desligue o repetir em laço.', False), ('Coloque a animação em loop.', True)]),
    _opcao('objeto3d', 'velocidade_clipe', 'velocidade da animação do objeto 3D', 'Animação › Velocidade do clipe',
           'dados.animacao.velocidade', 'numero',
           _qualificado('velocidade da animacao') + _do_3d('velocidade do clipe'),
           [('Mude a velocidade do clipe para 2.', 2)], minimo=0.1, maximo=4, passo=0.25, padrao=1),
    _opcao('objeto3d', 'rotacao', 'rotação automática do objeto 3D', 'Animação › Rotação automática',
           'dados.rotacao.modo', 'escolha',
           _qualificado('rotacao automatica', 'giro automatico'),
           [('Ative a rotação automática do objeto 3D.', 'automatica'),
            ('Desligue o giro automático do modelo.', 'desligada')],
           valores=dict({p: 'automatica' for p in ('ative', 'ativa', 'ativar', 'ativada', 'ligue', 'liga', 'ligar',
                                                   'ligada', 'coloque', 'habilite')},
                        **{p: 'desligada' for p in ('desative', 'desativa', 'desativar', 'desativada', 'desligue',
                                                    'desliga', 'desligar', 'desligada', 'pare', 'parar', 'tire',
                                                    'remova', 'sem')})),
    _opcao('objeto3d', 'eixo', 'eixo da rotação do objeto 3D', 'Animação › Rotação automática › Eixo da rotação',
           'dados.rotacao.eixo', 'escolha', _do_3d('eixo da rotacao', 'eixo de rotacao', 'eixo do giro'),
           [('Mude o eixo da rotação do objeto 3D para x.', 'x')], valores={'x': 'x', 'y': 'y', 'z': 'z'}),
    _opcao('objeto3d', 'velocidade_rotacao', 'velocidade da rotação do objeto 3D (graus por segundo)',
           'Animação › Rotação automática › Graus por segundo', 'dados.rotacao.velocidade', 'numero',
           _do_3d('velocidade da rotacao', 'velocidade de rotacao', 'velocidade do giro') + ['graus por segundo'],
           [('Mude a velocidade de rotação do objeto 3D para 30.', 30)], minimo=-180, maximo=180, passo=5, padrao=15),
    _opcao('objeto3d', 'pausar', 'pausa da rotação ao interagir com o objeto 3D',
           'Animação › Rotação automática › Pausar ao interagir', 'dados.rotacao.pausarAoInteragir', 'liga',
           ['pausar ao interagir', 'pausa ao interagir', 'pausar a rotacao ao interagir',
            'pausar o giro ao interagir'],
           [('Desative a pausa ao interagir.', False), ('Ative pausar ao interagir.', True)]),
]
