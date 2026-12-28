"""Recursos do site em módulos separados. Cada arquivo desta pasta que não começa com "_" declara:

FERRAMENTAS  lista no formato do Ollama (use `estilos.funcao`); nomes únicos em todo o harness.
PALAVRAS     expressão regular: só quando o pedido casa (ou o slide já tem um bloco de TIPOS) as
             ferramentas vão ao modelo, para a lista continuar curta para modelos pequenos.
TIPOS        tipos de bloco que o módulo atende.
executar(projeto, nome, args) -> str   resultado para o modelo; ValueError = o modelo corrige.
atalho(frase, tipos_presentes)       opcional: (ferramenta, args) para um pedido sem ambiguidade, sem modelo.

Mudanças passam por `Projeto.executar`, que valida o deck e desfaz tudo se algo ficar inválido.
"""

import importlib
import pkgutil
import re

MODULOS = [importlib.import_module('%s.%s' % (__name__, m.name))
           for m in pkgutil.iter_modules(__path__) if not m.name.startswith('_')]
FERRAMENTAS = [f for m in MODULOS for f in m.FERRAMENTAS]
DONO = {f['function']['name']: m for m in MODULOS for f in m.FERRAMENTAS}


def pertinentes(pedido, tipos_presentes):
    return [f for m in MODULOS
            if set(m.TIPOS) & set(tipos_presentes) or re.search(m.PALAVRAS, pedido or '', re.I)
            for f in m.FERRAMENTAS]


def atalho(frase, tipos_presentes):
    for m in MODULOS:
        achado = getattr(m, 'atalho', lambda *_: None)(frase, tipos_presentes)
        if achado:
            return achado
    return None
