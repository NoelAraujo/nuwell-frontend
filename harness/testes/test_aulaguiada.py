import json
import time
import unittest

from harness import aulaguiada as g
from harness.blocos import Projeto
from harness.ollama import Cancelamento, Cancelado

CONTA = {'titulo': 'A carga cai com o tempo', 'parte': 'Capacitor', 'molde': 'conta', 'dados': '$q(0)=Q$', 'objetivo': '$q(t)$', 'passos': [
    {'nome': 'Separar', 'latex': r'\ln\frac{q}{Q}=-\frac{1}{RC}\alvo{\int_0^t\mathrm dt^{\prime}}', 'nota': 'Só o tempo varia.',
     'conta': [{'latex': 't', 'nota': 'De $0$ a $t$.'}]},
    {'nome': 'Resultado', 'latex': r'q=Q\,e^{-t/RC}', 'nota': 'A carga some aos poucos.'}]}
PILHA = {'titulo': 'Duas leis', 'parte': 'Capacitor', 'molde': 'pilha', 'passos': [
    {'nome': 'Tensão', 'latex': r'V=\frac{q}{C}', 'nota': 'Mais carga, mais tensão.'},
    {'nome': 'Corrente', 'latex': r'i=-\frac{\mathrm dq}{\mathrm dt}', 'nota': 'A carga diminui.'}]}
FIGURA = {'titulo': 'A curva cai', 'parte': 'Capacitor', 'molde': 'figura',
          'figuras': [{'tikz': r'\draw[->,gray] (0,0) -- (4,0);\etapa{1}{\draw[destaque1] (0,2) -- (3,0);}'}]}
FORMULA = {'titulo': 'O que cada termo diz', 'parte': 'Capacitor', 'molde': 'formula', 'formula': r'V=\underbrace{Ri}_{\text{resistor}}',
           'frase': 'A tensão cai no resistor.'}
CENA = {'titulo': 'O caminho', 'parte': 'Movimento', 'molde': 'trajetoria',
        'curvas': [{'nome': 'P', 'x': '2*t', 'y': '0', 'z': '5*t-4.9*t^2', 't0': 0, 't1': 1}], 'etapas': [{'nome': 'Partida', 'nota': 'Sai do chão.', 'andamento': 0}]}


class Defeitos(unittest.TestCase):
    def test_slides_bons_nao_tem_defeito(self):
        self.assertEqual(g.defeitos([CONTA, PILHA, FIGURA, FORMULA, CENA]), [[]] * 5)

    def test_aponta_o_que_da_para_ver_sem_modelo(self):
        def com(base, **troca):
            return {**json.loads(json.dumps(base)), **troca}
        sem_alvo = com(CONTA)
        sem_alvo['passos'][0]['latex'] = r'\frac{1}{2=x'
        casos = [(sem_alvo, 'não marca o \\alvo'), (sem_alvo, 'não compila'), (com(CONTA, titulo='Quanto vale $q'), 'cifrão sem par'),
                 (com(CONTA, dados=r'\vec v'), 'fora de $...$'), (com(PILHA, molde='conta'), 'pelo menos uma conta'),
                 (com(FIGURA, molde='figuras'), 'número de figuras'), (com(FORMULA, formula=r'\vec v'), 'não tem igualdade'),
                 (com(CENA, curvas=[{**CENA['curvas'][0], 'x': 'v0*t'}]), 'curva 1, x(t)')]
        for slide, trecho in casos:
            with self.subTest(trecho):
                self.assertIn(trecho, ' '.join(g.defeitos([slide])[0]))


class Montagem(unittest.TestCase):
    def test_moldes_viram_slides_validos(self):
        p = Projeto()
        g.montar(p, [CONTA, PILHA, FIGURA, FORMULA, CENA], lambda *a, **k: self.fail(k))
        Projeto(p.ndjson())  # o deck passa pela validação
        conta = p.slides[0]['blocos'][1]['d']
        self.assertEqual((conta['deducao']['modo'], conta['deducao']['dados']), ('conta', '$q(0)=Q$'))
        self.assertNotIn('alvo', conta['latex'])
        self.assertTrue(p.slides[1]['blocos'][1]['d']['deducao']['independentes'])
        self.assertEqual(p.slides[4]['blocos'][1]['T'], 'cena3d')

    def test_figura_so_usa_as_cores_do_tema(self):
        fonte = g.moldura(r'\draw[-{Stealth},blue!60,thick] (0,0) -- (1,1); \node[red] {$x$};')
        self.assertIn('[->,destaque1,thick]', fonte)
        self.assertNotRegex(fonte, 'blue|red')

    def test_cobertura_e_costura_sobre_a_mesma_numeracao(self):
        lista = [{'titulo': t, 'parte': 'p', 'molde': 'conta', 'conteudo': t} for t in 'abcd']
        fio = {'aula': 'A', 'slides': [{'n': n, 'titulo': 'T%d' % n, 'parte': 'q'} for n in (2, 1, 4)]}
        novo = {'titulo': 'novo', 'parte': 'q', 'molde': 'figura', 'conteudo': 'x', 'paginas': []}
        falta = {'slides': [{**novo, 'depois_de': 0}, {**novo, 'depois_de': 3}], 'trocar': [{'n': 4, 'molde': 'pilha', 'conteudo': 'y'}]}
        feito = g.juntar({'notacao': []}, lista, fio, falta)
        self.assertEqual([s['titulo'] for s in feito], ['novo', 'T2', 'novo', 'T1', 'T4'])
        self.assertEqual(feito[-1]['molde'], 'pilha')


class Scripts(unittest.TestCase):
    def passos(self, *linhas):
        return g.defeitos([{**PILHA, 'passos': [{'nome': 'P', 'latex': x, 'nota': 'n'} for x in linhas]}])[0]

    def test_prosa_linha_repetida_e_alvo_inteiro(self):
        self.assertIn('palavras soltas', ' '.join(self.passos('Carga total', 'q=1')))
        self.assertIn('repete a linha', ' '.join(self.passos(r'\alvo{q}=C V', 'q=CV')))
        inteira = {**CONTA, 'passos': [{**CONTA['passos'][0], 'latex': r'\alvo{q=\frac{V}{R}}'}, CONTA['passos'][1]]}
        self.assertIn('igualdade inteira', ' '.join(g.defeitos([inteira])[0]))
        self.assertEqual(self.passos(r'\textcolor{destaque1}{q}=\text{carga}', r'\sin\theta=0'), [])

    def test_grafia_uniforme_sem_mexer_no_tikz(self):
        feito = g._uniforme({'latex': r'\mathrm{sen}\,x=1.5\,W_{atrito}+\frac{dq}{dt}', 'tikz': r'\draw (0,1.5) -- (2.5,0);'})
        self.assertEqual(feito['latex'], r'\sin\,x=1{,}5\,W_{\text{atrito}}+\frac{\mathrm dq}{\mathrm dt}')
        self.assertEqual(feito['tikz'], r'\draw (0,1.5) -- (2.5,0);')

    def test_rotulos_que_se_cobrem(self):
        self.assertTrue(list(g.sobreposicoes(r'\node at (1,1) {$R$};\node at (1.05,1) {$S$};')))
        self.assertFalse(list(g.sobreposicoes(r'\node at (1,1) {$R$};\node at (4,3) {$S$};')))


class Olhar(unittest.TestCase):
    def test_figura_quebrada_na_ultima_correcao_volta_a_anterior(self):
        quebrada = {**FIGURA, 'figuras': [{'tikz': FIGURA['figuras'][0]['tikz'] + r'\fill (9,9) circle (1);'}]}

        class Autor:
            def pedir(self, *_):
                return {'slides': [quebrada]}

        def capturar(ndjson, numeros):
            return {n: ({'figuras': [{'erro': 'não compilou'}] if '(9,9)' in ndjson else []}, b'png') for n in numeros}
        original, g.capturar = g.capturar, capturar
        try:
            feito = g.olhar(Autor(), None, [FIGURA], lambda *_, **__: None, 1)
        finally:
            g.capturar = original
        self.assertEqual(feito, [FIGURA])

    def test_cor_em_portugues(self):
        self.assertIn(r'\fill[black]', g.moldura(r'\fill[preto] (0,0) circle (1);'))


class Disputa(unittest.TestCase):
    def test_a_copia_ganha_do_pedido_lento(self):
        chamadas = []

        def fazer(c):
            chamadas.append(c)
            if len(chamadas) == 1:
                while not c.cancelado:
                    time.sleep(.01)
                raise Cancelado()
            return 'ok'
        self.assertEqual(g._primeira(fazer, Cancelamento(), 0), 'ok')
        self.assertTrue(chamadas[0].cancelado)

    def test_erro_de_todas_aparece(self):
        with self.assertRaises(ValueError):
            g._primeira(lambda c: (_ for _ in ()).throw(ValueError('x')), Cancelamento(), 60)


if __name__ == '__main__':
    unittest.main()
