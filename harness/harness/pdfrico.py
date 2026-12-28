"""Modo `aula` do PDF: o modelo reescreve a aula em peças pedagógicas e o harness faz o acabamento.

O modelo só decide o conteúdo (cartões, contas, figuras, tabelas, em que ordem). Grade, tamanhos, cores por
grandeza, "abre espaço" e moldura do TikZ saem daqui, sempre iguais: é o que um modelo pequeno não acerta.
"""
import base64
import json
import re
from concurrent.futures import ThreadPoolExecutor

from . import pdfcircuito, pdfmat
from .extensoes import cena3d

_S = {'type': 'string'}
_L = {'type': 'array', 'items': _S}
ESQUEMA = {'type': 'object', 'required': ['grandezas', 'slides'], 'properties': {
    'aula': _S,
    'grandezas': {'type': 'array', 'items': {'type': 'object', 'required': ['nome', 'simbolo'], 'properties': {
        'nome': _S, 'simbolo': _S}}},
    'slides': {'type': 'array', 'items': {'type': 'object', 'required': ['titulo', 'blocos'], 'properties': {
        'titulo': _S, 'secao': _S,
        'blocos': {'type': 'array', 'items': {'type': 'object', 'required': ['tipo'], 'properties': {
            'tipo': {'type': 'string', 'enum': ['texto', 'definicao', 'cartao', 'equacao', 'lista', 'tabela', 'figura',
                                                 'circuito', 'cena3d']},
            'fonte': {'type': 'number'}, 'cena': _S, 'nota': _S,
            'malha': {'type': 'array', 'items': {'type': 'object', 'properties': {
                'peca': _S, 'valor': {'type': 'number'},
                'paralelo': {'type': 'array', 'items': {'type': 'array', 'items': {'type': 'object', 'properties': {
                    'peca': _S, 'valor': {'type': 'number'}}}}}}}},
            'titulo': _S, 'texto': _S, 'equacoes': _L, 'linhas': _L, 'itens': _L, 'cabecalhos': _L,
            'celulas': {'type': 'array', 'items': _L}, 'tikz': _S, 'legenda': _S}}}}}}}}

REGRAS = r"""Você recebe páginas de uma aula em PDF (imagens e texto extraído) e as REESCREVE como slides bonitos e claros.
Não copie o visual do PDF: organize o mesmo conteúdo do melhor jeito para projetar em sala. Não perca nenhuma
definição, fórmula, exemplo ou número; não invente resultados. Responda só o JSON.

Escreva no MESMO idioma do PDF (aula em inglês sai em inglês, inclusive títulos de caixas e legendas).

Peças de um slide (`blocos`, na ordem em que o professor apresenta):
- definicao: {titulo, texto, equacoes} — caixa de uma definição, teorema ou enunciado de exemplo ("Exemplo 1").
- cartao: {titulo, texto, equacoes} — conceito curto. DOIS ou TRÊS cartões seguidos ficam lado a lado e aparecem um
  por vez. Use para ideias paralelas (grandeza e sua derivada, casos, componentes, antes e depois). `texto` com até 12
  palavras; 1 ou 2 equações.
- equacao: {linhas} — uma dedução, uma linha de LaTeX por passo (cada linha aparece em um clique). Alinhe com & antes
  do =. No máximo 5 linhas. Para nomear uma parte da conta use \underbrace{parte}_{\text{nome}} na própria linha.
  Duas equacao curtas seguidas ficam lado a lado.
- texto: {texto} — uma frase de ligação ou a conclusão. Curta.
- lista: {itens} — perguntas de um exercício (a), (b)... ou passos.
- tabela: {cabecalhos, celulas} — dados do problema (grandeza | valor) ou comparação entre casos.
- figura: {tikz, legenda} — REDESENHE cada gráfico, diagrama ou esquema da página; e crie um desenho quando ele ajudar
  a entender (eixos e vetores, trajetória, círculo, gráfico de uma função). DUAS ou TRÊS figuras seguidas ficam lado a
  lado e aparecem uma por vez: use para etapas ou casos (uma figura por caso, todas do mesmo tamanho).

- circuito: {fonte, malha, titulo} — para TODO circuito elétrico com fonte contínua; nunca o desenhe em TikZ. O
  harness desenha o esquema e monta o mesmo circuito na protoboard 3D. `fonte` em volts (até 30). `malha` é a lista
  em série, do + ao −; cada item é {"peca", "valor"} com peca em resistor (ohms), capacitor (µF), led, lampada,
  chave, botao; ou {"paralelo": [[itens], [itens]]} para ramos em paralelo. LED sempre em série com um resistor. Se a
  aula não dá valores, use 5 V e valores usuais (330, 1000 ohms, 100 µF). Exemplo, divisor de tensão:
  {"tipo":"circuito","fonte":9,"malha":[{"peca":"resistor","valor":1000},{"peca":"resistor","valor":2000}]}
- cena3d: {cena} — bancada 3D pronta, quando o assunto da aula é exatamente o dela (no máximo uma por assunto). Óptica:
  opt-cena-reflexao, opt-cena-snell (reflexão total), opt-cena-imagem (lentes), opt-cena-prisma,
  opt-cena-telescopio, opt-cena-malus (polarização), opt-cena-young (fenda dupla), opt-cena-rede (difração),
  opt-cena-michelson, opt-cena-mach-zehnder, opt-cena-brewster, opt-cena-espectro (linhas de emissão),
  opt-cena-fibra, opt-cena-airy, opt-cena-associacao (lentes combinadas). Eletrônica: elx-cena-ohm,
  elx-cena-divisor, elx-cena-serie-paralelo, elx-cena-rc (carga e descarga), elx-cena-led.

Regras do TikZ: só o que vai dentro do tikzpicture (\draw, \fill, \node, \coordinate, \foreach, plot). Sem pacotes nem
bibliotecas. Cores prontas: azul, verde, roxo. Coordenadas entre -5 e 5. Vetores com [->,verde,line width=1.4pt].
Todo eixo e vetor tem rótulo num node, com $...$, afastado das linhas (above, below, left, right) para não sobrepor.

Slides:
- Cena 3D com vários equipamentos ocupa uma tela própria. Coloque em "nota" uma única pergunta de
  observação para a primeira vista, com matemática em $...$. Não repita em lista ou rodapé. Separe em
  slides sucessivos a previsão, a observação do instrumento e a interpretação do resultado.
- Um assunto por slide, título curto e informativo.
- Exemplo ou exercício SEMPRE começa por um slide de enunciado: uma definicao "Exemplo N" com o texto completo do
  problema em `texto` e TODAS as fórmulas e dados fornecidos em `equacoes`, mais a lista dos itens pedidos (a), (b)...
  A resolução vem nos slides seguintes, um passo de cada vez; nunca omita uma fórmula que o PDF deu.
- Onde a aula descreve uma situação no espaço (movimento, forças, eixos, ângulos), ponha uma figura junto das contas.
- Pouco texto corrido. Prefira cartões, tabela, figura e contas. Cada slide cabe numa tela: até 4 peças.
- Fórmula no meio do texto vai entre cifrões: "a corrente $i$". Em `equacoes` e `linhas`, LaTeX sem cifrões.
- Ignore capa de tema, rodapé e número de página. `secao` só quando começa uma parte nova da aula.

`aula`: o título da aula inteira, como o professor a chama ("Circuitos resistivos"), sem número nem instituição.

`grandezas`: os símbolos principais da aula (no máximo 3), cada um com o nome ("tensão", "corrente") e o símbolo como
aparece no LaTeX ("U", "\vec E"). O harness pinta cada uma de uma cor em todas as contas; não use \color.

Exemplo (outro assunto):
{"aula":"Circuitos resistivos","grandezas":[{"nome":"tensão","simbolo":"U"},{"nome":"corrente","simbolo":"i"}],"slides":[
{"titulo":"Resistores: o que se mede","secao":"Revisão","blocos":[
 {"tipo":"cartao","titulo":"Tensão","texto":"Energia por unidade de carga","equacoes":["U = \\frac{E}{q}"]},
 {"tipo":"cartao","titulo":"Corrente","texto":"Carga que passa por segundo","equacoes":["i = \\frac{dq}{dt}"]},
 {"tipo":"texto","texto":"A razão entre as duas define a resistência."}]},
{"titulo":"Lei de Ohm","blocos":[
 {"tipo":"figura","tikz":"\\draw[->] (0,0) -- (4,0) node[below] {$i$}; \\draw[->] (0,0) -- (0,3) node[left] {$U$}; \\draw[azul,line width=1.4pt] (0,0) -- (3.5,2.6) node[right] {ôhmico};"},
 {"tipo":"equacao","linhas":["R &= \\frac{U}{i}","U &= R\\,i"]}]}]}"""

# azul, verde, roxo
CORES = ('#2F6FDB', '#0F8B8D', '#7A4FD0')
_PREAMBULO = ''.join(r'\definecolor{%s}{HTML}{%s}' % (n, c[1:]) for n, c in zip(('azul', 'verde', 'roxo'), CORES))
POR_LOTE, JUNTOS, ALTURA = 3, 8, 9.5


def ler_json(texto):
    """JSON do modelo, mesmo com as barras do LaTeX sem escapar."""
    texto = texto[texto.find('{'):texto.rfind('}') + 1]
    texto = re.sub(r'\\(\\|"|/|n(?![a-z])|u[0-9a-fA-F]{4})?',
                   lambda m: m[0] if m[1] else '\\\\', texto)
    return json.loads(texto, strict=False)


# --- cores por grandeza ------------------------------------------------------

def _padrao(simbolo):
    s = simbolo.strip().strip('$')
    acento = re.fullmatch(r'\\(vec|hat|dot)\s*\{?\s*(\\?[A-Za-z]+)\s*\}?', s)
    if acento:
        base = r'\\%s\s*(?:\{\s*%s\s*\}|%s)' % (acento[1], re.escape(acento[2]), re.escape(acento[2]))
    elif re.fullmatch(r'\\[A-Za-z]+', s):
        base = re.escape(s)
    elif re.fullmatch(r'[A-Za-z]', s):
        base = r'(?<![A-Za-z\\])%s' % s
    else:
        return None
    return base + r'(?![A-Za-z])(?:_(?:\{[^{}]*\}|[A-Za-z0-9]))?'


def pintor(grandezas):
    """Função que pinta os símbolos num trecho de LaTeX; a mesma grandeza, sempre a mesma cor."""
    regras, vistos = [], set()
    for g in grandezas:
        padrao = _padrao(str(g.get('simbolo') or ''))
        if padrao and padrao not in vistos and len(regras) < len(CORES):
            vistos.add(padrao)
            regras.append((padrao, str(g.get('nome') or '').lower(), CORES[len(regras)]))
    if not regras:
        return lambda x: x, {}
    tudo = re.compile('|'.join('(%s)' % p for p, _, _ in regras))
    # O que está dentro de \text{} é palavra, não símbolo.
    protegido = re.compile(r'(\\(?:text\w*|mathrm|begin|end|operatorname)\s*\{[^{}]*\})')

    def pintar(latex):
        if r'\color' in latex:
            return latex
        partes = protegido.split(latex)
        for i in range(0, len(partes), 2):
            partes[i] = tudo.sub(lambda m: r'{\color{%s} %s}' % (regras[m.lastindex - 1][2], m[0]), partes[i])
        return ''.join(partes)

    return pintar, {nome: cor for _, nome, cor in regras if nome}


def _no_texto(texto, pintar):
    return re.sub(r'\$([^$]+)\$', lambda m: '$%s$' % pintar(m[1]), texto)


# --- peças -------------------------------------------------------------------

# Modelo que escapa duas vezes: "\\tau" viraria quebra de linha seguida de "tau".
_DUPLA = re.compile(r'\\\\(?=(?:tau|theta|omega|alpha|beta|gamma|delta|Delta|vec|hat|dot|frac|dfrac|int|sin|cos|sqrt|pi|mu)'
                    r'(?![a-zA-Z]))')


def _linhas(valor, pintar):
    saida = []
    for linha in valor if isinstance(valor, list) else []:
        for parte in pdfmat._passos(_DUPLA.sub(r'\\', str(linha).strip().strip('$'))):
            if pdfmat._latex_ok(parte):
                saida.append(pintar(parte))
    return saida


_GREGAS = dict(zip('alpha beta gamma delta theta omega pi tau mu Delta'.split(), 'αβγδθωπτμΔ'))


def _e_frase(linha):
    """Frase posta no lugar de fórmula: sairia em itálico e sem espaços."""
    resto = re.sub(r'\\text\w*\{[^{}]*\}|\\[a-zA-Z]+', ' ', linha)
    return '=' not in linha and len(re.findall(r'[^\W\d_]{3,}', resto)) >= 3


def _em_prosa(texto):
    """Comando de LaTeX solto na frase ganha cifrões."""
    partes = re.split(r'(\$[^$]*\$)', texto)
    for i in range(0, len(partes), 2):
        partes[i] = re.sub(r'\\[a-zA-Z]+(?:\{[^{}]*\})*(?:[_^](?:\{[^{}]*\}|\w))?', r'$\g<0>$', partes[i])
    return ''.join(partes)


def _no_titulo(titulo):
    titulo = re.sub(r'\\([a-zA-Z]+)', lambda m: _GREGAS.get(m[1], m[1]), titulo)
    return titulo.replace('$', '').strip()


def _celula(texto):
    return '$%s$' % texto if '$' not in texto and re.search(r'\\[a-zA-Z]|[_^]', texto) else texto


def _alta(linha):
    return bool(re.search(r'\\(d?frac|int|sum|sqrt|underbrace)', linha))


def _altura_texto(texto, largura):
    visivel = re.sub(r'\\color\{[^}]*\}|\\[a-zA-Z]+|[{}$^_]', '', texto)
    return 0 if not visivel else 1 + (len(visivel) - 1) // largura * .8


# Nomes de cor que os modelos usam: os da paleta viram os da paleta, os inventados viram os do LaTeX.
_CORES_TIKZ = {'blue': 'azul', 'green': 'verde', 'purple': 'roxo', 'violet': 'roxo', 'rojo': 'red', 'vermelho': 'red',
               'naranja': 'orange', 'laranja': 'orange', 'preto': 'black', 'cinza': 'gray', 'gris': 'gray'}


def _compativel(corpo):
    """Troca o que o compilador não tem: setas da biblioteca arrows.meta, cores inventadas e amsmath."""
    corpo = re.sub(r'\{(?:Stealth|Latex|Triangle)(?:\[[^\]]*\])?\}-\{(?:Stealth|Latex|Triangle)(?:\[[^\]]*\])?\}', '<->', corpo)
    corpo = re.sub(r'-\{(?:Stealth|Latex|Triangle)(?:\[[^\]]*\])?\}', '->', corpo)
    corpo = re.sub(r'\{(?:Stealth|Latex|Triangle)(?:\[[^\]]*\])?\}-', '<-', corpo)
    corpo = re.sub(r'\\(?:boldsymbol|bm)(?![a-zA-Z])', '', corpo)
    nomes = re.compile(r'(?<![a-zA-Z\\])(%s)(?![a-zA-Z])' % '|'.join(_CORES_TIKZ))
    return re.sub(r'\[[^\[\]]*\]', lambda m: nomes.sub(lambda c: _CORES_TIKZ[c[1]], m[0]), corpo)


def tikz(corpo):
    """Figura completa a partir do miolo, na escala em que os rótulos ficam do tamanho do texto."""
    corpo = re.sub(r'\\(?:usepackage|usetikzlibrary|definecolor)(?:\[[^\]]*\])?(?:\{[^{}]*\})+', '', corpo)
    corpo = re.sub(r'\\(?:begin|end)\{(?:tikzpicture|document)\}(?:\[[^\]]*\])?', '', corpo).strip()
    corpo = _compativel(corpo)
    if not corpo:
        return None
    pontos = [(float(x), float(y)) for x, y in re.findall(r'\(\s*(-?\d*\.?\d+)\s*,\s*(-?\d*\.?\d+)\s*\)', corpo)]
    raios = [float(r) for r in re.findall(r'circle\s*\(\s*(\d*\.?\d+)\s*\)', corpo)]
    extensao = max([max(v) - min(v) for v in zip(*pontos)] + [2 * r for r in raios] + [1])
    escala = min(max(6.5 / extensao, .8), 2.6)
    return (_PREAMBULO + r'\begin{tikzpicture}[>=stealth,line width=0.8pt,transform shape,scale=%.2f]' % escala
            + corpo + r'\end{tikzpicture}')


def _peca(b, pintar, cores):
    """(espécie, altura(largura em caracteres), tipo do bloco, dados, extras) ou None."""
    tipo = b.get('tipo')
    bruto = str(b.get('texto') or '').strip()
    frases = []
    if tipo in ('definicao', 'cartao'):
        equacoes = [str(e) for e in b.get('equacoes') or [] if isinstance(b.get('equacoes'), list)]
        frases = [e.strip().strip('$') for e in equacoes if _e_frase(e)]
        b = {**b, 'equacoes': [e for e in equacoes if not _e_frase(e)]}
    texto = _no_texto(_em_prosa(' '.join([bruto] + frases).strip()), pintar)
    if tipo in ('definicao', 'cartao'):
        equacoes = _linhas(b.get('equacoes'), pintar)
        if not texto and not equacoes:
            return None
        titulo = _no_titulo(str(b.get('titulo') or ''))[:60]
        conteudo = [{'tipo': 'texto', 'texto': texto}] if texto else []
        # Passos com & numa caixa viram um só bloco alinhado.
        if any('&' in e for e in equacoes):
            equacoes = [r'\begin{aligned} %s \end{aligned}' % r' \\[2pt] '.join(equacoes)]
        conteudo += [{'tipo': 'texto', 'texto': r'$\displaystyle %s$' % e} for e in equacoes]
        exemplo = bool(re.match(r'(?i)(exemplo|example|exerc)', titulo))
        visual = 'cantoneiras' if exemplo else 'tonal' if tipo == 'cartao' else 'faixa'
        cor = next((c for nome, c in cores.items() if nome in titulo.lower()), None)
        extras = {'aparencia': {'borda': cor, 'corSecundaria': cor}} if cor else {}

        def altura(largura):
            return 1.4 + _altura_texto(texto, largura) + sum(
                (1.6 if _alta(e) else 1) * (1 + e.count(r'\\')) for e in equacoes)
        return tipo, altura, 'caixa', {'titulo': titulo or 'Definição', 'texto': '', 'conteudo': conteudo,
                                       'estilo': 'exemplo' if exemplo else 'normal', 'visual': visual}, extras
    if tipo == 'equacao':
        linhas = _linhas(b.get('linhas') or b.get('equacoes'), pintar)
        if not linhas:
            return None
        comprimento = max(len(re.sub(r'\\color\{[^}]*\}|\\[a-zA-Z]+|[{}^_& ]', '', l)) for l in linhas)
        altura = .3 + sum(1.8 if _alta(l) else 1.1 for l in linhas)
        return ('equacao' if comprimento <= 26 else 'longa'), lambda _: altura, 'equacao', \
            {'latex': pdfmat.latex(linhas), 'legenda': '', 'tamanho': 20, 'alinhamento': 'center'}, {}
    if tipo == 'texto' and texto:
        return tipo, lambda largura: _altura_texto(texto, largura), 'texto', {'texto': texto}, \
            {'aparencia': {'alinhamento': 'center'}} if len(texto) < 110 else {}
    if tipo == 'lista':
        itens = [_no_texto(str(i).strip(), pintar) for i in b.get('itens') or [] if str(i).strip()][:8]
        if itens:
            marcado = all(re.match(r'\(?[a-z0-9]\)', i) for i in itens)
            return tipo, lambda largura: sum(.3 + _altura_texto(i, largura) for i in itens), 'lista', \
                {'itens': itens, **({'marcador': 'nenhum'} if marcado else {})}, {}
    if tipo == 'tabela' and b.get('celulas'):
        celulas = [[_no_texto(_celula(str(c)), pintar) for c in l] for l in b['celulas'] if isinstance(l, list)][:10]
        cabecalhos = [_celula(str(c)) for c in b.get('cabecalhos') or []] or celulas.pop(0)
        n = len(cabecalhos)
        celulas = [(l + [''] * n)[:n] for l in celulas]
        if celulas:
            return tipo, lambda _: 1.2 + 1.1 * len(celulas), 'tabela', {'cabecalhos': cabecalhos, 'linhas': celulas}, {}
    if tipo == 'cena3d' and re.fullmatch(r'(opt|elx)-cena-[a-z0-9-]+', str(b.get('cena') or '')):
        dados = _cena('montar', {'cena': b['cena'], 'nota': b.get('nota')})
        return dados and ('bancada', lambda _: 6.5, 'cena3d', dados, {})
    if tipo == 'figura':
        fonte = tikz(str(b.get('tikz') or ''))
        if fonte:
            legenda = str(b.get('legenda') or '').strip()[:80]
            return tipo, lambda _: 4.5, 'figura', {
                'tipo': 'imagem', 'imagem': '', 'legenda': legenda,
                'estiloLegenda': 'simples' if legenda else 'nenhuma', 'tikz': fonte, 'tikzMotor': 'tex'}, {}
    return None


def _cena(acao, pedido):
    """Dados do bloco 3D, ou None se o catálogo recusa (cena que não existe, circuito que queima)."""
    try:
        return cena3d.chamar(acao, pedido)['dados']
    except ValueError:
        return None


def _circuito(b):
    """O esquema e, quando a física confere, a mesma montagem na protoboard."""
    feito = pdfcircuito.montar(b.get('fonte') or 5, b.get('malha'))
    if not feito:
        return []
    componentes, ligacoes, desenho = feito
    titulo = _no_titulo(str(b.get('titulo') or ''))[:60]
    esquema = ('figura', lambda _: 4.5, 'figura', {
        'tipo': 'imagem', 'imagem': '', 'legenda': titulo, 'estiloLegenda': 'simples' if titulo else 'nenhuma',
        'tikz': desenho, 'tikzMotor': 'tex'}, {})
    dados = _cena('circuito', {'componentes': componentes, 'ligacoes': ligacoes, 'titulo': titulo or 'Protoboard', 'nota': b.get('nota')})
    if not dados:
        return [esquema]
    return [('bancada', lambda _: 6.5, 'figura', esquema[3], {}), ('bancada', lambda _: 6.5, 'cena3d', dados, {})]


def _pecas(blocos, pintar, cores):
    saida = []
    for b in blocos:
        if not isinstance(b, dict):
            continue
        if b.get('tipo') == 'circuito':
            saida += _circuito(b)
        else:
            peca = _peca(b, pintar, cores)
            if peca:
                saida.append(peca)
    return saida


def fileiras(pecas):
    """Agrupa o que vai lado a lado. Cada fileira: (altura, [peças])."""
    limite = {'cartao': 3, 'figura': 3, 'equacao': 2, 'bancada': 2}
    saida = []
    for p in pecas:
        if saida and (p[0] != 'bancada' or saida[-1][0][2] == 'figura') and p[0] in limite and saida[-1][0][0] == p[0] and len(saida[-1]) < limite[p[0]]:
            saida[-1].append(p)
        else:
            saida.append([p])
    return [(max(p[1](90 // len(f)) for p in f), f) for f in saida]


def paginar(linhas, altura=ALTURA):
    """Fileiras de um assunto repartidas em telas, sem partir fileira."""
    telas, atual, soma = [], [], 0
    for h, fileira in linhas:
        if atual and (soma + h > altura or fileira[0][0] == 'bancada' or atual[-1][1][0][0] == 'bancada'):
            leva = []
            # A frase que anuncia a conta vai junto com ela.
            if fileira[0][0] != 'bancada' and len(atual) > 1 and atual[-1][1][0][0] == 'texto' and atual[-1][1][0][3]['texto'].endswith((':', ',')):
                leva = [atual.pop()]
            telas.append(atual)
            atual, soma = leva, sum(x for x, _ in leva)
        atual.append((h, fileira))
        soma += h
    return telas + [atual] if atual else telas


CHEIO = 8.5


def grade(linhas, titulo_id, ids):
    """`ids` na ordem das peças. Uma figura sozinha ao lado de contas divide a tela em duas colunas."""
    achatadas = [f for _, f in linhas]
    sozinha = [i for i, f in enumerate(achatadas) if len(f) == 1 and f[0][0] == 'figura']
    outras = [i for i, f in enumerate(achatadas) if i not in sozinha]
    if len(sozinha) == 1 and outras and all(len(achatadas[i]) == 1 and achatadas[i][0][0] in _AO_LADO
                                            for i in outras):
        figura = ids[sozinha[0]][0]
        return {'base': 'split', 'linhas': [1.3] + [linhas[i][0] for i in outras],
                'areas': [[titulo_id, titulo_id]] + [[figura, ids[i][0]] for i in outras], 'colunas': [45, 55]}
    colunas = 1
    for f in achatadas:
        colunas = colunas * len(f) // _mdc(colunas, len(f))
    pesos = [h for h, _ in linhas]
    areas = [[i for i in f for _ in range(colunas // len(f))] for f in ids]
    # Pouco conteúdo fica no alto, em vez de esticar uma caixa até o pé da tela.
    folga = round(CHEIO - sum(pesos), 1)
    if folga >= 1.5 and not any(f[0][0] in ('figura', 'equacao', 'longa', 'tabela') for f in achatadas):
        pesos.append(folga)
        areas.append(['.'] * colunas)
    return {'base': 'stack' if colunas == 1 else 'split', 'linhas': [1.3] + pesos,
            'areas': [[titulo_id] * colunas] + areas, 'colunas': [round(100 / colunas, 2)] * colunas}


def _mdc(a, b):
    while b:
        a, b = b, a % b
    return a


def _soma(tela):
    return sum(h for h, _ in tela)


def _assunto(titulo):
    return titulo.split(':')[0].strip().lower()


_AO_LADO = ('equacao', 'longa', 'texto', 'lista', 'tabela', 'definicao')


def _so_figura(tela):
    return len(tela) == 1 and len(tela[0][1]) == 1 and tela[0][1][0][0] == 'figura'


def _cabe_ao_lado(tela):
    return all(len(f) == 1 and f[0][0] in _AO_LADO for _, f in tela)


def telas(resposta, pintar, cores):
    """[(titulo, secao, fileiras)]: cada assunto repartido em telas e as telas ralas vizinhas juntadas."""
    saida = []
    for s in resposta.get('slides') or []:
        pecas = _pecas(s.get('blocos') or [], pintar, cores)
        titulo = _no_titulo(str(s.get('titulo') or ''))[:120]
        secao = str(s.get('secao') or '').strip()[:60]
        for tela in paginar(fileiras(pecas)):
            if saida:
                antes, secao_antes, anterior = saida[-1]
                parentes = _assunto(antes) == _assunto(titulo) or min(_soma(tela), _soma(anterior)) < 3.5
                duas_figuras = all(any(f[0][0] == 'figura' for _, f in t) for t in (tela, anterior))
                # Figura sozinha vai para o lado das contas do vizinho: não soma altura.
                ao_lado = not duas_figuras and any(_so_figura(a) and _soma(b) <= ALTURA and _cabe_ao_lado(b)
                                                   for a, b in ((tela, anterior), (anterior, tela)))
                bancada = any(f[0][0] == 'bancada' for _, f in anterior + tela)
                if not bancada and parentes and not secao and (ao_lado or not duas_figuras and _soma(anterior) + _soma(tela) <= ALTURA + 1):
                    saida[-1] = (antes, secao_antes, anterior + tela)
                    continue
            saida.append((titulo, secao, tela))
            secao = ''
    return saida


def montar(projeto, resposta, pintar, cores):
    """Escreve os slides de um lote no projeto; devolve quantos."""
    feitos = 0
    for titulo, secao, tela in telas(resposta, pintar, cores):
        projeto.executar('novo_slide', {'categoria': titulo[:80] or 'Slide'})
        slide = projeto.slides[-1]
        projeto.executar('adicionar_bloco', {'tipo': 'titulo', 'dados': {'titulo': titulo or 'Slide'}})
        titulo_id = slide['blocos'][-1]['i']
        linhas, ids = [], []
        for h, fileira in tela:
            entraram, nomes = [], []
            for peca in fileira:
                try:
                    dados = json.loads(json.dumps(peca[3]))
                    if peca[2] == 'cena3d':  # montada pelo catálogo, não passa pelo bloco genérico
                        projeto._adicionar('cena3d', dados, None)
                    else:
                        projeto.executar('adicionar_bloco', {'tipo': peca[2], 'dados': dados})
                except ValueError:
                    continue
                bloco = slide['blocos'][-1]
                bloco.update(json.loads(json.dumps(peca[4])))
                entraram.append(peca)
                nomes.append(bloco['i'])
            if entraram:
                if len(entraram) > 1 and entraram[0][0] in ('cartao', 'figura', 'bancada'):
                    for bloco in slide['blocos'][-len(entraram):]:
                        bloco['abreEspaco'] = True
                linhas.append((round(h, 1), entraram))
                ids.append(nomes)
        if linhas:
            slide['g'] = grade(linhas, titulo_id, ids)
            if any(f[0][0] == 'bancada' for _, f in linhas):
                cena3d.ampliar_palco(slide)
            if '.' in slide['g']['areas'][-1]:
                slide['g']['rolagem'] = False
        if secao:
            slide['d']['secao'] = secao
        feitos += 1
    return feitos


# --- modelo ------------------------------------------------------------------

def pedir(modelo, paginas, imagens, total):
    """(resposta, uso) de um lote; resposta None se não veio JSON utilizável."""
    texto = 'Faça cerca de %d slides bem preenchidos (2 a 4 peças cada). ' % len(paginas)
    texto += 'Páginas %d a %d de %d. Texto extraído (pode estar incompleto nas fórmulas):\n\n%s' % (
        paginas[0]['n'], paginas[-1]['n'], total,
        '\n\n'.join('--- página %d ---\n%s' % (p['n'], p['texto'][:2500]) for p in paginas))
    usuario = {'role': 'user', 'content': texto}
    if imagens:
        usuario['images'] = [base64.b64encode(i).decode() for i in imagens]
    corpo = {'model': modelo.modelo, 'think': False, 'esforco': 'low', 'format': ESQUEMA,
             'messages': [{'role': 'system', 'content': REGRAS}, usuario],
             'options': {'num_ctx': max(modelo.contexto, 32768), 'temperature': modelo.temperatura,
                         'num_predict': 16000}}
    usos = []
    for tentativa in range(2):
        modelo.cancelamento.conferir()
        # Preso a um esquema, o Gemini repete palavras sem fim dentro de um texto; nos outros ele ajuda.
        if tentativa or 'gemini' in modelo.modelo:
            corpo.pop('format', None)
        pedacos = list(modelo.cliente.chat(corpo, modelo.cancelamento))
        usos += [p['uso'] for p in pedacos if p.get('uso')]
        try:
            resposta = ler_json(''.join((p.get('message') or {}).get('content') or '' for p in pedacos))
            if isinstance(resposta, dict) and resposta.get('slides'):
                return resposta, usos
        except ValueError:
            pass
    return None, usos


def converter(projeto, paginas, modelo, emitir, desenhar, reserva):
    """`desenhar(n)` dá a imagem da página; `reserva(página)` monta o slide sem modelo."""
    lotes = [paginas[i:i + POR_LOTE] for i in range(0, len(paginas), POR_LOTE)]
    imagens = [[desenhar(p['n']) for p in lote] if modelo.ve else [] for lote in lotes]

    def um(i):
        emitir('ferramenta', nome='escrever_aula', args={'paginas': [p['n'] for p in lotes[i]]})
        try:
            resposta, usos = pedir(modelo, lotes[i], imagens[i], paginas[-1]['n'])
        except Exception as erro:  # um lote que falha não perde os outros
            return None, [], str(erro)[:200]
        return resposta, usos, '' if resposta else 'resposta sem JSON utilizável'

    with ThreadPoolExecutor(JUNTOS) as fila:
        prontos = list(fila.map(um, range(len(lotes))))
    modelo.cancelamento.conferir()
    pintar, cores = pintor([g for r, _, _ in prontos if r for g in r.get('grandezas') or [] if isinstance(g, dict)])
    # O primeiro lote é o que vê a capa.
    nomes = [_no_titulo(str(r.get('aula') or '')) for r, _, _ in prontos if r]
    nome = next((n for n in nomes if n), '')[:120]
    if nome and projeto.cabecalho.get('t') in (None, '', 'Aula nova'):
        projeto.cabecalho['t'] = nome
    falhas, usos = [], []
    for lote, (resposta, uso, erro) in zip(lotes, prontos):
        usos += uso
        feitos = montar(projeto, resposta, pintar, cores) if resposta else 0
        emitir('resultado', nome='escrever_aula', ok=bool(feitos), texto='%d slide(s). %s' % (feitos, erro))
        if not feitos:
            falhas += [p['n'] for p in lote]
            for p in lote:
                reserva(p)
    soma = {k: sum(u.get(k) or 0 for u in usos) for k in ('prompt_tokens', 'completion_tokens', 'cost')}
    return falhas, soma
