import json
import unittest

from harness.agente import _escolher_ferramentas

from harness import blocos
from harness.blocos import EXEMPLOS, TIPOS, Projeto, nuwell


def novo():
    p = Projeto()
    p.executar('novo_slide', {'categoria': 'Teste'})
    return p


def registros(p):
    return [json.loads(x) for x in p.ndjson().splitlines()]


def bloco(p, ident='b1'):
    return next(r for r in registros(p) if r.get('i') == ident)


def grade(p, n=0):
    return p.slides[n]['g']


class Tipos(unittest.TestCase):
    def test_todo_tipo_tem_exemplo_aceito(self):
        self.assertEqual(set(TIPOS), set(EXEMPLOS))
        self.assertEqual(len(TIPOS), 24)
        for tipo in TIPOS:
            with self.subTest(tipo):
                p = novo()
                texto = p.executar('descrever_bloco', {'tipo': tipo})
                exemplo = json.loads(texto.rsplit('dados=', 1)[1][:-1])
                p.executar('adicionar_bloco', {'tipo': tipo, 'dados': exemplo})
                nuwell.validar_offline(p.ndjson())
                self.assertEqual(p.resumo()['slides'][0]['blocos'][0]['tipo'], tipo)

    def test_todos_no_mesmo_slide_e_recarregar(self):
        p = novo()
        for tipo in TIPOS:
            p.executar('adicionar_bloco', {'tipo': tipo, 'dados': EXEMPLOS[tipo]})
        outro = Projeto(p.ndjson())
        self.assertEqual(outro.ndjson(), p.ndjson())
        self.assertEqual(outro.resumo(), p.resumo())

    def test_modalidades_da_atividade(self):
        p = novo()
        p.executar('adicionar_bloco', {'tipo': 'votacao', 'dados': {'pergunta': 'Sim?', 'opcoes': ['a', 'b']}})
        p.executar('adicionar_bloco', {'tipo': 'resposta-aberta', 'dados': {'pergunta': 'Explique.'}})
        p.executar('adicionar_bloco', {'tipo': 'grafos', 'dados': EXEMPLOS['grafos']})
        p.executar('adicionar_bloco', {'tipo': 'sequencia-grafo', 'dados': {'pergunta': 'Ordem?'}})
        self.assertEqual(bloco(p, 'b4')['d']['gabarito'], ['A', 'B', 'C', 'D'])
        self.assertEqual(bloco(p, 'b4')['d']['referencias'], ['b3'])

    def test_descricoes_de_detalhes(self):
        p = novo()
        for tipo in ('slide', 'aula', 'aparencia', 'aparencia.titulo', 'slide.fundo', 'aula.entorno', 'tabela.grafico',
                     'equacao.anotacoesEquacao', 'formas.formas', 'cena3d:fisica', 'figura.figuraModelo'):
            with self.subTest(tipo):
                self.assertTrue(p.executar('descrever_bloco', {'tipo': tipo}))
        for tipo in TIPOS:
            self.assertLess(len(p.executar('descrever_bloco', {'tipo': tipo})), 2600, tipo)

    def test_todas_as_cenas(self):
        p = novo()
        for cena in blocos.RAMOS['cena3d']['properties']['d']['x-nuwell-cenas']:
            p.executar('adicionar_bloco', {'tipo': 'cena3d', 'dados': {'cena': cena['id']}})


class Edicao(unittest.TestCase):
    def test_alterar_e_apagar_campo(self):
        p = novo()
        p.executar('adicionar_codigo', {'linguagem': 'python', 'codigo': 'x = 1', 'titulo': 'T'})
        p.executar('alterar_bloco', {'bloco': 'b1', 'dados': {'codigo': 'x = 2', 'titulo': None}})
        self.assertEqual(bloco(p)['d'], {'linguagem': 'python', 'codigo': 'x = 2'})

    def test_mudar_modalidade(self):
        p = novo()
        p.executar('adicionar_quiz', {'pergunta': 'q', 'opcoes': ['a', 'b'], 'indiceCorreto': 1})
        p.executar('alterar_bloco', {'bloco': 'b1', 'dados': {'modalidade': 'votacao'}})
        self.assertNotIn('indiceCorreto', bloco(p)['d'])

    def test_remover_mantem_a_grade(self):
        p = novo()
        for n in range(4):
            p.executar('adicionar_texto', {'texto': 't%d' % n})
        p.executar('configurar_slide', {'config': {'colunas': 2}})
        self.assertEqual(grade(p)['areas'], [['b1', 'b2'], ['b3', 'b4']])
        for ident in ('b2', 'b4', 'b1', 'b3'):
            p.executar('remover_bloco', {'bloco': ident})
            nuwell.validar_offline(p.ndjson())
        self.assertEqual(grade(p)['areas'], [['.']])
        p.executar('adicionar_texto', {'texto': 'de novo'})
        self.assertEqual(grade(p)['areas'], [['b1']])
        self.assertTrue(grade(p)['rolagem'])

    def test_grade_manual_e_mover(self):
        p = novo()
        for n in range(3):
            p.executar('adicionar_texto', {'texto': 't%d' % n})
        p.executar('configurar_slide', {'config': {'grade': [['b1', 'b2'], ['b3', 'b3']], 'linhas': ['2', '1']}})
        p.executar('adicionar_texto', {'texto': 'quarto'})
        self.assertEqual(grade(p)['areas'][-1], ['b4', 'b4'])
        p.executar('mover', {'bloco': 'b4', 'posicao': 1})
        self.assertEqual(grade(p)['areas'], [['b4', 'b1'], ['b2', 'b2'], ['b3', 'b3']])
        p.executar('novo_slide', {'categoria': 'Dois'})
        p.executar('mover', {'slide': '2', 'posicao': '1'})
        self.assertEqual(p.resumo()['slides'][0]['categoria'], 'Dois')
        p.executar('remover_slide', {'slide': 's0000002'})
        self.assertEqual(len(p.resumo()['slides']), 1)

    def test_referencia_do_grafo(self):
        p = Projeto()
        p.executar('adicionar_grafo_com_atividade', {'vertices': list('ABC'), 'arestas': ['A-B', 'B-C'], 'pergunta': 'Ordem?'})
        with self.assertRaisesRegex(ValueError, 'Remova a atividade'):
            p.executar('remover_bloco', {'bloco': 'b1'})
        p.executar('remover_bloco', {'bloco': 'b2'})
        p.executar('remover_bloco', {'bloco': 'b1'})

    def test_vazio_e_carregado(self):
        vazio = Projeto()
        nuwell.validar_offline(vazio.ndjson())
        self.assertEqual(Projeto(vazio.ndjson()).resumo()['slides'], [])
        p = novo()
        p.executar('adicionar_texto', {'texto': 'oi'})
        q = Projeto(p.ndjson())
        q.executar('adicionar_texto', {'texto': 'mais'})
        self.assertEqual([b['id'] for b in q.resumo()['slides'][0]['blocos']], ['b1', 'b2'])
        with self.assertRaises(ValueError):
            Projeto('lixo')

    def test_ver_aula(self):
        p = novo()
        p.executar('adicionar_texto', {'texto': 'conteúdo'})
        self.assertIn('b1 texto "conteúdo"', p.executar('ver_aula', {}))
        self.assertIn('conteúdo', p.executar('ver_aula', {'bloco': 'b1'}))
        self.assertIn('grade', p.executar('ver_aula', {'slide': '1'}))


class Erros(unittest.TestCase):
    def test_atomicidade_e_mensagens(self):
        p = novo()
        p.executar('adicionar_texto', {'texto': 'oi'})
        antes = p.ndjson()
        casos = [
            ('adicionar_quiz', {'pergunta': 'x', 'opcoes': ['só uma'], 'indiceCorreto': 5}, 'opcoes'),
            ('adicionar_bloco', {'tipo': 'texto', 'dados': {'corpo': 'x'}}, 'Campos aceitos: texto'),
            ('adicionar_bloco', {'tipo': 'nada', 'dados': {}}, 'Tipos:'),
            ('alterar_bloco', {'bloco': 'b9', 'dados': {'texto': 'x'}}, 'b1'),
            ('alterar_bloco', {'bloco': 'b1', 'aparencia': {'corTexto': 'azul'}}, 'rrggbb'),
            ('adicionar_grafo_com_atividade', {'vertices': list('ABC'), 'arestas': ['A-B'], 'destino': 'C', 'pergunta': 'q'}, 'alcançável'),
            ('adicionar_grafo_com_atividade', {'vertices': list('ABC'), 'arestas': ['A-Z'], 'pergunta': 'q'}, 'A-Z'),
            ('configurar_slide', {'config': {'grade': [['b1', 'x']]}}, 'não é bloco'),
            ('configurar_slide', {'config': {'transicao': 'girar'}}, 'fade'),
            ('configurar_aula', {'config': {'cor': 'x'}}, 'Aceitas'),
            ('configurar_aula', {'config': {'margem': 99}}, 'no máximo'),
            ('adicionar_bloco', {'tipo': 'timeline', 'dados': 'não é json'}, 'objeto'),
            ('adicionar_bloco', {'tipo': 'tabela', 'dados': {'cabecalhos': ['a'], 'linhas': [['1', '2']]}}, 'colunas'),
            ('adicionar_texto', {}, 'texto'),
            ('inexistente', {}, 'Disponíveis'),
        ]
        for nome, args, trecho in casos:
            with self.subTest(nome=nome, trecho=trecho):
                with self.assertRaisesRegex(ValueError, trecho):
                    p.executar(nome, args)
                self.assertEqual(p.ndjson(), antes)

    def test_sem_slide(self):
        with self.assertRaisesRegex(ValueError, 'novo_slide'):
            Projeto().executar('adicionar_texto', {'texto': 'x'})

    def test_argumentos_estranhos_viram_value_error(self):
        p = novo()
        for dados in ({'formas': 3}, {'formas': [{'id': []}]}):
            with self.assertRaises(ValueError):
                p.executar('adicionar_bloco', {'tipo': 'formas', 'dados': dados})

    def test_arquivos_inventados(self):
        p = novo()
        for tipo, dados in (('video', {'url': 'https://youtu.be/abc'}), ('figura', {'imagem': 'imagens/x.png'}),
                            ('dispositivo', {'aparelho': 'celular', 'telas': {'principal': {'imagem': 'imagens/t.png'}}})):
            with self.assertRaisesRegex(ValueError, 'não invente|Não invente'):
                p.executar('adicionar_bloco', {'tipo': tipo, 'dados': dados})
        p.permitir_arquivos('Use o vídeo https://youtu.be/abc e a imagem imagens/x.png.')
        p.executar('adicionar_bloco', {'tipo': 'video', 'dados': {'url': 'https://youtu.be/abc'}})
        p.executar('adicionar_bloco', {'tipo': 'figura', 'dados': {'imagem': 'imagens/x.png'}})
        Projeto(p.ndjson()).executar('alterar_bloco', {'bloco': 'b2', 'dados': {'imagem': 'imagens/x.png'}})


class Conversoes(unittest.TestCase):
    def test_textos_viram_numeros_listas_e_booleanos(self):
        p = novo()
        p.executar('adicionar_quiz', {'pergunta': 'q', 'opcoes': '["a","b"]', 'indiceCorreto': '1'})
        p.executar('adicionar_lista', {'itens': '1. um\n2) dois', 'ordenada': 'true'})
        p.executar('adicionar_bloco', {'tipo': 'relogio', 'dados': '{"modo":"Cronometro","duracaoSegundos":"60"}'})
        p.executar('adicionar_bloco', {'tipo': 'indicador', 'valor': 7})
        self.assertEqual(bloco(p, 'b1')['d']['indiceCorreto'], 1)
        self.assertEqual(bloco(p, 'b2')['d'], {'itens': ['um', 'dois'], 'ordenada': True})
        self.assertEqual(bloco(p, 'b3')['d'], {'modo': 'cronometro', 'duracaoSegundos': 60})
        self.assertEqual(bloco(p, 'b4')['d'], {'valor': '7'})

    def test_subitens(self):
        p = novo()
        p.executar('adicionar_lista', {'itens': [{'texto': '- a', 'filhos': [{'texto': 'b'}]}]})
        self.assertEqual(bloco(p)['d']['itens'], ['a'])

    def test_indice_pelo_texto_da_opcao(self):
        p = novo()
        p.executar('adicionar_quiz', {'pergunta': 'q', 'opcoes': ['a', 'b'], 'indiceCorreto': 'b'})
        self.assertEqual(bloco(p)['d']['indiceCorreto'], 1)


class Gabarito(unittest.TestCase):
    def test_acompanha_o_grafo(self):
        p = Projeto()
        p.executar('adicionar_grafo_com_atividade', {'vertices': list('ABC'), 'arestas': ['A-B', 'B-C'], 'pergunta': 'q'})
        p.executar('alterar_bloco', {'bloco': 'b1', 'dados': {'arestas': ['A-C', 'C-B']}})
        self.assertEqual(bloco(p, 'b2')['d']['gabarito'], ['A', 'C', 'B'])
        p.executar('adicionar_texto', {'texto': 'x', 'slide': '1'})


class Grafos(unittest.TestCase):
    def grafo(self, vertices, arestas, **extra):
        p = novo()
        p.executar('adicionar_bloco', {'tipo': 'grafos', 'dados': {'vertices': vertices, 'arestas': arestas, **extra}})
        return p, bloco(p)['d']

    def posicoes(self, d):
        return [(v['x'], v['y']) for v in d['vertices']]

    def test_desenho_depende_da_forma_e_do_layout(self):
        anel = self.grafo(list('ABCD'), ['A-B', 'B-C', 'C-D', 'D-A'])[1]
        arvore = self.grafo(list('ABCD'), ['A-B', 'A-C', 'A-D'])[1]
        self.assertNotEqual(self.posicoes(anel), self.posicoes(arvore))
        for layout in ('niveis', 'circulo', 'forca', 'grade'):
            d = self.grafo(list('ABCD'), ['A-B', 'B-C'], layout=layout)[1]
            self.assertEqual(len(set(self.posicoes(d))), 4, layout)

    def test_pesos_gerar_e_alterar(self):
        p, d = self.grafo(['A', 'B'], 'A-B:5')
        self.assertTrue(d['pesos'])
        self.assertEqual(d['arestas'][0]['peso'], 5)
        p.executar('alterar_bloco', {'bloco': 'b1', 'dados': {'vertices': list('ABC'), 'arestas': ['A-B', 'B->C']}})
        self.assertEqual(len(set(self.posicoes(bloco(p)['d']))), 3)
        p.executar('adicionar_bloco', {'tipo': 'grafos', 'dados': {'gerar': {'modelo': 'ring', 'n': '6'}}})
        self.assertEqual(len(bloco(p, 'b2')['d']['vertices']), 6)

    def test_atividade_dfs(self):
        p = Projeto()
        p.executar('adicionar_grafo_com_atividade', {'vertices': list('ABCD'), 'arestas': ['A-B', 'A-C', 'B-D'],
                                                     'pergunta': 'q', 'algoritmo': 'dfs'})
        self.assertEqual(bloco(p, 'b2')['d']['gabarito'], ['A', 'B', 'D', 'C'])


class Configuracoes(unittest.TestCase):
    def test_cabecalho(self):
        p = novo()
        p.executar('configurar_aula', {'config': {
            'titulo': 'Grafos', 'tema': 'dark', 'acento': '#123456', 'escalaConteudo': '1.2', 'transicao': 'fade',
            'velocidadeTransicao': 1.5, 'animacao': {'mode': 'reveal'}, 'entorno': {'posicaoImagem': 'top-left'},
            'proporcao': 'slide', 'cronometro': {}, 'execucaoCodigo': {}, 'largura': '1280', 'altura': 720,
            'raio': 1, 'espaco': 1, 'margem': 2, 'autor': 'A', 'instituicao': 'I', 'data': 'D', 'assunto': 'S',
            'idioma': 'pt-BR', 'referencias': {'k': 'v'}}})
        h = registros(p)[0]
        self.assertEqual((h['t'], h['sw'], h['cfg']['escalaConteudo'], h['ap']['margem'], h['m']['autor']),
                         ('Grafos', 1280, 1.2, 2, 'A'))
        p.executar('configurar_aula', {'config': {'tema': None, 'largura': None, 'altura': None, 'ap': None}})
        h = registros(p)[0]
        self.assertNotIn('sw', h)
        self.assertNotIn('ap', h)
        self.assertNotIn('tema', h['cfg'])

    def test_slide(self):
        p = novo()
        p.executar('configurar_slide', {'config': {
            'categoria': 'C', 'rodape': 'R', 'referencias': [{'chave': 'k', 'rotulo': 'r', 'texto': 't'}], 'credito': 'c',
            'cantosRetos': 'true', 'semRotulos': True, 'notes': 'n', 'hidden': True, 'marked': True, 'subslide': True,
            'secao': 's', 'subsecao': 'ss', 'espacamento': 'airy', 'escalaTexto': '1.5', 'fragmentacaoAutomatica': False,
            'transicao': 'fade', 'animacao': {'mode': 'spotlight', 'appearStyle': 'zoom', 'spotlightStyle': 'box',
                                              'speed': 1, 'equationMorph': True, 'equationMorphStyle': 'box',
                                              'equationMorphCompletionView': 'all', 'granularity': {'list': 'item'}},
            'fundo': '#000000', 'base': 'split', 'rolagem': False, 'colunas': [2, 1]}})
        d = p.slides[0]['d']
        self.assertEqual(d['transicao'], {'transition': 'fade', 'speed': 1})
        self.assertEqual(d['fundo'], {'tipo': 'cor', 'cor': '#000000'})
        self.assertEqual(grade(p)['colunas'], [2, 1])

    def test_aparencia(self):
        p = novo()
        p.executar('adicionar_bloco', {'tipo': 'texto', 'dados': {'texto': 'x'}, 'aparencia': {
            'corTexto': '#111111', 'corSecundaria': '#222222', 'corFundo': '#333333', 'borda': '#444444',
            'alinhamento': 'center', 'alinhamentoVertical': 'top', 'espaco': '1', 'titulo': {'bgAlpha': '50'},
            'pos': [0, 0, 50, 50], 'pinned': 'true'}})
        self.assertEqual(bloco(p)['aparencia']['titulo'], {'bgAlpha': 50})
        self.assertIs(bloco(p)['pinned'], True)
        p.executar('alterar_bloco', {'bloco': 'b1', 'aparencia': {'corTexto': '', 'pos': None}})
        self.assertNotIn('corTexto', bloco(p)['aparencia'])


class Tamanho(unittest.TestCase):
    def test_ferramentas_e_prompt_pequenos(self):
        p = Projeto()
        for pedido in ('Crie um slide.', 'Mude a cor da caixa.'):  # o que o modelo recebe de fato
            enviadas = _escolher_ferramentas(p.ferramentas(), pedido)
            total = len(json.dumps(enviadas, ensure_ascii=False)) + len(p.prompt_sistema())
            self.assertLess(total / 3, 3000, total)  # ~3 caracteres por token, estimativa folgada


if __name__ == '__main__':
    unittest.main()
