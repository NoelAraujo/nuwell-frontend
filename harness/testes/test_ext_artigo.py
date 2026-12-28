import json
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from harness import agente, blocos, extensoes  # noqa: E402
from harness.extensoes import artigo  # noqa: E402


def linha(texto, y, x=0.1, largura=0.35, altura=0.012):
    return {'t': texto, 'x': x, 'y': y, 'l': largura, 'a': altura}


# Duas colunas na primeira página; a conclusão está na segunda.
PAGINA_1 = [
    linha('Um estudo sobre filas', 0.05, 0.2, 0.6, 0.03),
    linha('Abstract', 0.12),
    linha('This paper studies the behav-', 0.14),
    linha('ior of queues under heavy load.', 0.155),
    linha('1 Introduction', 0.19, altura=0.016),
    linha('Queues appear everywhere in computing.', 0.21),
    linha('2 Methods', 0.12, 0.55),
    linha('We simulate one million arrivals.', 0.14, 0.55),
]
PAGINA_2 = [
    linha('4 Results', 0.10, altura=0.016),
    linha('Latency grows without bound near saturation.', 0.12),
    linha('5. Conclusion', 0.18, altura=0.016),
    linha('Keeping utilisation below eighty percent', 0.20),
    linha('avoids collapse.', 0.215),
    linha('References', 0.26, altura=0.016),
    linha('[1] Kleinrock, L. Queueing systems.', 0.28),
]


def projeto(paginas=(PAGINA_1, PAGINA_2), texto=True):
    p = blocos.Projeto()
    p.executar('novo_slide', {'categoria': 'Artigo'})
    p.executar('adicionar_bloco', {'tipo': 'artigo', 'dados': {'titulo': 'Filas'}})
    p.slides[0]['blocos'][0]['d']['paginas'] = [
        {'id': 'pag-%d' % n, 'imagem': 'imagens/p%d.png' % n, **({'linhas': l} if texto else {})}
        for n, l in enumerate(paginas, 1)]
    return p


def dados(p, slide=0):
    return p.slides[slide]['blocos'][0]['d']


class Artigo(unittest.TestCase):
    def test_destaca_secoes_pelo_texto(self):
        p = projeto()
        p.executar('destacar_no_artigo', {'trechos': ['resumo', 'a conclusão']})
        resumo, conclusao = dados(p)['destaques']
        self.assertEqual((resumo['pagina'], resumo['legenda']), ('pag-1', 'Resumo'))
        self.assertEqual((conclusao['pagina'], conclusao['ordem']), ('pag-2', 2))
        # Do título até a linha antes da próxima seção, sem invadir a outra coluna.
        area = resumo['area']
        self.assertAlmostEqual(area['y'], 0.116)
        self.assertAlmostEqual(area['y'] + area['altura'], 0.171)
        self.assertLess(area['x'] + area['largura'], 0.5)
        self.assertAlmostEqual(conclusao['area']['y'] + conclusao['area']['altura'], 0.231)

    def test_frase_hifenizada_e_palavras_proximas(self):
        p = projeto()
        p.executar('destacar_no_artigo', {'trechos': ['behavior of queues', 'latency grows bound saturation'],
                                          'legendas': ['O problema']})
        primeiro, segundo = dados(p)['destaques']
        self.assertAlmostEqual(primeiro['area']['y'], 0.136)
        self.assertEqual(primeiro['legenda'], 'O problema')
        self.assertEqual(segundo['pagina'], 'pag-2')

    def test_nao_inventa_trecho_nem_area(self):
        p = projeto()
        antes = p.ndjson()
        with self.assertRaisesRegex(ValueError, 'Seções encontradas: Resumo'):
            p.executar('destacar_no_artigo', {'trechos': ['resumo', 'blockchain quântico na agricultura']})
        with self.assertRaisesRegex(ValueError, 'destacar_no_artigo'):
            p.executar('alterar_bloco', {'bloco': 'b1', 'dados': {'destaques': [
                {'id': 'x', 'pagina': 'pag-1', 'area': {'x': 0, 'y': 0, 'largura': 1, 'altura': 1}}]}})
        self.assertEqual(p.ndjson(), antes)
        with self.assertRaisesRegex(ValueError, 'importar o PDF de novo'):
            projeto(texto=False).executar('destacar_no_artigo', {'trechos': ['resumo']})

    def test_limite_ordem_remocao_e_legendas(self):
        p = projeto()
        p.executar('destacar_no_artigo', {'trechos': ['resumo', 'método', 'resultados']})
        with self.assertRaisesRegex(ValueError, 'no máximo 3'):
            p.executar('destacar_no_artigo', {'trechos': ['conclusão']})
        p.executar('arrumar_destaques', {'ordem': [3, 1, 2], 'remover': [2], 'legendas': ['Achado', '']})
        primeiro, segundo = dados(p)['destaques']
        self.assertEqual((primeiro['legenda'], primeiro['ordem'], primeiro['pagina']), ('Achado', 1, 'pag-2'))
        self.assertNotIn('legenda', segundo)

    def test_visual_e_leitura(self):
        p = projeto()
        p.executar('configurar_artigo', {'estilo': 'dossiê', 'entorno': 'laboratório', 'zoom': '1,5',
                                         'desfoque': 8, 'por_etapas': False})
        d = dados(p)
        self.assertEqual((d['estilo'], d['entorno'], d['zoom'], d['desfoque'], d['porEtapas']),
                         ('dossie', 'laboratorio', 1.5, 8, False))
        with self.assertRaises(ValueError):
            p.executar('configurar_artigo', {'zoom': 9})
        visto = p.executar('ver_artigo', {})
        self.assertIn('Conclusão (p2)', visto)
        self.assertIn('p2: Latency', p.executar('ver_artigo', {'procurar': 'latency'}))
        self.assertIn('one million', p.executar('ver_artigo', {'secao': 'metodologia'}))
        self.assertNotIn('linhas', p.executar('ver_aula', {'bloco': 'b1'}))

    def test_seminario_um_slide_por_secao(self):
        p = projeto()
        p.definir_trava(True)
        p.executar('seminario_do_artigo', {})
        self.assertEqual([s['d']['categoria'] for s in p.slides[1:]],
                         ['Resumo', 'Introdução', 'Método', 'Resultados', 'Conclusão'])
        conclusao = dados(p, 5)
        self.assertEqual([pg['id'] for pg in conclusao['paginas']], ['pag-2'])
        self.assertEqual(conclusao['destaques'][0]['legenda'], 'Conclusão')
        self.assertIn('eighty percent', p.slides[5]['d']['notes'])
        self.assertEqual(len({b['i'] for s in p.slides for b in s['blocos']}), 6)
        blocos.nuwell.validar_offline(p.ndjson())


class Pedidos(unittest.TestCase):
    def test_atalho_so_quando_nao_ha_duvida(self):
        self.assertEqual(extensoes.atalho('Destaque o resumo e a conclusão.', {'artigo'}),
                         ('destacar_no_artigo', {'trechos': ['Resumo', 'Conclusão']}))
        self.assertEqual(extensoes.atalho('Faça um seminário com este artigo', {'artigo'}),
                         ('seminario_do_artigo', {}))
        self.assertIsNone(artigo.atalho('destaque o resumo em amarelo', {'artigo'}))
        self.assertIsNone(artigo.atalho('destaque o resumo', {'texto'}))

    def test_ferramentas_sobrevivem_ao_filtro_de_design(self):
        p = projeto()
        nomes = {f['function']['name'] for f in agente._escolher_ferramentas(
            p.ferramentas('mude o entorno do artigo'), 'mude o entorno do artigo')}
        self.assertIn('configurar_artigo', nomes)

    def test_pedido_sobre_o_artigo_nao_cai_nas_tarefas_sem_o_texto(self):
        for frase in ('crie um quiz sobre o resultado do artigo', 'crie um slide explicando o método do artigo'):
            self.assertTrue(artigo.EXISTENTE.search(frase), frase)
        self.assertFalse(artigo.EXISTENTE.search('crie um quiz sobre filas'))

    def test_agente_destaca_sem_chamar_o_modelo(self):
        class Cliente:
            def capacidades(self, modelo):
                return ['tools']

            def chat(self, corpo, cancelamento):
                raise AssertionError('o modelo não devia ser chamado')

        class Sinal:
            cancelado = False

            def conferir(self):
                pass

        p, eventos = projeto(), []
        estado = agente.executar(p, 'destaque o resumo', 'm', lambda t, **c: eventos.append(t), Sinal(), Cliente())
        self.assertEqual(estado, 'concluido', json.dumps(eventos))
        self.assertEqual(len(dados(p)['destaques']), 1)


if __name__ == '__main__':
    unittest.main()
