"""Criação de slides explicativos com respostas curtas e estruturadas."""
import copy
import re
from contextlib import nullcontext

from . import tarefas


def disponivel(cliente, modelo):
    return (getattr(cliente, 'formato_fixo', False)
            and modelo.lower().split('/')[-1].startswith('granite'))


_NUMEROS = 'um dois tres quatro cinco seis sete oito nove dez onze doze'.split()
_SERIE = re.compile(
    r'(?:por favor,? )?(?:crie|criar|faca|monte|gere|adicione|quero|prepare) '
    r'(?:(?:uma )?(?:apresentacao|aula|sequencia) (?:com|de) )?'
    r'(' + '|'.join(_NUMEROS) + r'|[1-9]|1[0-2]) slides? (?:sobre|explicando|a respeito de) .+')


def quantidade(frase):
    pedido = ' '.join(tarefas._simples(frase).split())
    achado = _SERIE.fullmatch(pedido)
    if not achado or tarefas.pede_atividade(pedido) or re.search(
            r'\b(?:graf\w*|figuras?|imagens?|imagem|tabelas?|equacoes|equacao|videos?|'
            r'animacao|codigo|pdf|arquivo|material|subagentes?|caixas?)\b|\?', pedido):
        return 0
    n = achado[1]
    return int(n) if n.isdigit() else _NUMEROS.index(n) + 1


def roteiro(cliente, cancelamento, modelo, frase, total):
    """Uma sequência curta de tópicos evita que cada geração recomece a aula."""
    for tentativa in range(2):
        cancelamento.conferir()
        dados = tarefas._pedir(cliente, cancelamento, modelo, {'temas': tarefas._lista(total)},
                               f'Planeje exatamente {total} slides em português. Para cada um, escreva um '
                               'tópico curto e distinto, sem numeração. Respeite os temas e a ordem do pedido.',
                               frase, temperatura=0.2 * tentativa)
        temas = dados.get('temas')
        if (isinstance(temas, list) and len(temas) == total
                and all(isinstance(t, str) and 0 < len(t.strip()) <= 150 for t in temas)
                and len({tarefas._simples(t.strip()) for t in temas}) == total):
            return temas
    raise ValueError('O modelo não produziu um roteiro com tópicos distintos. A aula foi preservada.')


def criar(projeto, cliente, cancelamento, modelo, frase, total, emitir):
    original = getattr(projeto, 'projeto', None)
    trava = projeto.trava if original is not None else nullcontext()
    if original is None:
        original = projeto
    with trava:
        foto = original.ndjson()
        candidato = copy.deepcopy(original)
    candidato.definir_trava(False)
    temas = roteiro(cliente, cancelamento, modelo, frase, total) if total >= 3 else None
    titulos = []
    for indice in range(1, total + 1):
        emitir('etapa', nome='preparando')
        pedido = (f'{frase}\nEscreva somente o slide {indice} de {total}. '
                  f'Avance no assunto sem repetir os títulos anteriores: {titulos}.')
        if temas:
            pedido += f'\nTema exclusivo deste slide: {temas[indice - 1]}.'
        for tentativa in range(2):
            cancelamento.conferir()
            try:
                comandos = tarefas.slide_novo(candidato, cliente, cancelamento, modelo, pedido)
                titulo = comandos[0][1]['categoria']
                if titulo.casefold() in {t.casefold() for t in titulos}:
                    raise ValueError('O título se repetiu.')
                break
            except ValueError as erro:
                if tentativa:
                    raise ValueError(f'Slide {indice}: {erro}') from erro
                pedido += '\nUse outro título, uma explicação e três frases de pelo menos cinco palavras.'
        titulos.append(titulo)
        for comando, args in comandos:
            candidato.executar(comando, args)
    with trava:
        cancelamento.conferir()
        if original.ndjson() != foto:
            raise ValueError('A apresentação mudou durante a geração. Nenhum slide foi adicionado.')
        original.definir_trava(False)
        original.slides.extend(candidato.slides[-total:])
        original.atual = candidato.atual
    return 'Criei um slide.' if total == 1 else f'Criei {total} slides.'
