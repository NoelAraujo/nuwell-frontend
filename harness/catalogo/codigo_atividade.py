"""Opções dos blocos de código e de atividade (estúdios do bloco).

Fontes: blocos/{codigo,atividade}/modelo.ts e block-studio/{codigo,atividade}.
"""

_ONDE_C = 'Estúdio do bloco de código › '
_ONDE_A = 'Estúdio do bloco de atividade › '


def _duracoes():
    """'10 minutos' -> 600. O leitor de números não conhece unidade, então cada duração é uma palavra."""
    valores = {'meia hora': 1800, 'uma hora': 3600, '1 hora': 3600, '1 hora e meia': 5400, 'uma hora e meia': 5400,
               '2 horas': 7200, 'duas horas': 7200, 'um minuto': 60, 'um minuto e meio': 90}
    for segundos in range(30, 7201, 30):
        minutos, resto = divmod(segundos, 60)
        valores['%d segundos' % segundos] = segundos
        if not minutos:
            continue
        nome = '%d minuto%s' % (minutos, '' if minutos == 1 else 's')
        if resto:
            valores['%s e %d segundos' % (nome, resto)] = segundos
            valores['%s e meio' % nome] = segundos
        else:
            valores[nome] = segundos
            valores['%d min' % minutos] = segundos
    return valores


_HEX = {'azul': '#2563eb', 'verde': '#16a34a', 'vermelho': '#dc2626', 'vermelha': '#dc2626', 'laranja': '#ea580c',
        'amarelo': '#facc15', 'amarela': '#facc15', 'roxo': '#7c3aed', 'roxa': '#7c3aed', 'rosa': '#db2777',
        'turquesa': '#0d9488', 'cinza': '#64748b', 'preto': '#111827', 'preta': '#111827', 'branco': '#ffffff',
        'branca': '#ffffff'}
# '' apaga a cor gravada: o bloco volta a seguir o tema.
_CORES = dict(_HEX, **{'do tema': '', 'padrao': ''})


def _cores(bloco, nomes, onde, objetos):
    campos = (('corFundo', 'cor de fundo', ('cor de fundo', 'cor do fundo', 'fundo'), 'azul'),
              ('corTexto', 'cor do texto', ('cor do texto', 'cor da letra', 'cor das letras'), 'branco'),
              ('corSecundaria', 'cor dos destaques',
               ('cor dos destaques', 'cor do realce', 'cor secundaria'), 'amarelo'),
              ('borda', 'cor da borda', ('cor da borda', 'cor da moldura'), 'verde'))
    return [{
        'id': 'bloco.%s.%s' % (bloco, campo),
        'rotulo': '%s %s' % (rotulo, nomes),
        'onde': onde + 'Cores', 'escopo': 'bloco', 'bloco': bloco,
        'caminho': 'aparencia.%s' % campo, 'tipo': 'escolha', 'valores': _CORES,
        'sinonimos': ['%s %s' % (s, o) for s in sinonimos for o in objetos],
        'exemplos': [('Mude a %s %s para %s.' % (sinonimos[0], objetos[0], exemplo), _HEX[exemplo])],
    } for campo, rotulo, sinonimos, exemplo in campos]


def _liga(ident, caminho, rotulo, onde, sinonimos, exemplos, bloco='codigo'):
    return {'id': ident, 'rotulo': rotulo, 'onde': onde, 'escopo': 'bloco', 'bloco': bloco, 'caminho': caminho,
            'tipo': 'liga', 'sinonimos': sinonimos, 'exemplos': exemplos}


def _tema(fundo, texto, secundaria, borda):
    return {'corFundo': fundo, 'corTexto': texto, 'corSecundaria': secundaria, 'borda': borda}


# Os mesmos de blocos/codigo/temas.ts; o validador não aceita 'transparent', então vai o hex equivalente.
_TEMA_PADRAO = _tema('', '', '', '')
_TEMA_ESCURO = _tema('#17212b', '#e6edf3', '#32445a', '#00000000')
_TEMAS = {'padrao': _TEMA_PADRAO, 'padrao claro': _TEMA_PADRAO, 'claro': _TEMA_PADRAO, 'escuro': _TEMA_ESCURO,
          'nord': _tema('#2e3440', '#eceff4', '#434c5e', '#4c566a'),
          'dracula': _tema('#282a36', '#f8f8f2', '#44475a', '#6272a4'),
          'solarized': _tema('#fdf6e3', '#586e75', '#eee8d5', '#d3cbb8'),
          'solarized claro': _tema('#fdf6e3', '#586e75', '#eee8d5', '#d3cbb8')}

_LINGUAGENS = {'javascript': 'javascript', 'js': 'javascript', 'c': 'c', 'linguagem c': 'c', 'python': 'python',
               'c++': 'cpp', 'cpp': 'cpp', 'java': 'java', 'c#': 'csharp', 'c sharp': 'csharp', 'go': 'go',
               'golang': 'go', 'rust': 'rust', 'ruby': 'ruby', 'php': 'php', 'r': 'r', 'fortran': 'fortran',
               'matlab': 'matlab', 'typescript': 'typescript', 'sql': 'sql', 'bash': 'bash', 'shell': 'bash',
               'json': 'json', 'html': 'html', 'css': 'css', 'yaml': 'yaml', 'markdown': 'markdown',
               'latex': 'latex', 'texto simples': 'plaintext', 'plaintext': 'plaintext'}

_MODALIDADES = {'quiz': 'quiz', 'multipla escolha': 'quiz', 'votacao': 'votacao', 'enquete': 'votacao',
                'resposta aberta': 'resposta-aberta', 'pergunta aberta': 'resposta-aberta',
                'discursiva': 'resposta-aberta', 'sequencia no grafo': 'sequencia-grafo',
                'sequencia em grafo': 'sequencia-grafo'}


def _alternativas():
    ordinais = ('primeira', 'segunda', 'terceira', 'quarta', 'quinta', 'sexta', 'setima', 'oitava', 'nona', 'decima')
    valores = {}
    for i, (letra, ordinal) in enumerate(zip('abcdefghij', ordinais)):
        for forma in ('letra %s', 'alternativa %s', 'opcao %s', 'para a %s', 'e a %s'):
            valores[forma % letra] = i
        if letra not in 'ae':  # 'para a' e 'e e' são português comum
            valores.update({'para %s' % letra: i, 'e %s' % letra: i})
        valores.update({ordinal: i, 'alternativa %d' % (i + 1): i, 'opcao %d' % (i + 1): i})
    return valores


_OBJETOS_ATIVIDADE = ('da atividade', 'do quiz', 'da votacao', 'da enquete')


def _de_atividade(*nomes):
    return ['%s %s' % (n, o) for n in nomes for o in _OBJETOS_ATIVIDADE]


def _de_codigo(*nomes):
    return ['%s %s' % (n, o) for n in nomes
            for o in ('da atividade de codigo', 'da atividade de digitacao', 'da atividade de reconstrucao')]


OPCOES = [
    # ——— Código ———
    {'id': 'bloco.codigo.linguagem', 'rotulo': 'linguagem do código', 'onde': _ONDE_C + 'Editar código',
     'escopo': 'bloco', 'bloco': 'codigo', 'caminho': 'dados.linguagem', 'tipo': 'escolha', 'valores': _LINGUAGENS,
     'sinonimos': ['linguagem do codigo', 'linguagem do bloco de codigo', 'linguagem de programacao do codigo',
                   'sintaxe do codigo', 'destaque de sintaxe'],
     'exemplos': [('Mude a linguagem do código para Java.', 'java'),
                  ('Coloque a linguagem do bloco de código em C++.', 'cpp')]},
    {'id': 'bloco.codigo.titulo', 'rotulo': 'título do bloco de código', 'onde': _ONDE_C + 'Editar código',
     'escopo': 'bloco', 'bloco': 'codigo', 'caminho': 'dados.titulo', 'tipo': 'texto',
     'sinonimos': ['titulo do codigo', 'titulo do bloco de codigo'],
     'exemplos': [('Mude o título do código para Busca binária.', 'Busca binária')]},
    _liga('bloco.codigo.numeracao', 'dados.numeracao', 'números de linha', _ONDE_C + 'Destacar linhas',
          ['numeros de linha', 'numeros das linhas', 'numeracao de linhas', 'numeracao das linhas'],
          [('Mostre os números de linha.', True), ('Tire a numeração das linhas.', False)]),
    _liga('bloco.codigo.quebraDeLinha', 'dados.quebraDeLinha', 'quebra de linhas longas',
          _ONDE_C + 'Destacar linhas',
          ['quebra de linha', 'quebra de linhas', 'quebra de linhas longas', 'quebra automatica de linha'],
          [('Ative a quebra de linhas longas.', True), ('Desative a quebra de linha.', False)]),
    _liga('bloco.codigo.compacto', 'dados.compacto', 'código recolhido no início', _ONDE_C + 'Destacar linhas',
          ['codigo compactado', 'codigo compacto', 'codigo recolhido', 'codigo colapsado'],
          [('Quero o código recolhido no começo.', True), ('Desative o código compactado.', False)]),
    _liga('bloco.codigo.executar', 'dados.executar', 'botão Executar', _ONDE_C + 'Executar',
          ['botao executar', 'botao de executar', 'botao rodar', 'botao de rodar', 'executar o codigo',
           'rodar o codigo', 'execucao do codigo'],
          [('Esconda o botão Executar.', False), ('Permita executar o código.', True)]),
    _liga('bloco.codigo.digitacao', 'dados.atividades.typing', 'atividade de digitação', _ONDE_C + 'Atividades',
          ['atividade de digitacao'],
          [('Desative a atividade de digitação.', False), ('Permita a atividade de digitação.', True)]),
    _liga('bloco.codigo.reconstrucao', 'dados.atividades.reconstruction', 'atividade de reconstrução',
          _ONDE_C + 'Atividades', ['atividade de reconstrucao'],
          [('Desative a atividade de reconstrução.', False)]),
    {'id': 'bloco.codigo.duracao', 'rotulo': 'duração em segundos da atividade de código',
     'onde': _ONDE_C + 'Atividades', 'escopo': 'bloco', 'bloco': 'codigo',
     'caminho': 'dados.atividades.durationSeconds', 'tipo': 'escolha', 'valores': _duracoes(),
     'sinonimos': _de_codigo('duracao', 'tempo'),
     'exemplos': [('Deixe a duração da atividade de código em 15 minutos.', 900),
                  ('Mude o tempo da atividade de digitação para 90 segundos.', 90)]},
    {'id': 'bloco.codigo.maxAlunos', 'rotulo': 'máximo de alunos da atividade de código',
     'onde': _ONDE_C + 'Atividades', 'escopo': 'bloco', 'bloco': 'codigo',
     'caminho': 'dados.atividades.maxStudents', 'tipo': 'numero', 'minimo': 1, 'maximo': 1000, 'passo': 5,
     'padrao': 45, 'sinonimos': _de_codigo('maximo de alunos', 'limite de alunos', 'numero de alunos'),
     'exemplos': [('Coloque o máximo de alunos da atividade de código em 60.', 60)]},
    {'id': 'bloco.codigo.tema', 'rotulo': 'tema de cores do código', 'onde': _ONDE_C + 'Estilo do código',
     'escopo': 'bloco', 'bloco': 'codigo', 'caminho': 'aparencia', 'tipo': 'escolha', 'valores': _TEMAS,
     'sinonimos': ['tema do codigo', 'tema do bloco de codigo', 'paleta do codigo', 'tema de cores do codigo'],
     'exemplos': [('Mude o tema do código para Dracula.', _TEMAS['dracula']),
                  ('Coloque o tema do bloco de código no padrão.', _TEMA_PADRAO)]},
    {'id': 'bloco.codigo.espaco', 'rotulo': 'espaçamento interno do código', 'onde': _ONDE_C + 'Estilo do código',
     'escopo': 'bloco', 'bloco': 'codigo', 'caminho': 'aparencia.espaco', 'tipo': 'numero', 'minimo': 0,
     'maximo': 2, 'passo': 0.1, 'padrao': 1.1,
     'sinonimos': ['espacamento do codigo', 'espacamento interno do codigo', 'espaco interno do codigo',
                   'espacamento do bloco de codigo'],
     'exemplos': [('Coloque o espaçamento do código em 1,5.', 1.5),
                  ('Aumente o espaçamento interno do código.', ('relativo', 0.1))]},
    *_cores('codigo', 'do código', _ONDE_C, ('do codigo', 'do bloco de codigo')),

    # ——— Atividade ———
    {'id': 'bloco.atividade.modalidade', 'rotulo': 'tipo de atividade', 'onde': _ONDE_A + 'Conteúdo',
     'escopo': 'bloco', 'bloco': 'atividade', 'caminho': 'dados.modalidade', 'tipo': 'escolha',
     'valores': _MODALIDADES,
     'sinonimos': ['tipo de atividade', 'tipo da atividade', 'modalidade da atividade', 'transforme a atividade',
                   'transforme o quiz', 'transforme a votacao', 'transforme a enquete', 'converta a atividade',
                   'converta o quiz', 'converta a votacao'],
     'exemplos': [('Transforme o quiz em votação.', 'votacao'),
                  ('Mude o tipo da atividade para resposta aberta.', 'resposta-aberta')]},
    {'id': 'bloco.atividade.titulo', 'rotulo': 'título da atividade', 'onde': _ONDE_A + 'Conteúdo',
     'escopo': 'bloco', 'bloco': 'atividade', 'caminho': 'dados.titulo', 'tipo': 'texto',
     'sinonimos': _de_atividade('titulo'),
     'exemplos': [('Mude o título do quiz para Revisão.', 'Revisão')]},
    {'id': 'bloco.atividade.pergunta', 'rotulo': 'pergunta da atividade', 'onde': _ONDE_A + 'Conteúdo',
     'escopo': 'bloco', 'bloco': 'atividade', 'caminho': 'dados.pergunta', 'tipo': 'texto',
     'sinonimos': _de_atividade('pergunta', 'enunciado'),
     'exemplos': [('Troque o enunciado do quiz: Escolha a estrutura usada pela BFS', 'Escolha a estrutura usada pela BFS')]},
    {'id': 'bloco.atividade.correta', 'rotulo': 'alternativa correta (contando de 0)',
     'onde': _ONDE_A + 'Alternativas', 'escopo': 'bloco', 'bloco': 'atividade', 'caminho': 'dados.indiceCorreto',
     'tipo': 'escolha', 'valores': _alternativas(),
     'sinonimos': ['resposta correta', 'alternativa correta', 'resposta certa', 'alternativa certa',
                   'gabarito do quiz'],
     'exemplos': [('Marque a letra C como resposta correta.', 2), ('A alternativa correta é a B.', 1),
                  ('A resposta certa é a segunda.', 1)]},
    _liga('bloco.atividade.permiteTexto', 'dados.permiteTexto', 'resposta em texto', _ONDE_A + 'Resposta aberta',
          ['resposta em texto', 'resposta por texto', 'resposta de texto', 'resposta escrita', 'permitir texto',
           'permita texto'],
          [('Desative a resposta em texto.', False), ('Permita texto na resposta.', True)], 'atividade'),
    _liga('bloco.atividade.permiteImagem', 'dados.permiteImagem', 'envio de foto', _ONDE_A + 'Resposta aberta',
          ['envio de foto', 'envio de imagem', 'resposta com foto', 'resposta por foto', 'anexar foto',
           'enviar foto', 'mandar foto', 'permitir foto', 'permita foto'],
          [('Permita foto na resposta.', True), ('Desative o envio de foto.', False)], 'atividade'),
    {'id': 'bloco.atividade.maxCaracteres', 'rotulo': 'máximo de caracteres da resposta',
     'onde': _ONDE_A + 'Resposta aberta', 'escopo': 'bloco', 'bloco': 'atividade',
     'caminho': 'dados.maxCaracteres', 'tipo': 'numero', 'minimo': 1, 'maximo': 10000, 'passo': 100,
     'padrao': 500, 'sinonimos': ['maximo de caracteres', 'limite de caracteres', 'numero de caracteres'],
     'exemplos': [('Limite de caracteres da resposta: 300.', 300),
                  ('Aumente o máximo de caracteres.', ('relativo', 100))]},
    {'id': 'bloco.atividade.duracao', 'rotulo': 'duração em segundos da atividade', 'onde': _ONDE_A + 'Ao vivo',
     'escopo': 'bloco', 'bloco': 'atividade', 'caminho': 'dados.durationSeconds', 'tipo': 'escolha',
     'valores': _duracoes(), 'sinonimos': _de_atividade('duracao', 'tempo'),
     'exemplos': [('Coloque a duração do quiz em 5 minutos.', 300),
                  ('O tempo da votação deve ser de 1 minuto e meio.', 90),
                  ('Mude o tempo da atividade para 2 minutos e 30 segundos.', 150)]},
    {'id': 'bloco.atividade.maxAlunos', 'rotulo': 'máximo de alunos da atividade', 'onde': _ONDE_A + 'Ao vivo',
     'escopo': 'bloco', 'bloco': 'atividade', 'caminho': 'dados.maxStudents', 'tipo': 'numero', 'minimo': 1,
     'maximo': 1000, 'passo': 5, 'padrao': 45,
     'sinonimos': _de_atividade('maximo de alunos', 'limite de alunos', 'numero de alunos'),
     'exemplos': [('Limite de alunos do quiz: 30.', 30)]},
    {'id': 'bloco.atividade.espaco', 'rotulo': 'espaçamento interno da atividade',
     'onde': _ONDE_A + 'Aparência', 'escopo': 'bloco', 'bloco': 'atividade', 'caminho': 'aparencia.espaco',
     'tipo': 'numero', 'minimo': 0, 'maximo': 2, 'passo': 0.1, 'padrao': 0.6,
     'sinonimos': _de_atividade('espacamento', 'espacamento interno', 'espaco interno'),
     'exemplos': [('Coloque o espaçamento do quiz em 1.', 1)]},
    *_cores('atividade', 'da atividade', _ONDE_A, _OBJETOS_ATIVIDADE),
]
