import json
import unittest

from harness import agente, aula_exatas, sympy_local
from harness.blocos import Projeto
from harness.ollama import Cancelamento


PEDIDO = ('Crie 3 slides para o ensino médio sobre integrais de polinômios, com um exemplo resolvido '
          'usando equações passo a passo e um problema extra com a resposta.')


def projeto_com_capa():
    projeto = Projeto()
    projeto._criar_slide('Capa')
    projeto._adicionar('titulo', {'titulo': 'Integrais de polinômios', 'subtitulo': 'Ensino médio'})
    return projeto


class ClienteSimulado:
    formato_fixo = True

    def __init__(self, erradas=None, permitir_erradas=True):
        self.erradas = erradas or ['x**4 - 2*x**2 + 6*x + C',
                                   '5*x**4/4 + 2*x**2 + 6*x + C',
                                   '5*x**4/4 - 2*x**2 + C']
        self.permitir_erradas = permitir_erradas
        self.chamadas = []
        self.explicacoes = []

    def capacidades(self, modelo):
        return ['completion']

    def chat(self, corpo, cancelamento):
        assert 'format' in corpo and 'tools' not in corpo
        propriedades = corpo['format'].get('properties', {})
        if 'exercicios' in propriedades:
            self.chamadas.append('exercicios')
            dados = {'exercicios': [
                {'titulo': 'Integral de polinômio',
                 'enunciado': 'Calcule a integral indefinida do polinômio quadrático a seguir.',
                 'operacao': 'integrar', 'expressao': '3*x**2 + 2*x + 1', 'variavel': 'x'},
                {'titulo': 'Outra integral de polinômio',
                 'enunciado': 'Calcule a integral indefinida do polinômio cúbico a seguir.',
                 'operacao': 'integrar', 'expressao': '5*x**3 - 4*x + 6', 'variavel': 'x'},
            ]}
        elif 'erradas' in propriedades:
            if not self.permitir_erradas:
                raise AssertionError('o caminho não deveria pedir alternativas quando há "não crie atividades"')
            self.chamadas.append('erradas')
            dados = {'erradas': self.erradas}
        else:
            raise AssertionError('formato inesperado: %s' % sorted(propriedades))
        self.explicacoes.append(corpo.get('format'))
        yield {'message': {'content': json.dumps(dados, ensure_ascii=False)}, 'done': True}


class TestAulaExatas(unittest.TestCase):
    def test_plano_da_aula(self):
        plano = aula_exatas.reconhecer(PEDIDO, PEDIDO)
        self.assertEqual(plano['total'], 3)
        self.assertEqual(plano['explicacoes'], 1)
        self.assertTrue(plano['exemplo'])
        self.assertTrue(plano['problema'])
        self.assertEqual(plano['operacao'], 'integrar')
        self.assertTrue(plano['quiz'])

    def test_nao_entra_em_formula_ou_equacao_solta(self):
        self.assertIsNone(aula_exatas.reconhecer(
            'Crie 3 slides sobre a derivada de f(x) = x**2, com um exemplo resolvido e um problema extra '
            'com a resposta.', 'idem'))
        self.assertIsNone(aula_exatas.reconhecer(
            'Crie 3 slides sobre integrais de polinômios com equações.', 'idem'))

    def test_gera_exemplo_e_problema_com_sympy(self):
        projeto = projeto_com_capa()
        capa = projeto.slides[0]['i']
        emitir = []
        cliente = ClienteSimulado()
        estado = agente.executar(projeto, PEDIDO, 'granite4.1:3b', lambda *a, **kw: emitir.append(a),
                                 Cancelamento(), cliente)
        self.assertEqual(estado, 'concluido')
        self.assertEqual(cliente.chamadas, ['exercicios', 'erradas'])
        self.assertEqual(len(projeto.slides), 4)
        self.assertEqual(projeto.slides[0]['i'], capa)
        self.assertEqual(projeto.slides[0]['d']['categoria'], 'Capa')
        self.assertEqual(projeto.slides[0]['blocos'][0]['d']['titulo'], 'Integrais de polinômios')
        self.assertEqual([slide['d']['categoria'] for slide in projeto.slides[1:]],
                         ['Explicação', 'Exemplo resolvido', 'Exercício'])
        self.assertEqual([bloco['T'] for bloco in projeto.slides[1]['blocos']], ['titulo', 'texto', 'lista'])
        exemplo = projeto.slides[2]
        self.assertEqual([bloco['T'] for bloco in exemplo['blocos']], ['titulo', 'texto', 'equacao'])
        esperado_exemplo = sympy_local.calcular('integrar', expressao='3*x**2 + 2*x + 1', variavel='x')
        self.assertTrue(esperado_exemplo['ok'])
        self.assertIn(esperado_exemplo['latex'], exemplo['blocos'][2]['d']['latex'])
        problema = projeto.slides[3]
        quiz = next(bloco for bloco in problema['blocos'] if bloco['T'] == 'atividade')
        self.assertEqual(quiz['d']['modalidade'], 'quiz')
        self.assertEqual(len(quiz['d']['opcoes']), 4)
        esperado_problema = sympy_local.calcular('integrar', expressao='5*x**3 - 4*x + 6', variavel='x')
        self.assertTrue(esperado_problema['ok'])
        correta = quiz['d']['opcoes'][quiz['d']['indiceCorreto']]
        self.assertEqual(correta, '$' + esperado_problema['latex'] + '$')
        self.assertEqual(len([o for o in quiz['d']['opcoes'] if o == correta]), 1)

    def test_varias_explicacoes_nao_repetem_conteudo(self):
        projeto = projeto_com_capa()
        cliente = ClienteSimulado()
        estado = agente.executar(projeto, PEDIDO.replace('Crie 3 slides', 'Crie 5 slides'), 'granite4.1:3b',
                                 lambda *a, **kw: None, Cancelamento(), cliente)
        self.assertEqual(estado, 'concluido')
        self.assertEqual(cliente.chamadas, ['exercicios', 'erradas'])
        explicacoes = [s for s in projeto.slides if s['d']['categoria'] == 'Explicação']
        self.assertEqual(len(explicacoes), 3)
        itens = [i for s in explicacoes for b in s['blocos'] if b['T'] == 'lista' for i in b['d']['itens']]
        self.assertEqual(itens, aula_exatas._EXPLICACOES['integrar']['topicos'])
        titulos = [s['blocos'][0]['d']['titulo'] for s in explicacoes]
        self.assertEqual(len(set(titulos)), 3)

    def test_enunciado_com_formula_vira_texto_padrao(self):
        class ComFormula(ClienteSimulado):
            def chat(self, corpo, cancelamento):
                for parte in super().chat(corpo, cancelamento):
                    parte['message']['content'] = parte['message']['content'].replace(
                        'polinômio quadrático a seguir', 'polinômio x**2')
                    yield parte

        projeto = projeto_com_capa()
        estado = agente.executar(projeto, PEDIDO, 'granite4.1:3b', lambda *a, **kw: None,
                                 Cancelamento(), ComFormula())
        self.assertEqual(estado, 'concluido')
        texto = projeto.slides[2]['blocos'][1]['d']['texto']
        self.assertTrue(texto.startswith(aula_exatas._ENUNCIADOS['integrar']))

    def test_passos_de_autovalores_e_serie(self):
        autovalores = sympy_local.calcular('autovalores', matriz=[['4', '2'], ['1', '3']])
        self.assertIn(r'\lambda', ' '.join(autovalores['passos']))
        serie = sympy_local.calcular('serie', expressao='exp(x)', ordem=4, ponto='0')
        self.assertEqual(len(serie['passos']), 3)

    def test_descarta_alternativa_com_nome_inventado(self):
        cliente = ClienteSimulado(erradas=['Cx*x**2 + x', 'x**4 - 2*x**2 + 6*x + C',
                                           '5*x**4/4 + 2*x**2 + 6*x + C'])
        projeto = projeto_com_capa()
        agente.executar(projeto, PEDIDO, 'granite4.1:3b', lambda *a, **kw: None, Cancelamento(), cliente)
        self.assertNotIn('atividade', [bloco['T'] for bloco in projeto.slides[3]['blocos']])

    def test_segundo_grau_entra_no_caminho_com_bhaskara(self):
        pedido = ('Crie 3 slides para o ensino médio sobre como resolver equações do segundo grau, com um '
                  'exemplo resolvido passo a passo e um problema extra com a resposta.')
        self.assertEqual(aula_exatas.reconhecer(pedido, pedido)['operacao'], 'resolver')
        resultado = sympy_local.calcular('resolver', expressao='x**2 - 5*x + 6 = 0')
        self.assertIn(r'\Delta', ' '.join(resultado['passos']))
        self.assertIn('x_1 = 3', resultado['passos'][-1])

    def test_respeita_nao_crie_atividades(self):
        projeto = projeto_com_capa()
        pedido = PEDIDO + ' Não crie atividades com a turma.'
        cliente = ClienteSimulado(permitir_erradas=False)
        estado = agente.executar(projeto, pedido, 'granite4.1:3b', lambda *a, **kw: None,
                                 Cancelamento(), cliente)
        self.assertEqual(estado, 'concluido')
        self.assertEqual(cliente.chamadas, ['exercicios'])
        self.assertEqual(projeto.slides[3]['d']['categoria'], 'Problema extra')
        self.assertNotIn('atividade', [bloco['T'] for bloco in projeto.slides[3]['blocos']])
        self.assertIn('equacao', [bloco['T'] for bloco in projeto.slides[3]['blocos']])
        esperado = sympy_local.calcular('integrar', expressao='5*x**3 - 4*x + 6', variavel='x')
        self.assertIn(esperado['latex'], projeto.slides[3]['blocos'][2]['d']['latex'])


if __name__ == '__main__':
    unittest.main()
