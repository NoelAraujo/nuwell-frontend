"""Modo de terminal: python3 -m harness "Crie uma aula sobre busca em largura"."""
import argparse
import atexit
import difflib
import hashlib
import json
import os
import re
import sys
import threading
import time
import webbrowser
from pathlib import Path

from .agente import MAX_VOLTAS, executar, executar_em_todos
from . import pdfaula, recursos
from .conexao import Conexao
from .blocos import Projeto
from .ollama import Cancelamento, Cliente, ErroOllama

CORES = sys.stdout.isatty() and 'NO_COLOR' not in os.environ
COMANDOS_SLASH = (
    '/ajuda', '/status', '/modelo', '/provedor', '/slide', '/slides',
    '/diff', '/web', '/ler', '/arquivos', '/anexar', '/desfazer',
    '/recarregar', '/limpar', '/salvar', '/exportar', '/abrir', '/pdf', '/sair',
)
MAX_HISTORICO_CLI = 500
MAX_HISTORICO_CONVERSA = 12
MAX_MATERIAL = 5000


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
        elif tipo == 'tokens':
            self.tokens = int(campos.get('total') or 0)
        elif tipo == 'fim':
            self.spinner.parar()
            duracao = time.monotonic() - self.inicio
            self.linha(cor('32' if campos['estado'] == 'concluido' else '33', limpo(campos['mensagem'])))
            rodape = '%.1fs' % duracao + (' · %d tokens' % self.tokens if self.tokens else '')
            self.linha(cor('2', '⏱ %s' % rodape))


def configurar_readline():
    """Habilita setas ↑/↓, edição de linha e autocomplete dos comandos slash."""
    try:
        import readline
    except ImportError:
        return
    arquivo = Path.home() / '.config' / 'nuwell-harness' / 'cli_history'
    try:
        arquivo.parent.mkdir(parents=True, exist_ok=True)
        if arquivo.exists():
            readline.read_history_file(str(arquivo))
        readline.set_history_length(MAX_HISTORICO_CLI)
    except OSError:
        pass

    def completar(texto, estado):
        linha_atual = readline.get_line_buffer()
        if linha_atual.startswith('/') and ' ' in linha_atual:
            cmd = linha_atual.split(None, 1)[0].lower()
            if cmd == '/provedor':
                opcoes = [p for p in ('local', 'openrouter', 'deepseek') if p.startswith(texto)]
                return opcoes[estado] if estado < len(opcoes) else None
            if cmd == '/exportar':
                opcoes = [f for f in ('md', 'ndjson', 'pdf', 'html') if f.startswith(texto)]
                return opcoes[estado] if estado < len(opcoes) else None
            if cmd in ('/pdf', '/anexar', '/salvar'):
                base = Path(texto).expanduser()
                pasta = base if texto.endswith(os.sep) else base.parent
                prefixo = '' if texto.endswith(os.sep) else base.name
                try:
                    opcoes = []
                    for item in sorted(pasta.iterdir()):
                        if item.name.startswith(prefixo):
                            sug = str(item) + (os.sep if item.is_dir() else '')
                            opcoes.append(sug)
                    return opcoes[estado] if estado < len(opcoes) else None
                except OSError:
                    return None
        if texto.startswith('/'):
            opcoes = [c + ' ' for c in COMANDOS_SLASH if c.startswith(texto)]
            return opcoes[estado] if estado < len(opcoes) else None
        return None

    readline.set_completer(completar)
    readline.set_completer_delims(' \t\n')
    readline.parse_and_bind('tab: complete')
    atexit.register(lambda: _salvar_historico(readline, arquivo))


def _salvar_historico(readline, arquivo):
    try:
        readline.write_history_file(str(arquivo))
    except OSError:
        pass


def arquivo_sessao(destino):
    chave = hashlib.sha1(str(destino.resolve()).encode('utf-8')).hexdigest()[:12]
    return Path.home() / '.config' / 'nuwell-harness' / 'cli_sessions' / ('%s.json' % chave)


def carregar_sessao(destino):
    caminho = arquivo_sessao(destino)
    try:
        dados = json.loads(caminho.read_text(encoding='utf-8'))
        if isinstance(dados, list):
            return [
                {'pergunta': str(x['pergunta']), 'resposta': str(x['resposta'])}
                for x in dados if isinstance(x, dict) and 'pergunta' in x and 'resposta' in x
            ][-MAX_HISTORICO_CONVERSA:]
    except (OSError, ValueError):
        pass
    return []


def salvar_sessao(destino, historico):
    caminho = arquivo_sessao(destino)
    try:
        caminho.parent.mkdir(parents=True, exist_ok=True)
        caminho.write_text(json.dumps(historico[-MAX_HISTORICO_CONVERSA:], ensure_ascii=False, indent=2), encoding='utf-8')
    except OSError:
        pass


def ler_entrada(prompt):
    """Lê uma ou mais linhas; barra invertida '\\' no fim continua na próxima linha."""
    linhas = []
    atual = prompt
    while True:
        trecho = input(atual)
        if trecho.endswith('\\'):
            linhas.append(trecho[:-1])
            atual = cor('2', '... ')
            continue
        linhas.append(trecho)
        break
    return '\n'.join(linhas).strip()


def resumir_slides(projeto):
    resumo = projeto.resumo()
    slides = resumo['slides']
    if not slides:
        print(cor('2', 'Nenhum slide na apresentação ainda.'))
        return
    print(cor('1', 'Aula "%s" (%d slide%s):' % (limpo(resumo['titulo']), len(slides), '' if len(slides) == 1 else 's')))
    for numero, slide in enumerate(slides, 1):
        print('  %d. %s: %s' % (numero, limpo(slide['categoria'] or 'sem categoria'), ', '.join(b['tipo'] for b in slide['blocos'])))


def resumir_mudancas(antes, depois):
    if antes == depois:
        return
    n_antes, n_depois = len(antes['slides']), len(depois['slides'])
    if n_antes != n_depois:
        print(cor('36', 'Resumo: %d → %d slides.' % (n_antes, n_depois)))
    alterados = [
        i + 1 for i, (a, b) in enumerate(zip(antes['slides'], depois['slides']))
        if a != b
    ]
    if alterados:
        print(cor('36', 'Slides alterados: %s.' % ', '.join(str(n) for n in alterados)))


def mostrar_diff(anterior, atual):
    if not anterior:
        print(cor('33', 'Ainda não há alteração anterior para comparar.'))
        return
    if anterior == atual:
        print(cor('2', 'Nenhuma diferença desde o último turno.'))
        return
    linhas = list(difflib.unified_diff(
        anterior.splitlines(), atual.splitlines(),
        fromfile='antes', tofile='depois', lineterm='', n=1,
    ))
    for linha in linhas[:60]:
        if linha.startswith('+') and not linha.startswith('+++'):
            print(cor('32', limpo(linha)))
        elif linha.startswith('-') and not linha.startswith('---'):
            print(cor('31', limpo(linha)))
        elif linha.startswith('@@'):
            print(cor('36', limpo(linha)))
        else:
            print(cor('2', limpo(linha)))
    if len(linhas) > 60:
        print(cor('2', '… (%d linha(s) omitida(s))' % (len(linhas) - 60)))


def exportar_markdown(projeto, destino_md):
    resumo = projeto.resumo()
    partes = ['# %s' % resumo['titulo'], '']
    for i, slide in enumerate(resumo['slides'], 1):
        partes.append('## Slide %d (%s)' % (i, slide['categoria'] or 'sem categoria'))
        for bloco in projeto.blocos_do_slide(slide['id']):
            dados = bloco.get('data') or {}
            texto = dados.get('titulo') or dados.get('texto') or dados.get('pergunta') or ''
            if isinstance(texto, str) and texto.strip():
                partes.append(texto.strip())
            elif isinstance(dados.get('itens'), list):
                for item in dados['itens']:
                    partes.append('- %s' % item)
        partes.append('')
    destino_md.write_text('\n'.join(partes), encoding='utf-8')


def rodar(projeto, pedido, args, cliente, historico=(), todos=False):
    """Roda em outra thread para o Ctrl+C só precisar sinalizar o cancelamento."""
    cancelamento = Cancelamento()
    fim = {}
    tela = Tela(args.ver_pensamento)
    funcao = executar_em_todos if todos else executar
    trabalho = threading.Thread(daemon=True, target=lambda: fim.update(estado=funcao(
        projeto, pedido, args.modelo, tela, cancelamento, cliente, pensar=not args.sem_pensar,
        temperatura=args.temperatura, contexto=args.contexto, max_voltas=args.max_voltas,
        historico=historico)))
    trabalho.start()
    while trabalho.is_alive():
        try:
            trabalho.join(0.2)
        except KeyboardInterrupt:
            cancelamento.cancelar()
    return fim.get('estado', 'erro'), ''.join(tela.resposta).strip()


def faixas(valor):
    """'3,8-10' -> {3, 8, 9, 10}"""
    saida = set()
    for parte in valor.split(','):
        a, _, b = parte.strip().partition('-')
        if not a.isdigit() or b and not b.isdigit() or b and int(b) < int(a):
            raise argparse.ArgumentTypeError('use números e faixas, como 3,8-10')
        saida |= set(range(int(a), int(b or a) + 1))
    return saida


def gravar(projeto, destino, guardar=False):
    destino.parent.mkdir(parents=True, exist_ok=True)
    if guardar and destino.exists():
        anterior = destino.with_name(destino.stem + '.anterior' + destino.suffix)
        os.replace(destino, anterior)
        print('\nO arquivo que já existia foi guardado em %s' % anterior)
    temporario = destino.with_name('.' + destino.name + '.tmp')
    temporario.write_text(projeto.ndjson(), encoding='utf-8')
    os.replace(temporario, destino)
    resumo = projeto.resumo()
    print('\nAula "%s", salva em %s' % (limpo(resumo['titulo']), destino))
    for numero, slide in enumerate(resumo['slides'], 1):
        print('  %d. %s: %s' % (numero, limpo(slide['categoria'] or 'sem categoria'), ', '.join(b['tipo'] for b in slide['blocos'])))
    print(cor('33', 'Revise o conteúdo antes de usar em aula: o modelo pode errar, inclusive a resposta de um quiz.'))


def mostrar_ajuda():
    print(cor('1', 'Comandos disponíveis:'))
    ajudas = [
        ('/ajuda', 'Mostra esta lista de comandos.'),
        ('/status', 'Mostra arquivo, provedor, modelo, slides e anexos.'),
        ('/modelo [nome|buscar X]', 'Mostra/filtra os modelos ou troca o modelo ativo.'),
        ('/provedor [nome]', 'Mostra ou troca o provedor (local, openrouter, deepseek).'),
        ('/slide <N|todos>', 'Define o slide alvo ou ativa modo "todos os slides".'),
        ('/slides', 'Lista os slides atuais da apresentação.'),
        ('/diff', 'Mostra o diff do último turno aplicado.'),
        ('/web <consulta>', 'Busca na internet e anexa o resumo para o próximo pedido.'),
        ('/ler <url>', 'Lê uma página pública da web e anexa o texto.'),
        ('/arquivos [pasta]', 'Lista arquivos da pasta atual para usar com /anexar.'),
        ('/anexar <arq|limpar>', 'Anexa .txt/.md como material de apoio ao próximo pedido.'),
        ('/desfazer', 'Desfaz a última alteração e grava no arquivo.'),
        ('/recarregar', 'Recarrega a apresentação a partir do arquivo em disco.'),
        ('/limpar', 'Limpa o histórico salvo da conversa (mantém os slides).'),
        ('/salvar [arquivo]', 'Grava a apresentação agora (opcionalmente em outro caminho).'),
        ('/exportar <md|ndjson>', 'Exporta a aula para Markdown ou NDJSON.'),
        ('/abrir [url]', 'Abre o editor do Nuwell no navegador.'),
        ('/pdf <arquivo>', 'Converte um PDF em slides nesta apresentação.'),
        ('/sair', 'Encerra o REPL (também funciona Ctrl+D).'),
    ]
    for cmd, desc in ajudas:
        print('  %-22s %s' % (cor('36', cmd), desc))
    print(cor('2', 'Dica: termine a linha com \\ para escrever em várias linhas.'))


def criar_cliente(forcar_local=False):
    if forcar_local or os.environ.get('OLLAMA_URL'):
        return Cliente(), 'local'
    conexao = Conexao(cliente=Cliente())
    return conexao, conexao.provedor


def prompt_repl(projeto, args, estado_repl):
    slides = projeto.resumo()['slides']
    if estado_repl['todos']:
        alvo = 'todos'
    elif slides:
        alvo = '%d/%d' % (projeto.numero_atual(), len(slides))
    else:
        alvo = 'novo'
    etiqueta = cor('2', '[%s · %s]' % (alvo, args.modelo))
    return '\n%s %s ' % (etiqueta, cor('1;32', '>'))


def formatar_preco_modelo(m):
    if 'preco_entrada' not in m or 'preco_saida' not in m:
        return ''
    e, s = m['preco_entrada'], m['preco_saida']
    if e == 0 and s == 0:
        return 'grátis'
    return '$%.2f/$%.2f por 1M' % (e, s)


def listar_modelos_formatado(cliente, args, estado_repl, filtro='', ordenar_preco=False):
    print('Modelo atual: %s  %s' % (cor('1', args.modelo), cor('2', '(%s)' % estado_repl['provedor'])))
    try:
        modelos = list(cliente.modelos())
    except ErroOllama as erro:
        print(cor('31', str(erro)))
        return
    if filtro in ('gratis', 'grátis', 'free'):
        modelos = [m for m in modelos if m.get('preco_entrada') == 0 and m.get('preco_saida') == 0 or ':free' in m['nome']]
    elif filtro:
        modelos = [m for m in modelos if filtro in m['nome'].lower()]
    if ordenar_preco or filtro in ('barato', 'baratos', 'gratis', 'grátis', 'free'):
        modelos.sort(key=lambda m: (m.get('preco_entrada', 1e9) + m.get('preco_saida', 1e9), m['nome']))
    if not modelos:
        print(cor('33', 'Nenhum modelo encontrado%s.' % (' para "%s"' % filtro if filtro else '')))
        return
    limite = 20
    for i, m in enumerate(modelos[:limite], 1):
        nome = m['nome']
        marca = cor('32', ' (ativo)') if nome == args.modelo else ''
        preco = formatar_preco_modelo(m)
        info_preco = cor('2', '  %s' % preco) if preco else ''
        print('  %2d. %s%s%s' % (i, nome, info_preco, marca))
    restante = len(modelos) - limite
    if restante > 0:
        print(cor('2', '  … (+%d outro(s)). Use "/modelo buscar <termo>" ou "/modelo baratos".' % restante))


def trocar_provedor_cli(nome, cliente, estado_repl):
    alvo = nome.lower()
    if alvo == 'ollama':
        alvo = 'local'
    if not isinstance(cliente, Conexao):
        print(cor('33', 'Provedor fixo via OLLAMA_URL (%s).' % estado_repl['provedor']))
        return False
    desc = cliente.descrever()
    if alvo != 'local' and not desc['chaves'].get(alvo):
        print(cor('33', 'Falta a chave de API do %s.' % alvo))
        print('Para conectar: abra o editor do Nuwell → Assistente de IA → Opções → Onde o modelo roda → %s e cole sua chave.' % alvo.capitalize())
        print('Depois rode aqui: /provedor %s' % alvo)
        return False
    try:
        modelos = cliente.trocar(alvo)
        estado_repl['provedor'] = cliente.provedor
        print(cor('32', 'Provedor alterado para %s (%d modelo(s)).' % (cliente.provedor, len(modelos))))
        return True
    except ErroOllama as erro:
        print(cor('31', str(erro)))
        if alvo == 'local':
            print('Verifique se o Ollama está ligado (ollama serve).')
        return False


_PALAVRAS_IGNORADAS_MODELO = {
    'barato', 'baratos', 'gratis', 'grátis', 'free', 'mais', 'local',
    'openrouter', 'deepseek', 'ollama', 'de', 'do', 'da', 'dos', 'das',
    'no', 'na', 'nos', 'nas', 'em', 'com', 'por', 'para', 'um', 'uma',
    'o', 'a', 'os', 'as', 'que', 'esse', 'essa', 'este', 'esta', 'meu', 'seu',
}


_VERBO_CONFIG_INICIO = re.compile(
    r'^(?:por favor,?\s*)?(?:mud[ae]|troqu?e|alter[ae]|us[ae]|volt[ae]|conect[ae]|'
    r'defin[ae]|coloc[ae]|ajust[ae]|aument[ae]|diminu[ae]|desligu?e|desliga|desativ[ae]|'
    r'ligu?e|liga|ativ[ae]|encontr[ae]|list[ae]|mostr[ae]|busqu?e)\b',
    re.I,
)


def configurar_por_pedido(pedido, args, cliente, estado_repl):
    """Permite pedir em linguagem natural mudanças nas configurações do próprio harness.

    Só intercepta frases que começam com um verbo de comando explícito, para nunca
    capturar pedidos de aula como "crie um slide sobre temperatura".
    """
    baixo = pedido.strip().lower()
    if not _VERBO_CONFIG_INICIO.search(baixo):
        return False
    trocou_algo = False
    # 1. Trocar provedor: "mude para deepseek", "troque para modelo de openrouter..."
    m_prov = re.search(r'\b(mud[ae]|troqu?e|alter[ae]|us[ae]|volt[ae]|conect[ae])\b.*\b(openrouter|ollama|local)\b', baixo)
    if not m_prov and 'modelo' not in baixo:
        m_prov = re.search(r'\b(mud[ae]|troqu?e|alter[ae]|us[ae]|volt[ae]|conect[ae])\b.*\b(deepseek)\b', baixo)
    if m_prov:
        alvo = m_prov.group(2)
        if not trocar_provedor_cli(alvo, cliente, estado_repl):
            return True
        trocou_algo = True
    # 2. Buscar modelo barato / grátis
    if re.search(r'\b(modelo|modelos)\b', baixo) and re.search(r'\b(barat[oa]s?|gr[aá]tis|gratuit[oa]s?|free|mais em conta)\b', baixo):
        filtro = 'gratis' if re.search(r'\b(gr[aá]tis|gratuit[oa]s?|free)\b', baixo) else ''
        listar_modelos_formatado(cliente, args, estado_repl, filtro=filtro, ordenar_preco=True)
        print(cor('2', 'Use "/modelo <nome>" para ativar um deles.'))
        return True
    # 3. Trocar modelo por ID explícito (ex.: "google/gemini-2.5-flash" ou "qwen3:8b")
    m_id = re.search(r'\b([a-z0-9._-]+/[a-z0-9._:-]+|[a-z0-9._-]+:[a-z0-9._-]+)\b', pedido.strip(), re.I)
    if m_id and re.search(r'\b(mud[ae]|troqu?e|alter[ae]|us[ae]|defin[ae]|modelo)\b', baixo):
        args.modelo = m_id.group(1)
        print(cor('32', 'Modelo alterado para %s.' % args.modelo))
        return True
    # 4. Se pediu provedor com dica de modelo (ex.: "openrouter, com deepseek flash")
    if trocou_algo and re.search(r'\bcom\s+([a-z0-9._\s-]+)', baixo):
        dica = re.search(r'\bcom\s+([a-z0-9._\s-]+)', baixo).group(1)
        termos = [t for t in re.split(r'[\s,;]+', dica.strip()) if t and t not in _PALAVRAS_IGNORADAS_MODELO]
        if not termos and 'deepseek' in dica:
            termos = ['deepseek']
        if termos:
            try:
                disponiveis = [m['nome'] for m in cliente.modelos()]
                achados = [n for n in disponiveis if all(t in n.lower() for t in termos)]
                if not achados:
                    achados = [n for n in disponiveis if any(t in n.lower() for t in termos)]
                if len(achados) == 1:
                    args.modelo = achados[0]
                    print(cor('32', 'Modelo alterado para %s.' % args.modelo))
                elif achados:
                    print(cor('33', 'Modelos encontrados para "%s":' % ' '.join(termos)))
                    for i, nome in enumerate(achados[:10], 1):
                        print('  %2d. %s' % (i, nome))
                    print(cor('2', 'Use "/modelo <nome>" para ativar um deles.'))
            except ErroOllama as erro:
                print(cor('31', str(erro)))
        return True
    if trocou_algo:
        return True
    # Temperatura
    m_temp = re.search(r'\btemperatura\b.*?(\d+(?:[.,]\d+)?)', baixo)
    if m_temp and re.search(r'\b(mud|troq|alter|defin|coloc|ajust|deix)', baixo):
        args.temperatura = max(0.0, min(2.0, float(m_temp.group(1).replace(',', '.'))))
        print(cor('32', 'Temperatura alterada para %.2f.' % args.temperatura))
        return True
    # Contexto
    m_ctx = re.search(r'\bcontexto\b.*?(\d{3,6})', baixo)
    if m_ctx and re.search(r'\b(mud|troq|alter|defin|coloc|ajust|deix|aument|diminu)', baixo):
        args.contexto = int(m_ctx.group(1))
        print(cor('32', 'Memória de contexto alterada para %d tokens.' % args.contexto))
        return True
    # Trocar modelo por nome simples (ignorando preposições e stopwords)
    m_mod = re.search(r'\b(?:mud[ae]|troqu?e|alter[ae]|us[ae]|defin[ae])\b.*\bmodelo\s+(?:para\s+|o\s+)?([A-Za-z0-9._:/-]+)', pedido.strip(), re.I)
    if m_mod and m_mod.group(1).lower() not in _PALAVRAS_IGNORADAS_MODELO:
        args.modelo = m_mod.group(1)
        print(cor('32', 'Modelo alterado para %s.' % args.modelo))
        return True
    # max_voltas
    m_voltas = re.search(r'\b(?:max_voltas|voltas)\b.*?(\d{1,3})', baixo)
    if m_voltas and re.search(r'\b(mud|troq|alter|defin|coloc|ajust|deix|aument|diminu|limit)', baixo):
        args.max_voltas = max(1, min(100, int(m_voltas.group(1))))
        print(cor('32', 'Limite de voltas alterado para %d.' % args.max_voltas))
        return True
    # modo_pdf
    m_pdf = re.search(r'\bpdf\b.*\b(fiel|melhorado)\b', baixo)
    if m_pdf and re.search(r'\b(mud|troq|alter|defin|coloc|us|modo)', baixo):
        args.modo_pdf = m_pdf.group(1)
        print(cor('32', 'Modo PDF alterado para %s.' % args.modo_pdf))
        return True
    # Pensamento
    if re.search(r'\bpensamento\b|\bpensar\b', baixo):
        if re.search(r'\b(deslig|desativ|sem\b)', baixo):
            args.sem_pensar = True
            print(cor('32', 'Modo de pensamento desligado (respostas mais rápidas).'))
            return True
        if re.search(r'\b(lig|ativ|com\b|mostr)', baixo):
            args.sem_pensar = False
            args.ver_pensamento = 'mostr' in baixo
            print(cor('32', 'Modo de pensamento ativado.'))
            return True
    return False


def tratar_comando_slash(linha, projeto, destino, args, cliente, historico, pilha_desfazer, estado_repl):
    """Devolve (tratado, projeto, destino, sair)."""
    partes = linha.split(None, 1)
    cmd = partes[0].lower()
    arg = partes[1].strip() if len(partes) > 1 else ''

    if cmd == '/sair':
        return True, projeto, destino, True
    if cmd == '/ajuda':
        mostrar_ajuda()
        return True, projeto, destino, False
    if cmd == '/status':
        slides = projeto.resumo()['slides']
        print('Arquivo:  %s' % destino)
        print('Provedor: %s' % estado_repl['provedor'])
        print('Modelo:   %s' % args.modelo)
        print('Slides:   %d (alvo: %s)' % (len(slides), 'todos' if estado_repl['todos'] else (projeto.numero_atual() if slides else '-')))
        print('Desfazer: %d passo(s)' % len(pilha_desfazer))
        print('Anexo:    %s' % (estado_repl['anexo_nome'] or 'nenhum'))
        return True, projeto, destino, False
    if cmd == '/slides':
        resumir_slides(projeto)
        return True, projeto, destino, False
    if cmd == '/slide':
        if arg.lower() == 'todos':
            estado_repl['todos'] = True
            print(cor('32', 'Modo "todos os slides" ativado.'))
            return True, projeto, destino, False
        if not arg.isdigit():
            print(cor('33', 'Uso: /slide <número> ou /slide todos'))
            return True, projeto, destino, False
        n = int(arg)
        slides = projeto.resumo()['slides']
        if n < 1 or n > len(slides):
            print(cor('33', 'Slide inválido (1 a %d).' % len(slides)))
            return True, projeto, destino, False
        projeto.definir_atual(str(n))
        estado_repl['todos'] = False
        print(cor('32', 'Slide alvo: %d/%d.' % (n, len(slides))))
        return True, projeto, destino, False
    if cmd == '/diff':
        mostrar_diff(pilha_desfazer[-1] if pilha_desfazer else None, projeto.ndjson())
        return True, projeto, destino, False
    if cmd == '/arquivos':
        try:
            itens = recursos.listar_arquivos_locais(arg or '.')
        except ValueError as erro:
            print(cor('31', str(erro)))
            return True, projeto, destino, False
        if not itens:
            print(cor('2', 'Nenhum arquivo encontrado.'))
            return True, projeto, destino, False
        for item in itens:
            print('  %s' % (cor('36', item['nome']) if item['dir'] else item['nome']))
        return True, projeto, destino, False
    if cmd == '/web':
        if not arg:
            print(cor('33', 'Uso: /web <consulta>'))
            return True, projeto, destino, False
        try:
            resultados = recursos.buscar_na_web(arg)
        except Exception as erro:
            print(cor('31', 'Não foi possível buscar na web: %s' % erro))
            return True, projeto, destino, False
        if not resultados:
            print(cor('33', 'Nenhum resultado encontrado.'))
            return True, projeto, destino, False
        linhas_ctx = []
        for i, r in enumerate(resultados, 1):
            print('  %d. %s' % (i, cor('1', limpo(r['titulo']))))
            if r['trecho']:
                print('     %s' % limpo(r['trecho']))
            print('     %s' % cor('2', limpo(r['url'])))
            linhas_ctx.append('%d. %s — %s (%s)' % (i, r['titulo'], r['trecho'], r['url']))
        estado_repl['anexo'] = ('Resultados da web para "%s":\n' % arg + '\n'.join(linhas_ctx))[:MAX_MATERIAL]
        estado_repl['anexo_nome'] = 'web: %s' % arg
        print(cor('32', 'Resumo anexado ao próximo pedido.'))
        return True, projeto, destino, False
    if cmd == '/ler':
        if not arg:
            print(cor('33', 'Uso: /ler <url>'))
            return True, projeto, destino, False
        try:
            texto = recursos.ler_pagina_web(arg, limite=MAX_MATERIAL)
        except Exception as erro:
            print(cor('31', 'Não foi possível ler a página: %s' % erro))
            return True, projeto, destino, False
        estado_repl['anexo'] = 'Conteúdo de %s:\n%s' % (arg, texto)
        estado_repl['anexo_nome'] = arg
        print(cor('32', 'Página lida e anexada ao próximo pedido (%d caracteres).' % len(texto)))
        return True, projeto, destino, False
    if cmd == '/anexar':
        if arg.lower() == 'limpar':
            estado_repl['anexo'] = ''
            estado_repl['anexo_nome'] = ''
            print(cor('32', 'Material anexado removido.'))
            return True, projeto, destino, False
        if not arg:
            print('Anexo atual: %s' % (estado_repl['anexo_nome'] or 'nenhum'))
            print(cor('2', 'Uso: /anexar <arquivo.txt|.md> ou /anexar limpar'))
            return True, projeto, destino, False
        caminho = Path(arg)
        try:
            texto = recursos.ler_arquivo_local(arg, raiz=caminho.resolve().parent, limite=MAX_MATERIAL)
        except (OSError, ValueError) as erro:
            print(cor('31', 'Não foi possível ler %s: %s' % (caminho, erro)))
            return True, projeto, destino, False
        estado_repl['anexo'] = texto
        estado_repl['anexo_nome'] = caminho.name
        print(cor('32', 'Material anexado: %s (%d caracteres).' % (caminho.name, len(texto))))
        return True, projeto, destino, False
    if cmd == '/limpar':
        historico.clear()
        salvar_sessao(destino, historico)
        print(cor('32', 'Histórico da conversa limpo.'))
        return True, projeto, destino, False
    if cmd == '/desfazer':
        if not pilha_desfazer:
            print(cor('33', 'Nada para desfazer.'))
            return True, projeto, destino, False
        projeto = Projeto(pilha_desfazer.pop())
        if projeto.resumo()['slides']:
            gravar(projeto, destino)
        else:
            print(cor('32', 'Última alteração desfeita.'))
        return True, projeto, destino, False
    if cmd == '/recarregar':
        if not destino.exists():
            print(cor('33', 'O arquivo %s ainda não existe em disco.' % destino))
            return True, projeto, destino, False
        try:
            projeto = Projeto(destino.read_text(encoding='utf-8'))
            print(cor('32', 'Apresentação recarregada de %s (%d slide(s)).' % (destino, len(projeto.resumo()['slides']))))
        except (OSError, ValueError) as erro:
            print(cor('31', 'Não foi possível recarregar %s: %s' % (destino, erro)))
        return True, projeto, destino, False
    if cmd == '/abrir':
        url = arg or os.environ.get('NUWELL_URL') or 'http://127.0.0.1:5190'
        ok = webbrowser.open(url)
        print(cor('32' if ok else '33', 'Abrindo %s no navegador.' % url if ok else 'Abra %s no navegador.' % url))
        return True, projeto, destino, False
    if cmd == '/salvar':
        alvo = Path(arg) if arg else destino
        destino = alvo
        gravar(projeto, destino)
        return True, projeto, destino, False
    if cmd == '/exportar':
        fmt, _, alvo_str = arg.partition(' ')
        fmt = fmt.lower().strip()
        if fmt == 'md':
            alvo = Path(alvo_str.strip()) if alvo_str.strip() else destino.with_suffix('.md')
            exportar_markdown(projeto, alvo)
            print(cor('32', 'Exportado para %s.' % alvo))
        elif fmt == 'ndjson':
            alvo = Path(alvo_str.strip()) if alvo_str.strip() else destino
            gravar(projeto, alvo)
        elif fmt in ('pdf', 'html'):
            print(cor('33', 'Para exportar em %s com layout fiel, abra %s no editor do Nuwell e use Arquivo → Exportar.' % (fmt.upper(), destino)))
        else:
            print(cor('33', 'Uso: /exportar md|ndjson|pdf|html [arquivo]'))
        return True, projeto, destino, False
    if cmd == '/provedor':
        if not arg:
            print('Provedor atual: %s (opções: local, openrouter, deepseek)' % cor('1', estado_repl['provedor']))
            return True, projeto, destino, False
        trocar_provedor_cli(arg, cliente, estado_repl)
        return True, projeto, destino, False
    if cmd == '/modelo':
        if arg and arg.lower() in ('barato', 'baratos', 'gratis', 'grátis', 'free', 'listar'):
            filtro = arg.lower() if arg.lower() != 'listar' else ''
            listar_modelos_formatado(cliente, args, estado_repl, filtro=filtro, ordenar_preco=True)
            return True, projeto, destino, False
        if arg and not arg.lower().startswith('buscar '):
            args.modelo = arg
            print(cor('32', 'Modelo alterado para %s.' % args.modelo))
            return True, projeto, destino, False
        filtro = arg[7:].strip().lower() if arg.lower().startswith('buscar ') else ''
        listar_modelos_formatado(cliente, args, estado_repl, filtro=filtro)
        return True, projeto, destino, False
    if cmd == '/pdf':
        if not arg:
            print(cor('33', 'Uso: /pdf <caminho-do-arquivo.pdf>'))
            return True, projeto, destino, False
        caminho = Path(arg)
        try:
            dados = caminho.read_bytes()
        except OSError as erro:
            print(cor('31', 'Não foi possível abrir %s: %s' % (caminho, erro)))
            return True, projeto, destino, False
        pilha_desfazer.append(projeto.ndjson())
        estado = pdfaula.executar(
            projeto, dados, 'Converta em slides.', args.modelo,
            Tela(False, 'Convertendo %s no modo %s.' % (caminho.name, args.modo_pdf)),
            Cancelamento(), cliente, modo_pdf=args.modo_pdf, paginas=args.paginas,
        )
        if estado == 'concluido' and projeto.resumo()['slides']:
            gravar(projeto, destino, guardar=destino != args.arquivo)
        return True, projeto, destino, False
    if cmd.startswith('/'):
        print(cor('33', 'Comando desconhecido: %s. Digite /ajuda para ver os comandos.' % cmd))
        return True, projeto, destino, False
    return False, projeto, destino, False


def main(argv=None):
    p = argparse.ArgumentParser(prog='python3 -m harness', description='Monta aulas do Nuwell com um modelo de IA.')
    p.add_argument('pedido', nargs='?', help='O que criar. Sem ele, abre uma conversa no terminal.')
    p.add_argument('--modelo', default='qwen3:8b')
    p.add_argument('--arquivo', type=Path, help='Continua a partir de um deck.ndjson existente e grava nele.')
    p.add_argument('-o', '--saida', type=Path, help='Onde gravar a aula nova (padrão: aula.ndjson).')
    p.add_argument('--substituir', action='store_true', help='Permite gravar por cima de um arquivo de saída existente.')
    p.add_argument('--sem-pensar', action='store_true', help='Mais rápido, porém erra mais.')
    p.add_argument('--ver-pensamento', action='store_true')
    p.add_argument('--temperatura', type=float, default=0.5)
    p.add_argument('--contexto', type=int, default=8192)
    p.add_argument('--max-voltas', type=int, default=MAX_VOLTAS)
    p.add_argument('--listar-modelos', action='store_true')
    p.add_argument('--pdf', type=Path, help='Converte este PDF de slides em aula.')
    p.add_argument('--modo-pdf', choices=pdfaula.MODOS, default='fiel', help='fiel: como o professor montou; melhorado: reorganiza.')
    p.add_argument('--provedor', choices=('local', 'openrouter', 'deepseek'),
                   help='Com --pdf, usa este provedor só nesta execução.')
    p.add_argument('--paginas', type=faixas, help='Com --pdf, converte só estas páginas. Ex.: 3,8-10')
    args = p.parse_args(argv)
    # O PDF usa sempre o provedor configurado no site; nos demais comandos respeita OLLAMA_URL se definido.
    if args.pdf:
        cliente = Conexao(cliente=Cliente())
        if args.provedor:
            cliente.usar(args.provedor)
        provedor = cliente.provedor
    else:
        cliente, provedor = criar_cliente()
    try:
        if args.listar_modelos:
            for modelo in cliente.modelos():
                print(modelo['nome'])
            return 0
        if not args.pdf:  # o PDF só usa o modelo em página escaneada
            cliente.versao()
    except ErroOllama as erro:
        print(erro, file=sys.stderr)
        return 1

    destino = args.saida or args.arquivo or Path('aula.ndjson')
    # Conferir antes de gerar: não perder minutos de trabalho por causa de um arquivo que já existe.
    if destino.exists() and destino != args.arquivo and not args.substituir:
        print('O arquivo %s já existe. Use outro em --saida, --arquivo para continuar nele ou --substituir.' % destino, file=sys.stderr)
        return 1
    try:
        projeto = Projeto(args.arquivo.read_text(encoding='utf-8')) if args.arquivo else Projeto()
    except (OSError, ValueError) as erro:
        print('Não foi possível abrir %s: %s' % (args.arquivo, erro), file=sys.stderr)
        return 1

    if args.pdf:
        try:
            dados = args.pdf.read_bytes()
        except OSError as erro:
            print('Não foi possível abrir %s: %s' % (args.pdf, erro), file=sys.stderr)
            return 1
        estado = pdfaula.executar(projeto, dados, args.pedido or 'Converta em slides.', args.modelo, Tela(False,
                                  'Convertendo o PDF no modo %s; o modelo %s só lê página escaneada ou com fórmulas.' % (args.modo_pdf, args.modelo)),
                                  Cancelamento(), cliente, modo_pdf=args.modo_pdf, paginas=args.paginas)
        if projeto.resumo()['slides']:
            gravar(projeto, destino, guardar=destino != args.arquivo)
        return 0 if estado == 'concluido' else 1
    if args.pedido:
        estado, _ = rodar(projeto, args.pedido, args, cliente)
        if projeto.resumo()['slides']:
            gravar(projeto, destino)
        return {'concluido': 0, 'cancelado': 130}.get(estado, 1)

    configurar_readline()
    historico = carregar_sessao(destino)
    pilha_desfazer = []
    backup = destino.with_name(destino.stem + '.anterior' + destino.suffix)
    if backup.exists():
        try:
            pilha_desfazer.append(backup.read_text(encoding='utf-8'))
        except OSError:
            pass
    estado_repl = {'provedor': provedor, 'todos': False, 'anexo': '', 'anexo_nome': ''}
    print(cor('1', 'Nuwell CLI') + ' · provedor: %s · modelo: %s · saída: %s' % (provedor, args.modelo, destino))
    if historico:
        print(cor('2', 'Sessão retomada (%d turno(s) anterior(es)). Use /limpar para recomeçar.' % len(historico)))
    print(cor('2', 'Digite um pedido ou /ajuda para ver os comandos. Para sair: /sair (ou Ctrl+D).'))
    while True:
        try:
            pedido = ler_entrada(prompt_repl(projeto, args, estado_repl))
        except (EOFError, KeyboardInterrupt):
            print()
            return 0
        if not pedido:
            continue
        if pedido.lower() == 'sair':
            return 0
        tratado, projeto, destino, sair = tratar_comando_slash(
            pedido, projeto, destino, args, cliente, historico, pilha_desfazer, estado_repl,
        )
        if sair:
            return 0
        if tratado:
            continue
        if configurar_por_pedido(pedido, args, cliente, estado_repl):
            continue
        envio = pedido
        if estado_repl['anexo']:
            envio += '\n\nBaseie o conteúdo neste material de apoio:\n"""\n%s\n"""' % estado_repl['anexo']
        snapshot_antes = projeto.ndjson()
        resumo_antes = projeto.resumo()
        estado, resposta = rodar(projeto, envio, args, cliente, historico=historico, todos=estado_repl['todos'])
        resumo_depois = projeto.resumo()
        if projeto.ndjson() != snapshot_antes:
            pilha_desfazer.append(snapshot_antes)
            resumir_mudancas(resumo_antes, resumo_depois)
        if estado == 'concluido' and resposta:
            historico.append({'pergunta': pedido, 'resposta': resposta})
            del historico[:-MAX_HISTORICO_CONVERSA]
            salvar_sessao(destino, historico)
        if resumo_depois['slides']:
            gravar(projeto, destino, guardar=destino.exists())


if __name__ == '__main__':
    sys.exit(main())
