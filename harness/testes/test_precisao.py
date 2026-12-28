"""O que o harness confere sozinho, com um modelo de mentira que erra de propósito."""
import json
import unittest

from harness.agente import executar
from harness.ollama import Cancelamento
from testes.frases import ITENS, base

PEDIDO = 'Pedido do professor: '


class Modelo:
    formato_fixo = True

    def __init__(self, *respostas):
        self.respostas = list(respostas)

    def capacidades(self, modelo, chave=None):
        return ['tools']

    def chat(self, corpo, cancelamento):
        yield {'message': {'content': json.dumps(self.respostas.pop(0))}, 'done': True}


def rodar(frase, acao, args, bloco='lista'):
    p, eventos = base(), []
    executar(p, PEDIDO + frase, 'm', lambda t, **c: eventos.append((t, c)), Cancelamento(),
             Modelo({'acao': acao, 'bloco': bloco}, args))
    lista = next(b['d'] for b in p.slides[0]['blocos'] if b['T'] == 'lista')
    return eventos[-1][1], lista, p


class Precisao(unittest.TestCase):
    def test_posicao_vem_do_pedido(self):
        _, lista, _ = rodar('Remova o terceiro item.', 'remover_item', {'posicao': 2})
        self.assertEqual(['Mercúrio', 'Vênus', 'Marte'], lista['itens'])

    def test_item_citado_pelo_nome(self):
        _, lista, _ = rodar('Tire a Terra da lista.', 'remover_item', {'posicao': 1})
        self.assertEqual(['Mercúrio', 'Vênus', 'Marte'], lista['itens'])

    def test_aspas_valem_letra_por_letra(self):
        _, lista, _ = rodar('Adicione "Éris" na lista.', 'adicionar_item', {'texto': 'Eris'})
        self.assertEqual(ITENS + ['Éris'], lista['itens'])

    def test_texto_inventado_e_recusado(self):
        fim, lista, _ = rodar('Mude o título da lista.', 'mudar_titulo', {'titulo': 'Astros'})
        self.assertEqual(('erro', 'Planetas rochosos'), (fim['estado'], lista['titulo']))

    def test_borda_que_ninguem_pediu(self):
        antes = base().ndjson()
        fim, _, p = rodar('Pinte de laranja a caixa.', 'cor_da_borda', {'cor': 'laranja'}, 'caixa')
        self.assertEqual(('erro', antes), (fim['estado'], p.ndjson()))

    def test_tenta_outra_acao_quando_recusa(self):
        p, eventos = base(), []
        executar(p, PEDIDO + 'No segundo tópico, escreva "Vênus, o mais quente".', 'm',
                 lambda t, **c: eventos.append((t, c)), Cancelamento(),
                 Modelo({'acao': 'trocar_trecho', 'bloco': 'lista'}, {'de': 'xyz', 'para': 'Vênus, o mais quente'},
                        {'acao': 'trocar_item', 'bloco': 'lista'}, {'posicao': 1, 'texto': 'x'}))
        lista = next(b['d'] for b in p.slides[0]['blocos'] if b['T'] == 'lista')
        self.assertEqual(('concluido', 'Vênus, o mais quente'), (eventos[-1][1]['estado'], lista['itens'][1]))

    def test_nao_cria_o_que_ninguem_pediu(self):
        antes = base().ndjson()
        p, eventos = base(), []
        chamada = {'message': {'tool_calls': [{'function': {'name': 'adicionar_texto',
                                                            'arguments': {'texto': 'no meio'}}}]}, 'done': True}

        class Teimoso(Modelo):
            def chat(self, corpo, cancelamento):
                if 'format' in corpo:
                    yield {'message': {'content': json.dumps({'acao': 'outro', 'bloco': 'texto'})}, 'done': True}
                else:
                    yield chamada

        executar(p, PEDIDO + 'Coloque o parágrafo no meio.', 'm', lambda t, **c: eventos.append((t, c)),
                 Cancelamento(), Teimoso(), max_voltas=3)
        self.assertEqual(antes, p.ndjson())

    def test_nao_mexe_em_outro_slide(self):
        def dois():
            p = base()
            p.executar('novo_slide', {'categoria': 'x'})
            p.executar('adicionar_caixa', {'titulo': 'Outra', 'texto': 'Fica.'})
            p.atual = p.slides[0]['i']
            return p

        class Errado(Modelo):
            def chat(self, corpo, cancelamento):
                fora = dois().slides[1]['blocos'][0]['i']
                yield {'message': {'tool_calls': [{'function': {'name': 'remover_bloco',
                                                                'arguments': {'bloco': fora}}}]}, 'done': True}

        p, eventos = dois(), []
        outro = json.dumps(p.slides[1])
        executar(p, 'O professor está no slide 1 de 2.\n\nPedido do professor: Apague a observação.', 'm',
                 lambda t, **c: eventos.append((t, c)), Cancelamento(), Errado({'acao': 'outro', 'bloco': 'nenhum'}),
                 max_voltas=2)
        self.assertEqual(outro, json.dumps(p.slides[1]))


if __name__ == '__main__':
    unittest.main()
