"""Conexão: porta, provedor externo de mentira, chave protegida e modo de todos os slides."""
import json
import os
import stat
import tempfile
import threading
import unittest
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

from harness.agente import executar_em_todos
from harness.conexao import Conexao
from harness.ollama import Cancelamento, ErroOllama
from testes.frases import base
from testes.test_precisao import Modelo


class Falso(BaseHTTPRequestHandler):
    pedidos = []

    def log_message(self, *a):
        pass

    def _responder(self, status, corpo):
        dados = json.dumps(corpo).encode()
        self.send_response(status)
        self.send_header('Content-Length', str(len(dados)))
        self.end_headers()
        self.wfile.write(dados)

    def do_GET(self):
        if self.headers['Authorization'] != 'Bearer chave-boa':
            return self._responder(401, {'error': {'message': 'chave-ruim'}})
        self._responder(200, {'data': [{'id': 'a/com', 'supported_parameters': ['tools']},
                                       {'id': 'a/sem', 'supported_parameters': []}]})

    def do_POST(self):
        corpo = json.loads(self.rfile.read(int(self.headers['Content-Length'])))
        Falso.pedidos.append(corpo)
        self._responder(200, {'choices': [{'message': {'content': '```json\n{"a":1}\n```'}, 'finish_reason': 'stop'}]})


class TesteConexao(unittest.TestCase):
    def setUp(self):
        self.servidor = ThreadingHTTPServer(('127.0.0.1', 0), Falso)
        threading.Thread(target=self.servidor.serve_forever, daemon=True).start()
        os.environ['NUWELL_OPENROUTER_URL'] = 'http://127.0.0.1:%d' % self.servidor.server_port
        self.pasta = tempfile.TemporaryDirectory()
        self.arquivo = Path(self.pasta.name) / 'c.json'

    def tearDown(self):
        self.servidor.shutdown()
        self.servidor.server_close()
        self.pasta.cleanup()
        del os.environ['NUWELL_OPENROUTER_URL']

    def test_chave_errada_nao_troca_nem_grava(self):
        c = Conexao(self.arquivo)
        with self.assertRaises(ErroOllama):
            c.trocar('openrouter', chave='outra')
        self.assertEqual(('local', False), (c.provedor, self.arquivo.exists()))

    def test_troca_guarda_protegido_e_nao_devolve_a_chave(self):
        c = Conexao(self.arquivo)
        self.assertEqual(['a/com'], [m['nome'] for m in c.trocar('openrouter', chave='chave-boa')])
        self.assertEqual(0o600, stat.S_IMODE(self.arquivo.stat().st_mode))
        self.assertNotIn('chave-boa', json.dumps(c.descrever()))
        self.assertEqual('openrouter', Conexao(self.arquivo).provedor)

    def test_arquivo_estranho_nao_impede_de_abrir(self):
        for texto in ('[]', '{"provedor": [], "chaves": [1]}'):
            self.arquivo.write_text(texto)
            self.assertEqual('local', Conexao(self.arquivo).provedor, texto)

    def test_traduz_o_formato_fixo(self):
        c = Conexao(self.arquivo)
        c.trocar('openrouter', chave='chave-boa')
        [pedaco] = list(c.chat({'model': 'a/com', 'format': {'type': 'object'},
                                'messages': [{'role': 'user', 'content': 'oi'}]}, Cancelamento()))
        self.assertEqual('{"a":1}', pedaco['message']['content'])
        self.assertEqual('json_schema', Falso.pedidos[-1]['response_format']['type'])

    def test_todos_os_slides(self):
        p, eventos = base(), []
        p.executar('novo_slide', {'categoria': 'x'})
        p.executar('adicionar_lista', {'titulo': 'Outra', 'itens': ['um', 'dois']})
        par = ({'acao': 'numerar_lista', 'bloco': 'lista'}, {'com': 'letras'})
        executar_em_todos(p, 'Pedido do professor: Numere a lista com letras.', 'm',
                          lambda t, **c: eventos.append((t, c)), Cancelamento(), Modelo(*par, *par))
        self.assertEqual(['analisando', 'alterado'] * 2, [c['situacao'] for t, c in eventos if t == 'slide'])
        self.assertEqual(1, sum(t == 'fim' for t, _ in eventos))


if __name__ == '__main__':
    unittest.main()
