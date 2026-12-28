"""Sessões por apresentação e fila de execuções. Rodar: python3 -m unittest testes.test_sessoes"""
import json
import threading
import time
import unittest
import urllib.error
import urllib.request

from testes.test_servidor import FIM, OllamaFalso, ProjetoFalso, chamada, fala
from harness.ollama import Cliente
from harness.servidor import criar_servidor


class Sessoes(unittest.TestCase):
    def setUp(self):
        self.ollama = OllamaFalso()
        self.servidor = criar_servidor(0, fabrica=ProjetoFalso, cliente=Cliente(self.ollama.url), simultaneas=1)
        threading.Thread(target=self.servidor.serve_forever, args=(0.05,), daemon=True).start()
        self.addCleanup(self.ollama.server_close)
        self.addCleanup(self.ollama.shutdown)
        self.addCleanup(self.servidor.server_close)
        self.addCleanup(self.servidor.shutdown)

    def pedir(self, caminho, corpo=None):
        url = 'http://127.0.0.1:%d/api%s' % (self.servidor.server_port, caminho)
        pedido = urllib.request.Request(url, None if corpo is None else json.dumps(corpo).encode(),
                                        {'Content-Type': 'application/json'})
        try:
            with urllib.request.urlopen(pedido, timeout=10) as resposta:
                return resposta.status, json.loads(resposta.read())
        except urllib.error.HTTPError as erro:
            return erro.code, json.loads(erro.read())

    def iniciar(self, sessao):
        return self.pedir('/execucoes', {'sessao': sessao, 'pedido': sessao, 'modelo': 'falso'})

    def esperar(self, sessao, estado):
        for _ in range(200):
            atual = self.pedir('/estado?sessao=' + sessao)[1]['execucao']
            if atual and atual['estado'] == estado:
                return
            time.sleep(0.02)
        self.fail('a sessão %s não chegou a %s' % (sessao, estado))

    def textos(self, sessao):
        return json.loads(self.pedir('/aula?sessao=' + sessao)[1]['ndjson'])

    def test_tres_apresentacoes_rodam_uma_por_vez_sem_se_misturar(self):
        for texto in ('um', 'dois', 'tres'):
            self.ollama.roteiro += [[chamada('adicionar_texto', texto=texto), FIM], [fala('feito'), FIM]]
        for sessao in ('a', 'b', 'c'):
            self.assertEqual(self.iniciar(sessao)[0], 201)
        for sessao in ('a', 'b', 'c'):
            self.esperar(sessao, 'concluido')
        self.assertEqual([self.textos(s) for s in 'abc'], [['um'], ['dois'], ['tres']])
        self.assertEqual(self.textos('outra'), [])
        self.assertEqual(self.pedir('/estado')[1]['fila'], {'simultaneas': 1, 'rodando': 0, 'esperando': 0})

    def test_fila_cancelamento_e_409_por_sessao(self):
        self.ollama.roteiro += ['carregando', [fala('feito'), FIM]]
        _, primeira = self.iniciar('a')
        self.assertTrue(self.ollama.chegou.wait(5))
        _, segunda = self.iniciar('b')
        _, terceira = self.iniciar('c')
        self.esperar('b', 'na-fila')
        self.assertEqual(self.pedir('/estado')[1]['fila']['esperando'], 2)
        self.assertEqual(self.iniciar('a')[0], 409)
        self.assertEqual(self.iniciar('b')[0], 409)
        self.pedir('/execucoes/%s/cancelar' % segunda['id'], {})
        self.esperar('b', 'cancelado')
        self.pedir('/execucoes/%s/cancelar' % primeira['id'], {})
        self.esperar('a', 'cancelado')
        self.esperar('c', 'concluido')
        self.assertEqual(self.pedir('/estado')[1]['fila']['rodando'], 0)


if __name__ == '__main__':
    unittest.main()
