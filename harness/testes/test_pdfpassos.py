"""Simulação de busca em grafo no PDF -> passo a passo nativo do bloco de grafos."""
import unittest

from harness import pdfpassos

AZUL, ROSA, OURO = '#87cfff', '#ff7f7f', '#ffd600'
ONDE = {'0': (-7, 0), '2': (-2, 4), '3': (-2, -4), '4': (2, 0)}
ARCOS = [('0', '3'), ('0', '4'), ('0', '2'), ('2', '4'), ('3', '4')]


def pagina(n, titulo, cores, pesos=None, texto='', linhas=()):
    dados = {'vertices': [{'id': i, 'x': x, 'y': y, 'z': 0, 'tamanho': 1.6} for i, (x, y) in ONDE.items()],
             'arestas': [{'de': a, 'para': b, 'peso': (pesos or {}).get((a, b), 1)} for a, b in ARCOS],
             'dirigido': True, 'pesos': bool(pesos), 'plano': '2d'}
    return {'n': n, 'escaneada': False, 'texto': texto or titulo, 'linhas': [{'texto': t} for t in (titulo, *linhas)],
            'nativos': [{'tipo': 'grafos', 'cheios': cores, 'dados': dados}]}


def simular(titulos, visitas, inicio=1, **extra):
    """Uma página branca, uma toda azul e uma por visita."""
    cores = dict.fromkeys(ONDE, AZUL)
    saida = [dict.fromkeys(ONDE), dict(cores)]
    for v in visitas:
        cores[v] = ROSA
        saida.append(dict(cores))
    return [pagina(inicio + i, titulos(i), c, **extra) for i, c in enumerate(saida)]


class TestPassos(unittest.TestCase):
    def test_dfs_vira_um_bloco_com_a_ordem_do_professor(self):
        ps = simular(lambda i: 'dfs(G, %d)' % i, '0243')
        pdfpassos.marcar(ps)
        s = ps[0]['passos']
        self.assertTrue(all(p['passos'] is s for p in ps))
        d = s['dados']
        self.assertEqual((d['algoritmo'], d['origem'], d['destino'], d['porEtapas']), ('DFS', '0', '', True))
        self.assertEqual(pdfpassos.percorrer(d), list('0243'))
        self.assertEqual(s['paginas'], (1, 6))

    def test_tabela_da_fila_ao_lado_nao_desmonta_a_simulacao(self):
        grafo, tabela = {'tipo': 'grafos'}, {'tipo': 'tabela'}
        self.assertIs(pdfpassos._grafo({'nativos': [grafo, tabela]}), grafo)
        self.assertIsNone(pdfpassos._grafo({'nativos': [grafo, dict(grafo)]}))

    def test_desenho_de_volta_ao_comeco_e_outra_simulacao(self):
        ps = simular(lambda i: 'DFSpaths(G, 0)', '0243') + simular(lambda i: 'DFSpaths(G, 2)', '24', 7)
        pdfpassos.marcar(ps)
        self.assertEqual([p['passos']['dados']['origem'] for p in ps], ['0'] * 6 + ['2'] * 4)

    def test_nome_do_algoritmo_pode_estar_no_slide_anterior(self):
        antes = {'n': 1, 'escaneada': False, 'texto': 'A busca em largura (BFS)', 'linhas': [], 'nativos': []}
        ps = [antes] + simular(lambda i: 'Simulação', '0324', 2)
        pdfpassos.marcar(ps)
        self.assertNotIn('passos', antes)
        self.assertEqual(ps[1]['passos']['dados']['algoritmo'], 'BFS')

    def test_ordem_que_o_site_nao_repete_fica_como_esta(self):
        ps = simular(lambda i: 'dfs(G, 0)', '0324')  # do 3 a busca em profundidade desceria ao 4
        pdfpassos.marcar(ps)
        self.assertFalse(any('passos' in p for p in ps))

    def test_sem_algoritmo_ou_com_explicacao_fica_como_esta(self):
        for ps in (simular(lambda i: 'Exemplo', '0243'),
                   simular(lambda i: 'dfs(G, 0)', '0243', linhas=['Um arco liga dois vértices do digrafo'])):
            pdfpassos.marcar(ps)
            self.assertFalse(any('passos' in p for p in ps))

    def test_dijkstra_usa_os_pesos_e_a_ordem_em_que_os_vertices_fecham(self):
        pesos = {('0', '3'): 2, ('0', '4'): 4, ('0', '2'): 7, ('2', '4'): 1, ('3', '4'): 1}
        ps = simular(lambda i: 'Dijkstra', '0342', pesos=pesos)
        cores = dict(ps[-1]['nativos'][0]['cheios'])
        for n, v in enumerate('0342', 7):
            cores[v] = OURO
            ps.append(pagina(n, 'Dijkstra', dict(cores), pesos))
        pdfpassos.marcar(ps)
        d = ps[0]['passos']['dados']
        self.assertEqual((d['algoritmo'], d['pesos'], pdfpassos.percorrer(d)), ('Dijkstra', True, list('0342')))
        self.assertEqual({(a['de'], a['para']): a['peso'] for a in d['arestas']}, pesos)


if __name__ == '__main__':
    unittest.main()
