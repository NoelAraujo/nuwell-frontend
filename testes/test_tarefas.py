"""Atividades, revisão, conversa e termômetro, com um modelo de mentira."""
import unittest

from harness import tarefas
from harness.agente import executar
from harness.ollama import Cancelamento
from testes.frases import base
from testes.test_precisao import Modelo


class TesteTarefas(unittest.TestCase):
    def rodar(self, frase, *respostas, **opcoes):
        p, eventos = opcoes.pop('projeto', None) or base(), []
        executar(p, 'O professor está no slide 1 de 1.\n\nPedido do professor: ' + frase, 'm',
                 lambda t, **c: eventos.append(dict(c, tipo=t)), Cancelamento(), Modelo(*respostas), **opcoes)
        return p, eventos

    def test_reconhece_o_pedido(self):
        for frase, esperado in [
                ('Crie um quiz sobre grau.', ('atividade', 'quiz')),
                ('Crie uma atividade em que os alunos marcam a ordem da busca.', ('atividade', 'sequencia-grafo')),
                ('Corrija os erros de português.', ('revisar', 'portugues')),
                ('Este slide tem um erro de conteúdo. Corrija.', ('revisar', 'conteudo')),
                ('Tem algum slide ruim?', ('conversa', None)),
                ('Faça um resumo deste slide, sem mudar nada.', ('conversa', None)),
                ('Crie um slide novo explicando árvores.', ('slide_novo', None)),
                ('Pode aumentar a letra?', (None, None)),
                ('Numere a lista com letras.', (None, None)),
                ('Traduza este slide para inglês.', ('traduzir', 'inglês')),
                ('Troque o idioma para inglês.', ('qual', 'inglês')),
                ('Faça um resumo deste slide.', ('conversa', None)),
                ('Deixe o texto do slide 26 mais curto.', ('conversa', None)),
                ('Mude a pergunta do quiz.', (None, None))]:
            self.assertEqual(esperado, tarefas.reconhecer(frase), frase)

    def test_nao_deixa_a_revisao_tirar_acento(self):
        self.assertEqual('conjunto de vértices', tarefas.manter_acentos('conjuto de vértices', 'conjunto de vertices'))
        self.assertEqual('vocês', tarefas.manter_acentos('voçês', 'vocês'))
        self.assertEqual('Conexões que', tarefas.manter_acentos('Conexões que', 'Conexóes que'))

    def test_quiz_conferido(self):
        r = {'pergunta': 'Quanto é 1+1?', 'correta': '2', 'erradas': ['1', '3', '4']}
        p, eventos = self.rodar('Crie um quiz.', r, {'resposta': '2'})
        dados = p.blocos_do_slide(None)[-1]['d']
        self.assertEqual('2', dados['opcoes'][dados['indiceCorreto']])
        self.assertEqual('concluido', eventos[-1]['estado'])

    def test_sequencia_no_grafo_nao_precisa_do_modelo(self):
        p, _ = self.rodar('Crie uma atividade para marcar a ordem da busca em largura.')
        grafo, atividade = p.blocos_do_slide(None)[-2:]
        self.assertEqual('ABCDEF', ''.join(atividade['d']['gabarito']))

    def test_pergunta_sobre_slide_ruim_usa_o_termometro_e_nao_muda(self):
        p = base()
        antes = p.ndjson()
        notas = [{'slide': 1, 'nivel': 'red-flag', 'motivo': 'Muito texto.', 'score': 120}]
        p, eventos = self.rodar('Tem algum slide ruim?', projeto=p, termometro=notas)
        texto = ''.join(e.get('texto', '') for e in eventos if e['tipo'] == 'resposta')
        self.assertIn('Slide 1 está muito carregado. Muito texto.', texto)
        self.assertEqual(antes, p.ndjson())

    def test_proposta_so_vale_depois_de_aplicar(self):
        p = base()
        antes = p.ndjson()
        campos = tarefas._campos(p.blocos_do_slide(None))
        novos = {'textos': ['Novo texto.'] + [c[3] for c in campos[1:]]}
        p, eventos = self.rodar('Reescreva o texto, sem mudar nada.', novos, projeto=p)
        [proposta] = [e for e in eventos if e['tipo'] == 'proposta']
        self.assertEqual(antes, p.ndjson())
        self.assertEqual(1, tarefas.aplicar(p, proposta['mudancas']))
        self.assertEqual(0, tarefas.aplicar(p, proposta['mudancas']))


if __name__ == '__main__':
    unittest.main()
