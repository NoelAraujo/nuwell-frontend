import unittest

from harness import extensoes
from harness.agente import _escolher_ferramentas
from harness.blocos import EXEMPLOS, Projeto
from harness.extensoes import texto_rico


def novo():
    p = Projeto()
    p.executar('novo_slide', {'categoria': 'Teste'})
    return p


class TextoRico(unittest.TestCase):
    def test_colore_e_troque_cor_de_um_trecho(self):
        p = novo()
        p.executar('adicionar_texto', {'texto': 'A energia cinética é a energia do movimento.'})
        p.executar('formatar_trecho', {'bloco': 'b1', 'campo': 'texto', 'trecho': 'cinética',
                                       'cor': '#c62828'})
        campos = p.slides[0]['blocos'][0]['d']
        self.assertEqual(campos['texto'], 'A energia \\textcolor{#c62828}{cinética} é a energia do movimento.')
        p.executar('formatar_trecho', {'bloco': 'b1', 'campo': 'texto', 'trecho': 'cinética',
                                       'cor': '#2563eb'})
        self.assertEqual(campos['texto'], 'A energia \\textcolor{#2563eb}{cinética} é a energia do movimento.')
        p.executar('formatar_trecho', {'bloco': 'b1', 'campo': 'texto', 'trecho': 'energia do movimento',
                                       'marcador': '#fde047'})
        self.assertIn('\\colorbox{#fde047}{energia do movimento}', campos['texto'])

    def test_lista_e_titulo(self):
        p = novo()
        p.executar('adicionar_lista', {'titulo': 'Definições',
                                        'itens': ['Equação linear: reta.', 'Sistema: conjunto.']})
        p.executar('formatar_trecho', {'bloco': 'b1', 'trecho': 'Equação linear', 'marcador': '#fde047'})
        self.assertEqual(p.slides[0]['blocos'][0]['d']['itens'][0],
                         '\\colorbox{#fde047}{Equação linear}: reta.')
        p.executar('adicionar_bloco', {'tipo': 'titulo',
                                        'dados': {'titulo': 'A energia cinética', 'subtitulo': 'Tema'}})
        p.executar('formatar_trecho', {'bloco': 'b2', 'trecho': 'energia', 'cor': 'destaque'})
        runs = p.slides[0]['blocos'][1]['d']['titulo']
        self.assertIn({'t': 'energia', 'a': {'accent': True}}, runs)

    def test_varios_tipos_de_bloco(self):
        casos = [
            ('texto', 'texto', 'busca'),
            ('caixa', 'texto', 'ordem'),
            ('citacao', 'texto', 'Simplicidade'),
            ('tabela', 'cabecalhos.0', 'Vértice'),
            ('atividade', 'pergunta', 'estrutura'),
            ('timeline', 'eventos.0.titulo', 'Zuse'),
            ('equacao', 'legenda', 'Custo'),
        ]
        for tipo, campo, trecho in casos:
            with self.subTest(tipo=tipo):
                p = novo()
                p.executar('adicionar_bloco', {'tipo': tipo, 'dados': EXEMPLOS[tipo]})
                p.executar('formatar_trecho', {'bloco': 'b1', 'campo': campo, 'trecho': trecho, 'cor': 'azul'})
                self.assertIn('\\textcolor{', p.ndjson())

    def test_titulo_com_latex_nao_perde_a_formula(self):
        p = novo()
        p.executar('adicionar_bloco', {'tipo': 'titulo', 'dados': {'titulo': 'Energia $E=mc^2$'}})
        with self.assertRaisesRegex(ValueError, 'LaTeX'):
            p.executar('formatar_trecho', {'bloco': 'b1', 'trecho': 'Energia', 'cor': 'azul'})

    def test_recusa_codigo_e_equacao_anotada(self):
        p = novo()
        p.executar('adicionar_codigo', {'linguagem': 'python', 'codigo': 'x = 1 # energia'})
        with self.assertRaisesRegex(ValueError, 'código'):
            p.executar('formatar_trecho', {'bloco': 'b1', 'campo': 'codigo', 'trecho': 'energia', 'cor': 'azul'})
        p = novo()
        p.executar('adicionar_formula', {'latex': 'E = mc^2'})
        p.executar('anotar_equacao', {'bloco': 'b1', 'trecho': 'mc^2', 'titulo': 'Massa'})
        with self.assertRaisesRegex(ValueError, 'anotações'):
            p.executar('formatar_trecho', {'bloco': 'b1', 'campo': 'latex', 'trecho': 'E', 'cor': 'azul'})

    def test_ferramenta_disponivel_para_colorir_trecho(self):
        p = novo()
        pedido = 'Pinte a palavra energia de vermelho no texto.'
        nomes = {f['function']['name'] for f in _escolher_ferramentas(p.ferramentas(pedido), pedido)}
        self.assertIn('formatar_trecho', nomes)


    def test_bulk_colore_o_termo_em_cada_slide_sem_pintar_o_resto(self):
        p = novo()
        for indice in range(3):
            if indice:
                p.executar('novo_slide', {'categoria': 'Definições'})
            p.executar('adicionar_bloco', {'tipo': 'lista', 'dados': {
                'titulo': 'Definições', 'itens': ['Equação linear: uma igualdade.']}})
        p.executar('formatar_trecho_em_slides',
                   {'slides': 'todas', 'trecho': 'Definicoes', 'cor': 'destaque'})
        for slide in p.slides:
            bloco = slide['blocos'][0]
            self.assertEqual(bloco['d']['titulo'], '\\textcolor{var(--harmonia-text-0)}{Definições}')
            self.assertEqual(bloco['d']['itens'], ['Equação linear: uma igualdade.'])
            self.assertIsNone(bloco.get('aparencia'))

    def test_atalho_do_termo_entre_aspas_em_cada_slide(self):
        frase = ('quero q faça "Definiçoes" de cada slide, ficar com a cor de destaque, '
                 'o resto do texto permanesse igual')
        self.assertEqual(texto_rico.atalho(frase, {'lista'}),
                         ('formatar_trecho_em_slides',
                          {'slides': 'todas', 'trecho': 'Definiçoes', 'cor': 'destaque'}))
        self.assertEqual(extensoes.atalho(frase, {'lista'}), texto_rico.atalho(frase, {'lista'}))
        self.assertIsNone(texto_rico.atalho('quero q faça "Definições" ficar com a cor de destaque', {'lista'}))
        p = novo()
        p.executar('adicionar_bloco', {'tipo': 'lista', 'dados': {
            'titulo': 'Definições', 'itens': ['Equação linear: uma igualdade.']}})
        nome, args = texto_rico.atalho(frase, {'lista'})
        p.executar(nome, args)
        self.assertEqual(p.slides[0]['blocos'][0]['d']['titulo'],
                         '\\textcolor{var(--harmonia-text-0)}{Definições}')
        self.assertEqual(p.slides[0]['blocos'][0]['d']['itens'], ['Equação linear: uma igualdade.'])

    def test_ferramentas_avancadas_aparecem_juntas(self):
        p = novo()
        pedido = ('Converta a equação em gráfico, adicione uma anotação na equação, '
                  'pinte a palavra energia de vermelho e faça uma dedução.')
        nomes = {f['function']['name'] for f in _escolher_ferramentas(p.ferramentas(pedido), pedido)}
        for nome in ('formatar_trecho', 'formatar_trecho_em_slides', 'anotar_equacao', 'procurar_opcoes', 'grafico_da_equacao',
                     'criar_deducao', 'ver_campos', 'definir_campo'):
            self.assertIn(nome, nomes)


class Anotacoes(unittest.TestCase):
    def test_adiciona_anotacoes_com_alvos_e_ids(self):
        p = novo()
        p.executar('adicionar_formula', {'latex': 'E = mc^2', 'legenda': 'Energia'})
        p.executar('anotar_equacao', {'bloco': 'b1', 'trecho': 'mc^2', 'titulo': 'Energia de repouso',
                                      'texto': 'massa vezes c ao quadrado'})
        p.executar('anotar_equacao', {'bloco': 'b1', 'trecho': 'E', 'titulo': 'Energia total'})
        doc = p.slides[0]['blocos'][0]['d']['anotacoesEquacao']
        self.assertEqual([a['id'] for a in doc['alvos']], ['a1', 'a2'])
        self.assertEqual([c['id'] for c in doc['comentarios']], ['c1', 'c2'])
        self.assertEqual((doc['alvos'][0]['seletor']['inicio'], doc['alvos'][0]['seletor']['fim']), (4, 8))
        self.assertEqual(doc['comentarios'][0]['texto'], 'massa vezes c ao quadrado')

    def test_recusa_trecho_ausente_ou_repetido(self):
        p = novo()
        p.executar('adicionar_formula', {'latex': 'x + x = 2x'})
        with self.assertRaisesRegex(ValueError, 'aparece 3'):
            p.executar('anotar_equacao', {'bloco': 'b1', 'trecho': 'x', 'titulo': 'X'})
        with self.assertRaisesRegex(ValueError, 'não aparece'):
            p.executar('anotar_equacao', {'bloco': 'b1', 'trecho': 'y', 'titulo': 'Y'})

    def test_ferramenta_disponivel_para_anotacao(self):
        p = novo()
        pedido = 'Adicione uma anotação na equação explicando a massa.'
        nomes = {f['function']['name'] for f in _escolher_ferramentas(p.ferramentas(pedido), pedido)}
        self.assertIn('anotar_equacao', nomes)
        self.assertIn('criar_deducao', {f['function']['name']
                                        for f in _escolher_ferramentas(p.ferramentas('Crie uma dedução passo a passo.'),
                                                                       'Crie uma dedução passo a passo.')})


class OpcoesDosBlocos(unittest.TestCase):
    def test_grafico_da_equacao_e_opcoes(self):
        p = novo()
        p.executar('adicionar_formula', {'latex': 'E = mc^2'})
        p.executar('grafico_da_equacao', {'bloco': 'b1'})
        self.assertTrue(p.slides[0]['blocos'][0]['d']['grafico']['ativo'])
        texto = p.executar('procurar_opcoes', {'consulta': 'cor do gráfico', 'bloco': 'equacao'})
        self.assertIn('gráfico', texto)
        self.assertIn('grafico.opcoes', texto)

    def test_define_uma_opcao_do_grafico_pelo_caminho(self):
        p = novo()
        p.executar('adicionar_formula', {'latex': 'E = mc^2'})
        p.executar('grafico_da_equacao', {'bloco': 'b1'})
        p.executar('definir_campo', {'alvo': 'b1', 'campo': 'grafico.titulo', 'valor': 'Energia'})
        p.executar('definir_campo', {'alvo': 'b1', 'campo': 'grafico.opcoes.palette', 'valor': 'viridis'})
        grafico = p.slides[0]['blocos'][0]['d']['grafico']
        self.assertEqual(grafico['titulo'], 'Energia')
        self.assertEqual(grafico['opcoes']['palette'], 'viridis')

    def test_consulta_ampla_resume_e_filtra(self):
        p = novo()
        p.executar('adicionar_formula', {'latex': 'E = mc^2'})
        amplo = p.executar('procurar_opcoes', {'consulta': 'gráfico', 'bloco': 'equacao'})
        self.assertIn('Refine a consulta', amplo)
        tema = p.executar('procurar_opcoes', {'consulta': 'tema', 'bloco': 'aula'})
        self.assertIn('cfg.tema', tema)
        self.assertNotIn('Sistema linear', tema)

    def test_opcoes_disponiveis_para_grafos(self):
        p = novo()
        pedido = 'Quais opções podem ser editadas no gráfico?'
        nomes = {f['function']['name'] for f in _escolher_ferramentas(p.ferramentas(pedido), pedido)}
        self.assertIn('procurar_opcoes', nomes)
        self.assertIn('grafico_da_equacao', nomes)


if __name__ == '__main__':
    unittest.main()
