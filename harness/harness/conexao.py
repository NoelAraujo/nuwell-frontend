"""Onde o modelo roda: o Ollama deste computador ou um provedor externo com a chave da pessoa.

Guardado em ~/.config/nuwell-harness/conexao.json, legível só pelo dono. As chaves nunca saem daqui
para o navegador. O Ollama é sempre local: a página só escolhe a porta.
"""
import json
import os
import threading
from pathlib import Path

from .agy_local import ClienteAgy
from .claude_local import ClienteClaude
from .codex_local import ClienteCodex
from .externo import PROVEDORES, ClienteExterno
from .ollama import Cliente, ErroOllama

PORTA_PADRAO = 11434


def arquivo_padrao():
    return Path(os.environ.get('NUWELL_CONFIG') or Path.home() / '.config' / 'nuwell-harness' / 'conexao.json')


def _externo(provedor):
    return isinstance(provedor, str) and provedor in PROVEDORES


def _porta_valida(porta):
    return type(porta) is int and 0 < porta < 65536


class Conexao:
    """Faz de cliente para o harness e troca de destino sem reiniciar."""

    def __init__(self, arquivo=None, cliente=None, gerenciar_gpu=True):
        self.arquivo = Path(arquivo) if arquivo else arquivo_padrao()
        self.fixo = cliente  # o dos testes, ou o indicado por OLLAMA_URL
        self.gerenciar_gpu = gerenciar_gpu
        self._trava = threading.Lock()  # duas abas trocando ao mesmo tempo disputariam o arquivo
        try:
            lido = json.loads(self.arquivo.read_text())
        except (OSError, ValueError):
            lido = {}
        if not isinstance(lido, dict):  # arquivo editado à mão não pode impedir o servidor de abrir
            lido = {}
        provedor, porta, chaves = lido.get('provedor'), lido.get('porta'), lido.get('chaves')
        self.provedor = provedor if _externo(provedor) else 'local'
        self.porta = porta if _porta_valida(porta) else None
        self.chaves = {k: v for k, v in chaves.items() if k in PROVEDORES and isinstance(v, str)} \
            if isinstance(chaves, dict) else {}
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
                'chaves': {k: bool(self.chaves.get(k)) for k in PROVEDORES if k != 'strata'}}

    def trocar(self, provedor, porta=None, chave=None):
        """Testa antes de trocar; se falhar, a conexão anterior continua valendo. Devolve os modelos."""
        if provedor != 'local' and not _externo(provedor):
            raise ErroOllama('Destino desconhecido.')
        if porta is not None and not _porta_valida(porta):
            raise ErroOllama('A porta precisa ser um número entre 1 e 65535.')
        if chave is not None and not (isinstance(chave, str) and chave.isascii() and chave.isprintable()
                                      and len(chave) <= 300):
            raise ErroOllama('A chave tem caracteres inválidos.')
        with self._trava:
            chave = (chave or '').strip() or self.chaves.get(provedor)
            porta = porta or self.porta
            antigo, antigo_provedor = self.cliente, self.provedor
            novo = self._criar(provedor, porta, chave)
            novo.versao()
            modelos = novo.modelos()
            self.cliente, self.provedor, self.porta = novo, provedor, porta
            if provedor != 'local' and chave:
                self.chaves[provedor] = chave
            self._gravar()
            self._liberar_anterior(antigo, antigo_provedor, provedor)
        return modelos

    def _liberar_anterior(self, cliente, antigo, novo):
        """Ao trocar de provedor, descarrega o modelo que ficava na GPU no anterior.

        O Strata continua rodando com o servidor; só solta o motor. O Ollama solta os modelos que
        tiver carregados. Falhas aqui não desfazem a troca já validada."""
        if not self.gerenciar_gpu or antigo == novo:
            return
        try:
            if antigo == 'strata' and hasattr(cliente, 'liberar_gpu'):
                cliente.liberar_gpu()
            elif antigo == 'local' and hasattr(cliente, 'descarregar'):
                cliente.descarregar()
        except ErroOllama:
            pass

    def usar(self, provedor):
        """Só nesta execução, com a chave já guardada; a escolha salva não muda."""
        locais = {'claude': ClienteClaude, 'agy': ClienteAgy, 'codex': ClienteCodex}
        if provedor in locais:
            self.cliente, self.provedor = locais[provedor](), provedor
            return
        porta, chave = self.porta, self.chaves.get(provedor)
        self.cliente, self.provedor = self._criar(provedor, porta, chave), provedor

    def esquecer(self, provedor):
        if not _externo(provedor):
            raise ErroOllama('Destino desconhecido.')
        with self._trava:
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
