"""Recursos de contexto do harness: data/hora atual, busca na web e leitura segura de arquivos locais.

Usa apenas a biblioteca padrão do Python (sem dependências extras).
"""
import datetime
import html
import ipaddress
import re
import socket
import urllib.error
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
            ip = ipaddress.ip_address(info[4][0])
            if ip.is_private or ip.is_loopback or ip.is_link_local or ip.is_reserved:
                raise ValueError('Por segurança, não é permitido acessar IPs privados ou locais.')
    except socket.gaierror:
        pass
    return url.strip()


def buscar_na_web(consulta, limite=5):
    """Busca no DuckDuckGo HTML e devolve lista de dicts {'titulo', 'url', 'trecho'}."""
    consulta = (consulta or '').strip()
    if not consulta:
        return []
    url = 'https://html.duckduckgo.com/html/?q=' + urllib.parse.quote_plus(consulta)
    req = urllib.request.Request(url, headers={'User-Agent': USER_AGENT})
    with urllib.request.urlopen(req, timeout=TIMEOUT_WEB) as resp:
        pagina = resp.read(MAX_BYTES_WEB).decode('utf-8', errors='replace')
    resultados = []
    blocos = re.findall(
        r'class="result__a"[^>]*href="([^"]+)"[^>]*>(.*?)</a>.*?(?:class="result__snippet"[^>]*>(.*?)</(?:a|div)>)?',
        pagina, flags=re.I | re.S,
    )
    for href, titulo_html, snippet_html in blocos:
        link = html.unescape(href)
        if 'uddg=' in link:
            qs = urllib.parse.parse_qs(urllib.parse.urlparse(link).query)
            if 'uddg' in qs:
                link = qs['uddg'][0]
        titulo = _limpar_html(titulo_html)
        trecho = _limpar_html(snippet_html or '')
        if not titulo or not link.startswith(('http://', 'https://')):
            continue
        resultados.append({'titulo': titulo, 'url': link, 'trecho': trecho})
        if len(resultados) >= limite:
            break
    return resultados


def ler_pagina_web(url, limite=4000):
    """Baixa uma página pública e devolve texto simples limitado."""
    alvo = _validar_url_publica(url)
    req = urllib.request.Request(alvo, headers={'User-Agent': USER_AGENT})
    with urllib.request.urlopen(req, timeout=TIMEOUT_WEB) as resp:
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
