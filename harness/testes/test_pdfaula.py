import json
import shutil
import tempfile
import unittest
from pathlib import Path

from harness import pdfaula
from harness.blocos import Projeto
from harness.ollama import Cancelamento


def pdf(paginas, caixa='0 0 800 600'):
    """PDF mínimo com uma lista de linhas por página."""
    objetos = ['<< /Type /Catalog /Pages 2 0 R >>', '', '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>']
    filhos = []
    for linhas in paginas:
        fluxo = ''.join('BT /F1 14 Tf 40 %d Td (%s) Tj ET\n' % (540 - 24 * i, l) for i, l in enumerate(linhas))
        objetos.append('<< /Length %d >>\nstream\n%s\nendstream' % (len(fluxo), fluxo))
        objetos.append('<< /Type /Page /Parent 2 0 R /MediaBox [%s] /Contents %d 0 R '
                       '/Resources << /Font << /F1 3 0 R >> >> >>' % (caixa, len(objetos)))
        filhos.append('%d 0 R' % len(objetos))
    objetos[1] = '<< /Type /Pages /Count %d /Kids [%s] >>' % (len(filhos), ' '.join(filhos))
    saida, posicoes = b'%PDF-1.4\n', []
    for i, objeto in enumerate(objetos, 1):
        posicoes.append(len(saida))
        saida += ('%d 0 obj\n%s\nendobj\n' % (i, objeto)).encode('latin-1')
    tabela = ''.join('%010d 00000 n \n' % p for p in posicoes)
    return saida + ('xref\n0 %d\n0000000000 65535 f \n%strailer\n<< /Size %d /Root 1 0 R >>\nstartxref\n%d\n%%%%EOF\n'
                    % (len(objetos) + 1, tabela, len(objetos) + 1, len(saida))).encode()


AULA = pdf([['Grafos', 'Um grafo tem vertices e arestas'],
            ['Grafos', 'Um grafo tem vertices e arestas', 'A busca usa uma fila'],
            ['Pilha', 'A busca em profundidade usa uma pilha']])


class Falso:
    provedor = 'openrouter'

    def __init__(self, resposta):
        self.resposta, self.pedidos = resposta, []

    def capacidades(self, modelo, chave=None):
        return ['tools']

    def chat(self, corpo, cancelamento):
        self.pedidos.append(corpo)
        yield {'message': {'content': self.resposta}}


def converter(resposta, dados=AULA):
    projeto, eventos = Projeto(), []
    estado = pdfaula.executar(projeto, dados, 'Converta.', 'm', lambda t, **c: eventos.append((t, c)),
                              Cancelamento(), Falso(resposta))
    return estado, projeto, eventos


@unittest.skipUnless(shutil.which('pdftotext') and shutil.which('pdftohtml'), 'precisa do poppler')
class Conversao(unittest.TestCase):
    def test_passos_de_animacao_viram_uma_pagina(self):
        with tempfile.TemporaryDirectory() as t:
            arquivo = Path(t) / 'a.pdf'
            arquivo.write_bytes(AULA)
            self.assertEqual([p['n'] for p in pdfaula.ler(arquivo, Path(t))], [2, 3])

    def test_grava_slides_com_notas(self):
        resposta = json.dumps({'slides': [
            {'pagina': 2, 'titulo': 'Grafos', 'topicos': ['A busca usa uma fila'], 'formulas': ['O(V+A)']},
            {'pagina': 3, 'titulo': 'Pilha', 'paragrafo': 'A busca em profundidade usa uma pilha'}]})
        estado, projeto, eventos = converter(resposta)
        self.assertEqual(estado, 'concluido')
        self.assertEqual([[b['T'] for b in s['blocos']] for s in projeto.slides],
                         [['titulo', 'lista', 'equacao'], ['titulo', 'texto']])
        self.assertIn('Página 2 do PDF', projeto.slides[0]['d']['notes'])
        self.assertEqual(eventos[-1][0], 'fim')

    def test_resposta_inutil_usa_o_texto_da_pagina(self):
        inventado = json.dumps({'slides': [{'pagina': 2, 'titulo': 'Culinaria',
                                            'topicos': ['Receita de bolo com cenoura e chocolate amargo']}]})
        for resposta in ('não sei', inventado):
            estado, projeto, eventos = converter(resposta)
            self.assertEqual(estado, 'concluido')
            self.assertEqual(projeto.slides[0]['blocos'][0]['d']['titulo'], 'Grafos')
            self.assertIn('usei o texto', eventos[-1][1]['mensagem'])

    def test_texto_em_pagina_em_pe_e_recusado(self):
        estado, projeto, eventos = converter('{}', pdf([['Roteiro']], '0 0 600 800'))
        self.assertEqual((estado, projeto.slides), ('erro', []))
        self.assertIn('slides', eventos[-1][1]['mensagem'])

    def test_texto_ao_lado_da_figura_vira_coluna(self):
        linha = lambda x, y, t: {'x0': x, 'y0': y, 'x1': x + .06, 'y1': y + .04, 'texto': t, 'mono': True}
        rotulos = [linha(x, y, 'a') for x, y in ((.1, .7), (.23, .5), (.23, .85), (.42, .5))]
        lista = [linha(.76, .5 + i * .06, t) for i, t in enumerate(('f-d', 'b-d', 'c-a'))]
        frase = dict(linha(.08, .31, 'Exemplo:'), x1=.23)
        coluna = pdfaula.coluna_ao_lado(rotulos + lista + [frase], (.05, .3, .9, .95))
        self.assertEqual([l['texto'] for l in coluna['linhas']], ['f-d', 'b-d', 'c-a'])
        self.assertTrue(coluna['direita'])
        self.assertLess(coluna['caixa'][2], .76)
        self.assertGreater(coluna['caixa'][1], .35)
        self.assertIsNone(pdfaula.coluna_ao_lado(rotulos, (.05, .3, .9, .95)))

    def test_fonte_vira_legenda_da_figura(self):
        self.assertEqual(pdfaula.tirar_fonte(['Fonte: Force  Directed Graph', 'Referências: SW']),
                         ('Force Directed Graph', ['Referências: SW']))
        figura = {'d': {}}
        pdfaula.creditar(figura, 'SW')
        self.assertEqual((figura['d']['fonte'], figura['d']['estiloLegenda']), ('SW', 'simples'))

    def test_arquivo_ilegivel(self):
        estado, projeto, eventos = converter('{}', b'%PDF-1.4 quebrado')
        self.assertEqual((estado, projeto.slides), ('erro', []))


if __name__ == '__main__':
    unittest.main()
