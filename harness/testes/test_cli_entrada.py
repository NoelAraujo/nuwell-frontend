"""Sugestões locais e edição interativa do terminal."""
import io
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from harness import cli_entrada as entrada


class Sugestoes(unittest.TestCase):
    def test_prefixos(self):
        self.assertEqual(entrada.sugestao(''), '')
        self.assertEqual(entrada.sugestao('crie uma a'), 'ula sobre ')
        self.assertEqual(entrada.sugestao('Adicione uma equac'), 'ão para ')
        self.assertEqual(entrada.sugestao('/prov'), 'edor ')
        self.assertEqual(entrada.sugestao('/provedor op'), 'enrouter')
        self.assertEqual(entrada.sugestao('/exportar nd'), 'json')
        self.assertEqual(entrada.sugestao('/ver'), 'ificar ')
        self.assertEqual(entrada.sugestao('/plano cont'), 'inuar')
        self.assertEqual(entrada.sugestao('/regra rem'), 'over ')
        self.assertEqual(entrada.sugestao('/check'), 'point ')
        self.assertEqual(entrada.sugestao('Crie uma aula sobre grafos com exem'), 'plos práticos e exercícios')
        self.assertEqual(entrada.sugestao('Crie uma aula sobre grafos com exemplos práticos e exercícios'), '')

    def test_contexto_e_historico(self):
        self.assertEqual(entrada.sugestao('Crie um slide', tema='Grafos'), ' sobre Grafos')
        self.assertEqual(entrada.sugestao('crie', ['Crie uma tabela de custos']), ' uma tabela de custos')
        self.assertEqual(entrada.sugestao('/s', ['/salvar segredo']), 'tatus ')
        self.assertEqual(entrada.sugestao('Oi', ['Oi\x1b[31m']), '')

    def test_pipe_usa_entrada_simples(self):
        with patch('sys.stdin', io.StringIO()):
            self.assertIsNone(entrada.criar_leitor())

    def test_tab_completa_sem_enviar_e_seta_recupera(self):
        try:
            from prompt_toolkit.application import create_app_session
            from prompt_toolkit.input import create_pipe_input
            from prompt_toolkit.output import DummyOutput
        except ImportError:
            self.skipTest('instale requirements-cli.txt')
        with tempfile.TemporaryDirectory() as pasta, create_pipe_input() as teclado, \
                create_app_session(input=teclado, output=DummyOutput()), \
                patch.object(entrada, 'HISTORICO', Path(pasta) / 'historico'), \
                patch('sys.stdin.isatty', return_value=True), patch('sys.stdout.isatty', return_value=True):
            ler = entrada.criar_leitor()
            teclado.send_text('Crie uma a\tGrafos\r')
            self.assertEqual(ler('> ', ''), 'Crie uma aula sobre Grafos')
            teclado.send_text('\x1b[A\r')
            self.assertEqual(ler('> ', ''), 'Crie uma aula sobre Grafos')
            teclado.send_text('/prov\top\t\r')
            self.assertEqual(ler('> ', ''), '/provedor openrouter')
            teclado.send_text('Crie um slide\r')
            self.assertEqual(ler('> ', 'Física'), 'Crie um slide')
