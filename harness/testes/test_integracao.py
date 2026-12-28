"""Servidor, agente e blocos reais; só o Ollama é simulado. Rodar: python3 -m unittest testes.test_integracao"""
import json, os, socket, subprocess, sys, threading, time, unittest, urllib.request
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

RAIZ = Path(__file__).resolve().parent.parent
CHAMADAS = [('novo_slide', {'categoria': 'Grafos'}),
            ('adicionar_bloco', {'tipo': 'texto', 'dados': {'texto': 'A busca em largura visita por camadas.'}}),
            ('ferramenta_que_nao_existe', {})]


class Falso(BaseHTTPRequestHandler):
    fila = []

    def log_message(self, *a):
        pass

    def _json(self, corpo):
        dados = (json.dumps(corpo) + '\n').encode()
        self.send_response(200)
        self.send_header('Content-Type', 'application/json')
        self.send_header('Content-Length', str(len(dados)))
        self.end_headers()
        self.wfile.write(dados)

    def do_GET(self):
        self._json({'version': '9.9'} if self.path == '/api/version' else {'models': [{'name': 'falso:1b', 'size': 1}]})

    def do_POST(self):
        self.rfile.read(int(self.headers['Content-Length']))
        if self.path == '/api/show':
            return self._json({'capabilities': ['completion', 'tools']})
        msg = {'role': 'assistant', 'content': 'Terminei a aula.'}
        if Falso.fila:
            nome, args = Falso.fila.pop(0)
            msg = {'role': 'assistant', 'content': '', 'tool_calls': [{'function': {'name': nome, 'arguments': args}}]}
        self._json({'message': msg, 'done': True})


def porta_livre():
    with socket.socket() as s:
        s.bind(('127.0.0.1', 0))
        return s.getsockname()[1]


class Integracao(unittest.TestCase):
    def test_pedido_chega_ao_deck_valido(self):
        falso = ThreadingHTTPServer(('127.0.0.1', 0), Falso)
        threading.Thread(target=falso.serve_forever, daemon=True).start()
        Falso.fila = list(CHAMADAS)
        porta = porta_livre()
        ambiente = {**os.environ, 'OLLAMA_URL': 'http://127.0.0.1:%d' % falso.server_port, 'PYTHONDONTWRITEBYTECODE': '1'}
        ambiente.setdefault('NUWELL_CONFIG', os.devnull)
        servidor = subprocess.Popen([sys.executable, '-m', 'harness.servidor', '--porta', str(porta)], cwd=RAIZ, env=ambiente,
                                    stdout=subprocess.DEVNULL)
        base = 'http://127.0.0.1:%d' % porta
        try:
            for _ in range(50):
                try:
                    urllib.request.urlopen(base + '/api/aula', timeout=1)
                    break
                except OSError:
                    time.sleep(0.1)
            pedido = urllib.request.Request(base + '/api/execucoes', json.dumps({'pedido': 'Aula de BFS', 'modelo': 'falso:1b'}).encode(),
                                            {'Content-Type': 'application/json'})
            ident = json.load(urllib.request.urlopen(pedido, timeout=10))['id']
            corpo = urllib.request.urlopen(base + '/api/execucoes/%s/eventos' % ident, timeout=30).read().decode()
            eventos = [json.loads(l[6:]) for l in corpo.splitlines() if l.startswith('data: ')]
            self.assertEqual(eventos[-1]['tipo'], 'fim')
            self.assertEqual(eventos[-1]['estado'], 'concluido', eventos[-1])
            self.assertEqual([e['ok'] for e in eventos if e['tipo'] == 'resultado'], [True, True, False])
            aula = json.load(urllib.request.urlopen(base + '/api/aula', timeout=10))
            self.assertEqual([b['tipo'] for b in aula['resumo']['slides'][0]['blocos']], ['texto'])
            self.assertIn('camadas', aula['ndjson'])
        finally:
            servidor.terminate()
            servidor.wait(timeout=10)
            falso.shutdown()


if __name__ == '__main__':
    unittest.main()
