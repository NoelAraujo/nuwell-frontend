import copy
import unittest

from harness import agente, precisao, granite
from harness.blocos import Projeto
from harness.ollama import Cancelamento


class Edicao(unittest.TestCase):
    def setUp(self):
        self.p = Projeto()
        for tema in ('Som', 'Luz'):
            self.p.executar('novo_slide', {'categoria': tema})
            for tipo, dados in [('titulo', {'titulo': tema}), ('texto', {'texto': 'Exemplo'})]:
                self.p.executar('adicionar_bloco', {'tipo': tipo, 'dados': dados})

    def pedir(self, frase, esperado='concluido'):
        resultado = agente.executar(self.p, frase, 'granite4.1:3b', lambda *a, **kw: None,
                                    Cancelamento(), object())
        self.assertEqual(resultado, esperado, frase)

    def test_bloco_e_grade(self):
        outro = copy.deepcopy(self.p.slides[1])
        self.pedir('Adicione uma caixa no slide 1 com o texto “Veja o slide 2”.')
        self.assertEqual(self.p.slides[0]['blocos'][2]['d']['texto'], 'Veja o slide 2')
        self.pedir('Mova o bloco 3 do slide 1 para a posição 2.')
        slide = self.p.slides[0]
        self.assertEqual(slide['g']['areas'][1], [slide['blocos'][1]['i']])
        self.assertEqual(slide['blocos'][1]['T'], 'caixa')
        self.pedir('Mude o texto do bloco 2 do slide 1 para "Olá!".')
        self.assertEqual(slide['blocos'][1]['d']['texto'], 'Olá!')
        self.pedir('Remova o bloco 2 do slide 1.')
        self.assertEqual(len(slide['blocos']), 2)
        self.assertEqual(outro, self.p.slides[1])

    def test_titulo_principal(self):
        self.pedir('Adicione uma caixa no slide 1 com o texto "Detalhe".')
        self.pedir('Mude o título do bloco 3 do slide 1 para "Observação".')
        self.pedir('Mude o título do slide 1 para "Ondas sonoras".')
        blocos = self.p.slides[0]['blocos']
        self.assertEqual(blocos[0]['d']['titulo'], 'Ondas sonoras')
        self.assertEqual(blocos[2]['d']['titulo'], 'Observação')

    def test_estrutura(self):
        self.pedir('Duplique o slide 1.')
        self.pedir('Mova o slide 3 para a posição 1.')
        self.pedir('Remova o slide 2.')
        self.assertEqual([s['d']['categoria'] for s in self.p.slides], ['Luz', 'Som'])

    def test_movimento(self):
        self.pedir('Aplique a transição fade no slide 1.')
        self.pedir('Desative a animação do slide 1.')
        self.pedir('Aplique a animação de zoom no slide 2.')
        primeiro, segundo = self.p.slides
        self.assertEqual(primeiro['d']['transicao']['transition'], 'fade')
        self.assertEqual(primeiro['d']['animacao']['mode'], 'static')
        self.assertNotIn('transicao', segundo['d'])
        self.assertEqual(segundo['d']['animacao']['appearStyle'], 'zoom')

    def test_sem_mutacao(self):
        antes = self.p.ndjson()
        for frase in ('Remova o bloco 0 do slide 1.', 'Mova o bloco 1 do slide 1 para a posição 9.',
                      'Mude o título do slide 99 para "Teste".', 'Exporte a apresentação em PDF.',
                      'Exporte a apresentação em HTML.'):
            self.pedir(frase, 'erro')
            self.assertEqual(antes, self.p.ndjson())

    def test_numeros(self):
        self.assertEqual(precisao.alvo_numerado('Mude o título do slide 1 para "slide 2".'), 1)
        self.assertEqual(granite.quantidade('Crie uma apresentação com 3 slides sobre a luz, sem quiz.'), 3)
        self.assertEqual(granite.quantidade('Monte uma aula de doze slides sobre o som.'), 12)
