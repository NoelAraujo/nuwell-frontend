"""Regressões de entradas hostis e carga determinística, sem dependências."""
import contextlib
import io
import json
import random
import tempfile
import unittest
from pathlib import Path
import titulo_ndjson as c

class LimitesTests(unittest.TestCase):
    def test_10000_marcas_sobrepostas(self):
        n = 10000
        block = {'id':'x', 'title':'a' * (2*n), 'subtitle':'', 'marks':{'title':[
            {'start':i, 'end':2*n-i, 'bold':bool(i % 2)} for i in range(n)]}}
        wire = c.editor_to_ndjson(block)
        back = c.ndjson_to_editor(wire)
        self.assertEqual(c.editor_to_ndjson(back), wire)
        actual = [False] * (2*n)
        for mark in back['blocks'][0]['marks']['title']:
            actual[mark['start']:mark['end']] = [mark['bold']] * (mark['end']-mark['start'])
        # The latest active interval is the innermost covering each character.
        self.assertEqual(actual, [bool(min(i, 2*n-1-i, n-1) % 2) for i in range(2*n)])

    def test_10000_estruturas_arbitrarias(self):
        rng = random.Random(812)
        def value(depth=0):
            if depth > 3:
                return rng.choice([None, True, False, 0, 1, -1, 1e300, '', '😀'])
            kind = rng.randrange(4)
            if kind == 0:
                return [value(depth + 1) for _ in range(rng.randrange(5))]
            if kind == 1:
                return {rng.choice(['i','T','d','title','subtitle','a','t','marks','blocks','f','v','script']):
                        value(depth + 1) for _ in range(rng.randrange(5))}
            return value(4)
        for _ in range(10000):
            item = value()
            for fn, arg in ((c.editor_to_ndjson, item), (c.ndjson_to_editor, json.dumps(item))):
                try:
                    fn(arg)
                except c.CodecError:
                    pass  # Any other exception escapes and fails the test.

    def test_numeros_extremos(self):
        for field in ('padding', 'gap', 'radius', 'bgAlpha', 'opacity', 'lineHeight', 'subtitleLineHeight'):
            for value in (10**1000, -10**1000, float('inf'), float('nan'), True):
                with self.subTest(field=field, value=repr(value)[:30]):
                    with self.assertRaises(c.CodecError):
                        c.editor_to_ndjson({'id':'x','title':'a','subtitle':'',field:value})

    def test_json_hostil_cli_preserva_destino(self):
        inputs = ['['*2000+'0'+']'*2000, '1'*5000, '{"x":1e999}', '{"x":1,"x":2}']
        with tempfile.TemporaryDirectory() as tmp:
            src, dst = Path(tmp)/'in.json', Path(tmp)/'out.ndjson'
            for source in inputs:
                src.write_text(source)
                dst.write_text('preservar')
                with contextlib.redirect_stderr(io.StringIO()) as err:
                    self.assertEqual(c.main(['encode',str(src),'-o',str(dst)]),2)
                self.assertTrue(err.getvalue().startswith('titulo_ndjson:'))
                self.assertEqual(dst.read_text(),'preservar')

    def test_api_ciclica(self):
        value = {}; value['blocks'] = value
        with self.assertRaises(c.CodecError): c.editor_to_ndjson(value)

    def test_3000_fragmentacoes_equivalentes(self):
        rng = random.Random(71267)
        for sample in range(3000):
            text = ''.join(rng.choice('ab😀é\n') for _ in range(rng.randint(1,80)))
            cuts = sorted(set([0,len(text)]+[rng.randrange(len(text)+1) for _ in range(8)]))
            attrs = rng.choice([{'bold':True},{'highlight':True},{'font':'lora'},{'script':'sub'}])
            fragments = [{'t':text[a:b],'a':dict(reversed(list(attrs.items())))} for a,b in zip(cuts,cuts[1:])]
            header = {'f':'nuwell/title-state/1','v':1}
            def canonical(rich):
                row = {'i':'x','T':'titulo','d':{'titulo':rich,'subtitulo':''}}
                decoded = c.ndjson_to_editor(json.dumps(header)+'\n'+json.dumps(row)+'\n')
                self.assertEqual(decoded['blocks'][0]['title'],text)
                return c.editor_to_ndjson(decoded)
            self.assertEqual(canonical(fragments),canonical([{'t':text,'a':attrs}]),sample)

    def test_documento_2000_blocos(self):
        blocks = [{'id':str(i),'title':'Título 😀 '+str(i),'subtitle':'linha\nsegunda'} for i in range(2000)]
        wire = c.editor_to_ndjson({'blocks':blocks})
        restored = c.ndjson_to_editor(wire)
        self.assertEqual(len(restored['blocks']),2000)
        self.assertEqual(c.editor_to_ndjson(restored),wire)
        self.assertEqual([b['title'] for b in restored['blocks']],[b['title'] for b in blocks])

if __name__ == '__main__': unittest.main()
