"""Roteiro de ondas estacionárias para as aulas longas: slides desenhados e conferidos.

Modelo pequeno erra física e não desenha. Para este tema o harness entrega prontos os slides
que dependem de desenho, animação ou dedução; o modelo só completa o que faltar.
Cada função devolve um dicionário com os blocos e a disposição do slide.
"""
import math

AZUL, LARANJA, ROXO, VERMELHO, CINZA = '#2f6fde', '#e8622c', '#7b3fc4', '#d43b3b', '#7a828e'


def _s(categoria, titulo, blocos, colunas=(1,), areas=None, linhas=None):
    return {'categoria': categoria, 'titulo': titulo, 'blocos': blocos, 'colunas': colunas,
            'areas': areas, 'linhas': linhas}


def _num(v, casas=2):
    s = '%.*f' % (casas, v)
    if '.' in s:
        s = s.rstrip('0').rstrip('.')
    return s.replace('.', ',')


# ---------- blocos ----------
def caixa(titulo, texto, eq=None, **visual):
    conteudo = [{'tipo': 'equacao', 'latex': eq}] if eq else []
    conteudo.append({'tipo': 'texto', 'texto': texto})
    return ('caixa', {'titulo': titulo, 'texto': texto, 'conteudo': conteudo, **(visual or {'visual': 'tonal'})})


def lista(itens, titulo='', **op):
    estrutura = [{'rotulo': i[0], 'texto': i[1]} if isinstance(i, tuple) else {'texto': i} for i in itens]
    d = {'itens': [e['texto'] for e in estrutura], 'estrutura': estrutura, **op}
    if titulo:
        d['titulo'] = titulo
    return ('lista', d)


def figura(fonte, alt):
    return ('figura', {'imagem': '', 'tikz': '\\begin{tikzpicture}' + fonte + '\\end{tikzpicture}',
                       'alt': alt, 'legenda': '', 'estiloLegenda': 'nenhuma'})


def cena(peca, params, etapas):
    vista = {'giro': -8, 'inclinacao': 80, 'zoom': 285}
    lista_etapas = []
    for nome, mudanca, nota, *destaque in etapas:
        e = {'nome': nome, 'vista': vista, 'params': {'peca': mudanca} if mudanca else {}, 'nota': nota}
        if destaque:
            e['destaque'] = destaque[0]
        lista_etapas.append(e)
    return ('cena3d', {'cena': '', 'montagem': {'pecas': [{'id': 'peca', 'peca': peca, 'x': 0, 'y': 0,
                                                          'params': params}], 'marcas': [], 'etapas': lista_etapas}})


def atividade(modalidade, titulo, pergunta, segundos, **op):
    return ('atividade', {'modalidade': modalidade, 'titulo': titulo, 'pergunta': pergunta,
                          'durationSeconds': segundos, **op})


def quiz(pergunta, opcoes, certa, titulo='Pare e pense', segundos=90):
    return atividade('quiz', titulo, pergunta, segundos, opcoes=opcoes, indiceCorreto=opcoes.index(certa))


def tabela(cabecalhos, linhas, **op):
    return ('tabela', {'cabecalhos': cabecalhos, 'linhas': linhas,
                       'estilo': {'alinhamento': 'center', 'zebra': True}, **op})


def deducao(passos, objetivo=None):
    ps = [{'nome': n, 'latex': l, 'nota': nota, **({'conta': [{'latex': c, 'nota': cn} for c, cn in conta]} if conta else {})}
          for n, l, nota, *resto in passos for conta in [resto[0] if resto else None]]
    corpo = ' \\\\\n'.join('&' + p['latex'].replace('\\alvo{', '{') for p in ps)
    d = {'ativo': True, 'modo': 'conta', 'nota': 'termo', 'passos': ps}
    if objetivo:
        d['objetivo'] = objetivo
    return ('equacao', {'latex': '\\begin{aligned}\n' + corpo + '\n\\end{aligned}', 'deducao': d, 'tamanho': 42})


# ---------- formas animadas ----------
def _fita(f, x0, x1, yc, esp, ry, n=60):
    cx, rx = (x0 + x1) / 2, (x1 - x0) / 2
    cima, baixo = [], []
    for k in range(n):
        x = x0 + (x1 - x0) * k / (n - 1)
        a, b = max(x - .5, x0), min(x + .5, x1)
        m = (f(b) - f(a)) / (b - a)
        c = math.hypot(1, m)
        nx, ny = -m / c * esp / 2, esp / c / 2
        y = f(x)
        cima.append((x + nx, y + ny))
        baixo.append((x - nx, y - ny))
    return cx, rx, [[round((x - cx) / rx, 4), round(-y / ry, 4)] for x, y in cima + baixo[::-1]]


def _curva(ident, quadros, x0, x1, yc, cor, esp=7, ry=100, nasce=0):
    cx, rx, des = _fita(quadros[0], x0, x1, yc, esp, ry)
    r = {'id': ident, 'base': {'forma': 'livre', 'x': cx, 'y': yc, 'rx': rx, 'ry': ry, 'cor': cor, 'desenho': des}}
    mud = {str(nasce + k): {'desenho': _fita(f, x0, x1, yc, esp, ry)[2]} for k, f in enumerate(quadros) if k and f}
    if nasce:
        r['nasce'] = nasce
    if mud:
        r['mud'] = mud
    return r


def _rot(ident, texto, x, y, tam=28, cor='auto', mud=None, negrito=False):
    base = {'forma': 'texto', 'x': x, 'y': y, 'rotulo': texto, 'tam': tam, 'cor': cor}
    if negrito:
        base['negrito'] = True
    r = {'id': ident, 'base': base}
    if mud:
        r['mud'] = {str(k): v for k, v in mud.items()}
    return r


def _ponto(ident, x, y, cor, r=9, mud=None):
    e = {'id': ident, 'base': {'forma': 'circulo', 'x': x, 'y': y, 'rx': r, 'ry': r, 'cor': cor}}
    if mud:
        e['mud'] = {str(k): v for k, v in mud.items()}
    return e


def _formas(formas, passos, duracao=1000):
    return ('formas', {'passos': passos, 'formas': formas, 'misturar': False, 'duracao': duracao})


def _pulso(altura, largura=42):
    return lambda x: altura * math.exp(-((x - 150) / largura) ** 2)


def _deslizante(ident, f, cor, xs, yc=300, nasce=0, ry=130, esp=8, mais=None):
    r = _curva(ident, [f], 0, 300, yc, cor, esp=esp, ry=ry, nasce=nasce)
    r['base']['x'] = xs[0]
    r['mud'] = {str(nasce + k): {'x': x} for k, x in enumerate(xs) if k}
    for k, v in (mais or {}).items():
        r['mud'].setdefault(str(k), {}).update(v)
    return r


# ---------- slides ----------
def medidas():
    fig = figura(r'''\draw[->,thick] (-0.3,0)--(10.8,0) node[right]{$x$};\draw[->,thick] (0,-1.9)--(0,2.4) node[above]{$y$};
\draw[very thick,blue,domain=0:10,samples=160] plot (\x,{1.4*sin(\x*90)});
\draw[<->,thick,red] (1,1.8)--(5,1.8);\node[red,above] at (3,1.8) {$\lambda$};
\draw[<->,thick] (7,0)--(7,-1.4);\node[right] at (7.05,-0.55) {$A$};
\node[above] at (9,1.45) {crista};\node[below] at (3,-1.45) {vale};''', 'Onda com amplitude e comprimento de onda')
    tab = tabela(['Grandeza', 'Símbolo', 'Unidade'], [['Comprimento de onda', 'λ', 'm'], ['Amplitude', 'A', 'm'],
                                                      ['Frequência', 'f', 'Hz'], ['Velocidade', 'v', 'm/s']])
    return _s('Revisão', 'As medidas de uma onda', [fig, tab], linhas=(1.2, 1))


def palpite():
    return _s('Previsão', 'O que acontece nesta corda?', [
        cena('fis-onda-estacionaria', {'n': 2}, [('Observe', {}, 'Que pontos quase não se mexem?')]),
        atividade('votacao', 'Seu palpite', 'Por que alguns pontos da corda ficam parados?', 60,
                  opcoes=['Falta energia neles', 'Duas ondas se cancelam ali', 'A corda está presa ali'])],
        colunas=(1, 1.2), areas=[[0, 1]])


def onda_3d():
    return _s('Onda que viaja', 'A onda anda, o ponto sobe e desce', [
        cena('fis-onda', {'A': 0.18, 'lambda': 0.9, 'f': 0.5}, [
            ('Onda na corda', {}, 'O ponto marcado só sobe e desce. Quem anda é a forma.', 'v = 0,45 m/s'),
            ('f em dobro', {'lambda': 0.45, 'f': 1}, 'Mesma corda, mesma v: dobrar f corta λ pela metade.',
             'v = 0,45 m/s')]),
        caixa('Equação fundamental', 'Na mesma corda, v não muda: quando f sobe, λ diminui.', eq=r'v = \lambda f')],
        colunas=(1.7, 1), areas=[[0, 1]])


def pulsos():
    h1, h2 = 8, 5
    k = 190 / (h1 + h2)
    p1, p2 = _pulso(h1 * k), _pulso(h2 * k)
    apagado = {2: {'op': 0.25}, 3: {'op': 1}}
    soma = _deslizante('ps', lambda x: p1(x) + p2(x), ROXO, [480], nasce=2, ry=220, esp=10)
    soma['mud'] = {'3': {'oculto': True}}
    return _s('Superposição', 'Quando dois pulsos se cruzam', [_formas([
        _deslizante('pa', p1, AZUL, [190, 330, 480, 630, 770], mais=apagado),
        _deslizante('pb', p2, LARANJA, [770, 630, 480, 330, 190], mais=apagado), soma,
        _rot('sa', '8 cm →', 190, 130, 30, AZUL, {1: {'x': 330}, 2: {'oculto': True}, 3: {'oculto': False, 'x': 630},
                                                  4: {'x': 770}}),
        _rot('sb', '← 5 cm', 770, 185, 30, LARANJA, {1: {'x': 630}, 2: {'oculto': True},
                                                     3: {'oculto': False, 'x': 330}, 4: {'x': 190}}),
        _rot('leg', 'Dois pulsos em sentidos opostos', 480, 420, 34, mud={
            1: {'rotulo': 'Eles se aproximam'},
            2: {'rotulo': '8 + 5 = 13 cm: as alturas se somam', 'cor': ROXO, 'negrito': True},
            3: {'rotulo': 'Depois do encontro, cada um continua igual', 'cor': 'auto', 'negrito': False},
            4: {'rotulo': 'Nada se perdeu'}})], 5),
        caixa('Superposição', 'No encontro, os deslocamentos se somam.', visual='faixa')], linhas=(2.6, 1))


def reflexao():
    xp = 860
    f = _pulso(75)

    def corda(ident, yc, ultimo=None):
        return _curva(ident, [lambda x: 0, None, ultimo or (lambda x: 0), lambda x: 0], 100, xp, yc, CINZA, esp=5, ry=130)

    def pulso(ident, yc, volta):
        r = _deslizante(ident, f, AZUL, [270, 690], yc=yc)
        r['mud']['2'] = {'oculto': True}
        r['mud']['3'] = {'oculto': False, 'x': 270, 'desenho': _fita(volta, 0, 300, yc, 8, 130)[2], 'cor': LARANJA}
        return r

    def legenda(ident, y, meio, fim, yf):
        return _rot(ident, 'vai →', 270, y, 28, AZUL, {1: {'x': 690}, 2: {'rotulo': meio, 'cor': 'auto'},
                                                       3: {'x': 440, 'y': yf, 'rotulo': fim, 'cor': LARANJA}})
    return _s('Reflexão', 'O pulso bate e volta', [_formas([
        corda('c1', 150), corda('c2', 400, lambda x: 150 * math.exp(-((x - xp) / 42) ** 2)),
        pulso('p1', 150, lambda x: -f(x)), pulso('p2', 400, f),
        {'id': 'parede', 'base': {'forma': 'quadrado', 'x': xp + 14, 'y': 150, 'rx': 14, 'ry': 80, 'cor': '#5b6675'}},
        {'id': 'haste', 'base': {'forma': 'quadrado', 'x': xp + 8, 'y': 350, 'rx': 4, 'ry': 105, 'cor': '#5b6675'}},
        _ponto('anel', xp + 8, 400, '#d9a21b', 13, {2: {'y': 250}, 3: {'y': 400}}),
        _rot('t1', 'Ponta presa', 170, 50, 30, negrito=True), _rot('t2', 'Ponta livre', 170, 290, 30, negrito=True),
        legenda('l1', 225, 'a parede puxa para baixo', '← volta invertido', 205),
        legenda('l2', 455, 'o anel sobe o dobro', '← volta sem inverter', 350)], 4, 1100),
        ('texto', {'texto': 'Ponta presa: o pulso volta invertido. Ponta livre: volta do mesmo lado.'})],
        linhas=(4.6, 1))


def soma():
    n, x0, x1 = 4, 170, 830
    k = math.pi * n / (x1 - x0)
    fases = [i * math.pi / 4 for i in range(5)]
    vai = [lambda x, f=f: 42 * math.sin(k * (x - x0) - f) for f in fases]
    vem = [lambda x, f=f: 42 * math.sin(k * (x - x0) + f) for f in fases]
    total = [lambda x, f=f: 84 * math.sin(k * (x - x0)) * math.cos(f) for f in fases]
    return _s('Formação', 'Ida + volta = onda estacionária', [_formas([
        _curva('a', vai, x0, x1, 70, AZUL, ry=60), _curva('b', vem, x0, x1, 200, LARANJA, ry=60),
        _curva('s', total, x0, x1, 400, ROXO, esp=9, ry=110),
        *[_ponto('n%d' % i, x0 + (x1 - x0) * i / n, 400, VERMELHO) for i in range(n + 1)],
        _rot('ra', 'vai →', 90, 70, 30, AZUL), _rot('rb', '← volta', 90, 200, 30, LARANJA),
        _rot('rs', 'soma', 90, 400, 32, ROXO, negrito=True),
        _rot('tempo', 't = 0', 895, 400, 30, mud={i: {'rotulo': 't = ' + t} for i, t in
                                                  enumerate(['0', 'T/8', 'T/4', '3T/8', 'T/2']) if i})], 5, 1100),
        caixa('Clique e observe', 'Os pontos vermelhos nunca saem do lugar: são os nós.', estilo='exemplo')],
        linhas=(3.1, 1))


def leitura():
    fig = figura(r'\draw[->,thick] (-0.3,0)--(12.8,0) node[right]{$x$};'
                 + ''.join(r'\draw[%s,violet,domain=0:12,samples=140] plot (\x,{%s*sin(\x*60)});' % (e, h)
                           for h, e in ((1.5, 'very thick'), (-1.5, 'very thick,dashed'), (.9, 'thick'),
                                        (.35, 'thick'), (-.35, 'thick'), (-.9, 'thick')))
                 + ''.join(r'\filldraw[red,fill=red] (%d,0) circle (0.22);' % x for x in range(0, 13, 3)),
                 'Fotos da mesma corda em vários instantes')
    return _s('Leitura da fórmula', 'Cada parte da fórmula diz uma coisa', [
        ('equacao', {'latex': r'y(x,t) = 2A\,\operatorname{sen}(kx)\cos(\omega t)', 'tamanho': 44}),
        caixa('Só depende do lugar', '2A sen(kx) é a amplitude de cada ponto da corda.'),
        caixa('Só depende do tempo', 'cos(ωt) faz todos oscilarem no mesmo ritmo.'), fig],
        colunas=(1, 1), areas=[[0, 0], [1, 2], [3, 3]], linhas=(1, 1.4, 2))


def deducao_onda():
    return _s('Dedução', 'De onde vem a onda estacionária', [deducao([
        ('Duas ondas', r'y = A\,\operatorname{sen}(kx-\omega t) + A\,\operatorname{sen}(kx+\omega t)',
         'Uma vai, a outra volta.'),
        ('Soma de senos', r'y = 2A\,\operatorname{sen}\left(\frac{a+b}{2}\right)\cos\left(\frac{a-b}{2}\right)',
         'Identidade trigonométrica.', [(r'a = kx-\omega t,\quad b = kx+\omega t', 'Os dois ângulos.'),
                                        (r'\frac{a+b}{2} = kx', 'Média: o tempo some.'),
                                        (r'\frac{a-b}{2} = -\omega t', 'Meia diferença: o lugar some.')]),
        ('Resultado', r'y = \boxed{2A\,\operatorname{sen}(kx)\cos(\omega t)}',
         'Cosseno é par: o sinal de menos desaparece.')], 'Somar as duas ondas')])


def nos():
    return _s('Nós e ventres', 'Pontos parados e pontos que mais vibram', [
        cena('fis-onda-estacionaria', {'n': 3}, [
            ('Pontos parados', {}, 'Os pontos marcados não se movem: são os nós.', '4 nós'),
            ('Máximo movimento', {}, 'No meio entre dois nós fica o ventre.', '3 ventres')]),
        lista([('Nó', 'ponto que não se move'), ('Ventre', 'ponto de maior amplitude'),
               ('Distância', 'nós vizinhos distam λ/2')])], colunas=(1.6, 1), areas=[[0, 1]])


def quiz_nos():
    fig = figura(r'\draw[thick] (0,0)--(8,0);\draw[very thick,violet,domain=0:8,samples=120] plot (\x,{1.2*sin(\x*45)});'
                 r'\draw[very thick,violet,dashed,domain=0:8,samples=120] plot (\x,{-1.2*sin(\x*45)});'
                 r'\filldraw[red,fill=red] (0,0) circle (0.22);\filldraw[red,fill=red] (4,0) circle (0.22);'
                 r'\filldraw[red,fill=red] (8,0) circle (0.22);'
                 r'\draw[<->,thick] (0,-1.6)--(4,-1.6);\node[below] at (2,-1.65) {30 cm};', 'Nós vizinhos a 30 cm')
    return _s('Quiz', 'Meça pelo desenho', [
        quiz('Dois nós vizinhos estão separados por 30 cm. Qual é o comprimento de onda?',
             ['15 cm', '30 cm', '60 cm', '90 cm'], '60 cm'), fig], colunas=(1.5, 1), areas=[[0, 1]])


def harmonicos():
    nomes = [('meia onda: L = λ/2', 'L = λ/2'), ('um nó no meio: L = λ', 'L = λ'),
             ('três ventres: L = 3λ/2', 'L = 3λ/2'), ('quatro ventres: L = 2λ', 'L = 2λ')]
    etapas = [('%d.º harmônico' % k, {} if k == 1 else {'n': k}, t[0].upper() + t[1:], curto)
              for k, (t, curto) in enumerate(nomes, 1)]
    return _s('Harmônicos', 'Os primeiros harmônicos da corda', [
        cena('fis-onda-estacionaria', {'n': 1}, etapas),
        caixa('Regra da corda presa', 'Só cabem números inteiros de meias ondas.', eq=r'L = n\,\frac{\lambda}{2}')],
        colunas=(1.7, 1), areas=[[0, 1]])


def deducao_frequencias():
    return _s('Dedução', 'As frequências permitidas', [deducao([
        ('Encaixe', r'L = n\,\frac{\lambda}{2}', 'Cabem n meias ondas na corda.'),
        ('Comprimento de onda', r'\lambda_n = \frac{2L}{n}', 'Isolamos λ.',
         [(r'2L = n\lambda', 'Multiplica por 2.'), (r'\lambda = \frac{2L}{n}', 'Divide por n.')]),
        ('Onda', r'f = \frac{v}{\lambda}', 'Vem de v = λf.'),
        ('Resultado', r'f_n = \boxed{\frac{n\,v}{2L}}', 'Múltiplos inteiros da fundamental.',
         [(r'v \div \frac{2L}{n} = v\cdot\frac{n}{2L}', 'Dividir é multiplicar pelo inverso.')])],
        'Achar f de cada harmônico')])


def serie():
    comp, v = 0.65, 260
    linhas = [[str(n), _num(2 * comp / n), _num(n * v / (2 * comp), 1)] for n in range(1, 6)]
    tab = tabela(['n', 'λ (m)', 'f (Hz)'], linhas, grafico={
        'ativo': True, 'visao': 'ambos', 'tipo': 'barras', 'colunaX': 0, 'series': [2],
        'titulo': 'Degraus iguais de 200 Hz', 'mostrarValores': True, 'proporcaoPainel': 45})
    codigo = ('codigo', {'codigo': 'v, L = %d, %s   # m/s, m\nfor n in range(1, 6):\n'
                                   '    print(n, "->", round(n * v / (2 * L), 1), "Hz")' % (v, comp),
                         'linguagem': 'python', 'numeracao': True, 'titulo': 'Troque v e L e rode'})
    return _s('Série harmônica', 'Corda de 65 cm com v = 260 m/s', [tab, codigo], linhas=(1.5, 1))


def membrana():
    return _s('Duas dimensões', 'Um tambor também tem nós', [
        ('equacao', {'latex': r'z=\sin(2x)\sin(y)', 'grafico': {'ativo': True, 'xMin': 0, 'xMax': 3.1416, 'opcoes': {
            'autoRotate': True, 'autoRotateSpeed': 'slow'}}}),
        caixa('Linhas nodais', 'Na membrana, os pontos parados formam linhas inteiras.')],
        colunas=(1.8, 1), areas=[[0, 1]])


def _tubo(y, n, fechado):
    amp = r'0.55*sin(\x*%d)' % (15 * n) if fechado else r'0.55*cos(\x*%d)' % (30 * n)
    s = r'\draw[thick] (0,%s)--(6,%s);\draw[thick] (0,%s)--(6,%s);' % (y + .7, y + .7, y - .7, y - .7)
    if fechado:
        s += r'\draw[line width=2.4pt] (0,%s)--(0,%s);' % (y + .7, y - .7)
    for sinal, estilo in (('+', 'very thick'), ('-', 'very thick,dashed')):
        s += r'\draw[%s,blue,domain=0:6,samples=90] plot (\x,{%s%s%s});' % (estilo, y, sinal, amp)
    return s + r'\node[right] at (6.3,%s) {$%sf_1$};' % (y, '' if n == 1 else n)


def tubos():
    aberto = figura(''.join(_tubo(y, n, False) for y, n in ((4.4, 1), (2.2, 2), (0, 3))), 'Tubo aberto')
    fechado = figura(''.join(_tubo(y, n, True) for y, n in ((4.4, 1), (2.2, 3), (0, 5))), 'Tubo fechado')
    return _s('Tubos sonoros', 'Tubo aberto e tubo fechado', [
        aberto, fechado,
        caixa('Aberto nas duas pontas', 'Todos os harmônicos.', eq=r'f_n=\frac{nv}{2L}'),
        caixa('Fechado em uma ponta', 'Só os harmônicos ímpares.', eq=r'f_n=\frac{(2n-1)v}{4L}')],
        colunas=(1, 1), areas=[[0, 1], [2, 3]], linhas=(1.8, 1))


def quiz_tubos():
    return _s('Quiz', 'O próximo som do tubo fechado', [
        quiz('Um tubo fechado em uma ponta tem fundamental de 100 Hz. Qual é o próximo som que ele produz?',
             ['150 Hz', '200 Hz', '300 Hz', '400 Hz'], '300 Hz'),
        caixa('Dica', 'Que harmônicos esse tubo aceita?', estilo='exemplo')], colunas=(1.6, 1), areas=[[0, 1]])


def agua():
    l1, l2, f = 18.5, 56.5, 450
    meia = l2 - l1
    lam = 2 * meia / 100
    v = lam * f

    def n(x):
        return _num(x, 3).replace(',', '{,}')
    desenho = ''
    for x, nivel, rotulo in ((0, l1, 'Reforço 1'), (5.6, l2, 'Reforço 2')):
        h = round(6 - 4.5 * nivel / l2, 2)
        desenho += (r'\draw[thick] (%s,6)--(%s,0)--(%s,0)--(%s,6);\fill[blue!30] (%s,0) rectangle (%s,%s);'
                    % (x, x, x + 1.4, x + 1.4, x, x + 1.4, h)
                    + r'\draw[<->,thick] (%s,%s)--(%s,6);\node[right] at (%s,%s) {%s cm};\node[above] at (%s,6.2) {%s};'
                    % (x + 1.8, h, x + 1.8, x + 1.85, (h + 6) / 2, _num(nivel), x + .7, rotulo))
    return _s('Aplicação', 'Medindo a velocidade do som', [
        figura(desenho, 'Tubo com água em dois níveis'),
        deducao([('Meia onda', r'\frac{\lambda}{2}=L_2-L_1', 'Entre dois reforços seguidos cabe meia onda.',
                  [(r'%s-%s=%s\ \text{cm}' % (n(l2), n(l1), n(meia)), 'A subtração cancela o erro da boca do tubo.')]),
                 ('Onda inteira', r'\lambda=2\cdot %s\ \text{cm}=%s\ \text{m}' % (n(meia), n(lam)), 'Em metros.'),
                 ('Velocidade', r'v=%s\cdot %s=%s\ \text{m/s}' % (n(lam), n(f), n(v)), 'Diapasão de 450 Hz.')])],
        colunas=(1, 1.5), areas=[[0, 1]])


def historia():
    eventos = [('530 a.C.', 'Pitágoras', 'Liga sons agradáveis a razões simples entre comprimentos de corda.'),
               ('1636', 'Mersenne', 'Relaciona a frequência ao comprimento, à tração e à massa da corda.'),
               ('1701', 'Sauveur', 'Estuda os harmônicos e os pontos parados da corda.'),
               ('1746', "d'Alembert", 'Publica a equação da corda vibrante.'),
               ('1859', 'Melde', 'Mostra ondas estacionárias em um fio ligado a um diapasão.')]
    return _s('História', 'Quem desvendou as cordas', [
        ('timeline', {'eventos': [{'quando': q, 'titulo': t, 'texto': x} for q, t, x in eventos], 'estilo': 'classico'})])


def fourier():
    return _s('Timbre', 'Um som é a soma de harmônicos', [
        ('cena3d', {'cena': 'ele-cena-fourier'}),
        caixa('O que observar', 'Mudar a mistura de harmônicos muda o timbre, mesmo com a mesma nota.')],
        colunas=(1.8, 1), areas=[[0, 1]])


def experimento():
    seg = 300
    return _s('Experimento', 'Faça os fusos com um barbante', [
        lista(['Amarre uma ponta do barbante em uma maçaneta.', 'Sacuda a outra ponta até formar um só fuso.',
               'Acelere a mão até formar dois e três fusos.'], 'Passo a passo', ordenada=True),
        atividade('resposta-aberta', 'Resultado do grupo',
                  'O que aconteceu com o ritmo da mão quando surgiram mais fusos?', seg, maxCaracteres=400),
        ('relogio', {'modo': 'cronometro', 'titulo': 'Tempo do grupo', 'duracaoSegundos': seg}),
        caixa('Segurança', 'Use barbante leve e não o estique na altura do rosto.', estilo='alerta')],
        colunas=(1.4, 1), areas=[[0, 1], [3, 2]], linhas=(1.75, 1))


def resumo():
    bs = [tabela(['Caso', 'Comprimento', 'Frequências'], [
        ['Corda presa', 'L = nλ/2', 'f = nv/2L'], ['Tubo aberto', 'L = nλ/2', 'f = nv/2L'],
        ['Tubo fechado', 'L = (2n−1)λ/4', 'f = (2n−1)v/4L']])]
    for valor, legenda in (('λ/2', 'entre dois nós vizinhos'), ('λ/4', 'entre um nó e um ventre'),
                           ('n+1', 'nós no harmônico n da corda')):
        bs.append(('indicador', {'valor': valor, 'unidade': '', 'legenda': legenda}))
    return _s('Resumo', 'Para levar', bs, colunas=(1, 1, 1), areas=[[0, 0, 0], [1, 2, 3]], linhas=(2.6, 1))


def saida():
    return _s('Saída', 'Antes de sair', [atividade(
        'resposta-aberta', 'Responda',
        'Por que apertar a corda do violão em uma casa deixa o som mais agudo? Use L e f na resposta.', 180)])


CAPITULOS = ['Pulsos e superposição', 'Reflexão e formação', 'Nós, ventres e harmônicos', 'Tubos sonoros',
             'Aplicações e história']
FORMULAS = [
    {'nome': 'Frequência da corda', 'situacao': 'Uma corda vibra presa nas duas pontas.', 'expressao': 'n*v/(2*L)',
     'incognita': 'f', 'unidade': 'Hz', 'grandezas': [
         {'simbolo': 'n', 'significado': 'Harmônico', 'unidade': '', 'exemplo': 3},
         {'simbolo': 'v', 'significado': 'Velocidade', 'unidade': 'm/s', 'exemplo': 260},
         {'simbolo': 'L', 'significado': 'Comprimento', 'unidade': 'm', 'exemplo': 0.65}]},
    {'nome': 'Velocidade na corda', 'situacao': 'Um pulso percorre uma corda esticada.', 'expressao': 'sqrt(T/mu)',
     'incognita': 'v', 'unidade': 'm/s', 'grandezas': [
         {'simbolo': 'T', 'significado': 'Tração', 'unidade': 'N', 'exemplo': 90},
         {'simbolo': 'mu', 'significado': 'Densidade linear', 'unidade': 'kg/m', 'exemplo': 0.001}]},
    {'nome': 'Frequência do tubo fechado', 'situacao': 'Um tubo com uma ponta fechada emite um som.',
     'expressao': '(2*n-1)*v/(4*L)', 'incognita': 'f', 'unidade': 'Hz', 'grandezas': [
         {'simbolo': 'n', 'significado': 'Ordem do som', 'unidade': '', 'exemplo': 2},
         {'simbolo': 'v', 'significado': 'Velocidade do som', 'unidade': 'm/s', 'exemplo': 340},
         {'simbolo': 'L', 'significado': 'Comprimento', 'unidade': 'm', 'exemplo': 0.5}]},
]

# (capítulo, prioridade, slide). Prioridade menor entra primeiro quando o pedido é curto.
# 'secao' abre o capítulo; números são a posição em FORMULAS de um exemplo resolvido.
ROTEIRO = [
    (0, 9, 'secao'), (0, 2, medidas), (0, 3, palpite), (0, 2, onda_3d), (0, 1, pulsos),
    (1, 9, 'secao'), (1, 1, reflexao), (1, 1, soma), (1, 3, leitura), (1, 2, deducao_onda),
    (2, 1, 'secao'), (2, 1, nos), (2, 2, quiz_nos), (2, 1, harmonicos), (2, 1, deducao_frequencias), (2, 2, serie),
    (2, 3, 1), (2, 2, 0), (2, 6, membrana),
    (3, 9, 'secao'), (3, 1, tubos), (3, 3, quiz_tubos), (3, 3, 2),
    (4, 9, 'secao'), (4, 2, agua), (4, 3, historia), (4, 4, fourier), (4, 3, experimento),
]


def disponivel(tema_simples):
    return 'estacionari' in tema_simples


def escolher(vagas):
    """Os itens do roteiro que cabem em `vagas` e quantos slides sobram para o modelo."""
    livres = max(min(2, vagas - 24), vagas - len(ROTEIRO), 0)
    ordem = sorted(range(len(ROTEIRO)), key=lambda i: (ROTEIRO[i][1], i))[:max(0, vagas - livres)]
    return [ROTEIRO[i] for i in sorted(ordem)], livres
