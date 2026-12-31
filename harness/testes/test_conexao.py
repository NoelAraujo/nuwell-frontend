"""Conexão: porta, provedor externo de mentira, chave protegida e modo de todos os slides."""
import json
import os
import stat
import tempfile
import threading
import unittest
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from unittest.mock import patch

from harness.agente import executar_em_todos
from harness.conexao import Conexao
from harness.ollama import Cancelamento, Cliente, ErroOllama
from testes.frases import base
from testes.test_precisao import Modelo


class Falso(BaseHTTPRequestHandler):
    pedidos = []
    controle = []

    def log_message(self, *a):
        pass

    def _responder(self, status, corpo):
        dados = json.dumps(corpo).encode()
        self.send_response(status)
        self.send_header('Content-Length', str(len(dados)))
        self.end_headers()
        self.wfile.write(dados)

    def do_GET(self):
        if self.headers['Authorization'] == 'Bearer strata-local':
            return self._responder(200, {'data': [
                {'id': 'sem-pensar', 'object': 'model', 'architecture': {'input_modalities': ['text', 'image']}},
                {'id': 'strata', 'object': 'model', 'architecture': {'input_modalities': ['text', 'image']}},
            ]})
        if self.headers['Authorization'] != 'Bearer chave-boa':
            return self._responder(401, {'error': {'message': 'chave-ruim'}})
        self._responder(200, {'data': [{'id': 'a/com', 'supported_parameters': ['tools']},
                                       {'id': 'a/sem', 'supported_parameters': []}]})

    def do_POST(self):
        corpo = json.loads(self.rfile.read(int(self.headers['Content-Length'])))
        if self.path.startswith('/unload'):
            Falso.controle.append(self.path)
            return self._responder(200, {'status': 'unloaded'})
        Falso.pedidos.append(corpo)
        if self.headers['Authorization'] == 'Bearer strata-local':
            if corpo.get('model') == 'sem-pensar' and corpo.get('reasoning_effort') not in (None, 'none'):
                return self._responder(400, {'error': {'message': '"sem-pensar" does not support thinking'}})
            return self._responder(200, {'choices': [{'message': {
                'content': '```json\n{"a":1}\n```', 'reasoning_content': 'pensei'}, 'finish_reason': 'stop'}],
                'usage': {'prompt_tokens': 1, 'completion_tokens': 1, 'total_tokens': 2}})
        self._responder(200, {'choices': [{'message': {'content': '```json\n{"a":1}\n```'}, 'finish_reason': 'stop'}]})


class FalsoOllama(BaseHTTPRequestHandler):
    pedidos = []

    def log_message(self, *a):
        pass

    def _json(self, status, corpo):
        dados = (json.dumps(corpo) + '\n').encode()
        self.send_response(status)
        self.send_header('Content-Type', 'application/json')
        self.send_header('Content-Length', str(len(dados)))
        self.end_headers()
        self.wfile.write(dados)

    def do_GET(self):
        if self.path == '/api/version':
            return self._json(200, {'version': '9.9'})
        if self.path == '/api/tags':
            return self._json(200, {'models': [{'name': 'falso:1b', 'size': 1, 'digest': 'd'}]})
        if self.path == '/api/ps':
            return self._json(200, {'models': [{'name': 'falso:1b', 'model': 'falso:1b'}]})
        self._json(404, {'error': 'nao'})

    def do_POST(self):
        corpo = json.loads(self.rfile.read(int(self.headers['Content-Length'])))
        FalsoOllama.pedidos.append((self.path, corpo))
        if self.path == '/api/show':
            return self._json(200, {'capabilities': ['completion', 'tools', 'thinking']})
        if self.path == '/api/generate':
            return self._json(200, {'model': corpo.get('model'), 'done': True})
        if self.path == '/api/chat':
            if corpo.get('think'):
                return self._json(400, {'error': '"falso:1b" does not support thinking'})
            return self._json(200, {'message': {'role': 'assistant', 'content': 'Feito.', 'tool_calls': []}, 'done': True})
        self._json(404, {'error': 'nao'})


class TesteConexao(unittest.TestCase):
    def setUp(self):
        self.servidor = ThreadingHTTPServer(('127.0.0.1', 0), Falso)
        threading.Thread(target=self.servidor.serve_forever, daemon=True).start()
        os.environ['NUWELL_OPENROUTER_URL'] = 'http://127.0.0.1:%d' % self.servidor.server_port
        os.environ['NUWELL_STRATA_URL'] = 'http://127.0.0.1:%d' % self.servidor.server_port
        self.pasta = tempfile.TemporaryDirectory()
        self.arquivo = Path(self.pasta.name) / 'c.json'

    def tearDown(self):
        self.servidor.shutdown()
        self.servidor.server_close()
        self.pasta.cleanup()
        del os.environ['NUWELL_OPENROUTER_URL']
        del os.environ['NUWELL_STRATA_URL']

    def test_chave_errada_nao_troca_nem_grava(self):
        c = Conexao(self.arquivo)
        with self.assertRaises(ErroOllama):
            c.trocar('openrouter', chave='outra')
        self.assertEqual(('local', False), (c.provedor, self.arquivo.exists()))

    def test_troca_guarda_protegido_e_nao_devolve_a_chave(self):
        c = Conexao(self.arquivo, gerenciar_gpu=False)
        self.assertEqual(['a/com'], [m['nome'] for m in c.trocar('openrouter', chave='chave-boa')])
        self.assertEqual(0o600, stat.S_IMODE(self.arquivo.stat().st_mode))
        self.assertNotIn('chave-boa', json.dumps(c.descrever()))
        self.assertEqual('openrouter', Conexao(self.arquivo).provedor)

    def test_arquivo_estranho_nao_impede_de_abrir(self):
        for texto in ('[]', '{"provedor": [], "chaves": [1]}'):
            self.arquivo.write_text(texto)
            self.assertEqual('local', Conexao(self.arquivo).provedor, texto)

    def test_traduz_o_formato_fixo(self):
        c = Conexao(self.arquivo, gerenciar_gpu=False)
        c.trocar('openrouter', chave='chave-boa')
        [pedaco] = list(c.chat({'model': 'a/com', 'format': {'type': 'object'},
                                'messages': [{'role': 'user', 'content': 'oi'}]}, Cancelamento()))
        self.assertEqual('{"a":1}', pedaco['message']['content'])
        self.assertEqual('json_schema', Falso.pedidos[-1]['response_format']['type'])

    def test_strata_local_usa_chave_padrao_e_json_schema(self):
        c = Conexao(self.arquivo, gerenciar_gpu=False)
        modelos = c.trocar('strata')
        self.assertEqual(['sem-pensar', 'strata'], [m['nome'] for m in modelos])
        self.assertEqual('strata', c.provedor)
        self.assertEqual('strata', Conexao(self.arquivo).provedor)
        self.assertNotIn('strata', c.descrever()['chaves'])
        self.assertEqual(['completion', 'tools', 'thinking', 'vision'], c.capacidades('strata'))
        [pedaco] = list(c.chat({'model': 'strata', 'format': {'type': 'object'}, 'think': True,
                                'messages': [{'role': 'user', 'content': 'oi'}]}, Cancelamento()))
        self.assertEqual('{"a":1}', pedaco['message']['content'])
        self.assertEqual('pensei', pedaco['message']['thinking'])
        self.assertEqual('json_schema', Falso.pedidos[-1]['response_format']['type'])
        self.assertEqual('high', Falso.pedidos[-1]['reasoning_effort'])
        list(c.chat({'model': 'strata', 'think': False,
                     'messages': [{'role': 'user', 'content': 'oi'}]}, Cancelamento()))
        self.assertEqual('none', Falso.pedidos[-1]['reasoning_effort'])

    def test_strata_sem_pensamento_repete_sem_raciocinio(self):
        c = Conexao(self.arquivo, gerenciar_gpu=False)
        c.trocar('strata')
        Falso.pedidos.clear()
        [pedaco] = list(c.chat({'model': 'sem-pensar', 'format': {'type': 'object'}, 'think': True,
                                'messages': [{'role': 'user', 'content': 'oi'}]}, Cancelamento()))
        self.assertEqual('{"a":1}', pedaco['message']['content'])
        self.assertEqual(2, len(Falso.pedidos))
        self.assertEqual('high', Falso.pedidos[0]['reasoning_effort'])
        self.assertEqual('none', Falso.pedidos[1]['reasoning_effort'])
        self.assertEqual(['completion', 'tools', 'vision'], c.capacidades('sem-pensar'))
        self.assertFalse(next(m for m in c.modelos() if m['nome'] == 'sem-pensar')['pensa'])

    def test_libera_o_modelo_do_strata_pela_api(self):
        c = Conexao(self.arquivo, gerenciar_gpu=False)
        c.trocar('strata')
        Falso.controle.clear()
        self.assertEqual('unloaded', c.cliente.liberar_gpu()['status'])
        self.assertEqual(['/unload?wait=1'], Falso.controle)

    def test_troca_libera_gpu_do_provedor_anterior(self):
        class FalsoCliente:
            def __init__(self):
                self.liberou = False
                self.descarregou = False

            def versao(self):
                return '1'

            def modelos(self):
                return []

            def liberar_gpu(self):
                self.liberou = True

            def descarregar(self):
                self.descarregou = True

        c = Conexao(self.arquivo, gerenciar_gpu=True)
        antigo = FalsoCliente()
        c.cliente, c.provedor = antigo, 'strata'
        with patch.object(c, '_criar', return_value=FalsoCliente()):
            c.trocar('local')
        self.assertTrue(antigo.liberou)

        c2 = Conexao(self.arquivo, gerenciar_gpu=True)
        antigo_local = FalsoCliente()
        c2.cliente, c2.provedor = antigo_local, 'local'
        with patch.object(c2, '_criar', return_value=FalsoCliente()):
            c2.trocar('strata')
        self.assertTrue(antigo_local.descarregou)

    def test_todos_os_slides(self):
        p, eventos = base(), []
        p.executar('novo_slide', {'categoria': 'x'})
        p.executar('adicionar_lista', {'titulo': 'Outra', 'itens': ['um', 'dois']})
        par = ({'acao': 'numerar_lista', 'bloco': 'lista'}, {'com': 'letras'})
        executar_em_todos(p, 'Pedido do professor: Numere a lista com letras.', 'm',
                          lambda t, **c: eventos.append((t, c)), Cancelamento(), Modelo(*par, *par))
        self.assertEqual(['analisando', 'alterado'] * 2, [c['situacao'] for t, c in eventos if t == 'slide'])
        self.assertEqual(1, sum(t == 'fim' for t, _ in eventos))


class TestePensamentoLocal(unittest.TestCase):
    def test_ollama_descarrega_os_modelos_carregados(self):
        servidor = ThreadingHTTPServer(('127.0.0.1', 0), FalsoOllama)
        threading.Thread(target=servidor.serve_forever, daemon=True).start()
        self.addCleanup(servidor.server_close)
        self.addCleanup(servidor.shutdown)
        FalsoOllama.pedidos.clear()
        cliente = Cliente('http://127.0.0.1:%d' % servidor.server_port)
        self.assertEqual(['falso:1b'], cliente.descarregar())
        self.assertIn(('/api/generate', {'model': 'falso:1b', 'keep_alive': 0}), FalsoOllama.pedidos)

    def test_ollama_local_repete_sem_pensamento(self):
        servidor = ThreadingHTTPServer(('127.0.0.1', 0), FalsoOllama)
        threading.Thread(target=servidor.serve_forever, daemon=True).start()
        self.addCleanup(servidor.server_close)
        self.addCleanup(servidor.shutdown)
        FalsoOllama.pedidos.clear()
        cliente = Cliente('http://127.0.0.1:%d' % servidor.server_port)
        self.assertIn('thinking', cliente.capacidades('falso:1b'))
        [pedaco] = list(cliente.chat({'model': 'falso:1b', 'think': True,
                                      'messages': [{'role': 'user', 'content': 'oi'}]}, Cancelamento()))
        self.assertEqual('Feito.', pedaco['message']['content'])
        self.assertEqual([True, False], [corpo.get('think') for caminho, corpo in FalsoOllama.pedidos
                                         if caminho == '/api/chat'])
        self.assertNotIn('thinking', cliente.capacidades('falso:1b'))


if __name__ == '__main__':
    unittest.main()
