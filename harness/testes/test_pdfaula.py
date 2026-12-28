import json
import shutil
import tempfile
import unittest
from pathlib import Path

from harness import pdfaula, pdfdesenho
from harness.blocos import Projeto
from harness.ollama import Cancelamento


def pdf(paginas, caixa='0 0 800 600'):
    """PDF mínimo com uma lista de linhas por página."""
    objetos = ['<< /Type /Catalog /Pages 2 0 R >>', '', '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>']
    filhos = []
    for linhas in paginas:
        fluxo = ''.join('BT /F1 14 Tf 40 %d Td (%s) Tj ET\n' % (540 - 24 * i, l) for i, l in enumerate(linhas))
        objetos.append('<< /Length %d >>\nstream\n%s\nendstream' % (len(fluxo), fluxo))
        objetos.append('<< /Type /Page /Parent 2 0 R /MediaBox [%s] /Contents %d 0 R '
                       '/Resources << /Font << /F1 3 0 R >> >> >>' % (caixa, len(objetos)))
        filhos.append('%d 0 R' % len(objetos))
    objetos[1] = '<< /Type /Pages /Count %d /Kids [%s] >>' % (len(filhos), ' '.join(filhos))
    saida, posicoes = b'%PDF-1.4\n', []
    for i, objeto in enumerate(objetos, 1):
        posicoes.append(len(saida))
        saida += ('%d 0 obj\n%s\nendobj\n' % (i, objeto)).encode('latin-1')
    tabela = ''.join('%010d 00000 n \n' % p for p in posicoes)
    return saida + ('xref\n0 %d\n0000000000 65535 f \n%strailer\n<< /Size %d /Root 1 0 R >>\nstartxref\n%d\n%%%%EOF\n'
                    % (len(objetos) + 1, tabela, len(objetos) + 1, len(saida))).encode()


AULA = pdf([['Grafos', 'Um grafo tem vertices e arestas'],
            ['Grafos', 'Um grafo tem vertices e arestas', 'A busca usa uma fila'],
            ['Pilha', 'A busca em profundidade usa uma pilha']])


class Falso:
    provedor = 'openrouter'

    def __init__(self, resposta):
        self.resposta, self.pedidos = resposta, []

    def capacidades(self, modelo, chave=None):
        return ['tools']

    def chat(self, corpo, cancelamento):
        self.pedidos.append(corpo)
        yield {'message': {'content': self.resposta}}


def converter(resposta, dados=AULA):
    projeto, eventos = Projeto(), []
    estado = pdfaula.executar(projeto, dados, 'Converta.', 'm', lambda t, **c: eventos.append((t, c)),
                              Cancelamento(), Falso(resposta))
    return estado, projeto, eventos


def linha(x, y, texto, x1=None, cores=None):
    return {'x0': x, 'y0': y, 'x1': x1 or x + .06, 'y1': y + .04, 'corpo': .045, 'texto': texto, 'mono': False,
            'trechos': [(t, c, False, False, False) for t, c in cores or [(texto, None)]]}


def svg(*tracos):
    return '<svg viewBox="0 0 400 300">%s</svg>' % ''.join(
        '<path fill="none" stroke="rgb(0%%, 0%%, 0%%)" d="%s"/>' % t for t in tracos)


def bola(x, y, r=10):
    return 'M %d %d C 0 0 0 0 %d %d C 0 0 0 0 %d %d C 0 0 0 0 %d %d C 0 0 0 0 %d %d Z' % (
        x + r, y, x, y + r, x - r, y, x, y - r, x + r, y)


class Desenho(unittest.TestCase):
    palavra = staticmethod(lambda t, x, y: {'texto': t, 'x': x / 400, 'y': y / 300})

    def test_circulos_e_setas_viram_grafo_com_pesos_e_sem_cor_fixa(self):
        desenho = svg(bola(100, 100), bola(200, 100), bola(200, 200), 'M 110 100 L 190 100', 'M 186 97 L 190 100 L 186 103',
                      'M 200 110 L 200 190', 'M 197 186 L 200 190 L 203 186')
        palavras = [self.palavra(*p) for p in (('a', 100, 100), ('b', 200, 100), ('c', 200, 200), ('4', 150, 92), ('7', 208, 150))]
        (g,), _ = pdfdesenho.reconhecer(desenho, palavras)
        d = g['dados']
        self.assertEqual((d['dirigido'], d['pesos'], [(a['de'], a['para'], a['peso']) for a in d['arestas']]),
                         (True, True, [('a', 'b', 4), ('b', 'c', 7)]))
        self.assertFalse(any('cor' in v for v in d['vertices'] + d['arestas']))
        self.assertGreater(d['vertices'][0]['y'], d['vertices'][2]['y'])
        projeto = Projeto()
        projeto.executar('novo_slide', {'categoria': 'x'})
        projeto.executar('adicionar_bloco', {'tipo': 'grafos', 'dados': d})

    def test_grade_vira_tabela_com_os_rotulos_de_fora(self):
        riscos = ['M %d 100 L %d 160' % (x, x) for x in (100, 130, 160)] + ['M 100 %d L 160 %d' % (y, y) for y in (100, 130, 160)]
        palavras = [self.palavra(*p) for p in (('a', 115, 90), ('b', 145, 90), ('a', 90, 115), ('b', 90, 145),
                                               ('0', 115, 115), ('1', 145, 115), ('1', 115, 145), ('0', 145, 145))]
        (g,), _ = pdfdesenho.reconhecer(svg(*riscos), palavras)
        self.assertEqual((g['dados']['cabecalhos'], g['dados']['linhas']),
                         (['', 'a', 'b'], [['a', '0', '1'], ['b', '1', '0']]))


@unittest.skipUnless(shutil.which('pdftotext') and shutil.which('pdftohtml'), 'precisa do poppler')
class Conversao(unittest.TestCase):
    def test_passos_de_animacao_viram_uma_pagina(self):
        with tempfile.TemporaryDirectory() as t:
            arquivo = Path(t) / 'a.pdf'
            arquivo.write_bytes(AULA)
            self.assertEqual([p['n'] for p in pdfaula.ler(arquivo, Path(t))], [2, 3])

    def test_slides_saem_do_pdf_sem_perder_texto_e_sem_modelo(self):
        estado, projeto, eventos = converter('não deve ser chamado')
        self.assertEqual(estado, 'concluido')
        self.assertEqual([[(b['T'], b['d'].get('titulo') or b['d'].get('texto') or b['d'].get('itens')) for b in s['blocos']]
                          for s in projeto.slides],
                         [[('titulo', 'Grafos'), ('texto', 'Um grafo tem vertices e arestas\nA busca usa uma fila')],
                          [('titulo', 'Pilha'), ('texto', 'A busca em profundidade usa uma pilha')]])
        self.assertIn('Página 2 do PDF', projeto.slides[0]['d']['notes'])
        self.assertEqual(eventos[-1][0], 'fim')

    def test_texto_em_pagina_em_pe_e_recusado(self):
        estado, projeto, eventos = converter('{}', pdf([['Roteiro']], '0 0 600 800'))
        self.assertEqual((estado, projeto.slides), ('erro', []))
        self.assertIn('slides', eventos[-1][1]['mensagem'])

    def test_texto_ao_lado_do_desenho_vira_coluna(self):
        pagina = {'n': 1, 'nativos': [], 'molduras': [], 'figura': (.1, .5, .66, .9), 'linhas': [
            linha(.4, .06, 'Especificação', .6), linha(.08, .31, 'Exemplo:', .23), linha(.23, .5, 'a'),
            *[linha(.76, .5 + i * .06, t) for i, t in enumerate(('f-d', 'b-d', 'c-a'))]]}
        p = pdfaula.partes(pagina)
        self.assertEqual((p['titulo'], [l['texto'] for l in p['acima']], [l['texto'] for l in p['lado']], p['direita']),
                         ('Especificação', ['Exemplo:'], ['f-d', 'b-d', 'c-a'], True))

    def test_frase_sobre_a_imagem_nao_se_perde(self):
        pagina = {'n': 1, 'nativos': [], 'molduras': [], 'figura': (.1, .3, .9, .9), 'linhas': [
            linha(.4, .06, 'Título', .6), linha(.2, .6, 'O consumo de tempo é linear', .7)]}
        p = pdfaula.partes(pagina)
        self.assertEqual([l['texto'] for l in p['acima'] + p['abaixo']], ['O consumo de tempo é linear'])

    def test_cor_do_pdf_vira_papel_do_tema(self):
        azul, vermelho = '#0000ff', '#ff0000'
        paginas = [{'linhas': [linha(.1, .3, 'texto comum bem comprido', cores=[
            ('texto comum bem comprido ', '#000000'), ('digrafo', vermelho), (' e ', '#000000'), ('arco', azul)])]}]
        pdfaula._papeis_das_cores(paginas)
        texto = pdfaula.rico(paginas[0]['linhas'][0]['trechos'])
        self.assertIn('\\textcolor{accent}{digrafo}', texto)
        self.assertIn('\\textcolor{var(--harmonia-text-1)}{arco}', texto)
        self.assertNotRegex(texto, '#[0-9a-f]{6}')

    def test_cada_trecho_no_bloco_que_lhe_cabe(self):
        linhas = lambda *ts: [linha(.1, .2 + i * .06, t, .6) for i, t in enumerate(ts)]
        tipos = lambda *ts: [(t, d.get('itens') or d.get('codigo') or d.get('texto'))
                             for t, d in pdfaula.componentes(linhas(*ts), None)]
        self.assertEqual(tipos('1. Busca em profundidade', '2. Busca em largura', 'Diferença: a fila'),
                         [('lista', ['Busca em profundidade', 'Busca em largura']), ('texto', 'Diferença: a fila')])
        self.assertEqual(tipos('Exemplo: v tem grau 3'), [('caixa', 'v tem grau 3')])
        self.assertEqual(tipos(*['• item %s de grafos;' % i for i in 'abcde'])[0][0], 'lista')
        tipo, texto = tipos('Veja o programa', 'void bfs(Graph G)', '{ int v;', 'QUEUEput(e);', 'while (!vazia())', '}')[1]
        self.assertEqual((tipo, texto.splitlines()[0]), ('codigo', 'void bfs(Graph G)'))

    def test_modo_fiel_nao_inventa_caixa_nem_lista(self):
        linhas = [linha(.1, .2, 'Um arco é um par', .6), linha(.1, .3, 'Exemplo: v-w é um arco', .6)]
        self.assertEqual(pdfaula.componentes(linhas, None, 'fiel'),
                         [('texto', {'texto': 'Um arco é um par\nExemplo: v-w é um arco'})])
        self.assertEqual([t for t, _ in pdfaula.componentes(linhas, None)], ['texto', 'caixa'])
        self.assertEqual(pdfaula.componentes([linha(.1, .2, 'Um arco é um par', .6)], None)[0][0], 'texto')
        forte = {**linhas[0], 'trechos': [('Um ', None, False, False, False), ('arco', None, True, False, False),
                                          (' é um par', None, False, False, False)]}
        self.assertEqual([(t, d['titulo']) for t, d in pdfaula.componentes([forte, linhas[1]], None)],
                         [('caixa', 'Arco'), ('caixa', 'Exemplo')])
        marcadas = [linha(.1, .2, '• um', .6), linha(.1, .3, '• dois', .6), linha(.1, .4, 'fim', .6)]
        self.assertEqual(pdfaula.componentes(marcadas, None, 'fiel'),
                         [('lista', {'itens': ['um', 'dois']}), ('texto', {'texto': 'fim'})])

    def test_fiel_empilha_e_melhorado_poe_ao_lado(self):
        def areas(modo):
            slide = {}
            b = lambda i, t: {'i': i, 'T': t, 'd': {'texto': 'x'}}
            pdfaula.arranjar(slide, [b('t', 'titulo')], [b('d', 'texto'), b('e', 'caixa')], [b('g', 'grafos')], [], [], modo=modo)
            return slide['g']['areas']
        self.assertEqual(areas('fiel'), [['t'], ['d'], ['e'], ['g']])
        self.assertEqual(areas('melhorado'), [['t', 't'], ['d', 'g'], ['e', 'g']])

    def test_letras_que_o_pdf_perde_voltam(self):
        l = linha(.1, .3, 'ponta nal da la', .6)
        pdfaula._repor_ligaduras('ponta \x1cnal da \x1cla', [l])
        self.assertEqual((l['texto'], l['trechos'][0][0]), ('ponta final da fila', 'ponta final da fila'))

    def test_pedacos_de_uma_linha_se_juntam_e_o_desenho_e_achado(self):
        pedaco = lambda x, x1, texto: linha(x, .2, texto, x1)
        juntas = pdfaula.juntar([pedaco(.2, .3, 'digrafo'), pedaco(.08, .19, 'Um'), pedaco(.8, .9, 'ao lado')])
        self.assertEqual([l['texto'] for l in juntas], ['Um digrafo', 'ao lado'])
        quadrado = {y * 100 + x for x in range(20, 60) for y in range(50, 80) if x in (20, 59) or y in (50, 79)}
        caixa = pdfaula.desenho((100, 100, quadrado), [])
        for valor, certo in zip(caixa, (.2, .5, .6, .8)):
            self.assertAlmostEqual(valor, certo, 1)

    def test_fonte_vira_legenda_da_figura(self):
        self.assertEqual(pdfaula.tirar_fonte(['Fonte: Force  Directed Graph', 'Referências: SW']),
                         ('Force Directed Graph', ['Referências: SW']))
        figura = {'d': {}}
        pdfaula.creditar(figura, 'SW')
        self.assertEqual((figura['d']['fonte'], figura['d']['estiloLegenda']), ('SW', 'simples'))

    def test_arquivo_ilegivel(self):
        estado, projeto, eventos = converter('{}', b'%PDF-1.4 quebrado')
        self.assertEqual((estado, projeto.slides), ('erro', []))


class Correcoes(unittest.TestCase):
    """Defeitos achados ao converter uma aula de 160 páginas."""
    palavra = staticmethod(lambda t, x, y: {'texto': t, 'x': x / 400, 'y': y / 300})

    @staticmethod
    def codigo(x, y, texto):
        l = linha(x, y, texto)
        return {**l, 'mono': True, 'trechos': [(texto, None, False, False, True)]}

    def test_frase_que_apresenta_o_programa_fica_fora_dele(self):
        programa = [self.codigo(.1, .3, 'public boolean tem(int v) {'), self.codigo(.13, .37, 'return marked[v];'), self.codigo(.1, .44, '}')]
        blocos = pdfaula.componentes([linha(.1, .2, 'Ha um caminho de s a v?')] + programa, None)
        self.assertEqual([t for t, _ in blocos], ['texto', 'codigo'])
        self.assertNotIn('caminho', blocos[1][1]['codigo'])

    def test_pedacos_da_mesma_linha_de_codigo_se_juntam(self):
        linhas = [self.codigo(.1, .3, 'for (int w :'), self.codigo(.45, .301, 'G.adj(v)) {'), self.codigo(.13, .37, 'dfs(G, w);'), self.codigo(.1, .44, '}')]
        self.assertEqual(pdfaula.codigo(linhas).splitlines()[0], 'for (int w : G.adj(v)) {')

    def test_exemplos_com_numeros_diferentes_sao_paginas_diferentes(self):
        pagina = lambda n: {'linhas': [linha(.1, .1, 'Cortes'), linha(.1, .3, 'Exemplo %d: arcos no corte' % n)], 'n': n,
                            'texto': '', 'figura': None, 'nativos': [], 'molduras': [], 'escaneada': False}
        self.assertEqual(len(pdfaula._sem_repetidas([pagina(1), pagina(2)])), 2)

    def test_termo_em_negrito_partido_vira_titulo_inteiro(self):
        p = [('Um', None, False, False, False), (' listas de', None, True, False, False), (' adjacencia', None, True, False, False)]
        self.assertEqual(pdfaula._destacado(p), 'listas de adjacencia')

    def test_tabela_sem_grade(self):
        palavras = [self.palavra(t, 150 + 60 * c, 107 + 20 * l) for l, r in enumerate((('v', 'pai'), ('0', '0'), ('1', '2'))) for c, t in enumerate(r)]
        [t], _ = pdfdesenho.reconhecer(svg('M 120 117 L 240 117', 'M 180 100 L 180 160'), palavras)
        self.assertEqual((t['dados']['cabecalhos'], t['dados']['linhas']), (['v', 'pai'], [['0', '0'], ['1', '2']]))

    def test_fundo_da_pagina_nao_impede_a_grade(self):
        grade = ['M 100 %d L 160 %d' % (y, y) for y in (100, 120, 140)] + ['M %d 100 L %d 140' % (x, x) for x in (100, 130, 160)]
        palavras = [self.palavra('7', x, y) for x in (115, 145) for y in (110, 130)]
        [t], _ = pdfdesenho.reconhecer(svg('M 0 0 L 400 0 L 400 300 L 0 300 Z', *grade), palavras)
        self.assertEqual(t['tipo'], 'tabela')

    def test_regioes_em_volta_dos_nos_viram_conjuntos_com_nome(self):
        nos = {'0': (60, 100), '1': (60, 160), '2': (260, 100), '3': (260, 160)}
        desenho = svg(*[bola(*c) for c in nos.values()], 'M 70 100 L 250 100', 'M 70 160 L 250 160',
                      'M 40 80 L 80 80 L 80 180 L 40 180 Z', 'M 240 80 L 280 80 L 280 180 L 240 180 Z')
        palavras = [self.palavra(r, *c) for r, c in nos.items()] + [self.palavra('S', 25, 130), self.palavra('T', 295, 130)]
        [g], _ = pdfdesenho.reconhecer(desenho, palavras)
        self.assertEqual(g['dados']['titulo'], 'S = {0, 1} · T = {2, 3}')
        self.assertEqual({v['id'] for v in g['dados']['vertices'] if v.get('grupo') == 2}, {'2', '3'})
        self.assertEqual(g['dados']['conjuntos'], ['S', 'T'])

    def test_frase_partida_em_linha_curta_continua(self):
        linhas = [linha(.1, .2, 'Dado o vetor de pais, de uma', .6), linha(.1, .25, 'arborescencia, ache o caminho.', .7)]
        self.assertEqual(len(pdfaula.paragrafos(linhas)), 1)

    def test_nenhum_bloco_fica_fora_do_layout(self):
        blocos = [{'i': n, 'T': t, 'd': {}} for n, t in (('t', 'titulo'), ('g', 'grafos'), ('f', 'figura'), ('l', 'texto'))]
        slide = {'blocos': blocos, 'g': {}}
        pdfaula.arranjar(slide, blocos[:1], [], blocos[1:3], blocos[3:], [])
        for b in blocos:
            self.assertIn(b['i'], json.dumps(slide['g']))


if __name__ == '__main__':
    unittest.main()
