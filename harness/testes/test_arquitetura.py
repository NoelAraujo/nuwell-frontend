"""Testes da arquitetura neurosimbólica: verificador, memória da sessão, autorreparo e plano em fatias."""
import json
import tempfile
import threading
import unittest
import urllib.request
from pathlib import Path

from harness import agente, memoria, plano, servidor, verificador
from harness.blocos import Projeto
from harness.ollama import Cancelamento


class ClienteRoteiro:
    """Simula um modelo devolvendo respostas pré-programadas e registrando as mensagens recebidas."""

    formato_fixo = False

    def __init__(self, respostas):
        self.respostas = list(respostas)
        self.chamadas = []

    def capacidades(self, modelo):
        return ['completion', 'tools']

    def versao(self):
        return '1.0'

    def modelos(self):
        return [{'nome': 'simulado:1b', 'tamanho': 1, 'ferramentas': True, 'pensa': False}]

    def chat(self, corpo, cancelamento):
        self.chamadas.append(corpo)
        if not self.respostas:
            yield {'message': {'role': 'assistant', 'content': 'Pronto.'}, 'done': True}
            return
        msg = self.respostas.pop(0)
        yield {'message': msg, 'done': True}


class TestVerificador(unittest.TestCase):
    def test_detecta_erros_estruturais_e_avisos(self):
        p = Projeto()
        p._criar_slide('vazio')  # slide 1: vazio -> erro
        p._criar_slide('conteudo')  # slide 2: $ sem par + 3 equações soltas
        p._adicionar('texto', {'texto': 'A fórmula é $x^2 + 1 sem fechar.'})
        p._adicionar('equacao', {'latex': 'a = 1'})
        p._adicionar('equacao', {'latex': 'b = 2'})
        p._adicionar('equacao', {'latex': 'c = 3'})
        p._criar_slide('quiz')  # slide 3: quiz válido
        p._adicionar('atividade', {
            'modalidade': 'quiz',
            'pergunta': 'Quanto é 2+2?',
            'opcoes': ['3', '4'],
            'indiceCorreto': 1,
        })

        diag = verificador.verificar(p)
        self.assertFalse(diag['ok'])
        regras_erro = {e['regra'] for e in diag['erros']}
        regras_aviso = {a['regra'] for a in diag['avisos']}
        self.assertIn('slide_vazio', regras_erro)
        self.assertIn('latex_desbalanceado', regras_erro)
        self.assertIn('equacoes_soltas', regras_aviso)

        # Escopo restrito ao slide 3 deve passar sem erros
        diag3 = verificador.verificar(p, escopo_slides={3})
        self.assertTrue(diag3['ok'])
        self.assertEqual(diag3['erros'], [])

    def test_detecta_chaves_desbalanceadas_e_duplicacao(self):
        p = Projeto()
        p._criar_slide('s1')
        p._adicionar('titulo', {'titulo': 'Energia'})
        p._adicionar('equacao', {'latex': '\\frac{1}{2'})
        p._criar_slide('s2')
        p._adicionar('titulo', {'titulo': 'Energia'})
        p._adicionar('texto', {'texto': 'Conteúdo válido.'})

        diag = verificador.verificar(p)
        self.assertIn('latex_chaves_desbalanceadas', {e['regra'] for e in diag['erros']})
        self.assertIn('titulo_duplicado', {a['regra'] for a in diag['avisos']})
        self.assertIn('Erros estruturais', verificador.formatar_relatorio(diag))


class TestMemoriaSessao(unittest.TestCase):
    def test_fatos_consultas_e_serializacao(self):
        with tempfile.TemporaryDirectory() as pasta:
            destino = Path(pasta) / 'aula.ndjson'
            destino.write_text('{}\n', encoding='utf-8')
            mem = memoria.MemoriaSessao(destino=destino, provedor='local', modelo='qwen3:8b')
            mem.registrar_decisao('tema', 'escuro', origem='global')
            mem.registrar_episodio(
                pedido='Crie introdução',
                estado='concluido',
                mudou=True,
                ferramentas=['novo_slide', 'adicionar_bloco'],
                erros=['adicionar_bloco: campo ausente'],
                slides_depois=1,
            )

            self.assertIn(str(destino.resolve()), mem.responder('onde esta esse arquivo?') or '')
            self.assertIn('Crie introdução', mem.responder('o que você mudou?') or '')
            self.assertIn('campo ausente', mem.responder('qual foi o último erro?') or '')

            resumo = mem.resumo_para_prompt()
            self.assertIn('tema=escuro', resumo)
            self.assertIn('campo ausente', resumo)

            # Round-trip de serialização
            copia = memoria.MemoriaSessao.de_dict(mem.para_dict(), destino=destino)
            self.assertEqual(copia.modelo, 'qwen3:8b')
            self.assertEqual(len(copia.episodios), 1)
            self.assertEqual(len(copia.decisoes), 1)
            self.assertEqual(len(copia.falhas), 1)

    def test_consulta_verificacao_sem_modelo(self):
        p = Projeto()
        p._criar_slide('vazio')
        mem = memoria.MemoriaSessao()
        resp = mem.responder('tem algum erro nos slides?', projeto=p)
        self.assertIsNotNone(resp)
        self.assertIn('não tem nenhum bloco', resp)

    def test_consultas_completas_de_ambiente_arquivo_e_sessao(self):
        with tempfile.TemporaryDirectory() as pasta:
            base = Path(pasta)
            destino = base / 'aula.ndjson'
            destino.write_text('{}\n', encoding='utf-8')
            (base / 'notas.md').write_text('apoio', encoding='utf-8')
            proj_dir = base / 'projetos' / 'fisica-1'
            proj_dir.mkdir(parents=True)
            (proj_dir / 'deck.ndjson').write_text('{}\n', encoding='utf-8')

            mem = memoria.MemoriaSessao(destino=destino, provedor='local', modelo='qwen3:8b')
            mem.atualizar_ambiente(
                temperatura=0.3,
                contexto=16384,
                max_voltas=20,
                pensar=True,
                modo_pdf='guiada',
                modo_todos=False,
                anexo_nome='notas.md',
                passos_desfazer=3,
                url_editor='http://127.0.0.1:5190',
                url_ollama='http://127.0.0.1:11434',
                raiz_projetos=str(base),
                arquivo_sessao=str(base / 'sessao.json'),
                modo_cli=True,
            )
            mem.registrar_telemetria(tokens=450, duracao=2.4)
            mem.registrar_decisao('tema', 'escuro', origem='global')

            casos = [
                ('O arquivo tem alterações não salvas?', 'Todas as alterações estão salvas'),
                ('Quantos passos dá para desfazer?', '3 passo(s)'),
                ('Como eu abro essa aula no Nuwell?', 'http://127.0.0.1:5190'),
                ('Quais arquivos existem nesta pasta?', 'notas.md'),
                ('Qual material está anexado?', 'notas.md'),
                ('Quais projetos já existem salvos?', 'fisica-1'),
                ('Qual modelo estou usando?', 'qwen3:8b'),
                ('Qual a URL do Ollama?', '11434'),
                ('Qual a temperatura atual?', '0.30'),
                ('Qual o limite de contexto?', '16384'),
                ('Quantos tokens gastou a última execução?', '450 token(s)'),
                ('Quais decisões você guardou nesta sessão?', 'tema = escuro'),
                ('Onde fica salvo o histórico da conversa?', 'sessao.json'),
                ('Quais comandos existem no terminal?', '/plano'),
            ]
            for pergunta, esperado in casos:
                resp = mem.responder(pergunta)
                self.assertIsNotNone(resp, pergunta)
                self.assertIn(esperado, resp, pergunta)

    def test_regras_persistentes_checkpoints_e_dicas_corretivas(self):
        mem = memoria.MemoriaSessao()
        r1 = mem.aplicar_comando_regra('Lembre que a turma é do 1º ano do ensino médio.')
        self.assertIn('Regra guardada', r1)
        r2 = mem.aplicar_comando_regra('Nunca use integral dupla nesta aula.')
        self.assertIn('Regra guardada', r2)
        self.assertIn('1º ano', mem.responder('quais regras estão ativas?') or '')

        # Dica corretiva automática aparece no resumo de prompt quando há falha tipada
        mem.registrar_falha('slide_vazio', 'Slide 2 não tem nenhum bloco.')
        resumo = mem.resumo_para_prompt()
        self.assertIn('Regras persistentes do professor', resumo)
        self.assertIn('1º ano', resumo)
        self.assertIn('Prevenção de erros recorrentes', resumo)
        self.assertIn('novo_slide', resumo)

        # Remover regra por número
        rem = mem.aplicar_comando_regra('Esqueça a regra 1')
        self.assertIn('Regra removida', rem)
        self.assertEqual(len(mem.regras), 1)

        # Checkpoints + serialização
        mem.salvar_checkpoint('antes-layout', '{"v":1}\n', slides_count=3)
        self.assertIn('antes-layout', mem.responder('quais checkpoints existem?') or '')
        copia = memoria.MemoriaSessao.de_dict(mem.para_dict())
        self.assertEqual(len(copia.regras), 1)
        self.assertIsNotNone(copia.obter_checkpoint('antes-layout'))


class TestAutorreparoECompactacao(unittest.TestCase):
    def test_ciclo_verificacao_e_autorreparo_no_agente(self):
        p = Projeto()
        mem = memoria.MemoriaSessao()
        # 1) Modelo cria um slide vazio e tenta encerrar
        # 2) Verificador detecta slide_vazio e devolve instrução de reparo
        # 3) Modelo adiciona um texto e encerra com verificação OK
        cliente = ClienteRoteiro([
            {'role': 'assistant', 'content': '', 'tool_calls': [
                {'function': {'name': 'novo_slide', 'arguments': {'categoria': 'Introdução'}}},
            ]},
            {'role': 'assistant', 'content': 'Pronto, criei o slide.'},
            {'role': 'assistant', 'content': '', 'tool_calls': [
                {'function': {'name': 'adicionar_bloco', 'arguments': {
                    'tipo': 'texto', 'dados': {'texto': 'Texto corrigido após verificação.'}}}},
            ]},
            {'role': 'assistant', 'content': 'Slide preenchido e corrigido.'},
        ])
        eventos = []
        estado = agente.executar(
            p, 'Crie um slide de introdução', 'simulado:1b',
            lambda t, **c: eventos.append(dict(c, tipo=t)),
            Cancelamento(), cliente, memoria=mem,
        )
        self.assertEqual(estado, 'concluido')
        verifs = [e for e in eventos if e['tipo'] == 'verificacao']
        self.assertEqual(len(verifs), 2)
        self.assertFalse(verifs[0]['ok'])
        self.assertTrue(verifs[1]['ok'])
        # A 3ª chamada ao modelo deve conter o aviso do verificador
        msgs_reparo = cliente.chamadas[2]['messages']
        self.assertTrue(any('slide_vazio' in m.get('content', '') for m in msgs_reparo))
        # Slide final está válido e preenchido
        self.assertTrue(verificador.verificar(p)['ok'])
        self.assertEqual(len(mem.episodios), 1)

    def test_compactar_preserva_memoria_e_falhas(self):
        mem = memoria.MemoriaSessao()
        mem.registrar_decisao('estilo', 'minimalista')
        inicio = [{'role': 'system', 'content': 'S'}, {'role': 'user', 'content': 'U'}]
        voltas = [
            [{'role': 'assistant', 'content': 'A' * 300}, {'role': 'tool', 'content': 'R' * 300}],
            [{'role': 'assistant', 'content': 'B' * 300}, {'role': 'tool', 'content': 'T' * 300}],
            [{'role': 'assistant', 'content': 'C' * 100}],
        ]
        resumo = {'titulo': 'Aula', 'slides': [{'id': 's1', 'categoria': 'intro', 'blocos': []}]}
        compactadas = agente.compactar(
            inicio, voltas, limite=400, resumo=resumo,
            memoria=mem, falhas=['adicionar_bloco: campo faltando'],
        )
        texto = '\n'.join(m.get('content', '') for m in compactadas)
        self.assertIn('estilo=minimalista', texto)
        self.assertIn('campo faltando', texto)


class TestPlanoEmFatias(unittest.TestCase):
    def test_executa_fatia_valida_e_reverte_fatia_quebrada(self):
        p = Projeto()
        mem = memoria.MemoriaSessao()
        roteiro = {
            'titulo': 'Física Moderna',
            'objetivo': 'Aula curta de física moderna',
            'slides': [
                {'categoria': 'Abertura', 'titulo': 'O que é quantum?', 'objetivo': 'Introduzir o conceito.', 'blocos': ['titulo', 'texto'], 'criterio': 'Texto claro.'},
                {'categoria': 'Fórmula', 'titulo': 'Equação de Planck', 'objetivo': 'Mostrar E=hf.', 'blocos': ['equacao'], 'criterio': 'Fórmula válida.'},
            ],
        }
        # Fatia 1: cria slide válido com texto.
        # Fatia 2: cria slide vazio e insiste em encerrar sem preencher (esgotando reparos) -> rollback atômico!
        cliente = ClienteRoteiro([
            # Fatia 1
            {'role': 'assistant', 'content': '', 'tool_calls': [
                {'function': {'name': 'novo_slide', 'arguments': {'categoria': 'Abertura'}}},
                {'function': {'name': 'adicionar_bloco', 'arguments': {'tipo': 'texto', 'dados': {'texto': 'Energia é quantizada.'}}}},
            ]},
            {'role': 'assistant', 'content': 'Slide 1 pronto.'},
            # Fatia 2 (cria slide vazio e não corrige nas 2 chances de reparo)
            {'role': 'assistant', 'content': '', 'tool_calls': [
                {'function': {'name': 'novo_slide', 'arguments': {'categoria': 'Fórmula'}}},
            ]},
            {'role': 'assistant', 'content': 'Pronto.'},
            {'role': 'assistant', 'content': 'Pronto mesmo.'},
            {'role': 'assistant', 'content': 'Ainda pronto.'},
        ])
        eventos = []
        estado = plano.executar_plano(
            p, roteiro, 'simulado:1b',
            lambda t, **c: eventos.append(dict(c, tipo=t)),
            Cancelamento(), cliente, memoria=mem,
        )
        self.assertEqual(estado, 'concluido')
        # Slide 1 permaneceu; slide 2 (vazio/quebrado) foi revertido!
        self.assertEqual(len(p.resumo()['slides']), 1)
        self.assertEqual(p.resumo()['titulo'], 'Física Moderna')
        self.assertTrue(verificador.verificar(p)['ok'])
        self.assertEqual(mem.plano['etapas'][0]['estado'], 'concluido')
        self.assertEqual(mem.plano['etapas'][1]['estado'], 'falhou')
        self.assertIn('Fatia revertida', mem.plano['etapas'][1]['erro'])

        # Consulta o que falta no plano e retoma apenas a etapa 2 que falhou!
        falta = mem.responder('o que falta do plano?')
        self.assertIn('Equação de Planck', falta)
        self.assertNotIn('O que é quantum?', falta)

        cliente_retomada = ClienteRoteiro([
            {'role': 'assistant', 'content': '', 'tool_calls': [
                {'function': {'name': 'novo_slide', 'arguments': {'categoria': 'Fórmula'}}},
                {'function': {'name': 'adicionar_bloco', 'arguments': {'tipo': 'equacao', 'dados': {'latex': 'E = hf'}}}},
            ]},
            {'role': 'assistant', 'content': 'Slide 2 concluído.'},
        ])
        roteiro_salvo = plano.plano_da_memoria(mem)
        estado2 = plano.executar_plano(
            p, roteiro_salvo, 'simulado:1b',
            lambda t, **c: None,
            Cancelamento(), cliente_retomada, memoria=mem, somente_pendentes=True,
        )
        self.assertEqual(estado2, 'concluido')
        self.assertEqual(len(p.resumo()['slides']), 2)
        self.assertEqual(mem.plano['etapas'][0]['estado'], 'concluido')
        self.assertEqual(mem.plano['etapas'][1]['estado'], 'concluido')
        self.assertIn('já foram concluídas', mem.responder('o que falta do plano?') or '')


class TestServidorMemoriaEVerificacao(unittest.TestCase):
    def test_endpoints_verificar_memoria_e_arquivo_salvo(self):
        cliente = ClienteRoteiro([])
        with tempfile.TemporaryDirectory() as pasta:
            srv = servidor.criar_servidor(porta=0, cliente=cliente, raiz=pasta)
            t = threading.Thread(target=srv.serve_forever, daemon=True)
            t.start()
            base = 'http://127.0.0.1:%d' % srv.server_port
            try:
                # Carrega uma aula com slide vazio
                p = Projeto()
                p._criar_slide('capa')
                req = urllib.request.Request(
                    base + '/api/aula/carregar',
                    json.dumps({'ndjson': p.ndjson(), 'slide': 1}).encode(),
                    {'Content-Type': 'application/json'},
                )
                urllib.request.urlopen(req, timeout=5)

                # GET /api/aula/verificar
                diag = json.load(urllib.request.urlopen(base + '/api/aula/verificar', timeout=5))
                self.assertFalse(diag['ok'])
                self.assertEqual(diag['erros'][0]['regra'], 'slide_vazio')

                # POST /api/aula/salvar atualiza a memória simbólica da sessão
                req_save = urllib.request.Request(
                    base + '/api/aula/salvar',
                    json.dumps({'nome': 'Minha Aula'}).encode(),
                    {'Content-Type': 'application/json'},
                )
                salvo = json.load(urllib.request.urlopen(req_save, timeout=5))
                self.assertTrue(salvo['ok'])

                mem = json.load(urllib.request.urlopen(base + '/api/memoria', timeout=5))
                self.assertTrue(mem['arquivo']['existe'])
                self.assertEqual(mem['arquivo']['caminho'], str(Path(salvo['caminho']).resolve()))
            finally:
                srv.shutdown()
                srv.server_close()


if __name__ == '__main__':
    unittest.main()
