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
from . import consultas, pdfaula, plano as mod_plano, recursos, verificador
from .cli_config import configurar_por_pedido as _configurar_por_pedido, responder_sobre_arquivo
from .cli_tela import CORES, Spinner, Tela, cor, formatar_markdown_linha, limpo
from .conexao import Conexao
from .blocos import Projeto
from .memoria import MemoriaSessao
from .ollama import Cancelamento, Cliente, ErroOllama, sem_ferramentas
from .tarefas import _simples

from .cli_entrada import ARGUMENTOS, COMANDOS_SLASH, HISTORICO, MAX_HISTORICO_CLI, criar_leitor

MAX_HISTORICO_CONVERSA = 12
MAX_MATERIAL = 5000


def configurar_readline():
    """Habilita setas ↑/↓, edição de linha e autocomplete dos comandos slash."""
    try:
        import readline
    except ImportError:
        return
    arquivo = HISTORICO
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
            if cmd in ARGUMENTOS:
                opcoes = [arg for arg in ARGUMENTOS[cmd] if arg.startswith(texto)]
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
        itens = dados if isinstance(dados, list) else (dados.get('historico') if isinstance(dados, dict) else None)
        if isinstance(itens, list):
            return [
                {'pergunta': str(x['pergunta']), 'resposta': str(x['resposta'])}
                for x in itens if isinstance(x, dict) and 'pergunta' in x and 'resposta' in x
            ][-MAX_HISTORICO_CONVERSA:]
    except (OSError, ValueError):
        pass
    return []


def carregar_memoria(destino):
    caminho = arquivo_sessao(destino)
    try:
        dados = json.loads(caminho.read_text(encoding='utf-8'))
        if isinstance(dados, dict):
            return MemoriaSessao.de_dict(dados.get('memoria'), destino=destino)
    except (OSError, ValueError):
        pass
    return MemoriaSessao(destino=destino)


def salvar_sessao(destino, historico, memoria=None):
    caminho = arquivo_sessao(destino)
    try:
        caminho.parent.mkdir(parents=True, exist_ok=True)
        payload = (
            {'historico': historico[-MAX_HISTORICO_CONVERSA:], 'memoria': memoria.para_dict()}
            if memoria is not None else historico[-MAX_HISTORICO_CONVERSA:]
        )
        caminho.write_text(json.dumps(payload, ensure_ascii=False, indent=2), encoding='utf-8')
    except OSError:
        pass


def ler_entrada(prompt, leitor=None, tema=''):
    """Lê uma ou mais linhas; barra invertida '\\' no fim continua na próxima linha."""
    linhas = []
    atual = prompt
    while True:
        trecho = leitor(atual, tema) if leitor else input(atual)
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
            dados = bloco.get('d') or bloco.get('data') or {}
            texto = dados.get('titulo') or dados.get('texto') or dados.get('pergunta') or ''
            if isinstance(texto, str) and texto.strip():
                partes.append(texto.strip())
            if isinstance(dados.get('itens'), list):
                for item in dados['itens']:
                    partes.append('- %s' % item)
        partes.append('')
    destino_md.write_text('\n'.join(partes), encoding='utf-8')


def rodar(projeto, pedido, args, cliente, historico=(), todos=False, arquivo_saida=None, memoria=None):
    """Roda em outra thread para o Ctrl+C só precisar sinalizar o cancelamento."""
    cancelamento = Cancelamento()
    fim = {}
    tela = Tela(args.ver_pensamento)
    funcao = executar_em_todos if todos else executar
    trabalho = threading.Thread(daemon=True, target=lambda: fim.update(estado=funcao(
        projeto, pedido, args.modelo, tela, cancelamento, cliente, pensar=not args.sem_pensar,
        temperatura=args.temperatura, contexto=args.contexto, max_voltas=args.max_voltas,
        historico=historico, arquivo_saida=arquivo_saida, memoria=memoria,
        material=getattr(args, 'material', False))))
    trabalho.start()
    while trabalho.is_alive():
        try:
            trabalho.join(0.2)
        except KeyboardInterrupt:
            cancelamento.cancelar()
    return fim.get('estado', 'erro'), ''.join(tela.resposta).strip()


def rodar_plano(projeto, pedido, args, cliente, arquivo_saida=None, memoria=None, retomar=False):
    """Planeja e executa a aula em fatias (1 slide por vez com verificação e rollback)."""
    cancelamento = Cancelamento()
    tela = Tela(args.ver_pensamento)
    fim = {'estado': 'erro'}

    def _executar():
        try:
            if retomar:
                roteiro = mod_plano.plano_da_memoria(memoria)
                if not roteiro:
                    tela.linha(cor('33', 'Não há plano salvo para continuar. Use "/plano <tema>".'))
                    fim['estado'] = 'erro'
                    return
                tela.linha(cor('2', 'Retomando etapas pendentes do plano…'))
            else:
                tela.linha(cor('2', 'Planejando o roteiro da aula…'))
                roteiro = mod_plano.planejar(cliente, cancelamento, args.modelo, pedido, projeto=projeto)
            fim['estado'] = mod_plano.executar_plano(
                projeto, roteiro, args.modelo, tela, cancelamento, cliente,
                pensar=not args.sem_pensar, temperatura=args.temperatura,
                contexto=args.contexto, max_voltas=min(args.max_voltas, 12),
                memoria=memoria, arquivo_saida=arquivo_saida, somente_pendentes=retomar,
            )
        except (ErroOllama, ValueError) as erro:
            tela.linha(cor('31', str(erro)))
            fim['estado'] = 'erro'

    trabalho = threading.Thread(daemon=True, target=_executar)
    trabalho.start()
    while trabalho.is_alive():
        try:
            trabalho.join(0.2)
        except KeyboardInterrupt:
            cancelamento.cancelar()
    return fim.get('estado', 'erro')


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
    caminho = destino.resolve()
    caminho.parent.mkdir(parents=True, exist_ok=True)
    if guardar and caminho.exists():
        anterior = caminho.with_name(caminho.stem + '.anterior' + caminho.suffix)
        os.replace(caminho, anterior)
        print('\nO arquivo que já existia foi guardado em %s' % anterior)
    temporario = caminho.with_name('.' + caminho.name + '.tmp')
    temporario.write_text(projeto.ndjson(), encoding='utf-8')
    os.replace(temporario, caminho)
    resumo = projeto.resumo()
    print('\nAula "%s", salva em %s' % (limpo(resumo['titulo']), caminho))
    for numero, slide in enumerate(resumo['slides'], 1):
        print('  %d. %s: %s' % (numero, limpo(slide['categoria'] or 'sem categoria'), ', '.join(b['tipo'] for b in slide['blocos'])))
    print(cor('33', 'Revise o conteúdo antes de usar em aula: o modelo pode errar, inclusive a resposta de um quiz.'))


def mostrar_ajuda():
    print(cor('1', 'Comandos disponíveis:'))
    ajudas = [
        ('/ajuda', 'Mostra esta lista de comandos.'),
        ('/status', 'Mostra arquivo, provedor, modelo, slides e anexos.'),
        ('/modelo [nº|nome|buscar X]', 'Mostra/filtra os modelos ou troca o modelo ativo.'),
        ('/provedor [nome]', 'Mostra ou troca o provedor (local, openrouter, deepseek).'),
        ('/slide <N|todos>', 'Define o slide alvo ou ativa modo "todos os slides".'),
        ('/slides', 'Lista os slides atuais da apresentação.'),
        ('/verificar', 'Roda a verificação simbólica (erros e avisos) sem usar o modelo.'),
        ('/memoria', 'Mostra a memória simbólica da sessão (arquivo, regras, falhas e plano).'),
        ('/regra [texto|remover X]', 'Lista, adiciona ou remove regras persistentes para toda a aula.'),
        ('/plano <tema|continuar>', 'Planeja e monta um slide por vez (ou retoma etapas pendentes).'),
        ('/checkpoint [nome]', 'Salva ou lista pontos de restauração nomeados da aula.'),
        ('/voltar <nome>', 'Restaura a apresentação para um checkpoint salvo.'),
        ('/testar <pedido>', 'Roda um pedido em rascunho isolado (sem salvar) para revisão.'),
        ('/aplicar', 'Aplica o rascunho criado por /testar e grava no arquivo.'),
        ('/descartar', 'Descarta o rascunho pendente sem alterar a apresentação.'),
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
    exibidos = modelos[:limite]
    estado_repl['ultimos_modelos'] = [m['nome'] for m in exibidos]
    for i, m in enumerate(exibidos, 1):
        nome = m['nome']
        marca = cor('32', ' (ativo)') if nome == args.modelo else ''
        preco = formatar_preco_modelo(m)
        info_preco = cor('2', '  %s' % preco) if preco else ''
        print('  %2d. %s%s%s' % (i, nome, info_preco, marca))
    restante = len(modelos) - limite
    if restante > 0:
        print(cor('2', '  … (+%d outro(s)). Use "/modelo buscar <termo>" ou "/modelo baratos".' % restante))
    print(cor('2', 'Use "/modelo <número>" ou "/modelo <nome>" para ativar.'))


def selecionar_modelo_cli(arg, args, cliente, estado_repl):
    """Ativa um modelo pelo número da última listagem ou pelo nome, validando quando possível."""
    num = arg.rstrip('.')
    if num.isdigit():
        lista = list(estado_repl.get('ultimos_modelos') or [])
        if not lista and cliente is not None:
            try:
                lista = [m['nome'] for m in cliente.modelos()]
            except ErroOllama as erro:
                print(cor('31', str(erro)))
                return False
        indice = int(num)
        if not (1 <= indice <= len(lista)):
            print(cor('33', 'Número de modelo inválido (%s). Use "/modelo" para listar os modelos disponíveis.' % arg))
            return False
        escolhido = lista[indice - 1]
    else:
        escolhido = arg
    if cliente is not None and estado_repl.get('provedor') == 'local' and hasattr(cliente, 'capacidades'):
        try:
            capacidades = cliente.capacidades(escolhido)
        except ErroOllama as erro:
            print(cor('31', str(erro)))
            return False
        if capacidades and 'tools' not in capacidades:
            print(cor('33', sem_ferramentas(escolhido)))
            return False
    args.modelo = escolhido
    print(cor('32', 'Modelo alterado para %s.' % args.modelo))
    return True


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
        estado_repl['ultimos_modelos'] = []
        print(cor('32', 'Provedor alterado para %s (%d modelo(s)).' % (cliente.provedor, len(modelos))))
        return True
    except ErroOllama as erro:
        print(cor('31', str(erro)))
        if alvo == 'local':
            print('Verifique se o Ollama está ligado (ollama serve).')
        return False


def _sincronizar_memoria(memoria, args, cliente, destino, pilha_desfazer, estado_repl):
    memoria.atualizar_ambiente(
        provedor=estado_repl['provedor'],
        modelo=args.modelo,
        temperatura=args.temperatura,
        contexto=args.contexto,
        max_voltas=args.max_voltas,
        pensar=not args.sem_pensar,
        modo_pdf=args.modo_pdf,
        modo_todos=estado_repl['todos'],
        anexo_nome=estado_repl['anexo_nome'],
        passos_desfazer=len(pilha_desfazer),
        url_editor=os.environ.get('NUWELL_URL') or 'http://127.0.0.1:5190',
        url_ollama=getattr(cliente, 'url', ''),
        raiz_projetos=str(Path(__file__).resolve().parents[2]),
        arquivo_sessao=str(arquivo_sessao(destino)),
        modo_cli=True,
    )


def _tratar_consulta_cli(pedido, projeto, args, cliente, pilha_desfazer, estado_repl):
    """Atende perguntas naturais que precisam de ações vivas da CLI (listar modelos, diff)."""
    f = _simples(pedido).strip()
    if re.search(r'\b(quais|que)\s+modelos?\s+(?:eu\s+)?(?:tenho|existem|ha|estao|disponive\w*|instalad\w*)', f):
        listar_modelos_formatado(cliente, args, estado_repl)
        return True
    if re.search(r'\b(mostr[ae]|ver|exib[ae])\s+(?:o\s+)?diff\b|\bo\s+que\s+mudou\s+(?:desde\s+o\s+backup|em\s+relacao\s+a\s+versao\s+anterior)', f):
        mostrar_diff(pilha_desfazer[-1] if pilha_desfazer else None, projeto.ndjson())
        return True
    return False


def configurar_por_pedido(pedido, args, cliente, estado_repl):
    return _configurar_por_pedido(
        pedido, args, cliente, estado_repl,
        trocar_provedor_cli, listar_modelos_formatado, selecionar_modelo_cli,
    )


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
        caminho = destino.resolve()
        estado_arq = 'salvo' if caminho.exists() else 'ainda não salvo'
        print('Arquivo:  %s (%s)' % (caminho, estado_arq))
        print('Provedor: %s' % estado_repl['provedor'])
        print('Modelo:   %s' % args.modelo)
        print('Slides:   %d (alvo: %s)' % (len(slides), 'todos' if estado_repl['todos'] else (projeto.numero_atual() if slides else '-')))
        print('Desfazer: %d passo(s)' % len(pilha_desfazer))
        print('Anexo:    %s' % (estado_repl['anexo_nome'] or 'nenhum'))
        return True, projeto, destino, False
    if cmd == '/slides':
        resumir_slides(projeto)
        return True, projeto, destino, False
    if cmd == '/verificar':
        diag = verificador.verificar(projeto)
        print(verificador.formatar_relatorio(diag))
        return True, projeto, destino, False
    if cmd == '/memoria':
        memoria = estado_repl.get('memoria') or MemoriaSessao(destino=destino, provedor=estado_repl['provedor'], modelo=args.modelo)
        memoria.atualizar_ambiente(provedor=estado_repl['provedor'], modelo=args.modelo)
        print(memoria.formatar_estado(projeto))
        return True, projeto, destino, False
    if cmd == '/regra':
        memoria = estado_repl.get('memoria')
        if memoria is None:
            memoria = estado_repl['memoria'] = MemoriaSessao(destino=destino, provedor=estado_repl['provedor'], modelo=args.modelo)
        if not arg or arg.lower() == 'listar':
            print(memoria.responder('quais regras estão ativas?'))
            return True, projeto, destino, False
        if arg.lower().startswith('remover '):
            alvo = arg[8:].strip()
            rem = memoria.remover_regra(alvo)
            print(cor('32', 'Regra removida: "%s".' % rem) if rem else cor('33', 'Regra "%s" não encontrada.' % alvo))
            salvar_sessao(destino, historico, memoria)
            return True, projeto, destino, False
        salva = memoria.adicionar_regra(arg)
        if salva:
            print(cor('32', 'Regra guardada (%d ativa(s)): "%s".' % (len(memoria.regras), salva)))
            salvar_sessao(destino, historico, memoria)
        return True, projeto, destino, False
    if cmd == '/checkpoint':
        memoria = estado_repl.get('memoria')
        if memoria is None:
            memoria = estado_repl['memoria'] = MemoriaSessao(destino=destino, provedor=estado_repl['provedor'], modelo=args.modelo)
        if not arg or arg.lower() == 'listar':
            print(memoria.listar_checkpoints())
            return True, projeto, destino, False
        item = memoria.salvar_checkpoint(arg, projeto.ndjson(), len(projeto.resumo()['slides']))
        salvar_sessao(destino, historico, memoria)
        print(cor('32', 'Checkpoint "%s" salvo (%d slide(s)). Use "/voltar %s" para restaurar.' % (
            item['nome'], item['slides'], item['nome'])))
        return True, projeto, destino, False
    if cmd == '/voltar':
        memoria = estado_repl.get('memoria')
        if not arg:
            print(cor('33', 'Uso: /voltar <nome-do-checkpoint>'))
            if memoria is not None:
                print(memoria.listar_checkpoints())
            return True, projeto, destino, False
        item = memoria.obter_checkpoint(arg) if memoria is not None else None
        if not item:
            print(cor('33', 'Checkpoint "%s" não encontrado.' % arg))
            return True, projeto, destino, False
        pilha_desfazer.append(projeto.ndjson())
        projeto = Projeto(item['ndjson'])
        if projeto.resumo()['slides']:
            gravar(projeto, destino, guardar=destino.exists())
            memoria.definir_arquivo(destino, salvo=True)
        print(cor('32', 'Apresentação restaurada para o checkpoint "%s" (%d slide(s)).' % (
            item['nome'], len(projeto.resumo()['slides']))))
        return True, projeto, destino, False
    if cmd == '/testar':
        if not arg:
            print(cor('33', 'Uso: /testar <pedido para simular sem salvar>'))
            return True, projeto, destino, False
        memoria = estado_repl.get('memoria')
        rascunho = Projeto(projeto.ndjson())
        resumo_antes = projeto.resumo()
        estado, _ = rodar(
            rascunho, arg, args, cliente,
            historico=historico, todos=estado_repl['todos'],
            arquivo_saida=str(destino.resolve()), memoria=memoria,
        )
        if rascunho.ndjson() == projeto.ndjson():
            print(cor('2', 'Simulação concluída (%s): nenhuma alteração na apresentação.' % estado))
            return True, projeto, destino, False
        estado_repl['rascunho'] = {'ndjson': rascunho.ndjson(), 'pedido': arg}
        resumir_mudancas(resumo_antes, rascunho.resumo())
        mostrar_diff(projeto.ndjson(), rascunho.ndjson())
        diag = verificador.verificar(rascunho)
        print(verificador.formatar_relatorio(diag))
        print(cor('33', 'Modo rascunho: nada foi salvo ainda. Use "/aplicar" para confirmar ou "/descartar" para cancelar.'))
        return True, projeto, destino, False
    if cmd == '/aplicar':
        rasc = estado_repl.get('rascunho')
        if not rasc:
            print(cor('33', 'Não há nenhum rascunho pendente. Use "/testar <pedido>" primeiro.'))
            return True, projeto, destino, False
        pilha_desfazer.append(projeto.ndjson())
        projeto = Projeto(rasc['ndjson'])
        estado_repl['rascunho'] = None
        if projeto.resumo()['slides']:
            gravar(projeto, destino, guardar=destino.exists())
            memoria = estado_repl.get('memoria')
            if memoria is not None:
                memoria.definir_arquivo(destino, salvo=True)
                salvar_sessao(destino, historico, memoria)
        print(cor('32', 'Rascunho aplicado à apresentação.'))
        return True, projeto, destino, False
    if cmd == '/descartar':
        if not estado_repl.get('rascunho'):
            print(cor('33', 'Não há nenhum rascunho pendente para descartar.'))
            return True, projeto, destino, False
        estado_repl['rascunho'] = None
        print(cor('32', 'Rascunho descartado. A apresentação permanece intacta.'))
        return True, projeto, destino, False
    if cmd == '/plano':
        if not arg:
            memoria = estado_repl.get('memoria')
            if memoria and memoria.plano:
                print(memoria.responder('qual o plano?'))
            else:
                print(cor('33', 'Uso: /plano <tema ou objetivo da aula> ou /plano continuar'))
            return True, projeto, destino, False
        retomar = arg.lower() in ('continuar', 'retomar')
        snapshot_antes = projeto.ndjson()
        resumo_antes = projeto.resumo()
        memoria = estado_repl.get('memoria')
        rodar_plano(projeto, arg, args, cliente, arquivo_saida=str(destino.resolve()), memoria=memoria, retomar=retomar)
        resumo_depois = projeto.resumo()
        if projeto.ndjson() != snapshot_antes:
            pilha_desfazer.append(snapshot_antes)
            resumir_mudancas(resumo_antes, resumo_depois)
            if resumo_depois['slides']:
                gravar(projeto, destino, guardar=destino.exists())
                if memoria is not None:
                    memoria.definir_arquivo(destino, salvo=True)
        if memoria is not None:
            salvar_sessao(destino, historico, memoria)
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
            print(cor('2', 'Buscando na web por “%s”…' % limpo(arg)), flush=True)
            resultados = recursos.buscar_na_web(arg, avisar=lambda msg: print(cor('33', msg), flush=True))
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
        print(cor('32', 'Resumo anexado ao próximo pedido. Digite agora o que deseja criar.'))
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
        raiz_anexo = caminho.resolve().parent if caminho.is_absolute() else Path.cwd().resolve()
        try:
            texto = recursos.ler_arquivo_local(arg, raiz=raiz_anexo, limite=MAX_MATERIAL)
        except (OSError, ValueError) as erro:
            print(cor('31', 'Não foi possível ler %s: %s' % (caminho, erro)))
            return True, projeto, destino, False
        estado_repl['anexo'] = texto
        estado_repl['anexo_nome'] = caminho.name
        print(cor('32', 'Material anexado: %s (%d caracteres).' % (caminho.name, len(texto))))
        return True, projeto, destino, False
    if cmd == '/limpar':
        historico.clear()
        memoria = estado_repl.get('memoria')
        if memoria is not None:
            memoria.limpar()
        salvar_sessao(destino, historico, memoria)
        print(cor('32', 'Histórico e memória da conversa limpos.'))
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
        caminho = destino.resolve()
        if not caminho.exists():
            print(cor('33', 'O arquivo %s ainda não existe em disco.' % caminho))
            return True, projeto, destino, False
        try:
            projeto = Projeto(caminho.read_text(encoding='utf-8'))
            print(cor('32', 'Apresentação recarregada de %s (%d slide(s)).' % (caminho, len(projeto.resumo()['slides']))))
        except (OSError, ValueError) as erro:
            print(cor('31', 'Não foi possível recarregar %s: %s' % (caminho, erro)))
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
        memoria = estado_repl.get('memoria')
        if memoria is not None:
            memoria.definir_arquivo(destino, salvo=True)
            salvar_sessao(destino, historico, memoria)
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
            selecionar_modelo_cli(arg, args, cliente, estado_repl)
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
    p.add_argument('--material', action='store_true', help='Escreve também o Material do aluno (notas de estudo, exercícios resolvidos e propostos). Sem isto, só slides, a menos que o pedido peça material explicitamente.')
    p.add_argument('--listar-modelos', action='store_true')
    p.add_argument('--pdf', type=Path, help='Converte este PDF de slides em aula.')
    p.add_argument('--modo-pdf', choices=pdfaula.MODOS, default='fiel', help='fiel: como o professor montou; melhorado: reorganiza; aula: reescreve em cartões; guiada: uma ideia por tela, com deduções passo a passo.')
    p.add_argument('--provedor', choices=('local', 'openrouter', 'deepseek', 'claude', 'agy', 'codex'),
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
        antes = projeto.ndjson()
        estado, _ = rodar(projeto, args.pedido, args, cliente, arquivo_saida=str(destino.resolve()))
        if projeto.resumo()['slides'] and (projeto.ndjson() != antes or not destino.exists()):
            gravar(projeto, destino)
        return {'concluido': 0, 'cancelado': 130}.get(estado, 1)

    leitor = criar_leitor()
    if leitor is None and sys.stdin.isatty():
        configurar_readline()
    historico = carregar_sessao(destino)
    memoria = carregar_memoria(destino)
    memoria.definir_arquivo(destino)
    pilha_desfazer = []
    backup = destino.with_name(destino.stem + '.anterior' + destino.suffix)
    if backup.exists():
        try:
            pilha_desfazer.append(backup.read_text(encoding='utf-8'))
        except OSError:
            pass
    estado_repl = {
        'provedor': provedor, 'todos': False, 'anexo': '', 'anexo_nome': '',
        'ultimos_modelos': [], 'memoria': memoria, 'rascunho': None,
    }
    _sincronizar_memoria(memoria, args, cliente, destino, pilha_desfazer, estado_repl)
    print(cor('1', 'Nuwell CLI') + ' · provedor: %s · modelo: %s · saída: %s' % (provedor, args.modelo, destino.resolve()))
    if historico:
        print(cor('2', 'Sessão retomada (%d turno(s) anterior(es)). Use /limpar para recomeçar.' % len(historico)))
    print(cor('2', 'Digite um pedido ou /ajuda para ver os comandos. Para sair: /sair (ou Ctrl+D).'))
    if leitor:
        print(cor('2', 'Tab aceita a sugestão em cinza. Enter envia o pedido.'))
    while True:
        try:
            tema = projeto.cabecalho.get('t', '') if projeto.slides else ''
            prompt = prompt_repl(projeto, args, estado_repl)
            pedido = ler_entrada(prompt, leitor, tema) if leitor else ler_entrada(prompt)
        except (EOFError, KeyboardInterrupt):
            print()
            return 0
        if not pedido:
            continue
        if pedido.lower() == 'sair':
            return 0
        _sincronizar_memoria(memoria, args, cliente, destino, pilha_desfazer, estado_repl)
        tratado, projeto, destino, sair = tratar_comando_slash(
            pedido, projeto, destino, args, cliente, historico, pilha_desfazer, estado_repl,
        )
        _sincronizar_memoria(memoria, args, cliente, destino, pilha_desfazer, estado_repl)
        if sair:
            return 0
        if tratado:
            continue
        if configurar_por_pedido(pedido, args, cliente, estado_repl):
            _sincronizar_memoria(memoria, args, cliente, destino, pilha_desfazer, estado_repl)
            memoria.registrar_decisao('modelo', args.modelo, origem='config')
            salvar_sessao(destino, historico, memoria)
            continue
        if _tratar_consulta_cli(pedido, projeto, args, cliente, pilha_desfazer, estado_repl):
            continue
        resp_regra = memoria.aplicar_comando_regra(pedido)
        if resp_regra:
            print(cor('32', resp_regra))
            salvar_sessao(destino, historico, memoria)
            continue
        resposta_direta = memoria.responder(pedido, projeto) or consultas.responder(projeto, pedido)
        if resposta_direta:
            print(resposta_direta)
            historico.append({'pergunta': pedido, 'resposta': resposta_direta})
            del historico[:-MAX_HISTORICO_CONVERSA]
            salvar_sessao(destino, historico, memoria)
            continue
        envio = pedido
        if estado_repl['anexo']:
            envio += '\n\nBaseie o conteúdo neste material de apoio:\n"""\n%s\n"""' % estado_repl['anexo']
            estado_repl['anexo'] = ''
            estado_repl['anexo_nome'] = ''
        snapshot_antes = projeto.ndjson()
        resumo_antes = projeto.resumo()
        estado, resposta = rodar(
            projeto, envio, args, cliente,
            historico=historico, todos=estado_repl['todos'],
            arquivo_saida=str(destino.resolve()), memoria=memoria,
        )
        resumo_depois = projeto.resumo()
        mudou = projeto.ndjson() != snapshot_antes
        if mudou:
            pilha_desfazer.append(snapshot_antes)
            resumir_mudancas(resumo_antes, resumo_depois)
        if estado == 'concluido' and resposta:
            historico.append({'pergunta': pedido, 'resposta': resposta})
            del historico[:-MAX_HISTORICO_CONVERSA]
        if mudou and resumo_depois['slides']:
            gravar(projeto, destino, guardar=destino.exists())
            memoria.definir_arquivo(destino, salvo=True)
        salvar_sessao(destino, historico, memoria)


if __name__ == '__main__':
    sys.exit(main())
