"""Vincula a sessão do terminal ao deck servido pelo editor local."""
import hashlib
import json
import re
from pathlib import Path
from urllib.error import HTTPError, URLError
from urllib.parse import parse_qs, urlencode, urlsplit
from urllib.request import Request

from . import rede


class ErroProjeto(ValueError):
    pass


FERRAMENTA = {'type': 'function', 'function': {
    'name': 'ver_arquivos_projeto',
    'description': 'Mostra o caminho do deck atual e os arquivos auxiliares existentes. '
                   'Use as ferramentas de slide para editar o deck.',
    'parameters': {'type': 'object', 'properties': {}},
}}


_CONSULTA_ARQUIVOS = re.compile(
    r'^\s*(?:quais (?:s[aã]o )?os arquivos|onde (?:fica|est[aá]) o (?:deck|arquivo)|'
    r'qual (?:[ée] )?o caminho d[oa] (?:arquivo|deck|projeto)|(?:mostre|liste) os arquivos)\b', re.I
)


def consulta_arquivos(pedido):
    return bool(_CONSULTA_ARQUIVOS.match(pedido))


class ProjetoPorURL:
    def __init__(self, url):
        partes = urlsplit(url)
        origem = partes._replace(path='', query='', fragment='').geturl()
        if not rede.editor_local(origem) or partes.path.rstrip('/') not in ('', '/editor'):
            raise ErroProjeto('Informe a URL de um projeto no editor local (127.0.0.1 ou localhost).')
        nomes = parse_qs(partes.query).get('projeto', [])
        if len(nomes) != 1 or not re.fullmatch(r'[a-z0-9][a-z0-9-]{0,59}', nomes[0]):
            raise ErroProjeto('A URL precisa incluir um identificador válido em ?projeto=.')
        self.origem = origem
        self.nome = nomes[0]
        self.url = origem + '/editor?' + urlencode({'projeto': self.nome})
        self.api = '/api/projetos/' + self.nome
        projeto = next((p for p in self._pedir('/api/workspace').get('apresentacoes', [])
                        if p.get('id') == self.nome), None)
        if not projeto or not isinstance(projeto.get('caminho'), str):
            raise ErroProjeto('O editor não encontrou a pasta dessa apresentação.')
        pasta = Path(projeto['caminho'])
        if not pasta.is_absolute():
            raise ErroProjeto('O editor não retornou um caminho local absoluto.')
        self.caminho = (pasta / 'deck.ndjson').resolve()
        self.texto = self.recarregar()
        if not self.caminho.is_file() or hashlib.sha256(self.caminho.read_bytes()).hexdigest() != self.revisao:
            raise ErroProjeto('O arquivo local não corresponde à revisão servida pelo editor. Reabra o link.')

    def _pedir(self, rota, dados=None):
        corpo = json.dumps(dados, ensure_ascii=False).encode() if dados is not None else None
        pedido = Request(self.origem + rota, data=corpo, method='PUT' if corpo else 'GET',
                         headers={'Content-Type': 'application/json'} if corpo else {})
        try:
            with rede._OPENER.open(pedido, timeout=8) as resposta:
                resultado = json.load(resposta)
            if not isinstance(resultado, dict):
                raise ErroProjeto('Resposta inesperada do editor local.')
            return resultado
        except HTTPError as erro:
            try:
                with erro:
                    mensagem = json.load(erro).get('erro', '')
            except (ValueError, AttributeError):
                mensagem = ''
            raise ErroProjeto(mensagem or f'O editor recusou a operação (HTTP {erro.code}).') from erro
        except (URLError, OSError, json.JSONDecodeError) as erro:
            raise ErroProjeto(f'Não foi possível acessar o editor local em {self.origem}.') from erro

    def recarregar(self):
        dados = self._pedir(self.api)
        texto, revisao = dados.get('texto'), dados.get('revisao')
        if not isinstance(texto, str) or not isinstance(revisao, str):
            raise ErroProjeto('O editor não retornou o deck e sua revisão.')
        self.texto, self.revisao = texto, revisao
        return texto

    def salvar(self, texto):
        dados = self._pedir(self.api, {'texto': texto, 'revisao': self.revisao})
        revisao = dados.get('revisao')
        if not isinstance(revisao, str):
            raise ErroProjeto('O editor não confirmou a revisão salva.')
        self.texto, self.revisao = texto, revisao

    def arquivos(self):
        pasta = self.caminho.parent
        return {'projeto': self.nome, 'url': self.url, 'deck': str(self.caminho),
                'edicao': 'Use ver_aula e ver_campos para consultar IDs e campos. As mudanças são salvas pelo editor.',
                'auxiliares': [nome for nome in ('nuwell.py', 'deck.schema.json', 'AGENTS.md', 'SKILL.md',
                                               'imagens', 'videos', 'origem') if (pasta / nome).exists()]}
