"""Material do aluno no harness: só com a opção ligada ou pedido explícito; do contrário, só slides."""
import unittest

from harness import material, agente
from harness.blocos import Projeto
from harness.ollama import Cancelamento


class ClienteRoteiro:
    formato_fixo = False

    def __init__(self, respostas):
        self.respostas = list(respostas)
        self.chamadas = []

    def capacidades(self, modelo):
        return ['completion', 'tools']

    def chat(self, corpo, cancelamento):
        self.chamadas.append(corpo)
        msg = self.respostas.pop(0) if self.respostas else {'role': 'assistant', 'content': 'Pronto.'}
        yield {'message': msg, 'done': True}


def chamada(nome, **args):
    return {'role': 'assistant', 'content': '', 'tool_calls': [{'function': {'name': nome, 'arguments': args}}]}


def rodar(pedido, respostas, **opcoes):
    projeto = Projeto()
    cliente = ClienteRoteiro(respostas)
    eventos = []
    agente.executar(projeto, pedido, 'm', lambda tipo, **c: eventos.append((tipo, c)), Cancelamento(), cliente, **opcoes)
    return projeto, cliente, eventos


class TestDecisao(unittest.TestCase):
    def test_so_libera_com_opcao_ou_pedido_explicito(self):
        self.assertFalse(material.liberado('Crie uma aula de cinemática com 5 slides.'))
        self.assertFalse(material.liberado('Baseie o conteúdo neste material de apoio.'))
        self.assertTrue(material.liberado('Crie uma aula de cinemática.', ligado=True))
        for frase in ('Monte a aula com material do aluno.', 'Inclua exercícios resolvidos e propostos.',
                      'Crie uma lista de exercícios para casa.', 'Escreva o texto para o estudante.'):
            self.assertTrue(material.liberado(frase), frase)

    def test_negacao_vence(self):
        self.assertFalse(material.liberado('Crie a aula sem material do aluno.'))
        self.assertFalse(material.liberado('Não crie exercícios para casa.'))
        self.assertTrue(material.liberado('Sem material do aluno', ligado=True))  # a opção ligada manda


class TestFerramenta(unittest.TestCase):
    def test_desligado_a_ferramenta_nem_aparece_e_recusa(self):
        p = Projeto()
        self.assertNotIn('adicionar_material', [f['function']['name'] for f in p.ferramentas()])
        p.executar('novo_slide', {'categoria': 'A'})
        with self.assertRaises(ValueError):
            p.executar('adicionar_material', {'categoria': 'exemplo', 'texto': 'x'})
        with self.assertRaises(ValueError):
            p.executar('configurar_slide', {'config': {'material': [{'id': 'a', 'cat': 'explicacao', 'texto': 'x'}]}})
        self.assertNotIn('material', p.slides[0]['d'])

    def test_ligado_grava_nota_valida_no_deck(self):
        p = Projeto()
        p.definir_material(True)
        self.assertIn('adicionar_material', [f['function']['name'] for f in p.ferramentas()])
        p.executar('novo_slide', {'categoria': 'A'})
        p.executar('adicionar_texto', {'texto': 'Olá'})
        bloco = p.slides[0]['blocos'][0]['i']
        p.executar('adicionar_material', {'categoria': 'cabecalho', 'texto': 'Exercícios'})
        p.executar('adicionar_material', {'categoria': 'exercicio', 'texto': 'Calcule $2+2$.', 'bloco': bloco})
        p.executar('adicionar_material', {'categoria': 'solucao', 'texto': '**Passo 1** $2+2=4$'})
        notas = p.slides[0]['d']['material']
        self.assertEqual([n['cat'] for n in notas], ['cabecalho', 'exercicio', 'solucao'])
        self.assertEqual(len({n['id'] for n in notas}), 3)
        self.assertEqual(notas[1]['blockId'], bloco)
        self.assertIn('"material"', p.ndjson())

    def test_recusa_nota_ruim(self):
        p = Projeto()
        p.definir_material(True)
        p.executar('novo_slide', {'categoria': 'A'})
        for args in ({'categoria': 'xis', 'texto': 'a'}, {'categoria': 'exemplo', 'texto': ' '},
                     {'categoria': 'exemplo', 'texto': 'abre $x'}, {'categoria': 'exemplo', 'texto': 'a', 'bloco': 'nao'}):
            with self.assertRaises(ValueError, msg=args):
                p.executar('adicionar_material', args)


class TestAgente(unittest.TestCase):
    def test_prompt_diz_desligado_por_padrao(self):
        _, cliente, _ = rodar('Crie uma aula curta.', [])
        sistema = cliente.chamadas[0]['messages'][0]['content']
        self.assertIn('DESLIGADO', sistema)
        nomes = [f['function']['name'] for f in cliente.chamadas[0]['tools']]
        self.assertNotIn('adicionar_material', nomes)

    def test_opcao_ligada_instrui_e_oferece_a_ferramenta(self):
        _, cliente, _ = rodar('Crie uma aula curta.', [], material=True)
        sistema = cliente.chamadas[0]['messages'][0]['content']
        self.assertIn('LIGADO', sistema)
        self.assertIn('adicionar_material', [f['function']['name'] for f in cliente.chamadas[0]['tools']])

    def test_pedido_explicito_libera_sem_a_opcao(self):
        projeto, cliente, _ = rodar('Crie uma aula com exercícios resolvidos.', [
            chamada('novo_slide', categoria='A'),
            chamada('adicionar_material', categoria='exemplo', texto='Resolva $x+1=2$: **Passo 1** $x=1$.'),
        ])
        self.assertEqual(projeto.slides[0]['d']['material'][0]['cat'], 'exemplo')

    def test_sem_liberar_o_modelo_nao_consegue_gravar_material(self):
        projeto, _, eventos = rodar('Crie uma aula curta.', [
            chamada('novo_slide', categoria='A'),
            chamada('adicionar_material', categoria='exemplo', texto='x'),
        ])
        self.assertNotIn('material', projeto.slides[0]['d'])


if __name__ == '__main__':
    unittest.main()
