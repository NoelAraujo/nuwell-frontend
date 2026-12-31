"""Tarefas maiores que um ajuste: atividades, revisão, slide explicativo e conversa.

Quem escolhe a tarefa é o código, pelas palavras do pedido. O modelo só preenche um formato; montar
o bloco, conferir e gravar também é código.
"""
import difflib
import json
import random
import re
import unicodedata

from . import precisao

_TEXTO = {'type': 'string'}
_CRIAR = r'\b(cri[ae]|criar|faca|fazer|adicion|mont[ae]|coloqu|ger[ae]\b|proponha|quero|inclu|acrescent)'
_EDITAR = (r'\b(mud[ae]|alter[ae]|troqu|troca|aument|diminu|remov|tir[ae]|apag|adicion|coloqu|alinh|numer|'
           r'pint|cri[ae]|deix|corrij|corrig|mont[ae]|inclu|acrescent)')
_PROPOR = r'\b(reescrev|simplific|encurt|melhor|sugir|sugest|mais (curto|simples|claro|direto))'


def _simples(texto):
    return ''.join(c for c in unicodedata.normalize('NFD', str(texto).lower()) if unicodedata.category(c) != 'Mn')


def ajuda(frase):
    """Cumprimento e "o que você faz" têm resposta pronta."""
    f = _simples(frase).strip(' .!?')
    if re.fullmatch(r'(oi|ola|bom dia|boa tarde|boa noite|e ai)', f):
        return 'Oi! O que você quer fazer com os slides?'
    if re.fullmatch(r'(obrigad[oa]|valeu|muito obrigad[oa]|otimo|perfeito)', f):
        return 'De nada. Quando quiser, é só pedir.'
    if re.search(r'o que (voce|vc) (pode|consegue|sabe|faz)', f) or f in ('ajuda', 'como voce funciona'):
        return ('Posso mudar o visual do slide, criar quiz, votação, pergunta aberta e atividade de sequência no '
                'grafo, corrigir o português e criar um slide explicativo. Também respondo sobre a aula: slides '
                'carregados, atividades, gabaritos, notas e duração. Eu só mexo no slide aberto, a não ser que '
                'você diga "em todos os slides". Para voltar atrás, diga "desfaz".')
    return None


_LINGUAS = {'ingles': 'inglês', 'espanhol': 'espanhol', 'frances': 'francês', 'alemao': 'alemão',
            'italiano': 'italiano', 'portugues': 'português do Brasil'}


def idioma_pedido(frase):
    """('traduzir', língua), ('qual', língua) quando não se sabe o que trocar, ou None."""
    f = _simples(frase)
    lingua = next((nome for chave, nome in _LINGUAS.items() if re.search(r'\b(para|em|ao) (o )?%s\b' % chave, f)), None)
    if not lingua or re.search(r'\b(interface|editor|menus?|site|botoes|programa)\b', f):
        return None
    traduz = re.search(r'\btradu', f)
    # "Crie um quiz sobre o texto em inglês" pede coisa nova, não a tradução do que está no slide.
    if not traduz and re.search(r'\b(cri[ae]r?|mont[ae]r?|ger[ae]r?|adicion\w*|acrescent\w*|um|uma|nov[oa])\b', f):
        return None
    if traduz or re.search(r'\b(slides?|texto|apresentacao|aula|conteudo)\b', f):
        return 'traduzir', lingua
    if re.search(r'\bidioma\b|\blingua\b', f):
        return 'qual', lingua
    return None


_ATIVIDADE = r'(?:quiz(?:zes)?|enquetes?|votacao|votacoes|perguntas?|atividades?|exercicios?)\b'
_NEGADA = re.compile(
    r'\b(?:sem|nem|nao (?:quero|inclua|crie|gere|adicione))\s+'
    r'(?:(?:um|uma|nenhum|nenhuma|criar|incluir|adicionar)\s+)?' + _ATIVIDADE +
    r'(?:(?:\s*,\s*|\s+(?:e|ou|nem)\s+)' + _ATIVIDADE + r')*')


def pede_atividade(frase):
    return bool(re.search(r'\b' + _ATIVIDADE, _NEGADA.sub(' ', _simples(frase))))


def reconhecer(frase):
    """(tarefa, detalhe) ou (None, None) quando é outro tipo de pedido."""
    f = _simples(frase).strip()
    if ajuda(frase):
        return 'conversa', None
    idioma = idioma_pedido(frase)
    if idioma:
        return idioma
    if re.search(r'\bsem (mudar|alterar|editar|mexer)', f):
        return 'conversa', None
    # Mexer na redação é proposta para a pessoa aprovar; "letra menor" é outra coisa.
    if re.search(r'mais curt|encurt|enxut|simplifi|reescrev', f) and re.search(r'\b(texto|paragrafo|frase)', f) \
            and not re.search(r'\b(letra|fonte)', f):
        return 'conversa', None
    interroga = re.match(r'(quant[oa]s?|quais|onde|tem|list[ae]|mostr[ae]|(eu )?quero (saber|ver))\b', f)
    if re.search(_CRIAR, f) and not interroga:
        if pede_atividade(f):
            if re.search(r'\b(grafos?|vertices?|bfs|dfs|busca em largura|busca em profundidade|ordem da busca)\b', f):
                return 'atividade', 'sequencia-grafo'
            if re.search(r'\b(votacao|enquete|opiniao)\b', f):
                return 'atividade', 'votacao'
            if re.search(r'\b(aberta|escrev|expliquem|contem|descrevam)', f):
                return 'atividade', 'resposta-aberta'
            return 'atividade', 'quiz'
        if re.search(r'\bslide novo\b|\bnovo slide\b|\b(cri[ae]|faca|mont[ae]|adicion\w*) um slide\b', f) \
                and re.search(r'\b(explic|sobre|diferenca|compar|apresent)', f):
            return 'slide_novo', None
    if re.search(r'\b(corrij|corrig|revise|revisa\b|revisar)', f) and not interroga:
        conteudo = re.search(r'\b(conteudo|conceito|informacao|esta errad|correto)', f)
        return 'revisar', 'conteudo' if conteudo else 'portugues'
    pergunta = f.endswith('?') or interroga \
        or re.match(r'(tem|qual|quais|quanto|como|o que|por que|existe|ha)\b', f) \
        or re.match(r'(resum|expli|avali|analis|sugir|me (diga|fale|explique)|de sugest)', f)
    pergunta = pergunta or (re.search(r'\bresum(o|a|ir|e)\b', f) and not re.search(r'\bum slide\b|slide novo|novo slide', f))
    if pergunta and not re.search(_EDITAR, f):
        return 'conversa', None
    return None, None


# --- textos do slide ---

def _campos(blocos):
    """[(bloco, campo, posição, texto)] de tudo o que é texto corrido no slide."""
    saida = []
    for b in blocos:
        for campo in ('titulo', 'subtitulo', 'texto', 'legenda', 'pergunta', 'itens', 'opcoes'):
            valor = b['d'].get(campo)
            if isinstance(valor, str) and valor.strip():
                saida.append((b['i'], campo, None, valor))
            elif campo in ('itens', 'opcoes') and isinstance(valor, list):
                saida += [(b['i'], campo, i, v) for i, v in enumerate(valor) if isinstance(v, str) and v.strip()]
    return saida


def _texto_do_slide(blocos):
    return '\n'.join(t for _, _, _, t in _campos(blocos)) or '(slide sem texto)'


def _tils(palavra):
    return unicodedata.normalize('NFD', palavra).count('\u0303')


def manter_acentos(antes, depois):
    """Modelo pequeno às vezes "corrige" tirando acento: a palavra que só perdeu o acento volta."""
    originais = {}
    for p in re.findall(r'\w+', antes):
        if _simples(p) != p.lower():
            originais[_simples(p)] = p
    certas = {p.lower() for p in re.findall(r'\w+', antes)}

    def voltar(achado):
        p = achado.group()
        o = originais.get(_simples(p))
        if o and p.lower() == _simples(p) and p.lower() not in certas:
            return o
        # "Conexões" virando "Conexóes": um til que some nunca é correção.
        if o and p.lower() not in certas and _tils(o) > _tils(p):
            return o
        return p
    return re.sub(r'\w+', voltar, depois)


def _novos_textos(cliente, cancelamento, modelo, campos, sistema, usuario, temperatura=0):
    """Um texto novo para cada campo, na mesma ordem; [] se o modelo não devolver a mesma quantidade."""
    novos = _pedir(cliente, cancelamento, modelo, {'textos': _lista(len(campos))}, sistema, usuario,
                   temperatura).get('textos')
    return novos if isinstance(novos, list) and len(novos) == len(campos) else []


def revisar(cliente, cancelamento, modelo, blocos, tipo):
    """As mudanças propostas, sem aplicar: [{bloco, campo, indice, antes, depois}]."""
    campos = _campos(blocos)
    if not campos:
        return []
    ordem = ('Corrija só a ortografia, a acentuação e a concordância de cada texto. Não reescreva.'
             if tipo == 'portugues' else
             'Corrija erros de conteúdo (fatos, fórmulas, números). O que estiver certo fica idêntico.')
    novos = _novos_textos(cliente, cancelamento, modelo, campos,
                          'Você revisa slides em português do Brasil. %s Devolva a mesma quantidade de textos, '
                          'na mesma ordem.' % ordem,
                          json.dumps([c[3] for c in campos], ensure_ascii=False))
    minimo = 0.85 if tipo == 'portugues' else 0.5
    saida = []
    for (bloco, campo, indice, antes), depois in zip(campos, novos):
        if not isinstance(depois, str):
            continue
        depois = manter_acentos(antes, depois.strip())
        if depois.rstrip('.') == antes.rstrip('.'):  # só o ponto final não é correção
            continue
        if depois and difflib.SequenceMatcher(None, antes, depois).ratio() >= minimo:
            saida.append({'bloco': bloco, 'campo': campo, 'indice': indice, 'antes': antes, 'depois': depois})
    return saida


def reescrever(cliente, cancelamento, modelo, blocos, pedido, historico):
    """Proposta de texto novo para o slide, para a pessoa aprovar."""
    campos = [c for c in _campos(blocos) if c[1] in ('texto', 'itens', 'titulo', 'subtitulo', 'legenda')]
    encurtar = bool(re.search(r'curt|enxut|encurt', _simples(pedido)))
    if encurtar:  # título e item de três palavras não têm o que encurtar
        campos = [c for c in campos if len(c[3].split()) >= 8]
    if not campos:
        return []
    anterior = historico[-1]['resposta'] if historico else ''
    ordem = ('Reescreva cada texto com bem menos palavras, mantendo a ideia.' if encurtar else
             'Reescreva os textos conforme o pedido; o que não precisa mudar fica idêntico.')
    for temperatura in (0, 0.7):  # a segunda tentativa, se a primeira devolver tudo igual
        novos = _novos_textos(cliente, cancelamento, modelo, campos,
                              'Você edita slides em português do Brasil. %s Devolva a mesma quantidade, na mesma '
                              'ordem, em frases completas.' % ordem,
                              'Pedido: %s\nConversa anterior: %s\nTextos: %s'
                              % (pedido, anterior[:600], json.dumps([c[3] for c in campos], ensure_ascii=False)),
                              temperatura)
        mudancas = [{'bloco': b, 'campo': c, 'indice': i, 'antes': a, 'depois': manter_acentos(a, d.strip())}
                    for (b, c, i, a), d in zip(campos, novos) if isinstance(d, str) and d.strip()]
        mudancas = [m for m in mudancas if m['depois'].rstrip('.') != m['antes'].rstrip('.')
                    and (not encurtar or len(m['depois']) < len(m['antes']))]
        if mudancas:
            return mudancas
    return []


def traduzir(cliente, cancelamento, modelo, blocos, lingua):
    """A tradução de cada texto do slide, como proposta."""
    campos = _campos(blocos)
    if not campos:
        return []
    novos = _novos_textos(cliente, cancelamento, modelo, campos,
                          'Traduza cada texto para %s. Devolva a mesma quantidade, na mesma ordem. Não traduza '
                          'nomes próprios nem fórmulas.' % lingua,
                          json.dumps([c[3] for c in campos], ensure_ascii=False))
    return [{'bloco': b, 'campo': c, 'indice': i, 'antes': a, 'depois': d.strip()}
            for (b, c, i, a), d in zip(campos, novos) if isinstance(d, str) and d.strip() and d.strip() != a]


def aplicar(projeto, mudancas):
    """Grava as mudanças, só onde o texto ainda é o que foi lido. Devolve quantas entraram."""
    blocos = {b['i']: b for b in projeto.blocos_do_slide(None)}
    dados = {}
    feitas = 0
    for m in mudancas:
        bloco = blocos.get(m.get('bloco'))
        campo, indice, depois = m.get('campo'), m.get('indice'), m.get('depois')
        if not bloco or not isinstance(depois, str):
            continue
        atual = dados.setdefault(bloco['i'], {}).get(campo, bloco['d'].get(campo))
        if indice is None and atual == m.get('antes'):
            dados[bloco['i']][campo] = depois
        elif type(indice) is int and isinstance(atual, list) and 0 <= indice < len(atual) \
                and atual[indice] == m.get('antes'):
            dados[bloco['i']][campo] = atual[:indice] + [depois] + atual[indice + 1:]
        else:
            continue
        feitas += 1
    for ident, novos in dados.items():
        if novos:
            estrutura = blocos[ident]['d'].get('estrutura')
            if estrutura and 'itens' in novos:  # só com 'itens', os subitens seriam apagados
                novos['estrutura'] = precisao.com_textos(estrutura, novos.pop('itens'))
            projeto.executar('alterar_bloco', {'bloco': ident, 'dados': novos})
    return feitas


# --- atividades ---

def _pedir(cliente, cancelamento, modelo, propriedades, sistema, usuario, temperatura=0):
    formato = {'type': 'object', 'required': list(propriedades), 'properties': propriedades}
    return precisao._json(cliente, cancelamento, modelo, formato, sistema, usuario, temperatura)


def _lista(n):
    return {'type': 'array', 'items': _TEXTO, 'minItems': n, 'maxItems': n}


def _quiz(cliente, cancelamento, modelo, assunto):
    """A pergunta só vale se o próprio modelo, sem ver o gabarito, responder igual."""
    ultimo = None
    for _ in range(3):
        r = _pedir(cliente, cancelamento, modelo, {'pergunta': _TEXTO, 'correta': _TEXTO, 'erradas': _lista(3)},
                   'Crie uma pergunta de múltipla escolha em português sobre o texto, com uma resposta certa e '
                   'três erradas. Cada opção tem no máximo 10 palavras. A pergunta precisa fazer sentido sozinha, sem '
                   'citar figura, grafo ou slide.',
                   assunto)
        opcoes = [str(r.get('correta', '')).strip()] + [str(e).strip() for e in r.get('erradas') or []]
        pergunta = str(r.get('pergunta', '')).strip()
        if not pergunta or len(opcoes) != 4 or len({_simples(o) for o in opcoes if o}) != 4 \
                or max(map(len, opcoes)) > 90 \
                or re.search(r'mostrad|abaixo|acima|figura|no slide', _simples(pergunta)):
            continue
        certa = opcoes[0]
        random.Random(pergunta).shuffle(opcoes)
        ultimo = {'modalidade': 'quiz', 'pergunta': pergunta, 'opcoes': opcoes,
                  'indiceCorreto': opcoes.index(certa)}
        conferido = _pedir(cliente, cancelamento, modelo, {'resposta': {'type': 'string', 'enum': opcoes}},
                           'Responda à pergunta escolhendo uma das opções.',
                           '%s\n%s' % (pergunta, json.dumps(opcoes, ensure_ascii=False)))
        if conferido.get('resposta') == certa:
            return ultimo, True
    return ultimo, False


def _grafo_exemplo():
    pontos = [('A', -6, 0), ('B', -2, -3), ('C', -2, 3), ('D', 2, -3), ('E', 2, 3), ('F', 6, 0)]
    return {'titulo': 'Grafo da atividade', 'dirigido': False, 'origem': 'A',
            'vertices': [{'id': i, 'x': x, 'y': y} for i, x, y in pontos],
            'arestas': [{'de': a, 'para': b} for a, b in ('AB', 'AC', 'BD', 'CE', 'DF', 'EF')]}


def atividade(projeto, cliente, cancelamento, modelo, modalidade, frase):
    """Cria a atividade no slide atual. Devolve (comando, argumentos, aviso)."""
    blocos = projeto.blocos_do_slide(None)
    assunto = 'Pedido: %s\nTexto do slide:\n%s' % (frase, _texto_do_slide(blocos))
    if modalidade == 'sequencia-grafo':
        fundo = 'profundidade' in _simples(frase + _texto_do_slide(blocos))
        nome = 'profundidade' if fundo else 'largura'
        grafo = next((b for b in blocos if b['T'] == 'grafos'), None)
        origem = (grafo['d'].get('origem') or grafo['d']['vertices'][0]['id']) if grafo else 'A'
        pergunta = 'Toque nos vértices na ordem da busca em %s, começando em %s.' % (nome, origem)
        aviso = 'O gabarito foi calculado pelo algoritmo. Há outras ordens possíveis conforme o desempate.'
        if not grafo:
            args = dict(_grafo_exemplo(), pergunta=pergunta, algoritmo='DFS' if fundo else 'BFS',
                        slide=projeto.numero_atual())
            return 'adicionar_grafo_com_atividade', args, aviso
        dados = {'modalidade': modalidade, 'pergunta': pergunta, 'referencias': [grafo['i']],
                 'gabarito': projeto.percurso(grafo['d'], 'DFS' if fundo else 'BFS')}
        return 'adicionar_bloco', {'tipo': 'atividade', 'dados': dados}, aviso
    if modalidade == 'quiz':
        dados, conferido = _quiz(cliente, cancelamento, modelo, assunto)
        aviso = '' if conferido else 'O modelo não confirmou a própria resposta: confira o gabarito.'
        aviso = aviso or 'Leia a pergunta e a resposta certa antes de usar em aula.'
    elif modalidade == 'votacao':
        r = _pedir(cliente, cancelamento, modelo, {'pergunta': _TEXTO, 'opcoes': _lista(3)},
                   'Crie uma votação em português: uma pergunta de opinião e três opções diferentes.', assunto)
        dados = {'modalidade': modalidade, 'pergunta': r.get('pergunta'), 'opcoes': r.get('opcoes')}
        dados, aviso = (dados if r.get('pergunta') and len(set(r.get('opcoes') or [])) == 3 else None), ''
    else:
        r = _pedir(cliente, cancelamento, modelo, {'pergunta': _TEXTO},
                   'Escreva, em português correto, uma pergunta aberta para os alunos responderem por escrito.',
                   assunto)
        pergunta = str(r.get('pergunta', '')).strip()
        dados, aviso = ({'modalidade': modalidade, 'pergunta': pergunta} if pergunta else None), ''
    if not dados:
        raise ValueError('O modelo não conseguiu escrever a atividade. Tente de novo ou use outro modelo.')
    return 'adicionar_bloco', {'tipo': 'atividade', 'dados': dados}, aviso


def slide_novo(projeto, cliente, cancelamento, modelo, frase):
    r = _pedir(cliente, cancelamento, modelo,
               {'titulo': _TEXTO, 'explicacao': _TEXTO, 'topicos': _lista(3)},
               'Escreva o conteúdo de um slide em português correto: um título curto, uma explicação de até '
               'duas frases e três tópicos. Cada tópico é uma frase completa, com verbo e ponto final, que ensina '
               'algo; não use rótulos como "Definição" ou "Vantagens".', frase)
    if not all(isinstance(r.get(k), str) for k in ('titulo', 'explicacao')) or not isinstance(r.get('topicos'), list):
        raise ValueError('Faltou título, explicação ou lista de tópicos.')
    titulo, texto = r['titulo'].strip(), r['explicacao'].strip()
    topicos = [t.strip() for t in r['topicos'] if isinstance(t, str) and len(t.split()) >= 5]
    if not titulo or not texto or len(topicos) < 2:
        raise ValueError('O modelo não conseguiu escrever o slide. Tente de novo ou use outro modelo.')
    return [('novo_slide', {'categoria': titulo[:40]}),
            ('adicionar_bloco', {'tipo': 'texto', 'dados': {'texto': texto}}),
            ('adicionar_bloco', {'tipo': 'lista', 'dados': {'titulo': titulo, 'itens': topicos}})]


# --- conversa ---

_NIVEIS = {'red-flag': 'muito carregado', 'atencao': 'carregado', 'simples': 'vazio demais'}


def sobre_o_termometro(frase):
    return bool(re.search(r'\b(ruim|ruins|carregad|pesad|cheio|problema|termometro|poluid|fraco|vazio)', _simples(frase)))


def relatorio(termometro):
    """A resposta sobre slides ruins sai das notas do editor, sem modelo: não há o que inventar."""
    if not termometro:
        return 'O editor não enviou as notas do termômetro, então não consigo avaliar os slides.'
    ruins = sorted((t for t in termometro if t['nivel'] in _NIVEIS),
                   key=lambda t: (list(_NIVEIS).index(t['nivel']), -t.get('score', 0)))
    if not ruins:
        return ('O termômetro não marcou nenhum dos %d slides. Ele mede a carga do slide, e não encontra erros '
                'de português nem de conteúdo.' % len(termometro))
    linhas = ['O termômetro marcou %d de %d slides.' % (len(ruins), len(termometro))]
    for t in ruins[:10]:
        linhas.append('- Slide %d está %s.%s' % (t['slide'], _NIVEIS[t['nivel']],
                                                ' ' + t['motivo'] if t.get('motivo') else ''))
    if len(ruins) > 10:
        linhas.append('Há mais %d slide(s) marcados.' % (len(ruins) - 10))
    linhas.append('O termômetro mede a carga, e não encontra erros de português nem de conteúdo.')
    return '\n'.join(linhas)


def propor(frase):
    return bool(re.search(_PROPOR, _simples(frase)))


from . import recursos


def mensagens_da_conversa(projeto, frase, historico, termometro, arquivo_saida=None, memoria=None):
    slides = projeto.resumo().get('slides') or []
    atual = projeto.numero_atual()
    citado = re.search(r'\bslide (\d+)', _simples(frase))
    n = int(citado.group(1)) if citado and 1 <= int(citado.group(1)) <= len(slides) else atual
    if re.search(r'\b(apresentacao|aula|todos os slides)\b', _simples(frase)):
        partes = ['Slide %d: %s' % (i + 1, _texto_do_slide(projeto.blocos_do_slide(s['id'])).replace('\n', ' | ')[:220])
                  for i, s in enumerate(slides)]
        contexto = 'Apresentação inteira:\n' + '\n'.join(partes)[:12000]
    else:
        contexto = 'Slide %d de %d:\n%s' % (n, len(slides), _texto_do_slide(projeto.blocos_do_slide(slides[n - 1]['id'])))
    nota = next((t for t in termometro if t['slide'] == n), None)
    if nota and nota['nivel'] in _NIVEIS:
        contexto += '\nTermômetro: o slide %d está %s. %s' % (n, _NIVEIS[nota['nivel']], nota.get('motivo', ''))
    info_memoria = (memoria.resumo_para_prompt(projeto) + '\n') if memoria is not None and memoria.resumo_para_prompt(projeto) else ''
    info_arquivo = '' if info_memoria else (('Arquivo da aula no disco: %s.\n' % arquivo_saida) if arquivo_saida else '')
    mensagens = [{'role': 'system', 'content':
                  'Data e hora atuais: ' + recursos.data_hora_atual() + '.\n' + info_memoria + info_arquivo +
                  'Você conversa com um professor sobre os slides dele, em português do Brasil. Responda em '
                  'poucas frases, só com base no texto abaixo. Você não edita nada nesta conversa.\n\n' + contexto}]
    for troca in historico[-4:]:
        mensagens += [{'role': 'user', 'content': troca['pergunta']},
                      {'role': 'assistant', 'content': troca['resposta']}]
    return mensagens + [{'role': 'user', 'content': frase}]
