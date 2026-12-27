"""Onde o modelo roda: o Ollama deste computador ou um provedor externo com a chave da pessoa.

Guardado em ~/.config/nuwell-harness/conexao.json, legível só pelo dono. As chaves nunca saem daqui
para o navegador. O Ollama é sempre local: a página só escolhe a porta.
"""
import json
import os
from pathlib import Path

from .externo import PROVEDORES, ClienteExterno
from .ollama import Cliente, ErroOllama

PORTA_PADRAO = 11434


def arquivo_padrao():
    return Path(os.environ.get('NUWELL_CONFIG') or Path.home() / '.config' / 'nuwell-harness' / 'conexao.json')


class Conexao:
    """Faz de cliente para o harness e troca de destino sem reiniciar."""

    def __init__(self, arquivo=None, cliente=None):
        self.arquivo = Path(arquivo) if arquivo else arquivo_padrao()
        self.fixo = cliente  # o dos testes, ou o indicado por OLLAMA_URL
        try:
            lido = json.loads(self.arquivo.read_text())
        except (OSError, ValueError):
            lido = {}
        self.provedor = lido.get('provedor') if lido.get('provedor') in PROVEDORES else 'local'
        porta = lido.get('porta')
        self.porta = porta if type(porta) is int and 0 < porta < 65536 else None
        self.chaves = {k: v for k, v in (lido.get('chaves') or {}).items() if k in PROVEDORES and isinstance(v, str)}
        self.cliente = self._criar(self.provedor, self.porta, self.chaves.get(self.provedor))

    def _criar(self, provedor, porta, chave):
        if provedor != 'local':
            return ClienteExterno(provedor, chave)
        if porta:
            return Cliente('http://127.0.0.1:%d' % porta)
        return self.fixo or Cliente()

    def __getattr__(self, nome):  # url, versao, modelos, capacidades, chat, formato_fixo
        return getattr(self.cliente, nome)

    def descrever(self):
        return {'provedor': self.provedor, 'porta': self.porta or PORTA_PADRAO,
                'chaves': {k: bool(self.chaves.get(k)) for k in PROVEDORES}}

    def trocar(self, provedor, porta=None, chave=None):
        """Testa antes de trocar; se falhar, a conexão anterior continua valendo. Devolve os modelos."""
        if provedor != 'local' and provedor not in PROVEDORES:
            raise ErroOllama('Destino desconhecido.')
        if porta is not None and not (type(porta) is int and 0 < porta < 65536):
            raise ErroOllama('A porta precisa ser um número entre 1 e 65535.')
        if chave is not None and not (isinstance(chave, str) and chave.isascii() and chave.isprintable()
                                      and len(chave) <= 300):
            raise ErroOllama('A chave tem caracteres inválidos.')
        chave = (chave or '').strip() or self.chaves.get(provedor)
        porta = porta or self.porta
        novo = self._criar(provedor, porta, chave)
        novo.versao()
        modelos = novo.modelos()
        self.cliente, self.provedor, self.porta = novo, provedor, porta
        if provedor != 'local':
            self.chaves[provedor] = chave
        self._gravar()
        return modelos

    def esquecer(self, provedor):
        self.chaves.pop(provedor, None)
        if self.provedor == provedor:
            self.provedor = 'local'
            self.cliente = self._criar('local', self.porta, None)
        self._gravar()

    def _gravar(self):
        self.arquivo.parent.mkdir(parents=True, exist_ok=True, mode=0o700)
        temporario = self.arquivo.with_suffix('.tmp')
        temporario.unlink(missing_ok=True)
        descritor = os.open(temporario, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
        with os.fdopen(descritor, 'w') as saida:
            json.dump({'provedor': self.provedor, 'porta': self.porta, 'chaves': self.chaves}, saida)
        os.replace(temporario, self.arquivo)
