"""Perguntas respondidas pelo arquivo, sem modelo."""
import unittest

from harness import consultas, tarefas
from harness.agente import executar
from harness.ollama import Cancelamento
from testes.frases import base
from testes.test_precisao import Modelo


def projeto():
    p = base()
    p.executar('configurar_slide', {'config': {'notes': 'Falar devagar.'}})
    p.executar('novo_slide', {'categoria': 'quiz'})
    p.executar('adicionar_bloco', {'tipo': 'atividade', 'dados': {
        'modalidade': 'quiz', 'pergunta': 'Quanto é 1+1?', 'opcoes': ['1', '2'], 'indiceCorreto': 1}})
    p.executar('novo_slide', {'categoria': 'fim'})
    return p


class Consultas(unittest.TestCase):
    def test_responde_pelo_arquivo(self):
        p = projeto()
        for frase, trecho in [
                ('Quantos slides tem a aula?', '3 slides'),
                ('Quais as notas do slide 1?', 'Falar devagar.'),
                ('Quais slides estão sem notas?', 'os slides 2 e 3'),
                ('Qual é o gabarito?', '"Quanto é 1+1?": 2.'),
                ('Quantas atividades tem?', 'Há 1 atividade(s) em 3 slides'),
                ('Quais slides não têm atividade?', 'os slides 1 e 3'),
                ('Tem slide vazio?', 'Slide 3 não tem nenhum bloco.'),
                ('Quanto tempo dura a aula?', 'Estimativa: cerca de'),
                ('Quantas listas tem?', 'tipo lista'),
                ('Tem vídeo?', 'nenhum bloco do tipo vídeo'),
                ('Qual é a estrutura da aula?', 'fim: slide 3'),
                ('Qual é o tema da apresentação?', 'O tema é'),
                ('Quais as notas do slide 9?', 'não existe o slide 9')]:
            self.assertIn(trecho, consultas.responder(p, frase) or '', frase)
            self.assertIn(tarefas.reconhecer(frase)[0], ('conversa', None), frase)

    def test_deixa_o_resto_para_o_modelo(self):
        p = projeto()
        for frase in ['Faça um resumo deste slide.', 'Tem alguma sugestão de atividade?', 'Tem algum slide ruim?',
                      'O que é uma árvore?', 'Crie um quiz.']:
            self.assertIsNone(consultas.responder(p, frase), frase)

    def test_na_execucao_nao_usa_o_modelo_nem_muda(self):
        p, eventos = projeto(), []
        antes = p.ndjson()
        executar(p, 'Pedido do professor: Quais slides são de quiz?', 'm',
                 lambda t, **c: eventos.append(dict(c, tipo=t)), Cancelamento(), Modelo())
        self.assertEqual('concluido', eventos[-1]['estado'])
        self.assertTrue(any(e['tipo'] == 'resposta' for e in eventos))
        self.assertEqual(antes, p.ndjson())


if __name__ == '__main__':
    unittest.main()
