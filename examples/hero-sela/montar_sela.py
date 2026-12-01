#!/usr/bin/env python3
"""Gera `deck.ndjson` do slide de exemplo do hero da homepage: superfície de sela girando.

    python3 montar_sela.py > proposta.ndjson
    python3 nuwell.py conferir --arquivo proposta.ndjson && cp proposta.ndjson deck.ndjson
"""
import json

registros = [
    {"f": "nuwell/deck/1", "v": 3, "t": "Superfícies de sela",
     "m": {"autor": "Equipe Nuwell", "idioma": "pt-BR"}, "sw": 1920, "sh": 1080},
    {"i": "s0000001", "T": "slide",
     "d": {"categoria": "ANÁLISE · SUPERFÍCIES", "rodape": "nuwell"},
     "g": {"base": "columns", "colunas": [1, 1.4], "linhas": [0.22, 1, 0.3],
           "areas": [["titulo", "titulo"], ["eq-sela", "figura-sela"], ["nota", "figura-sela"]]}},
    {"i": "titulo", "T": "titulo", "d": {"semSubtitulo": True, "titulo": "Superfícies de sela"}},
    {"i": "eq-sela", "T": "equacao", "d": {"latex": "z = x^{2} - y^{2}"}},
    {"i": "nota", "T": "texto", "d": {"texto": "Curvatura oposta em cada eixo"}},
    {"i": "figura-sela", "T": "equacao",
     "d": {"latex": "z = x^{2} - y^{2}",
           "grafico": {"ativo": True, "familia": "surface_3d", "eixos": True,
                       "opcoes": {"autoRotate": True, "autoRotateSpeed": "normal",
                                  "cameraView": "isometric", "visualStyle": "editorial"}}}},
]
for r in registros:
    print(json.dumps(r, ensure_ascii=False, separators=(",", ":")))
