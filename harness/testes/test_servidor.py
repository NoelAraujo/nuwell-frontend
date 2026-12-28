"""Testes do agente e do servidor com um Projeto falso e um Ollama falso. Não usa modelo nem GPU."""
import http.client
import json
import os
import socket
import sys
import tempfile
import threading
import time
import unittest
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from harness import agente
from harness.ollama import Cancelamento, Cliente
from harness.servidor import criar_servidor

# Sem isto o servidor dos testes leria a conexão real da pessoa (e usaria a chave dela).
os.environ.setdefault('NUWELL_CONFIG', os.devnull)


class ProjetoFalso:
    def __init__(self, texto_ndjson=None):
        self.textos = json.loads(texto_ndjson) if texto_ndjson else []

    def ferramentas(self, pedido=""):
        return [{'type': 'function', 'function': {'name': 'adicionar_texto', 'parameters': {}}}]

    def executar(self, nome, args):
        if nome == 'ver_aula':
            return json.dumps(self.textos)
        if nome != 'adicionar_texto':
            raise ValueError('Ferramenta desconhecida: %s' % nome)
        if not args.get('texto'):
            raise ValueError('O texto é obrigatório.')
        self.textos.append(args['texto'])
        return 'ok'

    def ndjson(self):
        return json.dumps(self.textos)

    def resumo(self):
        blocos = [{'id': 'b%d' % i, 'tipo': 'texto', 'rotulo': t} for i, t in enumerate(self.textos)]
        return {'titulo': 'Aula', 'slides': [{'id': 's1', 'categoria': 'x', 'blocos': blocos}] if blocos else []}

    def prompt_sistema(self):
        return 'Monte a aula.'


def chamada(nome, **args):
    return {'message': {'role': 'assistant', 'tool_calls': [{'function': {'name': nome, 'arguments': args}}]}}


def fala(texto, campo='content'):
    return {'message': {'role': 'assistant', campo: texto}}


FIM = {'message': {'role': 'assistant', 'content': ''}, 'done': True, 'done_reason': 'stop'}


class OllamaFalso(ThreadingHTTPServer):
    daemon_threads = True

    def __init__(self):
        super().__init__(('127.0.0.1', 0), TratadorFalso)
        self.roteiro = []       # respostas de /api/chat: lista de pedaços, "carregando" ou (status, erro)
        self.recebidos = []
        self.capacidades = {'falso': ['completion', 'tools', 'thinking'], 'sem-ferramentas': ['completion']}
        self.desconectou = threading.Event()
        self.chegou = threading.Event()
        threading.Thread(target=self.serve_forever, args=(0.05,), daemon=True).start()

    @property
    def url(self):
        return 'http://127.0.0.1:%d' % self.server_port


class TratadorFalso(BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def _json(self, objeto, status=200):
        dados = json.dumps(objeto).encode()
        self.send_response(status)
        self.send_header('Content-Length', str(len(dados)))
        self.end_headers()
        self.wfile.write(dados)

    def do_GET(self):
        if self.path == '/api/version':
            self._json({'version': '0.0-falso'})
        else:
            self._json({'models': [{'name': n, 'size': 10, 'digest': n} for n in self.server.capacidades]})

    def do_POST(self):
        corpo = json.loads(self.rfile.read(int(self.headers['Content-Length'])))
        if self.path == '/api/show':
            if corpo['model'] not in self.server.capacidades:
                return self._json({'error': "model '%s' not found" % corpo['model']}, 404)
            return self._json({'capabilities': self.server.capacidades[corpo['model']]})
        self.server.recebidos.append(corpo)
        roteiro = self.server.roteiro.pop(0) if self.server.roteiro else [fala('Pronto.'), FIM]
        if isinstance(roteiro, tuple):
            return self._json({'error': roteiro[1]}, roteiro[0])
        if roteiro == 'carregando':  # nem os cabeçalhos são enviados, como no carregamento do modelo
            return self._esperar_desconexao()
        self.send_response(200)
        self.end_headers()
        for pedaco in roteiro:
            if pedaco == 'esperar':
                return self._esperar_desconexao()
            self.wfile.write(json.dumps(pedaco).encode() + b'\n')
            self.wfile.flush()

    def _esperar_desconexao(self):
        self.server.chegou.set()
        self.connection.settimeout(10)
        try:
            if self.connection.recv(1) == b'':
                self.server.desconectou.set()
        except ConnectionError:
            self.server.desconectou.set()
        except OSError:
            pass


class Base(unittest.TestCase):
    def setUp(self):
        self.falso = OllamaFalso()
        self.addCleanup(self._fechar, self.falso)

    @staticmethod
    def _fechar(servidor):
        servidor.shutdown()
        servidor.server_close()


class TesteAgente(Base):
    def rodar(self, roteiro, projeto=None, modelo='falso', **opcoes):
        self.falso.roteiro = roteiro
        eventos = []
        self.projeto = projeto or ProjetoFalso()
        agente.executar(self.projeto, 'Crie uma aula.', modelo,
                        lambda tipo, **c: eventos.append(dict(c, tipo=tipo)), Cancelamento(),
                        Cliente(self.falso.url), **opcoes)
        return [e for e in eventos if e['tipo'] not in ('etapa', 'tokens')]

    def test_caminho_feliz_e_erro_devolvido_ao_modelo(self):
        eventos = self.rodar([[fala('hum', 'thinking'), chamada('adicionar_texto'), FIM],
                              [chamada('adicionar_texto', texto='Oi.'), FIM]], pensar=True)
        self.assertEqual([e['tipo'] for e in eventos],
                         ['inicio', 'pensando', 'ferramenta', 'resultado', 'ferramenta', 'resultado', 'aula',
                          'resposta', 'fim'])
        self.assertFalse(eventos[3]['ok'])
        self.assertEqual(eventos[-1]['estado'], 'concluido')
        self.assertIn('obrigatório', self.falso.recebidos[1]['messages'][-1]['content'])
        self.assertTrue(self.falso.recebidos[0]['think'])
        self.assertTrue(self.falso.recebidos[0]['stream'])

    def test_argumentos_em_texto_invalido(self):
        ruim = {'message': {'tool_calls': [{'function': {'name': 'adicionar_texto', 'arguments': '{x'}}]}}
        eventos = self.rodar([[ruim, FIM]])
        self.assertIn('JSON', eventos[2]['texto'])
        self.assertEqual(eventos[-1]['estado'], 'concluido')

    def test_repeticao_com_erro_para(self):
        eventos = self.rodar([[chamada('adicionar_texto'), FIM]] * 10)
        self.assertEqual(eventos[-1]['estado'], 'limite')
        self.assertEqual(len(self.falso.recebidos), 3)

    def test_repeticao_com_sucesso_nao_duplica(self):
        eventos = self.rodar([[chamada('adicionar_texto', texto='Oi.'), FIM]] * 10)
        self.assertEqual(self.projeto.textos, ['Oi.'])
        self.assertEqual(eventos[-1]['estado'], 'limite')

    def test_limite_de_voltas(self):
        eventos = self.rodar([[chamada('adicionar_texto', texto=str(i)), FIM] for i in range(9)], max_voltas=3)
        self.assertEqual(eventos[-1]['estado'], 'limite')
        self.assertEqual(len(self.projeto.textos), 3)

    def test_resposta_vazia_duas_vezes(self):
        self.assertEqual(self.rodar([[FIM], [FIM]])[-1]['estado'], 'erro')

    def test_mensagens_de_erro(self):
        casos = [('nao-existe', [], 'ollama pull nao-existe'),
                 ('sem-ferramentas', [], 'não aceita ferramentas'),
                 ('falso', [(400, 'x does not support tools')], 'não aceita ferramentas'),
                 ('falso', [[{'error': 'boom'}]], 'boom'),
                 ('falso', [[fala('metade')]], 'antes do fim')]
        for modelo, roteiro, trecho in casos:
            fim = self.rodar(list(roteiro), modelo=modelo)[-1]
            self.assertEqual(fim['estado'], 'erro', trecho)
            self.assertIn(trecho, fim['mensagem'])

    def test_ollama_desligado(self):
        sock = socket.socket()
        sock.bind(('127.0.0.1', 0))
        porta = sock.getsockname()[1]
        sock.close()
        eventos = []
        agente.executar(ProjetoFalso(), 'x', 'falso', lambda tipo, **c: eventos.append(c), Cancelamento(),
                        Cliente('http://127.0.0.1:%d' % porta))
        self.assertIn('Não foi possível conectar', eventos[-1]['mensagem'])

    def test_contexto_pequeno_e_compactado(self):
        roteiro = [[chamada('adicionar_texto', texto='%d ' % i + 'a' * 900), FIM] for i in range(15)]
        eventos = self.rodar(roteiro, contexto=2048)
        self.assertEqual(eventos[-1]['estado'], 'concluido')
        ultimo = self.falso.recebidos[-1]['messages']
        self.assertLess(len(json.dumps(ultimo)), (2048 - 2048 // 3) * 3 + 2000)
        self.assertEqual([m['role'] for m in ultimo[:2]], ['system', 'user'])
        self.assertIn('omitidas', ultimo[2]['content'])
        self.assertEqual(ultimo[3]['role'], 'assistant')


class TesteServidor(Base):
    def setUp(self):
        super().setUp()
        pasta = tempfile.TemporaryDirectory()
        self.addCleanup(pasta.cleanup)
        self.raiz = Path(pasta.name)
        web = self.raiz / 'web'
        web.mkdir()
        (web / 'index.html').write_text('<p>oi</p>', encoding='utf-8')
        (self.raiz / 'segredo.txt').write_text('não', encoding='utf-8')
        self.servidor = criar_servidor(0, ProjetoFalso, Cliente(self.falso.url), self.raiz, web)
        self.servidor.batimento = 0.05
        threading.Thread(target=self.servidor.serve_forever, args=(0.05,), daemon=True).start()
        self.addCleanup(self._fechar, self.servidor)

    def pedir(self, metodo, caminho, corpo=None, cabecalhos=None):
        conexao = http.client.HTTPConnection('127.0.0.1', self.servidor.server_port, timeout=10)
        self.addCleanup(conexao.close)
        todos = {'Content-Type': 'application/json'} if metodo == 'POST' else {}
        todos.update(cabecalhos or {})
        conexao.request(metodo, caminho, None if corpo is None else json.dumps(corpo), todos)
        resposta = conexao.getresponse()
        dados = resposta.read()
        if resposta.getheader('Content-Type', '').startswith('application/json'):
            dados = json.loads(dados)
        return resposta.status, dados

    def iniciar(self, **extra):
        status, dados = self.pedir('POST', '/api/execucoes', dict(pedido='Crie.', modelo='falso', **extra))
        self.assertEqual(status, 201, dados)
        return dados['id']

    def eventos(self, identificador, sufixo='', cabecalhos=None):
        status, dados = self.pedir('GET', '/api/execucoes/%s/eventos%s' % (identificador, sufixo),
                                   cabecalhos=cabecalhos)
        if status != 200:
            return status
        return [json.loads(l[6:]) for l in dados.decode().splitlines() if l.startswith('data: ')]

    def test_execucao_sse_reconexao_desfazer_salvar(self):
        self.falso.roteiro = [[chamada('adicionar_texto', texto='Oi.'), FIM]]
        ident = self.iniciar()
        eventos = self.eventos(ident)
        self.assertEqual([e['seq'] for e in eventos], list(range(1, len(eventos) + 1)))
        self.assertEqual(eventos[-1]['tipo'], 'fim')
        self.assertEqual(self.eventos(ident, '?desde=3'), eventos[2:])
        self.assertEqual(self.eventos(ident, '?desde=1', {'Last-Event-ID': '4'}), eventos[4:])
        self.assertEqual(self.eventos(ident, '', {'Last-Event-ID': str(len(eventos))}), 204)

        estado = self.pedir('GET', '/api/estado')[1]
        self.assertTrue(estado['ollama']['ok'])
        self.assertEqual(estado['modelos'][0], {'nome': 'falso', 'tamanho': 10, 'ferramentas': True, 'pensa': True})
        self.assertEqual(estado['execucao'], {'id': ident, 'estado': 'concluido'})
        self.assertEqual(self.pedir('GET', '/api/aula')[1]['ndjson'], '["Oi."]')
        self.assertEqual(self.pedir('GET', '/api/aula/baixar')[1], b'["Oi."]')

        status, salvo = self.pedir('POST', '/api/aula/salvar', {'nome': '../Busca em Largura!'})
        self.assertEqual((status, salvo['slug']), (200, 'busca-em-largura'))
        self.assertEqual((self.raiz / 'projetos/busca-em-largura/deck.ndjson').read_text(), '["Oi."]')
        self.assertEqual(self.pedir('POST', '/api/aula/salvar', {'nome': 'busca em largura'})[0], 409)
        self.assertEqual(self.pedir('POST', '/api/aula/salvar',
                                    {'nome': 'busca em largura', 'substituir': True})[0], 200)

        self.eventos(self.iniciar())  # não muda a aula, logo não conta para o desfazer
        self.assertEqual(self.pedir('POST', '/api/aula/desfazer')[1]['resumo']['slides'], [])
        self.assertEqual(self.pedir('POST', '/api/aula/desfazer')[0], 409)
        self.assertEqual(self.pedir('POST', '/api/aula/nova')[0], 200)

    def _cancelar(self, roteiro):
        self.falso.roteiro = [roteiro]
        ident = self.iniciar()
        self.assertTrue(self.falso.chegou.wait(5))
        self.assertEqual(self.pedir('POST', '/api/execucoes', {'pedido': 'x', 'modelo': 'falso'})[0], 409)
        self.assertEqual(self.pedir('POST', '/api/aula/nova')[0], 409)
        antes = time.monotonic()
        status, dados = self.pedir('POST', '/api/execucoes/%s/cancelar' % ident)
        self.assertEqual((status, dados['estado']), (200, 'cancelado'))
        self.assertLess(time.monotonic() - antes, 2)
        self.assertTrue(self.falso.desconectou.wait(5), 'a conexão com o Ollama não foi fechada')
        self.assertEqual(self.eventos(ident)[-1]['estado'], 'cancelado')
        self.assertEqual(self.pedir('POST', '/api/execucoes/%s/cancelar' % ident)[0], 200)

    def test_cancelar_enquanto_carrega(self):
        self._cancelar('carregando')

    def test_cancelar_antes_do_primeiro_token(self):
        self._cancelar(['esperar'])

    def test_cancelar_no_meio(self):
        self._cancelar([fala('Oi'), 'esperar'])

    def test_pagina_que_se_desconecta_nao_para_a_execucao(self):
        self.falso.roteiro = ['carregando']
        ident = self.iniciar()
        sock = socket.create_connection(('127.0.0.1', self.servidor.server_port))
        sock.sendall(b'GET /api/execucoes/%s/eventos HTTP/1.1\r\nHost: localhost\r\n\r\n' % ident.encode())
        self.assertIn(b'200', sock.recv(100))
        sock.close()
        time.sleep(0.2)
        self.assertEqual(self.pedir('GET', '/api/estado')[1]['execucao']['estado'], 'rodando')
        self.pedir('POST', '/api/execucoes/%s/cancelar' % ident)

    def test_leitura_nao_descarta_sessoes(self):
        self.assertEqual(self.pedir('POST', '/api/aula/carregar', {'ndjson': '["a"]', 'sessao': 'minha'})[0], 200)
        for i in range(30):
            self.pedir('GET', '/api/aula?sessao=%d' % i)
        self.assertEqual(self.pedir('GET', '/api/aula?sessao=minha')[1]['ndjson'], '["a"]')

    def test_corpo_malformado_nao_derruba(self):
        corpo = {'pedido': 'x', 'modelo': 'falso', 'historico': {'a': 1}, 'termometro': 3}
        status, dados = self.pedir('POST', '/api/execucoes', corpo)
        self.assertEqual(status, 201, dados)
        self.eventos(dados['id'])
        for ruim in ({'esquecer': ['x']}, {'provedor': {}}):
            self.assertEqual(self.pedir('POST', '/api/conexao', ruim)[0], 400, ruim)

    def test_seguranca_e_validacao(self):
        porta = self.servidor.server_port
        corpo = {'pedido': 'x', 'modelo': 'falso'}
        self.assertEqual(self.pedir('GET', '/api/estado', cabecalhos={'Host': 'mal.example'})[0], 403)
        self.assertEqual(self.pedir('GET', '/', cabecalhos={'Host': '127.0.0.1.mal.example'})[0], 403)
        for origem in ('http://mal.example', 'null', 'http://localhost:1'):
            self.assertEqual(self.pedir('POST', '/api/execucoes', corpo, {'Origin': origem})[0], 403, origem)
        self.assertEqual(self.pedir('POST', '/api/aula/nova', cabecalhos={'Content-Type': 'text/plain'})[0], 415)
        self.assertEqual(self.pedir('POST', '/api/aula/nova',
                                    cabecalhos={'Origin': 'http://localhost:%d' % porta})[0], 200)
        for ruim in ({}, {'pedido': 'x'}, dict(corpo, contexto=1), dict(corpo, max_voltas='2')):
            status, dados = self.pedir('POST', '/api/execucoes', ruim)
            self.assertEqual(status, 400, ruim)
            self.assertIn('erro', dados)
        self.assertEqual(self.pedir('GET', '/')[1], b'<p>oi</p>')
        for caminho in ('/../segredo.txt', '/%2e%2e/segredo.txt', '/nada', '/api/nada'):
            self.assertEqual(self.pedir('GET', caminho)[0], 404, caminho)
        self.assertEqual(self.pedir('GET', '/api/execucoes/abc/eventos')[0], 404)


if __name__ == '__main__':
    unittest.main()
