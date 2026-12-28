import unittest

from harness.autoria import ler_captura, revisar
from harness.blocos import Projeto


class Autoria(unittest.TestCase):
    def test_experimento_sintetico(self):
        projeto = Projeto()
        pedido = dict(titulo='Reflexão', cena='opt-cena-reflexao', previsao='Preveja o desvio.',
                      observacao='Siga o raio.', interpretacao='Compare os ângulos.')
        projeto.executar('criar_experimento', pedido)
        self.assertEqual(len(projeto.slides), 3)
        observacao = projeto.slides[1]
        self.assertEqual([b['T'] for b in observacao['blocos']], ['titulo', 'cena3d'])
        self.assertEqual(observacao['g']['colunas'], [100])
        montagem = observacao['blocos'][1]['d']['montagem']
        self.assertGreater(len(montagem['etapas']), 1)
        self.assertFalse([m for m in montagem['marcas'] if m['tipo'] == 'pin' and 0 in m.get('etapas', [0])])
        self.assertFalse(revisar(projeto)['alertas'])
        projeto.executar('adicionar_texto', {'texto': 'Uma instrução adicional.', 'slide': '2'})
        self.assertEqual(revisar(projeto)['alertas'][0]['slide'], 2)

    def test_falha_desfaz_a_sequencia(self):
        projeto = Projeto()
        antes = projeto.ndjson()
        with self.assertRaises(ValueError):
            projeto.executar('criar_experimento', dict(titulo='Teste', cena='inexistente', previsao='A',
                                                       observacao='B', interpretacao='C'))
        self.assertEqual(projeto.ndjson(), antes)

    def test_etapas_do_agente_substituem_as_do_catalogo(self):
        projeto = Projeto()
        projeto.executar('criar_experimento', dict(
            titulo='Reflexão', cena='opt-cena-reflexao', previsao='Preveja o desvio.', observacao='Localize o raio.',
            interpretacao='Compare.', etapas=[{'nome': 'Espelho', 'foco': ['p4'], 'vista': {'zoom': 240},
                                               'nota': 'Meça $\\theta_i$.', 'params': {'p4': {'giro': 50}}}]))
        etapas = projeto.slides[1]['blocos'][1]['d']['montagem']['etapas']
        self.assertEqual([e['nome'] for e in etapas], ['Montagem refletora', 'Espelho'])
        self.assertEqual(etapas[0]['nota'], 'Localize o raio.')
        self.assertNotIn('destaque', etapas[0])
        # O rótulo "giro θ, desvio 2θ" do catálogo anteciparia a resposta.
        self.assertNotIn('desvio', projeto.ndjson().replace('Preveja o desvio.', ''))
        self.assertEqual((etapas[1]['vista']['zoom'], etapas[1]['foco'], etapas[1]['params']['p4']['giro']), (240, ['p4'], 50))
        self.assertEqual(etapas[1]['nota'], 'Meça $\\theta_i$.')
        self.assertFalse(revisar(projeto)['alertas'])

    def test_revisao_das_etapas(self):
        projeto = Projeto()
        projeto.executar('criar_experimento', dict(
            titulo='Reflexão', cena='opt-cena-reflexao', previsao='A', observacao='B', interpretacao='C',
            etapas=[{'nome': 'Longa', 'nota': 'a' * 230}, {'nome': 'Fórmula', 'nota': 'Meça $x'}]))
        projeto.slides[1]['blocos'][1]['d']['porEtapas'] = False
        mensagens = ' '.join(a['mensagem'] for a in revisar(projeto)['alertas'])
        for trecho in ('230 caracteres', '$ sem par', 'porEtapas'):
            self.assertIn(trecho, mensagens)

    def test_captura_com_texto_do_limitador(self):
        for saida in ('flock: a\n\n{"png": "x"}\n', '\n{"png": "x"}\nflock: a\n'):
            self.assertEqual(ler_captura(saida), {'png': 'x'})
        with self.assertRaises(ValueError):
            ler_captura('flock: a\n')
