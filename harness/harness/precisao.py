"""Ajustes finos: um pedido pequeno vira um comando que faz uma coisa só.

O modelo recebe apenas esse comando e informa só o valor novo. Quem escolhe o bloco é o harness,
pelas palavras do pedido, e o resto do slide não tem como ser alterado.
"""
import json
import re
import unicodedata

from .estilos import funcao

_S = {'type': 'string'}
_I = {'type': 'integer', 'description': '1 é o primeiro; -1 é o último'}


def _f(nome, descricao, parametros):
    return funcao(nome, descricao, parametros, parametros)  # nos ajustes finos, tudo é obrigatório


def _opcoes(*valores):
    return {'type': 'string', 'enum': list(valores)}


FERRAMENTAS = [
    _f('trocar_item', 'Troca o texto de um item da lista.', {'posicao': _I, 'texto': _S}),
    _f('remover_item', 'Remove um item da lista.', {'posicao': _I}),
    _f('adicionar_item', 'Acrescenta um item na lista.', {'texto': _S}),
    _f('trocar_trecho', 'Troca uma palavra ou frase do slide por outra.', {'de': _S, 'para': _S}),
    _f('mudar_titulo', 'Muda o título de um bloco.', {'titulo': _S}),
    _f('numerar_lista', 'Numera a lista.', {'com': _opcoes('numeros', 'letras', 'romanos')}),
    _f('alinhar', 'Alinha o texto de um bloco.', {'lado': _opcoes('esquerda', 'centro', 'direita', 'justificado')}),
    _f('cor_da_borda', 'Coloca uma borda colorida num bloco.', {'cor': _S}),
    _f('cor_do_titulo', 'Muda a cor do título de um bloco.', {'cor': _S}),
    _f('tamanho_da_letra', 'Aumenta ou diminui as letras do slide.', {'mudanca': _opcoes('maior', 'menor')}),
]
NOMES = tuple(f['function']['name'] for f in FERRAMENTAS)

_DESCRICOES = {
    'trocar_item': 'reescrever um item que já existe na lista',
    'remover_item': 'tirar um item da lista',
    'adicionar_item': 'colocar mais um item numa lista que já existe',
    'trocar_trecho': 'trocar uma palavra ou frase de um texto por outra',
    'mudar_titulo': 'dar outro título ou nome a um bloco',
    'numerar_lista': 'numerar ou enumerar os itens da lista',
    'alinhar': 'posicionar o texto à esquerda, ao centro, à direita ou justificado',
    'cor_da_borda': 'borda ou contorno colorido em volta de um bloco',
    'cor_do_titulo': 'mudar a cor do título de um bloco',
    'tamanho_da_letra': 'letras maiores ou menores no slide',
    'outro': 'criar bloco, slide, tabela, quiz ou texto novo, reescrever, resumir, ou qualquer outra coisa',
}
_BLOCOS = ('lista', 'caixa', 'texto', 'tabela', 'timeline', 'atividade', 'citacao', 'equacao', 'codigo', 'grafos')
_ALVOS = [('lista', r'\b(lista|item|topicos?)\b'), ('caixa', r'\bcaixa\b'), ('texto', r'\bparagrafo\b'),
          ('tabela', r'\btabela\b'), ('timeline', r'\blinha do tempo\b'), ('atividade', r'\b(quiz|atividade|enquete)\b'),
          ('citacao', r'\bcitacao\b'), ('equacao', r'\b(formula|equacao)\b'), ('codigo', r'\bcodigo\b'),
          ('grafos', r'\bgrafo\b')]
_CLASSIFICAR = """Classifique o pedido de um professor sobre um slide. Responda só o JSON.
acao:
%s
bloco: o tipo de bloco em que o pedido age (texto é o parágrafo), ou nenhum.

Exemplos:
"Passe o quarto animal para Onça" -> {"acao":"trocar_item","bloco":"lista"}
"Não quero mais a banana entre as frutas" -> {"acao":"remover_item","bloco":"lista"}
"Falta a uva nas frutas" -> {"acao":"adicionar_item","bloco":"lista"}
"Onde está escrito rio deve ser mar" -> {"acao":"trocar_trecho","bloco":"texto"}
"Chame a tabela de Placar" -> {"acao":"mudar_titulo","bloco":"tabela"}
"Deixe verde o cabeçalho com o nome da caixa" -> {"acao":"cor_do_titulo","bloco":"caixa"}
"Não dá para ler do fundo da sala" -> {"acao":"tamanho_da_letra","bloco":"nenhum"}
"Faça um bloco novo sobre vulcões" -> {"acao":"outro","bloco":"nenhum"}
"Explique melhor o texto" -> {"acao":"outro","bloco":"texto"}""" % '\n'.join('- %s: %s' % i for i in _DESCRICOES.items())

_CORES_DITAS = {'vermelho': 'vermelh[oa]', 'azul escuro': 'azul[- ]escur[oa]', 'azul claro': 'azul[- ]clar[oa]',
                'azul': 'azul', 'verde escuro': 'verde[- ]escur[oa]', 'verde': 'verde', 'amarelo': 'amarel[oa]',
                'laranja': 'laranja', 'roxo': 'rox[oa]', 'rosa': 'rosa', 'preto': 'pret[oa]', 'branco': 'branc[oa]',
                'cinza claro': 'cinza[- ]clar[oa]', 'cinza': 'cinza', 'marrom': 'marrom'}


def frase_do_professor(pedido):
    frase = pedido.split('Pedido do professor:')[-1]
    # As preferências e o material vêm depois: não são o que a pessoa pediu.
    return re.split(r'\n\n(?:Siga estas preferências|Baseie o conteúdo)', frase)[0].strip()


def _json(cliente, cancelamento, modelo, formato, sistema, usuario, temperatura=0):
    """Uma resposta presa a um formato. {} se vier inválida."""
    corpo = {'model': modelo, 'format': formato, 'think': False, 'options': {'temperature': temperatura, 'num_predict': 900},
             'messages': [{'role': 'system', 'content': sistema}, {'role': 'user', 'content': usuario}]}
    texto = ''.join((p.get('message') or {}).get('content') or '' for p in cliente.chat(corpo, cancelamento))
    try:
        achado = json.loads(texto)
    except ValueError:
        return {}
    return achado if isinstance(achado, dict) else {}


def alvo_numerado(frase):
    """Só uma referência explícita de edição. Ignora números dentro do texto ditado."""
    limpa = _simples(re.sub(r'["“][^"”]*["”]', ' ', frase))
    if not re.search(r'\b(?:mud|alter|troqu|substitu|renome|adicion|inclu|insir|remov|apag|exclu|'
                     r'mov|coloqu|apliqu|use|defin|ativ|desativ|dupli|copi|ajust|aument|diminu|deix|pint|'
                     r'corrij|revis|simplifi|reescrev|edite)', limpa):
        return None
    if re.search(r'\b(?:slides|todos|cada slide|slide \d+ (?:e|a|ate) \d+)\b', limpa):
        return None
    numeros = set(re.findall(r'\bslide\s+(\d+)\b', limpa))
    return int(numeros.pop()) if len(numeros) == 1 else None


def depende_do_anterior(frase):
    """"Agora em azul", "e no centro", "mais curto ainda": sozinho não diz o que mudar."""
    f = _simples(frase).strip()
    return bool(re.match(r'(e|agora|tambem|mas|entao)\b', f) or re.search(r'\b(ainda|de novo|ele|ela|isso|dele|dela)\b', f)
                or (len(f.split()) <= 3 and re.match(r'(em|no|na|com|mais|menos|sem)\b', f)))


def completar(cliente, cancelamento, modelo, historico, frase):
    """O pedido escrito por inteiro, com o que ficou subentendido na conversa."""
    formato = {'type': 'object', 'required': ['pedido'], 'properties': {'pedido': {'type': 'string'}}}
    conversa = '\n'.join('Professor: %s\nAssistente: %s' % (h['pergunta'], h['resposta'][:200]) for h in historico[-3:])
    r = _json(cliente, cancelamento, modelo, formato,
              'Reescreva a última mensagem do professor como um pedido completo, que faça sentido sozinho. '
              'Traga do pedido anterior o que ficou subentendido (o que mudar e em qual bloco). Não invente nada.',
              '%s\nÚltima mensagem: %s' % (conversa, frase))
    completo = str(r.get('pedido') or '').strip()
    return completo if 0 < len(completo) <= 300 else frase


def _obvia(frase, limpa):
    """A ação, quando o próprio pedido não deixa dúvida."""
    cor = any(re.search(r'\b%s\b' % p, limpa) for p in _CORES_DITAS.values())
    if re.search(r'\b(borda|contorn|moldura)', limpa):
        return 'cor_da_borda'
    if cor and re.search(r'\btitulo\b', limpa):
        return 'cor_do_titulo'
    if len(re.findall(r'["“][^"”]+["”]', frase)) == 2 and not re.search(r'\bitem\b|\btopico\b', limpa):
        return 'trocar_trecho'
    if re.search(r'\b(letras|romanos)\b|\ba\), b\)', limpa) and re.search(_LISTA + r'|\benumer', limpa):
        return 'numerar_lista'
    return None


_CRIA = re.compile(r'\b(um|uma|uns|umas|nov[oa]s?|mais|outr[oa]s?|dois|duas|tres|quatro|cinco|\d+ slides|slides|blocos)\b'
                   r'|\b(adicion|acrescent|inclu|insir|cri[ae]|mont[ae]|expli|fal[ae] sobre|apresent|ensin|ger[ae]|prepar|resum)')


def pede_coisa_nova(pedido):
    """Sem isto o caminho completo não pode acrescentar blocos nem slides."""
    return bool(_CRIA.search(_simples(re.sub(r'["“][^"”]*["”]', ' ', frase_do_professor(pedido)))))


_LISTA = r'\b(lista|item|itens|topicos?|marcador(es)?)\b'
_ORDEM = r'\b(primeiro|segundo|terceiro|quarto|quinto|ultimo)\b'
# Sem o sinal no pedido, a ação escolhida pelo modelo não vale: o pedido segue pelo caminho completo.
_SINAIS = {
    'trocar_item': r'\b(item|itens|topicos?)\b|' + _ORDEM,
    'remover_item': r'\b(item|itens|topicos?)\b|' + _ORDEM,
    'adicionar_item': _LISTA + '|ultimo',
    'numerar_lista': r'numer|letra|roman|\ba\)',
    'alinhar': r'alinh|centr|justific|\bmeio\b|\b(a|para a) (direita|esquerda)\b',
    'mudar_titulo': r'\btitulo|\bnome\b|\bchame|renome',
    'cor_do_titulo': r'\btitulo',
    'cor_da_borda': r'borda|contorn|moldura',
    'tamanho_da_letra': r'\b(letras?|fonte|texto|tamanho)\b|enxerg|ler\b',
    'trocar_trecho': r'["“]|\b(palavra|trecho|frase|onde)\b',
}


def _tem_sinal(acao, frase, limpa, itens):
    """O pedido dá algum indício da ação? Citar um item que existe na lista vale como falar da lista."""
    if re.search(_SINAIS[acao], _simples(frase) if acao == 'trocar_trecho' else limpa):
        return True
    fora = _simples(frase)
    return acao in ('trocar_item', 'remover_item', 'adicionar_item') and bool(itens_citados(fora, itens))


def itens_citados(frase, itens):
    """As posições (começando em 1) dos itens que aparecem na frase, já sem acentos.

    Item que fica vazio sem os acentos (só símbolos ou outro alfabeto) não conta: casaria com tudo.
    """
    nomes = (_simples(str(item)).strip(' .;:!?"\'') for item in itens)
    return [n for n, nome in enumerate(nomes, 1)
            if nome and re.search(r'(?<!\w)%s(?!\w)' % re.escape(nome), frase)]


def com_textos(estrutura, textos):
    """Os itens de uma lista com o texto novo, sem perder os subitens."""
    return [{**item, 'texto': texto} for item, texto in zip(estrutura, textos)]


def classificar(cliente, cancelamento, modelo, pedido, evitar=(), itens=()):
    """(comando, tipo do bloco) para um ajuste fino; (None, None) para o resto."""
    frase = frase_do_professor(pedido)
    # Pedir redação nova nunca é ajuste fino.
    if len(frase) > 200 or re.search(r'\b(reescrev|resum|expli|cri[ae]\b|mont[ae]\b)', _simples(frase)):
        return None, None
    formato = {'type': 'object', 'required': ['acao', 'bloco'], 'properties': {
        'acao': {'type': 'string', 'enum': [a for a in _DESCRICOES if a not in evitar]},
        'bloco': {'type': 'string', 'enum': list(_BLOCOS) + ['nenhum']}}}
    r = _json(cliente, cancelamento, modelo, formato, _CLASSIFICAR, frase)
    acao = r.get('acao')
    limpa = _simples(re.sub(r'["“][^"”]*["”]', ' ', frase))
    obvia = _obvia(frase, limpa)
    if obvia and obvia not in evitar:
        acao = obvia
    if acao not in NOMES or acao in evitar or not _tem_sinal(acao, frase, limpa, itens):
        return None, None
    citados = [tipo for tipo, padrao in _ALVOS if re.search(padrao, limpa)]
    bloco = citados[0] if len(citados) == 1 else r.get('bloco')
    # "O título", sem dizer de qual bloco: vale o que houver no slide, não o palpite do modelo.
    if not citados and re.search(r'\btitulo\b', limpa):
        bloco = None
    return acao, bloco if bloco in _BLOCOS else None


def valores(cliente, cancelamento, modelo, comando, pedido, slide):
    """Os argumentos do comando: o modelo preenche o formato, o que está no pedido prevalece."""
    esquema = next(f['function'] for f in FERRAMENTAS if f['function']['name'] == comando)
    sistema = ('Preencha os valores para "%s". Use só o que o professor pediu, com a mesma grafia. '
               'Responda só o JSON.\nSlide atual:\n%s' % (esquema['description'], slide))
    args = _json(cliente, cancelamento, modelo, esquema['parameters'], sistema, frase_do_professor(pedido))
    return literais(comando, pedido, {**args, **ditos(comando, pedido)})


def ditos(comando, pedido):
    """Valores de lista fechada que dá para ler direto do pedido, sem confiar no modelo."""
    frase = _simples(re.sub(r'["“][^"”]*["”]', ' ', frase_do_professor(pedido)))
    tem = lambda padrao: re.search(padrao, frase)
    if comando in ('cor_da_borda', 'cor_do_titulo'):
        cores = [nome for nome, padrao in _CORES_DITAS.items() if tem(r'\b%s\b' % padrao)]
        return {'cor': cores[0]} if cores else {}
    achado = {
        'alinhar': ('lado', [('justificado', r'justific'), ('direita', r'\bdireita\b'), ('esquerda', r'\besquerda\b'),
                             ('centro', r'centr|\bmeio\b')]),
        'numerar_lista': ('com', [('romanos', r'roman'), ('letras', r'letra|\ba, b|\ba\)'), ('numeros', r'numero|\b1, 2')]),
        'tamanho_da_letra': ('mudanca', [('menor', r'\bmenor|diminu|reduz'), ('maior', r'\bmaior|aument|ampli')]),
    }.get(comando)
    if not achado:
        return {}
    campo, opcoes = achado
    ditas = [(m.start(), valor) for valor, padrao in opcoes for m in re.finditer(padrao, frase)]
    return {campo: max(ditas)[1]} if ditas else {}


def _simples(texto):
    return unicodedata.normalize('NFKD', texto).encode('ascii', 'ignore').decode().lower()


_ORDINAIS = ('primeiro', 'segundo', 'terceiro', 'quarto', 'quinto', 'sexto', 'setimo', 'oitavo', 'nono', 'decimo')


def _posicao(frase):
    """A posição que o professor disse: o modelo pequeno erra a contagem."""
    limpa = _simples(re.sub(r'["“][^"”]*["”]', ' ', frase))
    if re.search(r'\bultimo\b', limpa):
        return -1
    for numero, nome in enumerate(_ORDINAIS, 1):
        if re.search(r'\b%s\b' % nome, limpa):
            return numero
    achado = re.search(r'\bitem (\d{1,2})\b|\b(\d{1,2})[ºo°]', limpa)
    return int(achado.group(1) or achado.group(2)) if achado else None


def literais(comando, pedido, args):
    """O que o professor pôs entre aspas vale letra por letra, sem passar pela grafia do modelo."""
    frase = frase_do_professor(pedido)
    aspas = re.findall(r'["“]([^"”]+)["”]', frase)
    posicao = _posicao(frase)
    if comando in ('trocar_item', 'remover_item') and posicao is not None:
        args = {**args, 'posicao': posicao}
    if comando == 'trocar_trecho' and len(aspas) == 2:
        return {**args, 'de': aspas[0], 'para': aspas[1]}
    campo = {'trocar_item': 'texto', 'adicionar_item': 'texto', 'mudar_titulo': 'titulo'}.get(comando)
    if campo and len(aspas) == 1:
        return {**args, campo: aspas[0]}
    return args
