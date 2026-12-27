"""As edições finas ditas de várias formas. Uso: python3 -m testes.frases MODELO [--detalhes]

As frases foram escritas antes da classificação pelo modelo existir. Cada uma confere o slide inteiro:
só o que foi pedido pode mudar.
"""
import copy
import sys
import time

from harness.agente import executar
from harness.blocos import Projeto
from harness.ollama import Cancelamento, Cliente
from testes.avaliar import ATUAL

ITENS = ['Mercúrio', 'Vênus', 'Terra', 'Marte']


def base():
    p = Projeto()
    p.executar('novo_slide', {'categoria': 'planetas'})
    p.executar('adicionar_texto', {'texto': 'Os planetas giram em torno do Sol.'})
    p.executar('adicionar_lista', {'titulo': 'Planetas rochosos', 'itens': list(ITENS)})
    p.executar('adicionar_caixa', {'titulo': 'Nota', 'texto': 'Plutão é um planeta anão.'})
    return p


def foto(p):
    s = p.slides[0]
    f = {('slide', k): v for k, v in s['d'].items()}
    for b in s['blocos']:
        f.update({(b['T'], k): v for k, v in b['d'].items()})
        f.update({(b['T'], 'ap.' + k): v for k, v in b.get('aparencia', {}).items()})
    f[('n', 'slides')], f[('n', 'blocos')] = len(p.slides), [b['T'] for b in s['blocos']]
    return copy.deepcopy(f)


def itens(novos):
    return {('lista', 'itens'): novos}


NUMERADA = lambda estilo: {('lista', 'ordenada'): True, ('lista', 'estiloNumero'): estilo}
ORBITA = {('texto', 'texto'): 'Os planetas orbitam em torno do Sol.'}
TITULO = {('lista', 'titulo'): 'Planetas de rocha'}
LARANJA = {('caixa', 'ap.titulo'): {'titleColor': '#d9690f'}}
BORDA = {('caixa', 'ap.borda'): '#c62828'}

# (o que precisa mudar, frases)
CASOS = {
    'titulo': (TITULO, ['O título da lista agora é "Planetas de rocha".',
                        'Quero que a lista se chame "Planetas de rocha".',
                        'Renomeie a lista para "Planetas de rocha".']),
    'trocar_item': (itens(['Mercúrio', 'Vênus, o mais quente', 'Terra', 'Marte']), [
        'No segundo tópico, escreva "Vênus, o mais quente".',
        'Onde está Vênus na lista, coloque "Vênus, o mais quente".',
        'O item 2 passa a ser "Vênus, o mais quente".']),
    'remover_item': (itens(['Mercúrio', 'Vênus', 'Marte']), [
        'Tire a Terra da lista.', 'Apague o terceiro tópico.', 'A lista não deve ter o item Terra.']),
    'adicionar_item': (itens(ITENS + ['Ceres']), [
        'Coloque "Ceres" no final da lista.', 'A lista precisa de mais um tópico: "Ceres".',
        'Inclua "Ceres" depois de Marte.']),
    'numerar': (NUMERADA('a)'), ['Quero a lista em a, b, c.', 'Use letras para enumerar a lista.',
                                'Marque os tópicos da lista com letras.']),
    'trecho': (ORBITA, ['No parágrafo, em vez de "giram" escreva "orbitam".',
                        'Substitua "giram" por "orbitam".', 'Onde diz "giram", quero "orbitam".']),
    'alinhar': ({('texto', 'ap.alinhamento'): 'center'}, [
        'Coloque o parágrafo no meio.', 'O parágrafo deve ficar centralizado.', 'Alinhe o parágrafo ao centro.']),
    'cor_titulo': (LARANJA, ['O título da caixa deve ser laranja.', 'Pinte de laranja o título da caixa.',
                             'Quero laranja no título da caixa.']),
    'borda': (BORDA, ['Faça um contorno vermelho na caixa.', 'A caixa precisa de uma borda vermelha.',
                      'Contorne a caixa de vermelho.']),
    'letra': ({('slide', 'escalaTexto'): 1.2}, [
        'Aumente a fonte do slide.', 'O texto está pequeno, aumente.', 'Quero letras maiores neste slide.']),
}
# Pedidos grandes: nunca podem virar ajuste fino (conferido sem rodar o modelo até o fim).
GRANDES = ['Adicione uma tabela com os quatro planetas e suas luas.', 'Crie um slide sobre Júpiter.',
           'Acrescente um quiz sobre o slide.', 'Reescreva o parágrafo para crianças de dez anos.',
           'Resuma a lista em uma frase e coloque numa caixa nova.', 'Monte uma linha do tempo de Marte.']


def rodar(modelo, frase):
    p, eventos = base(), []
    antes = foto(p)
    executar(p, ATUAL + frase, modelo, lambda t, **c: eventos.append((t, c)), Cancelamento(), Cliente(),
             temperatura=0.2)
    depois = foto(p)
    mudou = {k: depois.get(k) for k in set(antes) | set(depois) if antes.get(k) != depois.get(k)}
    return mudou, eventos


def main():
    modelo, certas, total, erradas_caladas, inicio = sys.argv[1], 0, 0, 0, time.monotonic()
    for nome, (esperado, frases) in CASOS.items():
        for frase in frases:
            mudou, eventos = rodar(modelo, frase)
            ok = mudou == esperado
            certas, total = certas + ok, total + 1
            estado = eventos[-1][1]['estado']
            if not ok:  # pior caso: mudou algo errado e disse que terminou
                erradas_caladas += bool(mudou) and estado == 'concluido'
                if '--detalhes' in sys.argv:
                    print('  FALHA %-14s %s\n        %s | %s | mudou %s' % (
                        nome, frase, ','.join(c['nome'] for t, c in eventos if t == 'ferramenta') or 'sem comando',
                        estado, {'.'.join(k): v for k, v in mudou.items()}))
    print('%s: %d de %d certas; %d erradas sem avisar; %.0fs' % (
        modelo, certas, total, erradas_caladas, time.monotonic() - inicio))


if __name__ == '__main__':
    main()
