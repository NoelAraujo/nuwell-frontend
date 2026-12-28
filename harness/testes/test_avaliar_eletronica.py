import unittest

from harness.avaliar_eletronica import CRITERIOS, avaliar, selecionar


def montagem(*pecas):
    return {'montagem': {'pecas': [
        {'id': nome, 'peca': 'elx-' + tipo, 'params': params}
        for nome, tipo, params in (('f', 'fonte', {'tensao': 5}), ('r1', 'resistor', {'R': 1000}), *pecas)
    ]}}


class Avaliacao(unittest.TestCase):
    def test_localiza_rotulo_ausente_e_respeita_ids_locais(self):
        blocos = selecionar([
            [{'i': 'b1', 'd': {'itens': ['Label where each of the numbers are.']}}],
            [{'i': 'b1', 'd': {'tikz': r'\draw (0,0) to[R,l={$R_{1}$}] (2,0);'}}]
        ], '1-2')
        aviso, = avaliar(blocos)['alertas']
        self.assertEqual((aviso['slide'], aviso['bloco']), (1, 'b1'))
        blocos[(2, 'b1')]['tikz'] += r'\node at (0,0) {1};'
        self.assertFalse(avaliar(blocos)['alertas'])

    def test_divisor_com_gabarito_invertido(self):
        quiz = {'modalidade': 'quiz', 'pergunta': 'Qual a saída sem carga?',
                'opcoes': ['1,67 V', '3,33 V', '3333 mV'], 'indiceCorreto': 0}
        blocos = {(1, 'b1'): montagem(('r2', 'resistor', {'R': 2000})), (2, 'b2'): quiz}
        aviso, = avaliar(blocos)['alertas']
        self.assertIn('3.33 V', aviso['mensagem'])
        self.assertEqual(aviso['bloco'], 'b2')
        for i in (1, 2):
            quiz['indiceCorreto'] = i
            self.assertFalse(avaliar(blocos)['alertas'])

    def test_rc_troca_de_escala(self):
        blocos = {(1, 'b1'): montagem(('c1', 'capacitor-eletrolitico', {'C': 100})),
                  (2, 'b2'): {'cena': 'elx-cena-rc'}}
        aviso, = avaliar(blocos)['alertas']
        self.assertIn('100 ms', aviso['mensagem'])
        blocos[(2, 'b3')] = {'titulo': 'Segundo ensaio com gerador e capacitor de 1 µF'}
        self.assertFalse(avaliar(blocos)['alertas'])

    def test_aprovacao_exige_evidencias_sem_zeros_ou_pendencias(self):
        blocos = {(1, 'b1'): {'texto': 'Atividade'}}
        self.assertIsNone(avaliar(blocos)['total'])
        ficha = {k: {'nota': 2, 'slide': 1, 'bloco': 'b1', 'evidencia': k} for k in CRITERIOS}
        self.assertTrue(avaliar(blocos, ficha)['aprovado'])
        ficha['objetivo']['nota'] = 0
        self.assertFalse(avaliar(blocos, ficha)['aprovado'])
        ficha['objetivo']['slide'] = 2
        with self.assertRaisesRegex(ValueError, 'slide'):
            avaliar(blocos, ficha)
