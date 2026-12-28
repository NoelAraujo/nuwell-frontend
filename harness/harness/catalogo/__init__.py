"""Catálogo de todas as opções do Nuwell: um arquivo por área, cada um com uma lista OPCOES."""
import importlib
import pkgutil

OPCOES = []
for _m in sorted(pkgutil.iter_modules(__path__), key=lambda m: m.name):
    if _m.name.startswith('_'):
        continue
    OPCOES += [dict(o, area=_m.name) for o in importlib.import_module('.' + _m.name, __name__).OPCOES]
