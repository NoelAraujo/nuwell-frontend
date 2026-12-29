"""Perguntas respondidas pelo arquivo, sem modelo."""
import unittest

from harness import consultas, tarefas
from harness.agente import executar
from harness.blocos import Projeto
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

    def test_novas_consultas_de_busca_inspecao_prontidao_e_catalogo(self):
        p = projeto()
        p.executar('configurar_aula', {'config': {'titulo': 'Ondas e Fourier'}})
        p.executar('novo_slide', {'categoria': 'Fórmulas'})
        p.executar('adicionar_bloco', {'tipo': 'titulo', 'dados': {'titulo': 'Transformada de Fourier'}})
        p.executar('adicionar_bloco', {'tipo': 'equacao', 'dados': {'latex': 'X(\\omega) = \\int x(t) e^{-i\\omega t} dt'}})
        p.executar('adicionar_bloco', {'tipo': 'video', 'dados': {'url': ''}})

        for frase, trecho in [
            ('Qual é o título da aula?', 'Ondas e Fourier'),
            ('Em qual slide estou agora?', 'slide 4 de 4'),
            ('Qual o título do slide 4?', 'Transformada de Fourier'),
            ('O que tem no slide 4?', 'equacao'),
            ('Em qual slide falo de "Fourier"?', 'Slide 4'),
            ('Onde aparece a palavra Fourier?', 'Slide 4'),
            ('Quais fórmulas existem na aula?', 'X(\\omega)'),
            ('Falta algum vídeo preencher?', 'sem URL/arquivo preenchido'),
            ('Quantas palavras tem a aula?', 'palavra(s) em 4 slide(s)'),
            ('Qual slide tem mais texto?', 'Slides com mais conteúdo'),
            ('A aula está pronta para apresentar?', 'Checklist de prontidão'),
            ('Quais tipos de bloco existem no Nuwell?', 'Tipos de bloco disponíveis no Nuwell'),
            ('Quais cenas 3D de óptica existem?', 'Cenas 3D de Óptica'),
            ('Quais simulações de movimento existem no Nuwell?', 'mru'),
            ('Quais temas existem no Nuwell?', 'dark (escuro)'),
            ('Quais transições existem no Nuwell?', 'fade'),
        ]:
            resp = consultas.responder(p, frase)
            self.assertIsNotNone(resp, frase)
            self.assertIn(trecho, resp, frase)

        # Catálogo também funciona em apresentação vazia
        vazio = Projeto()
        self.assertIn('Tipos de bloco disponíveis', consultas.responder(vazio, 'Quais tipos de bloco existem no Nuwell?') or '')
        self.assertIn('ainda não tem nenhum slide', consultas.responder(vazio, 'Quantos slides tem a aula?') or '')

        # Comandos de criação com '?' não devem ser capturados como consulta
        self.assertIsNone(consultas.responder(p, 'Crie um quiz?'))
        self.assertIsNone(consultas.responder(p, 'Adicione uma equação?'))

    def test_consultas_links_citacoes_codigo_faixa_comparacao_e_legibilidade(self):
        p = projeto()
        p.executar('novo_slide', {'categoria': 'Referências'})
        p.executar('adicionar_bloco', {'tipo': 'texto', 'dados': {'texto': 'Veja https://example.org/guia para mais detalhes.'}})
        p.executar('adicionar_bloco', {'tipo': 'citacao', 'dados': {'texto': 'Simplicidade importa.', 'fonte': 'Dijkstra'}})
        p.executar('adicionar_bloco', {'tipo': 'codigo', 'dados': {'linguagem': 'python', 'codigo': 'x = 1\nprint(x)'}})
        p.executar('adicionar_bloco', {'tipo': 'figura', 'dados': {'mermaid': 'graph LR\nA-->B'}})
        p.executar('adicionar_bloco', {'tipo': 'lista', 'dados': {'titulo': 'Passos', 'itens': ['i%d' % i for i in range(1, 10)]}})

        for frase, trecho in [
            ('Quais links existem na aula?', 'https://example.org/guia'),
            ('Quais citações existem na aula?', 'Dijkstra'),
            ('Quais blocos de código existem?', 'python (2 linha(s))'),
            ('Quais figuras estão sem legenda?', 'Slide 4'),
            ('Qual lista está longa demais?', '9 itens'),
            ('Mostre os slides 2 a 4', 'Slide 4'),
            ('Compare o slide 1 com o slide 4', 'Comparação entre slide 1 e slide 4'),
        ]:
            resp = consultas.responder(p, frase)
            self.assertIsNotNone(resp, frase)
            self.assertIn(trecho, resp, frase)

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
