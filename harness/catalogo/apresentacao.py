"""Configurações da apresentação inteira que `globais.interpretar` não lê: projeção, relógio, rótulos e termômetro."""

_SECAO = 'Configurações globais › '
# Só horários de verdade viram valor: o arquivo aceitaria qualquer texto em horarioFim.
_HORARIOS = {forma: '%02d:%02d' % (h, m)
             for h in range(24) for m in range(60)
             for forma in ['%02d:%02d' % (h, m), '%d:%02d' % (h, m), '%dh%02d' % (h, m), '%02dh%02d' % (h, m)]
             + (['%dh' % h, '%d horas' % h] if m == 0 else [])}
_AVANCO = {'rotulo': 'o avanço automático dos slides', 'onde': _SECAO + 'Cronômetro', 'escopo': 'aula',
           'caminho': 'cfg.cronometro.avancarAuto', 'tipo': 'liga'}
_FRASES_DE_AVANCO = ['avanco automatico', 'avanco automatico dos slides', 'avanco automatico de slides',
                     'troca automatica de slides', 'slides avancem sozinhos', 'slides passem sozinhos',
                     'passar os slides sozinho', 'passar de slide sozinho', 'avancar os slides sozinho',
                     'passar os slides automaticamente', 'avancar os slides automaticamente']


def _rotulo_de_todos(nome, rotulo, palavras, exemplo, valor):
    return {'id': 'editor.%s_de_todos_os_slides' % nome, 'rotulo': rotulo, 'onde': _SECAO + 'Rótulos',
            'escopo': 'editor', 'caminho': nome, 'tipo': 'texto',
            'sinonimos': [s % p for p in palavras for s in
                          ('%s de todos os slides', '%s em todos os slides', '%s dos slides', '%s global')],
            'exemplos': [(exemplo, valor)]}


OPCOES = [
    {'id': 'aula.proporcao_da_apresentacao', 'rotulo': 'a proporção da apresentação',
     'onde': _SECAO + 'Projeção', 'escopo': 'aula', 'caminho': 'cfg.proporcao', 'tipo': 'escolha',
     'sinonimos': ['proporcao da apresentacao', 'proporcao na apresentacao', 'proporcao da projecao',
                   'proporcao de tela', 'proporcao da tela', 'proporcao ao apresentar', 'proporcao ao projetar',
                   'projete na proporcao', 'projetar na proporcao', 'apresente na proporcao',
                   'apresentar na proporcao'],
     'valores': {'tela cheia': 'tela', 'tela': 'tela', 'preencher': 'tela', 'slide': 'slide'},
     'exemplos': [('Mude a proporção da apresentação para o formato do slide.', 'slide'),
                  ('Coloque a proporção da projeção em tela cheia.', 'tela')]},
    {'id': 'aula.rolar_antes_de_avancar', 'rotulo': 'rolar o conteúdo antes de avançar',
     'onde': _SECAO + 'Projeção', 'escopo': 'aula', 'caminho': 'cfg.rolarAntesDeAvancar', 'tipo': 'liga',
     'sinonimos': ['rolar antes de avancar', 'rolar antes de passar', 'rolagem antes de avancar',
                   'rolagem antes de passar', 'rolar o conteudo antes', 'rolar o slide antes',
                   'role antes de avancar', 'role antes de passar'],
     'exemplos': [('Ative rolar antes de avançar.', True), ('Desative a rolagem antes de passar o slide.', False)]},
    dict(_AVANCO, id='aula.avanco_automatico', sinonimos=_FRASES_DE_AVANCO,
         tambem={'cfg.cronometro.ativo': True},
         exemplos=[('Ative o avanço automático dos slides.', True), ('Quero que os slides passem sozinhos.', True)]),
    # Desligar o avanço não pode ligar o relógio, por isso não tem `tambem` e vence por ser mais específico.
    dict(_AVANCO, id='aula.avanco_automatico_desligado',
         sinonimos=['%s %s %s' % (verbo, artigo, s) for s in _FRASES_DE_AVANCO if s.startswith(('avanco', 'troca'))
                    for verbo in ('desligue', 'desligar', 'desative', 'desativar', 'tire', 'tirar', 'remova', 'sem')
                    for artigo in (('a',) if s.startswith('troca') else ('o',))],
         exemplos=[('Desative o avanço automático.', False), ('Desligue a troca automática de slides.', False)]),
    {'id': 'aula.modo_do_cronometro', 'rotulo': 'a base do cronômetro', 'onde': _SECAO + 'Cronômetro',
     'escopo': 'aula', 'caminho': 'cfg.cronometro.modo', 'tipo': 'escolha',
     'sinonimos': ['modo do cronometro', 'modo do relogio', 'modo do timer', 'base do cronometro',
                   'base do relogio', 'base do timer'],
     'valores': {'duracao': 'duration', 'horario de termino': 'end-time', 'horario final': 'end-time',
                 'horario': 'end-time', 'termino': 'end-time'},
     'tambem': {'cfg.cronometro.ativo': True},
     'exemplos': [('Troque a base do cronômetro para horário final.', 'end-time'),
                  ('Troque o modo do relógio para duração.', 'duration')]},
    {'id': 'aula.horario_de_termino', 'rotulo': 'o horário de término', 'onde': _SECAO + 'Cronômetro',
     'escopo': 'aula', 'caminho': 'cfg.cronometro.horarioFim', 'tipo': 'escolha',
     'sinonimos': ['horario de termino', 'horario final da apresentacao', 'horario final da aula',
                   'hora de terminar a aula', 'hora de terminar a apresentacao'],
     'valores': _HORARIOS,
     'tambem': {'cfg.cronometro.ativo': True, 'cfg.cronometro.modo': 'end-time'},
     'exemplos': [('Defina o horário de término para 11:30.', '11:30'),
                  ('O horário final da aula é 9h.', '09:00')]},
    {'id': 'aula.contador_de_slides', 'rotulo': 'o contador de slides', 'onde': _SECAO + 'Rótulos',
     'escopo': 'aula', 'caminho': 'cfg.mostrarContador', 'tipo': 'liga',
     'sinonimos': ['contador de paginas', 'contagem de slides', 'numeracao de slides', 'numeracao de paginas',
                   'numeracao das paginas', 'numero da pagina', 'numeros de pagina', 'paginacao dos slides'],
     'exemplos': [('Esconda a numeração de páginas.', False), ('Mostre o número da página.', True)]},
    {'id': 'aula.rotulos_dos_slides', 'rotulo': 'os rótulos dos slides', 'onde': _SECAO + 'Rótulos',
     'escopo': 'aula', 'caminho': 'cfg.mostrarRotulos', 'tipo': 'liga',
     'sinonimos': ['identificacao dos slides', 'cabecalho e rodape dos slides', 'categoria e rodape dos slides'],
     'exemplos': [('Oculte a identificação dos slides.', False),
                  ('Mostre o cabeçalho e rodapé dos slides.', True)]},
    {'id': 'aula.termometro_de_legibilidade', 'rotulo': 'o termômetro de legibilidade',
     'onde': _SECAO + 'Área de trabalho › Alertas de entropia', 'escopo': 'aula', 'caminho': 'cfg.entropia',
     'tipo': 'liga',
     'sinonimos': ['alertas de entropia', 'alerta de entropia', 'alertas de densidade', 'alerta de densidade visual',
                   'alertas de sobrecarga', 'alerta de sobrecarga', 'indicador de legibilidade',
                   'medidor de legibilidade', 'alertas de legibilidade'],
     'exemplos': [('Desligue os alertas de entropia.', False), ('Ative o indicador de legibilidade.', True)]},
    _rotulo_de_todos('category', 'a categoria de todos os slides', ['categoria'],
                     'Mude a categoria de todos os slides para Redes.', 'Redes'),
    _rotulo_de_todos('footer', 'o rodapé de todos os slides', ['rodape', 'texto do rodape'],
                     'Mude o rodapé de todos os slides para Aula 3.', 'Aula 3'),
    _rotulo_de_todos('credit', 'o crédito de todos os slides', ['credito', 'assinatura'],
                     'Coloque o crédito em todos os slides como Profa. Ana.', 'Profa. Ana'),
]
