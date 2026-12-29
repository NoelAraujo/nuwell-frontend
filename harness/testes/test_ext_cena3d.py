import json
import unittest

from harness import extensoes
from harness.blocos import Projeto, nuwell

FONTE = {'id': 'f', 'peca': 'elx-fonte', 'params': {'tensao': 5}}
RESISTOR = {'id': 'r1', 'peca': 'elx-resistor', 'params': {'R': 330}}
LED = {'id': 'd1', 'peca': 'elx-led', 'nome': 'LED'}
LIGACOES = ['f.pos r1.a', 'r1.b d1.a', 'd1.k f.neg']


def novo():
    p = Projeto()
    p.executar('novo_slide', {'categoria': 'Teste'})
    return p


def cena(p, n=0):
    return next(r for r in map(json.loads, p.ndjson().splitlines()) if r.get('T') == 'cena3d' and r['i'] == p.slides[n]['blocos'][0]['i'])


class Cena3d(unittest.TestCase):
    def recusa(self, projeto, nome, args, trecho):
        antes = projeto.ndjson()
        with self.assertRaisesRegex(ValueError, trecho):
            projeto.executar(nome, args)
        self.assertEqual(projeto.ndjson(), antes)

    def test_ferramentas_so_quando_o_pedido_pede(self):
        nomes = lambda pedido, tipos=(): {f['function']['name'] for f in extensoes.pertinentes(pedido, set(tipos))}
        self.assertIn('cena3d_circuito', nomes('Faça uma aula de eletrônica'))
        self.assertIn('cena3d_montar', nomes('Explique a memória do computador'))
        self.assertIn('cena3d_etapa', nomes('mude a nota', ['cena3d']))
        self.assertNotIn('cena3d_circuito', nomes('Uma aula sobre a Revolução Francesa'))

    def test_catalogo(self):
        p = novo()
        self.assertIn('eletronica', p.executar('cena3d_catalogo', {}))
        self.assertIn('Terminais: a, k', p.executar('cena3d_catalogo', {'peca': 'elx-led'}))
        self.assertIn('opt-lente', p.executar('cena3d_catalogo', {'busca': 'lente'}))
        self.assertIn('cena3d_montar(cena=', p.executar('cena3d_catalogo', {'peca': 'elx-cena-led'}))
        self.recusa(p, 'cena3d_montar', {'pecas': [FONTE, RESISTOR]}, 'cena3d_circuito')

    def test_peca_com_textura_ou_modelo_monta_fora_do_navegador(self):
        for cena, corpo in (('circular', 'esfera'), ('circular', 'satelite'), ('mru', 'carrinho'), ('pendulo', 'esfera'),
                            ('plano-inclinado', 'caixa'), ('obliquo', 'esfera')):
            with self.subTest(cena=cena, corpo=corpo):
                novo().executar('cena3d_montar', {'pecas': [{'id': 'm', 'peca': 'fis-movimento',
                                                             'params': {'cena': cena, 'corpo': corpo}}]})

    def test_peca_sozinha_ocupa_o_palco_em_todas_as_etapas(self):
        def tamanho(etapas):
            p = novo()
            p.executar('cena3d_montar', {'pecas': [{'id': 'm', 'peca': 'fis-lancamento', 'params': {'ang': 30}}], 'etapas': etapas})
            return cena(p)['d']['montagem']['pecas'][0]['tamanho']
        baixo = tamanho([{'nome': 'A'}])
        alto = tamanho([{'nome': 'A'}, {'nome': 'B', 'params': {'m': {'ang': 85}}}])
        self.assertGreater(baixo, 150)
        self.assertLess(alto, baixo)

    def test_aula_vazia_ganha_slide(self):
        p = Projeto()
        p.executar('cena3d_circuito', {'componentes': [FONTE, RESISTOR, LED], 'ligacoes': LIGACOES})
        self.assertEqual(len(p.resumo()['slides']), 1)
        nuwell.validar_offline(p.ndjson())

    def test_circuito_na_protoboard_com_etapas(self):
        p = novo()
        resposta = p.executar('cena3d_circuito', {
            'componentes': [FONTE, RESISTOR, LED], 'ligacoes': LIGACOES,
            'etapas': [{'nome': 'Ligado'}, {'nome': 'R maior', 'params': {'r1': {'R': 1000}}, 'foco': ['r1']}]})
        self.assertIn('9,46 mA', resposta)
        self.assertIn('3,23 mA', resposta)
        nuwell.validar_offline(p.ndjson())
        pecas = cena(p)['d']['montagem']['pecas']
        self.assertEqual([x['peca'] for x in pecas].count('elx-fio'), 3)
        self.assertEqual(pecas[0]['peca'], 'elx-protoboard')
        self.assertIn('1,49 mA', p.executar('cena3d_etapa', {'nome': 'Fraco', 'params': {'r1': {'R': 2200}}}))
        self.assertEqual([e['nome'] for e in cena(p)['d']['montagem']['etapas']], ['Ligado', 'R maior', 'Fraco'])

    def test_circuitikz_preserva_a_figura_e_confere_o_divisor(self):
        p = novo()
        codigo = (r'\begin{circuitikz}\draw (0,0) to[battery1,l={$5\,\mathrm{V}$},invert] (0,3)'
                  r' to[R,l={$R_{1}=1\,k\Omega$}] (3,3) to[R,l={$R_{2}=2\,k\Omega$}] (3,0)'
                  r' -- (0,0);\end{circuitikz}')
        p.executar('adicionar_bloco', {'tipo': 'figura', 'dados': {
            'tipo': 'imagem', 'imagem': '', 'tikz': codigo, 'tikzMotor': 'tex'}})
        acao = extensoes.atalho('Converta o Circuitikz em 3D', {'figura'})
        self.assertEqual(acao, ('cena3d_circuitikz', {}))
        resposta = p.executar(*acao)
        self.assertIn('r1.b = r2.a', resposta)
        figura, bancada = p.slides[0]['blocos']
        self.assertEqual(figura['d']['tikz'], codigo)
        pecas = bancada['d']['montagem']['pecas']
        self.assertEqual([i['params']['R'] for i in pecas if i['peca'] == 'elx-resistor'], [1000, 2000])
        self.assertEqual(next(i['params']['tensao'] for i in pecas if i['peca'] == 'elx-fonte'), 5)
        nuwell.validar_offline(p.ndjson())
        self.recusa(p, 'cena3d_circuitikz', {'codigo': r'\draw (0,0) rectangle (3,3);'}, 'Revise o Circuitikz')
        self.recusa(p, 'cena3d_circuitikz', {'codigo': codigo.replace(r'1\,k\Omega', '')}, 'sem valor')

    def test_fisica_errada_volta_para_o_modelo(self):
        p = novo()
        casos = [([FONTE, LED], ['f.pos d1.a', 'd1.k f.neg'], 'queimaria'),
                 ([FONTE, RESISTOR, LED], ['f.pos r1.a', 'r1.b d1.a'], 'aberto'),
                 ([FONTE, RESISTOR], ['f.pos f.neg r1.a', 'r1.b f.neg'], 'Curto'),
                 ([RESISTOR, LED], ['r1.a d1.a', 'r1.b d1.k'], 'fonte'),
                 ([FONTE, RESISTOR], ['f.pos r1.x', 'r1.b f.neg'], 'terminais')]
        for componentes, ligacoes, erro in casos:
            with self.subTest(erro):
                self.recusa(p, 'cena3d_circuito', {'componentes': componentes, 'ligacoes': ligacoes}, erro)

    def test_vista_fornecida_nao_dispensa_aproximacao(self):
        p = novo()
        nota = r'Localize $R_1$.'
        p.executar('cena3d_circuito', {
            'componentes': [FONTE, RESISTOR, LED], 'ligacoes': LIGACOES,
            'etapas': [{'nome': 'Bancada', 'nota': nota, 'vista': {'zoom': 90}}]})
        etapas = cena(p)['d']['montagem']['etapas']
        self.assertEqual(etapas[0]['nota'], nota)
        self.assertEqual(etapas[0]['vista']['zoom'], 90)
        self.assertGreater(etapas[1]['vista']['zoom'], 200)
        self.assertTrue(etapas[1]['nota'])
        self.assertFalse(p.slides[0]['d']['fragmentacaoAutomatica'])

    def test_montagem_sem_coordenadas(self):
        p = novo()
        resposta = p.executar('cena3d_montar', {'pecas': [
            {'id': 'l', 'peca': 'opt-laser'}, {'id': 'lente', 'peca': 'opt-lente'}, {'id': 'a', 'peca': 'opt-anteparo'}]})
        self.assertIn('A luz chega em', resposta)
        xs = [x['x'] for x in cena(p)['d']['montagem']['pecas']]
        self.assertEqual(xs, sorted(xs))
        etapas = cena(p)['d']['montagem']['etapas']
        self.assertGreater(etapas[-1]['vista']['zoom'], etapas[0]['vista']['zoom'])
        self.assertEqual(etapas[-1]['foco'], ['lente'])
        self.assertTrue(all(e['nota'] for e in etapas))
        p.executar('cena3d_montar', {'bloco': 'b1', 'pecas': '[{"id":"c","peca":"cpt-base-cpu"},'
                                     '{"id":"m","peca":"cpt-memoria-cache"}]', 'fluxos': ['c>m']})
        montagem = cena(p)['d']['montagem']
        self.assertEqual(montagem['marcas'][0]['tipo'], 'fluxo')
        nuwell.validar_offline(p.ndjson())
        self.recusa(p, 'cena3d_montar', {'pecas': [{'id': 'z', 'peca': 'nao-existe'}]}, 'não existe')

    def test_cena_pronta_e_etapa_propria(self):
        p = novo()
        p.executar('cena3d_montar', {'cena': 'fis-cena-pendulo'})
        self.assertEqual(cena(p)['d'], {'cena': 'fis-cena-pendulo'})
        p.executar('cena3d_etapa', {'nome': 'Pergunta', 'nota': 'O que muda o período?'})
        self.assertEqual(cena(p)['d']['montagem']['etapas'][-1]['nota'], 'O que muda o período?')
        nuwell.validar_offline(p.ndjson())


if __name__ == '__main__':
    unittest.main()
