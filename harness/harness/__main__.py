"""Modo de terminal: python3 -m harness "Crie uma aula sobre busca em largura"."""
import argparse
import os
import sys
import threading
import time
from pathlib import Path

from .agente import MAX_VOLTAS, executar
from . import pdfaula
from .blocos import Projeto
from .ollama import Cancelamento, Cliente, ErroOllama

CORES = sys.stdout.isatty() and 'NO_COLOR' not in os.environ


def cor(codigo, texto):
    return '\033[%sm%s\033[0m' % (codigo, texto) if CORES else texto


def limpo(texto):
    """O texto vem do modelo: caracteres de controle poderiam comandar o terminal."""
    return ''.join(c for c in str(texto) if c in '\n\t' or c.isprintable())


class Tela:
    """Imprime os eventos do agente conforme chegam."""

    def __init__(self, mostrar_pensamento, abertura=''):
        self.abertura = abertura
        self.mostrar_pensamento = mostrar_pensamento
        self.trecho = None  # 'pensando' ou 'resposta' enquanto o texto chega aos pedaços
        self.inicio = time.monotonic()

    def linha(self, texto=''):
        if self.trecho:
            print()
            self.trecho = None
        print(texto, flush=True)

    def __call__(self, tipo, **campos):
        if tipo == 'inicio':
            self.linha((self.abertura or 'Modelo %s.' % campos['modelo']) + ' Aperte Ctrl+C para cancelar.')
        elif tipo in ('pensando', 'resposta'):
            if self.trecho != tipo:
                self.linha(cor('2', 'O modelo está pensando…') if tipo == 'pensando' else '')
                self.trecho = tipo
                if tipo == 'pensando' and not self.mostrar_pensamento:
                    return
            if tipo == 'resposta':
                print(limpo(campos['texto']), end='', flush=True)
            elif self.mostrar_pensamento:
                print(cor('2', limpo(campos['texto'])), end='', flush=True)
        elif tipo == 'ferramenta':
            args = ', '.join('%s=%s' % (k, v) for k, v in campos['args'].items())
            self.linha('[%4.0fs] %s %s' % (time.monotonic() - self.inicio, limpo(campos['nome']), cor('2', limpo(args)[:100])))
        elif tipo == 'resultado' and not campos['ok']:
            self.linha(cor('31', '        ' + limpo(campos['texto'])[:300]))
        elif tipo == 'fim':
            self.linha(cor('32' if campos['estado'] == 'concluido' else '33', limpo(campos['mensagem'])))


def rodar(projeto, pedido, args, cliente):
    """Roda em outra thread para o Ctrl+C só precisar sinalizar o cancelamento."""
    cancelamento = Cancelamento()
    fim = {}
    tela = Tela(args.ver_pensamento)
    trabalho = threading.Thread(daemon=True, target=lambda: fim.update(estado=executar(
        projeto, pedido, args.modelo, tela, cancelamento, cliente, pensar=not args.sem_pensar,
        temperatura=args.temperatura, contexto=args.contexto, max_voltas=args.max_voltas)))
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


def main(argv=None):
    p = argparse.ArgumentParser(prog='python3 -m harness', description='Monta aulas do Nuwell com um modelo do Ollama.')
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
    p.add_argument('--paginas', type=faixas, help='Com --pdf, converte só estas páginas. Ex.: 3,8-10')
    args = p.parse_args(argv)
    cliente = Cliente()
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
                                  'Convertendo o PDF no modo %s, sem modelo de IA (só página escaneada usa um).' % args.modo_pdf),
                                  Cancelamento(), cliente, modo_pdf=args.modo_pdf, paginas=args.paginas)
        if projeto.resumo()['slides']:
            gravar(projeto, destino, guardar=destino != args.arquivo)
        return 0 if estado == 'concluido' else 1
    if args.pedido:
        estado = rodar(projeto, args.pedido, args, cliente)
        if projeto.resumo()['slides']:
            gravar(projeto, destino)
        return {'concluido': 0, 'cancelado': 130}.get(estado, 1)

    print('Escreva o pedido e aperte Enter. Para sair, escreva "sair".')
    while True:
        try:
            pedido = input('\n> ').strip()
        except (EOFError, KeyboardInterrupt):
            print()
            return 0
        if pedido.lower() == 'sair':
            return 0
        if pedido:
            rodar(projeto, pedido, args, cliente)
            if projeto.resumo()['slides']:
                gravar(projeto, destino)


if __name__ == '__main__':
    sys.exit(main())
