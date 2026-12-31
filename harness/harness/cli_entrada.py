"""Sugestões locais do terminal. Não há requisições ao modelo durante a digitação."""
import re
import sys
import unicodedata
from pathlib import Path

COMANDOS_SLASH = (
    '/ajuda', '/status', '/rede', '/projeto', '/modelo', '/provedor', '/slide', '/slides',
    '/verificar', '/memoria', '/regra', '/plano',
    '/checkpoint', '/voltar', '/testar', '/aplicar', '/descartar',
    '/diff', '/web', '/ler', '/arquivos', '/anexar', '/desfazer',
    '/recarregar', '/limpar', '/salvar', '/exportar', '/abrir', '/pdf', '/sair',
)
ARGUMENTOS = {
    '/rede': ('status', 'reiniciar frontend', 'reiniciar backend'),
    '/provedor': ('local', 'openrouter', 'deepseek', 'strata'),
    '/exportar': ('md', 'ndjson', 'pdf', 'html'),
    '/slide': ('todos',),
    '/modelo': ('buscar ', 'baratos', 'gratis'),
    '/plano': ('continuar',),
    '/regra': ('listar', 'remover '),
    '/checkpoint': ('listar',),
}
PEDIDOS = (
    'Crie uma aula sobre ', 'Crie um slide sobre ', 'Crie uma apresentação sobre ',
    'Adicione um exemplo prático sobre ', 'Adicione uma imagem de ',
    'Adicione um slide sobre ', 'Adicione uma equação para ',
    'Explique passo a passo ', 'Faça uma aula sobre ', 'Faça um resumo de ',
    'Monte uma apresentação sobre ', 'Inclua uma atividade sobre ',
    'Resuma o conteúdo deste slide em três tópicos', 'Melhore o texto deste slide',
    'Transforme este texto em uma lista de tópicos', 'Simplifique a explicação deste slide',
    'Reescreva o título deste slide', 'Compare ', 'Mostre um exemplo de ',
    'Quero uma aula sobre ', 'Quero criar uma apresentação sobre ',
    'Quero que você crie uma aula sobre ', 'Crie uma lista de exercícios sobre ',
    'Adicione uma tabela comparando ', 'Gere um gráfico de ', 'Insira um bloco de código em ',
)
HISTORICO = Path.home() / '.config' / 'nuwell-harness' / 'cli_history'
MAX_HISTORICO_CLI = 500


def _chave(texto):
    return ''.join(c for c in unicodedata.normalize('NFD', texto.lower()) if not unicodedata.combining(c))


def sugestao(texto, anteriores=(), tema=''):
    """Devolve apenas o trecho que pode ser acrescentado sem mudar o que foi digitado."""
    if not texto.strip() or '\n' in texto:
        return ''
    prefixo = _chave(texto)
    if texto.startswith('/'):
        comando, espaco, _ = texto.partition(' ')
        if not espaco:
            candidatos = (c + ' ' for c in COMANDOS_SLASH)
        else:
            candidatos = (comando + ' ' + arg for arg in ARGUMENTOS.get(comando.lower(), ()))
    else:
        for linha in anteriores:
            if len(linha) > len(texto) and linha.isprintable() and _chave(linha[:len(texto)]) == prefixo:
                return linha[len(texto):]
        candidatos = PEDIDOS
    for frase in candidatos:
        if tema and frase.endswith(('sobre ', 'resumo de ', 'exemplo de ')):
            frase += tema
        if len(frase) > len(texto) and _chave(frase).startswith(prefixo):
            return frase[len(texto):]
    # O tema digitado é livre. Também complete a continuação se a pessoa já começou a escrevê-la.
    assunto = re.fullmatch(r'(?:crie|monte|faca|quero) (?:uma aula|uma apresentacao|um slide) sobre ([^,.!?]+)', prefixo)
    if assunto:
        tema_digitado, separador, complemento = assunto[1].partition(' com ')
        final = 'exemplos práticos e exercícios'
        if separador:
            return final[len(complemento):] if _chave(final).startswith(complemento) else ''
        if len(tema_digitado.strip()) >= 3:
            for inicio in (' com', ' co', ' c', ' ', ''):
                if tema_digitado.endswith(inicio):
                    return (' com ' + final)[len(inicio):]
    return ''


def criar_leitor():
    """Cria uma sessão editável apenas quando a entrada e a saída são terminais."""
    if not sys.stdin.isatty() or not sys.stdout.isatty():
        return None
    try:
        from prompt_toolkit import PromptSession
        from prompt_toolkit.auto_suggest import AutoSuggest, Suggestion
        from prompt_toolkit.completion import PathCompleter
        from prompt_toolkit.document import Document
        from prompt_toolkit.formatted_text import ANSI
        from prompt_toolkit.history import InMemoryHistory
        from prompt_toolkit.key_binding import KeyBindings
    except ImportError:
        return None

    class Sugestoes(AutoSuggest):
        tema = ''

        def get_suggestion(self, buffer, document):
            if not document.is_cursor_at_the_end:
                return None
            resto = sugestao(document.text, reversed(buffer.history.get_strings()), self.tema)
            return Suggestion(resto) if resto else None

    try:
        linhas = HISTORICO.read_text(encoding='utf-8', errors='replace').splitlines()[-MAX_HISTORICO_CLI:]
    except OSError:
        linhas = []
    historico = InMemoryHistory(linhas)
    sugestoes = Sugestoes()
    teclas = KeyBindings()

    @teclas.add('tab')
    def aceitar(event):
        buffer = event.current_buffer
        if buffer.complete_state:
            buffer.complete_next()
            return
        # Recalcula para o Tab também funcionar se chegar junto com a última tecla.
        proposta = sugestoes.get_suggestion(buffer, buffer.document)
        if proposta:
            buffer.insert_text(proposta.text)
            return
        if buffer.document.is_cursor_at_the_end:
            buffer.start_completion(insert_common_part=True)

    class Arquivos(PathCompleter):
        def get_completions(self, document, complete_event):
            comando, separador, caminho = document.text_before_cursor.partition(' ')
            if separador and comando in ('/pdf', '/anexar', '/salvar'):
                yield from super().get_completions(Document(caminho), complete_event)

    sessao = PromptSession(history=historico, auto_suggest=sugestoes, key_bindings=teclas,
                           completer=Arquivos(expanduser=True), complete_while_typing=False)

    def ler(prompt, tema):
        sugestoes.tema = tema if tema.isprintable() else ''
        linha = sessao.prompt(ANSI(prompt))
        try:
            HISTORICO.parent.mkdir(parents=True, exist_ok=True)
            ultimas = historico.get_strings()[-MAX_HISTORICO_CLI:]
            HISTORICO.touch(mode=0o600, exist_ok=True)
            HISTORICO.write_text(''.join(item + '\n' for item in ultimas), encoding='utf-8')
        except OSError:
            pass
        return linha

    return ler
