"""Descoberta e controle dos serviços locais do Nuwell no Linux."""
import os
import re
import shutil
import signal
import subprocess
import tempfile
import time
from pathlib import Path
from urllib.error import URLError
from urllib.parse import urlsplit
from urllib.request import HTTPRedirectHandler, ProxyHandler, build_opener

RAIZ = Path(__file__).resolve().parents[2]
PORTAS = {'frontend': 5190, 'backend': 3300, 'harness': 8790}
_ROTAS = {'frontend': '/api/deck.schema.json', 'backend': '/health', 'harness': '/api/estado'}


class _SemRedirecionamento(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


_OPENER = build_opener(ProxyHandler({}), _SemRedirecionamento())
_TOOL = {'type': 'function', 'function': {
    'name': 'ver_rede_nuwell',
    'description': 'Consulta URLs, portas, processos e disponibilidade do frontend, backend e harness locais.',
    'parameters': {'type': 'object', 'properties': {}},
}}
_PEDIDO = re.compile(r'^\s*(?:por favor[, ]+)?(?:reinicie|reiniciar)\s+(?:o\s+)?'
                     r'(frontend|backend)(?:\s+do\s+nuwell)?\s*[.!]?\s*$', re.I)


def acao_explicita(pedido):
    # Descarte anexos antes de procurar o marcador que o editor antepõe ao pedido.
    frase = re.split(r'\n\n(?:Siga estas preferências|Baseie o conteúdo)', pedido, maxsplit=1)[0]
    prefixo, sep, pedido_editor = frase.partition('Pedido do professor:')
    if sep and (not prefixo.strip() or prefixo.startswith('Você está editando a apresentação')
                or prefixo.startswith('O professor está no slide ')):
        frase = pedido_editor
    achado = _PEDIDO.fullmatch(frase)
    return achado[1].lower() if achado else None


def ferramentas(pedido):
    operacao = re.search(r'\b(frontend|backend|localhost)\b', pedido, re.I)
    consulta = re.search(r'\b(portas?|rede|url|servidor|configura[cç][aã]o)\b', pedido, re.I)
    contexto_local = re.search(r'\b(nuwell|harness|local|padr[aã]o)\b', pedido, re.I)
    return [_TOOL] if operacao or (consulta and contexto_local) else []


def _backend():
    return Path(os.environ.get('BACKEND_DIR') or RAIZ.parent / 'nuwell-backend').resolve()


def _configurado(servico):
    nomes = {'frontend': ('NUWELL_URL',), 'backend': ('NUWELL_BACKEND_PROXY',),
             'harness': ('NUWELL_HARNESS',)}
    for nome in nomes[servico]:
        url = os.environ.get(nome)
        if url:
            return url.rstrip('/')
    variavel = {'frontend': 'PORT', 'backend': 'BACKEND_PORT'}.get(servico)
    porta = (os.environ.get(variavel) if variavel else None) or PORTAS[servico]
    return f'http://127.0.0.1:{porta}'


def _soquetes():
    try:
        resultado = subprocess.run(['ss', '-H', '-ltnp'], capture_output=True, text=True, check=True, timeout=3)
    except (OSError, subprocess.SubprocessError) as erro:
        raise ValueError('Não consegui consultar as portas locais com ss.') from erro
    soquetes = []
    for linha in resultado.stdout.splitlines():
        campos = linha.split(maxsplit=5)
        if len(campos) < 5:
            continue
        endereco, porta = campos[3].rsplit(':', 1)
        if porta.isdecimal():
            soquetes.append((endereco.strip('[]'), int(porta),
                             {int(p) for p in re.findall(r'pid=(\d+)', linha)}))
    return soquetes


def _ouvintes():
    portas = {}
    for _, porta, pids in _soquetes():
        portas.setdefault(porta, set()).update(pids)
    return portas


def _conferir_bind(porta):
    enderecos = {endereco for endereco, numero, _ in _soquetes() if numero == porta}
    if enderecos - {'127.0.0.1', '::1'}:
        raise ValueError(f'A porta {porta} escuta fora do localhost. O harness não pode encerrá-la.')


def _modo(pid, servico):
    proc = Path('/proc') / str(pid)
    try:
        if proc.stat().st_uid != os.geteuid():
            return None
        cwd = (proc / 'cwd').readlink().resolve()
        args = (proc / 'cmdline').read_bytes().split(b'\0')
    except OSError:
        return None
    if not args[0] or Path(os.fsdecode(args[0])).name not in ('node', 'nodejs'):
        return None
    scripts = {(cwd / os.fsdecode(arg)).resolve() for arg in args[1:2] if arg}
    if servico == 'frontend' and cwd == RAIZ:
        if RAIZ / 'scripts/ferramentas/servir.mts' in scripts:
            return 'producao'
        if RAIZ / 'node_modules/vite/bin/vite.js' in scripts:
            return 'dev'
    if servico == 'backend' and cwd == _backend() and cwd / 'src/index.js' in scripts:
        return 'backend'
    return None


def _local(partes):
    return (partes.scheme == 'http' and partes.hostname in ('localhost', '127.0.0.1', '::1')
            and not partes.username and not partes.query and not partes.fragment and partes.path in ('', '/'))


def editor_local(url):
    try:
        partes = urlsplit(url)
        return _local(partes) and not partes.password and 0 < _porta(url) <= 65535
    except ValueError:
        return False


def _porta(url):
    return urlsplit(url).port or 80


def _descobrir(servico, portas):
    url = _configurado(servico)
    if not _local(urlsplit(url)):
        return url, 'externo', []
    porta = _porta(url)
    opcoes = [(n, pid) for n, pids in portas.items() for pid in pids if _modo(pid, servico)]
    explicito = any(os.environ.get(var) for var in {
        'frontend': ('NUWELL_URL', 'PORT'), 'backend': ('NUWELL_BACKEND_PROXY', 'BACKEND_PORT'),
        'harness': ('NUWELL_HARNESS',),
    }[servico])
    if not explicito and porta not in portas and len(opcoes) == 1:
        porta = opcoes[0][0]
        url = f'http://127.0.0.1:{porta}'
    if not explicito and porta not in portas and len(opcoes) > 1:
        return url, 'ambiguo', sorted({n for n, _ in opcoes})
    pids = sorted(portas.get(porta, ()))
    if porta not in portas:
        return url, 'parado', []
    return url, 'ativo' if pids and all(_modo(pid, servico) for pid in pids) else 'ocupado', pids


def _responde(servico, url):
    try:
        with _OPENER.open(url + _ROTAS[servico], timeout=1.2) as resposta:
            return resposta.status == 200 and 'json' in resposta.headers.get('Content-Type', '')
    except (OSError, URLError):
        return False


def estado():
    portas = _ouvintes()
    resultado = {}
    for servico in PORTAS:
        url, situacao, valores = _descobrir(servico, portas)
        dados = {'url': url if situacao != 'externo' else urlsplit(url).hostname, 'situacao': situacao}
        if situacao == 'ambiguo':
            dados['portas_candidatas'] = valores
        elif situacao != 'externo':
            dados.update(pids=valores, responde=_responde(servico, url))
            if servico == 'harness' and dados['responde']:
                dados['situacao'] = 'ativo'
        resultado[servico] = dados
    return resultado


def url_do_editor():
    try:
        portas = _ouvintes()
    except ValueError:
        return _configurado('frontend')
    url, situacao, candidatos = _descobrir('frontend', portas)
    if situacao == 'ambiguo':
        raise ValueError(f'Há frontends nas portas {candidatos}. Defina NUWELL_URL para escolher.')
    return url


def _ancestrais():
    pid = os.getpid()
    while pid > 0:
        yield pid
        try:
            texto = (Path('/proc') / str(pid) / 'status').read_text()
            pid = int(re.search(r'^PPid:\s*(\d+)$', texto, re.M)[1])
        except (OSError, TypeError):
            break


def _encerrar(pid, servico, porta):
    if pid in set(_ancestrais()):
        raise ValueError('O harness depende desse processo. Reinicie pelo harness no terminal, em uma sessão separada.')
    if not hasattr(os, 'pidfd_open') or not hasattr(signal, 'pidfd_send_signal'):
        raise ValueError('O sistema não oferece encerramento seguro por pidfd.')
    try:
        fd = os.pidfd_open(pid)
    except OSError as erro:
        raise ValueError('O processo mudou antes do encerramento. Consulte a rede novamente.') from erro
    try:
        if _ouvintes().get(porta) != {pid} or not _modo(pid, servico):
            raise ValueError('O processo ou a porta mudou. Consulte a rede novamente.')
        _conferir_bind(porta)
        signal.pidfd_send_signal(fd, signal.SIGTERM)
    finally:
        os.close(fd)


def _aguardar(condicao, segundos, cancelamento):
    limite = time.monotonic() + segundos
    while time.monotonic() < limite:
        if cancelamento:
            cancelamento.conferir()
        if condicao():
            return True
        time.sleep(0.25)
    return False


def reiniciar(servico, cancelamento=None, endereco_editor=None):
    urls = (endereco_editor, os.environ.get('NUWELL_URL'))
    hospedado = any(os.environ.get(chave) for chave in (
        'RAILWAY_ENVIRONMENT_ID', 'RAILWAY_ENVIRONMENT', 'RAILWAY_PUBLIC_DOMAIN', 'RENDER_SERVICE_ID', 'VERCEL', 'FLY_APP_NAME',
    ))
    if hospedado or any(url and not editor_local(url) for url in urls):
        raise ValueError('O controle de serviços só está disponível para o editor em localhost.')

    try:
        import fcntl
    except ImportError as erro:
        raise ValueError('O controle de processos locais está disponível no Linux.') from erro
    if servico not in ('frontend', 'backend'):
        raise ValueError('Escolha frontend ou backend.')
    url_editor = endereco_editor if servico == 'frontend' else None
    porta = _porta(url_editor or _descobrir(servico, _ouvintes())[0])
    _conferir_bind(porta)
    pasta = Path(os.environ.get('XDG_RUNTIME_DIR') or f'/run/user/{os.geteuid()}')
    if not pasta.is_dir():
        pasta = Path.home() / '.cache/nuwell-harness'
        pasta.mkdir(mode=0o700, parents=True, exist_ok=True)
    with (pasta / f'nuwell-servico-{porta}.lock').open('a') as trava:
        try:
            fcntl.flock(trava, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError as erro:
            raise ValueError(f'Já há um reinício em andamento na porta {porta}.') from erro
        return _reiniciar(servico, porta, cancelamento, url_editor)


def _reiniciar(servico, porta, cancelamento, url_editor=None):
    portas = _ouvintes()
    if url_editor:
        pids = sorted(portas.get(porta, ()))
        situacao = ('parado' if porta not in portas else
                    'ativo' if pids and all(_modo(pid, servico) for pid in pids) else 'ocupado')
        url = url_editor
    else:
        url, situacao, pids = _descobrir(servico, portas)
    if _porta(url) != porta or situacao not in ('ativo', 'parado') or len(pids) > 1:
        raise ValueError(f'{servico}: {url} ({situacao}). Consulte /rede para identificar o serviço e a porta.')
    pid = pids[0] if pids else None
    modo = _modo(pid, servico) if pid else ('producao' if (RAIZ / 'dist/index.html').is_file() else 'dev')
    ambiente = dict(os.environ)
    if pid:
        try:
            for linha in (Path('/proc') / str(pid) / 'environ').read_bytes().split(b'\0'):
                chave, sep, valor = linha.partition(b'=')
                if sep and (chave.startswith(b'V2_') or chave in (b'PORT', b'NUWELL_PROJECT_ROOT', b'NUWELL_BACKEND_PROXY', b'NUWELL_HARNESS',
                                     b'VITE_BACKEND_ENABLED', b'REDIS_URL', b'TOKEN_SECRET', b'CORS_ORIGIN',
                                     b'STORAGE_TYPE', b'LESSONS_BASE_PATH', b'NODE_ENV', b'DEBUG_MEDIA')):
                    ambiente[os.fsdecode(chave)] = os.fsdecode(valor)
        except OSError as erro:
            raise ValueError('Não consegui preservar a configuração do processo atual.') from erro

    if servico == 'backend':
        if not (_backend() / 'node_modules').is_dir() or not shutil.which('node'):
            raise ValueError('O backend precisa das dependências já instaladas.')
        comando = ['bash', str(RAIZ / 'scripts/ferramentas/servidor.sh'), 'start-backend']
        ambiente['BACKEND_PORT'] = str(porta)
        ambiente['NUWELL_BIND_HOST'] = '127.0.0.1'
        redis = urlsplit(ambiente.get('REDIS_URL') or 'redis://127.0.0.1:6380')
        if (redis.scheme != 'redis' or redis.hostname not in ('127.0.0.1', 'localhost', '::1')
                or redis.username or redis.password or redis.path not in ('', '/', '/0') or redis.query):
            raise ValueError('O backend aponta para um Redis externo. Reinicie pelo gerenciador que o configurou.')
        if ambiente.get('REDIS_URL'):
            ambiente['REDIS_PORT'] = str(redis.port or 6379)
    else:
        script = RAIZ / ('scripts/ferramentas/servir.mts' if modo == 'producao' else 'node_modules/vite/bin/vite.js')
        if not script.is_file() or not shutil.which('node'):
            raise ValueError('O frontend precisa do Node e dos arquivos de inicialização instalados.')
        if modo == 'producao' and not (RAIZ / 'dist/index.html').is_file():
            raise ValueError('O build local do frontend está ausente.')
        ambiente['PORT'] = str(porta)
        if modo == 'dev' and not shutil.which('npm'):
            raise ValueError('O npm não está disponível para iniciar o frontend em desenvolvimento.')
        comando = ['npm', 'run', 'dev'] if modo == 'dev' else ['node', str(script)]
    if cancelamento:
        cancelamento.conferir()
    if pid:
        _encerrar(pid, servico, porta)
        if not _aguardar(lambda: porta not in _ouvintes(), 8, cancelamento):
            raise ValueError(f'A porta {porta} não foi liberada após SIGTERM.')
    prefixo = f'nuwell-{servico}-{porta}-harness-'
    with tempfile.NamedTemporaryFile(prefix=prefixo, suffix='.log', delete=False) as saida:
        processo = subprocess.Popen(comando, cwd=RAIZ, env=ambiente, stdin=subprocess.DEVNULL,
                                     stdout=saida, stderr=subprocess.STDOUT, start_new_session=True)
        caminho_log = saida.name

    def pronto():
        return (any(_modo(p, servico) for p in _ouvintes().get(porta, ())) and _responde(servico, url)
                or processo.poll() not in (None, 0))

    _aguardar(pronto, 45, cancelamento)
    if not (any(_modo(p, servico) for p in _ouvintes().get(porta, ())) and _responde(servico, url)):
        raise ValueError(f'{servico} não respondeu em {url}. Veja {caminho_log}.')
    return f'{servico.capitalize()} disponível em {url}. Log: {caminho_log}.'
