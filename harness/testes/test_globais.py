import unittest

from harness.agente import executar
from harness.globais import decidir, interpretar, no_catalogo
from harness.ollama import Cancelamento
from harness.servidor import ProjetoProtegido
from testes.frases import base
from testes.test_precisao import Modelo


class TesteGlobais(unittest.TestCase):
    def test_le_o_pedido(self):
        casos = {
            'Ative o relógio, a apresentação tem duração de 33 minutos.': {'ativo': True, 'modo': 'duration', 'segundos': 1980},
            'Pode ativar o cronômetro com 1h30?': {'ativo': True, 'modo': 'duration', 'segundos': 5400},
            'A aula dura 50 minutos.': {'ativo': True, 'modo': 'duration', 'segundos': 3000},
            'Liga o relógio até terminar às 17:30.': {'ativo': True, 'modo': 'end-time', 'horarioFim': '17:30'},
            'Desligue o relógio.': {'ativo': False},
        }
        for frase, esperado in casos.items():
            self.assertEqual(esperado, interpretar(frase)[0]['cfg']['cronometro'], frase)
        self.assertEqual({'avancarAuto': False}, interpretar('Desative o avanço automático do cronômetro.')[0]['cfg']['cronometro'])
        self.assertEqual('11:30', interpretar('Mude o horário de término do cronômetro para 11:30.')[0]['cfg']['cronometro']['horarioFim'])
        self.assertEqual(('relativo', 120), interpretar('Aumente o cronômetro em 2 minutos.')[0]['cfg']['cronometro']['segundos'])
        self.assertIsNone(interpretar('Mude o modo do cronômetro para duração.'))
        self.assertEqual('dark', interpretar('Use o tema escuro.')[0]['cfg']['tema'])
        self.assertEqual('red', interpretar('Mude a cor de destaque para vermelho.')[0]['cfg']['acento'])
        for frase in ('Adicione um relógio no slide.', 'Quanto tempo dura a aula?', 'Pinte o título de vermelho.',
                      'Numere a lista.'):
            self.assertIsNone(interpretar(frase), frase)
        self.assertEqual(2, no_catalogo('No slide 26, mude o número de colunas do slide para 2.')[1])

    def test_termometro_como_base_do_layout_nao_liga_o_termometro(self):
        for frase in ('Mude o layout baseado no termômetro.', 'Mude o layout com base no termômetro.',
                      'Use o termômetro para mudar o layout.'):
            self.assertIsNone(interpretar(frase), frase)
            self.assertIsNone(decidir(frase, {'texto'}), frase)
        self.assertTrue(interpretar('Ative o termômetro.')[0]['cfg']['entropia'])
        self.assertFalse(interpretar('Desative o termômetro.')[0]['cfg']['entropia'])

    def test_cada_ordem_com_o_seu_verbo(self):
        cfg = interpretar('Ligue o relógio e desligue o contador de slides.')[0]['cfg']
        self.assertEqual(({'ativo': True}, False), (cfg['cronometro'], cfg['mostrarContador']))
        cfg = interpretar('Desligue o relógio e mostre o contador de slides.')[0]['cfg']
        self.assertEqual(({'ativo': False}, True), (cfg['cronometro'], cfg['mostrarContador']))
        self.assertTrue(interpretar('Ative o contador de slides sem mudar o tema.')[0]['cfg']['mostrarContador'])
        self.assertFalse(interpretar('Desligue o relógio, por favor, e o contador de slides.')[0]['cfg']['mostrarContador'])
        self.assertIn('30 segundo', interpretar('Aumente o relógio em 30 segundos.')[1][0])

    def test_nao_mexe_na_apresentacao_sem_pedido(self):
        for frase in ('Mostre o autor e o título.', 'Mude o autor da citação para Platão.'):
            self.assertIsNone(interpretar(frase), frase)
        self.assertIsNone(no_catalogo('Mude o tema do slide atual para escuro.'))

    def test_aplica_sem_modelo(self):
        p, eventos = base(), []
        executar(p, 'O professor está no slide 1 de 1.\n\nPedido do professor: Ative o relógio com 33 minutos.', 'm',
                 lambda t, **c: eventos.append(dict(c, tipo=t)), Cancelamento(), Modelo())
        self.assertEqual(1980, p.cabecalho['cfg']['cronometro']['segundos'])
        self.assertIn('33 minuto', eventos[-1]['mensagem'])

    def test_funciona_com_o_projeto_do_servidor(self):
        p, eventos = base(), []
        fim = executar(ProjetoProtegido(p), 'Mude a margem para 4.', 'm',
                             lambda t, **c: eventos.append(dict(c, tipo=t)), Cancelamento(), Modelo())
        self.assertEqual(4, p.cabecalho['ap']['margem'], fim)


if __name__ == '__main__':
    unittest.main()
