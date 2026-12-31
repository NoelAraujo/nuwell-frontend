from unittest.mock import patch
import json
import unittest

from harness import agente, granite
from harness.blocos import Projeto
from harness.ollama import Cancelamento


class Simulado:
    formato_fixo = True

    def __init__(self, respostas):
        self.respostas = iter(respostas)

    def capacidades(self, modelo):
        return ['completion']

    def chat(self, corpo, cancelamento):
        assert 'format' in corpo and 'tools' not in corpo
        titulo = next(self.respostas)
        dados = {'titulo': titulo, 'explicacao': 'A luz fornece energia.',
                 'topicos': ['As folhas captam a luz solar.',
                             'A planta utiliza gás carbônico.',
                             'O processo libera oxigênio no ambiente.']}
        yield {'message': {'content': json.dumps(dados)}, 'done': True}


class TestGranite(unittest.TestCase):
    def gerar(self, projeto, respostas):
        return agente.executar(projeto, 'Crie 2 slides sobre fotossíntese', 'granite4.1:3b',
                               lambda *a, **kw: None, Cancelamento(), Simulado(respostas))

    def test_primeira_sequencia_com_repeticao(self):
        projeto = Projeto()
        self.assertEqual(self.gerar(projeto, ['Luz', 'Luz', 'Oxigênio']), 'concluido')
        self.assertEqual([s['d']['categoria'] for s in projeto.slides], ['Luz', 'Oxigênio'])
        self.assertEqual([len(s['blocos']) for s in projeto.slides], [2, 2])

    def test_falha_no_segundo_preserva_original(self):
        projeto = Projeto()
        projeto._criar_slide('Anterior')
        antes = projeto.ndjson()
        self.assertEqual(self.gerar(projeto, ['Luz', None, '']), 'erro')
        self.assertEqual(projeto.ndjson(), antes)

    def test_escopo(self):
        self.assertEqual(granite.quantidade('Crie um slide sobre luz'), 1)
        for pedido in ('Crie 13 slides sobre luz', 'Crie um slide sobre luz com imagem', 'Edite o slide'):
            self.assertEqual(granite.quantidade(pedido), 0)


class TestSerie(unittest.TestCase):
    pedido = ('Substitua os slides atuais e crie 12 slides, um por constelação, '
              'com período de nascimento e o Cavaleiro de Ouro, sem quiz.')

    datas = {nome: '21 de março a 20 de abril' for nome in
             'Áries Touro Gêmeos Câncer Leão Virgem Libra Escorpião Sagitário Capricórnio Aquário Peixes'.split()}

    def test_pedido_do_editor(self):
        from harness import series_factuais, tarefas
        frase = "Crie 12 slides, um para cada constelação do Zodíaco, em ordem zodiacal. Em cada slide, apresente o período de nascimento e o Cavaleiro de Ouro associado na série clássica de Cavaleiros do Zodíaco. Organize as informações em duas caixas separadas, com o nome da constelação no título. Sem quiz, sem perguntas e sem atividades. Gere todos os slides de uma vez."
        self.assertTrue(series_factuais.reconhecer(frase))
        self.assertNotEqual(tarefas.reconhecer(frase)[0], 'atividade')
        self.assertFalse(tarefas.pede_atividade('Sem quiz, perguntas ou atividades'))
        self.assertEqual(tarefas.reconhecer('Crie um quiz em ordem zodiacal.'), ('atividade', 'quiz'))

    def rodar(self, projeto, falhar=False):
        chamadas = []

        class Cliente(Simulado):
            def chat(self, corpo, cancelamento):
                texto = corpo['messages'][-1]['content']
                if 'signos' in corpo['format']['properties']:
                    yield {'message': {'content': json.dumps({'signos': list(self.datas)})}, 'done': True}
                    return
                nome = texto.split()[-1].strip('.')
                periodo, cavaleiro = self.datas[nome], 'Nome de ' + nome
                chamadas.append(nome)
                if (nome == 'Libra' and chamadas.count(nome) == 1) or (falhar and nome == 'Peixes'):
                    cavaleiro = 'Estrela'
                resposta = dict(constelacao=nome, periodo=periodo, cavaleiro=cavaleiro)
                yield {'message': {'content': json.dumps(resposta)}, 'done': True}

        Cliente.datas = self.datas
        with patch('harness.fontes_zodiaco.consultar', return_value=(self.datas, ['Nome de ' + n for n in self.datas])):
            estado = agente.executar(projeto, self.pedido, 'granite4.1:3b', lambda *a, **kw: None,
                                 Cancelamento(), Cliente([]))
        return estado, chamadas

    def test_cobertura_e_repeticao_local(self):
        projeto = Projeto()
        projeto._criar_slide('Anterior')
        estado, chamadas = self.rodar(projeto)
        self.assertEqual(estado, 'concluido')
        self.assertEqual(chamadas.count('Libra'), 2)
        self.assertEqual(len(chamadas), 13)
        self.assertEqual(len(projeto.slides), 12)
        for nome, slide in zip(self.datas, projeto.slides):
            self.assertEqual(slide['d']['categoria'], nome)
            self.assertFalse(slide['d']['fragmentacaoAutomatica'])
            self.assertEqual([b['T'] for b in slide['blocos']], ['titulo', 'caixa', 'caixa'])
            self.assertEqual(slide['blocos'][1]['d']['texto'], self.datas[nome])
            self.assertEqual(slide['blocos'][2]['d']['texto'], 'Nome de ' + nome)

    def test_erro_na_ultima_ficha(self):
        projeto = Projeto()
        projeto._criar_slide('Anterior')
        antes = projeto.ndjson()
        self.assertEqual(self.rodar(projeto, True)[0], 'erro')
        self.assertEqual(antes, projeto.ndjson())
