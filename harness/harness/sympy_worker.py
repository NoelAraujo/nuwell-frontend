"""Worker independente da ponte local de SymPy do harness.

Lê um JSON do stdin e escreve um JSON no stdout. O SymPy e o mpmath vêm das
rodas locais do repositório; não há rede, instalação nem importação de LaTeX.
"""
import ast
import json
import math
import re
import sys
from pathlib import Path

LIMITE_TEXTO = 400
LIMITE_NOS = 200
LIMITE_INTEIRO = 10 ** 12
LIMITE_EXPOENTE = 100
LIMITE_FATORIAL = 100
LIMITE_MATRIZ = 4
LIMITE_ORDEM = 20
LIMITE_VARIAVEL = 24
OPERACOES = {
    'simplificar', 'expandir', 'fatorar', 'resolver', 'derivar', 'integrar',
    'limite', 'serie', 'autovalores', 'autovetores', 'determinante', 'conferir', 'avaliar',
}
FUNCOES = {
    'sin', 'cos', 'tan', 'cot', 'sec', 'csc', 'asin', 'acos', 'atan',
    'sinh', 'cosh', 'tanh', 'exp', 'log', 'ln', 'sqrt', 'Abs', 'factorial',
}
CONSTANTES = {'pi', 'E'}
MATRIZES = {'autovalores', 'autovetores', 'determinante'}


def _carregar_sympy():
    raiz = Path(__file__).resolve().parents[2]
    pasta = raiz / 'public' / 'sympy-verificacao'
    rodas = [
        pasta / 'mpmath-1.3.0-py3-none-any.whl',
        pasta / 'sympy-1.13.3-py3-none-any.whl',
    ]
    for roda in rodas:
        if not roda.is_file():
            raise RuntimeError('roda ausente')
    for roda in rodas:
        sys.path.insert(0, str(roda))
    import sympy
    return sympy


try:
    sp = _carregar_sympy()
except Exception as _falha:
    sp = None


class ErroEntrada(Exception):
    pass


_RE_NUMERO = re.compile(r'(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?')
_RE_NOME = re.compile(r'[A-Za-z_][A-Za-z0-9_]*')
_RE_VARIAVEL = re.compile(r'[A-Za-z][A-Za-z0-9_]*\Z')
_RE_INTEIRO = re.compile(r'[0-9]+\Z')


def _nome_permitido(nome):
    return (isinstance(nome, str) and len(nome) <= LIMITE_VARIAVEL
            and not nome.startswith('_') and bool(_RE_VARIAVEL.fullmatch(nome)))


def _multiplicacao_implicita(anterior, atual):
    fecha = anterior[0] in ('num', 'name', ')')
    abre = atual[0] in ('num', 'name', '(')
    if not (fecha and abre):
        return False
    if anterior[0] == 'name' and atual[0] == '(':
        return False
    return True


def _normalizar(texto):
    if not isinstance(texto, str):
        raise ErroEntrada('A expressão deve ser texto.')
    if len(texto) > LIMITE_TEXTO:
        raise ErroEntrada('Expressão longa demais.')
    texto = texto.strip()
    if not texto:
        raise ErroEntrada('Expressão vazia.')
    texto = (texto.replace('−', '-').replace('×', '*')
             .replace('·', '*').replace('⋅', '*').replace('^', '**'))
    tokens = []
    i = 0
    while i < len(texto):
        caractere = texto[i]
        if caractere.isspace():
            i += 1
            continue
        if caractere.isdigit() or caractere == '.':
            achado = _RE_NUMERO.match(texto, i)
            if not achado:
                raise ErroEntrada('Número inválido na expressão.')
            tokens.append(('num', achado.group(0)))
            i = achado.end()
            continue
        achado = _RE_NOME.match(texto, i)
        if achado:
            nome = achado.group(0)
            if nome == 'sen':
                nome = 'sin'
            elif nome == 'tg':
                nome = 'tan'
            tokens.append(('name', nome))
            i = achado.end()
            continue
        if texto.startswith('**', i):
            tokens.append(('op', '**'))
            i += 2
            continue
        if caractere in '+-*/':
            tokens.append(('op', caractere))
            i += 1
            continue
        if caractere in '(),':
            tokens.append((caractere, caractere))
            i += 1
            continue
        raise ErroEntrada('Caractere não permitido na expressão.')
    if not tokens:
        raise ErroEntrada('Expressão vazia.')
    saida = []
    for indice, token in enumerate(tokens):
        if indice and _multiplicacao_implicita(tokens[indice - 1], token):
            saida.append('*')
        saida.append(token[1])
    normalizada = ''.join(saida)
    if len(normalizada) > LIMITE_TEXTO * 3:
        raise ErroEntrada('Expressão longa demais.')
    return normalizada


def _dividir_equacao(texto):
    if not isinstance(texto, str):
        raise ErroEntrada('A expressão deve ser texto.')
    nivel = 0
    posicao = None
    for i, caractere in enumerate(texto):
        if caractere == '(':
            nivel += 1
        elif caractere == ')':
            nivel -= 1
            if nivel < 0:
                raise ErroEntrada('Parênteses desequilibrados.')
        elif caractere == '=':
            if (i + 1 < len(texto) and texto[i + 1] == '='):
                raise ErroEntrada('Use uma igualdade simples no topo.')
            if i and texto[i - 1] in '<>!=':
                raise ErroEntrada('Use uma igualdade simples no topo.')
            if nivel:
                raise ErroEntrada('A igualdade deve ficar no topo da expressão.')
            if posicao is not None:
                raise ErroEntrada('Use apenas uma igualdade de topo.')
            posicao = i
    if nivel:
        raise ErroEntrada('Parênteses desequilibrados.')
    if posicao is None:
        return None
    esquerda = texto[:posicao].strip()
    direita = texto[posicao + 1:].strip()
    if not esquerda or not direita:
        raise ErroEntrada('Os dois lados da igualdade são obrigatórios.')
    return esquerda, direita


def _avaliar(no, extras=None):
    if isinstance(no, ast.Constant):
        valor = no.value
        if type(valor) is bool:
            raise ErroEntrada('Booleanos não são permitidos.')
        if type(valor) is int:
            if abs(valor) > LIMITE_INTEIRO:
                raise ErroEntrada('Inteiro grande demais.')
            return sp.Integer(valor)
        if type(valor) is float:
            if not math.isfinite(valor):
                raise ErroEntrada('Número inválido.')
            return sp.Rational(str(valor))
        raise ErroEntrada('Constante não permitida.')
    if isinstance(no, ast.Name):
        if not _nome_permitido(no.id):
            raise ErroEntrada('Nome não permitido.')
        if extras and no.id in extras:
            return extras[no.id]
        if no.id == 'pi':
            return sp.pi
        if no.id == 'E':
            return sp.E
        if no.id in FUNCOES:
            raise ErroEntrada('Função usada sem chamada.')
        return sp.Symbol(no.id, real=True)
    if isinstance(no, ast.UnaryOp):
        if isinstance(no.op, ast.UAdd):
            return _avaliar(no.operand, extras)
        if isinstance(no.op, ast.USub):
            return -_avaliar(no.operand, extras)
        raise ErroEntrada('Operação unária não permitida.')
    if isinstance(no, ast.BinOp):
        esquerda = _avaliar(no.left, extras)
        direita = _avaliar(no.right, extras)
        if isinstance(no.op, ast.Add):
            return esquerda + direita
        if isinstance(no.op, ast.Sub):
            return esquerda - direita
        if isinstance(no.op, ast.Mult):
            return esquerda * direita
        if isinstance(no.op, ast.Div):
            return esquerda / direita
        if isinstance(no.op, ast.Pow):
            if direita.is_Number:
                if direita.is_Integer:
                    if abs(int(direita)) > LIMITE_EXPOENTE:
                        raise ErroEntrada('Expoente grande demais.')
                elif direita.is_Rational:
                    if (abs(int(direita.p)) > LIMITE_EXPOENTE
                            or abs(int(direita.q)) > LIMITE_EXPOENTE):
                        raise ErroEntrada('Expoente grande demais.')
            return esquerda ** direita
        raise ErroEntrada('Operação binária não permitida.')
    if isinstance(no, ast.Call):
        if not isinstance(no.func, ast.Name):
            raise ErroEntrada('Chamada não permitida.')
        nome = no.func.id
        if nome not in FUNCOES:
            raise ErroEntrada('Função desconhecida ou não permitida.')
        if no.keywords:
            raise ErroEntrada('Argumentos nomeados não são permitidos.')
        if any(isinstance(arg, ast.Starred) for arg in no.args):
            raise ErroEntrada('Argumentos com * não são permitidos.')
        argumentos = [_avaliar(arg, extras) for arg in no.args]
        if not argumentos:
            raise ErroEntrada('Chamada sem argumentos.')
        if nome == 'factorial' and len(argumentos) == 1:
            if argumentos[0].is_Integer and abs(int(argumentos[0])) > LIMITE_FATORIAL:
                raise ErroEntrada('Fatorial grande demais.')
        try:
            return CHAMADAS[nome](*argumentos)
        except (TypeError, ValueError):
            raise ErroEntrada('Chamada inválida.')
    raise ErroEntrada('Expressão fora da gramática restrita.')


def _ler_expressao(texto, extras=None):
    normalizada = _normalizar(texto)
    try:
        arvore = ast.parse(normalizada, mode='eval')
    except (SyntaxError, ValueError, RecursionError):
        raise ErroEntrada('Sintaxe inválida na expressão.')
    if sum(1 for _ in ast.walk(arvore)) > LIMITE_NOS:
        raise ErroEntrada('Expressão com complexidade excessiva.')
    return _avaliar(arvore.body, extras), normalizada


def _ler_variavel(texto):
    if not isinstance(texto, str):
        raise ErroEntrada('A variável deve ser um nome.')
    texto = texto.strip()
    if not _nome_permitido(texto):
        raise ErroEntrada('Variável inválida.')
    if texto in CONSTANTES or texto in FUNCOES:
        raise ErroEntrada('Variável reservada.')
    return sp.Symbol(texto, real=True)


def _ler_ordem(valor):
    if isinstance(valor, bool):
        raise ErroEntrada('Ordem inválida.')
    if isinstance(valor, int):
        ordem = valor
    elif isinstance(valor, str) and _RE_INTEIRO.fullmatch(valor.strip()):
        ordem = int(valor.strip())
    else:
        raise ErroEntrada('Ordem inválida.')
    if not 1 <= ordem <= LIMITE_ORDEM:
        raise ErroEntrada('Ordem inválida.')
    return ordem


def _ler_ponto(valor):
    if valor is None:
        return sp.S.Zero, '0'
    if isinstance(valor, bool):
        raise ErroEntrada('Ponto inválido.')
    if isinstance(valor, int):
        if abs(valor) > LIMITE_INTEIRO:
            raise ErroEntrada('Inteiro grande demais.')
        return sp.Integer(valor), str(valor)
    if isinstance(valor, float):
        if not math.isfinite(valor):
            raise ErroEntrada('Número inválido.')
        return sp.Rational(str(valor)), str(valor)
    if isinstance(valor, str):
        return _ler_expressao(valor, extras={'oo': sp.oo, 'inf': sp.oo})
    raise ErroEntrada('Ponto inválido.')


def _ler_celula(valor):
    if isinstance(valor, bool):
        raise ErroEntrada('Célula inválida.')
    if isinstance(valor, int):
        if abs(valor) > LIMITE_INTEIRO:
            raise ErroEntrada('Inteiro grande demais.')
        return sp.Integer(valor), str(valor)
    if isinstance(valor, float):
        if not math.isfinite(valor):
            raise ErroEntrada('Número inválido.')
        return sp.Rational(str(valor)), str(valor)
    if isinstance(valor, str):
        return _ler_expressao(valor)
    raise ErroEntrada('Célula inválida.')


def _ler_matriz(valor):
    if not isinstance(valor, list) or not valor:
        raise ErroEntrada('Matriz inválida.')
    if len(valor) > LIMITE_MATRIZ:
        raise ErroEntrada('A matriz deve ter no máximo 4 linhas e 4 colunas.')
    linhas = []
    normalizadas = []
    largura = None
    for linha in valor:
        if not isinstance(linha, list) or not linha:
            raise ErroEntrada('Matriz inválida.')
        if len(linha) > LIMITE_MATRIZ:
            raise ErroEntrada('A matriz deve ter no máximo 4 linhas e 4 colunas.')
        if largura is None:
            largura = len(linha)
        elif len(linha) != largura:
            raise ErroEntrada('A matriz deve ser retangular.')
        celulas = []
        textos = []
        for celula in linha:
            expressao, normalizada = _ler_celula(celula)
            celulas.append(expressao)
            textos.append(normalizada)
        linhas.append(celulas)
        normalizadas.append(textos)
    return sp.Matrix(linhas), normalizadas


def _base(operacao, entrada):
    return {
        'ok': False,
        'operacao': operacao,
        'entrada': entrada,
        'entrada_normalizada': None,
        'entrada_latex': '',
        'formula_latex': '',
        'resultado': '',
        'latex': '',
        'passos': [],
        'erro': None,
        'estado': None,
    }


def _entrada_bruta(pedido):
    if not isinstance(pedido, dict):
        return ''
    if pedido.get('expressao') is not None:
        return str(pedido.get('expressao'))
    if pedido.get('matriz') is not None:
        try:
            return json.dumps(pedido.get('matriz'), ensure_ascii=False)
        except (TypeError, ValueError):
            return ''
    return ''


def _concluir(resposta, normalizada, entrada_latex, formula_latex,
              resultado, latex, passos, estado=None):
    resposta.update({
        'ok': True,
        'entrada_normalizada': normalizada,
        'entrada_latex': entrada_latex,
        'formula_latex': formula_latex,
        'resultado': resultado,
        'latex': latex,
        'passos': list(passos),
        'erro': None,
        'estado': estado,
    })


def _passo_integral(expr, variavel):
    corpo = sp.latex(expr)
    if expr.is_Add:
        corpo = r'\left(' + corpo + r'\right)'
    return r'\int ' + corpo + r'\,d' + sp.latex(variavel)


def _constante_de_integracao(expr):
    usados = expr.free_symbols
    nome = 'C'
    indice = 1
    while sp.Symbol(nome, real=True) in usados:
        nome = 'C' + str(indice)
        indice += 1
    return sp.Symbol(nome, real=True)


def _integrar(resposta, expr, normalizada, variavel):
    entrada_latex = sp.latex(expr)
    formula = _passo_integral(expr, variavel)
    passos = [formula]
    try:
        if expr.is_polynomial(variavel):
            expandida = sp.expand(expr)
            termos = list(sp.Add.make_args(expandida))
            integrais = [sp.integrate(termo, variavel) for termo in termos]
            resultado_sem_c = sp.Add(*integrais)
            if resultado_sem_c.has(sp.Integral):
                raise ErroEntrada('A integral não pôde ser resolvida pelo SymPy.')
            if expandida != expr:
                passos.append('= ' + _passo_integral(expandida, variavel))
            if len(termos) > 1:
                passos.append('= ' + ' + '.join(_passo_integral(termo, variavel)
                                                 for termo in termos))
        else:
            resultado_sem_c = sp.integrate(expr, variavel)
            if resultado_sem_c.has(sp.Integral):
                raise ErroEntrada('A integral não pôde ser resolvida pelo SymPy.')
    except ErroEntrada:
        raise
    except Exception:
        raise ErroEntrada('A integral não pôde ser resolvida pelo SymPy.')
    passos.append('= ' + sp.latex(resultado_sem_c))
    constante = _constante_de_integracao(resultado_sem_c)
    nome_c = sp.sstr(constante)
    if resultado_sem_c == 0:
        resultado_txt = nome_c
        resultado_latex = nome_c
    else:
        resultado_txt = sp.sstr(resultado_sem_c) + ' + ' + nome_c
        resultado_latex = sp.latex(resultado_sem_c) + ' + ' + nome_c
    _concluir(resposta, normalizada, entrada_latex, formula,
              resultado_txt, resultado_latex, passos[:4])


def _derivar(resposta, expr, normalizada, variavel):
    try:
        resultado = sp.simplify(sp.diff(expr, variavel))
    except Exception:
        raise ErroEntrada('Não foi possível derivar a expressão.')
    formula = r'\frac{d}{d' + sp.latex(variavel) + r'}\left(' + sp.latex(expr) + r'\right)'
    _concluir(resposta, normalizada, sp.latex(expr), formula,
              sp.sstr(resultado), sp.latex(resultado), [])


def _limite(resposta, expr, normalizada, variavel, ponto):
    try:
        resultado = sp.limit(expr, variavel, ponto)
    except Exception:
        raise ErroEntrada('Não foi possível calcular o limite.')
    if resultado.has(sp.Limit):
        raise ErroEntrada('Não foi possível calcular o limite.')
    formula = (r'\lim_{' + sp.latex(variavel) + r' \to ' + sp.latex(ponto)
               + r'} ' + sp.latex(expr))
    _concluir(resposta, normalizada, sp.latex(expr), formula,
              sp.sstr(resultado), sp.latex(resultado), [])


def _serie(resposta, expr, normalizada, variavel, ponto, ordem):
    try:
        resultado = sp.series(expr, variavel, ponto, ordem + 1).removeO()
    except Exception:
        raise ErroEntrada('Não foi possível calcular a série.')
    if resultado.has(sp.Order):
        raise ErroEntrada('Não foi possível calcular a série.')
    formula = (sp.latex(expr) + r'\ \text{em torno de } ' + sp.latex(variavel)
               + ' = ' + sp.latex(ponto) + r'\text{, até ordem } ' + str(ordem))
    passos = []
    if ordem <= 5:
        try:
            valores = [sp.simplify(sp.diff(expr, variavel, k).subs(variavel, ponto)) for k in range(ordem + 1)]
        except Exception:
            valores = []
        if valores and all(v.is_finite for v in valores):
            a = sp.latex(ponto)
            base = sp.latex(variavel) if ponto == 0 else r'\left(' + sp.latex(variavel - ponto) + r'\right)'
            passos = [
                'f(' + sp.latex(variavel) + ') = ' + sp.latex(expr),
                r'f(' + sp.latex(variavel) + r') \approx \sum_{k=0}^{' + str(ordem)
                + r'} \frac{f^{(k)}(' + a + r')}{k!}\,' + base + '^{k}',
                r'f^{(k)}(' + a + r') = ' + r',\ '.join(sp.latex(v) for v in valores)
                + r'\quad (k = 0, \dots, ' + str(ordem) + ')',
            ]
    _concluir(resposta, normalizada, sp.latex(expr), formula,
              sp.sstr(resultado), sp.latex(resultado), passos)


def _passos_bhaskara(equacao, simbolo):
    """Passos da fórmula de Bhaskara para equação do segundo grau com coeficientes racionais."""
    if not isinstance(equacao, sp.Eq):
        return []
    try:
        polinomio = sp.Poly(sp.expand(equacao.lhs - equacao.rhs), simbolo)
    except sp.PolynomialError:
        return []
    if polinomio.degree() != 2 or not all(c.is_rational for c in polinomio.all_coeffs()):
        return []
    a, b, c = polinomio.all_coeffs()
    delta = b**2 - 4*a*c

    def par(v):
        return r'\left(' + sp.latex(v) + r'\right)' if v < 0 else sp.latex(v)

    x = sp.latex(simbolo)
    passos = [
        sp.latex(polinomio.as_expr()) + ' = 0',
        r'a = %s,\ b = %s,\ c = %s' % (sp.latex(a), sp.latex(b), sp.latex(c)),
        r'\Delta = b^{2} - 4ac = %s^{2} - 4 \cdot %s \cdot %s = %s' % (par(b), par(a), par(c), sp.latex(delta)),
    ]
    if delta < 0:
        passos.append(r'\Delta < 0 \text{: não há raízes reais}')
        return passos
    passos.append(r'%s = \frac{-b \pm \sqrt{\Delta}}{2a} = \frac{%s \pm \sqrt{%s}}{%s}'
                  % (x, sp.latex(-b), sp.latex(delta), sp.latex(2*a)))
    raizes = [sp.radsimp((-b + s*sp.sqrt(delta)) / (2*a)) for s in (1, -1)]
    passos.append(r'%s_1 = %s,\quad %s_2 = %s' % (x, sp.latex(raizes[0]), x, sp.latex(raizes[1])))
    return passos


def _resolver(resposta, texto, variavel):
    partes = _dividir_equacao(texto)
    if partes:
        esquerda_txt, direita_txt = partes
        esquerda, norm_esquerda = _ler_expressao(esquerda_txt)
        direita, norm_direita = _ler_expressao(direita_txt)
        equacao = sp.Eq(esquerda, direita)
        equacao_visivel = sp.Eq(esquerda, direita, evaluate=False)
        normalizada = norm_esquerda + ' = ' + norm_direita
        entrada_latex = sp.latex(equacao_visivel)
    else:
        expressao, normalizada = _ler_expressao(texto)
        equacao = sp.Eq(expressao, 0)
        equacao_visivel = sp.Eq(expressao, 0, evaluate=False)
        entrada_latex = sp.latex(expressao)
    if equacao == sp.true:
        raise ErroEntrada('A equação é uma identidade.')
    simbolo = _ler_variavel(variavel)
    if simbolo not in equacao.free_symbols and len(equacao.free_symbols) == 1:
        simbolo = next(iter(equacao.free_symbols))
    if simbolo not in equacao.free_symbols and equacao.free_symbols:
        raise ErroEntrada('A variável não aparece na equação.')
    if equacao == sp.false:
        solucoes = []
    else:
        try:
            solucoes = sp.solve(equacao, simbolo)
        except Exception:
            raise ErroEntrada('Não foi possível resolver a equação.')
    if not isinstance(solucoes, list):
        raise ErroEntrada('Não foi possível resolver a equação.')
    if any(s.has(sp.ConditionSet) for s in solucoes if isinstance(s, sp.Basic)):
        raise ErroEntrada('Não foi possível resolver a equação.')
    solucoes = sorted(solucoes, key=sp.default_sort_key)
    formula = sp.latex(equacao_visivel)
    passos, latex = _passos_bhaskara(equacao, simbolo), sp.latex(solucoes)
    if passos and not solucoes:
        latex = r'\text{sem raízes reais}'
    _concluir(resposta, normalizada, entrada_latex, formula,
              '[' + ', '.join(sp.sstr(s) for s in solucoes) + ']',
              latex, passos)


def _conferir(resposta, texto, direita):
    partes = _dividir_equacao(texto)
    if partes:
        if direita is not None:
            raise ErroEntrada("Use '=' ou o lado direito, não ambos.")
        esquerda_txt, direita_txt = partes
    else:
        if direita is None:
            raise ErroEntrada('Informe o lado direito da comparação.')
        esquerda_txt, direita_txt = texto, direita
    esquerda, norm_esquerda = _ler_expressao(esquerda_txt)
    direita_expr, norm_direita = _ler_expressao(direita_txt)
    try:
        diferenca = sp.simplify(esquerda - direita_expr)
    except Exception:
        raise ErroEntrada('Não foi possível comparar as expressões.')
    if diferenca == 0:
        estado = 'equivalente'
    elif not diferenca.free_symbols and diferenca.is_number:
        estado = 'inconsistente'
    else:
        estado = 'nao_verificado'
    equacao = sp.Eq(esquerda, direita_expr, evaluate=False)
    formula = sp.latex(equacao)
    _concluir(resposta, norm_esquerda + ' = ' + norm_direita, formula, formula,
              sp.sstr(diferenca), sp.latex(diferenca), [], estado=estado)


def _determinante(resposta, matriz, normalizada, entrada_latex):
    try:
        valor = matriz.det()
    except Exception:
        raise ErroEntrada('Não foi possível calcular o determinante.')
    _concluir(resposta, normalizada, entrada_latex, entrada_latex,
              sp.sstr(valor), sp.latex(valor), [])


def _autovalores(resposta, matriz, normalizada, entrada_latex):
    try:
        valores = matriz.eigenvals()
    except Exception:
        raise ErroEntrada('Não foi possível calcular os autovalores.')
    if not valores:
        raise ErroEntrada('Não foi possível calcular os autovalores.')
    ordenados = sorted(valores.items(), key=lambda item: sp.default_sort_key(item[0]))
    legivel = '{' + ', '.join(sp.sstr(valor) + ': ' + str(mult)
                             for valor, mult in ordenados) + '}'
    lista = [valor for valor, mult in ordenados for _ in range(mult)]
    lam = sp.Symbol('lambda')
    polinomio = matriz.charpoly(lam).as_expr()
    passos = ['A = ' + entrada_latex, r'\det\left(A - \lambda I\right) = 0',
              sp.latex(polinomio) + ' = 0']
    fatorado = sp.factor(polinomio)
    if fatorado != polinomio:
        passos.append(sp.latex(fatorado) + ' = 0')
    _concluir(resposta, normalizada, entrada_latex, entrada_latex,
              legivel, sp.latex(lista), passos)


def _autovetores(resposta, matriz, normalizada, entrada_latex):
    try:
        grupos = matriz.eigenvects()
    except Exception:
        raise ErroEntrada('Não foi possível calcular os autovetores.')
    if not grupos:
        raise ErroEntrada('Não foi possível calcular os autovetores.')
    grupos = sorted(grupos, key=lambda item: sp.default_sort_key(item[0]))
    descricao = []
    todos = []
    for valor, mult, vetores in grupos:
        colunas = [list(vetor) for vetor in vetores]
        todos.extend(colunas)
        texto_colunas = '[' + ', '.join(
            '[' + ', '.join(sp.sstr(elemento) for elemento in coluna) + ']'
            for coluna in colunas) + ']'
        descricao.append(sp.sstr(valor) + ': ' + texto_colunas)
    resultado = '{' + ', '.join(descricao) + '}'
    _concluir(resposta, normalizada, entrada_latex, entrada_latex,
              resultado, sp.latex(todos), [])


def _avaliar_formula(resposta, texto, valores):
    """latex = fórmula com os números no lugar; formula_latex = fórmula em símbolos."""
    if not isinstance(valores, dict) or not valores or len(valores) > 8:
        raise ErroEntrada('Informe os valores das grandezas.')
    expr, normalizada = _ler_expressao(texto)
    numeros = {}
    for nome, valor in valores.items():
        if not _nome_permitido(nome) or isinstance(valor, bool) or not isinstance(valor, (int, float)):
            raise ErroEntrada('Valor inválido.')
        numeros[sp.Symbol(nome, real=True)] = sp.Rational(str(valor))
    faltam = expr.free_symbols - set(numeros)
    if faltam:
        raise ErroEntrada('Sem valor para: ' + ', '.join(sorted(str(s) for s in faltam)))
    resultado = sp.N(expr.subs(numeros), 12)
    if not (resultado.is_real and resultado.is_finite):
        raise ErroEntrada('O resultado não é um número real finito.')
    gregas = {'lam': r'\lambda', 'mu': r'\mu', 'rho': r'\rho', 'omega': r'\omega'}
    nomes = {s: gregas.get(s.name, s.name) for s in expr.free_symbols}
    trocados = {s: r'%s' % str(valores[s.name]).replace('.', '{,}') for s in expr.free_symbols}
    _concluir(resposta, normalizada, sp.latex(expr, symbol_names=nomes), sp.latex(expr, symbol_names=nomes),
              str(float(resultado)), sp.latex(expr, symbol_names=trocados, mul_symbol='dot'), [])


def _preencher(pedido, resposta):
    operacao = resposta['operacao']
    if operacao in MATRIZES:
        matriz, normalizada = _ler_matriz(pedido.get('matriz'))
        if matriz.rows != matriz.cols:
            raise ErroEntrada('A matriz deve ser quadrada.')
        normalizada = json.dumps(normalizada, ensure_ascii=False)
        entrada_latex = sp.latex(matriz)
        if operacao == 'determinante':
            _determinante(resposta, matriz, normalizada, entrada_latex)
        elif operacao == 'autovalores':
            _autovalores(resposta, matriz, normalizada, entrada_latex)
        else:
            _autovetores(resposta, matriz, normalizada, entrada_latex)
        return
    if operacao == 'avaliar':
        _avaliar_formula(resposta, pedido.get('expressao'), pedido.get('matriz'))
        return
    if operacao == 'conferir':
        _conferir(resposta, pedido.get('expressao'), pedido.get('direita'))
        return
    if operacao == 'resolver':
        texto = pedido.get('expressao')
        if not isinstance(texto, str):
            raise ErroEntrada('A expressão deve ser texto.')
        _resolver(resposta, texto, pedido.get('variavel', 'x'))
        return
    expressao = pedido.get('expressao')
    if not isinstance(expressao, str):
        raise ErroEntrada('A expressão deve ser texto.')
    expr, normalizada = _ler_expressao(expressao)
    entrada_latex = sp.latex(expr)
    if operacao == 'simplificar':
        try:
            resultado = sp.simplify(expr)
        except Exception:
            raise ErroEntrada('Não foi possível simplificar a expressão.')
        _concluir(resposta, normalizada, entrada_latex, entrada_latex,
                  sp.sstr(resultado), sp.latex(resultado), [])
    elif operacao == 'expandir':
        try:
            resultado = sp.expand(expr)
        except Exception:
            raise ErroEntrada('Não foi possível expandir a expressão.')
        _concluir(resposta, normalizada, entrada_latex, entrada_latex,
                  sp.sstr(resultado), sp.latex(resultado), [])
    elif operacao == 'fatorar':
        try:
            resultado = sp.factor(expr)
        except Exception:
            raise ErroEntrada('Não foi possível fatorar a expressão.')
        _concluir(resposta, normalizada, entrada_latex, entrada_latex,
                  sp.sstr(resultado), sp.latex(resultado), [])
    elif operacao == 'derivar':
        variavel = _ler_variavel(pedido.get('variavel', 'x'))
        _derivar(resposta, expr, normalizada, variavel)
    elif operacao == 'integrar':
        variavel = _ler_variavel(pedido.get('variavel', 'x'))
        _integrar(resposta, expr, normalizada, variavel)
    elif operacao == 'limite':
        variavel = _ler_variavel(pedido.get('variavel', 'x'))
        ponto, _ = _ler_ponto(pedido.get('ponto', '0'))
        _limite(resposta, expr, normalizada, variavel, ponto)
    elif operacao == 'serie':
        variavel = _ler_variavel(pedido.get('variavel', 'x'))
        ponto, _ = _ler_ponto(pedido.get('ponto', '0'))
        ordem = _ler_ordem(pedido.get('ordem', 5))
        _serie(resposta, expr, normalizada, variavel, ponto, ordem)
    else:
        raise ErroEntrada('Operação desconhecida.')


def executar(pedido):
    operacao = pedido.get('operacao') if isinstance(pedido, dict) else None
    entrada = _entrada_bruta(pedido)
    resposta = _base(operacao, entrada)
    if sp is None:
        resposta['erro'] = 'SymPy local indisponível.'
        return resposta
    if not isinstance(pedido, dict):
        resposta['erro'] = 'Pedido inválido.'
        return resposta
    if not isinstance(operacao, str) or operacao not in OPERACOES:
        resposta['erro'] = 'Operação desconhecida.'
        return resposta
    try:
        _preencher(pedido, resposta)
    except ErroEntrada as falha:
        resposta.update({'ok': False, 'resultado': '', 'latex': '',
                         'passos': [], 'estado': None, 'erro': str(falha)})
    except Exception:
        resposta.update({'ok': False, 'resultado': '', 'latex': '',
                         'passos': [], 'estado': None,
                         'erro': 'Não foi possível concluir a operação.'})
    return resposta


def _responder(bruto):
    try:
        pedido = json.loads(bruto) if bruto.strip() else None
        resposta = executar(pedido)
    except Exception:
        resposta = _base(None, '')
        resposta['erro'] = 'Pedido inválido.'
    sys.stdout.write(json.dumps(resposta, ensure_ascii=False))
    sys.stdout.write('\n')
    sys.stdout.flush()


def main():
    sys.stdin.reconfigure(encoding='utf-8')
    sys.stdout.reconfigure(encoding='utf-8')
    if '--persistente' not in sys.argv[1:]:
        _responder(sys.stdin.read())
        return
    # Um pedido por linha até o harness fechar a entrada.
    for linha in sys.stdin:
        _responder(linha)
        if sp is not None:
            sp.core.cache.clear_cache()


if sp is not None:
    CHAMADAS = {
        'sin': sp.sin, 'cos': sp.cos, 'tan': sp.tan, 'cot': sp.cot,
        'sec': sp.sec, 'csc': sp.csc, 'asin': sp.asin, 'acos': sp.acos,
        'atan': sp.atan, 'sinh': sp.sinh, 'cosh': sp.cosh, 'tanh': sp.tanh,
        'exp': sp.exp, 'log': sp.log, 'ln': sp.log, 'sqrt': sp.sqrt,
        'Abs': sp.Abs, 'factorial': sp.factorial,
    }
else:
    CHAMADAS = {}


if __name__ == '__main__':
    main()
