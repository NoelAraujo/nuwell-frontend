"""A ponte local do SymPy calcula exato, sem rede e com gramática restrita."""
import ast
import tempfile
import unittest
from pathlib import Path
from unittest import mock

from harness import sympy_local

CAMPOS = (
    'ok', 'operacao', 'entrada', 'entrada_normalizada', 'entrada_latex',
    'formula_latex', 'resultado', 'latex', 'passos', 'erro', 'estado',
)


class SympyLocal(unittest.TestCase):
    def calcular(self, *args, **kwargs):
        resultado = sympy_local.calcular(*args, **kwargs)
        self.assertIsInstance(resultado, dict)
        for campo in CAMPOS:
            self.assertIn(campo, resultado)
        self.assertIsInstance(resultado['passos'], list)
        for passo in resultado['passos']:
            self.assertIsInstance(passo, str)
            self.assertNotIn('$', passo)
        self.assertIsInstance(resultado['entrada_latex'], str)
        self.assertIsInstance(resultado['formula_latex'], str)
        return resultado

    def test_integral_de_polinomio_com_passos(self):
        resultado = self.calcular('integrar', expressao='3x^2+2x+1')
        self.assertTrue(resultado['ok'], resultado['erro'])
        self.assertEqual('x**3 + x**2 + x + C', resultado['resultado'])
        self.assertIn('+ C', resultado['latex'])
        self.assertEqual('3 x^{2} + 2 x + 1', resultado['entrada_latex'])
        self.assertEqual(r'\int \left(3 x^{2} + 2 x + 1\right)\,dx', resultado['formula_latex'])
        self.assertGreaterEqual(len(resultado['passos']), 2)
        self.assertLessEqual(len(resultado['passos']), 4)
        self.assertIn(r'\int', resultado['passos'][0])
        self.assertNotIn(resultado['latex'], resultado['passos'])
        self.assertNotIn('+ C', resultado['passos'][-1])

    def test_integral_nao_resolvida_nao_e_apresentada(self):
        resultado = self.calcular('integrar', expressao='x**x')
        self.assertFalse(resultado['ok'])
        self.assertTrue(resultado['erro'])
        self.assertEqual('', resultado['resultado'])
        self.assertEqual([], resultado['passos'])

    def test_derivada_e_campos_de_enunciado(self):
        resultado = self.calcular('derivar', expressao='3x^2+2x+1')
        self.assertTrue(resultado['ok'], resultado['erro'])
        self.assertEqual('6*x + 2', resultado['resultado'])
        self.assertEqual('3 x^{2} + 2 x + 1', resultado['entrada_latex'])
        self.assertEqual(r'\frac{d}{dx}\left(3 x^{2} + 2 x + 1\right)',
                         resultado['formula_latex'])
        self.assertEqual([], resultado['passos'])

    def test_resolver_equacao_com_igualdade_de_topo(self):
        resultado = self.calcular('resolver', expressao='x^2-5*x+6=0')
        self.assertTrue(resultado['ok'], resultado['erro'])
        self.assertEqual('[2, 3]', resultado['resultado'])
        self.assertEqual('x^{2} - 5 x + 6 = 0', resultado['entrada_latex'])
        self.assertEqual('x^{2} - 5 x + 6 = 0', resultado['formula_latex'])
        self.assertIn(r'\Delta', ' '.join(resultado['passos']))

        identidade = self.calcular('resolver', expressao='x = x')
        self.assertFalse(identidade['ok'])
        self.assertTrue(identidade['erro'])

    def test_serie_de_seno_ate_ordem_cinco(self):
        resultado = self.calcular('serie', expressao='sin(x)', ordem=5)
        self.assertTrue(resultado['ok'], resultado['erro'])
        self.assertIn('x**5/120', resultado['resultado'])
        self.assertIn('x**3/6', resultado['resultado'])
        self.assertIn('+ x', resultado['resultado'])
        self.assertNotIn('O(', resultado['resultado'])
        self.assertNotIn('O(', resultado['latex'])
        self.assertEqual(r'\sin{\left(x \right)}\ \text{em torno de } x = 0\text{, até ordem } 5',
                         resultado['formula_latex'])
        self.assertEqual(3, len(resultado['passos']))

    def test_autovalores_de_matriz_simetrica(self):
        resultado = self.calcular('autovalores', matriz=[[2, 1], [1, 2]])
        self.assertTrue(resultado['ok'], resultado['erro'])
        self.assertEqual({1: 1, 3: 1}, ast.literal_eval(resultado['resultado']))
        self.assertIn('1', resultado['latex'])
        self.assertIn('3', resultado['latex'])
        self.assertEqual(resultado['entrada_latex'], resultado['formula_latex'])
        self.assertIn('matrix', resultado['formula_latex'])

    def test_determinante_e_limite(self):
        determinante = self.calcular('determinante', matriz=[[2, 1], [1, 2]])
        self.assertTrue(determinante['ok'], determinante['erro'])
        self.assertEqual('3', determinante['resultado'])
        limite = self.calcular('limite', expressao='sin(x)/x', ponto='0')
        self.assertTrue(limite['ok'], limite['erro'])
        self.assertEqual('1', limite['resultado'])
        self.assertTrue(limite['formula_latex'].startswith('\\lim'))

    def test_conferir_equivalente_inconsistente_e_nao_verificado(self):
        equivalente = self.calcular('conferir',
                                    expressao='x^2 - 1 = (x-1)(x+1)')
        self.assertTrue(equivalente['ok'], equivalente['erro'])
        self.assertEqual('equivalente', equivalente['estado'])
        self.assertEqual(equivalente['entrada_latex'], equivalente['formula_latex'])
        self.assertIn('=', equivalente['formula_latex'])

        por_direita = self.calcular('conferir', expressao='x^2-1',
                                    direita='(x-1)(x+1)')
        self.assertTrue(por_direita['ok'], por_direita['erro'])
        self.assertEqual('equivalente', por_direita['estado'])

        inconsistente = self.calcular('conferir', expressao='2 = 3')
        self.assertTrue(inconsistente['ok'], inconsistente['erro'])
        self.assertEqual('inconsistente', inconsistente['estado'])

        nao_verificado = self.calcular('conferir', expressao='x = 2')
        self.assertTrue(nao_verificado['ok'], nao_verificado['erro'])
        self.assertEqual('nao_verificado', nao_verificado['estado'])

    def test_normalizacao_de_multiplicacao_implicita(self):
        resultado = self.calcular('expandir', expressao='3x^2+2x+1')
        self.assertTrue(resultado['ok'], resultado['erro'])
        self.assertEqual('3x^2+2x+1', resultado['entrada'])
        self.assertEqual('3*x**2+2*x+1', resultado['entrada_normalizada'])
        self.assertEqual('3*x**2 + 2*x + 1', resultado['resultado'])
        self.assertEqual('3 x^{2} + 2 x + 1', resultado['entrada_latex'])

    def test_normalizacao_de_sen_tg_menos_e_produtos_unicode(self):
        resultado = self.calcular(
            'expandir', expressao='sen(0) + tg(0) + 2×x·y + (x−1)(x+1)')
        self.assertTrue(resultado['ok'], resultado['erro'])
        self.assertEqual('sin(0)+tan(0)+2*x*y+(x-1)*(x+1)',
                         resultado['entrada_normalizada'])
        self.assertIn('x**2', resultado['resultado'])
        self.assertIn('2*x*y', resultado['resultado'])

    def test_rejeita_expressoes_inseguras(self):
        casos = [
            "__import__('os')",
            'sin(x).__class__',
            'desconhecida(x)',
            'f(x)',
            'x' * 401,
            'x[0]',
            'lambda: 1',
        ]
        for expressao in casos:
            with self.subTest(expressao=expressao[:30]):
                resultado = self.calcular('simplificar', expressao=expressao)
                self.assertFalse(resultado['ok'])
                self.assertTrue(resultado['erro'])
                self.assertEqual('', resultado['resultado'])
                self.assertEqual('', resultado['formula_latex'])
                self.assertEqual([], resultado['passos'])

    def test_timeout_do_worker_vira_resultado_seguro(self):
        sympy_local.encerrar()
        with tempfile.TemporaryDirectory() as pasta:
            travado = Path(pasta) / 'travado.py'
            travado.write_text('import time\ntime.sleep(60)\n', encoding='utf-8')
            with mock.patch.object(sympy_local, '_WORKER', travado), \
                    mock.patch.object(sympy_local, 'LIMITE_SEGUNDOS', 1):
                resultado = self.calcular('simplificar', expressao='1+1')
        self.assertFalse(resultado['ok'])
        self.assertIn('excedeu', resultado['erro'])
        self.assertEqual([], resultado['passos'])
        self.assertIsNone(sympy_local._processo)
        depois = self.calcular('simplificar', expressao='1+1')
        self.assertEqual('2', depois['resultado'])

    def test_reaproveita_o_worker_e_sobe_outro_se_morrer(self):
        self.calcular('simplificar', expressao='1+1')
        primeiro = sympy_local._processo.pid
        self.calcular('simplificar', expressao='2+2')
        self.assertEqual(primeiro, sympy_local._processo.pid)
        sympy_local._processo.kill()
        sympy_local._processo.wait()
        depois = self.calcular('simplificar', expressao='3+3')
        self.assertEqual('6', depois['resultado'])
        self.assertNotEqual(primeiro, sympy_local._processo.pid)

    def test_matriz_acima_do_limite_e_rejeitada(self):
        matriz = [[1 if linha == coluna else 0 for coluna in range(5)]
                  for linha in range(5)]
        resultado = self.calcular('determinante', matriz=matriz)
        self.assertFalse(resultado['ok'])
        self.assertTrue(resultado['erro'])


if __name__ == '__main__':
    unittest.main()
