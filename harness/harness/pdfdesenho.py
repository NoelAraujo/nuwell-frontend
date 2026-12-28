"""Desenho vetorial de uma página de PDF -> dados dos blocos do site (grafos e tabela).

As coordenadas são frações da página, como as do texto em `pdfaula`."""
import math
import re
from collections import Counter

_NUMERO = r'-?\d+(?:\.\d+)?(?:e-?\d+)?'


def _cor(valor):
    canais = re.findall(r'([\d.]+)(%?)', valor or '')
    if not (valor or '').startswith('rgb') or len(canais) < 3:
        return None
    return '#' + ''.join('%02x' % round(min(float(v) * (2.55 if p else 1), 255)) for v, p in canais[:3])


def tracos(svg):
    """[{pontos, curvo, fechado, cor, cheio}] em pontos do papel, e o tamanho da página."""
    largura, altura = map(float, re.search(r'viewBox="[\d.-]+ [\d.-]+ ([\d.]+) ([\d.]+)"', svg).groups())
    corpo = re.sub(r'<defs>.*?</defs>', '', svg, flags=re.S)
    saida = []
    for m in re.finditer(r'<path ([^>]*?)/>', corpo):
        a = dict(re.findall(r'([\w-]+)="([^"]*)"', m[1]))
        t = re.match(r'matrix\(([^)]*)\)', a.get('transform', ''))
        a1, b1, c1, d1, e1, f1 = [float(v) for v in t[1].split(',')] if t else (1, 0, 0, 1, 0, 0)
        cor, cheio = _cor(a.get('stroke')), _cor(a.get('fill'))
        for parte in re.findall(r'M[^M]+', a.get('d', '')):
            ordens = re.findall(r'([MLCZ])([^MLCZ]*)', parte)
            pontos = []
            for ordem, resto in ordens:
                v = [float(n) for n in re.findall(_NUMERO, resto)]
                if len(v) >= 2:  # da curva fica só a chegada
                    x, y = v[-2:]
                    pontos.append((a1 * x + c1 * y + e1, b1 * x + d1 * y + f1))
            if len(pontos) >= 2:
                saida.append({'pontos': pontos, 'curvo': any(o == 'C' for o, _ in ordens),
                              'fechado': any(o == 'Z' for o, _ in ordens), 'cor': cor, 'cheio': cheio})
    return saida, largura, altura


def _caixa(pontos):
    xs, ys = [p[0] for p in pontos], [p[1] for p in pontos]
    return min(xs), min(ys), max(xs), max(ys)


def _vermelha(cor):
    if not cor:
        return False
    r, g, b = (int(cor[i:i + 2], 16) for i in (1, 3, 5))
    return r > 150 and g < 100 and b < 100


def _circulos(lista, largura):
    nos = []
    for t in lista:
        if not (t['curvo'] and t['fechado']):
            continue
        x0, y0, x1, y1 = _caixa(t['pontos'])
        w, h = x1 - x0, y1 - y0
        if not .015 * largura < w < .16 * largura or not .8 < w / max(h, .01) < 1.25:
            continue
        c = ((x0 + x1) / 2, (y0 + y1) / 2)
        igual = next((n for n in nos if math.dist(n['c'], c) < n['r'] * .5), None)
        if igual:  # contorno e preenchimento do mesmo nó
            igual['cor'] = igual['cor'] or t['cor']
        else:
            nos.append({'c': c, 'r': w / 2, 'cor': t['cor'] or t['cheio'], 'cheio': None})
    for t in lista:  # o preenchimento pode vir num traço à parte, sem fechar
        x0, y0, x1, y1 = _caixa(t['pontos'])
        c = ((x0 + x1) / 2, (y0 + y1) / 2)
        for n in nos if t['cheio'] and t['curvo'] else ():
            if math.dist(n['c'], c) < n['r'] * .3 and abs((x1 - x0) / 2 - n['r']) < n['r'] * .3:
                n['cheio'] = t['cheio']
    return nos


def _pontas(lista, largura):
    """Bico de cada seta: a aberta (dois riscos) ou a cheia (triângulo pequeno)."""
    bicos = []
    for t in lista:
        x0, y0, x1, y1 = _caixa(t['pontos'])
        if max(x1 - x0, y1 - y0) > .06 * largura:
            continue
        if len(t['pontos']) == 3 and not t['fechado'] and not t['curvo']:
            bicos.append(t['pontos'][1])
        elif t['cheio'] and t['fechado'] and max(x1 - x0, y1 - y0) < .03 * largura:
            bicos.append(((x0 + x1) / 2, (y0 + y1) / 2))
    return bicos


def grafos(lista, palavras, largura, altura):
    """Grafos da página: nós rotulados e as linhas que ligam um ao outro."""
    nos = _circulos(lista, largura)
    for n in nos:
        dentro = [p for p in palavras if math.dist((p['x'] * largura, p['y'] * altura), n['c']) < n['r']]
        n['palavras'] = dentro
        n['rotulo'] = ' '.join(p['texto'] for p in sorted(dentro, key=lambda p: p['x']))
    if len(nos) < 2:
        return []
    bicos = _pontas(lista, largura)
    ligacoes = []
    for t in lista:
        if t['fechado'] or len(t['pontos']) != 2 and not (t['curvo'] and len(t['pontos']) <= 4):
            continue
        a, b = t['pontos'][0], t['pontos'][-1]
        if math.dist(a, b) < .02 * largura:
            continue
        perto = lambda p: min(nos, key=lambda n: math.dist(p, n['c']) - n['r'])
        na, nb = perto(a), perto(b)
        if na is nb or any(math.dist(p, n['c']) > n['r'] * 1.9 for p, n in ((a, na), (b, nb))):
            continue
        seta = lambda p: min((math.dist(p, q) for q in bicos), default=1e9) < max(na['r'], .02 * largura)
        # A linha se afasta do bico no sentido do outro nó: vale o bico que está sobre ela.
        sobre = lambda p, o: any(math.dist(p, q) + math.dist(q, o) < math.dist(p, o) + 1.5
                                 and math.dist(p, q) < max(na['r'], .02 * largura) for q in bicos)
        ligacoes.append((na, nb, seta(a) and sobre(a, b), seta(b) and sobre(b, a), t['cor']))
    # Cada componente é um desenho; um rótulo repetido é outro grafo na mesma página.
    grupo = {id(n): n for n in nos}
    raiz = {id(n): id(n) for n in nos}

    def achar(i):
        while raiz[i] != i:
            i = raiz[i]
        return i
    for na, nb, *_ in ligacoes:
        raiz[achar(id(na))] = achar(id(nb))
    partes = {}
    for i, n in grupo.items():
        partes.setdefault(achar(i), []).append(n)
    partes = [p for p in partes.values() if len(p) > 1] or []
    rotulos = [n['rotulo'] for p in partes for n in p]
    if len(set(rotulos)) == len(rotulos) and len(partes) > 1:
        partes = [[n for p in partes for n in p]]
    nos_rotulos = [p for n in nos for p in n['palavras']]
    soltas = [p for p in palavras if p not in nos_rotulos]
    regioes = [t for t in lista if t['fechado'] and not t['curvo'] and not t['cheio'] and t['cor'] and len(t['pontos']) >= 3]
    return [g for g in (_grafo(p, ligacoes, largura, altura, soltas, regioes) for p in partes) if g]


def _dentro(p, poligono):
    dentro = False
    for (ax, ay), (bx, by) in zip(poligono, poligono[1:] + poligono[:1]):
        if (ay > p[1]) != (by > p[1]) and p[0] < (bx - ax) * (p[1] - ay) / (by - ay) + ax:
            dentro = not dentro
    return dentro


def _conjuntos(nos, regioes, soltas, largura, altura):
    """Regiões desenhadas em volta de vértices, com a letra de fora que dá nome a cada uma: [(nome, nós, palavra, caixa)]."""
    saida = []
    for t in regioes:
        meus = [n for n in nos if _dentro(n['c'], t['pontos'])]
        if not 0 < len(meus) < len(nos):
            continue
        def longe(p):
            q = (p['x'] * largura, p['y'] * altura)
            return min(math.dist(q, (a[0] + (b[0] - a[0]) * k / 20, a[1] + (b[1] - a[1]) * k / 20))
                       for a, b in zip(t['pontos'], t['pontos'][1:] + t['pontos'][:1]) for k in range(20))
        letras = [p for p in soltas if re.fullmatch(r"[A-Z]'?", p['texto']) and longe(p) < .12 * largura
                  and all(p is not s[2] for s in saida)]
        if letras:
            p = min(letras, key=longe)
            saida.append((p['texto'], meus, p, _caixa(t['pontos'])))
    vistos = [id(n) for _, meus, *_ in saida for n in meus]
    return saida if len(vistos) == len(set(vistos)) else []


def _pesos(minhas, soltas, largura, altura):
    """Número solto junto do meio de uma linha é o peso dela."""
    pares = []
    for i, p in enumerate(soltas):
        if not re.fullmatch(r'-?\d+(?:[.,]\d+)?', p['texto']):
            continue
        x, y = p['x'] * largura, p['y'] * altura
        for na, nb, *_ in minhas:
            (ax, ay), (bx, by) = na['c'], nb['c']
            t = ((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / max(math.dist(na['c'], nb['c']) ** 2, 1)
            longe = math.dist((x, y), (ax + t * (bx - ax), ay + t * (by - ay)))
            if .15 < t < .85 and longe < .06 * largura:
                pares.append((longe + abs(t - .5) * 4, i, (id(na), id(nb)), p))
    pesos, usadas = {}, []
    for _, i, par, p in sorted(pares, key=lambda v: v[0]):
        if par not in pesos and p not in usadas:
            valor = float(p['texto'].replace(',', '.'))
            pesos[par] = int(valor) if valor == int(valor) else valor
            usadas.append(p)
    return (pesos, usadas) if len(pesos) >= .6 * len(minhas) else ({}, [])


def _grafo(nos, ligacoes, largura, altura, soltas=(), regioes=()):
    nomes = [n['rotulo'] for n in nos]
    unicos = all(nomes) and len(set(nomes)) == len(nomes)
    ident = {id(n): n['rotulo'] if unicos else 'n%d' % (i + 1) for i, n in enumerate(nos)}
    minhas = [l for l in ligacoes if id(l[0]) in ident and id(l[1]) in ident]
    dirigido = any(l[2] or l[3] for l in minhas)
    pesos, usadas = _pesos(minhas, soltas, largura, altura)
    # Com mais de uma cor de linha, a vermelha (ou a menos usada) é a que o professor destaca.
    cores = Counter(l[4] for l in minhas)
    ordem = sorted(cores, key=lambda c: (not _vermelha(c), cores[c]))
    # O vermelho fica com o tom quente do tema; as demais, com a cor de destaque.
    destaque = {c: 2 if _vermelha(c) else 1 for c in ordem[:min(len(ordem) - 1, 2)]}
    arestas, vistas = [], set()
    for na, nb, volta, ida, cor in minhas:
        pares = [(na, nb)] if ida or not (volta or ida) else []
        pares += [(nb, na)] if volta else []
        for a, b in pares:
            par = (ident[id(a)], ident[id(b)])
            if par not in vistas and (dirigido or par[::-1] not in vistas):
                vistas.add(par)
                arestas.append({'de': par[0], 'para': par[1], 'peso': 1, **({'peso': pesos[chave]} if (chave := (id(na), id(nb))) in pesos else {}),
                                **({'destaque': destaque[cor]} if cor in destaque else {})})
    if not arestas:
        return None
    # O bloco do site desenha em torno de (0, 0), com cerca de 14 x 8 unidades à vista.
    x0, y0, x1, y1 = _caixa([n['c'] for n in nos])
    comum = Counter(n['cor'] for n in nos).most_common(1)[0][0]
    cheio = 1.6 if len(nos) <= 12 else 1.2  # nó que o original destaca fica maior; a cor é a do tema
    fundos = Counter(n['cheio'] for n in nos)
    menor = min(fundos, key=fundos.get) if len(fundos) == 2 and min(fundos.values()) >= 2 else ''
    conjuntos = _conjuntos(nos, regioes, soltas, largura, altura)
    if conjuntos:
        usadas = usadas + [p for _, _, p, _ in conjuntos]
        nomeados = sorted(conjuntos, key=lambda c: c[0])
        # A cor segue o nome do conjunto, igual em todos os exemplos da aula.
        segundo = {id(n) for n in nomeados[1][1]} if len(nomeados) > 1 else set()
    else:
        segundo = {id(n) for n in nos if menor != '' and n['cheio'] == menor}
    escala = min(14 / max(x1 - x0, 1), 8 / max(y1 - y0, 1), 14 / (.3 * largura))
    vertices = [{'id': ident[id(n)], 'x': round((n['c'][0] - (x0 + x1) / 2) * escala, 2),
                 'y': round(((y0 + y1) / 2 - n['c'][1]) * escala, 2), 'z': 0,
                 **({'grupo': 2} if id(n) in segundo else {}),
                 **({'rotulo': n['rotulo']} if not unicos and n['rotulo'] else {}),
                 'tamanho': cheio if n['cor'] == comum else min(cheio + .35, 2)} for n in nos]
    caixa = (min(n['c'][0] - n['r'] for n in nos) / largura, min(n['c'][1] - n['r'] for n in nos) / altura,
             max(n['c'][0] + n['r'] for n in nos) / largura, max(n['c'][1] + n['r'] for n in nos) / altura)
    for *_, (ax, ay, bx, by) in conjuntos:
        caixa = (min(caixa[0], ax / largura), min(caixa[1], ay / altura), max(caixa[2], bx / largura), max(caixa[3], by / altura))
    em_ordem = sorted(conjuntos, key=lambda c: c[0])
    titulo = ' · '.join('%s = {%s}' % (nome, ', '.join(sorted(n['rotulo'] for n in meus))) for nome, meus, *_ in em_ordem)
    if len(em_ordem) != 2 or sum(len(meus) for _, meus, *_ in em_ordem) != len(nos):
        em_ordem = []  # só a partição em dois ganha contorno
    return {'tipo': 'grafos', 'caixa': caixa, 'cheios': {ident[id(n)]: n['cheio'] for n in nos}, 'palavras': [p for n in nos for p in n['palavras']] + usadas, 'dados': {
        'vertices': vertices, 'arestas': arestas, 'dirigido': dirigido, 'pesos': bool(pesos), 'plano': '2d', 'zoom': 1.5,
        **({'titulo': titulo} if titulo else {}), **({'conjuntos': [nome for nome, *_ in em_ordem]} if em_ordem else {}),
        **({} if unicos or any(nomes) else {'nomes': 'nenhum'})}}


def _niveis(valores, folga):
    saida = []
    for v in sorted(valores):
        if not saida or v - saida[-1] > folga:
            saida.append(v)
    return saida


def tabela(lista, palavras, largura, altura):
    """Grade de linhas retas com texto nas células; rótulos em cima e à esquerda viram cabeçalho e 1ª coluna."""
    deitadas, em_pe = [], []
    for t in lista:
        if t['curvo']:
            continue
        for a, b in zip(t['pontos'], t['pontos'][1:] + (t['pontos'][:1] if t['fechado'] else [])):
            if abs(a[1] - b[1]) < .5 and abs(a[0] - b[0]) > 6:
                deitadas.append((a, b))
            elif abs(a[0] - b[0]) < .5 and abs(a[1] - b[1]) > 6:
                em_pe.append((a, b))
    if len(deitadas) < 3 or len(em_pe) < 3:
        return None
    y0, y1 = min(p[1] for r in em_pe for p in r), max(p[1] for r in em_pe for p in r)
    deitadas = [r for r in deitadas if y0 - 2 <= r[0][1] <= y1 + 2]
    xs, ys = _niveis([r[0][0] for r in em_pe], 3), _niveis([r[0][1] for r in deitadas], 3)
    if len(xs) < 3 or len(ys) < 3 or len(xs) > 20 or len(ys) > 30:
        return None
    # Uma grade de verdade: cada coluna tem parede em quase toda a altura.
    paredes = Counter()
    for a, b in em_pe:
        paredes[min(range(len(xs)), key=lambda i: abs(xs[i] - a[0]))] += abs(a[1] - b[1])
    if min(paredes.get(i, 0) for i in range(len(xs))) < .7 * (ys[-1] - ys[0]):
        return None
    cw, ch = (xs[-1] - xs[0]) / (len(xs) - 1), (ys[-1] - ys[0]) / (len(ys) - 1)
    celulas = [[[] for _ in xs[:-1]] for _ in ys[:-1]]
    topo, lado = [[] for _ in xs[:-1]], [[] for _ in ys[:-1]]
    caixa = [xs[0], ys[0], xs[-1], ys[-1]]
    for p in palavras:
        x, y = p['x'] * largura, p['y'] * altura
        c = next((i for i in range(len(xs) - 1) if xs[i] <= x <= xs[i + 1]), None)
        l = next((i for i in range(len(ys) - 1) if ys[i] <= y <= ys[i + 1]), None)
        curto = len(p['texto']) <= 8
        if c is not None and l is not None:
            celulas[l][c].append(p)
        elif c is not None and curto and 0 < ys[0] - y < 1.1 * ch:
            topo[c].append(p)
        elif l is not None and curto and 0 < xs[0] - x < 1.1 * cw:
            lado[l].append(p)
    junto = lambda ps: ' '.join(p['texto'] for p in sorted(ps, key=lambda p: p['x']))
    linhas = [[junto(c) for c in l] for l in celulas]
    if sum(bool(c) for l in linhas for c in l) < .5 * len(linhas) * len(linhas[0]):
        return None
    if sum(map(bool, topo)) >= .5 * len(topo):
        cabecalhos = [junto(c) for c in topo]
        caixa[1] -= ch
    else:
        cabecalhos, linhas = linhas[0], linhas[1:]
        lado = lado[1:]
    if sum(map(bool, lado)) >= .5 * max(len(lado), 1):
        cabecalhos = [''] + cabecalhos
        linhas = [[junto(r)] + l for r, l in zip(lado, linhas)]
        caixa[0] -= cw * .8
    usadas = [p for grupo in [*topo, *lado, *(c for l in celulas for c in l)] for p in grupo]
    return {'tipo': 'tabela', 'palavras': usadas, 'caixa': (caixa[0] / largura, caixa[1] / altura, caixa[2] / largura, caixa[3] / altura),
            'dados': {'cabecalhos': cabecalhos, 'linhas': linhas,
                      'estilo': {'bordas': True, 'alinhamento': 'center', 'compacta': True}}}


def tabela_aberta(lista, palavras, largura, altura):
    """Tabela sem grade: um risco deitado separa o cabeçalho e um em pé separa a primeira coluna."""
    retas = [_caixa(t['pontos']) for t in lista if not t['curvo'] and not t['fechado'] and len(t['pontos']) == 2]
    for hx0, hy, hx1, _ in [r for r in retas if r[3] - r[1] < .5 and r[2] - r[0] > .15 * largura]:
        colunas = _niveis([r[0] for r in retas if r[2] - r[0] < .5 and r[3] - r[1] > 6 and hx0 < r[0] < hx1], 2)
        for vx in colunas if len(colunas) == 1 else ():
            em_pe = [r for r in retas if r[2] - r[0] < .5 and abs(r[0] - vx) < 2]
            y0, y1 = min(r[1] for r in em_pe), max(r[3] for r in em_pe)
            if not (y0 < hy - 5 and hy + 5 < y1):
                continue
            usadas = [p for p in palavras if hx0 - 4 < p['x'] * largura < hx1 + 4 and y0 - 2 < p['y'] * altura < y1 + 2]
            ys = _niveis([p['y'] * altura for p in usadas], .02 * altura)
            xs = _niveis([p['x'] * largura for p in usadas if p['x'] * largura > vx], .025 * largura)
            if len(ys) < 2 or not xs or len(xs) > 19:
                continue
            celulas = [['' for _ in range(len(xs) + 1)] for _ in ys]
            for p in sorted(usadas, key=lambda p: p['x']):
                x, y = p['x'] * largura, p['y'] * altura
                l = max(i for i, v in enumerate(ys) if v <= y + .01)
                c = 0 if x < vx else 1 + max(i for i, v in enumerate(xs) if v <= x + .01)
                celulas[l][c] = (celulas[l][c] + ' ' + p['texto']).strip()
            cheias = sum(bool(c) for l in celulas for c in l)
            if cheias < .8 * len(ys) * (len(xs) + 1) or max(len(c) for l in celulas for c in l) > 24:
                continue
            return {'tipo': 'tabela', 'palavras': usadas,
                    'caixa': (hx0 / largura, y0 / altura, hx1 / largura, y1 / altura),
                    'dados': {'cabecalhos': celulas[0], 'linhas': celulas[1:],
                              'estilo': {'bordas': True, 'alinhamento': 'center', 'compacta': True}}}
    return None


def molduras(lista, palavras, largura, altura):
    """Retângulos com texto corrido dentro (teorema, conclusão), em frações da página."""
    deitadas, em_pe, saida = [], [], []
    for t in lista:
        x0, y0, x1, y1 = _caixa(t['pontos'])
        if x1 - x0 > .25 * largura and y1 - y0 < 2.5:
            deitadas.append((x0, x1, (y0 + y1) / 2))
        elif y1 - y0 > .04 * altura and x1 - x0 < 2.5:
            em_pe.append((y0, y1, (x0 + x1) / 2))
        elif t['fechado'] and .25 * largura < x1 - x0 < .97 * largura and .06 * altura < y1 - y0 < .9 * altura \
                and (t['cor'] or t['cheio'] not in (None, '#ffffff')):
            saida.append((x0, y0, x1, y1))
    for i, (ax, bx, ay) in enumerate(sorted(deitadas, key=lambda d: d[2])):
        for cx, dx, cy in sorted(deitadas, key=lambda d: d[2])[i + 1:]:
            lados = [e for e in em_pe if abs(e[0] - ay) < 4 and abs(e[1] - cy) < 4]
            if cy - ay > .05 * altura and abs(ax - cx) < 4 and abs(bx - dx) < 4 \
                    and any(abs(e[2] - ax) < 4 for e in lados) and any(abs(e[2] - bx) < 4 for e in lados):
                saida.append((ax, ay, bx, cy))
                break
    prontas = []
    for x0, y0, x1, y1 in saida:
        m = (x0 / largura, y0 / altura, x1 / largura, y1 / altura)
        dentro = [p for p in palavras if m[0] < p['x'] < m[2] and m[1] < p['y'] < m[3]]
        if sum(len(p['texto']) for p in dentro) >= 20 and not any(abs(m[1] - n[1]) < .02 for n in prontas):
            prontas.append(m)
    return prontas


def reconhecer(svg, palavras):
    """(blocos nativos, da esquerda para a direita; molduras de texto)."""
    lista, largura, altura = tracos(svg)
    achados = grafos(lista, palavras, largura, altura)
    # As setas do grafo ao lado não são paredes da tabela.
    def no_grafo(t):
        x0, y0, x1, y1 = _caixa(t['pontos'])
        return any(g['caixa'][0] <= (x0 + x1) / 2 / largura <= g['caixa'][2]
                   and g['caixa'][1] <= (y0 + y1) / 2 / altura <= g['caixa'][3] for g in achados)
    def pagina_toda(t):  # o fundo do slide também não
        x0, y0, x1, y1 = _caixa(t['pontos'])
        return x1 - x0 > .97 * largura and y1 - y0 > .97 * altura
    resto = [t for t in lista if not no_grafo(t) and not pagina_toda(t)]
    livres = [p for p in palavras if not any(p in g['palavras'] for g in achados)]
    grade = tabela(resto, livres, largura, altura) or tabela_aberta(resto, livres, largura, altura)
    return sorted(achados + ([grade] if grade else []), key=lambda g: g['caixa'][0]), \
        [] if grade else molduras(lista, palavras, largura, altura)
