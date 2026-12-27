"""Modo de terminal com um Ollama simulado. Rodar: python3 -m unittest testes.test_cli"""
import os, subprocess, sys, tempfile, threading, unittest
from http.server import ThreadingHTTPServer
from pathlib import Path

from testes.test_integracao import CHAMADAS, RAIZ, Falso


class Terminal(unittest.TestCase):
    def rodar(self, url, *args):
        ambiente = {**os.environ, 'OLLAMA_URL': url, 'PYTHONDONTWRITEBYTECODE': '1'}
        return subprocess.run([sys.executable, '-m', 'harness', *args], cwd=RAIZ, env=ambiente, capture_output=True, text=True, timeout=60)

    def test_pedido_gera_arquivo_e_nao_sobrescreve(self):
        falso = ThreadingHTTPServer(('127.0.0.1', 0), Falso)
        threading.Thread(target=falso.serve_forever, daemon=True).start()
        Falso.fila = list(CHAMADAS)
        url = 'http://127.0.0.1:%d' % falso.server_port
        try:
            with tempfile.TemporaryDirectory() as pasta:
                saida = Path(pasta) / 'aula.ndjson'
                r = self.rodar(url, 'Aula de BFS', '--modelo', 'falso:1b', '-o', str(saida))
                self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
                self.assertIn('adicionar_bloco', r.stdout)
                self.assertIn('camadas', saida.read_text(encoding='utf-8'))
                antes = saida.read_bytes()
                r = self.rodar(url, 'outra', '--modelo', 'falso:1b', '-o', str(saida))
                self.assertEqual(r.returncode, 1)
                self.assertIn('já existe', r.stderr)
                self.assertEqual(saida.read_bytes(), antes)
        finally:
            falso.shutdown()
            falso.server_close()

    def test_ollama_desligado(self):
        r = self.rodar('http://127.0.0.1:1', 'x')
        self.assertEqual(r.returncode, 1)
        self.assertIn('Ollama', r.stderr)
