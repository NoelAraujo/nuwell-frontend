import json
import unittest

from harness import avaliar_eletronica, laboratorio_eletronica
from harness.blocos import nuwell


class Laboratorio(unittest.TestCase):
    def test_aula_offline(self):
        dados = laboratorio_eletronica.aula(2560, 1600)
        linhas = [json.dumps(b, ensure_ascii=False) for b in dados]
        nuwell.validar_offline('\n'.join(linhas) + '\n')
        slides = avaliar_eletronica.ler(linhas)
        self.assertEqual(len(slides), 12)
        for faixa in ['1-2', '3-6', '7-12']:
            blocos = avaliar_eletronica.selecionar(slides, faixa)
            self.assertFalse(list(avaliar_eletronica.alertas(blocos)))
        for indice, coluna in [(4, 1), (5, 2)]:
            pecas = slides[indice][coluna]['d']['montagem']['pecas']
            self.assertIn('elx-voltimetro', [p['peca'] for p in pecas])
            montagem = slides[indice][coluna]['d']['montagem']
            leitura, placa, geral = montagem['etapas']
            self.assertGreater(leitura['vista']['zoom'], 300)
            self.assertLess(leitura['vista']['panX'], 0)
            self.assertGreater(leitura['vista']['inclinacao'], 60)
            self.assertGreater(placa['vista']['zoom'], geral['vista']['zoom'])
            self.assertTrue(all(m['etapas'] == [1] for m in montagem['marcas']))
        led = slides[0][2]['d']['montagem']
        self.assertGreater(led['etapas'][0]['vista']['zoom'], 250)
        self.assertEqual({m['ancoras'][0]['peca'] for m in led['marcas']}, {'r1', 'd1'})
        for slide in slides:
            tipos = [b['T'] for b in slide]
            if 'cena3d' in tipos:
                self.assertTrue(set(tipos) <= {'titulo', 'figura', 'cena3d'})
        self.assertEqual([b['T'] for b in slides[9]], ['titulo', 'cena3d'])
        self.assertIn(r'\frac', slides[4][1]['d']['montagem']['etapas'][1]['nota'])
