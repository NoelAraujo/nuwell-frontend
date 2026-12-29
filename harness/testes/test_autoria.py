import unittest

from harness.autoria import _alinhar, fragmentados, ler_captura, revisar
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

    def test_deducao_em_um_bloco(self):
        projeto = Projeto()
        projeto.executar('criar_deducao', dict(
            titulo='A área cresce com o quadrado do lado', passos=['A = \\int_0^L x\\,dx', '= \\tfrac12 L^2'],
            resultado='A = \\tfrac12 L^2', comentario='Confira em $L=0$.',
            tikz='\\begin{tikzpicture}\\draw (0,0)--(1,1);\\end{tikzpicture}'))
        slide = projeto.slides[0]
        self.assertEqual([b['T'] for b in slide['blocos']], ['titulo', 'equacao', 'figura', 'texto'])
        latex = slide['blocos'][1]['d']['latex']
        self.assertIn('A &= \\int_0^L x', latex)
        self.assertIn('\\boxed{A = \\tfrac12 L^2}', latex)
        self.assertFalse(revisar(projeto)['alertas'])

    def test_alinhamento_ignora_relacao_dentro_de_chaves(self):
        self.assertEqual(_alinhar('\\sum_{i=0}^n x_i = 3'), '\\sum_{i=0}^n x_i &= 3')
        self.assertEqual(_alinhar('a &= b'), 'a &= b')
        self.assertEqual(_alinhar('x\\left(t\\right)'), '&x\\left(t\\right)')

    def test_deducao_longa_e_recusada(self):
        projeto = Projeto()
        antes = projeto.ndjson()
        with self.assertRaisesRegex(ValueError, 'Divida em dois slides'):
            projeto.executar('criar_deducao', dict(titulo='Longa', passos=['a = b'] * 7))
        self.assertEqual(projeto.ndjson(), antes)

    def test_pergunta_com_gabarito_depois(self):
        projeto = Projeto()
        projeto.executar('criar_pergunta', dict(titulo='Dobre o lado', pergunta='O que ocorre com a área?',
                                                opcoes=['Dobra', 'Quadruplica'], correta='Quadruplica', gabarito='$2^2=4$.'))
        blocos = projeto.slides[0]['blocos']
        self.assertEqual([b['T'] for b in blocos], ['titulo', 'atividade', 'texto'])
        self.assertEqual(blocos[1]['d']['indiceCorreto'], 1)
        antes = projeto.ndjson()
        with self.assertRaises(ValueError):
            projeto.executar('criar_pergunta', dict(titulo='X', pergunta='Y', opcoes=['A', 'B'], correta='Z'))
        self.assertEqual(projeto.ndjson(), antes)

    def test_equacoes_soltas_geram_alerta(self):
        projeto = Projeto()
        projeto.executar('novo_slide', {'categoria': 'Dedução'})
        for _ in range(3):
            self.assertFalse(fragmentados(projeto))
            projeto.executar('adicionar_bloco', {'tipo': 'equacao', 'dados': {'latex': 'a=b'}})
        self.assertIn('3 equações soltas', fragmentados(projeto)[0])

    def test_captura_com_texto_do_limitador(self):
        for saida in ('flock: a\n\n{"png": "x"}\n', '\n{"png": "x"}\nflock: a\n'):
            self.assertEqual(ler_captura(saida), {'png': 'x'})
        with self.assertRaises(ValueError):
            ler_captura('flock: a\n')

    def test_titulo_nao_toma_metade_do_slide(self):
        projeto = Projeto()
        projeto.executar('novo_slide', {'categoria': 'A'})
        projeto.executar('adicionar_bloco', {'tipo': 'titulo', 'dados': {'titulo': 'T'}})
        projeto.executar('adicionar_texto', {'texto': 'um'})
        projeto.executar('adicionar_texto', {'texto': 'dois'})
        self.assertEqual(projeto.slides[0]['g']['linhas'], [0.34, 1, 1])
        projeto.executar('configurar_slide', {'config': {'linhas': [2, 1, 1]}})
        projeto.executar('adicionar_texto', {'texto': 'três'})
        self.assertEqual(projeto.slides[0]['g']['linhas'][0], 2)

    def test_negrito_e_cores_do_tikz(self):
        projeto = Projeto()
        projeto.executar('novo_slide', {'categoria': 'A'})
        projeto.executar('adicionar_texto', {'texto': 'A **velocidade** $a**b$ e 2 ** 3'})
        for tikz in (r'\draw[red] (0,0)--(1,0);', r'\draw (0,0)--(1,0);'):
            projeto.executar('adicionar_bloco', {'tipo': 'figura', 'dados': {
                'tikz': r'\begin{tikzpicture}' + tikz + r'\end{tikzpicture}'}})
        texto, colorida, simples = (b['d'] for b in projeto.slides[0]['blocos'])
        self.assertEqual(texto['texto'], r'A \textbf{velocidade} $a**b$ e 2 ** 3')
        self.assertEqual(colorida['tikzMotor'], 'tex')
        self.assertNotIn('tikzMotor', simples)

    def test_ampliar_tikz_e_recusado(self):
        projeto = Projeto()
        projeto.executar('novo_slide', {'categoria': 'A'})
        with self.assertRaisesRegex(ValueError, 'transform shape'):
            projeto.executar('adicionar_bloco', {'tipo': 'figura', 'dados': {
                'tikz': r'\begin{tikzpicture}\draw (0,0)--(1,0);\end{tikzpicture}', 'escalaImagem': 1.5}})
