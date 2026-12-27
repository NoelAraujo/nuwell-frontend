"""Pedidos só de design, num slide com três blocos. Uso: python3 -m testes.avaliar_design MODELO [vezes]"""
import json
import sys

from testes import avaliar
from harness.blocos import Projeto


def base():
    p = Projeto()
    p.executar('novo_slide', {'categoria': 'planetas'})
    p.executar('adicionar_texto', {'texto': 'Os planetas giram em torno do Sol.'})
    p.executar('adicionar_lista', {'titulo': 'Planetas rochosos', 'itens': ['Mercúrio', 'Vênus', 'Terra', 'Marte']})
    p.executar('adicionar_caixa', {'titulo': 'Nota', 'texto': 'Plutão é um planeta anão.'})
    return p


def tipos(p):
    return [b['T'] for b in p.slides[0]['blocos']]


def bloco(p, tipo):
    return next(b for b in p.slides[0]['blocos'] if b['T'] == tipo)


def intactos(p):
    """O texto de ninguém pode ter sido reescrito num pedido de design."""
    t = json.dumps([b['d'] for b in p.slides[0]['blocos']], ensure_ascii=False)
    return len(p.slides) == 1 and ('giram em torno do Sol' in t or 'texto' not in tipos(p))


def aparencia(p, tipo):
    return json.dumps(bloco(p, tipo).get('aparencia') or {}).lower()


def config(p):
    return json.dumps([p.cabecalho, p.slides[0]['d'], p.slides[0]['g']], ensure_ascii=False).lower()


ANTES = config(base())
avaliar.base = base
avaliar.TAREFAS = {
    'mover': (avaliar.ATUAL + 'Mova a caixa para o topo do slide, antes do parágrafo.',
              lambda p: intactos(p) and tipos(p) == ['caixa', 'texto', 'lista']),
    'cor_texto': (avaliar.ATUAL + 'Mude a cor do texto da lista para vermelho.',
                  lambda p: intactos(p) and len(tipos(p)) == 3 and 'cor' in aparencia(p, 'lista')),
    'cor_fundo': (avaliar.ATUAL + 'Coloque um fundo azul escuro na caixa.',
                  lambda p: intactos(p) and len(tipos(p)) == 3
                  and 'fundo' in aparencia(p, 'caixa') + json.dumps(bloco(p, 'caixa')['d']).lower()),
    'alerta': (avaliar.ATUAL + 'Deixe a caixa com o estilo de alerta.',
               lambda p: intactos(p) and bloco(p, 'caixa')['d'].get('estilo') == 'alerta'),
    'remover': (avaliar.ATUAL + 'Remova o parágrafo.',
                lambda p: len(p.slides) == 1 and tipos(p) == ['lista', 'caixa']),
    'colunas': (avaliar.ATUAL + 'Organize este slide em duas colunas.',
                lambda p: intactos(p) and len(tipos(p)) == 3 and len(p.slides[0]['g'].get('colunas', [])) == 2),
    'tema': (avaliar.ATUAL + 'Mude o tema da apresentação para escuro.',
             lambda p: intactos(p) and p.cabecalho.get('cfg', {}).get('tema') == 'dark'),
    'transicao': (avaliar.ATUAL + 'Coloque a transição cubo neste slide.',
                  lambda p: intactos(p) and 'cube' in config(p)),
}

if __name__ == '__main__':
    sys.argv = ['avaliar', sys.argv[1], '--vezes', sys.argv[2] if len(sys.argv) > 2 else '2', '--detalhes']
    avaliar.main()
