import unittest

from harness import pdfrico
from harness.blocos import Projeto, nuwell


class Rico(unittest.TestCase):
    def test_bancada_separada_da_previsao_e_da_resposta(self):
        nota = r'Compare $V_C$ com a entrada.'
        resposta = {'slides': [{'titulo': 'Carga', 'blocos': [
            {'tipo': 'texto', 'texto': 'Preveja o pico.'},
            {'tipo': 'cena3d', 'cena': 'elx-cena-rc', 'nota': nota},
            {'tipo': 'texto', 'texto': 'Compare com a previsão.'}]}]}
        projeto = Projeto()
        pdfrico.montar(projeto, resposta, *pdfrico.pintor([]))
        nuwell.validar_offline(projeto.ndjson())
        self.assertEqual(len(projeto.slides), 3)
        tela = projeto.slides[1]
        self.assertEqual([b['T'] for b in tela['blocos']], ['titulo', 'cena3d'])
        self.assertEqual(tela['blocos'][1]['d']['montagem']['etapas'][0]['nota'], nota)
        self.assertEqual(tela['g']['colunas'], [100])
        self.assertFalse(tela['g']['rolagem'])

    def test_json_com_barras_do_latex_sem_escapar(self):
        lido = pdfrico.ler_json('```json\n{"a": "\\vec r + \\frac{1}{2}", "b": "\\\\theta"}\n```')
        self.assertEqual(lido, {'a': '\\vec r + \\frac{1}{2}', 'b': '\\theta'})

    def test_cada_grandeza_ganha_a_sua_cor(self):
        pintar, cores = pdfrico.pintor([{'nome': 'Velocidade', 'simbolo': r'\vec v'}])
        self.assertEqual(pintar(r'\vec{v}_0 + v + \text{\vec v}'),
                         r'{\color{#2F6FDB} \vec{v}_0} + v + \text{\vec v}')
        self.assertEqual(cores, {'velocidade': '#2F6FDB'})

    def test_slide_valido_com_cartoes_que_abrem_espaco(self):
        cartao = lambda t: {'tipo': 'cartao', 'titulo': t, 'texto': 'curto', 'equacoes': ['x = 1']}
        resposta = {'slides': [{'titulo': 'Um', 'blocos': [
            cartao('A'), cartao('B'), {'tipo': 'equacao', 'linhas': [r'x &= 1 \\tau']},
            {'tipo': 'figura', 'tikz': r'\draw[azul] (0,0) -- (2,1);'}]}]}
        projeto = Projeto()
        pintar, cores = pdfrico.pintor([])
        self.assertEqual(pdfrico.montar(projeto, resposta, pintar, cores), 1)
        nuwell.validar_offline(projeto.ndjson())
        blocos = projeto.slides[0]['blocos']
        self.assertEqual([b['T'] for b in blocos], ['titulo', 'caixa', 'caixa', 'equacao', 'figura'])
        self.assertEqual([bool(b.get('abreEspaco')) for b in blocos], [False, True, True, False, False])
        self.assertIn(r'\tau', blocos[3]['d']['latex'])
        self.assertNotIn(r'\\ \tau', blocos[3]['d']['latex'])

    def test_o_que_nao_compila_ou_sai_cru_e_consertado(self):
        fonte = pdfrico.tikz(r'\draw[-{Stealth}, rojo, blue] (0,0) -- (1,1) node {$\boldsymbol\theta$ blue};')
        self.assertIn(r'\draw[->, red, azul]', fonte)
        self.assertIn(r'{$\theta$ blue}', fonte)
        self.assertEqual(pdfrico._no_titulo(r'Dimensão de $\omega$'), 'Dimensão de ω')
        self.assertEqual(pdfrico._em_prosa(r'o ângulo \theta e $x$'), r'o ângulo $\theta$ e $x$')
        self.assertTrue(pdfrico._e_frase('Determine a velocidade inicial'))
        self.assertFalse(pdfrico._e_frase(r'v_0 = \text{rapidez inicial do carro}'))


if __name__ == '__main__':
    unittest.main()
