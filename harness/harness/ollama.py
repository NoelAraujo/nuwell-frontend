"""Cliente mínimo do Ollama (só biblioteca padrão), com cancelamento que fecha a conexão de verdade."""
import http.client
import json
import os
import socket
import threading
from urllib.parse import urlsplit

URL_PADRAO = 'http://127.0.0.1:11434'


class ErroOllama(Exception):
    """Falha com mensagem pronta para mostrar ao professor."""


class ErroSemPensamento(ErroOllama):
    """O provedor recusou o pedido porque o modelo não usa o modo de pensamento."""


class Cancelado(Exception):
    """A execução foi cancelada pelo usuário."""


class Cancelamento:
    """Sinal de cancelamento. Derruba os sockets vigiados, o que interrompe uma leitura bloqueada."""

    def __init__(self):
        self._trava = threading.Lock()
        self._sockets = set()
        self._evento = threading.Event()

    @property
    def cancelado(self):
        return self._evento.is_set()

    def cancelar(self):
        with self._trava:
            self._evento.set()
            for sock in self._sockets:
                _derrubar(sock)

    def vigiar(self, sock):
        with self._trava:
            if self._evento.is_set():
                raise Cancelado()
            self._sockets.add(sock)

    def soltar(self, sock):
        with self._trava:
            self._sockets.discard(sock)

    def conferir(self):
        if self.cancelado:
            raise Cancelado()


def _derrubar(sock):
    # close() não acorda um recv() em outra thread; shutdown() acorda.
    try:
        sock.shutdown(socket.SHUT_RDWR)
    except OSError:
        pass


class Cliente:
    formato_fixo = True  # aceita `format` com um esquema JSON

    def __init__(self, url=None, espera=900.0, espera_curta=5.0):
        url = (url or os.environ.get('OLLAMA_URL') or URL_PADRAO).strip().rstrip('/')
        if '://' not in url:
            url = 'http://' + url
        self.url = url
        self.espera = espera              # geração: inclui o tempo de carregar o modelo
        self.espera_curta = espera_curta  # consultas
        self._capacidades = {}
        self._sem_pensamento = set()       # modelos que recusaram o modo de pensamento

    def _conexao(self, espera):
        partes = urlsplit(self.url)
        classe = http.client.HTTPSConnection if partes.scheme == 'https' else http.client.HTTPConnection
        try:
            return classe(partes.hostname or '127.0.0.1', partes.port, timeout=espera), partes.path
        except ValueError:
            raise ErroOllama('O endereço do Ollama é inválido: %s.' % self.url)

    def _sem_conexao(self):
        return ErroOllama('Não foi possível conectar ao Ollama em %s. Verifique se ele está aberto '
                          '(comando "ollama serve") e tente de novo.' % self.url)

    def _json(self, caminho, corpo=None, modelo=None):
        conexao, base = self._conexao(self.espera_curta)
        try:
            if corpo is None:
                conexao.request('GET', base + caminho)
            else:
                conexao.request('POST', base + caminho, json.dumps(corpo).encode(),
                                {'Content-Type': 'application/json'})
            resposta = conexao.getresponse()
            dados = resposta.read()
            if resposta.status != 200:
                raise self._erro_http(resposta.status, dados, modelo)
            return json.loads(dados)
        except socket.timeout:
            raise ErroOllama('O Ollama em %s demorou demais para responder.' % self.url)
        except (OSError, http.client.HTTPException):
            raise self._sem_conexao()
        except ValueError:
            raise ErroOllama('O endereço %s não respondeu como um servidor do Ollama.' % self.url)
        finally:
            conexao.close()

    def _erro_http(self, status, dados, modelo):
        try:
            texto = str(json.loads(dados)['error'])
        except (ValueError, KeyError, TypeError):
            texto = dados.decode('utf-8', 'replace')[:300]
        return self._erro_texto(texto, modelo, status)

    def _erro_texto(self, texto, modelo, status=None):
        minusculo = texto.lower()
        if modelo and (status == 404 or ('model' in minusculo and 'not found' in minusculo)):
            return ErroOllama('O modelo "%s" não está instalado no Ollama. Baixe-o com o comando '
                              '"ollama pull %s".' % (modelo, modelo))
        if 'does not support tools' in minusculo:
            return ErroOllama(sem_ferramentas(modelo))
        if 'does not support thinking' in minusculo:
            return ErroSemPensamento('O modelo "%s" não usa o modo de pensamento.' % modelo)
        if 'memory' in minusculo:
            return ErroOllama('Não há memória suficiente para este modelo. Escolha um modelo menor ou reduza '
                              'o contexto. Detalhe do Ollama: %s' % texto[:300])
        return ErroOllama('O Ollama devolveu um erro: %s' % texto[:300])

    def versao(self):
        dados = self._json('/api/version')
        if not isinstance(dados, dict) or 'version' not in dados:
            raise ErroOllama('O endereço %s não respondeu como um servidor do Ollama.' % self.url)
        return str(dados['version'])

    def capacidades(self, modelo, chave=None):
        """Lista de capacidades de /api/show (por exemplo "tools" e "thinking")."""
        if chave and chave in self._capacidades:
            lista = self._capacidades[chave]
        else:
            lista = list(self._json('/api/show', {'model': modelo}, modelo).get('capabilities') or [])
            if chave:
                self._capacidades[chave] = lista
        if modelo in self._sem_pensamento:
            return [c for c in lista if c != 'thinking']
        return list(lista)

    def modelos(self):
        saida = []
        for item in self._json('/api/tags').get('models') or []:
            nome = item.get('name') or item.get('model')
            try:
                capacidades = self.capacidades(nome, (nome, item.get('digest')))
            except ErroOllama:
                capacidades = []
            if 'embedding' in capacidades and 'completion' not in capacidades:
                continue
            saida.append({'nome': nome, 'tamanho': item.get('size', 0),
                          'ferramentas': 'tools' in capacidades, 'pensa': 'thinking' in capacidades})
        return saida

    def descarregar(self):
        """Tira da memória os modelos que o Ollama deixou carregados (libera a GPU)."""
        modelos = self._json('/api/ps').get('models') or []
        nomes = []
        for item in modelos:
            nome = item.get('name') or item.get('model')
            if not nome:
                continue
            try:
                self._json('/api/generate', {'model': nome, 'keep_alive': 0}, nome)
                nomes.append(nome)
            except ErroOllama:
                continue
        return nomes

    def chat(self, corpo, cancelamento):
        """Gera os pedaços de /api/chat em streaming. Levanta Cancelado se o cancelamento for acionado.

        Se o modelo recusar o modo de pensamento, a mesma chamada é repetida sem ele: o provedor
        deixa de anunciar "thinking" para esse modelo e a execução continua.
        """
        modelo = corpo.get('model')
        if modelo in self._sem_pensamento:
            corpo = {**corpo, 'think': False}
        emitidos = False
        try:
            for pedaco in self._chat(corpo, cancelamento):
                emitidos = True
                yield pedaco
        except ErroSemPensamento:
            if corpo.get('think') and modelo not in self._sem_pensamento and not emitidos:
                self._sem_pensamento.add(modelo)
                yield from self._chat({**corpo, 'think': False}, cancelamento)
            else:
                raise

    def _chat(self, corpo, cancelamento):
        modelo = corpo.get('model')
        cancelamento.conferir()
        conexao, base = self._conexao(self.espera)
        sock = resposta = None
        try:
            conexao.connect()
            sock = conexao.sock  # guardado aqui porque o http.client pode esquecer o socket
            cancelamento.vigiar(sock)
            conexao.request('POST', base + '/api/chat', json.dumps(dict(corpo, stream=True)).encode(),
                            {'Content-Type': 'application/json'})
            resposta = conexao.getresponse()  # fica bloqueado enquanto o modelo carrega
            if resposta.status != 200:
                raise self._erro_http(resposta.status, resposta.read(), modelo)
            while True:
                linha = resposta.readline()
                cancelamento.conferir()
                if not linha:
                    raise ErroOllama('O Ollama encerrou a resposta antes do fim.')
                if not linha.strip():
                    continue
                pedaco = json.loads(linha)
                if pedaco.get('error'):
                    raise self._erro_texto(str(pedaco['error']), modelo)
                yield pedaco
                if pedaco.get('done'):
                    return
        except (OSError, http.client.HTTPException, ValueError) as erro:
            cancelamento.conferir()  # o erro é consequência do cancelamento
            if isinstance(erro, socket.timeout):
                raise ErroOllama('O Ollama ficou %d segundos sem responder.' % self.espera)
            if sock is None:
                raise self._sem_conexao()
            raise ErroOllama('A conexão com o Ollama foi interrompida.')
        except ErroOllama:
            cancelamento.conferir()
            raise
        finally:
            if sock is not None:
                cancelamento.soltar(sock)
                _derrubar(sock)
            if resposta is not None:
                resposta.close()
            conexao.close()


def sem_ferramentas(modelo):
    return ('O modelo "%s" não aceita ferramentas, por isso não consegue montar aulas. Escolha um modelo '
            'com suporte a ferramentas, como o qwen3:8b.' % modelo)
