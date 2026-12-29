"""Renderização de terminal para a CLI do harness (cores ANSI, markdown leve, spinner e Tela)."""
import os
import re
import sys
import threading
import time

CORES = sys.stdout.isatty() and 'NO_COLOR' not in os.environ


def cor(codigo, texto):
    return '\033[%sm%s\033[0m' % (codigo, texto) if CORES else texto


def limpo(texto):
    """O texto vem do modelo: caracteres de controle poderiam comandar o terminal."""
    return ''.join(c for c in str(texto) if c in '\n\t' or c.isprintable())


def formatar_markdown_linha(linha):
    """Destaque leve de markdown para o terminal (negrito e títulos)."""
    if not CORES:
        return linha
    if linha.startswith('#'):
        return cor('1;36', linha)
    return re.sub(r'\*\*([^*\n]+)\*\*', lambda m: cor('1', m.group(1)), linha)


class Spinner:
    """Indicador animado discreto enquanto o modelo carrega ou pensa (só em TTY)."""

    QUADROS = ('⠋', '⠙', '⠹', '⠸', '⠼', '⠴', '⠦', '⠧', '⠇', '⠏')

    def __init__(self, ativo):
        self.ativo = ativo
        self._parar = threading.Event()
        self._thread = None
        self._texto = ''
        self._visivel = False

    def iniciar(self, texto):
        if not self.ativo:
            return
        self._texto = texto
        if self._thread and self._thread.is_alive():
            return
        self._parar.clear()
        self._thread = threading.Thread(daemon=True, target=self._rodar)
        self._thread.start()

    def _rodar(self):
        i = 0
        while not self._parar.is_set():
            quadro = self.QUADROS[i % len(self.QUADROS)]
            sys.stdout.write('\r\033[2K' + cor('2', '%s %s' % (quadro, self._texto)))
            sys.stdout.flush()
            self._visivel = True
            i += 1
            self._parar.wait(0.1)

    def parar(self):
        if not self.ativo:
            return
        self._parar.set()
        if self._thread and self._thread.is_alive():
            self._thread.join(0.3)
        if self._visivel:
            sys.stdout.write('\r\033[2K')
            sys.stdout.flush()
            self._visivel = False


class Tela:
    """Imprime os eventos do agente conforme chegam."""

    def __init__(self, mostrar_pensamento, abertura=''):
        self.abertura = abertura
        self.mostrar_pensamento = mostrar_pensamento
        self.trecho = None  # 'pensando' ou 'resposta' enquanto o texto chega aos pedaços
        self.inicio = time.monotonic()
        self.resposta = []
        self.tokens = 0
        self._buffer_linha = ''
        self.spinner = Spinner(CORES)

    def _despejar_linha_resposta(self, final=False):
        if not self._buffer_linha:
            return
        sys.stdout.write(formatar_markdown_linha(self._buffer_linha))
        if final:
            sys.stdout.write('\n')
        sys.stdout.flush()
        self._buffer_linha = ''

    def linha(self, texto=''):
        self.spinner.parar()
        if self.trecho == 'resposta':
            self._despejar_linha_resposta(final=True)
            self.trecho = None
        elif self.trecho:
            print()
            self.trecho = None
        print(texto, flush=True)

    def __call__(self, tipo, **campos):
        if tipo == 'inicio':
            self.linha((self.abertura or 'Modelo %s.' % campos['modelo']) + ' Aperte Ctrl+C para cancelar.')
            self.spinner.iniciar('Aguardando o modelo…')
        elif tipo == 'pensando':
            if not self.mostrar_pensamento:
                self.spinner.iniciar('O modelo está pensando…')
                return
            self.spinner.parar()
            if self.trecho != 'pensando':
                self.linha(cor('2', 'O modelo está pensando…'))
                self.trecho = 'pensando'
            print(cor('2', limpo(campos['texto'])), end='', flush=True)
        elif tipo == 'resposta':
            self.spinner.parar()
            texto = limpo(campos['texto'])
            self.resposta.append(texto)
            if self.trecho != 'resposta':
                self.linha()
                self.trecho = 'resposta'
            if not CORES:
                print(texto, end='', flush=True)
                return
            self._buffer_linha += texto
            while '\n' in self._buffer_linha:
                parte, self._buffer_linha = self._buffer_linha.split('\n', 1)
                print(formatar_markdown_linha(parte), flush=True)
        elif tipo == 'ferramenta':
            args = ', '.join('%s=%s' % (k, v) for k, v in campos['args'].items())
            self.linha('[%4.0fs] %s %s' % (time.monotonic() - self.inicio, limpo(campos['nome']), cor('2', limpo(args)[:100])))
        elif tipo == 'resultado' and not campos['ok']:
            self.linha(cor('31', '        ' + limpo(campos['texto'])[:300]))
        elif tipo == 'verificacao':
            codigo = '32' if campos.get('ok') else '33'
            self.linha(cor(codigo, '✓ ' + limpo(campos.get('resumo', ''))))
        elif tipo == 'plano':
            self.linha(cor('1;36', 'Plano "%s" (%d slide(s)):' % (limpo(campos.get('titulo', '')), int(campos.get('total') or 0))))
            for i, etapa in enumerate(campos.get('slides') or [], 1):
                self.linha('  %d. %s — %s' % (i, limpo(etapa.get('categoria', '')), limpo(etapa.get('titulo', ''))))
        elif tipo == 'etapa_plano':
            sit = campos.get('situacao')
            rotulo = '[%d/%d] %s' % (int(campos.get('indice') or 0), int(campos.get('total') or 0), limpo(campos.get('titulo', '')))
            if sit == 'executando':
                self.linha(cor('36', '▸ ' + rotulo))
            elif sit == 'concluido':
                self.linha(cor('32', '✓ ' + rotulo))
            elif sit == 'falhou':
                self.linha(cor('31', '✗ %s (%s)' % (rotulo, limpo(campos.get('erro', ''))[:200])))
        elif tipo == 'tokens':
            self.tokens = int(campos.get('total') or 0)
        elif tipo == 'fim':
            self.spinner.parar()
            duracao = time.monotonic() - self.inicio
            self.linha(cor('32' if campos['estado'] == 'concluido' else '33', limpo(campos['mensagem'])))
            rodape = '%.1fs' % duracao + (' · %d tokens' % self.tokens if self.tokens else '')
            self.linha(cor('2', '⏱ %s' % rodape))
