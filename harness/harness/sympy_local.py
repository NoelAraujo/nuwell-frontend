"""Ponte local e restrita para contas exatas com SymPy no harness.

O SymPy não é importado neste módulo: os cálculos rodam em um worker Python
separado, sem rede, que fica vivo entre pedidos para não recarregar a biblioteca.
Se um pedido passar do limite ou o processo morrer, ele é encerrado e outro sobe
no pedido seguinte. As rodas locais ficam em public/sympy-verificacao e são
carregadas pelo próprio worker.
"""
import atexit
import json
import queue
import subprocess
import sys
import threading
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


_trava = threading.Lock()
_processo = None
_respostas = None


def _ler_respostas(saida, fila):
    try:
        for linha in saida:
            fila.put(linha)
    except (OSError, ValueError):
        pass
    finally:
        fila.put(None)


def _iniciar():
    global _processo, _respostas
    _processo = subprocess.Popen(
        [sys.executable, str(_WORKER), '--persistente'],
        stdin=subprocess.PIPE,
        stdout=subprocess.PIPE,
        stderr=subprocess.DEVNULL,
        text=True,
        encoding='utf-8',
    )
    _respostas = queue.Queue()
    threading.Thread(target=_ler_respostas, args=(_processo.stdout, _respostas), daemon=True).start()


def encerrar():
    """Mata o worker atual, se houver. O próximo cálculo sobe outro."""
    global _processo, _respostas
    processo, _processo, _respostas = _processo, None, None
    if processo is None:
        return
    processo.kill()
    processo.wait()
    for canal in (processo.stdin, processo.stdout):
        try:
            canal.close()
        except (OSError, ValueError):
            pass


atexit.register(encerrar)


def _pedir(texto):
    """Envia um pedido ao worker e devolve a linha de resposta, ou None se ele morreu."""
    with _trava:
        # Um worker já usado pode ter morrido por fora: nesse caso, tenta uma vez num novo.
        for _ in range(2):
            reaproveitado = _processo is not None
            if not reaproveitado:
                _iniciar()
            try:
                try:
                    _processo.stdin.write(texto + '\n')
                    _processo.stdin.flush()
                    linha = _respostas.get(timeout=LIMITE_SEGUNDOS)
                except queue.Empty:
                    raise subprocess.TimeoutExpired('sympy_worker', LIMITE_SEGUNDOS)
                except OSError:
                    linha = None
            except BaseException:
                # Sem isto, a resposta atrasada seria lida pelo pedido seguinte.
                encerrar()
                raise
            if linha is not None:
                return linha
            encerrar()
            if not reaproveitado:
                break
        return None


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
        linha = _pedir(texto)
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
    if linha is None:
        resposta = _base(operacao, entrada)
        resposta['erro'] = 'O worker SymPy falhou.'
        return resposta
    try:
        dados = json.loads(linha)
    except (json.JSONDecodeError, TypeError):
        encerrar()
        resposta = _base(operacao, entrada)
        resposta['erro'] = 'O worker SymPy devolveu uma resposta inválida.'
        return resposta
    return _normalizar_resposta(dados, operacao, entrada)
