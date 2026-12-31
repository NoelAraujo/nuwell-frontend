"""Servidor local (HTTP + SSE) do Nuwell Harness. Rodar: python3 -m harness.servidor"""
import argparse
import base64
import copy
import functools
import json
import mimetypes
import os
import re
import sys
import threading
import time
import unicodedata
import uuid
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, unquote, urlsplit

from . import agente, tarefas, pdfaula, plano, verificador
from .conexao import Conexao
from .memoria import MemoriaSessao
from .ollama import Cancelamento, Cliente, ErroOllama

PASTA = Path(__file__).resolve().parent.parent
PORTA = 8790
MAX_CORPO = 64 * 1024
MAX_APRESENTACAO = 32 * 1024 * 1024  # só para /api/aula/carregar
MAX_PEDIDO = 6000
MAX_EXECUCAO = pdfaula.MAX_PDF * 4 // 3 + MAX_CORPO  # o PDF vem em base64
MAX_DESFAZER = 20
MAX_EXECUCOES = 10          # execuções terminadas guardadas para reconexão
MAX_SESSOES = 20
SESSAO_PADRAO = 'padrao'    # quem não informa sessão (a página de teste)
TIPOS = {'.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json',
         '.svg': 'image/svg+xml'}


class ErroHTTP(Exception):
    def __init__(self, status, mensagem):
        super().__init__(mensagem)
        self.status = status


class ProjetoProtegido:
    """Envolve o Projeto com uma trava: a página lê enquanto o agente escreve.

    Cada método do projeto é chamado com a trava; `hasattr` responde o mesmo que no projeto.
    """

    def __init__(self, projeto):
        self.projeto = projeto
        self.trava = threading.RLock()

    def __getattr__(self, nome):
        metodo = getattr(self.projeto, nome)

        def travado(*args):
            with self.trava:
                return metodo(*args)
        return travado


class Execucao:
    def __init__(self):
        self.id = uuid.uuid4().hex[:12]
        self.estado = 'rodando'
        self.eventos = []
        self.condicao = threading.Condition()
        self.cancelamento = Cancelamento()
        self.terminou = threading.Event()
        self.inicio = time.monotonic()

    def emitir(self, tipo, **campos):
        with self.condicao:
            evento = dict(campos, tipo=tipo, seq=len(self.eventos) + 1,
                          t=round(time.monotonic() - self.inicio, 3))
            self.eventos.append(evento)
            if tipo == 'fim':
                self.estado = campos['estado']
                self.terminou.set()  # a partir daqui uma nova execução é aceita
            self.condicao.notify_all()


class Sessao:
    """Uma apresentação: a sua aula, a sua memória simbólica, a sua execução e a sua pilha de desfazer."""

    def __init__(self, projeto):
        self.projeto = ProjetoProtegido(projeto)
        self.memoria = MemoriaSessao()
        self.atual = None
        self.anteriores = []

    def rodando(self):
        """Rodando ou esperando na fila."""
        return self.atual is not None and not self.atual.terminou.is_set()


class Fila:
    """No máximo `simultaneas` execuções ao mesmo tempo; as demais esperam por ordem de chegada."""

    def __init__(self, simultaneas):
        self.simultaneas = max(1, simultaneas)
        self.ativas = 0
        self.espera = []
        self.condicao = threading.Condition()

    def entrar(self, execucao):
        with self.condicao:
            if not self.espera and self.ativas < self.simultaneas:
                self.ativas += 1
                execucao.estado = 'rodando'
            else:
                execucao.estado = 'na-fila'
                self.espera.append(execucao)

    def aguardar(self, execucao):
        """Bloqueia até chegar a vez. Devolve False se a execução foi cancelada na fila."""
        posicao = None
        while True:
            with self.condicao:
                if execucao not in self.espera:
                    return True
                if execucao.cancelamento.cancelado:
                    self.espera.remove(execucao)
                    self.condicao.notify_all()
                    return False
                if self.espera[0] is execucao and self.ativas < self.simultaneas:
                    self.espera.pop(0)
                    self.ativas += 1
                    execucao.estado = 'rodando'
                    self.condicao.notify_all()
                    return True
                nova = self.espera.index(execucao) + 1
                if nova == posicao:
                    self.condicao.wait(1)
                    continue
                posicao = nova
            execucao.emitir('fila', posicao=posicao)

    def sair(self):
        with self.condicao:
            self.ativas -= 1
            self.condicao.notify_all()

    def acordar(self):
        with self.condicao:
            self.condicao.notify_all()

    def resumo(self):
        with self.condicao:
            return {'simultaneas': self.simultaneas, 'rodando': self.ativas, 'esperando': len(self.espera)}


class Aplicacao:
    """Estado do servidor: uma sessão por apresentação e a fila de execuções."""

    def __init__(self, fabrica, cliente, raiz, web, simultaneas=1):
        self.fabrica = fabrica
        self.cliente = cliente
        self.raiz = Path(raiz)
        self.web = Path(web).resolve()
        self.trava = threading.Lock()
        self.sessoes = {}
        self.execucoes = {}
        self.fila = Fila(simultaneas)

    def sessao(self, nome=None):
        """Para leitura. Não guarda sessão nova: um GET (até de outro site) não pode descartar as outras."""
        with self.trava:
            return self._sessao(nome, criar=False)

    def _sessao(self, nome, criar=True):
        nome = SESSAO_PADRAO if nome is None else nome
        if not isinstance(nome, str) or not 0 < len(nome) <= 120 or not nome.isprintable():
            raise ErroHTTP(400, 'O nome da sessão é inválido.')
        sessao = self.sessoes.pop(nome, None)
        if sessao is None:
            sessao = Sessao(self.fabrica())
            if not criar:
                return sessao
            paradas = [n for n, s in self.sessoes.items() if not s.rodando()]
            while len(self.sessoes) >= MAX_SESSOES and paradas:
                del self.sessoes[paradas.pop(0)]  # a usada há mais tempo
        self.sessoes[nome] = sessao  # vai para o fim: a mais recente
        return sessao

    def _exigir_parado(self, sessao):
        if sessao.rodando():
            raise ErroHTTP(409, 'Há uma execução em andamento nesta apresentação. Cancele ou espere terminar.')

    def _copiar(self, sessao):
        with sessao.projeto.trava:
            return copy.deepcopy(sessao.projeto.projeto)

    def iniciar(self, opcoes, nome=None, todos=False):
        with self.trava:
            sessao = self._sessao(nome)
            self._exigir_parado(sessao)
            execucao = Execucao()
            projeto, anterior = sessao.projeto, self._copiar(sessao)
            foto = projeto.ndjson()
            sessao.anteriores = (sessao.anteriores + [anterior])[-MAX_DESFAZER:]
            sessao.atual = self.execucoes[execucao.id] = execucao
            terminadas = [i for i, e in self.execucoes.items() if e.terminou.is_set()]
            for antiga in terminadas[:max(0, len(terminadas) - MAX_EXECUCOES)]:
                del self.execucoes[antiga]
            self.fila.entrar(execucao)
            cliente = self.cliente.cliente  # trocar a conexão no meio não muda esta execução

        def emitir(tipo, **campos):
            if tipo == 'fim':
                # Execução que não mudou nada não entra na pilha de desfazer.
                with self.trava:
                    if projeto.ndjson() == foto and sessao.anteriores and sessao.anteriores[-1] is anterior:
                        sessao.anteriores.pop()
            execucao.emitir(tipo, **campos)

        pdf = opcoes.pop('pdf', None)
        delegacao = None if pdf is not None or todos or opcoes.get('conversa') else plano.pedido_delegado(opcoes['pedido'])

        def rodar():
            if not self.fila.aguardar(execucao):
                emitir('fim', estado='cancelado', mensagem='O pedido foi cancelado antes de chegar a sua vez.')
                return
            try:
                rodar_agente = agente.executar_em_todos if todos else agente.executar
                if pdf is not None:
                    rodar_agente = functools.partial(pdfaula.executar, dados=pdf)
                else:
                    if delegacao is not None:
                        rodar_agente = plano.delegar
                        opcoes['pedido'] = delegacao
                    sessao.memoria.atualizar_ambiente(
                        provedor=self.cliente.provedor,
                        modelo=opcoes.get('modelo'),
                        temperatura=opcoes.get('temperatura'),
                        contexto=opcoes.get('contexto'),
                        max_voltas=opcoes.get('max_voltas'),
                        pensar=opcoes.get('pensar'),
                        modo_todos=todos,
                        passos_desfazer=len(sessao.anteriores),
                        url_ollama=getattr(self.cliente, 'url', ''),
                        raiz_projetos=str(self.raiz),
                    )
                    opcoes['memoria'] = sessao.memoria
                rodar_agente(projeto, emitir=emitir, cancelamento=execucao.cancelamento,
                             cliente=cliente, **opcoes)
            except BaseException as erro:
                if not execucao.terminou.is_set():
                    execucao.emitir('fim', estado='erro', mensagem='Ocorreu um erro interno no harness: %s' % erro)
                raise
            finally:
                self.fila.sair()

        threading.Thread(target=rodar, daemon=True).start()
        return execucao

    def buscar(self, identificador):
        execucao = self.execucoes.get(identificador)
        if execucao is None:
            raise ErroHTTP(404, 'Essa execução não existe mais.')
        return execucao

    def cancelar(self, execucao):
        if not execucao.terminou.is_set():
            execucao.cancelamento.cancelar()
            self.fila.acordar()
            execucao.terminou.wait(3)

    def nova(self, nome=None):
        with self.trava:
            sessao = self._sessao(nome)
            self._exigir_parado(sessao)
            sessao.projeto = ProjetoProtegido(self.fabrica())
            sessao.memoria.limpar()
            sessao.anteriores = []
            sessao.atual = None
            return sessao

    def aplicar_proposta(self, mudancas, nome=None):
        """Grava o que a pessoa aprovou na conversa. Não usa o modelo."""
        if not isinstance(mudancas, list) or not mudancas or not all(isinstance(m, dict) for m in mudancas[:200]):
            raise ErroHTTP(400, 'Não há mudanças para aplicar.')
        with self.trava:
            sessao = self._sessao(nome)
            self._exigir_parado(sessao)
            anterior = self._copiar(sessao)
            try:
                feitas = tarefas.aplicar(sessao.projeto, mudancas[:200])
            except (ValueError, TypeError) as erro:
                sessao.projeto = ProjetoProtegido(anterior)  # um bloco pode já ter sido gravado
                raise ErroHTTP(400, str(erro) if isinstance(erro, ValueError)
                               else 'As mudanças enviadas estão em um formato inválido.')
            if not feitas:
                raise ErroHTTP(409, 'O texto do slide mudou desde a proposta. Peça uma nova.')
            sessao.anteriores = (sessao.anteriores + [anterior])[-MAX_DESFAZER:]
        return {'ok': True, 'feitas': feitas}

    def desfazer(self, nome=None):
        with self.trava:
            sessao = self._sessao(nome)
            self._exigir_parado(sessao)
            if not sessao.anteriores:
                raise ErroHTTP(409, 'Não há nada para desfazer.')
            sessao.projeto = ProjetoProtegido(sessao.anteriores.pop())
            sessao.memoria.atualizar_ambiente(passos_desfazer=len(sessao.anteriores))
            return sessao

    def carregar(self, texto, slide, nome=None):
        """Passa a trabalhar sobre a apresentação aberta no editor, no slide indicado (1 é o primeiro)."""
        if not isinstance(texto, str) or not texto.strip():
            raise ErroHTTP(400, 'Envie a apresentação no campo ndjson.')
        with self.trava:
            sessao = self._sessao(nome)
            self._exigir_parado(sessao)
            try:
                projeto = self.fabrica(texto)
            except Exception as erro:
                raise ErroHTTP(400, 'Não foi possível ler a apresentação: %s' % erro)
            slides = getattr(projeto, 'slides', [])
            if type(slide) is int and 1 <= slide <= len(slides):
                projeto.atual = slides[slide - 1]['i']
            sessao.projeto = ProjetoProtegido(projeto)
            sessao.anteriores = []
            return sessao

    def salvar(self, nome, substituir, da_sessao=None):
        if not isinstance(nome, str):
            raise ErroHTTP(400, 'Informe o nome do projeto.')
        simples = unicodedata.normalize('NFKD', nome).encode('ascii', 'ignore').decode().lower()
        slug = re.sub(r'[^a-z0-9]+', '-', simples).strip('-')[:60].strip('-')
        if not slug:
            raise ErroHTTP(400, 'O nome do projeto precisa ter letras ou números.')
        with self.trava:
            sessao = self._sessao(da_sessao)
            self._exigir_parado(sessao)
            texto = sessao.projeto.ndjson()
            destino = self.raiz / 'projetos' / slug / 'deck.ndjson'
            try:
                destino.parent.mkdir(parents=True, exist_ok=True)
                if substituir:
                    temporario = destino.with_name('.deck.ndjson.tmp')
                    temporario.write_text(texto, encoding='utf-8')
                    os.replace(temporario, destino)
                else:
                    with open(destino, 'x', encoding='utf-8') as arquivo:
                        arquivo.write(texto)
            except FileExistsError:
                raise ErroHTTP(409, 'Já existe um projeto salvo com o nome "%s". Confirme para substituir.' % slug)
            except OSError as erro:
                raise ErroHTTP(500, 'Não foi possível salvar o projeto: %s.' % (erro.strerror or erro))
            sessao.memoria.definir_arquivo(destino, salvo=True)
            sessao.memoria.atualizar_ambiente(raiz_projetos=str(self.raiz), passos_desfazer=len(sessao.anteriores))
        return {'ok': True, 'slug': slug, 'caminho': str(destino)}

    def conectar(self, corpo):
        with self.trava:
            if any(x.rodando() for x in self.sessoes.values()):
                raise ErroHTTP(409, 'Há um pedido em andamento. Espere terminar antes de trocar a conexão.')
        try:
            if corpo.get('esquecer'):
                self.cliente.esquecer(corpo['esquecer'])
                modelos = []
            else:
                modelos = self.cliente.trocar(corpo.get('provedor'), corpo.get('porta'), corpo.get('chave'))
        except ErroOllama as erro:
            raise ErroHTTP(400, str(erro))
        return dict(self.cliente.descrever(), modelos=len(modelos))

    def estado(self, nome=None):
        ollama = {'ok': False, 'url': self.cliente.url, 'versao': None, 'erro': None}
        modelos = []
        try:
            ollama['versao'] = self.cliente.versao()
            modelos = self.cliente.modelos()
            ollama['ok'] = True
        except ErroOllama as erro:
            ollama['erro'] = str(erro)
        sessao = self.sessao(nome)
        execucao = sessao.atual
        return {'ollama': ollama, 'modelos': modelos,
                'execucao': {'id': execucao.id, 'estado': execucao.estado} if execucao else None,
                'aula': sessao.projeto.resumo(), 'fila': self.fila.resumo()}


def _numero(corpo, chave, padrao, minimo, maximo, tipo):
    valor = corpo.get(chave)
    if valor is None:
        return padrao
    if isinstance(valor, bool) or not isinstance(valor, (int, float)) or not minimo <= valor <= maximo \
            or (tipo is int and valor != int(valor)):
        raise ErroHTTP(400, 'O campo "%s" precisa ser um número entre %s e %s.' % (chave, minimo, maximo))
    return tipo(valor)


def _ultimos(corpo, chave):
    valor = corpo.get(chave)
    return valor if isinstance(valor, list) else []


def _contexto_da_conversa(corpo):
    historico = [{'pergunta': str(h.get('pergunta', ''))[:2000], 'resposta': str(h.get('resposta', ''))[:3000]}
                 for h in _ultimos(corpo, 'historico')[-4:] if isinstance(h, dict)]
    termometro = [{'slide': t['slide'], 'nivel': str(t.get('nivel', '')), 'motivo': str(t.get('motivo', ''))[:200],
                   'score': t['score'] if isinstance(t.get('score'), (int, float)) else 0}
                  for t in _ultimos(corpo, 'termometro')[:500]
                  if isinstance(t, dict) and type(t.get('slide')) is int]
    return {'conversa': corpo.get('conversa') is True, 'historico': historico, 'termometro': termometro}


def _pdf(valor):
    try:
        dados = base64.b64decode(valor, validate=True)
    except (TypeError, ValueError):
        raise ErroHTTP(400, 'O PDF chegou corrompido.')
    if not dados.startswith(b'%PDF'):
        raise ErroHTTP(400, 'O arquivo não é um PDF.')
    if len(dados) > pdfaula.MAX_PDF:
        raise ErroHTTP(413, 'O PDF é grande demais. Use no máximo %d MB.' % (pdfaula.MAX_PDF >> 20))
    return dados


def _opcoes(corpo):
    pedido, modelo = corpo.get('pedido'), corpo.get('modelo')
    if not isinstance(pedido, str) or not pedido.strip():
        raise ErroHTTP(400, 'Escreva o pedido da aula.')
    if len(pedido) > MAX_PEDIDO:
        raise ErroHTTP(400, 'O pedido é grande demais. Use no máximo %d caracteres.' % MAX_PEDIDO)
    if not isinstance(modelo, str) or not modelo.strip():
        raise ErroHTTP(400, 'Escolha um modelo.')
    extra = {}
    if corpo.get('pdf') is not None:
        extra = {'pdf': _pdf(corpo['pdf']), 'modo_pdf': corpo.get('modo_pdf', 'fiel')}
        if extra['modo_pdf'] not in pdfaula.MODOS:
            raise ErroHTTP(400, 'modo_pdf precisa ser %s.' % ' ou '.join(pdfaula.MODOS))
    # `material_aluno`: opção do assistente gráfico; sem ela (e sem pedido explícito) o professor recebe só slides.
    return {**extra, 'pedido': pedido.strip(), 'modelo': modelo.strip(), 'pensar': corpo.get('pensar') is True,
            'material': corpo.get('material_aluno') is True,
            'temperatura': _numero(corpo, 'temperatura', 0.5, 0, 2, float),
            'contexto': _numero(corpo, 'contexto', 8192, 2048, 131072, int),
            'max_voltas': _numero(corpo, 'max_voltas', agente.MAX_VOLTAS, 1, 100, int)}


class Pedido(BaseHTTPRequestHandler):
    server_version = 'NuwellHarness'
    timeout = 60

    @property
    def app(self):
        return self.server.app

    def log_message(self, formato, *args):
        pass

    def do_GET(self):
        self._tratar(self._get)

    def do_POST(self):
        self._tratar(self._post)

    def _tratar(self, metodo):
        try:
            try:
                self._conferir_host()
                metodo(urlsplit(self.path))
            except ErroHTTP as erro:
                self._json(erro.status, {'erro': str(erro)})
            except (ConnectionError, TimeoutError):
                raise
            except Exception as erro:
                print('Erro interno: %r' % erro, file=sys.stderr)
                self._json(500, {'erro': 'Ocorreu um erro interno no servidor.'})
        except (ConnectionError, TimeoutError):
            self.close_connection = True  # a página foi fechada

    def _conferir_host(self):
        nome = re.sub(r':\d+$', '', self.headers.get('Host', '')).lower()
        if nome not in ('127.0.0.1', 'localhost'):
            raise ErroHTTP(403, 'Acesso recusado: use o endereço 127.0.0.1 ou localhost.')

    def _enviar(self, status, dados, tipo, extras=()):
        self.send_response(status)
        self.send_header('Content-Type', tipo)
        self.send_header('Content-Length', str(len(dados)))
        self.send_header('Cache-Control', 'no-store')
        self.send_header('X-Content-Type-Options', 'nosniff')
        self.send_header('X-Frame-Options', 'DENY')
        for nome, valor in extras:
            self.send_header(nome, valor)
        self.end_headers()
        self.wfile.write(dados)

    def _json(self, status, objeto):
        self._enviar(status, json.dumps(objeto, ensure_ascii=False).encode(), 'application/json; charset=utf-8')

    def _get(self, url):
        caminho = url.path
        eventos = re.fullmatch(r'/api/execucoes/(\w+)/eventos', caminho)
        nome = parse_qs(url.query).get('sessao', [None])[0]
        if caminho == '/api/estado':
            self._json(200, self.app.estado(nome))
        elif caminho == '/api/conexao':
            self._json(200, self.app.cliente.descrever())
        elif caminho == '/api/aula':
            projeto = self.app.sessao(nome).projeto
            with projeto.trava:
                dados = {'resumo': projeto.resumo(), 'ndjson': projeto.ndjson()}
            self._json(200, dados)
        elif caminho == '/api/aula/verificar':
            projeto = self.app.sessao(nome).projeto
            with projeto.trava:
                diag = verificador.verificar(projeto)
            self._json(200, diag)
        elif caminho == '/api/memoria':
            sessao = self.app.sessao(nome)
            self._json(200, sessao.memoria.para_dict())
        elif caminho == '/api/aula/baixar':
            self._enviar(200, self.app.sessao(nome).projeto.ndjson().encode(), 'application/x-ndjson; charset=utf-8',
                         [('Content-Disposition', 'attachment; filename="deck.ndjson"')])
        elif eventos:
            self._eventos(self.app.buscar(eventos.group(1)), url.query)
        elif caminho.startswith('/api/'):
            raise ErroHTTP(404, 'Endereço não encontrado.')
        else:
            self._arquivo(caminho)

    def _arquivo(self, caminho):
        relativo = unquote(caminho).lstrip('/') or 'index.html'
        try:
            arquivo = (self.app.web / relativo).resolve()
            valido = arquivo.is_relative_to(self.app.web) and arquivo.is_file() \
                and not any(p.startswith('.') for p in arquivo.relative_to(self.app.web).parts)
        except (OSError, ValueError):
            valido = False
        if not valido:
            raise ErroHTTP(404, 'Arquivo não encontrado.')
        tipo = TIPOS.get(arquivo.suffix) or mimetypes.guess_type(arquivo.name)[0] or 'application/octet-stream'
        if tipo.startswith('text/') or tipo == 'application/json':
            tipo += '; charset=utf-8'
        self._enviar(200, arquivo.read_bytes(), tipo)

    def _eventos(self, execucao, consulta):
        """SSE. `?desde=N` começa no evento N; `Last-Event-ID` (reconexão do navegador) continua depois dele."""
        try:
            proximo = max(int(parse_qs(consulta).get('desde', ['1'])[0]), 1)
            ultimo = self.headers.get('Last-Event-ID')
            if ultimo:
                proximo = max(proximo, int(ultimo) + 1)
        except ValueError:
            raise ErroHTTP(400, 'O número do evento é inválido.')
        if execucao.terminou.is_set() and proximo > len(execucao.eventos):
            self.send_response(204)  # faz o EventSource parar de reconectar
            self.end_headers()
            return
        self.send_response(200)
        self.send_header('Content-Type', 'text/event-stream; charset=utf-8')
        self.send_header('Cache-Control', 'no-store')
        self.send_header('X-Content-Type-Options', 'nosniff')
        self.end_headers()
        while True:
            with execucao.condicao:
                execucao.condicao.wait_for(lambda: len(execucao.eventos) >= proximo or execucao.terminou.is_set(),
                                           self.server.batimento)
                novos = execucao.eventos[proximo - 1:]
                terminou = execucao.terminou.is_set()
            if novos:
                self.wfile.write(''.join('id: %d\ndata: %s\n\n' % (e['seq'], json.dumps(e, ensure_ascii=False))
                                         for e in novos).encode())
                proximo += len(novos)
            elif not terminou:
                self.wfile.write(b': ping\n\n')  # também revela se a página foi fechada
            self.wfile.flush()
            if terminou and proximo > len(execucao.eventos):
                return

    def _ler_corpo(self):
        try:
            tamanho = int(self.headers.get('Content-Length') or 0)
        except ValueError:
            tamanho = -1
        if not 0 <= tamanho <= ({'/api/aula/carregar': MAX_APRESENTACAO, '/api/execucoes': MAX_EXECUCAO}.get(self.path, MAX_CORPO)):
            raise ErroHTTP(413, 'O pedido é grande demais.')
        dados = self.rfile.read(tamanho)
        origem = self.headers.get('Origin')
        porta = self.server.server_port
        if origem is not None and origem not in ('http://127.0.0.1:%d' % porta, 'http://localhost:%d' % porta):
            raise ErroHTTP(403, 'Acesso recusado: o pedido veio de outro site.')
        if self.headers.get('Content-Type', '').split(';')[0].strip().lower() != 'application/json':
            raise ErroHTTP(415, 'O pedido precisa usar o tipo application/json.')
        try:
            corpo = json.loads(dados or b'{}')
        except (ValueError, RecursionError):
            raise ErroHTTP(400, 'O corpo do pedido não é um JSON válido.')
        if not isinstance(corpo, dict):
            raise ErroHTTP(400, 'O corpo do pedido precisa ser um objeto JSON.')
        return corpo

    def _post(self, url):
        corpo = self._ler_corpo()
        caminho = url.path
        cancelar = re.fullmatch(r'/api/execucoes/(\w+)/cancelar', caminho)
        nome = corpo.get('sessao')
        if caminho == '/api/execucoes':
            self._json(201, {'id': self.app.iniciar(dict(_opcoes(corpo), **_contexto_da_conversa(corpo)), nome,
                                             corpo.get('todos') is True).id})
        elif cancelar:
            execucao = self.app.buscar(cancelar.group(1))
            self.app.cancelar(execucao)
            self._json(200, {'ok': True, 'estado': execucao.estado})
        elif caminho == '/api/conexao':
            self._json(200, self.app.conectar(corpo))
        elif caminho == '/api/aula/carregar':
            sessao = self.app.carregar(corpo.get('ndjson'), corpo.get('slide'), nome)
            self._json(200, {'ok': True, 'resumo': sessao.projeto.resumo()})
        elif caminho == '/api/aula/nova':
            self._json(200, {'ok': True, 'resumo': self.app.nova(nome).projeto.resumo()})
        elif caminho == '/api/aula/aplicar':
            self._json(200, self.app.aplicar_proposta(corpo.get('mudancas'), nome))
        elif caminho == '/api/aula/desfazer':
            self._json(200, {'ok': True, 'resumo': self.app.desfazer(nome).projeto.resumo()})
        elif caminho == '/api/aula/salvar':
            self._json(200, self.app.salvar(corpo.get('nome'), corpo.get('substituir') is True, nome))
        else:
            raise ErroHTTP(404, 'Endereço não encontrado.')


class Servidor(ThreadingHTTPServer):
    daemon_threads = True
    batimento = 10.0

    def handle_error(self, request, client_address):
        if not isinstance(sys.exc_info()[1], (ConnectionError, TimeoutError)):
            super().handle_error(request, client_address)


def criar_servidor(porta=PORTA, fabrica=None, cliente=None, raiz=None, web=None, simultaneas=1):
    """`fabrica(texto_ndjson=None)` cria um Projeto; o padrão é harness.blocos.Projeto."""
    if fabrica is None:
        from .blocos import Projeto as fabrica
    app = Aplicacao(fabrica, Conexao(cliente=cliente), raiz or PASTA, web or PASTA / 'web', simultaneas)
    servidor = Servidor(('127.0.0.1', porta), Pedido)
    servidor.app = app
    return servidor


def main(argv=None):
    leitor = argparse.ArgumentParser(description='Servidor local do Nuwell Harness.')
    leitor.add_argument('--porta', type=int, default=PORTA, help='porta local (padrão: %d)' % PORTA)
    leitor.add_argument('--raiz', help='pasta onde a subpasta "projetos" é criada')
    leitor.add_argument('--simultaneas', type=int, default=int(os.environ.get('NUWELL_SIMULTANEAS') or 1),
                        help='pedidos atendidos ao mesmo tempo; os demais esperam na fila (padrão: 1)')
    args = leitor.parse_args(argv)
    try:
        servidor = criar_servidor(args.porta, raiz=args.raiz, simultaneas=args.simultaneas)
    except (OSError, OverflowError) as erro:
        sys.exit('Não foi possível abrir a porta %d: %s. Escolha outra com --porta.' % (args.porta, erro))
    print('Nuwell Harness aberto em http://127.0.0.1:%d (Ctrl+C encerra o servidor).' % servidor.server_port,
          flush=True)
    try:
        servidor.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        for execucao in list(servidor.app.execucoes.values()):
            servidor.app.cancelar(execucao)
        servidor.server_close()


if __name__ == '__main__':
    main()
