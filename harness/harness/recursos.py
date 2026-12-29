"""Recursos de contexto do harness: data/hora atual, busca na web e leitura segura de arquivos locais.

Usa apenas a biblioteca padrão do Python (sem dependências extras).
"""
import datetime
import html
import ipaddress
import json
import re
import socket
import urllib.parse
import urllib.request
from pathlib import Path

USER_AGENT = 'NuwellHarness/1.0 (+https://nuwell.studio)'
MAX_BYTES_WEB = 512 * 1024
MAX_BYTES_ARQUIVO = 256 * 1024
TIMEOUT_WEB = 10
DIAS_SEMANA = (
    'segunda-feira', 'terça-feira', 'quarta-feira', 'quinta-feira',
    'sexta-feira', 'sábado', 'domingo',
)


def data_hora_atual():
    agora = datetime.datetime.now()
    dia = DIAS_SEMANA[agora.weekday()]
    return '%s (%s)' % (agora.strftime('%Y-%m-%d %H:%M'), dia)


def _limpar_html(bruto):
    sem_blocos = re.sub(r'<(script|style|noscript)[^>]*>.*?</\1>', ' ', bruto, flags=re.I | re.S)
    sem_tags = re.sub(r'<[^>]+>', ' ', sem_blocos)
    texto = html.unescape(sem_tags)
    return re.sub(r'\s+', ' ', texto).strip()


def _ip_publico(endereco):
    ip = ipaddress.ip_address(endereco)
    if isinstance(ip, ipaddress.IPv6Address) and ip.ipv4_mapped:
        ip = ip.ipv4_mapped
    return ip.is_global


def _validar_url_publica(url):
    parsed = urllib.parse.urlparse(url.strip())
    if parsed.scheme not in ('http', 'https') or not parsed.hostname:
        raise ValueError('Use uma URL http:// ou https:// válida.')
    host = parsed.hostname.lower()
    if host in ('localhost', '127.0.0.1', '::1'):
        raise ValueError('Por segurança, não é permitido acessar endereços locais.')
    try:
        infos = socket.getaddrinfo(host, None)
        for info in infos:
            if not _ip_publico(info[4][0]):
                raise ValueError('Por segurança, não é permitido acessar IPs privados ou locais.')
    except socket.gaierror:
        pass
    return url.strip()


class _RedirecionamentoSeguro(urllib.request.HTTPRedirectHandler):
    """Impede que um 30x redirecione para localhost ou rede privada."""

    def redirect_request(self, req, fp, code, msg, headers, newurl):
        _validar_url_publica(newurl)
        return super().redirect_request(req, fp, code, msg, headers, newurl)


_OPENER_PUBLICO = urllib.request.build_opener(_RedirecionamentoSeguro())


def _abrir_url(url):
    req = urllib.request.Request(url, headers={'User-Agent': USER_AGENT})
    with _OPENER_PUBLICO.open(req, timeout=TIMEOUT_WEB) as resp:
        return resp.read(MAX_BYTES_WEB)


def _buscar_wikipedia(consulta, limite):
    parametros = urllib.parse.urlencode({
        'action': 'query', 'list': 'search', 'format': 'json', 'srsearch': consulta,
    })
    dados = json.loads(_abrir_url('https://pt.wikipedia.org/w/api.php?' + parametros))
    if 'query' not in dados:
        raise ValueError('A Wikipédia não retornou uma resposta de busca válida.')
    return [
        {
            'titulo': item['title'],
            'url': 'https://pt.wikipedia.org/wiki/' + urllib.parse.quote(item['title'].replace(' ', '_'), safe=''),
            'trecho': _limpar_html(item.get('snippet', '')),
        }
        for item in dados['query']['search'][:limite]
    ]


def buscar_na_web(consulta, limite=5, avisar=None):
    """Busca no DuckDuckGo com alternativa na Wikipédia e devolve lista de dicts {'titulo', 'url', 'trecho'}."""
    consulta = (consulta or '').strip()
    if not consulta:
        return []
    url = 'https://html.duckduckgo.com/html/?q=' + urllib.parse.quote_plus(consulta)
    pagina = _abrir_url(url).decode('utf-8', errors='replace')
    if 'anomaly-modal' in pagina or 'challenge-form' in pagina or 'anomaly.js' in pagina:
        if avisar:
            avisar('DuckDuckGo pediu verificação antirrobô. Consultando a Wikipédia em português…')
        return _buscar_wikipedia(consulta, limite)
    resultados = []
    ancoras = list(re.finditer(r'class="result__a"[^>]*href="([^"]+)"[^>]*>(.*?)</a>', pagina, flags=re.I | re.S))
    for i, m in enumerate(ancoras):
        fim = ancoras[i + 1].start() if i + 1 < len(ancoras) else len(pagina)
        fatia = pagina[m.end():fim]
        m_snip = re.search(r'class="result__snippet"[^>]*>(.*?)</(?:a|div)>', fatia, flags=re.I | re.S)
        link = html.unescape(m.group(1))
        if 'uddg=' in link:
            qs = urllib.parse.parse_qs(urllib.parse.urlparse(link).query)
            if 'uddg' in qs:
                link = qs['uddg'][0]
        titulo = _limpar_html(m.group(2))
        trecho = _limpar_html(m_snip.group(1)) if m_snip else ''
        if not titulo or not link.startswith(('http://', 'https://')):
            continue
        resultados.append({'titulo': titulo, 'url': link, 'trecho': trecho})
        if len(resultados) >= limite:
            break
    return resultados


def ler_pagina_web(url, limite=4000):
    """Baixa uma página pública (validando redirecionamentos) e devolve texto simples limitado."""
    alvo = _validar_url_publica(url)
    req = urllib.request.Request(alvo, headers={'User-Agent': USER_AGENT})
    with _OPENER_PUBLICO.open(req, timeout=TIMEOUT_WEB) as resp:
        tipo = resp.headers.get('Content-Type', '')
        if 'text/' not in tipo and 'json' not in tipo and 'xml' not in tipo and tipo:
            raise ValueError('Tipo de conteúdo não suportado: %s' % tipo)
        conteudo = resp.read(MAX_BYTES_WEB).decode('utf-8', errors='replace')
    texto = _limpar_html(conteudo)
    return texto[:limite]


def _resolver_caminho_seguro(caminho, raiz=None):
    base = Path(raiz).resolve() if raiz else Path.cwd().resolve()
    alvo = (base / caminho).resolve() if not Path(caminho).is_absolute() else Path(caminho).resolve()
    if alvo != base and base not in alvo.parents:
        raise ValueError('Acesso negado fora da pasta do projeto: %s' % base)
    return alvo


def listar_arquivos_locais(pasta='.', raiz=None, limite=40):
    """Lista arquivos e pastas dentro da raiz permitida."""
    alvo = _resolver_caminho_seguro(pasta, raiz)
    if not alvo.is_dir():
        raise ValueError('A pasta não existe: %s' % pasta)
    itens = []
    for item in sorted(alvo.iterdir(), key=lambda p: (not p.is_dir(), p.name.lower())):
        if item.name.startswith('.'):
            continue
        itens.append({'nome': item.name + ('/' if item.is_dir() else ''), 'dir': item.is_dir()})
        if len(itens) >= limite:
            break
    return itens


def ler_arquivo_local(caminho, raiz=None, limite=6000):
    """Lê um arquivo de texto dentro da raiz permitida."""
    alvo = _resolver_caminho_seguro(caminho, raiz)
    if not alvo.is_file():
        raise ValueError('Arquivo não encontrado: %s' % caminho)
    if alvo.stat().st_size > MAX_BYTES_ARQUIVO:
        raise ValueError('Arquivo grande demais (limite %d KB).' % (MAX_BYTES_ARQUIVO // 1024))
    texto = alvo.read_text(encoding='utf-8')
    return texto[:limite]
