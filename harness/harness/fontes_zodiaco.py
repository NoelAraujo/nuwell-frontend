"""Leitura de fontes públicas fixas. Nenhum dado do projeto sai da máquina."""
import re
from html import unescape
from urllib.request import Request, urlopen

DATAS = 'https://pt.wikipedia.org/wiki/Signo_astrol%C3%B3gico'
PERSONAGENS = 'https://www.cavzodiaco.com.br/personagens/cavaleiros-de-atena/cavaleiros-de-ouro/serie-classica'


def ler(url):
    try:
        with urlopen(Request(url, headers={"User-Agent": "NuwellSlides/1.0 (local teaching assistant)"}), timeout=12) as resposta:
            dados = resposta.read(3_000_000)
    except OSError as erro:
        raise ValueError(f'Não foi possível consultar {url}: {erro}') from erro
    try:
        return dados.decode('utf8')
    except UnicodeDecodeError:
        return dados.decode('latin1')


def consultar():
    datas = {}
    for linha in re.findall(r'<tr\b[^>]*>(.*?)</tr>', ler(DATAS), re.S):
        celulas = [unescape(re.sub('<[^>]*>', '', c)).strip()
                   for c in re.findall(r'<td\b[^>]*>(.*?)</td>', linha, re.S)]
        if len(celulas) >= 4 and re.match(r'^[♈-♓]', celulas[1]):
            datas[celulas[2]] = celulas[3]
    nomes = re.findall(r'<img [^>]*imagens-personagens/imagem1/[^>]*alt="([^"]+)"', ler(PERSONAGENS))
    nomes = [unescape(n) for n in nomes]
    if len(datas) != 12 or not all(any(n.endswith(' de ' + s) for n in nomes) for s in datas):
        raise ValueError('As fontes não cobrem as 12 casas. Confira as páginas de referência.')
    return datas, nomes
