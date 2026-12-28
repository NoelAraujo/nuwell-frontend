"""Avalia modelos reais do Ollama em tarefas como as do editor. Usa a GPU.

    python3 -m testes.avaliar granite4.1:3b [--vezes 2] [--tarefas caixa,quiz] [--pensar]
"""
import argparse
import json
import sys
import threading
import time
import unicodedata
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from harness.agente import executar
from harness.blocos import Projeto
from harness.ollama import Cancelamento, Cliente

ATUAL = ('Você está editando a apresentação "Sistema Solar", aberta no editor. O professor está no slide 1 de 1. '
         'A não ser que o pedido diga outra coisa, faça as mudanças no slide 1: adicione ou altere blocos nele, '
         'sem chamar novo_slide.\n\nPedido do professor: ')
NOVOS = ('Você está editando a apresentação "Sistema Solar", aberta no editor. O professor está no slide 1 de 1. '
         'Crie os slides novos depois dos que já existem, sem apagar nem refazer os atuais.\n\nPedido do professor: ')


def base():
    p = Projeto()
    p.executar('novo_slide', {'categoria': 'planetas'})
    p.executar('adicionar_lista', {'titulo': 'Planetas rochosos', 'itens': ['Mercúrio', 'Vênus', 'Terra', 'Marte']})
    return p


def blocos(p, tipo, slide=None):
    return [b for i, s in enumerate(p.slides) if slide is None or i == slide for b in s['blocos'] if b['T'] == tipo]


def plano(valor):
    return unicodedata.normalize('NFKD', str(valor)).encode('ascii', 'ignore').decode().lower()


def texto(b):
    return plano(json.dumps(b['d'], ensure_ascii=False))


def quiz_certo(p, resposta):
    return any(b['d'].get('modalidade') == 'quiz' and len(b['d'].get('opcoes', [])) >= 3
               and plano(resposta) in plano(b['d']['opcoes'][b['d'].get('indiceCorreto', 0)])
               for b in blocos(p, 'atividade'))


# nome: (pedido, conferência que devolve True quando o resultado é o pedido)
def sequencia_experimental(projeto, _):
    for a, b, c in zip(projeto.slides, projeto.slides[1:], projeto.slides[2:]):
        if [s['d'].get('categoria') for s in (a, b, c)] != ['Previsão', 'Observação', 'Interpretação']:
            continue
        if len(b['blocos']) == 2 and b['blocos'][1]['T'] == 'cena3d' and b['g']['colunas'] == [100]:
            return True
    return False


TAREFAS = {
    'experimento': (NOVOS + 'Use criar_experimento para ensinar reflexão com opt-cena-reflexao. '
                    'Peça uma previsão sobre o raio, peça que observem o espelho e depois compare os ângulos.',
                    sequencia_experimental),
    'caixa': (ATUAL + 'Adicione uma caixa de destaque com uma curiosidade sobre Marte.',
              lambda p: len(p.slides) == 1 and len(blocos(p, 'caixa', 0)) == 1 and 'marte' in texto(blocos(p, 'caixa', 0)[0])
              and len(blocos(p, 'lista')) == 1),
    'alterar': (ATUAL + 'Troque o título da lista para "Planetas internos".',
                lambda p: len(p.slides) == 1 and len(p.slides[0]['blocos']) == 1
                and 'planetas internos' in texto(blocos(p, 'lista')[0])),
    'quiz': (NOVOS + 'Crie um slide com um quiz de quatro opções: qual é o maior planeta do Sistema Solar?',
             lambda p: len(p.slides) == 2 and quiz_certo(p, 'júpiter')),
    'grafo': (NOVOS + 'Crie um slide com um grafo de vértices A, B, C, D, E e arestas A-B, A-C, B-D, C-E, '
              'com uma atividade para a turma fazer a busca em largura a partir de A.',
              lambda p: len(p.slides) == 2 and len(blocos(p, 'grafos', 1)) == 1
              and len(blocos(p, 'grafos', 1)[0]['d'].get('vertices', [])) == 5 and len(blocos(p, 'atividade', 1)) == 1),
    'aula': (NOVOS + 'Crie dois slides: o primeiro explicando o que é gravidade, com um parágrafo, e o segundo com '
             'uma lista de três efeitos da gravidade.',
             lambda p: len(p.slides) == 3 and len(blocos(p, 'texto', 1)) >= 1 and len(blocos(p, 'lista', 2)) == 1),
    'tabela': (ATUAL + 'Adicione uma tabela comparando Terra e Marte em duração do dia e número de luas.',
               lambda p: len(p.slides) == 1 and len(blocos(p, 'tabela', 0)) == 1 and 'marte' in texto(blocos(p, 'tabela')[0])),
    'formula': (ATUAL + 'Adicione a fórmula da gravitação universal de Newton.',
                lambda p: len(p.slides) == 1 and len(blocos(p, 'equacao', 0)) == 1 and 'r' in texto(blocos(p, 'equacao')[0])),
    'tempo': (ATUAL + 'Adicione uma linha do tempo com três marcos da exploração de Marte.',
              lambda p: len(p.slides) == 1 and len(blocos(p, 'timeline', 0)) == 1),
    'remover': (ATUAL + 'Remova a lista deste slide.',
                lambda p: len(p.slides) == 1 and not blocos(p, 'lista')),
    'grande': (NOVOS + 'Crie quatro slides sobre o planeta Terra: um parágrafo, uma lista, uma caixa de destaque e '
               'um quiz sobre qual é o satélite natural da Terra.',
               lambda p: len(p.slides) == 5 and blocos(p, 'texto') and blocos(p, 'caixa') and len(blocos(p, 'lista')) == 2
               and quiz_certo(p, 'lua')),
}


def rodar(modelo, nome, pensar, temperatura):
    pedido, conferir = TAREFAS[nome]
    projeto, eventos, cancelamento = base(), [], Cancelamento()
    relogio = threading.Timer(240, cancelamento.cancelar)
    relogio.start()
    inicio = time.monotonic()
    estado = executar(projeto, pedido, modelo, lambda tipo, **c: eventos.append((tipo, c)), cancelamento, Cliente(),
                      pensar=pensar, temperatura=temperatura)
    relogio.cancel()
    erros = [c['texto'] for t, c in eventos if t == 'resultado' and not c['ok']]
    try:
        ok = bool(conferir(projeto))
    except Exception:
        ok = False
    chamadas = [(c['nome'], c['args']) for t, c in eventos if t == 'ferramenta']
    return {'tarefa': nome, 'ok': ok, 'estado': estado, 'segundos': round(time.monotonic() - inicio, 1),
            'erros': erros, 'chamadas': chamadas,
            'conteudo': [(i + 1, b['T'], b['d']) for i, s in enumerate(projeto.slides) for b in s['blocos']]}


def main():
    a = argparse.ArgumentParser()
    a.add_argument('modelo')
    a.add_argument('--vezes', type=int, default=2)
    a.add_argument('--tarefas', default=','.join(TAREFAS))
    a.add_argument('--pensar', action='store_true')
    a.add_argument('--temperatura', type=float, default=0.5)
    a.add_argument('--detalhes', action='store_true')
    a.add_argument('--mostrar', action='store_true', help='imprime o texto gerado, para julgar a qualidade')
    args = a.parse_args()
    total = []
    for nome in args.tarefas.split(','):
        for _ in range(args.vezes):
            r = rodar(args.modelo, nome, args.pensar, args.temperatura)
            total.append(r)
            print('%-8s %-4s %-9s %5.1fs  erros=%d chamadas=%s' % (
                nome, 'OK' if r['ok'] else 'FALHA', r['estado'], r['segundos'], len(r['erros']),
                ','.join(n for n, _ in r['chamadas'])[:110]), flush=True)
            if args.mostrar:
                for slide, tipo, d in r['conteudo']:
                    if tipo != 'lista' or d.get('titulo') != 'Planetas rochosos':  # a lista que já existia
                        util = {k: v for k, v in d.items() if k not in ('vertices', 'arestas', 'referencias') and v not in ('', [], None)}
                        print('     slide %d %s: %s' % (slide, tipo, json.dumps(util, ensure_ascii=False)[:600]))
            if args.detalhes and not r['ok']:
                for n, argumentos in r['chamadas'][:6]:
                    print('     > %s %s' % (n, json.dumps(argumentos, ensure_ascii=False)[:230]))
                for e in r['erros'][:4]:
                    print('     ! %s' % e[:230])
    print('TOTAL %s: %d de %d certas, %.0fs' % (args.modelo, sum(r['ok'] for r in total), len(total),
                                               sum(r['segundos'] for r in total)))


if __name__ == '__main__':
    main()
