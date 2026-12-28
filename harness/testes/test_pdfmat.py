import json
import unittest

from harness import pdfmat


def resposta(*blocos):
    return json.dumps({'slides': [{'titulo': 'T', 'blocos': list(blocos)}]})


class Formulas(unittest.TestCase):
    def test_passos_numa_linha_so_viram_linhas_reveladas(self):
        linhas = [r'a &= 1 \\ b &= 2 \\', r'\begin{pmatrix} 1 \\ 2 \end{pmatrix}']
        [slide] = pdfmat.conferir(resposta({'tipo': 'equacao', 'linhas': linhas}), '')
        self.assertEqual(slide['blocos'][0][1], ['a &= 1', 'b &= 2', linhas[1]])
        self.assertIn(r'\begin{aligned}', pdfmat.latex(slide['blocos'][0][1]))

    def test_texto_inventado_ou_latex_quebrado_nao_serve(self):
        texto = 'posição velocidade aceleração partícula trajetória movimento uniforme constante'
        inventado = 'fotossíntese clorofila mitocôndria ribossomo citoplasma membrana núcleo vacúolo'
        self.assertIsNone(pdfmat.conferir(resposta({'tipo': 'texto', 'texto': inventado}), texto))
        self.assertIsNone(pdfmat.conferir(resposta({'tipo': 'equacao', 'linhas': [r'\frac{1}{2']}), texto))

    def test_resposta_que_omite_frases_nao_serve_e_tabela_fica_nativa(self):
        corpo = 'Seja função contínua existe limite dizemos diferenciável derivável'
        so_conta = resposta({'tipo': 'equacao', 'linhas': ['f = 1']})
        self.assertIsNone(pdfmat.conferir(so_conta, corpo, corpo))
        [slide] = pdfmat.conferir(resposta({'tipo': 'tabela', 'celulas': [['Etapa', 'kJ'], ['1']]}), '')
        self.assertEqual(slide['blocos'][0][1], (['Etapa', 'kJ'], [['1', '']]))

    def test_rotulo_apontado_vira_anotacao_no_trecho_certo(self):
        bloco = {'tipo': 'equacao', 'linhas': ['a &= R\\gamma', 'b &= 2'],
                 'notas': [{'trecho': 'R\\gamma', 'texto': 'tangencial'}, {'trecho': 'não está', 'texto': 'x'}]}
        [slide] = pdfmat.conferir(resposta(bloco), '')
        dados = pdfmat.equacao(slide['blocos'][0][1])
        [alvo] = dados['anotacoesEquacao']['alvos']
        seletor = alvo['seletor']
        self.assertEqual(dados['latex'][seletor['inicio']:seletor['fim']], '{R\\gamma}')
        self.assertEqual(pdfmat.anotar('\\gamma x', [('amma', 'x')]), ('\\gamma x', None))

    def test_divisao_nao_deixa_sobra_e_o_anuncio_vai_com_a_conta(self):
        conta = ('equacao', [r'\frac{a}{b}'] * 3)
        partes = pdfmat.dividir({'titulo': 'T', 'blocos': [conta, ('texto', 'Logo,'), conta, ('texto', 'fim.')]}, 8)
        self.assertEqual(len(partes), 2)
        self.assertEqual(partes[1]['blocos'][0], ('texto', 'Logo,'))
        self.assertEqual(partes[1]['blocos'][-1], ('texto', 'fim.'))

    def test_figura_nao_engole_as_letras_da_formula_ao_lado(self):
        caixa = pdfmat.ajustar_figura((.1, .3, .4, .7), [(.38, .5, .41, .52), (.35, .4, .45, .6)])
        self.assertAlmostEqual(caixa[2], .458)


if __name__ == '__main__':
    unittest.main()
