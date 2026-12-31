"""Ponte local e restrita para contas exatas com SymPy no harness.

O SymPy não é importado neste módulo: cada cálculo roda em um worker Python
separado, com timeout e sem rede. As rodas locais ficam em
public/sympy-verificacao e são carregadas pelo próprio worker.
"""
import json
import subprocess
import sys
from pathlib import Path

LIMITE_SEGUNDOS = 20
_WORKER = Path(__file__).with_name('sympy_worker.py')
_TEXTOS = ('operacao', 'entrada', 'entrada_latex', 'formula_latex',
           'resultado', 'latex')


def _entrada_inicial(expressao, matriz):
    if expressao is not None:
        return expressao if isinstance(expressao, str) else str(expressao)
    if matriz is not None:
        try:
            return json.dumps(matriz, ensure_ascii=False)
        except (TypeError, ValueError):
            return ''
    return ''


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


def _normalizar_resposta(dados, operacao, entrada):
    resposta = _base(operacao, entrada)
    if not isinstance(dados, dict):
        resposta['erro'] = 'O worker SymPy devolveu uma resposta inválida.'
        return resposta
    for campo in ('ok', 'operacao', 'entrada', 'entrada_normalizada',
                  'entrada_latex', 'formula_latex', 'resultado', 'latex',
                  'passos', 'erro', 'estado'):
        if campo in dados:
            resposta[campo] = dados[campo]
    if not isinstance(resposta['ok'], bool):
        resposta['ok'] = False
    for campo in _TEXTOS:
        if not isinstance(resposta[campo], str):
            resposta[campo] = '' if resposta[campo] is None else str(resposta[campo])
    for campo in ('entrada_normalizada', 'erro', 'estado'):
        if resposta[campo] is not None and not isinstance(resposta[campo], str):
            resposta[campo] = str(resposta[campo])
    if not isinstance(resposta['passos'], list):
        resposta['passos'] = []
    else:
        resposta['passos'] = [passo if isinstance(passo, str) else str(passo)
                              for passo in resposta['passos']]
    if not resposta['operacao']:
        resposta['operacao'] = operacao
    if resposta['ok']:
        resposta['erro'] = None
    elif not resposta['erro']:
        resposta['erro'] = 'Não foi possível concluir a operação.'
    return resposta


def calcular(operacao, expressao=None, matriz=None, variavel='x', ordem=5,
             ponto='0', direita=None):
    """Calcula uma operação restrita e devolve o dicionário JSON do worker."""
    entrada = _entrada_inicial(expressao, matriz)
    pedido = {
        'operacao': operacao,
        'expressao': expressao,
        'matriz': matriz,
        'variavel': variavel,
        'ordem': ordem,
        'ponto': ponto,
        'direita': direita,
    }
    try:
        texto = json.dumps(pedido, ensure_ascii=False)
    except (TypeError, ValueError):
        resposta = _base(operacao, entrada)
        resposta['erro'] = 'A entrada não pôde ser serializada.'
        return resposta
    try:
        processo = subprocess.run(
            [sys.executable, str(_WORKER)],
            input=texto,
            capture_output=True,
            text=True,
            encoding='utf-8',
            timeout=LIMITE_SEGUNDOS,
            check=False,
        )
    except subprocess.TimeoutExpired:
        resposta = _base(operacao, entrada)
        resposta['erro'] = f'O cálculo excedeu o limite de {LIMITE_SEGUNDOS} segundos.'
        return resposta
    except OSError:
        resposta = _base(operacao, entrada)
        resposta['erro'] = 'Não foi possível executar o worker SymPy.'
        return resposta
    except ValueError:
        resposta = _base(operacao, entrada)
        resposta['erro'] = 'Não foi possível preparar a execução do worker SymPy.'
        return resposta
    if processo.returncode != 0:
        resposta = _base(operacao, entrada)
        resposta['erro'] = 'O worker SymPy falhou.'
        return resposta
    try:
        dados = json.loads(processo.stdout)
    except (json.JSONDecodeError, TypeError):
        resposta = _base(operacao, entrada)
        resposta['erro'] = 'O worker SymPy devolveu uma resposta inválida.'
        return resposta
    return _normalizar_resposta(dados, operacao, entrada)
