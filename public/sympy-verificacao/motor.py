"""Conferência algébrica restrita executada dentro do Pyodide.

Nunca avalia texto Python arbitrário: a entrada passa por ast.parse e por uma
whitelist de nós. O resultado é sempre JSON com estado e motivo.
"""
import ast
import json
import sympy as sp

LIMITE_NOS = 100
LIMITE_TEXTO = 400
LIMITE_INTEIRO = 10 ** 12
LIMITE_EXPOENTE = 8
LIMITE_GRAU = 12
LIMITE_VARIAVEIS = 10
LIMITE_OPERACOES = 400


class NaoSuportado(Exception):
    pass


def _inteiro(no):
    if isinstance(no, ast.Constant) and type(no.value) is int:
        if abs(no.value) > LIMITE_INTEIRO:
            raise NaoSuportado('inteiro')
        return sp.Integer(no.value)
    raise NaoSuportado('constante')


def _grau(expr):
    if expr.is_Number:
        return 0
    if expr.is_Symbol:
        return 1
    if expr.is_Pow:
        base, expoente = expr.as_base_exp()
        if expoente.is_Integer:
            return int(expoente) * _grau(base)
        return 999
    if expr.is_Mul:
        return sum((_grau(parte) for parte in expr.args), 0)
    if expr.is_Add:
        return max((_grau(parte) for parte in expr.args), default=0)
    return 999


def _nome_valido(nome):
    if not nome or len(nome) > 24 or not nome.isascii():
        return False
    if not nome[0].isalpha():
        return False
    return all(c.isalnum() or c == '_' for c in nome)


def ler_expressao(texto):
    if not isinstance(texto, str) or not texto or len(texto) > LIMITE_TEXTO:
        raise NaoSuportado('texto')
    try:
        arvore = ast.parse(texto, mode='eval')
    except Exception:
        raise NaoSuportado('sintaxe')
    if sum(1 for _ in ast.walk(arvore)) > LIMITE_NOS:
        raise NaoSuportado('complexidade')

    def ler(no):
        if isinstance(no, ast.Constant):
            return _inteiro(no)
        if isinstance(no, ast.Name):
            if not _nome_valido(no.id):
                raise NaoSuportado('nome')
            return sp.Symbol(no.id, real=True)
        if isinstance(no, ast.UnaryOp) and isinstance(no.op, (ast.USub, ast.UAdd)):
            valor = ler(no.operand)
            return -valor if isinstance(no.op, ast.USub) else valor
        if isinstance(no, ast.BinOp):
            esquerda = ler(no.left)
            direita = ler(no.right)
            if isinstance(no.op, ast.Add):
                return esquerda + direita
            if isinstance(no.op, ast.Sub):
                return esquerda - direita
            if isinstance(no.op, ast.Mult):
                return esquerda * direita
            if isinstance(no.op, ast.Div):
                if not direita.is_Number or direita == 0:
                    raise NaoSuportado('divisao')
                return esquerda / direita
            if isinstance(no.op, ast.Pow):
                if not direita.is_Integer:
                    raise NaoSuportado('expoente')
                expoente = int(direita)
                if expoente < 1 or expoente > LIMITE_EXPOENTE:
                    raise NaoSuportado('expoente')
                return esquerda ** expoente
            raise NaoSuportado('operacao')
        raise NaoSuportado('sintaxe')

    return ler(arvore.body)


def _motivo(erro):
    if isinstance(erro, NaoSuportado):
        return 'fora-da-gramatica'
    return 'inconclusivo'


def conferir_um(a_texto, b_texto):
    try:
        a = ler_expressao(a_texto)
        b = ler_expressao(b_texto)
        simbolos = a.free_symbols | b.free_symbols
        if len(simbolos) > LIMITE_VARIAVEIS:
            raise NaoSuportado('variaveis')
        if _grau(a) > LIMITE_GRAU or _grau(b) > LIMITE_GRAU:
            raise NaoSuportado('grau')
        diferenca = sp.expand(a - b)
        if sp.count_ops(diferenca) > LIMITE_OPERACOES:
            raise NaoSuportado('complexidade')
        if diferenca == 0:
            return json.dumps({'estado': 'equivalente'})
        if diferenca.is_number and diferenca.is_zero is False:
            return json.dumps({'estado': 'inconsistente'})
        return json.dumps({'estado': 'não verificado', 'motivo': 'inconclusivo'})
    except Exception as erro:
        return json.dumps({'estado': 'não verificado', 'motivo': _motivo(erro)})
