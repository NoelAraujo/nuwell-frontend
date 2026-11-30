"""Contrato de interoperabilidade para titulo_ndjson.py (stdlib only)."""
import contextlib
import copy
import io
import json
import random
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

import titulo_ndjson as codec

DEFAULTS = {
    "title": "Leitura da paisagem costeira",
    "subtitle": "Levantamento de erosão, marés e uso de solo no setor norte, com perfis trimestrais comparados.",
    "showSubtitle": True, "titleColor": "", "subtitleColor": "", "background": "",
    "bgAlpha": 100, "align": "left", "vertical": "center", "gap": 1.2,
    "padding": 32, "lineHeight": 1.08, "subtitleLineHeight": 1.5, "balanced": False,
    "opacity": 100, "radius": 0, "border": False, "kind": "Título", "description": "",
    "accentColor": "#256779", "highlightColor": "#eee5d2", "marks": {"title": [], "subtitle": []},
}


STYLE_KEYS = (
    "titleColor", "subtitleColor", "background", "bgAlpha", "align",
    "vertical", "gap", "padding", "lineHeight", "subtitleLineHeight",
    "balanced", "opacity", "radius", "border", "accentColor", "highlightColor",
)


class BinaryTextStream(io.StringIO):
    def __init__(self, text=""):
        super().__init__(text)
        self.binary = io.BytesIO(text.encode("utf-8"))

    @property
    def buffer(self):
        return self.binary


def sample_block(**updates):
    block = copy.deepcopy(DEFAULTS)
    block.update(id="block-A", slide="04", title="Título", subtitle="Subtítulo")
    block.update(updates)
    return block


def records(text):
    assert text.endswith("\n"), "NDJSON deve terminar com newline"
    lines = text.splitlines()
    assert lines and all(line.strip() for line in lines), "sem linhas físicas vazias"
    return [json.loads(line) for line in lines]


def document(*rows):
    return json.dumps({"f": "nuwell/title-state/1", "v": 1}, separators=(",", ":")) + "\n" + "".join(
        json.dumps(row, ensure_ascii=False, separators=(",", ":")) + "\n" for row in rows
    )


class CodecTests(unittest.TestCase):
    def encode(self, block):
        return codec.editor_to_ndjson({"blocks": [block]})

    def test_defaults_and_single_record_contract(self):
        text = codec.editor_to_ndjson({"blocks": [sample_block()]})
        header, row = records(text)
        self.assertEqual(header, {"f": "nuwell/title-state/1", "v": 1})
        self.assertEqual({k: row[k] for k in ("i", "T")}, {"i": "block-A", "T": "titulo"})
        self.assertEqual(row["d"], {"titulo": "Título", "subtitulo": "Subtítulo"})
        self.assertEqual(row["contexto"], {"slide": "04"})
        self.assertNotIn("aparencia", row)
        decoded = codec.ndjson_to_editor(text)
        self.assertEqual(decoded["blocks"], [sample_block()])

    def test_every_style_description_visibility_and_kind_roundtrips(self):
        block = sample_block(
            titleColor="#112233", subtitleColor="#223344", background="#334455",
            bgAlpha=63, align="right", vertical="end", gap=2.0, padding=47,
            lineHeight=1.27, subtitleLineHeight=1.61, balanced=True, opacity=72,
            radius=9, border=True, accentColor="#456789", highlightColor="#abcdef",
            description="Descrição longa", showSubtitle=False, kind="Caixa",
        )
        _, row = records(self.encode(block))
        self.assertEqual(row["d"], {
            "titulo": "Título", "subtitulo": "Subtítulo", "semSubtitulo": True,
            "descricao": "Descrição longa", "tipoVisual": "Caixa",
        })
        self.assertEqual(row["aparencia"], {key: block[key] for key in STYLE_KEYS})
        self.assertEqual(codec.ndjson_to_editor(self.encode(block))["blocks"][0], block)

    def test_absent_optional_fields_use_editor_defaults(self):
        row = {"i": "x", "T": "titulo", "d": {"titulo": "", "subtitulo": ""}}
        text = json.dumps({"f": "nuwell/title-state/1", "v": 1}) + "\n" + json.dumps(row) + "\n"
        block = codec.ndjson_to_editor(text)["blocks"][0]
        expected = copy.deepcopy(DEFAULTS)
        expected.update(id="x", title="", subtitle="")
        self.assertEqual(block, expected)

    def test_empty_rich_text_and_marked_runs(self):
        empty = sample_block(title="", subtitle="")
        _, row = records(self.encode(empty))
        self.assertEqual(row["d"]["titulo"], "")
        self.assertEqual(row["d"]["subtitulo"], "")
        rich = sample_block(title="A😀BCD", marks={"title": [
            {"start": 1, "end": 6, "bold": True, "accent": True,
             "highlight": True, "font": "lora", "superscript": True},
        ], "subtitle": []})
        _, row = records(self.encode(rich))
        rich_runs = row["d"]["titulo"]
        self.assertEqual("".join(run if isinstance(run, str) else run["t"] for run in rich_runs), "A😀BCD")
        marked = [run for run in rich_runs if isinstance(run, dict) and run.get("a")]
        self.assertEqual(marked, [{"t": "😀BCD", "a": {
            "bold": True, "accent": True, "highlight": True, "font": "lora", "script": "super"}}])
        self.assertEqual(codec.ndjson_to_editor(self.encode(rich))["blocks"][0]["title"], "A😀BCD")

    def test_overlapping_marks_preserve_meaning_not_interval_representation(self):
        block = sample_block(title="abcdef", marks={"title": [
            {"start": 1, "end": 5, "bold": True},
            {"start": 3, "end": 6, "accent": True},
        ], "subtitle": []})
        decoded = codec.ndjson_to_editor(self.encode(block))["blocks"][0]
        self.assertEqual(decoded["title"], block["title"])
        self.assertEqual(decoded["marks"]["title"], [
            {"start": 1, "end": 3, "bold": True},
            {"start": 3, "end": 5, "bold": True, "accent": True},
            {"start": 5, "end": 6, "accent": True},
        ])

    def test_stable_roundtrip_and_canonical_order_colors_and_adjacent_runs(self):
        a = sample_block(title="abcdef", titleColor="#112233", marks={"title": [
            {"start": 0, "end": 2, "bold": True}, {"start": 2, "end": 4, "bold": True}],
            "subtitle": []})
        b = sample_block(title="abcdef", titleColor="#112233", marks={"title": [
            {"start": 0, "end": 4, "bold": True}], "subtitle": []})
        one, two = self.encode(a), self.encode(b)
        self.assertEqual(one, two)
        self.assertEqual(one, self.encode(codec.ndjson_to_editor(one)["blocks"][0]))
        altered = records(one)[1]
        altered["aparencia"] = {key: altered["aparencia"][key] for key in reversed(list(altered["aparencia"]))}
        altered["aparencia"]["titleColor"] = "#112233".upper()
        equivalent = document(altered)
        self.assertEqual(one, self.encode(codec.ndjson_to_editor(equivalent)["blocks"][0]))

    def test_utf16_offsets_never_split_astral_character(self):
        rng = random.Random(20261023)
        alphabet = ["a", "Z", "😀", "🧭", "é", "中"]
        for _ in range(70):
            text = "".join(rng.choice(alphabet) for _ in range(rng.randrange(1, 20)))
            # Select character boundaries, then convert them to UTF-16 code units.
            bounds = [0]
            for ch in text:
                bounds.append(bounds[-1] + len(ch.encode("utf-16-le")) // 2)
            start_i = rng.randrange(len(text))
            end_i = rng.randrange(start_i + 1, len(text) + 1)
            block = sample_block(title=text, marks={"title": [{
                "start": bounds[start_i], "end": bounds[end_i], "bold": True,
            }], "subtitle": []})
            decoded = codec.ndjson_to_editor(self.encode(block))["blocks"][0]
            self.assertEqual(decoded["title"], text)
            self.assertEqual(decoded["marks"]["title"], [{
                "start": bounds[start_i], "end": bounds[end_i], "bold": True,
            }])

    def test_visual_equivalents_that_have_different_meaning_remain_distinct(self):
        accent = sample_block(title="x", marks={"title": [{"start": 0, "end": 1, "accent": True}], "subtitle": []})
        color = sample_block(title="x", marks={"title": [{"start": 0, "end": 1, "color": DEFAULTS["accentColor"]}], "subtitle": []})
        self.assertNotEqual(self.encode(accent), self.encode(color))
        empty_font = sample_block(title="x", marks={"title": [{"start": 0, "end": 1, "font": ""}], "subtitle": []})
        plain = sample_block(title="x")
        self.assertEqual(self.encode(empty_font), self.encode(plain))
        explicit_hl = sample_block(title="x", marks={"title": [{"start": 0, "end": 1, "highlight": DEFAULTS["highlightColor"]}], "subtitle": []})
        self.assertNotEqual(self.encode(explicit_hl), self.encode(plain))

    def test_initial_document_three_blocks(self):
        document = {"blocks": [
            sample_block(id="slide08", slide="08"),
            sample_block(id="slide09", slide="09", title="Medições alimentam o relatório",
                         subtitle="Amostras e código de cálculo seguem junto do slide.",
                         titleColor="#256779", background="#eef8fa", padding=40),
            sample_block(id="slide10", slide="10", title="Da observação à ação",
                         subtitle="Próximos passos para acompanhar a transformação da costa.",
                         titleColor="#ffffff", subtitleColor="#eee5d2", background="#243c30", align="center"),
        ]}
        text = codec.editor_to_ndjson(document)
        decoded = codec.ndjson_to_editor(text)
        self.assertEqual(decoded["blocks"], document["blocks"])
        self.assertEqual(len(records(text)), 4)

    def test_rejects_unknown_fields_duplicate_json_keys_and_invalid_values(self):
        base = {"i": "x", "T": "titulo", "d": {"titulo": "x", "subtitulo": ""}, "contexto": {}}
        invalid = [
            '{"f":"nuwell/title-state/1","v":1}\n{"i":"x","i":"y","T":"titulo","d":{"titulo":"x","subtitulo":""}}\n',
            document({**base, "unknown": 1}),
            '{"f":"nuwell/title-state/1","v":true}\n' + json.dumps(base) + "\n",
            '{"f":"nuwell/title-state/1","v":1.5}\n' + json.dumps(base) + "\n",
            '{"f":"nuwell/title-state/1","v":NaN}\n' + json.dumps(base) + "\n",
            '{"f":"nuwell/title-state/99","v":1}\n' + json.dumps(base) + "\n",
            document({**base, "i": 7}),
            document({**base, "d": {"titulo": 3, "subtitulo": ""}}),
            document({**base, "aparencia": {"opacity": True}}),
            document({**base, "aparencia": {"opacity": 101}}),
            document({**base, "aparencia": {"align": "diagonal"}}),
            document({**base, "d": {"titulo": [{"t": "x", "a": {"bogus": True}}], "subtitulo": ""}}),
        ]
        for text in invalid:
            with self.subTest(text=text):
                with self.assertRaises((ValueError, TypeError)):
                    codec.ndjson_to_editor(text)
        with self.assertRaises((ValueError, TypeError)):
            codec.editor_to_ndjson({"blocks": [sample_block(gap=float("inf"))]})

    def test_duplicate_ids_only_within_same_slide(self):
        one = sample_block(id="same", slide="1")
        two = sample_block(id="same", slide="1")
        with self.assertRaises((ValueError, TypeError)):
            codec.editor_to_ndjson({"blocks": [one, two]})
        text = codec.editor_to_ndjson({"blocks": [one, sample_block(id="same", slide="2")]})
        self.assertEqual(len(records(text)), 3)

    def test_cli_encode_decode_check_paths_and_stdin_stdout(self):
        source = json.dumps({"blocks": [sample_block()]}, ensure_ascii=False)
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            editor = root / "editor.json"
            ndjson = root / "state.ndjson"
            restored = root / "restored.json"
            editor.write_text(source, encoding="utf-8")
            for argv, input_text, expected_out in [
                (["encode", str(editor), "-o", str(ndjson)], "", ""),
                (["decode", str(ndjson), "-o", str(restored)], "", ""),
            ]:
                stdout, stderr = io.StringIO(), io.StringIO()
                with contextlib.redirect_stdout(stdout), contextlib.redirect_stderr(stderr):
                    result = codec.main(argv)
                self.assertIn(result, (None, 0))
                self.assertEqual(stdout.getvalue(), expected_out)
                self.assertEqual(stderr.getvalue(), "")
            restored_block = json.loads(restored.read_text(encoding="utf-8"))["blocks"][0]
            self.assertEqual(restored_block, sample_block())
            stdout = io.StringIO()
            with contextlib.redirect_stdout(stdout), contextlib.redirect_stderr(io.StringIO()):
                result = codec.main(["check", str(ndjson)])
            self.assertIn(result, (None, 0))
            self.assertEqual(stdout.getvalue(), "")

            stdout = BinaryTextStream()
            with contextlib.redirect_stdout(stdout), contextlib.redirect_stderr(io.StringIO()), mock.patch.object(sys, "stdin", BinaryTextStream(source)):
                result = codec.main(["encode", "-"])
            self.assertIn(result, (None, 0))
            self.assertEqual(stdout.buffer.getvalue().decode("utf-8"), ndjson.read_text(encoding="utf-8"))


if __name__ == "__main__":
    unittest.main()
