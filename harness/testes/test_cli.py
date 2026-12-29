"""Modo de terminal com um Ollama simulado. Rodar: python3 -m unittest testes.test_cli"""
import argparse, io, os, subprocess, sys, tempfile, threading, unittest
from contextlib import redirect_stdout
from http.server import ThreadingHTTPServer
from pathlib import Path
from unittest import mock

from harness import __main__ as cli
from harness.blocos import Projeto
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


class ReplComandos(unittest.TestCase):
    def _estado(self):
        return {'provedor': 'local', 'todos': False, 'anexo': '', 'anexo_nome': ''}

    def _exec(self, linha, projeto, destino, historico=None, pilha=None, estado=None):
        buf = io.StringIO()
        args = argparse.Namespace(modelo='qwen3:8b', modo_pdf='fiel', paginas=None, arquivo=None)
        hist = historico if historico is not None else []
        pilha_d = pilha if pilha is not None else []
        est = estado if estado is not None else self._estado()
        with redirect_stdout(buf):
            res = cli.tratar_comando_slash(linha, projeto, destino, args, None, hist, pilha_d, est)
        return res, buf.getvalue()

    def test_comandos_status_slide_anexar_exportar_desfazer_diff(self):
        with tempfile.TemporaryDirectory() as pasta:
            destino = Path(pasta) / 'aula.ndjson'
            nota = Path(pasta) / 'apoio.md'
            nota.write_text('Resumo de grafos.', encoding='utf-8')
            projeto = Projeto()
            projeto._criar_slide('capa')
            projeto._criar_slide('texto')
            antes = projeto.ndjson()
            est = self._estado()
            pilha = []
            hist = [{'pergunta': 'oi', 'resposta': 'olá'}]

            (_, projeto, destino, _), out = self._exec('/status', projeto, destino, hist, pilha, est)
            self.assertIn('qwen3:8b', out)
            self.assertIn('Slides:   2', out)

            (_, projeto, destino, _), out = self._exec('/slide 1', projeto, destino, hist, pilha, est)
            self.assertIn('1/2', out)
            self.assertEqual(projeto.numero_atual(), 1)

            (_, projeto, destino, _), out = self._exec('/slide todos', projeto, destino, hist, pilha, est)
            self.assertTrue(est['todos'])

            (_, projeto, destino, _), out = self._exec('/anexar %s' % nota, projeto, destino, hist, pilha, est)
            self.assertEqual(est['anexo_nome'], 'apoio.md')
            self.assertIn('Resumo de grafos.', est['anexo'])

            (_, projeto, destino, _), out = self._exec('/exportar md', projeto, destino, hist, pilha, est)
            self.assertTrue(destino.with_suffix('.md').exists())

            pilha.append(antes)
            projeto._criar_slide('final')
            (_, projeto, destino, _), out = self._exec('/diff', projeto, destino, hist, pilha, est)
            self.assertIn('+', out)

            (_, projeto, destino, _), out = self._exec('/desfazer', projeto, destino, hist, pilha, est)
            self.assertEqual(len(projeto.resumo()['slides']), 2)

            (_, projeto, destino, _), out = self._exec('/recarregar', projeto, destino, hist, pilha, est)
            self.assertIn('recarregada', out)

            (_, projeto, destino, _), out = self._exec('/limpar', projeto, destino, hist, pilha, est)
            self.assertEqual(hist, [])

            (_, _, _, sair), _ = self._exec('/sair', projeto, destino, hist, pilha, est)
            self.assertTrue(sair)

    def test_sessao_persistente_e_rodape_tokens(self):
        with tempfile.TemporaryDirectory() as pasta:
            destino = Path(pasta) / 'sessao.ndjson'
            arquivo = Path(pasta) / 'sessao.json'
            salvo = [{'pergunta': 'p1', 'resposta': 'r1'}]
            with mock.patch.object(cli, 'arquivo_sessao', return_value=arquivo):
                cli.salvar_sessao(destino, salvo)
                self.assertEqual(cli.carregar_sessao(destino), salvo)

        buf = io.StringIO()
        with redirect_stdout(buf):
            tela = cli.Tela(False)
            tela('tokens', total=321)
            tela('fim', estado='concluido', mensagem='Feito.')
        self.assertIn('321 tokens', buf.getvalue())

    def test_recursos_data_arquivos_e_seguranca_url(self):
        from harness import recursos

        self.assertRegex(recursos.data_hora_atual(), r'^\d{4}-\d{2}-\d{2} \d{2}:\d{2} \(')
        with tempfile.TemporaryDirectory() as pasta:
            base = Path(pasta)
            (base / 'nota.txt').write_text('conteudo ok', encoding='utf-8')
            self.assertEqual(recursos.ler_arquivo_local('nota.txt', raiz=base), 'conteudo ok')
            nomes = [x['nome'] for x in recursos.listar_arquivos_locais('.', raiz=base)]
            self.assertIn('nota.txt', nomes)
            with self.assertRaises(ValueError):
                recursos.ler_arquivo_local('../fora.txt', raiz=base)
        with self.assertRaises(ValueError):
            recursos.ler_pagina_web('http://127.0.0.1:8080/segredo')
        with self.assertRaises(ValueError):
            recursos.ler_pagina_web('file:///etc/passwd')

    def test_autoconfiguracao_e_ordenacao_de_modelos_baratos(self):
        class ClienteFalso:
            def modelos(self):
                return [
                    {'nome': 'caro/model', 'preco_entrada': 5.0, 'preco_saida': 15.0},
                    {'nome': 'barato/model', 'preco_entrada': 0.1, 'preco_saida': 0.2},
                    {'nome': 'free/model:free', 'preco_entrada': 0.0, 'preco_saida': 0.0},
                ]

        args = argparse.Namespace(modelo='qwen3:8b', temperatura=0.5, contexto=8192, max_voltas=20, modo_pdf='fiel', sem_pensar=False, ver_pensamento=False)
        est = self._estado()
        buf = io.StringIO()
        with redirect_stdout(buf):
            self.assertTrue(cli.configurar_por_pedido('mude a temperatura para 0.2', args, ClienteFalso(), est))
            self.assertTrue(cli.configurar_por_pedido('aumente o contexto para 16384', args, ClienteFalso(), est))
            self.assertTrue(cli.configurar_por_pedido('mude o limite de voltas para 30', args, ClienteFalso(), est))
            self.assertTrue(cli.configurar_por_pedido('use modo pdf melhorado', args, ClienteFalso(), est))
            self.assertTrue(cli.configurar_por_pedido('use o modelo google/gemini-2.5-flash', args, ClienteFalso(), est))
            self.assertTrue(cli.configurar_por_pedido('desligue o pensamento', args, ClienteFalso(), est))
            self.assertTrue(cli.configurar_por_pedido('encontre um modelo barato', args, ClienteFalso(), est))
        self.assertAlmostEqual(args.temperatura, 0.2)
        self.assertEqual(args.contexto, 16384)
        self.assertEqual(args.max_voltas, 30)
        self.assertEqual(args.modo_pdf, 'melhorado')
        self.assertEqual(args.modelo, 'google/gemini-2.5-flash')
        self.assertTrue(args.sem_pensar)
        saida = buf.getvalue()
        self.assertLess(saida.index('free/model:free'), saida.index('barato/model'))
        self.assertLess(saida.index('barato/model'), saida.index('caro/model'))

    def test_nao_confunde_preposicao_com_nome_de_modelo(self):
        args = argparse.Namespace(modelo='qwen3:8b', temperatura=0.5, contexto=8192, max_voltas=20, modo_pdf='fiel', sem_pensar=False, ver_pensamento=False)
        est = self._estado()
        buf = io.StringIO()
        with redirect_stdout(buf):
            self.assertFalse(cli.configurar_por_pedido('troque para modelo de foo bar', args, None, est))
            self.assertFalse(cli.configurar_por_pedido('crie um slide sobre a temperatura do planeta', args, None, est))
            self.assertFalse(cli.configurar_por_pedido('monte uma aula explicando o modelo de dados', args, None, est))
            self.assertFalse(cli.configurar_por_pedido('troque o modelo para 16:9 na tela', args, None, est))
            self.assertFalse(cli.configurar_por_pedido('use o modelo com razao 1/2', args, None, est))
            self.assertFalse(cli.configurar_por_pedido('mostre como pensar sobre grafos', args, None, est))
        self.assertEqual(args.modelo, 'qwen3:8b')
        self.assertAlmostEqual(args.temperatura, 0.5)
        self.assertFalse(args.sem_pensar)

    def test_exportar_markdown_le_campo_d_e_itens(self):
        projeto = Projeto()
        projeto._criar_slide('capa')
        projeto.adicionar_bloco('titulo', {'titulo': 'Cinemática'})
        projeto.adicionar_bloco('lista', {'titulo': 'Tópicos', 'itens': ['MRU', 'MRUV']})
        with tempfile.TemporaryDirectory() as pasta:
            saida = Path(pasta) / 'aula.md'
            cli.exportar_markdown(projeto, saida)
            md = saida.read_text(encoding='utf-8')
        self.assertIn('Cinemática', md)
        self.assertIn('Tópicos', md)
        self.assertIn('- MRU', md)
        self.assertIn('- MRUV', md)

    def test_buscar_na_web_extrai_trecho_e_bloqueia_redirecionamento_privado(self):
        from harness import recursos

        html_ddg = (
            '<div class="result">'
            '<a class="result__a" href="https://example.org/fisica">Física Básica</a>'
            '<a class="result__snippet">Resumo sobre <b>cinemática</b> vetorial.</a>'
            '</div>'
        )
        with mock.patch.object(recursos, '_abrir_url', return_value=html_ddg.encode('utf-8')):
            res = recursos.buscar_na_web('cinematica', limite=3)
        self.assertEqual(len(res), 1)
        self.assertEqual(res[0]['titulo'], 'Física Básica')
        self.assertEqual(res[0]['url'], 'https://example.org/fisica')
        self.assertEqual(res[0]['trecho'], 'Resumo sobre cinemática vetorial.')

        handler = recursos._RedirecionamentoSeguro()
        req = mock.MagicMock()
        with self.assertRaises(ValueError):
            handler.redirect_request(req, None, 302, 'Found', {}, 'http://127.0.0.1/interno')
