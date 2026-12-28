import os
import unittest

from harness import globais
from harness.blocos import Projeto
from harness.catalogo import OPCOES


class TesteCatalogo(unittest.TestCase):
    def test_exemplos_sao_lidos_e_aceitos(self):
        area = os.environ.get('AREA')
        self.assertEqual(len(OPCOES), len({o['id'] for o in OPCOES}), 'id repetido')
        for o in OPCOES:
            if area and o['area'] != area:
                continue
            for frase, esperado in o['exemplos']:
                with self.subTest(id=o['id'], frase=frase):
                    achado = globais.no_catalogo(frase)
                    self.assertIsNotNone(achado, 'não reconheceu')
                    self.assertEqual((o['id'], esperado), (achado[0]['id'], achado[1]))
                    p = Projeto()
                    p.executar('novo_slide', {'categoria': 'x'})
                    if o['escopo'] in ('aula', 'slide'):
                        globais.aplicar_opcao(p, o, achado[1])


if __name__ == '__main__':
    unittest.main()
