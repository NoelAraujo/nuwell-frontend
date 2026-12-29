#!/usr/bin/env python3
"""Gera os assets compactados de src/assets a partir de assets-originais/.

    python3 -m venv .venv-assets && .venv-assets/bin/pip install fonttools brotli Pillow
    .venv-assets/bin/python scripts/build/compactar-assets.py

Fontes: cada OTF vira dois WOFF2, um com o latim (todo o texto em português) e outro
com o resto dos glifos. O CSS gerado (src/styles/fonts.css) declara `unicode-range`,
então o navegador só baixa o segundo arquivo se a página usar um desses caracteres.
Imagens: JPEG/PNG viram WebP na mesma resolução.
"""
from pathlib import Path

from fontTools import subset
from fontTools.ttLib import TTFont
from PIL import Image

ROOT = Path(__file__).resolve().parents[2]
ORIGINALS = ROOT / 'assets-originais'
FONTS_OUT = ROOT / 'src/assets/fonts'
IMAGES_OUT = ROOT / 'src/assets/img'
FONTS_CSS = ROOT / 'src/styles/fonts.css'

# Latim básico + Latin-1 (acentos do português) + pontuação tipográfica, euro, setas, sinal de menos.
LATIN = ('U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,'
         'U+2000-206F,U+20AC,U+2122,U+2190-2193,U+2212,U+2215,U+FEFF,U+FFFD')
FACES = [('texgyreheros-regular.otf', 'heros-regular', 400), ('texgyreheros-bold.otf', 'heros-bold', 700)]
WEBP_QUALITY = 80


def as_ranges(codepoints):
    """{65, 66, 67, 90} -> 'U+41-43,U+5A'"""
    points, ranges = sorted(codepoints), []
    start = previous = points[0]
    for point in points[1:] + [None]:
        if point is not None and point == previous + 1:
            previous = point
            continue
        ranges.append(f'U+{start:X}' if start == previous else f'U+{start:X}-{previous:X}')
        if point is not None:
            start = previous = point
    return ','.join(ranges)


def write_subset(source, unicodes, target):
    options = subset.Options()
    options.flavor = 'woff2'
    options.layout_features = ['*']
    options.name_IDs = ['*']
    options.notdef_outline = True
    font = TTFont(source)
    subsetter = subset.Subsetter(options)
    subsetter.populate(unicodes=unicodes)
    subsetter.subset(font)
    font.flavor = 'woff2'
    font.save(target)
    return set(font.getBestCmap())


def fonts():
    FONTS_OUT.mkdir(parents=True, exist_ok=True)
    latin = set(subset.parse_unicodes(LATIN))
    rules = ['/* Gerado por scripts/build/compactar-assets.py — não edite à mão. */']
    for source_name, base, weight in FACES:
        source = ORIGINALS / 'fonts' / source_name
        cmap = set(TTFont(source).getBestCmap())
        for part, unicodes in (('latin', cmap & latin), ('ext', cmap - latin)):
            target = FONTS_OUT / f'{base}-{part}.woff2'
            covered = write_subset(source, unicodes, target)
            rules.append(
                f"@font-face{{font-family:Heros;src:url('../assets/fonts/{target.name}') format('woff2');"
                f"font-weight:{weight};font-display:swap;unicode-range:{as_ranges(covered)}}}")
            print(f'{target.relative_to(ROOT)}: {target.stat().st_size // 1024} KB ({len(covered)} glifos)')
    FONTS_CSS.write_text('\n'.join(rules) + '\n')
    print(f'{FONTS_CSS.relative_to(ROOT)} atualizado')


def images():
    IMAGES_OUT.mkdir(parents=True, exist_ok=True)
    for source in sorted((ORIGINALS / 'img').glob('*')):
        if source.suffix.lower() not in {'.jpg', '.jpeg', '.png'}:
            continue
        target = IMAGES_OUT / f'{source.stem}.webp'
        Image.open(source).save(target, 'WEBP', quality=WEBP_QUALITY, method=6)
        print(f'{target.relative_to(ROOT)}: {source.stat().st_size // 1024} KB -> {target.stat().st_size // 1024} KB')


if __name__ == '__main__':
    fonts()
    images()
