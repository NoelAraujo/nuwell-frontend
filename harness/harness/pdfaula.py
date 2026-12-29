"""PDF de uma aula em slides -> slides do site. Texto, posição e desenhos vêm do próprio PDF
(poppler); o modelo só entra nas páginas escaneadas."""

import base64
import contextlib
import html
import json
import re
import shutil
import subprocess
import tempfile
import unicodedata
from collections import Counter
from pathlib import Path

from . import aulaguiada, pdfdesenho, pdfmat, pdfpassos
from . import pdfrico
from .ollama import Cancelado, ErroOllama

MAX_PDF = 24 * 1024 * 1024
MAX_PAGINAS = 200
MAX_FIGURAS = 16 * 1024 * 1024  # em data URL, somadas
LARGURA = 1000                  # largura em que as páginas são desenhadas


class ErroPdf(ValueError):
    pass


def _rodar(*args, texto=True):
    try:
        r = subprocess.run(args, capture_output=True, timeout=120, check=True)
    except FileNotFoundError:
        raise ErroPdf('Falta o programa %s (pacote poppler-utils).' % args[0])
    except (subprocess.CalledProcessError, subprocess.TimeoutExpired):
        raise ErroPdf('Não consegui ler o PDF. Confira se o arquivo abre e não tem senha.')
    return r.stdout.decode('utf-8', 'replace') if texto else r.stdout


def _palavras(texto):
    sem = unicodedata.normalize('NFD', texto.lower()).encode('ascii', 'ignore').decode()
    return re.findall(r'[a-z0-9]{2,}', sem)


# --- leitura ----------------------------------------------------------------

# Fontes Symbol e Wingdings chegam como caracteres de uso privado, que na tela viram quadradinhos.
_SIMBOLOS = str.maketrans({chr(0xf000 + c): v for c, v in {
    0x44: 'Δ', 0x64: 'δ', 0x61: 'α', 0x62: 'β', 0x67: 'γ', 0x70: 'π', 0x71: 'θ', 0x6c: 'λ', 0x6d: 'μ', 0x72: 'ρ',
    0x73: 'σ', 0x77: 'ω', 0x57: 'Ω', 0x53: 'Σ', 0xae: '→', 0xe0: '→', 0xde: '⇒', 0xab: '↔', 0x3d: '=', 0x2b: '+',
    0x2d: '−', 0xb1: '±', 0xb3: '≥', 0xa3: '≤', 0xb9: '≠', 0xbb: '≈', 0xb4: '×', 0xd7: '·', 0xb0: '°', 0xa5: '∞',
    0xb7: '•', 0xa7: '▪', 0xd8: '▶', 0xfc: '✓'}.items()})


def _posicoes(pdf, pasta):
    """Imagens e linhas de texto de cada página e onde estão, em frações da página."""
    _rodar('pdftohtml', '-xml', '-nodrm', '-q', str(pdf), str(pasta / 'x'))
    saida, linhas, fontes = {}, {}, {}
    xml = (pasta / 'x.xml').read_text('utf-8', 'replace')
    for trecho in xml.split('<page ')[1:]:
        topo = dict(re.findall(r'(\w+)="([\d.-]+)"', trecho[:trecho.find('>')]))
        largura, altura = float(topo['width']), float(topo['height'])
        caixas = []
        for achado in re.finditer(r'<image ([^>]*)/>', trecho):
            a = dict(re.findall(r'(\w+)="([\d.-]+)"', achado[1]))
            x, y = float(a['left']) / largura, float(a['top']) / altura
            w, h = abs(float(a['width'])) / largura, abs(float(a['height'])) / altura
            if w >= .12 and h >= .1:
                caixas.append((max(x, 0), max(y, 0), min(x + w, 1), min(y + h, 1)))
        saida[int(topo['number'])] = caixas
        for f in re.finditer(r'<fontspec id="(\d+)"[^>]*family="([^"]*)" color="([^"]*)"', trecho):
            fontes[f[1]] = f[2], f[3]
        textos = linhas[int(topo['number'])] = []
        for t in re.finditer(r'<text ([^>]*)>(.*?)</text>', trecho):
            a = dict(re.findall(r'(\w+)="([\d.-]+)"', t[1]))
            dito = html.unescape(re.sub(r'<[^>]+>', '', t[2])).translate(_SIMBOLOS).strip()
            if dito:
                x, y = float(a['left']) / largura, float(a['top']) / altura
                familia, cor = fontes.get(a.get('font'), ('', '#000000'))
                mono = bool(re.search(r'mono|courier|consol|cmtt|typewriter|txtt|xbtt|xtt|sftt|inconsolata', familia, re.I))
                textos.append({'corpo': float(a['height']) / altura, 'x0': x, 'y0': y,
                               'x1': x + float(a['width']) / largura, 'y1': y + float(a['height']) / altura,
                               'texto': dito, 'mono': mono,
                               'trechos': [(dito, cor.lower(), '<b>' in t[2], '<i>' in t[2], mono)]})
    return saida, linhas


_EXPOENTES = str.maketrans('0123456789+-n', '⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻ⁿ')
_INDICES = str.maketrans('0123456789+-', '₀₁₂₃₄₅₆₇₈₉₊₋')


def _deslocado(f, atual):
    """Índice ou expoente: pedaço curto, menor que a linha e acima ou abaixo da base dela."""
    if atual['mono'] or f['mono'] or len(f['texto']) > 3 or f['corpo'] >= .85 * atual['corpo']:
        return f['texto']
    baixo = (f['y0'] + f['corpo']) - (atual['y0'] + atual['corpo'])
    if baixo > .08 * atual['corpo']:
        return f['texto'].translate(_INDICES)
    return f['texto'].translate(_EXPOENTES) if baixo < -.2 * atual['corpo'] else f['texto']


def juntar(fragmentos):
    """Os pedaços de cada linha (muda a cor, muda o pedaço) em um só; coluna afastada fica à parte."""
    fileiras = []
    for f in sorted(fragmentos, key=lambda f: (f['y0'] + f['y1']) / 2):
        meio = (f['y0'] + f['y1']) / 2
        ultima = fileiras[-1] if fileiras else None
        if ultima and abs(meio - ultima[0]) < .6 * max(f['corpo'], ultima[1][0]['corpo']):
            ultima[1].append(f)
        else:
            fileiras.append((meio, [f]))
    saida = []
    for _, fileira in fileiras:
        atual = None
        for f in sorted(fileira, key=lambda f: f['x0']):
            if atual and f['x0'] - atual['x1'] < .04:
                folga = f['x0'] - atual['x1']
                dito = _deslocado(f, atual)
                atual.update(texto=atual['texto'] + (' ' if folga > .006 else '') + dito,
                             trechos=atual['trechos'] + [((' ' if folga > .006 else '') + dito, *f['trechos'][0][1:])], x1=max(atual['x1'], f['x1']),
                             y1=max(atual['y1'], f['y1']), mono=atual['mono'] and f['mono'],
                             corpo=max(atual['corpo'], f['corpo']))
            else:
                atual = dict(f)
                saida.append(atual)
    return saida


def palavras(fragmentos):
    """Cada palavra e o seu centro."""
    saida = []
    for f in fragmentos:
        largura = (f['x1'] - f['x0']) / max(len(f['texto']), 1)
        for m in re.finditer(r'\S+', f['texto']):
            saida.append({'texto': m[0], 'x': f['x0'] + largura * (m.start() + m.end()) / 2,
                          'y': (f['y0'] + f['y1']) / 2})
    return saida


def rico(trechos, base=None):
    """Os trechos com o papel de cor e a ênfase, na marcação do site. `base` é a cor comum do trecho."""
    juntos = []
    for dito, *estilo in trechos:
        if juntos and juntos[-1][1] == estilo:
            juntos[-1][0] += dito
        else:
            juntos.append([dito, estilo])
    saida = ''
    for dito, (cor, negrito, italico, mono) in juntos:
        miolo = dito.strip()
        if not miolo:
            saida += dito
            continue
        feito = miolo
        for ligado, comando in ((mono, 'texttt'), (italico, 'textit'), (negrito, 'textbf')):
            if ligado and '{' not in miolo and '}' not in miolo:
                feito = '\\%s{%s}' % (comando, feito)
        if cor and cor != base and '{' not in miolo and '}' not in miolo:
            feito = '\\textcolor{%s}{%s}' % (cor, feito)
        saida += dito[:len(dito) - len(dito.lstrip())] + feito + dito[len(dito.rstrip()):]
    return saida


def _pgm(arquivo):
    dados = arquivo.read_bytes()
    cabecalho = re.match(rb'P5\s+(\d+)\s+(\d+)\s+\d+\s', dados)
    return int(cabecalho[1]), int(cabecalho[2]), dados[cabecalho.end():]


def _tintas(pdf, pasta):
    """{página: (largura, altura, pontos escuros)} de uma versão pequena de cada página."""
    _rodar('pdftoppm', '-gray', '-scale-to-x', '240', '-scale-to-y', '-1', str(pdf), str(pasta / 't'))
    saida = {}
    for arquivo in pasta.glob('t-*.pgm'):
        w, h, pixels = _pgm(arquivo)
        saida[int(arquivo.stem.split('-')[1])] = (w, h, {i for i, v in enumerate(pixels) if v < 215})
    return saida


def _manchas(pontos, largura):
    """Grupos de pontos vizinhos."""
    restam = set(pontos)
    while restam:
        fila = [restam.pop()]
        mancha = []
        while fila:
            i = fila.pop()
            mancha.append(i)
            for v in (i - 1, i + 1, i - largura, i + largura, i - largura - 1, i - largura + 1,
                      i + largura - 1, i + largura + 1):
                if v in restam:
                    restam.remove(v)
                    fila.append(v)
        yield mancha


def _faixas_de_titulo(tinta):
    """Pontos das faixas cheias no alto da página: fundo de título é tema, não desenho."""
    w, h, pontos = tinta
    fora = set()
    for mancha in _manchas(pontos, w):
        xs, ys = [i % w for i in mancha], [i // w for i in mancha]
        largura, altura = max(xs) - min(xs) + 1, max(ys) - min(ys) + 1
        if min(ys) < .2 * h and largura > .3 * w and altura < .3 * h and len(mancha) > .55 * largura * altura:
            fora.update(mancha)
    return fora


def desenho(tinta, linhas, fixos=frozenset()):
    """Caixa do que há de desenhado fora do texto, ou None."""
    w, h, pontos = tinta
    ocupados = [(l['x0'] - .012, l['y0'] - .015, l['x1'] + .012, l['y1'] + .015) for l in linhas]
    livres = {i for i in pontos - fixos if (i // w) / h < .955 and not any(
        a <= (i % w) / w <= c and b <= (i // w) / h <= d for a, b, c, d in ocupados)}
    # Resto de letra é mancha pequena; traço de desenho, não.
    xs, ys = [], []
    for mancha in _manchas(livres, w):
        mx, my = [i % w for i in mancha], [i // w for i in mancha]
        if max(max(mx) - min(mx), max(my) - min(my)) >= .03 * w:
            xs += mx
            ys += my
    if len(xs) < 40:
        return None
    tracos = (min(xs) / w, min(ys) / h, (max(xs) + 1) / w, (max(ys) + 1) / h)
    largo, alto = tracos[2] - tracos[0], tracos[3] - tracos[1]
    if largo < .12 or alto < .1 and not (alto >= .045 and largo >= .4):
        return None
    # Rótulos curtos colados nos traços (cabeçalho de matriz, nome de vértice) fazem parte do desenho.
    caixa = tracos
    for l in linhas:
        if _rotulo(l) and l['x1'] > tracos[0] - .04 and l['x0'] < tracos[2] + .04 \
                and l['y1'] > tracos[1] - .04 and l['y0'] < tracos[3] + .04:
            caixa = _unir(caixa, (l['x0'], l['y0'], l['x1'], l['y1']))
    return caixa


def _rotulo(l):
    return len(l['texto'].replace(' ', '')) <= 4


def _unir(a, b):
    return (min(a[0], b[0]), min(a[1], b[1]), max(a[2], b[2]), max(a[3], b[3]))


def aparar(caixa, linhas):
    """Uma folga em volta do desenho, sem encostar nas frases acima e abaixo."""
    x0, y0, x1, y1 = caixa
    topo, base = max(y0 - .012, 0), min(y1 + .012, 1)
    for l in linhas:
        if _rotulo(l) or l['x1'] < x0 or l['x0'] > x1:
            continue
        meio = (l['y0'] + l['y1']) / 2
        if meio < y0 + .03:
            topo = max(topo, l['y1'] + .004)
        elif meio > y1 - .03:
            base = min(base, l['y0'] - .004)
    return (max(x0 - .012, 0), topo, min(x1 + .012, 1), base)


def _apagou_desenho(p, q):
    """O desenho da página não está na seguinte: ela não é um passo de animação dela."""
    a, b = p.get('tinta'), q.get('tinta')
    if not (a and b and p['figura']):
        return False
    largura, pontos = a[0], b[2]
    vizinhos = (0, -1, 1, -largura, largura)
    sumiram = sum(not any(i + v in pontos for v in vizinhos) for i in a[2])
    return sumiram > max(.12 * len(a[2]), 80)


def _sem_repetidas(paginas):
    """Animação do Beamer vira uma página por passo: fica só a última, a completa."""
    # Compara as linhas já sem cabeçalho e rodapé, que trazem o número da página.
    # O número no meio da frase conta: "Exemplo 1" e "Exemplo 2" são páginas diferentes.
    numeros = lambda t: re.findall(r'\b\d\b', t) if len(re.findall(r'[^\W\d_]{3,}', t)) >= 2 else []
    dizeres = [Counter(m for l in p['linhas'] for m in _palavras(l['texto']) + numeros(l['texto'])) for p in paginas]
    saida = []
    for i, p in enumerate(paginas):
        seguinte = paginas[i + 1] if i + 1 < len(paginas) else None
        if seguinte and p['linhas'] and seguinte['linhas'] and not dizeres[i] - dizeres[i + 1] \
                and any(l['texto'] == seguinte['linhas'][0]['texto'] for l in p['linhas']) \
                and not (p['figura'] and not seguinte['figura']) and len(p['nativos']) <= len(seguinte['nativos']) \
                and not _apagou_desenho(p, seguinte):
            continue
        saida.append(p)
    return saida


# Fonte antiga do LaTeX guarda "fi" num caractere de controle, que o pdftohtml joga fora ("final" vira "nal").
_LIGADURAS = {'\x1b': 'ff', '\x1c': 'fi', '\x1d': 'fl', '\x1e': 'ffi', '\x1f': 'ffl'}


def _com_ligaduras(texto):
    return re.sub('[\x1b-\x1f]', lambda m: _LIGADURAS[m[0]], texto)


def _repor_ligaduras(bruto, fragmentos):
    """Devolve às linhas as letras perdidas, achando a palavra no texto bruto da mesma página."""
    trocas = {}
    for palavra in re.findall(r'[\w\x1b-\x1f]+', bruto):
        if re.search('[\x1b-\x1f]', palavra):
            trocas[re.sub('[\x1b-\x1f]', '', palavra)] = _com_ligaduras(palavra)
    trocas.pop('', None)
    inteiras = set(re.findall(r'\w+', re.sub(r'\S*[\x1b-\x1f]\S*', ' ', bruto)))
    trocas = {a: b for a, b in trocas.items() if a not in inteiras}  # palavra que também existe sozinha é ambígua
    if trocas:
        repor = lambda t: re.sub(r'\w+', lambda m: trocas.get(m[0], m[0]), t)
        for f in fragmentos:
            f['texto'] = repor(f['texto'])
            f['trechos'] = [(repor(t[0]), *t[1:]) for t in f['trechos']]


def _nativos(pdf, pasta, n, fragmentos):
    """Desenhos que viram blocos do site."""
    svg = pasta / ('v%d.svg' % n)
    _rodar('pdftocairo', '-svg', '-f', str(n), '-l', str(n), str(pdf), str(svg))
    return pdfdesenho.reconhecer(svg.read_text('utf-8', 'replace'), palavras(fragmentos))


def _sem_numeracao(fragmentos):
    """Número de linha à esquerda do programa não faz parte dele."""
    mono = [f for f in fragmentos if f['mono'] and not f['texto'].isdigit()]
    if len(mono) < 3:
        return fragmentos
    margem = min(f['x0'] for f in mono)
    topo, base = min(f['y0'] for f in mono), max(f['y1'] for f in mono)
    return [f for f in fragmentos if not (re.fullmatch(r'\d{1,2}', f['texto']) and f['x1'] <= margem + .005
                                          and topo - .02 < f['y0'] < base + .02)]  # linha em branco também é numerada


def _marcador_I(paginas):
    """O triângulo do Beamer às vezes sai como a letra I no começo de cada tópico."""
    todas = [l for p in paginas for l in p['linhas']]
    if sum(l['texto'].startswith('I ') for l in todas) < 3 or any(' I ' in l['texto'] for l in todas):
        return
    for l in todas:
        if l['texto'].startswith('I '):
            l['texto'] = '• ' + l['texto'][2:]
            primeiro, *resto = l['trechos']
            l['trechos'] = [('• ' + primeiro[0][1:].lstrip(), *primeiro[1:])] + resto


def _sem_numero(l):
    return re.sub(r'\d+', '#', l['texto'])  # "Aula - p. 3/7" é o mesmo rodapé em toda página


# As cores do PDF viram papéis do tema: mudar a cor de destaque nas configurações muda a aula toda.
_PAPEIS = ('accent', 'var(--harmonia-text-1)', 'var(--harmonia-text-2)')


def _viva(cor):
    canais = [int(cor[i:i + 2], 16) for i in (1, 3, 5)]
    return max(canais) - min(canais) > 60


# "arcos em vermelho" numa letra azul se contradiz: o nome de uma cor fica só em negrito.
_NOME_DE_COR = re.compile(r'^(vermelh|azu|verde|amarel)\w*$', re.I)


def _papeis_das_cores(paginas):
    """A cor mais usada para enfatizar é o destaque; as seguintes, harmônicas dele. Igual na aula inteira."""
    uso = Counter()
    for p in paginas:
        base = cor_comum(p['linhas'])
        for l in p['linhas']:
            for dito, cor, negrito, _, mono in l['trechos']:
                if cor != base and _viva(cor) and not mono and l['y0'] > .15:
                    uso[cor] += len(dito) * (3 if negrito else 1)
    papeis = {cor: _PAPEIS[min(i, len(_PAPEIS) - 1)] for i, (cor, _) in enumerate(uso.most_common())}
    for p in paginas:
        for l in p['linhas']:  # código já tem o visual próprio; cinza é texto comum
            l['trechos'] = [(d, None, True, i, mono) if _NOME_DE_COR.match(d.strip()) else
                            (d, papeis.get(cor) if not mono else None, b, i, mono) for d, cor, b, i, mono in l['trechos']]


def ler(pdf, pasta):
    """[{n, texto, titulo, caixas, escaneada}], já sem os passos repetidos."""
    info = _rodar('pdfinfo', str(pdf))
    total = int(re.search(r'^Pages:\s+(\d+)', info, re.M)[1])
    if total > MAX_PAGINAS:
        raise ErroPdf('O PDF tem %d páginas; o limite é %d. Divida o arquivo.' % (total, MAX_PAGINAS))
    largura, altura = map(float, re.search(r'^Page size:\s+([\d.]+) x ([\d.]+)', info, re.M).groups())
    if re.search(r'^Page rot:\s+(90|270)', info, re.M):
        largura, altura = altura, largura
    if altura > largura:
        raise ErroPdf('Este PDF tem páginas em pé: parece um texto (apostila, lista ou roteiro). Por enquanto '
                      'só converto PDF de slides.')
    textos = _rodar('pdftotext', '-layout', str(pdf), '-').split('\f')
    imagens, linhas_de = _posicoes(pdf, pasta)
    tintas = _tintas(pdf, pasta)
    # Moldura do tema: o que se repete nas margens da maioria das páginas não é desenho.
    pontos = Counter(i for _, _, escuros in tintas.values() for i in escuros)
    tw, th, _ = next(iter(tintas.values()), (1, 1, ()))
    na_margem = lambda i: not (.12 < (i // tw) / th < .9 and .04 < (i % tw) / tw < .96)
    fixos = frozenset(i for i, v in pontos.items()
                      if total >= 5 and v > total * (.6 if na_margem(i) else .85))
    # Logotipo e fundo se repetem na mesma posição em quase todas as páginas.
    vezes = Counter(tuple(round(v, 2) for v in c) for caixas in imagens.values() for c in caixas)
    fixas = {c for c, v in vezes.items() if v > max(3, total * .4)}
    paginas = []
    for n in range(1, total + 1):
        texto = textos[n - 1] if n <= len(textos) else ''
        _repor_ligaduras(texto, linhas_de.get(n, []))
        texto = _com_ligaduras(texto).translate(_SIMBOLOS)
        # Texto fora da página ou ilegível de tão pequeno é lixo invisível no original.
        linhas_de[n] = _sem_numeracao([l for l in linhas_de.get(n, [])
                                       if -.01 < l['y0'] < .99 and l['x0'] < .99 and l['corpo'] >= .015])
        caixas = [c for c in imagens.get(n, []) if tuple(round(v, 2) for v in c) not in fixas]
        inteira = any((c[2] - c[0]) * (c[3] - c[1]) > .6 for c in caixas)
        # Título digitado acima da imagem: é um slide de figura, não uma página escaneada.
        com_titulo = any(l['y1'] < .25 and len(re.findall(r'[^\W\d_]', l['texto'])) >= 4 and not any(
            c[1] < (l['y0'] + l['y1']) / 2 < c[3] for c in caixas) for l in linhas_de.get(n, []))
        escaneada = len(_palavras(texto)) < 8 and inteira and not com_titulo
        linhas = [l.strip() for l in texto.splitlines() if l.strip()]
        juntas = [] if escaneada else juntar(linhas_de.get(n, []))
        nativos, molduras = ([], []) if escaneada else _nativos(pdf, pasta, n, linhas_de.get(n, []))
        tapados = juntas + [{'x0': g['caixa'][0], 'y0': g['caixa'][1], 'x1': g['caixa'][2], 'y1': g['caixa'][3],
                             'texto': 'desenho'} for g in nativos]
        tapados += [{'x0': m[0], 'y0': m[1], 'x1': m[2], 'y1': m[3], 'texto': 'moldura'} for m in molduras]
        faixas = _faixas_de_titulo(tintas[n]) if n in tintas and not escaneada else set()
        figura = desenho(tintas[n], tapados, fixos | faixas) if n in tintas and not escaneada else None
        for c in [] if escaneada else caixas:  # fotografia clara quase não deixa tinta
            figura = _unir(figura, c) if figura else c
        if figura:
            figura = aparar(figura, tapados)
        if figura and nativos and min(figura[2] - figura[0], figura[3] - figura[1]) < .15:
            figura = None  # risco ou rótulo solto ao lado do desenho já reconhecido: o texto dele segue no slide
        codigos = [l for l in juntas if l['mono']]
        if figura and len(codigos) >= 3 and figura[1] >= min(l['y0'] for l in codigos) - .06 \
                and figura[3] <= max(l['y1'] for l in codigos) + .06:
            figura = None  # numeração ou fundo do próprio programa, que já vai no bloco de código
        paginas.append({'linhas': juntas, 'figura': figura, 'nativos': nativos, 'molduras': molduras, 'n': n,
                        'texto': re.sub(r'[ \t]{3,}', '  ', texto).strip(),
                        'titulo': linhas[0] if linhas else '',
                        'escaneada': escaneada, 'tinta': None if n not in tintas else
                        (tintas[n][0], tintas[n][1], tintas[n][2] - faixas - fixos)})
    _marcador_I(paginas)
    _papeis_das_cores(paginas)
    # Rodapé do tema: número da página ou o mesmo texto na maioria delas, só nas margens.
    nas_margens = lambda l: l['y0'] > .88 or l['y1'] < .15
    iguais = Counter(_sem_numero(l) for p in paginas for l in p['linhas'] if nas_margens(l))
    for p in paginas:
        p['linhas'] = [l for l in p['linhas'] if not (nas_margens(l) and (
            re.fullmatch(r'[\d\s/|-]+', l['texto'])
            or (total >= 5 and iguais[_sem_numero(l)] > total * .5)))]
    pdfpassos.marcar(paginas)
    pdfmat.marcar(paginas, lambda n: _rodar('pdffonts', '-f', str(n), '-l', str(n), str(pdf)))
    return _sem_repetidas(paginas)


def desenhar(pdf, pasta, n, caixa=None, largura=LARGURA):
    """JPEG da página, ou só do pedaço `caixa` (frações)."""
    destino = pasta / ('p%d-%d' % (n, largura))
    inteira = destino.with_suffix('.jpg')
    if not inteira.exists():
        _rodar('pdftoppm', '-jpeg', '-jpegopt', 'quality=82', '-singlefile', '-f', str(n), '-l', str(n),
               '-scale-to-x', str(largura), '-scale-to-y', '-1', str(pdf), str(destino))
    if caixa is None:
        return inteira.read_bytes()
    info = _rodar('pdfinfo', '-f', str(n), '-l', str(n), str(pdf))
    pw, ph = map(float, re.search(r'size:\s+([\d.]+) x ([\d.]+)', info).groups())
    if re.search(r'rot:\s+(90|270)', info):
        pw, ph = ph, pw
    altura = largura * ph / pw
    x, y = int(caixa[0] * largura), int(caixa[1] * altura)
    w, h = max(int((caixa[2] - caixa[0]) * largura), 1), max(int((caixa[3] - caixa[1]) * altura), 1)
    corte = pasta / ('c%d-%d-%d' % (n, x, y))
    _rodar('pdftoppm', '-jpeg', '-jpegopt', 'quality=85', '-singlefile', '-f', str(n), '-l', str(n),
           '-scale-to-x', str(largura), '-scale-to-y', '-1',
           '-x', str(x), '-y', str(y), '-W', str(w), '-H', str(h), str(pdf), str(corte))
    return corte.with_suffix('.jpg').read_bytes()


def _b64(dados):
    return base64.b64encode(dados).decode()


# --- modelo ------------------------------------------------------------------

_S = {'type': 'string'}
_L = {'type': 'array', 'items': _S}
ESQUEMA = {'type': 'object', 'required': ['slides'], 'properties': {'slides': {'type': 'array', 'items': {
    'type': 'object', 'required': ['pagina', 'titulo'], 'properties': {
        'pagina': {'type': 'integer'}, 'titulo': _S, 'paragrafo': _S, 'topicos': _L,
        'formulas': _L, 'codigo': _S, 'linguagem': _S,
        'tabela': {'type': 'object', 'properties': {'cabecalhos': _L, 'linhas': {'type': 'array', 'items': _L}}},
        'figura': {'type': 'object', 'properties': {
            'caixa': {'type': 'array', 'items': {'type': 'integer'}}}},
    }}}}}

REGRAS = """Você passa para um slide o texto lido por OCR de cada página. Responda só o JSON pedido.
- Um slide por página, com o mesmo conteúdo: copie o texto como está. Não resuma, não reescreva, não invente.
- titulo: o título da página. topicos: cada item ou frase, na ordem. paragrafo: só se houver texto corrido.
- codigo: linha por linha, com os recuos. formulas: em LaTeX, sem cifrões. tabela: só se a página tiver uma."""
OCR = ('Transcreva todo o texto desta página, na ordem de leitura, sem comentar. Preserve títulos, listas, '
       'fórmulas e código. Responda só a transcrição.')


class Modelo:
    def __init__(self, cliente, modelo, cancelamento, contexto, temperatura):
        self.cliente, self.modelo, self.cancelamento = cliente, modelo, cancelamento
        self.contexto, self.temperatura = max(contexto, 8192), min(temperatura, .2)
        self.externo = getattr(cliente, 'provedor', None) is not None
        try:
            self.ve = 'vision' in cliente.capacidades(modelo, modelo)
        except (ErroOllama, TypeError):
            self.ve = False

    def pedir(self, instrucoes, texto, imagens=(), esquema=None):
        self.cancelamento.conferir()
        usuario = {'role': 'user', 'content': texto}
        if imagens:
            usuario['images'] = [_b64(i) for i in imagens]
        corpo = {'model': self.modelo, 'think': False,
                 'messages': [{'role': 'system', 'content': instrucoes}, usuario],
                 'options': {'num_ctx': self.contexto, 'temperature': self.temperatura,
                             'num_predict': 8192 if self.externo else 3000}}
        if esquema:
            corpo['format'] = esquema
        return ''.join((p.get('message') or {}).get('content') or ''
                       for p in self.cliente.chat(corpo, self.cancelamento))


def _ocr(modelo, pdf, pasta, pagina):
    if shutil.which('tesseract'):
        imagem = pasta / ('o%d.jpg' % pagina['n'])
        imagem.write_bytes(desenhar(pdf, pasta, pagina['n'], largura=2000))
        for linguas in ('por+eng', 'eng'):
            try:
                return _rodar('tesseract', str(imagem), 'stdout', '-l', linguas).strip()
            except ErroPdf:
                continue
    if modelo.ve:
        return modelo.pedir(OCR, 'Página %d.' % pagina['n'], [desenhar(pdf, pasta, pagina['n'], largura=1400)]).strip()
    return ''


def _fiel(slide, texto):
    """O slide fala do que está na página? Barra resposta inventada."""
    dito = _palavras(' '.join([str(slide.get('titulo', '')), str(slide.get('paragrafo', ''))]
                              + [str(t) for t in slide.get('topicos') or []]))
    if len(dito) < 6:
        return True
    fonte = set(_palavras(texto))
    return sum(w in fonte for w in dito) / len(dito) >= .5


def _cru(pagina):
    """Sem o modelo: o texto da própria página."""
    linhas = [l.strip() for l in pagina['texto'].splitlines() if l.strip()]
    return {'pagina': pagina['n'], 'titulo': linhas[0][:90] if linhas else 'Página %d' % pagina['n'],
            'topicos': linhas[1:13]}


def _converter_lote(modelo, lote):
    """Páginas lidas por OCR. Devolve [(slide, pagina)] e se o modelo falhou."""
    texto = '\n\n'.join('=== PÁGINA %d ===\n%s' % (p['n'], p['texto'][:6000]) for p in lote)
    for _ in range(2):
        try:
            slides = [s for s in json.loads(modelo.pedir(REGRAS, texto, esquema=ESQUEMA))['slides']
                      if isinstance(s, dict)]
        except (ValueError, KeyError, TypeError):
            continue
        saida, falhou = [], False
        for p in lote:
            bons = [s for s in slides if (s.get('pagina') == p['n'] or len(lote) == 1) and _fiel(s, p['texto'])]
            saida += [(s, p) for s in bons] or [(_cru(p), p)]
            falhou = falhou or not bons
        return saida, falhou
    return [(_cru(p), p) for p in lote], True


# --- gravação ----------------------------------------------------------------

def _textos(valor, limite):
    return [str(v).strip().lstrip('•-–* ').strip() for v in valor if str(v).strip()][:limite] \
        if isinstance(valor, list) else []


def _textos_crus(valor, limite):
    """Fórmulas: sem cifrões, mas sem mexer em sinais como o menos inicial."""
    return [t for t in (str(v).strip().strip('$').strip() for v in valor) if t][:limite] \
        if isinstance(valor, list) else []


def _peso(bloco):
    """Altura relativa do bloco no slide, pelo que ele tem dentro."""
    d = bloco['d']
    if bloco['T'] in ('figura', 'grafos'):
        return 5
    if bloco['T'] == 'caixa':
        return 1.6 + len(str(d.get('texto', ''))) // 160 * .6
    if bloco['T'] == 'lista':
        return max(1, round(sum(1 + len(i if isinstance(i, str) else str(i)) // 80 for i in d.get('itens', [])) * .95, 1))
    if bloco['T'] == 'codigo':
        return max(2, round(len(str(d.get('codigo', '')).splitlines()) * .35, 1))
    if bloco['T'] == 'tabela':
        return max(2, round(len(d.get('linhas', [])) * .5, 1))
    if bloco['T'] == 'texto':  # cada frase precisa de altura para a letra ficar igual nos slides
        frases = str(d.get('texto', '')).split('\n')
        return max(1 + len(frases[0]) // 160, round(.65 * sum(1 + len(f) // 75 for f in frases), 2))
    return 1


FONTE = re.compile(r'^\s*(?:fonte|source)\s*:\s*(\S.*)', re.I | re.S)


def tirar_fonte(textos):
    """(fonte, demais itens): a linha "Fonte: ..." é o crédito da figura, não um tópico."""
    for i, t in enumerate(textos):
        achado = FONTE.match(str(t))
        if achado:
            return ' '.join(achado[1].split()), textos[:i] + textos[i + 1:]
    return '', textos


def creditar(figura, fonte):
    """Legenda simples, embaixo da figura."""
    figura['d'].update(fonte=fonte[:300], legenda='', estiloLegenda='simples')


def _no_desenho(l, graficos, creditada=False):
    cx, cy = (l['x0'] + l['x1']) / 2, (l['y0'] + l['y1']) / 2
    for g in graficos:
        if g['tipo'] == 'imagem':  # frase inteira nunca fica só na imagem, salvo se a imagem é de outro autor
            c = g['caixa']
            if c[0] <= cx <= c[2] and c[1] <= cy <= c[3] and (creditada or len(l['texto'].split()) < 3):
                return True
            continue
        usadas = [p for p in g['palavras'] if l['x0'] - .02 <= p['x'] <= l['x1'] + .02 and abs(p['y'] - cy) < .02]
        if usadas and len(usadas) >= len(l['texto'].split()):
            return True
    return False


def partes(pagina):
    """O que há na página e onde: título, desenhos e o texto acima, ao lado e abaixo deles."""
    graficos = list(pagina['nativos'])
    if pagina['figura']:
        graficos.append({'tipo': 'imagem', 'caixa': pagina['figura']})
    graficos.sort(key=lambda g: g['caixa'][0])
    fonte, credito, corpo = '', None, []
    for l in sorted(pagina['linhas'], key=lambda l: l['y0']):
        achado = FONTE.match(l['texto'])
        if achado and graficos:
            fonte, credito = ' '.join(achado[1].split()), l
        elif credito and l['y0'] - credito['y1'] < .8 * l['corpo'] and l['x0'] > .2 \
                and abs(l['x0'] + l['x1'] - credito['x0'] - credito['x1']) < .06:
            fonte, credito = fonte + ' ' + l['texto'], l  # crédito em duas linhas, centralizado
        else:
            corpo.append(l)
    titulo = ''
    if corpo:
        alto = corpo[0]
        if len(corpo) == 1 or (alto['y0'] < .27 and alto['corpo'] >= max(l['corpo'] for l in corpo) - .002) \
                or alto['corpo'] > max(l['corpo'] for l in corpo[1:]) + .003:
            titulo = alto['texto']
            corpo.remove(alto)
            resto = corpo[0] if corpo else None
            if resto and _PENDENTE.search(titulo) and abs(resto['corpo'] - alto['corpo']) < .006 \
                    and resto['y0'] - alto['y1'] < .6 * alto['corpo']:
                titulo += ' ' + resto['texto']
                corpo.remove(resto)
    saida = {'titulo': titulo, 'graficos': graficos, 'fonte': fonte, 'acima': corpo, 'lado': [], 'abaixo': [],
             'direita': True}
    if not graficos:
        return saida
    saida['acima'] = []
    todos = (min(g['caixa'][0] for g in graficos), min(g['caixa'][1] for g in graficos),
             max(g['caixa'][2] for g in graficos), max(g['caixa'][3] for g in graficos))
    for l in corpo:
        cx, cy = (l['x0'] + l['x1']) / 2, (l['y0'] + l['y1']) / 2
        if _no_desenho(l, graficos, bool(fonte)):
            continue
        if todos[1] < cy < todos[3] and (l['x0'] >= todos[2] - .02 or l['x1'] <= todos[0] + .02):
            saida['lado'].append(l)
            saida['direita'] = l['x0'] >= todos[2] - .02
        else:
            saida['acima' if cy < (todos[1] + todos[3]) / 2 else 'abaixo'].append(l)
    return saida


EXEMPLO = re.compile(r'^(Exemplos?|Examples?)\s*:\s*', re.I)
_NUMERADO = re.compile(r'^(\d{1,2})[.)]\s+')
_INICIO = re.compile(r'^([•▶▪‣●]|(Exemplos?|Examples?)\s*:|\d{1,2}[.)]\s)', re.I)  # começa outro parágrafo


# Artigo ou conjunção com maiúscula no começo da linha: frase nova, mesmo sem ponto na anterior. "A" pode ser um conjunto.
_FRASE = re.compile(r'^(Um|Uma|O|Os|As|Se|Para|Em|Cada|Todo|Toda)\s')


_PENDENTE = re.compile(r'\b(de|da|do|das|dos|um|uma|o|que|e|em|para|com|por)$')


def paragrafos(linhas, cheia=.72):
    """Junta a frase que o PDF quebrou em várias linhas. Devolve os trechos de cada parágrafo."""
    saida, anterior = [], None
    for l in sorted(linhas, key=lambda l: (l['y0'], l['x0'])):
        # Linha curta que termina em artigo ou preposição, seguida de minúscula, é a mesma frase.
        pendente = anterior and l['texto'][:1].islower() and _PENDENTE.search(anterior['texto'])
        continua = anterior and (anterior['x1'] > cheia or pendente) \
            and (abs(l['x0'] - anterior['x0']) < .04 or l['texto'][:1].islower()) \
            and l['y0'] - anterior['y1'] < .5 * l['corpo'] and not anterior['texto'].endswith(('.', ':', ';')) \
            and not _INICIO.match(l['texto']) and not _FRASE.match(l['texto']) \
            and not (l['texto'].split()[0] == anterior['texto'].split()[0] and re.search(r'[\[(=]', l['texto'].split()[0]))
        if continua:
            primeiro, *resto = l['trechos']
            saida[-1] += [(' ' + primeiro[0], *primeiro[1:])] + resto
        else:
            saida.append(list(l['trechos']))
        anterior = l
    for p in saida:
        p[0] = (re.sub(r'^[•▶▪‣● ]+', '', p[0][0]), *p[0][1:])
    return [p for p in saida if _cru_de(p)]


def _cru_de(trechos):
    return ''.join(t[0] for t in trechos).strip()


def cor_comum(linhas):
    contagem = Counter()
    for l in linhas:
        for dito, cor, *_ in l['trechos']:
            contagem[cor] += len(dito)
    return contagem.most_common(1)[0][0] if contagem else None




_DEFINE = re.compile(r'\b(é|são|consiste|chama-se|denomina-se|tem)\b', re.I)


def _sem_inicio(trechos, n):
    """Os trechos sem os n primeiros caracteres."""
    saida = []
    for dito, *estilo in trechos:
        saida.append((dito[n:], *estilo))
        n = max(n - len(dito), 0)
    return [t for t in saida if t[0]]


# "fiel" repete a ordem e o empilhamento do professor; "melhorado" pode reorganizar e pôr o exemplo em caixa.
MODOS = ('fiel', 'melhorado', 'aula', 'guiada')


def com_molduras(linhas, molduras, base, modo='melhorado'):
    """`componentes`, com cada moldura do PDF numa caixa."""
    saida, soltas = [], []
    dentro = lambda l, m: m[1] < (l['y0'] + l['y1']) / 2 < m[3] and m[0] < (l['x0'] + l['x1']) / 2 < m[2]
    feitas = set()
    for l in sorted(linhas, key=lambda l: l['y0']):
        qual = next((i for i, m in enumerate(molduras) if dentro(l, m)), None)
        if qual is None:
            soltas.append(l)
        elif qual not in feitas:
            feitas.add(qual)
            saida += componentes(soltas, base, modo)
            soltas = []
            miolo = [k for k in linhas if dentro(k, molduras[qual])]
            proprio = cor_comum(miolo)
            texto = '\n'.join(rico(p, proprio).strip() for p in paragrafos(miolo, .6))
            saida.append(('caixa', {'titulo': '', 'texto': texto, 'estilo': 'normal'}))
    return saida + componentes(soltas, base, modo)


_CODIGO = re.compile(r'^(?!•).*[()=\]].*;\s*$|[{}]\s*$|^\s*[{}]|^\s*(int|char|float|link)\b.*;\s*$|←|^\s*(while|for|if|else|return|void|int|public|private|static)\b.*[()]'
                     r'|^\s*\d{1,2}\s+(para|enquanto|se|senão|então|devolva)\b|^\s*(def|for|while|if|elif|else)\b.*:\s*$')


def _fileiras(linhas):
    """Linhas de código com o número da linha, que o PDF põe afastado, de volta no lugar."""
    saida = []
    for l in sorted(linhas, key=lambda l: (round((l['y0'] + l['y1']) / 2 / .012), l['x0'])):
        a = saida[-1] if saida else None
        if a and re.fullmatch(r'\d{1,2}', a['texto']) and abs(a['y1'] - l['y1']) < .02 and l['x0'] > a['x1']:
            saida[-1] = {**l, 'x0': a['x0'], 'texto': a['texto'] + ' ' * 2 + l['texto'], 'trechos': a['trechos'] + l['trechos']}
        else:
            saida.append(l)
    return saida


def _trechos_de_codigo(linhas):
    """[(é código?, linhas)]: separa o programa da prosa em volta, mesmo sem fonte monoespaçada."""
    linhas = _fileiras(linhas)
    marcas = [bool(_CODIGO.search(l['texto'])) for l in linhas]
    grupos, i = [], 0
    while i < len(linhas):
        fim, j = i, i
        while marcas[i] and j < len(linhas) and j - fim <= 2:  # comentário ou chamada solta no meio do programa
            fim = j if marcas[j] else fim
            j += 1
        if marcas[i] and sum(marcas[i:fim + 1]) >= 4:
            grupos.append((True, linhas[i:fim + 1]))
            i = fim + 1
            continue
        if grupos and not grupos[-1][0]:
            grupos[-1][1].append(linhas[i])
        else:
            grupos.append((False, [linhas[i]]))
        i += 1
    # O cabeçalho da função, logo antes, é parte do programa.
    for k in range(1, len(grupos)):
        antes = grupos[k - 1][1]
        if grupos[k][0] and not grupos[k - 1][0] and antes and re.search(r'\w\s*\(.*\)\s*$', antes[-1]['texto']) \
                and len(antes[-1]['texto'].split()) <= 8:
            grupos[k][1].insert(0, antes.pop())
    return [g for g in grupos if g[1]]


def _bloco_de_codigo(linhas):
    dito = codigo(linhas)
    linguagem = 'python' if re.search(r'(?m)^\s*(def |elif |for \w+ in |import \w+$)|^\s*(if|else|while)\b.*:\s*$|\bprint\(', dito) \
        and not re.search(r'[{};]\s*$', dito, re.M) else 'java' if re.search(r'\b(public|private|static|boolean)\b|\bnew \w+[<(\[]|\b\w+\.\w+\(.*\)', dito) else \
        'c' if re.search(r'\bvoid\b|->|\bint \w+;', dito) else 'text'
    return 'codigo', {'linguagem': linguagem, 'codigo': dito}


def componentes(linhas, base, modo='melhorado'):
    """[(tipo, dados)]: que bloco cada trecho de texto merece."""
    if not linhas:
        return []
    prosa = _prosa_fiel if modo == 'fiel' else _prosa
    if sum(l['mono'] for l in linhas) >= 3:
        # A frase que apresenta o programa, em letra comum, fica fora dele.
        ordem = sorted(linhas, key=lambda l: l['y0'])
        inicio = next(i for i, l in enumerate(ordem) if l['mono'] or _CODIGO.search(l['texto']))
        if inicio and _monoespacado(ordem[inicio:]):
            return prosa(ordem[:inicio], base) + componentes(ordem[inicio:], base, modo)
    if _monoespacado(linhas):
        if re.search(r'[(){};=]|\breturn\b', codigo(linhas)):
            return [_bloco_de_codigo(linhas)]
        return [('lista', {'itens': [rico(l['trechos'], base) for l in _emendar(linhas)], 'marcador': 'nenhum'})]
    grupos = _trechos_de_codigo(linhas)
    if any(programa for programa, _ in grupos):
        return [b for programa, parte in grupos
                for b in ([_bloco_de_codigo(parte)] if programa else prosa(parte, base))]
    return prosa(linhas, base)


def _prosa_fiel(linhas, base):
    """Frases seguidas num texto só, como no PDF; lista apenas onde o professor pôs marcador ou número."""
    comecos = [(_cru_de(p), p) for p in paragrafos(linhas)]
    marcados = {re.sub(r'^[•▶▪‣● ]+', '', l['texto']) for l in linhas if re.match(r'[•▶▪‣●]', l['texto'])}
    saida, atual, conta = [], None, 0
    for cru, p in comecos:
        numero = _NUMERADO.match(cru)
        conta = conta + 1 if numero and int(numero[1]) == conta + 1 else 0
        tipo = 'numero' if conta else 'marcador' if any(m and cru.startswith(m) for m in marcados) else 'texto'
        dito = rico(_sem_inicio(p, numero.end()) if conta else p, base).strip()
        if tipo != atual:
            saida.append(('texto', {'texto': dito}) if tipo == 'texto' else
                         ('lista', {'itens': [dito], **({'ordenada': True} if tipo == 'numero' else {})}))
            atual = tipo
        elif tipo == 'texto':
            saida[-1][1]['texto'] += '\n' + dito
        else:
            saida[-1][1]['itens'].append(dito)
    return saida


def _destacado(trechos):
    """O primeiro termo em negrito, inteiro mesmo que o PDF o parta em pedaços."""
    termos, antes = [], False
    for t in trechos:
        if t[2] and antes:
            termos[-1] += t[0]
        elif t[2]:
            termos.append(t[0])
        antes = t[2]
    return next((' '.join(t.split()).rstrip(' :;,.') for t in termos if len(t.strip()) > 2), '')


def _prosa(linhas, base):
    saida, itens, numerada = [], [], False

    def despejar():
        if numerada or len(itens) > 1:
            saida.append(('lista', {'itens': list(itens), **({'ordenada': True} if numerada else {})}))
        elif itens:
            saida.append(('texto', {'texto': itens[0]}))
        itens.clear()
    for p in paragrafos(linhas):
        cru = _cru_de(p)
        exemplo = EXEMPLO.match(cru)
        numero = _NUMERADO.match(cru)
        # Só é lista numerada se a conta segue desde o 1; senão o número fica no texto.
        segue = bool(numero) and int(numero[1]) == (len(itens) + 1 if numerada else 1)
        if segue != numerada:
            despejar()
            numerada = segue
        forte = _destacado(p)
        if exemplo:
            despejar()
            saida.append(('caixa', {'titulo': exemplo[1], 'texto': rico(_sem_inicio(p, exemplo.end()), base).strip(),
                                    'estilo': 'exemplo'}))
        elif forte and not saida and not itens and _DEFINE.search(cru) and '=' not in cru:
            # Sem caixa na definição, a do exemplo chamaria mais atenção que ela.
            saida.append(('caixa', {'titulo': forte[:1].upper() + forte[1:], 'texto': rico(p, base).strip(),
                                    'estilo': 'normal'}))
        elif segue:
            itens.append(rico(_sem_inicio(p, numero.end()), base).strip())
        else:
            itens.append(rico(p, base).strip())
    despejar()
    return saida


def _emendar(linhas):
    """Pedaços afastados da mesma linha de volta numa só, com os espaços entre eles."""
    saida = []
    for l in sorted(linhas, key=lambda l: (l['y0'] + l['y1']) / 2):
        a = saida[-1] if saida else None
        if a and abs(a[0]['y0'] + a[0]['y1'] - l['y0'] - l['y1']) < .8 * l['corpo']:
            a.append(l)
        else:
            saida.append([l])
    prontas = []
    for fileira in saida:
        primeiro, *resto = sorted(fileira, key=lambda l: l['x0'])
        junta = {**primeiro, 'trechos': list(primeiro['trechos'])}
        for l in resto:
            junta.update(texto=junta['texto'] + ' ' + l['texto'], x1=l['x1'], mono=junta['mono'] and l['mono'],
                         trechos=junta['trechos'] + [(' ' + l['trechos'][0][0], *l['trechos'][0][1:])] + l['trechos'][1:])
        prontas.append(junta)
    return prontas


def codigo(linhas):
    """As linhas em fonte monoespaçada, com os recuos refeitos pela posição."""
    linhas = _emendar(linhas)
    margem = min(l['x0'] for l in linhas)
    passo = max(sum((l['x1'] - l['x0']) / max(len(l['texto']), 1) for l in linhas) / len(linhas), .005)
    return '\n'.join(' ' * round((l['x0'] - margem) / passo) + l['texto'] for l in linhas)


def _monoespacado(linhas):
    return len(linhas) >= 3 and sum(l['mono'] for l in linhas) >= .7 * len(linhas)


def _grade(slide, linhas, colunas):
    """`linhas`: [(peso, [ids])]; uma linha com um só bloco ocupa a largura toda."""
    slide['g'] = {'base': 'stack' if len(colunas) == 1 else 'split', 'linhas': [p for p, _ in linhas],
                  'areas': [ids * len(colunas) if len(ids) == 1 else ids for _, ids in linhas], 'colunas': colunas}


def arranjar(slide, titulo, acima, graficos, lado, abaixo, direita=True, corte=.6, modo='melhorado'):
    """Escolhe o layout pelo que o slide tem. Sem rolagem: as linhas dividem a altura da tela."""
    inteira = lambda blocos: [(_peso(b), [b['i']]) for b in blocos]
    if graficos and lado:  # texto que já ficava ao lado do desenho
        parte = min(max(corte if direita else 1 - corte, .5), .72)
        colunas = [round(parte * 100), round((1 - parte) * 100)]
        esquerda, dir_ = (graficos[0], lado[0]) if direita else (lado[0], graficos[0])
        _grade(slide, inteira(titulo + acima) + [(5, [esquerda['i'], dir_['i']])] + inteira(graficos[1:] + lado[1:] + abaixo),
               colunas if direita else colunas[::-1])
    elif len(graficos) == 2:
        _grade(slide, inteira(titulo + acima) + [(5, [g['i'] for g in graficos])] + inteira(lado + abaixo), [55, 45])
    elif modo != 'fiel' and len(graficos) == 1 and graficos[0]['T'] != 'figura' and acima + abaixo:
        # A tela é mais larga que o PDF: o texto fica à esquerda e o desenho ocupa a altura toda.
        g = graficos[0]['i']
        textos = acima + abaixo
        _grade(slide, inteira(titulo) + [(_peso(b), [b['i'], g]) for b in textos], [44, 56])
        if len(textos) <= 2:
            # Juntos e na altura do meio do desenho: o de cima desce, o de baixo sobe, a caixa abraça o texto.
            for b, onde in zip(textos, ['center'] if len(textos) == 1 else ['bottom', 'top']):
                if b['T'] in ('texto', 'lista', 'caixa'):
                    b['aparencia'] = {**b.get('aparencia', {}), 'alinhamentoVertical': onde}
            slide['g']['linhas'][1:] = [1] * len(textos)
            slide['g']['linhas'][0] = .35
    else:
        _grade(slide, inteira(titulo + acima + graficos + lado + abaixo), [1])
        if modo == 'fiel' and not graficos and acima and acima[0]['T'] == 'texto':
            acima[0]['aparencia'] = {**acima[0].get('aparencia', {}), 'alinhamentoVertical': 'top'}
        if not (acima or graficos or lado or abaixo) and len(titulo) == 1:
            slide['g']['base'] = 'center'  # abertura de seção: só o título


class Escritor:
    def __init__(self, projeto, pdf, pasta, modo='fiel'):
        self.projeto, self.pdf, self.pasta, self.modo = projeto, pdf, pasta, modo
        self.figuras = 0
        self.feitos = 0

    def _bloco(self, tipo, dados):
        """Um bloco recusado não derruba o slide nem a conversão."""
        try:
            self.projeto.executar('adicionar_bloco', {'tipo': tipo, 'dados': dados})
        except ValueError:
            return False
        return True

    def _figura(self, slide, pagina, caixa):
        """Só fotografia ou desenho que nenhum bloco do site representa."""
        if self.figuras > MAX_FIGURAS:
            return []
        url = 'data:image/jpeg;base64,' + _b64(desenhar(self.pdf, self.pasta, pagina['n'], caixa, 1400))
        self.figuras += len(url)
        self.projeto.arquivos.add(url)
        return self._por(slide, 'figura', {'tipo': 'imagem', 'imagem': url, 'legenda': '', 'estiloLegenda': 'nenhuma'})

    def _novo(self, titulo, pagina):
        titulo = titulo.strip()[:120] or 'Página %d' % pagina['n']
        self.projeto.executar('novo_slide', {'categoria': titulo[:80]})
        self.feitos += 1
        self._bloco('titulo', {'titulo': titulo})
        return self.projeto.slides[-1]

    def _notas(self, pagina):
        if pagina['texto']:
            self.projeto.executar('configurar_slide', {'notes': 'Página %d do PDF:\n%s'
                                                       % (pagina['n'], pagina['texto'][:3000])})

    def _por(self, slide, tipo, dados):
        antes = len(slide['blocos'])
        return slide['blocos'][antes:] if self._bloco(tipo, dados) else []

    def pagina(self, pagina):
        """Slide montado só com o que o PDF diz, cada parte no bloco que lhe cabe."""
        p = partes(pagina)
        base = cor_comum(p['acima'] + p['lado'] + p['abaixo'])
        slide = self._novo(p['titulo'], pagina)
        titulo = list(slide['blocos'])
        acima = com_molduras(p['acima'], pagina['molduras'], base, self.modo)
        nome = ''
        # "Exemplo:" sozinho anuncia o desenho: vira o título dele.
        if acima and acima[-1][0] == 'caixa' and not acima[-1][1]['texto']:
            nome = acima.pop()[1]['titulo']
        acima = [b for tipo, dados in acima for b in self._por(slide, tipo, dados)]
        graficos = []
        for g in p['graficos']:
            if g['tipo'] == 'imagem':
                feitos = self._figura(slide, pagina, g['caixa'])
                if feitos and p['fonte']:
                    creditar(feitos[0], p['fonte'])
            else:
                dados = {**g['dados'], **({'titulo': ': '.join(filter(None, (nome, g['dados'].get('titulo'))))} if nome and g['tipo'] == 'grafos' else {})}
                feitos = self._por(slide, g['tipo'], dados)
            graficos += feitos
        lado = [b for tipo, dados in componentes(p['lado'], base, self.modo) for b in self._por(slide, tipo, dados)]
        abaixo = [b for tipo, dados in com_molduras(p['abaixo'], pagina['molduras'], base, self.modo) for b in self._por(slide, tipo, dados)]
        corte = .6
        if p['lado']:
            corte = min(l['x0'] for l in p['lado']) if p['direita'] else max(l['x1'] for l in p['lado'])
        if len(lado) > 1:
            abaixo, lado = lado[1:] + abaixo, lado[:1]
        exemplo = [b for b in acima + abaixo if b['T'] == 'caixa' and b['d'].get('estilo') == 'exemplo']
        if self.modo != 'fiel' and exemplo and graficos:
            for b in exemplo + graficos:  # o desenho é o do exemplo: aparecem no mesmo clique
                b['grupo'] = 1
        arranjar(slide, titulo, acima, graficos, lado, abaixo, p['direita'], corte, self.modo)
        self._notas(pagina)

    def passos(self, pagina):
        """As páginas de uma simulação viram um grafo só, que o próprio site anima clique a clique."""
        s = pagina['passos']
        slide = self._novo(s['titulo'], pagina)
        titulo = list(slide['blocos'])
        arranjar(slide, titulo, [], self._por(slide, 'grafos', s['dados']), [], [], modo=self.modo)
        self.projeto.executar('configurar_slide', {'notes': 'Páginas %d a %d do PDF: %s passo a passo, no bloco de grafos.\n%s'
                                                   % (*s['paginas'], s['dados']['algoritmo'], pagina['texto'][:3000])})

    def matematica(self, s, pagina, manchas):
        """Slide pelos blocos que o modelo leu da página."""
        slide = self._novo(s['titulo'], pagina)
        titulo = list(slide['blocos'])
        textos, figuras = [], []
        for tipo, conteudo in s['blocos']:
            if tipo == 'figura':
                figuras += self._figura(slide, pagina, pdfmat.ajustar_figura(conteudo, manchas))
                continue
            dados = {'linguagem': conteudo[0], 'codigo': conteudo[1]} if tipo == 'codigo' else \
                {'cabecalhos': conteudo[0], 'linhas': conteudo[1]} if tipo == 'tabela' else \
                {'texto': conteudo} if tipo == 'texto' else {'itens': conteudo, 'marcador': 'nenhum'
                     if all(_ROTULADO.match(i) for i in conteudo) else 'ponto'} if tipo == 'lista' \
                else pdfmat.equacao(conteudo)
            for b in self._por(slide, tipo, dados):
                textos.append((pdfmat.pesos(tipo, conteudo), b['i']))
        cabeca = [(1.2, [b['i']]) for b in titulo]
        if figuras and textos and not pdfmat.larga(s['blocos']):
            imagens = [f['i'] for f in figuras]
            if len(imagens) == 1:
                _grade(slide, cabeca + [(p, [i, imagens[0]]) for p, i in textos], [58, 42])
            else:
                colunas = len(imagens)
                _grade(slide, [(p, c * colunas) for p, c in cabeca] + [(p, [i] * colunas) for p, i in textos]
                       + [(5, imagens)], [1] * colunas)
        else:
            _grade(slide, cabeca + [(p, [i]) for p, i in textos] + [(5, [f['i']]) for f in figuras], [1])
        self._notas(pagina)

    def inteira(self, pagina):
        """Sem modelo que enxergue: título nativo e o corpo da página como uma imagem, sem cortar fórmula."""
        p = partes({**pagina, 'nativos': [], 'figura': None})
        w, h, pontos = pagina['tinta']
        corpo = [i for i in pontos if .14 < (i // w) / h < .93]
        slide = self._novo(p['titulo'], pagina)
        titulo = list(slide['blocos'])
        caixa = (max(min(i % w for i in corpo) / w - .015, 0), max(min(i // w for i in corpo) / h - .015, 0),
                 min(max(i % w for i in corpo) / w + .015, 1), min(max(i // w for i in corpo) / h + .015, 1)) \
            if corpo else (0, 0, 1, 1)
        arranjar(slide, titulo, [], self._figura(slide, pagina, caixa), [], [], modo='fiel')
        self._notas(pagina)

    def slide(self, s, pagina):
        """Slide de uma página escaneada, pelo que o modelo devolveu."""
        slide = self._novo(str(s.get('titulo') or ''), pagina)
        paragrafo = str(s.get('paragrafo') or '').strip()
        if paragrafo:
            self._bloco('texto', {'texto': paragrafo})
        topicos = _textos(s.get('topicos'), 20)
        if topicos:
            self._bloco('lista', {'itens': topicos})
        codigo = str(s.get('codigo') or '').strip('\n')
        if codigo.strip():
            self._bloco('codigo', {'linguagem': str(s.get('linguagem') or 'text').lower(), 'codigo': codigo})
        for formula in _textos_crus(s.get('formulas'), 4):
            self._bloco('equacao', {'latex': formula})
        tabela = s.get('tabela')
        if isinstance(tabela, dict) and tabela.get('cabecalhos') and tabela.get('linhas'):
            self._bloco('tabela', {'cabecalhos': tabela['cabecalhos'], 'linhas': tabela['linhas']})
        arranjar(slide, slide['blocos'], [], [], [], [])
        self._notas(pagina)


_ROTULADO = re.compile(r'^\(?([a-z]|\d{1,2})\)')


def _ler_matematica(modelo, pdf, pasta, pagina):
    imagem = desenhar(pdf, pasta, pagina['n'], largura=1600)
    for _ in range(2):
        resposta = modelo.pedir(pdfmat.REGRAS, 'Página %d. Texto extraído do PDF (incompleto, só para conferir '
                                'as palavras):\n%s' % (pagina['n'], pagina['texto'][:3000]), [imagem], pdfmat.ESQUEMA)
        slides = pdfmat.conferir(resposta, pagina['texto'], ' '.join(l['texto'] for l in pagina['linhas']))
        if slides:
            return [parte for s in slides for parte in pdfmat.dividir(s)]
    return None


def _manchas_da_pagina(pagina):
    w, h, pontos = pagina['tinta']
    for mancha in _manchas(pontos, w):
        xs, ys = [i % w for i in mancha], [i // w for i in mancha]
        yield min(xs) / w, min(ys) / h, (max(xs) + 1) / w, (max(ys) + 1) / h


def _faixa(lote):
    return '%d' % lote[0]['n'] if len(lote) == 1 else '%d–%d' % (lote[0]['n'], lote[-1]['n'])


def _converter(projeto, pdf, pasta, modelo, emitir, modo='fiel', so=None):
    emitir('ferramenta', nome='ler_pdf', args={})
    paginas = ler(pdf, pasta)
    if so:  # lê o PDF inteiro, para cores e repetições saírem iguais, e converte só as pedidas
        paginas = [p for p in paginas if p['n'] in so]
        if not paginas:
            raise ErroPdf('Nenhuma das páginas pedidas tem conteúdo próprio neste PDF.')
    escaneadas = [p for p in paginas if p['escaneada']]
    for p in escaneadas:
        p['texto'] = _ocr(modelo, pdf, pasta, p)
    sem_texto = [p for p in escaneadas if not p['texto']]
    if len(sem_texto) < len(paginas):  # nenhuma página some: sem OCR, ela entra como imagem
        for p in sem_texto:
            p.update(escaneada=False, figura=(0, 0, 1, 1))
    # Sem texto nem figura não há o que pôr no slide (capa em branco, separador).
    uteis = [p for p in paginas if p['texto'] or p['figura'] or p['nativos']]
    if modo != 'fiel':  # da simulação fica a última página, a que tem tudo
        uteis = [p for i, p in enumerate(uteis)
                 if not p.get('passos') or all(q.get('passos') is not p['passos'] for q in uteis[i + 1:])]
    if not uteis:
        raise ErroPdf('O PDF é só imagem e não há como ler o texto. Instale o tesseract ou escolha um '
                      'modelo que enxergue imagens.')
    emitir('resultado', nome='ler_pdf', ok=True, texto='%d páginas a converter%s.' % (
        len(uteis), ', %d lidas por OCR' % len(escaneadas) if escaneadas else ''))

    # No servidor o projeto vem embrulhado numa trava; os atributos são lidos do de dentro.
    interno = projeto.__dict__.get('projeto', projeto)
    trava = projeto.__dict__['trava'] if interno is not projeto else contextlib.nullcontext()
    escritor = Escritor(interno, pdf, pasta, modo)
    # Cada página do PDF é uma tela: a altura não acompanha o conteúdo.
    projeto.executar('configurar_aula', {'config': {'cfg': {'alturaAcompanha': False}}})
    vazios = [s for s in interno.slides if not s['blocos']] if len(interno.slides) == 1 else []
    escritos = [p for p in uteis if not p['escaneada']]
    falhas = []
    sem_leitura = []

    def matematica(p):
        slides = None
        if modelo.ve:
            emitir('ferramenta', nome='ler_formulas', args={'pagina': p['n']})
            try:
                slides = _ler_matematica(modelo, pdf, pasta, p)
            except ErroOllama as erro:
                emitir('resultado', nome='ler_formulas', ok=False, texto=str(erro)[:200])
            else:
                emitir('resultado', nome='ler_formulas', ok=bool(slides), texto='%d slide(s).' % len(slides or []))
        if slides:
            manchas = list(_manchas_da_pagina(p))
            return [lambda s=s: escritor.matematica(s, p, manchas) for s in slides]
        if p['complexa']:  # sem resposta que sirva, segue a montagem comum
            return [lambda: escritor.pagina(p)]
        sem_leitura.append(p['n'])
        return [lambda: escritor.inteira(p)]

    def gravar(slides):
        nonlocal vazios
        modelo.cancelamento.conferir()
        with trava:
            for fazer in slides:
                fazer()
            for vazio in vazios:
                interno.slides.remove(vazio)
            vazios = []

    if modo == 'guiada':
        roteiro, uso = aulaguiada.converter(interno, uteis, modelo, emitir, lambda n: desenhar(pdf, pasta, n, largura=1200))
        with trava:
            for vazio in vazios:
                interno.slides.remove(vazio)
        emitir('aula', resumo=projeto.resumo())
        mensagem = 'Criei %d slides a partir do PDF. Tokens: %d de entrada, %d de saída; custo US$ %.4f.' % (
            len(interno.slides), uso['prompt_tokens'], uso['completion_tokens'], uso['cost'])
        if roteiro.get('erros_do_material'):
            mensagem += ' Corrigi do material: %s' % ' '.join(roteiro['erros_do_material'])
        emitir('resposta', texto=mensagem)
        return mensagem
    # Na ordem das páginas: seguidas com texto de uma vez; escaneadas passam pelo modelo.
    if modo == 'aula':
        def reserva(p):
            gravar([lambda: escritor.pagina(p)])

        falhas, uso = pdfrico.converter(interno, uteis, modelo, emitir,
                                        lambda n: desenhar(pdf, pasta, n, largura=1200), reserva)
        with trava:
            for vazio in vazios:
                interno.slides.remove(vazio)
        emitir('aula', resumo=projeto.resumo())
        mensagem = 'Criei %d slides a partir do PDF.%s' % (len(interno.slides), ' Páginas sem resposta do modelo, '
                   'montadas do jeito simples: %s.' % ', '.join(map(str, falhas)) if falhas else '')
        if uso['completion_tokens']:
            mensagem += ' Tokens: %d de entrada, %d de saída; custo US$ %.4f.' % (
                uso['prompt_tokens'], uso['completion_tokens'], uso['cost'])
        emitir('resposta', texto=mensagem)
        return mensagem
    grupos = []
    for p in uteis:
        if grupos and grupos[-1][0]['escaneada'] == p['escaneada'] and len(grupos[-1]) < (4 if p['escaneada'] else 10):
            grupos[-1].append(p)
        else:
            grupos.append([p])
    for grupo in grupos:
        emitir('ferramenta', nome='converter_paginas', args={'paginas': _faixa(grupo)})
        antes = escritor.feitos
        if grupo[0]['escaneada']:
            slides, falhou = _converter_lote(modelo, grupo)
            gravar([lambda s=s, p=p: escritor.slide(s, p) for s, p in slides])
            if falhou:
                falhas.append(_faixa(grupo))
        else:
            for p in grupo:
                if p.get('matematica') and p['tinta'] or p.get('complexa') and modelo.ve and modo != 'fiel':
                    gravar(matematica(p))
                else:
                    gravar([lambda: escritor.passos(p) if modo != 'fiel' and p.get('passos') else escritor.pagina(p)])
        emitir('resultado', nome='converter_paginas', ok=True, texto='%d slide(s).' % (escritor.feitos - antes))
        emitir('aula', resumo=projeto.resumo())

    avisos = []
    if falhas:
        avisos.append('Em parte das páginas %s a resposta do modelo não serviu e usei o texto como estava.' % ', '.join(falhas))
    if sem_leitura:
        avisos.append('%d página(s) com fórmulas entraram como imagem; para virarem equações editáveis, use um '
                      'modelo que enxergue imagens.' % len(sem_leitura))
    if sem_texto:
        avisos.append('%d página(s) escaneada(s) entraram como imagem, sem OCR.' % len(sem_texto))
    mensagem = ' '.join(['Criei %d slides a partir do PDF.' % escritor.feitos] + avisos
                        + ['O texto original de cada página está nas notas do slide.'])
    emitir('resposta', texto=mensagem)
    return mensagem


def executar(projeto, dados, pedido, modelo, emitir, cancelamento, cliente, contexto=8192, temperatura=.2, modo_pdf='fiel', paginas=None, **_):
    """Uma execução completa, com os mesmos eventos das do agente."""
    emitir('inicio', modelo=modelo, pedido=pedido)
    try:
        with tempfile.TemporaryDirectory(prefix='nuwell-pdf-') as temporaria:
            pasta = Path(temporaria)
            pdf = pasta / 'aula.pdf'
            pdf.write_bytes(dados)
            m = Modelo(cliente, modelo, cancelamento, contexto, temperatura)
            estado, mensagem = 'concluido', _converter(projeto, pdf, pasta, m, emitir, modo_pdf, paginas)
    except Cancelado:
        estado, mensagem = 'cancelado', 'A conversão foi cancelada. Os slides já criados continuam na aula.'
    except (ErroPdf, ErroOllama) as erro:
        estado, mensagem = 'erro', str(erro)
    except Exception as erro:  # a página precisa receber o fim
        estado, mensagem = 'erro', 'Ocorreu um erro interno ao converter: %s: %s' % (type(erro).__name__, erro)
    emitir('fim', estado=estado, mensagem=mensagem)
    return estado
