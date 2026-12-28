"""Página com fórmulas, ou com texto e desenho misturados -> blocos nativos; as contas são reveladas linha a linha.

O PDF guarda fórmula como desenho ou como letras soltas: não há como remontar o LaTeX sem olhar a página.
Com um modelo que enxerga, ele devolve os blocos na ordem de leitura; sem ele, o corpo da página entra
inteiro como imagem, sem cortar nem repetir nada."""
import json
import re

_CAIXA = {'type': 'array', 'items': {'type': 'integer'}}
_L = {'type': 'array', 'items': {'type': 'string'}}
ESQUEMA = {'type': 'object', 'required': ['slides'], 'properties': {'slides': {'type': 'array', 'items': {
    'type': 'object', 'required': ['titulo', 'blocos'], 'properties': {
        'titulo': {'type': 'string'},
        'blocos': {'type': 'array', 'items': {'type': 'object', 'required': ['tipo'], 'properties': {
            'tipo': {'type': 'string', 'enum': ['texto', 'lista', 'equacao', 'figura', 'tabela', 'codigo']},
            'notas': {'type': 'array', 'items': {'type': 'object', 'required': ['trecho', 'texto'], 'properties': {
                'trecho': {'type': 'string'}, 'texto': {'type': 'string'}}}},
            'cabecalhos': _L, 'celulas': {'type': 'array', 'items': _L}, 'linguagem': {'type': 'string'},
            'texto': {'type': 'string'}, 'itens': _L, 'linhas': _L, 'caixa': _CAIXA}}}}}}}}

REGRAS = r"""Você recebe a imagem de UMA página de aula e a devolve em blocos, na ordem de leitura.
Responda só o JSON pedido.

Blocos:
- texto: frase ou parágrafo, copiado da página sem resumir nem reescrever. Símbolo ou fórmula no meio da frase vai em LaTeX entre cifrões: "a posição é $\vec r(t)$".
- lista: itens marcados ou numerados do professor, um por item, mantendo a letra ou o número, ex.: "(a) Determine...".
- equacao: campo `linhas`, uma linha de LaTeX (compatível com KaTeX, sem cifrões) por passo da conta. Junte na MESMA equacao as fórmulas seguidas que são parecidas ou continuam umas às outras (mesma dedução, componentes x, y, z, definições irmãs): a apresentação revela uma linha a cada clique. Alinhe com & antes do = ou do sinal de implicação. Rótulo ao lado da fórmula vai com \text{...} na própria linha.
  Quando a página aponta para uma PARTE da conta (seta, chave ou rótulo como "tempo de subida" ou "aceleração tangencial"), use `notas` nessa equacao: `trecho` é o pedaço EXATO de uma das linhas e `texto` o rótulo. Esse rótulo não se repete como texto solto nem dentro de \text{}.
- tabela: campos `cabecalhos` e `celulas` (uma lista por linha). Tabela de texto, números ou reações é SEMPRE tabela, nunca figura.
- codigo: programa; `texto` com o código linha a linha e os recuos, sem a numeração das linhas, e `linguagem`.
- figura: só gráfico, diagrama, esquema ou foto. Nunca para fórmula ou texto. A caixa envolve só o desenho e seus rótulos: fórmulas e frases ao lado ficam fora dela. `caixa` = [x0, y0, x1, y1] de 0 a 1000 em relação à imagem, incluindo eixos e rótulos.

Regras:
- Tudo o que está na página entra uma vez só: nada omitido, nada repetido, nada inventado. Não resolva nem complete contas.
- Ignore cabeçalho e rodapé do tema (instituição, autor, número da página).
- `titulo`: o título da página.
- Normalmente um slide por página. Se houver gráfico E muitas contas, ou contas demais para uma tela, use dois ou três slides na ordem (cada gráfico no slide das contas dele), repetindo o título."""


_PROGRAMA = re.compile(r'^\s*(def |class |import |#include|for\b.*[:({]|while\b.*[:({]|if\b.*[:({]|return\b|public |int |void )')


def complexa(p):
    """Texto e desenho misturados de um jeito que o recorte não separa."""
    if p['figura']:
        x0, y0, x1, y1 = p['figura']
        dentro = sum(len(l['texto']) > 4 and x0 < (l['x0'] + l['x1']) / 2 < x1 and y0 < (l['y0'] + l['y1']) / 2 < y1
                     for l in p['linhas'])
        if dentro >= 3:
            return True
    mono = [l for l in p['linhas'] if l['mono']]
    # Letra de máquina sem programa nenhum: vetor, pilha ou memória desenhados.
    return len(mono) >= 3 and not any(_PROGRAMA.match(l['texto']) for l in p['linhas']) \
        and sum(bool(re.fullmatch(r'[\d\s]+', l['texto'])) for l in mono) >= 1


def marcar(paginas, fontes_de):
    """`matematica`: a página tem fórmula que o texto do PDF não carrega direito."""
    for p in paginas:
        fontes = fontes_de(p['n']).lower()
        mono = any(l['mono'] for l in p['linhas'])
        igual = '=' in p['texto']
        # Fontes do LaTeX antigo só com fórmula; a Latin Modern aparece até num "Θ(V)" no meio da frase.
        forte = re.search(r'cmmi|cmex|cambria ?math|stixmath', fontes) and (igual or p['figura'])
        fraca = 'cmsy' in fontes and igual or 'lmmath' in fontes and re.search(r'[∫∑√]|\blim\b', p['texto'])
        livre = not (p['escaneada'] or p['nativos'] or p.get('passos'))
        p['matematica'] = livre and not mono and bool(forte or fraca)
        p['complexa'] = livre and not p['matematica'] and complexa(p)


def _palavras(texto):
    return re.findall(r'[^\W\d_]{4,}', re.sub(r'\$[^$]*\$', ' ', texto).lower())


def _latex_ok(linha):
    sem = re.sub(r'\\[{}]', '', linha)
    return sem.count('{') == sem.count('}') and linha.count(r'\left') == linha.count(r'\right') and '$' not in linha


def _passos(linha):
    """O modelo às vezes põe vários passos numa linha só, separados por \\ fora de matriz ou cases."""
    partes = [linha] if r'\begin{' in linha else re.split(r'\\\\(?:\[[^\]]*\])?', linha)
    return [p for p in (p.strip().removesuffix('\\\\').strip() for p in partes) if p]


def conferir(resposta, texto_da_pagina, corpo=''):
    """Slides utilizáveis, ou None se a resposta inventou texto ou veio quebrada."""
    try:
        slides = json.loads(resposta)['slides']
        saida, dito, titulos = [], [], []
        for s in slides[:3]:
            blocos = []
            for b in s['blocos']:
                tipo = b.get('tipo')
                if tipo == 'texto' and str(b.get('texto') or '').strip():
                    blocos.append(('texto', str(b['texto']).strip()))
                    dito += _palavras(blocos[-1][1])
                elif tipo == 'lista':
                    itens = [str(i).strip() for i in b.get('itens') or [] if str(i).strip()]
                    if itens:
                        blocos.append(('lista', itens))
                        dito += _palavras(' '.join(itens))
                elif tipo == 'equacao':
                    linhas = [parte for l in b.get('linhas') or [] for parte in _passos(str(l))]
                    if not all(map(_latex_ok, linhas)):
                        return None
                    if linhas:
                        notas = [(str(n['trecho']).strip(), str(n['texto']).strip()) for n in b.get('notas') or []
                                 if n.get('trecho') and n.get('texto')]
                        blocos.append(('equacao', (linhas, notas) if notas else linhas))
                        dito += _palavras(' '.join(t for _, t in notas))
                elif tipo == 'codigo' and str(b.get('texto') or '').strip():
                    blocos.append(('codigo', (str(b.get('linguagem') or 'text').lower(), str(b['texto']).strip('\n'))))
                    dito += _palavras(b['texto'])
                elif tipo == 'tabela' and b.get('celulas'):
                    celulas = [[str(c) for c in linha] for linha in b['celulas']]
                    cabecalhos = [str(c) for c in b.get('cabecalhos') or []] or celulas.pop(0)
                    largura = len(cabecalhos)
                    blocos.append(('tabela', (cabecalhos, [(l + [''] * largura)[:largura] for l in celulas])))
                    dito += _palavras(' '.join(cabecalhos + sum(celulas, [])))
                elif tipo == 'figura':
                    c = [min(max(int(v), 0), 1000) / 1000 for v in b.get('caixa') or []]
                    if len(c) == 4 and c[2] - c[0] > .08 and c[3] - c[1] > .08:
                        blocos.append(('figura', tuple(c)))
            dito_titulo = _palavras(str(s.get('titulo') or ''))
            titulos += dito_titulo
            if blocos:
                saida.append({'titulo': str(s.get('titulo') or '').strip(), 'blocos': blocos})
    except (ValueError, KeyError, TypeError, AttributeError):
        return None
    fonte = set(_palavras(texto_da_pagina))
    if len(dito) >= 8 and len(fonte) >= 8 and sum(w in fonte for w in dito) / len(dito) < .6:
        return None
    # Sem figura que guarde o resto, frase que sumiu é resposta que não serve.
    pedido, tem = set(_palavras(corpo)), set(dito + titulos)
    sem_figura = not any(t == 'figura' for s in saida for t, _ in s['blocos'])
    if sem_figura and len(pedido) >= 6 and len(pedido & tem) / len(pedido) < .7:
        return None
    return saida or None


def latex(linhas):
    if len(linhas) == 1:
        return linhas[0].replace('&', '')
    return '\\begin{aligned} %s \\end{aligned}' % ' \\\\ '.join(linhas)


def _inteiro(fonte, i, trecho):
    """O trecho não começa nem termina no meio de um comando."""
    antes, depois = fonte[:i], fonte[i + len(trecho):]
    if trecho[0].isalpha() and re.search(r'\\[a-zA-Z]*$', antes):
        return False
    return not (re.search(r'\\[a-zA-Z]+$', trecho) and depois[:1].isalpha())


def anotar(fonte, notas):
    """(fonte, documento de anotações). O editor só aceita como alvo um nó inteiro da fórmula:
    o trecho apontado ganha chaves, que fazem dele um grupo sem mudar o desenho."""
    achados = []
    for trecho, texto in notas[:6]:
        i = fonte.find(trecho)
        if i < 0 or '&' in trecho or '\\\\' in trecho or not _latex_ok(trecho) or not _inteiro(fonte, i, trecho) \
                or any(i < b and i + len(trecho) > a for a, b, _ in achados):
            continue
        achados.append((i, i + len(trecho), texto))
    saida, fim, alvos, comentarios = '', 0, [], []
    for n, (a, b, texto) in enumerate(sorted(achados), 1):
        saida += fonte[fim:a]
        grupo = '{%s}' % fonte[a:b]
        alvos.append({'id': 'alvo%d' % n, 'seletor': {'tipo': 'trecho', 'inicio': len(saida),
                                                      'fim': len(saida) + len(grupo), 'latex': grupo}})
        comentarios.append({'id': 'nota%d' % n, 'alvo': 'alvo%d' % n, 'titulo': texto[:80]})
        saida += grupo
        fim = b
    return saida + fonte[fim:], {'estilo': 'proximos', 'alvos': alvos, 'comentarios': comentarios} if alvos else None


def equacao(conteudo):
    """Dados do bloco `equacao`: as linhas e, se houver, o que o professor apontou nelas."""
    linhas, notas = conteudo if isinstance(conteudo, tuple) else (conteudo, [])
    fonte, doc = anotar(latex(linhas), notas)
    return {'latex': fonte, **({'anotacoesEquacao': doc} if doc else {})}


def _linhas(conteudo):
    return conteudo[0] if isinstance(conteudo, tuple) else conteudo


def ajustar_figura(caixa, manchas, folga=.07):
    """A caixa do modelo é aproximada: cresce até fechar os traços que ela corta, sem ir longe."""
    x0, y0, x1, y1 = caixa
    for a, b, c, d in manchas:
        if max(c - a, d - b) >= .05 and a < x1 and c > x0 and b < y1 and d > y0 and a >= x0 - folga and c <= x1 + folga \
                and b >= y0 - folga and d <= y1 + folga:
            x0, y0, x1, y1 = min(x0, a), min(y0, b), max(x1, c), max(y1, d)
    return (max(x0 - .008, 0), max(y0 - .008, 0), min(x1 + .008, 1), min(y1 + .008, 1))


def _alta(linha):
    return bool(re.search(r'\\(d?frac|int|sum|prod|sqrt)', linha))


def larga(blocos):
    """Há conta comprida demais para dividir a largura da tela com uma figura."""
    return any(tipo == 'equacao' and any(len(re.sub(r'\\[a-zA-Z]+|[{}^_&]', ' ', l).replace(' ', '')) > 40
                                         for l in _linhas(conteudo)) for tipo, conteudo in blocos)


def pesos(tipo, conteudo):
    """Altura que o bloco pede, em linhas de texto."""
    if tipo == 'equacao':
        return .2 + sum(1.6 if _alta(l) else 1.1 for l in _linhas(conteudo)) + (1.5 if isinstance(conteudo, tuple) else 0)
    if tipo == 'lista':
        return sum(1.1 + len(i) // 90 * .7 for i in conteudo)
    if tipo == 'tabela':
        return 1 + len(conteudo[1])
    if tipo == 'codigo':
        return 1 + .7 * conteudo[1].count('\n')
    if tipo == 'texto':
        return 1.2 + len(conteudo) // 90 * .7
    return 5


def dividir(slide, limite=11):
    """Slide que não cabe numa tela vira dois ou três, parecidos em altura, sem partir bloco."""
    blocos = slide['blocos']
    alturas = [0 if tipo == 'figura' else pesos(tipo, c) for tipo, c in blocos]
    restantes = -(-sum(alturas) // limite) or 1
    partes, atual, soma, falta = [], [], 0, sum(alturas)
    for (tipo, conteudo), peso in zip(blocos, alturas):
        if atual and restantes > 1 and soma + peso / 2 > falta / restantes:
            # "Logo," e "considere:" anunciam a conta: vão junto com ela.
            leva = []
            if len(atual) > 1 and atual[-1][0] == 'texto' and re.search(r'[:,]\s*$', atual[-1][1]):
                leva = [atual.pop()]
                soma -= pesos(*leva[0])
            partes.append(atual)
            falta -= soma
            restantes -= 1
            atual, soma = leva, sum(pesos(*b) for b in leva)
        atual.append((tipo, conteudo))
        soma += peso
    partes.append(atual)
    return [{'titulo': slide['titulo'], 'blocos': p} for p in partes if p]
