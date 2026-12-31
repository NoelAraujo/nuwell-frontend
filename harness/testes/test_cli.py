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

    def test_abrir_apos_gerar_publica_projeto_e_abre_url(self):
        with tempfile.TemporaryDirectory() as pasta:
            raiz = Path(pasta)
            ambiente = {'NUWELL_PROJECT_ROOT': pasta, 'NUWELL_URL': 'http://127.0.0.1:5191/'}

            def gerar(projeto, *_args, **_opcoes):
                projeto.executar('novo_slide', {'categoria': 'Definições'})
                projeto.executar('adicionar_texto', {'texto': 'Uma definição.'})
                return 'concluido', ''

            with mock.patch.dict(os.environ, ambiente), mock.patch.object(cli, 'criar_cliente') as criar, \
                    mock.patch.object(cli, 'rodar', side_effect=gerar), \
                    mock.patch.object(cli.webbrowser, 'open', return_value=True) as navegador, redirect_stdout(io.StringIO()):
                criar.return_value = (mock.Mock(), 'local')
                self.assertEqual(cli.main(['--abrir', 'Sistemas lineares']), 0)
            deck, = (raiz / 'projetos').glob('*/deck.ndjson')
            self.assertIn('Uma definição.', deck.read_text(encoding='utf-8'))
            navegador.assert_called_once_with('http://127.0.0.1:5191/editor?projeto=' + deck.parent.name)

    def test_abrir_arquivo_existente_dispensa_modelo(self):
        with tempfile.TemporaryDirectory() as pasta:
            deck = Path(pasta) / 'projetos' / 'sistemas-lineares' / 'deck.ndjson'
            projeto = Projeto()
            projeto.executar('novo_slide', {'categoria': 'Definições'})
            with redirect_stdout(io.StringIO()):
                cli.gravar(projeto, deck)
            with mock.patch.dict(os.environ, {'NUWELL_PROJECT_ROOT': pasta, 'NUWELL_URL': 'http://127.0.0.1:5190'}), \
                    mock.patch.object(cli, 'criar_cliente') as criar, \
                    mock.patch.object(cli.webbrowser, 'open', return_value=True) as navegador, redirect_stdout(io.StringIO()):
                self.assertEqual(cli.main(['--arquivo', str(deck), '--abrir']), 0)
            criar.assert_not_called()
            navegador.assert_called_once_with('http://127.0.0.1:5190/editor?projeto=sistemas-lineares')
            self.assertEqual(list(deck.parent.parent.iterdir()), [deck.parent])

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
        projeto._adicionar('titulo', {'titulo': 'Cinemática'})
        projeto._adicionar('lista', {'titulo': 'Tópicos', 'itens': ['MRU', 'MRUV']})
        with tempfile.TemporaryDirectory() as pasta:
            saida = Path(pasta) / 'aula.md'
            cli.exportar_markdown(projeto, saida)
            md = saida.read_text(encoding='utf-8')
        self.assertIn('Cinemática', md)
        self.assertIn('Tópicos', md)
        self.assertIn('- MRU', md)
        self.assertIn('- MRUV', md)

    def test_web_usa_wikipedia_quando_duckduckgo_pede_verificacao(self):
        from harness import recursos

        estado = {}
        saida = io.StringIO()
        resposta = '{"query":{"search":[{"title":"Óptica quântica","snippet":"<b>Luz</b> e matéria"}]}}'
        with mock.patch.object(recursos, '_abrir_url', side_effect=[b'<form id="challenge-form">', resposta.encode()]) as abrir:
            with redirect_stdout(saida):
                cli.tratar_comando_slash('/web óptica quântica', None, None, None, None, [], [], estado)
        self.assertIn('srsearch=%C3%B3ptica+qu%C3%A2ntica', abrir.call_args.args[0])
        self.assertIn('Wikipédia', saida.getvalue())
        self.assertIn('próximo pedido', saida.getvalue())
        self.assertEqual(estado['anexo_nome'], 'web: óptica quântica')
        self.assertIn('Luz e matéria', estado['anexo'])
        self.assertIn('https://pt.wikipedia.org/wiki/%C3%93ptica_qu%C3%A2ntica', estado['anexo'])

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

    def test_responder_sobre_arquivo_e_falsos_positivos(self):
        with tempfile.TemporaryDirectory() as pasta:
            destino = Path(pasta) / 'aula.ndjson'
            resp_novo = cli.responder_sobre_arquivo('onde esta esse arquivo?', destino)
            self.assertIsNotNone(resp_novo)
            self.assertIn('ainda não foi gravado', resp_novo)
            self.assertIn(str(destino.resolve()), resp_novo)

            destino.write_text('{}\n', encoding='utf-8')
            anterior = destino.with_name('aula.anterior.ndjson')
            anterior.write_text('{}\n', encoding='utf-8')
            for pergunta in (
                'onde esta esse arquivo?',
                'onde você salvou o arquivo da aula?',
                'qual o caminho da aula?',
                'onde está a aula?',
                'em que pasta ficou gravado?',
            ):
                resp = cli.responder_sobre_arquivo(pergunta, destino)
                self.assertIsNotNone(resp, pergunta)
                self.assertIn(str(destino.resolve()), resp)
                self.assertIn(str(anterior.resolve()), resp)

            for nao_sobre_arquivo in (
                'crie um slide explicando onde salvar arquivos no Linux',
                'explique onde fica o arquivo de configuração do Git',
                'onde está o grafo na aula?',
                'onde falamos de derivadas na aula?',
            ):
                self.assertIsNone(cli.responder_sobre_arquivo(nao_sobre_arquivo, destino), nao_sobre_arquivo)

    def test_modelo_por_numero_e_validacao_local(self):
        from harness.ollama import ErroOllama

        class ClienteLocalFalso:
            def modelos(self):
                return [
                    {'nome': 'qwen3:8b'},
                    {'nome': 'llama3.2:latest'},
                ]

            def capacidades(self, nome):
                if nome not in ('qwen3:8b', 'llama3.2:latest'):
                    raise ErroOllama('O modelo "%s" não está instalado no Ollama.' % nome)
                return ['completion', 'tools']

        cliente = ClienteLocalFalso()
        args = argparse.Namespace(modelo='qwen3:8b', modo_pdf='fiel', paginas=None, arquivo=None)
        est = self._estado()
        projeto = Projeto()
        destino = Path('aula.ndjson')

        buf = io.StringIO()
        with redirect_stdout(buf):
            cli.tratar_comando_slash('/modelo', projeto, destino, args, cliente, [], [], est)
            cli.tratar_comando_slash('/modelo 2', projeto, destino, args, cliente, [], [], est)
        self.assertEqual(args.modelo, 'llama3.2:latest')
        self.assertIn('llama3.2:latest', buf.getvalue())

        buf = io.StringIO()
        with redirect_stdout(buf):
            cli.tratar_comando_slash('/modelo 99', projeto, destino, args, cliente, [], [], est)
        self.assertEqual(args.modelo, 'llama3.2:latest')
        self.assertIn('Número de modelo inválido', buf.getvalue())

        buf = io.StringIO()
        with redirect_stdout(buf):
            cli.tratar_comando_slash('/modelo inexistente', projeto, destino, args, cliente, [], [], est)
        self.assertEqual(args.modelo, 'llama3.2:latest')
        self.assertIn('não está instalado', buf.getvalue())

        buf = io.StringIO()
        with redirect_stdout(buf):
            self.assertTrue(cli.configurar_por_pedido('use o modelo 1', args, cliente, est))
        self.assertEqual(args.modelo, 'qwen3:8b')

    def test_repl_nao_regravar_nem_sobrescrever_backup_sem_mudanca_e_responde_caminho(self):
        from harness import tarefas

        with tempfile.TemporaryDirectory() as pasta:
            destino = Path(pasta) / 'aula.ndjson'
            anterior = Path(pasta) / 'aula.anterior.ndjson'
            projeto = Projeto()
            projeto._criar_slide('introducao')
            projeto._adicionar('texto', {'texto': 'Conteúdo inicial.'})
            destino.write_text(projeto.ndjson(), encoding='utf-8')
            anterior.write_text('backup-original', encoding='utf-8')

            class ClienteMinimo:
                def versao(self):
                    return '0.0'

            entradas = iter(['onde esta esse arquivo?', 'algo que falha', '/sair'])
            buf = io.StringIO()
            with mock.patch.object(cli, 'criar_cliente', return_value=(ClienteMinimo(), 'local')), \
                 mock.patch.object(cli, 'configurar_readline'), \
                 mock.patch.object(cli, 'carregar_sessao', return_value=[]), \
                 mock.patch.object(cli, 'salvar_sessao'), \
                 mock.patch.object(cli, 'ler_entrada', side_effect=lambda _: next(entradas)), \
                 mock.patch.object(cli, 'rodar', return_value=('erro', '')) as mock_rodar, \
                 redirect_stdout(buf):
                codigo = cli.main(['--arquivo', str(destino)])

            self.assertEqual(codigo, 0)
            saida = buf.getvalue()
            self.assertIn(str(destino.resolve()), saida)
            self.assertEqual(mock_rodar.call_count, 1)
            self.assertEqual(mock_rodar.call_args.kwargs.get('arquivo_saida'), str(destino.resolve()))
            self.assertEqual(anterior.read_text(encoding='utf-8'), 'backup-original')
            self.assertNotIn('guardado em', saida)
            self.assertNotIn('salva em', saida)

            msgs = tarefas.mensagens_da_conversa(projeto, 'onde esta?', [], [], arquivo_saida=str(destino.resolve()))
            self.assertIn(str(destino.resolve()), msgs[0]['content'])

    def test_comandos_verificar_memoria_e_persistencia_com_memoria(self):
        from harness.memoria import MemoriaSessao

        with tempfile.TemporaryDirectory() as pasta:
            destino = Path(pasta) / 'aula.ndjson'
            arquivo_sess = Path(pasta) / 'sessao.json'
            projeto = Projeto()
            projeto._criar_slide('vazio')
            mem = MemoriaSessao(destino=destino, provedor='local', modelo='qwen3:8b')
            mem.registrar_decisao('tema', 'claro')
            est = self._estado()
            est['memoria'] = mem

            (_, projeto, destino, _), out_v = self._exec('/verificar', projeto, destino, [], [], est)
            self.assertIn('não tem nenhum bloco', out_v)

            (_, projeto, destino, _), out_m = self._exec('/memoria', projeto, destino, [], [], est)
            self.assertIn('Memória simbólica', out_m)
            self.assertIn('tema=claro', out_m)

            with mock.patch.object(cli, 'arquivo_sessao', return_value=arquivo_sess):
                cli.salvar_sessao(destino, [{'pergunta': 'p', 'resposta': 'r'}], mem)
                hist_lido = cli.carregar_sessao(destino)
                mem_lida = cli.carregar_memoria(destino)
                self.assertEqual(hist_lido, [{'pergunta': 'p', 'resposta': 'r'}])
                self.assertEqual(mem_lida.decisoes[0]['valor'], 'claro')

            class ClienteLista:
                def modelos(self):
                    return [{'nome': 'qwen3:8b'}, {'nome': 'llama3.2:latest'}]

            args = argparse.Namespace(modelo='qwen3:8b')
            buf = io.StringIO()
            with redirect_stdout(buf):
                self.assertTrue(cli._tratar_consulta_cli('quais modelos eu tenho disponíveis?', projeto, args, ClienteLista(), [], est))
                self.assertTrue(cli._tratar_consulta_cli('mostre o diff', projeto, args, ClienteLista(), ['linha anterior'], est))
            saida = buf.getvalue()
            self.assertIn('llama3.2:latest', saida)
            self.assertIn('+', saida)

    def test_comandos_regra_checkpoint_voltar_e_modo_rascunho_testar_aplicar_descartar(self):
        from harness.memoria import MemoriaSessao

        with tempfile.TemporaryDirectory() as pasta:
            destino = Path(pasta) / 'aula.ndjson'
            projeto = Projeto()
            projeto._criar_slide('inicial')
            projeto._adicionar('texto', {'texto': 'Original.'})
            mem = MemoriaSessao(destino=destino, provedor='local', modelo='qwen3:8b')
            est = self._estado()
            est['memoria'] = mem
            est['rascunho'] = None
            pilha = []

            # /regra adicionar, listar e remover
            (_, projeto, destino, _), out = self._exec('/regra Sempre usar exemplos simples', projeto, destino, [], pilha, est)
            self.assertIn('Regra guardada', out)
            (_, projeto, destino, _), out = self._exec('/regra', projeto, destino, [], pilha, est)
            self.assertIn('Sempre usar exemplos simples', out)
            (_, projeto, destino, _), out = self._exec('/regra remover 1', projeto, destino, [], pilha, est)
            self.assertIn('Regra removida', out)

            # /checkpoint e /voltar
            (_, projeto, destino, _), out = self._exec('/checkpoint v1', projeto, destino, [], pilha, est)
            self.assertIn('Checkpoint "v1" salvo', out)
            projeto._criar_slide('extra')
            projeto._adicionar('texto', {'texto': 'Extra.'})
            self.assertEqual(len(projeto.resumo()['slides']), 2)
            (_, projeto, destino, _), out = self._exec('/voltar v1', projeto, destino, [], pilha, est)
            self.assertIn('restaurada para o checkpoint "v1"', out)
            self.assertEqual(len(projeto.resumo()['slides']), 1)

            # /testar -> /descartar não altera projeto nem disco
            def simular_edicao(rascunho, pedido, *a, **kw):
                rascunho._criar_slide('teste')
                rascunho._adicionar('texto', {'texto': 'Simulado.'})
                return 'concluido', 'ok'

            with mock.patch.object(cli, 'rodar', side_effect=simular_edicao):
                (_, projeto, destino, _), out = self._exec('/testar adicione um slide de teste', projeto, destino, [], pilha, est)
            self.assertIn('Modo rascunho', out)
            self.assertEqual(len(projeto.resumo()['slides']), 1)
            self.assertIsNotNone(est['rascunho'])

            (_, projeto, destino, _), out = self._exec('/descartar', projeto, destino, [], pilha, est)
            self.assertIn('Rascunho descartado', out)
            self.assertEqual(len(projeto.resumo()['slides']), 1)
            self.assertIsNone(est['rascunho'])

            # /testar -> /aplicar confirma o rascunho no projeto e grava em disco
            with mock.patch.object(cli, 'rodar', side_effect=simular_edicao):
                (_, projeto, destino, _), _ = self._exec('/testar adicione um slide de teste', projeto, destino, [], pilha, est)
            (_, projeto, destino, _), out = self._exec('/aplicar', projeto, destino, [], pilha, est)
            self.assertIn('Rascunho aplicado', out)
            self.assertEqual(len(projeto.resumo()['slides']), 2)
            self.assertTrue(destino.exists())
