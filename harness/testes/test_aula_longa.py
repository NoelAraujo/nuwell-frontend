"""Aula longa para modelos pequenos: correções automáticas e geração com um modelo de mentira."""
import json
import unittest

from harness import aula_longa
from harness.blocos import Projeto
from harness.ollama import Cancelamento

_FORMULA = {'nome': 'Frequência da corda', 'situacao': 'Uma corda vibra presa nas duas pontas.',
            'expressao': 'f = n*v/(2*L)', 'incognita': 'f', 'unidade': 'Hz', 'grandezas': [
                {'simbolo': 'n', 'significado': 'harmônico', 'unidade': 'adimensional', 'exemplo': 1},
                {'simbolo': 'v', 'significado': 'velocidade', 'unidade': 'm/s', 'exemplo': 100},
                {'simbolo': 'L', 'significado': 'comprimento', 'unidade': 'm', 'exemplo': 0.5}]}


class _Modelo:
    """Responde qualquer esquema com um preenchimento válido."""

    def __init__(self):
        self.n = 0

    def chat(self, corpo, cancelamento):
        yield {'message': {'content': json.dumps(self._preencher(corpo['format'], ''), ensure_ascii=False)}}

    def _preencher(self, esquema, nome):
        if nome == 'formulas':
            return [_FORMULA]
        if 'enum' in esquema:
            return esquema['enum'][0]
        tipo = esquema.get('type')
        if tipo == 'object':
            return {k: self._preencher(v, k) for k, v in esquema['properties'].items()}
        if tipo == 'array':
            return [self._preencher(esquema['items'], nome) for _ in range(esquema.get('minItems', 1))]
        if tipo == 'boolean':
            return True
        if tipo in ('integer', 'number'):
            return 2
        self.n += 1
        if nome == 'expressao':
            return 'sin(2*pi*x)'
        return 'Texto de teste numero %d sobre ondas estacionárias' % self.n


class AulaLongaTest(unittest.TestCase):
    def test_reconhece_pedido_longo_e_ignora_curto(self):
        plano = aula_longa.reconhecer('Crie uma aula com 30 slides sobre ondas estacionárias.', '')
        self.assertEqual((plano['total'], plano['tema']), (30, 'ondas estacionárias'))
        self.assertIsNone(aula_longa.reconhecer('Crie 3 slides sobre ondas.', ''))
        self.assertTrue(aula_longa.disponivel('qwen3:8b'))
        self.assertFalse(aula_longa.disponivel('granite4.1:3b'))

    def test_formula_e_normalizada_e_unidades_sao_conferidas(self):
        boa = aula_longa._formula(_FORMULA)
        self.assertEqual(boa['expressao'], 'n*v/(2*L)')
        for errada in ({'expressao': 'n*v*L'}, {'incognita': 'v'}, {'expressao': 'n*v/(2*L*z)'}):
            with self.assertRaises(ValueError):
                aula_longa._formula({**_FORMULA, **errada})

    def test_correcoes_de_texto(self):
        self.assertEqual(aula_longa._bonito('v = sqrt(T/mu) e f = n*v'), 'v = √(T/mu) e f = n·v')
        self.assertEqual(aula_longa._bonito({'codigo': 'a*b'}), {'codigo': 'a*b'})
        self.assertEqual(aula_longa._cortar('Primeira frase aqui. Segunda bem mais longa.', 30),
                         'Primeira frase aqui.')
        self.assertTrue(aula_longa._contagem_errada(['O 3.º harmônico tem 3 nós e 2 ventres.']))
        self.assertIsNone(aula_longa._contagem_errada(['O 3.º harmônico tem 4 nós e 3 ventres.']))
        self.assertTrue(aula_longa._contagem_errada(['Há 3 nós e 3 ventres na corda.']))

    def _gerar(self, pedido):
        projeto = Projeto()
        plano = aula_longa.reconhecer(pedido, '')
        texto = aula_longa.criar(projeto, _Modelo(), Cancelamento(), 'qwen3:8b', plano, lambda *a, **k: None)
        return projeto, {b['T'] for s in projeto.slides for b in s['blocos']}, texto

    def test_gera_a_quantidade_pedida(self):
        projeto, tipos, texto = self._gerar('Crie uma aula com 20 slides sobre energia elétrica.')
        self.assertGreaterEqual(len(projeto.slides), 18, texto)
        self.assertLessEqual({'dinamico', 'lista', 'texto', 'caixa', 'equacao', 'tabela', 'atividade'}, tipos)

    def test_roteiro_de_ondas_usa_os_tipos_desenhados(self):
        projeto, tipos, texto = self._gerar('Crie uma aula com 30 slides sobre ondas estacionárias.')
        self.assertEqual(len(projeto.slides), 30, texto)
        self.assertLessEqual({'formas', 'cena3d', 'figura', 'equacao', 'tabela', 'timeline', 'codigo', 'relogio',
                              'indicador', 'vazado', 'dinamico'}, tipos)

    def test_roteiro_de_ondas_respeita_pedidos_de_outros_tamanhos(self):
        for total in (10, 40):
            projeto, _, texto = self._gerar('Crie uma aula com %d slides sobre ondas estacionárias.' % total)
            self.assertGreaterEqual(len(projeto.slides), total - 2, texto)
            self.assertLessEqual(len(projeto.slides), total, texto)

if __name__ == '__main__':
    unittest.main()
