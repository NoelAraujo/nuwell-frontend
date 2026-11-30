#!/usr/bin/env python3
"""Converte snapshots de títulos do editor em NDJSON e restaura esses snapshots.

Sem dependências externas. Python 3.10 ou posterior.

    python3 titulo_ndjson.py encode editor.json -o titulo.ndjson
    python3 titulo_ndjson.py decode titulo.ndjson -o editor.json
    python3 titulo_ndjson.py check titulo.ndjson

API: editor_to_ndjson(bloco_ou_documento), ndjson_to_editor(texto).
O decoder retorna {"blocks": [...]}, com os valores padrão do editor.

O formato nuwell/title-state/1 preserva as edições do laboratório; não é um
deck completo nem substitui o schema de produção nuwell/deck/1 v2.
"""
from __future__ import annotations

import argparse
import heapq
import json
import math
import os
import re
import sys
import tempfile
from pathlib import Path
from typing import Any

HEADER = {"f": "nuwell/title-state/1", "v": 1}
DEFAULTS = {
    "titleColor": "", "subtitleColor": "", "background": "", "bgAlpha": 100,
    "align": "left", "vertical": "center", "gap": 1.2, "padding": 32,
    "lineHeight": 1.08, "subtitleLineHeight": 1.5, "balanced": False,
    "opacity": 100, "radius": 0, "border": False, "accentColor": "#256779",
    "highlightColor": "#eee5d2",
}
STYLE_KEYS = tuple(DEFAULTS)
FONT_IDS = {"", "inter", "roboto", "open-sans", "montserrat", "lato", "lora", "merriweather", "playfair-display"}
COLOR = re.compile(r"^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$")


class CodecError(ValueError):
    pass


def _fail(where: str, message: str) -> None:
    raise CodecError(f"{where}: {message}")


def _object(pairs: list[tuple[str, Any]]) -> dict[str, Any]:
    result = {}
    for key, value in pairs:
        if key in result:
            raise CodecError(f"chave JSON duplicada: {key}")
        result[key] = value
    return result


def _constant(value: str) -> None:
    raise CodecError(f"constante JSON inválida: {value}")


def _json_load(text: str) -> Any:
    try:
        value = json.loads(text, object_pairs_hook=_object, parse_constant=_constant)
    except (ValueError, UnicodeError, RecursionError) as exc:
        raise CodecError(f"JSON inválido: {exc}") from exc
    _check_unicode(value, "JSON")
    return value


def _check_unicode(value: Any, where: str, depth: int = 0) -> None:
    if depth > 64:
        _fail(where, "estrutura excede 64 níveis de profundidade")
    if isinstance(value, str):
        try:
            value.encode("utf-8", "strict")
        except UnicodeEncodeError as exc:
            _fail(where, "Unicode contém surrogate isolado")
    elif isinstance(value, list):
        for item in value:
            _check_unicode(item, where, depth + 1)
    elif isinstance(value, dict):
        for key, item in value.items():
            if not isinstance(key, str):
                _fail(where, "chaves de objeto devem ser texto")
            _check_unicode(key, where, depth + 1)
            _check_unicode(item, where, depth + 1)
    elif isinstance(value, float) and not math.isfinite(value):
        _fail(where, "número deve ser finito")


def _canonical(value: Any) -> str:
    def clean(item: Any) -> Any:
        if isinstance(item, float) and math.isfinite(item) and item.is_integer():
            return int(item)
        if isinstance(item, list):
            return [clean(v) for v in item]
        if isinstance(item, dict):
            return {k: clean(v) for k, v in item.items()}
        return item
    value = clean(value)
    # JS sort comparator compares UTF-16 code units.
    def utf16_key(key: str) -> bytes:
        return key.encode("utf-16-be", "surrogatepass")
    def dump(item: Any) -> str:
        if isinstance(item, dict):
            return "{" + ",".join(json.dumps(k, ensure_ascii=False) + ":" + dump(item[k]) for k in sorted(item, key=utf16_key)) + "}"
        if isinstance(item, list):
            return "[" + ",".join(dump(v) for v in item) + "]"
        return json.dumps(item, ensure_ascii=False, allow_nan=False, separators=(",", ":"))
    return dump(value)


def _norm_color(value: str, where: str) -> str:
    match = COLOR.fullmatch(value)
    if not match:
        _fail(where, "esperada cor #rgb ou #rrggbb")
    raw = match.group(1).lower()
    if len(raw) == 3:
        raw = "".join(ch * 2 for ch in raw)
    return "#" + raw


def _valid_style(key: str, value: Any, where: str) -> Any:
    if key in ("titleColor", "subtitleColor", "background", "accentColor", "highlightColor"):
        if not isinstance(value, str):
            _fail(where, f"{key} deve ser texto")
        if key in ("accentColor", "highlightColor") and not value:
            _fail(where, f"{key} não pode ser vazia")
        return _norm_color(value, where) if value else ""
    if key in ("align", "vertical"):
        choices = {"align": {"left", "center", "right", "justify"}, "vertical": {"start", "center", "end"}}[key]
        if not isinstance(value, str) or value not in choices:
            _fail(where, f"{key} inválido")
        return value
    if key in ("balanced", "border"):
        if type(value) is not bool:
            _fail(where, f"{key} deve ser booleano")
        return value
    bounds = {"bgAlpha": (0, 100), "gap": (0, 2), "padding": (0, 80), "lineHeight": (1, 1.6), "subtitleLineHeight": (1.1, 2), "opacity": (30, 100), "radius": (0, 32)}
    lo, hi = bounds[key]
    if type(value) not in (int, float) or not lo <= value <= hi:
        _fail(where, f"{key} fora do intervalo [{lo}, {hi}]")
    return value


def _utf16_offsets(text: str) -> tuple[list[int], dict[int, int]]:
    offsets = [0]
    for char in text:
        offsets.append(offsets[-1] + (2 if ord(char) > 0xFFFF else 1))
    return offsets, {offset: idx for idx, offset in enumerate(offsets)}


def _get_rich(block: dict[str, Any], field: str, where: str) -> tuple[str, list[dict[str, Any]]]:
    text = block[field]
    if not isinstance(text, str):
        _fail(where, f"{field} precisa ser texto")
    raw_marks = block.get("marks", {})
    if not isinstance(raw_marks, dict) or set(raw_marks) - {"title", "subtitle"}:
        _fail(where, "marks contém estrutura desconhecida")
    marks = raw_marks.get(field, [])
    if not isinstance(marks, list):
        _fail(where, f"marks.{field} deve ser uma lista")
    offsets, reverse_offsets = _utf16_offsets(text)
    total = offsets[-1]
    result = []
    allowed = {"start", "end", "bold", "color", "accent", "highlight", "font", "superscript", "subscript"}
    for n, mark in enumerate(marks):
        loc = f"{where}.marks.{field}[{n}]"
        if not isinstance(mark, dict) or set(mark) - allowed or not {"start", "end"} <= set(mark):
            _fail(loc, "marca inválida ou com campos desconhecidos")
        start, end = mark["start"], mark["end"]
        if type(start) is not int or type(end) is not int or start < 0 or end <= start or end > total:
            _fail(loc, "intervalo UTF-16 inválido")
        if start not in reverse_offsets or end not in reverse_offsets:
            _fail(loc, "intervalo corta um par surrogate")
        attrs = {k: v for k, v in mark.items() if k not in ("start", "end")}
        if "bold" in attrs and type(attrs["bold"]) is not bool: _fail(loc, "bold deve ser booleano")
        if "color" in attrs:
            if not isinstance(attrs["color"], str): _fail(loc, "color deve ser texto")
            attrs["color"] = _norm_color(attrs["color"], loc)
        if "accent" in attrs and type(attrs["accent"]) is not bool: _fail(loc, "accent deve ser booleano")
        if attrs.get("color") and attrs.get("accent") is True: _fail(loc, "color e accent são mutuamente exclusivos")
        if "highlight" in attrs:
            if type(attrs["highlight"]) is bool:
                pass
            elif isinstance(attrs["highlight"], str): attrs["highlight"] = _norm_color(attrs["highlight"], loc)
            else: _fail(loc, "highlight deve ser true ou uma cor")
        if "font" in attrs and (not isinstance(attrs["font"], str) or attrs["font"] not in FONT_IDS): _fail(loc, "font ID desconhecido")
        for key in ("superscript", "subscript"):
            if key in attrs and type(attrs[key]) is not bool: _fail(loc, f"{key} deve ser booleano")
        if attrs.get("superscript") is True and attrs.get("subscript") is True: _fail(loc, "script ambíguo")
        # Resets must survive until overlapping intervals are composed. A later
        # bold:false/font:"" overrides an earlier bold:true/font:"lora".
        # Redundant values are removed only from the resulting effective runs.
        # runsFor e String.slice usam offsets UTF-16; Python fatia por code point.
        result.append({"start": reverse_offsets[start], "end": reverse_offsets[end], **attrs})
    return text, result


def _runs_to_rich(text: str, marks: list[dict[str, Any]]) -> Any:
    if not marks or not text:
        return text
    points = {0, len(text)}
    for mark in marks:
        points.add(mark["start"]); points.add(mark["end"])
    ordered = sorted(points)
    chunks = []
    # Sweep intervals once; heaps retain the last active mark for each
    # attribute, including false/empty resets. Avoid rescanning all marks
    # at every boundary (quadratic for many overlapping selections).
    pending = sorted(enumerate(marks), key=lambda pair: pair[1]["start"])
    cursor = 0
    active = {}
    for start, end in zip(ordered, ordered[1:]):
        while cursor < len(pending) and pending[cursor][1]["start"] <= start:
            index, mark = pending[cursor]
            for key, val in mark.items():
                if key not in ("start", "end"):
                    heapq.heappush(active.setdefault(key, []), (-index, mark["end"], val))
            cursor += 1
        attrs = {}
        for key, heap in active.items():
            while heap and heap[0][1] <= start:
                heapq.heappop(heap)
            if heap:
                attrs[key] = heap[0][2]
        if attrs.get("color") and attrs.get("accent") is True: attrs.pop("accent", None)
        if attrs.get("superscript") is True and attrs.get("subscript") is True:
            _fail("marks", "script efetivo ambíguo")
        chunk_text = text[start:end]
        chunk_attrs = {}
        for key in ("bold", "color", "accent", "highlight", "font"):
            if key in attrs and attrs[key] is not False and attrs[key] != "": chunk_attrs[key] = attrs[key]
        if attrs.get("superscript") is True: chunk_attrs["script"] = "super"
        elif attrs.get("subscript") is True: chunk_attrs["script"] = "sub"
        if chunks and chunks[-1][1] == chunk_attrs:
            chunks[-1][0] += chunk_text
        else:
            chunks.append([chunk_text, chunk_attrs])
    if all(not attrs for _, attrs in chunks):
        return text
    return [text if not attrs else {"t": text, "a": attrs} for text, attrs in chunks]


def _rich_to_model(value: Any, where: str) -> tuple[str, list[dict[str, Any]]]:
    if isinstance(value, str):
        _check_unicode(value, where)
        return value, []
    if not isinstance(value, list): _fail(where, "rich field deve ser texto ou array de runs")
    text = ""; marks = []; cursor = 0
    allowed = {"t", "a"}
    attr_allowed = {"bold", "color", "accent", "highlight", "font", "script"}
    for idx, run in enumerate(value):
        loc = f"{where}[{idx}]"
        if isinstance(run, str): run_text, attrs = run, {}
        elif isinstance(run, dict):
            if set(run) - allowed or "t" not in run: _fail(loc, "run inválido ou com campos desconhecidos")
            run_text = run["t"]; attrs = run.get("a", {})
            if not isinstance(attrs, dict) or set(attrs) - attr_allowed: _fail(loc, "atributos de run inválidos")
        else: _fail(loc, "run deve ser texto ou objeto")
        if not isinstance(run_text, str): _fail(loc, "t deve ser texto")
        _check_unicode(run_text, loc)
        normalized = dict(attrs)
        if "color" in attrs:
            if not isinstance(attrs["color"], str): _fail(loc, "color deve ser texto")
            normalized["color"] = _norm_color(attrs["color"], loc)
        if "accent" in attrs and type(attrs["accent"]) is not bool: _fail(loc, "accent deve ser booleano")
        if normalized.get("color") and normalized.get("accent") is True: _fail(loc, "color e accent são mutuamente exclusivos")
        if "highlight" in attrs:
            h = attrs["highlight"]
            if type(h) is bool:
                if h is not True: _fail(loc, "highlight false deve ser omitido")
            elif isinstance(h, str): normalized["highlight"] = _norm_color(h, loc)
            else: _fail(loc, "highlight deve ser true ou uma cor")
        if "font" in attrs and (not isinstance(attrs["font"], str) or attrs["font"] not in FONT_IDS): _fail(loc, "font ID desconhecido")
        if attrs.get("font") == "": normalized.pop("font", None)
        for k in ("bold", "accent"):
            if k in attrs and type(attrs[k]) is not bool: _fail(loc, f"{k} deve ser booleano")
            if attrs.get(k) is False: normalized.pop(k, None)
        if "script" in attrs and attrs["script"] not in ("super", "sub"): _fail(loc, "script inválido")
        text += run_text
        normalized = {k: v for k, v in normalized.items() if v is not False and v != ""}
        if normalized and run_text:
            marks.append({"start": cursor, "end": cursor + len(run_text.encode("utf-16-le")) // 2,
                          **{("superscript" if k == "script" and v == "super" else "subscript" if k == "script" else k): (True if k == "script" else v) for k, v in normalized.items()}})
        cursor += len(run_text.encode("utf-16-le")) // 2
    return text, marks


def editor_to_records(value: dict[str, Any]) -> list[dict[str, Any]]:
    if not isinstance(value, dict):
        _fail("editor", "esperado bloco ou objeto {blocks:[...]}")
    _check_unicode(value, "editor")
    if "blocks" in value:
        if set(value) != {"blocks"}: _fail("editor", "objeto blocks contém campos desconhecidos")
        blocks = value["blocks"]
    else:
        blocks = [value]
    if not isinstance(blocks, list): _fail("editor.blocks", "esperada lista")
    records = [HEADER.copy()]; seen = set()
    allowed = {"id", "slide", "title", "subtitle", "showSubtitle", "kind", "description", "marks", *STYLE_KEYS}
    for index, block in enumerate(blocks):
        where = f"blocks[{index}]"
        if not isinstance(block, dict): _fail(where, "bloco deve ser objeto")
        unknown = set(block) - allowed
        if unknown: _fail(where, f"campo desconhecido: {sorted(unknown)[0]}")
        ident = block.get("id")
        if not isinstance(ident, str) or not ident.strip(): _fail(where, "id obrigatório e não vazio")
        slide = block.get("slide")
        if slide is not None and (not isinstance(slide, str) or not slide): _fail(where, "slide deve ser texto não vazio")
        key = (slide, ident)
        if key in seen: _fail(where, "id duplicado no mesmo slide")
        seen.add(key)
        if "title" not in block or "subtitle" not in block: _fail(where, "title e subtitle são obrigatórios; sem texto demo implícito")
        title, title_marks = _get_rich(block, "title", where)
        subtitle, subtitle_marks = _get_rich(block, "subtitle", where)
        show = block.get("showSubtitle", True)
        if type(show) is not bool: _fail(where, "showSubtitle deve ser booleano")
        kind = block.get("kind", "Título")
        if not isinstance(kind, str) or kind not in ("Título", "Texto", "Caixa"): _fail(where, "kind inválido")
        desc = block.get("description", "")
        if not isinstance(desc, str): _fail(where, "description deve ser texto")
        _check_unicode(desc, where)
        data = {"titulo": _runs_to_rich(title, title_marks), "subtitulo": _runs_to_rich(subtitle, subtitle_marks)}
        if not show: data["semSubtitulo"] = True
        if desc: data["descricao"] = desc
        if kind != "Título": data["tipoVisual"] = kind
        aparencia = {}
        for style_key in STYLE_KEYS:
            if style_key in block:
                val = _valid_style(style_key, block[style_key], where)
                if val != DEFAULTS[style_key]: aparencia[style_key] = val
        record = {"i": ident, "T": "titulo", "d": data}
        if aparencia: record["aparencia"] = aparencia
        if slide is not None: record["contexto"] = {"slide": slide}
        records.append(record)
    return records


def editor_to_ndjson(value: dict[str, Any]) -> str:
    return "\n".join(_canonical(record) for record in editor_to_records(value)) + "\n"


def _only_keys(obj: Any, keys: set[str], where: str, required: set[str] = frozenset()) -> dict[str, Any]:
    if not isinstance(obj, dict) or set(obj) - keys or not required <= set(obj): _fail(where, "objeto inválido ou campos desconhecidos")
    return obj


def _record_rich(value: Any, where: str) -> tuple[str, list[dict[str, Any]]]:
    text, marks = _rich_to_model(value, where)
    # Validate all range endpoints are UTF-16 character boundaries (no half surrogate).
    _, boundary = _utf16_offsets(text)
    for mark in marks:
        if mark["start"] not in boundary or mark["end"] not in boundary: _fail(where, "intervalo corta um par surrogate")
    return text, marks


def ndjson_to_editor(text: str) -> dict[str, Any]:
    if not isinstance(text, str): raise TypeError("text deve ser str")
    _check_unicode(text, "NDJSON")
    lines = text.split("\n")
    if lines and lines[-1] == "": lines.pop()
    lines = [line[:-1] if line.endswith("\r") else line for line in lines]
    if not lines or any(not line.strip() for line in lines): _fail("NDJSON", "cabeçalho e registros não podem estar vazios")
    objects = [_json_load(line) for line in lines]
    header = _only_keys(objects[0], {"f", "v"}, "cabeçalho", {"f", "v"})
    if header.get("f") != HEADER["f"] or type(header.get("v")) is not int or header["v"] != HEADER["v"]:
        _fail("cabeçalho", "formato/versão não suportado")
    blocks = []; seen = set()
    for idx, rec in enumerate(objects[1:]):
        where = f"linha {idx + 2}"
        _only_keys(rec, {"i", "T", "d", "aparencia", "contexto"}, where, {"i", "T", "d"})
        if not isinstance(rec["T"], str) or rec["T"] != "titulo": _fail(where, "tipo deve ser titulo")
        ident = rec["i"]
        if not isinstance(ident, str) or not ident.strip(): _fail(where, "i obrigatório e não vazio")
        d = _only_keys(rec["d"], {"titulo", "subtitulo", "semSubtitulo", "descricao", "tipoVisual"}, where + ".d", {"titulo", "subtitulo"})
        slide = None
        if "contexto" in rec:
            ctx = _only_keys(rec["contexto"], {"slide"}, where + ".contexto")
            slide = ctx.get("slide")
            if slide is not None and (not isinstance(slide, str) or not slide): _fail(where, "contexto.slide deve ser texto não vazio")
        key = (slide, ident)
        if key in seen: _fail(where, "id duplicado no mesmo slide")
        seen.add(key)
        if "semSubtitulo" in d and type(d["semSubtitulo"]) is not bool: _fail(where, "semSubtitulo deve ser booleano")
        if "descricao" in d and not isinstance(d["descricao"], str): _fail(where, "descricao deve ser texto")
        kind = d.get("tipoVisual", "Título")
        if not isinstance(kind, str) or kind not in ("Título", "Texto", "Caixa"): _fail(where, "tipoVisual inválido")
        title, title_marks = _record_rich(d["titulo"], where + ".titulo")
        subtitle, subtitle_marks = _record_rich(d["subtitulo"], where + ".subtitulo")
        block: dict[str, Any] = {
            **DEFAULTS,
            "id": ident,
            "title": title,
            "subtitle": subtitle,
            "showSubtitle": not d.get("semSubtitulo", False),
            "kind": kind,
            "description": d.get("descricao", ""),
            "marks": {"title": title_marks, "subtitle": subtitle_marks},
        }
        if slide is not None: block["slide"] = slide
        aparencia = rec.get("aparencia", {})
        if not isinstance(aparencia, dict): _fail(where, "aparencia deve ser objeto")
        for key_name, val in aparencia.items():
            if key_name not in STYLE_KEYS: _fail(where, f"campo de aparência desconhecido: {key_name}")
            block[key_name] = _valid_style(key_name, val, where)
        blocks.append(block)
    return {"blocks": blocks}


def _input(path: str) -> str:
    if path == "-":
        stream = getattr(sys.stdin, "buffer", None)
        data = stream.read() if stream is not None else sys.stdin.read().encode("utf-8")
    else:
        data = Path(path).read_bytes()
    try: return data.decode("utf-8", "strict")
    except UnicodeDecodeError as exc: raise CodecError(f"entrada não é UTF-8: {exc}") from exc


def _write(path: str, data: str) -> None:
    encoded = data.encode("utf-8", "strict")
    if path == "-":
        stream = getattr(sys.stdout, "buffer", None)
        if stream is not None: stream.write(encoded)
        else: sys.stdout.write(data)
        return
    target = Path(path)
    target.parent.mkdir(parents=True, exist_ok=True)
    fd, temporary = tempfile.mkstemp(prefix="." + target.name + ".", dir=str(target.parent))
    try:
        with os.fdopen(fd, "wb") as stream:
            stream.write(encoded); stream.flush(); os.fsync(stream.fileno())
        os.replace(temporary, target)
    except BaseException:
        try: os.unlink(temporary)
        except FileNotFoundError: pass
        raise


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    sub = parser.add_subparsers(dest="command", required=True)
    for command in ("encode", "decode", "check"):
        p = sub.add_parser(command); p.add_argument("input", nargs="?", default="-")
        if command != "check": p.add_argument("-o", "--output", default="-")
    args = parser.parse_args(argv)
    try:
        source = _input(args.input)
        if args.command == "encode": result = editor_to_ndjson(_json_load(source))
        elif args.command == "decode": result = _canonical(ndjson_to_editor(source)) + "\n"
        else:
            ndjson_to_editor(source)
            return 0
        _write(args.output, result)
        return 0
    except (CodecError, OSError, TypeError) as exc:
        print(f"titulo_ndjson: {exc}", file=sys.stderr)
        return 2


if __name__ == "__main__":
    raise SystemExit(main())
