import json
import unittest

from harness.agente import _escolher_ferramentas
from harness.blocos import Projeto
from harness.extensoes import grafos


def novo():
    p = Projeto()
    p.executar('novo_slide', {'categoria': 'Teste'})
    return p


def dados(p, ident):
    return next(r for r in map(json.loads, p.ndjson().splitlines()) if r.get('i') == ident)


def com_grafo():
    p = novo()
    p.executar('adicionar_bloco', {'tipo': 'grafos', 'dados': {'vertices': ['A', 'B', 'C'], 'arestas': ['A-B', 'B-C']}})
    return p


class Grafos(unittest.TestCase):
    def test_vertices_e_ligacoes_sem_reposicionar(self):
        p = com_grafo()
        antes = [(v['x'], v['y']) for v in dados(p, 'b1')['d']['vertices']]
        p.executar('grafo_vertices', {'vertices': ['A'], 'texto': 'Início', 'cor': 'vermelho', 'forma': 'cube'})
        p.executar('grafo_ligacoes', {'ligacoes': ['B-A'], 'texto': 'ponte', 'cor': '#00ff00'})
        d = dados(p, 'b1')['d']
        self.assertEqual([(v['x'], v['y']) for v in d['vertices']], antes)
        self.assertEqual((d['vertices'][0]['rotulo'], d['vertices'][0]['cor']), ('Início', '#c62828'))
        self.assertEqual(d['arestas'][0]['rotulo'], 'ponte')
        p.executar('grafo_vertices', {'vertices': ['D'], 'novo': True})
        p.executar('grafo_ligacoes', {'ligacoes': ['C-D'], 'novo': True, 'peso': 4})
        p.executar('grafo_vertices', {'vertices': ['B'], 'remover': True})
        d = dados(p, 'b1')['d']
        self.assertEqual([v['id'] for v in d['vertices']], ['A', 'C', 'D'])
        self.assertEqual([(a['de'], a['para']) for a in d['arestas']], [('C', 'D')])
        with self.assertRaises(ValueError):
            p.executar('grafo_vertices', {'vertices': ['Z'], 'cor': 'azul'})

    def test_opcoes(self):
        p = com_grafo()
        p.executar('grafo_ajustar', {'algoritmo': 'Kruskal', 'plano': '3d', 'nomes': 'numeros', 'por_etapas': True,
                                     'passo': 2, 'zoom': 1.5, 'cor_padrao': 'roxo'})
        b = dados(p, 'b1')
        self.assertEqual((b['d']['algoritmo'], b['d']['plano'], b['d']['nomes'], b['d']['modoInicial']),
                         ('Kruskal', '3d', 'numeros', 'demonstrar'))
        self.assertTrue(any(v['z'] for v in b['d']['vertices']))
        self.assertEqual(b['aparencia']['corSecundaria'], '#6a3fc4')

    def test_atividade_de_custo_acompanha_os_pesos(self):
        p = novo()
        p.executar('adicionar_bloco', {'tipo': 'grafos', 'dados': {'vertices': ['A', 'B', 'C'],
                                                                   'arestas': ['A-B:1', 'B-C:1', 'A-C:5']}})
        p.executar('grafo_atividade', {'tipo': 'custo', 'origem': 'A', 'destino': 'C'})
        self.assertEqual(dados(p, 'b2')['d']['gabarito'], ['A', 'B', 'C'])
        p.executar('grafo_ligacoes', {'ligacoes': ['A-C'], 'peso': 1})
        self.assertEqual(dados(p, 'b2')['d']['gabarito'], ['A', 'C'])

    def test_tikz_vira_grafo_e_volta(self):
        p = novo()
        tikz = ('\\begin{tikzpicture}\n\\node (a) at (0,0) {A};\n\\node (b) at (2,0) {B};\n\\draw[->] (a) -- (b);\n'
                '\\end{tikzpicture}')
        p.executar('adicionar_bloco', {'tipo': 'figura', 'dados': {'tikz': tikz}})
        p.executar('grafo_de_tikz', {})
        self.assertEqual(dados(p, 'b1')['T'], 'grafos')
        p.executar('grafo_de_tikz', {'restaurar': True})
        self.assertEqual(dados(p, 'b1')['d']['tikz'], tikz)


class Atividade(unittest.TestCase):
    def test_cria_e_altera_cada_modalidade(self):
        p = novo()
        p.executar('atividade_ajustar', {'modalidade': 'quiz', 'pergunta': '2+2?', 'opcoes': ['3', '4'], 'correta': '4'})
        p.executar('atividade_ajustar', {'nova_opcao': '5', 'segundos': 90, 'max_alunos': 40})
        p.executar('atividade_ajustar', {'remover_opcao': '1'})
        d = dados(p, 'b1')['d']
        self.assertEqual((d['opcoes'], d['indiceCorreto'], d['durationSeconds']), (['4', '5'], 0, 90))
        p.executar('atividade_ajustar', {'modalidade': 'votacao'})
        self.assertNotIn('indiceCorreto', dados(p, 'b1')['d'])
        p.executar('atividade_ajustar', {'modalidade': 'resposta-aberta', 'permite_imagem': True, 'max_caracteres': 300})
        d = dados(p, 'b1')['d']
        self.assertNotIn('opcoes', d)
        self.assertTrue(d['permiteImagem'])


class Formas(unittest.TestCase):
    def test_desenha_solidos_e_anima(self):
        p = novo()
        p.executar('formas_desenhar', {'itens': [{'nome': 'fonte', 'forma': 'cubo', 'texto': '9V'},
                                                 {'nome': 'r1', 'forma': 'cilindro', 'largura': 200, 'altura': 80},
                                                 {'nome': 'led', 'forma': 'esfera'}],
                                       'ligacoes': ['fonte>r1:i', 'r1--led'], 'um_por_passo': True})
        d = dados(p, 'b1')['d']
        self.assertEqual(d['passos'], 3)
        self.assertEqual(d['ligacoes'][0]['de'], 'fonte-frente')
        self.assertEqual(len(d['formas'][0]['base']['desenho']), 120)
        x = d['formas'][0]['base']['x']
        p.executar('formas_mudar', {'alvo': 'fonte', 'passo': 3, 'x': 100, 'cor': 'vermelho'})
        d = dados(p, 'b1')['d']
        self.assertNotEqual(d['formas'][0]['mud']['2']['x'], x)
        self.assertEqual(d['formas'][0]['mud']['2']['cor'], '#c62828')
        p.executar('formas_mudar', {'alvo': 'fonte>r1', 'tracejado': True, 'texto': 'corrente'})
        p.executar('formas_cena', {'inserir_depois': 1, 'fundo': 'escuro'})
        d = dados(p, 'b1')['d']
        self.assertEqual((d['passos'], d['fundo']), (4, 'escuro'))
        self.assertIn('3', d['formas'][0]['mud'])
        p.executar('formas_cena', {'apagar_passo': 2})
        p.executar('formas_mudar', {'alvo': 'led', 'remover': True})
        d = dados(p, 'b1')['d']
        self.assertEqual(d['passos'], 3)
        self.assertEqual(len(d['ligacoes']), 1)
        p.executar('formas_desenhar', {'bloco': 'b1', 'itens': [{'nome': 'nota', 'forma': 'texto', 'texto': 'Ok'}]})
        with self.assertRaises(ValueError):
            p.executar('formas_mudar', {'alvo': 'nada', 'cor': 'azul'})


class Oferta(unittest.TestCase):
    def test_entra_pelo_pedido_e_no_pedido_de_design(self):
        p = com_grafo()
        frase = 'mude a cor do vértice A'
        nomes = [f['function']['name'] for f in _escolher_ferramentas(p.ferramentas(frase), frase)]
        self.assertIn('grafo_vertices', nomes)
        self.assertTrue(grafos.DIRETO.search(frase))
        self.assertFalse(grafos.DIRETO.search('No segundo tópico, deixe o texto azul'))


    def test_atalho_da_atividade_de_caminho(self):
        frase = 'Crie uma atividade para marcarem o caminho de menor custo de A até D.'
        self.assertEqual(grafos.atalho(frase, {'grafos'}),
                         ('grafo_atividade', {'tipo': 'custo', 'origem': 'A', 'destino': 'D'}))
        self.assertIsNone(grafos.atalho('Explique o que é o caminho de menor custo.', {'grafos'}))
        self.assertIsNone(grafos.atalho(frase, {'lista'}))


if __name__ == '__main__':
    unittest.main()


class PedidoDeConteudo(unittest.TestCase):
    def test_mostre_um_codigo_nao_e_ajuste_de_visual(self):
        from harness import agente
        todas = Projeto().ferramentas()
        nomes = lambda pedido: {f['function']['name'] for f in agente._escolher_ferramentas(todas, pedido)}
        self.assertIn('adicionar_codigo', nomes('Mostre um código Python de busca em largura.'))
        self.assertNotIn('adicionar_codigo', nomes('Mostre o contador de slides.'))
